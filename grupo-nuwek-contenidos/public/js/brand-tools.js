/* brand-tools.js — Herramientas del Núcleo de Marca:
   - Guía de estilo: sección lista para llenar (colores, tipografías, logo, fotos, formatos).
   - Importar manual: trae un PowerPoint o PDF (manual de marca, guía de un diseñador) como sección,
     con sus colores y tipografías cuando es PowerPoint.
   - Descargar PowerPoint: el Núcleo completo en diapositivas editables. */

const STYLE_GUIDE_TITLE = 'Guía de estilo';
const bgId = () => 's' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
const bbNewId = () => 'b' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

function styleGuideOf(c) { return (c.brandSections || []).find(s => s.kind === 'style' || s.title === STYLE_GUIDE_TITLE); }

/** Colores ya registrados en cualquier paleta del Núcleo (sin repetir). */
function brandColors(c) {
  const out = [];
  Object.values(c.brandBlocks || {}).flat().filter(b => b.type === 'palette').forEach(b => (b.colors || []).forEach(cl => { if (!out.some(x => x.hex.toLowerCase() === String(cl.hex).toLowerCase())) out.push({ hex: cl.hex, name: cl.name }); }));
  return out;
}

function addStyleGuide(prefill = {}, silent = false) {
  const c = getActiveClient(); if (!c) return null;
  const have = styleGuideOf(c);
  if (have) { if (!silent) { setBrandMode('edit'); setTimeout(() => document.getElementById('bs-' + have.id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 80); } return have; }
  const sec = { id: bgId(), title: STYLE_GUIDE_TITLE, kind: 'style' };
  const colors = prefill.colors?.length ? prefill.colors : brandColors(c).length ? brandColors(c) : [{ hex: '#223c36', name: 'Principal' }, { hex: '#0b0f0e', name: 'Texto' }, { hex: '#fbf3c9', name: 'Fondo' }, { hex: '#f3da5d', name: 'Acento' }];
  const f = prefill.fonts || [];
  const blocks = [
    { id: bbNewId(), type: 'palette', title: 'Paleta de colores', colors: colors.slice(0, 10).map(x => ({ hex: x.hex.toLowerCase(), name: x.name || 'Color' })) },
    { id: bbNewId(), type: 'table', title: 'Tipografías', rows: [['Uso', 'Fuente', 'Peso', 'Tamaño sugerido'], ['Títulos', f[0] || '', 'Bold / Black', '48–64 px'], ['Subtítulos', f[0] || '', 'Semibold', '28–32 px'], ['Texto', f[1] || f[0] || '', 'Regular', '16–20 px']] },
    { id: bbNewId(), type: 'image', title: 'Logotipo', url: '', caption: 'Versión principal' },
    { id: bbNewId(), type: 'checklist', title: 'Usos correctos del logo', items: [{ t: 'Respetar el área de protección alrededor del logo', ok: true }, { t: 'Versión blanca sobre fondos oscuros o fotos', ok: true }, { t: 'Tamaño mínimo legible en historias y miniaturas', ok: true }] },
    { id: bbNewId(), type: 'checklist', title: 'Usos incorrectos (no hacer)', items: [{ t: 'No deformar ni estirar el logo', ok: false }, { t: 'No cambiar sus colores ni agregar sombras o efectos', ok: false }, { t: 'No ponerlo sobre fondos que le quiten contraste', ok: false }] },
    { id: bbNewId(), type: 'text', title: 'Estilo fotográfico y de video', text: 'Ej. Luz natural, colores cálidos, personas reales trabajando; evitar fotos de banco genéricas.' },
    { id: bbNewId(), type: 'cards', title: 'Elementos gráficos', cards: [{ title: 'Íconos', body: 'Estilo de línea, grosor y color.', tone: '#fbf3c9' }, { title: 'Formas y texturas', body: 'Patrones o recursos que identifican a la marca.', tone: '#dfe9e5' }, { title: 'Textos en diseño', body: 'Máximo de palabras por pieza, uso de mayúsculas, emojis.', tone: '#dcfce7' }] },
    { id: bbNewId(), type: 'table', title: 'Formatos por red', rows: [['Red', 'Formato', 'Medida'], ['Instagram feed', '4:5', '1080 × 1350'], ['Reels, historias y TikTok', '9:16', '1080 × 1920'], ['Facebook', '1:1 o 4:5', '1080 × 1080'], ['LinkedIn', '1.91:1 o 1:1', '1200 × 627']] },
  ];
  (c.brandSections ||= []).unshift(sec);
  (c.brandBlocks ||= {})['x:' + sec.id] = blocks;
  if (!silent) { setBrandMode('edit'); bbSave(true); showToast('Guía de estilo creada: completa lo que falta', 'green'); setTimeout(() => document.getElementById('bs-' + sec.id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 120); }
  return sec;
}

async function importBrandManual() {
  const c = getActiveClient(); if (!c || !window.SlideImport) return;
  const res = await SlideImport.pick({ title: 'Importar manual o guía de marca', help: 'Se agrega como una sección del Núcleo. Si es PowerPoint, también se toman sus colores y tipografías.' });
  if (!res) return;
  const { deck } = res;
  try {
    await SlideImport.uploadPics(deck, c.id);
    const blocks = [];
    if (deck.colors.length) blocks.push({ id: bbNewId(), type: 'palette', title: 'Colores del archivo', colors: deck.colors.map(x => ({ hex: x.hex.toLowerCase(), name: x.name })) });
    if (deck.fonts.length) blocks.push({ id: bbNewId(), type: 'table', title: 'Tipografías del archivo', rows: [['Uso', 'Fuente'], ...deck.fonts.map((f, i) => [i === 0 ? 'Títulos' : i === 1 ? 'Texto' : 'Otra', f])] });
    deck.slides.forEach((s, i) => {
      const name = s.title || `${deck.kind === 'pdf' ? 'Página' : 'Diapositiva'} ${i + 1}`;
      const pics = s.pics.filter(p => p.url);
      if (deck.kind === 'pdf') { if (pics[0]) blocks.push({ id: bbNewId(), type: 'image', title: name, url: pics[0].url, caption: '' }); return; }
      pics.slice(0, 3).forEach((p, k) => blocks.push({ id: bbNewId(), type: 'image', title: k ? '' : name, url: p.url, caption: '' }));
      if (s.text) blocks.push({ id: bbNewId(), type: 'text', title: pics.length ? '' : name, text: s.text });
      else if (!pics.length && s.title) blocks.push({ id: bbNewId(), type: 'text', title: '', text: s.title });
    });
    const sec = { id: bgId(), title: `Manual: ${deck.name}`.slice(0, 60), kind: 'import' };
    (c.brandSections ||= []).push(sec);
    (c.brandBlocks ||= {})['x:' + sec.id] = blocks;
    const madeGuide = !styleGuideOf(c) && (deck.colors.length || deck.fonts.length) ? addStyleGuide({ colors: deck.colors, fonts: deck.fonts }, true) : null;
    setBrandMode('edit'); bbSave(true);
    showToast(`Manual importado (${deck.slides.length} ${deck.kind === 'pdf' ? 'páginas' : 'diapositivas'})${madeGuide ? ' y Guía de estilo creada con sus colores' : ''}`, 'green');
    setTimeout(() => document.getElementById('bs-' + sec.id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 120);
  } catch (e) { showToast('No se pudo importar: ' + e.message, 'red'); }
}

// ---------------------------------------------------------------- Núcleo en PowerPoint
function brandSlidesHtml(c) {
  const st = c.strategy || {}; const pages = [];
  const F = "font-family:'Open Sans','Segoe UI',Arial,sans-serif";
  const date = new Date().toLocaleDateString('es-MX', { day: 'numeric', month: 'long', year: 'numeric' });
  const avatar = typeof brandAvatar === 'function' ? brandAvatar(c) : '';
  const shell = (kicker, title, body) => `<div data-slide-root style="width:1280px;height:720px;position:relative;overflow:hidden;background:#ffffff;${F};color:#0b0f0e">
      <div style="position:absolute;left:0;top:0;width:12px;height:720px;background:#223c36"></div>
      <div style="position:absolute;left:72px;top:52px;right:72px"><div style="font-size:15px;font-weight:800;letter-spacing:2px;text-transform:uppercase;color:#223c36">${esc(kicker)}</div>${title ? `<div style="font-size:40px;font-weight:900;line-height:1.15;margin-top:8px">${esc(title)}</div>` : ''}</div>
      <div style="position:absolute;left:72px;right:72px;top:${title ? 178 : 110}px;bottom:70px">${body}</div>
      <div style="position:absolute;left:72px;right:72px;bottom:28px;display:flex;justify-content:space-between;font-size:13px;color:#9ca3af"><span>Núcleo de Marca · ${esc(c.name)}</span><span>__N__</span></div></div>`;
  const textSize = (t, two) => { const n = String(t).length + String(t).split('\n').length * 40; return two ? (n < 200 ? 28 : n < 320 ? 24 : n < 520 ? 20 : 17) : (n < 220 ? 28 : n < 520 ? 23 : n < 900 ? 19 : 16); };
  const field = (label, t, two) => `<div style="flex:1;min-width:0"><div style="font-size:14px;font-weight:800;text-transform:uppercase;letter-spacing:1px;color:#223c36">${esc(label)}</div><div style="font-size:${textSize(t, two)}px;line-height:1.45;white-space:pre-wrap;margin-top:10px;color:#1f2937">${esc(t)}</div></div>`;
  // Textos muy largos se reparten en varias diapositivas
  const chunks = (t, max = 950) => { const out = []; let cur = ''; String(t).split('\n').forEach(l => { if ((cur + '\n' + l).length > max && cur) { out.push(cur); cur = l; } else cur = cur ? cur + '\n' + l : l; }); if (cur) out.push(cur); return out; };

  pages.push(`<div data-slide-root style="width:1280px;height:720px;position:relative;overflow:hidden;background:#0b0f0e;${F};color:#fff">
      <div style="position:absolute;left:96px;top:0;bottom:0;display:flex;flex-direction:column;justify-content:center;right:96px">
        ${avatar ? `<img src="${esc(avatar)}" alt="" style="width:120px;height:120px;border-radius:28px;object-fit:cover;margin-bottom:36px">` : ''}
        <div style="font-size:18px;font-weight:800;letter-spacing:3px;text-transform:uppercase;color:#f3da5d">Núcleo de Marca</div>
        <div style="font-size:72px;font-weight:900;line-height:1.05;margin-top:12px">${esc(c.name)}</div>
        <div style="font-size:20px;color:#d1d5db;margin-top:20px">Documento rector para el equipo · ${esc(date)}</div></div>
      <div style="position:absolute;right:0;top:0;width:18px;height:720px;background:#223c36"></div></div>`);

  const blockPages = (secTitle, list) => list.forEach(b => {
    const t = b.title || ({ palette: 'Paleta de colores', table: 'Tabla', cards: 'Elementos', checklist: 'Lista', image: 'Imagen', diagram: 'Diagrama', text: '' }[b.type] || '');
    if (b.type === 'text' && String(b.text || '').trim()) chunks(b.text).forEach((part, k) => pages.push(shell(secTitle, k ? `${t || secTitle} (cont.)` : (t || secTitle), field('', part, false))));
    if (b.type === 'palette' && (b.colors || []).length) {
      const cols = b.colors.slice(0, 10); const w = cols.length > 5 ? 190 : 210;
      pages.push(shell(secTitle, t, `<div style="display:flex;flex-wrap:wrap;gap:24px">${cols.map(cl => `<div style="width:${w}px;border:1px solid #e5e7eb;border-radius:20px;overflow:hidden"><div style="height:${cols.length > 5 ? 120 : 200}px;background:${esc(cl.hex)}"></div><div style="padding:14px 16px"><div style="font-size:19px;font-weight:800">${esc(cl.name || '')}</div><div style="font-size:16px;color:#6b7280;margin-top:4px">${esc(String(cl.hex).toUpperCase())}</div></div></div>`).join('')}</div>`));
    }
    if (b.type === 'table' && (b.rows || []).length > 1 && b.rows.slice(1).some(r => r.some(v => String(v).trim()))) {
      const rows = b.rows.filter((r, i) => !i || r.some(v => String(v).trim()));
      for (let k = 1; k < rows.length; k += 9) pages.push(shell(secTitle, k > 1 ? `${t} (cont.)` : t, `<table style="width:100%;border-collapse:collapse;font-size:${rows[0].length > 4 ? 16 : 19}px"><tr style="background:#0b0f0e;color:#fff">${rows[0].map(v => `<td style="padding:12px 16px;font-weight:800">${esc(v)}</td>`).join('')}</tr>${rows.slice(k, k + 9).map(r => `<tr style="border-top:1px solid #e5e7eb">${r.map(v => `<td style="padding:12px 16px;vertical-align:top;color:#1f2937">${esc(v)}</td>`).join('')}</tr>`).join('')}</table>`));
    }
    if (b.type === 'cards' && (b.cards || []).some(x => x.title || x.body)) pages.push(shell(secTitle, t, `<div style="display:grid;grid-template-columns:repeat(${b.cards.length > 4 ? 3 : Math.min(3, b.cards.length)},1fr);gap:22px">${b.cards.slice(0, 6).map(cd => `<div style="background:${esc(cd.tone)};border-radius:22px;padding:26px"><div style="font-size:23px;font-weight:800">${esc(cd.title)}</div><div style="font-size:17px;line-height:1.45;color:#374151;margin-top:8px;white-space:pre-wrap">${esc(cd.body)}</div></div>`).join('')}</div>`));
    if (b.type === 'checklist' && (b.items || []).some(i => String(i.t).trim())) {
      const bad = /no hacer|incorrect/i.test(b.title || '');
      pages.push(shell(secTitle, t, `<div style="display:flex;flex-direction:column;gap:18px">${b.items.filter(i => String(i.t).trim()).slice(0, 9).map(i => `<div style="display:flex;gap:16px;align-items:flex-start;font-size:23px;line-height:1.35"><span style="flex:0 0 36px;height:36px;border-radius:18px;background:${bad ? '#fee2e2' : '#dcfce7'};color:${bad ? '#b91c1c' : '#15803d'};font-weight:900;text-align:center;line-height:36px">${bad ? '✕' : '✓'}</span><span>${esc(i.t)}</span></div>`).join('')}</div>`));
    }
    if (b.type === 'image' && b.url) pages.push(shell(secTitle, t, `<div style="position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center"><img src="${esc(b.url)}" alt="" style="max-width:100%;max-height:${b.caption ? 410 : 460}px;object-fit:contain;border-radius:16px">${b.caption ? `<div style="font-size:16px;color:#6b7280;margin-top:12px">${esc(b.caption)}</div>` : ''}</div>`));
    if (b.type === 'diagram' && String(b.items || '').trim()) pages.push(shell(secTitle, t, `<div style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center"><div style="width:100%;max-width:1000px">${bbDiagram(b)}</div></div>`));
  });

  BRAND_SECTIONS.forEach(([title, icon, fields]) => {
    const fl = fields.filter(f => filled(st, f[0])).map(([k, label]) => ({ label, text: String(st[k]).trim() }));
    for (let i = 0; i < fl.length; i++) {
      const a = fl[i], b = fl[i + 1];
      const short = (x) => x && x.text.length <= 420 && x.text.split('\n').length <= 9;
      if (short(a) && short(b)) { pages.push(shell(title, '', `<div style="display:flex;gap:56px;height:100%">${field(a.label, a.text, true)}${field(b.label, b.text, true)}</div>`)); i++; continue; }
      chunks(a.text).forEach((part, k) => pages.push(shell(title, '', field(k ? `${a.label} (cont.)` : a.label, part, false))));
    }
    blockPages(title, (c.brandBlocks || {})[icon] || []);
  });
  (c.brandSections || []).forEach(sx => blockPages(sx.title, (c.brandBlocks || {})['x:' + sx.id] || []));
  return pages.map((h, i) => h.replace('__N__', `${i + 1} / ${pages.length}`));
}

async function downloadBrandPptx(btn) {
  const c = getActiveClient(); if (!c) return;
  const pages = brandSlidesHtml(c);
  if (pages.length < 2) return showToast('Llena al menos una sección del Núcleo para descargarlo.', 'red');
  if (btn) btn.setAttribute('aria-busy', 'true');
  try {
    if (!window.PptxExport) await new Promise((ok, bad) => { const sc = document.createElement('script'); sc.src = '/js/pptx-export.js?v=1.4.0'; sc.onload = ok; sc.onerror = () => bad(new Error('no se pudo cargar el exportador')); document.head.appendChild(sc); });
    await PptxExport.pages(pages, { title: `Núcleo de Marca - ${c.name}`, filename: `Núcleo de Marca - ${c.name}`, company: Server.me?.appName });
  } catch (e) { showToast('No se pudo crear el PowerPoint: ' + e.message, 'red'); }
  finally { if (btn) btn.removeAttribute('aria-busy'); }
}
