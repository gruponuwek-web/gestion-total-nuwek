/* ================== CONCILIACIÓN BANCARIA · modal de Finanzas ==================
   Cruza un movimiento bancario con el comprobante XML del CFDI 4.0 que se suba:
   - extrae folio, UUID, serie, método PPD/PUE, emisor, receptor, fecha, concepto,
     total, subtotal e IVA (con el parser de Cobranza: cobParseXml)
   - muestra en qué apartado encaja: proyecto (cliente/proyecto, PPD o PUE),
     gasto diario, o sin registro interno vinculado
   - calcula en vivo diferencia (banco − aplicado, 2 decimales) y saldo insoluto
   - al confirmar con un registro real: aplica el abono a la obligación o anota
     la conciliación en el gasto, y la deja en la bitácora */
let conc = null, concMov = null, concHist = [];

function concLocalRead(){ try{ return JSON.parse(localStorage.getItem('nuwekConciliaciones')||'null'); }catch(_){ return null; } }
function concLocalSet(){ try{ localStorage.setItem('nuwekConciliaciones',JSON.stringify(concHist)); }catch(_){} }
async function concHistLoad(){
  try{
    if(typeof dbLoadConciliaciones==='function'){
      const r=await dbLoadConciliaciones();
      if(Array.isArray(r)) concHist=r;
      else { const l=concLocalRead(); if(Array.isArray(l)) concHist=l; }
    } else { const l=concLocalRead(); if(Array.isArray(l)) concHist=l; }
  }catch(_){}
}
/* guarda la conciliación en el historial (base o este navegador) */
async function concSave(banco, aplicado, dif, estado){
  const m=conc.match||{}, mov=concMov||{};
  const rec={ id:'con_'+Date.now().toString(36)+Math.random().toString(36).slice(2,5), fecha:mov.fecha||todayISO(),
    cuentaId:conc.cuentaId||'', cuentaLabel:conc.cuentaLabel||'', referencia:'SPEI '+(mov.clave||''), uuid:(conc.xml&&conc.xml.uuid)||'',
    folio:((conc.xml&&conc.xml.serie)||'')+' '+((conc.xml&&conc.xml.folio)||''), montoBanco:banco, montoSistema:aplicado, diferencia:dif,
    estado, tipoDoc:m.tipo||'sin', docId:m.id||'', notas:conc.notas||'', cep:conc.adjunto||'', por:currentUser, ts:new Date().toISOString() };
  const partida={ id:'cp_'+Date.now().toString(36)+Math.random().toString(36).slice(2,5), conciliacionId:rec.id, tipo:rec.tipoDoc, refId:rec.docId, uuid:rec.uuid, folio:rec.folio,
    importeEsperado:concRound(conc.xml?+conc.xml.total||0:0), importeAplicado:aplicado, saldoInsoluto:Math.max(0,concRound((conc.xml?+conc.xml.total||0:0)-aplicado)) };
  concHist=[rec].concat(concHist).slice(0,200);
  concLocalSet();
  if(typeof dbSaveConciliacion==='function'){
    const ok=await dbSaveConciliacion(rec,partida);
    if(!ok&&typeof shareToast==='function') shareToast('⚠ Conciliación guardada solo en este navegador (sin tablas en la base).');
  }
}
function concHistHtml(){
  const est=s=>s==='cuadrada'?['ok','Cuadrada']:s==='parcial'?['warn','Parcial']:s==='aclaracion'?['bad','Aclaración']:['warn','Diferencia'];
  if(!concHist.length) return `<details class="conciliacion-hist"><summary>📚 Historial de conciliaciones</summary><div class="conciliacion-hint">Aún no hay conciliaciones registradas.</div></details>`;
  return `<details class="conciliacion-hist"><summary>📚 Historial de conciliaciones (${concHist.length})</summary>
    <table class="conciliacion-htbl"><thead><tr><th>Fecha</th><th>Cuenta</th><th>Referencia</th><th class="num">Banco</th><th class="num">Sistema</th><th class="num">Diferencia</th><th>Estado</th></tr></thead><tbody>
    ${concHist.slice(0,8).map(h=>{ const e=est(h.estado); return `<tr><td>${cFechaCorta(h.fecha)}</td><td>${cE(h.cuentaLabel||'—')}</td><td>${cE(h.referencia||'')}</td><td class="num">${cMoney(h.montoBanco)}</td><td class="num">${cMoney(h.montoSistema)}</td><td class="num">${cMoney(h.diferencia)}</td><td><span class="conciliacion-badge ${e[0]}">${e[1]}</span></td></tr>`; }).join('')}
    </tbody></table></details>`;
}

function concRound(n){ return Math.round((+n || 0) * 100) / 100; }
/* cuentas y tarjetas ya registradas en Bancos */
function concCuentas(){
  const out = [];
  try{
    const d = (typeof cobBankDataGet === 'function') ? cobBankDataGet() : { bancos:[], cuentas:[], tarjetas:[] };
    (d.cuentas || []).forEach(c => {
      const b = (d.bancos || []).find(x => x.id === c.bankId) || {};
      const fin = String(c.numero || c.clabe || '').slice(-4);
      out.push({ id:c.id, label:[b.name || 'Banco', c.titular || '', fin ? '•••• ' + fin : ''].filter(Boolean).join(' · ') });
    });
    (d.tarjetas || []).forEach(t => out.push({ id:t.id, label:[t.marca || 'Tarjeta', t.last4 ? '•••• ' + t.last4 : '', t.tipo || ''].filter(Boolean).join(' · ') }));
  }catch(_){}
  return out;
}
function concMovDemo(){
  const cuentas = concCuentas();
  const cuenta = cuentas.length ? cuentas[0] : { id:'', label:'Sin cuentas registradas en Bancos' };
  return { cuentaId:cuenta.id, cuenta:cuenta.label, fecha:todayISO(), hora:new Date().toTimeString().slice(0,5),
    tipo:'Abono / Ingreso (SPEI)', importe:23500, clave:'202612180012345678901',
    concepto:'ABONO SPEI FACT 1042 NUWEK S.A. DE C.V.', cep:'CEP_SPEI_20261218.pdf' };
}
function concSetCuenta(id){
  if (!conc) return;
  const c = concCuentas().find(x => x.id === id) || null;
  conc.cuentaId = id; conc.cuentaLabel = c ? c.label : '';
  /* sin render: el <select> ya muestra la opción elegida y así no parpadea la ventana */
}
/* fecha/hora legible de un XML: 2026-12-21T09:45:00 → 21 dic · 09:45 */
function concFecha(s){
  const d = cDate(String(s || '').slice(0,10));
  if (!d) return '—';
  const t = /T(\d\d:\d\d)/.exec(String(s || ''));
  return cFechaCorta(String(s).slice(0,10)) + (t ? ' · ' + t[1] : '');
}
/* a qué registro interno corresponde el UUID del XML */
function concMatch(uuid){
  const u = String(uuid || '').toUpperCase(); if (!u) return null;
  try{
    const row = cRows().find(r => r.x.factura && String(r.x.factura.uuid || '').toUpperCase() === u);
    if (row) return { tipo:'pago', id:row.x.id, cliente:row.c.name, proyecto:row.p.name,
      metodo:String(row.x.factura.metodoPago || row.c.metodoPago || '').toUpperCase(), esperado:+row.x.amount || 0, saldo:cSaldo(row.x) };
  }catch(_){}
  const g = gasAll().find(z => String(z.uuid || '').toUpperCase() === u);
  if (g) return { tipo:'gasto', id:g.id, concepto:g.concepto || 'Gasto', metodo:'', esperado:+g.monto || 0, saldo:0 };
  return null;
}
function concXmlSet(d, name, warnings){
  if (!conc) return;
  conc.xml = d || null; conc.xmlName = name || ''; conc.xmlWarn = warnings || []; conc.xmlErr = [];
  const m = d ? concMatch(d.uuid) : null;
  conc.match = m;
  const esperado = d ? (+d.total || (m ? m.esperado : 0)) : 0;
  conc.aplicado = concRound(Math.min(+concMov.importe || 0, esperado || +concMov.importe || 0));
}
function concXmlFile(input){
  const f = input && input.files && input.files[0]; if (!f || !conc) return;
  const rd = new FileReader();
  rd.onload = () => {
    if (!conc) return;
    const txt = String(rd.result || '');
    if (!/\.xml$/i.test(f.name)){ conc.adjunto = f.name; render(); return; }
    let res;
    try{ res = cobParseXml(txt, null); }catch(e){ res = { errors:[e.message || 'No se pudo leer el XML.'], warnings:[], d:{} }; }
    conc.adjunto = f.name;
    if (res.errors && res.errors.length){ conc.xml = res.d || null; conc.xmlName = f.name; conc.xmlErr = res.errors; conc.xmlWarn = res.warnings || []; conc.match = null; }
    else concXmlSet(res.d, f.name, res.warnings);
    render();
  };
  rd.readAsText(f, 'UTF-8');
}
function concXmlDemo(){
  if (!conc) return;
  const d = { version:'4.0', tipo:'I', uuid:'8F2A3B4C-1D2E-4F6A-9BBC-7D6E5F4A3B2C', folio:'1042', serie:'F', noCertificado:'00001000000504485028',
    metodoPago:'PUE', formaPago:'03', fecha:'2026-12-21T09:45:00', moneda:'MXN',
    nombreEmisor:'NUWEK S.A. DE C.V.', rfcEmisor:'NUW150320A12', nombreReceptor:'CLIENTE EJEMPLO S.A. DE C.V.', rfcReceptor:'CEJ80421X1',
    subtotal:20258.62, iva:3241.38, total:23500 };
  conc.xml = d; conc.xmlName = 'F-1042.xml (ejemplo)'; conc.xmlErr = []; conc.xmlWarn = []; conc.match = { tipo:'demo', metodo:'PUE' };
  conc.aplicado = concRound(+concMov.importe || 0);
  conc.notas = conc.notas || 'XML extraído y conciliado exitosamente contra SPEI BBVA.';
  render();
}
function cobOpenConciliacion(){
  if (typeof cobCan === 'function' && !cobCan('ver')) return;
  const abrir = () => {
    if (conc) return;   // ya abierto (la carga de cuentas pudo llegar después)
    concMov = concMovDemo();
    conc = { cuentaId:concMov.cuentaId, cuentaLabel:concMov.cuenta, xml:null, xmlName:'', xmlErr:[], xmlWarn:[], match:null, aplicado:0, notas:'', adjunto:'', aclaracion:false };
    cobModal = { kind:'conciliacion' };
    render();
    concHistLoad().then(()=>{ if(conc) render(); });   // historial de conciliaciones anteriores
  };
  /* las cuentas se cargan ANTES de abrir, con límite de espera: el modal nunca se repinta al aparecer */
  try{
    if (typeof cobBankLoad === 'function' && cobBankData === null){ cobBankLoad().then(abrir).catch(abrir); setTimeout(abrir,1200); }
    else abrir();
  }catch(_){ abrir(); }
}
function concClose(){ conc = null; cobModal = null; render(); }
function concNotas(v){ if (conc) conc.notas = String(v || ''); }
function concFile(input){
  const f = input && input.files && input.files[0]; if (!f || !conc) return;
  conc.adjunto = f.name; render();
}
function concVerCep(){
  if (conc && conc.adjunto) shareToast('Comprobante adjunto: ' + conc.adjunto);
  else shareToast('El CEP es de ejemplo: adjunta el archivo real con «📎 Adjuntar comprobante / XML».');
}
/* cálculo en vivo: diferencia, saldo insoluto, badge y resumen */
function concCalc(){
  if (!conc) return;
  const inp = document.getElementById('conc-aplicado'); if (inp) conc.aplicado = Math.max(0, +inp.value || 0);
  const banco = concRound(concMov ? concMov.importe : 0), aplicado = concRound(conc.aplicado);
  const esperado = concRound(conc.xml ? (+conc.xml.total || 0) : 0);
  const dif = concRound(banco - aplicado), saldo = Math.max(0, concRound(esperado - aplicado)), ok = Math.abs(dif) < 0.005;
  const set = (id, h) => { const el = document.getElementById(id); if (el) el.innerHTML = h; };
  const cls = (id, c) => { const el = document.getElementById(id); if (el) el.className = c; };
  const difbox = document.getElementById('conc-difbox');
  if (difbox){ difbox.className = 'conciliacion-dif ' + (ok ? 'ok' : 'bad'); difbox.innerHTML = `<b id="conc-dif">${(dif < 0 ? '−' : '') + cMoney(Math.abs(dif))}</b> MXN ${ok ? '(Cuadrado ✓)' : ''}`; }
  set('conc-badge', ok ? 'Listo para conciliar ✓' : (dif > 0 ? 'Diferencia: sobra en banco' : 'Diferencia: falta por cubrir'));
  cls('conc-badge', 'conciliacion-badge ' + (ok ? 'ok' : (dif > 0 ? 'warn' : 'bad')));
  set('conc-sumbank', cMoney(banco));
  set('conc-sumsys', cMoney(aplicado));
  const met = conc.xml ? String(conc.xml.metodoPago || '').toUpperCase() : '';
  set('conc-sub', ok
    ? (saldo <= 0.5 ? 'CFDI liquidado en su totalidad · No requiere Complemento de Pago (PUE)'
                    : 'Pago parcial de ' + cMoney(aplicado) + ' · requiere Complemento de Pago (PPD)')
    : (dif > 0 ? 'Sobra ' + cMoney(dif) + ' en el banco: revisa comisión bancaria o redondeo'
               : 'Falta cubrir ' + cMoney(-dif) + ' · pago parcial: emite Complemento de Pago') + (saldo > 0.5 ? ' · saldo del documento ' + cMoney(saldo) : '') + (met ? ' · XML ' + met : ''));
  set('conc-sumbadge', ok ? 'Coincidencia exacta' : 'Revisar diferencia');
  cls('conc-sumbadge', 'conciliacion-sumbadge ' + (ok ? 'ok' : 'bad'));
  set('conc-saldo', cMoney(saldo));
  const btn = document.getElementById('conc-confirm'); if (btn) btn.disabled = !conc.xml || (conc.xmlErr || []).length > 0;
}
function concAclaracion(){
  if (!conc) return;
  const banco = concRound(concMov ? concMov.importe : 0), aplicado = concRound(conc.aplicado || 0), dif = concRound(banco - aplicado);
  try{ if (typeof cobAudit === 'function') cobAudit('Marcó movimiento para aclaración', (concMov ? concMov.clave : '') + (conc.xml ? ' · UUID ' + conc.xml.uuid : ''), {}); }catch(_){}
  concSave(banco, aplicado, dif, 'aclaracion');
  concClose(); shareToast('🚩 Movimiento marcado para aclaración (quedó en la bitácora y el historial).');
}
async function concConfirm(){
  if (!conc || !conc.xml){ alert('Sube el comprobante XML del CFDI para conciliar.'); return; }
  if ((conc.xmlErr || []).length){ alert('El XML tiene errores: corrige el comprobante antes de conciliar.'); return; }
  const banco = concRound(concMov.importe), aplicado = concRound(conc.aplicado), dif = concRound(banco - aplicado);
  if (!(aplicado > 0)){ alert('El monto aplicado debe ser mayor a cero.'); return; }
  if (Math.abs(dif) >= 0.005 && !confirm('Hay una diferencia de ' + cMoney(Math.abs(dif)) + ' MXN entre el banco y el sistema.\n\n¿Conciliar de todos modos?')) return;
  const fecha = concMov.fecha || todayISO(), ref = 'SPEI ' + concMov.clave, m = conc.match || { tipo:'sin' };
  try{
    if (m.tipo === 'pago'){
      const r = cRowOf(m.id); if (!r) throw new Error('La obligación ya no existe.');
      const x = r.x;
      const abonos = (x.abonos || []).concat([{ id:'ab_'+Date.now().toString(36)+Math.random().toString(36).slice(2,5), fecha, monto:aplicado, formaPago:'03', referencia:ref,
        nota:'Conciliación bancaria' + (conc.notas ? ' · ' + conc.notas : ''), por:currentUser, ts:new Date().toISOString() }]);
      const nuevoAb = abonos.reduce((n, a) => n + (+a.monto || 0), 0);
      const patch = { abonos, cobro:{ monto:nuevoAb, fecha },
        estado: nuevoAb >= (+x.amount || 0) - 0.5 ? 'cobrado' : 'parcial',
        nota:[x.nota, 'Conciliado banco ' + cMoney(banco) + (conc.cuentaLabel ? ' (' + conc.cuentaLabel + ')' : '') + ' · ' + ref + (Math.abs(dif) >= 0.005 ? ' · diferencia ' + cMoney(dif) : '')].filter(Boolean).join(' · ') };
      /* solo se marca como conciliado cuando cuadra exactamente: con diferencia queda pendiente */
      if (Math.abs(dif) < 0.005) patch.conciliadoFecha = new Date().toISOString();
      patch.paid = patch.estado === 'cobrado'; if (patch.paid) patch.paidDate = fecha;
      store.updatePayment(x.id, patch);
      if (typeof cobAudit === 'function') cobAudit('Concilió movimiento bancario', r.c.name + ' · ' + ref + ' · banco ' + cMoney(banco) + ' · aplicado ' + cMoney(aplicado) + (Math.abs(dif) >= 0.005 ? ' · diferencia ' + cMoney(dif) : ''), { projectId:r.p.id, clientId:r.c.id });
    } else if (m.tipo === 'gasto'){
      const g = gasAll().find(z => z.id === m.id); if (!g) throw new Error('El gasto ya no existe.');
      g.referencia = g.referencia || ref;
      g.nota = [g.nota, 'Conciliado banco ' + cMoney(banco) + (conc.cuentaLabel ? ' (' + conc.cuentaLabel + ')' : '') + ' · ' + ref + (Math.abs(dif) >= 0.005 ? ' · diferencia ' + cMoney(dif) : '')].filter(Boolean).join(' · ');
      if (typeof gasLocalSet === 'function') gasLocalSet();
      if (typeof dbSaveGasto === 'function') dbSaveGasto(g);
      if (typeof cobAudit === 'function') cobAudit('Concilió gasto con banco', g.concepto + ' · ' + ref + ' · banco ' + cMoney(banco) + ' · aplicado ' + cMoney(aplicado), {});
    } else {
      if (typeof cobAudit === 'function') cobAudit('Conciliación de ejemplo', (concMov.cuenta || '') + ' · ' + ref + ' · ' + cMoney(banco), {});
      await concSave(banco, aplicado, dif, Math.abs(dif) < 0.005 ? 'cuadrada' : 'diferencia');
      concClose(); shareToast('🧪 Conciliación de ejemplo completada (' + cMoney(banco) + '). Sin registro interno que modificar.'); return;
    }
    await concSave(banco, aplicado, dif, Math.abs(dif) < 0.005 ? ((conc.xml && +conc.xml.total - aplicado > 0.5) ? 'parcial' : 'cuadrada') : 'diferencia');
    concClose();
    shareToast('✓ Conciliación registrada · ' + cMoney(aplicado) + (Math.abs(dif) >= 0.005 ? ' (diferencia ' + cMoney(dif) + ')' : ''));
  }catch(e){ alert('No se pudo conciliar: ' + (e.message || e)); }
}
/* una fila etiqueta → valor */
function concField(k, v, cls){
  return `<div class="conciliacion-f${cls ? ' ' + cls : ''}"><span>${k}</span><div>${v}</div></div>`;
}
function concOrigenHtml(){
  const m = conc.match || null;
  if (!m) return `<div class="conciliacion-origen sin"><b>Sin registro interno vinculado</b><span>El XML no coincide con ninguna factura de proyecto ni gasto. Se concilia solo como comprobante.</span></div>`;
  if (m.tipo === 'pago'){
    const met = String(m.metodo || '').toUpperCase();
    return `<div class="conciliacion-origen"><b>Proyecto · ${cE(m.cliente)} · ${cE(m.proyecto)}</b>${met ? `<span class="conciliacion-met ${met === 'PPD' ? 'ppd' : 'pue'}">${met} · ${met === 'PPD' ? 'Pago en parcialidades' : 'Pago en una sola exhibición'}</span>` : ''}<span>Importe esperado de la obligación: ${cMoney(m.esperado)} · saldo ${cMoney(m.saldo)}</span></div>`;
  }
  if (m.tipo === 'gasto') return `<div class="conciliacion-origen gasto"><b>Gasto diario · ${cE(m.concepto)}</b><span>Se anotará la conciliación en el gasto (${cMoney(m.esperado)}).</span></div>`;
  return `<div class="conciliacion-origen demo"><b>Comprobante de ejemplo</b><span>Datos ficticios para probar el diseño; no modifica registros.</span></div>`;
}
/* vista del modal */
function conciliacionModal(){
  if (!conc) return '';
  const xml = conc.xml;
  const banco = concRound(concMov.importe), aplicado = concRound(conc.aplicado), dif = concRound(banco - aplicado);
  const esperado = concRound(xml ? (+xml.total || 0) : 0), saldo = Math.max(0, concRound(esperado - aplicado)), ok = Math.abs(dif) < 0.005;
  const cuentas = concCuentas();
  const met = xml ? String(xml.metodoPago || '').toUpperCase() : '';
  return `<div class="conciliacion-head">
      <h3>⇄ Conciliar movimiento</h3>
      <span id="conc-badge" class="conciliacion-badge ${ok ? 'ok' : (dif > 0 ? 'warn' : 'bad')}">${ok ? 'Listo para conciliar ✓' : (dif > 0 ? 'Diferencia: sobra en banco' : 'Diferencia: falta por cubrir')}</span>
      <button class="x" onclick="concClose()" title="Cerrar">×</button>
    </div>
    <div class="conciliacion-body">
      <section class="conciliacion-col">
        <h4>Movimiento bancario (real)</h4>
        <div class="cob-field" style="margin-bottom:10px"><label>Cuenta</label>
          <select onchange="concSetCuenta(this.value)" ${cuentas.length ? '' : 'disabled'}>
            ${cuentas.length ? cuentas.map(c => `<option value="${c.id}" ${(conc.cuentaId || (concMov && concMov.cuentaId)) === c.id ? 'selected' : ''}>${cE(c.label)}</option>`).join('') : '<option>Sin cuentas registradas</option>'}
          </select>
          ${cuentas.length ? '' : '<div class="conciliacion-hint">Registra cuentas o tarjetas en el apartado Bancos para elegirlas aquí.</div>'}
        </div>
        ${concField('Fecha / hora', cFechaCorta(concMov.fecha) + ' · ' + cE(concMov.hora))}
        ${concField('Tipo', cE(concMov.tipo))}
        ${concField('Importe', `<span class="conciliacion-imp">${cMoney(banco)} MXN</span>`)}
        ${concField('Clave SPEI', `<span class="conciliacion-mono">${cE(concMov.clave)}</span>`)}
        ${concField('Concepto banco', cE(concMov.concepto))}
        <div class="conciliacion-ev"><b>Evidencia / CEP</b>
          <span class="conciliacion-chip">📄 ${cE(conc.adjunto || conc.cep || concMov.cep || 'sin archivo')}</span>
          <a class="conciliacion-link" onclick="concVerCep()">Ver comprobante CEP</a>
        </div>
      </section>
      <section class="conciliacion-col">
        <h4>Registro interno / Comprobante SAT (CFDI 4.0)</h4>
        <div class="conciliacion-xmlbar">
          <span class="conciliacion-chip">🧾 ${xml ? cE(conc.xmlName || 'XML cargado') : 'Sin comprobante XML'}</span>
          <a class="conciliacion-link" onclick="concXmlDemo()">Probar con XML de ejemplo</a>
        </div>
        ${(conc.xmlErr || []).length ? `<div class="conciliacion-xmlerr">⚠ ${conc.xmlErr.map(cE).join('<br>⚠ ')}</div>` : ''}
        ${(conc.xmlWarn || []).length ? `<div class="conciliacion-hint">Avisos: ${conc.xmlWarn.map(cE).join(' · ')}</div>` : ''}
        ${xml ? `
        ${concField('Folio', cE((xml.serie || '') + ' ' + (xml.folio || '')).trim() || '—')}
        ${concField('Factura (UUID)', `<span class="conciliacion-mono">${cE(xml.uuid || '—')}</span>`)}
        ${concField('No. certificado SAT', `<span class="conciliacion-mono">${cE(xml.noCertificado || '—')}</span>`)}
        ${concField('Método de pago', met ? `${met} · ${met === 'PPD' ? 'Pago en parcialidades o diferido' : met === 'PUE' ? 'Pago en una sola exhibición' : ''}` : '—')}
        ${concField('Emisor', `${cE(xml.nombreEmisor || '—')}<div class="conciliacion-subf">${cE(xml.rfcEmisor || '')}</div>`)}
        ${concField('Receptor', `${cE(xml.nombreReceptor || '—')}<div class="conciliacion-subf">${cE(xml.rfcReceptor || '')}</div>`)}
        ${concField('Fecha de emisión', concFecha(xml.fecha))}
        ${concField('Concepto', cE((xml.conceptos || xml.concepto || 'Servicios de consultoría y gestión digital')))}
        ${concField('Importe total CFDI', `<b>${cMoney(xml.total)} MXN</b>`)}
        ${concField('Subtotal / IVA', `Subtotal: ${cMoney(xml.subtotal)} | IVA 16%: ${cMoney(xml.iva)}`)}
        ${concOrigenHtml()}
        ${concField('Importe esperado', cMoney(esperado) + ' MXN')}
        <div class="cob-field" style="margin:8px 0 0"><label>Monto aplicado</label><input id="conc-aplicado" type="number" min="0" step="0.01" value="${aplicado}" oninput="concCalc()"></div>
        ${concField('Saldo insoluto', `<span id="conc-saldo">${cMoney(saldo)}</span> MXN`)}
        <div class="cob-field" style="margin:8px 0 0"><label>Notas / observaciones (auditoría)</label>
          <textarea id="conc-notes" rows="2" oninput="concNotas(this.value)" placeholder="Ej. XML extraído y conciliado contra SPEI…">${cE(conc.notas || '')}</textarea></div>
        ` : `<div class="conciliacion-empty">Sube el XML del CFDI con «📎 Adjuntar comprobante / XML» y aquí se llenan solos folio, UUID, emisor, receptor, método PPD/PUE, importe, subtotal e IVA.</div>`}
      </section>
    </div>
    ${concHistHtml()}
    <div class="conciliacion-summary">
      <span>Banco: <b id="conc-sumbank">${cMoney(banco)}</b> — Sistema: <b id="conc-sumsys">${cMoney(aplicado)}</b> | Diferencia:</span>
      <span id="conc-difbox" class="conciliacion-dif ${ok ? 'ok' : 'bad'}"><b id="conc-dif">${(dif < 0 ? '−' : '') + cMoney(Math.abs(dif))}</b> MXN ${ok ? '(Cuadrado ✓)' : ''}</span>
      <span id="conc-sumbadge" class="conciliacion-sumbadge ${ok ? 'ok' : 'bad'}">${ok ? 'Coincidencia exacta' : 'Revisar diferencia'}</span>
      <div class="conciliacion-sum-sub" id="conc-sub">${ok ? (saldo <= 0.5 ? 'CFDI liquidado en su totalidad · No requiere Complemento de Pago (PUE)' : 'Pago parcial · requiere Complemento de Pago (PPD)') : (dif > 0 ? 'Sobra ' + cMoney(dif) + ' en el banco: revisa comisión bancaria o redondeo' : 'Falta cubrir ' + cMoney(-dif) + ' · pago parcial: emite Complemento de Pago') + (saldo > 0.5 ? ' · saldo del documento ' + cMoney(saldo) : '')}</div>
    </div>
    <div class="conciliacion-foot">
      <button class="cob-btn ghost sm" onclick="concAclaracion()">🚩 Marcar para aclaración</button>
      <input type="file" id="conc-file" accept=".pdf,.jpg,.jpeg,.png,.xml" style="display:none" onchange="concXmlFile(this)">
      <button class="cob-btn ghost sm" onclick="document.getElementById('conc-file').click()">📎 Adjuntar comprobante / XML</button>
      ${conc.adjunto ? `<span class="conciliacion-chip">📎 ${cE(conc.adjunto)}</span>` : ''}
      <div class="right">
        <button class="cob-btn ghost" onclick="concClose()">Cancelar</button>
        <button class="cob-btn" id="conc-confirm" onclick="concConfirm()" ${(!xml || (conc.xmlErr || []).length) ? 'disabled' : ''}>Confirmar conciliación</button>
      </div>
    </div>`;
}
