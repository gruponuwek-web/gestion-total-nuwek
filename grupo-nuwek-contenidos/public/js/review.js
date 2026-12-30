/* review.js — Aprobaciones: el cliente revisa el arte final por link, aprueba o comenta.
   Aplica a un post suelto o a la parrilla completa de un mes. */

const MESES_ES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const monthName = (key) => `${MESES_ES[Number(key.slice(5, 7)) - 1]} ${key.slice(0, 4)}`;
let apprFilter = null, apprSel = null;

/** Mismo efecto que applyOp del servidor: se usa cuando el servidor fusionó cambios del cliente. */
function applyClientOp(op) { applyClientOpTo(state, op); }
function applyClientOpTo(st, op) {
  const c = (st.clients || []).find(x => x.id === op.clientId); if (!c) return;
  if (op.op === 'review') {
    const p = (c.parrilla || []).find(x => x.id === op.postId); if (!p) return;
    if (op.comment) { p.clientComments ||= []; if (!p.clientComments.some(x => x.id === op.comment.id)) p.clientComments.push(op.comment); }
    if (op.decision) { p.review = { ...(p.review || {}), status: op.decision, by: op.name, at: op.at }; if (!['programado', 'publicado'].includes(p.status)) p.status = op.decision; }
  }
  if (op.op === 'review_resolve') {
    const p = (c.parrilla || []).find(x => x.id === op.postId); const cm = p && (p.clientComments || []).find(x => x.id === op.commentId);
    if (cm) { cm.resolved = !!op.resolved; cm.resolvedBy = op.resolved ? op.name : null; }
  }
  if (op.op === 'brief') {
    c.strategy ||= {}; c.briefLog ||= [];
    if (c.briefLog.some(b => b.id === op.id)) return;
    for (const [k, v] of Object.entries(op.answers || {})) { const cur = String(c.strategy[k] || '').trim(); c.strategy[k] = cur ? `${cur}\n\n— Respuesta del cliente (${new Date(op.at).toLocaleDateString('es-MX')}): ${v}` : v; }
    c.briefLog.push({ id: op.id, by: op.name, at: op.at, fields: Object.keys(op.answers || {}) });
  }
}

// ---------- links compartidos
async function createShare(type, scope, title, days = 30) {
  const c = getActiveClient(); if (!c) throw new Error('Selecciona un cliente');
  if (!Server.online) throw new Error('Abre el panel desde el servidor para generar links.');
  await pushState(); // el link debe mostrar lo último que guardaste
  return api(`/api/clients/${encodeURIComponent(c.id)}/shares`, { method: 'POST', body: { type, scope, title, days } });
}

function showShareModal({ title, share, message, note, single }) {
  const box = document.getElementById('dialog-container');
  box.innerHTML = `<div class="fixed inset-0 glass-overlay flex items-center justify-center z-[150] animate-fade-in p-4" onclick="if(event.target===this) this.parentElement.innerHTML=''">
    <div class="bg-white rounded-3xl shadow-2xl w-full max-w-lg overflow-hidden border border-gray-200" role="dialog" aria-modal="true" aria-labelledby="sh-title">
      <div class="px-7 py-5 border-b border-gray-100 flex justify-between items-center bg-gray-50"><h3 id="sh-title" class="font-black text-gray-900 text-lg">${esc(title)}</h3><button onclick="document.getElementById('dialog-container').innerHTML=''" class="text-gray-400 hover:text-gray-900" aria-label="Cerrar"><i class="ph ph-x text-lg"></i></button></div>
      <div class="p-7 space-y-5">
        ${note ? `<p class="text-sm text-gray-600">${note}</p>` : ''}
        <div><label for="sh-url" class="block text-[10px] font-black text-gray-500 uppercase mb-2">Link (vence ${new Date(share.expiresAt).toLocaleDateString('es-MX', { day: 'numeric', month: 'short' })})</label>
          <div class="flex gap-2"><input id="sh-url" readonly value="${esc(share.url)}" class="flex-1 min-w-0 text-sm font-mono border-gray-300 rounded-xl p-3 border bg-gray-50" onclick="this.select()">
          <button onclick="copyText(document.getElementById('sh-url').value, this)" class="px-4 rounded-xl bg-brand-600 text-white text-sm font-black hover:bg-black">Copiar</button></div></div>
        ${Server.me?.publicUrl?.includes('localhost') ? '<p class="text-xs font-bold text-amber-700 bg-amber-50 border border-amber-200 rounded-xl p-3">El servidor corre en <code>localhost</code>: este link solo abre en esta computadora. Publica el servidor (README) para mandarlo a clientes.</p>' : ''}
        ${share.type === 'review' ? `<details class="border border-gray-200 rounded-2xl p-4"><summary class="text-sm font-black cursor-pointer"><i class="ph ph-shield-check text-brand-600"></i> Seguridad del link <span class="text-xs font-bold text-gray-400">(opcional)</span></summary>
          <div class="space-y-3 mt-3">
            <label class="block text-xs font-bold text-gray-600">Contraseña<input id="sh-pw" type="text" autocomplete="off" placeholder="Sin contraseña" class="mt-1 w-full text-sm border border-gray-300 rounded-xl p-2.5"></label>
            <label class="block text-xs font-bold text-gray-600">Vence en<select id="sh-days" class="mt-1 w-full text-sm border border-gray-300 rounded-xl p-2.5">${[[3, '3 días'], [7, '7 días'], [15, '15 días'], [30, '30 días'], [90, '90 días']].map(([d, l]) => `<option value="${d}" ${d === 30 ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
            <label class="flex items-center gap-2 text-sm font-bold"><input id="sh-nodl" type="checkbox" class="accent-brand-600"> Sin descargas (oculta botones de descarga)</label>
            <label class="flex items-center gap-2 text-sm font-bold"><input id="sh-wm" type="checkbox" class="accent-brand-600"> Marca de agua con el nombre de quien revisa</label>
            <button onclick="saveShareSecurity('${share.token}', this)" class="w-full text-sm font-black bg-brand-600 text-white rounded-xl py-2.5">Guardar seguridad</button>
            <p class="text-[11px] text-gray-400">La contraseña se la mandas al cliente por separado. Sin descargas evita los botones de descarga y el clic derecho, pero no impide una captura de pantalla.</p>
          </div></details>` : ''}
        <div class="grid grid-cols-2 gap-3">
          <a href="https://wa.me/?text=${encodeURIComponent(message + ' ' + share.url)}" target="_blank" rel="noopener" class="text-center text-sm font-black text-white bg-[#25d366] hover:brightness-95 px-4 py-3 rounded-xl flex items-center justify-center gap-2"><i class="ph-fill ph-whatsapp-logo"></i> WhatsApp</a>
          <a href="${esc(share.url)}" target="_blank" rel="noopener" class="text-center text-sm font-black bg-gray-100 hover:bg-gray-200 px-4 py-3 rounded-xl flex items-center justify-center gap-2"><i class="ph ph-eye"></i> ${share.type === 'art' ? 'Ver como producción' : 'Ver como cliente'}</a>
        </div>
        ${single ? `<button onclick="cancelArtLink('${esc(share.token)}')" class="w-full text-xs font-bold text-gray-500 hover:text-red-600">Cancelar este link</button>` : ''}
      </div></div></div>`;
  setTimeout(() => document.getElementById('sh-url')?.select(), 50);
}

async function saveShareSecurity(token, btn) {
  try {
    const r = await api('/api/shares/' + encodeURIComponent(token), { method: 'PATCH', body: { password: document.getElementById('sh-pw').value.trim(), days: Number(document.getElementById('sh-days').value), noDownload: document.getElementById('sh-nodl').checked, watermark: document.getElementById('sh-wm').checked } });
    btn.textContent = 'Guardado ✓'; showToast(`Link actualizado${r.hasPassword ? ' con contraseña' : ''} · vence ${new Date(r.expiresAt).toLocaleDateString('es-MX')}`, 'green');
  } catch (e) { showToast(e.message, 'red'); }
}
function markSent(posts) {
  const now = Date.now();
  posts.forEach(p => {
    if (p.review?.status === 'aprobado') return;
    p.review = { sentAt: now }; // reenviar después de corregir vuelve a dejarlo "pendiente"
  });
  saveState();
}

/** Enviar la parrilla (de un mes) al cliente. */
function shareParrillaForReview() {
  const c = getActiveClient();
  if (!c) return showToast('Selecciona un cliente en el filtro de arriba', 'red');
  const months = [...new Set((c.parrilla || []).map(p => (p.date || '').slice(0, 7)).filter(Boolean))].sort();
  if (!months.length) return showToast('La parrilla está vacía: crea posts primero', 'red');
  const pendingBy = (m) => c.parrilla.filter(p => p.date?.startsWith(m) && p.review?.status !== 'aprobado').length;
  const def = months.find(m => pendingBy(m) > 0) || months[months.length - 1];
  const box = document.getElementById('dialog-container');
  box.innerHTML = `<div class="fixed inset-0 glass-overlay flex items-center justify-center z-[150] animate-fade-in p-4" onclick="if(event.target===this) this.parentElement.innerHTML=''">
    <form class="bg-white rounded-3xl shadow-2xl w-full max-w-md overflow-hidden" role="dialog" aria-modal="true" aria-labelledby="sp-t" onsubmit="event.preventDefault(); confirmShareParrilla(this)">
      <div class="px-7 py-5 border-b bg-gray-50"><h3 id="sp-t" class="font-black text-lg">Enviar parrilla a aprobación</h3><p class="text-xs text-gray-500 font-bold mt-1">${esc(c.name)}</p></div>
      <div class="p-7 space-y-4">
        <div><label for="sp-month" class="block text-[10px] font-black text-gray-500 uppercase mb-2">Mes</label>
          <select id="sp-month" class="w-full text-sm font-bold border-gray-300 rounded-xl p-3 border bg-gray-50">${months.map(m => `<option value="${m}" ${m === def ? 'selected' : ''}>${monthName(m)} · ${c.parrilla.filter(p => p.date?.startsWith(m)).length} posts (${pendingBy(m)} por aprobar)</option>`).join('')}</select></div>
        <p class="text-xs text-gray-500">El cliente verá cada post con su arte, copy y hashtags; podrá aprobar uno por uno, aprobar todo o dejar comentarios. Los posts sin arte se muestran con aviso.</p>
      </div>
      <div class="px-7 py-4 border-t bg-gray-50 flex justify-end gap-3"><button type="button" class="px-5 py-2.5 rounded-xl border bg-white font-bold text-sm" onclick="document.getElementById('dialog-container').innerHTML=''">Cancelar</button><button class="px-5 py-2.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white font-black text-sm">Generar link</button></div>
    </form></div>`;
}
async function confirmShareParrilla(form) {
  const c = getActiveClient(); const m = form.querySelector('#sp-month').value;
  const btn = form.querySelector('button:last-child'); btn.setAttribute('aria-busy', 'true'); btn.textContent = 'Generando…';
  try {
    const posts = c.parrilla.filter(p => p.date?.startsWith(m));
    const noArt = posts.filter(p => !(p.assets || []).length && !p.finalLink).length;
    markSent(posts);
    const share = await createShare('review', { month: m }, `Parrilla de ${monthName(m)}`, 45);
    showShareModal({ title: 'Link de la parrilla', share, message: `Hola, te compartimos la parrilla de ${monthName(m)} de ${c.name} para tu aprobación. Puedes aprobar cada publicación o dejarnos tus comentarios aquí:`, note: noArt ? `<strong class="text-amber-700">${noArt} post(s) aún no tienen arte cargado.</strong> El cliente verá el copy y un aviso.` : 'Todos los posts tienen arte cargado.' });
    if (state.currentView === 'approvals') renderApprovals(); else if (state.currentView === 'parrilla') switchView('parrilla');
  } catch (e) { showToast(e.message, 'red'); btn.removeAttribute('aria-busy'); btn.textContent = 'Generar link'; }
}

async function sharePostForReview(postId) {
  const c = getActiveClient(); const p = c?.parrilla.find(x => x.id === postId); if (!p) return;
  try {
    markSent([p]);
    const share = await createShare('review', { postIds: [p.id] }, p.internalTitle || 'Publicación', 30);
    showShareModal({ title: 'Link de aprobación del post', share, message: `Hola, te compartimos "${p.internalTitle}" de ${c.name} para tu aprobación:`, note: (p.assets || []).length ? '' : '<strong class="text-amber-700">Este post aún no tiene arte cargado.</strong>' });
    if (state.currentView === 'approvals') renderApprovals();
  } catch (e) { showToast(e.message, 'red'); }
}

// ---------- vista "Aprobaciones" del panel
function apprGroup(p) {
  if (p.review?.status === 'aprobado') return 'approved';
  if (p.review?.status === 'ajuste') return 'changes';
  if (p.review?.sentAt) return 'waiting';
  return 'unsent';
}

function renderApprovals() {
  const root = document.getElementById('approvals-root'); if (!root) return;
  const c = getActiveClient();
  if (!c) { root.innerHTML = `<div class="bg-yellow-50 border border-yellow-200 text-yellow-800 p-5 rounded-2xl flex items-center gap-3"><i class="ph ph-warning-circle text-2xl"></i><p class="text-sm font-bold">Selecciona un cliente en el filtro de arriba para ver sus aprobaciones.</p></div>`; return; }
  const posts = [...(c.parrilla || [])].filter(p => p.status !== 'publicado').sort((a, b) => (a.date || '').localeCompare(b.date || ''));
  const counts = { waiting: 0, changes: 0, unsent: 0, approved: 0 };
  posts.forEach(p => counts[apprGroup(p)]++);
  if (!apprFilter || (apprFilter !== 'all' && !counts[apprFilter])) apprFilter = ['changes', 'waiting', 'unsent', 'approved'].find(k => counts[k]) || 'all';
  const shown = apprFilter === 'all' ? posts : posts.filter(p => apprGroup(p) === apprFilter);
  if (!apprSel || !shown.some(p => p.id === apprSel)) apprSel = shown[0]?.id || null;
  const tabs = [['changes', 'Cambios solicitados', 'amber'], ['waiting', 'Esperando cliente', 'violet'], ['unsent', 'Sin enviar', 'gray'], ['approved', 'Aprobados', 'green'], ['all', 'Todos', 'gray']];
  root.innerHTML = `
    <div class="bg-white p-5 rounded-3xl border border-gray-200 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4 mb-6">
      <div class="flex items-center gap-4"><div class="w-12 h-12 bg-brand-600 rounded-xl flex items-center justify-center text-white" aria-hidden="true"><i class="ph ph-check-circle text-2xl"></i></div>
        <div><h2 class="text-xl font-black text-gray-900">Aprobaciones de ${esc(c.name)}</h2><p class="text-sm text-gray-500 font-bold">El cliente revisa el arte por link, aprueba o comenta. Todo llega aquí al instante.</p></div></div>
      <div class="flex flex-wrap gap-3"><button onclick="openActiveLinks()" class="bg-white border border-gray-300 hover:bg-gray-50 px-4 py-2.5 rounded-xl text-sm font-black flex items-center gap-2"><i class="ph ph-link"></i> Links activos</button>
        <button onclick="shareParrillaForReview()" class="bg-brand-600 hover:bg-brand-700 text-white px-5 py-2.5 rounded-xl text-sm font-black flex items-center gap-2"><i class="ph ph-paper-plane-tilt"></i> Enviar parrilla del mes</button></div>
    </div>
    <div class="flex gap-2 mb-5 overflow-x-auto no-scrollbar" role="tablist" aria-label="Estado de aprobación">${tabs.map(([k, l, col]) => `<button role="tab" aria-selected="${apprFilter === k}" onclick="apprFilter='${k}'; apprSel=null; renderApprovals()" class="whitespace-nowrap px-4 py-2 rounded-xl text-sm font-black border transition-colors ${apprFilter === k ? 'bg-brand-600 text-white border-gray-900' : 'bg-white text-gray-600 border-gray-200 hover:border-gray-300'}">${l} <span class="ml-1 text-[11px] ${apprFilter === k ? 'text-gray-300' : `text-${col}-600`}">${k === 'all' ? posts.length : counts[k]}</span></button>`).join('')}</div>
    ${posts.length === 0 ? `<div class="bg-white border border-gray-200 rounded-3xl p-12 text-center"><i class="ph ph-calendar-plus text-5xl text-gray-300"></i><h3 class="text-xl font-black mt-3">La parrilla está vacía</h3><p class="text-gray-500 text-sm mt-1">Crea posts en "Parrilla & Planner" y sube su arte final para mandarlos a aprobación.</p><button onclick="switchView('parrilla')" class="mt-5 bg-brand-600 text-white px-5 py-3 rounded-xl text-sm font-black">Ir a la parrilla</button></div>` : `
    <div class="grid grid-cols-1 lg:grid-cols-[360px_1fr] gap-6 items-start">
      <ul class="bg-white border border-gray-200 rounded-3xl overflow-hidden divide-y divide-gray-100 max-h-[70vh] overflow-y-auto" aria-label="Publicaciones">${shown.map(p => `
        <li><button onclick="apprSel='${p.id}'; renderApprovals()" aria-current="${p.id === apprSel}" class="w-full text-left p-4 flex gap-3 items-start transition-colors ${p.id === apprSel ? 'bg-brand-50' : 'hover:bg-gray-50'}">
          ${assetThumb(p)}<span class="min-w-0 flex-1"><span class="block text-sm font-black text-gray-900 truncate">${esc(p.internalTitle || 'Sin título')}</span>
          <span class="block text-[11px] font-bold text-gray-500">${esc(p.date || 'sin fecha')} · ${esc(p.platform)}</span>${reviewBadge(p)}
          ${(p.clientComments || []).length ? `<span class="block text-[10px] font-bold text-brand-600 mt-1"><i class="ph ph-chat-circle"></i> ${(p.clientComments || []).length}</span>` : ''}</span></button></li>`).join('') || '<li class="p-6 text-center text-sm font-bold text-gray-400">Nada en este estado.</li>'}</ul>
      <div id="appr-detail">${apprDetail(c, posts.find(p => p.id === apprSel))}</div>
    </div>`}`;
}

function apprDetail(c, p) {
  if (!p) return '<div class="bg-white border border-gray-200 rounded-3xl p-12 text-center text-gray-400 font-bold">Elige una publicación.</div>';
  const assets = p.assets || [];
  const nVer = (p.artVersions || []).length ? p.artVersions[p.artVersions.length - 1].n || p.artVersions.length : ((p.assets || []).length ? 1 : 0);
  const all = p.clientComments || []; const isCli = (cm) => cm.from === 'cliente' || cm.author === 'Cliente';
  const tcd = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
  const one = (cm, child) => `
    ${!child && nVer > 1 ? `<span class="inline-block text-[10px] font-black uppercase ${(cm.version || 1) === nVer ? 'bg-brand-600 text-white' : 'bg-gray-200 text-gray-600'} px-1.5 py-0.5 rounded mb-1">Sobre la versión ${cm.version || 1}${(cm.version || 1) === nVer ? ' (actual)' : ''}</span>` : ''}
    <div class="rounded-2xl p-4 ${child ? 'ml-6 ' : ''}${cm.internal ? 'bg-amber-50 border border-amber-200' : isCli(cm) ? 'bg-brand-50 border border-brand-100' : 'bg-gray-50 border border-gray-100'} ${cm.resolved ? 'opacity-60' : ''} ${cm.anchor || cm.drawing ? 'cursor-pointer hover:ring-2 hover:ring-brand-300' : ''}" ${cm.anchor || cm.drawing ? `onclick="openApprViewer('${p.id}','${cm.id}')"` : ''}>
      <div class="flex justify-between gap-2 text-xs font-black mb-1"><span class="flex flex-wrap gap-1 items-center">${esc(cm.author)} ${isCli(cm) ? '<span class="text-[9px] uppercase bg-brand-600 text-white px-1.5 py-0.5 rounded">Cliente</span>' : ''}${cm.internal ? '<span class="text-[9px] uppercase bg-amber-500 text-white px-1.5 py-0.5 rounded">Interno</span>' : ''}${cm.anchor?.t !== undefined ? `<span class="text-[10px] bg-yellow-100 text-yellow-800 px-1.5 py-0.5 rounded"><i class="ph ph-clock"></i> ${tcd(cm.anchor.t)}</span>` : ''}${cm.anchor?.x !== undefined ? '<span class="text-[10px] bg-brand-100 text-brand-700 px-1.5 py-0.5 rounded"><i class="ph ph-map-pin"></i> punto</span>' : ''}${cm.drawing ? '<span class="text-[10px] bg-brand-100 text-brand-700 px-1.5 py-0.5 rounded"><i class="ph ph-scribble-loop"></i> dibujo</span>' : ''}${cm.resolved ? '<span class="text-[10px] bg-green-100 text-green-700 px-1.5 py-0.5 rounded"><i class="ph ph-check"></i> Resuelto</span>' : ''}</span><span class="text-gray-400 shrink-0">${esc(cm.time || (cm.at ? ago(cm.at) : ''))}</span></div>
      <p class="text-sm text-gray-700 whitespace-pre-wrap">${esc(cm.text || (cm.drawing ? 'Marcó en la imagen' : ''))}</p></div>`;
  const comments = all.filter(c => !c.parentId).map(c => one(c) + all.filter(r => r.parentId === c.id).map(r => one(r, true)).join('')).join('');
  const openCount = all.filter(c => !c.parentId && !c.resolved && isCli(c)).length;
  return `<article class="bg-white border border-gray-200 rounded-3xl overflow-hidden" aria-labelledby="ad-t">
    <div class="grid grid-cols-1 xl:grid-cols-2">
      <div class="bg-[#0f1115] min-h-[280px] flex flex-col">
        ${assets.length ? `<div class="flex-1 flex items-center justify-center">${isVideo(assets[0]) ? `<video src="${esc(assets[0].url)}" controls playsinline ${MediaOpt.poster({ ...assets[0], cover: p.cover }) ? `poster="${esc(MediaOpt.poster({ ...assets[0], cover: p.cover }))}" preload="none"` : 'preload="metadata"'} class="max-h-[480px] w-full bg-black"></video>` : isImage(assets[0]) ? `<img src="${esc(assets[0].web || assets[0].url)}" alt="Arte final" class="max-h-[480px] w-full object-contain">` : `<a href="${esc(assets[0].url)}" target="_blank" class="text-white font-bold underline">${esc(assets[0].name)}</a>`}</div>
          ${assets.length > 1 ? `<div class="flex gap-2 p-3 overflow-x-auto">${assets.map(a => `<a href="${esc(a.url)}" target="_blank" class="w-14 h-14 rounded-lg overflow-hidden shrink-0 block bg-gray-800">${assetPreview(a, undefined, a === assets[0] ? p.cover : null)}</a>`).join('')}</div>` : ''}`
        : `<div class="flex-1 flex flex-col items-center justify-center text-center p-8 text-gray-400"><i class="ph ph-image-broken text-5xl mb-3"></i><p class="font-bold text-sm">Sin arte final cargado</p><button onclick="editPostFromApprovals('${p.id}')" class="mt-4 text-xs font-black bg-yellow-400 text-gray-900 px-4 py-2 rounded-lg">Subir arte</button></div>`}
      </div>
      <div class="p-6 space-y-4">
        <div class="flex flex-wrap gap-2 items-center"><span class="text-[10px] font-black uppercase bg-gray-100 px-2 py-1 rounded">${esc(p.platform)}</span><span class="text-[10px] font-black uppercase bg-brand-50 text-brand-700 px-2 py-1 rounded">${esc(p.format || '')}</span><span class="text-[10px] font-black uppercase bg-gray-100 px-2 py-1 rounded">${esc(p.date || '')} ${esc(p.time || '')}</span></div>
        <h3 id="ad-t" class="text-xl font-black text-gray-900">${esc(p.internalTitle || 'Sin título')}</h3>
        ${reviewBadge(p)}
        <div class="bg-gray-50 rounded-2xl p-4 text-sm whitespace-pre-wrap border border-gray-100">${esc(p.copyOut || '') || '<span class="text-gray-400 italic">Sin copy</span>'}${p.hashtags ? '\n\n' + esc(p.hashtags) : ''}</div>
        <div class="grid grid-cols-2 gap-2">
          <button onclick="sharePostForReview('${p.id}')" class="text-xs font-black bg-brand-600 text-white hover:bg-brand-700 px-3 py-2.5 rounded-xl flex items-center justify-center gap-1"><i class="ph ph-paper-plane-tilt"></i> Enviar este post</button>
          <button onclick="editPostFromApprovals('${p.id}')" class="text-xs font-black bg-gray-100 hover:bg-gray-200 px-3 py-2.5 rounded-xl flex items-center justify-center gap-1"><i class="ph ph-pencil-simple"></i> Editar / arte</button>
          <button onclick="setInternalStatus('${p.id}','ajuste')" class="text-xs font-black border border-amber-200 text-amber-700 hover:bg-amber-50 px-3 py-2.5 rounded-xl">Marcar en ajustes</button>
          <button onclick="setInternalStatus('${p.id}','aprobado')" class="text-xs font-black bg-green-600 text-white hover:bg-green-700 px-3 py-2.5 rounded-xl">Marcar aprobado</button>
        </div>
        <section aria-labelledby="cm-h" class="pt-2 border-t border-gray-100">
          <div class="flex items-center justify-between gap-2 mb-3"><h4 id="cm-h" class="text-[11px] font-black text-gray-500 uppercase tracking-widest">Conversación con el cliente${openCount ? ` · <span class="text-brand-600">${openCount} abierto(s)</span>` : ''}</h4>${assets.length ? `<button onclick="openApprViewer('${p.id}')" class="text-xs font-black bg-brand-600 text-white hover:bg-brand-700 px-3 py-2 rounded-xl flex items-center gap-1"><i class="ph ph-magnifying-glass-plus"></i> Abrir visor de revisión</button>` : ''}</div>
          <div class="space-y-3 max-h-72 overflow-y-auto">${comments || '<p class="text-sm text-gray-400 font-bold">Sin comentarios todavía.</p>'}</div>
          <label for="appr-reply" class="sr-only">Responder</label>
          <textarea id="appr-reply" rows="2" class="mt-3 w-full text-sm border-gray-300 rounded-xl p-3 border bg-gray-50 focus:bg-white outline-none focus:ring-2 focus:ring-brand-500" placeholder="Responder (el cliente lo verá en su link)…"></textarea>
          <button onclick="agencyComment('${p.id}')" class="mt-2 w-full text-sm font-black bg-brand-600 text-white hover:bg-black px-4 py-2.5 rounded-xl">Enviar respuesta</button>
        </section>
      </div>
    </div></article>`;
}

// Visor tipo Frame.io para el equipo: responder en el punto exacto, resolver y notas internas
function viewerComments(p) { return (p.clientComments || []).map(c => ({ ...c, fromClient: c.from === 'cliente' || c.author === 'Cliente', version: c.version || 1 })); }
function openApprViewer(postId, focus) {
  const c = getActiveClient(); const p = c?.parrilla.find(x => x.id === postId); if (!p) return;
  const versions = (p.artVersions || []).length ? p.artVersions.map((v, k) => ({ n: v.n || k + 1, assets: v.assets || [] })) : [{ n: 1, assets: p.assets || [] }];
  if (!(p.artVersions || []).length || !versions.some(v => (v.assets || []).length)) versions.splice(0, versions.length, { n: 1, assets: p.assets || [] });
  ReviewViewer.open({
    title: `${p.internalTitle || 'Publicación'} · ${c.name}`, versions, cover: p.cover, comments: viewerComments(p), mode: 'team', focus, name: Server.me?.name || 'Agencia',
    onSend: async (d) => {
      p.clientComments ||= [];
      const nVer = versions[versions.length - 1].n;
      p.clientComments.push({ id: 'cm_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), author: Server.me?.name || 'Agencia', text: d.text, at: Date.now(), time: new Date().toLocaleString('es-MX', { dateStyle: 'short', timeStyle: 'short' }), from: 'agencia', version: d.version || nVer,
        ...(d.anchor ? { anchor: d.anchor } : {}), ...(d.drawing ? { drawing: d.drawing } : {}), ...(d.parentId ? { parentId: d.parentId } : {}), ...(d.internal ? { internal: true } : {}) });
      saveState(); await pushState().catch(() => {}); return viewerComments(p);
    },
    onResolve: async (id, val) => { const cm = (p.clientComments || []).find(x => x.id === id); if (cm) { cm.resolved = val; cm.resolvedBy = val ? (Server.me?.name || 'Agencia') : null; } saveState(); return viewerComments(p); },
    onClose: () => { if (state.currentView === 'approvals') renderApprovals(); },
  });
}
function agencyComment(postId) {
  const t = document.getElementById('appr-reply'); const text = t.value.trim(); if (!text) return t.focus();
  const p = getActiveClient().parrilla.find(x => x.id === postId);
  p.clientComments ||= [];
  const ver = (p.artVersions || []).length ? p.artVersions[p.artVersions.length - 1].n || p.artVersions.length : 1;
  p.clientComments.push({ id: 'cm_' + Date.now().toString(36), author: 'Agencia', text, at: Date.now(), time: new Date().toLocaleString('es-MX', { dateStyle: 'short', timeStyle: 'short' }), from: 'agencia', version: ver });
  saveState(); renderApprovals(); showToast('Respuesta enviada', 'green');
}
function setInternalStatus(postId, s) {
  const p = getActiveClient().parrilla.find(x => x.id === postId);
  p.status = s;
  if (s === 'aprobado') p.review = { ...(p.review || {}), status: 'aprobado', by: 'Agencia', at: Date.now() };
  saveState(); renderApprovals(); showToast(s === 'aprobado' ? 'Marcado como aprobado' : 'Marcado en ajustes', s === 'aprobado' ? 'green' : 'brand');
}
function editPostFromApprovals(id) { switchView('parrilla'); setTimeout(() => openEditPost(id), 100); }

async function openActiveLinks() {
  const c = getActiveClient(); if (!c) return;
  try {
    const list = await api(`/api/clients/${encodeURIComponent(c.id)}/shares`);
    const label = { review: 'Aprobación', report: 'Reporte', brief: 'Brief de marca' };
    const box = document.getElementById('dialog-container');
    box.innerHTML = `<div class="fixed inset-0 glass-overlay flex items-center justify-center z-[150] p-4" onclick="if(event.target===this) this.parentElement.innerHTML=''">
      <div class="bg-white rounded-3xl w-full max-w-2xl overflow-hidden" role="dialog" aria-modal="true" aria-labelledby="al-t">
        <div class="px-7 py-5 border-b bg-gray-50 flex justify-between"><h3 id="al-t" class="font-black text-lg">Links activos de ${esc(c.name)}</h3><button onclick="document.getElementById('dialog-container').innerHTML=''" aria-label="Cerrar" class="text-gray-400 hover:text-gray-900"><i class="ph ph-x text-lg"></i></button></div>
        <ul class="divide-y max-h-[60vh] overflow-y-auto">${list.length ? list.map(s => `<li class="px-7 py-4 flex flex-wrap gap-3 items-center"><span class="text-[10px] font-black uppercase bg-brand-50 text-brand-700 px-2 py-1 rounded">${label[s.type]}</span><span class="flex-1 min-w-0"><span class="block font-bold text-sm truncate">${esc(s.title || label[s.type])}</span><span class="block text-[11px] text-gray-400 font-bold">Vence ${new Date(s.expiresAt).toLocaleDateString('es-MX')}</span></span>
          <button class="text-xs font-black bg-gray-100 px-3 py-2 rounded-lg" onclick="copyText('${esc(s.url)}', this)">Copiar</button><a class="text-xs font-black bg-gray-100 px-3 py-2 rounded-lg" target="_blank" href="${esc(s.url)}">Abrir</a><button class="text-xs font-black text-red-600 px-2 py-2" onclick="revokeShare('${esc(s.token)}')">Desactivar</button></li>`).join('') : '<li class="p-8 text-center text-gray-400 font-bold">No hay links activos.</li>'}</ul></div></div>`;
  } catch (e) { showToast(e.message, 'red'); }
}
async function revokeShare(token) { await api('/api/shares/' + encodeURIComponent(token), { method: 'DELETE' }); showToast('Link desactivado', 'brand'); openActiveLinks(); }
