/* ================== ORDEN Y LIMPIEZA · módulo nativo del portal ==================
   Flujo:
   - Configuración (solo administración): quién de Nuwek participa y qué tareas se revisan.
   - Rotación: un ciclo es que pasen todos; en el ciclo siguiente nadie repite el mismo día de la semana.
     El plan cubre siempre al menos 3 meses y se alarga solo.
   - El día que te toca: aviso al frente de todo el portal 30 min antes de la salida (17:30),
     pantalla con tus tareas, reporte de faltantes (texto + categoría) y avance en %.
     Se puede editar hasta las 18:15; después queda cerrado con el % alcanzado.
   - Cambios de día: se piden a un compañero y basta con que él acepte. Máximo 2 por plan de 3 meses.
   - Faltantes: lista compartida por categoría; Administración marca lo comprado.
   Guardado en Supabase (limpieza_estado) con respaldo local. Nunca pide contraseñas. */
const LP_DEF=['Tirar la basura','Vasos en su lugar','Papel de baño','Jabón de manos','Papelería completa','Mesa de comer adentro','Sillas blancas en su lugar'];
const LP_DIAS=['Lunes','Martes','Miércoles','Jueves','Viernes','Sábado','Domingo'];
const LP_DC=['Lun','Mar','Mié','Jue','Vie','Sáb','Dom'];
const LP_MES=['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'];
const LP_CATS=['Limpieza','Baño','Cocina y comedor','Papelería','Herramientas','Otro'];
/* Reglas: administración las cambia en Configuración (se guardan en LZ.reglas). Estos son los valores de inicio. */
const LP_REGLAS={dias:[0,1,2,3,4],salida:18*60,aviso:30,cierre:18*60+15,meses:3,maxCambios:2,deshacer:24};
let LP_ROL_DIAS,LP_SALIDA,LP_AVISO_MIN,LP_CIERRE,LP_MESES,LP_MAXCAMBIOS,LP_DESHACER_H;
function lzAplicarReglas(){
  const r=Object.assign({},LP_REGLAS,(typeof LZ!=='undefined'&&LZ&&LZ.reglas)||{});
  LP_ROL_DIAS=r.dias; LP_SALIDA=r.salida; LP_AVISO_MIN=r.aviso; LP_CIERRE=r.cierre; LP_MESES=r.meses; LP_MAXCAMBIOS=r.maxCambios; LP_DESHACER_H=r.deshacer;
}
const LP_KEY='nuwekLimpieza2', LP_AVISO='nuwekLimpiezaAviso';

/* Sin animaciones de entrada en los repintados: marcar tareas, filtrar o abrir modales
   vuelve a dibujar el módulo y cualquier animación se re-dispararía como un parpadeo. */
let lzAnimHasta=0;
function lzA(){ return ''; }
let LZ=null, lzTab='cal', lzMes=null, lzFiltro='', lzDia=null, lzFaltOpen=false, lzCat='', lzLocal=false, lzSaveT=null, lzCargando=false, lzCompra=null, lzCambio=null, lzCamMes=null;
lzAplicarReglas();

/* ---------- utilidades ---------- */
function lzBlank(){ return {v:2,part:{},tareas:LP_DEF.slice(),plan:null,cal:[],falt:[],cambios:[],reglas:{},respetarHO:true,aus:[],bono:[]}; }
const lzE = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
function lzPad(n){ return String(n).padStart(2,'0'); }
function lzKey(d){ return d.getFullYear()+'-'+lzPad(d.getMonth()+1)+'-'+lzPad(d.getDate()); }
function lzParse(s){ const [a,b,c]=String(s).split('-').map(Number); return new Date(a,b-1,c||1); }
function lzHoy(){ return lzKey(new Date()); }
function lzWd(d){ return (d.getDay()+6)%7; }
function lzAdD(d,n){ return new Date(d.getFullYear(),d.getMonth(),d.getDate()+n); }
function lzAhora(){ const d=new Date(); return d.getHours()*60+d.getMinutes(); }
function lzHhmm(m){ return lzPad(Math.floor(m/60))+':'+lzPad(m%60); }
function lzLarga(s){ const d=lzParse(s); return LP_DIAS[lzWd(d)]+' '+d.getDate()+' de '+LP_MES[d.getMonth()].toLowerCase(); }
function lzCorta(s){ const d=lzParse(s); return LP_DIAS[lzWd(d)].slice(0,3)+' '+d.getDate()+' '+LP_MES[d.getMonth()].slice(0,3).toLowerCase(); }
function lzPct(a){ return a&&a.t.length?Math.round(a.t.filter(t=>t.h).length*100/a.t.length):0; }
function lzFirst(n){ return String(n||'').split(' ')[0]; }
function lzIni(n){ return String(n||'?').trim().split(/\s+/).slice(0,2).map(w=>w[0]).join('').toUpperCase(); }
function lzStaff(){ return (store.activeStaff?store.activeStaff():(store.d.staff||[])).filter(u=>u&&u.name); }
function lzU(uid){ return (store.d.staff||[]).find(u=>u.id===uid)||null; }
/* quién soy: solo personal de Nuwek con sesión (nunca clientes) */
function lzYo(){ try{ if(window.CLIENT_ONLY||typeof session==='undefined'||!session) return ''; return lzU(currentUser)?currentUser:''; }catch(_){ return ''; } }
function lzNom(uid,resp){ const u=lzU(uid); return String((u&&u.name)||resp||'—').trim(); }
function lzNm(a){ return a?lzNom(a.uid,a.nom):'—'; }
function lzEsAdm(uid){ const u=lzU(uid); return !!u&&(u.perm==='gerencia'||u.perm==='gerente'); }
function lzParticipa(u){ const p=(LZ.part||{})[u.id]; return p===undefined?!(u.perm==='gerencia'||u.perm==='gerente'):!!p; }
function lzAsig(f){ return (LZ.cal||[]).find(a=>a.f===f)||null; }
/* un día se cierra solo: los pasados, y hoy después de las 18:15 */
/* en medio día todo se recorre a la hora de salida de ese día */
function lzSalidaDe(f){ const s=medioDia(f); if(!s) return LP_SALIDA; const [h,m]=s.split(':').map(Number); return h*60+m; }
function lzCierreDe(f){ return lzSalidaDe(f)+(LP_CIERRE-LP_SALIDA); }
function lzCerrado(a){ const h=lzHoy(); return a.f<h||(a.f===h&&lzAhora()>=lzCierreDe(h)); }
function lzEditable(a){ return !!a&&a.uid===lzYo()&&a.f===lzHoy()&&!lzCerrado(a); }
function lzFaltPend(){ return (LZ.falt||[]).filter(x=>!x.c).length; }
function lzOrden(l){ return l.slice().sort((a,b)=>a.f<b.f?-1:a.f>b.f?1:0); }

/* ---------- cargar / guardar ---------- */
async function lzLoad(silencio){
  if(lzCargando) return; lzCargando=true;
  try{
    let est=null, desdeBase=false;
    if(typeof dbLoadLimpieza==='function'){ est=await dbLoadLimpieza(); if(est&&est.v!==2) est=null; desdeBase=!!est; }
    if(!est){ try{ est=JSON.parse(localStorage.getItem(LP_KEY)||'null'); }catch(_){ est=null; } }
    lzLocal=!desdeBase;
    LZ=est?Object.assign(lzBlank(),est):lzBlank();
    lzAplicarReglas();
    lzAusDeJornadas(await lzLeerJornadas());
    await lzLeerFestivos();
    if(!lzMes) lzMes=lzHoy().slice(0,7);
    if([lzExtender(),lzAjustar()>0].some(Boolean)) lzSave();
  }finally{ lzCargando=false; }
  if(silencio){ lzMenuRefresh(); if(typeof view!=='undefined'&&view==='limpieza') render(); }
  else render();
}
function lzSave(){
  clearTimeout(lzSaveT); lzGuardando=true;
  lzSaveT=setTimeout(async()=>{
    try{ localStorage.setItem(LP_KEY,JSON.stringify(LZ)); }catch(_){}
    if(typeof dbSaveLimpieza==='function'){ const ok=await dbSaveLimpieza(LZ); lzLocal=!ok; }
    lzGuardando=false; lzSyncEn=Date.now();
  },700);
}
function lzTouch(){ lzSave(); render(); }
/* Se pone al día solo con lo que guardó el resto del equipo (cuando hay base de datos).
   No interrumpe: se salta si hay un guardado en curso, una ventana abierta o alguien escribiendo. */
let lzSyncEn=0, lzGuardando=false;
async function lzSync(){
  if(lzLocal||lzCargando||lzGuardando||lzArrastrando||lzEdit||lzFaltOpen||lzCompra||lzCambio||typeof dbLoadLimpieza!=='function'||document.hidden) return;
  if(Date.now()-lzSyncEn<25000) return; lzSyncEn=Date.now();
  const ae=document.activeElement; if(ae&&/^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName)) return;
  const est=await dbLoadLimpieza(); if(!est||est.v!==2||lzGuardando) return;
  const aus=await lzLeerJornadas(); await lzLeerFestivos(); if(lzGuardando) return;
  const antes=JSON.stringify(LZ), nuevo=Object.assign(lzBlank(),est), viejo=LZ;
  LZ=nuevo; lzAplicarReglas(); if(aus) lzAusDeJornadas(aus); else LZ.aus=viejo.aus;
  const movidos=lzAjustar(); if(movidos) lzSave(); else if(JSON.stringify(LZ)===antes) return;
  lzMenuRefresh();
  if(typeof view!=='undefined'&&view==='limpieza') render();
}
function lzSetTab(k){ lzEdit=null; lzTab=k; lzDia=null; lzFaltOpen=false; lzCompra=null; lzCambio=null; lzCat=''; lzAnimHasta=Date.now()+600; render(); }

/* ---------- rotación ---------- */
/* Reparte un ciclo: cada lugar (día de la semana) a una persona que NO tuvo ese mismo día
   en su turno anterior. «orden» va de quien lleva más tiempo sin turno a quien menos. */
function lzCasar(wds, orden, ult){
  const n=wds.length, res=new Array(n), usado={}; let pasos=0;
  const dfs=i=>{
    if(i===n) return true; if(++pasos>40000) return false;
    for(const u of orden){
      if(usado[u]) continue; if(ult[u]&&ult[u].wd===wds[i]) continue;
      usado[u]=1; res[i]=u; if(dfs(i+1)) return true; usado[u]=0;
    }
    return false;
  };
  return dfs(0)?res:orden.slice();
}
/* Genera ciclos completos desde «desde» hasta cubrir «hasta», respetando el historial «base». */
function lzArmar(base, desde, hasta, personas){
  const ult={}; lzOrden(base).forEach(a=>{ ult[a.uid]={f:a.f,wd:lzWd(lzParse(a.f))}; });
  let d=desde; const out=[];
  const sig=()=>{ while(LP_ROL_DIAS.indexOf(lzWd(d))<0||esFestivo(lzKey(d))) d=lzAdD(d,1); const r=d; d=lzAdD(d,1); return r; };
  for(let g=0;g<300;g++){
    const dias=personas.map(()=>sig());
    const orden=personas.slice().sort((a,b)=>{ const x=(ult[a]||{}).f||'', y=(ult[b]||{}).f||''; return x<y?-1:x>y?1:personas.indexOf(a)-personas.indexOf(b); });
    const quien=lzCasar(dias.map(lzWd), orden, ult);
    dias.forEach((s,i)=>{ const u=quien[i], f=lzKey(s); out.push({f,uid:u,nom:lzNom(u),t:(LZ.tareas||[]).map(n=>({n,h:false})),finEn:null}); ult[u]={f,wd:lzWd(s)}; });
    if(dias[dias.length-1]>=hasta) break;
  }
  return out;
}
function lzHorizonte(){ const h=lzParse(lzHoy()); return new Date(h.getFullYear(),h.getMonth()+LP_MESES,h.getDate()); }
/* el plan siempre cubre 3 meses hacia adelante: si se quedó corto, agrega ciclos */
function lzExtender(){
  if(!LZ||!LZ.plan||!(LZ.cal||[]).length) return false;
  const per=(LZ.plan.personas||[]).filter(u=>lzU(u)); if(per.length<2) return false;
  const cal=lzOrden(LZ.cal), fin=lzParse(cal[cal.length-1].f), hasta=lzHorizonte();
  if(fin>=hasta) return false;
  const h=lzParse(lzHoy()), ini=lzAdD(fin,1);
  LZ.cal=cal.concat(lzArmar(cal, ini<h?h:ini, hasta, per));
  return true;
}
/* nadie repite el mismo día de la semana en turnos seguidos */
function lzValida(cal){
  const g={}; lzOrden(cal||[]).forEach(a=>{ (g[a.uid]=g[a.uid]||[]).push(a); });
  return Object.keys(g).every(u=>g[u].every((a,i)=>!i||lzWd(lzParse(a.f))!==lzWd(lzParse(g[u][i-1].f))));
}
function lzTurnosEnFestivo(){ return (LZ.cal||[]).filter(a=>a.f>lzHoy()&&esFestivo(a.f)); }
function lzPlanDesfasado(){
  if(!LZ.plan) return false;
  if(lzTurnosEnFestivo().length) return true;
  const a=lzStaff().filter(lzParticipa).map(u=>u.id).sort().join(), b=(LZ.plan.personas||[]).slice().sort().join();
  return a!==b||(LZ.plan.dias||LP_REGLAS.dias).join()!==LP_ROL_DIAS.join();
}
function lzGenerarPlan(){
  if(!lzEsAdm(lzYo())) return;
  const per=lzStaff().filter(lzParticipa).map(u=>u.id);
  if(per.length<2){ alert('Se necesitan al menos 2 personas participando.'); return; }
  const h=lzHoy(), hayHoy=!!lzAsig(h);
  if(!confirm((LZ.plan?'Se actualizará el plan':'Se generará el plan')+' con '+per.length+' personas, los días '+LP_ROL_DIAS.map(i=>LP_DC[i]).join(', ')+', para los próximos '+LP_MESES+' meses.'+(LZ.plan?'\n\nLo ya pasado se conserva; los turnos futuros se vuelven a repartir y se cancelan los cambios pendientes.':'')+'\n\n¿Continuar?')) return;
  const hist=lzOrden((LZ.cal||[]).filter(a=>a.f<=h));
  const desde=(hayHoy||lzAhora()>=lzCierreDe(h))?lzAdD(lzParse(h),1):lzParse(h);
  const nuevo=lzArmar(hist, desde, lzHorizonte(), per);
  LZ.cal=hist.concat(nuevo);
  LZ.plan={dias:LP_ROL_DIAS.slice(), personas:per.slice(), desde:(LZ.plan&&LZ.plan.desde)||(nuevo[0]||{}).f||h, act:h+'T'+lzHhmm(lzAhora()), por:lzYo()};
  (LZ.cambios||[]).forEach(c=>{ if(c.est==='pend') c.est='canc'; if(c.est==='ok') c.okEn=null; });
  lzAjustar();
  lzTab='cal'; lzDia=null; lzMes=h.slice(0,7);
  shareToast('Plan listo: '+nuevo.length+' turnos hasta el '+lzCorta(nuevo[nuevo.length-1].f));
  lzTouch();
}
/* si cambian las tareas, los días que aún no empiezan toman la lista nueva */
function lzSyncTareas(){
  const h=lzHoy();
  (LZ.cal||[]).forEach(a=>{ if(a.f>h||(a.f===h&&!lzCerrado(a)&&!a.t.some(t=>t.h))) a.t=(LZ.tareas||[]).map(n=>({n,h:false})); });
}

/* ---------- disponibilidad: home office, vacaciones y faltas ----------
   Un registro por persona y rango en LZ.aus: {id,uid,tipo:'ho'|'vac'|'falta',de,a}.
   No se captura aquí: viene de Jornadas (tabla jornada_ausencias); solo lo aprobado. */
function lzAusDeJornadas(rows){
  if(!LZ||!Array.isArray(rows)) return;
  LZ.aus=rows.filter(r=>r.estado==='aprobada'&&(r.tipo==='home'||r.tipo==='vacaciones'||r.tipo==='falta'))
    .map(r=>({id:r.id,uid:r.persona_id,tipo:{home:'ho',vacaciones:'vac',falta:'falta'}[r.tipo],de:r.desde,a:r.hasta}))
    .sort((x,y)=>x.id<y.id?-1:x.id>y.id?1:0);
}
async function lzLeerFestivos(){ const x=typeof dbLoadFestivos==='function'?await dbLoadFestivos():null; if(x) festivosCargar(x); }
async function lzLeerJornadas(){ return typeof dbLoadAusencias==='function'?dbLoadAusencias(lzHoy()):null; }
const LP_AUS={ho:'Home office',vac:'Vacaciones',falta:'No vino'};
function lzAus(uid,f,tipo){ return (LZ.aus||[]).some(r=>r.uid===uid&&r.tipo===tipo&&f>=r.de&&f<=r.a); }
/* motivo por el que se sabe de antemano que no puede ese día ('' = sí puede) */
function lzFuera(uid,f){ return lzAus(uid,f,'vac')?'vac':(LZ.respetarHO!==false&&lzAus(uid,f,'ho'))?'ho':''; }
function lzMovible(a){ const h=lzHoy(); return !a.fijo&&(a.f>h||(a.f===h&&!lzCerrado(a)&&!a.t.some(t=>t.h))); }
function lzCancelaPend(fechas){ (LZ.cambios||[]).forEach(c=>{ if(c.est==='pend'&&(fechas.indexOf(c.a.f)>=0||fechas.indexOf(c.b.f)>=0)) c.est='canc'; }); }
/* HO o vacaciones: el turno se intercambia solo con el siguiente que sí pueda. No descuenta cambios. */
function lzAjustar(){
  if(!LZ||!LZ.plan) return 0;
  const cal=lzOrden(LZ.cal||[]); let n=0;
  cal.forEach(a=>{
    const motivo=lzMovible(a)?lzFuera(a.uid,a.f):''; if(!motivo) return;
    const sirve=b=>b.uid!==a.uid&&lzMovible(b)&&!lzFuera(b.uid,a.f)&&!lzFuera(a.uid,b.f);
    const b=cal.find(x=>x.f>a.f&&sirve(x))||cal.slice().reverse().find(x=>x.f<a.f&&sirve(x)); if(!b) return;
    lzCancelaPend([a.f,b.f]);
    LZ.cambios.push({id:Date.now().toString(36)+(n++), a:{f:a.f,uid:a.uid}, b:{f:b.f,uid:b.uid}, est:'auto', por:'', en:lzHoy(), motivo, visto:{}});
    lzCamSwap(a,b);
  });
  return n;
}
/* cambios que le quedan a alguien: los del periodo, más/menos por «Te cubro», menos los que ya pidió. Nunca baja de 0. */
function lzRestantes(uid){
  const bl=lzBloque(lzHoy()), bono=(LZ.bono||[]).filter(x=>x.uid===uid&&lzBloque(x.en)===bl).reduce((s,x)=>s+x.n,0);
  return Math.max(0,LP_MAXCAMBIOS+bono-lzCambiosUsados(uid));
}
/* ¿puedo cubrir el turno de ese día? Solo hoy, mientras siga abierto, y si quien tocaba está marcado como «No vino» */
function lzPuedeCubrir(f){
  const a=lzAsig(f), yo=lzYo(), u=lzU(yo);
  return !!a&&!!u&&f===lzHoy()&&!lzCerrado(a)&&a.uid!==yo&&lzAus(a.uid,f,'falta')&&!lzAus(yo,f,'falta')&&lzParticipa(u);
}
/* «Te cubro»: hago el turno de hoy y quien faltó toma mi siguiente turno. Si tenía cambios, él pierde 1 y yo gano 1. */
function lzCubrir(f){
  if(!lzPuedeCubrir(f)) return;
  const a=lzAsig(f), yo=lzYo(), aus=a.uid, quien=lzFirst(lzNm(a)), h=lzHoy();
  const b=lzOrden(LZ.cal).find(x=>x.f>h&&x.uid===yo), gana=lzRestantes(aus)>0;
  if(!confirm('Cubres hoy a '+quien+'.'+(b?'\n\n'+quien+' toma tu turno del '+lzLarga(b.f)+'.':'')+(gana?'\n\nGanas 1 cambio y '+quien+' pierde 1.':'\n\n'+quien+' ya no tiene cambios: nadie gana ni pierde.')+'\n\n¿Confirmas?')) return;
  if(b){ lzCamSwap(a,b); b.fijo=true; } else { a.uid=yo; a.nom=lzNom(yo); }
  a.fijo=true; lzCancelaPend(b?[a.f,b.f]:[a.f]);
  LZ.cambios.push({id:Date.now().toString(36), a:{f:a.f,uid:aus}, b:{f:b?b.f:null,uid:yo}, est:'cubre', por:yo, en:h, gana});
  if(gana){ LZ.bono=LZ.bono||[]; LZ.bono.push({uid:yo,n:1,en:h},{uid:aus,n:-1,en:h}); }
  shareToast('Gracias: hoy cubres a '+quien); lzTouch(); lzMenuRefresh();
}
function lzVisto(id){ const c=(LZ.cambios||[]).find(x=>x.id===id); if(!c) return; c.visto=c.visto||{}; c.visto[lzYo()]=true; lzTouch(); }

/* ---------- cambios de día ---------- */
function lzBloque(f){
  const a=lzParse((LZ.plan&&LZ.plan.desde)||lzHoy()), b=lzParse(f);
  const m=(b.getFullYear()-a.getFullYear())*12+(b.getMonth()-a.getMonth())-(b.getDate()<a.getDate()?1:0);
  return Math.floor(m/LP_MESES);
}
/* Estados de una solicitud: pend (esperando), ok (aceptada), no (rechazada), canc (cancelada), des (deshecha).
   Una pendiente caduca sola cuando llega el primero de los dos días: «hoy» ya no se cambia. */
function lzCamMin(c){ return c.a.f<c.b.f?c.a.f:c.b.f; }
function lzCamPend(c){ return c.est==='pend'&&lzCamMin(c)>lzHoy(); }
function lzCamEst(c){ return c.est==='pend'&&!lzCamPend(c)?'cad':c.est; }
/* cupo: se le cuenta a quien pide. Cuentan las pendientes y las aceptadas; rechazada, cancelada, caducada o deshecha lo devuelven */
function lzCambiosUsados(uid){ const bl=lzBloque(lzHoy()); return (LZ.cambios||[]).filter(c=>c.por===uid&&(lzCamPend(c)||c.est==='ok')&&lzBloque(c.en)===bl).length; }
function lzEnCambio(f){ return (LZ.cambios||[]).some(c=>lzCamPend(c)&&(c.a.f===f||c.b.f===f)); }
function lzPedidosAMi(){ const yo=lzYo(); return (LZ.cambios||[]).filter(c=>lzCamPend(c)&&c.b.uid===yo); }
function lzCamOpciones(f){
  const h=lzHoy(), yo=lzYo(), lim=lzKey(lzAdD(lzParse(f),28)), ini=lzKey(lzAdD(lzParse(f),-28));
  return lzOrden((LZ.cal||[]).filter(o=>o.f>h&&o.f>=ini&&o.f<=lim&&o.uid!==yo&&!lzEnCambio(o.f)&&!lzFuera(yo,o.f)&&!lzFuera(o.uid,f)));
}
function lzCambioOpen(f){ const a=lzAsig(f); if(!a||a.uid!==lzYo()||f<=lzHoy()||lzEnCambio(f)||lzRestantes(lzYo())<=0) return; lzCambio={de:f,con:null,q:''}; render(); setTimeout(()=>{ const e=document.getElementById('lpx-q'); if(e) e.focus(); },30); }
function lzCambioClose(){ lzCambio=null; render(); }
function lzCambioElegir(f2){ if(!lzCambio) return; lzCambio.con=f2; const g=document.getElementById('lpx-grid'), y=g?g.scrollTop:0; render(); lzCambioFiltro(lzCambio.q||''); const g2=document.getElementById('lpx-grid'); if(g2) g2.scrollTop=y; }
function lzPedir(){
  if(!lzCambio||!lzCambio.con) return;
  const yo=lzYo(), mio=lzAsig(lzCambio.de), otro=lzAsig(lzCambio.con), h=lzHoy();
  if(!mio||!otro||mio.uid!==yo||otro.uid===yo||mio.f<=h||otro.f<=h||lzEnCambio(mio.f)||lzEnCambio(otro.f)||lzRestantes(yo)<=0||lzFuera(yo,otro.f)||lzFuera(otro.uid,mio.f)){ lzCambio=null; shareToast('Ya no se puede pedir ese cambio'); render(); return; }
  LZ.cambios.push({id:Date.now().toString(36), a:{f:mio.f,uid:mio.uid}, b:{f:otro.f,uid:otro.uid}, est:'pend', por:yo, en:h, okEn:null});
  lzCambio=null; shareToast('Solicitud enviada a '+lzFirst(lzNm(otro))); lzTouch(); lzMenuRefresh();
}
function lzCamSwap(A,B){ const u=A.uid, n=A.nom; A.uid=B.uid; A.nom=B.nom; B.uid=u; B.nom=n; }
function lzAceptar(id){
  const c=(LZ.cambios||[]).find(x=>x.id===id); if(!c||!lzCamPend(c)||c.b.uid!==lzYo()) return;
  const A=lzAsig(c.a.f), B=lzAsig(c.b.f);
  if(!A||!B||A.uid!==c.a.uid||B.uid!==c.b.uid){ c.est='canc'; shareToast('Ya no se puede: ese turno cambió'); lzTouch(); return; }
  if(!confirm('Te tocará el '+lzLarga(A.f)+' y a '+lzFirst(lzNm(A))+' el '+lzLarga(B.f)+'.\n\n¿Aceptar el cambio?')) return;
  lzCamSwap(A,B); c.est='ok'; c.okEn=Date.now(); shareToast('Cambio aceptado: ahora te toca el '+lzCorta(A.f));
  if(lzDia){ lzDia=null; lzTab='cal'; lzMes=A.f.slice(0,7); }   // ese día ya no es tuyo: de vuelta al calendario
  lzTouch(); lzMenuRefresh();
}
function lzRechazar(id){ const c=(LZ.cambios||[]).find(x=>x.id===id); if(!c||!lzCamPend(c)||c.b.uid!==lzYo()) return; c.est='no'; shareToast('Cambio rechazado'); lzTouch(); lzMenuRefresh(); }
function lzCancelar(id){ const c=(LZ.cambios||[]).find(x=>x.id===id); if(!c||!lzCamPend(c)||c.por!==lzYo()) return; c.est='canc'; shareToast('Solicitud cancelada'); lzTouch(); }
/* deshacer gratis: cualquiera de los dos, dentro de las 24 h de aceptado y mientras ninguno de los dos días haya llegado */
function lzCamHorasDeshacer(c){
  const yo=lzYo(); if(c.est!=='ok'||!c.okEn||(yo!==c.a.uid&&yo!==c.b.uid)) return 0;
  const A=lzAsig(c.a.f), B=lzAsig(c.b.f); if(!A||!B||A.uid!==c.b.uid||B.uid!==c.a.uid||lzCamMin(c)<=lzHoy()) return 0;
  const ms=LP_DESHACER_H*3600000-(Date.now()-c.okEn); return ms>0?Math.max(1,Math.ceil(ms/3600000)):0;
}
function lzDeshacer(id){
  const c=(LZ.cambios||[]).find(x=>x.id===id); if(!c||!lzCamHorasDeshacer(c)) return;
  if(!confirm('Se deshace el cambio: '+lzNom(c.a.uid)+' regresa al '+lzLarga(c.a.f)+' y '+lzNom(c.b.uid)+' al '+lzLarga(c.b.f)+'.\n\nNo le cuenta a nadie como cambio usado. ¿Deshacer?')) return;
  lzCamSwap(lzAsig(c.a.f),lzAsig(c.b.f)); c.est='des'; c.desPor=lzYo(); shareToast('Cambio deshecho'); lzTouch();
}
function lzCamTag(c){ const e=lzCamEst(c); if(e==='auto') return '<span class="limpieza-tag">Automático · '+LP_AUS[c.motivo]+'</span>'; if(e==='cubre') return '<span class="limpieza-tag ok">Te cubro</span>'; return e==='pend'?'<span class="limpieza-tag pend">Esperando respuesta</span>':e==='ok'?'<span class="limpieza-tag ok">Aceptado</span>':e==='no'?'<span class="limpieza-tag no">Rechazado</span>':e==='des'?'<span class="limpieza-tag">Deshecho</span>':e==='cad'?'<span class="limpieza-tag">Caducó sin respuesta</span>':'<span class="limpieza-tag">Cancelado</span>'; }

/* ---------- vistas ---------- */
function limpiezaView(){
  if(!LZ){ setTimeout(()=>lzLoad(),0); return `<div class="limpieza-card${lzA()}">Cargando el rol de limpieza…</div>`; }
  const adm=lzEsAdm(lzYo());
  if((lzTab==='equipo'&&!adm)||['cal','falt','equipo'].indexOf(lzTab)<0) lzTab='cal';
  if(lzDia) return `<div class="limpieza-wrap">${lzViewDia()}</div>`;
  const tabs=[['cal','📅 Calendario',lzPedidosAMi().length],['falt','🧺 Faltantes',lzFaltPend()]];
  if(adm) tabs.push(['equipo','⚙️ Configuración']);
  return `<div class="limpieza-wrap">
    <div class="subnav" id="subnav"><span class="subnav-ind" aria-hidden="true"></span>${tabs.map(([k,l,n])=>`<button class="${lzTab===k?'active':''}" onclick="lzSetTab('${k}')">${l}${n?` <span class="limpieza-n">${n}</span>`:''}</button>`).join('')}</div>
    <div class="limpieza-head"><div class="op-hello">
      <h2>Orden y limpieza</h2>
      <div class="muted">Turnos del equipo, tareas del día y faltantes · <b>${lzE(lzNom(lzYo()))}</b>${adm?' · administración':''} · ${lzLocal?'● Solo este navegador':'✓ Sincronizado con el equipo'}</div>
    </div></div>
    ${!LZ.plan&&lzTab!=='equipo'?`<div class="limpieza-note">📌 Aún no hay plan de limpieza. ${adm?'Ve a <b>Configuración</b> para generarlo.':'Administración lo genera en Configuración.'}</div>`:''}
    ${lzTab==='falt'?lzViewFalt():lzTab==='cal'?lzViewCal():lzViewEquipo()}
  </div>`;
}
function lzCambioTxt(c){
  if(c.est==='cubre') return `<b>${lzE(lzFirst(lzNom(c.b.uid)))}</b> cubrió a <b>${lzE(lzFirst(lzNom(c.a.uid)))}</b> el ${lzE(lzCorta(c.a.f))}${c.b.f?`, que toma el ${lzE(lzCorta(c.b.f))}`:''}`;
  return `<b>${lzE(lzFirst(lzNom(c.a.uid)))}</b> ${lzE(lzCorta(c.a.f))} ⇄ <b>${lzE(lzFirst(lzNom(c.b.uid)))}</b> ${lzE(lzCorta(c.b.f))}`; }
/* lo que acompaña al calendario: solicitudes que me hicieron (arriba) y mis cambios + resumen de administración (abajo) */
function lzCalArriba(){
  const pedidos=lzPedidosAMi(), yo=lzYo(), h=lzHoy(), a=lzAsig(h);
  const cubre=lzPuedeCubrir(h)?`<div class="limpieza-card"><h3>${lzE(lzFirst(lzNm(a)))} no vino hoy</h3><div class="limpieza-bar"><span class="limpieza-sub">¿Haces tú la limpieza de hoy?</span><span class="sp"></span><button class="btn" onclick="lzCubrir('${h}')">🤝 Te cubro</button></div></div>`:'';
  const movidos=(LZ.cambios||[]).filter(c=>c.est==='auto'&&(c.a.uid===yo||c.b.uid===yo)&&!(c.visto||{})[yo]&&(c.a.f>=h||c.b.f>=h));
  const aviso=movidos.length?`<div class="limpieza-card"><h3>Tu turno se movió</h3><ul class="limpieza-mini">${movidos.map(c=>`<li><span>Ahora te toca el <b>${lzE(lzCorta(c.a.uid===yo?c.b.f:c.a.f))}</b> (antes ${lzE(lzCorta(c.a.uid===yo?c.a.f:c.b.f))}) · por ${LP_AUS[c.motivo].toLowerCase()} de ${lzE(lzFirst(lzNom(c.a.uid)))}</span><button class="btn ghost sm" onclick="lzVisto('${c.id}')">Entendido</button></li>`).join('')}</ul></div>`:'';
  if(!pedidos.length) return cubre+aviso;
  return cubre+aviso+`<div class="limpieza-card${lzA()}"><h3>Te piden un cambio de día</h3><ul class="limpieza-mini">${pedidos.map(c=>`<li><span><b>${lzE(lzFirst(lzNom(c.a.uid)))}</b> te propone: tú el <b>${lzE(lzCorta(c.a.f))}</b> y ${lzE(lzFirst(lzNom(c.a.uid)))} tu ${lzE(lzCorta(c.b.f))}</span><span style="display:flex;gap:5px"><button class="btn ghost sm" onclick="lzRechazar('${c.id}')">No</button><button class="btn sm" onclick="lzAceptar('${c.id}')">Aceptar</button></span></li>`).join('')}</ul></div>`;
}
function lzCalAbajo(){
  const yo=lzYo();
  const mis=(LZ.cambios||[]).filter(c=>c.por===yo||((c.b.uid===yo||c.a.uid===yo&&(c.est==='auto'||c.est==='cubre'))&&c.est!=='pend')).slice(-5).reverse();
  return mis.length?`<div class="limpieza-card${lzA(2)}"><h3>Mis cambios de día <span class="limpieza-tag">Me quedan ${lzRestantes(yo)}</span></h3><ul class="limpieza-mini">${mis.map(c=>{ const hd=lzCamHorasDeshacer(c); return `<li><span>${lzCambioTxt(c)}</span><span style="display:flex;gap:6px;align-items:center">${lzCamTag(c)}${lzCamPend(c)&&c.por===yo?`<button class="btn ghost sm" onclick="lzCancelar('${c.id}')">Cancelar</button>`:''}${hd?`<button class="btn ghost sm" title="Gratis: no cuenta como cambio usado" onclick="lzDeshacer('${c.id}')">Deshacer · quedan ${hd} h</button>`:''}</span></li>`; }).join('')}</ul></div>`:'';
}
function lzAdminBox(){
  const mes=lzHoy().slice(0,7), dm=(LZ.cal||[]).filter(x=>x.f.indexOf(mes)===0&&lzCerrado(x));
  const ok=dm.filter(x=>lzPct(x)===100).length, inc=dm.length-ok, pr=dm.length?Math.round(dm.reduce((s,x)=>s+lzPct(x),0)/dm.length):0;
  const av=(LZ.cal||[]).filter(x=>lzCerrado(x)&&lzPct(x)<100).sort((x,y)=>x.f<y.f?1:-1).slice(0,6);
  return `<div class="limpieza-card${lzA()}">
    <h3>Resumen · ${LP_MES[lzParse(lzHoy()).getMonth()]}</h3>
    <div class="limpieza-kpis"><div class="limpieza-kpi"><b>${ok}</b><span>Días completos</span></div><div class="limpieza-kpi"><b>${inc}</b><span>Días incompletos</span></div><div class="limpieza-kpi"><b>${pr}%</b><span>Cumplimiento promedio</span></div></div>
    <h4>Días incompletos</h4>
    ${av.length?`<ul class="limpieza-mini">${av.map(x=>`<li><span>${lzE(lzNm(x))} · ${lzE(lzCorta(x.f))}</span><span class="limpieza-tag no">${lzPct(x)}%</span></li>`).join('')}</ul>`:'<div class="limpieza-empty">Nadie ha dejado su día incompleto.</div>'}
  </div>`;
}

/* ---------- faltantes ---------- */
function lzFaltForm(pre){
  return `<div class="limpieza-row"><input id="${pre}-fn" type="text" placeholder="¿Qué hace falta? Ej. jabón, papel, tijeras…" onkeydown="if(event.key==='Enter'){event.preventDefault();lzFaltAdd('${pre}')}"></div>
    <div class="limpieza-chips" style="margin:6px 0">${LP_CATS.map(c=>`<button class="limpieza-chip ${lzCat===c?'on':''}" onclick="lzCatSet('${c}',this)">${c}</button>`).join('')}</div>
    <div class="limpieza-err" id="${pre}-err"></div>`;
}
/* la categoría se elige sin redibujar, para no borrar lo que se está escribiendo */
function lzCatSet(c,el){ lzCat=c; el.parentNode.querySelectorAll('.limpieza-chip').forEach(b=>b.classList.toggle('on',b===el)); }
function lzFaltAdd(pre){
  const n=String(val(pre+'-fn')||'').trim();
  const err=m=>{ const e=document.getElementById(pre+'-err'); if(e) e.textContent=m; };
  if(!n){ err('Escribe qué hace falta.'); return; }
  if(!lzCat){ err('Elige una categoría.'); return; }
  const dup=(LZ.falt||[]).find(x=>!x.c&&x.n.toLowerCase()===n.toLowerCase());
  if(dup){ err('«'+dup.n+'» ya está en la lista (lo anotó '+lzFirst(lzNom(dup.por))+').'); return; }
  LZ.falt.push({id:Date.now().toString(36),n,cat:lzCat,por:lzYo(),f:lzHoy(),c:false,cPor:null,cEn:null,costo:null});
  shareToast('Anotado en '+lzCat);
  lzCat='';
  lzTouch();
  setTimeout(()=>{ const el=document.getElementById(pre+'-fn'); if(el) el.focus(); },30);
}
function lzPesos(n){ return '$'+(+n||0).toLocaleString('es-MX',{minimumFractionDigits:2,maximumFractionDigits:2}); }
/* Dos vistas: el equipo anota y ve la lista; Administración además registra la compra (fecha y costo).
   Cada compra queda con cEn (fecha), costo y cPor: es lo que leerá el módulo de Finanzas. */
function lzViewFalt(){
  const yo=lzYo(), adm=lzEsAdm(yo);
  const pend=(LZ.falt||[]).filter(x=>!x.c), comp=(LZ.falt||[]).filter(x=>x.c).sort((a,b)=>a.cEn<b.cEn?1:-1);
  const mes=lzHoy().slice(0,7), gasto=comp.filter(x=>String(x.cEn||'').indexOf(mes)===0).reduce((t,x)=>t+(+x.costo||0),0);
  const lista=LP_CATS.map(cat=>{ const xs=pend.filter(x=>x.cat===cat); if(!xs.length) return ''; return `<h4>${cat} <span class="limpieza-tag">${xs.length}</span></h4><ul class="limpieza-mini">${xs.map(x=>`<li><span><b>${lzE(x.n)}</b><br><span style="font-size:.66rem;color:var(--mut)">Lo anotó ${lzE(lzFirst(lzNom(x.por)))} · ${lzE(lzCorta(x.f))}</span></span><span style="display:flex;gap:5px;align-items:center">${adm?`<button class="btn sm" onclick="lzCompraOpen('${x.id}')">✓ Comprado</button>`:''}${(x.por===yo||adm)?`<button class="limpieza-x" title="Quitar" onclick="lzFaltDel('${x.id}')">×</button>`:''}</span></li>`).join('')}</ul>`; }).join('');
  return `<div class="limpieza-card${lzA()}">
    <h3>Anotar qué hace falta</h3>
    ${lzFaltForm('lpf')}
    <div class="limpieza-bar"><span class="sp"></span><button class="btn" onclick="lzFaltAdd('lpf')">＋ Agregar a la lista</button></div>
  </div>
  <div class="limpieza-card${lzA(2)}">
    <h3>${adm?'Por comprar':'Lista de faltantes'} <span class="limpieza-tag ${pend.length?'pend':'ok'}">${pend.length?pend.length+' pendiente'+(pend.length>1?'s':''):'Nada pendiente'}</span></h3>
    <div class="limpieza-sub">${adm?'Cuando compres algo, márcalo y registra la fecha y el costo.':'Administración lo compra y lo marca aquí. Puedes quitar lo que tú anotaste.'}</div>
    ${lista||'<div class="limpieza-empty">No hay faltantes anotados.</div>'}
  </div>
  ${comp.length?`<div class="limpieza-card${lzA(3)}">
    <h3>Ya comprado <span class="limpieza-tag ok">${comp.length}</span>${adm?` <span class="limpieza-tag">Este mes: ${lzPesos(gasto)}</span>`:''}</h3>
    <ul class="limpieza-mini">${comp.slice(0,adm?60:12).map(x=>`<li><span><b>${lzE(x.n)}</b> <span class="limpieza-tag">${lzE(x.cat)}</span><br><span style="font-size:.66rem;color:var(--mut)">Comprado el ${lzE(lzCorta(x.cEn))}${adm?' por '+lzE(lzFirst(lzNom(x.cPor))):''}</span></span>${adm?`<span style="display:flex;gap:8px;align-items:center"><b>${lzPesos(x.costo)}</b><button class="btn ghost sm" title="Corregir fecha o costo" onclick="lzCompraOpen('${x.id}')">Editar</button></span>`:''}</li>`).join('')}</ul>
  </div>`:''}${lzCompra?lzCompraModal():''}`;
}
function lzFaltDel(id){ const x=(LZ.falt||[]).find(y=>y.id===id); if(!x||x.c||(x.por!==lzYo()&&!lzEsAdm(lzYo()))) return; if(!confirm('¿Quitar «'+x.n+'» de la lista?')) return; LZ.falt=LZ.falt.filter(y=>y.id!==id); lzTouch(); }
/* registro de compra (solo administración) */
function lzCompraOpen(id){ if(!lzEsAdm(lzYo())) return; lzCompra=id; render(); setTimeout(()=>{ const el=document.getElementById('lpc-costo'); if(el){ el.focus(); el.select(); } },30); }
function lzCompraClose(){ lzCompra=null; render(); }
function lzCompraModal(){
  const x=(LZ.falt||[]).find(y=>y.id===lzCompra); if(!x) return '';
  return `<div class="limpieza-modal" onclick="if(event.target===this)lzCompraClose()"><div class="limpieza-modal-card" role="dialog" aria-label="Registrar compra">
    <h3>${x.c?'Corregir compra':'Registrar compra'}</h3>
    <div class="limpieza-sub" style="margin-bottom:12px"><b>${lzE(x.n)}</b> · ${lzE(x.cat)} · lo anotó ${lzE(lzFirst(lzNom(x.por)))}</div>
    <div class="limpieza-campos">
      <label>Fecha de compra<input id="lpc-fecha" type="date" value="${lzE(x.cEn||lzHoy())}" max="${lzHoy()}"></label>
      <label>Costo (MXN)<input id="lpc-costo" type="number" min="0" step="0.01" inputmode="decimal" placeholder="0.00" value="${x.c&&x.costo!=null?lzE(x.costo):''}" onkeydown="if(event.key==='Enter'){event.preventDefault();lzCompraSave()}"></label>
    </div>
    <div class="limpieza-err" id="lpc-err"></div>
    <div class="limpieza-bar" style="margin-top:10px">${x.c?`<button class="btn ghost" style="color:#A3341F" onclick="lzCompraUndo()">Quitar compra</button>`:`<button class="btn ghost" onclick="lzCompraClose()">Cancelar</button>`}<span class="sp"></span><button class="btn" onclick="lzCompraSave()">✓ Guardar compra</button></div>
  </div></div>`;
}
function lzCompraSave(){
  if(!lzEsAdm(lzYo())) return; const x=(LZ.falt||[]).find(y=>y.id===lzCompra); if(!x) return;
  const f=String(val('lpc-fecha')||'').trim(), cs=String(val('lpc-costo')||'').trim(), c=parseFloat(cs);
  const err=m=>{ const e=document.getElementById('lpc-err'); if(e) e.textContent=m; };
  if(!/^\d{4}-\d{2}-\d{2}$/.test(f)){ err('Elige la fecha de compra.'); return; }
  if(f>lzHoy()){ err('La fecha no puede ser futura.'); return; }
  if(cs===''||isNaN(c)||c<0){ err('Escribe cuánto costó.'); return; }
  x.c=true; x.cEn=f; x.costo=Math.round(c*100)/100; x.cPor=lzYo();
  lzCompra=null; shareToast('Compra registrada: '+x.n+' · '+lzPesos(x.costo)); lzTouch();
}
function lzCompraUndo(){
  if(!lzEsAdm(lzYo())) return; const x=(LZ.falt||[]).find(y=>y.id===lzCompra); if(!x) return;
  if(!confirm('«'+x.n+'» volverá a la lista de por comprar y se borrará su fecha y costo. ¿Continuar?')) return;
  x.c=false; x.cEn=null; x.cPor=null; x.costo=null; lzCompra=null; lzTouch();
}

/* ---------- calendario ---------- */
function lzViewCal(){
  if(!LZ.plan||!LZ.cal.length) return `<div class="limpieza-card${lzA()}"><h3>Sin calendario</h3><div class="limpieza-sub">Todavía no se ha generado el plan.</div></div>`;
  const yo=lzYo(), ym=lzMes||lzHoy().slice(0,7), [y,m]=ym.split('-').map(Number), f1=new Date(y,m-1,1), last=new Date(y,m,0);
  let cells='', d=lzAdD(f1,-lzWd(f1));
  while(d<=last){
    const k=lzKey(d), a=lzAsig(k);
    if(d.getMonth()!==m-1){ cells+='<div class="limpieza-cell blank"></div>'; }
    else if(!a){ cells+=`<div class="limpieza-cell blank"><span class="d">${d.getDate()}</span></div>`; }
    else{
      const me=a.uid===yo, p=lzPct(a), cer=lzCerrado(a);
      const hoy=k===lzHoy(), est=cer?(p===100?'done':'miss'):hoy?(p===100?'done':p?'prog':'start'):'fut';
      const cls=[est, me?'me':'', hoy?'today':'', (lzFiltro&&a.uid!==lzFiltro)?'dim':''].join(' ');
      const st=hoy&&!cer&&lzAus(a.uid,k,'falta')?'No vino':!cer&&!hoy&&lzFuera(a.uid,k)?'⚠ '+LP_AUS[lzFuera(a.uid,k)]:cer?(p===100?'✓ 100%':'Incompleto '+p+'%'):hoy?(p===100?'✓ 100%':p?'Avance '+p+'%':'Sin empezar'):(lzEnCambio(k)?'⇄ pendiente':'');
      cells+=`<button class="limpieza-cell ${cls}" onclick="lzDiaOpen('${k}')"><span class="d">${d.getDate()}</span>${p===100?'<span class="fiesta" title="¡Lo logró! 100%">🎉</span>':''}<span class="p">${lzE(lzFirst(lzNm(a)))}</span><span class="s">${st}</span></button>`;
    }
    d=lzAdD(d,1);
  }
  const fs=LZ.cal.map(a=>a.f).sort(), rango=[fs[0].slice(0,7),fs[fs.length-1].slice(0,7)];
  return `${lzCalArriba()}<div class="limpieza-card${lzA()}">
    <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:8px">
      <button class="btn ghost sm limpieza-navbtn" onclick="lzMesNav(-1)" ${ym<=rango[0]?'disabled':''}>‹</button>
      <h3 style="margin:0">${LP_MES[m-1]} ${y}</h3>
      <button class="btn ghost sm limpieza-navbtn" onclick="lzMesNav(1)" ${ym>=rango[1]?'disabled':''}>›</button>
      <span class="limpieza-sub" style="margin-left:auto">${lzValida(LZ.cal)?'✓ Nadie repite el mismo día en ciclos seguidos':'Por un cambio de día, alguien repite día de la semana'}</span>
    </div>
    <div class="limpieza-chips" style="margin-bottom:8px"><button class="limpieza-chip ${!lzFiltro?'on':''}" onclick="lzFiltroSet('')">Todos</button>${(LZ.plan.personas||[]).map(u=>`<button class="limpieza-chip ${lzFiltro===u?'on':''}" onclick="lzFiltroSet('${lzE(u)}')">${lzE(lzFirst(lzNom(u)))}</button>`).join('')}</div>
    <div class="limpieza-cal">${LP_DC.map(x=>`<div class="hd">${x}</div>`).join('')}${cells}</div>
    <div class="limpieza-legend"><span><i class="lg me"></i>Te toca a ti</span><span><i class="lg fut"></i>Por venir</span><span><i class="lg start"></i>Hoy, sin empezar</span><span><i class="lg prog"></i>Hoy, con avance</span><span><i class="lg done"></i>🎉 Completo</span><span><i class="lg miss"></i>Incompleto</span></div>
  </div>${lzCalAbajo()}`;
}
function lzFiltroSet(u){ lzFiltro=u; render(); }
function lzMesNav(n){ const [y,m]=(lzMes||lzHoy().slice(0,7)).split('-').map(Number); lzMes=lzKey(new Date(y,m-1+n,1)).slice(0,7); render(); }

/* ---------- pantalla del día ---------- */
function lzDiaOpen(f){ lzDia=f; lzFaltOpen=false; lzCambio=null; lzAnimHasta=Date.now()+600; render(); try{ window.scrollTo(0,0); }catch(_){} }
function lzDiaClose(){ lzDia=null; lzFaltOpen=false; lzCambio=null; lzAnimHasta=Date.now()+600; render(); }
function lzViewDia(){
  const f=lzDia, a=lzAsig(f), h=lzHoy(), yo=lzYo(), mio=!!a&&a.uid===yo, edit=lzEditable(a);
  const cab=`<div class="limpieza-head"><div class="op-hello">
      <div class="limpieza-kick">${lzE(lzLarga(f))}${f===h?' · hoy':''}</div>
      <h2>${a?(mio?'Tu turno de orden y limpieza':'Turno de '+lzE(lzNm(a))):'Sin turno'}</h2>
    </div><div class="limpieza-btnrow"><button class="btn ghost sm" onclick="lzDiaClose()">← Volver</button></div></div>`;
  if(!a) return cab+`<div class="limpieza-card"><div class="limpieza-empty">Ese día no tiene turno asignado.</div></div>`;
  const p=lzPct(a), hech=a.t.filter(t=>t.h).length, cer=lzCerrado(a);
  const misF=(LZ.falt||[]).filter(x=>x.por===yo&&x.f===h&&!x.c);
  const estado=cer
    ? `<div class="limpieza-ban ${p===100?'done':'miss'}" style="margin-bottom:12px;cursor:default"><span><b>${p===100?'Completo ✓':'Se cerró incompleto'}</b><br><span>${p}% cumplido${a.finEn?' · terminó a las '+lzE(a.finEn.slice(11,16)):''}</span></span></div>`
    : (mio&&f===h?'':`<div class="limpieza-note" style="margin-bottom:12px">${f>h?'Este turno todavía no llega.':'Solo '+lzE(lzFirst(lzNm(a)))+' puede marcar sus tareas.'}</div>`);
  return cab+`<div class="limpieza-card${lzA()}">
      ${lzPuedeCubrir(f)?`<div class="limpieza-bar" style="margin-bottom:12px"><b>${lzE(lzFirst(lzNm(a)))} no vino hoy.</b><span class="sp"></span><button class="btn" onclick="lzCubrir('${f}')">🤝 Te cubro</button></div>`:''}
      ${estado}
      <div class="limpieza-prog"><div class="limpieza-ring" style="--p:${p}"><b>${p}%</b></div><div class="cnt">Hechas <b>${hech}</b> de <b>${a.t.length}</b><br>Pendientes <b>${a.t.length-hech}</b></div>${edit?`<span class="sp"></span><button class="btn ghost" onclick="lzFaltToggle()">⚠ Reportar faltante</button><button class="btn" onclick="lzDiaGuardar()">✓ Guardar</button>`:''}</div>
      <div class="limpieza-tasks">${a.t.map((tk,i)=>`<button class="limpieza-task ${tk.h?'on':''}" onclick="lzTog(${i})" ${edit?'':'disabled'}><span class="bx">${tk.h?'✓':''}</span><span class="tx">${lzE(tk.n)}</span></button>`).join('')}</div>
      ${edit?`
      ${misF.length?`<h4>Reportaste hoy (${misF.length})</h4><ul class="limpieza-mini limpieza-scroll5">${misF.slice().reverse().map(x=>`<li><span><b>${lzE(x.n)}</b> <span class="limpieza-tag">${lzE(x.cat)}</span></span><button class="limpieza-x" title="Quitar" onclick="lzFaltDel('${x.id}')">×</button></li>`).join('')}</ul>`:''}
      <div class="limpieza-sub" style="margin-top:8px">Tu avance se guarda solo y todos lo ven en el calendario. Puedes volver cuando quieras hasta las ${lzHhmm(lzCierreDe(lzHoy()))}.</div>`:''}
    </div>
    ${mio&&f>h?lzCambioPick(f):''}${edit&&lzFaltOpen?lzFaltModal(misF):''}${lzCambio?lzCambioModal():''}`;
}
function lzFaltModal(misF){
  return `<div class="limpieza-modal" onclick="if(event.target===this)lzFaltToggle()"><div class="limpieza-modal-card" role="dialog" aria-label="Reportar faltante">
    <h3>Reportar faltante</h3>
    <div class="limpieza-sub" style="margin-bottom:10px">Escribe qué hace falta y elige su categoría.</div>
    ${lzFaltForm('lpd')}
    ${misF.length?`<h4>Reportaste hoy (${misF.length})</h4><ul class="limpieza-mini limpieza-scroll5">${misF.slice().reverse().map(x=>`<li><span><b>${lzE(x.n)}</b> <span class="limpieza-tag">${lzE(x.cat)}</span></span><button class="limpieza-x" title="Quitar" onclick="lzFaltDel('${x.id}')">×</button></li>`).join('')}</ul>`:''}
    <div class="limpieza-bar" style="margin-top:14px"><button class="btn ghost" onclick="lzFaltToggle()">Listo</button><span class="sp"></span><button class="btn" onclick="lzFaltAdd('lpd')">＋ Agregar</button></div>
  </div></div>`;
}
function lzFaltToggle(){ lzFaltOpen=!lzFaltOpen; lzCat=''; render(); if(lzFaltOpen) setTimeout(()=>{ const el=document.getElementById('lpd-fn'); if(el) el.focus(); },30); }
function lzTog(i){
  const a=lzAsig(lzDia); if(!lzEditable(a)) return;
  a.t[i].h=!a.t[i].h;
  a.finEn=lzPct(a)===100?lzHoy()+'T'+lzHhmm(lzAhora()):null;
  lzTouch(); lzMenuRefresh();
}
function lzDiaGuardar(){
  const a=lzAsig(lzDia); if(!a) return; const p=lzPct(a);
  lzSave(); shareToast(p===100?'¡Listo! Día completo al 100%':'Avance guardado: '+p+'%');
  if(p===100) lzConfeti();
  lzDia=null; lzTab='cal'; lzMes=a.f.slice(0,7); lzAnimHasta=Date.now()+600; render();
}
function lzCambioPick(f){
  const yo=lzYo(), quedan=lzRestantes(yo), pend=(LZ.cambios||[]).find(c=>lzCamPend(c)&&(c.a.f===f||c.b.f===f));
  const hecho=(LZ.cambios||[]).find(c=>lzCamHorasDeshacer(c)&&(c.a.f===f||c.b.f===f));
  let cuerpo;
  if(pend&&pend.por===yo) cuerpo=`<div class="limpieza-note">Cambio en espera: ${lzCambioTxt(pend)}. Falta que ${lzE(lzFirst(lzNom(pend.b.uid)))} responda.</div><div class="limpieza-bar"><span class="sp"></span><button class="btn ghost sm" onclick="lzCancelar('${pend.id}')">Cancelar solicitud</button></div>`;
  else if(pend){ const q=lzE(lzFirst(lzNom(pend.a.uid)));
    cuerpo=`<div class="limpieza-note"><b>${q}</b> te pide cambiar este día: tú harías el <b>${lzE(lzLarga(pend.a.f))}</b> y ${q} tu <b>${lzE(lzLarga(pend.b.f))}</b>.</div>
      <div class="limpieza-bar"><button class="btn ghost" onclick="lzRechazar('${pend.id}')">No, gracias</button><span class="sp"></span><button class="btn" onclick="lzAceptar('${pend.id}')">✓ Aceptar cambio</button></div>`; }
  else if(hecho) cuerpo=`<div class="limpieza-note">Este día te llegó por un cambio: ${lzCambioTxt(hecho)}.</div><div class="limpieza-bar"><button class="btn ghost sm" onclick="lzDeshacer('${hecho.id}')">Deshacer · quedan ${lzCamHorasDeshacer(hecho)} h</button></div>`;
  else if(quedan<=0) cuerpo=`<div class="limpieza-note">Ya no te quedan cambios en este plan.</div>`;
  else cuerpo=`<div class="limpieza-sub">Puedes intercambiar este día con un compañero. Se hace en cuanto él o ella acepte. Te quedan <b>${quedan}</b> cambios en este plan.</div>
      <div class="limpieza-bar"><span class="sp"></span><button class="btn" onclick="lzCambioOpen('${f}')">⇄ Cambiar mi día</button></div>`;
  return `<div class="limpieza-card${lzA(2)}"><h3>${pend&&pend.por!==yo?'Te piden un cambio de día':'¿No vas a estar ese día?'}</h3>${cuerpo}</div>`;
}
function lzNorm(t){ return String(t||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim(); }
/* Ventana para pedir el cambio: rejilla de lunes a viernes (una columna por día) y buscador por persona.
   El filtro se aplica sin redibujar, para no perder lo que se está escribiendo. */
function lzCambioModal(){
  const f=lzCambio.de, h=lzHoy(), yo=lzYo(), ops=lzCamOpciones(f), set={}; ops.forEach(o=>{ set[o.f]=o; });
  const con=lzCambio.con&&set[lzCambio.con]?set[lzCambio.con]:null;
  const gente=[]; ops.forEach(o=>{ const n=lzFirst(lzNm(o)); if(gente.indexOf(n)<0) gente.push(n); }); gente.sort((a,b)=>a.localeCompare(b,'es'));
  let filas='';
  if(ops.length){
    const fs=ops.map(o=>o.f).concat([f]).sort(), p0=lzParse(fs[0]), fin=lzParse(fs[fs.length-1]);
    let d=lzAdD(p0,-lzWd(p0));
    while(d<=fin){
      for(const w of LP_ROL_DIAS){
        const x=lzAdD(d,w), k=lzKey(x), a=lzAsig(k), et=x.getDate()+' '+LP_MES[x.getMonth()].slice(0,3).toLowerCase();
        if(k===f) filas+=`<div class="lzc me"><span class="d">${et}</span><b>Tu día</b></div>`;
        else if(set[k]){ const n=lzFirst(lzNm(a)); filas+=`<button class="lzc op${con&&con.f===k?' on':''}" data-n="${lzE(lzNorm(n))}" onclick="lzCambioElegir('${k}')"><span class="d">${et}</span><b>${lzE(n)}</b></button>`; }
        else filas+=`<div class="lzc off"><span class="d">${k>h?et:''}</span><b>${a&&k>h?(a.uid===yo?'Tuyo':lzEnCambio(k)?'⇄ en cambio':''):''}</b></div>`;
      }
      d=lzAdD(d,7);
    }
  }
  return `<div class="limpieza-modal" onclick="if(event.target===this)lzCambioClose()"><div class="limpieza-modal-card ancha" role="dialog" aria-label="Cambiar mi día">
    <h3>Cambiar mi día</h3>
    <div class="limpieza-sub" style="margin-bottom:10px">Tu día: <b>${lzE(lzLarga(f))}</b>. Elige el día de un compañero para intercambiarlo.</div>
    ${ops.length?`<div class="limpieza-busca"><input id="lpx-q" type="text" autocomplete="off" placeholder="Buscar persona…" value="${lzE(lzCambio.q||'')}" oninput="lzCambioFiltro(this.value)"><button class="btn ghost sm" id="lpx-x" onclick="lzCambioQuien('')" style="${lzCambio.q?'':'display:none'}">Ver todos</button></div>
    <div class="limpieza-chips" id="lpx-gente" style="margin:8px 0 10px">${gente.map(n=>`<button class="limpieza-chip" data-n="${lzE(lzNorm(n))}" onclick="lzCambioQuien('${lzE(n)}')">${lzE(n)}</button>`).join('')}</div>
    <div class="limpieza-sem hd" style="grid-template-columns:repeat(${LP_ROL_DIAS.length},1fr)">${LP_ROL_DIAS.map(i=>`<div>${LP_DIAS[i]}</div>`).join('')}</div>
    <div class="limpieza-sem cuerpo" id="lpx-grid" style="grid-template-columns:repeat(${LP_ROL_DIAS.length},1fr)">${filas}</div>
    <div class="limpieza-empty" id="lpx-nada" style="display:none">Nadie coincide con esa búsqueda.</div>`:'<div class="limpieza-empty">No hay turnos cercanos disponibles para cambiar.</div>'}
    <div class="limpieza-note" style="margin-top:10px">${con?`Tú harías el <b>${lzE(lzLarga(con.f))}</b> y ${lzE(lzFirst(lzNm(con)))} el <b>${lzE(lzLarga(f))}</b>.`:'Se intercambia un día por otro.'} Si ${con?lzE(lzFirst(lzNm(con))):'tu compañero'} no responde antes de que llegue el primero de los dos días, la solicitud se cancela sola.</div>
    <div class="limpieza-bar" style="margin-top:14px"><button class="btn ghost" onclick="lzCambioClose()">Cancelar</button><span class="sp"></span><button class="btn" onclick="lzPedir()" ${con?'':'disabled'}>Enviar solicitud</button></div>
  </div></div>`;
}
function lzCambioFiltro(v){
  if(!lzCambio) return; lzCambio.q=v; const q=lzNorm(v); let hay=0, exacto=false;
  document.querySelectorAll('#lpx-gente .limpieza-chip').forEach(b=>{ const m=!q||b.dataset.n.indexOf(q)>=0; b.style.display=m?'':'none'; b.classList.toggle('on',!!q&&b.dataset.n===q); if(b.dataset.n===q) exacto=true; });
  document.querySelectorAll('#lpx-grid .lzc.op').forEach(b=>{ const m=!q||(exacto?b.dataset.n===q:b.dataset.n.indexOf(q)>=0); b.classList.toggle('oculto',!m); if(m) hay++; });
  const g=document.getElementById('lpx-grid'); if(g) g.classList.toggle('filtrado',!!q);
  /* al filtrar, las semanas sin días de esa persona se colapsan (la de tu día se queda, para ubicarte) */
  if(g){ const cs=[...g.children]; for(let i=0,n=LP_ROL_DIAS.length;i<cs.length;i+=n){ const sem=cs.slice(i,i+n), deja=!q||sem.some(c=>c.classList.contains('me')||(c.classList.contains('op')&&!c.classList.contains('oculto'))); sem.forEach(c=>{ c.style.display=deja?'':'none'; }); } }
  const x=document.getElementById('lpx-x'); if(x) x.style.display=q?'':'none';
  const n=document.getElementById('lpx-nada'); if(n) n.style.display=hay?'none':'';
}
function lzCambioQuien(n){ const e=document.getElementById('lpx-q'); if(e){ e.value=n; if(!n) e.focus(); } lzCambioFiltro(n); }

/* ---------- configuración (solo administración) ---------- */
function lzViewEquipo(){
  const st=lzStaff(), n=st.filter(lzParticipa).length, fs=(LZ.cal||[]).map(a=>a.f).sort();
  return `${LZ.plan?`<div class="limpieza-fila f21">${lzAdminBox()}${lzCamHistorial()}</div>`:''}
  <div class="limpieza-fila f11">
  <div class="limpieza-card${lzA(2)}">
    <h3>1 · Quién participa</h3>
    <div class="limpieza-sub">Es el personal de Nuwek. Solo elige quién entra al rol de limpieza.</div>
    <div class="limpieza-team">
      ${st.map(u=>{ const on=lzParticipa(u); return `<div class="limpieza-prow">
        <span class="limpieza-av" style="background:${lzE(u.color||'#6a8f3c')}">${lzE(lzIni(u.name))}</span>
        <span class="nm"><b>${lzE(u.name)}</b><span>${lzE(u.role||'')}</span></span>
        <button class="limpieza-tog ${on?'on':''}" onclick="lzPartTog('${lzE(u.id)}')">${on?'✓ Participa':'No participa'}</button>
      </div>`; }).join('')}
    </div>
    <div class="limpieza-sub" style="margin-top:6px">${n} participan · ${st.length-n} no participan</div>
  </div>
  <div class="limpieza-card${lzA(2)}">
    <h3>2 · Tareas a revisar cada día</h3>
    <div class="limpieza-sub" style="margin-bottom:10px">Los cambios aplican a los días que aún no empiezan.</div>
    <div id="lp-tareas">${(LZ.tareas||[]).map((tx,i)=>`<div class="limpieza-row" data-i="${i}"><button type="button" class="limpieza-drag" title="Arrastra para cambiar el orden" aria-label="Mover la tarea ${i+1} (arrastra o usa las flechas)" onpointerdown="lzDragStart(event,this)" onkeydown="lzDragKey(event,${i})">⋮</button><span class="limpieza-tag">${i+1}</span><input type="text" value="${lzE(tx)}" onchange="lzTareaSet(${i},this.value)"><button class="limpieza-x" onclick="lzTareaDel(${i})" aria-label="Borrar tarea">✕</button></div>`).join('')}</div>
    <div class="limpieza-row"><span class="limpieza-tag">＋</span><input id="lp-nueva" type="text" placeholder="Nueva tarea" onkeydown="if(event.key==='Enter'){event.preventDefault();lzTareaAdd()}"><button class="btn sm" onclick="lzTareaAdd()">Agregar</button></div>
  </div>
  </div>
  <div class="limpieza-fila f11">
  ${lzViewReglas()}
  <div class="limpieza-card${lzA(3)}">
    <h3>4 · Plan</h3>
    <div class="limpieza-sub">El sistema reparte los días solo: ${LP_ROL_DIAS.map(i=>LP_DC[i]).join(', ')}; pasan todos en cada ciclo y nadie repite el mismo día de la semana en el ciclo siguiente. Aviso a las ${lzHhmm(LP_SALIDA-LP_AVISO_MIN)}, se cierra a las ${lzHhmm(LP_CIERRE)}. Cubre ${LP_MESES} meses y se alarga solo.</div>
    ${LZ.plan?`<div class="limpieza-note" style="margin-top:10px">Plan vigente: ${(LZ.plan.personas||[]).length} personas · hasta el ${lzE(lzCorta(fs[fs.length-1]||lzHoy()))} · actualizado por ${lzE(lzFirst(lzNom(LZ.plan.por)))}.${lzPlanDesfasado()?'<br><b>'+(lzTurnosEnFestivo().length?'Hay turnos en día festivo':'Cambiaste quién participa o los días')+': actualiza el plan para que tome efecto.</b>':''}</div>`:''}
    <div class="limpieza-bar"><button class="btn ghost sm" style="color:#A3341F" onclick="lzReset()">Borrar todo</button><span class="sp"></span><button class="btn" onclick="lzGenerarPlan()">${LZ.plan?'↻ Actualizar plan':'✓ Generar plan'}</button></div>
  </div>
  </div>`;
}
const LP_CAMPOS=[['salida','Hora de salida','time',''],['cierre','Cierre para marcar tareas','time',''],['aviso','Aviso antes de la salida','number','min'],['maxCambios','Cambios de día por persona','number',''],['meses','Duración del plan y del periodo','number','meses'],['deshacer','Plazo para deshacer un cambio','number','horas']];
const LP_LIMITES={salida:[0,1439],cierre:[0,1439],aviso:[0,180],maxCambios:[0,20],meses:[1,12],deshacer:[0,168]};
let lzEdit=null; // borrador mientras se editan las reglas
function lzReglasHoy(){ return {dias:LP_ROL_DIAS.slice(),salida:lzHhmm(LP_SALIDA),cierre:lzHhmm(LP_CIERRE),aviso:LP_AVISO_MIN,maxCambios:LP_MAXCAMBIOS,meses:LP_MESES,deshacer:LP_DESHACER_H,ho:LZ.respetarHO!==false}; }
function lzViewReglas(){
  const e=lzEdit, v=e||lzReglasHoy();
  const dias=LP_DC.map((d,i)=>`<button type="button" class="limpieza-dia ${v.dias.indexOf(i)>=0?'on':''}" aria-pressed="${v.dias.indexOf(i)>=0}" ${e?`onclick="lzEditDia(${i},this)"`:'disabled'}>${d}</button>`).join('');
  const campos=LP_CAMPOS.map(([k,l,t,u])=>`<label class="limpieza-regla"><span>${l}</span><span class="val">${e?`<input type="${t}" ${t==='number'?'min="0" step="1" inputmode="numeric"':''} value="${lzE(v[k])}" oninput="lzEdit.${k}=this.value">`:`<b>${lzE(v[k])}</b>`}${u?`<em>${u}</em>`:''}</span></label>`).join('');
  return `<div class="limpieza-card limpieza-reglas ${e?'editando':''}">
    <div class="limpieza-reglas-head"><h3>3 · Reglas</h3>${e?'':'<button class="btn ghost sm" onclick="lzReglasEditar()">✎ Editar</button>'}</div>
    <div class="limpieza-sub">Días con limpieza</div>
    <div class="limpieza-dias">${dias}</div>
    <div class="limpieza-reglas-grid">${campos}</div>
    <div class="limpieza-ho"><span><b>Respetar HO</b><span class="limpieza-sub">A nadie le toca limpieza el día que hace home office. El dato llega de Jornadas.</span></span>
      <button type="button" class="limpieza-sw ${v.ho?'on':''}" role="switch" aria-checked="${v.ho}" aria-label="Respetar HO" ${e?'onclick="lzEditHO(this)"':'disabled'}><i></i><span>${v.ho?'On':'Off'}</span></button></div>
    <div class="limpieza-err" id="lpr-err"></div>
    ${e?'<div class="limpieza-bar"><span class="sp"></span><button class="btn ghost sm" onclick="lzReglasCancelar()">Cancelar</button><button class="btn sm" onclick="lzReglasGuardar()">✓ Guardar</button></div>':''}
  </div>`;
}
function lzReglasEditar(){ if(!lzEsAdm(lzYo())) return; lzEdit=lzReglasHoy(); render(); }
function lzReglasCancelar(){ lzEdit=null; render(); }
/* días y HO se marcan sin redibujar, para no perder lo que se está escribiendo */
function lzEditDia(i,el){ if(!lzEdit) return; const on=lzEdit.dias.indexOf(i)<0; lzEdit.dias=on?lzEdit.dias.concat(i).sort((a,b)=>a-b):lzEdit.dias.filter(x=>x!==i); el.classList.toggle('on',on); el.setAttribute('aria-pressed',on); }
function lzEditHO(el){ if(!lzEdit) return; lzEdit.ho=!lzEdit.ho; el.classList.toggle('on',lzEdit.ho); el.setAttribute('aria-checked',lzEdit.ho); el.querySelector('span').textContent=lzEdit.ho?'On':'Off'; }
function lzReglasGuardar(){
  if(!lzEdit||!lzEsAdm(lzYo())) return;
  const err=m=>{ const e=document.getElementById('lpr-err'); if(e) e.textContent=m; }, r={dias:lzEdit.dias.slice()};
  if(!r.dias.length){ err('Marca al menos un día.'); return; }
  for(const [k,l,t] of LP_CAMPOS){
    const v=String(lzEdit[k]); let n;
    if(t==='time'){ const m=/^(\d\d):(\d\d)/.exec(v); n=m?+m[1]*60+ +m[2]:NaN; } else n=v.trim()===''?NaN:Math.floor(Number(v));
    if(!(n>=LP_LIMITES[k][0]&&n<=LP_LIMITES[k][1])){ err('Revisa «'+l+'».'); return; }
    r[k]=n;
  }
  if(r.cierre<r.salida){ err('El cierre no puede ser antes de la hora de salida.'); return; }
  LZ.reglas=r; LZ.respetarHO=lzEdit.ho; lzEdit=null; shareToast('Reglas guardadas'); lzAlCambiar();
}
/* tras cambiar las reglas: aplica, alarga el plan y mueve los turnos que ya no se puedan */
function lzAlCambiar(){
  lzAplicarReglas(); lzExtender(); const n=lzAjustar();
  if(n) shareToast(n===1?'Se movió 1 turno':'Se movieron '+n+' turnos');
  lzTouch(); lzMenuRefresh();
}
/* registro de cambios para administración: un mes a la vez, con scroll */
function lzCamHistorial(){
  const ym=lzCamMes||lzHoy().slice(0,7), [y,m]=ym.split('-').map(Number);
  const todos=LZ.cambios||[], l=todos.filter(c=>String(c.en||'').indexOf(ym)===0).reverse();
  const meses=todos.map(c=>String(c.en||'').slice(0,7)).concat([lzHoy().slice(0,7)]).sort(), min=meses[0], max=lzHoy().slice(0,7);
  return `<div class="limpieza-card${lzA()}">
    <h3>Cambios de día <span class="limpieza-tag">${l.length}</span></h3>
    <div class="limpieza-mesnav"><button class="btn ghost sm limpieza-navbtn" onclick="lzCamMesNav(-1)" ${ym<=min?'disabled':''} aria-label="Mes anterior">‹</button><b>${LP_MES[m-1]} ${y}</b><button class="btn ghost sm limpieza-navbtn" onclick="lzCamMesNav(1)" ${ym>=max?'disabled':''} aria-label="Mes siguiente">›</button></div>
    ${l.length?`<ul class="limpieza-mini limpieza-camlista">${l.map(c=>`<li><span>${lzCambioTxt(c)}<br><span style="font-size:.66rem;color:var(--mut)">Pidió ${lzE(lzFirst(lzNom(c.por)))} · ${lzE(lzCorta(c.en))}</span></span>${lzCamTag(c)}</li>`).join('')}</ul>`:'<div class="limpieza-empty">Sin cambios este mes.</div>'}
  </div>`;
}
function lzCamMesNav(n){ const [y,m]=(lzCamMes||lzHoy().slice(0,7)).split('-').map(Number); lzCamMes=lzKey(new Date(y,m-1+n,1)).slice(0,7); render(); }
function lzPartTog(uid){ const u=lzU(uid); if(!u||!lzEsAdm(lzYo())) return; LZ.part=LZ.part||{}; LZ.part[uid]=!lzParticipa(u); lzTouch(); }
function lzTareaSet(i,v){ v=String(v||'').trim(); if(!v){ render(); return; } LZ.tareas[i]=v; lzSyncTareas(); lzTouch(); }
function lzTareaDel(i){ if(LZ.tareas.length===1){ alert('Debe quedar al menos una tarea.'); return; } LZ.tareas.splice(i,1); lzSyncTareas(); lzTouch(); }
function lzTareaAdd(){ const v=String(val('lp-nueva')||'').trim(); if(!v) return; if(LZ.tareas.some(x=>x.toLowerCase()===v.toLowerCase())){ alert('Esa tarea ya existe.'); return; } LZ.tareas.push(v); lzSyncTareas(); lzTouch(); setTimeout(()=>{ const el=document.getElementById('lp-nueva'); if(el) el.focus(); },30); }
/* ---------- orden de las tareas: arrastrar desde ⋮ (ratón o dedo) o flechas del teclado ---------- */
let lzArrastrando=false;
function lzOrdenTareas(idx){
  if(!lzEsAdm(lzYo())||idx.every((v,i)=>v===i)) return;
  LZ.tareas=idx.map(i=>LZ.tareas[i]); lzSyncTareas(); lzTouch();
}
function lzDragStart(e,btn){
  if(e.button>0||lzArrastrando) return;
  const fila=btn.closest('.limpieza-row'), lista=fila&&fila.parentNode; if(!lista) return;
  e.preventDefault(); lzArrastrando=true; fila.classList.add('limpieza-moviendo');
  const mover=ev=>{
    const otras=[...lista.children].filter(x=>x!==fila);
    const antes=otras.find(x=>{ const r=x.getBoundingClientRect(); return ev.clientY<r.top+r.height/2; })||null;
    if(fila.nextElementSibling!==antes) lista.insertBefore(fila,antes);
  };
  const soltar=ev=>{
    window.removeEventListener('pointermove',mover); window.removeEventListener('pointerup',soltar); window.removeEventListener('pointercancel',soltar);
    lzArrastrando=false; fila.classList.remove('limpieza-moviendo');
    if(!lista.isConnected) return;
    if(ev.type==='pointercancel'){ render(); return; }
    lzOrdenTareas([...lista.children].map(x=>+x.dataset.i));
  };
  window.addEventListener('pointermove',mover); window.addEventListener('pointerup',soltar); window.addEventListener('pointercancel',soltar);
}
function lzDragKey(e,i){
  if(e.key!=='ArrowUp'&&e.key!=='ArrowDown') return;
  e.preventDefault(); const k=i+(e.key==='ArrowUp'?-1:1); if(k<0||k>=LZ.tareas.length) return;
  const idx=LZ.tareas.map((_,n)=>n); idx[i]=k; idx[k]=i; lzOrdenTareas(idx);
  setTimeout(()=>{ const b=document.querySelector('#lp-tareas [data-i="'+k+'"] .limpieza-drag'); if(b) b.focus(); },30);
}
function lzReset(){ if(!lzEsAdm(lzYo())) return; if(!confirm('Se borrará todo: participantes, tareas, reglas, disponibilidad, calendario, cambios y faltantes. ¿Seguro?')) return; LZ=lzBlank(); lzAplicarReglas(); lzTouch(); }

/* ---------- en todo el portal: % en el menú y aviso 30 min antes de la salida ---------- */
function lzMenuTxt(){
  if(!LZ) return ''; const yo=lzYo(); if(!yo) return '';
  const a=lzAsig(lzHoy()), n=lzPedidosAMi().length;
  return (a&&a.uid===yo?' · '+lzPct(a)+'%':'')+(n?` <span class="limpieza-n">${n}</span>`:'');
}
function lzMenuBadge(){ return `<span class="lz-menu-pct">${lzMenuTxt()}</span>`; }
/* el botón del menú: si hoy es tu día y sigue abierto, te lleva directo a tus tareas */
function lzMenuGo(){ const a=LZ?lzAsig(lzHoy()):null; if(lzEditable(a)){ lzTab='cal'; lzDia=a.f; lzFaltOpen=false; } else lzDia=null; go('limpieza'); }
function lzMenuRefresh(){ try{ document.querySelectorAll('.lz-menu-pct').forEach(e=>{ e.innerHTML=lzMenuTxt(); }); }catch(_){} }
function lzAlertaQuitar(){ const e=document.getElementById('lz-alerta'); if(e) e.remove(); }
function lzAlertaIr(k){ try{ localStorage.setItem(k,'ok'); }catch(_){} lzAlertaQuitar(); lzTab='cal'; lzDia=lzHoy(); lzFaltOpen=false; go('limpieza'); try{ window.scrollTo(0,0); }catch(_){} }
function lzAlertaLuego(k){ try{ localStorage.setItem(k,String(Date.now())); }catch(_){} lzAlertaQuitar(); }
function lzAlerta(a,k){
  const m=lzAhora(), d=document.createElement('div'); d.id='lz-alerta'; d.className='limpieza-alerta';
  d.innerHTML=`<div class="limpieza-alerta-card" role="alertdialog" aria-label="Orden y limpieza">
    <div class="ic">⏰</div>
    <h3>Hoy te toca Orden y limpieza</h3>
    <p>${m<lzSalidaDe(lzHoy())?'Faltan <b>'+(lzSalidaDe(lzHoy())-m)+' min</b> para tu salida.':'Ya es hora de salida.'} Revisa tus tareas antes de irte${lzPct(a)?' · llevas <b>'+lzPct(a)+'%</b>':''}.</p>
    <div class="limpieza-bar" style="justify-content:center"><button class="btn ghost" onclick="lzAlertaLuego('${k}')">En 10 minutos</button><button class="btn" onclick="lzAlertaIr('${k}')">Revisar ahora →</button></div>
  </div>`;
  document.body.appendChild(d);
}
function lzTick(){
  try{
    const yo=lzYo(); if(!yo){ lzAlertaQuitar(); return; }
    if(!LZ){ lzLoad(true); return; }
    lzMenuRefresh(); lzSync();
    const h=lzHoy(), a=lzAsig(h), m=lzAhora();
    if(!a||a.uid!==yo||lzPct(a)===100||m<lzSalidaDe(lzHoy())-LP_AVISO_MIN||m>=lzCierreDe(lzHoy())){ lzAlertaQuitar(); return; }
    if(document.getElementById('lz-alerta')) return;
    if(typeof view!=='undefined'&&view==='limpieza'&&lzDia===h) return;
    const k=LP_AVISO+':'+yo+':'+h, v=localStorage.getItem(k);
    if(v==='ok'||(v&&Date.now()-(+v)<10*60000)) return;
    lzAlerta(a,k);
  }catch(_){}
}
setInterval(lzTick,20000); setTimeout(lzTick,3000);
/* Esc cierra las ventanas del módulo (reportar faltante y registrar compra) */
document.addEventListener('keydown',e=>{
  if(e.key!=='Escape'||!document.querySelector('.limpieza-modal')) return;
  if(lzCompra){ e.preventDefault(); e.stopPropagation(); lzCompraClose(); }
  else if(lzCambio){ e.preventDefault(); e.stopPropagation(); lzCambioClose(); }
  else if(lzFaltOpen){ e.preventDefault(); e.stopPropagation(); lzFaltToggle(); }
},true);

/* confeti al guardar el día al 100% (colores Nuwek). Sin librerías; respeta «reducir movimiento». */
function lzConfeti(){
  try{
    if(window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const old=document.getElementById('lz-confeti'); if(old) old.remove();
    const c=document.createElement('canvas'); c.id='lz-confeti'; c.className='limpieza-confeti';
    const W=c.width=innerWidth, H=c.height=innerHeight, g=c.getContext('2d'); document.body.appendChild(c);
    const col=['#223c36','#F3DA5D','#3f9d6d','#BFE3CC','#E0A93B','#ffffff'], ps=[];
    for(let i=0;i<170;i++){ const izq=i%2===0, ang=(izq?-Math.PI/3:-2*Math.PI/3)+(Math.random()-.5)*.9, v=9+Math.random()*11;
      ps.push({x:izq?W*.12:W*.88,y:H*.92,vx:Math.cos(ang)*v,vy:Math.sin(ang)*v*1.5,w:6+Math.random()*7,h:4+Math.random()*6,r:Math.random()*6,vr:(Math.random()-.5)*.4,c:col[i%col.length],o:1}); }
    const t0=performance.now();
    (function paso(t){
      const el=t-t0; g.clearRect(0,0,W,H);
      ps.forEach(p=>{ p.vy+=.32; p.vx*=.99; p.x+=p.vx; p.y+=p.vy; p.r+=p.vr; if(el>1900) p.o=Math.max(0,p.o-.03);
        g.save(); g.globalAlpha=p.o; g.translate(p.x,p.y); g.rotate(p.r); g.fillStyle=p.c; g.fillRect(-p.w/2,-p.h/2,p.w,p.h); g.restore(); });
      if(el<3000&&c.isConnected) requestAnimationFrame(paso); else c.remove();
    })(t0);
  }catch(_){}
}
