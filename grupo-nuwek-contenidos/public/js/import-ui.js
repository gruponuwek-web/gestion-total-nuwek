/* import-ui.js — Ventana "Importar desde Google Docs" (pegar, subir .docx o link).
   target: { postId } para llenar el post abierto, o { gridId } para crear posts en una parrilla. */
let IMP = { target: null, posts: [], pick: new Set() };

function openDocImport(target) {
  IMP = { target: target || {}, posts: [], pick: new Set() };
  const box = document.getElementById('dialog-container');
  box.innerHTML = `<div class="fixed inset-0 glass-overlay flex items-center justify-center z-[160] p-4" onclick="if(event.target===this) this.parentElement.innerHTML=''">
    <div class="bg-white rounded-3xl shadow-2xl w-full max-w-3xl overflow-hidden flex flex-col max-h-[92vh]" role="dialog" aria-modal="true" aria-labelledby="imp-t">
      <div class="px-7 py-5 border-b bg-gray-50 flex justify-between items-start gap-4">
        <div><h3 id="imp-t" class="font-black text-lg"><i class="ph ph-file-doc text-brand-600"></i> Importar desde Google Docs</h3>
        <p class="text-xs text-gray-500 font-bold mt-1">Reconoce tus tablas de ficha, guion (#, Guión, Descripción gráfica, Foleys), copy in y carrusel.</p></div>
        <button onclick="document.getElementById('dialog-container').innerHTML=''" aria-label="Cerrar" class="text-gray-400 text-xl"><i class="ph ph-x"></i></button>
      </div>
      <div class="p-6 overflow-y-auto space-y-5" id="imp-body">
        <div class="grid sm:grid-cols-3 gap-3" role="group" aria-label="Cómo traer el documento">
          <div class="rounded-2xl border-2 border-brand-200 bg-brand-50/50 p-4 sm:col-span-3">
            <p class="text-sm font-black text-gray-900"><span class="inline-grid place-items-center w-6 h-6 rounded-full bg-brand-600 text-white text-xs mr-1">1</span> Copia y pega (lo más rápido)</p>
            <p class="text-xs text-gray-600 mt-1">En Google Docs selecciona las tablas (o todo con Ctrl/Cmd + A), copia y pega aquí abajo.</p>
            <div id="imp-paste" contenteditable="true" role="textbox" aria-multiline="true" aria-label="Pega aquí el contenido del documento" onpaste="impPaste(event)" class="mt-3 min-h-[90px] max-h-48 overflow-auto rounded-xl border border-dashed border-brand-300 bg-white p-3 text-xs text-gray-500 outline-none focus:border-brand-600" data-ph="Pega aquí (Ctrl/Cmd + V)…"></div>
          </div>
          <label class="rounded-2xl border p-4 cursor-pointer hover:bg-gray-50 sm:col-span-1">
            <p class="text-sm font-black text-gray-900"><span class="inline-grid place-items-center w-6 h-6 rounded-full bg-brand-600 text-white text-xs mr-1">2</span> Subir archivo</p>
            <p class="text-xs text-gray-600 mt-1">Google Docs → Archivo → Descargar → Microsoft Word (.docx).</p>
            <input type="file" accept=".docx,.html,.htm" class="mt-2 text-xs w-full" onchange="impFile(this.files[0])">
          </label>
          <div class="rounded-2xl border p-4 sm:col-span-2">
            <p class="text-sm font-black text-gray-900"><span class="inline-grid place-items-center w-6 h-6 rounded-full bg-brand-600 text-white text-xs mr-1">3</span> Link del documento</p>
            <p class="text-xs text-gray-600 mt-1">Compártelo como "Cualquier persona con el enlace · Lector".</p>
            <div class="flex gap-2 mt-2"><label for="imp-url" class="sr-only">Link de Google Docs</label><input id="imp-url" placeholder="https://docs.google.com/document/d/…" class="flex-1 min-w-0 text-sm border rounded-xl px-3 py-2"><button onclick="impLink(this)" class="text-xs font-black bg-brand-600 text-white rounded-xl px-4">Traer</button></div>
          </div>
        </div>
        <div id="imp-result"></div>
      </div>
      <div class="px-7 py-4 border-t bg-gray-50 flex flex-wrap justify-end gap-3" id="imp-actions"></div>
    </div></div>`;
  setTimeout(() => document.getElementById('imp-paste')?.focus(), 50);
}

function impPaste(ev) {
  const html = ev.clipboardData.getData('text/html'); const txt = ev.clipboardData.getData('text/plain');
  ev.preventDefault();
  const el = document.getElementById('imp-paste'); el.textContent = '✓ Contenido pegado. Revisa abajo lo que encontré.';
  impRun(html || `<p>${esc(txt).replace(/\n/g, '</p><p>')}</p>`, !html);
}
async function impFile(f) {
  if (!f) return;
  try {
    const html = /\.docx$/i.test(f.name) ? await DocImport.docxToHtml(await f.arrayBuffer()) : await f.text();
    impRun(html);
  } catch (e) { showToast(e.message, 'red'); }
}
async function impLink(btn) {
  const url = document.getElementById('imp-url').value.trim(); if (!url) return;
  btn.setAttribute('aria-busy', 'true');
  try { const r = await api('/api/import/gdoc?url=' + encodeURIComponent(url)); impRun(r.html); }
  catch (e) { showToast(e.message, 'red'); } finally { btn.removeAttribute('aria-busy'); }
}

function impRun(html, plainOnly) {
  const posts = DocImport.parseHtml(html, { year: new Date().getFullYear() });
  IMP.posts = posts; IMP.pick = new Set(posts.map((_, i) => i));
  const res = document.getElementById('imp-result'); const act = document.getElementById('imp-actions');
  if (!posts.length) {
    res.innerHTML = `<div class="rounded-2xl bg-amber-50 border border-amber-200 p-4 text-sm text-amber-900"><b>No encontré tablas que reconozca.</b> ${plainOnly ? 'Parece que se pegó solo texto: copia directamente desde Google Docs (no desde una vista previa) para conservar las tablas.' : 'Revisa que la primera columna o fila de tus tablas diga: Pilar, Título, Tipo, Copy out… o #, Guión, Descripción gráfica, Foleys.'}</div>`;
    act.innerHTML = ''; return;
  }
  const one = IMP.target.postId;
  res.innerHTML = `<p class="text-xs font-black uppercase text-gray-500 mb-2">Encontré ${posts.length} publicación(es)${one && posts.length > 1 ? ' · elige cuál va en este post' : ''}</p>
    <ul class="space-y-2">${posts.map((p, i) => `<li class="rounded-2xl border p-4 flex gap-3 items-start ${IMP.pick.has(i) ? 'border-brand-300 bg-brand-50/40' : ''}">
      <input type="${one ? 'radio' : 'checkbox'}" name="imp-pick" ${one ? (i === 0 ? 'checked' : '') : 'checked'} onchange="impToggle(${i}, this.checked)" class="mt-1 accent-brand-600 w-4 h-4" aria-label="Importar ${esc(p.internalTitle)}">
      <div class="min-w-0 flex-1">
        <p class="font-black text-gray-900">${esc(p.internalTitle)}</p>
        <p class="text-[11px] font-bold text-gray-500 mt-0.5">${[p.format, p.pilar, p.funnel, p.date ? 'fecha ' + p.date : '', p.duration ? 'duración ' + p.duration : ''].filter(Boolean).map(esc).join(' · ') || 'Sin ficha'}</p>
        <div class="flex flex-wrap gap-1.5 mt-2">${[p.copyOut && 'Copy out', p.hashtags && 'Hashtags', p.references && 'Referencias', p.folder && 'Carpeta', p.finalLink && 'Gráfico final', p.scriptData.length && `Guion (${p.scriptData.length} escenas)`, p.carouselData.length && `Carrusel (${p.carouselData.length} slides)`, (p.img_copyin || p.img_title) && 'Copy in'].filter(Boolean).map(t => `<span class="text-[10px] font-black bg-white border px-2 py-0.5 rounded-full text-gray-700"><i class="ph ph-check text-green-600"></i> ${t}</span>`).join('')}</div>
        ${p.scriptData.length ? `<details class="mt-2"><summary class="text-xs font-bold text-brand-700 cursor-pointer">Ver guion</summary><table class="mt-2 w-full text-[11px] border-collapse">${p.scriptData.map((s, k) => `<tr class="border-t align-top"><td class="py-1 pr-2 font-black text-gray-400">${k + 1}</td><td class="py-1 pr-2">${esc(s.txt)}</td><td class="py-1 pr-2 text-gray-500">${esc(s.vis)}</td><td class="py-1 text-gray-500">${esc(s.fol)}</td></tr>`).join('')}</table></details>` : ''}
      </div></li>`).join('')}</ul>`;
  if (one) IMP.pick = new Set([0]);
  act.innerHTML = `<button class="px-5 py-2.5 rounded-xl border bg-white font-bold text-sm" onclick="document.getElementById('dialog-container').innerHTML=''">Cancelar</button>
    <button class="px-5 py-2.5 rounded-xl bg-brand-600 text-white font-black text-sm" onclick="impApply()"><i class="ph ph-download-simple"></i> ${one ? 'Llenar este post' : `Crear ${posts.length === 1 ? 'el post' : 'los posts'}${IMP.target.gridId ? ' en la parrilla' : ''}`}</button>`;
}
function impToggle(i, on) { if (IMP.target.postId) IMP.pick = new Set([i]); else on ? IMP.pick.add(i) : IMP.pick.delete(i); }

const IMP_FIELDS = ['pilar', 'internalTitle', 'format', 'funnel', 'copyOut', 'hashtags', 'folder', 'references', 'finalLink', 'date', 'dateTentative', 'time', 'networks', 'duration', 'notes', 'img_title', 'img_subtitle', 'img_copyin', 'img_features', 'img_promo', 'img_cta', 'img_details'];
function impApply() {
  const c = getActiveClient(); const chosen = [...IMP.pick].sort((a, b) => a - b).map(i => IMP.posts[i]).filter(Boolean);
  if (!chosen.length) return showToast('Elige al menos una publicación', 'red');
  if (IMP.target.postId && typeof EP !== 'undefined' && EP && EP.id === IMP.target.postId) {
    const src = chosen[0];
    for (const k of IMP_FIELDS) if (src[k] !== undefined && src[k] !== '') EP[k] = src[k];
    if (src.scriptData.length) EP.scriptData = src.scriptData;
    if (src.carouselData.length) EP.carouselData = src.carouselData;
    epDirty = true; document.getElementById('dialog-container').innerHTML = ''; renderPostEditor();
    return showToast('Listo: llené el post con lo del documento. Revisa y guarda.', 'green');
  }
  const gid = IMP.target.gridId || '';
  let order = Math.max(0, ...(c.parrilla || []).filter(p => gid && p.gridId === gid).map(p => p.gridOrder || 0));
  chosen.forEach((src, k) => {
    const p = blankPost(src.date || '');
    for (const k2 of IMP_FIELDS) if (src[k2] !== undefined && src[k2] !== '') p[k2] = src[k2];
    p.id = 'p' + Date.now() + k; p.scriptData = src.scriptData; p.carouselData = src.carouselData;
    if (!src.date) { p.date = ''; p.dateTentative = false; }
    if (gid) { p.gridId = gid; p.gridOrder = ++order; }
    p.networks = src.networks?.length ? src.networks : (p.networks || ['Instagram']); p.platform = p.networks[0];
    (c.parrilla ||= []).push(p);
  });
  saveState(); document.getElementById('dialog-container').innerHTML = '';
  if (state.currentView === 'parrilla') renderParrilla();
  showToast(`${chosen.length} post(s) creados desde el documento`, 'green');
}
