import test from 'node:test';
import assert from 'node:assert/strict';
import { handleRequest } from '../src/api.js';
import { runCheck } from '../src/check.js';
import { resetWidgetMemory, WIDGET_FRESH_MS, readPrecip, auroraStrength } from '../src/widget.js';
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
  assert.match(res.headers.get('Cache-Control'), /public, max-age=300/);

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
