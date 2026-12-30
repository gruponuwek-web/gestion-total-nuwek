// Prueba los proveedores REALES contra respuestas simuladas de cada API: node test/providers.js
// Verifica que se lean bien las respuestas de Meta, TikTok, Google, LinkedIn y X.
import os from 'node:os'; import fs from 'node:fs'; import path from 'node:path';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'tsm-prov-'));
Object.assign(process.env, { META_APP_ID: '1', META_APP_SECRET: 's', TIKTOK_CLIENT_KEY: 'k', TIKTOK_CLIENT_SECRET: 's', GOOGLE_CLIENT_ID: 'g', GOOGLE_CLIENT_SECRET: 's', GOOGLE_ADS_DEVELOPER_TOKEN: 'dev', LINKEDIN_CLIENT_ID: 'l', LINKEDIN_CLIENT_SECRET: 's', X_CLIENT_ID: 'x', X_CLIENT_SECRET: 's', TIKTOK_ADS_APP_ID: 'a', TIKTOK_ADS_SECRET: 's' });

const { byId } = await import('../src/providers/index.js');
const { monthsBack } = await import('../src/time.js');
let pass = 0, fail = 0;
const ok = (c, m) => { c ? pass++ : fail++; console.log(c ? '  ✓' : '  ✗', m); };

const routes = [];
const on = (re, body, status = 200) => routes.push({ re, body, status });
const calls = [];
globalThis.fetch = async (url, init = {}) => {
  const u = String(url); calls.push({ u, init });
  const r = routes.find(x => x.re.test(u));
  if (!r) return new Response(JSON.stringify({ error: { message: 'sin ruta ' + u, code: 100 } }), { status: 400 });
  const body = typeof r.body === 'function' ? r.body(u, init) : r.body;
  return new Response(JSON.stringify(body), { status: r.status, headers: { 'x-restli-id': 'urn:li:share:1' } });
};
const months = monthsBack(2);
const nowKey = months[1].key;
const day = (k, d) => `${k}-${String(d).padStart(2, '0')}T07:00:00+0000`;

console.log('\nMeta');
on(/oauth\/access_token\?.*code=/, { access_token: 'short', expires_in: 3600 });
on(/oauth\/access_token\?.*fb_exchange_token/, { access_token: 'LONG', expires_in: 5184000 });
on(/graph\.facebook\.com\/v[\d.]+\/me\?/, { id: 'u1', name: 'Chris' });
on(/\/me\/accounts/, { data: [{ id: 'p1', name: 'Geocentra', access_token: 'PAGE', instagram_business_account: { id: 'ig1', username: 'geocentra', followers_count: 500 } }, { id: 'p2', name: 'Otra', access_token: 'PAGE2' }] });
on(/\/me\/adaccounts/, { data: [{ id: 'act_9', name: 'Ads Geo', account_status: 1, currency: 'MXN' }] });
on(/debug_token/, { data: { is_valid: true, expires_at: Math.floor(Date.now() / 1000) + 5e6, data_access_expires_at: Math.floor(Date.now() / 1000) + 7e6, scopes: ['read_insights'] } });
on(/\/p1\?fields=followers_count/, { followers_count: 1234 });
on(/\/p1\/insights\?metric=page_total_media_view_unique%2C/, { error: { message: '(#100) The value must be a valid insights metric', code: 100 } }, 400);
on(/\/p1\/insights\?metric=page_total_media_view_unique/, { data: [{ values: [{ value: 10, end_time: day(nowKey, 2) }, { value: 5, end_time: day(nowKey, 3) }] }] });
on(/\/p1\/insights\?metric=page_media_view/, { data: [{ values: [{ value: 40, end_time: day(nowKey, 2) }] }] });
on(/\/p1\/insights\?metric=page_post_engagements/, { data: [{ values: [{ value: 7, end_time: day(nowKey, 2) }] }] });
on(/\/p1\/insights\?metric=page_daily_follows_unique/, { data: [{ values: [{ value: 2, end_time: day(nowKey, 2) }] }] });
on(/\/p1\/insights\?metric=page_video_views/, { error: { message: 'deprecated', code: 100 } }, 400);
on(/\/p1\/posts/, { data: [{ id: 'x', created_time: day(nowKey, 2), shares: { count: 3 }, comments: { summary: { total_count: 4 } }, reactions: { summary: { total_count: 9 } } }] });
on(/\/ig1\?fields=followers_count/, { followers_count: 510 });
on(/\/ig1\/insights\?metric=views%2Creach/, { data: [{ name: 'views', total_value: { value: 300 } }, { name: 'reach', total_value: { value: 200 } }, { name: 'total_interactions', total_value: { value: 20 } }, { name: 'saves', total_value: { value: 4 } }, { name: 'follows_and_unfollows', total_value: { value: 6, breakdowns: [{ results: [{ dimension_values: ['FOLLOWER'], value: 8 }, { dimension_values: ['NON_FOLLOWER'], value: 2 }] }] } }] });
on(/\/ig1\/insights\?metric=follower_demographics/, { data: [{ total_value: { breakdowns: [{ results: [{ dimension_values: ['25-34', 'F'], value: 50 }, { dimension_values: ['25-34', 'M'], value: 30 }, { dimension_values: ['18-24', 'U'], value: 3 }] }] } }] });
on(/act_9\/insights\?level=campaign/, { data: [{ campaign_id: '777', objective: 'OUTCOME_LEADS', video_thruplay_watched_actions: [{ action_type: 'video_view', value: '320' }], campaign_name: 'Leads Q4', spend: '1500.50', impressions: '60000', reach: '30000', clicks: '900', inline_link_clicks: '700', ctr: '1.5', actions: [{ action_type: 'lead', value: '25' }, { action_type: 'onsite_conversion.lead_grouped', value: '25' }] }] });
on(/act_9\/insights\?fields=spend/, { data: [{ date_start: `${nowKey}-01`, spend: '1500.50', impressions: '60000', clicks: '900', actions: [{ action_type: 'lead', value: '25' }] }] });

const meta = byId.meta;
const authUrl = meta.authorizeUrl({ state: 'S', redirectUri: 'https://app/cb' });
ok(authUrl.startsWith('https://www.facebook.com/v26.0/dialog/oauth') && authUrl.includes('read_insights'), 'URL de autorización con permisos');
const ts = await meta.exchangeCode({ code: 'c', redirectUri: 'https://app/cb' });
ok(ts.access_token === 'LONG', 'Cambia token corto por uno de larga duración');
const fin = await meta.finalize(ts);
ok(fin.assets.filter(a => a.type === 'fb_page').length === 2 && fin.assets.some(a => a.type === 'ig_account') && fin.assets.some(a => a.type === 'meta_ad_account'), 'Detecta páginas, Instagram y cuentas de anuncios');
ok(fin.assets.every(a => a.type === 'meta_ad_account' || !a.selected), 'Con varias páginas obliga a elegir (no asume)');
ok(fin.tokens.pages.p1 === 'PAGE' && fin.dataAccessExpiresAt > Date.now(), 'Guarda tokens de página y vencimiento de acceso a datos');
fin.assets.forEach(a => { a.selected = ['p1', 'ig1', 'act_9'].includes(a.id); });
const ms = await meta.sync({ assets: fin.assets }, fin.tokens, { months });
ok(ms.monthly.facebook[nowKey].reach === 15 && ms.monthly.facebook[nowKey].views === 40 && ms.monthly.facebook[nowKey].followers === 1234, 'Facebook: alcance, vistas y seguidores');
ok(ms.monthly.facebook[nowKey].comments === 4 && ms.monthly.facebook[nowKey].shares === 3, 'Facebook: comentarios y compartidos de posts');
ok(ms.warnings.some(w => w.includes('page_video_views')), 'Métrica obsoleta se reporta como aviso sin romper la sync');
ok(ms.monthly.instagram[nowKey].views === 300 && ms.monthly.instagram[nowKey].eng === 20 && ms.monthly.instagram[nowKey].newFollowers === 8 && ms.monthly.instagram[nowKey].followers === 510, 'Instagram: vistas, interacciones, seguidores nuevos');
ok(ms.demographics.instagram.female[2] === 50 && ms.demographics.instagram.male[2] === 30 && ms.demographics.instagram.other === 3, 'Instagram: demografía por edad y sexo');
ok(ms.ads[0].leads === 25 && ms.ads[0].spend === 1500.5 && ms.ads[0].cpr === 60.02, 'Meta Ads: leads sin duplicar y costo por resultado');
ok(ms.ads[0].objective === 'OUTCOME_LEADS' && ms.ads[0].metrics.thruplays === 320 && ms.ads[0].metrics.link_clicks === 700 && ms.ads[0].campaignId === '777', 'Meta Ads: objetivo, ThruPlays y clics en el enlace por campaña');
const { computeCampaign } = await import('../src/metrics.js');
const cc = computeCampaign(ms.ads[0]);
ok(cc.resultKey === 'leads' && cc.metrics.result === 25 && cc.metrics.cost_per_result === 60.02, 'Resultado por defecto según el objetivo (leads)');
const cc2 = computeCampaign(ms.ads[0], 'thruplays');
ok(cc2.metrics.result === 320 && cc2.resultLabel.startsWith('ThruPlays'), 'Resultado con la métrica que elijas (ThruPlays)');

console.log('\nMeta · explorador de todas las métricas');
{
  const ex = await import('../src/explorer.js');
  const since = new Date(Date.UTC(2026, 8, 1)), until = new Date(Date.UTC(2026, 8, 11));
  routes.unshift(
    { re: /\/p1\/insights\?period=day.*metric=page_media_view%2C/, body: { error: { message: '(#100) The value must be a valid insights metric', code: 100 } }, status: 400 },
    { re: /\/p1\?fields=followers_count%2Cfan_count%2Ctalking_about_count/, body: { followers_count: 1234, fan_count: 1100, talking_about_count: 77, overall_star_rating: 4.8 }, status: 200 },
    { re: /graph\.facebook\.com\/v[\d.]+\/$/, status: 200, body: (u, init) => {
      const list = JSON.parse(new URLSearchParams(init.body).get('batch'));
      return list.map(({ relative_url: r }) => {
        if (/page_video_views&/.test(r)) return { code: 400, body: JSON.stringify({ error: { message: 'deprecated metric', code: 100 } }) };
        const m = (r.match(/metric=([^&]+)/) || [])[1];
        if (/^p1\/insights/.test(r)) return { code: 200, body: JSON.stringify({ data: [{ name: m, values: [{ value: m === 'page_follows' ? 900 : 5, end_time: '2026-09-02T07:00:00+0000' }, { value: m === 'page_follows' ? 910 : 7, end_time: '2026-09-03T07:00:00+0000' }] }] }) };
        if (/\/insights\?metric=/.test(r)) return { code: 200, body: JSON.stringify({ data: m.split(',').map(k => ({ name: k, values: [{ value: k.includes('watch') ? 6500 : 3 }] })) }) };
        return { code: 404, body: '{}' };
      });
    } },
    { re: /\/ig1\?fields=followers_count%2Cfollows_count/, body: { followers_count: 510, follows_count: 20, media_count: 99 }, status: 200 },
    { re: /\/ig1\/insights\?metric=reach%2Cviews/, body: { data: [{ name: 'reach', total_value: { value: 200 } }, { name: 'views', total_value: { value: 300 } }, { name: 'saves', total_value: { value: 4 } }] }, status: 200 },
    { re: /\/ig1\/insights\?metric=follows_and_unfollows/, body: { data: [{ total_value: { breakdowns: [{ results: [{ dimension_values: ['FOLLOWER'], value: 8 }, { dimension_values: ['NON_FOLLOWER'], value: 2 }] }] } }] }, status: 200 },
    { re: /\/ig1\/media\?/, body: { data: [{ id: 'm1', caption: 'Reel top', media_type: 'VIDEO', media_product_type: 'REELS', timestamp: '2026-09-05T18:00:00+0000', permalink: 'https://www.instagram.com/reel/abc/', thumbnail_url: 'https://x/t.jpg', like_count: 50, comments_count: 4, insights: { data: [{ name: 'reach', values: [{ value: 900 }] }, { name: 'saved', values: [{ value: 12 }] }, { name: 'total_interactions', values: [{ value: 70 }] }] } }, { id: 'm0', media_type: 'IMAGE', timestamp: '2026-08-01T10:00:00+0000', like_count: 1 }] }, status: 200 },
    { re: /\/ig1\/stories/, body: { data: [] }, status: 200 },
    { re: /\/p1\/posts\?/, body: { data: [{ id: 'p1_1', created_time: '2026-09-04T15:00:00+0000', message: 'Post FB', permalink_url: 'https://facebook.com/p1_1', full_picture: 'https://x/f.jpg', attachments: { data: [{ media_type: 'photo' }] }, shares: { count: 3 }, comments: { summary: { total_count: 2 } }, reactions: { summary: { total_count: 20 } }, insights: { data: [{ name: 'post_media_view', values: [{ value: 800 }] }, { name: 'post_total_media_view_unique', values: [{ value: 500 }] }, { name: 'post_clicks', values: [{ value: 9 }] }] } }] }, status: 200 },
    { re: /act_9\/insights\?level=account/, body: { data: [{ spend: '100.5', impressions: '5000', ctr: '1.2', actions: [{ action_type: 'link_click', value: '60' }, { action_type: 'lead', value: '5' }], cost_per_action_type: [{ action_type: 'lead', value: '20.1' }], video_p25_watched_actions: [{ action_type: 'video_view', value: '300' }] }] }, status: 200 },
  );
  const fb = await ex.fbPageSection({ id: 'p1', name: 'Geocentra' }, 'PAGE', since, until);
  const get = (sec, k) => sec.metrics.find(m => m.key === k);
  ok(get(fb.section, 'followers_count').value === 1234 && get(fb.section, 'talking_about_count').value === 77, 'Explorador FB: datos de la página');
  ok(get(fb.section, 'page_media_view').value === 12 && get(fb.section, 'page_follows').value === 910 && Object.keys(get(fb.section, 'page_media_view').series).length === 2, 'Explorador FB: si Meta rechaza una, pide el resto en un solo batch (suma y última foto)');
  ok(get(fb.section, 'page_video_views').status === 'unavailable' && /deprecated/.test(get(fb.section, 'page_video_views').error), 'Explorador FB: la métrica retirada queda marcada con su motivo');
  const ig = await ex.igSection({ id: 'ig1', name: '@geocentra', parent: 'p1' }, 'PAGE', since, until);
  ok(get(ig.section, 'reach').value === 200 && get(ig.section, 'follows').value === 8 && get(ig.section, 'unfollows').value === 2 && get(ig.section, 'media_count').value === 99, 'Explorador IG: alcance, seguidores ganados/perdidos y datos de la cuenta');
  const igp = await ex.igPosts({ id: 'ig1', name: '@geocentra' }, 'PAGE', since, until);
  ok(igp.length === 1 && igp[0].permalink.includes('/reel/') && igp[0].metrics.reach === 900 && igp[0].metrics.saves === 12 && igp[0].metrics.ig_reels_avg_watch_time === 6500 && igp[0].metrics.engRate > 0, 'Explorador IG: cada post con link, métricas comunes y las de Reels');
  const fbp = await ex.fbPosts({ id: 'p1', name: 'Geocentra' }, 'PAGE', since, until);
  ok(fbp[0].metrics.views === 800 && fbp[0].metrics.reach === 500 && fbp[0].metrics.eng === 25 && fbp[0].permalink === 'https://facebook.com/p1_1', 'Explorador FB: posts con visualizaciones, espectadores y link');
  const ads = await ex.metaAdsSection({ id: 'act_9', name: 'Ads Geo', currency: 'MXN' }, 'LONG', since, until, true);
  const am = Object.fromEntries(ads.section.metrics.map(m => [m.key, m]));
  ok(am.spend.value === 100.5 && am['actions.lead'].value === 5 && am['cost_per_action_type.lead'].label.includes('Clientes potenciales') && am.video_p25_watched_actions.value === 300, 'Explorador Ads: cada acción y su costo, con nombre en español');
}

console.log('\nTikTok');
on(/open\.tiktokapis\.com\/v2\/oauth\/token/, (u, init) => (String(init.body).includes('refresh_token') ? { access_token: 'AT2', refresh_token: 'RT2', expires_in: 86400, refresh_expires_in: 31536000, open_id: 'o1', scope: 'user.info.basic' } : { access_token: 'AT', refresh_token: 'RT', expires_in: 86400, refresh_expires_in: 31536000, open_id: 'o1', scope: 'user.info.basic,video.list' }));
on(/v2\/user\/info/, { data: { user: { open_id: 'o1', display_name: 'Geo', username: 'geo', follower_count: 900 } }, error: { code: 'ok', message: '' } });
const t0 = Math.floor(new Date(`${nowKey}-05T12:00:00Z`).getTime() / 1000);
on(/v2\/video\/list/, { data: { videos: [{ id: 'v1', create_time: t0, view_count: 1000, like_count: 50, comment_count: 5, share_count: 2 }, { id: 'v0', create_time: 1000, view_count: 9 }], has_more: true, cursor: 1 }, error: { code: 'ok', message: '' } });
const tt = byId.tiktok;
const tfin = await tt.finalize(await tt.exchangeCode({ code: 'c', redirectUri: 'https://app/cb' }));
ok(tfin.account.name === '@geo' && tfin.tokens.refresh_token === 'RT' && tfin.expiresAt > Date.now(), 'Login y tokens');
ok((await tt.refresh(tfin.tokens)).tokens.access_token === 'AT2', 'Renueva el token con refresh_token');
const tsync = await tt.sync({ assets: tfin.assets }, tfin.tokens, { months });
ok(tsync.monthly.tiktok[nowKey].views === 1000 && tsync.monthly.tiktok[nowKey].posts === 1 && tsync.monthly.tiktok[nowKey].followers === 900, 'Videos del periodo y seguidores (se detiene en videos antiguos)');
on(/tiktokapis.*user\/info.*fields=open_id$/, { error: { code: 'access_token_invalid', message: 'expired' } }, 401);

console.log('\nGoogle Ads / YouTube / GA4');
on(/oauth2\.googleapis\.com\/token/, { access_token: 'GAT', refresh_token: 'GRT', expires_in: 3599, scope: 'https://www.googleapis.com/auth/adwords' });
on(/openidconnect.*userinfo/, { sub: 'g1', email: 'agencia@gmail.com' });
on(/customers:listAccessibleCustomers/, { resourceNames: ['customers/111', 'customers/222'] });
on(/customers\/111\/googleAds:searchStream/, (u, init) => {
  const q = JSON.parse(init.body).query;
  if (q.includes('FROM customer_client')) return [{ results: [{ customerClient: { id: '333', descriptiveName: 'Cliente bajo MCC', manager: false, currencyCode: 'MXN' } }] }];
  return [{ results: [{ customer: { id: '111', descriptiveName: 'MCC Agencia', manager: true } }] }];
});
on(/customers\/222\/googleAds:searchStream/, [{ results: [{ customer: { id: '222', descriptiveName: 'Geocentra Ads', manager: false, currencyCode: 'MXN' } }] }]);
on(/customers\/333\/googleAds:searchStream/, (u, init) => {
  const q = JSON.parse(init.body).query;
  if (q.includes('FROM campaign')) return [{ results: [{ campaign: { name: 'Search' }, metrics: { costMicros: '2500000000', impressions: '10000', clicks: '500', conversions: 20, ctr: 0.05 } }] }];
  return [{ results: [{ segments: { month: `${nowKey}-01` }, metrics: { costMicros: '2500000000', impressions: '10000', clicks: '500', conversions: 20 } }] }];
});
const ga = byId.google_ads;
const gurl = ga.authorizeUrl({ state: 'S', redirectUri: 'https://app/cb', codeChallenge: 'CH' });
ok(gurl.includes('access_type=offline') && gurl.includes('code_challenge=CH') && gurl.includes('adwords'), 'URL con acceso offline + PKCE');
const gfin = await ga.finalize(await ga.exchangeCode({ code: 'c', redirectUri: 'x', codeVerifier: 'v' }));
const mccChild = gfin.assets.find(a => a.id === '333');
ok(mccChild && mccChild.loginCustomerId === '111' && gfin.assets.some(a => a.id === '222'), 'Lista cuentas directas y las administradas por MCC');
const devHeaderSent = calls.some(c => c.u.includes('listAccessibleCustomers') && c.init.headers['developer-token'] === 'dev');
ok(devHeaderSent, 'Envía developer-token');
mccChild.selected = true;
const gs = await ga.sync({ assets: [mccChild] }, gfin.tokens, { months });
ok(gs.ads[0].spend === 2500 && gs.ads[0].cpr === 125 && gs.monthly.google_ads[nowKey].spend === 2500, 'Convierte micros a pesos y calcula CPA');
ok(calls.some(c => c.u.includes('customers/333') && c.init.headers['login-customer-id'] === '111'), 'Usa login-customer-id del MCC');
ok((await ga.refresh(gfin.tokens)).tokens.refresh_token === 'GRT', 'Refresh conserva el refresh_token');

on(/youtube\/v3\/channels/, { items: [{ id: 'UC1', snippet: { title: 'Canal Geo', thumbnails: {} }, statistics: { subscriberCount: '321' } }] });
on(/youtubeanalytics/, { columnHeaders: [{ name: 'month' }, { name: 'views' }, { name: 'estimatedMinutesWatched' }, { name: 'likes' }, { name: 'comments' }, { name: 'shares' }, { name: 'subscribersGained' }, { name: 'subscribersLost' }], rows: [[nowKey, 900, 1500, 30, 4, 2, 12, 2]] });
const yt = byId.youtube;
const yfin = await yt.finalize({ access_token: 'A', refresh_token: 'R', expires_in: 3600 });
const ys = await yt.sync({ assets: yfin.assets }, yfin.tokens, { months });
ok(ys.monthly.youtube[nowKey].views === 900 && ys.monthly.youtube[nowKey].newFollowers === 10 && ys.monthly.youtube[nowKey].followers === 321, 'YouTube: vistas, suscriptores netos y totales');

on(/analyticsadmin.*accountSummaries/, { accountSummaries: [{ displayName: 'Agencia', propertySummaries: [{ property: 'properties/555', displayName: 'geocentra.com' }] }] });
on(/properties\/555:runReport/, (u, init) => JSON.parse(init.body).dimensions.length === 1
  ? { rows: [{ dimensionValues: [{ value: nowKey.replace('-', '') }], metricValues: [{ value: '1000' }, { value: '700' }, { value: '400' }, { value: '25' }, { value: '600' }] }] }
  : { rows: [{ dimensionValues: [{ value: nowKey.replace('-', '') }, { value: 'Organic Social' }], metricValues: [{ value: '150' }, { value: '5' }] }] });
const g4 = byId.ga4;
const g4fin = await g4.finalize({ access_token: 'A', refresh_token: 'R', expires_in: 3600 });
ok(g4fin.assets[0].id === '555' && g4fin.assets[0].selected, 'GA4: detecta la propiedad');
const g4s = await g4.sync({ assets: g4fin.assets }, g4fin.tokens, { months });
ok(g4s.monthly.ga4[nowKey].sessions === 1000 && g4s.monthly.ga4[nowKey].keyEvents === 25 && g4s.monthly.ga4[nowKey].socialOrganic === 150, 'GA4: sesiones, eventos clave y tráfico desde redes');

console.log('\nLinkedIn');
on(/linkedin\.com\/oauth\/v2\/accessToken/, { access_token: 'LAT', expires_in: 5184000, refresh_token: 'LRT', refresh_token_expires_in: 31536000, scope: 'r_organization_social' });
on(/v2\/userinfo/, { sub: 'li1', name: 'Chris' });
on(/rest\/organizationAcls/, { elements: [{ organization: 'urn:li:organization:77' }] });
on(/rest\/organizations\/77/, { localizedName: 'Geocentra SA' });
on(/rest\/networkSizes/, { firstDegreeSize: 4321 });
on(/organizationalEntityShareStatistics/, { elements: [{ timeRange: { start: new Date(`${nowKey}-01T00:00:00Z`).getTime() }, totalShareStatistics: { impressionCount: 5000, uniqueImpressionsCount: 3000, clickCount: 80, likeCount: 60, commentCount: 5, shareCount: 3 } }] });
const li = byId.linkedin;
const lfin = await li.finalize(await li.exchangeCode({ code: 'c', redirectUri: 'x' }));
ok(lfin.assets[0].name === 'Geocentra SA' && lfin.refreshExpiresAt > Date.now(), 'Página de empresa y vencimiento del refresh token');
const ls = await li.sync({ assets: lfin.assets }, lfin.tokens, { months });
ok(ls.monthly.linkedin[nowKey].views === 5000 && ls.monthly.linkedin[nowKey].followers === 4321, 'Impresiones y seguidores');
ok(calls.some(c => c.u.includes('timeIntervals=(timeRange:(start:') && c.init.headers['LinkedIn-Version']), 'Usa formato Rest.li y cabecera de versión');

console.log('\nX');
on(/api\.x\.com\/2\/oauth2\/token/, { access_token: 'XAT', refresh_token: 'XRT', expires_in: 7200, scope: 'tweet.read offline.access' });
on(/api\.x\.com\/2\/users\/me/, { data: { id: '42', username: 'geocentra', public_metrics: { followers_count: 77 } } });
on(/api\.x\.com\/2\/users\/42\/tweets/, { data: [{ id: 't1', created_at: `${nowKey}-03T10:00:00Z`, public_metrics: { impression_count: 400, like_count: 10, reply_count: 2, retweet_count: 1, quote_count: 0 } }], meta: {} });
on(/api\.x\.com\/2\/tweets$/, { data: { id: 't9' } });
const xp = byId.x;
const xfin = await xp.finalize(await xp.exchangeCode({ code: 'c', redirectUri: 'x', codeVerifier: 'v' }));
ok(calls.some(c => c.u.includes('oauth2/token') && /^Basic /.test(c.init.headers.Authorization)), 'Autenticación Basic del cliente confidencial');
const xs = await xp.sync({ assets: xfin.assets }, xfin.tokens, { months });
ok(xs.monthly.x[nowKey].views === 400 && xs.monthly.x[nowKey].eng === 13 && xs.monthly.x[nowKey].followers === 77, 'Impresiones, interacciones y seguidores');
const xpub = await xp.publish({ assets: xfin.assets }, xfin.tokens, { copyOut: 'Hola', hashtags: '#test' });
ok(xpub.permalink === 'https://x.com/geocentra/status/t9', 'Publica y devuelve el enlace');

console.log('\nErrores');
on(/\/bad\/insights/, { error: { message: 'Error validating access token: Session has expired', code: 190 } }, 400);
const { request } = await import('../src/http.js');
try { await request('meta', 'https://graph.facebook.com/v26.0/bad/insights'); ok(false, 'debió fallar'); }
catch (e) { ok(e.needsReauth === true, 'Token expirado de Meta (190) → marca "Reconectar"'); }


console.log('\nWhatsApp con token permanente');
on(/\/555000\?fields=id%2Cname/, { id: '555000', name: 'Olivares WA' });
on(/\/555000\/phone_numbers/, { data: [{ id: 'ph1', display_phone_number: '+52 775 123 4567', verified_name: 'Suspensiones Olivares', quality_rating: 'GREEN' }] });
const wa = byId.whatsapp;
const wt = await wa.fromToken({ token: 'SYS_TOKEN', wabaId: '555000' });
ok(wt.assets.length === 1 && wt.assets[0].type === 'wa_phone' && wt.assets[0].parent === '555000' && wt.account.id === 'waba_555000', 'Lee la cuenta y sus números');
try { await wa.fromToken({ token: '', wabaId: '1' }); ok(false, 'debió fallar'); } catch (e) { ok(/Falta/.test(e.message), 'Pide token e ID si faltan'); }
on(/\/777000\?fields=id%2Cname/, { id: '777000', name: 'Sin número' });
on(/\/777000\/phone_numbers/, { data: [] });
try { await wa.fromToken({ token: 'T', wabaId: '777000' }); ok(false, 'debió fallar'); } catch (e) { ok(/no tiene números/.test(e.message), 'Avisa cuando la cuenta no tiene números en la nube'); }
calls.length = 0;
await wa.revoke({ connectedVia: 'oauth' }, { user: 'U' });
ok(calls.length === 2 && calls.every(c => /permissions\/whatsapp_business_/.test(c.u)) && !calls.some(c => /\/me\/permissions\?/.test(c.u)), 'Al quitar WhatsApp solo retira permisos de WhatsApp (no los de Facebook/Instagram)');

console.log('\nQuitar una marca no desconecta a las demás');
const store = await import('../src/db.js'); const eng = await import('../src/engine.js');
const dbx = store.get(); dbx.state = { clients: [{ id: 'cA', name: 'A' }, { id: 'cB', name: 'B' }] };
const { encrypt } = await import('../src/crypto.js');
dbx.connections = [
  { id: 'k1', clientId: 'cA', provider: 'meta', account: { id: 'fbU' }, tokens: encrypt({ user: 'U' }), assets: [] },
  { id: 'k2', clientId: 'cB', provider: 'meta', account: { id: 'fbU' }, tokens: encrypt({ user: 'U' }), assets: [] },
  { id: 'k3', clientId: 'cBorrado', provider: 'meta', account: { id: 'fbU' }, tokens: encrypt({ user: 'U' }), assets: [] },
];
dbx.metrics = { cBorrado: { k3: {} } }; dbx.ads = {};
calls.length = 0;
await eng.removeConnection('k1');
ok(!calls.some(c => /permissions/.test(c.u)) && dbx.connections.some(c => c.id === 'k2'), 'No se retiran permisos en Meta mientras otra marca use la misma cuenta');
ok(eng.cleanOrphanConnections() === 1 && !dbx.connections.some(c => c.id === 'k3') && !dbx.metrics.cBorrado, 'Se limpian conexiones de clientes borrados');

console.log('\nColaboradores e historias');
{
  const form = (c) => Object.fromEntries(new URLSearchParams(String(c.init.body || '')));
  const run = async (post) => { calls.length = 0; return meta.publish({ assets: fin.assets }, fin.tokens, { copyOut: 'Hola', hashtags: '', ...post }); };
  const vid = 'https://app/files/v.mp4', img = 'https://app/files/a.jpg';
  on(/\/p1\/video_reels/, (u, i) => String(i.body).includes('start') ? { video_id: 'v77', upload_url: 'https://rupload.facebook.com/video-upload/v26.0/v77' } : { success: true });
  on(/\/p1\/video_stories/, (u, i) => String(i.body).includes('start') ? { video_id: 'v88', upload_url: 'https://rupload.facebook.com/video-upload/v26.0/v88' } : { success: true, post_id: 's88' });
  on(/video-upload\/v26\.0\/v(77|88)/, { success: true });
  on(/\/v(77|88)\?fields=status/, { status: { video_status: 'ready', publishing_phase: { status: 'complete' } } });
  on(/\/v77\/collaborators/, (u, i) => String(i.body).includes('999') ? { success: true } : { success: true });
  on(/\/marcaamiga\?fields=id/, { id: '55555', name: 'Marca Amiga' });
  on(/\/noexiste\?fields=id/, { error: { message: 'Requires pages_read_engagement or Page Public Content Access', code: 100 } }, 400);
  on(/\/p1\/photos/, { id: 'ph1', post_id: 'p1_1' }); on(/\/p1\/photo_stories/, { success: true, post_id: 's1' });
  on(/\/ig1\/media_publish/, { id: 'igm' }); on(/\/ig1\/media(\?|$)/, { id: 'cont1' }); on(/\/cont1\?/, { status_code: 'FINISHED' }); on(/\/igm\?/, { permalink: 'https://instagram.com/p/x' });
  on(/\/p1\/videos/, { id: 'normal' });

  let r = await run({ platform: 'Facebook', format: 'Reel / Snack 9:16', mediaUrl: vid, collabs: { Facebook: 'https://www.facebook.com/marcaamiga, 123456789, noexiste' } });
  const inv = calls.filter(c => /\/v77\/collaborators/.test(c.u)).map(c => form(c).target_id);
  const fi = calls.filter(c => /video_reels/.test(c.u)).map(form);
  ok(r.id === 'v77' && fi[0].upload_phase === 'start' && fi[1].video_state === 'PUBLISHED' && fi[1].description === 'Hola', 'Facebook: el Reel con colaboradores usa la API de Reels');
  ok(inv.join() === '55555,123456789', 'Facebook: invita por nombre de página o por ID');
  ok(/noexiste/.test(r.warning) && /ID numérico/.test(r.warning), 'Facebook: si no encuentra una página publica igual y avisa cuál faltó');
  ok(calls.find(c => /video-upload/.test(c.u)).init.headers.file_url === vid, 'Facebook: el video del Reel se sube desde su dirección');
  r = await run({ platform: 'Facebook', format: 'Reel / Snack 9:16', mediaUrl: vid });
  ok(r.id === 'normal' && !calls.some(c => /collaborators|video_reels/.test(c.u)), 'Facebook: sin colaboradores publica como siempre');
  r = await run({ platform: 'Facebook', format: 'Story 9:16', mediaUrl: img, collabs: { Facebook: 'marcaamiga' } });
  ok(r.id === 's1' && form(calls.find(c => /photo_stories/.test(c.u))).photo_id === 'ph1' && form(calls.find(c => /p1\/photos/.test(c.u))).published === 'false', 'Facebook: publica historias de imagen');
  r = await run({ platform: 'Facebook', format: 'Story 9:16', mediaUrl: vid });
  ok(r.id === 's88' && !calls.some(c => /collaborators/.test(c.u)), 'Facebook: publica historias de video');
  await run({ platform: 'Instagram', format: 'Post único / Imagen 4:5', mediaUrl: img, collabs: { Instagram: '@uno, https://instagram.com/dos/, tres, cuatro' } });
  const ig = calls.filter(c => /ig1\/media(\?|$)/.test(c.u)).map(form);
  ok(ig[0].collaborators === '["uno","dos","tres"]', 'Instagram: manda hasta 3 colaboradores');
  await run({ platform: 'Instagram', format: 'Carrusel 4:5', mediaUrl: `${img}\n${img}`, collabs: { Instagram: 'uno' } });
  const car = calls.filter(c => /ig1\/media(\?|$)/.test(c.u)).map(form);
  ok(car.length === 3 && !car[0].collaborators && car[2].collaborators === '["uno"]', 'Instagram: en carrusel la invitación va en la publicación, no en cada lámina');
  await run({ platform: 'Instagram', format: 'Story 9:16', mediaUrl: img, collabs: { Instagram: 'uno' } });
  ok(!calls.some(c => /collaborators/.test(String(c.init.body))), 'Instagram: en historias no manda colaboradores (Meta no los admite)');
  const { manualExtras } = await import('../src/posts.js');
  const st = { networks: ['Facebook', 'Instagram'], format: 'Story 9:16', storyLink: 'https://x.mx' };
  ok(manualExtras(st, 'Facebook')[0] === 'link' && manualExtras(st, 'Instagram')[0] === 'link' && !manualExtras({ ...st, extrasAuto: true }, 'Facebook').length && !manualExtras({ ...st, format: 'Reel / Snack 9:16' }, 'Facebook').length, 'El enlace de una historia se manda a publicación manual, salvo que se elija omitirlo');
}

console.log('\nErrores de subida de video');
on(/rupload\.facebook\.com/, { debug_info: { type: 'ProcessingFailedError', message: 'Video file is corrupt' } }, 400);
try { await request('meta', 'https://rupload.facebook.com/ig-api-upload/v26.0/1', { method: 'POST', body: Buffer.from('x') }); ok(false, 'debió fallar'); }
catch (e) { ok(/corrupt/.test(e.message), 'El error de Instagram dice el motivo (antes solo "HTTP 400")'); }

console.log('\nFoto de perfil, mejores horarios y bandeja');
{
  const { encrypt } = await import('../src/crypto.js'); const { avatarFile } = await import('../src/avatars.js');
  const { compute } = await import('../src/best-times.js'); const inbox = await import('../src/inbox.js');
  store.get().connections = [{ id: 'av', clientId: 'cAv', provider: 'meta', status: 'active', tokens: encrypt({ user: 'U', pages: { p9: 'P' } }), assets: [{ id: 'p9', type: 'fb_page', name: 'Pag', selected: true }, { id: 'ig9', type: 'ig_account', name: '@ig9', parent: 'p9', selected: true }] }];
  let photo = true;
  on(/\/ig9\?/, () => ({ profile_picture_url: 'https://cdn.test/foto.jpg' }));
  on(/cdn\.test\/foto/, () => (photo ? { x: 'y'.repeat(400) } : { x: 'z'.repeat(400) }));
  const file = await avatarFile('cAv'); const n1 = calls.filter(c => /cdn\.test/.test(c.u)).length;
  ok(file && fs.existsSync(file) && file.startsWith(process.env.DATA_DIR), 'Guarda su propia copia de la foto de perfil');
  await avatarFile('cAv'); ok(calls.filter(c => /cdn\.test/.test(c.u)).length === n1, 'No la vuelve a pedir mientras está vigente');
  fs.utimesSync(file, new Date(0), new Date(Date.now() - 4 * 86400000)); photo = false; await avatarFile('cAv');
  ok(/zzz/.test(fs.readFileSync(file, 'utf8')), 'A los 3 días la renueva');
  ok((await avatarFile('noExiste')) === null, 'Sin cuenta conectada no inventa foto');

  const g = compute({}); ok(g.basis.source === 'general' && g.slots.length === 6 && g.heat.length === 7 && g.heat.every(r => r.length === 24), 'Mejores horarios: sin datos usa la referencia general y lo dice');
  const posts = Array.from({ length: 12 }, (_, i) => ({ network: 'instagram', date: new Date(Date.UTC(2026, 10, 4 + 7 * (i % 4), i % 2 ? 22 : 15)).toISOString(), metrics: { reach: 100, eng: i % 2 ? 40 : 2 } }));
  const h = compute({ posts }); ok(h.basis.source === 'posts' && h.basis.posts === 12 && h.heat[2][16] / h.heat[2][9] > g.heat[2][16] / g.heat[2][9], 'Mejores horarios: sube la hora en la que al cliente le fue mejor');

  on(/\/p9\/conversations\?platform=messenger|\/p9\/conversations.*messenger/, () => ({ data: [{ id: 't1', updated_time: new Date().toISOString(), unread_count: 1, participants: { data: [{ id: 'u9', name: 'Ana' }, { id: 'p9', name: 'Pag' }] }, messages: { data: [{ id: 'm3', message: 'hola 3', created_time: new Date().toISOString(), from: { id: 'u9', name: 'Ana' } }] } }] }));
  on(/\/p9\/conversations/, { data: [] });
  on(/\/t1\?/, { messages: { data: [3, 2, 1].map(n => ({ id: 'm' + n, message: 'hola ' + n, created_time: new Date(Date.now() - (3 - n) * 1000).toISOString(), from: { id: 'u9', name: 'Ana' } })) } });
  const b1 = await inbox.inbox('cAv', 'messages'); const conv = () => calls.filter(c => /conversations/.test(c.u)).length; const k = conv();
  ok(b1.items.length === 1 && b1.items[0].partial && b1.items[0].messages.length === 1, 'Bandeja: la lista trae solo lo último de cada conversación');
  await inbox.inbox('cAv', 'messages'); ok(conv() === k, 'Bandeja: la segunda carga sale de la copia');
  const th = await inbox.thread('cAv', { id: 't1', accountId: 'p9', network: 'facebook' });
  ok(th.messages.map(m => m.text).join() === 'hola 1,hola 2,hola 3', 'Bandeja: al abrirla llega la conversación completa y en orden');
}

store.save(true); fs.rmSync(process.env.DATA_DIR, { recursive: true, force: true });
console.log(`\n${pass} correctas, ${fail} fallidas`);
process.exit(fail ? 1 : 0);
