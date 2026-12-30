// TikTok (orgánico) — Login Kit v2 + Display API + Content Posting API.
// Token de acceso: 24 h. Refresh token: 365 días. El servidor lo renueva solo.
import { config } from '../config.js';
import { request, sleep } from '../http.js';
import { addTo, setOn, num, mediaList, captionOf } from './_util.js';
import { monthKey } from '../time.js';

const API = 'https://open.tiktokapis.com/v2';

function tokenResult(r) {
  return {
    tokens: { access_token: r.access_token, refresh_token: r.refresh_token, open_id: r.open_id },
    expiresAt: Date.now() + num(r.expires_in) * 1000,
    refreshExpiresAt: r.refresh_expires_in ? Date.now() + num(r.refresh_expires_in) * 1000 : null,
    scopes: (r.scope || '').split(',').filter(Boolean),
  };
}

const auth = (t) => ({ Authorization: `Bearer ${t.access_token}` });

export default {
  id: 'tiktok',
  name: 'TikTok',
  networks: ['tiktok'],
  icon: 'tiktok-logo',
  color: '#000000',
  description: 'Perfil de TikTok: seguidores, videos, vistas e interacciones. Publicación de videos (requiere auditoría de TikTok).',
  permissions: ['Ver tu perfil y número de seguidores', 'Ver tus videos públicos y sus estadísticas'],
  setup: 'https://developers.tiktok.com/apps/',
  envKeys: ['TIKTOK_CLIENT_KEY', 'TIKTOK_CLIENT_SECRET'],
  configured: () => !!(config.tiktok.clientKey && config.tiktok.clientSecret),
  canPublish: ['TikTok'],

  authorizeUrl({ state, redirectUri }) {
    const u = new URL('https://www.tiktok.com/v2/auth/authorize/');
    u.searchParams.set('client_key', config.tiktok.clientKey);
    u.searchParams.set('scope', config.tiktok.scopes);
    u.searchParams.set('response_type', 'code');
    u.searchParams.set('redirect_uri', redirectUri);
    u.searchParams.set('state', state);
    return u.toString();
  },

  async exchangeCode({ code, redirectUri }) {
    return request('tiktok', `${API}/oauth/token/`, { method: 'POST', form: { client_key: config.tiktok.clientKey, client_secret: config.tiktok.clientSecret, code, grant_type: 'authorization_code', redirect_uri: redirectUri } });
  },

  async finalize(r) {
    const base = tokenResult(r);
    const info = await request('tiktok', `${API}/user/info/`, { headers: auth(base.tokens), query: { fields: 'open_id,display_name,avatar_url,username,follower_count' } });
    const u = info.data?.user || {};
    return { ...base, account: { id: u.open_id || r.open_id, name: u.username ? '@' + u.username : u.display_name }, assets: [{ id: u.open_id || r.open_id, type: 'tiktok_profile', network: 'tiktok', name: u.display_name || u.username, picture: u.avatar_url, selected: true }] };
  },

  async refresh(tokens) {
    const r = await request('tiktok', `${API}/oauth/token/`, { method: 'POST', form: { client_key: config.tiktok.clientKey, client_secret: config.tiktok.clientSecret, grant_type: 'refresh_token', refresh_token: tokens.refresh_token } });
    return tokenResult(r);
  },

  async health(conn, tokens) {
    await request('tiktok', `${API}/user/info/`, { headers: auth(tokens), query: { fields: 'open_id' } });
    return { ok: true };
  },

  async sync(conn, tokens, { months }) {
    const monthly = {}; const warnings = [];
    const currentKey = months[months.length - 1].key;
    const info = await request('tiktok', `${API}/user/info/`, { headers: auth(tokens), query: { fields: 'follower_count,likes_count,video_count' } });
    setOn(monthly, 'tiktok', currentKey, { followers: num(info.data?.user?.follower_count) });

    const since = months[0].start.getTime();
    let cursor; let more = true;
    for (let page = 0; page < 15 && more; page++) {
      const r = await request('tiktok', `${API}/video/list/`, { method: 'POST', headers: auth(tokens), query: { fields: 'id,create_time,view_count,like_count,comment_count,share_count' }, json: { max_count: 20, ...(cursor ? { cursor } : {}) } });
      const vids = r.data?.videos || [];
      for (const v of vids) {
        const t = v.create_time * 1000;
        if (t < since) { more = false; break; }
        addTo(monthly, 'tiktok', monthKey(t), { posts: 1, views: num(v.view_count), likes: num(v.like_count), comments: num(v.comment_count), shares: num(v.share_count), eng: num(v.like_count) + num(v.comment_count) + num(v.share_count) });
      }
      more = more && !!r.data?.has_more; cursor = r.data?.cursor;
    }
    return { monthly, ads: [], demographics: {}, warnings };
  },

  // Content Posting API. Sin auditoría de TikTok, solo se permite privacidad SELF_ONLY.
  async publish(conn, tokens, post) {
    const media = mediaList(post);
    if (!media.length) throw new Error('TikTok necesita la URL pública de un video (dominio verificado en TikTok).');
    const creator = await request('tiktok', `${API}/post/publish/creator_info/query/`, { method: 'POST', headers: auth(tokens), json: {} });
    const options = creator.data?.privacy_level_options || [];
    const privacy = options.includes(config.tiktok.privacyLevel) ? config.tiktok.privacyLevel : (options[0] || 'SELF_ONLY');
    const init = await request('tiktok', `${API}/post/publish/video/init/`, { method: 'POST', headers: auth(tokens), json: { post_info: { title: captionOf(post).slice(0, 2200), privacy_level: privacy }, source_info: { source: 'PULL_FROM_URL', video_url: media[0] } } });
    const publishId = init.data?.publish_id;
    for (let i = 0; i < 30; i++) {
      await sleep(5000);
      const s = await request('tiktok', `${API}/post/publish/status/fetch/`, { method: 'POST', headers: auth(tokens), json: { publish_id: publishId } });
      const st = s.data?.status;
      if (st === 'PUBLISH_COMPLETE') return { id: (s.data.publicaly_available_post_id || [])[0] || publishId, permalink: null };
      if (st === 'FAILED') throw new Error('TikTok rechazó el video: ' + (s.data?.fail_reason || 'sin detalle'));
    }
    return { id: publishId, permalink: null, pending: true };
  },

  async revoke(conn, tokens) {
    try { await request('tiktok', `${API}/oauth/revoke/`, { method: 'POST', form: { client_key: config.tiktok.clientKey, client_secret: config.tiktok.clientSecret, token: tokens.access_token } }); } catch { /* ya revocado */ }
  },
};
