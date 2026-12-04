/* Вкладки, вердикт, выбор точки наблюдения, строка статуса и обновление данных.
   Часть приложения: общие переменные и функции — глобальные, порядок подключения задан
   в index.html (см. js/README.md). */
'use strict';

/* ------------------------------------------------------------------ */
/*  Вкладки                                                            */
/* ------------------------------------------------------------------ */

var TAB_IDS = ['now', 'tonight', 'map', 'guide', 'settings'];

/** Вкладка «Уведомления» стала частью «Настроек»: старые ссылки #notify и сохранённый выбор ведут туда. */
function tabFromName(name) {
  return name === 'notify' ? 'settings' : name;
}

function savedTab() {
  try {
    return localStorage.getItem(CACHE.prefix + 'tab');
  } catch (e) {
    return null;
  }
}

function saveTab(id) {
  try {
    localStorage.setItem(CACHE.prefix + 'tab', id);
  } catch (e) { /* выбор просто не переживёт перезагрузку */ }
}

/**
 * Если панель вкладок шире экрана и листается (такой была мобильная панель до v44; сейчас
 * все пять вкладок помещаются), выбранную подвигаем к середине. Прокручивается только сама
 * панель — scrollIntoView дёрнул бы и всю страницу.
 */
function revealTab(btn) {
  var bar = $('tabs');
  if (!bar || !bar.scrollTo || bar.scrollWidth <= bar.clientWidth) return;
  var left = btn.offsetLeft - (bar.clientWidth - btn.offsetWidth) / 2;
  bar.scrollTo({ left: Math.max(0, left), behavior: 'smooth' });
}

/** Вкладки готовы: первая вкладка при загрузке открывается без перехода. */
var tabsReady = false;

/** Показ панели и выбор кнопки вкладки; подсветка-капсула переезжает под выбранную. */
function switchPanel(id, fromTab) {
  // fromTab — вкладка до перехода: с View Transitions эта функция вызывается позже, когда
  // state.tab уже новый, и без него прокрутка старой вкладки переносилась на новую.
  var prev = fromTab === undefined ? state.tab : fromTab;
  var leaving = TAB_IDS.indexOf(prev) >= 0 && prev !== id;
  TAB_IDS.forEach(function (tab) {
    $('tab-' + tab).hidden = (tab !== id);
  });
  // Новая вкладка открывается сначала, а не там, где была прокрутка старой
  if (leaving && window.scrollY > 0 && window.scrollTo) window.scrollTo(0, 0);

  // Паттерн вкладок WAI-ARIA: в порядке Tab стоит только выбранная вкладка,
  // между вкладками перемещаются стрелками.
  var buttons = $('tabs').querySelectorAll('[role="tab"]');
  Array.prototype.forEach.call(buttons, function (btn) {
    var selected = btn.getAttribute('data-tab') === id;
    btn.setAttribute('aria-selected', String(selected));
    btn.tabIndex = selected ? 0 : -1;
    if (selected) { revealTab(btn); placeTabPill(btn); }
  });
  revealPanel(id);
}

/* Появление при прокрутке: карточки открытой вкладки, которых при её показе не видно (ниже
   экрана), поднимаются, когда до них доходишь, — один раз. Видимое сразу не прячется. Графики
   внутри ждут появления карточки (CSS: animation-play-state). Без IntersectionObserver и при
   «уменьшить движение» — всё как раньше, сразу. */
var revealer = null;

function revealPanel(id) {
  var panel = $('tab-' + id);
  if (!panel || !panel.querySelectorAll || typeof IntersectionObserver !== 'function') return;
  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  if (!revealer) {
    revealer = new IntersectionObserver(function (entries) {
      var shown = 0;
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        // карточки одного ряда — лесенкой, не все разом
        entry.target.style.transitionDelay = Math.min(shown++, 3) * 70 + 'ms';
        entry.target.classList.add('is-in');
        revealer.unobserve(entry.target);
      });
    }, { rootMargin: '0px 0px -8% 0px' });
  }
  Array.prototype.forEach.call(panel.querySelectorAll('.card'), function (card) {
    if (card.classList.contains('reveal')) return;          // уже под наблюдением или показана
    if (card.getBoundingClientRect().top < innerHeight) return;   // видна сразу — не прячем
    card.classList.add('reveal');
    revealer.observe(card);
  });
}

/** Капсула под выбранной вкладкой: позиция и размер — по кнопке. */
function placeTabPill(btn) {
  var pill = $('tabs-pill');
  if (!pill || !pill.style || !btn.offsetWidth) return;
  pill.style.width = btn.offsetWidth + 'px';
  pill.style.height = btn.offsetHeight + 'px';
  pill.style.transform = 'translate(' + btn.offsetLeft + 'px, ' + btn.offsetTop + 'px)';
}

/**
 * historyMode: 'push' — обычное переключение, с записью в историю, чтобы
 * работали «назад/вперёд»; 'replace' — при старте и при исправлении
 * неизвестного хэша, без новой записи.
 */
function showTab(id, historyMode) {
  id = tabFromName(id);
  if (TAB_IDS.indexOf(id) < 0) id = 'now';

  // Смена вкладки с движением: новая въезжает со стороны своего места в меню, старая уходит
  // в обратную сторону (View Transitions). Нет поддержки или «уменьшить движение» — как раньше.
  var prevTab = state.tab;
  var from = TAB_IDS.indexOf(prevTab);
  var root = document.documentElement;
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (tabsReady && from >= 0 && prevTab !== id && typeof document.startViewTransition === 'function' && !reduce) {
    root.classList.add('vt-tabs');
    root.setAttribute('data-tab-dir', TAB_IDS.indexOf(id) > from ? 'next' : 'prev');
    var done = document.startViewTransition(function () { switchPanel(id, prevTab); });
    done.finished.then(function () { root.removeAttribute('data-tab-dir'); }, function () {});
    // Переход пропускается (вкладка в фоне, быстрый второй клик) — это не ошибка, панель уже сменилась.
    if (done.ready) done.ready.catch(function () {});
  } else {
    switchPanel(id, prevTab);
  }

  state.tab = id;
  saveTab(id);
  // Адрес всегда соответствует открытой вкладке — в том числе после #foo.
  if (location.hash !== '#' + id) {
    if (historyMode === 'push') location.hash = '#' + id;
    else history.replaceState(null, '', '#' + id);
  }

  // Данные второй вкладки грузятся при первом открытии, а не при старте.
  // Карта и «Куда ехать» опираются на одни и те же данные по семи точкам.
  if ((id === 'tonight' || id === 'map') && !state.tonight && !state.tonightLoading) loadTonight();
  if (id === 'map') {
    if (typeof renderMap === 'function') renderMap();
    if (typeof loadCloudGrid === 'function') loadCloudGrid(false);
  }
  if (id === 'tonight') { loadOutlook(false); loadHistory(false); loadAccuracy(false); }
  // Состояние service worker и разрешения могло измениться — показываем актуальное.
  if (id === 'settings') {
    renderNotifyDiagnostics();
    refreshPushHealth();
  }
}

function initTabs() {
  var initial = startTab(tabFromName((location.hash || '').replace('#', '')), tabFromName(savedTab() || 'now'));

  $('tabs').addEventListener('click', function (e) {
    var btn = e.target.closest ? e.target.closest('[data-tab]') : null;
    if (btn) showTab(btn.getAttribute('data-tab'), 'push');
  });

  // Стрелки, Home и End переключают вкладки и переводят на них фокус.
  $('tabs').addEventListener('keydown', function (e) {
    var keys = { ArrowRight: 1, ArrowLeft: -1, Home: 'first', End: 'last' };
    if (!(e.key in keys)) return;
    e.preventDefault();

    var index = TAB_IDS.indexOf(state.tab);
    var step = keys[e.key];
    if (step === 'first') index = 0;
    else if (step === 'last') index = TAB_IDS.length - 1;
    else index = (index + step + TAB_IDS.length) % TAB_IDS.length;

    showTab(TAB_IDS[index], 'push');
    $('tab-btn-' + TAB_IDS[index]).focus();
  });

  // Ссылкой с хэшем можно поделиться, работают и кнопки «назад/вперёд».
  window.addEventListener('hashchange', function () {
    var id = tabFromName((location.hash || '').replace('#', '') || 'now');
    // Хэш поменял сам showTab (клик по вкладке) — вкладка уже открыта, второй раз загрузчики
    // не зовём: у истории и сверки прогноза защиты от двойного запроса нет.
    if (id === state.tab) return;
    showTab(id, 'replace');
  });

  showTab(initial, 'replace');
  tabsReady = true;
  // Ширина кнопок меняется с языком, размером текста и окна — капсула следует за выбранной
  if (typeof ResizeObserver === 'function') {
    new ResizeObserver(function () {
      var btn = $('tab-btn-' + state.tab);
      if (btn) placeTabPill(btn);
    }).observe($('tabs'));
  }
}

/* ------------------------------------------------------------------ */
/*  Вердикт                                                            */
/* ------------------------------------------------------------------ */

function renderVerdict() {
  var v = computeVerdict(state.kp, state.cloud);
  if (typeof checkHighChance === 'function') checkHighChance(v);

  if (!v) {
    setState('verdict-card', 'error');
    return;
  }

  setTone($('verdict-card'), v.tone);

  var valueEl = $('verdict-value');
  valueEl.textContent = v.label;
  setTone(valueEl, v.tone);

  $('verdict-hint').textContent = v.hint;
  // Уровень — для оформления карточки: фон «оживает» вместе с шансом.
  $('verdict-card').setAttribute('data-level', v.level);
  setSky(v.meters.kp);
  renderVerdictMeters(v.meters);

  var list = $('verdict-factors');
  list.innerHTML = '';
  v.factors.forEach(function (text, i) {
    var kind = v.factorKinds && v.factorKinds[i];
    var li = document.createElement('li');
    li.className = 'factor' + (kind ? ' factor--' + kind : '');
    if (kind && FACTOR_ICONS[kind]) {
      var icon = document.createElement('span');
      icon.className = 'factor__icon';
      icon.setAttribute('aria-hidden', 'true');
      icon.innerHTML = '<svg viewBox="0 0 24 24" focusable="false">' + FACTOR_ICONS[kind] + '</svg>';
      li.appendChild(icon);
    }
    var label = document.createElement('span');
    label.textContent = text;
    li.appendChild(label);
    list.appendChild(li);
  });

  // Вердикт устарел настолько, насколько устарел самый старый из его входов.
  var ages = [state.kp, state.cloud]
    .filter(function (item) { return item && item.stale; })
    .map(function (item) { return item.stale; });

  applyFreshness('verdict-card', 'verdict-stale',
    ages.length ? Math.max.apply(null, ages) : null,
    'lead.verdict_saved');
}

/* Значки условий под вердиктом: контуры 24×24, цвет — от текста. Вид условия — computeVerdict. */
var FACTOR_ICONS = {
  kp:    '<path d="M3 12h4l3-7 4 14 3-7h4"/>',
  cloud: '<path d="M7 18h10a4 4 0 0 0 .5-7.97A5.5 5.5 0 0 0 6.9 11.2 3.4 3.4 0 0 0 7 18z"/>',
  sun:   '<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4"/>',
  dark:  '<path d="M12 4l1.6 4.4L18 10l-4.4 1.6L12 16l-1.6-4.4L6 10l4.4-1.6z"/><path d="M19 17v4M17 19h4"/>',
  light: '<path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 0 0-3.5 10.9V16h7v-2.1A6 6 0 0 0 12 3z"/>',
  moon:  '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>',
  fog:   '<path d="M4 9h16M6 13h12M4 17h16"/>'
};

/**
 * Небо за страницей по активности: балл Kp для выбранной точки 0 — calm, 1–2 — active,
 * 3 — storm. Нет данных — прежнее состояние не трогаем.
 */
function skyMood(score) {
  if (score === null || score === undefined) return null;
  return score >= 3 ? 'storm' : (score >= 1 ? 'active' : 'calm');
}

/* Глубина неба за страницей. При прокрутке три слоя звёзд сдвигаются с разной скоростью:
   дальний почти стоит, ближний уходит заметнее — параллакс. На компьютере небо чуть следует
   за курсором, ближние слои сильнее. Только transform и translate (без перерисовки); при
   «уменьшить движение» и на касаниях — ничего. */
var SKY_LAYERS = [
  { sel: '.sky-stars--far', scroll: 0.02, cursor: 4 },
  { sel: '.sky-stars:not(.sky-stars--far):not(.sky-stars--near)', scroll: 0.05, cursor: 8 },
  { sel: '.sky-stars--near', scroll: 0.1, cursor: 16 },
  { sel: '.aurora-bg', scroll: 0, cursor: 40 },
  { sel: '.hero-sky', scroll: 0, cursor: 24 }
];

function initSkyDepth() {
  if (!document.querySelector || !window.requestAnimationFrame) return;
  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  var layers = SKY_LAYERS.map(function (l) { return { el: document.querySelector(l.sel), scroll: l.scroll, cursor: l.cursor }; })
    .filter(function (l) { return l.el; });
  if (!layers.length) return;

  var pending = false;
  window.addEventListener('scroll', function () {
    if (pending) return;
    pending = true;
    requestAnimationFrame(function () {
      pending = false;
      var y = Math.min(window.scrollY || 0, 4000);
      layers.forEach(function (l) {
        if (l.scroll) l.el.style.transform = 'translate3d(0, ' + (-y * l.scroll).toFixed(1) + 'px, 0)';
      });
    });
  }, { passive: true });

  document.addEventListener('pointermove', function (e) {
    if (e.pointerType !== 'mouse') return;
    var mx = e.clientX / innerWidth * 2 - 1;
    var my = e.clientY / innerHeight * 2 - 1;
    layers.forEach(function (l) {
      l.el.style.translate = (mx * l.cursor).toFixed(1) + 'px ' + (my * l.cursor * 0.6).toFixed(1) + 'px';
    });
  }, { passive: true });
}

function setSky(score) {
  var mood = skyMood(score);
  if (mood) document.documentElement.setAttribute('data-sky', mood);
}

var VERDICT_METERS = ['kp', 'sky', 'dark'];

/**
 * Три шкалы под уровнем: активность, небо, темнота — по три деления. Уровень высокий, только
 * когда все три хороши, поэтому по шкалам сразу видно, чего не хватает.
 */
function renderVerdictMeters(meters) {
  var box = $('verdict-meters');
  if (!box) return;
  box.innerHTML = '';
  VERDICT_METERS.forEach(function (key) {
    var score = meters ? meters[key] : null;
    var row = document.createElement('li');
    row.className = 'meter meter--' + (score === null ? 'none' : score);

    var name = document.createElement('span');
    name.className = 'meter__name';
    name.textContent = t('meter.' + key);

    var pips = document.createElement('span');
    pips.className = 'meter__pips';
    pips.setAttribute('aria-hidden', 'true');
    for (var i = 1; i <= 3; i++) {
      var pip = document.createElement('span');
      pip.className = 'meter__pip' + (score !== null && i <= score ? ' meter__pip--on' : '');
      pips.appendChild(pip);
    }

    // Для скринридера — словами: «Небо: 2 из 3».
    var value = document.createElement('span');
    value.className = 'meter__value';
    value.textContent = score === null ? t('meter.none') : t('meter.of', { n: score });

    row.appendChild(name);
    row.appendChild(pips);
    row.appendChild(value);
    box.appendChild(row);
  });
}

/* ------------------------------------------------------------------ */
/*  Оркестрация                                                        */
/* ------------------------------------------------------------------ */

/* ------------------------------------------------------------------ */
/*  Селектор точки                                                     */
/* ------------------------------------------------------------------ */

/** «68,97° с. ш.» / «68.97° N» / «北纬68.97°»: слова — в словарях, coord.<сторона>. */
function fmtCoord(value, positive, negative) {
  return t('coord.' + (value >= 0 ? positive : negative), { v: fmtNum(Math.abs(value).toFixed(2)) });
}

/** Подпись под заголовком и название вкладки. */
function renderPointMeta() {
  var point = currentPoint();
  var limits = kpThresholds(point);

  $('point-meta').textContent = t('meta.point', {
    lat: fmtCoord(point.lat, 'n', 's'),
    lon: fmtCoord(point.lon, 'e', 'w'),
    geo: fmtNum(point.geoLat.toFixed(1)),
    kp: fmtKp(limits.low)
  });

  // Название приложения — в <title> и манифесте; во вкладке браузера
  // впереди выбранная точка, чтобы несколько открытых вкладок различались.
  document.title = t('title.point', { name: pointName(point) });
}

function initPointSelect() {
  var select = $('point');

  // Сохранённое место могли удалить в другой вкладке — тогда первая точка области.
  state.point = pointById(savedPointId() || POINTS[0].id);
  renderPointOptions();
  renderPointMeta();

  select.addEventListener('change', function () {
    // «Добавить своё место…» — не точка: выбор остаётся прежним, открывается окно.
    if (select.value === ADD_PLACE) {
      select.value = currentPoint().id;
      openPlaceDialog(null);
      return;
    }
    selectPoint(select.value);
  });
}

/** Смена точки наблюдения: из выпадающего списка или с карты. */
function selectPoint(id) {
  state.point = pointById(id);
  savePointId(state.point.id);
  // Серверные уведомления привязаны к точке: подписка переезжает вместе с выбором
  // (для своего места — на ближайшую точку области: сервер знает только их).
  // По очереди и с точкой на момент отправки: при быстрой смене A → B запрос по A, дошедший
  // до сервера позже, оставил бы подписку на A.
  state.pushSyncQueue = (state.pushSyncQueue || Promise.resolve()).then(function () {
    return pushSync(pushPoint().id);
  });
  state.pushSyncQueue.then(function () {
    renderPushCard();
    renderNotifyDiagnostics();
  });
  renderPointMeta();
  renderOvation();
  renderOutlook();
  renderReports();
  // Цвет столбиков и порог видимости в прогнозе Kp — свои у каждой точки
  if (state.forecast) renderForecast(state.forecast, state.forecastAge, false);
  // Прошлые ночи — свои у каждой точки: на открытой вкладке сразу подгружаем новые.
  if (state.tab === 'tonight') loadHistory(false);

  // Облачность принадлежала прежней точке — её нельзя показывать для новой.
  // Kp и его прогноз планетарные, их при смене города не перезапрашиваем.
  state.cloud = null;
  replaceWithLoading('cloud-card');
  replaceWithLoading('wx-card');
  replaceWithLoading('verdict-card');
  replaceWithLoading('window-card');
  replaceWithLoading('night-card');

  loadCloud().then(function (cloud) {
    if (cloud === null && state.cloudPending) return; // ответ устарел
    renderDerived();
    updateStatus();
  });

  // Если по новой точке есть сохранённые данные, они уже на экране.
  renderDerived();
  if (typeof renderMap === 'function') renderMap();
}

/** Всё, что считается из уже загруженных данных. */
function renderDerived() {
  // Пока облачность для выбранной точки в пути и показать нечего, вердикт и
  // окно не трогаем: иначе на мгновение показалось бы «облачность: данных нет».
  // Если на экране сохранённые данные этой точки — считаем по ним.
  if (!(state.cloudPending && !state.cloud)) {
    renderVerdict();
    if (typeof renderWindow === 'function') renderWindow();
  }
  // Ночная вкладка опирается на общий прогноз Kp: если он обновился,
  // её оценки надо пересчитать. Но только когда данные уже загружены.
  if (state.tonight) renderTonight();
}

/**
 * Строка статуса в шапке. Запоминаем ключ и момент, а не готовый текст: язык, формат
 * времени и пояс можно сменить, и строка должна пересобраться.
 */
function setStatus(key, at) {
  state.status = { key: key, at: at || null };
  renderStatus();
}

function renderStatus() {
  if (!state.status) return;
  $('updated').textContent = t(state.status.key, state.status.at ? { time: fmtTime(state.status.at) } : undefined);
}

/** Строка статуса в шапке по текущему состоянию данных. */
function updateStatus() {
  // Свежесть определяется флагом stale, а не наличием данных: после отката
  // на кэш в state лежат значения, но «Обновлено» писать про них нельзя.
  var fresh = (state.kp && !state.kp.stale) || (state.cloud && !state.cloud.stale);

  if (fresh) {
    state.lastOk = new Date();
    setStatus('status.updated', state.lastOk);
  } else if (state.kp || state.cloud) {
    setStatus('status.offline_saved');
  } else if (state.lastOk) {
    setStatus('status.offline_last', state.lastOk);
  } else {
    setStatus('status.offline_none');
  }
}

/* ------------------------------------------------------------------ */
/*  Меню шапки на телефоне: язык, «Поделиться», ночное зрение.         */
/*  На широком экране кнопки меню нет, а его содержимое стоит в строке. */
/* ------------------------------------------------------------------ */

function setTopMenu(open) {
  $('menu-btn').setAttribute('aria-expanded', String(open));
  $('topbar-menu').classList.toggle('is-open', open);
}

function topMenuOpen() {
  return $('menu-btn').getAttribute('aria-expanded') === 'true';
}

function initTopMenu() {
  var btn = $('menu-btn');
  var menu = $('topbar-menu');
  btn.addEventListener('click', function () { setTopMenu(!topMenuOpen()); });
  // Выбор сделан — меню больше не нужно. Клик по свободному месту внутри меню его не закрывает.
  menu.addEventListener('click', function (e) {
    if (e.target.closest && e.target.closest('button')) setTopMenu(false);
  });
  document.addEventListener('click', function (e) {
    if (!topMenuOpen() || !e.target.closest) return;
    if (!e.target.closest('#topbar-menu') && !e.target.closest('#menu-btn')) setTopMenu(false);
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && topMenuOpen()) {
      setTopMenu(false);
      btn.focus();
    }
  });
}

function refreshAll() {
  // Автообновление, кнопка и возврат на вкладку могут совпасть по времени —
  // второе обновление просто присоединяется к идущему.
  if (state.refreshing) return state.refreshing;

  var btn = $('refresh');
  btn.disabled = true;
  setStatus('status.refreshing');
  markLoading('verdict-card');
  markLoading('window-card');
  markLoading('night-card');

  // Главное — Kp, облачность, прогноз и солнечный ветер: вердикт и окно пересчитываются, как
  // только пришло любое из них. Раньше они ждали всех запросов, включая второстепенные
  // (отметки очевидцев, OVATION), и при первом заходе карточка «Шанс» висела в загрузке,
  // пока не ответит самый медленный.
  var core = [loadKp(), loadCloud(), loadForecast(), loadSolarWind(), loadHp30()].map(function (task) {
    return task.then(renderDerived, renderDerived);
  });
  var coreDone = Promise.all(core).then(function () {
    renderDerived();
    updateStatus();
  });
  // OVATION и отметки очевидцев тоже влияют на вердикт (activityScore, verdictLevel), но приходят
  // позже — пересчитываем, когда пришли, не задерживая главное.
  var tasks = [coreDone, loadOvation(false).then(renderDerived),
    typeof loadReports === 'function' ? loadReports(true).then(renderDerived) : Promise.resolve()];
  // Лучшая ночь ближайших дней на главной считается по облачности всех точек.
  if (typeof loadTonight === 'function') tasks.push(loadTonight(false));
  // Сетка облаков — 90 точек, для Open-Meteo это 90 обращений: не чаще раза в час (loadCloudGrid
  // сама решает, пора ли) и только на открытой карте. Раньше она перезапрашивалась при каждом
  // обновлении — открытая весь день вкладка выбирала суточный лимит Open-Meteo на адрес, и
  // облачность и погода на «Сейчас» переставали загружаться.
  if (state.cloudGrid && state.tab === 'map' && typeof loadCloudGrid === 'function') tasks.push(loadCloudGrid(false));

  // Загрузчики уже положили на экран сохранённые данные — вердикт и окно
  // считаем по ним сразу, не дожидаясь сети.
  renderDerived();

  state.refreshing = Promise.all(tasks)
    .then(function () {
      renderDerived();
      updateStatus();
    })
    .finally(function () {
      btn.disabled = false;
      state.refreshing = null;
    });

  return state.refreshing;
}
