// Ajustes editables desde el panel (llaves de cada red, contraseña, túnel).
// Se guardan en data/settings.json — los secretos cifrados — y se aplican al momento,
// sin reiniciar y sin tocar el archivo .env. Lo que se guarde aquí tiene prioridad sobre .env.
import fs from 'node:fs';
import path from 'node:path';
import { config, DATA_DIR } from './config.js';
import { encrypt, decrypt } from './crypto.js';

const FILE = path.join(DATA_DIR, 'settings.json');

// [clave, objeto en config, campo, ¿secreto?, grupo, etiqueta, ayuda]
export const FIELDS = [
  ['APP_NAME', null, 'appName', false, 'general', 'Nombre de la agencia', 'Se ve arriba en el panel y en los links que abren tus clientes.'],
  ['APP_PASSWORD', null, 'appPassword', true, 'general', 'Contraseña del panel', 'La pide al entrar. Obligatoria si el panel está en internet.'],
  ['PUBLIC_URL', null, 'publicUrl', false, 'general', 'Dirección pública (dominio)', 'Ej. https://panel.tuagencia.com. Déjala vacía con el modo de prueba.'],
  ['TUNNEL', 'tunnel', 'mode', false, 'tunnel', 'Modo del túnel', ''],
  ['TUNNEL_TOKEN', 'tunnel', 'token', true, 'tunnel', 'Token del túnel de Cloudflare', 'Empieza con eyJ… (Cloudflare → Networks → Tunnels).'],
  ['META_APP_ID', 'meta', 'appId', false, 'meta', 'App ID', ''],
  ['META_APP_SECRET', 'meta', 'appSecret', true, 'meta', 'Clave secreta de la app', 'Configuración de la app → Básica → Clave secreta.'],
  ['META_CONFIG_ID', 'meta', 'configId', false, 'meta', 'Configuration ID (Login for Business)', ''],
  ['META_WA_CONFIG_ID', 'meta', 'waConfigId', false, 'meta', 'Configuration ID de WhatsApp (opcional)', ''],
  ['TIKTOK_CLIENT_KEY', 'tiktok', 'clientKey', false, 'tiktok', 'Client key', ''],
  ['TIKTOK_CLIENT_SECRET', 'tiktok', 'clientSecret', true, 'tiktok', 'Client secret', ''],
  ['TIKTOK_ADS_APP_ID', 'tiktokAds', 'appId', false, 'tiktok_ads', 'App ID (TikTok for Business)', ''],
  ['TIKTOK_ADS_SECRET', 'tiktokAds', 'secret', true, 'tiktok_ads', 'Secret', ''],
  ['GOOGLE_CLIENT_ID', 'google', 'clientId', false, 'google', 'OAuth Client ID', ''],
  ['GOOGLE_CLIENT_SECRET', 'google', 'clientSecret', true, 'google', 'OAuth Client secret', ''],
  ['GOOGLE_ADS_DEVELOPER_TOKEN', 'google', 'adsDeveloperToken', true, 'google', 'Developer token de Google Ads', ''],
  ['GOOGLE_ADS_LOGIN_CUSTOMER_ID', 'google', 'adsLoginCustomerId', false, 'google', 'ID de la cuenta MCC (opcional)', ''],
  ['LINKEDIN_CLIENT_ID', 'linkedin', 'clientId', false, 'linkedin', 'Client ID', ''],
  ['LINKEDIN_CLIENT_SECRET', 'linkedin', 'clientSecret', true, 'linkedin', 'Client secret', ''],
  ['X_CLIENT_ID', 'x', 'clientId', false, 'x', 'Client ID', ''],
  ['X_CLIENT_SECRET', 'x', 'clientSecret', true, 'x', 'Client secret', ''],
];
const BY_KEY = Object.fromEntries(FIELDS.map(f => [f[0], f]));
const original = {}; // valores de .env para poder volver a ellos
let saved = {};

const getVal = ([, obj, field]) => (obj ? config[obj][field] : config[field]);
function setVal([key, obj, field], v) {
  if (key === 'GOOGLE_ADS_LOGIN_CUSTOMER_ID') v = String(v || '').replace(/-/g, '');
  if (key === 'PUBLIC_URL') v = String(v || '').replace(/\/$/, '') || original.PUBLIC_URL;
  if (key === 'TUNNEL') v = String(v || '').toLowerCase();
  if (obj) config[obj][field] = v; else config[field] = v;
  if (v) process.env[key] = v; else delete process.env[key];
}

export function loadSettings() {
  for (const f of FIELDS) original[f[0]] = getVal(f) || '';
  try { saved = fs.existsSync(FILE) ? JSON.parse(fs.readFileSync(FILE, 'utf8')) : {}; } catch { saved = {}; }
  for (const [k, raw] of Object.entries(saved)) {
    const f = BY_KEY[k]; if (!f) continue;
    try { setVal(f, f[3] ? decrypt(raw) : raw); } catch { console.warn(`[ajustes] No se pudo leer ${k} (¿cambió la llave de cifrado?)`); }
  }
}

const mask = (v) => (v ? '•'.repeat(6) + String(v).slice(-4) : '');
/** Lo que ve el panel: los secretos nunca salen completos. */
export function publicSettings() {
  return FIELDS.map(([key, , , secret, group, label, help]) => {
    const v = getVal(BY_KEY[key]) || '';
    return { key, group, label, help, secret, set: !!v, value: secret ? mask(v) : v, source: key in saved ? 'panel' : original[key] ? 'env' : null };
  });
}

/** Guarda los campos enviados. Valor vacío = volver a lo del .env (o nada). Devuelve las claves que cambiaron. */
export function updateSettings(values) {
  const changed = [];
  for (const [k, v] of Object.entries(values || {})) {
    const f = BY_KEY[k]; if (!f || typeof v !== 'string' || v.length > 4000) continue;
    const val = v.trim();
    if (f[3] && /^•+/.test(val)) continue; // el panel mandó el valor enmascarado: no se tocó
    const before = getVal(f) || '';
    if (val) { saved[k] = f[3] ? encrypt(val) : val; setVal(f, val); }
    else { delete saved[k]; setVal(f, original[k]); }
    if ((getVal(f) || '') !== before) changed.push(k);
  }
  const tmp = FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(saved, null, 1), { mode: 0o600 }); fs.renameSync(tmp, FILE);
  return changed;
}

/** Valida las llaves de Meta pidiendo un token de app (no toca ninguna cuenta). */
export async function testMeta() {
  const { appId, appSecret, graphVersion } = config.meta;
  if (!appId || !appSecret) return { ok: false, message: 'Faltan el App ID o la clave secreta.' };
  try {
    const r = await fetch(`https://graph.facebook.com/${graphVersion}/oauth/access_token?client_id=${encodeURIComponent(appId)}&client_secret=${encodeURIComponent(appSecret)}&grant_type=client_credentials`, { signal: AbortSignal.timeout(15000) });
    const d = await r.json();
    if (d.access_token) {
      let name = '';
      try { name = (await (await fetch(`https://graph.facebook.com/${graphVersion}/${appId}?fields=name&access_token=${encodeURIComponent(d.access_token)}`)).json()).name || ''; } catch { /* opcional */ }
      return { ok: true, message: `Llaves correctas${name ? ` · app "${name}"` : ''}.` };
    }
    return { ok: false, message: d.error?.message || 'Meta no aceptó las llaves.' };
  } catch (e) { return { ok: false, message: 'No hubo respuesta de Meta: ' + e.message }; }
}
