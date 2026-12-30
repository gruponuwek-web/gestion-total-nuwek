// Utilidades de posts multi-red: cada post puede ir a varias redes con su propio
// copy y formato. Se usan en publicación, scheduler y links del cliente.
export const PUBLISHERS = { Facebook: 'meta', Instagram: 'meta', TikTok: 'tiktok', LinkedIn: 'linkedin', X: 'x' };
export const MANUAL_NETWORKS = ['YouTube', 'Threads', 'Pinterest'];

export const networksOf = (p) => (Array.isArray(p.networks) && p.networks.length ? p.networks : [p.platform]).filter(Boolean);
export const copyFor = (p, net) => (p.copies && typeof p.copies[net] === 'string' && p.copies[net].trim() ? p.copies[net] : p.copyOut || '');
export const formatFor = (p, net) => (p.formats && p.formats[net]) || p.format || '';
export const logKey = (postId, net) => `${postId}:${net}`;

/** Post "aplanado" para una red: así cada proveedor recibe platform/copy/format de esa red. */
export function forNetwork(p, net) {
  return { ...p, platform: net, copyOut: copyFor(p, net), format: formatFor(p, net), hashtags: net === 'X' ? '' : p.hashtags };
}

// ---------- extras de Meta: colaboradores y enlace en historias
export const isStory = (f) => /story|historia/i.test(f || '');
export const isReel = (f) => /reel|9:16|video/i.test(f || '') && !isStory(f);
export const COLLAB_MAX = { Facebook: 5, Instagram: 3 };
/** Colaboradores de una red, limpios: acepta usuarios, @usuarios, IDs o la dirección del perfil. */
export function collabsOf(p, net) {
  const raw = p.collabs && typeof p.collabs[net] === 'string' ? p.collabs[net] : '';
  const one = (t) => {
    let v = t.trim(); if (!v) return '';
    const id = v.match(/[?&]id=(\d{5,})/) || v.match(/facebook\.com\/people\/[^/]+\/(\d{5,})/i); if (id) return id[1];
    v = v.replace(/^https?:\/\//i, '').replace(/^(www\.|m\.|web\.)?(facebook|instagram|fb)\.com\/(pg\/)?/i, '');
    return v.split(/[/?#]/)[0].replace(/^@/, '');
  };
  return [...new Set(raw.split(/[\s,;]+/).map(one).filter(Boolean))].slice(0, COLLAB_MAX[net] || 0);
}
/** Lo que el post pide y la API de Meta no permite. Con extrasAuto se publica solo, sin eso. */
export function manualExtras(p, net) {
  if (p.extrasAuto || !COLLAB_MAX[net]) return [];
  const f = formatFor(p, net);
  if (isStory(f)) return String(p.storyLink || '').trim() ? ['link'] : [];
  return net === 'Facebook' && !isReel(f) && collabsOf(p, net).length ? ['collab'] : [];
}
