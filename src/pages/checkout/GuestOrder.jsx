import { useState } from 'react';
import { Link } from 'react-router-dom';
import { sendLead } from '../../api/leads';
import { PHONES, whatsappUrl } from '../../config/contacts';
import { formatPhone } from '../../utils/customerValidation';

// Заказ без регистрации: корзина уходит менеджеру заявкой, он перезванивает и выставляет счёт.
export default function GuestOrder({ cart, total, onLogin, onDone }) {
  const [f, setF] = useState({ name: '', phone: '', company: '', bin: '', message: '', website: '' });
  const [st, setSt] = useState({ busy: false, error: '', fields: {} });
  const set = k => e => setF(v => ({ ...v, [k]: k === 'phone' ? formatPhone(e.target.value) : e.target.value }));
  const submit = async e => {
    e.preventDefault();
    setSt(s => ({ ...s, busy: true, error: '', fields: {} }));
    const items = cart.map(i => ({ article: String(i.article || i.id || ''), name: i.title || i.name || '', quantity: i.quantity || 1 }));
    const r = await sendLead({ type: 'quick_order', ...f, items });
    setSt({ busy: false, error: r.error || '', fields: r.fields || {} });
    if (r.ok) onDone?.();
  };
  const wa = whatsappUrl('Здравствуйте! Хочу оформить заказ на сайте');
  const err = k => st.fields[k] && <p className="field-error" role="alert">{st.fields[k]}</p>;
  return <div className="guest-order">
    <div className="guest-option">
      <h2>Быстрый заказ без регистрации</h2>
      <p>Оставьте имя и телефон: менеджер перезвонит, подтвердит наличие и пришлёт счёт. Сумма по сайту: <strong>{Math.round(total).toLocaleString('ru-RU')} ₸</strong>.</p>
      <form onSubmit={submit} noValidate className="checkout-form">
        <div className="form-group"><label htmlFor="g-name">Имя *</label><input id="g-name" value={f.name} onChange={set('name')} autoComplete="name" maxLength={100} />{err('name')}</div>
        <div className="form-group"><label htmlFor="g-phone">Телефон *</label><input id="g-phone" type="tel" inputMode="tel" value={f.phone} onChange={set('phone')} autoComplete="tel" placeholder="+7 (701) 123-45-67" />{err('phone')}</div>
        <details className="form-company"><summary>Покупаю на компанию или ИП</summary>
          <div className="form-group"><label htmlFor="g-company">Название компании</label><input id="g-company" value={f.company} onChange={set('company')} maxLength={150} autoComplete="organization" /></div>
          <div className="form-group"><label htmlFor="g-bin">БИН/ИИН</label><input id="g-bin" value={f.bin} onChange={set('bin')} inputMode="numeric" maxLength={12} />{err('bin')}</div>
        </details>
        <div className="form-group"><label htmlFor="g-msg">Комментарий</label><textarea id="g-msg" rows="2" value={f.message} onChange={set('message')} maxLength={1500} placeholder="Адрес доставки, удобное время звонка" /></div>
        <input className="lead-hp" tabIndex={-1} autoComplete="off" aria-hidden="true" name="website" value={f.website} onChange={set('website')} />
        {(st.error || st.fields.items) && <div className="checkout-alert" role="alert">{st.fields.items || st.error} {PHONES[0] && <a href={PHONES[0].href}>{PHONES[0].label}</a>}</div>}
        <button className="btn btn-primary btn-lg btn-block" disabled={st.busy}>{st.busy ? 'Отправляем…' : 'Отправить заявку на заказ'}</button>
        <p className="form-hint">Нажимая кнопку, вы соглашаетесь на обработку персональных данных.</p>
      </form>
    </div>
    <div className="guest-option guest-login">
      <h2>Есть аккаунт?</h2>
      <p>Войдите, чтобы сразу получить счёт на оплату и видеть историю заказов.</p>
      <button type="button" className="btn btn-secondary btn-lg" onClick={onLogin}>Войти или зарегистрироваться</button>
      {wa && <p>Или напишите нам в <a href={wa} target="_blank" rel="noreferrer">WhatsApp</a>.</p>}
      <Link to="/cart" className="auth-gate-back">← Вернуться в корзину</Link>
    </div>
  </div>;
}
