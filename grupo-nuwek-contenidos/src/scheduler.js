// Trabajos en segundo plano (equivalente a los CRON jobs):
//  - cada minuto: publica los posts programados que ya tocan
//  - cada 5 min: renueva tokens que vencen pronto
//  - cada 6 h: revisa la salud de cada conexión
//  - una vez al día (SYNC_HOUR): sincroniza las métricas de todos los clientes
import { config } from './config.js';
import * as store from './db.js';
import { publishPost, refreshExpiring, checkHealth, syncAll, cleanOrphanConnections } from './engine.js';
import { zonedToUtc, localNow } from './time.js';
import { networksOf, logKey } from './posts.js';

const db = () => store.get();
let tick = 0; let busy = false;

export function duePosts(now = Date.now()) {
  const out = [];
  for (const client of db().state?.clients || []) {
    for (const p of client.parrilla || []) {
      if (!p.autoPublish || p.status !== 'programado' || !p.date) continue;
      const when = zonedToUtc(p.date, p.time || '09:00').getTime();
      if (when > now || now - when > 3 * 86400000) continue;
      const nets = networksOf(p).filter(net => {
        const log = db().publishLog[logKey(p.id, net)] || (networksOf(p).length === 1 ? db().publishLog[p.id] : null);
        if (log && ['published', 'publishing', 'processing', 'manual'].includes(log.status)) return false;
        // Si falló: un solo reintento automático 10 minutos después (fallas pasajeras de Meta); luego ya no, para no repetir en bucle
        if (log && log.status === 'failed' && log.retryOf === (p.date + (p.time || '')) && ((log.tries || 1) >= 2 || now - (log.at || 0) < 10 * 60000)) return false;
        return true;
      });
      if (nets.length) out.push({ client, post: p, when, nets });
    }
  }
  return out;
}

async function runTick() {
  if (busy) return; busy = true; tick++;
  try {
    for (const { client, post, nets } of duePosts()) {
      for (const net of nets) {
        const prev = db().publishLog[logKey(post.id, net)];
        const tries = prev && prev.status === 'failed' && prev.retryOf === post.date + (post.time || '') ? (prev.tries || 1) + 1 : 1;
        const entry = await publishPost(client.id, post, net);
        if (entry.status === 'failed') { entry.retryOf = post.date + (post.time || ''); entry.tries = tries; }
      }
      store.save();
    }
    if (tick % 5 === 0) await refreshExpiring();
    if (tick % 360 === 0) for (const c of db().connections) await checkHealth(c);
    const now = localNow();
    const today = `${now.year}-${String(now.month).padStart(2, '0')}-${String(now.day).padStart(2, '0')}`;
    const last = db().meta.lastDailySync ? new Date(db().meta.lastDailySync) : null;
    const lastLocal = last ? new Intl.DateTimeFormat('en-CA', { timeZone: config.timezone }).format(last) : null;
    if (now.hour >= config.syncHour && lastLocal !== today) { cleanOrphanConnections(); await syncAll(); }
  } catch (e) {
    console.error('[scheduler]', e);
  } finally { busy = false; }
}

export function startScheduler() {
  const every = Math.max(1, Number(process.env.SCHEDULER_INTERVAL_SEC) || 60) * 1000;
  setTimeout(runTick, Math.min(5000, every));
  setInterval(runTick, every);
  console.log(`[scheduler] activo · sync diario a las ${config.syncHour}:00 (${config.timezone})`);
}
