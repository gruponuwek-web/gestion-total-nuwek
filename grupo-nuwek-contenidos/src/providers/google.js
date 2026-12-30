// Google: un mismo cliente OAuth sirve para Google Ads, YouTube y Google Analytics 4.
// Se separan en 3 conexiones para pedir solo los permisos necesarios a cada cliente.
// OJO: si la app de Google Cloud está en modo "Testing", el refresh token caduca a los 7 días.
import { config } from '../config.js';
import { request } from '../http.js';
import { addTo, setOn, selected, num } from './_util.js';
import { ymd } from '../time.js';

const TOKEN_URL = 'https://oauth2.googleapis.com/token';

function base(id, extra) {
  return {
    id,
    envKeys: ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET'],
    configured: () => !!(config.google.clientId && config.google.clientSecret),
    usesPkce: true,
    canPublish: [],
    setup: 'https://console.cloud.google.com/apis/credentials',

    authorizeUrl({ state, redirectUri, codeChallenge }) {
      const u = new URL('https://accounts.google.com/o/oauth2/v2/auth');
      u.searchParams.set('client_id', config.google.clientId);
      u.searchParams.set('redirect_uri', redirectUri);
      u.searchParams.set('response_type', 'code');
      u.searchParams.set('scope', ['openid', 'email', 'profile', ...this.scopes].join(' '));
      u.searchParams.set('access_type', 'offline');
      u.searchParams.set('prompt', 'consent select_account');
      u.searchParams.set('include_granted_scopes', 'true');
      u.searchParams.set('state', state);
      u.searchParams.set('code_challenge', codeChallenge);
      u.searchParams.set('code_challenge_method', 'S256');
      return u.toString();
    },

    async exchangeCode({ code, redirectUri, codeVerifier }) {
      return request(id, TOKEN_URL, { method: 'POST', form: { code, client_id: config.google.clientId, client_secret: config.google.clientSecret, redirect_uri: redirectUri, grant_type: 'authorization_code', code_verifier: codeVerifier } });
    },

    async refresh(tokens) {
      const r = await request(id, TOKEN_URL, { method: 'POST', form: { client_id: config.google.clientId, client_secret: config.google.clientSecret, refresh_token: tokens.refresh_token, grant_type: 'refresh_token' } });
      return { tokens: { ...tokens, access_token: r.access_token }, expiresAt: Date.now() + num(r.expires_in) * 1000 };
    },

    async userinfo(token) {
      return request(id, 'https://openidconnect.googleapis.com/v1/userinfo', { headers: { Authorization: `Bearer ${token}` } });
    },

    async revoke(conn, tokens) {
      try { await request(id, 'https://oauth2.googleapis.com/revoke', { method: 'POST', form: { token: tokens.refresh_token || tokens.access_token } }); } catch { /* ya revocado */ }
    },
    ...extra,
  };
}

const tokensOf = (r) => ({ tokens: { access_token: r.access_token, refresh_token: r.refresh_token }, expiresAt: Date.now() + num(r.expires_in) * 1000, scopes: (r.scope || '').split(' ') });

// ---------------- Google Ads ----------------
const adsUrl = (p) => `https://googleads.googleapis.com/${config.google.adsApiVersion}${p}`;
function adsHeaders(tokens, loginCustomerId) {
  const h = { Authorization: `Bearer ${tokens.access_token}`, 'developer-token': config.google.adsDeveloperToken };
  if (loginCustomerId) h['login-customer-id'] = String(loginCustomerId).replace(/-/g, '');
  return h;
}
async function gaql(tokens, customerId, query, loginCustomerId) {
  const r = await request('google_ads', adsUrl(`/customers/${customerId}/googleAds:searchStream`), { method: 'POST', headers: adsHeaders(tokens, loginCustomerId), json: { query } });
  return (Array.isArray(r) ? r : [r]).flatMap(b => b.results || []);
}

export const googleAds = base('google_ads', {
  name: 'Google Ads',
  networks: ['google_ads'],
  icon: 'google-logo',
  color: '#fbbc04',
  description: 'Cuentas de Google Ads (incluye cuentas administradas desde un MCC): gasto, clics, conversiones, CTR y CPC.',
  permissions: ['Leer tus cuentas y reportes de campañas de Google Ads'],
  scopes: ['https://www.googleapis.com/auth/adwords'],
  envKeys: ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'GOOGLE_ADS_DEVELOPER_TOKEN'],
  configured: () => !!(config.google.clientId && config.google.clientSecret && config.google.adsDeveloperToken),

  async finalize(r) {
    const t = tokensOf(r);
    const me = await this.userinfo(t.tokens.access_token);
    const list = await request('google_ads', adsUrl('/customers:listAccessibleCustomers'), { headers: adsHeaders(t.tokens) });
    const assets = [];
    for (const rn of (list.resourceNames || []).slice(0, 50)) {
      const cid = rn.split('/')[1];
      try {
        const [row] = await gaql(t.tokens, cid, 'SELECT customer.id, customer.descriptive_name, customer.manager, customer.currency_code FROM customer LIMIT 1', config.google.adsLoginCustomerId || undefined);
        const c = row.customer;
        if (c.manager) {
          // Cuenta MCC: listar las cuentas que administra
          const kids = await gaql(t.tokens, cid, 'SELECT customer_client.id, customer_client.descriptive_name, customer_client.manager, customer_client.currency_code FROM customer_client WHERE customer_client.level <= 1', cid);
          for (const k of kids) if (!k.customerClient.manager) assets.push({ id: String(k.customerClient.id), type: 'gads_customer', network: 'google_ads', name: `${k.customerClient.descriptiveName || k.customerClient.id} (vía MCC ${c.descriptiveName || cid})`, loginCustomerId: cid, currency: k.customerClient.currencyCode, selected: false });
        } else {
          assets.push({ id: String(c.id), type: 'gads_customer', network: 'google_ads', name: c.descriptiveName || String(c.id), currency: c.currencyCode, loginCustomerId: config.google.adsLoginCustomerId || null, selected: false });
        }
      } catch (e) { assets.push({ id: cid, type: 'gads_customer', network: 'google_ads', name: `Cuenta ${cid} (sin acceso directo: ${e.message.slice(0, 60)})`, selected: false }); }
    }
    const uniq = [...new Map(assets.map(a => [a.id, a])).values()];
    if (uniq.length === 1) uniq[0].selected = true;
    return { ...t, account: { id: me.sub, name: me.email }, assets: uniq };
  },

  async health(conn, tokens) { await request('google_ads', adsUrl('/customers:listAccessibleCustomers'), { headers: adsHeaders(tokens) }); return { ok: true }; },

  async sync(conn, tokens, { months }) {
    const monthly = {}; const ads = []; const warnings = [];
    const from = ymd(months[0].start), to = ymd(months[months.length - 1].last);
    for (const acc of selected(conn, 'gads_customer')) {
      try {
        const rows = await gaql(tokens, acc.id, `SELECT campaign.id, campaign.name, campaign.advertising_channel_type, metrics.cost_micros, metrics.impressions, metrics.clicks, metrics.interactions, metrics.conversions, metrics.conversions_value, metrics.all_conversions, metrics.ctr, metrics.average_cpc, metrics.average_cpm FROM campaign WHERE segments.date BETWEEN '${from}' AND '${to}' AND metrics.impressions > 0`, acc.loginCustomerId);
        for (const r of rows) {
          const x = r.metrics; const spend = +(num(x.costMicros) / 1e6).toFixed(2); const conv = +num(x.conversions).toFixed(1);
          const m = { spend, impressions: num(x.impressions), clicks: num(x.clicks), link_clicks: num(x.clicks), post_engagement: num(x.interactions), conversions: conv, conversion_value: +num(x.conversionsValue).toFixed(2), purchases: conv, ctr: +(num(x.ctr) * 100).toFixed(2), cpc: +(num(x.averageCpc) / 1e6).toFixed(2), cpm: +(num(x.averageCpm) / 1e6).toFixed(2) };
          if (spend && m.conversion_value) m.roas = +(m.conversion_value / spend).toFixed(2);
          ads.push({ platform: 'Google Ads', account: acc.name, currency: acc.currency, campaign: r.campaign.name, campaignId: String(r.campaign.id || r.campaign.name), objective: r.campaign.advertisingChannelType || null, metrics: m,
            visits: m.clicks, leads: conv, imp: m.impressions, reach: 0, clicks: m.clicks, ctr: m.ctr, spend, cpr: conv ? +(spend / conv).toFixed(2) : 0 });
        }
        const mrows = await gaql(tokens, acc.id, `SELECT segments.month, metrics.cost_micros, metrics.impressions, metrics.clicks, metrics.conversions FROM customer WHERE segments.date BETWEEN '${from}' AND '${to}'`, acc.loginCustomerId);
        for (const r of mrows) addTo(monthly, 'google_ads', r.segments.month.slice(0, 7), { spend: num(r.metrics.costMicros) / 1e6, impressions: num(r.metrics.impressions), clicks: num(r.metrics.clicks), leads: num(r.metrics.conversions) });
      } catch (e) { if (e.needsReauth) throw e; warnings.push(`Google Ads ${acc.name}: ${e.message}`); }
    }
    return { monthly, ads, demographics: {}, warnings };
  },
});

// ---------------- YouTube ----------------
export const youtube = base('youtube', {
  name: 'YouTube',
  networks: ['youtube'],
  icon: 'youtube-logo',
  color: '#ff0000',
  description: 'Canal de YouTube: suscriptores, vistas, minutos vistos e interacciones por mes.',
  permissions: ['Ver tu canal de YouTube', 'Leer las estadísticas de YouTube Analytics'],
  scopes: ['https://www.googleapis.com/auth/youtube.readonly', 'https://www.googleapis.com/auth/yt-analytics.readonly'],

  async finalize(r) {
    const t = tokensOf(r);
    const me = await this.userinfo(t.tokens.access_token);
    const ch = await request('youtube', 'https://www.googleapis.com/youtube/v3/channels', { headers: { Authorization: `Bearer ${t.tokens.access_token}` }, query: { part: 'snippet,statistics', mine: 'true' } });
    const assets = (ch.items || []).map(c => ({ id: c.id, type: 'yt_channel', network: 'youtube', name: c.snippet.title, picture: c.snippet.thumbnails?.default?.url, selected: true }));
    return { ...t, account: { id: me.sub, name: me.email }, assets };
  },
  async health(conn, tokens) { await request('youtube', 'https://www.googleapis.com/youtube/v3/channels', { headers: { Authorization: `Bearer ${tokens.access_token}` }, query: { part: 'id', mine: 'true' } }); return { ok: true }; },

  async sync(conn, tokens, { months }) {
    const monthly = {}; const warnings = [];
    const H = { Authorization: `Bearer ${tokens.access_token}` };
    for (const ch of selected(conn, 'yt_channel')) {
      const st = await request('youtube', 'https://www.googleapis.com/youtube/v3/channels', { headers: H, query: { part: 'statistics', id: ch.id } });
      setOn(monthly, 'youtube', months[months.length - 1].key, { followers: num(st.items?.[0]?.statistics?.subscriberCount) });
      try {
        const r = await request('youtube', 'https://youtubeanalytics.googleapis.com/v2/reports', { headers: H, query: { ids: `channel==${ch.id}`, startDate: ymd(months[0].start), endDate: ymd(months[months.length - 1].last), metrics: 'views,estimatedMinutesWatched,likes,comments,shares,subscribersGained,subscribersLost', dimensions: 'month' } });
        const cols = (r.columnHeaders || []).map(c => c.name);
        for (const row of r.rows || []) {
          const o = Object.fromEntries(cols.map((c, i) => [c, row[i]]));
          addTo(monthly, 'youtube', o.month, { views: num(o.views), watchMinutes: num(o.estimatedMinutesWatched), likes: num(o.likes), comments: num(o.comments), shares: num(o.shares), newFollowers: num(o.subscribersGained) - num(o.subscribersLost), eng: num(o.likes) + num(o.comments) + num(o.shares) });
        }
      } catch (e) { if (e.needsReauth) throw e; warnings.push(`YouTube Analytics: ${e.message}`); }
    }
    return { monthly, ads: [], demographics: {}, warnings };
  },
});

// ---------------- Google Analytics 4 ----------------
export const ga4 = base('ga4', {
  name: 'Google Analytics 4',
  networks: ['ga4'],
  icon: 'chart-bar',
  color: '#e37400',
  description: 'Tráfico del sitio web: sesiones, usuarios, eventos clave (conversiones) y tráfico que llega desde redes sociales.',
  permissions: ['Leer los informes de tus propiedades de Google Analytics'],
  scopes: ['https://www.googleapis.com/auth/analytics.readonly'],

  async finalize(r) {
    const t = tokensOf(r);
    const me = await this.userinfo(t.tokens.access_token);
    const sums = await request('ga4', 'https://analyticsadmin.googleapis.com/v1beta/accountSummaries', { headers: { Authorization: `Bearer ${t.tokens.access_token}` }, query: { pageSize: 200 } });
    const assets = [];
    for (const a of sums.accountSummaries || []) for (const p of a.propertySummaries || []) assets.push({ id: p.property.split('/')[1], type: 'ga4_property', network: 'ga4', name: `${p.displayName} (${a.displayName})`, selected: false });
    if (assets.length === 1) assets[0].selected = true;
    return { ...t, account: { id: me.sub, name: me.email }, assets };
  },
  async health(conn, tokens) { await request('ga4', 'https://analyticsadmin.googleapis.com/v1beta/accountSummaries', { headers: { Authorization: `Bearer ${tokens.access_token}` }, query: { pageSize: 1 } }); return { ok: true }; },

  async sync(conn, tokens, { months }) {
    const monthly = {}; const warnings = []; const channels = [];
    const H = { Authorization: `Bearer ${tokens.access_token}` };
    const dateRanges = [{ startDate: ymd(months[0].start), endDate: ymd(months[months.length - 1].last) }];
    for (const prop of selected(conn, 'ga4_property')) {
      try {
        const r = await request('ga4', `https://analyticsdata.googleapis.com/v1beta/properties/${prop.id}:runReport`, { method: 'POST', headers: H, json: { dateRanges, dimensions: [{ name: 'yearMonth' }], metrics: [{ name: 'sessions' }, { name: 'totalUsers' }, { name: 'newUsers' }, { name: 'keyEvents' }, { name: 'engagedSessions' }] } });
        for (const row of r.rows || []) {
          const ym = row.dimensionValues[0].value; const v = row.metricValues.map(x => num(x.value));
          addTo(monthly, 'ga4', `${ym.slice(0, 4)}-${ym.slice(4, 6)}`, { sessions: v[0], users: v[1], newUsers: v[2], keyEvents: v[3], engagedSessions: v[4] });
        }
        const s = await request('ga4', `https://analyticsdata.googleapis.com/v1beta/properties/${prop.id}:runReport`, { method: 'POST', headers: H, json: { dateRanges, dimensions: [{ name: 'yearMonth' }, { name: 'sessionDefaultChannelGroup' }], metrics: [{ name: 'sessions' }, { name: 'keyEvents' }], dimensionFilter: { filter: { fieldName: 'sessionDefaultChannelGroup', inListFilter: { values: ['Organic Social', 'Paid Social', 'Paid Search', 'Organic Search'] } } } } });
        for (const row of s.rows || []) {
          const ym = row.dimensionValues[0].value; const ch = row.dimensionValues[1].value;
          const key = { 'Organic Social': 'socialOrganic', 'Paid Social': 'socialPaid', 'Paid Search': 'searchPaid', 'Organic Search': 'searchOrganic' }[ch];
          addTo(monthly, 'ga4', `${ym.slice(0, 4)}-${ym.slice(4, 6)}`, { [key]: num(row.metricValues[0].value), [key + 'Conv']: num(row.metricValues[1].value) });
        }
      } catch (e) { if (e.needsReauth) throw e; warnings.push(`GA4 ${prop.name}: ${e.message}`); }
    }
    return { monthly, ads: [], demographics: {}, warnings, channels };
  },
});
