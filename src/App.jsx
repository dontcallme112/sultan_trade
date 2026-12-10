import React, { lazy, Suspense } from 'react';
import { TenderAccessProvider, TenderStaffOnly } from './context/TenderAccessContext.jsx';
const Tenders = lazy(() => import('./pages/tenders/Tenders.jsx'));
const staffTenders = <TenderStaffOnly><Suspense fallback={<p>Загрузка…</p>}><Tenders /></Suspense></TenderStaffOnly>;
import { BrowserRouter as Router, Routes, Route, useLocation, useNavigationType } from 'react-router-dom';
import { useEffect } from 'react';
import { Analytics } from '@vercel/analytics/react';
import { initYandexMetrika, ymPageView } from './analytics/track';
import InfoPage from './pages/info/InfoPage.jsx';
import Services from './pages/services/Services.jsx';
import { CartProvider } from './context/CartContext.jsx';
import Header from './components/layout/Header/Header.jsx';
import Footer from './components/layout/Footer/Footer.jsx';
import TabBar from './components/layout/TabBar/TabBar.jsx';
import Toast from './components/common/Toast/Toast.jsx';
import Home from './pages/home/Home.jsx';
import Catalog from './pages/catalog/Catalog.jsx';
import Product from './pages/product/Product.jsx';
import Cart from './pages/cart/Cart.jsx';
import Checkout from './pages/checkout/Checkout.jsx';
import Invoice from './pages/invoice/Invoice.jsx';
import NotFound from './pages/NotFound/NotFound.jsx';
import OrderConfirmation from './pages/OrderConfirmation/OrderConfirmation';
import NewProducts from './pages/NewProducts/NewProducts';
import Profile from './pages/Profile/Profile.jsx';
import AuthCallback from './pages/AuthCallback/AuthCallback.jsx';
import ProductGrid from './components/features/ProductGrid/ProductGrid.jsx';
import ChatWidget from './components/features/ChatWidget/ChatWidget';
import './styles/globals.css';
import './styles/variables.css';
import './styles/animations.css';

// Переходы внутри сайта: прокрутка наверх и просмотр страницы в Яндекс Метрике
function RouteEffects() {
  const { pathname } = useLocation();
  const navType = useNavigationType();
  useEffect(() => { initYandexMetrika(); }, []);
  // «Назад» в браузере оставляет прокрутку как была; переход по ссылке открывает страницу сверху
  useEffect(() => { if (navType !== 'POP' && !window.location.hash) window.scrollTo(0, 0); ymPageView(window.location.href); }, [pathname, navType]);
  return null;
}

function App() {
  return (
    <CartProvider>
      <Router>
        <TenderAccessProvider>
        <div className="App">
          <RouteEffects />
          <Header />
          <main style={{ paddingBottom: 'calc(60px + env(safe-area-inset-bottom))' }}>
            <Routes>
              <Route path="/" element={<Home />} />
              <Route path="/tenders" element={staffTenders} />
              <Route path="/tenders/:id" element={staffTenders} />
              <Route path="/catalog" element={<Catalog />} />
              <Route path="/products" element={<ProductGrid />} />
              <Route path="/product/:id" element={<Product />} />
              <Route path="/cart" element={<Cart />} />
              <Route path="/checkout" element={<Checkout />} />
              <Route path="/invoice/:orderId" element={<Invoice />} />
              <Route path="/order-confirmation/:orderId" element={<OrderConfirmation />} />
              <Route path="/new" element={<NewProducts />} />
              <Route path="/profile" element={<Profile />} />
              <Route path="/auth/callback" element={<AuthCallback />} />
              <Route path="/auth/telegram" element={<AuthCallback />} />
              <Route path="/services" element={<Services />} />
              {['delivery', 'payment', 'returns', 'faq', 'privacy', 'terms'].map(p => <Route key={p} path={'/' + p} element={<InfoPage page={p} />} />)}
              <Route path="*" element={<NotFound />} />
            </Routes>
          </main>
          <Footer />
          <TabBar />
          <ChatWidget />
          <Analytics />
        </div>
      </TenderAccessProvider>
      </Router>
    </CartProvider>
  );
}

export default App;