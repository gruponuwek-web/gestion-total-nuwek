/* review-viewer.js — Visor de revisión tipo Frame.io (cliente y equipo).
   - Comentarios anclados a un punto de la imagen o a un segundo exacto del video
   - Dibujo encima (lápiz, flecha, círculo, rectángulo) con colores
   - Hilos con respuestas, marcar como resuelto, comentarios internos (solo equipo)
   - Línea de tiempo con marcas de comentarios, comparación lado a lado sincronizada
   - Marca de agua y bloqueo de descarga según el link
   Uso: ReviewViewer.open({ title, versions:[{n, assets}], version, cover, comments, mode:'client'|'team',
          name, security, onSend(c) → comments, onResolve(id, bool) → comments, onDecide?(decision, text) }) */
(function () {
  const e = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const isVid = (a) => a && (/^video\//.test(a.type || '') || /\.(mp4|mov|webm|m4v)(\?|$)/i.test(a.url || ''));
  const isImg = (a) => a && (/^image\//.test(a.type || '') || /\.(png|jpe?g|webp|gif|svg)(\?|$)/i.test(a.url || ''));
  const tc = (t) => { t = Math.max(0, t || 0); const m = Math.floor(t / 60); const s = Math.floor(t % 60); return `${m}:${String(s).padStart(2, '0')}`; };
  const COLORS = ['#ef4444', '#facc15', '#22c55e', '#3b82f6', '#ffffff'];
  const EMOJI = ['👍', '❤️', '🔥', '👀', '✅', '❌', '🙌', '😍'];

  const CSS = `
  .rv{position:fixed;inset:0;z-index:400;background:#0a0f0e;color:#e5e7eb;display:flex;font:14px/1.45 Open Sans,system-ui,sans-serif}
  .rv *{box-sizing:border-box}
  .rv button{font:inherit;color:inherit;cursor:pointer}
  .rv-main{flex:1;min-width:0;display:flex;flex-direction:column}
  .rv-top{display:flex;align-items:center;gap:10px;padding:10px 14px;border-bottom:1px solid #22312c}
  .rv-top h2{font-size:15px;font-weight:800;margin:0;flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:#fff}
  .rv-sel{background:#14211d;border:1px solid #31443d;border-radius:10px;padding:6px 10px;color:#fff;font-weight:700}
  .rv-btn{background:#14211d;border:1px solid #31443d;border-radius:10px;padding:7px 11px;font-weight:700;display:inline-flex;gap:6px;align-items:center}
  .rv-btn:hover{background:#203029}.rv-btn.on{background:#f3da5d;border-color:#f3da5d;color:#000}
  .rv-x{background:none;border:0;font-size:22px;padding:4px 8px;color:#9ca3af}.rv-x:hover{color:#fff}
  .rv-stagewrap{flex:1;min-height:0;display:flex;gap:10px;padding:12px}
  .rv-pane{flex:1;min-width:0;display:flex;flex-direction:column;gap:6px}
  .rv-pane-h{font-size:11px;font-weight:800;text-transform:uppercase;letter-spacing:.06em;color:#9ca3af;display:flex;gap:8px;align-items:center}
  .rv-stage{position:relative;flex:1;min-height:0;display:flex;align-items:center;justify-content:center;background:#05060a;border-radius:14px;overflow:hidden;user-select:none}
  .rv-stage img,.rv-stage video{max-width:100%;max-height:100%;display:block;object-fit:contain}
  .rv-ov{position:absolute;touch-action:none}
  .rv-ov svg{position:absolute;inset:0;width:100%;height:100%;overflow:visible}
  .rv-ov.draw{cursor:crosshair}
  .rv-pin{position:absolute;width:26px;height:26px;margin:-13px 0 0 -13px;border-radius:50% 50% 50% 0;transform:rotate(-45deg);background:#f3da5d;border:2px solid #000;box-shadow:0 2px 8px rgba(0,0,0,.5);display:flex;align-items:center;justify-content:center;cursor:pointer}
  .rv-pin span{transform:rotate(45deg);font-size:11px;font-weight:900;color:#000}
  .rv-pin.draft{background:#fbb03b}.rv-pin.res{background:#16a34a}.rv-pin.act{outline:3px solid #facc15}
  .rv-wm{position:absolute;inset:0;pointer-events:none;overflow:hidden;opacity:.18;z-index:5}
  .rv-wm div{position:absolute;inset:-50%;display:flex;flex-wrap:wrap;gap:60px 80px;transform:rotate(-28deg);align-content:center;justify-content:center}
  .rv-wm span{font-weight:900;font-size:18px;color:#fff;white-space:nowrap;text-shadow:0 1px 2px #000}
  .rv-bar{display:flex;align-items:center;gap:10px;padding:2px 2px 0}
  .rv-tl{position:relative;flex:1;height:30px;cursor:pointer}
  .rv-tl .trk{position:absolute;left:0;right:0;top:13px;height:5px;border-radius:9px;background:#31443d}
  .rv-tl .fill{position:absolute;left:0;top:13px;height:5px;border-radius:9px;background:#f3da5d}
  .rv-tl .mk{position:absolute;top:2px;width:12px;height:12px;margin-left:-6px;border-radius:50%;background:#facc15;border:2px solid #0a0f0e}
  .rv-tl .mk.res{background:#16a34a}
  .rv-time{font-variant-numeric:tabular-nums;font-weight:700;font-size:12px;color:#cbd5e1;min-width:86px;text-align:center}
  .rv-thumbs{display:flex;gap:6px;overflow-x:auto;padding-top:4px}
  .rv-thumbs button{width:52px;height:52px;border-radius:10px;overflow:hidden;border:2px solid transparent;padding:0;background:#14211d;flex:none}
  .rv-thumbs button.on{border-color:#f3da5d}.rv-thumbs img{width:100%;height:100%;object-fit:cover}
  .rv-tools{display:flex;flex-wrap:wrap;gap:6px;align-items:center;padding:8px 12px;border-top:1px solid #22312c}
  .rv-tools .sw{width:22px;height:22px;border-radius:50%;border:2px solid #0a0f0e;padding:0}.rv-tools .sw.on{outline:2px solid #fff}
  .rv-tools .hint{font-size:12px;color:#9ca3af;margin-left:auto}
  .rv-side{width:390px;max-width:100%;border-left:1px solid #22312c;display:flex;flex-direction:column;background:#0e1715}
  .rv-tabs{display:flex;gap:4px;padding:10px 12px;border-bottom:1px solid #22312c}
  .rv-tabs button{flex:1;background:none;border:0;padding:7px;border-radius:9px;font-weight:800;font-size:12px;color:#9ca3af}
  .rv-tabs button.on{background:#203029;color:#fff}
  .rv-list{flex:1;overflow-y:auto;padding:10px 12px;display:flex;flex-direction:column;gap:10px}
  .rv-c{background:#14211d;border:1px solid #263832;border-radius:14px;padding:11px 12px;cursor:pointer}
  .rv-c.act{border-color:#f3da5d;box-shadow:0 0 0 1px #f3da5d}
  .rv-c.res{opacity:.65}
  .rv-c.int{border-color:#a16207;background:#1c1708}
  .rv-c h4{margin:0 0 4px;font-size:12px;font-weight:800;display:flex;gap:6px;align-items:center;flex-wrap:wrap;color:#fff}
  .rv-c p{margin:0;white-space:pre-wrap;word-wrap:break-word;color:#d1d5db}
  .rv-chip{display:inline-flex;align-items:center;gap:4px;font-size:11px;font-weight:800;padding:2px 7px;border-radius:999px;background:#2c4a42;color:#f3da5d}
  .rv-chip.t{background:#3b2f0a;color:#fde68a}.rv-chip.g{background:#0f2e1c;color:#86efac}.rv-chip.i{background:#422006;color:#fdba74}.rv-chip.cl{background:#0c2a4a;color:#93c5fd}
  .rv-meta{font-size:11px;color:#6b7280;font-weight:600;margin-left:auto}
  .rv-acts{display:flex;gap:12px;margin-top:8px;font-size:12px;font-weight:800}
  .rv-acts button{background:none;border:0;padding:0;color:#f3da5d}.rv-acts button:hover{color:#fff}
  .rv-rep{margin:8px 0 0 10px;padding-left:10px;border-left:2px solid #31443d;display:flex;flex-direction:column;gap:8px}
  .rv-rep .rv-c{padding:8px 10px;background:#111c19}
  .rv-comp{border-top:1px solid #22312c;padding:10px 12px;display:flex;flex-direction:column;gap:8px}
  .rv-comp textarea{width:100%;resize:none;background:#14211d;border:1px solid #31443d;border-radius:12px;padding:10px;color:#fff;font:inherit;min-height:64px}
  .rv-comp textarea:focus{outline:2px solid #f3da5d;border-color:transparent}
  .rv-emo{display:flex;gap:2px;flex-wrap:wrap}.rv-emo button{background:none;border:0;font-size:17px;padding:2px 4px;border-radius:6px}.rv-emo button:hover{background:#203029}
  .rv-row{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
  .rv-send{background:#f3da5d;border:0;border-radius:11px;padding:9px 14px;font-weight:800;color:#000}
  .rv-ok{background:#16a34a;border:0;border-radius:11px;padding:9px 12px;font-weight:800;color:#fff;flex:1}
  .rv-no{background:#b91c1c;border:0;border-radius:11px;padding:9px 12px;font-weight:800;color:#fff;flex:1}
  .rv-empty{color:#6b7280;text-align:center;padding:30px 10px;font-weight:600}
  .rv-name{width:100%;background:#14211d;border:1px solid #31443d;border-radius:10px;padding:7px 10px;color:#fff;font:inherit}
  @media (max-width:900px){.rv{flex-direction:column;overflow-y:auto}.rv-main{flex:none;height:62vh}.rv-side{width:100%;border-left:0;border-top:1px solid #22312c;flex:none;min-height:60vh}.rv-tools .hint{display:none}}
  `;
  function css() { if (document.getElementById('rv-css')) return; const s = document.createElement('style'); s.id = 'rv-css'; s.textContent = CSS; document.head.appendChild(s); }

  let S = null; // estado del visor abierto

  function open(opts) {
    css(); close(); window.VideoGuard?.pauseAll();
    const versions = (opts.versions || []).filter(v => (v.assets || []).length);
    if (!versions.length) { alert('Esta publicación todavía no tiene arte para revisar.'); return; }
    const cur = versions.find(v => v.n === opts.version) ? opts.version : versions[versions.length - 1].n;
    S = { ...opts, versions, ver: cur, verB: null, asset: 0, tool: null, color: COLORS[0], draft: { pin: null, shapes: [], t: null }, tab: 'open', active: opts.focus || null, replyTo: null, internal: false, comments: opts.comments || [], compare: false };
    const root = document.createElement('div'); root.className = 'rv'; root.id = 'rv-root'; root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'true'); root.setAttribute('aria-label', 'Revisión de ' + (opts.title || 'publicación'));
    document.body.appendChild(root); document.body.style.overflow = 'hidden';
    S.keys = (ev) => {
      if (ev.target.closest && ev.target.closest('textarea,input,select')) return;
      if (ev.key === 'Escape') close();
      const v = vidA(); if (ev.key === ' ' && v) { ev.preventDefault(); v.paused ? playAll() : pauseAll(); }
    };
    document.addEventListener('keydown', S.keys);
    S.onResize = () => layout(); window.addEventListener('resize', S.onResize);
    if (S.active) { const c = S.comments.find(x => x.id === S.active); if (c?.anchor) S.asset = c.anchor.asset || 0; if (c?.version && versions.some(v => v.n === c.version)) S.ver = c.version; }
    render();
  }
  function close() {
    const r = document.getElementById('rv-root'); if (!r) return;
    document.removeEventListener('keydown', S?.keys); window.removeEventListener('resize', S?.onResize);
    r.querySelectorAll('video').forEach(v => { try { v.pause(); } catch {} });
    r.remove(); document.body.style.overflow = ''; const cb = S?.onClose; S = null; cb && cb();
  }
  const verObj = (n) => S.versions.find(v => v.n === n) || S.versions[S.versions.length - 1];
  const assetOf = (n) => { const v = verObj(n); return v.assets[Math.min(S.asset, v.assets.length - 1)]; };
  const vidA = () => document.querySelector('#rv-root .rv-pane[data-side="a"] video');
  const vidB = () => document.querySelector('#rv-root .rv-pane[data-side="b"] video');

  // ---------------------------------------------------------------- render
  function render() {
    const root = document.getElementById('rv-root'); if (!root) return;
    const keepT = vidA()?.currentTime || 0;
    const multi = S.versions.length > 1;
    const verOpts = (sel) => S.versions.map(v => `<option value="${v.n}" ${v.n === sel ? 'selected' : ''}>Versión ${v.n}${v.n === S.versions[S.versions.length - 1].n ? ' (actual)' : ''}</option>`).join('');
    const nAssets = verObj(S.ver).assets.length;
    root.innerHTML = `
      <section class="rv-main">
        <div class="rv-top">
          <h2>${e(S.title || 'Revisión')}</h2>
          ${multi ? `<select class="rv-sel" aria-label="Versión" onchange="ReviewViewer._ver(Number(this.value))">${verOpts(S.ver)}</select>
            <button class="rv-btn ${S.compare ? 'on' : ''}" onclick="ReviewViewer._compare()" title="Ver dos versiones lado a lado"><i class="ph ph-columns"></i> Comparar</button>` : ''}
          <button class="rv-x" onclick="ReviewViewer.close()" aria-label="Cerrar visor">✕</button>
        </div>
        <div class="rv-stagewrap">
          ${pane('a', S.ver)}
          ${S.compare ? pane('b', S.verB) : ''}
        </div>
        ${nAssets > 1 ? `<div class="rv-thumbs" style="padding:0 12px 6px" aria-label="Archivos del carrusel">${verObj(S.ver).assets.map((a, k) => `<button class="${k === S.asset ? 'on' : ''}" onclick="ReviewViewer._asset(${k})" aria-label="Archivo ${k + 1}">${isImg(a) ? `<img src="${e(a.thumb || a.web || a.url)}" alt="">` : `<span style="font-size:11px;font-weight:800">${k + 1}</span>`}</button>`).join('')}</div>` : ''}
        <div class="rv-tools" role="toolbar" aria-label="Herramientas de revisión">${toolsHtml()}</div>
      </section>
      <aside class="rv-side">${side()}</aside>`;
    const v = vidA(); if (v) { v.addEventListener('loadedmetadata', () => { if (keepT) v.currentTime = keepT; layout(); }, { once: true }); }
    root.querySelectorAll('.rv-stage img').forEach(img => img.complete ? null : img.addEventListener('load', layout, { once: true }));
    if (S.security?.noDownload) root.querySelectorAll('.rv-stage').forEach(st => st.addEventListener('contextmenu', ev => ev.preventDefault()));
    wireVideos(); requestAnimationFrame(layout);
    if (S.active) setTimeout(() => focusComment(S.active, false), 30);
  }
  function toolsHtml() {
    return `${toolBtn('pin', 'ph-map-pin', 'Punto')}${toolBtn('pen', 'ph-pencil-simple', 'Lápiz')}${toolBtn('arrow', 'ph-arrow-up-right', 'Flecha')}${toolBtn('circle', 'ph-circle', 'Círculo')}${toolBtn('rect', 'ph-square', 'Cuadro')}
          <span style="width:6px"></span>${COLORS.map(c => `<button class="sw ${S.color === c ? 'on' : ''}" style="background:${c}" onclick="ReviewViewer._color('${c}')" aria-label="Color ${c}"></button>`).join('')}
          <button class="rv-btn" onclick="ReviewViewer._undo()" ${S.draft.shapes.length || S.draft.pin ? '' : 'disabled'} title="Deshacer"><i class="ph ph-arrow-counter-clockwise"></i></button>
          <span class="hint">${S.tool ? (S.tool === 'pin' ? 'Toca el lugar exacto donde va tu comentario' : 'Dibuja encima para señalar el cambio') : 'Elige una herramienta o solo escribe tu comentario →'}</span>`;
  }
  function toolBtn(t, icon, label) { return `<button class="rv-btn ${S.tool === t ? 'on' : ''}" onclick="ReviewViewer._tool('${t}')" aria-pressed="${S.tool === t}"><i class="ph ${icon}"></i> ${label}</button>`; }

  function pane(side, n) {
    const a = assetOf(n); const vid = isVid(a); const nd = S.security?.noDownload;
    const poster = (S.asset === 0 && S.cover && (S.cover.web || S.cover.url)) || a.poster || a.thumb || '';
    const media = vid ? `<video src="${e(a.url)}" playsinline preload="metadata" ${poster ? `poster="${e(poster)}"` : ''} ${nd ? 'controlslist="nodownload" disablepictureinpicture' : ''}></video>`
      : isImg(a) ? `<img src="${e(a.web || a.url)}" alt="Arte versión ${n}" draggable="false">`
      : `<a href="${e(a.url)}" target="_blank" rel="noopener" style="color:#f3da5d;font-weight:800">${e(a.name || 'Abrir archivo')}</a>`;
    const wm = S.security?.watermark ? `<div class="rv-wm"><div>${Array.from({ length: 40 }, () => `<span>${e(S.wmText || S.name || 'Revisión')}</span>`).join('')}</div></div>` : '';
    return `<div class="rv-pane" data-side="${side}">
      ${S.compare ? `<div class="rv-pane-h">${side === 'a' ? `Versión ${n}` : `<select class="rv-sel" onchange="ReviewViewer._verB(Number(this.value))">${S.versions.map(v => `<option value="${v.n}" ${v.n === n ? 'selected' : ''}>Versión ${v.n}</option>`).join('')}</select>`}</div>` : ''}
      <div class="rv-stage">${media}<div class="rv-ov" data-side="${side}"><svg></svg></div>${wm}</div>
      ${vid && side === 'a' ? `<div class="rv-bar"><button class="rv-btn" onclick="ReviewViewer._play()" aria-label="Reproducir o pausar" id="rv-pp"><i class="ph-fill ph-play"></i></button><div class="rv-tl" id="rv-tl" aria-label="Línea de tiempo"><div class="trk"></div><div class="fill" id="rv-fill" style="width:0"></div><div id="rv-mks"></div></div><span class="rv-time" id="rv-time">0:00 / 0:00</span><button class="rv-btn" onclick="ReviewViewer._mute()" aria-label="Sonido" id="rv-mute"><i class="ph ph-speaker-high"></i></button></div>` : ''}
    </div>`;
  }

  // ---------------------------------------------------------------- lista de comentarios
  const topLevel = () => S.comments.filter(c => !c.parentId);
  const repliesOf = (id) => S.comments.filter(c => c.parentId === id);
  function numbered() { // número de cada comentario con punto/tiempo (como Frame.io)
    const m = {}; let k = 0; topLevel().forEach(c => { if (c.anchor || c.drawing) m[c.id] = ++k; }); return m;
  }
  function side() {
    const all = topLevel(); const open = all.filter(c => !c.resolved); const done = all.filter(c => c.resolved);
    const list = S.tab === 'open' ? open : S.tab === 'done' ? done : all;
    const num = numbered(); const team = S.mode === 'team';
    const one = (c, child) => `<div class="rv-c ${S.active === c.id ? 'act' : ''} ${c.resolved ? 'res' : ''} ${c.internal ? 'int' : ''}" onclick="ReviewViewer._focus('${c.id}')" id="rvc-${e(c.id)}">
        <h4>${num[c.id] ? `<span class="rv-chip">#${num[c.id]}</span>` : ''}${e(c.author || 'Equipo')}${c.fromClient || c.from === 'cliente' ? (team ? ' <span class="rv-chip cl">Cliente</span>' : '') : ''}${c.internal ? ' <span class="rv-chip i">Interno</span>' : ''}
          ${c.anchor?.t !== undefined ? `<span class="rv-chip t"><i class="ph ph-clock"></i>${tc(c.anchor.t)}</span>` : ''}${c.anchor?.x !== undefined ? '<span class="rv-chip"><i class="ph ph-map-pin"></i>punto</span>' : ''}${c.drawing ? '<span class="rv-chip"><i class="ph ph-scribble-loop"></i>dibujo</span>' : ''}
          ${S.versions.length > 1 ? `<span class="rv-chip" style="background:#1f2937;color:#9ca3af">V${c.version || 1}</span>` : ''}${c.resolved ? '<span class="rv-chip g"><i class="ph ph-check"></i>Resuelto</span>' : ''}
          <span class="rv-meta">${e(c.time || '')}</span></h4>
        ${c.text ? `<p>${e(c.text)}</p>` : '<p style="color:#9ca3af;font-style:italic">Marcó en la imagen</p>'}
        ${child ? '' : `<div class="rv-acts"><button onclick="event.stopPropagation(); ReviewViewer._reply('${c.id}')"><i class="ph ph-arrow-bend-up-left"></i> Responder</button><button onclick="event.stopPropagation(); ReviewViewer._resolve('${c.id}', ${!c.resolved})">${c.resolved ? '<i class="ph ph-arrow-counter-clockwise"></i> Reabrir' : '<i class="ph ph-check-circle"></i> Marcar resuelto'}</button></div>`}
      </div>`;
    const items = list.map(c => { const reps = repliesOf(c.id); return `<div>${one(c)}${reps.length ? `<div class="rv-rep">${reps.map(r => one(r, true)).join('')}</div>` : ''}</div>`; }).join('');
    const draftBits = [S.draft.pin ? '<span class="rv-chip"><i class="ph ph-map-pin"></i>punto</span>' : '', S.draft.shapes.length ? `<span class="rv-chip"><i class="ph ph-scribble-loop"></i>${S.draft.shapes.length} trazo(s)</span>` : '', S.draft.t !== null ? `<span class="rv-chip t"><i class="ph ph-clock"></i>${tc(S.draft.t)}</span>` : ''].join('');
    const reply = S.replyTo && S.comments.find(c => c.id === S.replyTo);
    return `
      <div class="rv-tabs" role="tablist"><button class="${S.tab === 'open' ? 'on' : ''}" onclick="ReviewViewer._tab('open')">Abiertos (${open.length})</button><button class="${S.tab === 'done' ? 'on' : ''}" onclick="ReviewViewer._tab('done')">Resueltos (${done.length})</button><button class="${S.tab === 'all' ? 'on' : ''}" onclick="ReviewViewer._tab('all')">Todos</button></div>
      <div class="rv-list" id="rv-list">${items || `<div class="rv-empty">${S.tab === 'done' ? 'Nada resuelto todavía.' : 'Sin comentarios. Pausa el video o toca la imagen y deja tu nota en el lugar exacto.'}</div>`}</div>
      <div class="rv-comp">
        ${S.mode !== 'team' && S.askName ? `<input class="rv-name" id="rv-nm" placeholder="Tu nombre" value="${e(S.name || '')}" onchange="ReviewViewer._name(this.value)">` : ''}
        ${reply ? `<div class="rv-row" style="font-size:12px;color:#f3da5d;font-weight:700"><i class="ph ph-arrow-bend-up-left"></i> Respondiendo a ${e(reply.author)} <button class="rv-x" style="font-size:14px" onclick="ReviewViewer._reply(null)" aria-label="Cancelar respuesta">✕</button></div>` : ''}
        ${draftBits ? `<div class="rv-row">${draftBits}<button class="rv-x" style="font-size:13px" onclick="ReviewViewer._clearDraft()" aria-label="Quitar marca">✕ quitar marca</button></div>` : ''}
        <textarea id="rv-txt" placeholder="${vidA() ? 'Pausa en el segundo exacto y escribe tu comentario…' : 'Escribe tu comentario…'}" aria-label="Comentario">${e(S.txt || '')}</textarea>
        <div class="rv-row"><div class="rv-emo">${EMOJI.map(m => `<button onclick="ReviewViewer._emoji('${m}')" aria-label="Agregar ${m}">${m}</button>`).join('')}</div>
          ${S.mode === 'team' ? `<label style="font-size:12px;font-weight:700;display:flex;gap:6px;align-items:center;margin-left:auto"><input type="checkbox" ${S.internal ? 'checked' : ''} onchange="ReviewViewer._internal(this.checked)"> Interno (solo equipo)</label>` : ''}
        </div>
        <div class="rv-row"><button class="rv-send" style="flex:1" onclick="ReviewViewer._send()"><i class="ph ph-paper-plane-right"></i> ${reply ? 'Responder' : 'Comentar'}</button></div>
        ${S.onDecide ? `<div class="rv-row"><button class="rv-ok" onclick="ReviewViewer._decide('aprobado')"><i class="ph ph-check"></i> Aprobar versión ${S.versions[S.versions.length - 1].n}</button><button class="rv-no" onclick="ReviewViewer._decide('ajuste')"><i class="ph ph-pencil-simple"></i> Pedir cambios</button></div>` : ''}
      </div>`;
  }
  function refreshSide() { const a = document.querySelector('#rv-root .rv-side'); if (!a) return; const t = document.getElementById('rv-txt')?.value; if (t !== undefined) S.txt = t; a.innerHTML = side(); }

  // ---------------------------------------------------------------- capa de marcas (pines + dibujos)
  function layout() {
    if (!S) return;
    document.querySelectorAll('#rv-root .rv-pane').forEach(p => {
      const stage = p.querySelector('.rv-stage'); const m = stage.querySelector('img,video'); const ov = stage.querySelector('.rv-ov'); if (!m || !ov) return;
      const sr = stage.getBoundingClientRect(); const mr = m.getBoundingClientRect();
      let w = mr.width, h = mr.height, x = mr.left - sr.left, y = mr.top - sr.top;
      // el video ocupa su caja pero el cuadro real puede tener barras: se ajusta a la imagen visible
      if (m.tagName === 'VIDEO' && m.videoWidth) { const ar = m.videoWidth / m.videoHeight; if (w / h > ar) { const nw = h * ar; x += (w - nw) / 2; w = nw; } else { const nh = w / ar; y += (h - nh) / 2; h = nh; } }
      Object.assign(ov.style, { left: x + 'px', top: y + 'px', width: w + 'px', height: h + 'px' });
      ov.classList.toggle('draw', !!S.tool && p.dataset.side === 'a');
      drawMarks(ov, p.dataset.side);
    });
    wireDraw();
  }
  function shapeSvg(sh, w, h, extra = '') {
    const P = sh.pts.map(([a, b]) => [a * w, b * h]); const c = sh.color; const sw = Math.max(3, Math.round(Math.min(w, h) / 160));
    const st = `stroke="${c}" stroke-width="${sw}" fill="none" stroke-linecap="round" stroke-linejoin="round" ${extra}`;
    if (sh.tool === 'pen') return `<polyline points="${P.map(p => p.join(',')).join(' ')}" ${st}/>`;
    const [a, b] = [P[0], P[P.length - 1]];
    if (sh.tool === 'rect') return `<rect x="${Math.min(a[0], b[0])}" y="${Math.min(a[1], b[1])}" width="${Math.abs(b[0] - a[0])}" height="${Math.abs(b[1] - a[1])}" rx="4" ${st}/>`;
    if (sh.tool === 'circle') return `<ellipse cx="${(a[0] + b[0]) / 2}" cy="${(a[1] + b[1]) / 2}" rx="${Math.abs(b[0] - a[0]) / 2}" ry="${Math.abs(b[1] - a[1]) / 2}" ${st}/>`;
    const ang = Math.atan2(b[1] - a[1], b[0] - a[0]); const L = sw * 5;
    const h1 = [b[0] - L * Math.cos(ang - 0.45), b[1] - L * Math.sin(ang - 0.45)], h2 = [b[0] - L * Math.cos(ang + 0.45), b[1] - L * Math.sin(ang + 0.45)];
    return `<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" ${st}/><polyline points="${h1.join(',')} ${b.join(',')} ${h2.join(',')}" ${st}/>`;
  }
  function visibleOn(c, side) {
    const n = side === 'a' ? S.ver : S.verB; if ((c.version || 1) !== n) return false;
    if ((c.anchor?.asset || 0) !== S.asset) return false;
    const v = side === 'a' ? vidA() : vidB();
    if (v && c.anchor?.t !== undefined) return S.active === c.id || Math.abs(v.currentTime - c.anchor.t) < 0.6;
    return true;
  }
  function drawMarks(ov, side) {
    const w = ov.clientWidth, h = ov.clientHeight; if (!w || !h) return;
    const num = numbered(); let svg = ''; let pins = '';
    for (const c of topLevel()) {
      if (!(c.anchor || c.drawing) || !visibleOn(c, side)) continue;
      if (c.resolved && S.active !== c.id && S.tab !== 'done' && S.tab !== 'all') continue;
      const dim = S.active && S.active !== c.id ? 'opacity="0.35"' : '';
      (c.drawing || []).forEach(sh => { svg += shapeSvg(sh, w, h, dim); });
      if (c.anchor?.x !== undefined) pins += `<div class="rv-pin ${c.resolved ? 'res' : ''} ${S.active === c.id ? 'act' : ''}" style="left:${c.anchor.x * 100}%;top:${c.anchor.y * 100}%" onclick="event.stopPropagation(); ReviewViewer._focus('${c.id}')" title="${e(c.author)}: ${e((c.text || '').slice(0, 60))}"><span>${num[c.id] || ''}</span></div>`;
    }
    if (side === 'a') {
      S.draft.shapes.forEach(sh => { svg += shapeSvg(sh, w, h); });
      if (S.live) svg += shapeSvg(S.live, w, h);
      if (S.draft.pin) pins += `<div class="rv-pin draft" style="left:${S.draft.pin.x * 100}%;top:${S.draft.pin.y * 100}%"><span>+</span></div>`;
    }
    ov.querySelector('svg').innerHTML = svg;
    ov.querySelectorAll('.rv-pin').forEach(x => x.remove());
    ov.insertAdjacentHTML('beforeend', pins);
  }
  function wireDraw() {
    const ov = document.querySelector('#rv-root .rv-ov[data-side="a"]'); if (!ov || ov._wired) return; ov._wired = true;
    const pt = (ev) => { const r = ov.getBoundingClientRect(); return [Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width)), Math.max(0, Math.min(1, (ev.clientY - r.top) / r.height))]; };
    ov.addEventListener('pointerdown', (ev) => {
      if (!S.tool) { const v = vidA(); if (v) { v.paused ? playAll() : pauseAll(); } return; }
      ev.preventDefault(); pauseAll(); stampTime();
      const p0 = pt(ev);
      if (S.tool === 'pin') { S.draft.pin = { x: p0[0], y: p0[1] }; const bar = document.querySelector('#rv-root .rv-tools'); if (bar) bar.innerHTML = toolsHtml(); layout(); refreshSide(); document.getElementById('rv-txt')?.focus(); return; }
      ov.setPointerCapture(ev.pointerId);
      S.live = { tool: S.tool, color: S.color, pts: [p0, p0] };
      const mv = (e2) => { const p = pt(e2); if (S.live.tool === 'pen') S.live.pts.push(p); else S.live.pts[1] = p; drawMarks(ov, 'a'); };
      const up = () => { ov.removeEventListener('pointermove', mv); const sh = S.live; S.live = null; const [a, b] = [sh.pts[0], sh.pts[sh.pts.length - 1]]; if (sh.tool === 'pen' ? sh.pts.length > 2 : Math.hypot(b[0] - a[0], b[1] - a[1]) > 0.01) { if (sh.tool === 'pen') sh.pts = simplify(sh.pts); S.draft.shapes.push(sh); } const bar = document.querySelector('#rv-root .rv-tools'); if (bar) bar.innerHTML = toolsHtml(); layout(); refreshSide(); };
      ov.addEventListener('pointermove', mv); ov.addEventListener('pointerup', up, { once: true }); ov.addEventListener('pointercancel', up, { once: true });
    });
  }
  function simplify(pts) { const out = [pts[0]]; for (const p of pts) { const l = out[out.length - 1]; if (Math.hypot(p[0] - l[0], p[1] - l[1]) > 0.004) out.push(p); } return out.slice(0, 600); }
  function stampTime() { const v = vidA(); if (v) S.draft.t = Math.round(v.currentTime * 100) / 100; }

  // ---------------------------------------------------------------- video
  function playAll() { const a = vidA(), b = vidB(); if (b && a) b.currentTime = a.currentTime; a?.play().catch(() => {}); b?.play().catch(() => {}); }
  function pauseAll() { vidA()?.pause(); vidB()?.pause(); }
  function wireVideos() {
    const v = vidA(); if (!v) return; const b = vidB(); if (b) b.muted = true;
    const tl = document.getElementById('rv-tl'); const fill = document.getElementById('rv-fill'); const time = document.getElementById('rv-time'); const pp = document.getElementById('rv-pp');
    const marks = () => { const d = v.duration || 0; if (!d) return; document.getElementById('rv-mks').innerHTML = topLevel().filter(c => c.anchor?.t !== undefined && (c.version || 1) === S.ver && (c.anchor.asset || 0) === S.asset).map(c => `<div class="mk ${c.resolved ? 'res' : ''}" style="left:${c.anchor.t / d * 100}%" title="${tc(c.anchor.t)} · ${e(c.author)}" onclick="event.stopPropagation(); ReviewViewer._focus('${c.id}')"></div>`).join(''); };
    const tick = () => { const d = v.duration || 0; fill.style.width = d ? (v.currentTime / d * 100) + '%' : 0; time.textContent = `${tc(v.currentTime)} / ${tc(d)}`; const ov = document.querySelector('#rv-root .rv-ov[data-side="a"]'); if (ov) drawMarks(ov, 'a'); const ovb = document.querySelector('#rv-root .rv-ov[data-side="b"]'); if (ovb) drawMarks(ovb, 'b'); };
    v.addEventListener('timeupdate', tick); v.addEventListener('seeked', tick); v.addEventListener('loadedmetadata', () => { marks(); tick(); });
    v.addEventListener('play', () => { pp.innerHTML = '<i class="ph-fill ph-pause"></i>'; if (!S.draft.shapes.length && !S.draft.pin) { S.draft.t = null; } });
    v.addEventListener('pause', () => { pp.innerHTML = '<i class="ph-fill ph-play"></i>'; stampTime(); refreshSide(); });
    if (b) { v.addEventListener('seeked', () => { b.currentTime = v.currentTime; }); v.addEventListener('pause', () => b.pause()); }
    const seek = (ev) => { const r = tl.getBoundingClientRect(); const d = v.duration || 0; if (!d) return; v.currentTime = Math.max(0, Math.min(d, (ev.clientX - r.left) / r.width * d)); };
    tl.addEventListener('pointerdown', (ev) => { if (ev.target.classList.contains('mk')) return; pauseAll(); seek(ev); tl.setPointerCapture(ev.pointerId); const mv = (e2) => seek(e2); tl.addEventListener('pointermove', mv); tl.addEventListener('pointerup', () => { tl.removeEventListener('pointermove', mv); stampTime(); refreshSide(); }, { once: true }); });
    if (v.readyState >= 1) { marks(); tick(); }
  }

  // ---------------------------------------------------------------- acciones
  function focusComment(id, rerender = true) {
    const c = S.comments.find(x => x.id === id); if (!c) return;
    const top = c.parentId ? S.comments.find(x => x.id === c.parentId) || c : c;
    S.active = top.id;
    let need = false;
    if (top.version && top.version !== S.ver && S.versions.some(v => v.n === top.version)) { S.ver = top.version; need = true; }
    if ((top.anchor?.asset || 0) !== S.asset) { S.asset = top.anchor?.asset || 0; need = true; }
    if (need && rerender) return render();
    const v = vidA(); if (v && top.anchor?.t !== undefined) { pauseAll(); const go = () => { v.currentTime = top.anchor.t; }; v.readyState >= 1 ? go() : v.addEventListener('loadedmetadata', go, { once: true }); }
    if (rerender) refreshSide();
    layout();
    document.getElementById('rvc-' + top.id)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }
  async function send() {
    const txt = (document.getElementById('rv-txt')?.value || '').trim();
    const hasMark = S.draft.pin || S.draft.shapes.length;
    if (!txt && !hasMark) { document.getElementById('rv-txt')?.focus(); return toast('Escribe tu comentario o marca algo en la imagen'); }
    if (S.askName && !(S.name || '').trim()) { document.getElementById('rv-nm')?.focus(); return toast('Escribe tu nombre'); }
    const isReply = !!S.replyTo;
    const anchor = isReply ? null : (S.draft.pin || S.draft.t !== null || S.draft.shapes.length ? { asset: S.asset, ...(S.draft.pin || {}), ...(S.draft.t !== null && vidA() ? { t: S.draft.t } : {}) } : null);
    const payload = { text: txt, anchor, drawing: isReply ? null : (S.draft.shapes.length ? S.draft.shapes : null), parentId: S.replyTo || null, version: S.ver, internal: S.mode === 'team' && S.internal };
    const btn = document.querySelector('#rv-root .rv-send'); if (btn) btn.disabled = true;
    try {
      const list = await S.onSend(payload);
      if (list) S.comments = list;
      S.txt = ''; S.draft = { pin: null, shapes: [], t: null }; S.replyTo = null; S.tool = null;
      const last = S.comments[S.comments.length - 1]; S.active = last ? (last.parentId || last.id) : null; if (S.tab === 'done') S.tab = 'open';
      render(); toast(isReply ? 'Respuesta enviada' : 'Comentario enviado', 'ok');
    } catch (err) { toast(err.message || 'No se pudo enviar'); if (btn) btn.disabled = false; }
  }
  async function resolve(id, val) { try { const list = await S.onResolve(id, val); if (list) S.comments = list; refreshSide(); layout(); toast(val ? 'Marcado como resuelto' : 'Comentario reabierto', 'ok'); } catch (err) { toast(err.message); } }
  async function decide(d) {
    const txt = (document.getElementById('rv-txt')?.value || '').trim();
    if (d === 'ajuste' && !txt && !S.comments.some(c => !c.resolved)) { document.getElementById('rv-txt')?.focus(); return toast('Cuéntanos qué cambio necesitas'); }
    try { await S.onDecide(d, txt); S.txt = ''; toast(d === 'aprobado' ? '¡Aprobado! Gracias.' : 'Enviamos tus cambios al equipo.', 'ok'); setTimeout(close, 700); } catch (err) { toast(err.message); }
  }
  function toast(msg, kind) {
    let t = document.getElementById('rv-toast'); if (!t) { t = document.createElement('div'); t.id = 'rv-toast'; t.setAttribute('role', 'status'); t.style.cssText = 'position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:410;padding:10px 16px;border-radius:12px;font:700 13px Open Sans,system-ui;box-shadow:0 8px 30px rgba(0,0,0,.4)'; document.body.appendChild(t); }
    t.style.background = kind === 'ok' ? '#16a34a' : '#111827'; t.style.color = '#fff'; t.textContent = msg; t.style.display = 'block'; clearTimeout(toast.h); toast.h = setTimeout(() => t.style.display = 'none', 2600);
  }

  window.ReviewViewer = {
    open, close, update(comments) { if (!S) return; S.comments = comments; refreshSide(); layout(); }, isOpen: () => !!S,
    _ver(n) { S.ver = n; S.asset = 0; S.draft = { pin: null, shapes: [], t: null }; render(); },
    _verB(n) { S.verB = n; render(); },
    _compare() { S.compare = !S.compare; if (S.compare) { const others = S.versions.filter(v => v.n !== S.ver); S.verB = (others[others.length - 1] || S.versions[0]).n; S.tool = null; } render(); },
    _asset(k) { S.asset = k; S.draft = { pin: null, shapes: [], t: null }; render(); },
    _tool(t) { S.tool = S.tool === t ? null : t; if (S.tool) { pauseAll(); stampTime(); } const bar = document.querySelector('#rv-root .rv-tools'); if (bar) bar.innerHTML = toolsHtml(); layout(); refreshSide(); },
    _color(c) { S.color = c; document.querySelectorAll('#rv-root .rv-tools .sw').forEach(b => b.classList.toggle('on', b.getAttribute('aria-label') === 'Color ' + c)); },
    _undo() { if (S.draft.shapes.length) S.draft.shapes.pop(); else S.draft.pin = null; const bar = document.querySelector('#rv-root .rv-tools'); if (bar) bar.innerHTML = toolsHtml(); layout(); refreshSide(); },
    _clearDraft() { S.draft = { pin: null, shapes: [], t: null }; layout(); refreshSide(); },
    _focus: (id) => focusComment(id),
    _tab(t) { S.tab = t; refreshSide(); layout(); },
    _reply(id) { S.replyTo = id; refreshSide(); document.getElementById('rv-txt')?.focus(); },
    _resolve: resolve, _send: send, _decide: decide,
    _emoji(m) { const t = document.getElementById('rv-txt'); if (!t) return; const p = t.selectionStart ?? t.value.length; t.value = t.value.slice(0, p) + m + t.value.slice(p); t.focus(); S.txt = t.value; },
    _internal(v) { S.internal = v; },
    _name(v) { S.name = v; S.onName && S.onName(v); },
    _play() { const v = vidA(); if (!v) return; v.paused ? playAll() : pauseAll(); },
    _mute() { const v = vidA(); if (!v) return; v.muted = !v.muted; document.getElementById('rv-mute').innerHTML = `<i class="ph ${v.muted ? 'ph-speaker-slash' : 'ph-speaker-high'}"></i>`; },
  };
})();
