// «Агенты» конвейера тендера без ИИ: прозрачные правила с цитатами из документа.
// Это помощь в подготовке, а не юридическое заключение и не решение об участии.

const fail = (message, status = 400) => { throw Object.assign(new Error(message), { status }); };

// ─── Агент-юрист: риски по тексту ТЗ/договора и по данным лота ───
// level: high — может сорвать участие или принести убыток; medium — нужно учесть в цене или документах; info — к сведению.
const RULES = [
  { key: 'domestic', level: 'high', re: /национальн\p{L}* режим|отечественн\p{L}* (?:товаропроизвод|производ)|казахстанск\p{L}* (?:происхожд|содержан)|СТ[-\s]?KZ|реестр\p{L}* отечественн|отандық/iu,
    title: 'Требования к казахстанскому происхождению', advice: 'Китайский товар может не пройти. Проверьте, есть ли изъятие из национального режима и нужен ли сертификат СТ-KZ.' },
  { key: 'no_equivalent', level: 'high', re: /эквивалент\p{L}*\s+не\s+допуска|без\s+эквивалент|только\s+(?:бренд|марк|модел|производител)|баламасыз/iu,
    title: 'Конкретная марка без эквивалента', advice: 'Подойдёт только указанная марка. Проверьте, можно ли её купить, иначе участвовать нет смысла.' },
  { key: 'short_delivery', level: 'high', re: /(?:в\s+течени[еи]|не\s+позднее|в\s+срок)\s+(\d{1,2})\s*(?:\(\S+\)\s*)?(?:календарн|рабоч)?\p{L}*\s*(?:дн|день|дней)/iu,
    test: m => Number(m[1]) <= 20, title: 'Короткий срок поставки', advice: 'Доставка из Китая обычно 25–45 дней. Нужен товар со склада в Казахстане или поставщик с готовым товаром.' },
  { key: 'bid_security', level: 'medium', re: /обеспечени\p{L}*\s+(?:заявк|конкурсн|тендерн)|өтінімді қамтамасыз/iu,
    title: 'Обеспечение заявки', advice: 'Деньги или банковская гарантия замораживаются до итогов. Заложите это в оборотные средства.' },
  { key: 'contract_security', level: 'medium', re: /обеспечени\p{L}*\s+исполнени\p{L}*\s+договор|шартты орындауды қамтамасыз/iu,
    title: 'Обеспечение исполнения договора', advice: 'После победы нужно внести обеспечение (часто 3% суммы). Учтите в финансах.' },
  { key: 'bank_guarantee', level: 'medium', re: /банковск\p{L}*\s+гаранти|банк кепілдігі/iu,
    title: 'Банковская гарантия', advice: 'Банк возьмёт комиссию и время на оформление. Узнайте условия заранее.' },
  { key: 'penalty', level: 'medium', re: /неустойк|пен[ияюе](?!\p{L})|пеня|штраф|тұрақсыздық айыбы|айыппұл/iu,
    title: 'Штрафы и неустойка', advice: 'За просрочку начисляются штрафы. Оцените запас по срокам и заложите риск в цену.' },
  { key: 'postpay', level: 'medium', re: /оплат\p{L}*\s+(?:производится\s+)?(?:в\s+течени[еи]\s+\d+|после\s+(?:поставки|подписани|приемк|приёмк))|аванс\p{L}*\s+не\s+предусм/iu,
    title: 'Оплата после поставки', advice: 'Товар покупаете за свои деньги, а оплату получите позже. Посчитайте стоимость денег в финансах.' },
  { key: 'license', level: 'medium', re: /лицензи|рұқсат/iu,
    title: 'Нужна лицензия или разрешение', advice: 'Проверьте, есть ли у ТОО нужная лицензия (например, на монтаж пожарной сигнализации).' },
  { key: 'experience', level: 'medium', re: /опыт\s+работ|аналогичн\p{L}*\s+(?:работ|поставк|услуг)|жұмыс тәжірибесі/iu,
    title: 'Требуется опыт', advice: 'Подготовьте прошлые договоры и акты по похожим работам.' },
  { key: 'certificate', level: 'medium', re: /сертификат\p{L}*\s+соответстви|декларац\p{L}*\s+о\s+соответстви|ТР\s?ТС|ЕАЭС/iu,
    title: 'Сертификат или декларация соответствия', advice: 'Попросите у поставщика сертификат ЕАЭС/ТР ТС заранее, без него поставку не примут.' },
  { key: 'long_warranty', level: 'medium', re: /гарант\p{L}*[^.\n]{0,40}?(\d{2})\s*(?:\(\S+\)\s*)?мес/iu,
    test: m => Number(m[1]) >= 24, title: 'Длинная гарантия', advice: 'Гарантия 2 года и больше: убедитесь, что поставщик даёт такую же, иначе ремонт за ваш счёт.' },
  { key: 'installation', level: 'info', re: /монтаж|пусконаладк|орнату/iu,
    title: 'Нужен монтаж', advice: 'Это ваш профиль: работы можно продать с маржой выше, чем товар. Посчитайте их в финансах.' },
];

export function legalRisks({ lot = {}, document = null, decisions = {}, now = Date.now() } = {}) {
  const risks = [];
  const lines = document?.text ? String(document.text).split('\n') : [];
  for (const rule of RULES) {
    for (let i = 0; i < lines.length; i++) {
      const m = rule.re.exec(lines[i]);
      if (!m || (rule.test && !rule.test(m))) continue;
      risks.push({ key: rule.key, level: rule.level, title: rule.title, advice: rule.advice, line: i + 1, quote: lines[i].slice(0, 400), from: 'document' });
      break; // по каждому правилу — первая цитата, чтобы список был коротким
    }
  }
  const deadline = Date.parse(lot.deadline_at || lot.deadline || '');
  if (Number.isFinite(deadline)) {
    const days = (deadline - now) / 86400000;
    if (days <= 0) risks.push({ key: 'closed', level: 'high', title: 'Срок подачи истёк', advice: 'Подать заявку уже нельзя.', from: 'lot' });
    else if (days < 3) risks.push({ key: 'little_time', level: 'high', title: 'Меньше 3 дней до конца подачи', advice: 'Успеете ли получить КП поставщика и подписать ЭЦП?', from: 'lot' });
  }
  if (/из одного источника/i.test(lot.method || '')) risks.push({ key: 'single_source', level: 'info', title: 'Закупка из одного источника', advice: 'Обычно поставщик уже выбран заранее. Шансов мало.', from: 'lot' });
  const region = String(lot.region_code || '');
  if (region && !/^(75|19)/.test(region)) risks.push({ key: 'far_region', level: 'medium', title: 'Поставка за пределы Алматы и области', advice: 'Добавьте доставку и командировку монтажников в расходы.', from: 'lot' });

  const withDecision = risks.map(r => ({ ...r, decision: decisions[r.key] || null }));
  const open = withDecision.filter(r => !r.decision);
  const verdict = !document ? 'no_document'
    : open.some(r => r.level === 'high') ? 'stop'
    : open.some(r => r.level === 'medium') ? 'check' : 'ok';
  return {
    verdict, risks: withDecision,
    counts: { high: withDecision.filter(r => r.level === 'high').length, medium: withDecision.filter(r => r.level === 'medium').length, open: open.filter(r => r.level !== 'info').length },
    notice: 'Поиск фраз по правилам, не юридическое заключение. Договор и условия читает руководитель или юрист.',
  };
}

export function validateLegalDecisions(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).length > 40) fail('Некорректные отметки юриста');
  const out = {};
  for (const [k, v] of Object.entries(input)) {
    if (!/^[a-z_]{2,30}$/.test(k)) fail('Неизвестный риск');
    if (v == null) continue;
    if (!['accepted', 'resolved'].includes(v)) fail('Отметка: accepted (риск принят) или resolved (решено)');
    out[k] = v;
  }
  return out;
}

// ─── Агент связи с поставщиком: запрос КП на трёх языках по шаблону ───
// Без ИИ технические требования не переводятся: они вставляются как есть, поэтому в английский/китайский
// запрос лучше добавить модель и ключевые параметры цифрами.
const T = {
  ru: { hi: 'Здравствуйте!', intro: c => `Мы — компания ${c} (Алматы, Казахстан). Участвуем в государственной закупке и просим коммерческое предложение на товар:`,
    item: 'Наименование', model: 'Модель / аналог', qty: 'Количество', specs: 'Технические требования',
    ask: 'Просим указать:', list: ['цену за единицу (EXW или FOB, в USD или CNY)', 'минимальную партию (MOQ)', 'срок производства и отгрузки', 'гарантийный срок', 'сертификаты (CE, ISO, ЕАЭС/ТР ТС)', 'размеры упаковки и вес брутто', 'условия оплаты'],
    end: 'Срок действия предложения — не менее 30 дней. Спасибо!' },
  en: { hi: 'Hello!', intro: c => `We are ${c}, a company from Almaty, Kazakhstan. We are taking part in a government tender and kindly request your quotation for:`,
    item: 'Product', model: 'Model / equivalent', qty: 'Quantity', specs: 'Technical requirements',
    ask: 'Please specify:', list: ['unit price (EXW or FOB, USD or CNY)', 'minimum order quantity (MOQ)', 'production and shipping lead time', 'warranty period', 'certificates (CE, ISO, EAEU/TR CU)', 'package dimensions and gross weight', 'payment terms'],
    end: 'Please keep the offer valid for at least 30 days. Thank you!' },
  zh: { hi: '您好！', intro: c => `我们是哈萨克斯坦阿拉木图的 ${c} 公司。我们正在参加一个政府采购项目，请贵公司为以下产品报价：`,
    item: '产品名称', model: '型号 / 同等产品', qty: '数量', specs: '技术要求',
    ask: '请提供：', list: ['单价（EXW 或 FOB，美元或人民币）', '最小起订量（MOQ）', '生产及发货周期', '保修期', '认证证书（CE、ISO、欧亚经济联盟/TR CU）', '包装尺寸和毛重', '付款条件'],
    end: '报价有效期请不少于30天。谢谢！' },
};

const str = (v, max) => String(v ?? '').trim().slice(0, max);

export function supplierInquiry(input = {}) {
  const company = str(input.company, 120) || 'СУЛТАН TRADE LD';
  const product = str(input.product, 300);
  if (!product) fail('Укажите наименование товара');
  const quantity = input.quantity == null || input.quantity === '' ? '' : str(input.quantity, 40);
  const model = str(input.model, 200);
  const specs = (Array.isArray(input.specs) ? input.specs : []).map(s => str(s, 300)).filter(Boolean).slice(0, 20);
  const texts = {};
  for (const [lang, t] of Object.entries(T)) {
    const rows = [t.hi, '', t.intro(company), '', `${t.item}: ${product}`];
    if (model) rows.push(`${t.model}: ${model}`);
    if (quantity) rows.push(`${t.qty}: ${quantity}`);
    if (specs.length) rows.push('', `${t.specs}:`, ...specs.map(s => `- ${s}`));
    rows.push('', t.ask, ...t.list.map((x, i) => `${i + 1}. ${x}`), '', t.end);
    texts[lang] = rows.join('\n');
  }
  return { texts, note: 'Шаблон без ИИ: технические требования вставлены без перевода. Для китайского поставщика добавьте модель и параметры цифрами.' };
}

// Журнал ответов поставщиков (Китай и не только): что ответили, чтобы перенести в финансы.
export function validateSupplierQuotes(list) {
  if (!Array.isArray(list) || list.length > 30) fail('Не более 30 ответов поставщиков');
  return list.map(q => {
    if (!q || typeof q !== 'object') fail('Некорректный ответ поставщика');
    const supplier = str(q.supplier, 200);
    if (!supplier) fail('Укажите поставщика');
    const currency = str(q.currency, 3).toUpperCase() || 'USD';
    if (!['USD', 'CNY', 'KZT', 'EUR'].includes(currency)) fail('Валюта: USD, CNY, KZT или EUR');
    const optNum = (v, label) => {
      if (v == null || v === '') return null;
      const n = Number(v); if (!Number.isFinite(n) || n < 0) fail(`${label}: нужно число не меньше нуля`);
      return n;
    };
    const status = ['sent', 'replied', 'rejected', 'chosen'].includes(q.status) ? q.status : 'sent';
    const date = str(q.date, 10);
    if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) fail('Дата в формате ГГГГ-ММ-ДД');
    return {
      supplier, contact: str(q.contact, 200), channel: str(q.channel, 40), status, date,
      model: str(q.model, 200), currency, unitPrice: optNum(q.unitPrice, 'Цена'), moq: optNum(q.moq, 'MOQ'),
      leadDays: optNum(q.leadDays, 'Срок'), incoterm: str(q.incoterm, 10).toUpperCase(), note: str(q.note, 1000),
    };
  });
}

// ─── Сводка конвейера: что сделано по каждому из 6 шагов и общий вывод ───
export function tenderPipeline({ report, readiness, legal, quotes = [] }) {
  const check = k => readiness.checks.find(c => c.key === k)?.state;
  const doc = report.document, reqs = doc?.requirements || [];
  const reviewed = reqs.filter(r => r.review.status !== 'unknown').length;
  const failed = reqs.some(r => r.review.status === 'fails');
  const replied = quotes.filter(q => q.status === 'replied' || q.status === 'chosen');
  const profit = report.finance?.results?.netProfit;
  const steps = [
    { key: 'lot', title: 'Лот', state: check('acceptance') === 'problem' ? 'problem' : check('acceptance') === 'documented' ? 'done' : 'todo',
      summary: check('acceptance') === 'problem' ? 'Приём заявок закрыт' : check('acceptance') === 'documented' ? 'Приём заявок открыт' : 'Сверьте срок на портале' },
    { key: 'spec', title: 'Техспецификация', state: !doc ? 'todo' : failed ? 'problem' : reqs.length && reviewed === reqs.length ? 'done' : 'progress',
      summary: !doc ? 'ТЗ не загружено' : `Проверено ${reviewed} из ${reqs.length} требований${failed ? ', есть несоответствия' : ''}` },
    { key: 'match', title: 'Подбор товара', state: check('suppliers') === 'documented' ? 'done' : report.suppliers.length ? 'progress' : 'todo',
      summary: report.suppliers.length ? `Сравнено предложений: ${report.suppliers.length}` : 'Товар ещё не подобран' },
    { key: 'finance', title: 'Финансы', state: check('finance') === 'documented' ? 'done' : check('finance') === 'problem' ? 'problem' : report.finance ? 'progress' : 'todo',
      summary: Number.isFinite(profit) ? `Чистая прибыль: ${Math.round(profit).toLocaleString('ru-RU')} ₸` : 'Расчёт не сохранён' },
    { key: 'supplier', title: 'Поставщик', state: quotes.some(q => q.status === 'chosen') ? 'done' : replied.length ? 'progress' : quotes.length ? 'progress' : 'todo',
      summary: quotes.length ? `Запросов: ${quotes.length}, ответили: ${replied.length}` : 'Запрос КП не отправлен' },
    { key: 'legal', title: 'Юрист', state: legal.verdict === 'stop' ? 'problem' : legal.verdict === 'ok' ? 'done' : legal.verdict === 'check' ? 'progress' : 'todo',
      summary: legal.verdict === 'no_document' ? 'Нужно ТЗ или проект договора' : legal.counts.open ? `Открытых рисков: ${legal.counts.open}` : 'Серьёзных рисков не найдено' },
  ];
  const problems = steps.filter(s => s.state === 'problem');
  // Шаг «лот» — это сами данные закупки; в счётчике проверок его не считаем (в интерфейсе пять вкладок).
  const checks = steps.filter(s => s.key !== 'lot');
  const done = checks.filter(s => s.state === 'done').length;
  const lotOk = steps.find(s => s.key === 'lot')?.state === 'done';
  const verdict = problems.length ? { code: 'no', text: problems.map(s => `${s.title}: ${s.summary.charAt(0).toLowerCase()}${s.summary.slice(1)}`).join('; ') }
    : done === checks.length && lotOk ? { code: 'go', text: 'Можно готовить заявку. Финальное решение за руководителем.' }
    : { code: 'wait', text: `Проверено ${done} из ${checks.length}. Пройдите остальные шаги.` };
  return { steps, verdict, notice: 'Вывод собран по правилам из сохранённых данных. Решение об участии принимает руководитель.' };
}
