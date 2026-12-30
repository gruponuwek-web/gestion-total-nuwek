// Presentaciones (reportes en slides): se generan con datos de un rango de fechas,
// se guardan en una galería, se editan en el panel y se comparten por link.
import * as store from './db.js';
import { uid } from './crypto.js';
import { config } from './config.js';
import { byId } from './providers/index.js';
import { getTokens } from './engine.js';
import { RANGE, blank, add } from './range.js';
import { demoRange } from './providers/demo.js';
import { computeOrganic, computeCampaign } from './metrics.js';
import { findClient, brandOf, versionsOf, currentVersion, pubAsset, pubCover } from './shares.js';
import { networksOf } from './posts.js';
import { explore, flatValues, adsLabel } from './explorer.js';
import * as calc from './calc.js';

const db = () => store.get();
const DAY = 86400000;
const SOCIAL_NETS = ['facebook', 'instagram', 'tiktok', 'youtube', 'linkedin', 'x'];
const ADS_NETS = ['meta_ads', 'google_ads', 'tiktok_ads'];
const NET_NAME = { facebook: 'Facebook', instagram: 'Instagram', tiktok: 'TikTok', youtube: 'YouTube', linkedin: 'LinkedIn', x: 'X', meta_ads: 'Meta Ads', google_ads: 'Google Ads', tiktok_ads: 'TikTok Ads' };

export const toDate = (s) => new Date(`${s}T00:00:00Z`);
const isoDay = (d) => d.toISOString().slice(0, 10);

/** Reúne los datos de todas las conexiones del cliente para un rango. */
export async function collectRange(clientId, { since, until, networks = null, light = false }) {
  const out = blank();
  for (const conn of db().connections.filter(c => c.clientId === clientId && c.status !== 'needs_reauth')) {
    const provider = byId[conn.provider];
    const nets = provider.networks.filter(n => !networks || networks.includes(n) || ADS_NETS.includes(n) && networks.includes('ads'));
    if (!nets.length) continue;
    let res = null;
    try {
      if (conn.demo) res = demoRange(provider, conn, { since, until, light });
      else if (RANGE[conn.provider]) res = await RANGE[conn.provider](conn, await getTokens(conn), { since, until, light });
    } catch (e) { out.warnings.push(`${provider.name}: ${e.message}`); }
    if (!res) { monthlyFallback(out, clientId, conn, nets, since, until); continue; }
    for (const [net, v] of Object.entries(res.totals)) if (nets.includes(net)) add(out.totals, net, v);
    for (const [net, days] of Object.entries(res.series)) if (nets.includes(net)) for (const [d, v] of Object.entries(days)) add((out.series[net] ??= {}), d, v);
    out.posts.push(...res.posts.filter(p => nets.includes(p.network)));
    if (nets.some(n => ADS_NETS.includes(n))) { out.ads.push(...res.ads); for (const [d, v] of Object.entries(res.adsSeries)) add(out.adsSeries, d, v); }
    out.warnings.push(...res.warnings);
  }
  return out;
}

/** Redes sin consulta por rango (YouTube, LinkedIn, X, GA4, WhatsApp): se prorratean los meses guardados. */
function monthlyFallback(out, clientId, conn, nets, since, until) {
  const byNet = db().metrics[clientId]?.[conn.id] || {};
  for (const net of nets) {
    const months = byNet[net]; if (!months) continue;
    let used = false;
    for (const [key, row] of Object.entries(months)) {
      const ms = new Date(`${key}-01T00:00:00Z`); const me = new Date(Date.UTC(ms.getUTCFullYear(), ms.getUTCMonth() + 1, 1));
      const overlap = Math.max(0, Math.min(me, until) - Math.max(ms, since)); if (!overlap) continue;
      const f = overlap / (me - ms); used = true;
      add(out.totals, net, Object.fromEntries(Object.entries(row).filter(([k]) => k !== 'followers').map(([k, v]) => [k, Math.round(v * f)])));
    }
    const last = Object.keys(months).sort().reverse().find(k => months[k].followers !== undefined);
    if (last) add(out.totals, net, { followers: months[last].followers });
    if (used && !out.approx.includes(net)) out.approx.push(net);
  }
}

// ------------------------------------------------------------------ análisis automático
const pct = (a, b) => (b ? Math.round(((a - b) / b) * 100) : null);
const fmtN = (n) => Math.round(n).toLocaleString('es-MX');
const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const TYPE_NAME = { video: 'videos/Reels', carousel: 'carruseles', image: 'imágenes', text: 'publicaciones de texto', story: 'historias' };
export function localSlot(dateStr) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: config.timezone, weekday: 'short', hour: 'numeric', hourCycle: 'h23' }).formatToParts(new Date(dateStr)).map(p => [p.type, p.value]));
  return { dow: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(parts.weekday), hour: Number(parts.hour) };
}

function socialInsights(cur, prev) {
  const out = [];
  const sum = (d, k) => SOCIAL_NETS.reduce((s, n) => s + (d.totals[n]?.[k] || 0), 0);
  for (const [k, label] of [['reach', 'El alcance'], ['eng', 'Las interacciones'], ['views', 'Las visualizaciones']]) {
    const a = sum(cur, k), b = sum(prev, k); const p = pct(a, b);
    if (a && p !== null && Math.abs(p) >= 5) out.push(`${label} ${p > 0 ? 'crecieron' : 'bajaron'} ${Math.abs(p)}% frente al periodo anterior (${fmtN(a)} vs ${fmtN(b)}).`);
  }
  const types = {};
  for (const p of cur.posts) { const t = (types[p.type] ??= { n: 0, eng: 0 }); t.n++; t.eng += p.metrics.eng || 0; }
  const ranked = Object.entries(types).filter(([, t]) => t.n >= 2).map(([k, t]) => [k, t.eng / t.n]).sort((a, b) => b[1] - a[1]);
  if (ranked.length >= 2 && ranked[1][1] > 0) out.push(`Los ${TYPE_NAME[ranked[0][0]] || ranked[0][0]} generaron ${(ranked[0][1] / ranked[1][1]).toFixed(1)}x más interacciones por publicación que los ${TYPE_NAME[ranked[1][0]] || ranked[1][0]}.`);
  const slots = {};
  for (const p of cur.posts) { const { dow, hour } = localSlot(p.date); const k = `${dow}-${hour}`; const s = (slots[k] ??= { dow, hour, n: 0, eng: 0 }); s.n++; s.eng += p.metrics.eng || 0; }
  const best = Object.values(slots).sort((a, b) => b.eng / b.n - a.eng / a.n)[0];
  if (best && cur.posts.length >= 5) out.push(`Las publicaciones del ${DIAS[best.dow]} a las ${best.hour}:00 tuvieron el mejor desempeño promedio.`);
  const top = [...cur.posts].sort((a, b) => (b.metrics.eng || 0) - (a.metrics.eng || 0))[0];
  if (top) out.push(`La publicación con más interacciones fue "${(top.caption || 'sin texto').slice(0, 60)}" en ${NET_NAME[top.network]} (${fmtN(top.metrics.eng)} interacciones).`);
  const nf = sum(cur, 'newFollowers'); if (nf) out.push(`Se sumaron ${fmtN(nf)} seguidores nuevos en el periodo.`);
  return out.slice(0, 6);
}

function adsInsights(cur, prev) {
  const out = [];
  const tot = (d, k) => ADS_NETS.reduce((s, n) => s + (d.totals[n]?.[k] || 0), 0);
  const spend = tot(cur, 'spend'), spendP = tot(prev, 'spend');
  const conv = tot(cur, 'conversions') || tot(cur, 'leads'), convP = tot(prev, 'conversions') || tot(prev, 'leads');
  if (spend) out.push(`Se invirtieron $${fmtN(spend)}${spendP ? ` (${pct(spend, spendP) > 0 ? '+' : ''}${pct(spend, spendP)}% vs periodo anterior)` : ''}.`);
  if (conv && convP) { const c = spend / conv, cp = spendP / convP; const p = pct(c, cp); if (p !== null) out.push(`El costo por conversión ${p <= 0 ? 'mejoró' : 'subió'} ${Math.abs(p)}%: $${c.toFixed(2)} vs $${cp.toFixed(2)}.`); }
  const ads = cur.ads.map(a => computeCampaign({ ...a, campaign: a.name }, null)).filter(a => a.metrics.spend > 0);
  const bestCpa = ads.filter(a => a.metrics.result > 0).sort((a, b) => a.metrics.cost_per_result - b.metrics.cost_per_result)[0];
  if (bestCpa) out.push(`"${bestCpa.name}" logró el menor costo por resultado: $${bestCpa.metrics.cost_per_result} por ${bestCpa.resultLabel.toLowerCase()}.`);
  const vids = cur.ads.filter(a => a.metrics.video_views && a.metrics.impressions);
  const bestHook = vids.sort((a, b) => b.metrics.video_views / b.metrics.impressions - a.metrics.video_views / a.metrics.impressions)[0];
  if (bestHook) out.push(`El mejor gancho (hook rate) fue "${bestHook.name}": ${Math.round(bestHook.metrics.video_views / bestHook.metrics.impressions * 100)}% de quienes lo vieron se quedaron 3 segundos o más.`);
  const waste = ads.filter(a => a.metrics.spend > spend * 0.08 && !a.metrics.result);
  if (waste.length) out.push(`${waste.length} anuncio(s) gastaron sin generar resultados: conviene pausarlos o cambiar el creativo.`);
  return out.slice(0, 6);
}

// ------------------------------------------------------------------ slides por defecto
const S = (kind, title, extra = {}) => ({ id: uid('s_'), kind, title, hidden: false, note: '', ...extra });
function defaultSlides(type, report, data) {
  if (type === 'ads') return [S('cover', report.name), S('ads_kpis', 'Resumen de pauta'), S('top_ads', 'Top anuncios', { sort: 'result', limit: 6 }), S('funnel', 'Embudo de conversión'), S('spend_trend', 'Tendencia de inversión y resultados'), S('campaigns', 'Comparación por campaña'), S('ads_vs_previous', 'Comparativa vs periodo anterior'), S('insights', 'Insights clave', { bullets: data.insights }), S('conclusion', 'Conclusión y próximos pasos', { text: '' })];
  if (type === 'parrilla') {
    const c = findClient(report.clientId);
    const posts = report.gridId
      ? (c?.parrilla || []).filter(p => p.gridId === report.gridId).sort((a, b) => (a.gridOrder ?? 1e9) - (b.gridOrder ?? 1e9))
      : (c?.parrilla || []).filter(p => p.date >= report.since && p.date <= report.until).sort((a, b) => (a.date + (a.time || '')).localeCompare(b.date + (b.time || '')));
    return [S('cover', report.name), ...posts.map(p => S('post', p.internalTitle || 'Publicación', { postId: p.id })), S('feed_preview', 'Así se verá tu feed'), S('closing', '¿Todo listo?', { text: 'Aprueba cada publicación o déjanos tus comentarios en cada slide.' })];
  }
  return [S('cover', report.name), S('kpis', 'Resumen de KPIs'), S('top_posts', 'Mejores videos', { postType: 'video', limit: 5, sort: 'eng' }), S('top_posts', 'Mejores carruseles', { postType: 'carousel', limit: 5, sort: 'eng' }), S('top_posts', 'Mejores imágenes', { postType: 'image', limit: 5, sort: 'eng' }),
    S('evolution', 'Evolución diaria', { metric: 'reach' }), S('platforms', 'Comparación por plataforma'), S('content_types', 'Rendimiento por tipo de contenido'), S('best_times', 'Mejores horarios'), S('vs_previous', 'Comparativa vs periodo anterior'), S('insights', 'Insights clave', { bullets: data.insights }), S('conclusion', 'Conclusión', { text: '' })];
}

// ------------------------------------------------------------------ CRUD
export async function generate({ clientId, type, name, since, until, networks, style, gridId, slides }) {
  const client = findClient(clientId); if (!client) throw new Error('Cliente no encontrado (guarda el panel primero).');
  if (type === 'libre') return createFree({ clientId, name, style, slides });
  if (!['social', 'ads', 'parrilla'].includes(type)) throw new Error('Tipo inválido');
  const grid = type === 'parrilla' && gridId ? (client.grids || []).find(g => g.id === gridId) : null;
  if (gridId && !grid) throw new Error('La parrilla no existe.');
  if (grid) { const ds = (client.parrilla || []).filter(p => p.gridId === gridId && p.date).map(p => p.date).sort(); const today = new Date().toISOString().slice(0, 10); since ||= ds[0] || today; until ||= ds[ds.length - 1] || since; if (until < since) until = since; }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(since) || !/^\d{4}-\d{2}-\d{2}$/.test(until) || since > until) throw new Error('Rango de fechas inválido');
  const report = { id: uid('r_'), clientId, type, gridId: grid?.id || null, name: name || (grid ? grid.name : defaultName(type, since, until)), since, until, networks: networks || null, theme: THEMES.includes(style?.theme) ? style.theme : 'nuwek', style: cleanStyle(style), createdAt: Date.now(), updatedAt: Date.now(), feedback: {} };
  report.data = type === 'parrilla' ? {} : await buildData(report);
  report.slides = defaultSlides(type, report, report.data);
  (db().reports ||= []).unshift(report); store.save();
  return report;
}
// Presentación libre (importada de PowerPoint/PDF o en blanco): solo slides libres, sin datos de redes
const FREE_SLIDE_KINDS = new Set(['cover', 'blank', 'section', 'text_image', 'image', 'two_columns', 'quote', 'closing']);
const str = (v, n) => String(v ?? '').slice(0, n);
function cleanFreeSlide(s, i) {
  if (!s || !FREE_SLIDE_KINDS.has(s.kind)) return null;
  const out = { id: str(s.id, 40) || uid('s_') + i, kind: s.kind, title: str(s.title, 200), hidden: !!s.hidden, note: str(s.note, 2000) };
  for (const k of ['text', 'text2', 'h1', 'h2', 'kicker', 'author']) if (s[k] !== undefined) out[k] = str(s[k], 6000);
  if (s.image && /^(\/|https?:\/\/)/.test(String(s.image))) out.image = str(s.image, 1000);
  if (['cover', 'contain'].includes(s.fit)) out.fit = s.fit;
  if (s.showTitle === false) out.showTitle = false;
  if (['left', 'right'].includes(s.layout)) out.layout = s.layout;
  return out;
}
function createFree({ clientId, name, style, slides }) {
  if (!findClient(clientId)) throw new Error('Cliente no encontrado (guarda el panel primero).');
  const list = (Array.isArray(slides) ? slides : []).slice(0, 200).map(cleanFreeSlide).filter(Boolean);
  if (!list.length) list.push({ id: uid('s_'), kind: 'section', title: name || 'Nueva presentación', hidden: false, note: '' });
  const today = new Date().toISOString().slice(0, 10);
  const report = { id: uid('r_'), clientId, type: 'libre', gridId: null, name: str(name, 120) || 'Presentación', since: today, until: today, networks: null, theme: THEMES.includes(style?.theme) ? style.theme : 'nuwek', style: cleanStyle(style), createdAt: Date.now(), updatedAt: Date.now(), data: {}, slides: list };
  (db().reports ||= []).unshift(report); store.save();
  return report;
}
async function buildData(report) {
  const s = toDate(report.since), u = new Date(toDate(report.until).getTime() + DAY);
  const len = u - s; const ps = new Date(s.getTime() - len);
  const nets = report.type === 'ads' ? ['ads'] : (report.networks?.length ? report.networks : SOCIAL_NETS);
  const current = await collectRange(report.clientId, { since: s, until: u, networks: nets });
  const previous = await collectRange(report.clientId, { since: ps, until: s, networks: nets, light: true });
  for (const n of Object.keys(current.totals)) current.totals[n] = computeOrganic(current.totals[n]);
  for (const n of Object.keys(previous.totals)) previous.totals[n] = computeOrganic(previous.totals[n]);
  const insights = report.type === 'ads' ? adsInsights(current, previous) : socialInsights(current, previous);
  return { current, previous: { totals: previous.totals, adsSeries: previous.adsSeries }, previousRange: { since: isoDay(ps), until: isoDay(new Date(s.getTime() - DAY)) }, insights, generatedAt: Date.now() };
}
function defaultName(type, since, until) {
  const f = (d) => toDate(d).toLocaleDateString('es-MX', { day: 'numeric', month: 'short', timeZone: 'UTC' });
  return `${{ social: 'Reporte', ads: 'Reporte Ads', parrilla: 'Parrilla' }[type]} ${f(since)} – ${f(until)}`;
}
export async function refresh(id) {
  const r = getReport(id); if (!r) throw new Error('No existe');
  if (r.type === 'libre') { r.updatedAt = Date.now(); return r; }
  if (r.type === 'parrilla') {
    const fresh = defaultSlides('parrilla', r, {}); const known = new Set(r.slides.filter(s => s.kind === 'post').map(s => s.postId));
    const add = fresh.filter(s => s.kind === 'post' && !known.has(s.postId));
    const idx = r.slides.findIndex(s => s.kind === 'feed_preview');
    r.slides.splice(idx < 0 ? r.slides.length : idx, 0, ...add);
  } else {
    r.data = await buildData(r);
    const ins = r.slides.find(s => s.kind === 'insights' && !s.edited); if (ins) ins.bullets = r.data.insights;
  }
  const ids = customIds(r); if (ids.length) await loadCustom(r, ids);
  r.updatedAt = Date.now(); store.save(); return r;
}
export const getReport = (id) => (db().reports || []).find(r => r.id === id) || null;
export const listReports = (clientId) => (db().reports || []).filter(r => r.clientId === clientId).map(({ data, feedback, ...r }) => ({ ...r, slideCount: r.slides.filter(s => !s.hidden).length, feedbackCount: Object.values(feedback || {}).reduce((n, f) => n + (f.comments?.length || 0) + Object.values(f.reactions || {}).reduce((a, b) => a + b, 0), 0) }));
export function updateReport(id, patch) {
  const r = getReport(id); if (!r) return null;
  for (const k of ['name', 'theme', 'slides', 'resultMetric']) if (patch[k] !== undefined) r[k] = patch[k];
  if (patch.style !== undefined) r.style = cleanStyle(patch.style);
  r.updatedAt = Date.now(); store.save(); return r;
}
export function deleteReport(id) { db().reports = (db().reports || []).filter(r => r.id !== id); store.save(); }

/** Lo que ve el cliente: solo slides visibles y solo los datos que esas slides usan. */
export function publicReport(r) {
  const slides = r.slides.filter(s => !s.hidden);
  const kinds = new Set(slides.map(s => s.kind));
  const out = { id: r.id, reportType: r.type, name: r.name, since: r.since, until: r.until, theme: r.theme, style: r.style || null, resultMetric: r.resultMetric || null, custom: kinds.has('custom_kpis') || kinds.has('custom_chart') ? r.data?.custom || {} : {}, slides, feedback: r.feedback || {}, client: { name: findClient(r.clientId)?.name || '' } };
  if (r.type === 'parrilla') {
    const c = findClient(r.clientId);
    const ids = new Set(slides.filter(s => s.kind === 'post').map(s => s.postId));
    const all = (c?.parrilla || []).filter(p => ids.has(p.id) || (kinds.has('feed_preview') && (r.gridId ? p.gridId === r.gridId : p.date >= r.since && p.date <= r.until)));
    out.brand = brandOf(c || { id: r.clientId, name: '' }); out.gridId = r.gridId || null;
    out.posts = Object.fromEntries(all.map(p => [p.id, { id: p.id, title: p.internalTitle, date: p.date || '', dateTentative: !!p.dateTentative, gridOrder: p.gridOrder ?? null, time: p.time, networks: networksOf(p), format: p.format, copy: p.copyOut || '', copies: p.copies || {}, hashtags: p.hashtags || '', assets: (p.assets || []).map(pubAsset), cover: pubCover(p.cover), status: p.status, review: p.review || null, script: (p.scriptData || []).filter(s => s.txt).map(s => ({ txt: s.txt, vis: s.vis })), versions: versionsOf(p), version: currentVersion(p) || 1, comments: (p.clientComments || []).map(c => ({ id: c.id, author: c.author, text: c.text, at: c.at || null, version: c.version || 1 })) }]));
    return out;
  }
  const d = r.data || {}; const cur = d.current || {};
  const needPosts = ['top_posts', 'content_types', 'best_times', 'post_spotlight'].some(k => kinds.has(k));
  const needAds = ['ads_kpis', 'top_ads', 'funnel', 'spend_trend', 'campaigns', 'ads_vs_previous'].some(k => kinds.has(k));
  out.data = {
    totals: cur.totals || {}, series: kinds.has('evolution') ? cur.series : {}, posts: needPosts ? cur.posts : [], ads: needAds ? cur.ads : [], adsSeries: needAds ? cur.adsSeries : {},
    previous: kinds.has('vs_previous') || kinds.has('ads_vs_previous') || kinds.has('kpis') || kinds.has('ads_kpis') ? d.previous : { totals: {} }, previousRange: d.previousRange, approx: cur.approx || [], generatedAt: d.generatedAt,
    localSlots: needPosts ? Object.fromEntries((cur.posts || []).map(p => [p.id, localSlot(p.date)])) : {},
  };
  return out;
}

export function addFeedback(r, { slideId, emoji, text, name }) {
  const f = ((r.feedback ||= {})[slideId] ??= { reactions: {}, comments: [] });
  if (emoji) f.reactions[emoji] = (f.reactions[emoji] || 0) + 1;
  if (text) f.comments.push({ id: uid('fb_'), name: name || 'Cliente', text, at: Date.now() });
  store.save(); return f;
}

// ------------------------------------------------------------------ estilo y métricas elegidas
const HEX = /^#[0-9a-f]{3,8}$/i;
const URLOK = (u) => typeof u === 'string' && (/^\/brand\/[a-z-]+\.png$/.test(u) || /^\/files\/f_[a-zA-Z0-9]+\.[a-z0-9]+$/.test(u) || /^https:\/\//.test(u)) && u.length < 600;
const THEMES = ['nuwek', 'nuwek_verde', 'nuwek_amarillo', 'nuwek_negro'];
const FONTS = ['inter', 'poppins', 'montserrat', 'dmsans', 'playfair', 'lora', 'space', 'system'];
export function cleanStyle(st) {
  if (!st || typeof st !== 'object') return null;
  const o = {};
  for (const k of ['accent', 'accent2', 'bg', 'ink', 'card']) if (HEX.test(st[k] || '')) o[k] = st[k];
  if (FONTS.includes(st.font)) o.font = st.font;
  if (FONTS.includes(st.headFont)) o.headFont = st.headFont;
  for (const k of ['logo', 'clientLogo', 'coverImage']) if (URLOK(st[k])) o[k] = st[k];
  if (typeof st.footer === 'string') o.footer = st.footer.slice(0, 120);
  if (['left', 'right'].includes(st.logoPos)) o.logoPos = st.logoPos;
  if (['round', 'square'].includes(st.corners)) o.corners = st.corners;
  if (typeof st.hideNumbers === 'boolean') o.hideNumbers = st.hideNumbers;
  return Object.keys(o).length ? o : null;
}
const customIds = (r) => [...new Set(r.slides.filter(s => ['custom_kpis', 'custom_chart'].includes(s.kind)).flatMap(s => (s.metrics || []).filter(id => !String(id).startsWith('manual.'))))];
async function loadCustom(r, ids) {
  const s = toDate(r.since), u = new Date(toDate(r.until).getTime() + DAY); const ps = new Date(s.getTime() - (u - s));
  const [cur, prev] = await Promise.all([explore(r.clientId, { since: s, until: u, light: true }), explore(r.clientId, { since: ps, until: s, light: true })]);
  const a = flatValues(cur), b = flatValues(prev);
  // Las calculadas se recalculan aquí con el periodo anterior disponible ({prev:...})
  const av = Object.fromEntries(Object.entries(a).map(([k, v]) => [k, v.value])), bv = Object.fromEntries(Object.entries(b).map(([k, v]) => [k, v.value]));
  for (const d of calc.definitions(findClient(r.clientId))) {
    const id = `calc.${d.id}`; const meta = { label: d.label, unit: d.unit || 'n', network: 'calc' };
    a[id] = { ...meta, value: calc.evalFormula(d.formula, av, bv) }; b[id] = { ...meta, value: calc.evalFormula(d.formula, bv, null) };
  }
  r.data ||= {};
  r.data.custom = Object.fromEntries(ids.map(id => [id, { label: a[id]?.label || b[id]?.label || (id.startsWith('meta_ads.') ? adsLabel(id.slice(9))[0] : id), unit: a[id]?.unit || b[id]?.unit || (id.startsWith('meta_ads.') ? adsLabel(id.slice(9))[1] : 'n'), network: a[id]?.network || id.split('.')[0], value: a[id]?.value ?? null, prev: b[id]?.value ?? null }]));
  r.data.previousRange ||= { since: isoDay(ps), until: isoDay(new Date(s.getTime() - DAY)) };
}
export async function setCustomMetrics(id, ids) {
  const r = getReport(id); if (!r) throw new Error('No existe');
  const all = [...new Set([...customIds(r), ...ids])].filter(x => typeof x === 'string' && x.length < 200).slice(0, 200);
  await loadCustom(r, all); r.updatedAt = Date.now(); store.save(); return r;
}
