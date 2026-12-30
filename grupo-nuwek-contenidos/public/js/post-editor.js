/* post-editor.js — Editor de publicaciones: varias redes por post, copy y formato por red,
   vista previa en celular, arte final, guion/carrusel y notas. */

const NETWORKS = {
  Instagram: { icon: 'instagram-logo', color: '#d6249f', limit: 2200, publish: true, formats: ['Reel / Snack 9:16', 'Carrusel 4:5', 'Post único / Imagen 4:5', 'Story 9:16'] },
  Facebook: { icon: 'facebook-logo', color: '#0866ff', limit: 63206, publish: true, formats: ['Reel / Snack 9:16', 'Carrusel 4:5', 'Post único / Imagen 4:5', 'Story 9:16', 'Solo texto'] },
  TikTok: { icon: 'tiktok-logo', color: '#111111', limit: 4000, publish: true, formats: ['Reel / Snack 9:16', 'Carrusel 4:5'] },
  LinkedIn: { icon: 'linkedin-logo', color: '#0a66c2', limit: 3000, publish: true, formats: ['Post único / Imagen 4:5', 'Carrusel 4:5', 'Reel / Snack 9:16', 'Solo texto'] },
  X: { icon: 'x-logo', color: '#111111', limit: 280, publish: true, formats: ['Solo texto', 'Post único / Imagen 4:5', 'Reel / Snack 9:16'] },
  YouTube: { icon: 'youtube-logo', color: '#ff0000', limit: 5000, publish: false, formats: ['Reel / Snack 9:16'] },
  Threads: { icon: 'threads-logo', color: '#111111', limit: 500, publish: false, formats: ['Solo texto', 'Post único / Imagen 4:5', 'Carrusel 4:5'] },
  Pinterest: { icon: 'pinterest-logo', color: '#e60023', limit: 500, publish: false, formats: ['Post único / Imagen 4:5', 'Reel / Snack 9:16'] },
};
const FORMATS = [['Reel / Snack 9:16', 'Reel / Video', 'video-camera'], ['Carrusel 4:5', 'Carrusel', 'images'], ['Post único / Imagen 4:5', 'Imagen', 'image'], ['Story 9:16', 'Story', 'circle-dashed'], ['Solo texto', 'Solo texto', 'text-aa']];
const fmtShort = (f) => (FORMATS.find(x => x[0] === f) || [f, f || '—'])[1];
const STATUS_OPTS = [['borrador', 'Borrador'], ['ajuste', 'En ajustes'], ['aprobado', 'Aprobado'], ['programado', 'Programado'], ['publicado', 'Publicado']];
const netsOf = (p) => (p.networks && p.networks.length ? p.networks : [p.platform || 'Instagram']).filter(Boolean);
const myName = () => { try { return localStorage.getItem('nuwek_my_name') || ''; } catch (e) { return ''; } };

let EP = null;           // post en edición (copia)
let epTab = 'contenido';
let epCopyTab = 'General';
let epPreviewNet = null;
let epDirty = false;

function blankPost(date) {
  return { id: 'p' + Date.now(), date: date === '' ? '' : (date || new Date().toISOString().slice(0, 10)), dateTentative: false, gridId: '', time: '10:00', networks: ['Instagram'], platform: 'Instagram', format: 'Reel / Snack 9:16', status: 'borrador',
    pilar: '', internalTitle: '', funnel: 'TOFU', copyOut: '', hashtags: '', copies: {}, formats: {}, assets: [], scriptData: [], carouselData: [], references: '', finalLink: '', folder: '',
    notes: '', clientComments: [], autoPublish: true, createdAt: Date.now() };
}

function openNewPost(date, gridId) {
  const c = getActiveClient(); if (!c) return showToast('Selecciona un cliente primero', 'red');
  EP = blankPost(gridId ? '' : date); EP.__new = true;
  if (gridId) { EP.gridId = gridId; EP.gridOrder = Math.max(0, ...(c.parrilla || []).filter(p => p.gridId === gridId).map(p => p.gridOrder || 0)) + 1; }
  epTab = 'contenido'; epCopyTab = 'General'; epPreviewNet = null; epDirty = false;
  renderPostEditor();
  setTimeout(() => document.getElementById('ep-title')?.focus(), 50);
}
function openEditPost(id) {
  const c = getActiveClient(); const p = c?.parrilla.find(x => x.id === id);
  if (!p) return showToast('No se encontró el post', 'red');
  EP = JSON.parse(JSON.stringify(p));
  EP.__openedAt = Date.now(); EP.__assetsAtOpen = JSON.stringify((p.assets || []).map(a => a.url));
  EP.networks = netsOf(EP); EP.copies ||= {}; EP.formats ||= {};
  EP.assets ||= []; EP.scriptData ||= []; EP.carouselData ||= [];
  epTab = 'contenido'; epCopyTab = 'General'; epPreviewNet = null; epDirty = false;
  renderPostEditor();
}
// Compatibilidad con botones existentes
function openModal(tplId) {
  if (tplId === 'modal-post') return openNewPost();
  const c = document.getElementById('modal-container'); const tpl = document.getElementById(tplId);
  if (c && tpl) c.innerHTML = tpl.innerHTML;
}
function closePostEditor(force) {
  if (!force && epDirty && !confirm('Tienes cambios sin guardar. ¿Cerrar de todos modos?')) return;
  EP = null; window.__postAssets = null; document.getElementById('modal-container').innerHTML = '';
}

// ---------------------------------------------------------------- render
function renderPostEditor() {
  const c = getActiveClient(); if (!c || !EP) return;
  window.__postAssets = EP.assets; // files.js trabaja sobre esta lista
  const pillars = pillarsOf(c);
  const box = document.getElementById('modal-container');
  const tabs = [['contenido', 'Contenido', 'note-pencil'], ['notas', EP.notes ? 'Notas ·' : 'Notas', 'notepad']];
  box.innerHTML = `<div class="fixed inset-0 glass-overlay z-50 flex items-center justify-center p-0 md:p-4 animate-fade-in" onclick="if(event.target===this) closePostEditor()">
   <div class="bg-white w-full max-w-7xl h-full md:h-[94vh] md:rounded-3xl shadow-2xl flex flex-col overflow-hidden" role="dialog" aria-modal="true" aria-labelledby="ep-title">
    <header class="px-5 md:px-7 pt-5 pb-3 border-b border-gray-100 shrink-0">
      <div class="flex items-start gap-3">
        <div class="flex-1 min-w-0">
          <label for="ep-title" class="sr-only">Título interno</label>
          <input id="ep-title" value="${esc(EP.internalTitle)}" oninput="epSet('internalTitle', this.value)" placeholder="Título interno del post…" class="w-full text-xl md:text-2xl font-black text-gray-900 outline-none bg-transparent placeholder:text-gray-300">
          <div class="flex flex-wrap items-center gap-2 mt-2 text-xs">
            <span class="font-black bg-brand-600 text-white px-2 py-1 rounded-lg">${esc(c.name)}</span>
            <label class="sr-only" for="ep-status">Estado</label>
            <select id="ep-status" onchange="epSet('status', this.value); renderPostEditor()" class="font-bold rounded-lg px-2 py-1 border ${statusColor(EP.status)}">${STATUS_OPTS.map(([v, l]) => `<option value="${v}" ${EP.status === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
            ${reviewBadge(EP).replace('mt-1.5', '')}
            <label class="flex items-center gap-1 font-bold text-gray-600"><i class="ph ph-calendar-blank"></i><span class="sr-only">Fecha</span><input type="date" value="${esc(EP.date || '')}" onchange="epSet('date', this.value); renderPostEditor()" class="border rounded-lg px-2 py-1 ${EP.date ? '' : 'text-gray-400'}" title="Déjala vacía si aún no hay fecha"></label>
            ${EP.date ? `<button onclick="epSet('date',''); renderPostEditor()" class="font-bold text-gray-400 hover:text-red-600 px-1" title="Quitar fecha (queda sin fecha en la parrilla)"><i class="ph ph-x"></i></button>
            <label class="flex items-center gap-1 font-bold text-gray-600"><i class="ph ph-clock"></i><span class="sr-only">Hora</span><input type="time" value="${esc(EP.time || '10:00')}" onchange="epSet('time', this.value); document.querySelectorAll('[data-bt-hint]').forEach(el => { el.innerHTML = bestTimeHintInner(); })" class="border rounded-lg px-2 py-1"></label>
            <label class="flex items-center gap-1 font-bold px-2 py-1 rounded-lg border ${EP.dateTentative ? 'bg-amber-50 text-amber-800 border-amber-200' : 'text-gray-600'}" title="La fecha es una propuesta: no se publicará sola hasta que pulses Programar"><input type="checkbox" ${EP.dateTentative ? 'checked' : ''} onchange="epSet('dateTentative', this.checked); renderPostEditor()" class="accent-amber-600"> Fecha tentativa</label>` : '<span class="font-bold text-gray-400 px-2 py-1 rounded-lg border border-dashed">Sin fecha</span>'}
            ${bestTimeHint()}
            <label class="sr-only" for="ep-grid">Parrilla</label>
            <select id="ep-grid" onchange="epPickGrid(this.value)" class="font-bold rounded-lg px-2 py-1 border max-w-[200px]" title="Parrilla de contenido a la que pertenece"><option value="">Sin parrilla</option>${(c.grids || []).map(g => `<option value="${esc(g.id)}" ${EP.gridId === g.id ? 'selected' : ''}>▦ ${esc(g.name)}</option>`).join('')}<option value="__new">+ Nueva parrilla…</option></select>
            <label class="sr-only" for="ep-pilar">Pilar</label>
            <select id="ep-pilar" onchange="epSet('pilar', this.value)" class="font-bold rounded-lg px-2 py-1 border bg-brand-50 text-brand-700 border-brand-100 max-w-[180px]"><option value="">Pilar…</option>${[...new Set([...pillars, EP.pilar].filter(Boolean))].map(p => `<option ${p === EP.pilar ? 'selected' : ''}>${esc(p)}</option>`).join('')}</select>
            <label class="sr-only" for="ep-funnel">Embudo</label>
            <select id="ep-funnel" onchange="epSet('funnel', this.value)" class="font-bold rounded-lg px-2 py-1 border">${['TOFU', 'MOFU', 'BOFU'].map(f => `<option ${EP.funnel === f ? 'selected' : ''}>${f}</option>`).join('')}</select>
          </div>
        </div>
        <div class="flex items-center gap-1 shrink-0">
          ${GDocs.openUrl(c, EP) ? `<a href="${esc(GDocs.openUrl(c, EP))}" target="_blank" rel="noopener" class="p-2 rounded-lg text-brand-600 hover:bg-brand-50" title="Abrir su documento de Google Docs" aria-label="Abrir su documento de Google Docs"><i class="ph ph-file-doc text-lg"></i></a>` : ''}
          <button onclick="openDocImport({ postId: EP.id })" class="p-2 rounded-lg text-gray-500 hover:bg-gray-100" title="Importar ficha, guion o copy in desde Google Docs" aria-label="Importar desde Google Docs"><i class="ph ph-file-arrow-down text-lg"></i></button>
          ${!EP.__new ? `<button onclick="artLinkOf('${EP.id}')" class="p-2 rounded-lg text-brand-600 hover:bg-brand-50" title="Link de arte de este post" aria-label="Link de arte de este post"><i class="ph ph-palette text-lg"></i></button>` : ''}
          ${!EP.__new ? `<button onclick="duplicatePost()" class="p-2 rounded-lg text-gray-500 hover:bg-gray-100" title="Duplicar" aria-label="Duplicar post"><i class="ph ph-copy text-lg"></i></button>
          <button onclick="deletePostFromEditor()" class="p-2 rounded-lg text-gray-500 hover:bg-red-50 hover:text-red-600" title="Eliminar" aria-label="Eliminar post"><i class="ph ph-trash text-lg"></i></button>` : ''}
          <button onclick="closePostEditor()" class="p-2 rounded-lg text-gray-500 hover:bg-gray-100" aria-label="Cerrar"><i class="ph ph-x text-lg"></i></button>
        </div>
      </div>
      <nav class="flex gap-1 mt-4 -mb-3 overflow-x-auto no-scrollbar" role="tablist">${tabs.map(([k, l, i]) => `<button role="tab" aria-selected="${epTab === k}" onclick="epTab='${k}'; renderPostEditor()" class="whitespace-nowrap px-3 py-2 text-sm font-black border-b-2 ${epTab === k ? 'border-brand-600 text-brand-700' : 'border-transparent text-gray-500 hover:text-gray-900'}"><i class="ph ph-${i}"></i> ${l}</button>`).join('')}</nav>
    </header>
    <div class="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[1fr_380px]">
      <div class="overflow-y-auto p-4 md:p-7 space-y-6 bg-[#f7f7f5]" id="ep-body">${epTabBody(c)}${epTab === 'contenido' ? `<details class="lg:hidden bg-white rounded-2xl border overflow-hidden" open><summary class="px-5 py-3 text-xs font-black uppercase text-gray-900 cursor-pointer"><i class="ph ph-device-mobile"></i> Vista previa</summary><div data-ep-preview class="bg-gray-50 border-t">${epPreview(c)}</div></details>` : ''}</div>
      <aside data-ep-preview class="hidden lg:flex flex-col border-l border-gray-100 bg-gray-50 overflow-y-auto" aria-label="Vista previa">${epPreview(c)}</aside>
    </div>
    <footer class="ep-footer px-4 md:px-7 py-3 md:py-4 border-t border-gray-100 flex flex-wrap items-center gap-2 md:gap-3 shrink-0 bg-white">
      <p class="hidden md:block text-[11px] text-gray-400 font-bold mr-auto">${EP.__new ? 'Nuevo post' : `Creado ${EP.createdAt ? new Date(EP.createdAt).toLocaleDateString('es-MX') : ''}`}${epDirty ? ' · <span class="text-amber-600">cambios sin guardar</span>' : ''}</p>
      <span id="post-publish-state">${publishBadge(EP)}</span>
      <button onclick="closePostEditor()" class="hidden md:inline-block px-5 py-2.5 text-sm font-black text-gray-700 bg-white border rounded-xl hover:bg-gray-50">Cancelar</button>
      <button onclick="savePost('save')" class="px-5 py-2.5 text-sm font-black text-gray-900 bg-gray-100 rounded-xl hover:bg-gray-200"><i class="ph ph-floppy-disk"></i> Solo guardar</button>
      <button onclick="savePost('schedule')" class="px-5 py-2.5 text-sm font-black text-white bg-brand-600 rounded-xl hover:bg-brand-700" title="Se publica solo en la fecha y hora indicadas"><i class="ph ph-clock"></i> Programar</button>
      <button id="btn-publish-now" onclick="publishNow()" class="px-5 py-2.5 text-sm font-black text-white bg-brand-600 rounded-xl hover:bg-black"><i class="ph ph-lightning"></i> Publicar ya</button>
    </footer>
   </div></div>`;
  if (epTab === 'contenido') { renderPostAssets(); refreshCounters(); }
}

function statusColor(s) {
  return { aprobado: 'bg-green-50 text-green-700 border-green-200', ajuste: 'bg-amber-50 text-amber-700 border-amber-200', programado: 'bg-blue-50 text-blue-700 border-blue-200', publicado: 'bg-brand-600 text-white border-gray-900' }[s] || 'bg-gray-50 text-gray-700 border-gray-200';
}

function epPickGrid(v) {
  const c = getActiveClient();
  if (v === '__new') {
    const name = prompt('Nombre de la nueva parrilla (ej. "Noviembre – lanzamiento")'); if (!name?.trim()) return renderPostEditor();
    const g = { id: 'g' + Date.now(), name: name.trim().slice(0, 80), note: '', createdAt: Date.now() }; (c.grids ||= []).push(g); saveState(); v = g.id;
  }
  EP.gridId = v; epDirty = true;
  if (v) EP.gridOrder = Math.max(0, ...(c.parrilla || []).filter(p => p.gridId === v && p.id !== EP.id).map(p => p.gridOrder || 0)) + 1;
  renderPostEditor();
}
function epSet(k, v) { EP[k] = v; epDirty = true; if (['copyOut', 'hashtags'].includes(k)) { refreshPreview(); refreshCounters(); } }
function epSetCopy(net, v) { if (net === 'General') EP.copyOut = v; else EP.copies[net] = v; epDirty = true; refreshPreview(); refreshCounters(); }
function refreshPreview() { if (!EP) return; document.querySelectorAll('[data-ep-preview]').forEach(a => { a.innerHTML = epPreview(getActiveClient()); }); }
function refreshCounters() {
  document.querySelectorAll('[data-counter]').forEach(el => {
    const net = el.dataset.counter; const lim = NETWORKS[net]?.limit;
    const text = epCaption(net); const n = [...text].length; const tags = (text.match(/#[\p{L}\p{N}_]+/gu) || []).length;
    el.innerHTML = `${n.toLocaleString('es-MX')}${lim ? ' / ' + lim.toLocaleString('es-MX') : ''} caracteres${tags ? ` · ${tags} hashtags` : ''}${net === 'Instagram' && tags > 30 ? ' <b class="text-red-600">· Instagram admite máx. 30</b>' : ''}`;
    el.className = `text-[11px] font-bold ${lim && n > lim ? 'text-red-600' : 'text-gray-400'}`;
  });
}
/** Texto final que se publicará en una red (copy de la red o general + hashtags). */
function epCaption(net) {
  if (net && net !== 'General' && epIsStory(net)) return ''; // las historias no llevan copy ni hashtags
  const base = net && net !== 'General' && EP.copies[net] && EP.copies[net].trim() ? EP.copies[net] : EP.copyOut || '';
  return [base, net === 'X' ? '' : EP.hashtags].filter(Boolean).join('\n\n');
}
const epFormat = (net) => (net && EP.formats[net]) || EP.format;
const epIsStory = (net) => /Story/.test(epFormat(net) || '');
const epAllStory = () => (EP.networks || []).length ? EP.networks.every(n => epIsStory(n)) : /Story/.test(EP.format || '');
const epHasReel = () => /Reel/.test(EP.format || '') || (EP.networks || []).some(n => /Reel/.test(epFormat(n) || ''));

function epTabBody(c) {
  if (epTab === 'notas') return `<section class="bg-white rounded-2xl border p-6"><label for="ep-notes" class="block text-xs font-black uppercase text-gray-900 mb-2">Notas internas</label><p class="text-xs text-gray-500 mb-3">Solo las ve el equipo. Ideal para indicaciones de diseño, edición o del cliente.</p><textarea id="ep-notes" rows="14" oninput="epSet('notes', this.value)" class="w-full text-sm border rounded-xl p-4 bg-gray-50 focus:bg-white outline-none focus:ring-2 focus:ring-brand-500">${esc(EP.notes || '')}</textarea></section>`;
  // ---- Contenido
  const nets = EP.networks;
  const copyTabs = ['General', ...nets.filter(n => !epIsStory(n))];
  if (!copyTabs.includes(epCopyTab)) epCopyTab = 'General';
  const isOverride = epCopyTab !== 'General' && EP.copies[epCopyTab] !== undefined && EP.copies[epCopyTab] !== null;
  const f = EP.format;
  return `
    <section class="bg-white rounded-2xl border p-5" aria-labelledby="ep-net-h">
      <h3 id="ep-net-h" class="text-xs font-black uppercase text-gray-900 mb-3">Redes donde se publica</h3>
      <div class="flex flex-wrap gap-2">${Object.entries(NETWORKS).map(([n, d]) => `<button type="button" onclick="toggleNetwork('${n}')" aria-pressed="${nets.includes(n)}" title="${n}${d.publish ? '' : ' (publicación manual)'}" class="flex items-center gap-1.5 px-3 py-2 rounded-xl border-2 text-sm font-bold transition-colors ${nets.includes(n) ? 'border-gray-900 bg-brand-600 text-white' : 'border-gray-200 text-gray-600 hover:border-gray-400'}"><i class="ph-fill ph-${d.icon}" style="${nets.includes(n) ? '' : 'color:' + d.color}"></i>${n}${d.publish ? '' : '<span class="text-[9px] opacity-70">manual</span>'}</button>`).join('')}</div>
    </section>

    <section class="bg-white rounded-2xl border p-5" aria-labelledby="ep-fmt-h">
      <h3 id="ep-fmt-h" class="text-xs font-black uppercase text-gray-900 mb-3">Formato</h3>
      <div class="flex flex-wrap gap-2">${FORMATS.map(([v, l, i]) => `<button type="button" onclick="epSet('format', '${v}'); renderPostEditor()" aria-pressed="${f === v}" class="flex items-center gap-1.5 px-3 py-2 rounded-xl border text-sm font-bold ${f === v ? 'bg-brand-600 border-brand-600 text-white' : 'border-gray-200 text-gray-600 hover:border-brand-300'}"><i class="ph ph-${i}"></i>${l}</button>`).join('')}</div>
      ${nets.length > 1 ? `<div class="flex flex-wrap gap-2 mt-3 text-[11px] font-bold text-gray-500">${nets.map(n => `<label class="flex items-center gap-1 bg-gray-50 rounded-lg px-2 py-1"><i class="ph-fill ph-${NETWORKS[n].icon}"></i>${n}: <select onchange="epSetFormat('${n}', this.value)" class="bg-transparent font-black text-gray-800">${FORMATS.map(([v, l]) => `<option value="${v}" ${epFormat(n) === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>`).join('')}</div>` : ''}
    </section>

    ${f !== 'Solo texto' ? `<section class="bg-[#181a20] rounded-2xl border border-gray-800 p-5">
      <div class="flex flex-wrap justify-between items-center gap-3 mb-3">
        <h3 class="text-xs font-black text-yellow-400 uppercase"><i class="ph ph-star"></i> Arte final${f.includes('Carrusel') ? ' (en orden del carrusel)' : ''}</h3>
        <div class="flex gap-2">
          <button type="button" onclick="pickFromContentManager()" class="text-xs bg-gray-800 hover:bg-gray-700 text-gray-200 px-3 py-2 rounded-lg font-bold"><i class="ph ph-folder-open"></i> Del Content Manager</button>
          <label class="text-xs bg-yellow-400 hover:bg-yellow-300 text-gray-900 px-3 py-2 rounded-lg font-black cursor-pointer"><i class="ph ph-upload-simple"></i> Subir arte<input type="file" multiple accept="image/*,video/*,application/pdf" class="sr-only" onchange="addPostAssets(this.files).then(()=>{epDirty=true; refreshPreview()}); this.value=''"></label>
        </div>
      </div>
      <div id="post-assets" class="rounded-2xl border-2 border-dashed border-gray-700 p-4 min-h-[110px] flex flex-wrap gap-3 items-center" ondragover="event.preventDefault(); this.classList.add('border-yellow-400')" ondragleave="this.classList.remove('border-yellow-400')" ondrop="event.preventDefault(); this.classList.remove('border-yellow-400'); addPostAssets(event.dataTransfer.files).then(()=>{epDirty=true; refreshPreview()})"></div>
      <label for="ep-link" class="block text-[10px] font-black text-gray-400 uppercase mt-4 mb-1">Link externo del arte (opcional)</label>
      <input id="ep-link" value="${esc(EP.finalLink || '')}" oninput="epSet('finalLink', this.value)" placeholder="Drive, Frame.io, Canva…" class="w-full text-sm rounded-xl p-3 border border-gray-700 bg-gray-900 text-gray-200 outline-none focus:border-yellow-400">
      ${coverHtml()}
      ${artVersionsHtml()}
    </section>` : ''}


    ${epAllStory() ? '' : `<section class="bg-white rounded-2xl border p-5" aria-labelledby="ep-copy-h">
      ${nets.some(n => epIsStory(n)) ? `<p class="text-[11px] font-bold text-violet-700 bg-violet-50 border border-violet-200 rounded-lg px-3 py-2 mb-3"><i class="ph ph-circle-dashed"></i> En ${nets.filter(n => epIsStory(n)).join(' y ')} va como historia: ahí no se publica el copy ni los hashtags.</p>` : ''}
      <div class="flex flex-wrap items-center justify-between gap-2 mb-3"><h3 id="ep-copy-h" class="text-xs font-black uppercase text-gray-900">Copy</h3>
        <div class="flex gap-1 bg-gray-100 p-1 rounded-xl overflow-x-auto" role="tablist">${copyTabs.map(t => `<button role="tab" aria-selected="${epCopyTab === t}" onclick="epCopyTab='${t}'; renderPostEditor()" class="whitespace-nowrap text-xs font-black px-3 py-1.5 rounded-lg ${epCopyTab === t ? 'bg-white shadow-sm text-gray-900' : 'text-gray-500'}">${t === 'General' ? 'General' : `<i class="ph-fill ph-${NETWORKS[t].icon}"></i> ${t}`}${t !== 'General' && EP.copies[t] ? ' •' : ''}</button>`).join('')}</div></div>
      ${epCopyTab !== 'General' && !isOverride ? `<div class="rounded-xl bg-gray-50 border border-dashed p-4 text-sm text-gray-600 flex flex-wrap items-center justify-between gap-3"><span>${epCopyTab} usa el copy <b>General</b>.</span><button onclick="EP.copies['${epCopyTab}'] = EP.copyOut || ''; epDirty=true; renderPostEditor()" class="text-xs font-black bg-brand-600 text-white px-3 py-2 rounded-lg">Personalizar para ${epCopyTab}</button></div>`
      : `<label class="sr-only" for="ep-copy">Copy ${epCopyTab}</label><textarea id="ep-copy" rows="7" oninput="epSetCopy('${epCopyTab}', this.value)" class="w-full text-sm border rounded-xl p-4 bg-gray-50 focus:bg-white outline-none focus:ring-2 focus:ring-brand-500" placeholder="Escribe el texto de la publicación…">${esc(epCopyTab === 'General' ? EP.copyOut || '' : EP.copies[epCopyTab] || '')}</textarea>
        <div class="flex flex-wrap justify-between items-center gap-2 mt-2">${(epCopyTab === 'General' ? nets.filter(n => !epIsStory(n)) : [epCopyTab]).map(n => `<span data-counter="${n}"></span>`).join(' ')}${isOverride ? `<button onclick="delete EP.copies['${epCopyTab}']; epDirty=true; renderPostEditor()" class="text-[11px] font-bold text-gray-500 hover:text-red-600">Volver al copy general</button>` : ''}</div>`}
      <label for="ep-tags" class="block text-xs font-black uppercase text-gray-900 mt-4 mb-2">Hashtags <span class="normal-case font-bold text-gray-400">(se agregan al final en todas las redes excepto X)</span></label>
      <textarea id="ep-tags" rows="2" oninput="epSet('hashtags', this.value)" class="w-full text-sm border rounded-xl p-3 bg-gray-50 focus:bg-white outline-none focus:ring-2 focus:ring-brand-500" placeholder="#marca #tema">${esc(EP.hashtags || '')}</textarea>
    </section>`}

    ${metaExtrasHtml()}
    ${epFormatDetails()}

    <section class="bg-white rounded-2xl border p-5 grid md:grid-cols-2 gap-4">
      <div><label for="ep-refs" class="block text-xs font-black uppercase text-gray-900 mb-2">Referencias visuales</label><textarea id="ep-refs" rows="3" oninput="epSet('references', this.value)" class="w-full text-sm border rounded-xl p-3 bg-gray-50 focus:bg-white outline-none">${esc(EP.references || '')}</textarea></div>
      <div><label for="ep-folder" class="block text-xs font-black uppercase text-gray-900 mb-2">Carpeta de recursos</label><select id="ep-folder" onchange="epSet('folder', this.value)" class="w-full text-sm border rounded-xl p-3 bg-gray-50"><option value="">Sin carpeta</option>${(c.folders || []).map(fd => `<option ${fd.name === EP.folder ? 'selected' : ''}>${esc(fd.name)}</option>`).join('')}</select>
        <label class="flex items-center gap-2 text-sm font-bold text-gray-700 mt-4"><input type="checkbox" ${EP.autoPublish !== false ? 'checked' : ''} onchange="epSet('autoPublish', this.checked)" class="w-4 h-4 accent-brand-600"> Publicar automáticamente al programar</label></div>
    </section>`;
}

function epFormatDetails() {
  const f = EP.format;
  if (f.includes('Reel') || f.includes('Story')) {
    return `<section class="bg-white rounded-2xl border overflow-hidden"><div class="bg-gray-50 px-5 py-3 flex justify-between items-center border-b"><h3 class="text-xs font-black uppercase text-gray-900"><i class="ph ph-video-camera text-brand-600"></i> Guion ${f.includes('Story') ? 'de la historia' : 'del video'}</h3>
      <div class="flex items-center gap-2"><label class="text-[11px] font-bold text-gray-500">Duración <input value="${esc(EP.duration || '')}" oninput="epSet('duration', this.value)" placeholder="15-20 s" class="ml-1 border rounded-lg px-2 py-1 w-24"></label><button onclick="EP.scriptData.push({txt:'',vis:'',fol:''}); epDirty=true; renderPostEditor()" class="text-xs bg-white border px-3 py-1.5 rounded-lg font-bold">+ Escena</button></div></div>
      <div class="divide-y">${EP.scriptData.map((s, i) => `<div class="grid grid-cols-[28px_1fr_1fr_1fr_28px] gap-2 p-3 items-start"><span class="font-black text-gray-400 text-sm pt-2">${i + 1}</span>
        <textarea aria-label="Texto escena ${i + 1}" oninput="EP.scriptData[${i}].txt=this.value; epDirty=true" rows="2" placeholder="Lo que se dice" class="text-xs border rounded-lg p-2">${esc(s.txt)}</textarea>
        <textarea aria-label="Visual escena ${i + 1}" oninput="EP.scriptData[${i}].vis=this.value; epDirty=true" rows="2" placeholder="Lo que se ve" class="text-xs border rounded-lg p-2">${esc(s.vis)}</textarea>
        <textarea aria-label="Audio escena ${i + 1}" oninput="EP.scriptData[${i}].fol=this.value; epDirty=true" rows="2" placeholder="Audio / foley" class="text-xs border rounded-lg p-2">${esc(s.fol || '')}</textarea>
        <button onclick="EP.scriptData.splice(${i},1); epDirty=true; renderPostEditor()" aria-label="Quitar escena" class="text-gray-300 hover:text-red-500 pt-2"><i class="ph ph-trash"></i></button></div>`).join('') || '<p class="p-5 text-sm text-gray-400 font-bold">Sin escenas. Agrega la primera.</p>'}</div></section>`;
  }
  if (f.includes('Carrusel')) {
    return `<section class="bg-white rounded-2xl border overflow-hidden"><div class="bg-gray-50 px-5 py-3 flex justify-between items-center border-b"><h3 class="text-xs font-black uppercase text-gray-900"><i class="ph ph-images text-brand-600"></i> Textos de cada slide</h3><button onclick="EP.carouselData.push({copy:'',vis:''}); epDirty=true; renderPostEditor()" class="text-xs bg-white border px-3 py-1.5 rounded-lg font-bold">+ Slide</button></div>
      <div class="divide-y">${EP.carouselData.map((s, i) => `<div class="grid grid-cols-[36px_1fr_1fr_28px] gap-2 p-3 items-start"><span class="font-black text-brand-600 text-xs bg-brand-50 rounded-lg text-center py-2">S${i + 1}</span>
        <textarea aria-label="Texto slide ${i + 1}" oninput="EP.carouselData[${i}].copy=this.value; epDirty=true" rows="2" placeholder="Texto del slide" class="text-xs border rounded-lg p-2">${esc(s.copy)}</textarea>
        <textarea aria-label="Diseño slide ${i + 1}" oninput="EP.carouselData[${i}].vis=this.value; epDirty=true" rows="2" placeholder="Indicación de diseño" class="text-xs border rounded-lg p-2">${esc(s.vis)}</textarea>
        <button onclick="EP.carouselData.splice(${i},1); epDirty=true; renderPostEditor()" aria-label="Quitar slide" class="text-gray-300 hover:text-red-500 pt-2"><i class="ph ph-trash"></i></button></div>`).join('') || '<p class="p-5 text-sm text-gray-400 font-bold">Sin slides.</p>'}</div></section>`;
  }
  if (f.includes('Imagen')) {
    const fld = (k, l, rows = 1) => `<div><label class="block text-[11px] font-black text-gray-700 mb-1" for="ep-img-${k}">${l}</label>${rows > 1 ? `<textarea id="ep-img-${k}" rows="${rows}" oninput="epSet('img_${k}', this.value)" class="w-full text-sm border rounded-lg p-2.5 bg-gray-50">${esc(EP['img_' + k] || '')}</textarea>` : `<input id="ep-img-${k}" value="${esc(EP['img_' + k] || '')}" oninput="epSet('img_${k}', this.value)" class="w-full text-sm border rounded-lg p-2.5 bg-gray-50">`}</div>`;
    return `<section class="bg-white rounded-2xl border p-5"><h3 class="text-xs font-black uppercase text-gray-900 mb-3"><i class="ph ph-image text-brand-600"></i> Elementos gráficos (copy in)</h3><div class="grid md:grid-cols-2 gap-4">${fld('title', 'Título')}${fld('subtitle', 'Subtítulo')}${fld('copyin', 'Copy in', 3)}${fld('features', 'Características clave', 3)}${fld('details', 'Descripción gráfica / indicaciones de diseño', 3)}${fld('promo', 'Oferta / promo')}${fld('cta', 'CTA visual')}</div></section>`;
  }
  return '';
}

function toggleNetwork(n) {
  const l = EP.networks;
  if (l.includes(n)) { if (l.length === 1) return showToast('El post necesita al menos una red', 'red'); EP.networks = l.filter(x => x !== n); }
  else EP.networks = [...l, n];
  EP.platform = EP.networks[0]; epDirty = true; renderPostEditor();
}
function epSetFormat(n, v) { if (v === EP.format) delete EP.formats[n]; else EP.formats[n] = v; epDirty = true; renderPostEditor(); }

// ---------------------------------------------------------------- colaboradores y enlace de historias (Meta)
const COLLAB = { Facebook: 5, Instagram: 3 };
function collabNames(p, n) {
  const one = (t) => { const id = t.match(/[?&]id=(\d{5,})/) || t.match(/facebook\.com\/people\/[^/]+\/(\d{5,})/i); if (id) return id[1];
    return t.replace(/^https?:\/\//i, '').replace(/^(www\.|m\.|web\.)?(facebook|instagram|fb)\.com\/(pg\/)?/i, '').split(/[/?#]/)[0].replace(/^@/, ''); };
  return [...new Set(String(p.collabs?.[n] || '').split(/[\s,;]+/).filter(Boolean).map(one).filter(Boolean))];
}
/** Qué hay que publicar a mano porque la API de Meta no lo permite (igual que manualExtras en el servidor). */
function epManual(n) {
  if (EP.extrasAuto || !COLLAB[n]) return '';
  if (/Story/.test(epFormat(n))) return (EP.storyLink || '').trim() ? 'link' : '';
  return n === 'Facebook' && !/Reel/.test(epFormat(n)) && collabNames(EP, n).length ? 'collab' : '';
}
function epSetCollab(n, v) { EP.collabs = { ...(EP.collabs || {}), [n]: v }; epDirty = true; paintExtras(); }
function paintExtras() { const el = document.getElementById('ep-extras-how'); if (el) el.innerHTML = extrasHow(); }
function extrasHow() {
  const nets = EP.networks.filter(n => COLLAB[n]); const stories = nets.filter(n => /Story/.test(epFormat(n)));
  const link = stories.length && (EP.storyLink || '').trim(); const fbImg = nets.includes('Facebook') && !/Reel|Story/.test(epFormat('Facebook')) && collabNames(EP, 'Facebook').length;
  if (!link && !fbImg) return '';
  const what = link ? 'el enlace' : 'los colaboradores'; const on = link ? stories.join(' y ') : 'Facebook';
  const opt = (v, t, d) => `<label class="flex gap-2 items-start rounded-xl border p-3 cursor-pointer ${!!EP.extrasAuto === v ? 'border-brand-600 bg-brand-50' : 'bg-white'}"><input type="radio" name="ep-extras" class="mt-0.5 accent-brand-600" ${!!EP.extrasAuto === v ? 'checked' : ''} onchange="epSet('extrasAuto', ${v}); paintExtras()"><span class="text-xs text-gray-600"><b class="block text-sm text-gray-900">${t}</b>${d}</span></label>`;
  const logs = publishLogsOf(EP).filter(([n, l]) => l?.status === 'manual' && l.reason && epManual(n));
  return `<div class="mt-4 rounded-2xl bg-amber-50 border border-amber-200 p-4">
    <p class="text-xs font-bold text-amber-900 mb-3"><i class="ph ph-info"></i> Meta no deja que un sistema externo agregue ${what} ${link ? 'a una historia' : 'a una imagen o carrusel de Facebook'}. Solo se puede desde Meta Business Suite o la app. Elige qué hacer en ${on}:</p>
    <div class="grid sm:grid-cols-2 gap-2">${opt(false, `Publicarlo a mano, con ${what}`, 'A la hora programada te llega el aviso y aquí tienes todo listo para copiar.')}${opt(true, `Publicarlo solo, sin ${what}`, 'El sistema lo publica en automático y omite ese dato.')}</div>
    ${!EP.extrasAuto && !EP.__new ? `<div class="flex flex-wrap gap-2 mt-3"><button type="button" onclick="copyText(${link ? 'EP.storyLink' : "collabNames(EP, 'Facebook').join(', ')"}, this)" class="text-xs font-black border bg-white rounded-lg px-3 py-2"><i class="ph ph-copy"></i> Copiar ${what}</button>${link ? '' : `<button type="button" onclick="copyText(epCaption('Facebook'), this)" class="text-xs font-black border bg-white rounded-lg px-3 py-2"><i class="ph ph-copy"></i> Copiar texto</button>`}
      ${(EP.assets || []).map((a, i) => `<a href="${esc(a.url)}" download="${esc(a.name || 'arte')}" class="text-xs font-black border bg-white rounded-lg px-3 py-2"><i class="ph ph-download-simple"></i> Arte${EP.assets.length > 1 ? ' ' + (i + 1) : ''}</a>`).join('')}
      <a href="https://business.facebook.com/latest/content_calendar" target="_blank" rel="noopener" class="text-xs font-black border bg-white rounded-lg px-3 py-2"><i class="ph ph-arrow-square-out"></i> Abrir Meta Business Suite</a>
      ${(link ? stories : ['Facebook']).filter(n => publishLogsOf(EP).find(x => x[0] === n)?.[1]?.status !== 'published').map(n => `<button type="button" onclick="manualDone('${n}')" class="text-xs font-black bg-brand-600 text-white rounded-lg px-3 py-2"><i class="ph ph-check"></i> Ya lo publiqué en ${n}</button>`).join('')}</div>` : ''}
    ${logs.length ? '<p class="text-xs font-black text-amber-900 mt-3" role="status">Ya es hora de publicarlo a mano.</p>' : ''}</div>`;
}
function metaExtrasHtml() {
  const nets = EP.networks.filter(n => COLLAB[n]); if (!nets.length) return '';
  const stories = nets.filter(n => /Story/.test(epFormat(n))); const posts = nets.filter(n => !/Story/.test(epFormat(n)));
  const cl = 'w-full text-sm border rounded-xl p-3 bg-gray-50 focus:bg-white outline-none focus:ring-2 focus:ring-brand-500';
  const help = { Instagram: 'Hasta 3 usuarios públicos, separados por coma. Reciben la invitación cuando se publica y deciden si la aceptan.',
    Facebook: posts.includes('Facebook') && /Reel/.test(epFormat('Facebook')) ? 'Hasta 5 páginas de Facebook, separadas por coma: usuario, dirección o ID numérico. Se invitan cuando se publica el Reel. Meta permite 10 invitaciones al día por página.' : 'Hasta 5 páginas, separadas por coma. En imágenes y carruseles de Facebook hay que agregarlas a mano.' };
  return `<section class="bg-white rounded-2xl border p-5" aria-labelledby="ep-ex-h"><h3 id="ep-ex-h" class="text-xs font-black uppercase text-gray-900 mb-3">${posts.length ? 'Colaboradores' : ''}${posts.length && stories.length ? ' y ' : ''}${stories.length ? 'Enlace de la historia' : ''} <span class="normal-case font-bold text-gray-400">(opcional)</span></h3>
    <div class="space-y-4">${posts.map(n => `<div><label for="ep-col-${n}" class="block text-[11px] font-black text-gray-700 mb-1"><i class="ph-fill ph-${NETWORKS[n].icon}"></i> Colaboradores en ${n}</label>
      <div class="flex gap-2"><input id="ep-col-${n}" value="${esc(EP.collabs?.[n] || '')}" oninput="epSetCollab('${n}', this.value)" placeholder="${n === 'Instagram' ? '@usuario1, @usuario2' : 'Usuario, dirección o ID de la página'}" class="${cl}">${n === 'Facebook' && /Reel/.test(epFormat(n)) ? '<button type="button" onclick="checkCollabs(this)" class="shrink-0 text-xs font-black border border-brand-200 text-brand-700 rounded-xl px-3 hover:bg-brand-50">Comprobar</button>' : ''}</div>
      <p class="text-[11px] text-gray-500 mt-1">${help[n]}</p>${n === 'Facebook' ? '<div id="ep-col-check" class="text-xs font-bold mt-1" role="status"></div>' : ''}</div>`).join('')}
    ${stories.length ? `<div><label for="ep-story-link" class="block text-[11px] font-black text-gray-700 mb-1"><i class="ph ph-link"></i> Enlace web (${stories.join(' y ')})</label><input id="ep-story-link" type="url" value="${esc(EP.storyLink || '')}" oninput="epSet('storyLink', this.value); paintExtras(); refreshPreview()" placeholder="https://gruponuwek.com/…" class="${cl}"></div>` : ''}</div>
    <div id="ep-extras-how">${extrasHow()}</div></section>`;
}
async function checkCollabs(btn) {
  const out = document.getElementById('ep-col-check'); btn.disabled = true; out.textContent = 'Buscando en Facebook…';
  try {
    const r = await api(`/api/clients/${encodeURIComponent(getActiveClient().id)}/collab-check`, { method: 'POST', body: { names: EP.collabs?.Facebook || '' } });
    out.innerHTML = (r.demo ? '<p class="text-gray-500">Modo demo: no se consulta a Meta.</p>' : '') + r.pages.map(p => p.id && !p.unverified ? `<p class="text-green-700"><i class="ph ph-check"></i> ${esc(p.name)}</p>` : p.id ? `<p class="text-amber-700">${esc(p.input)}: es un ID válido, pero Meta no dejó ver su nombre. Se intentará invitar.</p>` : `<p class="text-red-700">${esc(p.input)}: ${esc(p.error)}</p>`).join('');
  } catch (e) { out.innerHTML = `<span class="text-red-700">${esc(e.message)}</span>`; }
  btn.disabled = false;
}
async function manualDone(net) {
  const c = getActiveClient(); const p = persistEP(); if (!p) return; epDirty = false;
  try {
    await pushState();
    Server.publishLog[`${p.id}:${net}`] = await api(`/api/clients/${encodeURIComponent(c.id)}/posts/${encodeURIComponent(p.id)}/manual-done`, { method: 'POST', body: { network: net } });
    if (publishLogsOf(p).every(([, l]) => l && ['published', 'processing'].includes(l.status))) { const cur = c.parrilla.find(x => x.id === p.id); cur.status = 'publicado'; EP.status = 'publicado'; saveState(); }
    showToast(`Marcado como publicado en ${net}`, 'green'); renderPostEditor();
  } catch (e) { showToast(e.message, 'red'); }
}

// ---------------------------------------------------------------- vista previa en celular
function epPreview(c) {
  const nets = EP.networks; const net = nets.includes(epPreviewNet) ? epPreviewNet : nets[0];
  const handle = (c.name || 'marca').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
  const assets = EP.assets || []; const a = assets[0];
  const fmt = epFormat(net); const vertical = /Reel|Story/.test(fmt) || net === 'TikTok';
  const cvr = /Reel/.test(fmt) ? EP.cover : null; const vpE = a && isVideo(a) ? (cvr?.web || cvr?.url || a.poster || a.thumb) : '';
  const media = (cls = '') => a ? (isVideo(a) ? (vpE ? `<img src="${esc(vpE)}" alt="" class="w-full h-full object-cover ${cls}">` : `<video src="${esc(a.url)}#t=0.5" muted class="w-full h-full object-cover ${cls}"></video>`) : isImage(a) ? `<img src="${esc(a.url)}" alt="" class="w-full h-full object-cover ${cls}">` : '') : `<div class="w-full h-full flex items-center justify-center text-gray-300 bg-gradient-to-br from-gray-100 to-gray-200 ${cls}"><i class="ph ph-image text-4xl"></i></div>`;
  const cap = epCaption(net);
  const short = (n) => esc(cap.length > n ? cap.slice(0, n) + '… más' : cap);
  const dots = assets.length > 1 ? `<div class="flex justify-center gap-1 py-1.5">${assets.slice(0, 10).map((_, i) => `<span class="w-1.5 h-1.5 rounded-full ${i ? 'bg-gray-300' : 'bg-blue-500'}"></span>`).join('')}</div>` : '';
  let screen;
  if (/Story/.test(fmt)) screen = `<div class="relative h-full bg-black">${media()}<div class="absolute top-2 inset-x-2 h-0.5 bg-white/40 rounded"><div class="w-1/3 h-full bg-white rounded"></div></div><div class="absolute top-4 left-3 flex items-center gap-2 text-white text-[11px] font-bold"><span class="w-6 h-6 rounded-full bg-gradient-to-tr from-yellow-400 to-pink-600"></span>${esc(handle)}</div></div>`;
  else if (vertical) screen = `<div class="relative h-full bg-black text-white">${media()}<div class="absolute right-2 bottom-24 flex flex-col gap-4 text-xl items-center"><i class="ph-fill ph-heart"></i><i class="ph-fill ph-chat-circle"></i><i class="ph-fill ph-share-fat"></i></div><div class="absolute bottom-3 left-3 right-12 text-[11px] leading-snug"><b>@${esc(handle)}</b><p class="mt-1 whitespace-pre-wrap">${short(110)}</p></div><div class="absolute top-3 inset-x-0 text-center text-[11px] font-bold">${net === 'TikTok' ? 'Siguiendo · <u>Para ti</u>' : 'Reels'}</div></div>`;
  else if (net === 'X') screen = `<div class="p-3 bg-white h-full overflow-hidden"><div class="flex gap-2"><span class="w-9 h-9 rounded-full bg-gray-200 shrink-0"></span><div class="min-w-0 text-[12px]"><b>${esc(c.name)}</b> <span class="text-gray-500">@${esc(handle)} · 1 m</span><p class="whitespace-pre-wrap mt-1">${esc(cap.slice(0, 280))}</p>${a && fmt !== 'Solo texto' ? `<div class="mt-2 rounded-2xl overflow-hidden border aspect-video">${media()}</div>` : ''}<div class="flex justify-between text-gray-500 mt-2 text-sm"><i class="ph ph-chat-circle"></i><i class="ph ph-repeat"></i><i class="ph ph-heart"></i><i class="ph ph-chart-bar"></i></div></div></div></div>`;
  else if (net === 'LinkedIn' || net === 'Facebook' || net === 'Threads') screen = `<div class="bg-white h-full overflow-hidden text-[12px]"><div class="flex items-center gap-2 p-3"><span class="w-9 h-9 rounded-${net === 'LinkedIn' ? 'md' : 'full'} bg-gray-200"></span><div><b>${esc(c.name)}</b><div class="text-[10px] text-gray-500">${net === 'LinkedIn' ? '1.234 seguidores · ' : ''}Ahora · <i class="ph ph-globe-hemisphere-west"></i></div></div></div><p class="px-3 pb-2 whitespace-pre-wrap">${short(220)}</p>${fmt !== 'Solo texto' ? `<div class="aspect-[4/5] bg-gray-100">${media()}</div>${dots}` : ''}<div class="flex justify-around text-gray-500 py-2 border-t text-[11px] font-bold"><span><i class="ph ph-thumbs-up"></i> Me gusta</span><span><i class="ph ph-chat-circle"></i> Comentar</span><span><i class="ph ph-share-fat"></i> Compartir</span></div></div>`;
  else if (net === 'YouTube') screen = `<div class="bg-white h-full text-[12px]"><div class="aspect-video bg-black">${media()}</div><div class="p-3"><b class="text-[13px]">${esc(EP.internalTitle || 'Título del video')}</b><p class="text-gray-500 mt-1">${esc(c.name)} · 0 vistas</p></div></div>`;
  else if (net === 'Pinterest') screen = `<div class="bg-white h-full p-3"><div class="rounded-2xl overflow-hidden aspect-[2/3]">${media()}</div><p class="text-[12px] font-bold mt-2">${esc(EP.internalTitle)}</p></div>`;
  else screen = `<div class="bg-white h-full overflow-hidden text-[12px]"><div class="flex items-center justify-between px-3 py-2"><span class="flex items-center gap-2 font-bold"><span class="w-7 h-7 rounded-full bg-gradient-to-tr from-yellow-400 to-pink-600 p-0.5"><span class="block w-full h-full rounded-full bg-white"></span></span>${esc(handle)}</span><i class="ph ph-dots-three"></i></div><div class="aspect-[4/5] bg-gray-100">${media()}</div>${dots}<div class="flex justify-between px-3 pt-1 text-lg"><span class="flex gap-3"><i class="ph ph-heart"></i><i class="ph ph-chat-circle"></i><i class="ph ph-paper-plane-tilt"></i></span><i class="ph ph-bookmark-simple"></i></div><p class="px-3 pt-1"><b>1.284 Me gusta</b></p><p class="px-3 pt-0.5 whitespace-pre-wrap"><b>${esc(handle)}</b> ${short(125)}</p></div>`;
  if (window.Mockup) {
    const brand = { name: c.profile?.name || c.name, handle: c.profile?.handle || handle, avatar: brandAvatar(c) };
    const isVert = /Story|Reel/.test(fmt) || net === 'TikTok' || net === 'YouTube';
    screen = `<div class="h-full overflow-y-auto bg-white ${isVert ? '' : 'pt-1'}" style="scrollbar-width:none">${Mockup.render({ assets, cover: cvr, copy: cap, hashtags: '', format: fmt, link: EP.finalLink, storyLink: /Story/.test(fmt) ? EP.storyLink : '' }, net, brand).replace('class="mk ', 'style="border:0;border-radius:0;max-width:none" class="mk ')}</div>`;
  }
  return `<div class="p-5 sticky top-0">
    <div class="flex flex-wrap gap-1 mb-4" role="tablist" aria-label="Red de la vista previa">${nets.map(n => `<button role="tab" aria-selected="${n === net}" onclick="epPreviewNet='${n}'; refreshPreview()" class="text-[11px] font-black px-2.5 py-1 rounded-full ${n === net ? 'text-white' : 'bg-white border text-gray-600'}" style="${n === net ? 'background:' + NETWORKS[n].color : ''}">${n}</button>`).join('')}</div>
    <div class="mx-auto w-[260px] h-[530px] rounded-[2.4rem] border-[9px] border-gray-900 bg-gray-900 shadow-2xl overflow-hidden relative">
      <div class="absolute top-0 left-1/2 -translate-x-1/2 w-24 h-5 bg-gray-900 rounded-b-2xl z-10"></div>
      <div class="h-full rounded-[1.7rem] overflow-hidden bg-white pt-5">${screen}</div>
    </div>
    <p class="text-center text-[11px] font-bold text-gray-400 mt-3">${esc(net)} · ${esc(fmtShort(fmt))}${assets.length > 1 ? ` · ${assets.length} archivos · desliza la imagen para verlos` : ''}</p>
    ${(EP.clientComments || []).length ? `<button onclick="editPostToApprovals()" class="mt-4 w-full text-xs font-black bg-brand-50 text-brand-700 rounded-xl py-2.5"><i class="ph ph-chat-circle"></i> ${EP.clientComments.length} comentario(s) del cliente</button>` : ''}
  </div>`;
}
function editPostToApprovals() { const id = EP.id; closePostEditor(true); apprSel = id; apprFilter = 'all'; switchView('approvals'); }

// ---------------------------------------------------------------- guardar
function collectPost() {
  if (!EP.internalTitle.trim()) { showToast('Escribe el título interno del post', 'red'); document.getElementById('ep-title')?.focus(); return null; }
  const p = JSON.parse(JSON.stringify(EP)); delete p.__new; delete p.__openedAt; delete p.__assetsAtOpen;
  p.platform = p.networks[0];
  for (const n of Object.keys(p.copies)) if (!p.networks.includes(n) || !String(p.copies[n]).trim()) delete p.copies[n];
  for (const n of Object.keys(p.formats)) if (!p.networks.includes(n)) delete p.formats[n];
  p.assets = (window.__postAssets || p.assets || []).slice();
  if (p.assets.length) p.mediaUrl = p.assets.filter(a => /^(image|video)\//.test(a.type)).map(a => a.publicUrl || (location.origin + a.url)).join('\n');
  p.updatedAt = Date.now();
  return p;
}
function persistEP() {
  const c = getActiveClient(); const p = collectPost(); if (!p) return null;
  const i = c.parrilla.findIndex(x => x.id === p.id);
  const prev = i > -1 ? c.parrilla[i] : null;
  if (prev) {
    // Lo que llegó mientras editabas (arte del diseñador, comentarios del cliente) no se pisa
    for (const k of ['artVersions', 'artComments', 'clientComments']) if ((prev[k] || []).length > (p[k] || []).length) p[k] = prev[k];
    const untouched = JSON.stringify((p.assets || []).map(a => a.url)) === EP.__assetsAtOpen;
    if (untouched && (prev.artUpdatedAt || 0) > (EP.__openedAt || 0)) { p.assets = prev.assets; p.mediaUrl = prev.mediaUrl; p.artUpdatedAt = prev.artUpdatedAt; }
  }
  // Si cambió el arte desde el panel, se guarda como una versión más del historial
  const urls = (p.assets || []).map(a => a.url).join('|');
  const lastV = (p.artVersions || []).slice(-1)[0];
  if (urls && urls !== (lastV?.assets || []).map(a => a.url).join('|') && urls !== (prev?.assets || []).map(a => a.url).join('|')) {
    if (!(p.artVersions || []).length && (prev?.assets || []).length) p.artVersions = [{ id: 'av_ini_' + p.id, n: 1, at: prev.createdAt || Date.now(), by: 'Arte inicial', note: '', assets: prev.assets.map(a => ({ ...a })) }];
    p.artVersions = [...(p.artVersions || []), { id: 'av_' + Date.now(), n: (p.artVersions || []).length + 1, at: Date.now(), by: Server.me?.user || 'Agencia', note: 'Arte cargado desde el panel', assets: p.assets.map(a => ({ ...a })) }];
  }
  if (i > -1) c.parrilla[i] = { ...prev, ...p }; else c.parrilla.push(p);
  EP.artVersions = p.artVersions; EP.__assetsAtOpen = JSON.stringify((p.assets || []).map(a => a.url)); EP.__openedAt = Date.now();
  EP.__new = false;
  saveState();
  return p;
}
function publishProblems(p) {
  const issues = [];
  for (const n of p.networks) {
    const fmt = (p.formats || {})[n] || p.format; const st = /Story/.test(fmt || ''); const cap = st ? '' : [((p.copies || {})[n] || p.copyOut || ''), n === 'X' ? '' : p.hashtags].filter(Boolean).join('\n\n');
    if (!NETWORKS[n].publish) continue;
    if (st && !p.assets.some(a => isImage(a) || isVideo(a))) issues.push(`La historia de ${n} necesita una imagen o un video.`);
    if (st && !['Instagram', 'Facebook'].includes(n)) issues.push(`${n} no tiene historias: cambia el formato para ${n}.`);
    if (/Story/.test(fmt) && ['Facebook', 'Instagram'].includes(n) && (p.storyLink || '').trim() && !/^https?:\/\/[^\s.]+\.[^\s]+$/i.test(p.storyLink.trim())) issues.push('El enlace de la historia debe empezar con https:// y ser una dirección completa.');
    if (COLLAB[n] && !/Story/.test(fmt)) {
      const l = collabNames(p, n);
      if (l.length > COLLAB[n]) issues.push(`${n} admite hasta ${COLLAB[n]} colaboradores.`);
      if (n === 'Instagram' && l.some(x => !/^[\w.]{1,30}$/.test(x))) issues.push('Revisa los colaboradores de Instagram: escribe solo el usuario, por ejemplo @gruponuwek.');
      if (n === 'Facebook' && l.length && /Reel/.test(fmt) && !(p.assets.length === 1 && isVideo(p.assets[0]))) issues.push('Para invitar colaboradores en un Reel de Facebook el arte debe ser un solo video.');
    }
    if (fmt !== 'Solo texto' && !p.assets.length && ['Instagram', 'TikTok'].includes(n)) issues.push(`${n} necesita el arte final.`);
    if (fmt === 'Solo texto' && ['Instagram', 'TikTok'].includes(n)) issues.push(`${n} no admite publicaciones de solo texto.`);
    if (n === 'TikTok' && p.assets.length && !p.assets.some(isVideo) && !fmt.includes('Carrusel')) issues.push('TikTok necesita un video.');
    if ([...cap].length > NETWORKS[n].limit) issues.push(`El copy de ${n} pasa el límite de ${NETWORKS[n].limit} caracteres.`);
  }
  return issues;
}
function savePost(mode = 'save') {
  if (!EP) return;
  if (mode === 'schedule') {
    const draft = collectPost(); if (!draft) return;
    const issues = publishProblems(draft);
    if (issues.length) return showToast(issues[0], 'red');
    if (!draft.date) return showToast('Ponle fecha y hora para poder programarlo', 'red');
    if (new Date(`${draft.date}T${draft.time || '09:00'}`) < new Date()) return showToast('Esa fecha y hora ya pasaron: cámbiala o usa "Publicar ya"', 'red');
    EP.status = 'programado'; EP.autoPublish = true; EP.dateTentative = false;
  }
  const p = persistEP(); if (!p) return;
  epDirty = false;
  const manual = p.networks.filter(n => !NETWORKS[n].publish);
  closePostEditor(true);
  if (state.currentView === 'parrilla') renderParrilla(); else switchView(state.currentView);
  showToast(mode === 'schedule' ? `Programado para el ${p.date} a las ${p.time || '09:00'}${manual.length ? ` (${manual.join(', ')} se publica manual; te avisamos)` : ''}` : 'Post guardado', 'green');
}
function duplicatePost() {
  const c = getActiveClient(); const src = collectPost(); if (!src) return;
  const copy = { ...JSON.parse(JSON.stringify(src)), id: 'p' + Date.now(), internalTitle: src.internalTitle + ' (copia)', status: 'borrador', review: null, clientComments: [], internalChat: [], createdAt: Date.now() };
  c.parrilla.push(copy); saveState();
  EP = { ...copy, __new: false }; epDirty = false; renderPostEditor();
  showToast('Post duplicado. Estás editando la copia.', 'green');
}
function deletePostFromEditor() {
  const id = EP.id;
  openConfirm('Eliminar contenido', '¿Seguro que deseas borrar este post? Se perderán el guion, los copys y los comentarios.', () => {
    const c = getActiveClient(); c.parrilla = c.parrilla.filter(p => p.id !== id); saveState();
    closePostEditor(true); if (state.currentView === 'parrilla') renderParrilla(); else switchView(state.currentView);
    showToast('Post eliminado', 'brand');
  });
}
function promptDeletePost(id) { openConfirm('Eliminar contenido', '¿Seguro que deseas borrar este post?', () => { const c = getActiveClient(); c.parrilla = c.parrilla.filter(p => p.id !== id); saveState(); renderParrilla(); showToast('Post eliminado', 'brand'); }); }
function closeModal() { if (EP) return closePostEditor(); document.getElementById('modal-container').innerHTML = ''; }

// ---------------------------------------------------------------- versiones del arte y link para diseño
function artVersionsHtml() {
  const vs = EP.artVersions || []; const cm = EP.artComments || [];
  const thumb = (a) => (/^video\//.test(a.type || '') || /^image\//.test(a.type || '')) ? `<span class="w-14 h-[70px] rounded-md overflow-hidden bg-black shrink-0">${assetPreview(a)}</span>` : `<span class="text-[10px] text-gray-300">${esc(a.name || 'archivo')}</span>`;
  return `<div class="mt-5 border-t border-gray-800 pt-4">
    <div class="flex flex-wrap items-center justify-between gap-2 mb-2">
      <h4 class="text-[11px] font-black uppercase text-gray-300"><i class="ph ph-clock-counter-clockwise"></i> Versiones del arte (${vs.length})</h4>
      ${EP.__new ? '' : `<button type="button" onclick="artLinkOf('${EP.id}')" class="text-xs bg-brand-600 hover:bg-brand-500 text-white px-3 py-2 rounded-lg font-black"><i class="ph ph-palette"></i> Link de arte</button>`}
    </div>
    ${vs.length ? `<ol class="space-y-2 max-h-72 overflow-y-auto pr-1">${[...vs].reverse().map((v, k) => `<li class="rounded-xl bg-gray-900 border border-gray-800 p-3">
      <div class="flex items-center justify-between gap-2 text-xs"><span class="font-black text-white">Versión ${v.n || vs.length - k}${k === 0 ? ' <span class="text-yellow-400">· actual</span>' : ''}</span><span class="text-gray-400">${esc(v.by || '')} · ${new Date(v.at).toLocaleString('es-MX', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</span></div>
      ${v.note ? `<p class="text-xs text-gray-300 mt-1">${esc(v.note)}</p>` : ''}
      <div class="flex gap-2 mt-2 overflow-x-auto items-center">${(v.assets || []).map(thumb).join('')}${k ? `<button type="button" onclick="restoreArtVersion('${esc(v.id)}')" class="ml-auto shrink-0 text-[11px] font-black bg-gray-800 hover:bg-gray-700 text-gray-200 rounded-lg px-2.5 py-1.5">Usar esta versión</button>` : ''}</div></li>`).join('')}</ol>`
      : '<p class="text-xs text-gray-400">Cada vez que el equipo de arte o tú suban un arte nuevo, aquí queda la versión anterior para comparar.</p>'}
    ${cm.length ? `<div class="mt-3 space-y-1.5">${cm.slice(-6).map(c => `<p class="text-xs text-gray-300 bg-gray-900 rounded-lg px-3 py-2"><b class="text-white">${esc(c.author)}</b> <span class="text-gray-500">${c.from === 'arte' ? '· diseño' : '· agencia'}</span> ${esc(c.text)}</p>`).join('')}</div>` : ''}
    ${EP.__new ? '' : `<div class="flex gap-2 mt-3"><label for="ep-artnote" class="sr-only">Ajuste para diseño</label><input id="ep-artnote" placeholder="Pide un ajuste al equipo de arte (lo verán en su link)…" class="flex-1 min-w-0 text-sm rounded-xl p-2.5 border border-gray-700 bg-gray-900 text-gray-200 outline-none focus:border-yellow-400"><button type="button" onclick="addArtComment()" class="text-xs bg-gray-800 hover:bg-gray-700 text-gray-200 px-3 rounded-lg font-black">Enviar</button></div>`}
  </div>`;
}
function restoreArtVersion(id) {
  const v = (EP.artVersions || []).find(x => x.id === id); if (!v) return;
  window.__postAssets = v.assets.map(a => ({ ...a })); EP.assets = window.__postAssets.slice();
  epDirty = true; renderPostAssets(); refreshPreview();
  showToast(`Versión ${v.n} lista como arte actual. Pulsa "Solo guardar" para confirmarla.`, 'brand');
}
function addArtComment() {
  const el = document.getElementById('ep-artnote'); const text = el.value.trim(); if (!text) return;
  const c = getActiveClient(); const p = c.parrilla.find(x => x.id === EP.id);
  const cm = { id: 'ac_' + Date.now(), author: Server.me?.user || 'Agencia', text, at: Date.now(), time: new Date().toLocaleString('es-MX', { dateStyle: 'short', timeStyle: 'short' }), from: 'equipo' };
  (EP.artComments ||= []).push(cm); if (p) { p.artComments = [...(p.artComments || []), cm]; saveState(); }
  renderPostEditor(); showToast('Ajuste enviado al equipo de arte', 'green');
}
/** Link propio de un post para producción audiovisual: solo abre ese post. */
async function artLinkOf(id) {
  const c = getActiveClient();
  if (EP && EP.id === id && epDirty) { if (!persistEP()) return; epDirty = false; EP.__new = false; renderPostEditor(); }
  const p = c?.parrilla.find(x => x.id === id); if (!p) return showToast('Guarda el post antes de generar su link', 'red');
  const t = p.internalTitle || 'Post';
  try {
    const share = await createShare('art', { postIds: [id] }, t, 60);
    showShareModal({ title: 'Link de arte de este post', share, single: true, message: `Hola, este es el link para dejar el arte final de "${t}" de ${c.name}:`,
      note: `Quien abra este link ve únicamente <b>${esc(t)}</b>: sus lineamientos, sus notas y el espacio para subir el arte final. No ve otros posts, la parrilla ni el panel. Siempre es el mismo link para este post.` });
  } catch (e) { showToast(e.message, 'red'); }
}
async function cancelArtLink(token) {
  try { await api('/api/shares/' + encodeURIComponent(token), { method: 'DELETE' }); document.getElementById('dialog-container').innerHTML = ''; showToast('Link cancelado: ya no abre. Si generas otro, será distinto.', 'green'); } catch (e) { showToast(e.message, 'red'); }
}
async function shareArtLink(scope, title) {
  try {
    const share = await createShare('art', scope, title, 60);
    showShareModal({ title: 'Link de arte', share, message: `Hola, aquí están los lineamientos de "${title}" de ${getActiveClient().name}: copy in, copy out, guion y referencias. Sube el arte o video final en el link; cada ajuste queda guardado como una versión nueva:`, note: 'Tu equipo ve medidas, copy in y copy out (por red), guion con audio, referencias, notas y comentarios del cliente, sin entrar al panel ni buscar en el calendario. Cada entrega aparece aquí como una versión nueva.' });
  } catch (e) { showToast(e.message, 'red'); }
}

// ---------------------------------------------------------------- portada de Reels / videos
function coverHtml() {
  if (!epHasReel()) return ''; // la portada solo aplica a Reels
  const cv = EP.cover; const src = cv ? (cv.thumb || cv.web || cv.url) : '';
  return `<div class="mt-5 border-t border-gray-800 pt-4">
    <div class="flex items-center justify-between gap-2 mb-2"><h4 class="text-[11px] font-black uppercase text-gray-300"><i class="ph ph-image-square"></i> Portada del Reel / video</h4>
      <span class="text-[10px] font-bold text-gray-500">Se usa en la vista previa, el feed, los links y al publicar en Instagram</span></div>
    <div class="flex items-center gap-4">
      <div class="w-[84px] aspect-[9/16] rounded-xl overflow-hidden bg-gray-900 border border-gray-700 grid place-items-center shrink-0">${src ? `<img src="${esc(src)}" alt="Portada" class="w-full h-full object-cover">` : '<i class="ph ph-image text-2xl text-gray-600"></i>'}</div>
      <div class="flex flex-col gap-2">
        <label class="text-xs bg-yellow-400 hover:bg-yellow-300 text-gray-900 px-3 py-2 rounded-lg font-black cursor-pointer text-center"><i class="ph ph-upload-simple"></i> ${cv ? 'Cambiar portada' : 'Subir portada'}<input type="file" accept="image/*" class="sr-only" onchange="uploadCover(this.files)"></label>
        ${cv ? `<button type="button" onclick="EP.cover=null; epDirty=true; renderPostEditor()" class="text-xs text-gray-400 hover:text-red-400 font-bold">Quitar portada</button>` : `<p class="text-[11px] text-gray-500 max-w-[260px]">Sube la imagen que quieres como portada (1080 × 1920). Si no subes una, se usa el primer cuadro del video.</p>`}
      </div>
    </div></div>`;
}
async function uploadCover(files) {
  const f = files?.[0]; if (!f) return;
  if (!/^image\//.test(f.type)) return showToast('La portada debe ser una imagen', 'red');
  const c = getActiveClient();
  const up = await uploadMany([f], c.id); if (!up.length) return;
  EP.cover = toAsset(up[0]); epDirty = true; renderPostEditor();
  showToast('Portada lista. Guarda el post para conservarla.', 'green');
}
