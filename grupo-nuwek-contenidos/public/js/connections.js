/* connections.js — Vista "Conexiones": conectar redes por OAuth (estilo Metricool),
   elegir qué página/cuenta corresponde a cada cliente, ver la salud de cada conexión
   y mandar al cliente un link para que conecte él mismo sus redes. */

let PROVIDERS = null;
const STATUS_UI = {
  active: { label: 'Conectado', cls: 'bg-green-50 text-green-700 border-green-200', icon: 'check-circle' },
  expiring: { label: 'Vence pronto', cls: 'bg-amber-50 text-amber-700 border-amber-200', icon: 'clock-countdown' },
  needs_reauth: { label: 'Reconectar', cls: 'bg-red-50 text-red-700 border-red-200', icon: 'warning-octagon' },
  needs_selection: { label: 'Elige la cuenta', cls: 'bg-blue-50 text-blue-700 border-blue-200', icon: 'hand-pointing' },
  error: { label: 'Error', cls: 'bg-red-50 text-red-700 border-red-200', icon: 'warning' },
};
const ASSET_LABEL = { fb_page: 'Página de Facebook', ig_account: 'Instagram', meta_ad_account: 'Cuenta publicitaria', wa_phone: 'Número de WhatsApp', wa_waba: 'Cuenta WhatsApp', tiktok_profile: 'Perfil', tt_advertiser: 'Anunciante', gads_customer: 'Cuenta de Google Ads', yt_channel: 'Canal', ga4_property: 'Propiedad GA4', li_org: 'Página de empresa', x_user: 'Cuenta' };

async function loadProviders() {
  if (!PROVIDERS) PROVIDERS = await api('/api/providers');
  return PROVIDERS;
}

function pill(status) {
  const s = STATUS_UI[status] || STATUS_UI.active;
  return `<span class="inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-wide px-2 py-1 rounded-lg border ${s.cls}"><i class="ph ph-${s.icon}" aria-hidden="true"></i>${s.label}</span>`;
}

async function renderConnectionsView() {
  const root = document.getElementById('connections-root'); if (!root) return;
  if (!Server.online) {
    root.innerHTML = `<div class="bg-white border border-gray-200 rounded-3xl p-10 text-center max-w-xl mx-auto">
      <i class="ph ph-cloud-slash text-5xl text-gray-300" aria-hidden="true"></i>
      <h2 class="text-xl font-black mt-4">Las conexiones necesitan el servidor</h2>
      <p class="text-sm text-gray-500 mt-2">Abre el panel desde el servidor (<code>npm start</code> → <code>http://localhost:3010</code>) en lugar de abrir el archivo HTML directamente. Así los tokens se guardan cifrados y las métricas se actualizan solas.</p></div>`;
    return;
  }
  root.innerHTML = `<div class="grid gap-4 md:grid-cols-2 xl:grid-cols-3">${'<div class="h-48 rounded-3xl bg-gray-100 animate-pulse"></div>'.repeat(6)}</div>`;
  try {
    const c = getActiveClient();
    if (!c) return renderGlobalHealth(root);
    const [providers, conns, authorized] = await Promise.all([loadProviders(), api('/api/connections?clientId=' + encodeURIComponent(c.id)), api('/api/authorized-accounts').catch(() => [])]);
    AUTH_ACCOUNTS = authorized;
    if (state.currentView !== 'connections' || getActiveClient() !== c) return;
    const connected = conns.length;
    const attention = conns.filter(x => x.status !== 'active').length;
    const anyDemo = providers.some(p => p.demo);
    root.innerHTML = `
      <div class="bg-white p-5 rounded-3xl border border-gray-200 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4 mb-6">
        <div class="flex items-center gap-4">
          <div class="w-12 h-12 bg-brand-600 rounded-xl flex items-center justify-center text-white" aria-hidden="true"><i class="ph ph-plugs-connected text-2xl"></i></div>
          <div><h2 class="text-xl font-black text-gray-900">Conexiones de ${esc(c.name)}</h2>
          <p class="text-sm text-gray-500 font-bold">${connected} conectada(s)${attention ? ` · <span class="text-amber-600">${attention} requieren atención</span>` : ''} · se actualizan solas cada día a las ${Server.me?.syncHour ?? 6}:00</p></div>
        </div>
        <div class="flex flex-wrap gap-3">
          <button onclick="openInviteModal()" class="bg-brand-600 hover:bg-brand-700 text-white px-5 py-2.5 rounded-xl text-sm font-black flex items-center gap-2 transition-colors"><i class="ph ph-link"></i> Link para el cliente</button>
          <button id="btn-sync-all-conn" onclick="syncAllConnections()" ${connected ? '' : 'disabled'} class="bg-white border border-gray-300 hover:bg-gray-50 px-5 py-2.5 rounded-xl text-sm font-black flex items-center gap-2 transition-colors"><i class="ph ph-arrows-clockwise"></i> Sincronizar todo</button>
        </div>
      </div>
      ${anyDemo && Server.me?.demoMode ? `<div class="mb-6 rounded-2xl border border-amber-200 bg-amber-50 text-amber-900 p-4 text-sm font-bold flex gap-3" role="note"><i class="ph ph-flask text-xl" aria-hidden="true"></i><span>Las redes marcadas como <strong>Demo</strong> todavía no tienen las llaves de su app de desarrollador. Puedes probar todo con datos simulados; cuando pegues las llaves en <button class="underline" onclick="openSettings('keys')">Ajustes → Llaves de las redes</button>, el mismo botón abrirá la pantalla oficial de la plataforma.</span></div>` : ''}
      ${!/^(localhost|127\.0\.0\.1)$/.test(location.hostname) && Server.me?.tunnel?.mode === 'quick' ? `<div class="mb-6 rounded-2xl border border-blue-200 bg-blue-50 text-blue-900 p-4 text-sm font-bold flex gap-3" role="note"><i class="ph ph-info text-xl"></i><span>Estás usando la dirección temporal. Para conectar tus redes desde esta computadora abre el panel en <a class="underline" href="http://localhost:3010/#connections">http://localhost:3010</a>: así Meta no pide registrar la dirección cada vez que cambia. Los links para clientes sí necesitan tu dominio fijo.</span></div>` : ''}
      ${quickStart(providers, conns, c)}
      <div class="grid gap-5 md:grid-cols-2 xl:grid-cols-3" role="list">${providers.map(p => providerCard(p, conns.filter(x => x.provider === p.id), c)).join('')}</div>
      <details class="mt-8 bg-white rounded-3xl border border-gray-200 p-6"><summary class="font-black cursor-pointer">Historial técnico de sincronización</summary><div id="conn-log" class="mt-4 text-sm text-gray-500">Cargando…</div></details>`;
    renderConnLog(c.id);
  } catch (e) {
    root.innerHTML = `<div class="bg-red-50 border border-red-200 text-red-800 rounded-2xl p-5 font-bold">No se pudieron cargar las conexiones: ${esc(e.message)} <button class="underline ml-2" onclick="renderConnectionsView()">Reintentar</button></div>`;
  }
}

function providerCard(p, conns, client) {
  const head = `<div class="flex items-start gap-3">
      <div class="w-11 h-11 rounded-xl flex items-center justify-center text-white text-2xl shrink-0" style="background:${esc(p.color)}" aria-hidden="true"><i class="ph-fill ph-${esc(p.icon)}"></i></div>
      <div class="min-w-0 flex-1"><h3 class="font-black text-gray-900 flex items-center gap-2 flex-wrap">${esc(p.name)} ${p.demo ? `<span class="text-[10px] font-black uppercase bg-gray-100 text-gray-600 px-2 py-0.5 rounded">Demo</span><button onclick="openSettings('keys', '${esc(keyGroupOf(p.id))}')" class="text-[11px] font-black text-brand-700 hover:underline">Poner llaves reales</button>` : ''}</h3>
      <p class="text-xs text-gray-500 mt-1 leading-relaxed">${esc(p.description)}</p></div></div>`;
  const startUrl = `/oauth/start/${encodeURIComponent(p.id)}?clientId=${encodeURIComponent(client.id)}&returnTo=${encodeURIComponent('/#connections')}`;

  if (!p.available) {
    return `<article role="listitem" class="bg-white rounded-3xl border border-dashed border-gray-300 p-6 flex flex-col gap-4 opacity-80">${head}
      <p class="text-xs font-bold text-gray-500">Faltan las llaves de su app de desarrollador.</p>
      ${p.id === 'whatsapp' ? waTokenButton(client) : ''}
      <button onclick="openSettings('keys', '${esc(keyGroupOf(p.id))}')" class="mt-auto text-center text-sm font-black bg-brand-600 text-white hover:bg-black px-4 py-2.5 rounded-xl"><i class="ph ph-key"></i> Poner llaves</button></article>`;
  }
  if (!conns.length) {
    return `<article role="listitem" class="bg-white rounded-3xl border border-gray-200 p-6 flex flex-col gap-4 hover:shadow-lg hover:border-gray-300 transition-all">${head}
      <ul class="text-xs text-gray-500 space-y-1">${p.permissions.map(x => `<li class="flex gap-2"><i class="ph ph-check text-green-600 mt-0.5" aria-hidden="true"></i>${esc(x)}</li>`).join('')}</ul>
      ${reuseButton(p, client)}
      ${p.id === 'whatsapp' ? waTokenButton(client) : ''}
      <a href="${startUrl}" onclick="return connectPopup(event, '${esc(p.id)}', this)" class="${reuseOptions(p, client).length ? '' : 'mt-auto '}text-center text-sm font-black ${reuseOptions(p, client).length ? 'bg-white border border-gray-300 hover:bg-gray-50 text-gray-800' : 'text-white bg-brand-600 hover:bg-black'} px-4 py-3 rounded-xl transition-colors flex items-center justify-center gap-2"><i class="ph ph-plug"></i> ${reuseOptions(p, client).length ? 'Conectar otra cuenta' : 'Conectar'}</a></article>`;
  }
  return conns.map(conn => {
    const groups = {};
    (conn.assets || []).forEach(a => (groups[a.type] ||= []).push(a));
    const expiry = conn.dataAccessExpiresAt || (conn.refreshExpiresAt && conn.refreshExpiresAt < Date.now() + 30 * 86400000 ? conn.refreshExpiresAt : null);
    return `<article role="listitem" class="bg-white rounded-3xl border ${conn.status === 'needs_reauth' ? 'border-red-300' : conn.status === 'active' ? 'border-gray-200' : 'border-amber-300'} p-6 flex flex-col gap-4">${head}
      <div class="flex flex-wrap items-center gap-2">${pill(conn.status)} ${conn.demo ? '<span class="text-[10px] font-black uppercase bg-gray-100 text-gray-600 px-2 py-1 rounded-lg">Datos simulados</span>' : ''}
        <span class="text-[11px] font-bold text-gray-500 truncate" title="${esc(conn.account?.name)}">${esc(conn.account?.name || '')}</span></div>
      ${conn.syncing ? '<p class="text-xs font-black text-brand-700 flex items-center gap-2"><i class="ph ph-circle-notch spin"></i> Descargando métricas en segundo plano… ya puedes seguir trabajando.</p>' : ''}
      ${(conn.autoMatched || []).length ? `<p class="text-xs font-bold text-green-800 bg-green-50 border border-green-200 rounded-xl p-2.5"><i class="ph ph-magic-wand"></i> Elegimos automáticamente <b>${conn.autoMatched.map(esc).join(', ')}</b> porque coincide con el nombre del cliente. Cámbialo abajo si no es correcto.</p>` : ''}
      ${conn.status === 'needs_selection' && (conn.assets || []).length ? `<button onclick="openAssetPicker('${esc(conn.id)}')" class="text-sm font-black bg-blue-600 text-white rounded-xl py-2.5"><i class="ph ph-hand-pointing"></i> Elegir cuentas (${conn.assets.length})</button>` : ''}
      ${conn.statusMsg ? `<p class="text-xs font-bold ${conn.status === 'needs_reauth' ? 'text-red-700' : 'text-amber-700'}">${esc(conn.statusMsg)}</p>` : ''}
      ${(conn.assets || []).length ? `<fieldset class="bg-gray-50 rounded-2xl p-4 border border-gray-100"><legend class="text-[10px] font-black text-gray-500 uppercase tracking-widest px-1">Cuentas de este cliente</legend>
        <div class="space-y-2 max-h-48 overflow-y-auto pr-1">${Object.entries(groups).map(([type, list]) => list.map(a => `
          <label class="flex items-center gap-3 text-sm cursor-pointer rounded-lg px-2 py-1.5 hover:bg-white">
            <input type="checkbox" class="w-4 h-4 accent-brand-600 conn-asset" data-conn="${esc(conn.id)}" value="${esc(a.id)}" ${a.selected ? 'checked' : ''} onchange="saveAssetSelection('${esc(conn.id)}')">
            <span class="min-w-0"><span class="block font-bold text-gray-900 truncate">${esc(a.name)}</span><span class="block text-[10px] font-bold text-gray-400 uppercase">${esc(ASSET_LABEL[type] || type)}</span></span>
          </label>`).join('')).join('')}</div></fieldset>` : ''}
      <dl class="grid grid-cols-2 gap-2 text-[11px]">
        <div><dt class="font-black text-gray-400 uppercase">Última sync</dt><dd class="font-bold text-gray-700">${ago(conn.lastSyncAt)}</dd></div>
        <div><dt class="font-black text-gray-400 uppercase">Acceso</dt><dd class="font-bold ${expiry && expiry < Date.now() + 7 * 86400000 ? 'text-amber-600' : 'text-gray-700'}">${expiry ? 'renovar ' + until(expiry) : conn.expiresAt && conn.lastRefreshAt ? 'se renueva solo' : 'sin vencimiento'}</dd></div>
      </dl>
      ${conn.lastError ? `<p class="text-[11px] text-gray-500 bg-gray-50 rounded-lg p-2 border border-gray-100"><strong>Aviso:</strong> ${esc(conn.lastError.slice(0, 240))}</p>` : ''}
      ${p.id === 'meta' ? `<button onclick="openPermissions('${esc(conn.id)}')" class="text-xs font-black text-brand-700 bg-brand-50 border border-brand-100 rounded-xl py-2 hover:bg-brand-100"><i class="ph ph-shield-check"></i> Revisar permisos (mensajes, comentarios, publicar)</button>` : ''}
      <div class="mt-auto grid grid-cols-3 gap-2">
        <button onclick="syncOneConnection('${esc(conn.id)}', this)" class="text-xs font-black bg-brand-600 text-white hover:bg-black px-3 py-2.5 rounded-xl flex items-center justify-center gap-1 transition-colors"><i class="ph ph-arrows-clockwise"></i> Sync</button>
        <a href="${startUrl}" onclick="return connectPopup(event, '${esc(p.id)}', this)" class="text-xs font-black ${conn.status === 'needs_reauth' ? 'bg-red-600 text-white hover:bg-red-700' : 'bg-gray-100 hover:bg-gray-200 text-gray-800'} px-3 py-2.5 rounded-xl flex items-center justify-center gap-1 transition-colors"><i class="ph ph-plug"></i> Reconectar</a>
        <button onclick="disconnect('${esc(conn.id)}', '${esc(p.name)}')" class="text-xs font-black bg-white border border-gray-200 hover:border-red-300 hover:text-red-600 px-3 py-2.5 rounded-xl flex items-center justify-center gap-1 transition-colors"><i class="ph ph-plugs"></i> Quitar</button>
      </div></article>`;
  }).join('') + addAdminCard(p, conns, startUrl) + (p.id === 'whatsapp' ? `<div class="bg-white rounded-3xl border border-dashed border-gray-300 p-5">${waTokenButton(client)}</div>` : '');
}

// ---------- WhatsApp con token permanente (la forma más estable para negocios)
function waTokenButton(client) {
  return `<button onclick="openWaToken('${esc(client.id)}')" class="w-full text-center text-sm font-black bg-green-600 text-white hover:bg-green-700 px-4 py-3 rounded-xl flex items-center justify-center gap-2"><i class="ph ph-key"></i> Conectar con token permanente</button>
    <p class="text-[11px] text-gray-500 mt-2">Recomendado: no vence y no depende de tu sesión de Facebook.</p>`;
}
function openWaToken(clientId) {
  const c = document.getElementById('dialog-container');
  c.innerHTML = `<div class="fixed inset-0 z-[200] bg-gray-900/60 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="wat-h" onclick="if(event.target===this)this.remove()">
    <form class="bg-white rounded-3xl shadow-2xl w-full max-w-lg p-6 space-y-4" onsubmit="event.preventDefault(); saveWaToken('${esc(clientId)}', this)">
      <h2 id="wat-h" class="text-lg font-black flex items-center gap-2"><i class="ph-fill ph-whatsapp-logo text-green-600"></i> WhatsApp con token permanente</h2>
      <ol class="text-xs text-gray-600 space-y-1.5 list-decimal pl-4 bg-gray-50 rounded-2xl p-4">
        <li>En <b>business.facebook.com</b> → Configuración → <b>Usuarios del sistema</b>, crea uno (rol Administrador).</li>
        <li>Asígnale tu <b>app</b> y tu <b>cuenta de WhatsApp</b> con control total.</li>
        <li>Da clic en <b>Generar token</b>, elige tu app, vencimiento <b>Nunca</b> y marca <b>whatsapp_business_management</b> y <b>whatsapp_business_messaging</b>.</li>
        <li>El <b>ID de la cuenta de WhatsApp Business</b> está en WhatsApp Manager → Configuración de la cuenta.</li>
      </ol>
      <label class="block text-xs font-black text-gray-600">ID de la cuenta de WhatsApp Business (WABA)
        <input name="waba" inputmode="numeric" required placeholder="Ej. 104857392012345" class="mt-1 w-full border border-gray-300 rounded-xl p-2.5 text-sm font-bold"></label>
      <label class="block text-xs font-black text-gray-600">Token permanente
        <input name="token" type="password" autocomplete="off" required placeholder="EAAG…" class="mt-1 w-full border border-gray-300 rounded-xl p-2.5 text-sm font-mono"></label>
      <p class="text-[11px] text-gray-500"><i class="ph ph-lock-key"></i> Se guarda cifrado en tu servidor. No lo compartas por chat ni correo.</p>
      <div class="flex gap-2"><button type="button" onclick="document.getElementById('dialog-container').innerHTML=''" class="flex-1 border rounded-xl py-2.5 text-sm font-black">Cancelar</button>
        <button class="flex-1 bg-green-600 text-white rounded-xl py-2.5 text-sm font-black">Verificar y conectar</button></div>
    </form></div>`;
  c.querySelector('input[name=waba]').focus();
}
async function saveWaToken(clientId, form) {
  const btn = form.querySelector('button:not([type])'); btn.disabled = true; btn.textContent = 'Verificando con Meta…';
  try {
    const r = await api('/api/connections/token/whatsapp', { method: 'POST', body: { clientId, wabaId: form.waba.value, token: form.token.value } });
    document.getElementById('dialog-container').innerHTML = '';
    showToast(`WhatsApp conectado: ${(r.connection.assets || []).map(a => a.name).join(', ')}`, 'green');
    renderConnectionsView();
  } catch (e) { showToast(e.message, 'red'); btn.disabled = false; btn.textContent = 'Verificar y conectar'; }
}

async function saveAssetSelection(connId, idsOverride) {
  const ids = idsOverride || [...document.querySelectorAll(`.conn-asset[data-conn="${CSS.escape(connId)}"]:checked`)].map(i => i.value);
  try {
    await api(`/api/connections/${encodeURIComponent(connId)}/assets`, { method: 'PATCH', body: { selected: ids, sync: true } });
    showToast(ids.length ? 'Cuentas guardadas. Las métricas se descargan en segundo plano.' : 'Sin cuentas seleccionadas: no se descargarán métricas.', ids.length ? 'green' : 'red');
    delete Server.analytics[state.activeClientId];
    renderConnectionsView(); refreshServerSide(); if (ids.length) watchSync();
  } catch (e) { showToast(e.message, 'red'); }
}

// ---------- conexión rápida: ventana emergente, cuentas ya autorizadas y selección asistida
let AUTH_ACCOUNTS = [];
const keyGroupOf = (id) => ({ whatsapp: 'meta', google_ads: 'google', youtube: 'google', ga4: 'google' })[id] || id;
const reuseOptions = (p, client) => AUTH_ACCOUNTS.filter(a => a.provider === p.id && !a.clients.some(x => x.clientId === client.id));
function reuseButton(p, client) {
  const opts = reuseOptions(p, client); if (!opts.length) return '';
  return opts.slice(0, 2).map(a => `<button onclick="openReuse('${esc(a.id)}')" class="mt-auto text-sm font-black text-white bg-brand-600 hover:bg-black px-4 py-3 rounded-xl flex items-center justify-center gap-2"><i class="ph ph-lightning"></i> Usar ${esc(a.account?.name || 'cuenta conectada')} <span class="text-[10px] font-bold opacity-70">(${a.assets.length} cuentas)</span></button>`).join('');
}
function quickStart(providers, conns, c) {
  const opts = AUTH_ACCOUNTS.filter(a => !a.clients.some(x => x.clientId === c.id));
  if (conns.length || !opts.length) return '';
  return `<div class="mb-6 rounded-3xl border-2 border-brand-200 bg-brand-50 p-5 flex flex-col md:flex-row md:items-center gap-4"><div class="w-12 h-12 rounded-2xl bg-brand-600 text-white flex items-center justify-center text-2xl shrink-0"><i class="ph ph-lightning"></i></div>
    <div class="flex-1"><h3 class="font-black text-gray-900">Conecta ${esc(c.name)} en un clic</h3><p class="text-sm text-gray-600">Ya autorizaste ${opts.map(a => `<b>${esc(a.providerName)}</b> (${esc(a.account?.name || '')})`).join(', ')}. Elige sus páginas sin volver a iniciar sesión.</p></div>
    <div class="flex flex-wrap gap-2">${opts.map(a => `<button onclick="openReuse('${esc(a.id)}')" class="bg-brand-600 hover:bg-brand-700 text-white px-4 py-2.5 rounded-xl text-sm font-black">${esc(a.providerName)}</button>`).join('')}</div></div>`;
}
function connectPopup(ev, providerId, el) {
  const url = el.getAttribute('href') + '&popup=1';
  const w = window.open(url, 'nuwek_oauth', 'width=620,height=760,left=' + Math.max(0, (screen.width - 620) / 2) + ',top=60');
  if (!w) return true; // ventana bloqueada: se usa el flujo normal en la misma pestaña
  ev.preventDefault();
  el.setAttribute('aria-busy', 'true'); el.innerHTML = '<i class="ph ph-circle-notch spin"></i> Esperando autorización…';
  const t = setInterval(() => { if (w.closed) { clearInterval(t); if (state.currentView === 'connections') renderConnectionsView(); } }, 800);
  return false;
}
window.addEventListener('message', (ev) => {
  if (ev.origin !== location.origin || ev.data?.type !== 'nuwek-oauth') return;
  if (!ev.data.ok) { showToast(ev.data.message || 'No se pudo conectar', 'red'); renderConnectionsView(); return; }
  delete Server.analytics[ev.data.clientId]; PROVIDERS = null;
  if (ev.data.status === 'needs_selection') { renderConnectionsView().then(() => openAssetPicker(ev.data.connectionId)); return; }
  showToast(ev.data.autoMatched?.length ? `Conectado: ${ev.data.autoMatched.join(', ')}. Descargando métricas…` : 'Conectado. Descargando métricas en segundo plano…', 'green');
  renderConnectionsView(); watchSync();
});
let syncWatch = null;
function watchSync() {
  clearInterval(syncWatch); let n = 0;
  syncWatch = setInterval(async () => {
    const c = getActiveClient(); if (!c || ++n > 60) return clearInterval(syncWatch);
    try {
      const list = await api('/api/connections?clientId=' + encodeURIComponent(c.id));
      if (!list.some(x => x.syncing)) { clearInterval(syncWatch); delete Server.analytics[c.id]; refreshServerSide(); if (state.currentView === 'connections') renderConnectionsView(); showToast('Métricas listas', 'green'); }
    } catch (e) { clearInterval(syncWatch); }
  }, 3000);
}

function assetPickerHtml({ title, subtitle, assets, preselected, onSave, clientName }) {
  const groups = {}; assets.forEach(a => (groups[a.type] ||= []).push(a));
  const sc = (a) => nameMatch(a.name, clientName);
  return `<div class="fixed inset-0 glass-overlay flex items-center justify-center z-[150] p-4" onclick="if(event.target===this) this.parentElement.innerHTML=''">
    <form class="bg-white rounded-3xl w-full max-w-xl max-h-[88vh] flex flex-col overflow-hidden" role="dialog" aria-modal="true" aria-labelledby="ap-t" onsubmit="event.preventDefault(); ${onSave}">
      <div class="px-6 py-5 border-b bg-gray-50"><h3 id="ap-t" class="font-black text-lg">${title}</h3><p class="text-xs font-bold text-gray-500">${subtitle}</p>
        <input type="search" placeholder="Buscar página o cuenta…" oninput="const q=this.value.toLowerCase(); this.form.querySelectorAll('[data-q]').forEach(x=>x.classList.toggle('hidden', !x.dataset.q.includes(q)))" class="mt-3 w-full border rounded-xl px-3 py-2.5 text-sm"></div>
      <div class="flex-1 overflow-y-auto p-6 space-y-5">${Object.entries(groups).map(([type, list]) => `<fieldset><legend class="text-[10px] font-black uppercase tracking-widest text-gray-500 mb-2">${esc(ASSET_LABEL[type] || type)} (${list.length})</legend><div class="space-y-1">${list.sort((a, b) => sc(b) - sc(a)).map(a => `
        <label data-q="${esc(a.name.toLowerCase())}" class="flex items-center gap-3 rounded-xl px-3 py-2 hover:bg-gray-50 cursor-pointer ${sc(a) >= 0.6 ? 'bg-green-50' : ''}">
          <input type="checkbox" name="a" value="${esc(a.id)}" data-parent="${esc(a.parent || '')}" ${preselected.has(a.id) ? 'checked' : ''} onchange="if(this.checked){ this.form.querySelectorAll('input[data-parent=&quot;'+this.value+'&quot;]').forEach(x=>x.checked=true) }" class="w-4 h-4 accent-brand-600">
          ${a.picture ? `<img src="${esc(a.picture)}" alt="" class="w-8 h-8 rounded-full object-cover" referrerpolicy="no-referrer">` : `<span class="w-8 h-8 rounded-full bg-gray-100 flex items-center justify-center text-gray-400"><i class="ph ph-user"></i></span>`}
          <span class="min-w-0 flex-1"><span class="block font-bold text-sm text-gray-900 truncate">${esc(a.name)}</span>${a.followers ? `<span class="text-[11px] text-gray-500">${fmt(a.followers)} seguidores</span>` : ''}</span>
          ${sc(a) >= 0.6 ? '<span class="text-[10px] font-black text-green-700 bg-white border border-green-200 rounded px-2 py-0.5">Coincide</span>' : ''}
        </label>`).join('')}</div></fieldset>`).join('')}</div>
      <div class="px-6 py-4 border-t flex justify-end gap-2"><button type="button" onclick="document.getElementById('dialog-container').innerHTML=''" class="px-4 py-2.5 rounded-xl border font-bold text-sm">Cancelar</button><button class="px-5 py-2.5 rounded-xl bg-brand-600 text-white font-black text-sm">Guardar y descargar métricas</button></div>
    </form></div>`;
}
function nameMatch(asset, client) {
  const n = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const a = n(asset.replace(/^@/, '')), c = n(client); if (!a || !c) return 0; if (a === c) return 1; if (c.length >= 4 && (a.includes(c) || c.includes(a))) return 0.9;
  const w = String(client).toLowerCase().split(/\s+/).filter(x => x.length > 2); return w.length ? w.filter(x => a.includes(n(x))).length / w.length : 0;
}
async function openAssetPicker(connId) {
  const c = getActiveClient(); const conn = (await api('/api/connections?clientId=' + encodeURIComponent(c.id))).find(x => x.id === connId); if (!conn) return;
  document.getElementById('dialog-container').innerHTML = assetPickerHtml({ title: `¿Qué cuentas son de ${esc(c.name)}?`, subtitle: `${esc(conn.providerName)} · ${esc(conn.account?.name || '')}. Al elegir una página se marca su Instagram.`, assets: conn.assets, preselected: new Set(conn.assets.filter(a => a.selected).map(a => a.id)), clientName: c.name,
    onSave: `const ids=[...this.querySelectorAll('input[name=a]:checked')].map(x=>x.value); document.getElementById('dialog-container').innerHTML=''; saveAssetSelection('${esc(connId)}', ids)` });
}
function openReuse(fromId) {
  const c = getActiveClient(); const a = AUTH_ACCOUNTS.find(x => x.id === fromId); if (!a) return;
  const pre = new Set(); a.assets.forEach(x => { if (nameMatch(x.name, c.name) >= 0.6) pre.add(x.id); }); a.assets.forEach(x => { if (x.parent && pre.has(x.parent)) pre.add(x.id); });
  document.getElementById('dialog-container').innerHTML = assetPickerHtml({ title: `Conectar ${esc(c.name)} con ${esc(a.providerName)}`, subtitle: `Usando la autorización de ${esc(a.account?.name || '')}: no tienes que volver a iniciar sesión.`, assets: a.assets, preselected: pre, clientName: c.name,
    onSave: `reuseSave('${esc(fromId)}', [...this.querySelectorAll('input[name=a]:checked')].map(x=>x.value))` });
}
async function reuseSave(fromId, ids) {
  const c = getActiveClient(); if (!ids.length) return showToast('Elige al menos una cuenta', 'red');
  try { await api(`/api/clients/${encodeURIComponent(c.id)}/connections/reuse`, { method: 'POST', body: { fromConnectionId: fromId, selected: ids } }); document.getElementById('dialog-container').innerHTML = ''; showToast('Conectado. Descargando métricas en segundo plano…', 'green'); delete Server.analytics[c.id]; renderConnectionsView(); refreshServerSide(); watchSync(); }
  catch (e) { showToast(e.message, 'red'); }
}

// ---------- asignación rápida (vista global): cada página a su cliente
async function openBulkAssign(fromId) {
  const a = AUTH_ACCOUNTS.find(x => x.id === fromId); if (!a) return;
  const top = a.assets.filter(x => x.type !== 'ig_account');
  const current = {}; a.clients.forEach(cl => cl.selected.forEach(id => { current[id] = cl.clientId; }));
  const guess = (x) => current[x.id] || (state.clients.map(cl => [cl.id, nameMatch(x.name, cl.name)]).sort((p, q) => q[1] - p[1]).find(([, s]) => s >= 0.6) || [''])[0];
  document.getElementById('dialog-container').innerHTML = `<div class="fixed inset-0 glass-overlay flex items-center justify-center z-[150] p-4" onclick="if(event.target===this) this.parentElement.innerHTML=''"><form class="bg-white rounded-3xl w-full max-w-2xl max-h-[88vh] flex flex-col overflow-hidden" onsubmit="event.preventDefault(); bulkAssignSave('${esc(fromId)}', this)">
    <div class="px-6 py-5 border-b bg-gray-50"><h3 class="font-black text-lg">Asignar cuentas a clientes</h3><p class="text-xs font-bold text-gray-500">${esc(a.providerName)} · ${esc(a.account?.name || '')}. Las coincidencias por nombre ya vienen elegidas; el Instagram ligado a cada página se asigna con ella.</p></div>
    <div class="flex-1 overflow-y-auto divide-y">${top.map(x => `<div class="flex items-center gap-3 px-6 py-3"><span class="flex-1 min-w-0"><b class="block text-sm truncate">${esc(x.name)}</b><span class="text-[11px] text-gray-500">${esc(ASSET_LABEL[x.type] || x.type)}${a.assets.filter(y => y.parent === x.id).map(y => ' · ' + esc(y.name)).join('')}</span></span>
      <select name="${esc(x.id)}" class="text-sm font-bold border rounded-xl px-3 py-2 max-w-[220px]"><option value="">— Ninguno —</option>${state.clients.map(cl => `<option value="${esc(cl.id)}" ${guess(x) === cl.id ? 'selected' : ''}>${esc(cl.name)}</option>`).join('')}</select></div>`).join('')}</div>
    <div class="px-6 py-4 border-t flex justify-end gap-2"><button type="button" onclick="document.getElementById('dialog-container').innerHTML=''" class="px-4 py-2.5 rounded-xl border font-bold text-sm">Cancelar</button><button class="px-5 py-2.5 rounded-xl bg-brand-600 text-white font-black text-sm">Asignar y sincronizar</button></div></form></div>`;
}
async function bulkAssignSave(fromId, form) {
  const a = AUTH_ACCOUNTS.find(x => x.id === fromId); const assignments = {};
  for (const sel of form.querySelectorAll('select')) if (sel.value) { assignments[sel.name] = sel.value; a.assets.filter(y => y.parent === sel.name).forEach(y => { assignments[y.id] = sel.value; }); }
  if (!Object.keys(assignments).length) return showToast('Asigna al menos una cuenta', 'red');
  try { const r = await api(`/api/connections/${encodeURIComponent(fromId)}/assign`, { method: 'POST', body: { assignments } }); document.getElementById('dialog-container').innerHTML = ''; showToast(`${r.length} cliente(s) conectados. Descargando métricas…`, 'green'); Server.analytics = {}; renderConnectionsView(); refreshServerSide(); }
  catch (e) { showToast(e.message, 'red'); }
}

async function syncOneConnection(id, btn) {
  btn.setAttribute('aria-busy', 'true'); btn.innerHTML = '<i class="ph ph-circle-notch spin"></i>';
  try {
    const r = await api(`/api/connections/${encodeURIComponent(id)}/sync`, { method: 'POST' });
    if (r.skipped) showToast('Primero elige qué cuentas pertenecen a este cliente.', 'red');
    else if (r.ok) showToast(r.warnings?.length ? `Actualizado con ${r.warnings.length} aviso(s)` : 'Métricas actualizadas', 'green');
    else showToast(r.error || 'No se pudo sincronizar', 'red');
    delete Server.analytics[state.activeClientId];
  } catch (e) { showToast(e.message, 'red'); }
  renderConnectionsView(); refreshServerSide();
}

async function syncAllConnections() {
  const c = getActiveClient(); if (!c) return;
  const btn = document.getElementById('btn-sync-all-conn');
  if (btn) { btn.setAttribute('aria-busy', 'true'); btn.innerHTML = '<i class="ph ph-circle-notch spin"></i> Sincronizando…'; }
  try {
    const r = await api(`/api/clients/${encodeURIComponent(c.id)}/sync`, { method: 'POST' });
    Server.analytics[c.id] = r.analytics;
    const bad = r.results.filter(x => x.ok === false);
    showToast(bad.length ? `${bad.length} conexión(es) con error: ${bad[0].error}` : `Listo: ${r.results.length} conexión(es) actualizadas`, bad.length ? 'red' : 'green');
  } catch (e) { showToast(e.message, 'red'); }
  renderConnectionsView(); refreshServerSide();
}

function disconnect(id, name) {
  openConfirm('Quitar conexión', `Se quita ${name} solo de este cliente y se borran sus métricas guardadas aquí. Las demás marcas conectadas con la misma cuenta siguen funcionando. Podrás volver a conectarla cuando quieras.`, async () => {
    try { await api(`/api/connections/${encodeURIComponent(id)}`, { method: 'DELETE' }); showToast('Conexión eliminada', 'brand'); delete Server.analytics[state.activeClientId]; }
    catch (e) { showToast(e.message, 'red'); }
    renderConnectionsView(); refreshServerSide();
  });
}

async function renderConnLog(clientId) {
  const el = document.getElementById('conn-log'); if (!el) return;
  const log = (Server.health?.log || []).filter(l => l.clientId === clientId).slice(0, 15);
  el.innerHTML = log.length ? `<ul class="divide-y divide-gray-100">${log.map(l => `<li class="py-2 flex gap-3"><span class="w-24 shrink-0 font-bold text-gray-400">${ago(l.at)}</span><span class="font-bold text-gray-700 w-28 shrink-0">${esc(l.provider)} · ${esc(l.action)}</span><span class="${l.result === 'error' ? 'text-red-600' : 'text-gray-600'}">${esc(l.message)}</span></li>`).join('')}</ul>` : 'Sin actividad todavía.';
}

// ---------- vista global (sin cliente seleccionado)
async function renderGlobalHealth(root) {
  const [providers, conns, authorized] = await Promise.all([loadProviders(), api('/api/connections'), api('/api/authorized-accounts').catch(() => [])]);
  AUTH_ACCOUNTS = authorized;
  const pname = Object.fromEntries(providers.map(p => [p.id, p.name]));
  const rows = state.clients.map(c => {
    const mine = conns.filter(x => x.clientId === c.id);
    return `<tr class="hover:bg-gray-50"><td class="px-6 py-4 font-black text-gray-900">${esc(c.name)}</td>
      <td class="px-6 py-4"><div class="flex flex-wrap gap-2">${mine.length ? mine.map(x => `<span class="inline-flex items-center gap-1 text-[11px] font-bold border rounded-lg px-2 py-1 ${STATUS_UI[x.status]?.cls || ''}">${esc(pname[x.provider] || x.provider)}</span>`).join('') : '<span class="text-xs text-gray-400 font-bold">Sin redes conectadas</span>'}</div></td>
      <td class="px-6 py-4 text-xs font-bold text-gray-500">${ago(Math.max(0, ...mine.map(x => x.lastSyncAt || 0)) || null)}</td>
      <td class="px-6 py-4 text-right"><button class="text-xs font-black bg-brand-600 text-white px-4 py-2 rounded-xl hover:bg-black" onclick="changeActiveClient('${esc(c.id)}')">Gestionar</button></td></tr>`;
  }).join('');
  const h = Server.health || {};
  root.innerHTML = `
    <div class="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
      ${[['Conexiones', h.total, 'plugs-connected', 'text-gray-900'], ['Activas', h.active, 'check-circle', 'text-green-600'], ['Vencen pronto', (h.expiring || 0) + (h.needsSelection || 0), 'clock-countdown', 'text-amber-600'], ['Sin acceso', h.needsReauth, 'warning-octagon', 'text-red-600']].map(([l, v, i, cl]) => `
      <div class="bg-white p-5 rounded-3xl border border-gray-200"><p class="text-[10px] font-black text-gray-400 uppercase tracking-widest">${l}</p><p class="text-3xl font-black ${cl} mt-1 flex items-center gap-2"><i class="ph ph-${i} text-2xl" aria-hidden="true"></i>${v || 0}</p></div>`).join('')}
    </div>
    ${authorized.filter(a => a.assets.filter(x => x.type !== 'ig_account').length > 1).length ? `<div class="bg-white rounded-3xl border border-gray-200 p-5 mb-6"><h2 class="font-black text-gray-900"><i class="ph ph-lightning text-brand-600"></i> Asignación rápida</h2><p class="text-sm text-gray-500 mb-3">Conectaste una vez y tienes acceso a varias páginas: repártelas entre tus clientes en un solo paso.</p><div class="flex flex-wrap gap-2">${authorized.filter(a => a.assets.filter(x => x.type !== 'ig_account').length > 1).map(a => `<button onclick="openBulkAssign('${esc(a.id)}')" class="text-sm font-black border rounded-xl px-4 py-2.5 hover:bg-gray-50">${esc(a.providerName)} · ${esc(a.account?.name || '')} <span class="text-gray-400">(${a.assets.length})</span></button>`).join('')}</div></div>` : ''}
    <div class="bg-white rounded-3xl border border-gray-200 overflow-hidden">
      <div class="px-6 py-4 border-b bg-gray-50 flex flex-wrap justify-between gap-2"><h2 class="font-black text-gray-900">Salud de conexiones por cliente</h2><p class="text-xs font-bold text-gray-500">Última sincronización automática: ${h.lastDailySync ? ago(new Date(h.lastDailySync).getTime()) : 'pendiente'}</p></div>
      <div class="overflow-x-auto"><table class="min-w-full text-sm"><thead><tr class="text-left text-gray-500"><th class="px-6 py-3 font-black">Cliente</th><th class="px-6 py-3 font-black">Redes</th><th class="px-6 py-3 font-black">Última sync</th><th></th></tr></thead><tbody class="divide-y divide-gray-100">${rows || '<tr><td colspan="4" class="p-6 text-center text-gray-400 font-bold">Crea un cliente para empezar.</td></tr>'}</tbody></table></div>
    </div>`;
}

// ---------- link de conexión para el cliente
async function openInviteModal() {
  const c = getActiveClient(); if (!c) return;
  const box = document.getElementById('modal-container');
  box.innerHTML = `<div class="fixed inset-0 glass-overlay flex items-center justify-center z-50 animate-fade-in p-4" onclick="if(event.target===this) closeModal()">
    <div class="bg-white rounded-3xl shadow-2xl w-full max-w-lg overflow-hidden border border-gray-200" role="dialog" aria-modal="true" aria-labelledby="inv-title">
      <div class="px-8 py-6 border-b border-gray-100 flex justify-between items-center bg-gray-50"><h3 id="inv-title" class="font-black text-gray-900 text-xl">Link de conexión para ${esc(c.name)}</h3><button onclick="closeModal()" class="text-gray-400 hover:text-gray-900" aria-label="Cerrar"><i class="ph ph-x text-lg"></i></button></div>
      <div class="p-8 space-y-5" id="inv-body"><p class="text-sm text-gray-600">Tu cliente abre el link, inicia sesión en cada red y autoriza. No necesita cuenta en el panel ni compartir contraseñas.</p><div class="h-14 rounded-xl bg-gray-100 animate-pulse"></div></div>
    </div></div>`;
  try {
    const list = await api(`/api/clients/${encodeURIComponent(c.id)}/invites`);
    const inv = list[0] || await api(`/api/clients/${encodeURIComponent(c.id)}/invites`, { method: 'POST', body: { days: 14 } });
    const msg = `Hola, para conectar las redes de ${c.name} con nuestro panel abre este link y autoriza cada red (no necesitas compartir contraseñas): ${inv.url}`;
    document.getElementById('inv-body').innerHTML = `
      <p class="text-sm text-gray-600">Tu cliente abre el link, inicia sesión en cada red y autoriza. No necesita cuenta en el panel ni compartir contraseñas.</p>
      <div><label for="inv-url" class="block text-[10px] font-black text-gray-500 uppercase mb-2">Link (vence ${new Date(inv.expiresAt).toLocaleDateString('es-MX', { day: 'numeric', month: 'short' })})</label>
      <div class="flex gap-2"><input id="inv-url" readonly value="${esc(inv.url)}" class="flex-1 min-w-0 text-sm font-mono border-gray-300 rounded-xl p-3 border bg-gray-50" onclick="this.select()">
      <button onclick="copyText(document.getElementById('inv-url').value, this)" class="px-4 rounded-xl bg-brand-600 text-white text-sm font-black hover:bg-black">Copiar</button></div></div>
      ${Server.me?.publicUrl?.includes('localhost') ? '<p class="text-xs font-bold text-amber-700 bg-amber-50 border border-amber-200 rounded-xl p-3">El servidor corre en <code>localhost</code>: el link solo funciona en esta computadora. Para enviarlo a clientes, publica el servidor (ver README) y define PUBLIC_URL.</p>' : ''}
      <div class="grid grid-cols-2 gap-3">
        <a href="https://wa.me/?text=${encodeURIComponent(msg)}" target="_blank" rel="noopener" class="text-center text-sm font-black text-white bg-[#25d366] hover:brightness-95 px-4 py-3 rounded-xl flex items-center justify-center gap-2"><i class="ph-fill ph-whatsapp-logo"></i> Enviar por WhatsApp</a>
        <a href="${esc(inv.url)}" target="_blank" rel="noopener" class="text-center text-sm font-black bg-gray-100 hover:bg-gray-200 px-4 py-3 rounded-xl flex items-center justify-center gap-2"><i class="ph ph-eye"></i> Ver como cliente</a>
      </div>
      <button onclick="revokeInvite('${esc(inv.token)}')" class="text-xs font-bold text-gray-500 hover:text-red-600">Desactivar este link y crear uno nuevo</button>`;
  } catch (e) { document.getElementById('inv-body').innerHTML = `<p class="text-sm font-bold text-red-600">${esc(e.message)}</p>`; }
}
async function revokeInvite(token) { await api('/api/invites/' + encodeURIComponent(token), { method: 'DELETE' }); openInviteModal(); }
async function copyText(text, btn) {
  try { await navigator.clipboard.writeText(text); } catch (e) { const i = document.getElementById('inv-url'); i?.select(); document.execCommand('copy'); }
  if (btn) { const t = btn.textContent; btn.textContent = '¡Copiado!'; setTimeout(() => btn.textContent = t, 1500); }
}

// ---------------------------------------------------------------- varios administradores
function addAdminCard(p, conns, startUrl) {
  const names = conns.map(c => c.account?.name).filter(Boolean);
  return `<article role="listitem" class="rounded-3xl border border-dashed border-gray-300 p-5 flex flex-col gap-3 bg-gray-50/60">
    <div class="flex items-center gap-2"><i class="ph ph-user-plus text-xl" style="color:${esc(p.color)}"></i><h3 class="font-black text-gray-900 text-sm">Agregar otro administrador de ${esc(p.name)}</h3></div>
    <p class="text-xs text-gray-500">Úsalo cuando otra persona${names.length ? ` (no ${esc(names.join(', '))})` : ''} administra otras páginas o perfiles de este cliente. Cada administrador queda como una conexión aparte y todo se suma en reportes, bandeja y publicaciones.</p>
    <button onclick="openAddAdmin('${esc(p.id)}', '${esc(p.name)}', '${esc(startUrl)}')" class="mt-auto text-xs font-black bg-white border border-gray-300 hover:bg-gray-100 rounded-xl py-2.5"><i class="ph ph-plus"></i> Agregar administrador</button></article>`;
}
function openAddAdmin(pid, pname, startUrl) {
  const box = document.getElementById('dialog-container');
  box.innerHTML = `<div class="fixed inset-0 glass-overlay flex items-center justify-center z-[150] p-4" onclick="if(event.target===this) this.parentElement.innerHTML=''">
    <div class="bg-white rounded-3xl shadow-2xl w-full max-w-lg overflow-hidden" role="dialog" aria-modal="true" aria-labelledby="aa-t">
      <div class="px-7 py-5 border-b bg-gray-50 flex justify-between"><h3 id="aa-t" class="font-black text-lg">Otro administrador de ${esc(pname)}</h3><button onclick="document.getElementById('dialog-container').innerHTML=''" aria-label="Cerrar" class="text-gray-400"><i class="ph ph-x"></i></button></div>
      <div class="p-7 space-y-5 text-sm">
        <section><h4 class="font-black">Opción 1 · La otra persona conecta desde su celular o computadora (recomendado)</h4>
          <p class="text-gray-600 mt-1">Mándale el link de conexión del cliente. Inicia sesión con su propia cuenta, autoriza y elige sus páginas. No te comparte contraseñas.</p>
          <button onclick="document.getElementById('dialog-container').innerHTML=''; openInviteModal()" class="mt-2 text-xs font-black bg-brand-600 text-white rounded-xl px-4 py-2.5"><i class="ph ph-link"></i> Obtener link para enviar</button></section>
        <section><h4 class="font-black">Opción 2 · Conectar aquí con otra cuenta</h4>
          <ol class="list-decimal ml-5 text-gray-600 mt-1 space-y-1"><li>Abre ${pid === 'meta' || pid === 'whatsapp' ? '<a class="underline" href="https://www.facebook.com" target="_blank" rel="noopener">facebook.com</a>' : 'la red'} en este navegador y <b>cierra sesión</b> (o usa una ventana de incógnito con el panel en <code>localhost:3010</code>).</li><li>Pulsa el botón y entra con la cuenta del otro administrador.</li><li>Elige solo las páginas o perfiles de este cliente.</li></ol>
          <a href="${esc(startUrl)}" onclick="document.getElementById('dialog-container').innerHTML=''; return connectPopup(event, '${esc(pid)}', this)" class="mt-2 inline-flex text-xs font-black bg-brand-600 text-white rounded-xl px-4 py-2.5"><i class="ph ph-plug"></i>&nbsp;Conectar con otra cuenta</a></section>
      </div></div></div>`;
}

// ---------------------------------------------------------------- diagnóstico de permisos
async function openPermissions(connId) {
  const box = document.getElementById('dialog-container');
  const shell = (body) => `<div class="fixed inset-0 glass-overlay flex items-center justify-center z-[150] p-4" onclick="if(event.target===this) this.parentElement.innerHTML=''">
    <div class="bg-white rounded-3xl shadow-2xl w-full max-w-xl overflow-hidden flex flex-col max-h-[90vh]" role="dialog" aria-modal="true" aria-labelledby="pm-t">
      <div class="px-7 py-5 border-b bg-gray-50 flex justify-between"><h3 id="pm-t" class="font-black text-lg">Permisos de la conexión</h3><button onclick="document.getElementById('dialog-container').innerHTML=''" aria-label="Cerrar" class="text-gray-400"><i class="ph ph-x"></i></button></div>
      <div class="p-7 overflow-y-auto text-sm space-y-4">${body}</div></div></div>`;
  box.innerHTML = shell('<div class="h-24 rounded-xl bg-gray-100 animate-pulse"></div>');
  try {
    const r = await api(`/api/connections/${encodeURIComponent(connId)}/permissions`);
    const bad = r.features.filter(f => !f.ok);
    box.innerHTML = shell(`
      <p class="text-gray-600">Cuenta: <b>${esc(r.account)}</b>${r.live ? ' · revisado ahora con Meta' : r.demo ? ' · datos simulados' : ' · según la última conexión'}${r.error ? `<br><span class="text-amber-700 text-xs">${esc(r.error)}</span>` : ''}</p>
      <ul class="space-y-2">${r.features.map(f => `<li class="flex gap-3 items-start rounded-xl border ${f.ok ? 'border-green-200 bg-green-50' : 'border-amber-200 bg-amber-50'} p-3">
        <i class="ph-fill ${f.ok ? 'ph-check-circle text-green-600' : 'ph-warning-circle text-amber-600'} text-xl shrink-0"></i>
        <div><p class="font-black text-gray-900">${esc(f.label)}</p>${f.ok ? '' : `<p class="text-xs text-gray-700 mt-1">${f.missing.length ? `Falta: <code>${f.missing.map(esc).join('</code>, <code>')}</code>${f.declined.length ? ' (se desmarcó al conectar)' : ''}` : ''}${f.noAsset ? ` ${esc(f.noAsset)}` : ''}</p>`}</div></li>`).join('')}</ul>
      ${bad.length ? `<div class="rounded-2xl border border-gray-200 p-4"><p class="font-black mb-2">Cómo activar lo que falta</p><ol class="list-decimal ml-5 space-y-2 text-gray-700">${r.steps.map(x => `<li>${esc(x)}</li>`).join('')}</ol></div>
        <button onclick="document.getElementById('dialog-container').innerHTML=''; document.querySelector('a[href*=&quot;/oauth/start/meta&quot;]')?.click()" class="w-full text-sm font-black bg-brand-600 text-white rounded-xl py-3"><i class="ph ph-plug"></i> Ya lo hice: reconectar Meta</button>`
      : '<p class="font-black text-green-700"><i class="ph ph-confetti"></i> Todo listo: puedes contestar mensajes y comentarios desde la Bandeja.</p>'}`);
  } catch (e) { box.innerHTML = shell(`<p class="text-red-600 font-bold">${esc(e.message)}</p>`); }
}
