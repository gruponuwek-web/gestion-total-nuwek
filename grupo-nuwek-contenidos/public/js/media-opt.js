/* media-opt.js — Versiones ligeras de imágenes y videos, hechas en el navegador al subir.
   · thumb: 480 px (miniaturas de calendario, carpetas, tarjetas)
   · web: 1600 px (vistas previas, links del cliente, presentaciones)
   · poster: primer cuadro de un video (para que no se descargue el video solo para verlo)
   El archivo original se conserva para descargar y publicar en las redes. */
(function () {
  const canWebp = (() => { try { return document.createElement('canvas').toDataURL('image/webp').startsWith('data:image/webp'); } catch { return false; } })();
  const toBlob = (cv, q) => new Promise(r => cv.toBlob(b => r(b), canWebp ? 'image/webp' : 'image/jpeg', q));
  const ext = () => (canWebp ? '.webp' : '.jpg');

  async function drawScaled(src, w, h, max, q) {
    const s = Math.min(1, max / Math.max(w, h));
    const cv = document.createElement('canvas'); cv.width = Math.max(1, Math.round(w * s)); cv.height = Math.max(1, Math.round(h * s));
    const cx = cv.getContext('2d');
    if (!canWebp) { cx.fillStyle = '#fff'; cx.fillRect(0, 0, cv.width, cv.height); } // jpg no tiene transparencia
    cx.imageSmoothingQuality = 'high';
    cx.drawImage(src, 0, 0, cv.width, cv.height);
    return toBlob(cv, q);
  }
  async function loadImage(blob) {
    if (window.createImageBitmap) { try { return await createImageBitmap(blob); } catch { /* sigue con <img> */ } }
    const url = URL.createObjectURL(blob);
    try { const im = new Image(); im.decoding = 'async'; im.src = url; await im.decode(); return im; } finally { setTimeout(() => URL.revokeObjectURL(url), 1000); }
  }
  // Toma un cuadro del video y lo copia a un canvas ANTES de soltar el video
  // (antes se soltaba primero y la portada salía como un punto negro de 1×1)
  function videoFrame(blob, at = 0.5) {
    return new Promise((resolve) => {
      const v = document.createElement('video'); const url = URL.createObjectURL(blob);
      let done = false;
      const end = (x) => { if (done) return; done = true; try { v.removeAttribute('src'); v.load(); } catch {} URL.revokeObjectURL(url); resolve(x); };
      const grab = () => {
        const w = v.videoWidth, h = v.videoHeight; if (!w || !h) return end(null);
        const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
        try { cv.getContext('2d').drawImage(v, 0, 0, w, h); } catch { return end(null); }
        // cuadro totalmente negro (video que empieza en negro): se intenta un poco más adelante
        if (at < 1.5 && isBlack(cv)) { at = Math.min(2, (v.duration || 4) / 2); v.currentTime = at; return; }
        end(cv);
      };
      v.muted = true; v.playsInline = true; v.preload = 'auto';
      v.onloadeddata = () => { try { v.currentTime = Math.min(at, (v.duration || 1) / 2); } catch { end(null); } };
      v.onseeked = grab;
      v.onerror = () => end(null);
      setTimeout(() => end(null), 20000);
      v.src = url;
    });
  }
  function isBlack(cv) {
    try { const s = document.createElement('canvas'); s.width = 16; s.height = 16; const cx = s.getContext('2d'); cx.drawImage(cv, 0, 0, 16, 16);
      const d = cx.getImageData(0, 0, 16, 16).data; let m = 0; for (let k = 0; k < d.length; k += 4) m = Math.max(m, d[k], d[k + 1], d[k + 2]); return m < 18; } catch { return false; }
  }

  /** Devuelve { thumb, web, poster } como Blobs (los que apliquen). */
  async function variants(blob, type) {
    type = type || blob.type || '';
    if (/^image\/(jpeg|png|webp|avif|bmp)/.test(type)) {
      const im = await loadImage(blob); const w = im.width, h = im.height;
      const out = { thumb: await drawScaled(im, w, h, 480, 0.78) };
      if (Math.max(w, h) > 1700 || blob.size > 700 * 1024) out.web = await drawScaled(im, w, h, 1600, 0.86);
      im.close?.();
      return out;
    }
    if (/^video\//.test(type)) {
      const v = await videoFrame(blob); if (!v) return {};
      const poster = await drawScaled(v, v.width, v.height, 1080, 0.82);
      const thumb = await drawScaled(v, v.width, v.height, 480, 0.78);
      return { poster, thumb };
    }
    return {};
  }

  /** upload(blob, name, {variantOf, kind}) → {url}. Sube las versiones y devuelve {thumb, web, poster} con URLs. */
  async function make(blob, type, parentId, upload, baseName = 'img') {
    let v = {}; try { v = await variants(blob, type); } catch { return {}; }
    const out = {};
    for (const [kind, b] of Object.entries(v)) {
      if (!b) continue;
      try { const r = await upload(b, `${baseName.replace(/\.[^.]+$/, '')}-${kind}${ext()}`, { variantOf: parentId, kind }); if (r?.url) out[kind] = r.url; } catch { /* sin versión ligera: se usa el original */ }
    }
    return out;
  }

  // Cuál URL usar según dónde se muestra
  const thumb = (a) => a?.thumb || a?.web || a?.url || '';
  const web = (a) => a?.web || a?.url || '';
  const poster = (a) => a?.cover?.web || a?.cover?.url || a?.poster || a?.thumb || '';

  window.MediaOpt = { variants, make, thumb, web, poster, canWebp };
})();
