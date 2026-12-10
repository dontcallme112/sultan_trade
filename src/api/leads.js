import { BACKEND_URL } from './client';
import { track } from '../analytics/track';

// Заявка без регистрации → менеджеру в Telegram. Возвращает {ok} или {error, fields}.
export async function sendLead(data) {
  try {
    const res = await fetch(`${BACKEND_URL}/api/leads`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
    const json = await res.json().catch(() => ({}));
    if (res.ok) { track('lead_sent', { type: data.type }); return { ok: true }; }
    return { error: json.error || 'Не удалось отправить заявку. Позвоните нам, пожалуйста.', fields: json.fields || {} };
  } catch {
    return { error: 'Нет связи с сервером. Проверьте интернет или позвоните нам.', fields: {} };
  }
}
