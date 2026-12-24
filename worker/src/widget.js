// Лёгкий JSON-снимок для виджетов на iPhone (Scriptable) и Android (APK).
//
// Эндпоинт GET /widget?point=murmansk&lang=ru отдаёт компактный ответ (~700 байт)
// без проверки браузерного Origin, потому что виджеты на телефонах ходят напрямую.
// Чтобы не расходовать квоты Open-Meteo (лимит ~10 000 вызовов/сутки), снимок по
// всем 7 точкам обновляется не чаще раза в 10 минут (максимум 7 * 144 = 1 008
// вызовов/сутки) и хранится в таблице meta под ключом widget_snapshot (без миграций D1).

import '../../core.js';
import { loadBz } from './bz.js';
import { reportSummary } from './reports.js';
import { DEFAULT_LANG, normalizeLang, pointName } from './messages.js';

const Core = globalThis.AuroraCore;

export const WIDGET_META_KEY = 'widget_snapshot';
export const WIDGET_FRESH_MS = 10 * 60 * 1000;
const KP_MAX_AGE_MS = 4 * 60 * 60 * 1000;

const URL_KP = 'https://services.swpc.noaa.gov/json/planetary_k_index_1m.json';
const URL_KP_ALT = 'https://services.swpc.noaa.gov/products/noaa-planetary-k-index.json';
const SITE_URL = 'https://auroramurmansk.ru';

const SNOW_CODES = new Set([71, 73, 75, 77, 85, 86]);
const RAIN_CODES = new Set([51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82, 95, 96, 99]);

const TEXTS = {
  ru: {
    status: { high: 'Высокий шанс', mid: 'Средний шанс', low: 'Низкий шанс' },
    light: 'Сейчас светло, сияния не видно',
    highDark: 'Темно, ясно · смотрите на север',
    highTwilight: 'Сумерки · яркое сияние уже заметно',
    midCloudy: 'Шанс есть, но мешают облака',
    midClear: 'Слабое сияние возможно вдали от огней',
    lowCloudy: 'Плотная облачность',
    lowCalm: 'Спокойное магнитное поле'
  },
  en: {
    status: { high: 'High chance', mid: 'Moderate chance', low: 'Low chance' },
    light: 'Too bright to see aurora',
    highDark: 'Dark and clear · look north',
    highTwilight: 'Twilight · bright aurora may show',
    midCloudy: 'Possible, but clouds are in the way',
    midClear: 'Faint aurora possible away from lights',
    lowCloudy: 'Heavy cloud cover',
    lowCalm: 'Quiet geomagnetic activity'
  },
  zh: {
    status: { high: '机会较高', mid: '机会中等', low: '机会较低' },
    light: '天色较亮，暂时看不到极光',
    highDark: '夜空晴朗 · 请朝北看',
    highTwilight: '暮光时段 · 较亮极光可能可见',
    midCloudy: '有机会，但云层较厚',
    midClear: '远离灯光可能看到微弱极光',
    lowCloudy: '云层较厚',
    lowCalm: '地磁活动较平静'
  }
};

let memorySnapshot = null;

/** Сброс памяти между тестами. */
export function resetWidgetMemory() {
  memorySnapshot = null;
}

function darkState(alt) {
  if (typeof alt !== 'number' || !Number.isFinite(alt)) return 'light';
  if (alt <= Core.DARK_FULL) return 'full';
  if (alt <= Core.DARK_USABLE) return 'twilight';
  return 'light';
}

function makeHint(level, dark, cloud, lang) {
  const t = TEXTS[lang] || TEXTS[DEFAULT_LANG];
  if (dark === 'light') return t.light;
  if (level === 'high') return dark === 'full' ? t.highDark : t.highTwilight;
  if (level === 'mid') return cloud !== null && cloud > 65 ? t.midCloudy : t.midClear;
  return cloud !== null && cloud > 65 ? t.lowCloudy : t.lowCalm;
}

function round1(v) {
  return typeof v === 'number' && Number.isFinite(v) ? Math.round(v * 10) / 10 : null;
}

function roundInt(v) {
  return typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : null;
}

/** Осадки по полям current из Open-Meteo: { type: none|snow|rain|fog, intensity: 0..3 }. */
export function readPrecip(cur) {
  if (!cur || typeof cur !== 'object') return { type: 'none', intensity: 0 };
  const code = Core.num(cur.weather_code);
  const snow = Core.num(cur.snowfall);
  const rain = Core.num(cur.rain);

  if ((snow !== null && snow >= 0.05) || (code !== null && SNOW_CODES.has(code))) {
    let intensity = 1;
    if ((snow !== null && snow >= 1.5) || code === 75 || code === 86) intensity = 3;
    else if ((snow !== null && snow >= 0.4) || code === 73) intensity = 2;
    return { type: 'snow', intensity };
  }

  if ((rain !== null && rain >= 0.05) || (code !== null && RAIN_CODES.has(code))) {
    let intensity = 1;
    if ((rain !== null && rain >= 4) || code === 65 || code === 82 || code === 95 || code === 96 || code === 99) intensity = 3;
    else if ((rain !== null && rain >= 1) || code === 55 || code === 63 || code === 67 || code === 81) intensity = 2;
    return { type: 'rain', intensity };
  }

  if (code === 45 || code === 48) {
    return { type: 'fog', intensity: code === 48 ? 2 : 1 };
  }

  return { type: 'none', intensity: 0 };
}

/** Сила визуального сияния на виджете (0..4): от спокойного неба до мощной бури. */
export function auroraStrength(level, kp, bz, dark, threshold) {
  if (dark === 'light') return 0;
  const thr = typeof threshold === 'number' && Number.isFinite(threshold) ? threshold : 3;
  if (kp !== null && kp >= 6.5) return 4;
  if ((kp !== null && kp >= 5.0) || (level === 'high' && bz !== null && bz <= -8)) return 3;
  if (level === 'high' || (kp !== null && kp >= thr)) return 2;
  if (level === 'mid' || (kp !== null && kp >= thr - 0.8) || (bz !== null && bz <= -5)) return 1;
  return 0;
}

function readHours(item) {
  const hourly = item && item.hourly;
  if (!hourly || !Array.isArray(hourly.time)) return [];
  const out = [];
  for (let i = 0; i < hourly.time.length && out.length < 4; i++) {
    const time = Core.parseUtc(hourly.time[i]);
    let value = Core.effectiveCloud(Core.readLayers(hourly, i));
    if (value === null) value = Core.num(hourly.cloud_cover ? hourly.cloud_cover[i] : null);
    if (time && value !== null) out.push({ at: time.getTime(), cloud: Math.round(value) });
  }
  return out;
}

async function readSnapshot(env) {
  if (memorySnapshot) return memorySnapshot;
  try {
    const row = await env.DB.prepare('SELECT value FROM meta WHERE key = ?').bind(WIDGET_META_KEY).first();
    if (row && row.value) {
      const parsed = JSON.parse(row.value);
      if (parsed && typeof parsed === 'object' && parsed.points) {
        memorySnapshot = parsed;
        return parsed;
      }
    }
  } catch { /* таблица meta может отсутствовать в старой схеме */ }
  return null;
}

async function writeSnapshot(env, snap) {
  memorySnapshot = snap;
  try {
    await env.DB.prepare(
      'INSERT INTO meta(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
    ).bind(WIDGET_META_KEY, JSON.stringify(snap)).run();
  } catch { /* запись кэша не должна ломать ответ */ }
}

/**
 * Сохраняет данные, уже посчитанные в checkOnce, чтобы /widget не ходил
 * повторно в Open-Meteo за теми же точками.
 */
export async function saveWidgetPoints(env, nowMs, patch) {
  if (!patch || !patch.points || !Object.keys(patch.points).length) return;
  const prev = await readSnapshot(env);
  const merged = {
    updatedAt: nowMs,
    kp: patch.kp !== undefined ? round1(patch.kp) : (prev ? prev.kp : null),
    bz: patch.bz !== undefined ? round1(patch.bz) : (prev ? prev.bz : null),
    points: { ...(prev && prev.points ? prev.points : {}) }
  };
  for (const [id, entry] of Object.entries(patch.points)) {
    merged.points[id] = {
      level: entry.level,
      cloud: roundInt(entry.cloud),
      alt: round1(entry.alt),
      seen: entry.seen || 0,
      temp: entry.temp !== undefined ? roundInt(entry.temp) : null,
      precip: entry.precip || { type: 'none', intensity: 0 },
      hours: Array.isArray(entry.hours) ? entry.hours.slice(0, 4) : [],
      at: nowMs
    };
  }
  await writeSnapshot(env, merged);
}

async function loadKp(nowMs, fetchFn) {
  for (const url of [URL_KP, URL_KP_ALT]) {
    try {
      const res = await fetchFn(url, { signal: AbortSignal.timeout(10000) });
      if (!res.ok) continue;
      const kp = Core.readKpSeries(await res.json());
      if (kp.time && nowMs - kp.time.getTime() <= KP_MAX_AGE_MS) return kp;
    } catch { /* пробуем резервный источник */ }
  }
  return null;
}

async function loadAllClouds(fetchFn) {
  const points = Core.POINTS;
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
    const list = Array.isArray(data) ? data : [data];
    if (list.length !== points.length) return null;
    return list.map(item => {
      const cur = item && item.current;
      const cloud = Core.cloudFromCurrent(cur);
      if (!cloud) return null;
      return {
        cloud,
        temp: roundInt(Core.num(cur && cur.temperature_2m)),
        precip: readPrecip(cur),
        hours: readHours(item)
      };
    });
  } catch {
    return null;
  }
}

async function refreshSnapshot(env, nowMs, fetchFn) {
  const [kp, weatherList, bzReading, reports] = await Promise.all([
    loadKp(nowMs, fetchFn),
    loadAllClouds(fetchFn),
    loadBz(nowMs, fetchFn),
    reportSummary(env, nowMs).catch(() => ({ points: {} }))
  ]);

  if (!kp || !weatherList) return null;

  const bz = bzReading ? bzReading.bz : null;
  const points = {};
  const nowDate = new Date(nowMs);

  Core.POINTS.forEach((point, i) => {
    const w = weatherList[i];
    if (!w || !w.cloud) return;
    const seen = (reports.points && reports.points[point.id] && reports.points[point.id].total) || 0;
    const activity = { kp: kp.value, kpHour: kp.hourMax, bz };
    const q = Core.quickLevel(activity, w.cloud, point, nowDate, seen);
    if (!q) return;
    points[point.id] = {
      level: q.level,
      cloud: roundInt(w.cloud.value),
      alt: round1(q.alt),
      seen,
      temp: w.temp,
      precip: w.precip,
      hours: w.hours,
      at: nowMs
    };
  });

  if (!Object.keys(points).length) return null;

  const snap = {
    updatedAt: nowMs,
    kp: round1(kp.value),
    bz: round1(bz),
    points
  };
  await writeSnapshot(env, snap);
  return snap;
}

function buildPayload(snap, point, lang, stale) {
  const entry = snap.points[point.id];
  const t = TEXTS[lang] || TEXTS[DEFAULT_LANG];
  const dark = darkState(entry.alt);
  const level = entry.level || 'low';
  const thr = Core.kpThresholds ? round1(Core.kpThresholds(point).high) : 3;
  return {
    v: 1,
    point: { id: point.id, name: pointName(point, lang) },
    level,
    status: t.status[level] || t.status.low,
    hint: makeHint(level, dark, entry.cloud, lang),
    kp: snap.kp,
    kpThreshold: thr,
    bz: snap.bz,
    cloud: entry.cloud,
    temp: entry.temp !== undefined ? entry.temp : null,
    precip: entry.precip || { type: 'none', intensity: 0 },
    aurora: auroraStrength(level, snap.kp, snap.bz, dark, thr),
    hours: Array.isArray(entry.hours) ? entry.hours : [],
    dark,
    reports: entry.seen || 0,
    stale: !!stale,
    updatedAt: entry.at || snap.updatedAt,
    url: SITE_URL + '/#point=' + point.id
  };
}

/**
 * Обработчик GET /widget?point=murmansk&lang=ru.
 * Возвращает [payload, status, stale].
 */
export async function widgetPayload(env, url, nowMs = Date.now(), fetchFn = fetch) {
  const rawPoint = url.searchParams.get('point') || 'murmansk';
  const point = Core.POINTS.find(p => p.id === rawPoint) || Core.POINTS[0];
  const lang = normalizeLang(url.searchParams.get('lang')) || DEFAULT_LANG;

  let snap = await readSnapshot(env);
  const entry = snap && snap.points ? snap.points[point.id] : null;
  const fresh = !!entry && nowMs - (entry.at || snap.updatedAt || 0) <= WIDGET_FRESH_MS;

  if (fresh) {
    return [buildPayload(snap, point, lang, false), 200, false];
  }

  // Не делим общий промис между запросами: в Cloudflare Workers I/O привязан к текущему request.
  const updated = await refreshSnapshot(env, nowMs, fetchFn);

  if (updated && updated.points && updated.points[point.id]) {
    return [buildPayload(updated, point, lang, false), 200, false];
  }

  // Источники временно недоступны: отдаём последнюю сохранённую копию с флагом stale.
  if (entry) {
    return [buildPayload(snap, point, lang, true), 200, true];
  }

  return [{ error: 'unavailable' }, 503, true];
}
