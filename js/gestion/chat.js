// ============================================================
//  Chat interno con Arya (F7) — datos y pantalla.
//  Lógica pura en chat-core.js. Tablas en supabase/chat.sql.
//  - Arya: tu asistente privado; anotas y luego clasificas (nota, mensaje, palomeo, actividad).
//  - Conversaciones uno a uno, con «leído» y hora, corregir y eliminar.
//  - Minuta general: notas y palomeos por cliente / proyecto.
// ============================================================
const chS={open:false,cur:'arya',view:'chat',msgs:[],items:[],draft:null,err:'',timer:null,started:false,busy:false,sure:false,sig:'',att:[],loaded:false};
const chMe=()=>currentUser;
const chNom=id=>id==='arya'?'Arya':(((store.person(id)||{}).name)||'—').split(' ')[0];
const chFoto=id=>((store.person(id)||{}).photo)||'';
const chMids=x=>(x.ref&&x.ref.mids)||(x.mensaje_id?[x.mensaje_id]:[]);
const chHKey=()=>'nuwekChatHide_'+chMe();
const chHidden=()=>{ try{ return JSON.parse(localStorage.getItem(chHKey())||'{}'); }catch(e){ return {}; } };
const chSetHidden=h=>{ try{ localStorage.setItem(chHKey(),JSON.stringify(h)); }catch(e){} };
const chIni=id=>id==='arya'?'A':chNom(id).slice(0,2).toUpperCase();
const chKinds={msg:'💬 Mensaje',nota:'📝 Nota',palo:'☐ Palomeo',act:'📌 Actividad'};
const chCanAssign=()=>isDireccion()||['pm','gerente','gerencia'].includes(role);
const chById=id=>document.getElementById(id);
const chPeople=()=>store.activeStaff().filter(u=>u.id!==chMe());

/* ---------------- Datos ---------------- */
async function chLoad(){
  const me=chMe();
  try{
    const [m,i]=await Promise.all([
      sb.from('chat_mensajes').select('*').or('de.eq.'+me+',para.eq.'+me).order('ts',{ascending:false}).limit(400),
      sb.from('chat_items').select('*').or('user_id.eq.'+me+',responsable.eq.'+me).order('ts',{ascending:false}).limit(600)]);
    if(m.error||i.error) throw (m.error||i.error);
    if(me!==chMe()) return;
    chS.err=''; chS.msgs=chMerge([],m.data); chS.items=chMerge([],i.data); chS.loaded=true;
  }catch(e){ chS.err=/relation|does not exist|schema cache|permission/i.test(e.message||'')?'El chat aún no está activado en la base de datos (faltan sus tablas).':'No se pudo conectar el chat. Se reintenta solo.'; }
}
async function chSendMsg(para,texto,adj,origen){
  const m={id:uidf('cm_'),de:chMe(),para,texto,adjuntos:adj||[],ts:new Date().toISOString(),leido_ts:null,editado:false,eliminado:false,origen:origen||null};
  const {error}=await sb.from('chat_mensajes').insert(m);
  if(error){ shareToast('No se pudo enviar. Tu texto se conserva.'); return null; }
  chS.msgs=chMerge(chS.msgs,[m]); return m;
}
async function chPatchMsg(id,patch){
  const {error}=await sb.from('chat_mensajes').update(patch).eq('id',id);
  if(error){ shareToast('No se pudo guardar el cambio.'); return false; }
  chS.msgs=chS.msgs.map(m=>m.id===id?Object.assign({},m,patch):m); return true;
}
async function chSaveItem(row){
  const {error}=await sb.from('chat_items').upsert(row);
  if(error){ shareToast('No se pudo guardar. Tu texto se conserva.'); return false; }
  chS.items=chMerge(chS.items,[row]); return true;
}
async function chDelItem(id){
  const {error}=await sb.from('chat_items').delete().eq('id',id);
  if(error){ shareToast('No se pudo eliminar.'); return false; }
  chS.items=chS.items.filter(x=>x.id!==id); return true;
}
async function chMarkRead(){
  const me=chMe(); const ids=chS.msgs.filter(m=>m.para===me&&m.de===chS.cur&&!m.leido_ts&&!m.eliminado).map(m=>m.id);
  if(!ids.length||!chS.open||chS.view!=='chat') return;
  const ts=new Date().toISOString(); const {error}=await sb.from('chat_mensajes').update({leido_ts:ts}).in('id',ids);
  if(!error){ chS.msgs=chS.msgs.map(m=>ids.includes(m.id)?Object.assign({},m,{leido_ts:ts}):m); chRenderDock(); }
}

/* ---------------- Arranque ---------------- */
function chEnsure(){
  if(!session){ chStop(); return; }
  if(chS.started) return;
  chS.started=true; chS.me=chMe();
  let r=chById('ch-root'); if(!r){ r=document.createElement('div'); r.id='ch-root'; document.body.appendChild(r); }
  r.innerHTML='<section class="ch-panel" id="ch-panel" hidden aria-label="Chat"><div class="ch-hd"><div><b id="ch-who"></b><small id="ch-sub"></small></div><button data-a="min" id="ch-min"></button><button data-a="close" aria-label="Cerrar">✕</button></div><div class="ch-log" id="ch-log"></div><div class="ch-pick" id="ch-pick" hidden></div><div class="ch-ft" id="ch-ft"><div class="ch-attl" id="ch-att"></div><div class="ch-row ch-compose"><button data-a="clip" aria-label="Adjuntar archivo">📎</button><input type="file" id="ch-file" hidden><textarea id="ch-txt" rows="1" aria-label="Mensaje" placeholder="Escribe un mensaje o pega un link"></textarea></div><div class="ch-row ch-end"><button class="ch-mini" id="ch-next" data-a="next" hidden></button><button data-a="cancel">Cancelar</button><button class="ch-go" data-a="send">Enviar</button></div></div></section><nav class="ch-dock" id="ch-dock" aria-label="Conversaciones"></nav>';
  chRenderAll();
  chLoad().then(()=>{ chRenderAll(); });
  chS.timer=setInterval(async()=>{ if(!session||document.hidden||chS.busy) return; await chLoad(); const sig=chS.msgs.length+'|'+chS.msgs.map(m=>(m.leido_ts?1:0)+(m.eliminado?1:0)+(m.editado?1:0)).join('')+'|'+chS.items.length+'|'+chS.items.filter(x=>x.hecho).length+'|'+chS.err;
    if(sig!==chS.sig){ chS.sig=sig; chRenderDock(); if(chS.open&&!chS.draft) chRenderLog(); } chMarkRead(); },5000);
}
function chStop(){ if(!chS.started) return; clearInterval(chS.timer); chS.started=false; Object.assign(chS,{open:false,cur:'arya',view:'chat',msgs:[],items:[],draft:null,att:[],loaded:false}); const r=chById('ch-root'); if(r) r.remove(); }
function chToggle(v){ chS.open=(v===undefined)?!chS.open:v; chRenderAll(); if(chS.open){ setTimeout(()=>{ const t=chById('ch-txt'); if(t) t.focus(); },0); chMarkRead(); } }

/* ---------------- Pantalla ---------------- */
function chConvs(){
  const me=chMe(), hid=chHidden(); const last={};
  chS.msgs.forEach(m=>{ const o=m.de===me?m.para:m.de; if(!last[o]||m.ts>last[o]) last[o]=m.ts; });
  let ids=Object.keys(last).filter(id=>store.activeStaff().some(u=>u.id===id)&&!(hid[id]&&last[id]<=hid[id])).sort((a,b)=>last[b].localeCompare(last[a])).slice(0,4);
  if(chS.open&&chS.view==='chat'&&chS.cur!=='arya'&&chS.cur!=='new'&&!ids.includes(chS.cur)) ids.unshift(chS.cur);
  return ids;
}
function chRenderDock(){
  const d=chById('ch-dock'); if(!d) return; const me=chMe(); const un=id=>chS.msgs.filter(m=>m.de===id&&m.para===me&&!m.leido_ts&&!m.eliminado).length;
  const b=(id,cls)=>'<button class="ch-bub '+cls+(chS.open&&chS.view==='chat'&&chS.cur===id?' on':'')+'" data-a="chat" data-id="'+id+'" title="'+chNom(id)+'" aria-label="'+chNom(id)+'"'+(chFoto(id)?' style="background:url(\''+chEsc(chFoto(id))+'\') center/cover"':'')+'>'+(chFoto(id)?'':chIni(id))+(un(id)?'<i>'+un(id)+'</i>':'')+(id!=='arya'?'<span class="ch-x" role="button" aria-label="Cerrar esta conversación" title="Cerrar conversación" data-a="chide" data-id="'+id+'">✕</span>':'')+'</button>';
  const tot=chUnread(chS.msgs,me);
  const fp=chFoto('arya');
  d.innerHTML='<button class="ch-bub ch-fab'+(chS.open&&chS.cur==='arya'&&chS.view==='chat'?' on':'')+'" data-a="toggle" aria-label="Arya, abrir o cerrar el chat (F7)" title="Arya (F7)"'+(fp?' style="background:url(\''+chEsc(fp)+'\') center/cover"':'')+'>'+(fp?'':'F7')+'<em>F7</em>'+(tot?'<i>'+tot+'</i>':'')+'</button>'+(chS.open?chConvs().map(id=>b(id,'')).join('')+'<button class="ch-bub'+(chS.cur==='new'&&chS.open?' on':'')+'" data-a="new" title="Nueva conversación" aria-label="Nueva conversación">＋</button>':'');
}
function chRenderAll(){
  const p=chById('ch-panel'); if(!p) return; p.hidden=!chS.open; chRenderDock(); if(!chS.open) return;
  const min=chS.view==='min'; const pend=chS.items.filter(x=>x.tipo==='captura'&&x.origen==='arya').length;
  chById('ch-who').textContent=min?'Minuta general':chS.cur==='new'?'Nueva conversación':chNom(chS.cur);
  chById('ch-sub').textContent=min?'Siempre viva. Tus notas y palomeos.':chS.cur==='arya'?'Tu asistente. Solo tú ves esto.':chS.cur==='new'?'Elige con quién':'Solo ustedes dos ven esta conversación.';
  chById('ch-min').textContent=min?'← Chat':'📝 Minuta general';
  chById('ch-ft').hidden=min||chS.cur==='new';
  const nx=chById('ch-next'); nx.hidden=!(chS.cur==='arya'&&pend&&!chS.draft); nx.textContent='✨'; nx.title='Clasificar pendientes ('+pend+')'; nx.setAttribute('aria-label',nx.title);
  chById('ch-txt').placeholder=chS.cur==='arya'?'Dicta o escribe lo que quieres anotar':'Escribe un mensaje o pega un link';
  chRenderAtt(); chRenderLog(true); if(!chS.draft){ chS.pick=false; } chRenderPick();
}
function chRenderAtt(){ const a=chById('ch-att'); if(a) a.innerHTML=chS.att.map((x,i)=>'<span class="ch-chip">'+chEsc(x.n)+' <button data-a="rmatt" data-id="'+i+'" aria-label="Quitar">✕</button></span>').join(''); }
function chRenderLog(bottom){
  const L=chById('ch-log'); if(!L) return; const top=L.scrollTop;
  let h=chS.err?'<div class="ch-warn">'+chEsc(chS.err)+'</div>':'';
  if(chS.view==='min') h+=(chS.draft?chCard():'')+chMinuta();
  else if(chS.cur==='new') h+='<div class="ch-people">'+chPeople().map(u=>'<button data-a="chat" data-id="'+u.id+'">'+avatar(u,true)+' '+chEsc(u.name)+'</button>').join('')+'</div>';
  else if(chS.cur==='arya') h+=chAryaLog();
  else h+=chConvLog();
  L.innerHTML=h; L.scrollTop=bottom?L.scrollHeight:top;
}
function chBub(cls,body,meta){ return '<div class="ch-m'+(cls?' '+cls:'')+'">'+body+'<div class="ch-meta">'+meta+'</div></div>'; }
function chAdj(m){ return (m.adjuntos||[]).map(a=>'<div><a href="'+chEsc(a.u)+'" target="_blank" rel="noopener">📎 '+chEsc(a.n||'archivo')+'</a></div>').join(''); }
function chConvLog(){
  const me=chMe(), p=chS.cur; let h='';
  const list=chS.msgs.filter(m=>(m.de===me&&m.para===p)||(m.de===p&&m.para===me)).sort((a,b)=>String(a.ts).localeCompare(String(b.ts)));
  if(!list.length&&!chS.draft) h+='<div class="ch-hint">Aún no hay mensajes. Escribe el primero.</div>';
  list.forEach(m=>{
    const mine=m.de===me, d=chS.draft&&chS.draft.msg&&chS.draft.msg.id===m.id;
    if(m.eliminado){ h+='<div class="ch-m'+(mine?' me':'')+' ch-gone">🚫 Mensaje eliminado</div>'; return; }
    const it=chS.items.find(x=>x.mensaje_id===m.id&&x.origen==='mensaje');
    const btns=mine?(m.origen==='arya'?'':'<button data-a="emsg" data-id="'+m.id+'" aria-label="Corregir">✏️</button>'):('<button data-a="conv" data-id="'+m.id+'" aria-label="Transformar" title="Transformar en nota, palomeo o actividad">✨</button>');
    h+=chBub(mine?'me':'',(m.origen==='arya'?'<span class="ch-tag">✨ Desde nota mágica</span><br>':'')+chLive(m.texto)+chAdj(m),'<span>'+chHora(m.ts)+'</span>'+(mine?'<span class="'+(m.leido_ts?'ch-read':'')+'">'+(m.leido_ts?'✓✓ ':'✓ ')+chStatus(m)+'</span>':'')+(m.editado?'<span>editado</span>':'')+(it?'<span>'+chKinds[it.tipo==='palomeo'?'palo':it.tipo==='nota'?'nota':'act'].replace(/^\S+\s/,'')+'</span><button data-a="eitem" data-id="'+it.id+'" aria-label="Corregir lo transformado">✏️</button>':'')+btns);
    if(d) h+=chCard();
  });
  if(chS.draft&&!chS.draft.msg) h+=chCard();
  return h;
}
function chAryaLog(){
  const me=chMe(); let h=chBub('ch-sys','Hola, soy Arya. Dicta o escribe y yo lo anoto. Después, en la compu, decidimos qué es.','');
  chS.items.filter(x=>x.origen==='arya'&&x.user_id===me).sort((a,b)=>String(a.ts).localeCompare(String(b.ts))).forEach(x=>{
    const cp=store.project(x.proyecto_id)||{}, cc=store.client(x.cliente_id)||{};
    const lab={captura:'Por clasificar',nota:'📝 Nota',palomeo:'☐ Palomeo · '+chEsc((cc.name||'')+' › '+(cp.name||'')),actividad:'📌 Actividad creada',mensaje:'💬 Enviado'}[x.tipo]||'';
    const open=chS.draft&&chS.draft.item&&chS.draft.item.id===x.id;
    h+=chBub('me',chLive(x.texto),'<span>'+chHora(x.ts)+'</span><span>'+lab+'</span>'+(x.editado?'<span>editado</span>':'')+(x.tipo==='actividad'?'':'<button data-a="eitem" data-id="'+x.id+'" aria-label="Corregir">✏️</button>')+(x.tipo==='captura'?'<button data-a="clas" data-id="'+x.id+'">✨ Clasificar</button>':''));
    if(open) h+=chCard();
  });
  return h;
}
function chMinuta(){
  const me=chMe();
  const mine=chS.items.filter(x=>x.tipo==='palomeo'&&(x.user_id===me||x.responsable===me));
  const g=chGroupPalos(mine.map(x=>Object.assign({},x,{cliente:(store.client(x.cliente_id)||{}).name||'Sin cliente',proyecto:(store.project(x.proyecto_id)||{}).name||'Sin proyecto'})));
  let h='<div class="ch-sec">Palomeos</div>'+(g.length?'':'<div class="ch-hint">Aún no hay palomeos.</div>');
  h+=g.map(c=>'<div class="ch-m ch-wide"><p class="ch-cli">'+chEsc(c.cliente)+'</p>'+c.proyectos.map(p=>'<p class="ch-pro">'+chEsc(p.proyecto)+'</p>'+p.items.map(x=>'<div class="ch-row ch-between"><label class="ch-chk"><input type="checkbox" data-a="tick" data-id="'+x.id+'"'+(x.hecho?' checked':'')+'><span>'+chLive(x.texto)+' <small class="ch-hint">· '+chEsc(chNom(x.responsable||x.user_id))+'</small></span></label><button data-a="eitem" data-id="'+x.id+'" aria-label="Corregir">✏️</button></div>').join('')).join('')+'</div>').join('');
  const notas=chS.items.filter(x=>(x.tipo==='nota'||x.tipo==='mensaje')&&x.user_id===me).sort((a,b)=>String(b.ts).localeCompare(String(a.ts)));
  h+='<div class="ch-sec">Notas</div>'+(notas.length?'':'<div class="ch-hint">Aún no hay notas.</div>');
  h+=notas.map(x=>{ const para=chMids(x).map(id=>chS.msgs.find(y=>y.id===id)).filter(Boolean).map(m=>chNom(m.para)).join(', ');
    return '<div class="ch-m ch-wide">'+(x.tipo==='mensaje'?'<span class="ch-tag">💬 Enviada a '+chEsc(para)+'</span><br>':'')+chLive(x.texto)+'<div class="ch-meta"><span>'+chHora(x.ts)+'</span>'+(x.editado?'<span>editado</span>':'')+'<button data-a="eitem" data-id="'+x.id+'" aria-label="Corregir">✏️</button></div></div>'; }).join('');
  return h;
}

/* ---------------- Tarjeta «¿Qué es esto?» ---------------- */
function chSel(key,label,opts,val){ return '<label>'+label+'<select data-f="'+key+'"><option value="">Elige…</option>'+opts.map(o=>'<option value="'+chEsc(o[0])+'"'+(val===o[0]?' selected':'')+'>'+chEsc(o[1])+'</option>').join('')+'</select></label>'; }
function chCard(){
  const d=chS.draft; const head='<div class="ch-card"><b>'+(d.edit?'✏️ Corregir':'✨ ¿Qué es esto?')+'</b><label>Texto<textarea data-f="t" rows="2">'+chEsc(d.t)+'</textarea></label>';
  const foot=(d.err?'<div class="ch-warn">'+chEsc(d.err)+'</div>':'')+'<div class="ch-row ch-end">'+(d.edit?'<button data-a="del" style="margin-right:auto">'+(chS.sure?'Sí, eliminar':'Eliminar')+'</button>':'')+'<button data-a="dno">'+(d.edit?'Cancelar':'Descartar')+'</button><button class="ch-go" data-a="dok">'+(d.edit?'Guardar cambios':'Aprobar')+'</button></div></div>';
  if(d.plain) return head+foot;
  let h=head+'<div class="ch-chips">'+Object.entries(chKinds).filter(([k])=>k!=='msg'||!d.msg).map(([k,v])=>'<button data-a="kind" data-id="'+k+'" class="'+(d.k===k?'on':'')+'">'+v+'</button>').join('')+'</div>';
  if(d.k==='msg'){ const ppl=chPeople(), sel=chRecipients(d), all=ppl.length&&ppl.every(u=>sel.includes(u.id));
    const lab=!sel.length?'Elegir personas…':all?'Todos ('+sel.length+')':sel.length<=2?sel.map(chNom).join(', '):sel.length+' personas';
    h+='<div class="ch-to"><span>Para</span>'+(d.lockTos?'<b>'+chEsc(sel.map(chNom).join(', '))+'</b><div class="ch-hint">Los destinatarios no se cambian al corregir.</div>':'<button type="button" class="ch-pickbtn" data-a="pick">👥 '+chEsc(lab)+'</button>')+'</div><div class="ch-hint">Queda como nota en tu Minuta general y cada persona la recibe como mensaje suyo, solo para ella.</div>'; }
  if(d.k==='nota') h+='<div class="ch-hint">Texto en tu <b>Minuta general</b>.</div>';
  if(d.k==='palo'||d.k==='act'){
    const ps=store.d.projects.filter(p=>p.clientId===d.c), ts=store.d.tasks.filter(t=>t.projectId===d.p), tk=store.task(d.a), subs=tk?(tk.subtasks||[]).filter(x=>!x.parentId):[];
    h+='<div class="ch-hint">'+(d.k==='palo'?'Casilla en la <b>Minuta general</b>. Solo cliente y proyecto.':'Vive en la <b>tarea del proyecto</b>, con fecha.')+'</div>'
      +(d.auto&&d.c?'<div class="ch-hint">✨ Arya sugirió el cliente'+(d.p?' y el proyecto':'')+' por el nombre. Corrígelo si no es.</div>':'')+chSel('c','Cliente',store.d.clients.map(c=>[c.id,c.name]).sort((a,b)=>a[1].localeCompare(b[1])),d.c)+chSel('p','Proyecto',ps.map(p=>[p.id,p.name]),d.p)
      +chSel('r','Responsable',store.activeStaff().map(u=>[u.id,u.id===chMe()?'Tú':u.name]),d.r||chMe());
    if(d.k==='act') h+=chSel('a','Tarea',ts.map(t=>[t.id,t.name]),d.a)+chSel('s','Subtarea (opcional)',subs.map(s=>[s.id,s.name]),d.s)+'<label>Fecha<input type="date" data-f="d" value="'+chEsc(d.d||'')+'"></label>';
  }
  return h+foot;
}
/* Primera propuesta de Arya: tipo por palabras y cliente/proyecto por nombre. */
function chAuto(t,base,noMsg){
  let k=chGuess(t); if(noMsg&&k==='msg') k='nota';
  const sg=chSuggest(t,store.d.clients,store.d.projects); if(sg.c&&(k==='nota')) k='palo';
  return Object.assign({t,k,c:sg.c,p:sg.p,auto:!!sg.c},base);
}
function chDraft(base){ return Object.assign({k:'nota',tos:[],lockTos:false,c:'',p:'',a:'',s:'',d:'',r:chMe(),err:'',edit:false,plain:false,item:null,msg:null},base); }
function chCtx(d){ return {canAssign:chCanAssign(),me:chMe(),hasTasks:d.k==='act'?store.d.tasks.some(t=>t.projectId===d.p):true}; }

function chRenderPick(){
  const o=chById('ch-pick'); if(!o) return; if(!chS.pick||!chS.draft){ o.hidden=true; return; }
  const sel=chRecipients(chS.draft), ppl=chPeople(), all=ppl.length&&ppl.every(u=>sel.includes(u.id)); const keep=o.querySelector('.ch-pgrid');
  const top=keep?keep.scrollTop:0;
  o.innerHTML='<div class="ch-ph"><b>¿A quién se lo mandas?</b><button data-a="pdone">Listo</button></div><button class="ch-pall'+(all?' on':'')+'" data-a="pall">'+(all?'✓ ':'')+'Todos</button><div class="ch-pgrid">'+ppl.map(u=>'<button class="ch-pp'+(sel.includes(u.id)?' on':'')+'" data-a="ptog" data-id="'+u.id+'">'+avatar(u,true)+'<span>'+chEsc(u.name.split(' ')[0])+'</span>'+(sel.includes(u.id)?'<i>✓</i>':'')+'</button>').join('')+'</div><div class="ch-hint" style="text-align:center">'+(sel.length?sel.length+' elegida(s)':'Toca para elegir')+'</div>';
  o.hidden=false; const g=o.querySelector('.ch-pgrid'); if(g) g.scrollTop=top;
}
/* ---------------- Aprobar, corregir, eliminar ---------------- */
async function chApprove(){
  const d=chS.draft; if(!d||chS.busy) return;
  if(d.plain){ if(!d.t.trim()){ d.err='Escribe el texto.'; return chRenderLog(); } chS.busy=true; try{ const ok=await chSaveItem(Object.assign({},d.item,{texto:d.t,editado:d.item.tipo!=='captura'})); if(ok){ chS.draft=null; } else return; } finally{ chS.busy=false; } return chRenderAll(); }
  const err=chValidate(d,chCtx(d)); if(err){ d.err=err; return chRenderLog(); }
  chS.busy=true;
  try{
    const me=chMe(), old=d.item; const row=old?Object.assign({},old):{id:uidf('ci_'),user_id:me,creado_por:me,origen:d.msg?'mensaje':'arya',mensaje_id:d.msg?d.msg.id:null,ts:new Date().toISOString(),hecho:false,tipo:'captura'};
    if(old&&old.tipo==='actividad'){ d.err='Esa actividad ya vive en su tarea; edítala allá.'; return chRenderLog(); }
    // mensajes anteriores (si lo clasificado era un mensaje enviado)
    const olds=old&&old.tipo==='mensaje'?chMids(old).map(id=>chS.msgs.find(m=>m.id===id)).filter(Boolean):[];
    if(d.k==='msg'){
      if(olds.length){ for(const om of olds){ if(om.texto!==d.t&&!await chPatchMsg(om.id,{texto:d.t,editado:true})) return; } row.mensaje_id=olds[0].id; row.ref={mids:olds.map(m=>m.id)}; }
      else{ const mids=[]; for(const to of chRecipients(d)){ const m=await chSendMsg(to,d.t,[],'arya'); if(!m){ d.err='No se pudo enviar a '+chNom(to)+(mids.length?'. Ya se envió a '+mids.length+' persona(s); quita esas y reintenta.':'.'); d.tos=chRecipients(d).filter(x=>!chS.msgs.some(y=>mids.includes(y.id)&&y.para===x)); return chRenderLog(); } mids.push(m.id); } row.mensaje_id=mids[0]; row.ref={mids}; }
      row.tipo='mensaje'; row.cliente_id=null; row.proyecto_id=null; row.responsable=null;
    }else{
      for(const om of olds){ if(!await chPatchMsg(om.id,{eliminado:true,texto:'',adjuntos:[]})) return; } if(olds.length) row.ref=null;
      if(d.k==='nota'){ row.tipo='nota'; row.cliente_id=null; row.proyecto_id=null; row.responsable=null; }
      else if(d.k==='palo'){ row.tipo='palomeo'; row.cliente_id=d.c; row.proyecto_id=d.p; row.responsable=d.r||me; }
      else{
        const st={name:d.t,personId:d.r||me,date:d.d,time:'',durMin:null,invitados:[]}; if(d.s) st.parentId=d.s;
        store.addSubtask(d.a,st); logEvent(d.a,'Creó la actividad «'+st.name.slice(0,80)+'» desde el chat con Arya');
        row.tipo='actividad'; row.cliente_id=d.c; row.proyecto_id=d.p; row.responsable=d.r||me; row.ref={tid:d.a,sid:st.id};
      }
    }
    row.texto=d.t; row.editado=!!old&&old.tipo!=='captura';
    if(!await chSaveItem(row)) return;
    chS.draft=null; chS.sure=false; shareToast(d.k==='act'?'Actividad creada en la tarea.':d.k==='palo'?'Palomeo en tu Minuta general.':d.k==='msg'?'Enviado y anotado.':'Nota guardada.');
  } finally { chS.busy=false; }
  chRenderAll();
}
async function chDeleteDraft(){
  const d=chS.draft; if(!d||!d.item) return; if(!chS.sure){ chS.sure=true; return chRenderLog(); }
  chS.busy=true; try{
    const old=d.item; if(old.tipo==='mensaje'){ for(const id of chMids(old)){ const m=chS.msgs.find(x=>x.id===id); if(m&&!await chPatchMsg(m.id,{eliminado:true,texto:'',adjuntos:[]})) return; } }
    if(!await chDelItem(old.id)) return; chS.draft=null; chS.sure=false;
  } finally { chS.busy=false; }
  chRenderAll();
}
async function chSend(){
  const t=chById('ch-txt'), txt=t.value.trim(); if((!txt&&!chS.att.length)||chS.busy||chS.cur==='new') return;
  chS.busy=true; try{
    if(chS.cur==='arya'){ if(!txt) return; const row={id:uidf('ci_'),user_id:chMe(),creado_por:chMe(),tipo:'captura',origen:'arya',texto:txt,ts:new Date().toISOString(),hecho:false,editado:false}; if(!await chSaveItem(row)) return; }
    else{ const m=await chSendMsg(chS.cur,txt,chS.att.slice(),null); if(!m) return; }
    t.value=''; chGrow(); chS.att=[];
  } finally { chS.busy=false; }
  chRenderAll(); const L=chById('ch-log'); if(L) L.scrollTop=L.scrollHeight;
}
function chGrow(){ const t=chById('ch-txt'); if(!t) return; t.style.height='40px'; t.style.height=Math.min(t.scrollHeight+2,80)+'px'; t.style.overflowY=t.scrollHeight+2>80?'auto':'hidden'; }
async function chAttach(file){
  if(!file) return; if(file.size>8*1024*1024){ shareToast('El archivo pesa más de 8 MB.'); return; }
  try{ const ext=(file.name.split('.').pop()||'bin').toLowerCase().slice(0,8); const u=await dbUploadFile(file,'chat',ext,file.type); chS.att.push({n:file.name,u}); chRenderAtt(); }
  catch(e){ shareToast('No se pudo subir el archivo.'); }
}

/* ---------------- Eventos ---------------- */
document.addEventListener('click',async e=>{
  const b=e.target.closest&&e.target.closest('#ch-root [data-a]'); if(!b) return; const a=b.dataset.a, id=b.dataset.id;
  if(a==='toggle'){ if(chS.open&&(chS.cur!=='arya'||chS.view!=='chat')){ chS.cur='arya'; chS.view='chat'; chS.draft=null; chRenderAll(); } else chToggle(); }
  else if(a==='close') chToggle(false);
  else if(a==='chide'){ const h=chHidden(); h[id]=new Date().toISOString(); chSetHidden(h); if(chS.cur===id){ chS.cur='arya'; chS.view='chat'; chS.draft=null; } chRenderAll(); }
  else if(a==='chat'){ if(chS.cur==='new'){ const h=chHidden(); if(h[id]){ delete h[id]; chSetHidden(h); } } chS.cur=id; chS.view='chat'; chS.draft=null; chS.sure=false; chRenderAll(); chMarkRead(); }
  else if(a==='new'){ chS.cur='new'; chS.view='chat'; chS.draft=null; chRenderAll(); }
  else if(a==='min'){ chS.view=chS.view==='min'?'chat':'min'; chS.draft=null; chRenderAll(); }
  else if(a==='clip') chById('ch-file').click();
  else if(a==='rmatt'){ chS.att.splice(+id,1); chRenderAtt(); }
  else if(a==='send') chSend();
  else if(a==='cancel'){ chById('ch-txt').value=''; chGrow(); chS.att=[]; chS.draft=null; chS.sure=false; chRenderAll(); }
  else if(a==='next'){ const x=chS.items.filter(i=>i.tipo==='captura'&&i.origen==='arya').sort((p,q)=>String(p.ts).localeCompare(String(q.ts)))[0]; if(x){ chS.draft=chDraft(chAuto(x.texto,{item:x})); chRenderAll(); } }
  else if(a==='clas'){ const x=chS.items.find(i=>i.id===id); if(x){ chS.draft=chDraft(chAuto(x.texto,{item:x})); chRenderLog(); } }
  else if(a==='emsg'){ const m=chS.msgs.find(x=>x.id===id); if(m){ chS.draft=chDraft({plain:true,msg:m,t:m.texto,edit:true,item:null,k:'nota'}); chS.draft.plainMsg=true; chRenderLog(); } }
  else if(a==='eitem'){ const x=chS.items.find(i=>i.id===id); if(!x) return; const m=x.tipo==='mensaje'?chS.msgs.find(y=>y.id===x.mensaje_id):null;
    chS.draft=x.tipo==='captura'?chDraft({plain:true,item:x,t:x.texto,edit:true}):chDraft({item:x,t:x.texto,edit:true,k:x.tipo==='palomeo'?'palo':x.tipo==='mensaje'?'msg':'nota',c:x.cliente_id||'',p:x.proyecto_id||'',r:x.responsable||chMe(),tos:x.tipo==='mensaje'?chMids(x).map(id=>(chS.msgs.find(y=>y.id===id)||{}).para).filter(Boolean):[],lockTos:x.tipo==='mensaje',msg:x.origen==='mensaje'?chS.msgs.find(y=>y.id===x.mensaje_id)||{id:x.mensaje_id}:null});
    chS.sure=false; chRenderLog(); }
  else if(a==='conv'){ const m=chS.msgs.find(x=>x.id===id); if(!m) return; const it=chS.items.find(x=>x.mensaje_id===id&&x.origen==='mensaje');
    chS.draft=it?chDraft({item:it,msg:m,t:it.texto,edit:true,k:it.tipo==='palomeo'?'palo':'nota',c:it.cliente_id||'',p:it.proyecto_id||'',r:it.responsable||chMe()}):chDraft(chAuto(m.texto,{msg:m},true)); chRenderLog(); }
  else if(a==='pick'){ chS.pick=true; chRenderPick(); }
  else if(a==='pdone'){ chS.pick=false; chRenderPick(); if(chS.draft) chS.draft.err=''; chRenderLog(); }
  else if(a==='pall'){ const d=chS.draft; const ppl=chPeople(); d.tos=ppl.every(u=>chRecipients(d).includes(u.id))?[]:ppl.map(u=>u.id); chRenderPick(); }
  else if(a==='ptog'){ const d=chS.draft, l=new Set(chRecipients(d)); l.has(id)?l.delete(id):l.add(id); d.tos=[...l]; chRenderPick(); }
  else if(a==='kind'){ chS.draft.k=id; chS.draft.err=''; chRenderLog(); }
  else if(a==='dok') chApprove();
  else if(a==='dno'){ chS.draft=null; chS.sure=false; chRenderAll(); }
  else if(a==='del') chDeleteDraft();
  else if(a==='tick'){ const x=chS.items.find(i=>i.id===id); if(x){ const v=b.checked; if(!await chSaveItem(Object.assign({},x,{hecho:v}))){ b.checked=!v; } } }
});
document.addEventListener('change',e=>{
  const t=e.target; if(chS.draft&&t.closest&&t.closest('#ch-root')&&(t.dataset.all||t.dataset.to)){ const d=chS.draft;
    if(t.dataset.all) d.tos=t.checked?chPeople().map(u=>u.id):[]; else { const l=new Set(chRecipients(d)); t.checked?l.add(t.dataset.to):l.delete(t.dataset.to); d.tos=[...l]; }
    d.err=''; chRenderLog(); return; }
  if(e.target.id==='ch-file'){ chAttach(e.target.files[0]); e.target.value=''; return; }
  const k=e.target.dataset&&e.target.dataset.f; if(!k||!chS.draft||!e.target.closest('#ch-root')||k==='t') return;
  const d=chS.draft; d[k]=e.target.value; d.err='';
  if(k==='c'){ d.p=''; d.a=''; d.s=''; } if(k==='p'){ d.a=''; d.s=''; } if(k==='a') d.s='';
  chRenderLog();
});
document.addEventListener('input',e=>{ if(e.target.id==='ch-txt') chGrow(); else if(e.target.dataset&&e.target.dataset.f==='t'&&chS.draft&&e.target.closest('#ch-root')) chS.draft.t=e.target.value; });
document.addEventListener('keydown',e=>{
  if(!session) return;
  if(e.key==='F7'){ e.preventDefault(); chToggle(); return; }
  if(e.key==='F9'){ e.preventDefault(); if(typeof toggleNotif==='function') toggleNotif(); return; }
  if(e.key==='Escape'&&chS.open&&!e.defaultPrevented&&!document.querySelector('.modal.active')){ chToggle(false); return; }
  if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing&&e.target.id==='ch-txt'){ e.preventDefault(); chSend(); }
});
