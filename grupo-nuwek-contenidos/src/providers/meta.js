// Meta: Facebook Pages + Instagram Business + Meta Ads con un solo "Conectar".
// Flujo: código -> token corto -> token de larga duración (60 días) -> tokens de página
// (los tokens de página obtenidos de un token largo no caducan; Meta sí exige que el
// usuario vuelva a dar acceso cada 90 días: "data_access_expires_at").
import { isStory, isReel, collabsOf } from '../posts.js';
import { config } from '../config.js';
import fs from 'node:fs';
import path from 'node:path';
const mimeOf = (f) => ({ '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.gif': 'image/gif', '.mp4': 'video/mp4', '.mov': 'video/quicktime', '.m4v': 'video/mp4', '.webm': 'video/webm' })[path.extname(f).toLowerCase()] || 'application/octet-stream';
import { request, sleep } from '../http.js';
import { addTo, setOn, selected, num, isVideoUrl, mediaList, captionOf } from './_util.js';
import { chunks, monthKey, unix, ymd } from '../time.js';

const V = () => config.meta.graphVersion;
export const G = (p) => `https://graph.facebook.com/${V()}${p}`;
const appToken = () => `${config.meta.appId}|${config.meta.appSecret}`;

export async function metaGet(path, token, query = {}) {
  return request('meta', G(path), { query: { ...query, access_token: token } });
}

export async function metaPaged(path, token, query = {}, maxPages = 10) {
  const out = [];
  let url = G(path); let q = { ...query, access_token: token };
  for (let i = 0; i < maxPages && url; i++) {
    const r = await request('meta', url, { query: q });
    out.push(...(r.data || []));
    url = r.paging?.next || null; q = undefined;
  }
  return out;
}

export function metaAuthorizeUrl({ state, redirectUri, scopes, configId }) {
  const u = new URL(`https://www.facebook.com/${V()}/dialog/oauth`);
  u.searchParams.set('client_id', config.meta.appId);
  u.searchParams.set('redirect_uri', redirectUri);
  u.searchParams.set('state', state);
  u.searchParams.set('response_type', 'code');
  if (configId) { u.searchParams.set('config_id', configId); u.searchParams.set('override_default_response_type', 'true'); }
  else u.searchParams.set('scope', scopes);
  // Vuelve a pedir los permisos que la persona desmarcó antes (si no, Facebook ya no los pregunta)
  u.searchParams.set('auth_type', 'rerequest');
  return u.toString();
}

export async function metaExchange({ code, redirectUri }) {
  const short = await request('meta', G('/oauth/access_token'), { query: { client_id: config.meta.appId, client_secret: config.meta.appSecret, redirect_uri: redirectUri, code } });
  const long = await request('meta', G('/oauth/access_token'), { query: { grant_type: 'fb_exchange_token', client_id: config.meta.appId, client_secret: config.meta.appSecret, fb_exchange_token: short.access_token } });
  return { access_token: long.access_token, expires_in: long.expires_in || 60 * 86400 };
}

export async function debugToken(token) {
  const r = await request('meta', G('/debug_token'), { query: { input_token: token, access_token: appToken() } });
  return r.data || {};
}

export async function metaHealth(conn, tokens) {
  const d = await debugToken(tokens.user);
  if (!d.is_valid) return { ok: false, needsReauth: true, message: d.error?.message || 'El acceso fue revocado o expiró. Reconecta la cuenta.' };
  const dataAccess = d.data_access_expires_at ? d.data_access_expires_at * 1000 : null;
  const expires = d.expires_at ? d.expires_at * 1000 : null;
  return { ok: true, dataAccessExpiresAt: dataAccess, expiresAt: expires || null };
}

const maxOf = (list, types) => (list || []).filter(a => types.includes(a.action_type)).reduce((m, a) => Math.max(m, num(a.value)), 0);
/** Convierte la fila de insights de Meta en métricas con nombre (sin duplicar tipos equivalentes). */
export function metaAdMetrics(r) {
  const a = r.actions || [], v = r.action_values || [];
  const PURCHASE = ['omni_purchase', 'purchase', 'offsite_conversion.fb_pixel_purchase', 'onsite_web_purchase'];
  const LEAD = ['lead', 'onsite_conversion.lead_grouped', 'offsite_conversion.fb_pixel_lead', 'leadgen_grouped'];
  const m = {
    spend: num(r.spend), impressions: num(r.impressions), reach: num(r.reach), frequency: num(r.frequency), clicks: num(r.clicks),
    link_clicks: num(r.inline_link_clicks) || maxOf(a, ['link_click']), landing_page_views: maxOf(a, ['landing_page_view', 'omni_landing_page_view']),
    ctr: num(r.ctr), cpc: num(r.cpc), cpm: num(r.cpm),
    video_views: maxOf(a, ['video_view']), thruplays: maxOf(r.video_thruplay_watched_actions, ['video_view']),
    post_engagement: maxOf(a, ['post_engagement']), follows: maxOf(a, ['like', 'onsite_conversion.follow', 'follow']),
    messaging: maxOf(a, ['onsite_conversion.messaging_conversation_started_7d', 'messaging_conversation_started_7d']),
    leads: maxOf(a, LEAD), app_installs: maxOf(a, ['omni_app_install', 'mobile_app_install', 'app_install']),
    purchases: maxOf(a, PURCHASE), purchase_value: maxOf(v, PURCHASE),
  };
  m.conversions = m.purchases || m.leads || maxOf(a, ['offsite_conversion.fb_pixel_custom', 'onsite_conversion.flow_complete']);
  if (m.spend && m.purchase_value) m.roas = +(m.purchase_value / m.spend).toFixed(2);
  return m;
}

export default {
  id: 'meta',
  name: 'Facebook + Instagram',
  networks: ['facebook', 'instagram', 'meta_ads'],
  icon: 'meta-logo',
  color: '#0866ff',
  description: 'Páginas de Facebook, cuentas de Instagram Business/Creador y cuentas publicitarias de Meta Ads.',
  permissions: ['Leer estadísticas de tus páginas e Instagram', 'Publicar los posts aprobados en la parrilla', 'Responder comentarios y mensajes desde la Bandeja', 'Leer resultados de tus campañas de Meta Ads'],
  setup: 'https://developers.facebook.com/apps/',
  envKeys: ['META_APP_ID', 'META_APP_SECRET'],
  configured: () => !!(config.meta.appId && config.meta.appSecret),
  canPublish: ['Facebook', 'Instagram'],

  authorizeUrl: ({ state, redirectUri }) => metaAuthorizeUrl({ state, redirectUri, scopes: config.meta.scopes, configId: config.meta.configId }),
  exchangeCode: metaExchange,

  async finalize(tokenSet) {
    const user = tokenSet.access_token;
    const me = await metaGet('/me', user, { fields: 'id,name' });
    const pages = await metaPaged('/me/accounts', user, { fields: 'id,name,access_token,picture{url},instagram_business_account{id,username,name,profile_picture_url,followers_count}', limit: 100 });
    let adAccounts = [];
    try { adAccounts = await metaPaged('/me/adaccounts', user, { fields: 'id,name,account_status,currency', limit: 100 }); } catch { /* sin ads_read */ }
    let dbg = {};
    try { dbg = await debugToken(user); } catch { /* opcional */ }

    const single = pages.length === 1;
    const assets = [];
    const pageTokens = {};
    for (const p of pages) {
      pageTokens[p.id] = p.access_token;
      assets.push({ id: p.id, type: 'fb_page', network: 'facebook', name: p.name, picture: p.picture?.data?.url || null, selected: single });
      const ig = p.instagram_business_account;
      if (ig) assets.push({ id: ig.id, type: 'ig_account', network: 'instagram', name: '@' + (ig.username || ig.name), parent: p.id, picture: ig.profile_picture_url || null, followers: ig.followers_count, selected: single });
    }
    for (const a of adAccounts) assets.push({ id: a.id, type: 'meta_ad_account', network: 'meta_ads', name: `${a.name} (${a.currency})`, currency: a.currency, active: a.account_status === 1, selected: adAccounts.length === 1 });

    return {
      account: { id: me.id, name: me.name },
      assets,
      tokens: { user, pages: pageTokens },
      expiresAt: dbg.expires_at ? dbg.expires_at * 1000 : Date.now() + (tokenSet.expires_in || 5184000) * 1000,
      dataAccessExpiresAt: dbg.data_access_expires_at ? dbg.data_access_expires_at * 1000 : null,
      scopes: dbg.scopes || config.meta.scopes.split(','),
    };
  },

  // Los tokens de Meta no se renuevan con refresh_token: la cuenta se mantiene viva
  // mientras el usuario no revoque el acceso. El chequeo de salud avisa antes de que venza.
  refresh: null,
  health: metaHealth,

  async sync(conn, tokens, { months }) {
    const monthly = {}; const ads = []; const demographics = {}; const warnings = [];
    const range = { start: months[0].start, end: months[months.length - 1].end };
    const currentKey = months[months.length - 1].key;

    // ---------- Facebook Pages ----------
    for (const page of selected(conn, 'fb_page')) {
      const pt = tokens.pages?.[page.id] || tokens.user;
      try {
        const info = await metaGet(`/${page.id}`, pt, { fields: 'followers_count,fan_count' });
        setOn(monthly, 'facebook', currentKey, { followers: info.followers_count ?? info.fan_count ?? 0 });
      } catch (e) { warnings.push(`FB ${page.name}: ${e.message}`); }

      const metricMap = {
        page_total_media_view_unique: 'reach',
        page_media_view: 'views',
        page_post_engagements: 'eng',
        page_daily_follows_unique: 'newFollowers',
        page_video_views: 'rep3s',
        page_views_total: 'visits',
      };
      // Una sola consulta con todas las métricas por bloque de 90 días (si Meta retiró alguna, se piden por separado)
      const takeRows = (data, asked) => { for (const series of data || []) for (const v of series.values || []) {
        const val = typeof v.value === 'object' ? Object.values(v.value || {}).reduce((a, b) => a + num(b), 0) : num(v.value);
        // end_time es el final del día: restamos 1 seg para caer en el día correcto
        addTo(monthly, 'facebook', monthKey(new Date(new Date(v.end_time).getTime() - 1000)), { [metricMap[series.name || asked]]: val });
      } };
      for (const c of chunks(range.start, range.end, 90)) {
        const q = { period: 'day', since: unix(c.start), until: unix(c.end) };
        try { takeRows((await metaGet(`/${page.id}/insights`, pt, { metric: Object.keys(metricMap).join(','), ...q })).data); }
        catch (e) {
          if (e.code === 190) throw e;
          for (const metric of Object.keys(metricMap)) {
            try { takeRows((await metaGet(`/${page.id}/insights`, pt, { metric, ...q })).data, metric); }
            catch (e2) { if (e2.code === 190) throw e2; warnings.push(`FB ${page.name} · ${metric}: ${e2.message}`); }
          }
        }
      }
      // Publicaciones: comentarios, compartidos y clics por mes
      try {
        const posts = await metaPaged(`/${page.id}/posts`, pt, { fields: 'id,created_time,shares,comments.summary(true).limit(0),reactions.summary(true).limit(0)', since: unix(range.start), until: unix(range.end), limit: 100 }, 5);
        for (const p of posts) addTo(monthly, 'facebook', monthKey(p.created_time), { posts: 1, shares: num(p.shares?.count), comments: num(p.comments?.summary?.total_count), likes: num(p.reactions?.summary?.total_count) });
      } catch (e) { warnings.push(`FB ${page.name} posts: ${e.message}`); }
    }

    // ---------- Instagram ----------
    for (const ig of selected(conn, 'ig_account')) {
      const tk = tokens.pages?.[ig.parent] || tokens.user;
      try {
        const info = await metaGet(`/${ig.id}`, tk, { fields: 'followers_count,media_count' });
        setOn(monthly, 'instagram', currentKey, { followers: num(info.followers_count) });
      } catch (e) { warnings.push(`IG ${ig.name}: ${e.message}`); }

      const metrics = ['views', 'reach', 'total_interactions', 'accounts_engaged', 'likes', 'comments', 'shares', 'saves', 'replies', 'profile_links_taps', 'follows_and_unfollows'];
      const fieldOf = { views: 'views', reach: 'reach', total_interactions: 'eng', accounts_engaged: 'engagedAccounts', replies: 'replies', likes: 'likes', comments: 'comments', shares: 'shares', saves: 'saves', profile_links_taps: 'linkClicks', follows_and_unfollows: 'newFollowers' };
      for (const m of months) {
        for (const c of chunks(m.start, m.end, 30)) {
          const ask = async (list) => metaGet(`/${ig.id}/insights`, tk, { metric: list.join(','), period: 'day', metric_type: 'total_value', since: unix(c.start), until: unix(c.end) });
          let rows = [];
          try { rows = (await ask(metrics)).data || []; }
          catch (e) {
            if (e.needsReauth) throw e;
            for (const one of metrics) { try { rows.push(...((await ask([one])).data || [])); } catch { /* métrica no disponible */ } }
          }
          for (const r of rows) {
            let val = r.total_value?.value;
            if (r.name === 'follows_and_unfollows') {
              const br = r.total_value?.breakdowns?.[0]?.results || [];
              const fol = br.find(x => (x.dimension_values || []).includes('FOLLOWER'));
              val = fol ? fol.value : num(val);
            }
            addTo(monthly, 'instagram', m.key, { [fieldOf[r.name]]: num(val) });
          }
        }
      }
      // Demografía de seguidores
      try {
        let r;
        try { r = await metaGet(`/${ig.id}/insights`, tk, { metric: 'follower_demographics', period: 'lifetime', metric_type: 'total_value', breakdown: 'age,gender' }); }
        catch { r = await metaGet(`/${ig.id}/insights`, tk, { metric: 'follower_demographics', period: 'lifetime', metric_type: 'total_value', breakdown: 'age,gender', timeframe: 'this_month' }); }
        const results = r.data?.[0]?.total_value?.breakdowns?.[0]?.results || [];
        if (results.length) {
          const ages = ['13-17', '18-24', '25-34', '35-44', '45-54', '55-64', '65+'];
          const male = ages.map(() => 0), female = ages.map(() => 0); let other = 0;
          for (const x of results) {
            const [age, g] = x.dimension_values; const i = ages.indexOf(age);
            if (i < 0) continue;
            if (g === 'M') male[i] += x.value; else if (g === 'F') female[i] += x.value; else other += x.value;
          }
          demographics.instagram = { ages, male, female, other, updatedAt: Date.now() };
        }
      } catch (e) { warnings.push(`IG demografía: ${e.message}`); }
    }

    // ---------- Meta Ads (todas las métricas por campaña + objetivo) ----------
    const since = ymd(range.start), until = ymd(new Date(range.end.getTime() - 86400000));
    for (const acc of selected(conn, 'meta_ad_account')) {
      try {
        const full = 'campaign_id,campaign_name,objective,spend,impressions,reach,frequency,clicks,inline_link_clicks,ctr,cpc,cpm,actions,action_values,video_thruplay_watched_actions';
        let rows;
        try { rows = await metaPaged(`/${acc.id}/insights`, tokens.user, { level: 'campaign', fields: full, time_range: { since, until }, limit: 200 }, 5); }
        catch (e) {
          if (e.needsReauth) throw e;
          warnings.push(`Meta Ads ${acc.name}: algunas métricas no disponibles (${e.message})`);
          rows = await metaPaged(`/${acc.id}/insights`, tokens.user, { level: 'campaign', fields: 'campaign_id,campaign_name,objective,spend,impressions,reach,clicks,inline_link_clicks,actions', time_range: { since, until }, limit: 200 }, 5);
        }
        for (const r of rows) {
          const m = metaAdMetrics(r);
          ads.push({ platform: 'Meta Ads', account: acc.name, currency: acc.currency, campaign: r.campaign_name, campaignId: r.campaign_id, objective: r.objective || null, metrics: m,
            visits: m.link_clicks, leads: m.leads, imp: m.impressions, reach: m.reach, clicks: m.clicks, ctr: m.ctr, spend: m.spend, cpr: m.leads ? +(m.spend / m.leads).toFixed(2) : 0 });
        }
        const monthlyRows = await metaPaged(`/${acc.id}/insights`, tokens.user, { fields: 'spend,impressions,reach,clicks,inline_link_clicks,actions', time_increment: 'monthly', time_range: { since, until } }, 3);
        for (const r of monthlyRows) { const m = metaAdMetrics(r); addTo(monthly, 'meta_ads', r.date_start.slice(0, 7), { spend: m.spend, impressions: m.impressions, clicks: m.clicks, link_clicks: m.link_clicks, leads: m.leads, purchases: m.purchases }); }
      } catch (e) { if (e.needsReauth) throw e; warnings.push(`Meta Ads ${acc.name}: ${e.message}`); }
    }
    return { monthly, ads, demographics, warnings };
  },

  /** Convierte usuarios o IDs de páginas de Facebook en páginas reales. */
  async findPages(conn, tokens, list) {
    const page = selected(conn, 'fb_page')[0]; const pt = tokens.pages?.[page?.id] || tokens.user; const out = [];
    for (const input of list) {
      if (input === page?.id) { out.push({ input, error: 'es la misma página que publica.' }); continue; }
      try {
        const r = await metaGet(`/${encodeURIComponent(input)}`, pt, { fields: 'id,name' });
        out.push(r.id === page?.id ? { input, error: 'es la misma página que publica.' } : { input, id: r.id, name: r.name || input });
      } catch (e) {
        if (e.needsReauth) throw e;
        out.push(/^\d{5,}$/.test(input) ? { input, id: input, name: '', unverified: true } : { input, error: 'Meta no dejó buscarla por nombre. Escribe el ID numérico de la página (está en Información > Transparencia de la página).' });
      }
    }
    return out;
  },

  async publish(conn, tokens, post) {
    const media = mediaList(post);
    const local = post.localFiles || [];       // ruta del archivo en esta computadora (si existe)
    const caption = captionOf(post);
    const fileOf = async (f) => { const buf = await fs.promises.readFile(f); return { buf, blob: new Blob([buf], { type: mimeOf(f) }), name: path.basename(f) }; };
    const isVid = (k) => isVideoUrl(media[k] || local[k] || '');
    // Facebook: subir la foto directo (sin que Meta la descargue de tu computadora)
    const fbPhoto = async (pageId, pt, k, extra = {}) => {
      if (local[k]) {
        const { blob, name } = await fileOf(local[k]); const fd = new FormData();
        fd.append('source', blob, name); fd.append('access_token', pt); for (const [a, b] of Object.entries(extra)) fd.append(a, String(b));
        return request('meta', G(`/${pageId}/photos`), { method: 'POST', body: fd, timeout: 180000, retries: 1 });
      }
      return request('meta', G(`/${pageId}/photos`), { method: 'POST', form: { url: media[k], ...extra, access_token: pt } });
    };
    // Instagram solo acepta imágenes por enlace público: se suben como foto oculta y temporal
    // a la página de Facebook ligada y se usa ese enlace (también convierte PNG a JPG)
    const igPage = (ig) => ig.parent && tokens.pages[ig.parent] ? ig.parent : null;
    const hostedUrl = async (ig, filePath) => {
      const pageId = igPage(ig); if (!pageId) return null;
      const pt = tokens.pages[pageId]; const { blob, name } = await fileOf(filePath); const fd = new FormData();
      fd.append('source', blob, name); fd.append('published', 'false'); fd.append('temporary', 'true'); fd.append('access_token', pt);
      const up = await request('meta', G(`/${pageId}/photos`), { method: 'POST', body: fd, timeout: 180000, retries: 1 });
      const info = await metaGet(`/${up.id}`, pt, { fields: 'images' });
      const best = (info.images || []).sort((a, b) => (b.width || 0) - (a.width || 0))[0];
      if (!best?.source) throw new Error('Facebook no devolvió el enlace de la imagen para Instagram.');
      return best.source;
    };

    if (post.platform === 'Facebook') {
      const page = selected(conn, 'fb_page')[0];
      if (!page) throw new Error('Elige una página de Facebook en Conexiones.');
      const pt = tokens.pages[page.id];
      // Reels e historias de video: iniciar, subir y terminar (video_reels / video_stories)
      const fbVideo = async (edge, finish) => {
        const start = await request('meta', G(`/${page.id}/${edge}`), { method: 'POST', form: { upload_phase: 'start', access_token: pt } });
        const uri = start.upload_url || `https://rupload.facebook.com/video-upload/${V()}/${start.video_id}`;
        const auth = { Authorization: `OAuth ${pt}` };
        if (local[0]) { const { buf } = await fileOf(local[0]); await request('meta', uri, { method: 'POST', headers: { ...auth, offset: '0', file_size: String(buf.length) }, body: buf, timeout: 600000, retries: 1 }); }
        else await request('meta', uri, { method: 'POST', headers: { ...auth, file_url: media[0] }, timeout: 180000, retries: 1 });
        const end = await request('meta', G(`/${page.id}/${edge}`), { method: 'POST', form: { video_id: start.video_id, upload_phase: 'finish', ...finish, access_token: pt } });
        // Meta termina de procesar después de aceptar: se espera para no dar por publicado algo que rechazó
        for (let n = 0; n < 60; n++) {
          let st = null; try { st = (await metaGet(`/${start.video_id}`, pt, { fields: 'status' })).status; } catch { /* se vuelve a preguntar */ }
          const phases = [st?.uploading_phase, st?.processing_phase, st?.publishing_phase].filter(Boolean);
          const bad = phases.find(x => x.status === 'error');
          if (st?.video_status === 'error' || bad) throw new Error('Facebook no pudo procesar el video' + (bad?.error?.message ? `: ${bad.error.message}` : '') + '.');
          if (st?.publishing_phase?.status === 'complete' || st?.video_status === 'ready') return { videoId: start.video_id, postId: end.post_id };
          await sleep(5000);
        }
        return { videoId: start.video_id, postId: end.post_id, slow: true };
      };
      const slowMsg = 'Facebook sigue procesando el video: revisa en unos minutos que ya aparezca.';
      if (isStory(post.format)) {
        if (!media.length) throw new Error('La historia de Facebook necesita una imagen o un video.');
        if (isVid(0)) { const v = await fbVideo('video_stories', {}); return { id: v.postId || v.videoId, permalink: null, warning: v.slow ? slowMsg : null }; }
        const ph = await fbPhoto(page.id, pt, 0, { published: 'false' });
        const r = await request('meta', G(`/${page.id}/photo_stories`), { method: 'POST', form: { photo_id: ph.id, access_token: pt } });
        return { id: r.post_id || ph.id, permalink: null };
      }
      const collabs = isReel(post.format) ? collabsOf(post, 'Facebook') : [];
      if (collabs.length && media.length === 1 && isVid(0)) { // la invitación solo existe para Reels
        const v = await fbVideo('video_reels', { video_state: 'PUBLISHED', description: caption });
        const warn = v.slow ? [slowMsg] : [];
        if (post.localCover) {
          try { const c = await fileOf(post.localCover); const fd = new FormData(); fd.append('source', c.blob, c.name); fd.append('is_preferred', 'true'); fd.append('access_token', pt); await request('meta', G(`/${v.videoId}/thumbnails`), { method: 'POST', body: fd, timeout: 180000, retries: 1 }); }
          catch (e) { warn.push(`No se pudo poner la portada: ${e.message}`); }
        }
        for (const p of await this.findPages(conn, tokens, collabs)) { // el Reel ya salió: un colaborador rechazado no lo tumba
          if (!p.id) { warn.push(`No se invitó a ${p.input}: ${p.error}`); continue; }
          try { await request('meta', G(`/${v.videoId}/collaborators`), { method: 'POST', form: { target_id: p.id, access_token: pt } }); }
          catch (e) { warn.push(`No se pudo invitar a ${p.name || p.input}: ${e.message}`); }
        }
        return { id: v.videoId, permalink: `https://www.facebook.com/reel/${v.videoId}`, warning: warn.join(' ') || null };
      }
      if (media.length === 0) {
        const r = await request('meta', G(`/${page.id}/feed`), { method: 'POST', form: { message: caption, access_token: pt } });
        return { id: r.id, permalink: `https://facebook.com/${r.id}` };
      }
      if (media.length === 1 && isVid(0)) {
        let r;
        if (local[0]) { // video subido directo a Facebook
          const { blob, name } = await fileOf(local[0]); const fd = new FormData();
          fd.append('source', blob, name); fd.append('description', caption); fd.append('access_token', pt);
          if (post.localCover) { const c = await fileOf(post.localCover); fd.append('thumb', c.blob, c.name); }
          r = await request('meta', `https://graph-video.facebook.com/${V()}/${page.id}/videos`, { method: 'POST', body: fd, timeout: 600000, retries: 1 });
        } else r = await request('meta', G(`/${page.id}/videos`), { method: 'POST', form: { file_url: media[0], description: caption, access_token: pt }, timeout: 120000 });
        return { id: r.id, permalink: `https://facebook.com/${r.id}` };
      }
      if (media.length === 1) {
        const r = await fbPhoto(page.id, pt, 0, { caption });
        return { id: r.post_id || r.id, permalink: `https://facebook.com/${r.post_id || r.id}` };
      }
      const ids = [];
      for (let k = 0; k < media.length; k++) { if (isVid(k)) continue; ids.push((await fbPhoto(page.id, pt, k, { published: 'false' })).id); }
      const form = { message: caption, access_token: pt };
      ids.forEach((id, n) => { form[`attached_media[${n}]`] = JSON.stringify({ media_fbid: id }); });
      const r = await request('meta', G(`/${page.id}/feed`), { method: 'POST', form });
      return { id: r.id, permalink: `https://facebook.com/${r.id}` };
    }

    if (post.platform === 'Instagram') {
      const ig = selected(conn, 'ig_account')[0];
      if (!ig) throw new Error('Elige una cuenta de Instagram en Conexiones.');
      if (media.length === 0) throw new Error('Instagram necesita al menos una imagen o video.');
      const tk = tokens.pages[ig.parent] || tokens.user;
      const create = (form) => request('meta', G(`/${ig.id}/media`), { method: 'POST', form: { ...form, access_token: tk } });
      const waitReady = async (id) => {
        let last = null;
        for (let n = 0; n < 60; n++) {
          const s = await metaGet(`/${id}`, tk, { fields: 'status_code,status' }); last = s;
          if (s.status_code === 'FINISHED') return;
          if (s.status_code === 'ERROR' || s.status_code === 'EXPIRED') throw new Error('Instagram no pudo procesar el archivo' + (s.status ? `: ${s.status}` : ` (${s.status_code})`) + '.');
          await sleep(5000);
        }
        throw new Error('Instagram tardó demasiado en procesar el video' + (last?.status ? ` (${last.status})` : '') + '.');
      };
      // Imagen: enlace público que Instagram sí puede leer
      const imageUrl = async (k) => (local[k] && await hostedUrl(ig, local[k])) || media[k];
      // Video: se sube directo a Instagram (subida "resumable"), sin depender del túnel
      const videoContainer = async (k, form) => {
        if (!local[k]) return (await create({ ...form, video_url: media[k] })).id;
        const made = await create({ ...form, upload_type: 'resumable' });
        const { buf } = await fileOf(local[k]);
        const uri = made.uri || `https://rupload.facebook.com/ig-api-upload/${V()}/${made.id}`;
        await request('meta', uri, { method: 'POST', headers: { Authorization: `OAuth ${tk}`, offset: '0', file_size: String(buf.length) }, body: buf, timeout: 600000, retries: 1 });
        return made.id;
      };
      const coverUrl = async () => {
        if (post.localCover) { try { return await hostedUrl(ig, post.localCover); } catch { /* sin portada */ } }
        return post.coverUrl && !/localhost|127\.0\.0\.1/.test(post.coverUrl) ? post.coverUrl : null;
      };
      if (/story/i.test(post.format || '')) {
        const cont = isVid(0) ? await videoContainer(0, { media_type: 'STORIES' }) : (await create({ media_type: 'STORIES', image_url: await imageUrl(0) })).id;
        await waitReady(cont);
        const pub = await request('meta', G(`/${ig.id}/media_publish`), { method: 'POST', form: { creation_id: cont, access_token: tk } });
        return { id: pub.id, permalink: null };
      }
      const col = collabsOf(post, 'Instagram'); const extra = col.length ? { collaborators: JSON.stringify(col) } : {}; // hasta 3 usuarios
      let containerId;
      if (media.length === 1) {
        if (isVid(0)) { const cov = await coverUrl(); containerId = await videoContainer(0, { media_type: 'REELS', caption, ...extra, ...(cov ? { cover_url: cov } : {}) }); }
        else containerId = (await create({ image_url: await imageUrl(0), caption, ...extra })).id;
        await waitReady(containerId);
      } else {
        const children = [];
        for (let k = 0; k < Math.min(media.length, 10); k++) {
          const id = isVid(k) ? await videoContainer(k, { media_type: 'VIDEO', is_carousel_item: 'true' }) : (await create({ image_url: await imageUrl(k), is_carousel_item: 'true' })).id;
          await waitReady(id);
          children.push(id);
        }
        containerId = (await create({ media_type: 'CAROUSEL', children: children.join(','), caption, ...extra })).id;
        await waitReady(containerId);
      }
      const pub = await request('meta', G(`/${ig.id}/media_publish`), { method: 'POST', form: { creation_id: containerId, access_token: tk } });
      let permalink = null;
      try { permalink = (await metaGet(`/${pub.id}`, tk, { fields: 'permalink' })).permalink; } catch { /* opcional */ }
      return { id: pub.id, permalink };
    }
    throw new Error(`Meta no publica en ${post.platform}`);
  },

  async revoke(conn, tokens) {
    try { await request('meta', G('/me/permissions'), { method: 'DELETE', query: { access_token: tokens.user } }); } catch { /* ya revocado */ }
  },
};
