// Лёгкий JSON-снимок для виджетов на iPhone (Scriptable) и Android (APK).
//
// Эндпоинт GET /widget?point=murmansk&lang=ru отдаёт компактный ответ (~800 байт)
// без проверки браузерного Origin, потому что виджеты на телефонах ходят напрямую.
// Снимок обновляется из cron-прохода checkOnce каждые 5 минут (или лениво не чаще
// раза в 5 минут при обращении) и хранится в таблице meta под ключом widget_snapshot.

import '../../core.js';
import { loadBz } from './bz.js';
import { reportSummary } from './reports.js';
import { DEFAULT_LANG, normalizeLang, pointName } from './messages.js';
import { recordWorkerError } from './bugs.js';

const Core = globalThis.AuroraCore;

export const WIDGET_META_KEY = 'widget_snapshot';
export const WIDGET_SCHEMA = 2;
export const WIDGET_FRESH_MS = 5 * 60 * 1000;
const FAIL_BACKOFF_MS = 60 * 1000;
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
    lowCalm: 'Спокойное магнитное поле',
    weather: {
      snow3: 'Сильный снег',
      snow2: 'Снегопад',
      snow1: 'Небольшой снег',
      rain3: 'Ливень',
      rain2: 'Дождь',
      rain1: 'Небольшой дождь',
      fog: 'Туман',
      overcast: 'Пасмурно',
      partly: 'Переменная',
      clear: 'Ясно'
    }
  },
  en: {
    status: { high: 'High chance', mid: 'Moderate chance', low: 'Low chance' },
    light: 'Too bright to see aurora',
    highDark: 'Dark and clear · look north',
    highTwilight: 'Twilight · bright aurora may show',
    midCloudy: 'Possible, but clouds are in the way',
    midClear: 'Faint aurora possible away from lights',
    lowCloudy: 'Heavy cloud cover',
    lowCalm: 'Quiet geomagnetic activity',
    weather: {
      snow3: 'Heavy snow',
      snow2: 'Snowfall',
      snow1: 'Light snow',
      rain3: 'Heavy rain',
      rain2: 'Rain',
      rain1: 'Light rain',
      fog: 'Fog',
      overcast: 'Overcast',
      partly: 'Partly cloudy',
      clear: 'Clear sky'
    }
  },
  zh: {
    status: { high: '机会较高', mid: '机会中等', low: '机会较低' },
    light: '天色较亮，暂时看不到极光',
    highDark: '夜空晴朗 · 请朝北看',
    highTwilight: '暮光时段 · 较亮极光可能可见',
    midCloudy: '有机会，但云层较厚',
    midClear: '远离灯光可能看到微弱极光',
    lowCloudy: '云层较厚',
    lowCalm: '地磁活动较平静',
    weather: {
      snow3: '暴雪',
      snow2: '中雪',
      snow1: '小雪',
      rain3: '大雨',
      rain2: '降雨',
      rain1: '小雨',
      fog: '有雾',
      overcast: '阴天',
      partly: '多云',
      clear: '晴朗'
    }
  }
};

let memorySnapshot = null;
let lastFailAt = 0;

/** Сброс памяти между тестами. */
export function resetWidgetMemory() {
  memorySnapshot = null;
  lastFailAt = 0;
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

function makeWeatherLabel(precip, cloud, lang) {
  const w = (TEXTS[lang] || TEXTS[DEFAULT_LANG]).weather;
  if (precip && precip.type === 'snow') {
    return precip.intensity >= 3 ? w.snow3 : (precip.intensity === 2 ? w.snow2 : w.snow1);
  }
  if (precip && precip.type === 'rain') {
    return precip.intensity >= 3 ? w.rain3 : (precip.intensity === 2 ? w.rain2 : w.rain1);
  }
  if (precip && precip.type === 'fog') return w.fog;
  if (typeof cloud === 'number') {
    if (cloud >= 80) return w.overcast;
    if (cloud >= 30) return w.partly;
  }
  return w.clear;
}

function round1(v) {
  return typeof v === 'number' && Number.isFinite(v) ? Math.round(v * 10) / 10 : null;
}

function roundInt(v) {
  return typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : null;
}

/** Признак Bz для Core.activityScore ('strong' | 'south' | null). */
export function bzActivityFlag(bz) {
  if (typeof bz !== 'number' || !Number.isFinite(bz)) return null;
  if (bz <= -10) return 'strong';
  if (bz <= -5) return 'south';
  return null;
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

function moonInfo(point, nowMs) {
  try {
    if (typeof Core.moonPhase !== 'function' || typeof Core.moonAltitude !== 'function') {
      return { up: false, illum: 0, waxing: true };
    }
    const d = new Date(nowMs);
    const phase = Core.moonPhase(d);
    const alt = Core.moonAltitude(d, point.lat, point.lon);
    return {
      up: alt > -1,
      illum: Math.round(phase.illumination * 100),
      waxing: !!phase.waxing
    };
  } catch {
    return { up: false, illum: 0, waxing: true };
  }
}

/** Читает актуальный снимок напрямую из D1 (для синхронизации между изолятами). */
async function readSavedSnapshot(env) {
  try {
    const row = await env.DB.prepare('SELECT value FROM meta WHERE key = ?').bind(WIDGET_META_KEY).first();
    if (row && row.value) {
      const parsed = JSON.parse(row.value);
      if (parsed && typeof parsed === 'object' && parsed.points) return parsed;
    }
  } catch { /* таблица meta может отсутствовать в старой схеме */ }
  return null;
}

function mergeValidPrevPoints(prev) {
  const out = {};
  if (!prev || prev.schema !== WIDGET_SCHEMA || !prev.points) return out;
  for (const [id, entry] of Object.entries(prev.points)) {
    if (entry && typeof entry === 'object' && typeof entry.at === 'number' && entry.at > 0) {
      out[id] = entry;
    }
  }
  return out;
}

async function writeSnapshot(env, snap) {
  memorySnapshot = snap;
  try {
    await env.DB.prepare(
      'INSERT INTO meta(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
    ).bind(WIDGET_META_KEY, JSON.stringify(snap)).run();
  } catch { /* запись кэша не должна ломать ответ */ }
}

function isFreshEntry(snap, pointId, nowMs) {
  if (!snap || snap.schema !== WIDGET_SCHEMA || !snap.points) return false;
  const entry = snap.points[pointId];
  const at = entry && typeof entry.at === 'number' ? entry.at : 0;
  return !!entry && at > 0 && nowMs - at <= WIDGET_FRESH_MS;
}

/**
 * Сохраняет данные, уже посчитанные в checkOnce, чтобы /widget не ходил
 * повторно в Open-Meteo за теми же точками. Всегда читает актуальный D1.
 */
export async function saveWidgetPoints(env, nowMs, patch) {
  if (!patch || !patch.points || !Object.keys(patch.points).length) return;
  const saved = await readSavedSnapshot(env);
  const prev = saved || memorySnapshot;
  const mergedPoints = mergeValidPrevPoints(prev);

  for (const [id, entry] of Object.entries(patch.points)) {
    if (!entry || typeof entry !== 'object') continue;
    mergedPoints[id] = {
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

  const merged = {
    schema: WIDGET_SCHEMA,
    updatedAt: nowMs,
    kp: patch.kp !== undefined ? round1(patch.kp) : (prev ? prev.kp : null),
    bz: patch.bz !== undefined ? round1(patch.bz) : (prev ? prev.bz : null),
    points: mergedPoints
  };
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

async function refreshSnapshot(env, nowMs, fetchFn, prevSnap) {
  const [kp, weatherList, bzReading, reports] = await Promise.all([
    loadKp(nowMs, fetchFn),
    loadAllClouds(fetchFn),
    loadBz(nowMs, fetchFn),
    reportSummary(env, nowMs).catch(() => ({ points: {} }))
  ]);

  if (!kp || !weatherList) {
    lastFailAt = nowMs;
    const why = !kp && !weatherList ? 'нет Kp и погоды' : (!kp ? 'нет Kp' : 'нет погоды Open-Meteo');
    await recordWorkerError(env, 'widget', new Error(why), nowMs);
    return null;
  }

  const bz = bzReading ? bzReading.bz : null;
  const bzFlag = bzActivityFlag(bz);
  // Сохраняем предыдущие валидные точки, чтобы частичный пропуск одной точки не превращался в 503.
  const points = mergeValidPrevPoints(prevSnap);
  let updatedCount = 0;
  const nowDate = new Date(nowMs);

  Core.POINTS.forEach((point, i) => {
    const w = weatherList[i];
    if (!w || !w.cloud) return;
    const rep = reports.points && reports.points[point.id];
    const seen = rep && rep.confirmed ? rep.devices : 0;
    const activity = { kp: kp.value, kpHour: kp.hourMax, bz: bzFlag };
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
    updatedCount++;
  });

  if (!updatedCount) {
    lastFailAt = nowMs;
    return null;
  }

  lastFailAt = 0;
  const snap = {
    schema: WIDGET_SCHEMA,
    updatedAt: nowMs,
    kp: round1(kp.value),
    bz: round1(bz),
    points
  };
  await writeSnapshot(env, snap);
  return snap;
}

function buildPayload(snap, point, lang, stale, nowMs) {
  const entry = snap.points[point.id];
  const t = TEXTS[lang] || TEXTS[DEFAULT_LANG];
  const dark = darkState(entry.alt);
  const level = entry.level || 'low';
  const thr = Core.kpThresholds ? round1(Core.kpThresholds(point).high) : 3;
  const precip = entry.precip || { type: 'none', intensity: 0 };
  const stamp = (typeof entry.at === 'number' && entry.at > 0) ? entry.at : snap.updatedAt;
  return {
    v: 1,
    schema: WIDGET_SCHEMA,
    point: { id: point.id, name: pointName(point, lang) },
    level,
    status: t.status[level] || t.status.low,
    hint: makeHint(level, dark, entry.cloud, lang),
    weatherLabel: makeWeatherLabel(precip, entry.cloud, lang),
    kp: snap.kp,
    kpThreshold: thr,
    bz: snap.bz,
    cloud: entry.cloud,
    temp: entry.temp !== undefined ? entry.temp : null,
    precip,
    aurora: auroraStrength(level, snap.kp, snap.bz, dark, thr),
    moon: moonInfo(point, nowMs || stamp),
    hours: Array.isArray(entry.hours) ? entry.hours : [],
    dark,
    reports: entry.seen || 0,
    stale: !!stale,
    updatedAt: stamp,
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

  // 1. Быстрый путь: свежий снимок уже в памяти этого изолята.
  if (isFreshEntry(memorySnapshot, point.id, nowMs)) {
    return [buildPayload(memorySnapshot, point, lang, false, nowMs), 200, false];
  }

  // 2. Перечитываем D1: другой изолят (cron) мог только что положить свежий снимок.
  const saved = await readSavedSnapshot(env);
  if (saved) {
    const savedAt = (saved.points && saved.points[point.id] && saved.points[point.id].at) || 0;
    const memAt = (memorySnapshot && memorySnapshot.points && memorySnapshot.points[point.id] && memorySnapshot.points[point.id].at) || 0;
    if (!memorySnapshot || saved.updatedAt >= (memorySnapshot.updatedAt || 0) || savedAt > memAt) {
      memorySnapshot = saved;
    }
  }

  const snap = memorySnapshot;
  if (isFreshEntry(snap, point.id, nowMs)) {
    return [buildPayload(snap, point, lang, false, nowMs), 200, false];
  }

  const fallbackEntry = snap && snap.points ? snap.points[point.id] : null;

  // 3. Короткий backoff после сбоя Open-Meteo/NOAA, чтобы не устраивать шторм запросов.
  if (lastFailAt > 0 && nowMs - lastFailAt < FAIL_BACKOFF_MS && fallbackEntry) {
    return [buildPayload(snap, point, lang, true, nowMs), 200, true];
  }

  // 4. Не делим общий промис между запросами: в Cloudflare Workers I/O привязан к текущему request.
  const updated = await refreshSnapshot(env, nowMs, fetchFn, snap);
  if (updated && updated.points && updated.points[point.id]) {
    const isFresh = isFreshEntry(updated, point.id, nowMs);
    return [buildPayload(updated, point, lang, !isFresh, nowMs), 200, !isFresh];
  }

  if (fallbackEntry) {
    return [buildPayload(snap, point, lang, true, nowMs), 200, true];
  }

  return [{ error: 'unavailable' }, 503, true];
}
