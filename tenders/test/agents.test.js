import test from 'node:test';
import assert from 'node:assert/strict';
import { legalRisks, supplierInquiry, validateSupplierQuotes, validateLegalDecisions } from '../agents.js';
import { makeApp, listen, NOW } from './helpers.js';

const DOC = { text: [
  'Техническая спецификация',
  'IP-видеокамера 4 Мп, не менее 30 м ИК-подсветки',
  'Срок поставки: в течение 15 календарных дней с даты заключения договора',
  'Поставщик вносит обеспечение исполнения договора в размере 3%',
  'За просрочку поставки начисляется неустойка 0,1% за каждый день',
  'Оплата производится в течение 30 дней после подписания акта приёма-передачи',
  'Гарантийный срок не менее 36 месяцев',
  'Монтаж и пусконаладочные работы входят в стоимость',
].join('\n') };

test('юрист: находит риски с цитатой и номером строки', () => {
  const r = legalRisks({ lot: { deadline_at: new Date(NOW + 10 * 864e5).toISOString(), region_code: '751110000' }, document: DOC, now: NOW });
  const keys = r.risks.map(x => x.key);
  for (const k of ['short_delivery', 'contract_security', 'penalty', 'postpay', 'long_warranty', 'installation']) assert.ok(keys.includes(k), k);
  const d = r.risks.find(x => x.key === 'short_delivery');
  assert.equal(d.line, 3); assert.match(d.quote, /15 календарных дней/); assert.equal(d.level, 'high');
  assert.equal(r.verdict, 'stop');
  assert.ok(!keys.includes('far_region') && !keys.includes('domestic'));
});

test('юрист: длинный срок поставки и короткая гарантия не считаются риском', () => {
  const r = legalRisks({ document: { text: 'Срок поставки в течение 60 календарных дней\nГарантия 12 месяцев' }, now: NOW });
  assert.deepEqual(r.risks, []); assert.equal(r.verdict, 'ok');
});

test('юрист: отметка «риск принят» снимает стоп, без ТЗ вывод «нужен документ»', () => {
  const lot = { deadline_at: new Date(NOW + 10 * 864e5).toISOString() };
  const decisions = { short_delivery: 'accepted' };
  const r = legalRisks({ lot, document: DOC, decisions, now: NOW });
  assert.equal(r.verdict, 'check');
  assert.equal(r.risks.find(x => x.key === 'short_delivery').decision, 'accepted');
  assert.equal(legalRisks({ lot, now: NOW }).verdict, 'no_document');
  const late = legalRisks({ lot: { deadline_at: new Date(NOW - 864e5).toISOString(), region_code: '271010000', method: 'Из одного источника' }, now: NOW });
  assert.deepEqual(late.risks.map(x => x.key).sort(), ['closed', 'far_region', 'single_source']);
  assert.throws(() => validateLegalDecisions({ x: 'maybe' }));
  assert.deepEqual(validateLegalDecisions({ penalty: 'resolved', closed: null }), { penalty: 'resolved' });
});

test('юрист: национальный режим и бренд без эквивалента', () => {
  const r = legalRisks({ document: { text: 'Закупка проводится с применением национального режима\nТовар марки Hikvision, эквивалент не допускается' }, now: NOW });
  assert.deepEqual(r.risks.map(x => x.key), ['domestic', 'no_equivalent']);
});

test('запрос КП: три языка, без пустых строк, ошибки ввода', () => {
  const r = supplierInquiry({ product: 'IP-видеокамера', model: 'DS-2CD1043G2', quantity: '40 шт', specs: ['4 Мп', 'ИК 30 м', ''] });
  assert.deepEqual(Object.keys(r.texts), ['ru', 'en', 'zh']);
  assert.match(r.texts.zh, /请提供/); assert.match(r.texts.zh, /DS-2CD1043G2/); assert.match(r.texts.zh, /40 шт/);
  assert.match(r.texts.en, /Technical requirements:\n- 4 Мп\n- ИК 30 м\n\n/);
  assert.match(r.texts.ru, /СУЛТАН TRADE LD/);
  assert.throws(() => supplierInquiry({}), /наименование/);
});

test('журнал поставщиков: проверка полей', () => {
  const [q] = validateSupplierQuotes([{ supplier: 'Shenzhen X', currency: 'cny', unitPrice: '120.5', moq: 10, leadDays: 20, status: 'replied', date: '2026-12-09', incoterm: 'fob' }]);
  assert.equal(q.currency, 'CNY'); assert.equal(q.unitPrice, 120.5); assert.equal(q.incoterm, 'FOB');
  assert.throws(() => validateSupplierQuotes([{ supplier: '' }]), /поставщик/);
  assert.throws(() => validateSupplierQuotes([{ supplier: 'A', currency: 'RUB' }]), /Валюта/);
  assert.throws(() => validateSupplierQuotes([{ supplier: 'A', unitPrice: -1 }]), /Цена/);
});

test('API: юрист, журнал поставщиков и сводка из 6 шагов', async () => {
  const t = makeApp(); const s = await listen(t.app); const boss = 'token:u1:boss@example.com';
  try {
    await s.call('POST', '/api/tenders/sync/demo', { token: boss });
    const lot = (await s.call('GET', '/api/tenders?limit=50', { token: boss })).json.items.find(i => i.is_open);
    const p0 = (await s.call('GET', `/api/tenders/${lot.id}/pipeline`, { token: boss })).json;
    assert.deepEqual(p0.steps.map(x => x.key), ['lot', 'spec', 'match', 'supplier', 'finance', 'legal']);
    assert.equal(p0.verdict.code, 'wait');
    assert.equal((await s.call('GET', `/api/tenders/${lot.id}/legal`, { token: boss })).json.verdict, 'no_document');

    const put = await s.call('PUT', `/api/tenders/${lot.id}/workspace`, { token: boss, body: { supplierQuotes: [{ supplier: 'Shenzhen X', currency: 'USD', unitPrice: 30, status: 'chosen' }], legalDecisions: { penalty: 'accepted' } } });
    assert.equal(put.status, 200, JSON.stringify(put.json));
    const p1 = (await s.call('GET', `/api/tenders/${lot.id}/pipeline`, { token: boss })).json;
    assert.equal(p1.steps.find(x => x.key === 'supplier').state, 'done');
    assert.equal((await s.call('PUT', `/api/tenders/${lot.id}/workspace`, { token: boss, body: { supplierQuotes: [{ supplier: '' }] } })).status, 400);

    const inq = await s.call('POST', '/api/tenders/supplier-inquiry', { token: boss, body: { product: 'Турникет', quantity: 2 } });
    assert.equal(inq.status, 200); assert.match(inq.json.texts.zh, /турникет|Турникет/);
    assert.equal((await s.call('GET', `/api/tenders/${lot.id}/pipeline`, { token: 'token:u2:x@y.kz' })).status, 403);
  } finally { await s.close(); }
});
