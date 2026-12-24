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
    updated: 'Обновлено',
    offline: 'офлайн',
    noData: 'Нет данных',
    noDataHint: 'Проверьте сеть и нажмите на виджет',
    dark: { full: 'Темно', twilight: 'Сумерки', light: 'Светло' }
  },
  en: {
    clouds: 'Clouds',
    seen: 'Reports',
    updated: 'Updated',
    offline: 'offline',
    noData: 'No data',
    noDataHint: 'Check connection and tap widget',
    dark: { full: 'Dark sky', twilight: 'Twilight', light: 'Bright' }
  },
  zh: {
    clouds: '云量',
    seen: '目击',
    updated: '更新',
    offline: '离线',
    noData: '暂无数据',
    noDataHint: '请检查网络并点击小组件',
    dark: { full: '黑夜', twilight: '暮光', light: '白天' }
  }
};

const PALETTE = {
  high: {
    bg: ['#06221b', '#0a3329', '#091522'],
    accent: '#34d399',
    badgeBg: '#114436'
  },
  mid: {
    bg: ['#0c2033', '#122c40', '#0a1220'],
    accent: '#f5b942',
    badgeBg: '#3a2e12'
  },
  low: {
    bg: ['#0b1322', '#101a2e', '#080e1a'],
    accent: '#7aa2d4',
    badgeBg: '#18253d'
  }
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

function fmtTime(ms) {
  if (!ms) return '';
  const d = new Date(ms);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return hh + ':' + mm;
}

function makeGradient(colors) {
  const g = new LinearGradient();
  g.colors = colors.map(c => new Color(c));
  g.locations = [0, 0.55, 1];
  g.startPoint = new Point(0, 0);
  g.endPoint = new Point(1, 1);
  return g;
}

function buildLockCircular(data, lang) {
  const w = new ListWidget();
  w.url = data ? data.url : 'https://auroramurmansk.ru';
  const stack = w.addStack();
  stack.layoutVertically();
  stack.centerAlignContent();

  const kp = stack.addText(data ? fmtNum(data.kp, lang) : '-');
  kp.font = Font.boldSystemFont(16);
  kp.centerAlignText();

  const sub = stack.addText(data && data.cloud !== null ? data.cloud + '%' : 'Kp');
  sub.font = Font.mediumSystemFont(10);
  sub.textOpacity = 0.8;
  sub.centerAlignText();
  return w;
}

function buildLockRectangular(data, lang) {
  const w = new ListWidget();
  const L = LABELS[lang] || LABELS.ru;
  w.url = data ? data.url : 'https://auroramurmansk.ru';

  const title = w.addText(data ? data.point.name + ' · ' + data.status : L.noData);
  title.font = Font.boldSystemFont(12);
  title.lineLimit = 1;

  w.addSpacer(2);
  const line = data
    ? 'Kp ' + fmtNum(data.kp, lang) + ' · ' + L.clouds + ' ' + (data.cloud !== null ? data.cloud + '%' : '-')
    : L.noDataHint;
  const sub = w.addText(line);
  sub.font = Font.regularSystemFont(11);
  sub.textOpacity = 0.85;
  sub.lineLimit = 1;
  return w;
}

function addMetricBox(parent, label, value, accentHex) {
  const box = parent.addStack();
  box.layoutVertically();
  box.backgroundColor = new Color('#ffffff', 0.07);
  box.cornerRadius = 10;
  box.setPadding(6, 8, 6, 8);

  const l = box.addText(label);
  l.font = Font.mediumSystemFont(10);
  l.textColor = new Color('#a9bbd4');
  l.lineLimit = 1;

  box.addSpacer(2);
  const v = box.addText(value);
  v.font = Font.boldSystemFont(15);
  v.textColor = accentHex ? new Color(accentHex) : Color.white();
  v.lineLimit = 1;
  v.minimumScaleFactor = 0.75;
}

function buildHomeWidget(data, lang, offline, family) {
  const w = new ListWidget();
  const L = LABELS[lang] || LABELS.ru;
  const level = (data && PALETTE[data.level]) ? data.level : 'low';
  const pal = PALETTE[level];

  w.backgroundGradient = makeGradient(pal.bg);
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

  // Верхняя строка: индикатор, название точки и время
  const header = w.addStack();
  header.centerAlignContent();

  const dot = header.addText('●');
  dot.font = Font.systemFont(10);
  dot.textColor = new Color(pal.accent);
  header.addSpacer(5);

  const city = header.addText(data.point.name);
  city.font = Font.semiboldSystemFont(12);
  city.textColor = new Color('#cfe0f5');
  city.lineLimit = 1;

  header.addSpacer();

  const stamp = fmtTime(data.updatedAt) + (offline || data.stale ? ' · ' + L.offline : '');
  const timeEl = header.addText(stamp);
  timeEl.font = Font.regularSystemFont(10);
  timeEl.textColor = new Color('#8ea3bf');
  timeEl.lineLimit = 1;

  w.addSpacer(6);

  // Главный статус
  const statusEl = w.addText(data.status);
  statusEl.font = Font.boldSystemFont(family === 'small' ? 17 : 20);
  statusEl.textColor = new Color(pal.accent);
  statusEl.lineLimit = 1;
  statusEl.minimumScaleFactor = 0.75;

  if (family !== 'small' && data.hint) {
    w.addSpacer(3);
    const hintEl = w.addText(data.hint);
    hintEl.font = Font.regularSystemFont(12);
    hintEl.textColor = new Color('#d5e3f3');
    hintEl.lineLimit = 2;
  }

  w.addSpacer();

  const kpText = fmtNum(data.kp, lang);
  const bzText = data.bz !== null && data.bz !== undefined ? fmtNum(data.bz, lang) : '-';
  const cloudText = data.cloud !== null && data.cloud !== undefined ? data.cloud + '%' : '-';

  if (family === 'small') {
    const row = w.addStack();
    row.centerAlignContent();
    addMetricBox(row, 'Kp', kpText, pal.accent);
    row.addSpacer(6);
    addMetricBox(row, L.clouds, cloudText);
    return w;
  }

  // Medium и Large: 3 метрики в ряд
  const row = w.addStack();
  row.centerAlignContent();
  addMetricBox(row, 'Kp', kpText, pal.accent);
  row.addSpacer(8);
  addMetricBox(row, 'Bz', bzText, data.bz !== null && data.bz <= -5 ? '#34d399' : null);
  row.addSpacer(8);
  addMetricBox(row, L.clouds, cloudText);

  if (data.reports > 0) {
    row.addSpacer(8);
    addMetricBox(row, L.seen, String(data.reports), '#34d399');
  }

  if (family === 'large') {
    w.addSpacer(10);
    const footer = w.addStack();
    footer.centerAlignContent();
    const darkLabel = (L.dark && L.dark[data.dark]) || '';
    const note = footer.addText(darkLabel + ' · auroramurmansk.ru');
    note.font = Font.regularSystemFont(11);
    note.textColor = new Color('#8ea3bf');
  }

  return w;
}

async function run() {
  const { point, lang } = parseParams();
  const { data, offline } = await loadData(point, lang);
  const family = config.widgetFamily || 'medium';

  let widget;
  if (family === 'accessoryCircular') {
    widget = buildLockCircular(data, lang);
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
