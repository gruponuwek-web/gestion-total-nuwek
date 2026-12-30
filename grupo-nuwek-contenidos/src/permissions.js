// Diagnóstico de permisos de una conexión de Meta: qué funciones del panel ya puede usar
// (contestar mensajes, comentarios, publicar, métricas) y qué falta para activarlas.
import * as store from './db.js';
import { request } from './http.js';
import { G } from './providers/meta.js';
import { getTokens } from './engine.js';

const db = () => store.get();

export const FEATURES = [
  { id: 'messenger', label: 'Contestar mensajes de Messenger (Facebook)', perms: ['pages_messaging', 'pages_manage_metadata'], asset: 'fb_page' },
  { id: 'ig_dm', label: 'Contestar mensajes directos de Instagram', perms: ['instagram_manage_messages', 'instagram_basic'], asset: 'ig_account' },
  { id: 'fb_comments', label: 'Leer y contestar comentarios de Facebook', perms: ['pages_read_user_content', 'pages_manage_engagement'], asset: 'fb_page' },
  { id: 'ig_comments', label: 'Leer y contestar comentarios de Instagram', perms: ['instagram_manage_comments'], asset: 'ig_account' },
  { id: 'publish', label: 'Programar y publicar en Facebook e Instagram', perms: ['pages_manage_posts', 'instagram_content_publish'] },
  { id: 'insights', label: 'Métricas de páginas e Instagram', perms: ['read_insights', 'instagram_manage_insights', 'pages_read_engagement'] },
  { id: 'ads', label: 'Métricas de anuncios (Ads)', perms: ['ads_read'] },
];

export const STEPS = [
  'En developers.facebook.com abre tu app → "Casos de uso" y agrega: "Interactuar con clientes en Messenger" (pages_messaging) y "Administrar mensajes y contenido en Instagram" (instagram_manage_messages, instagram_manage_comments). Dentro de cada caso de uso pulsa "Agregar" junto a cada permiso.',
  'Mientras la app esté en modo Desarrollo, la persona que conecta debe tener un rol en la app (Roles de la app → Administrador, Desarrollador o Tester). Así no necesitas la revisión de Meta.',
  'En el Instagram del cliente (app del celular): Configuración → Mensajes y respuestas a historias → Herramientas conectadas → activa "Permitir acceso a los mensajes".',
  'La cuenta de Instagram debe ser profesional y estar vinculada a la página de Facebook.',
  'Vuelve a Grupo Nuwek → Conexiones → Reconectar. Facebook preguntará de nuevo por los permisos: deja todas las casillas marcadas y elige la página e Instagram del cliente.',
];

export async function connectionPermissions(connId) {
  const conn = db().connections.find(c => c.id === connId);
  if (!conn) throw Object.assign(new Error('La conexión no existe'), { status: 404 });
  if (conn.provider !== 'meta') return { provider: conn.provider, supported: false };
  let granted = new Set(conn.scopes || []); let declined = new Set(); let live = false; let error = null;
  if (!conn.demo) {
    try {
      const tokens = await getTokens(conn);
      const r = await request('meta', G('/me/permissions'), { query: { access_token: tokens.user } });
      granted = new Set((r.data || []).filter(x => x.status === 'granted').map(x => x.permission));
      declined = new Set((r.data || []).filter(x => x.status !== 'granted').map(x => x.permission));
      live = true;
      conn.scopes = [...granted]; store.save();
    } catch (e) { error = String(e.message || e).slice(0, 200); }
  } else {
    granted = new Set(FEATURES.flatMap(f => f.perms));
  }
  const selectedTypes = new Set((conn.assets || []).filter(a => a.selected).map(a => a.type));
  const features = FEATURES.map(f => {
    const missing = f.perms.filter(p => !granted.has(p));
    const noAsset = f.asset && !selectedTypes.has(f.asset);
    return { id: f.id, label: f.label, ok: !missing.length && !noAsset, missing, declined: missing.filter(p => declined.has(p)), noAsset: noAsset ? (f.asset === 'fb_page' ? 'Elige la página de Facebook del cliente en esta conexión.' : 'Elige la cuenta de Instagram del cliente en esta conexión.') : null };
  });
  return { provider: 'meta', supported: true, account: conn.account?.name || '', live, error, demo: !!conn.demo, granted: [...granted].sort(), features, steps: STEPS };
}
