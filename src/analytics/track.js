// События воронки: заявка, заказ, WhatsApp, звонок. Уходят в Яндекс Метрику (если задан VITE_YM_ID)
// и в Vercel Web Analytics (пользовательские события доступны на платном тарифе Vercel; на бесплатном просто игнорируются).
import { track as vercelTrack } from '@vercel/analytics';

const YM_ID = Number(import.meta.env.VITE_YM_ID) || 0;

export function track(name, props = {}) {
  try { if (YM_ID && typeof window.ym === 'function') window.ym(YM_ID, 'reachGoal', name, props); } catch { /* метрика не загрузилась */ }
  try { vercelTrack(name, props); } catch { /* аналитика выключена */ }
}

// Яндекс Метрика: подключается только при заданном VITE_YM_ID. Отслеживает и переходы внутри сайта.
export function initYandexMetrika() {
  if (!YM_ID || typeof window === 'undefined' || window.ym) return;
  window.ym = function ym() { (window.ym.a = window.ym.a || []).push(arguments); };
  window.ym.l = Date.now();
  const s = document.createElement('script'); s.async = true; s.src = 'https://mc.yandex.ru/metrika/tag.js';
  document.head.appendChild(s);
  window.ym(YM_ID, 'init', { clickmap: true, trackLinks: true, accurateTrackBounce: true, webvisor: false, defer: true });
}
export function ymPageView(url) {
  try { if (YM_ID && typeof window.ym === 'function') window.ym(YM_ID, 'hit', url); } catch { /* нет метрики */ }
}
