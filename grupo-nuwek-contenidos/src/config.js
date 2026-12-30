// Configuración central. Todo sale de variables de entorno (.env).
import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const env = (k, d = '') => (process.env[k] ?? d).toString().trim();
const bool = (k, d) => { const v = env(k, d ? 'true' : 'false').toLowerCase(); return v === 'true' || v === '1' || v === 'si' || v === 'sí'; };

export const DATA_DIR = path.resolve(ROOT, env('DATA_DIR', 'data'));
fs.mkdirSync(DATA_DIR, { recursive: true });

// Llave maestra para cifrar tokens. Si no existe, se genera una y se guarda en data/secret.key.
// IMPORTANTE: respalda ese archivo. Sin él, los tokens guardados no se pueden descifrar.
function loadMasterKey() {
  const fromEnv = env('ENCRYPTION_KEY');
  if (fromEnv) {
    const buf = /^[0-9a-f]{64}$/i.test(fromEnv) ? Buffer.from(fromEnv, 'hex') : crypto.createHash('sha256').update(fromEnv).digest();
    return buf;
  }
  const file = path.join(DATA_DIR, 'secret.key');
  if (fs.existsSync(file)) return Buffer.from(fs.readFileSync(file, 'utf8').trim(), 'hex');
  const key = crypto.randomBytes(32);
  fs.writeFileSync(file, key.toString('hex'), { mode: 0o600 });
  console.warn('[config] Se generó data/secret.key (llave de cifrado de tokens). Respáldala.');
  return key;
}

const PORT = Number(env('PORT', '3010'));
// En la nube la URL pública se detecta sola (Render, Railway, Fly) si no se define PUBLIC_URL
const cloudUrl = env('RENDER_EXTERNAL_URL') || (env('RAILWAY_PUBLIC_DOMAIN') ? `https://${env('RAILWAY_PUBLIC_DOMAIN')}` : '') || (env('FLY_APP_NAME') ? `https://${env('FLY_APP_NAME')}.fly.dev` : '');

export const META_DEFAULT_SCOPES = ['pages_show_list', 'pages_read_engagement', 'read_insights', 'pages_manage_posts', 'instagram_basic', 'instagram_manage_insights', 'instagram_content_publish', 'business_management', 'ads_read', 'pages_read_user_content', 'pages_manage_engagement', 'pages_manage_metadata', 'instagram_manage_comments', 'pages_messaging', 'instagram_manage_messages'];

export const config = {
  port: PORT,
  publicUrl: (env('PUBLIC_URL') || cloudUrl || `http://localhost:${PORT}`).replace(/\/$/, ''),
  production: env('NODE_ENV') === 'production',
  appName: env('APP_NAME', 'Grupo Nuwek'),
  appPassword: env('APP_PASSWORD'),
  timezone: env('APP_TIMEZONE', 'America/Mexico_City'),
  demoMode: bool('DEMO_MODE', true),
  syncHour: Number(env('SYNC_HOUR', '6')),
  syncMonths: Math.min(24, Math.max(1, Number(env('SYNC_MONTHS', '6')))),
  masterKey: loadMasterKey(),
  tunnel: { mode: env('TUNNEL').toLowerCase(), token: env('TUNNEL_TOKEN') },

  meta: {
    appId: env('META_APP_ID'),
    appSecret: env('META_APP_SECRET'),
    configId: env('META_CONFIG_ID'),          // Facebook Login for Business (opcional)
    waConfigId: env('META_WA_CONFIG_ID'),     // Config para WhatsApp (opcional)
    graphVersion: env('META_GRAPH_VERSION', 'v26.0'),
    webhookVerifyToken: env('META_WEBHOOK_VERIFY_TOKEN'),
    // Siempre incluye los permisos de la bandeja aunque un .env viejo traiga otra lista
    scopes: [...new Set([...env('META_SCOPES', '').split(','), ...META_DEFAULT_SCOPES].map(x => x.trim()).filter(Boolean))].join(','),
    waScopes: env('META_WA_SCOPES', 'whatsapp_business_management,whatsapp_business_messaging,business_management'),
  },
  tiktok: {
    clientKey: env('TIKTOK_CLIENT_KEY'),
    clientSecret: env('TIKTOK_CLIENT_SECRET'),
    scopes: env('TIKTOK_SCOPES', 'user.info.basic,user.info.profile,user.info.stats,video.list'),
    privacyLevel: env('TIKTOK_PRIVACY_LEVEL', 'SELF_ONLY'),
  },
  tiktokAds: {
    appId: env('TIKTOK_ADS_APP_ID'),
    secret: env('TIKTOK_ADS_SECRET'),
  },
  google: {
    clientId: env('GOOGLE_CLIENT_ID'),
    clientSecret: env('GOOGLE_CLIENT_SECRET'),
    adsDeveloperToken: env('GOOGLE_ADS_DEVELOPER_TOKEN'),
    adsLoginCustomerId: env('GOOGLE_ADS_LOGIN_CUSTOMER_ID').replace(/-/g, ''),
    adsApiVersion: env('GOOGLE_ADS_API_VERSION', 'v25'),
  },
  linkedin: {
    clientId: env('LINKEDIN_CLIENT_ID'),
    clientSecret: env('LINKEDIN_CLIENT_SECRET'),
    apiVersion: env('LINKEDIN_API_VERSION', '202606'),
    scopes: env('LINKEDIN_SCOPES', 'openid profile email w_member_social r_organization_social w_organization_social rw_organization_admin'),
  },
  x: {
    clientId: env('X_CLIENT_ID'),
    clientSecret: env('X_CLIENT_SECRET'),
    scopes: env('X_SCOPES', 'tweet.read tweet.write users.read offline.access'),
  },
};

export const redirectUri = (providerId) => `${config.publicUrl}/oauth/callback/${providerId}`;
