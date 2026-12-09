// Контакты компании в одном месте. Номер WhatsApp берётся из переменной Vercel VITE_WHATSAPP_PHONE
// (только цифры, например 77082124717). Пока она не задана, кнопки WhatsApp на сайте не показываются.
export const PHONES = [
  { href: 'tel:+77082124717', label: '+7 (708) 212-47-17' },
  { href: 'tel:+77002788208', label: '+7 (700) 278-82-08' },
];
export const EMAIL = 'info@stockeratrade.com';
export const HOURS = 'Ежедневно 9:00 — 21:00';
const WA = String(import.meta.env.VITE_WHATSAPP_PHONE || '').replace(/\D/g, '');
export const whatsappUrl = (text = '') => (WA.length >= 11 ? `https://wa.me/${WA}${text ? `?text=${encodeURIComponent(text)}` : ''}` : null);
