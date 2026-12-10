import { SITE_URL } from './useSeo';

// Разметка товара для поисковиков: только то, что знаем точно (название, фото, цена, наличие).
export function productJsonLd(p, price) {
  if (!p) return null;
  const images = (p.images?.length ? p.images : [p.image || p.image_url]).filter(Boolean).slice(0, 5);
  const data = {
    '@context': 'https://schema.org', '@type': 'Product',
    name: p.name || p.full_name, sku: String(p.article),
    url: `${SITE_URL}/product/${encodeURIComponent(p.article)}`,
  };
  if (images.length) data.image = images;
  if (p.brand) data.brand = { '@type': 'Brand', name: p.brand };
  if (p.full_name && p.full_name !== p.name) data.description = String(p.full_name).slice(0, 500);
  if (Number.isFinite(price) && price > 1) {
    const qty = typeof p.quantity === 'number' ? p.quantity : String(p.quantity || '').startsWith('>') ? 100 : parseInt(p.quantity, 10) || 0;
    data.offers = { '@type': 'Offer', price: Math.round(price), priceCurrency: 'KZT', availability: qty > 0 ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock', url: data.url };
  }
  return data;
}

export const organizationJsonLd = (company) => ({
  '@context': 'https://schema.org', '@type': 'Organization', name: 'Stockera', url: SITE_URL,
  ...(company?.name ? { legalName: company.name } : {}),
  contactPoint: [{ '@type': 'ContactPoint', telephone: '+7 708 212 47 17', contactType: 'sales', areaServed: 'KZ', availableLanguage: ['ru', 'kk'] }],
});
