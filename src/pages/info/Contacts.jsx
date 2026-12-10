import { PHONES, EMAIL, HOURS } from '../../config/contacts';

export default function Contacts() {
  return <p>Вопросы: {PHONES.map((p, i) => <span key={p.href}>{i ? ', ' : ''}<a href={p.href}>{p.label}</a></span>)}, <a href={`mailto:${EMAIL}`}>{EMAIL}</a> · {HOURS}. Или напишите в онлайн-чат в углу страницы.</p>;
}
