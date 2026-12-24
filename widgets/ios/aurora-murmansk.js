// Виджет северного сияния auroramurmansk.ru для iPhone (Scriptable).
//
// Как настроить точку: зажмите виджет -> «Изменить виджет» -> поле Parameter:
//   murmansk | teriberka | monchegorsk | lovozero | kirovsk | apatity | kandalaksha
// Можно указать язык через запятую, например: teriberka,en

const API_BASE = 'https://aurora-push.aurora-murmansk.workers.dev/widget';
const DEFAULT_POINT = 'murmansk';
const VALID_POINTS = ['murmansk', 'teriberka', 'monchegorsk', 'lovozero', 'kirovsk', 'apatity', 'kandalaksha'];
const VALID_LANGS = ['ru', 'en', 'zh'];

const LABELS = {
  ru: {
    clouds: 'Облака',
    seen: 'Видят',
    nextHours: 'Небо в ближайшие часы',
    threshold: 'порог',
    nt: 'нТл',
    offline: 'офлайн',
    noData: 'Нет данных',
    noDataHint: 'Проверьте сеть и нажмите на виджет',
    dark: { full: 'Темно', twilight: 'Сумерки', light: 'Светло' }
  },
  en: {
    clouds: 'Clouds',
    seen: 'Seen',
    nextHours: 'Sky next hours',
    threshold: 'thr',
    nt: 'nT',
    offline: 'offline',
    noData: 'No data',
    noDataHint: 'Check connection and tap widget',
    dark: { full: 'Dark sky', twilight: 'Twilight', light: 'Daylight' }
  },
  zh: {
    clouds: '云量',
    seen: '目击',
    nextHours: '未来几小时云量',
    threshold: '阈值',
    nt: 'nT',
    offline: '离线',
    noData: '暂无数据',
    noDataHint: '请检查网络并点击小组件',
    dark: { full: '黑夜', twilight: '暮光', light: '白天' }
  }
};

const ACCENT = {
  high: '#4dffb8',
  mid: '#ffd166',
  low: '#7aa2d4',
  light: '#9ec5f0'
};

function parseParams() {
  const raw = (args.widgetParameter || '').trim().toLowerCase();
  const parts = raw ? raw.split(/[,\s]+/).filter(Boolean) : [];
  const point = VALID_POINTS.includes(parts[0]) ? parts[0] : DEFAULT_POINT;

  let lang = VALID_LANGS.includes(parts[1]) ? parts[1] : null;
  if (!lang) {
    const sys = (Device.language() || 'ru').slice(0, 2).toLowerCase();
    lang = VALID_LANGS.includes(sys) ? sys : 'ru';
  }
  return { point, lang };
}

function cachePath(point, lang) {
  const fm = FileManager.local();
  const dir = fm.joinPath(fm.cacheDirectory(), 'aurora-murmansk-widget');
  if (!fm.fileExists(dir)) fm.createDirectory(dir, true);
  return fm.joinPath(dir, point + '_' + lang + '.json');
}

async function loadData(point, lang) {
  const fm = FileManager.local();
  const path = cachePath(point, lang);
  const url = API_BASE + '?point=' + encodeURIComponent(point) + '&lang=' + encodeURIComponent(lang);

  try {
    const req = new Request(url);
    req.timeoutInterval = 10;
    const data = await req.loadJSON();
    if (data && data.v === 1 && data.point) {
      fm.writeString(path, JSON.stringify(data));
      return { data, offline: false };
    }
  } catch (e) {
    // сеть недоступна, пробуем локальный кэш
  }

  if (fm.fileExists(path)) {
    try {
      const cached = JSON.parse(fm.readString(path));
      return { data: cached, offline: true };
    } catch (e) { /* повреждённый кэш игнорируем */ }
  }
  return { data: null, offline: true };
}

function fmtNum(v, lang) {
  if (typeof v !== 'number' || !isFinite(v)) return '-';
  const s = v.toFixed(1);
  return lang === 'ru' ? s.replace('.', ',') : s;
}

function fmtTemp(v) {
  if (typeof v !== 'number' || !isFinite(v)) return '';
  const r = Math.round(v);
  return (r > 0 ? '+' : '') + r + '°';
}

function fmtTime(ms) {
  if (!ms) return '';
  const d = new Date(ms);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return hh + ':' + mm;
}

function fmtHour(ms) {
  if (!ms) return '';
  const d = new Date(ms);
  return String(d.getHours()).padStart(2, '0') + ':00';
}

// Простой детерминированный генератор (меняется раз в 15 минут)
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
    stops = ['#173252', '#234a73', '#2d5c88'];
  } else if (dark === 'twilight') {
    stops = ['#0b1630', '#1e214a', '#352a4c'];
  } else if (aurora >= 3) {
    stops = ['#040c16', '#072227', '#081322'];
  } else if (aurora >= 1) {
    stops = ['#050c17', '#0a1d2d', '#09111f'];
  } else {
    stops = ['#050a13', '#0b1424', '#080e1a'];
  }

  const steps = 40;
  for (let i = 0; i < steps; i++) {
    const t = i / (steps - 1);
    const col = t < 0.5
      ? lerpColor(stops[0], stops[1], t * 2)
      : lerpColor(stops[1], stops[2], (t - 0.5) * 2);
    ctx.setFillColor(col);
    ctx.fillRect(new Rect(0, Math.floor((h / steps) * i), w, Math.ceil(h / steps) + 2));
  }
}

function drawStars(ctx, w, h, cloud, dark, rng) {
  if (dark === 'light') return;
  const clearFactor = Math.max(0, 1 - (cloud || 0) / 100);
  const twilightFactor = dark === 'twilight' ? 0.45 : 1;
  const count = Math.round((w > 500 ? 75 : 40) * clearFactor * twilightFactor);
  for (let i = 0; i < count; i++) {
    const x = rng() * w;
    const y = rng() * h * 0.68;
    const r = 0.7 + rng() * 1.5;
    const alpha = (0.25 + rng() * 0.65) * clearFactor * twilightFactor;
    ctx.setFillColor(new Color('#e8f4ff', alpha));
    ctx.fillEllipse(new Rect(x - r, y - r, r * 2, r * 2));
  }
}

function drawAuroraRibbon(ctx, w, h, baseY, amp, thickness, colorHex, alpha, phase, verticalRays) {
  const segs = 28;
  const stepX = w / segs;

  // Мягкие вертикальные лучи занавеса
  if (verticalRays) {
    for (let i = 0; i <= segs; i++) {
      const x = i * stepX;
      const wave = Math.sin(i * 0.36 + phase) * amp + Math.cos(i * 0.19 - phase) * (amp * 0.45);
      const y = baseY + wave;
      const rayH = thickness * (1.2 + 0.6 * Math.abs(Math.sin(i * 0.7 + phase)));
      ctx.setFillColor(new Color(colorHex, alpha * 0.32));
      ctx.fillRect(new Rect(x - stepX * 0.35, y - rayH, stepX * 0.7, rayH));
    }
  }

  // Плавная волна сияния из перекрывающихся мягких эллипсов
  for (let i = 0; i <= segs; i++) {
    const x = i * stepX;
    const wave = Math.sin(i * 0.36 + phase) * amp + Math.cos(i * 0.19 - phase) * (amp * 0.45);
    const y = baseY + wave;
    const rx = stepX * 1.35;
    const ry = thickness * (0.65 + 0.35 * Math.sin(i * 0.45 + phase));
    ctx.setFillColor(new Color(colorHex, alpha * 0.45));
    ctx.fillEllipse(new Rect(x - rx, y - ry, rx * 2, ry * 2));
    ctx.setFillColor(new Color(colorHex, alpha * 0.75));
    ctx.fillEllipse(new Rect(x - rx * 0.65, y - ry * 0.45, rx * 1.3, ry * 0.9));
  }
}

function drawAurora(ctx, w, h, strength, cloud, rng) {
  if (!strength || strength <= 0) return;
  const cloudDim = cloud > 75 ? 0.55 : (cloud > 45 ? 0.78 : 1);
  const p1 = rng() * 6.28;
  const p2 = rng() * 6.28;

  if (strength >= 4) {
    // Мощная буря: розово-малиновые и фиолетовые всполохи по верху
    drawAuroraRibbon(ctx, w, h, h * 0.22, h * 0.08, h * 0.16, '#ff6fae', 0.24 * cloudDim, p2 + 1.1, true);
    drawAuroraRibbon(ctx, w, h, h * 0.30, h * 0.09, h * 0.20, '#9b7bff', 0.34 * cloudDim, p1 + 0.6, true);
    drawAuroraRibbon(ctx, w, h, h * 0.42, h * 0.08, h * 0.18, '#35d6e8', 0.38 * cloudDim, p2, true);
    drawAuroraRibbon(ctx, w, h, h * 0.50, h * 0.07, h * 0.15, '#4dffb8', 0.48 * cloudDim, p1, true);
  } else if (strength === 3) {
    // Сильное сияние: зелёный + бирюзовый + фиолетовый верх
    drawAuroraRibbon(ctx, w, h, h * 0.28, h * 0.08, h * 0.16, '#9b7bff', 0.26 * cloudDim, p2 + 0.5, true);
    drawAuroraRibbon(ctx, w, h, h * 0.40, h * 0.08, h * 0.16, '#35d6e8', 0.30 * cloudDim, p1 + 0.2, true);
    drawAuroraRibbon(ctx, w, h, h * 0.48, h * 0.06, h * 0.13, '#4dffb8', 0.42 * cloudDim, p1, true);
  } else if (strength === 2) {
    // Уверенное сияние: зелёно-бирюзовые ленты
    drawAuroraRibbon(ctx, w, h, h * 0.38, h * 0.07, h * 0.14, '#35d6e8', 0.22 * cloudDim, p2, false);
    drawAuroraRibbon(ctx, w, h, h * 0.47, h * 0.06, h * 0.12, '#4dffb8', 0.34 * cloudDim, p1, true);
  } else {
    // Слабая дуга у горизонта
    drawAuroraRibbon(ctx, w, h, h * 0.52, h * 0.05, h * 0.10, '#4dffb8', 0.20 * cloudDim, p1, false);
  }
}

function drawCloudHaze(ctx, w, h, cloud, dark) {
  if (!cloud || cloud < 45) return;
  const k = Math.min(1, (cloud - 40) / 60);
  const col = dark === 'light' ? '#d8e6f5' : '#1b2b44';
  ctx.setFillColor(new Color(col, 0.28 * k));
  ctx.fillEllipse(new Rect(-w * 0.1, -h * 0.12, w * 0.75, h * 0.45));
  ctx.fillEllipse(new Rect(w * 0.35, -h * 0.08, w * 0.8, h * 0.42));
}

function drawPrecip(ctx, w, h, precip, rng) {
  if (!precip || !precip.type || precip.type === 'none' || !precip.intensity) return;
  const intensity = Math.min(3, Math.max(1, precip.intensity));
  const scale = w > 500 ? 1.45 : 1;

  if (precip.type === 'snow') {
    const counts = [0, 18, 44, 86];
    const count = Math.round(counts[intensity] * scale);
    for (let i = 0; i < count; i++) {
      const x = rng() * w;
      const y = rng() * h * 0.92;
      const depth = rng();
      const r = (1.1 + depth * (intensity === 3 ? 3.2 : 2.3));
      const alpha = 0.28 + depth * 0.62;
      if (intensity === 3 && depth > 0.55) {
        // Лёгкий снос ветром при сильной метели
        const p = new Path();
        p.move(new Point(x, y));
        p.addLine(new Point(x - r * 2.2, y + r * 2.6));
        ctx.addPath(p);
        ctx.setStrokeColor(new Color('#eef7ff', alpha * 0.5));
        ctx.setLineWidth(r * 0.9);
        ctx.strokePath();
      }
      ctx.setFillColor(new Color('#ffffff', alpha * 0.35));
      ctx.fillEllipse(new Rect(x - r * 1.6, y - r * 1.6, r * 3.2, r * 3.2));
      ctx.setFillColor(new Color('#ffffff', alpha));
      ctx.fillEllipse(new Rect(x - r, y - r, r * 2, r * 2));
    }
  } else if (precip.type === 'rain') {
    const counts = [0, 22, 48, 84];
    const count = Math.round(counts[intensity] * scale);
    for (let i = 0; i < count; i++) {
      const x = rng() * w;
      const y = rng() * h * 0.9;
      const len = 8 + rng() * (intensity * 5);
      const p = new Path();
      p.move(new Point(x, y));
      p.addLine(new Point(x - len * 0.28, y + len));
      ctx.addPath(p);
      ctx.setStrokeColor(new Color('#a5d6ff', 0.25 + rng() * 0.4));
      ctx.setLineWidth(1.1 + (intensity === 3 ? 0.6 : 0));
      ctx.strokePath();
    }
  } else if (precip.type === 'fog') {
    const alpha = intensity >= 2 ? 0.24 : 0.14;
    ctx.setFillColor(new Color('#cbdced', alpha));
    ctx.fillEllipse(new Rect(-w * 0.2, h * 0.56, w * 1.4, h * 0.26));
    ctx.fillEllipse(new Rect(-w * 0.1, h * 0.66, w * 1.2, h * 0.22));
  }
}

function drawHills(ctx, w, h, dark) {
  // Дальний силуэт сопок
  const far = new Path();
  far.move(new Point(0, h));
  far.addLine(new Point(0, h * 0.78));
  far.addCurve(new Point(w * 0.38, h * 0.72), new Point(w * 0.14, h * 0.68), new Point(w * 0.26, h * 0.75));
  far.addCurve(new Point(w * 0.76, h * 0.75), new Point(w * 0.52, h * 0.66), new Point(w * 0.64, h * 0.77));
  far.addCurve(new Point(w, h * 0.70), new Point(w * 0.86, h * 0.72), new Point(w * 0.94, h * 0.68));
  far.addLine(new Point(w, h));
  far.closeSubpath();
  ctx.addPath(far);
  ctx.setFillColor(new Color(dark === 'light' ? '#12263d' : '#0a1426', 0.75));
  ctx.fillPath();

  // Ближний тёмный силуэт сопок (подложка под нижнюю панель)
  const near = new Path();
  near.move(new Point(0, h));
  near.addLine(new Point(0, h * 0.84));
  near.addCurve(new Point(w * 0.45, h * 0.81), new Point(w * 0.18, h * 0.78), new Point(w * 0.30, h * 0.85));
  near.addCurve(new Point(w, h * 0.80), new Point(w * 0.66, h * 0.75), new Point(w * 0.84, h * 0.84));
  near.addLine(new Point(w, h));
  near.closeSubpath();
  ctx.addPath(near);
  ctx.setFillColor(new Color('#050a14', 0.92));
  ctx.fillPath();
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
  const cloud = data && typeof data.cloud === 'number' ? data.cloud : 50;
  const aurora = data && typeof data.aurora === 'number' ? data.aurora : 0;
  const precip = (data && data.precip) || { type: 'none', intensity: 0 };
  const seed = Math.floor(((data && data.updatedAt) || Date.now()) / (15 * 60 * 1000));
  const rng = makeRng(seed);

  drawSkyGradient(ctx, w, h, dark, aurora);
  drawStars(ctx, w, h, cloud, dark, rng);
  drawAurora(ctx, w, h, aurora, cloud, rng);
  drawCloudHaze(ctx, w, h, cloud, dark);
  drawPrecip(ctx, w, h, precip, rng);
  drawHills(ctx, w, h, dark);

  // Лёгкое затемнение сверху для чёткости белого текста
  ctx.setFillColor(new Color('#040914', 0.18));
  ctx.fillRect(new Rect(0, 0, w, h * 0.36));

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
  const val = typeof kp === 'number' && isFinite(kp) ? Math.max(0, Math.min(9, kp)) : 0;

  for (let i = 0; i < segs; i++) {
    const x = i * (segW + gap);
    const fill = Math.max(0, Math.min(1, val - i));
    const bgPath = new Path();
    bgPath.addRoundedRect(new Rect(x, barY, segW, barH), 3, 3);
    ctx.addPath(bgPath);
    ctx.setFillColor(new Color('#ffffff', 0.14));
    ctx.fillPath();

    if (fill > 0) {
      const col = i >= 6 ? '#ff6fae' : (i >= 4 ? '#9b7bff' : (i >= 2 ? '#4dffb8' : '#35d6e8'));
      const fgPath = new Path();
      fgPath.addRoundedRect(new Rect(x, barY, Math.max(4, segW * fill), barH), 3, 3);
      ctx.addPath(fgPath);
      ctx.setFillColor(new Color(col, 0.95));
      ctx.fillPath();
    }
  }

  // Вертикальная риска порога для выбранной точки
  if (typeof threshold === 'number' && isFinite(threshold) && threshold > 0 && threshold < 9) {
    const tx = (threshold / 9) * width;
    ctx.setFillColor(new Color('#ffffff', 0.9));
    ctx.fillRect(new Rect(tx - 1, 0, 2, height));
  }

  return ctx.getImage();
}

function renderCircularGauge(kp) {
  const size = 96;
  const ctx = new DrawContext();
  ctx.size = new Size(size, size);
  ctx.opaque = false;
  ctx.respectScreenScale = false;

  const cx = size / 2;
  const cy = size / 2;
  const r = 38;
  const steps = 36;
  const val = typeof kp === 'number' && isFinite(kp) ? Math.max(0, Math.min(9, kp)) : 0;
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
  ctx.setFont(Font.boldSystemFont(28));
  ctx.drawTextInRect(typeof kp === 'number' ? kp.toFixed(1) : '-', new Rect(0, 26, size, 34));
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
  if (data && data.dark === 'light') return data.cloud > 60 ? 'cloud.sun.fill' : 'sun.max.fill';
  return data && data.cloud > 60 ? 'cloud.moon.fill' : 'moon.stars.fill';
}

function addMetricBox(parent, symbolName, label, value, accentHex) {
  const box = parent.addStack();
  box.layoutVertically();
  box.backgroundColor = new Color('#081222', 0.66);
  box.borderColor = new Color('#78bec8', 0.24);
  box.borderWidth = 1;
  box.cornerRadius = 11;
  box.setPadding(6, 8, 6, 8);

  const top = box.addStack();
  top.centerAlignContent();
  addSymbol(top, symbolName, 10, accentHex || '#9eb6d1');
  top.addSpacer(4);
  const l = top.addText(label);
  l.font = Font.mediumSystemFont(10);
  l.textColor = new Color('#a9bbd4');
  l.lineLimit = 1;

  box.addSpacer(2);
  const v = box.addText(value);
  v.font = Font.boldSystemFont(15);
  v.textColor = accentHex ? new Color(accentHex) : Color.white();
  v.lineLimit = 1;
  v.minimumScaleFactor = 0.72;
}

function buildLockCircular(data) {
  const w = new ListWidget();
  w.url = data ? data.url : 'https://auroramurmansk.ru';
  const img = w.addImage(renderCircularGauge(data ? data.kp : null));
  img.centerAlignImage();
  return w;
}

function buildLockRectangular(data, lang) {
  const w = new ListWidget();
  const L = LABELS[lang] || LABELS.ru;
  w.url = data ? data.url : 'https://auroramurmansk.ru';

  const tempStr = data && data.temp !== null ? ' ' + fmtTemp(data.temp) : '';
  const title = w.addText(data ? data.point.name + tempStr + ' · ' + data.status : L.noData);
  title.font = Font.boldSystemFont(12);
  title.lineLimit = 1;

  w.addSpacer(2);
  const line = data
    ? 'Kp ' + fmtNum(data.kp, lang) + ' · Bz ' + fmtNum(data.bz, lang) + ' · ' + (data.cloud !== null ? data.cloud + '%' : '-')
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

function buildHomeWidget(data, lang, offline, family) {
  const w = new ListWidget();
  const L = LABELS[lang] || LABELS.ru;
  const accentHex = !data ? ACCENT.low : (data.dark === 'light' ? ACCENT.light : (ACCENT[data.level] || ACCENT.low));

  w.backgroundImage = renderSceneImage(data, family);
  w.setPadding(12, 14, 12, 14);
  w.url = data ? data.url : 'https://auroramurmansk.ru';
  w.refreshAfterDate = new Date(Date.now() + 15 * 60 * 1000);

  if (!data) {
    const t = w.addText(L.noData);
    t.font = Font.boldSystemFont(15);
    t.textColor = Color.white();
    w.addSpacer(4);
    const h = w.addText(L.noDataHint);
    h.font = Font.regularSystemFont(12);
    h.textColor = new Color('#9fb0c7');
    return w;
  }

  // Шапка: локация + погода/температура + очевидцы + время
  const header = w.addStack();
  header.centerAlignContent();
  addSymbol(header, 'location.fill', 10, accentHex);
  header.addSpacer(4);

  const city = header.addText(data.point.name);
  city.font = Font.semiboldSystemFont(12);
  city.textColor = new Color('#e8f1f5');
  city.lineLimit = 1;

  header.addSpacer();

  if (data.temp !== null && data.temp !== undefined) {
    addSymbol(header, weatherSymbolName(data), 11, '#d9ebff');
    header.addSpacer(3);
    const tempEl = header.addText(fmtTemp(data.temp));
    tempEl.font = Font.semiboldSystemFont(11.5);
    tempEl.textColor = new Color('#e8f1f5');
    header.addSpacer(6);
  }

  if (family !== 'small' && data.reports > 0) {
    addSymbol(header, 'eye.fill', 10, '#4dffb8');
    header.addSpacer(3);
    const repEl = header.addText(String(data.reports));
    repEl.font = Font.semiboldSystemFont(11);
    repEl.textColor = new Color('#4dffb8');
    header.addSpacer(6);
  }

  const stamp = fmtTime(data.updatedAt) + (offline || data.stale ? ' *' : '');
  const timeEl = header.addText(stamp);
  timeEl.font = Font.regularSystemFont(10);
  timeEl.textColor = new Color('#9eb4cf');
  timeEl.lineLimit = 1;

  w.addSpacer(family === 'small' ? 6 : 5);

  // Главный статус
  const statusEl = w.addText(data.status);
  statusEl.font = Font.boldSystemFont(family === 'small' ? 17 : 20);
  statusEl.textColor = new Color(accentHex);
  statusEl.lineLimit = 1;
  statusEl.minimumScaleFactor = 0.75;

  if (family !== 'small' && data.hint) {
    w.addSpacer(2);
    const hintEl = w.addText(data.hint);
    hintEl.font = Font.regularSystemFont(11.5);
    hintEl.textColor = new Color('#dce8f5');
    hintEl.lineLimit = 1;
  }

  // Сегментированная шкала Kp с отметкой порога
  w.addSpacer(6);
  const kpRow = w.addStack();
  kpRow.centerAlignContent();
  const barW = family === 'small' ? 124 : 184;
  const barImg = kpRow.addImage(renderKpBarImage(data.kp, data.kpThreshold, barW * 2, 16));
  barImg.imageSize = new Size(barW, 8);
  if (family !== 'small' && data.kpThreshold) {
    kpRow.addSpacer(8);
    const thrText = kpRow.addText(L.threshold + ' ' + fmtNum(data.kpThreshold, lang));
    thrText.font = Font.regularSystemFont(10);
    thrText.textColor = new Color('#9eb4cf');
    thrText.lineLimit = 1;
  }

  w.addSpacer();

  const kpText = fmtNum(data.kp, lang);
  const bzSouth = typeof data.bz === 'number' && data.bz <= -5;
  const bzText = data.bz !== null && data.bz !== undefined
    ? fmtNum(data.bz, lang) + (family === 'small' ? '' : ' ' + L.nt)
    : '-';
  const cloudText = data.cloud !== null && data.cloud !== undefined ? data.cloud + '%' : '-';

  if (family === 'small') {
    const row = w.addStack();
    row.centerAlignContent();
    addMetricBox(row, 'sparkles', 'Kp', kpText, accentHex);
    row.addSpacer(6);
    addMetricBox(row, 'cloud.fill', L.clouds, cloudText, '#d8e8f8');
    return w;
  }

  // Medium и Large: 3 стеклянные плитки
  const row = w.addStack();
  row.centerAlignContent();
  addMetricBox(row, 'sparkles', 'Kp', kpText, accentHex);
  row.addSpacer(7);
  addMetricBox(row, bzSouth ? 'arrow.down' : 'arrow.up', 'Bz', bzText, bzSouth ? '#4dffb8' : '#d8e8f8');
  row.addSpacer(7);
  addMetricBox(row, weatherSymbolName(data), L.clouds, cloudText, '#d8e8f8');

  // Large: лента облачности на ближайшие 4 часа
  if (family === 'large' && Array.isArray(data.hours) && data.hours.length) {
    w.addSpacer(12);
    const section = w.addStack();
    section.layoutVertically();
    section.backgroundColor = new Color('#081222', 0.62);
    section.borderColor = new Color('#78bec8', 0.22);
    section.borderWidth = 1;
    section.cornerRadius = 12;
    section.setPadding(8, 10, 8, 10);

    const hTitle = section.addText(L.nextHours);
    hTitle.font = Font.mediumSystemFont(10.5);
    hTitle.textColor = new Color('#a9bbd4');
    section.addSpacer(6);

    const hRow = section.addStack();
    hRow.centerAlignContent();
    data.hours.slice(0, 4).forEach((item, idx) => {
      if (idx > 0) hRow.addSpacer();
      const col = hRow.addStack();
      col.layoutVertically();
      col.centerAlignContent();

      const tm = col.addText(fmtHour(item.at));
      tm.font = Font.mediumSystemFont(10);
      tm.textColor = new Color('#9eb4cf');

      col.addSpacer(3);
      const clearPct = Math.max(0, 100 - item.cloud);
      const pill = col.addText(item.cloud + '%');
      pill.font = Font.boldSystemFont(13);
      pill.textColor = clearPct >= 65 ? new Color('#4dffb8') : (clearPct >= 35 ? new Color('#ffd166') : new Color('#8fa4bf'));
    });
  }

  return w;
}

async function run() {
  const { point, lang } = parseParams();
  const { data, offline } = await loadData(point, lang);
  const family = config.widgetFamily || 'medium';

  let widget;
  if (family === 'accessoryCircular') {
    widget = buildLockCircular(data);
  } else if (family === 'accessoryRectangular' || family === 'accessoryInline') {
    widget = buildLockRectangular(data, lang);
  } else {
    widget = buildHomeWidget(data, lang, offline, family);
  }

  if (config.runsInWidget) {
    Script.setWidget(widget);
  } else {
    await widget.presentMedium();
  }
  Script.complete();
}

await run();
