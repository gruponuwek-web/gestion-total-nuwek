/* report-builder.js — Reporte al cliente: tú eliges qué métricas orgánicas y de pauta ve,
   y con qué métrica se mide el resultado de cada campaña (según su objetivo). */

let CATALOG = null;
async function loadCatalog() {
  if (CATALOG || !Server.online) return CATALOG;
  try { CATALOG = await api('/api/catalog'); } catch (e) { /* sin catálogo */ }
  return CATALOG;
}
const NET_ROW_KEY = { facebook: 'fb', instagram: 'ig' };
const campaignKeyOf = (ad) => `${ad.platform}:${ad.campaignId || ad.campaign}`;
const paidLabel = (k) => (CATALOG?.paid.find(p => p[0] === k) || [k, k])[1];
const paidFmt = (k) => (CATALOG?.paid.find(p => p[0] === k) || [])[2] || 'num';

function objectiveOf(ad) {
  if (ad.platform === 'TikTok Ads' && ad.objective === 'VIDEO_VIEWS') return ['Reproducciones de video', 'video_views'];
  if (ad.platform === 'TikTok Ads' && ad.objective === 'LEAD_GENERATION') return ['Clientes potenciales', 'leads'];
  return CATALOG?.objectives?.[ad.objective] || [ad.objective ? ad.objective.replace(/_/g, ' ').toLowerCase() : 'Sin objetivo', 'clicks'];
}
/** Igual que computeCampaign del servidor. */
function computeCampaignClient(ad, chosen) {
  const m = { ...(ad.metrics || {}) };
  m.spend ??= ad.spend; m.impressions ??= ad.imp; m.reach ??= ad.reach; m.clicks ??= ad.clicks; m.leads ??= ad.leads;
  if (m.impressions && m.spend !== undefined) m.cpm ??= +((m.spend / m.impressions) * 1000).toFixed(2);
  if (m.clicks && m.spend !== undefined) m.cpc ??= +(m.spend / m.clicks).toFixed(2);
  if (m.spend && m.purchase_value) m.roas = +(m.purchase_value / m.spend).toFixed(2);
  const [objectiveLabel, def] = objectiveOf(ad);
  const resultKey = chosen || def; const result = Number(m[resultKey]) || 0;
  m.result = result; m.cost_per_result = result ? +(m.spend / result).toFixed(2) : 0;
  return { ...ad, metrics: m, objectiveLabel, defaultResult: def, resultKey, resultLabel: paidLabel(resultKey) };
}
function fmtBy(v, kind) {
  if (v === null || v === undefined) return '—';
  if (kind === 'money') return money(v);
  if (kind === 'pct') return (Number(v) || 0).toFixed(2) + '%';
  if (kind === 'dec') return (Number(v) || 0).toFixed(2);
  return fmt(v);
}

function reportCfg(c) {
  c.report ||= {};
  const r = c.report;
  r.organic ||= JSON.parse(JSON.stringify(CATALOG?.defaults?.organic || {}));
  r.paidColumns ||= [...(CATALOG?.defaults?.paidColumns || ['spend', 'impressions', 'result', 'cost_per_result'])];
  r.campaigns ||= {};
  r.period ||= 'all';
  return r;
}

async function renderReportBuilder() {
  const el = document.getElementById('report-builder'); if (!el) return;
  const c = getActiveClient(); if (!c) return;
  if (!Server.online) { el.innerHTML = '<div class="bg-white border rounded-3xl p-8 text-center font-bold text-gray-500">Abre el panel desde el servidor para armar el reporte del cliente.</div>'; return; }
  await loadCatalog();
  if (!CATALOG) { el.innerHTML = '<div class="bg-red-50 border border-red-200 rounded-2xl p-5 font-bold text-red-700">No se pudo cargar el catálogo de métricas. <button class="underline" onclick="CATALOG=null; renderReportBuilder()">Reintentar</button></div>'; return; }
  const A = getAnalytics(c); const cfg = reportCfg(c);
  const rowsAll = A.monthly || [];
  const nets = Object.keys(CATALOG.organic).filter(n => rowsAll.some(r => r[NET_ROW_KEY[n] || n]));
  const hasData = (net, k) => rowsAll.some(r => { const row = r[NET_ROW_KEY[net] || net] || {}; return row[k] !== undefined || (k === 'engRate' && row.reach) || (k === 'convRate' && row.sessions) || (k === 'deliveryRate' && row.sent); });
  const ads = (A.ads || []).map(ad => ({ key: campaignKeyOf(ad), cfg: cfg.campaigns[campaignKeyOf(ad)] || {}, ...computeCampaignClient(ad, (cfg.campaigns[campaignKeyOf(ad)] || {}).result) }));
  const chip = (on, onclick, label, disabled, title = '') => `<button type="button" onclick="${onclick}" ${disabled ? 'disabled' : ''} aria-pressed="${on}" title="${esc(title)}" class="text-xs font-bold px-3 py-1.5 rounded-full border transition-colors ${on ? 'bg-brand-600 border-brand-600 text-white' : disabled ? 'bg-gray-50 border-gray-200 text-gray-300' : 'bg-white border-gray-300 text-gray-700 hover:border-brand-400'}">${on ? '<i class="ph ph-check"></i> ' : ''}${esc(label)}</button>`;

  el.innerHTML = `
    <div class="bg-white rounded-3xl border border-gray-200 p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
      <div><h3 class="text-lg font-black text-gray-900">Lo que verá ${esc(c.name)} en su reporte</h3><p class="text-sm text-gray-500">Marca las métricas que le llegan al cliente. Lo que no marques nunca sale del servidor.</p></div>
      <div class="flex flex-wrap gap-3"><button onclick="openReportPreview(false)" class="bg-white border border-gray-300 hover:bg-gray-50 px-4 py-2.5 rounded-xl text-sm font-black"><i class="ph ph-eye"></i> Vista previa</button>
        <button onclick="openReportPreview(true)" class="bg-brand-600 hover:bg-brand-700 text-white px-5 py-2.5 rounded-xl text-sm font-black"><i class="ph ph-paper-plane-tilt"></i> Enviar al cliente</button></div>
    </div>

    <div class="grid grid-cols-1 md:grid-cols-[220px_1fr] gap-6 bg-white rounded-3xl border border-gray-200 p-6">
      <div><label for="rb-period" class="block text-[10px] font-black text-gray-500 uppercase mb-2">Periodo del reporte</label>
        <select id="rb-period" onchange="setReportCfg('period', this.value)" class="w-full text-sm font-bold border-gray-300 rounded-xl p-3 border bg-gray-50">
          <option value="1" ${cfg.period === '1' ? 'selected' : ''}>Mes actual</option><option value="3" ${cfg.period === '3' ? 'selected' : ''}>Últimos 3 meses</option><option value="6" ${cfg.period === '6' ? 'selected' : ''}>Últimos 6 meses</option><option value="all" ${cfg.period === 'all' ? 'selected' : ''}>Todo lo sincronizado</option></select></div>
      <div><label for="rb-notes" class="block text-[10px] font-black text-gray-500 uppercase mb-2">Conclusiones y próximos pasos (lo lee el cliente)</label>
        <textarea id="rb-notes" rows="3" oninput="setReportCfg('notes', this.value, true)" class="w-full text-sm border-gray-300 rounded-xl p-3 border bg-gray-50 focus:bg-white" placeholder="Ej. El alcance creció 32% gracias a los Reels educativos. Próximo mes: reforzar campaña de mensajes a WhatsApp.">${esc(cfg.notes || '')}</textarea></div>
    </div>

    <section class="bg-white rounded-3xl border border-gray-200 p-6" aria-labelledby="rb-org">
      <h3 id="rb-org" class="font-black text-gray-900 text-lg mb-1">Orgánico</h3>
      <p class="text-xs text-gray-500 mb-5">Las métricas en gris no tienen datos todavía para este cliente.</p>
      ${nets.length ? orderNets(nets, cfg).map((net, ni, arr) => { const sel = cfg.organic[net] || []; const def = CATALOG.organic[net]; const ch = (cfg.charts ||= {})[net] || {}; const numSel = sel.filter(k => (def.metrics.find(m => m[0] === k) || [])[2] !== 'pct'); return `
        <div class="py-4 border-t border-gray-100 first:border-0">
          <div class="flex flex-wrap items-center gap-3 mb-3"><h4 class="font-black text-sm">${esc(def.name)}</h4>
            <button type="button" class="text-[11px] font-bold text-brand-600 hover:underline" onclick="setOrganicAll('${net}', true)">Todas</button>
            <button type="button" class="text-[11px] font-bold text-gray-500 hover:underline" onclick="setOrganicAll('${net}', false)">Ninguna</button>
            ${sel.length ? '' : '<span class="text-[11px] font-bold text-amber-600">No aparecerá en el reporte</span>'}</div>
          <div class="flex flex-wrap gap-2">${def.metrics.map(([k, label]) => chip(sel.includes(k), `toggleOrganic('${net}','${k}')`, label, !hasData(net, k) && !sel.includes(k), hasData(net, k) ? '' : 'Sin datos todavía')).join('')}</div>
          ${sel.length > 1 ? `<div class="mt-3"><p class="text-[10px] font-black uppercase text-gray-400 mb-1.5"><i class="ph ph-arrows-out-cardinal"></i> Orden en el reporte (arrastra o usa las flechas)</p>
            <ol class="flex flex-wrap gap-2" aria-label="Orden de métricas de ${esc(def.name)}">${sel.map((k, i) => `<li draggable="true" ondragstart="rbDrag(event,'${net}',${i})" ondragover="event.preventDefault()" ondrop="rbDrop(event,'${net}',${i})" class="flex items-center gap-1 bg-brand-600 text-white text-xs font-bold rounded-full pl-1 pr-1 py-1 cursor-grab">
              <button type="button" ${i ? '' : 'disabled'} onclick="moveMetric('${net}',${i},-1)" class="w-6 h-6 rounded-full hover:bg-white/20 disabled:opacity-30" aria-label="Mover antes"><i class="ph ph-caret-left"></i></button>
              <span class="px-1">${i + 1}. ${esc((def.metrics.find(m => m[0] === k) || [k, k])[1])}</span>
              <button type="button" ${i < sel.length - 1 ? '' : 'disabled'} onclick="moveMetric('${net}',${i},1)" class="w-6 h-6 rounded-full hover:bg-white/20 disabled:opacity-30" aria-label="Mover después"><i class="ph ph-caret-right"></i></button></li>`).join('')}</ol></div>` : ''}
          ${sel.length ? `<div class="mt-3 flex flex-wrap items-center gap-2 text-xs font-bold text-gray-600"><span><i class="ph ph-chart-bar"></i> Gráfica:</span>
            <label class="sr-only" for="rbc-m-${net}">Métrica de la gráfica</label><select id="rbc-m-${net}" onchange="setChart('${net}','metric',this.value)" class="border rounded-lg px-2 py-1">${'<option value="">Automática</option>' + numSel.map(k => `<option value="${k}" ${ch.metric === k ? 'selected' : ''}>${esc((def.metrics.find(m => m[0] === k) || [k, k])[1])}</option>`).join('')}</select>
            ${[['bars', 'Barras', 'chart-bar'], ['line', 'Línea', 'chart-line'], ['none', 'Sin gráfica', 'prohibit']].map(([v, l, ic]) => `<button type="button" onclick="setChart('${net}','type','${v}')" aria-pressed="${(ch.type || 'bars') === v}" class="px-2.5 py-1 rounded-lg border ${(ch.type || 'bars') === v ? 'bg-brand-600 text-white border-brand-600' : 'bg-white'}"><i class="ph ph-${ic}"></i> ${l}</button>`).join('')}
            ${arr.length > 1 ? `<span class="ml-auto flex gap-1"><button type="button" ${ni ? '' : 'disabled'} onclick="moveNet('${net}',-1)" class="px-2 py-1 rounded-lg border bg-white disabled:opacity-30" aria-label="Subir red"><i class="ph ph-arrow-up"></i> Subir red</button><button type="button" ${ni < arr.length - 1 ? '' : 'disabled'} onclick="moveNet('${net}',1)" class="px-2 py-1 rounded-lg border bg-white disabled:opacity-30" aria-label="Bajar red"><i class="ph ph-arrow-down"></i> Bajar</button></span>` : ''}</div>` : ''}
        </div>`; }).join('') : '<p class="text-sm text-gray-400 font-bold">Sin datos orgánicos. Conecta y sincroniza las redes del cliente.</p>'}
    </section>

    <section class="bg-white rounded-3xl border border-gray-200 p-6" aria-labelledby="rb-paid">
      <h3 id="rb-paid" class="font-black text-gray-900 text-lg mb-1">Pauta (Ads)</h3>
      <p class="text-xs text-gray-500 mb-4">Columnas de la tabla de campañas que verá el cliente:</p>
      <div class="flex flex-wrap gap-2 mb-3">${CATALOG.paid.map(([k, label]) => chip(cfg.paidColumns.includes(k), `togglePaidCol('${k}')`, label, false)).join('')}</div>
      ${cfg.paidColumns.length > 1 ? `<p class="text-[10px] font-black uppercase text-gray-400 mb-1.5"><i class="ph ph-arrows-out-cardinal"></i> Orden de columnas</p><ol class="flex flex-wrap gap-2 mb-6">${cfg.paidColumns.map((k, i) => `<li class="flex items-center gap-1 bg-brand-600 text-white text-xs font-bold rounded-full px-1 py-1"><button type="button" ${i ? '' : 'disabled'} onclick="movePaid(${i},-1)" class="w-6 h-6 rounded-full hover:bg-white/20 disabled:opacity-30" aria-label="Mover antes"><i class="ph ph-caret-left"></i></button><span class="px-1">${i + 1}. ${esc(paidLabel(k))}</span><button type="button" ${i < cfg.paidColumns.length - 1 ? '' : 'disabled'} onclick="movePaid(${i},1)" class="w-6 h-6 rounded-full hover:bg-white/20 disabled:opacity-30" aria-label="Mover después"><i class="ph ph-caret-right"></i></button></li>`).join('')}</ol>` : '<div class="mb-6"></div>'}
      ${ads.length ? `<div class="overflow-x-auto"><table class="min-w-full text-sm divide-y divide-gray-200">
        <thead><tr class="text-left text-gray-500"><th class="px-3 py-3 font-black">Incluir</th><th class="px-3 py-3 font-black">Campaña</th><th class="px-3 py-3 font-black">Objetivo</th><th class="px-3 py-3 font-black">Medir resultado con</th><th class="px-3 py-3 font-black">Resultado</th><th class="px-3 py-3 font-black">Costo por resultado</th><th class="px-3 py-3 font-black">Inversión</th></tr></thead>
        <tbody class="divide-y divide-gray-100">${ads.map(ad => `<tr class="${ad.cfg.include === false ? 'opacity-50' : ''}">
          <td class="px-3 py-3"><label class="sr-only" for="inc-${esc(ad.key)}">Incluir ${esc(ad.campaign)}</label><input id="inc-${esc(ad.key)}" type="checkbox" class="w-4 h-4 accent-brand-600" ${ad.cfg.include === false ? '' : 'checked'} onchange="setCampaignCfg(${esc(JSON.stringify(ad.key))}, 'include', this.checked)"></td>
          <td class="px-3 py-3"><span class="font-black text-gray-900">${esc(ad.campaign)}</span><span class="block text-[10px] font-bold text-gray-400">${esc(ad.platform)}</span></td>
          <td class="px-3 py-3 text-xs font-bold">${esc(ad.objectiveLabel)}</td>
          <td class="px-3 py-3"><label class="sr-only" for="res-${esc(ad.key)}">Métrica de resultado</label><select id="res-${esc(ad.key)}" onchange="setCampaignCfg(${esc(JSON.stringify(ad.key))}, 'result', this.value)" class="text-xs font-bold border border-gray-300 rounded-lg px-2 py-1.5 bg-white max-w-[220px]">${CATALOG.resultOptions.map(k => `<option value="${k}" ${k === ad.resultKey ? 'selected' : ''}>${esc(paidLabel(k))}${k === ad.defaultResult ? ' ★' : ''} (${fmt(ad.metrics[k] || 0)})</option>`).join('')}</select></td>
          <td class="px-3 py-3 font-black text-brand-700">${fmt(ad.metrics.result)}<span class="block text-[10px] font-bold text-gray-400">${esc(ad.resultLabel)}</span></td>
          <td class="px-3 py-3 font-bold text-green-700">${ad.metrics.cost_per_result ? money(ad.metrics.cost_per_result) : '—'}</td>
          <td class="px-3 py-3 font-bold">${money(ad.metrics.spend)}</td></tr>`).join('')}</tbody></table></div>
        <p class="text-[11px] text-gray-500 mt-3">★ = métrica recomendada para el objetivo de la campaña. Entre paréntesis, el valor que tendría.</p>`
      : '<p class="text-sm text-gray-400 font-bold">Sin campañas. Conecta Meta Ads, Google Ads o TikTok Ads.</p>'}
    </section>`;
}

let reportSaveTimer = null;
function setReportCfg(k, v, quiet) {
  const c = getActiveClient(); reportCfg(c)[k] = v;
  clearTimeout(reportSaveTimer); reportSaveTimer = setTimeout(saveState, quiet ? 600 : 0);
  if (!quiet) renderReportBuilder();
}
function toggleOrganic(net, k) {
  const cfg = reportCfg(getActiveClient()); const l = (cfg.organic[net] ||= []);
  cfg.organic[net] = l.includes(k) ? l.filter(x => x !== k) : [...l, k];
  saveState(); renderReportBuilder();
}
function setOrganicAll(net, on) {
  const cfg = reportCfg(getActiveClient());
  cfg.organic[net] = on ? CATALOG.organic[net].metrics.map(m => m[0]) : [];
  saveState(); renderReportBuilder();
}
function togglePaidCol(k) {
  const cfg = reportCfg(getActiveClient());
  cfg.paidColumns = cfg.paidColumns.includes(k) ? cfg.paidColumns.filter(x => x !== k) : [...cfg.paidColumns, k];
  saveState(); renderReportBuilder();
}
function setCampaignCfg(key, k, v) {
  const cfg = reportCfg(getActiveClient());
  cfg.campaigns[key] = { ...(cfg.campaigns[key] || {}), [k]: v };
  saveState(); renderReportBuilder(); if (anaTab === 'pauta') renderAnalyticsData();
}

async function openReportPreview(send) {
  const c = getActiveClient();
  try {
    await pushState();
    const list = await api(`/api/clients/${encodeURIComponent(c.id)}/shares?type=report`);
    const share = list[0] || await createShare('report', {}, 'Reporte de resultados', 180);
    if (!send) { window.open(share.url, '_blank', 'noopener'); return; }
    showShareModal({ title: 'Enviar reporte al cliente', share, message: `Hola, te compartimos el reporte de resultados de ${c.name}:`, note: 'El link siempre muestra los datos más recientes con las métricas que elegiste aquí. El cliente puede descargarlo en PDF.' });
  } catch (e) { showToast(e.message, 'red'); }
}

// ---------------------------------------------------------------- orden y gráficas del reporte
function orderNets(nets, cfg) { const o = cfg.netOrder || []; return [...nets].sort((a, b) => (o.indexOf(a) + 1 || 99) - (o.indexOf(b) + 1 || 99) || nets.indexOf(a) - nets.indexOf(b)); }
function moveNet(net, d) {
  const cfg = reportCfg(getActiveClient()); const A = getAnalytics(getActiveClient());
  const nets = orderNets(Object.keys(CATALOG.organic).filter(n => (A.monthly || []).some(r => r[NET_ROW_KEY[n] || n])), cfg);
  const i = nets.indexOf(net); const j = i + d; if (j < 0 || j >= nets.length) return;
  [nets[i], nets[j]] = [nets[j], nets[i]]; cfg.netOrder = nets; saveState(); renderReportBuilder();
}
function moveMetric(net, i, d) {
  const cfg = reportCfg(getActiveClient()); const l = cfg.organic[net]; const j = i + d; if (!l || j < 0 || j >= l.length) return;
  [l[i], l[j]] = [l[j], l[i]]; saveState(); renderReportBuilder();
}
let rbDragFrom = null;
function rbDrag(ev, net, i) { rbDragFrom = { net, i }; ev.dataTransfer.effectAllowed = 'move'; ev.dataTransfer.setData('text/plain', String(i)); }
function rbDrop(ev, net, i) {
  ev.preventDefault(); const f = rbDragFrom; rbDragFrom = null; if (!f || f.net !== net || f.i === i) return;
  const l = reportCfg(getActiveClient()).organic[net]; const [x] = l.splice(f.i, 1); l.splice(i, 0, x); saveState(); renderReportBuilder();
}
function movePaid(i, d) { const cfg = reportCfg(getActiveClient()); const l = cfg.paidColumns; const j = i + d; if (j < 0 || j >= l.length) return; [l[i], l[j]] = [l[j], l[i]]; saveState(); renderReportBuilder(); }
function setChart(net, k, v) { const cfg = reportCfg(getActiveClient()); cfg.charts ||= {}; cfg.charts[net] = { ...(cfg.charts[net] || {}), [k]: v }; saveState(); renderReportBuilder(); }
