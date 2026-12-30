/* brand.js — Núcleo de Marca: brief completo, % de avance, retroalimentación automática
   y link para que el cliente llene lo que falta. */

const BRAND_SECTIONS = [
  ['Esencia', 'diamond', [
    ['message', 'Mensaje rector', 'Frase que resume la promesa de la marca.', 'Ej. Ayudamos a las empresas a crecer con estrategia.'],
    ['valueProp', 'Propuesta de valor', '¿Por qué elegirlos y no a la competencia?', ''],
    ['differentiators', 'Diferenciadores', 'Certificaciones, años, garantía, casos de éxito.', '- Años de experiencia\n- Casos de éxito'],
  ]],
  ['Audiencia', 'users-three', [
    ['audience', 'Público objetivo', 'Edad, zona, ocupación, qué le preocupa.', ''],
    ['personas', 'Buyer personas', '1 a 3 perfiles con su dolor principal y qué los frena.', '1. Dueño de una empresa en crecimiento\nDolor: sus ventas dependen de una sola persona'],
  ]],
  ['Mercado', 'storefront', [
    ['products', 'Productos / servicios a impulsar', 'Lo que se debe vender o promover este trimestre.', ''],
    ['competitors', 'Competencia', '3 competidores principales (nombre o link).', ''],
  ]],
  ['Voz de marca', 'chat-centered-text', [
    ['tone', 'Tono de voz', 'Cómo suena la marca y frases que sí usaría.', 'Profesional pero cercano. Sí: "te explicamos". No: tecnicismos sin explicar.'],
    ['forbidden', 'Temas o palabras prohibidas', 'Lo que NO se debe decir o comparar.', ''],
  ]],
  ['Contenido', 'squares-four', [
    ['pillars', 'Pilares de contenido', 'Un pilar por línea (3 a 5).', '- Educación\n- Casos de éxito\n- Equipo'],
    ['campaigns', 'Campañas y fechas clave', 'Promociones, lanzamientos o fechas de los próximos 3 meses.', ''],
    ['cta', 'Llamado a la acción principal', 'Qué queremos que haga la gente.', 'Escríbenos por WhatsApp para una cotización.'],
  ]],
  ['Identidad y contacto', 'palette', [
    ['visual', 'Identidad visual', 'Colores, tipografías y link al manual de marca.', ''],
    ['contact', 'Datos de contacto y links', 'WhatsApp, teléfono, web, dirección, horarios.', ''],
  ]],
  ['Objetivos', 'target', [
    ['goals', 'Objetivos de negocio y metas', 'Qué resultado esperan de redes y una meta numérica.', 'Ej. 40 solicitudes de cotización al mes por WhatsApp.'],
  ]],
];
const BRAND_FIELDS = BRAND_SECTIONS.flatMap(s => s[2]);
let brandSaveTimer = null;
let brandMode = (() => { try { return localStorage.getItem('nuwek_brand_mode') || 'edit'; } catch (e) { return 'edit'; } })();
function setBrandMode(m) { brandMode = m; try { localStorage.setItem('nuwek_brand_mode', m); } catch (e) { /* */ } renderBrandView(); }

const filled = (s, k) => !!String((s || {})[k] || '').trim();

function brandFeedback(c) {
  const s = c.strategy || {}; const tips = [];
  const pillars = String(s.pillars || '').split('\n').map(x => x.replace(/^[-•*\d.)\s]+/, '').trim()).filter(Boolean);
  if (pillars.length && pillars.length < 3) tips.push(['warn', `Solo hay ${pillars.length} pilar(es). Lo recomendable son 3 a 5 para variar el contenido sin perder el enfoque.`]);
  if (pillars.length > 6) tips.push(['warn', `Hay ${pillars.length} pilares: son demasiados para que la audiencia identifique a la marca. Agrúpalos en 3 a 5.`]);
  const posts = c.parrilla || [];
  const month = new Date().toISOString().slice(0, 7);
  const recent = posts.filter(p => (p.date || '') >= month);
  if (pillars.length && recent.length) {
    const norm = (x) => x.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
    const off = recent.filter(p => p.pilar && !pillars.some(pl => norm(pl).includes(norm(p.pilar)) || norm(p.pilar).includes(norm(pl))));
    if (off.length) tips.push(['warn', `${off.length} post(s) de la parrilla usan un pilar que no está en el Núcleo (${[...new Set(off.map(p => p.pilar))].slice(0, 3).map(esc).join(', ')}). Agrégalo o corrige el post.`]);
    const unused = pillars.filter(pl => !recent.some(p => p.pilar && norm(pl).includes(norm(p.pilar))));
    if (unused.length && unused.length < pillars.length) tips.push(['info', `Pilares sin publicaciones este mes: ${unused.slice(0, 3).map(esc).join(', ')}.`]);
  }
  if (recent.length >= 4) {
    const f = { TOFU: 0, MOFU: 0, BOFU: 0 }; recent.forEach(p => { if (f[p.funnel] !== undefined) f[p.funnel]++; });
    const pct = (k) => Math.round(f[k] / recent.length * 100);
    if (!f.BOFU) tips.push(['warn', `Ninguna publicación próxima es de conversión (BOFU). Si el objetivo es vender o cotizar, incluye al menos 1 de cada 5.`]);
    else if (pct('TOFU') > 75) tips.push(['info', `${pct('TOFU')}% del contenido es de alcance (TOFU). Equilibra con contenido de consideración (MOFU) para nutrir a quien ya te sigue.`]);
    else tips.push(['ok', `Embudo equilibrado: ${pct('TOFU')}% TOFU · ${pct('MOFU')}% MOFU · ${pct('BOFU')}% BOFU.`]);
  }
  if (filled(s, 'goals') && !filled(s, 'cta')) tips.push(['warn', 'Hay objetivos de negocio pero no un llamado a la acción principal: los copys no sabrán a dónde llevar a la gente.']);
  if (!filled(s, 'competitors')) tips.push(['info', 'Sin competidores registrados no se puede hacer benchmarking. Pídelos al cliente o agrega 3 que conozcas.']);
  if (!filled(s, 'forbidden')) tips.push(['info', 'Pregunta si hay temas o palabras prohibidas: evita rechazos en la aprobación.']);
  const ajustes = posts.filter(p => p.review?.status === 'ajuste').length;
  if (ajustes >= 2 && !filled(s, 'tone')) tips.push(['warn', `El cliente ha pedido cambios en ${ajustes} posts y no hay tono de voz definido. Revisen juntos el tono para reducir rondas de ajustes.`]);
  return tips;
}

function renderBrandView() {
  const root = document.getElementById('brand-root'); if (!root) return;
  const c = getActiveClient();
  if (!c) { root.innerHTML = `<div class="bg-yellow-50 border border-yellow-200 text-yellow-800 p-5 rounded-2xl flex items-center gap-3"><i class="ph ph-warning-circle text-2xl"></i><p class="text-sm font-bold">Selecciona un cliente para definir su Núcleo de Marca.</p></div>`; return; }
  c.strategy ||= {};
  const done = BRAND_FIELDS.filter(f => filled(c.strategy, f[0])).length;
  const pct = Math.round(done / BRAND_FIELDS.length * 100);
  const missing = BRAND_FIELDS.filter(f => !filled(c.strategy, f[0]));
  const tips = brandFeedback(c);
  const ring = `conic-gradient(#223c36 ${pct * 3.6}deg, #fbf3c9 0deg)`;
  root.innerHTML = `
    <div class="bg-white p-5 rounded-3xl border border-gray-200 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4 mb-6">
      <div class="flex items-center gap-4">
        <div class="w-16 h-16 rounded-full grid place-items-center shrink-0" style="background:${ring}" role="img" aria-label="${pct}% completo"><div class="w-12 h-12 rounded-full bg-white grid place-items-center text-sm font-black">${pct}%</div></div>
        <div><h2 class="text-xl font-black text-gray-900">Núcleo de Marca · ${esc(c.name)}</h2><p class="text-sm text-gray-500 font-bold">${done} de ${BRAND_FIELDS.length} secciones completas · documento rector para todo el equipo</p></div>
      </div>
      <div class="flex flex-wrap gap-3 items-center">
        <span id="brand-save" class="text-xs font-bold text-gray-400 self-center" role="status"></span>
        <div class="flex bg-gray-100 p-1 rounded-xl" role="group" aria-label="Modo">${[['edit', 'pencil-simple', 'Editar'], ['doc', 'file-text', 'Documento']].map(([m, i, l]) => `<button onclick="setBrandMode('${m}')" aria-pressed="${brandMode === m}" class="px-3 py-1.5 rounded-lg text-xs font-black ${brandMode === m ? 'bg-white shadow-sm text-gray-900' : 'text-gray-500'}"><i class="ph ph-${i}"></i> ${l}</button>`).join('')}</div>
        <button onclick="downloadBrandPdf(this)" class="border border-gray-300 hover:bg-gray-50 px-4 py-2.5 rounded-xl text-sm font-black flex items-center gap-2"><i class="ph ph-file-pdf"></i> PDF</button>
        <button onclick="downloadBrandPptx(this)" title="Diapositivas editables: abre en PowerPoint, Keynote y Google Slides" class="border border-gray-300 hover:bg-gray-50 px-4 py-2.5 rounded-xl text-sm font-black flex items-center gap-2"><i class="ph ph-microsoft-powerpoint-logo"></i> PowerPoint</button>
        ${missing.length ? `<button onclick="askBrandInfo()" class="bg-brand-600 hover:bg-brand-700 text-white px-5 py-2.5 rounded-xl text-sm font-black flex items-center gap-2"><i class="ph ph-paper-plane-tilt"></i> Pedir lo que falta al cliente</button>` : ''}
      </div>
    </div>
    ${brandMode === 'doc' ? `<div class="max-w-4xl mx-auto">${brandDocHtml(c)}</div>` : `
    <div class="flex flex-wrap items-center gap-2 mb-4">
      <button onclick="addStyleGuide()" class="inline-flex items-center gap-2 text-xs font-black bg-white border border-gray-300 hover:bg-gray-50 rounded-xl px-3 py-2"><i class="ph ph-paint-brush-household text-brand-600"></i> ${styleGuideOf(c) ? 'Ir a la Guía de estilo' : 'Crear Guía de estilo'}</button>
      <button onclick="importBrandManual()" class="inline-flex items-center gap-2 text-xs font-black bg-white border border-gray-300 hover:bg-gray-50 rounded-xl px-3 py-2"><i class="ph ph-file-arrow-up text-brand-600"></i> Importar manual (PowerPoint o PDF)</button>
      <span class="text-[11px] font-bold text-gray-400">Todo se incluye al descargar en PDF o PowerPoint y en el link para el equipo.</span>
    </div>
    <nav class="sticky top-0 z-10 -mx-1 px-1 pb-3 mb-3 bg-[#f8f9fb]/95 backdrop-blur" aria-label="Secciones"><div class="flex gap-2 overflow-x-auto no-scrollbar">${BRAND_SECTIONS.map(([title, icon, fields]) => { const n = fields.filter(f => filled(c.strategy, f[0])).length; const ok = n === fields.length; return `<button onclick="document.getElementById('bs-${icon}').scrollIntoView({behavior:'smooth', block:'start'})" class="shrink-0 inline-flex items-center gap-1.5 text-xs font-black px-3 py-2 rounded-xl border ${ok ? 'bg-green-50 border-green-200 text-green-800' : 'bg-white text-gray-700'}"><i class="ph ph-${icon}"></i>${title}<span class="text-[10px] ${ok ? 'text-green-700' : 'text-gray-400'}">${n}/${fields.length}</span></button>`; }).join('')}${(c.brandSections || []).map(sx => `<button onclick="document.getElementById('bs-${sx.id}').scrollIntoView({behavior:'smooth', block:'start'})" class="shrink-0 inline-flex items-center gap-1.5 text-xs font-black px-3 py-2 rounded-xl border bg-white text-gray-700"><i class="ph ph-bookmark-simple"></i>${esc(sx.title)}</button>`).join('')}</div></nav>
    <div class="grid grid-cols-1 xl:grid-cols-[1fr_360px] gap-6 items-start">
      <div class="space-y-6">${BRAND_SECTIONS.map(([title, icon, fields]) => `
        <section class="bg-white rounded-3xl border border-gray-200 p-6 scroll-mt-20" aria-labelledby="bs-${icon}">
          <h3 id="bs-${icon}" class="font-black text-gray-900 flex items-center gap-2 mb-4"><i class="ph ph-${icon} text-brand-600 text-xl" aria-hidden="true"></i>${title}</h3>
          <div class="grid grid-cols-1 ${fields.length > 1 ? 'md:grid-cols-2' : ''} gap-5">${fields.map(([k, label, help, ph], fi) => `
            <div class="${fields.length > 1 && fields.length % 2 === 1 && fi === fields.length - 1 ? 'md:col-span-2' : ''}">
              <label for="bf-${k}" class="flex items-center gap-2 text-xs font-black text-gray-900 uppercase tracking-wide mb-1">${label} ${filled(c.strategy, k) ? '<i class="ph-fill ph-check-circle text-green-600" aria-label="completo"></i>' : '<span class="text-[9px] font-black bg-amber-100 text-amber-800 px-1.5 py-0.5 rounded normal-case tracking-normal">Falta</span>'}</label>
              <p id="bh-${k}" class="text-[11px] text-gray-500 mb-2">${help}</p>
              <textarea id="bf-${k}" data-k="${k}" aria-describedby="bh-${k}" rows="${['personas', 'pillars', 'campaigns'].includes(k) ? 6 : 3}" oninput="brandInput(this)" class="w-full text-sm border-gray-300 rounded-xl p-3.5 border bg-gray-50 focus:bg-white outline-none focus:ring-2 focus:ring-brand-500" placeholder="${esc(ph)}">${esc(c.strategy[k] || '')}</textarea>
            </div>`).join('')}</div>
          ${bbSectionHtml(c, icon)}
        </section>`).join('')}
        ${bbCustomSections(c)}</div>
      <aside class="space-y-6 xl:sticky xl:top-0" aria-label="Retroalimentación">
        <section class="bg-white rounded-3xl border border-gray-200 p-6">
          <h3 class="font-black text-gray-900 flex items-center gap-2"><i class="ph ph-lightbulb-filament text-amber-500 text-xl" aria-hidden="true"></i> Retroalimentación</h3>
          <p class="text-xs text-gray-500 mt-1 mb-4">Se revisa contra la parrilla y las respuestas del cliente.</p>
          <ul class="space-y-3">${tips.length ? tips.map(([k, t]) => `<li class="text-sm rounded-xl p-3 border ${k === 'warn' ? 'bg-amber-50 border-amber-200 text-amber-900' : k === 'ok' ? 'bg-green-50 border-green-200 text-green-900' : 'bg-gray-50 border-gray-200 text-gray-700'}">${t}</li>`).join('') : '<li class="text-sm text-gray-400 font-bold">Sin observaciones por ahora.</li>'}</ul>
        </section>
        ${missing.length ? `<section class="bg-white rounded-3xl border border-gray-200 p-6">
          <h3 class="font-black text-gray-900">Información que falta (${missing.length})</h3>
          <ul class="mt-3 space-y-2">${missing.map(([k, label]) => `<li><button onclick="document.getElementById('bf-${k}').focus()" class="text-left text-sm font-bold text-brand-700 hover:underline">${label}</button></li>`).join('')}</ul>
          <button onclick="copyBrandQuestions()" class="mt-4 w-full text-xs font-black bg-gray-100 hover:bg-gray-200 px-4 py-2.5 rounded-xl"><i class="ph ph-copy"></i> Copiar preguntas para WhatsApp</button>
        </section>` : ''}
        ${(c.briefLog || []).length ? `<section class="bg-white rounded-3xl border border-gray-200 p-6"><h3 class="font-black text-gray-900">Respuestas del cliente</h3><ul class="mt-3 space-y-2 text-sm">${c.briefLog.slice().reverse().slice(0, 6).map(b => `<li><strong>${esc(b.by)}</strong> respondió ${b.fields.length} dato(s) <span class="text-gray-400 text-xs">${ago(b.at)}</span></li>`).join('')}</ul></section>` : ''}
      </aside>
    </div>`}`;
}

// ---------------------------------------------------------------- vista Documento y PDF
function brandDocHtml(c, forPdf = false) {
  const st = c.strategy || {};
  const done = BRAND_FIELDS.filter(f => filled(st, f[0])).length;
  const avatar = typeof brandAvatar === 'function' ? brandAvatar(c) : '';
  const head = `<header data-pdf class="bg-gray-900 text-white rounded-3xl p-8 flex items-center gap-5">
      <span class="w-16 h-16 rounded-2xl bg-white/10 grid place-items-center text-2xl font-black overflow-hidden relative shrink-0">${esc(c.name.slice(0, 2).toUpperCase())}${avatar ? `<img src="${esc(avatar)}" alt="" class="absolute inset-0 w-full h-full object-cover" onerror="this.remove()">` : ''}</span>
      <div class="min-w-0"><p class="text-xs font-black uppercase tracking-widest text-violet-300">Núcleo de Marca</p><h2 class="text-3xl font-black leading-tight">${esc(c.name)}</h2>
        <p class="text-sm text-white/70 mt-1">Documento rector para el equipo · ${new Date().toLocaleDateString('es-MX', { day: 'numeric', month: 'long', year: 'numeric' })} · ${done} de ${BRAND_FIELDS.length} apartados completos</p></div></header>`;
  const section = (id, title, icon, fieldsHtml, blocksHtml, pending) => (fieldsHtml || blocksHtml || (!forPdf && pending.length)) ? `<section data-pdf class="bg-white rounded-3xl border border-gray-200 p-7" aria-labelledby="bd-${id}">
      <h3 id="bd-${id}" class="text-lg font-black text-gray-900 flex items-center gap-2 mb-4 pb-3 border-b"><i class="ph ph-${icon} text-violet-600 text-xl" aria-hidden="true"></i>${esc(title)}</h3>
      ${fieldsHtml ? `<dl class="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-5">${fieldsHtml}</dl>` : ''}
      ${blocksHtml ? `<div class="space-y-5 ${fieldsHtml ? 'mt-6' : ''}">${blocksHtml}</div>` : ''}
      ${!forPdf && pending.length ? `<p class="text-[11px] font-bold text-amber-700 mt-4"><i class="ph ph-hourglass"></i> Falta: ${pending.map(esc).join(', ')}</p>` : ''}
    </section>` : '';
  const blocksOf = (sec) => ((c.brandBlocks || {})[sec] || []).map(b => bbBlockView(b)).filter(Boolean).join('');
  const parts = BRAND_SECTIONS.map(([title, icon, fields]) => {
    const fl = fields.filter(f => filled(st, f[0]));
    const long = (k) => String(st[k] || '').length > 160 || String(st[k] || '').split('\n').length > 3;
    const fh = fl.map(([k, label]) => `<div class="${long(k) || fl.length === 1 ? 'md:col-span-2' : ''}"><dt class="text-[11px] font-black uppercase tracking-wide text-violet-700">${esc(label)}</dt><dd class="text-sm text-gray-800 whitespace-pre-wrap leading-relaxed mt-1">${esc(st[k])}</dd></div>`).join('');
    return section(icon, title, icon, fh, blocksOf(icon), fields.filter(f => !filled(st, f[0])).map(f => f[1]));
  });
  const custom = (c.brandSections || []).map(sx => section(sx.id, sx.title, 'bookmark-simple', '', blocksOf('x:' + sx.id), []));
  const body = [...parts, ...custom].join('');
  return `<div class="space-y-5" id="brand-doc">${head}${body || '<p class="text-center text-gray-400 font-bold p-10">Todavía no hay información. Cámbiate a <b>Editar</b> para llenarlo.</p>'}</div>`;
}

async function downloadBrandPdf(btn) {
  const c = getActiveClient(); if (!c || !window.PdfExport) return;
  // Se arma la vista Documento fuera de pantalla y cada sección va a la hoja sin cortarse
  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;left:-20000px;top:0;width:820px;background:#f8f9fb;padding:0';
  host.innerHTML = brandDocHtml(c, true);
  document.body.appendChild(host);
  if (btn) btn.setAttribute('aria-busy', 'true');
  // Cada sección va dentro de un marco: así conserva su propio fondo en la imagen del PDF
  const nodes = [...host.querySelectorAll('[data-pdf]')].map(el => { const w = document.createElement('div'); w.style.cssText = 'padding:4px 4px 28px;background:#f8f9fb'; el.replaceWith(w); w.appendChild(el); return w; });
  try { await PdfExport.blocks(nodes, { filename: `Núcleo de Marca - ${c.name}` }); }
  catch (e) { showToast('No se pudo crear el PDF: ' + e.message, 'red'); }
  finally { host.remove(); if (btn) btn.removeAttribute('aria-busy'); }
}

function brandInput(el) {
  const c = getActiveClient(); if (!c) return;
  c.strategy[el.dataset.k] = el.value;
  const st = document.getElementById('brand-save'); if (st) st.textContent = 'Guardando…';
  clearTimeout(brandSaveTimer);
  brandSaveTimer = setTimeout(() => { saveState(); if (st) st.textContent = '✓ Guardado'; }, 600);
}

async function askBrandInfo() {
  const c = getActiveClient();
  try {
    const share = await createShare('brief', {}, 'Información de marca', 30);
    showShareModal({ title: 'Pedir información al cliente', share, message: `Hola, para crear mejor contenido para ${c.name} nos ayudaría que respondas unas preguntas sobre tu marca (puedes hacerlo poco a poco):`, note: 'El cliente verá solo las preguntas pendientes. Lo que responda se agrega aquí automáticamente y te llega una notificación.' });
  } catch (e) { showToast(e.message, 'red'); }
}

function copyBrandQuestions() {
  const c = getActiveClient();
  const missing = BRAND_FIELDS.filter(f => !filled(c.strategy, f[0]));
  const text = `Hola, para preparar el contenido de ${c.name} nos faltan estos datos:\n\n` + missing.map(([, label, help], i) => `${i + 1}. ${label}: ${help}`).join('\n');
  copyText(text); showToast('Preguntas copiadas', 'green');
}
