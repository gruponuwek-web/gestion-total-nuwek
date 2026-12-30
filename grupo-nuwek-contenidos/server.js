// Grupo Nuwek — servidor del CRM con conexiones OAuth estilo Metricool.
import express from 'express';
import path from 'node:path';
import crypto from 'node:crypto';
import { config, ROOT } from './src/config.js';
import * as uploads from './src/uploads.js';
import * as store from './src/db.js';
import { sign, verify, randomToken, safeEqual } from './src/crypto.js';
import { providers, byId, publicInfo, isAvailable } from './src/providers/index.js';
import * as engine from './src/engine.js';
import { networksOf, logKey } from './src/posts.js';
import { startScheduler } from './src/scheduler.js';
import { demoConsentPage, resultPage, popupResultPage, legalPage } from './src/pages.js';
import fs from 'node:fs';
import { DATA_DIR } from './src/config.js';
import * as shares from './src/shares.js';
import * as reports from './src/reports.js';
import * as explorer from './src/explorer.js';
import { catalog } from './src/metrics.js';
import { uid } from './src/crypto.js';
import { startTunnel, restartTunnel, tunnelMode, tunnelStatus } from './src/tunnel.js';
import * as settings from './src/settings.js';
import { phoneTopic, phoneTopicUrl, sendPhoneNotice } from './src/notify-phone.js';
import * as inbox from './src/inbox.js';
import { bestTimes } from './src/best-times.js';
import { avatarFile } from './src/avatars.js';
import { PRESETS as calcPresets } from './src/calc.js';
import { connectionPermissions } from './src/permissions.js';
import * as live from './src/live.js';
import { staticGzip, jsonGzip, sendGz } from './src/gzip.js';

store.load();
settings.loadSettings();
const db = () => store.get();
const APP_VERSION = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version;
if (tunnelMode() && !config.appPassword) {
  console.error('\n  ✖ Activaste el túnel (el panel quedará en internet) pero falta APP_PASSWORD en .env.\n    Escribe una contraseña en APP_PASSWORD= y vuelve a abrir el sistema.\n');
  process.exit(2);
}
if (config.production && !config.appPassword) {
  console.error('\n  ✖ Falta APP_PASSWORD. En internet el panel necesita contraseña: agrégala en las variables de entorno y vuelve a desplegar.\n');
  process.exit(1);
}
const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

// ---------- cabeceras de seguridad
app.use((req, res, next) => {
  res.set({ 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin', 'X-Frame-Options': 'SAMEORIGIN' });
  next();
});

// Webhook de Meta necesita el cuerpo crudo para validar la firma
const rawMeta = express.raw({ type: '*/*', limit: '2mb' });
app.use((req, res, next) => (req.path === '/webhooks/meta' && req.method === 'POST' ? rawMeta(req, res, next) : next()));
const rawUpload = express.raw({ type: () => true, limit: '100mb' }); // por envío; lo más pesado llega en partes (src/uploads.js)
const rawRestore = express.raw({ type: () => true, limit: '1gb' });
app.use((req, res, next) => (req.path === '/api/admin/restore' && req.method === 'POST' ? rawRestore(req, res, next) : next()));
app.use((req, res, next) => ((req.path === '/api/uploads' || /^\/api\/public\/share\/[^/]+\/upload$/.test(req.path)) && req.method === 'POST' ? rawUpload(req, res, next) : next()));
app.use(express.json({ limit: '80mb' })); // acepta cuerpos comprimidos (gzip) del panel
app.use(jsonGzip);
app.use(express.urlencoded({ extended: false }));

// ---------- sesión simple (contraseña del panel)
const COOKIE = 'nuwek_session';
function readCookie(req, name) {
  const raw = req.headers.cookie || '';
  const m = raw.split(';').map(s => s.trim()).find(s => s.startsWith(name + '='));
  return m ? decodeURIComponent(m.slice(name.length + 1)) : null;
}
const isAuthed = (req) => !config.appPassword || !!verify(readCookie(req, COOKIE));
function requireAuth(req, res, next) {
  if (isAuthed(req)) return next();
  res.status(401).json({ error: 'Inicia sesión para continuar.' });
}
const attempts = new Map();
const ah = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

app.get('/api/me', (req, res) => res.json({
  authRequired: !!config.appPassword, authed: isAuthed(req), demoMode: config.demoMode, production: config.production, version: APP_VERSION, tunnel: tunnelStatus(),
  publicUrl: config.publicUrl, appName: config.appName, timezone: config.timezone, syncHour: config.syncHour,
}));

app.post('/api/login', (req, res) => {
  const ip = req.ip; const a = attempts.get(ip) || { n: 0, t: Date.now() };
  if (Date.now() - a.t > 15 * 60000) { a.n = 0; a.t = Date.now(); }
  if (a.n >= 10) return res.status(429).json({ error: 'Demasiados intentos. Espera 15 minutos.' });
  if (!config.appPassword || safeEqual(req.body?.password || '', config.appPassword)) {
    attempts.delete(ip);
    const token = sign({ exp: Date.now() + 30 * 86400000 });
    res.set('Set-Cookie', `${COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${30 * 86400}${req.secure ? '; Secure' : ''}`);
    return res.json({ ok: true });
  }
  a.n++; attempts.set(ip, a);
  res.status(401).json({ error: 'Contraseña incorrecta.' });
});
// ---------- ajustes desde el panel (sin editar .env)
const sessionCookie = (req) => `${COOKIE}=${encodeURIComponent(sign({ exp: Date.now() + 30 * 86400000 }))}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${30 * 86400}${req.secure ? '; Secure' : ''}`;
function settingsPayload() {
  const redirect = Object.fromEntries(providers.map(p => [p.id, `${config.publicUrl}/oauth/callback/${p.id}`]));
  const localUris = Object.fromEntries(['meta', 'whatsapp', 'google_ads', 'youtube', 'ga4'].map(id => [id, engine.localRedirect(id)]));
  return { fields: settings.publicSettings(), tunnel: tunnelStatus(), publicUrl: config.publicUrl, redirectUris: redirect, localRedirectUris: localUris, demoMode: config.demoMode,
    phone: { topic: phoneTopic(), url: phoneTopicUrl() },
    providers: providers.map(p => ({ id: p.id, name: p.name, configured: p.configured(), setup: p.setup })) };
}
app.get('/api/settings', requireAuth, (req, res) => res.json(settingsPayload()));
app.put('/api/settings', requireAuth, ah(async (req, res) => {
  const v = req.body?.values || {};
  const pick = (k, cur) => (typeof v[k] === 'string' ? (/^•+/.test(v[k].trim()) ? cur : v[k].trim()) : cur);
  const willPassword = pick('APP_PASSWORD', config.appPassword);
  const willTunnel = pick('TUNNEL_TOKEN', config.tunnel.token) || pick('TUNNEL', config.tunnel.mode) === 'quick';
  if (willTunnel && !willPassword) return res.status(400).json({ error: 'Antes de publicar el panel en internet, define una contraseña.' });
  if (typeof v.APP_PASSWORD === 'string' && v.APP_PASSWORD.trim() && !/^•+/.test(v.APP_PASSWORD.trim()) && v.APP_PASSWORD.trim().length < 8) return res.status(400).json({ error: 'La contraseña debe tener al menos 8 caracteres.' });
  if (typeof v.PUBLIC_URL === 'string' && v.PUBLIC_URL.trim() && !/^https?:\/\/[^\s/]+$/i.test(v.PUBLIC_URL.trim().replace(/\/$/, ''))) return res.status(400).json({ error: 'La dirección debe verse así: https://panel.tuagencia.com' });
  const hadPassword = !!config.appPassword;
  const changed = settings.updateSettings(v);
  if (changed.some(k => ['TUNNEL', 'TUNNEL_TOKEN', 'PUBLIC_URL'].includes(k))) await restartTunnel().catch(e => console.error('[tunnel]', e.message));
  if (changed.includes('APP_PASSWORD') && config.appPassword) res.set('Set-Cookie', sessionCookie(req)); // quien la cambió sigue dentro
  res.json({ ok: true, changed, passwordAdded: !hadPassword && !!config.appPassword, ...settingsPayload() });
}));
app.post('/api/settings/test/meta', requireAuth, ah(async (req, res) => res.json(await settings.testMeta())));
app.post('/api/settings/test/notify', requireAuth, ah(async (req, res) => {
  const url = config.publicUrl;
  const r = await sendPhoneNotice({ title: `${config.appName}: aviso de prueba`, message: `Así te llegará la dirección nueva cuando la computadora se reinicie.\nDirección actual: ${url}`, click: /^https:/.test(url) ? url : '', tags: 'white_check_mark' });
  res.status(r.ok ? 200 : 502).json(r.ok ? { ok: true } : { error: 'No se pudo enviar el aviso: ' + r.error });
}));

app.post('/api/logout', (req, res) => { res.set('Set-Cookie', `${COOKIE}=; Path=/; Max-Age=0`); res.json({ ok: true }); });

// ---------- estado del CRM (lo que antes vivía en localStorage)
app.get('/api/state', requireAuth, (req, res) => res.json({ state: db().state, version: db().stateVersion, updatedAt: db().stateUpdatedAt }));
app.put('/api/state', requireAuth, (req, res) => {
  const { state, baseVersion } = req.body || {};
  if (!state || !Array.isArray(state.clients)) return res.status(400).json({ error: 'Estado inválido' });
  let mergedOps = null;
  if (typeof baseVersion === 'number' && baseVersion !== db().stateVersion && !req.query.force) {
    mergedOps = shares.mergeIfOnlyClientOps(state, baseVersion);
    if (!mergedOps) return res.status(409).json({ error: 'Otra persona del equipo guardó cambios. Se cargó la versión más reciente.', state: db().state, version: db().stateVersion });
  }
  db().state = state; db().stateVersion++; db().stateUpdatedAt = Date.now();
  store.save();
  live.stateChanged(db().stateVersion, { kind: 'team' });
  res.json({ ok: true, version: db().stateVersion, mergedOps });
});
// ---------- tiempo real
app.get('/api/live', requireAuth, (req, res) => live.panelStream(req, res));
app.get('/api/public/share/:token/live', (req, res) => {
  const s = shares.findShare(req.params.token);
  if (!s) return res.status(404).end();
  live.shareStream(req, res, s.clientId);
});

// ---------- proveedores y conexiones
app.get('/api/providers', requireAuth, (req, res) => res.json(providers.map(publicInfo)));

app.get('/api/connections', requireAuth, (req, res) => {
  const list = db().connections.filter(c => !req.query.clientId || c.clientId === req.query.clientId);
  res.json(list.map(engine.publicConnection));
});

app.patch('/api/connections/:id/assets', requireAuth, (req, res) => {
  const conn = db().connections.find(c => c.id === req.params.id);
  if (!conn) return res.status(404).json({ error: 'No existe' });
  const sel = new Set(req.body?.selected || []);
  conn.assets.forEach(a => { a.selected = sel.has(a.id); });
  if (conn.status === 'needs_selection' && sel.size) { conn.status = 'active'; conn.statusMsg = ''; }
  if (!sel.size) { conn.status = 'needs_selection'; conn.statusMsg = 'Elige qué cuentas pertenecen a este cliente.'; }
  conn.autoMatched = [];
  store.save();
  if (sel.size && req.body?.sync) engine.quickThenFullSync(conn.id);
  res.json(engine.publicConnection(conn));
});

app.get('/api/authorized-accounts', requireAuth, (req, res) => res.json(engine.authorizedAccounts()));
app.post('/api/clients/:clientId/connections/reuse', requireAuth, (req, res) => {
  try { res.json(engine.publicConnection(engine.reuseConnection(req.body?.fromConnectionId, req.params.clientId, req.body?.selected))); }
  catch (e) { res.status(400).json({ error: e.message }); }
});
// Asignación rápida: una cuenta autorizada, varias páginas → varios clientes de una vez
app.post('/api/connections/:id/assign', requireAuth, (req, res) => {
  const map = req.body?.assignments || {}; const out = [];
  const byClient = {};
  for (const [assetId, clientId] of Object.entries(map)) if (clientId) (byClient[clientId] ||= []).push(assetId);
  try { for (const [clientId, ids] of Object.entries(byClient)) out.push(engine.publicConnection(engine.reuseConnection(req.params.id, clientId, ids))); res.json(out); }
  catch (e) { res.status(400).json({ error: e.message }); }
});
app.post('/api/connections/:id/sync', requireAuth, ah(async (req, res) => {
  const r = await engine.syncConnection(req.params.id).catch(e => ({ ok: false, error: e.message }));
  const conn = db().connections.find(c => c.id === req.params.id);
  res.json({ ...r, connection: conn ? engine.publicConnection(conn) : null });
}));
app.post('/api/connections/:id/check', requireAuth, ah(async (req, res) => {
  const conn = db().connections.find(c => c.id === req.params.id);
  if (!conn) return res.status(404).json({ error: 'No existe' });
  await engine.checkHealth(conn);
  res.json(engine.publicConnection(conn));
}));
// Importar guiones/fichas desde un link de Google Docs (el documento debe estar compartido con "cualquiera con el enlace")
const GDOCS = process.env.GDOCS_BASE || 'https://docs.google.com'; // GDOCS_BASE solo se usa en las pruebas
app.get('/api/import/gdoc', requireAuth, ah(async (req, res) => {
  const src = String(req.query.url || '');
  const m = src.match(/docs\.google\.com\/document\/(?:u\/\d+\/)?d\/(e\/)?([a-zA-Z0-9_-]{20,})/); // "e/": publicado en la web
  const tab = (src.match(/[?&#]tab=(t\.[a-z0-9]+)/i) || [])[1];
  if (!m) return res.status(400).json({ error: 'Pega el link de un documento de Google Docs (docs.google.com/document/d/…).' });
  try {
    const r = await fetch(m[1] ? `${GDOCS}/document/d/e/${m[2]}/pub` : `${GDOCS}/document/d/${m[2]}/export?format=html${tab ? `&tab=${tab}` : ''}`, { redirect: 'follow', signal: AbortSignal.timeout(60000) });
    const html = r.ok ? await r.text() : '';
    if (!r.ok || /accounts\.google\.com|ServiceLogin/.test(r.url) || !/<table|<p/i.test(html)) return res.status(403).json({ error: 'No pude abrir el documento. En Google Docs pulsa Compartir → "Cualquier persona con el enlace" (lector) y vuelve a intentar.' });
    const cd = r.headers.get('content-disposition') || ''; let title = '';
    try { title = decodeURIComponent((cd.match(/filename\*=UTF-8''([^;]+)/i) || [])[1] || '') || (cd.match(/filename="([^"]+)"/i) || [])[1] || (html.match(/<title>([^<]*)<\/title>/i) || [])[1] || ''; } catch { /* sin título */ }
    res.json({ html: html.slice(0, 5_000_000), title: title.replace(/\.html$/i, '').slice(0, 160) });
  } catch (e) { res.status(502).json({ error: 'No hay conexión con Google Docs en este momento. Copia y pega el contenido.' }); }
}));
app.get('/api/connections/:id/permissions', requireAuth, ah(async (req, res) => {
  try { res.json(await connectionPermissions(req.params.id)); } catch (e) { res.status(e.status || 400).json({ error: e.message }); }
}));
app.post('/api/connections/token/:provider', requireAuth, ah(async (req, res) => {
  const { clientId, token, wabaId } = req.body || {};
  const conn = await engine.connectWithToken(req.params.provider, String(clientId || ''), { token, wabaId });
  res.json({ ok: true, connection: engine.publicConnection(conn) });
}));
app.delete('/api/connections/:id', requireAuth, ah(async (req, res) => res.json({ ok: await engine.removeConnection(req.params.id) })));

app.post('/api/clients/:clientId/sync', requireAuth, ah(async (req, res) => {
  const results = await engine.syncClient(req.params.clientId);
  res.json({ results, analytics: engine.buildAnalytics(req.params.clientId) });
}));
app.get('/api/clients/:clientId/analytics', requireAuth, (req, res) => res.json(engine.buildAnalytics(req.params.clientId)));

// ---------- links de conexión para el cliente (sin cuenta ni contraseña)
app.get('/api/clients/:clientId/invites', requireAuth, (req, res) => {
  res.json(db().invites.filter(i => i.clientId === req.params.clientId && i.expiresAt > Date.now()).map(i => ({ ...i, url: `${config.publicUrl}/connect/${i.token}` })));
});
app.post('/api/clients/:clientId/invites', requireAuth, (req, res) => {
  const days = Math.min(90, Math.max(1, Number(req.body?.days) || 14));
  const inv = { token: randomToken(18), clientId: req.params.clientId, providers: req.body?.providers || null, createdAt: Date.now(), expiresAt: Date.now() + days * 86400000 };
  db().invites.push(inv); store.save();
  res.json({ ...inv, url: `${config.publicUrl}/connect/${inv.token}` });
});
app.delete('/api/invites/:token', requireAuth, (req, res) => {
  db().invites = db().invites.filter(i => i.token !== req.params.token); store.save(); res.json({ ok: true });
});

const findInvite = (token) => db().invites.find(i => i.token === token && i.expiresAt > Date.now());
app.get('/api/public/invite/:token', (req, res) => {
  const inv = findInvite(req.params.token);
  if (!inv) return res.status(404).json({ error: 'Este link expiró o no es válido. Pide uno nuevo a tu agencia.' });
  const conns = db().connections.filter(c => c.clientId === inv.clientId);
  res.json({
    clientName: engine.clientName(inv.clientId), agency: config.appName, expiresAt: inv.expiresAt,
    providers: providers.filter(p => isAvailable(p) && (!inv.providers || inv.providers.includes(p.id))).map(p => {
      const info = publicInfo(p);
      const c = conns.filter(x => x.provider === p.id);
      return { id: info.id, name: info.name, icon: info.icon, color: info.color, description: info.description, permissions: info.permissions, demo: info.demo, connected: c.map(x => ({ account: x.account?.name, status: x.status })) };
    }),
  });
});

// ---------- notificaciones, salud y publicación
app.get('/api/notifications', requireAuth, (req, res) => res.json(db().notifications.slice(0, 50)));
app.post('/api/notifications/read', requireAuth, (req, res) => {
  const ids = new Set(req.body?.ids || []);
  db().notifications.forEach(n => { if (!ids.size || ids.has(n.id)) n.read = true; });
  store.save(); res.json({ ok: true });
});
app.get('/api/health', requireAuth, (req, res) => {
  const conns = db().connections;
  const count = (s) => conns.filter(c => c.status === s).length;
  res.json({ total: conns.length, active: count('active'), expiring: count('expiring'), needsReauth: count('needs_reauth'), needsSelection: count('needs_selection'), lastDailySync: db().meta.lastDailySync, log: db().syncLog.slice(0, 30) });
});
app.get('/api/publish-log', requireAuth, (req, res) => {
  const out = {};
  for (const [id, e] of Object.entries(db().publishLog)) if (!req.query.clientId || e.clientId === req.query.clientId) out[id] = e;
  res.json(out);
});
app.post('/api/clients/:clientId/posts/:postId/publish', requireAuth, ah(async (req, res) => {
  const client = db().state?.clients?.find(c => c.id === req.params.clientId);
  const post = req.body?.post || client?.parrilla?.find(p => p.id === req.params.postId);
  if (!post) return res.status(404).json({ error: 'Post no encontrado. Guarda la parrilla primero.' });
  const full = { ...post, id: req.params.postId };
  if (req.body?.network) return res.json({ [req.body.network]: await engine.publishPost(req.params.clientId, full, req.body.network) });
  res.json(await engine.publishAll(req.params.clientId, full, { onlyPending: req.body?.onlyPending !== false }));
}));


// ---------- catálogo de métricas y reporte para el cliente
app.get('/api/catalog', requireAuth, (req, res) => res.json({ ...catalog(), calcPresets: calcPresets, defaults: { organic: shares.DEFAULT_ORGANIC, paidColumns: shares.DEFAULT_PAID_COLUMNS }, briefFields: shares.BRIEF_FIELDS }));
app.get('/api/clients/:clientId/report-preview', requireAuth, (req, res) => {
  const r = shares.buildClientReport(req.params.clientId);
  if (!r) return res.status(404).json({ error: 'Cliente no encontrado (guarda el panel primero).' });
  res.json(r);
});

// ---------- respaldo y migración (de tu computadora a la nube, o entre servidores)
// No incluye conexiones ni tokens: se cifran con la llave de cada servidor. Tras restaurar, se reconecta Meta una vez.
const BACKUP_KEYS = ['state', 'stateVersion', 'stateUpdatedAt', 'invites', 'notifications', 'publishLog', 'shares', 'stateEvents', 'uploads', 'reports'];
app.get('/api/admin/backup', requireAuth, (req, res) => {
  const withFiles = req.query.files !== '0';
  res.set('Content-Type', 'application/json; charset=utf-8');
  res.attachment(`respaldo-grupo-nuwek-${new Date().toISOString().slice(0, 10)}${withFiles ? '' : '-sin-archivos'}.json`);
  const data = Object.fromEntries(BACKUP_KEYS.map(k => [k, db()[k]]));
  res.write(`{"format":"tsm-backup","v":1,"createdAt":${Date.now()},"appVersion":${JSON.stringify(APP_VERSION)},"db":${JSON.stringify(data)},"files":{`);
  let first = true;
  if (withFiles) for (const meta of Object.values(db().uploads || {})) {
    const full = path.join(UPLOAD_DIR, meta.file); if (!fs.existsSync(full)) continue;
    res.write(`${first ? '' : ','}${JSON.stringify(meta.file)}:"${fs.readFileSync(full).toString('base64')}"`); first = false;
  }
  res.end('}}');
});
app.post('/api/admin/restore', requireAuth, (req, res) => {
  let b;
  try { b = JSON.parse(Buffer.isBuffer(req.body) ? req.body.toString('utf8') : '{}'); } catch { return res.status(400).json({ error: 'El archivo no es un respaldo válido.' }); }
  if (b?.format !== 'tsm-backup' || !b.db || !Array.isArray(b.db.state?.clients)) return res.status(400).json({ error: 'El archivo no es un respaldo de Grupo Nuwek.' });
  let files = 0;
  for (const [name, data] of Object.entries(b.files || {})) {
    if (!/^f_[a-zA-Z0-9]+\.[a-z0-9]+$/.test(name) || typeof data !== 'string') continue;
    fs.writeFileSync(path.join(UPLOAD_DIR, name), Buffer.from(data, 'base64')); files++;
  }
  for (const k of BACKUP_KEYS) if (b.db[k] !== undefined) db()[k] = b.db[k];
  db().stateVersion = Math.max(Number(b.db.stateVersion) || 0, 0) + 1;
  store.save(true);
  exploreCache.clear(); adsCache.clear();
  engine.notify(`Se restauró un respaldo: ${b.db.state.clients.length} cliente(s), ${files} archivo(s).`, 'success');
  res.json({ ok: true, clients: b.db.state.clients.length, files, reports: (b.db.reports || []).length });
});

// ---------- archivos (artes finales, assets del Content Manager)
const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });
const INLINE_TYPES = /^(image\/|video\/|audio\/|application\/pdf)/;
// Versiones ligeras de cada imagen (miniatura y web) que crea el navegador al subir: el panel y los
// links muestran esas y el original queda para descargar y publicar.
function attachVariant(meta, q) {
  const parent = q.variantOf && db().uploads?.[String(q.variantOf)];
  const kind = ['thumb', 'web', 'poster'].includes(q.kind) ? q.kind : null;
  if (!parent || !kind) return;
  meta.variantOf = parent.id; meta.kind = kind;
  (parent.variants ||= {})[kind] = `/files/${meta.file}`;
}
// Arreglo v1.8.1: las portadas automáticas de video de la v1.8 salían como un punto negro (1×1).
// Se quitan al arrancar para que el panel las vuelva a sacar bien del video.
try { const n = engine.cleanOrphanConnections(); if (n) console.log(`  Conexiones de clientes borrados quitadas: ${n}`); } catch { /* sin datos aún */ }
(function cleanBrokenVideoPosters() {
  try {
    const ups = db().uploads || {}; const bad = new Set();
    for (const m of Object.values(ups)) {
      if (!m.variantOf || !['thumb', 'poster'].includes(m.kind)) continue;
      const parent = ups[m.variantOf]; if (!parent || !/^video\//.test(parent.type || '')) continue;
      if ((m.size || 0) >= 1500) continue;
      bad.add(`/files/${m.file}`);
      if (parent.variants?.[m.kind] === `/files/${m.file}`) delete parent.variants[m.kind];
      try { fs.unlinkSync(path.join(UPLOAD_DIR, m.file)); } catch { /* ya no existe */ }
      delete ups[m.id];
    }
    if (!bad.size) return;
    const walk = (o) => { if (!o || typeof o !== 'object') return; if (Array.isArray(o)) return o.forEach(walk);
      for (const k of ['thumb', 'poster']) if (bad.has(o[k])) delete o[k];
      for (const v of Object.values(o)) if (v && typeof v === 'object') walk(v); };
    walk(db().state); walk(db().reports); db().stateVersion = (db().stateVersion || 0) + 1;
    store.save(true);
    console.log(`  Portadas de video vacías quitadas: ${bad.size} (se rehacen solas al abrir el panel)`);
  } catch (e) { console.log('  Aviso al revisar portadas:', e.message); }
})();
const variantsOf = (m) => m?.variants ? { thumb: m.variants.thumb, web: m.variants.web, poster: m.variants.poster } : {};
// Publicación hecha a mano (lo que Meta no permite por API): deja la red como publicada
app.post('/api/clients/:clientId/posts/:postId/manual-done', requireAuth, (req, res) => {
  const post = db().state?.clients?.find(c => c.id === req.params.clientId)?.parrilla?.find(p => p.id === req.params.postId);
  const net = req.body?.network;
  if (!post || !networksOf(post).includes(net)) return res.status(404).json({ error: 'Post no encontrado.' });
  const e = db().publishLog[logKey(post.id, net)] = { status: 'published', manual: true, at: Date.now(), platform: net, clientId: req.params.clientId, postId: post.id, error: null };
  store.save(); res.json(e);
});
// Comprueba que Meta reconozca la página de Facebook que se quiere invitar como colaboradora
app.post('/api/clients/:clientId/collab-check', requireAuth, ah(async (req, res) => {
  try { res.json(await engine.checkCollab(req.params.clientId, String(req.body?.names || '').slice(0, 1000))); } catch (e) { res.status(400).json({ error: e.message }); }
}));
app.post('/api/uploads', requireAuth, ah(async (req, res) => {
  const name = String(req.query.name || 'archivo').slice(0, 160);
  const ext = (path.extname(name).toLowerCase().replace(/[^.a-z0-9]/g, '') || '.bin').slice(0, 8);
  const type = uploads.typeFor(req.get('content-type'), name);
  const id = uid('f_') + randomToken(6).replace(/[^a-zA-Z0-9]/g, '');
  const file = id + ext;
  const par = req.query.variantOf && db().uploads?.[String(req.query.variantOf)];
  if (par && /^video\//.test(par.type || '') && ['thumb', 'poster'].includes(req.query.kind) && (req.body?.length || 0) < 1500) return res.status(400).json({ error: 'Cuadro del video vacío (no se guarda).' });
  let up; try { up = await uploads.receive(req, UPLOAD_DIR, 'panel'); } catch (e) { return res.status(e.status || 500).json({ error: e.message }); }
  if (up.part) return res.json({ part: true }); if (up.again) return res.json(up.again);
  await up.save(path.join(UPLOAD_DIR, file)); // sin bloquear al resto del equipo
  const meta = { id, file, name, type, size: up.size, clientId: req.query.clientId || null, at: Date.now() };
  attachVariant(meta, req.query);
  (db().uploads ||= {})[id] = meta; store.save();
  const out = { ...meta, url: `/files/${file}`, publicUrl: `${config.publicUrl}/files/${file}` };
  up.done(out); res.json(out);
}));
app.get('/api/uploads/:id/variants', requireAuth, (req, res) => res.json(variantsOf(db().uploads?.[req.params.id])));
app.delete('/api/uploads/:id', requireAuth, (req, res) => {
  const meta = db().uploads?.[req.params.id];
  if (meta) { try { fs.unlinkSync(path.join(UPLOAD_DIR, meta.file)); } catch { /* ya no existe */ } delete db().uploads[req.params.id]; store.save(); }
  res.json({ ok: true });
});
// Los nombres de archivo son aleatorios e imposibles de adivinar: así el cliente y Meta/TikTok pueden verlos sin sesión.
app.get('/files/:file', (req, res) => {
  const file = path.basename(req.params.file);
  const full = path.join(UPLOAD_DIR, file);
  if (!/^f_[a-zA-Z0-9]+\.[a-z0-9]+$/.test(file) || !fs.existsSync(full)) return res.sendStatus(404);
  const meta = db().uploads?.[file.replace(/\.[a-z0-9]+$/, '')];
  if (meta) {
    res.type(meta.type);
    if (!INLINE_TYPES.test(meta.type) || req.query.download) res.attachment(meta.name);
  }
  if (/svg/.test(meta?.type || file)) res.set('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; img-src data:; sandbox"); // un SVG no puede ejecutar código
  res.set('Cache-Control', 'public, max-age=31536000, immutable');
  res.sendFile(full);
});

// ---------- links para el cliente: aprobación de contenido, reporte, brief
app.get('/api/clients/:clientId/shares', requireAuth, (req, res) => {
  res.json((db().shares || []).filter(s => s.clientId === req.params.clientId && s.expiresAt > Date.now() && (!req.query.type || s.type === req.query.type)).map(({ passHash, passSalt, ...s }) => ({ ...s, hasPassword: !!passHash, url: shareUrl(s) })));
});
app.post('/api/clients/:clientId/shares', requireAuth, (req, res) => {
  const { type, scope, days, title } = req.body || {};
  if (!['review', 'report', 'brief', 'deck', 'art', 'ideas'].includes(type)) return res.status(400).json({ error: 'Tipo de link inválido' });
  if (type === 'deck' && !reports.getReport(scope?.reportId)) return res.status(404).json({ error: 'La presentación no existe' });
  if (type === 'art' && Array.isArray(scope?.postIds)) {
    const ids = scope.postIds.map(String);
    const known = (db().state?.clients?.find(c => c.id === req.params.clientId)?.parrilla || []).filter(p => ids.includes(p.id));
    if (!ids.length || known.length !== ids.length) return res.status(404).json({ error: 'Guarda el post antes de generar su link de arte.' });
    // Cada post tiene un solo link de arte: si ya existe se renueva, para no mandar varios
    const same = ids.length === 1 && (db().shares || []).find(x => x.type === 'art' && x.clientId === req.params.clientId && x.expiresAt > Date.now() && x.scope?.postIds?.length === 1 && x.scope.postIds[0] === ids[0]);
    if (same) { same.title = title || same.title; same.expiresAt = Math.max(same.expiresAt, Date.now() + Math.min(180, Math.max(1, Number(days) || 30)) * 86400000); store.save(); return res.json({ ...same, url: shareUrl(same) }); }
  }
  const s = shares.createShare({ type, clientId: req.params.clientId, scope: scope || {}, days: Number(days) || 30, title: title || '' });
  res.json({ ...s, url: shareUrl(s) });
});
app.patch('/api/shares/:token', requireAuth, (req, res) => {
  const s = (db().shares || []).find(x => x.token === req.params.token); if (!s) return res.status(404).json({ error: 'Link no encontrado' });
  const b = req.body || {};
  if (b.password !== undefined) shares.setSharePassword(s, String(b.password || '').slice(0, 80));
  if (b.noDownload !== undefined) s.noDownload = !!b.noDownload;
  if (b.watermark !== undefined) s.watermark = !!b.watermark;
  if (b.days) s.expiresAt = Date.now() + Math.min(180, Math.max(1, Number(b.days))) * 86400000;
  store.save();
  res.json({ ok: true, token: s.token, expiresAt: s.expiresAt, hasPassword: !!s.passHash, noDownload: !!s.noDownload, watermark: !!s.watermark });
});
app.delete('/api/shares/:token', requireAuth, (req, res) => { db().shares = (db().shares || []).filter(s => s.token !== req.params.token); store.save(); res.json({ ok: true }); });
function shareUrl(s) { return `${config.publicUrl}/${{ review: 'r', report: 'reporte', brief: 'brief', deck: 'p', art: 'arte', ideas: 'ideas' }[s.type]}/${s.token}`; }

const publicHits = new Map();
const limitPublic = (req, res, next) => limitHits(req, res, next, 90, '');
// Las subidas llevan su propia cuenta: un carrusel de 10 son 30 envíos (original, miniatura y versión web)
const limitUploads = (req, res, next) => limitHits(req, res, next, 600, 'up:');
// Aprobar una parrilla completa son decenas de respuestas seguidas
const limitReview = (req, res, next) => {
  const s = shares.findShare(req.params.token); // con la contraseña equivocada se queda el límite normal
  return s && shares.shareUnlocked(s, req.get('x-share-key')) ? limitHits(req, res, next, 240, 'rv:') : limitPublic(req, res, next);
};
function limitHits(req, res, next, max, pre) {
  const k = pre + req.ip; const now = Date.now(); const h = publicHits.get(k) || { n: 0, t: now };
  if (now - h.t > 60000) { h.n = 0; h.t = now; }
  if (++h.n > max) return res.status(429).json({ error: 'Demasiadas solicitudes, espera un minuto.' });
  publicHits.set(k, h); next();
}

app.get('/api/public/share/:token', limitPublic, (req, res) => {
  const s = shares.findShare(req.params.token);
  if (!s) return res.status(404).json({ error: 'Este link expiró o no es válido. Pide uno nuevo a tu agencia.' });
  if (!shares.shareUnlocked(s, req.get('x-share-key'))) return res.status(401).json({ error: 'Este link tiene contraseña.', needPassword: true, agency: config.appName });
  const deck = s.type === 'deck' ? reports.getReport(s.scope?.reportId) : null;
  const payload = s.type === 'ideas' ? shares.ideasPayload(s) : s.type === 'art' ? shares.artPayload(s) : s.type === 'review' ? shares.reviewPayload(s) : s.type === 'brief' ? shares.briefPayload(s) : s.type === 'deck' ? (deck && reports.publicReport(deck)) : shares.buildClientReport(s.clientId);
  if (!payload) return res.status(404).json({ error: 'El contenido ya no existe.' });
  res.json({ type: s.type, agency: config.appName, expiresAt: s.expiresAt, ...payload });
});

app.post('/api/public/share/:token/review', limitReview, (req, res) => {
  const s = shares.findShare(req.params.token);
  if (!s || s.type !== 'review') return res.status(404).json({ error: 'Link no válido.' });
  if (!shares.shareUnlocked(s, req.get('x-share-key'))) return res.status(401).json({ error: 'Este link tiene contraseña.', needPassword: true });
  const { postId, decision, text } = req.body || {};
  const name = String(req.body?.name || 'Cliente').trim().slice(0, 60) || 'Cliente';
  const payload = shares.reviewPayload(s);
  const pp = payload.posts.find(p => p.id === postId);
  if (!pp) return res.status(404).json({ error: 'Esta publicación no está en el link.' });
  if (decision && !['aprobado', 'ajuste'].includes(decision)) return res.status(400).json({ error: 'Decisión inválida.' });
  const clean = String(text || '').trim().slice(0, 3000);
  const anchor = shares.cleanAnchor(req.body?.anchor); const drawing = shares.cleanDrawing(req.body?.drawing);
  const parentId = req.body?.parentId && pp.comments.some(c => c.id === req.body.parentId) ? String(req.body.parentId) : null;
  if (decision === 'ajuste' && !clean && !drawing) return res.status(400).json({ error: 'Cuéntanos qué cambio necesitas.' });
  if (!decision && !clean && !drawing) return res.status(400).json({ error: 'Escribe un comentario.' });
  const at = Date.now();
  const verN = Number(req.body?.version) && pp.versions.some(v => v.n === Number(req.body.version)) ? Number(req.body.version) : undefined;
  const comment = clean || drawing ? { id: uid('cm_'), author: name, text: clean, at, time: new Date(at).toLocaleString('es-MX', { timeZone: config.timezone, dateStyle: 'short', timeStyle: 'short' }), from: 'cliente',
    ...(anchor ? { anchor } : {}), ...(drawing ? { drawing } : {}), ...(parentId ? { parentId } : {}), ...(verN ? { version: verN } : {}) } : null;
  shares.mutateState({ op: 'review', clientId: s.clientId, postId, decision: decision || null, comment, name, at });
  const post = shares.findClient(s.clientId).parrilla.find(p => p.id === postId);
  const what = decision === 'aprobado' ? 'aprobó' : decision === 'ajuste' ? 'pidió cambios en' : parentId ? 'respondió en' : 'comentó';
  const where = anchor?.t !== undefined ? ` (en ${Math.floor(anchor.t / 60)}:${String(Math.floor(anchor.t % 60)).padStart(2, '0')})` : anchor?.x !== undefined ? ' (en un punto de la imagen)' : '';
  engine.notify(`${name} (${engine.clientName(s.clientId)}) ${what} "${post.internalTitle || 'un post'}"${where}${clean ? ': ' + clean.slice(0, 80) : drawing ? ': dejó un dibujo' : ''}`, decision === 'aprobado' ? 'success' : decision === 'ajuste' ? 'warning' : 'info', s.clientId);
  res.json({ ok: true, post: shares.reviewPayload(s).posts.find(p => p.id === postId) });
});
app.post('/api/public/share/:token/resolve', limitPublic, (req, res) => {
  const s = shares.findShare(req.params.token);
  if (!s || s.type !== 'review') return res.status(404).json({ error: 'Link no válido.' });
  if (!shares.shareUnlocked(s, req.get('x-share-key'))) return res.status(401).json({ error: 'Este link tiene contraseña.', needPassword: true });
  const { postId, commentId, resolved } = req.body || {};
  const pp = shares.reviewPayload(s).posts.find(p => p.id === postId);
  if (!pp || !pp.comments.some(c => c.id === commentId)) return res.status(404).json({ error: 'Comentario no encontrado.' });
  const name = String(req.body?.name || 'Cliente').trim().slice(0, 60) || 'Cliente';
  shares.mutateState({ op: 'review_resolve', clientId: s.clientId, postId, commentId, resolved: !!resolved, name, at: Date.now() });
  res.json({ ok: true, post: shares.reviewPayload(s).posts.find(p => p.id === postId) });
});

// ---------- link para el equipo de arte: subir arte final y versiones
const artPostOf = (s, postId) => s && s.type === 'art' && shares.artPayload(s)?.posts.find(p => p.id === postId);
app.post('/api/public/share/:token/upload', limitUploads, ah(async (req, res) => {
  const s = shares.findShare(req.params.token);
  if (!artPostOf(s, req.query.postId)) return res.status(404).json({ error: 'Link no válido.' });
  const name = String(req.query.name || 'arte').slice(0, 160);
  const type = uploads.typeFor(req.get('content-type'), name);
  if (!/^(image|video)\//.test(type) && type !== 'application/pdf') return res.status(400).json({ error: 'Sube imágenes, videos o PDF.' });
  let up; try { up = await uploads.receive(req, UPLOAD_DIR, s.token); } catch (e) { return res.status(e.status || 500).json({ error: e.message }); }
  if (up.part) return res.json({ part: true }); if (up.again) return res.json(up.again);
  const ext = (path.extname(name).toLowerCase().replace(/[^.a-z0-9]/g, '') || '.bin').slice(0, 8);
  const id = uid('f_') + randomToken(6).replace(/[^a-zA-Z0-9]/g, '');
  const file = id + ext;
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
  try {
    await up.save(path.join(UPLOAD_DIR, file));
    const meta = { id, file, name, type, size: up.size, clientId: s.clientId, shareToken: s.token, at: Date.now() };
    const parent = req.query.variantOf && db().uploads?.[String(req.query.variantOf)];
    if (parent && parent.shareToken === s.token) attachVariant(meta, req.query);
    (db().uploads ||= {})[id] = meta; store.save();
    const out = { id, name, type, size: meta.size, url: `/files/${file}` };
    up.done(out); res.json(out);
  } catch (e) { res.status(500).json({ error: 'No se pudo guardar el archivo: ' + e.message }); }
}));
app.post('/api/public/share/:token/art', limitPublic, (req, res) => {
  const s = shares.findShare(req.params.token);
  const { postId, files, note } = req.body || {};
  if (!artPostOf(s, postId)) return res.status(404).json({ error: 'Link no válido.' });
  if (req.body?.cover) { // portada del Reel subida por diseño
    const u = db().uploads?.[String(req.body.cover)];
    if (!u || u.shareToken !== s.token || !/^image\//.test(u.type)) return res.status(400).json({ error: 'Sube una imagen para la portada.' });
    shares.mutateState({ op: 'cover', clientId: s.clientId, postId, cover: { id: u.id, url: `/files/${u.file}`, type: u.type, name: u.name, ...variantsOf(u) } });
    return res.json({ ok: true, post: shares.artPayload(s).posts.find(p => p.id === postId) });
  }
  const name = String(req.body?.name || 'Diseño').trim().slice(0, 60) || 'Diseño';
  const ups = (Array.isArray(files) ? files : []).slice(0, 20).map(id => db().uploads?.[id]).filter(u => u && u.shareToken === s.token);
  const at = Date.now();
  if (ups.length) {
    const version = { id: uid('av_'), at, by: name, note: String(note || '').trim().slice(0, 2000), assets: ups.filter(u => !u.variantOf).map(u => ({ id: u.id, url: `/files/${u.file}`, publicUrl: `${config.publicUrl}/files/${u.file}`, type: u.type, name: u.name, size: u.size, ...variantsOf(u) })) };
    shares.mutateState({ op: 'art', clientId: s.clientId, postId, version });
  } else if (String(note || '').trim()) {
    shares.mutateState({ op: 'artComment', clientId: s.clientId, postId, comment: { id: uid('ac_'), author: name, text: String(note).trim().slice(0, 2000), at, time: new Date(at).toLocaleString('es-MX', { timeZone: config.timezone, dateStyle: 'short', timeStyle: 'short' }), from: 'arte' } });
  } else return res.status(400).json({ error: 'Sube al menos un archivo o escribe un comentario.' });
  const post = shares.findClient(s.clientId).parrilla.find(p => p.id === postId);
  engine.notify(ups.length ? `${name} subió la versión ${post.artVersions.length} del arte de "${post.internalTitle || 'un post'}" (${engine.clientName(s.clientId)})` : `${name} comentó el arte de "${post.internalTitle || 'un post'}": ${String(note).slice(0, 80)}`, 'info', s.clientId);
  res.json({ ok: true, post: shares.artPayload(s).posts.find(p => p.id === postId) });
});

app.post('/api/public/share/:token/brief', limitPublic, (req, res) => {
  const s = shares.findShare(req.params.token);
  if (!s || s.type !== 'brief') return res.status(404).json({ error: 'Link no válido.' });
  const allowed = new Set(shares.BRIEF_FIELDS.map(f => f[0]));
  const answers = Object.fromEntries(Object.entries(req.body?.answers || {}).filter(([k, v]) => allowed.has(k) && String(v || '').trim()).map(([k, v]) => [k, String(v).slice(0, 4000)]));
  if (!Object.keys(answers).length) return res.status(400).json({ error: 'Responde al menos una pregunta.' });
  const name = String(req.body?.name || 'Cliente').trim().slice(0, 60) || 'Cliente';
  shares.mutateState({ op: 'brief', id: uid('br_'), clientId: s.clientId, answers, name, at: Date.now() });
  engine.notify(`${name} completó ${Object.keys(answers).length} dato(s) del Núcleo de Marca de ${engine.clientName(s.clientId)}.`, 'success', s.clientId);
  res.json({ ok: true, ...shares.briefPayload(s) });
});



// ---------- anuncios a nivel creativo (pestaña Anuncios)
const adsCache = new Map();
app.get('/api/clients/:clientId/ads-range', requireAuth, ah(async (req, res) => {
  const { since, until } = req.query;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(since || '') || !/^\d{4}-\d{2}-\d{2}$/.test(until || '') || since > until) return res.status(400).json({ error: 'Rango inválido' });
  const key = `${req.params.clientId}|${since}|${until}`; const hit = adsCache.get(key);
  if (hit && Date.now() - hit.at < 10 * 60000 && !req.query.fresh) return res.json(hit.data);
  const s = reports.toDate(since), u = new Date(reports.toDate(until).getTime() + 86400000);
  const cur = await reports.collectRange(req.params.clientId, { since: s, until: u, networks: ['ads'] });
  const data = { since, until, ads: cur.ads, totals: cur.totals, adsSeries: cur.adsSeries, warnings: cur.warnings, fetchedAt: Date.now() };
  adsCache.set(key, { at: Date.now(), data });
  res.json(data);
}));

// ---------- explorador de métricas (todas las métricas de cada red) y top publicaciones
const exploreCache = new Map();
app.get('/api/clients/:clientId/explore', requireAuth, ah(async (req, res) => {
  const { since, until } = req.query;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(since || '') || !/^\d{4}-\d{2}-\d{2}$/.test(until || '') || since > until) return res.status(400).json({ error: 'Rango inválido' });
  const key = `${req.params.clientId}|${since}|${until}`; const hit = exploreCache.get(key);
  if (hit && Date.now() - hit.at < 10 * 60000 && !req.query.fresh) return res.json(hit.data);
  const data = await explorer.explore(req.params.clientId, { since: reports.toDate(since), until: new Date(reports.toDate(until).getTime() + 86400000) });
  data.postLabels = explorer.POST_LABELS;
  exploreCache.set(key, { at: Date.now(), data }); if (exploreCache.size > 60) exploreCache.delete(exploreCache.keys().next().value);
  res.json(data);
}));

// ---------- foto de perfil de cada marca (copia propia: los enlaces de Meta caducan)
app.get('/avatar/:clientId', ah(async (req, res) => {
  const file = await avatarFile(String(req.params.clientId), req.query.asset ? String(req.query.asset) : null);
  if (!file) return res.sendStatus(404);
  res.set('Cache-Control', 'public, max-age=86400'); res.type('image/jpeg'); res.sendFile(file);
}));

// ---------- mejores días y horas para publicar (actividad de seguidores + historial del cliente)
app.get('/api/clients/:clientId/best-times', requireAuth, ah(async (req, res) => res.json(await bestTimes(req.params.clientId, { fresh: !!req.query.fresh }))));

// ---------- bandeja: comentarios y mensajes de Facebook e Instagram
app.get('/api/clients/:clientId/inbox', requireAuth, ah(async (req, res) => res.json(await inbox.inbox(req.params.clientId, req.query.kind === 'messages' ? 'messages' : 'comments', { fresh: !!req.query.fresh }))));
app.get('/api/clients/:clientId/inbox/thread', requireAuth, ah(async (req, res) => {
  try { res.json(await inbox.thread(req.params.clientId, { id: String(req.query.id || ''), accountId: String(req.query.accountId || ''), network: String(req.query.network || '') })); } catch (e) { res.status(400).json({ error: e.message }); }
}));
app.post('/api/clients/:clientId/inbox/reply', requireAuth, ah(async (req, res) => {
  try { res.json(await inbox.reply(req.params.clientId, req.body || {})); } catch (e) { res.status(400).json({ error: e.message }); }
}));
app.post('/api/clients/:clientId/inbox/hide', requireAuth, ah(async (req, res) => {
  try { res.json(await inbox.hide(req.params.clientId, req.body || {})); } catch (e) { res.status(400).json({ error: e.message }); }
}));

// ---------- presentaciones (reportes en slides)
app.get('/api/clients/:clientId/reports', requireAuth, (req, res) => res.json(reports.listReports(req.params.clientId)));
app.post('/api/clients/:clientId/reports', requireAuth, ah(async (req, res) => {
  try { res.json(await reports.generate({ clientId: req.params.clientId, ...req.body })); }
  catch (e) { res.status(400).json({ error: e.message }); }
}));
app.get('/api/reports/:id', requireAuth, (req, res) => { const r = reports.getReport(req.params.id); r ? res.json(r) : res.status(404).json({ error: 'No existe' }); });
app.patch('/api/reports/:id', requireAuth, (req, res) => { const r = reports.updateReport(req.params.id, req.body || {}); r ? res.json(r) : res.status(404).json({ error: 'No existe' }); });
app.post('/api/reports/:id/refresh', requireAuth, ah(async (req, res) => res.json(await reports.refresh(req.params.id))));
app.post('/api/reports/:id/custom-metrics', requireAuth, ah(async (req, res) => {
  try { res.json(await reports.setCustomMetrics(req.params.id, Array.isArray(req.body?.ids) ? req.body.ids : [])); }
  catch (e) { res.status(400).json({ error: e.message }); }
}));
app.delete('/api/reports/:id', requireAuth, (req, res) => { reports.deleteReport(req.params.id); res.json({ ok: true }); });
app.post('/api/public/share/:token/feedback', limitPublic, (req, res) => {
  const s = shares.findShare(req.params.token);
  const r = s && s.type === 'deck' ? reports.getReport(s.scope?.reportId) : null;
  if (!r) return res.status(404).json({ error: 'Link no válido.' });
  const { slideId, emoji, decision } = req.body || {};
  const slide = r.slides.find(x => x.id === slideId && !x.hidden);
  if (!slide) return res.status(404).json({ error: 'Slide no encontrada.' });
  const text = String(req.body?.text || '').trim().slice(0, 2000);
  const name = String(req.body?.name || 'Cliente').trim().slice(0, 60) || 'Cliente';
  if (emoji && !['🔥', '👍', '❤️', '👀', '⚠️'].includes(emoji)) return res.status(400).json({ error: 'Reacción no válida' });
  if (decision && (slide.kind !== 'post' || !['aprobado', 'ajuste'].includes(decision))) return res.status(400).json({ error: 'Decisión no válida' });
  if (decision === 'ajuste' && !text) return res.status(400).json({ error: 'Cuéntanos qué cambio necesitas.' });
  if (!emoji && !text && !decision) return res.status(400).json({ error: 'Nada que enviar.' });
  if (slide.kind === 'post' && (decision || text)) {
    const at = Date.now();
    shares.mutateState({ op: 'review', clientId: r.clientId, postId: slide.postId, decision: decision || null, comment: text ? { id: uid('cm_'), author: name, text, at, time: new Date(at).toLocaleString('es-MX', { timeZone: config.timezone, dateStyle: 'short', timeStyle: 'short' }), from: 'cliente' } : null, name, at });
  }
  const f = reports.addFeedback(r, { slideId, emoji, text: slide.kind === 'post' ? '' : text, name });
  live.deckFeedback(r.clientId, r.id);
  if (text || decision) engine.notify(`${name} ${decision === 'aprobado' ? 'aprobó' : decision === 'ajuste' ? 'pidió cambios en' : 'comentó'} "${slide.title}" de la presentación "${r.name}"${text ? ': ' + text.slice(0, 80) : ''}`, decision === 'ajuste' ? 'warning' : 'info', r.clientId);
  res.json({ ok: true, feedback: f, post: slide.kind === 'post' ? reports.publicReport(r).posts[slide.postId] : null });
});

// ---------- flujo OAuth
app.get('/oauth/start/:provider', (req, res) => {
  const { clientId, invite, returnTo } = req.query; const popup = req.query.popup === '1';
  let via = 'agency'; let cid = clientId; let back = returnTo || '/#connections';
  if (invite) {
    const inv = findInvite(invite);
    if (!inv) return res.status(403).send(resultPage({ ok: false, title: 'Link no válido', message: 'Este link de conexión expiró. Pide uno nuevo a tu agencia.' }));
    via = 'invite'; cid = inv.clientId; back = `/connect/${invite}`;
  } else if (!isAuthed(req)) {
    return res.redirect('/?login=1');
  }
  if (!cid) return res.status(400).send(resultPage({ ok: false, title: 'Falta el cliente', message: 'Selecciona un cliente antes de conectar una red.', returnTo: '/' }));
  if (!byId[req.params.provider]) return res.status(404).send('Proveedor desconocido');
  const local = via !== 'invite' && ['localhost', '127.0.0.1', '::1'].includes(req.hostname);
  try { res.redirect(engine.startAuth(req.params.provider, { clientId: cid, returnTo: back, via, popup, local })); }
  catch (e) { res.status(400).send(resultPage({ ok: false, title: 'No se pudo iniciar', message: e.message, returnTo: back })); }
});

app.get('/oauth/callback/:provider', ah(async (req, res) => {
  try {
    const { ctx, conn } = await engine.handleCallback(req.params.provider, req.query);
    const msg = conn.status === 'needs_selection' ? 'Listo. Ahora elige qué páginas o cuentas pertenecen a este cliente.' : 'Listo. Estamos descargando las primeras métricas en segundo plano.';
    if (ctx.popup) return res.send(popupResultPage({ origin: `${req.protocol}://${req.get('host')}`, ok: true, title: `${byId[conn.provider].name} conectado`, message: msg, returnTo: ctx.returnTo, payload: { provider: conn.provider, connectionId: conn.id, status: conn.status, clientId: conn.clientId, autoMatched: conn.autoMatched || [] } }));
    const sep = ctx.returnTo.includes('?') ? '&' : '?';
    const target = ctx.returnTo.includes('#') ? ctx.returnTo.replace('#', `${sep}connected=${conn.provider}#`) : `${ctx.returnTo}${sep}connected=${conn.provider}`;
    res.send(resultPage({ ok: true, title: `${byId[conn.provider].name} conectado`, message: conn.status === 'needs_selection' ? 'Listo. Ahora elige qué páginas o cuentas pertenecen a este cliente.' : 'Listo. Estamos descargando las primeras métricas en segundo plano.', returnTo: target }));
  } catch (e) {
    if (e.ctx?.popup) return res.status(400).send(popupResultPage({ origin: `${req.protocol}://${req.get('host')}`, ok: false, title: 'No se pudo conectar', message: e.message, returnTo: e.ctx.returnTo, payload: { provider: req.params.provider } }));
    res.status(400).send(resultPage({ ok: false, title: 'No se pudo conectar', message: e.message, returnTo: e.ctx?.returnTo || '/' }));
  }
}));

// Simulador de consentimiento (solo modo demo)
app.get('/oauth/demo/authorize', (req, res) => {
  const ctx = engine.peekState(req.query.state);
  const provider = byId[req.query.provider];
  if (!ctx || !ctx.demo || !provider) return res.status(400).send(resultPage({ ok: false, title: 'Sesión inválida', message: 'Vuelve a iniciar la conexión.' }));
  res.send(demoConsentPage({ provider, state: req.query.state, redirect: req.query.redirect_uri }));
});
app.post('/oauth/demo/approve', (req, res) => {
  const { state, provider, decision } = req.body;
  const ctx = engine.peekState(state);
  if (!ctx || !ctx.demo || ctx.provider !== provider) return res.status(400).send('Sesión inválida');
  const q = decision === 'allow' ? `code=demo_${randomToken(8)}&state=${state}` : `error=access_denied&state=${state}`;
  res.redirect(`/oauth/callback/${provider}?${q}`);
});

// ---------- webhooks de Meta (comentarios, menciones, leads)
app.get('/webhooks/meta', (req, res) => {
  if (req.query['hub.mode'] === 'subscribe' && config.meta.webhookVerifyToken && req.query['hub.verify_token'] === config.meta.webhookVerifyToken) return res.send(req.query['hub.challenge']);
  res.sendStatus(403);
});
app.post('/webhooks/meta', (req, res) => {
  const sig = req.get('x-hub-signature-256') || '';
  const expected = 'sha256=' + crypto.createHmac('sha256', config.meta.appSecret || 'x').update(req.body).digest('hex');
  if (!config.meta.appSecret || !safeEqual(sig, expected)) return res.sendStatus(401);
  res.sendStatus(200);
  try {
    const body = JSON.parse(req.body.toString('utf8'));
    for (const entry of body.entry || []) {
      const conn = db().connections.find(c => (c.assets || []).some(a => a.id === entry.id));
      for (const ch of entry.changes || []) {
        const v = ch.value || {};
        let text = null;
        if (ch.field === 'feed' && v.item === 'comment' && v.verb === 'add') text = `Nuevo comentario en Facebook de ${v.from?.name || 'alguien'}: "${(v.message || '').slice(0, 80)}"`;
        else if (ch.field === 'comments') text = `Nuevo comentario en Instagram: "${(v.text || '').slice(0, 80)}"`;
        else if (ch.field === 'mentions') text = 'Te mencionaron en Instagram.';
        else if (ch.field === 'leadgen') text = 'Nuevo lead de formulario de Meta Ads.';
        if (text) engine.notify(text, ch.field === 'leadgen' ? 'success' : 'info', conn?.clientId || null);
      }
    }
  } catch (e) { console.warn('[webhook meta]', e.message); }
});
// Callback de eliminación de datos que exige Meta
app.post('/webhooks/meta/data-deletion', (req, res) => {
  const code = randomToken(10);
  try {
    const [, payload] = String(req.body.signed_request || '').split('.');
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    const gone = db().connections.filter(c => c.account?.id === data.user_id);
    gone.forEach(c => engine.removeConnection(c.id));
  } catch { /* firma inválida: se responde igual para no filtrar información */ }
  res.json({ url: `${config.publicUrl}/data-deletion?code=${code}`, confirmation_code: code });
});

// ---------- páginas públicas
app.get('/privacy', (req, res) => res.send(legalPage('privacy')));
app.get('/terms', (req, res) => res.send(legalPage('terms')));
app.get('/data-deletion', (req, res) => res.send(legalPage('deletion')));
// Los links que ve el cliente llevan el nombre de la agencia (APP_NAME), no el del sistema
const escHtml = (t) => String(t).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
function agencyBrand() {
  const name = config.appName || 'Grupo Nuwek';
  if (/^grupo nuwek$/i.test(name.trim())) return null;
  return { key: name, fn: (html) => html.replace(/(<title>[^<]*?)(Grupo Nuwek)/gi, `$1${escHtml(name)}`) };
}
app.get('/connect/:token', (req, res) => sendGz(req, res, path.join(ROOT, 'public', 'connect.html'), null, agencyBrand()));
app.get('/r/:token', (req, res) => sendGz(req, res, path.join(ROOT, 'public', 'review.html'), null, agencyBrand()));
app.get('/reporte/:token', (req, res) => sendGz(req, res, path.join(ROOT, 'public', 'report.html'), null, agencyBrand()));
app.get('/arte/:token', (req, res) => sendGz(req, res, path.join(ROOT, 'public', 'art.html'), null, agencyBrand()));
app.get('/ideas/:token', (req, res) => sendGz(req, res, path.join(ROOT, 'public', 'ideas.html'), null, agencyBrand()));
app.post('/api/public/share/:token/ideas', limitPublic, (req, res) => {
  const s = shares.findShare(req.params.token);
  if (!s || s.type !== 'ideas') return res.status(404).json({ error: 'Link no válido.' });
  const team = s.scope?.mode === 'team';
  const b = req.body || {}; const at = Date.now();
  const name = String(b.name || '').trim().slice(0, 60);
  if (!name) return res.status(400).json({ error: 'Escribe tu nombre.' });
  const from = team ? 'equipo' : 'cliente';
  try {
    if (b.action === 'add') {
      const title = String(b.title || '').trim().slice(0, 300); if (!title) return res.status(400).json({ error: 'Escribe la idea.' });
      const idea = { id: uid('i'), title, notes: String(b.notes || '').trim().slice(0, 2000), format: String(b.format || 'Reel / Snack 9:16').slice(0, 40), pilar: String(b.pilar || '').slice(0, 80), status: 'nueva', color: String(b.color || '').replace(/[^a-z]/g, '').slice(0, 12), by: name, from, createdAt: at, votes: [], comments: [] };
      shares.mutateState({ op: 'idea_add', clientId: s.clientId, idea });
      engine.notify(`${name} (${from}) agregó una idea al tablero de ${engine.clientName(s.clientId)}: "${title.slice(0, 80)}"`, 'info', s.clientId);
    } else if (b.action === 'vote') shares.mutateState({ op: 'idea_vote', clientId: s.clientId, ideaId: b.ideaId, name, at });
    else if (b.action === 'comment') {
      const text = String(b.text || '').trim().slice(0, 1500); if (!text) return res.status(400).json({ error: 'Escribe el comentario.' });
      shares.mutateState({ op: 'idea_comment', clientId: s.clientId, ideaId: b.ideaId, comment: { id: uid('ic_'), author: name, text, at, from } });
      engine.notify(`${name} comentó una idea de ${engine.clientName(s.clientId)}: ${text.slice(0, 80)}`, 'info', s.clientId);
    } else if (b.action === 'move' && team) shares.mutateState({ op: 'idea_move', clientId: s.clientId, ideaId: b.ideaId, status: b.status });
    else if (b.action === 'edit' && team) shares.mutateState({ op: 'idea_edit', clientId: s.clientId, ideaId: b.ideaId, title: String(b.title || '').trim().slice(0, 300), notes: b.notes !== undefined ? String(b.notes).slice(0, 2000) : undefined });
    else return res.status(400).json({ error: 'Acción no permitida.' });
  } catch (e) { return res.status(404).json({ error: e.message }); }
  res.json(shares.ideasPayload(s));
});
app.get('/brief/:token', (req, res) => sendGz(req, res, path.join(ROOT, 'public', 'brief.html'), null, agencyBrand()));
app.get('/p/:token', (req, res) => sendGz(req, res, path.join(ROOT, 'public', 'deck.html'), null, agencyBrand()));
app.get('/healthz', (req, res) => res.json({ ok: true }));
app.get('/favicon.ico', (req, res) => res.redirect(301, '/icons/icon-192.png'));
app.use(staticGzip(path.join(ROOT, 'public')));
app.use(express.static(path.join(ROOT, 'public'), { index: 'index.html', extensions: ['html'], setHeaders: (res, file) => {
  // fuentes, íconos e imágenes del sistema casi no cambian: el navegador los guarda una semana
  if (/[\\/](vendor|icons|brand)[\\/]/.test(file)) res.set('Cache-Control', 'public, max-age=604800');
  else res.set('Cache-Control', 'no-cache');
} }));

app.use((err, req, res, next) => { console.error(err); res.status(500).json({ error: 'Error interno: ' + err.message }); });

const httpServer = app.listen(config.port, () => {
  try { fs.writeFileSync(path.join(DATA_DIR, 'server.pid'), String(process.pid)); } catch { /* */ }
  console.log(`\n  ${config.appName} CRM listo en ${config.publicUrl}`);
  const demo = providers.filter(p => !p.configured()).map(p => p.name);
  if (demo.length && config.demoMode) console.log(`  Modo demo para: ${demo.join(', ')} (agrega sus llaves en .env para usar las reales)`);
  if (!config.appPassword) console.log('  ⚠ Sin APP_PASSWORD: cualquiera con el link entra al panel. Defínela antes de publicarlo.');
  console.log(`  Redirect URI para cada app: ${config.publicUrl}/oauth/callback/<proveedor>\n`);
  startScheduler();
  startTunnel().catch(e => console.error('[tunnel]', e.message));
});
httpServer.on('error', (e) => {
  if (e.code === 'EADDRINUSE') { console.error(`\n  Grupo Nuwek ya está encendido en esta computadora (puerto ${config.port}). Ábrelo en http://localhost:${config.port}\n`); process.exit(2); }
  throw e;
});


process.on('unhandledRejection', (e) => console.error('[unhandledRejection]', e));
process.on('uncaughtException', (e) => console.error('[uncaughtException]', e));

// Auto-actualización: cuando se instala código nuevo del servidor, el panel se reinicia solo.
// Solo corre como servicio (salida a archivo, no a una consola abierta): el inicio automático (servidor-oculto o systemd) lo vuelve a encender en 5 s.
if (!process.stdout.isTTY && process.env.NODE_ENV !== 'test' && !process.env.TSM_NO_AUTORELOAD) {
  const codeFiles = () => [path.join(ROOT, 'server.js'), ...fs.readdirSync(path.join(ROOT, 'src'), { recursive: true }).filter(f => /\.js$/.test(f)).map(f => path.join(ROOT, 'src', f))];
  const stamp = () => { try { return codeFiles().map(f => { try { return f + ':' + fs.statSync(f).mtimeMs; } catch { return f + ':-'; } }).join('|'); } catch { return ''; } };
  const boot = stamp(); let pending = null;
  setInterval(() => {
    const now = stamp(); if (!now || now === boot) { pending = null; return; }
    if (pending !== now) { pending = now; return; } // espera a que terminen de copiarse todos los archivos
    console.log(`[actualización] ${new Date().toLocaleString('es-MX')} código nuevo instalado: reiniciando el panel…`);
    setTimeout(() => process.exit(75), 1000); // distinto de 0: en Mac el inicio automático solo reenciende si no fue un cierre normal
  }, 20000).unref();
}
