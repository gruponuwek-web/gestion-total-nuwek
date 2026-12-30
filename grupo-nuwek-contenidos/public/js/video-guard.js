/* video-guard.js — Un video deja de sonar cuando ya no se está viendo.
   · se pausa al salir de la pantalla con el scroll, o al ocultarse la vista donde estaba
   · se pausa al cambiar de diapositiva o al abrir otra ventana encima
   · se pausa al cambiar de pestaña del navegador
   · solo suena uno a la vez (la comparación de versiones sí reproduce dos juntos)
   Nunca se reanuda solo: la persona vuelve a darle play. */
(function () {
  const playing = new Set();
  const full = () => document.fullscreenElement || document.webkitFullscreenElement;
  const inFull = (v) => v.webkitDisplayingFullscreen || (full() && (full() === v || full().contains(v)));
  const pause = (v) => { try { v.pause(); } catch { /* ya no existe */ } };
  const io = new IntersectionObserver((list) => {
    for (const x of list) {
      if (x.target.paused || (inFull(x.target) && x.isIntersecting) || x.target.webkitDisplayingFullscreen) continue;
      // visible menos de un tercio (o de un tercio de la pantalla, si el video es más alto que ella)
      const tall = Math.min(x.boundingClientRect.height || 1, innerHeight);
      if (!x.isIntersecting || x.intersectionRect.height < tall * 0.35 || x.intersectionRatio * x.boundingClientRect.width < x.boundingClientRect.width * 0.1) pause(x.target);
    }
  }, { threshold: [0, .1, .2, .3, .4, .5, .6, .7, .8, .9, 1] });
  const mo = new MutationObserver(() => { for (const v of playing) if (!v.isConnected) { pause(v); drop(v); } });
  function drop(v) { playing.delete(v); io.unobserve(v); if (!playing.size) mo.disconnect(); }
  document.addEventListener('play', (ev) => {
    const v = ev.target; if (v.tagName !== 'VIDEO') return;
    const pair = v.closest('#rv-root');
    for (const o of [...playing]) if (o !== v && !(pair && pair.contains(o))) pause(o);
    if (!playing.size) mo.observe(document.documentElement, { childList: true, subtree: true });
    playing.add(v); io.unobserve(v); io.observe(v);
  }, true);
  for (const k of ['pause', 'ended', 'emptied']) document.addEventListener(k, (ev) => { if (playing.has(ev.target) && (k !== 'pause' || ev.target.paused)) drop(ev.target); }, true);
  document.addEventListener('visibilitychange', () => { if (document.hidden) [...playing].forEach(pause); }); // otra pestaña o app
  window.VideoGuard = { pauseAll: () => [...playing].forEach(pause), playing: () => [...playing].some(v => v.isConnected && !v.paused) };
})();
