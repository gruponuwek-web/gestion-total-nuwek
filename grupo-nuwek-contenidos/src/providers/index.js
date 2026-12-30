// Registro de proveedores. Para agregar una red nueva (Pinterest, Threads...) se crea
// un archivo con la misma forma y se agrega aquí. Nada más cambia.
import { config } from '../config.js';
import meta from './meta.js';
import whatsapp from './whatsapp.js';
import tiktok from './tiktok.js';
import tiktokAds from './tiktokAds.js';
import { googleAds, youtube, ga4 } from './google.js';
import linkedin from './linkedin.js';
import x from './x.js';

export const providers = [meta, whatsapp, tiktok, tiktokAds, googleAds, youtube, ga4, linkedin, x];
export const byId = Object.fromEntries(providers.map(p => [p.id, p]));
// Cuentas de agencia: una sola autorización sirve para varios clientes (sus tokens no rotan al renovarse)
for (const p of [meta, tiktokAds, googleAds, youtube, ga4, linkedin]) p.reusable = true;

/** ¿Este proveedor corre en modo demo? (no tiene llaves y DEMO_MODE está activo) */
export const isDemo = (p) => !p.configured() && config.demoMode;
export const isAvailable = (p) => p.configured() || config.demoMode;

export function publicInfo(p) {
  return {
    id: p.id, name: p.name, networks: p.networks, icon: p.icon, color: p.color,
    description: p.description, permissions: p.permissions, setup: p.setup,
    configured: p.configured(), demo: isDemo(p), available: isAvailable(p),
    missingEnv: p.configured() ? [] : p.envKeys.filter(k => !process.env[k]),
    canPublish: p.canPublish || [], reusable: !!p.reusable,
  };
}

/** Qué proveedor publica en cada plataforma de la parrilla */
export const PUBLISHERS = { Facebook: 'meta', Instagram: 'meta', TikTok: 'tiktok', LinkedIn: 'linkedin', X: 'x' };
