// Links para el cliente (aprobar contenido, ver reporte, completar brief) y cambios
// que el cliente hace sobre el estado del CRM sin pisar lo que edita el equipo.
import crypto from 'node:crypto';
import * as store from './db.js';
import * as live from './live.js';
import { randomToken, uid } from './crypto.js';
import { buildAnalytics } from './engine.js';
import { ORGANIC, PAID, SNAPSHOT, computeOrganic, computeCampaign, campaignKey } from './metrics.js';
import { monthLabel } from './time.js';
import { networksOf, copyFor, formatFor, isStory, isReel } from './posts.js';
const hasReel = (p) => networksOf(p).some(n => isReel(formatFor(p, n))) || isReel(p.format);
const allStory = (p) => networksOf(p).every(n => isStory(formatFor(p, n)));

const db = () => store.get();
export const findClient = (id) => db().state?.clients?.find(c => c.id === id) || null;

// ------------------------------------------------------------ comentarios tipo Frame.io
const clamp01 = (n) => Math.max(0, Math.min(1, Math.round(Number(n) * 10000) / 10000));
/** Punto exacto (x, y de 0 a 1), archivo del carrusel y segundo del video donde va el comentario */
export function cleanAnchor(a) {
  if (!a || typeof a !== 'object') return null;
  const out = { asset: Math.max(0, Math.min(20, parseInt(a.asset, 10) || 0)) };
  if (a.x !== undefined && a.y !== undefined && isFinite(a.x) && isFinite(a.y)) { out.x = clamp01(a.x); out.y = clamp01(a.y); }
  if (a.t !== undefined && isFinite(a.t) && a.t >= 0) out.t = Math.round(Number(a.t) * 100) / 100;
  return out;
}
/** Dibujos sobre la imagen o el cuadro del video: lápiz, flecha, círculo o rectángulo */
export function cleanDrawing(d) {
  if (!Array.isArray(d)) return null;
  const shapes = d.slice(0, 30).map(s => ({
    tool: ['pen', 'arrow', 'circle', 'rect'].includes(s?.tool) ? s.tool : 'pen',
    color: /^#[0-9a-f]{6}$/i.test(s?.color || '') ? s.color : '#ef4444',
    pts: (Array.isArray(s?.pts) ? s.pts : []).slice(0, 600).filter(p => Array.isArray(p) && isFinite(p[0]) && isFinite(p[1])).map(p => [clamp01(p[0]), clamp01(p[1])]),
  })).filter(s => s.pts.length >= 2);
  return shapes.length ? shapes : null;
}
export const pubComment = (c) => ({ id: c.id, author: c.author, text: c.text, at: c.at || null, time: c.time || '', fromClient: c.from === 'cliente' || c.author === 'Cliente', version: c.version || 1,
  anchor: c.anchor || null, drawing: c.drawing || null, parentId: c.parentId || null, resolved: !!c.resolved, resolvedBy: c.resolvedBy || null });

// ------------------------------------------------------------ operaciones del cliente
/** Aplica un cambio del cliente al estado. Es idempotente (se puede re-aplicar sin duplicar). */
export function applyOp(state, op) {
  const client = state?.clients?.find(c => c.id === op.clientId);
  if (!client) return false;
  if (op.op === 'review') {
    const post = (client.parrilla || []).find(p => p.id === op.postId);
    if (!post) return false;
    const ver = currentVersion(post) || 1;
    if (op.comment) {
      post.clientComments ||= [];
      if (!post.clientComments.some(c => c.id === op.comment.id)) post.clientComments.push({ ...op.comment, version: op.comment.version || ver });
    }
    if (op.decision) {
      post.review = { ...(post.review || {}), status: op.decision, by: op.name || 'Cliente', at: op.at, version: ver };
      (post.reviewHistory ||= []).push({ status: op.decision, by: op.name || 'Cliente', at: op.at, version: ver });
      if (!['programado', 'publicado'].includes(post.status)) post.status = op.decision;
    }
    return true;
  }
  if (op.op === 'review_resolve') {
    const post = (client.parrilla || []).find(p => p.id === op.postId); if (!post) return false;
    const c = (post.clientComments || []).find(x => x.id === op.commentId); if (!c) return false;
    c.resolved = !!op.resolved; c.resolvedBy = op.resolved ? op.name || 'Cliente' : null; c.resolvedAt = op.resolved ? op.at : null;
    return true;
  }
  if (op.op === 'art') {
    // Nueva versión del arte final subida por el equipo de diseño
    const post = (client.parrilla || []).find(p => p.id === op.postId);
    if (!post) return false;
    post.artVersions ||= [];
    if (!post.artVersions.length && (post.assets || []).length) post.artVersions.push({ id: 'av_ini_' + post.id, n: 1, at: post.createdAt || op.version.at, by: 'Arte inicial', note: '', assets: post.assets.map(a => ({ ...a })) });
    if (!post.artVersions.some(v => v.id === op.version.id)) {
      post.artVersions.push({ ...op.version, n: post.artVersions.length + 1 });
      post.assets = op.version.assets.map(a => ({ ...a }));
      post.artStatus = 'entregado';
      post.artUpdatedAt = op.version.at;
    }
    return true;
  }
  if (op.op === 'cover') {
    const post = (client.parrilla || []).find(p => p.id === op.postId); if (!post) return false;
    post.cover = op.cover; post.artUpdatedAt = Date.now(); return true;
  }
  if (op.op === 'artComment') {
    const post = (client.parrilla || []).find(p => p.id === op.postId);
    if (!post) return false;
    post.artComments ||= [];
    if (!post.artComments.some(c => c.id === op.comment.id)) post.artComments.push({ ...op.comment, version: op.comment.version || currentVersion(post) || null });
    return true;
  }
  // ---- tablero de ideas compartido (equipo o cliente)
  if (op.op === 'idea_add') {
    client.ideas ||= [];
    if (!client.ideas.some(i => i.id === op.idea.id)) client.ideas.unshift(op.idea);
    return true;
  }
  if (['idea_vote', 'idea_comment', 'idea_move', 'idea_edit'].includes(op.op)) {
    const idea = (client.ideas || []).find(i => i.id === op.ideaId); if (!idea) return false;
    if (op.op === 'idea_vote') { idea.votes ||= []; const k = String(op.name || '').toLowerCase(); const i = idea.votes.findIndex(v => String(v.name).toLowerCase() === k); if (i > -1) idea.votes.splice(i, 1); else idea.votes.push({ name: op.name, at: op.at }); }
    if (op.op === 'idea_comment') { idea.comments ||= []; if (!idea.comments.some(c => c.id === op.comment.id)) idea.comments.push(op.comment); }
    if (op.op === 'idea_move' && ['nueva', 'aprobada', 'descartada'].includes(op.status)) idea.status = op.status;
    if (op.op === 'idea_edit') { if (op.title) idea.title = op.title; if (op.notes !== undefined) idea.notes = op.notes; }
    return true;
  }
  if (op.op === 'brief') {
    client.strategy ||= {};
    client.briefLog ||= [];
    if (client.briefLog.some(b => b.id === op.id)) return true;
    for (const [field, value] of Object.entries(op.answers || {})) {
      const v = String(value || '').trim(); if (!v) continue;
      const cur = String(client.strategy[field] || '').trim();
      client.strategy[field] = cur ? `${cur}\n\n— Respuesta del cliente (${new Date(op.at).toLocaleDateString('es-MX')}): ${v}` : v;
    }
    client.briefLog.push({ id: op.id, by: op.name || 'Cliente', at: op.at, fields: Object.keys(op.answers || {}) });
    return true;
  }
  return false;
}

export function mutateState(op) {
  const d = db();
  if (!d.state) throw new Error('El panel aún no tiene datos.');
  if (!applyOp(d.state, op)) throw new Error('No se encontró el contenido.');
  d.stateVersion++; d.stateUpdatedAt = Date.now();
  (d.stateEvents ||= []).push({ version: d.stateVersion, op });
  if (d.stateEvents.length > 1000) d.stateEvents.splice(0, d.stateEvents.length - 1000);
  store.save();
  live.stateChanged(d.stateVersion, { clientId: op.clientId, kind: op.op, postId: op.postId || null });
}

/** Si entre la versión del panel y la actual solo hubo cambios del cliente, se fusionan. */
export function mergeIfOnlyClientOps(incoming, baseVersion) {
  const d = db();
  const missing = d.stateVersion - baseVersion;
  const events = (d.stateEvents || []).filter(e => e.version > baseVersion);
  if (missing <= 0 || events.length !== missing) return null;
  for (const e of events) applyOp(incoming, e.op);
  return events.map(e => e.op);
}

// ------------------------------------------------------------ links
export function createShare({ type, clientId, scope = {}, days = 30, title = '' }) {
  const share = { token: randomToken(18), type, clientId, scope, title, createdAt: Date.now(), expiresAt: Date.now() + Math.min(180, Math.max(1, days)) * 86400000 };
  (db().shares ||= []).push(share); store.save();
  return share;
}
// Contraseña opcional del link (se guarda cifrada con sal, nunca en texto)
export function setSharePassword(share, pass) {
  if (!pass) { delete share.passHash; delete share.passSalt; return; }
  share.passSalt = randomToken(8); share.passHash = crypto.createHash('sha256').update(share.passSalt + ':' + String(pass)).digest('hex');
}
export function shareUnlocked(share, given) {
  if (!share.passHash) return true;
  const h = crypto.createHash('sha256').update(share.passSalt + ':' + String(given || '')).digest('hex');
  return h.length === share.passHash.length && crypto.timingSafeEqual(Buffer.from(h), Buffer.from(share.passHash));
}
export const findShare = (token) => (db().shares || []).find(s => s.token === token && s.expiresAt > Date.now()) || null;

// ------------------------------------------------------------ vista de revisión
function postsInScope(client, scope) {
  const all = client.parrilla || [];
  if (scope.gridId) return all.filter(p => p.gridId === scope.gridId).sort((a, b) => (a.gridOrder ?? 1e9) - (b.gridOrder ?? 1e9) || (a.date || '9999').localeCompare(b.date || '9999'));
  if (Array.isArray(scope.postIds)) return all.filter(p => scope.postIds.includes(p.id)); // nunca abre más que lo asignado
  if (scope.month) return all.filter(p => (p.date || '').startsWith(scope.month));
  return all.filter(p => p.status !== 'publicado');
}

// Archivo para mostrar fuera del panel: original + versiones ligeras (miniatura, web, portada)
export const pubAsset = (a) => { const o = { url: a.url, type: a.type, name: a.name }; for (const k of ['thumb', 'web', 'poster']) if (a[k]) o[k] = a[k]; return o; };
export const pubCover = (c) => (c && c.url ? pubAsset(c) : null);

// ---------- versiones del arte: cada comentario y decisión queda ligado a la versión que se vio
export const currentVersion = (p) => (p.artVersions || []).length ? p.artVersions[p.artVersions.length - 1].n || p.artVersions.length : ((p.assets || []).length ? 1 : 0);
/** Versiones a mostrar: si el post tiene arte que no está en el historial (subido antes), cuenta como versión 1. */
export function versionsOf(p) {
  const vs = (p.artVersions || []).map(v => ({ n: v.n, at: v.at, by: v.by || '', note: v.note || '', assets: (v.assets || []).map(a => pubAsset(a)) }));
  if (!vs.length && (p.assets || []).length) vs.push({ n: 1, at: p.createdAt || null, by: '', note: '', assets: p.assets.map(a => pubAsset(a)) });
  return vs;
}

export function reviewPayload(share) {
  const client = findClient(share.clientId);
  if (!client) return null;
  const scope = share.scope || {};
  let posts = postsInScope(client, scope);
  if (!scope.gridId) posts = posts.sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999') || (a.time || '').localeCompare(b.time || ''));
  const grid = scope.gridId ? (client.grids || []).find(g => g.id === scope.gridId) : null;
  return {
    type: 'review', title: share.title, scope, security: { noDownload: !!share.noDownload, watermark: !!share.watermark }, client: { name: client.name }, brand: brandOf(client), grid: grid ? { id: grid.id, name: grid.name, note: grid.note || '' } : null,
    posts: posts.map(p => ({
      id: p.id, date: p.date || '', time: p.date ? p.time : '', dateTentative: !!p.dateTentative, platform: networksOf(p)[0], networks: networksOf(p), format: p.format, title: p.internalTitle, pilar: p.pilar,
      copies: Object.fromEntries(networksOf(p).map(n => [n, isStory(formatFor(p, n)) ? '' : copyFor(p, n)]).filter(([, t]) => t !== (p.copyOut || ''))),
      formats: Object.fromEntries(networksOf(p).filter(n => formatFor(p, n) !== p.format).map(n => [n, formatFor(p, n)])),
      copy: allStory(p) ? '' : p.copyOut || '', hashtags: allStory(p) ? '' : p.hashtags || '', assets: (p.assets || []).map(a => pubAsset(a)), cover: hasReel(p) ? pubCover(p.cover) : null,
      link: p.finalLink || '', storyLink: networksOf(p).some(n => isStory(formatFor(p, n))) ? p.storyLink || '' : '', status: p.status, review: p.review || null,
      script: (p.scriptData || []).filter(s => s.txt || s.vis).map(s => ({ txt: s.txt, vis: s.vis })),
      slides: (p.carouselData || []).filter(s => s.copy || s.vis).map(s => ({ copy: s.copy, vis: s.vis })),
      comments: (p.clientComments || []).filter(c => !c.internal).map(pubComment),
      versions: versionsOf(p), version: currentVersion(p) || 1,
    })),
  };
}

// Medidas recomendadas por formato (para el equipo de arte)
export function sizeFor(format = '', net = '') {
  const f = String(format);
  if (/story|reel|9:16|snack|tiktok/i.test(f) || net === 'TikTok') return '1080 × 1920 px (9:16) · deja libres 250 px arriba y abajo para textos de la app';
  if (/1:1|cuadrad/i.test(f)) return '1080 × 1080 px (1:1)';
  if (/16:9|horizontal|youtube/i.test(f) || net === 'YouTube') return '1920 × 1080 px (16:9)';
  if (/texto/i.test(f)) return 'Sin arte (solo texto)';
  return '1080 × 1350 px (4:5)';
}

/** Tablero de ideas compartido. mode 'team' puede mover y editar; 'client' agrega, vota y comenta. */
export function ideasPayload(share) {
  const client = findClient(share.clientId); if (!client) return null;
  const team = share.scope?.mode === 'team';
  const ideas = (client.ideas || []).filter(i => team || i.status !== 'descartada');
  return {
    type: 'ideas', mode: team ? 'team' : 'client', title: share.title, client: { name: client.name }, brand: brandOf(client),
    pillars: String(client.strategy?.pillars || '').split('\n').map(x => x.replace(/^[-•*\d.)\s]+/, '').trim()).filter(Boolean),
    ideas: ideas.map(i => ({ id: i.id, title: i.title, notes: i.notes || '', format: i.format || '', pilar: i.pilar || '', status: i.status || 'nueva', color: i.color || '', by: i.by || '', from: i.from || 'equipo', createdAt: i.createdAt || null, votes: (i.votes || []).map(v => v.name), comments: (i.comments || []).map(c => ({ id: c.id, author: c.author, text: c.text, at: c.at, from: c.from })) })),
  };
}

/** Lo que ve el equipo de arte: lineamientos de cada post, arte actual y versiones. */
export function artPayload(share) {
  const client = findClient(share.clientId);
  if (!client) return null;
  const scope = share.scope || {};
  let posts = postsInScope(client, scope);
  if (!scope.gridId) posts = posts.sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999'));
  const single = Array.isArray(scope.postIds) && scope.postIds.length === 1; // link de un solo post para producción audiovisual
  if (single && !posts.length) return null;
  const grid = scope.gridId ? (client.grids || []).find(g => g.id === scope.gridId) : null;
  const st = client.strategy || {};
  return {
    type: 'art', single, title: share.title, client: { name: client.name }, brand: brandOf(client), grid: grid ? { id: grid.id, name: grid.name, note: grid.note || '' } : null,
    brandGuide: [
      ...[['tone', 'Tono de voz'], ['visual', 'Identidad visual'], ['forbidden', 'Temas prohibidos'], ['cta', 'Llamado a la acción']].filter(([k]) => (!single || k === 'visual') && String(st[k] || '').trim()).map(([k, l]) => ({ k: l, v: String(st[k]).slice(0, 1500) })),
      ...Object.values(client.brandBlocks || {}).flat().filter(b => b && b.type === 'palette' && (b.colors || []).length).map(b => ({ k: b.title || 'Paleta de colores', v: b.colors.map(cl => `${cl.name}: ${cl.hex}`).join('\n') })),
    ],
    posts: posts.map(p => ({
      id: p.id, title: p.internalTitle, date: p.date || '', dateTentative: !!p.dateTentative, networks: networksOf(p), format: p.format, pilar: p.pilar || '', funnel: p.funnel || '',
      formats: Object.fromEntries(networksOf(p).map(n => [n, formatFor(p, n)])),
      sizes: [...new Set(networksOf(p).map(n => sizeFor(formatFor(p, n), n)))],
      copy: p.copyOut || '', hashtags: p.hashtags || '', references: p.references || '', notes: p.notes || '', storyLink: p.storyLink || '', folder: p.folder || '', link: p.finalLink || '',
      script: (p.scriptData || []).filter(s => s.txt || s.vis || s.fol).map(s => ({ txt: s.txt, vis: s.vis, fol: s.fol || '' })),
      duration: p.duration || '',
      slides: (p.carouselData || []).filter(s => s.copy || s.vis).map(s => ({ copy: s.copy, vis: s.vis })),
      copyIn: [['title', 'Título'], ['subtitle', 'Subtítulo'], ['copyin', 'Copy in'], ['features', 'Características clave'], ['promo', 'Oferta / promo'], ['cta', 'CTA visual'], ['details', 'Indicaciones de diseño']].map(([k, l]) => ({ label: l, value: String(p['img_' + k] || '').trim() })).filter(x => x.value),
      copiesOut: networksOf(p).filter(n => !isStory(formatFor(p, n))).map(n => ({ network: n, text: copyFor(p, n) })).filter(x => x.text),
      assets: (p.assets || []).map(a => pubAsset(a)), cover: pubCover(p.cover),
      versions: (p.artVersions || []).map(v => ({ id: v.id, n: v.n, at: v.at, by: v.by, note: v.note || '', assets: (v.assets || []).map(a => pubAsset(a)) })),
      status: p.status, review: p.review ? { status: p.review.status, by: p.review.by, at: p.review.at } : null, artStatus: p.artStatus || (p.assets?.length ? 'entregado' : 'pendiente'),
      comments: [...(p.clientComments || []).filter(c => !single || !c.internal).map(c => ({ id: c.id, author: c.author, text: c.text, at: c.at || 0, time: c.time || '', from: 'cliente', version: c.version || 1 })),
        ...(p.artComments || []).map(c => ({ id: c.id, author: c.author, text: c.text, at: c.at || 0, time: c.time || '', from: c.from || 'equipo', version: c.version || null }))].sort((a, b) => (a.at || 0) - (b.at || 0)),
    })),
  };
}

/** Nombre, usuario y foto de perfil para las vistas previas (de las cuentas conectadas o del perfil del cliente). */
export function brandOf(client) {
  const conns = db().connections.filter(c => c.clientId === client.id && c.provider === 'meta');
  const assets = conns.flatMap(c => (c.assets || []).filter(a => a.selected));
  const ig = assets.find(a => a.type === 'ig_account'); const fb = assets.find(a => a.type === 'fb_page');
  const pr = client.profile || {};
  return {
    name: pr.name || fb?.name || client.name, handle: pr.handle || (ig ? ig.name.replace(/^@/, '') : ''), avatar: pr.avatar || (ig || fb ? `/avatar/${encodeURIComponent(client.id)}` : null),
  };
}

// ------------------------------------------------------------ brief (Núcleo de Marca)
export const BRIEF_FIELDS = [
  ['message', 'Mensaje rector', '¿Qué frase resume lo que la marca promete a sus clientes?'],
  ['valueProp', 'Propuesta de valor', '¿Por qué un cliente debería elegirlos a ustedes y no a la competencia?'],
  ['audience', 'Público objetivo', '¿Quién es su cliente ideal? (edad, zona, ocupación, qué le preocupa)'],
  ['personas', 'Buyer personas', 'Describe 1 a 3 tipos de cliente: qué necesitan y qué les frena para comprar.'],
  ['products', 'Productos / servicios clave', '¿Qué productos o servicios quieren impulsar en redes este trimestre?'],
  ['differentiators', 'Diferenciadores', '¿Qué hacen distinto o mejor? (certificaciones, años, garantía, casos de éxito)'],
  ['competitors', 'Competencia', '¿Quiénes son sus 3 competidores principales? (nombres o links de sus redes)'],
  ['tone', 'Tono de voz', '¿Cómo debe sonar la marca? (formal, cercano, técnico, divertido…) y ejemplos de frases que sí usarían.'],
  ['forbidden', 'Temas o palabras prohibidas', '¿Hay temas, palabras o comparaciones que NO debemos usar?'],
  ['pillars', 'Pilares de contenido', '¿De qué temas debe hablar la marca? (3 a 5 temas)'],
  ['visual', 'Identidad visual', 'Colores, tipografías, logos y dónde está el manual de marca (link).'],
  ['goals', 'Objetivos de negocio', '¿Qué resultado esperan de redes? (ventas, citas, mensajes, reconocimiento) y una meta numérica.'],
  ['cta', 'Llamado a la acción principal', '¿Qué queremos que haga la gente? (escribir por WhatsApp, llamar, comprar en línea, visitar)'],
  ['contact', 'Datos de contacto y links', 'WhatsApp, teléfono, sitio web, dirección y horarios que podemos publicar.'],
  ['campaigns', 'Campañas y fechas clave', 'Promociones, lanzamientos o fechas importantes de los próximos 3 meses.'],
];

export function briefPayload(share) {
  const client = findClient(share.clientId);
  if (!client) return null;
  const s = client.strategy || {};
  return {
    type: 'brief', client: { name: client.name },
    fields: BRIEF_FIELDS.map(([key, label, question]) => ({ key, label, question, filled: !!String(s[key] || '').trim(), value: String(s[key] || '') })),
  };
}

// ------------------------------------------------------------ reporte para el cliente
const NET_ROW = { facebook: 'fb', instagram: 'ig' };
export const DEFAULT_ORGANIC = {
  facebook: ['followers', 'newFollowers', 'reach', 'views', 'eng', 'engRate'],
  instagram: ['followers', 'newFollowers', 'reach', 'views', 'eng', 'engRate', 'saves', 'shares'],
  tiktok: ['followers', 'views', 'eng', 'posts'], youtube: ['followers', 'views', 'watchMinutes', 'eng'],
  linkedin: ['followers', 'views', 'eng', 'engRate'], x: ['followers', 'views', 'eng'],
  whatsapp: ['sent', 'delivered'], ga4: ['sessions', 'users', 'keyEvents', 'socialOrganic', 'socialPaid'],
};
export const DEFAULT_PAID_COLUMNS = ['spend', 'impressions', 'reach', 'result', 'cost_per_result', 'ctr'];

export function buildClientReport(clientId) {
  const client = findClient(clientId);
  if (!client) return null;
  const cfg = client.report || {};
  const A = buildAnalytics(clientId);
  const per = String(cfg.period || 'all');
  const months = per === 'all' ? A.monthly : A.monthly.slice(-Number(per));
  const organic = [];
  const netOrder = Array.isArray(cfg.netOrder) ? cfg.netOrder : [];
  const netsSorted = Object.entries(ORGANIC).sort(([a], [b]) => (netOrder.indexOf(a) + 1 || 99) - (netOrder.indexOf(b) + 1 || 99));
  for (const [net, def] of netsSorted) {
    const rowKey = NET_ROW[net] || net;
    const rows = months.filter(m => m[rowKey]);
    if (!rows.length) continue;
    const chosen = (cfg.organic?.[net] ?? DEFAULT_ORGANIC[net] ?? []).filter(k => def.metrics.some(m => m[0] === k));
    if (!chosen.length) continue;
    // Respeta el orden en que la agencia acomodó las métricas
    const metrics = chosen.map(k => def.metrics.find(m => m[0] === k)).filter(Boolean);
    const totalsRaw = {};
    for (const r of rows) for (const [k, v] of Object.entries(r[rowKey])) {
      if (SNAPSHOT.has(k)) totalsRaw[k] = v; else totalsRaw[k] = (totalsRaw[k] || 0) + v;
    }
    const totals = computeOrganic(totalsRaw);
    organic.push({
      network: net, name: def.name, chart: { metric: cfg.charts?.[net]?.metric || null, type: cfg.charts?.[net]?.type || 'bars' },
      metrics: metrics.map(([key, label, fmt]) => ({ key, label, fmt: fmt || 'num', total: totals[key] ?? null })),
      rows: rows.map(r => { const v = computeOrganic(r[rowKey]); return { mes: r.mes, key: r.key, values: Object.fromEntries(metrics.map(([k]) => [k, v[k] ?? null])) }; }),
    });
  }
  const colsKeys = cfg.paidColumns?.length ? cfg.paidColumns : DEFAULT_PAID_COLUMNS;
  const columns = colsKeys.map(k => PAID.find(p => p[0] === k)).filter(Boolean).map(([key, label, fmt]) => ({ key, label, fmt: fmt || 'num' }));
  const campaigns = (A.ads || []).map(ad => {
    const key = campaignKey(ad); const c = cfg.campaigns?.[key] || {};
    return { key, include: c.include !== false, ...computeCampaign(ad, c.result) };
  }).filter(c => c.include);
  const sum = (k) => campaigns.reduce((s, c) => s + (Number(c.metrics[k]) || 0), 0);
  const paidTotals = { spend: +sum('spend').toFixed(2), impressions: sum('impressions'), clicks: sum('clicks'), results: sum('result') };
  return {
    client: { name: client.name }, generatedAt: Date.now(), lastSync: A.lastSync, notes: cfg.notes || '', hasDemo: A.hasDemo,
    period: months.length ? `${months[0].mes}${months.length > 1 ? ' – ' + months[months.length - 1].mes : ''} ${months[months.length - 1].key.slice(0, 4)}` : 'Sin datos',
    organic,
    paid: campaigns.length ? {
      columns,
      campaigns: campaigns.map(c => ({ platform: c.platform, campaign: c.campaign, objective: c.objectiveLabel, resultLabel: c.resultLabel, values: Object.fromEntries(columns.map(col => [col.key, c.metrics[col.key] ?? null])) })),
      totals: paidTotals,
    } : null,
  };
}

export { monthLabel, uid };
