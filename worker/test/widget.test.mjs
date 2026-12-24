import test from 'node:test';
import assert from 'node:assert/strict';
import { handleRequest } from '../src/api.js';
import { runCheck } from '../src/check.js';
import { resetWidgetMemory, WIDGET_FRESH_MS, readPrecip, auroraStrength } from '../src/widget.js';
import { recordWorkerError } from '../src/bugs.js';
import { makeEnv, makeFetch, addSub, fakeCtx, NIGHT, DAY, MIN } from './helpers.mjs';

function widgetReq(query = '') {
  return new Request('https://push.example/widget' + query, { method: 'GET' });
}

function cloudOf(pct) {
  return () => ({ low: pct, mid: pct, high: 0, total: pct });
}

test('GET /widget работает без заголовка Origin и отдаёт компактный JSON', async () => {
  resetWidgetMemory();
  const { env } = await makeEnv();
  const fetchFn = makeFetch(NIGHT, { kp: 4.3, bz: -6.4, cloud: cloudOf(15) });

  const res = await handleRequest(widgetReq('?point=murmansk&lang=ru'), env, fakeCtx(), NIGHT, fetchFn);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('Access-Control-Allow-Origin'), '*');
  assert.match(res.headers.get('Cache-Control'), /public, max-age=120/);

  const body = await res.json();
  assert.equal(body.v, 1);
  assert.deepEqual(body.point, { id: 'murmansk', name: 'Мурманск' });
  assert.equal(body.level, 'high');
  assert.equal(body.status, 'Высокий шанс');
  assert.equal(body.kp, 4.3);
  assert.equal(body.bz, -6.4);
  assert.ok(typeof body.cloud === 'number' && body.cloud >= 0 && body.cloud <= 100);
  assert.equal(body.dark, 'full');
  assert.equal(body.stale, false);
  assert.equal(body.url, 'https://auroramurmansk.ru/#point=murmansk');
});

test('GET /widget кэширует все 7 точек на 10 минут и не повторяет запросы к Open-Meteo', async () => {
  resetWidgetMemory();
  const { env } = await makeEnv();
  const fetchFn = makeFetch(NIGHT, { kp: 3.1, bz: -3.0, cloud: cloudOf(20) });

  const r1 = await handleRequest(widgetReq('?point=murmansk&lang=ru'), env, fakeCtx(), NIGHT, fetchFn);
  assert.equal(r1.status, 200);
  const callsAfterFirst = fetchFn.calls.length;
  assert.ok(callsAfterFirst > 0);

  // Запрос другой точки через 3 минуты берётся из кэша без внешних вызовов.
  const r2 = await handleRequest(widgetReq('?point=teriberka&lang=en'), env, fakeCtx(), NIGHT + 3 * MIN, fetchFn);
  assert.equal(r2.status, 200);
  assert.equal(fetchFn.calls.length, callsAfterFirst, 'повторных запросов быть не должно');
  const b2 = await r2.json();
  assert.deepEqual(b2.point, { id: 'teriberka', name: 'Teriberka' });
  assert.equal(b2.url, 'https://auroramurmansk.ru/#point=teriberka');

  // Через 11 минут снимок обновляется.
  const r3 = await handleRequest(widgetReq('?point=kirovsk&lang=zh'), env, fakeCtx(), NIGHT + WIDGET_FRESH_MS + MIN, fetchFn);
  assert.equal(r3.status, 200);
  assert.ok(fetchFn.calls.length > callsAfterFirst);
  const b3 = await r3.json();
  assert.equal(b3.point.id, 'kirovsk');
  assert.equal(b3.point.name, '基洛夫斯克');
});

test('GET /widget при неизвестной точке и языке откатывается к murmansk и ru', async () => {
  resetWidgetMemory();
  const { env } = await makeEnv();
  const fetchFn = makeFetch(DAY, { kp: 1.0, cloud: cloudOf(10) });

  const res = await handleRequest(widgetReq('?point=mars&lang=de'), env, fakeCtx(), DAY, fetchFn);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.point.id, 'murmansk');
  assert.equal(body.dark, 'light');
  assert.equal(body.status, 'Низкий шанс');
  assert.equal(body.hint, 'Сейчас светло, сияния не видно');
});

test('GET /widget при сбое источников отдаёт последнюю копию с флагом stale: true', async () => {
  resetWidgetMemory();
  const { env } = await makeEnv();
  const okFetch = makeFetch(NIGHT, { kp: 4.0, cloud: cloudOf(25) });
  await handleRequest(widgetReq('?point=murmansk'), env, fakeCtx(), NIGHT, okFetch);

  const failFetch = async () => new Response('fail', { status: 502 });
  const res = await handleRequest(widgetReq('?point=murmansk'), env, fakeCtx(), NIGHT + WIDGET_FRESH_MS + MIN, failFetch);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.stale, true);
  assert.equal(body.kp, 4.0);
});

test('GET /widget использует снимок, сохранённый проходом checkOnce, без новых запросов', async () => {
  resetWidgetMemory();
  const { env } = await makeEnv();
  addSub(env, { n: 1, point: 'murmansk' });

  const checkFetch = makeFetch(NIGHT, { kp: 4.5, bz: -5.5, cloud: cloudOf(10) });
  await runCheck(env, NIGHT, checkFetch);

  const widgetFetch = makeFetch(NIGHT + MIN, { kp: 1.0, cloud: cloudOf(90) });
  const res = await handleRequest(widgetReq('?point=murmansk'), env, fakeCtx(), NIGHT + MIN, widgetFetch);
  assert.equal(res.status, 200);
  assert.equal(widgetFetch.calls.length, 0, 'данные должны прийти из снимка checkOnce');
  const body = await res.json();
  assert.equal(body.kp, 4.5);
  assert.equal(body.level, 'high');
});

test('readPrecip определяет снег, дождь и туман по интенсивности 0..3', () => {
  assert.deepEqual(readPrecip({ snowfall: 0, rain: 0, weather_code: 0 }), { type: 'none', intensity: 0 });
  assert.deepEqual(readPrecip({ snowfall: 0.2, weather_code: 71 }), { type: 'snow', intensity: 1 });
  assert.deepEqual(readPrecip({ snowfall: 0.8, weather_code: 73 }), { type: 'snow', intensity: 2 });
  assert.deepEqual(readPrecip({ snowfall: 2.1, weather_code: 75 }), { type: 'snow', intensity: 3 });
  assert.deepEqual(readPrecip({ rain: 0.3, weather_code: 61 }), { type: 'rain', intensity: 1 });
  assert.deepEqual(readPrecip({ rain: 5.0, weather_code: 65 }), { type: 'rain', intensity: 3 });
  assert.deepEqual(readPrecip({ weather_code: 45 }), { type: 'fog', intensity: 1 });
});

test('auroraStrength возвращает 0..4 в зависимости от темноты, Kp и Bz', () => {
  assert.equal(auroraStrength('high', 6.8, -12, 'light', 3), 0);
  assert.equal(auroraStrength('low', 1.0, 2, 'full', 3), 0);
  assert.equal(auroraStrength('mid', 2.4, -2, 'full', 3), 1);
  assert.equal(auroraStrength('high', 3.5, -3, 'full', 3), 2);
  assert.equal(auroraStrength('high', 5.2, -4, 'full', 3), 3);
  assert.equal(auroraStrength('high', 7.0, -10, 'full', 3), 4);
});

test('GET /widget возвращает kpThreshold, hours, aurora и precip', async () => {
  resetWidgetMemory();
  const { env } = await makeEnv();
  const fetchFn = makeFetch(NIGHT, { kp: 5.3, bz: -7.0, cloud: cloudOf(25) });

  const res = await handleRequest(widgetReq('?point=murmansk&lang=ru'), env, fakeCtx(), NIGHT, fetchFn);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.kpThreshold, 3);
  assert.equal(body.aurora, 3);
  assert.deepEqual(body.precip, { type: 'none', intensity: 0 });
  assert.ok(Array.isArray(body.hours) && body.hours.length === 4);
});

test('GET /widget возвращает moon, weatherLabel и schema: 2', async () => {
  resetWidgetMemory();
  const { env } = await makeEnv();
  const fetchFn = makeFetch(NIGHT, { kp: 2.1, bz: 1.5, cloud: cloudOf(95) });

  const res = await handleRequest(widgetReq('?point=murmansk&lang=ru'), env, fakeCtx(), NIGHT, fetchFn);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.schema, 2);
  assert.equal(body.weatherLabel, 'Пасмурно');
  assert.equal(typeof body.moon.up, 'boolean');
  assert.equal(typeof body.moon.illum, 'number');
});

test('POST /widget-bug записывает ошибку виджета в журнал bugs для Telegram-бота', async () => {
  const { env } = await makeEnv();
  const req = new Request('https://push.example/widget-bug', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      platform: 'ios',
      v: 'v89',
      point: 'murmansk',
      os: 'iOS 18',
      msg: 'network timeout loading /widget',
      detail: 'retry 2 failed'
    })
  });
  const res = await handleRequest(req, env, fakeCtx(), NIGHT);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.ok, true);
  assert.equal(body.recorded, true);

  const row = await env.DB.prepare("SELECT kind, msg, src, ua, page, ver FROM bugs WHERE kind = 'widget'").first();
  assert.ok(row);
  assert.equal(row.kind, 'widget');
  assert.equal(row.src, 'widget/ios');
  assert.equal(row.page, 'widget:murmansk');
  assert.equal(row.ver, 'v89');
  assert.match(row.ua, /iOS · Scriptable/);

  // Невалидная платформа отклоняется
  const bad = new Request('https://push.example/widget-bug', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ platform: 'windows', msg: 'oops' })
  });
  const badRes = await handleRequest(bad, env, fakeCtx(), NIGHT);
  assert.equal(badRes.status, 400);
});

test('старый снимок schema 1 без entry.at не залипает после saveWidgetPoints для одной точки', async () => {
  resetWidgetMemory();
  const { env } = await makeEnv();
  // Кладём старый снимок v1 в meta без schema и без entry.at
  const oldSnap = {
    updatedAt: NIGHT - 30 * MIN,
    kp: 2.0,
    bz: 0,
    points: { teriberka: { level: 'low', cloud: 100, alt: -15, seen: 0 } }
  };
  await env.DB.prepare('INSERT INTO meta(key, value) VALUES(?, ?)').bind('widget_snapshot', JSON.stringify(oldSnap)).run();

  // Проход checkOnce обновляет только murmansk
  addSub(env, { n: 1, point: 'murmansk' });
  await runCheck(env, NIGHT, makeFetch(NIGHT, { kp: 4.0, cloud: cloudOf(20) }));

  // Запрос teriberka должен пойти за свежими данными, а не отдать старый v1 как свежий
  const freshFetch = makeFetch(NIGHT + MIN, { kp: 5.0, bz: -6.0, cloud: cloudOf(10) });
  const res = await handleRequest(widgetReq('?point=teriberka&lang=ru'), env, fakeCtx(), NIGHT + MIN, freshFetch);
  assert.equal(res.status, 200);
  assert.ok(freshFetch.calls.length > 0, 'для teriberka должен быть свежий запрос');
  const body = await res.json();
  assert.equal(body.kp, 5.0);
  assert.equal(body.stale, false);
});

test('виджет перечитывает свежий снимок из D1 при устаревании памяти изолята', async () => {
  resetWidgetMemory();
  const { env } = await makeEnv();
  const f1 = makeFetch(NIGHT, { kp: 2.0, cloud: cloudOf(80) });
  await handleRequest(widgetReq('?point=murmansk'), env, fakeCtx(), NIGHT, f1);

  // Другой изолят (например, cron) записал более свежий снимок в D1
  const later = NIGHT + WIDGET_FRESH_MS + MIN;
  const newerSnap = {
    schema: 2,
    updatedAt: later,
    kp: 5.5,
    bz: -9.0,
    points: {
      murmansk: { level: 'high', cloud: 12, alt: -18, seen: 2, temp: -6, precip: { type: 'snow', intensity: 2 }, hours: [], at: later }
    }
  };
  await env.DB.prepare('UPDATE meta SET value = ? WHERE key = ?').bind(JSON.stringify(newerSnap), 'widget_snapshot').run();

  const f2 = makeFetch(later + MIN, { kp: 1.0, cloud: cloudOf(99) });
  const res = await handleRequest(widgetReq('?point=murmansk'), env, fakeCtx(), later + MIN, f2);
  assert.equal(res.status, 200);
  assert.equal(f2.calls.length, 0, 'должен подхватиться свежий снимок из D1 без похода в Open-Meteo');
  const body = await res.json();
  assert.equal(body.kp, 5.5);
  assert.equal(body.temp, -6);
});

test('спам в /widget-bug упирается в свой лимит и не блокирует ошибки сервера', async () => {
  const { env } = await makeEnv();
  for (let i = 0; i < 12; i++) {
    const req = new Request('https://push.example/widget-bug', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ platform: 'android', v: 'v89', msg: 'unique error #' + String.fromCharCode(65 + i) })
    });
    await handleRequest(req, env, fakeCtx(), NIGHT);
  }
  const { c } = await env.DB.prepare("SELECT COUNT(*) AS c FROM bugs WHERE kind = 'widget'").first();
  assert.equal(c, 10, 'widget ограничен 10 новыми ошибками в час');

  // При этом ошибка сервера всё равно записывается
  await recordWorkerError(env, 'check', new Error('real worker crash'), NIGHT);
  const { w } = await env.DB.prepare("SELECT COUNT(*) AS w FROM bugs WHERE kind = 'worker'").first();
  assert.equal(w, 1);
});
