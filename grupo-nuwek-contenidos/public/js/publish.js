/* publish.js — Estado de publicación por red y "Publicar ya". */

const PUB_UI = {
  published: ['Publicado', 'bg-green-50 text-green-700 border-green-200', 'check-circle'],
  processing: ['Procesando', 'bg-blue-50 text-blue-700 border-blue-200', 'circle-notch'],
  publishing: ['Publicando', 'bg-blue-50 text-blue-700 border-blue-200', 'circle-notch'],
  failed: ['Falló', 'bg-red-50 text-red-700 border-red-200', 'warning-circle'],
  manual: ['Publicar manual', 'bg-amber-50 text-amber-700 border-amber-200', 'hand'],
  scheduled: ['Programado', 'bg-brand-50 text-brand-700 border-brand-200', 'clock'],
};
const postNets = (p) => (p.networks && p.networks.length ? p.networks : [p.platform]).filter(Boolean);
function publishLogsOf(p) {
  const nets = postNets(p);
  return nets.map(n => [n, Server.publishLog[`${p.id}:${n}`] || (nets.length === 1 ? Server.publishLog[p.id] : null)]);
}

function publishBadge(p) {
  if (!p) return '';
  const logs = publishLogsOf(p);
  const chips = logs.filter(([, l]) => l).map(([n, l]) => {
    const [label, cls, icon] = PUB_UI[l.status] || PUB_UI.scheduled;
    const title = l.error || l.warning ? `${n}: ${l.error || l.warning}` : `${n}: ${label}${l.demo ? ' (demo)' : ''}`;
    const inner = `<i class="ph ph-${icon}" aria-hidden="true"></i>${logs.length > 1 ? esc(n) + ' · ' : ''}${label}`;
    return l.permalink ? `<a href="${esc(l.permalink)}" target="_blank" rel="noopener" onclick="event.stopPropagation()" title="${esc(title)}" class="inline-flex items-center gap-1 text-[10px] font-black px-2 py-0.5 rounded border ${cls}">${inner} ↗</a>` : `<span title="${esc(title)}" class="inline-flex items-center gap-1 text-[10px] font-black px-2 py-0.5 rounded border ${cls}">${inner}</span>`;
  });
  if (!chips.length && p.autoPublish !== false && p.status === 'programado') {
    const [label, cls, icon] = PUB_UI.scheduled;
    chips.push(`<span title="Se publica ${esc(p.date)} ${esc(p.time || '09:00')}" class="inline-flex items-center gap-1 text-[10px] font-black px-2 py-0.5 rounded border ${cls}"><i class="ph ph-${icon}"></i>${label} ${esc(p.time || '')}</span>`);
  }
  return chips.length ? `<div class="mt-1.5 flex flex-wrap gap-1">${chips.join('')}</div>` : '';
}

async function publishNow() {
  const c = getActiveClient(); if (!c || !EP) return;
  if (!Server.online) return showToast('Abre el panel desde el servidor para publicar.', 'red');
  const draft = collectPost(); if (!draft) return;
  const auto = draft.networks.filter(n => NETWORKS[n].publish);
  if (!auto.length) return showToast('Ninguna de las redes elegidas se publica automáticamente.', 'red');
  const issues = publishProblems(draft); if (issues.length) return showToast(issues[0], 'red');
  openConfirm('Publicar ya', `Se publicará "${draft.internalTitle}" ahora en ${auto.join(', ')} con las cuentas conectadas de ${c.name}. No se puede deshacer desde aquí.`, async () => {
    const btn = document.getElementById('btn-publish-now');
    if (btn) { btn.setAttribute('aria-busy', 'true'); btn.innerHTML = '<i class="ph ph-circle-notch spin"></i> Publicando…'; }
    try {
      EP.status = 'programado'; const p = persistEP();
      await pushState();
      const r = await api(`/api/clients/${encodeURIComponent(c.id)}/posts/${encodeURIComponent(p.id)}/publish`, { method: 'POST', body: { post: p } });
      Object.entries(r).forEach(([n, e]) => { Server.publishLog[`${p.id}:${n}`] = e; });
      const failed = Object.entries(r).filter(([, e]) => e.status === 'failed');
      const ok = Object.entries(r).filter(([, e]) => ['published', 'processing'].includes(e.status));
      if (ok.length && !failed.length && !Object.values(r).some(e => e.status === 'manual' && e.reason)) { const cur = c.parrilla.find(x => x.id === p.id); cur.status = 'publicado'; EP.status = 'publicado'; saveState(); }
      const hand = Object.entries(r).filter(([, e]) => e.status === 'manual' && e.reason); const warn = Object.entries(r).find(([, e]) => e.warning);
      showToast(failed.length ? `${failed[0][0]}: ${failed[0][1].error}` : hand.length ? `${hand.map(x => x[0]).join(' y ')}: publícalo a mano, Meta no permite agregar ${hand[0][1].reason === 'link' ? 'el enlace' : 'colaboradores'} desde aquí` : warn ? `${warn[0]}: publicado. ${warn[1].warning}` : Object.values(r).some(e => e.demo) ? 'Publicación simulada (modo demo)' : 'Publicado correctamente', failed.length ? 'red' : 'green');
      epDirty = false; renderPostEditor();
    } catch (e) { showToast(e.message, 'red'); if (btn) { btn.removeAttribute('aria-busy'); btn.innerHTML = '<i class="ph ph-lightning"></i> Publicar ya'; } }
  }, { ok: 'Publicar ahora', tone: 'brand' });
}
