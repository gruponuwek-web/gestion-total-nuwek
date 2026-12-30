/* inbox.js — Bandeja: comentarios y mensajes de Facebook e Instagram del cliente activo,
   con respuesta, respuestas rápidas y ocultar comentarios. */

const IB = { kind: 'comments', data: null, client: null, sel: null, filter: 'pending', net: '', q: '', timer: null, loading: false, cache: {}, retry: null, threads: {} };
const IB_NET = { facebook: ['Facebook', '#0866ff', 'facebook-logo'], instagram: ['Instagram', '#d6249f', 'instagram-logo'] };
const DEFAULT_QUICK = ['¡Gracias por tu comentario! 🙌', 'Te enviamos la información por mensaje directo 📩', 'Con gusto, ¿nos compartes tu número para darte seguimiento?', 'Nuestro horario es de lunes a domingo, de 9:00 a 21:00 h.'];

// Cada cliente y pestaña guarda su última copia: al volver se muestra al instante
async function loadInbox(force, fresh = false) {
  const c = getActiveClient(); if (!c) return null;
  const key = `${c.id}|${IB.kind}`; const hit = IB.cache[key];
  IB.data = hit || null; IB.client = c.id;
  if (!force && hit && Date.now() - hit.loadedAt < 60000) return hit;
  IB.loading = true;
  try {
    const d = await api(`/api/clients/${encodeURIComponent(c.id)}/inbox?kind=${IB.kind}${fresh ? '&fresh=1' : ''}`);
    const data = { ...d, kind: IB.kind, loadedAt: Date.now() };
    // conserva las conversaciones completas que ya se abrieron
    for (const it of data.items) if (it.partial && IB.threads[it.id]) { it.messages = IB.threads[it.id]; it.partial = false; }
    IB.cache[key] = data;
    if (IB.client === c.id && `${c.id}|${IB.kind}` === key) IB.data = data;
    // El servidor mandó la copia que tenía y está trayendo lo nuevo: se vuelve a pedir en unos segundos
    clearTimeout(IB.retry);
    if (d.refreshing) IB.retry = setTimeout(() => { if (state.currentView === 'inbox') { if (IB.cache[key]) IB.cache[key].loadedAt = 0; renderInbox(); } }, 6000);
  } finally { IB.loading = false; }
  updateInboxBadge();
  // La otra pestaña se adelanta en segundo plano para que cambiar sea inmediato
  const other = IB.kind === 'comments' ? 'messages' : 'comments';
  if (!IB.cache[`${c.id}|${other}`]) api(`/api/clients/${encodeURIComponent(c.id)}/inbox?kind=${other}`).then(d => { IB.cache[`${c.id}|${other}`] = { ...d, kind: other, loadedAt: Date.now() }; }).catch(() => {});
  return IB.data;
}
async function loadThread(x) {
  const c = getActiveClient(); if (!c || !x.partial || x.loadingThread) return;
  x.loadingThread = true;
  try {
    const r = await api(`/api/clients/${encodeURIComponent(c.id)}/inbox/thread?id=${encodeURIComponent(x.id)}&accountId=${encodeURIComponent(x.accountId)}&network=${encodeURIComponent(x.network)}`);
    if (r.messages?.length) { x.messages = r.messages; IB.threads[x.id] = r.messages; }
    x.partial = false;
  } catch (e) { x.partial = false; showToast('No se pudo cargar la conversación completa: ' + e.message, 'red'); }
  x.loadingThread = false;
  if (state.currentView === 'inbox' && IB.sel === x.id) renderInbox();
}
function updateInboxBadge() {
  const b = document.getElementById('inbox-badge'); if (!b || !IB.data) return;
  const n = IB.data.items.filter(x => !x.answered && !x.hidden).length;
  b.textContent = n; b.classList.toggle('hidden', !n);
}

async function renderInbox(force, fresh = false) {
  const el = document.getElementById('inbox-root'); const c = getActiveClient(); if (!el) return;
  clearInterval(IB.timer); IB.timer = setInterval(() => { if (state.currentView === 'inbox' && !document.activeElement?.matches?.('textarea')) renderInbox(true); else if (state.currentView !== 'inbox') clearInterval(IB.timer); }, 60000);
  if (!c) { el.innerHTML = '<div class="bg-white border rounded-3xl p-10 text-center font-bold text-gray-500">Elige un cliente arriba para ver sus comentarios y mensajes.</div>'; return; }
  if (!Server.online) { el.innerHTML = '<div class="bg-white border rounded-3xl p-10 text-center font-bold text-gray-500">La bandeja necesita el servidor encendido.</div>'; return; }
  const hasCopy = !!IB.cache[`${c.id}|${IB.kind}`];
  if (!hasCopy) el.innerHTML = '<div class="bg-white rounded-3xl border p-10 text-center"><i class="ph ph-circle-notch spin text-3xl text-brand-600"></i><p class="mt-3 font-black text-gray-700">Trayendo comentarios y mensajes de Facebook e Instagram…</p><p class="text-xs text-gray-400 mt-1">La primera vez tarda unos segundos; después abre al instante.</p></div>';
  const job = loadInbox(force, fresh);
  if (hasCopy && force !== true) { /* se muestra la copia mientras llega lo nuevo */ } else { try { await job; } catch (e) { el.innerHTML = `<p class="text-red-600 font-bold">${esc(e.message)}</p>`; return; } }
  if (hasCopy && force !== true) { job.then(() => { if (state.currentView === 'inbox' && getActiveClient() === c && !document.activeElement?.matches?.('textarea')) renderInboxNow(c); }).catch(() => {}); }
  renderInboxNow(c);
}
function renderInboxNow(c) {
  const el = document.getElementById('inbox-root'); if (!el || !IB.data) return;
  if (state.currentView !== 'inbox' || getActiveClient() !== c) return;
  const d = IB.data; const q = IB.q.toLowerCase();
  const list = d.items.filter(x => (!IB.net || x.network === IB.net) && (IB.filter === 'all' || (IB.filter === 'pending' ? !x.answered && !x.hidden : IB.filter === 'answered' ? x.answered : x.hidden)) && (!q || (x.author + ' ' + x.text).toLowerCase().includes(q)));
  if (!IB.sel || !d.items.some(x => x.id === IB.sel)) IB.sel = list[0]?.id || null;
  const cur = d.items.find(x => x.id === IB.sel);
  const pending = d.items.filter(x => !x.answered && !x.hidden).length;
  el.innerHTML = `
    <div class="bg-white rounded-3xl border border-gray-200 p-5 mb-5 flex flex-col lg:flex-row lg:items-center gap-4">
      <div class="flex-1"><h2 class="text-xl font-black text-gray-900">Bandeja de ${esc(c.name)}</h2><p class="text-sm text-gray-500">Comentarios y mensajes de Facebook e Instagram. ${pending ? `<b class="text-brand-700">${pending} sin responder</b>.` : 'Todo respondido ✨'} Se actualiza cada minuto.</p></div>
      <div class="flex bg-gray-100 rounded-xl p-1">${[['comments', 'chat-teardrop-text', 'Comentarios'], ['messages', 'envelope-simple', 'Mensajes']].map(([k, i, l]) => `<button onclick="IB.kind='${k}'; IB.sel=null; renderInbox()" aria-pressed="${IB.kind === k}" class="px-4 py-2 rounded-lg text-sm font-black ${IB.kind === k ? 'bg-white shadow-sm text-gray-900' : 'text-gray-500'}"><i class="ph ph-${i}"></i> ${l}</button>`).join('')}</div>
      <button onclick="renderInbox(true, true)" class="text-sm font-black border rounded-xl px-4 py-2.5 hover:bg-gray-50"><i class="ph ph-arrows-clockwise ${IB.loading ? 'spin' : ''}"></i> Actualizar</button>
    </div>
    ${(d.warnings || []).length ? `<div class="mb-5 rounded-2xl border border-amber-200 bg-amber-50 text-amber-900 p-4 text-sm font-bold space-y-1">${d.warnings.map(w => `<p><i class="ph ph-warning"></i> ${esc(w)}</p>`).join('')}<button onclick="inboxPermHelp()" class="mt-2 text-xs font-black bg-white border border-amber-300 rounded-xl px-3 py-2"><i class="ph ph-shield-check"></i> Revisar permisos y cómo activarlos</button></div>` : ''}
    <div class="grid lg:grid-cols-[380px_1fr] gap-5 items-start">
      <aside class="bg-white rounded-3xl border border-gray-200 overflow-hidden">
        <div class="p-3 border-b space-y-2">
          <label class="relative block"><span class="sr-only">Buscar</span><i class="ph ph-magnifying-glass absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"></i><input type="search" value="${esc(IB.q)}" onchange="IB.q=this.value; renderInbox()" placeholder="Buscar persona o texto" class="w-full pl-9 pr-3 py-2 text-sm font-bold border rounded-xl"></label>
          <div class="flex flex-wrap gap-1.5">${[['pending', 'Sin responder'], ['answered', 'Respondidos'], ['all', 'Todos'], ...(IB.kind === 'comments' ? [['hidden', 'Ocultos']] : [])].map(([k, l]) => `<button onclick="IB.filter='${k}'; IB.sel=null; renderInbox()" class="text-xs font-black px-3 py-1.5 rounded-full border ${IB.filter === k ? 'bg-brand-600 text-white border-gray-900' : 'bg-white'}">${l}</button>`).join('')}
            <select aria-label="Red" onchange="IB.net=this.value; IB.sel=null; renderInbox()" class="ml-auto text-xs font-bold border rounded-full px-2 py-1"><option value="">Todas</option><option value="facebook" ${IB.net === 'facebook' ? 'selected' : ''}>Facebook</option><option value="instagram" ${IB.net === 'instagram' ? 'selected' : ''}>Instagram</option></select></div>
        </div>
        <ul class="divide-y max-h-[65vh] overflow-y-auto">${list.map(x => { const n = IB_NET[x.network]; return `<li><button onclick="IB.sel='${esc(x.id)}'; renderInbox(); if (innerWidth < 1024) setTimeout(() => document.getElementById('ib-detail')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50)" class="w-full text-left px-4 py-3 flex gap-3 ${x.id === IB.sel ? 'bg-brand-50' : 'hover:bg-gray-50'}">
            <span class="w-9 h-9 rounded-full bg-gray-100 flex items-center justify-center font-black text-gray-600 shrink-0 relative">${esc((x.author.replace('@', '')[0] || '?').toUpperCase())}<i class="ph-fill ph-${n[2]} absolute -bottom-1 -right-1 text-sm bg-white rounded-full" style="color:${n[1]}"></i></span>
            <span class="min-w-0 flex-1"><span class="flex items-center gap-2"><b class="text-sm text-gray-900 truncate">${esc(x.author)}</b><span class="ml-auto text-[10px] font-bold text-gray-400 shrink-0">${ago(new Date(x.lastAt).getTime())}</span></span>
            <span class="block text-xs text-gray-600 truncate">${x.answered ? '<i class="ph ph-arrow-bend-up-left text-green-600"></i> ' : ''}${esc(x.text)}</span>
            ${x.unread ? `<span class="inline-block mt-1 text-[10px] font-black bg-brand-600 text-white rounded-full px-2">${x.unread} nuevo(s)</span>` : ''}${x.hidden ? '<span class="inline-block mt-1 text-[10px] font-black bg-gray-200 text-gray-600 rounded-full px-2">Oculto</span>' : ''}</span></button></li>`; }).join('') || `<li class="p-8 text-center text-sm font-bold text-gray-400">${IB.filter === 'pending' ? 'Nada pendiente por responder 🎉' : 'Sin resultados'}</li>`}</ul>
      </aside>
      <section id="ib-detail" class="bg-white rounded-3xl border border-gray-200 min-h-[400px] scroll-mt-4">${cur ? inboxDetail(cur, c) : '<div class="p-12 text-center text-gray-400 font-bold"><i class="ph ph-chats-circle text-5xl"></i><p class="mt-2">Elige una conversación</p></div>'}</section>
    </div>`;
  const box = document.getElementById('ib-thread'); if (box) box.scrollTop = box.scrollHeight;
}

function inboxDetail(x, c) {
  const n = IB_NET[x.network]; const quick = c.quickReplies?.length ? c.quickReplies : DEFAULT_QUICK;
  const bubble = (m) => `<div class="flex ${m.mine ? 'justify-end' : ''}"><div class="max-w-[80%] rounded-2xl px-4 py-2.5 text-sm ${m.mine ? 'bg-brand-600 text-white rounded-br-md' : 'bg-gray-100 text-gray-900 rounded-bl-md'}"><p class="whitespace-pre-wrap">${esc(m.text)}</p><p class="text-[10px] mt-1 ${m.mine ? 'text-white/70' : 'text-gray-400'}">${m.mine ? 'Tú · ' : ''}${new Date(m.at).toLocaleString('es-MX', { dateStyle: 'short', timeStyle: 'short' })}</p></div></div>`;
  if (x.partial) setTimeout(() => loadThread(x), 0);
  const thread = x.kind === 'comment' ? [{ text: x.text, at: x.at, mine: false }, ...x.replies] : x.messages;
  const blocked = x.kind === 'message' && !x.windowOpen;
  return `
    <header class="px-6 py-4 border-b flex items-center gap-3">
      <span class="w-10 h-10 rounded-full flex items-center justify-center text-white text-lg" style="background:${n[1]}"><i class="ph-fill ph-${n[2]}"></i></span>
      <div class="min-w-0 flex-1"><b class="block text-gray-900 truncate">${esc(x.author)}</b><span class="text-xs text-gray-500">${x.kind === 'comment' ? 'Comentó en' : 'Mensaje a'} ${esc(x.account)} · ${n[0]}</span></div>
      ${x.kind === 'comment' ? `<button onclick="inboxHide('${esc(x.id)}', ${!x.hidden})" class="text-xs font-black border rounded-lg px-3 py-2 hover:bg-gray-50" title="Ocultar no lo borra: solo deja de verse para el público"><i class="ph ph-eye${x.hidden ? '' : '-slash'}"></i> ${x.hidden ? 'Mostrar' : 'Ocultar'}</button>` : ''}
    </header>
    ${x.post ? `<a ${x.post.permalink ? `href="${esc(x.post.permalink)}" target="_blank" rel="noopener"` : ''} class="mx-6 mt-4 flex gap-3 items-center bg-gray-50 border rounded-2xl p-3 hover:bg-gray-100">${x.post.thumb ? `<img src="${esc(x.post.thumb)}" alt="" class="w-12 h-12 rounded-lg object-cover" referrerpolicy="no-referrer">` : '<span class="w-12 h-12 rounded-lg bg-gray-200 flex items-center justify-center text-gray-400"><i class="ph ph-image"></i></span>'}<span class="min-w-0"><span class="block text-[10px] font-black uppercase text-gray-400">Publicación</span><span class="block text-xs font-bold text-gray-700 truncate">${esc(x.post.text || 'Sin texto')}</span></span>${x.post.permalink ? '<i class="ph ph-arrow-square-out ml-auto text-gray-400"></i>' : ''}</a>` : ''}
    <div id="ib-thread" class="px-6 py-5 space-y-3 max-h-[42vh] overflow-y-auto">${x.partial ? '<p class="text-center text-[11px] font-bold text-gray-400"><i class="ph ph-circle-notch spin"></i> Cargando mensajes anteriores…</p>' : ''}${thread.map(bubble).join('')}</div>
    <form class="border-t p-4 space-y-3" onsubmit="event.preventDefault(); inboxSend('${esc(x.id)}', this)">
      ${blocked ? '<p class="text-xs font-bold text-amber-800 bg-amber-50 border border-amber-200 rounded-xl p-3"><i class="ph ph-clock"></i> Pasaron más de 24 horas desde su último mensaje: Meta no permite responder desde fuera de su app. Contesta desde Meta Business Suite.</p>' : ''}
      <div class="flex flex-wrap gap-1.5">${quick.map((t, i) => `<button type="button" onclick="this.form.txt.value=${esc(JSON.stringify(t))}; this.form.txt.focus()" class="text-[11px] font-bold bg-gray-100 hover:bg-gray-200 rounded-full px-3 py-1.5 max-w-[240px] truncate" title="${esc(t)}">${esc(t)}</button>`).join('')}<button type="button" onclick="editQuickReplies()" class="text-[11px] font-black text-brand-700 px-2">Editar respuestas rápidas</button></div>
      <div class="flex gap-2 items-end"><label class="flex-1"><span class="sr-only">Respuesta</span><textarea name="txt" rows="2" ${blocked ? 'disabled' : ''} placeholder="${x.kind === 'comment' ? 'Responder públicamente al comentario…' : 'Escribe tu mensaje…'}" onkeydown="if(event.key==='Enter' && (event.ctrlKey||event.metaKey)) this.form.requestSubmit()" class="w-full border rounded-2xl p-3 text-sm resize-y"></textarea></label>
      <button ${blocked ? 'disabled' : ''} class="bg-brand-600 hover:bg-brand-700 text-white font-black text-sm rounded-2xl px-5 py-3"><i class="ph ph-paper-plane-right"></i> Responder</button></div>
      <p class="text-[11px] text-gray-400">Ctrl + Enter para enviar. ${x.kind === 'comment' ? 'La respuesta se publica como la página.' : ''}</p>
    </form>`;
}

async function inboxSend(id, form) {
  const c = getActiveClient(); const x = IB.data.items.find(i => i.id === id); const text = form.txt.value.trim();
  if (!text) return showToast('Escribe la respuesta', 'red');
  const btn = form.querySelector('button:last-of-type'); btn.setAttribute('aria-busy', 'true');
  try {
    await api(`/api/clients/${encodeURIComponent(c.id)}/inbox/reply`, { method: 'POST', body: { kind: x.kind, network: x.network, id: x.id, accountId: x.accountId, recipientId: x.recipientId, text } });
    const mine = { id: 'local_' + Date.now(), text, at: new Date().toISOString(), mine: true };
    if (x.kind === 'comment') x.replies.push(mine); else { x.messages.push(mine); x.unread = 0; }
    x.answered = true; x.lastAt = mine.at;
    showToast('Respuesta enviada', 'green'); updateInboxBadge(); renderInbox();
  } catch (e) { showToast(e.message, 'red'); btn.removeAttribute('aria-busy'); }
}
async function inboxHide(id, hidden) {
  const c = getActiveClient(); const x = IB.data.items.find(i => i.id === id);
  try { await api(`/api/clients/${encodeURIComponent(c.id)}/inbox/hide`, { method: 'POST', body: { network: x.network, id: x.id, accountId: x.accountId, hidden } }); x.hidden = hidden; showToast(hidden ? 'Comentario oculto' : 'Comentario visible de nuevo', 'green'); updateInboxBadge(); renderInbox(); }
  catch (e) { showToast(e.message, 'red'); }
}
function editQuickReplies() {
  const c = getActiveClient(); const cur = (c.quickReplies?.length ? c.quickReplies : DEFAULT_QUICK).join('\n');
  document.getElementById('dialog-container').innerHTML = `<div class="fixed inset-0 glass-overlay flex items-center justify-center z-[150] p-4" onclick="if(event.target===this) this.parentElement.innerHTML=''"><form class="bg-white rounded-3xl w-full max-w-lg p-6 space-y-4" onsubmit="event.preventDefault(); getActiveClient().quickReplies=this.t.value.split('\\n').map(s=>s.trim()).filter(Boolean).slice(0,12); saveState(); document.getElementById('dialog-container').innerHTML=''; renderInbox()">
    <h3 class="font-black text-lg">Respuestas rápidas de ${esc(c.name)}</h3><p class="text-sm text-gray-500">Una por línea. Aparecen como botones arriba de la caja de respuesta.</p>
    <textarea name="t" rows="8" class="w-full border rounded-xl p-3 text-sm">${esc(cur)}</textarea>
    <div class="flex justify-end gap-2"><button type="button" onclick="document.getElementById('dialog-container').innerHTML=''" class="px-4 py-2 rounded-xl border font-bold text-sm">Cancelar</button><button class="px-5 py-2 rounded-xl bg-brand-600 text-white font-black text-sm">Guardar</button></div></form></div>`;
}

async function inboxPermHelp() {
  const c = getActiveClient();
  try {
    const conns = (await api('/api/connections?clientId=' + encodeURIComponent(c.id))).filter(x => x.provider === 'meta');
    if (!conns.length) return showToast('Conecta Facebook + Instagram de este cliente primero (Conexiones)', 'red');
    openPermissions(conns[0].id);
  } catch (e) { showToast(e.message, 'red'); }
}
