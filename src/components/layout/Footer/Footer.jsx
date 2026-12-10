import React, { useEffect, useState } from 'react';
import { BACKEND_URL } from '../../../api/client';
import { PHONES, EMAIL, HOURS, whatsappUrl } from '../../../config/contacts';
import { track } from '../../../analytics/track';
import { Link } from 'react-router-dom';
import './Footer.css';

const Footer = () => {
  // Продавец (название и БИН/ИИН) — из настроек сервера, те же, что в счёте на оплату
  const [seller, setSeller] = useState(null);
  useEffect(() => {
    let live = true;
    fetch(`${BACKEND_URL}/api/company`).then(r => (r.ok ? r.json() : null)).then(d => { if (live && d?.name) setSeller(d); }).catch(() => {});
    return () => { live = false; };
  }, []);
  const wa = whatsappUrl('Здравствуйте! Вопрос по заказу');
  return (
    <footer className="footer">
      <div className="container">
        <div className="footer-top">

          {/* Brand */}
          <div className="footer-brand">
            <Link to="/" className="footer-logo">
              <svg width="32" height="32" viewBox="0 0 40 40" fill="none" xmlns="http://www.w3.org/2000/svg">
                <rect width="40" height="40" rx="10" fill="#1a1a1a"/>
                <path d="M26 13H17a3 3 0 0 0-3 3v3a3 3 0 0 0 3 3h6a3 3 0 0 1 3 3v3a3 3 0 0 1-3 3H14"
                      stroke="#DAA520" strokeWidth="2.5" strokeLinecap="round"/>
              </svg>
              <span className="footer-logo-text"><span>S</span>tockera</span>
            </Link>
            <p className="footer-description">
              Электроника и оборудование со склада в Алматы. Счёт на оплату для компаний, монтаж под ключ.
            </p>
            {seller && <p className="footer-seller">Продавец: {seller.name} · БИН/ИИН {seller.bin}</p>}
          </div>

          {/* Links */}
          <div className="footer-links">
            <div className="footer-column">
              <h4 className="footer-heading">Покупателям</h4>
              <ul className="footer-list">
                <li><Link to="/catalog">Каталог</Link></li>
                <li><Link to="/new">Новинки</Link></li>
                <li><Link to="/products">Все товары</Link></li>
              </ul>
            </div>

            <div className="footer-column">
              <h4 className="footer-heading">Помощь</h4>
              <ul className="footer-list">
                <li><Link to="/delivery">Доставка</Link></li>
                <li><Link to="/payment">Оплата</Link></li>
                <li><Link to="/returns">Возврат</Link></li>
                <li><Link to="/faq">FAQ</Link></li>
              </ul>
            </div>

            <div className="footer-column">
              <h4 className="footer-heading">Контакты</h4>
              <ul className="footer-list">
                {PHONES.map(p => <li key={p.href}><a href={p.href} onClick={() => track('call_click', { from: 'footer' })}>{p.label}</a></li>)}
                {wa && <li><a href={wa} target="_blank" rel="noreferrer" onClick={() => track('whatsapp_click', { from: 'footer' })}>WhatsApp</a></li>}
                <li><a href={`mailto:${EMAIL}`}>{EMAIL}</a></li>
                <li>Алматы, Казахстан</li>
                <li>{HOURS}</li>
              </ul>
            </div>

            <div className="footer-column">
              <h4 className="footer-heading">Монтаж под ключ</h4>
              <ul className="footer-list">
                <li><Link to="/services">Видеонаблюдение</Link></li>
                <li><Link to="/services">Пожарная сигнализация</Link></li>
                <li><Link to="/services">СКУД и домофоны</Link></li>
                <li><Link to="/services">Сети и серверные</Link></li>
              </ul>
            </div>
          </div>
        </div>

        <div className="footer-bottom">
          <p className="copyright">© 2026 Stockera. Все права защищены.</p>
          <div className="footer-legal">
            <Link to="/privacy">Политика конфиденциальности</Link>
            <Link to="/terms">Условия использования</Link>
          </div>
        </div>
      </div>
    </footer>
  );
};

export default Footer;