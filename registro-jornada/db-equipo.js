/* ============================================================
   Jornadas ↔ Supabase · bloque 1 (ver sql/jornadas-equipo.sql)
   Turnos, jefe/quién checa/turno/receso, vacaciones, home office y reglas.
   Se guarda por comparación: después de cada render se escribe solo lo que cambió.
   Solo se conecta dentro del portal (con las personas de Catálogos);
   la página abierta sola nunca lee ni escribe en la base.
   ============================================================ */
const RJ_TABLAS={jornada_turnos:'id',jornada_persona:'persona_id',jornada_ausencias:'id',jornada_reglas:'id'};

function rjdbDias(desde,hasta){
  const out=[],d=new Date(desde+'T12:00:00Z'),fin=new Date(hasta+'T12:00:00Z');
  for(;d<=fin&&out.length<400;d.setUTCDate(d.getUTCDate()+1))out.push(d.toISOString().slice(0,10));
  return out;
}

/* estado de la pantalla → renglones por tabla (Map llave → renglón) */
function rjdbFilas(x){
  const f={jornada_turnos:new Map(),jornada_persona:new Map(),jornada_ausencias:new Map(),jornada_reglas:new Map()};
  x.turnos.forEach(t=>f.jornada_turnos.set(t.id,{id:t.id,nombre:t.nombre,tipo:t.tipo||'Diurno',dias:t.dias}));
  x.personas.forEach(p=>f.jornada_persona.set(p.pid,{persona_id:p.pid,jefe_id:p.jefePid||null,checa:p.checa,turno_id:p.turno||null,receso_on:!!p.recesoOn,receso_min:Math.max(0,Math.min(30,Math.round(p.receso||0)))}));
  x.vacaciones.forEach(v=>{const pedida=v.stage==='jefe'||v.stage==='rh';
    f.jornada_ausencias.set(v.id,{id:v.id,persona_id:v.pid,tipo:'vacaciones',desde:v.fecha,hasta:v.fin||v.fecha,estado:pedida?'pedida':v.stage,etapa:pedida?v.stage:'',motivo:v.motivo||''})});
  Object.entries(x.ho).forEach(([pid,dias])=>dias.forEach(d=>{const id=`ho_${pid}_${d}`;
    f.jornada_ausencias.set(id,{id,persona_id:pid,tipo:'home',desde:d,hasta:d,estado:'aprobada',etapa:'',motivo:''})}));
  f.jornada_reglas.set('global',{id:'global',data:x.reglas});
  return f;
}

/* qué hay que escribir para pasar de "antes" a "ahora"; enBase = turnos que la base ya tiene */
function rjdbCambios(antes,ahora,enBase){
  const por={};
  Object.keys(RJ_TABLAS).forEach(t=>{
    const upsert=[],borrar=[];
    ahora[t].forEach((r,k)=>{if(JSON.stringify(antes[t].get(k))!==JSON.stringify(r))upsert.push(r)});
    if(t!=='jornada_persona')antes[t].forEach((r,k)=>{if(!ahora[t].has(k))borrar.push(k)});
    por[t]={tabla:t,upsert,borrar};
  });
  por.jornada_persona.upsert.forEach(p=>{const id=p.turno_id,u=por.jornada_turnos.upsert;
    if(id&&!enBase.has(id)&&ahora.jornada_turnos.has(id)&&!u.some(r=>r.id===id))u.push(ahora.jornada_turnos.get(id))});
  return Object.values(por).filter(c=>c.upsert.length||c.borrar.length);
}

/* renglones de la base → datos para la pantalla */
function rjdbLeer(d){
  const personas={},vacaciones=[],ho={};
  (d.jornada_persona||[]).forEach(r=>{personas[r.persona_id]={jefePid:r.jefe_id||null,checa:r.checa,turno:r.turno_id,recesoOn:r.receso_on,receso:r.receso_min}});
  (d.jornada_ausencias||[]).forEach(r=>{
    if(r.tipo==='home'&&r.estado==='aprobada'){ho[r.persona_id]=[...new Set([...(ho[r.persona_id]||[]),...rjdbDias(r.desde,r.hasta)])].sort()}
    else if(r.tipo==='vacaciones')vacaciones.push({id:r.id,pid:r.persona_id,fecha:r.desde,fin:r.hasta,stage:r.estado==='pedida'?(r.etapa||'jefe'):r.estado,motivo:r.motivo||''});
  });
  const g=(d.jornada_reglas||[]).find(r=>r.id==='global');
  return{turnos:d.jornada_turnos||[],personas,vacaciones,ho,reglas:(g&&g.data)||{}};
}

if(typeof module!=='undefined')module.exports={rjdbFilas,rjdbCambios,rjdbLeer};

/* ---------------- unión con la pantalla ---------------- */
if(typeof window!=='undefined'&&typeof document!=='undefined'){
  let base=null,enBase=new Set(),ocupado=false,otraVez=false,avisado=false;
  const pidDe=id=>{const e=id&&E(id);return e&&e.cat?e.cat.id:null};
  const ligados=()=>ALLP().filter(e=>e.cat);

  const estado=()=>({
    turnos:TURNOS,
    personas:ligados().map(e=>({pid:e.cat.id,jefePid:pidDe(e.jefe),checa:e.checa,turno:e.turno,recesoOn:e.recesoOn,receso:e.receso})),
    vacaciones:S.reqs.filter(r=>r.tipo==='Vacaciones'&&pidDe(r.emp)).map(r=>({id:r.id,pid:pidDe(r.emp),fecha:r.fecha,fin:r.fin,stage:r.stage,motivo:r.motivo})),
    ho:Object.fromEntries(ligados().map(e=>[e.cat.id,[...(S.hoDays[e.id]||[])]])),
    reglas:Object.fromEntries(REGLAS.map(r=>[r[0],r[4]()]))
  });
  const copia=f=>{const o={};Object.entries(f).forEach(([t,m])=>o[t]=new Map([...m].map(([k,r])=>[k,JSON.parse(JSON.stringify(r))])));return o};

  /* la base manda: lo de ejemplo que hubiera en pantalla se reemplaza */
  function aplicar(d){
    const porPid=Object.fromEntries(ligados().map(e=>[e.cat.id,e]));
    if(d.turnos.length)TURNOS.splice(0,TURNOS.length,...d.turnos.map(t=>({id:t.id,nombre:t.nombre,tipo:t.tipo,zona:'(GMT-06:00) Mexico City',auto:null,dias:t.dias})));
    REGLAS.forEach(r=>{if(Number.isFinite(d.reglas[r[0]]))r[5](d.reglas[r[0]])});
    ligados().forEach(e=>{
      const p=d.personas[e.cat.id]||{jefePid:null,checa:'normal',turno:TURNOS[0].id,recesoOn:true,receso:null};
      e.jefe=p.jefePid&&porPid[p.jefePid]?porPid[p.jefePid].id:null;
      e.checa=p.checa; e.campo=p.checa==='campo'; e.recesoOn=p.recesoOn;
      e.turno=TURNOS.some(t=>t.id===p.turno)?p.turno:TURNOS[0].id;
      applyTurno(e); if(p.receso!=null)e.receso=p.receso;
      S.hoDays[e.id]=d.ho[e.cat.id]||[];
    });
    S.reqs=S.reqs.filter(r=>r.tipo!=='Vacaciones');
    d.vacaciones.forEach(v=>{const e=porPid[v.pid];if(!e)return;
      S.reqs.push({id:v.id,tipo:'Vacaciones',emp:e.id,fecha:v.fecha,fin:v.fin,min:rjdbDias(v.fecha,v.fin).filter(f=>pYmd(f).getDay()%6).length,ts:pYmd(v.fecha)<now()?pYmd(v.fecha):now(),cat:'',motivo:v.motivo||'Vacaciones',stage:v.stage,msgs:[],hist:[]})});
    ligados().forEach(e=>{e.vacUsados=S.reqs.filter(r=>r.tipo==='Vacaciones'&&r.emp===e.id&&r.stage==='aprobada').reduce((n,r)=>n+r.min,0)});
  }

  async function escribir(c){
    const llave=RJ_TABLAS[c.tabla];
    if(c.upsert.length){
      const filas=c.upsert.map(r=>c.tabla==='jornada_ausencias'?r:Object.assign({updated_at:new Date().toISOString()},r));
      let {error}=await sb.from(c.tabla).upsert(filas);
      /* si aún no se corre sql/jornadas-equipo-2.sql, guardar sin la columna "etapa" */
      if(error&&/etapa/.test(error.message||''))({error}=await sb.from(c.tabla).upsert(filas.map(({etapa,...r})=>r)));
      if(error)throw error;
    }
    if(c.borrar.length){const {error}=await sb.from(c.tabla).delete().in(llave,c.borrar);if(error)throw error}
  }

  window.rjdbGuardar=async function(){
    if(!base)return;
    if(ocupado){otraVez=true;return}
    ocupado=true;
    try{
      const ahora=copia(rjdbFilas(estado()));
      for(const c of rjdbCambios(base,ahora,enBase)){
        await escribir(c);
        c.upsert.forEach(r=>base[c.tabla].set(r[RJ_TABLAS[c.tabla]],r));
        c.borrar.forEach(k=>base[c.tabla].delete(k));
        if(c.tabla==='jornada_turnos'){c.upsert.forEach(r=>enBase.add(r.id));c.borrar.forEach(k=>enBase.delete(k))}
      }
      avisado=false;
    }catch(e){
      console.warn('rjdbGuardar:',e&&e.message||e);
      if(!avisado){avisado=true;toast('No se pudo guardar en la base. Revisa tu conexión y vuelve a intentar.')}
    }
    ocupado=false;
    if(otraVez){otraVez=false;window.rjdbGuardar()}
  };

  window.rjdbIniciar=async function(){
    if(!CON_CATALOGO||typeof sb==='undefined')return;
    try{
      const d={};
      await Promise.all(Object.entries(RJ_TABLAS).map(async([t,llave])=>{d[t]=await sbAll(()=>sb.from(t).select('*').order(llave))}));
      const leido=rjdbLeer(d);
      aplicar(leido);
      enBase=new Set(leido.turnos.map(t=>t.id));
      if(window.fijarUsuarios)fijarUsuarios();
      base=copia(rjdbFilas(estado()));
      /* los turnos que la base no tiene se escriben hasta que alguien los use o los cambie */
      render();
    }catch(e){
      console.warn('rjdbIniciar:',e&&e.message||e);
      toast('No se pudo leer la base: los cambios no se guardarán.');
    }
  };
}
