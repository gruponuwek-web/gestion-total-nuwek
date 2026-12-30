/* workspace.js — Content Manager (carpetas con archivos reales) y Lluvia de ideas por marca. */

let cmFolder = null, cmQuery = '';
const fmtDate = (ts) => new Date(ts).toLocaleDateString('es-MX', { day: 'numeric', month: 'short' });

function noClient(rootId, msg) {
  const root = document.getElementById(rootId);
  root.innerHTML = `<div class="bg-yellow-50 border border-yellow-200 text-yellow-800 p-5 rounded-2xl flex items-center gap-3"><i class="ph ph-warning-circle text-2xl"></i><p class="text-sm font-bold">${msg}</p></div>`;
}

// =============================================================== CONTENT MANAGER
// Carpetas con subcarpetas: cada carpeta puede tener parentId (vacío = carpeta principal).
const subfolders = (c, id) => c.folders.filter(f => (f.parentId || null) === (id || null));
const descendants = (c, id) => { const out = []; const walk = (x) => subfolders(c, x).forEach(f => { out.push(f); walk(f.id); }); walk(id); return out; };
const folderFilesDeep = (c, f) => [f, ...descendants(c, f.id)].flatMap(x => x.files || []);
function folderPath(c, f) { const path = []; let cur = f; let guard = 0; while (cur && guard++ < 20) { path.unshift(cur); cur = c.folders.find(x => x.id === cur.parentId); } return path; }
const folderLabel = (c, f) => folderPath(c, f).map(x => x.name).join(' / ');

const FOLDER_COLORS = ['#fbb03b', '#223c36', '#f3da5d', '#ef4444', '#ec4899', '#6366f1', '#3b82f6', '#06b6d4', '#10b981', '#84cc16', '#5c6661', '#111827'];
const folderColor = (f) => f.color || '#fbb03b';
const DROP_ON = (id) => `ondragover="cmDragOver(event, this)" ondragleave="cmDragLeave(this)" ondrop="cmDropOn(event, this, ${id ? `'${id}'` : 'null'})"`;

function folderCard(c, f) {
  const files = folderFilesDeep(c, f); const subs = subfolders(c, f.id).length; const col = folderColor(f);
  return `<article class="relative bg-white border border-gray-200 rounded-3xl overflow-hidden hover:shadow-lg hover:border-gray-300 transition-all" style="border-top:6px solid ${col}" draggable="true" ondragstart="cmDragFolder(event, '${f.id}')" ${DROP_ON(f.id)}>
    <button onclick="cmFolder='${f.id}'; renderContentManager()" class="w-full text-left focus:outline-none" aria-label="Abrir carpeta ${esc(f.name)}">
      <div class="h-28 grid grid-cols-3 gap-px" style="background:${col}22">${files.slice(0, 3).map(x => `<div class="bg-gray-900 overflow-hidden">${assetPreview(x)}</div>`).join('') || `<div class="col-span-3 flex items-center justify-center"><i class="ph-fill ph-folder text-6xl" style="color:${col}"></i></div>`}</div>
      <div class="p-5 pr-12"><h3 class="font-black text-gray-900 truncate flex items-center gap-2"><i class="ph-fill ph-folder" style="color:${col}"></i>${esc(f.name)}</h3><p class="text-[11px] font-bold text-gray-400 uppercase tracking-widest mt-1">${subs ? `${subs} subcarpeta(s) · ` : ''}${files.length} archivo(s)${f.date ? ' · ' + esc(f.date) : ''}</p></div>
    </button>
    <button onclick="event.stopPropagation(); folderMenu('${f.id}', this)" class="absolute right-3 bottom-4 w-9 h-9 rounded-xl hover:bg-gray-100 text-gray-500 flex items-center justify-center" aria-label="Opciones de ${esc(f.name)}: color, mover, renombrar"><i class="ph ph-dots-three-vertical font-bold text-lg"></i></button>
  </article>`;
}

// Menú de cada carpeta: color, mover, renombrar
function folderMenu(id, btn) {
  document.getElementById('folder-menu')?.remove();
  const c = getActiveClient(); const f = c.folders.find(x => x.id === id); if (!f) return;
  const banned = new Set([f.id, ...descendants(c, f.id).map(x => x.id)]);
  const dest = c.folders.filter(x => !banned.has(x.id) && x.id !== f.parentId).map(x => [x.id, folderLabel(c, x)]).sort((a, b) => a[1].localeCompare(b[1]));
  const m = document.createElement('div'); m.id = 'folder-menu';
  const r = btn.getBoundingClientRect();
  m.className = 'fixed z-[250] bg-white rounded-2xl shadow-2xl border border-gray-200 p-4 w-72';
  m.style.top = Math.min(r.bottom + 6, innerHeight - 330) + 'px'; m.style.left = Math.max(12, Math.min(r.right - 288, innerWidth - 300)) + 'px';
  m.innerHTML = `<p class="text-[11px] font-black uppercase text-gray-500 mb-2">Color de la carpeta</p>
    <div class="flex flex-wrap gap-2 mb-2">${FOLDER_COLORS.map(col => `<button onclick="setFolderColor('${id}', '${col}')" class="w-7 h-7 rounded-full border-2 ${folderColor(f) === col ? 'border-gray-900 scale-110' : 'border-white'} shadow" style="background:${col}" aria-label="Color ${col}"></button>`).join('')}
      <label class="w-7 h-7 rounded-full border-2 border-dashed border-gray-300 flex items-center justify-center cursor-pointer" title="Otro color"><i class="ph ph-eyedropper text-gray-500 text-sm"></i><input type="color" value="${folderColor(f)}" class="sr-only" onchange="setFolderColor('${id}', this.value)"></label></div>
    <p class="text-[11px] font-black uppercase text-gray-500 mt-3 mb-1">Mover carpeta a</p>
    <select onchange="if(this.value) moveFolder('${id}', this.value === '__root' ? null : this.value)" class="w-full text-sm font-bold border border-gray-300 rounded-xl px-2 py-2"><option value="">Elige destino…</option>${f.parentId ? '<option value="__root">⌂ Carpetas principales</option>' : ''}${dest.map(([v, l]) => `<option value="${v}">${esc(l)}</option>`).join('')}</select>
    <p class="text-[11px] text-gray-400 mt-1">Tip: también puedes arrastrar la carpeta encima de otra.</p>
    <div class="flex gap-2 mt-3"><button onclick="document.getElementById('folder-menu').remove(); renameFolder('${id}')" class="flex-1 text-xs font-black border rounded-xl py-2 hover:bg-gray-50">Renombrar</button><button onclick="document.getElementById('folder-menu').remove(); deleteFolderAndFiles('${id}')" class="flex-1 text-xs font-black border border-red-200 text-red-600 rounded-xl py-2 hover:bg-red-50">Eliminar</button></div>`;
  document.body.appendChild(m);
  setTimeout(() => document.addEventListener('click', function off(e) { if (!m.contains(e.target)) { m.remove(); document.removeEventListener('click', off); } }), 0);
}
function setFolderColor(id, col) {
  const f = getActiveClient().folders.find(x => x.id === id); if (!f) return;
  f.color = col; saveState(); document.getElementById('folder-menu')?.remove(); renderContentManager();
}
function moveFolder(id, parentId) {
  const c = getActiveClient(); const f = c.folders.find(x => x.id === id); if (!f) return;
  parentId = parentId || null;
  if (parentId === f.id || descendants(c, f.id).some(x => x.id === parentId)) return showToast('No puedes meter una carpeta dentro de sí misma', 'red');
  if ((f.parentId || null) === parentId) return;
  if (subfolders(c, parentId).some(x => x.id !== f.id && x.name.toLowerCase() === f.name.toLowerCase())) return showToast(`Ya hay una carpeta "${f.name}" en ese lugar`, 'red');
  f.parentId = parentId; saveState(); document.getElementById('folder-menu')?.remove(); renderContentManager();
  const to = c.folders.find(x => x.id === parentId);
  showToast(to ? `"${f.name}" ahora está dentro de "${folderLabel(c, to)}"` : `"${f.name}" ahora es carpeta principal`, 'green');
}

function renderContentManager() {
  const root = document.getElementById('cm-root'); if (!root) return;
  const c = getActiveClient(); if (!c) return noClient('cm-root', 'Selecciona un cliente para ver sus archivos.');
  c.folders ||= [];
  c.folders.forEach(f => { f.files ||= []; });
  const folder = c.folders.find(f => f.id === cmFolder);
  if (folder) return renderFolder(root, c, folder);
  cmFolder = null;
  const all = c.folders.flatMap(f => f.files.map(x => ({ ...x, folder: f })));
  const q = cmQuery.toLowerCase();
  const hits = q ? all.filter(x => (x.name || '').toLowerCase().includes(q)) : [];
  const totalSize = all.reduce((s, x) => s + (x.size || 0), 0);
  cmWireRootDrop(root, null);
  root.innerHTML = `
    <div class="bg-white p-5 rounded-3xl border border-gray-200 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4 mb-6">
      <div><h2 class="text-xl font-black text-gray-900">Content Manager · ${esc(c.name)}</h2><p class="text-sm text-gray-500 font-bold">${c.folders.length} carpeta(s) · ${all.length} archivo(s) · ${kb(totalSize)}</p></div>
      <div class="flex flex-wrap gap-3">
        <label class="relative"><span class="sr-only">Buscar archivo</span><i class="ph ph-magnifying-glass absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" aria-hidden="true"></i><input type="search" value="${esc(cmQuery)}" oninput="cmQuery=this.value; renderContentManager(); setTimeout(()=>{const i=document.querySelector('#cm-root input[type=search]'); i.focus(); i.setSelectionRange(i.value.length,i.value.length)},0)" placeholder="Buscar archivo…" class="pl-9 pr-3 py-2.5 text-sm font-bold border border-gray-300 rounded-xl w-56"></label>
        <form class="flex gap-2" onsubmit="event.preventDefault(); createFolder(this.fname.value, null); this.reset()"><label class="sr-only" for="fname">Nombre de carpeta</label><input id="fname" name="fname" required placeholder="Nueva carpeta" class="px-3 py-2.5 text-sm font-bold border border-gray-300 rounded-xl w-44"><button class="bg-brand-600 text-white px-4 py-2.5 rounded-xl text-sm font-black"><i class="ph ph-folder-plus"></i> Crear</button></form>
        ${uploadButtons(null)}
      </div>
    </div>
    <p class="text-xs font-bold text-gray-500 mb-4 flex items-center gap-2"><i class="ph ph-hand-pointing text-brand-500 text-base"></i>Arrastra archivos o carpetas completas desde tu computadora a cualquier parte de esta pantalla. Para ordenar, arrastra una carpeta encima de otra.</p>
    ${q ? `<section class="bg-white rounded-3xl border border-gray-200 p-6"><h3 class="font-black mb-4">${hits.length} resultado(s) para "${esc(cmQuery)}"</h3>${filesGrid(hits, c, true)}</section>` : `
    <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">${subfolders(c, null).map(f => folderCard(c, f)).join('')}
      <label class="border-2 border-dashed border-gray-300 rounded-3xl flex flex-col items-center justify-center text-center p-8 cursor-pointer hover:border-brand-400 hover:bg-brand-50/40 transition-colors min-h-[200px]">
        <i class="ph ph-upload-simple text-4xl text-brand-500" aria-hidden="true"></i><span class="font-black text-sm mt-2">Subir a "Sin carpeta"</span><span class="text-xs text-gray-500 mt-1">Imágenes, videos, PDF</span>
        <input type="file" multiple class="sr-only" onchange="uploadToFolder(null, this.files); this.value=''"></label>
    </div>`}`;
}

function filesGrid(files, c, showFolder = false) {
  if (!files.length) return '';
  const opts = c.folders.map(f => [f.id, folderLabel(c, f)]).sort((a, b) => a[1].localeCompare(b[1]));
  return `<div class="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6 gap-4">${files.map(x => `
    <figure class="bg-gray-50 border border-gray-200 rounded-2xl overflow-hidden flex flex-col" draggable="true" ondragstart="event.dataTransfer.setData('text/cm-file', '${esc(x.id)}')">
      <a href="${esc(x.url)}" target="_blank" rel="noopener" class="block aspect-square bg-gray-900" aria-label="Abrir ${esc(x.name)}">${assetPreview(x)}</a>
      <figcaption class="p-3 flex-1 flex flex-col"><span class="text-xs font-black text-gray-900 truncate" title="${esc(x.name)}">${esc(x.name)}</span>
        <span class="text-[10px] font-bold text-gray-400">${kb(x.size || 0)} · ${fmtDate(x.at || Date.now())}${showFolder && x.folder ? ' · ' + esc(folderLabel(c, x.folder)) : ''}</span>
        <span class="flex gap-1 mt-2">
          <button onclick="copyText('${esc(x.publicUrl || location.origin + x.url)}', this)" class="flex-1 text-[10px] font-black bg-white border rounded-lg py-1.5 hover:bg-gray-100" title="Copiar link público">Link</button>
          <a href="${esc(x.url)}?download=1" class="flex-1 text-center text-[10px] font-black bg-white border rounded-lg py-1.5 hover:bg-gray-100">Bajar</a>
          <button onclick="deleteFile('${esc(x.id)}')" class="text-[10px] font-black text-red-600 bg-white border rounded-lg px-2 py-1.5 hover:bg-red-50" aria-label="Eliminar ${esc(x.name)}"><i class="ph ph-trash"></i></button>
        </span>
        <label class="mt-1.5"><span class="sr-only">Mover ${esc(x.name)} a</span><select onchange="moveFile('${esc(x.id)}', this.value)" class="w-full text-[10px] font-bold border rounded-lg py-1 px-1 bg-white text-gray-600"><option value="">Mover a…</option>${opts.map(([id, l]) => `<option value="${id}">${esc(l)}</option>`).join('')}</select></label></figcaption>
    </figure>`).join('')}</div>`;
}

function renderFolder(root, c, f) {
  const path = folderPath(c, f); const subs = subfolders(c, f.id); const col = folderColor(f);
  cmWireRootDrop(root, f.id);
  root.innerHTML = `
    <div class="bg-white p-5 rounded-3xl border border-gray-200 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4 mb-6">
      <div class="min-w-0">
        <nav aria-label="Ruta" class="text-xs font-bold text-gray-500 flex flex-wrap items-center gap-1 mb-1"><button onclick="cmFolder=null; renderContentManager()" class="text-brand-600 hover:underline rounded px-1" ${DROP_ON(null)}><i class="ph ph-house"></i> Carpetas</button>${path.slice(0, -1).map(x => `<i class="ph ph-caret-right text-gray-300"></i><button onclick="cmFolder='${x.id}'; renderContentManager()" class="text-brand-600 hover:underline rounded px-1" ${DROP_ON(x.id)}>${esc(x.name)}</button>`).join('')}<i class="ph ph-caret-right text-gray-300"></i><span>${esc(f.name)}</span></nav>
        <h2 class="text-xl font-black text-gray-900 flex items-center gap-2"><i class="ph-fill ph-folder-open" style="color:${col}"></i>${esc(f.name)}</h2><p class="text-sm text-gray-500 font-bold">${subs.length ? subs.length + ' subcarpeta(s) · ' : ''}${f.files.length} archivo(s)</p></div>
      <div class="flex flex-wrap gap-2">
        <form class="flex gap-2" onsubmit="event.preventDefault(); createFolder(this.sname.value, '${f.id}'); this.reset()"><label class="sr-only" for="sname">Nombre de la subcarpeta</label><input id="sname" name="sname" required placeholder="Nueva subcarpeta" class="px-3 py-2.5 text-sm font-bold border border-gray-300 rounded-xl w-40"><button class="bg-brand-600 text-white px-3 py-2.5 rounded-xl text-sm font-black"><i class="ph ph-folder-plus"></i> Crear</button></form>
        <button onclick="folderMenu('${f.id}', this)" class="bg-white border border-gray-300 hover:bg-gray-50 px-4 py-2.5 rounded-xl text-sm font-black flex items-center gap-2"><span class="w-3.5 h-3.5 rounded-full" style="background:${col}"></span> Color · mover · renombrar</button>
        ${uploadButtons(f.id)}
      </div>
    </div>
    ${subs.length ? `<h3 class="text-[11px] font-black uppercase text-gray-500 mb-3">Subcarpetas</h3><div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5 mb-6">${subs.map(x => folderCard(c, x)).join('')}</div>` : ''}
    <section class="bg-white rounded-3xl border-2 border-dashed border-gray-200 p-6 min-h-[260px]" aria-label="Archivos de la carpeta (puedes arrastrar archivos o carpetas aquí)">
      ${f.files.length ? filesGrid(f.files, c) : `<div class="flex flex-col items-center justify-center text-center py-14"><i class="ph ph-tray text-5xl text-gray-300"></i><h3 class="font-black mt-3">Sin archivos aquí</h3><p class="text-sm text-gray-500">Arrastra desde tu computadora imágenes, videos, PDFs o carpetas completas${subs.length ? ', o abre una subcarpeta' : ''}.</p></div>`}
    </section>`;
}
function uploadButtons(folderId) {
  const id = folderId ? `'${folderId}'` : 'null';
  return `<label class="bg-brand-600 hover:bg-brand-700 text-white px-4 py-2.5 rounded-xl text-sm font-black cursor-pointer flex items-center gap-2"><i class="ph ph-upload-simple"></i> Subir archivos<input type="file" multiple class="sr-only" onchange="uploadToFolder(${id}, this.files); this.value=''"></label>
    <label class="bg-white border border-brand-300 text-brand-700 hover:bg-brand-50 px-4 py-2.5 rounded-xl text-sm font-black cursor-pointer flex items-center gap-2"><i class="ph ph-folder-simple-plus"></i> Subir carpeta<input type="file" webkitdirectory directory multiple class="sr-only" onchange="uploadFolderInput(${id}, this.files); this.value=''"></label>`;
}

// ---- Arrastrar desde la computadora (archivos y carpetas completas) y ordenar carpetas
function cmIsExternal(ev) { return [...(ev.dataTransfer?.types || [])].includes('Files'); }
function cmDragFolder(ev, id) { ev.stopPropagation(); ev.dataTransfer.setData('text/cm-folder', id); ev.dataTransfer.effectAllowed = 'move'; }
function cmDragOver(ev, el) { ev.preventDefault(); ev.stopPropagation(); el.classList.add('ring-4', 'ring-brand-400'); document.getElementById('cm-drop-overlay')?.classList.add('hidden'); }
function cmDragLeave(el) { el.classList.remove('ring-4', 'ring-brand-400'); }
function cmDropOn(ev, el, folderId) { ev.preventDefault(); ev.stopPropagation(); cmDragLeave(el); cmHideOverlay(); cmDrop(ev, folderId); }
function cmHideOverlay() { document.getElementById('cm-drop-overlay')?.remove(); }
function cmWireRootDrop(root, folderId) {
  // Toda la pantalla del Content Manager recibe lo que sueltes (no hace falta apuntar a un recuadro)
  root.ondragover = (ev) => {
    if (!cmIsExternal(ev)) return; ev.preventDefault();
    let o = document.getElementById('cm-drop-overlay');
    if (!o) {
      const c = getActiveClient(); const f = c.folders.find(x => x.id === folderId);
      o = document.createElement('div'); o.id = 'cm-drop-overlay';
      o.className = 'fixed inset-0 z-[200] pointer-events-none flex items-center justify-center bg-brand-600/10 border-4 border-dashed border-brand-500';
      o.innerHTML = `<div class="bg-white rounded-3xl shadow-2xl px-8 py-6 text-center"><i class="ph-fill ph-cloud-arrow-up text-5xl text-brand-500"></i><p class="font-black text-lg mt-2">Suelta para subir</p><p class="text-sm text-gray-500 font-bold">${f ? `a "${esc(folderLabel(c, f))}"` : 'como carpetas nuevas (o a "Sin carpeta" si son archivos sueltos)'}</p></div>`;
      document.body.appendChild(o);
    }
    o.classList.remove('hidden');
    clearTimeout(cmWireRootDrop.t); cmWireRootDrop.t = setTimeout(cmHideOverlay, 400);
  };
  root.ondrop = (ev) => { if (!cmIsExternal(ev)) return; ev.preventDefault(); cmHideOverlay(); cmDrop(ev, folderId); };
}

function cmDrop(ev, folderId) {
  const dt = ev.dataTransfer;
  const movingFolder = dt.getData('text/cm-folder');
  if (movingFolder) { if (movingFolder !== folderId) moveFolder(movingFolder, folderId); return; }
  const fileId = dt.getData('text/cm-file');
  if (fileId) { if (folderId) moveFile(fileId, folderId); return; }
  const entries = [...(dt.items || [])].filter(it => it.kind === 'file').map(it => it.webkitGetAsEntry && it.webkitGetAsEntry()).filter(Boolean);
  if (entries.length && entries.some(e => e.isDirectory)) return uploadEntries(folderId, entries);
  if (dt.files?.length) uploadToFolder(folderId, dt.files);
}

const CM_SKIP = /^(\.|thumbs\.db$|desktop\.ini$|__macosx$)/i; // archivos ocultos del sistema
function readEntries(dirEntry) { // lee TODO el contenido (el navegador lo da en tandas de 100)
  return new Promise((resolve) => {
    const reader = dirEntry.createReader(); const all = [];
    const next = () => reader.readEntries((batch) => { if (!batch.length) return resolve(all); all.push(...batch); next(); }, () => resolve(all));
    next();
  });
}
const entryFile = (e) => new Promise((resolve) => e.file(resolve, () => resolve(null)));
async function collectEntries(entries, base = '') {
  const out = []; // [{ file, dir: 'Carpeta/Sub' }]
  for (const e of entries) {
    if (CM_SKIP.test(e.name)) continue;
    if (e.isFile) { const f = await entryFile(e); if (f) out.push({ file: f, dir: base }); }
    else if (e.isDirectory) { const kids = await readEntries(e); const sub = base ? base + '/' + e.name : e.name; out.push({ file: null, dir: sub }); out.push(...await collectEntries(kids, sub)); }
  }
  return out;
}
async function uploadEntries(folderId, entries) {
  showToast('Leyendo carpetas…', 'brand');
  return uploadTree(folderId, await collectEntries(entries));
}
function uploadFolderInput(folderId, files) {
  const items = [...files].filter(f => !f.webkitRelativePath.split('/').some(p => CM_SKIP.test(p))).map(f => ({ file: f, dir: f.webkitRelativePath.split('/').slice(0, -1).join('/') }));
  return uploadTree(folderId, items);
}
// Recrea el árbol de carpetas dentro de la carpeta destino y sube cada archivo a su lugar
async function uploadTree(folderId, items) {
  const c = getActiveClient(); if (!c) return;
  const parent = c.folders.find(x => x.id === folderId) || null;
  const cache = new Map(); let created = 0; let seq = 0;
  const ensure = (dir) => {
    if (!dir) return parent;
    if (cache.has(dir)) return cache.get(dir);
    const parts = dir.split('/'); const up = ensure(parts.slice(0, -1).join('/')); const name = parts[parts.length - 1];
    let f = subfolders(c, up ? up.id : null).find(x => x.name.toLowerCase() === name.toLowerCase());
    if (!f) { f = { id: 'f' + Date.now() + '_' + (seq++), name, parentId: up ? up.id : null, date: fmtDate(Date.now()), files: [] }; c.folders.push(f); created++; }
    cache.set(dir, f); return f;
  };
  items.forEach(x => ensure(x.dir));
  const files = items.filter(x => x.file);
  let looseTarget = parent;
  if (!parent && files.some(x => !x.dir)) looseTarget = c.folders.find(x => x.name === 'Sin carpeta' && !x.parentId) || (c.folders.push({ id: 'f' + Date.now() + '_l', name: 'Sin carpeta', parentId: null, date: fmtDate(Date.now()), files: [] }), c.folders[c.folders.length - 1]);
  saveState(); renderContentManager();
  if (!files.length) return showToast(created ? `${created} carpeta(s) creada(s) (estaban vacías)` : 'No había archivos para subir', 'brand');
  const up = await uploadMany(files.map(x => x.file), c.id, created ? `${created} carpeta(s)` : '', true);
  up.forEach((u, i) => { if (!u) return; const dest = files[i].dir ? cache.get(files[i].dir) : looseTarget; dest.files.push(toAsset(u)); dest.count = dest.files.length; });
  saveState(); renderContentManager();
  if (created) showToast(`Listo: ${created} carpeta(s) y ${up.filter(Boolean).length} archivo(s)`, 'green');
}
function moveFile(fileId, folderId) {
  const c = getActiveClient(); const to = c.folders.find(f => f.id === folderId); if (!to) return;
  let file = null;
  c.folders.forEach(f => { const i = (f.files || []).findIndex(x => x.id === fileId); if (i > -1) { [file] = f.files.splice(i, 1); f.count = f.files.length; } });
  if (!file) return; to.files.push(file); to.count = to.files.length;
  saveState(); renderContentManager(); showToast(`Movido a "${folderLabel(c, to)}"`, 'green');
}

function createFolder(name, parentId) {
  const c = getActiveClient(); name = (name || '').trim(); if (!c || !name) return;
  if (subfolders(c, parentId).some(f => f.name.toLowerCase() === name.toLowerCase())) return showToast('Ya existe una carpeta con ese nombre aquí', 'red');
  c.folders.push({ id: 'f' + Date.now(), name, parentId: parentId || null, date: fmtDate(Date.now()), files: [] });
  saveState(); renderContentManager(); showToast(parentId ? 'Subcarpeta creada' : 'Carpeta creada', 'green');
}
async function uploadToFolder(folderId, files) {
  const c = getActiveClient(); if (!c) return;
  let f = c.folders.find(x => x.id === folderId);
  if (!f) { f = c.folders.find(x => x.name === 'Sin carpeta' && !x.parentId) || (c.folders.push({ id: 'f' + Date.now(), name: 'Sin carpeta', parentId: null, date: fmtDate(Date.now()), files: [] }), c.folders[c.folders.length - 1]); }
  const up = await uploadMany(files, c.id);
  if (!up.length) return;
  f.files.push(...up.map(toAsset)); f.count = f.files.length;
  saveState(); cmFolder = f.id; renderContentManager();
}
function renameFolder(id) {
  const f = getActiveClient().folders.find(x => x.id === id);
  const name = prompt('Nuevo nombre de la carpeta', f.name); if (!name || !name.trim()) return;
  f.name = name.trim(); saveState(); renderContentManager();
}
function deleteFolderAndFiles(id) {
  const c = getActiveClient(); const f = c.folders.find(x => x.id === id);
  const all = [f, ...descendants(c, id)]; const files = all.flatMap(x => x.files || []);
  openConfirm('Eliminar carpeta', `Se borrarán "${f.name}"${all.length > 1 ? `, sus ${all.length - 1} subcarpeta(s)` : ''} y ${files.length} archivo(s). Los posts que usen estos artes ya no podrán mostrarlos.`, async () => {
    for (const x of files) { try { await api('/api/uploads/' + encodeURIComponent(x.id), { method: 'DELETE' }); } catch (e) { /* sigue */ } }
    const ids = new Set(all.map(x => x.id));
    c.folders = c.folders.filter(x => !ids.has(x.id)); cmFolder = f.parentId || null; saveState(); renderContentManager(); showToast('Carpeta eliminada', 'brand');
  });
}
function deleteFile(fileId) {
  const c = getActiveClient();
  const usedIn = (c.parrilla || []).filter(p => (p.assets || []).some(a => a.id === fileId));
  openConfirm('Eliminar archivo', usedIn.length ? `Este archivo es el arte de ${usedIn.length} post(s) (${usedIn.slice(0, 2).map(p => p.internalTitle).join(', ')}). Si lo borras, el cliente ya no lo verá.` : '¿Eliminar este archivo definitivamente?', async () => {
    try { await api('/api/uploads/' + encodeURIComponent(fileId), { method: 'DELETE' }); } catch (e) { /* ya no existía */ }
    c.folders.forEach(f => { f.files = (f.files || []).filter(x => x.id !== fileId); f.count = f.files.length; });
    usedIn.forEach(p => { p.assets = p.assets.filter(a => a.id !== fileId); });
    saveState(); renderContentManager(); showToast('Archivo eliminado', 'brand');
  });
}

// =============================================================== LLUVIA DE IDEAS (por marca)
const IDEA_STATES = [['nueva', 'Nuevas', 'lightbulb', 'bg-gray-100'], ['aprobada', 'Aprobadas', 'thumbs-up', 'bg-green-50'], ['parrilla', 'En parrilla', 'calendar-check', 'bg-brand-50'], ['descartada', 'Descartadas', 'x-circle', 'bg-gray-50']];
const IDEA_FORMATS = ['Reel / Snack 9:16', 'Post único / Imagen 4:5', 'Carrusel 4:5'];
let ideaShowDiscarded = false;

function pillarsOf(c) { return String(c.strategy?.pillars || '').split('\n').map(x => x.replace(/^[-•*\d.)\s]+/, '').trim()).filter(Boolean); }

function renderIdeas() {
  const root = document.getElementById('ideas-root'); if (!root) return;
  const c = getActiveClient(); if (!c) return noClient('ideas-root', 'Selecciona un cliente: cada marca tiene su propia lluvia de ideas.');
  c.ideas ||= [];
  c.ideas.forEach((i, n) => { i.id ||= 'i' + Date.now().toString(36) + n; i.status ||= 'nueva'; i.format ||= 'Reel / Snack 9:16'; });
  const pillars = pillarsOf(c);
  const cols = IDEA_STATES.filter(s => ideaShowDiscarded || s[0] !== 'descartada');
  root.innerHTML = `
    <div class="bg-white p-5 rounded-3xl border border-gray-200 shadow-sm mb-6">
      <div class="flex flex-wrap justify-between items-center gap-3 mb-4"><div><h2 class="text-xl font-black text-gray-900">Lluvia de ideas · ${esc(c.name)}</h2><p class="text-sm text-gray-500 font-bold">Ideas exclusivas de esta marca. Apruébalas y pásalas a la parrilla con un clic.</p></div>
        <div class="flex flex-wrap items-center gap-2">
          <label class="text-xs font-bold text-gray-500 flex items-center gap-2 mr-2"><input type="checkbox" ${ideaShowDiscarded ? 'checked' : ''} onchange="ideaShowDiscarded=this.checked; renderIdeas()" class="accent-brand-600"> Mostrar descartadas</label>
          <button onclick="shareIdeas('team')" class="text-xs font-black border rounded-xl px-3 py-2 hover:bg-gray-50"><i class="ph ph-users-three"></i> Compartir con el equipo</button>
          <button onclick="shareIdeas('client')" class="text-xs font-black bg-brand-600 text-white rounded-xl px-3 py-2"><i class="ph ph-share-network"></i> Compartir con el cliente</button>
        </div></div>
      <form class="grid grid-cols-1 md:grid-cols-[2fr_1fr_1fr_auto] gap-3" onsubmit="event.preventDefault(); addIdea(this)">
        <label class="sr-only" for="idea-title">Idea</label><input id="idea-title" name="title" required placeholder="Escribe una idea… (ej. 3 errores que frenan tus ventas)" class="px-4 py-3 text-sm font-bold border border-gray-300 rounded-xl">
        <label class="sr-only" for="idea-format">Formato</label><select id="idea-format" name="format" class="px-3 py-3 text-sm font-bold border border-gray-300 rounded-xl">${IDEA_FORMATS.map(f => `<option>${f}</option>`).join('')}</select>
        <label class="sr-only" for="idea-pilar">Pilar</label><select id="idea-pilar" name="pilar" class="px-3 py-3 text-sm font-bold border border-gray-300 rounded-xl"><option value="">Pilar…</option>${pillars.map(p => `<option>${esc(p)}</option>`).join('')}</select>
        <button class="bg-brand-600 hover:bg-brand-700 text-white px-5 py-3 rounded-xl text-sm font-black"><i class="ph ph-plus"></i> Agregar</button>
      </form>
      ${!pillars.length ? '<p class="text-xs font-bold text-amber-700 mt-3">Tip: define los pilares en Núcleo de Marca para clasificar las ideas.</p>' : ''}
    </div>
    <div class="grid grid-cols-1 md:grid-cols-${cols.length} gap-5 items-start">${cols.map(([st, label, icon, bg]) => {
      const list = c.ideas.filter(i => i.status === st);
      return `<section class="${bg} rounded-3xl p-4 border border-gray-200 min-h-[160px]" aria-labelledby="ic-${st}" ${st !== 'parrilla' ? `ondragover="event.preventDefault(); this.classList.add('ring-2','ring-brand-400')" ondragleave="this.classList.remove('ring-2','ring-brand-400')" ondrop="this.classList.remove('ring-2','ring-brand-400'); ideaDrop(event, '${st}')"` : ''}>
        <h3 id="ic-${st}" class="text-[11px] font-black text-gray-600 uppercase tracking-widest mb-3 flex items-center gap-2"><i class="ph ph-${icon}" aria-hidden="true"></i>${label}<span class="ml-auto bg-white rounded-full px-2 py-0.5">${list.length}</span></h3>
        <div class="space-y-3">${list.sort((a, b) => (b.votes || []).length - (a.votes || []).length).map(i => ideaCard(i, pillars)).join('') || '<p class="text-xs text-gray-400 font-bold text-center py-6">Vacío</p>'}</div></section>`;
    }).join('')}</div>`;
}

const IDEA_COLORS = { violeta: '#3f6a5f', amarillo: '#f3da5d', verde: '#4ade80', azul: '#60a5fa', rosa: '#f472b6', naranja: '#fb923c' };
function ideaCard(i, pillars) {
  const votes = i.votes || []; const cms = i.comments || [];
  return `<article class="bg-white rounded-2xl border border-gray-200 p-4 space-y-2 shadow-sm" style="border-top:5px solid ${IDEA_COLORS[i.color] || '#e5e7eb'}" draggable="true" ondragstart="event.dataTransfer.setData('text/idea', '${i.id}')">
    ${i.by && i.from === 'cliente' ? `<p class="text-[10px] font-black uppercase text-amber-700"><i class="ph ph-user"></i> Idea de ${esc(i.by)} (cliente)</p>` : i.by ? `<p class="text-[10px] font-bold text-gray-400">Por ${esc(i.by)}</p>` : ''}
    <label class="sr-only" for="it-${i.id}">Título</label><textarea id="it-${i.id}" rows="2" onchange="updateIdeaField('${i.id}','title',this.value)" class="w-full text-sm font-black text-gray-900 bg-transparent outline-none resize-none focus:bg-gray-50 rounded">${esc(i.title)}</textarea>
    <div class="flex flex-wrap gap-2">
      <label class="sr-only" for="if-${i.id}">Formato</label><select id="if-${i.id}" onchange="updateIdeaField('${i.id}','format',this.value)" class="text-[11px] font-bold bg-brand-50 text-brand-700 rounded-lg px-2 py-1 border-0">${IDEA_FORMATS.map(f => `<option ${f === i.format ? 'selected' : ''}>${f}</option>`).join('')}</select>
      <label class="sr-only" for="ip-${i.id}">Pilar</label><select id="ip-${i.id}" onchange="updateIdeaField('${i.id}','pilar',this.value)" class="text-[11px] font-bold bg-gray-100 rounded-lg px-2 py-1 border-0 max-w-[150px]"><option value="">Sin pilar</option>${[...new Set([...pillars, i.pilar].filter(Boolean))].map(p => `<option ${p === i.pilar ? 'selected' : ''}>${esc(p)}</option>`).join('')}</select>
    </div>
    <label class="sr-only" for="in-${i.id}">Notas</label><textarea id="in-${i.id}" rows="2" placeholder="Notas, referencias, links…" onchange="updateIdeaField('${i.id}','notes',this.value)" class="w-full text-xs text-gray-600 bg-gray-50 rounded-lg p-2 outline-none border border-transparent focus:border-gray-200">${esc(i.notes || '')}</textarea>
    ${votes.length || cms.length ? `<div class="flex flex-wrap gap-2 text-[11px] font-bold text-gray-500">${votes.length ? `<span title="${esc(votes.map(v => v.name).join(', '))}"><i class="ph-fill ph-thumbs-up text-brand-600"></i> ${votes.length} voto(s)</span>` : ''}${cms.length ? `<details class="w-full"><summary class="cursor-pointer"><i class="ph ph-chat-circle"></i> ${cms.length} comentario(s)</summary>${cms.map(c => `<p class="mt-1 rounded-lg px-2 py-1 ${c.from === 'cliente' ? 'bg-amber-50' : 'bg-gray-50'}"><b>${esc(c.author)}:</b> ${esc(c.text)}</p>`).join('')}</details>` : ''}</div>` : ''}
    <div class="flex flex-wrap gap-1.5 pt-1">
      ${i.status === 'nueva' ? `<button onclick="setIdeaStatus('${i.id}','aprobada')" class="text-[11px] font-black bg-green-600 text-white px-2.5 py-1.5 rounded-lg">Aprobar</button>` : ''}
      ${i.status !== 'parrilla' ? `<button onclick="ideaToPost('${i.id}')" class="text-[11px] font-black bg-brand-600 text-white px-2.5 py-1.5 rounded-lg"><i class="ph ph-calendar-plus"></i> A parrilla</button>` : `<button onclick="openIdeaPost('${i.id}')" class="text-[11px] font-black bg-brand-600 text-white px-2.5 py-1.5 rounded-lg">Ver post</button>`}
      ${i.status !== 'descartada' ? `<button onclick="setIdeaStatus('${i.id}','descartada')" class="text-[11px] font-black text-gray-500 px-2 py-1.5">Descartar</button>` : `<button onclick="setIdeaStatus('${i.id}','nueva')" class="text-[11px] font-black text-gray-600 px-2 py-1.5">Recuperar</button>`}
      <button onclick="deleteIdeaById('${i.id}')" class="ml-auto text-gray-300 hover:text-red-600 px-1" aria-label="Eliminar idea"><i class="ph ph-trash"></i></button>
    </div></article>`;
}

function addIdea(form) {
  const c = getActiveClient();
  c.ideas.unshift({ id: 'i' + Date.now().toString(36), title: form.title.value.trim(), format: form.format.value, pilar: form.pilar.value, notes: '', status: 'nueva', by: 'Agencia', from: 'equipo', createdAt: Date.now() });
  saveState(); renderIdeas(); document.getElementById('idea-title')?.focus();
}
function updateIdeaField(id, k, v) { const i = getActiveClient().ideas.find(x => x.id === id); if (i) { i[k] = v; saveState(); } }
function setIdeaStatus(id, s) { const i = getActiveClient().ideas.find(x => x.id === id); i.status = s; saveState(); renderIdeas(); }
function deleteIdeaById(id) { openConfirm('Eliminar idea', '¿Eliminar esta idea definitivamente?', () => { const c = getActiveClient(); c.ideas = c.ideas.filter(x => x.id !== id); saveState(); renderIdeas(); }); }
function ideaToPost(id) {
  const c = getActiveClient(); const i = c.ideas.find(x => x.id === id);
  const taken = new Set((c.parrilla || []).map(p => p.date));
  const d = new Date(); d.setDate(d.getDate() + 1);
  while (taken.has(d.toISOString().slice(0, 10))) d.setDate(d.getDate() + 1);
  const post = { id: 'p' + Date.now(), date: d.toISOString().slice(0, 10), time: '10:00', platform: 'Instagram', format: i.format, status: 'borrador', pilar: i.pilar || '', internalTitle: i.title, funnel: 'TOFU', copyOut: '', hashtags: '', references: i.notes || '', assets: [], fromIdea: i.id };
  c.parrilla.push(post); i.status = 'parrilla'; i.postId = post.id;
  saveState(); showToast(`Agregada a la parrilla el ${post.date}`, 'green'); renderIdeas();
}
function openIdeaPost(id) { const i = getActiveClient().ideas.find(x => x.id === id); switchView('parrilla'); setTimeout(() => openEditPost(i.postId), 100); }

function ideaDrop(ev, st) { const id = ev.dataTransfer.getData('text/idea'); if (!id) return; const i = getActiveClient().ideas.find(x => x.id === id); if (!i || i.status === st || i.status === 'parrilla') return; setIdeaStatus(id, st); }
async function shareIdeas(mode) {
  const c = getActiveClient();
  try {
    const share = await createShare('ideas', { mode }, `Lluvia de ideas · ${c.name}`, 90);
    showShareModal({ title: mode === 'team' ? 'Tablero de ideas para el equipo' : 'Tablero de ideas para el cliente', share,
      message: mode === 'team' ? `Equipo, este es el tablero de ideas de ${c.name}. Agreguen ideas, voten y comenten; arrastren para aprobar o descartar:` : `Hola, te compartimos el tablero de ideas de ${c.name}. Puedes agregar tus ideas, votar por las que más te gusten y comentar:`,
      note: mode === 'team' ? 'El equipo puede agregar, votar, comentar, aprobar y descartar ideas. Todo se ve en vivo aquí.' : 'El cliente puede agregar ideas, votar y comentar. No ve las ideas descartadas ni puede mover tarjetas.' });
  } catch (e) { showToast(e.message, 'red'); }
}
