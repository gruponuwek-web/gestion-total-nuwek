/* ============================================================
   Jornadas ↔ Supabase · bloque 1 (ver sql/jornadas-equipo.sql)
   Turnos, jefe/quién checa/turno/receso, vacaciones, home office y reglas.
   Todo lo demás (geocercas, domicilios, celulares, incidencias, firmas, auditoría…)
   va como documentos en jornada_docs (sql/jornadas-todo.sql).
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
    f.jornada_ausencias.set(v.id,{id:v.id,persona_id:v.pid,tipo:v.dado?'permiso':'vacaciones',desde:v.fecha,hasta:v.fin||v.fecha,estado:pedida?'pedida':v.stage,etapa:pedida?v.stage:'',motivo:v.motivo||''})});
  Object.entries(x.ho).forEach(([pid,dias])=>dias.forEach(d=>{const id=`ho_${pid}_${d}`;
    f.jornada_ausencias.set(id,{id,persona_id:pid,tipo:'home',desde:d,hasta:d,estado:'aprobada',etapa:'',motivo:''})}));
  Object.entries(x.faltas||{}).forEach(([pid,dias])=>dias.forEach(d=>{const id=`falta_${pid}_${d}`;
    f.jornada_ausencias.set(id,{id,persona_id:pid,tipo:'falta',desde:d,hasta:d,estado:'aprobada',etapa:'',motivo:'No vino'})}));
  f.jornada_reglas.set('global',{id:'global',data:x.reglas});
  f.jornada_docs=new Map();
  (x.docs||[]).forEach(d=>f.jornada_docs.set(d.col+'|'+d.id,{coleccion:d.col,id:String(d.id),persona_id:d.pid||null,data:JSON.parse(JSON.stringify(d.data))}));
  return f;
}

/* documentos ya guardados = los de la pantalla que la base también tiene; el resto se sube, y lo ajeno nunca se borra */
function rjdbBase(pantalla,enBase){
  return Object.assign({},pantalla,{jornada_docs:new Map([...pantalla.jornada_docs].filter(([k])=>enBase.jornada_docs.has(k)))});
}

const RJ_ISO=/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?(Z|[+-]\d\d:\d\d)$/;
function rjdbRevivir(v){
  if(typeof v==='string')return RJ_ISO.test(v)?new Date(v):v;
  if(Array.isArray(v))return v.map(rjdbRevivir);
  if(v&&typeof v==='object')return Object.fromEntries(Object.entries(v).map(([k,x])=>[k,rjdbRevivir(x)]));
  return v;
}

/* qué hay que escribir para pasar de "antes" a "ahora"; enBase = turnos que la base ya tiene */
function rjdbCambios(antes,ahora,enBase){
  const por={};
  [...Object.keys(RJ_TABLAS),'jornada_docs'].forEach(t=>{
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
  const personas={},vacaciones=[],ho={},faltas={};
  (d.jornada_persona||[]).forEach(r=>{personas[r.persona_id]={jefePid:r.jefe_id||null,checa:r.checa,turno:r.turno_id,recesoOn:r.receso_on,receso:r.receso_min}});
  (d.jornada_ausencias||[]).forEach(r=>{
    if(r.tipo==='home'&&r.estado==='aprobada'){ho[r.persona_id]=[...new Set([...(ho[r.persona_id]||[]),...rjdbDias(r.desde,r.hasta)])].sort()}
    else if(r.tipo==='falta'){faltas[r.persona_id]=[...new Set([...(faltas[r.persona_id]||[]),...rjdbDias(r.desde,r.hasta)])].sort()}
    else if(r.tipo==='vacaciones'||r.tipo==='permiso')vacaciones.push(Object.assign({id:r.id,pid:r.persona_id,fecha:r.desde,fin:r.hasta,stage:r.estado==='pedida'?(r.etapa||'jefe'):r.estado,motivo:r.motivo||''},r.tipo==='permiso'?{dado:true}:{}));
  });
  const g=(d.jornada_reglas||[]).find(r=>r.id==='global');
  return{turnos:d.jornada_turnos||[],personas,vacaciones,ho,faltas,reglas:(g&&g.data)||{}};
}

if(typeof module!=='undefined')module.exports={rjdbFilas,rjdbCambios,rjdbLeer,rjdbBase,rjdbRevivir};

/* ---------------- unión con la pantalla ---------------- */
if(typeof window!=='undefined'&&typeof document!=='undefined'){
  let base=null,enBase=new Set(),ocupado=false,otraVez=false,avisado=false;
  const pidDe=id=>{const e=id&&E(id);return e&&e.cat?e.cat.id:null};
  const ligados=()=>ALLP().filter(e=>e.cat);

  let hayDocs=false, enDocs=new Set();
  const nuevoId=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,8);
  const pidEmp=id=>{const e=id&&E(id);return e&&e.cat?e.cat.id:null};
  /* listas que viven en S: nombre del documento → propiedad */
  const LISTAS={bitacora:'log',intento:'intentos',celular_solicitud:'devReqs',lugar_solicitud:'hoReqs',campo:'campoAsig',ajuste:'ajustes',aviso:'wAvisos',reporte:'repHist',invitacion:'invites'};
  const MAPAS={firma_semana:'firmasSem',campo_validado:'campoVal',receso_retiro:'retiros',receso_devuelto:'recDev',receso_asignado:'recAsig'};
  const PERIODOS=['sem','quin','mes'];

  function documentos(){
    if(!hayDocs)return [];
    const d=[],pon=(col,id,data,emp)=>{if(data!==undefined&&data!==null)d.push({col,id,pid:pidEmp(emp),data})};
    Object.entries(LISTAS).forEach(([col,k])=>(S[k]||[]).forEach(x=>{if(!x.id&&!x._id)x._id=nuevoId();pon(col,x.id||x._id,x,x.emp)}));
    Object.entries(MAPAS).forEach(([col,k])=>Object.entries(S[k]||{}).forEach(([id,v])=>pon(col,id,v,id)));
    PERIODOS.forEach(per=>Object.entries((S.cortesP||{})[per]||{}).forEach(([emp,c])=>{
      if(c.estado==='pendiente'&&!(c.hist||[]).length&&!enDocs.has(`corte|${per}_${emp}`))return; pon('corte',per+'_'+emp,c,emp)}));
    S.reqs.forEach(r=>{if(r.tipo!=='Vacaciones')pon('solicitud',r.id,r,r.emp);
      else if((r.hist||[]).length||(r.msgs||[]).length)pon('vacaciones_detalle',r.id,{hist:r.hist,msgs:r.msgs,ts:r.ts},r.emp)});
    PLACES.forEach(p=>pon('geocerca',p.id,p));
    ligados().forEach(e=>{const pid=e.cat.id;
      if(e.rol!=='Trabajador'||(e.lugares||[]).join()!=='p1'||enDocs.has('persona|'+pid))pon('persona',pid,{rol:e.rol,lugares:e.lugares},e.id);
      if((e.hoLocs||[]).length||enDocs.has('domicilio|'+pid))pon('domicilio',pid,e.hoLocs||[],e.id);
      if((e.cel&&e.cel.modelo!=='Pendiente')||enDocs.has('celular|'+pid))pon('celular',pid,e.cel,e.id);
      const acc=(S.inv||{})[e.id]; if(acc&&(acc.est!=='activo'||(acc.hist||[]).length)||enDocs.has('acceso|'+pid))pon('acceso',pid,acc,e.id);
    });
    /* mi día: recesos y lugar (las horas van en la tabla de checadas) */
    if(S.role==='trabajador'&&!S.sinFicha&&S.w&&((S.w.recesos||[]).length||S.w.ubic)){const pid=pidEmp(WID());if(pid)pon('dia',pid+'_'+TODAY,{recesos:S.w.recesos,recActivo:S.w.recActivo,cliente:S.w.cliente,ubic:S.w.ubic,ubicEnt:S.w.ubicEnt},WID())}
    pon('config','cfg',S.cfg);
    return d;
  }

  function aplicarDocs(filas){
    const por={};
    filas.forEach(r=>{(por[r.coleccion]=por[r.coleccion]||{})[r.id]=rjdbRevivir(r.data)});
    const de=col=>por[col]||{};
    if(de('config').cfg)Object.assign(S.cfg,de('config').cfg);
    Object.entries(LISTAS).forEach(([col,k])=>{const enBase=Object.values(de(col)),ids=new Set(enBase.map(x=>x.id||x._id));
      S[k]=[...(S[k]||[]).filter(x=>!ids.has(x.id||x._id)),...enBase].sort((a,b)=>(k==='ajustes'?1:-1)*((a.ts||0)-(b.ts||0)))});
    Object.entries(MAPAS).forEach(([col,k])=>{S[k]=Object.assign(S[k]||{},de(col))});
    Object.entries(de('corte')).forEach(([id,c])=>{const i=id.indexOf('_'),per=id.slice(0,i);if(S.cortesP[per])S.cortesP[per][id.slice(i+1)]=c});
    const sol=Object.values(de('solicitud'));
    S.reqs=[...S.reqs.filter(r=>!de('solicitud')[r.id]),...sol];
    S.reqs.forEach(r=>{const x=de('vacaciones_detalle')[r.id];if(r.tipo==='Vacaciones'&&x){r.hist=x.hist||[];r.msgs=x.msgs||[];if(x.ts)r.ts=x.ts}});
    const geo=Object.values(de('geocerca'));
    if(geo.length)PLACES.splice(0,PLACES.length,...geo.sort((a,b)=>(a.tipo==='Oficina'?0:1)-(b.tipo==='Oficina'?0:1)));
    S.dias={};
    Object.entries(de('dia')).forEach(([id,d])=>{const f=id.slice(-10),e=ligados().find(x=>x.cat.id===id.slice(0,-11));if(e)S.dias[e.id+'|'+f]=d});
    ligados().forEach(e=>{const pid=e.cat.id,p=de('persona')[pid];
      if(p){e.rol=p.rol||e.rol;e.lugares=p.lugares||e.lugares}
      if(de('domicilio')[pid])e.hoLocs=de('domicilio')[pid];
      if(de('celular')[pid])e.cel=de('celular')[pid];
      if(de('acceso')[pid])S.inv[e.id]=de('acceso')[pid];
    });
  }

  const estado=()=>({
    docs:documentos(),
    turnos:TURNOS,
    personas:ligados().map(e=>({pid:e.cat.id,jefePid:pidDe(e.jefe),checa:e.checa,turno:e.turno,recesoOn:e.recesoOn,receso:e.receso})),
    vacaciones:S.reqs.filter(r=>r.tipo==='Vacaciones'&&pidDe(r.emp)).map(r=>({id:r.id,pid:pidDe(r.emp),fecha:r.fecha,fin:r.fin,stage:r.stage,motivo:r.motivo,dado:!!r.dado})),
    ho:Object.fromEntries(ligados().map(e=>[e.cat.id,[...(S.hoDays[e.id]||[])]])),
    faltas:Object.fromEntries(ligados().map(e=>[e.cat.id,[...(S.faltas[e.id]||[])]])),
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
      S.faltas[e.id]=d.faltas[e.cat.id]||[];
    });
    S.reqs=S.reqs.filter(r=>r.tipo!=='Vacaciones');
    d.vacaciones.forEach(v=>{const e=porPid[v.pid];if(!e)return;
      S.reqs.push({id:v.id,tipo:'Vacaciones',emp:e.id,fecha:v.fecha,fin:v.fin,dado:!!v.dado,min:v.dado?0:rjdbDias(v.fecha,v.fin).reduce((n,f)=>n+(pYmd(f).getDay()%6?cuentaVacacion(f):0),0),ts:pYmd(v.fecha)<now()?pYmd(v.fecha):now(),cat:'',motivo:v.motivo||(v.dado?'Día dado':'Vacaciones'),stage:v.stage,msgs:[],hist:[]})});
    ligados().forEach(e=>{e.vacUsados=S.reqs.filter(r=>r.tipo==='Vacaciones'&&r.emp===e.id&&r.stage==='aprobada').reduce((n,r)=>n+r.min,0)});
  }

  async function escribir(c){
    if(c.tabla==='jornada_docs'){
      if(c.upsert.length){const {error}=await sb.from(c.tabla).upsert(c.upsert.map(r=>Object.assign({updated_at:new Date().toISOString()},r)));if(error)throw error}
      const porCol={};c.borrar.forEach(k=>{const i=k.indexOf('|');(porCol[k.slice(0,i)]=porCol[k.slice(0,i)]||[]).push(k.slice(i+1))});
      for(const [col,ids] of Object.entries(porCol)){const {error}=await sb.from(c.tabla).delete().eq('coleccion',col).in('id',ids);if(error)throw error}
      return;
    }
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
        c.upsert.forEach(r=>{const k=c.tabla==='jornada_docs'?r.coleccion+'|'+r.id:r[RJ_TABLAS[c.tabla]];base[c.tabla].set(k,r);if(c.tabla==='jornada_docs')enDocs.add(k)});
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
      /* los documentos van aparte: si falta correr sql/jornadas-todo.sql, lo demás sigue guardando */
      let filas=[];
      try{filas=await sbAll(()=>sb.from('jornada_docs').select('*').order('coleccion').order('id'));hayDocs=true}
      catch(e){hayDocs=false;console.warn('jornada_docs:',e&&e.message||e);toast('Falta correr jornadas-todo.sql: celulares, domicilios e incidencias aún no se guardan.')}
      enDocs=new Set(filas.map(r=>r.coleccion+'|'+r.id));
      if(hayDocs)aplicarDocs(filas);
      enBase=new Set(leido.turnos.map(t=>t.id));
      if(window.fijarUsuarios)fijarUsuarios();
      const pantalla=copia(rjdbFilas(estado()));
      base=rjdbBase(pantalla,{jornada_docs:new Map([...enDocs].map(k=>[k,1]))});
      /* los turnos que la base no tiene se escriben hasta que alguien los use o los cambie */
      render();
      if(!window.__rjReloj)window.__rjReloj=setInterval(()=>window.rjdbGuardar(),4000);
    }catch(e){
      console.warn('rjdbIniciar:',e&&e.message||e);
      toast('No se pudo leer la base: los cambios no se guardarán.');
    }
  };
}
