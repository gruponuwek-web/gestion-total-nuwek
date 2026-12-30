/* analytics.js — "Reportes & BI" con datos reales de las conexiones (sin pegar tokens). */

const NET = {
  fb: { name: 'Facebook', icon: 'facebook-logo', color: '#0866ff' },
  ig: { name: 'Instagram', icon: 'instagram-logo', color: '#d6249f' },
  tiktok: { name: 'TikTok', icon: 'tiktok-logo', color: '#111' },
  youtube: { name: 'YouTube', icon: 'youtube-logo', color: '#ff0000' },
  linkedin: { name: 'LinkedIn', icon: 'linkedin-logo', color: '#0a66c2' },
  x: { name: 'X', icon: 'x-logo', color: '#111' },
};
const SOCIAL = Object.keys(NET);
const FOLLOWER_KEY = { fb: 'facebook', ig: 'instagram', tiktok: 'tiktok', youtube: 'youtube', linkedin: 'linkedin', x: 'x' };

function getAnalytics(c) {
  return Server.analytics[c.id] || c.analytics || { monthly: [], ads: [], totalFollowers: 0 };
}
async function loadClientAnalytics(id) {
  if (!Server.online) return;
  try { await loadCatalog(); Server.analytics[id] = await api(`/api/clients/${encodeURIComponent(id)}/analytics`); } catch (e) { /* conserva lo anterior */ }
}

function periodRows(A) {
  const per = state.analyticsFilter.period || 'all';
  const rows = A.monthly || [];
  return per === 'all' ? rows : rows.slice(-Number(per));
}
function changeAnalyticsPeriod(v) { state.analyticsFilter.period = v; saveState(); renderAnalyticsData(); }

function updateAnalyticsHeader() {
  const c = getActiveClient(); const el = document.getElementById('ana-sync-meta'); if (!c || !el) return;
  const A = getAnalytics(c);
  el.innerHTML = A.source === 'api'
    ? `Última sincronización: ${ago(A.lastSync)}${A.hasDemo ? ' · <span class="text-amber-600">incluye datos de demostración</span>' : ''}`
    : (Server.online ? 'Sin datos de API todavía' : 'Modo sin servidor');
}

async function syncClientMetrics() {
  const c = getActiveClient();
  if (!c) return showToast('Selecciona un cliente', 'red');
  if (!Server.online) return showToast('Abre el panel desde el servidor (npm start) para sincronizar.', 'red');
  const btn = document.getElementById('btn-sync-metrics');
  if (btn) { btn.setAttribute('aria-busy', 'true'); btn.innerHTML = '<i class="ph ph-circle-notch spin"></i> Sincronizando…'; }
  try {
    const r = await api(`/api/clients/${encodeURIComponent(c.id)}/sync`, { method: 'POST' });
    Server.analytics[c.id] = r.analytics;
    if (!r.results.length) {
      showToast('Este cliente no tiene redes conectadas. Conéctalas en "Conexiones".', 'red');
    } else {
      const bad = r.results.filter(x => x.ok === false);
      showToast(bad.length ? `${r.results.length - bad.length} red(es) al día · ${bad.length} con error (revisa Conexiones)` : `Métricas actualizadas de ${r.results.length} conexión(es)`, bad.length ? 'red' : 'green');
    }
  } catch (e) { showToast(e.message, 'red'); }
  if (btn) { btn.removeAttribute('aria-busy'); btn.innerHTML = '<i class="ph ph-arrows-clockwise"></i> Sincronizar'; }
  renderAnalyticsData(); updateAnalyticsHeader(); refreshServerSide();
}
// Compatibilidad con el botón anterior
function simulateApiSync() { syncClientMetrics(); }

const v = (row, net, k) => (row[net] && row[net][k]) || 0;
const dash = (x) => (x === undefined || x === null ? '<span class="text-gray-300" title="No disponible en la API">—</span>' : fmt(x));

function renderAnalyticsData() {
  const c = getActiveClient(); if (!c) return;
  const A = getAnalytics(c);
  const p = state.analyticsFilter.platform || 'ambas';
  const M = periodRows(A);
  const nets = p === 'ambas' ? SOCIAL : [p];
  const sum = (k) => M.reduce((s, row) => s + nets.reduce((a, n) => a + v(row, n, k), 0), 0);

  // Estado vacío útil
  const banner = document.getElementById('analytics-empty-banner');
  if (banner) {
    if (!(A.monthly || []).length) {
      banner.className = 'mb-6 bg-white border border-gray-200 rounded-3xl p-8 text-center';
      banner.innerHTML = `<i class="ph ph-plugs-connected text-5xl text-brand-500" aria-hidden="true"></i><h3 class="text-lg font-black mt-3">Aún no hay métricas de ${esc(c.name)}</h3>
        <p class="text-sm text-gray-500 mt-1 max-w-md mx-auto">Conecta sus redes una sola vez (o mándale el link al cliente). Después, las métricas se actualizan solas cada día.</p>
        <button onclick="switchView('connections')" class="mt-5 bg-brand-600 text-white px-5 py-3 rounded-xl text-sm font-black hover:bg-black">Ir a Conexiones</button>`;
    } else banner.className = 'hidden';
  }

  if (anaTab === 'resumen') {
    const followers = p === 'ambas' ? (A.totalFollowers || 0) : ((A.followersByNetwork || {})[FOLLOWER_KEY[p]] || 0);
    const reach = sum('reach'); const views = sum('views');
    const ads = A.ads || [];
    const cfgC = c.report?.campaigns || {};
    const comp = ads.map(ad => computeCampaignClient(ad, (cfgC[campaignKeyOf(ad)] || {}).result));
    const spend = comp.reduce((s, a) => s + (a.metrics.spend || 0), 0); const leads = comp.reduce((s, a) => s + (a.metrics.result || 0), 0);
    document.getElementById('res-followers').textContent = fmt(followers);
    document.getElementById('res-reach').textContent = reach >= 1000 ? (reach / 1000).toFixed(1) + 'k' : fmt(reach);
    document.getElementById('res-reach-freq').textContent = views ? `${fmt(views)} visualizaciones` : 'Personas alcanzadas';
    document.getElementById('res-spend').textContent = money(spend);
    document.getElementById('res-spend-cpr').textContent = leads ? `Costo promedio por resultado: ${money(spend / leads)} · ${fmt(leads)} resultados` : 'Sin resultados registrados';

    const gChart = document.getElementById('growth-chart'); const labels = document.getElementById('growth-chart-labels');
    const engOf = (row) => nets.reduce((a, n) => a + v(row, n, 'eng'), 0);
    const valid = M.filter(row => engOf(row) > 0).slice(-6);
    if (gChart && labels) {
      if (valid.length) {
        const max = Math.max(...valid.map(engOf));
        gChart.innerHTML = valid.map(row => { const e = engOf(row); const h = max ? (e / max) * 100 : 0;
          return `<div class="flex-1 bg-brand-500 rounded-t-xl transition-all duration-500 hover:bg-brand-400 relative group flex items-end justify-center" style="height:${Math.max(5, h)}%" tabindex="0" aria-label="${esc(row.mes)}: ${fmt(e)} interacciones"><div class="absolute -top-8 bg-brand-600 text-white text-[10px] font-black px-2 py-1 rounded opacity-0 group-hover:opacity-100 group-focus:opacity-100 transition-opacity whitespace-nowrap z-10">${fmt(e)} int.</div></div>`; }).join('');
        labels.innerHTML = valid.map(row => `<span>${esc(row.mes.substring(0, 3))}</span>`).join('');
      } else { gChart.innerHTML = '<div class="w-full flex items-center justify-center text-gray-400 font-bold text-sm h-full">Sin interacciones en el periodo</div>'; labels.innerHTML = ''; }
    }
  }

  if (anaTab === 'audiencias') {
    if (chartInst1) chartInst1.destroy(); if (chartInst2) chartInst2.destroy(); chartInst1 = chartInst2 = null;
    const D = (A.demographics || {}).instagram || (A.demographics || {}).facebook;
    const empty = document.getElementById('demo-empty'); const canvas = document.getElementById('chart-demographics'); const loc = document.getElementById('demo-top-locations');
    if (!D) {
      empty.classList.remove('hidden'); canvas.classList.add('hidden');
      empty.textContent = 'La demografía llega al conectar Instagram (cuentas con 100+ seguidores).';
      loc.innerHTML = '';
    } else {
      empty.classList.add('hidden'); canvas.classList.remove('hidden');
      chartInst1 = new Chart(canvas, { type: 'bar', data: { labels: D.ages, datasets: [{ label: 'Hombres', data: D.male, backgroundColor: '#1a2f2a', borderRadius: 4 }, { label: 'Mujeres', data: D.female, backgroundColor: '#fbb03b', borderRadius: 4 }] }, options: { responsive: true, scales: { y: { beginAtZero: true } }, plugins: { legend: { position: 'bottom' } } } });
      const m = D.male.reduce((a, b) => a + b, 0), f = D.female.reduce((a, b) => a + b, 0), total = m + f + (D.other || 0);
      chartInst2 = new Chart(document.getElementById('chart-gender'), { type: 'doughnut', data: { labels: ['Hombres', 'Mujeres', 'Sin especificar'], datasets: [{ data: [m, f, D.other || 0], backgroundColor: ['#1a2f2a', '#fbb03b', '#cbd5e1'], borderWidth: 0 }] }, options: { responsive: true, cutout: '70%', plugins: { legend: { position: 'bottom' } } } });
      const topIdx = D.ages.map((a, i) => [a, D.male[i] + D.female[i]]).sort((a, b) => b[1] - a[1])[0];
      loc.innerHTML = `<div class="bg-gray-50 p-4 rounded-xl text-center"><p class="text-xs font-bold text-gray-500 mb-1">Edad principal</p><p class="font-black text-gray-900">${esc(topIdx[0])} (${total ? Math.round(topIdx[1] / total * 100) : 0}%)</p></div>
        <div class="bg-gray-50 p-4 rounded-xl text-center"><p class="text-xs font-bold text-gray-500 mb-1">Seguidores analizados</p><p class="font-black text-gray-900">${fmt(total)}</p></div>`;
    }
  }

  if (anaTab === 'organico') {
    document.getElementById('panel-org-fb').classList.toggle('hidden', !(p === 'ambas' || p === 'fb'));
    document.getElementById('panel-org-ig').classList.toggle('hidden', !(p === 'ambas' || p === 'ig'));
    const td = (x, cls = '') => `<td class="px-6 py-4 ${cls}">${x}</td>`;
    const pct = (a, b) => (b > 0 ? ((a / b) * 100).toFixed(2) + '%' : '—');
    const igRows = M.filter(r => r.ig);
    document.getElementById('tb-ig-tension').innerHTML = igRows.map(r => `<tr class="hover:bg-gray-50">${td(esc(r.mes), 'font-black')}${td(fmt(r.ig.shares))}${td(fmt(r.ig.comments))}${td(fmt(r.ig.saves))}${td(fmt(r.ig.likes))}${td(fmt(r.ig.newFollowers), 'font-bold text-brand-600')}</tr>`).join('') || '<tr><td colspan="6" class="p-4 text-center text-gray-400 font-bold">Sin datos de Instagram</td></tr>';
    document.getElementById('tb-ig-ret').innerHTML = igRows.map(r => {
      const ret = r.ig.rep3s !== undefined && r.ig.views ? (r.ig.rep3s / r.ig.views) * 100 : null;
      const badge = ret === null ? '<span class="text-gray-300">—</span>' : `<span class="px-2 py-1 rounded-md text-[10px] font-black ${ret >= 30 ? 'bg-green-100 text-green-700' : 'bg-yellow-100 text-yellow-700'}">${ret.toFixed(2)}%</span>`;
      return `<tr class="hover:bg-gray-50">${td(esc(r.mes), 'font-black')}${td(fmt(r.ig.views))}${td(fmt(r.ig.reach))}${td(badge)}${td(pct(r.ig.eng || 0, r.ig.reach || 0), 'font-bold')}</tr>`;
    }).join('') || '<tr><td colspan="5" class="p-4 text-center text-gray-400 font-bold">Sin datos de Instagram</td></tr>';
    const fbRows = M.filter(r => r.fb);
    document.getElementById('tb-fb-tension').innerHTML = fbRows.map(r => `<tr class="hover:bg-gray-50">${td(esc(r.mes), 'font-black')}${td(fmt(r.fb.shares))}${td(fmt(r.fb.comments))}${td(fmt(r.fb.linkClicks))}${td(fmt(r.fb.likes))}</tr>`).join('') || '<tr><td colspan="5" class="p-4 text-center text-gray-400 font-bold">Sin datos de Facebook</td></tr>';
    document.getElementById('tb-fb-ret').innerHTML = fbRows.map(r => `<tr class="hover:bg-gray-50">${td(esc(r.mes), 'font-black')}${td(fmt(r.fb.views))}${td(fmt(r.fb.reach))}${td(dash(r.fb.rep3s))}${td(fmt(r.fb.eng), 'font-bold')}${td(fmt(r.fb.newFollowers), 'font-bold text-brand-600')}</tr>`).join('') || '<tr><td colspan="6" class="p-4 text-center text-gray-400 font-bold">Sin datos de Facebook</td></tr>';
  }

  if (anaTab === 'pauta') {
    const cfg = c.report?.campaigns || {};
    const ads = (A.ads || []).map(ad => computeCampaignClient(ad, (cfg[campaignKeyOf(ad)] || {}).result));
    const tb = document.getElementById('tb-ads');
    const badge = { 'Meta Ads': 'bg-blue-50 text-blue-700', 'Google Ads': 'bg-yellow-50 text-yellow-800', 'TikTok Ads': 'bg-pink-50 text-pink-700' };
    tb.innerHTML = ads.length ? ads.slice().sort((a, b) => b.metrics.spend - a.metrics.spend).map(ad => `<tr class="hover:bg-gray-50 transition-colors">
        <td class="px-6 py-4"><span class="whitespace-nowrap text-[10px] font-black uppercase px-2 py-1 rounded ${badge[ad.platform] || 'bg-gray-100'}">${esc(ad.platform || 'Ads')}</span></td>
        <td class="px-6 py-4 font-black text-gray-900">${esc(ad.campaign)}<span class="block text-[10px] font-bold text-gray-400">${esc(ad.objectiveLabel)} · ${esc(ad.account || '')}</span></td>
        <td class="px-6 py-4">${fmt(ad.metrics.link_clicks || ad.metrics.clicks)}</td>
        <td class="px-6 py-4 font-bold text-brand-600">${fmt(ad.metrics.result)}<span class="block text-[10px] font-bold text-gray-400">${esc(ad.resultLabel)}</span></td>
        <td class="px-6 py-4">${fmt(ad.metrics.impressions)}</td><td class="px-6 py-4">${ad.metrics.reach ? fmt(ad.metrics.reach) : '—'}</td>
        <td class="px-6 py-4">${ad.metrics.ctr ? Number(ad.metrics.ctr).toFixed(2) + '%' : '—'}</td><td class="px-6 py-4 font-bold text-green-600">${ad.metrics.cost_per_result ? money(ad.metrics.cost_per_result) : '—'}</td><td class="px-6 py-4 font-bold">${money(ad.metrics.spend)}</td></tr>`).join('')
      : `<tr><td colspan="9" class="px-6 py-8 text-center bg-gray-50 text-gray-400 font-bold">Sin campañas. Conecta Meta Ads, Google Ads o TikTok Ads en Conexiones.</td></tr>`;
    const tot = (k) => ads.reduce((s, a) => s + (Number(a.metrics[k]) || 0), 0);
    const spend = tot('spend'), clicks = tot('clicks'), imp = tot('impressions'), pv = tot('purchase_value');
    const k = document.getElementById('ads-kpis');
    if (k) k.innerHTML = [['Inversión', money(spend)], ['Impresiones', fmt(imp)], ['CTR', imp ? (clicks / imp * 100).toFixed(2) + '%' : '—'], ['CPC', clicks ? money(spend / clicks) : '—'], ['CPM', imp ? money(spend / imp * 1000) : '—'], ...(pv ? [['ROAS', (pv / spend).toFixed(2)]] : [])]
      .map(([l, x]) => `<span class="bg-white border border-green-200 rounded-lg px-3 py-1 text-xs font-bold"><span class="text-gray-500">${l}</span> <span class="font-black text-gray-900">${x}</span></span>`).join('');
    const note = document.getElementById('ads-note');
    if (!note && tb) tb.closest('.overflow-x-auto').insertAdjacentHTML('afterend', '<p id="ads-note" class="px-8 py-4 text-xs text-gray-500 border-t border-gray-100">El <strong>resultado</strong> se mide según el objetivo de cada campaña. Puedes cambiar la métrica de cada una en la pestaña <button class="font-black text-brand-600 underline" onclick="switchAnalyticsTab(\'cliente\')">Reporte al cliente</button>.</p>');
  }

  if (anaTab === 'cliente') renderReportBuilder();
  if (anaTab === 'anuncios') renderCreatives();
  if (anaTab === 'metricas') loadCatalog().then(() => renderExplorer());
  if (anaTab === 'top') renderTopPosts();
  if (anaTab === 'presentaciones') renderDeckGallery();

  if (anaTab === 'redes') renderOtherNetworks(A, M);
}

function renderOtherNetworks(A, M) {
  const el = document.getElementById('redes-content'); if (!el) return;
  const table = (title, icon, color, cols, rows) => `<div class="bg-white rounded-3xl border border-gray-200 overflow-hidden shadow-sm">
    <div class="px-8 py-5 border-b border-gray-100 flex items-center gap-3"><span class="w-9 h-9 rounded-lg flex items-center justify-center text-white" style="background:${color}" aria-hidden="true"><i class="ph-fill ph-${icon}"></i></span><h3 class="font-black text-gray-900 text-lg">${title}</h3></div>
    <div class="overflow-x-auto"><table class="min-w-full divide-y divide-gray-200 text-sm"><thead><tr>${['Mes', ...cols.map(c => c[0])].map(h => `<th class="px-6 py-3 text-left font-black text-gray-500">${h}</th>`).join('')}</tr></thead>
    <tbody class="divide-y divide-gray-100">${rows.map(r => `<tr class="hover:bg-gray-50"><td class="px-6 py-4 font-black">${esc(r.mes)}</td>${cols.map(c => `<td class="px-6 py-4">${c[2] ? c[2](r) : fmt(r[c[1]])}</td>`).join('')}</tr>`).join('')}</tbody></table></div></div>`;
  const parts = [];
  const social = [['Seguidores', 'followers', r => r.followers === undefined ? '—' : fmt(r.followers)], ['Nuevos', 'newFollowers'], ['Visualizaciones', 'views'], ['Alcance', 'reach'], ['Interacciones', 'eng'], ['Posts', 'posts']];
  for (const net of ['tiktok', 'youtube', 'linkedin', 'x']) {
    const rows = M.filter(r => r[net]).map(r => ({ mes: r.mes, ...r[net] }));
    if (!rows.length) continue;
    const cols = net === 'youtube' ? [['Suscriptores', 'followers', r => r.followers === undefined ? '—' : fmt(r.followers)], ['Netos', 'newFollowers'], ['Vistas', 'views'], ['Minutos vistos', 'watchMinutes'], ['Interacciones', 'eng']] : social;
    parts.push(table(NET[net].name, NET[net].icon, NET[net].color, cols, rows));
  }
  const wa = M.filter(r => r.whatsapp).map(r => ({ mes: r.mes, ...r.whatsapp }));
  if (wa.length) parts.push(table('WhatsApp Business', 'whatsapp-logo', '#25d366', [['Enviados', 'sent'], ['Entregados', 'delivered'], ['% Entrega', 'x', r => r.sent ? (r.delivered / r.sent * 100).toFixed(1) + '%' : '—']], wa));
  const ga = M.filter(r => r.ga4).map(r => ({ mes: r.mes, ...r.ga4 }));
  if (ga.length) parts.push(table('Sitio web (Google Analytics 4)', 'chart-bar', '#e37400', [['Sesiones', 'sessions'], ['Usuarios', 'users'], ['Eventos clave', 'keyEvents'], ['Tasa conv.', 'x', r => r.sessions ? (r.keyEvents / r.sessions * 100).toFixed(2) + '%' : '—'], ['Desde redes (orgánico)', 'socialOrganic'], ['Desde redes (pagado)', 'socialPaid'], ['Búsqueda pagada', 'searchPaid']], ga));
  const adsM = ['meta_ads', 'google_ads', 'tiktok_ads'].flatMap(k => M.filter(r => r[k]).map(r => ({ mes: r.mes, plat: { meta_ads: 'Meta', google_ads: 'Google', tiktok_ads: 'TikTok' }[k], ...r[k] })));
  if (adsM.length) parts.push(table('Inversión publicitaria por mes', 'currency-circle-dollar', '#16a34a', [['Plataforma', 'plat', r => esc(r.plat)], ['Gasto', 'spend', r => money(r.spend)], ['Impresiones', 'impressions'], ['Clics', 'clicks'], ['Resultados', 'leads'], ['CPA', 'x', r => r.leads ? money(r.spend / r.leads) : '—']], adsM));
  el.innerHTML = parts.length ? `<div class="space-y-6">${parts.join('')}</div>` : `<div class="bg-white border border-gray-200 rounded-3xl p-10 text-center"><i class="ph ph-squares-four text-5xl text-gray-300" aria-hidden="true"></i><h3 class="font-black text-lg mt-3">Sin otras redes conectadas</h3><p class="text-sm text-gray-500 mt-1">TikTok, YouTube, LinkedIn, X, WhatsApp y Google Analytics aparecen aquí al conectarlos.</p><button onclick="switchView('connections')" class="mt-5 bg-brand-600 text-white px-5 py-3 rounded-xl text-sm font-black hover:bg-black">Ir a Conexiones</button></div>`;
}
