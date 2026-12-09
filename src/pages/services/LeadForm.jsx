import { useState } from 'react';
import { sendLead } from '../../api/leads';
import { PHONES } from '../../config/contacts';

const SERVICES = [['cctv', 'Видеонаблюдение'], ['fire', 'Пожарная сигнализация / СОУЭ'], ['acs', 'СКУД и домофоны'], ['network', 'Сети и серверные'], ['other', 'Другое']];

// Форма заявки на монтаж. Поле website скрыто от людей: его заполняют только боты.
export default function LeadForm({ defaultService = '' }) {
  const [f, setF] = useState({ name: '', phone: '', company: '', bin: '', city: 'Алматы', service: defaultService, message: '', website: '' });
  const [state, setState] = useState({ busy: false, done: false, error: '', fields: {} });
  const set = k => e => setF(v => ({ ...v, [k]: e.target.value }));
  const submit = async e => {
    e.preventDefault();
    setState(s => ({ ...s, busy: true, error: '', fields: {} }));
    const r = await sendLead({ type: 'install', ...f });
    setState({ busy: false, done: !!r.ok, error: r.error || '', fields: r.fields || {} });
  };
  if (state.done) return <div className="lead-done" role="status"><h3>Заявка отправлена</h3><p>Инженер перезвонит вам в рабочее время, уточнит задачу и договорится о выезде на объект.</p></div>;
  const err = k => state.fields[k] && <span className="lead-err">{state.fields[k]}</span>;
  return <form className="lead-form" onSubmit={submit} noValidate>
    <label>Что нужно<select value={f.service} onChange={set('service')} required><option value="">Выберите…</option>{SERVICES.map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>{err('service')}</label>
    <div className="lead-row"><label>Имя<input value={f.name} onChange={set('name')} autoComplete="name" required maxLength={100} />{err('name')}</label>
      <label>Телефон<input type="tel" value={f.phone} onChange={set('phone')} autoComplete="tel" placeholder="+7 7__ ___ __ __" required />{err('phone')}</label></div>
    <div className="lead-row"><label>Компания <small>(необязательно)</small><input value={f.company} onChange={set('company')} maxLength={150} /></label>
      <label>БИН/ИИН <small>(необязательно)</small><input value={f.bin} onChange={set('bin')} inputMode="numeric" maxLength={12} />{err('bin')}</label></div>
    <label>Город или адрес объекта<input value={f.city} onChange={set('city')} maxLength={80} /></label>
    <label>Коротко об объекте <small>(площадь, сколько камер или точек, сроки)</small><textarea rows={3} value={f.message} onChange={set('message')} maxLength={1500} /></label>
    <input className="lead-hp" tabIndex={-1} autoComplete="off" aria-hidden="true" value={f.website} onChange={set('website')} name="website" />
    {state.error && <p className="lead-error" role="alert">{state.error} {PHONES[0] && <a href={PHONES[0].href}>{PHONES[0].label}</a>}</p>}
    <button className="btn btn-primary btn-lg" disabled={state.busy}>{state.busy ? 'Отправляем…' : 'Вызвать инженера на объект'}</button>
    <p className="lead-note">Нажимая кнопку, вы соглашаетесь на обработку персональных данных.</p>
  </form>;
}
