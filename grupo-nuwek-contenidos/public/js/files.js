/* files.js — Subida de archivos (artes, assets) y su uso en los posts. */

const MAX_MB = 400;
const isImage = (a) => /^image\//.test(a.type || '') || /\.(jpe?g|png|gif|webp|avif)$/i.test(a.url || '');
const isVideo = (a) => /^video\//.test(a.type || '') || /\.(mp4|mov|webm|m4v)$/i.test(a.url || '');
const kb = (n) => n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB';

/** Sube el archivo y luego sus versiones ligeras (miniatura / web / portada del video). */
async function uploadFile(file, opts = {}) {
  file = await Uploader.prepare(file);
  const d = await uploadRaw(file, opts);
  if (window.MediaOpt && (/^image\//.test(d.type || '') || /^video\//.test(d.type || ''))) {
    const v = await MediaOpt.make(file, d.type, d.id, (b, name, q) => uploadRaw(b, { clientId: opts.clientId, name, q }), file.name);
    Object.assign(d, v);
  }
  return d;
}
function uploadRaw(file, { clientId, onProgress, name, q } = {}) {
  name = name || file.name;
  return new Promise((resolve, reject) => {
    if (!Server.online) return reject(new Error('Sin conexión con el servidor. Revisa que la ventana negra de Grupo Nuwek esté abierta y recarga la página (F5).'));
    if (file.size > MAX_MB * 1048576) return reject(new Error(`${name} pesa más de ${MAX_MB} MB.`));
    const url = `/api/uploads?clientId=${encodeURIComponent(clientId || '')}&name=${encodeURIComponent(name)}${q ? `&variantOf=${encodeURIComponent(q.variantOf)}&kind=${encodeURIComponent(q.kind)}` : ''}`;
    Uploader.send(url, file, { type: Uploader.typeOf(file, name), onProgress }).then(resolve, (e) => {
      if (e.status === 401) { showLogin(); return reject(new Error('Sesión expirada')); }
      reject(new Error(`${e.message} (${name})`));
    });
  });
}

/** Sube varios archivos mostrando una barra de progreso. Devuelve los que sí subieron. */
async function uploadMany(files, clientId, label = '', keepIndex = false) {
  // Sube de 3 en 3 (más rápido con carpetas completas) y conserva el orden original
  const list = [...files]; if (!list.length) return [];
  const bar = document.createElement('div');
  bar.className = 'fixed bottom-6 left-1/2 -translate-x-1/2 z-[300] bg-brand-600 text-white rounded-2xl shadow-2xl px-5 py-4 w-[min(420px,calc(100%-32px))]';
  bar.setAttribute('role', 'status');
  document.body.appendChild(bar);
  const out = new Array(list.length); const prog = new Array(list.length).fill(0); let done = 0; let current = list[0].name;
  const paint = () => { const p = prog.reduce((a, b) => a + b, 0) / list.length; bar.innerHTML = `<p class="text-xs font-black mb-2 truncate">${label ? esc(label) + ' · ' : ''}Subiendo ${Math.min(done + 1, list.length)} de ${list.length}: ${esc(current)}</p><div class="h-2 bg-gray-700 rounded-full overflow-hidden"><div class="h-full bg-brand-400 transition-all" style="width:${Math.round(p * 100)}%"></div></div>`; };
  paint();
  let next = 0;
  const worker = async () => {
    while (next < list.length) {
      const i = next++; const f = list[i]; current = f.name; paint();
      try { out[i] = await uploadFile(f, { clientId, onProgress: (x) => { prog[i] = x; paint(); } }); }
      catch (e) { if (!Server.online) { if (!uploadMany.warned) { uploadMany.warned = 1; showToast(e.message, 'red'); setTimeout(() => uploadMany.warned = 0, 3000); } } else showToast(`${f.name}: ${e.message}`, 'red'); }
      prog[i] = 1; done++; paint();
    }
  };
  await Promise.all([worker(), worker(), worker()]);
  bar.remove();
  const ok = out.filter(Boolean);
  if (ok.length) showToast(`${ok.length} archivo(s) subido(s)`, 'green');
  return keepIndex ? out : ok;
}

const toAsset = (u) => { const a = { id: u.id, name: u.name, type: u.type, size: u.size, url: u.url, publicUrl: u.publicUrl, at: u.at || Date.now() }; for (const k of ['thumb', 'web', 'poster']) if (u[k]) a[k] = u[k]; return a; };

function assetPreview(a, cls = 'w-full h-full object-cover', cover = null) {
  // Miniatura ligera (no el original de varios MB): así la lista, el calendario y las carpetas no se traban
  if (isImage(a)) return `<img src="${esc(a.thumb || a.web || a.url)}" alt="${esc(a.name || '')}" class="${cls}" loading="lazy" decoding="async">`;
  const vp = isVideo(a) ? (cover?.thumb || cover?.web || cover?.url || a.thumb || a.poster) : '';
  if (isVideo(a)) return vp ? `<span class="relative block w-full h-full"><img src="${esc(vp)}" alt="" class="${cls}" loading="lazy" decoding="async"><i class="ph-fill ph-play-circle absolute inset-0 m-auto w-fit h-fit text-white/90 text-2xl drop-shadow"></i></span>` : `<video src="${esc(a.url)}#t=0.5" class="${cls}" muted preload="metadata"></video>`;
  return `<div class="w-full h-full flex flex-col items-center justify-center text-gray-400 text-[10px] font-bold p-1 text-center"><i class="ph ph-file text-2xl"></i>${esc((a.name || '').split('.').pop().toUpperCase())}</div>`;
}

/** Miniatura del primer arte del post (para la tabla de parrilla). */
function assetThumb(p) {
  const a = (p.assets || [])[0];
  if (!a) return `<div class="w-12 h-12 rounded-lg bg-gray-100 border border-dashed border-gray-300 shrink-0 flex items-center justify-center text-gray-300" title="Sin arte cargado"><i class="ph ph-image"></i></div>`;
  return `<div class="w-12 h-12 rounded-lg overflow-hidden bg-gray-900 shrink-0 relative" title="${(p.assets || []).length} archivo(s)">${assetPreview(a, undefined, p.cover)}${(p.assets || []).length > 1 ? `<span class="absolute bottom-0 right-0 bg-black/70 text-white text-[9px] font-black px-1 rounded-tl">${p.assets.length}</span>` : ''}</div>`;
}

/** Etiqueta del estado de revisión del cliente. */
function reviewBadge(p) {
  const r = p.review;
  if (!r) return '';
  if (r.status === 'aprobado') return `<div class="mt-1.5"><span class="inline-flex items-center gap-1 text-[10px] font-black px-2 py-0.5 rounded border bg-green-50 text-green-700 border-green-200" title="Aprobado por ${esc(r.by || 'el cliente')}"><i class="ph ph-user-check"></i>Cliente aprobó</span></div>`;
  if (r.status === 'ajuste') return `<div class="mt-1.5"><span class="inline-flex items-center gap-1 text-[10px] font-black px-2 py-0.5 rounded border bg-amber-50 text-amber-700 border-amber-200" title="${esc(r.by || 'Cliente')}"><i class="ph ph-pencil-simple"></i>Cliente pidió cambios</span></div>`;
  if (r.sentAt) return `<div class="mt-1.5"><span class="inline-flex items-center gap-1 text-[10px] font-black px-2 py-0.5 rounded border bg-brand-50 text-brand-700 border-brand-200" title="Enviado ${ago(r.sentAt)}"><i class="ph ph-hourglass"></i>Esperando cliente</span></div>`;
  return '';
}

// ---------- arte del post (editor)
function renderPostAssets() {
  const box = document.getElementById('post-assets'); if (!box) return;
  const list = window.__postAssets || [];
  box.innerHTML = list.length ? list.map((a, i) => `
    <figure class="relative w-28 h-28 rounded-xl overflow-hidden bg-black border border-gray-700 group">
      ${assetPreview(a)}
      <figcaption class="absolute inset-x-0 bottom-0 bg-black/70 text-[9px] text-gray-200 font-bold px-1.5 py-1 truncate">${i + 1}. ${esc(a.name || '')}</figcaption>
      <div class="absolute top-1 right-1 flex gap-1 opacity-100 md:opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
        ${i > 0 ? `<button type="button" onclick="movePostAsset(${i},-1)" class="w-6 h-6 rounded bg-white/90 text-gray-900 text-xs" aria-label="Mover a la izquierda"><i class="ph ph-caret-left"></i></button>` : ''}
        <button type="button" onclick="removePostAsset(${i})" class="w-6 h-6 rounded bg-red-600 text-white text-xs" aria-label="Quitar ${esc(a.name || 'archivo')}"><i class="ph ph-x"></i></button>
      </div>
    </figure>`).join('') + '<p class="text-[11px] text-gray-400 font-bold w-full">El orden es el que verá el cliente (carrusel).</p>'
    : '<p class="text-sm text-gray-500 font-bold w-full text-center">Arrastra aquí la imagen, carrusel o video final (o usa "Subir arte").</p>';
}
async function addPostAssets(files) {
  const c = getActiveClient();
  const up = await uploadMany(files, c?.id);
  window.__postAssets = [...(window.__postAssets || []), ...up.map(toAsset)];
  if (typeof EP !== 'undefined' && EP) EP.assets = window.__postAssets;
  // También se guardan en la carpeta "Artes finales" del Content Manager
  if (c && up.length) {
    c.folders ||= [];
    let f = c.folders.find(x => x.name === 'Artes finales');
    if (!f) { f = { id: 'f' + Date.now(), name: 'Artes finales', date: new Date().toLocaleDateString('es-MX', { day: 'numeric', month: 'short' }), files: [] }; c.folders.push(f); }
    f.files ||= []; f.files.push(...up.map(toAsset)); f.count = f.files.length;
    saveState();
  }
  renderPostAssets();
}
function removePostAsset(i) { window.__postAssets.splice(i, 1); if (typeof EP !== 'undefined' && EP) { EP.assets = window.__postAssets; epDirty = true; refreshPreview(); } renderPostAssets(); }
function movePostAsset(i, d) { const l = window.__postAssets; [l[i], l[i + d]] = [l[i + d], l[i]]; if (typeof EP !== 'undefined' && EP) { epDirty = true; refreshPreview(); } renderPostAssets(); }

function pickFromContentManager() {
  const c = getActiveClient();
  const files = (c?.folders || []).flatMap(f => (f.files || []).map(x => ({ ...x, folder: typeof folderLabel === 'function' ? folderLabel(c, f) : f.name })));
  const el = document.createElement('div');
  el.className = 'fixed inset-0 glass-overlay z-[160] flex items-center justify-center p-4';
  el.onclick = (e) => { if (e.target === el) el.remove(); };
  el.innerHTML = `<div class="bg-white rounded-3xl w-full max-w-3xl max-h-[85vh] flex flex-col overflow-hidden" role="dialog" aria-modal="true" aria-labelledby="pick-t">
    <div class="px-6 py-4 border-b flex justify-between items-center"><h3 id="pick-t" class="font-black text-lg">Elegir del Content Manager</h3><button class="text-gray-400 hover:text-gray-900" aria-label="Cerrar" onclick="this.closest('.fixed').remove()"><i class="ph ph-x text-lg"></i></button></div>
    <div class="p-6 overflow-y-auto grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-3">${files.length ? files.map((f, i) => `
      <label class="cursor-pointer rounded-xl border-2 border-transparent has-[:checked]:border-brand-500 overflow-hidden bg-gray-100 block">
        <input type="checkbox" class="sr-only pick-cb" value="${i}"><div class="aspect-square bg-gray-900">${assetPreview(f)}</div>
        <span class="block text-[10px] font-bold p-1.5 truncate">${esc(f.name)}<span class="block text-gray-400">${esc(f.folder)}</span></span></label>`).join('') : '<p class="col-span-full text-center text-gray-400 font-bold py-10">No hay archivos todavía. Súbelos en Content Manager o con "Subir arte".</p>'}</div>
    <div class="px-6 py-4 border-t flex justify-end gap-3"><button class="px-5 py-2.5 rounded-xl border font-bold text-sm" onclick="this.closest('.fixed').remove()">Cancelar</button><button id="pick-ok" class="px-5 py-2.5 rounded-xl bg-brand-600 text-white font-black text-sm">Usar seleccionados</button></div></div>`;
  document.body.appendChild(el);
  el.querySelector('#pick-ok').onclick = () => {
    const chosen = [...el.querySelectorAll('.pick-cb:checked')].map(cb => files[Number(cb.value)]);
    window.__postAssets = [...(window.__postAssets || []), ...chosen.map(({ folder, ...a }) => a)];
    if (typeof EP !== 'undefined' && EP) { EP.assets = window.__postAssets; epDirty = true; refreshPreview(); }
    renderPostAssets(); el.remove();
  };
}

// ---------------------------------------------------------------- optimizar artes que ya existían
// Crea en segundo plano (sin estorbar) las versiones ligeras de los archivos subidos antes de la v1.8.
const sleepMs = (ms) => new Promise(r => setTimeout(r, ms));
function optFailed(id, mark) { // recuerda por 7 días los archivos que este navegador no pudo optimizar
  try {
    const m = JSON.parse(localStorage.getItem('nuwek-opt-failed') || '{}'); const now = Date.now();
    if (mark) { m[id] = now; localStorage.setItem('nuwek-opt-failed', JSON.stringify(m)); return true; }
    return m[id] && now - m[id] < 7 * 864e5;
  } catch { return false; }
}
async function optimizeExistingMedia() {
  if (optimizeExistingMedia.running || !Server.online || !window.MediaOpt) return;
  optimizeExistingMedia.running = true;
  try {
    const seen = new Map();
    const visit = (a) => {
      if (!a || !a.url || a.thumb || !/^\/files\/f_/.test(a.url) || !(isImage(a) || isVideo(a))) return;
      const key = a.id || a.url; if (!seen.has(key)) seen.set(key, []); seen.get(key).push(a);
    };
    for (const c of state.clients || []) {
      (c.folders || []).forEach(f => (f.files || []).forEach(visit));
      (c.parrilla || []).forEach(p => { (p.assets || []).forEach(visit); (p.artVersions || []).forEach(v => (v.assets || []).forEach(visit)); visit(p.cover); });
    }
    let done = 0;
    for (const [, list] of seen) {
      while (isEditing() || document.hidden || Server.saving) await sleepMs(4000); // espera a que no estés trabajando
      const a = list[0];
      const id = a.id || (a.url.match(/\/files\/(f_[a-zA-Z0-9]+)/) || [])[1]; if (!id) continue;
      try {
        let v = await api(`/api/uploads/${encodeURIComponent(id)}/variants`).catch(() => ({}));
        if (!v.thumb) {
          if ((a.size || 0) > (isVideo(a) ? 120 : 60) * 1048576) continue;
          if (optFailed(id)) continue; // ya se intentó hace poco y este navegador no pudo leerlo
          const blob = await (await fetch(a.url)).blob();
          v = await MediaOpt.make(blob, a.type || blob.type, id, (b, name, q) => uploadRaw(b, { clientId: state.activeClientId, name, q }), a.name || 'arte');
        }
        if (!v.thumb) optFailed(id, true);
        if (v.thumb) { list.forEach(o => { for (const k of ['thumb', 'web', 'poster']) if (v[k]) o[k] = v[k]; }); done++; if (done % 8 === 0) saveState(); }
      } catch (e) { /* se reintenta la próxima vez */ }
      await sleepMs(250);
    }
    if (done) { saveState(); console.info(`[Nuwek] ${done} archivo(s) optimizados`); }
  } finally { optimizeExistingMedia.running = false; }
}
setTimeout(() => { try { optimizeExistingMedia(); } catch (e) { /* */ } }, 8000);
