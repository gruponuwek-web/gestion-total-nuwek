// Datos por rango de fechas (para presentaciones): totales, series diarias, publicaciones
// con miniatura y anuncios con su creativo. Un archivo por fuente sería más largo; aquí
// se reúnen las consultas "por rango" de cada red con conexión.
import { request } from './http.js';
import { metaGet, metaPaged, metaAdMetrics } from './providers/meta.js';
import { selected, num } from './providers/_util.js';
import { chunks, unix, ymd } from './time.js';
import { config } from './config.js';
import { fbPosts, igPosts } from './explorer.js';

export const blank = () => ({ totals: {}, series: {}, posts: [], ads: [], adsSeries: {}, warnings: [], approx: [] });
const dayOf = (d) => new Date(d).toISOString().slice(0, 10);
export function add(obj, net, values) {
  const row = (obj[net] ??= {});
  for (const [k, v] of Object.entries(values)) if (v !== undefined && v !== null && !Number.isNaN(Number(v))) row[k] = (row[k] || 0) + Number(v);
}
const addSeries = (out, net, day, values) => add((out.series[net] ??= {}), day, values);
const inRange = (d, since, until) => { const t = new Date(d).getTime(); return t >= since.getTime() && t < until.getTime(); };

// ------------------------------------------------------------------ Meta
const FB_METRICS = { page_total_media_view_unique: 'reach', page_media_view: 'views', page_post_engagements: 'eng', page_daily_follows_unique: 'newFollowers' };
const IG_METRICS = ['views', 'reach', 'total_interactions', 'likes', 'comments', 'shares', 'saves', 'follows_and_unfollows'];
const IG_FIELD = { views: 'views', reach: 'reach', total_interactions: 'eng', likes: 'likes', comments: 'comments', shares: 'shares', saves: 'saves', follows_and_unfollows: 'newFollowers' };

async function metaRange(conn, tokens, { since, until, light }) {
  const out = blank();
  for (const page of selected(conn, 'fb_page')) {
    const pt = tokens.pages?.[page.id] || tokens.user;
    try { const info = await metaGet(`/${page.id}`, pt, { fields: 'followers_count,fan_count' }); add(out.totals, 'facebook', { followers: info.followers_count ?? info.fan_count ?? 0 }); } catch (e) { out.warnings.push(`FB seguidores: ${e.message}`); }
    const takeFb = (data, asked) => { for (const s of data || []) for (const v of s.values || []) {
      const val = typeof v.value === 'object' ? Object.values(v.value || {}).reduce((a, b) => a + num(b), 0) : num(v.value);
      const field = FB_METRICS[s.name || asked]; const day = dayOf(new Date(v.end_time).getTime() - 1000);
      addSeries(out, 'facebook', day, { [field]: val }); add(out.totals, 'facebook', { [field]: val });
    } };
    for (const c of chunks(since, until, 90)) {
      const q = { period: 'day', since: unix(c.start), until: unix(c.end) };
      try { takeFb((await metaGet(`/${page.id}/insights`, pt, { metric: Object.keys(FB_METRICS).join(','), ...q })).data); }
      catch (e) {
        if (e.code === 190) throw e;
        for (const metric of Object.keys(FB_METRICS)) { try { takeFb((await metaGet(`/${page.id}/insights`, pt, { metric, ...q })).data, metric); } catch (e2) { if (e2.code === 190) throw e2; out.warnings.push(`FB ${metric}: ${e2.message}`); } }
      }
    }
    if (!light) { try { out.posts.push(...await fbPosts(page, pt, since, until)); } catch (e) { if (e.code === 190) throw e; out.warnings.push(`FB publicaciones: ${e.message}`); } }
  }
  for (const ig of selected(conn, 'ig_account')) {
    const tk = tokens.pages?.[ig.parent] || tokens.user;
    try { const info = await metaGet(`/${ig.id}`, tk, { fields: 'followers_count' }); add(out.totals, 'instagram', { followers: num(info.followers_count) }); } catch (e) { out.warnings.push(`IG seguidores: ${e.message}`); }
    for (const c of chunks(since, until, 30)) {
      try {
        const r = await metaGet(`/${ig.id}/insights`, tk, { metric: IG_METRICS.join(','), period: 'day', metric_type: 'total_value', since: unix(c.start), until: unix(c.end) });
        for (const row of r.data || []) {
          let v = row.total_value?.value;
          if (row.name === 'follows_and_unfollows') { const fol = (row.total_value?.breakdowns?.[0]?.results || []).find(x => (x.dimension_values || []).includes('FOLLOWER')); v = fol ? fol.value : num(v); }
          add(out.totals, 'instagram', { [IG_FIELD[row.name]]: num(v) });
        }
      } catch (e) { if (e.needsReauth) throw e; out.warnings.push(`IG totales: ${e.message}`); }
      try {
        const r = await metaGet(`/${ig.id}/insights`, tk, { metric: 'reach', period: 'day', since: unix(c.start), until: unix(c.end) });
        for (const v of r.data?.[0]?.values || []) addSeries(out, 'instagram', dayOf(new Date(v.end_time).getTime() - 1000), { reach: num(v.value) });
      } catch (e) { out.warnings.push(`IG serie diaria: ${e.message}`); }
    }
    if (!light) { try { out.posts.push(...await igPosts(ig, tk, since, until)); } catch (e) { if (e.code === 190) throw e; out.warnings.push(`IG publicaciones: ${e.message}`); } }
  }
  const tr = { since: ymd(since), until: ymd(new Date(until.getTime() - 86400000)) };
  for (const acc of selected(conn, 'meta_ad_account')) {
    try {
      const [tot] = await metaPaged(`/${acc.id}/insights`, tokens.user, { fields: 'spend,impressions,reach,frequency,clicks,inline_link_clicks,actions,action_values,video_thruplay_watched_actions', time_range: tr }, 1);
      if (tot) add(out.totals, 'meta_ads', metaAdMetrics(tot));
      const daily = await metaPaged(`/${acc.id}/insights`, tokens.user, { fields: 'spend,impressions,clicks,inline_link_clicks,actions,action_values', time_increment: 1, time_range: tr, limit: 100 }, 5);
      for (const d of daily) { const m = metaAdMetrics(d); add((out.adsSeries), d.date_start, { spend: m.spend, impressions: m.impressions, clicks: m.clicks, link_clicks: m.link_clicks, leads: m.leads, purchases: m.purchases, conversions: m.conversions }); }
      if (!light) {
        let rows;
        try { rows = await metaPaged(`/${acc.id}/insights`, tokens.user, { level: 'ad', fields: 'ad_id,ad_name,campaign_id,campaign_name,objective,spend,impressions,reach,frequency,clicks,inline_link_clicks,ctr,cpc,cpm,actions,action_values,video_thruplay_watched_actions', time_range: tr, limit: 200 }, 5); }
        catch (e) { if (e.needsReauth) throw e; rows = await metaPaged(`/${acc.id}/insights`, tokens.user, { level: 'ad', fields: 'ad_id,ad_name,campaign_name,objective,spend,impressions,clicks,inline_link_clicks,actions', time_range: tr, limit: 200 }, 5); }
        let meta = {};
        try { for (const a of await metaPaged(`/${acc.id}/ads`, tokens.user, { fields: 'id,effective_status,creative{thumbnail_url,image_url,object_type}', limit: 200 }, 5)) meta[a.id] = a; } catch (e) { out.warnings.push(`Meta Ads creativos: ${e.message}`); }
        for (const r of rows) {
          const m = metaAdMetrics(r); const info = meta[r.ad_id] || {};
          out.ads.push({ platform: 'Meta Ads', level: 'ad', id: r.ad_id, name: r.ad_name, campaign: r.campaign_name, campaignId: r.campaign_id, objective: r.objective, status: info.effective_status || null,
            thumb: info.creative?.thumbnail_url || info.creative?.image_url || null, isVideo: m.video_views > 0 || /VIDEO/.test(info.creative?.object_type || ''), currency: acc.currency, metrics: m });
        }
      }
    } catch (e) { if (e.needsReauth) throw e; out.warnings.push(`Meta Ads ${acc.name}: ${e.message}`); }
  }
  return out;
}

// ------------------------------------------------------------------ TikTok
async function tiktokRange(conn, tokens, { since, until, light }) {
  const out = blank(); const API = 'https://open.tiktokapis.com/v2'; const H = { Authorization: `Bearer ${tokens.access_token}` };
  const info = await request('tiktok', `${API}/user/info/`, { headers: H, query: { fields: 'follower_count' } });
  add(out.totals, 'tiktok', { followers: num(info.data?.user?.follower_count) });
  let cursor; let more = true;
  for (let page = 0; page < 15 && more; page++) {
    const r = await request('tiktok', `${API}/video/list/`, { method: 'POST', headers: H, query: { fields: 'id,create_time,cover_image_url,share_url,video_description,title,view_count,like_count,comment_count,share_count,duration' }, json: { max_count: 20, ...(cursor ? { cursor } : {}) } });
    for (const v of r.data?.videos || []) {
      const t = v.create_time * 1000;
      if (t < since.getTime()) { more = false; break; }
      if (t >= until.getTime()) continue;
      const m = { views: num(v.view_count), likes: num(v.like_count), comments: num(v.comment_count), shares: num(v.share_count) }; m.eng = m.likes + m.comments + m.shares;
      add(out.totals, 'tiktok', { ...m, posts: 1 }); addSeries(out, 'tiktok', dayOf(t), m);
      if (!light) out.posts.push({ network: 'tiktok', id: v.id, date: new Date(t).toISOString(), type: 'video', thumb: v.cover_image_url || null, permalink: v.share_url, caption: (v.video_description || v.title || '').slice(0, 300), metrics: m });
    }
    more = more && !!r.data?.has_more; cursor = r.data?.cursor;
  }
  return out;
}

// ------------------------------------------------------------------ TikTok Ads
async function tiktokAdsRange(conn, tokens, { since, until, light }) {
  const out = blank(); const API = 'https://business-api.tiktok.com/open_api/v1.3'; const H = { 'Access-Token': tokens.access_token };
  for (const adv of selected(conn, 'tt_advertiser')) {
    try {
      for (const c of chunks(since, until, 30)) {
        const r = await request('tiktok_ads', `${API}/report/integrated/get/`, { headers: H, query: { advertiser_id: adv.id, report_type: 'BASIC', data_level: 'AUCTION_ADVERTISER', dimensions: ['stat_time_day'], metrics: ['spend', 'impressions', 'clicks', 'conversion'], start_date: ymd(c.start), end_date: ymd(new Date(c.end.getTime() - 86400000)), page_size: 100 } });
        for (const row of r.data?.list || []) {
          const m = { spend: num(row.metrics?.spend), impressions: num(row.metrics?.impressions), clicks: num(row.metrics?.clicks), conversions: num(row.metrics?.conversion) };
          add(out.adsSeries, String(row.dimensions?.stat_time_day || '').slice(0, 10), m); add(out.totals, 'tiktok_ads', m);
        }
      }
      if (!light) {
        const r = await request('tiktok_ads', `${API}/report/integrated/get/`, { headers: H, query: { advertiser_id: adv.id, report_type: 'BASIC', data_level: 'AUCTION_AD', dimensions: ['ad_id'], metrics: ['ad_name', 'campaign_name', 'spend', 'impressions', 'reach', 'clicks', 'ctr', 'conversion', 'video_play_actions', 'video_watched_2s', 'video_watched_6s'], start_date: ymd(since), end_date: ymd(new Date(until.getTime() - 86400000)), page_size: 200 } });
        for (const row of r.data?.list || []) {
          const x = row.metrics || {};
          const m = { spend: num(x.spend), impressions: num(x.impressions), reach: num(x.reach), clicks: num(x.clicks), link_clicks: num(x.clicks), ctr: num(x.ctr), conversions: num(x.conversion), video_views: num(x.video_watched_2s) || num(x.video_play_actions), thruplays: num(x.video_watched_6s) };
          out.ads.push({ platform: 'TikTok Ads', level: 'ad', id: row.dimensions?.ad_id, name: x.ad_name, campaign: x.campaign_name, objective: null, status: null, thumb: null, isVideo: true, metrics: m });
        }
      }
    } catch (e) { if (e.needsReauth) throw e; out.warnings.push(`TikTok Ads ${adv.name}: ${e.message}`); }
  }
  return out;
}

// ------------------------------------------------------------------ Google Ads
async function googleAdsRange(conn, tokens, { since, until, light }) {
  const out = blank();
  const url = (p) => `https://googleads.googleapis.com/${config.google.adsApiVersion}${p}`;
  const from = ymd(since), to = ymd(new Date(until.getTime() - 86400000));
  for (const acc of selected(conn, 'gads_customer')) {
    const headers = { Authorization: `Bearer ${tokens.access_token}`, 'developer-token': config.google.adsDeveloperToken, ...(acc.loginCustomerId ? { 'login-customer-id': String(acc.loginCustomerId) } : {}) };
    const q = async (query) => { const r = await request('google_ads', url(`/customers/${acc.id}/googleAds:searchStream`), { method: 'POST', headers, json: { query } }); return (Array.isArray(r) ? r : [r]).flatMap(b => b.results || []); };
    try {
      for (const r of await q(`SELECT segments.date, metrics.cost_micros, metrics.impressions, metrics.clicks, metrics.conversions FROM customer WHERE segments.date BETWEEN '${from}' AND '${to}'`)) {
        const m = { spend: num(r.metrics.costMicros) / 1e6, impressions: num(r.metrics.impressions), clicks: num(r.metrics.clicks), conversions: num(r.metrics.conversions) };
        add(out.adsSeries, r.segments.date, m); add(out.totals, 'google_ads', m);
      }
      if (!light) for (const r of await q(`SELECT campaign.id, campaign.name, campaign.advertising_channel_type, campaign.status, metrics.cost_micros, metrics.impressions, metrics.clicks, metrics.conversions, metrics.conversions_value FROM campaign WHERE segments.date BETWEEN '${from}' AND '${to}' AND metrics.impressions > 0`)) {
        const x = r.metrics; const m = { spend: num(x.costMicros) / 1e6, impressions: num(x.impressions), clicks: num(x.clicks), link_clicks: num(x.clicks), conversions: num(x.conversions), conversion_value: num(x.conversionsValue) };
        out.ads.push({ platform: 'Google Ads', level: 'campaign', id: String(r.campaign.id), name: r.campaign.name, campaign: r.campaign.name, objective: r.campaign.advertisingChannelType, status: r.campaign.status, thumb: null, isVideo: r.campaign.advertisingChannelType === 'VIDEO', metrics: m });
      }
    } catch (e) { if (e.needsReauth) throw e; out.warnings.push(`Google Ads ${acc.name}: ${e.message}`); }
  }
  return out;
}

export const RANGE = { meta: metaRange, tiktok: tiktokRange, tiktok_ads: tiktokAdsRange, google_ads: googleAdsRange };
