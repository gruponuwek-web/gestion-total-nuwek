/* slides.js — Dibuja cada slide de una presentación. Lo usan el panel (editor) y la
   página pública del cliente. No depende de otras librerías. */
(function () {
  const e = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const n = (v) => Number(v) || 0;
  const f = (v) => { v = n(v); return v >= 1e6 ? (v / 1e6).toFixed(1) + 'M' : v >= 1e4 ? (v / 1e3).toFixed(1) + 'k' : Math.round(v).toLocaleString('es-MX'); };
  const money = (v) => '$' + n(v).toLocaleString('es-MX', { maximumFractionDigits: v < 100 ? 2 : 0 });
  const pctTxt = (v) => (v === null || v === undefined ? '—' : n(v).toFixed(2) + '%');
  const SOCIAL = ['facebook', 'instagram', 'tiktok', 'youtube', 'linkedin', 'x'];
  const ADS = ['meta_ads', 'google_ads', 'tiktok_ads'];
  const NET = { facebook: ['Facebook', '#0866ff', 'facebook-logo'], instagram: ['Instagram', '#d6249f', 'instagram-logo'], tiktok: ['TikTok', '#111111', 'tiktok-logo'], youtube: ['YouTube', '#ff0000', 'youtube-logo'], linkedin: ['LinkedIn', '#0a66c2', 'linkedin-logo'], x: ['X', '#111111', 'x-logo'],
    meta_ads: ['Meta Ads', '#0866ff', 'meta-logo'], google_ads: ['Google Ads', '#fbbc04', 'google-logo'], tiktok_ads: ['TikTok Ads', '#fe2c55', 'tiktok-logo'], Instagram: ['Instagram', '#d6249f', 'instagram-logo'], Facebook: ['Facebook', '#0866ff', 'facebook-logo'], TikTok: ['TikTok', '#111111', 'tiktok-logo'], LinkedIn: ['LinkedIn', '#0a66c2', 'linkedin-logo'], X: ['X', '#111111', 'x-logo'], YouTube: ['YouTube', '#ff0000', 'youtube-logo'], Threads: ['Threads', '#111111', 'threads-logo'], Pinterest: ['Pinterest', '#e60023', 'pinterest-logo'] };
  const TYPE = { video: ['Video / Reel', 'video-camera'], carousel: ['Carrusel', 'images'], image: ['Imagen', 'image'], text: ['Texto', 'text-aa'], story: ['Historia', 'circle-dashed'] };
  const OBJ = { OUTCOME_AWARENESS: ['Reconocimiento', 'reach'], OUTCOME_TRAFFIC: ['Tráfico', 'link_clicks'], OUTCOME_ENGAGEMENT: ['Interacción', 'post_engagement'], OUTCOME_LEADS: ['Clientes potenciales', 'leads'], OUTCOME_SALES: ['Ventas', 'purchases'], OUTCOME_APP_PROMOTION: ['App', 'app_installs'],
    SEARCH: ['Búsqueda', 'conversions'], DISPLAY: ['Display', 'clicks'], VIDEO: ['Video', 'impressions'], PERFORMANCE_MAX: ['Performance Max', 'conversions'], SHOPPING: ['Shopping', 'conversions'], VIDEO_VIEWS: ['Reproducciones', 'video_views'], TRAFFIC: ['Tráfico', 'clicks'], WEB_CONVERSIONS: ['Conversiones', 'conversions'], LEAD_GENERATION: ['Clientes potenciales', 'conversions'] };
  const RES_LABEL = { reach: 'alcance', impressions: 'impresiones', clicks: 'clics', link_clicks: 'clics al enlace', landing_page_views: 'visitas a la página', video_views: 'reproducciones', thruplays: 'ThruPlays', post_engagement: 'interacciones', follows: 'seguidores', messaging: 'conversaciones', leads: 'leads', app_installs: 'instalaciones', purchases: 'compras', conversions: 'conversiones' };
  const fmtShort = (x) => ({ 'Reel / Snack 9:16': 'Reel / Video', 'Carrusel 4:5': 'Carrusel', 'Post único / Imagen 4:5': 'Imagen', 'Story 9:16': 'Story', 'Solo texto': 'Solo texto' })[x] || x || '';
  const sumT = (totals, nets, k) => nets.reduce((s, x) => s + n(totals?.[x]?.[k]), 0);

  const FONT = { inter: "'Open Sans',system-ui,sans-serif", poppins: "'Poppins',sans-serif", montserrat: "'Montserrat',sans-serif", dmsans: "'DM Sans',sans-serif", playfair: "'Playfair Display',Georgia,serif", lora: "'Lora',Georgia,serif", space: "'Space Grotesk',sans-serif", system: 'system-ui,-apple-system,Segoe UI,Roboto,sans-serif' };
  const GFONT = { poppins: 'Poppins:wght@400;600;800;900', montserrat: 'Montserrat:wght@400;600;800;900', dmsans: 'DM+Sans:wght@400;600;800;900', playfair: 'Playfair+Display:wght@600;800;900', lora: 'Lora:wght@500;700' };
  const safeUrl = (u) => (typeof u === 'string' && (/^\/brand\/[a-z-]+\.png$/.test(u) || /^\/files\/f_[a-zA-Z0-9]+\.[a-z0-9]+$/.test(u) || /^https:\/\/[^\s"'()<>]+$/.test(u)) ? u : '');
  function vars(ctx, s = {}, extra = '') {
    const st = ctx.style || {}; const v = [];
    for (const [k, css] of [['accent', '--sl-acc'], ['accent2', '--sl-acc2'], ['bg', '--sl-bg'], ['ink', '--sl-ink'], ['card', '--sl-card']]) if (/^#[0-9a-f]{3,8}$/i.test(st[k] || '')) v.push(`${css}:${st[k]}`);
    if (st.accent && !st.accent2) v.push(`--sl-acc2:color-mix(in srgb, ${st.accent} 45%, white)`);
    if (st.accent) v.push(`--sl-soft:color-mix(in srgb, ${st.accent} 9%, var(--sl-bg))`, `--sl-line:color-mix(in srgb, ${st.accent} 14%, var(--sl-bg))`);
    if (lum(st.accent) !== null) v.push(`--sl-onacc:${lum(st.accent) > 150 ? '#000000' : '#ffffff'}`);
    if (FONT[st.font]) v.push(`font-family:${FONT[st.font]}`);
    if (FONT[st.headFont]) v.push(`--sl-hfont:${FONT[st.headFont]}`);
    if (/^#[0-9a-f]{3,8}$/i.test(s.bg || '')) v.push(`--sl-bg:${s.bg}`);
    if (/^#[0-9a-f]{3,8}$/i.test(s.ink || '')) v.push(`--sl-ink:${s.ink}`, `--sl-mut:color-mix(in srgb, ${s.ink} 70%, transparent)`);
    const img = safeUrl(s.bgImage);
    if (img) v.push(`background-image:linear-gradient(rgba(0,0,0,${Number(s.dim ?? 0.35)}),rgba(0,0,0,${Number(s.dim ?? 0.35)})),url('${img}')`, 'background-size:cover', 'background-position:center');
    return `data-theme="${e(ctx.theme || 'nuwek')}" style="${e(v.join(';') + (extra ? ';' + extra : ''))}"`;
  }
  function logos(ctx) {
    const st = ctx.style || {}; const a = safeUrl(st.clientLogo), b = safeUrl(st.logo);
    if (!a && !b) return '';
    return `<div class="sl-logos" style="${st.logoPos === 'left' ? 'left:64px;right:auto' : ''}">${a ? `<img src="${e(a)}" alt="">` : ''}${b ? `<img src="${e(b)}" alt="">` : ''}</div>`;
  }
  // Isologo según el fondo: negativo en temas oscuros o sobre fotografía (regla de la guía de estilo)
  const DARK = ['nuwek_verde', 'nuwek_negro', 'oscuro'];
  const lum = (h) => { const m = /^#([0-9a-f]{6})$/i.exec(h || ''); if (!m) return null; const v = parseInt(m[1], 16); return (0.299 * (v >> 16) + 0.587 * ((v >> 8) & 255) + 0.114 * (v & 255)); };
  function nuwekLogo(ctx, s, photo) { const l = lum(s?.bg || ctx.style?.bg); const dark = photo || (l === null ? DARK.includes(ctx.theme) : l < 128); return `/brand/nuwek-horizontal${dark ? '-negativo' : ''}.png`; }
  const BLOB = '<svg class="blob" viewBox="0 0 530 720" aria-hidden="true"><polygon points="362,0 530,0 530,720 100,720" fill="var(--sl-acc2)"/><polygon points="276,0 310,0 48,720 14,720" fill="var(--sl-acc)" opacity=".9"/></svg>';
  function footer(ctx) { const st = ctx.style || {}; return `<div class="sl-foot"><span>${st.footer ? e(st.footer) + ' · ' : ''}${e(ctx.rangeLabel)}</span><span>${st.hideNumbers ? '' : `${ctx.index}/${ctx.total}`}</span></div>`; }

  function delta(cur, prev, invert = false) {
    if (!prev) return '<span class="sl-delta flat">sin comparativo</span>';
    const p = Math.round(((cur - prev) / prev) * 100);
    const good = invert ? p < 0 : p > 0;
    return `<span class="sl-delta ${p === 0 ? 'flat' : good ? 'up' : 'down'}">${p > 0 ? '▲' : p < 0 ? '▼' : '='} ${Math.abs(p)}%</span>`;
  }
  function thumb(item, label, rank) {
    const net = NET[item.network] || NET[item.platform === 'Meta Ads' ? 'meta_ads' : item.platform === 'Google Ads' ? 'google_ads' : 'tiktok_ads'] || ['', '#223c36', 'image'];
    const t = TYPE[item.type] || (item.isVideo ? TYPE.video : TYPE.image);
    const src = item.thumb;
    return `<div class="sl-thumb">${src ? `<img src="${e(src)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">` : ''}<div class="sl-ph" style="${src ? 'display:none' : `background:linear-gradient(135deg,${net[1]},#101d1a)`}"><i class="ph ph-${t[1]}"></i></div>${label ? `<span class="sl-badge" style="background:${net[1]}">${e(label)}</span>` : ''}${rank ? `<span class="sl-rank">${rank}</span>` : ''}</div>`;
  }
  function lineChart(seriesList, { w = 1150, h = 330, labels = [] } = {}) {
    const all = seriesList.flatMap(s => s.values); const max = Math.max(1, ...all);
    const len = Math.max(...seriesList.map(s => s.values.length), 1); const pad = 34;
    const x = (i) => pad + (len === 1 ? 0 : (i / (len - 1)) * (w - pad * 2)); const y = (v) => h - 28 - (v / max) * (h - 60);
    const grid = [0, 0.5, 1].map(t => `<line x1="${pad}" x2="${w - pad}" y1="${y(max * t)}" y2="${y(max * t)}" stroke="var(--sl-line)" stroke-dasharray="4 4"/><text x="0" y="${y(max * t) + 4}" font-size="12" fill="var(--sl-mut)" font-weight="700">${f(max * t)}</text>`).join('');
    const paths = seriesList.map(s => `<path d="${s.values.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ')}" fill="none" stroke="${s.color}" stroke-width="3.5" stroke-linejoin="round" stroke-linecap="round"/>`).join('');
    const step = Math.max(1, Math.ceil(len / 8));
    const xl = labels.map((l, i) => (i % step === 0 || i === len - 1 ? `<text x="${x(i)}" y="${h - 6}" font-size="12" text-anchor="middle" fill="var(--sl-mut)" font-weight="700">${e(l)}</text>` : '')).join('');
    return `<svg viewBox="0 0 ${w} ${h}" width="100%" height="${h}" role="img" aria-label="Gráfica">${grid}${paths}${xl}</svg>`;
  }
  const dayLabel = (d) => { const [, m, dd] = d.split('-'); return `${Number(dd)}/${Number(m)}`; };

  function resultOf(ad, chosen) {
    const m = ad.metrics || {}; const [label, def] = OBJ[ad.objective] || ['', 'clicks'];
    const key = chosen && chosen !== 'auto' ? chosen : def; const v = n(m[key]);
    return { key, value: v, label: RES_LABEL[key] || key, objective: label, cpr: v ? n(m.spend) / v : 0 };
  }

  // ---------------------------------------------------------------- slides
  const R = {};
  R.cover = (r, s, ctx) => { const img = safeUrl(s.bgImage) ? '' : safeUrl(ctx.style?.coverImage); return `<div class="sl sl-cover${img || safeUrl(s.bgImage) ? ' sl-photo' : ''}" ${vars(ctx, img ? { ...s, bgImage: img } : s)}>${ctx.style?.logo || ctx.style?.clientLogo ? logos(ctx) : `<img class="sl-brandlogo" src="${nuwekLogo(ctx, s, !!(img || safeUrl(s.bgImage)))}" alt="Grupo Nuwek">`}${img || safeUrl(s.bgImage) ? '' : BLOB}
    <div class="sl-kicker">${e(r.client.name)}</div><div class="sl-h">${e(s.title || r.name)}</div><div class="sl-sub" style="font-size:22px">${e(ctx.rangeLabel)}</div>${s.note ? `<div class="sl-note" style="margin-top:28px;max-width:720px">${e(s.note)}</div>` : ''}</div>`; };

  function frame(r, s, ctx, body, sub = '') {
    return `<div class="sl${safeUrl(s.bgImage) ? ' sl-photo' : ''}" ${vars(ctx, s)}>${logos(ctx)}<div class="sl-kicker">${e(r.client.name)}</div><div class="sl-h">${e(s.title)}</div>${sub ? `<div class="sl-sub">${sub}</div>` : ''}<div class="sl-body">${body}${s.note ? `<div class="sl-note">${e(s.note)}</div>` : ''}</div>${footer(ctx)}</div>`;
  }

  R.kpis = (r, s, ctx) => {
    const T = r.data.totals, P = r.data.previous?.totals || {};
    const nets = SOCIAL.filter(x => T[x]);
    if (!nets.length) return frame(r, s, ctx, '<div class="sl-empty">Sin datos orgánicos en este periodo.</div>');
    const reach = sumT(T, nets, 'reach'), eng = sumT(T, nets, 'eng');
    const cards = [['Seguidores', sumT(T, nets, 'followers'), sumT(P, nets, 'followers')], ['Alcance', reach, sumT(P, nets, 'reach')], ['Visualizaciones', sumT(T, nets, 'views'), sumT(P, nets, 'views')], ['Interacciones', eng, sumT(P, nets, 'eng')], ['Seguidores nuevos', sumT(T, nets, 'newFollowers'), sumT(P, nets, 'newFollowers')], ['Tasa de interacción', reach ? (eng / reach) * 100 : 0, sumT(P, nets, 'reach') ? (sumT(P, nets, 'eng') / sumT(P, nets, 'reach')) * 100 : 0, 'pct']];
    return frame(r, s, ctx, `<div class="sl-grid" style="grid-template-columns:repeat(3,1fr)">${cards.map(([l, v, p, k]) => `<div class="sl-kpi"><div class="v">${k === 'pct' ? pctTxt(v) : f(v)}</div><div class="l">${l}</div>${delta(v, p)}</div>`).join('')}</div>`, `${nets.map(x => NET[x][0]).join(' · ')} · vs ${e(ctx.prevLabel)}`);
  };

  R.top_posts = (r, s, ctx) => {
    const sort = s.sort || 'eng';
    const list = (r.data.posts || []).filter(p => !s.postType || p.type === s.postType).sort((a, b) => n(b.metrics[sort]) - n(a.metrics[sort])).slice(0, s.limit || 5);
    if (!list.length) return frame(r, s, ctx, `<div class="sl-empty">No hubo ${s.postType ? (TYPE[s.postType] || [s.postType])[0].toLowerCase() + 's' : 'publicaciones'} en este periodo.<br>Puedes ocultar esta slide.</div>`);
    return frame(r, s, ctx, `<div class="sl-grid" style="grid-template-columns:repeat(${Math.max(list.length, 4)},1fr)">${list.map((p, i) => `<div class="sl-post">${thumb(p, NET[p.network]?.[0], i + 1)}
      <div class="sl-cap">${e(p.caption || 'Sin texto')}</div><div class="sl-mets"><span>❤ ${f(p.metrics.likes)}</span><span>💬 ${f(p.metrics.comments)}</span>${p.metrics.shares !== undefined ? `<span>↗ ${f(p.metrics.shares)}</span>` : ''}${p.metrics.saves ? `<span>🔖 ${f(p.metrics.saves)}</span>` : ''}${p.metrics.reach ? `<span>👁 ${f(p.metrics.reach)}</span>` : p.metrics.views ? `<span>▶ ${f(p.metrics.views)}</span>` : ''}</div></div>`).join('')}</div>`,
      `Top ${list.length} por ${({ eng: 'interacciones', reach: 'alcance', views: 'visualizaciones', shares: 'compartidos', saves: 'guardados', comments: 'comentarios', likes: 'me gusta' })[sort]}`);
  };

  R.evolution = (r, s, ctx) => {
    const k = s.metric || 'reach'; const series = r.data.series || {};
    const nets = SOCIAL.filter(x => series[x] && Object.values(series[x]).some(v => v[k]));
    const days = [...new Set(nets.flatMap(x => Object.keys(series[x])))].sort();
    if (!days.length) return frame(r, s, ctx, '<div class="sl-empty">Sin datos diarios para esta métrica.</div>');
    const chart = lineChart(nets.map(x => ({ color: NET[x][1], values: days.map(d => n(series[x][d]?.[k])) })), { labels: days.map(dayLabel) });
    return frame(r, s, ctx, `${chart}<div style="display:flex;gap:16px;margin-top:8px">${nets.map(x => `<span class="sl-pill"><span style="width:10px;height:10px;border-radius:50%;background:${NET[x][1]}"></span>${NET[x][0]} · ${f(days.reduce((a, d) => a + n(series[x][d]?.[k]), 0))}</span>`).join('')}</div>`, ({ reach: 'Alcance', views: 'Visualizaciones', eng: 'Interacciones', newFollowers: 'Seguidores nuevos' })[k] + ' por día');
  };

  R.platforms = (r, s, ctx) => {
    const T = r.data.totals; const nets = SOCIAL.filter(x => T[x]);
    if (!nets.length) return frame(r, s, ctx, '<div class="sl-empty">Sin datos.</div>');
    const maxReach = Math.max(1, ...nets.map(x => n(T[x].reach) || n(T[x].views)));
    return frame(r, s, ctx, `<table class="sl-table"><thead><tr><th>Red</th><th>Seguidores</th><th>Alcance</th><th style="width:30%"></th><th>Visualizaciones</th><th>Interacciones</th><th>Tasa int.</th></tr></thead><tbody>${nets.map(x => { const t = T[x]; const base = n(t.reach) || n(t.views); return `<tr><td><b style="color:${NET[x][1]}">●</b> ${NET[x][0]}${(r.data.approx || []).includes(x) ? ' <small>*</small>' : ''}</td><td>${f(t.followers)}</td><td>${t.reach ? f(t.reach) : '—'}</td><td><div class="sl-bars-track"><div class="sl-bar" style="width:${(base / maxReach) * 100}%;background:${NET[x][1]}"></div></div></td><td>${t.views ? f(t.views) : '—'}</td><td>${f(t.eng)}</td><td>${t.reach ? pctTxt((n(t.eng) / n(t.reach)) * 100) : '—'}</td></tr>`; }).join('')}</tbody></table>${(r.data.approx || []).length ? '<p style="font-size:12px;color:var(--sl-mut);margin-top:8px">* Estimado a partir de datos mensuales.</p>' : ''}`);
  };

  R.content_types = (r, s, ctx) => {
    const g = {};
    for (const p of r.data.posts || []) { const t = (g[p.type] ??= { n: 0, eng: 0, reach: 0 }); t.n++; t.eng += n(p.metrics.eng); t.reach += n(p.metrics.reach || p.metrics.views); }
    const rows = Object.entries(g).sort((a, b) => b[1].eng / b[1].n - a[1].eng / a[1].n);
    if (!rows.length) return frame(r, s, ctx, '<div class="sl-empty">Sin publicaciones en el periodo.</div>');
    const max = Math.max(...rows.map(([, t]) => t.eng / t.n), 1);
    return frame(r, s, ctx, `<div style="display:flex;flex-direction:column;gap:22px">${rows.map(([k, t]) => `<div style="display:grid;grid-template-columns:220px 1fr 300px;align-items:center;gap:20px"><div style="font-size:20px;font-weight:900"><i class="ph ph-${(TYPE[k] || TYPE.image)[1]}"></i> ${(TYPE[k] || [k])[0]}</div><div class="sl-bars-track" style="height:26px;border-radius:10px"><div class="sl-bar" style="height:26px;border-radius:10px;width:${(t.eng / t.n / max) * 100}%"></div></div><div style="font-size:15px;color:var(--sl-mut);font-weight:700">${t.n} publicaciones · <b style="color:var(--sl-ink)">${f(t.eng / t.n)}</b> interacciones promedio</div></div>`).join('')}</div>`, 'Interacciones promedio por publicación');
  };

  R.best_times = (r, s, ctx) => {
    const posts = r.data.posts || []; const slots = r.data.localSlots || {};
    if (posts.length < 3) return frame(r, s, ctx, '<div class="sl-empty">Se necesitan más publicaciones para calcular horarios.</div>');
    const blocks = [[6, 9, '6-9'], [9, 12, '9-12'], [12, 15, '12-15'], [15, 18, '15-18'], [18, 21, '18-21'], [21, 24, '21-24']];
    const days = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
    const grid = days.map(() => blocks.map(() => ({ n: 0, eng: 0 })));
    for (const p of posts) { const sl = slots[p.id]; if (!sl) continue; const di = (sl.dow + 6) % 7; const bi = blocks.findIndex(([a, b]) => sl.hour >= a && sl.hour < b); if (bi < 0) continue; grid[di][bi].n++; grid[di][bi].eng += n(p.metrics.eng); }
    const max = Math.max(1, ...grid.flat().map(c => (c.n ? c.eng / c.n : 0)));
    const top = grid.flatMap((row, di) => row.map((c, bi) => ({ di, bi, avg: c.n ? c.eng / c.n : 0 }))).filter(x => x.avg).sort((a, b) => b.avg - a.avg).slice(0, 3);
    return frame(r, s, ctx, `<div style="display:grid;grid-template-columns:1fr 320px;gap:36px"><table class="sl-heat" style="border-spacing:6px;border-collapse:separate"><thead><tr><th></th>${blocks.map(b => `<th style="font-size:12px;color:var(--sl-mut)">${b[2]} h</th>`).join('')}</tr></thead><tbody>${grid.map((row, di) => `<tr><th style="font-size:14px;text-align:left">${days[di]}</th>${row.map(c => { const a = c.n ? c.eng / c.n : 0; return `<td style="background:${a ? `color-mix(in srgb, var(--sl-acc) ${Math.round(15 + (a / max) * 85)}%, transparent)` : 'var(--sl-soft)'};color:${a / max > .5 ? 'var(--sl-onacc)' : 'var(--sl-ink)'}">${a ? f(a) : ''}</td>`; }).join('')}</tr>`).join('')}</tbody></table>
      <div><div class="sl-kicker" style="margin-bottom:12px">Mejores momentos</div>${top.map((t, i) => `<div class="sl-kpi" style="margin-bottom:12px;padding:16px"><div style="font-size:24px;font-weight:900">${i + 1}. ${['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'][t.di]} ${blocks[t.bi][2]} h</div><div class="l">${f(t.avg)} interacciones promedio</div></div>`).join('')}</div></div>`, 'Interacciones promedio según día y hora de publicación');
  };

  function compareTable(rows) {
    return `<table class="sl-table"><thead><tr><th>Métrica</th><th>Periodo anterior</th><th>Este periodo</th><th>Cambio</th></tr></thead><tbody>${rows.map(([l, a, b, k, inv]) => `<tr><td>${l}</td><td>${k === 'money' ? money(b) : k === 'pct' ? pctTxt(b) : f(b)}</td><td><b>${k === 'money' ? money(a) : k === 'pct' ? pctTxt(a) : f(a)}</b></td><td>${delta(a, b, inv)}</td></tr>`).join('')}</tbody></table>`;
  }
  R.vs_previous = (r, s, ctx) => {
    const T = r.data.totals, P = r.data.previous?.totals || {}; const nets = SOCIAL.filter(x => T[x]);
    const rows = [['Alcance', sumT(T, nets, 'reach'), sumT(P, nets, 'reach')], ['Visualizaciones', sumT(T, nets, 'views'), sumT(P, nets, 'views')], ['Interacciones', sumT(T, nets, 'eng'), sumT(P, nets, 'eng')], ['Seguidores nuevos', sumT(T, nets, 'newFollowers'), sumT(P, nets, 'newFollowers')], ...nets.map(x => [`Alcance ${NET[x][0]}`, n(T[x].reach) || n(T[x].views), n(P[x]?.reach) || n(P[x]?.views)])];
    return frame(r, s, ctx, compareTable(rows), `${e(ctx.rangeLabel)} vs ${e(ctx.prevLabel)}`);
  };

  R.insights = (r, s, ctx) => frame(r, s, ctx, (s.bullets || []).length ? `<ul class="sl-list">${s.bullets.map(b => `<li>${e(b)}</li>`).join('')}</ul>` : '<div class="sl-empty">Agrega aquí los hallazgos del periodo.</div>');
  R.conclusion = (r, s, ctx) => frame(r, s, ctx, s.text ? `<div class="sl-text">${e(s.text)}</div>` : '<div class="sl-empty">Escribe la conclusión y los próximos pasos.</div>');
  R.blank = R.conclusion;
  R.closing = (r, s, ctx) => `<div class="sl sl-cover${safeUrl(s.bgImage) ? ' sl-photo' : ''}" ${vars(ctx, s)}>${logos(ctx)}${safeUrl(s.bgImage) ? '' : BLOB}<div class="sl-h">${e(s.title)}</div><div class="sl-sub" style="font-size:22px;max-width:760px">${e(s.text || '')}</div></div>`;

  // ---------------- Ads
  function adsTotals(T) { const o = {}; for (const x of ADS) for (const [k, v] of Object.entries(T?.[x] || {})) o[k] = (o[k] || 0) + n(v); return o; }
  R.ads_kpis = (r, s, ctx) => {
    const a = adsTotals(r.data.totals), p = adsTotals(r.data.previous?.totals);
    if (!a.spend) return frame(r, s, ctx, '<div class="sl-empty">Sin inversión registrada en este periodo.</div>');
    const res = a.conversions || a.leads || 0, resP = p.conversions || p.leads || 0;
    const cards = [['Inversión', a.spend, p.spend, 'money'], ['Impresiones', a.impressions, p.impressions], ['Clics', a.clicks, p.clicks], ['CTR', a.impressions ? a.clicks / a.impressions * 100 : 0, p.impressions ? p.clicks / p.impressions * 100 : 0, 'pct'], ['Conversiones', res, resP], ['Costo por conversión', res ? a.spend / res : 0, resP ? p.spend / resP : 0, 'money', true]];
    if (a.purchase_value) cards.push(['ROAS', a.purchase_value / a.spend, p.purchase_value && p.spend ? p.purchase_value / p.spend : 0, 'dec']);
    return frame(r, s, ctx, `<div class="sl-grid" style="grid-template-columns:repeat(${cards.length > 6 ? 4 : 3},1fr)">${cards.map(([l, v, pv, k, inv]) => `<div class="sl-kpi"><div class="v">${k === 'money' ? money(v) : k === 'pct' ? pctTxt(v) : k === 'dec' ? n(v).toFixed(2) + 'x' : f(v)}</div><div class="l">${l}</div>${delta(v, pv, inv)}</div>`).join('')}</div>`, `${ADS.filter(x => r.data.totals[x]).map(x => NET[x][0]).join(' · ')} · vs ${e(ctx.prevLabel)}`);
  };
  R.top_ads = (r, s, ctx) => {
    const sort = s.sort || 'result';
    const list = (r.data.ads || []).map(a => ({ ...a, res: resultOf(a, r.resultMetric) }))
      .sort((a, b) => sort === 'result' ? b.res.value - a.res.value : sort === 'cpr' ? (a.res.cpr || 1e12) - (b.res.cpr || 1e12) : sort === 'hook' ? hook(b) - hook(a) : n(b.metrics[sort]) - n(a.metrics[sort])).slice(0, s.limit || 6);
    if (!list.length) return frame(r, s, ctx, '<div class="sl-empty">Sin anuncios en el periodo.</div>');
    return frame(r, s, ctx, `<div class="sl-grid" style="grid-template-columns:repeat(${list.length > 4 ? 3 : 2},1fr)">${list.map((a, i) => `<div class="sl-ad">${thumb({ ...a, type: a.isVideo ? 'video' : 'image' }, '')}<div style="padding:12px 14px;display:flex;flex-direction:column;gap:6px;min-width:0">
      <div style="display:flex;justify-content:space-between;gap:8px"><b style="font-size:14px;line-height:1.2;overflow:hidden;max-height:34px">${i + 1}. ${e(a.name)}</b>${a.status ? `<span class="sl-pill" style="font-size:10px;padding:2px 7px;${/ACTIVE|ENABLED/.test(a.status) ? 'background:#dcfce7;color:#15803d' : ''}">${/ACTIVE|ENABLED/.test(a.status) ? 'Activo' : /PAUSED/.test(a.status) ? 'Pausado' : e(a.status.toLowerCase())}</span>` : ''}</div>
      <div style="font-size:11px;color:var(--sl-mut);font-weight:700">${e(a.platform)} · ${e(a.res.objective || a.campaign || '')}</div>
      <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:6px;font-size:12px"><div><b style="font-size:17px">${f(a.res.value)}</b><br><span style="color:var(--sl-mut)">${e(a.res.label)}</span></div><div><b style="font-size:17px">${a.res.cpr ? money(a.res.cpr) : '—'}</b><br><span style="color:var(--sl-mut)">costo/res.</span></div><div><b style="font-size:17px">${money(a.metrics.spend)}</b><br><span style="color:var(--sl-mut)">gasto</span></div></div>
      ${a.isVideo && a.metrics.impressions ? `<div class="sl-score">Hook <div class="t"><span style="width:${Math.min(100, hook(a) * 2)}%"></span></div>${hook(a).toFixed(0)}%</div>` : ''}
      <div class="sl-score">CTR <div class="t"><span style="width:${Math.min(100, n(a.metrics.ctr || (a.metrics.clicks / a.metrics.impressions * 100)) * 25)}%;background:var(--sl-acc)"></span></div>${pctTxt(a.metrics.ctr || (a.metrics.impressions ? a.metrics.clicks / a.metrics.impressions * 100 : 0))}</div>
      </div></div>`).join('')}</div>`, `Ordenados por ${({ result: 'resultados', cpr: 'menor costo por resultado', spend: 'inversión', hook: 'hook rate', ctr: 'CTR' })[sort] || sort}`);
  };
  const hook = (a) => (a.metrics.impressions ? (n(a.metrics.video_views) / n(a.metrics.impressions)) * 100 : 0);
  R.funnel = (r, s, ctx) => {
    const ads = r.data.ads || []; const t = (k) => ads.reduce((a, x) => a + n(x.metrics[k]), 0);
    const steps = [['Impresiones', t('impressions')], ['Clics', t('clicks')], ['Visitas a la página', t('landing_page_views')], ['Resultados', ads.reduce((a, x) => a + resultOf(x, r.resultMetric).value, 0)]].filter(([, v], i) => v || i < 2);
    if (!steps[0][1]) return frame(r, s, ctx, '<div class="sl-empty">Sin datos de anuncios.</div>');
    return frame(r, s, ctx, `<div style="display:flex;flex-direction:column;gap:14px;align-items:center">${steps.map(([l, v], i) => `<div style="width:${100 - i * 17}%;background:color-mix(in srgb, var(--sl-acc) ${100 - i * 14}%, var(--sl-bg));color:${i < 3 ? 'var(--sl-onacc)' : 'var(--sl-ink)'};border-radius:14px;padding:18px 26px;display:flex;justify-content:space-between;align-items:center"><span style="font-size:20px;font-weight:900">${l}</span><span style="font-size:26px;font-weight:900">${f(v)}${i ? `<small style="font-size:14px;opacity:.85;margin-left:10px">${steps[i - 1][1] ? ((v / steps[i - 1][1]) * 100).toFixed(1) : 0}% del paso anterior</small>` : ''}</span></div>`).join('')}</div>`);
  };
  R.spend_trend = (r, s, ctx) => {
    const S2 = r.data.adsSeries || {}; const days = Object.keys(S2).sort();
    if (!days.length) return frame(r, s, ctx, '<div class="sl-empty">Sin datos diarios.</div>');
    const chart = lineChart([{ color: 'var(--sl-acc)', values: days.map(d => n(S2[d].spend)) }, { color: '#16a34a', values: days.map(d => n(S2[d].conversions || S2[d].leads) * (Math.max(...days.map(x => n(S2[x].spend))) / Math.max(1, ...days.map(x => n(S2[x].conversions || S2[x].leads))))) }], { labels: days.map(dayLabel) });
    return frame(r, s, ctx, `${chart}<div style="display:flex;gap:16px;margin-top:8px"><span class="sl-pill"><span style="width:10px;height:10px;border-radius:50%;background:var(--sl-acc)"></span>Inversión diaria · total ${money(days.reduce((a, d) => a + n(S2[d].spend), 0))}</span><span class="sl-pill"><span style="width:10px;height:10px;border-radius:50%;background:#16a34a"></span>Conversiones (escala relativa) · ${f(days.reduce((a, d) => a + n(S2[d].conversions || S2[d].leads), 0))}</span></div>`);
  };
  R.campaigns = (r, s, ctx) => {
    const g = {};
    for (const a of r.data.ads || []) { const k = `${a.platform} · ${a.campaign || a.name}`; const x = (g[k] ??= { spend: 0, res: 0, clicks: 0, imp: 0, label: '' }); const res = resultOf(a, r.resultMetric); x.spend += n(a.metrics.spend); x.res += res.value; x.clicks += n(a.metrics.clicks); x.imp += n(a.metrics.impressions); x.label = res.label; }
    const rows = Object.entries(g).sort((a, b) => b[1].spend - a[1].spend).slice(0, 8); const max = Math.max(1, ...rows.map(([, x]) => x.spend));
    if (!rows.length) return frame(r, s, ctx, '<div class="sl-empty">Sin campañas.</div>');
    return frame(r, s, ctx, `<table class="sl-table"><thead><tr><th>Campaña</th><th style="width:26%">Inversión</th><th>Resultados</th><th>Costo/resultado</th><th>CTR</th></tr></thead><tbody>${rows.map(([k, x]) => `<tr><td>${e(k)}</td><td><div style="display:flex;align-items:center;gap:8px"><div class="sl-bars-track" style="flex:1"><div class="sl-bar" style="width:${(x.spend / max) * 100}%"></div></div>${money(x.spend)}</div></td><td>${f(x.res)} <small style="color:var(--sl-mut)">${e(x.label)}</small></td><td>${x.res ? money(x.spend / x.res) : '—'}</td><td>${x.imp ? pctTxt((x.clicks / x.imp) * 100) : '—'}</td></tr>`).join('')}</tbody></table>`);
  };
  R.ads_vs_previous = (r, s, ctx) => {
    const a = adsTotals(r.data.totals), p = adsTotals(r.data.previous?.totals); const res = a.conversions || a.leads || 0, resP = p.conversions || p.leads || 0;
    return frame(r, s, ctx, compareTable([['Inversión', a.spend, p.spend, 'money'], ['Impresiones', a.impressions, p.impressions], ['Clics', a.clicks, p.clicks], ['CTR', a.impressions ? a.clicks / a.impressions * 100 : 0, p.impressions ? p.clicks / p.impressions * 100 : 0, 'pct'], ['Conversiones', res, resP], ['Costo por conversión', res ? a.spend / res : 0, resP ? p.spend / resP : 0, 'money', true]]), `${e(ctx.rangeLabel)} vs ${e(ctx.prevLabel)}`);
  };

  // ---------------- Parrilla
  R.post = (r, s, ctx) => {
    const p = r.posts?.[s.postId];
    if (!p) return frame(r, s, ctx, '<div class="sl-empty">Este post ya no existe en la parrilla.</div>');
    const a = (p.assets || [])[0];
    const vp = p.cover?.web || p.cover?.url || a?.poster || a?.thumb || '';
    const media = a ? (/^video\//.test(a.type) ? (vp && !ctx.interactive ? `<img src="${e(vp)}" alt="" style="width:100%;height:100%;object-fit:contain;background:#000">` : `<video src="${e(a.url)}" ${vp ? `poster="${e(vp)}" preload="none"` : 'preload="metadata"'} ${ctx.interactive ? 'controls' : ''} playsinline style="width:100%;height:100%;object-fit:contain;background:#000"></video>`) : /^image\//.test(a.type) ? `<img src="${e(a.web || a.url)}" alt="" style="width:100%;height:100%;object-fit:contain;background:#000">` : '') : `<div class="sl-ph" style="background:linear-gradient(135deg,#223c36,#101d1a);font-size:20px;flex-direction:column;gap:10px"><i class="ph ph-image" style="font-size:48px"></i>Arte pendiente</div>`;
    const dl = p.date ? new Date(`${p.date}T12:00`).toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long' }) : 'Fecha por definir';
    const net0 = (p.networks || [])[0];
    const mock = window.Mockup && net0 && (p.assets || []).length ? `<div style="width:340px;max-height:680px;overflow:hidden;border-radius:18px;box-shadow:0 20px 50px rgba(0,0,0,.18)">${window.Mockup.render({ assets: p.assets, cover: p.cover, copy: (p.copies || {})[net0] || p.copy, hashtags: p.hashtags, format: p.format }, net0, r.brand || { name: r.client?.name })}</div>` : '';
    const st = p.review?.status === 'aprobado' ? '<span class="sl-pill" style="background:#dcfce7;color:#15803d">✓ Aprobado</span>' : p.review?.status === 'ajuste' ? '<span class="sl-pill" style="background:#fef3c7;color:#92400e">Cambios solicitados</span>' : '';
    return `<div class="sl" ${vars(ctx, s, 'padding:0;flex-direction:row')}>
      ${mock ? `<div style="width:470px;height:720px;background:#eef1f5;display:flex;align-items:center;justify-content:center;overflow:hidden">${mock}</div>` : `<div style="width:470px;height:720px;background:#0f1115;position:relative;display:flex;align-items:center;justify-content:center">${media}${(p.assets || []).length > 1 ? `<span class="sl-badge" style="background:rgba(0,0,0,.7)">1 / ${p.assets.length}</span>` : ''}</div>`}
      <div style="flex:1;padding:52px 56px;display:flex;flex-direction:column;min-width:0">
        <div class="sl-kicker">${e(dl)}${p.date && p.time ? ' · ' + e(p.time) : ''}${p.dateTentative ? ' · fecha tentativa' : ''}</div>
        <div class="sl-h" style="font-size:38px">${e(p.title || s.title)}</div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin:10px 0 18px">${(p.networks || []).map(x => `<span class="sl-pill"><i class="ph-fill ph-${(NET[x] || [, , 'share-network'])[2]}" style="color:${(NET[x] || [, '#666'])[1]}"></i>${e(x)}</span>`).join('')}<span class="sl-pill">${e(fmtShort(p.format))}</span>${st}</div>
        <div style="font-size:17px;line-height:1.5;white-space:pre-wrap;overflow:hidden;flex:1;max-height:380px">${e(p.copy || '')}${p.hashtags ? `\n\n<span style="color:var(--sl-acc)">${e(p.hashtags)}</span>` : ''}</div>
        ${(p.assets || []).length > 1 ? `<div style="display:flex;gap:6px;margin-top:12px">${p.assets.slice(1, 7).map(x => `<div style="width:64px;height:80px;border-radius:8px;overflow:hidden;background:#111">${/^image\//.test(x.type) ? `<img src="${e(x.thumb || x.url)}" style="width:100%;height:100%;object-fit:cover">` : x.thumb || x.poster ? `<img src="${e(x.thumb || x.poster)}" style="width:100%;height:100%;object-fit:cover">` : ''}</div>`).join('')}</div>` : ''}
        ${s.note ? `<div class="sl-note">${e(s.note)}</div>` : ''}
      </div></div>`;
  };
  R.feed_preview = (r, s, ctx) => {
    const posts = Object.values(r.posts || {}).filter(p => (p.networks || []).includes('Instagram') && !/Story/.test(p.format)).sort((a, b) => r.gridId ? (b.gridOrder ?? 0) - (a.gridOrder ?? 0) : ((b.date || '9999') + (b.time || '')).localeCompare((a.date || '9999') + (a.time || ''))).slice(0, 12);
    return frame(r, s, ctx, `<div style="display:flex;gap:48px;align-items:flex-start"><div class="sl-feed">${posts.map(p => { const a = (p.assets || [])[0]; return `<div>${a && /^image\//.test(a.type) ? `<img src="${e(a.thumb || a.web || a.url)}" alt="">` : a && /^video\//.test(a.type) ? ((p.cover || a.thumb || a.poster) ? `<img src="${e(p.cover?.thumb || p.cover?.web || p.cover?.url || a.thumb || a.poster)}" alt="">` : `<video src="${e(a.url)}#t=0.5" muted></video>`) : `<div class="sl-ph" style="background:linear-gradient(135deg,#f3da5d,#223c36);font-size:24px"><i class="ph ph-image"></i></div>`}</div>`; }).join('') || ''}</div>
      <div style="flex:1"><p style="font-size:20px;line-height:1.5">${posts.length ? `Así se verán las próximas <b>${posts.length}</b> publicaciones de Instagram en el perfil (la más reciente arriba a la izquierda).` : 'No hay publicaciones de Instagram en este periodo.'}</p></div></div>`);
  };

  // ---------------- Slides libres y personalizadas
  const para = (t) => e(t || '').replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
  R.section = (r, s, ctx) => `<div class="sl sl-cover sl-section${safeUrl(s.bgImage) ? ' sl-photo' : ''}" ${vars(ctx, s)}>${logos(ctx)}<div class="sl-bar-acc"></div><div class="sl-kicker">${e(s.kicker || r.client.name)}</div><div class="sl-h" style="font-size:64px">${e(s.title)}</div>${s.text ? `<div class="sl-sub" style="font-size:22px;max-width:820px;margin-top:12px;white-space:pre-line">${para(s.text)}</div>` : ''}${footer(ctx)}</div>`;
  R.text_image = (r, s, ctx) => {
    const img = safeUrl(s.image); const right = s.layout !== 'left';
    const pic = `<div style="flex:0 0 46%;height:720px;background:var(--sl-soft);position:relative">${img ? `<img src="${e(img)}" alt="" style="width:100%;height:100%;object-fit:${s.fit === 'contain' ? 'contain' : 'cover'}">` : '<div class="sl-ph" style="color:var(--sl-mut);flex-direction:column;gap:8px;font-size:18px"><i class="ph ph-image" style="font-size:52px"></i>Sube una imagen</div>'}</div>`;
    const txt = `<div style="flex:1;padding:64px 60px;display:flex;flex-direction:column;justify-content:center;min-width:0"><div class="sl-kicker">${e(s.kicker || r.client.name)}</div><div class="sl-h">${e(s.title)}</div><div class="sl-text" style="margin-top:18px;font-size:21px">${para(s.text)}</div>${s.note ? `<div class="sl-note" style="margin-top:22px">${e(s.note)}</div>` : ''}</div>`;
    return `<div class="sl" ${vars(ctx, s, 'padding:0;flex-direction:row')}>${right ? txt + pic : pic + txt}${logos(ctx)}</div>`;
  };
  R.image = (r, s, ctx) => { const img = safeUrl(s.image); return `<div class="sl" ${vars(ctx, s, 'padding:0;background:#000')}>${img ? `<img src="${e(img)}" alt="" style="position:absolute;inset:0;width:100%;height:100%;object-fit:${s.fit === 'contain' ? 'contain' : 'cover'}">` : '<div class="sl-ph" style="font-size:20px;flex-direction:column;gap:10px"><i class="ph ph-image" style="font-size:56px"></i>Sube una imagen</div>'}${s.title && s.showTitle !== false ? `<div style="position:absolute;left:0;right:0;bottom:0;padding:40px 64px 34px;background:linear-gradient(transparent,rgba(0,0,0,.75));color:#fff"><div class="sl-h" style="color:#fff">${e(s.title)}</div>${s.text ? `<div style="font-size:20px;opacity:.9;margin-top:6px">${para(s.text)}</div>` : ''}</div>` : ''}${logos(ctx)}</div>`; };
  R.two_columns = (r, s, ctx) => frame(r, s, ctx, `<div style="display:grid;grid-template-columns:1fr 1fr;gap:36px">${[[s.h1, s.text], [s.h2, s.text2]].map(([h, t]) => `<div class="sl-kpi" style="padding:28px">${h ? `<div style="font-size:24px;font-weight:900;color:var(--sl-acc);margin-bottom:10px">${e(h)}</div>` : ''}<div class="sl-text" style="font-size:19px">${para(t)}</div></div>`).join('')}</div>`);
  R.quote = (r, s, ctx) => `<div class="sl sl-cover" ${vars(ctx, s)}>${logos(ctx)}<div style="font-size:140px;line-height:.6;color:var(--sl-acc);font-family:Georgia,serif">“</div><div style="font-size:40px;font-weight:800;line-height:1.25;max-width:1000px;font-family:var(--sl-hfont,inherit)">${para(s.text || 'Escribe aquí la frase o testimonio.')}</div>${s.author ? `<div class="sl-kicker" style="margin-top:28px">— ${e(s.author)}</div>` : ''}${footer(ctx)}</div>`;
  const fvU = (v, u) => v === null || v === undefined ? '—' : u === 'money' ? money(v) : u === 'pct' ? n(v).toFixed(2) + '%' : u === 'dec' ? n(v).toFixed(2) : u === 'ms' ? (v / 1000 >= 60 ? (v / 60000).toFixed(1) + ' min' : (v / 1000).toFixed(1) + ' s') : f(v);
  /** Valor de una métrica elegida: de la API, calculada o escrita a mano en la slide. */
  function kpiOf(r, s, id) {
    const base = String(id).startsWith('manual.') ? { ...(s.manual?.[id] || { label: 'Dato manual', unit: 'n', value: null }), network: 'manual' } : ((r.custom || r.data?.custom || {})[id] || { label: id, unit: 'n', value: null });
    const num = (v) => (v === '' || v === null || v === undefined ? null : Number(v));
    return { ...base, value: num(base.value), prev: num(base.prev), label: s.labels?.[id] || base.label };
  }
  const NET_ICON = (m, id) => { const k = m.network || id.split('.')[0]; return k === 'calc' ? ['', '#223c36', 'function'] : k === 'manual' ? ['', '#5c6661', 'pencil-simple'] : NET[k]; };
  R.custom_kpis = (r, s, ctx) => {
    const ids = s.metrics || [];
    if (!ids.length) return frame(r, s, ctx, '<div class="sl-empty">Elige las métricas en el panel derecho<br>o desde Reportes → Todas las métricas.</div>');
    const cols = ids.length <= 4 ? ids.length : 3;
    return frame(r, s, ctx, `<div class="sl-grid" style="grid-template-columns:repeat(${Math.max(cols, 1)},1fr)">${ids.map(id => { const m = kpiOf(r, s, id); const net = NET_ICON(m, id); return `<div class="sl-kpi"${ids.length > 6 ? ' style="padding:16px 20px"' : ''}><div class="l" style="display:flex;align-items:center;gap:6px;margin:0 0 6px">${net ? `<i class="ph${net[2] === 'function' || net[2] === 'pencil-simple' ? '' : '-fill'} ph-${net[2]}" style="color:${net[1]}"></i>` : ''}${e(m.label)}</div><div class="v"${ids.length > 6 ? ' style="font-size:32px"' : ''}>${fvU(m.value, m.unit)}</div>${m.value !== null && m.prev !== null && m.prev !== undefined && !s.hideDelta ? delta(n(m.value), n(m.prev), /^cost|cpc|cpm|cpp|cpl/.test(id.split('.').slice(1).join('.'))) : ''}</div>`; }).join('')}</div>`, s.sub || (s.hideDelta ? '' : `Métricas elegidas · vs ${e(ctx.prevLabel)}`));
  };
  R.custom_chart = (r, s, ctx) => {
    const ids = (s.metrics || []).slice(0, 8);
    if (!ids.length) return frame(r, s, ctx, '<div class="sl-empty">Elige las métricas de la gráfica en el panel derecho.</div>');
    const ms = ids.map(id => ({ id, ...kpiOf(r, s, id) }));
    if (s.chartType === 'ranking') {
      const max = Math.max(1, ...ms.map(m => n(m.value)));
      return frame(r, s, ctx, `<div style="display:flex;flex-direction:column;gap:18px">${[...ms].sort((a, b) => n(b.value) - n(a.value)).map(m => `<div style="display:grid;grid-template-columns:300px 1fr 160px;align-items:center;gap:18px"><div style="font-size:18px;font-weight:800">${e(m.label)}</div><div class="sl-bars-track" style="height:28px;border-radius:10px"><div class="sl-bar" style="height:28px;border-radius:10px;width:${(n(m.value) / max) * 100}%"></div></div><div style="font-size:24px;font-weight:900;text-align:right">${fvU(m.value, m.unit)}</div></div>`).join('')}</div>`, s.sub || 'Comparación entre métricas');
    }
    const withPrev = ms.filter(m => m.value !== null && m.prev !== null && m.prev !== undefined && n(m.prev) !== 0);
    const chg = (m) => (n(m.value) - n(m.prev)) / Math.abs(n(m.prev)) * 100;
    const insight = () => {
      if (!withPrev.length || s.hideInsight) return '';
      const best = [...withPrev].sort((a, b) => chg(b) - chg(a))[0]; const worst = [...withPrev].sort((a, b) => chg(a) - chg(b))[0];
      const t = [`<b>${e(best.label)}</b> ${chg(best) >= 0 ? 'creció' : 'bajó'} ${Math.abs(chg(best)).toFixed(0)}% vs ${e(ctx.prevLabel)}`];
      if (worst !== best && chg(worst) < 0) t.push(`<b>${e(worst.label)}</b> bajó ${Math.abs(chg(worst)).toFixed(0)}%`);
      return `<div class="sl-note" style="margin-top:14px;font-size:17px"><i class="ph-fill ph-lightbulb" style="color:var(--sl-acc)"></i> ${t.join(' · ')}.</div>`;
    };
    if (s.chartType === 'donut') {
      const parts = ms.filter(m => n(m.value) > 0); const total = parts.reduce((a, m) => a + n(m.value), 0) || 1;
      const pal = ['var(--sl-acc)', 'var(--sl-acc2)', '#fbb03b', '#3f6a5f', '#8f9b96', '#b9862a', '#5c6661', '#d9d9d2'];
      let a0 = -Math.PI / 2; const R0 = 170, r0 = 105, C = 190;
      const P = (ang, rad) => `${(C + rad * Math.cos(ang)).toFixed(2)},${(C + rad * Math.sin(ang)).toFixed(2)}`;
      const arcs = parts.map((m, k) => { const a1 = a0 + n(m.value) / total * Math.PI * 2 - (parts.length > 1 ? 0.0001 : 0); const big = a1 - a0 > Math.PI ? 1 : 0;
        const d = parts.length === 1 ? `M${C - R0},${C} a${R0},${R0} 0 1,0 ${R0 * 2},0 a${R0},${R0} 0 1,0 -${R0 * 2},0 M${C - r0},${C} a${r0},${r0} 0 1,1 ${r0 * 2},0 a${r0},${r0} 0 1,1 -${r0 * 2},0` : `M${P(a0, R0)} A${R0},${R0} 0 ${big} 1 ${P(a1, R0)} L${P(a1, r0)} A${r0},${r0} 0 ${big} 0 ${P(a0, r0)} Z`;
        a0 = a1; return `<path d="${d}" fill="${pal[k % pal.length]}" fill-rule="evenodd"/>`; }).join('');
      const top = [...parts].sort((a, b) => n(b.value) - n(a.value))[0];
      return frame(r, s, ctx, `<div style="display:flex;gap:56px;align-items:center"><svg viewBox="0 0 380 380" width="380" height="380" role="img" aria-label="Distribución">${arcs}<text x="190" y="186" text-anchor="middle" font-size="40" font-weight="900" fill="var(--sl-ink)">${e(f(total))}</text><text x="190" y="216" text-anchor="middle" font-size="16" font-weight="700" fill="var(--sl-mut)">total</text></svg>
        <div style="flex:1;display:flex;flex-direction:column;gap:14px">${parts.map((m, k) => `<div style="display:flex;align-items:center;gap:14px;font-size:20px"><span style="width:18px;height:18px;border-radius:5px;background:${pal[k % pal.length]}"></span><b style="flex:1">${e(m.label)}</b><span style="font-weight:900">${fvU(m.value, m.unit)}</span><span style="width:70px;text-align:right;color:var(--sl-mut);font-weight:800">${(n(m.value) / total * 100).toFixed(0)}%</span></div>`).join('')}
        ${top && !s.hideInsight ? `<div class="sl-note" style="margin-top:8px;font-size:17px"><i class="ph-fill ph-lightbulb" style="color:var(--sl-acc)"></i> <b>${e(top.label)}</b> representa el ${(n(top.value) / total * 100).toFixed(0)}% del total.</div>` : ''}</div></div>`, s.sub || 'Cómo se reparte el total');
    }
    if (s.chartType === 'change') {
      if (!withPrev.length) return frame(r, s, ctx, '<div class="sl-empty">Estas métricas aún no tienen periodo anterior para comparar.</div>');
      const mx = Math.max(1, ...withPrev.map(m => Math.abs(chg(m))));
      return frame(r, s, ctx, `<div style="display:flex;flex-direction:column;gap:16px">${withPrev.map(m => { const c = chg(m); const w = Math.abs(c) / mx * 48; return `<div style="display:grid;grid-template-columns:280px 1fr 120px;align-items:center;gap:16px"><div style="font-size:18px;font-weight:800">${e(m.label)}</div><div style="position:relative;height:30px;background:var(--sl-soft);border-radius:10px"><div style="position:absolute;left:50%;top:-4px;bottom:-4px;width:2px;background:var(--sl-line)"></div><div style="position:absolute;top:0;height:30px;border-radius:10px;${c >= 0 ? `left:50%;background:#16a34a` : `right:50%;background:#dc2626`};width:${w}%"></div></div><div style="font-size:24px;font-weight:900;text-align:right;color:${c >= 0 ? '#15803d' : '#b91c1c'}">${c >= 0 ? '+' : ''}${c.toFixed(0)}%</div></div>`; }).join('')}</div>${insight()}`, s.sub || `Cambio vs ${e(ctx.prevLabel)}`);
    }
    // Barras: este periodo vs anterior, cada métrica con su propia escala
    const W = 1150, H = withPrev.length && !s.hideInsight ? 340 : 400, gw = W / ms.length;
    const bars = ms.map((m, i) => {
      const mx = Math.max(1e-9, n(m.value), n(m.prev)); const bh = (v) => (n(v) / mx) * (H - 110);
      const x0 = i * gw + gw / 2; const bw = Math.min(70, gw / 3.2);
      return `<g><rect x="${x0 - bw - 4}" y="${H - 60 - bh(m.prev)}" width="${bw}" height="${bh(m.prev)}" rx="8" fill="var(--sl-acc2)" opacity=".55"/><rect x="${x0 + 4}" y="${H - 60 - bh(m.value)}" width="${bw}" height="${bh(m.value)}" rx="8" fill="var(--sl-acc)"/>
        <text x="${x0 + 4 + bw / 2}" y="${H - 68 - bh(m.value)}" text-anchor="middle" font-size="17" font-weight="900" fill="var(--sl-ink)">${e(fvU(m.value, m.unit))}</text>
        <text x="${x0}" y="${H - 32}" text-anchor="middle" font-size="14" font-weight="800" fill="var(--sl-ink)">${e(m.label.length > 26 ? m.label.slice(0, 25) + '…' : m.label)}</text>
        ${m.prev !== null && m.prev !== undefined ? `<text x="${x0}" y="${H - 10}" text-anchor="middle" font-size="12" font-weight="700" fill="var(--sl-mut)">antes ${e(fvU(m.prev, m.unit))}</text>` : ''}</g>`;
    }).join('');
    return frame(r, s, ctx, `<svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}" role="img" aria-label="Gráfica de métricas"><line x1="0" x2="${W}" y1="${H - 60}" y2="${H - 60}" stroke="var(--sl-line)"/>${bars}</svg><div style="display:flex;gap:16px;margin-top:6px"><span class="sl-pill"><span style="width:10px;height:10px;border-radius:3px;background:var(--sl-acc)"></span>${e(ctx.rangeLabel)}</span><span class="sl-pill"><span style="width:10px;height:10px;border-radius:3px;background:var(--sl-acc2);opacity:.55"></span>${e(ctx.prevLabel)}</span></div>${insight()}`, s.sub || 'Este periodo vs el anterior');
  };
  R.post_spotlight = (r, s, ctx) => {
    const p = (r.data?.posts || []).find(x => x.id === s.postId) || [...(r.data?.posts || [])].sort((a, b) => n(b.metrics.eng) - n(a.metrics.eng))[0];
    if (!p) return frame(r, s, ctx, '<div class="sl-empty">No hay publicaciones en el periodo.</div>');
    const L = { reach: 'Alcance', views: 'Visualizaciones', eng: 'Interacciones', engRate: 'Tasa de interacción', likes: 'Me gusta', comments: 'Comentarios', shares: 'Compartidos', saves: 'Guardados', clicks: 'Clics', follows: 'Seguidores ganados', profile_visits: 'Visitas al perfil' };
    const mets = Object.keys(L).filter(k => p.metrics[k] !== undefined).slice(0, 8);
    return `<div class="sl" ${vars(ctx, s, 'padding:0;flex-direction:row')}>
      <div style="width:470px;height:720px;position:relative;background:#0f1115">${thumb(p, NET[p.network]?.[0]).replace('class="sl-thumb"', 'class="sl-thumb" style="aspect-ratio:auto;height:100%"')}</div>
      <div style="flex:1;padding:52px 56px;display:flex;flex-direction:column;min-width:0">${logos(ctx)}
        <div class="sl-kicker">${e(new Date(p.date).toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long' }))}</div>
        <div class="sl-h" style="font-size:38px">${e(s.title)}</div>
        <div style="font-size:16px;line-height:1.5;color:var(--sl-mut);margin:10px 0 22px;max-height:120px;overflow:hidden">${e(p.caption || '')}</div>
        <div class="sl-grid" style="grid-template-columns:repeat(4,1fr);gap:12px">${mets.map(k => `<div class="sl-kpi" style="padding:14px 16px"><div class="v" style="font-size:28px">${k === 'engRate' ? n(p.metrics[k]).toFixed(2) + '%' : f(p.metrics[k])}</div><div class="l" style="font-size:12px">${L[k]}</div></div>`).join('')}</div>
        ${p.permalink ? `<div style="margin-top:auto;font-size:13px;font-weight:800;color:var(--sl-acc)">${ctx.interactive ? `<a href="${e(p.permalink)}" target="_blank" rel="noopener" style="color:inherit">Ver publicación ↗</a>` : e(p.permalink)}</div>` : ''}
        ${s.note ? `<div class="sl-note">${e(s.note)}</div>` : ''}
      </div></div>`;
  };

  function loadFonts(style, doc = document) {
    for (const k of [style?.font, style?.headFont]) {
      if (!GFONT[k] || doc.getElementById('gf-' + k)) continue;
      const l = doc.createElement('link'); l.id = 'gf-' + k; l.rel = 'stylesheet'; l.href = `https://fonts.googleapis.com/css2?family=${GFONT[k]}&display=swap`; doc.head.appendChild(l);
    }
  }
  /** Abre una ventana con todas las slides a tamaño real para guardarlas como PDF. */
  function printDeck(report, slides, ctxOf, win) {
    const w = win || window.open('', '_blank'); if (!w) return false;
    w.document.open();
    const fonts = [report.style?.font, report.style?.headFont].filter(k => GFONT[k]).map(k => `<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=${GFONT[k]}&display=swap">`).join('');
    const base = location.origin;
    w.document.write(`<!doctype html><html lang="es"><head><meta charset="utf-8"><title>${e(report.name)}</title><link rel="stylesheet" href="${base}/assets/slides.css"><link rel="stylesheet" href="${base}/vendor/phosphor/regular/style.css"><link rel="stylesheet" href="${base}/vendor/phosphor/fill/style.css">${fonts}
      <style>@page{size:1280px 720px;margin:0}html,body{margin:0;background:#fff}.pg{position:relative;width:1280px;height:720px;overflow:hidden;break-after:page;page-break-after:always}.pg:last-child{break-after:auto;page-break-after:auto}.pg .sl{transform:none!important}*{-webkit-print-color-adjust:exact;print-color-adjust:exact}${window.Mockup ? window.Mockup.css : ''}.mk-ar{display:none!important}</style></head><body>
      ${slides.map((s, i) => `<div class="pg">${window.SlideKit.render(report, s, ctxOf(i))}</div>`).join('')}
      <script>window.onload=()=>{const imgs=[...document.images].filter(i=>!i.complete).map(i=>new Promise(r=>{i.onload=i.onerror=r}));Promise.race([Promise.all(imgs).then(()=>document.fonts&&document.fonts.ready),new Promise(r=>setTimeout(r,8000))]).then(()=>setTimeout(()=>window.print(),400))}<\/script></body></html>`);
    w.document.close(); return true;
  }

  /** Descarga directa en PDF (a color y con gráficas), sin cuadro de impresión. */
  async function pdfDeck(report, slides, ctxOf) {
    if (!window.PdfExport) { const sc = document.createElement('script'); sc.src = '/js/pdf-export.js'; document.head.appendChild(sc); await new Promise(r => { sc.onload = r; sc.onerror = r; }); }
    loadFonts(report.style);
    const html = slides.map((s, i) => window.SlideKit.render(report, s, ctxOf(i)));
    return window.PdfExport.deck(html, { filename: `${report.name || 'Presentación'}${report.client?.name ? ' - ' + report.client.name : ''}` });
  }

  // Imágenes extra encima de cualquier slide (logos, stickers, fotos de apoyo). Posición y ancho en % de la slide.
  function layersHtml(slide, ctx) {
    return (slide.layers || []).filter(l => safeUrl(l.url)).map((l, k) => `<div class="sl-layer${ctx.editLayers ? ' sl-layer-edit' : ''}" data-layer="${e(l.id)}" style="left:${+l.x || 0}%;top:${+l.y || 0}%;width:${+l.w || 30}%;z-index:${20 + k}${l.radius ? `;border-radius:${+l.radius}px;overflow:hidden` : ''}"><img src="${e(l.url)}" alt="" draggable="false" style="${l.radius ? `border-radius:${+l.radius}px` : ''}">${ctx.editLayers ? '<span class="sl-layer-h" aria-hidden="true"></span>' : ''}</div>`).join('');
  }
  function withLayers(html, slide, ctx) {
    if (!(slide.layers || []).length) return html;
    const k = html.lastIndexOf('</div>'); if (k < 0) return html;
    return html.slice(0, k) + layersHtml(slide, ctx) + html.slice(k);
  }

  window.SlideKit = {
    loadFonts, printDeck, pdfDeck, safeUrl, fonts: { inter: 'Open Sans', poppins: 'Poppins', montserrat: 'Montserrat', dmsans: 'DM Sans', playfair: 'Playfair Display', lora: 'Lora', space: 'Space Grotesk', system: 'Del sistema' },
    render(report, slide, ctx = {}) { const fn = R[slide.kind] || R.blank; let html; try { html = fn(report, slide, ctx); } catch (err) { html = frame(report, slide, ctx, `<div class="sl-empty">No se pudo dibujar esta slide (${e(err.message)}).</div>`); } return withLayers(html, slide, ctx); },
    /** Envuelve la slide en un marco 16:9 que se escala solo. */
    framed(html) { return `<div class="sl-frame">${html}</div>`; },
    fit(root = document) { root.querySelectorAll('.sl-frame').forEach(fr => { const sl = fr.firstElementChild; if (sl) sl.style.transform = `scale(${fr.clientWidth / 1280})`; }); },
    rangeLabel(r) { if (!r || r.type === 'libre' || r.reportType === 'libre' || !r.since) return ''; const o = { day: 'numeric', month: 'short', timeZone: 'UTC' }; const a = new Date(r.since + 'T00:00:00Z'), b = new Date(r.until + 'T00:00:00Z'); return `${a.toLocaleDateString('es-MX', o)} – ${b.toLocaleDateString('es-MX', { ...o, year: 'numeric' })}`; },
    prevLabel(r) { const pr = r.data?.previousRange; return pr ? this.rangeLabel(pr) : 'periodo anterior'; },
    kinds: { cover: 'Portada', kpis: 'Resumen de KPIs', top_posts: 'Mejores publicaciones', evolution: 'Evolución diaria', platforms: 'Comparación por plataforma', content_types: 'Tipo de contenido', best_times: 'Mejores horarios', vs_previous: 'Comparativa vs periodo', insights: 'Insights clave', conclusion: 'Conclusión', blank: 'Slide en blanco', ads_kpis: 'Resumen de pauta', top_ads: 'Top anuncios', funnel: 'Embudo de conversión', spend_trend: 'Tendencia de gasto', campaigns: 'Comparación por campaña', ads_vs_previous: 'Comparativa vs periodo', post: 'Publicación', feed_preview: 'Preview del feed', closing: 'Cierre', section: 'Separador de sección', text_image: 'Texto + imagen', image: 'Imagen completa', two_columns: 'Dos columnas', quote: 'Frase / testimonio', custom_kpis: 'Métricas elegidas', custom_chart: 'Gráfica de métricas', post_spotlight: 'Publicación destacada' },
    resultLabels: RES_LABEL,
  };
})();
