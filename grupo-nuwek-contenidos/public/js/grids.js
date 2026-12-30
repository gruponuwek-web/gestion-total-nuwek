/* grids.js — Parrillas de contenido independientes del calendario.
   Una parrilla es una lista ordenada de posts (con o sin fecha) que se envía completa al
   cliente para aprobación o como presentación. La fecha de un post es solo una propuesta
   hasta que se pulsa "Programar". */

let gridSel = null;
let gridFeed = false;
let gridDragId = null;

const gridsOf = (c) => (c.grids ||= []);
const gridPosts = (c, gid) => (c.parrilla || []).filter(p => p.gridId === gid).sort((a, b) => (a.gridOrder ?? 1e9) - (b.gridOrder ?? 1e9) || (a.date || '9999').localeCompare(b.date || '9999'));
const brandAvatar = (c) => c.profile?.avatar || (Server.online ? `/avatar/${encodeURIComponent(c.id)}` : '');
const brandLocal = (c) => ({ name: c.profile?.name || c.name, handle: c.profile?.handle || '', avatar: brandAvatar(c) });
function gridDateLabel(p) {
  if (!p.date) return '<span class="text-gray-400">Sin fecha</span>';
  const d = new Date(p.date + 'T12:00').toLocaleDateString('es-MX', { weekday: 'short', day: 'numeric', month: 'short' });
  return `${esc(d)}${p.time ? ' · ' + esc(p.time) : ''}${p.dateTentative ? ' <span class="text-[9px] font-black uppercase bg-amber-50 text-amber-700 border border-amber-200 px-1.5 py-0.5 rounded">Tentativa</span>' : ''}`;
}

function gridsView(c) {
  const grids = gridsOf(c);
  if (gridSel && !grids.find(g => g.id === gridSel)) gridSel = null;
  if (!gridSel && grids.length) gridSel = grids[grids.length - 1].id;
  const g = grids.find(x => x.id === gridSel);
  const loose = (c.parrilla || []).filter(p => !p.gridId && !p.date);
  return `<div class="grid grid-cols-1 lg:grid-cols-[230px_minmax(0,1fr)] gap-5">
    <aside class="bg-white rounded-3xl border border-gray-200 p-3 h-fit" aria-label="Parrillas">
      <button onclick="newGrid()" class="w-full text-sm font-black bg-brand-600 text-white rounded-xl py-2.5 mb-3"><i class="ph ph-plus"></i> Nueva parrilla</button>
      ${grids.length ? [...grids].reverse().map(x => { const n = gridPosts(c, x.id); const ok = n.filter(p => p.review?.status === 'aprobado').length;
        return `<button onclick="gridSel='${x.id}'; renderParrilla()" aria-pressed="${x.id === gridSel}" class="w-full text-left rounded-xl px-3 py-2.5 mb-1 border ${x.id === gridSel ? 'bg-brand-50 border-brand-200' : 'border-transparent hover:bg-gray-50'}">
          <span class="block text-sm font-black text-gray-900 truncate">${esc(x.name)}</span>
          <span class="block text-[11px] font-bold text-gray-400">${n.length} post(s)${n.length ? ` · ${ok} aprobado(s)` : ''}</span></button>`; }).join('') : '<p class="text-xs text-gray-500 p-2">Aún no tienes parrillas. Crea una para armar el contenido sin depender del calendario.</p>'}
      ${loose.length ? `<p class="text-[10px] font-black uppercase text-gray-400 mt-4 mb-1 px-2">Sin fecha ni parrilla (${loose.length})</p>${loose.map(p => `<button onclick="openEditPost('${p.id}')" class="w-full text-left text-xs font-bold text-gray-600 rounded-lg px-2 py-1.5 hover:bg-gray-50 truncate">${esc(p.internalTitle || 'Sin título')}</button>`).join('')}` : ''}
    </aside>
    <section>${g ? gridDetail(c, g) : `<div class="bg-white rounded-3xl border border-dashed border-gray-300 p-12 text-center"><i class="ph ph-squares-four text-5xl text-gray-300"></i><h3 class="font-black text-lg mt-3">Arma tu primera parrilla</h3><p class="text-sm text-gray-500 max-w-md mx-auto mt-1">Agrega los posts en el orden que quieras, con fecha o sin ella. Luego envíala completa al cliente: verá cada arte tal como se verá en Instagram, Facebook, TikTok…</p><button onclick="newGrid()" class="mt-5 text-sm font-black bg-brand-600 text-white rounded-xl px-5 py-2.5"><i class="ph ph-plus"></i> Nueva parrilla</button></div>`}</section>
  </div>`;
}

let gridMode = (() => { try { return localStorage.getItem('nuwek_grid_mode') || 'cards'; } catch { return 'cards'; } })();
function setGridMode(m) { gridMode = m; try { localStorage.setItem('nuwek_grid_mode', m); } catch { /* */ } renderParrilla(); }

function gridDetail(c, g) {
  const posts = gridPosts(c, g.id);
  const ig = posts.filter(p => postNets(p).includes('Instagram') && !/story/i.test(p.format || ''));
  const ok = posts.filter(p => p.review?.status === 'aprobado').length;
  const changes = posts.filter(p => p.review?.status === 'ajuste').length;
  const noArt = posts.filter(p => !(p.assets || []).length).length;
  const mode = gridMode === 'feed' && ig.length < 2 ? 'cards' : gridMode;
  const stat = (n, l, cls) => `<div class="rounded-2xl px-4 py-2.5 ${cls}"><p class="text-lg font-black leading-none">${n}</p><p class="text-[10px] font-black uppercase tracking-wide mt-1">${l}</p></div>`;
  return `<div class="bg-white rounded-3xl border border-gray-200 p-5 mb-4">
      <div class="flex flex-col 2xl:flex-row 2xl:items-start gap-4">
        <div class="min-w-0 flex-1">
          <label class="sr-only" for="gr-name">Nombre de la parrilla</label>
          <input id="gr-name" value="${esc(g.name)}" onchange="gridRename('${g.id}', this.value)" class="w-full text-xl font-black text-gray-900 outline-none bg-transparent rounded-lg hover:bg-gray-50 focus:bg-gray-50 px-1 -mx-1">
          <label class="sr-only" for="gr-note">Nota para el cliente</label>
          <textarea id="gr-note" rows="2" onchange="gridNote('${g.id}', this.value)" placeholder="Nota para el cliente (opcional): objetivo del mes, campaña, aclaraciones…" class="w-full mt-2 text-sm text-gray-600 border rounded-xl p-2.5 bg-gray-50 resize-y">${esc(g.note || '')}</textarea>
        </div>
        <div class="grid grid-cols-4 gap-2 text-center shrink-0 max-w-xl">
          ${stat(posts.length, 'Posts', 'bg-gray-50 text-gray-900')}${stat(ok, 'Aprobados', 'bg-green-50 text-green-700')}${stat(changes, 'Con cambios', 'bg-amber-50 text-amber-700')}${stat(noArt, 'Sin arte', 'bg-gray-50 text-gray-500')}
        </div>
      </div>
      <div class="flex flex-wrap items-center gap-2 mt-4 pt-4 border-t">
          <button onclick="openNewPost('', '${g.id}')" class="h-9 text-xs font-black bg-brand-600 text-white rounded-xl px-3"><i class="ph ph-plus"></i> Nuevo post</button>
          <button onclick="openDocImport({ gridId: '${g.id}' })" class="h-9 text-xs font-black border rounded-xl px-3 hover:bg-gray-50" title="Crea los posts una sola vez, pegando el contenido o subiendo un .docx"><i class="ph ph-file-arrow-down"></i> Pegar o subir archivo</button>
          <button onclick="gridAddExisting('${g.id}')" class="h-9 text-xs font-black border rounded-xl px-3 hover:bg-gray-50"><i class="ph ph-list-plus"></i> Agregar posts</button>
          <span class="flex-1"></span>
          <button onclick="shareGrid('${g.id}')" class="h-9 text-xs font-black bg-brand-600 text-white rounded-xl px-3"><i class="ph ph-paper-plane-tilt"></i> Enviar al cliente</button>
          <button onclick="shareArtLink({ gridId: '${g.id}' }, ${JSON.stringify(g.name).replace(/"/g, '&quot;')})" class="h-9 text-xs font-black border border-brand-200 text-brand-700 rounded-xl px-3 hover:bg-brand-50"><i class="ph ph-palette"></i> Link de arte de todos</button>
          <button onclick="gridDeck('${g.id}', this)" class="h-9 text-xs font-black bg-brand-50 text-brand-700 border border-brand-200 rounded-xl px-3"><i class="ph ph-presentation-chart"></i> Presentación</button>
          <button onclick="deleteGrid('${g.id}')" class="h-9 w-9 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-xl" aria-label="Eliminar parrilla" title="Eliminar parrilla (los posts se conservan)"><i class="ph ph-trash"></i></button>
      </div>
      ${GDocs.panel(c, g)}
    </div>
    <div class="flex flex-wrap items-center gap-3 mb-3">
      <div class="inline-flex bg-white border rounded-xl p-1" role="group" aria-label="Cómo ver la parrilla">
        ${[['cards', 'Tarjetas', 'squares-four'], ['table', 'Tabla', 'rows'], ...(ig.length > 1 ? [['feed', 'Feed de Instagram', 'grid-nine']] : [])].map(([k, l, ic]) => `<button onclick="setGridMode('${k}')" aria-pressed="${mode === k}" class="text-xs font-black px-3 py-1.5 rounded-lg ${mode === k ? 'bg-brand-600 text-white' : 'text-gray-600 hover:bg-gray-50'}"><i class="ph ph-${ic}"></i> ${l}</button>`).join('')}
      </div>
      <p class="text-[11px] font-bold text-gray-500"><i class="ph ph-info"></i> Arrastra para cambiar el orden. Las fechas son propuestas: nada se publica hasta pulsar <b>Programar</b>.</p>
    </div>
    ${!posts.length ? `<div class="bg-white rounded-3xl border border-dashed border-gray-300 p-10 text-center text-sm text-gray-500">Esta parrilla está vacía. Agrega arriba el link de su documento de Google Docs, crea un post o agrega posts que ya tengas.</div>`
      : mode === 'feed' ? `<div class="bg-white rounded-3xl border border-gray-200 p-5 max-w-md mx-auto"><p class="text-[11px] font-black uppercase text-gray-400 text-center mb-2">Así se verá el perfil (lo más reciente arriba a la izquierda)</p>${Mockup.feed([...ig].reverse(), 'openEditPost')}</div>`
      : mode === 'table' ? gridTable(posts)
      : `<ol class="grid grid-cols-[repeat(auto-fill,minmax(210px,1fr))] gap-4" aria-label="Posts de la parrilla">${posts.map((p, i) => gridCard(p, i, posts.length)).join('')}</ol>`}`;
}

const fmtShortLbl = (f) => /carrusel/i.test(f || '') ? 'Carrusel' : /story/i.test(f || '') ? 'Story' : /reel|9:16|video/i.test(f || '') ? 'Reel' : /texto/i.test(f || '') ? 'Texto' : 'Imagen';
function gridThumb(p) {
  const a = (p.assets || []).find(x => isImage(x) || isVideo(x));
  const vert = /reel|story|9:16/i.test(p.format || '');
  const vposter = a && isVideo(a) ? (p.cover?.thumb || p.cover?.web || p.cover?.url || a.thumb || a.poster) : '';
  const inner = a ? (isVideo(a) ? `${vposter ? `<img src="${esc(vposter)}" alt="" loading="lazy" decoding="async" class="w-full h-full object-cover">` : `<video src="${esc(a.url)}#t=0.5" muted preload="metadata" class="w-full h-full object-cover"></video>`}<span class="absolute inset-0 grid place-items-center"><span class="w-10 h-10 rounded-full bg-black/50 grid place-items-center text-white"><i class="ph-fill ph-play"></i></span></span>` : `<img src="${esc(a.thumb || a.web || a.url)}" alt="" loading="lazy" decoding="async" class="w-full h-full object-cover">`)
    : `<div class="w-full h-full grid place-items-center text-center p-4 bg-[repeating-linear-gradient(45deg,#f3f4f6,#f3f4f6_10px,#fff_10px,#fff_20px)]"><span class="text-xs font-bold text-gray-400"><i class="ph ph-image text-2xl block mb-1"></i>Arte pendiente</span></div>`;
  return `<div class="relative ${vert ? 'aspect-[4/5]' : 'aspect-[4/5]'} bg-gray-900 overflow-hidden">${inner}
    <span class="absolute top-2 left-2 text-[10px] font-black bg-white/90 text-gray-900 rounded-md px-1.5 py-0.5">${fmtShortLbl(p.format)}${(p.assets || []).length > 1 ? ` · ${p.assets.length}` : ''}</span>
    ${(p.artVersions || []).length > 1 ? `<span class="absolute top-2 right-2 text-[10px] font-black bg-brand-600 text-white rounded-md px-1.5 py-0.5">V${p.artVersions.length}</span>` : ''}</div>`;
}
function gridCard(p, i, n) {
  const cm = (p.clientComments || []).length;
  return `<li draggable="true" ondragstart="gridDrag(event,'${p.id}')" ondragover="event.preventDefault(); this.classList.add('ring-2','ring-brand-400')" ondragleave="this.classList.remove('ring-2','ring-brand-400')" ondrop="this.classList.remove('ring-2','ring-brand-400'); gridDrop(event,'${p.id}')" class="bg-white rounded-2xl border border-gray-200 overflow-hidden flex flex-col hover:shadow-md transition-shadow">
    <div class="flex items-center gap-2 px-3 h-10 border-b text-xs font-bold">
      <span class="w-6 h-6 rounded-full bg-brand-600 text-white grid place-items-center text-[11px] font-black shrink-0">${i + 1}</span>
      <span class="flex gap-1 min-w-0 overflow-hidden">${netIcons(p)}</span>
      <span class="ml-auto shrink-0 text-[10px] font-black uppercase px-1.5 py-0.5 rounded border ${statusColor(p.status)}">${STATUS_LABEL[p.status] || esc(p.status)}</span>
    </div>
    <button onclick="gridPreview('${p.id}')" class="block text-left" aria-label="Vista previa de ${esc(p.internalTitle || 'post')}">${gridThumb(p)}</button>
    <div class="p-3 flex-1 flex flex-col">
      <p class="font-black text-sm text-gray-900 leading-snug line-clamp-2 min-h-[2.5rem]">${esc(p.internalTitle || 'Sin título')}</p>
      <p class="text-[11px] font-bold text-gray-500 mt-1 truncate"><i class="ph ph-calendar-blank"></i> ${gridDateLabel(p)}</p>
      <div class="flex items-center gap-1.5 mt-1 min-h-[22px]">${p.review?.status === 'aprobado' ? '<span class="text-[10px] font-black text-green-700 bg-green-50 border border-green-200 rounded px-1.5 py-0.5"><i class="ph ph-check"></i> Aprobado</span>' : p.review?.status === 'ajuste' ? '<span class="text-[10px] font-black text-amber-700 bg-amber-50 border border-amber-200 rounded px-1.5 py-0.5">Pidió cambios</span>' : p.review?.sentAt ? '<span class="text-[10px] font-black text-brand-700 bg-brand-50 border border-brand-200 rounded px-1.5 py-0.5">Esperando cliente</span>' : ''}${GDocs.badge(p)}${cm ? `<span class="text-[10px] font-black text-gray-600"><i class="ph ph-chat-circle"></i> ${cm}</span>` : ''}</div>
      <div class="flex items-center gap-1 mt-auto pt-2 border-t">
        <button onclick="openEditPost('${p.id}')" class="text-[11px] font-black text-brand-700 hover:bg-brand-50 rounded-lg px-2 py-1.5"><i class="ph ph-pencil-simple"></i> Editar</button>
        <button onclick="artLinkOf('${p.id}')" class="text-[11px] font-black text-brand-700 hover:bg-brand-50 rounded-lg px-1.5 py-1.5" title="Link para que producción suba el arte de este post"><i class="ph ph-link"></i> Arte</button>
        <button onclick="gridMove('${p.id}',-1)" ${i ? '' : 'disabled'} class="ml-auto p-1.5 rounded-lg hover:bg-gray-100 disabled:opacity-25" aria-label="Mover antes"><i class="ph ph-arrow-left"></i></button>
        <button onclick="gridMove('${p.id}',1)" ${i < n - 1 ? '' : 'disabled'} class="p-1.5 rounded-lg hover:bg-gray-100 disabled:opacity-25" aria-label="Mover después"><i class="ph ph-arrow-right"></i></button>
        <button onclick="gridRemove('${p.id}')" class="p-1.5 rounded-lg text-gray-400 hover:text-red-600 hover:bg-red-50" title="Quitar de la parrilla (el post no se borra)" aria-label="Quitar de la parrilla"><i class="ph ph-x"></i></button>
      </div>
    </div>
  </li>`;
}
function gridTable(posts) {
  return `<div class="bg-white rounded-2xl border border-gray-200 overflow-x-auto"><table class="w-full text-sm min-w-[760px]">
    <thead class="bg-gray-50 text-[10px] font-black uppercase text-gray-500 text-left"><tr><th class="px-3 py-2.5 w-10">#</th><th class="px-3 py-2.5">Publicación</th><th class="px-3 py-2.5">Formato / redes</th><th class="px-3 py-2.5">Fecha</th><th class="px-3 py-2.5">Estado</th><th class="px-3 py-2.5">Cliente</th><th class="px-3 py-2.5 w-24"></th></tr></thead>
    <tbody>${posts.map((p, i) => `<tr draggable="true" ondragstart="gridDrag(event,'${p.id}')" ondragover="event.preventDefault()" ondrop="gridDrop(event,'${p.id}')" class="border-t hover:bg-gray-50 align-middle">
      <td class="px-3 py-2 font-black text-gray-400">${i + 1}</td>
      <td class="px-3 py-2"><button onclick="openEditPost('${p.id}')" class="flex items-center gap-3 text-left">${assetThumb(p)}<span class="font-black text-gray-900 line-clamp-2">${esc(p.internalTitle || 'Sin título')}</span></button></td>
      <td class="px-3 py-2 text-xs font-bold text-gray-600">${fmtShortLbl(p.format)}<span class="flex gap-1 mt-1">${netIcons(p)}</span></td>
      <td class="px-3 py-2 text-xs font-bold text-gray-600 whitespace-nowrap">${gridDateLabel(p)}</td>
      <td class="px-3 py-2"><span class="text-[10px] font-black uppercase px-1.5 py-0.5 rounded border ${statusColor(p.status)}">${STATUS_LABEL[p.status] || esc(p.status)}</span></td>
      <td class="px-3 py-2 text-xs font-bold">${p.review?.status === 'aprobado' ? '<span class="text-green-700">Aprobado</span>' : p.review?.status === 'ajuste' ? '<span class="text-amber-700">Pidió cambios</span>' : p.review?.sentAt ? '<span class="text-brand-700">Esperando</span>' : '<span class="text-gray-400">—</span>'}${(p.clientComments || []).length ? ` · <i class="ph ph-chat-circle"></i> ${p.clientComments.length}` : ''}</td>
      <td class="px-3 py-2 text-right whitespace-nowrap"><button onclick="artLinkOf('${p.id}')" class="p-1.5 rounded-lg text-brand-700 hover:bg-brand-50" title="Link de arte de este post" aria-label="Link de arte de este post"><i class="ph ph-link"></i></button><button onclick="gridPreview('${p.id}')" class="p-1.5 rounded-lg hover:bg-gray-100" aria-label="Vista previa"><i class="ph ph-eye"></i></button><button onclick="gridMove('${p.id}',-1)" class="p-1.5 rounded-lg hover:bg-gray-100" aria-label="Subir"><i class="ph ph-arrow-up"></i></button><button onclick="gridMove('${p.id}',1)" class="p-1.5 rounded-lg hover:bg-gray-100" aria-label="Bajar"><i class="ph ph-arrow-down"></i></button></td>
    </tr>`).join('')}</tbody></table></div>`;
}
function gridPreview(id) {
  const c = getActiveClient(); const p = c.parrilla.find(x => x.id === id); if (!p) return;
  const nets = postNets(p); let cur = nets[0];
  const box = document.getElementById('dialog-container');
  const paint = () => {
    const post = { assets: p.assets, cover: p.cover, copy: (p.copies || {})[cur] || p.copyOut, hashtags: p.hashtags, format: (p.formats || {})[cur] || p.format, link: p.finalLink, storyLink: p.storyLink };
    box.innerHTML = `<div class="fixed inset-0 glass-overlay flex items-center justify-center z-[150] p-4" onclick="if(event.target===this) this.parentElement.innerHTML=''">
      <div class="bg-slate-100 rounded-3xl shadow-2xl w-full max-w-md max-h-[92vh] overflow-y-auto p-5" role="dialog" aria-modal="true" aria-label="Vista previa">
        <div class="flex items-center gap-2 mb-3"><div class="flex gap-1 flex-wrap">${nets.map(n => `<button data-net="${esc(n)}" class="text-xs font-black px-3 py-1.5 rounded-full border ${n === cur ? 'bg-brand-600 text-white border-gray-900' : 'bg-white text-gray-600'}">${esc(n)}</button>`).join('')}</div>
          <button onclick="document.getElementById('dialog-container').innerHTML=''" class="ml-auto text-gray-500 text-xl" aria-label="Cerrar"><i class="ph ph-x"></i></button></div>
        ${Mockup.render(post, cur, brandLocal(c))}
        <button onclick="document.getElementById('dialog-container').innerHTML=''; openEditPost('${p.id}')" class="mt-4 w-full text-sm font-black bg-brand-600 text-white rounded-xl py-2.5"><i class="ph ph-pencil-simple"></i> Editar post</button>
      </div></div>`;
    box.querySelectorAll('[data-net]').forEach(b => { b.onclick = () => { cur = b.dataset.net; paint(); }; });
  };
  paint();
}

function renumberGrid(c, gid) { gridPosts(c, gid).forEach((p, i) => { p.gridOrder = i + 1; }); }
function newGrid() {
  const c = getActiveClient(); if (!c) return;
  const box = document.getElementById('dialog-container');
  const now = new Date(); const def = `Parrilla ${MESES_L[now.getMonth()]} ${now.getFullYear()}`;
  box.innerHTML = `<div class="fixed inset-0 glass-overlay flex items-center justify-center z-[150] p-4" onclick="if(event.target===this) this.parentElement.innerHTML=''">
    <form class="bg-white rounded-3xl shadow-2xl w-full max-w-md overflow-hidden" role="dialog" aria-modal="true" aria-labelledby="ng-t" onsubmit="event.preventDefault(); createGrid(this)">
      <div class="px-7 py-5 border-b bg-gray-50"><h3 id="ng-t" class="font-black text-lg">Nueva parrilla de contenido</h3><p class="text-xs text-gray-500 font-bold mt-1">${esc(c.name)}</p></div>
      <div class="p-7 space-y-4">
        <label class="block text-[10px] font-black text-gray-500 uppercase">Nombre<input name="name" required maxlength="80" value="${esc(def)}" class="mt-2 w-full text-sm font-bold border rounded-xl p-3 bg-gray-50 normal-case"></label>
        <label class="block text-[10px] font-black text-gray-500 uppercase">Link de Google Docs (opcional)<input name="doc" placeholder="https://docs.google.com/document/d/…" class="mt-2 w-full text-sm font-bold border rounded-xl p-3 bg-gray-50 normal-case"></label>
        <label class="flex items-center gap-2 text-sm font-bold text-gray-600"><input type="checkbox" name="loose" class="accent-brand-600"> Incluir los posts que ya tengo sin fecha</label>
      </div>
      <div class="px-7 py-4 border-t bg-gray-50 flex justify-end gap-3"><button type="button" class="px-5 py-2.5 rounded-xl border bg-white font-bold text-sm" onclick="document.getElementById('dialog-container').innerHTML=''">Cancelar</button><button class="px-5 py-2.5 rounded-xl bg-brand-600 text-white font-black text-sm">Crear</button></div>
    </form></div>`;
  setTimeout(() => box.querySelector('input[name=name]')?.select(), 30);
}
function createGrid(form) {
  const c = getActiveClient(); const docUrl = form.doc.value.trim();
  if (docUrl && !GDocs.parseUrl(docUrl)) return showToast('El link no es de un documento de Google Docs', 'red');
  const g = { id: 'g' + Date.now(), name: form.name.value.trim().slice(0, 80) || 'Parrilla', note: '', createdAt: Date.now() };
  gridsOf(c).push(g);
  if (form.loose.checked) (c.parrilla || []).filter(p => !p.gridId && !p.date).forEach((p, i) => { p.gridId = g.id; p.gridOrder = i + 1; });
  gridSel = g.id; saveState();
  document.getElementById('dialog-container').innerHTML = '';
  if (calView !== 'grids') setCalView('grids'); else renderParrilla();
  showToast('Parrilla creada', 'green');
  if (docUrl) GDocs.link(g.id, docUrl);
}
function gridRename(id, v) { const g = gridsOf(getActiveClient()).find(x => x.id === id); if (!g || !v.trim()) return; g.name = v.trim().slice(0, 80); saveState(); renderParrilla(); }
function gridNote(id, v) { const g = gridsOf(getActiveClient()).find(x => x.id === id); if (!g) return; g.note = v.slice(0, 1000); saveState(); }
function deleteGrid(id) {
  openConfirm('Eliminar parrilla', 'Se elimina la parrilla, pero sus posts se conservan (quedan sin parrilla). ¿Continuar?', () => {
    const c = getActiveClient(); c.grids = gridsOf(c).filter(g => g.id !== id);
    (c.parrilla || []).forEach(p => { if (p.gridId === id) { p.gridId = ''; delete p.gridOrder; } });
    gridSel = null; saveState(); renderParrilla(); showToast('Parrilla eliminada', 'brand');
  });
}
function gridMove(id, d) {
  const c = getActiveClient(); const p = c.parrilla.find(x => x.id === id); if (!p) return;
  const list = gridPosts(c, p.gridId); const i = list.indexOf(p); const j = i + d; if (j < 0 || j >= list.length) return;
  [list[i], list[j]] = [list[j], list[i]]; list.forEach((x, k) => { x.gridOrder = k + 1; });
  saveState(); renderParrilla();
}
function gridDrag(ev, id) { gridDragId = id; ev.dataTransfer.setData('text/plain', id); ev.dataTransfer.effectAllowed = 'move'; }
function gridDrop(ev, targetId) {
  ev.preventDefault(); ev.currentTarget.classList.remove('drag-over');
  const id = gridDragId; gridDragId = null; if (!id || id === targetId) return;
  const c = getActiveClient(); const p = c.parrilla.find(x => x.id === id); const t = c.parrilla.find(x => x.id === targetId); if (!p || !t || p.gridId !== t.gridId) return;
  const list = gridPosts(c, p.gridId).filter(x => x !== p); list.splice(list.indexOf(t), 0, p); list.forEach((x, k) => { x.gridOrder = k + 1; });
  saveState(); renderParrilla();
}
function gridRemove(id) {
  const c = getActiveClient(); const p = c.parrilla.find(x => x.id === id); if (!p) return;
  const gid = p.gridId; p.gridId = ''; delete p.gridOrder; renumberGrid(c, gid); saveState(); renderParrilla();
  showToast(p.date ? 'Quitado de la parrilla (sigue en el calendario)' : 'Quitado de la parrilla (queda en "Sin fecha")', 'brand');
}
function gridAddExisting(gid) {
  const c = getActiveClient();
  const cand = (c.parrilla || []).filter(p => p.gridId !== gid && p.status !== 'publicado').sort((a, b) => (a.date || '0000').localeCompare(b.date || '0000'));
  if (!cand.length) return showToast('No hay otros posts para agregar', 'brand');
  const box = document.getElementById('dialog-container');
  box.innerHTML = `<div class="fixed inset-0 glass-overlay flex items-center justify-center z-[150] p-4" onclick="if(event.target===this) this.parentElement.innerHTML=''">
    <form class="bg-white rounded-3xl shadow-2xl w-full max-w-lg overflow-hidden flex flex-col max-h-[85vh]" role="dialog" aria-modal="true" aria-labelledby="ga-t" onsubmit="event.preventDefault(); gridAddConfirm('${gid}', this)">
      <div class="px-7 py-5 border-b bg-gray-50"><h3 id="ga-t" class="font-black text-lg">Agregar posts a la parrilla</h3><p class="text-xs text-gray-500 mt-1">Si un post ya estaba en otra parrilla, se mueve a esta.</p></div>
      <div class="p-4 overflow-y-auto space-y-1">${cand.map(p => `<label class="flex items-center gap-3 p-2 rounded-xl hover:bg-gray-50 cursor-pointer"><input type="checkbox" value="${p.id}" class="accent-brand-600 w-4 h-4">${assetThumb(p)}<span class="min-w-0"><span class="block text-sm font-black truncate">${esc(p.internalTitle || 'Sin título')}</span><span class="block text-[11px] font-bold text-gray-400">${p.date ? esc(p.date) : 'Sin fecha'}${p.gridId ? ' · en otra parrilla' : ''} · ${postNets(p).join(', ')}</span></span></label>`).join('')}</div>
      <div class="px-7 py-4 border-t bg-gray-50 flex justify-end gap-3"><button type="button" class="px-5 py-2.5 rounded-xl border bg-white font-bold text-sm" onclick="document.getElementById('dialog-container').innerHTML=''">Cancelar</button><button class="px-5 py-2.5 rounded-xl bg-brand-600 text-white font-black text-sm">Agregar</button></div>
    </form></div>`;
}
function gridAddConfirm(gid, form) {
  const c = getActiveClient(); const ids = [...form.querySelectorAll('input:checked')].map(i => i.value);
  let n = gridPosts(c, gid).length; const olds = new Set();
  ids.forEach(id => { const p = c.parrilla.find(x => x.id === id); if (!p) return; if (p.gridId) olds.add(p.gridId); p.gridId = gid; p.gridOrder = ++n; });
  olds.forEach(o => renumberGrid(c, o)); saveState();
  document.getElementById('dialog-container').innerHTML = ''; renderParrilla();
  showToast(`${ids.length} post(s) agregados`, 'green');
}
async function shareGrid(gid) {
  const c = getActiveClient(); const g = gridsOf(c).find(x => x.id === gid); const posts = gridPosts(c, gid);
  if (!posts.length) return showToast('La parrilla está vacía', 'red');
  try {
    const noArt = posts.filter(p => !(p.assets || []).length && !p.finalLink).length;
    markSent(posts);
    const share = await createShare('review', { gridId: gid }, g.name, 45);
    showShareModal({ title: 'Link de la parrilla completa', share, message: `Hola, te compartimos la parrilla "${g.name}" de ${c.name} para tu aprobación. Verás cada publicación tal como se verá en cada red y puedes aprobarla o dejarnos comentarios:`, note: `${posts.length} publicación(es), en el orden de la parrilla. ${noArt ? `<strong class="text-amber-700">${noArt} aún no tienen arte.</strong>` : 'Todas tienen arte.'} Las fechas aparecen como propuesta.` });
    renderParrilla();
  } catch (e) { showToast(e.message, 'red'); }
}
async function gridDeck(gid, btn) {
  const c = getActiveClient(); const g = gridsOf(c).find(x => x.id === gid);
  if (!gridPosts(c, gid).length) return showToast('La parrilla está vacía', 'red');
  btn.setAttribute('aria-busy', 'true');
  try {
    await pushState();
    const r = await api(`/api/clients/${encodeURIComponent(c.id)}/reports`, { method: 'POST', body: { type: 'parrilla', gridId: gid, name: g.name, style: state.deckStyle || null } });
    showToast('Presentación creada', 'green');
    openDeckObj(r);
  } catch (e) { showToast(e.message, 'red'); } finally { btn.removeAttribute('aria-busy'); }
}

/* Franja "Sin fecha" del calendario: arrastra un post a un día para darle fecha. */
function undatedStrip(c, posts) {
  const list = posts.filter(p => !p.date); if (!list.length) return '';
  return `<div class="bg-white rounded-2xl border border-dashed border-gray-300 p-3 mb-4">
    <p class="text-[10px] font-black uppercase text-gray-500 mb-2 flex items-center gap-1"><i class="ph ph-calendar-x"></i> Sin fecha (${list.length}) · arrástralos a un día para proponer fecha</p>
    <div class="flex flex-wrap gap-2">${list.map(p => `<div class="w-48">${chip(p)}</div>`).join('')}</div></div>`;
}
