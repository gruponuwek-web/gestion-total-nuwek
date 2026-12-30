/* app.js — Instalar el panel como aplicación, ajustes y respaldo/migración. */

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
}
let installEvt = null;
addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault(); installEvt = e;
  const b = document.getElementById('install-app'); if (b) { b.classList.remove('hidden'); b.classList.add('flex'); }
});
addEventListener('appinstalled', () => { document.getElementById('install-app')?.classList.add('hidden'); showToast('¡Listo! Abre Grupo Nuwek desde tu escritorio o menú de inicio.', 'green'); });
const isInstalled = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone;
async function installApp() {
  if (installEvt) { installEvt.prompt(); const r = await installEvt.userChoice; if (r.outcome === 'accepted') installEvt = null; return; }
  openSettings('app');
}

const SET = { tab: 'internet', data: null, poll: null };
const KEY_GROUPS = [
  ['meta', 'Facebook, Instagram y WhatsApp (Meta)', 'meta-logo', '#0866ff', ['meta', 'whatsapp'], 'https://developers.facebook.com/apps/'],
  ['tiktok', 'TikTok', 'tiktok-logo', '#111111', ['tiktok'], 'https://developers.tiktok.com/apps/'],
  ['tiktok_ads', 'TikTok Ads', 'tiktok-logo', '#fe2c55', ['tiktok_ads'], 'https://business-api.tiktok.com/portal/apps'],
  ['google', 'Google Ads, YouTube y GA4', 'google-logo', '#4285f4', ['google_ads', 'youtube', 'ga4'], 'https://console.cloud.google.com/apis/credentials'],
  ['linkedin', 'LinkedIn', 'linkedin-logo', '#0a66c2', ['linkedin'], 'https://www.linkedin.com/developers/apps'],
  ['x', 'X (Twitter)', 'x-logo', '#111111', ['x'], 'https://developer.x.com/en/portal/dashboard'],
];

async function openSettings(tab, focus) {
  if (tab) SET.tab = tab;
  try { const r = await fetch('/api/me', { credentials: 'same-origin' }); if (r.ok) Server.me = await r.json(); } catch (e) { /* sin red */ }
  try { SET.data = await api('/api/settings'); } catch (e) { SET.data = null; }
  renderSettings(focus);
}
function renderSettings(focus) {
  const me = Server.me || {}; const d = SET.data;
  const tabs = [['internet', 'globe-hemisphere-west', 'Internet y acceso'], ['keys', 'key', 'Llaves de las redes'], ['app', 'device-mobile', 'App'], ['backup', 'database', 'Respaldo']];
  const box = document.getElementById('modal-container');
  box.innerHTML = `<div class="fixed inset-0 glass-overlay flex items-center justify-center z-50 p-4" onclick="if(event.target===this) closeSettings()">
    <div class="bg-white rounded-3xl shadow-2xl w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden" role="dialog" aria-modal="true" aria-labelledby="set-t">
      <div class="px-7 pt-5 border-b bg-gray-50"><div class="flex justify-between items-center"><h3 id="set-t" class="font-black text-xl">Ajustes</h3><button onclick="closeSettings()" class="text-gray-400 hover:text-gray-900" aria-label="Cerrar"><i class="ph ph-x text-lg"></i></button></div>
        <div class="flex gap-5 mt-3 overflow-x-auto no-scrollbar" role="tablist">${tabs.map(([k, i, l]) => `<button role="tab" aria-selected="${SET.tab === k}" onclick="SET.tab='${k}'; renderSettings()" class="pb-3 text-sm whitespace-nowrap border-b-2 ${SET.tab === k ? 'font-black border-brand-600 text-brand-700' : 'font-bold border-transparent text-gray-500'}"><i class="ph ph-${i}"></i> ${l}</button>`).join('')}</div></div>
      <div class="p-7 space-y-6 overflow-y-auto" id="set-body">${!d && ['internet', 'keys'].includes(SET.tab) ? '<p class="text-sm font-bold text-red-600">No se pudieron cargar los ajustes.</p>' : SET.tab === 'internet' ? internetTab(me, d) : SET.tab === 'keys' ? keysTab(d) : SET.tab === 'app' ? appTab() : backupTab()}</div>
    </div></div>`;
  if (focus) document.getElementById('kg-' + focus)?.scrollIntoView({ block: 'start' });
}
function closeSettings() { clearInterval(SET.poll); closeModal(); }
// Solo cuenta como cambio lo que la persona escribió o pegó (no el autollenado del navegador)
document.addEventListener('input', (e) => { if (e.target?.dataset?.key && e.isTrusted && e.inputType) e.target.dataset.typed = '1'; }, true);
const fieldOf = (k) => SET.data?.fields.find(f => f.key === k) || {};
function inputHtml(k, extra = '') {
  const f = fieldOf(k);
  return `<label class="block text-[11px] font-black uppercase text-gray-500">${esc(f.label || k)}${f.source === 'env' ? ' <span class="normal-case font-bold text-gray-400">(viene de .env)</span>' : ''}
    <input data-key="${k}" type="${f.secret ? 'password' : 'text'}" autocomplete="${f.secret && k !== 'APP_PASSWORD' ? 'one-time-code' : k === 'APP_PASSWORD' ? 'new-password' : 'off'}" data-1p-ignore data-lpignore="true" ${f.secret ? 'readonly onfocus="this.removeAttribute(\'readonly\')"' : ''} spellcheck="false" ${f.secret ? `placeholder="${f.set ? esc(f.value) + ' (guardada)' : 'Pégala aquí'}"` : `value="${esc(f.value || '')}" data-orig="${esc(f.value || '')}"`} ${extra} class="mt-1 w-full normal-case text-sm font-mono border rounded-xl p-2.5"></label>${f.help ? `<p class="text-[11px] text-gray-400 -mt-1">${esc(f.help)}</p>` : ''}`;
}
function collect(root) {
  const out = {};
  root.querySelectorAll('[data-key]').forEach(el => { const v = el.value.trim(); if (el.type === 'password' ? v && el.dataset.typed : v !== (el.dataset.orig || '')) out[el.dataset.key] = v; });
  return out;
}
async function saveSettings(values, btn, msgOk) {
  if (!Object.keys(values).length) return showToast('No hay cambios que guardar', 'brand');
  if (btn) { btn.setAttribute('aria-busy', 'true'); btn.dataset.t = btn.innerHTML; btn.innerHTML = '<i class="ph ph-circle-notch spin"></i> Guardando…'; }
  try {
    const r = await api('/api/settings', { method: 'PUT', body: { values } });
    SET.data = r; PROVIDERS = null;
    try { Server.me = await (await fetch('/api/me', { credentials: 'same-origin' })).json(); } catch (e) { /* */ }
    if (r.passwordAdded) document.getElementById('logout-btn')?.classList.remove('hidden');
    showToast(msgOk || (r.changed.length ? 'Guardado. Ya está aplicado, sin reiniciar.' : 'Sin cambios'), 'green');
    renderSettings();
    if (r.changed.some(k => k.startsWith('TUNNEL') || k === 'PUBLIC_URL')) watchTunnel();
    if (state.currentView === 'connections') renderConnectionsView();
  } catch (e) { showToast(e.message, 'red'); if (btn) { btn.removeAttribute('aria-busy'); btn.innerHTML = btn.dataset.t; } }
}
function watchTunnel() {
  clearInterval(SET.poll); let n = 0;
  SET.poll = setInterval(async () => {
    if (++n > 40 || !document.getElementById('set-body')) return clearInterval(SET.poll);
    try { const d = await api('/api/settings'); SET.data = d; Server.me = { ...(Server.me || {}), publicUrl: d.publicUrl, tunnel: d.tunnel }; if (SET.tab === 'internet') renderSettings(); if (d.tunnel.state === 'online' || (d.tunnel.mode === 'quick' && d.tunnel.url) || !d.tunnel.mode) clearInterval(SET.poll); } catch (e) { clearInterval(SET.poll); }
  }, 2000);
}

function internetTab(me, d) {
  const tn = d.tunnel || {}; const url = d.publicUrl || ''; const local = /localhost|127\.0\.0\.1/.test(url);
  const mode = fieldOf('TUNNEL_TOKEN').set ? 'token' : fieldOf('TUNNEL').value === 'quick' ? 'quick' : 'off';
  SET.mode ||= mode;
  const online = tn.state === 'online' && !tn.error || (tn.mode === 'quick' && tn.url && !['offline', 'error'].includes(tn.state) && !tn.error);
  const status = !tn.mode ? (local ? ['amber', 'desktop', 'Solo en esta computadora', 'Los links para clientes no abren fuera de aquí. Activa abajo la publicación gratuita.'] : ['green', 'cloud-check', 'En internet', 'El panel está publicado en un servidor.'])
    : online ? ['green', 'globe-hemisphere-west', tn.mode === 'quick' ? 'En internet · dirección temporal' : 'En internet', tn.mode === 'quick' ? 'Cambia cada vez que se reinicia: úsala para probar. Para clientes, usa tu dominio.' : 'Tus clientes ya pueden abrir sus links desde cualquier lugar.']
    : tn.state === 'offline' ? ['amber', 'wifi-slash', 'Sin internet en esta computadora', tn.error]
    : tn.state === 'online' && tn.error ? ['amber', 'warning', 'El link de internet no responde', tn.error + ' Si no se arregla solo en unos minutos, se reinicia y te llega el link nuevo al celular.']
    : tn.state === 'starting' ? ['blue', 'circle-notch spin', 'Conectando…', 'La primera vez descarga Cloudflare (unos 40 MB). Tarda menos de un minuto.']
    : ['red', 'warning', 'El túnel no está conectado', tn.error || 'Revisa tu internet.'];
  const C = { amber: 'border-amber-200 bg-amber-50', green: 'border-green-200 bg-green-50', blue: 'border-blue-200 bg-blue-50', red: 'border-red-200 bg-red-50' }[status[0]];
  const opt = (k, icon, t, sub) => `<label class="cursor-pointer"><input type="radio" name="tmode" value="${k}" ${SET.mode === k ? 'checked' : ''} onchange="SET.mode='${k}'; renderSettings()" class="sr-only peer"><span class="block h-full border-2 rounded-2xl p-4 peer-checked:border-brand-600 peer-checked:bg-brand-50 hover:border-gray-300"><i class="ph ph-${icon} text-2xl text-brand-600"></i><b class="block text-sm mt-1">${t}</b><span class="block text-xs text-gray-500 mt-1">${sub}</span></span></label>`;
  return `
    <section class="rounded-2xl border p-5 ${C}">
      <h4 class="font-black flex items-center gap-2"><i class="ph ph-${status[1]} text-xl"></i> ${status[2]}</h4><p class="text-sm mt-1">${esc(status[3])}</p>
      ${!local ? `<div class="flex gap-2 mt-3"><input readonly value="${esc(url)}" class="flex-1 min-w-0 text-sm font-mono border rounded-xl p-2.5 bg-white" onclick="this.select()"><button onclick="copyText('${esc(url)}', this)" class="px-4 rounded-xl bg-brand-600 text-white text-sm font-black">Copiar</button><a href="${esc(url)}" target="_blank" rel="noopener" class="px-4 py-2.5 rounded-xl border bg-white text-sm font-black">Abrir</a></div>` : ''}
    </section>
    <section class="space-y-3" id="sec-name">
      <h4 class="font-black">Nombre de la agencia</h4>
      <p class="text-sm text-gray-600">Si tienes un panel por agencia, así sabes siempre en cuál estás. También es el nombre que ven tus clientes en sus links.</p>
      <div class="flex gap-2 items-end"><div class="flex-1">${inputHtml('APP_NAME', 'maxlength="60"')}</div><button onclick="saveSettings(collect(document.getElementById('sec-name')), this, 'Nombre guardado. Recarga la página para verlo arriba.')" class="px-4 py-2.5 rounded-xl bg-brand-600 text-white text-sm font-black mb-0.5">Guardar</button></div>
    </section>
    <section class="space-y-3" id="sec-pass">
      <h4 class="font-black">1. Contraseña del panel</h4>
      <p class="text-sm text-gray-600">${fieldOf('APP_PASSWORD').set ? 'Ya hay una contraseña. Escribe otra solo si quieres cambiarla.' : 'Necesaria antes de publicar el panel: sin ella cualquiera con el link entraría.'}</p>
      <div class="flex gap-2 items-end"><div class="flex-1">${inputHtml('APP_PASSWORD', 'minlength="8"')}</div><button onclick="saveSettings(collect(document.getElementById('sec-pass')), this, 'Contraseña guardada')" class="px-4 py-2.5 rounded-xl bg-brand-600 text-white text-sm font-black mb-0.5">Guardar</button></div>
    </section>
    <section class="space-y-3" id="sec-tunnel">
      <h4 class="font-black">2. Publicar en internet (gratis, desde esta computadora)</h4>
      <div class="grid sm:grid-cols-3 gap-3">${opt('off', 'desktop', 'Apagado', 'Solo funciona en esta computadora.')}${opt('quick', 'flask', 'Prueba rápida', 'Dirección temporal al instante. Sin cuenta ni dominio.')}${opt('token', 'globe', 'Mi dominio', 'Dirección fija (ej. panel.tuagencia.com). Necesita un dominio en Cloudflare.')}</div>
      ${SET.mode === 'token' ? `<ol class="text-xs text-gray-600 list-decimal pl-5 space-y-1 bg-gray-50 border rounded-xl p-4">
          <li>En <a class="text-brand-700 font-bold underline" href="https://one.dash.cloudflare.com" target="_blank" rel="noopener">Cloudflare Zero Trust</a> ve a <b>Networks → Tunnels → Create a tunnel → Cloudflared</b> y ponle nombre.</li>
          <li>Del comando que te muestra, copia solo el <b>token</b> (empieza con <code>eyJ</code>). No ejecutes el comando: el sistema lo hace solo.</li>
          <li>En <b>Public hostname</b>: subdominio <code>panel</code>, tu dominio, tipo <b>HTTP</b>, URL <code>localhost:3010</code>. Guarda.</li>
          <li>Pega aquí el token y tu dirección, y guarda.</li></ol>
        ${inputHtml('TUNNEL_TOKEN')}${inputHtml('PUBLIC_URL', 'placeholder="https://panel.tuagencia.com"')}` : ''}
      <div class="flex justify-end"><button onclick="saveTunnel(this)" class="px-5 py-2.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-sm font-black">${SET.mode === 'off' ? 'Guardar' : 'Guardar y publicar'}</button></div>
    </section>
    ${phoneNoticeHtml(d, mode)}
    <p class="text-xs text-gray-400">Para que se encienda solo al prender la computadora: doble clic una vez en <b>Activar inicio automático</b> (.bat en Windows, .command en Mac). Versión ${esc(me.version || '')}.</p>`;
}
function phoneNoticeHtml(d, mode) {
  const ph = d.phone; if (!ph || mode === 'off') return '';
  return `<section class="space-y-3 border rounded-2xl p-5 bg-violet-50 border-violet-200" id="sec-phone">
      <h4 class="font-black flex items-center gap-2"><i class="ph ph-bell-ringing text-xl text-violet-700"></i> 3. Recibe la dirección nueva en tu celular</h4>
      <p class="text-sm text-gray-700">${mode === 'quick' ? 'Sin dominio propio, la dirección cambia cada vez que la computadora se reinicia o se va la luz.' : 'Si alguna vez cambia la dirección,'} Te llega una notificación con el link nuevo, gratis.</p>
      <ol class="text-sm text-gray-700 list-decimal pl-5 space-y-1">
        <li>Instala la app <b>ntfy</b> en tu celular (<a class="text-brand-700 font-bold underline" href="https://play.google.com/store/apps/details?id=io.heckel.ntfy" target="_blank" rel="noopener">Android</a> · <a class="text-brand-700 font-bold underline" href="https://apps.apple.com/app/ntfy/id1625396347" target="_blank" rel="noopener">iPhone</a>).</li>
        <li>Toca <b>+</b> y escribe este canal (es solo de este panel, no lo compartas):</li></ol>
      <div class="flex gap-2"><input readonly value="${esc(ph.topic)}" class="flex-1 min-w-0 text-sm font-mono border rounded-xl p-2.5 bg-white" onclick="this.select()"><button onclick="copyText('${esc(ph.topic)}', this)" class="px-4 rounded-xl bg-gray-900 text-white text-sm font-black">Copiar</button></div>
      <div class="flex flex-wrap gap-2 items-center"><button onclick="testPhoneNotice(this)" class="px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-sm font-black"><i class="ph ph-paper-plane-tilt"></i> Enviar aviso de prueba</button><span class="text-xs text-gray-500">Si tienes dos paneles, suscríbete al canal de cada uno.</span></div>
    </section>`;
}
async function testPhoneNotice(btn) {
  btn.setAttribute('aria-busy', 'true'); const t = btn.innerHTML; btn.innerHTML = '<i class="ph ph-circle-notch spin"></i> Enviando…';
  try { await api('/api/settings/test/notify', { method: 'POST' }); showToast('Aviso enviado. Revisa tu celular.', 'green'); }
  catch (e) { showToast(e.message, 'red'); }
  btn.removeAttribute('aria-busy'); btn.innerHTML = t;
}
function saveTunnel(btn) {
  const sec = document.getElementById('sec-tunnel'); const v = collect(sec);
  if (SET.mode === 'off') Object.assign(v, { TUNNEL: '', TUNNEL_TOKEN: '' });
  if (SET.mode === 'quick') Object.assign(v, { TUNNEL: 'quick', TUNNEL_TOKEN: '' });
  if (SET.mode === 'token') { v.TUNNEL = ''; if (!fieldOf('TUNNEL_TOKEN').set && !v.TUNNEL_TOKEN) return showToast('Pega el token del túnel', 'red'); if (!v.PUBLIC_URL && /localhost|trycloudflare/.test(SET.data.publicUrl)) return showToast('Escribe tu dirección, ej. https://panel.tuagencia.com', 'red'); }
  if (SET.mode !== 'off' && !fieldOf('APP_PASSWORD').set) return showToast('Primero guarda una contraseña (paso 1)', 'red');
  saveSettings(v, btn, SET.mode === 'off' ? 'El panel ya no está publicado' : 'Publicando… en unos segundos verás la dirección');
}

function keysTab(d) {
  const conf = Object.fromEntries(d.providers.map(p => [p.id, p.configured]));
  return `<p class="text-sm text-gray-600">Pega aquí las llaves de cada app de desarrollador. Se guardan cifradas y se aplican al momento. Las redes sin llaves funcionan en <b>modo demo</b>.</p>
    ${KEY_GROUPS.map(([g, name, icon, color, pids, url]) => { const ok = pids.some(p => conf[p]); const fields = d.fields.filter(f => f.group === g); return `
    <section id="kg-${g}" class="border rounded-2xl overflow-hidden">
      <details ${ok ? '' : 'open'}><summary class="px-5 py-4 flex items-center gap-3 cursor-pointer bg-gray-50"><span class="w-9 h-9 rounded-xl text-white flex items-center justify-center" style="background:${color}"><i class="ph-fill ph-${icon}"></i></span><b class="flex-1">${esc(name)}</b>${ok ? '<span class="text-[10px] font-black uppercase bg-green-50 text-green-700 border border-green-200 rounded px-2 py-1">Configurada</span>' : '<span class="text-[10px] font-black uppercase bg-gray-100 text-gray-600 rounded px-2 py-1">Demo</span>'}</summary>
      <div class="p-5 space-y-3">
        <div class="bg-gray-50 border rounded-xl p-3 text-xs"><b class="block text-gray-600 mb-1">URI de redireccionamiento (pégala en la app de desarrollador):</b>${pids.filter((p, i) => g !== 'google' || i === 0).map(p => `<div class="flex gap-2 items-center mt-1"><code class="flex-1 truncate">${esc(d.redirectUris[p])}</code><button onclick="copyText('${esc(d.redirectUris[p])}', this)" class="font-black text-brand-700">Copiar</button></div>`).join('')}${g === 'google' ? '<p class="text-gray-400 mt-1">Agrega también las de YouTube y GA4 cambiando el final por /youtube y /ga4.</p>' : ''}</div>
        ${fields.map(f => inputHtml(f.key)).join('')}
        <div class="flex flex-wrap gap-2 justify-end items-center"><a href="${url}" target="_blank" rel="noopener" class="text-xs font-bold text-gray-500 hover:text-gray-900 mr-auto">Abrir consola de desarrollador ↗</a>${g === 'meta' && ok ? '<button onclick="testMetaKeys(this)" class="px-4 py-2 rounded-xl border text-sm font-black hover:bg-gray-50">Probar llaves</button>' : ''}<button onclick="saveSettings(collect(document.getElementById('kg-${g}')), this, 'Llaves guardadas. Ya puedes conectar ${esc(name.split(/[ ,]/)[0])}.')" class="px-4 py-2 rounded-xl bg-brand-600 text-white text-sm font-black">Guardar</button></div>
        <p class="text-[11px] text-gray-400">Para borrar una llave guardada aquí y volver a la del archivo .env, deja el campo vacío y usa <button class="underline" onclick="clearGroup('${g}')">quitar llaves de esta red</button>.</p>
      </div></details></section>`; }).join('')}`;
}
function clearGroup(g) {
  const keys = SET.data.fields.filter(f => f.group === g).map(f => f.key);
  openConfirm('Quitar llaves', 'Se borran las llaves guardadas desde el panel para esta red. Si hay llaves en .env, se usarán esas; si no, la red vuelve a modo demo.', () => saveSettings(Object.fromEntries(keys.map(k => [k, ''])), null, 'Llaves quitadas'));
}
async function testMetaKeys(btn) {
  btn.setAttribute('aria-busy', 'true'); const t = btn.textContent; btn.textContent = 'Probando…';
  try { const r = await api('/api/settings/test/meta', { method: 'POST' }); showToast(r.message, r.ok ? 'green' : 'red'); } catch (e) { showToast(e.message, 'red'); }
  btn.removeAttribute('aria-busy'); btn.textContent = t;
}
function appTab() {
  return `<section>
    <h4 class="font-black">Usar como aplicación</h4>
    <p class="text-sm text-gray-600 mt-1">${isInstalled() ? 'Ya lo estás usando como app instalada.' : 'Instálalo y se abrirá en su propia ventana, con ícono en el escritorio y la barra de tareas, sin pestañas ni CMD. Hazlo desde la dirección pública para usarlo también fuera de la oficina.'}</p>
    ${isInstalled() ? '' : `<div class="mt-3 flex flex-wrap gap-2">${installEvt ? '<button onclick="installApp()" class="bg-brand-600 text-white font-black text-sm rounded-xl px-4 py-2.5"><i class="ph ph-download-simple"></i> Instalar ahora</button>' : ''}</div>
    <ul class="text-xs text-gray-600 mt-3 space-y-1 list-disc pl-5"><li><b>Chrome o Edge en Windows/Mac:</b> ícono <i class="ph ph-download-simple"></i> al final de la barra de direcciones → Instalar.</li><li><b>iPhone (Safari):</b> Compartir → Agregar a inicio.</li><li><b>Android (Chrome):</b> menú ⋮ → Instalar app.</li></ul>`}
  </section>`;
}
function backupTab() {
  return `<section>
    <h4 class="font-black">Respaldo y migración</h4>
    <p class="text-sm text-gray-600 mt-1">Descarga todo el panel (clientes, parrillas, ideas, aprobaciones, presentaciones, links y archivos) para guardarlo o pasarlo a otro servidor. Las conexiones a redes no se incluyen: tras restaurar, vuelve a conectar Meta una vez.</p>
    <div class="mt-3 flex flex-wrap gap-2">
      <a href="/api/admin/backup" class="bg-brand-600 text-white font-black text-sm rounded-xl px-4 py-2.5"><i class="ph ph-download-simple"></i> Respaldo completo</a>
      <a href="/api/admin/backup?files=0" class="border font-black text-sm rounded-xl px-4 py-2.5 hover:bg-gray-50">Solo datos (sin archivos)</a>
      <label class="border border-red-200 text-red-700 font-black text-sm rounded-xl px-4 py-2.5 hover:bg-red-50 cursor-pointer"><i class="ph ph-upload-simple"></i> Restaurar un respaldo<input type="file" accept=".json,application/json" class="sr-only" onchange="restoreBackup(this)"></label>
    </div>
    <p id="restore-msg" class="text-sm font-bold mt-2" role="status"></p>
  </section>`;
}
function restoreBackup(input) {
  const f = input.files?.[0]; if (!f) return;
  openConfirm('Restaurar respaldo', `Se reemplazarán los clientes, parrillas y presentaciones de este panel por los del archivo "${f.name}". Las conexiones actuales se conservan.`, async () => {
    const msg = document.getElementById('restore-msg'); if (msg) msg.textContent = 'Subiendo respaldo…';
    try {
      const r = await fetch('/api/admin/restore', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: f });
      const d = await r.json(); if (!r.ok) throw new Error(d.error);
      if (msg) msg.textContent = `Listo: ${d.clients} cliente(s), ${d.reports} presentación(es) y ${d.files} archivo(s). Recargando…`;
      setTimeout(() => location.reload(), 1200);
    } catch (e) { if (msg) msg.textContent = e.message; showToast(e.message, 'red'); }
  });
}
