// Prueba de punta a punta en modo demo: node test/e2e.js
// Levanta el servidor en un puerto libre con datos temporales y recorre todo el flujo.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 3900 + Math.floor(Math.random() * 90);
const B = `http://localhost:${PORT}`;
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'tsm-test-'));
let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  ✓', msg); } else { fail++; console.log('  ✗', msg); } };

// Imita a Google Docs: un documento compartido y otro privado (que manda a iniciar sesión)
const gd = http.createServer((q, w) => {
  if (q.url.startsWith('/document/d/docPublico')) { w.writeHead(200, { 'content-type': 'text/html', 'content-disposition': `attachment; filename="x.html"; filename*=UTF-8''Parrilla%20enero.html` }); return w.end(`<p>tab:${q.url.includes('tab=t.abc') ? 'si' : 'no'}</p>`); }
  w.writeHead(401); w.end('ServiceLogin');
}).listen(0); await new Promise(r => gd.once('listening', r));
const env = { ...process.env, PORT: String(PORT), PUBLIC_URL: B, DATA_DIR: DATA, APP_PASSWORD: 'secreto123', DEMO_MODE: 'true', SYNC_HOUR: '23', SCHEDULER_INTERVAL_SEC: '2', GDOCS_BASE: `http://localhost:${gd.address().port}` };
for (const k of ['META_APP_ID', 'META_APP_SECRET', 'TIKTOK_CLIENT_KEY', 'GOOGLE_CLIENT_ID', 'LINKEDIN_CLIENT_ID', 'X_CLIENT_ID', 'ENCRYPTION_KEY']) delete env[k];
const srv = spawn(process.execPath, ['server.js'], { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] });
let out = ''; srv.stdout.on('data', d => out += d); srv.stderr.on('data', d => out += d);

let cookie = '';
async function call(method, p, body, { raw = false, redirect = 'follow' } = {}) {
  const res = await fetch(B + p, { method, redirect, headers: { ...(cookie ? { cookie } : {}), ...(body && !raw ? { 'Content-Type': 'application/json' } : {}), ...(raw ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}) }, body: body ? (raw ? body : JSON.stringify(body)) : undefined });
  const sc = res.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
  const text = await res.text(); let json = null; try { json = JSON.parse(text); } catch { /* html */ }
  return { status: res.status, json, text, location: res.headers.get('location') };
}

async function connect(provider, clientId) {
  const start = await call('GET', `/oauth/start/${provider}?clientId=${clientId}&returnTo=/%23connections`, null, { redirect: 'manual' });
  const state = new URL(start.location, B).searchParams.get('state');
  const approve = await call('POST', '/oauth/demo/approve', `state=${state}&provider=${provider}&decision=allow`, { raw: true, redirect: 'manual' });
  const cb = await call('GET', new URL(approve.location, B).pathname + new URL(approve.location, B).search);
  return { state, cb, approveLocation: approve.location };
}

const wait = (ms) => new Promise(r => setTimeout(r, ms));
try {
  for (let i = 0; i < 40 && !out.includes('listo en'); i++) await wait(150);
  console.log('\nServidor:', B);

  console.log('\n1. Sesión');
  ok((await call('GET', '/api/state')).status === 401, 'API protegida sin sesión');
  ok((await call('POST', '/api/login', { password: 'mal' })).status === 401, 'Contraseña incorrecta rechazada');
  ok((await call('POST', '/api/login', { password: 'secreto123' })).status === 200 && cookie, 'Login correcto');

  console.log('\n2. Estado compartido');
  const st = { clients: [{ id: 'c1', name: 'Geocentra', parrilla: [] }, { id: 'c2', name: 'Mega Plast', parrilla: [] }], crmLeads: [], notifications: [] };
  const put1 = await call('PUT', '/api/state', { state: st, baseVersion: 0 });
  ok(put1.json?.version === 1, 'Guarda estado (versión 1)');
  const conflict = await call('PUT', '/api/state', { state: st, baseVersion: 0 });
  ok(conflict.status === 409 && conflict.json.state, 'Detecta conflicto de edición simultánea (409)');

  console.log('\n3. OAuth (todas las redes, modo demo)');
  for (const p of ['meta', 'whatsapp', 'tiktok', 'tiktok_ads', 'google_ads', 'youtube', 'ga4', 'linkedin', 'x']) {
    const r = await connect(p, 'c1');
    ok(r.cb.status === 200 && r.cb.text.includes('conectado'), `Conecta ${p}`);
  }
  const replay = await call('GET', '/oauth/callback/meta?code=demo_x&state=estado_falso');
  ok(replay.status === 400 && replay.text.includes('expiró'), 'Rechaza un state inválido (protección CSRF)');
  const denied = await (async () => {
    const start = await call('GET', '/oauth/start/meta?clientId=c2', null, { redirect: 'manual' });
    const state = new URL(start.location, B).searchParams.get('state');
    const a = await call('POST', '/oauth/demo/approve', `state=${state}&provider=meta&decision=deny`, { raw: true, redirect: 'manual' });
    return call('GET', new URL(a.location, B).pathname + new URL(a.location, B).search);
  })();
  ok(denied.status === 400 && denied.text.includes('cancel'), 'Maneja cuando el usuario cancela la autorización');

  await wait(800);
  const conns = (await call('GET', '/api/connections?clientId=c1')).json;
  ok(conns.length === 9, '9 conexiones guardadas para el cliente');
  ok(conns.every(c => !('tokens' in c)), 'La API nunca expone tokens');
  const dbRaw = fs.readFileSync(path.join(DATA, 'db.json'), 'utf8');
  ok(!dbRaw.includes('demo_at_') && /"tokens":"v1\./.test(dbRaw), 'Tokens cifrados en disco (AES-256-GCM)');

  console.log('\n4. Sincronización y reporte');
  const sync = await call('POST', '/api/clients/c1/sync');
  ok(sync.json.results.every(r => r.ok), 'Sincroniza las 9 conexiones sin errores');
  const A = sync.json.analytics;
  ok(A.monthly.length >= 1 && A.monthly.at(-1).fb && A.monthly.at(-1).ig, 'Reporte mensual con Facebook e Instagram');
  ok(['tiktok', 'youtube', 'linkedin', 'x', 'ga4', 'whatsapp', 'google_ads'].every(n => A.monthly.at(-1)[n]), 'Reporte incluye TikTok, YouTube, LinkedIn, X, GA4, WhatsApp y Google Ads');
  ok(A.ads.length === 10 && new Set(A.ads.map(a => a.platform)).size === 3, 'Campañas de Meta, Google y TikTok Ads');
  ok(A.totalFollowers > 0 && A.demographics.instagram, 'Seguidores totales y demografía');

  console.log('\n5. Renovación automática de tokens');
  const dbj = JSON.parse(fs.readFileSync(path.join(DATA, 'db.json'), 'utf8'));
  const tk = conns.find(c => c.provider === 'tiktok');
  ok(tk.expiresAt && tk.expiresAt - Date.now() < 4 * 60000, 'TikTok tiene token de corta duración');
  const syncTk = await call('POST', `/api/connections/${tk.id}/sync`);
  ok(syncTk.json.connection.lastRefreshAt, 'El token vencido se renovó solo antes de sincronizar');

  console.log('\n6. Selección de cuentas');
  const meta = conns.find(c => c.provider === 'meta');
  const sel = await call('PATCH', `/api/connections/${meta.id}/assets`, { selected: [] });
  ok(sel.json.status === 'needs_selection', 'Sin cuentas elegidas → pide elegir');
  const sel2 = await call('PATCH', `/api/connections/${meta.id}/assets`, { selected: ['demo_page', 'demo_ig'] });
  ok(sel2.json.status === 'active', 'Al elegir cuentas vuelve a activo');

  console.log('\n7. Link para el cliente');
  const inv = (await call('POST', '/api/clients/c2/invites', { days: 7 })).json;
  ok(inv.url.includes('/connect/'), 'Genera link de invitación');
  const savedCookie = cookie; cookie = '';
  const pub = await call('GET', '/api/public/invite/' + inv.token);
  ok(pub.status === 200 && pub.json.clientName === 'Mega Plast' && !JSON.stringify(pub.json).includes('demo_page'), 'El cliente ve solo su nombre y las redes (sin datos internos)');
  const s1 = await call('GET', `/oauth/start/instagram?invite=${inv.token}`, null, { redirect: 'manual' });
  ok(s1.status === 404, 'Proveedor inexistente rechazado');
  const s2 = await call('GET', `/oauth/start/meta?invite=${inv.token}`, null, { redirect: 'manual' });
  const state2 = new URL(s2.location, B).searchParams.get('state');
  const a2 = await call('POST', '/oauth/demo/approve', `state=${state2}&provider=meta&decision=allow`, { raw: true, redirect: 'manual' });
  const cb2 = await call('GET', new URL(a2.location, B).pathname + new URL(a2.location, B).search);
  ok(cb2.status === 200 && cb2.text.includes(`/connect/${inv.token}?connected=meta`), 'El cliente conecta su cuenta desde el link sin iniciar sesión');
  ok((await call('GET', '/api/state')).status === 401, 'El link de invitación no da acceso al panel');
  ok((await call('GET', '/oauth/start/meta?clientId=c1', null, { redirect: 'manual' })).location.includes('login'), 'Sin sesión no se puede iniciar OAuth para otro cliente');
  cookie = savedCookie;
  ok((await call('GET', '/api/connections?clientId=c2')).json.length === 1, 'La conexión quedó ligada al cliente correcto');

  console.log('\n8. Publicación');
  const cur = (await call('GET', '/api/state')).json;
  const now = new Date(Date.now() - 60000);
  const fmtLocal = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(now).reduce((o, p) => (o[p.type] = p.value, o), {});
  cur.state.clients[0].parrilla = [
    { id: 'p_due', date: `${fmtLocal.year}-${fmtLocal.month}-${fmtLocal.day}`, time: `${fmtLocal.hour}:${fmtLocal.minute}`, platform: 'Instagram', format: 'Post', status: 'programado', autoPublish: true, internalTitle: 'Post de prueba', copyOut: 'Hola', mediaUrl: 'https://example.com/a.jpg' },
    { id: 'p_future', date: '2099-01-01', time: '10:00', platform: 'Facebook', status: 'programado', autoPublish: true, internalTitle: 'Futuro' },
    { id: 'p_multi', date: `${fmtLocal.year}-${fmtLocal.month}-${fmtLocal.day}`, time: `${fmtLocal.hour}:${fmtLocal.minute}`, networks: ['Instagram', 'Facebook', 'YouTube'], platform: 'Instagram', format: 'Carrusel 4:5', copyOut: 'General', copies: { Facebook: 'Solo para FB' }, status: 'programado', autoPublish: true, internalTitle: 'Multi', mediaUrl: 'https://example.com/a.jpg\nhttps://example.com/b.jpg' },
    { id: 'p_draft', date: '2020-01-01', time: '10:00', platform: 'Facebook', status: 'borrador', autoPublish: true, internalTitle: 'Borrador' },
  ];
  ok((await call('PUT', '/api/state', { state: cur.state, baseVersion: cur.version })).status === 200, 'Guarda parrilla con un post programado');
  const manual = await call('POST', '/api/clients/c1/posts/p_manual/publish', { post: { id: 'p_manual', platform: 'X', internalTitle: 'Manual', copyOut: 'Hola X' } });
  ok(manual.json.X.status === 'published' && manual.json.X.demo, 'Publicar ahora (X) funciona');
  const noConn = await call('POST', '/api/clients/c2/posts/p9/publish', { post: { id: 'p9', platform: 'LinkedIn', internalTitle: 'x' } });
  ok(noConn.json.LinkedIn.status === 'failed' && /Conecta LinkedIn/.test(noConn.json.LinkedIn.error), 'Avisa si falta conectar la red para publicar');
  console.log('   (esperando al programador de publicaciones)');
  await wait(5000);
  const plog = (await call('GET', '/api/publish-log?clientId=c1')).json;
  ok(plog['p_due:Instagram']?.status === 'published', 'El programador publicó el post que ya tocaba');
  ok(plog['p_multi:Instagram']?.status === 'published' && plog['p_multi:Facebook']?.status === 'published' && plog['p_multi:YouTube']?.status === 'manual', 'Post multi-red: publica en cada red y marca las manuales');
  ok(!plog.p_future && !plog.p_draft, 'No publica posts futuros ni borradores');

  console.log('\n9. Avisos y salud');
  const h = (await call('GET', '/api/health')).json;
  ok(h.total === 10 && h.log.length > 0, 'Panel de salud con bitácora');
  const notifs = (await call('GET', '/api/notifications')).json;
  ok(notifs.some(n => /conectado/.test(n.text)) && notifs.some(n => /Publicado/.test(n.text)), 'Notificaciones de conexión y publicación');
  const del = await call('DELETE', `/api/connections/${conns.find(c => c.provider === 'x').id}`);
  ok(del.json.ok && (await call('GET', '/api/connections?clientId=c1')).json.length === 8, 'Desconectar elimina la conexión');

  console.log('\n11. Arte final y aprobación del cliente');
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
  const upRes = await fetch(`${B}/api/uploads?clientId=c1&name=arte%20final.png`, { method: 'POST', headers: { cookie, 'Content-Type': 'image/png' }, body: png });
  const up = await upRes.json();
  ok(upRes.status === 200 && up.url.startsWith('/files/f_') && up.publicUrl.startsWith(B), 'Sube el arte final y devuelve link público');
  const fileRes = await fetch(B + up.url);
  ok(fileRes.status === 200 && fileRes.headers.get('content-type') === 'image/png', 'El arte se puede ver sin sesión (link imposible de adivinar)');
  ok((await fetch(B + '/files/../db.json')).status === 404 && (await fetch(B + '/files/f_noexiste.png')).status === 404, 'No permite leer otros archivos del servidor');
  const st2 = (await call('GET', '/api/state')).json;
  st2.state.clients[0].parrilla.push(
    { id: 'p_rev1', date: '2099-11-03', time: '10:00', platform: 'Instagram', format: 'Carrusel 4:5', status: 'borrador', internalTitle: 'Carrusel de prueba', copyOut: 'Texto <script>alert(1)</script>', hashtags: '#prueba', assets: [{ id: up.id, url: up.url, type: 'image/png', name: 'arte final.png' }] },
    { id: 'p_rev2', date: '2099-11-05', time: '12:00', platform: 'Facebook', format: 'Post único / Imagen 4:5', status: 'borrador', internalTitle: 'Post 2', copyOut: 'Hola' },
    { id: 'p_otro', date: '2099-12-01', platform: 'Facebook', status: 'borrador', internalTitle: 'De otro mes' });
  const vBefore = (await call('PUT', '/api/state', { state: st2.state, baseVersion: st2.version })).json.version;
  const rshare = (await call('POST', '/api/clients/c1/shares', { type: 'review', scope: { month: '2099-11' }, title: 'Parrilla de noviembre' })).json;
  ok(rshare.url.includes('/r/'), 'Genera link de aprobación de la parrilla del mes');
  const keep = cookie; cookie = '';
  const rv = (await call('GET', '/api/public/share/' + rshare.token)).json;
  ok(rv.posts.length === 2 && rv.posts.every(p => p.id !== 'p_otro'), 'El cliente ve solo los posts de ese mes');
  ok(rv.posts[0].assets[0].url === up.url && !('mediaUrl' in rv.posts[0]), 'Ve el arte y no datos internos');
  const noName = await call('POST', `/api/public/share/${rshare.token}/review`, { postId: 'p_rev2', decision: 'ajuste', text: '' });
  ok(noName.status === 400, 'Pedir cambios exige escribir qué cambiar');
  const ajuste = await call('POST', `/api/public/share/${rshare.token}/review`, { postId: 'p_rev2', decision: 'ajuste', text: 'Cambiar el color del fondo', name: 'Laura' });
  ok(ajuste.json.post.review.status === 'ajuste' && ajuste.json.post.comments[0].author === 'Laura', 'El cliente pide cambios con comentario');
  const aprob = await call('POST', `/api/public/share/${rshare.token}/review`, { postId: 'p_rev1', decision: 'aprobado', name: 'Laura' });
  ok(aprob.json.post.review.status === 'aprobado', 'El cliente aprueba un post');
  const outside = await call('POST', `/api/public/share/${rshare.token}/review`, { postId: 'p_otro', decision: 'aprobado', name: 'X' });
  ok(outside.status === 404, 'No puede aprobar posts fuera de su link');
  const pshare = (await call('GET', '/api/public/share/' + rshare.token.slice(0, -2) + 'xx'));
  ok(pshare.status === 404, 'Link alterado no funciona');
  cookie = keep;
  // El equipo guarda con una versión vieja: se fusiona sin perder lo del cliente
  st2.state.clients[0].parrilla.find(p => p.id === 'p_rev2').copyOut = 'Hola (editado por el equipo)';
  const merged = await call('PUT', '/api/state', { state: st2.state, baseVersion: vBefore });
  ok(merged.status === 200 && merged.json.mergedOps.length === 2, 'Guardar del equipo se fusiona con lo que hizo el cliente (sin conflicto)');
  const after = (await call('GET', '/api/state')).json.state.clients[0].parrilla;
  const r2 = after.find(p => p.id === 'p_rev2');
  ok(r2.copyOut.includes('editado') && r2.review.status === 'ajuste' && r2.status === 'ajuste' && r2.clientComments.length === 1, 'Se conservan la edición del equipo y el comentario del cliente');
  ok(after.find(p => p.id === 'p_rev1').status === 'aprobado', 'El post aprobado queda en estado aprobado');
  ok((await call('GET', '/api/notifications')).json.some(n => /Laura .* pidió cambios/.test(n.text)), 'Notificación al equipo cuando el cliente responde');

  console.log('\n12. Núcleo de marca: el cliente completa lo que falta');
  const bshare = (await call('POST', '/api/clients/c1/shares', { type: 'brief' })).json;
  cookie = '';
  const bp = (await call('GET', '/api/public/share/' + bshare.token)).json;
  ok(bp.fields.length === 15 && bp.fields.every(f => !f.filled), 'El cliente ve las preguntas pendientes');
  const bres = await call('POST', `/api/public/share/${bshare.token}/brief`, { answers: { tone: 'Cercano y técnico', hack: 'x' }, name: 'Laura' });
  ok(bres.status === 200 && bres.json.fields.find(f => f.key === 'tone').filled && !bres.json.fields.some(f => f.key === 'hack'), 'Guarda respuestas válidas e ignora campos inventados');
  cookie = keep;
  ok((await call('GET', '/api/state')).json.state.clients[0].strategy.tone === 'Cercano y técnico', 'La respuesta aparece en el Núcleo de Marca');

  console.log('\n13. Reporte al cliente con métricas elegidas');
  const cat = (await call('GET', '/api/catalog')).json;
  ok(cat.paid.some(p => p[0] === 'thruplays') && cat.objectives.OUTCOME_TRAFFIC[1] === 'link_clicks', 'Catálogo con métricas de pauta y objetivos');
  await call('POST', '/api/clients/c1/sync');
  const full = (await call('GET', '/api/clients/c1/analytics')).json;
  const traffic = full.ads.find(a => a.objective === 'OUTCOME_TRAFFIC');
  ok(traffic && traffic.metrics.link_clicks > 0 && traffic.metrics.thruplays >= 0, 'Campañas traen objetivo y todas sus métricas');
  const s3 = (await call('GET', '/api/state')).json;
  const key = `${traffic.platform}:${traffic.campaignId}`;
  const awareness = full.ads.find(a => a.objective === 'OUTCOME_AWARENESS');
  s3.state.clients[0].report = { period: '3', notes: 'Buen mes', organic: { instagram: ['followers', 'saves'], facebook: [] }, paidColumns: ['spend', 'result', 'cost_per_result'],
    campaigns: { [key]: { result: 'landing_page_views' }, [`${awareness.platform}:${awareness.campaignId}`]: { include: false } } };
  await call('PUT', '/api/state', { state: s3.state, baseVersion: s3.version });
  const repShare = (await call('POST', '/api/clients/c1/shares', { type: 'report' })).json;
  cookie = '';
  const rep = (await call('GET', '/api/public/share/' + repShare.token)).json;
  const ig = rep.organic.find(o => o.network === 'instagram');
  ok(ig && ig.metrics.map(m => m.key).join() === 'followers,saves' && !rep.organic.some(o => o.network === 'facebook'), 'Orgánico: solo las métricas elegidas (Facebook oculto)');
  ok(!JSON.stringify(rep).includes('"reach"') || !ig.rows.some(r => 'reach' in r.values), 'Las métricas no elegidas no salen del servidor');
  const tr = rep.paid.campaigns.find(c => c.campaign === traffic.campaign);
  ok(tr && tr.resultLabel === 'Visitas a la página de destino' && tr.values.result === traffic.metrics.landing_page_views, 'Pauta: el resultado se mide con la métrica elegida para esa campaña');
  ok(!rep.paid.campaigns.some(c => c.campaign === awareness.campaign), 'Campaña excluida no aparece');
  ok(rep.paid.columns.map(c => c.key).join() === 'spend,result,cost_per_result' && rep.notes === 'Buen mes', 'Columnas y conclusiones elegidas');
  const lead = rep.paid.campaigns.find(c => /potenciales/.test(c.objective));
  ok(lead && lead.resultLabel === 'Clientes potenciales (leads)', 'Sin elección, usa la métrica del objetivo (leads para campañas de clientes potenciales)');
  for (const p of ['/r/' + rshare.token, '/reporte/' + repShare.token, '/brief/' + bshare.token]) ok((await call('GET', p)).status === 200, `Página pública ${p.split('/')[1]}`);
  cookie = keep;

  console.log('\n14. Presentaciones (reportes en slides) y anuncios por creativo');
  const today = new Date(); const iso = (d) => d.toISOString().slice(0, 10);
  const since30 = iso(new Date(today.getTime() - 29 * 86400000)), untilT = iso(today);
  const soc = await call('POST', '/api/clients/c1/reports', { type: 'social', since: since30, until: untilT });
  ok(soc.status === 200 && soc.json.slides.length >= 10, 'Crea reporte social en slides con rango libre');
  const kinds = soc.json.slides.map(x => x.kind);
  ok(['cover', 'kpis', 'top_posts', 'evolution', 'platforms', 'content_types', 'best_times', 'vs_previous', 'insights', 'conclusion'].every(k => kinds.includes(k)), 'Incluye KPIs, mejores publicaciones, evolución, plataformas, tipos, horarios, vs periodo anterior, insights y conclusión');
  ok(soc.json.data.current.posts.length > 0 && soc.json.data.current.posts.every(x => x.network && x.date), 'Trae publicaciones individuales para "mejores publicaciones"');
  ok(Object.keys(soc.json.data.previous.totals).length > 0 && soc.json.data.previousRange.until < since30, 'Calcula el periodo anterior equivalente');
  ok(soc.json.data.insights.length > 0, 'Genera insights automáticos');
  const bad = await call('POST', '/api/clients/c1/reports', { type: 'social', since: untilT, until: since30 });
  ok(bad.status === 400, 'Rechaza un rango de fechas al revés');
  const adsR = await call('POST', '/api/clients/c1/reports', { type: 'ads', since: since30, until: untilT });
  ok(adsR.status === 200 && ['top_ads', 'funnel', 'spend_trend', 'campaigns', 'ads_vs_previous'].every(k => adsR.json.slides.some(x => x.kind === k)), 'Reporte de Ads: top anuncios, embudo, tendencia, campañas y comparativa');
  ok(adsR.json.data.current.ads.length > 0 && adsR.json.data.current.ads.every(a => a.metrics && 'spend' in a.metrics), 'Anuncios con sus métricas');
  const parr = await call('POST', '/api/clients/c1/reports', { type: 'parrilla', since: '2099-11-01', until: '2099-11-30' });
  const postSlides = parr.json.slides.filter(x => x.kind === 'post');
  ok(parr.status === 200 && postSlides.length === 2 && parr.json.slides.some(x => x.kind === 'feed_preview'), 'Parrilla semanal: un slide por post y vista previa del feed');
  const deckList = (await call('GET', '/api/clients/c1/reports')).json;
  ok(deckList.length === 3 && deckList.every(r => !('data' in r)), 'Galería de presentaciones (sin datos pesados)');
  const edited = soc.json.slides.map((x, i) => (i === 2 ? { ...x, hidden: true } : x)); edited.splice(1, 0, edited.splice(3, 1)[0]);
  const patched = await call('PATCH', `/api/reports/${soc.json.id}`, { slides: edited, name: 'Reporte editado', theme: 'oscuro' });
  ok(patched.status === 200 && patched.json.name === 'Reporte editado' && patched.json.slides.filter(x => x.hidden).length === 1 && patched.json.theme === 'oscuro' && patched.json.slides[1].id === soc.json.slides[3].id, 'Editar: renombrar, ocultar y reordenar slides, cambiar tema');
  const ref = await call('POST', `/api/reports/${soc.json.id}/refresh`);
  ok(ref.status === 200 && ref.json.slides.length === patched.json.slides.length && ref.json.name === 'Reporte editado', 'Actualizar datos conserva las ediciones');
  const ar = (await call('GET', `/api/clients/c1/ads-range?since=${since30}&until=${untilT}`)).json;
  ok(ar.ads.length > 0 && ar.ads.every(a => a.name && a.status && a.metrics && 'thumb' in a && a.objective), 'Pestaña Anuncios: cada anuncio con nombre, estado, creativo y métricas');
  const dshare = (await call('POST', '/api/clients/c1/shares', { type: 'deck', scope: { reportId: parr.json.id } })).json;
  ok(dshare.url.includes('/p/'), 'Link para presentar la parrilla al cliente');
  cookie = '';
  const pubDeck = (await call('GET', '/api/public/share/' + dshare.token)).json;
  ok(pubDeck.slides.length === parr.json.slides.length && pubDeck.posts, 'El cliente ve la presentación');
  const slidePost = postSlides[1];
  ok((await call('POST', `/api/public/share/${dshare.token}/feedback`, { slideId: slidePost.id, emoji: '💩' })).status === 400, 'Solo reacciones permitidas');
  ok((await call('POST', `/api/public/share/${dshare.token}/feedback`, { slideId: slidePost.id, emoji: '🔥', name: 'Laura' })).status === 200, 'El cliente reacciona con emoji');
  const dec = await call('POST', `/api/public/share/${dshare.token}/feedback`, { slideId: slidePost.id, decision: 'aprobado', name: 'Laura' });
  ok(dec.status === 200 && dec.json.post.review.status === 'aprobado', 'Aprueba un post desde la presentación');
  cookie = keep;
  const stx = (await call('GET', '/api/state')).json.state.clients[0].parrilla.find(x => x.id === slidePost.postId);
  ok(stx.review?.status === 'aprobado', 'La aprobación llega a la parrilla');
  ok((await call('GET', '/p/' + dshare.token)).status === 200, 'Página pública de la presentación');
  await call('DELETE', `/api/reports/${adsR.json.id}`);
  ok((await call('GET', '/api/clients/c1/reports')).json.length === 2, 'Eliminar presentación');

  console.log('\n15. Todas las métricas, top publicaciones y slides personalizadas');
  const ex = await call('GET', `/api/clients/c1/explore?since=${since30}&until=${untilT}`);
  const secs = ex.json?.sections || [];
  const fbSec = secs.find(x => x.network === 'facebook'), igSec = secs.find(x => x.network === 'instagram'), adSec = secs.find(x => x.network === 'meta_ads');
  ok(ex.status === 200 && fbSec?.metrics.length >= 25 && igSec?.metrics.length >= 15, 'Explorador: decenas de métricas de Facebook e Instagram');
  ok(fbSec.metrics.some(m => m.status === 'unavailable' && m.error), 'Las métricas retiradas por Meta se marcan como no disponibles (no rompen)');
  ok(adSec?.metrics.some(m => m.key.startsWith('actions.')) && adSec.metrics.some(m => m.key.startsWith('cost_per_action_type.')), 'Meta Ads: cada tipo de acción y su costo como métrica propia');
  ok(ex.json.posts.length > 5 && ex.json.posts.every(p => p.metrics && 'permalink' in p && p.date) && ex.json.postLabels.reach, 'Publicaciones con todas sus métricas y su link');
  ok(ex.json.campaigns.length > 0 && ex.json.ads.length > 0 && ex.json.adsLabels['actions.link_click'], 'Desglose por campaña y por anuncio con nombres legibles');
  ok((await call('GET', `/api/clients/c1/explore?since=${untilT}&until=${since30}`)).status === 400, 'Explorador rechaza rango invertido');
  const styled = await call('POST', '/api/clients/c1/reports', { type: 'social', since: since30, until: untilT, style: { accent: '#ff0066', font: 'poppins', logo: 'javascript:alert(1)', coverImage: '/files/f_abc123.png', footer: 'Confidencial' } });
  ok(styled.json?.style?.accent === '#ff0066' && styled.json.style.font === 'poppins' && !styled.json.style.logo && styled.json.style.coverImage === '/files/f_abc123.png', 'Estilo propio de la presentación (y se descartan URLs peligrosas)');
  const sl = [...styled.json.slides]; sl.splice(1, 0, { id: 's_kpi', kind: 'custom_kpis', title: 'Lo que importa', hidden: false, metrics: ['facebook.page_media_view', 'instagram.saves', 'meta_ads.actions.lead'] }, { id: 's_txt', kind: 'text_image', title: 'Nuestra estrategia', text: 'Texto **libre**', image: '/files/f_abc123.png', layout: 'left', hidden: false });
  await call('PATCH', `/api/reports/${styled.json.id}`, { slides: sl });
  const cm = await call('POST', `/api/reports/${styled.json.id}/custom-metrics`, { ids: ['facebook.page_media_view', 'instagram.saves', 'meta_ads.actions.lead'] });
  const cv = cm.json?.data?.custom || {};
  ok(cm.status === 200 && cv['facebook.page_media_view']?.value > 0 && 'prev' in cv['instagram.saves'] && cv['meta_ads.actions.lead']?.label.includes('Clientes potenciales'), 'Slide de métricas elegidas: valor y periodo anterior');
  const refS = await call('POST', `/api/reports/${styled.json.id}/refresh`);
  ok(refS.json?.data?.custom?.['instagram.saves'] && refS.json.slides.some(x => x.kind === 'text_image'), 'Actualizar datos recalcula las métricas elegidas y conserva slides libres');
  const shS = (await call('POST', '/api/clients/c1/shares', { type: 'deck', scope: { reportId: styled.json.id } })).json;
  const k2 = cookie; cookie = '';
  const pubS = (await call('GET', '/api/public/share/' + shS.token)).json;
  ok(pubS.style?.accent === '#ff0066' && pubS.custom?.['facebook.page_media_view'] && pubS.slides.some(x => x.kind === 'custom_kpis'), 'El cliente ve el diseño personalizado y las métricas elegidas');
  cookie = k2;

  console.log('\n16. Conexión rápida');
  const st16 = (await call('GET', '/api/state')).json;
  st16.state.clients.push({ id: 'c3', name: 'Panadería Lupita', parrilla: [] });
  await call('PUT', '/api/state', { state: st16.state, baseVersion: st16.version });
  const auth = (await call('GET', '/api/authorized-accounts')).json;
  const metaAuth = auth.find(a => a.provider === 'meta');
  ok(metaAuth && metaAuth.assets.length >= 3 && metaAuth.clients.length >= 1, 'Lista las cuentas ya autorizadas para reutilizarlas');
  const reuse = await call('POST', '/api/clients/c3/connections/reuse', { fromConnectionId: metaAuth.id, selected: ['demo_page', 'demo_ig'] });
  ok(reuse.status === 200 && reuse.json.clientId === 'c3' && reuse.json.status === 'active' && reuse.json.assets.filter(a => a.selected).length === 2 && !('tokens' in reuse.json), 'Conecta otro cliente sin volver a iniciar sesión');
  const asg = await call('POST', `/api/connections/${metaAuth.id}/assign`, { assignments: { act_demo: 'c3' } });
  ok(asg.status === 200 && asg.json[0].assets.filter(a => a.selected).map(a => a.id).join() === 'act_demo', 'Asignación rápida de cuentas a clientes');
  const pop = await call('GET', '/oauth/start/tiktok?clientId=c3&popup=1', null, { redirect: 'manual' });
  const pst = new URL(pop.location, B).searchParams.get('state');
  const pap = await call('POST', '/oauth/demo/approve', `state=${pst}&provider=tiktok&decision=allow`, { raw: true, redirect: 'manual' });
  const pcb = await call('GET', new URL(pap.location, B).pathname + new URL(pap.location, B).search);
  ok(pcb.status === 200 && pcb.text.includes('postMessage') && pcb.text.includes('nuwek-oauth'), 'Conectar en ventana emergente avisa al panel y se cierra sola');
  const { nameScore } = await import('../src/engine.js').catch(() => ({}));
  if (nameScore) ok(nameScore('Panadería Lupita Oficial', 'Panaderia Lupita') >= 0.6 && nameScore('Geocentra', 'Panadería Lupita') < 0.6, 'Reconoce la página que coincide con el nombre del cliente');

  console.log('\n17. App instalable y respaldo');
  const man = await call('GET', '/manifest.webmanifest');
  ok(man.status === 200 && man.json?.display === 'standalone' && man.json.icons.length >= 2, 'Manifiesto para instalar como app');
  ok((await call('GET', '/sw.js')).status === 200 && (await call('GET', '/icons/icon-512.png')).status === 200, 'Service worker e íconos');
  const bk = await call('GET', '/api/admin/backup');
  ok(bk.status === 200 && bk.json?.format === 'tsm-backup' && bk.json.db.state.clients.length >= 3 && !('connections' in bk.json.db) && !bk.text.includes('"tokens"'), 'Respaldo descargable sin tokens');
  const mod = JSON.parse(bk.text); mod.db.state.clients[0].name = 'Geocentra (restaurado)';
  const rs = await fetch(B + '/api/admin/restore', { method: 'POST', headers: { cookie, 'Content-Type': 'application/json' }, body: JSON.stringify(mod) });
  ok(rs.status === 200 && (await call('GET', '/api/state')).json.state.clients[0].name === 'Geocentra (restaurado)', 'Restaurar respaldo');
  ok((await call('GET', '/api/connections?clientId=c1')).json.length > 0, 'Restaurar conserva las conexiones existentes');
  const badR = await fetch(B + '/api/admin/restore', { method: 'POST', headers: { cookie, 'Content-Type': 'application/json' }, body: '{"hola":1}' });
  ok(badR.status === 400, 'Rechaza archivos que no son respaldo');

  console.log('\n18. Ajustes desde el panel (sin editar .env)');
  const sg = await call('GET', '/api/settings');
  ok(sg.status === 200 && sg.json.fields.find(f => f.key === 'APP_PASSWORD').value.startsWith('•') && sg.json.redirectUris.meta.endsWith('/oauth/callback/meta'), 'Muestra ajustes sin revelar secretos y la URI para cada app');
  ok((await call('PUT', '/api/settings', { values: { APP_PASSWORD: 'corta' } })).status === 400, 'Rechaza contraseñas cortas');
  ok((await call('PUT', '/api/settings', { values: { PUBLIC_URL: 'mi panel' } })).status === 400, 'Rechaza direcciones mal escritas');
  const sp = await call('PUT', '/api/settings', { values: { META_APP_ID: '123456', META_APP_SECRET: 'supersecreta99' } });
  ok(sp.status === 200 && sp.json.changed.includes('META_APP_SECRET') && sp.json.fields.find(f => f.key === 'META_APP_SECRET').value === '••••••ta99', 'Guarda las llaves de Meta (enmascaradas)');
  const pv = (await call('GET', '/api/providers')).json.find(p => p.id === 'meta');
  ok(pv.configured && !pv.demo, 'Meta deja el modo demo al instante, sin reiniciar');
  ok(!fs.readFileSync(path.join(DATA, 'settings.json'), 'utf8').includes('supersecreta99'), 'La clave secreta se guarda cifrada');
  const keepMasked = await call('PUT', '/api/settings', { values: { META_APP_SECRET: '••••••ta99' } });
  ok(keepMasked.json.changed.length === 0, 'Reenviar el valor enmascarado no lo borra');
  const np = await call('PUT', '/api/settings', { values: { APP_PASSWORD: 'nuevaClave2026' } });
  ok(np.status === 200 && /nuwek_session=/.test(cookie), 'Cambiar contraseña mantiene la sesión de quien la cambió');
  const k3 = cookie; cookie = '';
  ok((await call('POST', '/api/login', { password: 'secreto123' })).status === 401 && (await call('POST', '/api/login', { password: 'nuevaClave2026' })).status === 200, 'La nueva contraseña aplica de inmediato');
  cookie = k3;
  await call('PUT', '/api/settings', { values: { META_APP_ID: '', META_APP_SECRET: '', APP_PASSWORD: '' } });
  ok((await call('GET', '/api/providers')).json.find(p => p.id === 'meta').demo, 'Quitar llaves regresa a lo del .env (modo demo)');

  console.log('\n19. Bandeja: comentarios y mensajes');
  const ibc = await call('GET', '/api/clients/c1/inbox?kind=comments');
  ok(ibc.status === 200 && ibc.json.items.length >= 3 && ibc.json.items.every(x => x.kind === 'comment' && x.author && x.post), 'Lista comentarios de Facebook e Instagram con su publicación');
  const pend = ibc.json.items.find(x => !x.answered);
  const ibRep = await call('POST', '/api/clients/c1/inbox/reply', { kind: 'comment', network: pend.network, id: pend.id, accountId: pend.accountId, text: '¡Sí! Te mandamos info por DM 🙌' });
  ok(ibRep.status === 200 && (await call('GET', '/api/clients/c1/inbox?kind=comments')).json.items.find(x => x.id === pend.id).answered, 'Responde un comentario y queda marcado como respondido');
  ok((await call('POST', '/api/clients/c1/inbox/reply', { kind: 'comment', network: pend.network, id: pend.id, accountId: pend.accountId, text: '  ' })).status === 400, 'No envía respuestas vacías');
  const spam = ibc.json.items.find(x => /seguidores/i.test(x.text));
  ok((await call('POST', '/api/clients/c1/inbox/hide', { network: spam.network, id: spam.id, accountId: spam.accountId, hidden: true })).status === 200 && (await call('GET', '/api/clients/c1/inbox?kind=comments')).json.items.find(x => x.id === spam.id).hidden, 'Oculta un comentario (spam)');
  const ibm = (await call('GET', '/api/clients/c1/inbox?kind=messages')).json;
  const th = ibm.items.find(x => !x.answered);
  ok(ibm.items.length >= 2 && th.messages.length && th.recipientId, 'Lista conversaciones de Messenger e Instagram');
  ok((await call('POST', '/api/clients/c1/inbox/reply', { kind: 'message', network: th.network, id: th.id, accountId: th.accountId, recipientId: th.recipientId, text: 'Claro, ¿para qué fecha?' })).status === 200, 'Responde un mensaje directo');

  console.log('\n20. Métricas calculadas y datos propios en reportes');
  const st20 = (await call('GET', '/api/state')).json;
  st20.state.clients.find(x => x.id === 'c1').calcMetrics = [{ id: 'er_ig', label: 'Engagement rate Instagram', unit: 'pct', formula: '{instagram.total_interactions} / {instagram.reach} * 100' }, { id: 'var_alc', label: 'Variación del alcance IG', unit: 'pct', formula: '({instagram.reach} - {prev:instagram.reach}) / {prev:instagram.reach} * 100' }, { id: 'malo', label: 'Mala', unit: 'n', formula: 'alert(1) + {instagram.reach}' }];
  await call('PUT', '/api/state', { state: st20.state, baseVersion: st20.version });
  const ex20 = (await call('GET', `/api/clients/c1/explore?since=${since30}&until=${untilT}&fresh=1`)).json;
  const calcSec = ex20.sections.find(x => x.network === 'calc');
  const igSec20 = ex20.sections.find(x => x.network === 'instagram'); const gv = (k) => igSec20.metrics.find(m => m.key === k).value;
  ok(calcSec && Math.abs(calcSec.metrics.find(m => m.key === 'er_ig').value - Math.round(gv('total_interactions') / gv('reach') * 10000) / 100) < 0.02, 'Calcula el engagement rate con la fórmula de la agencia');
  ok(!calcSec.metrics.some(m => m.key === 'malo'), 'Ignora fórmulas con código no permitido');
  ok(calcSec.metrics.find(m => m.key === 'var_alc').status === 'unavailable', 'Las fórmulas con periodo anterior se dejan para las presentaciones');
  const d20 = (await call('POST', '/api/clients/c1/reports', { type: 'social', since: since30, until: untilT })).json;
  const sl20 = [...d20.slides]; sl20.splice(1, 0, { id: 's_c1', kind: 'custom_kpis', title: 'KPIs', hidden: false, metrics: ['calc.er_ig', 'calc.var_alc', 'manual.ventas'], manual: { 'manual.ventas': { label: 'Ventas por WhatsApp', value: 42, prev: 30, unit: 'n' } }, labels: { 'calc.er_ig': 'ER Instagram' } }, { id: 's_c2', kind: 'custom_chart', title: 'Gráfica', hidden: false, chartType: 'bars', metrics: ['calc.er_ig', 'instagram.reach'] });
  await call('PATCH', `/api/reports/${d20.id}`, { slides: sl20 });
  const cm20 = (await call('POST', `/api/reports/${d20.id}/custom-metrics`, { ids: [] })).json;
  ok(typeof cm20.data.custom['calc.er_ig'].value === 'number' && typeof cm20.data.custom['calc.er_ig'].prev === 'number' && typeof cm20.data.custom['calc.var_alc'].value === 'number' && cm20.data.custom['instagram.reach'] && !cm20.data.custom['manual.ventas'], 'Presentación: calculadas con su periodo anterior (incluida la variación) y gráfica');
  const sh20 = (await call('POST', '/api/clients/c1/shares', { type: 'deck', scope: { reportId: d20.id } })).json;
  const k20 = cookie; cookie = '';
  const pub20 = (await call('GET', '/api/public/share/' + sh20.token)).json;
  ok(pub20.custom['calc.er_ig'] && pub20.slides.find(x => x.id === 's_c1').manual['manual.ventas'].value === 42 && pub20.slides.find(x => x.kind === 'custom_chart'), 'El cliente ve indicadores, datos manuales y la gráfica');
  cookie = k20;

  console.log('\n21. Parrillas sin calendario y vista previa para el cliente');
  const st21 = (await call('GET', '/api/state')).json;
  const c21 = st21.state.clients.find(x => x.id === 'c1');
  c21.grids = [{ id: 'g_test', name: 'Lanzamiento noviembre', note: 'Campaña de lanzamiento', createdAt: Date.now() }];
  const mk = (id, order, date, tentative) => ({ id, internalTitle: 'Grid ' + id, gridId: 'g_test', gridOrder: order, date, dateTentative: tentative, time: '10:00', networks: ['Instagram', 'Facebook'], platform: 'Instagram', format: 'Post 4:5', status: 'borrador', copyOut: 'Copy ' + id, hashtags: '#tsm', assets: [], copies: {}, formats: {} });
  c21.parrilla.push(mk('pg_b', 2, '', false), mk('pg_a', 1, '2030-01-15', true), mk('pg_c', 3, '', false));
  await call('PUT', '/api/state', { state: st21.state, baseVersion: st21.version });
  const sh21 = (await call('POST', '/api/clients/c1/shares', { type: 'review', scope: { gridId: 'g_test' }, title: 'Lanzamiento noviembre' })).json;
  const k21 = cookie; cookie = '';
  const pub21 = (await call('GET', '/api/public/share/' + sh21.token)).json;
  ok(pub21.posts?.map(p => p.id).join(',') === 'pg_a,pg_b,pg_c', 'La parrilla completa se envía en su orden, incluidos los posts sin fecha');
  ok(pub21.grid?.name === 'Lanzamiento noviembre' && pub21.grid.note === 'Campaña de lanzamiento', 'El cliente ve el nombre y la nota de la parrilla');
  ok(pub21.posts[0].dateTentative === true && pub21.posts[1].date === '', 'Marca la fecha tentativa y deja vacía la que no tiene fecha');
  ok(pub21.brand && pub21.brand.name, 'Incluye la marca para la vista previa tipo Instagram/Facebook');
  cookie = k21;
  const d21 = (await call('POST', '/api/clients/c1/reports', { type: 'parrilla', gridId: 'g_test' })).json;
  ok(d21.gridId === 'g_test' && d21.name === 'Lanzamiento noviembre' && d21.since && d21.until, 'Crea la presentación de una parrilla aunque haya posts sin fecha');
  const dsh21 = (await call('POST', '/api/clients/c1/shares', { type: 'deck', scope: { reportId: d21.id } })).json;
  cookie = '';
  const dp21 = (await call('GET', '/api/public/share/' + dsh21.token)).json;
  ok(dp21.posts && Object.keys(dp21.posts).filter(k => k.startsWith('pg_')).length === 3 && dp21.brand, 'La presentación de la parrilla trae sus 3 posts y la marca');
  cookie = k21;
  ok((await call('POST', '/api/clients/c1/reports', { type: 'parrilla', gridId: 'no_existe' })).status === 400, 'Avisa si la parrilla no existe');
  await wait(2500);
  const st21b = (await call('GET', '/api/state')).json;
  ok(st21b.state.clients.find(x => x.id === 'c1').parrilla.filter(p => p.id.startsWith('pg_')).every(p => p.status === 'borrador'), 'Una fecha tentativa no se publica sola');

  console.log('\n22. Link para el equipo de arte, versiones, permisos y orden del reporte');
  const sh22 = (await call('POST', '/api/clients/c1/shares', { type: 'art', scope: { gridId: 'g_test' }, title: 'Arte lanzamiento' })).json;
  ok(/\/arte\//.test(sh22.url), 'Genera el link para el equipo de arte');
  const k22 = cookie; cookie = '';
  const a22 = (await call('GET', '/api/public/share/' + sh22.token)).json;
  ok(a22.type === 'art' && a22.posts.length === 3 && a22.posts[0].sizes[0].includes('1080 × 1350'), 'El diseñador ve los lineamientos con medidas');
  const upArt = async (name) => (await fetch(`${B}/api/public/share/${sh22.token}/upload?postId=pg_a&name=${name}`, { method: 'POST', headers: { 'content-type': 'image/png' }, body: png })).json();
  const u1 = await upArt('v1.png');
  ok(u1.id && u1.url.startsWith('/files/'), 'Sube el arte sin entrar al panel');
  ok((await fetch(`${B}/api/public/share/${sh22.token}/upload?postId=pg_a&name=x.exe`, { method: 'POST', headers: { 'content-type': 'application/x-msdownload' }, body: png })).status === 400, 'Rechaza archivos que no son imagen, video o PDF');
  const v1 = (await call('POST', `/api/public/share/${sh22.token}/art`, { postId: 'pg_a', files: [u1.id], note: 'Primera versión', name: 'Ana Diseño' })).json;
  const u2 = await upArt('v2.png');
  const v2 = (await call('POST', `/api/public/share/${sh22.token}/art`, { postId: 'pg_a', files: [u2.id], note: 'Ajusté el logo', name: 'Ana Diseño' })).json;
  ok(v1.post.versions.length === 1 && v2.post.versions.length === 2 && v2.post.versions[1].note === 'Ajusté el logo' && v2.post.assets[0].url === u2.url, 'Cada entrega queda como versión y la última es el arte actual');
  const otherShare = (await call('POST', `/api/public/share/${sh22.token}/art`, { postId: 'pg_a', files: ['f_inventado'], note: '', name: 'X' })).status;
  ok(otherShare === 400, 'No acepta archivos que no se subieron por ese link');
  ok((await call('POST', `/api/public/share/${sh22.token}/art`, { postId: 'p_fuera', files: [u1.id], name: 'X' })).status === 404, 'No deja tocar posts fuera del link');
  cookie = k22;
  const st22 = (await call('GET', '/api/state')).json;
  const pa = st22.state.clients.find(x => x.id === 'c1').parrilla.find(p => p.id === 'pg_a');
  ok(pa.artVersions.length === 2 && pa.assets[0].url === u2.url, 'El panel recibe las versiones del arte');
  ok((await call('GET', '/api/notifications')).json.some(n => /versión 2 del arte/.test(n.text)), 'Avisa al equipo cuando llega una versión nueva');
  const st22p = (await call('GET', '/api/state')).json;
  const pb = st22p.state.clients.find(x => x.id === 'c1').parrilla.find(p => p.id === 'pg_b');
  Object.assign(pb, { img_copyin: '2x1 solo hoy', copies: { Facebook: 'Copy especial FB' }, scriptData: [{ txt: 'Hola', vis: 'Toma abierta', fol: 'Música alegre' }], references: 'https://ejemplo.com/ref', production: { status: 'agendado', recordDate: '2030-01-10', location: 'Sucursal centro', talent: 'Laura', crew: 'Beto', equipment: ['Cámara'] } });
  await call('PUT', '/api/state', { state: st22p.state, baseVersion: st22p.version });
  cookie = '';
  const pr22 = (await call('GET', '/api/public/share/' + sh22.token)).json.posts.find(p => p.id === 'pg_b'); cookie = k22;
  ok(pr22.copyIn[0].value === '2x1 solo hoy' && pr22.copiesOut.find(x => x.network === 'Facebook').text === 'Copy especial FB' && pr22.copiesOut.find(x => x.network === 'Instagram').text === 'Copy pg_b', 'Producción ve copy in y copy out por red');
  ok(pr22.script[0].fol === 'Música alegre' && pr22.references && !('production' in pr22), 'El link de arte trae guion con audio y referencias, sin datos de producción');
  const mshare = (await call('POST', '/api/clients/c1/shares', { type: 'art', scope: { month: '2030-01' } })).json; cookie = '';
  const mp = (await call('GET', '/api/public/share/' + mshare.token)).json; cookie = k22;
  ok(mp.posts.length >= 1 && mp.posts.every(p => p.date.startsWith('2030-01')), 'Link de producción de todo un mes');
  const conns22 = (await call('GET', '/api/connections?clientId=c1')).json;
  const meta22 = conns22.find(c => c.provider === 'meta');
  const perm = (await call('GET', `/api/connections/${meta22.id}/permissions`)).json;
  ok(perm.supported && perm.features.some(f => f.id === 'messenger') && perm.steps.length >= 4, 'Diagnóstico de permisos para contestar mensajes');
  const st22b = (await call('GET', '/api/state')).json;
  const cc = st22b.state.clients.find(x => x.id === 'c1');
  cc.report = { ...(cc.report || {}), organic: { instagram: ['reach', 'followers', 'eng'] }, paidColumns: ['ctr', 'spend'], netOrder: ['instagram', 'facebook'], charts: { instagram: { metric: 'eng', type: 'line' } } };
  await call('PUT', '/api/state', { state: st22b.state, baseVersion: st22b.version });
  const rs22 = (await call('POST', '/api/clients/c1/shares', { type: 'report', scope: {} })).json; cookie = '';
  const rp = (await call('GET', '/api/public/share/' + rs22.token)).json; cookie = k22;
  const ig22 = rp.organic.find(n => n.network === 'instagram');
  ok(rp.organic[0].network === 'instagram' && ig22.metrics.map(m => m.key).join(',') === 'reach,followers,eng', 'El reporte respeta el orden de redes y métricas que elegiste');
  ok(ig22.chart.type === 'line' && ig22.chart.metric === 'eng' && (!rp.paid || rp.paid.columns.map(c => c.key).join(',') === 'ctr,spend'), 'Respeta la gráfica y el orden de columnas de pauta');

  console.log('\n23. Comentarios por versión, tablero de ideas, tiempo real e importación');
  const k23 = cookie;
  // comentario sobre la versión actual (V2) del post pg_a
  const rv23 = (await call('POST', '/api/clients/c1/shares', { type: 'review', scope: { gridId: 'g_test' } })).json;
  cookie = '';
  // tiempo real: abrir el canal del link y esperar el aviso
  const ctrl = new AbortController(); let got = '';
  const sse = fetch(`${B}/api/public/share/${rv23.token}/live`, { signal: ctrl.signal }).then(async r => { const rd = r.body.getReader(); const dec = new TextDecoder(); for (;;) { const { value, done } = await rd.read(); if (done) break; got += dec.decode(value); if (got.includes('event: update')) break; } }).catch(() => {});
  await wait(300);
  const rc23 = await call('POST', `/api/public/share/${rv23.token}/review`, { postId: 'pg_a', decision: 'ajuste', text: 'Cambia el color del logo', name: 'Laura' });
  await Promise.race([sse, wait(3000)]); ctrl.abort();
  ok(got.includes('event: update'), 'El link del cliente recibe el aviso en vivo cuando alguien comenta');
  const pr23 = (await call('GET', '/api/public/share/' + rv23.token)).json.posts.find(p => p.id === 'pg_a');
  ok(rc23.status === 200 && pr23.versions.length === 2 && pr23.version === 2 && pr23.comments.find(c => c.text === 'Cambia el color del logo').version === 2, 'El comentario queda ligado a la versión que vio el cliente (V2)');
  ok(pr23.versions[0].n === 1 && pr23.versions[0].assets.length > 0, 'El cliente puede comparar con versiones anteriores');
  // nueva versión: el comentario anterior se queda en V3
  const up23 = await (await fetch(`${B}/api/public/share/${sh22.token}/upload?postId=pg_a&name=v4.png`, { method: 'POST', headers: { 'content-type': 'image/png' }, body: png })).json();
  await call('POST', `/api/public/share/${sh22.token}/art`, { postId: 'pg_a', files: [up23.id], note: 'Logo corregido', name: 'Ana' });
  const pr23b = (await call('GET', '/api/public/share/' + rv23.token)).json.posts.find(p => p.id === 'pg_a');
  ok(pr23b.version === 3 && pr23b.comments.filter(c => c.version === 3).length === 0 && pr23b.comments.filter(c => c.version === 2).length >= 1, 'Al subir la versión 3, los comentarios de la V2 no aparecen en la V3');
  cookie = k23;
  // tablero de ideas
  const id23 = (await call('POST', '/api/clients/c1/shares', { type: 'ideas', scope: { mode: 'client' } })).json;
  const idt23 = (await call('POST', '/api/clients/c1/shares', { type: 'ideas', scope: { mode: 'team' } })).json;
  ok(/\/ideas\//.test(id23.url), 'Genera el link del tablero de ideas');
  cookie = '';
  const a1_23 = await call('POST', `/api/public/share/${id23.token}/ideas`, { action: 'add', name: 'Laura', title: 'Video del equipo en obra', format: 'Reel / Snack 9:16' });
  const idea_23 = a1_23.json.ideas.find(i => i.title === 'Video del equipo en obra');
  ok(a1_23.status === 200 && idea_23 && idea_23.from === 'cliente', 'El cliente agrega ideas al tablero');
  const v1_23 = (await call('POST', `/api/public/share/${id23.token}/ideas`, { action: 'vote', name: 'Laura', ideaId: idea_23.id })).json.ideas.find(i => i.id === idea_23.id);
  const v2_23 = (await call('POST', `/api/public/share/${idt23.token}/ideas`, { action: 'vote', name: 'Beto', ideaId: idea_23.id })).json.ideas.find(i => i.id === idea_23.id);
  ok(v1_23.votes.length === 1 && v2_23.votes.length === 2, 'Votan cliente y equipo (un voto por persona)');
  const c1_23 = (await call('POST', `/api/public/share/${id23.token}/ideas`, { action: 'comment', name: 'Laura', ideaId: idea_23.id, text: 'Con música alegre' })).json.ideas.find(i => i.id === idea_23.id);
  ok(c1_23.comments[0].text === 'Con música alegre', 'Comentan las ideas');
  ok((await call('POST', `/api/public/share/${id23.token}/ideas`, { action: 'move', name: 'Laura', ideaId: idea_23.id, status: 'descartada' })).status === 400, 'El cliente no puede mover ni descartar ideas');
  const m1_23 = (await call('POST', `/api/public/share/${idt23.token}/ideas`, { action: 'move', name: 'Beto', ideaId: idea_23.id, status: 'aprobada' })).json.ideas.find(i => i.id === idea_23.id);
  ok(m1_23.status === 'aprobada', 'El equipo aprueba ideas desde su tablero');
  cookie = k23;
  ok((await call('GET', '/api/import/gdoc?url=https://ejemplo.com/doc')).status === 400, 'Importar: valida que el link sea de Google Docs');
  const gdq = (u) => call('GET', '/api/import/gdoc?url=' + encodeURIComponent(u));
  const gd1 = await gdq('https://docs.google.com/document/d/docPublico00000000000000/edit?tab=t.abc#heading=h.1');
  ok(gd1.status === 200 && gd1.json.title === 'Parrilla enero' && /tab:si/.test(gd1.json.html), 'Google Docs: abre el documento compartido con su título y pestaña');
  const gd2 = await gdq('https://docs.google.com/document/d/docPrivado00000000000000/edit');
  ok(gd2.status === 403 && /Cualquier persona con el enlace/.test(gd2.json.error), 'Google Docs: si es privado explica cómo compartirlo');
  const lc = new AbortController(); const lr = await fetch(`${B}/api/live`, { headers: { cookie }, signal: lc.signal }); const lstatus = lr.status; lc.abort();
  ok(lstatus === 200 && /event-stream/.test(lr.headers.get('content-type') || ''), 'Canal en vivo del panel disponible con sesión');

  console.log('\n24. Velocidad: versiones ligeras, portada de Reels y compresión');
  const parent24 = await (await fetch(`${B}/api/uploads?clientId=c1&name=grande.png`, { method: 'POST', headers: { cookie, 'Content-Type': 'image/png' }, body: png })).json();
  const th24 = await (await fetch(`${B}/api/uploads?clientId=c1&name=grande-thumb.webp&variantOf=${parent24.id}&kind=thumb`, { method: 'POST', headers: { cookie, 'Content-Type': 'image/webp' }, body: png })).json();
  const web24 = await (await fetch(`${B}/api/uploads?clientId=c1&name=grande-web.webp&variantOf=${parent24.id}&kind=web`, { method: 'POST', headers: { cookie, 'Content-Type': 'image/webp' }, body: png })).json();
  const vv24 = (await call('GET', `/api/uploads/${parent24.id}/variants`)).json;
  ok(vv24.thumb === th24.url && vv24.web === web24.url, 'Cada imagen guarda su miniatura y su versión web');
  const gz24 = await fetch(`${B}/api/state`, { headers: { cookie, 'accept-encoding': 'gzip' } });
  ok(gz24.headers.get('content-encoding') === 'gzip', 'El estado viaja comprimido (gzip)');
  const js24 = await fetch(`${B}/js/sync.js?v=1`, { headers: { 'accept-encoding': 'gzip' } });
  ok(js24.headers.get('content-encoding') === 'gzip' && /immutable/.test(js24.headers.get('cache-control') || ''), 'Los archivos del sistema se comprimen y se guardan en caché');
  const st24 = (await call('GET', '/api/state')).json;
  const pg24 = st24.state.clients.find(x => x.id === 'c1').parrilla.find(p => p.id === 'pg_b');
  pg24.assets = [{ id: parent24.id, url: parent24.url, type: 'image/png', name: 'grande.png', thumb: th24.url, web: web24.url }];
  await call('PUT', '/api/state', { state: st24.state, baseVersion: st24.version });
  const k24 = cookie; cookie = '';
  const a24 = (await call('GET', '/api/public/share/' + sh22.token)).json;
  const pb24 = a24.posts.find(p => p.id === 'pg_b');
  ok(pb24 && pb24.assets[0].web === web24.url && pb24.assets[0].thumb === th24.url, 'Los links públicos usan la versión ligera de las imágenes');
  const cv24 = await (await fetch(`${B}/api/public/share/${sh22.token}/upload?postId=pg_a&name=portada.png`, { method: 'POST', headers: { 'content-type': 'image/png' }, body: png })).json();
  const cr24 = (await call('POST', `/api/public/share/${sh22.token}/art`, { postId: 'pg_a', cover: cv24.id })).json;
  ok(cr24.ok && cr24.post.cover && cr24.post.cover.url === cv24.url, 'Diseño sube la portada del Reel');
  ok((await call('POST', `/api/public/share/${sh22.token}/art`, { postId: 'pg_a', cover: parent24.id })).status === 400, 'La portada solo acepta imágenes subidas por ese link');
  cookie = k24;
  const pa24 = (await call('GET', '/api/state')).json.state.clients.find(x => x.id === 'c1').parrilla.find(p => p.id === 'pg_a');
  ok(pa24.cover && pa24.cover.id === cv24.id, 'La portada llega al post en el panel');

  console.log('\n25. Link de arte por post, colaboradores y enlace en historias');
  {
    const k = cookie;
    const mk = async (scope) => call('POST', '/api/clients/c1/shares', { type: 'art', scope, title: 'Uno', days: 60 });
    const one = (await mk({ postIds: ['pg_a'] })).json; const again = (await mk({ postIds: ['pg_a'] })).json; const two = (await mk({ postIds: ['pg_b'] })).json;
    ok(one.token === again.token && one.token !== two.token, 'Cada post tiene su propio link de arte y siempre es el mismo');
    ok((await mk({ postIds: [] })).status === 404 && (await mk({ postIds: ['no_existe'] })).status === 404, 'No genera links sin un post válido');
    cookie = '';
    const raw = (await call('GET', '/api/public/share/' + one.token)).json; const txt = JSON.stringify(raw);
    ok(raw.single && raw.posts.length === 1 && raw.posts[0].id === 'pg_a' && !raw.grid && !/pg_b|pg_c|Copy especial FB/.test(txt), 'El link de un post solo trae ese post');
    ok(!raw.brandGuide.some(b => /Temas prohibidos|Tono de voz/.test(b.k)), 'El link de un post no trae la estrategia del cliente');
    const up = (q, tk = one.token) => fetch(`${B}/api/public/share/${tk}/upload?postId=${q}&name=a.png`, { method: 'POST', headers: { 'content-type': 'image/png' }, body: png });
    ok((await up('pg_b')).status === 404 && (await call('POST', `/api/public/share/${one.token}/art`, { postId: 'pg_b', note: 'x', name: 'X' })).status === 404, 'Con el link de un post no se puede subir ni comentar en otro');
    const f = await (await up('pg_a')).json();
    ok((await call('POST', `/api/public/share/${two.token}/art`, { postId: 'pg_b', files: [f.id], name: 'X' })).status === 400, 'Un archivo subido en un link no se puede usar en otro');
    // Archivos pesados en partes (Cloudflare no deja pasar más de 100 MB por envío)
    const part = (uid, offset, total, body, tk = one.token) => fetch(`${B}/api/public/share/${tk}/upload?postId=pg_a&name=reel.mp4&part=${uid}&offset=${offset}&total=${total}`, { method: 'POST', headers: { 'content-type': 'application/octet-stream' }, body });
    const pu = 'a'.repeat(24); const A1 = Buffer.alloc(3000, 1), A2 = Buffer.alloc(2000, 2);
    ok((await part(pu, 3000, 5000, A2)).status === 409, 'No arma un archivo al que le falta una parte');
    ok((await (await part(pu, 0, 5000, A1)).json()).part === true, 'Recibe un video por partes');
    await part(pu, 0, 5000, A1); // reintento de la misma parte
    const big = await (await part(pu, 3000, 5000, A2)).json(); const again2 = await (await part(pu, 3000, 5000, A2)).json();
    const back = Buffer.from(await (await fetch(B + big.url)).arrayBuffer());
    ok(big.type === 'video/mp4' && back.equals(Buffer.concat([A1, A2])) && again2.id === big.id, 'El video llega completo, aunque se repita una parte, y se reconoce por su extensión');
    ok((await part('../../x', 0, 10, A1)).status === 400 && (await part('b'.repeat(24), 0, 500 * 1048576, A1)).status === 413, 'Rechaza partes no válidas y archivos de más de 400 MB');
    const done = await call('POST', `/api/public/share/${one.token}/art`, { postId: 'pg_a', files: [f.id], name: 'Producción' });
    ok(done.status === 200 && done.json.post.assets[0].url === f.url, 'Producción entrega el arte final con su link');
    ok((await call('GET', '/api/state')).status === 401 && (await call('POST', `/api/public/share/${one.token}/review`, { postId: 'pg_a', decision: 'aprobado' })).status === 404, 'El link de arte no abre el panel ni permite aprobar');
    ok((await call('POST', '/api/clients/c1/collab-check', { names: 'x' })).status === 401, 'Comprobar colaboradores requiere sesión');
    cookie = k;
    await call('DELETE', '/api/shares/' + one.token);
    ok((await call('GET', '/api/public/share/' + one.token)).status === 404, 'Un link cancelado deja de abrir');
    const base = { id: 'px_st', networks: ['Facebook', 'Instagram'], platform: 'Facebook', format: 'Story 9:16', internalTitle: 'Historia con enlace', copyOut: '', storyLink: 'https://gruponuwek.com/x', assets: [], status: 'programado' };
    const pub = async (post, extra = {}) => (await call('POST', `/api/clients/c1/posts/${post.id}/publish`, { post, ...extra })).json;
    const man = await pub(base);
    ok(man.Facebook.status === 'manual' && man.Instagram.status === 'manual' && man.Facebook.reason === 'link', 'Historia con enlace: avisa para publicarla a mano, no la publica sin el enlace');
    ok((await call('GET', '/api/notifications')).json.some(n => /gruponuwek\.com\/x/.test(n.text)), 'El aviso trae el enlace');
    const auto = await pub({ ...base, extrasAuto: true });
    ok(auto.Facebook.status !== 'manual' && auto.Instagram.status !== 'manual', 'Si se elige publicarla sin el enlace, sale en automático');
    const col = await pub({ ...base, id: 'px_col', format: 'Post único / Imagen 4:5', storyLink: '', collabs: { Facebook: 'marcaamiga', Instagram: 'uno' } });
    ok(col.Facebook.reason === 'collab' && col.Instagram.status !== 'manual', 'Imagen con colaboradores: Facebook se publica a mano e Instagram en automático');
    const md = await call('POST', '/api/clients/c1/posts/pg_a/manual-done', { network: 'Instagram' });
    ok(md.json.status === 'published' && md.json.manual, 'Se puede marcar como publicado a mano');
  }

  console.log('\n9d. Mejoras de la 1.4');
  {
    const bt = (await call('GET', '/api/clients/c1/best-times')).json;
    ok(bt.slots.length === 6 && bt.heat.length === 7 && bt.bestDays.length === 3, 'Mejores horarios del cliente');
    const free = await call('POST', '/api/clients/c1/reports', { type: 'libre', name: 'Importada', slides: [{ kind: 'section', title: 'Hola', text: 'uno\ndos' }, { kind: 'image', title: 'Foto', image: '/files/f_x.jpg' }, { kind: 'image', title: 'Mala', image: 'javascript:alert(1)' }, { kind: 'kpis', title: 'No va' }] });
    ok(free.status === 200 && free.json.slides.length === 3 && !free.json.slides[2].image && free.json.theme === 'nuwek', 'Presentación importada: solo slides libres, sin enlaces peligrosos y con el tema de Nuwek');
    ok((await call('POST', `/api/reports/${free.json.id}/refresh`)).json.slides.length === 3, 'Una presentación importada no busca datos de redes');
    const fsh = (await call('POST', '/api/clients/c1/shares', { type: 'deck', scope: { reportId: free.json.id } })).json;
    const fpub = await call('GET', '/api/public/share/' + fsh.token);
    ok(fpub.status === 200 && fpub.json.slides.length === 3 && (await call('POST', `/api/public/share/${fsh.token}/feedback`, { slideId: fpub.json.slides[0].id, emoji: '🔥', name: 'X' })).status === 200, 'Se comparte por link y recibe reacciones');
    const cfg = (await call('GET', '/api/settings')).json; ok(/^tsm-[a-f0-9]{16}$/.test(cfg.phone.topic), 'Canal propio para avisos al celular');
    ok((await call('GET', '/avatar/no_existe')).status === 404, 'Foto de perfil: sin cuenta responde 404');
    const k2 = cookie; cookie = '';
    ok((await call('GET', '/api/clients/c1/best-times')).status === 401 && (await call('GET', '/api/clients/c1/inbox/thread?id=x')).status === 401 && (await call('POST', '/api/settings/test/notify')).status === 401, 'Lo nuevo del panel requiere sesión');
    cookie = k2;
  }

  console.log('\n10. Páginas públicas para revisión de apps');
  for (const p of ['/privacy', '/terms', '/data-deletion', '/connect/' + inv.token]) ok((await call('GET', p)).status === 200, `GET ${p}`);
  ok((await call('GET', '/webhooks/meta?hub.mode=subscribe&hub.verify_token=x&hub.challenge=1')).status === 403, 'Webhook de Meta rechaza verify token incorrecto');
} catch (e) {
  fail++; console.error('Error en prueba:', e);
} finally {
  srv.kill(); await wait(400);
  try { fs.rmSync(DATA, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* temporal */ }
  console.log(`\n${pass} correctas, ${fail} fallidas`);
  if (fail) console.log('\nLog del servidor:\n' + out);
  process.exit(fail ? 1 : 0);
}
