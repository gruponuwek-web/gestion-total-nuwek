// Motor de conexiones: flujo OAuth, guardado cifrado, renovación de tokens,
// sincronización de métricas, publicación y avisos. Es igual para todas las redes.
import { config, redirectUri, DATA_DIR } from './config.js';
import fs from 'node:fs';
import path from 'node:path';
import * as store from './db.js';
import * as live from './live.js';
import { encrypt, decrypt, randomToken, uid, pkcePair } from './crypto.js';
import { byId, isDemo } from './providers/index.js';
import { demoFinalize, demoRefresh, demoSync } from './providers/demo.js';
import { monthsBack, monthLabel } from './time.js';
import { PUBLISHERS, MANUAL_NETWORKS, networksOf, forNetwork, logKey, manualExtras, collabsOf } from './posts.js';

const db = () => store.get();
const DAY = 86400000;

// ---------------------------------------------------------------- OAuth
const pending = new Map(); // state -> {provider, clientId, verifier, returnTo, via, createdAt}
setInterval(() => { const now = Date.now(); for (const [k, v] of pending) if (now - v.createdAt > 15 * 60000) pending.delete(k); }, 60000).unref();

// Al conectar desde la misma computadora donde corre el sistema se usa http://localhost como
// dirección de regreso: Meta (en modo desarrollo) y Google la aceptan sin registrarla y no cambia
// aunque la dirección temporal del túnel sí lo haga.
const LOCAL_OK = ['meta', 'whatsapp', 'google_ads', 'youtube', 'ga4'];
export const localRedirect = (providerId) => `http://localhost:${config.port}/oauth/callback/${providerId}`;
export function startAuth(providerId, { clientId, returnTo, via, popup = false, local = false }) {
  const provider = byId[providerId];
  if (!provider) throw new Error('Proveedor desconocido');
  if (!provider.configured() && !config.demoMode) throw new Error(`${provider.name} no está configurado (faltan ${provider.envKeys.join(', ')} en .env).`);
  const state = randomToken(24);
  const { verifier, challenge } = pkcePair();
  const demo = isDemo(provider);
  const redirect = local && LOCAL_OK.includes(providerId) ? localRedirect(providerId) : redirectUri(providerId);
  pending.set(state, { provider: providerId, clientId, verifier, returnTo, via, demo, popup, redirect, createdAt: Date.now() });
  if (demo) return `${local ? `http://localhost:${config.port}` : config.publicUrl}/oauth/demo/authorize?provider=${providerId}&state=${state}&redirect_uri=${encodeURIComponent(redirect)}`;
  return provider.authorizeUrl({ state, redirectUri: redirect, codeChallenge: challenge });
}

export function peekState(state) { return pending.get(state) || null; }

export async function handleCallback(providerId, query) {
  const provider = byId[providerId];
  const state = query.state;
  const ctx = pending.get(state);
  if (!ctx || ctx.provider !== providerId) throw Object.assign(new Error('La sesión de conexión expiró o no es válida. Vuelve a intentarlo.'), { ctx: null });
  pending.delete(state);
  if (query.error || query.error_code) {
    const msg = query.error_description || query.error_message || query.error_reason || query.error;
    throw Object.assign(new Error(query.error === 'access_denied' ? 'Se canceló la autorización.' : `La plataforma respondió: ${msg}`), { ctx });
  }
  const code = query[provider.callbackCodeParam || 'code'] || query.code;
  if (!code) throw Object.assign(new Error('No llegó el código de autorización.'), { ctx });

  let result;
  try {
    if (ctx.demo) result = demoFinalize(provider, code);
    else {
      const tokenSet = await provider.exchangeCode({ code, redirectUri: ctx.redirect || redirectUri(providerId), codeVerifier: ctx.verifier, query });
      result = await provider.finalize(tokenSet);
    }
  } catch (e) { throw Object.assign(e, { ctx }); }

  const conn = upsertConnection(ctx, provider, result);
  notify(`${provider.name} conectado para ${clientName(ctx.clientId)}${ctx.via === 'invite' ? ' (desde el link del cliente)' : ''}.`, 'success', ctx.clientId);
  propagateTokens(conn);
  // Primera sincronización en segundo plano: rápida (2 meses) y luego el historial completo
  if (conn.status === 'active') quickThenFullSync(conn.id);
  return { ctx, conn };
}

const norm = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const STOP = new Set(['de', 'la', 'el', 'los', 'las', 'y', 'mx', 'mexico', 'oficial', 'official', 'sa', 'cv', 's', 'a', 'the', 'page', 'pagina', 'ads', 'cuenta', 'mxn', 'usd']);
const words = (t) => norm(t).split(' ').filter(w => w.length > 1 && !STOP.has(w));
/** Qué tan parecido es el nombre de una página/cuenta al nombre del cliente (0 a 1). */
export function nameScore(asset, client) {
  const a = norm(asset).replace(/\s/g, ''), c = norm(client).replace(/\s/g, '');
  if (!a || !c) return 0;
  if (a === c) return 1;
  if (c.length >= 4 && (a.includes(c) || c.includes(a))) return 0.9;
  const wa = new Set(words(asset)), wc = words(client); if (!wc.length) return 0;
  return wc.filter(w => wa.has(w) || [...wa].some(x => x.length > 3 && (x.startsWith(w) || w.startsWith(x)))).length / wc.length;
}
/** Preselecciona las páginas/cuentas cuyo nombre coincide con el del cliente. */
export function autoSelect(assets, clientName) {
  const picked = [];
  const best = (list) => { const sc = list.map(a => [a, nameScore(a.name.replace(/^@/, ''), clientName)]).sort((x, y) => y[1] - x[1]); return sc[0] && sc[0][1] >= 0.6 && (!sc[1] || sc[1][1] < sc[0][1]) ? sc[0][0] : null; };
  const types = [...new Set(assets.map(a => a.type))];
  for (const t of types.filter(t => t !== 'ig_account')) { const b = best(assets.filter(a => a.type === t)); if (b) { b.selected = true; picked.push(b.name); } }
  for (const ig of assets.filter(a => a.type === 'ig_account')) {
    if (assets.some(p => p.id === ig.parent && p.selected) || nameScore(ig.name.replace(/^@/, ''), clientName) >= 0.8) { ig.selected = true; picked.push(ig.name); }
  }
  return picked;
}

/** Al reconectar una cuenta usada por varias marcas, todas reciben el token nuevo. */
function propagateTokens(conn) {
  if (conn.demo) return;
  for (const other of db().connections) {
    if (other.id === conn.id || other.provider !== conn.provider || other.account?.id !== conn.account?.id) continue;
    const sel = new Set((other.assets || []).filter(a => a.selected).map(a => a.id));
    Object.assign(other, { tokens: conn.tokens, scopes: conn.scopes, expiresAt: conn.expiresAt, refreshExpiresAt: conn.refreshExpiresAt, dataAccessExpiresAt: conn.dataAccessExpiresAt, updatedAt: Date.now(), lastError: null,
      assets: conn.assets.map(a => ({ ...a, selected: sel.has(a.id) })) });
    if (['needs_reauth', 'expiring'].includes(other.status) && sel.size) { other.status = 'active'; other.statusMsg = ''; }
  }
  store.save();
}

/** Usa una cuenta ya autorizada (p. ej. el Facebook de la agencia) para otro cliente, sin volver a iniciar sesión. */
export function reuseConnection(fromId, clientId, selectedIds) {
  const src = db().connections.find(c => c.id === fromId);
  if (!src) throw new Error('La cuenta origen ya no existe.');
  if (!byId[src.provider].reusable && !src.demo) throw new Error('Esta red no permite compartir la autorización entre clientes.');
  let conn = db().connections.find(c => c.clientId === clientId && c.provider === src.provider && c.account?.id === src.account?.id);
  if (!conn) { conn = { id: uid('con_'), clientId, provider: src.provider, createdAt: Date.now() }; db().connections.push(conn); }
  const sel = new Set(selectedIds || []);
  Object.assign(conn, { demo: src.demo, account: src.account, tokens: src.tokens, scopes: src.scopes, expiresAt: src.expiresAt, refreshExpiresAt: src.refreshExpiresAt, dataAccessExpiresAt: src.dataAccessExpiresAt,
    assets: src.assets.map(a => ({ ...a, selected: sel.has(a.id) })), connectedVia: 'reuse', updatedAt: Date.now(), lastError: null });
  if (!sel.size) { const picked = autoSelect(conn.assets, clientName(clientId)); conn.autoMatched = picked; }
  conn.status = conn.assets.some(a => a.selected) ? 'active' : 'needs_selection';
  conn.statusMsg = conn.status === 'active' ? '' : 'Elige qué cuentas pertenecen a este cliente.';
  store.save();
  notify(`${byId[conn.provider].name} conectado para ${clientName(clientId)} (cuenta ya autorizada).`, 'success', clientId);
  if (conn.status === 'active') quickThenFullSync(conn.id);
  return conn;
}

/** Cuentas autorizadas que se pueden reutilizar (agrupadas por usuario de la plataforma). */
export function authorizedAccounts() {
  const groups = new Map();
  for (const c of db().connections) {
    if (!byId[c.provider]?.reusable && !c.demo) continue;
    if (c.status === 'needs_reauth' || (c.assets || []).length < 1) continue;
    const k = `${c.provider}|${c.account?.id}`; const g = groups.get(k);
    if (!g || (c.updatedAt || 0) > (g.updatedAt || 0)) groups.set(k, { id: c.id, provider: c.provider, providerName: byId[c.provider]?.name, account: c.account, demo: !!c.demo, updatedAt: c.updatedAt, assets: c.assets.map(({ selected, ...a }) => a), clients: [] });
  }
  for (const c of db().connections) { const g = groups.get(`${c.provider}|${c.account?.id}`); if (g) g.clients.push({ clientId: c.clientId, name: clientName(c.clientId), selected: (c.assets || []).filter(a => a.selected).map(a => a.id) }); }
  return [...groups.values()];
}

const syncingNow = new Set();
export function quickThenFullSync(connId) {
  if (syncingNow.has(connId)) return; syncingNow.add(connId);
  setTimeout(async () => {
    try { await syncConnection(connId, { months: Math.min(2, config.syncMonths) }); if (config.syncMonths > 2) await syncConnection(connId); }
    catch { /* queda en la bitácora */ } finally { syncingNow.delete(connId); }
  }, 30);
}
export const isSyncing = (id) => syncingNow.has(id);

/** Conexión directa sin ventana de Meta (p. ej. WhatsApp con token permanente). */
export async function connectWithToken(providerId, clientId, input) {
  const provider = byId[providerId];
  if (!provider?.fromToken) throw new Error('Esta red no se puede conectar con token.');
  if (!db().state?.clients?.some(c => c.id === clientId)) throw new Error('Cliente no encontrado.');
  const r = await provider.fromToken(input);
  const conn = upsertConnection({ clientId, via: 'token', demo: false }, provider, r);
  notify(`${provider.name} conectado para ${clientName(clientId)} (token permanente).`, 'success', clientId);
  if (conn.status === 'active') quickThenFullSync(conn.id);
  return conn;
}

function upsertConnection(ctx, provider, r) {
  const list = db().connections;
  let conn = list.find(c => c.clientId === ctx.clientId && c.provider === provider.id && c.account?.id === r.account?.id);
  const now = Date.now();
  if (conn) {
    // Reconexión: conservar qué activos estaban seleccionados
    const prevSel = new Set((conn.assets || []).filter(a => a.selected).map(a => a.id));
    r.assets.forEach(a => { if (prevSel.size) a.selected = prevSel.has(a.id); });
  } else {
    conn = { id: uid('con_'), clientId: ctx.clientId, provider: provider.id, createdAt: now };
    list.push(conn);
  }
  Object.assign(conn, {
    demo: !!ctx.demo,
    account: r.account,
    assets: r.assets,
    tokens: encrypt(r.tokens),
    scopes: r.scopes || [],
    expiresAt: r.expiresAt || null,
    refreshExpiresAt: r.refreshExpiresAt || null,
    dataAccessExpiresAt: r.dataAccessExpiresAt || null,
    autoMatched: (!r.assets.some(a => a.selected) && r.assets.length > 1) ? autoSelect(r.assets, clientName(ctx.clientId)) : [],
    status: r.assets.some(a => a.selected) ? 'active' : 'needs_selection',
    statusMsg: r.assets.length === 0 ? (r.emptyMsg || 'La cuenta no tiene páginas o perfiles disponibles con estos permisos.') : (r.assets.some(a => a.selected) ? '' : 'Elige qué cuentas pertenecen a este cliente.'),
    connectedVia: ctx.via || 'agency',
    updatedAt: now,
    lastError: null,
  });
  store.save();
  return conn;
}

// ---------------------------------------------------------------- tokens
export async function getTokens(conn, { forceRefresh = false } = {}) {
  let tokens = decrypt(conn.tokens);
  const provider = byId[conn.provider];
  const expiring = conn.expiresAt && conn.expiresAt - Date.now() < 5 * 60000;
  if ((expiring || forceRefresh) && tokens.refresh_token && (provider.refresh || conn.demo)) {
    const r = conn.demo ? demoRefresh(tokens) : await provider.refresh(tokens);
    if (r) {
      tokens = r.tokens;
      conn.tokens = encrypt(tokens);
      conn.expiresAt = r.expiresAt || conn.expiresAt;
      if (r.refreshExpiresAt) conn.refreshExpiresAt = r.refreshExpiresAt;
      conn.lastRefreshAt = Date.now();
      store.save();
      log(conn, 'refresh', 'ok', 'Token renovado automáticamente');
    }
  } else if (conn.expiresAt && conn.expiresAt < Date.now() && !tokens.refresh_token) {
    markReauth(conn, 'El acceso caducó. Pide al cliente que reconecte la cuenta.');
    throw new Error(conn.statusMsg);
  }
  return tokens;
}

function markReauth(conn, msg) {
  const was = conn.status;
  conn.status = 'needs_reauth'; conn.statusMsg = msg; conn.lastError = msg; conn.updatedAt = Date.now();
  if (was !== 'needs_reauth') notify(`⚠ ${byId[conn.provider].name} de ${clientName(conn.clientId)} necesita reconexión: ${msg}`, 'danger', conn.clientId);
  store.save();
}

/** Renueva los tokens que vencen pronto (TikTok 24 h, X 2 h, Google 1 h, LinkedIn 60 d). */
export async function refreshExpiring() {
  for (const conn of db().connections) {
    if (conn.status === 'needs_reauth' || !conn.expiresAt) continue;
    if (conn.expiresAt - Date.now() > 30 * 60000) continue;
    try { await getTokens(conn); }
    catch (e) { if (e.needsReauth) markReauth(conn, e.message); else log(conn, 'refresh', 'error', e.message); }
  }
}

/** Revisa que cada conexión siga viva y avisa antes de que caduque el acceso de Meta (90 días). */
export async function checkHealth(conn) {
  const provider = byId[conn.provider];
  try {
    const tokens = await getTokens(conn);
    if (!conn.demo && provider.health) {
      const h = await provider.health(conn, tokens);
      if (!h.ok) { markReauth(conn, h.message); return conn; }
      if (h.dataAccessExpiresAt) conn.dataAccessExpiresAt = h.dataAccessExpiresAt;
    }
    conn.lastCheckAt = Date.now();
    const soon = (t) => t && t - Date.now() < 7 * DAY;
    const noRefresh = !tokens.refresh_token && !conn.demo;
    if (soon(conn.dataAccessExpiresAt) || soon(conn.refreshExpiresAt) || (noRefresh && soon(conn.expiresAt))) {
      if (conn.status !== 'expiring') notify(`${provider.name} de ${clientName(conn.clientId)} vence pronto. Manda el link de reconexión al cliente.`, 'warning', conn.clientId);
      conn.status = 'expiring'; conn.statusMsg = 'El acceso vence en menos de 7 días: reconecta para renovarlo.';
    } else if (conn.status !== 'needs_selection') { conn.status = 'active'; conn.statusMsg = ''; }
    store.save();
  } catch (e) {
    if (e.needsReauth) markReauth(conn, e.message);
    else { conn.lastError = e.message; store.save(); }
  }
  return conn;
}

// ---------------------------------------------------------------- sincronización
export async function syncConnection(connId, { months = config.syncMonths } = {}) {
  const conn = db().connections.find(c => c.id === connId);
  if (!conn) throw new Error('Conexión no encontrada');
  const provider = byId[conn.provider];
  if (!(conn.assets || []).some(a => a.selected)) { conn.status = 'needs_selection'; conn.statusMsg = 'Elige qué cuentas pertenecen a este cliente.'; store.save(); return { skipped: true }; }
  const ranges = monthsBack(months);
  try {
    const tokens = await getTokens(conn);
    const res = conn.demo ? demoSync(provider, conn, { months: ranges }) : await provider.sync(conn, tokens, { months: ranges });
    mergeMetrics(conn, res, ranges);
    conn.lastSyncAt = Date.now();
    conn.lastError = res.warnings?.length ? res.warnings.slice(0, 3).join(' · ') : null;
    if (conn.status === 'needs_reauth' || conn.status === 'error') { conn.status = 'active'; conn.statusMsg = ''; }
    store.save();
    log(conn, 'sync', res.warnings?.length ? 'partial' : 'ok', res.warnings?.length ? `${res.warnings.length} advertencias` : 'Métricas actualizadas');
    return { ok: true, warnings: res.warnings || [] };
  } catch (e) {
    if (e.needsReauth) markReauth(conn, e.message);
    else { conn.lastError = e.message; store.save(); }
    log(conn, 'sync', 'error', e.message);
    return { ok: false, error: e.message };
  }
}

function mergeMetrics(conn, res, ranges) {
  const d = db();
  const byConn = ((d.metrics[conn.clientId] ??= {})[conn.id] ??= {});
  const syncedKeys = new Set(ranges.map(r => r.key));
  for (const [net, months] of Object.entries(res.monthly || {})) {
    const store_ = (byConn[net] ??= {});
    // Se reemplazan los meses sincronizados; se conserva el seguidor histórico (no hay API de histórico)
    for (const key of syncedKeys) {
      if (!months[key]) continue;
      const prevFollowers = store_[key]?.followers;
      store_[key] = { ...months[key] };
      if (store_[key].followers === undefined && prevFollowers !== undefined) store_[key].followers = prevFollowers;
    }
  }
  (d.ads[conn.clientId] ??= {})[conn.id] = res.ads || [];
  if (res.demographics && Object.keys(res.demographics).length) Object.assign((d.demographics[conn.clientId] ??= {}), res.demographics);
}

export async function syncClient(clientId) {
  const conns = db().connections.filter(c => c.clientId === clientId);
  const results = [];
  for (const c of conns) results.push({ id: c.id, provider: c.provider, ...(await syncConnection(c.id)) });
  return results;
}

let syncing = false;
export async function syncAll() {
  if (syncing) return; syncing = true;
  try {
    for (const c of [...db().connections]) {
      if (c.status === 'needs_reauth') continue;
      await checkHealth(c);
      if (c.status !== 'needs_reauth') await syncConnection(c.id);
    }
    db().meta.lastDailySync = new Date().toISOString();
    store.save();
  } finally { syncing = false; }
}

// ---------------------------------------------------------------- reporte para el panel
const SUMMABLE_FOLLOWERS = ['facebook', 'instagram', 'tiktok', 'youtube', 'linkedin', 'x'];

export function buildAnalytics(clientId) {
  const d = db();
  const perConn = d.metrics[clientId] || {};
  const conns = d.connections.filter(c => c.clientId === clientId);
  const merged = {}; // net -> key -> row
  for (const [connId, nets] of Object.entries(perConn)) {
    if (!conns.find(c => c.id === connId)) continue;
    for (const [net, months] of Object.entries(nets)) for (const [key, row] of Object.entries(months)) {
      const target = ((merged[net] ??= {})[key] ??= {});
      for (const [k, v] of Object.entries(row)) target[k] = (target[k] || 0) + v;
    }
  }
  const keys = [...new Set(Object.values(merged).flatMap(m => Object.keys(m)))].sort();
  const multiYear = new Set(keys.map(k => k.slice(0, 4))).size > 1;
  const short = { facebook: 'fb', instagram: 'ig' };
  const monthly = keys.map(key => {
    const row = { mes: monthLabel(key) + (multiYear ? ` ${key.slice(2, 4)}` : ''), key };
    for (const net of Object.keys(merged)) if (merged[net][key]) row[short[net] || net] = merged[net][key];
    return row;
  });
  const latestFollowers = {};
  for (const net of SUMMABLE_FOLLOWERS) {
    const m = merged[net]; if (!m) continue;
    const k = Object.keys(m).sort().reverse().find(x => m[x].followers !== undefined);
    if (k) latestFollowers[net] = m[k].followers;
  }
  const ads = Object.entries(d.ads[clientId] || {}).filter(([cid]) => conns.find(c => c.id === cid)).flatMap(([, list]) => list);
  return {
    source: 'api',
    totalFollowers: Object.values(latestFollowers).reduce((a, b) => a + b, 0),
    followersByNetwork: latestFollowers,
    networks: Object.keys(merged),
    monthly,
    ads,
    demographics: d.demographics[clientId] || {},
    lastSync: conns.reduce((m, c) => Math.max(m, c.lastSyncAt || 0), 0) || null,
    hasDemo: conns.some(c => c.demo),
  };
}

// ---------------------------------------------------------------- publicación
/** Publica un post en UNA red (con su copy y formato de esa red). */
export async function publishPost(clientId, post, network = null) {
  const net = network || networksOf(post)[0];
  const p = forNetwork(post, net);
  // Los artes subidos al panel se publican con la dirección pública actual (túnel o dominio)
  p.mediaUrl = String(p.mediaUrl || '').split(/\s*[\n,]\s*/).filter(Boolean).map(u => { const m = u.match(/\/files\/(f_[a-zA-Z0-9]+\.[a-z0-9]+)/); return m ? `${config.publicUrl}/files/${m[1]}` : u; }).join('\n');
  // Portada del Reel (si la subieron): Instagram la usa como miniatura
  const cv = post.cover?.url || ''; const cm = cv.match(/\/files\/(f_[a-zA-Z0-9]+\.[a-z0-9]+)/);
  p.coverUrl = cm ? `${config.publicUrl}/files/${cm[1]}` : (/^https?:/.test(cv) ? cv : '');
  // Archivos que están en esta computadora: se mandan directo a la red (no dependen del túnel)
  const localOf = (u) => { const m = String(u || '').match(/\/files\/(f_[a-zA-Z0-9]+\.[a-z0-9]+)/); if (!m) return null; const f = path.join(DATA_DIR, 'uploads', m[1]); return fs.existsSync(f) ? f : null; };
  p.localFiles = String(p.mediaUrl || '').split(/\s*[\n,]\s*/).filter(Boolean).map(localOf);
  p.localCover = localOf(cv);
  const direct = PUBLISHERS[net] === 'meta' && p.localFiles.length && p.localFiles.every(Boolean);
  const localMedia = !direct && p.mediaUrl && /\/\/(localhost|127\.0\.0\.1)[:/]/.test(p.mediaUrl);
  const key = logKey(post.id, net);
  const entry = (db().publishLog[key] = { status: 'publishing', at: Date.now(), platform: net, clientId, postId: post.id });
  store.save();
  if (MANUAL_NETWORKS.includes(net)) {
    Object.assign(entry, { status: 'manual', at: Date.now(), error: null });
    notify(`Recordatorio: "${post.internalTitle || 'post'}" va en ${net} hoy (${clientName(clientId)}). Esta red se publica manualmente.`, 'warning', clientId);
    store.save(); return entry;
  }
  const extras = manualExtras(post, net);
  if (extras.length) { // Meta no lo permite por API: se avisa con todo listo en vez de publicarlo incompleto
    const what = extras[0] === 'link' ? `el enlace ${post.storyLink}` : `los colaboradores ${collabsOf(post, net).join(', ')}`;
    Object.assign(entry, { status: 'manual', at: Date.now(), error: null, reason: extras[0] });
    notify(`Toca publicar "${post.internalTitle || 'post'}" en ${net} con ${what} (${clientName(clientId)}). Meta solo deja agregarlo desde Meta Business Suite o la app.`, 'warning', clientId);
    store.save(); return entry;
  }
  const providerId = PUBLISHERS[net];
  let conn = null;
  try {
    if (!providerId) throw new Error(`Todavía no se publica automáticamente en ${net}.`);
    if (localMedia && !conn?.demo && !db().connections.find(c => c.clientId === clientId && c.provider === providerId)?.demo) throw new Error(`${net} descarga el arte desde tu panel, y ahora solo existe en esta computadora. Publica el panel en internet (Ajustes → Internet y acceso) y vuelve a intentar.`);
    // Si hay varios administradores conectados, usa el que tiene la página/perfil de esa red
    const wantType = { Facebook: 'fb_page', Instagram: 'ig_account' }[net];
    const cands = db().connections.filter(c => c.clientId === clientId && c.provider === providerId && c.status !== 'needs_reauth');
    conn = (wantType && cands.find(c => (c.assets || []).some(a => a.selected && a.type === wantType))) || cands[0];
    if (!conn) throw new Error(`Conecta ${byId[providerId].name} de este cliente para publicar en ${net}.`);
    const tokens = await getTokens(conn);
    const r = conn.demo ? { id: 'demo_' + uid(), permalink: null, demo: true } : await byId[providerId].publish(conn, tokens, p);
    Object.assign(entry, { status: r.pending ? 'processing' : 'published', at: Date.now(), externalId: r.id, permalink: r.permalink || null, demo: !!r.demo, error: null, warning: r.warning || null });
    notify(`Publicado en ${net}: "${post.internalTitle || 'post'}" (${clientName(clientId)})${r.demo ? ' — simulado' : ''}.${r.warning ? ' ' + r.warning : ''}`, r.warning ? 'warning' : 'success', clientId);
  } catch (e) {
    if (e.needsReauth && conn) markReauth(conn, e.message);
    Object.assign(entry, { status: 'failed', at: Date.now(), error: e.message });
    notify(`No se pudo publicar "${post.internalTitle || 'post'}" en ${net}: ${e.message}`, 'danger', clientId);
  }
  store.save();
  return entry;
}

/** Busca en Meta las páginas de Facebook escritas como colaboradoras. */
export async function checkCollab(clientId, names) {
  const list = collabsOf({ collabs: { Facebook: names } }, 'Facebook');
  if (!list.length) throw new Error('Escribe al menos una página.');
  const conn = db().connections.find(c => c.clientId === clientId && c.provider === 'meta' && c.status !== 'needs_reauth' && (c.assets || []).some(a => a.selected && a.type === 'fb_page'));
  if (!conn) throw new Error('Conecta primero la página de Facebook de este cliente en Conexiones.');
  if (conn.demo) return { demo: true, pages: list.map(n => ({ input: n, id: n, name: n })) };
  return { pages: await byId.meta.findPages(conn, await getTokens(conn), list) };
}

/** Publica en todas las redes del post que aún no estén publicadas. */
export async function publishAll(clientId, post, { onlyPending = true } = {}) {
  const out = {};
  for (const net of networksOf(post)) {
    const prev = db().publishLog[logKey(post.id, net)];
    const freed = prev?.status === 'manual' && prev.reason && !manualExtras(post, net).length; // ya no necesita publicarse a mano
    if (onlyPending && prev && !freed && ['published', 'processing', 'manual'].includes(prev.status)) { out[net] = prev; continue; }
    out[net] = await publishPost(clientId, post, net);
  }
  return out;
}

// ---------------------------------------------------------------- avisos y bitácora
export function notify(text, type = 'info', clientId = null) {
  const list = db().notifications;
  const n = { id: uid('n_'), text, type, clientId, at: Date.now(), read: false };
  list.unshift(n);
  if (list.length > 200) list.length = 200;
  store.save();
  live.notified(n);
}

function log(conn, action, result, message) {
  const list = db().syncLog;
  list.unshift({ at: Date.now(), connId: conn.id, clientId: conn.clientId, provider: conn.provider, action, result, message });
  if (list.length > 500) list.length = 500;
}

/** Conexiones de clientes que ya se borraron: se quitan en silencio (sin tocar permisos en Meta). */
export function cleanOrphanConnections() {
  const d = db(); const ids = new Set((d.state?.clients || []).map(c => c.id));
  if (!ids.size) return 0; // estado aún no cargado: no borrar nada
  const before = d.connections.length;
  d.connections = d.connections.filter(c => ids.has(c.clientId));
  const removed = before - d.connections.length;
  if (removed) { for (const k of Object.keys(d.metrics || {})) if (!ids.has(k)) delete d.metrics[k]; for (const k of Object.keys(d.ads || {})) if (!ids.has(k)) delete d.ads[k]; store.save(); }
  return removed;
}

export function clientName(clientId) {
  return db().state?.clients?.find(c => c.id === clientId)?.name || 'cliente';
}

export function publicConnection(c) {
  const { tokens, ...rest } = c;
  return { ...rest, providerName: byId[c.provider]?.name, reusable: !!(byId[c.provider]?.reusable || c.demo), syncing: syncingNow.has(c.id) };
}

export async function removeConnection(id) {
  const d = db();
  const conn = d.connections.find(c => c.id === id);
  if (!conn) return false;
  // Varias marcas (y WhatsApp) comparten el mismo inicio de sesión de Facebook: retirar los permisos
  // en Meta desconectaría a TODAS. Solo se retiran si nadie más usa esa cuenta.
  const META_FAMILY = ['meta', 'whatsapp'];
  const shared = d.connections.some(c => c.id !== id && !c.demo && c.account?.id && c.account.id === conn.account?.id
    && (c.provider === conn.provider || (META_FAMILY.includes(c.provider) && META_FAMILY.includes(conn.provider))));
  if (!conn.demo && !shared) { try { await byId[conn.provider].revoke?.(conn, decrypt(conn.tokens)); } catch { /* best effort */ } }
  d.connections = d.connections.filter(c => c.id !== id);
  if (d.metrics[conn.clientId]) delete d.metrics[conn.clientId][id];
  if (d.ads[conn.clientId]) delete d.ads[conn.clientId][id];
  store.save();
  return true;
}
