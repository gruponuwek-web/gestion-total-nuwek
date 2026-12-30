/* sync.js — Guarda el CRM en el servidor (antes solo vivía en localStorage del navegador).
   - Todo el equipo ve los mismos datos.
   - Las preferencias de vista (pestaña, cliente activo) se quedan en cada navegador.
   - Si el servidor no responde, sigue funcionando con la copia local y reintenta. */

const UI_KEYS = ['currentView', 'dashTab', 'activeClientId', 'analyticsFilter'];
const Server = { online: false, version: 0, lastShared: '', timer: null, saving: false, me: null, analytics: {}, publishLog: {}, notifications: [], health: null };

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (n) => (Number(n) || 0).toLocaleString('es-MX', { maximumFractionDigits: 1 });
const money = (n) => '$' + (Number(n) || 0).toLocaleString('es-MX', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
function ago(ts) {
  if (!ts) return 'nunca';
  const s = Math.round((Date.now() - ts) / 1000);
  if (s < 60) return 'hace un momento';
  if (s < 3600) return `hace ${Math.round(s / 60)} min`;
  if (s < 86400) return `hace ${Math.round(s / 3600)} h`;
  return `hace ${Math.round(s / 86400)} d`;
}
function until(ts) {
  if (!ts) return '';
  const d = Math.round((ts - Date.now()) / 86400000);
  return d <= 0 ? 'vencido' : d === 1 ? 'mañana' : `en ${d} días`;
}

const sharedPart = (s) => Object.fromEntries(Object.entries(s).filter(([k]) => !UI_KEYS.includes(k)));
const uiPart = (s) => Object.fromEntries(UI_KEYS.map(k => [k, s[k]]));

// Guardar es barato: la copia local y el envío al servidor se hacen agrupados, fuera del
// momento en que escribes o haces clic (antes cada cambio serializaba todo el estado 2 veces).
let localTimer = null;
function saveState() {
  clearTimeout(localTimer);
  localTimer = setTimeout(writeLocal, 1200);
  updateBadges();
  queueServerSave();
}
function writeLocal() { clearTimeout(localTimer); localTimer = null; try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (e) { /* modo privado o sin espacio */ } }
addEventListener('pagehide', () => { if (localTimer) writeLocal(); });
function loadState() {
  try { const saved = localStorage.getItem(STORAGE_KEY); if (saved) state = JSON.parse(saved); } catch (e) { /* sin caché */ }
}

async function api(path, opts = {}) {
  const init = { credentials: 'same-origin', method: opts.method || 'GET', headers: {} };
  if (opts.body !== undefined) {
    const text = opts.raw || JSON.stringify(opts.body); init.headers['Content-Type'] = 'application/json';
    // Cuerpos grandes viajan comprimidos (10 veces más ligeros por el túnel o internet lento)
    if (opts.gzip && text.length > 30000 && window.CompressionStream) {
      try { init.body = await new Response(new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer(); init.headers['Content-Encoding'] = 'gzip'; }
      catch (e) { init.body = text; }
    } else init.body = text;
  }
  const res = await fetch(path, init);
  let data = null; try { data = await res.json(); } catch (e) { /* sin cuerpo */ }
  if (res.status === 401) { showLogin(); throw new Error('Tu sesión expiró. Inicia sesión de nuevo.'); }
  if (!res.ok) { const err = new Error((data && data.error) || `Error ${res.status}`); err.status = res.status; err.data = data; throw err; }
  return data;
}

function setSaveStatus(kind) {
  const el = document.getElementById('save-status'); if (!el) return;
  const map = {
    loading: ['Conectando…', 'text-gray-500'], saved: ['✓ Guardado', 'text-green-600'], saving: ['Guardando…', 'text-brand-600'],
    offline: ['Sin servidor · solo este equipo', 'text-amber-600'], error: ['⚠ No se guardó · reintentando', 'text-red-600'],
  };
  const [txt, cls] = map[kind] || map.saved;
  el.textContent = txt; el.className = `text-[10px] font-bold uppercase tracking-widest truncate ${cls}`;
}

function normalizeState() {
  state.notifications ||= []; state.clients ||= [];
  state.analyticsFilter ||= { platform: 'ambas', period: 'all' };
  if (!['ambas', 'fb', 'ig'].includes(state.analyticsFilter.platform)) state.analyticsFilter.platform = 'ambas';
  if (!['all', '3', '1'].includes(String(state.analyticsFilter.period))) state.analyticsFilter.period = 'all';
  state.clients.forEach(c => { c.parrilla ||= []; c.ideas ||= []; c.folders ||= []; c.strategy ||= {}; });
}

async function bootApp() {
  loadState();
  setSaveStatus('loading');
  try {
    const r = await fetch('/api/me', { credentials: 'same-origin' });
    if (!r.ok) throw new Error('sin servidor');
    Server.me = await r.json();
    if (Server.me.authRequired && !Server.me.authed) { showLogin(); return; }
    if (Server.me.authRequired) document.getElementById('logout-btn')?.classList.remove('hidden');
    const remote = await api('/api/state');
    if (remote.state) {
      const ui = uiPart(state);
      state = { ...remote.state, ...ui };
      Server.version = remote.version;
      Server.lastShared = JSON.stringify(sharedPart(state));
      Server.online = true;
    } else {
      // Primer arranque: se sube lo que había en este navegador (migración desde localStorage)
      Server.online = true;
      // El panel arranca con la marca Grupo Nuwek y su Núcleo de Marca (js/nuwek-seed.js); sin datos inventados
      if (!state.clients || state.clients.length === 0) state.clients = [nuwekSeed()];
      if (!state.deckStyle) state.deckStyle = { theme: 'nuwek', footer: 'www.gruponuwek.com' };
      Server.version = 0;
      await pushState();
    }
    setSaveStatus('saved');
  } catch (e) {
    Server.online = false;
    setSaveStatus('offline');
    // El servidor todavía no estaba listo (o se apagó): se reintenta solo y se recarga al volver
    const retry = setInterval(async () => {
      try { const r = await fetch('/api/me', { cache: 'no-store' }); if (r.ok) { clearInterval(retry); showToast('Servidor conectado. Recargando…', 'green'); setTimeout(() => location.reload(), 600); } } catch { /* sigue esperando */ }
    }, 4000);
    if (!state.clients || state.clients.length === 0) state.clients = [nuwekSeed()];
  }
  normalizeState();
  if (location.hash === '#connections') state.currentView = 'connections';
  const qv = new URLSearchParams(location.search).get('view'); if (qv && document.getElementById('nav-' + qv)) { state.currentView = qv; history.replaceState(null, '', location.pathname + location.hash); }
  if (!state.activeClientId && state.clients.length > 0) state.activeClientId = state.clients[0].id;
  updateGlobalClientSelect();
  updateBadges();
  switchView(state.currentView || 'dashboard');
  if (Server.online) {
    handleOAuthReturn();
    refreshServerSide();
    setInterval(poll, 60000);
    liveConnect();
  }
}

// ---------------------------------------------------------------- tiempo real (SSE)
let liveES = null, livePending = false;
function liveConnect() {
  if (!window.EventSource || liveES) return;
  liveES = new EventSource('/api/live');
  liveES.addEventListener('state', (ev) => {
    const d = JSON.parse(ev.data || '{}');
    if (d.version === Server.version) return; // fue mi propio guardado
    liveFetch(d);
  });
  liveES.addEventListener('notif', (ev) => {
    const n = JSON.parse(ev.data || '{}');
    Server.notifications = [{ ...n, at: Date.now(), read: false }, ...(Server.notifications || []).filter(x => x.id !== n.id)];
    try { renderNotifications?.(); } catch (e) { /* */ }
    try { updateNotifBadge?.(); } catch (e) { /* */ }
    showToast(n.text.slice(0, 140), n.type === 'danger' ? 'red' : n.type === 'warning' ? 'brand' : 'green');
  });
  liveES.addEventListener('deck', () => { if (state.currentView === 'decks' && typeof renderDeckGallery === 'function' && !isEditing()) renderDeckGallery(); });
  liveES.onerror = () => { setLiveDot(false); };
  liveES.onopen = () => { setLiveDot(true); };
}
function setLiveDot(on) { const el = document.getElementById('live-dot'); if (el) { el.className = on ? 'inline-block w-2 h-2 rounded-full bg-green-500' : 'inline-block w-2 h-2 rounded-full bg-gray-300'; el.title = on ? 'En vivo: los cambios aparecen al instante' : 'Reconectando…'; } }
async function liveFetch() {
  if (Server.saving || Server.timer) { livePending = true; return; }
  try {
    const remote = await api('/api/state');
    if (!remote.state || remote.version === Server.version) return;
    if (!isEditing()) return applyRemoteState(remote.state, remote.version);
    // Estás editando: se integran solo comentarios, aprobaciones y artes nuevos, sin tocar lo que escribes
    liveMergeFeedback(remote.state);
    livePending = true;
  } catch (e) { /* el sondeo lo reintenta */ }
}
function liveMergeFeedback(remote) {
  const byId = (arr) => Object.fromEntries((arr || []).map(x => [x.id, x]));
  for (const rc of remote.clients || []) {
    const lc = state.clients.find(c => c.id === rc.id); if (!lc) continue;
    const lp = byId(lc.parrilla);
    for (const rp of rc.parrilla || []) {
      const p = lp[rp.id]; if (!p) continue;
      for (const k of ['clientComments', 'artComments', 'artVersions', 'reviewHistory']) {
        const have = new Set((p[k] || []).map(x => x.id || x.at));
        const add = (rp[k] || []).filter(x => !have.has(x.id || x.at)); if (add.length) p[k] = [...(p[k] || []), ...add];
      }
      if (rp.review && JSON.stringify(rp.review) !== JSON.stringify(p.review)) p.review = rp.review;
      if ((rp.artUpdatedAt || 0) > (p.artUpdatedAt || 0)) { p.assets = rp.assets; p.artUpdatedAt = rp.artUpdatedAt; }
      if (typeof EP !== 'undefined' && EP && EP.id === p.id) { for (const k of ['clientComments', 'artComments', 'artVersions', 'review']) EP[k] = p[k]; }
    }
  }
  updateBadges();
}


function queueServerSave() {
  if (!Server.online) { setSaveStatus('offline'); return; }
  setSaveStatus('saving');
  clearTimeout(Server.timer);
  Server.timer = setTimeout(pushState, 900);
}

async function pushState() {
  clearTimeout(Server.timer); Server.timer = null; // ya no hay guardado pendiente (antes se quedaba marcado y bloqueaba las actualizaciones)
  if (Server.saving) { clearTimeout(Server.timer); Server.timer = setTimeout(pushState, 500); return; }
  const payload = sharedPart(state);
  const serialized = JSON.stringify(payload);
  if (serialized === Server.lastShared) { setSaveStatus('saved'); return; } // nada cambió
  Server.saving = true;
  try {
    const r = await api('/api/state', { method: 'PUT', body: { state: payload, baseVersion: Server.version }, gzip: true, raw: `{"state":${serialized},"baseVersion":${JSON.stringify(Server.version)}}` });
    Server.version = r.version; Server.lastShared = serialized;
    if (r.mergedOps && r.mergedOps.length) {
      // El cliente, diseño o el tablero de ideas respondió mientras editabas: el servidor ya juntó
      // todo (comentarios, artes, portadas, ideas). Se trae la versión unida para no perder nada.
      try {
        const fresh = await api('/api/state'); const ui = uiPart(state);
        state = { ...fresh.state, ...ui }; normalizeState();
        Server.version = fresh.version; Server.lastShared = JSON.stringify(sharedPart(state)); writeLocal();
      } catch (e2) {
        r.mergedOps.forEach(op => applyClientOp(op));
        const sentState = JSON.parse(serialized); r.mergedOps.forEach(op => applyClientOpTo(sentState, op));
        Server.lastShared = JSON.stringify(sentState);
      }
      if (!isEditing()) switchView(state.currentView);
      updateBadges(); refreshServerSide();
    }
    setSaveStatus('saved');
  } catch (e) {
    if (e.status === 409 && e.data && e.data.state) {
      applyRemoteState(e.data.state, e.data.version);
      showToast('Otra persona del equipo guardó cambios al mismo tiempo. Se cargó su versión; revisa y vuelve a aplicar tu cambio.', 'red');
    } else {
      setSaveStatus('error');
      clearTimeout(Server.timer); Server.timer = setTimeout(pushState, 5000);
    }
  } finally { Server.saving = false; }
}

function applyRemoteState(remote, version) {
  const ui = uiPart(state);
  state = { ...remote, ...ui };
  normalizeState();
  if (state.activeClientId && !state.clients.find(c => c.id === state.activeClientId)) state.activeClientId = state.clients[0]?.id || null;
  Server.version = version; Server.lastShared = JSON.stringify(sharedPart(state));
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (e) { /* */ }
  setSaveStatus('saved');
  updateGlobalClientSelect(); updateBadges();
  switchView(state.currentView);
}

const isEditing = () => !!document.getElementById('modal-container')?.innerHTML.trim() || ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName);

setInterval(() => { if (livePending && !isEditing() && !Server.saving && !Server.timer) { livePending = false; liveFetch(); } }, 2500);
async function poll() {
  if (document.hidden) return;
  try {
    if (!Server.timer && !Server.saving && !isEditing()) {
      const remote = await api('/api/state');
      if (remote.version !== Server.version && remote.state) applyRemoteState(remote.state, remote.version);
    }
    await refreshServerSide();
  } catch (e) { /* reintenta en el siguiente ciclo */ }
}

async function refreshServerSide() {
  try {
    const [notifs, log, health] = await Promise.all([api('/api/notifications'), api('/api/publish-log'), api('/api/health')]);
    Server.notifications = notifs; Server.publishLog = log; Server.health = health;
    updateBadges(); updateConnBadge();
    if (state.currentView === 'dashboard') renderDashConnAlert();
    if (!document.getElementById('notif-dropdown')?.classList.contains('hidden')) renderNotifications();
  } catch (e) { /* silencioso */ }
}

function updateConnBadge() {
  const b = document.getElementById('conn-badge'); const h = Server.health; if (!b || !h) return;
  const n = (h.needsReauth || 0) + (h.expiring || 0) + (h.needsSelection || 0);
  b.textContent = n; b.className = n ? 'ml-auto bg-amber-500 text-white shadow-sm py-0.5 px-2 rounded-full text-[10px] font-black' : 'hidden';
  b.title = n ? `${n} conexión(es) requieren atención` : '';
}

function renderDashConnAlert() {
  const el = document.getElementById('dash-conn-alert'); const h = Server.health; if (!el || !h) return;
  const bad = (h.needsReauth || 0), warn = (h.expiring || 0) + (h.needsSelection || 0);
  if (!bad && !warn) { el.className = 'hidden'; return; }
  el.className = `rounded-2xl border p-4 flex flex-wrap items-center gap-3 ${bad ? 'bg-red-50 border-red-200 text-red-800' : 'bg-amber-50 border-amber-200 text-amber-800'}`;
  el.setAttribute('role', 'alert');
  el.innerHTML = `<i class="ph ph-plugs text-2xl" aria-hidden="true"></i><p class="text-sm font-bold flex-1">${bad ? `${bad} conexión(es) perdieron acceso y no se están actualizando.` : ''} ${warn ? `${warn} requieren atención (vencen pronto o falta elegir cuenta).` : ''}</p><button onclick="state.activeClientId=null; updateGlobalClientSelect(); switchView('connections')" class="text-xs font-black bg-white border px-4 py-2 rounded-xl hover:bg-gray-50">Revisar conexiones</button>`;
}

// ---------- notificaciones (locales + servidor)
function renderNotifications() {
  const list = document.getElementById('notif-list'); if (!list) return;
  const typeIcon = { success: 'check-circle text-green-600', danger: 'warning-octagon text-red-600', warning: 'warning text-amber-600', info: 'info text-brand-600' };
  const items = [
    ...Server.notifications.map(n => ({ id: n.id, text: n.text, time: ago(n.at), read: n.read, icon: typeIcon[n.type] || typeIcon.info, server: true })),
    ...state.notifications.map(n => ({ ...n, icon: 'bell text-gray-400' })),
  ];
  if (!items.length) { list.innerHTML = '<div class="p-6 text-center text-sm font-bold text-gray-400">Sin notificaciones recientes</div>'; return; }
  list.innerHTML = items.slice(0, 40).map(n => `
    <button class="w-full text-left px-5 py-4 border-b border-gray-100 hover:bg-gray-50 transition-colors flex gap-3 ${n.read ? 'opacity-60' : 'bg-brand-50/20'}" onclick="markNotifRead('${esc(n.id)}', ${n.server ? 'true' : 'false'})">
      <i class="ph ph-${n.icon} text-lg mt-0.5" aria-hidden="true"></i>
      <span><span class="block text-xs font-bold text-gray-900 mb-1">${esc(n.text)}</span><span class="text-[10px] font-black text-brand-600 uppercase tracking-widest">${esc(n.time)}</span></span>
    </button>`).join('');
}
async function markNotifRead(id, server) {
  if (server) {
    const n = Server.notifications.find(x => x.id === id); if (n) n.read = true;
    api('/api/notifications/read', { method: 'POST', body: { ids: [id] } }).catch(() => {});
  } else {
    const n = state.notifications.find(x => String(x.id) === String(id)); if (n && !n.read) { n.read = true; saveState(); }
  }
  renderNotifications(); updateBadges();
}

// ---------- sesión
function showLogin() {
  if (document.getElementById('login-overlay')) return;
  const el = document.createElement('div');
  el.id = 'login-overlay';
  el.className = 'nw-login';
  el.innerHTML = `<div class="art"><img class="logo" src="/brand/nuwek-institucional-negativo.svg" alt="Grupo Nuwek"><img class="jag" src="/brand/jaguar-negativo.svg" alt="">
      <h2>Solo vas más rápido, pero <b>en equipo llegas más lejos.</b></h2></div>
    <form onsubmit="event.preventDefault(); doLogin(this)">
      <div><h1>Entrar al panel</h1><p class="text-sm text-gray-600 mt-1">Escribe la contraseña del equipo.</p></div>
      <div><label for="login-pass">Contraseña</label><input id="login-pass" type="password" required autocomplete="current-password"></div>
      <p id="login-err" role="alert" class="text-sm font-bold text-red-700 hidden"></p>
      <button class="go">Entrar</button></form>`;
  document.body.appendChild(el);
  setTimeout(() => document.getElementById('login-pass')?.focus(), 50);
}
async function doLogin(form) {
  const btn = form.querySelector('button'); btn.setAttribute('aria-busy', 'true'); btn.textContent = 'Entrando…';
  const err = document.getElementById('login-err');
  try {
    const r = await fetch('/api/login', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: document.getElementById('login-pass').value }) });
    const d = await r.json();
    if (!r.ok) throw new Error(d.error);
    location.reload();
  } catch (e) { err.textContent = e.message; err.classList.remove('hidden'); btn.removeAttribute('aria-busy'); btn.textContent = 'Entrar'; }
}
async function logout() { await fetch('/api/logout', { method: 'POST', credentials: 'same-origin' }); location.reload(); }

// ---------- regreso del flujo OAuth (?connected=meta)
function handleOAuthReturn() {
  const params = new URLSearchParams(location.search);
  const p = params.get('connected');
  if (!p) return;
  history.replaceState(null, '', location.pathname + (location.hash || ''));
  showToast('Cuenta conectada. Descargando métricas…', 'green');
  if (state.currentView !== 'connections') switchView('connections');
  setTimeout(() => { if (state.currentView === 'connections') renderConnectionsView(); }, 2500);
}

window.addEventListener('hashchange', () => { if (location.hash === '#connections') switchView('connections'); });
