// ============================================================
//  Celular: mensajes con personas y grupos.
//  Pantallas 'list', 'people', 'newgroup', 'conv' e 'info'. Los datos y envíos son los de chat.js.
// ============================================================
const mvAv=id=>{ const f=chFoto(id), col=chIsGroup(id)?'':(store.person(id)||{}).color; return '<span class="mv-av" style="'+(col?'background-color:'+mvEsc(col)+';':'')+(f?'background-image:url(\''+mvEsc(f)+'\')':'')+'">'+(f?'':chIsGroup(id)?'👥':mvEsc(chIni(id)))+'</span>'; };
const mvHead=(to,inner)=>'<div class="mv-wh"><button data-m="go" data-v="'+to+'" aria-label="Regresar">‹</button>'+inner+'</div>';
const mvConvMsgs=id=>{ const me=currentUser; return chS.msgs.filter(m=>chIsGroup(id)?m.para===id:((m.de===me&&m.para===id)||(m.de===id&&m.para===me))).sort((a,b)=>String(a.ts).localeCompare(String(b.ts))); };
const mvUnread=()=>chUnread(chS.msgs,currentUser);
const mvListSig=()=>'l'+mvPend().length+'|'+chS.msgs.length+'|'+mvUnread()+'|'+chS.groups.length+'|'+chS.msgs.slice(-5).map(m=>m.texto).join()+chS.loaded;
const mvConvSig=()=>mvConvMsgs(mv.cur).map(m=>m.id+(m.leido_ts?1:0)+Object.keys(m.leidos||{}).length+(m.eliminado?1:0)+(m.editado?1:0)).join()+'|'+chS.items.length+chS.err;

function mvPreview(c){
  const m=c.m; if(!m) return chIsGroup(c.id)?'Grupo nuevo':'';
  const t=m.eliminado?'🚫 Mensaje eliminado':(m.texto||((m.adjuntos||[])[0]?'📎 '+(m.adjuntos[0].n||'archivo'):''));
  const who=m.de===currentUser?'Tú: ':chIsGroup(c.id)?chNom(m.de)+': ':'';
  return who+t.slice(0,50);
}
function mvListScreen(bar){
  const n=mvPend().length+chUnreadOf('arya'), last=mvCaps().concat(chDeArya(chS.msgs,currentUser)).sort((a,b)=>String(a.ts).localeCompare(String(b.ts))).slice(-1)[0];
  const row=(id,av,name,sub,badge)=>'<button class="mv-row" data-m="open" data-v="'+id+'">'+av+'<span><b>'+mvEsc(name)+'</b><small>'+mvEsc(sub)+'</small></span>'+(badge?'<i>'+badge+'</i>':'')+'</button>';
  const rows=chInbox(chS.msgs,chS.groups,currentUser,store.activeStaff().map(u=>u.id)).map(c=>row(c.id,mvAv(c.id),chNom(c.id),mvPreview(c),chUnreadOf(c.id))).join('');
  return bar+'<div class="mv-body"><button class="mv-back" data-m="go" data-v="home">‹ Módulos</button><div class="mv-title"><h2>Mensajes</h2><button class="mv-plus" data-m="plus" aria-label="Nueva conversación o grupo">＋</button></div>'
    +'<button class="mv-row" data-m="go" data-v="chat"><span class="mv-face" style="background-image:url(\''+mvEsc(mvFace())+'\')"></span><span><b>Arya</b><small>'+mvEsc(last?last.texto.slice(0,40):'Tu asistente')+'</small></span>'+(n?'<i>'+n+'</i>':'')+'</button>'
    +rows+(chS.err?'<div class="mv-warn">'+mvEsc(chS.err)+'</div>':'')+(chS.loaded?'':'<p class="mv-mut">Cargando…</p>')+'</div><div id="mv-sheet"></div>';
}
function mvPeopleScreen(){
  return mvHead('list','<span><b>Hablar con alguien</b></span>')+'<div class="mv-wb">'+chPeople().map(u=>'<button class="mv-row" data-m="open" data-v="'+u.id+'">'+mvAv(u.id)+'<span><b>'+mvEsc(u.name)+'</b></span></button>').join('')+'</div>';
}
function mvGroupScreen(){
  const f=chS.gf; if(!f){ mv.screen='list'; return mvListScreen(''); }
  const all=chPeople().every(u=>f.sel.includes(u.id));
  return mvHead('list','<span><b>Nuevo grupo</b></span>')+'<div class="mv-wb"><input id="mv-gname" placeholder="Nombre del grupo" maxlength="40" value="'+mvEsc(f.nombre)+'">'
    +'<label class="mv-op new">'+(f.foto?'✓ Foto lista (toca para cambiarla)':'📷 Foto del grupo (opcional)')+'<input type="file" accept="image/*" data-g="foto" hidden></label>'
    +'<label class="mv-lab">¿Quiénes entran? Tú entras automático.</label>'+mvOp('Todos','__all',all,'gsel')+chPeople().map(u=>mvOp(u.name,u.id,f.sel.includes(u.id),'gsel')).join('')+'</div>'
    +'<div class="mv-wf">'+(f.err?'<div class="mv-warn">'+mvEsc(f.err)+'</div>':'')+'<button data-m="gmake"'+(mv.sending?' disabled':'')+'>Crear grupo'+(f.sel.length?' ('+(f.sel.length+1)+' miembros)':'')+'</button></div>';
}
function mvInfoScreen(){
  const g=chGrp(mv.cur); if(!g){ mv.screen='list'; return mvListScreen(''); }
  return mvHead('conv','<span><b>'+mvEsc(g.nombre)+'</b><small>'+g.miembros.length+' miembros</small></span>')+'<div class="mv-wb">'+g.miembros.map(id=>'<div class="mv-row">'+mvAv(id)+'<span><b>'+mvEsc(id===currentUser?'Tú':chNom(id))+'</b><small>'+(chAdmins(g).includes(id)?'administra el grupo':'')+'</small></span></div>').join('')+'<p class="mv-mut">Para agregar personas, respaldar o cerrar el grupo usa «Ver el portal completo».</p></div>';
}
function mvConvScreen(){
  const id=mv.cur, gr=chIsGroup(id), g=gr?chGrp(id):null;
  if(gr&&!g){ mv.screen='list'; return mvListScreen(''); }
  const title='<span><b>'+mvEsc(chNom(id))+'</b><small>'+(gr?g.miembros.length+' miembros · toca para verlos':'solo ustedes dos')+'</small></span>';
  return mvHead('list',mvAv(id)+(gr?'<span class="mv-tap" data-m="go" data-v="info">'+title+'</span>':title))
    +'<div class="mv-log" id="mv-log"></div><div class="mv-chips" id="mv-att"></div><div class="mv-comp"><button class="mv-clip" data-m="att" aria-label="Adjuntar">📎</button><textarea id="mv-msg" rows="2" placeholder="Escribe un mensaje">'+mvEsc(mv.drafts[id]||'')+'</textarea><button class="mv-send" data-m="msend" aria-label="Enviar">➤</button></div><div id="mv-sheet"></div>';
}
function mvConvLog(bottom){
  const L=document.getElementById('mv-log'); if(!L) return; const near=bottom||L.scrollHeight-L.scrollTop-L.clientHeight<80;
  const id=mv.cur, gr=chIsGroup(id), list=mvConvMsgs(id), cg=gr?chCierra(chGrp(id)):null;
  let h=(chS.err?'<div class="mv-warn">'+mvEsc(chS.err)+'</div>':'')+(cg?'<div class="mv-warn">⏳ Este grupo se cierra el '+mvEsc(chFechaHora(cg))+'.</div>':'')+(list.length?'':'<div class="mv-mut" style="text-align:center">Aún no hay mensajes. Escribe el primero.</div>');
  list.forEach(m=>{
    const mine=m.de===currentUser;
    if(m.eliminado){ h+='<div class="mv-b'+(mine?' me':'')+'">🚫 Mensaje eliminado</div>'; return; }
    const it=chS.items.find(x=>x.mensaje_id===m.id&&x.origen==='mensaje');
    const state=mine?(gr?chGroupStatus(m,chMembers(id)):chStatus(m)):'';
    h+='<div class="mv-b'+(mine?' me':'')+'">'+(gr&&!mine?'<strong>'+mvEsc(chNom(m.de))+'</strong>':'')+chLive(m.texto)+chAdj(m)+'<time>'+chHora(m.ts)+(state?' · '+mvEsc(state):'')+(m.editado?' · editado':'')+'</time>'
      +(mine?'':it?'<span class="mv-res">'+({nota:'📝 Nota',palomeo:'☐ Palomeo',actividad:'📌 Actividad creada'}[it.tipo]||'')+'</span>':'<button class="mv-mg" data-m="conv" data-v="'+m.id+'">✨ Clasificar</button>')+'</div>';
  });
  L.innerHTML=h; if(near) L.scrollTop=L.scrollHeight;
}
function mvChips(){
  const o=document.getElementById('mv-att'); if(!o) return;
  o.innerHTML=(mv.files[mv.cur]||[]).map((a,i)=>'<span>📎 '+mvEsc(a.n)+' <button data-m="rmfile" data-v="'+i+'" aria-label="Quitar">✕</button></span>').join('');
}
function mvOpen(id){ mv.cur=id; mv.screen='conv'; mv.sig=''; mvRender(); mvRead(); }
async function mvRead(){
  if(mv.reading||mv.out||mv.screen!=='conv'||mv.w||document.hidden||!chUnreadOf(mv.cur)) return;
  mv.reading=true; try{ await chMarkRead(mv.cur); } finally{ mv.reading=false; }
}
async function mvMsgSend(){
  const id=mv.cur, t=document.getElementById('mv-msg'), txt=(t.value||'').trim(), files=(mv.files[id]||[]).slice();
  if((!txt&&!files.length)||mv.sending) return;
  if(mv.up){ shareToast('Espera un momento, todavía se están subiendo los archivos.'); return; }
  mv.sending=true;
  let m=null; try{ m=await chSendMsg(id,txt,files,null); } finally{ mv.sending=false; }
  if(!m) return;
  mv.drafts[id]=''; mv.files[id]=[]; if(mv.cur===id){ const t2=document.getElementById('mv-msg'); if(t2) t2.value=''; mvChips(); mvConvLog(true); }
}
async function mvMsgFile(file,id){
  const s=document.getElementById('mv-sheet'); if(s) s.innerHTML=''; if(!file) return;
  if(file.size>8*1024*1024){ shareToast('El archivo pesa más de 8 MB.'); return; }
  shareToast('Subiendo archivo…');
  try{ const ext=(file.name.split('.').pop()||'bin').toLowerCase().slice(0,8); const u=await dbUploadFile(file,'chat',ext,file.type); (mv.files[id]=mv.files[id]||[]).push({n:file.name,u}); if(mv.cur===id) mvChips(); }
  catch(e){ shareToast('No se pudo subir el archivo.'); }
}
async function mvGroupPhoto(file){
  const f=chS.gf; if(!file||!f) return; shareToast('Subiendo foto…');
  try{ const ext=(file.name.split('.').pop()||'jpg').toLowerCase().slice(0,5); f.foto=await dbUploadFile(file,'chat-grupos',ext,file.type); }
  catch(e){ shareToast('No se pudo subir la foto.'); }
  if(mv.screen==='newgroup') mvRender();
}
async function mvGroupMake(){
  const f=chS.gf; if(!f||mv.sending) return; mv.sending=true; f.err=''; mvRender();
  try{ await chCreateGroup(); } catch(e){ f.err='No se pudo crear el grupo.'; }
  mv.sending=false;
  if(chS.gf===f) return mvRender();   // se quedó con aviso de lo que falta
  mvOpen(chS.cur);
}
/* Toques propios de mensajes; devuelve true si el toque era de aquí */
function mvChatTap(a,v){
  const sheet=h=>{ document.getElementById('mv-sheet').innerHTML='<div class="mv-shade" data-m="attno"><div class="mv-sheet">'+h+'<button data-m="attno">Cancelar</button></div></div>'; };
  if(a==='open') mvOpen(v);
  else if(a==='plus'){ if(!chCanGroup()){ mv.screen='people'; mvRender(); } else sheet('<div class="mv-pick" data-m="go" data-v="people">💬 Hablar con alguien</div><div class="mv-pick" data-m="gnew">👥 Crear grupo</div>'); }
  else if(a==='gnew'){ chS.gf={mode:'new',nombre:'',foto:'',sel:[],err:''}; mv.screen='newgroup'; mvRender(); }
  else if(a==='gsel'){ const f=chS.gf, ppl=chPeople().map(u=>u.id), l=new Set(f.sel); if(v==='__all') f.sel=ppl.every(x=>l.has(x))?[]:ppl; else { l.has(v)?l.delete(v):l.add(v); f.sel=[...l]; } f.err=''; mvRender(); }
  else if(a==='gmake') mvGroupMake();
  else if(a==='msend') mvMsgSend();
  else if(a==='rmfile'){ (mv.files[mv.cur]||[]).splice(+v,1); mvChips(); }
  else if(a==='conv'){ const m=chS.msgs.find(x=>x.id===v); if(m){ mv.w={d:chDraft(chAuto(m.texto,{msg:m},true)),k:'',i:0}; mvRender(); } }
  else return false;
  return true;
}
