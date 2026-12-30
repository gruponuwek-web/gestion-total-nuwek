// Recepción de archivos: de una sola vez o en partes (Cloudflare no deja pasar más de 100 MB por envío).
import fs from 'node:fs';
import path from 'node:path';

export const MAX_BYTES = 400 * 1048576;
const TYPES = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.gif': 'image/gif', '.avif': 'image/avif', '.mp4': 'video/mp4', '.m4v': 'video/mp4', '.mov': 'video/quicktime', '.webm': 'video/webm', '.pdf': 'application/pdf' };
/** Tipo del archivo; si la computadora no lo reconoció, se deduce por la extensión. */
export function typeFor(header, name) {
  const t = String(header || '').split(';')[0].trim().toLowerCase();
  return t && t !== 'application/octet-stream' ? t : TYPES[path.extname(name).toLowerCase()] || 'application/octet-stream';
}
const bad = (msg, status = 400) => Object.assign(new Error(msg), { status });
const finished = new Map(); // parte final repetida (se perdió la respuesta): se contesta lo mismo

function clean(dir) {
  for (const f of fs.readdirSync(dir)) { const p = path.join(dir, f); try { if (Date.now() - fs.statSync(p).mtimeMs > 6 * 3600000) fs.unlinkSync(p); } catch { /* ya no está */ } }
  for (const [k, v] of finished) if (Date.now() - v.at > 600000) finished.delete(k);
}
/**
 * Guarda el cuerpo. Devuelve { part:true } si faltan partes, { again } si ya se había terminado,
 * o { size, save(dest), done(respuesta) } cuando el archivo está completo.
 */
export async function receive(req, uploadDir, scope) {
  if (!Buffer.isBuffer(req.body) || !req.body.length) throw bad('Archivo vacío.');
  const uid = req.query.part;
  if (!uid) return { size: req.body.length, save: (dest) => fs.promises.writeFile(dest, req.body), done: () => {} };
  const offset = Number(req.query.offset), total = Number(req.query.total);
  if (!/^[a-f0-9]{24}$/.test(String(uid)) || !Number.isInteger(offset) || !Number.isInteger(total) || offset < 0 || offset + req.body.length > total) throw bad('Parte de archivo no válida.');
  if (total > MAX_BYTES) throw bad('El archivo pesa más de 400 MB.', 413);
  const key = String(scope).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 60) + '_' + uid;
  if (finished.has(key)) return { again: finished.get(key).res };
  const dir = path.join(uploadDir, '.partes'); fs.mkdirSync(dir, { recursive: true });
  if (offset === 0) clean(dir);
  const tmp = path.join(dir, key);
  const have = fs.existsSync(tmp) ? fs.statSync(tmp).size : 0;
  if (offset > have) throw bad('Faltó una parte del archivo. Vuelve a subirlo.', 409);
  const fh = await fs.promises.open(tmp, have ? 'r+' : 'w');
  try { await fh.truncate(offset); await fh.write(req.body, 0, req.body.length, offset); } finally { await fh.close(); }
  if (offset + req.body.length < total) return { part: true };
  return { size: total, save: (dest) => fs.promises.rename(tmp, dest), done: (res) => finished.set(key, { res, at: Date.now() }) };
}
