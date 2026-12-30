/* pptx-export.js — Descarga la presentación como PowerPoint (.pptx) EDITABLE.
   Recorre cada slide ya dibujada (1280×720) y la reconstruye en PowerPoint:
   textos como cuadros de texto editables, fondos y tarjetas como formas, fotos como imágenes.
   Lo que no se puede reconstruir (gráficas SVG, vistas previas de redes, íconos) se inserta
   como imagen. Se abre en PowerPoint, Keynote y Google Slides.
   Usa /vendor/pptxgen.bundle.js y /vendor/html-to-image.js (se cargan solo al descargar). */
(function () {
  const load = (src) => new Promise((ok, bad) => { if (document.querySelector(`script[src="${src}"]`)) return ok(); const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => bad(new Error('No se pudo cargar ' + src)); document.head.appendChild(s); });
  const IN = 96; // px por pulgada: 1280 px = 13.33 in (formato panorámico)
  const inch = (px) => Math.round(px / IN * 1000) / 1000;

  function rgb(str) {
    const m = String(str || '').match(/rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)(?:[,\s/]+([\d.]+))?/);
    const c = !m && String(str || '').match(/color\(srgb\s+([\d.e-]+)\s+([\d.e-]+)\s+([\d.e-]+)(?:\s*\/\s*([\d.]+))?\)/); // resultado de color-mix()
    if (c) return { hex: [c[1], c[2], c[3]].map(n => Math.round(Math.min(1, Math.max(0, Number(n))) * 255).toString(16).padStart(2, '0')).join('').toUpperCase(), a: c[4] === undefined ? 1 : Number(c[4]) };
    if (!m) return null;
    const a = m[4] === undefined ? 1 : Number(m[4]);
    return { hex: [m[1], m[2], m[3]].map(n => Number(n).toString(16).padStart(2, '0')).join('').toUpperCase(), a };
  }
  const visible = (el) => { const cs = getComputedStyle(el); return cs.display !== 'none' && cs.visibility !== 'hidden' && Number(cs.opacity) > 0.05; };
  const RASTER = 'svg, canvas, video, .mk, .mk-feed, .sl-chart, .sl-donut';
  const ICON = 'i[class^="ph"], i[class*=" ph-"]'; // íconos de fuente: se omiten (en PowerPoint se verían como cuadros)
  const isInline = (el) => ['inline', 'inline-block', 'inline-flex'].includes(getComputedStyle(el).display) || ['B', 'STRONG', 'I', 'EM', 'SPAN', 'SMALL', 'A', 'BR', 'SUP', 'SUB', 'U'].includes(el.tagName);

  const withTimeout = (p, ms) => Promise.race([p, new Promise((_, bad) => setTimeout(() => bad(new Error('timeout')), ms))]);
  async function videoStill(v) {
    const poster = v.getAttribute('poster'); if (poster) return new URL(poster, location.href).href;
    try {
      if (v.readyState < 2) { v.preload = 'auto'; v.muted = true; v.load(); await withTimeout(new Promise(r => v.addEventListener('loadeddata', r, { once: true })), 8000); }
      const cv = document.createElement('canvas'); cv.width = v.videoWidth || 720; cv.height = v.videoHeight || 1280;
      cv.getContext('2d').drawImage(v, 0, 0, cv.width, cv.height); return cv.toDataURL('image/jpeg', 0.85);
    } catch { return null; }
  }
  // Fuentes de la web que PowerPoint no tiene: se cambian por una equivalente instalada
  const SYS = /^(arial|helvetica|calibri|cambria|georgia|times new roman|verdana|tahoma|trebuchet ms|segoe ui|garamond|century gothic|futura|avenir|montserrat|poppins|roboto|open sans|space grotesk|lato)$/i;
  const fontOf = (cs) => { const f = (cs.fontFamily.split(',')[0] || '').replace(/["']/g, '').trim(); if (SYS.test(f)) return f; return /serif/i.test(cs.fontFamily) && !/sans/i.test(cs.fontFamily) ? 'Georgia' : 'Arial'; };

  async function slideToPptx(pptx, h2i, root, fontCss) {
    const slide = pptx.addSlide();
    const R0 = root.getBoundingClientRect();
    const box = (el) => { const r = el.getBoundingClientRect(); return { x: inch(r.left - R0.left), y: inch(r.top - R0.top), w: inch(r.width), h: inch(r.height), pxw: r.width, pxh: r.height }; };
    const bg = rgb(getComputedStyle(root.querySelector('.sl, [data-slide-root]') || root).backgroundColor);
    if (bg && bg.a > 0) slide.background = { color: bg.hex };
    const bgImg = getComputedStyle(root.querySelector('.sl, [data-slide-root]') || root).backgroundImage;
    if (bgImg && bgImg !== 'none') { // degradados de fondo: se ponen como imagen de fondo
      const slEl = root.querySelector('.sl, [data-slide-root]') || root;
      try { slide.background = { data: await h2i.toPng(slEl, { pixelRatio: 1, fontEmbedCSS: fontCss, filter: (n) => n === slEl }) }; } catch { /* sigue con color */ }
    }
    const done = new Set();
    const polygon = (pts, color, opacity) => {
      if (!color) return;
      const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]); const x = Math.min(...xs), y = Math.min(...ys), w = Math.max(...xs) - x, h = Math.max(...ys) - y;
      slide.addShape(pptx.ShapeType.custGeom || 'custGeom', { x: inch(x), y: inch(y), w: inch(w), h: inch(h), fill: { color: color.hex, transparency: Math.round((1 - opacity * color.a) * 100) }, line: { type: 'none' },
        points: [...pts.map((p, i) => ({ x: inch(p[0] - x), y: inch(p[1] - y), moveTo: i === 0 })), { close: true }] });
    };
    const walk = async (el) => {
      if (!(el instanceof Element) || !visible(el) || el.matches(ICON)) return;
      const b = box(el); if (b.pxw < 2 || b.pxh < 2) return;
      // Diagonales de la portada: figuras nativas de PowerPoint, editables
      if (el.matches('svg.blob')) {
        const vb = el.viewBox.baseVal; const kx = b.pxw / vb.width, ky = b.pxh / vb.height;
        for (const pg of el.querySelectorAll('polygon')) polygon([...pg.points].map(p => [b.x * IN + p.x * kx, b.y * IN + p.y * ky]), rgb(getComputedStyle(pg).fill), Number(getComputedStyle(pg).opacity));
        return;
      }
      // Rombo de marca antes de cada antetítulo
      if (el.matches('.sl-kicker')) {
        const k = getComputedStyle(el, '::before'); const kw = parseFloat(k.width) || 9, kh = parseFloat(k.height) || 18;
        const x0 = b.x * IN, y0 = b.y * IN + (b.pxh - kh) / 2; const kc = rgb((k.backgroundImage.match(/(rgba?|color)\([^)]*\)/) || [])[0]);
        if (kc) polygon([[x0 + kw * .55, y0], [x0 + kw, y0], [x0 + kw * .45, y0 + kh], [x0, y0 + kh]], kc, 1);
      }
      // 1) bloques que se insertan como imagen
      if (el.tagName === 'VIDEO') { // videos: su portada o el primer cuadro
        const data = await videoStill(el);
        if (data) slide.addImage({ ...(data.startsWith('data:') ? { data } : { path: data }), x: b.x, y: b.y, w: b.w, h: b.h, sizing: { type: 'cover', w: b.w, h: b.h } });
        else slide.addShape(pptx.ShapeType.rect, { x: b.x, y: b.y, w: b.w, h: b.h, fill: { color: '111827' }, line: { type: 'none' } });
        return;
      }
      if (el.matches(RASTER)) {
        try {
          const data = await withTimeout(h2i.toPng(el, { pixelRatio: 2, fontEmbedCSS: fontCss, filter: (n) => !(n.classList && (n.classList.contains('mk-ar') || n.classList.contains('mk-hint') || n.classList.contains('mk-play'))) }), 20000);
          if (data && data.length > 2000) { slide.addImage({ data, x: b.x, y: b.y, w: b.w, h: b.h }); return; }
        } catch { /* no se pudo como imagen: se arma por partes abajo */ }
        if (el.tagName === 'svg' || el.tagName === 'SVG' || el.tagName === 'CANVAS') return;
        for (const c of el.children) await walk(c); // vista previa por partes: foto, textos e íconos
        return;
      }
      const cs = getComputedStyle(el);
      // 2) fondos y tarjetas como formas editables
      let fill = rgb(cs.backgroundColor);
      if ((!fill || !fill.a) && el !== root && !el.matches('.sl') && /^linear-gradient/.test(cs.backgroundImage)) fill = rgb((cs.backgroundImage.match(/(rgba?|color)\([^)]*\)/) || [])[0]); // marcadores sin foto
      const border = parseFloat(cs.borderTopWidth) > 0 ? rgb(cs.borderTopColor) : null;
      if (el !== root && ((fill && fill.a > 0.04 && (!bg || fill.hex !== bg.hex || el.matches('.sl-rank'))) || (border && border.a > 0.1))) {
        const radius = Math.min(parseFloat(cs.borderTopLeftRadius) || 0, b.pxh / 2);
        slide.addShape(radius > 2 ? pptx.ShapeType.roundRect : pptx.ShapeType.rect, {
          x: b.x, y: b.y, w: b.w, h: b.h,
          fill: fill && fill.a > 0.04 ? { color: fill.hex, transparency: Math.round((1 - fill.a) * 100) } : { type: 'none' },
          line: border && border.a > 0.1 ? { color: border.hex, width: Math.max(0.5, parseFloat(cs.borderTopWidth) * 0.75) } : { type: 'none' },
          rectRadius: radius > 2 ? Math.min(0.5, radius / Math.min(b.pxw, b.pxh)) : undefined,
        });
      }
      if (cs.backgroundImage && cs.backgroundImage.startsWith('url(') && el !== root) {
        const u = cs.backgroundImage.slice(4, -1).replace(/["']/g, '');
        try { slide.addImage({ path: new URL(u, location.href).href, x: b.x, y: b.y, w: b.w, h: b.h, sizing: { type: 'cover', w: b.w, h: b.h } }); } catch { /* */ }
      }
      // 3) fotos
      if (el.tagName === 'IMG') {
        try {
          const fit = cs.objectFit === 'contain' ? 'contain' : 'cover';
          slide.addImage({ path: new URL(el.getAttribute('src'), location.href).href, x: b.x, y: b.y, w: b.w, h: b.h, sizing: { type: fit, w: b.w, h: b.h } });
        } catch { /* */ }
        return;
      }
      // 4) textos: un cuadro editable por bloque de texto
      const kids = [...el.childNodes];
      const hasText = kids.some(n => n.nodeType === 3 && n.textContent.trim());
      const allInline = [...el.children].every(c => isInline(c));
      if (hasText && allInline && !done.has(el)) {
        done.add(el); el.querySelectorAll('*').forEach(c => done.add(c));
        const color = rgb(cs.color);
        const fs = parseFloat(cs.fontSize) * 0.75; // px → pt
        const runs = [];
        const push = (node, st) => {
          if (node.nodeType === 3) {
            if (/^pre/.test(getComputedStyle(node.parentElement).whiteSpace)) { // respeta los saltos de línea del copy
              const parts = node.textContent.split('\n');
              parts.forEach((t, k) => { if (t || k < parts.length - 1) runs.push({ text: t.replace(/[ \t]+/g, ' '), options: { ...st, breakLine: k < parts.length - 1 } }); });
              return;
            }
            const t = node.textContent.replace(/\s+/g, ' '); if (t) runs.push({ text: t, options: st }); return;
          }
          if (!(node instanceof Element) || !visible(node)) return;
          if (node.tagName === 'BR') { runs.push({ text: '', options: { ...st, breakLine: true } }); return; }
          if (node.matches(RASTER)) return;
          const c2 = getComputedStyle(node); const col = rgb(c2.color);
          const st2 = { ...st, bold: Number(c2.fontWeight) >= 600, italic: c2.fontStyle === 'italic', color: col?.hex || st.color, fontSize: Math.round(parseFloat(c2.fontSize) * 0.75 * 10) / 10 };
          node.childNodes.forEach(n => push(n, st2));
        };
        const base = { bold: Number(cs.fontWeight) >= 600, italic: cs.fontStyle === 'italic', color: color?.hex || '111111', fontSize: Math.round(fs * 10) / 10 };
        el.childNodes.forEach(n => push(n, base));
        if (cs.textTransform === 'uppercase') runs.forEach(r => { r.text = r.text.toUpperCase(); });
        if (runs.length && runs.some(r => r.text.trim())) {
          // caja exacta donde está el texto (sin íconos ni relleno)
          const rg = document.createRange(); let L = 1e9, T = 1e9, Rr = -1e9, Bt = -1e9;
          const tw = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
          for (let n = tw.nextNode(); n; n = tw.nextNode()) {
            if (!n.textContent.trim() || n.parentElement.closest(RASTER)) continue;
            rg.selectNodeContents(n); for (const r of rg.getClientRects()) { L = Math.min(L, r.left); T = Math.min(T, r.top); Rr = Math.max(Rr, r.right); Bt = Math.max(Bt, r.bottom); }
          }
          if (Rr < L) return;
          const align = ['center', 'right'].includes(cs.textAlign) ? cs.textAlign : 'left';
          // ancho: hasta donde llega su caja (así no se parte la línea si la fuente cambia un poco)
          const er = el.getBoundingClientRect(); const pr = parseFloat(cs.paddingRight) || 0, pl = parseFloat(cs.paddingLeft) || 0;
          const left = align === 'left' ? L : er.left + pl, right = align === 'right' ? Rr : er.right - pr;
          const w = Math.max(right - left, Rr - L) + 8;
          if (el.tagName === 'LI') slide.addShape(pptx.ShapeType.ellipse, { x: inch(L - R0.left - 22), y: inch(T - R0.top + parseFloat(cs.fontSize) * .5), w: inch(8), h: inch(8), fill: { color: rgb(getComputedStyle(el, '::marker').color)?.hex || '223C36' }, line: { type: 'none' } });
          const oneLine = Bt - T < parseFloat(cs.fontSize) * 2; // una sola línea: que no se parta si la fuente cambia
          slide.addText(runs, {
            x: inch(left - R0.left - (align === 'center' ? 4 : align === 'right' ? 8 : 0)), y: inch(T - R0.top), w: inch(w), h: inch(Bt - T + 2),
            margin: 0,
            fontFace: fontOf(cs),
            charSpacing: cs.letterSpacing && cs.letterSpacing !== 'normal' ? Math.round(parseFloat(cs.letterSpacing) * 0.75 * 10) / 10 : 0,
            align, valign: 'top',
            lineSpacingMultiple: cs.lineHeight !== 'normal' ? Math.max(0.8, Math.min(2, parseFloat(cs.lineHeight) / parseFloat(cs.fontSize))) : undefined,
            wrap: !oneLine, autoFit: false,
          });
        }
        // los íconos dentro del texto se agregan como imagen
        for (const ic of el.querySelectorAll(RASTER)) await walk(ic);
        return;
      }
      for (const c of el.children) await walk(c);
    };
    await walk(root.querySelector('.sl, [data-slide-root]') || root);
  }

  /** Núcleo común: count slides; htmlOf(i) devuelve el HTML (1280×720) de cada una; notesOf(i) sus notas. */
  async function build(count, htmlOf, notesOf, meta) {
    const ui = document.createElement('div');
    ui.setAttribute('role', 'status');
    ui.style.cssText = 'position:fixed;inset:0;background:rgba(15,17,21,.6);display:flex;align-items:center;justify-content:center;z-index:99999;font:700 16px system-ui,sans-serif;color:#fff';
    ui.innerHTML = '<div style="background:#111827;padding:22px 28px;border-radius:16px;text-align:center"><div class="t">Preparando PowerPoint…</div><div style="font-size:12px;opacity:.7;margin-top:6px">Textos editables · no cierres esta pestaña</div></div>';
    document.body.appendChild(ui);
    const host = document.createElement('div');
    try {
      await load('/vendor/pptxgen.bundle.js'); await load('/vendor/html-to-image.js');
      const pptx = new window.PptxGenJS(); pptx.layout = 'LAYOUT_WIDE';
      pptx.title = meta.title || 'Presentación'; pptx.company = meta.company || 'Grupo Nuwek';
      host.style.cssText = 'position:fixed;left:0;top:0;width:1280px;height:720px;z-index:-1;opacity:1;pointer-events:none;overflow:hidden';
      document.body.appendChild(host);
      let fontCss = ''; try { fontCss = await window.htmlToImage.getFontEmbedCSS(document.body, { preferredFontFormat: 'woff2' }); } catch { /* */ }
      for (let i = 0; i < count; i++) {
        ui.querySelector('.t').textContent = `Preparando PowerPoint… ${i + 1} de ${count}`;
        host.innerHTML = `<div class="sl-frame" style="width:1280px;height:720px;border-radius:0;box-shadow:none;position:relative;overflow:hidden">${htmlOf(i)}</div>`;
        host.querySelectorAll('.sl').forEach(s => { s.style.transform = 'none'; });
        await Promise.race([Promise.all([...host.querySelectorAll('img')].filter(im => !im.complete).map(im => new Promise(r => { im.onload = im.onerror = r; }))), new Promise(r => setTimeout(r, 5000))]);
        await slideToPptx(pptx, window.htmlToImage, host.firstElementChild, fontCss);
        const notes = notesOf ? notesOf(i) : ''; if (notes) pptx.slides[pptx.slides.length - 1].addNotes(notes);
      }
      await pptx.writeFile({ fileName: String(meta.filename || meta.title || 'Presentación').replace(/[\\/:*?"<>|]+/g, '-').slice(0, 120) + '.pptx' });
      return true;
    } finally { host.remove(); ui.remove(); }
  }

  /** report: datos de la presentación; slides: lista visible; ctxOf(i): contexto de cada slide. */
  function deck(report, slides, ctxOf, filename) {
    return build(slides.length, (i) => window.SlideKit.render(report, slides[i], ctxOf(i)), (i) => [slides[i].title, slides[i].sub].filter(Boolean).join(' — '), { title: report.name, company: report.agency, filename: filename || report.name });
  }

  /** pages: lista de HTML ya armado a 1280×720 (por ejemplo el Núcleo de Marca). */
  function pages(list, meta = {}) { return build(list.length, (i) => list[i].html || list[i], (i) => list[i].notes || '', meta); }

  window.PptxExport = { deck, pages };
})();
