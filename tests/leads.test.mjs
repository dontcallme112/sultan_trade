import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { validateLead, leadMessage, normalizeKzPhone } from '../leads.js';

test('телефон: казахстанские форматы', () => {
  for (const v of ['+7 701 123 45 67', '87011234567', '7011234567', '8 (701) 123-45-67']) assert.equal(normalizeKzPhone(v), '+77011234567', v);
  for (const v of ['', '123', '+7 495 123 45 67', '+1 701 123 4567']) assert.equal(normalizeKzPhone(v), null, v);
});

test('заявка на монтаж: проверка полей и текст для Telegram без HTML-инъекций', () => {
  assert.throws(() => validateLead({ type: 'install', name: 'А', phone: '1' }), e => !!(e.fields.name && e.fields.phone && e.fields.service));
  assert.throws(() => validateLead({ type: 'hack' }), /Неизвестный/);
  assert.throws(() => validateLead({ type: 'install', name: 'Ерлан', phone: '87011234567', service: 'cctv', bin: '123' }), e => !!e.fields.bin);
  const lead = validateLead({ type: 'install', name: 'Ерлан <b>', phone: '87011234567', service: 'cctv', company: 'ТОО Ромашка', bin: '123456789012', city: 'Алматы', message: 'Склад 800 м², 16 камер' });
  const msg = leadMessage(lead, { page: 'https://stockeratrade.com/services' });
  assert.match(msg, /Монтаж под ключ/); assert.match(msg, /Видеонаблюдение/); assert.match(msg, /\+77011234567/);
  assert.match(msg, /БИН\/ИИН 123456789012/); assert.match(msg, /Ерлан &lt;b&gt;/); assert.ok(!msg.includes('<b>Ерлан'));
});

test('быстрый заказ: товары обязательны, итог только если все цены известны', () => {
  assert.throws(() => validateLead({ type: 'quick_order', name: 'Айгуль', phone: '+77011234567', items: [] }), e => !!e.fields.items);
  const lead = validateLead({ type: 'quick_order', name: 'Айгуль', phone: '+77011234567', items: [{ article: 'p1', name: 'Мышь', quantity: 2 }, { article: 'p2', name: 'Клавиатура', quantity: '0' }] });
  assert.equal(lead.items[1].quantity, 1);
  assert.match(leadMessage(lead, { priced: [{ name: 'Мышь', quantity: 2, unit: 'шт.', price: 5000 }, { name: 'Клавиатура', quantity: 1, unit: 'шт.', price: 7000 }] }), /Итого по сайту: 17\s000 ₸/);
  assert.match(leadMessage(lead), /Цену сверить/);
});

// Сквозная проверка: настоящий server.js, поддельный Telegram, база недоступна.
test('server.js: /api/leads → Telegram, ловушка для ботов, /api/company, /sitemap.xml', { timeout: 90000 }, async () => {
  const sent = [];
  const tg = http.createServer((req, res) => { let b = ''; req.on('data', c => { b += c; }); req.on('end', () => { sent.push(JSON.parse(b)); res.writeHead(200, { 'content-type': 'application/json' }); res.end('{"ok":true}'); }); });
  await new Promise(r => tg.listen(0, '127.0.0.1', r));
  const port = 8400 + Math.floor(Math.random() * 400);
  const srv = spawn(process.execPath, ['server.js'], { cwd: new URL('..', import.meta.url), env: { ...process.env, PORT: String(port), ALSTYLE_ACCESS_TOKEN: 'x', SUPABASE_URL: 'http://127.0.0.1:9', SUPABASE_SERVICE_ROLE_KEY: 'k', SYNC_SECRET: 's', TELEGRAM_BOT_TOKEN: 'T', TELEGRAM_CHAT_ID: '42', TELEGRAM_API_BASE: `http://127.0.0.1:${tg.address().port}`, RETRY_BASE_MS: '5', TENDERS_SYNC_MINUTES: '0', PUBLIC_SITE_URL: 'https://example.kz' }, stdio: 'ignore' });
  const base = `http://127.0.0.1:${port}`;
  try {
    for (let i = 0; i < 60; i++) { try { if ((await fetch(base + '/health')).ok) break; } catch {} await new Promise(r => setTimeout(r, 250)); }
    const post = (body) => fetch(base + '/api/leads', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const ok = await post({ type: 'install', name: 'Ерлан', phone: '87011234567', service: 'fire' });
    assert.equal(ok.status, 200);
    assert.equal(sent.length, 1); assert.equal(sent[0].chat_id, '42'); assert.match(sent[0].text, /Пожарная сигнализация/);
    const bad = await post({ type: 'install', name: '', phone: '' });
    assert.equal(bad.status, 400); assert.ok((await bad.json()).fields.phone);
    const bot = await post({ type: 'install', name: 'Bot', phone: '87011234567', service: 'cctv', website: 'http://spam' });
    assert.equal(bot.status, 200); assert.equal(sent.length, 1, 'ловушка: в Telegram ничего не ушло');
    for (let i = 0; i < 20; i++) await fetch(base + '/api/company'); // покупатель листает сайт — заявки это не блокирует
    const company = await (await fetch(base + '/api/company')).json();
    assert.ok(company.name && /^\d{12}$/.test(company.bin)); assert.equal(company.iban, undefined);
    const sm = await fetch(base + '/sitemap.xml');
    assert.equal(sm.status, 200); assert.match(sm.headers.get('content-type'), /xml/);
    const xml = await sm.text();
    assert.match(xml, /<loc>https:\/\/example\.kz\/services<\/loc>/); assert.match(xml, /<loc>https:\/\/example\.kz\/<\/loc>/);
    for (let i = 0; i < 2; i++) assert.equal((await post({ type: 'callback', name: 'Ерлан', phone: '87011234567' })).status, 200);
    for (let i = 0; i < 0; i++) await post({ type: 'callback', name: 'Ерлан', phone: '87011234567' });
    assert.equal((await post({ type: 'callback', name: 'Ерлан', phone: '87011234567' })).status, 429, 'не больше 5 заявок за 10 минут');
  } finally { srv.kill(); await new Promise(r => tg.close(r)); }
});
