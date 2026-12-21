// ============================================================
//  Gastos diarios ↔ Supabase (tablas "gastos" y "gastos_presupuestos")
//  Ver sql/gastos.sql. Si las tablas no existen, el módulo sigue con
//  respaldo en este navegador (no rompe nada).
// ============================================================

function dbToAppGasto(r){
  return {
    id:r.id, fecha:r.fecha||'', hora:r.hora||'', categoria:r.categoria||'otros',
    concepto:r.concepto||'', monto:+r.monto||0, iva:+r.iva||0,
    personaId:r.persona_id||'', metodo:r.metodo||'', referencia:r.referencia||'',
    comprobante:r.comprobante||'pendiente', uuid:r.uuid||'', proyectoId:r.proyecto_id||'',
    estado:r.estado||'registrado', autorizadoPor:r.autorizado_por||'', autorizadoTs:r.autorizado_ts||'',
    nota:r.nota||'', registradoPor:r.registrado_por||'', cuentaId:r.cuenta_id||'', cuentaLabel:r.cuenta_label||'', ts:r.created_at||''
  };
}
function appToDbGasto(g){
  return {
    id:g.id, fecha:g.fecha||null, hora:g.hora||'', categoria:g.categoria||'otros',
    concepto:g.concepto||'', monto:+g.monto||0, iva:+g.iva||0,
    persona_id:g.personaId||null, metodo:g.metodo||'', referencia:g.referencia||'',
    comprobante:g.comprobante||'pendiente', uuid:g.uuid||'', proyecto_id:g.proyectoId||null,
    estado:g.estado||'registrado', autorizado_por:g.autorizadoPor||null, autorizado_ts:g.autorizadoTs||null,
    nota:g.nota||'', registrado_por:g.registradoPor||null, cuenta_id:g.cuentaId||null, cuenta_label:g.cuentaLabel||''
  };
}

// --- LEER todos los gastos (null = no se pudo: no pisar lo que ya hay) ---
async function dbLoadGastos(){
  try{
    const data=await sbAll(()=>sb.from('gastos').select('*').order('fecha',{ascending:false}));
    return (data||[]).map(dbToAppGasto);
  }catch(e){ console.warn('gastos:',e&&e.message||e); return null; }
}
// --- GUARDAR (crear o actualizar) un gasto ---
async function dbSaveGasto(g){
  try{ const {error}=await sb.from('gastos').upsert(appToDbGasto(g)); if(error) throw error; return true; }
  catch(e){ console.warn('gastos:',e&&e.message||e); return false; }
}
// --- ELIMINAR un gasto ---
async function dbDeleteGasto(id){
  try{ const {error}=await sb.from('gastos').delete().eq('id',id); if(error) throw error; return true; }
  catch(e){ console.warn('gastos:',e&&e.message||e); return false; }
}

// --- PRESUPUESTOS mensuales por categoría ---
async function dbLoadGastosPres(){
  try{
    const data=await sbAll(()=>sb.from('gastos_presupuestos').select('*'));
    return (data||[]).map(r=>({mes:r.mes||'', categoria:r.categoria||'', monto:+r.monto||0}));
  }catch(e){ console.warn('gastos_presupuestos:',e&&e.message||e); return null; }
}
async function dbSaveGastoPres(row){
  try{ const {error}=await sb.from('gastos_presupuestos').upsert({mes:row.mes, categoria:row.categoria, monto:+row.monto||0, updated_at:new Date().toISOString()}); if(error) throw error; return true; }
  catch(e){ console.warn('gastos_presupuestos:',e&&e.message||e); return false; }
}
async function dbDeleteGastoPres(mes,categoria){
  try{ const {error}=await sb.from('gastos_presupuestos').delete().eq('mes',mes).eq('categoria',categoria); if(error) throw error; return true; }
  catch(e){ console.warn('gastos_presupuestos:',e&&e.message||e); return false; }
}
