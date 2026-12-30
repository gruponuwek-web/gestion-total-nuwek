// Modo demo: simula el consentimiento y los datos de cada plataforma para que todo el
// flujo (estado OAuth, callback, cifrado, refresco, cron, reportes) se pueda probar
// antes de tener las apps aprobadas. Se activa por proveedor cuando faltan sus llaves.
import crypto from 'node:crypto';
import { setOn } from './_util.js';

function rng(seedStr) {
  let s = crypto.createHash('md5').update(seedStr).digest().readUInt32LE(0) || 1;
  return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return ((s >>> 0) % 10000) / 10000; };
}

const NAMES = {
  meta: ['Página Demo', '@marca.demo', 'Cuenta Ads Demo (MXN)'],
  whatsapp: ['WhatsApp Demo · +52 55 0000 0000'],
  tiktok: ['@marca.demo'],
  tiktok_ads: ['TikTok Ads Demo (MXN)'],
  google_ads: ['Google Ads Demo (MXN)'],
  youtube: ['Canal Demo'],
  ga4: ['sitio-demo.com (GA4)'],
  linkedin: ['Empresa Demo S.A.'],
  x: ['@marca_demo'],
};

const BASE = { facebook: 900, instagram: 1500, tiktok: 2500, youtube: 400, linkedin: 300, x: 600 };

export function demoFinalize(provider, code) {
  const n = NAMES[provider.id] || ['Cuenta Demo'];
  const assets = [];
  if (provider.id === 'meta') {
    assets.push({ id: 'demo_page', type: 'fb_page', network: 'facebook', name: n[0], selected: true });
    assets.push({ id: 'demo_ig', type: 'ig_account', network: 'instagram', parent: 'demo_page', name: n[1], selected: true });
    assets.push({ id: 'act_demo', type: 'meta_ad_account', network: 'meta_ads', name: n[2], currency: 'MXN', selected: true });
  } else {
    assets.push({ id: `demo_${provider.id}`, type: `${provider.id}_demo`, network: provider.networks[0], name: n[0], selected: true });
  }
  // Tokens de corta duración en TikTok / X / Google para que se vea el refresco automático
  const shortLived = ['tiktok', 'x', 'google_ads', 'youtube', 'ga4'].includes(provider.id);
  return {
    account: { id: 'demo_' + provider.id, name: `Usuario demo (${provider.name})` },
    assets,
    tokens: { access_token: 'demo_at_' + crypto.randomBytes(6).toString('hex'), refresh_token: shortLived ? 'demo_rt_' + crypto.randomBytes(6).toString('hex') : undefined },
    expiresAt: shortLived ? Date.now() + 3 * 60 * 1000 : null,
    refreshExpiresAt: shortLived ? Date.now() + 365 * 86400000 : null,
    dataAccessExpiresAt: provider.id === 'meta' || provider.id === 'whatsapp' ? Date.now() + 90 * 86400000 : null,
    scopes: ['demo'],
  };
}

export function demoRefresh(tokens) {
  return { tokens: { ...tokens, access_token: 'demo_at_' + crypto.randomBytes(6).toString('hex') }, expiresAt: Date.now() + 3 * 60 * 1000 };
}

export function demoSync(provider, conn, { months }) {
  const monthly = {}; const ads = []; const demographics = {};
  for (const net of provider.networks) {
    const r = rng(conn.clientId + net);
    const base = BASE[net] || 500;
    let followers = Math.round(base * (0.6 + r()));
    months.forEach((m, i) => {
      const growth = 1 + i * (0.08 + r() * 0.07);
      const reach = Math.round(base * 3 * growth * (0.7 + r() * 0.6));
      const views = Math.round(reach * (1.4 + r()));
      const eng = Math.round(reach * (0.03 + r() * 0.05));
      const newF = Math.round(eng * (0.15 + r() * 0.2));
      followers += newF;
      const row = { reach, views, eng, newFollowers: newF, followers, engagedAccounts: Math.round(eng * 0.7), visits: Math.round(reach * 0.03), replies: Math.round(eng * 0.04), comments: Math.round(eng * 0.12), shares: Math.round(eng * 0.08), saves: Math.round(eng * 0.1), likes: Math.round(eng * 0.6), linkClicks: Math.round(reach * 0.004), rep3s: Math.round(views * (0.25 + r() * 0.15)), posts: 8 + Math.round(r() * 8) };
      if (net === 'youtube') row.watchMinutes = Math.round(views * 1.7);
      if (net === 'whatsapp') { Object.keys(row).forEach(k => delete row[k]); row.sent = Math.round(300 * growth * (0.8 + r() * 0.4)); row.delivered = Math.round(row.sent * 0.97); }
      if (net === 'ga4') { Object.keys(row).forEach(k => delete row[k]); row.sessions = Math.round(1800 * growth * (0.8 + r() * 0.4)); row.users = Math.round(row.sessions * 0.72); row.newUsers = Math.round(row.users * 0.6); row.keyEvents = Math.round(row.sessions * 0.025); row.socialOrganic = Math.round(row.sessions * 0.18); row.socialPaid = Math.round(row.sessions * 0.22); row.searchOrganic = Math.round(row.sessions * 0.35); row.searchPaid = Math.round(row.sessions * 0.12); row.socialPaidConv = Math.round(row.keyEvents * 0.3); }
      if (['meta_ads', 'google_ads', 'tiktok_ads'].includes(net)) { Object.keys(row).forEach(k => delete row[k]); row.spend = Math.round(2500 * growth * (0.7 + r() * 0.6)); row.impressions = Math.round(row.spend * 45); row.clicks = Math.round(row.impressions * 0.012); row.leads = Math.round(row.clicks * 0.06); }
      setOn(monthly, net, m.key, row);
    });
    if (['meta_ads', 'google_ads', 'tiktok_ads'].includes(net)) {
      const label = { meta_ads: 'Meta Ads', google_ads: 'Google Ads', tiktok_ads: 'TikTok Ads' }[net];
      const sets = {
        meta_ads: [['Tráfico al sitio web', 'OUTCOME_TRAFFIC'], ['Formulario de clientes potenciales', 'OUTCOME_LEADS'], ['Reels de reconocimiento', 'OUTCOME_AWARENESS'], ['Mensajes a WhatsApp', 'OUTCOME_ENGAGEMENT'], ['Ventas catálogo', 'OUTCOME_SALES']],
        google_ads: [['Búsqueda - marca', 'SEARCH'], ['Performance Max', 'PERFORMANCE_MAX'], ['YouTube in-stream', 'VIDEO']],
        tiktok_ads: [['Vistas de video', 'VIDEO_VIEWS'], ['Tráfico a la web', 'TRAFFIC']],
      }[net];
      sets.forEach(([c, objective], i) => {
        const spend = Math.round(1500 + r() * 6000); const imp = Math.round(spend * (35 + r() * 30)); const reach = Math.round(imp * (0.55 + r() * 0.2));
        const clicks = Math.round(imp * (0.008 + r() * 0.015)); const link = Math.round(clicks * 0.8);
        const m = { spend, impressions: imp, reach, frequency: +(imp / reach).toFixed(2), clicks, link_clicks: link, landing_page_views: Math.round(link * 0.7),
          ctr: +((clicks / imp) * 100).toFixed(2), cpc: +(spend / clicks).toFixed(2), cpm: +((spend / imp) * 1000).toFixed(2),
          video_views: Math.round(imp * (0.2 + r() * 0.2)), thruplays: Math.round(imp * (0.05 + r() * 0.05)), post_engagement: Math.round(imp * (0.02 + r() * 0.03)), follows: Math.round(r() * 60),
          messaging: objective === 'OUTCOME_ENGAGEMENT' ? Math.round(clicks * 0.15) : 0, leads: objective === 'OUTCOME_LEADS' ? Math.round(clicks * 0.09) : 0,
          purchases: ['OUTCOME_SALES', 'PERFORMANCE_MAX'].includes(objective) ? Math.round(clicks * 0.04) : 0, app_installs: 0 };
        m.purchase_value = m.purchases * Math.round(450 + r() * 400); m.conversions = m.purchases || m.leads || (objective === 'SEARCH' ? Math.round(clicks * 0.07) : 0); m.conversion_value = m.purchase_value;
        if (m.purchase_value) m.roas = +(m.purchase_value / spend).toFixed(2);
        ads.push({ platform: label, account: 'Demo', currency: 'MXN', campaign: `${c} (demo)`, campaignId: `${net}_${i}`, objective, metrics: m,
          visits: link, leads: m.leads, imp, reach, clicks, ctr: m.ctr, spend, cpr: m.leads ? +(spend / m.leads).toFixed(2) : 0 });
      });
    }
    if (net === 'instagram') {
      const ages = ['13-17', '18-24', '25-34', '35-44', '45-54', '55-64', '65+'];
      demographics.instagram = { ages, male: ages.map((_, i) => Math.round([2, 18, 30, 16, 8, 4, 2][i] * (0.7 + r() * 0.6) * 10)), female: ages.map((_, i) => Math.round([3, 22, 34, 18, 9, 4, 2][i] * (0.7 + r() * 0.6) * 10)), other: 12, updatedAt: Date.now() };
    }
  }
  return { monthly, ads, demographics, warnings: [] };
}

// ------------------------------------------------------------------ rango (presentaciones)
const DAILY_BASE = { facebook: 120, instagram: 260, tiktok: 600, youtube: 90, linkedin: 60, x: 110 };
const POST_TITLES = ['Hacks para tus videos', 'Detrás de cámaras', 'Caso de éxito', '3 errores comunes', 'Tutorial rápido', 'Promo del mes', 'Preguntas frecuentes', 'Antes y después', 'Tip de la semana', 'Testimonio de cliente'];
export function demoRange(provider, conn, { since, until, light }) {
  const out = { totals: {}, series: {}, posts: [], ads: [], adsSeries: {}, warnings: [], approx: [] };
  const add = (o, k, v) => { const r = (o[k] ??= {}); for (const [a, b] of Object.entries(v)) r[a] = (r[a] || 0) + b; };
  const days = []; for (let t = since.getTime(); t < until.getTime(); t += 86400000) days.push(new Date(t).toISOString().slice(0, 10));
  for (const net of provider.networks) {
    if (['meta_ads', 'google_ads', 'tiktok_ads'].includes(net)) {
      for (const d of days) {
        const r = rng(conn.clientId + net + d);
        const spend = Math.round(120 + r() * 260); const impressions = Math.round(spend * (40 + r() * 25)); const clicks = Math.round(impressions * (0.009 + r() * 0.012));
        const m = { spend, impressions, clicks, link_clicks: Math.round(clicks * 0.8), conversions: Math.round(clicks * (0.03 + r() * 0.05)), leads: Math.round(clicks * 0.03) };
        add(out.adsSeries, d, m); add(out.totals, net, m);
      }
      if (!light) {
        const label = { meta_ads: 'Meta Ads', google_ads: 'Google Ads', tiktok_ads: 'TikTok Ads' }[net];
        const names = { meta_ads: ['UGC - Hook "Para pautar"', 'Video testimonial', 'Carrusel beneficios', 'Estático oferta', 'Reel detrás de cámaras', 'Video "3 errores"'], google_ads: ['Búsqueda - marca', 'Performance Max', 'YouTube in-stream'], tiktok_ads: ['TikTok - Hook "Tres"', 'TikTok - Tutorial', 'TikTok - Oferta'] }[net];
        const objectives = { meta_ads: ['OUTCOME_LEADS', 'OUTCOME_ENGAGEMENT', 'OUTCOME_TRAFFIC', 'OUTCOME_SALES', 'OUTCOME_AWARENESS', 'OUTCOME_LEADS'], google_ads: ['SEARCH', 'PERFORMANCE_MAX', 'VIDEO'], tiktok_ads: ['VIDEO_VIEWS', 'TRAFFIC', 'WEB_CONVERSIONS'] }[net];
        const n = days.length;
        names.forEach((name, i) => {
          const r = rng(conn.clientId + name + n);
          const spend = Math.round((400 + r() * 2600) * n / 30); const impressions = Math.round(spend * (35 + r() * 40)); const clicks = Math.round(impressions * (0.006 + r() * 0.02));
          const video = !/Estático|Carrusel|Búsqueda|Performance/.test(name);
          const m = { spend, impressions, reach: Math.round(impressions * (0.55 + r() * 0.25)), clicks, link_clicks: Math.round(clicks * 0.85), landing_page_views: Math.round(clicks * 0.6),
            video_views: video ? Math.round(impressions * (0.18 + r() * 0.25)) : 0, thruplays: video ? Math.round(impressions * (0.04 + r() * 0.06)) : 0, post_engagement: Math.round(impressions * (0.01 + r() * 0.03)),
            leads: /LEADS/.test(objectives[i]) ? Math.round(clicks * (0.05 + r() * 0.08)) : 0, purchases: /SALES|PERFORMANCE/.test(objectives[i]) ? Math.round(clicks * 0.04) : 0, conversions: Math.round(clicks * (0.03 + r() * 0.06)), messaging: /ENGAGEMENT/.test(objectives[i]) ? Math.round(clicks * 0.2) : 0 };
          m.purchase_value = m.purchases * 650; m.ctr = +((clicks / impressions) * 100).toFixed(2); m.cpc = +(spend / clicks).toFixed(2); m.cpm = +((spend / impressions) * 1000).toFixed(2); m.frequency = +(impressions / m.reach).toFixed(2);
          out.ads.push({ platform: label, level: net === 'google_ads' ? 'campaign' : 'ad', id: `${net}_${i}`, name: `${name} (demo)`, campaign: `Campaña ${['A', 'B', 'C'][i % 3]} (demo)`, objective: objectives[i], status: r() > 0.3 ? 'ACTIVE' : 'PAUSED', thumb: null, isVideo: video, metrics: m });
        });
      }
      continue;
    }
    if (['whatsapp', 'ga4'].includes(net)) continue;
    const base = DAILY_BASE[net] || 80;
    let followers = Math.round(base * 9 * (0.8 + rng(conn.clientId + net)()));
    for (const d of days) {
      const r = rng(conn.clientId + net + d);
      const reach = Math.round(base * (0.6 + r() * 0.9) * (new Date(d).getUTCDay() % 6 === 0 ? 0.7 : 1.1));
      const m = { reach, views: Math.round(reach * (1.3 + r())), eng: Math.round(reach * (0.03 + r() * 0.05)), newFollowers: Math.round(r() * base * 0.04) };
      add(out.series, net, {}); add(out.series[net], d, m); add(out.totals, net, m); followers += m.newFollowers;
    }
    add(out.totals, net, { followers });
    if (!light && ['facebook', 'instagram', 'tiktok'].includes(net)) {
      days.forEach((d, i) => {
        const r = rng(conn.clientId + net + 'post' + d);
        if (r() > 0.45) return;
        const type = net === 'tiktok' ? 'video' : ['video', 'carousel', 'image', 'video', 'carousel'][Math.floor(r() * 5)];
        const reach = Math.round(base * (2 + r() * 8) * (type === 'video' ? 1.6 : type === 'carousel' ? 1.2 : 0.9));
        const m = { reach, views: Math.round(reach * (1.4 + r())), likes: Math.round(reach * (0.03 + r() * 0.05)), comments: Math.round(reach * r() * 0.006), shares: Math.round(reach * r() * 0.008), saves: Math.round(reach * r() * (type === 'carousel' ? 0.02 : 0.006)) };
        m.eng = m.likes + m.comments + m.shares + m.saves;
        const hour = [9, 12, 14, 18, 19, 20, 21][Math.floor(r() * 7)];
        out.posts.push({ network: net, id: `${net}_${d}`, date: `${d}T${String(hour).padStart(2, '0')}:00:00-06:00`, type, thumb: null, permalink: null, caption: `${POST_TITLES[i % POST_TITLES.length]} (demo)`, metrics: m });
      });
    }
  }
  return out;
}

// ------------------------------------------------------------------ explorador (todas las métricas)
import * as CAT from '../metaCatalog.js';
const NET_TITLE = { facebook: 'Facebook', instagram: 'Instagram', tiktok: 'TikTok', youtube: 'YouTube', linkedin: 'LinkedIn', x: 'X', google_ads: 'Google Ads', tiktok_ads: 'TikTok Ads' };
const UNAVAILABLE_DEMO = new Set(['page_video_complete_views_30s_unique', 'website_clicks', 'profile_views']);
export function demoExplore(provider, conn, { since, until, light }) {
  const out = { sections: [], posts: [], campaigns: [], ads: [] };
  const days = Math.max(1, Math.round((until - since) / 86400000));
  const base = demoRange(provider, conn, { since, until, light: false });
  const row = (net, [key, label, desc = '', unit = 'n', kind], value, extra = {}) => ({ id: `${net}.${key}`, key, label, desc, unit, snapshot: kind === 'snapshot', value: UNAVAILABLE_DEMO.has(key) ? null : value, status: UNAVAILABLE_DEMO.has(key) ? 'unavailable' : 'ok', error: UNAVAILABLE_DEMO.has(key) ? 'Meta retiró esta métrica (simulado)' : null, ...extra });
  if (provider.id === 'meta') {
    const fb = base.totals.facebook || {}; const r = rng(conn.clientId + 'xfb');
    const fbVal = (k, unit) => unit === 'ms' ? Math.round(fb.views * 4200 * (0.5 + r())) : Math.round((fb.views || 1000) * ({ page_media_view: 1, page_total_media_view_unique: 0.62, page_post_engagements: 0.05, page_total_actions: 0.008, page_views_total: 0.03, page_follows: 0, page_daily_follows: 0.004, page_daily_follows_unique: 0.0035, page_daily_unfollows_unique: 0.001 }[k] ?? (k.includes('video') ? 0.12 * r() + 0.02 : 0.01 * r())));
    out.sections.push({ id: 'facebook:demo_page', network: 'facebook', title: 'Facebook · Página Demo', metrics: [
      ...CAT.FB_PAGE_FIELDS.map(f => row('facebook', f, f[0] === 'overall_star_rating' ? 4.7 : f[0] === 'rating_count' ? 38 : f[0] === 'talking_about_count' ? Math.round(fb.eng / 4 || 40) : fb.followers || 1000)),
      ...CAT.FB_PAGE_METRICS.map(m => row('facebook', m, m[0] === 'page_follows' ? fb.followers : fbVal(m[0], m[3]), { series: m[3] === 'ms' || m[4] ? null : demoSeries(conn.clientId + m[0], since, days, fbVal(m[0], m[3])) })),
    ] });
    const ig = base.totals.instagram || {}; const r2 = rng(conn.clientId + 'xig');
    const igv = { reach: ig.reach, views: ig.views, accounts_engaged: Math.round(ig.reach * 0.07), total_interactions: ig.eng, likes: Math.round(ig.eng * 0.7), comments: Math.round(ig.eng * 0.06), shares: Math.round(ig.eng * 0.1), saves: Math.round(ig.eng * 0.12), replies: Math.round(ig.eng * 0.02), reposts: Math.round(ig.eng * 0.01), profile_links_taps: Math.round(ig.reach * 0.004 * (1 + r2())) };
    out.sections.push({ id: 'instagram:demo_ig', network: 'instagram', title: 'Instagram · @marca.demo', metrics: [
      ...CAT.IG_ACCOUNT_FIELDS.map(f => row('instagram', f, f[0] === 'followers_count' ? ig.followers : f[0] === 'follows_count' ? 312 : 486)),
      ...CAT.IG_ACCOUNT_METRICS.map(m => row('instagram', m, igv[m[0]] ?? 0)),
      row('instagram', CAT.IG_ACCOUNT_SPECIAL[0], ig.newFollowers), row('instagram', CAT.IG_ACCOUNT_SPECIAL[1], Math.round((ig.newFollowers || 0) * 0.3)), row('instagram', CAT.IG_ACCOUNT_SPECIAL[2], days <= 30 ? Math.round((ig.newFollowers || 0) * 0.7) : null, days <= 30 ? {} : { status: 'unavailable', error: 'Instagram solo entrega este dato para los últimos 30 días' }),
    ] });
    for (const p of light ? [] : base.posts) {
      const rr = rng(p.id + 'x'); const m = p.metrics;
      Object.assign(m, { clicks: Math.round(m.reach * 0.02 * rr()), follows: Math.round(m.reach * 0.002 * rr()), profile_visits: Math.round(m.reach * 0.01 * rr()), engRate: m.reach ? +((m.eng / m.reach) * 100).toFixed(2) : 0 });
      if (p.type === 'video') { m.ig_reels_avg_watch_time = Math.round(4000 + rr() * 9000); m.reposts = Math.round(rr() * 6); }
      out.posts.push({ ...p, permalink: null, account: p.network === 'facebook' ? 'Página Demo' : '@marca.demo' });
    }
    const flatAd = (a) => {
      const m = a.metrics;
      return CAT.flattenAds({ spend: m.spend, impressions: m.impressions, reach: m.reach, frequency: m.frequency, clicks: m.clicks, unique_clicks: Math.round(m.clicks * 0.88), ctr: m.ctr, cpc: m.cpc, cpm: m.cpm, inline_link_clicks: m.link_clicks, inline_link_click_ctr: +((m.link_clicks / m.impressions) * 100).toFixed(2), cost_per_inline_link_click: m.link_clicks ? +(m.spend / m.link_clicks).toFixed(2) : 0, inline_post_engagement: m.post_engagement,
        outbound_clicks: [{ action_type: 'outbound_click', value: Math.round(m.link_clicks * 0.9) }],
        actions: [['link_click', m.link_clicks], ['landing_page_view', m.landing_page_views], ['post_engagement', m.post_engagement], ['video_view', m.video_views], ['lead', m.leads], ['purchase', m.purchases], ['onsite_conversion.messaging_conversation_started_7d', m.messaging], ['add_to_cart', Math.round(m.purchases * 3.2)], ['initiate_checkout', Math.round(m.purchases * 1.8)]].filter(([, v]) => v).map(([t, v]) => ({ action_type: t, value: v })),
        action_values: m.purchase_value ? [{ action_type: 'purchase', value: m.purchase_value }] : [],
        cost_per_action_type: [['link_click', m.link_clicks], ['lead', m.leads], ['purchase', m.purchases]].filter(([, v]) => v).map(([t, v]) => ({ action_type: t, value: +(m.spend / v).toFixed(2) })),
        purchase_roas: m.purchase_value ? [{ action_type: 'omni_purchase', value: +(m.purchase_value / m.spend).toFixed(2) }] : [],
        video_play_actions: m.video_views ? [{ action_type: 'video_view', value: m.video_views }] : [], video_thruplay_watched_actions: m.thruplays ? [{ action_type: 'video_view', value: m.thruplays }] : [],
        video_p25_watched_actions: m.video_views ? [{ action_type: 'video_view', value: Math.round(m.video_views * 0.55) }] : [], video_p50_watched_actions: m.video_views ? [{ action_type: 'video_view', value: Math.round(m.video_views * 0.32) }] : [],
        video_p75_watched_actions: m.video_views ? [{ action_type: 'video_view', value: Math.round(m.video_views * 0.2) }] : [], video_p100_watched_actions: m.video_views ? [{ action_type: 'video_view', value: Math.round(m.video_views * 0.11) }] : [],
        ...(a.level === 'ad' ? { quality_ranking: ['ABOVE_AVERAGE', 'AVERAGE', 'BELOW_AVERAGE_35'][Math.floor(rng(a.id)() * 3)], engagement_rate_ranking: 'AVERAGE', conversion_rate_ranking: 'ABOVE_AVERAGE' } : {}) });
    };
    const ads = base.ads.filter(a => a.platform === 'Meta Ads');
    if (ads.length || light) {
      const tot = {}; for (const a of ads) for (const [k, v] of Object.entries(flatAd(a))) if (typeof v === 'number') tot[k] = (tot[k] || 0) + v;
      if (!ads.length) Object.assign(tot, { spend: Math.round(180 * days), impressions: Math.round(9000 * days), clicks: Math.round(120 * days) });
      for (const k of ['ctr', 'cpc', 'cpm', 'frequency', 'inline_link_click_ctr', 'cost_per_inline_link_click']) delete tot[k];
      if (tot.impressions) { tot.ctr = +((tot.clicks / tot.impressions) * 100).toFixed(2); tot.cpm = +((tot.spend / tot.impressions) * 1000).toFixed(2); }
      if (tot.clicks) tot.cpc = +(tot.spend / tot.clicks).toFixed(2);
      if (tot.reach) tot.frequency = +(tot.impressions / tot.reach).toFixed(2);
      out.sections.push({ id: 'meta_ads:act_demo', network: 'meta_ads', title: 'Meta Ads · Cuenta Ads Demo (MXN)', currency: 'MXN', metrics: Object.entries(tot).map(([k, v]) => { const [label, unit] = CAT.adsLabel(k); return { id: `meta_ads.${k}`, key: k, label, desc: '', unit, value: v, status: 'ok' }; }).sort((a, b) => a.label.localeCompare(b.label, 'es')) });
    }
    if (!light) {
      const byCamp = {};
      for (const a of ads) { const c = (byCamp[a.campaign] ??= { platform: 'Meta Ads', account: 'Cuenta Ads Demo (MXN)', currency: 'MXN', id: 'camp_' + a.campaign, name: a.campaign, objective: a.objective, metrics: {} }); for (const [k, v] of Object.entries(flatAd(a))) if (typeof v === 'number') c.metrics[k] = (c.metrics[k] || 0) + v; }
      out.campaigns.push(...Object.values(byCamp));
      out.ads.push(...ads.map(a => ({ ...a, account: 'Cuenta Ads Demo (MXN)', adset: 'Conjunto 1 (demo)', permalink: null, preview: null, metrics: flatAd(a) })));
    }
    return out;
  }
  for (const [net, row2] of Object.entries(base.totals)) out.sections.push({ id: `${net}:${conn.id}`, network: net, title: `${NET_TITLE[net] || provider.name} · ${conn.account?.name || 'Demo'}`, metrics: Object.entries(row2).map(([k, v]) => ({ id: `${net}.${k}`, key: k, label: k, desc: '', unit: k === 'spend' ? 'money' : 'n', value: v, status: 'ok' })) });
  if (!light) { out.posts.push(...base.posts.map(p => ({ ...p, account: conn.account?.name || '' }))); out.ads.push(...base.ads); }
  return out;
}
function demoSeries(seed, since, days, total) {
  const r = rng(seed); const w = Array.from({ length: days }, () => 0.5 + r()); const sum = w.reduce((a, b) => a + b, 0);
  return Object.fromEntries(w.map((x, i) => [new Date(since.getTime() + i * 86400000).toISOString().slice(0, 10), Math.round((x / sum) * total)]));
}
