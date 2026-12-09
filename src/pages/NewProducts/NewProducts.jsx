import ProductGrid from '../../components/features/ProductGrid/ProductGrid';

import useSeo from '../../seo/useSeo';
// Страница «Новинки» использует ту же сетка/карточки/поиск, что и список товаров категории.
export default function NewProducts() {
  useSeo({ title: 'Новинки', path: '/new' });
  return <ProductGrid onlyNew title="Новинки" />;
}