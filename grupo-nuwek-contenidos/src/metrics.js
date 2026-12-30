// Catálogo de métricas (orgánicas y de pauta) y reglas para calcular el "resultado"
// de cada campaña según su objetivo. Lo usan el servidor (reporte del cliente) y el panel.

export const ORGANIC = {
  facebook: { name: 'Facebook', metrics: [
    ['followers', 'Seguidores'], ['newFollowers', 'Seguidores nuevos'], ['reach', 'Espectadores (alcance)'], ['views', 'Visualizaciones'],
    ['eng', 'Interacciones'], ['engRate', 'Tasa de interacción', 'pct'], ['likes', 'Reacciones'], ['comments', 'Comentarios'], ['shares', 'Compartidos'],
    ['linkClicks', 'Clics en enlace'], ['visits', 'Visitas a la página'], ['rep3s', 'Reproducciones de video'], ['posts', 'Publicaciones'],
  ] },
  instagram: { name: 'Instagram', metrics: [
    ['followers', 'Seguidores'], ['newFollowers', 'Seguidores nuevos'], ['reach', 'Cuentas alcanzadas'], ['views', 'Visualizaciones'],
    ['eng', 'Interacciones'], ['engRate', 'Tasa de interacción', 'pct'], ['engagedAccounts', 'Cuentas que interactuaron'], ['likes', 'Me gusta'], ['comments', 'Comentarios'],
    ['shares', 'Compartidos'], ['saves', 'Guardados'], ['replies', 'Respuestas a historias'], ['linkClicks', 'Toques en enlaces'],
  ] },
  tiktok: { name: 'TikTok', metrics: [
    ['followers', 'Seguidores'], ['views', 'Reproducciones'], ['likes', 'Me gusta'], ['comments', 'Comentarios'], ['shares', 'Compartidos'],
    ['eng', 'Interacciones'], ['posts', 'Videos publicados'],
  ] },
  youtube: { name: 'YouTube', metrics: [
    ['followers', 'Suscriptores'], ['newFollowers', 'Suscriptores netos'], ['views', 'Vistas'], ['watchMinutes', 'Minutos vistos'],
    ['likes', 'Me gusta'], ['comments', 'Comentarios'], ['shares', 'Compartidos'], ['eng', 'Interacciones'],
  ] },
  linkedin: { name: 'LinkedIn', metrics: [
    ['followers', 'Seguidores'], ['views', 'Impresiones'], ['reach', 'Impresiones únicas'], ['linkClicks', 'Clics'], ['likes', 'Reacciones'],
    ['comments', 'Comentarios'], ['shares', 'Compartidos'], ['eng', 'Interacciones'], ['engRate', 'Tasa de interacción', 'pct'],
  ] },
  x: { name: 'X', metrics: [
    ['followers', 'Seguidores'], ['views', 'Impresiones'], ['likes', 'Me gusta'], ['comments', 'Respuestas'], ['shares', 'Reposts y citas'],
    ['eng', 'Interacciones'], ['posts', 'Posts'],
  ] },
  whatsapp: { name: 'WhatsApp Business', metrics: [['sent', 'Mensajes enviados'], ['delivered', 'Mensajes entregados'], ['deliveryRate', 'Tasa de entrega', 'pct']] },
  ga4: { name: 'Sitio web (GA4)', metrics: [
    ['sessions', 'Sesiones'], ['users', 'Usuarios'], ['newUsers', 'Usuarios nuevos'], ['keyEvents', 'Conversiones (eventos clave)'], ['convRate', 'Tasa de conversión', 'pct'],
    ['socialOrganic', 'Sesiones desde redes (orgánico)'], ['socialPaid', 'Sesiones desde redes (pagado)'], ['searchOrganic', 'Sesiones desde Google (orgánico)'], ['searchPaid', 'Sesiones desde Google Ads'],
  ] },
};

/** Valores que no se suman entre meses: se toma el último disponible */
export const SNAPSHOT = new Set(['followers']);

export function computeOrganic(row = {}) {
  const r = { ...row };
  if (r.reach) r.engRate = +(((r.eng || 0) / r.reach) * 100).toFixed(2);
  if (r.sent) r.deliveryRate = +(((r.delivered || 0) / r.sent) * 100).toFixed(1);
  if (r.sessions) r.convRate = +(((r.keyEvents || 0) / r.sessions) * 100).toFixed(2);
  return r;
}

export const PAID = [
  ['spend', 'Inversión', 'money'], ['impressions', 'Impresiones'], ['reach', 'Alcance'], ['frequency', 'Frecuencia', 'dec'],
  ['clicks', 'Clics (todos)'], ['link_clicks', 'Clics en el enlace'], ['landing_page_views', 'Visitas a la página de destino'],
  ['ctr', 'CTR', 'pct'], ['cpc', 'CPC', 'money'], ['cpm', 'CPM', 'money'],
  ['video_views', 'Reproducciones de video'], ['thruplays', 'ThruPlays (15 s o completo)'], ['post_engagement', 'Interacciones con la publicación'],
  ['follows', 'Seguidores ganados'], ['messaging', 'Conversaciones iniciadas'], ['leads', 'Clientes potenciales (leads)'],
  ['app_installs', 'Instalaciones de la app'], ['purchases', 'Compras'], ['purchase_value', 'Valor de las compras', 'money'], ['roas', 'ROAS', 'dec'],
  ['conversions', 'Conversiones'], ['conversion_value', 'Valor de conversiones', 'money'],
  ['result', 'Resultado'], ['cost_per_result', 'Costo por resultado', 'money'],
];
/** Métricas que pueden ser "el resultado" de una campaña */
export const RESULT_OPTIONS = ['reach', 'impressions', 'clicks', 'link_clicks', 'landing_page_views', 'video_views', 'thruplays', 'post_engagement', 'follows', 'messaging', 'leads', 'app_installs', 'purchases', 'conversions'];

export const OBJECTIVES = {
  // Meta (ODAX y legados)
  OUTCOME_AWARENESS: ['Reconocimiento', 'reach'], OUTCOME_TRAFFIC: ['Tráfico', 'link_clicks'], OUTCOME_ENGAGEMENT: ['Interacción', 'post_engagement'],
  OUTCOME_LEADS: ['Clientes potenciales', 'leads'], OUTCOME_SALES: ['Ventas', 'purchases'], OUTCOME_APP_PROMOTION: ['Promoción de app', 'app_installs'],
  BRAND_AWARENESS: ['Reconocimiento', 'reach'], REACH: ['Alcance', 'reach'], LINK_CLICKS: ['Tráfico', 'link_clicks'], POST_ENGAGEMENT: ['Interacción', 'post_engagement'],
  VIDEO_VIEWS: ['Reproducciones de video', 'thruplays'], MESSAGES: ['Mensajes', 'messaging'], LEAD_GENERATION: ['Clientes potenciales', 'leads'],
  CONVERSIONS: ['Conversiones', 'purchases'], APP_INSTALLS: ['Instalaciones de app', 'app_installs'], PAGE_LIKES: ['Me gusta de la página', 'follows'],
  // Google Ads (tipo de canal)
  SEARCH: ['Búsqueda', 'conversions'], DISPLAY: ['Display', 'clicks'], VIDEO: ['Video (YouTube)', 'impressions'], PERFORMANCE_MAX: ['Performance Max', 'conversions'],
  SHOPPING: ['Shopping', 'conversions'], DEMAND_GEN: ['Demand Gen', 'clicks'], MULTI_CHANNEL: ['App', 'conversions'], LOCAL: ['Local', 'conversions'],
  // TikTok
  TRAFFIC: ['Tráfico', 'clicks'], ENGAGEMENT: ['Interacción', 'post_engagement'], COMMUNITY_INTERACTION: ['Interacción con la comunidad', 'follows'],
  APP_PROMOTION: ['Promoción de app', 'app_installs'], WEB_CONVERSIONS: ['Conversiones web', 'conversions'], PRODUCT_SALES: ['Ventas', 'purchases'],
};
const VIDEO_VIEWS_TT = ['Reproducciones de video', 'video_views'];

export function objectiveInfo(platform, objective) {
  if (platform === 'TikTok Ads' && objective === 'VIDEO_VIEWS') return VIDEO_VIEWS_TT;
  if (platform === 'TikTok Ads' && objective === 'LEAD_GENERATION') return ['Clientes potenciales', 'leads'];
  return OBJECTIVES[objective] || [objective ? objective.replace(/_/g, ' ').toLowerCase() : 'Sin objetivo', 'clicks'];
}

export const campaignKey = (ad) => `${ad.platform}:${ad.campaignId || ad.campaign}`;

/** Completa valores calculados y el resultado según la métrica elegida (o la del objetivo). */
export function computeCampaign(ad, chosenResult) {
  const m = { ...(ad.metrics || {}) };
  m.spend ??= ad.spend; m.impressions ??= ad.imp; m.reach ??= ad.reach; m.clicks ??= ad.clicks; m.leads ??= ad.leads;
  if (m.impressions && m.spend !== undefined) m.cpm ??= +((m.spend / m.impressions) * 1000).toFixed(2);
  if (m.clicks && m.spend !== undefined) m.cpc ??= +(m.spend / m.clicks).toFixed(2);
  if (m.impressions && m.clicks !== undefined) m.ctr ??= +((m.clicks / m.impressions) * 100).toFixed(2);
  if (m.reach && m.impressions) m.frequency ??= +(m.impressions / m.reach).toFixed(2);
  if (m.spend && m.purchase_value) m.roas = +(m.purchase_value / m.spend).toFixed(2);
  const [objectiveLabel, def] = objectiveInfo(ad.platform, ad.objective);
  const resultKey = chosenResult || def;
  const result = Number(m[resultKey]) || 0;
  m.result = result;
  m.cost_per_result = result ? +(m.spend / result).toFixed(2) : 0;
  return { ...ad, metrics: m, objectiveLabel, defaultResult: def, resultKey, resultLabel: (PAID.find(p => p[0] === resultKey) || [, resultKey])[1] };
}

export const catalog = () => ({ organic: ORGANIC, paid: PAID, resultOptions: RESULT_OPTIONS, objectives: OBJECTIVES });
