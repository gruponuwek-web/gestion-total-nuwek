/* live-public.js — Actualiza en vivo los links del cliente / diseño / presentación.
   Cuando alguien comenta, aprueba o sube un arte, la página se refresca sola sin perder
   lo que estás escribiendo. */
window.LivePublic = {
  /** api: ruta del link; refresh(): vuelve a pedir los datos y redibuja. */
  start(api, refresh) {
    let t = null, busy = false;
    const run = async () => {
      if (window.VideoGuard?.playing()) { clearTimeout(t); t = setTimeout(run, 2000); return; } // no se corta el video que están viendo
      if (busy) return; busy = true;
      try { await LivePublic.keepForm(refresh); } finally { busy = false; }
    };
    const kick = () => { clearTimeout(t); t = setTimeout(run, 500); };
    if (window.EventSource) {
      const es = new EventSource(api + '/live');
      es.addEventListener('update', kick);
      es.onerror = () => { /* el navegador reintenta solo */ };
    }
    setInterval(() => { if (!document.hidden) kick(); }, 90000); // respaldo por si se corta la conexión
    document.addEventListener('visibilitychange', () => { if (!document.hidden) kick(); });
  },
  /** Redibuja conservando textos escritos, foco y posición del scroll. */
  async keepForm(fn) {
    const vals = {}; document.querySelectorAll('textarea[id], input[id]').forEach(el => { if (el.type !== 'file' && el.value) vals[el.id] = el.value; });
    const act = document.activeElement; const focus = act?.id || null; const sel = focus && act.selectionStart != null ? [act.selectionStart, act.selectionEnd] : null;
    const y = scrollY;
    await fn();
    for (const [id, v] of Object.entries(vals)) { const el = document.getElementById(id); if (el && !el.value) el.value = v; }
    if (focus) { const el = document.getElementById(focus); if (el) { el.focus({ preventScroll: true }); if (sel) try { el.setSelectionRange(...sel); } catch { /* */ } } }
    scrollTo(0, y);
  },
};
