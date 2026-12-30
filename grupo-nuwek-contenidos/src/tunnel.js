// Túnel de Cloudflare: publica el panel que corre en tu computadora con una dirección
// https pública, sin abrir puertos ni pagar servidor. El propio servidor lo enciende,
// lo vigila y lo reinicia si se cae.
//   TUNNEL=quick          → dirección temporal *.trycloudflare.com (sin cuenta; cambia en cada reinicio)
//   TUNNEL_TOKEN=xxxx     → túnel fijo de tu cuenta de Cloudflare (dirección = PUBLIC_URL, tu dominio)
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { config, ROOT } from './config.js';
import { noticeNewUrl } from './notify-phone.js';

const BIN_DIR = path.join(ROOT, 'bin');
const ASSET = { win32: { x64: 'cloudflared-windows-amd64.exe', arm64: 'cloudflared-windows-amd64.exe', ia32: 'cloudflared-windows-386.exe' }, linux: { x64: 'cloudflared-linux-amd64', arm64: 'cloudflared-linux-arm64' }, darwin: { x64: 'cloudflared-darwin-amd64.tgz', arm64: 'cloudflared-darwin-arm64.tgz' } };
const status = { mode: null, state: 'off', url: null, error: null, since: null };
let child = null; let watchdog = null; let fails = 0; let pendingNotice = null; let stopping = false; let restarts = 0; let baseUrl = null; let timer = null;

export const tunnelStatus = () => ({ ...status });
export const tunnelMode = () => (config.tunnel.token ? 'token' : config.tunnel.mode === 'quick' ? 'quick' : null);

async function binary() {
  const local = path.join(BIN_DIR, process.platform === 'win32' ? 'cloudflared.exe' : 'cloudflared');
  if (fs.existsSync(local)) return local;
  const asset = ASSET[process.platform]?.[process.arch];
  if (!asset) return 'cloudflared'; // otros sistemas: se usa el instalado
  console.log('  Descargando Cloudflare Tunnel (solo la primera vez, ~40 MB)…');
  const r = await fetch(`https://github.com/cloudflare/cloudflared/releases/latest/download/${asset}`);
  if (!r.ok) throw new Error(`No se pudo descargar cloudflared (HTTP ${r.status}). Revisa tu internet.`);
  fs.mkdirSync(BIN_DIR, { recursive: true });
  const tmp = local + '.part';
  fs.writeFileSync(tmp, Buffer.from(await r.arrayBuffer()));
  if (asset.endsWith('.tgz')) { // Mac: viene comprimido
    execFileSync('tar', ['-xzf', tmp, '-C', BIN_DIR]); fs.unlinkSync(tmp);
    if (!fs.existsSync(local)) throw new Error('No se pudo descomprimir cloudflared.');
  } else fs.renameSync(tmp, local);
  if (process.platform !== 'win32') fs.chmodSync(local, 0o755);
  return local;
}

export async function startTunnel() {
  const mode = tunnelMode(); if (!mode) return;
  status.mode = mode; status.state = 'starting'; status.error = null;
  let exe;
  try { exe = await binary(); } catch (e) { status.state = 'error'; status.error = e.message; console.error('  ✖ Túnel:', e.message); return retry(); }
  const args = mode === 'token'
    ? ['tunnel', '--no-autoupdate', 'run', '--token', config.tunnel.token]
    : ['tunnel', '--no-autoupdate', '--url', `http://localhost:${config.port}`];
  const proc = spawn(exe, args, { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }); child = proc;
  const onData = (buf) => {
    const text = String(buf);
    const m = text.match(/https:\/\/(?!api\.)[a-z0-9-]+\.trycloudflare\.com/);
    if (m && mode === 'quick' && status.url !== m[0]) {
      if (!/trycloudflare\.com/.test(config.publicUrl)) baseUrl = config.publicUrl;
      status.url = m[0]; config.publicUrl = m[0];
      console.log(`\n  🌐 Panel en internet (dirección temporal): ${m[0]}\n     Esta dirección cambia cada vez que se reinicia. Para una fija, usa tu dominio (GUIA-SERVIDOR-PROPIO.md).\n`);
      pendingNotice = m[0];
    }
    if (/Registered tunnel connection|Connection [a-f0-9-]+ registered/i.test(text) && status.state !== 'online') {
      status.state = 'online'; status.since = Date.now(); status.error = null; restarts = 0; fails = 0; startWatchdog();
      // Aviso al celular solo cuando la dirección nueva ya abre (túnel registrado)
      if (pendingNotice) { const u = pendingNotice; pendingNotice = null; noticeNewUrl(u); }
      if (mode === 'token') { status.url = config.publicUrl; console.log(`\n  🌐 Panel en internet: ${config.publicUrl}\n`); }
    }
    if (/failed to (request|unmarshal) quick Tunnel/i.test(text)) status.error = 'No se pudo crear la dirección temporal (revisa el internet). Reintentando…';
    if (mode === 'token' && /Unauthorized|invalid token|token is not valid/i.test(text)) { status.error = 'El token del túnel no es válido: cópialo de nuevo desde Cloudflare.'; }
  };
  proc.stdout.on('data', onData); proc.stderr.on('data', onData);
  proc.on('error', (e) => { status.state = 'error'; status.error = e.code === 'ENOENT' ? 'No se encontró cloudflared.' : e.message; console.error('  ✖ Túnel:', status.error); });
  proc.on('exit', (code) => { if (child !== proc) return; child = null; if (stopping) return; status.state = 'error'; status.error ||= `El túnel se cerró (código ${code}). Reintentando…`; retry(); });
}

// ---------------------------------------------------------------- vigilante
// Cuando se va el internet, cloudflared a veces sigue vivo pero la dirección pública deja
// de abrir (Error 1033). Cada 3 minutos se prueba la dirección desde fuera; si falla 3 veces
// seguidas y el internet ya volvió, se reinicia el túnel: sale una dirección nueva y llega
// el aviso al celular.
const CHECK_MS = 3 * 60000;
let wdRestarts = 0; let nextRestartAt = 0;
async function reachable(url, ms = 15000) {
  try { const r = await fetch(url, { method: 'GET', redirect: 'manual', signal: AbortSignal.timeout(ms), headers: { 'cache-control': 'no-cache' } }); return r.status < 500; }
  catch { return false; }
}
/** ¿La dirección existe en internet? Se pregunta directo a Cloudflare (DNS sobre HTTPS), así no
 *  importa si el módem de esta computadora resuelve o no las direcciones *.trycloudflare.com. */
async function hostExists(url) {
  const host = new URL(url).hostname;
  const r = await fetch(`https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(host)}&type=A`, { headers: { accept: 'application/dns-json' }, signal: AbortSignal.timeout(10000) });
  const j = await r.json();
  return j.Status === 0 && (j.Answer || []).length > 0;
}
async function checkTunnel() {
  if (stopping || !child || status.state === 'starting' || !status.url) return;
  let exists;
  try { exists = await hostExists(status.url); }
  catch { status.state = 'offline'; status.error = 'Sin internet en esta computadora. El panel sigue funcionando aquí; el link se recupera al volver el internet.'; return; }
  if (exists) { if (fails) console.log('  [túnel] la dirección volvió a responder'); fails = 0; wdRestarts = 0; if (status.state !== 'online' || status.error) { status.state = 'online'; status.error = null; } return; }
  fails++;
  status.error = mode() === 'quick'
    ? `Cloudflare no está publicando la dirección temporal (${fails}/3). Pasa cuando su servicio gratuito falla o limita; con tu dominio no ocurre.`
    : `La dirección de internet no responde (${fails}/3).`;
  // Reinicia como máximo cada 15 min, 30, 60… (hasta 2 h) para no empeorar el límite de Cloudflare
  if (fails >= 3 && Date.now() >= nextRestartAt) {
    console.log('  [túnel] la dirección no existe en Cloudflare: reiniciando el túnel…');
    fails = 0; nextRestartAt = Date.now() + Math.min(120, 15 * 2 ** wdRestarts++) * 60000;
    restartTunnel().catch(e => console.error('  ✖ Túnel:', e.message));
  }
}
const mode = () => status.mode || tunnelMode();
function startWatchdog() {
  if (watchdog || process.env.NODE_ENV === 'test') return;
  watchdog = setInterval(() => { checkTunnel().catch(() => {}); }, CHECK_MS); watchdog.unref?.();
}

function retry() {
  if (stopping) return;
  const wait = Math.min(60000, 5000 * 2 ** Math.min(restarts++, 4));
  clearTimeout(timer); timer = setTimeout(() => startTunnel().catch(() => {}), wait); timer.unref?.();
}

/** Aplica cambios hechos desde Ajustes: apaga el túnel actual y enciende el nuevo (o ninguno). */
export async function restartTunnel() {
  clearTimeout(timer); const old = child; child = null; if (old) old.kill();
  if (/trycloudflare\.com/.test(config.publicUrl) && baseUrl) config.publicUrl = baseUrl;
  Object.assign(status, { mode: null, state: 'off', url: null, error: null, since: null });
  stopping = false; restarts = 0;
  if (tunnelMode()) await startTunnel();
}

export function stopTunnel() { stopping = true; clearInterval(watchdog); watchdog = null; if (child) child.kill(); }
process.on('exit', stopTunnel);
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { stopTunnel(); process.exit(0); });
