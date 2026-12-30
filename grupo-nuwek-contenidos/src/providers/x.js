// X (Twitter) — OAuth 2.0 con PKCE. Token: 2 h. Refresh token con scope offline.access.
// Nota: la API de X es de pago por uso; cada lectura/publicación consume créditos.
import { config } from '../config.js';
import { request } from '../http.js';
import { addTo, setOn, num, captionOf } from './_util.js';
import { monthKey } from '../time.js';

const API = 'https://api.x.com/2';
const basic = () => 'Basic ' + Buffer.from(`${config.x.clientId}:${config.x.clientSecret}`).toString('base64');
const tokenResult = (r) => ({ tokens: { access_token: r.access_token, refresh_token: r.refresh_token }, expiresAt: Date.now() + num(r.expires_in) * 1000, scopes: (r.scope || '').split(' ') });
const H = (t) => ({ Authorization: `Bearer ${t.access_token}` });

export default {
  id: 'x',
  name: 'X (Twitter)',
  networks: ['x'],
  icon: 'x-logo',
  color: '#111111',
  description: 'Cuenta de X: seguidores, impresiones e interacciones de tus posts. Publicación de texto.',
  permissions: ['Ver tu perfil y tus posts', 'Publicar posts en tu nombre'],
  setup: 'https://developer.x.com/en/portal/dashboard',
  envKeys: ['X_CLIENT_ID', 'X_CLIENT_SECRET'],
  configured: () => !!(config.x.clientId && config.x.clientSecret),
  usesPkce: true,
  canPublish: ['X'],

  authorizeUrl({ state, redirectUri, codeChallenge }) {
    const u = new URL('https://x.com/i/oauth2/authorize');
    u.searchParams.set('response_type', 'code');
    u.searchParams.set('client_id', config.x.clientId);
    u.searchParams.set('redirect_uri', redirectUri);
    u.searchParams.set('scope', config.x.scopes);
    u.searchParams.set('state', state);
    u.searchParams.set('code_challenge', codeChallenge);
    u.searchParams.set('code_challenge_method', 'S256');
    return u.toString();
  },

  async exchangeCode({ code, redirectUri, codeVerifier }) {
    return request('x', `${API}/oauth2/token`, { method: 'POST', headers: { Authorization: basic() }, form: { code, grant_type: 'authorization_code', redirect_uri: redirectUri, code_verifier: codeVerifier, client_id: config.x.clientId } });
  },

  async finalize(r) {
    const t = tokenResult(r);
    const me = await request('x', `${API}/users/me`, { headers: H(t.tokens), query: { 'user.fields': 'profile_image_url,public_metrics' } });
    const u = me.data;
    return { ...t, account: { id: u.id, name: '@' + u.username }, assets: [{ id: u.id, type: 'x_user', network: 'x', name: '@' + u.username, picture: u.profile_image_url, selected: true }] };
  },

  async refresh(tokens) {
    const r = await request('x', `${API}/oauth2/token`, { method: 'POST', headers: { Authorization: basic() }, form: { grant_type: 'refresh_token', refresh_token: tokens.refresh_token, client_id: config.x.clientId } });
    return tokenResult(r);
  },

  async health(conn, tokens) { await request('x', `${API}/users/me`, { headers: H(tokens) }); return { ok: true }; },

  async sync(conn, tokens, { months }) {
    const monthly = {};
    const me = await request('x', `${API}/users/me`, { headers: H(tokens), query: { 'user.fields': 'public_metrics' } });
    setOn(monthly, 'x', months[months.length - 1].key, { followers: num(me.data.public_metrics?.followers_count) });
    let token;
    for (let p = 0; p < 3; p++) {
      const r = await request('x', `${API}/users/${me.data.id}/tweets`, { headers: H(tokens), query: { max_results: 100, 'tweet.fields': 'created_at,public_metrics', start_time: months[0].start.toISOString(), exclude: 'retweets', pagination_token: token } });
      for (const tw of r.data || []) {
        const m = tw.public_metrics || {};
        addTo(monthly, 'x', monthKey(tw.created_at), { posts: 1, views: num(m.impression_count), likes: num(m.like_count), comments: num(m.reply_count), shares: num(m.retweet_count) + num(m.quote_count), eng: num(m.like_count) + num(m.reply_count) + num(m.retweet_count) + num(m.quote_count) });
      }
      token = r.meta?.next_token; if (!token) break;
    }
    return { monthly, ads: [], demographics: {}, warnings: [] };
  },

  async publish(conn, tokens, post) {
    const text = captionOf(post).slice(0, 280);
    const r = await request('x', `${API}/tweets`, { method: 'POST', headers: H(tokens), json: { text } });
    const user = conn.assets?.[0]?.name?.replace('@', '');
    return { id: r.data.id, permalink: user ? `https://x.com/${user}/status/${r.data.id}` : null };
  },

  async revoke(conn, tokens) {
    try { await request('x', `${API}/oauth2/revoke`, { method: 'POST', headers: { Authorization: basic() }, form: { token: tokens.refresh_token || tokens.access_token, token_type_hint: tokens.refresh_token ? 'refresh_token' : 'access_token', client_id: config.x.clientId } }); } catch { /* ya revocado */ }
  },
};
