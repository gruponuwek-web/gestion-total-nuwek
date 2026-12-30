// TikTok Ads (TikTok for Business / Marketing API v1.3). Token de larga duración.
import { config } from '../config.js';
import { request } from '../http.js';
import { addTo, selected, num } from './_util.js';
import { ymd } from '../time.js';

const API = 'https://business-api.tiktok.com/open_api/v1.3';

export default {
  id: 'tiktok_ads',
  name: 'TikTok Ads',
  networks: ['tiktok_ads'],
  icon: 'tiktok-logo',
  color: '#fe2c55',
  description: 'Cuentas publicitarias de TikTok: gasto, impresiones, clics y conversiones por campaña.',
  permissions: ['Leer las cuentas publicitarias y reportes de campañas'],
  setup: 'https://business-api.tiktok.com/portal/apps',
  envKeys: ['TIKTOK_ADS_APP_ID', 'TIKTOK_ADS_SECRET'],
  configured: () => !!(config.tiktokAds.appId && config.tiktokAds.secret),
  canPublish: [],
  callbackCodeParam: 'auth_code',

  authorizeUrl({ state, redirectUri }) {
    const u = new URL('https://business-api.tiktok.com/portal/auth');
    u.searchParams.set('app_id', config.tiktokAds.appId);
    u.searchParams.set('state', state);
    u.searchParams.set('redirect_uri', redirectUri);
    return u.toString();
  },

  async exchangeCode({ code }) {
    const r = await request('tiktok_ads', `${API}/oauth2/access_token/`, { method: 'POST', json: { app_id: config.tiktokAds.appId, secret: config.tiktokAds.secret, auth_code: code } });
    return r.data;
  },

  async finalize(data) {
    const token = data.access_token;
    const ids = data.advertiser_ids || [];
    let names = {};
    try {
      const r = await request('tiktok_ads', `${API}/advertiser/info/`, { headers: { 'Access-Token': token }, query: { advertiser_ids: ids } });
      for (const a of r.data?.list || []) names[a.advertiser_id] = `${a.name} (${a.currency})`;
    } catch { /* nombres opcionales */ }
    return {
      account: { id: ids.join(','), name: ids.length === 1 ? (names[ids[0]] || ids[0]) : `${ids.length} cuentas publicitarias` },
      assets: ids.map(id => ({ id, type: 'tt_advertiser', network: 'tiktok_ads', name: names[id] || id, selected: ids.length === 1 })),
      tokens: { access_token: token },
      expiresAt: null,
      scopes: (data.scope || []).map(String),
    };
  },
  refresh: null,

  async health(conn, tokens) {
    await request('tiktok_ads', `${API}/oauth2/advertiser/get/`, { headers: { 'Access-Token': tokens.access_token }, query: { app_id: config.tiktokAds.appId, secret: config.tiktokAds.secret } });
    return { ok: true };
  },

  async sync(conn, tokens, { months }) {
    const monthly = {}; const ads = []; const warnings = [];
    const start = ymd(months[0].start); const end = ymd(months[months.length - 1].last);
    for (const adv of selected(conn, 'tt_advertiser')) {
      try {
        const FULL = ['campaign_name', 'objective_type', 'spend', 'impressions', 'reach', 'frequency', 'clicks', 'ctr', 'cpc', 'cpm', 'conversion', 'video_play_actions', 'video_watched_6s', 'likes', 'comments', 'shares', 'follows'];
        const report = (metrics) => request('tiktok_ads', `${API}/report/integrated/get/`, { headers: { 'Access-Token': tokens.access_token }, query: { advertiser_id: adv.id, report_type: 'BASIC', data_level: 'AUCTION_CAMPAIGN', dimensions: ['campaign_id'], metrics, start_date: start, end_date: end, page_size: 200 } });
        let r;
        try { r = await report(FULL); }
        catch (e) { if (e.needsReauth) throw e; warnings.push(`TikTok Ads: algunas métricas no disponibles (${e.message})`); r = await report(['campaign_name', 'spend', 'impressions', 'reach', 'clicks', 'conversion']); }
        for (const row of r.data?.list || []) {
          const x = row.metrics || {}; const conv = num(x.conversion);
          const m = { spend: num(x.spend), impressions: num(x.impressions), reach: num(x.reach), frequency: num(x.frequency), clicks: num(x.clicks), link_clicks: num(x.clicks), ctr: num(x.ctr), cpc: num(x.cpc), cpm: num(x.cpm),
            conversions: conv, leads: x.objective_type === 'LEAD_GENERATION' ? conv : 0, app_installs: x.objective_type === 'APP_PROMOTION' ? conv : 0, purchases: x.objective_type === 'PRODUCT_SALES' ? conv : 0,
            video_views: num(x.video_play_actions), thruplays: num(x.video_watched_6s), post_engagement: num(x.likes) + num(x.comments) + num(x.shares), follows: num(x.follows) };
          ads.push({ platform: 'TikTok Ads', account: adv.name, campaign: x.campaign_name || row.dimensions?.campaign_id, campaignId: row.dimensions?.campaign_id, objective: x.objective_type || null, metrics: m,
            visits: m.clicks, leads: conv, imp: m.impressions, reach: m.reach, clicks: m.clicks, ctr: m.ctr, spend: m.spend, cpr: conv ? +(m.spend / conv).toFixed(2) : 0 });
        }
        // Serie mensual (máx. 30 días por petición con dimensión de tiempo)
        for (const mo of months) {
          const rr = await request('tiktok_ads', `${API}/report/integrated/get/`, { headers: { 'Access-Token': tokens.access_token }, query: { advertiser_id: adv.id, report_type: 'BASIC', data_level: 'AUCTION_ADVERTISER', dimensions: ['advertiser_id'], metrics: ['spend', 'impressions', 'clicks', 'conversion'], start_date: ymd(mo.start), end_date: ymd(mo.last) } });
          for (const row of rr.data?.list || []) addTo(monthly, 'tiktok_ads', mo.key, { spend: num(row.metrics?.spend), impressions: num(row.metrics?.impressions), clicks: num(row.metrics?.clicks), leads: num(row.metrics?.conversion) });
        }
      } catch (e) { if (e.needsReauth) throw e; warnings.push(`TikTok Ads ${adv.name}: ${e.message}`); }
    }
    return { monthly, ads, demographics: {}, warnings };
  },
};
