// Mejores días y horas para publicar de cada cliente.
// Combina tres fuentes, de la más a la menos personal:
//   1. Cuándo están conectados sus seguidores de Instagram (métrica online_followers, últimos 30 días).
//   2. Cómo le fue a sus propias publicaciones según el día y la hora (últimos 90 días, FB + IG).
//   3. Una referencia general de actividad en México, para cuando aún no hay datos.
import * as store from './db.js';
import { byId } from './providers/index.js';
import { getTokens } from './engine.js';
import { metaGet } from './providers/meta.js';
import { selected, num } from './providers/_util.js';
import { fbPosts, igPosts } from './explorer.js';
import { demoExplore } from './providers/demo.js';
import { config } from './config.js';
import { zonedToUtc, unix } from './time.js';

const db = () => store.get();
export const DIAS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
const WD = { Mon: 0, Tue: 1, Wed: 2, Thu: 3, Fri: 4, Sat: 5, Sun: 6 };
const CACHE_MS = 12 * 3600000;

// Referencia general (México): martes a jueves rinden más; picos a la hora de la comida y en la noche.
const DAY_W = [0.86, 1, 1, 0.97, 0.86, 0.66, 0.72];
const HOUR_W = [0.05, 0.03, 0.02, 0.02, 0.02, 0.04, 0.12, 0.3, 0.45, 0.55, 0.6, 0.6, 0.7, 0.8, 0.75, 0.6, 0.6, 0.66, 0.8, 0.95, 1, 0.9, 0.65, 0.35];
const WEEKEND_HOUR = (h) => (h >= 10 && h <= 13 ? 0.15 : 0) - (h >= 7 && h <= 9 ? 0.15 : 0); // fin de semana: se despiertan más tarde
export function benchmark(d, h) { return Math.max(0.02, DAY_W[d] * (HOUR_W[h] + (d >= 5 ? WEEKEND_HOUR(h) : 0))); }

const grid = (v = 0) => Array.from({ length: 7 }, () => Array(24).fill(v));
const dtfCache = new Map();
/** Día de la semana (0 = lunes) y hora local de una fecha en la zona horaria indicada. */
export function localDH(date, tz = config.timezone) {
  let f = dtfCache.get(tz);
  if (!f) { f = new Intl.DateTimeFormat('en-US', { timeZone: tz, weekday: 'short', hour: 'numeric', hourCycle: 'h23' }); dtfCache.set(tz, f); }
  const p = Object.fromEntries(f.formatToParts(new Date(date)).map(x => [x.type, x.value]));
  return { d: WD[p.weekday], h: Number(p.hour) % 24 };
}

/** Rendimiento de cada publicación respecto a la mediana de su red (1 = normal). */
function relativeScores(posts) {
  const byNet = {};
  for (const p of posts) {
    if (p.type === 'story' || !p.date) continue;
    const m = p.metrics || {};
    const v = m.reach ? num(m.eng) / num(m.reach) : num(m.eng);
    (byNet[p.network] ??= []).push({ p, v });
  }
  const out = [];
  for (const list of Object.values(byNet)) {
    const sorted = list.map(x => x.v).sort((a, b) => a - b);
    const med = sorted[Math.floor(sorted.length / 2)] || 0;
    for (const { p, v } of list) out.push({ date: p.date, rel: med > 0 ? Math.min(4, v / med) : 1 });
  }
  return out;
}

/** Seguidores de Instagram conectados por hora. Meta entrega las horas en horario del Pacífico. */
async function onlineFollowers(ig, tk) {
  const until = new Date(); const since = new Date(until.getTime() - 29 * 86400000);
  const r = await metaGet(`/${ig.id}/insights`, tk, { metric: 'online_followers', period: 'lifetime', since: unix(since), until: unix(until) });
  const sum = grid(); const cnt = grid();
  for (const row of r.data?.[0]?.values || []) {
    const val = row.value; if (!val || typeof val !== 'object' || !Object.keys(val).length) continue;
    const day = new Date(new Date(row.end_time).getTime() - 86400000);
    const ds = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit' }).format(day);
    for (const [hr, n] of Object.entries(val)) {
      const at = zonedToUtc(ds, `${String(hr).padStart(2, '0')}:00`, 'America/Los_Angeles');
      const { d, h } = localDH(at); sum[d][h] += num(n); cnt[d][h] += 1;
    }
  }
  const avg = sum.map((r2, d) => r2.map((s, h) => (cnt[d][h] ? s / cnt[d][h] : 0)));
  const max = Math.max(...avg.flat());
  return max > 0 ? avg.map(r2 => r2.map(v => v / max)) : null;
}

/** Junta las fuentes y calcula el mapa de calor, los mejores horarios y los mejores días. */
export function compute({ posts = [], activity = null }) {
  const rel = relativeScores(posts);
  const s = grid(); const w = grid();
  for (const { date, rel: r } of rel) {
    const { d, h } = localDH(date);
    for (const [dh, k] of [[0, 1], [-1, 0.5], [1, 0.5]]) { const hh = h + dh; if (hh < 0 || hh > 23) continue; s[d][hh] += r * k; w[d][hh] += k; }
  }
  const K = 2; // con pocas publicaciones manda la referencia general
  const perf = s.map((row, d) => row.map((v, h) => (v + K) / (w[d][h] + K)));
  const heat = grid();
  for (let d = 0; d < 7; d++) for (let h = 0; h < 24; h++) {
    const base = activity ? 0.6 * activity[d][h] + 0.4 * benchmark(d, h) : benchmark(d, h);
    heat[d][h] = base * Math.min(1.6, Math.max(0.6, perf[d][h])) ** (rel.length >= 6 ? 0.7 : 0.3);
  }
  const max = Math.max(...heat.flat()) || 1;
  const norm = heat.map(r => r.map(v => +(v / max).toFixed(3)));
  // Mejores horarios: de 7:00 a 23:00, sin repetir el mismo día con menos de 3 h de diferencia
  const cands = [];
  for (let d = 0; d < 7; d++) for (let h = 7; h <= 23; h++) cands.push({ d, h, score: norm[d][h], posts: Math.round(w[d][h]) });
  // Elige uno por uno; repetir la misma hora en otro día resta un poco, para sugerir horarios variados
  const slots = [];
  while (slots.length < 6) {
    let best = null; let bestV = -1;
    for (const c of cands) {
      if (slots.some(x => x.d === c.d && Math.abs(x.h - c.h) < 3)) continue;
      const v = c.score - 0.06 * slots.filter(x => x.h === c.h).length;
      if (v > bestV) { bestV = v; best = c; }
    }
    if (!best) break; slots.push(best);
  }
  const days = DIAS.map((name, d) => { const top = [...norm[d]].slice(7).sort((a, b) => b - a).slice(0, 3); return { d, name, score: +(top.reduce((a, b) => a + b, 0) / 3).toFixed(3), bestHour: norm[d].indexOf(Math.max(...norm[d].slice(7))) }; });
  const ranked = [...days].sort((a, b) => b.score - a.score);
  return {
    heat: norm, slots: slots.map(x => ({ ...x, day: DIAS[x.d], time: `${String(x.h).padStart(2, '0')}:00` })),
    days, bestDays: ranked.slice(0, 3).map(x => x.d),
    basis: { posts: rel.length, activity: !!activity, timezone: config.timezone, source: activity ? 'activity' : rel.length >= 6 ? 'posts' : 'general' },
  };
}

/** Mejores horarios de un cliente (guardados 12 h para no consultar a Meta a cada rato). */
export async function bestTimes(clientId, { fresh = false } = {}) {
  const cache = (db().bestTimes ||= {});
  const hit = cache[clientId];
  if (hit && !fresh && Date.now() - hit.at < CACHE_MS) return hit;
  const until = new Date(); const since = new Date(until.getTime() - 90 * 86400000);
  const posts = []; let activity = null; const warnings = [];
  for (const conn of db().connections.filter(c => c.clientId === clientId && c.status !== 'needs_reauth')) {
    try {
      if (conn.demo) { if (conn.provider === 'meta') posts.push(...demoExplore(byId[conn.provider], conn, { since, until }).posts); continue; }
      if (conn.provider !== 'meta') continue;
      const tokens = await getTokens(conn);
      for (const page of selected(conn, 'fb_page')) {
        try { posts.push(...await fbPosts(page, tokens.pages?.[page.id] || tokens.user, since, until)); } catch (e) { if (e.code === 190) throw e; warnings.push(`Facebook ${page.name}: ${e.message}`); }
      }
      for (const ig of selected(conn, 'ig_account')) {
        const tk = tokens.pages?.[ig.parent] || tokens.user;
        try { posts.push(...await igPosts(ig, tk, since, until)); } catch (e) { if (e.code === 190) throw e; warnings.push(`Instagram ${ig.name}: ${e.message}`); }
        if (!activity) { try { activity = await onlineFollowers(ig, tk); } catch { /* cuentas de menos de 100 seguidores no tienen este dato */ } }
      }
    } catch (e) { warnings.push(`${byId[conn.provider]?.name || conn.provider}: ${e.message}`); }
  }
  const out = { ...compute({ posts, activity }), warnings, at: Date.now() };
  cache[clientId] = out; store.save();
  return out;
}
