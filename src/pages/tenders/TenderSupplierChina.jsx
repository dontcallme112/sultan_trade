import { useEffect, useState } from 'react';
import { lotQuantity } from './lotQuantity';

const LANGS = [['zh', '中文'], ['en', 'English'], ['ru', 'Русский']];
const STATUS = { sent: ['Отправлен запрос', 'Сұрау жіберілді'], replied: ['Ответил', 'Жауап берді'], rejected: ['Отказ', 'Бас тартты'], chosen: ['Выбран', 'Таңдалды'] };
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Qyzylorda' }).format(new Date());
const empty = () => ({ supplier: '', contact: '', channel: 'WeChat', status: 'sent', date: today(), model: '', currency: 'USD', unitPrice: '', moq: '', leadDays: '', incoterm: 'FOB', note: '' });

// Агент связи с поставщиком: письмо-запрос КП по шаблону (без ИИ) и журнал ответов. Отправляете сами в WeChat / почту / Alibaba.
export default function TenderSupplierChina({ request, tender, lang, onChanged, onOfferAdded }) {
  const t = (ru, kk) => (lang ? kk : ru);
  const endpoint = `/${encodeURIComponent(tender.id)}/workspace`;
  const [form, setForm] = useState({ product: tender.title || '', model: '', quantity: lotQuantity(tender) ?? '', specs: '' });
  const [texts, setTexts] = useState(null), [tab, setTab] = useState('zh'), [copied, setCopied] = useState('');
  const [quotes, setQuotes] = useState([]), [rates, setRates] = useState({}), [busy, setBusy] = useState(false), [error, setError] = useState(''), [notice, setNotice] = useState('');
  useEffect(() => {
    let live = true;
    request(endpoint).then(r => { if (live) setQuotes(r.supplierQuotes || []); }).catch(e => { if (live) setError(e.response?.data?.error || e.message); });
    return () => { live = false; };
  }, [request, endpoint]);
  const fromSpec = async () => {
    setBusy(true); setError('');
    try {
      const d = await request(`/${encodeURIComponent(tender.id)}/documents`);
      const rows = (d.document?.requirements || []).filter(r => r.type === 'parameter' || r.type === 'certificate' || r.type === 'warranty').slice(0, 12).map(r => r.text);
      if (!rows.length) setError(t('В сохранённом ТЗ нет параметров. Загрузите ТЗ во вкладке «Техзадание» или впишите параметры вручную.', 'Сақталған ТЗ-да параметр жоқ. 2-қадамда ТЗ жүктеңіз немесе қолмен жазыңыз.'));
      else setForm(f => ({ ...f, specs: rows.join('\n') }));
    } catch (e) { setError(e.response?.data?.error || e.message); } finally { setBusy(false); }
  };
  const generate = async () => {
    setBusy(true); setError(''); setCopied('');
    try { const r = await request('/supplier-inquiry', { method: 'POST', data: { ...form, specs: form.specs.split('\n') } }); setTexts(r); }
    catch (e) { setError(e.response?.data?.error || e.message); } finally { setBusy(false); }
  };
  const copy = async () => {
    try { await navigator.clipboard.writeText(texts.texts[tab]); setCopied(tab); } catch { setError(t('Не удалось скопировать — выделите текст и нажмите Ctrl+C', 'Көшірілмеді — мәтінді белгілеп Ctrl+C басыңыз')); }
  };
  const change = (i, patch) => setQuotes(q => q.map((row, j) => (i === j ? { ...row, ...patch } : row)));
  const save = async (list = quotes) => {
    setBusy(true); setError(''); setNotice('');
    try { const r = await request(endpoint, { method: 'PUT', data: { supplierQuotes: list } }); setQuotes(r.supplierQuotes || []); setNotice(t('Журнал сохранён', 'Журнал сақталды')); onChanged?.(); }
    catch (e) { setError(e.response?.data?.error || e.message); } finally { setBusy(false); }
  };
  // Ответ поставщика → предложение в финансах (нужен курс к тенге, если валюта не KZT)
  const toFinance = async i => {
    const q = quotes[i], rate = q.currency === 'KZT' ? 1 : Number(rates[i]);
    if (!(q.unitPrice > 0) || !(rate > 0)) { setError(t('Нужны цена за единицу и курс к тенге', 'Бірлік бағасы мен теңгеге бағам керек')); return; }
    setBusy(true); setError(''); setNotice('');
    try {
      const ws = await request(endpoint);
      const offer = { supplier: q.supplier, model: q.model || form.model || tender.title?.slice(0, 200) || '—', currency: q.currency, unitPrice: q.unitPrice, quantity: lotQuantity(tender) ?? (q.moq || 1), fxRate: rate, fxDate: today(), observedAt: q.date || today(), url: '', notes: [q.incoterm && `Условия: ${q.incoterm}`, q.leadDays != null && `Срок: ${q.leadDays} дн.`, q.moq != null && `MOQ: ${q.moq}`, q.note].filter(Boolean).join('; ') };
      await request(endpoint, { method: 'PUT', data: { offers: [...(ws.offers || []), offer] } });
      setNotice(t('Добавлено в «Предложения поставщиков» на шагах 3 и 4. Доставку и таможню добавьте в расчёте.', '3 және 4-қадамдағы «Жеткізушілердің ұсыныстарына» қосылды. Жеткізу мен кеденді есепке қосыңыз.'));
      onOfferAdded?.(); onChanged?.();
    } catch (e) { setError(e.response?.data?.error || e.message); } finally { setBusy(false); }
  };
  const field = (label, value, onChange, props = {}) => <label>{label}<input value={value ?? ''} onChange={e => onChange(e.target.value)} {...props} /></label>;
  return <section className="tender-china">
    <h3>{t('1. Письмо поставщику', '1. Жеткізушіге хат')}</h3>
    <div className="tender-form-grid">
      {field(t('Товар', 'Тауар'), form.product, v => setForm(f => ({ ...f, product: v })), { maxLength: 300 })}
      {field(t('Модель (лучше латиницей)', 'Модель (латынша жақсы)'), form.model, v => setForm(f => ({ ...f, model: v })), { maxLength: 200 })}
      {field(t('Количество', 'Саны'), form.quantity, v => setForm(f => ({ ...f, quantity: v })), { maxLength: 40 })}
    </div>
    <label>{t('Параметры (каждый с новой строки, цифрами)', 'Параметрлер (әрқайсысы жаңа жолдан, сандармен)')}<textarea rows={5} value={form.specs} maxLength={5000} onChange={e => setForm(f => ({ ...f, specs: e.target.value }))} /></label>
    <div className="tender-actions"><button disabled={busy} onClick={fromSpec}>{t('Взять параметры из ТЗ', 'Параметрлерді ТЗ-дан алу')}</button><button disabled={busy || !form.product.trim()} onClick={generate}>{t('Составить письмо', 'Хат құрастыру')}</button></div>
    {texts && <div className="tender-letter">
      <div className="tender-actions" role="tablist">{LANGS.map(([k, label]) => <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'active' : ''} onClick={() => setTab(k)}>{label}</button>)}</div>
      <textarea readOnly rows={16} value={texts.texts[tab]} />
      <div className="tender-actions"><button onClick={copy}>{copied === tab ? t('Скопировано ✓', 'Көшірілді ✓') : t('Скопировать', 'Көшіру')}</button></div>
      <p className="tender-muted">{texts.note} {t('Отправьте в WeChat, на почту или в чат Alibaba / 1688, затем добавьте поставщика в журнал ниже.', 'WeChat, пошта немесе Alibaba / 1688 чатына жіберіп, жеткізушіні төмендегі журналға қосыңыз.')}</p>
    </div>}

    <h3>{t('2. Журнал ответов поставщиков', '2. Жеткізуші жауаптарының журналы')}</h3>
    {!quotes.length && <p className="tender-muted">{t('Пока пусто. Добавьте поставщика, которому отправили запрос.', 'Әзірге бос. Сұрау жіберген жеткізушіні қосыңыз.')}</p>}
    {quotes.map((q, i) => <fieldset key={i} className="tender-offer"><legend>{q.supplier || t('Новый поставщик', 'Жаңа жеткізуші')} · {STATUS[q.status][lang ? 1 : 0]}</legend>
      <div className="tender-form-grid">
        {field(t('Поставщик', 'Жеткізуші'), q.supplier, v => change(i, { supplier: v }), { maxLength: 200 })}
        {field(t('Контакт (WeChat, почта, ссылка)', 'Байланыс (WeChat, пошта, сілтеме)'), q.contact, v => change(i, { contact: v }), { maxLength: 200 })}
        <label>{t('Статус', 'Күйі')}<select value={q.status} onChange={e => change(i, { status: e.target.value })}>{Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v[lang ? 1 : 0]}</option>)}</select></label>
        {field(t('Дата', 'Күні'), q.date, v => change(i, { date: v }), { type: 'date' })}
        {field(t('Модель в ответе', 'Жауаптағы модель'), q.model, v => change(i, { model: v }), { maxLength: 200 })}
        {field(t('Цена за единицу', 'Бірлік бағасы'), q.unitPrice, v => change(i, { unitPrice: v }), { type: 'number', min: 0, step: 'any' })}
        <label>{t('Валюта', 'Валюта')}<select value={q.currency} onChange={e => change(i, { currency: e.target.value })}>{['USD', 'CNY', 'KZT', 'EUR'].map(c => <option key={c}>{c}</option>)}</select></label>
        <label>{t('Условия', 'Шарттар')}<select value={q.incoterm || ''} onChange={e => change(i, { incoterm: e.target.value })}>{['', 'EXW', 'FOB', 'CIF', 'DAP', 'DDP'].map(c => <option key={c} value={c}>{c || '—'}</option>)}</select></label>
        {field('MOQ', q.moq, v => change(i, { moq: v }), { type: 'number', min: 0 })}
        {field(t('Срок, дней', 'Мерзім, күн'), q.leadDays, v => change(i, { leadDays: v }), { type: 'number', min: 0 })}
        {field(t('Заметка', 'Ескертпе'), q.note, v => change(i, { note: v }), { maxLength: 1000 })}
      </div>
      <div className="tender-actions">
        {q.currency !== 'KZT' && <label className="tender-inline">{t('Курс к тенге', 'Теңгеге бағам')}<input type="number" min="0" step="any" value={rates[i] ?? ''} onChange={e => setRates(r => ({ ...r, [i]: e.target.value }))} /></label>}
        <button disabled={busy || !(Number(q.unitPrice) > 0)} onClick={() => toFinance(i)}>{t('Перенести в финансы', 'Қаржыға көшіру')}</button>
        <button disabled={busy} onClick={() => save(quotes.filter((_, j) => j !== i))}>{t('Удалить', 'Жою')}</button>
      </div>
    </fieldset>)}
    <div className="tender-actions"><button disabled={busy || quotes.length >= 30} onClick={() => setQuotes(q => [...q, empty()])}>{t('+ Поставщик', '+ Жеткізуші')}</button><button disabled={busy} onClick={() => save()}>{t('Сохранить журнал', 'Журналды сақтау')}</button></div>
    {error && <p className="tender-error" role="alert">{error}</p>}{notice && <p className="tender-banner" role="status">{notice}</p>}
  </section>;
}
