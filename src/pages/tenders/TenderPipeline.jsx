import { useEffect, useState } from 'react';
import { STEPS } from './steps';

const VERDICT = { go: 'Можно готовить заявку', no: 'Пока не участвовать', wait: 'Проверка не закончена' };
const STATE_LABEL = { done: 'готово', progress: 'в работе', problem: 'есть проблема', todo: 'не начато' };

// Итог проверки и вкладки шагов. Состояние шагов считает сервер (/:id/pipeline).
export default function TenderPipeline({ request, id, revision, step, onStep }) {
  const [data, setData] = useState(null), [error, setError] = useState('');
  useEffect(() => {
    let live = true;
    request(`/${encodeURIComponent(id)}/pipeline`)
      .then(r => { if (live) { setData(r); setError(''); } })
      .catch(e => { if (live) setError(e.response?.data?.error || 'Не удалось получить итог проверки'); });
    return () => { live = false; };
  }, [request, id, revision]);
  const byKey = Object.fromEntries((data?.steps || []).map(s => [s.key, s]));
  return <>
    {data && <p className={'tz-verdict tz-verdict--' + data.verdict.code} role="status">
      <strong>{VERDICT[data.verdict.code]}</strong>
      {data.verdict.text && data.verdict.text !== VERDICT[data.verdict.code] && <span>{data.verdict.text}</span>}
    </p>}
    {error && <p className="tz-alert" role="alert">{error}</p>}
    <div className="tz-tabs" role="tablist" aria-label="Шаги проверки">
      {STEPS.map(s => {
        const state = byKey[s.key]?.state || 'todo';
        return <button key={s.key} type="button" role="tab" id={'tz-tab-' + s.key} aria-controls={'tz-panel-' + s.key}
          aria-selected={step === s.key} className={'tz-tab tz-tab--' + state} onClick={() => onStep(s.key)}
          title={byKey[s.key]?.summary || ''}>
          <span className="tz-tab-dot" aria-hidden="true" />
          {s.ru}
          <span className="tz-sr">, {STATE_LABEL[state]}</span>
        </button>;
      })}
    </div>
  </>;
}
