import {financeScenarios} from './finance-scenarios.js';
import {whatsappPreparation} from '../messaging/whatsapp/service.js';
import {validateDraft} from '../messaging/whatsapp/domain.js';
import {financialPortfolio} from './portfolio.js';
import {createOneCOData,parseODataMetadata} from './onec/odata.js';
import {oneCStatus,oneCPackage} from './onec/exchange.js';
import {readFile} from 'node:fs/promises';
import {tenderReadiness} from './readiness.js';
import {supplierInquiry} from './agents.js';
import {reportWorkbook,reportsWorkbook} from './report.js';
import {createDocumentAI} from './ai.js';
import {compareSuppliers,calculateExtendedRating,supplierSources} from './suppliers.js';
import { runDocumentExtraction } from './document-jobs.js';
import { calculateFinance } from './finance.js';
import { uiSource } from './compat.js';
import express from 'express';
import { LOT_STATUSES, LOT_STATUS_LABELS } from './service.js';
import { DIRECTIONS } from './directions.js';

// Подключение: app.use(createTendersRouter({...})). Все маршруты — под /api/tenders.
// Доступ: вошедший пользователь, чья почта есть в TENDERS_ALLOWED_EMAILS, либо заголовок x-sync-secret (для администрирования).
// Если список пустой и секрета нет — раздел закрыт для всех (безопасное значение по умолчанию).
export function createTendersRouter({ whatsapp=null, onec=createOneCOData(), scheduler=null, service, requireAuth, rateLimit, syncSecret, allowedEmails = [], searchCatalog = null, ai = createDocumentAI() }) {
  const r = express.Router();
  let extracting = false;
  let exporting = false;
  const allow = new Set(allowedEmails.map(e => e.trim().toLowerCase()).filter(Boolean));
  const isSecret = req => Boolean(syncSecret) && req.headers['x-sync-secret'] === syncSecret;

  const gate = (req, res, next) => {
    if (isSecret(req)) { req.tenderAdmin = true; req.user = req.user || { id: null }; return next(); }
    requireAuth(req, res, () => {
      const email = String(req.user?.email || '').toLowerCase();
      if (!allow.size || !allow.has(email)) return res.status(403).json({ error: 'Раздел тендеров недоступен для этого аккаунта', code: 'TENDERS_FORBIDDEN' });
      next();
    });
  };
  const wrap = fn => async (req, res) => {
    try { await fn(req, res); }
    catch (e) {
      const status = e.status || ({ NOT_CONNECTED: 409, BAD_FORMAT: 400, AUTH: 502, UPSTREAM: 502, UNAVAILABLE: 503 })[e.code] || 500;
      if (status >= 500) console.error('❌ Tenders:', e.message);
      res.status(status).json({ error: e.status || e.code ? e.message : 'Внутренняя ошибка раздела тендеров', code: e.code });
    }
  };
  const rl = rateLimit({ windowMs: 60000, max: 120 });
  const big = express.json({ limit: '10mb' });
  const uid = req => req.user?.id || null;

  r.use('/api/tenders', (_req,res,next)=>{res.set('Cache-Control','no-store');next();}, rl);
  // ВАЖНО: глобальный парсер на сервере ограничен 200kb. Для импорта файла используем отдельный лимит (см. server.js).
  r.get('/api/tenders/automation', gate, wrap(async (_req,res)=>res.json(scheduler?scheduler.status():{state:'not_configured',message:'Планировщик не подключён к этому серверу.'})));
  r.get('/api/tenders/access', gate, wrap(async (req, res) => res.json({ allowed: true, admin: !!req.tenderAdmin })));
  r.get('/api/tenders/supplier-sources', gate, wrap(async (_req,res)=>res.json({sources:supplierSources(Boolean(searchCatalog))})));
  r.get('/api/tenders/suppliers/search', gate, wrap(async (req,res)=>{
    const q=String(req.query.q||'').trim();
    if(q.length<2||q.length>80)return res.status(400).json({error:'Введите модель или артикул от 2 до 80 символов'});
    if(!searchCatalog)return res.status(409).json({error:'Каталог не подключён'});
    res.json({items:await searchCatalog(q),priceKind:'catalog_reference',notice:'Цены каталога не подтверждают закупочную себестоимость, наличие и соответствие.'});
  }));
  r.post('/api/tenders/suppliers/compare', gate, wrap(async (req,res)=>res.json(compareSuppliers(req.body))));
  r.post('/api/tenders/rating/calculate', gate, wrap(async (req,res)=>res.json(calculateExtendedRating(req.body))));
  r.get('/api/tenders/capabilities', gate, wrap(async (_req,res)=>res.json({ai:ai.status()})));
  r.get('/api/tenders/meta', gate, wrap(async (req, res) => res.json({
    directions: DIRECTIONS.map(d => ({ id: d.id, ru: d.ru, kk: d.kk })),
    statuses: LOT_STATUSES.map(s => ({ id: s, ru: LOT_STATUS_LABELS.ru[s], kk: LOT_STATUS_LABELS.kk[s] })),
  })));
  r.get('/api/tenders/dashboard', gate, wrap(async (req, res) => res.json(await service.dashboard(uid(req)))));
  r.get('/api/tenders/sources', gate, wrap(async (req, res) => res.json({ sources: await service.sources() })));
  r.get('/api/tenders/sync-log', gate, wrap(async (req, res) => res.json({ log: (await service.sources()).map(s => ({ source: s.id, last_sync_at: s.last_sync_at, last_success_at: s.last_success_at, last_error: s.last_error })) })));
  r.get('/api/tenders/settings', gate, wrap(async (req, res) => res.json(await service.getScoringConfig())));
  r.put('/api/tenders/settings', gate, express.json({ limit: '50kb' }), wrap(async (req, res) => {
    const cfg = await service.saveScoring(req.body); res.json({ config: cfg, ...(await service.rescore()) });
  }));
  r.post('/api/tenders/sync/:source', gate, wrap(async (req, res) => {
    if (req.params.source === 'portal-file') return res.status(400).json({ error: 'Для этого источника используйте POST /api/tenders/import' });
    res.json(await service.sync(req.params.source));
  }));
  // Проверка подключения к официальному API: один маленький запрос с этого сервера, токен не возвращается.
  r.post('/api/tenders/sources/:source/check', gate, wrap(async (req, res) => res.json(await service.checkSource(req.params.source))));
  r.post('/api/tenders/import', gate, big, wrap(async (req, res) => res.json(await service.sync('portal-file', req.body))));
  r.get('/api/tenders', gate, wrap(async (req, res) => res.json(await service.list(uid(req), req.query))));
  // Aliases required by the React UI in main. Keep before /:id.
  r.get('/api/tenders/connection', gate, wrap(async (_req,res)=>res.json({demo:false, sources:(await service.sources()).map(uiSource)})));
  r.get('/api/tenders/sync-runs', gate, wrap(async (_req,res)=>res.json(await service.syncRuns())));
  r.post('/api/tenders/sync', gate, express.json({limit:'20kb'}), wrap(async (req,res)=> {
    if (!req.body?.source || req.body.source === 'portal-file') return res.status(400).json({error:'Укажите источник синхронизации'});
    res.json(await service.sync(req.body.source));
  }));
  r.patch('/api/tenders/:id', gate, express.json({limit:'20kb'}), wrap(async (req,res)=> {
    const patch = req.body;
    if (!patch || !Object.keys(patch).length || Object.keys(patch).some(k=>!['favorite','workflow'].includes(k)) ||
      ('favorite' in patch && typeof patch.favorite !== 'boolean') ||
      ('workflow' in patch && !['new','analysis','interesting','preparing','participating','won','lost','rejected'].includes(patch.workflow)))
      return res.status(400).json({error:'Некорректный статус или избранное'});
    if (!(await service.get(uid(req),req.params.id))) return res.status(404).json({error:'Лот не найден'});
    if ('favorite' in patch && !uid(req)) return res.status(400).json({error:'Войдите в аккаунт'});
    if ('workflow' in patch) await service.setWorkState(uid(req),req.params.id,{status:patch.workflow==='analysis'?'review':patch.workflow});
    if ('favorite' in patch) await service.setFavorite(uid(req),req.params.id,patch.favorite);
    res.json(await service.get(uid(req),req.params.id));
  }));
  r.post('/api/tenders/import/preview', gate, big, wrap(async (req,res)=>res.json(await service.previewImport(req.body))));
  r.post('/api/tenders/finance/scenarios', gate, wrap(async (req,res)=>res.json(financeScenarios(req.body))));
  r.post('/api/tenders/finance/calculate', gate, wrap(async (req,res)=>res.json(calculateFinance(req.body))));
  r.post('/api/tenders/:id/documents/extract', gate, big, wrap(async (req,res)=> {
    if(extracting)return res.status(429).json({error:'Другой документ уже обрабатывается. Повторите позже.'});
    if(!(await service.get(uid(req),req.params.id)))return res.status(404).json({error:'Лот не найден'});
    extracting=true;try{const document={...await runDocumentExtraction(req.body),ai:ai.status()};const saved=await service.documentWorkspace.save(uid(req),req.params.id,document);res.json({...document,...saved});}finally{extracting=false;}
  }));
  r.get('/api/tenders/whatsapp/status', gate, wrap(async (_req,res)=>res.json(whatsapp?await whatsapp.status():whatsappPreparation())));
  r.post('/api/tenders/whatsapp/drafts/preview', gate, wrap(async (req,res)=>{
    if(!uid(req))return res.status(401).json({error:'Нужен вход сотрудника'});
    res.json({draft:validateDraft(req.body),queued:false,sent:false,notice:'Только проверка черновика. Отправка и сохранение не выполнялись.'});
  }));
  r.post('/api/tenders/whatsapp/drafts', gate, wrap(async (req,res)=>{
    if(!whatsapp)return res.status(409).json({error:'Подключение WhatsApp отложено'});
    res.json(await whatsapp.draft(req.body?.draft,uid(req),req.body?.idempotencyKey));
  }));
  r.post('/api/tenders/whatsapp/drafts/:draftId/approve', gate, wrap(async (req,res)=>{
    if(!whatsapp)return res.status(409).json({error:'Подключение WhatsApp отложено'});
    res.json(await whatsapp.approve(req.params.draftId,uid(req)));
  }));
  r.get('/api/tenders/team-notes/status', gate, wrap(async (_req,res)=>res.json(service.teamNotesStatus())));
  r.get('/api/tenders/board', gate, wrap(async (req,res)=>res.json(await service.board(uid(req),req.query))));
  r.put('/api/tenders/:id/note', gate, express.json({limit:'20kb'}), wrap(async(req,res)=>res.json(await service.setTeamNote(uid(req),req.params.id,req.body))));
  r.get('/api/tenders/portfolio', gate, wrap(async (req,res)=>{const reports=await service.listReport(uid(req),req.query,{allowEmpty:true});res.json(financialPortfolio(reports,{evaluatedAt:reports[0]?.generatedAt}));}));
  r.get('/api/tenders/onec/connection', gate, wrap(async (_req,res)=>res.json(onec.status())));
  r.post('/api/tenders/onec/metadata/preview', gate, express.json({limit:'2mb'}), wrap(async (req,res)=>{
    if(!uid(req))return res.status(401).json({error:'Нужен вход сотрудника'});
    if(typeof req.body?.xml!=='string')return res.status(400).json({error:'Нужен XML-файл метаданных OData.'});
    try{res.json({...parseODataMetadata(req.body.xml),origin:'file',postingEnabled:false});}
    catch{return res.status(400).json({error:'Файл не является поддерживаемыми метаданными OData (UTF-8, до 1 МБ, без DTD).'});}
  }));
  r.post('/api/tenders/onec/probe', gate, wrap(async (req,res)=>res.json(await onec.probe(uid(req)))));
  r.get('/api/tenders/onec/status', gate, wrap(async (_req,res)=>res.json(oneCStatus())));
  r.get('/api/tenders/onec/schema.json', gate, wrap(async (_req,res)=>{
    res.set('Content-Disposition','attachment; filename="sultan-trade-1c.schema.json"');res.json(JSON.parse(await readFile(new URL('./onec/package.schema.json',import.meta.url),'utf8')));
  }));
  r.get('/api/tenders/onec/reader.bsl', gate, wrap(async (_req,res)=>{
    res.set('Content-Disposition','attachment; filename="SultanTradePreparation.bsl"');res.type('text/plain').send(await readFile(new URL('./onec/reader.bsl',import.meta.url),'utf8'));
  }));
  r.get('/api/tenders/onec/package.json', gate, wrap(async (req,res)=>{
    if(exporting)return res.status(429).json({error:'Другой отчёт формируется. Повторите позже.'});
    exporting=true;try{
      const reports=await service.listReport(uid(req),req.query);
      res.set('Content-Disposition','attachment; filename="sultan-trade-1c-preparation.json"');res.json(oneCPackage(reports,{preparedByUserId:uid(req)}));
    }finally{exporting=false;}
  }));
  r.get('/api/tenders/report.xlsx', gate, wrap(async (req,res)=>{
    if(exporting)return res.status(429).json({error:'Другой отчёт формируется. Повторите позже.'});
    exporting=true;try{
      const reports=await service.listReport(uid(req),req.query),buffer=await reportsWorkbook(reports);
      res.set('Content-Type','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.set('Content-Disposition','attachment; filename="tenders-report.xlsx"');res.send(Buffer.from(buffer));
    }finally{exporting=false;}
  }));
  r.get('/api/tenders/:id/documents', gate, wrap(async (req,res)=>res.json({...await service.documentWorkspace.get(uid(req),req.params.id),ai:ai.status()})));
  r.put('/api/tenders/:id/documents/review', gate, wrap(async (req,res)=>res.json(await service.documentWorkspace.review(uid(req),req.params.id,req.body?.sha256,req.body?.revision,req.body?.rows))));
  r.post('/api/tenders/:id/documents/use-imported', gate, wrap(async (req,res)=>res.json(await service.documentWorkspace.useImported(uid(req),req.params.id,req.body?.sha256))));
  r.post('/api/tenders/:id/documents/analyze', gate, wrap(async (req,res)=>{
    if(req.body?.consent!==true)return res.status(400).json({error:'Подтвердите отправку текста в OpenAI'});
    const saved=await service.documentWorkspace.get(uid(req),req.params.id);
    if(!saved.document||saved.document.sha256!==req.body.sha256||saved.revision!==req.body.revision)return res.status(409).json({error:'Документ изменился. Обновите карточку.'});
    const document=await ai.analyze(saved.document,uid(req));
    res.json(await service.documentWorkspace.save(uid(req),req.params.id,document,{expectedSha:req.body.sha256,expectedRevision:req.body.revision}));
  }));
  r.post('/api/tenders/:id/documents/requirements', gate, wrap(async (req,res)=>res.json(await service.transferDocumentRequirements(uid(req),req.params.id,req.body||{}))));
  r.get('/api/tenders/:id/legal', gate, wrap(async (req,res)=>res.json(await service.legal(uid(req),req.params.id))));
  r.get('/api/tenders/:id/pipeline', gate, wrap(async (req,res)=>res.json(await service.pipeline(uid(req),req.params.id))));
  r.post('/api/tenders/supplier-inquiry', gate, express.json({limit:'50kb'}), wrap(async (req,res)=>res.json(supplierInquiry(req.body||{}))));
  r.get('/api/tenders/:id/readiness', gate, wrap(async (req,res)=>res.json(tenderReadiness(await service.report(uid(req),req.params.id)))));
  r.get('/api/tenders/:id/report.json', gate, wrap(async (req,res)=>res.json(await service.report(uid(req),req.params.id))));
  r.get('/api/tenders/:id/report.xlsx', gate, wrap(async (req,res)=>{
    if(exporting)return res.status(429).json({error:'Другой отчёт формируется. Повторите позже.'});
    exporting=true;try{
      const report=await service.report(uid(req),req.params.id),buffer=await reportWorkbook(report);
      const name='tender-report-'+String(req.params.id).replace(/[^a-zA-Z0-9_-]/g,'').slice(0,80)+'.xlsx';
      res.set('Content-Type','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.set('Content-Disposition','attachment; filename="'+name+'"');res.send(Buffer.from(buffer));
    }finally{exporting=false;}
  }));
  r.get('/api/tenders/:id/workspace', gate, wrap(async (req,res)=>res.json(await service.getWorkspace(uid(req),req.params.id))));
  r.put('/api/tenders/:id/workspace', gate, wrap(async (req,res)=>res.json(await service.saveWorkspace(uid(req),req.params.id,req.body || {}))));
  r.get('/api/tenders/:id/history', gate, wrap(async (req, res) => res.json(await service.history(req.params.id))));
  r.get('/api/tenders/:id', gate, wrap(async (req, res) => {
    const l = await service.get(uid(req), req.params.id);
    return l ? res.json(l) : res.status(404).json({ error: 'Лот не найден' });
  }));
  r.put('/api/tenders/:id/favorite', gate, wrap(async (req, res) => {
    if (!uid(req)) return res.status(400).json({ error: 'Избранное доступно только вошедшему пользователю' });
    res.json(await service.setFavorite(uid(req), req.params.id, true));
  }));
  r.delete('/api/tenders/:id/favorite', gate, wrap(async (req, res) => {
    if (!uid(req)) return res.status(400).json({ error: 'Избранное доступно только вошедшему пользователю' });
    res.json(await service.setFavorite(uid(req), req.params.id, false));
  }));
  r.put('/api/tenders/:id/state', gate, express.json({ limit: '20kb' }), wrap(async (req, res) => res.json(await service.setWorkState(uid(req), req.params.id, req.body || {}))));
  return r;
}
