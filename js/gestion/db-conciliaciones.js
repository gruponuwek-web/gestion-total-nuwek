// ============================================================
//  Conciliaciones ↔ Supabase (tablas "conciliaciones" y "conciliacion_partidas")
//  Ver sql/conciliaciones.sql. Si las tablas no existen, el módulo sigue
//  con respaldo en este navegador (no rompe nada).
// ============================================================

function dbToAppConciliacion(r){
  return {
    id:r.id, fecha:r.fecha||'', cuentaId:r.cuenta_id||'', cuentaLabel:r.cuenta_label||'',
    referencia:r.referencia||'', uuid:r.uuid||'', folio:r.folio||'',
    montoBanco:+r.monto_banco||0, montoSistema:+r.monto_sistema||0, diferencia:+r.diferencia||0,
    estado:r.estado||'pendiente', tipoDoc:r.tipo_doc||'', docId:r.doc_id||'',
    notas:r.notas||'', cep:r.cep||'', por:r.por||'', ts:r.created_at||'',
    partidas:[]
  };
}
function appToDbConciliacion(c){
  return {
    id:c.id, fecha:c.fecha||null, cuenta_id:c.cuentaId||null, cuenta_label:c.cuentaLabel||'',
    referencia:c.referencia||'', uuid:c.uuid||'', folio:c.folio||'',
    monto_banco:+c.montoBanco||0, monto_sistema:+c.montoSistema||0, diferencia:+c.diferencia||0,
    estado:c.estado||'pendiente', tipo_doc:c.tipoDoc||'', doc_id:c.docId||null,
    notas:c.notas||'', cep:c.cep||'', por:c.por||null
  };
}
function dbToAppPartida(r){
  return { id:r.id, conciliacionId:r.conciliacion_id, tipo:r.tipo||'', refId:r.ref_id||'', uuid:r.uuid||'', folio:r.folio||'',
    importeEsperado:+r.importe_esperado||0, importeAplicado:+r.importe_aplicado||0, saldoInsoluto:+r.saldo_insoluto||0 };
}
function appToDbPartida(p){
  return { id:p.id, conciliacion_id:p.conciliacionId, tipo:p.tipo||'', ref_id:p.refId||null, uuid:p.uuid||'', folio:p.folio||'',
    importe_esperado:+p.importeEsperado||0, importe_aplicado:+p.importeAplicado||0, saldo_insoluto:+p.saldoInsoluto||0 };
}

// --- LEER el historial (null = no se pudo: no pisar lo que ya hay) ---
async function dbLoadConciliaciones(){
  try{
    const data=await sbAll(()=>sb.from('conciliaciones').select('*').order('created_at',{ascending:false}));
    return (data||[]).map(dbToAppConciliacion);
  }catch(e){ console.warn('conciliaciones:',e&&e.message||e); return null; }
}
// --- GUARDAR una conciliación con su partida ---
async function dbSaveConciliacion(c, p){
  try{
    const {error}=await sb.from('conciliaciones').upsert(appToDbConciliacion(c));
    if(error) throw error;
    if(p){ const r2=await sb.from('conciliacion_partidas').upsert(appToDbPartida(p)); if(r2.error) throw r2.error; }
    return true;
  }catch(e){ console.warn('conciliaciones:',e&&e.message||e); return false; }
}
