import { useEffect, useState } from 'react';

const LEVEL = { high: ['Серьёзно', 'Маңызды'], medium: ['Учесть', 'Ескеру'], info: ['К сведению', 'Мәлімет үшін'] };
const DECISION = { accepted: ['Риск принят', 'Тәуекел қабылданды'], resolved: ['Решено', 'Шешілді'] };

// Агент-юрист: правила по тексту ТЗ с цитатами. Отметки «принят / решено» сохраняются в рабочих данных лота.
export default function TenderLegal({ request, id, lang, revision, onChanged }) {
  const t = (ru, kk) => (lang ? kk : ru);
  const [data, setData] = useState(null), [error, setError] = useState(''), [busy, setBusy] = useState(false), [tick, setTick] = useState(0);
  useEffect(() => {
    let live = true;
    request(`/${encodeURIComponent(id)}/legal`).then(r => { if (live) { setData(r); setError(''); } })
      .catch(e => { if (live) setError(e.response?.data?.error || e.message); });
    return () => { live = false; };
  }, [request, id, revision, tick]);
  const mark = async (key, value) => {
    setBusy(true); setError('');
    try {
      const decisions = Object.fromEntries((data?.risks || []).filter(r => r.decision).map(r => [r.key, r.decision]));
      if (value) decisions[key] = value; else delete decisions[key];
      await request(`/${encodeURIComponent(id)}/workspace`, { method: 'PUT', data: { legalDecisions: decisions } });
      setTick(n => n + 1); onChanged?.();
    } catch (e) { setError(e.response?.data?.error || e.message); } finally { setBusy(false); }
  };
  if (error) return <p className="tender-error" role="alert">{error}</p>;
  if (!data) return <p role="status">{t('Проверка…', 'Тексерілуде…')}</p>;
  const verdict = ({ stop: [t('Есть серьёзные риски', 'Маңызды тәуекелдер бар'), 'no'], check: [t('Есть условия, которые нужно учесть', 'Ескеретін шарттар бар'), 'wait'], ok: [t('Серьёзных рисков не найдено', 'Маңызды тәуекел табылмады'), 'go'], no_document: [t('Загрузите ТЗ или проект договора во вкладке «Техзадание»', '2-қадамда ТЗ немесе шарт жобасын жүктеңіз'), 'wait'] })[data.verdict];
  return <section className="tender-legal">
    <p className={'tender-verdict ' + verdict[1]}><strong>{verdict[0]}</strong></p>
    {!data.risks.length && data.verdict !== 'no_document' && <p>{t('В тексте не найдено фраз о штрафах, обеспечении, коротких сроках и происхождении товара. Договор всё равно нужно прочитать.', 'Мәтінде айыппұл, кепілдік, қысқа мерзім және шығу тегі туралы сөздер табылмады. Шартты бәрібір оқу керек.')}</p>}
    <ul className="tender-risks">
      {data.risks.map(r => <li key={r.key} className={'tender-risk ' + r.level + (r.decision ? ' decided' : '')}>
        <div className="tender-risk-head"><span className="tender-risk-level">{LEVEL[r.level][lang ? 1 : 0]}</span><strong>{r.title}</strong>{r.decision && <span className="tender-risk-decision">{DECISION[r.decision][lang ? 1 : 0]}</span>}</div>
        <p>{r.advice}</p>
        {r.quote && <blockquote>«{r.quote}» <small>{t('строка', 'жол')} {r.line}</small></blockquote>}
        {r.level !== 'info' && <div className="tender-actions">
          {r.decision ? <button disabled={busy} onClick={() => mark(r.key, null)}>{t('Снять отметку', 'Белгіні алу')}</button>
            : <><button disabled={busy} onClick={() => mark(r.key, 'resolved')}>{t('Решено', 'Шешілді')}</button><button disabled={busy} onClick={() => mark(r.key, 'accepted')}>{t('Принимаем риск', 'Тәуекелді қабылдаймыз')}</button></>}
        </div>}
      </li>)}
    </ul>
    <p className="tender-muted">{data.notice}</p>
  </section>;
}
