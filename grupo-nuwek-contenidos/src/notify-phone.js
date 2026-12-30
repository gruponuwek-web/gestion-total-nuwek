// Aviso al celular cuando cambia la dirección del panel en internet.
// Sin dominio propio, la dirección *.trycloudflare.com cambia cada vez que la computadora
// se reinicia. Este módulo manda la dirección nueva como notificación push con ntfy
// (gratis, sin cuenta): instalas la app "ntfy" y te suscribes al canal de tu panel.
import crypto from 'node:crypto';
import { config } from './config.js';

const SERVER = (process.env.NTFY_SERVER || 'https://ntfy.sh').replace(/\/$/, '');

/** Canal propio de este panel: fijo, imposible de adivinar y distinto en cada agencia. */
export function phoneTopic() {
  const h = crypto.createHash('sha256').update(config.masterKey).update('|tsm-aviso|').digest('hex');
  return `tsm-${h.slice(0, 16)}`;
}
export const phoneTopicUrl = () => `${SERVER}/${phoneTopic()}`;

let lastSent = '';
/** Manda la notificación. No lanza errores: si no hay internet, solo lo anota en el registro. */
export async function sendPhoneNotice({ title, message, click = '', tags = 'link' }) {
  if (process.env.NODE_ENV === 'test' || process.env.TSM_NO_PUSH) return { ok: true, skipped: true };
  try {
    const headers = { Title: encodeHeader(title), Tags: tags, Priority: 'high' };
    if (click) headers.Click = click;
    const r = await fetch(phoneTopicUrl(), { method: 'POST', body: message, headers, signal: AbortSignal.timeout(15000) });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return { ok: true };
  } catch (e) {
    console.warn('  [aviso al celular] no se pudo enviar:', e.message);
    return { ok: false, error: e.message };
  }
}

/** Se llama cuando el túnel obtiene una dirección nueva. */
export function noticeNewUrl(url) {
  if (!url || url === lastSent) return;
  lastSent = url;
  const name = config.appName || 'Grupo Nuwek';
  return sendPhoneNotice({
    title: `${name}: nueva dirección del panel`,
    message: `La computadora se reinició y el panel cambió de dirección.\n${url}\n\nToca para abrirlo. Los links que ya mandaste a clientes dejan de servir: vuelve a mandarlos desde el panel.`,
    click: url,
  });
}

// Los encabezados HTTP no aceptan acentos: ntfy entiende el formato RFC 2047.
function encodeHeader(s) {
  const t = String(s || '');
  return /^[\x20-\x7e]*$/.test(t) ? t : `=?UTF-8?B?${Buffer.from(t, 'utf8').toString('base64')}?=`;
}
