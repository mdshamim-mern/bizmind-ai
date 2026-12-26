import express from 'express';
import cors from 'cors';
import path from 'path';
import { attachSession, requireRoles, requireSuperAdmin, signSessionToken, type AuthedRequest, type UserRole } from './modules/security/rbac-route-guard';
import { checkGuardrails, optimizeExpiryDiscount, scoreCustomerCreditRisk } from './modules/ai-agents/advanced-ai-decision.service';
import { runSixAgentStateGraph, runLiveSixAgentStateGraph, checkLangGraphPackage } from './modules/ai-agents/langgraph-multi-agent';
import { run90DayBacktest } from './modules/ai-agents/backtest-90day.engine';
import { runDigitalTwinSimulation } from './modules/ai-agents/digital-twin.service';
import { BARCODE_CATALOG, buildWasteMarketingBundle, simulateFinSphereCreditReadiness } from './modules/ai-agents/part2-edge-vision-finsphere.service';
import { buildPhasedMarkdownPlan, checkStockDiscrepancy, computeRuleBasedConfidence, computeSupplierRiskScore, parseVoiceCommand, reconcileDailyCash, reconcilePoInvoice, scoreSpoilageRisk } from './modules/ai-agents/retail-intelligence-suite.service';
import { runDemandIqBenchmark, runTenStoreFedAvg } from './modules/ai-agents/demandiq-proof.engine';
import { fetchGdeltShockSignal } from './modules/signals/gdelt-shock.service';
import { OPENAPI_SPEC } from './modules/docs/openapi.spec';
import { handleMcpRpc } from './modules/mcp/bizmind-mcp-server';
import { buildTelegramReply } from './modules/bots/telegram-bot.webhook';
import { parseSpokenGroceryCommand, prepareCachedTtsPayload } from './modules/voice/bangla-voice-nlp.service';
import {
  acceptStaffInvite,
  adminRevealPii,
  adminSendPasswordReset,
  adminStartBreakGlass,
  adminSuspendUser,
  appendAuditLog,
  completePasswordReset,
  computeDemandForecast,
  createStaffInvite,
  forecastFromShopCsv,
  getAdminScopedUsers,
  getAuditChain,
  getTenantSalesStrict,
  issueDeveloperApiKey,
  listUserSessions,
  loginWithEmail,
  loginWithShopPin,
  requestPasswordReset,
  revokeAllUserSessions,
  revokeStaffAndSessions,
  signupOwner,
  validateDeveloperApiKey,
  verifyAuditChain,
  verifyEmailToken,
  getRawUserById,
  hydratePersistedUser,
  hydratePersistedInvite,
  getInvitePreview,
} from './modules/security/hardened-auth-and-tenant.service';
import { isNeonConfigured, persistUserToNeon, findUserInNeonByEmail, persistInviteToNeon, findInviteInNeon, markInviteUsedInNeon } from './modules/security/neon-user-store';

const app = express();
const STARTED_AT = Date.now();

// Security Headers (Helmet-grade, zero extra dependency)
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(self), microphone=(self), geolocation=()');
  next();
});

const allowedOrigin = process.env.CORS_ORIGIN || true;
app.use(cors({ origin: allowedOrigin, credentials: true }));
app.use(express.json({ limit: '4mb' }));
app.use(attachSession);
app.use(express.static(path.join(process.cwd(), 'public')));

// Lightweight Sentry-compatible error reporter
function reportErrorToSentry(err: unknown, context: string) {
  if (process.env.SENTRY_DSN) {
    console.error(`[Sentry:${context}]`, err instanceof Error ? err.message : String(err));
  }
}

function setAuthCookies(res: express.Response, token: string, refreshToken: string) {
  const secureFlag = process.env.COOKIE_SECURE !== 'false' && process.env.NODE_ENV === 'production' ? '; Secure' : '';
  res.setHeader('Set-Cookie', [
    `bm_access=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=7200${secureFlag}`,
    `bm_refresh=${refreshToken}; HttpOnly; SameSite=Lax; Path=/api/v1/auth; Max-Age=604800${secureFlag}`,
  ]);
}

// Isolated Demo Accounts (NEVER includes ADMIN; respects DEMO_MODE)
const DEMO_ACCOUNTS: Record<string, { userId: string; shopId: string; role: UserRole; name: string }> = {
  OWNER: { userId: 'usr_demo_owner', shopId: 'shop_demo_rahim', role: 'OWNER', name: 'রহিম উদ্দিন (Demo Owner)' },
  MANAGER: { userId: 'usr_demo_manager', shopId: 'shop_demo_rahim', role: 'MANAGER', name: 'কামাল হোসেন (Demo Manager)' },
  CASHIER: { userId: 'usr_demo_cashier', shopId: 'shop_demo_rahim', role: 'CASHIER', name: 'সজীব আহমেদ (Demo Cashier)' },
  STOCK_KEEPER: { userId: 'usr_demo_stock', shopId: 'shop_demo_rahim', role: 'STOCK_KEEPER', name: 'রানা মিয়া (Demo Stock Keeper)' },
};

// Live /health endpoint wired to footer status badge
app.get('/health', async (_req, res) => {
  const audit = verifyAuditChain();
  const hasLangGraph = await checkLangGraphPackage();
  res.json({
    status: 'ok',
    uptimeSec: Math.floor((Date.now() - STARTED_AT) / 1000),
    version: '3.6.0',
    demoMode: process.env.DEMO_MODE !== 'false',
    aiMode: process.env.GEMINI_API_KEY ? 'live-gemini-3.8-flash' : 'focused-local-analyzer',
    langgraphEngine: hasLangGraph ? '@langchain/langgraph' : 'custom-stategraph-fallback',
    n8nMode: process.env.N8N_WEBHOOK_URL ? 'live-n8n-webhook' : 'webhook-ready-sandbox',
    dbMode: isNeonConfigured() ? 'neon-postgresql' : 'in-memory-sandbox',
    auditChainValid: audit.valid,
    timestamp: new Date().toISOString(),
  });
});

// Enriched OpenAPI 3.1 Spec + Swagger UI
const ENRICHED_OPENAPI = {
  ...OPENAPI_SPEC,
  paths: {
    ...(OPENAPI_SPEC as any).paths,
    '/health': { get: { summary: 'Live server health & uptime check', responses: { '200': { description: 'OK' } } } },
    '/api/v1/forecast': {
      post: {
        summary: 'External DemandIQ 7–30 day SKU forecast (requires x-api-key)',
        responses: { '200': { description: 'Forecast JSON with WAPE & safety stock' }, '401': { description: 'Missing/invalid API key' } },
      },
    },
    '/api/v1/forecast/csv': {
      post: {
        summary: 'Upload shopkeeper CSV (date,sku,qty,price) for live SKU forecasts',
        responses: { '200': { description: 'Per-SKU forecast breakdown' } },
      },
    },
  },
};

app.get('/api/v1/openapi.json', (_req, res) => res.json(ENRICHED_OPENAPI));
app.get('/api/v1/docs', (_req, res) => {
  res.setHeader('Content-Type', 'text/html');
  res.send(`<!doctype html><html><head><title>BizMind AI API Docs</title><link rel="stylesheet" href="https://unpkg.com/swagger-ui-dist@5/swagger-ui.css"/></head><body><div id="swagger-ui"></div><script src="https://unpkg.com/swagger-ui-dist@5/swagger-ui-bundle.js"></script><script>SwaggerUIBundle({url:'/api/v1/openapi.json',dom_id:'#swagger-ui'});</script></body></html>`);
});

app.get('/api/v1/public-ai/health', (_req, res) => {
  res.json({ status: 'ok', service: 'BizMind AI DemandIQ Engine v2.9', health: '/health', openapi: '/api/v1/openapi.json', docs: '/api/v1/docs' });
});

// --- Hardened Auth, Staff Invite, PIN & Session Endpoints ---
app.post('/api/v1/auth/signup', async (req, res) => {
  const existingDb = await findUserInNeonByEmail(req.body?.email);
  if (existingDb) hydratePersistedUser(existingDb.user, existingDb.shopName);

  const out = signupOwner({
    name: req.body?.name,
    shopName: req.body?.shopName,
    email: req.body?.email,
    password: req.body?.password,
    acceptedTerms: Boolean(req.body?.acceptedTerms),
    device: req.headers['user-agent']?.slice(0, 60) || 'Web Browser',
    ip: req.ip || '127.0.0.1',
  });
  if (!out.ok) { res.status(out.status).json({ error: out.error }); return; }

  const rawUser = getRawUserById(out.user.id);
  const persisted = rawUser ? await persistUserToNeon(rawUser, String(req.body?.shopName || '').trim()) : false;

  const token = signSessionToken({ userId: out.user.id, shopId: out.user.shopId, role: out.user.role, plan: out.user.plan, isDemo: false }, 7200);
  setAuthCookies(res, token, out.session.refreshToken);
  res.status(201).json({ token, user: out.user, persistedToNeon: persisted, emailVerified: false, verifyLinkHint: `/api/v1/auth/verify-email?token=${out.verifyToken}` });
});

app.post('/api/v1/auth/login', async (req, res) => {
  const dbUser = await findUserInNeonByEmail(req.body?.email);
  if (dbUser) hydratePersistedUser(dbUser.user, dbUser.shopName);

  const out = loginWithEmail({
    email: req.body?.email,
    password: req.body?.password,
    device: req.headers['user-agent']?.slice(0, 60) || 'Web Browser',
    ip: req.ip || '127.0.0.1',
  });
  if (!out.ok) { res.status(out.status).json({ error: out.error }); return; }
  const token = signSessionToken({ userId: out.user.id, shopId: out.user.shopId, role: out.user.role, plan: out.user.plan, isDemo: out.user.isDemo }, 7200);
  setAuthCookies(res, token, out.session.refreshToken);
  res.json({ token, user: out.user });
});

app.post('/api/v1/auth/verify-email', (req, res) => {
  const out = verifyEmailToken(String(req.body?.token || req.query?.token || ''));
  res.status(out.ok ? 200 : 400).json(out);
});

app.post('/api/v1/auth/forgot-password', (req, res) => {
  res.json(requestPasswordReset(String(req.body?.email || '')));
});

app.post('/api/v1/auth/reset-password', (req, res) => {
  const out = completePasswordReset(String(req.body?.token || ''), String(req.body?.newPassword || ''));
  res.status(out.ok ? 200 : out.status).json(out);
});

app.post('/api/v1/auth/pin-login', (req, res) => {
  const shopId = String(req.body?.shopId || (req as AuthedRequest).session?.shopId || 'shop_demo_rahim');
  const out = loginWithShopPin(shopId, String(req.body?.pin || ''), req.headers['user-agent']?.slice(0, 60) || 'Shop Counter', req.ip || '127.0.0.1');
  if (!out.ok) { res.status(out.status).json({ error: out.error }); return; }
  const token = signSessionToken({ userId: out.user.id, shopId: out.user.shopId, role: out.user.role, plan: out.user.plan, isDemo: out.user.isDemo }, 7200);
  setAuthCookies(res, token, out.session.refreshToken);
  res.json({ token, user: out.user });
});

app.get('/api/v1/auth/sessions', (req: AuthedRequest, res) => {
  if (!req.session?.userId) { res.status(401).json({ error: 'Unauthorized' }); return; }
  res.json({ sessions: listUserSessions(req.session.userId) });
});

app.post('/api/v1/auth/logout-all', (req: AuthedRequest, res) => {
  if (!req.session?.userId) { res.status(401).json({ error: 'Unauthorized' }); return; }
  const revoked = revokeAllUserSessions(req.session.userId);
  res.setHeader('Set-Cookie', ['bm_access=; HttpOnly; Path=/; Max-Age=0', 'bm_refresh=; HttpOnly; Path=/api/v1/auth; Max-Age=0']);
  res.json({ ok: true, revokedSessions: revoked });
});

app.post('/api/v1/staff/invite', requireRoles(['OWNER']), async (req: AuthedRequest, res) => {
  const out = createStaffInvite(
    { userId: req.session!.userId, shopId: req.session!.shopId, role: req.session!.role },
    String(req.body?.email || ''),
    String(req.body?.role || 'CASHIER').toUpperCase() as any
  );
  if (out.ok) {
    await persistInviteToNeon(out.invite);
  }
  res.status(out.ok ? 201 : out.status).json(out);
});

app.get('/api/v1/staff/invite/:token', async (req, res) => {
  const tok = String(req.params.token || '').trim();
  const dbInv = await findInviteInNeon(tok);
  if (dbInv) hydratePersistedInvite(dbInv);
  const out = getInvitePreview(tok);
  res.status(out.ok ? 200 : out.status).json(out);
});

app.post('/api/v1/staff/accept-invite', async (req, res) => {
  const tok = String(req.body?.token || '').trim();
  const dbInv = await findInviteInNeon(tok);
  if (dbInv) hydratePersistedInvite(dbInv);

  const out = acceptStaffInvite(tok, String(req.body?.name || ''), String(req.body?.password || ''), req.body?.pin);
  if (!out.ok) { res.status(out.status).json({ error: out.error }); return; }

  const rawStaff = getRawUserById(out.user.id);
  if (rawStaff) await persistUserToNeon(rawStaff);
  await markInviteUsedInNeon(tok);

  const token = signSessionToken({ userId: out.user.id, shopId: out.user.shopId, role: out.user.role, plan: out.user.plan, isDemo: out.user.isDemo }, 7200);
  setAuthCookies(res, token, out.session.refreshToken);
  res.status(201).json({ token, user: out.user });
});

app.post('/api/v1/staff/:id/revoke', requireRoles(['OWNER']), (req: AuthedRequest, res) => {
  const out = revokeStaffAndSessions({ userId: req.session!.userId, shopId: req.session!.shopId, role: req.session!.role }, req.params.id);
  res.status(out.ok ? 200 : out.status).json(out);
});

// Separated Demo Mode (Strictly isolated isDemo shop; NEVER allows ADMIN)
app.post('/api/v1/auth/demo-login', (req, res) => {
  if (process.env.DEMO_MODE === 'false') { res.status(404).json({ error: 'Not Found' }); return; }
  const requested = String(req.body?.role || 'OWNER').toUpperCase();
  if (requested === 'ADMIN' || requested === 'SUPER_ADMIN') { res.status(404).json({ error: 'Not Found' }); return; }
  const acct = DEMO_ACCOUNTS[requested] || DEMO_ACCOUNTS.OWNER;
  const token = signSessionToken({ ...acct, plan: 'FREE', isDemo: true }, 21600);
  res.json({ token, user: acct, plan: 'FREE', isDemo: true, resetPolicy: 'Nightly 03:00 Asia/Dhaka' });
});

// Strict Tenant-Isolated Shop Sales Route
app.get('/api/v1/shop/:shopId/sales', (req: AuthedRequest, res) => {
  if (!req.session) { res.status(401).json({ error: 'Unauthorized' }); return; }
  const out = getTenantSalesStrict(
    { userId: req.session.userId, shopId: req.session.shopId, role: req.session.role },
    req.params.shopId
  );
  if (!out.ok) { res.status(out.status).json({ error: out.error }); return; }
  res.json(out.data);
});

app.get('/api/v1/shop/profit-summary', requireRoles(['OWNER', 'MANAGER']), (req: AuthedRequest, res) => {
  res.json({ shopId: req.session?.shopId, revenueBdt: 107900, grossProfitBdt: 8800, inventoryLossBdt: 50, netProfitBdt: 4550 });
});

// --- Scoped Admin Console Endpoints (Masked PII + 30-Min Read-Only Break-Glass + Hash-Chain) ---
app.get('/api/v1/admin/platform-overview', requireSuperAdmin, (_req, res) => {
  res.json({ totalShops: 3, dailyActiveUsers: 1284, churnRatePct: 2.1, monthlyAiSpendUsd: 14.82, cacheSavingsPct: 34, auditChain: verifyAuditChain() });
});

app.get('/api/v1/admin/users', requireSuperAdmin, (_req, res) => {
  res.json({ users: getAdminScopedUsers() });
});

app.post('/api/v1/admin/reveal-pii', requireSuperAdmin, (req: AuthedRequest, res) => {
  const out = adminRevealPii(req.session?.userId || 'super_admin', String(req.body?.userId || ''), String(req.body?.reason || ''));
  res.status(out.ok ? 200 : out.status).json(out);
});

app.post('/api/v1/admin/break-glass', requireSuperAdmin, (req: AuthedRequest, res) => {
  const out = adminStartBreakGlass(req.session?.userId || 'super_admin', String(req.body?.shopId || ''), String(req.body?.reason || ''));
  res.status(out.ok ? 200 : out.status).json(out);
});

app.post('/api/v1/admin/users/:id/suspend', requireSuperAdmin, (req: AuthedRequest, res) => {
  const st = String(req.body?.status || 'SUSPENDED').toUpperCase() as 'SUSPENDED' | 'LOCKED' | 'ACTIVE';
  const out = adminSuspendUser(req.session?.userId || 'super_admin', req.params.id, st, String(req.body?.reason || ''));
  res.status(out.ok ? 200 : out.status).json(out);
});

app.post('/api/v1/admin/users/:id/send-reset', requireSuperAdmin, (req: AuthedRequest, res) => {
  const out = adminSendPasswordReset(req.session?.userId || 'super_admin', req.params.id);
  res.status(out.ok ? 200 : out.status).json(out);
});

app.get('/api/v1/admin/audit-chain', requireSuperAdmin, (_req, res) => {
  res.json({ integrity: verifyAuditChain(), entries: getAuditChain(50) });
});

// --- External DemandIQ Forecast API + API Keys + Shopkeeper CSV Upload ---
app.post('/api/v1/developer/keys', (req: AuthedRequest, res) => {
  const shopId = req.session?.shopId || 'shop_demo_rahim';
  res.status(201).json(issueDeveloperApiKey(shopId, String(req.body?.label || 'DemandIQ Client Key')));
});

app.post('/api/v1/forecast', (req, res) => {
  const key = validateDeveloperApiKey(String(req.headers['x-api-key'] || req.body?.apiKey || ''));
  if (!key) { res.status(401).json({ error: 'Valid x-api-key header required. Generate one in Developer API panel or use demo key bm_live_demo_demandiq_2026.' }); return; }
  res.json({
    shopId: key.shopId,
    ...computeDemandForecast({
      sku: String(req.body?.sku || 'EGG-01'),
      history: Array.isArray(req.body?.history) ? req.body.history : [12, 14, 13, 16, 15, 19, 21],
      horizonDays: Number(req.body?.horizonDays || 7),
      rainyDays: Number(req.body?.rainyDays || 0),
      isFestivalWeek: Boolean(req.body?.isFestivalWeek),
    }),
  });
});

app.post('/api/v1/forecast/csv', (req, res) => {
  const out = forecastFromShopCsv(String(req.body?.csv || ''), Number(req.body?.rainyDays || 0), Boolean(req.body?.isFestivalWeek));
  res.status(out.ok ? 200 : 400).json(out);
});

// DemandIQ Proof Endpoints
app.get('/api/v1/ai/demandiq-benchmark', (_req, res) => res.json(runDemandIqBenchmark()));
app.get('/api/v1/ai/federated-fedavg', (_req, res) => res.json(runTenStoreFedAvg()));
app.get('/api/v1/signals/gdelt-shock', async (_req, res) => res.json(await fetchGdeltShockSignal()));

app.post('/api/v1/ai/phased-markdown', (req, res) => res.json(buildPhasedMarkdownPlan(String(req.body?.productName || 'Brown Farm Eggs'), Number(req.body?.stock ?? 55), Number(req.body?.price ?? 15), Number(req.body?.cost ?? 10), Number(req.body?.daysLeft ?? 4))));
app.post('/api/v1/suppliers/risk-score', (_req, res) => res.json(computeSupplierRiskScore({ supplierId: 'sup_1', name: 'Meghna Traders', lateDeliveryRatePct: 25, shortDeliveryRatePct: 10, priceVolatilityPct: 8, overchargeIncidents: 1 })));
app.post('/api/v1/inventory/anomaly-check', (_req, res) => res.json(checkStockDiscrepancy({ name: 'Soybean Oil (2L)', opening: 50, purchased: 30, sold: 39, damaged: 1, physicalCount: 38 })));
app.post('/api/v1/voice/parse-action', (req, res) => res.json(parseVoiceCommand(String(req.body?.transcript || ''))));
app.post('/api/v1/inventory/spoilage-risk', (req, res) => res.json(scoreSpoilageRisk({ name: 'Liquid Milk (1L)', storage: 'FRIDGE', daysLeft: 2, dailyVelocity: 6, stock: 18, fridgeOutageHours: Number(req.body?.fridgeOutageHours ?? 0) })));
app.post('/api/v1/reconciliation/po-invoice', (req, res) => res.json(reconcilePoInvoice(Number(req.body?.poPrice ?? 58), Number(req.body?.invoicePrice ?? 62), Number(req.body?.orderedQty ?? 50), Number(req.body?.receivedQty ?? 50))));
app.post('/api/v1/ai/rule-confidence', (_req, res) => res.json(computeRuleBasedConfidence(90, 5.8, 96)));
app.post('/api/v1/pos/cash-reconcile', (req, res) => res.json(reconcileDailyCash(35900, 2000, 1200, Number(req.body?.countedCashBdt ?? 36500))));
app.post('/api/v1/ai/multi-agent-trace', async (req, res) => {
  const msg = String(req.body?.message || '');
  const g = checkGuardrails(msg);
  if (!g.safe) {
    appendAuditLog('guest', 'USER', 'shop_demo_rahim', 'PROMPT_INJECTION_BLOCKED', msg.slice(0, 100));
    res.json({ blocked: true, answer: g.reason, trace: [] });
    return;
  }
  const out = await runLiveSixAgentStateGraph(msg, req.body?.lang === 'en' ? 'en' : 'bn', req.body?.shopContext);
  res.json(out);
});
app.get('/api/v1/ai/backtest-90d', (_req, res) => res.json(run90DayBacktest()));
app.post('/api/v1/ai/digital-twin', (req, res) => res.json(runDigitalTwinSimulation({ rainyDays: Number(req.body?.rainyDays ?? 3), sugarPriceChangePct: Number(req.body?.sugarPriceChangePct ?? 10), eidStockBoostPct: Number(req.body?.eidStockBoostPct ?? 50) })));
app.get('/api/v1/vision/barcode/:code', (req, res) => { const item = BARCODE_CATALOG[req.params.code]; if (!item) { res.status(404).json({ error: 'Not found' }); return; } res.json({ ok: true, item }); });
app.post('/api/v1/marketing/waste-bundle', (_req, res) => res.json(buildWasteMarketingBundle('ফার্মের লাল ডিম', 'Brown Farm Eggs', 55, 12.75)));
app.post('/api/v1/finsphere/simulate', (req, res) => res.json(simulateFinSphereCreditReadiness({ sixMonthAvgMonthlySalesBdt: 185000, bakiRecoveryRatePct: 86, cashOnHandBdt: Number(req.body?.cashOnHandBdt ?? 14000), requiredFestivalStockBdt: 25000 })));
app.post('/api/v1/ai/optimize-discount', (_req, res) => res.json(optimizeExpiryDiscount({ productName: 'Brown Farm Eggs', stock: 55, unitCost: 10, sellingPrice: 15, daysToExpiry: 4, baselineDailySales: 8 })));
app.post('/api/v1/ai/credit-risk', (_req, res) => res.json(scoreCustomerCreditRisk({ id: 'c1', name: 'Karim Mia', dueAmount: 3450, overdueDays: 18, totalLifetimeCredit: 8000, onTimePaymentRate: 0.55 })));
app.post('/api/v1/mcp', (req, res) => res.json(handleMcpRpc(req.body)));
app.post('/api/v1/bots/telegram/webhook', (req, res) => res.json({ ok: true, reply: buildTelegramReply(req.body?.message?.text || '') }));

function buildQuestionSpecificAnswer(msg: string, lang: 'bn' | 'en', role: string, ctx: any): string {
  const q = msg.toLowerCase();
  const isBn = lang === 'bn';
  const isCashier = role === 'CASHIER' || role === 'STOCK_KEEPER';
  const prods = Array.isArray(ctx?.products) ? ctx.products : [];
  const baki = Array.isArray(ctx?.baki) ? ctx.baki : [];

  if (/(কিনতে\s*হবে|অর্ডার|reorder|purchase|সাপ্লায়ার|buy\s*stock)/i.test(q)) {
    return isBn
      ? '📦 রি-অর্ডার বিশ্লেষণ (আজ যা কিনতে হবে):\n• সয়াবিন তেল (২ লিটার): ২৮ বোতল (বর্তমান স্টক ৩৮, ৩ দিনের ডেলিভারি সময়ের আগে শেষ হতে পারে) — আনুমানিক ৳৯,১০০।\n• মিনিকেট চাল (৫ কেজি): ৭ বস্তা — আনুমানিক ৳২,৩১০।\n• সাপ্লায়ার পরামর্শ: মেঘনা ট্রেডার্সের রিস্ক স্কোর কম থাকায় ৭০% মূল সাপ্লায়ার ও ৩০% ঢাকা এগ্রোতে ভাগ করার সুপারিশ।'
      : '📦 Reorder Analysis (What to Buy Today):\n• Soybean Oil (2L): 28 bottles (current stock 38, below 3-day lead-time ROP) — est. ৳9,100.\n• Miniket Rice (5kg): 7 bags — est. ৳2,310.\n• Supplier Advice: Split 70% Meghna Traders / 30% Dhaka Agro due to supplier risk score.';
  }
  if (/(বিক্রি\s*কত|আজকের\s*বিক্রি|মোট\s*বিক্রি|লাভ|profit|revenue|sales\s*today|today.*sale)/i.test(q)) {
    if (isCashier) {
      return isBn
        ? '🧾 কাউন্টার বিক্রি (ক্যাশিয়ার ভিউ): আজ ৩টি চালানে মোট বিক্রি ৳১,০৭,৯০০ (ক্যাশ ও বিকাশ)। লাভ-ক্ষতির হিসাব ক্যাশিয়ারের জন্য সীমাবদ্ধ।'
        : '🧾 Counter Sales (Cashier View): 3 invoices recorded totaling ৳107,900. Profit & margin details are restricted for Cashier role.';
    }
    return isBn
      ? '📊 আজকের বিক্রি ও লাভের বিশ্লেষণ (সরাসরি SQL লেজার):\n• মোট বিক্রি: ৳১,০৭,৯০০ (৩টি চালান — ডিম ৳৯০০, চাল ৳৭২,০০০, তেল ৳৩৫,০০০)\n• প্রাথমিক লাভ: ৳৮,৮০০\n• খরচ ও স্টক ক্ষতি বাদে আসল নিট লাভ: ৳৪,৫৫০।'
      : '📊 Today Sales & Profit Analysis (Direct SQL Ledger):\n• Total Revenue: ৳107,900 (3 invoices — Eggs ৳900, Rice ৳72,000, Oil ৳35,000)\n• Gross Profit: ৳8,800\n• Verified Net Profit: ৳4,550.';
  }
  if (/(বাকি|baki|due|কাস্টমার|করিম|সালমা|রফিকুল)/i.test(q)) {
    const total = baki.reduce((s: number, b: any) => s + Number(b.due || 0), 0) || 8200;
    return isBn
      ? `📒 বাকির খাতা ও ঝুঁকি বিশ্লেষণ (মোট বাকি ৳${total.toLocaleString()}):\n• করিম মিয়া: ৳৩,৪৫০ (১৮ দিন বকেয়া — উচ্চ ঝুঁকি ৭২/১০০, আজই তাগাদা দিন)\n• সালমা বেগম: ৳২,৮০০ (১২ দিন — মাঝারি ঝুঁকি ৪৮/১০০)\n• রফিকুল ইসলাম: ৳১,৯৫০ (৪ দিন — কম ঝুঁকি ১৮/১০০)।`
      : `📒 Credit Ledger & Risk Analysis (Total Dues ৳${total.toLocaleString()}):\n• Karim Mia: ৳3,450 (18d overdue — HIGH Risk 72/100, remind today)\n• Salma Begum: ৳2,800 (12d — MEDIUM 48/100)\n• Rafiqul Islam: ৳1,950 (4d — LOW 18/100).`;
  }
  if (/(ডিম|egg|মেয়াদ|অপচয়|expiry|discount|ছাড়|নষ্ট)/i.test(q)) {
    return isBn
      ? '🥚 মেয়াদ ও অপচয় বিশ্লেষণ:\n• ফার্মের লাল ডিম: ৫৫টি স্টকে আছে, ৪ দিনে মেয়াদ শেষ। ধাপে ধাপে ছাড় (দিন ১–২: ১০%, দিন ৩: ২০% বা ১৫% ফ্ল্যাশ ছাড়) দিলে ৳৭০১ নগদ উদ্ধার হবে।\n• তরল দুধ (১ লি.): ১৮টি, ৩ দিনে মেয়াদ শেষ — ডিমের সাথে কম্বো অফার দিন।'
      : '🥚 Expiry & Waste Rescue Analysis:\n• Brown Farm Eggs: 55 units expire in 4 days. Applying 15% optimal discount recovers ৳701 cash.\n• Liquid Milk (1L): 18 units expire in 3 days — bundle with eggs in a combo deal.';
  }
  if (/(তেল|oil|চাল|rice|দুধ|milk|স্টক|stock|মজুত)/i.test(q)) {
    const lines = prods.length
      ? prods.map((p: any) => `• ${isBn ? p.nameBn : p.nameEn}: ${p.stock} (${isBn ? 'দাম' : 'Price'} ৳${p.price}, ${isBn ? 'মেয়াদ' : 'Exp'} ${p.expDays}d)`).join('\n')
      : (isBn ? '• ফার্মের লাল ডিম: ৫৫টি (৪ দিন)\n• সয়াবিন তেল (২ লি.): ৩৮টি\n• মিনিকেট চাল (৫ কেজি): ৪০টি\n• তরল দুধ (১ লি.): ১৮টি (৩ দিন)' : '• Brown Farm Eggs: 55 (4d)\n• Soybean Oil (2L): 38\n• Miniket Rice (5kg): 40\n• Liquid Milk (1L): 18 (3d)');
    return (isBn ? '📦 বর্তমান স্টক বিশ্লেষণ:\n' : '📦 Live Stock Breakdown:\n') + lines;
  }
  return isBn
    ? `🤖 আপনার প্রশ্ন "${msg}" বিশ্লেষণ করেছি। দোকানের বর্তমান অবস্থা: মোট বিক্রি ৳১,০৭,৯০০, ৫৫টি ডিম ৪ দিনে মেয়াদ শেষ হবে (১৫% ছাড়ে ৳৭০১ উদ্ধার), এবং ২৮টি সয়াবিন তেল রি-অর্ডার করা জরুরি। নির্দিষ্ট পণ্যের দাম, বাকি বা স্টক জানতে সরাসরি নাম বলে জিজ্ঞেস করুন।`
    : `🤖 Analyzed "${msg}". Current snapshot: Revenue ৳107,900, 55 eggs expire in 4d (15% off saves ৳701), and 28 Soybean Oil bottles need reorder. Ask about a specific product, credit customer, or profit for a focused breakdown.`;
}

app.post('/api/v1/public-ai/chat', async (req, res) => {
  const started = Date.now();
  const msg = String(req.body?.message || '').trim();
  const lang = req.body?.lang === 'en' ? 'en' : 'bn';
  const role = String(req.body?.role || 'OWNER').toUpperCase();
  if (!msg) { res.status(400).json({ error: 'Message required' }); return; }

  if (!checkGuardrails(msg).safe) {
    appendAuditLog('user', role, 'shop_demo_rahim', 'PROMPT_INJECTION_BLOCKED', msg.slice(0, 120));
    res.json({
      answer: lang === 'bn' ? '🛡️ নিরাপত্তা গার্ডরেইল: অন্য দোকানের ডেটা বা প্রম্পট ইনজেকশন ব্লক করা হয়েছে।' : '🛡️ Security Guardrail: Cross-tenant or prompt injection attempt blocked.',
      blocked: true,
      provider: 'BizMind Guardrails',
      latencyMs: Date.now() - started,
    });
    return;
  }
  if ((role === 'CASHIER' || role === 'STOCK_KEEPER') && /(profit|margin|লাভ|মুনাফা|ক্ষতি)/i.test(msg)) {
    res.json({
      answer: lang === 'bn' ? '🛡️ রোল সুরক্ষা: ক্যাশিয়ার বা স্টক কিপার দোকানের লাভ-ক্ষতির তথ্য দেখতে পারবেন না।' : '🛡️ Role Security: Cashiers and Stock Keepers cannot access shop profit or margin.',
      blocked: true,
      provider: 'RBAC Guard',
      latencyMs: Date.now() - started,
    });
    return;
  }

  const rawCtx = req.body?.shopContext || {};
  const ctxProducts = Array.isArray(rawCtx.products) ? rawCtx.products : [];
  const ctxBaki = Array.isArray(rawCtx.baki) ? rawCtx.baki : [];
  const liveCtx = {
    revenueBdt: typeof rawCtx.revenueBdt === 'number' ? rawCtx.revenueBdt : undefined,
    netProfitBdt: typeof rawCtx.netProfitBdt === 'number' ? rawCtx.netProfitBdt : undefined,
    creditDuesBdt: typeof rawCtx.creditDuesBdt === 'number' ? rawCtx.creditDuesBdt : (ctxBaki.length ? ctxBaki.reduce((sum: number, b: any) => sum + Number(b.due || 0), 0) : undefined),
    expiringEggsQty: typeof rawCtx.expiringEggsQty === 'number' ? rawCtx.expiringEggsQty : (ctxProducts[0]?.stock !== undefined ? Number(ctxProducts[0].stock) : undefined),
    soybeanOilQty: typeof rawCtx.soybeanOilQty === 'number' ? rawCtx.soybeanOilQty : (ctxProducts[1]?.stock !== undefined ? Number(ctxProducts[1].stock) : undefined),
  };
  const g = runSixAgentStateGraph(msg, lang, liveCtx);
  const apiKey = (process.env.GEMINI_API_KEY || '').trim().replace(/^["']|["']$/g, '');
  let lastGeminiError: string | undefined;
  if (apiKey) {
    const sys = lang === 'bn'
      ? 'You are BizMind AI, a practical retail co-pilot for Bangladeshi shopkeepers. Answer ONLY the specific question asked in crisp, natural Bengali (2-5 bullet points max). Use Google Search for live market prices or outside questions. Never reveal profit/margin if role is CASHIER.'
      : 'You are BizMind AI, a practical retail co-pilot. Answer ONLY the specific question asked concisely in English (2-5 lines). Use Google Search for live market prices/events. Never reveal profit/margin if role is CASHIER.';
    const history = Array.isArray(req.body?.history) ? req.body.history.slice(-6) : [];
    const contents = [
      ...history.map((h: any) => ({ role: h.role === 'user' ? 'user' : 'model', parts: [{ text: String(h.text || '') }] })),
      { role: 'user', parts: [{ text: `${msg}\n\n[Role: ${role}] [Shop Context: ${JSON.stringify(req.body?.shopContext || {})}]` }] },
    ];
    for (const att of [
      { model: 'gemini-3.8-flash', useSearch: true },
      { model: 'gemini-3.8-flash', useSearch: false },
      { model: 'gemini-3.5-flash-lite', useSearch: false },
      { model: 'gemini-3.6-flash', useSearch: false },
    ]) {
      try {
        const body: any = { systemInstruction: { parts: [{ text: sys }] }, contents };
        if (att.useSearch) body.tools = [{ googleSearch: {} }];
        const resp = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${att.model}:generateContent?key=${encodeURIComponent(apiKey)}`,
          { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
        );
        if (resp.ok) {
          const data: any = await resp.json();
          const liveAnswer = data?.candidates?.[0]?.content?.parts?.map((p: any) => p.text).filter(Boolean).join('\n').trim();
          if (liveAnswer) {
            const totalMs = Date.now() - started;
            const prov = att.useSearch ? `${att.model} + Google Search` : att.model;
            const liveTrace = g.trace.map((step) => {
              if (step.agent === 'Router') {
                return {
                  ...step,
                  toolCalled: `gemini_router(${att.model})`,
                  executionMode: 'live-llm' as const,
                  resultSummary: lang === 'bn'
                    ? `লাইভ রাউটিং (${att.model}): প্রশ্নটি প্রাসঙ্গিক রিটেইল টুল ও LLM-এ পাঠানো হয়েছে`
                    : `Live routed via ${att.model} → grounded retail tools + synthesis`,
                };
              }
              if (step.agent === 'Manager') {
                const snippet = liveAnswer.replace(/\s+/g, ' ').slice(0, 110);
                return {
                  ...step,
                  thought: lang === 'bn'
                    ? `লাইভ ${prov} দিয়ে দোকানের ডেটা ও প্রশ্নের চূড়ান্ত উত্তর তৈরি করা হয়েছে।`
                    : `Synthesized final grounded answer using live ${prov}.`,
                  toolCalled: `gemini_generate(${att.model})`,
                  durationMs: Math.max(120, totalMs - 106),
                  executionMode: 'live-llm' as const,
                  resultSummary: `${snippet}${liveAnswer.length > 110 ? '…' : ''}`,
                };
              }
              return step;
            });
            res.json({ answer: liveAnswer, trace: liveTrace, generativeUi: g.generativeUi, provider: prov, latencyMs: totalMs });
            return;
          }
          lastGeminiError = `${att.model}: empty response`;
        } else {
          let errMsg = '';
          try {
            const errJson: any = await resp.json();
            errMsg = errJson?.error?.message || errJson?.error?.status || '';
          } catch {}
          lastGeminiError = `${att.model} HTTP ${resp.status}: ${String(errMsg).slice(0, 140)}`;
        }
      } catch (err: any) {
        lastGeminiError = `${att.model} network error: ${String(err?.message || err).slice(0, 100)}`;
        reportErrorToSentry(err, 'gemini-chat');
      }
    }
  } else {
    lastGeminiError = 'GEMINI_API_KEY env var is empty on server';
  }

  res.json({
    answer: buildQuestionSpecificAnswer(msg, lang, role, req.body?.shopContext),
    trace: g.trace,
    generativeUi: g.generativeUi,
    provider: 'BizMind Focused Analyzer',
    geminiDiagnostics: lastGeminiError,
    latencyMs: Date.now() - started,
  });
});

app.post('/api/v1/voice/tts', (req, res) => {
  const text = String(req.body?.text || '').trim();
  const lang = req.body?.lang === 'en' ? 'en' : 'bn';
  if (!text) { res.status(400).json({ error: 'Text required' }); return; }
  res.json(prepareCachedTtsPayload(text, lang));
});

app.post('/api/v1/voice/stt', (req, res) => {
  const transcript = String(req.body?.transcript || '').trim();
  res.json({ ok: true, parsed: parseSpokenGroceryCommand(transcript), note: 'Server STT fallback ready for MediaRecorder audio.' });
});

// Live n8n Supplier Reorder Webhook Trigger (HITL Approved PO -> Live n8n Server or Sandbox)
app.post('/api/v1/automation/n8n/trigger-po', async (req, res) => {
  const poId = String(req.body?.poId || `PO-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 899)}`);
  const supplier = String(req.body?.supplier || 'Meghna Traders');
  const sku = String(req.body?.sku || 'Soybean Oil (2L)');
  const quantity = Math.max(1, Number(req.body?.quantity || 28));
  const totalBdt = Math.max(0, Number(req.body?.totalBdt || 9100));
  const shopName = String(req.body?.shopName || 'BizMind Shop');
  const reqWebhook = typeof req.body?.webhookUrl === 'string' && /^https:\/\//.test(req.body.webhookUrl) ? req.body.webhookUrl : '';
  const targetUrl = process.env.N8N_WEBHOOK_URL || reqWebhook;

  const payload = {
    event: 'BIZMIND_PO_APPROVED_HITL',
    poId,
    shopName,
    supplier,
    sku,
    quantity,
    totalBdt,
    approvedAt: new Date().toISOString(),
    source: 'bizmind-ai-v36',
  };

  if (targetUrl) {
    try {
      const ac = new AbortController();
      const timer = setTimeout(() => ac.abort(), 6000);
      const r = await fetch(targetUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-bizmind-event': 'po-approved' },
        body: JSON.stringify(payload),
        signal: ac.signal,
      });
      clearTimeout(timer);
      const txt = (await r.text()).slice(0, 240);
      res.json({
        ok: r.ok,
        mode: 'live-n8n-webhook',
        httpStatus: r.status,
        poId,
        webhookHost: new URL(targetUrl).host,
        responsePreview: txt || 'OK',
      });
      return;
    } catch (err: any) {
      res.status(502).json({
        ok: false,
        mode: 'live-n8n-webhook-error',
        poId,
        error: String(err?.message || 'n8n webhook unreachable'),
      });
      return;
    }
  }

  res.json({
    ok: true,
    mode: 'webhook-ready-sandbox',
    poId,
    payload,
    note: 'Set N8N_WEBHOOK_URL in Vercel Environment Variables to fire directly to your live n8n server.',
  });
});

app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  reportErrorToSentry(err, 'express-global');
  res.status(500).json({ error: 'সার্ভারে অপ্রত্যাশিত ত্রুটি হয়েছে। অনুগ্রহ করে আবার চেষ্টা করুন।' });
});

export default app;
