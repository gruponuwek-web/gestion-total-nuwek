/* calendar.js — Parrilla & Planner: vista Mes, Semana y Lista. Arrastra un post a otro
   día para reprogramarlo (conserva su hora). */

let calView = (() => { try { return localStorage.getItem('nuwek_cal_view') || 'month'; } catch (e) { return 'month'; } })();
let calDate = new Date();
let calFilter = { net: '', status: '' };
const DOW = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
const MESES_L = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const STATUS_DOT = { borrador: 'bg-gray-400', ajuste: 'bg-amber-500', aprobado: 'bg-green-500', programado: 'bg-blue-500', publicado: 'bg-gray-900' };
const STATUS_LABEL = { borrador: 'Borrador', ajuste: 'En ajustes', aprobado: 'Aprobado', programado: 'Programado', publicado: 'Publicado' };

const isLocked = (p) => p.status === 'publicado' || publishLogsOf(p).some(([, l]) => l && l.status === 'published');
function calPosts(c) {
  return (c.parrilla || []).filter(p => (!calFilter.net || postNets(p).includes(calFilter.net)) && (!calFilter.status || p.status === calFilter.status));
}
const netIcons = (p, cls = '') => postNets(p).map(n => `<i class="ph-fill ph-${(NETWORKS[n] || {}).icon || 'share-network'} ${cls}" style="color:${(NETWORKS[n] || {}).color || '#666'}" title="${esc(n)}"></i>`).join('');

function renderParrilla() {
  const root = document.getElementById('parrilla-root'); if (!root) return;
  const c = getActiveClient();
  if (!c) { root.innerHTML = `<div class="bg-yellow-50 border border-yellow-200 text-yellow-800 p-5 rounded-2xl flex items-center gap-3"><i class="ph ph-warning-circle text-2xl"></i><p class="text-sm font-bold">Selecciona un cliente para gestionar su parrilla.</p></div>`; return; }
  const posts = calPosts(c);
  const label = calView === 'week' ? weekLabel() : calView === 'month' ? `${MESES_L[calDate.getMonth()]} ${calDate.getFullYear()}` : calView === 'grids' ? 'Parrillas de contenido' : 'Todas las publicaciones';
  const isCal = calView !== 'grids';
  root.innerHTML = `
    <div class="bg-white p-4 md:p-5 rounded-3xl border border-gray-200 shadow-sm mb-5">
      <div class="flex flex-wrap items-center gap-3">
        ${calView === 'month' || calView === 'week' ? `<div class="flex items-center gap-1"><button onclick="calMove(-1)" class="p-2 rounded-xl border hover:bg-gray-50" aria-label="Anterior"><i class="ph ph-caret-left"></i></button><button onclick="calDate=new Date(); renderParrilla()" class="px-3 py-2 rounded-xl border text-sm font-black hover:bg-gray-50">Hoy</button><button onclick="calMove(1)" class="p-2 rounded-xl border hover:bg-gray-50" aria-label="Siguiente"><i class="ph ph-caret-right"></i></button></div>` : ''}
        <h2 class="text-xl font-black text-gray-900 ${calView === 'grids' ? '' : 'capitalize'}">${label}</h2>
        <span class="text-xs font-bold text-gray-400">${isCal ? posts.length + ' post(s)' : (c.grids || []).length + ' parrilla(s)'}</span>
        <div class="ml-auto"><div class="flex bg-gray-100 p-1 rounded-xl" role="group" aria-label="Vista">${[['grids', 'Parrillas', 'squares-four'], ['month', 'Mes', 'calendar-blank'], ['week', 'Semana', 'columns'], ['list', 'Lista', 'list-bullets']].map(([v, l, i]) => `<button aria-pressed="${calView === v}" onclick="setCalView('${v}')" class="px-3 py-1.5 rounded-lg text-xs font-black ${calView === v ? 'bg-white shadow-sm text-gray-900' : 'text-gray-500'}"><i class="ph ph-${i}"></i> ${l}</button>`).join('')}</div></div>
      </div>
      ${isCal ? `<div class="flex flex-wrap items-center gap-2 mt-3 pt-3 border-t">
        <label class="sr-only" for="cal-net">Filtrar por red</label><select id="cal-net" onchange="calFilter.net=this.value; renderParrilla()" class="text-xs font-bold border rounded-xl px-2 py-2"><option value="">Todas las redes</option>${Object.keys(NETWORKS).map(n => `<option ${calFilter.net === n ? 'selected' : ''}>${n}</option>`).join('')}</select>
        <label class="sr-only" for="cal-st">Filtrar por estado</label><select id="cal-st" onchange="calFilter.status=this.value; renderParrilla()" class="text-xs font-bold border rounded-xl px-2 py-2"><option value="">Todos los estados</option>${Object.entries(STATUS_LABEL).map(([v, l]) => `<option value="${v}" ${calFilter.status === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
        <span class="flex-1 hidden md:block"></span>
        <button onclick="exportParrillaCSV()" class="text-xs font-black border rounded-xl px-3 py-2 hover:bg-gray-50"><i class="ph ph-download-simple"></i> CSV</button>
        ${calView === 'month' ? `<button onclick="shareArtLink({ month: '${calDate.getFullYear()}-${String(calDate.getMonth() + 1).padStart(2, '0')}' }, 'Arte ${MESES_L[calDate.getMonth()]} ${calDate.getFullYear()}')" class="text-xs font-black border border-brand-200 text-brand-700 rounded-xl px-3 py-2"><i class="ph ph-palette"></i> Link de arte</button>` : ''}
        <button onclick="shareParrillaForReview()" class="text-xs font-black bg-brand-50 text-brand-700 border border-brand-200 rounded-xl px-3 py-2"><i class="ph ph-paper-plane-tilt"></i> Enviar al cliente</button>
        <button onclick="openNewPost()" class="text-xs font-black bg-brand-600 text-white rounded-xl px-4 py-2"><i class="ph ph-plus"></i> Nuevo post</button>
      </div>` : ''}
    </div>
    ${bestTimesCard(c)}
    ${calView === 'month' || calView === 'week' ? `<p class="text-[11px] font-bold text-gray-400 mb-3 flex items-center gap-1"><i class="ph ph-hand-grabbing"></i> Arrastra un post a otro día para moverlo (conserva su hora). Los publicados no se mueven. Las fechas con ⏳ son tentativas.</p>${undatedStrip(c, posts)}` : ''}
    ${calView === 'grids' ? gridsView(c) : calView === 'month' ? monthView(c, posts) : calView === 'week' ? weekView(c, posts) : listView(c, posts)}`;
}
function setCalView(v) { calView = v; try { localStorage.setItem('nuwek_cal_view', v); } catch (e) { /* */ } renderParrilla(); }
function calMove(d) { if (calView === 'week') calDate.setDate(calDate.getDate() + 7 * d); else calDate = new Date(calDate.getFullYear(), calDate.getMonth() + d, 1); renderParrilla(); }
function weekStart(d) { const x = new Date(d); const k = (x.getDay() + 6) % 7; x.setDate(x.getDate() - k); x.setHours(0, 0, 0, 0); return x; }
function weekLabel() { const s = weekStart(calDate); const e = new Date(s); e.setDate(s.getDate() + 6); return `${s.getDate()} ${MESES_L[s.getMonth()].slice(0, 3)} – ${e.getDate()} ${MESES_L[e.getMonth()].slice(0, 3)} ${e.getFullYear()}`; }

function chip(p) {
  const locked = isLocked(p);
  return `<button ${locked ? '' : 'draggable="true"'} ondragstart="calDrag(event,'${p.id}')" onclick="event.stopPropagation(); openEditPost('${p.id}')" title="${esc(p.internalTitle)} · ${STATUS_LABEL[p.status] || p.status}${locked ? ' (publicado)' : ''}"
    class="w-full text-left text-[10px] leading-tight font-bold bg-white border border-gray-200 hover:border-brand-400 rounded-lg px-1.5 py-1 mb-1 flex items-center gap-1 ${locked ? 'opacity-70 cursor-default' : 'cursor-grab active:cursor-grabbing'}">
    <span class="w-1.5 h-1.5 rounded-full shrink-0 ${STATUS_DOT[p.status] || 'bg-gray-400'}"></span><span class="text-gray-400 shrink-0">${p.dateTentative ? '⏳' : ''}${esc(p.date ? p.time || '' : '')}</span><span class="shrink-0 flex gap-0.5">${netIcons(p)}</span><span class="truncate">${esc(p.internalTitle || 'Sin título')}</span></button>`;
}

function monthView(c, posts) {
  const y = calDate.getFullYear(), m = calDate.getMonth();
  const first = new Date(y, m, 1); const start = weekStart(first);
  const today = iso(new Date());
  const cells = [];
  for (let i = 0; i < 42; i++) { const d = new Date(start); d.setDate(start.getDate() + i); cells.push(d); if (i >= 34 && d.getMonth() !== m && d.getDay() === 0) break; }
  return `<div class="bg-white rounded-3xl border border-gray-200 overflow-hidden">
    <div class="grid grid-cols-7 bg-gray-50 border-b">${DOW.map((d, i) => `<div class="py-2 text-center text-[10px] font-black text-gray-500 uppercase tracking-widest">${d}<span data-bt-day="${i}">${btDayMark(i)}</span></div>`).join('')}</div>
    <div class="grid grid-cols-7 gap-px bg-gray-200">${cells.map(d => {
      const ds = iso(d); const list = posts.filter(p => p.date === ds).sort((a, b) => (a.time || '').localeCompare(b.time || ''));
      const other = d.getMonth() !== m;
      return `<div class="bg-white min-h-[110px] p-1.5 group relative ${other ? 'bg-gray-50/70' : ''}" ondragover="calOver(event)" ondragleave="this.classList.remove('drag-over')" ondrop="calDrop(event,'${ds}')" ondblclick="openNewPost('${ds}')">
        <div class="flex justify-between items-center mb-1"><span class="text-[11px] font-black ${ds === today ? 'bg-brand-600 text-white rounded-full w-6 h-6 flex items-center justify-center' : other ? 'text-gray-300' : 'text-gray-500'}">${d.getDate()}</span>
          <button onclick="openNewPost('${ds}')" class="opacity-0 group-hover:opacity-100 focus:opacity-100 text-gray-400 hover:text-brand-600 text-sm" aria-label="Nuevo post el ${ds}"><i class="ph ph-plus-circle"></i></button></div>
        ${list.slice(0, 4).map(chip).join('')}${list.length > 4 ? `<button onclick="calDate=new Date('${ds}T12:00'); setCalView('week')" class="text-[10px] font-black text-brand-600">+${list.length - 4} más</button>` : ''}
      </div>`;
    }).join('')}</div></div>`;
}

function weekView(c, posts) {
  const s = weekStart(calDate); const today = iso(new Date());
  const days = [...Array(7)].map((_, i) => { const d = new Date(s); d.setDate(s.getDate() + i); return d; });
  return `<div class="grid grid-cols-1 md:grid-cols-7 gap-3">${days.map((d, i) => {
    const ds = iso(d); const list = posts.filter(p => p.date === ds).sort((a, b) => (a.time || '').localeCompare(b.time || ''));
    return `<section class="bg-gray-100/80 rounded-2xl p-2.5 border border-gray-200 min-h-[320px] flex flex-col" ondragover="calOver(event)" ondragleave="this.classList.remove('drag-over')" ondrop="calDrop(event,'${ds}')" aria-label="${DOW[i]} ${d.getDate()}">
      <h3 class="flex items-baseline justify-between mb-2 px-1"><span class="text-[10px] font-black uppercase tracking-widest text-gray-500">${DOW[i]}<span data-bt-day="${i}">${btDayMark(i)}</span></span><span class="text-lg font-black ${ds === today ? 'text-brand-600' : 'text-gray-900'}">${d.getDate()}</span></h3>
      <div class="space-y-2 flex-1">${list.map(p => {
        const a = (p.assets || [])[0]; const locked = isLocked(p);
        return `<article ${locked ? '' : 'draggable="true"'} ondragstart="calDrag(event,'${p.id}')" onclick="openEditPost('${p.id}')" class="bg-white rounded-xl border border-gray-200 hover:border-brand-400 overflow-hidden ${locked ? '' : 'cursor-grab active:cursor-grabbing'} shadow-sm">
          ${a ? `<div class="aspect-[4/5] bg-gray-900 relative">${assetPreview(a, undefined, p.cover)}<span class="absolute top-1.5 left-1.5 text-[9px] font-black bg-black/70 text-white px-1.5 py-0.5 rounded">${esc(fmtShort(p.format))}</span>${p.assets.length > 1 ? `<span class="absolute top-1.5 right-1.5 text-[9px] font-black bg-black/70 text-white px-1.5 py-0.5 rounded">${p.assets.length}</span>` : ''}</div>` : `<div class="h-14 bg-gray-50 flex items-center justify-center text-[10px] font-bold text-gray-400 border-b border-dashed"><i class="ph ph-image mr-1"></i>${esc(fmtShort(p.format))} · sin arte</div>`}
          <div class="p-2"><p class="text-[11px] font-black text-gray-900 leading-tight line-clamp-2">${esc(p.internalTitle || 'Sin título')}</p>
            <div class="flex items-center justify-between mt-1.5 text-[10px] font-bold text-gray-400"><span class="flex gap-1">${netIcons(p)}</span><span>${esc(p.time || '')}</span></div>
            <span class="mt-1.5 inline-flex items-center gap-1 text-[9px] font-black uppercase px-1.5 py-0.5 rounded ${statusColor(p.status)} border"><span class="w-1.5 h-1.5 rounded-full ${STATUS_DOT[p.status]}"></span>${STATUS_LABEL[p.status] || p.status}</span>${reviewBadge(p)}</div>
        </article>`;
      }).join('')}</div>
      <button onclick="openNewPost('${ds}')" class="mt-2 text-xs font-black text-gray-500 hover:text-brand-600 py-1.5 rounded-lg hover:bg-white"><i class="ph ph-plus"></i> Agregar</button>
      ${btBestHourFor(ds) ? `<p class="text-[10px] font-bold text-violet-600 text-center" title="Hora con más actividad para este día"><i class="ph-fill ph-lightning"></i> Mejor hora ${btBestHourFor(ds)}</p>` : ''}
    </section>`;
  }).join('')}</div>`;
}

function listView(c, posts) {
  const sorted = [...posts].sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999') || (a.time || '').localeCompare(b.time || ''));
  return `<div class="bg-white rounded-3xl border border-gray-200 overflow-hidden"><div class="overflow-x-auto"><table class="min-w-full divide-y divide-gray-200">
    <thead class="bg-gray-50"><tr>${['Fecha', 'Redes y pilar', 'Contenido', 'Formato', 'Estado', ''].map(h => `<th class="px-5 py-3 text-left text-[10px] font-black text-gray-400 uppercase tracking-widest">${h}</th>`).join('')}</tr></thead>
    <tbody class="divide-y divide-gray-100">${sorted.map(p => `<tr class="hover:bg-gray-50 cursor-pointer" onclick="openEditPost('${p.id}')">
      <td class="px-5 py-4 whitespace-nowrap"><span class="text-sm font-black text-gray-900">${esc(p.date || 'Sin fecha')}</span><span class="block text-[11px] font-bold text-gray-400">${p.date ? esc(p.time || '') : ''}${p.dateTentative ? ' · tentativa' : ''}</span>${p.gridId ? `<span class="block text-[10px] font-bold text-brand-600 truncate max-w-[140px]">▦ ${esc((getActiveClient()?.grids || []).find(g => g.id === p.gridId)?.name || '')}</span>` : ''}</td>
      <td class="px-5 py-4"><div class="flex gap-1 text-lg">${netIcons(p)}</div>${p.pilar ? `<div class="text-[9px] font-black uppercase bg-brand-50 text-brand-600 px-2 py-1 inline-block rounded border border-brand-100 mt-1">${esc(p.pilar)}</div>` : ''}</td>
      <td class="px-5 py-4"><div class="flex gap-3 items-start">${assetThumb(p)}<div class="min-w-0"><div class="font-black text-sm text-gray-900">${esc(p.internalTitle)}</div><div class="text-xs text-gray-500 truncate max-w-xs mt-1">${esc(p.copyOut || '')}</div>${(p.clientComments || []).length ? `<div class="text-[10px] font-bold text-brand-600 mt-1"><i class="ph ph-chat-circle"></i> ${p.clientComments.length}</div>` : ''}</div></div></td>
      <td class="px-5 py-4 text-xs font-bold text-gray-600"><span class="text-[10px] uppercase bg-gray-100 px-2 py-0.5 rounded border">${esc(p.funnel || '')}</span><br><span class="text-[10px] uppercase mt-1 inline-block">${esc(fmtShort(p.format))}</span></td>
      <td class="px-5 py-4"><span class="inline-flex items-center gap-1 text-[10px] font-black uppercase px-2 py-1 rounded-lg border ${statusColor(p.status)}">${STATUS_LABEL[p.status] || esc(p.status)}</span>${reviewBadge(p)}${publishBadge(p)}</td>
      <td class="px-5 py-4 text-right"><button onclick="event.stopPropagation(); promptDeletePost('${p.id}')" class="text-gray-300 hover:text-red-600 p-2" aria-label="Eliminar"><i class="ph ph-trash text-lg"></i></button></td></tr>`).join('') || '<tr><td colspan="6" class="p-10 text-center text-gray-400 font-bold">No hay posts con estos filtros.</td></tr>'}</tbody></table></div></div>`;
}

let calDragId = null;
function calDrag(ev, id) { calDragId = id; ev.dataTransfer.setData('text/plain', id); ev.dataTransfer.effectAllowed = 'move'; }
function calOver(ev) { if (!calDragId) return; ev.preventDefault(); ev.currentTarget.classList.add('drag-over'); }
function calDrop(ev, day) {
  ev.preventDefault(); ev.currentTarget.classList.remove('drag-over');
  const id = calDragId || ev.dataTransfer.getData('text/plain'); calDragId = null;
  const p = getActiveClient()?.parrilla.find(x => x.id === id); if (!p || p.date === day) return;
  if (isLocked(p)) return showToast('Este post ya se publicó: no se puede mover', 'red');
  const prev = p.date; p.date = day; if (!prev) p.dateTentative = true; saveState(); renderParrilla();
  showToast(`"${p.internalTitle}" ${prev ? 'movido al' : 'con fecha tentativa el'} ${day}${p.time ? ' a las ' + p.time : ''}`, 'green');
  if (p.review?.status === 'aprobado' && prev) showToast('Ojo: el cliente aprobó este post con otra fecha', 'brand');
}
