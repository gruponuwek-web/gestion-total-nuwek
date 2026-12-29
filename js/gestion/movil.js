// ============================================================
//  Versión de celular: módulos, Arya por voz y chat con Arya. Personas y grupos: movil-chat.js.
//  Reutiliza los datos y la lógica de chat.js: aquí solo está la pantalla.
//  La ve todo el equipo en el celular (MV_USERS=null). Para limitarla: MV_USERS=['u_car',...].
// ============================================================
const MV_USERS=null;
const mvAllowed=()=>!MV_USERS||MV_USERS.includes(currentUser);
const mv={on:false,out:false,screen:'home',text:'',ask:false,sent:false,resume:false,wipe:false,w:null,cmd:false,att:false,sig:'',draft:'',range:null,cur:'',drafts:{},files:{},reading:false,sending:false,at:''};
const mvEsc=s=>chEsc(s);
const mvKey=()=>'nuwekMvNotas_'+currentUser;
const mvSaveText=()=>{ try{ localStorage.setItem(mvKey(),JSON.stringify(mv.text)); }catch(e){} };
const mvLoadText=()=>{ try{ const v=JSON.parse(localStorage.getItem(mvKey())||'""'); return Array.isArray(v)?v.join('\n'):String(v||''); }catch(e){ return ''; } };
const mvNotes=()=>mv.text.split('\n').map(x=>x.trim()).filter(Boolean);   // cada renglón es una nota
const mvPhone=()=>window.matchMedia('(pointer: coarse)').matches&&Math.min(window.innerWidth,screen.width,screen.height)<=600;   // solo teléfonos, no ventanas angostas de la compu
const mvFace=()=>(store.person('arya')||{}).photo||'img/arya.jpg';
const mvCaps=()=>chS.items.filter(x=>x.origen==='arya'&&x.user_id===currentUser).sort((a,b)=>String(a.ts).localeCompare(String(b.ts)));
const mvPend=()=>mvCaps().filter(chPorClasificar);
function mvRoot(){ let r=document.getElementById('mv'); if(!r){ r=document.createElement('div'); r.id='mv'; document.body.appendChild(r); } return r; }

/* ---------------- Encender y apagar ---------------- */
/* Mientras la versión de celular está a la vista, render() de app.js no dibuja el portal */
const mvCovers=()=>!!session&&!mv.out&&mvAllowed()&&mvPhone();
function mvCheck(){
  const should=!!session&&mvAllowed()&&mvPhone();
  if(should&&!mv.on){ mv.on=true; mv.out=false; mv.screen='home'; mv.text=mvLoadText(); const av=document.getElementById('notion-aviso'); if(av) av.remove(); chEnsure(); mvRender(); render(); }
  else if(!should&&mv.on){ mv.on=false; mvJornada(false); const r=document.getElementById('mv'); if(r) r.remove(); document.body.classList.remove('mv-on'); const b=document.getElementById('mv-back'); if(b) b.remove(); if(session) render(); return; }
  if(!mv.on) return;
  if(!mv.out&&mv.screen==='chat'&&!mv.w){ const sig=chS.items.map(x=>x.id+x.tipo).join()+chS.replies.length+chDeArya(chS.msgs,currentUser).length+chEncSig()+chS.err; if(sig!==mv.sig){ mv.sig=sig; mvLog(); } }
  else if(!mv.out&&(mv.screen==='home'||mv.screen==='list')&&!mv.w){ const sig=mvListSig()+(mv.screen==='home'?mvLzSig():''), s=document.getElementById('mv-sheet'); if(sig!==mv.sig&&!(s&&s.innerHTML)){ mv.sig=sig; mvRender(); } }
  else if(!mv.out&&mv.screen==='lz'){ const sig=mvLzSig(); if(sig!==mv.sig&&!mvLz.sheet){ mv.sig=sig; mvRender(); } }
  else if(!mv.out&&mv.screen==='conv'&&!mv.w){ const sig=mvConvSig(); if(sig!==mv.sig){ mv.sig=sig; mvConvLog(); } mvRead(); }
}
/* Mi jornada: la misma pantalla de Jornadas, siempre con mi usuario. Va en su propia capa para que no se recargue al redibujar */
function mvJornada(abrir){
  let c=document.getElementById('mv-jr');
  if(!abrir){ if(c) c.remove(); return; }
  if(c) return;
  const ver=((document.querySelector('meta[name="app-version"]')||{}).content||'1');
  c=document.createElement('div'); c.id='mv-jr';
  c.style.cssText='position:fixed;inset:0;z-index:100000;display:flex;flex-direction:column;background:#223c36';
  c.innerHTML='<button style="border:0;background:none;color:#fff;text-align:left;font:600 15px inherit;padding:calc(10px + env(safe-area-inset-top)) 16px 10px">‹ Módulos</button><iframe title="Mi jornada" allow="geolocation; camera" style="flex:1;border:0;width:100%;background:#fff" src="registro-jornada/index.html?embed=1&yo=1&v='+encodeURIComponent(ver)+'"></iframe>';
  c.querySelector('button').onclick=()=>mvJornada(false);
  document.body.appendChild(c);
}
/* Salir un momento al portal completo; queda un botón para volver */
function mvLeave(){
  mv.out=true; mvRoot().hidden=true; document.body.classList.remove('mv-on'); render();
  let b=document.getElementById('mv-back'); if(!b){ b=document.createElement('button'); b.id='mv-back'; b.textContent='← Volver a módulos'; b.onclick=()=>{ b.remove(); mv.out=false; mv.screen='home'; mvRender(); render(); }; document.body.appendChild(b); }
}

/* ---------------- Pantallas ---------------- */
function mvRender(){
  if(!mv.on||mv.out) return; const r=mvRoot(); r.hidden=false; document.body.classList.add('mv-on'); mvFit();
  const old=r.querySelector('.mv-wb,.mv-body'), at=mv.w?'w'+mv.w.k+mv.w.i:mv.screen, top=old&&mv.at===at?old.scrollTop:0; mv.at=at;   // elegir algo no regresa la lista al inicio
  mvScreen(r); const now=r.querySelector('.mv-wb,.mv-body'); if(now&&top) now.scrollTop=top;
}
function mvScreen(r){
  if(mv.w){ r.innerHTML=mvWizard(); return; }
  const me=store.person(currentUser)||{}, first=(me.name||'').split(' ')[0];
  const bar='<div class="mv-bar"><span class="mv-logo">N</span><b>Gestión Nuwek</b><small>'+mvEsc(first)+'</small></div>';
  const face='<span class="mv-face" style="background-image:url(\''+mvEsc(mvFace())+'\')"></span>';
  if(mv.screen==='home'){
    const n=mvPend().length+mvUnread();
    r.innerHTML=bar+'<div class="mv-body"><h2>Hola, '+mvEsc(first)+'</h2><p class="mv-mut">Elige un módulo</p><div class="mv-grid">'
      +'<button class="mv-tile" data-m="voice">'+face+'<b>Asistente Arya</b><span>Habla y anota</span></button>'
      +'<button class="mv-tile" data-m="go" data-v="list"><span class="mv-ic">💬'+(n?'<i>'+n+'</i>':'')+'</span><b>Mensajes</b><span>Arya, equipo y grupos</span></button>'
      +'<button class="mv-tile mv-soon" disabled><span class="mv-ic">☑</span><b>Minutas</b><span>Pronto</span></button>'
      +'<button class="mv-tile" data-m="jornada"><span class="mv-ic">🕘</span><b>Jornadas</b><span>Checa tu día</span></button>'
      +'<button class="mv-tile mv-ancho" data-m="lz" data-v="ir">'+mvLzTile()+'</button></div>'
      +'<button class="mv-full" data-m="leave">Ver el portal completo</button></div>';
  }else if(mv.screen==='list') r.innerHTML=mvListScreen(bar);
  else if(mv.screen==='people') r.innerHTML=mvPeopleScreen();
  else if(mv.screen==='lz') r.innerHTML=mvLzHtml();
  else if(mv.screen==='newgroup') r.innerHTML=mvGroupScreen();
  else if(mv.screen==='info') r.innerHTML=mvInfoScreen();
  else if(mv.screen==='conv'){ r.innerHTML=mvConvScreen(); mvConvLog(true); mvChips(); }
  else if(mv.screen==='voice'){ r.innerHTML='<div class="mv-wh"><button data-m="go" data-v="home" aria-label="Regresar">‹</button>'+face+'<span><b>Arya</b><small>habla y yo anoto</small></span></div><div class="mv-voice" id="mv-voice"></div>'; mvVoiceDraw(); }
  else if(mv.screen==='chat'){
    r.innerHTML='<div class="mv-wh"><button data-m="go" data-v="list" aria-label="Regresar">‹</button>'+face+'<span><b>Arya</b><small>solo tú ves esto</small></span></div><div class="mv-log" id="mv-log"></div><div id="mv-cmds"></div>'+(typeof chPlatBotones==='function'?'<div id="mv-modo">'+chPlatBotones()+'</div>':'')+'<div class="mv-comp"><span class="mv-x"><span id="mv-magic"></span><button class="mv-clip" data-m="att" aria-label="Adjuntar">📎</button></span><textarea id="mv-txt" rows="3" placeholder="Escribe a Arya o usa /">'+mvEsc(mv.draft)+'</textarea><button class="mv-send" data-m="send" aria-label="Enviar">➤</button></div><div id="mv-sheet"></div>';
    mvLog(true); mvCmds(); if(typeof chPlatCargar==='function') chPlatCargar();
  }
}
function mvLog(bottom){
  const L=document.getElementById('mv-log'); if(!L) return; const near=bottom||L.scrollHeight-L.scrollTop-L.clientHeight<80;
  let h=(chS.err?'<div class="mv-warn">'+mvEsc(chS.err)+'</div>':'')+(chS.loaded?'':'<div class="mv-mut" style="text-align:center">Cargando…</div>')+'<div class="mv-b">Hola, soy Arya. Escribe y yo lo anoto; después decidimos qué es.</div>';
  const ec=chEncCtx(), items=mvCaps().map(x=>({ts:x.ts,x})), reps=chS.replies.map(r=>({ts:r.ts,r})).concat(chDeArya(chS.msgs,currentUser).map(a=>({ts:a.ts,a})));
  items.concat(reps).sort((a,b)=>(Date.parse(a.ts)||0)-(Date.parse(b.ts)||0)).forEach(o=>{
    if(o.a){ h+='<div class="mv-b ch-arya">'+chLive(o.a.texto)+'<time>Arya · '+chHora(o.a.ts)+'</time></div>'; return; }
    if(o.r&&o.r.charla){ h+='<div class="mv-b me">'+mvEsc(o.r.cmd)+'<time>'+chHora(o.r.ts)+'</time></div><div class="mv-b">'+o.r.html+'</div>'; return; }
    if(o.r){ h+='<div class="mv-b me">'+mvEsc(o.r.cmd)+'<time>'+chHora(o.r.ts)+'</time></div><div class="mv-b" data-rid="'+o.r.id+'">'+mvClean(chReplyBody(o.r,o.r===chS.replies[chS.replies.length-1]))+'</div>'; return; }
    const x=o.x, cp=store.project(x.proyecto_id)||{}, cc=store.client(x.cliente_id)||{};
    const enc=chEncLabel(chEncargo(x,ec));
    const lab={nota:'📝 Nota',palomeo:'☐ Palomeo · '+mvEsc((cc.name||'')+' › '+(cp.name||'')),actividad:'📌 Actividad creada',mensaje:'💬 Enviado'}[x.tipo];
    h+='<div class="mv-b me">'+chLive(x.texto)+'<time>'+chHora(x.ts)+'</time>'+(x.tipo==='captura'?'<button class="mv-mg" data-m="clas" data-v="'+x.id+'">'+(chPorClasificar(x)?'✨ Clasificar':'✨')+'</button>':'<span class="mv-res">'+lab+'</span>'+(enc?'<span class="mv-res'+(enc[0]==='✅'?' ok':'')+'">'+enc+'</span>':'')+(x.tipo==='actividad'&&x.ref&&x.ref.tid?'<button class="mv-mg" data-m="task" data-v="'+x.ref.tid+'|'+(x.ref.sid||'')+'">🔗 Ver en la tarea</button>':''))+'</div>';
  });
  L.innerHTML=h; chApplyFold(L); if(near) L.scrollTop=L.scrollHeight;
  if(!document.hidden&&chUnreadOf('arya')) chMarkRead('arya');
  const m=document.getElementById('mv-magic'); if(m){ const n=mvPend().length; m.innerHTML=n?'<button class="mv-magic" data-m="magic" aria-label="Clasificar pendientes">✨<i>'+n+'</i></button>':''; }
}
/* Las respuestas de /pendientes traen botones de la versión de escritorio: aquí se quitan */
const mvClean=h=>h.replace(/<div class="ch-chips">.*?<\/div>/g,'').replace(/<button data-a="opensub" data-id="([^"]*)"[^>]*>/g,'<button class="mv-ln" data-m="task" data-v="$1" aria-label="Ver en la tarea">');
function mvCmds(){
  const o=document.getElementById('mv-cmds'); if(!o) return; const v=mv.draft.trim().toLowerCase();
  const list=[['/daily','Mi día de hoy'],['/bt','Antes de mañana: qué me falta'],['/now','¿Dónde voy en mi día?'],['/pendientes','Lo que tiene alguien'],['/encargos','Lo que encargué y en qué va']].filter(c=>v.startsWith('/')&&c[0].startsWith(v));
  o.innerHTML=list.length?'<div class="mv-cmds">'+list.map(c=>'<button data-m="cmd" data-v="'+c[0]+'"><b>'+c[0]+'</b><small>'+c[1]+'</small></button>').join('')+'</div>':'';
}
async function mvCapture(texto){
  const row={id:uidf('ci_'),user_id:currentUser,creado_por:currentUser,tipo:'captura',origen:'arya',texto,ts:new Date().toISOString(),hecho:false,editado:false};
  return chSaveItem(row);
}
function mvCommand(c){
  mv.draft=''; const t=document.getElementById('mv-txt'); if(t) t.value=''; mvCmds();
  if(c==='/pendientes'){ mv.w={pend:true,i:0,uid:'',mode:'',from:todayISO(),to:todayISO(),err:''}; return mvRender(); }
  chCommand(c); mvLog(true);
}
async function mvSend(){
  const t=document.getElementById('mv-txt'); const v=(t.value||'').trim(); if(!v||mv.sending) return;
  if(v.startsWith('/')){ if(v.toLowerCase()==='/pendientes') return mvCommand('/pendientes'); chCommand(v); mv.draft=''; t.value=''; mvCmds(); return mvLog(true); }
  if(chS.platicar&&typeof chPlaticar==='function'){ mv.draft=''; t.value=''; return chPlaticar(v); }
  mv.sending=true; const ok=await mvCapture(v); mv.sending=false;
  if(ok){ mv.draft=''; const t2=document.getElementById('mv-txt'); if(t2) t2.value=''; mvLog(true); }
}
/* Varios archivos: de uno en uno, en el orden elegido */
async function mvAttachAll(files){
  const conv=mv.screen==='conv', id=mv.cur; mv.up=(mv.up||0)+1;
  try{ for(const f of files){ if(conv) await mvMsgFile(f,id); else await mvAttach(f); } }
  finally{ mv.up--; }
}
async function mvAttach(file){
  const s=document.getElementById('mv-sheet'); if(s) s.innerHTML=''; if(!file) return;
  if(file.size>8*1024*1024){ shareToast('El archivo pesa más de 8 MB.'); return; }
  shareToast('Subiendo archivo…');
  try{ const ext=(file.name.split('.').pop()||'bin').toLowerCase().slice(0,8); const u=await dbUploadFile(file,'chat',ext,file.type); if(await mvCapture('📎 '+file.name+'\n'+u)) mvLog(true); }
  catch(e){ shareToast('No se pudo subir el archivo.'); }
}

/* ---------------- Voz ----------------
   Se usa el micrófono del teclado del teléfono: el dictado desde la página no es estable en iPhone. */
function mvVoiceDraw(){
  const V=document.getElementById('mv-voice'); if(!V) return; const n=mvNotes();
  if(mv.resume) V.innerHTML='<div class="mv-paras">'+n.map(x=>'<p><span>'+mvEsc(x)+'</span></p>').join('')+'</div><div class="mv-ask"><b>Tienes '+(n.length===1?'una nota':n.length+' notas')+' sin enviar</b><div><button data-m="more">Continuar</button><button class="g" data-m="fresh">Empezar de cero</button></div></div>';
  else if(mv.ask) V.innerHTML='<div class="mv-paras">'+n.map((x,i)=>'<p><span>'+mvEsc(x)+'</span><button data-m="delnote" data-v="'+i+'" aria-label="Quitar esta nota">✕</button></p>').join('')+'</div><div class="mv-ask"><b>'+(n.length===1?'¿Confirmo el envío de esta nota?':'¿Confirmo el envío de estas '+n.length+' notas?')+'</b><div><button data-m="yes">Sí, enviar</button><button class="g" data-m="more">No, sigo dictando</button></div></div>';
  else if(mv.sent) V.innerHTML='<div class="mv-paras"></div><div class="mv-ask"><b>✓ Enviado a tu chat con Arya</b><div><button data-m="go" data-v="chat">Ver en Mensajes</button><button class="g" data-m="more">Seguir dictando</button></div></div>';
  else V.innerHTML='<p class="mv-mut">Toca el <b>🎤 del teclado</b> y habla. Para separar notas toca «Otra nota».</p><textarea id="mv-dict" placeholder="Aquí aparece lo que dictas…">'+mvEsc(mv.text)+'</textarea><div class="mv-ctl"><button class="mv-other" data-m="other">＋ Otra nota</button><button class="mv-fin" data-m="fin"'+(n.length?'':' disabled')+'>Terminé</button></div><button class="mv-wipe" data-m="wipe">'+(mv.wipe?'¿Borrar todo? Toca otra vez':'🗑 Borrar y empezar de cero')+'</button>';
}
/* Borrar lo dictado: desde la pregunta es directo; mientras se dicta pide un segundo toque */
function mvFresh(){ mv.text=''; mv.wipe=false; mvSaveText(); mvDictate(); }
function mvWipe(){
  const b=document.querySelector('#mv [data-m="wipe"]');
  if(!mv.text.trim()||mv.wipe) return mvFresh();
  mv.wipe=true; if(b) b.textContent='¿Borrar todo? Toca otra vez';
}
function mvDictate(){
  mv.ask=false; mv.sent=false; mv.resume=false; mv.wipe=false; mvVoiceDraw();
  const t=document.getElementById('mv-dict'); if(t){ t.focus(); t.setSelectionRange(t.value.length,t.value.length); }
}
function mvFinish(){
  const t=document.getElementById('mv-dict'); if(t){ mv.text=t.value; t.blur(); mvSaveText(); }
  mv.ask=mvNotes().length>0; mvVoiceDraw();
}
function mvOther(){
  const t=document.getElementById('mv-dict'); if(!t) return; t.blur();   // corta el dictado en curso antes de bajar de renglón
  mv.text=t.value.trim()?t.value.replace(/\s+$/,'')+'\n':''; t.value=mv.text; mvSaveText(); t.focus(); t.setSelectionRange(t.value.length,t.value.length); t.scrollTop=t.scrollHeight;
}
async function mvSendNotes(){
  if(mv.sending) return; mv.sending=true; const left=mvNotes();
  try{ while(left.length){ if(!await mvCapture(left[0])) break; left.shift(); mv.text=left.join('\n'); mvSaveText(); } }
  catch(e){ shareToast('No se pudo enviar. Tus notas se conservan.'); }
  finally{ mv.sending=false; } mv.ask=false; mv.sent=!left.length; mvVoiceDraw();
}
/* El teclado del iPhone tapa la parte de abajo: la app se ajusta a lo que queda visible */
function mvFit(){
  const r=document.getElementById('mv'), v=window.visualViewport; if(!r||!v) return;
  r.style.height=v.height+'px'; r.style.top=v.offsetTop+'px'; r.style.bottom='auto';
}
if(window.visualViewport){ window.visualViewport.addEventListener('resize',mvFit); window.visualViewport.addEventListener('scroll',mvFit); }

/* ---------------- Paso a paso ---------------- */
function mvClassify(id){
  const x=chS.items.find(i=>i.id===id); if(!x) return;
  const d=chDraft(chAuto(x.texto,{item:x})); mv.w={d,k:'',i:0}; mvRender();
}
function mvDots(now,total){
  const left=total-now;
  return '<div class="mv-steps"><div class="mv-dots">'+Array.from({length:total},(z,i)=>'<i class="'+(i+1<now?'ok':i+1===now?'now':'')+'">'+(i+1<now?'✓':i+1)+'</i>').join('')+'</div><b>Paso '+now+' de '+total+'</b> · '+(left===0?'es el último':left===1?'falta 1':'faltan '+left)+'</div>';
}
const mvOp=(label,v,on,m,cls)=>'<button class="mv-op'+(on?' on':'')+(cls?' '+cls:'')+'" data-m="'+(m||'pick')+'" data-v="'+mvEsc(v)+'">'+mvEsc(label)+'</button>';
function mvShell(title,steps,quote,q,body,foot){
  return '<div class="mv-wh"><button data-m="wback" aria-label="Regresar">‹</button><span><b>'+title+'</b></span><button class="mv-x2" data-m="wclose" aria-label="Cancelar">✕</button></div>'+steps+'<div class="mv-wb">'+(quote?'<div class="mv-q">'+mvEsc(quote)+'</div>':'')+'<h3>'+q+'</h3>'+body+'</div>'+(foot?'<div class="mv-wf">'+foot+'</div>':'');
}
function mvWizard(){
  const w=mv.w; if(w.pend) return mvPendWizard();
  const d=w.d;
  if(!w.k) return mvShell('✨ Clasificar','<div class="mv-steps"><div class="mv-dots"><i class="now">1</i><i></i><i></i></div><b>Paso 1</b> · al elegir verás cuántos faltan</div>',d.t,'¿Qué es esto?',Object.entries(chKinds).filter(([k])=>k!=='msg'||!d.msg).map(([k,v])=>'<button class="mv-op" data-m="kind" data-v="'+k+'">'+v+'</button>').join('')+(chLibreOk(d)?'<button class="mv-op" data-m="libre">💭 Sin clasificar<small> · se queda como mensaje</small></button>':''));
  const steps=chSteps(w.k,d.a==='__newt'), step=steps[w.i]; let q='', h='', foot='';
  const err=d.err?'<div class="mv-warn">'+mvEsc(d.err)+'</div>':'';
  const next=(ok,l)=>'<button data-m="next"'+(ok?'':' disabled')+'>'+(l||'Siguiente')+'</button>';
  if(step==='c'){ q='¿De qué cliente?'; h=store.d.clients.slice().sort((a,b)=>(a.id===d.c?-1:b.id===d.c?1:a.name.localeCompare(b.name))).map(c=>mvOp(c.name,c.id,c.id===d.c)).join(''); }
  if(step==='p'){ q='¿Qué proyecto?'; h=store.d.projects.filter(p=>p.clientId===d.c).map(p=>mvOp(p.name,p.id,p.id===d.p)).join('')||'<p class="mv-mut">Este cliente no tiene proyectos.</p>'; }
  if(step==='a'){ q='¿En qué tarea?'; h=store.d.tasks.filter(t=>t.projectId===d.p).map(t=>mvOp(t.name,t.id,t.id===d.a)).join('')+mvOp('＋ Nueva tarea','__newt',false,'pick','new'); }
  if(step==='s'){ q='¿Dentro de una subtarea?'; const tk=store.task(d.a); h=mvOp('No, directo en la tarea','',!d.s)+(tk?(tk.subtasks||[]).filter(x=>!x.parentId):[]).map(s=>mvOp(s.name,s.id,s.id===d.s)).join(''); }
  if(step==='nt'){ q='Nueva tarea'; h='<input data-w="tn" placeholder="Nombre de la tarea" value="'+mvEsc(d.tn||'')+'"><label class="mv-lab">Frente</label>'+store.frentesOf(d.p).map(f=>mvOp(f.name,f.id,f.id===d.fr,'fr')).join('')+'<label class="mv-lab">Etapa</label>'+store.etapasOf(d.p).map(e=>mvOp(e.name,e.id,e.id===d.et,'et')).join('')+err; foot=next(true); }
  if(step==='r'){ q='¿Quién es responsable?'; h=(w.k==='palo'&&d.msg&&chIsGroup(d.msg.para)?mvOp('👥 Todo el grupo','__all',d.r==='__all'):'')+store.activeStaff().map(u=>mvOp(u.id===currentUser?'Yo':u.name,u.id,u.id===d.r)).join(''); }
  if(step==='d'){ q='¿Para cuándo?'; const td=todayISO(), fri=addDaysISO(mondayOf(td),4); h='<label class="mv-lab">Hora (opcional): ponla antes de elegir el día</label><input type="time" data-w="hr" value="'+mvEsc(d.hr||'')+'">'+mvOp('Hoy',td,d.d===td)+mvOp('Mañana',addDaysISO(td,1),false)+(fri>addDaysISO(td,1)?mvOp('Este viernes',fri,d.d===fri):'')+'<label class="mv-lab">Otra fecha</label><input type="date" data-w="d" value="'+mvEsc(d.d||'')+'">'; foot=next(!!d.d); }
  if(step==='to'){ q='¿A quién se lo mandas?'; const ppl=chPeople(), sel=chRecipients(d); h=mvOp('Todos','__all',ppl.every(u=>sel.includes(u.id)),'to')+ppl.map(u=>mvOp(u.name,u.id,sel.includes(u.id),'to')).join(''); foot=next(sel.length); }
  if(step==='ok'){
    const name=(l,id)=>(l.find(x=>x.id===id)||{}).name||'';
    const rows=w.k==='msg'?[['Para',chRecipients(d).map(chNom).join(', ')]]:w.k==='nota'?[]:[['Cliente',(store.client(d.c)||{}).name],['Proyecto',(store.project(d.p)||{}).name]].concat(w.k==='act'?[['Tarea',d.a==='__newt'?(d.tn||'')+' (nueva)':(store.task(d.a)||{}).name],['Subtarea',d.s?name((store.task(d.a)||{}).subtasks||[],d.s):'Directo en la tarea']]:[]).concat([['Responsable',d.r==='__all'?'Todo el grupo':chNom(d.r||currentUser)]]).concat(w.k==='act'?[['Fecha',dLabel(d.d)+(d.hr?' · '+d.hr:'')]]:[]);
    q={msg:'Revisa tu mensaje',nota:'Revisa tu nota',palo:'¿Está bien así?',act:'¿Está bien así?'}[w.k];
    h='<textarea data-w="t" rows="4">'+mvEsc(d.t)+'</textarea>'+rows.map(r=>'<div class="mv-q"><b>'+r[0]+':</b> '+mvEsc(r[1]||'')+'</div>').join('')+err;
    foot='<button data-m="done"'+(mv.sending?' disabled':'')+'>'+{msg:'Enviar',nota:'Guardar nota',palo:'Crear palomeo',act:'Crear actividad'}[w.k]+'</button>';
  }
  return mvShell(chKinds[w.k],mvDots(w.i+2,steps.length+1),step==='ok'?'':d.t,q,h,foot);
}
function mvPendWizard(){
  const w=mv.w;
  if(w.i===0) return mvShell('☐ Pendientes',mvDots(1,2),'','¿De quién?',store.activeStaff().map(u=>mvOp(u.id===currentUser?'Míos':u.name,u.id,false,'quien')).join(''));
  if(w.mode==='fechas') return mvShell('☐ Pendientes',mvDots(2,2),'','¿De qué día a qué día?','<label class="mv-lab">Desde</label><input type="date" data-p="from" value="'+w.from+'"><label class="mv-lab">Hasta</label><input type="date" data-p="to" value="'+w.to+'">'+(w.err?'<div class="mv-warn">'+mvEsc(w.err)+'</div>':''),'<button data-m="ver">Ver</button>');
  return mvShell('☐ Pendientes',mvDots(2,2),'','¿De cuándo?',Object.entries(chRangos).map(([k,v])=>mvOp(v,k,false,'cuando')).join(''));
}
function mvPendShow(){
  const w=mv.w; chS.replies.push({id:'r'+Date.now(),ts:new Date().toISOString(),cmd:'/pendientes '+chNom(w.uid)+' · '+chRangos[w.mode],html:chPendRes(w.uid,w.mode,w.from,w.to)});
  mv.w=null; mvRender();
}
async function mvDone(){
  const w=mv.w, d=w.d; if(mv.sending) return; mv.sending=true; d.err=''; mvRender();
  chS.draft=d; d.k=w.k;
  try{ await chApprove(); } catch(e){ d.err='No se pudo guardar. Intenta de nuevo.'; }
  mv.sending=false;
  if(chS.draft===d){ chS.draft=null; if(!d.err) d.err='No se pudo guardar. Intenta de nuevo.'; return mvRender(); }
  mv.w=null; mvRender();
}

/* ---------------- Toques ---------------- */
document.addEventListener('click',e=>{
  const b=e.target.closest&&e.target.closest('#mv [data-m]'); if(!b||b.disabled) return; const a=b.dataset.m, v=b.dataset.v, w=mv.w;
  if(a==='jornada'){ mvJornada(true); return; }
  if(a==='go'){ mv.screen=v; mv.ask=false; mv.sent=false; mvRender(); }
  else if(a==='voice'){ mv.screen='voice'; mv.ask=false; mv.sent=false; mv.wipe=false; mv.resume=!!mvNotes().length; mvRender(); if(!mv.resume) mvDictate(); }
  else if(a==='fresh') mvFresh();
  else if(a==='wipe') mvWipe();
  else if(a==='leave') mvLeave();
  else if(a==='more') mvDictate();
  else if(a==='other') mvOther();
  else if(a==='fin') mvFinish();
  else if(a==='yes') mvSendNotes();
  else if(a==='delnote'){ const n=mvNotes(); n.splice(+v,1); mv.text=n.join('\n'); mvSaveText(); if(!n.length) mv.ask=false; mvVoiceDraw(); }
  else if(mvChatTap(a,v)) return;
  else if(a==='send') mvSend();
  else if(a==='cmd') mvCommand(v);
  else if(a==='lz'){ if(v==='ir'){ mv.screen='lz'; mvLzAct('abrir'); } else mvLzAct(v); }
  else if(a==='lzcat'){ lzCat=v; b.parentNode.querySelectorAll('button').forEach(x=>x.classList.toggle('on',x===b)); }
  else if(a==='att'){ document.getElementById('mv-sheet').innerHTML='<div class="mv-shade" data-m="attno"><div class="mv-sheet"><label>📷 Tomar foto<input type="file" accept="image/*" capture="environment"></label><label>🖼 Fotos de la galería<input type="file" accept="image/*" multiple></label><label>📄 Documentos o PDF<input type="file" multiple></label><button data-m="attno">Cancelar</button></div></div>'; }
  else if(a==='attno'){ if(e.target.closest('label')) return; document.getElementById('mv-sheet').innerHTML=''; }
  else if(a==='clas') mvClassify(v);
  else if(a==='magic'){ const x=mvPend()[0]; if(x) mvClassify(x.id); }
  else if(a==='task'){ const [tid,sid]=v.split('|'); mvLeave(); if(sid&&typeof openTaskHi==='function') openTaskHi(tid,[sid]); else openTask(tid); }
  else if(!w) return;
  else if(a==='wclose'){ mv.w=null; mvRender(); }
  else if(a==='wback'){ if(w.pend){ if(w.i===0) mv.w=null; else if(w.mode==='fechas') w.mode=''; else w.i=0; } else if(!w.k) mv.w=null; else if(w.i===0) w.k=''; else w.i--; if(mv.w&&w.d) w.d.err=''; mvRender(); }
  else if(a==='quien'){ w.uid=v; w.i=1; mvRender(); }
  else if(a==='cuando'){ w.mode=v; if(v==='fechas') mvRender(); else mvPendShow(); }
  else if(a==='ver'){ if(!w.from||!w.to||w.from>w.to){ w.err='Pon las dos fechas, la primera antes que la segunda.'; mvRender(); } else mvPendShow(); }
  else if(a==='kind'){ w.k=v; w.d.k=v; w.i=0; if(!w.d.r) w.d.r=currentUser; mvRender(); }
  else if(a==='libre'){ chLibre(w.d).then(ok=>{ if(ok){ mv.w=null; mvRender(); } }); }
  else if(a==='done') mvDone();
  else if(a==='next'){ const d=w.d, step=chSteps(w.k,d.a==='__newt')[w.i];
    if(step==='nt'&&(!(d.tn||'').trim()||!d.fr||!d.et)){ d.err='Pon el nombre, el frente y la etapa.'; return mvRender(); }
    d.err=''; w.i++; mvRender(); }
  else if(a==='to'){ const d=w.d, ppl=chPeople().map(u=>u.id), l=new Set(chRecipients(d)); if(v==='__all') d.tos=ppl.every(x=>l.has(x))?[]:ppl; else { l.has(v)?l.delete(v):l.add(v); d.tos=[...l]; } mvRender(); }
  else if(a==='fr'||a==='et'){ w.d[a]=v; w.d.err=''; mvRender(); }
  else if(a==='pick'){ const d=w.d, step=chSteps(w.k,d.a==='__newt')[w.i];
    if(step==='c'&&d.c!==v){ d.p=''; d.a=''; d.s=''; } if(step==='p'&&d.p!==v){ d.a=''; d.s=''; } if(step==='a'&&d.a!==v) d.s='';
    d[step]=v; d.err=''; w.i++; mvRender(); }
});
document.addEventListener('input',e=>{
  const t=e.target; if(!t.closest||!t.closest('#mv')) return;
  if(t.id==='mv-txt'){ mv.draft=t.value; mvCmds(); }
  else if(t.id==='mv-msg') mv.drafts[mv.cur]=t.value;
  else if(t.id==='mv-gname'&&chS.gf) chS.gf.nombre=t.value;
  else if(t.id==='mv-dict'){ if(mv.wipe){ mv.wipe=false; const w=document.querySelector('#mv [data-m="wipe"]'); if(w) w.textContent='🗑 Borrar y empezar de cero'; } const r=chVoiceEnd(t.value); mv.text=r.text; mvSaveText();
    if(r.end){ t.value=r.text; mvFinish(); } else { const f=document.querySelector('#mv [data-m="fin"]'); if(f) f.disabled=!mvNotes().length; } }
  else if(t.dataset.w&&mv.w&&mv.w.d){ mv.w.d[t.dataset.w]=t.value; if(t.dataset.w==='d'){ const n=document.querySelector('#mv [data-m="next"]'); if(n) n.disabled=!t.value; } }
  else if(t.dataset.p&&mv.w){ mv.w[t.dataset.p]=t.value; mv.w.err=''; }
});
document.addEventListener('change',e=>{ const t=e.target; if(t.type!=='file'||!t.closest||!t.closest('#mv')) return; const fs=Array.from(t.files||[]); t.value=''; if(t.dataset.g) mvGroupPhoto(fs[0]); else mvAttachAll(fs); });
/* Que tocar los botones no esconda el teclado antes de que el toque cuente */
document.addEventListener('mousedown',e=>{ if(e.target.closest&&e.target.closest('#mv [data-m="fin"],#mv [data-m="send"],#mv [data-m="msend"],#mv [data-m="cmd"],#mv [data-m="wipe"],#mv [data-m="other"]')) e.preventDefault(); });
const mvTick=()=>{ try{ mvCheck(); }catch(e){ console.error('móvil',e); } };
mvTick(); setInterval(mvTick,700);   // la primera vez de inmediato, para que el portal no alcance a verse
