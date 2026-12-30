// Eventos en vivo (Server-Sent Events): el panel y los links del cliente se actualizan solos
// cuando alguien comenta, aprueba, sube un arte o guarda cambios. Sin dependencias extra.
const panel = new Set();          // respuestas abiertas del panel
const shares = new Map();         // clientId → Set de { res, token }

function open(res) {
  res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
  res.write('retry: 4000\n\n');
  const ping = setInterval(() => { try { res.write(': ping\n\n'); } catch { /* */ } }, 25000);
  res.on('close', () => clearInterval(ping));
}
const send = (res, type, data) => { try { res.write(`event: ${type}\ndata: ${JSON.stringify(data)}\n\n`); } catch { /* conexión cerrada */ } };

export function panelStream(req, res) {
  open(res); panel.add(res);
  res.on('close', () => panel.delete(res));
}
export function shareStream(req, res, clientId) {
  open(res); const set = shares.get(clientId) || new Set(); shares.set(clientId, set);
  const entry = { res }; set.add(entry);
  res.on('close', () => { set.delete(entry); if (!set.size) shares.delete(clientId); });
}
/** El estado cambió (comentario, aprobación, arte nuevo o guardado del equipo). */
export function stateChanged(version, info = {}) {
  for (const r of panel) send(r, 'state', { version, ...info });
  const set = info.clientId ? shares.get(info.clientId) : null;
  if (set) for (const e of set) send(e.res, 'update', { kind: info.kind || 'state', at: Date.now() });
  if (!info.clientId) for (const [, s] of shares) for (const e of s) send(e.res, 'update', { kind: 'state', at: Date.now() });
}
export function notified(n) { for (const r of panel) send(r, 'notif', { id: n.id, text: n.text, type: n.type, clientId: n.clientId }); }
export function deckFeedback(clientId, reportId) {
  for (const r of panel) send(r, 'deck', { reportId });
  const set = shares.get(clientId); if (set) for (const e of set) send(e.res, 'update', { kind: 'deck', reportId, at: Date.now() });
}
export const liveCounts = () => ({ panel: panel.size, shares: [...shares.values()].reduce((n, s) => n + s.size, 0) });
