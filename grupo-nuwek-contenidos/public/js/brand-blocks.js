/* brand-blocks.js — Bloques visuales para el Núcleo de Marca: además de texto, cuadros (tarjetas),
   tablas, diagramas (flujo, embudo, pirámide, mapa mental), paleta de colores, imágenes y listas.
   Se guardan en c.brandBlocks[seccion] = [ {id, type, ...} ]. También hay secciones propias. */

const BB_TYPES = [
  ['text', 'Texto', 'text-aa'], ['cards', 'Cuadros', 'squares-four'], ['table', 'Tabla', 'table'],
  ['diagram', 'Diagrama', 'flow-arrow'], ['palette', 'Paleta de colores', 'palette'], ['image', 'Imagen', 'image'], ['checklist', 'Lista', 'list-checks'],
];
const BB_DIAGRAMS = [['flow', 'Flujo (paso a paso)'], ['funnel', 'Embudo'], ['pyramid', 'Pirámide'], ['mind', 'Mapa mental'], ['cycle', 'Ciclo']];
const BB_TONES = ['#fbf3c9', '#dfe9e5', '#f2f2f2', '#fde7c2', '#f3da5d', '#ffffff'];
let bbTimer = null;

const bbList = (c, sec) => ((c.brandBlocks ||= {})[sec] ||= []);
const bbFind = (c, sec, id) => bbList(c, sec).find(b => b.id === id);
function bbSave(rerender) {
  clearTimeout(bbTimer);
  const st = document.getElementById('brand-save'); if (st) st.textContent = 'Guardando…';
  bbTimer = setTimeout(() => { saveState(); if (st) st.textContent = '✓ Guardado'; }, 500);
  if (rerender) renderBrandView();
}
function bbAdd(sec, type) {
  const c = getActiveClient(); const id = 'b' + Date.now().toString(36);
  const base = { id, type, title: '' };
  const init = {
    text: { text: '' },
    cards: { cards: [{ title: 'Título', body: 'Descripción', tone: BB_TONES[0] }, { title: 'Título', body: 'Descripción', tone: BB_TONES[1] }, { title: 'Título', body: 'Descripción', tone: BB_TONES[2] }] },
    table: { rows: [['Columna 1', 'Columna 2', 'Columna 3'], ['', '', ''], ['', '', '']] },
    diagram: { kind: 'flow', items: 'Descubre\nConsidera\nCotiza\nCompra', center: 'Marca' },
    palette: { colors: [{ hex: '#223c36', name: 'Principal' }, { hex: '#f3da5d', name: 'Acento' }, { hex: '#000000', name: 'Texto' }] },
    image: { url: '', caption: '' },
    checklist: { items: [{ t: 'Usar el logo en versión blanca sobre fondos oscuros', ok: false }] },
  }[type];
  bbList(c, sec).push({ ...base, ...init });
  bbSave(true);
  setTimeout(() => document.getElementById('bb-' + id)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 60);
}
function bbDel(sec, id) { const c = getActiveClient(); c.brandBlocks[sec] = bbList(c, sec).filter(b => b.id !== id); bbSave(true); }
function bbMove(sec, id, d) { const l = bbList(getActiveClient(), sec); const i = l.findIndex(b => b.id === id); const j = i + d; if (j < 0 || j >= l.length) return; [l[i], l[j]] = [l[j], l[i]]; bbSave(true); }
function bbSet(sec, id, k, v, rerender) { const b = bbFind(getActiveClient(), sec, id); if (!b) return; b[k] = v; bbSave(rerender); }

// ---------- edición de partes
function bbCard(sec, id, i, k, v) { const b = bbFind(getActiveClient(), sec, id); b.cards[i][k] = v; bbSave(k === 'tone'); }
function bbCardAdd(sec, id) { const b = bbFind(getActiveClient(), sec, id); b.cards.push({ title: 'Título', body: '', tone: BB_TONES[b.cards.length % BB_TONES.length] }); bbSave(true); }
function bbCardDel(sec, id, i) { const b = bbFind(getActiveClient(), sec, id); b.cards.splice(i, 1); bbSave(true); }
function bbCell(sec, id, r, c2, v) { const b = bbFind(getActiveClient(), sec, id); b.rows[r][c2] = v; bbSave(false); }
function bbRow(sec, id, d, at) { const b = bbFind(getActiveClient(), sec, id); if (d > 0) b.rows.push(b.rows[0].map(() => '')); else if (b.rows.length > 2) b.rows.splice(at ?? b.rows.length - 1, 1); bbSave(true); }
function bbCol(sec, id, d) { const b = bbFind(getActiveClient(), sec, id); if (d > 0) b.rows.forEach((r, i) => r.push(i ? '' : `Columna ${r.length + 1}`)); else if (b.rows[0].length > 1) b.rows.forEach(r => r.pop()); bbSave(true); }
function bbColor(sec, id, i, k, v) { const b = bbFind(getActiveClient(), sec, id); b.colors[i][k] = v; bbSave(k === 'hex'); }
function bbColorAdd(sec, id) { const b = bbFind(getActiveClient(), sec, id); b.colors.push({ hex: '#cccccc', name: 'Nuevo' }); bbSave(true); }
function bbColorDel(sec, id, i) { const b = bbFind(getActiveClient(), sec, id); b.colors.splice(i, 1); bbSave(true); }
function bbCheck(sec, id, i, k, v) { const b = bbFind(getActiveClient(), sec, id); b.items[i][k] = v; bbSave(false); }
function bbCheckAdd(sec, id) { const b = bbFind(getActiveClient(), sec, id); b.items.push({ t: '', ok: false }); bbSave(true); }
function bbCheckDel(sec, id, i) { const b = bbFind(getActiveClient(), sec, id); b.items.splice(i, 1); bbSave(true); }
async function bbImage(sec, id, files) {
  const c = getActiveClient(); const up = await uploadMany(files, c.id); if (!up.length) return;
  const b = bbFind(c, sec, id); b.url = up[0].web || up[0].url; bbSave(true);
}

// ---------- diagramas (HTML/SVG, se ven igual en pantalla y al imprimir)
function bbDiagram(b) {
  const items = String(b.items || '').split('\n').map(x => x.trim()).filter(Boolean);
  if (!items.length) return '<p class="text-xs text-gray-400 font-bold">Escribe un elemento por línea.</p>';
  const pal = ['#223c36', '#3f6a5f', '#0b0f0e', '#5c6661', '#7a5a00', '#1a2f2a', '#8a4b08', '#46504b'];
  if (b.kind === 'flow') return `<div class="flex flex-wrap items-stretch gap-2">${items.map((t, i) => `<div class="flex items-center gap-2"><div class="rounded-2xl px-4 py-3 text-sm font-black text-white min-w-[110px] text-center shadow-sm" style="background:${pal[i % pal.length]}"><span class="block text-[10px] opacity-75">PASO ${i + 1}</span>${esc(t)}</div>${i < items.length - 1 ? '<i class="ph ph-arrow-right text-gray-400 text-xl" aria-hidden="true"></i>' : ''}</div>`).join('')}</div>`;
  if (b.kind === 'funnel') return `<div class="w-full flex flex-col items-center gap-1">${items.map((t, i) => `<div class="text-sm font-black text-white text-center py-3 rounded-xl" style="width:${100 - i * (60 / Math.max(1, items.length - 1))}%;background:${pal[i % pal.length]}">${esc(t)}</div>`).join('')}</div>`;
  if (b.kind === 'pyramid') return `<div class="w-full flex flex-col items-center gap-1">${items.map((t, i) => `<div class="text-sm font-black text-white text-center py-3 rounded-xl" style="width:${40 + i * (60 / Math.max(1, items.length - 1))}%;background:${pal[i % pal.length]}">${esc(t)}</div>`).join('')}</div>`;
  if (b.kind === 'cycle') {
    const n = items.length, R = 120, C = 170;
    return `<svg viewBox="0 0 340 340" class="w-full max-w-sm mx-auto" role="img" aria-label="Ciclo"><circle cx="${C}" cy="${C}" r="${R}" fill="none" stroke="#e5e7eb" stroke-width="3" stroke-dasharray="6 6"/>${items.map((t, i) => { const a = -Math.PI / 2 + i * 2 * Math.PI / n; const x = C + R * Math.cos(a), y = C + R * Math.sin(a); return `<g><circle cx="${x}" cy="${y}" r="42" fill="${pal[i % pal.length]}"/><foreignObject x="${x - 40}" y="${y - 30}" width="80" height="60"><div xmlns="http://www.w3.org/1999/xhtml" style="height:60px;display:flex;align-items:center;justify-content:center;text-align:center;color:#fff;font:800 11px Open Sans,sans-serif;line-height:1.15;overflow:hidden">${esc(t)}</div></foreignObject></g>`; }).join('')}</svg>`;
  }
  // mapa mental
  const n = items.length, W = 640, H = Math.max(260, n * 44), cx = W / 2, cy = H / 2;
  const left = items.filter((_, i) => i % 2 === 0), right = items.filter((_, i) => i % 2 === 1);
  const side = (arr, x0, dir) => arr.map((t, i) => { const y = (H / (arr.length + 1)) * (i + 1); return `<path d="M${cx},${cy} C${cx + dir * 80},${cy} ${x0 - dir * 60},${y} ${x0},${y}" fill="none" stroke="#f3da5d" stroke-width="2.5"/><foreignObject x="${dir > 0 ? x0 : x0 - 170}" y="${y - 18}" width="170" height="36"><div xmlns="http://www.w3.org/1999/xhtml" style="height:36px;display:flex;align-items:center;justify-content:center;background:#fdfaea;border:2px solid #f3da5d;border-radius:12px;font:800 12px Open Sans,sans-serif;color:#1a2f2a;padding:0 8px;text-align:center;overflow:hidden">${esc(t)}</div></foreignObject>`; }).join('');
  return `<svg viewBox="0 0 ${W} ${H}" class="w-full" role="img" aria-label="Mapa mental">${side(left, 175, -1)}${side(right, W - 175, 1)}<foreignObject x="${cx - 80}" y="${cy - 26}" width="160" height="52"><div xmlns="http://www.w3.org/1999/xhtml" style="height:52px;display:flex;align-items:center;justify-content:center;background:#223c36;color:#fff;border-radius:16px;font:900 14px Open Sans,sans-serif;text-align:center;padding:0 10px">${esc(b.center || 'Marca')}</div></foreignObject></svg>`;
}

function bbBlock(sec, b, i, n) {
  const S = sec;
  const a = (fn) => `${fn}('${S}','${b.id}'`;
  const head = `<div class="flex items-center gap-2 mb-3">
    <span class="text-[10px] font-black uppercase bg-gray-100 text-gray-600 rounded px-1.5 py-0.5"><i class="ph ph-${(BB_TYPES.find(t => t[0] === b.type) || [])[2]}"></i> ${(BB_TYPES.find(t => t[0] === b.type) || [])[1]}</span>
    <label class="sr-only" for="bbt-${b.id}">Título del bloque</label><input id="bbt-${b.id}" value="${esc(b.title || '')}" placeholder="Título (opcional)" oninput="${a('bbSet')},'title',this.value)" class="flex-1 min-w-0 text-sm font-black bg-transparent outline-none focus:bg-gray-50 rounded px-1">
    <button onclick="bbMove('${S}','${b.id}',-1)" ${i ? '' : 'disabled'} class="p-1 rounded hover:bg-gray-100 disabled:opacity-25" aria-label="Subir bloque"><i class="ph ph-arrow-up"></i></button>
    <button onclick="bbMove('${S}','${b.id}',1)" ${i < n - 1 ? '' : 'disabled'} class="p-1 rounded hover:bg-gray-100 disabled:opacity-25" aria-label="Bajar bloque"><i class="ph ph-arrow-down"></i></button>
    <button onclick="bbDel('${S}','${b.id}')" class="p-1 rounded text-gray-400 hover:text-red-600 hover:bg-red-50" aria-label="Eliminar bloque"><i class="ph ph-trash"></i></button></div>`;
  let body = '';
  if (b.type === 'text') body = `<textarea rows="4" oninput="${a('bbSet')},'text',this.value)" class="w-full text-sm border rounded-xl p-3 bg-gray-50 focus:bg-white outline-none" placeholder="Escribe aquí…">${esc(b.text || '')}</textarea>`;
  if (b.type === 'cards') body = `<div class="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">${b.cards.map((cd, k) => `<div class="rounded-2xl p-4 relative group" style="background:${cd.tone}">
      <input value="${esc(cd.title)}" oninput="bbCard('${S}','${b.id}',${k},'title',this.value)" class="w-full bg-transparent font-black text-gray-900 outline-none" aria-label="Título del cuadro ${k + 1}">
      <textarea rows="3" oninput="bbCard('${S}','${b.id}',${k},'body',this.value)" class="w-full bg-transparent text-sm text-gray-700 outline-none resize-none mt-1" aria-label="Texto del cuadro ${k + 1}">${esc(cd.body)}</textarea>
      <div class="flex items-center gap-1 mt-1">${BB_TONES.map(t => `<button onclick="bbCard('${S}','${b.id}',${k},'tone','${t}')" class="w-4 h-4 rounded-full border ${t === cd.tone ? 'ring-2 ring-gray-900' : ''}" style="background:${t}" aria-label="Color"></button>`).join('')}<button onclick="bbCardDel('${S}','${b.id}',${k})" class="ml-auto text-gray-400 hover:text-red-600 text-xs" aria-label="Quitar cuadro"><i class="ph ph-x"></i></button></div></div>`).join('')}
    <button onclick="bbCardAdd('${S}','${b.id}')" class="rounded-2xl border-2 border-dashed border-gray-300 text-sm font-black text-gray-500 hover:bg-gray-50 min-h-[120px]"><i class="ph ph-plus"></i> Cuadro</button></div>`;
  if (b.type === 'table') body = `<div class="overflow-x-auto rounded-xl border"><table class="w-full text-sm border-collapse">${b.rows.map((r, ri) => `<tr class="${ri ? 'border-t' : 'bg-brand-600 text-white'}">${r.map((v, ci) => `<td contenteditable="true" oninput="bbCell('${S}','${b.id}',${ri},${ci},this.innerText)" class="px-3 py-2 align-top min-w-[120px] outline-none focus:bg-brand-50 ${ri ? '' : 'font-black'} ${ci ? 'border-l' : ''}">${esc(v)}</td>`).join('')}${ri ? `<td class="w-8 text-center border-l"><button onclick="bbRow('${S}','${b.id}',-1,${ri})" class="text-gray-300 hover:text-red-600" aria-label="Quitar fila"><i class="ph ph-x"></i></button></td>` : '<td class="w-8"></td>'}</tr>`).join('')}</table></div>
    <div class="flex gap-2 mt-2"><button onclick="bbRow('${S}','${b.id}',1)" class="text-xs font-black border rounded-lg px-2.5 py-1.5 hover:bg-gray-50"><i class="ph ph-plus"></i> Fila</button><button onclick="bbCol('${S}','${b.id}',1)" class="text-xs font-black border rounded-lg px-2.5 py-1.5 hover:bg-gray-50"><i class="ph ph-plus"></i> Columna</button><button onclick="bbCol('${S}','${b.id}',-1)" class="text-xs font-black border rounded-lg px-2.5 py-1.5 hover:bg-gray-50"><i class="ph ph-minus"></i> Columna</button></div>`;
  if (b.type === 'diagram') body = `<div class="grid grid-cols-1 lg:grid-cols-[240px_1fr] gap-4">
      <div class="space-y-2"><label class="block text-[11px] font-black uppercase text-gray-500">Tipo<select onchange="${a('bbSet')},'kind',this.value,true)" class="mt-1 w-full text-sm font-bold border rounded-lg p-2 normal-case">${BB_DIAGRAMS.map(([k, l]) => `<option value="${k}" ${b.kind === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
        ${b.kind === 'mind' ? `<label class="block text-[11px] font-black uppercase text-gray-500">Centro<input value="${esc(b.center || '')}" onchange="${a('bbSet')},'center',this.value,true)" class="mt-1 w-full text-sm font-bold border rounded-lg p-2 normal-case"></label>` : ''}
        <label class="block text-[11px] font-black uppercase text-gray-500">Elementos (uno por línea)<textarea rows="6" onchange="${a('bbSet')},'items',this.value,true)" class="mt-1 w-full text-sm border rounded-lg p-2 normal-case">${esc(b.items || '')}</textarea></label></div>
      <div class="rounded-2xl bg-gray-50 border p-4 flex items-center justify-center min-h-[200px] overflow-x-auto"><div class="w-full">${bbDiagram(b)}</div></div></div>`;
  if (b.type === 'palette') body = `<div class="flex flex-wrap gap-3">${b.colors.map((cl, k) => `<div class="w-32 rounded-2xl border overflow-hidden"><label class="block h-20 cursor-pointer" style="background:${esc(cl.hex)}"><input type="color" value="${esc(cl.hex)}" onchange="bbColor('${S}','${b.id}',${k},'hex',this.value)" class="sr-only" aria-label="Color ${k + 1}"></label>
      <div class="p-2"><input value="${esc(cl.name)}" oninput="bbColor('${S}','${b.id}',${k},'name',this.value)" class="w-full text-xs font-black outline-none" aria-label="Nombre del color"><div class="flex items-center justify-between text-[11px] font-mono text-gray-500"><span>${esc(cl.hex.toUpperCase())}</span><button onclick="bbColorDel('${S}','${b.id}',${k})" class="text-gray-300 hover:text-red-600" aria-label="Quitar color"><i class="ph ph-x"></i></button></div></div></div>`).join('')}
    <button onclick="bbColorAdd('${S}','${b.id}')" class="w-32 rounded-2xl border-2 border-dashed border-gray-300 text-sm font-black text-gray-500 hover:bg-gray-50 min-h-[120px]"><i class="ph ph-plus"></i> Color</button></div>`;
  if (b.type === 'image') body = b.url ? `<figure><img src="${esc(b.url)}" alt="${esc(b.caption || b.title || 'Imagen de marca')}" class="max-h-96 rounded-2xl border mx-auto"><input value="${esc(b.caption || '')}" placeholder="Pie de imagen (opcional)" oninput="${a('bbSet')},'caption',this.value)" class="mt-2 w-full text-xs text-center text-gray-500 outline-none"><label class="block text-center mt-1"><span class="text-xs font-black text-brand-700 cursor-pointer">Cambiar imagen</span><input type="file" accept="image/*" class="sr-only" onchange="bbImage('${S}','${b.id}',this.files)"></label></figure>`
    : `<label class="block rounded-2xl border-2 border-dashed border-gray-300 p-8 text-center cursor-pointer hover:bg-gray-50"><i class="ph ph-image text-3xl text-gray-400"></i><span class="block text-sm font-black mt-1">Subir imagen (logo, moodboard, manual…)</span><input type="file" accept="image/*" class="sr-only" onchange="bbImage('${S}','${b.id}',this.files)"></label>`;
  if (b.type === 'checklist') body = `<ul class="space-y-1.5">${b.items.map((it, k) => `<li class="flex items-center gap-2"><input type="checkbox" ${it.ok ? 'checked' : ''} onchange="bbCheck('${S}','${b.id}',${k},'ok',this.checked)" class="accent-brand-600 w-4 h-4" aria-label="Hecho"><input value="${esc(it.t)}" oninput="bbCheck('${S}','${b.id}',${k},'t',this.value)" placeholder="Elemento" class="flex-1 text-sm outline-none focus:bg-gray-50 rounded px-1"><button onclick="bbCheckDel('${S}','${b.id}',${k})" class="text-gray-300 hover:text-red-600" aria-label="Quitar"><i class="ph ph-x"></i></button></li>`).join('')}</ul><button onclick="bbCheckAdd('${S}','${b.id}')" class="mt-2 text-xs font-black border rounded-lg px-2.5 py-1.5 hover:bg-gray-50"><i class="ph ph-plus"></i> Elemento</button>`;
  return `<div id="bb-${b.id}" class="rounded-2xl border border-gray-200 p-4 bg-white">${head}${body}</div>`;
}

/** Bloque solo para leer (vista Documento y PDF). Devuelve '' si está vacío. */
function bbBlockView(b) {
  const title = b.title ? `<h5 class="text-xs font-black uppercase tracking-wide text-gray-500 mb-2">${esc(b.title)}</h5>` : '';
  let body = '';
  if (b.type === 'text' && String(b.text || '').trim()) body = `<p class="text-sm text-gray-800 whitespace-pre-wrap leading-relaxed">${esc(b.text)}</p>`;
  if (b.type === 'cards' && (b.cards || []).some(c => c.title || c.body)) body = `<div class="grid grid-cols-2 md:grid-cols-3 gap-3">${b.cards.map(cd => `<div class="rounded-2xl p-4" style="background:${esc(cd.tone)}"><b class="block text-gray-900">${esc(cd.title)}</b><p class="text-sm text-gray-700 whitespace-pre-wrap mt-1">${esc(cd.body)}</p></div>`).join('')}</div>`;
  if (b.type === 'table' && (b.rows || []).slice(1).some(r => r.some(v => String(v).trim()))) body = `<div class="overflow-hidden rounded-xl border"><table class="w-full text-sm border-collapse">${b.rows.filter((r, i) => !i || r.some(v => String(v).trim())).map((r, ri) => `<tr class="${ri ? 'border-t' : 'bg-gray-900 text-white'}">${r.map((v, ci) => `<td class="px-3 py-2 align-top ${ri ? '' : 'font-black'} ${ci ? 'border-l' : ''}">${esc(v)}</td>`).join('')}</tr>`).join('')}</table></div>`;
  if (b.type === 'diagram' && String(b.items || '').trim()) body = `<div class="rounded-2xl bg-gray-50 border p-4">${bbDiagram(b)}</div>`;
  if (b.type === 'palette' && (b.colors || []).length) body = `<div class="flex flex-wrap gap-3">${b.colors.map(cl => `<div class="w-28 rounded-2xl border overflow-hidden"><div class="h-16" style="background:${esc(cl.hex)}"></div><div class="p-2"><b class="block text-xs">${esc(cl.name)}</b><span class="text-[11px] font-mono text-gray-500">${esc(String(cl.hex).toUpperCase())}</span></div></div>`).join('')}</div>`;
  if (b.type === 'image' && b.url) body = `<figure><img src="${esc(b.url)}" alt="${esc(b.caption || b.title || 'Imagen de marca')}" class="max-h-80 rounded-2xl border mx-auto" onerror="this.closest('figure').innerHTML='<p class=&quot;text-xs text-gray-400 text-center&quot;>(La imagen ya no está en esta computadora: vuelve a subirla)</p>'">${b.caption ? `<figcaption class="text-xs text-center text-gray-500 mt-1">${esc(b.caption)}</figcaption>` : ''}</figure>`;
  if (b.type === 'checklist' && (b.items || []).some(i => String(i.t).trim())) body = `<ul class="space-y-1">${b.items.filter(i => String(i.t).trim()).map(i => `<li class="flex items-start gap-2 text-sm"><i class="ph-fill ph-${i.ok ? 'check-circle text-green-600' : 'circle text-gray-300'} mt-0.5"></i><span>${esc(i.t)}</span></li>`).join('')}</ul>`;
  return body ? `<div>${title}${body}</div>` : '';
}

/** Bloques de una sección + barra para agregar. */
function bbSectionHtml(c, sec) {
  const list = bbList(c, sec); const S = sec;
  return `<div class="mt-5 space-y-4">${list.map((b, i) => bbBlock(sec, b, i, list.length)).join('')}
    <details class="group relative inline-block"><summary class="list-none cursor-pointer inline-flex items-center gap-1.5 text-xs font-black border border-dashed border-gray-300 rounded-lg px-3 py-2 text-gray-500 hover:border-brand-400 hover:text-brand-700 hover:bg-brand-50"><i class="ph ph-plus"></i> Agregar bloque</summary>
      <div class="absolute z-20 mt-1 left-0 bg-white border rounded-xl shadow-lg p-1.5 grid grid-cols-2 gap-1 w-64">${BB_TYPES.map(([t, l, ic]) => `<button onclick="this.closest('details').open=false; bbAdd('${S}','${t}')" class="text-left text-xs font-bold rounded-lg px-2.5 py-2 text-gray-700 hover:bg-brand-50 hover:text-brand-700"><i class="ph ph-${ic}"></i> ${l}</button>`).join('')}</div></details></div>`;
}

// ---------- secciones propias
function bbAddSection() {
  const name = prompt('Nombre de la nueva sección (ej. "Manual de fotografía", "Tipografías", "Guion de atención")');
  if (!name?.trim()) return;
  const c = getActiveClient(); (c.brandSections ||= []).push({ id: 's' + Date.now().toString(36), title: name.trim().slice(0, 60) });
  bbSave(true);
}
function bbRenameSection(id) { const c = getActiveClient(); const s = (c.brandSections || []).find(x => x.id === id); const n = prompt('Nuevo nombre', s.title); if (!n?.trim()) return; s.title = n.trim().slice(0, 60); bbSave(true); }
function bbDelSection(id) {
  openConfirm('Eliminar sección', 'Se borra la sección con todos sus bloques.', () => { const c = getActiveClient(); c.brandSections = (c.brandSections || []).filter(x => x.id !== id); delete (c.brandBlocks || {})['x:' + id]; bbSave(true); });
}
function bbCustomSections(c) {
  return (c.brandSections || []).map(s => `<section class="bg-white rounded-3xl border border-gray-200 p-6" aria-labelledby="bs-${s.id}">
    <div class="flex items-center gap-2"><h3 id="bs-${s.id}" class="font-black text-gray-900 flex items-center gap-2"><i class="ph ph-bookmark-simple text-brand-600 text-xl" aria-hidden="true"></i>${esc(s.title)}</h3>
    <button onclick="bbRenameSection('${s.id}')" class="ml-auto text-xs font-bold text-gray-400 hover:text-gray-900">Renombrar</button><button onclick="bbDelSection('${s.id}')" class="text-xs font-bold text-gray-400 hover:text-red-600">Eliminar</button></div>
    ${bbSectionHtml(c, 'x:' + s.id)}</section>`).join('') + `<button onclick="bbAddSection()" class="w-full rounded-3xl border-2 border-dashed border-gray-300 p-6 text-sm font-black text-gray-500 hover:border-brand-400 hover:text-brand-700 hover:bg-brand-50/40"><i class="ph ph-plus-circle text-lg"></i> Agregar sección propia (manual de fotografía, tipografías, protocolos…)</button>`;
}
