/* Platicar con Arya (Dirección y equipo; cada quien ve solo lo suyo): ella contesta y arma borradores en la función «arya» de Supabase.
   Nada se envía solo: el mensaje sale únicamente al tocar «Enviar». La plática se guarda en la base (privada) y se ve en cualquier pestaña. */
const CH_PLAT_K='nuwekAryaKey', CH_PLAT_PASE='nuwekAryaPase', CH_PLAT_URL=()=>SUPABASE_URL+'/functions/v1/arya';
const chPlatMsgs=()=>chS.replies.filter(r=>r.charla);
const chPlatYo=()=>typeof currentUser==='string'&&currentUser?currentUser:'u_car';
const chPlatDueno=()=>chPlatYo()==='u_car';
function chPlatPase(){ try{ const p=JSON.parse(localStorage.getItem(CH_PLAT_PASE)); return p&&p.uid===chPlatYo()?p.t:''; }catch(_){ return ''; } }
const chPlatListo=()=>chPlatDueno()?!!localStorage.getItem(CH_PLAT_K):!!chPlatPase();
/* al entrar con su código, el equipo recibe su pase; el código no se guarda */
async function chAryaEntrar(uid,pin){
  if(uid==='u_car') return;
  try{ const res=await fetch(CH_PLAT_URL(),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'entrar',uid,pin})}); const d=await res.json(); if(res.ok&&d.pase) localStorage.setItem(CH_PLAT_PASE,JSON.stringify({uid,t:d.pase})); }
  catch(e){ console.warn('Arya: '+e.message); }
}
/* al salir, no queda nada de la plática para quien entre después */
function chPlatSalir(){ localStorage.removeItem(CH_PLAT_PASE); chS.replies=[]; chS.platCargada=false; chS.platicar=false; }
async function chPlatLlamar(body){
  const dueno=chPlatDueno(), headers={'Content-Type':'application/json'}, entra='Para platicar conmigo, sal del portal y vuelve a entrar con tu código.';
  if(dueno){
    let key=localStorage.getItem(CH_PLAT_K);
    if(!key){ key=(prompt('Tu ARYA_KEY (solo se pide una vez en este navegador):')||'').trim(); if(!key) throw new Error('Sin la contraseña no puedo platicar.'); localStorage.setItem(CH_PLAT_K,key); }
    headers['x-arya-key']=key;
  }else{ const t=chPlatPase(); if(!t) throw new Error(entra); body=Object.assign({},body,{pase:t}); }
  let res,d;
  try{ res=await fetch(CH_PLAT_URL(),{method:'POST',headers,body:JSON.stringify(body)}); d=await res.json(); }
  catch(_){ throw new Error('No pude llegar a la función «arya» en Supabase.'); }
  if(res.status===401){ localStorage.removeItem(dueno?CH_PLAT_K:CH_PLAT_PASE); throw new Error(dueno?'La contraseña no es correcta. Vuelve a escribir tu mensaje y te la pido otra vez.':entra); }
  if(!res.ok) throw new Error((d&&d.error)||('Error '+res.status));
  return d;
}
const CH_PLAT_CAMPOS=['cmd','texto','para','paraId','mensaje','regla','enviado','guardado','reglaOk','subtareas','subOk','subErr'];
function chPlatGrabar(r){
  if(!chPlatListo()) return;   // guardar nunca pide la contraseña
  const datos={}; CH_PLAT_CAMPOS.forEach(k=>{ if(r[k]!==undefined) datos[k]=r[k]; });
  chPlatLlamar({action:'platica_guardar',id:r.id,ts:r.ts,datos}).catch(e=>console.warn('Plática sin guardar: '+e.message));
}
/* trae lo platicado (una vez por página y al volver a la pestaña); nunca pide la contraseña por su cuenta */
async function chPlatCargar(){
  if(chS.platCargada||!chPlatListo()) return;
  chS.platCargada=true;
  try{
    const d=await chPlatLlamar({action:'platica_leer'});
    (d.platicas||[]).forEach(p=>{
      let r=chS.replies.find(x=>x.id===p.id);
      if(!r){ r={id:p.id,ts:p.ts,charla:true}; chS.replies.push(r); } else if(r.enviando||r.guardando) return;
      Object.assign(r,p.datos); chPlatPinta(r,true);
    });
  }catch(e){ chS.platCargada=false; console.warn('Plática: '+e.message); }
}
function chPlatPinta(r,soloPintar){
  let h=chEsc(r.texto||'').replace(/\n/g,'<br>');
  if(r.mensaje){
    h+='<div class="ch-borrador"><b>Para '+chEsc(r.para||'—')+'</b><p>'+chEsc(r.mensaje).replace(/\n/g,'<br>')+'</p>';
    if(r.enviado) h+='<small>✓ Enviado</small>'+(!chPlatDueno()?'':r.guardado?'<small> · Lo recordaré</small>':'<div>¿Te gustó cómo quedó? <button type="button" data-a="pl-like" data-id="'+r.id+'">Así me gusta</button></div>');
    else if(r.paraId) h+='<div><button type="button" class="ch-ok" data-a="pl-send" data-id="'+r.id+'">Enviar</button><small> o dime qué cambio</small></div>';
    else h+='<small>Dime a quién va.</small>';
    h+='</div>';
  }
  if(r.regla){
    h+='<div class="ch-borrador">'+(r.reglaOk?'<small>✓ Regla guardada: '+chEsc(r.regla)+'</small>':'<b>¿Guardo esta regla?</b><p>'+chEsc(r.regla)+'</p><div><button type="button" class="ch-ok" data-a="pl-rule" data-id="'+r.id+'">Guardar</button> <button type="button" data-a="pl-norule" data-id="'+r.id+'">No</button></div>')+'</div>';
  }
  if(r.subtareas){
    const s=r.subtareas;
    h+='<div class="ch-borrador"><b>'+chEsc(s.cliente+' · '+s.tarea)+'</b><p>'+s.items.map(i=>(i.madre?'\u00a0\u00a0\u00a0· ':'– ')+chEsc([i.nombre,i.persona,i.fecha].filter(Boolean).join(' · '))+(i.madre&&i.madreId?' <small>(en «'+chEsc(i.madre)+'»)</small>':'')).join('<br>')+'</p>';
    h+=r.subOk?'<small>✓ Agregadas al gestor</small>':(r.subErr?'<small>'+chEsc(r.subErr)+'</small>':'<div><button type="button" class="ch-ok" data-a="pl-add" data-id="'+r.id+'">Agregar al gestor</button><small> o dime qué cambio</small></div>');
    h+='</div>';
  }
  r.html=h; chRenderLog(true); if(typeof mvLog==='function') mvLog(true);   // en el celular el chat se pinta aparte
  if(!soloPintar) chPlatGrabar(r);
}
async function chPlaticar(texto){
  const historial=[];
  chPlatMsgs().sort((a,b)=>String(a.ts).localeCompare(String(b.ts))).slice(-6).forEach(r=>{ historial.push({role:'user',content:r.cmd}); if(r.texto||r.mensaje) historial.push({role:'assistant',content:[r.texto,r.mensaje?'Borrador para '+r.para+': '+r.mensaje:'',r.subtareas?'Subtareas propuestas'+(r.subOk?' y ya agregadas':'')+' en «'+r.subtareas.tarea+'» ('+r.subtareas.cliente+'): '+JSON.stringify(r.subtareas.items.map(i=>[i.nombre,i.persona,i.fecha,i.madre])):''].filter(Boolean).join('\n')}); });
  const r={id:'p'+Date.now()+Math.random().toString(36).slice(2,6),ts:new Date().toISOString(),cmd:texto,charla:true,html:'Pensando…'}; chS.replies.push(r); chRenderLog(true);
  try{ const d=await chPlatLlamar({action:'platicar',texto,historial}); Object.assign(r,{texto:d.respuesta,para:d.para,paraId:d.paraId,mensaje:d.mensaje,regla:d.regla,subtareas:d.subtareas}); }
  catch(e){ r.texto=e.message; }
  chPlatPinta(r); chPlatCargar();
}
async function chPlatEnviar(id){
  const r=chS.replies.find(x=>x.id===id); if(!r||r.enviado||r.enviando||!r.paraId) return;
  r.enviando=true; let ok=false;
  if(chPlatDueno()) ok=await chAryaEnvia(r.paraId,r.mensaje);
  else try{ await chPlatLlamar({action:'avisar',texto:r.mensaje}); ok=true; }catch(e){ r.texto=e.message; chPlatPinta(r); }
  r.enviando=false;
  if(ok){ r.enviado=true; chPlatPinta(r); }
}
async function chPlatGuardar(id){
  const r=chS.replies.find(x=>x.id===id); if(!r||r.guardado) return;
  try{ await chPlatLlamar({action:'recordar',texto:r.mensaje}); r.guardado=true; }catch(e){ r.texto=e.message; }
  chPlatPinta(r);
}
async function chPlatRegla(id,si){
  const r=chS.replies.find(x=>x.id===id); if(!r||!r.regla||r.reglaOk||r.guardando) return;
  if(!si){ r.regla=''; return chPlatPinta(r); }
  r.guardando=true;
  try{ await chPlatLlamar({action:'recordar',tipo:'regla',texto:r.regla}); r.reglaOk=true; }catch(e){ r.texto=e.message; }
  r.guardando=false; chPlatPinta(r);
}
document.addEventListener('visibilitychange',()=>{ if(!document.hidden&&chS.platCargada){ chS.platCargada=false; chPlatCargar(); } });
/* agrega con las mismas funciones que usa el portal al capturarlas a mano; solo agrega */
function chPlatAgregar(id){
  const r=chS.replies.find(x=>x.id===id); if(!r||!r.subtareas||r.subOk) return;
  const s=r.subtareas, t=store.task(s.tareaId), pr=t&&store.project(t.projectId);
  if(!t){ r.subErr='No encontré la tarea. Recarga la página y vuelve a pedirlo.'; return chPlatPinta(r); }
  if(!chPlatDueno()&&!((pr&&pr.pmIds)||[]).includes(chPlatYo())){ r.subErr='Solo Dirección o el PM de este proyecto puede agregarlas.'; return chPlatPinta(r); }
  const fechas=typeof can!=='function'||can('fechas'), hechas=[]; r.subOk=true;
  s.items.forEach(i=>{
    const madre=i.madreId?(t.subtasks||[]).find(x=>x.id===i.madreId):hechas[i.madreNueva];
    const st={name:i.nombre,personId:i.personaId,date:(fechas&&i.fecha)||(madre&&madre.date)||t.dueDate||'',time:'',durMin:null,invitados:[]};
    if(madre) st.parentId=madre.id;
    store.addSubtask(s.tareaId,st); hechas.push(st);
  });
  if(typeof render==='function') render();
  chPlatPinta(r);
}
/* interruptor Anotar / Platicar, arriba del cuadro de texto (computadora y celular) */
const chPlatBotones=()=>'<button type="button" data-a="pl-mode" data-id="" class="'+(chS.platicar?'':'on')+'">Anotar</button><button type="button" data-a="pl-mode" data-id="1" class="'+(chS.platicar?'on':'')+'">Platicar</button>';
function chPlatModo(){
  const ft=document.getElementById('ch-ft'); if(!ft) return;
  let m=document.getElementById('ch-modo');
  if(chS.cur!=='arya'){ if(m) m.remove(); return; }
  chPlatCargar();
  if(!m){ m=document.createElement('div'); m.id='ch-modo'; ft.insertBefore(m,ft.firstChild); }
  m.innerHTML=chPlatBotones();
}
document.addEventListener('click',e=>{
  const b=e.target.closest&&e.target.closest('[data-a^="pl-"]'); if(!b) return;
  if(b.dataset.a==='pl-send') chPlatEnviar(b.dataset.id);
  else if(b.dataset.a==='pl-like') chPlatGuardar(b.dataset.id);
  else if(b.dataset.a==='pl-add') chPlatAgregar(b.dataset.id);
  else if(b.dataset.a==='pl-rule'||b.dataset.a==='pl-norule') chPlatRegla(b.dataset.id,b.dataset.a==='pl-rule');
  else { chS.platicar=!!b.dataset.id; chRenderAll(); if(typeof mvRender==='function') mvRender(); const t=document.getElementById('mv-txt')||document.getElementById('ch-txt'); if(t) t.focus(); }
});
