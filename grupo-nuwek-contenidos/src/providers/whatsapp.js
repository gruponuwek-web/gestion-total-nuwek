// WhatsApp Business (Cloud API) — misma app de Meta, permisos de WhatsApp.
// Obtiene las cuentas WABA autorizadas y sus números; sincroniza mensajes enviados/entregados.
import { config } from '../config.js';
import { request } from '../http.js';
import { metaAuthorizeUrl, metaExchange, metaGet, debugToken, metaHealth, G } from './meta.js';
import { addTo, selected, num } from './_util.js';
import { unix, monthKey } from '../time.js';

export default {
  id: 'whatsapp',
  name: 'WhatsApp Business',
  networks: ['whatsapp'],
  icon: 'whatsapp-logo',
  color: '#25d366',
  description: 'Números de WhatsApp Business (Cloud API): mensajes enviados, entregados y calidad del número.',
  permissions: ['Ver tus cuentas y números de WhatsApp Business', 'Leer estadísticas de mensajes enviados y entregados'],
  setup: 'https://developers.facebook.com/docs/whatsapp/embedded-signup',
  envKeys: ['META_APP_ID', 'META_APP_SECRET'],
  configured: () => !!(config.meta.appId && config.meta.appSecret),
  canPublish: [],

  authorizeUrl: ({ state, redirectUri }) => metaAuthorizeUrl({ state, redirectUri, scopes: config.meta.waScopes, configId: config.meta.waConfigId }),
  exchangeCode: metaExchange,

  async finalize(tokenSet) {
    const user = tokenSet.access_token;
    const me = await metaGet('/me', user, { fields: 'id,name' });
    const dbg = await debugToken(user);
    const wabaIds = new Set();
    for (const g of dbg.granular_scopes || []) if (g.scope === 'whatsapp_business_management') (g.target_ids || []).forEach(id => wabaIds.add(id));
    const assets = [];
    for (const waba of wabaIds) {
      let name = waba;
      try { name = (await metaGet(`/${waba}`, user, { fields: 'name' })).name || waba; } catch { /* sin nombre */ }
      let phones = [];
      try { phones = (await metaGet(`/${waba}/phone_numbers`, user, { fields: 'id,display_phone_number,verified_name,quality_rating' })).data || []; } catch { /* sin números */ }
      for (const ph of phones) assets.push({ id: ph.id, type: 'wa_phone', network: 'whatsapp', parent: waba, name: `${ph.verified_name || name} · ${ph.display_phone_number}`, quality: ph.quality_rating, selected: true });
      if (!phones.length) assets.push({ id: waba, type: 'wa_waba', network: 'whatsapp', name, selected: true });
    }
    return {
      account: { id: me.id, name: me.name },
      assets,
      emptyMsg: 'Tu Facebook no tiene ningún número de WhatsApp Business en la nube (Cloud API). Regístralo primero en business.facebook.com → WhatsApp Manager, o conéctalo con "Token permanente".',
      tokens: { user },
      expiresAt: dbg.expires_at ? dbg.expires_at * 1000 : Date.now() + (tokenSet.expires_in || 5184000) * 1000,
      dataAccessExpiresAt: dbg.data_access_expires_at ? dbg.data_access_expires_at * 1000 : null,
      scopes: dbg.scopes || [],
    };
  },
  refresh: null,
  health: metaHealth,

  async sync(conn, tokens, { months }) {
    const monthly = {}; const warnings = [];
    const wabas = new Set(selected(conn).map(a => a.parent || a.id));
    for (const waba of wabas) {
      try {
        const start = unix(months[0].start); const end = unix(months[months.length - 1].end);
        const r = await metaGet(`/${waba}`, tokens.user, { fields: `analytics.start(${start}).end(${end}).granularity(DAY)` });
        for (const p of r.analytics?.data_points || []) addTo(monthly, 'whatsapp', monthKey(p.start * 1000), { sent: num(p.sent), delivered: num(p.delivered) });
      } catch (e) { if (e.needsReauth) throw e; warnings.push(`WhatsApp ${waba}: ${e.message}`); }
    }
    return { monthly, ads: [], demographics: {}, warnings };
  },

  async revoke(conn, tokens) {
    if (conn.connectedVia === 'token') return; // token de sistema de la empresa: no se toca
    for (const perm of ['whatsapp_business_messaging', 'whatsapp_business_management']) {
      try { await request('whatsapp', G(`/me/permissions/${perm}`), { method: 'DELETE', query: { access_token: tokens.user } }); } catch { /* ya revocado */ }
    }
  },

  /** Conexión con token permanente (usuario del sistema del portafolio comercial) + ID de la cuenta WABA. */
  async fromToken({ token, wabaId }) {
    const user = String(token || '').trim(); const waba = String(wabaId || '').replace(/\D/g, '');
    if (!user || !waba) throw new Error('Falta el token o el ID de la cuenta de WhatsApp Business.');
    let info;
    try { info = await metaGet(`/${waba}`, user, { fields: 'id,name' }); }
    catch (e) { throw new Error(`Meta no aceptó el token o el ID: ${e.message}`); }
    const phones = (await metaGet(`/${waba}/phone_numbers`, user, { fields: 'id,display_phone_number,verified_name,quality_rating' }).catch(() => ({ data: [] }))).data || [];
    if (!phones.length) throw new Error('Esa cuenta de WhatsApp Business no tiene números registrados en la nube todavía.');
    let exp = null; try { const dbg = await debugToken(user); exp = dbg.expires_at ? dbg.expires_at * 1000 : null; } catch { /* sin datos de vencimiento */ }
    return {
      account: { id: `waba_${waba}`, name: info.name || `WhatsApp ${waba}` },
      assets: phones.map(ph => ({ id: ph.id, type: 'wa_phone', network: 'whatsapp', parent: waba, name: `${ph.verified_name || info.name} · ${ph.display_phone_number}`, quality: ph.quality_rating, selected: true })),
      tokens: { user }, expiresAt: exp, scopes: ['whatsapp_business_management', 'whatsapp_business_messaging'],
    };
  },
};
