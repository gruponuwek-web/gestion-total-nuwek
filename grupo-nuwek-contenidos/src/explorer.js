// Explorador de métricas: descarga TODAS las métricas que la API de cada red entrega
// para un rango (cuenta, publicaciones, campañas y anuncios) para que la agencia elija
// cuáles usar. Meta se consulta métrica por métrica con respaldo: si Meta retira una,
// aparece como "no disponible" y el resto sigue funcionando.
import * as store from './db.js';
import { byId } from './providers/index.js';
import { getTokens } from './engine.js';
import { request } from './http.js';
import { G, metaGet } from './providers/meta.js';
import { selected, num } from './providers/_util.js';
import { chunks, unix, ymd } from './time.js';
import { ORGANIC, PAID } from './metrics.js';
import * as C from './metaCatalog.js';
import { flattenAds, adsLabel } from './metaCatalog.js';
import { RANGE } from './range.js';
import { findClient } from './shares.js';
import * as calc from './calc.js';
import { demoExplore } from './providers/demo.js';

const db = () => store.get();
const dayOf = (t) => new Date(t).toISOString().slice(0, 10);
const errMsg = (e) => String(e?.message || e).slice(0, 160);

/** Ejecuta fn sobre items con N en paralelo. */
export async function pool(items, n, fn) {
  const out = new Array(items.length); let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (i < items.length) { const k = i++; out[k] = await fn(items[k], k); } }));
  return out;
}

/** Graph API batch: hasta 50 consultas en una sola llamada HTTP. */
export async function metaBatch(token, urls) {
  const out = [];
  for (let i = 0; i < urls.length; i += 50) {
    const part = urls.slice(i, i + 50);
    let res;
    try { res = await request('meta', G('/'), { method: 'POST', form: { batch: JSON.stringify(part.map(u => ({ method: 'GET', relative_url: u }))), include_headers: 'false', access_token: token }, timeout: 60000 }); }
    catch (e) { if (e.code === 190) throw e; res = part.map(() => ({ code: 500, body: JSON.stringify({ error: { message: e.message } }) })); }
    for (const r of res || []) {
      let body = {}; try { body = JSON.parse(r?.body || '{}'); } catch { /* */ }
      out.push(r?.code === 200 && !body.error ? body : { error: body.error?.message || `HTTP ${r?.code}` });
    }
  }
  return out;
}

const sumVal = (v) => (v && typeof v === 'object' ? Object.values(v).reduce((a, b) => a + num(b), 0) : num(v));
const metricRow = (net, [key, label, desc = '', unit = 'n', kind], value, extra = {}) => ({ id: `${net}.${key}`, key, label, desc, unit, snapshot: kind === 'snapshot', value: value ?? null, status: value === undefined || value === null ? 'unavailable' : 'ok', ...extra });

// ------------------------------------------------------------------ Facebook (página)
export async function fbPageSection(page, pt, since, until) {
  const metrics = []; const warnings = [];
  let info = {};
  try { info = await metaGet(`/${page.id}`, pt, { fields: C.FB_PAGE_FIELDS.map(f => f[0]).join(',') }); }
  catch (e) { try { info = await metaGet(`/${page.id}`, pt, { fields: 'followers_count,fan_count' }); } catch { warnings.push(`FB ${page.name}: ${errMsg(e)}`); } }
  for (const f of C.FB_PAGE_FIELDS) metrics.push(metricRow('facebook', f, info[f[0]] ?? undefined));

  const values = {}; const series = {}; const failed = {};
  const take = (data, asked) => {
    for (const s of data || []) for (const v of s.values || []) {
      const day = dayOf(new Date(v.end_time).getTime() - 1000); const val = sumVal(v.value); const nm = s.name || asked;
      (series[nm] ??= {})[day] = (series[nm][day] || 0) + val;
    }
  };
  const keys = C.FB_PAGE_METRICS.map(m => m[0]);
  for (const c of chunks(since, until, 90)) {
    const q = { period: 'day', since: unix(c.start), until: unix(c.end) };
    try { take((await metaGet(`/${page.id}/insights`, pt, { ...q, metric: keys.join(',') })).data); }
    catch (e) {
      if (e.code === 190) throw e;
      // Alguna métrica fue retirada: se piden una por una en un solo batch
      const res = await metaBatch(pt, keys.map(k => `${page.id}/insights?metric=${k}&period=day&since=${q.since}&until=${q.until}`));
      res.forEach((r, i) => (r.error ? (failed[keys[i]] = r.error) : take(r.data, keys[i])));
    }
  }
  for (const m of C.FB_PAGE_METRICS) {
    const s = series[m[0]];
    if (s) { const days = Object.keys(s).sort(); values[m[0]] = m[4] === 'snapshot' ? s[days[days.length - 1]] : days.reduce((a, d) => a + s[d], 0); }
    metrics.push(metricRow('facebook', m, s ? values[m[0]] : undefined, { series: s || null, error: s ? null : failed[m[0]] || 'Meta no devolvió datos para esta métrica' }));
  }
  return { section: { id: `facebook:${page.id}`, network: 'facebook', title: `Facebook · ${page.name}`, picture: page.picture || null, metrics }, warnings };
}

export async function fbPosts(page, pt, since, until) {
  const base = 'id,created_time,message,permalink_url,full_picture,status_type,attachments{media_type},shares,comments.summary(true).limit(0),reactions.summary(true).limit(0)';
  const all = C.FB_POST_METRICS.map(m => m[0]); const safe = ['post_media_view', 'post_total_media_view_unique', 'post_clicks'];
  let rows = null; let used = all;
  for (const list of [all, safe, null]) {
    try {
      rows = []; let url = G(`/${page.id}/posts`); let q = { fields: base + (list ? `,insights.metric(${list.join(',')})` : ''), since: unix(since), until: unix(until), limit: 50, access_token: pt };
      for (let i = 0; i < 6 && url; i++) { const r = await request('meta', url, { query: q }); rows.push(...(r.data || [])); url = r.paging?.next || null; q = undefined; }
      used = list || []; break;
    } catch (e) { if (e.code === 190) throw e; rows = null; }
  }
  if (!rows) return [];
  return rows.map(p => {
    const mt = p.attachments?.data?.[0]?.media_type || '';
    const m = { likes: num(p.reactions?.summary?.total_count), comments: num(p.comments?.summary?.total_count), shares: num(p.shares?.count) };
    for (const ins of p.insights?.data || []) m[ins.name] = sumVal(ins.values?.[0]?.value);
    if (used.includes('post_media_view')) m.views = m.post_media_view;
    if (used.includes('post_total_media_view_unique')) m.reach = m.post_total_media_view_unique;
    if (m.post_clicks !== undefined) m.clicks = m.post_clicks;
    m.eng = m.likes + m.comments + m.shares;
    if (m.reach) m.engRate = +((m.eng / m.reach) * 100).toFixed(2);
    return { network: 'facebook', id: p.id, date: p.created_time, type: /video/.test(mt) ? 'video' : /album/.test(mt) ? 'carousel' : /photo/.test(mt) ? 'image' : 'text', thumb: p.full_picture || null, permalink: p.permalink_url, caption: (p.message || '').slice(0, 500), account: page.name, metrics: m };
  });
}

// ------------------------------------------------------------------ Instagram
export async function igSection(ig, tk, since, until) {
  const metrics = []; const warnings = [];
  let info = {};
  try { info = await metaGet(`/${ig.id}`, tk, { fields: C.IG_ACCOUNT_FIELDS.map(f => f[0]).join(',') }); } catch (e) { warnings.push(`IG ${ig.name}: ${errMsg(e)}`); }
  for (const f of C.IG_ACCOUNT_FIELDS) metrics.push(metricRow('instagram', f, info[f[0]] ?? undefined));
  const keys = C.IG_ACCOUNT_METRICS.map(m => m[0]); const totals = {}; const failed = {}; const seen = new Set();
  const take = (data) => { for (const r of data || []) { seen.add(r.name); totals[r.name] = (totals[r.name] || 0) + num(r.total_value?.value); } };
  let follows = 0, unfollows = 0, followsOk = false;
  for (const c of chunks(since, until, 30)) {
    const s = unix(c.start), u = unix(c.end);
    try { take((await metaGet(`/${ig.id}/insights`, tk, { metric: keys.join(','), period: 'day', metric_type: 'total_value', since: s, until: u })).data); }
    catch (e) {
      if (e.code === 190) throw e;
      const res = await metaBatch(tk, keys.map(k => `${ig.id}/insights?metric=${k}&period=day&metric_type=total_value&since=${s}&until=${u}`));
      res.forEach((r, i) => (r.error ? (failed[keys[i]] = r.error) : take(r.data)));
    }
    try {
      const r = await metaGet(`/${ig.id}/insights`, tk, { metric: 'follows_and_unfollows', period: 'day', metric_type: 'total_value', breakdown: 'follow_type', since: s, until: u });
      for (const x of r.data?.[0]?.total_value?.breakdowns?.[0]?.results || []) { if ((x.dimension_values || []).includes('FOLLOWER')) follows += num(x.value); else if ((x.dimension_values || []).includes('NON_FOLLOWER')) unfollows += num(x.value); }
      followsOk = true;
    } catch { /* sin desglose */ }
  }
  for (const m of C.IG_ACCOUNT_METRICS) metrics.push(metricRow('instagram', m, seen.has(m[0]) ? totals[m[0]] : undefined, { error: seen.has(m[0]) ? null : failed[m[0]] || 'Meta no devolvió datos para esta métrica' }));
  // Desgloses (Reels / publicaciones / historias, seguidores / no seguidores, botones de contacto)
  const bdTotals = {}; const bdOk = new Set();
  for (const c of chunks(since, until, 30)) {
    const urls = C.IG_ACCOUNT_BREAKDOWNS.map(([metric, bd]) => `${ig.id}/insights?metric=${metric}&period=day&metric_type=total_value&breakdown=${bd}&since=${unix(c.start)}&until=${unix(c.end)}`);
    const res = await metaBatch(tk, urls);
    res.forEach((r, i) => {
      if (r.error) return; const map = C.IG_ACCOUNT_BREAKDOWNS[i][2]; bdOk.add(i);
      for (const x of r.data?.[0]?.total_value?.breakdowns?.[0]?.results || []) { const d = map[x.dimension_values?.[0]]; if (d) bdTotals[d[0]] = (bdTotals[d[0]] || 0) + num(x.value); }
    });
  }
  C.IG_ACCOUNT_BREAKDOWNS.forEach(([, , map], i) => { if (!bdOk.has(i)) return; for (const [key, label] of Object.values(map)) metrics.push(metricRow('instagram', [key, label, ''], bdTotals[key] ?? 0)); });
  metrics.push(metricRow('instagram', C.IG_ACCOUNT_SPECIAL[0], followsOk ? follows : undefined));
  metrics.push(metricRow('instagram', C.IG_ACCOUNT_SPECIAL[1], followsOk ? unfollows : undefined));
  let net;
  if (Date.now() - since.getTime() <= 30 * 86400000) {
    try { const r = await metaGet(`/${ig.id}/insights`, tk, { metric: 'follower_count', period: 'day', since: unix(since), until: unix(until) }); net = (r.data?.[0]?.values || []).reduce((a, v) => a + num(v.value), 0); } catch { /* */ }
  }
  metrics.push(metricRow('instagram', C.IG_ACCOUNT_SPECIAL[2], net, { error: net === undefined ? 'Instagram solo entrega este dato para los últimos 30 días' : null }));
  return { section: { id: `instagram:${ig.id}`, network: 'instagram', title: `Instagram · ${ig.name}`, picture: ig.picture || null, metrics }, warnings };
}

const igType = (m) => (m.media_product_type === 'STORY' ? 'story' : m.media_product_type === 'REELS' || m.media_type === 'VIDEO' ? 'video' : m.media_type === 'CAROUSEL_ALBUM' ? 'carousel' : 'image');
export async function igPosts(ig, tk, since, until) {
  const base = 'id,caption,media_type,media_product_type,timestamp,permalink,thumbnail_url,media_url,like_count,comments_count';
  let rows = null; let withIns = true;
  for (const ins of [true, false]) {
    try {
      rows = []; let url = G(`/${ig.id}/media`); let q = { fields: base + (ins ? `,insights.metric(${C.IG_MEDIA_COMMON.join(',')})` : ''), limit: 50, access_token: tk };
      for (let i = 0; i < 10 && url; i++) {
        const r = await request('meta', url, { query: q }); const data = r.data || [];
        rows.push(...data); url = r.paging?.next || null; q = undefined;
        if (data.length && new Date(data[data.length - 1].timestamp) < since) break;
      }
      withIns = ins; break;
    } catch (e) { if (e.code === 190) throw e; rows = null; }
  }
  try { const st = await metaGet(`/${ig.id}/stories`, tk, { fields: base }); rows = [...(rows || []), ...(st.data || [])]; } catch { /* sin historias activas */ }
  if (!rows) return [];
  const media = rows.filter(m => { const t = new Date(m.timestamp); return t >= since && t < until; });
  const posts = media.map(m => {
    const met = { likes: num(m.like_count), comments: num(m.comments_count) };
    for (const x of m.insights?.data || []) met[x.name] = num(x.values?.[0]?.value ?? x.total_value?.value);
    return { network: 'instagram', id: m.id, date: m.timestamp, type: igType(m), thumb: m.thumbnail_url || m.media_url || null, permalink: m.permalink, caption: (m.caption || '').slice(0, 500), account: ig.name, metrics: met, _pt: m.media_product_type };
  });
  // Métricas propias de cada formato (y las comunes si no vinieron arriba), las opcionales
  // una por una y los desgloses (omisiones de historias, acciones en el perfil)
  const jobs = [];
  posts.forEach((p, i) => {
    const kind = p.type === 'story' ? 'story' : p._pt === 'REELS' ? 'reels' : 'feed';
    const main = [...(withIns ? [] : C.IG_MEDIA_COMMON), ...C.IG_MEDIA_EXTRA[kind]].filter(k => !(kind === 'story' && ['likes', 'comments', 'saved'].includes(k)));
    jobs.push({ i, url: `${p.id}/insights?metric=${main.join(',')}`, fallback: main });
    for (const k of C.IG_MEDIA_OPTIONAL[kind]) jobs.push({ i, url: `${p.id}/insights?metric=${k}` });
    for (const [metric, bd, prefix] of C.IG_MEDIA_BREAKDOWNS[kind]) jobs.push({ i, url: `${p.id}/insights?metric=${metric}&breakdown=${bd}&metric_type=total_value`, prefix });
  });
  const res = jobs.length ? await metaBatch(tk, jobs.map(j => j.url)) : [];
  const retry = [];
  res.forEach((r, n) => {
    const j = jobs[n]; const m = posts[j.i].metrics;
    if (r.error) { if (j.fallback && j.fallback.length > 1) retry.push(...j.fallback.map(k => ({ i: j.i, url: `${posts[j.i].id}/insights?metric=${k}` }))); return; }
    for (const x of r.data || []) {
      if (j.prefix) { for (const b of x.total_value?.breakdowns?.[0]?.results || []) m[j.prefix + String(b.dimension_values?.[0] || '').toLowerCase()] = num(b.value); }
      else m[x.name] = num(x.values?.[0]?.value ?? x.total_value?.value);
    }
  });
  // Si Meta rechazó el grupo (por una métrica retirada), se piden una por una y sigue lo demás
  if (retry.length) (await metaBatch(tk, retry.map(j => j.url))).forEach((r, n) => { for (const x of r.data || []) posts[retry[n].i].metrics[x.name] = num(x.values?.[0]?.value ?? x.total_value?.value); });
  for (const p of posts) {
    const m = p.metrics; delete p._pt;
    if (m.saved !== undefined) m.saves = m.saved;
    m.eng = m.total_interactions ?? (m.likes + m.comments + num(m.shares) + num(m.saved));
    if (m.reach) m.engRate = +((m.eng / m.reach) * 100).toFixed(2);
  }
  return posts;
}

// ------------------------------------------------------------------ Meta Ads
async function adsInsights(acc, token, tr, level, extraFields) {
  const all = [...C.ADS_GROUPS.flat(), ...(level === 'ad' ? C.ADS_AD_ONLY.map(f => f[0]) : [])];
  const q = (fields) => {
    const rows = []; let url = G(`/${acc.id}/insights`); let qq = { level, fields: [...extraFields, ...fields].join(','), time_range: tr, limit: 200, access_token: token };
    return (async () => { for (let i = 0; i < 5 && url; i++) { const r = await request('meta', url, { query: qq }); rows.push(...(r.data || [])); url = r.paging?.next || null; qq = undefined; } return rows; })();
  };
  const warnings = [];
  try { return { rows: await q(all), warnings }; }
  catch (e) {
    if (e.code === 190) throw e;
    // Por partes: se unen las filas por id
    const key = level === 'account' ? () => 'acc' : (r) => r[`${level}_id`];
    const merged = new Map();
    const groups = [...C.ADS_GROUPS, ...(level === 'ad' ? [C.ADS_AD_ONLY.map(f => f[0])] : [])];
    for (const g of groups) {
      try { for (const r of await q(g)) merged.set(key(r), { ...(merged.get(key(r)) || {}), ...r }); }
      catch (e2) { if (e2.code === 190) throw e2; warnings.push(`Meta Ads ${acc.name}: no disponibles ${g.slice(0, 3).join(', ')}… (${errMsg(e2)})`); }
    }
    return { rows: [...merged.values()], warnings };
  }
}

export async function metaAdsSection(acc, token, since, until, light) {
  const tr = { since: ymd(since), until: ymd(new Date(until.getTime() - 86400000)) };
  const out = { section: null, campaigns: [], ads: [], warnings: [] };
  const accR = await adsInsights(acc, token, tr, 'account', []); out.warnings.push(...accR.warnings);
  const flat = flattenAds(accR.rows[0] || {});
  out.section = { id: `meta_ads:${acc.id}`, network: 'meta_ads', title: `Meta Ads · ${acc.name}`, currency: acc.currency, metrics: Object.entries(flat).map(([k, v]) => { const [label, unit] = adsLabel(k); return { id: `meta_ads.${k}`, key: k, label, desc: '', unit, value: v, status: 'ok' }; }).sort((a, b) => a.label.localeCompare(b.label, 'es')) };
  if (!accR.rows.length) out.section.empty = 'Sin actividad publicitaria en este periodo.';
  if (light) return out;
  const camp = await adsInsights(acc, token, tr, 'campaign', ['campaign_id', 'campaign_name', 'objective']); out.warnings.push(...camp.warnings);
  out.campaigns = camp.rows.map(r => ({ platform: 'Meta Ads', account: acc.name, currency: acc.currency, id: r.campaign_id, name: r.campaign_name, objective: r.objective || null, metrics: flattenAds(r) }));
  const ad = await adsInsights(acc, token, tr, 'ad', ['ad_id', 'ad_name', 'adset_name', 'campaign_name', 'objective']); out.warnings.push(...ad.warnings);
  const info = {};
  try {
    let url = G(`/${acc.id}/ads`); let q = { fields: 'id,effective_status,preview_shareable_link,creative{thumbnail_url,image_url,object_type,effective_object_story_id,instagram_permalink_url}', limit: 200, access_token: token };
    for (let i = 0; i < 5 && url; i++) { const r = await request('meta', url, { query: q }); for (const a of r.data || []) info[a.id] = a; url = r.paging?.next || null; q = undefined; }
  } catch (e) { out.warnings.push(`Meta Ads creativos: ${errMsg(e)}`); }
  out.ads = ad.rows.map(r => {
    const x = info[r.ad_id] || {}; const story = x.creative?.effective_object_story_id;
    return { platform: 'Meta Ads', account: acc.name, currency: acc.currency, id: r.ad_id, name: r.ad_name, adset: r.adset_name, campaign: r.campaign_name, objective: r.objective || null, status: x.effective_status || null,
      thumb: x.creative?.thumbnail_url || x.creative?.image_url || null, isVideo: /VIDEO/.test(x.creative?.object_type || '') || !!r.video_play_actions,
      permalink: x.creative?.instagram_permalink_url || (story ? `https://www.facebook.com/${story}` : null), preview: x.preview_shareable_link || null, metrics: flattenAds(r) };
  });
  return out;
}

// ------------------------------------------------------------------ otras redes (lo que su API ya entrega)
function genericSection(conn, provider, res) {
  const sections = [];
  for (const [net, row] of Object.entries(res.totals || {})) {
    const defs = ORGANIC[net]?.metrics || PAID;
    const label = (k) => (defs.find(d => d[0] === k) || PAID.find(d => d[0] === k) || [k, k])[1];
    const unit = (k) => ({ pct: 'pct', money: 'money', dec: 'dec' })[(defs.find(d => d[0] === k) || PAID.find(d => d[0] === k) || [])[2]] || 'n';
    sections.push({ id: `${net}:${conn.id}`, network: net, title: `${ORGANIC[net]?.name || provider.name} · ${conn.account?.name || ''}`, metrics: Object.entries(row).map(([k, v]) => ({ id: `${net}.${k}`, key: k, label: label(k), desc: '', unit: unit(k), value: v, status: 'ok' })) });
  }
  return sections;
}

// ------------------------------------------------------------------ principal
export async function explore(clientId, { since, until, light = false }) {
  const out = { since: ymd(since), until: ymd(new Date(until.getTime() - 86400000)), sections: [], posts: [], campaigns: [], ads: [], warnings: [], fetchedAt: Date.now() };
  for (const conn of db().connections.filter(c => c.clientId === clientId && c.status !== 'needs_reauth')) {
    const provider = byId[conn.provider];
    try {
      if (conn.demo) { const d = demoExplore(provider, conn, { since, until, light }); for (const k of ['sections', 'posts', 'campaigns', 'ads']) out[k].push(...d[k]); continue; }
      const tokens = await getTokens(conn);
      if (conn.provider === 'meta') {
        const jobs = [
          ...selected(conn, 'fb_page').map(p => async () => { const pt = tokens.pages?.[p.id] || tokens.user; const r = await fbPageSection(p, pt, since, until); out.sections.push(r.section); out.warnings.push(...r.warnings); if (!light) out.posts.push(...await fbPosts(p, pt, since, until)); }),
          ...selected(conn, 'ig_account').map(ig => async () => { const tk = tokens.pages?.[ig.parent] || tokens.user; const r = await igSection(ig, tk, since, until); out.sections.push(r.section); out.warnings.push(...r.warnings); if (!light) out.posts.push(...await igPosts(ig, tk, since, until)); }),
          ...selected(conn, 'meta_ad_account').map(acc => async () => { const r = await metaAdsSection(acc, tokens.user, since, until, light); out.sections.push(r.section); out.campaigns.push(...r.campaigns); out.ads.push(...r.ads); out.warnings.push(...r.warnings); }),
        ];
        await pool(jobs, 4, async (job) => { try { await job(); } catch (e) { if (e.code === 190) throw e; out.warnings.push(`${provider.name}: ${errMsg(e)}`); } });
      } else if (RANGE[conn.provider]) {
        const r = await RANGE[conn.provider](conn, tokens, { since, until, light });
        out.sections.push(...genericSection(conn, provider, r)); out.posts.push(...r.posts.map(p => ({ ...p, account: conn.account?.name || '' }))); out.ads.push(...r.ads); out.warnings.push(...r.warnings);
      } else {
        const months = db().metrics[clientId]?.[conn.id] || {};
        const totals = {};
        for (const [net, list] of Object.entries(months)) for (const [key, row] of Object.entries(list)) if (key >= out.since.slice(0, 7) && key <= out.until.slice(0, 7)) for (const [k, v] of Object.entries(row)) (totals[net] ??= {})[k] = (totals[net][k] || 0) + v;
        out.sections.push(...genericSection(conn, provider, { totals }).map(s => ({ ...s, approx: 'Datos mensuales (los meses que tocan el rango).' })));
      }
    } catch (e) { out.warnings.push(`${provider.name}: ${errMsg(e)}`); }
  }
  for (const s of out.sections) for (const m of s.metrics) if (m.label === m.key) { const d = (ORGANIC[s.network]?.metrics || []).find(x => x[0] === m.key) || PAID.find(x => x[0] === m.key); if (d) { m.label = d[1]; m.unit = { pct: 'pct', money: 'money', dec: 'dec' }[d[2]] || m.unit; } }
  for (const p of out.posts) { p.metrics.eng ??= num(p.metrics.likes) + num(p.metrics.comments) + num(p.metrics.shares); if (p.metrics.reach && p.metrics.engRate === undefined) p.metrics.engRate = +((p.metrics.eng / p.metrics.reach) * 100).toFixed(2); }
  out.posts.sort((a, b) => new Date(b.date) - new Date(a.date));
  out.sections.sort((a, b) => ['facebook', 'instagram', 'meta_ads'].indexOf(a.network) - ['facebook', 'instagram', 'meta_ads'].indexOf(b.network));
  // Métricas calculadas del cliente (engagement rate, totales FB+IG, costo por lead…)
  const defs = calc.definitions(findClient(clientId));
  if (defs.length) {
    const vals = Object.fromEntries(Object.entries(flatValues(out)).map(([k, v]) => [k, v.value]));
    out.sections.push({ id: 'calc:' + clientId, network: 'calc', title: 'Mis métricas calculadas', metrics: defs.map(d => {
      const v = calc.evalFormula(d.formula, vals, null);
      return { id: `calc.${d.id}`, key: d.id, label: d.label, desc: d.formula, unit: d.unit || 'n', value: v, status: v === null ? 'unavailable' : 'ok', error: v === null ? (/\{prev:/.test(d.formula) ? 'Usa el periodo anterior: se calcula dentro de las presentaciones.' : 'Falta alguno de los datos de la fórmula en este periodo (o divide entre cero).') : null };
    }) });
  }
  out.adsLabels = Object.fromEntries([...new Set([...out.campaigns, ...out.ads].flatMap(a => Object.keys(a.metrics || {})))].map(k => [k, adsLabel(k)]));
  return out;
}

/** {id: valor} sumando las cuentas de la misma red (para slides de métricas elegidas). */
export function flatValues(result) {
  const out = {};
  for (const s of result.sections || []) for (const m of s.metrics) {
    if (m.status !== 'ok' || typeof m.value !== 'number') continue;
    const prev = out[m.id];
    out[m.id] = { value: (prev?.value || 0) + m.value, label: m.label, unit: m.unit, network: s.network };
    if (['pct', 'dec'].includes(m.unit) && prev) out[m.id].value = (prev.value + m.value) / 2; // promedio para tasas
  }
  return out;
}

export const POST_LABELS = {
  reach: ['Alcance', 'n'], views: ['Visualizaciones (antes impresiones)', 'n'],
  reels_skip_rate: ['Tasa de omisión (3 s)', 'pct'], crossposted_views: ['Vistas en Facebook (compartido)', 'n'], facebook_views: ['Vistas en Facebook', 'n'], total_views: ['Vistas totales IG + FB', 'n'], link_clicks: ['Clics en el enlace', 'n'],
  nav_tap_forward: ['Omisiones (toque adelante)', 'n'], nav_tap_back: ['Toques hacia atrás', 'n'], nav_tap_exit: ['Salidas de la historia', 'n'], nav_swipe_forward: ['Deslizó a otra cuenta', 'n'],
  pa_bio_link_clicked: ['Clics al link de la bio', 'n'], pa_call: ['Llamadas', 'n'], pa_direction: ['Cómo llegar', 'n'], pa_email: ['Correos', 'n'], pa_text: ['Mensajes de texto', 'n'], pa_other: ['Otras acciones en el perfil', 'n'], eng: ['Interacciones', 'n'], engRate: ['Tasa de interacción', 'pct'], likes: ['Me gusta / reacciones', 'n'], comments: ['Comentarios', 'n'], shares: ['Compartidos', 'n'], saves: ['Guardados', 'n'],
  clicks: ['Clics', 'n'], follows: ['Seguidores ganados', 'n'], profile_visits: ['Visitas al perfil', 'n'], profile_activity: ['Acciones en el perfil', 'n'], reposts: ['Reposts', 'n'], replies: ['Respuestas', 'n'], navigation: ['Navegación', 'n'],
  ig_reels_avg_watch_time: ['Tiempo promedio visto', 'ms'], ig_reels_video_view_total_time: ['Tiempo total visto', 'ms'], total_interactions: ['Interacciones (IG)', 'n'], saved: ['Guardados (IG)', 'n'],
  post_reactions_like_total: ['👍 Me gusta', 'n'], post_reactions_love_total: ['❤️ Me encanta', 'n'], post_reactions_wow_total: ['😮 Me asombra', 'n'], post_reactions_haha_total: ['😆 Me divierte', 'n'],
  post_video_views: ['Reproducciones 3 s', 'n'], post_video_views_unique: ['Personas que vieron el video', 'n'], post_video_avg_time_watched: ['Tiempo promedio visto', 'ms'], post_video_view_time: ['Tiempo total visto', 'ms'], post_video_complete_views_organic: ['Vistas completas orgánicas', 'n'],
  post_media_view: ['Visualizaciones (FB)', 'n'], post_total_media_view_unique: ['Espectadores (FB)', 'n'], post_clicks: ['Clics (FB)', 'n'],
};
export { flattenAds, adsLabel };
