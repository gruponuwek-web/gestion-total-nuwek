// Métricas calculadas: fórmulas propias con cualquier métrica del explorador.
// Ejemplo: {instagram.total_interactions} / {instagram.reach} * 100
// {prev:id} usa el valor del periodo anterior (solo en presentaciones, que sí lo tienen).

export const PRESETS = [
  { id: 'er_ig', label: 'Engagement rate Instagram', unit: 'pct', formula: '{instagram.total_interactions} / {instagram.reach} * 100' },
  { id: 'er_fb', label: 'Engagement rate Facebook', unit: 'pct', formula: '{facebook.page_post_engagements} / {facebook.page_total_media_view_unique} * 100' },
  { id: 'er_total', label: 'Engagement rate total (FB + IG)', unit: 'pct', formula: '({facebook.page_post_engagements} + {instagram.total_interactions}) / ({facebook.page_total_media_view_unique} + {instagram.reach}) * 100' },
  { id: 'eng_total', label: 'Interacciones totales (FB + IG)', unit: 'n', formula: '{facebook.page_post_engagements} + {instagram.total_interactions}' },
  { id: 'reach_total', label: 'Alcance total (FB + IG)', unit: 'n', formula: '{facebook.page_total_media_view_unique} + {instagram.reach}' },
  { id: 'net_ig', label: 'Seguidores netos Instagram', unit: 'n', formula: '{instagram.follows} - {instagram.unfollows}' },
  { id: 'growth_ig', label: 'Crecimiento de seguidores IG (%)', unit: 'pct', formula: '({instagram.follows} - {instagram.unfollows}) / {instagram.followers_count} * 100' },
  { id: 'save_rate_ig', label: 'Tasa de guardados IG', unit: 'pct', formula: '{instagram.saves} / {instagram.reach} * 100' },
  { id: 'ctr_link', label: 'CTR del enlace (Ads)', unit: 'pct', formula: '{meta_ads.inline_link_clicks} / {meta_ads.impressions} * 100' },
  { id: 'cpl', label: 'Costo por lead (Ads)', unit: 'money', formula: '{meta_ads.spend} / {meta_ads.actions.lead}' },
  { id: 'roas', label: 'ROAS (Ads)', unit: 'dec', formula: '{meta_ads.action_values.purchase} / {meta_ads.spend}' },
];

const TOKEN = /\{(prev:)?([a-z0-9_]+\.[a-zA-Z0-9_.\-]+)\}/g;
export const formulaIds = (f) => [...String(f || '').matchAll(TOKEN)].map(m => m[2]);

/** Evalúa una fórmula. cur/prev: {id: número}. Devuelve número o null si falta algún dato. */
export function evalFormula(formula, cur = {}, prev = null) {
  let missing = false;
  const expr = String(formula || '').replace(TOKEN, (_, p, id) => {
    const v = p ? prev?.[id] : cur[id];
    if (typeof v !== 'number' || !Number.isFinite(v)) { missing = true; return '0'; }
    return `(${v})`;
  });
  if (missing || !expr.trim() || !/^[0-9.+\-*/()\s e]*$/.test(expr)) return null;
  try {
    const r = Function(`"use strict"; return (${expr});`)();
    return Number.isFinite(r) ? Math.round(r * 100) / 100 : null;
  } catch { return null; }
}

export function validFormula(f) {
  const rest = String(f || '').replace(TOKEN, '1');
  return formulaIds(f).length > 0 && /^[0-9.+\-*/()\s]*$/.test(rest) && evalFormula(f.replace(TOKEN, '1')) !== undefined;
}

/** Definiciones guardadas por cliente (las crea la agencia en el panel). */
export function definitions(client) {
  return (client?.calcMetrics || []).filter(d => d && d.id && d.formula && validFormula(d.formula)).slice(0, 60);
}
