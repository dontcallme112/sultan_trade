import { useEffect, useState } from 'react';
import { STEPS } from './steps';

const ICON = { done: '✓', progress: '…', problem: '!', todo: '' };

export default function TenderPipeline({ request, id, revision, step, onStep, lang }) {
  const t = (ru, kk) => (lang ? kk : ru);
  const [data, setData] = useState(null), [error, setError] = useState('');
  useEffect(() => {
    let live = true;
    request(`/${encodeURIComponent(id)}/pipeline`)
      .then(r => { if (live) { setData(r); setError(''); } })
      .catch(e => { if (live) setError(e.response?.data?.error || t('Не удалось собрать сводку шагов', 'Қадамдар қорытындысы жиналмады')); });
    return () => { live = false; };
    // t зависит только от lang
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [request, id, revision]);
  const byKey = Object.fromEntries((data?.steps || []).map(s => [s.key, s]));
  return <div className="tender-pipeline">
    {data && <p className={'tender-verdict ' + data.verdict.code} role="status"><strong>{({ go: t('Можно готовить заявку', 'Өтінім дайындауға болады'), no: t('Пока не участвовать', 'Әзірге қатыспау'), wait: t('Проверка не закончена', 'Тексеру аяқталмады') })[data.verdict.code]}</strong> · {data.verdict.text}</p>}
    {error && <p className="tender-error" role="alert">{error}</p>}
    <ol className="tender-steps" role="tablist">
      {STEPS.map(s => {
        const st = byKey[s.key];
        return <li key={s.key}><button role="tab" aria-selected={step === s.key} className={'tender-step ' + (st?.state || 'todo') + (step === s.key ? ' active' : '')} onClick={() => onStep(s.key)}>
          <span className="tender-step-n">{ICON[st?.state] || s.n}</span>
          <span><strong>{s.n}. {lang ? s.kk : s.ru}</strong><small>{st?.summary || ''}</small></span>
        </button></li>;
      })}
    </ol>
    <p className="tender-step-hint">{STEPS.find(s => s.key === step)?.hint[lang ? 1 : 0]}</p>
  </div>;
}
