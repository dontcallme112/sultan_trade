import { useEffect } from 'react';

export const SITE_URL = 'https://stockeratrade.com';
const DEFAULT_DESCRIPTION = 'Stockera — электроника и оборудование со склада в Алматы: компьютеры, сети, видеонаблюдение, ИБП. Счёт на оплату для компаний, монтаж под ключ.';

function setMeta(attr, key, value) {
  let el = document.head.querySelector(`meta[${attr}="${key}"]`);
  if (!value) { el?.remove(); return; }
  if (!el) { el = document.createElement('meta'); el.setAttribute(attr, key); document.head.appendChild(el); }
  el.setAttribute('content', value);
}
function setLink(rel, href) {
  let el = document.head.querySelector(`link[rel="${rel}"]`);
  if (!href) { el?.remove(); return; }
  if (!el) { el = document.createElement('link'); el.setAttribute('rel', rel); document.head.appendChild(el); }
  el.setAttribute('href', href);
}

// Заголовок, описание, canonical и разметка schema.org для текущей страницы.
// Google выполняет JavaScript и читает эти теги; для служебных страниц ставим noindex.
export default function useSeo({ title, description, path, noindex = false, jsonLd = null, image = null } = {}) {
  const ld = jsonLd ? JSON.stringify(jsonLd) : '';
  useEffect(() => {
    const full = title ? `${title} — Stockera` : 'Stockera — электроника и оборудование в Алматы';
    document.title = full;
    const desc = (description || DEFAULT_DESCRIPTION).replace(/\s+/g, ' ').trim().slice(0, 300);
    setMeta('name', 'description', desc);
    setMeta('property', 'og:title', full);
    setMeta('property', 'og:description', desc);
    setMeta('property', 'og:image', image || null);
    setMeta('name', 'robots', noindex ? 'noindex, nofollow' : null);
    const url = path != null ? SITE_URL + path : null;
    setLink('canonical', url);
    setMeta('property', 'og:url', url);
    let script = document.getElementById('seo-jsonld');
    if (ld) {
      if (!script) { script = document.createElement('script'); script.type = 'application/ld+json'; script.id = 'seo-jsonld'; document.head.appendChild(script); }
      script.textContent = ld;
    } else script?.remove();
  }, [title, description, path, noindex, ld, image]);
}
