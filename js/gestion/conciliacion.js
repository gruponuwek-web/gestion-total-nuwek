/* ================== CONCILIACIÓN BANCARIA · modal de Finanzas ==================
   Cruza un movimiento bancario (real o de ejemplo) con un registro interno:
   - Factura emitida CFDI 4.0 (obligaciones de Cobranza con UUID)
   - Factura de proveedor / Gasto diario (gastos con UUID)
   Calcula en vivo: diferencia (banco − aplicado, 2 decimales) y saldo insoluto.
   Si no hay documentos reales todavía, usa datos de ejemplo realistas.
   Al confirmar con un documento real: aplica el abono a la obligación o anota
   la conciliación en el gasto, y la deja en la bitácora. */
let conc = null, concMov = null;

function concRound(n){ return Math.round((+n || 0) * 100) / 100; }
function concMovDemo(){
  let cuenta = 'BBVA Negocios · •••• 4829';
  try{
    const d = (typeof cobBankDataGet === 'function') ? cobBankDataGet() : null;
    const c = ((d && d.cuentas) || [])[0];
    if (c){
      const b = ((d.bancos) || []).find(x => x.id === c.bankId) || {};
      const fin = String(c.numero || c.clabe || '').slice(-4);
      cuenta = [b.name || 'Banco', c.titular || '', fin ? '•••• ' + fin : ''].filter(Boolean).join(' · ');
    }
  }catch(_){}
  return { cuenta, fecha: todayISO(), hora: new Date().toTimeString().slice(0,5), tipo:'Abono / Ingreso (SPEI)',
    importe: 23500, clave:'202612180012345678901', concepto:'ABONO SPEI FACT 1042 NUWEK S.A. DE C.V.', cep:'CEP_SPEI_20261218.pdf' };
}
function concDemoDocs(){
  return [
    { id:'__d1', type:'demo', label:'Folio F-1042 · CLIENTE EJEMPLO S.A. DE C.V.', uuid:'8F2A3B4C-1D2E-4F6A-9BBC-7D6E5F4A3B2C', esperado:23500, saldo:23500 },
    { id:'__d2', type:'demo', label:'Folio F-1043 · OTRO CLIENTE S.A.', uuid:'A1B2C3D4-E5F6-4A7B-8C9D-0E1F2A3B4C5D', esperado:12000, saldo:12000 }
  ];
}
/* documentos internos según el tipo elegido (reales si existen; si no, ejemplo) */
function concDocs(kind){
  const k = kind || (conc && conc.kind) || 'cfdi';
  let out = [];
  try{
    if (k === 'cfdi'){
      out = cRows().filter(r => r.x.factura && r.x.factura.uuid).map(r => {
        const f = r.x.factura, saldo = cSaldo(r.x);
        return { id: r.x.id, type:'pago', label:'Folio '+ (f.folio || f.serie || String(f.uuid).slice(0,8)) +' · '+ r.c.name,
          uuid: f.uuid, esperado: +r.x.amount || 0, saldo };
      });
    } else if (k === 'proveedor'){
      out = gasAll().filter(g => g.comprobante === 'cfdi' && g.uuid).map(g => ({ id:g.id, type:'gasto',
        label:(g.concepto || 'Gasto') + ' · ' + cFechaCorta(g.fecha), uuid:g.uuid, esperado:+g.monto || 0, saldo:Math.max(0, +g.monto || 0) }));
    } else {
      out = gasAll().map(g => ({ id:g.id, type:'gasto', label:(g.concepto || 'Gasto') + ' · ' + cMoney(g.monto) + ' · ' + cFechaCorta(g.fecha),
        uuid:g.uuid || '', esperado:+g.monto || 0, saldo:Math.max(0, +g.monto || 0) }));
    }
  }catch(_){ out = []; }
  return out.length ? out : concDemoDocs();
}
function concDoc(){
  const ds = concDocs(conc ? conc.kind : 'cfdi');
  return ds.find(d => d.id === conc.docId) || ds[0] || null;
}
function concAplicadoSugerido(d){
  const banco = concMov ? +concMov.importe || 0 : 0;
  const saldo = d ? (+d.saldo || +d.esperado || 0) : 0;
  return concRound(Math.min(banco, saldo || banco));
}
function cobOpenConciliacion(){
  if (typeof cobCan === 'function' && !cobCan('ver')){ return; }
  concMov = concMovDemo();
  const d = concDocs('cfdi')[0] || null;
  conc = { kind:'cfdi', docId:d ? d.id : '', aplicado:concAplicadoSugerido(d), notas:'', cep:concMov.cep, adjunto:'', aclaracion:false };
  cobModal = { kind:'conciliacion' };
  render();
}
function concClose(){ conc = null; cobModal = null; render(); }
function concPickKind(k){
  if (!conc) return;
  conc.kind = k || 'cfdi';
  const d = concDocs(conc.kind)[0] || null;
  conc.docId = d ? d.id : '';
  conc.aplicado = concAplicadoSugerido(d);
  render();
}
function concPickDoc(id){
  if (!conc) return;
  conc.docId = id;
  conc.aplicado = concAplicadoSugerido(concDoc());
  render();
}
function concNotas(v){ if (conc) conc.notas = String(v || ''); }
function concFile(input){
  const f = input && input.files && input.files[0]; if (!f || !conc) return;
  conc.adjunto = f.name;
  render();
}
function concVerCep(){
  if (conc && conc.adjunto) shareToast('Comprobante adjunto: ' + conc.adjunto);
  else shareToast('El CEP es de ejemplo: adjunta el archivo real con «📎 Adjuntar comprobante».');
}
/* cálculo en vivo: diferencia, saldo insoluto, badge y resumen con su explicación */
function concCalc(){
  if (!conc) return;
  const inp = document.getElementById('conc-aplicado'); if (inp) conc.aplicado = Math.max(0, +inp.value || 0);
  const d = concDoc();
  const banco = concRound(concMov ? concMov.importe : 0), aplicado = concRound(conc.aplicado);
  const dif = concRound(banco - aplicado), esperado = concRound(d ? d.esperado : 0);
  const saldo = Math.max(0, concRound(esperado - aplicado)), ok = Math.abs(dif) < 0.005;
  const set = (id, h) => { const el = document.getElementById(id); if (el) el.innerHTML = h; };
  const cls = (id, c) => { const el = document.getElementById(id); if (el) el.className = c; };
  const difbox = document.getElementById('conc-difbox');
  if (difbox){ difbox.className = 'conciliacion-dif ' + (ok ? 'ok' : 'bad'); difbox.innerHTML = `<b id="conc-dif">${(dif < 0 ? '−' : '') + cMoney(Math.abs(dif))}</b> MXN ${ok ? '(Cuadrado ✓)' : ''}`; }
  set('conc-badge', ok ? 'Listo para conciliar ✓' : (dif > 0 ? 'Diferencia: sobra en banco' : 'Diferencia: falta por cubrir'));
  cls('conc-badge', 'conciliacion-badge ' + (ok ? 'ok' : (dif > 0 ? 'warn' : 'bad')));
  set('conc-sumbank', cMoney(banco));
  set('conc-sumsys', cMoney(aplicado));
  set('conc-sub', ok
    ? (saldo <= 0.5 ? 'CFDI liquidado en su totalidad · No requiere Complemento de Pago (PUE)'
                    : 'Pago parcial de ' + cMoney(aplicado) + ' · requiere Complemento de Pago (PPD)')
    : (dif > 0 ? 'Sobra ' + cMoney(dif) + ' en el banco: revisa comisión bancaria o redondeo'
               : 'Falta cubrir ' + cMoney(-dif) + ' · pago parcial: emite Complemento de Pago') + (saldo > 0.5 ? ' · saldo del documento ' + cMoney(saldo) + ' (PPD)' : ''));
  set('conc-sumbadge', ok ? 'Coincidencia exacta' : 'Revisar diferencia');
  cls('conc-sumbadge', 'conciliacion-sumbadge ' + (ok ? 'ok' : 'bad'));
  set('conc-saldo', cMoney(saldo));
  const btn = document.getElementById('conc-confirm'); if (btn) btn.disabled = !d;
}
function concAclaracion(){
  if (!conc) return;
  try{ if (typeof cobAudit === 'function'){ const d = concDoc(); cobAudit('Marcó movimiento para aclaración', (concMov ? concMov.clave : '') + (d ? ' · ' + d.label : ''), {}); } }catch(_){}
  concClose(); shareToast('🚩 Movimiento marcado para aclaración (quedó en la bitácora).');
}
function concConfirm(){
  if (!conc) return;
  const d = concDoc();
  if (!d){ alert('Elige un documento del sistema para conciliar.'); return; }
  const banco = concRound(concMov.importe), aplicado = concRound(conc.aplicado), dif = concRound(banco - aplicado);
  if (!(aplicado > 0)){ alert('El monto aplicado debe ser mayor a cero.'); return; }
  if (Math.abs(dif) >= 0.005 && !confirm('Hay una diferencia de ' + cMoney(Math.abs(dif)) + ' MXN entre el banco y el sistema.\n\n¿Conciliar de todos modos?')) return;
  const fecha = concMov.fecha || todayISO();
  const ref = 'SPEI ' + concMov.clave;
  try{
    if (d.type === 'pago'){
      const r = cRowOf(d.id); if (!r) throw new Error('La obligación ya no existe.');
      const x = r.x;
      const abonos = (x.abonos || []).concat([{ id:'ab_'+Date.now().toString(36)+Math.random().toString(36).slice(2,5), fecha, monto:aplicado, formaPago:'03', referencia:ref,
        nota:'Conciliación bancaria' + (conc.notas ? ' · ' + conc.notas : ''), por:currentUser, ts:new Date().toISOString() }]);
      const nuevoAb = abonos.reduce((n, a) => n + (+a.monto || 0), 0);
      const patch = { abonos, cobro:{ monto:nuevoAb, fecha }, conciliadoFecha:new Date().toISOString(),
        estado: nuevoAb >= (+x.amount || 0) - 0.5 ? 'cobrado' : 'parcial',
        nota:[x.nota, 'Conciliado banco ' + cMoney(banco) + ' · ' + ref + (Math.abs(dif) >= 0.005 ? ' · diferencia ' + cMoney(dif) : '')].filter(Boolean).join(' · ') };
      patch.paid = patch.estado === 'cobrado'; if (patch.paid) patch.paidDate = fecha;
      store.updatePayment(x.id, patch);
      if (typeof cobAudit === 'function') cobAudit('Concilió movimiento bancario', r.c.name + ' · ' + ref + ' · banco ' + cMoney(banco) + ' · aplicado ' + cMoney(aplicado) + (Math.abs(dif) >= 0.005 ? ' · diferencia ' + cMoney(dif) : ''), { projectId:r.p.id, clientId:r.c.id });
    } else if (d.type === 'gasto'){
      const g = gasAll().find(z => z.id === d.id); if (!g) throw new Error('El gasto ya no existe.');
      g.referencia = g.referencia || ref;
      g.nota = [g.nota, 'Conciliado banco ' + cMoney(banco) + ' · ' + ref + (Math.abs(dif) >= 0.005 ? ' · diferencia ' + cMoney(dif) : '')].filter(Boolean).join(' · ');
      if (typeof gasLocalSet === 'function') gasLocalSet();
      if (typeof dbSaveGasto === 'function') dbSaveGasto(g);
      if (typeof cobAudit === 'function') cobAudit('Concilió gasto con banco', g.concepto + ' · ' + ref + ' · banco ' + cMoney(banco) + ' · aplicado ' + cMoney(aplicado), {});
    } else {
      if (typeof cobAudit === 'function') cobAudit('Conciliación de ejemplo', (concMov.cuenta || '') + ' · ' + ref + ' · ' + cMoney(banco), {});
      concClose(); shareToast('🧪 Conciliación de ejemplo completada (' + cMoney(banco) + '). Sin documento real que modificar.'); return;
    }
    concClose();
    shareToast('✓ Conciliación registrada · ' + cMoney(aplicado) + (Math.abs(dif) >= 0.005 ? ' (diferencia ' + cMoney(dif) + ')' : ''));
  }catch(e){ alert('No se pudo conciliar: ' + (e.message || e)); }
}
/* vista del modal */
function conciliacionModal(){
  if (!conc) return '';
  const d = concDoc();
  const ds = concDocs(conc.kind);
  const banco = concRound(concMov.importe), aplicado = concRound(conc.aplicado), dif = concRound(banco - aplicado);
  const esperado = concRound(d ? d.esperado : 0), saldo = Math.max(0, concRound(esperado - aplicado)), ok = Math.abs(dif) < 0.005;
  const dl = (list) => `<dl class="conciliacion-dl">${list.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>`;
  return `<div class="conciliacion-head">
      <h3>⇄ Conciliar movimiento</h3>
      <span id="conc-badge" class="conciliacion-badge ${ok ? 'ok' : (dif > 0 ? 'warn' : 'bad')}">${ok ? 'Listo para conciliar ✓' : (dif > 0 ? 'Diferencia: sobra en banco' : 'Diferencia: falta por cubrir')}</span>
      <button class="x" onclick="concClose()" title="Cerrar">×</button>
    </div>
    <div class="conciliacion-body">
      <section class="conciliacion-col">
        <h4>Movimiento bancario (real)</h4>
        ${dl([
          ['Cuenta', cE(concMov.cuenta)],
          ['Fecha / hora', cFechaCorta(concMov.fecha) + ' · ' + cE(concMov.hora)],
          ['Tipo', cE(concMov.tipo)],
          ['Importe', `<span class="conciliacion-imp">${cMoney(banco)} MXN</span>`],
          ['Clave SPEI', `<span style="font-family:'Space Grotesk';font-size:.72rem">${cE(concMov.clave)}</span>`],
          ['Concepto', cE(concMov.concepto)]
        ])}
        <div class="conciliacion-ev"><b>Evidencia / CEP</b>
          <span class="conciliacion-chip">📄 ${cE(conc.adjunto || conc.cep || 'sin archivo')}</span>
          <a class="conciliacion-link" onclick="concVerCep()">Ver comprobante CEP</a>
        </div>
      </section>
      <section class="conciliacion-col">
        <h4>Registro interno (sistema)</h4>
        <div class="cob-field"><label>Tipo de documento</label>
          <select id="conc-kind" onchange="concPickKind(this.value)">
            <option value="cfdi" ${conc.kind === 'cfdi' ? 'selected' : ''}>Factura Emitida (CFDI 4.0)</option>
            <option value="proveedor" ${conc.kind === 'proveedor' ? 'selected' : ''}>Factura de proveedor</option>
            <option value="gasto" ${conc.kind === 'gasto' ? 'selected' : ''}>Gasto diario</option>
          </select></div>
        <div class="cob-field"><label>Documento seleccionado</label>
          <select id="conc-doc" onchange="concPickDoc(this.value)">${ds.map(x => `<option value="${x.id}" ${d && x.id === d.id ? 'selected' : ''}>${cE(x.label)}</option>`).join('')}</select></div>
        ${dl([
          ['UUID', `<span style="font-size:.66rem;word-break:break-all">${cE(d ? d.uuid || '—' : '—')}</span>`],
          ['Importe esperado', cMoney(esperado)],
          ['Saldo insoluto', `<span id="conc-saldo">${cMoney(saldo)}</span>`]
        ])}
        <div class="cob-field"><label>Monto aplicado (editable)</label>
          <input id="conc-aplicado" type="number" min="0" step="0.01" value="${aplicado}" oninput="concCalc()"></div>
        <div class="cob-field"><label>Notas / observaciones (auditoría)</label>
          <textarea id="conc-notes" rows="3" onchange="concNotas(this.value)" placeholder="Ej. pago parcial acordado, comisión bancaria de $35…">${cE(conc.notas || '')}</textarea></div>
      </section>
    </div>
    <div class="conciliacion-summary">
      <span>Banco: <b id="conc-sumbank">${cMoney(banco)}</b> — Sistema: <b id="conc-sumsys">${cMoney(aplicado)}</b> | Diferencia:</span>
      <span id="conc-difbox" class="conciliacion-dif ${ok ? 'ok' : 'bad'}"><b id="conc-dif">${(dif < 0 ? '−' : '') + cMoney(Math.abs(dif))}</b> MXN ${ok ? '(Cuadrado ✓)' : ''}</span>
      <span id="conc-sumbadge" class="conciliacion-sumbadge ${ok ? 'ok' : 'bad'}">${ok ? 'Coincidencia exacta' : 'Revisar diferencia'}</span>
      <div class="conciliacion-sum-sub" id="conc-sub">${ok ? (saldo <= 0.5 ? 'CFDI liquidado en su totalidad · No requiere Complemento de Pago (PUE)' : 'Pago parcial · requiere Complemento de Pago (PPD)') : (dif > 0 ? 'Sobra ' + cMoney(dif) + ' en el banco: revisa comisión bancaria o redondeo' : 'Falta cubrir ' + cMoney(-dif) + ' · pago parcial: emite Complemento de Pago') + (saldo > 0.5 ? ' · saldo del documento ' + cMoney(saldo) + ' (PPD)' : '')}</div>
    </div>
    <div class="conciliacion-foot">
      <button class="cob-btn ghost sm" onclick="concAclaracion()">🚩 Marcar para aclaración</button>
      <input type="file" id="conc-file" accept=".pdf,.jpg,.jpeg,.png,.xml" style="display:none" onchange="concFile(this)">
      <button class="cob-btn ghost sm" onclick="document.getElementById('conc-file').click()">📎 Adjuntar comprobante</button>
      ${conc.adjunto ? `<span class="conciliacion-chip">📎 ${cE(conc.adjunto)}</span>` : ''}
      <div class="right">
        <button class="cob-btn ghost" onclick="concClose()">Cancelar</button>
        <button class="cob-btn" id="conc-confirm" onclick="concConfirm()">Confirmar conciliación</button>
      </div>
    </div>`;
}
