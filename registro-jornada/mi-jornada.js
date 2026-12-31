/* La jornada de cada persona: quién ve qué, desde dónde puede checar y lo que se guarda al checar.
   Las reglas son funciones puras (tests/mi-jornada.test.js); abajo va la unión con la pantalla. */

/* yo = {id de Catálogos, admin, rh}. Jefe directo es quien tiene gente a su cargo en Jornadas.
   soloMio = entró por el botón Jornadas del celular: siempre ve su propia jornada. */
function rjRol(yo,emps,soloMio){
  const me=emps.find(e=>e.cat&&e.cat.id===yo.id)||null, id=me?me.id:null;
  const role=soloMio?'trabajador':yo.admin?'admin':yo.rh?'rh':id&&emps.some(e=>e.jefe===id)?'jefe':'trabajador';
  return {role,id};
}
/* ¿se puede checar desde aquí? Sin ubicación del celular, nunca. */
function rjZona(gps,o,dist){
  if(!gps) return {ok:false,tipo:'Sin ubicación',lugar:'Sin ubicación',dist:null,det:'El celular no compartió su ubicación',msg:'Activa la ubicación de tu celular y permite el acceso para poder checar.'};
  if(o.campo!=null){ const g=gps.lat.toFixed(5)+', '+gps.lng.toFixed(5); return {ok:true,lugar:'Campo · '+o.campo,real:'Ubicación GPS',gps:g,dist:null}; }
  const cerca=l=>l.map(x=>({x,d:Math.round(dist(gps,x))})).sort((a,b)=>a.d-b.d)[0];
  const lejos=d=>d>=1000?(d/1000).toFixed(1)+' km':d+' m';
  if(o.ho){
    const h=cerca(o.hoLocs);
    if(h&&h.d<=o.radioHO) return {ok:true,lugar:'Home office · '+h.x.n,dist:h.d};
    if(o.libre) return {ok:true,fuera:true,lugar:'Home office · fuera de su domicilio',dist:h?h.d:null};
    return {ok:false,tipo:'Fuera de zona',lugar:'Fuera de tus ubicaciones',dist:h?h.d:null,det:'Día de home office: fuera de sus ubicaciones registradas',
      msg:h?`Hoy es tu día de home office: solo puedes checar dentro de tus ubicaciones registradas. Estás a ${lejos(h.d)} de «${h.x.n}».`:'Hoy es tu día de home office y no tienes domicilio registrado. Toca «Estoy en home office» para registrarlo con tu GPS.'};
  }
  const of=cerca(o.places.filter(p=>String(p.tipo||'').toLowerCase()==='oficina'));
  if(of&&of.d<=of.x.radio) return {ok:true,lugar:of.x.nombre,dist:of.d};
  return {ok:false,tipo:'Fuera de zona',lugar:'Fuera de zona',dist:of?of.d:null,det:of?`${of.d} m de ${of.x.nombre} (radio ${of.x.radio} m)`:'No hay oficina registrada',
    msg:of?`Estás fuera de la geocerca de ${of.x.nombre}: a ${lejos(of.d)} (radio permitido ${of.x.radio} m).`:'No hay una oficina registrada en Geocercas.'};
}
function rjRecesoMin(l){ return Math.round((l||[]).reduce((t,r)=>t+(r.fin?(r.fin-r.ini)/60000:0),0)); }
/* home office avisado desde el celular: se checa de una vez y se autoriza después (una sola aprobación) */
function rjHoSol(reqs,emp,f){ return reqs.find(r=>r.tipo==='Home office'&&r.emp===emp&&r.fecha===f)||null; }
function rjEsHO(programado,sol,modo){ return !!(programado||modo==='home'||(sol&&sol.stage!=='rechazada')); }
function rjHoMarca(programado,sol){ return !sol||(programado&&!sol.fuera)||sol.stage==='aprobada'?'':sol.stage==='rechazada'?'no autorizado':'por autorizar'; }
function rjApruebaHO(rol,stage,esSuJefe,esPropio){ return (stage==='jefe'||stage==='rh')&&(!esPropio||rol==='admin')&&(rol==='admin'||rol==='rh'||(rol==='jefe'&&!!esSuJefe)); }
if(typeof module!=='undefined') module.exports={rjRol,rjZona,rjRecesoMin,rjHoSol,rjEsHO,rjHoMarca,rjApruebaHO};

/* ---------------- unión con la pantalla ---------------- */
if(typeof window!=='undefined'&&typeof document!=='undefined'){
  window.RJ_SOLO_MIO=/[?&]yo=1/.test(location.search);
  window.rjYo=function(){ try{ return window.__yo||(window.parent!==window&&window.parent.rjYo?window.parent.rjYo():null); }catch(_){ return null; } };
  /* la ubicación real del celular; se vuelve a pintar solo si te moviste */
  window.rjGpsIniciar=function(){
    if(window.__rjGpsOn||!navigator.geolocation) return; window.__rjGpsOn=true;
    const pintar=()=>{ if(S.role==='trabajador'&&!document.getElementById('mdl')) render(); };
    navigator.geolocation.watchPosition(p=>{
      const antes=window.__rjGps, g={lat:p.coords.latitude,lng:p.coords.longitude,acc:Math.round(p.coords.accuracy)};
      window.__rjGps=g; if(!antes||rjDistM(antes,g)>10) pintar();
    },()=>{ window.__rjGps=null; pintar(); },{enableHighAccuracy:true,maximumAge:15000,timeout:20000});
  };
  /* la hora la pone el servidor; si no se guarda, el registro no cuenta */
  window.rjChecada=async function(k){
    if(!CON_CATALOGO||typeof sb==='undefined') return;
    const w=S.w, me=E(WID()), g=window.__rjGps, tipo={ent:'entrada',ci:'salida_comida',cf:'regreso_comida',sal:'salida'}[k];
    let r;
    try{ r=await sb.rpc('jornada_checar',{p_persona:me.cat.id,p_tipo:tipo,p_lat:g?g.lat:null,p_lng:g?g.lng:null}); }catch(e){ r={error:e}; }
    if(r.error||!r.data){
      w[k]=null; S._okShow=null; const m=String((r.error&&r.error.message)||'');
      push('No se guardó',/Ya registraste|Primero registra/.test(m)?m:'Revisa tu conexión y vuelve a intentar.','err'); render(); rjLoadFromSupabase(); return;
    }
    w[k]=new Date(r.data[tipo]);
    if(k==='ent'&&w.modo&&w.modo!=='oficina') await sb.from('jornadas').update({modalidad:w.modo}).eq('id',r.data.id);
    render();
  };
  /* lo del día que no cabe en la tabla de checadas (recesos, lugar) */
  window.rjJuntarDias=function(){
    Object.entries(S.dias||{}).forEach(([llave,d])=>{
      const i=llave.lastIndexOf('|'), emp=llave.slice(0,i), f=llave.slice(i+1);
      if(f!==TODAY){ const r=S.recs.find(x=>x.emp===emp&&x.f===f); if(r) r.rec=rjRecesoMin(d.recesos); return; }
      const w=emp===WID()?S.w:(S.wAll||(S.wAll={}))[emp]; if(!w) return;
      if(!(w.recesos||[]).length){ w.recesos=d.recesos||[]; w.recActivo=!!d.recActivo; }
      w.cliente=w.cliente||d.cliente||''; w.ubic=w.ubic||d.ubic||null; w.ubicEnt=w.ubicEnt||d.ubicEnt;
    });
  };
}
