// Заявки с сайта без регистрации: монтаж «под ключ», быстрый заказ, обратный звонок.
// Заявка не создаёт заказ в базе: она уходит менеджеру в Telegram, менеджер перезванивает.

export class LeadError extends Error {
  constructor(message, fields = {}) { super(message); this.fields = fields; this.status = 400; }
}

export const LEAD_TYPES = { install: 'Монтаж под ключ', quick_order: 'Быстрый заказ без регистрации', callback: 'Обратный звонок' };
export const SERVICES = { cctv: 'Видеонаблюдение', fire: 'Пожарная сигнализация / СОУЭ', acs: 'СКУД и домофоны', network: 'Сети и серверные', other: 'Другое' };

const clean = (v, max) => String(v ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// +7 7XX XXX XX XX (Казахстан) → +77XXXXXXXXX; иначе null
export function normalizeKzPhone(v) {
  const d = String(v ?? '').replace(/\D/g, '');
  const n = d.length === 11 && (d[0] === '7' || d[0] === '8') ? '7' + d.slice(1) : d.length === 10 ? '7' + d : null;
  return n && /^77\d{9}$/.test(n) ? '+' + n : null;
}

export function validateLead(body = {}) {
  const type = Object.hasOwn(LEAD_TYPES, body.type) ? body.type : null;
  const fields = {};
  if (!type) throw new LeadError('Неизвестный тип заявки');
  const name = clean(body.name, 100);
  const phone = normalizeKzPhone(body.phone);
  if (name.length < 2) fields.name = 'Как к вам обращаться?';
  if (!phone) fields.phone = 'Укажите казахстанский номер, например +7 701 123 45 67';
  const company = clean(body.company, 150);
  const bin = clean(body.bin, 12).replace(/\D/g, '');
  if (bin && bin.length !== 12) fields.bin = 'БИН/ИИН — 12 цифр';
  const service = type === 'install' ? (Object.hasOwn(SERVICES, body.service) ? body.service : null) : null;
  if (type === 'install' && !service) fields.service = 'Выберите, что нужно смонтировать';
  const city = clean(body.city, 80);
  const message = clean(body.message, 1500);
  let items = [];
  if (type === 'quick_order') {
    if (!Array.isArray(body.items) || !body.items.length || body.items.length > 50) fields.items = 'Корзина пуста';
    else items = body.items.map(i => ({ article: clean(i?.article, 40), name: clean(i?.name, 200), quantity: Math.min(Math.max(Number.parseInt(i?.quantity, 10) || 1, 1), 9999) })).filter(i => i.article || i.name);
    if (!items.length) fields.items = 'Корзина пуста';
  }
  if (Object.keys(fields).length) throw new LeadError('Проверьте поля заявки', fields);
  return { type, name, phone, company, bin, service, city, message, items };
}

// priced: [{name, quantity, unit, price}] — цены из нашей базы, если их удалось найти
export function leadMessage(lead, { priced = null, page = '' } = {}) {
  const lines = [`📩 <b>Заявка с сайта: ${esc(LEAD_TYPES[lead.type])}</b>`, '', `👤 ${esc(lead.name)}`, `📱 ${esc(lead.phone)}`];
  if (lead.company || lead.bin) lines.push(`🏢 ${esc(lead.company || '—')}${lead.bin ? ` · БИН/ИИН ${esc(lead.bin)}` : ''}`);
  if (lead.service) lines.push(`🔧 ${esc(SERVICES[lead.service])}`);
  if (lead.city) lines.push(`📍 ${esc(lead.city)}`);
  if (lead.message) lines.push(`💬 ${esc(lead.message)}`);
  if (lead.items.length) {
    lines.push('', '📦 <b>Товары:</b>');
    const rows = priced || lead.items.map(i => ({ name: i.name || i.article, quantity: i.quantity, unit: 'шт.', price: null }));
    let total = 0, known = true;
    for (const r of rows) {
      lines.push(`• ${esc(r.name)} × ${r.quantity} ${esc(r.unit || 'шт.')}${r.price != null ? ` — ${Math.round(r.price * r.quantity).toLocaleString('ru-RU')} ₸` : ''}`);
      if (r.price == null) known = false; else total += r.price * r.quantity;
    }
    lines.push(known ? `\n💰 <b>Итого по сайту: ${Math.round(total).toLocaleString('ru-RU')} ₸</b> (наличие и цену подтвердить)` : '\n💰 Цену сверить по каталогу');
  }
  if (page) lines.push('', `🔗 ${esc(page)}`);
  lines.push('', 'Перезвоните клиенту.');
  return lines.join('\n');
}
