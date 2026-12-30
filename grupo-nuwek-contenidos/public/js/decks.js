/* decks.js — Presentaciones (reportes en slides) y pestaña de Anuncios con creativos. */

const DECK_TYPES = { social: ['Reporte social', 'chart-line-up', 'bg-brand-50 text-brand-700'], ads: ['Reporte de Ads', 'megaphone', 'bg-green-50 text-green-700'], parrilla: ['Parrilla', 'calendar-check', 'bg-amber-50 text-amber-800'] , libre: ['Presentación libre', 'presentation', 'bg-sky-50 text-sky-700'] };
const FREE_KINDS = ['section', 'text_image', 'image', 'two_columns', 'quote', 'custom_kpis', 'custom_chart'];
const ADD_KINDS = { social: ['blank', ...FREE_KINDS, 'post_spotlight', 'insights', 'kpis', 'top_posts', 'evolution', 'platforms', 'content_types', 'best_times', 'vs_previous', 'conclusion'], ads: ['blank', ...FREE_KINDS, 'insights', 'ads_kpis', 'top_ads', 'funnel', 'spend_trend', 'campaigns', 'ads_vs_previous', 'conclusion'], parrilla: ['blank', ...FREE_KINDS.filter(k => !['custom_kpis', 'custom_chart'].includes(k)), 'feed_preview', 'closing'], libre: ['blank', ...FREE_KINDS.filter(k => !['custom_kpis', 'custom_chart'].includes(k)), 'closing'] };
const RANGE_PRESETS = [['7', 'Últimos 7 días'], ['15', 'Últimos 15 días'], ['30', 'Últimos 30 días'], ['60', 'Últimos 60 días'], ['90', 'Últimos 90 días'], ['this_month', 'Este mes'], ['last_month', 'Mes pasado'], ['this_week', 'Esta semana'], ['next_week', 'Próxima semana']];
const D = { list: [], cur: null, sel: 0, saveT: null, panel: 'slide' };
const isoL = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

function presetRange(k) {
  const t = new Date(); t.setHours(12, 0, 0, 0);
  if (/^\d+$/.test(k)) { const s = new Date(t); s.setDate(t.getDate() - Number(k) + 1); return { since: isoL(s), until: isoL(t) }; }
  if (k === 'this_month') return { since: isoL(new Date(t.getFullYear(), t.getMonth(), 1)), until: isoL(t) };
  if (k === 'last_month') return { since: isoL(new Date(t.getFullYear(), t.getMonth() - 1, 1)), until: isoL(new Date(t.getFullYear(), t.getMonth(), 0)) };
  const mon = new Date(t); mon.setDate(t.getDate() - ((t.getDay() + 6) % 7));
  if (k === 'next_week') mon.setDate(mon.getDate() + 7);
  const sun = new Date(mon); sun.setDate(mon.getDate() + 6);
  return { since: isoL(mon), until: isoL(sun) };
}
const rangeTxt = (r) => SlideKit.rangeLabel(r);
const deckCtx = (r, i, interactive = false) => ({ theme: r.theme || 'nuwek', style: r.style || null, agency: Server.me?.appName, rangeLabel: SlideKit.rangeLabel(r), prevLabel: SlideKit.prevLabel(r), index: i + 1, total: r.slides.filter(s => !s.hidden).length, interactive });

// ---------------------------------------------------------------- galería
async function renderDeckGallery() {
  const el = document.getElementById('decks-root'); const c = getActiveClient(); if (!el || !c) return;
  if (!Server.online) { el.innerHTML = '<div class="bg-white border rounded-3xl p-8 text-center font-bold text-gray-500">Abre el panel desde el servidor para crear presentaciones.</div>'; return; }
  el.innerHTML = '<div class="grid gap-5 sm:grid-cols-2 xl:grid-cols-4">' + '<div class="aspect-[4/3] rounded-3xl bg-gray-100 animate-pulse"></div>'.repeat(4) + '</div>';
  try { D.list = await api(`/api/clients/${encodeURIComponent(c.id)}/reports`); } catch (e) { el.innerHTML = `<p class="text-red-600 font-bold">${esc(e.message)}</p>`; return; }
  if (anaTab !== 'presentaciones' || getActiveClient() !== c) return;
  el.innerHTML = `
    <div class="bg-white rounded-3xl border border-gray-200 p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
      <div><h3 class="text-lg font-black text-gray-900">Presentaciones de ${esc(c.name)}</h3><p class="text-sm text-gray-500">Reportes y parrillas en slides, listos para presentar o mandar por link. El cliente puede reaccionar y comentar cada slide.</p></div>
      <div class="flex flex-wrap gap-2">${Object.entries(DECK_TYPES).filter(([k]) => k !== 'libre').map(([k, [l, i]]) => `<button onclick="openNewDeck('${k}')" class="px-4 py-2.5 rounded-xl text-sm font-black ${k === 'social' ? 'bg-brand-600 text-white hover:bg-brand-700' : 'bg-white border border-gray-300 hover:bg-gray-50'}"><i class="ph ph-${i}"></i> ${k === 'parrilla' ? 'Parrilla semanal' : l}</button>`).join('')}<button onclick="importDeckFile()" class="px-4 py-2.5 rounded-xl text-sm font-black bg-white border border-gray-300 hover:bg-gray-50" title="Sube un PowerPoint (.pptx) o PDF y se convierte en presentación editable"><i class="ph ph-file-arrow-up"></i> Importar PowerPoint o PDF</button></div>
    </div>
    <div class="grid gap-5 sm:grid-cols-2 xl:grid-cols-4 mt-6">${D.list.map(r => `
      <article class="bg-white border border-gray-200 rounded-3xl overflow-hidden hover:shadow-lg hover:border-gray-300 transition-all flex flex-col">
        <button onclick="openDeck('${r.id}')" class="block text-left" aria-label="Abrir ${esc(r.name)}">${SlideKit.framed(SlideKit.render({ ...r, client: { name: c.name } }, { kind: 'cover', title: r.name }, { theme: r.theme, style: r.style, agency: Server.me?.appName, rangeLabel: rangeTxt(r) }))}</button>
        <div class="p-4 flex-1 flex flex-col gap-2"><div class="flex items-center gap-2"><span class="text-[10px] font-black uppercase px-2 py-0.5 rounded ${DECK_TYPES[r.type][2]}">${DECK_TYPES[r.type][0]}</span><span class="text-[11px] font-bold text-gray-400">${r.slideCount} slides</span>${r.feedbackCount ? `<span class="text-[11px] font-black text-brand-600"><i class="ph ph-chat-circle"></i> ${r.feedbackCount}</span>` : ''}</div>
          <h4 class="font-black text-gray-900 leading-tight">${esc(r.name)}</h4><p class="text-xs font-bold text-gray-500">${rangeTxt(r) ? esc(rangeTxt(r)) + ' · ' : ''}editado ${ago(r.updatedAt)}</p>
          <div class="flex gap-2 mt-auto pt-2"><button onclick="openDeck('${r.id}')" class="flex-1 text-xs font-black bg-brand-600 text-white rounded-lg py-2">Abrir</button><button onclick="galleryPdf('${r.id}')" aria-label="Descargar PDF" title="Descargar PDF" class="text-xs font-black border rounded-lg px-3 py-2 hover:bg-gray-50"><i class="ph ph-file-pdf"></i></button><button onclick="galleryPdf('${r.id}', 'pptx')" aria-label="Descargar PowerPoint editable" title="Descargar PowerPoint editable (.pptx)" class="text-xs font-black border rounded-lg px-3 py-2 hover:bg-gray-50"><i class="ph ph-microsoft-powerpoint-logo"></i></button><button onclick="shareDeck('${r.id}')" aria-label="Compartir" title="Compartir" class="text-xs font-black bg-brand-50 text-brand-700 rounded-lg px-3 py-2"><i class="ph ph-paper-plane-tilt"></i></button><button onclick="deleteDeck('${r.id}')" class="text-xs font-black text-gray-400 hover:text-red-600 rounded-lg px-2" aria-label="Eliminar"><i class="ph ph-trash"></i></button></div></div>
      </article>`).join('') || `<div class="sm:col-span-2 xl:col-span-4 bg-white border-2 border-dashed border-gray-200 rounded-3xl p-12 text-center"><i class="ph ph-presentation-chart text-5xl text-gray-300"></i><h4 class="font-black text-lg mt-3">Aún no hay presentaciones</h4><p class="text-sm text-gray-500 mt-1">Crea un reporte social, uno de Ads o la parrilla de la semana para presentarle al cliente.</p></div>`}</div>`;
  requestAnimationFrame(() => SlideKit.fit(el));
}

function openNewDeck(type) {
  const c = getActiveClient(); const A = getAnalytics(c);
  const nets = (A.networks || []).filter(n => ['facebook', 'instagram', 'tiktok', 'youtube', 'linkedin', 'x'].includes(n));
  const def = type === 'parrilla' ? 'next_week' : '30';
  const box = document.getElementById('dialog-container');
  box.innerHTML = `<div class="fixed inset-0 glass-overlay flex items-center justify-center z-[150] p-4" onclick="if(event.target===this) this.parentElement.innerHTML=''">
    <form class="bg-white rounded-3xl w-full max-w-lg overflow-hidden" role="dialog" aria-modal="true" aria-labelledby="nd-t" onsubmit="event.preventDefault(); createDeck(this, '${type}')">
      <div class="px-7 py-5 border-b bg-gray-50"><h3 id="nd-t" class="font-black text-lg"><i class="ph ph-${DECK_TYPES[type][1]}"></i> Nuevo: ${type === 'parrilla' ? 'Parrilla semanal' : DECK_TYPES[type][0]}</h3><p class="text-xs font-bold text-gray-500">${esc(c.name)}</p></div>
      <div class="p-7 space-y-5">
        <div><label for="nd-name" class="block text-[10px] font-black text-gray-500 uppercase mb-2">Nombre (opcional)</label><input id="nd-name" name="name" class="w-full text-sm font-bold border rounded-xl p-3" placeholder="Se genera con las fechas"></div>
        ${type === 'social' ? `<fieldset><legend class="block text-[10px] font-black text-gray-500 uppercase mb-2">Red social</legend><div class="flex flex-wrap gap-2"><label class="cursor-pointer"><input type="radio" name="net" value="" checked class="sr-only peer"><span class="block text-xs font-black px-3 py-2 rounded-full border peer-checked:bg-brand-600 peer-checked:text-white peer-checked:border-brand-600">Todas</span></label>${nets.map(n => `<label class="cursor-pointer"><input type="radio" name="net" value="${n}" class="sr-only peer"><span class="block text-xs font-black px-3 py-2 rounded-full border capitalize peer-checked:bg-brand-600 peer-checked:text-white peer-checked:border-brand-600">${n}</span></label>`).join('')}</div>${nets.length ? '' : '<p class="text-xs text-amber-700 font-bold mt-2">Este cliente aún no tiene redes conectadas: el reporte saldrá vacío.</p>'}</fieldset>` : ''}
        <fieldset><legend class="block text-[10px] font-black text-gray-500 uppercase mb-2">Periodo</legend>
          <div class="flex flex-wrap gap-2">${RANGE_PRESETS.filter(([k]) => type === 'parrilla' ? ['this_week', 'next_week', '15', 'this_month'].includes(k) : !['next_week'].includes(k)).map(([k, l]) => `<label class="cursor-pointer"><input type="radio" name="preset" value="${k}" ${k === def ? 'checked' : ''} class="sr-only peer" onchange="ndPreset(this.value)"><span class="block text-xs font-black px-3 py-2 rounded-full border peer-checked:bg-brand-600 peer-checked:text-white peer-checked:border-brand-600">${l}</span></label>`).join('')}</div>
          <div class="grid grid-cols-2 gap-3 mt-3"><label class="text-[11px] font-bold text-gray-500">Desde<input type="date" name="since" required value="${presetRange(def).since}" class="mt-1 w-full border rounded-xl p-2.5 text-sm"></label><label class="text-[11px] font-bold text-gray-500">Hasta<input type="date" name="until" required value="${presetRange(def).until}" class="mt-1 w-full border rounded-xl p-2.5 text-sm"></label></div></fieldset>
        <p id="nd-msg" class="text-xs font-bold text-gray-500" role="status"></p>
      </div>
      <div class="px-7 py-4 border-t bg-gray-50 flex justify-end gap-3"><button type="button" class="px-5 py-2.5 rounded-xl border bg-white font-bold text-sm" onclick="document.getElementById('dialog-container').innerHTML=''">Cancelar</button><button class="px-5 py-2.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white font-black text-sm">Crear presentación</button></div>
    </form></div>`;
}
function ndPreset(k) { const r = presetRange(k); const f = document.querySelector('#dialog-container form'); f.since.value = r.since; f.until.value = r.until; }
async function createDeck(form, type) {
  const c = getActiveClient(); const btn = form.querySelector('button:last-child');
  if (form.since.value > form.until.value) return showToast('La fecha inicial es posterior a la final', 'red');
  if (type === 'parrilla') {
    const n = (c.parrilla || []).filter(p => p.date >= form.since.value && p.date <= form.until.value).length;
    if (!n) { document.getElementById('nd-msg').innerHTML = '<span class="text-amber-700">No hay posts en la parrilla entre esas fechas. Elige otro periodo o crea los posts primero.</span>'; return; }
  }
  btn.setAttribute('aria-busy', 'true'); btn.textContent = 'Generando…';
  document.getElementById('nd-msg').textContent = type === 'parrilla' ? '' : 'Descargando datos de las redes para ese periodo. Puede tardar unos segundos…';
  try {
    await pushState();
    const net = form.net?.value;
    const r = await api(`/api/clients/${encodeURIComponent(c.id)}/reports`, { method: 'POST', body: { type, name: form.name.value.trim(), since: form.since.value, until: form.until.value, networks: net ? [net] : null, style: state.deckStyle || null } });
    document.getElementById('dialog-container').innerHTML = '';
    showToast('Presentación creada', 'green');
    openDeckObj(r);
  } catch (e) { showToast(e.message, 'red'); btn.removeAttribute('aria-busy'); btn.textContent = 'Crear presentación'; }
}
async function openDeck(id) { try { openDeckObj(await api('/api/reports/' + encodeURIComponent(id))); } catch (e) { showToast(e.message, 'red'); } }
function deleteDeck(id) { openConfirm('Eliminar presentación', 'Se borrará la presentación y dejarán de funcionar sus links.', async () => { await api('/api/reports/' + encodeURIComponent(id), { method: 'DELETE' }); showToast('Presentación eliminada', 'brand'); renderDeckGallery(); }); }
async function shareDeck(id) {
  id ||= D.cur?.id; if (!id) return;
  const c = getActiveClient();
  try {
    const list = await api(`/api/clients/${encodeURIComponent(c.id)}/shares?type=deck`);
    const share = list.find(s => s.scope?.reportId === id) || await createShare('deck', { reportId: id }, (D.list.find(x => x.id === id) || D.cur || {}).name || 'Presentación', 90);
    showShareModal({ title: 'Compartir presentación', share, message: `Hola, te compartimos la presentación de ${c.name}:`, note: 'El cliente puede ver cada slide, reaccionar, comentar y (en la parrilla) aprobar cada post. Los cambios que hagas aquí se reflejan en el mismo link.' });
  } catch (e) { showToast(e.message, 'red'); }
}

// ---------------------------------------------------------------- editor
function openDeckObj(r) { D.cur = r; D.sel = 0; renderDeckEditor(); }
function deckClient() { return { ...D.cur, client: { name: getActiveClient()?.name || '' }, posts: deckPosts() }; }
function deckPosts() {
  if (D.cur.type !== 'parrilla') return null;
  const c = getActiveClient();
  return Object.fromEntries((c.parrilla || []).map(p => [p.id, { id: p.id, title: p.internalTitle, date: p.date, time: p.time, networks: postNets(p), format: p.format, copy: p.copyOut || '', hashtags: p.hashtags || '', assets: p.assets || [], status: p.status, review: p.review || null }]));
}
function deckView() { const r = deckClient(); r.custom = D.cur.data?.custom || {}; if (r.data) { const cur = r.data.current || {}; r.data = { ...cur, previous: r.data.previous, previousRange: r.data.previousRange, custom: r.custom, localSlots: localSlotsOf(cur.posts || []) }; } return r; }
function localSlotsOf(posts) { return Object.fromEntries(posts.map(p => { const d = new Date(p.date); return [p.id, { dow: d.getDay(), hour: d.getHours() }]; })); }

function renderDeckEditor() {
  const r = D.cur; const view = deckView(); const visible = r.slides.filter(s => !s.hidden);
  if (D.sel >= r.slides.length) D.sel = r.slides.length - 1;
  const s = r.slides[D.sel]; const vi = visible.indexOf(s);
  const fb = r.feedback?.[s.id];
  SlideKit.loadFonts(r.style);
  const props = D.panel === 'design' ? designProps() : slideProps(s);
  const tabs = `<div class="flex bg-gray-100 rounded-xl p-1 mb-4" role="tablist">${[['slide', 'sliders-horizontal', 'Esta slide'], ['design', 'palette', 'Diseño']].map(([k, i, l]) => `<button role="tab" aria-selected="${D.panel === k}" onclick="D.panel='${k}'; renderDeckEditor()" class="flex-1 text-xs font-black px-3 py-2 rounded-lg ${D.panel === k ? 'bg-white shadow-sm text-gray-900' : 'text-gray-500'}"><i class="ph ph-${i}"></i> ${l}</button>`).join('')}</div>`;
  const box = document.getElementById('modal-container');
  box.innerHTML = `<div class="fixed inset-0 z-50 bg-gray-100 flex flex-col" role="dialog" aria-modal="true" aria-label="Editor de presentación">
    <header class="bg-white border-b px-4 py-3 flex flex-wrap items-center gap-3">
      <button onclick="closeDeckEditor()" class="p-2 rounded-lg hover:bg-gray-100" aria-label="Volver"><i class="ph ph-arrow-left text-lg"></i></button>
      <span class="text-[10px] font-black uppercase px-2 py-1 rounded ${DECK_TYPES[r.type][2]}">${DECK_TYPES[r.type][0]}</span>
      <label class="sr-only" for="dk-name">Nombre</label><input id="dk-name" value="${esc(r.name)}" oninput="D.cur.name=this.value; deckSave()" class="font-black text-lg outline-none bg-transparent min-w-0 flex-1">
      <span class="text-xs font-bold text-gray-500">${esc(rangeTxt(r))}</span>
      ${r.type === 'ads' ? `<label class="text-xs font-bold text-gray-600">Resultado: <select onchange="D.cur.resultMetric=this.value; deckSave(); renderDeckEditor()" class="border rounded-lg px-2 py-2"><option value="auto">Según objetivo</option>${Object.entries(SlideKit.resultLabels).map(([k, l]) => `<option value="${k}" ${r.resultMetric === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>` : ''}
      ${r.type === 'libre' ? '' : `<button onclick="refreshDeck(this)" class="text-xs font-black border rounded-lg px-3 py-2 hover:bg-gray-50"><i class="ph ph-arrows-clockwise"></i> ${r.type === 'parrilla' ? 'Agregar posts nuevos' : 'Actualizar datos'}</button>`}
      <button onclick="presentDeck()" class="text-xs font-black border rounded-lg px-3 py-2 hover:bg-gray-50"><i class="ph ph-presentation"></i> Presentar</button>
      <button onclick="deckPdf()" class="text-xs font-black border rounded-lg px-3 py-2 hover:bg-gray-50"><i class="ph ph-file-pdf"></i> PDF</button>
      <button onclick="deckPdf('pptx')" class="text-xs font-black border rounded-lg px-3 py-2 hover:bg-gray-50" title="PowerPoint con textos editables (también abre en Google Slides y Keynote)"><i class="ph ph-microsoft-powerpoint-logo"></i> PowerPoint</button>
      <button onclick="shareDeck('${r.id}')" class="text-xs font-black bg-brand-600 text-white rounded-lg px-4 py-2"><i class="ph ph-paper-plane-tilt"></i> Compartir</button>
      <span id="dk-save" class="text-[11px] font-bold text-gray-400" role="status"></span>
    </header>
    <div class="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-[240px_1fr] lg:grid-cols-[240px_1fr_340px]">
      <aside class="bg-white border-r overflow-y-auto p-3 space-y-1.5 hidden md:block" aria-label="Slides">
        ${r.slides.map((x, i) => `<div draggable="true" ondragstart="D.drag=${i}; this.classList.add('opacity-40')" ondragend="this.classList.remove('opacity-40')" ondragover="event.preventDefault(); this.classList.add('ring-2','ring-brand-400')" ondragleave="this.classList.remove('ring-2','ring-brand-400')" ondrop="event.preventDefault(); dropSlide(${i})" class="group flex items-center gap-1 rounded-xl cursor-grab ${i === D.sel ? 'bg-brand-50 ring-1 ring-brand-200' : 'hover:bg-gray-50'} ${x.hidden ? 'opacity-50' : ''}">
          <i class="ph ph-dots-six-vertical text-gray-300 pl-1" aria-hidden="true"></i>
          <button onclick="D.sel=${i}; D.panel='slide'; renderDeckEditor()" class="flex-1 text-left px-1 py-2 min-w-0" aria-current="${i === D.sel}"><span class="block text-[10px] font-black text-gray-400 uppercase">${x.hidden ? 'Oculta' : `${r.slides.filter(y => !y.hidden).indexOf(x) + 1}`} · ${esc(SlideKit.kinds[x.kind] || x.kind)}</span><span class="block text-xs font-black text-gray-900 truncate">${esc(x.title)}</span>${r.feedback?.[x.id] ? `<span class="text-[10px] font-bold text-brand-600"><i class="ph ph-chat-circle"></i> feedback</span>` : ''}</button>
          <div class="flex flex-col"><button onclick="moveSlide(${i},-1)" ${i ? '' : 'disabled'} class="text-gray-400 hover:text-gray-900 px-1" aria-label="Subir"><i class="ph ph-caret-up"></i></button><button onclick="moveSlide(${i},1)" ${i < r.slides.length - 1 ? '' : 'disabled'} class="text-gray-400 hover:text-gray-900 px-1" aria-label="Bajar"><i class="ph ph-caret-down"></i></button></div>
          <div class="flex flex-col"><button onclick="D.cur.slides[${i}].hidden=!D.cur.slides[${i}].hidden; deckSave(); renderDeckEditor()" class="text-gray-400 hover:text-gray-900 px-1.5" aria-label="${x.hidden ? 'Mostrar' : 'Ocultar'}" title="${x.hidden ? 'Mostrar' : 'Ocultar'}"><i class="ph ph-eye${x.hidden ? '-slash' : ''}"></i></button><button onclick="duplicateSlide(${i})" class="text-gray-400 hover:text-gray-900 px-1.5" aria-label="Duplicar" title="Duplicar"><i class="ph ph-copy"></i></button></div>
        </div>`).join('')}
        <label class="block pt-3"><span class="sr-only">Agregar slide</span><select onchange="if(this.value){ addSlide(this.value); this.value='' }" class="w-full text-xs font-black border-2 border-dashed rounded-xl px-2 py-2.5 text-gray-600"><option value="">+ Agregar slide…</option><optgroup label="Libres (diseño propio)">${ADD_KINDS[r.type].filter(k => FREE_KINDS.includes(k) || ['blank', 'post_spotlight'].includes(k)).map(k => `<option value="${k}">${SlideKit.kinds[k]}</option>`).join('')}</optgroup><optgroup label="Con datos">${ADD_KINDS[r.type].filter(k => !FREE_KINDS.includes(k) && !['blank', 'post_spotlight'].includes(k)).map(k => `<option value="${k}">${SlideKit.kinds[k]}</option>`).join('')}</optgroup></select></label>
        <button onclick="importIntoDeck()" class="w-full mt-2 text-xs font-black border rounded-xl px-2 py-2.5 text-gray-600 hover:bg-gray-50" title="Agrega las diapositivas de un PowerPoint o PDF después de la slide actual"><i class="ph ph-file-arrow-up"></i> Importar slides (.pptx / PDF)</button>
      </aside>
      <main class="overflow-y-auto p-4 md:p-8">
        <div class="max-w-5xl mx-auto">
        <div class="md:hidden flex gap-2 overflow-x-auto pb-3">${r.slides.map((x, i) => `<button onclick="D.sel=${i}; renderDeckEditor()" class="shrink-0 text-xs font-black px-3 py-2 rounded-lg border ${i === D.sel ? 'bg-brand-600 text-white' : 'bg-white'}">${i + 1}</button>`).join('')}</div>
        ${s.hidden ? '<p class="text-xs font-black text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 mb-3">Esta slide está oculta: el cliente no la verá.</p>' : ''}<div id="dk-stage">${SlideKit.framed(SlideKit.render(view, s, { ...deckCtx(r, Math.max(0, vi), true), editLayers: true }))}</div>${(s.layers || []).length ? '<p class="text-[11px] font-bold text-gray-500 mt-2"><i class="ph ph-hand-grabbing"></i> Arrastra las imágenes extra para moverlas; el punto morado de la esquina cambia su tamaño.</p>' : ''}
        ${(r.data?.current?.warnings || []).length && D.sel === 0 ? `<details class="mt-4 text-xs text-gray-500"><summary class="font-bold cursor-pointer">${r.data.current.warnings.length} aviso(s) al descargar datos</summary><ul class="list-disc pl-5 mt-2">${r.data.current.warnings.slice(0, 8).map(w => `<li>${esc(w)}</li>`).join('')}</ul></details>` : ''}
        ${fb ? `<section class="mt-5 bg-white rounded-2xl border p-4"><h4 class="text-xs font-black uppercase text-gray-500 mb-2">Feedback del cliente en esta slide</h4><div class="flex gap-2 mb-2">${Object.entries(fb.reactions || {}).map(([em, c]) => `<span class="bg-gray-100 rounded-full px-3 py-1 text-sm">${em} <b class="text-xs">${c}</b></span>`).join('')}</div>${(fb.comments || []).map(cm => `<div class="bg-brand-50 rounded-xl p-3 text-sm mb-2"><b>${esc(cm.name)}</b> <span class="text-[11px] text-gray-400">${ago(cm.at)}</span><p>${esc(cm.text)}</p></div>`).join('')}</section>` : ''}
        <div class="lg:hidden mt-5 bg-white rounded-2xl border p-4 space-y-4">${tabs}${props}</div>
        </div>
      </main>
      <aside class="hidden lg:block bg-white border-l overflow-y-auto p-5 space-y-4" aria-label="Propiedades">${tabs}${props}</aside>
    </div></div>`;
  requestAnimationFrame(() => { SlideKit.fit(box); wireLayers(); });
}
// ---- Imágenes extra en la slide: subir, mover, cambiar tamaño, ordenar
async function addSlideLayers(input) {
  const files = [...(input.files || [])].filter(f => /^image\//.test(f.type)); input.value = '';
  if (!files.length) return showToast('Elige una o varias imágenes (JPG, PNG, WebP, SVG)', 'red');
  const s = D.cur.slides[D.sel]; s.layers ||= [];
  const ups = await uploadMany(files, D.cur.clientId, 'Imágenes de la slide');
  ups.forEach((u, k) => s.layers.push({ id: 'ly' + Date.now().toString(36) + k, url: u.web || u.url, x: 8 + (s.layers.length % 5) * 6, y: 14 + (s.layers.length % 5) * 6, w: 24 }));
  deckSave(); renderDeckEditor();
}
function layerEdit(id, fn) { const s = D.cur.slides[D.sel]; const l = (s.layers || []).find(x => x.id === id); if (!l) return; fn(l, s); deckSave(); renderDeckEditor(); }
function layerOrder(id, d) { layerEdit(id, (l, s) => { const i = s.layers.indexOf(l); const j = Math.max(0, Math.min(s.layers.length - 1, i + d)); s.layers.splice(i, 1); s.layers.splice(j, 0, l); }); }
function layerRemove(id) { layerEdit(id, (l, s) => { s.layers = s.layers.filter(x => x !== l); }); }
function layersProps(s) {
  const L = s.layers || [];
  return `<details class="border rounded-xl p-3" ${L.length ? 'open' : ''}><summary class="text-[11px] font-black uppercase text-gray-500 cursor-pointer">Imágenes extra (${L.length})</summary><div class="space-y-2 mt-3">
    <label class="flex items-center justify-center gap-2 text-xs font-black border-2 border-dashed rounded-xl px-3 py-3 cursor-pointer hover:bg-gray-50"><i class="ph ph-image-square"></i> Agregar imágenes<input type="file" accept="image/*" multiple class="sr-only" onchange="addSlideLayers(this)"></label>
    <p class="text-[11px] text-gray-400">Logos, stickers, fotos de apoyo o capturas. Se ven en la presentación, el PDF y el PowerPoint.</p>
    ${L.map((l, k) => `<div class="flex items-center gap-2 border rounded-xl p-2"><img src="${esc(l.url)}" alt="" class="w-12 h-12 object-contain bg-gray-50 rounded-lg">
      <div class="flex-1 min-w-0"><label class="block text-[10px] font-bold text-gray-500">Tamaño<input type="range" min="4" max="100" value="${Math.round(l.w || 30)}" oninput="const el=document.querySelector('#dk-stage [data-layer=&quot;${l.id}&quot;]'); if(el) el.style.width=this.value+'%'" onchange="layerEdit('${l.id}', x => x.w = Number(this.value))" class="w-full accent-brand-600"></label>
        <label class="block text-[10px] font-bold text-gray-500">Esquinas redondas<input type="range" min="0" max="60" value="${l.radius || 0}" onchange="layerEdit('${l.id}', x => x.radius = Number(this.value))" class="w-full accent-brand-600"></label></div>
      <div class="flex flex-col"><button onclick="layerOrder('${l.id}', 1)" ${k < L.length - 1 ? '' : 'disabled'} class="text-gray-400 hover:text-gray-900 px-1 disabled:opacity-30" title="Traer al frente" aria-label="Traer al frente"><i class="ph ph-stack-plus"></i></button><button onclick="layerOrder('${l.id}', -1)" ${k ? '' : 'disabled'} class="text-gray-400 hover:text-gray-900 px-1 disabled:opacity-30" title="Enviar atrás" aria-label="Enviar atrás"><i class="ph ph-stack-minus"></i></button></div>
      <button onclick="layerRemove('${l.id}')" class="text-red-500 hover:text-red-700 px-1" aria-label="Quitar imagen"><i class="ph ph-trash"></i></button></div>`).join('')}
  </div></details>`;
}
function wireLayers() {
  const stage = document.getElementById('dk-stage'); if (!stage) return;
  const sl = stage.querySelector('.sl'); if (!sl) return;
  stage.querySelectorAll('.sl-layer-edit').forEach(el => {
    el.onpointerdown = (ev) => {
      ev.preventDefault(); el.setPointerCapture(ev.pointerId); el.classList.add('on');
      const scale = sl.getBoundingClientRect().width / 1280; const resize = ev.target.classList.contains('sl-layer-h');
      const s = D.cur.slides[D.sel]; const l = s.layers.find(x => x.id === el.dataset.layer); if (!l) return;
      const sx = ev.clientX, sy = ev.clientY, ox = +l.x || 0, oy = +l.y || 0, ow = +l.w || 30;
      const move = (e2) => {
        const dx = (e2.clientX - sx) / scale / 12.8, dy = (e2.clientY - sy) / scale / 7.2;
        if (resize) { l.w = Math.max(3, Math.min(150, ow + dx)); el.style.width = l.w + '%'; }
        else { l.x = Math.round(Math.max(-40, Math.min(100, ox + dx)) * 10) / 10; l.y = Math.round(Math.max(-40, Math.min(100, oy + dy)) * 10) / 10; el.style.left = l.x + '%'; el.style.top = l.y + '%'; }
      };
      const up = () => { el.removeEventListener('pointermove', move); el.classList.remove('on'); l.w = Math.round(l.w * 10) / 10; deckSave(true); };
      el.addEventListener('pointermove', move); el.addEventListener('pointerup', up, { once: true }); el.addEventListener('pointercancel', up, { once: true });
    };
  });
}
const COLOR_FIELDS = [['accent', 'Color principal'], ['accent2', 'Color secundario'], ['bg', 'Fondo'], ['ink', 'Texto'], ['card', 'Tarjetas']];
const THEME_BASE = { nuwek: { accent: '#223c36', accent2: '#f3da5d', bg: '#ffffff', ink: '#000000', card: '#ffffff' }, nuwek_verde: { accent: '#f3da5d', accent2: '#f3da5d', bg: '#223c36', ink: '#ffffff', card: '#2a4740' }, nuwek_amarillo: { accent: '#223c36', accent2: '#223c36', bg: '#f3da5d', ink: '#000000', card: '#fbf3c9' }, nuwek_negro: { accent: '#f3da5d', accent2: '#f3da5d', bg: '#000000', ink: '#ffffff', card: '#141716' } };
function designProps() {
  const r = D.cur; const st = r.style || {}; const base = THEME_BASE[r.theme] || THEME_BASE.nuwek;
  const upl = (k, l) => `<div><span class="block text-[11px] font-black uppercase text-gray-500 mb-1">${l}</span><div class="flex items-center gap-2">${st[k] ? `<img src="${esc(st[k])}" alt="" class="h-10 max-w-[120px] object-contain bg-gray-50 border rounded-lg p-1">` : ''}<label class="text-xs font-black border rounded-lg px-3 py-2 cursor-pointer hover:bg-gray-50"><i class="ph ph-upload-simple"></i> ${st[k] ? 'Cambiar' : 'Subir'}<input type="file" accept="image/*" class="sr-only" onchange="deckUpload(this, 'style', '${k}')"></label>${st[k] ? `<button onclick="setDeckStyle('${k}', null)" class="text-xs font-bold text-gray-400 hover:text-red-600">Quitar</button>` : ''}</div></div>`;
  const fontSel = (k, l) => `<label class="block text-[11px] font-black uppercase text-gray-500">${l}<select onchange="setDeckStyle('${k}', this.value || null)" class="mt-1 w-full normal-case text-sm font-bold border rounded-xl p-2.5"><option value="">Predeterminada</option>${Object.entries(SlideKit.fonts).map(([v, t]) => `<option value="${v}" ${st[k] === v ? 'selected' : ''}>${t}</option>`).join('')}</select></label>`;
  return `<h3 class="font-black text-gray-900">Diseño de toda la presentación</h3>
    <label class="block text-[11px] font-black uppercase text-gray-500">Tema base<select onchange="D.cur.theme=this.value; deckSave(); renderDeckEditor()" class="mt-1 w-full normal-case text-sm font-bold border rounded-xl p-2.5">${[['nuwek', 'Nuwek blanco'], ['nuwek_verde', 'Nuwek verde'], ['nuwek_amarillo', 'Nuwek amarillo'], ['nuwek_negro', 'Nuwek negro']].map(([v, l]) => `<option value="${v}" ${r.theme === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
    <div class="grid grid-cols-2 gap-3">${COLOR_FIELDS.map(([k, l]) => `<label class="text-[11px] font-black uppercase text-gray-500">${l}<span class="mt-1 flex items-center gap-2 border rounded-xl p-1.5"><input type="color" value="${esc(st[k] || base[k])}" oninput="setDeckStyle('${k}', this.value, true)" class="w-8 h-8 rounded border-0 bg-transparent cursor-pointer"><span class="text-xs font-mono normal-case text-gray-600">${esc(st[k] || base[k])}</span>${st[k] ? `<button onclick="setDeckStyle('${k}', null)" class="ml-auto text-gray-400 hover:text-gray-900" aria-label="Restablecer ${l}"><i class="ph ph-arrow-counter-clockwise"></i></button>` : ''}</span></label>`).join('')}</div>
    ${fontSel('font', 'Tipografía del texto')}${fontSel('headFont', 'Tipografía de los títulos')}
    ${upl('logo', 'Logo de la agencia')}${upl('clientLogo', 'Logo del cliente')}
    <label class="block text-[11px] font-black uppercase text-gray-500">Posición de logos<select onchange="setDeckStyle('logoPos', this.value)" class="mt-1 w-full normal-case text-sm font-bold border rounded-xl p-2.5"><option value="right">Arriba a la derecha</option><option value="left" ${st.logoPos === 'left' ? 'selected' : ''}>Arriba a la izquierda</option></select></label>
    ${upl('coverImage', 'Foto de portada')}
    <label class="block text-[11px] font-black uppercase text-gray-500">Pie de página<input value="${esc(st.footer || '')}" oninput="setDeckStyle('footer', this.value, true)" placeholder="Ej. Confidencial · Tu Agencia" class="mt-1 w-full normal-case text-sm font-bold border rounded-xl p-2.5"></label>
    <label class="flex items-center gap-2 text-sm font-bold"><input type="checkbox" class="accent-brand-600" ${st.hideNumbers ? 'checked' : ''} onchange="setDeckStyle('hideNumbers', this.checked)"> Ocultar número de slide</label>
    <div class="border-t pt-4 space-y-2">
      <button onclick="state.deckStyle = { theme: D.cur.theme, ...(D.cur.style || {}) }; saveState(); showToast('Estilo guardado: las presentaciones nuevas lo usarán', 'green')" class="w-full text-xs font-black bg-brand-600 text-white rounded-xl py-2.5"><i class="ph ph-star"></i> Usar como estilo predeterminado</button>
      ${state.deckStyle ? `<button onclick="const {theme, ...st} = state.deckStyle; D.cur.theme = theme || D.cur.theme; D.cur.style = st; deckSave(); renderDeckEditor()" class="w-full text-xs font-black border rounded-xl py-2.5">Aplicar mi estilo predeterminado</button>` : ''}
      <button onclick="D.cur.style = null; deckSave(); renderDeckEditor()" class="w-full text-xs font-bold text-gray-500 hover:text-red-600">Quitar personalización</button>
    </div>`;
}
function setDeckStyle(k, v, quiet) {
  const st = { ...(D.cur.style || {}) }; if (v === null || v === '' || v === undefined) delete st[k]; else st[k] = v;
  D.cur.style = Object.keys(st).length ? st : null;
  if (quiet) { deckSave(true); const fr = document.querySelectorAll('[aria-label="Editor de presentación"] main .sl-frame'); fr.forEach(f => { const s = D.cur.slides[D.sel]; const vis = D.cur.slides.filter(x => !x.hidden); f.outerHTML = SlideKit.framed(SlideKit.render(deckView(), s, deckCtx(D.cur, Math.max(0, vis.indexOf(s)), true))); }); SlideKit.fit(document); return; }
  deckSave(); renderDeckEditor();
}
async function deckUpload(input, target, key) {
  const f = input.files?.[0]; if (!f) return;
  if (!/^image\//.test(f.type)) return showToast('Sube una imagen (JPG, PNG, WebP o SVG)', 'red');
  try {
    showToast('Subiendo imagen…', 'brand');
    const up = await uploadFile(f, { clientId: D.cur.clientId });
    const url = up.web || up.url; // versión ligera: la presentación carga rápido
    if (target === 'style') setDeckStyle(key, url);
    else { D.cur.slides[D.sel][key] = url; deckSave(); renderDeckEditor(); }
  } catch (e) { showToast(e.message, 'red'); }
}
function slideProps(s) {
  const i = D.sel; const input = (k, l, ph = '') => `<label class="block text-[11px] font-black uppercase text-gray-500">${l}<input value="${esc(s[k] || '')}" oninput="D.cur.slides[${i}]['${k}']=this.value; deckSave(true)" placeholder="${esc(ph)}" class="mt-1 w-full normal-case text-sm font-bold border rounded-xl p-2.5"></label>`;
  const area = (k, l, rows, ph = '') => `<label class="block text-[11px] font-black uppercase text-gray-500">${l}<textarea rows="${rows}" oninput="D.cur.slides[${i}]['${k}']=this.value; deckSave(true)" placeholder="${esc(ph)}" class="mt-1 w-full normal-case text-sm border rounded-xl p-2.5">${esc(s[k] || '')}</textarea></label>`;
  const sel = (k, l, opts) => `<label class="block text-[11px] font-black uppercase text-gray-500">${l}<select onchange="D.cur.slides[${i}]['${k}']=this.value; deckSave(); renderDeckEditor()" class="mt-1 w-full normal-case text-sm font-bold border rounded-xl p-2.5">${opts.map(([v, t]) => `<option value="${esc(v)}" ${String(s[k] ?? '') === String(v) ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label>`;
  const img = (k, l) => `<div><span class="block text-[11px] font-black uppercase text-gray-500 mb-1">${l}</span><div class="flex items-center gap-2">${s[k] ? `<img src="${esc(s[k])}" alt="" class="h-12 w-16 object-cover rounded-lg border">` : ''}<label class="text-xs font-black border rounded-lg px-3 py-2 cursor-pointer hover:bg-gray-50"><i class="ph ph-upload-simple"></i> ${s[k] ? 'Cambiar' : 'Subir'}<input type="file" accept="image/*" class="sr-only" onchange="deckUpload(this, 'slide', '${k}')"></label>${s[k] ? `<button onclick="delete D.cur.slides[${i}]['${k}']; deckSave(); renderDeckEditor()" class="text-xs font-bold text-gray-400 hover:text-red-600">Quitar</button>` : ''}</div></div>`;
  const hint = '<p class="text-[11px] text-gray-400">Tip: escribe **así** para poner texto en negritas.</p>';
  let extra = '';
  if (s.kind === 'top_posts') extra = sel('postType', 'Tipo de publicación', [['', 'Todas'], ['video', 'Videos / Reels'], ['carousel', 'Carruseles'], ['image', 'Imágenes'], ['story', 'Historias']]) + sel('sort', 'Ordenar por', [['eng', 'Interacciones'], ['reach', 'Alcance'], ['views', 'Visualizaciones'], ['shares', 'Compartidos'], ['saves', 'Guardados'], ['comments', 'Comentarios'], ['likes', 'Me gusta'], ['clicks', 'Clics'], ['engRate', 'Tasa de interacción']]) + sel('limit', 'Cantidad', [[3, 3], [4, 4], [5, 5]]);
  if (s.kind === 'evolution') extra = sel('metric', 'Métrica', [['reach', 'Alcance'], ['views', 'Visualizaciones'], ['eng', 'Interacciones'], ['newFollowers', 'Seguidores nuevos']]);
  if (s.kind === 'top_ads') extra = sel('sort', 'Ordenar por', [['result', 'Resultados'], ['cpr', 'Menor costo por resultado'], ['spend', 'Inversión'], ['hook', 'Hook rate'], ['ctr', 'CTR']]) + sel('limit', 'Cantidad', [[4, 4], [6, 6]]);
  if (s.kind === 'insights') extra = `<label class="block text-[11px] font-black uppercase text-gray-500">Insights (uno por línea)<textarea rows="9" oninput="D.cur.slides[${i}].bullets=this.value.split('\\n').filter(x=>x.trim()); D.cur.slides[${i}].edited=true; deckSave(true)" class="mt-1 w-full normal-case text-sm border rounded-xl p-2.5">${esc((s.bullets || []).join('\n'))}</textarea></label><p class="text-[11px] text-gray-400">Se generaron solos a partir de los datos. Edítalos con tu análisis.</p>`;
  if (['conclusion', 'blank', 'closing'].includes(s.kind)) extra = area('text', 'Texto', 10, 'Conclusión, aprendizajes y próximos pasos…') + hint;
  if (s.kind === 'section') extra = input('kicker', 'Texto pequeño superior', 'Ej. Parte 2') + area('text', 'Subtítulo', 3);
  if (s.kind === 'text_image') extra = input('kicker', 'Texto pequeño superior') + area('text', 'Texto', 8) + hint + img('image', 'Imagen') + sel('layout', 'Imagen a la', [['right', 'Derecha'], ['left', 'Izquierda']]) + sel('fit', 'Ajuste', [['cover', 'Llenar el espacio'], ['contain', 'Mostrar completa']]);
  if (s.kind === 'image') extra = img('image', 'Imagen') + sel('fit', 'Ajuste', [['cover', 'Llenar la slide'], ['contain', 'Mostrar completa']]) + area('text', 'Texto sobre la imagen', 2) + `<label class="flex items-center gap-2 text-sm font-bold"><input type="checkbox" class="accent-brand-600" ${s.showTitle !== false ? 'checked' : ''} onchange="D.cur.slides[${i}].showTitle=this.checked; deckSave(); renderDeckEditor()"> Mostrar título sobre la imagen</label>`;
  if (s.kind === 'two_columns') extra = input('h1', 'Título columna 1') + area('text', 'Texto columna 1', 5) + input('h2', 'Título columna 2') + area('text2', 'Texto columna 2', 5) + hint;
  if (s.kind === 'quote') extra = area('text', 'Frase o testimonio', 4) + input('author', 'Autor');
  if (s.kind === 'custom_kpis') extra = customKpiProps(s, i) + `<label class="flex items-center gap-2 text-sm font-bold"><input type="checkbox" class="accent-brand-600" ${s.hideDelta ? 'checked' : ''} onchange="D.cur.slides[${i}].hideDelta=this.checked; deckSave(); renderDeckEditor()"> Ocultar comparación vs periodo anterior</label>`;
  if (s.kind === 'custom_chart') extra = sel('chartType', 'Tipo de gráfica', [['bars', 'Barras: este periodo vs anterior'], ['change', 'Cambio %: qué subió y qué bajó'], ['donut', 'Dona: cómo se reparte el total'], ['ranking', 'Ranking: comparar métricas entre sí']]) + `<label class="flex items-center gap-2 text-xs font-bold text-gray-600"><input type="checkbox" ${s.hideInsight ? '' : 'checked'} onchange="D.cur.slides[${i}].hideInsight=!this.checked; deckSave(); renderDeckEditor()" class="accent-brand-600"> Mostrar interpretación automática</label>` + customKpiProps(s, i);
  if (s.kind === 'post_spotlight') { const posts = (D.cur.data?.current?.posts || []).slice().sort((a, b) => (b.metrics.eng || 0) - (a.metrics.eng || 0)); extra = sel('postId', 'Publicación', [['', 'La de más interacciones'], ...posts.slice(0, 60).map(p => [p.id, `${new Date(p.date).toLocaleDateString('es-MX', { day: 'numeric', month: 'short' })} · ${(p.caption || 'Sin texto').slice(0, 50)} (${fmt(p.metrics.eng || 0)})`])]); }
  const bgOpts = !['image', 'text_image', 'post', 'post_spotlight'].includes(s.kind);
  return `<h3 class="font-black text-gray-900">${esc(SlideKit.kinds[s.kind] || s.kind)}</h3>${input('title', 'Título')}${extra}${s.kind !== 'cover' ? area('note', 'Nota de la agencia (aparece en la slide)', 3, 'Opcional') : area('note', 'Subtítulo de portada', 2)}
    ${bgOpts ? `<details class="border rounded-xl p-3" ${s.bg || s.bgImage ? 'open' : ''}><summary class="text-[11px] font-black uppercase text-gray-500 cursor-pointer">Fondo de esta slide</summary><div class="space-y-3 mt-3">
      <div class="flex items-center gap-3"><label class="text-xs font-bold flex items-center gap-2">Color <input type="color" value="${esc(s.bg || (D.cur.style?.bg) || (THEME_BASE[D.cur.theme] || THEME_BASE.nuwek).bg)}" onchange="D.cur.slides[${i}].bg=this.value; deckSave(); renderDeckEditor()" class="w-8 h-8 border-0"></label><label class="text-xs font-bold flex items-center gap-2">Texto <input type="color" value="${esc(s.ink || (THEME_BASE[D.cur.theme] || THEME_BASE.nuwek).ink)}" onchange="D.cur.slides[${i}].ink=this.value; deckSave(); renderDeckEditor()" class="w-8 h-8 border-0"></label>${s.bg || s.ink ? `<button onclick="delete D.cur.slides[${i}].bg; delete D.cur.slides[${i}].ink; deckSave(); renderDeckEditor()" class="text-xs font-bold text-gray-400">Restablecer</button>` : ''}</div>
      ${img('bgImage', 'Foto de fondo')}${s.bgImage ? `<label class="block text-xs font-bold">Oscurecer foto <input type="range" min="0" max="0.8" step="0.05" value="${s.dim ?? 0.35}" onchange="D.cur.slides[${i}].dim=Number(this.value); deckSave(); renderDeckEditor()" class="w-full accent-brand-600"></label>` : ''}
    </div></details>` : ''}
    ${layersProps(s)}
    <div class="grid grid-cols-2 gap-2"><button onclick="duplicateSlide(${i})" class="text-xs font-black border rounded-xl py-2 hover:bg-gray-50"><i class="ph ph-copy"></i> Duplicar</button>
    ${s.kind !== 'cover' || D.cur.slides.filter(x => x.kind === 'cover').length > 1 ? `<button onclick="removeSlide(${i})" class="text-xs font-black text-red-600 border border-red-200 rounded-xl py-2 hover:bg-red-50"><i class="ph ph-trash"></i> Eliminar</button>` : ''}</div>`;
}
function customKpiProps(s, i) {
  const data = D.cur.data?.custom || {}; const ids = s.metrics || [];
  const nameOf = (id) => (id.startsWith('manual.') ? s.manual?.[id]?.label : data[id]?.label) || id;
  return `<div><span class="block text-[11px] font-black uppercase text-gray-500 mb-2">Métricas (${ids.length})</span>
    <ul class="space-y-1.5">${ids.map((id, k) => `<li class="bg-gray-50 rounded-lg px-2 py-1.5 space-y-1">
      <div class="flex items-center gap-1.5 text-xs font-bold"><i class="ph ph-${id.startsWith('manual.') ? 'pencil-simple' : id.startsWith('calc.') ? 'function' : 'chart-bar'} text-gray-400"></i>
        <input value="${esc(s.labels?.[id] || nameOf(id))}" onchange="setKpiLabel(${i}, '${esc(id)}', this.value)" aria-label="Nombre en la slide" class="flex-1 min-w-0 bg-transparent font-bold border-b border-transparent focus:border-gray-300 outline-none">
        <button onclick="moveKpi(${i},${k},-1)" ${k ? '' : 'disabled'} aria-label="Subir"><i class="ph ph-caret-up"></i></button><button onclick="moveKpi(${i},${k},1)" ${k < ids.length - 1 ? '' : 'disabled'} aria-label="Bajar"><i class="ph ph-caret-down"></i></button><button onclick="removeKpi(${i}, '${esc(id)}')" class="text-gray-400 hover:text-red-600" aria-label="Quitar"><i class="ph ph-x"></i></button></div>
      ${id.startsWith('manual.') ? `<div class="grid grid-cols-3 gap-1.5"><input type="number" step="any" value="${esc(s.manual?.[id]?.value ?? '')}" placeholder="Este periodo" onchange="setManual(${i}, '${esc(id)}', 'value', this.value)" class="text-xs border rounded-lg p-1.5 min-w-0"><input type="number" step="any" value="${esc(s.manual?.[id]?.prev ?? '')}" placeholder="Anterior" onchange="setManual(${i}, '${esc(id)}', 'prev', this.value)" class="text-xs border rounded-lg p-1.5 min-w-0"><select onchange="setManual(${i}, '${esc(id)}', 'unit', this.value)" class="text-xs border rounded-lg p-1 min-w-0">${[['n', '#'], ['pct', '%'], ['money', '$'], ['dec', 'x']].map(([v, l]) => `<option value="${v}" ${(s.manual?.[id]?.unit || 'n') === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div>` : ''}
    </li>`).join('') || '<li class="text-xs text-gray-400">Sin métricas todavía.</li>'}</ul>
    <div class="grid grid-cols-2 gap-2 mt-2"><button onclick="pickKpis(${i})" class="text-xs font-black bg-brand-600 text-white rounded-xl py-2.5"><i class="ph ph-list-magnifying-glass"></i> Elegir métricas</button><button onclick="addManualKpi(${i})" class="text-xs font-black border rounded-xl py-2.5"><i class="ph ph-pencil-simple"></i> Dato manual</button></div>
    <p class="text-[11px] text-gray-400 mt-1">Haz clic en un nombre para cambiar cómo aparece. "Dato manual" sirve para lo que no viene de las redes (ventas, citas, leads del WhatsApp…). Crea indicadores como el engagement rate en Reportes → Todas las métricas → Métricas calculadas.</p></div>`;
}
function setKpiLabel(i, id, v) { const s = D.cur.slides[i]; s.labels ||= {}; if (v.trim()) s.labels[id] = v.trim(); else delete s.labels[id]; deckSave(); renderDeckEditor(); }
function removeKpi(i, id) { const s = D.cur.slides[i]; s.metrics = s.metrics.filter(x => x !== id); if (s.manual) delete s.manual[id]; deckSave(); renderDeckEditor(); }
function addManualKpi(i) { const s = D.cur.slides[i]; const id = 'manual.' + Date.now().toString(36); (s.metrics ||= []).push(id); (s.manual ||= {})[id] = { label: 'Nuevo dato', value: '', prev: '', unit: 'n' }; deckSave(); renderDeckEditor(); }
function setManual(i, id, k, v) { const m = D.cur.slides[i].manual[id]; m[k] = k === 'unit' ? v : (v === '' ? '' : Number(v)); deckSave(); renderDeckEditor(); }
function moveKpi(i, k, d) { const l = D.cur.slides[i].metrics; [l[k], l[k + d]] = [l[k + d], l[k]]; deckSave(); renderDeckEditor(); }
async function pickKpis(i) {
  const r = D.cur; const box = document.getElementById('dialog-container');
  box.innerHTML = '<div class="fixed inset-0 glass-overlay flex items-center justify-center z-[150] p-4"><div class="bg-white rounded-3xl p-8 font-black"><i class="ph ph-circle-notch spin"></i> Cargando todas las métricas…</div></div>';
  try {
    const d = await api(`/api/clients/${encodeURIComponent(r.clientId)}/explore?since=${r.since}&until=${r.until}`);
    const cur = new Set(r.slides[i].metrics || []);
    box.innerHTML = `<div class="fixed inset-0 glass-overlay flex items-center justify-center z-[150] p-4" onclick="if(event.target===this) this.parentElement.innerHTML=''"><form class="bg-white rounded-3xl w-full max-w-2xl max-h-[85vh] flex flex-col overflow-hidden" onsubmit="event.preventDefault(); saveKpis(${i}, this)">
      <div class="px-6 py-4 border-b"><h3 class="font-black text-lg">Elige las métricas de esta slide</h3><input type="search" placeholder="Buscar…" oninput="const q=this.value.toLowerCase(); this.form.querySelectorAll('[data-q]').forEach(x=>x.classList.toggle('hidden', !x.dataset.q.includes(q)))" class="mt-2 w-full border rounded-xl px-3 py-2 text-sm"></div>
      <div class="flex-1 overflow-y-auto p-6 space-y-5">${d.sections.map(sec => `<fieldset><legend class="text-xs font-black uppercase text-gray-500 mb-2">${esc(sec.title)}</legend><div class="grid sm:grid-cols-2 gap-1">${sec.metrics.filter(m => m.status === 'ok' || sec.network === 'calc').map(m => `<label data-q="${esc((m.label + ' ' + m.key).toLowerCase())}" class="flex items-center gap-2 text-sm rounded-lg px-2 py-1 hover:bg-gray-50"><input type="checkbox" name="m" value="${esc(m.id)}" ${cur.has(m.id) ? 'checked' : ''} class="accent-brand-600"><span class="flex-1 truncate">${esc(m.label)}</span><b class="text-xs">${fmtUnit(m.value, m.unit)}</b></label>`).join('')}</div></fieldset>`).join('')}</div>
      <div class="px-6 py-4 border-t flex justify-end gap-2"><button type="button" onclick="document.getElementById('dialog-container').innerHTML=''" class="px-4 py-2 rounded-xl border font-bold text-sm">Cancelar</button><button class="px-5 py-2 rounded-xl bg-brand-600 text-white font-black text-sm">Usar estas métricas</button></div></form></div>`;
  } catch (e) { box.innerHTML = ''; showToast(e.message, 'red'); }
}
async function saveKpis(i, form) {
  const ids = [...form.querySelectorAll('input[name=m]:checked')].map(x => x.value);
  const prev = D.cur.slides[i].metrics || []; D.cur.slides[i].metrics = [...prev.filter(x => ids.includes(x) || x.startsWith('manual.')), ...ids.filter(x => !prev.includes(x))];
  document.getElementById('dialog-container').innerHTML = '';
  try { await api('/api/reports/' + encodeURIComponent(D.cur.id), { method: 'PATCH', body: { slides: D.cur.slides } }); const r = await api(`/api/reports/${encodeURIComponent(D.cur.id)}/custom-metrics`, { method: 'POST', body: { ids } }); D.cur.data = r.data; renderDeckEditor(); }
  catch (e) { showToast(e.message, 'red'); }
}
function moveSlide(i, d) { const l = D.cur.slides; [l[i], l[i + d]] = [l[i + d], l[i]]; D.sel = i + d; deckSave(); renderDeckEditor(); }
function dropSlide(to) { const from = D.drag; D.drag = null; if (from === null || from === undefined || from === to) return renderDeckEditor(); const l = D.cur.slides; const [x] = l.splice(from, 1); l.splice(to, 0, x); D.sel = to; deckSave(); renderDeckEditor(); }
function duplicateSlide(i) { const copy = JSON.parse(JSON.stringify(D.cur.slides[i])); copy.id = 's_' + Date.now().toString(36); copy.title = (copy.title || '') + ' (copia)'; D.cur.slides.splice(i + 1, 0, copy); D.sel = i + 1; deckSave(); renderDeckEditor(); }
function addSlide(kind) {
  const base = { id: 's_' + Date.now().toString(36), kind, title: SlideKit.kinds[kind], hidden: false, note: '' };
  if (kind === 'top_posts') Object.assign(base, { postType: '', sort: 'eng', limit: 5 });
  if (kind === 'top_ads') Object.assign(base, { sort: 'result', limit: 6 });
  if (kind === 'evolution') base.metric = 'reach';
  if (kind === 'insights') base.bullets = D.cur.data?.insights || [];
  if (kind === 'custom_kpis') base.metrics = [];
  if (kind === 'custom_chart') Object.assign(base, { metrics: [], chartType: 'bars' });
  if (kind === 'text_image') Object.assign(base, { layout: 'right', text: '' });
  if (kind === 'section') base.title = 'Nueva sección';
  D.cur.slides.splice(D.sel + 1, 0, base); D.sel++; D.panel = 'slide'; deckSave(); renderDeckEditor();
  if (['custom_kpis', 'custom_chart'].includes(kind)) pickKpis(D.sel);
}
function removeSlide(i) { D.cur.slides.splice(i, 1); D.sel = Math.max(0, i - 1); deckSave(); renderDeckEditor(); }
async function deckExport(view, vis, ctxOf, name, fmt) {
  if (fmt === 'pptx') {
    if (!window.PptxExport) await new Promise((ok) => { const sc = document.createElement('script'); sc.src = '/js/pptx-export.js?v=1.4.0'; sc.onload = sc.onerror = ok; document.head.appendChild(sc); });
    SlideKit.loadFonts(view.style);
    await PptxExport.deck({ ...view, name }, vis, ctxOf, `${name}${view.client?.name ? ' - ' + view.client.name : ''}`);
    return showToast('PowerPoint descargado: ábrelo en PowerPoint, Keynote o súbelo a Google Slides', 'green');
  }
  await SlideKit.pdfDeck({ ...view, name }, vis, ctxOf); showToast('PDF descargado', 'green');
}
async function deckPdf(fmt) {
  const r = D.cur; const vis = r.slides.filter(s => !s.hidden); const view = deckView();
  try { await deckExport(view, vis, (i) => deckCtx(r, i, false), r.name, fmt); }
  catch (e) { showToast('No se pudo generar el archivo: ' + e.message, 'red'); if (fmt !== 'pptx') SlideKit.printDeck(view, vis, (i) => deckCtx(r, i, false)); }
}
async function galleryPdf(id, fmt) {
  const prev = D.cur;
  try {
    D.cur = await api('/api/reports/' + encodeURIComponent(id));
    const r = D.cur; const vis = r.slides.filter(s => !s.hidden); const view = deckView(); const ctxs = vis.map((_, i) => deckCtx(r, i, false));
    D.cur = prev;
    await deckExport(view, vis, (i) => ctxs[i], r.name, fmt);
  } catch (e) { D.cur = prev; showToast(e.message, 'red'); }
}
function deckSave(quiet) {
  const el = document.getElementById('dk-save'); if (el) el.textContent = 'Guardando…';
  clearTimeout(D.saveT);
  D.saveT = setTimeout(async () => {
    try { await api('/api/reports/' + encodeURIComponent(D.cur.id), { method: 'PATCH', body: { name: D.cur.name, theme: D.cur.theme, style: D.cur.style || null, slides: D.cur.slides, resultMetric: D.cur.resultMetric } }); const e2 = document.getElementById('dk-save'); if (e2) e2.textContent = '✓ Guardado'; }
    catch (e) { showToast('No se guardó la presentación: ' + e.message, 'red'); }
    if (quiet) { const main = document.querySelector('[aria-label="Editor de presentación"] main .max-w-5xl'); if (main) { const r = D.cur; const s = r.slides[D.sel]; const vis = r.slides.filter(x => !x.hidden); const fr = main.querySelector('.sl-frame'); if (fr) { fr.outerHTML = SlideKit.framed(SlideKit.render(deckView(), s, deckCtx(r, Math.max(0, vis.indexOf(s)), true))); SlideKit.fit(main); } } }
  }, quiet ? 500 : 150);
}
async function refreshDeck(btn) {
  btn.setAttribute('aria-busy', 'true');
  try { await pushState(); D.cur = await api(`/api/reports/${encodeURIComponent(D.cur.id)}/refresh`, { method: 'POST' }); showToast('Datos actualizados', 'green'); renderDeckEditor(); }
  catch (e) { showToast(e.message, 'red'); btn.removeAttribute('aria-busy'); }
}
function closeDeckEditor() { clearTimeout(D.saveT); document.getElementById('modal-container').innerHTML = ''; D.cur = null; renderDeckGallery(); }
function presentDeck() {
  VideoGuard.pauseAll();
  const r = D.cur; const vis = r.slides.filter(s => !s.hidden); if (!vis.length) return showToast('No hay slides visibles', 'red');
  let i = Math.max(0, vis.indexOf(r.slides[D.sel])); const view = deckView();
  const d = document.createElement('div'); d.className = 'fixed inset-0 z-[300] bg-black flex items-center justify-center'; d.tabIndex = 0;
  const paint = () => { d.innerHTML = `<div style="width:min(100vw, calc(100vh * 16 / 9))">${SlideKit.framed(SlideKit.render(view, vis[i], deckCtx(r, i, true)))}</div><span class="absolute bottom-3 right-4 text-white/60 text-xs font-bold">${i + 1}/${vis.length} · Esc para salir</span>`; requestAnimationFrame(() => SlideKit.fit(d)); };
  const close = () => { document.fullscreenElement && document.exitFullscreen(); d.remove(); };
  paint(); document.body.appendChild(d); d.focus(); d.requestFullscreen?.().catch(() => {});
  d.onclick = (ev) => { if (ev.target.closest('video')) return; i = ev.clientX < innerWidth * 0.3 ? Math.max(0, i - 1) : Math.min(vis.length - 1, i + 1); paint(); };
  d.onkeydown = (ev) => { if (ev.key === 'Escape') close(); else if (['ArrowRight', ' ', 'PageDown'].includes(ev.key)) { i = Math.min(vis.length - 1, i + 1); paint(); } else if (['ArrowLeft', 'PageUp'].includes(ev.key)) { i = Math.max(0, i - 1); paint(); } };
  document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && d.isConnected) d.remove(); }, { once: true });
}
addEventListener('resize', () => SlideKit.fit(document));

// ---------------------------------------------------------------- pestaña Anuncios (creativos)
const AV = { preset: '30', sort: 'result', platform: '', status: '', q: '', data: null, loading: false, metrics: ['spend', 'result', 'cpr', 'ctr', 'hook'] };
const AD_METRICS = { spend: ['Gasto', (a) => money(a.metrics.spend)], result: ['Resultados', (a) => `${fmt(a.res.value)} <small class="text-gray-400">${esc(a.res.label)}</small>`], cpr: ['Costo/resultado', (a) => (a.res.cpr ? money(a.res.cpr) : '—')], ctr: ['CTR', (a) => pctOf(a.metrics.clicks, a.metrics.impressions)], cpc: ['CPC', (a) => (a.metrics.clicks ? money(a.metrics.spend / a.metrics.clicks) : '—')], impressions: ['Impresiones', (a) => fmt(a.metrics.impressions)], hook: ['Hook rate', (a) => (a.isVideo ? pctOf(a.metrics.video_views, a.metrics.impressions) : '—')], hold: ['Hold rate', (a) => (a.isVideo && a.metrics.video_views ? pctOf(a.metrics.thruplays, a.metrics.video_views) : '—')], roas: ['ROAS', (a) => (a.metrics.purchase_value ? (a.metrics.purchase_value / a.metrics.spend).toFixed(2) + 'x' : '—')] };
const pctOf = (a, b) => (b ? ((Number(a) || 0) / b * 100).toFixed(2) + '%' : '—');
const adResult = (a) => { const key = getActiveClient()?.report?.adsResult || 'auto'; const [label, def] = (CATALOG?.objectives?.[a.objective]) || ['', 'clicks']; const k = key === 'auto' ? def : key; const v = Number(a.metrics[k]) || 0; return { key: k, value: v, label: SlideKit.resultLabels[k] || k, objective: label, cpr: v ? a.metrics.spend / v : 0 }; };

async function renderCreatives(force) {
  const el = document.getElementById('creatives-root'); const c = getActiveClient(); if (!el || !c) return;
  if (!Server.online) { el.innerHTML = '<div class="bg-white border rounded-3xl p-8 text-center font-bold text-gray-500">Abre el panel desde el servidor.</div>'; return; }
  const range = presetRange(AV.preset);
  if (!AV.data || force || AV.data.since !== range.since || AV.data.until !== range.until || AV.data.client !== c.id) {
    el.innerHTML = '<div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">' + '<div class="h-72 rounded-2xl bg-gray-100 animate-pulse"></div>'.repeat(8) + '</div>';
    try { await loadCatalog(); AV.data = { ...(await api(`/api/clients/${encodeURIComponent(c.id)}/ads-range?since=${range.since}&until=${range.until}${force ? '&fresh=1' : ''}`)), client: c.id }; }
    catch (e) { el.innerHTML = `<p class="text-red-600 font-bold">${esc(e.message)}</p>`; return; }
    if (anaTab !== 'anuncios') return;
  }
  const all = AV.data.ads.map(a => ({ ...a, res: adResult(a) }));
  const list = all.filter(a => (!AV.platform || a.platform === AV.platform) && (!AV.status || (AV.status === 'active' ? /ACTIVE|ENABLED/.test(a.status || '') : !/ACTIVE|ENABLED/.test(a.status || ''))) && (!AV.q || (a.name + ' ' + a.campaign).toLowerCase().includes(AV.q.toLowerCase())))
    .sort((a, b) => AV.sort === 'result' ? b.res.value - a.res.value : AV.sort === 'cpr' ? (a.res.cpr || 1e12) - (b.res.cpr || 1e12) : AV.sort === 'hook' ? (b.metrics.video_views / (b.metrics.impressions || 1)) - (a.metrics.video_views / (a.metrics.impressions || 1)) : AV.sort === 'ctr' ? (b.metrics.clicks / (b.metrics.impressions || 1)) - (a.metrics.clicks / (a.metrics.impressions || 1)) : (b.metrics[AV.sort] || 0) - (a.metrics[AV.sort] || 0));
  const tot = (k) => list.reduce((s, a) => s + (Number(a.metrics[k]) || 0), 0); const sp = tot('spend'), res = list.reduce((s, a) => s + a.res.value, 0);
  const plats = [...new Set(all.map(a => a.platform))];
  el.innerHTML = `
    <div class="bg-white rounded-3xl border border-gray-200 p-5 space-y-4">
      <div class="flex flex-wrap items-center gap-2">
        <label class="sr-only" for="av-range">Periodo</label><select id="av-range" onchange="AV.preset=this.value; renderCreatives()" class="text-sm font-bold border rounded-xl px-3 py-2">${RANGE_PRESETS.filter(([k]) => k !== 'next_week').map(([k, l]) => `<option value="${k}" ${AV.preset === k ? 'selected' : ''}>${l}</option>`).join('')}</select>
        <label class="relative"><span class="sr-only">Buscar anuncio</span><i class="ph ph-magnifying-glass absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"></i><input type="search" value="${esc(AV.q)}" onchange="AV.q=this.value; renderCreatives()" placeholder="Buscar anuncio o campaña" class="pl-9 pr-3 py-2 text-sm font-bold border rounded-xl w-56"></label>
        <select aria-label="Plataforma" onchange="AV.platform=this.value; renderCreatives()" class="text-sm font-bold border rounded-xl px-3 py-2"><option value="">Todas las plataformas</option>${plats.map(p => `<option ${AV.platform === p ? 'selected' : ''}>${p}</option>`).join('')}</select>
        <select aria-label="Estado" onchange="AV.status=this.value; renderCreatives()" class="text-sm font-bold border rounded-xl px-3 py-2"><option value="">Todos los estados</option><option value="active" ${AV.status === 'active' ? 'selected' : ''}>Activos</option><option value="other" ${AV.status === 'other' ? 'selected' : ''}>Pausados / archivados</option></select>
        <select aria-label="Ordenar" onchange="AV.sort=this.value; renderCreatives()" class="text-sm font-bold border rounded-xl px-3 py-2">${[['result', 'Más resultados'], ['cpr', 'Menor costo por resultado'], ['spend', 'Más gasto'], ['ctr', 'Mejor CTR'], ['hook', 'Mejor hook rate']].map(([v, l]) => `<option value="${v}" ${AV.sort === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
        <select aria-label="Medir resultado con" onchange="getActiveClient().report ||= {}; getActiveClient().report.adsResult=this.value; saveState(); renderCreatives()" class="text-sm font-bold border rounded-xl px-3 py-2"><option value="auto">Resultado: según objetivo</option>${Object.entries(SlideKit.resultLabels).map(([k, l]) => `<option value="${k}" ${c.report?.adsResult === k ? 'selected' : ''}>Resultado: ${l}</option>`).join('')}</select>
        <button onclick="renderCreatives(true)" class="text-sm font-black border rounded-xl px-3 py-2 hover:bg-gray-50"><i class="ph ph-arrows-clockwise"></i></button>
        <button onclick="openNewDeck('ads')" class="ml-auto text-sm font-black bg-brand-600 text-white rounded-xl px-4 py-2"><i class="ph ph-presentation-chart"></i> Crear reporte de Ads</button>
      </div>
      <div class="flex flex-wrap gap-2 items-center"><span class="text-[11px] font-black text-gray-500 uppercase">Métricas:</span>${Object.entries(AD_METRICS).map(([k, [l]]) => `<button onclick="AV.metrics = AV.metrics.includes('${k}') ? AV.metrics.filter(x=>x!=='${k}') : [...AV.metrics,'${k}']; renderCreatives()" aria-pressed="${AV.metrics.includes(k)}" class="text-xs font-bold px-3 py-1.5 rounded-full border ${AV.metrics.includes(k) ? 'bg-brand-600 text-white border-gray-900' : 'bg-white text-gray-600'}">${l}</button>`).join('')}</div>
      <div class="flex flex-wrap gap-2">${[['Anuncios', list.length], ['Inversión', money(sp)], ['Resultados', fmt(res)], ['Costo/resultado', res ? money(sp / res) : '—'], ['CTR', pctOf(tot('clicks'), tot('impressions'))]].map(([l, v]) => `<span class="bg-gray-50 border rounded-xl px-3 py-1.5 text-xs font-bold"><span class="text-gray-500">${l}</span> <b class="text-gray-900">${v}</b></span>`).join('')}</div>
    </div>
    ${list.length ? `<h3 class="font-black text-gray-900 mt-6 mb-3">Mejores creativos</h3><div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">${list.map((a, i) => creativeCard(a, i)).join('')}</div>`
      : `<div class="bg-white border-2 border-dashed rounded-3xl p-12 text-center mt-6"><i class="ph ph-megaphone text-5xl text-gray-300"></i><h4 class="font-black text-lg mt-3">Sin anuncios en este periodo</h4><p class="text-sm text-gray-500">Conecta Meta Ads, Google Ads o TikTok Ads en Conexiones.</p></div>`}
    ${(AV.data.warnings || []).length ? `<details class="mt-4 text-xs text-gray-500"><summary class="font-bold cursor-pointer">${AV.data.warnings.length} aviso(s)</summary><ul class="list-disc pl-5 mt-2">${AV.data.warnings.slice(0, 10).map(w => `<li>${esc(w)}</li>`).join('')}</ul></details>` : ''}`;
}
function creativeCard(a, i) {
  const active = /ACTIVE|ENABLED/.test(a.status || '');
  const hook = a.isVideo && a.metrics.impressions ? a.metrics.video_views / a.metrics.impressions * 100 : null;
  const ctr = a.metrics.impressions ? a.metrics.clicks / a.metrics.impressions * 100 : 0;
  return `<article class="bg-white rounded-2xl border border-gray-200 overflow-hidden hover:shadow-lg transition-shadow">
    <div class="aspect-[4/5] bg-gray-900 relative">${a.thumb ? `<img src="${esc(a.thumb)}" alt="" class="w-full h-full object-cover" loading="lazy" referrerpolicy="no-referrer">` : `<div class="absolute inset-0 flex items-center justify-center text-white/80 text-5xl" style="background:linear-gradient(135deg,${a.platform === 'Google Ads' ? '#fbbc04' : a.platform === 'TikTok Ads' ? '#fe2c55' : '#0866ff'},#101d1a)"><i class="ph ph-${a.isVideo ? 'play-circle' : 'image'}"></i></div>`}
      <span class="absolute top-2 left-2 text-[10px] font-black bg-black/70 text-white px-2 py-0.5 rounded-full">${a.isVideo ? 'Video' : a.level === 'campaign' ? 'Campaña' : 'Imagen'}</span><span class="absolute top-2 right-2 w-6 h-6 rounded-full bg-white text-xs font-black flex items-center justify-center">${i + 1}</span></div>
    <div class="p-3 space-y-2">
      <div><p class="text-sm font-black text-gray-900 leading-tight line-clamp-2" title="${esc(a.name)}">${esc(a.name)}</p><p class="text-[11px] font-bold text-gray-400 truncate">${esc(a.platform)} · ${esc(a.res.objective || a.campaign || '')}</p></div>
      <div class="flex items-center gap-2">${a.status ? `<span class="text-[10px] font-black px-2 py-0.5 rounded ${active ? 'bg-green-50 text-green-700' : 'bg-gray-100 text-gray-500'}">${active ? 'Activo' : /PAUSED/.test(a.status) ? 'Pausado' : esc(a.status.toLowerCase())}</span>` : ''}</div>
      ${hook !== null ? `<div class="flex items-center gap-2 text-[10px] font-black text-gray-500">Hook<div class="flex-1 h-1.5 rounded bg-gray-100 overflow-hidden"><div class="h-full bg-green-500" style="width:${Math.min(100, hook * 2)}%"></div></div>${hook.toFixed(0)}%</div>` : ''}
      <div class="flex items-center gap-2 text-[10px] font-black text-gray-500">Clic<div class="flex-1 h-1.5 rounded bg-gray-100 overflow-hidden"><div class="h-full bg-brand-500" style="width:${Math.min(100, ctr * 25)}%"></div></div>${ctr.toFixed(2)}%</div>
      <dl class="grid grid-cols-2 gap-x-3 gap-y-1 text-xs pt-1 border-t">${AV.metrics.map(k => `<dt class="text-gray-500 font-bold">${AD_METRICS[k][0]}</dt><dd class="text-right font-black text-gray-900">${AD_METRICS[k][1](a)}</dd>`).join('')}</dl>
    </div></article>`;
}

// ---------------------------------------------------------------- importar PowerPoint / PDF
async function importDeckFile() {
  const c = getActiveClient(); if (!c || !window.SlideImport) return;
  const res = await SlideImport.pick({ title: 'Importar presentación', help: 'Se crea una presentación nueva con tus diapositivas: puedes editarla, presentarla, mandarla por link o descargarla en PDF o PowerPoint.' });
  if (!res) return;
  try {
    await SlideImport.uploadPics(res.deck, c.id);
    await pushState();
    const r = await api(`/api/clients/${encodeURIComponent(c.id)}/reports`, { method: 'POST', body: { type: 'libre', name: res.deck.name, slides: SlideImport.toDeckSlides(res.deck), style: state.deckStyle || null } });
    showToast(`Presentación importada: ${r.slides.length} slides${res.deck.total > res.deck.slides.length ? ` (solo las primeras ${res.deck.slides.length} de ${res.deck.total})` : ''}`, 'green');
    openDeckObj(r);
  } catch (e) { showToast('No se pudo importar: ' + e.message, 'red'); }
}
async function importIntoDeck() {
  if (!D.cur || !window.SlideImport) return;
  const res = await SlideImport.pick({ title: 'Agregar slides de otro archivo', help: 'Las diapositivas se agregan después de la slide que tienes seleccionada.' });
  if (!res) return;
  try {
    await SlideImport.uploadPics(res.deck, D.cur.clientId);
    const add = SlideImport.toDeckSlides(res.deck);
    D.cur.slides.splice(D.sel + 1, 0, ...add); D.sel++; D.panel = 'slide';
    deckSave(); renderDeckEditor();
    showToast(`${add.length} slide(s) agregadas`, 'green');
  } catch (e) { showToast('No se pudo importar: ' + e.message, 'red'); }
}
