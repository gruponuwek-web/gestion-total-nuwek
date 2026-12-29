// ============================================================
//  Orden y limpieza en el celular. Usa los datos y las reglas de limpieza.js: aquí solo está la pantalla.
//  La configuración (plan, reglas, marcar lo comprado) se queda en computadora.
// ============================================================
const mvLz={tab:'hoy',filtro:'',mes:'',dia:'',sheet:null};
const mvLzPaint=()=>{ if(typeof mvRender!=='function') return;
  const q=()=>document.querySelector('#mv .mvlz-hoja'), top=q()?q().scrollTop:0; mvRender(); if(top&&q()) q().scrollTop=top;   // marcar no regresa la lista al inicio
};
/* para saber si hay que redibujar cuando alguien más cambia algo */
const mvLzSig=()=>LZ?JSON.stringify([LZ.cal,LZ.falt,LZ.cambios,LZ.aus,lzHoy()]):'';

function mvLzAbrir(){
  mvLz.tab='hoy'; mvLz.sheet=null; mvLz.dia=''; mvLz.mes=lzHoy().slice(0,7);
  if(!LZ) lzLoad(true).then(mvLzPaint);
}
function mvLzTile(){
  const a=LZ?lzAsig(lzHoy()):null, n=LZ?lzPedidosAMi().length:0, mio=!!a&&a.uid===lzYo();
  return '<span class="mv-ic"><em class="mv-kanji" lang="ja">環<br>境</em>'+(n?'<i>'+n+'</i>':'')+'</span><b>Kankyo</b><span>'+(mio?'Hoy te toca · '+lzPct(a)+'%':'Turnos y faltantes')+'</span>';
}

const mvLzBtn=(v,txt,cls,off)=>'<button class="'+(cls||'mvlz-btn')+'" data-m="lz" data-v="'+v+'"'+(off?' disabled':'')+'>'+txt+'</button>';

/* solicitudes de cambio que me hicieron: se ven arriba en cualquier pestaña */
function mvLzPedidos(){
  return lzPedidosAMi().map(c=>'<div class="mvlz-card mvlz-ped"><b>'+lzE(lzFirst(lzNom(c.a.uid)))+' te pide cambiar</b><p>Tú harías el <b>'+lzE(lzLarga(c.a.f))+'</b> y '+lzE(lzFirst(lzNom(c.a.uid)))+' tu <b>'+lzE(lzLarga(c.b.f))+'</b>.</p><div class="mvlz-row">'
    +mvLzBtn('rechazar:'+c.id,'No, gracias','mvlz-btn g')+mvLzBtn('aceptar:'+c.id,'✓ Aceptar')+'</div></div>').join('');
}
function mvLzFoto(uid){
  const u=(store.person&&store.person(uid))||{};
  return u.photo?'<span class="mvlz-foto" style="background-image:url(\''+lzE(u.photo)+'\')"></span>':'<span class="mvlz-foto">'+lzE(lzIni(lzNom(uid)))+'</span>';
}
function mvLzVistaHoy(){
  const h=lzHoy(), a=lzAsig(h);
  if(!a) return '<div class="mvlz-card mvlz-vacio">Hoy no hay turno de limpieza.</div>';
  const mio=a.uid===lzYo(), falta=lzAus(a.uid,h,'falta');
  return '<div class="mvlz-card mvlz-hoy'+(mio?' mio':'')+'">'+mvLzBtn('tareas',mvLzFoto(a.uid),'mvlz-fbtn')+'<b class="mvlz-tit">'+(mio?'★ Hoy me toca':'Hoy le toca a <b>'+lzE(lzFirst(lzNm(a)))+'</b>')+'</b><small>'+lzE(lzLarga(h))+(lzCerrado(a)?' · ya cerró':' · cierra '+lzHhmm(lzCierreDe(h)))+'</small><span class="mvlz-pct">'+lzPct(a)+'%</span><small>Toca la foto para ver las actividades</small></div>'
    +(lzPuedeCubrir(h)?'<div class="mvlz-card"><b>'+lzE(lzFirst(lzNm(a)))+' no vino hoy</b>'+mvLzBtn('cubrir','🤝 Te cubro')+'</div>':(falta&&!mio?'<div class="mvlz-card">'+lzE(lzFirst(lzNm(a)))+' no vino hoy.</div>':''))
    +(lzEditable(a)?mvLzBtn('tareas','Marcar mis tareas'):'');
}
/* las tareas de hoy, en su propia hoja: la vista de Hoy queda limpia */
function mvLzTareas(){
  const a=lzAsig(lzHoy()); if(!a) return '';
  const edit=lzEditable(a);
  const mio=a.uid===lzYo();
  const nota=mio?'':'<p class="mvlz-nota">No es tu turno: solo puedes verlas.</p>'+(lzPuedeCubrir(a.f)?mvLzBtn('cubrir','🤝 Te cubro'):'');
  return '<h3>'+(mio?'Mis tareas de hoy':'Actividades de '+lzE(lzFirst(lzNm(a))))+' · '+lzPct(a)+'%</h3>'+nota+a.t.map((t,i)=>{ const c='<span class="bx">'+(t.h?'✓':'')+'</span><span>'+lzE(t.n)+'</span>';
    return edit?mvLzBtn('tog:'+i,c,'mvlz-task'+(t.h?' on':'')):'<div class="mvlz-task solo'+(t.h?' on':'')+'">'+c+'</div>'; }).join('');
}
function mvLzVistaMis(){
  const yo=lzYo(), h=lzHoy(), mios=lzOrden(LZ.cal).filter(a=>a.uid===yo&&a.f>=h), quedan=lzRestantes(yo);
  if(!mios.length) return '<div class="mvlz-card mvlz-vacio">No tienes turnos próximos.</div>';
  return '<p class="mvlz-nota">'+(quedan===1?'Te queda <b>1</b> cambio':'Te quedan <b>'+quedan+'</b> cambios')+' en este plan.</p>'+mios.map(a=>{
    const pend=(LZ.cambios||[]).find(c=>lzCamPend(c)&&(c.a.f===a.f||c.b.f===a.f)), hecho=(LZ.cambios||[]).find(c=>lzCamHorasDeshacer(c)&&(c.a.f===a.f||c.b.f===a.f));
    let der='';
    if(a.f===h) der='<span class="mvlz-chip on">Hoy</span>';
    else if(pend&&pend.por===yo) der=mvLzBtn('cancelar:'+pend.id,'En espera · cancelar','mvlz-mini');
    else if(!pend&&hecho) der=mvLzBtn('deshacer:'+hecho.id,'Deshacer cambio','mvlz-mini');
    else if(!pend&&quedan>0) der=mvLzBtn('cambiar:'+a.f,'⇄ Cambiar','mvlz-mini');
    return '<div class="mvlz-card mvlz-turno"><span>'+lzE(lzLarga(a.f))+(lzFuera(yo,a.f)?'<small>⚠ '+LP_AUS[lzFuera(yo,a.f)]+'</small>':'')+'</span>'+der+'</div>';
  }).join('');
}
function mvLzVistaPlan(){
  const h=lzHoy(), ym=mvLz.mes||h.slice(0,7), [y,m]=ym.split('-').map(Number), f1=new Date(y,m-1,1), last=new Date(y,m,0), yo=lzYo();
  const personas=(LZ.plan&&LZ.plan.personas)||[];
  /* solo las columnas de días con turno: así las celdas caben en el teléfono */
  const cols=[0,1,2,3,4,5,6].filter(i=>LP_ROL_DIAS.indexOf(i)>=0||LZ.cal.some(a=>a.f.slice(0,7)===ym&&lzWd(lzParse(a.f))===i));
  let cells='';
  for(let d=lzAdD(f1,-lzWd(f1));d<=last;d=lzAdD(d,7)){
    if(!cols.some(i=>lzAdD(d,i).getMonth()===m-1)) continue;
    cells+=cols.map(i=>{ const x=lzAdD(d,i), k=lzKey(x), a=lzAsig(k);
      if(x.getMonth()!==m-1) return '<div class="mvlz-cel vacia"></div>';
      if(!a) return '<div class="mvlz-cel vacia">'+x.getDate()+'</div>';
      const p=lzPct(a), est=lzCerrado(a)?(p===100?'done':'miss'):k===h?(p===100?'done':p?'prog':'start'):'fut';   // los mismos estados que en computadora
      const cls='mvlz-cel '+est+(a.uid===yo?' me':'')+(k===h?' hoy':'')+(mvLz.filtro&&a.uid!==mvLz.filtro?' mvlz-dim':'')+(mvLz.dia===k?' sel':'');
      return mvLzBtn('dia:'+k,'<small>'+x.getDate()+'</small><b>'+lzE(lzFirst(lzNm(a)))+'</b>',cls);
    }).join('');
  }
  const det=mvLz.dia&&lzAsig(mvLz.dia);
  return '<div class="mvlz-chips">'+mvLzBtn('fil:','Todos','mvlz-chip'+(mvLz.filtro?'':' on'))+personas.map(u=>mvLzBtn('fil:'+u,lzE(lzFirst(lzNom(u))),'mvlz-chip'+(mvLz.filtro===u?' on':''))).join('')+'</div>'
    +'<div class="mvlz-mes">'+mvLzBtn('mes:-1','‹','mvlz-mini')+'<b>'+LP_MES[m-1]+' '+y+'</b>'+mvLzBtn('mes:1','›','mvlz-mini')+'</div>'
    +'<div class="mvlz-cal" style="grid-template-columns:repeat('+cols.length+',minmax(0,1fr))">'+cols.map(i=>'<div class="hd">'+LP_DC[i]+'</div>').join('')+cells+'</div>'
    +'<div class="limpieza-legend">'+[['me','Te toca a ti'],['fut','Por venir'],['start','Hoy, sin empezar'],['prog','Hoy, en avance'],['done','Completo 100%'],['miss','Incompleto']].map(x=>'<span><i class="lg '+x[0]+'"></i>'+x[1]+'</span>').join('')+'</div>'
    +(det?'<div class="mvlz-card"><b>'+lzE(lzNm(det))+'</b><p>'+lzE(lzLarga(det.f))+' · '+lzPct(det)+'%</p></div>':'');
}
function mvLzHoja(){
  const s=mvLz.sheet; if(!s) return '';
  let cuerpo;
  if(s==='tareas') cuerpo=mvLzTareas();
  else if(s==='falt'){
    const pend=(LZ.falt||[]).filter(x=>!x.c), yo=lzYo();
    cuerpo='<h3>Reportar faltante</h3><input id="mvlz-fn" type="text" placeholder="¿Qué hace falta? Ej. jabón, papel…"><div class="mvlz-chips">'+LP_CATS.map(c=>'<button class="mvlz-chip'+(lzCat===c?' on':'')+'" data-m="lzcat" data-v="'+c+'">'+c+'</button>').join('')+'</div>'
      +'<div class="mvlz-err" id="mvlz-err"></div>'+mvLzBtn('anotar','Anotar')
      +'<h4>Pendientes ('+pend.length+')</h4>'+(pend.length?pend.slice().reverse().map(x=>'<div class="mvlz-turno mvlz-falt"><span>'+lzE(x.n)+'<small>'+lzE(x.cat)+' · '+lzE(lzFirst(lzNom(x.por)))+'</small></span>'+(x.por===yo?mvLzBtn('quitar:'+x.id,'✕','mvlz-mini'):'')+'</div>').join(''):'<p class="mvlz-nota">No falta nada por ahora.</p>');
  }else{
    const ops=lzCamOpciones(s.cambio);
    cuerpo='<h3>Cambiar el '+lzE(lzLarga(s.cambio))+'</h3><p class="mvlz-nota">¿Por cuál día lo cambias?</p>'+(ops.length?ops.map(o=>mvLzBtn('pedir:'+o.f,'<b>'+lzE(lzFirst(lzNm(o)))+'</b><span>'+lzE(lzLarga(o.f))+'</span>','mvlz-op')).join(''):'<p class="mvlz-nota">No hay días disponibles para cambiar.</p>');
  }
  return '<div class="mv-shade"><div class="mvlz-hoja">'+mvLzBtn('cerrar','Cerrar ✕','mvlz-mini mvlz-x')+cuerpo+'</div></div>';
}
function mvLzHtml(){
  const cab='<div class="mv-wh"><button data-m="go" data-v="home" aria-label="Regresar">‹</button><span><b>Kankyo</b><small>'+(LZ?lzE(lzNom(lzYo())):'')+'</small></span></div>';
  if(!LZ) return cab+'<div class="mv-body"><p class="mv-mut">Cargando el rol de limpieza…</p></div>';
  const n=lzPedidosAMi().length, faltan=lzFaltPend();
  const tabs='<div class="mvlz-tabs">'+[['plan','Plan'],['hoy','Hoy'],['mis','Mis turnos']].map(([k,l])=>mvLzBtn('tab:'+k,l+(k==='mis'&&n?' <i>'+n+'</i>':''),mvLz.tab===k?'on':'off')).join('')+'</div>';
  const cuerpo=!LZ.plan||!LZ.cal.length?'<div class="mvlz-card mvlz-vacio">Todavía no hay plan de limpieza. Se genera desde la computadora.</div>':mvLz.tab==='mis'?mvLzVistaMis():mvLz.tab==='plan'?mvLzVistaPlan():mvLzVistaHoy();
  return cab+tabs+'<div class="mv-body">'+mvLzPedidos()+cuerpo+'</div><div class="mvlz-pie">'+mvLzBtn('faltantes','⚠ Reportar faltante'+(faltan?' <i>'+faltan+'</i>':''))+'</div>'+mvLzHoja();
}

/* Todo lo que se toca en la pantalla. Las reglas viven en limpieza.js */
function mvLzAct(v){
  const i=String(v).indexOf(':'), k=i<0?v:v.slice(0,i), a=i<0?'':v.slice(i+1);
  if(k==='abrir'){ mvLzAbrir(); }
  else if(k==='tab'){ mvLz.tab=a; mvLz.dia=''; }
  else if(k==='fil'){ mvLz.filtro=a; mvLz.dia=''; }
  else if(k==='dia'){ mvLz.dia=mvLz.dia===a?'':a; }
  else if(k==='mes'){ const [y,m]=(mvLz.mes||lzHoy().slice(0,7)).split('-').map(Number); mvLz.mes=lzKey(new Date(y,m-1+(+a),1)).slice(0,7); mvLz.dia=''; }
  else if(k==='tog'){ lzDia=lzHoy(); const e=lzAsig(lzDia), antes=e?lzPct(e):0; lzTog(+a); lzDia=null; if(e&&antes<100&&lzPct(e)===100){ shareToast('¡Listo! Día completo al 100%'); lzConfeti(); } }
  else if(k==='cubrir'){ lzCubrir(lzHoy()); }
  else if(k==='aceptar'){ lzAceptar(a); }
  else if(k==='rechazar'){ lzRechazar(a); }
  else if(k==='cancelar'){ lzCancelar(a); }
  else if(k==='deshacer'){ lzDeshacer(a); }
  else if(k==='cambiar'){ mvLz.sheet={cambio:a}; }
  else if(k==='pedir'){
    const s=mvLz.sheet, mio=s&&lzAsig(s.cambio), otro=lzAsig(a);
    if(mio&&otro&&confirm('Le pides a '+lzFirst(lzNm(otro))+':\n\ntú harías el '+lzLarga(otro.f)+' y '+lzFirst(lzNm(otro))+' tu '+lzLarga(mio.f)+'.\n\n¿Enviar la solicitud?')){ lzCambio={de:mio.f,con:otro.f,q:''}; lzPedir(); lzCambio=null; mvLz.sheet=null; }
  }
  else if(k==='tareas'){ mvLz.sheet='tareas'; }
  else if(k==='faltantes'){ mvLz.sheet='falt'; lzCat=''; }
  else if(k==='cerrar'){ mvLz.sheet=null; lzCat=''; }
  else if(k==='anotar'){ const n=(LZ.falt||[]).length; lzFaltAdd('mvlz'); if((LZ.falt||[]).length===n) return; }   // si algo falta, se queda lo escrito
  else if(k==='quitar'){ lzFaltDel(a); }
  mvLzPaint();
}
