import { normalizeLot, AdapterError } from './common.js';

// Официальный открытый API госзакупок: OWS v3 GraphQL.
// Схема: https://ows.goszakup.gov.kz/help/v3/schema/ (типы Lots, TrdBuy, LotsFiltersInput).
// Запрос: POST <url> с заголовком Authorization: Bearer <токен>, тело {query, variables}.
// Пагинация: аргументы limit (до 200) и after (id последней записи), ответ extensions.pageInfo {lastId, hasNextPage}.
// Токен читается только из переменной окружения сервера и никуда не пишется (ни в журнал, ни в ответы).

export const DEFAULT_GRAPHQL_URL = 'https://ows.goszakup.gov.kz/v3/graphql';
const PAGE_LIMIT = 200;

// Статусы объявления, при которых ещё принимаются заявки/ценовые предложения (TrdBuy.refBuyStatusId).
// 210 — опубликовано, 220 — приём заявок, 240 — приём ценовых предложений.
export const ACTIVE_BUY_STATUSES = new Set([210, 220, 240]);

// Сервер фильтрует лоты только по тексту (LotsFiltersInput.nameDescriptionRu), поэтому ищем по словам наших направлений.
// Список можно заменить переменной GOSZAKUP_SEARCH_TERMS (через запятую).
export const DEFAULT_SEARCH_TERMS = [
  'видеонаблюдения', 'видеокамера', 'видеорегистратор',
  'пожарной сигнализации', 'оповещения', 'извещатель',
  'контроля доступа', 'турникет', 'домофон',
  'ноутбук', 'компьютер', 'монитор', 'принтер', 'МФУ', 'сервер', 'коммутатор', 'маршрутизатор',
  'оптический', 'патч-корд',
  'интерактивная панель', 'проектор', 'светодиодный экран',
  'источник бесперебойного питания', 'стабилизатор напряжения',
  'акустическая система', 'микрофон', 'усилитель',
];

export const LOTS_QUERY = `query ($f: LotsFiltersInput, $limit: Int, $after: Int) {
  Lots(filter: $f, limit: $limit, after: $after) {
    id lotNumber nameRu descriptionRu amount count
    customerBin customerNameRu trdBuyId trdBuyNumberAnno plnPointKatoList
    RefLotsStatus { nameRu }
    TrdBuy { numberAnno publishDate startDate endDate refBuyStatusId RefBuyStatus { nameRu } RefTradeMethods { nameRu } }
  }
}`;
export const CHECK_QUERY = '{ Lots(limit: 1) { id lotNumber } }';

// Портал отдаёт время как "2026-12-09 18:00:00" по времени Казахстана (UTC+5).
export function portalDate(v) {
  if (!v) return null;
  const s = String(v).trim();
  const m = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2})$/.exec(s);
  const d = new Date(m ? `${m[1]}T${m[2]}+05:00` : s);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

const num = v => (v == null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));

export function mapLot(l, term) {
  const b = l.TrdBuy || {};
  const kato = Array.isArray(l.plnPointKatoList) ? l.plnPointKatoList.find(Boolean) : null;
  return normalizeLot('goszakup-api', {
    external_id: l.id,
    number: l.lotNumber || null,
    title: l.nameRu || l.descriptionRu || '',
    description: l.descriptionRu && l.descriptionRu !== l.nameRu ? l.descriptionRu : null,
    customer_name: l.customerNameRu || null,
    customer_bin: l.customerBin || null,
    region_code: kato ? String(kato) : null,
    region_name: null,
    method: b.RefTradeMethods?.nameRu || null,
    status_raw: b.RefBuyStatus?.nameRu || l.RefLotsStatus?.nameRu || null,
    total_price: num(l.amount),
    quantity: num(l.count),
    published_at: portalDate(b.publishDate),
    deadline_at: portalDate(b.endDate),
    url: null, // формат ссылки на страницу лота оператором не описан — не выдумываем
    extra: {
      announcement_number: l.trdBuyNumberAnno || b.numberAnno || null,
      trd_buy_id: l.trdBuyId ?? null,
      buy_status_id: b.refBuyStatusId ?? null,
      lot_status: l.RefLotsStatus?.nameRu || null,
      start_date: portalDate(b.startDate),
      search_term: term,
    },
  });
}

// Лот берём, только если объявление ещё принимает заявки и срок не прошёл.
export function isActiveLot(l, now) {
  const b = l.TrdBuy;
  if (!b || !ACTIVE_BUY_STATUSES.has(Number(b.refBuyStatusId))) return false;
  const end = portalDate(b.endDate);
  return !end || new Date(end).getTime() > now;
}

export function createGoszakupClient({ token, url = DEFAULT_GRAPHQL_URL, fetchImpl = globalThis.fetch, timeoutMs = 60000, retries = 3, sleep = ms => new Promise(r => setTimeout(r, ms)) }) {
  async function query(q, variables = {}) {
    let last;
    for (let attempt = 1; attempt <= retries; attempt++) {
      const ctrl = new AbortController(), timer = setTimeout(() => ctrl.abort(), timeoutMs);
      let res;
      try {
        res = await fetchImpl(url, {
          method: 'POST', signal: ctrl.signal,
          headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({ query: q, variables }),
        });
      } catch (e) {
        last = new AdapterError(e?.name === 'AbortError' ? 'Портал госзакупок не ответил вовремя' : 'Портал госзакупок недоступен по сети', 'UNAVAILABLE');
        clearTimeout(timer);
        if (attempt < retries) await sleep(1000 * attempt);
        continue;
      }
      clearTimeout(timer);
      if (res.status === 401 || res.status === 403)
        throw new AdapterError(`Портал отклонил токен (HTTP ${res.status}). Проверьте GOSZAKUP_API_TOKEN и срок его действия.`, 'AUTH');
      if (res.status === 429 || res.status >= 500) {
        last = new AdapterError(`Портал госзакупок вернул HTTP ${res.status}`, 'UNAVAILABLE');
        if (attempt < retries) await sleep(2000 * attempt);
        continue;
      }
      if (!res.ok) throw new AdapterError(`Портал госзакупок вернул HTTP ${res.status}`, 'UPSTREAM');
      let body;
      try { body = await res.json(); } catch { throw new AdapterError('Портал госзакупок вернул не JSON', 'UPSTREAM'); }
      if (Array.isArray(body?.errors) && body.errors.length)
        throw new AdapterError('Ошибка GraphQL: ' + body.errors.map(e => e?.message || 'без текста').join('; ').slice(0, 300), 'UPSTREAM');
      if (!body || typeof body.data !== 'object' || body.data === null) throw new AdapterError('Неожиданный ответ портала госзакупок', 'UPSTREAM');
      return body;
    }
    throw last;
  }
  return { query };
}

function intEnv(v, def, min, max) {
  const n = Number.parseInt(v, 10);
  return Number.isFinite(n) && n >= min && n <= max ? n : def;
}

export function createGoszakupApiAdapter(env = process.env, opts = {}) {
  const token = String(env.GOSZAKUP_API_TOKEN || '').trim();
  const url = String(env.GOSZAKUP_GRAPHQL_URL || '').trim() || DEFAULT_GRAPHQL_URL;
  const terms = String(env.GOSZAKUP_SEARCH_TERMS || '').split(',').map(s => s.trim()).filter(Boolean);
  const searchTerms = terms.length ? terms : DEFAULT_SEARCH_TERMS;
  const pagesPerTerm = intEnv(env.GOSZAKUP_PAGES_PER_TERM, 1, 1, 10);
  const maxLots = intEnv(env.GOSZAKUP_MAX_LOTS, 1500, 1, 5000);
  const now = opts.now || Date.now;
  const client = () => createGoszakupClient({ token, url, fetchImpl: opts.fetchImpl, sleep: opts.sleep, timeoutMs: opts.timeoutMs, retries: opts.retries });

  return {
    id: 'goszakup-api', kind: 'api',
    label: { ru: 'Госзакупки (goszakup.gov.kz), официальный API', kk: 'Мемлекеттік сатып алу, ресми API' },
    status: () => token
      ? { state: 'ready', documentation: 'https://ows.goszakup.gov.kz/help/v3/schema/', message: `Официальный API OWS v3. Поиск по ${searchTerms.length} словам направлений, берутся только лоты с открытым приёмом заявок.` }
      : { state: 'needs_connection', message: 'Нужен токен доступа к API портала. Переменная GOSZAKUP_API_TOKEN не задана.' },

    // Один маленький запрос: проверяет токен и доступность портала с этого сервера.
    async check() {
      if (!token) throw new AdapterError('Переменная GOSZAKUP_API_TOKEN не задана', 'NOT_CONNECTED');
      const started = Date.now();
      const body = await client().query(CHECK_QUERY);
      const rows = Array.isArray(body.data.Lots) ? body.data.Lots : [];
      return { ok: true, ms: Date.now() - started, sample: rows.length, total: body.extensions?.pageInfo?.totalCount ?? null };
    },

    async fetch() {
      if (!token) throw new AdapterError('Источник не подключён: переменная GOSZAKUP_API_TOKEN не задана', 'NOT_CONNECTED');
      const c = client(), t = now(), seen = new Map(), failed = [];
      let lastErr = null;
      for (const term of searchTerms) {
        if (seen.size >= maxLots) break;
        let after = null;
        try {
          for (let page = 0; page < pagesPerTerm; page++) {
            const vars = { f: { nameDescriptionRu: term }, limit: PAGE_LIMIT };
            if (after) vars.after = after;
            const body = await c.query(LOTS_QUERY, vars);
            const rows = Array.isArray(body.data.Lots) ? body.data.Lots : [];
            for (const l of rows) {
              if (l?.id == null || seen.has(String(l.id)) || !isActiveLot(l, t)) continue;
              seen.set(String(l.id), mapLot(l, term));
              if (seen.size >= maxLots) break;
            }
            const info = body.extensions?.pageInfo || {};
            const next = info.lastId ?? rows.at(-1)?.id;
            if (!rows.length || info.hasNextPage === false || next == null || rows.length < PAGE_LIMIT) break;
            after = next;
          }
        } catch (e) {
          if (e.code === 'AUTH') throw e; // токен не починится на следующем слове
          failed.push(term); lastErr = e;
        }
      }
      if (failed.length === searchTerms.length)
        throw lastErr?.code === 'UPSTREAM' ? lastErr : new AdapterError('Портал госзакупок не ответил ни на один запрос. Попробуйте позже.', 'UNAVAILABLE');
      if (failed.length) console.warn(`⚠️ Госзакупки: не получены слова (${failed.length}): ${failed.join(', ')}`);
      return [...seen.values()];
    },
  };
}
