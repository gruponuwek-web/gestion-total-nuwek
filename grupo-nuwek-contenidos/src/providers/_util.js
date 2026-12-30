// Ayudantes compartidos por los proveedores.
export function addTo(monthly, network, key, values) {
  monthly[network] ??= {};
  const row = (monthly[network][key] ??= {});
  for (const [k, v] of Object.entries(values)) {
    if (v === undefined || v === null || Number.isNaN(v)) continue;
    row[k] = (row[k] || 0) + Number(v);
  }
}

export function setOn(monthly, network, key, values) {
  monthly[network] ??= {};
  const row = (monthly[network][key] ??= {});
  for (const [k, v] of Object.entries(values)) if (v !== undefined && v !== null && !Number.isNaN(v)) row[k] = Number(v);
}

export const selected = (conn, type) => (conn.assets || []).filter(a => a.selected && (!type || a.type === type));

export const num = (v) => (v === undefined || v === null || v === '' ? 0 : Number(v) || 0);

export const isVideoUrl = (u) => /\.(mp4|mov|m4v|webm)(\?|$)/i.test(u || '');

export function mediaList(post) {
  return String(post.mediaUrl || '').split(/\s*[\n,]\s*/).map(s => s.trim()).filter(Boolean);
}

export function captionOf(post) {
  return [post.copyOut, post.hashtags].filter(Boolean).join('\n\n').trim();
}
