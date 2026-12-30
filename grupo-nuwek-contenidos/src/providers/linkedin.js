// LinkedIn: páginas de empresa (Community Management API).
// Token de acceso: 60 días. Refresh token: 365 días (solo apps aprobadas por LinkedIn).
import { config } from '../config.js';
import { request } from '../http.js';
import { addTo, setOn, selected, num, captionOf } from './_util.js';

const REST = 'https://api.linkedin.com/rest';
const H = (t) => ({ Authorization: `Bearer ${t.access_token}`, 'LinkedIn-Version': config.linkedin.apiVersion, 'X-Restli-Protocol-Version': '2.0.0' });

const tokenResult = (r) => ({
  tokens: { access_token: r.access_token, refresh_token: r.refresh_token },
  expiresAt: Date.now() + num(r.expires_in) * 1000,
  refreshExpiresAt: r.refresh_token_expires_in ? Date.now() + num(r.refresh_token_expires_in) * 1000 : null,
  scopes: (r.scope || '').split(/[ ,]/).filter(Boolean),
});

export default {
  id: 'linkedin',
  name: 'LinkedIn',
  networks: ['linkedin'],
  icon: 'linkedin-logo',
  color: '#0a66c2',
  description: 'Páginas de empresa de LinkedIn: seguidores, impresiones, clics e interacciones. Publicación de texto.',
  permissions: ['Ver las páginas de empresa que administras', 'Leer estadísticas de tus publicaciones', 'Publicar en nombre de la página'],
  setup: 'https://www.linkedin.com/developers/apps',
  envKeys: ['LINKEDIN_CLIENT_ID', 'LINKEDIN_CLIENT_SECRET'],
  configured: () => !!(config.linkedin.clientId && config.linkedin.clientSecret),
  canPublish: ['LinkedIn'],

  authorizeUrl({ state, redirectUri }) {
    const u = new URL('https://www.linkedin.com/oauth/v2/authorization');
    u.searchParams.set('response_type', 'code');
    u.searchParams.set('client_id', config.linkedin.clientId);
    u.searchParams.set('redirect_uri', redirectUri);
    u.searchParams.set('state', state);
    u.searchParams.set('scope', config.linkedin.scopes);
    return u.toString();
  },

  async exchangeCode({ code, redirectUri }) {
    return request('linkedin', 'https://www.linkedin.com/oauth/v2/accessToken', { method: 'POST', form: { grant_type: 'authorization_code', code, redirect_uri: redirectUri, client_id: config.linkedin.clientId, client_secret: config.linkedin.clientSecret } });
  },

  async finalize(r) {
    const t = tokenResult(r);
    let me = {};
    try { me = await request('linkedin', 'https://api.linkedin.com/v2/userinfo', { headers: { Authorization: `Bearer ${t.tokens.access_token}` } }); } catch { /* opcional */ }
    const assets = [];
    try {
      const acls = await request('linkedin', `${REST}/organizationAcls`, { headers: H(t.tokens), query: { q: 'roleAssignee', role: 'ADMINISTRATOR', state: 'APPROVED', count: 100 } });
      for (const el of acls.elements || []) {
        const id = String(el.organization).split(':').pop();
        let name = `Organización ${id}`;
        try { name = (await request('linkedin', `${REST}/organizations/${id}`, { headers: H(t.tokens) })).localizedName || name; } catch { /* sin nombre */ }
        assets.push({ id, type: 'li_org', network: 'linkedin', name, selected: false });
      }
    } catch (e) { /* app sin Community Management API */ }
    if (assets.length === 1) assets[0].selected = true;
    return { ...t, account: { id: me.sub, name: me.name || me.email || 'LinkedIn' }, assets };
  },

  async refresh(tokens) {
    if (!tokens.refresh_token) return null;
    const r = await request('linkedin', 'https://www.linkedin.com/oauth/v2/accessToken', { method: 'POST', form: { grant_type: 'refresh_token', refresh_token: tokens.refresh_token, client_id: config.linkedin.clientId, client_secret: config.linkedin.clientSecret } });
    return tokenResult({ refresh_token: tokens.refresh_token, ...r });
  },

  async health(conn, tokens) { await request('linkedin', 'https://api.linkedin.com/v2/userinfo', { headers: { Authorization: `Bearer ${tokens.access_token}` } }); return { ok: true }; },

  async sync(conn, tokens, { months }) {
    const monthly = {}; const warnings = [];
    for (const org of selected(conn, 'li_org')) {
      const urn = `urn:li:organization:${org.id}`;
      try {
        const fs = await request('linkedin', `${REST}/networkSizes/${encodeURIComponent(urn)}`, { headers: H(tokens), query: { edgeType: 'COMPANY_FOLLOWED_BY_MEMBER' } });
        setOn(monthly, 'linkedin', months[months.length - 1].key, { followers: num(fs.firstDegreeSize) });
      } catch (e) { if (e.needsReauth) throw e; warnings.push(`LinkedIn seguidores: ${e.message}`); }
      try {
        const start = months[0].start.getTime(); const end = months[months.length - 1].end.getTime();
        // Rest.li 2.0 exige la sintaxis de tuplas sin codificar los paréntesis
        const url = `${REST}/organizationalEntityShareStatistics?q=organizationalEntity&organizationalEntity=${encodeURIComponent(urn)}&timeIntervals=(timeRange:(start:${start},end:${end}),timeGranularityType:MONTH)`;
        const r = await request('linkedin', url, { headers: H(tokens) });
        for (const el of r.elements || []) {
          const s = el.totalShareStatistics || {}; const key = new Date(el.timeRange.start).toISOString().slice(0, 7);
          addTo(monthly, 'linkedin', key, { views: num(s.impressionCount), reach: num(s.uniqueImpressionsCount), linkClicks: num(s.clickCount), likes: num(s.likeCount), comments: num(s.commentCount), shares: num(s.shareCount), eng: num(s.likeCount) + num(s.commentCount) + num(s.shareCount) + num(s.clickCount) });
        }
      } catch (e) { if (e.needsReauth) throw e; warnings.push(`LinkedIn estadísticas: ${e.message}`); }
    }
    return { monthly, ads: [], demographics: {}, warnings };
  },

  async publish(conn, tokens, post) {
    const org = selected(conn, 'li_org')[0];
    if (!org) throw new Error('Elige una página de empresa de LinkedIn en Conexiones.');
    const res = await fetch(`${REST}/posts`, { method: 'POST', headers: { ...H(tokens), 'Content-Type': 'application/json' }, body: JSON.stringify({ author: `urn:li:organization:${org.id}`, commentary: captionOf(post), visibility: 'PUBLIC', distribution: { feedDistribution: 'MAIN_FEED', targetEntities: [], thirdPartyDistributionChannels: [] }, lifecycleState: 'PUBLISHED', isReshareDisabledByAuthor: false }) });
    if (!res.ok) throw new Error(`LinkedIn respondió ${res.status}: ${(await res.text()).slice(0, 200)}`);
    const id = res.headers.get('x-restli-id');
    return { id, permalink: id ? `https://www.linkedin.com/feed/update/${id}` : null };
  },
};
