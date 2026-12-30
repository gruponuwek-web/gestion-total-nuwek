/* best-times.js — Mejores días y horas para publicar (Parrilla & Planner y editor de posts).
   Los calcula el servidor con la actividad de los seguidores de Instagram, el historial
   de publicaciones del cliente y una referencia general de México. */

const BT = { data: {}, loading: {}, open: (() => { try { return localStorage.getItem('nuwek_bt_open') !== '0'; } catch (e) { return true; } })() };
const BT_DAYS_SHORT = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
const btDow = (dateStr) => (new Date(dateStr + 'T12:00').getDay() + 6) % 7; // 0 = lunes

async function loadBestTimes(clientId, fresh = false) {
  if (!clientId || !Server.online || BT.loading[clientId]) return BT.data[clientId] || null;
  BT.loading[clientId] = true;
  try {
    BT.data[clientId] = await api(`/api/clients/${encodeURIComponent(clientId)}/best-times${fresh ? '?fresh=1' : ''}`);
  } catch (e) { BT.data[clientId] = BT.data[clientId] || { error: e.message }; }
  BT.loading[clientId] = false;
  const c = getActiveClient();
  if (c && c.id === clientId) {
    document.querySelectorAll('[data-bt-card]').forEach(el => { el.outerHTML = bestTimesCard(c); });
    document.querySelectorAll('[data-bt-hint]').forEach(el => { el.innerHTML = bestTimeHintInner(); });
    if (state.currentView === 'parrilla' && (calView === 'month' || calView === 'week')) {
      // marca los mejores días en el encabezado del calendario sin redibujar todo
      document.querySelectorAll('[data-bt-day]').forEach(el => { el.innerHTML = btDayMark(Number(el.dataset.btDay)); });
    }
  }
  return BT.data[clientId];
}
const btOf = (c) => (c ? BT.data[c.id] : null);
function btEnsure(c) { if (c && !BT.data[c.id] && !BT.loading[c.id]) setTimeout(() => loadBestTimes(c.id), 0); }

function btBasisText(b) {
  if (!b) return '';
  if (b.basis.source === 'activity') return `Según cuándo están conectados sus seguidores de Instagram${b.basis.posts ? ` y ${b.basis.posts} publicaciones de los últimos 90 días` : ''}.`;
  if (b.basis.source === 'posts') return `Según cómo funcionaron sus ${b.basis.posts} publicaciones de los últimos 90 días, combinado con la actividad general en México.`;
  return 'Referencia general de actividad en México. Conecta Facebook e Instagram de este cliente para que se ajuste a su público.';
}

/** Tarjeta plegable con los mejores horarios y el mapa de calor. */
function bestTimesCard(c) {
  btEnsure(c);
  const b = btOf(c);
  const head = `<button type="button" onclick="BT.open=!BT.open; try{localStorage.setItem('nuwek_bt_open', BT.open?'1':'0')}catch(e){}; this.closest('[data-bt-card]').outerHTML = bestTimesCard(getActiveClient())" aria-expanded="${BT.open}" class="w-full flex items-center gap-2 text-left">
      <span class="w-8 h-8 rounded-xl bg-amber-100 text-amber-700 grid place-items-center"><i class="ph-fill ph-lightning"></i></span>
      <span class="flex-1"><b class="block text-sm font-black text-gray-900">Mejores días y horas para publicar</b>
        <span class="block text-[11px] font-bold text-gray-500">${b && b.slots ? b.slots.slice(0, 3).map(s => `${BT_DAYS_SHORT[s.d]} ${s.time}`).join(' · ') : BT.loading[c?.id] ? 'Calculando…' : ''}</span></span>
      <i class="ph ph-caret-${BT.open ? 'up' : 'down'} text-gray-400"></i></button>`;
  if (!BT.open) return `<section data-bt-card class="bg-white p-4 rounded-3xl border border-gray-200 shadow-sm mb-5">${head}</section>`;
  let body;
  if (!b || BT.loading[c?.id] && !b.slots) body = '<p class="text-sm font-bold text-gray-400 mt-3"><i class="ph ph-circle-notch spin"></i> Revisando la actividad de su público…</p>';
  else if (b.error && !b.slots) body = `<p class="text-sm font-bold text-red-600 mt-3">${esc(b.error)}</p>`;
  else {
    const hours = [...Array(17)].map((_, i) => i + 7); // 7:00 a 23:00
    const cell = (v) => `background:rgba(34,60,54,${(0.06 + v * 0.94).toFixed(2)})`;
    body = `<div class="grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)] gap-5 mt-4">
      <div>
        <p class="text-[10px] font-black uppercase text-gray-400 mb-2">Horarios sugeridos</p>
        <div class="flex flex-wrap gap-2">${b.slots.map((s, i) => `<span class="inline-flex items-center gap-1.5 text-xs font-black px-3 py-2 rounded-xl border ${i < 3 ? 'bg-violet-600 border-violet-600 text-white' : 'bg-white text-gray-700'}"><i class="ph-fill ph-${i < 3 ? 'star' : 'clock'}"></i>${esc(s.day)} ${esc(s.time)}</span>`).join('')}</div>
        <p class="text-[10px] font-black uppercase text-gray-400 mt-4 mb-2">Mejores días</p>
        <div class="flex flex-wrap gap-2">${b.bestDays.map((d, i) => `<span class="text-xs font-black px-3 py-1.5 rounded-xl ${i === 0 ? 'bg-amber-100 text-amber-800' : 'bg-gray-100 text-gray-700'}">${i + 1}. ${esc(b.days[d].name)} · ${String(b.days[d].bestHour).padStart(2, '0')}:00</span>`).join('')}</div>
        <p class="text-[11px] text-gray-500 mt-4">${esc(btBasisText(b))}</p>
        ${(b.warnings || []).length ? `<p class="text-[11px] text-amber-700 mt-1">${esc(b.warnings[0])}</p>` : ''}
        <button type="button" onclick="loadBestTimes(getActiveClient().id, true); this.innerHTML='<i class=\\'ph ph-circle-notch spin\\'></i> Actualizando…'" class="mt-3 text-[11px] font-black text-violet-700 hover:underline"><i class="ph ph-arrows-clockwise"></i> Actualizar con datos de hoy</button>
      </div>
      <div class="overflow-x-auto no-scrollbar" role="img" aria-label="Mapa de actividad por día y hora: más oscuro es mejor">
        <table class="text-[9px] font-bold text-gray-400 border-separate" style="border-spacing:2px">
          <thead><tr><th></th>${hours.map(h => `<th class="font-bold w-5">${h % 3 === 1 ? h : ''}</th>`).join('')}</tr></thead>
          <tbody>${b.heat.map((row, d) => `<tr><th class="text-right pr-1 font-black text-gray-500">${BT_DAYS_SHORT[d]}</th>${hours.map(h => `<td title="${BT_DAYS_SHORT[d]} ${h}:00 · ${Math.round(row[h] * 100)}%" class="w-5 h-5 rounded" style="${cell(row[h])}"></td>`).join('')}</tr>`).join('')}</tbody>
        </table>
        <p class="text-[10px] text-gray-400 mt-1">Más oscuro = más gente activa e interactuando. Horario de ${esc(b.basis.timezone.replace('America/', '').replace('_', ' '))}.</p>
      </div></div>`;
  }
  return `<section data-bt-card class="bg-white p-4 md:p-5 rounded-3xl border border-gray-200 shadow-sm mb-5">${head}${body}</section>`;
}

/** Estrella en el encabezado del calendario para los 3 mejores días. */
function btDayMark(d) {
  const b = btOf(getActiveClient()); if (!b || !b.bestDays) return '';
  const k = b.bestDays.indexOf(d); if (k < 0) return '';
  return ` <span class="text-amber-500" title="${k === 0 ? 'Mejor día' : 'Buen día'} para publicar · ${String(b.days[d].bestHour).padStart(2, '0')}:00">★</span>`;
}
/** Mejor hora de un día concreto (para la vista Semana y el editor). */
function btBestHourFor(dateStr) {
  const b = btOf(getActiveClient()); if (!b || !b.days || !dateStr) return null;
  return `${String(b.days[btDow(dateStr)].bestHour).padStart(2, '0')}:00`;
}

/** Sugerencia junto a la fecha y hora del editor de posts. */
function bestTimeHintInner() {
  const c = getActiveClient(); const b = btOf(c); if (!b || !b.days || typeof EP === 'undefined' || !EP) return '';
  if (!EP.date) return `<span class="text-[11px] font-bold text-gray-500"><i class="ph-fill ph-lightning text-amber-500"></i> Mejores días: ${b.bestDays.map(d => BT_DAYS_SHORT[d]).join(', ')}</span>`;
  const best = btBestHourFor(EP.date); const d = btDow(EP.date);
  const good = b.bestDays.includes(d);
  if (EP.time === best) return `<span class="text-[11px] font-black text-green-700"><i class="ph-fill ph-check-circle"></i> Es la mejor hora de este día</span>`;
  const next = !good ? btNextBestDate(EP.date) : null;
  return `<button type="button" onclick="epSet('time','${best}'); renderPostEditor()" class="text-[11px] font-black text-violet-700 bg-violet-50 border border-violet-200 rounded-lg px-2 py-1 hover:bg-violet-100" title="La hora con más actividad para este día"><i class="ph-fill ph-lightning"></i> Mejor hora: ${best}</button>${next ? ` <button type="button" onclick="epSet('date','${next.date}'); epSet('time','${next.time}'); renderPostEditor()" class="text-[11px] font-bold text-gray-500 hover:text-violet-700" title="Un día con más actividad, cerca de la fecha elegida">o ${esc(next.label)}</button>` : ''}`;
}
function bestTimeHint() { btEnsure(getActiveClient()); return `<span data-bt-hint class="inline-flex items-center gap-1">${bestTimeHintInner()}</span>`; }
/** El mejor día cercano (±3 días) a una fecha, sin proponer fechas pasadas. */
function btNextBestDate(dateStr) {
  const b = btOf(getActiveClient()); if (!b) return null;
  const base = new Date(dateStr + 'T12:00'); const today = new Date(); today.setHours(0, 0, 0, 0);
  let best = null;
  for (const off of [1, -1, 2, -2, 3, -3]) {
    const d = new Date(base); d.setDate(base.getDate() + off); if (d < today) continue;
    const dow = (d.getDay() + 6) % 7; const k = b.bestDays.indexOf(dow);
    if (k > -1 && (!best || k < best.k)) best = { k, date: iso(d), time: `${String(b.days[dow].bestHour).padStart(2, '0')}:00`, label: `${BT_DAYS_SHORT[dow]} ${d.getDate()} a las ${String(b.days[dow].bestHour).padStart(2, '0')}:00` };
  }
  return best;
}
