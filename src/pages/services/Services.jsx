import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import useSeo from '../../seo/useSeo';
import LeadForm from './LeadForm';
import { PHONES, whatsappUrl } from '../../config/contacts';
import { track } from '../../analytics/track';
import './Services.css';

const CARDS = [
  { id: 'cctv', title: 'Видеонаблюдение', items: ['IP-камеры, регистраторы, хранение записи', 'Просмотр с телефона', 'Склады, магазины, офисы, школы, ЖК'] },
  { id: 'fire', title: 'Пожарная сигнализация и СОУЭ', items: ['Извещатели, приёмно-контрольные приборы', 'Системы оповещения и управления эвакуацией', 'Обслуживание установленных систем'] },
  { id: 'acs', title: 'СКУД и домофоны', items: ['Турникеты, считыватели, замки', 'Учёт рабочего времени', 'Домофоны и шлагбаумы'] },
  { id: 'network', title: 'Сети и серверные', items: ['Структурированные кабельные сети', 'Wi-Fi, коммутаторы, оптика', 'ИБП и электропитание стоек'] },
];
const STEPS = [['Заявка', 'Оставьте заявку или позвоните'], ['Выезд инженера', 'Осмотр объекта и уточнение задачи'], ['Смета', 'Оборудование со своего склада и работы — одним документом'], ['Монтаж и запуск', 'Монтаж, пусконаладка, обучение персонала'], ['Обслуживание', 'Плановое обслуживание по договору']];

export default function Services() {
  useSeo({ title: 'Монтаж видеонаблюдения, пожарной сигнализации и СКУД под ключ в Алматы', description: 'Монтаж под ключ в Алматы и области: видеонаблюдение, пожарная сигнализация и СОУЭ, СКУД, сети. Оборудование со своего склада, выезд инженера, смета, обслуживание.', path: '/services' });
  const wa = whatsappUrl('Здравствуйте! Нужен монтаж:');
  return <div className="services-page">
    <section className="services-hero"><div className="container">
      <p className="services-kicker">Монтаж под ключ · Алматы и область</p>
      <h1>Видеонаблюдение, пожарная сигнализация, СКУД и сети</h1>
      <p className="services-lead">Подберём оборудование со своего склада, смонтируем и запустим. Работаем с компаниями, госучреждениями и частными объектами.</p>
      <div className="services-cta"><a className="btn btn-primary btn-lg" href="#lead">Вызвать инженера</a>{PHONES[0] && <a className="btn btn-secondary btn-lg" href={PHONES[0].href} onClick={() => track('call_click')}>{PHONES[0].label}</a>}{wa && <a className="btn btn-secondary btn-lg" href={wa} target="_blank" rel="noreferrer" onClick={() => track('whatsapp_click', { from: 'services' })}>WhatsApp</a>}</div>
    </div></section>
    <section className="container services-grid">{CARDS.map(c => <article key={c.id} className="services-card"><h2>{c.title}</h2><ul>{c.items.map(i => <li key={i}>{i}</li>)}</ul><a href="#lead" onClick={() => document.dispatchEvent(new CustomEvent('lead-service', { detail: c.id }))}>Оставить заявку →</a></article>)}</section>
    <section className="container services-steps"><h2>Как мы работаем</h2><ol>{STEPS.map(([t, d], i) => <li key={t}><span>{i + 1}</span><strong>{t}</strong><small>{d}</small></li>)}</ol></section>
    <section className="container services-why"><h2>Почему с нами удобно</h2><ul><li><strong>Оборудование и монтаж от одной компании.</strong> Не нужно искать отдельно поставщика и монтажников.</li><li><strong>Свой склад в Алматы.</strong> Наличие оборудования видно в <Link to="/catalog">каталоге</Link>.</li><li><strong>Документы для бухгалтерии.</strong> Счёт на компанию, договор, акты.</li></ul></section>
    <section className="container services-form" id="lead"><h2>Заявка на монтаж</h2><p>Перезвоним, уточним задачу и договоримся о выезде инженера.</p><LeadFormWithService /></section>
  </div>;
}

// Кнопка в карточке услуги подставляет услугу в форму
function LeadFormWithService() {
  const [svc, setSvc] = useState('');
  useEffect(() => { const h = e => setSvc(e.detail); document.addEventListener('lead-service', h); return () => document.removeEventListener('lead-service', h); }, []);
  return <LeadForm key={svc} defaultService={svc} />;
}
