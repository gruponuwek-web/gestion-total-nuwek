// Almacenamiento: un archivo JSON con escritura atómica y respaldos diarios.
// Suficiente para una agencia (decenas de clientes). Para escalar, este es el único
// archivo que hay que reemplazar por PostgreSQL (ver README > Escalabilidad).
import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR } from './config.js';

const FILE = path.join(DATA_DIR, 'db.json');
const BACKUP_DIR = path.join(DATA_DIR, 'backups');

const EMPTY = () => ({
  schema: 1,
  state: null,          // estado del CRM (clientes, parrillas, leads...) — lo edita el panel
  stateVersion: 0,
  stateUpdatedAt: null,
  connections: [],      // cuentas conectadas por OAuth (tokens cifrados)
  invites: [],          // links para que el cliente conecte sus redes
  metrics: {},          // metrics[clientId][connectionId][network][YYYY-MM] = {...}
  ads: {},              // ads[clientId][connectionId] = [campañas]
  demographics: {},     // demographics[clientId][network] = {...}
  notifications: [],
  syncLog: [],
  publishLog: {},       // publishLog[postId] = {status, at, externalId, permalink, error}
  shares: [],           // links públicos: aprobación, reporte, brief
  stateEvents: [],      // cambios hechos por clientes (para fusionar con ediciones del equipo)
  uploads: {},          // archivos subidos (artes, assets)
  reports: [],          // presentaciones (reportes en slides) con sus datos
  inboxReplied: {},     // comentarios/mensajes respondidos desde el panel
  meta: { lastDailySync: null },
});

let db = EMPTY();

export function load() {
  if (fs.existsSync(FILE)) {
    try {
      db = { ...EMPTY(), ...JSON.parse(fs.readFileSync(FILE, 'utf8')) };
    } catch (e) {
      const broken = FILE + '.corrupto-' + Date.now();
      fs.copyFileSync(FILE, broken);
      console.error(`[db] db.json ilegible, se copió a ${broken} y se inicia vacío.`, e.message);
      db = EMPTY();
    }
  }
  return db;
}

let timer = null;
export function save(immediate = false) {
  if (immediate) return flush();
  clearTimeout(timer);
  timer = setTimeout(flush, 250);
}

function flush() {
  clearTimeout(timer); timer = null;
  const tmp = FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(db));
  fs.renameSync(tmp, FILE);
  dailyBackup();
}

function dailyBackup() {
  try {
    fs.mkdirSync(BACKUP_DIR, { recursive: true });
    const name = `db-${new Date().toISOString().slice(0, 10)}.json`;
    const target = path.join(BACKUP_DIR, name);
    if (!fs.existsSync(target)) {
      fs.copyFileSync(FILE, target);
      const files = fs.readdirSync(BACKUP_DIR).filter(f => f.startsWith('db-')).sort();
      while (files.length > 14) fs.unlinkSync(path.join(BACKUP_DIR, files.shift()));
    }
  } catch (e) { console.warn('[db] respaldo falló:', e.message); }
}

export const get = () => db;

process.on('exit', () => { if (timer) flush(); });
