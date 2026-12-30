// Utilidades de fechas con zona horaria (sin dependencias).
import { config } from './config.js';

export const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];

function parts(date, tz) {
  const dtf = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
  return Object.fromEntries(dtf.formatToParts(date).filter(p => p.type !== 'literal').map(p => [p.type, Number(p.value)]));
}

export function tzOffsetMs(date, tz = config.timezone) {
  const p = parts(date, tz);
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(date.getTime() / 1000) * 1000;
}

/** Convierte fecha+hora locales de la agencia (ej. 2026-10-22 10:30 en CDMX) a Date UTC. */
export function zonedToUtc(dateStr, timeStr = '09:00', tz = config.timezone) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const [hh, mm] = (timeStr || '09:00').split(':').map(Number);
  const guess = Date.UTC(y, m - 1, d, hh || 0, mm || 0);
  const off = tzOffsetMs(new Date(guess), tz);
  return new Date(guess - off);
}

export function localNow(tz = config.timezone) { return parts(new Date(), tz); }

export const ymd = (d) => d.toISOString().slice(0, 10);

/** Últimos N meses (incluye el actual) como rangos UTC. */
export function monthsBack(n) {
  const now = localNow();
  const out = [];
  for (let i = n - 1; i >= 0; i--) {
    const start = new Date(Date.UTC(now.year, now.month - 1 - i, 1));
    const nextStart = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 1));
    const today = new Date(Date.UTC(now.year, now.month - 1, now.day + 1));
    const end = nextStart < today ? nextStart : today; // exclusivo
    out.push({ key: ymd(start).slice(0, 7), start, end, last: new Date(end.getTime() - 86400000) });
  }
  return out;
}

export const monthKey = (date) => new Date(date).toISOString().slice(0, 7);
export const monthLabel = (key) => MESES[Number(key.slice(5, 7)) - 1];
export const unix = (d) => Math.floor(d.getTime() / 1000);

/** Parte un rango en trozos de máx `days` días. */
export function chunks(start, end, days) {
  const out = []; let s = new Date(start);
  while (s < end) {
    const e = new Date(Math.min(end.getTime(), s.getTime() + days * 86400000));
    out.push({ start: new Date(s), end: e });
    s = e;
  }
  return out;
}
