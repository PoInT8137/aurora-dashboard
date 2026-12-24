// Проверка по расписанию: раз в 5 минут считает вердикт по каждой точке, на
// которую есть подписчики, и шлёт push при переходе в «Высокий».
//
// Уровень считает общее ядро (core.js) — то же, что на сайте, поэтому
// уведомление не может расходиться с тем, что человек увидит в приложении.

import '../../core.js';
import { sendPush, pushTransient, writeMessages } from './push.js';
import { alertMessage, bzMessage, DEFAULT_LANG } from './messages.js';
import { loadBz, loadBzState, saveBzState, nextBzState, bzLevel, bzPointOk, BZ_COOLDOWN_MS, BZ_AFTER_ALERT_MS } from './bz.js';
import { purgeReports, reportSummary } from './reports.js';
import { noaaProxy } from './noaa.js';
import { purgeMeteo } from './meteo.js';
import { optionAlerts } from './options.js';
import { verifyStep } from './verify.js';
import { monitorStep, notifyOwner } from './monitor.js';
import { bugNotifyStep } from './bugs.js';
import { dailyDigest } from './stats.js';
import { ensureTelegram, telegramAlerts } from './telegram.js';
import { tally, journalStatement, purgeJournalStatement } from './journal.js';
import { saveWidgetPoints, readPrecip, bzActivityFlag } from './widget.js';

export { alertMessage };

const Core = globalThis.AuroraCore;

/** Не чаще раза в 3 часа на человека: суббури идут волнами с таким интервалом. */
export const COOLDOWN_MS = 3 * 60 * 60 * 1000;

/**
 * На бесплатном тарифе у worker'а лимит 50 внешних запросов за запуск.
 * Часть уходит на данные и базу, остальное — на отправку. Если подписчиков
 * больше, остальные получат push при следующем запуске (через 5 минут).
 */
export const MAX_SENDS_PER_RUN = 35;
/** Сам лимит внешних запросов и запас под то, что уходит после рассылки. */
export const SUBREQUEST_LIMIT = 50;
const SUBREQUEST_RESERVE = 2;

/** Данные старше этого не годятся, чтобы будить человека. */
const KP_MAX_AGE_MS = 4 * 60 * 60 * 1000;

/**
 * Состояние точки старше этого — не прошлый проход, а давняя история (см. checkOnce). С запасом
 * на перерыв в работе сервера: проходы идут каждые 5 минут.
 */
export const STATE_FRESH_MS = 6 * 60 * 60 * 1000;

/** После стольких неудач подряд подписка считается мёртвой. */
const MAX_FAILS = 5;

const URL_KP = 'https://services.swpc.noaa.gov/json/planetary_k_index_1m.json';
const URL_KP_ALT = 'https://services.swpc.noaa.gov/products/noaa-planetary-k-index.json';

async function loadKp(nowMs, fetchFn) {
  for (const url of [URL_KP, URL_KP_ALT]) {
    try {
      const res = await fetchFn(url, { signal: AbortSignal.timeout(10000) });
      if (!res.ok) continue;
      const kp = Core.readKpSeries(await res.json());
      // Устаревшее значение хуже отсутствующего: по нему нельзя будить.
      if (kp.time && nowMs - kp.time.getTime() <= KP_MAX_AGE_MS) return kp;
    } catch { /* пробуем резервный источник */ }
  }
  return null;
}

/** Почасовой прогноз облачности из ответа: [{ time (мс), cloud (%) }] — для «небо откроется». */
function readHours(item) {
  const hourly = item && item.hourly;
  if (!hourly || !Array.isArray(hourly.time)) return [];
  const out = [];
  hourly.time.forEach((t, i) => {
    const time = Core.parseUtc(t);
    let value = Core.effectiveCloud(Core.readLayers(hourly, i));
    if (value === null) value = Core.num(hourly.cloud_cover ? hourly.cloud_cover[i] : null);
    if (time && value !== null) out.push({ time: time.getTime(), cloud: Math.round(value) });
  });
  return out;
}

/**
 * Облачность по всем точкам одним запросом; массив в порядке points. К облачности «сейчас»
 * приложен почасовой прогноз на 4 часа (cloud.hours) — тем же запросом.
 */
async function loadClouds(points, fetchFn) {
  const url = 'https://api.open-meteo.com/v1/forecast'
    + '?latitude=' + points.map(p => p.lat).join(',')
    + '&longitude=' + points.map(p => p.lon).join(',')
    + '&current=cloud_cover,cloud_cover_low,cloud_cover_mid,cloud_cover_high,temperature_2m,weather_code,snowfall,rain'
    + '&hourly=cloud_cover,cloud_cover_low,cloud_cover_mid,cloud_cover_high&forecast_hours=4'
    + '&models=' + Core.WEATHER_MODEL
    + '&timezone=UTC';

  try {
    const res = await fetchFn(url, { signal: AbortSignal.timeout(10000) });
    if (!res.ok) return null;
    const data = await res.json();
    // Для одной точки API отдаёт объект, для нескольких — массив.
    const list = Array.isArray(data) ? data : [data];
    if (list.length !== points.length) return null;
    return list.map(item => {
      const cur = item && item.current;
      const cloud = Core.cloudFromCurrent(cur);
      if (cloud) {
        cloud.hours = readHours(item);
        cloud.temp = Core.num(cur && cur.temperature_2m);
        cloud.precip = readPrecip(cur);
      }
      return cloud;
    });
  } catch {
    return null;
  }
}

/** Причины пропуска прохода → короткие коды для пульса. */
const SKIP_CODES = {
  'нет подписчиков': 'no_subs',
  'нет свежего Kp': 'no_kp',
  'нет данных об облачности': 'no_cloud'
};

/**
 * Пульс: время и итог прохода. Запись — лучшее, что можно сделать: если таблицы ещё нет
 * (база до миграции) или запись не удалась, сама проверка от этого не страдает.
 */
async function recordHeartbeat(env, nowMs, outcome) {
  try {
    await env.DB.prepare(
      'INSERT INTO heartbeat(id, at, outcome) VALUES(1, ?, ?) ' +
      'ON CONFLICT(id) DO UPDATE SET at = excluded.at, outcome = excluded.outcome'
    ).bind(nowMs, outcome).run();
  } catch (e) {
    console.error('пульс не записан: ' + (e && e.message));
  }
}

/**
 * Один проход по расписанию и его пульс. nowMs и fetchFn подменяются в тестах.
 * Возвращает сводку для журнала и тестов.
 */
export async function runCheck(env, nowMs = Date.now(), rawFetch = fetch) {
  // Счётчик внешних запросов прохода: сверка, мониторинг, сводка и регистрация бота тратят
  // часть лимита в 50, и бюджет отправок (checkOnce) считается от остатка, а не всегда 35.
  const fetchFn = (url, init) => { fetchFn.used++; return rawFetch(url, init); };
  fetchFn.used = 0;
  // Отметки «Вижу сияние» старше суток не нужны. Сбой уборки проверке не мешает.
  try { await purgeReports(env, nowMs); } catch (e) { console.error('отметки не убраны: ' + (e && e.message)); }
  // Копии ответов Open-Meteo для страниц (src/meteo.js) старше срока запаса: тоже.
  try { await purgeMeteo(env, nowMs); } catch (e) { console.error('копии Open-Meteo не убраны: ' + (e && e.message)); }
  // Проверка прогноза: вечером — прогноз на ночь, утром — факт. Раз в сутки, от подписчиков не зависит.
  try {
    const step = await verifyStep(env, nowMs, fetchFn);
    if (step) console.log('проверка прогноза: ' + step);
  } catch (e) { console.error('проверка прогноза не записана: ' + (e && e.message)); }
  // Telegram-бот: webhook, меню и имя бота — один раз после подключения.
  try {
    const tg = await ensureTelegram(env, fetchFn);
    if (tg === 'registered') console.log('telegram: webhook зарегистрирован');
  } catch (e) { console.error('telegram не подключён: ' + (e && e.message)); }
  // Мониторинг источников с оповещением владельцу. Сбой мониторинга проверке не мешает.
  try {
    const watch = await monitorStep(env, nowMs, fetchFn);
    if (watch.problems.length) console.log('мониторинг: ' + watch.problems.join(', '));
  } catch (e) { console.error('мониторинг не выполнен: ' + (e && e.message)); }
  // Журнал ошибок: о новых — владельцу одним сообщением; утром — сводка посещений за вчера.
  try {
    const bugs = await bugNotifyStep(env, nowMs, (text, markup) => notifyOwner(env, text, fetchFn, markup ? { reply_markup: markup } : {}));
    if (bugs) console.log('ошибки: владельцу сообщено о ' + bugs);
    if (await dailyDigest(env, nowMs, text => notifyOwner(env, text, fetchFn))) console.log('утренняя сводка отправлена');
  } catch (e) { console.error('журнал ошибок и сводка: ' + (e && e.message)); }

  let summary;
  try {
    summary = await checkOnce(env, nowMs, fetchFn);
  } catch (error) {
    await recordHeartbeat(env, nowMs, 'error');
    throw error;
  }
  await recordHeartbeat(env, nowMs, summary.skipped ? (SKIP_CODES[summary.skipped] || 'error') : 'ok');
  return summary;
}

async function checkOnce(env, nowMs, fetchFn) {
  // Точки, на которые кто-то подписан: push в браузере или Telegram (таблицы tg_subs может ещё не быть).
  let rows;
  try {
    ({ results: rows } = await env.DB.prepare('SELECT point FROM subs UNION SELECT point FROM tg_subs').all());
  } catch {
    ({ results: rows } = await env.DB.prepare('SELECT DISTINCT point FROM subs').all());
  }
  const points = rows
    .map(r => Core.POINTS.find(p => p.id === r.point))
    .filter(Boolean);

  // Нет подписчиков — нет и запросов к внешним сервисам.
  if (!points.length) return { skipped: 'нет подписчиков' };

  const [kp, clouds, bzReading] = await Promise.all([
    loadKp(nowMs, fetchFn), loadClouds(points, fetchFn), loadBz(nowMs, fetchFn)
  ]);

  // При неполных данных уровень не считаем вовсе: он вышел бы «средним», а на
  // следующем удачном проходе «высокий» выглядел бы переходом и разбудил зря.
  if (kp === null) return { skipped: 'нет свежего Kp' };
  if (clouds === null) return { skipped: 'нет данных об облачности' };

  // Быстрые признаки суббури — как у вердикта на сайте (activityScore в core.js): Kp за час,
  // Hp30, OVATION в поле зрения точки и отметки «Вижу сияние». Южный Bz сюда не входит: у него
  // свой ранний сигнал («сияние может начаться в ближайшие 1–2 часа», bzAlerts) — поднимая
  // уровень, он подменил бы его уведомлением «высокий шанс сейчас». OVATION берётся из готовой
  // урезанной копии в noaa_cache (её обновляет отдельное расписание, refreshOvation): разбор
  // полного файла в этом проходе не уложился бы в лимит процессора. Сбой любого признака
  // уровень не ломает.
  const extra = await activityExtras(env, nowMs, fetchFn);

  const { results: stateRows } = await env.DB.prepare('SELECT point, level, high_since, updated FROM point_state').all();
  const prevState = new Map(stateRows.map(r => [r.point, r]));
  // Переход считается только от недавнего прохода (stateFresh): у точки без подписчиков строку
  // никто не обновлял, и переход от недельного «низкого» будил бы подписавшегося во время уже
  // идущего «высокого» — а он должен получить только следующий.
  const stateFresh = r => !!r && nowMs - (r.updated || 0) <= STATE_FRESH_MS;
  const prevLevels = new Map(stateRows.filter(stateFresh).map(r => [r.point, r.level]));
  const sentIds = new Set();   // кому уже ушло в этот проход: дополнительные сигналы не дублируют

  const summary = { levels: {}, highSince: {}, sent: 0, gone: 0, failed: 0 };
  const stateWrites = [];
  const targets = [];   // { point, cloud, alt, highSince }
  const journal = [];   // строки журнала проходов (journal.js); отправки дописываются в конце
  const widgetPoints = {};

  points.forEach((point, i) => {
    const cloud = clouds[i];
    const ovation = extra.ovation[point.id] ?? null;
    const activity = { kp: kp.value, kpHour: kp.hourMax, hp30: extra.hp30, ovation };
    const seen = extra.seen[point.id] || 0;
    const q = Core.quickLevel(activity, cloud, point, new Date(nowMs), seen);
    if (!q || !cloud) return;                       // по этой точке считать не из чего

    const bzFlag = bzReading ? bzActivityFlag(bzReading.bz) : null;
    const wq = bzFlag
      ? Core.quickLevel({ ...activity, bz: bzFlag }, cloud, point, new Date(nowMs), seen)
      : q;
    widgetPoints[point.id] = {
      level: (wq && wq.level) || q.level,
      cloud: cloud.value,
      alt: q.alt,
      seen,
      temp: cloud.temp,
      precip: cloud.precip,
      hours: (cloud.hours || []).slice(0, 4).map(h => ({ at: h.time, cloud: h.cloud }))
    };

    const prev = prevState.get(point.id);
    summary.levels[point.id] = q.level;
    journal.push({
      point: point.id, level: q.level, ks: q.ks, cs: q.cs, by: q.by, alt: q.alt, seen, cloud: cloud.value,
      kp: kp.value, kpHour: kp.hourMax, hp30: extra.hp30, hp30Age: extra.hp30Age, ovation
    });

    // Момент начала «высокого»: переход из другого уровня. Первое наблюдение
    // за точкой — только точка отсчёта (0): подписчиков не будим тем, что
    // «высокий» просто оказался на месте, когда мы начали смотреть. Давнее
    // состояние (stateFresh) — тоже только точка отсчёта.
    let highSince = prev ? prev.high_since : 0;
    if (q.level === 'high' && prev && prev.level !== 'high') highSince = stateFresh(prev) ? nowMs : 0;
    summary.highSince[point.id] = highSince;

    stateWrites.push(env.DB.prepare(
      'INSERT INTO point_state(point, level, high_since, updated) VALUES(?, ?, ?, ?) ' +
      'ON CONFLICT(point) DO UPDATE SET level = excluded.level, ' +
      'high_since = excluded.high_since, updated = excluded.updated'
    ).bind(point.id, q.level, highSince, nowMs));

    if (q.level === 'high' && highSince > 0) targets.push({ point, cloud, alt: q.alt, highSince });
  });

  if (stateWrites.length) await env.DB.batch(stateWrites);
  if (Object.keys(widgetPoints).length) {
    try {
      await saveWidgetPoints(env, nowMs, {
        kp: kp.value,
        bz: bzReading ? bzReading.bz : null,
        points: widgetPoints
      });
    } catch (e) { console.error('снимок виджета не сохранён: ' + (e && e.message)); }
  }

  // Кому слать: подписался до начала этого «высокого», ещё не получал о нём
  // сообщения и не получал ничего в последние 3 часа. Выборка повторяется на
  // каждом проходе, поэтому лимит на число отправок просто растягивает рассылку
  // на несколько проходов, а не теряет получателей.
  const updates = [];
  let budget = Math.min(MAX_SENDS_PER_RUN,
    Math.max(0, SUBREQUEST_LIMIT - SUBREQUEST_RESERVE - (fetchFn.used || 0)));

  for (const t of targets) {
    if (budget <= 0) break;

    // Тихие часы считаются по поясу подписчика, а он лежит в базе строкой, поэтому отбор по ним —
    // здесь, а не в SQL. Отложенные не теряются: пока «высокий» держится, они остаются подходящими
    // и получат сигнал первым же проходом после тихих часов. Пропущенные не тратят лимит отправок.
    const { results: candidates } = await env.DB.prepare(
      'SELECT id, endpoint, lang, quiet_from, quiet_to, tz FROM subs WHERE point = ? AND created < ? ' +
      'AND last_sent < ? AND ? - last_sent >= ? ORDER BY last_sent'
    ).bind(t.point.id, t.highSince, t.highSince, nowMs, COOLDOWN_MS).all();

    const date = new Date(nowMs);
    const subs = candidates
      .filter(c => !Core.inQuietHours(date, c.tz || undefined, c.quiet_from, c.quiet_to))
      .slice(0, budget);

    if (!subs.length) continue;
    budget -= subs.length;
    subs.forEach(s => sentIds.add(s.id));

    // Текст собирается на языке каждого подписчика; одинаковые не пересчитываются.
    const texts = new Map();
    const messageFor = sub => {
      const lang = sub.lang || DEFAULT_LANG;
      if (!texts.has(lang)) texts.set(lang, JSON.stringify(alertMessage(t.point, kp, t.cloud, nowMs, lang)));
      return texts.get(lang);
    };
    await writeMessages(env, subs, messageFor);
    const statuses = await Promise.all(subs.map(s => sendPush(s.endpoint, env, nowMs, fetchFn)));

    subs.forEach((sub, i) => {
      const status = statuses[i];
      if (status >= 200 && status < 300) {
        summary.sent++;
        tally(summary, t.point.id, 'high');
        updates.push(env.DB.prepare('UPDATE subs SET last_sent = ?, fails = 0 WHERE id = ?').bind(nowMs, sub.id));
      } else if (status === 404 || status === 410) {
        summary.gone++;                               // человек отозвал подписку или сменил браузер
        updates.push(env.DB.prepare('DELETE FROM subs WHERE id = ?').bind(sub.id));
      } else {
        summary.failed++;
        if (!pushTransient(status)) updates.push(env.DB.prepare('UPDATE subs SET fails = fails + 1 WHERE id = ?').bind(sub.id));
      }
    });
  }

  if (updates.length) {
    updates.push(env.DB.prepare('DELETE FROM subs WHERE fails >= ?').bind(MAX_FAILS));
    await env.DB.batch(updates);
  }

  // Настройки подписчиков: «средний шанс» и «небо откроется». Сбой — только в журнал.
  try {
    budget = await optionAlerts(env, nowMs, fetchFn, {
      points, clouds, kp, prevLevels, sentIds, budget, cooldownMs: COOLDOWN_MS
    }, summary);
  } catch (e) {
    summary.optionsError = true;
    console.error('дополнительные сигналы не проверены: ' + (e && e.message));
  }

  // Ранний сигнал — после основных уведомлений: кто только что получил «высокий шанс», тому он
  // уже не нужен. Сбой здесь (например, база ещё без таблицы sw_state) основную рассылку не трогает.
  try {
    await bzAlerts(env, nowMs, fetchFn, bzReading, points, clouds, summary, budget);
  } catch (e) {
    summary.bzError = true;
    console.error('ранний сигнал Bz не проверен: ' + (e && e.message));
  }

  // Подписчики Telegram — те же сигналы, после браузерных; сбой здесь рассылку не трогает.
  try {
    await telegramAlerts(env, nowMs, fetchFn, { points, clouds, kp }, summary, summary.budgetLeft ?? budget);
  } catch (e) {
    summary.tgError = true;
    console.error('telegram-рассылка не выполнена: ' + (e && e.message));
  }

  // Журнал проходов — последним: в нём уже видно, сколько чего ушло. База без таблицы
  // (до миграции) или сбой записи рассылку не трогают.
  try {
    const bz = summary.bz || {};
    const writes = journal.map(e => journalStatement(env, nowMs, { ...e, bz: bz.value, bzLevel: bz.level },
      summary.byPoint && summary.byPoint[e.point]));
    if (writes.length) await env.DB.batch([...writes, purgeJournalStatement(env, nowMs)]);
    summary.journal = writes.length;
  } catch (e) {
    summary.journalError = true;
    console.error('журнал проходов не записан: ' + (e && e.message));
  }

  return summary;
}

/** Копия OVATION в noaa_cache старше этого в уровень не идёт: обновляется раз в 10 минут. */
export const OVATION_CACHE_MAX_MS = 25 * 60 * 1000;

/**
 * Признаки активности сверх Kp: Hp30 за последний час (через кэш /noaa/hp30), OVATION в поле
 * зрения каждой точки (готовая копия в noaa_cache) и отметки очевидцев по точкам. Каждый
 * признак необязателен: не получилось — null или пусто.
 */
export async function activityExtras(env, nowMs, fetchFn) {
  const out = { hp30: null, hp30Age: null, ovation: {}, seen: {} };
  try {
    const [body, status] = await noaaProxy('hp30', nowMs, fetchFn, { db: env.DB });
    if (status === 200) {
      const rows = JSON.parse(body);
      out.hp30 = Core.hp30Recent(rows, nowMs);
      out.hp30Age = Core.hp30AgeMinutes(rows, nowMs);
    }
  } catch { /* без Hp30 */ }
  try {
    // Только из базы: загрузка и вырезка полного файла — дело refreshOvation по своему расписанию.
    const row = await env.DB.prepare('SELECT body, at FROM noaa_cache WHERE name = ?').bind('ovation').first();
    if (row && nowMs - row.at <= OVATION_CACHE_MAX_MS) {
      const ov = Core.ovationSummary(JSON.parse(row.body), Core.POINTS, nowMs);
      if (ov) for (const [id, p] of Object.entries(ov.points)) out.ovation[id] = p.view;
    }
  } catch { /* без OVATION */ }
  try {
    const reports = await reportSummary(env, nowMs);
    // Подтверждением считаются отметки минимум с CONFIRM_DEVICES разных устройств.
    for (const [id, r] of Object.entries(reports.points)) out.seen[id] = r.confirmed ? r.devices : 0;
  } catch { /* без отметок */ }
  return out;
}

/**
 * Отдельное расписание (OVATION_CRON): свежая урезанная копия OVATION в noaa_cache. Загрузка
 * 1,6 МБ и вырезка нужного куска — столько же процессора, сколько у запроса /noaa/ovation, и
 * поэтому не в общем проходе, где процессор уже занят. Возвращает 'ok' | 'cached' | 'error'.
 */
export const OVATION_CRON = '4,14,24,34,44,54 * * * *';

export async function refreshOvation(env, nowMs = Date.now(), fetchFn = fetch) {
  const [, status, , stale] = await noaaProxy('ovation', nowMs, fetchFn, { db: env.DB });
  return status === 200 && !stale ? 'ok' : (status === 200 ? 'cached' : 'error');
}

/**
 * Ранний сигнал «Bz повернул на юг» подписчикам точек, где темно и облака не сплошные, а уровень
 * ещё не «высокий» (иначе уже ушло основное уведомление). Один раз на эпизод южного поля и не
 * чаще раза в 6 часов на человека; тихие часы соблюдаются так же, как для основных уведомлений.
 */
async function bzAlerts(env, nowMs, fetchFn, reading, points, clouds, summary, budget) {
  const state = nextBzState(await loadBzState(env), reading, nowMs);
  await saveBzState(env, state);
  const level = bzLevel(state, nowMs);
  summary.bz = { value: state.bz, level };
  summary.bzState = state;
  summary.bzSent = 0;
  if (!level || budget <= 0) return;

  const date = new Date(nowMs);
  const updates = [];

  for (let i = 0; i < points.length && budget > 0; i++) {
    const point = points[i];
    const cloud = clouds[i];
    if (summary.levels[point.id] === 'high' || !bzPointOk(point, cloud, nowMs)) continue;

    const { results: candidates } = await env.DB.prepare(
      'SELECT id, endpoint, lang, quiet_from, quiet_to, tz FROM subs WHERE point = ? AND created < ? ' +
      'AND last_bz < ? AND ? - last_bz >= ? AND ? - last_sent >= ? ORDER BY last_bz'
    ).bind(point.id, state.southSince, state.southSince, nowMs, BZ_COOLDOWN_MS, nowMs, BZ_AFTER_ALERT_MS).all();

    const subs = candidates
      .filter(c => !Core.inQuietHours(date, c.tz || undefined, c.quiet_from, c.quiet_to))
      .slice(0, budget);
    if (!subs.length) continue;
    budget -= subs.length;

    await writeMessages(env, subs,
      sub => JSON.stringify(bzMessage(point, state.bz, cloud, level, nowMs, sub.lang || DEFAULT_LANG)));
    const statuses = await Promise.all(subs.map(s => sendPush(s.endpoint, env, nowMs, fetchFn)));
    subs.forEach((sub, k) => {
      const status = statuses[k];
      if (status >= 200 && status < 300) {
        summary.bzSent++;
        tally(summary, point.id, 'bz');
        updates.push(env.DB.prepare('UPDATE subs SET last_bz = ?, fails = 0 WHERE id = ?').bind(nowMs, sub.id));
      } else if (status === 404 || status === 410) {
        summary.gone++;
        updates.push(env.DB.prepare('DELETE FROM subs WHERE id = ?').bind(sub.id));
      } else {
        summary.failed++;
        if (!pushTransient(status)) updates.push(env.DB.prepare('UPDATE subs SET fails = fails + 1 WHERE id = ?').bind(sub.id));
      }
    });
  }

  if (updates.length) {
    updates.push(env.DB.prepare('DELETE FROM subs WHERE fails >= ?').bind(MAX_FAILS));
    await env.DB.batch(updates);
  }
  summary.budgetLeft = budget;
}
