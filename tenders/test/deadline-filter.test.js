import test from 'node:test';
import assert from 'node:assert/strict';
import { makeApp, NOW } from './helpers.js';

const day = 86400000;
const at = d => new Date(NOW + d * day).toISOString();

test('minDays hides lots that close too soon or have no deadline, and reports how many were hidden', async () => {
  const m = makeApp();
  await m.store.upsertLots([
    { source: 'test', external_id: 'past', title: 'Камеры просрочено', deadline_at: at(-1) },
    { source: 'test', external_id: 'soon', title: 'Камеры завтра', deadline_at: at(1) },
    { source: 'test', external_id: 'ok', title: 'Камеры через неделю', deadline_at: at(7) },
    { source: 'test', external_id: 'none', title: 'Камеры без срока' },
  ]);
  const all = await m.service.list('u1', {});
  assert.equal(all.total, 4);
  assert.equal(all.hiddenByDeadline, 0);
  const two = await m.service.list('u1', { minDays: '2' });
  assert.deepEqual(two.items.map(i => i.title), ['Камеры через неделю']);
  assert.equal(two.hiddenByDeadline, 3);
  const zero = await m.service.list('u1', { minDays: '0' });
  assert.deepEqual(zero.items.map(i => i.title).sort(), ['Камеры завтра', 'Камеры через неделю']);
  // other filters apply first: hidden counts only lots that matched them
  const search = await m.service.list('u1', { minDays: '2', search: 'завтра' });
  assert.equal(search.total, 0);
  assert.equal(search.hiddenByDeadline, 1);
  await assert.rejects(m.service.list('u1', { minDays: '-1' }), e => e.status === 400);
});

test('goszakup lots get a link to the announcement on the portal', async () => {
  const m = makeApp();
  await m.store.upsertLots([
    { source: 'goszakup-api', external_id: '1', title: 'Видеонаблюдение', extra: { trd_buy_id: 18035802 } },
    { source: 'goszakup-api', external_id: '2', title: 'Без объявления', extra: {} },
    { source: 'test', external_id: '3', title: 'Свой адрес', url: 'https://example.com/lot', extra: { trd_buy_id: 5 } },
  ]);
  const byTitle = Object.fromEntries((await m.service.list('u1', {})).items.map(i => [i.title, i.source_url]));
  assert.equal(byTitle['Видеонаблюдение'], 'https://goszakup.gov.kz/ru/announce/index/18035802');
  assert.equal(byTitle['Без объявления'], null);
  assert.equal(byTitle['Свой адрес'], 'https://example.com/lot');
});
