// ============================================================
//  Chat interno con Arya (F7) — datos y pantalla.
//  Lógica pura en chat-core.js. Tablas en supabase/chat.sql.
//  - Arya: tu asistente privado; anotas y luego clasificas (nota, mensaje, palomeo, actividad).
//  - Conversaciones uno a uno, con «leído» y hora, corregir y eliminar.
//  - Minuta general: notas y palomeos por cliente / proyecto.
// ============================================================
const chS={open:false,cur:'arya',view:'chat',msgs:[],items:[],draft:null,err:'',timer:null,started:false,busy:false,sure:false,sig:'',att:[],loaded:false,groups:[],gf:null,replies:[],follow:[]};
const chMe=()=>currentUser;
const chGrp=id=>chS.groups.find(g=>g.id===id);
const chNom=id=>id==='arya'?'Arya':chIsGroup(id)?((chGrp(id)||{}).nombre||'Grupo'):(((store.person(id)||{}).name)||'—').split(' ')[0];
const chFoto=id=>chIsGroup(id)?((chGrp(id)||{}).foto||''):((store.person(id)||{}).photo)||'';
const chMembers=id=>((chGrp(id)||{}).miembros)||[];
const chDirIds=()=>store.activeStaff().filter(u=>u.perm==='gerencia').map(u=>u.id);
/* Administrador del grupo: el asignado (o quien lo creó). Si ya no está activo, pasa a Dirección. */
const chAdmins=g=>{ const a=g.admin_id||g.creado_por; return store.activeStaff().some(u=>u.id===a)?[a]:chDirIds(); };
const chIsAdmin=g=>!!g&&chAdmins(g).includes(chMe());
const chUnreadOf=id=>chUnread(chS.msgs.filter(m=>chIsGroup(id)?m.para===id:(m.de===id&&m.para===chMe())),chMe());
const chMids=x=>(x.ref&&x.ref.mids)||(x.mensaje_id?[x.mensaje_id]:[]);
const chHKey=()=>'nuwekChatHide_'+chMe();
const chHidden=()=>{ try{ return JSON.parse(localStorage.getItem(chHKey())||'{}'); }catch(e){ return {}; } };
const chSetHidden=h=>{ try{ localStorage.setItem(chHKey(),JSON.stringify(h)); }catch(e){} };
const chIni=id=>id==='arya'?'A':chNom(id).slice(0,2).toUpperCase();
const chCanGroup=()=>chCanAssign();
const chKinds={msg:'💬 Mensaje',nota:'📝 Nota',palo:'☐ Palomeo',act:'📌 Actividad'};
const chCanAssign=()=>isDireccion()||['pm','gerente','gerencia'].includes(role);
const chById=id=>document.getElementById(id);
const chPeople=()=>store.activeStaff().filter(u=>u.id!==chMe());

/* ---------------- Datos ---------------- */
async function chLoad(){
  const me=chMe();
  try{
    let grp=[]; const g=await sb.from('chat_grupos').select('*').contains('miembros',JSON.stringify([me]));
    if(!g.error) grp=(g.data||[]).filter(x=>!x.cierra_ts||new Date(x.cierra_ts).getTime()>Date.now());
    const gids=grp.map(x=>x.id);
    const [m,i]=await Promise.all([
      sb.from('chat_mensajes').select('*').or('de.eq.'+me+',para.eq.'+me+(gids.length?',para.in.('+gids.join(',')+')':'')).order('ts',{ascending:false}).limit(600),
      sb.from('chat_items').select('*').or('user_id.eq.'+me+',responsable.eq.'+me).order('ts',{ascending:false}).limit(600)]);
    if(m.error||i.error) throw (m.error||i.error);
    if(me!==chMe()) return;
    let fol=[]; const mids=[].concat(...(i.data||[]).filter(x=>x.user_id===me&&x.tipo==='mensaje').map(chMids)).slice(-300);
    if(mids.length){ const f=await sb.from('chat_items').select('*').in('mensaje_id',mids).neq('user_id',me); if(!f.error) fol=f.data||[]; }
    if(me!==chMe()) return;
    chS.err=''; chS.groups=grp; chS.msgs=chMerge([],m.data); chS.items=chMerge([],i.data); chS.follow=fol; chS.loaded=true;
  }catch(e){ chS.err=/relation|does not exist|schema cache|permission/i.test(e.message||'')?'El chat aún no está activado en la base de datos (faltan sus tablas).':'No se pudo conectar el chat. Se reintenta solo.'; }
}
async function chSendMsg(para,texto,adj,origen,de){
  const m={id:uidf('cm_'),de:de||chMe(),para,texto,adjuntos:adj||[],ts:new Date().toISOString(),leido_ts:null,leidos:{},editado:false,eliminado:false,origen:origen||null};
  let {error}=await sb.from('chat_mensajes').insert(m);
  if(error&&/leidos/i.test(error.message||'')&&!chIsGroup(para)){ const m2=Object.assign({},m); delete m2.leidos; ({error}=await sb.from('chat_mensajes').insert(m2)); }  // aún sin el SQL de grupos
  if(error){ shareToast(chIsGroup(para)?'No se pudo enviar al grupo. ¿Ya corriste el SQL de grupos?':'No se pudo enviar. Tu texto se conserva.'); return null; }
  chS.msgs=chMerge(chS.msgs,[m]); return m;
}
/* mensaje firmado por Arya a una persona; solo Dirección */
async function chAryaEnvia(para,texto){
  if(!isDireccion()||!store.activeStaff().some(u=>u.id===para)||!texto) return null;
  return chSendMsg(para,texto,[],'aviso','arya');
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
async function chMarkRead(conv){   // conv: lo pide el celular, que no usa el panel de escritorio
  if(!conv&&(!chS.open||chS.view!=='chat')) return; const me=chMe(); const ts=new Date().toISOString(); const cur=conv||chS.cur;
  if(chIsGroup(cur)){
    const todo=chS.msgs.filter(m=>m.para===cur&&m.de!==me&&!m.eliminado&&!(m.leidos&&m.leidos[me]));
    for(const m of todo){ const leidos=Object.assign({},m.leidos||{},{[me]:ts}); const {error}=await sb.from('chat_mensajes').update({leidos}).eq('id',m.id); if(!error) chS.msgs=chS.msgs.map(x=>x.id===m.id?Object.assign({},x,{leidos}):x); }
    if(todo.length) chRenderDock(); return;
  }
  const ids=chS.msgs.filter(m=>m.para===me&&m.de===cur&&!m.leido_ts&&!m.eliminado).map(m=>m.id);
  if(!ids.length) return;
  const {error}=await sb.from('chat_mensajes').update({leido_ts:ts}).in('id',ids);
  if(!error){ chS.msgs=chS.msgs.map(m=>ids.includes(m.id)?Object.assign({},m,{leido_ts:ts}):m); chRenderDock(); }
}
async function chCreateGroup(){
  const f=chS.gf; const nombre=(f.nombre||'').trim(); if(!nombre){ f.err='Ponle un nombre al grupo.'; return chRenderG(); }
  if(!f.sel.length){ f.err='Elige al menos a una persona.'; return chRenderG(); }
  chS.busy=true; try{
    const g={id:uidf('g_'),nombre,foto:f.foto||'',creado_por:chMe(),miembros:[chMe(),...f.sel.filter(x=>x!==chMe())],ts:new Date().toISOString()};
    const {error}=await sb.from('chat_grupos').insert(g); if(error){ f.err='No se pudo crear el grupo.'; return chRenderG(); }
    chS.groups=[...chS.groups,g]; chS.gf=null; chS.cur=g.id; chS.view='chat';
  } finally { chS.busy=false; }
  chRenderAll();
}
const chCierra=g=>g&&g.cierra_ts&&new Date(g.cierra_ts).getTime()>Date.now()?new Date(g.cierra_ts):null;
const chFechaHora=d=>d.toLocaleDateString('es-MX',{day:'numeric',month:'short'})+' '+chHora(d.toISOString());
/* Cerrar un grupo: 48 horas para respaldar; después deja de verse. No se borra nada de la base. */
async function chDeleteGroup(){
  const f=chS.gf, g=f&&chGrp(f.gid); if(!chIsAdmin(g)) return;
  if(!f.sure){ f.sure=true; return chRenderG(); }
  chS.busy=true; try{
    const cierra_ts=new Date(Date.now()+48*3600*1000).toISOString();
    const {error}=await sb.from('chat_grupos').update({cierra_ts}).eq('id',g.id); if(error){ f.err='No se pudo cerrar el grupo. ¿Ya corriste el SQL nuevo de grupos?'; return chRenderG(); }
    chS.groups=chS.groups.map(x=>x.id===g.id?Object.assign({},x,{cierra_ts}):x); chS.gf=null; shareToast('El grupo se cerrará en 48 horas. Respalda lo que necesites.');
  } finally { chS.busy=false; }
  chRenderAll();
}
async function chUndoClose(){
  const g=chGrp(chS.cur); if(!chIsAdmin(g)) return;
  const {error}=await sb.from('chat_grupos').update({cierra_ts:null}).eq('id',g.id); if(error){ shareToast('No se pudo cancelar el cierre.'); return; }
  chS.groups=chS.groups.map(x=>x.id===g.id?Object.assign({},x,{cierra_ts:null}):x); chRenderAll();
}
async function chSetAdmin(){
  const f=chS.gf, g=chGrp(f.gid); const id=f.sel[0]; if(!isDireccion()||!g||!id){ f.err='Elige a un Project Manager.'; return chRenderG(); }
  const u=store.person(id); if((u.perm||'colab')!=='pm'){ f.err='Debe ser un Project Manager.'; return chRenderG(); }
  const {error}=await sb.from('chat_grupos').update({admin_id:id}).eq('id',g.id); if(error){ f.err='No se pudo asignar. ¿Ya corriste el SQL nuevo de grupos?'; return chRenderG(); }
  chS.groups=chS.groups.map(x=>x.id===g.id?Object.assign({},x,{admin_id:id}):x); chS.gf=null; shareToast('Administra el grupo: '+chNom(id)+'.'); chRenderAll();
}
/* Respaldo: ZIP con la conversación en texto y todos sus archivos vigentes. */
async function chBackup(){
  const cur=chS.cur; const gr=chIsGroup(cur); const g=gr?chGrp(cur):null; const me=chMe();
  if(gr&&!chIsAdmin(g)){ shareToast('Solo quien administra el grupo puede respaldarlo.'); return; }
  if(chS.busy) return; chS.busy=true; shareToast('Preparando el respaldo…');
  try{
    const rows=await sbAll(()=>{ let q=sb.from('chat_mensajes').select('*').order('ts',{ascending:true}); return gr?q.eq('para',cur):q.or('and(de.eq.'+me+',para.eq.'+cur+'),and(de.eq.'+cur+',para.eq.'+me+')'); });
    const titulo=gr?g.nombre:'Conversación con '+chNom(cur); const files=[]; const seen={}; let fallos=0;
    for(const m of rows){ if(m.eliminado) continue; for(const a of (m.adjuntos||[])){ if(!a.u||seen[a.u]) continue; try{ const r=await fetch(a.u); if(!r.ok) throw 0; const buf=new Uint8Array(await r.arrayBuffer()); const nm=(chHora(m.ts)&&String(m.ts).slice(0,10))+'_'+String(files.length+1)+'_'+String(a.n||'archivo').replace(/[\\/:*?"<>|]/g,'_'); seen[a.u]=1; files.push({name:'archivos/'+nm,data:buf}); }catch(e){ fallos++; } } }
    let txt=chBackupText(titulo,rows,chNom); if(fallos) txt+='\r\nNo se pudieron descargar '+fallos+' archivo(s). Ábrelos desde el chat antes del corte.\r\n';
    const zip=chZip([{name:'conversacion.txt',data:new TextEncoder().encode('\ufeff'+txt)},...files]);
    const url=URL.createObjectURL(new Blob([zip],{type:'application/zip'})); const a=document.createElement('a'); a.href=url; a.download='Respaldo '+titulo.replace(/[\\/:*?"<>|]/g,'')+' '+todayISO()+'.zip'; document.body.appendChild(a); a.click(); setTimeout(()=>{ a.remove(); URL.revokeObjectURL(url); },1000);
    shareToast('Respaldo listo: '+rows.filter(m=>!m.eliminado).length+' mensajes y '+files.length+' archivo(s).');
  }catch(e){ shareToast('No se pudo preparar el respaldo.'); }
  finally{ chS.busy=false; }
}
async function chAddMembers(){
  const f=chS.gf, g=chGrp(f.gid); if(!g||!f.sel.length){ chS.gf=null; return chRenderG(); }
  const miembros=[...new Set([...g.miembros,...f.sel])]; const {error}=await sb.from('chat_grupos').update({miembros}).eq('id',g.id);
  if(error){ f.err='No se pudo agregar.'; return chRenderG(); }
  chS.groups=chS.groups.map(x=>x.id===g.id?Object.assign({},x,{miembros}):x); chS.gf=null; chRenderAll();
}

/* ---------------- Arranque ---------------- */
function chEnsure(){
  if(!session){ chStop(); return; }
  if(chS.started) return;
  chS.started=true; chS.me=chMe();
  let r=chById('ch-root'); if(!r){ r=document.createElement('div'); r.id='ch-root'; document.body.appendChild(r); }
  r.innerHTML='<section class="ch-panel" id="ch-panel" hidden aria-label="Chat"><div class="ch-hd"><div><b id="ch-who"></b><small id="ch-sub"></small></div><button data-a="backup" id="ch-bk" hidden aria-label="Respaldar esta conversación" title="Respaldar">⬇</button><button data-a="gmem" id="ch-gm" hidden aria-label="Miembros del grupo">👥</button><button data-a="min" id="ch-min"></button><button data-a="close" aria-label="Cerrar">✕</button></div><div class="ch-log" id="ch-log"></div><div class="ch-pick" id="ch-pick" hidden></div><div class="ch-pick" id="ch-gov" hidden></div><div class="ch-ft" id="ch-ft"><div class="ch-cmds" id="ch-cmds" role="listbox" aria-label="Comandos de Arya" hidden></div><div class="ch-attl" id="ch-att"></div><div class="ch-row ch-compose"><div class="ch-tools"><button data-a="clip" aria-label="Adjuntar archivo" title="Adjuntar archivo">'+CH_IC.clip+'</button><button data-a="mic" id="ch-mic" aria-label="Dictar con la voz" title="Dictar con la voz">'+CH_IC.mic+'</button></div><input type="file" id="ch-file" multiple hidden><input type="file" id="ch-gfile" accept="image/*" hidden><textarea id="ch-txt" rows="1" aria-label="Mensaje" placeholder="Escribe un mensaje o pega un link"></textarea></div><div class="ch-row ch-end"><button class="ch-mini" id="ch-next" data-a="next" hidden></button><button data-a="cancel">Cancelar</button><button class="ch-go" data-a="send">Enviar</button></div></div><div class="ch-minbar" id="ch-minbar" hidden></div></section><nav class="ch-dock" id="ch-dock" aria-label="Conversaciones"></nav>';
  chRenderAll();
  chLoad().then(()=>{ chRenderAll(); });
  chS.timer=setInterval(async()=>{ if(!session||document.hidden||chS.busy) return; await chLoad(); const sig=chS.msgs.length+'|'+chS.msgs.map(m=>(m.leido_ts?1:0)+Object.keys(m.leidos||{}).length+(m.eliminado?1:0)+(m.editado?1:0)).join('')+'|'+chS.groups.map(g=>g.miembros.length+(g.cierra_ts?'c':'')).join(',')+'|'+chS.items.length+'|'+chS.items.filter(x=>x.hecho).length+'|'+chEncSig()+'|'+chS.err;
    if(sig!==chS.sig){ chS.sig=sig; chRenderDock(); if(chS.open&&!chS.draft) chRenderLog(); } chMarkRead(); },5000);
}
function chStop(){ if(!chS.started) return; clearInterval(chS.timer); chS.started=false; Object.assign(chS,{open:false,cur:'arya',view:'chat',msgs:[],items:[],draft:null,att:[],loaded:false,groups:[],gf:null,replies:[]}); const r=chById('ch-root'); if(r) r.remove(); }
function chToggle(v){ chS.open=(v===undefined)?!chS.open:v; if(chS.open&&typeof fabFront==='function') fabFront('ch'); chRenderAll(); if(chS.open){ setTimeout(()=>{ const t=chById('ch-txt'); if(t) t.focus(); },0); chMarkRead(); } }

/* ---------------- Pantalla ---------------- */
function chConvs(){
  const me=chMe(), hid=chHidden(); const last={};
  chS.msgs.forEach(m=>{ const o=chIsGroup(m.para)?m.para:(m.de===me?m.para:m.de); if(!last[o]||m.ts>last[o]) last[o]=m.ts; });
  chS.groups.forEach(g=>{ if(!last[g.id]) last[g.id]=g.ts||''; });
  const ok=id=>chIsGroup(id)?!!chGrp(id):store.activeStaff().some(u=>u.id===id);
  let ids=Object.keys(last).filter(id=>ok(id)&&!(hid[id]&&last[id]<=hid[id])).sort((a,b)=>last[b].localeCompare(last[a])).slice(0,4);
  if(chS.open&&chS.view==='chat'&&chS.cur!=='arya'&&chS.cur!=='new'&&!ids.includes(chS.cur)) ids.unshift(chS.cur);
  return ids;
}
function chRenderDock(){
  const d=chById('ch-dock'); if(!d) return; const me=chMe(); const un=chUnreadOf;
  const b=(id,cls)=>'<button class="ch-bub '+cls+(chS.open&&chS.view==='chat'&&chS.cur===id?' on':'')+'" data-a="chat" data-id="'+id+'" title="'+chNom(id)+'" aria-label="'+chNom(id)+'"'+(chFoto(id)?' style="background:url(\''+chEsc(chFoto(id))+'\') center/cover"':'')+'>'+(chFoto(id)?'':(chIsGroup(id)?'👥':chIni(id)))+(un(id)?'<i>'+un(id)+'</i>':'')+(id!=='arya'?'<span class="ch-x" role="button" aria-label="Cerrar esta conversación" title="Cerrar conversación" data-a="chide" data-id="'+id+'">✕</span>':'')+'</button>';
  const tot=chUnread(chS.msgs,me);
  const fp=chFoto('arya');
  d.innerHTML='<button class="ch-bub ch-fab'+(chS.open&&chS.cur==='arya'&&chS.view==='chat'?' on':'')+'" data-a="toggle" aria-label="Arya, abrir o cerrar el chat (F7)" title="Arya (F7)"'+(fp?' style="background:url(\''+chEsc(fp)+'\') center/cover"':'')+'>'+(fp?'':'F7')+'<em>F7</em>'+(tot?'<i>'+tot+'</i>':'')+'</button>'+(chS.open?chConvs().map(id=>b(id,'')).join('')+'<button class="ch-bub'+(chS.cur==='new'&&chS.open?' on':'')+'" data-a="new" title="Nueva conversación" aria-label="Nueva conversación">＋</button>':'');
}
function chRenderAll(){ if(!chS.open) chMicStop();
  const p=chById('ch-panel'); if(!p) return; p.hidden=!chS.open; chRenderDock(); if(!chS.open) return;
  const min=chS.view==='min'; const pend=chS.items.filter(x=>chPorClasificar(x)&&x.origen==='arya').length;
  const grp=chIsGroup(chS.cur)?chGrp(chS.cur):null;
  chById('ch-who').textContent=min?'Minuta general':chS.cur==='new'?'Nueva conversación':chNom(chS.cur);
  chById('ch-gm').hidden=!grp||min;
  chById('ch-bk').hidden=min||chS.cur==='arya'||chS.cur==='new'||(!!grp&&!chIsAdmin(grp));
  chById('ch-sub').textContent=min?'Siempre viva. Tus notas y palomeos.':chS.cur==='arya'?'Tu asistente. Solo tú ves esto.':chS.cur==='new'?'Elige con quién':grp?grp.miembros.length+' miembros · todos ven todo el historial':'Solo ustedes dos ven esta conversación.';
  chById('ch-min').textContent=min?'← Chat':'📝 Minuta general';
  chById('ch-ft').hidden=min||chS.cur==='new';
  const nx=chById('ch-next'); nx.hidden=!(chS.cur==='arya'&&pend&&!chS.draft); nx.textContent='✨ Clasificar ('+pend+')'; nx.title='Clasificar pendientes ('+pend+')'; nx.setAttribute('aria-label',nx.title);
  chById('ch-txt').placeholder=chS.cur==='arya'?'Escribe o dicta · / para comandos':'Escribe un mensaje o pega un link';
  chRenderAtt(); chCmdMenu(); chRenderLog(true); if(!chS.draft){ chS.pick=false; } chRenderPick(); chRenderG();
}
function chRenderAtt(){ const a=chById('ch-att'); if(a) a.innerHTML=chS.att.map((x,i)=>'<span class="ch-chip">'+chEsc(x.n)+' <button data-a="rmatt" data-id="'+i+'" aria-label="Quitar">✕</button></span>').join(''); }
function chRenderLog(bottom){
  const L=chById('ch-log'); if(!L) return; const top=L.scrollTop;
  const ft=chById('ch-ft');
  if(chS.draft){   /* la tarjeta ocupa toda la pantalla del chat: paso a paso */
    const d=chS.draft; if(ft) ft.hidden=true; chMinBar();
    L.innerHTML='<div class="ch-focus"><div class="ch-step"><button data-a="dno" aria-label="Volver">← Volver</button><span>'+(d.edit?'Corrigiendo':'Paso a paso: ¿qué hacemos con esto?')+'</span></div>'+chCard()+'</div>';
    L.scrollTop=chS.focused?top:0; chS.focused=true; return;
  }
  chS.focused=false; if(ft) ft.hidden=(chS.view==='min'||chS.cur==='new'); chMinBar();
  let h=chS.err?'<div class="ch-warn">'+chEsc(chS.err)+'</div>':'';
  if(chS.view==='min') h+=(chS.draft?chCard():'')+chMinuta();
  else if(chS.cur==='new') h+=(chS.groups.length||chCanGroup()?'<div class="ch-sec">Grupos</div><div class="ch-people">'+chS.groups.map(g=>'<button data-a="chat" data-id="'+g.id+'"><span class="avatar sm" style="background:'+(g.foto?'url(\''+chEsc(g.foto)+'\') center/cover':'#5b2d91')+'">'+(g.foto?'':'👥')+'</span> '+chEsc(g.nombre)+'</button>').join('')+(chCanGroup()?'<button data-a="gnew" class="ch-gnew">＋ Nuevo grupo</button>':'')+'</div><div class="ch-sec">Personas</div>':'')+'<div class="ch-people">'+chPeople().map(u=>'<button data-a="chat" data-id="'+u.id+'">'+avatar(u,true)+' '+chEsc(u.name)+'</button>').join('')+'</div>';
  else if(chS.cur==='arya') h+=chAryaLog();
  else h+=chConvLog();
  L.innerHTML=h; chApplyFold(L); L.scrollTop=bottom?L.scrollHeight:top;
}
function chBub(cls,body,meta){ return '<div class="ch-m'+(cls?' '+cls:'')+'">'+body+'<div class="ch-meta">'+meta+'</div></div>'; }
function chAdj(m){ return (m.adjuntos||[]).map(a=>'<div><a href="'+chEsc(a.u)+'" target="_blank" rel="noopener">📎 '+chEsc(a.n||'archivo')+'</a></div>').join(''); }
function chConvLog(){
  const me=chMe(), p=chS.cur; let h='';
  const gr=chIsGroup(p), members=chMembers(p);
  const list=chS.msgs.filter(m=>gr?m.para===p:((m.de===me&&m.para===p)||(m.de===p&&m.para===me))).sort((a,b)=>String(a.ts).localeCompare(String(b.ts)));
  const cg=gr?chCierra(chGrp(p)):null;
  if(cg) h+='<div class="ch-warn">⏳ Este grupo se cierra el '+chEsc(chFechaHora(cg))+'. Respalda lo que necesites.'+(chIsAdmin(chGrp(p))?' <button class="ch-undo" data-a="gundo">Cancelar cierre</button>':'')+'</div>';
  if(!list.length&&!chS.draft) h+='<div class="ch-hint">Aún no hay mensajes. Escribe el primero.</div>';
  list.forEach(m=>{
    const mine=m.de===me, d=chS.draft&&chS.draft.msg&&chS.draft.msg.id===m.id;
    if(m.eliminado){ h+='<div class="ch-m'+(mine?' me':'')+' ch-gone">🚫 Mensaje eliminado</div>'; return; }
    const it=chS.items.find(x=>x.mensaje_id===m.id&&x.origen==='mensaje');
    const btns=mine?(m.origen==='arya'?'':'<button data-a="emsg" data-id="'+m.id+'" aria-label="Corregir">✏️</button>'):('<button data-a="conv" data-id="'+m.id+'" aria-label="Transformar" title="Transformar en nota, palomeo o actividad">✨</button>');
    h+=chBub(mine?'me':'',(gr&&!mine?'<b class="ch-sn">'+chEsc(chNom(m.de))+'</b><br>':'')+(m.origen==='arya'?'<span class="ch-tag">✨ Desde nota mágica</span><br>':'')+chLive(m.texto)+chAdj(m),'<span>'+chHora(m.ts)+'</span>'+(mine?(gr?'<button class="'+(chGroupRead(m,members).n?'ch-read':'')+'" data-a="readers" data-id="'+m.id+'" title="Ver quién lo leyó">'+(chGroupRead(m,members).n?'✓✓ ':'✓ ')+chGroupStatus(m,members)+'</button>':'<span class="'+(m.leido_ts?'ch-read':'')+'">'+(m.leido_ts?'✓✓ ':'✓ ')+chStatus(m)+'</span>'):'')+(m.editado?'<span>editado</span>':'')+(it?'<span>'+chKinds[it.tipo==='palomeo'?'palo':it.tipo==='nota'?'nota':'act'].replace(/^\S+\s/,'')+'</span><button data-a="eitem" data-id="'+it.id+'" aria-label="Corregir lo transformado">✏️</button>':'')+btns);
    if(d) h+=chCard();
  });
  if(chS.draft&&!chS.draft.msg) h+=chCard();
  return h;
}
function chAryaLog(){
  const me=chMe(); let h=chBub('ch-sys','Hola, soy Arya. Dicta o escribe y yo lo anoto; después decidimos qué es. También entiendo comandos: <b>/daily</b> para tu día, <b>/bt</b> para cerrar el día, <b>/now</b> para saber dónde vas en tu día, <b>/pendientes Jaime</b> para ver el plan de alguien, o <b>/encargos</b> para ver en qué va lo que encargaste.','');
  /* notas y respuestas de comandos van juntas, en orden de hora: la daily es un mensaje más */
  const tms=t=>{ const n=Date.parse(t); return isNaN(n)?0:n; };
  const lastR=chS.replies[chS.replies.length-1], ec=chEncCtx();
  chS.items.filter(x=>x.origen==='arya'&&x.user_id===me).map(x=>({ts:x.ts,x})).concat(chS.replies.map(r=>({ts:r.ts,r})),chDeArya(chS.msgs,me).map(a=>({ts:a.ts,a}))).sort((a,b)=>tms(a.ts)-tms(b.ts)).forEach(o=>{
    if(o.a){ h+=chBub('ch-arya',chLive(o.a.texto),'<span>Arya · '+chHora(o.a.ts)+'</span>'); return; }
    if(o.r){ const r=o.r; h+=chBub('me',chEsc(r.cmd),'<span>'+chHora(r.ts)+'</span>')+'<div class="ch-m ch-sys" data-rid="'+r.id+'">'+(r.pick?chRangeForm(r):chReplyBody(r,r===lastR))+'</div>'; return; }
    const x=o.x;
    const cp=store.project(x.proyecto_id)||{}, cc=store.client(x.cliente_id)||{};
    const lab={captura:chPorClasificar(x)?'Por clasificar':'',nota:'📝 Nota',palomeo:'☐ Palomeo · '+chEsc((cc.name||'')+' › '+(cp.name||'')),actividad:'📌 Actividad creada',mensaje:'💬 Enviado'}[x.tipo]||'';
    const open=chS.draft&&chS.draft.item&&chS.draft.item.id===x.id;
    const enc=chEncLabel(chEncargo(x,ec));
    h+=chBub('me',chLive(x.texto),'<span>'+chHora(x.ts)+'</span><span>'+lab+'</span>'+(enc?'<span class="ch-enc'+(enc[0]==='✅'?' ok':'')+'">'+enc+'</span>':'')+(x.editado?'<span>editado</span>':'')+(x.tipo==='actividad'&&x.ref&&x.ref.tid?'<button data-a="opensub" data-id="'+x.ref.tid+'|'+(x.ref.sid||'')+'">🔗 Ver en la tarea</button>':'')+(x.tipo==='actividad'?'':'<button data-a="eitem" data-id="'+x.id+'" aria-label="Corregir">✏️</button>')+(x.tipo==='captura'?'<button data-a="clas" data-id="'+x.id+'"'+(chPorClasificar(x)?'>✨ Clasificar':' title="Clasificar" aria-label="Clasificar">✨')+'</button>':''));
    if(open) h+=chCard();
  });
  return h;
}
/* Minuta general: ocultar o volver a ver lo ya palomeado (se recuerda por persona) */
const chHideKey=()=>'nuwekMinHide_'+chMe();
function chHideDone(){ try{ return localStorage.getItem(chHideKey())==='1'; }catch(e){ return false; } }
const chNotasKey=()=>'nuwekMinNotas_'+chMe();
function chNotasMode(){ try{ const v=localStorage.getItem(chNotasKey()); return v==='mes'||v==='ocultas'?v:'todas'; }catch(e){ return 'todas'; } }
const chLocalYM=ts=>{ const d=new Date(ts); return isNaN(d)?'':d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0'); };
function chMinBar(){
  const b=chById('ch-minbar'); if(!b) return; const on=chS.open&&chS.view==='min'&&!chS.draft; b.hidden=!on; if(!on) return;
  const me=chMe(), n=chS.items.filter(x=>x.tipo==='palomeo'&&x.hecho&&(x.user_id===me||x.responsable===me)).length, hide=chHideDone();
  const nm=chNotasMode();
  b.innerHTML='<div class="ch-mb"><small>Palomeos · '+n+' hecho(s)</small>'+(hide?'<button data-a="mindone">👁 Ver hechos</button>':'<button data-a="mindone"'+(n?'':' disabled')+'>🧹 Ocultar hechos</button>')+'</div>'
    +'<div class="ch-mb"><small>Notas</small><div class="ch-seg">'+[['mes','Este mes'],['todas','Todas'],['ocultas','Ocultar']].map(([k,l])=>'<button data-a="minnotas" data-id="'+k+'"'+(nm===k?' class="on"':'')+'>'+l+'</button>').join('')+'</div></div>';
}
function chMinuta(){
  const me=chMe();
  const all=chS.items.filter(x=>x.tipo==='palomeo'&&(x.user_id===me||x.responsable===me));
  const hide=chHideDone(), nDone=all.filter(x=>x.hecho).length, mine=hide?all.filter(x=>!x.hecho):all;
  const g=chGroupPalos(mine.map(x=>Object.assign({},x,{cliente:(store.client(x.cliente_id)||{}).name||'Sin cliente',proyecto:(store.project(x.proyecto_id)||{}).name||'Sin proyecto'})));
  let h='<div class="ch-sec">Palomeos</div>'+(g.length?'':'<div class="ch-hint">'+(hide&&nDone?'Todo al día. 👏 Tienes '+nDone+' palomeo(s) hecho(s) ocultos.':'Aún no hay palomeos.')+'</div>');
  h+=g.map(c=>'<div class="ch-m ch-wide"><p class="ch-cli">'+chEsc(c.cliente)+'</p>'+c.proyectos.map(p=>'<p class="ch-pro">'+chEsc(p.proyecto)+'</p>'+p.items.map(x=>'<div class="ch-row ch-between"><label class="ch-chk"><input type="checkbox" data-a="tick" data-id="'+x.id+'"'+(x.hecho?' checked':'')+'><span>'+chLive(x.texto)+' <small class="ch-hint">· '+chEsc(chNom(x.responsable||x.user_id))+'</small></span></label><button data-a="eitem" data-id="'+x.id+'" aria-label="Corregir">✏️</button></div>').join('')).join('')+'</div>').join('');
  const todas=chS.items.filter(x=>(x.tipo==='nota'||x.tipo==='mensaje')&&x.user_id===me).sort((a,b)=>String(b.ts).localeCompare(String(a.ts)));
  const nm=chNotasMode(), mes=todayISO().slice(0,7);
  const notas=nm==='ocultas'?[]:nm==='mes'?todas.filter(x=>chLocalYM(x.ts)===mes):todas, fuera=todas.length-notas.length;
  h+='<div class="ch-sec">Notas</div>'+(notas.length?'':'<div class="ch-hint">'+(!todas.length?'Aún no hay notas.':nm==='ocultas'?'Notas ocultas ('+todas.length+'). Toca «Todas» o «Este mes» abajo para verlas.':'No hay notas de este mes.')+'</div>');
  if(notas.length&&fuera) h+='<div class="ch-hint">Viendo las de este mes · '+fuera+' de meses anteriores ocultas.</div>';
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
  let h=head+'<div class="ch-chips">'+Object.entries(chKinds).filter(([k])=>k!=='msg'||!d.msg).map(([k,v])=>'<button data-a="kind" data-id="'+k+'" class="'+(d.k===k?'on':'')+'">'+v+'</button>').join('')+(chLibreOk(d)?'<button data-a="libre" title="Se queda como mensaje, sin pedir clasificarlo">💭 Sin clasificar</button>':'')+'</div>';
  if(d.k==='msg'){ const ppl=chPeople(), sel=chRecipients(d), all=ppl.length&&ppl.every(u=>sel.includes(u.id));
    const lab=!sel.length?'Elegir personas…':all?'Todos ('+sel.length+')':sel.length<=2?sel.map(chNom).join(', '):sel.length+' personas';
    h+='<div class="ch-to"><span>Para</span>'+(d.lockTos?'<b>'+chEsc(sel.map(chNom).join(', '))+'</b><div class="ch-hint">Los destinatarios no se cambian al corregir.</div>':'<button type="button" class="ch-pickbtn" data-a="pick">👥 '+chEsc(lab)+'</button>')+'</div><div class="ch-hint">Queda como nota en tu Minuta general y cada persona la recibe como mensaje suyo, solo para ella.</div>'; }
  if(d.k==='nota') h+='<div class="ch-hint">Texto en tu <b>Minuta general</b>.</div>';
  if(d.k==='palo'||d.k==='act'){
    const ps=store.d.projects.filter(p=>p.clientId===d.c), ts=store.d.tasks.filter(t=>t.projectId===d.p), tk=store.task(d.a), subs=tk?(tk.subtasks||[]).filter(x=>!x.parentId):[];
    h+='<div class="ch-hint">'+(d.k==='palo'?'Casilla en la <b>Minuta general</b>. Solo cliente y proyecto.':'Vive en la <b>tarea del proyecto</b>, con fecha.')+'</div>'
      +(d.auto&&d.c?'<div class="ch-hint">✨ Arya sugirió el cliente'+(d.p?' y el proyecto':'')+' por el nombre. Corrígelo si no es.</div>':'')+chSel('c','Cliente',store.d.clients.map(c=>[c.id,c.name]).sort((a,b)=>a[1].localeCompare(b[1])),d.c)+chSel('p','Proyecto',ps.map(p=>[p.id,p.name]),d.p)
      +chSel('r',d.msg&&chIsGroup(d.msg.para)?'Para quién aplica':'Responsable',[...store.activeStaff().map(u=>[u.id,u.id===chMe()?'Tú':u.name]),...(d.k==='palo'&&d.msg&&chIsGroup(d.msg.para)?[['__all','👥 Todo el grupo']]:[])],d.r||chMe());
    if(d.k==='act') h+=chSel('a','Tarea',ts.map(t=>[t.id,t.name]).concat([['__newt','＋ Nueva tarea…']]),d.a)+(d.a==='__newt'?'<label>Nombre de la nueva tarea<input data-f="tn" placeholder="Nombre" value="'+chEsc(d.tn||'')+'"></label>'+chSel('fr','Frente',store.frentesOf(d.p).map(f=>[f.id,f.name]),d.fr)+chSel('et','Etapa',store.etapasOf(d.p).map(e=>[e.id,e.name]),d.et)+'<div class="ch-hint">Se crea incompleta. Después te dejo el enlace para terminarla.</div>':'')+chSel('s','Subtarea (opcional)',subs.map(s=>[s.id,s.name]),d.s)+'<label>Fecha<input type="date" data-f="d" value="'+chEsc(d.d||'')+'"></label><label>Hora (opcional)<input type="time" data-f="hr" value="'+chEsc(d.hr||'')+'"></label>';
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
function chCtx(d){ return {canAssign:chCanAssign(),me:chMe(),hasTasks:true}; }

function chRenderPick(){
  const o=chById('ch-pick'); if(!o) return; if(!chS.pick||!chS.draft){ o.hidden=true; return; }
  const sel=chRecipients(chS.draft), ppl=chPeople(), all=ppl.length&&ppl.every(u=>sel.includes(u.id)); const keep=o.querySelector('.ch-pgrid');
  const top=keep?keep.scrollTop:0;
  o.innerHTML='<div class="ch-ph"><b>¿A quién se lo mandas?</b><button data-a="pdone">Listo</button></div><button class="ch-pall'+(all?' on':'')+'" data-a="pall">'+(all?'✓ ':'')+'Todos</button><div class="ch-pgrid">'+ppl.map(u=>'<button class="ch-pp'+(sel.includes(u.id)?' on':'')+'" data-a="ptog" data-id="'+u.id+'">'+avatar(u,true)+'<span>'+chEsc(u.name.split(' ')[0])+'</span>'+(sel.includes(u.id)?'<i>✓</i>':'')+'</button>').join('')+'</div><div class="ch-hint" style="text-align:center">'+(sel.length?sel.length+' elegida(s)':'Toca para elegir')+'</div>';
  o.hidden=false; const g=o.querySelector('.ch-pgrid'); if(g) g.scrollTop=top;
}
/* ---------------- Encargos: lo que mandaste a otros y en qué va ---------------- */
function chEncCtx(){ return {me:chMe(),msgs:chS.msgs,follow:chS.follow||[],sub:(tid,sid)=>{ const t=store.task(tid); const x=t&&(t.subtasks||[]).find(y=>y.id===sid); return x?{done:!!x.done,date:x.date||''}:null; }}; }
function chEncLabel(e){
  if(!e) return '';
  const n=e.who.map(chNom).map(x=>String(x).split(' ')[0]).join(', '), part=e.total>1?' · '+e.done+'/'+e.total:'';
  return {enviado:'📨 Enviado',visto:'👀 Visto',tiene:'⏳ Lo tiene '+n+part,hecho:'✅ Hecho',borrado:'⚠️ La actividad ya no existe'}[e.state]||'';
}
function chEncSig(){ const c=chEncCtx(); return chS.items.map(x=>{ const e=chEncargo(x,c); return e?e.state[0]+e.done:''; }).join(''); }
function chEncargosCmd(){
  const c=chEncCtx(), list=chS.items.filter(x=>x.origen==='arya').map(x=>({x,e:chEncargo(x,c)})).filter(o=>o.e).sort((a,b)=>String(a.x.ts).localeCompare(String(b.x.ts)));
  const open=list.filter(o=>o.e.state!=='hecho'), done=list.filter(o=>o.e.state==='hecho').reverse();
  const dias=ts=>{ const d=Math.floor((Date.now()-Date.parse(ts))/864e5); return d<=0?'hoy':d===1?'ayer':'hace '+d+' días'; };
  const row=o=>'<div class="ch-pi">'+chLive(o.x.texto)+' <small>· '+dias(o.x.ts)+' · '+chEncLabel(o.e)+(o.e.date?' · '+chEsc(dLabel(o.e.date)):'')+'</small>'+(o.x.ref&&o.x.ref.tid?' <button data-a="opensub" data-id="'+o.x.ref.tid+'|'+(o.x.ref.sid||'')+'" aria-label="Ver en la tarea">🔗</button>':'')+'</div>';
  const by={}; open.forEach(o=>(o.e.who.length?o.e.who:['?']).forEach(w=>(by[w]=by[w]||[]).push(o)));
  let h='<b>/encargos</b>';
  if(!list.length) return h+'<br>Aún no has encargado nada desde Arya. Clasifica una nota como palomeo, actividad o mensaje para otra persona.';
  h+=Object.keys(by).length?Object.entries(by).sort((a,b)=>b[1].length-a[1].length).map(([w,l])=>chFold('👤 '+chEsc(chNom(w)),l,row,true,15)).join(''):'<div class="ch-pi">Todo lo que encargaste ya está hecho. 👏</div>';
  return h+chFold('✅ Hechos',done,row,false,15);
}
/* Respuesta de un comando: se pliega entera; la última llega abierta. Lo que abras o cierres se recuerda. */
function chReplyBody(r,last){ return '<details class="ch-rd" data-sk="_all"'+(last?' open':'')+'><summary>'+chEsc(r.cmd)+'</summary>'+r.html+'</details>'; }
function chApplyFold(root){
  (root||document).querySelectorAll('[data-rid]').forEach(el=>{ const r=chS.replies.find(x=>x.id===el.dataset.rid); if(!r||!r.st) return;
    el.querySelectorAll('details[data-sk]').forEach(d=>{ const v=r.st[d.dataset.sk]; if(v!==undefined&&d.open!==v) d.open=v; }); });
}
document.addEventListener('toggle',e=>{ const d=e.target; if(!d.dataset||!d.dataset.sk) return; const el=d.closest('[data-rid]'); const r=el&&chS.replies.find(x=>x.id===el.dataset.rid); if(r){ r.st=r.st||{}; r.st[d.dataset.sk]=d.open; } },true);
/* ---------------- Comandos de Arya: escribe / y el comando ---------------- */
let chCmdList=[], chCmdSel=0;
function chCmdMenu(keep){
  const o=chById('ch-cmds'), t=chById('ch-txt'); if(!o||!t) return;
  chCmdList=chS.cur==='arya'&&chS.view==='chat'?chCmdSuggest(t.value,chCanAssign()?store.activeStaff():[],chMe()):[];
  if(!keep) chCmdSel=0; o.hidden=!chCmdList.length;
  o.innerHTML=chCmdList.map((c,i)=>'<button type="button" role="option" aria-selected="'+(i===chCmdSel)+'" class="'+(i===chCmdSel?'on':'')+'" data-a="slash" data-id="'+i+'"><b>'+chEsc(c.label)+'</b><small>'+chEsc(c.desc)+'</small></button>').join('');
  const on=o.querySelector('.on'); if(on) on.scrollIntoView({block:'nearest'});
}
/* Elegir del menú: /pendientes solo completa y muestra a las personas; lo demás se manda */
function chCmdPick(i){
  const c=chCmdList[i], t=chById('ch-txt'); if(!c||!t) return;
  t.value=c.text; chGrow(); t.focus();
  if(c.run){ chCmdList=[]; chById('ch-cmds').hidden=true; chSend(); } else chCmdMenu();
}
function chNowItems(){
  const me=chMe(), td=todayISO(), out=[];
  store.d.tasks.forEach(t=>{ const p=store.project(t.projectId); (t.subtasks||[]).forEach(s=>{
    if(s.isSeries||s.date!==td||!s.time) return; if(!(s.personId===me||(s.team||[]).includes(me))) return;
    const st=new Date(s.date+'T'+s.time+':00').getTime(); if(isNaN(st)) return;
    out.push({start:st,end:st+(s.durMin||30)*60000,name:s.name+(p?' · '+p.name:'')}); }); });
  return out;
}
/* /daily y /bt (before tomorrow): tu resumen personal del día */
function chBriefCmd(cmd){
  const me=chMe(), td=todayISO(), bt=cmd==='/bt'; const acts=[], mins=[];
  store.d.tasks.forEach(t=>{ const p=store.project(t.projectId); if(!p) return; const subs=t.subtasks||[];
    subs.forEach(s=>{ if(s.isSeries||s.unida||!s.date||!(s.personId===me||(s.team||[]).includes(me))||projVoid(t.projectId,s.date)) return;
      const cita=citaKind(s)||(subHasCita(s)&&s.time?'cliente':null); if(!cita&&subs.some(x=>x.parentId===s.id)) return;
      acts.push({date:s.date,time:s.time||'',name:s.name,proj:p.name,cid:p.clientId,done:!!s.done,cita,minuta:!!(s.minutas||[]).length,tid:t.id,sid:s.id}); }); });
  mnAllPuntos().forEach(g=>{ const lk=g.head&&g.head.link; const t=(lk&&store.task(lk.tid))||g.t; const p=store.project(t.projectId);
    g.items.forEach(l=>{ if(!l.done&&l.resp===me&&!projVoid(t.projectId,l.date)) mins.push({txt:l.txt,date:l.date||'',proj:(p&&p.name)||'',cid:p&&p.clientId,cname:((p&&store.client(p.clientId))||{}).name||''}); }); });
  const r=chBrief(acts,mins,td), nowT=chHora(new Date().toISOString());
  const day=d=>chEsc(dLabel(d));
  const row=(x,withDay,flag)=>'<div class="ch-pi">'+(withDay?'<b>'+day(x.date)+'</b> ':'')+(x.time?'<b>'+x.time+'</b> ':'')+(x.cita?(x.cita==='cliente'?'🤝 ':'👥 '):'')+chEsc(x.name)+(x.proj?' <small>'+chEsc(x.proj)+'</small>':'')+(flag&&x.cita&&!x.minuta&&(!x.time||x.time<nowT)?' <small>· sin minuta</small>':'')+' <button data-a="opensub" data-id="'+x.tid+'|'+x.sid+'" aria-label="Ver en la tarea">🔗</button></div>';
  const min=(x,withDay)=>'<div class="ch-pi">☐ '+(withDay&&x.date?'<b>'+day(x.date)+'</b> ':'')+chEsc(x.txt)+(x.proj?' <small>'+chEsc(x.proj)+'</small>':'')+'</div>';
  const sec=(title,list,f,open)=>chFold(title,list,f,open!==false);
  /* cada cita trae, debajo, los pendientes de minuta de esa empresa */
  const citaRow=(x,withDay,flag)=>row(x,withDay,flag)+(x.mins&&x.mins.length?'<div class="ch-cm">'+x.mins.slice(0,10).map(m=>min(m,true)).join('')+(x.mins.length>10?'<div class="ch-pi">… y '+(x.mins.length-10)+' más</div>':'')+'</div>':'');
  const allMins=mins, hoyC=chCitaMins(r.citas,allMins);
  let h, rest;
  if(bt){
    const nextCitas=r.later.filter(x=>x.cita&&x.date===r.next), nc=chCitaMins(nextCitas,allMins);
    rest=nc.rest;
    const hoy=sec('🔴 Citas de hoy sin cerrar',r.citas,x=>row(x,false,true))+sec('🔴 Actividades de hoy sin palomear',r.acts,x=>row(x));
    const man=sec('🤝 Citas · prepárate',nc.citas,x=>citaRow(x))+sec('📅 Actividades',r.later.filter(x=>!(x.cita&&x.date===r.next)),x=>row(x,x.date!==r.next));
    h='<b>/bt · antes de mañana</b><br><small>Hoy cerraste '+r.done+' actividad(es).</small>'+(hoy||'<div class="ch-pi">Nada de hoy quedó abierto. 👏</div>')
      +(hoy?'<div class="ch-pi"><small>Decide: ¿se hizo (palomea) o se reagenda? Toca 🔗.</small></div>':'')
      +'<div class="ch-ps">➡️ Lo que viene: '+day(r.next)+'</div>'+(man||'<div class="ch-pi">Sin nada agendado.</div>')
      +sec('⚠️ Atrasado de días anteriores',r.late,x=>row(x,true),false);
  }else{
    rest=hoyC.rest;
    const hoy=sec('🤝 Citas de hoy',hoyC.citas,x=>citaRow(x))+sec('📅 Actividades de hoy',r.acts,x=>row(x));
    h='<b>/daily · '+day(td)+'</b>'+(hoy||'<div class="ch-pi">Hoy no tienes nada agendado.</div>')+sec('⚠️ Atrasado',r.late,x=>row(x,true),false);
  }
  const emp=new Set(rest.map(m=>m.cid)).size;
  if(rest.length) h+='<div class="ch-pi"><small>Tienes '+rest.length+' pendiente(s) de minuta de '+emp+' empresa(s) sin cita '+(bt?'el '+day(r.next):'hoy')+'. Míralos con <b>/pendientes</b>.</small></div>';
  return h;
}
/* /pendientes nombre: minuta y actividades de una persona. Dirección ve a todos; un PM, solo en sus proyectos. */
function chPendientes(arg){
  const me=chMe(), dir=isDireccion(), pm=role==='pm';
  let name=arg.replace(/^de\s+/i,'').trim(), mode='';
  const w=name.match(/(^|\s+)(para\s+)?(hoy|(esta\s+)?semana|todo|atrasado|atrasados)$/i);
  if(w){ mode=/hoy/i.test(w[3])?'hoy':/semana/i.test(w[3])?'semana':'todo'; name=name.slice(0,w.index).trim(); }
  let u=store.person(me);
  if(name){ const m=chMatchPeople(name,store.activeStaff());
    if(!m.length) return 'No encuentro a «'+chEsc(name)+'» en el equipo.';
    if(m.length>1) return 'Hay varias personas: '+m.map(x=>chEsc(x.name)).join(', ')+'. Escribe el nombre más completo.';
    u=m[0]; }
  const other=u.id!==me;
  if(other&&!dir&&!pm) return 'Solo un PM (en sus proyectos) o Dirección puede ver los pendientes de otra persona.';
  if(!mode) return '<b>¿De cuándo quieres los pendientes de '+chEsc(other?u.name:'ti')+'?</b><div class="ch-chips">'+Object.entries(chRangos).map(([k,v])=>'<button data-a="prange" data-id="'+u.id+'|'+k+'">'+v+'</button>').join('')+'</div>';
  return chPendRes(u.id,mode);
}
const chRangos={hoy:'Hoy',todo:'Atrasados + hoy',semana:'Esta semana',fechas:'Elegir fechas'};
function chPendRes(uid,mode,desde,hasta){
  const me=chMe(), dir=isDireccion(), u=store.person(uid), other=uid!==me;
  if(other&&!dir&&role!=='pm') return 'Solo un PM (en sus proyectos) o Dirección puede ver los pendientes de otra persona.';
  const ve=pid=>{ if(!other||dir) return true; const p=store.project(pid); return !!p&&(p.pmIds||[]).includes(me); };
  const acts=[];
  store.d.tasks.forEach(t=>{ if(!ve(t.projectId)) return; const p=store.project(t.projectId); const subs=t.subtasks||[];
    subs.forEach(s=>{ if(s.done||s.isSeries||subs.some(x=>x.parentId===s.id)) return; if(!(s.personId===u.id||(s.team||[]).includes(u.id))) return; if(projVoid(t.projectId,s.date)) return;
      acts.push({date:s.date||'',time:s.time||'',name:s.name,proj:(p&&p.name)||'',tid:t.id,sid:s.id}); }); });
  const mins=[];
  mnAllPuntos().forEach(g=>{ const lk=g.head&&g.head.link; const t=(lk&&store.task(lk.tid))||g.t; if(!ve(t.projectId)) return; const p=store.project(t.projectId);
    g.items.forEach(l=>{ if(!l.done&&l.resp===u.id&&!projVoid(t.projectId,l.date)) mins.push({txt:l.txt,date:l.date||'',proj:(p&&p.name)||'',cid:p&&p.clientId,cname:((p&&store.client(p.clientId))||{}).name||'Sin empresa'}); }); });
  const citas=[]; store.d.tasks.forEach(t=>{ const p=store.project(t.projectId); if(!p) return; (t.subtasks||[]).forEach(s=>{ if(s.done||s.isSeries||!s.date) return; if(!(s.personId===u.id||(s.team||[]).includes(u.id))) return; if(citaKind(s)||(subHasCita(s)&&s.time)) citas.push({cid:p.clientId,date:s.date,time:s.time||'',name:s.name}); }); });
  const td=todayISO();
  const from=mode==='fechas'?desde:td, to=mode==='semana'?addDaysISO(mondayOf(td),6):mode==='fechas'?hasta:td;
  acts.sort((x,y)=>String(x.date+(x.time||'99')).localeCompare(String(y.date+(y.time||'99'))));
  const b=chWeekBuckets(acts,from,to);
  const lim=(l,f)=>l.slice(0,15).map(f).join('')+(l.length>15?'<div class="ch-pi">… y '+(l.length-15)+' más</div>':'');
  const act=x=>'<div class="ch-pi">'+(x.date?'<b>'+chEsc(dLabel(x.date))+(x.time?' '+x.time:'')+'</b> · ':'')+chEsc(x.name)+(x.proj?' <small>'+chEsc(x.proj)+'</small>':'')+' <button data-a="opensub" data-id="'+x.tid+'|'+x.sid+'" aria-label="Ver en la tarea">🔗</button></div>';
  const min=x=>'<div class="ch-pi">☐ '+chEsc(x.txt)+(x.proj?' <small>'+chEsc(x.proj)+'</small>':'')+'</div>';
  const sec=(t,l,f)=>chFold(t,l,f,!/Vencido|Sin fecha/.test(t),15);
  const titulo={hoy:'hoy',todo:'atrasados y hoy',semana:'hoy al '+dLabel(to),fechas:'del '+dLabel(from)+' al '+dLabel(to)}[mode];
  const todo=mode==='todo', conAtraso=todo||mode==='semana';
  const ms=todo?mins:mins.filter(x=>x.date&&x.date>=from&&x.date<=to), otros=mins.length-ms.length;
  let h='<b>Pendientes de '+chEsc(other?u.name:'ti')+'</b> · '+chEsc(titulo)+(other&&!dir?'<br><small>Solo en proyectos donde eres PM.</small>':'');
  const cuerpo=sec(mode==='hoy'||todo?'📅 Hoy':'📅 Programado',b.week,act)+(conAtraso?sec('⚠️ Vencido',b.late,act):'')+chMinFold(ms,citas,td)+(todo?sec('Sin fecha',b.nodate,act):'');
  h+=cuerpo||'<br>No tiene nada pendiente en ese periodo. 🎉';
  const extra=[]; if(!conAtraso&&mode==='hoy'&&b.late.length) extra.push(b.late.length+' vencida(s)'); if(otros) extra.push(otros+' pendiente(s) de minuta sin fecha en ese periodo');
  if(extra.length) h+='<div class="ch-pi"><small>Además: '+extra.join(' y ')+'. Toca «Atrasados + hoy» para verlos.</small></div>';
  return h+'<div class="ch-chips">'+Object.entries(chRangos).map(([k,v])=>'<button data-a="prange" data-id="'+uid+'|'+k+'"'+(k===mode?' class="on"':'')+'>'+v+'</button>').join('')+'</div>';
}
/* Minuta agrupada por empresa: con su próxima cita, o el aviso de que no hay cita agendada */
function chMinFold(ms,citas,td){
  if(!ms.length) return '';
  const body=chGroupMins(ms,citas,td).map(g=>'<div class="ch-pg"><b>'+chEsc(g.cname||'Sin empresa')+'</b> <small>'+(g.next?'· próxima cita '+chEsc(dLabel(g.next.date))+(g.next.time?' '+g.next.time:''):'· ⚠️ sin cita agendada')+'</small></div>'+g.items.slice(0,10).map(x=>'<div class="ch-pi">☐ '+chEsc(x.txt)+(x.date?' <small>'+chEsc(dLabel(x.date))+'</small>':'')+'</div>').join('')+(g.items.length>10?'<div class="ch-pi">… y '+(g.items.length-10)+' más</div>':'')).join('');
  return '<details class="ch-fold" data-sk="☐ De minuta" open><summary>☐ De minuta ('+ms.length+')</summary>'+body+'</details>';
}
/* «Elegir fechas»: el formulario guarda lo escrito para que no se borre al refrescar */
function chRangeForm(r){ return '<b>¿De qué día a qué día?</b><div class="ch-range"><label>Desde<input type="date" data-r="'+r.id+'|from" value="'+chEsc(r.from)+'"></label><label>Hasta<input type="date" data-r="'+r.id+'|to" value="'+chEsc(r.to)+'"></label></div><div class="ch-chips"><button data-a="pver" data-id="'+r.id+'" class="on">Ver</button></div>'+(r.err?'<div class="ch-warn">'+chEsc(r.err)+'</div>':''); }
function chPickRange(v){
  const [uid,mode]=String(v).split('|'); const ts=new Date().toISOString(), id='r'+Date.now(); const cmd=(chRangos[mode]||'')+' · '+chNom(uid);
  if(mode==='fechas') chS.replies.push({id,ts,cmd,pick:uid,from:todayISO(),to:todayISO()});
  else chS.replies.push({id,ts,cmd,html:chPendRes(uid,mode)});
  chRenderLog(true);
}
function chShowRange(rid){
  const r=chS.replies.find(x=>x.id===rid); if(!r) return;
  if(!r.from||!r.to||r.from>r.to){ r.err='Pon las dos fechas, la primera antes que la segunda.'; return chRenderLog(); }
  r.html=chPendRes(r.pick,'fechas',r.from,r.to); r.pick=''; chRenderLog(true);
}
/* [ARYA · REPORTES] /midia, /ayer y /equipo: las mismas reglas que Arya usa en Supabase (se lee su archivo), sin IA */
let chAryaMod=null;
async function chAryaReportes(){
  if(!chAryaMod){
    const r=await fetch('supabase/functions/arya/index.ts'); if(!r.ok) throw new Error('no se pudo cargar Arya');
    const env={SUPABASE_URL,SUPABASE_SERVICE_ROLE_KEY:SUPABASE_KEY};   // la llave pública del portal; sin clave de IA
    chAryaMod=new Function('Deno',(await r.text())+'\nreturn {gestor,textoDia,textoEquipo,textoHoyEquipo,iso};')({env:{get:k=>env[k]},serve(){}});
  }
  return chAryaMod;
}
async function chAryaCmd(cmd){
  const rep={id:'r'+Date.now()+cmd,ts:new Date().toISOString(),cmd,html:'Calculando…'}; chS.replies.push(rep);
  const pinta=()=>{ chRenderLog(true); if(typeof mvLog==='function') mvLog(true); };   // en el celular el chat se pinta aparte
  if(cmd!=='/midia'&&!isDireccion()){ rep.html='Solo Dirección puede ver al equipo.'; return pinta(); }
  pinta();
  try{
    const A=await chAryaReportes(), g=await A.gestor(), ahora=new Date();
    const t=cmd==='/ayer'?A.textoEquipo(g,ahora):cmd==='/equipo'?A.textoHoyEquipo(g,A.iso(ahora)):await A.textoDia(g,chMe(),A.iso(ahora),false);
    rep.html=chEsc(t).replace(/\n/g,'<br>');
  }catch(e){ console.warn(e); rep.html='No pude leer el gestor. Intenta otra vez.'; }
  pinta();
}
/* [/ARYA · REPORTES] */
function chCommand(txt){
  const cmd=txt.trim().split(/\s+/)[0].toLowerCase(); const ts=new Date().toISOString(); let body='';
  if(cmd==='/midia'||cmd==='/ayer'||cmd==='/equipo'){ chAryaCmd(cmd); return; }
  if(cmd==='/now'){ const r=chNow(chNowItems(),Date.now()); body=r.empty?'<b>/now</b><br>Hoy no tienes actividades con hora. Día libre para lo importante.':'<b>/now</b> · '+chHora(ts)+'<br>'+r.lines.map(x=>({prev:'⏮ ',cur:'▶️ ',next:'⏭ ',gap:'☕ ',later:'· '}[x.k]||'')+chEsc(x.text)).join('<br>'); }
  else if(cmd==='/daily'||cmd==='/bt') body=chBriefCmd(cmd);
  else if(cmd==='/encargos') body=chEncargosCmd();
  else if(cmd==='/pendientes') body=chPendientes(txt.trim().slice(cmd.length).trim());
  else body='No conozco ese comando. Tengo: <b>/daily</b>, <b>/bt</b>, <b>/now</b>, <b>/pendientes nombre</b>, <b>/encargos</b>, <b>/midia</b>, <b>/ayer</b> y <b>/equipo</b>.';
  chS.replies.push({id:'r'+Date.now(),ts,cmd:txt.trim(),html:body});
}
/* ---------------- Grupos: crear, miembros, quién lo leyó ---------------- */
function chPerson(id,cls){ const u=store.person(id)||{}; return '<span class="'+(cls||'')+'">'+avatar(u,true)+'<span>'+chEsc((u.name||'—').split(' ')[0])+'</span></span>'; }
function chRenderG(){
  const o=chById('ch-gov'); if(!o) return; const f=chS.gf; if(!f){ o.hidden=true; return; }
  const g=f.gid?chGrp(f.gid):null; const keep=o.querySelector('.ch-pgrid'); const top=keep?keep.scrollTop:0; let h='';
  const head=t=>'<div class="ch-ph"><b>'+t+'</b><button data-a="gclose">'+(f.mode==='info'||f.mode==='readers'?'Cerrar':'Cancelar')+'</button></div>';
  const err=f.err?'<div class="ch-warn">'+chEsc(f.err)+'</div>':'';
  const grid=ids=>'<div class="ch-pgrid">'+ids.map(id=>{ const u=store.person(id)||{}; const on=f.sel.includes(id); return '<button class="ch-pp'+(on?' on':'')+'" data-a="gtog" data-id="'+id+'">'+avatar(u,true)+'<span>'+chEsc((u.name||'—').split(' ')[0])+'</span>'+(on?'<i>✓</i>':'')+'</button>'; }).join('')+'</div>';
  if(f.mode==='new'){
    h=head('Nuevo grupo')+'<input class="ch-gname" data-f="gn" placeholder="Nombre del grupo" value="'+chEsc(f.nombre||'')+'" maxlength="40"><div class="ch-row"><button class="ch-pickbtn" data-a="gphoto">'+(f.foto?'✓ Foto lista':'📷 Foto (opcional)')+'</button><button class="ch-pickbtn" data-a="gall">Todos</button></div>'+grid(chPeople().map(u=>u.id))+err+'<div class="ch-hint" style="text-align:center">'+f.sel.length+' elegida(s) · tú entras automático</div><button class="ch-go ch-big" data-a="gcreate">Crear grupo</button>';
  }else if(f.mode==='add'){
    const rest=store.activeStaff().map(u=>u.id).filter(id=>!g.miembros.includes(id));
    h=head('Agregar personas')+(rest.length?grid(rest)+err+'<button class="ch-go ch-big" data-a="gadd">Agregar</button>':'<div class="ch-hint">Ya están todos en el grupo.</div>');
  }else if(f.mode==='info'){
    const mine=chIsAdmin(g), adm=chAdmins(g).map(chNom).join(', ');
    h=head(chEsc(g.nombre))+'<div class="ch-hint">'+g.miembros.length+' miembros · administra: <b>'+chEsc(adm)+'</b>. Quien entra ve todo el historial.</div><div class="ch-mlist">'+g.miembros.map(id=>'<div class="ch-mrow">'+chPerson(id)+(chAdmins(g).includes(id)?'<small>administra</small>':'')+'</div>').join('')+'</div>'+(mine?'<button class="ch-go ch-big" data-a="gaddopen">＋ Agregar personas</button>':'<div class="ch-hint">Solo quien administra el grupo agrega personas y lo respalda.</div>')+(isDireccion()?'<button class="ch-pickbtn" data-a="gadmin">👤 Cambiar administrador</button>':'')+(mine&&!chCierra(g)?'<button class="ch-danger" data-a="gdel">'+(f.sure?'Sí, cerrar el grupo':'🗑 Cerrar grupo')+'</button>'+(f.sure?'<div class="ch-hint">Todos tendrán 48 horas para respaldar y luego el grupo deja de verse. Podrás cancelar el cierre en ese tiempo.</div>':''):'');
  }else if(f.mode==='admin'){
    const cur=chAdmins(g); const pms=store.activeStaff().filter(u=>(u.perm||'colab')==='pm'&&!cur.includes(u.id));
    h=head('Nuevo administrador')+'<div class="ch-hint">Solo Project Managers. Quien administra respalda, cierra el grupo y agrega personas.</div>'+(pms.length?'<div class="ch-mlist">'+pms.map(u=>'<button class="ch-mrow ch-mbtn'+(f.sel[0]===u.id?' on':'')+'" data-a="gtog1" data-id="'+u.id+'">'+chPerson(u.id)+(f.sel[0]===u.id?'<small>✓ elegido</small>':'')+'</button>').join('')+'</div>'+err+'<button class="ch-go ch-big" data-a="gadminok">Asignar</button>':'<div class="ch-hint">No hay otro Project Manager activo.</div>');
  }else if(f.mode==='readers'){
    const m=chS.msgs.find(x=>x.id===f.mid)||{}; const r=chGroupRead(m,chMembers(m.para));
    h=head('¿Quién lo leyó?')+'<div class="ch-mlist">'+r.read.map(id=>'<div class="ch-mrow">'+chPerson(id)+'<small class="ch-read">✓✓ '+chHora((m.leidos||{})[id])+'</small></div>').join('')+r.pending.map(id=>'<div class="ch-mrow">'+chPerson(id)+'<small>sin leer</small></div>').join('')+'</div>';
  }
  o.innerHTML=h; o.hidden=false; const gg=o.querySelector('.ch-pgrid'); if(gg) gg.scrollTop=top;
}
/* ---------------- Aprobar, corregir, eliminar ---------------- */
async function chApprove(){
  const d=chS.draft; if(!d||chS.busy) return;
  if(d.plain&&d.msg&&!d.item){ if(!d.t.trim()){ d.err='Escribe el texto.'; return chRenderLog(); } chS.busy=true; try{ if(d.t!==d.msg.texto&&!await chPatchMsg(d.msg.id,{texto:d.t,editado:true})) return; chS.draft=null; } finally{ chS.busy=false; } return chRenderAll(); }
  if(d.plain){ if(!d.t.trim()){ d.err='Escribe el texto.'; return chRenderLog(); } chS.busy=true; try{ const ok=await chSaveItem(Object.assign({},d.item,{texto:d.t,editado:d.item.tipo!=='captura'})); if(ok){ chS.draft=null; } else return; } finally{ chS.busy=false; } return chRenderAll(); }
  const err=(d.k==='act'&&d.a==='__newt'&&(!(d.tn||'').trim()?'Escribe el nombre de la nueva tarea.':!d.fr||!d.et?'Elige frente y etapa para la nueva tarea.':''))||chValidate(d,chCtx(d))||(d.k==='act'&&d.r==='__all'?'La actividad se asigna a una sola persona.':''); if(err){ d.err=err; return chRenderLog(); }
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
      else if(d.k==='palo'){ row.tipo='palomeo'; row.cliente_id=d.c; row.proyecto_id=d.p;
        if(d.r==='__all'&&d.msg&&chIsGroup(d.msg.para)){ const mem=chMembers(d.msg.para); row.responsable=mem[0]; row.texto=d.t; row.editado=false; for(const m of mem.slice(1)){ if(!await chSaveItem(Object.assign({},row,{id:uidf('ci_'),responsable:m}))) return; } }
        else row.responsable=d.r||me; }
      else{
        let ntask=false; if(d.a==='__newt'){ const pr=store.project(d.p), et=store.etapasOf(d.p).find(e=>e.id===d.et); const nt=store.addTask({projectId:d.p,frenteId:d.fr,name:d.tn.trim(),subtitle:(store.client(pr.clientId)||{}).name||'',description:'',tags:[],workLink:'',deliverables:[],responsibleId:d.r||me,status:'to-do',dueDate:(et&&et.end)||d.d,viaticos:0,subtasks:[]}); logEvent(nt.id,'Creó la tarea «'+nt.name.slice(0,80)+'» desde el chat con Arya'); d.a=nt.id; ntask=true; }
        
        const st={name:d.t,personId:d.r||me,date:d.d,time:d.hr||'',durMin:null,invitados:[]}; if(d.s) st.parentId=d.s;
        store.addSubtask(d.a,st); logEvent(d.a,'Creó la actividad «'+st.name.slice(0,80)+'» desde el chat con Arya');
        row.tipo='actividad'; row.cliente_id=d.c; row.proyecto_id=d.p; row.responsable=d.r||me; row.ref={tid:d.a,sid:st.id}; if(ntask) row.ref.ntask=true;
      }
    }
    row.texto=d.t; row.editado=!!old&&old.tipo!=='captura';
    if(!await chSaveItem(row)) return;
    chS.draft=null; chS.sure=false; shareToast(d.k==='act'?'Actividad creada en la tarea.':d.k==='palo'?'Palomeo en tu Minuta general.':d.k==='msg'?'Enviado y anotado.':'Nota guardada.');
  } finally { chS.busy=false; }
  chRenderAll();
}
/* «Sin clasificar»: la nota se queda como mensaje y deja de pedir clasificación */
const chLibreOk=d=>!!(d&&d.item&&d.item.tipo==='captura'&&!d.msg);
async function chLibre(d){
  if(!chLibreOk(d)||chS.busy) return false; const t=(d.t||'').trim()||d.item.texto;
  chS.busy=true; try{ return await chSaveItem(Object.assign({},d.item,{texto:t,ref:Object.assign({},d.item.ref||{},{libre:true})})); } finally{ chS.busy=false; }
}
async function chDeleteDraft(){
  const d=chS.draft; if(!d||(!d.item&&!d.msg)) return; if(!chS.sure){ chS.sure=true; return chRenderLog(); }
  if(!d.item){ chS.busy=true; try{ if(!await chPatchMsg(d.msg.id,{eliminado:true,texto:'',adjuntos:[]})) return; chS.draft=null; chS.sure=false; } finally{ chS.busy=false; } return chRenderAll(); }
  chS.busy=true; try{
    const old=d.item; if(old.tipo==='mensaje'){ for(const id of chMids(old)){ const m=chS.msgs.find(x=>x.id===id); if(m&&!await chPatchMsg(m.id,{eliminado:true,texto:'',adjuntos:[]})) return; } }
    if(!await chDelItem(old.id)) return; chS.draft=null; chS.sure=false;
  } finally { chS.busy=false; }
  chRenderAll();
}
/* Íconos de la caja de escribir (líneas, del color del portal) */
const CH_IC={
  clip:'<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21.4 11.1l-9.2 9.2a6 6 0 0 1-8.5-8.5l9.2-9.2a4 4 0 0 1 5.7 5.7l-9.2 9.2a2 2 0 0 1-2.8-2.8l8.5-8.5"/></svg>',
  mic:'<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 10a7 7 0 0 0 14 0"/><path d="M12 17v4"/><path d="M8 21h8"/></svg>',
  stop:'<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor"/></svg>'};
/* Dictar en la computadora: lo que dices se escribe en la caja; tú decides cuándo enviar */
let chRec=null;
function chMicStop(){ if(chRec){ const r=chRec; chRec=null; try{ r.stop(); }catch(e){} } const b=chById('ch-mic'); if(b){ b.classList.remove('on'); b.innerHTML=CH_IC.mic; b.title='Dictar con la voz'; } }
function chMic(){
  if(chRec) return chMicStop();
  const SR=window.SpeechRecognition||window.webkitSpeechRecognition;
  if(!SR){ shareToast('Este navegador no dicta. Usa Chrome, o el dictado de la Mac: tecla 🌐/fn dos veces.'); return; }
  const t=chById('ch-txt'); if(!t) return;
  const r=new SR(); r.lang='es-MX'; r.continuous=true; r.interimResults=true;
  const base=t.value&&!/\s$/.test(t.value)?t.value+' ':t.value; let fin='';
  r.onresult=e=>{ let tmp=''; for(let i=e.resultIndex;i<e.results.length;i++){ const x=e.results[i]; if(x.isFinal) fin+=x[0].transcript+' '; else tmp+=x[0].transcript; } t.value=base+fin+tmp; chGrow(); };
  r.onerror=e=>{ if(e.error==='not-allowed'||e.error==='service-not-allowed') shareToast('Da permiso al micrófono (candado junto a la dirección) y vuelve a intentar.'); else if(e.error!=='no-speech'&&e.error!=='aborted') shareToast('Se cortó el dictado. Toca 🎤 otra vez.'); };
  r.onend=()=>{ if(chRec===r) chMicStop(); };
  try{ r.start(); }catch(e){ shareToast('No se pudo iniciar el dictado.'); return; }
  chRec=r; const b=chById('ch-mic'); if(b){ b.classList.add('on'); b.innerHTML=CH_IC.stop; b.title='Terminar de dictar'; } t.focus();
}
async function chSend(){
  chMicStop();
  const t=chById('ch-txt'), txt=t.value.trim(); if((!txt&&!chS.att.length)||chS.busy||chS.cur==='new') return;
  if(chS.up){ shareToast('Espera un momento, todavía se están subiendo los archivos.'); return; }
  chS.busy=true; try{
    if(chS.cur==='arya'&&txt.startsWith('/')){ chCommand(txt); t.value=''; chGrow(); chS.att=[]; chS.busy=false; chRenderAll(); return; }
    if(chS.cur==='arya'){ if(!txt) return; const row={id:uidf('ci_'),user_id:chMe(),creado_por:chMe(),tipo:'captura',origen:'arya',texto:txt,ts:new Date().toISOString(),hecho:false,editado:false}; if(!await chSaveItem(row)) return; }
    else{ const m=await chSendMsg(chS.cur,txt,chS.att.slice(),null); if(!m) return; }
    t.value=''; chGrow(); chS.att=[];
  } finally { chS.busy=false; }
  chRenderAll(); const L=chById('ch-log'); if(L) L.scrollTop=L.scrollHeight;
}
function chGrow(){ const t=chById('ch-txt'); if(!t) return; t.style.height='84px'; t.style.height=Math.min(Math.max(t.scrollHeight+2,84),180)+'px'; t.style.overflowY=t.scrollHeight+2>180?'auto':'hidden'; }
/* Sube uno o varios archivos, en el orden en que se eligieron.
   Si mientras suben se envía o cancela, chS.att cambia y lo que falte ya no se agrega. */
async function chAttach(files){
  const list=chS.att, todos=Array.from(files||[]); if(!todos.length) return;
  const ok=todos.filter(f=>f.size<=8*1024*1024), pesados=todos.filter(f=>f.size>8*1024*1024), fallo=[];
  if(pesados.length) shareToast('No se adjuntó (pesa más de 8 MB): '+pesados.map(f=>f.name).join(', '));
  if(!ok.length) return;
  if(ok.length>1) shareToast('Subiendo '+ok.length+' archivos…');
  chS.up=(chS.up||0)+1;
  try{ for(const file of ok){
    if(list!==chS.att) break;
    try{ const ext=(file.name.split('.').pop()||'bin').toLowerCase().slice(0,8); const u=await dbUploadFile(file,'chat',ext,file.type); list.push({n:file.name,u}); if(list===chS.att) chRenderAtt(); }
    catch(e){ fallo.push(file.name); }
  } } finally { chS.up--; }
  if(fallo.length) shareToast('No se pudo subir: '+fallo.join(', '));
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
  else if(a==='mic') chMic();
  else if(a==='rmatt'){ chS.att.splice(+id,1); chRenderAtt(); }
  else if(a==='send') chSend();
  else if(a==='slash') chCmdPick(+id);
  else if(a==='cancel'){ chMicStop(); chById('ch-txt').value=''; chGrow(); chS.att=[]; chS.draft=null; chS.sure=false; chRenderAll(); }
  else if(a==='next'){ const x=chS.items.filter(i=>chPorClasificar(i)&&i.origen==='arya').sort((p,q)=>String(p.ts).localeCompare(String(q.ts)))[0]; if(x){ chS.draft=chDraft(chAuto(x.texto,{item:x})); chRenderAll(); } }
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
  else if(a==='gnew'){ chS.gf={mode:'new',nombre:'',foto:'',sel:[],err:''}; chRenderG(); }
  else if(a==='gmem'){ chS.gf={mode:'info',gid:chS.cur,sel:[],err:'',sure:false}; chRenderG(); }
  else if(a==='gaddopen'){ chS.gf={mode:'add',gid:chS.gf.gid,sel:[],err:''}; chRenderG(); }
  else if(a==='readers'){ chS.gf={mode:'readers',mid:id,sel:[],err:''}; chRenderG(); }
  else if(a==='gclose'){ chS.gf=null; chRenderG(); }
  else if(a==='gtog'){ const f=chS.gf, l=new Set(f.sel); l.has(id)?l.delete(id):l.add(id); f.sel=[...l]; f.err=''; chRenderG(); }
  else if(a==='gall'){ const f=chS.gf, ppl=chPeople().map(u=>u.id); f.sel=ppl.every(x=>f.sel.includes(x))?[]:ppl; chRenderG(); }
  else if(a==='gphoto') chById('ch-gfile').click();
  else if(a==='gcreate') chCreateGroup();
  else if(a==='gdel') chDeleteGroup();
  else if(a==='gadmin'){ chS.gf={mode:'admin',gid:chS.gf.gid,sel:[],err:''}; chRenderG(); }
  else if(a==='gtog1'){ chS.gf.sel=[id]; chS.gf.err=''; chRenderG(); }
  else if(a==='gadminok') chSetAdmin();
  else if(a==='backup') chBackup();
  else if(a==='prange') chPickRange(id);
  else if(a==='pver') chShowRange(id);
  else if(a==='opensub'){ const [tid,sid]=String(id).split('|'); chS.open=false; chRenderAll(); if(typeof openTaskHi==='function'&&sid) openTaskHi(tid,[sid]); else if(typeof openTask==='function') openTask(tid); }
  else if(a==='gundo') chUndoClose();
  else if(a==='gadd') chAddMembers();
  else if(a==='kind'){ chS.draft.k=id; chS.draft.err=''; chRenderLog(); }
  else if(a==='libre'){ if(await chLibre(chS.draft)){ chS.draft=null; chS.sure=false; chRenderAll(); } }
  else if(a==='dok') chApprove();
  else if(a==='dno'){ chS.draft=null; chS.sure=false; chRenderAll(); }
  else if(a==='del') chDeleteDraft();
  else if(a==='tick'){ const x=chS.items.find(i=>i.id===id); if(x){ const v=b.checked; if(!await chSaveItem(Object.assign({},x,{hecho:v}))){ b.checked=!v; } else{ chMinBar(); if(v&&chHideDone()) setTimeout(()=>{ if(chS.view==='min') chRenderLog(); },700); } } }
  else if(a==='minnotas'){ try{ localStorage.setItem(chNotasKey(),id); }catch(e){} chRenderLog(); }
  else if(a==='mindone'){ try{ localStorage.setItem(chHideKey(),chHideDone()?'0':'1'); }catch(e){} chRenderLog(); }
});
document.addEventListener('change',e=>{
  const t=e.target; if(chS.draft&&t.closest&&t.closest('#ch-root')&&(t.dataset.all||t.dataset.to)){ const d=chS.draft;
    if(t.dataset.all) d.tos=t.checked?chPeople().map(u=>u.id):[]; else { const l=new Set(chRecipients(d)); t.checked?l.add(t.dataset.to):l.delete(t.dataset.to); d.tos=[...l]; }
    d.err=''; chRenderLog(); return; }
  if(e.target.id==='ch-gfile'){ const fl=e.target.files[0]; e.target.value=''; if(fl&&chS.gf){ (async()=>{ try{ const ext=(fl.name.split('.').pop()||'jpg').toLowerCase().slice(0,5); chS.gf.foto=await dbUploadFile(fl,'chat-grupos',ext,fl.type); }catch(er){ shareToast('No se pudo subir la foto.'); } chRenderG(); })(); } return; }
  if(e.target.id==='ch-file'){ chAttach(Array.from(e.target.files)); e.target.value=''; return; }
  const k=e.target.dataset&&e.target.dataset.f; if(!k||!chS.draft||!e.target.closest('#ch-root')||k==='t') return;
  const d=chS.draft; d[k]=e.target.value; d.err='';
  if(k==='hr') return;   // sin redibujar: se perdería el cursor a media hora
  if(k==='c'){ d.p=''; d.a=''; d.s=''; } if(k==='p'){ d.a=''; d.s=''; } if(k==='a') d.s='';
  chRenderLog();
});
document.addEventListener('input',e=>{ if(e.target.dataset&&e.target.dataset.r){ const [rid,k]=e.target.dataset.r.split('|'); const r=chS.replies.find(x=>x.id===rid); if(r){ r[k]=e.target.value; r.err=''; } return; } if(e.target.dataset&&['sn','tn'].includes(e.target.dataset.f)&&chS.draft){ chS.draft[e.target.dataset.f]=e.target.value; return; } if(e.target.dataset&&e.target.dataset.f==='gn'&&chS.gf){ chS.gf.nombre=e.target.value; return; } if(e.target.id==='ch-txt'){ chGrow(); chCmdMenu(); } else if(e.target.dataset&&e.target.dataset.f==='t'&&chS.draft&&e.target.closest('#ch-root')) chS.draft.t=e.target.value; });
document.addEventListener('keydown',e=>{
  if(!session) return;
  if(e.key==='F7'){ e.preventDefault(); chToggle(); return; }
  if(e.key==='F9'){ e.preventDefault(); if(typeof toggleNotif==='function') toggleNotif(); return; }
  if(e.key==='Escape'&&chS.gf){ chS.gf=null; chRenderG(); return; }
  if(e.key==='Escape'&&chS.open&&!e.defaultPrevented&&!(e.target.id==='ch-txt'&&chCmdList.length)&&!document.querySelector('.modal.active')){ chToggle(false); return; }
  if(e.target.id==='ch-txt'&&chCmdList.length&&!e.isComposing){
    if(e.key==='ArrowDown'||e.key==='ArrowUp'){ e.preventDefault(); chCmdSel=(chCmdSel+(e.key==='ArrowDown'?1:chCmdList.length-1))%chCmdList.length; chCmdMenu(true); return; }
    if((e.key==='Enter'&&!e.shiftKey)||e.key==='Tab'){ e.preventDefault(); chCmdPick(chCmdSel); return; }
    if(e.key==='Escape'){ e.preventDefault(); chCmdList=[]; chById('ch-cmds').hidden=true; return; }
  }
  if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing&&e.target.id==='ch-txt'){ e.preventDefault(); chSend(); }
});
