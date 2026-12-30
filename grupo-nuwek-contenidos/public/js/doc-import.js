/* doc-import.js — Importa fichas, guiones, copy in y carruseles desde Google Docs (o Word).
   Entradas: lo que copias y pegas desde Google Docs, un archivo .docx, o el link del documento.
   Reconoce las tablas del formato de la agencia:
   · Ficha: Pilar, Título, Tipo (9:16 / 4:5), Etapa del funnel, Copy out, Hashtags, Carpeta, Referencias, Gráfico final
   · Guion: #, Guión, Descripción gráfica, Foleys (+ Duración)
   · Copy in (imagen): Título, Subtítulo, Copy in, Características clave, Oferta o promoción, CTA, Descripción gráfica
   · Carrusel: copy in por slide + descripción gráfica
   Una tabla de ficha nueva empieza un post nuevo; las tablas que siguen se agregan a ese post. */
(function () {
  const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9#: ]+/g, ' ').replace(/\s+/g, ' ').trim();
  const clean = (s) => String(s || '').replace(/ /g, ' ').replace(/[\u200b-\u200d\ufeff]/g, '').replace(/[ \t]+\n/g, '\n').replace(/ {4,}/g, '\n').replace(/\n{3,}/g, '\n\n').trim();

  // etiqueta → campo de la ficha
  const FICHA = [
    [/^pilar/, 'pilar'], [/^(titulo|tema|nombre del post|idea)$/, 'internalTitle'], [/^(tipo|formato|tipo de contenido)/, 'format'],
    [/^(etapa|funnel|embudo)/, 'funnel'], [/^(copy out|copy|caption|texto del post|descripcion del post)$/, 'copyOut'], [/^hashtag/, 'hashtags'],
    [/^carpeta|^recurso/, 'folder'], [/^referencia/, 'references'], [/^(grafico final|arte final|link del arte|grafico)$/, 'finalLink'],
    [/^(fecha|dia|fecha de publicacion)$/, 'date'], [/^(hora)$/, 'time'], [/^(red|redes|plataforma|plataformas)/, 'networks'], [/^(duracion|tiempo$)/, 'duration'],
    [/^(notas?|indicaciones|observaciones)$/, 'notes'],
  ];
  const COPYIN = [
    [/^titulo/, 'img_title'], [/^subtitulo/, 'img_subtitle'], [/^copy in/, 'img_copyin'], [/^caracteristica/, 'img_features'],
    [/^(oferta|promocion)/, 'img_promo'], [/^cta|llamad/, 'img_cta'], [/^descripcion grafica|^indicaciones de diseno|^diseno/, 'img_details'],
  ];
  const match = (label, map) => { const l = norm(label).replace(/:$/, ''); for (const [re, k] of map) if (re.test(l)) return k; return null; };

  function tablesOf(root) {
    return [...root.querySelectorAll('table')].filter(t => !t.parentElement.closest('table')).map(t => ({
      el: t,
      rows: [...t.rows].map(r => [...r.cells].map(c => cellText(c))).filter(r => r.some(x => x.trim())),
    }));
  }
  function cellText(c) {
    const parts = [];
    const walk = (n) => {
      if (n.nodeType === 3) { parts.push(n.textContent); return; }
      if (!(n instanceof Element)) return;
      if (n.tagName === 'BR') { parts.push('\n'); return; }
      const block = /^(P|DIV|LI|H[1-6])$/.test(n.tagName);
      if (n.tagName === 'A' && n.getAttribute('href') && !/^#/.test(n.getAttribute('href'))) {
        const href = n.getAttribute('href').replace(/^https:\/\/www\.google\.com\/url\?q=([^&]+).*/, (_, u) => decodeURIComponent(u));
        const txt = n.textContent.trim(); parts.push(txt && txt !== href && !/^https?:/.test(txt) ? `${txt} (${href})` : href); return;
      }
      if (block && parts.length && !/\n$/.test(parts[parts.length - 1])) parts.push('\n');
      if (n.tagName === 'LI') parts.push('• ');
      n.childNodes.forEach(walk);
      if (block) parts.push('\n');
    };
    walk(c);
    return clean(parts.join(''));
  }

  function formatOf(v) {
    const t = norm(v);
    if (/carrusel|carousel|slides?/.test(t)) return 'Carrusel 4:5';
    if (/story|historia/.test(t)) return 'Story 9:16';
    if (/9 ?16|reel|snack|video|tiktok|short/.test(t)) return 'Reel / Snack 9:16';
    if (/solo texto/.test(t)) return 'Solo texto';
    if (/4 ?5|imagen|img|post unico|foto|estatic|thumbnail|miniatura|flyer|banner/.test(t)) return 'Post único / Imagen 4:5';
    return '';
  }
  function funnelOf(v) { const t = norm(v); if (/tofu|descubr|alcance|awareness|atraccion|reconocim/.test(t)) return 'TOFU'; if (/mofu|consider|interes|interaccion|engage/.test(t)) return 'MOFU'; if (/bofu|conver|venta|decision|cierre|fideliz|retencion/.test(t)) return 'BOFU'; return v.trim().slice(0, 20); }
  const NETS = [['instagram', 'Instagram'], ['facebook', 'Facebook'], ['tiktok', 'TikTok'], ['linkedin', 'LinkedIn'], ['youtube', 'YouTube'], ['twitter', 'X'], [' x ', 'X'], ['threads', 'Threads']];
  function netsOf(v) { const t = ' ' + norm(v).replace(/[^a-z]+/g, ' ') + ' '; return NETS.filter(([k]) => t.includes(k.trim() === 'x' ? ' x ' : k)).map(x => x[1]).filter((x, i, a) => a.indexOf(x) === i); }
  const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  // Fecha sin año: se toma el año más cercano a la referencia, mirando hacia adelante (en diciembre, "15 de enero" es del año siguiente)
  let REF = null;
  function dateOf(v, year) {
    const d = dateIn(v, year); if (!d || /\d{4}/.test(v) || /\d{1,2}[/.-]\d{1,2}[/.-]\d{2}/.test(v)) return d;
    const ref = REF || Date.now(); const y = new Date(ref).getFullYear(); const at = (n) => new Date(`${n}${d.slice(4)}T12:00`).getTime();
    return `${at(y) < ref - 90 * 864e5 ? y + 1 : y}${d.slice(4)}`;
  }
  function dateIn(v, year) {
    const t = norm(v); let m;
    if ((m = t.match(/(\d{4})-(\d{1,2})-(\d{1,2})/))) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
    if ((m = t.match(/(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2,4}))?/))) { const y = m[3] ? (m[3].length === 2 ? '20' + m[3] : m[3]) : year; return `${y}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`; }
    if ((m = t.match(/(\d{1,2}) (?:de )?([a-z]+)(?: (?:de )?(\d{4}))?/))) { const mi = MESES.findIndex(x => m[2].startsWith(x.slice(0, 3))); if (mi > -1) return `${m[3] || year}-${String(mi + 1).padStart(2, '0')}-${m[1].padStart(2, '0')}`; }
    return '';
  }
  const urlIn = (v) => (String(v).match(/https?:\/\/[^\s)]+/) || [])[0] || '';

  // Textos de la plantilla que nadie llenó: no cuentan como contenido
  const PLANTILLA = /^(copia y pega el link de la referencia.*|colocar (enlace|link).*|no aplica|n ?\/? ?a|[-–—.]+)$/i;
  const FIJOS = new Set(['alto ancho colores talla capacidad etc', 'precio vigencia']);
  function real(v) { v = clean(v); if (FIJOS.has(norm(v))) return ''; v = clean(v.split('\n').filter(l => { const t = l.replace(/^\s*•\s*/, '').trim(); return t ? !PLANTILLA.test(t) : !/•/.test(l); }).join('\n')); return /\n/.test(v) ? v : v.replace(/^•\s*/, ''); }
  function setField(post, k, v, year) {
    v = real(v); if (!v) return;
    if (k === 'format') { const f = formatOf(v); if (f) post.format = f; return; }
    if (k === 'funnel') { post.funnel = funnelOf(v); return; }
    if (k === 'networks') { const n = netsOf(v); if (n.length) post.networks = n; return; }
    if (k === 'date') { const d = dateOf(v, year); if (d) { post.date = d; post.dateTentative = true; } return; }
    if (k === 'time') { const m = v.match(/(\d{1,2}):(\d{2})/); if (m) post.time = `${m[1].padStart(2, '0')}:${m[2]}`; return; }
    if (k === 'finalLink') { post.finalLink = urlIn(v) || v; return; }
    if (k === 'folder') { post.folder = urlIn(v) || v; return; }
    if (k === 'duration') { post.duration = v.slice(0, 40); return; }
    post[k] = post[k] ? post[k] + '\n' + v : v;
  }

  const GUION = /^guion|^dialogo|^texto|^voz|^pitch|^locucion/;
  /** Clasifica una tabla y la convierte en datos. */
  function readTable(rows) {
    if (!rows.length) return null;
    const head = rows[0].map(norm);
    const has = (re) => head.some(h => re.test(h));
    // Calendario del mes: "Marzo 2026" y los días con "POST 1 | …"
    const mon = norm(rows[0].join(' ')).match(/(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre) (\d{4})/);
    if (mon && rows[1] && rows[1].filter(x => /^(do|lu|ma|mi|ju|vi|sa)/.test(norm(x))).length >= 5) {
      const days = {}; const mm = String(MESES.indexOf(mon[1]) + 1).padStart(2, '0');
      for (const cell of rows.slice(2).flat()) { const d = cell.match(/^\s*(\d{1,2})\s*\n([\s\S]+)/); if (d) for (const n of d[2].matchAll(/\bpost\s*(\d+)/gi)) days[+n[1]] ||= `${mon[2]}-${mm}-${d[1].padStart(2, '0')}`; }
      return { kind: 'calendario', month: `${mon[1][0].toUpperCase()}${mon[1].slice(1)} ${mon[2]}`, ym: `${mon[2]}-${mm}`, days };
    }
    // Copy in numerado: # | Elemento | Contenido | Descripción gráfica
    const num = rows.filter(r => r.length >= 3 && /^\d*$/.test(norm(r[0])) && match(r[1], COPYIN));
    if (num.length >= 3) {
      const fields = {}; for (const r of num) { const v = real(r[2]); if (v) fields[match(r[1], COPYIN)] = v; }
      const vis = num.map(r => real(r[3] || '')).filter(Boolean).join('\n'); if (vis) fields.img_details = vis;
      return { kind: 'copyin', fields };
    }
    // Guion: encabezado con guion / descripcion grafica / foley
    if (has(GUION) && (has(/descripcion|visual|grafic|toma|accion/) || has(/foley|audio|sonido|musica/))) {
      const ix = (re) => head.findIndex(h => re.test(h));
      const it = ix(GUION), iv = ix(/descripcion|visual|grafic|toma|accion/), ia = head.findIndex((h, i) => i !== it && i !== iv && /foley|audio|sonido|musica/.test(h));
      const scenes = rows.slice(1).map(r => ({ txt: clean(r[it] || ''), vis: iv > -1 ? clean(r[iv] || '') : '', fol: ia > -1 ? clean(r[ia] || '') : '' })).filter(s => s.txt || s.vis || s.fol);
      return { kind: 'guion', scenes };
    }
    // Carrusel en columnas: Slide | Copy in | Descripción gráfica
    if (has(/^(slide|lamina|diapositiva|#)/) && has(/copy|texto/) && !has(/^guion/)) {
      const ix = (re) => head.findIndex(h => re.test(h));
      const ic = ix(/copy|texto/), iv = ix(/descripcion|grafic|visual|diseno/);
      return { kind: 'carrusel', slides: rows.slice(1).map(r => ({ copy: clean(r[ic] || ''), vis: iv > -1 ? clean(r[iv] || '') : '' })).filter(s => s.copy || s.vis) };
    }
    // Tabla horizontal de fichas: encabezado con varias etiquetas de ficha y una fila por post
    const fichaCols = head.map(h => match(h, FICHA));
    if (fichaCols.filter(Boolean).length >= 3 && rows.length >= 2) {
      return { kind: 'fichas', posts: rows.slice(1).map(r => Object.fromEntries(fichaCols.map((k, i) => [k, r[i] || '']).filter(([k, v]) => k && v))) };
    }
    // Tabla etiqueta | valor (vertical)
    const pairs = rows.filter(r => r.length >= 2).map(r => [r[0], r.slice(1).filter(Boolean).join('\n')]);
    const fCount = pairs.filter(([l]) => match(l, FICHA)).length;
    const cCount = pairs.filter(([l]) => match(l, COPYIN)).length;
    const slideRows = pairs.filter(([l]) => /^(slide|lamina|diapositiva) ?\d/.test(norm(l)));
    if (slideRows.length >= 2) {
      return { kind: 'carrusel', slides: slideRows.map(([, v]) => { const [copy, ...vis] = v.split(/\n(?=descripcion grafica|diseno|visual)/i); return { copy: clean(copy), vis: clean(vis.join('\n').replace(/^(descripcion grafica|diseno|visual)\s*:?/i, '')) }; }) };
    }
    const isCopyIn = cCount >= 2 && pairs.some(([l]) => /copy in|subtitulo|caracteristica|oferta|^cta/.test(norm(l))) && !pairs.some(([l]) => /copy out|pilar|funnel|hashtag/.test(norm(l)));
    if (isCopyIn) return { kind: 'copyin', fields: Object.fromEntries(pairs.map(([l, v]) => [match(l, COPYIN), v]).filter(([k, v]) => k && v)) };
    if (fCount >= 2) {
      // una ficha puede traer también el bloque de copy in y descripción gráfica
      const f = {}; const ci = {}; const extra = [];
      for (const r of rows.filter(x => x.length >= 2)) {
        const l = r[0]; let v = r.slice(1).filter(Boolean).join('\n'); const kk = match(l, FICHA);
        if (kk === 'format' || kk === 'funnel') { // en la misma fila suelen ir la duración y avisos como "NO SE PUBLICA"
          const cells = r.slice(1).map(real).filter(Boolean); v = cells[0] || '';
          for (const x of cells.slice(1)) { if (/^duracion$/.test(norm(x).replace(/:$/, ''))) continue; if (/\d/.test(x) && /min|seg|\bs\b|:/i.test(x)) f.duration ||= x; else extra.push(x); }
        } const k = match(l, FICHA); if (k && !f[k]) { f[k] = v; continue; } const k2 = match(l, COPYIN); if (k2) ci[k2] = v; }
      if (extra.length) f.notes = [f.notes, ...extra].filter(Boolean).join('\n');
      return { kind: 'ficha', fields: f, copyin: ci };
    }
    // Tabla de 1 columna: Duración: …, etc.
    return null;
  }

  const SECC = /^(estructura|apoyo de|descripcion general para|descripcion de animacion|observaciones para|hitos de marketing)/;
  const LONG = new Set(['copyOut', 'hashtags', 'references', 'notes', 'img_copyin', 'img_features', 'img_details']);
  const START = new Set(['pilar', 'internalTitle', 'date', 'format']);

  /** html → [{ ...campos del post }]
      Lee el documento de arriba a abajo. Un post puede venir como tabla de ficha o como texto con etiquetas
      ("Título: …"), y debajo traer su guion, su copy in, su carrusel y las indicaciones para edición. */
  function parseHtml(html, opts = {}) {
    REF = opts.ref || null; const year = opts.year || new Date().getFullYear();
    const doc = new DOMParser().parseFromString(String(html || ''), 'text/html');
    // Los comentarios de Google Docs ([a], [b]…) no son parte del contenido
    doc.querySelectorAll('a[href^="#cmnt_ref"], a[id^="cmnt"]').forEach(a => { const f = a.getAttribute('href') || ''; if (f.startsWith('#cmnt_ref')) (a.closest('div') || a.parentElement).remove(); });
    doc.querySelectorAll('a[href^="#cmnt"]').forEach(a => (a.closest('sup') || a).remove());
    const posts = [];
    let cur = null, last = null, sect = null, closed = false, head = null, title = '', prev = '', section = '', days = {}, afterCal = false, prevTable = '';
    const open = () => { cur = { internalTitle: '', scriptData: [], carouselData: [], _parts: [], _has: new Set(), _sec: section }; posts.push(cur); last = null; sect = null; closed = false; if (title) cur._title = title; if (head) { cur._title = head.title || cur._title; cur._fmt = head.format; if (days[head.n]) cur._date = days[head.n]; } title = ''; head = null; return cur; };
    const put = (k, v) => { cur._has.add(k); if (START.has(k) && k !== 'format' && k !== 'date' && real(v)) cur[k] = ''; setField(cur, k, v, year); };
    const part = (n) => { if (!cur._parts.includes(n)) cur._parts.push(n); };
    const note = (t) => { cur.notes = cur.notes ? cur.notes + '\n' + t : t; };
    const line = (t, isHead) => {
      const n = norm(t).replace(/:$/, '');
      const ph = t.match(/^(post|publicaci[oó]n|contenido|pieza)\s*(\d+)\s*[|:.\-–—]?\s*(.*)$/i);
      if (ph) { const seg = ph[3].split('|').map(x => x.trim()).filter(Boolean); head = { n: +ph[2], title: (seg[0] || '').slice(0, 120), format: seg.length > 1 ? formatOf(seg[seg.length - 1]) : '' }; closed = true; last = null; sect = null; return; }
      if (/^(guion|guion tecnico)$/.test(n)) { if (cur) { sect = 'guion'; last = null; } return; }
      if (isHead && /^copy in$/.test(n)) { last = null; sect = null; return; }
      if (cur && SECC.test(n)) { sect = 'notes'; last = null; note((cur.notes ? '\n' : '') + t); return; }
      const m = t.match(/^[•\-*\s]*([^:\n]{2,40}):\s*(.*)$/);
      const lab = (x) => match(x, FICHA) || (sect ? null : match(x, COPYIN));
      let k = m && !/https?$/i.test(m[1]) ? lab(m[1]) : null; let v = m ? m[2] : '';
      if (!k && !sect && t.split(' ').length <= 3 && lab(t)) { k = lab(t); v = ''; } // la etiqueta va sola y el contenido abajo
      if (k) {
        if (!cur || (START.has(k) && (closed || sect || cur._has.has(k)))) { if (!cur && !START.has(k) && k !== 'copyOut') return; open(); }
        else if (closed) return; // renglón suelto después de un título ajeno al post
        cur._text = true; sect = null; last = k;
        if (k === 'folder' && cur.folder) { cur._has.add(k); if (urlIn(v)) setField(cur, 'references', v, year); return; }
        put(k, v); return;
      }
      if (sect === 'notes' && !isHead) return note(t);
      if (sect === 'guion' && !isHead) {
        if (/^\d{1,2}[.)]?$/.test(t)) { cur.scriptData.push({ txt: '', vis: '', fol: '' }); part('guion'); return; }
        const sc = cur.scriptData[cur.scriptData.length - 1]; if (sc) sc.txt = clean(sc.txt + '\n' + t); return;
      }
      if (isHead) { title = t.slice(0, 120); closed = true; last = null; sect = null; return; }
      if (cur && last && !closed) {
        if (LONG.has(last) || !cur[last]) setField(cur, last, t, year);
        else if (last === 'folder' && urlIn(t)) setField(cur, 'references', t, year);
      }
    };
    const table = (el) => {
      const tb = readTable(tablesOf({ querySelectorAll: () => [el] })[0].rows); const before = prevTable; prevTable = tb?.kind || 'otra';
      if (!tb) { // tabla de apoyo dentro de las indicaciones (por ejemplo, cifras)
        if (sect === 'notes' && cur) { const rs = tablesOf({ querySelectorAll: () => [el] })[0].rows; if (rs.length <= 12) note(rs.map(x => x.map(real).filter(Boolean).join(': ')).filter(Boolean).join('\n')); }
        return;
      }
      if (tb.kind === 'calendario') { days = afterCal ? { ...days, ...tb.days } : tb.days; section = tb.month; afterCal = true; closed = true; sect = null; last = null; return 'cal'; }
      if (tb.kind === 'fichas') { for (const f of tb.posts) { open(); for (const [k, v] of Object.entries(f)) put(k, v); part('ficha'); } return; }
      if (tb.kind === 'ficha') {
        // El renglón de arriba de la ficha suele ser su título, no una nota del post anterior
        const words = new Set(norm(tb.fields.internalTitle).split(' ').filter(w => w.length > 3));
        const mine = prev && prev.length < 140 && (norm(prev).split(' ').filter(w => words.has(w)).length >= Math.max(1, Math.min(2, words.size)) || !real(tb.fields.internalTitle));
        if (mine && cur?.notes?.endsWith(prev)) cur.notes = clean(cur.notes.slice(0, -prev.length));
        if (cur && !cur._has.size && !cur._parts.includes('ficha') && !closed) { cur._sec = section; } else open();
        for (const [k, v] of Object.entries(tb.fields)) put(k, v);
        for (const [k, v] of Object.entries(tb.copyin || {})) put(k, v);
        if (mine && !cur.internalTitle && !cur._title && (cur.copyOut || cur.pilar)) cur._title = prev;
        part('ficha'); return;
      }
      last = null;
      const name = { guion: 'guion', carrusel: 'carrusel', copyin: 'copy in' }[tb.kind];
      if (tb.kind === 'copyin' && cur?._parts.includes(name) && !head) { // segunda propuesta de copy in del mismo post
        note(`${cur.notes ? '\n' : ''}${title || 'Otra propuesta de copy in'}:\n` + Object.values(tb.fields).join('\n')); title = ''; closed = false; return;
      }
      if (!cur || head || (cur._parts.includes(name) && before !== tb.kind) || (closed && title) || (tb.kind === 'guion' && /Imagen|Carrusel/.test(cur.format || ''))) { open(); cur._loose = true; }
      sect = null;
      if (tb.kind === 'guion') { cur.scriptData.push(...tb.scenes); cur._fmt ||= 'Reel / Snack 9:16'; }
      if (tb.kind === 'carrusel') { cur.carouselData.push(...tb.slides); cur._fmt ||= 'Carrusel 4:5'; }
      if (tb.kind === 'copyin') { for (const [k, v] of Object.entries(tb.fields)) put(k, v); cur._fmt ||= 'Post único / Imagen 4:5'; }
      part(name);
    };
    for (const el of doc.body.querySelectorAll('table, p, li, h1, h2, h3, h4')) {
      if (el.tagName !== 'TABLE' && el.closest('table') || el.tagName === 'TABLE' && el.parentElement.closest('table')) continue;
      if (el.tagName === 'TABLE') { const r = table(el); if (r !== 'cal') afterCal = false; prev = ''; continue; }
      if (el.tagName === 'LI' && el.querySelector('p')) continue;
      for (const t of cellText(el).split('\n').map(clean)) { if (!t) continue; afterCal = false; prevTable = ''; const d = !cur && t.match(/^duraci[oó]n\s*:?\s*(.+)$/i); if (d) { open(); cur.duration = d[1].slice(0, 40); prev = t; continue; } line(t, /^H/.test(el.tagName)); prev = t; }
    }
    // Lo escrito como texto cuenta como ficha si trae al menos dos datos
    for (const p of posts) if (p._text && !p._parts.includes('ficha') && p._has.size >= 2 && (p.copyOut || p.internalTitle)) p._parts.unshift('ficha');
    const full = (p) => p.internalTitle || p.copyOut || p.scriptData.length || p.carouselData.length || Object.keys(p).some(k => k.startsWith('img_') && p[k]);
    let out = posts.filter(p => p._parts.length && full(p)); // las fichas de plantilla vacías no cuentan
    // En una parrilla con fichas, un guion suelto sin título ni ficha no es una publicación
    const loose = out.some(p => p._parts.includes('ficha')) ? out.filter(p => !p._parts.includes('ficha')) : [];
    out = out.filter(p => !loose.includes(p)).map(p => {
      if (!p.format && p._fmt) p.format = p._fmt;
      if (!p.date && p._date) { p.date = p._date; p.dateTentative = true; }
      p.internalTitle = clean(p.internalTitle || p._title || (p.img_title || p.copyOut || 'Post importado').split('\n')[0].slice(0, 80)).replace(/\n+/g, ' ');
      if (p.hashtags) p.hashtags = p.hashtags.replace(/\n+/g, ' ').trim();
      if (p.notes) p.notes = clean(p.notes);
      for (const k of ['_has', '_text', '_fmt', '_date', '_title', '_loose']) delete p[k];
      return p;
    });
    out.loose = loose.length;
    return out;
  }

  /** .docx (Word / Google Docs → Descargar → .docx) → html con tablas */
  async function docxToHtml(buf) {
    if (!window.JSZip) await new Promise((ok, bad) => { const s = document.createElement('script'); s.src = '/vendor/jszip.min.js'; s.onload = ok; s.onerror = () => bad(new Error('No se pudo cargar el lector de .docx')); document.head.appendChild(s); });
    const zip = await window.JSZip.loadAsync(buf);
    const xml = await zip.file('word/document.xml')?.async('string');
    if (!xml) throw new Error('El archivo no parece un .docx válido');
    const rels = await zip.file('word/_rels/document.xml.rels')?.async('string') || '';
    const relMap = Object.fromEntries([...rels.matchAll(/Id="([^"]+)"[^>]*Target="([^"]+)"/g)].map(m => [m[1], m[2]]));
    const d = new DOMParser().parseFromString(xml, 'application/xml');
    const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
    const esc = (s) => s.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
    const para = (p) => {
      let out = '';
      for (const n of p.childNodes) {
        if (n.localName === 'r') out += [...n.childNodes].map(x => x.localName === 't' ? esc(x.textContent) : x.localName === 'br' || x.localName === 'cr' ? '<br>' : x.localName === 'tab' ? ' ' : '').join('');
        if (n.localName === 'hyperlink') { const id = n.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id'); const txt = [...n.getElementsByTagNameNS(W, 't')].map(t => esc(t.textContent)).join(''); out += id && relMap[id] ? `<a href="${esc(relMap[id])}">${txt}</a>` : txt; }
      }
      const style = p.getElementsByTagNameNS(W, 'pStyle')[0]?.getAttributeNS(W, 'val') || '';
      const tag = /heading1|titulo1|ttulo1|title/i.test(style) ? 'h1' : /heading2|ttulo2|titulo2/i.test(style) ? 'h2' : /heading3|ttulo3|titulo3/i.test(style) ? 'h3' : 'p';
      return `<${tag}>${out}</${tag}>`;
    };
    const block = (el) => {
      if (el.localName === 'p') return para(el);
      if (el.localName === 'tbl') return '<table>' + [...el.childNodes].filter(r => r.localName === 'tr').map(r => '<tr>' + [...r.childNodes].filter(c => c.localName === 'tc').map(c => '<td>' + [...c.childNodes].map(block).join('') + '</td>').join('') + '</tr>').join('') + '</table>';
      if (el.localName === 'sdt') return [...(el.getElementsByTagNameNS(W, 'sdtContent')[0]?.childNodes || [])].map(block).join('');
      return '';
    };
    const body = d.getElementsByTagNameNS(W, 'body')[0];
    return [...body.childNodes].map(block).join('\n');
  }

  window.DocImport = { parseHtml, docxToHtml, _readTable: readTable, _formatOf: formatOf };
})();
