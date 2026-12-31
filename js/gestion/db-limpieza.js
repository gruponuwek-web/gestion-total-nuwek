// ============================================================
//  Orden y limpieza ↔ Supabase (tabla "limpieza_estado")
//  Ver sql/limpieza.sql. Si la tabla no existe, se usa este navegador.
// ============================================================

async function dbLoadLimpieza(){
  try{
    const {data,error}=await sb.from('limpieza_estado').select('*').eq('id','global').maybeSingle();
    if(error) throw error;
    if(!data||!data.data) return null;
    return typeof data.data==='string'?JSON.parse(data.data):data.data;
  }catch(e){ console.warn('limpieza_estado:',e&&e.message||e); return null; }
}
async function dbSaveLimpieza(estado){
  try{
    const {error}=await sb.from('limpieza_estado').upsert({id:'global',data:estado,updated_at:new Date().toISOString()});
    if(error) throw error; return true;
  }catch(e){ console.warn('limpieza_estado:',e&&e.message||e); return false; }
}
/* home office, vacaciones y faltas capturados en Jornadas (desde hoy en adelante) */
async function dbLoadAusencias(desde){
  try{
    return await sbAll(()=>sb.from('jornada_ausencias').select('id,persona_id,tipo,desde,hasta,estado').eq('estado','aprobada').in('tipo',['home','vacaciones','falta','permiso']).gte('hasta',desde).order('id'));
  }catch(e){ console.warn('jornada_ausencias:',e&&e.message||e); return null; }
}
/* cambios de la empresa a los días festivos (se editan en Jornadas) */
async function dbLoadFestivos(){
  try{
    const {data,error}=await sb.from('jornada_docs').select('data').eq('coleccion','config').eq('id','cfg');
    if(error) throw error;
    return (data&&data[0]&&data[0].data&&data[0].data.festivos)||{};
  }catch(e){ console.warn('festivos:',e&&e.message||e); return null; }
}
