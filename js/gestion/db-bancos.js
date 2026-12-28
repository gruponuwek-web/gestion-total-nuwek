// ============================================================
//  Administración Bancaria ↔ Supabase
//  bancos · cuentas_bancarias · tarjetas_bancarias
//  Relación: un banco tiene cuentas y una cuenta tiene tarjetas.
//  Solo información identificativa: nunca NIP, CVV ni claves.
// ============================================================

/* ---------- conversión app ↔ fila ---------- */
function dbToAppBanco(r){
  return { id:r.id, name:r.nombre||'', color:r.color||'#1f3a2e', activo:r.activo!==false, createdAt:r.created_at||null };
}
function appToDbBanco(b){
  return { id:b.id, nombre:(b.name||'').trim(), color:b.color||'#1f3a2e', activo:b.activo!==false, updated_at:new Date().toISOString() };
}
function dbToAppCuenta(r){
  return {
    id:r.id, bankId:r.banco_id, empresaId:r.empresa_id||'', titular:r.titular||'', numero:r.numero||'', clabe:r.clabe||'',
    tipo:r.tipo||'Cheques', moneda:r.moneda||'MXN', estado:r.estado||'activa', descripcion:r.descripcion||'',
    createdAt:r.created_at||null
  };
}
function appToDbCuenta(c){
  return {
    id:c.id, banco_id:c.bankId, empresa_id:c.empresaId||null, titular:(c.titular||'').trim(), numero:(c.numero||'').trim(), clabe:(c.clabe||'').trim(),
    tipo:c.tipo||'Cheques', moneda:c.moneda||'MXN', estado:c.estado||'activa', descripcion:c.descripcion||'',
    updated_at:new Date().toISOString()
  };
}
function dbToAppTarjeta(r){
  return {
    id:r.id, accountId:r.cuenta_id, titular:r.titular||'', tipo:r.tipo||'Crédito', marca:r.marca||'Visa',
    last4:r.ultimos4||'', vence:r.vence||'', estado:r.estado||'activa', descripcion:r.descripcion||'',
    createdAt:r.created_at||null
  };
}
function appToDbTarjeta(t){
  return {
    id:t.id, cuenta_id:t.accountId, titular:(t.titular||'').trim(), tipo:t.tipo||'Crédito', marca:t.marca||'Visa',
    ultimos4:(t.last4||'').trim(), vence:(t.vence||'').trim(), estado:t.estado||'activa', descripcion:t.descripcion||'',
    updated_at:new Date().toISOString()
  };
}

/* ---------- lectura completa (bancos, cuentas y tarjetas) ---------- */
async function dbLoadBanking(){
  const [bRows, cRows, tRows] = await Promise.all([
    sbAll(()=>sb.from('bancos').select('*').order('nombre',{ascending:true})),
    sbAll(()=>sb.from('cuentas_bancarias').select('*').order('created_at',{ascending:true})),
    sbAll(()=>sb.from('tarjetas_bancarias').select('*').order('created_at',{ascending:true}))
  ]);
  return {
    bancos:(bRows||[]).map(dbToAppBanco),
    cuentas:(cRows||[]).map(dbToAppCuenta),
    tarjetas:(tRows||[]).map(dbToAppTarjeta)
  };
}

/* ---------- guardar / borrar cada registro ---------- */
async function dbSaveBanco(b){
  try{ const {error}=await sb.from('bancos').upsert(appToDbBanco(b)); if(error) throw error; return true; }
  catch(e){ console.warn('bancos:',e&&e.message||e); return false; }
}
async function dbDeleteBanco(id){
  try{ const {error}=await sb.from('bancos').delete().eq('id',id); if(error) throw error; return true; }
  catch(e){ console.warn('bancos:',e&&e.message||e); return false; }
}
async function dbSaveCuenta(c){
  try{
    const row=appToDbCuenta(c);
    let {error}=await sb.from('cuentas_bancarias').upsert(row);
    /* si la columna empresa_id aún no existe (no se corrió sql/empresas.sql), se guarda sin ella */
    if(error&&/empresa_id/i.test(error.message||'')){ delete row.empresa_id; ({error}=await sb.from('cuentas_bancarias').upsert(row)); }
    if(error) throw error; return true;
  }
  catch(e){ console.warn('cuentas_bancarias:',e&&e.message||e); return false; }
}
async function dbDeleteCuenta(id){
  try{ const {error}=await sb.from('cuentas_bancarias').delete().eq('id',id); if(error) throw error; return true; }
  catch(e){ console.warn('cuentas_bancarias:',e&&e.message||e); return false; }
}
async function dbSaveTarjeta(t){
  try{ const {error}=await sb.from('tarjetas_bancarias').upsert(appToDbTarjeta(t)); if(error) throw error; return true; }
  catch(e){ console.warn('tarjetas_bancarias:',e&&e.message||e); return false; }
}
async function dbDeleteTarjeta(id){
  try{ const {error}=await sb.from('tarjetas_bancarias').delete().eq('id',id); if(error) throw error; return true; }
  catch(e){ console.warn('tarjetas_bancarias:',e&&e.message||e); return false; }
}
