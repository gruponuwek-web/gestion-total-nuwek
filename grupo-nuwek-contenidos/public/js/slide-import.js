/* slide-import.js — Lee una presentación (.pptx) o un PDF y la convierte en slides del panel.
   - PowerPoint: se leen títulos, textos, tablas e imágenes de cada diapositiva (quedan editables),
     además de los colores y tipografías del tema (sirven para la Guía de estilo).
   - PDF: cada página se convierte en imagen (se ve igual que el original) y se guarda su texto.
   Todo se procesa en el navegador; solo se suben al servidor las imágenes resultantes.
   Usa /vendor/jszip.min.js y /vendor/pdfjs/ (se cargan solo al importar). */
(function () {
  const MAX_SLIDES = 80;
  const load = (src) => new Promise((ok, bad) => { if (document.querySelector(`script[src="${src}"]`)) return ok(); const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => bad(new Error('No se pudo cargar ' + src)); document.head.appendChild(s); });
  const NS = '*';
  const byTag = (el, t) => el ? [...el.getElementsByTagNameNS(NS, t)] : [];
  const first = (el, t) => byTag(el, t)[0] || null;
  const xml = (txt) => new DOMParser().parseFromString(txt, 'application/xml');
  const MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml', bmp: 'image/bmp' };
  const baseName = (n) => String(n || 'Presentación').replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ').trim().slice(0, 80) || 'Presentación';
  const safe = (n) => baseName(n).replace(/[^\p{L}\p{N} .-]+/gu, '').trim().replace(/\s+/g, '-').slice(0, 40) || 'slide';

  // Une la ruta relativa de un .rels con la carpeta del archivo
  function resolve(dir, target) {
    if (target.startsWith('/')) return target.slice(1);
    const parts = (dir ? dir.split('/') : []);
    for (const p of target.split('/')) { if (p === '..') parts.pop(); else if (p && p !== '.') parts.push(p); }
    return parts.join('/');
  }
  async function rels(zip, path) {
    const dir = path.split('/').slice(0, -1).join('/');
    const relPath = `${dir}/_rels/${path.split('/').pop()}.rels`;
    const f = zip.file(relPath); if (!f) return {};
    const out = {};
    byTag(xml(await f.async('string')), 'Relationship').forEach(r => { out[r.getAttribute('Id')] = { target: r.getAttribute('TargetMode') === 'External' ? null : resolve(dir, r.getAttribute('Target')), type: r.getAttribute('Type') || '' }; });
    return out;
  }
  const paraText = (p) => byTag(p, 't').map(t => t.textContent).join('').replace(/\s+/g, ' ').trim();

  // ------------------------------------------------------------------ PowerPoint
  async function readPptx(file, onStep) {
    await load('/vendor/jszip.min.js');
    let zip; try { zip = await window.JSZip.loadAsync(await file.arrayBuffer()); } catch { throw new Error('El archivo no es un PowerPoint válido (.pptx). Si es .ppt antiguo, ábrelo y guárdalo como .pptx o expórtalo a PDF.'); }
    const presF = zip.file('ppt/presentation.xml'); if (!presF) throw new Error('No se encontraron diapositivas en el archivo.');
    const pres = xml(await presF.async('string')); const pRels = await rels(zip, 'ppt/presentation.xml');
    const order = byTag(pres, 'sldId').map(s => pRels[s.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id') || s.getAttribute('r:id')]?.target).filter(Boolean);
    const themePath = Object.values(pRels).find(r => /\/theme$/.test(r.type))?.target;
    const theme = themePath && zip.file(themePath) ? await readTheme(xml(await zip.file(themePath).async('string'))) : { colors: [], fonts: [] };
    const colorUse = {}; const fontUse = {};
    const slides = [];
    const total = Math.min(order.length, MAX_SLIDES);
    for (let i = 0; i < total; i++) {
      onStep?.(`Leyendo diapositiva ${i + 1} de ${total}…`);
      const path = order[i]; const f = zip.file(path); if (!f) continue;
      const doc = xml(await f.async('string')); const r = await rels(zip, path);
      byTag(doc, 'srgbClr').forEach(c => { const v = (c.getAttribute('val') || '').toUpperCase(); if (/^[0-9A-F]{6}$/.test(v)) colorUse[v] = (colorUse[v] || 0) + 1; });
      byTag(doc, 'latin').forEach(l => { const t = l.getAttribute('typeface'); if (t && !t.startsWith('+')) fontUse[t] = (fontUse[t] || 0) + 1; });
      // textos ordenados de arriba a abajo
      const shapes = byTag(doc, 'sp').map(sp => {
        const ph = first(sp, 'ph'); const off = first(first(sp, 'xfrm'), 'off');
        const paras = byTag(first(sp, 'txBody'), 'p').map(p => ({ t: paraText(p), bullet: !!first(first(p, 'pPr'), 'buChar') || !!first(first(p, 'pPr'), 'buAutoNum') })).filter(p => p.t);
        return { type: ph?.getAttribute('type') || (ph ? 'body' : ''), y: Number(off?.getAttribute('y') || 0), x: Number(off?.getAttribute('x') || 0), paras };
      }).filter(s => s.paras.length && !['sldNum', 'dt', 'ftr'].includes(s.type));
      shapes.sort((a, b) => a.y - b.y || a.x - b.x);
      const titleShape = shapes.find(s => ['title', 'ctrTitle'].includes(s.type)) || (shapes[0] && shapes[0].paras.length === 1 && shapes[0].paras[0].t.length <= 90 ? shapes[0] : null);
      const title = titleShape ? titleShape.paras.map(p => p.t).join(' ') : '';
      const lines = shapes.filter(s => s !== titleShape).flatMap(s => s.paras.map(p => (p.bullet || s.type === 'body') && s.paras.length > 1 ? '• ' + p.t : p.t));
      // tablas como líneas "celda | celda"
      byTag(doc, 'tbl').forEach(tb => byTag(tb, 'tr').forEach(tr => { const cells = byTag(tr, 'tc').map(tc => byTag(tc, 'p').map(paraText).filter(Boolean).join(' ')); if (cells.some(Boolean)) lines.push(cells.join(' | ')); }));
      // imágenes (la más grande será la principal) y fondo con foto
      const pics = [];
      const addPic = async (blip, area) => {
        const id = blip?.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'embed') || blip?.getAttribute('r:embed');
        const target = id && r[id]?.target; if (!target || pics.some(p => p.path === target)) return;
        const ext = target.split('.').pop().toLowerCase(); if (!MIME[ext]) return; // emf/wmf/tiff no se ven en el navegador
        const zf = zip.file(target); if (!zf) return;
        pics.push({ path: target, area, blob: new Blob([await zf.async('arraybuffer')], { type: MIME[ext] }), ext: ext === 'jpeg' ? 'jpg' : ext });
      };
      for (const pic of byTag(doc, 'pic')) { const ext = first(first(pic, 'xfrm'), 'ext'); await addPic(first(pic, 'blip'), Number(ext?.getAttribute('cx') || 1) * Number(ext?.getAttribute('cy') || 1)); }
      const bgBlip = first(first(doc, 'bg'), 'blip'); if (bgBlip) await addPic(bgBlip, 1e18);
      pics.sort((a, b) => b.area - a.area);
      slides.push({ title, text: lines.join('\n'), pics: pics.slice(0, 6) });
    }
    const used = Object.entries(colorUse).filter(([h]) => !['FFFFFF', '000000'].includes(h)).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([h]) => ({ hex: '#' + h, name: 'Color usado' }));
    const colors = []; [...theme.colors, ...used].forEach(c => { if (!colors.some(x => x.hex.toUpperCase() === c.hex.toUpperCase())) colors.push(c); });
    const fonts = [...new Set([...theme.fonts, ...Object.entries(fontUse).sort((a, b) => b[1] - a[1]).map(([f]) => f)])].slice(0, 4);
    return { kind: 'pptx', name: baseName(file.name), slides, colors: colors.slice(0, 10), fonts, total: order.length };
  }
  async function readTheme(doc) {
    const scheme = first(doc, 'clrScheme');
    const office = /^Office/i.test(scheme?.getAttribute('name') || ''); // tema por defecto de Office: no dice nada de la marca
    const NAMES = { dk2: 'Oscuro', lt2: 'Claro', accent1: 'Acento 1', accent2: 'Acento 2', accent3: 'Acento 3', accent4: 'Acento 4', accent5: 'Acento 5', accent6: 'Acento 6' };
    const colors = office || !scheme ? [] : Object.entries(NAMES).map(([k, name]) => { const n = first(scheme, k); const c = first(n, 'srgbClr')?.getAttribute('val') || first(n, 'sysClr')?.getAttribute('lastClr'); return c ? { hex: '#' + c.toUpperCase(), name } : null; }).filter(Boolean);
    const font = (t) => first(first(doc, t), 'latin')?.getAttribute('typeface');
    const fonts = [font('majorFont'), font('minorFont')].filter(f => f && !(office && /^(Calibri|Calibri Light|Aptos|Aptos Display)$/.test(f)));
    return { colors, fonts };
  }

  // ------------------------------------------------------------------ PDF
  async function readPdf(file, onStep) {
    await load('/vendor/pdfjs/pdf.min.js');
    const lib = window.pdfjsLib; lib.GlobalWorkerOptions.workerSrc = '/vendor/pdfjs/pdf.worker.min.js';
    let pdf; try { pdf = await lib.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false }).promise; } catch (e) { throw new Error(/password/i.test(e?.name || e?.message) ? 'El PDF tiene contraseña. Quítasela y vuelve a intentarlo.' : 'No se pudo leer el PDF.'); }
    const total = Math.min(pdf.numPages, MAX_SLIDES); const slides = [];
    for (let i = 1; i <= total; i++) {
      onStep?.(`Convirtiendo página ${i} de ${total}…`);
      const page = await pdf.getPage(i);
      const v0 = page.getViewport({ scale: 1 }); const vp = page.getViewport({ scale: Math.min(3, 1600 / Math.max(v0.width, v0.height)) });
      const cv = document.createElement('canvas'); cv.width = Math.round(vp.width); cv.height = Math.round(vp.height);
      const ctx = cv.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height);
      await page.render({ canvasContext: ctx, viewport: vp }).promise;
      const blob = await new Promise(r => cv.toBlob(r, 'image/jpeg', 0.86));
      let lines = [];
      try { const tc = await page.getTextContent(); let cur = ''; tc.items.forEach(it => { cur += it.str; if (it.hasEOL) { if (cur.trim()) lines.push(cur.trim()); cur = ''; } else if (it.str && !/\s$/.test(it.str)) cur += ' '; }); if (cur.trim()) lines.push(cur.trim()); } catch { /* página sin texto */ }
      lines = lines.map(l => l.replace(/\s+/g, ' ')).filter(Boolean);
      slides.push({ title: (lines[0] || '').slice(0, 90), text: lines.slice(1).join('\n'), pics: [{ blob, ext: 'jpg', page: true }], landscape: vp.width >= vp.height });
      page.cleanup();
    }
    return { kind: 'pdf', name: baseName(file.name), slides, colors: [], fonts: [], total: pdf.numPages };
  }

  async function read(file, onStep) {
    if (/\.pptx$/i.test(file.name)) return readPptx(file, onStep);
    if (/\.pdf$/i.test(file.name) || file.type === 'application/pdf') return readPdf(file, onStep);
    if (/\.(ppt|key|odp)$/i.test(file.name)) throw new Error('Ese formato no se puede leer directo. Ábrelo y guárdalo como PowerPoint (.pptx) o expórtalo a PDF.');
    throw new Error('Elige un archivo PowerPoint (.pptx) o PDF.');
  }

  /** Sube las imágenes de las slides; cada pic queda con .url. */
  async function uploadPics(deck, clientId) {
    const all = deck.slides.flatMap((s, i) => s.pics.map((p, k) => ({ p, file: new File([p.blob], `${safe(deck.name)}-${String(i + 1).padStart(2, '0')}${s.pics.length > 1 ? '-' + (k + 1) : ''}.${p.ext}`, { type: p.blob.type }) })));
    if (!all.length) return;
    const ups = await uploadMany(all.map(x => x.file), clientId, deck.name, true);
    ups.forEach((u, i) => { if (u) all[i].p.url = u.web || u.url; });
  }

  /** Slides del editor de Presentaciones. */
  function toDeckSlides(deck) {
    const id = (i) => 's_' + Date.now().toString(36) + i.toString(36);
    return deck.slides.map((s, i) => {
      const img = s.pics.find(p => p.url)?.url || ''; const base = { id: id(i), hidden: false, note: '' };
      if (deck.kind === 'pdf') return { ...base, kind: 'image', title: s.title || `Página ${i + 1}`, showTitle: false, image: img, fit: s.landscape ? 'cover' : 'contain' };
      if (img && !s.text && !s.title) return { ...base, kind: 'image', title: `Diapositiva ${i + 1}`, showTitle: false, image: img, fit: 'contain' };
      if (img) return { ...base, kind: 'text_image', title: s.title, text: s.text, image: img, layout: 'right', fit: 'contain' };
      if (s.text.length > 320) { const ls = s.text.split('\n'); const h = Math.ceil(ls.length / 2); return { ...base, kind: 'two_columns', title: s.title || `Diapositiva ${i + 1}`, h1: '', text: ls.slice(0, h).join('\n'), h2: '', text2: ls.slice(h).join('\n') }; }
      return { ...base, kind: 'section', title: s.title || `Diapositiva ${i + 1}`, text: s.text };
    });
  }

  /** Ventana: pide el archivo y muestra el avance. Devuelve el resultado ya con imágenes subidas, o null. */
  function pick({ title = 'Importar presentación', help = '' } = {}) {
    return new Promise((resolveP) => {
      const box = document.getElementById('dialog-container');
      const close = (v) => { box.innerHTML = ''; resolveP(v); };
      box.innerHTML = `<div class="fixed inset-0 glass-overlay flex items-center justify-center z-[150] p-4">
        <div class="bg-white rounded-3xl w-full max-w-lg overflow-hidden" role="dialog" aria-modal="true" aria-labelledby="si-t">
          <div class="px-7 py-5 border-b bg-gray-50"><h3 id="si-t" class="font-black text-lg"><i class="ph ph-file-arrow-up"></i> ${esc(title)}</h3>${help ? `<p class="text-xs font-bold text-gray-500 mt-1">${help}</p>` : ''}</div>
          <div class="p-7">
            <label id="si-drop" class="block rounded-2xl border-2 border-dashed border-gray-300 p-8 text-center cursor-pointer hover:bg-gray-50 hover:border-brand-400">
              <i class="ph ph-presentation text-4xl text-gray-400"></i>
              <span class="block text-sm font-black mt-2">Elige o arrastra un archivo</span>
              <span class="block text-xs text-gray-500 mt-1">PowerPoint (.pptx) o PDF · hasta ${MAX_SLIDES} diapositivas</span>
              <input id="si-file" type="file" accept=".pptx,.pdf,application/pdf,application/vnd.openxmlformats-officedocument.presentationml.presentation" class="sr-only">
            </label>
            <ul class="mt-4 text-[11px] text-gray-500 space-y-1"><li><b>PowerPoint:</b> los textos quedan editables; se traen las fotos y también los colores y tipografías del tema.</li><li><b>PDF:</b> cada página se ve idéntica (como imagen) y se guarda su texto.</li><li>Google Slides o Canva: descárgalo como .pptx o PDF y súbelo aquí.</li></ul>
            <p id="si-msg" class="text-sm font-bold text-gray-700 mt-4" role="status"></p>
          </div>
          <div class="px-7 py-4 border-t bg-gray-50 flex justify-end"><button id="si-cancel" type="button" class="px-5 py-2.5 rounded-xl border bg-white font-bold text-sm">Cancelar</button></div>
        </div></div>`;
      let busy = false;
      const msg = (t, red) => { const m = document.getElementById('si-msg'); if (m) { m.textContent = t; m.className = `text-sm font-bold mt-4 ${red ? 'text-red-600' : 'text-gray-700'}`; } };
      document.getElementById('si-cancel').onclick = () => { if (!busy) close(null); };
      const go = async (file) => {
        if (!file || busy) return; busy = true;
        document.getElementById('si-drop').classList.add('opacity-50', 'pointer-events-none');
        try {
          const deck = await read(file, msg);
          if (!deck.slides.length) throw new Error('El archivo no tiene diapositivas.');
          msg('Subiendo imágenes…');
          close({ deck, file });
        } catch (e) { busy = false; document.getElementById('si-drop')?.classList.remove('opacity-50', 'pointer-events-none'); msg(e.message, true); }
      };
      document.getElementById('si-file').onchange = (e) => go(e.target.files[0]);
      const drop = document.getElementById('si-drop');
      drop.ondragover = (e) => { e.preventDefault(); drop.classList.add('bg-brand-50'); };
      drop.ondragleave = () => drop.classList.remove('bg-brand-50');
      drop.ondrop = (e) => { e.preventDefault(); drop.classList.remove('bg-brand-50'); go(e.dataTransfer.files[0]); };
    });
  }

  window.SlideImport = { read, pick, uploadPics, toDeckSlides, MAX_SLIDES };
})();
