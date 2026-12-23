// ============================================================
//  Jornadas ↔ Supabase · checador, lugares de trabajo y geocercas
//  Ver sql/jornadas.sql. Sin la tabla, el portal guarda local.
// ============================================================

function dbToAppLugar(r){
  return { id:r.id, personaId:r.persona_id||'', nombre:r.nombre||'Mi lugar', direccion:r.direccion||'',
    lat:(r.lat==null?null:+r.lat), lng:(r.lng==null?null:+r.lng), radio:+r.radio_m||150, activo:r.activo!==false, ts:r.created_at||'' };
}
function appToDbLugar(l){
  return { id:l.id, persona_id:l.personaId||null, nombre:(l.nombre||'').trim()||'Mi lugar', direccion:(l.direccion||'').trim(),
    lat:(l.lat==null?null:+l.lat), lng:(l.lng==null?null:+l.lng), radio_m:+l.radio||150, activo:l.activo!==false };
}
async function dbLoadLugares(){
  try{ const data=await sbAll(()=>sb.from('jornada_lugares').select('*').order('created_at',{ascending:true})); return (data||[]).map(dbToAppLugar); }
  catch(e){ console.warn('jornada_lugares:',e&&e.message||e); return null; }
}
async function dbSaveLugar(l){
  try{ const {error}=await sb.from('jornada_lugares').upsert(appToDbLugar(l)); if(error) throw error; return true; }
  catch(e){ console.warn('jornada_lugares:',e&&e.message||e); return false; }
}
async function dbDeleteLugar(id){
  try{ const {error}=await sb.from('jornada_lugares').delete().eq('id',id); if(error) throw error; return true; }
  catch(e){ console.warn('jornada_lugares:',e&&e.message||e); return false; }
}

function dbToAppJornada(r){
  return { id:r.id, personaId:r.persona_id, fecha:r.fecha||'', entrada:r.entrada||null, salidaComida:r.salida_comida||null,
    regresoComida:r.regreso_comida||null, salida:r.salida||null, modalidad:r.modalidad||'oficina',
    lugarId:r.lugar_id||'', lat:r.lat, lng:r.lng, nota:r.nota||'' };
}
async function dbLoadJornadas(desde){
  try{ const data=await sbAll(()=>sb.from('jornadas').select('*').gte('fecha',desde||'2000-01-01').order('fecha',{ascending:false})); return (data||[]).map(dbToAppJornada); }
  catch(e){ console.warn('jornadas:',e&&e.message||e); return null; }
}
/* checar con la hora del servidor y validar la geocerca (RPC transaccional) */
async function dbChecarJornada(personaId,tipo,lat,lng){
  try{
    const {data,error}=await sb.rpc('jornada_checar',{p_persona:personaId,p_tipo:tipo,p_lat:(lat==null?null:+lat),p_lng:(lng==null?null:+lng)});
    if(error) throw error;
    return data||{};
  }catch(e){ console.warn('jornada_checar:',e&&e.message||e); return null; }
}
