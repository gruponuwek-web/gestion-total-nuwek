// Bandeja de entrada: comentarios y mensajes de Facebook e Instagram en un solo lugar,
// con respuesta, ocultar comentario y mensajes directos.
// Permisos de Meta que usa (agrégalos a tu configuración de "Inicio de sesión para empresas"):
//   pages_read_user_content, pages_manage_engagement (comentarios de Facebook)
//   instagram_manage_comments (comentarios de Instagram)
//   pages_messaging (Messenger) · instagram_manage_messages (mensajes de Instagram)
import * as store from './db.js';
import { request } from './http.js';
import { G } from './providers/meta.js';
import { selected } from './providers/_util.js';
import { getTokens } from './engine.js';
import { uid } from './crypto.js';

const db = () => store.get();
const PERM = {
  fb_comments: 'pages_read_user_content y pages_manage_engagement', ig_comments: 'instagram_manage_comments',
  fb_messages: 'pages_messaging', ig_messages: 'instagram_manage_messages',
};
const friendly = (e, what) => {
  const m = String(e?.message || e);
  if (e?.code === 10 || e?.code === 200 || /permission|permiso/i.test(m)) return `Falta el permiso ${PERM[what]}. Agrégalo en tu app de Meta (Inicio de sesión para empresas → Configuración) y vuelve a conectar Facebook.`;
  if (/outside of allowed window|24 hour|fuera del periodo/i.test(m)) return 'Meta solo permite responder mensajes dentro de las 24 horas posteriores al último mensaje de la persona.';
  return m.slice(0, 220);
};
const metaConns = (clientId) => db().connections.filter(c => c.clientId === clientId && c.provider === 'meta' && c.status !== 'needs_reauth');
// La bandeja no espera reintentos largos: si Meta tarda, se muestra lo que ya se tiene
const get = (path, token, query) => request('meta', G(path), { query: { ...query, access_token: token }, timeout: 20000, retries: 1 });
const post = (path, token, form) => request('meta', G(path), { method: 'POST', form: { ...form, access_token: token } });

// ------------------------------------------------------------------ lectura
// Copia reciente por cliente y tipo: la bandeja abre al instante con lo último que se trajo
// y se actualiza por detrás. Antes cada vez esperaba a Meta cuenta por cuenta.
const cache = new Map(); // `${clientId}|${kind}` → { data, at, job }
const FRESH_MS = 60000; const STALE_MS = 30 * 60000;

export async function inbox(clientId, kind, { fresh = false } = {}) {
  const conns = metaConns(clientId);
  if (conns.length && conns.every(c => c.demo)) return withReplied(clientId, await fetchInbox(clientId, kind)); // demo: sin copia
  const key = `${clientId}|${kind}`; const hit = cache.get(key);
  const age = hit ? Date.now() - hit.at : Infinity;
  if (hit && !fresh && age < FRESH_MS) return withReplied(clientId, hit.data);
  const run = () => {
    if (hit?.job) return hit.job;
    const job = fetchInbox(clientId, kind).then(data => { cache.set(key, { data, at: Date.now(), job: null }); return data; })
      .catch(e => { const h = cache.get(key); if (h) h.job = null; throw e; });
    cache.set(key, { ...(hit || { data: null, at: 0 }), job });
    return job;
  };
  if (hit?.data && !fresh && age < STALE_MS) { run().catch(() => {}); return { ...withReplied(clientId, hit.data), refreshing: true }; }
  return withReplied(clientId, await run());
}
function withReplied(clientId, data) {
  const replied = db().inboxReplied?.[clientId] || {};
  for (const it of data.items) { it.answered ||= !!replied[it.id]; }
  return data;
}
/** Cambia un elemento de la copia guardada (al responder u ocultar) para no volver a pedir todo. */
function patchCached(clientId, id, fn) {
  for (const [k, v] of cache) if (k.startsWith(clientId + '|') && v.data) { const it = v.data.items.find(x => x.id === id); if (it) fn(it); }
}

async function fetchInbox(clientId, kind) {
  const out = { items: [], warnings: [], fetchedAt: Date.now() };
  // Todas las páginas y cuentas se consultan al mismo tiempo
  const jobs = [];
  for (const conn of metaConns(clientId)) {
    if (conn.demo) { out.items.push(...demoInbox(clientId, kind)); continue; }
    jobs.push((async () => {
      let tokens;
      try { tokens = await getTokens(conn); } catch (e) { out.warnings.push(friendly(e, 'fb_comments')); return; }
      await Promise.all([
        ...selected(conn, 'fb_page').map(async page => {
          const pt = tokens.pages?.[page.id] || tokens.user;
          try { out.items.push(...(kind === 'messages' ? await fbThreads(page, pt, 'messenger') : await fbComments(page, pt))); }
          catch (e) { out.warnings.push(`Facebook · ${page.name}: ${friendly(e, kind === 'messages' ? 'fb_messages' : 'fb_comments')}`); }
        }),
        ...selected(conn, 'ig_account').map(async ig => {
          const tk = tokens.pages?.[ig.parent] || tokens.user;
          const page = (conn.assets || []).find(a => a.id === ig.parent) || { id: ig.parent };
          try { out.items.push(...(kind === 'messages' ? await fbThreads({ ...page, igName: ig.name, igId: ig.id }, tk, 'instagram') : await igComments(ig, tk))); }
          catch (e) { out.warnings.push(`Instagram · ${ig.name}: ${friendly(e, kind === 'messages' ? 'ig_messages' : 'ig_comments')}`); }
        }),
      ]);
    })());
  }
  await Promise.all(jobs);
  out.items.sort((a, b) => new Date(b.lastAt) - new Date(a.lastAt));
  return out;
}

/** Conversación completa (se pide solo al abrirla). */
export async function thread(clientId, { id, accountId, network }) {
  const conn = connFor(clientId, accountId); if (!conn) throw new Error('Esa cuenta ya no está conectada para este cliente.');
  if (conn.demo) return { messages: (demoStore[clientId] || []).find(x => x.id === id)?.messages || [] };
  const tk = await tokenFor(conn, accountId);
  const asset = (conn.assets || []).find(a => a.id === accountId) || {};
  const ig = network === 'instagram' ? (conn.assets || []).find(a => a.type === 'ig_account' && a.parent === accountId) : null;
  const ownIds = new Set([accountId, ig?.id].filter(Boolean));
  const r = await get(`/${id}`, tk, { fields: 'messages.limit(30){id,message,created_time,from,attachments{mime_type,image_data{url},file_url}}' });
  const messages = (r.messages?.data || []).map(m => msgOf(m, ownIds)).reverse();
  patchCached(clientId, id, it => { it.messages = messages; it.partial = false; });
  return { messages, account: asset.name };
}
const msgOf = (m, ownIds) => {
  const att = m.attachments?.data?.[0];
  const img = att?.image_data?.url || null;
  return { id: m.id, text: m.message || (img ? '📷 Imagen' : att ? '📎 Archivo adjunto' : '(adjunto)'), image: img, at: m.created_time, mine: ownIds.has(m.from?.id), from: m.from?.name || m.from?.username || '' };
};

async function fbComments(page, pt) {
  const r = await get(`/${page.id}/posts`, pt, { fields: 'id,message,created_time,permalink_url,full_picture,comments.limit(25).order(reverse_chronological).filter(stream){id,message,created_time,from,is_hidden,comments.limit(5){id,message,created_time,from}}', limit: 12 });
  const items = [];
  for (const p of r.data || []) for (const c of p.comments?.data || []) {
    const replies = (c.comments?.data || []).map(x => ({ id: x.id, text: x.message, at: x.created_time, from: x.from?.name || '', mine: x.from?.id === page.id }));
    items.push({ id: c.id, kind: 'comment', network: 'facebook', account: page.name, accountId: page.id, author: c.from?.name || 'Usuario de Facebook', text: c.message || '', at: c.created_time, lastAt: replies.length ? replies[replies.length - 1].at : c.created_time,
      hidden: !!c.is_hidden, replies, answered: replies.some(x => x.mine), post: { id: p.id, text: (p.message || '').slice(0, 140), permalink: p.permalink_url, thumb: p.full_picture || null } });
  }
  return items;
}

async function igComments(ig, tk) {
  const r = await get(`/${ig.id}/media`, tk, { fields: 'id,caption,permalink,timestamp,media_url,thumbnail_url,comments_count,comments.limit(25){id,text,username,timestamp,hidden,replies.limit(5){id,text,username,timestamp}}', limit: 12 });
  const me = String(ig.name || '').replace(/^@/, '');
  const items = [];
  for (const m of r.data || []) for (const c of m.comments?.data || []) {
    const replies = (c.replies?.data || []).map(x => ({ id: x.id, text: x.text, at: x.timestamp, from: '@' + (x.username || ''), mine: x.username === me }));
    items.push({ id: c.id, kind: 'comment', network: 'instagram', account: ig.name, accountId: ig.id, author: '@' + (c.username || 'usuario'), text: c.text || '', at: c.timestamp, lastAt: replies.length ? replies[replies.length - 1].at : c.timestamp,
      hidden: !!c.hidden, replies, answered: replies.some(x => x.mine), post: { id: m.id, text: (m.caption || '').slice(0, 140), permalink: m.permalink, thumb: m.thumbnail_url || m.media_url || null } });
  }
  return items;
}

async function fbThreads(page, pt, platform) {
  // Solo los últimos mensajes de cada conversación: la conversación completa se pide al abrirla
  const r = await get(`/${page.id}/conversations`, pt, { platform, fields: 'id,updated_time,unread_count,participants,messages.limit(3){id,message,created_time,from}', limit: 25 });
  const ownIds = new Set([page.id, page.igId].filter(Boolean));
  return (r.data || []).map(t => {
    const other = (t.participants?.data || []).find(p => !ownIds.has(p.id)) || {};
    const msgs = (t.messages?.data || []).map(m => msgOf(m, ownIds)).reverse();
    const last = msgs[msgs.length - 1];
    return { id: t.id, kind: 'message', network: platform === 'instagram' ? 'instagram' : 'facebook', account: platform === 'instagram' ? page.igName : page.name, accountId: page.id,
      author: other.name || other.username || 'Usuario', recipientId: other.id, text: last?.text || '', at: t.updated_time, lastAt: t.updated_time, unread: t.unread_count || 0, messages: msgs, answered: !!last?.mine,
      windowOpen: !!msgs.slice().reverse().find(m => !m.mine && Date.now() - new Date(m.at) < 24 * 3600000), partial: true };
  });
}

// ------------------------------------------------------------------ acciones
function connFor(clientId, accountId) {
  for (const c of metaConns(clientId)) if ((c.assets || []).some(a => a.id === accountId || a.parent === accountId)) return c;
  return null;
}
async function tokenFor(conn, accountId) {
  const tokens = await getTokens(conn);
  const asset = (conn.assets || []).find(a => a.id === accountId);
  return tokens.pages?.[asset?.parent || accountId] || tokens.user;
}
function markAnswered(clientId, id) { ((db().inboxReplied ||= {})[clientId] ||= {})[id] = Date.now(); store.save(); }

export async function reply(clientId, { kind, network, id, accountId, recipientId, text }) {
  text = String(text || '').trim(); if (!text) throw new Error('Escribe la respuesta.');
  if (text.length > 2000) throw new Error('La respuesta es demasiado larga (máx. 2000 caracteres).');
  const conn = connFor(clientId, accountId); if (!conn) throw new Error('Esa cuenta ya no está conectada para este cliente.');
  if (conn.demo) { markAnswered(clientId, id); demoReply(clientId, id, text); return { ok: true, id: 'demo_' + uid(), demo: true }; }
  const tk = await tokenFor(conn, accountId);
  try {
    let r;
    if (kind === 'comment' && network === 'facebook') r = await post(`/${id}/comments`, tk, { message: text });
    else if (kind === 'comment') r = await post(`/${id}/replies`, tk, { message: text });
    else r = await request('meta', G(`/${accountId}/messages`), { method: 'POST', json: { recipient: { id: recipientId }, message: { text }, messaging_type: 'RESPONSE' }, query: { access_token: tk } });
    markAnswered(clientId, id);
    patchCached(clientId, id, it => { const m = { id: r.id || r.message_id || uid(), text, at: new Date().toISOString(), mine: true, from: it.account }; if (it.kind === 'comment') (it.replies ||= []).push(m); else { (it.messages ||= []).push(m); it.unread = 0; } it.answered = true; it.lastAt = m.at; });
    return { ok: true, id: r.id || r.message_id };
  } catch (e) { throw new Error(friendly(e, `${network === 'facebook' ? 'fb' : 'ig'}_${kind === 'comment' ? 'comments' : 'messages'}`)); }
}

export async function hide(clientId, { network, id, accountId, hidden = true }) {
  const conn = connFor(clientId, accountId); if (!conn) throw new Error('Esa cuenta ya no está conectada.');
  if (conn.demo) { const c = (demoStore[clientId] || []).find(x => x.id === id); if (c) c.hidden = hidden; return { ok: true }; }
  const tk = await tokenFor(conn, accountId);
  try { await post(`/${id}`, tk, network === 'facebook' ? { is_hidden: String(hidden) } : { hide: String(hidden) }); patchCached(clientId, id, it => { it.hidden = hidden; }); return { ok: true }; }
  catch (e) { throw new Error(friendly(e, network === 'facebook' ? 'fb_comments' : 'ig_comments')); }
}

// ------------------------------------------------------------------ demo
const demoStore = {};
function demoInbox(clientId, kind) {
  if (!demoStore[clientId]) {
    const now = Date.now(); const ago = (h) => new Date(now - h * 3600000).toISOString();
    const posts = [{ id: 'dp1', text: 'Nuevo menú de temporada 🍂 ¿Ya lo probaste?', permalink: null, thumb: null }, { id: 'dp2', text: 'Detrás de cámaras de nuestra sesión de fotos', permalink: null, thumb: null }];
    demoStore[clientId] = [
      { id: 'dc1', kind: 'comment', network: 'instagram', account: '@marca.demo', accountId: 'demo_ig', author: '@laura.mtz', text: '¿Tienen servicio a domicilio? 😍', at: ago(1), lastAt: ago(1), replies: [], answered: false, post: posts[0] },
      { id: 'dc2', kind: 'comment', network: 'facebook', account: 'Página Demo', accountId: 'demo_page', author: 'Carlos Hernández', text: '¿Cuál es el horario del domingo?', at: ago(3), lastAt: ago(3), replies: [], answered: false, post: posts[0] },
      { id: 'dc3', kind: 'comment', network: 'instagram', account: '@marca.demo', accountId: 'demo_ig', author: '@foodie.hgo', text: 'Se ve increíble 🔥🔥', at: ago(6), lastAt: ago(5), replies: [{ id: 'dr1', text: '¡Gracias! Te esperamos 🙌', at: ago(5), from: '@marca.demo', mine: true }], answered: true, post: posts[1] },
      { id: 'dc4', kind: 'comment', network: 'facebook', account: 'Página Demo', accountId: 'demo_page', author: 'Promo Seguidores', text: 'Compra seguidores baratos aquí 👉 link', at: ago(9), lastAt: ago(9), replies: [], answered: false, post: posts[1] },
      { id: 'dm1', kind: 'message', network: 'instagram', account: '@marca.demo', accountId: 'demo_page', author: 'Ana López', recipientId: 'u1', text: 'Hola, ¿hacen pedidos para eventos de 50 personas?', at: ago(0.5), lastAt: ago(0.5), unread: 1, answered: false, windowOpen: true, messages: [{ id: 'm1', text: 'Hola, ¿hacen pedidos para eventos de 50 personas?', at: ago(0.5), mine: false, from: 'Ana López' }] },
      { id: 'dm2', kind: 'message', network: 'facebook', account: 'Página Demo', accountId: 'demo_page', author: 'Jorge Ramírez', recipientId: 'u2', text: 'Perfecto, gracias', at: ago(20), lastAt: ago(20), unread: 0, answered: false, windowOpen: true, messages: [{ id: 'm2', text: '¿Aceptan tarjeta?', at: ago(21), mine: false, from: 'Jorge Ramírez' }, { id: 'm3', text: 'Sí, todas las tarjetas 😊', at: ago(20.5), mine: true, from: 'Página Demo' }, { id: 'm4', text: 'Perfecto, gracias', at: ago(20), mine: false, from: 'Jorge Ramírez' }] },
    ];
  }
  return JSON.parse(JSON.stringify(demoStore[clientId].filter(x => x.kind === (kind === 'messages' ? 'message' : 'comment'))));
}
function demoReply(clientId, id, text) {
  const it = (demoStore[clientId] || []).find(x => x.id === id); if (!it) return;
  const r = { id: 'dr_' + uid(), text, at: new Date().toISOString(), mine: true, from: it.account };
  if (it.kind === 'comment') it.replies.push(r); else { it.messages.push(r); it.unread = 0; }
  it.answered = true; it.lastAt = r.at;
}
