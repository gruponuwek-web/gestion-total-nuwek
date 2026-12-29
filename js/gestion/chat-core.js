// ============================================================
//  Chat interno con Arya (F7) — lógica pura (sin pantalla ni base de datos).
//  Se prueba con:  node --test tests/chat-core.test.js
// ============================================================
function chEsc(s){ return String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }

/* Texto de usuario → HTML seguro: escapa todo, activa ligas (sin el signo final) y respeta los saltos de renglón. */
function chLive(s){
  const raw=String(s==null?'':s); const re=/https?:\/\/[^\s<>"']+/g; let out='', last=0, m;
  while((m=re.exec(raw))){
    let url=m[0], tail=''; const t=url.match(/[.,;:!?)\]]+$/); if(t){ tail=t[0]; url=url.slice(0,-tail.length); }
    out+=chEsc(raw.slice(last,m.index))+'<a href="'+chEsc(url)+'" target="_blank" rel="noopener">'+chEsc(url)+'</a>'+chEsc(tail);
    last=m.index+m[0].length;
  }
  return (out+chEsc(raw.slice(last))).replace(/\n/g,'<br>');
}

/* Primera propuesta de Arya (reglas simples, sin IA): 'msg' | 'act' | 'palo' | 'nota'. */
function chGuess(t){
  const s=' '+String(t||'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase()+' ';
  if(/\s(dile|digale|comenta|comentale|comentarle|avisa|avisale|avisarle|pregunta|preguntale|preguntarle|manda a|mandale a|mandale)\s/.test(s)) return 'msg';
  if(/\b(lunes|martes|miercoles|jueves|viernes|sabado|domingo|manana|hoy|entregar|agendar|enviar|mandar)\b|\d{1,2} de /.test(s)) return 'act';
  if(/\b(pendiente|pendientes|recordar|revisar|falta|hacer|checar|confirmar)\b/.test(s)) return 'palo';
  return 'nota';
}

/* Sugerencia por nombre: busca en el texto un cliente y un proyecto (sin acentos ni mayúsculas).
   clients=[{id,name}], projects=[{id,name,clientId}] → {c,p} con '' donde no encuentra. */
function chNorm(s){ return ' '+String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9ñ]+/g,' ').trim()+' '; }
function chSuggest(text,clients,projects){
  const t=chNorm(text), has=n=>{ const k=chNorm(n); return k.trim().length>=3&&t.includes(k); };
  const best=l=>l.sort((a,b)=>b.name.length-a.name.length)[0];
  const pc=best((clients||[]).filter(c=>has(c.name)));
  const pool=(projects||[]).filter(p=>!pc||p.clientId===pc.id);
  const pp=best(pool.filter(p=>has(p.name)));
  const c=pc?pc.id:(pp?pp.clientId:'');
  return {c:c||'',p:pp?pp.id:''};
}

/* /now: dónde vas en el día. items=[{start,end,name}] en milisegundos; now en milisegundos.
   Devuelve renglones {k:'prev'|'cur'|'gap'|'next'|'later', text} y empty si no hay nada hoy. */
function chNow(items,now,minGapMin){
  const hm=t=>chHora(new Date(t).toISOString()); const gapMin=(minGapMin==null?15:minGapMin)*60000;
  const l=(items||[]).filter(x=>x&&x.end>x.start).sort((a,b)=>a.start-b.start||a.end-b.end);
  if(!l.length) return {empty:true,lines:[]};
  const lines=[]; const cur=l.filter(x=>x.start<=now&&now<x.end);
  const prev=l.filter(x=>x.end<=now).sort((a,b)=>b.end-a.end)[0];
  const fut=l.filter(x=>x.start>now);
  if(prev&&!cur.length) lines.push({k:'prev',text:'Vienes de «'+prev.name+'» (terminó a las '+hm(prev.end)+')'});
  if(cur.length){ if(prev) lines.push({k:'prev',text:'Vienes de «'+prev.name+'» (terminó a las '+hm(prev.end)+')'}); lines.push({k:'cur',text:'Estás en «'+cur[0].name+'» hasta las '+hm(Math.max(...cur.map(x=>x.end)))}); }
  else if(fut.length){ const n=fut[0]; const mins=Math.round((n.start-now)/60000); lines.push({k:'gap',text:'Estás en receso: faltan '+mins+' min para «'+n.name+'» ('+hm(n.start)+')'}); }
  const busyEnd=cur.length?Math.max(...cur.map(x=>x.end)):now; let end=busyEnd;
  const nxt=fut.filter(x=>x.start>=busyEnd||!cur.length)[0]||fut[0];
  if(nxt){ lines.push({k:'next',text:'Sigue «'+nxt.name+'» a las '+hm(nxt.start)+(nxt.start>now?' (en '+Math.round((nxt.start-now)/60000)+' min)':'')}); }
  // recesos y lo que viene después
  let last=nxt?nxt.end:end; const rest=fut.filter(x=>x!==nxt).slice(0,4);
  rest.forEach(x=>{ if(x.start-last>=gapMin) lines.push({k:'gap',text:'Receso de '+hm(last)+' a '+hm(x.start)}); lines.push({k:'later',text:hm(x.start)+' «'+x.name+'»'}); last=Math.max(last,x.end); });
  if(!fut.length&&!cur.length) lines.push({k:'gap',text:'Ya no tienes más actividades con hora hoy'});
  return {empty:false,lines};
}

/* ZIP sin compresión (sin librerías). files=[{name,data:Uint8Array}] → Uint8Array. */
let _crcT=null;
function chCrc32(u8){ if(!_crcT){ _crcT=[]; for(let n=0;n<256;n++){ let c=n; for(let k=0;k<8;k++) c=c&1?0xEDB88320^(c>>>1):c>>>1; _crcT[n]=c>>>0; } } let c=0xFFFFFFFF; for(let i=0;i<u8.length;i++) c=_crcT[(c^u8[i])&0xFF]^(c>>>8); return (c^0xFFFFFFFF)>>>0; }
function chZip(files,when){
  const enc=new TextEncoder(); const d=when||new Date(); const dt=((d.getFullYear()-1980)<<9|(d.getMonth()+1)<<5|d.getDate())&0xFFFF, tm=(d.getHours()<<11|d.getMinutes()<<5|(d.getSeconds()>>1))&0xFFFF;
  const parts=[], cen=[]; let off=0;
  const u16=n=>[n&255,(n>>8)&255], u32=n=>[n&255,(n>>>8)&255,(n>>>16)&255,(n>>>24)&255];
  (files||[]).forEach(f=>{ const name=enc.encode(f.name), data=f.data, crc=chCrc32(data);
    const lh=new Uint8Array([...u32(0x04034b50),...u16(20),...u16(0x0800),...u16(0),...u16(tm),...u16(dt),...u32(crc),...u32(data.length),...u32(data.length),...u16(name.length),...u16(0)]);
    parts.push(lh,name,data);
    cen.push(new Uint8Array([...u32(0x02014b50),...u16(20),...u16(20),...u16(0x0800),...u16(0),...u16(tm),...u16(dt),...u32(crc),...u32(data.length),...u32(data.length),...u16(name.length),...u16(0),...u16(0),...u16(0),...u16(0),...u32(0),...u32(off)]),name);
    off+=lh.length+name.length+data.length; });
  const cdSize=cen.reduce((a,x)=>a+x.length,0);
  const end=new Uint8Array([...u32(0x06054b50),...u16(0),...u16(0),...u16((files||[]).length),...u16((files||[]).length),...u32(cdSize),...u32(off),...u16(0)]);
  const all=[...parts,...cen,end]; const out=new Uint8Array(all.reduce((a,x)=>a+x.length,0)); let o=0; all.forEach(x=>{ out.set(x,o); o+=x.length; }); return out;
}
/* Texto de respaldo de una conversación. msgs ordenados; nombre(id) → nombre legible. */
function chBackupText(titulo,msgs,nombre){
  const z=n=>String(n).padStart(2,'0'); const f=iso=>{ const d=new Date(iso); return isNaN(d)?'':d.getFullYear()+'-'+z(d.getMonth()+1)+'-'+z(d.getDate())+' '+z(d.getHours())+':'+z(d.getMinutes()); };
  let t='Respaldo de la conversación: '+titulo+'\r\n'+'='.repeat(40)+'\r\n';
  (msgs||[]).filter(m=>!m.eliminado).forEach(m=>{ t+='['+f(m.ts)+'] '+nombre(m.de)+': '+(m.texto||'')+(m.editado?' (editado)':'')+'\r\n'; (m.adjuntos||[]).forEach(a=>{ t+='    📎 '+(a.n||'archivo')+'\r\n'; }); });
  return t;
}

/* Destinatarios de un mensaje: lista (d.tos) o uno solo (d.to), sin repetidos. */
function chRecipients(d){ const l=Array.isArray(d.tos)?d.tos:(d.to?[d.to]:[]); return [...new Set(l.filter(Boolean))]; }

/* ctx = { canAssign, hasTasks, me }. Devuelve el aviso de lo que falta, o '' si todo está bien. */
function chValidate(d, ctx){
  ctx=ctx||{};
  if(!String(d.t||'').trim()) return 'Escribe el texto.';
  if(d.k==='msg') return chRecipients(d).length?'':'Elige a quién se lo envías.';
  if(d.k==='palo'||d.k==='act'){
    if(!(d.c&&d.p)) return 'Falta elegir cliente y proyecto.';
    if(d.k==='act'){
      if(ctx.hasTasks===false) return 'Ese proyecto no tiene tareas; crea una primero.';
      if(!d.a) return 'Falta elegir la tarea.';
      if(!d.d) return 'Falta la fecha de la actividad.';
    }
    if(d.r&&d.r!==ctx.me&&!ctx.canAssign) return 'Solo Project Manager o Dirección pueden asignar a otras personas.';
  }
  return '';
}

/* Palomeos agrupados: cliente (título) → proyecto (subtítulo), en el orden en que aparecen. */
function chGroupPalos(items){
  const out=[];
  (items||[]).forEach(x=>{
    let c=out.find(y=>y.cliente===x.cliente); if(!c){ c={cliente:x.cliente,proyectos:[]}; out.push(c); }
    let p=c.proyectos.find(y=>y.proyecto===x.proyecto); if(!p){ p={proyecto:x.proyecto,items:[]}; c.proyectos.push(p); }
    p.items.push(x);
  });
  return out;
}

function chHora(iso){ const d=new Date(iso); if(isNaN(d)) return ''; const z=n=>String(n).padStart(2,'0'); return z(d.getHours())+':'+z(d.getMinutes()); }
function chStatus(m){ return m&&m.leido_ts?('Leído '+chHora(m.leido_ts)):'Enviado'; }
function chMarkEdited(m,t){ return Object.assign({},m,{texto:t,editado:true}); }
function chMarkDeleted(m){ return Object.assign({},m,{eliminado:true,texto:'',adjuntos:[]}); }
function chIsGroup(id){ return /^g_/.test(String(id||'')); }
/* No leídos: directos (para=yo sin leido_ts) y de grupo (de otro, sin mi marca en leidos). */
function chUnread(msgs,me){ return (msgs||[]).filter(m=>{ if(m.eliminado) return false; if(chIsGroup(m.para)) return m.de!==me&&!(m.leidos&&m.leidos[me]); return m.para===me&&!m.leido_ts; }).length; }
/* Menú del «/»: los comandos y, después de /pendientes, las personas. run=false solo completa el texto. */
const chCmds=[['/daily','Mi día de hoy'],['/bt','Antes de mañana: qué me falta'],['/now','¿Dónde voy en mi día?'],['/pendientes','Lo que tiene alguien'],['/encargos','Lo que encargué y en qué va'],['/midia','Arya: tu día de hoy'],['/mañana','Arya: tu día de mañana'],['/equipo','Arya: reporte de ayer y a quién avisar']];
function chCmdSuggest(value,people,me){
  const v=String(value||''); if(v[0]!=='/'||v.includes('\n')) return [];
  const m=v.match(/^\/pendientes\s+(.*)$/i);
  if(m){ const q=m[1].trim(); const own=q?[]:[{text:'/pendientes',label:'Yo',desc:'mis pendientes',run:true}];
    return own.concat((q?chMatchPeople(q,people||[]):(people||[]).filter(u=>u.id!==me)).map(u=>({text:'/pendientes '+u.name,label:u.name,desc:'ver sus pendientes',run:true}))); }
  const low=v.trim().toLowerCase();
  return chCmds.filter(c=>c[0].startsWith(low)).map(c=>c[0]==='/pendientes'?{text:'/pendientes ',label:c[0],desc:c[1],run:false}:{text:c[0],label:c[0],desc:c[1],run:true});
}
/* Nota de Arya que espera clasificarse (las «sin clasificar» se quedan como mensaje y ya no cuentan) */
function chPorClasificar(x){ return !!x&&x.tipo==='captura'&&!(x.ref&&x.ref.libre); }
/* Encargo: lo que mandaste desde Arya a otra persona (palomeo, actividad o mensaje) y en qué va.
   state: enviado → visto → tiene (lo convirtió en palomeo/actividad) → hecho; borrado si la actividad ya no existe. */
function chEncargo(x,ctx){
  if(!x||x.user_id!==ctx.me) return null;
  const subDone=f=>{ const r=f.ref&&f.ref.tid?ctx.sub(f.ref.tid,f.ref.sid):null; return r?!!r.done:!!f.hecho; };
  if((x.tipo==='palomeo'||x.tipo==='actividad')&&x.responsable&&x.responsable!==ctx.me){
    if(x.tipo==='palomeo') return {who:[x.responsable],state:x.hecho?'hecho':'tiene',done:x.hecho?1:0,total:1,date:''};
    const r=x.ref&&x.ref.tid?ctx.sub(x.ref.tid,x.ref.sid):null;
    if(!r) return {who:[x.responsable],state:'borrado',done:0,total:1,date:''};
    return {who:[x.responsable],state:r.done?'hecho':'tiene',done:r.done?1:0,total:1,date:r.date||''};
  }
  if(x.tipo!=='mensaje') return null;
  const mids=(x.ref&&x.ref.mids)||(x.mensaje_id?[x.mensaje_id]:[]); if(!mids.length) return null;
  const st=mids.map(id=>{ const m=(ctx.msgs||[]).find(y=>y.id===id)||{}; const fs=(ctx.follow||[]).filter(f=>f.mensaje_id===id);
    const work=fs.filter(f=>f.tipo==='palomeo'||f.tipo==='actividad');
    return {who:m.para,s:work.length&&work.every(subDone)?'hecho':fs.length?'tiene':(m.leido_ts||Object.keys(m.leidos||{}).length)?'visto':'enviado'}; });
  const done=st.filter(z=>z.s==='hecho').length, has=k=>st.some(z=>z.s===k);
  return {who:st.map(z=>z.who).filter(Boolean),state:done===st.length?'hecho':has('tiene')||done?'tiene':has('visto')?'visto':'enviado',done,total:st.length,date:''};
}
/* La minuta de cada empresa se pega a la primera cita del día con ella; lo de empresas sin cita queda aparte. */
function chCitaMins(citas,mins){
  const used={}, have=new Set((citas||[]).map(c=>c.cid));
  return {citas:(citas||[]).map(c=>{ const first=!used[c.cid]; used[c.cid]=1; return Object.assign({},c,{mins:first?(mins||[]).filter(m=>m.cid===c.cid):[]}); }),
    rest:(mins||[]).filter(m=>!have.has(m.cid))};
}
/* Minuta agrupada por empresa con su próxima cita (desde hoy). Primero las que tienen cita, por fecha. */
function chGroupMins(mins,citas,today){
  const g={}; (mins||[]).forEach(m=>{ (g[m.cid]=g[m.cid]||{cid:m.cid,cname:m.cname,items:[],next:null}).items.push(m); });
  (citas||[]).forEach(c=>{ const x=g[c.cid]; if(!x||!c.date||c.date<today) return; const k=c.date+(c.time||'99'); if(!x.next||k<x.next.date+(x.next.time||'99')) x.next=c; });
  return Object.values(g).sort((a,b)=>a.next&&b.next?String(a.next.date+(a.next.time||'99')).localeCompare(b.next.date+(b.next.time||'99')):a.next?-1:b.next?1:String(a.cname).localeCompare(String(b.cname)));
}
/* Sección plegable de una respuesta de Arya: se abre o cierra tocando el título */
function chFold(title,list,f,open,max){
  if(!list.length) return ''; const n=max||20;
  return '<details class="ch-fold" data-sk="'+chEsc(title)+'"'+(open?' open':'')+'><summary>'+title+' ('+list.length+')</summary>'+list.slice(0,n).map(f).join('')+(list.length>n?'<div class="ch-pi">… y '+(list.length-n)+' más</div>':'')+'</details>';
}
/* Siguiente día hábil (de viernes o sábado salta al lunes). */
function chNextWorkday(iso){ const d=new Date(iso+'T12:00:00Z'); do{ d.setUTCDate(d.getUTCDate()+1); }while(d.getUTCDay()===0||d.getUTCDay()===6); return d.toISOString().slice(0,10); }
/* Datos de /daily y /bt: lo de hoy, lo atrasado y lo que viene hasta el siguiente día hábil. */
function chBrief(acts,mins,today){
  const next=chNextWorkday(today), by=(a,b)=>String(a.date+(a.time||'99')).localeCompare(String(b.date+(b.time||'99')));
  const open=(acts||[]).filter(x=>!x.done&&x.date).sort(by), hoy=open.filter(x=>x.date===today), later=open.filter(x=>x.date>today&&x.date<=next);
  const ms=(mins||[]).slice().sort(by);
  return {next,citas:hoy.filter(x=>x.cita),acts:hoy.filter(x=>!x.cita),done:(acts||[]).filter(x=>x.done&&x.date===today).length,late:open.filter(x=>x.date<today),later,
    mins:ms.filter(x=>x.date===today),minLate:ms.filter(x=>x.date&&x.date<today),minNext:ms.filter(x=>x.date>today&&x.date<=next),minNoDate:ms.filter(x=>!x.date).length};
}
/* Lista de conversaciones: todos mis grupos y las personas con las que ya hay mensajes, lo más reciente primero. */
function chInbox(msgs,groups,me,activeIds){
  const last={}; (groups||[]).forEach(g=>{ last[g.id]={id:g.id,ts:g.ts||'',m:null}; });
  (msgs||[]).forEach(m=>{ const o=chIsGroup(m.para)?m.para:(m.de===me?m.para:m.de); if(chIsGroup(o)?!last[o]:!(activeIds||[]).includes(o)) return;
    const c=last[o]; if(!c||!c.m||String(m.ts)>String(c.m.ts)) last[o]={id:o,ts:m.ts,m}; });
  return Object.values(last).sort((a,b)=>String(b.ts).localeCompare(String(a.ts)));
}
/* Lectura de un mensaje de grupo: quiénes lo leyeron de los demás miembros. */
function chGroupRead(m,members){ const others=(members||[]).filter(x=>x!==m.de); const l=m.leidos||{}; const read=others.filter(x=>l[x]); return {n:read.length,total:others.length,read,pending:others.filter(x=>!l[x])}; }
function chGroupStatus(m,members){ const r=chGroupRead(m,members); return r.n?'Leído por '+r.n+' de '+r.total:'Enviado'; }

/* Une la lista que ya tengo con la que acaba de llegar: sin duplicados; lo nuevo gana. Ordenada por hora. */
function chMerge(oldList,newList){
  const map=new Map(); (oldList||[]).forEach(x=>map.set(x.id,x)); (newList||[]).forEach(x=>map.set(x.id,Object.assign({},map.get(x.id)||{},x)));
  return [...map.values()].sort((a,b)=>String(a.ts||'').localeCompare(String(b.ts||'')));
}

/* Personas cuyo nombre coincide: primero palabra completa; si no hay, por inicio de palabra. */
function chMatchPeople(q,people){
  const k=chNorm(q); if(!k.trim()) return [];
  const full=people.filter(u=>chNorm(u.name).includes(k));
  return full.length?full:people.filter(u=>chNorm(u.name).includes(k.slice(0,-1)));
}
function chWeekBuckets(items,today,end){
  const r={late:[],week:[],nodate:[],later:[]};
  items.forEach(x=>{ (!x.date?r.nodate:x.date<today?r.late:x.date<=end?r.week:r.later).push(x); });
  Object.values(r).forEach(l=>l.sort((a,b)=>String(a.date||'').localeCompare(String(b.date||''))));
  return r;
}
/* «Arya, terminé» al final de lo dictado: cierra el dictado sin guardar esa frase. */
function chVoiceEnd(t){
  const m=String(t||'').match(/(^|[\s,.])ar[iy]a[\s,.]+(ya[\s,]+)?(he[\s]+)?termin(é|e|amos|ado)[\s.!]*$/i);
  return m?{end:true,text:t.slice(0,m.index).replace(/[\s,.]+$/,'')}:{end:false,text:t};
}
/* Pantallas del paso a paso en el celular. */
function chSteps(k,newTask){
  return {msg:['to','ok'],nota:['ok'],palo:['c','p','r','ok'],act:['c','p','a',newTask?'nt':'s','r','d','ok']}[k]||[];
}
/* lo que Arya me escribió a mí (ella como remitente), de lo más viejo a lo más nuevo */
function chDeArya(msgs,me){ return (msgs||[]).filter(m=>m.de==='arya'&&m.para===me&&!m.eliminado).sort((a,b)=>String(a.ts).localeCompare(String(b.ts))); }
if(typeof module!=='undefined') module.exports={chDeArya,chPorClasificar,chEncargo,chCitaMins,chGroupMins,chFold,chCmdSuggest,chNextWorkday,chBrief,chInbox,chVoiceEnd,chSteps,chMatchPeople,chWeekBuckets,chZip,chCrc32,chBackupText,chNow,chIsGroup,chGroupRead,chGroupStatus,chSuggest,chNorm,chRecipients,chEsc,chLive,chGuess,chValidate,chGroupPalos,chHora,chStatus,chMarkEdited,chMarkDeleted,chUnread,chMerge};
