// Виджет северного сияния auroramurmansk.ru для iPhone (Scriptable).
//
// Как настроить точку: зажмите виджет -> «Изменить виджет» -> поле Parameter:
//   murmansk | teriberka | monchegorsk | lovozero | kirovsk | apatity | kandalaksha
// Можно указать язык через запятую, например: teriberka,en

const WIDGET_VER = 'v90';
const API_BASE = 'https://aurora-push.aurora-murmansk.workers.dev/widget';
const BUG_URL = 'https://aurora-push.aurora-murmansk.workers.dev/widget-bug';
const DEFAULT_POINT = 'murmansk';

const POINTS_META = {
  murmansk:    { lat: 68.9678, lon: 33.0992, thr: 3.0, names: { ru: 'Мурманск',   en: 'Murmansk',    zh: '摩尔曼斯克' } },
  teriberka:   { lat: 69.1609, lon: 35.1453, thr: 3.0, names: { ru: 'Териберка',  en: 'Teriberka',   zh: '捷里别尔卡' } },
  monchegorsk: { lat: 67.9397, lon: 32.8739, thr: 3.5, names: { ru: 'Мончегорск', en: 'Monchegorsk', zh: '蒙切哥尔斯克' } },
  lovozero:    { lat: 68.0056, lon: 35.0187, thr: 3.6, names: { ru: 'Ловозеро',   en: 'Lovozero',    zh: '洛沃泽罗' } },
  kirovsk:     { lat: 67.6148, lon: 33.6727, thr: 3.7, names: { ru: 'Кировск',    en: 'Kirovsk',     zh: '基洛夫斯克' } },
  apatity:     { lat: 67.5827, lon: 33.4134, thr: 3.7, names: { ru: 'Апатиты',    en: 'Apatity',     zh: '阿帕季特' } },
  kandalaksha: { lat: 67.1512, lon: 32.4128, thr: 3.8, names: { ru: 'Кандалакша', en: 'Kandalaksha', zh: '坎达拉克沙' } }
};
const VALID_POINTS = Object.keys(POINTS_META);
const VALID_LANGS = ['ru', 'en', 'zh'];
const SNOW_CODES = new Set([71, 73, 75, 77, 85, 86]);
const RAIN_CODES = new Set([51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82, 95, 96, 99]);

const LABELS = {
  ru: {
    clouds: 'Облака',
    seen: 'Видят',
    nextHours: 'Небо в ближайшие часы',
    threshold: 'порог',
    nt: 'нТл',
    cached: 'кэш',
    noData: 'Нет данных',
    noDataHint: 'Проверьте сеть и нажмите на виджет',
    widgetErr: 'Aurora · ошибка виджета',
    status: { high: 'Высокий шанс', mid: 'Средний шанс', low: 'Низкий шанс' },
    light: 'Сейчас светло, сияния не видно',
    highDark: 'Темно, ясно · смотрите на север',
    highTwilight: 'Сумерки · яркое сияние уже заметно',
    midCloudy: 'Шанс есть, но мешают облака',
    midClear: 'Слабое сияние возможно вдали от огней',
    lowCloudy: 'Плотная облачность',
    lowCalm: 'Спокойное магнитное поле',
    weather: {
      snow3: 'Сильный снег', snow2: 'Снегопад', snow1: 'Небольшой снег',
      rain3: 'Ливень', rain2: 'Дождь', rain1: 'Небольшой дождь',
      fog: 'Туман', overcast: 'Пасмурно', partly: 'Переменная', clear: 'Ясно'
    }
  },
  en: {
    clouds: 'Clouds',
    seen: 'Seen',
    nextHours: 'Sky next hours',
    threshold: 'thr',
    nt: 'nT',
    cached: 'cache',
    noData: 'No data',
    noDataHint: 'Check connection and tap widget',
    widgetErr: 'Aurora · widget error',
    status: { high: 'High chance', mid: 'Moderate chance', low: 'Low chance' },
    light: 'Too bright to see aurora',
    highDark: 'Dark and clear · look north',
    highTwilight: 'Twilight · bright aurora may show',
    midCloudy: 'Possible, but clouds are in the way',
    midClear: 'Faint aurora possible away from lights',
    lowCloudy: 'Heavy cloud cover',
    lowCalm: 'Quiet geomagnetic activity',
    weather: {
      snow3: 'Heavy snow', snow2: 'Snowfall', snow1: 'Light snow',
      rain3: 'Heavy rain', rain2: 'Rain', rain1: 'Light rain',
      fog: 'Fog', overcast: 'Overcast', partly: 'Partly cloudy', clear: 'Clear sky'
    }
  },
  zh: {
    clouds: '云量',
    seen: '目击',
    nextHours: '未来几小时云量',
    threshold: '阈值',
    nt: 'nT',
    cached: '缓存',
    noData: '暂无数据',
    noDataHint: '请检查网络并点击小组件',
    widgetErr: 'Aurora · 小组件错误',
    status: { high: '机会较高', mid: '机会中等', low: '机会较低' },
    light: '天色较亮，暂时看不到极光',
    highDark: '夜空晴朗 · 请朝北看',
    highTwilight: '暮光时段 · 较亮极光可能可见',
    midCloudy: '有机会，但云层较厚',
    midClear: '远离灯光可能看到微弱极光',
    lowCloudy: '云层较厚',
    lowCalm: '地磁活动较平静',
    weather: {
      snow3: '暴雪', snow2: '中雪', snow1: '小雪',
      rain3: '大雨', rain2: '降雨', rain1: '小雨',
      fog: '有雾', overcast: '阴天', partly: '多云', clear: '晴朗'
    }
  }
};

const ACCENT = {
  high: '#4dffb8',
  mid: '#ffd166',
  low: '#7cc4ff',
  light: '#b8dcff'
};

function isNum(v) {
  return typeof v === 'number' && isFinite(v);
}

function toNum(v) {
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}

function isValidPayload(d) {
  return !!(d && d.v === 1 && d.point && typeof d.point.name === 'string');
}

function parseParams() {
  const raw = (args.widgetParameter || '').trim().toLowerCase();
  const parts = raw ? raw.split(/[,\s]+/).filter(Boolean) : [];
  let point = DEFAULT_POINT;
  let lang = null;

  if (parts.length === 1 && VALID_LANGS.includes(parts[0])) {
    lang = parts[0];
  } else {
    if (VALID_POINTS.includes(parts[0])) point = parts[0];
    if (VALID_LANGS.includes(parts[1])) lang = parts[1];
  }

  if (!lang) {
    const sys = (Device.language() || 'ru').slice(0, 2).toLowerCase();
    lang = VALID_LANGS.includes(sys) ? sys : 'ru';
  }
  return { point, lang };
}

function cacheDir() {
  const fm = FileManager.local();
  const dir = fm.joinPath(fm.cacheDirectory(), 'aurora-murmansk-widget-v2');
  if (!fm.fileExists(dir)) fm.createDirectory(dir, true);
  return dir;
}

function cachePath(point, lang) {
  return FileManager.local().joinPath(cacheDir(), point + '_' + lang + '.json');
}

// Отправка баг-репорта в Telegram-бот (вызывается ПОСЛЕ Script.setWidget, замок ставится только при 2xx).
async function reportBug(point, msg, detail) {
  try {
    const fm = FileManager.local();
    const lockPath = fm.joinPath(cacheDir(), 'last_bug.txt');
    const now = Date.now();
    if (fm.fileExists(lockPath)) {
      const prev = Number(fm.readString(lockPath) || '0');
      if (isFinite(prev) && now - prev < 60 * 60 * 1000) return;
    }
    const req = new Request(BUG_URL);
    req.method = 'POST';
    req.timeoutInterval = 4;
    req.headers = { 'Content-Type': 'application/json' };
    req.body = JSON.stringify({
      platform: 'ios',
      v: WIDGET_VER,
      point,
      os: 'iOS ' + Device.systemVersion(),
      msg: String(msg || 'unknown').slice(0, 250),
      detail: String(detail || '').slice(0, 800)
    });
    await req.loadString();
    const code = req.response && req.response.statusCode;
    if (code >= 200 && code < 300) {
      fm.writeString(lockPath, String(now));
    }
  } catch (e) { /* сбой репорта не мешает виджету */ }
}

async function loadJson(url, timeoutSec) {
  const req = new Request(url);
  req.timeoutInterval = timeoutSec || 6;
  req.headers = { 'Cache-Control': 'no-cache' };
  return await req.loadJSON();
}

// Высота Солнца (градусы) для расчёта темноты при прямом запросе без Worker.
function solarAltitude(date, lat, lon) {
  const rad = Math.PI / 180;
  const d = (date.getTime() - Date.UTC(2000, 0, 1, 12)) / 86400000;
  const g = (357.529 + 0.98560028 * d) * rad;
  const q = 280.459 + 0.98564736 * d;
  const L = (q + 1.915 * Math.sin(g) + 0.020 * Math.sin(2 * g)) * rad;
  const eps = (23.439 - 0.00000036 * d) * rad;
  const dec = Math.asin(Math.sin(eps) * Math.sin(L));
  const ra = Math.atan2(Math.cos(eps) * Math.sin(L), Math.cos(L)) / rad;
  const gmst = (18.697374558 + 24.06570982441908 * d) % 24;
  const ha = (((gmst * 15 + lon - ra) % 360) + 540) % 360 - 180;
  const sinAlt = Math.sin(lat * rad) * Math.sin(dec) + Math.cos(lat * rad) * Math.cos(dec) * Math.cos(ha * rad);
  return Math.asin(Math.max(-1, Math.min(1, sinAlt))) / rad;
}

// Простая оценка фазы Луны для прямого fallback (новолуние 6 янв 2000).
function approxMoon(nowMs, dark) {
  const synodic = 29.53058867;
  const days = (nowMs - Date.UTC(2000, 0, 6, 18, 14)) / 86400000;
  const phase = ((days % synodic) + synodic) % synodic / synodic;
  const illum = Math.round((1 - Math.cos(phase * Math.PI * 2)) / 2 * 100);
  return { up: dark !== 'light' && illum >= 12, illum, waxing: phase < 0.5 };
}

function readPrecipDirect(cur) {
  if (!cur) return { type: 'none', intensity: 0 };
  const code = toNum(cur.weather_code);
  const snow = toNum(cur.snowfall);
  const rain = toNum(cur.rain);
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
  if (code === 45 || code === 48) return { type: 'fog', intensity: code === 48 ? 2 : 1 };
  return { type: 'none', intensity: 0 };
}

function effCloud(low, mid, high, total) {
  const l = toNum(low), m = toNum(mid), h = toNum(high);
  if (l !== null || m !== null || h !== null) {
    const t = (1 - (l || 0) / 100) * (1 - (m || 0) * 0.8 / 100) * (1 - (h || 0) * 0.35 / 100);
    return Math.round((1 - t) * 100);
  }
  const tot = toNum(total);
  return tot !== null ? Math.round(tot) : null;
}

// Запасной прямой путь (Open-Meteo + NOAA), если workers.dev заблокирован провайдером в РФ.
async function loadDirectFallback(pointId, lang) {
  const meta = POINTS_META[pointId] || POINTS_META.murmansk;
  const L = LABELS[lang] || LABELS.ru;
  const nowMs = Date.now();

  const omUrl = 'https://api.open-meteo.com/v1/forecast'
    + '?latitude=' + meta.lat + '&longitude=' + meta.lon
    + '&current=cloud_cover,cloud_cover_low,cloud_cover_mid,cloud_cover_high,temperature_2m,weather_code,snowfall,rain'
    + '&hourly=cloud_cover,cloud_cover_low,cloud_cover_mid,cloud_cover_high&forecast_hours=4'
    + '&models=icon_eu&timezone=UTC';
  const kpUrl = 'https://services.swpc.noaa.gov/json/planetary_k_index_1m.json';
  const bzUrl = 'https://services.swpc.noaa.gov/products/summary/solar-wind-mag-field.json';

  const [omRes, kpRes, bzRes] = await Promise.allSettled([
    loadJson(omUrl, 7),
    loadJson(kpUrl, 7),
    loadJson(bzUrl, 6)
  ]);

  const om = omRes.status === 'fulfilled' ? omRes.value : null;
  const kpArr = kpRes.status === 'fulfilled' ? kpRes.value : null;
  const bzObj = bzRes.status === 'fulfilled' ? bzRes.value : null;

  if (!om && !kpArr) throw new Error('direct_sources_unavailable');

  const cur = om && om.current;
  const cloud = cur ? effCloud(cur.cloud_cover_low, cur.cloud_cover_mid, cur.cloud_cover_high, cur.cloud_cover) : null;
  const temp = cur && toNum(cur.temperature_2m) !== null ? Math.round(toNum(cur.temperature_2m)) : null;
  const precip = readPrecipDirect(cur);

  const hours = [];
  if (om && om.hourly && Array.isArray(om.hourly.time)) {
    for (let i = 0; i < om.hourly.time.length && hours.length < 4; i++) {
      const iso = String(om.hourly.time[i]).replace(' ', 'T') + 'Z';
      const ts = Date.parse(iso);
      const hc = effCloud(
        om.hourly.cloud_cover_low && om.hourly.cloud_cover_low[i],
        om.hourly.cloud_cover_mid && om.hourly.cloud_cover_mid[i],
        om.hourly.cloud_cover_high && om.hourly.cloud_cover_high[i],
        om.hourly.cloud_cover && om.hourly.cloud_cover[i]
      );
      if (isFinite(ts) && hc !== null) hours.push({ at: ts, cloud: hc });
    }
  }

  let kp = null;
  if (Array.isArray(kpArr) && kpArr.length) {
    for (let i = kpArr.length - 1; i >= 0; i--) {
      const v = toNum(kpArr[i] && (kpArr[i].estimated_kp ?? kpArr[i].kp_index));
      if (v !== null) { kp = Math.round(v * 10) / 10; break; }
    }
  }

  let bz = null;
  const bzRow = Array.isArray(bzObj) ? bzObj[0] : bzObj;
  if (bzRow && toNum(bzRow.bz_gsm) !== null) bz = Math.round(toNum(bzRow.bz_gsm) * 10) / 10;

  const alt = solarAltitude(new Date(nowMs), meta.lat, meta.lon);
  const dark = alt <= -12 ? 'full' : (alt <= -6 ? 'twilight' : 'light');

  const thr = meta.thr;
  let level = 'low';
  if (dark !== 'light') {
    const actHigh = (kp !== null && kp >= thr) || (bz !== null && bz <= -10);
    const actMid = (kp !== null && kp >= thr - 1) || (bz !== null && bz <= -5);
    const skyClear = cloud === null || cloud <= 35;
    const skyPart = cloud === null || cloud <= 65;
    if (actHigh && skyClear && dark === 'full') level = 'high';
    else if ((actHigh && skyPart) || (actMid && skyClear)) level = 'mid';
  }

  let aurora = 0;
  if (dark !== 'light') {
    if (kp !== null && kp >= 6.5) aurora = 4;
    else if ((kp !== null && kp >= 5.0) || (level === 'high' && bz !== null && bz <= -8)) aurora = 3;
    else if (level === 'high' || (kp !== null && kp >= thr)) aurora = 2;
    else if (level === 'mid' || (kp !== null && kp >= thr - 0.8) || (bz !== null && bz <= -5)) aurora = 1;
  }

  const hint = dark === 'light' ? L.light
    : (level === 'high' ? (dark === 'full' ? L.highDark : L.highTwilight)
    : (level === 'mid' ? (cloud !== null && cloud > 65 ? L.midCloudy : L.midClear)
    : (cloud !== null && cloud > 65 ? L.lowCloudy : L.lowCalm)));

  const w = L.weather;
  const weatherLabel = precip.type === 'snow' ? (precip.intensity >= 3 ? w.snow3 : (precip.intensity === 2 ? w.snow2 : w.snow1))
    : precip.type === 'rain' ? (precip.intensity >= 3 ? w.rain3 : (precip.intensity === 2 ? w.rain2 : w.rain1))
    : precip.type === 'fog' ? w.fog
    : (cloud !== null && cloud >= 80 ? w.overcast : (cloud !== null && cloud >= 30 ? w.partly : w.clear));

  return {
    v: 1,
    schema: 2,
    point: { id: pointId, name: meta.names[lang] || meta.names.ru },
    level,
    status: L.status[level] || L.status.low,
    hint,
    weatherLabel,
    kp,
    kpThreshold: thr,
    bz,
    cloud,
    temp,
    precip,
    aurora,
    moon: approxMoon(nowMs, dark),
    hours,
    dark,
    reports: 0,
    stale: false,
    updatedAt: nowMs,
    url: 'https://auroramurmansk.ru/#point=' + pointId
  };
}

async function loadData(point, lang) {
  const fm = FileManager.local();
  const path = cachePath(point, lang);
  const url = API_BASE + '?point=' + encodeURIComponent(point) + '&lang=' + encodeURIComponent(lang);

  let workerErr = null;
  try {
    const data = await loadJson(url, 5.5);
    if (!isValidPayload(data)) throw new Error('invalid_widget_json');
    fm.writeString(path, JSON.stringify(data));
    return { data, offline: false, fetchErr: null };
  } catch (e) {
    workerErr = e;
  }

  // Если workers.dev заблокирован провайдером или не ответил -> идём напрямую в Open-Meteo + NOAA!
  try {
    const direct = await loadDirectFallback(point, lang);
    fm.writeString(path, JSON.stringify(direct));
    return { data: direct, offline: false, fetchErr: null };
  } catch (directErr) {
    let cached = null;
    if (fm.fileExists(path)) {
      try {
        const parsed = JSON.parse(fm.readString(path));
        if (isValidPayload(parsed)) cached = parsed;
      } catch (e) { /* повреждённый кэш игнорируем */ }
    }
    const reason = 'worker: ' + ((workerErr && workerErr.message) || workerErr)
      + ' | direct: ' + ((directErr && directErr.message) || directErr);
    return { data: cached, offline: true, fetchErr: new Error(reason) };
  }
}

function fmtNum(v, lang) {
  if (!isNum(v)) return '-';
  const s = v.toFixed(1);
  return lang === 'ru' ? s.replace('.', ',') : s;
}

function fmtTemp(v) {
  if (!isNum(v)) return '--°';
  const r = Math.round(v);
  return (r > 0 ? '+' : '') + r + '°';
}

function fmtTime(ms) {
  if (!isNum(ms) || ms <= 0) return '';
  const d = new Date(ms);
  if (isNaN(d.getTime())) return '';
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return hh + ':' + mm;
}

function fmtHour(ms) {
  if (!isNum(ms) || ms <= 0) return '';
  const d = new Date(ms);
  if (isNaN(d.getTime())) return '';
  return String(d.getHours()).padStart(2, '0') + ':00';
}

function makeRng(seed) {
  let s = (seed || 1337) % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function hexToRgb(hex) {
  const h = hex.replace('#', '');
  return [
    parseInt(h.slice(0, 2), 16),
    parseInt(h.slice(2, 4), 16),
    parseInt(h.slice(4, 6), 16)
  ];
}

function lerpColor(c1, c2, t) {
  const a = hexToRgb(c1);
  const b = hexToRgb(c2);
  const r = Math.round(a[0] + (b[0] - a[0]) * t);
  const g = Math.round(a[1] + (b[1] - a[1]) * t);
  const bl = Math.round(a[2] + (b[2] - a[2]) * t);
  const toHex = n => n.toString(16).padStart(2, '0');
  return new Color('#' + toHex(r) + toHex(g) + toHex(bl));
}

function drawSkyGradient(ctx, w, h, dark, aurora) {
  let stops;
  if (dark === 'light') {
    stops = ['#1a3d66', '#2b5f92', '#4780b2'];
  } else if (dark === 'twilight') {
    stops = ['#111c3d', '#2d2859', '#543c64'];
  } else if (aurora >= 4) {
    stops = ['#0b0e28', '#19224d', '#114149'];
  } else if (aurora >= 3) {
    stops = ['#071226', '#0c3040', '#124a52'];
  } else if (aurora >= 1) {
    stops = ['#071428', '#102d47', '#17425c'];
  } else {
    stops = ['#081428', '#12294a', '#1d4166'];
  }

  const steps = 48;
  for (let i = 0; i < steps; i++) {
    const t = i / (steps - 1);
    const col = t < 0.5
      ? lerpColor(stops[0], stops[1], t * 2)
      : lerpColor(stops[1], stops[2], (t - 0.5) * 2);
    ctx.setFillColor(col);
    ctx.fillRect(new Rect(0, Math.floor((h / steps) * i), w, Math.ceil(h / steps) + 2));
  }

  const glowColor = aurora >= 2 ? '#35d6e8' : (dark === 'twilight' ? '#9b7bff' : '#4a88c2');
  ctx.setFillColor(new Color(glowColor, 0.14));
  ctx.fillEllipse(new Rect(w * 0.12, h * 0.48, w * 0.9, h * 0.52));
}

function drawMoon(ctx, w, h, moon, cloud, dark) {
  if (!moon || !moon.up || dark === 'light') return;
  const cx = w * 0.66;
  const cy = h * 0.25;
  const r = w > 500 ? 15 : 11;
  const dim = cloud > 80 ? 0.45 : (cloud > 45 ? 0.72 : 1);

  [4.4, 3.3, 2.4, 1.7, 1.25].forEach((mult, idx) => {
    const a = (0.035 + idx * 0.028) * dim;
    ctx.setFillColor(new Color('#cce6ff', a));
    ctx.fillEllipse(new Rect(cx - r * mult, cy - r * mult, r * mult * 2, r * mult * 2));
  });

  if (cloud < 85) {
    ctx.setFillColor(new Color('#f2f8ff', 0.94 * dim));
    ctx.fillEllipse(new Rect(cx - r, cy - r, r * 2, r * 2));
    const illum = isNum(moon.illum) ? moon.illum : 70;
    if (illum < 82) {
      const shift = (illum / 100) * r * 1.45 * (moon.waxing ? -1 : 1);
      ctx.setFillColor(new Color('#0d1f3a', 0.96));
      ctx.fillEllipse(new Rect(cx - r + shift, cy - r, r * 2, r * 2));
    }
  }
}

function drawStars(ctx, w, h, cloud, dark, rng) {
  if (dark === 'light') return;
  const clearFactor = Math.max(0.08, 1 - (cloud || 0) / 105);
  const twi = dark === 'twilight' ? 0.5 : 1;
  const count = Math.round((w > 500 ? 90 : 48) * clearFactor * twi);
  for (let i = 0; i < count; i++) {
    const x = rng() * w;
    const y = rng() * h * 0.68;
    const r = 0.6 + rng() * 1.4;
    const alpha = (0.28 + rng() * 0.68) * clearFactor * twi;
    ctx.setFillColor(new Color('#eef7ff', alpha));
    ctx.fillEllipse(new Rect(x - r, y - r, r * 2, r * 2));
    if (i < 6 && clearFactor > 0.45) {
      ctx.setFillColor(new Color('#bfe2ff', alpha * 0.28));
      ctx.fillEllipse(new Rect(x - r * 3.2, y - r * 3.2, r * 6.4, r * 6.4));
    }
  }
}

function drawAuroraWave(ctx, w, baseY, amp, heightUp, colorHex, alpha, phase) {
  const segs = 44;
  const stepX = w / segs;
  const ys = [];
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    ys.push(baseY + Math.sin(t * 7.2 + phase) * amp + Math.cos(t * 3.8 - phase * 0.7) * (amp * 0.45));
  }

  const layers = [
    { up: heightUp * 1.45, down: heightUp * 0.16, a: alpha * 0.14 },
    { up: heightUp * 1.05, down: heightUp * 0.12, a: alpha * 0.20 },
    { up: heightUp * 0.70, down: heightUp * 0.08, a: alpha * 0.26 },
    { up: heightUp * 0.40, down: heightUp * 0.05, a: alpha * 0.34 },
    { up: heightUp * 0.16, down: heightUp * 0.03, a: alpha * 0.46 }
  ];

  layers.forEach(L => {
    const p = new Path();
    p.move(new Point(0, ys[0] + L.down));
    for (let i = 1; i <= segs; i++) {
      p.addLine(new Point(i * stepX, ys[i] + L.down));
    }
    for (let i = segs; i >= 0; i--) {
      const crest = 0.78 + 0.28 * Math.sin(i * 0.32 + phase * 1.3);
      p.addLine(new Point(i * stepX, ys[i] - L.up * crest));
    }
    p.closeSubpath();
    ctx.addPath(p);
    ctx.setFillColor(new Color(colorHex, L.a));
    ctx.fillPath();
  });
}

function drawAurora(ctx, w, h, strength, cloud, rng) {
  if (!strength || strength <= 0) return;
  const cloudDim = cloud > 80 ? 0.74 : (cloud > 45 ? 0.88 : 1);
  const p1 = rng() * 6.28;
  const p2 = rng() * 6.28;

  if (strength >= 4) {
    drawAuroraWave(ctx, w, h * 0.34, h * 0.06, h * 0.34, '#ff6fae', 0.46 * cloudDim, p2 + 1.2);
    drawAuroraWave(ctx, w, h * 0.44, h * 0.07, h * 0.36, '#9b7bff', 0.56 * cloudDim, p1 + 0.7);
    drawAuroraWave(ctx, w, h * 0.54, h * 0.06, h * 0.30, '#35d6e8', 0.62 * cloudDim, p2);
    drawAuroraWave(ctx, w, h * 0.62, h * 0.05, h * 0.22, '#4dffb8', 0.78 * cloudDim, p1);
  } else if (strength === 3) {
    drawAuroraWave(ctx, w, h * 0.42, h * 0.06, h * 0.32, '#9b7bff', 0.42 * cloudDim, p2 + 0.6);
    drawAuroraWave(ctx, w, h * 0.53, h * 0.06, h * 0.28, '#35d6e8', 0.52 * cloudDim, p1 + 0.2);
    drawAuroraWave(ctx, w, h * 0.61, h * 0.05, h * 0.20, '#4dffb8', 0.70 * cloudDim, p1);
  } else if (strength === 2) {
    drawAuroraWave(ctx, w, h * 0.52, h * 0.05, h * 0.24, '#35d6e8', 0.38 * cloudDim, p2);
    drawAuroraWave(ctx, w, h * 0.60, h * 0.04, h * 0.18, '#4dffb8', 0.56 * cloudDim, p1);
  } else {
    drawAuroraWave(ctx, w, h * 0.62, h * 0.04, h * 0.15, '#4dffb8', 0.36 * cloudDim, p1);
  }
}

function drawClouds(ctx, w, h, cloud, dark, aurora) {
  if (!cloud || cloud < 35) return;
  const k = Math.min(1, (cloud - 30) / 70);
  const topTint = dark === 'light' ? '#eef6ff' : (aurora >= 2 ? '#6ee8d8' : '#8cb8e4');
  const bodyCol = dark === 'light' ? '#c8ddf0' : '#193354';

  const puffs = [
    [-0.08, 0.04, 0.34, 0.20], [0.12, -0.02, 0.36, 0.22], [0.36, 0.03, 0.38, 0.21],
    [0.58, -0.03, 0.36, 0.22], [0.76, 0.05, 0.34, 0.20], [0.02, 0.14, 0.38, 0.19],
    [0.28, 0.16, 0.42, 0.18], [0.56, 0.14, 0.40, 0.19], [0.78, 0.18, 0.32, 0.17]
  ];
  const limit = cloud >= 75 ? puffs.length : 5;
  for (let i = 0; i < limit; i++) {
    const b = puffs[i];
    const x = w * b[0];
    const y = h * b[1];
    const rw = w * b[2];
    const rh = h * b[3];
    ctx.setFillColor(new Color(topTint, 0.07 * k));
    ctx.fillEllipse(new Rect(x, y - 4, rw, rh));
    ctx.setFillColor(new Color(bodyCol, 0.14 * k));
    ctx.fillEllipse(new Rect(x + 6, y + 5, rw * 0.92, rh * 0.86));
  }
}

function drawPrecip(ctx, w, h, precip, rng) {
  if (!precip || !precip.type || precip.type === 'none' || !precip.intensity) return;
  const intensity = Math.min(3, Math.max(1, precip.intensity));
  const scale = w > 500 ? 1.45 : 1;

  if (precip.type === 'snow') {
    const counts = [0, 26, 58, 108];
    const count = Math.round(counts[intensity] * scale);
    for (let i = 0; i < count; i++) {
      const x = rng() * w;
      const y = rng() * h * 0.94;
      const depth = rng();
      const r = 1.1 + depth * (intensity === 3 ? 3.0 : 2.3);
      const textFade = y < h * 0.46 ? 0.58 : 1;
      const alpha = (0.28 + depth * 0.58) * textFade;
      ctx.setFillColor(new Color('#e8f4ff', alpha * 0.24));
      ctx.fillEllipse(new Rect(x - r * 2.1, y - r * 2.1, r * 4.2, r * 4.2));
      ctx.setFillColor(new Color('#ffffff', alpha));
      ctx.fillEllipse(new Rect(x - r, y - r, r * 2, r * 2));
    }
    if (intensity === 3) {
      ctx.setFillColor(new Color('#dff0ff', 0.12));
      ctx.fillEllipse(new Rect(-w * 0.1, h * 0.68, w * 1.2, h * 0.26));
    }
  } else if (precip.type === 'rain') {
    const counts = [0, 28, 60, 100];
    const count = Math.round(counts[intensity] * scale);
    for (let i = 0; i < count; i++) {
      const x = rng() * w;
      const y = rng() * h * 0.9;
      const len = 10 + rng() * (intensity * 5.5);
      const p = new Path();
      p.move(new Point(x, y));
      p.addLine(new Point(x - len * 0.24, y + len));
      ctx.addPath(p);
      ctx.setStrokeColor(new Color('#b0dcff', (0.22 + rng() * 0.38) * (y < h * 0.45 ? 0.6 : 1)));
      ctx.setLineWidth(1.1 + (intensity === 3 ? 0.5 : 0));
      ctx.strokePath();
    }
  } else if (precip.type === 'fog') {
    const alpha = intensity >= 2 ? 0.22 : 0.14;
    ctx.setFillColor(new Color('#d5e6f7', alpha));
    ctx.fillEllipse(new Rect(-w * 0.2, h * 0.56, w * 1.4, h * 0.26));
    ctx.fillEllipse(new Rect(-w * 0.1, h * 0.66, w * 1.2, h * 0.22));
  }
}

function drawHills(ctx, w, h, dark, aurora, rng) {
  const far = new Path();
  far.move(new Point(0, h));
  far.addLine(new Point(0, h * 0.74));
  far.addCurve(new Point(w * 0.36, h * 0.67), new Point(w * 0.13, h * 0.64), new Point(w * 0.25, h * 0.71));
  far.addCurve(new Point(w * 0.75, h * 0.72), new Point(w * 0.50, h * 0.61), new Point(w * 0.63, h * 0.74));
  far.addCurve(new Point(w, h * 0.66), new Point(w * 0.86, h * 0.68), new Point(w * 0.94, h * 0.64));
  far.addLine(new Point(w, h));
  far.closeSubpath();
  ctx.addPath(far);
  ctx.setFillColor(new Color(dark === 'light' ? '#1c3857' : '#0f223b', 0.85));
  ctx.fillPath();

  const ridge = new Path();
  ridge.move(new Point(0, h * 0.74));
  ridge.addCurve(new Point(w * 0.36, h * 0.67), new Point(w * 0.13, h * 0.64), new Point(w * 0.25, h * 0.71));
  ridge.addCurve(new Point(w * 0.75, h * 0.72), new Point(w * 0.50, h * 0.61), new Point(w * 0.63, h * 0.74));
  ridge.addCurve(new Point(w, h * 0.66), new Point(w * 0.86, h * 0.68), new Point(w * 0.94, h * 0.64));
  ctx.addPath(ridge);
  ctx.setStrokeColor(new Color(aurora >= 2 ? '#4dffb8' : '#7cc4ff', 0.28));
  ctx.setLineWidth(1.6);
  ctx.strokePath();

  const near = new Path();
  near.move(new Point(0, h));
  near.addLine(new Point(0, h * 0.82));
  near.addCurve(new Point(w * 0.45, h * 0.79), new Point(w * 0.18, h * 0.75), new Point(w * 0.31, h * 0.83));
  near.addCurve(new Point(w, h * 0.78), new Point(w * 0.66, h * 0.72), new Point(w * 0.84, h * 0.82));
  near.addLine(new Point(w, h));
  near.closeSubpath();
  ctx.addPath(near);
  ctx.setFillColor(new Color('#060d19', 0.92));
  ctx.fillPath();

  if (dark !== 'light') {
    const lights = w > 500 ? 14 : 7;
    for (let i = 0; i < lights; i++) {
      const lx = w * (0.08 + rng() * 0.84);
      const ly = h * (0.78 + rng() * 0.05);
      const lr = 1.0 + rng() * 1.1;
      ctx.setFillColor(new Color('#ffd58a', 0.45 + rng() * 0.4));
      ctx.fillEllipse(new Rect(lx - lr, ly - lr, lr * 2, lr * 2));
    }
  }
}

function renderSceneImage(data, family) {
  const dims = family === 'small' ? [340, 340] : (family === 'large' ? [720, 720] : [720, 340]);
  const w = dims[0];
  const h = dims[1];
  const ctx = new DrawContext();
  ctx.size = new Size(w, h);
  ctx.opaque = true;
  ctx.respectScreenScale = false;

  const dark = (data && data.dark) || 'full';
  const cloud = data && isNum(data.cloud) ? data.cloud : 50;
  const aurora = data && isNum(data.aurora) ? data.aurora : 0;
  const precip = (data && data.precip) || { type: 'none', intensity: 0 };
  const moon = (data && data.moon) || null;
  const seed = Math.floor(((data && isNum(data.updatedAt) ? data.updatedAt : Date.now())) / (15 * 60 * 1000));
  const rng = makeRng(seed);

  drawSkyGradient(ctx, w, h, dark, aurora);
  drawStars(ctx, w, h, cloud, dark, rng);
  drawMoon(ctx, w, h, moon, cloud, dark);
  drawAurora(ctx, w, h, aurora, cloud, rng);
  drawClouds(ctx, w, h, cloud, dark, aurora);
  drawHills(ctx, w, h, dark, aurora, rng);
  drawPrecip(ctx, w, h, precip, rng);

  for (let i = 0; i < 8; i++) {
    const a = 0.22 * (1 - i / 8);
    ctx.setFillColor(new Color('#050c18', a));
    ctx.fillRect(new Rect(0, Math.floor((h * 0.42 / 8) * i), w, Math.ceil(h * 0.42 / 8) + 1));
  }

  return ctx.getImage();
}

function renderKpBarImage(kp, threshold, width, height) {
  const ctx = new DrawContext();
  ctx.size = new Size(width, height);
  ctx.opaque = false;
  ctx.respectScreenScale = false;

  const segs = 9;
  const gap = 4;
  const segW = (width - gap * (segs - 1)) / segs;
  const barY = 3;
  const barH = height - 6;
  const val = isNum(kp) ? Math.max(0, Math.min(9, kp)) : 0;

  for (let i = 0; i < segs; i++) {
    const x = i * (segW + gap);
    const fill = Math.max(0, Math.min(1, val - i));
    const bgPath = new Path();
    bgPath.addRoundedRect(new Rect(x, barY, segW, barH), 3, 3);
    ctx.addPath(bgPath);
    ctx.setFillColor(new Color('#ffffff', 0.18));
    ctx.fillPath();

    if (fill > 0) {
      const col = i >= 6 ? '#ff6fae' : (i >= 4 ? '#9b7bff' : (i >= 2 ? '#4dffb8' : '#35d6e8'));
      const fgPath = new Path();
      fgPath.addRoundedRect(new Rect(x, barY, Math.max(4, segW * fill), barH), 3, 3);
      ctx.addPath(fgPath);
      ctx.setFillColor(new Color(col, 0.96));
      ctx.fillPath();
    }
  }

  if (isNum(threshold) && threshold > 0 && threshold < 9) {
    const tx = (threshold / 9) * width;
    ctx.setFillColor(new Color('#ffffff', 0.92));
    ctx.fillRect(new Rect(tx - 1, 0, 2, height));
  }

  return ctx.getImage();
}

function renderCircularGauge(kp, lang) {
  const size = 96;
  const ctx = new DrawContext();
  ctx.size = new Size(size, size);
  ctx.opaque = false;
  ctx.respectScreenScale = false;

  const cx = size / 2;
  const cy = size / 2;
  const r = 38;
  const steps = 36;
  const val = isNum(kp) ? Math.max(0, Math.min(9, kp)) : 0;
  const filledSteps = Math.round((val / 9) * steps);

  for (let i = 0; i < steps; i++) {
    const angle = (-Math.PI * 0.5) + (i / steps) * Math.PI * 2;
    const x = cx + Math.cos(angle) * r;
    const y = cy + Math.sin(angle) * r;
    ctx.setFillColor(new Color('#ffffff', i < filledSteps ? 0.95 : 0.22));
    ctx.fillEllipse(new Rect(x - 3, y - 3, 6, 6));
  }

  ctx.setTextAlignedCenter();
  ctx.setTextColor(Color.white());
  ctx.setFont(Font.boldSystemFont(27));
  ctx.drawTextInRect(fmtNum(kp, lang), new Rect(0, 26, size, 34));
  ctx.setFont(Font.mediumSystemFont(13));
  ctx.setTextColor(new Color('#ffffff', 0.8));
  ctx.drawTextInRect('Kp', new Rect(0, 56, size, 18));

  return ctx.getImage();
}

function addSymbol(stack, name, size, colorHex) {
  const sym = SFSymbol.named(name);
  if (!sym) return;
  sym.applyFont(Font.semiboldSystemFont(size));
  const img = stack.addImage(sym.image);
  img.imageSize = new Size(size, size);
  img.tintColor = new Color(colorHex || '#e8f1f5');
}

function weatherSymbolName(data) {
  const p = data && data.precip;
  if (p && p.type === 'snow') return 'snowflake';
  if (p && p.type === 'rain') return 'cloud.rain.fill';
  if (p && p.type === 'fog') return 'cloud.fog.fill';
  const cl = data && isNum(data.cloud) ? data.cloud : 0;
  if (data && data.dark === 'light') return cl > 60 ? 'cloud.sun.fill' : 'sun.max.fill';
  return cl > 60 ? 'cloud.moon.fill' : 'moon.stars.fill';
}

function metricBoxWidth(family) {
  const sw = (Device.screenSize && Device.screenSize().width) || 390;
  if (family === 'small') {
    const inner = (sw <= 375 ? 141 : 155) - 24;
    return Math.floor((inner - 6) / 2);
  }
  const inner = (sw <= 375 ? 292 : (sw >= 428 ? 360 : 329)) - 28;
  return Math.floor((inner - 16) / 3);
}

function addMetricBox(parent, symbolName, label, value, accentHex, boxW, isSmall) {
  const box = parent.addStack();
  box.layoutVertically();
  box.size = new Size(boxW, 0);
  box.backgroundColor = new Color('#081426', 0.68);
  box.borderColor = new Color('#7ec4dc', 0.30);
  box.borderWidth = 1;
  box.cornerRadius = 11;
  box.setPadding(isSmall ? 5 : 6, isSmall ? 7 : 9, isSmall ? 5 : 6, isSmall ? 7 : 9);

  const top = box.addStack();
  top.centerAlignContent();
  addSymbol(top, symbolName, 10, accentHex || '#a7c4e0');
  top.addSpacer(4);
  const l = top.addText(String(label || ''));
  l.font = Font.mediumSystemFont(10);
  l.textColor = new Color('#b5cde6');
  l.lineLimit = 1;
  l.minimumScaleFactor = 0.72;
  top.addSpacer();

  box.addSpacer(2);
  const valRow = box.addStack();
  valRow.centerAlignContent();
  const v = valRow.addText(String(value || '-'));
  v.font = Font.boldSystemFont(isSmall ? 14 : 15);
  v.textColor = accentHex ? new Color(accentHex) : Color.white();
  v.lineLimit = 1;
  v.minimumScaleFactor = 0.72;
  valRow.addSpacer();
}

function buildLockCircular(data, lang) {
  const w = new ListWidget();
  w.url = (data && data.url) || 'https://auroramurmansk.ru';
  const img = w.addImage(renderCircularGauge(data ? data.kp : null, lang));
  img.centerAlignImage();
  return w;
}

function buildLockInline(data, lang) {
  const w = new ListWidget();
  const L = LABELS[lang] || LABELS.ru;
  w.url = (data && data.url) || 'https://auroramurmansk.ru';
  const text = data
    ? String(data.point.name) + ' · Kp ' + fmtNum(data.kp, lang) + (isNum(data.temp) ? ' · ' + fmtTemp(data.temp) : '')
    : L.noData;
  const el = w.addText(text);
  el.lineLimit = 1;
  return w;
}

function buildLockRectangular(data, lang) {
  const w = new ListWidget();
  const L = LABELS[lang] || LABELS.ru;
  w.url = (data && data.url) || 'https://auroramurmansk.ru';

  const tempStr = data && isNum(data.temp) ? ' ' + fmtTemp(data.temp) : '';
  const title = w.addText(data ? String(data.point.name) + tempStr + ' · ' + String(data.status || '') : L.noData);
  title.font = Font.boldSystemFont(12);
  title.lineLimit = 1;

  w.addSpacer(2);
  const cloudStr = data && isNum(data.cloud) ? data.cloud + '%' : '-';
  const line = data
    ? 'Kp ' + fmtNum(data.kp, lang) + ' · Bz ' + fmtNum(data.bz, lang) + ' · ' + cloudStr
    : L.noDataHint;
  const sub = w.addText(line);
  sub.font = Font.regularSystemFont(10.5);
  sub.textOpacity = 0.88;
  sub.lineLimit = 1;

  if (data) {
    w.addSpacer(3);
    const bar = w.addImage(renderKpBarImage(data.kp, data.kpThreshold, 240, 10));
    bar.imageSize = new Size(120, 5);
  }
  return w;
}

function buildHomeWidget(data, lang, offline, family, errText) {
  const w = new ListWidget();
  const L = LABELS[lang] || LABELS.ru;
  const accentHex = !data ? ACCENT.low : (data.dark === 'light' ? ACCENT.light : (ACCENT[data.level] || ACCENT.low));

  w.backgroundImage = renderSceneImage(data, family);
  w.setPadding(12, family === 'small' ? 12 : 14, 12, family === 'small' ? 12 : 14);
  w.url = (data && data.url) || 'https://auroramurmansk.ru';
  w.refreshAfterDate = new Date(Date.now() + 15 * 60 * 1000);

  if (!data) {
    const t = w.addText(L.noData);
    t.font = Font.boldSystemFont(15);
    t.textColor = Color.white();
    w.addSpacer(4);
    const h = w.addText(L.noDataHint);
    h.font = Font.regularSystemFont(12);
    h.textColor = new Color('#b5cde6');
    if (errText) {
      w.addSpacer(6);
      const d = w.addText(String(errText).slice(0, 90));
      d.font = Font.regularSystemFont(9.5);
      d.textColor = new Color('#8ea8c7');
      d.lineLimit = 2;
    }
    return w;
  }

  const stamp = fmtTime(data.updatedAt) + (offline || data.stale ? ' · ' + L.cached : '');
  const boxW = metricBoxWidth(family);

  if (family === 'small') {
    const header = w.addStack();
    header.centerAlignContent();
    addSymbol(header, 'location.fill', 10, accentHex);
    header.addSpacer(3);
    const city = header.addText(String(data.point.name || ''));
    city.font = Font.semiboldSystemFont(12);
    city.textColor = new Color('#eef6ff');
    city.lineLimit = 1;
    city.minimumScaleFactor = 0.75;
    header.addSpacer(4);
    addSymbol(header, weatherSymbolName(data), 11, '#d9ebff');
    header.addSpacer(2);
    const tEl = header.addText(fmtTemp(data.temp));
    tEl.font = Font.boldSystemFont(12);
    tEl.textColor = Color.white();
    tEl.lineLimit = 1;
    tEl.minimumScaleFactor = 0.8;

    w.addSpacer(6);
    const statusEl = w.addText(String(data.status || ''));
    statusEl.font = Font.boldSystemFont(17);
    statusEl.textColor = new Color(accentHex);
    statusEl.lineLimit = 1;
    statusEl.minimumScaleFactor = 0.72;

    w.addSpacer(4);
    const barImg = w.addImage(renderKpBarImage(data.kp, data.kpThreshold, 216, 14));
    barImg.imageSize = new Size(108, 7);

    w.addSpacer();
    const row = w.addStack();
    row.centerAlignContent();
    addMetricBox(row, 'sparkles', 'Kp', fmtNum(data.kp, lang), accentHex, boxW, true);
    row.addSpacer(6);
    const smallCloud = isNum(data.cloud) ? data.cloud + '%' : '-';
    addMetricBox(row, 'cloud.fill', L.clouds, smallCloud, '#e8f1f5', boxW, true);
    return w;
  }

  const topRow = w.addStack();
  topRow.topAlignContent();

  const leftCol = topRow.addStack();
  leftCol.layoutVertically();

  const locRow = leftCol.addStack();
  locRow.centerAlignContent();
  addSymbol(locRow, 'location.fill', 10, accentHex);
  locRow.addSpacer(4);
  const city = locRow.addText(String(data.point.name || ''));
  city.font = Font.semiboldSystemFont(12.5);
  city.textColor = new Color('#eef6ff');
  city.lineLimit = 1;
  city.minimumScaleFactor = 0.78;
  if (isNum(data.reports) && data.reports > 0) {
    locRow.addSpacer(6);
    addSymbol(locRow, 'eye.fill', 10, '#4dffb8');
    locRow.addSpacer(2);
    const rep = locRow.addText(String(data.reports));
    rep.font = Font.boldSystemFont(11);
    rep.textColor = new Color('#4dffb8');
  }

  leftCol.addSpacer(3);
  const statusEl = leftCol.addText(String(data.status || ''));
  statusEl.font = Font.boldSystemFont(19);
  statusEl.textColor = new Color(accentHex);
  statusEl.lineLimit = 1;
  statusEl.minimumScaleFactor = 0.75;

  if (data.hint) {
    leftCol.addSpacer(2);
    const hintEl = leftCol.addText(String(data.hint));
    hintEl.font = Font.regularSystemFont(11.5);
    hintEl.textColor = new Color('#dce9f7');
    hintEl.lineLimit = 1;
    hintEl.minimumScaleFactor = 0.8;
  }

  topRow.addSpacer(6);

  const rightCol = topRow.addStack();
  rightCol.layoutVertically();
  rightCol.size = new Size(92, 0);

  const tempRow = rightCol.addStack();
  tempRow.centerAlignContent();
  tempRow.addSpacer();
  addSymbol(tempRow, weatherSymbolName(data), 15, '#dff0ff');
  tempRow.addSpacer(4);
  const tempEl = tempRow.addText(fmtTemp(data.temp));
  tempEl.font = Font.boldSystemFont(21);
  tempEl.textColor = Color.white();
  tempEl.lineLimit = 1;
  tempEl.minimumScaleFactor = 0.75;

  if (data.weatherLabel) {
    const wRow = rightCol.addStack();
    wRow.addSpacer();
    const wl = wRow.addText(String(data.weatherLabel));
    wl.font = Font.mediumSystemFont(10.5);
    wl.textColor = new Color('#c4dcf5');
    wl.lineLimit = 1;
    wl.minimumScaleFactor = 0.75;
  }

  const timeRow = rightCol.addStack();
  timeRow.addSpacer();
  const timeEl = timeRow.addText(stamp);
  timeEl.font = Font.regularSystemFont(9.5);
  timeEl.textColor = new Color('#9cb8d6');
  timeEl.lineLimit = 1;
  timeEl.minimumScaleFactor = 0.75;

  w.addSpacer(7);
  const kpRow = w.addStack();
  kpRow.centerAlignContent();
  const barImg = kpRow.addImage(renderKpBarImage(data.kp, data.kpThreshold, 344, 16));
  barImg.imageSize = new Size(172, 8);
  kpRow.addSpacer(6);
  if (isNum(data.kpThreshold)) {
    const thrText = kpRow.addText(L.threshold + ' Kp ' + fmtNum(data.kpThreshold, lang));
    thrText.font = Font.mediumSystemFont(10);
    thrText.textColor = new Color('#b5cde6');
    thrText.lineLimit = 1;
    thrText.minimumScaleFactor = 0.78;
  }

  w.addSpacer();

  const kpText = fmtNum(data.kp, lang);
  const bzSouth = isNum(data.bz) && data.bz <= -5;
  const bzText = isNum(data.bz) ? fmtNum(data.bz, lang) + ' ' + L.nt : '-';
  const cloudText = isNum(data.cloud) ? data.cloud + '%' : '-';

  const row = w.addStack();
  row.centerAlignContent();
  addMetricBox(row, 'sparkles', 'Kp', kpText, accentHex, boxW, false);
  row.addSpacer(8);
  addMetricBox(row, bzSouth ? 'arrow.down' : 'arrow.up', 'Bz', bzText, bzSouth ? '#4dffb8' : '#eef6ff', boxW, false);
  row.addSpacer(8);
  addMetricBox(row, weatherSymbolName(data), L.clouds, cloudText, '#eef6ff', boxW, false);

  const validHours = Array.isArray(data.hours)
    ? data.hours.filter(item => item && isNum(item.at) && isNum(item.cloud)).slice(0, 4)
    : [];
  if (family === 'large' && validHours.length) {
    w.addSpacer(12);
    const section = w.addStack();
    section.layoutVertically();
    section.backgroundColor = new Color('#081426', 0.66);
    section.borderColor = new Color('#7ec4dc', 0.28);
    section.borderWidth = 1;
    section.cornerRadius = 12;
    section.setPadding(8, 12, 8, 12);

    const hTitle = section.addText(L.nextHours);
    hTitle.font = Font.mediumSystemFont(10.5);
    hTitle.textColor = new Color('#b5cde6');
    section.addSpacer(6);

    const hRow = section.addStack();
    hRow.centerAlignContent();
    validHours.forEach((item, idx) => {
      if (idx > 0) hRow.addSpacer();
      const col = hRow.addStack();
      col.layoutVertically();
      col.centerAlignContent();

      const tm = col.addText(fmtHour(item.at));
      tm.font = Font.mediumSystemFont(10);
      tm.textColor = new Color('#a7c4e0');

      col.addSpacer(3);
      const clearPct = Math.max(0, 100 - item.cloud);
      const pill = col.addText(Math.round(item.cloud) + '%');
      pill.font = Font.boldSystemFont(13);
      pill.textColor = clearPct >= 65 ? new Color('#4dffb8') : (clearPct >= 35 ? new Color('#ffd166') : new Color('#9ab4cf'));
    });
  }

  return w;
}

async function run() {
  const { point, lang } = parseParams();
  const L = LABELS[lang] || LABELS.ru;
  try {
    const { data, offline, fetchErr } = await loadData(point, lang);
    const family = config.widgetFamily || 'medium';

    let widget;
    if (family === 'accessoryCircular') {
      widget = buildLockCircular(data, lang);
    } else if (family === 'accessoryInline') {
      widget = buildLockInline(data, lang);
    } else if (family === 'accessoryRectangular') {
      widget = buildLockRectangular(data, lang);
    } else {
      widget = buildHomeWidget(data, lang, offline, family, fetchErr && fetchErr.message);
    }

    if (config.runsInWidget) {
      Script.setWidget(widget);
    } else {
      await widget.presentMedium();
    }

    if (fetchErr) {
      const msg = String((fetchErr && fetchErr.message) || fetchErr);
      if (!/offline|not connected/i.test(msg)) {
        await reportBug(point, 'fetch_failed: ' + msg, API_BASE);
      }
    }
  } catch (err) {
    const fallback = new ListWidget();
    fallback.backgroundColor = new Color('#081428');
    const txt = fallback.addText(L.widgetErr);
    txt.textColor = Color.white();
    txt.font = Font.boldSystemFont(14);
    if (config.runsInWidget) Script.setWidget(fallback);
    else await fallback.presentMedium();

    await reportBug(point, 'render_error: ' + (err && err.message ? err.message : err), err && err.stack);
  }
  Script.complete();
}

await run();
