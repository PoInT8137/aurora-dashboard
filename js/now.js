/* Вкладка «Сейчас»: Луна, шкалы и оценка, Kp, солнечный ветер, OVATION, погода, облачность, прогноз Kp.
   Часть приложения: общие переменные и функции — глобальные, порядок подключения задан
   в index.html (см. js/README.md). */
'use strict';

/* ------------------------------------------------------------------ */
/*  Луна: тексты. Расчёт — в core.js.                                  */
/* ------------------------------------------------------------------ */

function moonPercent(illumination) {
  return Math.round(illumination * 100) + '%';
}

/** Фактор в вердикте: «Луна: 92%, над горизонтом». */
function moonFactor(info) {
  return t(info.up ? 'moon.factor.up' : 'moon.factor.down', { pct: moonPercent(info.illumination) });
}

/** Пояснение — только когда Луна действительно мешает. */
function moonHint(impact) {
  if (impact === 'strong') return t('moon.hint.strong');
  if (impact === 'moderate') return t('moon.hint.moderate');
  return '';
}

/**
 * Луна за интервал окна наблюдения одной строкой: «Луна 92%, над горизонтом»,
 * «Луна 92%, зайдёт в 03:14», «Луна 3%, под горизонтом».
 */
function moonWindowText(summary) {
  var pct = moonPercent(summary.illumination);

  if (summary.upShare === 0) return t('moon.win.down', { pct: pct });
  if (summary.upShare === 1) return t('moon.win.up', { pct: pct });

  // И восход, и заход внутри окна: интервал видимости назван целиком, иначе строка
  // «взойдёт в 19:50» умолчала бы, что через четыре часа Луна уже зайдёт.
  if (summary.rise && summary.set) {
    if (summary.rise < summary.set) {
      return t('moon.win.between', { pct: pct, from: fmtTime(summary.rise), to: fmtTime(summary.set) });
    }
    return t('moon.win.set_rise', { pct: pct, set: fmtTime(summary.set), rise: fmtTime(summary.rise) });
  }
  if (summary.set) return t('moon.win.set', { pct: pct, time: fmtTime(summary.set) });
  if (summary.rise) return t('moon.win.rise', { pct: pct, time: fmtTime(summary.rise) });
  return t('moon.win.plain', { pct: pct });
}

/* ------------------------------------------------------------------ */
/*  Шкалы и оценки                                                     */
/* ------------------------------------------------------------------ */

/* Тона — ссылки на переменные CSS: в светлой теме те же слова дают тёмные оттенки, и перерисовка не нужна. */
var TONE = { ok: 'var(--ok)', mid: 'var(--mid)', bad: 'var(--bad)' };

/** Балл за Kp (0..3) для точки; без точки — для выбранной. */
function kpScore(kp, point) {
  return kpScoreAt(kp, point || currentPoint());
}

function kpText(kp, point) {
  point = point || currentPoint();
  var score = kpScore(kp, point);
  var limits = kpThresholds(point);

  if (score === 3) return t(kp >= limits.high + 2 ? 'kp.storm' : 'kp.high');
  if (score === 2) return t('kp.mid');
  if (score === 1) return t('kp.low');
  return t('kp.calm');
}

function kpTone(kp, point) {
  var score = kpScore(kp, point);
  if (score === 3) return TONE.ok;
  if (score >= 1) return TONE.mid;
  return TONE.bad;
}

function cloudText(pct) {
  if (pct <= 25) return t('cloud.clear');
  if (pct <= 50) return t('cloud.partly');
  if (pct <= 75) return t('cloud.mostly');
  return t('cloud.overcast');
}

function cloudTone(pct) {
  if (pct <= 25) return TONE.ok;
  if (pct <= 50) return TONE.mid;
  return TONE.bad;
}

/**
 * Темнота неба баллом 0..3, как Kp и облачность: день, сумерки (ещё светло), неполная
 * темнота, полная. Пороги — те же, что в verdictLevel (core.js).
 */
function darkScore(alt) {
  if (alt > 0) return 0;
  if (alt > DARK_USABLE) return 1;
  if (alt > DARK_FULL) return 2;
  return 3;
}

/**
 * Итоговая оценка. Основа — Kp и облачность.
 * Дополнительно учитывается высота Солнца: в полярный день сияние не видно
 * ни при каком Kp, поэтому светлое небо опускает вердикт.
 */
/**
 * Признаки активности для activityScore (core.js): Kp сейчас и за час, Hp30, OVATION в поле
 * зрения выбранной точки, южный Bz. Устаревшие (сохранённые больше часа назад) не берём.
 */
function activityInput(kp) {
  var point = currentPoint();
  var ovPoint = state.ov && !(state.ov.stale > 60 * 60000) && state.ov.points && state.ov.points[point.id];
  var sw = state.sw && !state.sw.stale ? state.sw : null;
  return {
    kp: kp ? kp.value : null,
    kpHour: kp && !kp.stale ? kp.hourMax : null,
    hp30: state.hp30 ? state.hp30.value : null,
    ovation: ovPoint ? ovPoint.view : null,
    bz: bzActivity(sw)
  };
}

/**
 * Получасовой индекс Hp30 (GFZ) — только через наш сервер: GFZ не пускает браузер напрямую.
 * Это добавка к вердикту, а не отдельная карточка: не пришёл — считаем без него.
 */
var HP30_TIMEOUT_MS = 6000;

function loadHp30() {
  if (typeof pushConfigured !== 'function' || !pushConfigured()) return Promise.resolve(null);
  return fetchJsonDirect(AURORA_CONFIG.pushApi + '/noaa/hp30', CONFIG.retries, 'json', HP30_TIMEOUT_MS)
    .then(function (rows) {
      var value = hp30Recent(rows, Date.now());
      state.hp30 = value === null ? null : { value: value };
      return state.hp30;
    })
    .catch(function () {
      state.hp30 = null;
      return null;
    });
}

/** Сколько человек у точки (или у ближайшей точки области для своего места) отметили сияние за час. */
function sightingsNow() {
  var r = state.reports;
  var p = r && !r.error && r.data && r.data.points && r.data.points[pushPoint().id];
  // Шанс поднимают только подтверждённые отметки: с REPORTS.confirm разных устройств за час.
  return typeof reportsConfirmed === 'function' && reportsConfirmed(p) ? (p.devices || p.count) : 0;
}

function computeVerdict(kp, cloud) {
  var act = activityScore(activityInput(kp), currentPoint());
  var ks = act ? act.score : null;
  var cs = cloud !== null ? cloudScore(cloud.value, cloud.conflict) : null;
  var seen = sightingsNow();

  if (ks === null && cs === null) return null; // считать не из чего

  var partial = (ks === null || cs === null);
  var factors = [];
  var kinds = [];   // вид каждого условия — для значка в карточке, в том же порядке
  var add = function (kind, text) { factors.push(text); kinds.push(kind); };

  // Kp за час заметно выше текущего — показываем оба: балл мог быть поставлен по часовому максимуму.
  var kpHour = kp && !kp.stale && kp.hourMax > kp.value + 0.3 ? kp.hourMax : null;
  add('kp', kp === null ? t('verdict.f.kp_none')
    : kpHour !== null ? t('verdict.f.kp_hour', { v: fmtKp(kp.value), max: fmtKp(kpHour) })
    : t('verdict.f.kp', { v: fmtKp(kp.value) }));
  // Активность подняли не по Kp — показываем, по какому признаку: иначе «Kp 0,7» и «средний» спорят.
  if (act && act.by === 'hp30') add('kp', t('verdict.f.hp30', { v: fmtKp(state.hp30.value) }));
  if (act && act.by === 'ovation') add('kp', t('verdict.f.ovation', { v: activityInput(kp).ovation }));
  if (act && act.by === 'bz') add('kp', t('verdict.f.bz'));
  add('cloud', cs !== null ? t('verdict.f.cloud', { v: cloud.value }) : t('verdict.f.cloud_none'));
  if (cloud && cloud.conflict) add('cloud', t('verdict.f.conflict'));
  var opinion = cloudSecondOpinion(cloud, state.cloud2);
  if (opinion && opinion.disagree) add('cloud', t('verdict.f.models', { model: opinion.model, other: opinion.other }));

  var point = currentPoint();
  var alt = solarAltitude(new Date(), point.lat, point.lon);
  var level = verdictLevel(ks, cs, alt, seen);
  var tooLight = alt > DARK_USABLE;

  // Освещённость неба
  if (tooLight) {
    add('sun', t(alt > 0 ? 'verdict.f.sun_up' : 'verdict.f.twilight'));
  } else if (alt > DARK_FULL) {
    add('dark', t('verdict.f.dark_part'));
  } else {
    add('dark', t('verdict.f.dark'));
  }

  var hint;
  if (level === 'high') {
    hint = t('verdict.hint.high');
  } else if (level === 'mid') {
    hint = t('verdict.hint.mid');
  } else if (tooLight) {
    hint = t('verdict.hint.too_light');
  } else if (cs === 0 && ks >= 2) {
    // Активность есть, а модель облаков говорит «сплошь»: прогноз облаков часто ошибается, и в
    // разрывах сияние видно — так и говорим, а не просто «облачно».
    hint = t('verdict.hint.cloudy_active');
  } else if (cs === 0) {
    hint = t('verdict.hint.cloudy');
  } else if (ks === 0) {
    hint = t('verdict.hint.calm');
  } else {
    hint = t('verdict.hint.bad');
  }
  var gap = t('sep.sentence');

  // Засветка в расчёт не входит — только пояснение. Упоминаем её, когда
  // небо в принципе стоит смотреть: при полярном дне или сплошных облаках
  // совет отъехать от фонарей бесполезен.
  // У своего места засветка неизвестна — не упоминаем.
  if (point.light) {
    add('light', t('verdict.f.light', { v: t('light.' + point.light + '.label') }));
    if (!tooLight && level !== 'low') hint += gap + t('light.' + point.light + '.hint');
  }

  // Луна, как и засветка, в расчёт уровня не входит — это фактор и пояснение.
  // Упоминаем её, когда небо в принципе стоит смотреть.
  var moon = moonInfo(new Date(), point.lat, point.lon);
  add('moon', moonFactor(moon));
  if (!tooLight && level !== 'low' && moonHint(moon.impact)) hint += gap + moonHint(moon.impact);

  // Туман облачность не показывает: модель видит ясное небо, а над головой молоко.
  var wx = cloud && cloud.weather;
  if (wx && !tooLight && weatherCondition(wx) === 'fog') {
    add('fog', t('verdict.f.fog'));
    hint += gap + t('verdict.hint.fog');
  }

  // Солнечный ветер обещает рост, а сейчас шанс не высокий — стоит сказать, что ждать.
  // Уровень не меняется: это прогноз на час вперёд, а не текущее состояние.
  var sw = state.sw;
  if (sw && !sw.stale && level !== 'high' && !tooLight && cs !== 0 && (sw.level === 'strong' || sw.level === 'south')) {
    hint += gap + t('verdict.hint.sw');
  }

  if (partial) hint += gap + t('verdict.hint.partial');
  // Очевидцы рядом видят сияние: это сильнее любой модели — говорим первым делом.
  if (seen > 0 && !tooLight) hint = t('verdict.hint.seen', { n: seen }) + gap + hint;

  return {
    level: level,
    label: t(level === 'high' ? 'level.high' : (level === 'mid' ? 'level.mid' : 'level.low')),
    tone:  level === 'high' ? TONE.ok  : (level === 'mid' ? TONE.mid  : TONE.bad),
    hint: hint,
    factors: factors,
    factorKinds: kinds,
    // Из чего сложился уровень — три шкалы 0..3 в карточке (null — данных нет).
    meters: { kp: ks, sky: cs, dark: darkScore(alt) },
    // Посчитан ли хоть частично по сохранённым данным — от этого зависит,
    // можно ли по нему будить человека уведомлением.
    stale: !!((kp && kp.stale) || (cloud && cloud.stale))
  };
}

/* ------------------------------------------------------------------ */
/*  Kp: текущее значение                                               */
/* ------------------------------------------------------------------ */

var KP_MINUTE_FRESH_MS = 30 * 60000;      // поминутная оценка NOAA обычно отстаёт на 1–3 минуты
var KP_FRESH_MS = 4 * 60 * 60 * 1000;     // как KP_MAX_AGE_MS у сервера уведомлений

/** Возраст последнего значения Kp в мс; 0, если время неизвестно. */
function kpAge(kp) {
  return kp && kp.time ? Math.max(0, Date.now() - kp.time.getTime()) : 0;
}

function loadKp() {
  // Пока идёт запрос, показываем сохранённое. Иначе при медленной сети
  // карточка стояла пустой до 50 с: основной источник с повтором, затем
  // резервный с повтором — и только потом откат на кэш.
  if (!state.kp) {
    var early = cacheLoad('kp');
    if (early) {
      state.kp = restoreKp(early, true);
      renderKp(state.kp);
    }
  } else if (state.kp.stale) {
    state.kp.refreshing = true;
    renderKp(state.kp);
  }
  markLoading('kp-card');

  return fetchJson(URLS.kpNow)
    .then(readKpSeries)
    .then(function (kp) {
      // Поминутный ряд, замерший у NOAA или из запасной копии сервера, — не «сейчас».
      if (kpAge(kp) > KP_MINUTE_FRESH_MS) throw appError('kp_stale');
      return kp;
    })
    .catch(function () {
      // Основной endpoint не отдал свежие данные — пробуем трёхчасовой ряд.
      return fetchJson(URLS.kpNowAlt).then(readKpSeries);
    })
    .then(function (kp) {
      // Старше, чем принимает сервер уведомлений, — показываем как сохранённые: без «за час»
      // в вердикте и без уведомлений по нему.
      var age = kpAge(kp);
      kp.stale = age > KP_FRESH_MS ? age : null;
      state.kp = kp;
      cacheSave('kp', { value: kp.value, time: kp.time });
      renderKp(kp);
      return kp;
    })
    .catch(function (err) {
      var cached = cacheLoad('kp');

      if (cached) {
        state.kp = restoreKp(cached, false);
        renderKp(state.kp);
        return state.kp;
      }

      state.kp = null;
      showError('kp-error', 'kp.error', err);
      setState('kp-card', 'error');
      return null;
    });
}

/**
 * Карточка Kp показывает минутную оценку NOAA, прогноз и ночной график: значение за всю
 * трёхчасовку. Числа законно расходятся (например, 0,3 и 1,3), и без подписи это выглядит как
 * ошибка. Строку показываем, только когда разница заметна: от 0,5.
 */
var KP_NOTE_GAP = 0.5;

function renderKpNote() {
  var out = $('forecast-kp-note');
  if (!out) return;
  var slot = (state.forecast || []).filter(function (row) { return row.current; })[0];
  var kp = state.kp;
  if (!slot || !kp || kp.stale || Math.abs(slot.value - kp.value) < KP_NOTE_GAP) {
    out.textContent = '';
    out.hidden = true;
    return;
  }
  out.textContent = t('forecast.kp_note', {
    slot: fmtKp(slot.value),
    now: fmtKp(kp.value),
    status: t('forecast.status.' + (slot.status || 'estimated'))
  });
  out.hidden = false;
}

function renderKp(kp) {
  renderKpNote();
  var tone = kpTone(kp.value);
  setTone($('kp-card'), tone);

  var valueEl = $('kp-value');
  tweenNumber(valueEl, kp.value, fmtKp);
  setTone(valueEl, tone);

  $('kp-caption').textContent = kpText(kp.value);

  // Шкала 0..9
  var scale = $('kp-scale');
  var filled = Math.round(kp.value);
  scale.innerHTML = '';
  for (var i = 0; i < 10; i++) {
    var cell = document.createElement('div');
    cell.className = 'scale__cell' + (i <= filled ? ' scale__cell--on' : '');
    if (i <= filled) setTone(cell, tone);
    scale.appendChild(cell);
  }

  var meta = t('kp.scale');
  if (kp.time) {
    var mins = Math.max(0, Math.round((Date.now() - kp.time.getTime()) / 60000));
    meta = t('kp.measured', {
      time: fmtTime(kp.time),
      ago: mins < 1 ? t('age.just_now') : t('age.ago', { value: t('unit.minutes', { n: mins }) })
    });
  }
  $('kp-time').textContent = meta;

  applyFreshness('kp-card', 'kp-stale', kp.stale, kp.refreshing ? LEAD_REFRESHING : LEAD_OFFLINE);
}

/* ------------------------------------------------------------------ */
/*  Солнечный ветер: что будет в ближайший час. Расчёт — в core.js.    */
/* ------------------------------------------------------------------ */

/** Скорость из сводки NOAA: [{ proton_speed, time_tag }]; null, если нет. */
function readSpeed(data) {
  var row = Array.isArray(data) ? data[0] : null;
  if (!row) return null;
  // Старая скорость (запасная копия сервера) дала бы неверное «дойдёт через N минут».
  var time = row.time_tag ? parseUtc(row.time_tag) : null;
  if (time && Date.now() - time.getTime() > SW_STALE_MS) return null;
  return num(row.proton_speed);
}

function restoreSolarWind(cached, refreshing) {
  var sw = cached.payload;
  sw.time = toDate(sw.time);
  sw.stale = cached.age;
  sw.refreshing = !!refreshing;
  return sw;
}

function loadSolarWind() {
  if (!state.sw) {
    var early = cacheLoad('sw');
    if (early) {
      state.sw = restoreSolarWind(early, true);
      renderSolarWind(state.sw);
    }
  } else if (state.sw.stale) {
    state.sw.refreshing = true;
    renderSolarWind(state.sw);
  }
  markLoading('sw-card');

  // Скорость необязательна: без неё нет только оценки времени в пути до Земли.
  var speed = fetchJson(URLS.swSpeed).then(readSpeed, function () { return null; });

  return Promise.all([fetchJson(URLS.swMag), speed])
    .then(function (results) {
      var summary = solarWindSummary(results[0], Date.now());
      if (!summary) throw appError('sw_stale');

      // mean60 нужен вердикту (bzActivity: «поле копит энергию»), source и fallback — подписи
      var sw = {
        time: summary.time, bz: summary.bz, bt: summary.bt, level: summary.level,
        southMinutes: summary.southMinutes, mean60: summary.mean60, source: summary.source,
        fallback: summary.fallback, series: summary.series, speed: results[1], stale: null
      };
      state.sw = sw;
      cacheSave('sw', sw);
      renderSolarWind(sw);
      return sw;
    })
    .catch(function (err) {
      var cached = cacheLoad('sw');
      if (cached) {
        state.sw = restoreSolarWind(cached, false);
        renderSolarWind(state.sw);
        return state.sw;
      }
      state.sw = null;
      showError('sw-error', 'sw.error', err);
      setState('sw-card', 'error');
      return null;
    });
}

var SW_TONE = { strong: 'ok', south: 'ok', weak: 'mid', north: 'bad' };

/** Подсказка «что будет в ближайший час» — используется и в карточке, и в вердикте. */
function solarWindOutlook(sw) {
  if (sw.level === 'south') return t('sw.outlook.south', { dur: t('unit.minutes', { n: Math.max(sw.southMinutes, 1) }) });
  return t('sw.outlook.' + sw.level);
}

function fmtSigned(value) {
  // Настоящий минус, а не дефис: так читается «−7», а не «-7».
  return (value > 0 ? '+' : value < 0 ? '−' : '') + fmtNum(Math.abs(value).toFixed(1));
}

function renderSolarWind(sw) {
  var tone = TONE[SW_TONE[sw.level]];
  setTone($('sw-card'), tone);

  var value = $('sw-value');
  value.textContent = t('unit.nt', { v: fmtSigned(sw.bz) });
  setTone(value, tone);

  $('sw-caption').textContent = solarWindOutlook(sw);

  var facts = [];
  if (sw.bt !== null && sw.bt !== undefined) facts.push(t('sw.bt', { v: t('unit.nt', { v: fmtNum(sw.bt.toFixed(1)) }) }));
  if (sw.speed) facts.push(t('sw.speed', { v: t('unit.kms', { v: Math.round(sw.speed) }) }));
  var lead = solarWindLeadMinutes(sw.speed);
  if (lead) facts.push(t('sw.lead', { dur: t('unit.minutes', { n: lead }) }));
  $('sw-facts').textContent = facts.join(t('sep.dot'));

  renderSolarWindChart(sw.series || []);
  $('sw-meta').textContent = sw.time ? t('sw.meta', { time: fmtTime(sw.time) }) +
    (sw.fallback ? t('sep.dot') + t('sw.backup', { source: sw.source }) : '') : '';

  applyFreshness('sw-card', 'sw-stale', sw.stale, sw.refreshing ? LEAD_REFRESHING : LEAD_OFFLINE);
}

/**
 * Bz за два часа столбиками по 5 минут: вниз — южный (хорошо для сияния), вверх — северный.
 * Шкала — не меньше ±10 нТл и не меньше самого сильного отсчёта: в спокойный день
 * столбики не сливаются в линию, а в бурю не упираются в край.
 */
function renderSolarWindChart(series) {
  var box = $('sw-chart');
  box.innerHTML = '';
  if (!series.length) return;

  var end = series[series.length - 1].time;
  var BUCKET = 5 * 60000, COUNT = 24;
  var buckets = [];
  for (var k = COUNT - 1; k >= 0; k--) {
    var from = end - (k + 1) * BUCKET, to = end - k * BUCKET;
    var sum = 0, n = 0;
    for (var i = 0; i < series.length; i++) {
      if (series[i].time > from && series[i].time <= to) { sum += series[i].bz; n++; }
    }
    buckets.push(n ? sum / n : null);
  }
  var LIMIT = Math.max.apply(null, [10].concat(buckets.map(function (v) { return v === null ? 0 : Math.abs(v); })));

  // Для подписи по касанию: конец каждого отрезка и значение.
  state.swBuckets = buckets.map(function (value, j) {
    return { value: value, to: end - (COUNT - 1 - j) * BUCKET };
  });
  state.swPick = COUNT - 1;   // новые данные — снова самый свежий отрезок

  buckets.forEach(function (value, j) {
    var bar = document.createElement('div');
    var fill = document.createElement('div');
    fill.className = 'swbar__fill';
    if (value !== null) {
      var bz = value;
      bar.className = 'swbar ' + (bz < 0 ? 'swbar--south' : 'swbar--north');
      fill.style.height = Math.max(Math.min(Math.abs(bz), LIMIT) / LIMIT * 50, 1.5) + '%';
      setTone(fill, bz <= -5 ? TONE.ok : bz < 0 ? TONE.mid : TONE.bad);
    } else {
      bar.className = 'swbar swbar--gap';   // пропуск в данных — спутники иногда молчат
    }
    if (j === state.swPick) bar.className += ' swbar--pick';
    bar.appendChild(fill);
    box.appendChild(bar);
  });
  renderSolarWindDetail();
}

/** Строка под графиком: время и Bz выбранного столбика (по умолчанию — последнего). */
function renderSolarWindDetail() {
  var out = $('sw-detail');
  var b = state.swBuckets && state.swBuckets[state.swPick];
  if (!out) return;
  if (!b) { out.textContent = ''; return; }
  out.textContent = b.value === null
    ? t('sw.bar.gap', { time: fmtTime(new Date(b.to)) })
    : t('sw.bar', { time: fmtTime(new Date(b.to)), v: fmtSigned(b.value) });
}

/**
 * Касание или наведение на график Bz выбирает столбик — под графиком его время и значение.
 * Столбики — не кнопки: график скрыт от скринридера, его смысл уже сказан текстом карточки.
 */
function initSolarWindChart() {
  var box = $('sw-chart');
  if (!box || !box.addEventListener) return;
  var pick = function (e) {
    if (!state.swBuckets || !state.swBuckets.length || !box.getBoundingClientRect) return;
    var r = box.getBoundingClientRect();
    if (!r.width) return;
    var j = Math.floor((e.clientX - r.left) / r.width * state.swBuckets.length);
    j = Math.max(0, Math.min(state.swBuckets.length - 1, j));
    if (j === state.swPick) return;
    state.swPick = j;
    Array.prototype.forEach.call(box.children, function (bar, k) {
      bar.classList.toggle('swbar--pick', k === j);
    });
    renderSolarWindDetail();
  };
  box.addEventListener('pointerdown', pick);
  box.addEventListener('pointermove', pick);
}

/* ------------------------------------------------------------------ */
/*  NOAA OVATION: вероятность сияния на ближайшие 30–90 минут.         */
/*  Расчёт по сетке — в core.js; здесь загрузка и карточка.            */
/* ------------------------------------------------------------------ */

/* Модель обновляется каждые несколько минут, но файл велик: чаще раза в 15 минут
   не запрашиваем — сохранённый ответ этого возраста считается свежим. */
var OVATION_REFRESH_MS = 15 * 60 * 1000;

function restoreOvation(cached, age) {
  var ov = cached.payload;
  ov.observed = toDate(ov.observed);
  ov.forecast = toDate(ov.forecast);
  ov.stale = age;
  return ov;
}

/** force — по кнопке «Повторить»: тогда запрашиваем, даже если сохранённое свежее. */
function loadOvation(force) {
  var cached = cacheLoad('ovation');
  if (cached && !force && cached.age < OVATION_REFRESH_MS) {
    state.ov = restoreOvation(cached, null);
    renderOvation();
    return Promise.resolve(state.ov);
  }
  if (!state.ov && cached) {
    state.ov = restoreOvation(cached, cached.age);
    renderOvation();
  }
  markLoading('ov-card');

  return fetchJson(URLS.ovation)
    .then(function (data) {
      var summary = ovationSummary(data, allPoints(), Date.now());
      if (!summary) throw appError('ov_stale');
      var ov = { observed: summary.observed, forecast: summary.forecast, points: summary.points, stale: null };
      // В кэш — только числа по семи точкам, а не вся сетка Земли.
      cacheSave('ovation', { observed: ov.observed, forecast: ov.forecast, points: ov.points });
      state.ov = ov;
      renderOvation();
      return ov;
    })
    .catch(function (err) {
      var fallback = cacheLoad('ovation');
      if (fallback) {
        state.ov = restoreOvation(fallback, fallback.age);
        renderOvation();
        return state.ov;
      }
      state.ov = null;
      showError('ov-error', 'ov.error', err);
      setState('ov-card', 'error');
      return null;
    });
}

/** Уровень по вероятности в поле зрения: пороги как у NOAA на карте «вероятности сияния». */
function ovationLevel(view) {
  // Пороги общие с баллом активности вердикта (OVATION_ACTIVITY в core.js).
  if (view >= OVATION_ACTIVITY[2]) return 'high';
  if (view >= OVATION_ACTIVITY[1]) return 'mid';
  if (view >= OVATION_ACTIVITY[0]) return 'low';
  return 'none';
}

var OV_TONE = { high: 'ok', mid: 'ok', low: 'mid', none: 'bad' };

function renderOvation() {
  var ov = state.ov;
  if (!ov) return;
  var values = ov.points && ov.points[currentPoint().id];
  if (!values) {
    setState('ov-card', 'error');
    $('ov-error').textContent = t('ov.error.default');
    return;
  }

  var level = ovationLevel(values.view);
  var tone = TONE[OV_TONE[level]];
  setTone($('ov-card'), tone);

  var value = $('ov-value');
  value.textContent = Math.round(values.view) + '%';
  setTone(value, tone);

  $('ov-caption').textContent = t('ov.level.' + level);

  var facts = [t('ov.overhead', { v: Math.round(values.overhead) + '%' })];
  if (ov.forecast) facts.push(t('ov.forecast', { time: fmtTime(ov.forecast) }));
  $('ov-facts').textContent = facts.join(t('sep.dot'));

  applyFreshness('ov-card', 'ov-stale', ov.stale, LEAD_OFFLINE);
}

/* ------------------------------------------------------------------ */
/*  Погода для наблюдателя: ветер, осадки, видимость.                  */
/*  Приходит тем же запросом, что и облачность, и хранится вместе с ней. */
/* ------------------------------------------------------------------ */

/** Поля current из Open-Meteo → погода в единицах СИ (ветер — м/с). Нет поля — null. */
function readWeather(cur) {
  if (!cur) return null;
  var kmh = function (v) { v = num(v); return v === null ? null : Math.round(v / 3.6 * 10) / 10; };
  return {
    temp: num(cur.temperature_2m),
    feels: num(cur.apparent_temperature),
    wind: kmh(cur.wind_speed_10m),
    gusts: kmh(cur.wind_gusts_10m),
    dir: num(cur.wind_direction_10m),
    precip: num(cur.precipitation),
    rain: num(cur.rain),
    snow: num(cur.snowfall),
    code: num(cur.weather_code),
    vis: num(cur.visibility),
    humidity: num(cur.relative_humidity_2m)
  };
}

/* Коды погоды ВМО: 45, 48 — туман; 51–67, 80–82 — морось и дождь; 71–77, 85–86 — снег; 95–99 — гроза. */
var FOG_VISIBILITY_M = 1000;   // так метеорологи и определяют туман
var WINDY_GUSTS_MS = 15;       // порывы от 15 м/с — на открытом месте тяжело стоять и снимать

/** Главное, что мешает наблюдению, одним словом: fog, snow, rain, windy или clear. */
function weatherCondition(wx) {
  var code = wx.code;
  if (code === 45 || code === 48 || (wx.vis !== null && wx.vis < FOG_VISIBILITY_M)) return 'fog';
  if (wx.snow > 0 || (code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow';
  if (wx.rain > 0 || wx.precip > 0 || (code >= 51 && code <= 67) || (code >= 80 && code <= 82) || code >= 95) return 'rain';
  if (wx.gusts !== null && wx.gusts >= WINDY_GUSTS_MS) return 'windy';
  return 'clear';
}

var WX_TONE = { clear: 'ok', windy: 'mid', snow: 'mid', rain: 'bad', fog: 'bad' };

/** Скорость ветра в выбранных единицах: м/с или мили в час (если расстояния в милях). */
function windText(ms) {
  if (setting('dist') === 'mi') return t('unit.mph', { v: Math.round(ms * 2.23694) });
  return t('unit.ms', { v: Math.round(ms) });
}

/** Видимость: «26 км», «800 м» либо в милях. */
function visibilityText(m) {
  if (setting('dist') === 'mi') return t('unit.mi', { n: Math.max(1, Math.round(m / 1609.34)) });
  if (m < 1000) return t('unit.m', { v: Math.round(m / 100) * 100 });
  return t('unit.km', { n: Math.round(m / 1000) });
}

/** Откуда дует ветер — одна из восьми сторон. */
function windDirText(deg) {
  return t('wind.dir.' + (Math.round((((deg % 360) + 360) % 360) / 45) % 8));
}

function renderWeather(cloud) {
  var wx = cloud && cloud.weather;
  if (!wx || wx.temp === null) {
    setState('wx-card', 'error');
    return;
  }

  var condition = weatherCondition(wx);
  var tone = TONE[WX_TONE[condition]];
  setTone($('wx-card'), tone);

  var value = $('wx-value');
  value.textContent = tempText(wx.temp);

  $('wx-caption').textContent = t('wx.' + condition);

  var facts = [];
  if (wx.feels !== null) facts.push(t('wx.feels', { v: tempText(wx.feels) }));
  if (wx.wind !== null) {
    var wind = t('wx.wind', { v: windText(wx.wind) });
    if (wx.gusts !== null && wx.gusts > wx.wind + 2) wind += t('sep.list') + t('wx.gusts', { v: windText(wx.gusts) });
    if (wx.dir !== null && wx.wind >= 1) wind += t('sep.list') + windDirText(wx.dir);
    facts.push(wind);
  }
  if (wx.vis !== null) facts.push(t('wx.vis', { v: visibilityText(wx.vis) }));
  if (wx.humidity !== null) facts.push(t('wx.humidity', { v: Math.round(wx.humidity) + '%' }));
  $('wx-facts').textContent = facts.join(t('sep.dot'));

  applyFreshness('wx-card', 'wx-stale', cloud.stale, cloud.refreshing ? LEAD_REFRESHING : LEAD_OFFLINE);
}

/* ------------------------------------------------------------------ */
/*  Облачность                                                         */
/* ------------------------------------------------------------------ */

function loadCloud() {
  var point = currentPoint();

  // Сохранённое показываем сразу, не дожидаясь сети (до 25 с при таймауте).
  if (!state.cloud) {
    var early = cacheLoad(cloudCacheKey(point));
    if (early) {
      state.cloud = restoreCloud(early, point, true);
      renderCloud(state.cloud);
    }
  } else if (state.cloud.stale) {
    state.cloud.refreshing = true;
    renderCloud(state.cloud);
  }
  markLoading('cloud-card');

  // Каждый запрос получает номер, и ответ применяется, только если за время
  // ожидания не ушёл более новый. Иначе при быстрой смене городов медленный
  // ответ по прежнему городу приходил вторым и перезаписывал данные выбранного.
  var seq = ++state.cloudSeq;
  var isLatest = function () { return seq === state.cloudSeq; };
  state.cloudPending = true;

  return fetchJson(weatherUrl(point))
    .then(function (data) {
      var cur = data && data.current;
      var parsed = cloudFromCurrent(cur);

      // Без ярусов оценка всё равно возможна — по общей облачности.
      if (parsed === null) throw appError('no_cloud');

      var cloud = {
        value: parsed.value,
        byLayers: parsed.byLayers,
        conflict: parsed.conflict,
        total: parsed.total,
        layers: parsed.layers,
        temp: num(cur.temperature_2m) === null ? null : Math.round(num(cur.temperature_2m)),
        weather: readWeather(cur),
        time: parseUtc(cur.time),
        soon: pickCloudIn(data, 3),
        hours: readHourlyCloud(data),
        // Open-Meteo не ответил, и сервер взял резервную модель (worker/src/metno.js) — подпись честная.
        model: data.generator || null,
        pointId: point.id,
        stale: null
      };

      // Данные верны для своей точки, поэтому в кэш кладём в любом случае —
      // а показываем, только если это ответ на последний запрос.
      cacheSave(cloudCacheKey(point), cloud);
      if (!isLatest()) return null;

      state.cloudPending = false;
      state.cloud = cloud;
      renderCloud(cloud);
      scheduleCloudSecond(point);
      return cloud;
    })
    .catch(function (err) {
      if (!isLatest()) return null;
      state.cloudPending = false;

      var cached = cacheLoad(cloudCacheKey(point));

      if (cached) {
        state.cloud = restoreCloud(cached, point, false);
        renderCloud(state.cloud);
        return state.cloud;
      }

      state.cloud = null;
      showError('cloud-error', 'cloud.error', err);
      setState('cloud-card', 'error');
      setState('wx-card', 'error');
      return null;
    });
}

/**
 * Весь почасовой ряд облачности: [{ time: '2026-09-17T18:00', cloud: 78 }, …].
 * Метки времени остаются строками — так они переживают JSON в кэше и
 * разбираются тем же parseUtc(), что и свежие.
 */
function readHourlyCloud(data) {
  var out = [];
  try {
    var hourly = data.hourly;
    for (var i = 0; i < hourly.time.length; i++) {
      var value = effectiveCloud(readLayers(hourly, i));
      if (value === null) value = num(hourly.cloud_cover ? hourly.cloud_cover[i] : null);
      if (value === null) continue;
      out.push({ time: hourly.time[i], cloud: Math.round(value) });
    }
  } catch (e) { /* почасовых данных нет — окно наблюдения просто не покажем */ }
  return out;
}

/** Эффективная облачность через N часов из почасового ряда (или null). */
function pickCloudIn(data, hours) {
  try {
    var hourly = data.hourly;
    var times = hourly.time;
    var target = Date.now() + hours * 3600000;

    for (var i = 0; i < times.length; i++) {
      var t = parseUtc(times[i]);
      if (!t || t.getTime() < target) continue;

      var value = effectiveCloud(readLayers(hourly, i));
      if (value === null) value = num(hourly.cloud_cover ? hourly.cloud_cover[i] : null);
      if (value !== null) return { value: Math.round(value), time: t };
    }
  } catch (e) { /* почасовых данных нет — не критично */ }
  return null;
}

/* ------------------------------------------------------------------ */
/*  Второе мнение об облаках: MET Norway                               */
/* ------------------------------------------------------------------ */

// Модели облаков часто ошибаются по-разному. Вторая (MET Norway, через сервер: worker/src/metno.js)
// не меняет вердикт, а показывает, насколько можно верить первой. Сравнивается общая облачность:
// у MET Norway ярусы противоречат её же сумме (см. CONFIG в base.js), а сумме можно верить.
// Запрос уходит после основного, когда страница уже показана, и не чаще раза в полчаса на точку.
var CLOUD_SECOND = { ttlMs: 30 * 60000, timeoutMs: 8000, disagree: 40 };

function scheduleCloudSecond(point) {
  var run = function () {
    loadCloudSecond(point).then(function (second) {
      if (!second || !state.cloud || state.cloud.pointId !== point.id) return;
      renderCloud(state.cloud);
      if (typeof renderVerdict === 'function') renderVerdict();
    });
  };
  (window.requestIdleCallback || function (fn) { return setTimeout(fn, 300); })(run, { timeout: 2000 });
}

function loadCloudSecond(point) {
  if (typeof AURORA_CONFIG === 'undefined' || !AURORA_CONFIG.pushApi) return Promise.resolve(null);
  var have = state.cloud2;
  if (have && have.pointId === point.id && Date.now() - have.at < CLOUD_SECOND.ttlMs) return Promise.resolve(null);
  return fetchJsonDirect(AURORA_CONFIG.pushApi + '/metno/cloud?lat=' + point.lat + '&lon=' + point.lon,
    CONFIG.retries, 'json', CLOUD_SECOND.timeoutMs)
    .then(function (data) {
      var hours = data && Array.isArray(data.hours) ? data.hours : [];
      if (!hours.length) return null;
      state.cloud2 = { pointId: point.id, at: Date.now(), model: data.model || 'MET Norway', hours: hours };
      return state.cloud2;
    }, function () { return null; });   // второе мнение не обязательно: без него всё как раньше
}

/**
 * Сравнение с основной моделью на час данных: { other, main, model, disagree } или null.
 * Нет второго ряда, другая точка или основная модель сама оказалась MET Norway (резерв): null.
 */
function cloudSecondOpinion(cloud, second) {
  if (!cloud || !second || second.pointId !== cloud.pointId) return null;
  if (cloud.model && cloud.model === second.model) return null;
  var main = cloud.total !== null && cloud.total !== undefined ? cloud.total : cloud.value;
  var at = (cloud.time ? cloud.time.getTime() : Date.now()) / 1000;
  var best = null;
  second.hours.forEach(function (row) {
    var gap = Math.abs(row[0] - at);
    if (gap <= 5400 && (best === null || gap < best.gap)) best = { gap: gap, value: row[1] };
  });
  if (best === null || main === null || main === undefined) return null;
  main = Math.round(main);
  return { other: best.value, main: main, model: second.model,
           disagree: Math.abs(best.value - main) >= CLOUD_SECOND.disagree };
}

function renderCloud(cloud) {
  $('cloud-model').textContent = t('cloud.model', { model: cloud.model || weatherModelLabel() });
  var tone = cloudTone(cloud.value);
  setTone($('cloud-card'), tone);

  var valueEl = $('cloud-value');
  tweenNumber(valueEl, cloud.value, function (x) { return Math.round(x) + '%'; });
  setTone(valueEl, tone);

  $('cloud-caption').textContent = cloudText(cloud.value);

  var fill = $('cloud-fill');
  fill.style.width = cloud.value + '%';
  setTone(fill, tone);

  renderCloudLayers(cloud);

  var warn = $('cloud-warn');
  warn.hidden = !cloud.conflict;
  if (cloud.conflict) {
    $('cloud-warn-text').textContent = t('cloud.warn', { layers: cloud.value, total: Math.round(cloud.total) });
  }

  var opinion = cloudSecondOpinion(cloud, state.cloud2);
  var second = $('cloud-second');
  second.hidden = !opinion;
  if (opinion) {
    var vars = { model: opinion.model, other: opinion.other, main: opinion.main, first: (cloud.model || weatherModelLabel()).split(' · ')[0] };   // «ICON-EU», без подробностей о сетке
    second.textContent = t(opinion.disagree ? 'cloud.second.disagree' : 'cloud.second.agree', vars);
    second.classList.toggle('card__model--warn', opinion.disagree);
  }

  var parts = [];
  if (cloud.soon) parts.push(t('cloud.meta.soon', { time: fmtTime(cloud.soon.time), v: cloud.soon.value }));
  if (cloud.time) parts.push(t('cloud.meta.time', { time: fmtTime(cloud.time) }));
  $('cloud-meta').textContent = parts.join(' · ');

  applyFreshness('cloud-card', 'cloud-stale', cloud.stale, cloud.refreshing ? LEAD_REFRESHING : LEAD_OFFLINE);
  renderWeather(cloud);
}

/** Полоски по ярусам и пояснение к весам. */
function renderCloudLayers(cloud) {
  var box = $('cloud-layers');
  var note = $('cloud-note');

  if (!cloud.byLayers) {
    // Ярусов нет — показываем только общий показатель и говорим об этом прямо.
    box.hidden = true;
    note.textContent = t('cloud.note.no_layers');
    return;
  }

  box.hidden = false;

  CLOUD_LAYERS.forEach(function (layer) {
    var row = box.querySelector('[data-layer="' + layer.key + '"]');
    if (!row) return;

    var value = cloud.layers[layer.key];
    var known = value !== null;

    row.querySelector('.layer__val').textContent = known ? Math.round(value) + '%' : '—';

    var bar = row.querySelector('.layer__fill');
    bar.style.width = (known ? Math.round(value) : 0) + '%';
    setTone(bar, cloudTone(known ? value : 0));
  });

  var weights = CLOUD_LAYERS.map(function (layer) {
    // Целый вес печатаем как «1,0», а не «1», чтобы ряд читался единообразно.
    var weight = Number.isInteger(layer.weight) ? layer.weight.toFixed(1) : String(layer.weight);
    return t('layer.' + layer.key).toLowerCase() + ' ×' + fmtNum(weight);
  }).join(t('sep.list'));

  note.textContent = t('cloud.note.layers', { weights: weights }) +
    (cloud.total !== null ? t('sep.sentence') + t('cloud.note.total', { v: Math.round(cloud.total) }) : '');
}

/* ------------------------------------------------------------------ */
/*  Прогноз Kp на 3 суток                                              */
/* ------------------------------------------------------------------ */

function loadForecast() {
  if (!state.forecast) {
    var early = cacheLoad('forecast');
    var earlyRows = early ? buildForecastRows(early.payload) : [];
    if (earlyRows.length) {
      state.forecast = earlyRows;
      state.forecastAge = early.age;
      renderForecast(earlyRows, early.age, true);
    }
  } else if (state.forecastAge) {
    renderForecast(state.forecast, state.forecastAge, true);
  }
  markLoading('forecast-card');

  return fetchJson(URLS.kpForecast)
    .then(function (data) {
      var source = normalizeRows(data);
      var rows = buildForecastRows(source);

      if (!rows.length) throw appError('no_values');

      // Кэшируем исходные строки, а не готовые ячейки: за время хранения часть
      // трёхчасовок уйдёт в прошлое, и при восстановлении их надо отфильтровать
      // заново — иначе подсветка «сейчас» встанет не на ту ячейку.
      cacheSave('forecast', source);
      state.forecast = rows;
      state.forecastAge = null;
      renderForecast(rows, null);
      return rows;
    })
    .catch(function (err) {
      var cached = cacheLoad('forecast');

      if (cached) {
        var rows = buildForecastRows(cached.payload);
        if (rows.length) {
          state.forecast = rows;
          state.forecastAge = cached.age;
          renderForecast(rows, cached.age, false);
          return rows;
        }
        cacheDrop('forecast'); // весь сохранённый прогноз уже в прошлом
      }

      showError('forecast-error', 'forecast.error', err);
      setState('forecast-card', 'error');
      return null;
    });
}

/* Пометка NOAA у трёхчасовки: измерено, оценка, прогноз. */
var FORECAST_STATUS = ['observed', 'estimated', 'predicted'];

/** Строки NOAA -> ячейки прогноза: только будущее, максимум 24 трёхчасовки. */
function buildForecastRows(source) {
  var now = Date.now();
  var rows = [];

  for (var i = 0; i < source.length; i++) {
    var t = parseUtc(source[i].time_tag);
    var v = pickKpValue(source[i]);
    if (!t || !isFinite(v)) continue;
    if (t.getTime() + 3 * 3600000 < now) continue; // прошедшие трёхчасовки пропускаем
    // observed: «observed» (измерено), «estimated» (оценка текущей трёхчасовки), «predicted» (прогноз)
    var status = String(source[i].observed || '').toLowerCase();
    if (FORECAST_STATUS.indexOf(status) < 0) status = null;
    rows.push({ time: t, value: v, current: t.getTime() <= now, status: status });
    if (rows.length >= 24) break;
  }

  return rows;
}

/**
 * Прогноз Kp столбиками по трёхчасовкам. Высота — Kp на шкале от 0 до верха (не ниже 5),
 * цвет — как у Kp для выбранной точки, пунктир — с какого Kp сияние здесь заметно.
 * Новые сутки начинаются с разделителя и дня недели. Число над столбиком видно на
 * широком экране; на телефоне — только у текущей трёхчасовки и у максимума, но в
 * подписи каждого столбика для скринридера оно есть всегда.
 */
function renderForecast(rows, ageMs, refreshing) {
  var list = $('forecast-list');
  list.innerHTML = '';
  var lastDay = '';
  var point = currentPoint();
  var visible = kpThresholds(point).low;
  var peak = rows.reduce(function (m, row) { return Math.max(m, row.value); }, 0);
  var top = Math.max(5, Math.ceil(peak));
  var peakIndex = rows.findIndex(function (row) { return row.value === peak; });

  list.style.setProperty('--n', String(rows.length));

  // Порог видимости для точки — пунктиром поперёк графика
  var line = document.createElement('div');
  line.className = 'kpchart__line';
  line.setAttribute('aria-hidden', 'true');
  line.style.setProperty('--at', String(Math.min(visible, top) / top));
  // Подпись порога — в легенде под графиком: на линии она наезжала бы на столбики
  var legend = document.createElement('p');
  legend.className = 'kpchart__legend';
  legend.textContent = t('forecast.visible', { kp: fmtKp(visible) });

  var cols = document.createElement('ol');
  cols.className = 'kpchart__cols';
  // Столбики вырастают только при первом показе, а не при каждом обновлении
  if (list.getAttribute('data-shown') !== '1') {
    cols.className += ' kpchart__cols--enter';
    list.setAttribute('data-shown', '1');
  }

  rows.forEach(function (row, i) {
    var dayKey = fmtDayKey(row.time);
    var newDay = dayKey !== lastDay;
    lastDay = dayKey;

    var col = document.createElement('li');
    col.className = 'kpcol' + (row.current ? ' kpcol--now' : '') + (newDay && i ? ' kpcol--day' : '')
      + (row.current || i === peakIndex ? ' kpcol--label' : '');

    var day = document.createElement('span');
    day.className = 'kpcol__day';
    day.textContent = newDay ? fmtWeekday(row.time) : '';

    var value = document.createElement('span');
    value.className = 'kpcol__value';
    value.textContent = fmtKp(row.value);

    var plot = document.createElement('span');
    plot.className = 'kpcol__plot';
    plot.setAttribute('aria-hidden', 'true');
    var bar = document.createElement('span');
    bar.className = 'kpcol__bar';
    bar.style.height = Math.max(2, Math.min(row.value, top) / top * 100) + '%';
    setTone(bar, kpTone(row.value, point));
    plot.appendChild(bar);

    var time = document.createElement('span');
    time.className = 'kpcol__time';
    time.textContent = row.current ? t('forecast.now') : fmtTime(row.time);

    // Для скринридера — одной фразой: «чт 03:00 — Kp 3,3»; видимые подписи он пропускает
    var said = document.createElement('span');
    said.className = 'sr-only';
    said.textContent = fmtWeekday(row.time) + ' ' + fmtTime(row.time)
      + (row.current ? ' (' + t('forecast.now') + ')' : '') + ' — Kp ' + fmtKp(row.value)
      + (row.status ? ', ' + t('forecast.status.' + row.status) : '');
    day.setAttribute('aria-hidden', 'true');
    value.setAttribute('aria-hidden', 'true');
    time.setAttribute('aria-hidden', 'true');

    col.appendChild(said);
    col.appendChild(day);
    col.appendChild(value);
    col.appendChild(plot);
    col.appendChild(time);
    cols.appendChild(col);
  });

  list.appendChild(line);
  list.appendChild(cols);
  list.appendChild(legend);
  renderKpNote();

  applyFreshness('forecast-card', 'forecast-stale', ageMs === undefined ? null : ageMs,
    refreshing ? LEAD_REFRESHING : LEAD_OFFLINE);
}
