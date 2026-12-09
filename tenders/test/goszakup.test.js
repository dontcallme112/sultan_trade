import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createGoszakupApiAdapter, portalDate, LOTS_QUERY, CHECK_QUERY } from '../adapters/goszakup.js';
import { makeApp, listen, NOW } from './helpers.js';

const TOKEN = 'secret-token-123';
const future = '2026-10-05 18:00:00', past = '2026-09-01 18:00:00';

// Лот в форме ответа OWS v3 (имена полей — из официальной схемы Lots/TrdBuy).
const lot = (id, o = {}) => ({
  id, lotNumber: `${id}-ЗЦП1`, nameRu: o.nameRu || 'IP-видеокамера', descriptionRu: o.descriptionRu || 'Камера видеонаблюдения 4 Мп',
  amount: o.amount ?? 1500000, count: 10, customerBin: '123456789012', customerNameRu: 'ГУ Тестовая школа',
  trdBuyId: 900 + id, trdBuyNumberAnno: `${900 + id}-1`, plnPointKatoList: ['751110000'],
  RefLotsStatus: { nameRu: 'Опубликован' },
  TrdBuy: { numberAnno: `${900 + id}-1`, publishDate: '2026-09-28 10:00:00', startDate: '2026-09-28 10:00:00', endDate: o.endDate || future,
    refBuyStatusId: o.status ?? 240, RefBuyStatus: { nameRu: 'Опубликовано (прием ценовых предложений)' }, RefTradeMethods: { nameRu: 'Запрос ценовых предложений' } },
});

function fakeFetch(handler) {
  const calls = [];
  const fn = async (url, init) => {
    const body = JSON.parse(init.body);
    calls.push({ url, auth: init.headers.Authorization, body });
    const r = handler(body, calls.length);
    if (r instanceof Error) throw r;
    return { ok: r.status ? r.status < 400 : true, status: r.status || 200, json: async () => r.json };
  };
  fn.calls = calls;
  return fn;
}
const adapter = (fetchImpl, env = {}) => createGoszakupApiAdapter({ GOSZAKUP_API_TOKEN: TOKEN, GOSZAKUP_SEARCH_TERMS: 'видеокамера,турникет', ...env }, { fetchImpl, now: () => NOW, sleep: async () => {} });

test('время портала (Казахстан, UTC+5) переводится в ISO', () => {
  assert.equal(portalDate('2026-10-05 18:00:00'), '2026-10-05T13:00:00.000Z');
  assert.equal(portalDate(null), null);
  assert.equal(portalDate('мусор'), null);
});

test('запрос: правильный адрес, Bearer-токен, фильтр по тексту, лимит 200', async () => {
  const f = fakeFetch(() => ({ json: { data: { Lots: [] } } }));
  await adapter(f).fetch();
  assert.equal(f.calls.length, 2);
  assert.equal(f.calls[0].url, 'https://ows.goszakup.gov.kz/v3/graphql');
  assert.equal(f.calls[0].auth, `Bearer ${TOKEN}`);
  assert.equal(f.calls[0].body.query, LOTS_QUERY);
  assert.deepEqual(f.calls[0].body.variables, { f: { nameDescriptionRu: 'видеокамера' }, limit: 200 });
  assert.equal(f.calls[1].body.variables.f.nameDescriptionRu, 'турникет');
});

test('берутся только открытые лоты, без дублей, поля переносятся без выдумок', async () => {
  const f = fakeFetch(b => ({ json: { data: { Lots: b.variables.f.nameDescriptionRu === 'видеокамера'
    ? [lot(1), lot(2, { status: 350 }), lot(3, { endDate: past })]
    : [lot(1), lot(4, { nameRu: 'Турникет', descriptionRu: 'Турникет-трипод' })] } } }));
  const lots = await adapter(f).fetch();
  assert.deepEqual(lots.map(l => l.external_id).sort(), ['1', '4']);
  const l = lots.find(x => x.external_id === '1');
  assert.equal(l.source, 'goszakup-api'); assert.equal(l.is_demo, false);
  assert.equal(l.total_price, 1500000); assert.equal(l.quantity, 10);
  assert.equal(l.method, 'Запрос ценовых предложений');
  assert.equal(l.status_raw, 'Опубликовано (прием ценовых предложений)');
  assert.equal(l.deadline_at, '2026-10-05T13:00:00.000Z');
  assert.equal(l.region_code, '751110000'); assert.equal(l.url, null);
  assert.equal(l.extra.announcement_number, '901-1');
  assert.ok(l.directions.includes('cctv'));
  assert.ok(lots.find(x => x.external_id === '4').directions.includes('acs'));
});

test('постраничное чтение через after/lastId и потолок страниц', async () => {
  const full = Array.from({ length: 200 }, (_, i) => lot(1000 + i));
  const f = fakeFetch((b, n) => ({ json: { data: { Lots: n === 1 ? full : [lot(5000)] }, extensions: { pageInfo: { lastId: 1199, hasNextPage: true } } } }));
  const lots = await adapter(f, { GOSZAKUP_SEARCH_TERMS: 'видеокамера', GOSZAKUP_PAGES_PER_TERM: '2' }).fetch();
  assert.equal(f.calls.length, 2);
  assert.equal(f.calls[1].body.variables.after, 1199);
  assert.equal(lots.length, 201);
  const one = fakeFetch(() => ({ json: { data: { Lots: full }, extensions: { pageInfo: { lastId: 1199, hasNextPage: true } } } }));
  await adapter(one, { GOSZAKUP_SEARCH_TERMS: 'видеокамера' }).fetch();
  assert.equal(one.calls.length, 1, 'по умолчанию одна страница на слово');
});

test('отклонённый токен останавливает обход сразу; текст ошибки без токена', async () => {
  const f = fakeFetch(() => ({ status: 401, json: {} }));
  await assert.rejects(() => adapter(f).fetch(), e => e.code === 'AUTH' && !e.message.includes(TOKEN));
  assert.equal(f.calls.length, 1);
});

test('сбои портала: повторы, частичный результат, полный отказ', async () => {
  let n = 0;
  const flaky = fakeFetch(() => (++n === 1 ? { status: 503, json: {} } : { json: { data: { Lots: [lot(7)] } } }));
  assert.equal((await adapter(flaky, { GOSZAKUP_SEARCH_TERMS: 'видеокамера' }).fetch()).length, 1);
  const half = fakeFetch(b => (b.variables.f.nameDescriptionRu === 'турникет' ? new Error('ECONNRESET') : { json: { data: { Lots: [lot(8)] } } }));
  assert.equal((await adapter(half).fetch()).length, 1);
  const down = fakeFetch(() => ({ status: 502, json: {} }));
  await assert.rejects(() => adapter(down).fetch(), e => e.code === 'UNAVAILABLE');
  const gqlErr = fakeFetch(() => ({ json: { errors: [{ message: 'Cannot query field "foo"' }] } }));
  await assert.rejects(() => adapter(gqlErr, { GOSZAKUP_SEARCH_TERMS: 'видеокамера' }).fetch(), e => e.code === 'UPSTREAM' && /GraphQL/.test(e.message));
});

test('без токена — никаких запросов', async () => {
  const f = fakeFetch(() => ({ json: { data: { Lots: [] } } }));
  const a = createGoszakupApiAdapter({}, { fetchImpl: f });
  assert.equal(a.status().state, 'needs_connection');
  await assert.rejects(() => a.fetch(), e => e.code === 'NOT_CONNECTED');
  await assert.rejects(() => a.check(), e => e.code === 'NOT_CONNECTED');
  assert.equal(f.calls.length, 0);
});

// Сквозная проверка: настоящий HTTP-сервер вместо портала, сервис, журнал, проверка подключения через API раздела.
test('по HTTP: проверка подключения, синк в базу, повтор не пишет заново, ошибки в журнал', async () => {
  let mode = 'ok'; const seen = [];
  const portal = http.createServer((req, res) => {
    let raw = ''; req.on('data', c => { raw += c; }); req.on('end', () => {
      const body = JSON.parse(raw); seen.push({ auth: req.headers.authorization, query: body.query });
      if (mode === 'auth') { res.writeHead(401); return res.end('{}'); }
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify(body.query === CHECK_QUERY
        ? { data: { Lots: [{ id: 1, lotNumber: '1' }] }, extensions: { pageInfo: { totalCount: 123456 } } }
        : { data: { Lots: [lot(11), lot(12, { nameRu: 'Турникет' })] } }));
    });
  });
  await new Promise(r => portal.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${portal.address().port}/v3/graphql`;
  const t = makeApp({ env: { GOSZAKUP_API_TOKEN: TOKEN, GOSZAKUP_GRAPHQL_URL: url, GOSZAKUP_SEARCH_TERMS: 'видеокамера' } });
  const s = await listen(t.app); const boss = 'token:u1:boss@example.com';
  try {
    const chk = await s.call('POST', '/api/tenders/sources/goszakup-api/check', { token: boss });
    assert.equal(chk.status, 200); assert.equal(chk.json.ok, true); assert.equal(chk.json.total, 123456);
    assert.ok(!JSON.stringify(chk.json).includes(TOKEN));
    assert.equal((await s.call('POST', '/api/tenders/sources/goszakup-api/check', { token: 'token:u9:x@y.kz' })).status, 403);
    assert.equal((await s.call('POST', '/api/tenders/sources/demo/check', { token: boss })).status, 400);

    const r1 = await s.call('POST', '/api/tenders/sync/goszakup-api', { token: boss });
    assert.equal(r1.status, 200); assert.equal(r1.json.inserted, 2);
    const r2 = await s.call('POST', '/api/tenders/sync/goszakup-api', { token: boss });
    assert.equal(r2.json.unchanged, 2); assert.equal(r2.json.inserted, 0);
    const list = await s.call('GET', '/api/tenders?source=goszakup-api&limit=50', { token: boss });
    assert.equal(list.json.total, 2); assert.ok(list.json.items.every(i => !i.is_demo));

    mode = 'auth';
    const bad = await s.call('POST', '/api/tenders/sync/goszakup-api', { token: boss });
    assert.equal(bad.status, 502); assert.match(bad.json.error, /токен/);
    const src = (await s.call('GET', '/api/tenders/sources', { token: boss })).json.sources.find(x => x.id === 'goszakup-api');
    assert.equal(src.state, 'ready'); assert.equal(src.last_ok, false); assert.ok(src.last_success_at);
    assert.ok(!JSON.stringify(src).includes(TOKEN));
    assert.ok(seen.every(x => x.auth === `Bearer ${TOKEN}`));
  } finally { await s.close(); await new Promise(r => portal.close(r)); }
});
