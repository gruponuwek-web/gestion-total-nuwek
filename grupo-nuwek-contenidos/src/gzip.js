// Compresión gzip sin dependencias: páginas, JS, CSS y respuestas JSON grandes viajan
// ~5-10 veces más ligeras (se nota mucho con el túnel o con internet lento).
import zlib from 'node:zlib';
import fs from 'node:fs';
import path from 'node:path';

const TYPES = { '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.html': 'text/html; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.map': 'application/json' };
const accepts = (req) => /\bgzip\b/.test(req.headers['accept-encoding'] || '');
const cache = new Map();

/** Envía un archivo de texto comprimido (se comprime una vez y se guarda en memoria). */
export function sendGz(req, res, file, next, transform) {
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) return next ? next() : res.status(404).end();
    // transform: { key, fn } cambia el HTML (p. ej. el nombre de la agencia en los links del cliente)
    const ck = transform ? `${file}|${transform.key}` : file;
    let c = cache.get(ck);
    if (!c || c.mtime !== st.mtimeMs) {
      let raw = fs.readFileSync(file);
      if (transform) raw = Buffer.from(transform.fn(raw.toString('utf8')));
      const tag = transform ? '-' + Buffer.from(transform.key).toString('base64url').slice(0, 12) : '';
      c = { mtime: st.mtimeMs, raw, gz: zlib.gzipSync(raw, { level: 9 }), etag: `"g${raw.length.toString(36)}-${Math.round(st.mtimeMs).toString(36)}${tag}"` };
      cache.set(ck, c);
    }
    const ext = path.extname(file);
    // Con ?v=versión el navegador lo guarda un año (no vuelve a preguntar); sin versión, revalida
    const cc = req.query?.v ? 'public, max-age=31536000, immutable' : /[\\/]vendor[\\/]/.test(file) ? 'public, max-age=604800' : 'no-cache';
    res.set({ 'Content-Type': TYPES[ext] || 'application/octet-stream', ETag: c.etag, Vary: 'Accept-Encoding', 'Cache-Control': cc });
    if (req.headers['if-none-match'] === c.etag) return res.status(304).end();
    if (accepts(req)) { res.set('Content-Encoding', 'gzip'); return res.end(req.method === 'HEAD' ? undefined : c.gz); }
    res.end(req.method === 'HEAD' ? undefined : c.raw);
  });
}

/** Middleware para la carpeta public: comprime JS, CSS, HTML, SVG… */
export function staticGzip(root) {
  return (req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next();
    let p; try { p = decodeURIComponent(req.path); } catch { return next(); }
    if (p.endsWith('/')) p += 'index.html';
    if (!TYPES[path.extname(p)]) return next();
    const file = path.join(root, p);
    if (!file.startsWith(root)) return next();
    sendGz(req, res, file, next);
  };
}

/** res.json comprimido cuando la respuesta pesa más de 16 KB. */
export function jsonGzip(req, res, next) {
  if (!accepts(req)) return next();
  const orig = res.json.bind(res);
  res.json = (body) => {
    const s = JSON.stringify(body);
    if (s.length < 1400 || res.headersSent) return orig(body);
    res.set({ 'Content-Type': 'application/json; charset=utf-8', 'Content-Encoding': 'gzip', Vary: 'Accept-Encoding' });
    return res.end(zlib.gzipSync(s, { level: 4 }));
  };
  next();
}
