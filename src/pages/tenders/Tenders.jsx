import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import apiClient from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { workflow } from './workflow';
import { STEPS } from './steps';
import TenderPipeline from './TenderPipeline';
import TenderDocuments from './TenderDocuments';
import TenderFinance from './TenderFinance';
import TenderSupplierChina from './TenderSupplierChina';
import TenderLegal from './TenderLegal';
import './Tenders.css';

const DAY = 86400000;
const TZ = 'Asia/Qyzylorda'; // время портала госзакупок, UTC+5
const PAGE = 30;
const DIRECTIONS = [
  ['', 'Все'],
  ['security', 'Безопасность'],
  ['it', 'IT и сети'],
  ['display', 'Экраны и звук'],
  ['electrical', 'Электрика'],
  ['construction', 'Стройка'],
];
const MIN_DAYS = [[0, 'любой'], [1, 'от 1 дня'], [2, 'от 2 дней'], [3, 'от 3 дней'], [5, 'от 5 дней'], [7, 'от недели']];
const SORTS = [['newest', 'Сначала новые'], ['deadline', 'Сначала срочные'], ['amount', 'Сначала дорогие']];

const money = n => n == null ? 'сумма не указана' : new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 }).format(n) + ' ₸';
const plural = (n, one, few, many) => {
  const a = Math.abs(n) % 100, b = a % 10;
  if (a > 10 && a < 20) return many;
  if (b === 1) return one;
  if (b >= 2 && b <= 4) return few;
  return many;
};
const deadlineDate = s => new Intl.DateTimeFormat('ru-RU', { timeZone: TZ, day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(s));
const timeOfDay = s => new Intl.DateTimeFormat('ru-RU', { timeZone: TZ, hour: '2-digit', minute: '2-digit' }).format(new Date(s));
const sameDay = (a, b) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(a) === new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(b);

// Сколько осталось до конца подачи: крупное число и подпись.
function countdown(deadline, now) {
  const t = Date.parse(deadline);
  if (!Number.isFinite(t)) return { big: '—', unit: 'срок неизвестен', tone: 'unknown' };
  const left = t - now;
  if (left <= 0) return { big: '0', unit: 'подача закрыта', tone: 'closed' };
  // До двух суток считаем в часах: «1 день» при 47 часах вводит в заблуждение.
  if (left < 2 * DAY) { const h = Math.max(1, Math.floor(left / 3600000)); return { big: String(h), unit: plural(h, 'час', 'часа', 'часов'), tone: left < DAY ? 'soon' : 'calm' }; }
  const d = Math.floor(left / DAY);
  return { big: String(d), unit: plural(d, 'день', 'дня', 'дней'), tone: 'calm' };
}

// Текущее время, обновляется раз в минуту — чтобы счётчик дней не застывал.
function useNow() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 60000); return () => clearInterval(t); }, []);
  return now;
}

function readMinDays() {
  try { const raw = localStorage.getItem('tenders.minDays'); const v = Number(raw); return raw !== null && MIN_DAYS.some(([d]) => d === v) ? v : 1; } catch { return 1; }
}

function Star({ on, busy, onToggle, label }) {
  return <button type="button" className={'tz-star' + (on ? ' is-on' : '')} aria-pressed={on} aria-label={label} disabled={busy} onClick={onToggle}>
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z" /></svg>
  </button>;
}

export default function Tenders() {
  const { id } = useParams();
  const location = useLocation();
  const { getToken } = useAuth();

  const request = useCallback(async (path = '', options = {}) => {
    const token = await getToken();
    return (await apiClient.request({ url: `/api/tenders${path}`, ...options, headers: token ? { Authorization: `Bearer ${token}` } : {} })).data;
  }, [getToken]);

  return id
    ? <TenderCard key={id} id={id} request={request} hash={location.hash} />
    : <TenderList request={request} />;
}

function TenderList({ request }) {
  const [filters, setFilters] = useState(() => ({ search: '', category: '', sort: 'newest', favorite: '', minDays: readMinDays(), page: 1 }));
  const [query, setQuery] = useState(filters.search);
  const [items, setItems] = useState([]), [meta, setMeta] = useState(null);
  const [lastSync, setLastSync] = useState(null);
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [retry, setRetry] = useState(0);
  const now = useNow();

  useEffect(() => { const t = setTimeout(() => setFilters(f => f.search === query ? f : { ...f, search: query, page: 1 }), 300); return () => clearTimeout(t); }, [query]);
  useEffect(() => { try { localStorage.setItem('tenders.minDays', String(filters.minDays)); } catch { /* приватный режим */ } }, [filters.minDays]);
  useEffect(() => {
    request('/sync-runs').then(r => setLastSync(r.last_success)).catch(() => {});
  }, [request]);

  useEffect(() => {
    let live = true;
    const params = { ...filters, availability: 'open', limit: PAGE };
    if (!params.minDays) delete params.minDays;
    for (const k of Object.keys(params)) if (params[k] === '') delete params[k];
    const timer = setTimeout(() => {
      setBusy(true); setError('');
      request('', { params })
        .then(r => { if (!live) return; setMeta(r); setItems(prev => filters.page === 1 ? r.items : [...prev, ...r.items]); })
        .catch(e => { if (live) setError(e.response?.data?.error || 'Не удалось загрузить тендеры. Проверьте интернет и попробуйте снова.'); })
        .finally(() => { if (live) setBusy(false); });
    }, 0);
    return () => { live = false; clearTimeout(timer); };
  }, [request, filters, retry]);

  const set = (k, v) => setFilters(f => ({ ...f, [k]: v, page: 1 }));
  const toggleFavorite = async row => {
    setItems(list => list.map(x => x.id === row.id ? { ...x, favorite: !row.favorite } : x));
    try { await request(`/${encodeURIComponent(row.id)}`, { method: 'PATCH', data: { favorite: !row.favorite } }); }
    catch { setItems(list => list.map(x => x.id === row.id ? { ...x, favorite: row.favorite } : x)); setError('Не удалось изменить избранное.'); }
  };
  const synced = lastSync && Number.isFinite(Date.parse(lastSync))
    ? (sameDay(new Date(lastSync), new Date(now)) ? 'сегодня в ' + timeOfDay(lastSync) : deadlineDate(lastSync)) : null;

  return <section className="tz" aria-busy={busy}>
    <header className="tz-head">
      <h1>Тендеры</h1>
      <p>Госзакупки по нашим направлениям{synced && <>, обновлено {synced}</>}. Новые лоты подгружаются каждый час.</p>
    </header>

    <div className="tz-toolbar">
      <label className="tz-search">
        <span className="tz-sr">Поиск</span>
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><circle cx="11" cy="11" r="6.5" /><path d="M16 16l4.5 4.5" /></svg>
        <input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="Что ищем: камеры, турникет, заказчик или номер лота" />
      </label>
      <label className="tz-select">
        <span>Срок подачи</span>
        <select value={filters.minDays} onChange={e => set('minDays', Number(e.target.value))}>
          {MIN_DAYS.map(([d, l]) => <option key={d} value={d}>{l}</option>)}
        </select>
      </label>
      <label className="tz-select">
        <span>Порядок</span>
        <select value={filters.sort} onChange={e => set('sort', e.target.value)}>
          {SORTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
      </label>
    </div>

    <div className="tz-chips" role="group" aria-label="Направление">
      {DIRECTIONS.map(([v, l]) => <button key={v || 'all'} type="button" className="tz-chip" aria-pressed={filters.category === v && filters.favorite !== 'true'}
        onClick={() => setFilters(f => ({ ...f, category: v, favorite: '', page: 1 }))}>{l}</button>)}
      <button type="button" className="tz-chip tz-chip--fav" aria-pressed={filters.favorite === 'true'}
        onClick={() => set('favorite', filters.favorite === 'true' ? '' : 'true')}>Избранные</button>
    </div>

    {error && <p className="tz-alert" role="alert">{error} <button type="button" onClick={() => setRetry(n => n + 1)}>Повторить</button></p>}

    {meta && <p className="tz-count" role="status">
      {meta.total} {plural(meta.total, 'лот открыт', 'лота открыто', 'лотов открыто')} для подачи
      {meta.hiddenByDeadline > 0 && <> · ещё {meta.hiddenByDeadline} скрыто: подача закрывается раньше, чем через {filters.minDays} {plural(filters.minDays, 'день', 'дня', 'дней')}. <button type="button" className="tz-link" onClick={() => set('minDays', 0)}>Показать все</button></>}
    </p>}

    {meta && !items.length && !busy && <div className="tz-empty">
      <p>{filters.favorite === 'true' ? 'В избранном пусто. Отмечайте звёздочкой лоты, к которым хотите вернуться.' : 'По этим условиям открытых лотов нет.'}</p>
      {(filters.search || filters.category || filters.minDays > 0) && filters.favorite !== 'true' &&
        <button type="button" className="tz-btn" onClick={() => { setQuery(''); setFilters(f => ({ ...f, search: '', category: '', minDays: 0, page: 1 })); }}>Сбросить условия</button>}
    </div>}

    {items.length > 0 && <ol className="tz-list">
      {items.map(row => {
        const c = countdown(row.deadline, now);
        const href = `/tenders/${encodeURIComponent(row.id)}`;
        return <li key={row.id} className={'tz-row tz-row--' + c.tone}>
          <div className="tz-due" aria-label={`Осталось ${c.big} ${c.unit}`}>
            <span className="tz-due-n">{c.big}</span>
            <span className="tz-due-u">{c.unit}</span>
            {row.deadline && <span className="tz-due-d">до {deadlineDate(row.deadline)}</span>}
          </div>
          <div className="tz-main">
            <h2><Link to={href}>{row.title}</Link></h2>
            <p>{[row.customer, row.method, row.number].filter(Boolean).join(', ')}</p>
            {(row.is_new || (row.workflow && row.workflow !== 'new')) && <p className="tz-tags">
              {row.is_new && <span className="tz-tag tz-tag--new">новый</span>}
              {row.workflow && row.workflow !== 'new' && <span className="tz-tag">{workflow[row.workflow]?.[0]}</span>}
            </p>}
          </div>
          <div className="tz-sum">{money(row.amount)}</div>
          <Star on={!!row.favorite} onToggle={() => toggleFavorite(row)} label={row.favorite ? 'Убрать из избранного' : 'В избранное'} />
        </li>;
      })}
    </ol>}

    {meta && meta.page < meta.pages && <div className="tz-more">
      <button type="button" className="tz-btn" disabled={busy} onClick={() => setFilters(f => ({ ...f, page: f.page + 1 }))}>
        {busy ? 'Загружаю…' : `Показать ещё ${Math.min(PAGE, meta.total - items.length)}`}
      </button>
    </div>}
    {busy && !items.length && <p className="tz-count" role="status">Загружаю лоты…</p>}
  </section>;
}

function TenderCard({ id, request, hash }) {
  const initialStep = STEPS.some(s => '#step-' + s.key === hash) ? hash.slice(6) : 'spec';
  const [step, setStep] = useState(initialStep);
  const [lot, setLot] = useState(null), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  const now = useNow();
  const [supplierSeed, setSupplierSeed] = useState(null), [financeKey, setFinanceKey] = useState(0);

  // Любое сохранение внутри шагов пересчитывает итог проверки.
  const tracked = useCallback(async (path, options = {}) => {
    const r = await request(path, options);
    if (options.method && options.method.toUpperCase() !== 'GET') setRevision(n => n + 1);
    return r;
  }, [request]);

  useEffect(() => {
    let live = true;
    request(`/${encodeURIComponent(id)}`)
      .then(r => { if (live) setLot(r); })
      .catch(e => { if (live) setError(e.response?.status === 404 ? 'Такого лота нет. Возможно, он удалён с портала.' : (e.response?.data?.error || 'Не удалось открыть лот.')); });
    return () => { live = false; };
  }, [request, id]);

  const patch = async body => {
    setBusy(true);
    try { await request(`/${encodeURIComponent(id)}`, { method: 'PATCH', data: body }); setLot(l => ({ ...l, ...body })); setRevision(n => n + 1); }
    catch (e) { setError(e.response?.data?.error || 'Не удалось сохранить.'); }
    finally { setBusy(false); }
  };
  const choose = k => { setStep(k); window.history.replaceState(null, '', '#step-' + k); };

  if (!lot) return <section className="tz">
    <Link className="tz-back" to="/tenders">Все тендеры</Link>
    {error ? <p className="tz-alert" role="alert">{error}</p> : <p className="tz-count" role="status">Открываю лот…</p>}
  </section>;

  const c = countdown(lot.deadline, now);
  const facts = [
    ['Сумма', money(lot.amount)],
    ['Подача до', lot.deadline ? `${deadlineDate(lot.deadline)}, осталось ${c.big} ${c.unit}` : 'не указано'],
    ['Способ', lot.method || 'не указан'],
    ['Номер лота', lot.number || '—'],
    ['Заказчик', lot.customer || 'не указан', 'wide'],
    lot.quantity != null && ['Количество', `${lot.quantity} ${lot.extra?.unit || ''}`.trim()],
  ].filter(Boolean);
  const current = STEPS.find(s => s.key === step);
  const i = STEPS.findIndex(s => s.key === step);

  return <section className="tz">
    <Link className="tz-back" to="/tenders">Все тендеры</Link>
    <header className={'tz-lot tz-lot--' + c.tone}>
      <h1>{lot.title}</h1>
      <dl className="tz-facts">{facts.map(([k, v, wide]) => <div key={k} className={wide ? 'tz-fact--wide' : undefined}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
      {lot.description && lot.description !== lot.title && <p className="tz-desc">{lot.description}</p>}
      <div className="tz-lot-actions">
        {lot.source_url && <a className="tz-btn tz-btn--primary" href={lot.source_url} target="_blank" rel="noreferrer">Открыть на портале</a>}
        <button type="button" className={'tz-btn' + (lot.favorite ? ' is-on' : '')} aria-pressed={!!lot.favorite} disabled={busy} onClick={() => patch({ favorite: !lot.favorite })}>
          {lot.favorite ? 'В избранном' : 'В избранное'}
        </button>
        <label className="tz-select tz-select--inline">
          <span>Статус</span>
          <select value={lot.workflow || 'new'} disabled={busy} onChange={e => patch({ workflow: e.target.value })}>
            {Object.entries(workflow).map(([k, v]) => <option key={k} value={k}>{v[0]}</option>)}
          </select>
        </label>
      </div>
    </header>
    {error && <p className="tz-alert" role="alert">{error}</p>}

    <TenderPipeline request={request} id={id} revision={revision} step={step} onStep={choose} />
    <p className="tz-hint">{current?.hint}</p>

    <div className="tz-panel" role="tabpanel" id="tz-panel-spec" aria-labelledby="tz-tab-spec" hidden={step !== 'spec'}>
      <TenderDocuments request={tracked} id={id} lang={0} onTransferred={inputs => { setSupplierSeed(inputs); choose('match'); }} />
    </div>
    <div className="tz-panel" role="tabpanel" id={'tz-panel-' + (step === 'finance' ? 'finance' : 'match')} aria-labelledby={'tz-tab-' + (step === 'finance' ? 'finance' : 'match')} hidden={step !== 'match' && step !== 'finance'}>
      <TenderFinance key={'finance:' + financeKey} view={step === 'finance' ? 'finance' : 'match'} supplierSeed={supplierSeed} request={tracked} tender={lot} lang={0} />
    </div>
    <div className="tz-panel" role="tabpanel" id="tz-panel-supplier" aria-labelledby="tz-tab-supplier" hidden={step !== 'supplier'}>
      <TenderSupplierChina request={tracked} tender={lot} lang={0} onOfferAdded={() => setFinanceKey(n => n + 1)} />
    </div>
    <div className="tz-panel" role="tabpanel" id="tz-panel-legal" aria-labelledby="tz-tab-legal" hidden={step !== 'legal'}>
      <TenderLegal request={tracked} id={id} lang={0} revision={revision} />
    </div>

    <nav className="tz-stepnav" aria-label="Переход между шагами">
      {i > 0 && <button type="button" className="tz-btn" onClick={() => choose(STEPS[i - 1].key)}>Назад: {STEPS[i - 1].ru}</button>}
      {i < STEPS.length - 1 && <button type="button" className="tz-btn tz-btn--primary" onClick={() => choose(STEPS[i + 1].key)}>Дальше: {STEPS[i + 1].ru}</button>}
    </nav>
  </section>;
}
