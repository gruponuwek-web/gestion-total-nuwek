/* mockups.js — Vista previa realista de una publicación en Instagram, Facebook, TikTok,
   LinkedIn y X (como se vería en el celular). La usan el link de revisión del cliente,
   las parrillas y el panel. Sin dependencias. */
(function () {
  const e = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const isVid = (a) => /^video\//.test(a?.type || '') || /\.(mp4|mov|webm|m4v)(\?|$)/i.test(a?.url || '');
  const isImg = (a) => /^image\//.test(a?.type || '') || /\.(jpe?g|png|gif|webp|avif)(\?|$)/i.test(a?.url || '');
  const CSS = `
  .mk{width:100%;max-width:360px;margin:0 auto;background:#fff;color:#0f1419;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Open Sans,sans-serif;font-size:14px;line-height:1.35;border:1px solid #e5e7eb;border-radius:18px;overflow:hidden;text-align:left}
  .mk *{box-sizing:border-box}
  .mk-h{display:flex;align-items:center;gap:9px;padding:10px 12px}
  .mk-av{width:32px;height:32px;border-radius:50%;background:linear-gradient(135deg,#3f6a5f,#223c36);color:#fff;font-weight:800;font-size:13px;display:grid;place-items:center;flex-shrink:0;overflow:hidden}
  .mk-av img{width:100%;height:100%;object-fit:cover}
  .mk-ig .mk-av{box-shadow:0 0 0 2px #fff,0 0 0 4px #e1306c}
  .mk-n{font-weight:700;font-size:13.5px}.mk-s{color:#6b7280;font-size:12px}
  .mk-m{position:relative;background:#000;overflow:hidden}
  .mk-m img,.mk-m video{width:100%;height:100%;object-fit:cover;display:block}
  .mk-m .mk-sl{display:none;width:100%;height:100%;position:relative}.mk-m .mk-sl.on{display:block}
  .mk-play{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);width:58px;height:58px;border-radius:50%;border:0;background:rgba(0,0,0,.55);display:grid;place-items:center;cursor:pointer;z-index:4;pointer-events:none;transition:opacity .2s}
  .mk-sl.playing .mk-play{opacity:0}.mk-m video{cursor:pointer}
  .mk-v .mk-empty{background:repeating-linear-gradient(45deg,#1f2937,#1f2937 10px,#111827 10px,#111827 20px);color:#9ca3af}
  .mk-v .mk-top,.mk-v .mk-bot,.mk-v .mk-rail,.mk-v .mk-bar{pointer-events:none}.mk-v .mk-more{pointer-events:auto}
  .mk-m[data-n]{touch-action:pan-y;cursor:grab;user-select:none;-webkit-user-select:none}.mk-m[data-n]:active{cursor:grabbing}.mk-m img{-webkit-user-drag:none;pointer-events:none}
  .mk-hint{position:absolute;bottom:10px;left:50%;transform:translateX(-50%);background:rgba(0,0,0,.6);color:#fff;font-size:11px;font-weight:700;border-radius:12px;padding:3px 10px;z-index:2;pointer-events:none;transition:opacity .4s}
  .mk-ar{position:absolute;top:50%;transform:translateY(-50%);width:28px;height:28px;border-radius:50%;border:0;background:rgba(255,255,255,.88);cursor:pointer;font-weight:900;color:#111;display:grid;place-items:center;z-index:2}
  .mk-ar.l{left:8px}.mk-ar.r{right:8px}
  .mk-cnt{position:absolute;top:10px;right:10px;background:rgba(0,0,0,.65);color:#fff;font-size:11px;font-weight:700;border-radius:12px;padding:2px 8px;z-index:2}
  .mk-dots{display:flex;gap:4px;justify-content:center;padding:6px 0 0}.mk-dots i{width:6px;height:6px;border-radius:50%;background:#d1d5db;display:block}.mk-dots i.on{background:#0095f6}
  .mk-empty{display:grid;place-items:center;height:100%;color:#9ca3af;font-size:13px;text-align:center;padding:20px;background:repeating-linear-gradient(45deg,#f3f4f6,#f3f4f6 10px,#fff 10px,#fff 20px)}
  .mk-act{display:flex;align-items:center;gap:14px;padding:8px 12px 2px;color:#111}.mk-act .sp{margin-left:auto}.mk-act span{display:flex}
  .mk-i{display:block;flex-shrink:0}.mk-xact{justify-content:space-between;color:#536471;padding:10px 0 0}
  .mk-fbb span{display:inline-flex;align-items:center;gap:6px}.mk-s .mk-i{display:inline-block;vertical-align:-1px}
  .mk-disc{width:34px;height:34px;border-radius:50%;background:#222;border:6px solid #444;display:grid!important;place-items:center}
  .mk-cap{padding:4px 12px 12px;font-size:13.5px;white-space:pre-wrap;word-break:break-word}
  .mk-cap .tag,.mk-txt .tag{color:#00376b}.mk-fb .tag,.mk-li .tag{color:#1877f2;font-weight:600}.mk-x .tag{color:#1d9bf0}
  .mk-more{color:#6b7280;cursor:pointer;background:none;border:0;padding:0;font:inherit}
  .mk-txt{padding:0 12px 10px;white-space:pre-wrap;word-break:break-word;font-size:14px}
  .mk-fbb{display:flex;justify-content:space-around;border-top:1px solid #e5e7eb;margin:0 12px;padding:6px 0;color:#65676b;font-weight:600;font-size:13px}
  .mk-react{display:flex;justify-content:space-between;color:#65676b;font-size:12px;padding:8px 12px}
  .mk-v{aspect-ratio:9/16;position:relative;background:#000;color:#fff}
  .mk-v .mk-m{position:absolute;inset:0}
  .mk-v .mk-top{position:absolute;top:0;left:0;right:0;padding:10px 12px;display:flex;align-items:center;gap:8px;background:linear-gradient(rgba(0,0,0,.45),transparent);z-index:3}
  .mk-v .mk-bar{position:absolute;top:6px;left:8px;right:8px;height:2px;background:rgba(255,255,255,.4);border-radius:2px;z-index:3}.mk-v .mk-bar span{display:block;width:35%;height:100%;background:#fff}
  .mk-v .mk-bot{position:absolute;left:0;right:46px;bottom:0;padding:14px 12px;background:linear-gradient(transparent,rgba(0,0,0,.65));z-index:3;font-size:13px;white-space:pre-wrap;max-height:45%;overflow:hidden}
  .mk-v .mk-rail{position:absolute;right:8px;bottom:70px;display:flex;flex-direction:column;gap:16px;align-items:center;z-index:3;color:#fff;filter:drop-shadow(0 1px 2px rgba(0,0,0,.45))}.mk-v .mk-rail>span{display:flex;flex-direction:column;align-items:center}
  .mk-v .mk-rail small{display:block;font-size:10px;text-align:center;font-weight:700}
  .mk-v .mk-n{color:#fff}
  .mk-x .mk-body{display:flex;gap:10px;padding:12px}.mk-x .mk-m{border-radius:14px;margin-top:8px;border:1px solid #e5e7eb}
  .mk-x .mk-act{font-size:16px;color:#536471;justify-content:space-between;padding:8px 0 0}
  .mk-label{font-size:11px;font-weight:800;text-transform:uppercase;letter-spacing:.06em;color:#6b7280;text-align:center;margin:0 0 8px}
  .mk-feed{display:grid;grid-template-columns:repeat(3,1fr);gap:2px;max-width:420px;margin:0 auto;background:#fff}
  .mk-feed a{aspect-ratio:4/5;background:#f3f4f6;position:relative;overflow:hidden;display:block}
  .mk-feed img,.mk-feed video{width:100%;height:100%;object-fit:cover}
  .mk-feed .ic{position:absolute;top:6px;right:6px;color:#fff;font-size:16px;text-shadow:0 1px 3px rgba(0,0,0,.6)}
  .mk-feed .tx{display:grid;place-items:center;height:100%;padding:8px;font-size:11px;color:#6b7280;text-align:center}`;
  function ensureCss() {
    if (document.getElementById('mk-css')) return; const s = document.createElement('style'); s.id = 'mk-css'; s.textContent = CSS; document.head.appendChild(s);
    // Deslizar con el dedo o arrastrando con el mouse para ver las demás imágenes del carrusel
    let start = null;
    document.addEventListener('pointerdown', (ev) => { const m = ev.target.closest?.('.mk-m[data-n]'); if (!m || ev.target.closest('.mk-ar') || ev.target.closest('video')) return; start = { m, x: ev.clientX, y: ev.clientY }; }, true);
    document.addEventListener('pointerup', (ev) => {
      if (!start) return; const { m, x, y } = start; start = null;
      const dx = ev.clientX - x, dy = ev.clientY - y;
      if (Math.abs(dx) > 35 && Math.abs(dx) > Math.abs(dy)) { step(m.querySelector('.mk-ar') || m, dx < 0 ? 1 : -1); m.dataset.swiped = Date.now(); }
    }, true);
    document.addEventListener('click', (ev) => {
      const m = ev.target.closest?.('.mk-m[data-n]'); if (m && Date.now() - Number(m.dataset.swiped || 0) < 400) { ev.stopPropagation(); ev.preventDefault(); return; }
      // Tocar un video lo reproduce o lo pausa (y no cambia de slide ni abre nada)
      const box = ev.target.closest?.('.mk-m'); if (!box || ev.target.closest('.mk-ar')) return;
      const v = box.querySelector('.mk-sl.on video') || (!box.dataset.n && box.querySelector('video')); if (!v) return;
      ev.stopPropagation(); ev.preventDefault();
      if (v.paused) { v.muted = false; v.play().catch(() => { v.muted = true; v.play().catch(() => {}); }); } else v.pause();
    }, true);
    document.addEventListener('play', (ev) => { const sl = ev.target.closest?.('.mk-sl'); if (sl) sl.classList.add('playing'); }, true);
    document.addEventListener('pause', (ev) => { const sl = ev.target.closest?.('.mk-sl'); if (sl) sl.classList.remove('playing'); }, true);
    document.addEventListener('keydown', (ev) => { if (!['ArrowLeft', 'ArrowRight'].includes(ev.key)) return; const m = document.activeElement?.closest?.('.mk-m[data-n]'); if (m) { ev.preventDefault(); step(m.querySelector('.mk-ar'), ev.key === 'ArrowRight' ? 1 : -1); } });
  }

  const caption = (t) => e(t).replace(/(^|\s)([#@][\wáéíóúñü]+)/gi, '$1<span class="tag">$2</span>');
  function clamp(text, n, id) {
    if ([...text].length <= n) return caption(text);
    return `<span data-full="${e(text)}">${caption([...text].slice(0, n).join(''))}… <button type="button" class="mk-more" onclick="var s=this.parentNode; s.innerHTML=window.Mockup._cap(s.dataset.full)">más</button></span>`;
  }
  function media(assets, ratio, opts = {}) {
    const list = (assets || []).filter(a => isImg(a) || isVid(a));
    if (!list.length) return `<div class="mk-m" style="aspect-ratio:${ratio}"><div class="mk-empty">${opts.link ? 'El arte está en un enlace externo' : 'Arte pendiente'}</div></div>`;
    const cov = opts.cover ? (opts.cover.web || opts.cover.url) : '';
    // Imágenes en versión web (ligera) y videos con portada: no se descarga el video hasta darle play
    const slides = list.map((a, i) => { const post = isVid(a) ? (i === 0 && cov) || a.poster || a.thumb || '' : '';
      return `<div class="mk-sl${i ? '' : ' on'}">${isVid(a) ? `<video src="${e(a.url)}${post ? '' : '#t=0.1'}" ${post ? `poster="${e(post)}" preload="none"` : 'preload="metadata"'} ${opts.autoplay ? 'autoplay loop muted' : ''} playsinline loop></video><button type="button" class="mk-play" aria-label="Reproducir video"><svg width="26" height="26" viewBox="0 0 24 24" aria-hidden="true"><path fill="#fff" d="M8 5v14l11-7z"/></svg></button>` : `<img src="${e(a.web || a.url)}" alt="${e(a.name || '')}" ${i ? 'loading="lazy"' : ''} decoding="async">`}</div>`; }).join('');
    const nav = list.length > 1 ? `<button type="button" class="mk-ar l" onclick="Mockup.step(this,-1)" aria-label="Anterior">‹</button><button type="button" class="mk-ar r" onclick="Mockup.step(this,1)" aria-label="Siguiente">›</button><span class="mk-cnt">1/${list.length}</span><span class="mk-hint">Desliza para ver más ⇆</span>` : '';
    return `<div class="mk-m" ${list.length > 1 ? `data-n="${list.length}" data-i="0" tabindex="0" aria-roledescription="carrusel" aria-label="Carrusel de ${list.length} archivos"` : ''} style="${ratio ? `aspect-ratio:${ratio}` : 'height:100%'}">${slides}${nav}</div>${list.length > 1 && opts.dots ? `<div class="mk-dots">${list.map((_, i) => `<i class="${i ? '' : 'on'}"></i>`).join('')}</div>` : ''}`;
  }
  const avatar = (b) => { const ini = e((b.name || '?').replace(/^@/, '').slice(0, 1).toUpperCase()); return `<span class="mk-av">${b.avatar ? `<img src="${e(b.avatar)}" alt="" referrerpolicy="no-referrer" onerror="this.parentNode.textContent='${ini}'">` : ini}</span>`; };
  const vertical = (fmt) => /reel|story|9:16|video/i.test(fmt || '');
  const story = (fmt) => /story/i.test(fmt || '');
  const ratioOf = (fmt) => (/1:1|cuadrad/i.test(fmt || '') ? '1/1' : /16:9|horizontal/i.test(fmt || '') ? '16/9' : '4/5');


  // Íconos de línea como los de las apps (no emojis)
  const P = {
    heart: '<path d="M12 20.5s-7.5-4.6-9.3-9.2C1.4 8 3.4 4.5 7 4.5c2.1 0 3.6 1.2 5 3 1.4-1.8 2.9-3 5-3 3.6 0 5.6 3.5 4.3 6.8-1.8 4.6-9.3 9.2-9.3 9.2z"/>',
    comment: '<path d="M20.7 16.2A9 9 0 1 0 17 19.8L21.5 21z" stroke-linejoin="round"/>',
    send: '<path d="M22 3 9.2 10.2M22 3l-6.8 18-6-10.8L3 7.5z" stroke-linejoin="round"/>',
    bookmark: '<path d="M19 21l-7-6-7 6V3h14z" stroke-linejoin="round"/>',
    more: '<circle cx="5" cy="12" r="1.6" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none"/><circle cx="19" cy="12" r="1.6" fill="currentColor" stroke="none"/>',
    share: '<path d="M14 5l7 7-7 7v-4c-6 0-9 2-11 5 1-6 4-10 11-11z" stroke-linejoin="round"/>',
    repost: '<path d="M4 9V7a2 2 0 0 1 2-2h12l-3-3M20 15v2a2 2 0 0 1-2 2H6l3 3M17 2l3 3-3 3M7 16l-3 3 3 3"/>',
    like: '<path d="M7 11v9H4v-9zM7 11l4-8c1.7 0 2.7 1.3 2.3 3L12.6 9H19a2 2 0 0 1 2 2.3l-1.3 7A2 2 0 0 1 17.7 20H7"/>',
    chart: '<path d="M4 20V10M10 20V4M16 20v-8M22 20H2"/>',
    globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3.5 3 14.5 0 18M12 3c-3 3.5-3 14.5 0 18"/>',
    music: '<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>',
  };
  const ic = (k, size = 24, fill) => `<svg class="mk-i" width="${size}" height="${size}" viewBox="0 0 24 24" fill="${fill || 'none'}" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">${P[k]}</svg>`;
  const tkHeart = '<svg class="mk-i" width="30" height="30" viewBox="0 0 24 24" aria-hidden="true"><path fill="#fff" d="M12 20.5s-7.5-4.6-9.3-9.2C1.4 8 3.4 4.5 7 4.5c2.1 0 3.6 1.2 5 3 1.4-1.8 2.9-3 5-3 3.6 0 5.6 3.5 4.3 6.8-1.8 4.6-9.3 9.2-9.3 9.2z"/></svg>';
  const fbReact = '<span style="display:inline-flex;align-items:center"><svg width="18" height="18" viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="10" fill="#1877f2"/><path fill="#fff" d="M6 9h2v6H6zM8.6 15h4.6c.6 0 1-.4 1.1-.9l.7-3.4c.1-.6-.3-1.2-1-1.2h-2.6l.4-2c.1-.7-.4-1.5-1.2-1.5L8.6 9z"/></svg><svg width="18" height="18" viewBox="0 0 20 20" style="margin-left:-4px" aria-hidden="true"><circle cx="10" cy="10" r="10" fill="#f33e58" stroke="#fff" stroke-width="1.5"/><path fill="#fff" d="M10 14.5s-4-2.4-4.6-4.7C5 8.3 6 7 7.4 7c1 0 1.8.6 2.6 1.5.8-.9 1.6-1.5 2.6-1.5 1.4 0 2.4 1.3 2 2.8-.6 2.3-4.6 4.7-4.6 4.7z"/></svg>&nbsp;0</span>';

  /** Enlace de una historia, como lo ve quien la abre. */
  const linkPill = (u) => { u = String(u || '').trim(); if (!u) return ''; return `<div style="position:absolute;left:0;right:0;bottom:14%;text-align:center;z-index:3"><span style="display:inline-block;max-width:80%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;background:#fff;color:#1877f2;font-weight:800;font-size:13px;border-radius:10px;padding:8px 14px">${e(u.replace(/^https?:\/\/(www\.)?/i, '').split(/[/?#]/)[0].toUpperCase())}</span></div>`; };

  /** post: {assets, copy, hashtags, format, link}; net: 'Instagram'…; brand: {name, handle, avatar} */
  function render(post, net, brand = {}) {
    ensureCss();
    const fmt = post.format || ''; const text = [post.copy, net === 'X' ? '' : post.hashtags].filter(Boolean).join('\n\n');
    const handle = (brand.handle || brand.name || 'tu.marca').replace(/^@/, '').replace(/\s+/g, '').toLowerCase();
    const name = brand.name || handle;
    if (net === 'Instagram' || net === 'Threads') {
      if (vertical(fmt)) {
        const st = story(fmt);
        return `<div class="mk mk-ig mk-v">${media(post.assets, '', { autoplay: false, link: post.link , cover: post.cover })}${st ? '<div class="mk-bar"><span></span></div>' + linkPill(post.storyLink) : ''}
          <div class="mk-top">${avatar(brand)}<span class="mk-n">${e(handle)}</span><span class="mk-s" style="color:#e5e7eb">${st ? '2 h' : 'Reels'}</span></div>
          ${st ? '' : `<div class="mk-rail"><span>${ic('heart', 28)}<small>Me gusta</small></span><span>${ic('comment', 28)}<small>0</small></span><span>${ic('send', 26)}<small>&nbsp;</small></span><span>${ic('more', 24)}</span></div><div class="mk-bot"><b>${e(handle)}</b> · Seguir\n${clamp(text, 90)}</div>`}</div>`;
      }
      return `<div class="mk mk-ig"><div class="mk-h">${avatar(brand)}<div><div class="mk-n">${e(handle)}</div></div><span style="margin-left:auto">${ic('more', 20)}</span></div>
        ${media(post.assets, ratioOf(fmt), { dots: true, link: post.link , cover: post.cover })}
        <div class="mk-act"><span>${ic('heart')}</span><span>${ic('comment')}</span><span>${ic('send')}</span><span class="sp">${ic('bookmark')}</span></div>
        <div class="mk-cap"><b>${e(handle)}</b> ${clamp(text, 125)}</div></div>`;
    }
    if (net === 'TikTok' || net === 'YouTube') {
      return `<div class="mk mk-v" style="background:#000">${media(post.assets, '', { link: post.link , cover: post.cover })}
        <div class="mk-rail">${avatar(brand)}<span>${net === 'TikTok' ? tkHeart : ic('like', 28)}<small>0</small></span><span>${ic('comment', 28)}<small>0</small></span><span>${ic('bookmark', 26)}<small>0</small></span><span>${ic('share', 28)}<small>${net === 'TikTok' ? 'Compartir' : '0'}</small></span>${net === 'TikTok' ? `<span class="mk-disc">${ic('music', 16)}</span>` : ''}</div>
        <div class="mk-bot"><b>@${e(handle)}</b>\n${clamp(text, 100)}</div></div>`;
    }
    if (net === 'X') {
      return `<div class="mk mk-x"><div class="mk-body">${avatar(brand)}<div style="flex:1;min-width:0"><div><span class="mk-n">${e(name)}</span> <span class="mk-s">@${e(handle)} · ahora</span></div>
        <div style="white-space:pre-wrap;word-break:break-word;margin-top:2px">${caption(text)}</div>${(post.assets || []).length ? media(post.assets, '16/9', { cover: post.cover }) : ''}
        <div class="mk-act mk-xact"><span>${ic('comment', 18)}</span><span>${ic('repost', 18)}</span><span>${ic('heart', 18)}</span><span>${ic('chart', 18)}</span><span>${ic('share', 18)}</span></div></div></div></div>`;
    }
    const li = net === 'LinkedIn';
    if (story(fmt)) return `<div class="mk mk-v">${media(post.assets, '', { link: post.link , cover: post.cover })}<div class="mk-bar"><span></span></div>${linkPill(post.storyLink)}<div class="mk-top">${avatar(brand)}<span class="mk-n">${e(name)}</span></div></div>`;
    return `<div class="mk ${li ? 'mk-li' : 'mk-fb'}"><div class="mk-h">${avatar(brand)}<div><div class="mk-n">${e(name)}</div><div class="mk-s">${li ? '1,234 seguidores · ahora · ' : 'Ahora · '}${ic('globe', 11)}</div></div><span style="margin-left:auto;color:#65676b">${ic('more', 20)}</span></div>
      ${text ? `<div class="mk-txt">${clamp(text, li ? 200 : 180)}</div>` : ''}
      ${(post.assets || []).length || fmt !== 'Solo texto' ? media(post.assets, vertical(fmt) ? '4/5' : ratioOf(fmt), { link: post.link , cover: post.cover }) : ''}
      <div class="mk-react">${fbReact}<span>0 comentarios</span></div>
      <div class="mk-fbb">${li ? `<span>${ic('like', 18)} Recomendar</span><span>${ic('comment', 18)} Comentar</span><span>${ic('repost', 18)} Compartir</span><span>${ic('send', 18)} Enviar</span>` : `<span>${ic('like', 18)} Me gusta</span><span>${ic('comment', 18)} Comentar</span><span>${ic('share', 18)} Compartir</span>`}</div></div>`;
  }

  /** Cuadrícula tipo perfil de Instagram con varias publicaciones (la primera arriba a la izquierda). */
  function feed(posts, onClick) {
    ensureCss();
    return `<div class="mk-feed">${posts.map(p => { const a = (p.assets || []).find(x => isImg(x) || isVid(x)); const many = (p.assets || []).length > 1;
      return `<a href="${onClick ? `javascript:${onClick}('${e(p.id)}')` : '#'}" title="${e(p.title || '')}">${a ? (isVid(a) ? ((p.cover || a.poster || a.thumb) ? `<img src="${e(p.cover?.thumb || p.cover?.web || p.cover?.url || a.thumb || a.poster)}" alt="" loading="lazy" decoding="async">` : `<video src="${e(a.url)}#t=0.5" muted preload="metadata"></video>`) : `<img src="${e(a.thumb || a.web || a.url)}" alt="" loading="lazy" decoding="async">`) : `<div class="tx">${e((p.title || 'Sin arte').slice(0, 40))}</div>`}${many ? '<span class="ic">❐</span>' : a && isVid(a) ? '<span class="ic">▶</span>' : ''}</a>`; }).join('')}</div>`;
  }

  function step(btn, d) {
    const m = btn.closest('.mk-m'); const n = Number(m.dataset.n); if (!n) return; let i = (Number(m.dataset.i) + d + n) % n; m.dataset.i = i;
    const h = m.querySelector('.mk-hint'); if (h) h.style.opacity = 0;
    m.querySelectorAll('video').forEach(v => v.pause());
    m.querySelectorAll('.mk-sl').forEach((s, k) => { s.classList.toggle('on', k === i); const v = s.querySelector('video'); if (v && k !== i) v.pause(); });
    const c = m.querySelector('.mk-cnt'); if (c) c.textContent = `${i + 1}/${n}`;
    const dots = m.nextElementSibling; if (dots?.classList.contains('mk-dots')) dots.querySelectorAll('i').forEach((x, k) => x.classList.toggle('on', k === i));
  }

  window.Mockup = { render, feed, step, css: CSS, _cap: caption };
})();
