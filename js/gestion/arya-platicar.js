/* Platicar con Arya (solo Dirección): ella contesta y arma borradores en la función «arya» de Supabase.
   Nada se envía solo: el mensaje sale únicamente al tocar «Enviar». La plática vive en esta pestaña. */
const CH_PLAT_K='nuwekAryaKey';
const chPlatMsgs=()=>chS.replies.filter(r=>r.charla);
async function chPlatLlamar(body){
  let key=localStorage.getItem(CH_PLAT_K);
  if(!key){ key=(prompt('Tu ARYA_KEY (solo se pide una vez en este navegador):')||'').trim(); if(!key) throw new Error('Sin la contraseña no puedo platicar.'); localStorage.setItem(CH_PLAT_K,key); }
  let res,d;
  try{ res=await fetch(SUPABASE_URL+'/functions/v1/arya',{method:'POST',headers:{'Content-Type':'application/json','x-arya-key':key},body:JSON.stringify(body)}); d=await res.json(); }
  catch(_){ throw new Error('No pude llegar a la función «arya» en Supabase.'); }
  if(res.status===401){ localStorage.removeItem(CH_PLAT_K); throw new Error('La contraseña no es correcta. Vuelve a escribir tu mensaje y te la pido otra vez.'); }
  if(!res.ok) throw new Error((d&&d.error)||('Error '+res.status));
  return d;
}
function chPlatPinta(r){
  let h=chEsc(r.texto||'').replace(/\n/g,'<br>');
  if(r.mensaje){
    h+='<div class="ch-borrador"><b>Para '+chEsc(r.para||'—')+'</b><p>'+chEsc(r.mensaje).replace(/\n/g,'<br>')+'</p>';
    if(r.enviado) h+='<small>✓ Enviado</small>'+(r.guardado?'<small> · Lo recordaré</small>':'<div>¿Te gustó cómo quedó? <button type="button" data-a="pl-like" data-id="'+r.id+'">Así me gusta</button></div>');
    else if(r.paraId) h+='<div><button type="button" class="ch-ok" data-a="pl-send" data-id="'+r.id+'">Enviar</button><small> o dime qué cambio</small></div>';
    else h+='<small>Dime a quién va.</small>';
    h+='</div>';
  }
  if(r.regla){
    h+='<div class="ch-borrador">'+(r.reglaOk?'<small>✓ Regla guardada: '+chEsc(r.regla)+'</small>':'<b>¿Guardo esta regla?</b><p>'+chEsc(r.regla)+'</p><div><button type="button" class="ch-ok" data-a="pl-rule" data-id="'+r.id+'">Guardar</button> <button type="button" data-a="pl-norule" data-id="'+r.id+'">No</button></div>')+'</div>';
  }
  r.html=h; chRenderLog(true); if(typeof mvLog==='function') mvLog(true);   // en el celular el chat se pinta aparte
}
async function chPlaticar(texto){
  const historial=[];
  chPlatMsgs().slice(-6).forEach(r=>{ historial.push({role:'user',content:r.cmd}); if(r.texto||r.mensaje) historial.push({role:'assistant',content:[r.texto,r.mensaje?'Borrador para '+r.para+': '+r.mensaje:''].filter(Boolean).join('\n')}); });
  const r={id:'p'+Date.now()+Math.random().toString(36).slice(2,6),ts:new Date().toISOString(),cmd:texto,charla:true,html:'Pensando…'}; chS.replies.push(r); chRenderLog(true);
  try{ const d=await chPlatLlamar({action:'platicar',texto,historial}); Object.assign(r,{texto:d.respuesta,para:d.para,paraId:d.paraId,mensaje:d.mensaje,regla:d.regla}); }
  catch(e){ r.texto=e.message; }
  chPlatPinta(r);
}
async function chPlatEnviar(id){
  const r=chS.replies.find(x=>x.id===id); if(!r||r.enviado||r.enviando||!r.paraId) return;
  r.enviando=true; const ok=await chAryaEnvia(r.paraId,r.mensaje); r.enviando=false;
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
/* interruptor Anotar / Platicar, arriba del cuadro de texto */
function chPlatModo(){
  const ft=document.getElementById('ch-ft'); if(!ft) return;
  let m=document.getElementById('ch-modo');
  if(chS.cur!=='arya'||!isDireccion()){ if(m) m.remove(); return; }
  if(!m){ m=document.createElement('div'); m.id='ch-modo'; ft.insertBefore(m,ft.firstChild); }
  m.innerHTML='<button type="button" data-a="pl-mode" data-id="" class="'+(chS.platicar?'':'on')+'">Anotar</button><button type="button" data-a="pl-mode" data-id="1" class="'+(chS.platicar?'on':'')+'">Platicar</button>';
}
document.addEventListener('click',e=>{
  const b=e.target.closest&&e.target.closest('#ch-root [data-a^="pl-"]'); if(!b) return;
  if(b.dataset.a==='pl-send') chPlatEnviar(b.dataset.id);
  else if(b.dataset.a==='pl-like') chPlatGuardar(b.dataset.id);
  else if(b.dataset.a==='pl-rule'||b.dataset.a==='pl-norule') chPlatRegla(b.dataset.id,b.dataset.a==='pl-rule');
  else { chS.platicar=!!b.dataset.id; chRenderAll(); const t=document.getElementById('ch-txt'); if(t) t.focus(); }
});
