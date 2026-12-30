/* gdocs.js — Documentos de Google Docs vinculados a una parrilla.
   El equipo escribe en Google Docs y la parrilla se mantiene al día:
   · Los posts nuevos del documento se crean en la parrilla.
   · Un cambio en el documento actualiza el post, campo por campo.
   · Si el mismo campo también se cambió en el panel, o el post ya está aprobado, no se pisa: queda "por revisar".
   · Nunca se borra un post porque falte en el documento, ni se toca uno publicado.
   Cada post recuerda de dónde vino en p.docSrc = { doc, key, idx, snap, pending, gone }. */
(function () {
  const RE_DOC = /docs\.google\.com\/document\/(?:u\/\d+\/)?d\/(e\/)?([a-zA-Z0-9_-]{20,})/;
  const FIELDS = { internalTitle: 'Título', pilar: 'Pilar', format: 'Formato', funnel: 'Etapa del embudo', networks: 'Redes', date: 'Fecha', time: 'Hora', copyOut: 'Copy', hashtags: 'Hashtags', references: 'Referencias', folder: 'Carpeta', finalLink: 'Link del arte', duration: 'Duración', notes: 'Notas', scriptData: 'Guion', carouselData: 'Carrusel',
    img_title: 'Título del arte', img_subtitle: 'Subtítulo', img_copyin: 'Copy in', img_features: 'Características', img_promo: 'Oferta', img_cta: 'CTA', img_details: 'Descripción gráfica' };
  // Campos con valor inicial propio: si el documento no los trae, se deja lo del panel
  const KEEP = new Set(['internalTitle', 'format', 'funnel', 'networks', 'date', 'time']);
  const EVERY = 90 * 1000;
  const mem = {}; // por documento: { at, busy, error, count } (no se guarda)

  const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
  const val = (v) => (v === undefined || v === null ? '' : v);
  const same = (a, b) => { const j = (v) => { v = val(v); if (Array.isArray(v)) return v.length ? JSON.stringify(v) : ''; return String(v).trim(); }; return j(a) === j(b); };
  const hash = (s) => { let h = 5381; for (const ch of s) h = ((h * 33) ^ ch.codePointAt(0)) >>> 0; return h.toString(36); };

  function parseUrl(url) {
    const m = String(url || '').match(RE_DOC); if (!m) return null;
    const tab = (String(url).match(/[?&#]tab=(t\.[a-z0-9]+)/i) || [])[1] || '';
    const base = `https://docs.google.com/document/d/${m[1] || ''}${m[2]}`;
    const q = tab ? `?tab=${tab}` : '';
    return { id: m[2] + (tab ? '#' + tab : ''), open: m[1] ? `${base}/pub` : `${base}/edit${q}`, embed: m[1] ? `${base}/pub?embedded=true` : `${base}/preview${q}` };
  }

  /** Clave estable de cada publicación del documento (por título; los repetidos se numeran). */
  function keyed(items) { const used = {}; return items.map((it, idx) => { const k = norm(it.internalTitle) || 'post'; used[k] = (used[k] || 0) + 1; return { it, idx, key: used[k] > 1 ? `${k} #${used[k]}` : k }; }); }

  /** Junta lo que trae el documento con la parrilla. No dibuja nada: devuelve el resumen de lo que cambió. */
  function merge(c, g, doc, items) {
    const out = { created: 0, updated: 0, pending: 0, gone: 0, changed: false };
    const touch = () => { out.changed = true; };
    const all = (c.parrilla ||= []);
    const mine = all.filter(p => p.docSrc?.doc === doc.id && p.gridId === g.id);
    const seen = new Set(doc.seen || []);
    items = keyed(items);
    const free = new Set(mine); const pair = new Map();
    const take = (x, p) => { pair.set(x, p); free.delete(p); };
    for (const x of items) { const p = [...free].find(q => q.docSrc.key === x.key); if (p) take(x, p); }
    // Título cambiado en el documento: se reconoce por el mismo copy, o por la misma posición si no hubo altas ni bajas
    for (const x of items) if (!pair.has(x) && !seen.has(x.key) && x.it.copyOut) { const p = [...free].find(q => same(q.docSrc.snap?.copyOut, x.it.copyOut)); if (p) take(x, p); }
    if (items.length === doc.count) for (const x of items) if (!pair.has(x) && !seen.has(x.key)) { const p = [...free].find(q => q.docSrc.idx === x.idx); if (p) take(x, p); }

    let order = Math.max(0, ...all.filter(p => p.gridId === g.id).map(p => p.gridOrder || 0));
    for (const x of items) {
      const { it, idx, key } = x; const p = pair.get(x);
      if (!p) {
        const id = `pd_${hash(doc.id + '|' + g.id + '|' + key)}`;
        if (seen.has(key) || all.some(q => q.id === id)) continue; // ya se importó antes y alguien lo quitó aquí
        const n = blankPost(''); n.id = id; n.date = ''; n.gridId = g.id; n.gridOrder = ++order;
        const snap = {};
        for (const f of Object.keys(FIELDS)) if (!same(it[f], '')) { n[f] = it[f]; snap[f] = it[f]; }
        n.dateTentative = !!n.date; n.platform = n.networks[0]; n.docSrc = { doc: doc.id, key, idx, snap };
        all.push(n); seen.add(key); out.created++; touch(); continue;
      }
      const src = p.docSrc; src.snap ||= {}; let upd = false;
      if (src.key !== key) { src.key = key; touch(); }
      seen.add(key);
      if (src.idx !== idx) { src.idx = idx; touch(); }
      if (src.gone) { delete src.gone; touch(); }
      if (p.status === 'publicado') continue;
      const locked = p.review?.status === 'aprobado' || ['aprobado', 'programado'].includes(p.status);
      const open = typeof EP !== 'undefined' && EP && EP.id === p.id;
      for (const f of Object.keys(FIELDS)) {
        const now = val(it[f]);
        if (KEEP.has(f) && same(now, '')) continue;
        if (same(now, src.snap[f])) { if (src.pending && f in src.pending) { delete src.pending[f]; touch(); } continue; } // el documento no cambió este campo
        if (same(now, p[f])) { src.snap[f] = now; if (src.pending) delete src.pending[f]; touch(); continue; }
        if (!locked && !open && same(p[f], src.snap[f])) { p[f] = now; src.snap[f] = now; if (f === 'date') p.dateTentative = true; if (f === 'networks') p.platform = now[0]; if (src.pending) delete src.pending[f]; upd = true; touch(); continue; }
        if (!src.pending || !(f in src.pending) || !same(src.pending[f], now)) { (src.pending ||= {})[f] = now; touch(); }
      }
      if (src.pending && !Object.keys(src.pending).length) delete src.pending;
      if (src.pending) out.pending++;
      if (upd) { p.updatedAt = Date.now(); out.updated++; }
    }
    for (const p of free) { out.gone++; if (!p.docSrc.gone) { p.docSrc.gone = true; touch(); } }
    const list = [...seen];
    if (doc.count !== items.length || list.length !== (doc.seen || []).length) { doc.count = items.length; doc.seen = list; touch(); }
    return out;
  }

  const gridBy = (gid) => { for (const c of state.clients) { const g = (c.grids || []).find(x => x.id === gid); if (g) return [c, g]; } return [null, null]; };
  const summary = (r) => [r.created && `${r.created} post(s) nuevos`, r.updated && `${r.updated} actualizado(s)`, r.pending && `${r.pending} por revisar`].filter(Boolean).join(', ');

  async function sync(gid, docId, quiet, pick) {
    let [c, g] = gridBy(gid); let doc = g?.docs?.find(d => d.id === docId); if (!doc) return;
    const m = (mem[docId] ||= {}); if (m.busy) return;
    m.busy = true; m.at = Date.now(); paint(gid);
    try {
      const r = await api('/api/import/gdoc?url=' + encodeURIComponent(doc.url));
      [c, g] = gridBy(gid); doc = g?.docs?.find(d => d.id === docId); if (!doc) return; // el estado pudo recargarse mientras tanto
      const items = DocImport.parseHtml(r.html, { ref: doc.addedAt });
      m.error = ''; m.count = items.length;
      if (doc.choose || pick) { // documento con muchas publicaciones (por ejemplo, todo el año): se elige cuáles van en esta parrilla
        if (r.title && r.title !== doc.title) { doc.title = r.title; saveState(); }
        if (pick || items.length > 12) { if (!quiet) { m.items = items; choose(gid, docId); } return; }
        delete doc.choose;
      }
      // Documento sin publicaciones reconocibles (vacío o a medio editar): no se marca nada como faltante
      const res = items.length ? merge(c, g, doc, items) : { changed: false };
      if (r.title && r.title !== doc.title) { doc.title = r.title; res.changed = true; }
      if (res.changed) { saveState(); m.dirty = true; }
      const s = summary(res);
      if (s && (!quiet || res.created || res.updated)) showToast(`Google Docs: ${s}`, 'green');
      else if (!quiet) showToast(items.length ? 'La parrilla ya está al día con el documento' : 'El documento abre bien, pero no reconocí publicaciones en él', items.length ? 'green' : 'brand');
    } catch (e) { m.error = e.message; if (!quiet) showToast(e.message, 'red'); }
    finally {
      m.busy = false;
      if (m.dirty && state.currentView === 'parrilla' && calView === 'grids' && !isEditing()) { m.dirty = false; renderParrilla(); } else paint(gid);
    }
  }
  function auto() {
    if (document.hidden || !Server.online || state.currentView !== 'parrilla' || calView !== 'grids' || Server.saving || Server.timer || isEditing()) return;
    const [, g] = gridBy(gridSel); if (!g) return;
    for (const d of g.docs || []) if (!mem[d.id]?.busy && Date.now() - (mem[d.id]?.at || 0) > EVERY) { sync(g.id, d.id, true); break; }
  }
  setInterval(auto, 5000);

  // ---------------------------------------------------------------- vista
  function rows(c, g) {
    const docs = g.docs || [];
    if (!docs.length) return '<p class="text-xs text-gray-500">Pega el link del documento donde escriben esta parrilla. Los posts se crean aquí y se actualizan cuando cambien el documento.</p>';
    return `<ul class="space-y-2">${docs.map(d => { const m = mem[d.id] || {}; const n = (c.parrilla || []).filter(p => p.gridId === g.id && p.docSrc?.doc === d.id).length;
      const st = d.choose && !m.busy && !m.error && m.count > 12 ? `<button onclick="GDocs.sync('${g.id}','${esc(d.id)}',false,true)" class="text-amber-700 underline">Trae ${m.count} publicaciones: elige cuáles van en esta parrilla</button>` : m.busy ? '<span class="text-brand-700">Revisando el documento…</span>' : m.error ? `<span class="text-red-700" role="alert">${esc(m.error)}</span>`
        : m.count === 0 ? '<span class="text-amber-700">Abre bien, pero no reconocí publicaciones. Puedes verlo aquí mismo o usar el formato de ejemplo.</span>'
        : `<span class="text-gray-500">${n} post(s) de este documento${m.at ? ` · revisado ${new Date(m.at).toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' })}` : ''}</span>`;
      const q = `'${g.id}','${esc(d.id)}'`;
      return `<li class="flex flex-wrap items-center gap-2 rounded-xl border border-gray-200 bg-white p-3">
        <i class="ph ph-file-doc text-xl text-brand-600 shrink-0"></i>
        <div class="min-w-0 flex-1 basis-52"><p class="text-sm font-black text-gray-900 truncate">${esc(d.title || 'Documento de Google')}</p><p class="text-[11px] font-bold">${st}</p></div>
        <button onclick="GDocs.view(${q})" class="h-8 text-xs font-black border rounded-lg px-2.5 hover:bg-gray-50"><i class="ph ph-eye"></i> Ver aquí</button>
        <a href="${esc(parseUrl(d.url)?.open || '#')}" target="_blank" rel="noopener" class="h-8 inline-flex items-center gap-1 text-xs font-black border rounded-lg px-2.5 hover:bg-gray-50"><i class="ph ph-pencil-simple"></i> Editar en Docs</a>
        <button onclick="GDocs.sync(${q})" ${m.busy ? 'disabled' : ''} class="h-8 text-xs font-black bg-brand-600 text-white rounded-lg px-2.5 disabled:opacity-50"><i class="ph ph-arrows-clockwise"></i> Traer cambios</button>
        <button onclick="GDocs.sync(${q},false,true)" ${m.busy ? 'disabled' : ''} class="h-8 text-xs font-black border rounded-lg px-2.5 hover:bg-gray-50"><i class="ph ph-list-checks"></i> Elegir posts</button>
        <button onclick="GDocs.unlink(${q})" class="h-8 w-8 text-gray-400 hover:text-red-600 rounded-lg" aria-label="Quitar documento" title="Quitar el link (los posts se conservan)"><i class="ph ph-x"></i></button></li>`; }).join('')}</ul>`;
  }
  function panel(c, g) {
    const pend = (c.parrilla || []).filter(p => p.gridId === g.id && p.docSrc?.pending);
    return `<section class="mt-4 pt-4 border-t" aria-labelledby="gd-h">
      <div class="flex flex-wrap items-center gap-2 mb-2"><h3 id="gd-h" class="text-xs font-black uppercase text-gray-900">Documentos de Google Docs</h3>
        <button onclick="GDocs.format()" class="ml-auto text-[11px] font-bold text-brand-700 underline">Ver formato de ejemplo</button></div>
      <div id="gd-rows">${rows(c, g)}</div>
      ${pend.length ? `<div class="mt-2 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 p-3 flex flex-wrap items-center gap-2 text-xs font-bold"><i class="ph ph-warning text-lg"></i><span class="flex-1 min-w-[12rem]">${pend.length} post(s) cambiaron en el documento y no se tocaron, porque ya estaban aprobados o alguien los editó aquí.</span><button onclick="GDocs.review('${g.id}')" class="bg-white border border-amber-300 rounded-lg px-3 py-1.5 font-black">Revisar cambios</button></div>` : ''}
      <form class="flex flex-wrap gap-2 mt-2" onsubmit="event.preventDefault(); GDocs.link('${g.id}', this.url.value) && this.reset()">
        <label class="sr-only" for="gd-url">Link del documento de Google Docs</label>
        <input id="gd-url" name="url" required placeholder="https://docs.google.com/document/d/…" class="flex-1 min-w-[14rem] text-sm border rounded-xl px-3 py-2 bg-gray-50">
        <button class="text-xs font-black border border-brand-200 text-brand-700 rounded-xl px-4 hover:bg-brand-50 min-h-[2.25rem]"><i class="ph ph-link"></i> Agregar link</button></form>
      <p class="text-[11px] text-gray-500 mt-1.5">En Google Docs: <b>Compartir → Cualquier persona con el enlace → Lector</b>. Mientras tengas la parrilla abierta se revisa solo cada minuto y medio.</p></section>`;
  }
  function paint(gid) { const el = document.getElementById('gd-rows'); const [c, g] = gridBy(gid); if (el && g && gridSel === gid) el.innerHTML = rows(c, g); }

  function link(gid, url) {
    const [, g] = gridBy(gid); const u = parseUrl(url); if (!g) return false;
    if (!u) { showToast(/docs\.google\.com\/spreadsheets/.test(url) ? 'Ese link es de una hoja de cálculo. Por ahora funcionan los documentos de Google Docs.' : 'Pega el link de un documento de Google Docs (docs.google.com/document/d/…)', 'red'); return false; }
    if ((g.docs ||= []).some(d => d.id === u.id)) { showToast('Ese documento ya está en esta parrilla', 'brand'); return false; }
    g.docs.push({ id: u.id, url: u.open, title: '', addedAt: Date.now(), choose: true }); saveState(); paint(gid); sync(gid, u.id);
    return true;
  }
  function choose(gid, id) {
    const [c, g] = gridBy(gid); const d = g?.docs?.find(x => x.id === id); const items = mem[id]?.items; if (!d || !items) return;
    if (!items.length) return showToast('El documento abre bien, pero no reconocí publicaciones en él', 'brand');
    const here = new Set((c.parrilla || []).filter(p => p.gridId === gid && p.docSrc?.doc === id).map(p => p.docSrc.key));
    const secs = []; keyed(items).forEach(x => { const n = x.it._sec || 'Antes del primer calendario'; let s = secs.find(y => y.n === n); if (!s) secs.push(s = { n, list: [] }); s.list.push(x); });
    const pre = here.size ? '' : secs[secs.length - 1].n; // de entrada, el mes más reciente
    dialog('Elige las publicaciones de esta parrilla', `<form class="flex flex-col min-h-0" onsubmit="event.preventDefault(); GDocs.chosen('${gid}','${esc(id)}',this)">
      <div class="p-5 overflow-y-auto space-y-4"><p class="text-sm text-gray-600">Reconocí <b>${items.length} publicaciones</b> en el documento. Marca las que van aquí; las demás no se importan y puedes traerlas después con <b>Elegir posts</b>. Lo nuevo que escriban en el documento sí llega solo.${items.loose ? ` Además hay ${items.loose} guion(es) sueltos sin ficha, que no se importan.` : ''}</p>
      ${secs.map((s, i) => `<fieldset class="rounded-2xl border p-3"><legend class="px-1"><label class="flex items-center gap-2 text-sm font-black"><input type="checkbox" class="accent-brand-600" ${s.n === pre ? 'checked' : ''} onchange="this.closest('fieldset').querySelectorAll('input[name=k]:not(:disabled)').forEach(x=>{x.checked=this.checked})"> ${esc(s.n)} (${s.list.length})</label></legend>
        ${s.list.map(({ it, key }) => { const on = here.has(key); return `<label class="flex items-center gap-2 py-1 text-sm ${on ? 'text-gray-400' : ''}"><input type="checkbox" name="k" value="${esc(key)}" class="accent-brand-600 shrink-0" ${on ? 'checked disabled' : s.n === pre ? 'checked' : ''}><span class="flex-1 min-w-0 truncate">${esc(it.internalTitle)}</span><span class="text-[11px] font-bold text-gray-500 shrink-0">${on ? 'Ya está' : `${it.date ? esc(it.date) + ' · ' : ''}${esc(String(it.format || '').split(' ')[0])}`}</span></label>`; }).join('')}</fieldset>`).join('')}</div>
      <div class="px-5 py-3 border-t bg-gray-50 flex justify-end"><button class="text-sm font-black bg-brand-600 text-white rounded-xl px-5 py-2.5">Traer las marcadas</button></div></form>`);
  }
  function chosen(gid, id, form) {
    const [c, g] = gridBy(gid); const doc = g?.docs?.find(x => x.id === id); const items = mem[id]?.items; if (!doc || !items) return;
    const want = new Set([...form.querySelectorAll('input[name=k]:checked')].map(x => x.value));
    if (!want.size) return showToast('Marca al menos una publicación', 'red');
    const seen = new Set(doc.seen || []); for (const { key } of keyed(items)) if (want.has(key)) seen.delete(key); else seen.add(key);
    doc.seen = [...seen]; delete doc.choose; delete mem[id].items; doc.count ??= -1;
    const res = merge(c, g, doc, items); saveState();
    document.getElementById('dialog-container').innerHTML = ''; renderParrilla(); showToast(`Google Docs: ${summary(res) || 'sin cambios'}`, 'green');
  }
  function unlink(gid, id) {
    openConfirm('Quitar documento', 'Los posts se conservan en la parrilla, pero dejan de actualizarse con este documento. ¿Continuar?', () => {
      const [c, g] = gridBy(gid); if (!g) return; g.docs = (g.docs || []).filter(d => d.id !== id);
      (c.parrilla || []).forEach(p => { if (p.gridId === gid && p.docSrc?.doc === id) delete p.docSrc; });
      delete mem[id]; saveState(); renderParrilla();
    });
  }
  const dialog = (title, body, foot = '', wide = 'max-w-3xl') => { const box = document.getElementById('dialog-container');
    box.innerHTML = `<div class="fixed inset-0 glass-overlay flex items-center justify-center z-[160] p-2 md:p-4" onclick="if(event.target===this) this.parentElement.innerHTML=''"><div class="bg-white rounded-3xl shadow-2xl w-full ${wide} overflow-hidden flex flex-col max-h-[94vh]" role="dialog" aria-modal="true" aria-labelledby="gdd-t">
      <div class="px-5 py-4 border-b bg-gray-50 flex items-center gap-3"><h3 id="gdd-t" class="font-black text-lg truncate flex-1">${title}</h3>${foot}<button onclick="document.getElementById('dialog-container').innerHTML=''" aria-label="Cerrar" class="text-gray-500 text-xl"><i class="ph ph-x"></i></button></div>${body}</div></div>`; };
  function view(gid, id) {
    const [, g] = gridBy(gid); const d = g?.docs?.find(x => x.id === id); const u = d && parseUrl(d.url); if (!u) return;
    dialog(esc(d.title || 'Documento de Google'), `<iframe src="${esc(u.embed)}" title="Documento de Google Docs" class="w-full h-[78vh] bg-gray-100" referrerpolicy="no-referrer"></iframe>`,
      `<a href="${esc(u.open)}" target="_blank" rel="noopener" class="text-xs font-black bg-brand-600 text-white rounded-xl px-3 py-2 whitespace-nowrap"><i class="ph ph-pencil-simple"></i> Editar en Docs</a>`, 'max-w-5xl');
  }

  const show = (v) => { v = val(v); if (!Array.isArray(v)) return esc(v) || '<i class="text-gray-400">vacío</i>'; return v.map(x => esc(typeof x === 'string' ? x : [x.txt, x.copy, x.vis, x.fol].filter(Boolean).join(' · '))).join('<br>') || '<i class="text-gray-400">vacío</i>'; };
  function review(gid) {
    const [c, g] = gridBy(gid); if (!g) return;
    const list = (c.parrilla || []).filter(p => p.gridId === gid && p.docSrc?.pending);
    if (!list.length) { document.getElementById('dialog-container').innerHTML = ''; renderParrilla(); return; }
    dialog('Cambios del documento por revisar', `<div class="p-5 overflow-y-auto space-y-4">${list.map(p => { const ok = p.review?.status === 'aprobado' || ['aprobado', 'programado'].includes(p.status);
      return `<article class="rounded-2xl border p-4"><p class="font-black text-gray-900">${esc(p.internalTitle || 'Sin título')}</p>
        ${ok ? '<p class="text-xs font-bold text-amber-800 mt-1">Este post ya está aprobado. Si usas lo del documento, vuelve a Borrador y hay que aprobarlo otra vez.</p>' : '<p class="text-xs text-gray-500 mt-1">Este post también se editó en el panel.</p>'}
        ${Object.entries(p.docSrc.pending).map(([f, v]) => `<div class="mt-3"><p class="text-[11px] font-black uppercase text-gray-500">${FIELDS[f] || esc(f)}</p><div class="grid sm:grid-cols-2 gap-2 mt-1 text-xs"><div class="rounded-xl bg-gray-50 border p-2.5 whitespace-pre-wrap break-words"><b class="block text-gray-500 mb-1">En el panel</b>${show(p[f])}</div><div class="rounded-xl bg-brand-50 border border-brand-200 p-2.5 whitespace-pre-wrap break-words"><b class="block text-brand-700 mb-1">En el documento</b>${show(v)}</div></div></div>`).join('')}
        <div class="flex flex-wrap justify-end gap-2 mt-3"><button onclick="GDocs.resolve('${gid}','${p.id}',false)" class="text-xs font-black border rounded-xl px-4 py-2">Dejar lo del panel</button><button onclick="GDocs.resolve('${gid}','${p.id}',true)" class="text-xs font-black bg-brand-600 text-white rounded-xl px-4 py-2">Usar lo del documento</button></div></article>`; }).join('')}</div>`);
  }
  function resolve(gid, id, useDoc) {
    const [c] = gridBy(gid); const p = c?.parrilla.find(x => x.id === id); const pend = p?.docSrc?.pending; if (!pend) return review(gid);
    for (const [f, v] of Object.entries(pend)) { p.docSrc.snap[f] = v; if (useDoc) { p[f] = v; if (f === 'date') p.dateTentative = true; if (f === 'networks') p.platform = v[0]; } }
    delete p.docSrc.pending;
    if (useDoc) { p.updatedAt = Date.now(); if (['aprobado', 'programado'].includes(p.status) || p.review?.status === 'aprobado') { p.status = 'borrador'; delete p.review; } }
    saveState(); review(gid);
  }

  const SAMPLE = [['Título', 'Las mejores ideas nacen cuando las mentes se unen'], ['Fecha', '15 de enero'], ['Redes', 'Instagram, Facebook'], ['Tipo', 'Carrusel'], ['Pilar', 'Consultoría'], ['Etapa', 'TOFU'], ['Copy out', 'Texto de la publicación'], ['Hashtags', '#GrupoNuwek'], ['Referencias', 'Links de referencia'], ['Notas', 'Indicaciones para el equipo']];
  function format() {
    dialog('Formato que reconoce el panel', `<div class="p-5 overflow-y-auto space-y-4 text-sm text-gray-700">
      <p>Una tabla por publicación, con la etiqueta a la izquierda y el contenido a la derecha. No necesitas llenar todas las filas.</p>
      <table id="gd-sample" class="w-full border-collapse text-xs" border="1">${SAMPLE.map(([k, v]) => `<tr><td class="border p-2 font-black w-1/4">${k}</td><td class="border p-2">${v}</td></tr>`).join('')}</table>
      <button onclick="GDocs.copySample(this)" class="text-xs font-black bg-brand-600 text-white rounded-xl px-4 py-2"><i class="ph ph-copy"></i> Copiar tabla para pegar en Docs</button>
      <p class="text-xs">También funciona: una sola tabla con una fila por publicación y esas etiquetas como encabezado, o texto corrido como <b>Título: …</b>, <b>Copy: …</b>, <b>Fecha: …</b>. Debajo de cada ficha puedes poner la tabla del guion (#, Guión, Descripción gráfica, Foleys) o la del carrusel.</p></div>`);
  }
  async function copySample(btn) {
    const el = document.getElementById('gd-sample');
    try { const html = `<table border="1">${SAMPLE.map(([k, v]) => `<tr><td><b>${k}</b></td><td>${v}</td></tr>`).join('')}</table>`;
      await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([el.innerText], { type: 'text/plain' }) })]); }
    catch { const r = document.createRange(); r.selectNode(el); const s = getSelection(); s.removeAllRanges(); s.addRange(r); document.execCommand('copy'); s.removeAllRanges(); }
    btn.innerHTML = '<i class="ph ph-check"></i> Copiada';
  }
  /** Etiqueta para la tarjeta del post. */
  const badge = (p) => !p.docSrc ? '' : p.docSrc.pending ? '<span class="text-[10px] font-black text-amber-700 bg-amber-50 border border-amber-200 rounded px-1.5 py-0.5">Cambió en Docs</span>' : p.docSrc.gone ? '<span class="text-[10px] font-black text-gray-500 bg-gray-50 border rounded px-1.5 py-0.5" title="Esta publicación ya no aparece en el documento">Ya no está en Docs</span>' : '<i class="ph ph-file-doc text-brand-600" title="Viene de Google Docs"></i>';
  /** Link al documento de un post, para el editor. */
  function openUrl(c, p) { const d = p.docSrc && (c.grids || []).flatMap(g => g.docs || []).find(x => x.id === p.docSrc.doc); return d ? parseUrl(d.url)?.open || '' : ''; }

  window.GDocs = { parseUrl, merge, sync, choose, chosen, link, unlink, view, review, resolve, format, copySample, panel, badge, openUrl };
})();
