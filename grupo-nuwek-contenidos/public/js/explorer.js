/* explorer.js — "Todas las métricas" (explorador para elegir y descargar cada métrica que
   entregan las APIs) y "Top publicaciones" (ranking orgánico con link a cada post). */

const EX = { preset: '30', since: '', until: '', data: null, key: '', loading: null, q: '', onlyChosen: false, hideNA: true, closed: {}, adsLevel: 'campaign', adsCols: null,
  tp: { net: '', type: '', sort: 'eng', n: 24, view: 'grid', q: '' } };
const EX_NET = { facebook: ['Facebook', '#0866ff', 'facebook-logo'], instagram: ['Instagram', '#d6249f', 'instagram-logo'], meta_ads: ['Meta Ads', '#0866ff', 'meta-logo'], tiktok: ['TikTok', '#111', 'tiktok-logo'], tiktok_ads: ['TikTok Ads', '#fe2c55', 'tiktok-logo'], google_ads: ['Google Ads', '#fbbc04', 'google-logo'], youtube: ['YouTube', '#ff0000', 'youtube-logo'], linkedin: ['LinkedIn', '#0a66c2', 'linkedin-logo'], x: ['X', '#111', 'x-logo'], ga4: ['GA4', '#e37400', 'chart-bar'], whatsapp: ['WhatsApp', '#25d366', 'whatsapp-logo'], calc: ['Calculadas', '#223c36', 'function'] };
const EX_TYPE = { video: 'Video / Reel', carousel: 'Carrusel', image: 'Imagen', text: 'Texto', story: 'Historia' };

function exRange() { return EX.preset === 'custom' && EX.since && EX.until ? { since: EX.since, until: EX.until } : presetRange(EX.preset === 'custom' ? '30' : EX.preset); }
function fmtUnit(v, unit) {
  if (v === null || v === undefined || v === '') return '—';
  if (typeof v === 'string') return esc(v.replace(/_/g, ' ').toLowerCase());
  if (unit === 'money') return money(v);
  if (unit === 'pct') return (Number(v) || 0).toFixed(2) + '%';
  if (unit === 'dec') return (Number(v) || 0).toFixed(2);
  if (unit === 'ms') { const s = v / 1000; return s >= 3600 ? (s / 3600).toFixed(1) + ' h' : s >= 60 ? (s / 60).toFixed(1) + ' min' : s.toFixed(1) + ' s'; }
  if (unit === 'sec') return (Number(v) || 0).toFixed(1) + ' s';
  return fmt(v);
}
const exChosen = () => getActiveClient()?.explorer?.selected || [];
function exToggle(id) {
  const c = getActiveClient(); c.explorer ||= { selected: [] };
  const s = new Set(c.explorer.selected); s.has(id) ? s.delete(id) : s.add(id); c.explorer.selected = [...s];
  saveState(); renderExplorer(true);
}
function exSetMany(ids, on) { const c = getActiveClient(); c.explorer ||= { selected: [] }; const s = new Set(c.explorer.selected); ids.forEach(i => (on ? s.add(i) : s.delete(i))); c.explorer.selected = [...s]; saveState(); renderExplorer(true); }

async function loadExplore(force) {
  const c = getActiveClient(); const r = exRange(); const key = `${c.id}|${r.since}|${r.until}`;
  if (!force && EX.data && EX.key === key) return EX.data;
  if (EX.loading && EX.loading.key === key && !force) return EX.loading.p;
  const p = api(`/api/clients/${encodeURIComponent(c.id)}/explore?since=${r.since}&until=${r.until}${force ? '&fresh=1' : ''}`).then(d => { EX.data = d; EX.key = key; return d; }).finally(() => { EX.loading = null; });
  EX.loading = { key, p }; return p;
}

function exToolbar(kind) {
  const r = exRange();
  return `<div class="flex flex-wrap items-center gap-2">
    <label class="sr-only" for="ex-range-${kind}">Periodo</label>
    <select id="ex-range-${kind}" onchange="EX.preset=this.value; if(this.value!=='custom'){ ${kind === 'top' ? 'renderTopPosts()' : 'renderExplorer()'} } else { EX.since=presetRange('30').since; EX.until=presetRange('30').until; ${kind === 'top' ? 'renderTopPosts(true)' : 'renderExplorer(true)'} }" class="text-sm font-bold border rounded-xl px-3 py-2">${RANGE_PRESETS.filter(([k]) => k !== 'next_week').map(([k, l]) => `<option value="${k}" ${EX.preset === k ? 'selected' : ''}>${l}</option>`).join('')}<option value="custom" ${EX.preset === 'custom' ? 'selected' : ''}>Fechas personalizadas…</option></select>
    ${EX.preset === 'custom' ? `<input type="date" aria-label="Desde" value="${r.since}" onchange="EX.since=this.value" class="text-sm border rounded-xl px-2 py-1.5"><input type="date" aria-label="Hasta" value="${r.until}" onchange="EX.until=this.value" class="text-sm border rounded-xl px-2 py-1.5"><button onclick="${kind === 'top' ? 'renderTopPosts()' : 'renderExplorer()'}" class="text-sm font-black bg-brand-600 text-white rounded-xl px-3 py-2">Aplicar</button>` : ''}
    <button onclick="loadExplore(true).then(()=>${kind === 'top' ? 'renderTopPosts(true)' : 'renderExplorer(true)'}).catch(e=>showToast(e.message,'red')); this.setAttribute('aria-busy','true')" class="text-sm font-black border rounded-xl px-3 py-2 hover:bg-gray-50" title="Volver a descargar de las redes"><i class="ph ph-arrows-clockwise"></i> Actualizar</button>
    ${EX.data ? `<span class="text-[11px] font-bold text-gray-400">Descargado ${ago(EX.data.fetchedAt)}</span>` : ''}</div>`;
}
function exLoading(el, msg) { el.innerHTML = `<div class="bg-white rounded-3xl border p-10 text-center"><i class="ph ph-circle-notch spin text-4xl text-brand-600"></i><p class="font-black mt-3">${msg}</p><p class="text-xs text-gray-500 mt-1">Se consultan una por una todas las métricas de cada red. La primera vez puede tardar unos segundos.</p></div>`; }

// ---------------------------------------------------------------- explorador
async function renderExplorer(fromCache) {
  const el = document.getElementById('explorer-root'); const c = getActiveClient(); if (!el || !c) return;
  if (!Server.online) { el.innerHTML = '<div class="bg-white border rounded-3xl p-8 text-center font-bold text-gray-500">Abre el panel desde el servidor.</div>'; return; }
  const r = exRange(); const key = `${c.id}|${r.since}|${r.until}`;
  if (!(EX.data && EX.key === key)) {
    exLoading(el, 'Descargando todas las métricas…');
    try { await loadExplore(); } catch (e) { el.innerHTML = `<p class="text-red-600 font-bold">${esc(e.message)}</p>`; return; }
    if (anaTab !== 'metricas' || getActiveClient() !== c) return;
  }
  const d = EX.data; const chosen = new Set(exChosen()); const q = EX.q.toLowerCase();
  const allMetrics = d.sections.flatMap(s => s.metrics);
  const ok = allMetrics.filter(m => m.status === 'ok').length; const na = allMetrics.length - ok;
  const match = (m) => (!q || (m.label + ' ' + m.key + ' ' + (m.desc || '')).toLowerCase().includes(q)) && (!EX.onlyChosen || chosen.has(m.id)) && (!EX.hideNA || m.status === 'ok');
  el.innerHTML = `
    <div class="bg-white rounded-3xl border border-gray-200 p-5 space-y-4">
      <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div><h3 class="text-lg font-black text-gray-900">Todas las métricas de ${esc(c.name)}</h3><p class="text-sm text-gray-500">Todo lo que entregan las APIs de cada red conectada. Marca las que te sirven: quedan guardadas para este cliente y puedes ponerlas en una presentación o descargarlas.</p></div>
        <div class="flex flex-wrap gap-2 shrink-0">
          <button onclick="openCalcBuilder()" class="text-sm font-black border border-brand-200 text-brand-700 bg-brand-50 rounded-xl px-4 py-2"><i class="ph ph-function"></i> Métricas calculadas</button>
          <button onclick="exAddToDeck()" ${chosen.size ? '' : 'disabled'} class="text-sm font-black bg-brand-600 text-white rounded-xl px-4 py-2"><i class="ph ph-presentation-chart"></i> Llevar elegidas a presentación</button>
          <div class="relative"><button onclick="this.nextElementSibling.classList.toggle('hidden')" class="text-sm font-black border rounded-xl px-4 py-2 hover:bg-gray-50" aria-haspopup="menu"><i class="ph ph-download-simple"></i> Descargar CSV</button>
            <div class="hidden absolute right-0 mt-2 w-64 bg-white border rounded-2xl shadow-xl p-2 z-20" role="menu">${[['all', 'Todas las métricas de cuenta'], ['chosen', 'Solo las elegidas'], ['posts', 'Por publicación (todas sus métricas)'], ['campaigns', 'Por campaña de Ads'], ['ads', 'Por anuncio']].map(([k, l]) => `<button role="menuitem" onclick="exCsv('${k}'); this.parentElement.classList.add('hidden')" class="block w-full text-left text-sm font-bold px-3 py-2 rounded-lg hover:bg-gray-50">${l}</button>`).join('')}</div></div>
        </div>
      </div>
      ${exToolbar('metricas')}
      <div class="flex flex-wrap items-center gap-2">
        <label class="relative"><span class="sr-only">Buscar métrica</span><i class="ph ph-magnifying-glass absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"></i><input type="search" value="${esc(EX.q)}" oninput="EX.q=this.value; clearTimeout(EX.qt); EX.qt=setTimeout(()=>renderExplorer(true),250)" placeholder="Buscar: alcance, clics, compras…" class="pl-9 pr-3 py-2 text-sm font-bold border rounded-xl w-64"></label>
        <button onclick="EX.onlyChosen=!EX.onlyChosen; renderExplorer(true)" aria-pressed="${EX.onlyChosen}" class="text-xs font-black px-3 py-2 rounded-full border ${EX.onlyChosen ? 'bg-brand-600 text-white border-gray-900' : 'bg-white'}">Solo elegidas (${chosen.size})</button>
        <button onclick="EX.hideNA=!EX.hideNA; renderExplorer(true)" aria-pressed="${!EX.hideNA}" class="text-xs font-black px-3 py-2 rounded-full border ${!EX.hideNA ? 'bg-brand-600 text-white border-gray-900' : 'bg-white'}">Mostrar no disponibles (${na})</button>
        <span class="text-xs font-bold text-gray-500 ml-auto">${ok} métricas con datos · ${d.posts.length} publicaciones · ${d.campaigns.length} campañas · ${d.ads.length} anuncios</span>
      </div>
    </div>
    ${d.sections.length ? '' : '<div class="bg-white border-2 border-dashed rounded-3xl p-12 text-center mt-6"><i class="ph ph-plugs text-5xl text-gray-300"></i><h4 class="font-black text-lg mt-3">Sin redes conectadas</h4><p class="text-sm text-gray-500">Conecta las redes del cliente en Conexiones.</p></div>'}
    <div class="space-y-4 mt-5">${d.sections.map(s => exSection(s, s.metrics.filter(match), chosen)).join('')}</div>
    ${d.campaigns.length || d.ads.length ? exAdsTable(d) : ''}
    ${(d.warnings || []).length ? `<details class="mt-4 text-xs text-gray-500"><summary class="font-bold cursor-pointer">${d.warnings.length} aviso(s) de las APIs</summary><ul class="list-disc pl-5 mt-2">${d.warnings.slice(0, 20).map(w => `<li>${esc(w)}</li>`).join('')}</ul></details>` : ''}`;
}
function spark(series) {
  const days = Object.keys(series || {}).sort(); if (days.length < 3) return '';
  const v = days.map(k => series[k]); const max = Math.max(1, ...v); const w = 90, h = 24;
  return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true"><path d="${v.map((x, i) => `${i ? 'L' : 'M'}${(i / (v.length - 1) * w).toFixed(1)},${(h - 2 - (x / max) * (h - 4)).toFixed(1)}`).join(' ')}" fill="none" stroke="#223c36" stroke-width="1.6"/></svg>`;
}
function exSection(s, list, chosen) {
  const net = EX_NET[s.network] || [s.network, '#666', 'chart-bar']; const open = !EX.closed[s.id];
  const ids = list.filter(m => m.status === 'ok').map(m => m.id); const allOn = ids.length && ids.every(i => chosen.has(i));
  return `<section class="bg-white rounded-3xl border border-gray-200 overflow-hidden">
    <header class="px-5 py-3 flex flex-wrap items-center gap-3 border-b bg-gray-50">
      <button onclick="EX.closed['${esc(s.id)}']=${open}; renderExplorer(true)" class="flex items-center gap-2 font-black text-gray-900" aria-expanded="${open}"><i class="ph ph-caret-${open ? 'down' : 'right'}"></i><span class="w-7 h-7 rounded-lg flex items-center justify-center text-white" style="background:${net[1]}"><i class="ph-fill ph-${net[2]}"></i></span>${esc(s.title)}</button>
      <span class="text-[11px] font-bold text-gray-400">${list.length} métricas${s.approx ? ' · ' + esc(s.approx) : ''}</span>
      ${ids.length ? `<button onclick='exSetMany(${JSON.stringify(ids)}, ${!allOn})' class="ml-auto text-xs font-black text-brand-700 hover:underline">${allOn ? 'Quitar todas' : 'Elegir todas'}</button>` : ''}
    </header>
    ${open ? (s.empty ? `<p class="p-5 text-sm text-gray-500 font-bold">${esc(s.empty)}</p>` : list.length ? `<div class="overflow-x-auto"><table class="min-w-full text-sm"><tbody class="divide-y divide-gray-100">${list.map(m => `
      <tr class="${m.status === 'ok' ? 'hover:bg-gray-50' : 'opacity-50'}">
        <td class="pl-5 py-2.5 w-8">${m.status === 'ok' ? `<input type="checkbox" class="w-4 h-4 accent-brand-600" aria-label="Elegir ${esc(m.label)}" ${chosen.has(m.id) ? 'checked' : ''} onchange="exToggle('${esc(m.id)}')">` : '<i class="ph ph-prohibit text-gray-400"></i>'}</td>
        <td class="px-3 py-2.5"><span class="font-bold text-gray-900">${esc(m.label)}</span>${m.desc ? `<span class="block text-[11px] text-gray-500">${esc(m.desc)}</span>` : ''}${m.status !== 'ok' && m.error ? `<span class="block text-[11px] text-amber-700">${esc(m.error)}</span>` : ''}</td>
        <td class="px-3 py-2.5 hidden md:table-cell"><code class="text-[10px] text-gray-400">${esc(m.key)}</code></td>
        <td class="px-3 py-2.5 hidden sm:table-cell">${spark(m.series)}</td>
        <td class="pr-5 py-2.5 text-right font-black text-gray-900 whitespace-nowrap">${fmtUnit(m.value, m.unit)}</td>
      </tr>`).join('')}</tbody></table></div>` : '<p class="p-5 text-sm text-gray-400 font-bold">Nada coincide con el filtro.</p>') : ''}
  </section>`;
}
function exAdsTable(d) {
  const rows = EX.adsLevel === 'campaign' ? d.campaigns : d.ads;
  const keys = Object.keys(d.adsLabels || {});
  const chosenAds = exChosen().filter(i => i.startsWith('meta_ads.')).map(i => i.slice(9)).filter(k => keys.includes(k));
  EX.adsCols ||= chosenAds.length ? chosenAds : ['spend', 'impressions', 'reach', 'inline_link_clicks', 'ctr', 'cpc', 'cpm'].filter(k => keys.includes(k) || ['spend', 'impressions', 'ctr'].includes(k));
  const cols = EX.adsCols;
  return `<section class="bg-white rounded-3xl border border-gray-200 overflow-hidden mt-5">
    <header class="px-5 py-3 flex flex-wrap items-center gap-3 border-b bg-gray-50"><h3 class="font-black text-gray-900"><i class="ph ph-megaphone"></i> Pauta por ${EX.adsLevel === 'campaign' ? 'campaña' : 'anuncio'}</h3>
      <div class="flex bg-white border rounded-lg p-0.5">${[['campaign', 'Campañas'], ['ad', 'Anuncios']].map(([k, l]) => `<button onclick="EX.adsLevel='${k}'; renderExplorer(true)" class="text-xs font-black px-3 py-1 rounded ${EX.adsLevel === k ? 'bg-brand-600 text-white' : ''}">${l}</button>`).join('')}</div>
      <details class="relative ml-auto"><summary class="text-xs font-black border rounded-lg px-3 py-1.5 cursor-pointer bg-white">Columnas (${cols.length})</summary>
        <div class="absolute right-0 mt-2 w-80 max-h-96 overflow-y-auto bg-white border rounded-2xl shadow-xl p-3 z-20 space-y-1">${keys.sort((a, b) => d.adsLabels[a][0].localeCompare(d.adsLabels[b][0], 'es')).map(k => `<label class="flex items-center gap-2 text-xs font-bold"><input type="checkbox" class="accent-brand-600" ${cols.includes(k) ? 'checked' : ''} onchange="EX.adsCols = this.checked ? [...EX.adsCols,'${esc(k)}'] : EX.adsCols.filter(x=>x!=='${esc(k)}'); renderExplorer(true)">${esc(d.adsLabels[k][0])}</label>`).join('')}</div></details>
    </header>
    <div class="overflow-x-auto"><table class="min-w-full text-sm"><thead><tr class="text-left text-[11px] uppercase text-gray-500">${EX.adsLevel === 'ad' ? '<th class="px-4 py-2"></th>' : ''}<th class="px-4 py-2 font-black">${EX.adsLevel === 'campaign' ? 'Campaña' : 'Anuncio'}</th><th class="px-4 py-2 font-black">Objetivo</th>${cols.map(k => `<th class="px-4 py-2 font-black text-right whitespace-nowrap">${esc((d.adsLabels[k] || [k])[0])}</th>`).join('')}</tr></thead>
    <tbody class="divide-y divide-gray-100">${rows.map(a => `<tr class="hover:bg-gray-50">${EX.adsLevel === 'ad' ? `<td class="px-4 py-2"><div class="w-10 h-12 rounded bg-gray-100 overflow-hidden">${a.thumb ? `<img src="${esc(a.thumb)}" alt="" class="w-full h-full object-cover" referrerpolicy="no-referrer" loading="lazy">` : ''}</div></td>` : ''}<td class="px-4 py-2 font-bold text-gray-900 max-w-xs"><span class="line-clamp-2">${esc(a.name)}</span>${a.permalink ? `<a href="${esc(a.permalink)}" target="_blank" rel="noopener" class="text-[11px] text-brand-600 font-black">Ver anuncio ↗</a>` : a.preview ? `<a href="${esc(a.preview)}" target="_blank" rel="noopener" class="text-[11px] text-brand-600 font-black">Vista previa ↗</a>` : ''}</td><td class="px-4 py-2 text-xs text-gray-500">${esc(CATALOG?.objectives?.[a.objective]?.[0] || a.objective || '')}</td>${cols.map(k => `<td class="px-4 py-2 text-right font-bold whitespace-nowrap">${fmtUnit(a.metrics?.[k], (d.adsLabels[k] || [])[1])}</td>`).join('')}</tr>`).join('') || `<tr><td colspan="${cols.length + 3}" class="p-6 text-center text-gray-400 font-bold">Sin datos</td></tr>`}</tbody></table></div></section>`;
}

// ---------------------------------------------------------------- CSV
function csvCell(v) { if (v === null || v === undefined) return ''; const s = String(v); return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }
function downloadCsv(name, rows) {
  const blob = new Blob(['﻿' + rows.map(r => r.map(csvCell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
function exCsv(kind) {
  const d = EX.data; const c = getActiveClient(); if (!d) return;
  const slug = `${c.name.replace(/[^\wáéíóúñ]+/gi, '_')}_${d.since}_${d.until}`; const chosen = new Set(exChosen());
  if (kind === 'all' || kind === 'chosen') {
    const rows = [['Red', 'Cuenta', 'Métrica', 'Clave API', 'Valor', 'Unidad', 'Estado', 'Descripción']];
    for (const s of d.sections) for (const m of s.metrics) if (kind === 'all' || chosen.has(m.id)) rows.push([(EX_NET[s.network] || [s.network])[0], s.title, m.label, m.key, m.value, m.unit, m.status === 'ok' ? 'ok' : 'no disponible', m.desc || m.error || '']);
    if (rows.length === 1) return showToast('No hay métricas para descargar', 'red');
    return downloadCsv(`Metricas_${kind === 'chosen' ? 'elegidas_' : ''}${slug}.csv`, rows);
  }
  if (kind === 'posts') {
    const keys = [...new Set(d.posts.flatMap(p => Object.keys(p.metrics)))];
    const lab = (k) => (d.postLabels?.[k] || [k])[0];
    return downloadCsv(`Publicaciones_${slug}.csv`, [['Red', 'Cuenta', 'Fecha', 'Tipo', 'Texto', 'Link', ...keys.map(lab)], ...d.posts.map(p => [(EX_NET[p.network] || [p.network])[0], p.account || '', new Date(p.date).toLocaleString('es-MX'), EX_TYPE[p.type] || p.type, (p.caption || '').replace(/\s+/g, ' '), p.permalink || '', ...keys.map(k => p.metrics[k])])]);
  }
  const list = kind === 'campaigns' ? d.campaigns : d.ads; if (!list.length) return showToast('No hay datos de pauta en el periodo', 'red');
  const keys = [...new Set(list.flatMap(a => Object.keys(a.metrics || {})))];
  return downloadCsv(`${kind === 'campaigns' ? 'Campanas' : 'Anuncios'}_${slug}.csv`, [[kind === 'campaigns' ? 'Campaña' : 'Anuncio', ...(kind === 'ads' ? ['Campaña', 'Conjunto', 'Estado', 'Link'] : []), 'Objetivo', 'Cuenta', ...keys.map(k => (d.adsLabels[k] || [k])[0])], ...list.map(a => [a.name, ...(kind === 'ads' ? [a.campaign, a.adset || '', a.status || '', a.permalink || a.preview || ''] : []), a.objective || '', a.account || '', ...keys.map(k => a.metrics?.[k])])]);
}

// ---------------------------------------------------------------- llevar elegidas a una presentación
async function exAddToDeck() {
  const c = getActiveClient(); const ids = exChosen(); if (!ids.length) return;
  let decks = []; try { decks = (await api(`/api/clients/${encodeURIComponent(c.id)}/reports`)).filter(r => r.type !== 'parrilla'); } catch (e) { return showToast(e.message, 'red'); }
  const box = document.getElementById('dialog-container');
  box.innerHTML = `<div class="fixed inset-0 glass-overlay flex items-center justify-center z-[150] p-4" onclick="if(event.target===this) this.parentElement.innerHTML=''"><div class="bg-white rounded-3xl w-full max-w-md p-6 space-y-4" role="dialog" aria-modal="true" aria-labelledby="exd-t">
    <h3 id="exd-t" class="font-black text-lg">Agregar ${ids.length} métrica(s) a una presentación</h3>
    <p class="text-sm text-gray-500">Se crea una slide "Métricas elegidas" con el valor de cada una y su comparación contra el periodo anterior.</p>
    <div class="space-y-2 max-h-72 overflow-y-auto">${decks.map(r => `<button onclick="exPushToDeck('${r.id}')" class="w-full text-left border rounded-xl px-4 py-3 hover:border-brand-400 hover:bg-brand-50"><b class="block text-sm">${esc(r.name)}</b><span class="text-xs text-gray-500">${esc(rangeTxt(r))}</span></button>`).join('') || '<p class="text-sm text-gray-500 font-bold">Aún no hay presentaciones de este cliente.</p>'}</div>
    <button onclick="exNewDeckWith()" class="w-full bg-brand-600 text-white font-black rounded-xl py-3 text-sm"><i class="ph ph-plus"></i> Crear reporte nuevo con este periodo</button>
  </div></div>`;
}
async function exPushToDeck(id) {
  const ids = exChosen();
  try {
    const r = await api('/api/reports/' + encodeURIComponent(id));
    const at = Math.max(1, r.slides.findIndex(s => s.kind === 'insights')); const slides = [];
    for (let i = 0; i < ids.length; i += 9) slides.push({ id: 's_' + Date.now().toString(36) + i, kind: 'custom_kpis', title: ids.length > 9 ? `Métricas elegidas (${i / 9 + 1})` : 'Métricas elegidas', hidden: false, note: '', metrics: ids.slice(i, i + 9) });
    r.slides.splice(at < 0 ? r.slides.length : at, 0, ...slides);
    await api('/api/reports/' + encodeURIComponent(id), { method: 'PATCH', body: { slides: r.slides } });
    const full = await api(`/api/reports/${encodeURIComponent(id)}/custom-metrics`, { method: 'POST', body: { ids } });
    document.getElementById('dialog-container').innerHTML = ''; showToast('Métricas agregadas a la presentación', 'green');
    openDeckObj(full); D.sel = Math.max(0, full.slides.findIndex(s => s.id === slides[0].id)); renderDeckEditor();
  } catch (e) { showToast(e.message, 'red'); }
}
async function exNewDeckWith() {
  const c = getActiveClient(); const r = exRange(); const box = document.getElementById('dialog-container');
  box.querySelector('[role=dialog]').innerHTML = '<p class="font-black p-4 text-center"><i class="ph ph-circle-notch spin"></i> Generando reporte…</p>';
  try { await pushState(); const rep = await api(`/api/clients/${encodeURIComponent(c.id)}/reports`, { method: 'POST', body: { type: 'social', since: r.since, until: r.until, style: state.deckStyle || null } }); await exPushToDeck(rep.id); }
  catch (e) { box.innerHTML = ''; showToast(e.message, 'red'); }
}

// ---------------------------------------------------------------- top publicaciones
async function renderTopPosts(fromCache) {
  const el = document.getElementById('top-root'); const c = getActiveClient(); if (!el || !c) return;
  if (!Server.online) { el.innerHTML = '<div class="bg-white border rounded-3xl p-8 text-center font-bold text-gray-500">Abre el panel desde el servidor.</div>'; return; }
  const rr = exRange(); const key = `${c.id}|${rr.since}|${rr.until}`;
  if (!(EX.data && EX.key === key)) {
    el.innerHTML = '<div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">' + '<div class="h-80 rounded-2xl bg-gray-100 animate-pulse"></div>'.repeat(8) + '</div>';
    try { await loadExplore(); } catch (e) { el.innerHTML = `<p class="text-red-600 font-bold">${esc(e.message)}</p>`; return; }
    if (anaTab !== 'top' || getActiveClient() !== c) return;
  }
  const T = EX.tp; const d = EX.data; const L = d.postLabels || {};
  const nets = [...new Set(d.posts.map(p => p.network))]; const types = [...new Set(d.posts.map(p => p.type))];
  const keys = [...new Set(d.posts.flatMap(p => Object.keys(p.metrics)))].filter(k => L[k]).sort((a, b) => Object.keys(L).indexOf(a) - Object.keys(L).indexOf(b));
  if (!keys.includes(T.sort)) T.sort = keys.includes('eng') ? 'eng' : keys[0] || 'eng';
  const q = T.q.toLowerCase();
  const list = d.posts.filter(p => (!T.net || p.network === T.net) && (!T.type || p.type === T.type) && (!q || (p.caption || '').toLowerCase().includes(q)))
    .sort((a, b) => (Number(b.metrics[T.sort]) || 0) - (Number(a.metrics[T.sort]) || 0));
  const shown = T.n ? list.slice(0, T.n) : list; const lab = (k) => (L[k] || [k])[0]; const unit = (k) => (L[k] || [, 'n'])[1];
  const sum = (k) => list.reduce((s, p) => s + (Number(p.metrics[k]) || 0), 0);
  el.innerHTML = `
    <div class="bg-white rounded-3xl border border-gray-200 p-5 space-y-4">
      <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div><h3 class="text-lg font-black text-gray-900">Publicaciones orgánicas con mejores resultados</h3><p class="text-sm text-gray-500">Ordena por la métrica que quieras y abre cada publicación en su red.</p></div>
        <div class="flex gap-2"><button onclick="exCsv('posts')" class="text-sm font-black border rounded-xl px-4 py-2 hover:bg-gray-50"><i class="ph ph-download-simple"></i> CSV</button><button onclick="openNewDeck('social')" class="text-sm font-black bg-brand-600 text-white rounded-xl px-4 py-2"><i class="ph ph-presentation-chart"></i> Crear reporte</button></div>
      </div>
      ${exToolbar('top')}
      <div class="flex flex-wrap items-center gap-2">
        <select aria-label="Red" onchange="EX.tp.net=this.value; renderTopPosts(true)" class="text-sm font-bold border rounded-xl px-3 py-2"><option value="">Todas las redes</option>${nets.map(n => `<option value="${n}" ${T.net === n ? 'selected' : ''}>${(EX_NET[n] || [n])[0]}</option>`).join('')}</select>
        <select aria-label="Tipo" onchange="EX.tp.type=this.value; renderTopPosts(true)" class="text-sm font-bold border rounded-xl px-3 py-2"><option value="">Todos los formatos</option>${types.map(t => `<option value="${t}" ${T.type === t ? 'selected' : ''}>${EX_TYPE[t] || t}</option>`).join('')}</select>
        <label class="text-sm font-bold text-gray-600">Ordenar por <select onchange="EX.tp.sort=this.value; renderTopPosts(true)" class="border rounded-xl px-3 py-2">${keys.map(k => `<option value="${k}" ${T.sort === k ? 'selected' : ''}>${esc(lab(k))}</option>`).join('')}</select></label>
        <select aria-label="Cantidad" onchange="EX.tp.n=Number(this.value); renderTopPosts(true)" class="text-sm font-bold border rounded-xl px-3 py-2">${[[10, 'Top 10'], [24, 'Top 24'], [50, 'Top 50'], [0, 'Todas']].map(([v, l]) => `<option value="${v}" ${T.n === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
        <label class="relative"><span class="sr-only">Buscar en el texto</span><i class="ph ph-magnifying-glass absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"></i><input type="search" value="${esc(T.q)}" onchange="EX.tp.q=this.value; renderTopPosts(true)" placeholder="Buscar en el texto" class="pl-9 pr-3 py-2 text-sm font-bold border rounded-xl w-48"></label>
        <div class="flex bg-gray-100 rounded-xl p-1 ml-auto">${[['grid', 'squares-four', 'Tarjetas'], ['table', 'table', 'Tabla']].map(([k, i, l]) => `<button onclick="EX.tp.view='${k}'; renderTopPosts(true)" aria-pressed="${T.view === k}" class="text-xs font-black px-3 py-1.5 rounded-lg ${T.view === k ? 'bg-white shadow-sm' : 'text-gray-500'}"><i class="ph ph-${i}"></i> ${l}</button>`).join('')}</div>
      </div>
      <div class="flex flex-wrap gap-2">${[['Publicaciones', fmt(list.length)], ['Alcance total', fmt(sum('reach'))], ['Interacciones', fmt(sum('eng'))], ['Promedio por post', fmt(list.length ? sum(T.sort) / list.length : 0) + ' ' + lab(T.sort).toLowerCase()]].map(([l, v]) => `<span class="bg-gray-50 border rounded-xl px-3 py-1.5 text-xs font-bold"><span class="text-gray-500">${l}</span> <b class="text-gray-900">${v}</b></span>`).join('')}</div>
    </div>
    ${!shown.length ? `<div class="bg-white border-2 border-dashed rounded-3xl p-12 text-center mt-6"><i class="ph ph-image-square text-5xl text-gray-300"></i><h4 class="font-black text-lg mt-3">Sin publicaciones en este periodo</h4><p class="text-sm text-gray-500">Cambia el periodo o los filtros.</p></div>`
      : T.view === 'grid' ? `<div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 mt-6">${shown.map((p, i) => topCard(p, i, lab, unit)).join('')}</div>`
      : `<div class="bg-white rounded-3xl border mt-6 overflow-x-auto"><table class="min-w-full text-sm"><thead><tr class="text-left text-[11px] uppercase text-gray-500"><th class="px-4 py-3">#</th><th class="px-4 py-3">Publicación</th><th class="px-4 py-3">Red</th><th class="px-4 py-3">Fecha</th>${keys.map(k => `<th class="px-4 py-3 text-right whitespace-nowrap ${k === T.sort ? 'text-brand-700' : ''}">${esc(lab(k))}</th>`).join('')}</tr></thead><tbody class="divide-y divide-gray-100">${shown.map((p, i) => `<tr class="hover:bg-gray-50"><td class="px-4 py-2 font-black">${i + 1}</td><td class="px-4 py-2"><div class="flex items-center gap-3 min-w-[260px]"><div class="w-12 h-14 rounded-lg bg-gray-100 overflow-hidden shrink-0">${p.thumb ? `<img src="${esc(p.thumb)}" alt="" class="w-full h-full object-cover" referrerpolicy="no-referrer" loading="lazy">` : ''}</div><div class="min-w-0"><p class="text-xs font-bold line-clamp-2">${esc(p.caption || 'Sin texto')}</p>${p.permalink ? `<a href="${esc(p.permalink)}" target="_blank" rel="noopener" class="text-[11px] font-black text-brand-600">Ver publicación ↗</a>` : '<span class="text-[11px] text-gray-400">Sin link (demo)</span>'}</div></div></td><td class="px-4 py-2 text-xs font-bold">${(EX_NET[p.network] || [p.network])[0]} · ${EX_TYPE[p.type] || p.type}</td><td class="px-4 py-2 text-xs whitespace-nowrap">${new Date(p.date).toLocaleDateString('es-MX', { day: 'numeric', month: 'short' })}</td>${keys.map(k => `<td class="px-4 py-2 text-right font-bold ${k === T.sort ? 'text-brand-700' : ''}">${fmtUnit(p.metrics[k], unit(k))}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`}`;
}
function topCard(p, i, lab, unit) {
  const net = EX_NET[p.network] || [p.network, '#666', 'image']; const T = EX.tp; const m = p.metrics;
  const side = ['reach', 'views', 'eng', 'engRate', 'saves', 'shares', 'comments', 'clicks'].filter(k => k !== T.sort && m[k] !== undefined).slice(0, 4);
  return `<article class="bg-white rounded-2xl border ${i < 3 ? 'border-brand-200 ring-1 ring-brand-100' : 'border-gray-200'} overflow-hidden hover:shadow-lg transition-shadow flex flex-col">
    <a ${p.permalink ? `href="${esc(p.permalink)}" target="_blank" rel="noopener"` : ''} class="block aspect-[4/5] bg-gray-900 relative">${p.thumb ? `<img src="${esc(p.thumb)}" alt="" class="w-full h-full object-cover" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">` : `<div class="absolute inset-0 flex items-center justify-center text-white/80 text-5xl" style="background:linear-gradient(135deg,${net[1]},#101d1a)"><i class="ph ph-${p.type === 'video' ? 'play-circle' : 'image'}"></i></div>`}
      <span class="absolute top-2 left-2 text-[10px] font-black text-white px-2 py-0.5 rounded-full" style="background:${net[1]}"><i class="ph-fill ph-${net[2]}"></i> ${net[0]} · ${EX_TYPE[p.type] || p.type}</span>
      <span class="absolute top-2 right-2 w-7 h-7 rounded-full ${i < 3 ? 'bg-amber-400' : 'bg-white'} text-xs font-black flex items-center justify-center">${i + 1}</span>
      <span class="absolute bottom-2 left-2 right-2 bg-black/70 text-white rounded-xl px-3 py-2"><b class="text-xl">${fmtUnit(m[T.sort], unit(T.sort))}</b> <span class="text-xs">${esc(lab(T.sort).toLowerCase())}</span></span></a>
    <div class="p-3 flex-1 flex flex-col gap-2">
      <p class="text-[11px] font-bold text-gray-400">${new Date(p.date).toLocaleDateString('es-MX', { weekday: 'short', day: 'numeric', month: 'short' })} · ${esc(p.account || '')}</p>
      <p class="text-xs font-bold text-gray-800 line-clamp-3">${esc(p.caption || 'Sin texto')}</p>
      <dl class="grid grid-cols-2 gap-x-3 gap-y-1 text-xs border-t pt-2 mt-auto">${side.map(k => `<dt class="text-gray-500 font-bold truncate">${esc(lab(k))}</dt><dd class="text-right font-black">${fmtUnit(m[k], unit(k))}</dd>`).join('')}</dl>
      <div class="flex gap-2">${p.permalink ? `<a href="${esc(p.permalink)}" target="_blank" rel="noopener" class="flex-1 text-center text-xs font-black bg-brand-600 text-white rounded-lg py-2">Ver publicación ↗</a><button onclick="copyText('${esc(p.permalink)}', this)" class="text-xs font-black border rounded-lg px-3" aria-label="Copiar link"><i class="ph ph-copy"></i></button>` : '<span class="flex-1 text-center text-[11px] font-bold text-gray-400 bg-gray-50 rounded-lg py-2">Sin link (datos demo)</span>'}</div>
    </div></article>`;
}


// ---------------------------------------------------------------- métricas calculadas (fórmulas propias)
const CALC_TOKEN = /\{(prev:)?([a-z0-9_]+\.[a-zA-Z0-9_.\-]+)\}/g;
function evalCalc(formula, cur, prev) {
  let missing = false;
  const expr = String(formula || '').replace(CALC_TOKEN, (_, p, id) => { const v = p ? prev?.[id] : cur[id]; if (typeof v !== 'number' || !isFinite(v)) { missing = true; return '0'; } return `(${v})`; });
  if (missing || !expr.trim() || !/^[0-9.+\-*/()\s e]*$/.test(expr)) return null;
  try { const r = Function(`"use strict"; return (${expr});`)(); return isFinite(r) ? Math.round(r * 100) / 100 : null; } catch (e) { return null; }
}
function exValues() { const o = {}; for (const s of EX.data?.sections || []) for (const m of s.metrics) if (m.status === 'ok' && typeof m.value === 'number' && s.network !== 'calc') o[m.id] = (o[m.id] || 0) + m.value; return o; }
function exLabelOf(id) { for (const s of EX.data?.sections || []) { const m = s.metrics.find(x => x.id === id); if (m) return `${(EX_NET[s.network] || [s.network])[0]} · ${m.label}`; } return id; }
const prettyFormula = (f) => esc(f).replace(CALC_TOKEN, (_, p, id) => `<span class="inline-block bg-brand-50 text-brand-700 rounded px-1.5 py-0.5 font-bold">${p ? 'anterior: ' : ''}${esc(exLabelOf(id))}</span>`);

async function openCalcBuilder(editId) {
  await loadCatalog(); if (!EX.data) { try { await loadExplore(); } catch (e) { return showToast(e.message, 'red'); } }
  const c = getActiveClient(); const list = c.calcMetrics || []; const ed = list.find(x => x.id === editId) || { id: '', label: '', unit: 'pct', formula: '' };
  const opts = (EX.data.sections || []).filter(s => s.network !== 'calc').map(s => `<optgroup label="${esc(s.title)}">${s.metrics.filter(m => m.status === 'ok' && typeof m.value === 'number').map(m => `<option value="${esc(m.id)}">${esc(m.label)} (${fmtUnit(m.value, m.unit)})</option>`).join('')}</optgroup>`).join('');
  const presets = (CATALOG?.calcPresets || []).filter(p => !list.some(x => x.id === p.id));
  document.getElementById('dialog-container').innerHTML = `<div class="fixed inset-0 glass-overlay flex items-center justify-center z-[150] p-4" onclick="if(event.target===this) this.parentElement.innerHTML=''">
    <form class="bg-white rounded-3xl w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden" onsubmit="event.preventDefault(); saveCalc(this, '${esc(ed.id)}')">
      <div class="px-6 py-5 border-b bg-gray-50"><h3 class="font-black text-lg"><i class="ph ph-function"></i> Métricas calculadas de ${esc(c.name)}</h3><p class="text-xs font-bold text-gray-500">Crea indicadores como el engagement rate combinando cualquier métrica. Aparecen en "Todas las métricas" y puedes llevarlas a tus presentaciones con su comparación contra el periodo anterior.</p></div>
      <div class="flex-1 overflow-y-auto p-6 space-y-5">
        ${list.length ? `<section><h4 class="text-[11px] font-black uppercase text-gray-500 mb-2">Tus métricas</h4><ul class="divide-y border rounded-2xl">${list.map(d => { const v = evalCalc(d.formula, exValues()); return `<li class="flex items-center gap-3 px-4 py-2.5"><span class="flex-1 min-w-0"><b class="block text-sm">${esc(d.label)}</b><span class="block text-[11px] text-gray-500 truncate">${prettyFormula(d.formula)}</span></span><b class="text-sm">${v === null ? '—' : fmtUnit(v, d.unit)}</b><button type="button" onclick="openCalcBuilder('${esc(d.id)}')" class="text-xs font-black text-brand-700">Editar</button><button type="button" onclick="deleteCalc('${esc(d.id)}')" class="text-gray-400 hover:text-red-600" aria-label="Eliminar"><i class="ph ph-trash"></i></button></li>`; }).join('')}</ul></section>` : ''}
        ${presets.length && !editId ? `<section><h4 class="text-[11px] font-black uppercase text-gray-500 mb-2">Agregar con un clic</h4><div class="flex flex-wrap gap-2">${presets.map(p => `<button type="button" onclick='addCalcPreset(${JSON.stringify(p).replace(/'/g, '&#39;')})' class="text-xs font-bold border rounded-full px-3 py-1.5 hover:border-brand-400 hover:bg-brand-50">+ ${esc(p.label)}</button>`).join('')}</div></section>` : ''}
        <section class="border-2 border-dashed rounded-2xl p-5 space-y-3">
          <h4 class="font-black">${editId ? 'Editar métrica' : 'Crear la tuya'}</h4>
          <div class="grid sm:grid-cols-[1fr_180px] gap-3"><label class="text-[11px] font-black uppercase text-gray-500">Nombre<input name="label" required maxlength="80" value="${esc(ed.label)}" placeholder="Ej. Engagement rate" class="mt-1 w-full normal-case text-sm font-bold border rounded-xl p-2.5"></label>
          <label class="text-[11px] font-black uppercase text-gray-500">Se muestra como<select name="unit" class="mt-1 w-full normal-case text-sm font-bold border rounded-xl p-2.5">${[['pct', 'Porcentaje (%)'], ['n', 'Número'], ['money', 'Dinero ($)'], ['dec', 'Decimal (x)']].map(([v, l]) => `<option value="${v}" ${ed.unit === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label></div>
          <div class="flex flex-wrap gap-2 items-center"><select name="pick" class="flex-1 min-w-[220px] text-sm border rounded-xl p-2.5"><option value="">Insertar métrica…</option>${opts}</select>
            <label class="text-xs font-bold flex items-center gap-1"><input type="checkbox" name="usePrev" class="accent-brand-600"> del periodo anterior</label>
            <button type="button" onclick="calcInsert(this.form)" class="text-xs font-black bg-brand-600 text-white rounded-xl px-3 py-2.5">Insertar</button>
            ${['+', '−', '×', '÷', '(', ')', '× 100'].map(o => `<button type="button" onclick="calcOp(this.form, '${o}')" class="text-sm font-black border rounded-lg w-10 h-10 ${o.length > 2 ? 'w-auto px-2' : ''}">${o}</button>`).join('')}</div>
          <label class="block text-[11px] font-black uppercase text-gray-500">Fórmula<textarea name="formula" rows="3" required oninput="calcPreview(this.form)" class="mt-1 w-full normal-case text-sm font-mono border rounded-xl p-2.5" placeholder="{instagram.total_interactions} / {instagram.reach} * 100">${esc(ed.formula)}</textarea></label>
          <div id="calc-preview" class="text-sm bg-gray-50 rounded-xl p-3"></div>
        </section>
      </div>
      <div class="px-6 py-4 border-t flex justify-end gap-2"><button type="button" onclick="document.getElementById('dialog-container').innerHTML=''" class="px-4 py-2.5 rounded-xl border font-bold text-sm">Cerrar</button><button class="px-5 py-2.5 rounded-xl bg-brand-600 text-white font-black text-sm">${editId ? 'Guardar cambios' : 'Crear métrica'}</button></div>
    </form></div>`;
  calcPreview(document.querySelector('#dialog-container form'));
}
function calcInsert(f) { if (!f.pick.value) return showToast('Elige una métrica', 'red'); calcAppend(f, `{${f.usePrev.checked ? 'prev:' : ''}${f.pick.value}}`); }
function calcOp(f, o) { calcAppend(f, { '−': '-', '×': '*', '÷': '/', '× 100': '* 100' }[o] || o); }
function calcAppend(f, t) { const ta = f.formula; ta.value = (ta.value.trim() + ' ' + t).trim(); calcPreview(f); ta.focus(); }
function calcPreview(f) {
  const el = document.getElementById('calc-preview'); if (!el || !f) return;
  const fm = f.formula.value.trim(); if (!fm) { el.innerHTML = '<span class="text-gray-400">Inserta métricas y operaciones para ver el resultado.</span>'; return; }
  const v = evalCalc(fm, exValues());
  el.innerHTML = `<div class="text-xs text-gray-500 mb-1">${prettyFormula(fm)}</div>${v === null ? (/\{prev:/.test(fm) ? '<b class="text-gray-600">Usa el periodo anterior: el valor aparece en las presentaciones.</b>' : '<b class="text-amber-700">No se puede calcular con los datos de este periodo (falta un dato, divide entre cero o la fórmula está incompleta).</b>') : `Resultado en este periodo: <b class="text-lg text-brand-700">${fmtUnit(v, f.unit.value)}</b>`}`;
}
function saveCalc(f, editId) {
  const fm = f.formula.value.trim();
  if (!/\{[a-z0-9_]+\.|\{prev:/.test(fm)) return showToast('La fórmula necesita al menos una métrica', 'red');
  if (!/^[0-9.+\-*/()\s]*$/.test(fm.replace(CALC_TOKEN, '1'))) return showToast('Solo se permiten métricas, números y + − × ÷ ( )', 'red');
  const c = getActiveClient(); c.calcMetrics ||= [];
  const def = { id: editId || ('m' + Date.now().toString(36)), label: f.label.value.trim(), unit: f.unit.value, formula: fm };
  const i = c.calcMetrics.findIndex(x => x.id === def.id); if (i >= 0) c.calcMetrics[i] = def; else c.calcMetrics.push(def);
  afterCalcChange(`"${def.label}" guardada`);
}
function addCalcPreset(p) { const c = getActiveClient(); (c.calcMetrics ||= []).push({ ...p }); afterCalcChange(`"${p.label}" agregada`); }
function deleteCalc(id) { const c = getActiveClient(); c.calcMetrics = (c.calcMetrics || []).filter(x => x.id !== id); c.explorer && (c.explorer.selected = (c.explorer.selected || []).filter(x => x !== 'calc.' + id)); afterCalcChange('Métrica eliminada'); }
async function afterCalcChange(msg) {
  saveState(); try { await pushState(); } catch (e) { /* se reintenta solo */ }
  showToast(msg, 'green'); document.getElementById('dialog-container').innerHTML = '';
  if (anaTab === 'metricas') { try { await loadExplore(true); } catch (e) { /* */ } renderExplorer(); }
  openCalcBuilder();
}
