/* pdf-export.js — Descarga PDF real (a color, con gráficas e imágenes) sin depender del
   cuadro de impresión del navegador. Convierte cada slide o bloque en imagen y arma el PDF.
   Usa /vendor/html-to-image.js y /vendor/jspdf.umd.min.js (se cargan solo al descargar). */
(function () {
  const load = (src) => new Promise((ok, bad) => { if (document.querySelector(`script[src="${src}"]`)) return ok(); const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => bad(new Error('No se pudo cargar ' + src)); document.head.appendChild(s); });
  async function libs() { await load('/vendor/html-to-image.js'); await load('/vendor/jspdf.umd.min.js'); return { h2i: window.htmlToImage, JsPDF: window.jspdf.jsPDF }; }

  function overlay(doc = document) {
    const el = doc.createElement('div');
    el.setAttribute('role', 'status');
    el.style.cssText = 'position:fixed;inset:0;background:rgba(15,17,21,.6);display:flex;align-items:center;justify-content:center;z-index:99999;font:700 16px system-ui,sans-serif;color:#fff';
    el.innerHTML = '<div style="background:#111827;padding:22px 28px;border-radius:16px;text-align:center"><div class="t">Preparando PDF…</div><div style="font-size:12px;opacity:.7;margin-top:6px">No cierres esta pestaña</div></div>';
    doc.body.appendChild(el);
    return { set: (t) => { el.querySelector('.t').textContent = t; }, done: () => el.remove() };
  }
  const wait = (ms) => new Promise(r => setTimeout(r, ms));
  async function ready(root) {
    const imgs = [...root.querySelectorAll('img')].filter(i => !i.complete).map(i => new Promise(r => { i.onload = i.onerror = r; }));
    await Promise.race([Promise.all(imgs), wait(8000)]);
    try { await document.fonts.ready; } catch { /* */ }
    // Los videos se muestran con su primer cuadro como imagen
    for (const v of root.querySelectorAll('video')) {
      try {
        if (v.readyState < 2) await Promise.race([new Promise(r => v.addEventListener('loadeddata', r, { once: true })), wait(3000)]);
        const c = document.createElement('canvas'); c.width = v.videoWidth || 640; c.height = v.videoHeight || 360; c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
        const img = document.createElement('img'); img.src = c.toDataURL('image/jpeg', .85); img.style.cssText = v.style.cssText; img.className = v.className; img.style.objectFit = getComputedStyle(v).objectFit; img.style.width = '100%'; img.style.height = '100%';
        v.replaceWith(img);
      } catch { /* video de otro dominio: se deja como está */ }
    }
  }
  let fontCss = null;
  async function fonts(h2i, node) {
    if (fontCss !== null) return fontCss;
    try { fontCss = await h2i.getFontEmbedCSS(node, { preferredFontFormat: 'woff2' }); } catch { fontCss = ''; }
    return fontCss;
  }
  async function snap(h2i, node, opts) {
    const base = { pixelRatio: opts.pixelRatio || 1.6, backgroundColor: opts.bg || '#ffffff', cacheBust: false, quality: 0.9, fontEmbedCSS: await fonts(h2i, node), filter: (el) => !(el.classList && (el.classList.contains('noprint') || el.classList.contains('mk-ar') || el.classList.contains('mk-hint'))) };
    try { return await h2i.toJpeg(node, base); }
    catch { return h2i.toJpeg(node, { ...base, skipFonts: true }); }
  }
  const save = (pdf, name) => pdf.save(String(name || 'reporte').replace(/[\\/:*?"<>|]+/g, '-').slice(0, 120) + '.pdf');

  /** Presentación: una slide por página (16:9). slidesHtml: array de HTML de cada slide a 1280×720. */
  async function deck(slidesHtml, { filename, css = '' } = {}) {
    const ui = overlay();
    try {
      const { h2i, JsPDF } = await libs();
      const host = document.createElement('div');
      host.style.cssText = 'position:fixed;left:-20000px;top:0;width:1280px;z-index:-1';
      host.innerHTML = (css ? `<style>${css}</style>` : '') + slidesHtml.map(h => `<div class="pdf-pg" style="position:relative;width:1280px;height:720px;overflow:hidden;background:#fff">${h}</div>`).join('');
      host.querySelectorAll('.sl').forEach(s => { s.style.transform = 'none'; });
      host.querySelectorAll('.mk-ar,.mk-hint').forEach(x => x.remove());
      document.body.appendChild(host);
      await ready(host);
      const pdf = new JsPDF({ orientation: 'landscape', unit: 'px', format: [1280, 720], hotfixes: ['px_scaling'], compress: true });
      const pages = [...host.querySelectorAll('.pdf-pg')];
      for (let i = 0; i < pages.length; i++) {
        ui.set(`Generando PDF… ${i + 1} de ${pages.length}`);
        const img = await snap(h2i, pages[i], {});
        if (i) pdf.addPage([1280, 720], 'landscape');
        pdf.addImage(img, 'JPEG', 0, 0, 1280, 720, undefined, 'FAST');
      }
      host.remove(); save(pdf, filename); return true;
    } finally { ui.done(); }
  }

  /** Reporte vertical: acomoda cada bloque en hojas carta sin cortarlo a la mitad. */
  async function blocks(nodes, { filename, width = 820 } = {}) {
    const ui = overlay();
    try {
      const { h2i, JsPDF } = await libs();
      await ready(document.body);
      const pdf = new JsPDF({ orientation: 'portrait', unit: 'pt', format: 'letter', compress: true });
      const W = pdf.internal.pageSize.getWidth(), H = pdf.internal.pageSize.getHeight(), M = 28, CW = W - 2 * M;
      let y = M; let first = true;
      for (let i = 0; i < nodes.length; i++) {
        ui.set(`Generando PDF… ${i + 1} de ${nodes.length}`);
        const n = nodes[i]; const r = n.getBoundingClientRect(); if (!r.width || !r.height) continue;
        const img = await snap(h2i, n, { bg: getComputedStyle(document.body).backgroundColor || '#fff' });
        const scale = CW / Math.max(r.width, 1); let h = r.height * scale;
        if (h > H - 2 * M) { // bloque más alto que una hoja: se reduce para que quepa
          const s2 = (H - 2 * M) / h; h *= s2; const w = CW * s2;
          if (!first) { pdf.addPage(); y = M; }
          pdf.addImage(img, 'JPEG', M + (CW - w) / 2, y, w, h, undefined, 'FAST'); y += h + 12; first = false; continue;
        }
        if (y + h > H - M && !first) { pdf.addPage(); y = M; }
        pdf.addImage(img, 'JPEG', M, y, CW, h, undefined, 'FAST'); y += h + 12; first = false;
      }
      save(pdf, filename); return true;
    } finally { ui.done(); }
  }

  window.PdfExport = { deck, blocks };
})();
