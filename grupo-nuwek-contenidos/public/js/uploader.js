/* uploader.js — Sube archivos en partes de 20 MB, con porcentaje y reintentos.
   Cloudflare rechaza envíos de más de 100 MB; en partes, un reel pesado sí llega completo.
   Lo usan el panel (files.js) y el link de arte para producción (art.html). */
(function () {
  const PART = 20 * 1048576;
  const TYPES = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', avif: 'image/avif', heic: 'image/heic', heif: 'image/heif', mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm', pdf: 'application/pdf' };
  const extOf = (n) => (/\.([a-z0-9]+)$/i.exec(n || '')?.[1] || '').toLowerCase();
  const typeOf = (f, name) => (f.type && f.type !== 'application/octet-stream' ? f.type : TYPES[extOf(name || f.name)] || f.type || 'application/octet-stream');
  const wait = (ms) => new Promise(r => setTimeout(r, ms));

  function post(url, body, type, onProgress) {
    return new Promise((resolve, reject) => {
      const x = new XMLHttpRequest(); x.open('POST', url); x.setRequestHeader('Content-Type', type);
      x.upload.onprogress = (e) => onProgress?.(e.loaded);
      const fail = (msg, status, retry) => { const er = new Error(msg); er.status = status; er.retry = retry; reject(er); };
      x.onload = () => {
        let d = {}; try { d = JSON.parse(x.responseText); } catch { /* respuesta que no es del panel */ }
        if (x.status < 300) return resolve(d);
        fail(d.error || (x.status === 413 ? 'El archivo es demasiado pesado para enviarse.' : `Error ${x.status} al subir`), x.status, x.status === 429 || x.status >= 500);
      };
      x.onerror = () => fail('Se cortó la conexión al subir. Revisa tu internet e intenta de nuevo.', 0, true);
      x.send(body);
    });
  }
  async function retrying(fn) {
    for (let k = 0; ; k++) { try { return await fn(); } catch (e) { if (!e.retry || k >= 4) throw e; await wait(e.status === 429 ? 8000 : 1000 * 2 ** k); } }
  }
  /** Sube blob a url (que ya lleva sus parámetros) y devuelve la respuesta del servidor. */
  async function send(url, blob, { type, onProgress } = {}) {
    type = type || typeOf(blob); const total = blob.size;
    if (total <= PART) return retrying(() => post(url, blob, type, (n) => onProgress?.(Math.min(1, n / total))));
    const uid = [...crypto.getRandomValues(new Uint8Array(12))].map(b => b.toString(16).padStart(2, '0')).join('');
    let d;
    for (let at = 0; at < total; at += PART) {
      const piece = blob.slice(at, at + PART);
      d = await retrying(() => post(`${url}${url.includes('?') ? '&' : '?'}part=${uid}&offset=${at}&total=${total}`, piece, type, (n) => onProgress?.(Math.min(1, (at + n) / total))));
    }
    return d;
  }
  /** Fotos de iPhone (HEIC): las redes no las aceptan, se convierten a JPG si el navegador sabe abrirlas. */
  async function prepare(file) {
    if (!/^image\/hei[cf]/.test(typeOf(file))) return file;
    const url = URL.createObjectURL(file);
    try {
      const im = new Image(); im.src = url; await im.decode();
      const cv = document.createElement('canvas'); cv.width = im.naturalWidth; cv.height = im.naturalHeight; cv.getContext('2d').drawImage(im, 0, 0);
      const b = await new Promise(r => cv.toBlob(r, 'image/jpeg', 0.95));
      if (!b) throw new Error();
      return new File([b], file.name.replace(/\.[^.]+$/, '') + '.jpg', { type: 'image/jpeg' });
    } catch { throw new Error(`${file.name} es una foto HEIC de iPhone y las redes no la aceptan. Expórtala como JPG y vuelve a subirla.`); }
    finally { URL.revokeObjectURL(url); }
  }
  window.Uploader = { send, prepare, typeOf, PART };
})();
