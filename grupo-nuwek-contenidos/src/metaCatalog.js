// Catálogo completo de métricas que Meta expone por API (Graph v26).
// Cada entrada: [clave de la API, nombre en español, descripción, unidad].
// Unidades: n (número), ms, sec, pct, money, dec, text. Las métricas que Meta retire
// simplemente aparecen como "no disponible" en el explorador; no rompen nada.

export const FB_PAGE_FIELDS = [
  ['followers_count', 'Seguidores de la página', 'Personas que siguen la página hoy.', 'n', 'snapshot'],
  ['fan_count', 'Me gusta de la página', 'Personas a las que les gusta la página (hoy).', 'n', 'snapshot'],
  ['talking_about_count', 'Personas hablando de esto', 'Personas que interactuaron con la página en los últimos 7 días.', 'n', 'snapshot'],
  ['rating_count', 'Calificaciones', 'Número de reseñas/recomendaciones.', 'n', 'snapshot'],
  ['overall_star_rating', 'Calificación promedio', 'Estrellas promedio de la página.', 'dec', 'snapshot'],
];

// period=day: se suman los días del rango (salvo las marcadas snapshot, que toman el último día)
export const FB_PAGE_METRICS = [
  ['page_media_view', 'Visualizaciones', 'Veces que se vio el contenido de la página (reemplaza a impresiones).'],
  ['page_total_media_view_unique', 'Espectadores', 'Personas distintas que vieron contenido de la página (reemplaza a alcance).'],
  ['page_post_engagements', 'Interacciones con publicaciones', 'Reacciones, comentarios, compartidos y clics en las publicaciones.'],
  ['page_total_actions', 'Clics en acciones de la página', 'Clics en botones de contacto, cómo llegar, sitio web, llamar, etc.'],
  ['page_views_total', 'Visitas al perfil', 'Veces que se abrió el perfil de la página.'],
  ['page_follows', 'Seguidores (total)', 'Total de seguidores al final del periodo.', 'n', 'snapshot'],
  ['page_daily_follows', 'Nuevos seguidores', 'Veces que alguien empezó a seguir la página.'],
  ['page_daily_follows_unique', 'Nuevos seguidores (únicos)', 'Personas distintas que empezaron a seguir la página.'],
  ['page_daily_unfollows_unique', 'Dejaron de seguir', 'Personas que dejaron de seguir la página.'],
  ['page_video_views', 'Reproducciones de video (3 s)', 'Reproducciones de 3 segundos o más.'],
  ['page_video_views_unique', 'Personas que vieron videos', 'Personas distintas con al menos una reproducción de 3 s.'],
  ['page_video_views_organic', 'Reproducciones orgánicas', 'Reproducciones de 3 s sin pauta.'],
  ['page_video_views_paid', 'Reproducciones pagadas', 'Reproducciones de 3 s que vinieron de anuncios.'],
  ['page_video_views_autoplayed', 'Reproducciones automáticas', 'Reproducciones que iniciaron solas en el feed.'],
  ['page_video_views_click_to_play', 'Reproducciones con clic', 'Reproducciones que la persona inició.'],
  ['page_video_repeat_views', 'Repeticiones de video', 'Veces que alguien volvió a ver un video.'],
  ['page_video_complete_views_30s', 'Reproducciones de 30 s', 'Videos vistos 30 segundos o completos.'],
  ['page_video_complete_views_30s_unique', 'Personas con 30 s de video', 'Personas que vieron 30 s o el video completo.'],
  ['page_video_view_time', 'Tiempo de reproducción', 'Tiempo total que se vieron los videos.', 'ms'],
  ['page_actions_post_reactions_like_total', 'Reacciones "Me gusta"', 'Reacciones 👍 en publicaciones.'],
  ['page_actions_post_reactions_love_total', 'Reacciones "Me encanta"', 'Reacciones ❤️ en publicaciones.'],
  ['page_actions_post_reactions_wow_total', 'Reacciones "Me asombra"', 'Reacciones 😮.'],
  ['page_actions_post_reactions_haha_total', 'Reacciones "Me divierte"', 'Reacciones 😆.'],
  ['page_actions_post_reactions_sorry_total', 'Reacciones "Me entristece"', 'Reacciones 😢.'],
  ['page_actions_post_reactions_anger_total', 'Reacciones "Me enoja"', 'Reacciones 😡.'],
];

// Publicaciones de Facebook (lifetime). Los objetos se suman o se separan por tipo.
export const FB_POST_METRICS = [
  ['post_media_view', 'Visualizaciones', 'Veces que se vio la publicación.'],
  ['post_total_media_view_unique', 'Espectadores', 'Personas distintas que la vieron.'],
  ['post_clicks', 'Clics', 'Clics en cualquier parte de la publicación.'],
  ['post_reactions_like_total', 'Me gusta', ''],
  ['post_reactions_love_total', 'Me encanta', ''],
  ['post_reactions_wow_total', 'Me asombra', ''],
  ['post_reactions_haha_total', 'Me divierte', ''],
  ['post_video_views', 'Reproducciones (3 s)', ''],
  ['post_video_views_unique', 'Personas que lo vieron (3 s)', ''],
  ['post_video_avg_time_watched', 'Tiempo promedio visto', '', 'ms'],
  ['post_video_view_time', 'Tiempo total visto', '', 'ms'],
  ['post_video_complete_views_organic', 'Vistas completas orgánicas', ''],
];

export const IG_ACCOUNT_FIELDS = [
  ['followers_count', 'Seguidores', 'Seguidores de la cuenta hoy.', 'n', 'snapshot'],
  ['follows_count', 'Seguidos', 'Cuentas que sigue la marca.', 'n', 'snapshot'],
  ['media_count', 'Publicaciones totales', 'Publicaciones en el perfil.', 'n', 'snapshot'],
];

// period=day + metric_type=total_value (máx. 30 días por consulta)
export const IG_ACCOUNT_METRICS = [
  ['reach', 'Cuentas alcanzadas', 'Cuentas distintas que vieron tu contenido.'],
  ['views', 'Visualizaciones (antes impresiones)', 'Veces que se vio tu contenido (posts, reels, historias, en vivo). Meta la usa en lugar de las impresiones desde 2025.'],
  ['accounts_engaged', 'Cuentas que interactuaron', 'Cuentas distintas que interactuaron con tu contenido.'],
  ['total_interactions', 'Interacciones totales', 'Me gusta, comentarios, guardados, compartidos y respuestas.'],
  ['likes', 'Me gusta', ''],
  ['comments', 'Comentarios', ''],
  ['shares', 'Compartidos', ''],
  ['saves', 'Guardados', ''],
  ['replies', 'Respuestas a historias', ''],
  ['reposts', 'Reposts', 'Veces que alguien republicó tu contenido.'],
  ['profile_links_taps', 'Toques en enlaces y botones', 'Toques en el link, llamar, correo, cómo llegar.'],
  ['website_clicks', 'Clics al sitio web', 'Toques en el enlace del perfil (métrica antigua).'],
  ['profile_views', 'Visitas al perfil', 'Veces que se vio el perfil.'],
];
// Desgloses de la cuenta: de dónde vienen las visualizaciones y el alcance
export const IG_ACCOUNT_BREAKDOWNS = [
  ['views', 'media_product_type', { REEL: ['views_reels', 'Visualizaciones de Reels'], POST: ['views_posts', 'Visualizaciones de publicaciones'], STORY: ['views_stories', 'Visualizaciones de historias'], CAROUSEL_CONTAINER: ['views_carousels', 'Visualizaciones de carruseles'], AD: ['views_ads', 'Visualizaciones desde anuncios'] }],
  ['views', 'follower_type', { FOLLOWER: ['views_followers', 'Visualizaciones de seguidores'], NON_FOLLOWER: ['views_non_followers', 'Visualizaciones de no seguidores'] }],
  ['reach', 'follower_type', { FOLLOWER: ['reach_followers', 'Alcance en seguidores'], NON_FOLLOWER: ['reach_non_followers', 'Alcance en no seguidores'] }],
  ['profile_links_taps', 'contact_button_type', { BOOK_NOW: ['taps_book', 'Toques en Reservar'], CALL: ['taps_call', 'Toques en Llamar'], DIRECTION: ['taps_direction', 'Toques en Cómo llegar'], EMAIL: ['taps_email', 'Toques en Correo'], TEXT: ['taps_text', 'Toques en Mensaje'], INSTANT_EXPERIENCE: ['taps_instant', 'Toques en Experiencia instantánea'] }],
];
// Se piden aparte porque necesitan desglose
export const IG_ACCOUNT_SPECIAL = [
  ['follows', 'Nuevos seguidores', 'Cuentas que empezaron a seguirte (desglose de follows_and_unfollows).'],
  ['unfollows', 'Dejaron de seguir', 'Cuentas que dejaron de seguirte.'],
  ['follower_count', 'Cambio neto de seguidores', 'Suma de seguidores ganados por día (solo últimos 30 días).'],
];

export const IG_MEDIA_COMMON = ['reach', 'views', 'likes', 'comments', 'shares', 'saved', 'total_interactions'];
export const IG_MEDIA_EXTRA = { feed: ['follows', 'profile_visits', 'profile_activity', 'reposts'], reels: ['ig_reels_avg_watch_time', 'ig_reels_video_view_total_time', 'reposts', 'reels_skip_rate'], story: ['replies', 'navigation', 'follows', 'profile_visits', 'profile_activity', 'link_clicks', 'reposts'] };
// Se piden una por una: Meta marca error si la publicación no se compartió también en Facebook
export const IG_MEDIA_OPTIONAL = { feed: ['facebook_views', 'total_views'], reels: ['crossposted_views', 'facebook_views', 'total_views'], story: ['facebook_views', 'total_views'] };
// Desgloses: omisiones de historias (toques) y acciones en el perfil
export const IG_MEDIA_BREAKDOWNS = { story: [['navigation', 'story_navigation_action_type', 'nav_'], ['profile_activity', 'action_type', 'pa_']], feed: [['profile_activity', 'action_type', 'pa_']], reels: [] };
export const IG_MEDIA_LABELS = {
  reach: ['Alcance', 'Cuentas distintas que la vieron.'], views: ['Visualizaciones', ''], likes: ['Me gusta', ''], comments: ['Comentarios', ''], shares: ['Compartidos', ''],
  saved: ['Guardados', ''], total_interactions: ['Interacciones', ''], follows: ['Seguidores ganados', ''], profile_visits: ['Visitas al perfil', ''], profile_activity: ['Acciones en el perfil', ''],
  reels_skip_rate: ['Tasa de omisión', '% de vistas que se saltaron el Reel en los primeros 3 segundos.', 'pct'], crossposted_views: ['Vistas en Facebook (compartido)', ''], facebook_views: ['Vistas en Facebook', ''], total_views: ['Vistas totales (IG + FB)', ''], link_clicks: ['Clics en el enlace', ''],
  reposts: ['Reposts', ''], ig_reels_avg_watch_time: ['Tiempo promedio visto', '', 'ms'], ig_reels_video_view_total_time: ['Tiempo total visto', '', 'ms'], replies: ['Respuestas', ''], navigation: ['Navegación (toques)', ''],
};

// Meta Ads: campos de /insights. Los que son listas (actions...) se separan por tipo de acción.
export const ADS_FIELDS = [
  ['spend', 'Importe gastado', '', 'money'], ['impressions', 'Impresiones', ''], ['reach', 'Alcance', ''], ['frequency', 'Frecuencia', '', 'dec'],
  ['clicks', 'Clics (todos)', ''], ['unique_clicks', 'Clics únicos (todos)', ''], ['ctr', 'CTR (todos)', '', 'pct'], ['unique_ctr', 'CTR único (todos)', '', 'pct'],
  ['cpc', 'CPC (todos)', '', 'money'], ['cpm', 'CPM', 'Costo por mil impresiones.', 'money'], ['cpp', 'Costo por mil personas alcanzadas', '', 'money'],
  ['cost_per_unique_click', 'Costo por clic único', '', 'money'], ['inline_link_clicks', 'Clics en el enlace', ''], ['unique_inline_link_clicks', 'Clics únicos en el enlace', ''],
  ['inline_link_click_ctr', 'CTR del enlace', '', 'pct'], ['cost_per_inline_link_click', 'CPC del enlace', '', 'money'], ['inline_post_engagement', 'Interacción con la publicación', ''],
  ['cost_per_inline_post_engagement', 'Costo por interacción', '', 'money'], ['outbound_clicks', 'Clics salientes', ''], ['unique_outbound_clicks', 'Clics salientes únicos', ''],
  ['outbound_clicks_ctr', 'CTR saliente', '', 'pct'], ['cost_per_outbound_click', 'Costo por clic saliente', '', 'money'], ['website_ctr', 'CTR al sitio web', '', 'pct'],
  ['social_spend', 'Gasto con contexto social', '', 'money'],
  ['actions', 'Acciones', ''], ['unique_actions', 'Acciones únicas', ''], ['action_values', 'Valor de acciones', '', 'money'], ['cost_per_action_type', 'Costo por acción', '', 'money'],
  ['conversions', 'Conversiones', ''], ['conversion_values', 'Valor de conversiones', '', 'money'], ['cost_per_conversion', 'Costo por conversión', '', 'money'],
  ['purchase_roas', 'ROAS de compras', '', 'dec'], ['website_purchase_roas', 'ROAS de compras en sitio web', '', 'dec'],
  ['video_play_actions', 'Reproducciones de video', ''], ['video_thruplay_watched_actions', 'ThruPlays', ''], ['cost_per_thruplay', 'Costo por ThruPlay', '', 'money'],
  ['video_p25_watched_actions', 'Video visto al 25%', ''], ['video_p50_watched_actions', 'Video visto al 50%', ''], ['video_p75_watched_actions', 'Video visto al 75%', ''],
  ['video_p95_watched_actions', 'Video visto al 95%', ''], ['video_p100_watched_actions', 'Video visto al 100%', ''], ['video_30_sec_watched_actions', 'Video visto 30 s', ''],
  ['video_avg_time_watched_actions', 'Tiempo promedio de video', '', 'sec'],
];
export const ADS_AD_ONLY = [['quality_ranking', 'Clasificación de calidad', '', 'text'], ['engagement_rate_ranking', 'Clasificación de interacción', '', 'text'], ['conversion_rate_ranking', 'Clasificación de conversión', '', 'text']];
// Grupos para pedir por partes si Meta rechaza algún campo
export const ADS_GROUPS = [
  ['spend', 'impressions', 'reach', 'frequency', 'clicks', 'unique_clicks', 'ctr', 'unique_ctr', 'cpc', 'cpm', 'cpp', 'cost_per_unique_click'],
  ['inline_link_clicks', 'unique_inline_link_clicks', 'inline_link_click_ctr', 'cost_per_inline_link_click', 'inline_post_engagement', 'cost_per_inline_post_engagement', 'outbound_clicks', 'unique_outbound_clicks', 'outbound_clicks_ctr', 'cost_per_outbound_click', 'website_ctr', 'social_spend'],
  ['actions', 'unique_actions', 'action_values', 'cost_per_action_type'],
  ['conversions', 'conversion_values', 'cost_per_conversion', 'purchase_roas', 'website_purchase_roas'],
  ['video_play_actions', 'video_thruplay_watched_actions', 'cost_per_thruplay', 'video_p25_watched_actions', 'video_p50_watched_actions', 'video_p75_watched_actions', 'video_p95_watched_actions', 'video_p100_watched_actions', 'video_30_sec_watched_actions', 'video_avg_time_watched_actions'],
];

// Nombres de los tipos de acción más comunes
export const ACTION_TYPES = {
  link_click: 'Clics en el enlace', landing_page_view: 'Visitas a la página de destino', omni_landing_page_view: 'Visitas a la página de destino', page_engagement: 'Interacción con la página',
  post_engagement: 'Interacción con la publicación', post_reaction: 'Reacciones', comment: 'Comentarios', post: 'Compartidos', 'onsite_conversion.post_save': 'Guardados', like: 'Me gusta de la página',
  'onsite_conversion.follow': 'Seguidores ganados', follow: 'Seguidores ganados', video_view: 'Reproducciones de 3 s', photo_view: 'Vistas de foto',
  lead: 'Clientes potenciales', 'onsite_conversion.lead_grouped': 'Leads en formularios de Meta', 'offsite_conversion.fb_pixel_lead': 'Leads en el sitio (píxel)', leadgen_grouped: 'Leads (formularios)',
  'onsite_conversion.messaging_conversation_started_7d': 'Conversaciones iniciadas', 'onsite_conversion.messaging_first_reply': 'Primeras respuestas', 'onsite_conversion.total_messaging_connection': 'Contactos de mensajería',
  'onsite_conversion.messaging_block': 'Bloqueos de mensajería', purchase: 'Compras', omni_purchase: 'Compras (todas)', 'offsite_conversion.fb_pixel_purchase': 'Compras en el sitio (píxel)', onsite_web_purchase: 'Compras en el sitio',
  add_to_cart: 'Agregados al carrito', omni_add_to_cart: 'Agregados al carrito (todos)', 'offsite_conversion.fb_pixel_add_to_cart': 'Agregados al carrito (píxel)', initiate_checkout: 'Pagos iniciados',
  omni_initiated_checkout: 'Pagos iniciados (todos)', 'offsite_conversion.fb_pixel_initiate_checkout': 'Pagos iniciados (píxel)', add_payment_info: 'Información de pago agregada', view_content: 'Vistas de contenido',
  'offsite_conversion.fb_pixel_view_content': 'Vistas de contenido (píxel)', complete_registration: 'Registros completados', 'offsite_conversion.fb_pixel_complete_registration': 'Registros (píxel)',
  search: 'Búsquedas', contact_total: 'Contactos', schedule_total: 'Citas agendadas', submit_application_total: 'Solicitudes enviadas', subscribe_total: 'Suscripciones',
  app_install: 'Instalaciones de la app', mobile_app_install: 'Instalaciones de la app (móvil)', omni_app_install: 'Instalaciones de la app (todas)', app_custom_event: 'Eventos de la app',
  'offsite_conversion.fb_pixel_custom': 'Conversiones personalizadas (píxel)', 'onsite_conversion.flow_complete': 'Formularios instantáneos completados', checkin: 'Visitas registradas', rsvp: 'Respuestas a eventos',
};
export const actionLabel = (t) => ACTION_TYPES[t] || t.replace(/^offsite_conversion\.fb_pixel_/, 'Píxel: ').replace(/^onsite_conversion\./, 'En Meta: ').replace(/_/g, ' ');

const FIELD = Object.fromEntries([...ADS_FIELDS, ...ADS_AD_ONLY].map(f => [f[0], f]));
const num = (v) => (v === undefined || v === null || v === '' ? 0 : Number(v) || 0);
/** Aplana una fila de insights: las listas (actions, cost_per_action_type...) se separan por tipo. */
export function flattenAds(row) {
  const out = {};
  for (const [k, v] of Object.entries(row)) {
    if (!FIELD[k]) continue;
    if (Array.isArray(v)) {
      const onlyVideo = v.length && v.every(a => a.action_type === 'video_view');
      for (const a of v) out[onlyVideo ? k : `${k}.${a.action_type}`] = FIELD[k][3] === 'text' ? a.value : num(a.value);
    } else out[k] = FIELD[k][3] === 'text' ? v : num(v);
  }
  return out;
}
export function adsLabel(key) {
  const [f, t] = key.split(/\.(.+)/);
  const def = FIELD[f]; if (!def) return [key, 'n'];
  return [t ? `${def[1]}: ${actionLabel(t)}` : def[1], def[3] || 'n'];
}
