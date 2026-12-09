import {workflow} from './workflow';
import TenderWorkBoard from './TenderWorkBoard';
import TenderTeamNote from './TenderTeamNote';
import WhatsAppPreparation from './WhatsAppPreparation';
import TenderPortfolio from './TenderPortfolio';
import TenderOneC from './TenderOneC';
import TenderReadiness from './TenderReadiness';
import TenderListReport from './TenderListReport';
import TenderHistory from './TenderHistory';
import TenderReport from './TenderReport';
import TenderExtendedRating from './TenderExtendedRating';
import { useCallback, useEffect, useState } from 'react';
import { Link, useParams, useLocation } from 'react-router-dom';
import apiClient from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import './Tenders.css';
import TenderSources from './TenderSources';
import TenderFinance from './TenderFinance';
import TenderDocuments from './TenderDocuments';
import TenderPipeline from './TenderPipeline';
import TenderLegal from './TenderLegal';
import TenderSupplierChina from './TenderSupplierChina';
import { STEPS } from './steps';


const money = n => n == null ? '—' : new Intl.NumberFormat('ru-KZ', { style: 'currency', currency: 'KZT', maximumFractionDigits: 0 }).format(n);
const date = s => s && Number.isFinite(Date.parse(s)) ? new Date(s).toLocaleString('ru-KZ', { timeZone: 'Asia/Qyzylorda' }) : '—';
function Availability({lot,lang}) {
  const state=lot.availability?.state || 'unknown';
  const labels={open:['Приём открыт','Өтінім қабылдау ашық'],closed:['Закрыта / срок подачи истёк','Жабық / өтінім мерзімі өткен'],unknown:['Приём заявок не подтверждён','Өтінім қабылдауы расталмаған']};
  return <p className={'tender-availability '+state}>{labels[state]?.[lang?1:0] || labels.unknown[lang?1:0]}</p>;
}
export default function Tenders() {
  const { id } = useParams();
  const location=useLocation();
  const { getToken } = useAuth();
  const [supplierSeed,setSupplierSeed]=useState(null);
  const [step,setStep]=useState(()=>STEPS.some(x=>'#step-'+x.key===location.hash)?location.hash.slice(6):'lot');
  const [financeKey,setFinanceKey]=useState(0);
  const [lang, setLang] = useState(0);
  const t = (ru, kk) => lang ? kk : ru;
  const [connection, setConnection] = useState(null);
  const [data, setData] = useState(null);
  const [detail, setDetail] = useState(null);
  const [runs, setRuns] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [savedRevision,setSavedRevision]=useState(0);
  const [filters, setFilters] = useState({ search: '', availability: 'open', sort: 'deadline', page: 1 });
  const request = useCallback(async (path = '', options = {}) => {
    const token = await getToken();
    const data=(await apiClient.request({ url: `/api/tenders${path}`, ...options,
      headers: token ? { Authorization: `Bearer ${token}` } : {} })).data;
    if(options.method && options.method.toUpperCase()!=='GET')setSavedRevision(n=>n+1);
    return data;
  }, [getToken]);
  // getToken belongs to the existing auth context and is recreated on auth changes.
  useEffect(() => {
    let current = true;
    request('/connection').then(data => { if (current) setConnection(data); }).catch(() => { if (current) setError('Тендерный backend недоступен / Тендер сервері қолжетімсіз'); });
    return () => { current = false; };
  }, [request]);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let current = true;
    const timer = setTimeout(() => {
      setBusy(true); setError('');
      Promise.all([request('', { params: filters }), request('/sync-runs'), id ? request(`/${encodeURIComponent(id)}`) : null])
        .then(([list, log, card]) => { if (current) { setData(list); setRuns(log); setDetail(card); } })
        .catch(e => { if (current) { setData(null); setDetail(null); setError(e.response?.data?.error || e.message); } })
        .finally(() => { if (current) setBusy(false); });
    }, 250);
    return () => { current = false; clearTimeout(timer); };
  }, [request, filters, id, revision]);
  useEffect(()=>{
    if(!location.hash)return;const target=document.getElementById(location.hash.slice(1));
    if(target){let node=target;while(node){if(node.tagName==='DETAILS')node.open=true;node=node.parentElement;}target.scrollIntoView({block:'start'});}
  },[location.hash,location.key,id,data?.total]);
  useEffect(()=>{setStep(STEPS.some(x=>'#step-'+x.key===window.location.hash)?window.location.hash.slice(6):'lot');},[id]);
  const change = (key, value) => setFilters(f => ({ ...f, [key]: value, page: 1 }));
  const mutate = async (path, method, body) => {
    setBusy(true); setError('');
    try { await request(path, { method, data: body }); setRevision(n => n+1); }
    catch (e) { setError(e.response?.data?.error || e.message); setBusy(false); }
  };
  const select = (key, label, entries) => <label>{label}<select value={filters[key] || ''} onChange={e => change(key,e.target.value)}><option value="">{t('Все','Барлығы')}</option>{entries.map(([value,label]) => <option key={value} value={value}>{label}</option>)}</select></label>;
  return <section className="tenders-page" aria-busy={busy}>
    <div className="tender-heading"><div><small>SULTAN TRADE AI · TENDER INTELLIGENCE</small><h1>{t('Тендеры','Тендерлер')}</h1><p>{t('Поиск и управление закупками','Сатып алуларды іздеу және басқару')}</p></div><button onClick={() => setLang(n => 1-n)}>{lang ? 'Русский' : 'Қазақша'}</button></div>
    {!id && <ol className="tender-howto" aria-label={t('Как работать с тендером','Тендермен қалай жұмыс істеу')}>{STEPS.map(x=><li key={x.key}><strong>{x.n}. {lang?x.kk:x.ru}</strong><span>{x.hint[lang?1:0]}</span></li>)}</ol>}
    {connection?.demo && <p className="tender-banner">{t('ДЕМО: все закупки вымышлены. Общий тестовый пользователь. Данные сохраняются локально на сервере.','ДЕМО: барлық сатып алулар ойдан шығарылған. Ортақ тест пайдаланушысы. Деректер серверде жергілікті сақталады.')}</p>}
    {error && <div className="tender-error" role="alert">{error} <button onClick={() => setRevision(n => n+1)}>{t('Повторить','Қайталау')}</button> <Link to="/profile">{t('Вход / профиль','Кіру / профиль')}</Link></div>}
    {busy && <p role="status">{t('Загрузка…','Жүктелуде…')}</p>}
    {data && <>
      {!id && <div className="tender-stats">{[[t('Всего','Барлығы'),data.summary.total],[t('Новые','Жаңа'),data.summary.new],[t('Соответствие ≥80','Сәйкестік ≥80'),data.summary.high],[t('Избранные','Таңдаулылар'),data.summary.favorites],[t('Срок ≤7 дней','Мерзім ≤7 күн'),data.summary.upcoming]].map(([label,n]) => <div key={label}><strong>{n}</strong><span>{label}</span></div>)}</div>}
      {data.summary.unknown > 0 && <p className="tender-banner">{t('Приём заявок не подтверждён у','Өтінім қабылдауы расталмаған')}: {data.summary.unknown}. {t('Проверьте статус и срок подачи в первоисточнике.','Бастапқы дереккөздегі күй мен мерзімді тексеріңіз.')}</p>}
      {id ? detail && <article className="tender-detail"><Link to="/tenders">← {t('Все тендеры','Барлық тендерлер')}</Link><h2>{detail.title}</h2><Availability lot={detail} lang={lang} />
        <TenderPipeline request={request} id={id} lang={lang} revision={`${revision}:${savedRevision}`} step={step} onStep={k=>{setStep(k);window.history.replaceState(null,'','#step-'+k);}} />
        <div className="tender-step-panel" hidden={step!=='lot'}>
          <dl><dt>{t('Заказчик','Тапсырыс беруші')}</dt><dd>{detail.customer}</dd><dt>{t('Регион','Өңір')}</dt><dd>{detail.region}</dd><dt>{t('Сумма','Сома')}</dt><dd>{money(detail.amount)}</dd><dt>{t('Количество','Саны')}</dt><dd>{detail.quantity??'—'} · {detail.extra?.unit||t('Единица неизвестна','Бірлік белгісіз')}</dd><dt>{t('Срок подачи','Өтінім мерзімі')}</dt><dd>{date(detail.deadline)} (UTC+5)</dd><dt>{t('Способ','Тәсіл')}</dt><dd>{detail.method}</dd>{detail.extra?.announcement_number&&<><dt>{t('Номер объявления','Хабарландыру нөмірі')}</dt><dd>{detail.extra.announcement_number}</dd></>}</dl>
          {detail.description && <p>{detail.description}</p>}
          <p>{t('Совпадение с профилем компании','Компания бейінімен сәйкестік')}: <strong>{detail.rating.score}/100</strong> · {t('по данным на','деректер толықтығы')} {Math.round(detail.rating.coverage*100)}%</p>
          <div className="tender-actions"><button disabled={busy} onClick={() => mutate(`/${encodeURIComponent(id)}`,'PATCH',{favorite:!detail.favorite})}>{detail.favorite ? '★' : '☆'} {t('Избранное','Таңдаулы')}</button> <label>{t('Рабочий статус','Жұмыс күйі')}<select disabled={busy} value={detail.workflow} onChange={e => mutate(`/${encodeURIComponent(id)}`,'PATCH',{workflow:e.target.value})}>{Object.entries(workflow).map(([key,label]) => <option key={key} value={key}>{label[lang]}</option>)}</select></label>
            {detail.source_url && <a href={detail.source_url} target="_blank" rel="noreferrer">{t('Первоисточник','Бастапқы дереккөз')}</a>}</div>
          <TenderTeamNote key={'note:'+id} enabled={detail.team_notes_enabled===true} request={request} id={id} note={detail.note} onChanged={()=>setRevision(n=>n+1)} lang={lang} />
          <details className="tender-sources"><summary>{t('Подробнее: оценка, отчёт, история','Толығырақ: баға, есеп, тарих')}</summary>
            <p>{detail.rating.formula}</p><p>{t('Неизвестно','Белгісіз')}: {detail.rating.unknown.join(', ')}</p>
            <TenderExtendedRating key={'rating:'+id} request={request} id={id} />
            <TenderReport key={'report:'+id} request={request} id={id} lang={lang} />
            <TenderHistory key={'history:'+id} request={request} id={id} lang={lang} revision={revision} />
          </details>
        </div>
        <div className="tender-step-panel" hidden={step!=='spec'}><TenderDocuments key={'documents:'+id} request={request} id={id} lang={lang} onTransferred={inputs=>{setSupplierSeed({id,inputs});setStep('match');}} /></div>
        <div className="tender-step-panel" hidden={step!=='match'&&step!=='finance'}><TenderFinance view={step==='finance'?'finance':'match'} supplierSeed={supplierSeed?.id===id?supplierSeed.inputs:null} key={'finance:'+id+':'+financeKey} request={request} tender={detail} lang={lang} /></div>
        <div className="tender-step-panel" hidden={step!=='supplier'}><TenderSupplierChina key={'china:'+id} request={request} tender={detail} lang={lang} onOfferAdded={()=>setFinanceKey(n=>n+1)} /></div>
        <div className="tender-step-panel" hidden={step!=='legal'}><TenderLegal key={'legal:'+id} request={request} id={id} lang={lang} revision={savedRevision} /><details className="tender-sources"><summary>{t('Общий чек-лист подготовки','Дайындықтың жалпы тізімі')}</summary><TenderReadiness request={request} id={id} revision={`${revision}:${savedRevision}`} /></details></div>
        <div className="tender-step-nav">{(()=>{const i=STEPS.findIndex(x=>x.key===step);return <>{i>0&&<button onClick={()=>setStep(STEPS[i-1].key)}>← {lang?STEPS[i-1].kk:STEPS[i-1].ru}</button>}{i<STEPS.length-1&&<button className="primary" onClick={()=>setStep(STEPS[i+1].key)}>{t('Дальше','Келесі')}: {lang?STEPS[i+1].kk:STEPS[i+1].ru} →</button>}</>;})()}</div>
      </article> : <>
        <div className="tender-filters"><label>{t('Поиск','Іздеу')}<input value={filters.search} onChange={e => change('search',e.target.value)} placeholder={t('Название, заказчик, ключевые слова','Атауы, тапсырыс беруші, кілт сөздер')} /></label>
          {select('region',t('Регион','Өңір'),data.regions.map(v=>[v,v]))}
          {select('category',t('Направление','Бағыт'),[['security',t('Безопасность','Қауіпсіздік')],['it','IT'],['display',t('Экраны и аудио','Экрандар және аудио')],['electrical',t('Электрика','Электр')],['construction',t('Строительство','Құрылыс')],['other',t('Прочее','Басқа')]])}
          {select('availability',t('Приём заявок','Өтінім қабылдау'),[['open',t('Открыт','Ашық')],['unknown',t('Не подтверждено','Расталмаған')],['closed',t('Закрыта / срок истёк','Жабық / мерзімі өткен')]])}
          {select('method',t('Способ','Тәсіл'),data.methods.map(v=>[v,v]))}{select('status',t('Статус','Күй'),Object.entries(workflow).map(([k,v])=>[k,v[lang]]))}
          <label>{t('Заказчик','Тапсырыс беруші')}<input value={filters.customer || ''} onChange={e=>change('customer',e.target.value)} /></label>
          {['min','max'].map((key,i)=><label key={key}>{i ? t('Сумма до','Сома дейін') : t('Сумма от','Сома бастап')}<input type="number" min="0" value={filters[key] || ''} onChange={e=>change(key,e.target.value)} /></label>)}
          <label>{t('Срок подачи до','Өтінім мерзімі дейін')}<input type="date" value={filters.before?.slice(0,10) || ''} onChange={e=>change('before',e.target.value ? `${e.target.value}T23:59:59+05:00` : '')} /></label>
          {select('sort',t('Сортировка','Сұрыптау'),[['deadline',t('Ближайший срок','Ең жақын мерзім')],['amount',t('Сумма','Сома')],['rating',t('Соответствие','Сәйкестік')],['newest',t('Новые','Жаңа')]])}
          <label className="tender-check"><input type="checkbox" checked={filters.favorite==='true'} onChange={e=>change('favorite',String(e.target.checked))} />{t('Избранные','Таңдаулылар')}</label>
        </div>
        <p>{t('Найдено','Табылды')}: {data.total}</p><div className="tender-grid">{data.items.map(row => <article key={row.id}><div className="tender-card-top"><small>{row.demo ? 'DEMO' : row.source} · {row.region}</small><button disabled={busy} aria-label={t('Избранное','Таңдаулы')} onClick={()=>mutate(`/${encodeURIComponent(row.id)}`,'PATCH',{favorite:!row.favorite})}>{row.favorite ? '★' : '☆'}</button></div><h2><Link to={`/tenders/${encodeURIComponent(row.id)}`}>{row.title}</Link></h2><p>{row.customer}</p><Availability lot={row} lang={lang} /><strong>{money(row.amount)}</strong><p>{date(row.deadline)} (UTC+5)</p><p>{workflow[row.workflow]?.[lang]} · {t('Соответствие','Сәйкестік')} {row.rating.score}/100</p><small>{t('Полнота оценки','Бағалау толықтығы')}: {Math.round((row.rating.coverage || 0)*100)}% · {t('Прибыль неизвестна','Пайда белгісіз')}</small><div className="tender-actions"><Link to={`/tenders/${encodeURIComponent(row.id)}`}>{t('Проверить по шагам →','Қадамдармен тексеру →')}</Link></div></article>)}</div>
        {!data.items.length && <p>{t('Закупок нет. Измените фильтры или импортируйте официальную выгрузку в разделе источников.','Сатып алулар жоқ. Сүзгілерді өзгертіңіз немесе дереккөздер бөлімінде ресми экспортты импорттаңыз.')}</p>}
        <div className="tender-pagination"><button disabled={busy || data.page<=1} onClick={()=>setFilters(f=>({...f,page:f.page-1}))}>←</button><span>{data.page} / {Math.max(1,data.pages)}</span><button disabled={busy || data.page>=data.pages} onClick={()=>setFilters(f=>({...f,page:f.page+1}))}>→</button></div>
      </>}
      {!id && <details className="tender-more" id="tender-more"><summary>{t('Дополнительно: источники лотов, рабочая доска, отчёты, 1С, WhatsApp','Қосымша: дереккөздер, жұмыс тақтасы, есептер, 1С, WhatsApp')}</summary>
        <TenderSources request={request} onChanged={()=>setRevision(n=>n+1)} lang={lang} localDemo={connection?.demo === true} />
        <TenderWorkBoard request={request} filters={filters} total={data.total} revision={revision} onChanged={()=>setRevision(n=>n+1)} lang={lang} />
        <TenderPortfolio request={request} filters={filters} total={data.total} revision={savedRevision} />
        <TenderListReport request={request} filters={filters} total={data.total} lang={lang} />
        <TenderOneC request={request} filters={filters} total={data.total} />
        <WhatsAppPreparation request={request} />
      <details className="tender-sources"><summary>{t('Журнал синхронизации','Синхрондау журналы')} · {runs?.runs.filter(r=>r.status==='error').length || 0} {t('ошибок','қате')}</summary>{runs?.runs.map(r=><p key={r.id}>{date(r.started_at)} · {r.source} · {r.status} · {t('изменено','өзгерді')}: {r.changed} {r.error}</p>)}</details>
      </details>}
    </>}
  </section>;
}
