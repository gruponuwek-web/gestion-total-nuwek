// Foto de perfil de cada marca (Instagram o página de Facebook).
// Los enlaces que entrega Meta caducan en pocos días; por eso el panel guarda su propia copia
// en data/avatars y la renueva sola cada 3 días. Si Meta no responde, se sigue usando la copia.
import fs from 'node:fs';
import path from 'node:path';
import * as store from './db.js';
import { DATA_DIR } from './config.js';
import { getTokens } from './engine.js';
import { metaGet } from './providers/meta.js';

const db = () => store.get();
const DIR = path.join(DATA_DIR, 'avatars');
const FRESH_MS = 3 * 86400000;
const pending = new Map();

const safe = (s) => String(s || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80);

/** Cuenta (IG primero, luego FB) y su conexión, para un cliente o un asset concreto. */
function sourceOf(clientId, assetId = null) {
  const conns = db().connections.filter(c => c.clientId === clientId && c.provider === 'meta' && c.status !== 'needs_reauth');
  const all = conns.flatMap(conn => (conn.assets || []).filter(a => ['ig_account', 'fb_page'].includes(a.type) && (assetId ? a.id === assetId : a.selected)).map(a => ({ conn, a })));
  return all.find(x => x.a.type === 'ig_account') || all[0] || null;
}

async function freshUrl({ conn, a }) {
  if (conn.demo) return null;
  const tokens = await getTokens(conn);
  if (a.type === 'ig_account') {
    const tk = tokens.pages?.[a.parent] || tokens.user;
    return (await metaGet(`/${a.id}`, tk, { fields: 'profile_picture_url' })).profile_picture_url || null;
  }
  const pt = tokens.pages?.[a.id] || tokens.user;
  return (await metaGet(`/${a.id}/picture`, pt, { redirect: 'false', type: 'large' })).data?.url || null;
}

async function download(src, file) {
  const url = await freshUrl(src);
  if (!url) return false;
  const r = await fetch(url, { signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const buf = Buffer.from(await r.arrayBuffer());
  if (buf.length < 200) throw new Error('imagen vacía');
  fs.mkdirSync(DIR, { recursive: true });
  fs.writeFileSync(file + '.tmp', buf); fs.renameSync(file + '.tmp', file);
  src.a.picture = url; store.save(); // también se actualiza la que se ve en Conexiones
  return true;
}

/** Ruta del archivo de la foto (descargándola si hace falta) o null si la marca no tiene una. */
export async function avatarFile(clientId, assetId = null) {
  const src = sourceOf(clientId, assetId); if (!src) return null;
  const file = path.join(DIR, `${safe(src.a.id)}.jpg`);
  const has = fs.existsSync(file);
  const fresh = has && Date.now() - fs.statSync(file).mtimeMs < FRESH_MS;
  if (fresh) return file;
  const key = src.a.id;
  if (!pending.has(key)) pending.set(key, download(src, file).catch(e => { console.warn(`  [foto de perfil] ${src.a.name}: ${e.message}`); return false; }).finally(() => pending.delete(key)));
  const ok = await pending.get(key);
  return ok || has ? file : null;
}

/** ¿Este cliente tiene una cuenta de la que sacar la foto? (para no pedir imágenes que no existen) */
export const hasAvatarSource = (clientId) => !!sourceOf(clientId);
