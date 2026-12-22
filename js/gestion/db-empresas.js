// ============================================================
//  Empresas / razones sociales ↔ Supabase (tabla "empresas")
//  Ver sql/empresas.sql. Si la tabla no existe, el módulo sigue con
//  respaldo en este navegador (no rompe nada).
// ============================================================

function dbToAppEmpresa(r){
  return {
    id:r.id, nombre:r.nombre||'', alias:r.alias||'', razonSocial:r.razon_social||'', rfc:r.rfc||'',
    tipoPersona:r.tipo_persona||'', regimenFiscal:r.regimen_fiscal||'',
    cp:r.cp||'', domicilio:r.domicilio||'', email:r.email||'', telefono:r.telefono||'',
    activo:r.activo!==false, ts:r.created_at||''
  };
}
function appToDbEmpresa(e){
  return {
    id:e.id, nombre:(e.nombre||'').trim(), alias:(e.alias||'').trim().toUpperCase(), razon_social:(e.razonSocial||'').trim(),
    rfc:(e.rfc||'').trim().toUpperCase(), tipo_persona:e.tipoPersona||'',
    regimen_fiscal:e.regimenFiscal||'', cp:e.cp||'', domicilio:e.domicilio||'',
    email:e.email||'', telefono:e.telefono||'', activo:e.activo!==false,
    updated_at:new Date().toISOString()
  };
}

// --- LEER todas (null = no se pudo: no pisar lo que ya hay) ---
async function dbLoadEmpresas(){
  try{
    const data=await sbAll(()=>sb.from('empresas').select('*').order('nombre',{ascending:true}));
    return (data||[]).map(dbToAppEmpresa);
  }catch(e){ console.warn('empresas:',e&&e.message||e); return null; }
}
// --- GUARDAR (crear o actualizar) ---
async function dbSaveEmpresa(e){
  try{ const {error}=await sb.from('empresas').upsert(appToDbEmpresa(e)); if(error) throw error; return true; }
  catch(err){ console.warn('empresas:',err&&err.message||err); return false; }
}
// --- ELIMINAR ---
async function dbDeleteEmpresa(id){
  try{ const {error}=await sb.from('empresas').delete().eq('id',id); if(error) throw error; return true; }
  catch(e){ console.warn('empresas:',e&&e.message||e); return false; }
}
