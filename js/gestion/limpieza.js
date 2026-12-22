/* ================== ORDEN Y LIMPIEZA · módulo nativo del portal ==================
   Reconstruido de la maqueta del equipo conservando su lógica:
   - Equipo: se jala de Personal de Nuwek; Dirección/Gerencia/Administración no entran al rol.
   - Reglas: días del rol, cierre (18:00 por defecto), aviso 30 min antes, duración y exigir 100%.
   - Rotación: se genera sin que nadie repita el mismo día en turnos seguidos ni dos veces la misma semana.
   - Cada día: checklist de tareas, con reporte de faltantes por tarea.
   - Faltantes: lista compartida por categoría; Administración marca lo comprado.
   - Cambios de turno: se piden (ceder o intercambiar) y Administración los aprueba o rechaza.
   - Calendario del equipo y guardado en Supabase (limpieza_estado) con respaldo local.
   Nunca pide contraseñas: solo usa la sesión del portal. */
const LP_DEF=['Tirar la basura','Vasos en su lugar','Papel de baño','Jabón de manos','Papelería completa','Mesa de comer adentro','Sillas blancas en su lugar'];
const LP_DIAS=['Lunes','Martes','Miércoles','Jueves','Viernes','Sábado','Domingo'];
const LP_DC=['Lun','Mar','Mié','Jue','Vie','Sáb','Dom'];
const LP_MES=['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'];
const LP_CATS=['Limpieza','Baño','Cocina y comedor','Papelería','Herramientas','Otro'];
const LP_NUNCA=['Dirección','Gerencia','Administración'];
const LP_RDEF={dias:[0,1,2,3,4],cierre:'18:00',aviso:30,meses:2,completo:false};
const LP_KEY='nuwekLimpieza', LP_AVISO='nuwekLimpiezaAviso';

let lzAnimHasta=0, lzSheetEn=0;
function lzA(d){ return Date.now()<lzAnimHasta?(' limpieza-anim'+(d?' limpieza-anim-'+d:'')):''; }
let LZ=null, lzTab='hoy', lzMes=null, lzFiltro='', lzSheet=null, lzErr='', lzMissIdx=-1, lzLocal=false, lzSaveT=null;

/* ---------- utilidades ---------- */
function lzBlank(){ return {gente:[],personas:[],tareas:LP_DEF.slice(),reglas:Object.assign({},LP_RDEF),plan:null,cal:[],conf:false,falt:[],fcat:'Limpieza',cambios:[],added:[]}; }
const lzE = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
function lzPad(n){ return String(n).padStart(2,'0'); }
function lzKey(d){ return d.getFullYear()+'-'+lzPad(d.getMonth()+1)+'-'+lzPad(d.getDate()); }
function lzParse(s){ const [a,b,c]=String(s).split('-').map(Number); return new Date(a,b-1,c||1); }
function lzHoy(){ return lzKey(new Date()); }
function lzWd(d){ return (d.getDay()+6)%7; }
function lzAdD(d,n){ return new Date(d.getFullYear(),d.getMonth(),d.getDate()+n); }
function lzToMin(t){ const [h,m]=String(t||'0:0').split(':').map(Number); return h*60+(m||0); }
function lzAhora(){ const d=new Date(); return d.getHours()*60+d.getMinutes(); }
function lzHhmm(m){ return lzPad(Math.floor(m/60))+':'+lzPad(m%60); }
function lzLarga(s){ const d=lzParse(s); return LP_DIAS[lzWd(d)]+' '+d.getDate()+' de '+LP_MES[d.getMonth()].toLowerCase(); }
function lzCorta(s){ const d=lzParse(s); return LP_DIAS[lzWd(d)].slice(0,3)+' '+d.getDate()+' '+LP_MES[d.getMonth()].slice(0,3).toLowerCase(); }
function lzPct(a){ return a&&a.t.length?Math.round(a.t.filter(t=>t.h).length*100/a.t.length):0; }
function lzNm(a){ return (a&&a.nom)||'—'; }
function lzFirst(n){ return String(n||'').split(' ')[0]; }
function lzIni(n){ return String(n||'?').trim().split(/\s+/).slice(0,2).map(w=>w[0]).join('').toUpperCase(); }
function lzMe(){ return String(((store.person&&store.person(currentUser))||{}).name||'').trim(); }
function lzR(){ return LZ.plan?LZ.plan.reglas:LZ.reglas; }
function lzCierre(){ return lzToMin(lzR().cierre||'18:00'); }
function lzAsig(f){ return (LZ.cal||[]).find(a=>a.f===f)||null; }
function lzNunca(g){ return LP_NUNCA.indexOf(g.pue)>=0; }
function lzEnRol(n){ return (LZ.personas||[]).indexOf(n)>=0; }
function lzEsAdm(nombre){
  const u=(store.d.staff||[]).find(x=>String(x.name||'').trim()===String(nombre||'').trim());
  if(u) return u.perm==='gerencia'||u.perm==='gerente';
  const g=(LZ.gente||[]).find(x=>x.n===nombre);
  return !!(g&&g.adm);
}
function lzFaltPend(){ return (LZ.falt||[]).filter(x=>!x.c).length; }
function lzSemana(s){ const d=lzParse(s); return lzKey(lzAdD(d,-lzWd(d))); }

/* ---------- cargar / guardar ---------- */
function lzSeed(){
  if(!LZ) return;
  if((LZ.gente||[]).length) return;
  const seen={};
  LZ.gente=(store.d.staff||[]).filter(u=>u.active!==false&&u.name).map(u=>{
    const pue=u.perm==='gerencia'?'Gerencia':u.perm==='gerente'?'Administración':'Equipo';
    return {n:String(u.name).trim(),pue,rol:pue==='Equipo',adm:pue!=='Equipo'};
  }).filter(g=>{ if(seen[g.n]) return false; seen[g.n]=1; return true; });
}
async function lzLoad(){
  let est=null, desdeBase=false;
  if(typeof dbLoadLimpieza==='function'){ est=await dbLoadLimpieza(); desdeBase=!!est; }
  if(!est){ try{ est=JSON.parse(localStorage.getItem(LP_KEY)||'null'); }catch(_){ est=null; } lzLocal=!desdeBase; }
  LZ=est?Object.assign(lzBlank(),est):lzBlank();
  lzSeed();
  if(!lzMes) lzMes=lzHoy().slice(0,7);
  render();
}
function lzSave(){
  clearTimeout(lzSaveT);
  lzSaveT=setTimeout(async()=>{
    try{ localStorage.setItem(LP_KEY,JSON.stringify(LZ)); }catch(_){}
    if(typeof dbSaveLimpieza==='function'){ const ok=await dbSaveLimpieza(LZ); lzLocal=!ok; }
  },700);
}
function lzTouch(){ lzSave(); render(); }
function lzReload(){ lzSheet=null; lzLoad(); }
function lzSetTab(k){ lzTab=k; lzSheet=null; lzAnimHasta=Date.now()+600; render(); }

/* ---------- plan: generar, validar, cierre ---------- */
function lzGenerar(){
  const r=lzR(), h=lzParse(lzHoy()), lim=new Date(h.getFullYear(),h.getMonth()+(+r.meses||2),h.getDate()), N=LZ.personas.length, D=r.dias.length;
  let d=lzAdD(h,-lzWd(h)), k=0; const cal=[];
  while(d<=lim||lzWd(d)!==0){
    if(r.dias.indexOf(lzWd(d))>=0){
      const p=(k+(N%D===0?Math.floor(k/N):0))%N;
      cal.push({f:lzKey(d),nom:LZ.personas[p],t:(LZ.tareas||[]).map(n=>({n,h:false})),fin:false,auto:false,finEn:null});
      k++;
    }
    d=lzAdD(d,1);
  }
  return cal;
}
/* nadie repite el mismo día en turnos seguidos ni dos veces la misma semana */
function lzValida(cal){
  const g={};
  (cal||[]).forEach(a=>{ (g[lzNm(a)]=g[lzNm(a)]||[]).push(a); });
  return Object.keys(g).every(n=>{
    const l=g[n].slice().sort((a,b)=>a.f<b.f?-1:1);
    for(let i=1;i<l.length;i++){
      if(lzWd(lzParse(l[i].f))===lzWd(lzParse(l[i-1].f))) return false;
      if(lzSemana(l[i].f)===lzSemana(l[i-1].f)) return false;
    }
    return true;
  });
}
function lzAutoCierre(){
  const h=lzHoy(), m=lzAhora(), c=lzCierre();
  (LZ.cal||[]).forEach(a=>{ if(!a.fin&&(a.f<h||(a.f===h&&m>=c))){ a.fin=true; a.auto=true; a.finEn=a.f+'T'+lzR().cierre; } });
}
function lzGenerarPlan(){
  const per=(LZ.gente||[]).filter(g=>g.rol&&!lzNunca(g)).map(g=>g.n);
  if(per.length<2){ alert('Se necesitan al menos 2 personas en el rol.'); return; }
  if(lzR().dias.length<1){ alert('Elige al menos un día para el rol.'); return; }
  if(!confirm('Se generará el plan para '+per.length+' personas, días: '+(lzR().dias.slice().sort().map(i=>LP_DC[i]).join(', '))+', cierre '+lzR().cierre+'. ¿Continuar?')) return;
  LZ.personas=per;
  const hist=(LZ.cal||[]).filter(a=>a.fin), set=new Set(hist.map(a=>a.f)), h=lzHoy();
  const nuevo=lzGenerar().filter(a=>a.f>=h&&!set.has(a.f));
  LZ.cal=hist.concat(nuevo).sort((a,b)=>a.f<b.f?-1:1);
  LZ.plan={reglas:JSON.parse(JSON.stringify(lzR())),personas:per.slice(),
    nunca:(LZ.gente||[]).filter(lzNunca).map(g=>g.n), fuera:(LZ.gente||[]).filter(g=>!lzNunca(g)&&!g.rol).map(g=>g.n),
    creado:lzHoy()+'T'+lzHhmm(lzAhora()), por:lzMe()||'Administración', desde:(nuevo[0]||{}).f||h, hasta:(nuevo[nuevo.length-1]||{}).f||h};
  LZ.conf=true; LZ.cambios=[]; lzTab='hoy'; lzSheet=null;
  shareToast(lzValida(nuevo)?('Plan generado: '+nuevo.length+' días'):'Alerta: la rotación no cumple la regla (hay más días que personas)');
  lzTouch();
}

/* ---------- vistas ---------- */
function limpiezaView(){
  if(!LZ){ if(typeof lzLoad==='function') setTimeout(lzLoad,0); return `<div class="limpieza-card${lzA()}">Cargando el rol de limpieza…</div>`; }
  lzAutoCierre();
  lzAviso();
  const tabs=[['hoy','🏠 Hoy'],['falt','🧺 Faltantes',lzFaltPend()],['cal','📅 Calendario'],['equipo','⚙️ Equipo y reglas']];
  return `<div class="limpieza-wrap">
    <div class="limpieza-head"><div>
      <span class="limpieza-eyebrow">Actividades · Orden y limpieza</span>
      <h3 class="limpieza-title">🧹 Orden y limpieza</h3>
      <div class="limpieza-sub">Turnos del equipo, tareas del día y faltantes · <b>${lzE(lzMe()||'—')}</b>${lzEsAdm(lzMe())?' · administración':''} · ${lzLocal?'● Solo este navegador':'✓ Sincronizado con el equipo'}</div>
    </div><div class="limpieza-btnrow"><button class="btn ghost sm" onclick="lzReload()">↻ Actualizar</button></div></div>
    <div class="limpieza-tabs">${tabs.map(([k,l,n])=>`<button class="limpieza-tab${lzTab===k?' on':''}" onclick="lzSetTab('${k}')">${l}${n?`<span class="n">${n}</span>`:''}</button>`).join('')}</div>
    ${!LZ.conf&&lzTab!=='equipo'?`<div class="limpieza-note">📌 Aún no hay plan de limpieza. Ve a <b>Equipo y reglas</b> para generarlo.</div>`:''}
    ${lzTab==='hoy'?lzViewHoy():lzTab==='falt'?lzViewFalt():lzTab==='cal'?lzViewCal():lzViewEquipo()}
  </div>${lzSheet?lzDrawer():''}`;
}
function lzBanner(){
  const h=lzHoy(), a=lzAsig(h), m=lzAhora(), c=lzCierre(), yo=lzMe();
  if(!a) return `<div class="limpieza-ban ok"><span><b>Hoy no hay turno</b><br><span>No hay limpieza asignada para hoy.</span></span></div>`;
  if(a.nom===yo){
    if(!a.fin){ const left=c-m;
      return left<=lzR().aviso
        ? `<button class="limpieza-ban urg" onclick="lzDiaOpen('${h}')"><span><b>⏰ Quedan ${left} min</b><br><span>Llevas ${lzPct(a)}% · cierra a las ${lzR().cierre}</span></span><span class="go">Abrir →</span></button>`
        : `<button class="limpieza-ban ok" onclick="lzDiaOpen('${h}')"><span><b>Hoy te toca</b><br><span>Llevas ${lzPct(a)}% · cierra a las ${lzR().cierre}</span></span><span class="go">Actividades →</span></button>`;
    }
    if(a.auto) return `<button class="limpieza-ban miss" onclick="lzDiaOpen('${h}')"><span><b>No finalizaste a tiempo</b><br><span>Se cerró con ${lzPct(a)}%</span></span></button>`;
    return `<button class="limpieza-ban done" onclick="lzDiaOpen('${h}')"><span><b>Hoy: finalizado ✓</b><br><span>${lzPct(a)}% completado</span></span></button>`;
  }
  if(lzEsAdm(yo)){
    if(a.auto) return `<button class="limpieza-ban miss" onclick="lzDiaOpen('${h}')"><span><b>${lzE(lzNm(a))} no finalizó</b><br><span>${lzPct(a)}%</span></span><span class="go">Ver →</span></button>`;
    if(a.fin) return `<button class="limpieza-ban done" onclick="lzDiaOpen('${h}')"><span><b>${lzE(lzNm(a))} ya finalizó ✓</b><br><span>${lzPct(a)}%</span></span></button>`;
    if(c-m<=lzR().aviso) return `<button class="limpieza-ban urg" onclick="lzDiaOpen('${h}')"><span><b>En riesgo: ${lzE(lzNm(a))}</b><br><span>${lzPct(a)}% · faltan ${c-m} min</span></span><span class="go">Ver →</span></button>`;
  }
  return `<button class="limpieza-ban" onclick="lzDiaOpen('${h}')"><span>Hoy le toca a <b>${lzE(lzNm(a))}</b> · ${lzPct(a)}%${lzEnRol(yo)?'':' · <span>no estás en el rol de este plan</span>'}</span><span class="go">Ver →</span></button>`;
}
function lzViewHoy(){
  const h=lzHoy(), a=lzAsig(h);
  const prox=(LZ.cal||[]).filter(x=>x.nom===lzMe()&&x.f>h&&!x.fin).sort((x,y)=>x.f<y.f?-1:1);
  const mis=(LZ.cambios||[]).filter(c=>c.a.n===lzMe()||c.b.n===lzMe()).slice(-4).reverse();
  const tag=c=>c.est==='pend'?'<span class="limpieza-tag pend">En revisión</span>':c.est==='ok'?'<span class="limpieza-tag ok">Aprobado</span>':'<span class="limpieza-tag no">Rechazado</span>';
  return `<div${lzA()}>${lzBanner()}</div>
    <div class="limpieza-card${lzA(2)}" style="margin-top:12px">
      <h3>Tu próximo turno</h3>
      <div class="limpieza-sub">${prox.length?`Es el <b>${lzE(lzLarga(prox[0].f))}</b>· toca un día del calendario para ver los detalles.`:'No tienes turnos futuros en este plan.'}</div>
      <div class="limpieza-bar"><button class="btn ghost sm" onclick="lzSetTab('cal')">📅 Ver calendario</button></div>
    </div>
    ${mis.length?`<div class="limpieza-card${lzA(3)}" style="margin-top:12px"><h3>Mis cambios de turno</h3><ul class="limpieza-mini">${mis.map(c=>`<li><span>${lzE(lzFirst(c.a.n))} ${lzE(lzCorta(c.a.f))} ⇄ ${lzE(lzFirst(c.b.n))} ${lzE(lzCorta(c.b.f))}</span>${tag(c)}</li>`).join('')}</ul></div>`:''}
    ${lzEsAdm(lzMe())?`<div style="margin-top:12px">${lzAdminBox()}</div>`:''}`;
}
function lzAdminBox(){
  const mes=lzHoy().slice(0,7), dm=(LZ.cal||[]).filter(x=>x.f.indexOf(mes)===0&&x.fin);
  const at=dm.filter(x=>!x.auto).length, au=dm.filter(x=>x.auto).length, pr=dm.length?Math.round(dm.reduce((s,x)=>s+lzPct(x),0)/dm.length):0;
  const pend=(LZ.cambios||[]).filter(c=>c.est==='pend'), av=(LZ.cal||[]).filter(x=>x.auto).sort((x,y)=>x.f<y.f?1:-1).slice(0,6);
  return `<div class="limpieza-card${lzA()}">
    <h3>Administración · ${LP_MES[lzParse(lzHoy()).getMonth()]}</h3>
    <div class="limpieza-kpis"><div class="limpieza-kpi"><b>${at}</b><span>Días a tiempo</span></div><div class="limpieza-kpi"><b>${au}</b><span>Cerrados solos</span></div><div class="limpieza-kpi"><b>${pr}%</b><span>Avance promedio</span></div></div>
    <h4>Cambios por aprobar${pend.length?` (${pend.length})`:''}</h4>
    ${pend.length?`<ul class="limpieza-mini">${pend.map(c=>`<li><span><b>${lzE(lzFirst(c.a.n))}</b> ${lzE(lzCorta(c.a.f))} ⇄ <b>${lzE(lzFirst(c.b.n))}</b> ${lzE(lzCorta(c.b.f))}</span><span style="display:flex;gap:5px"><button class="btn ghost sm" onclick="lzRechazar('${c.id}')">No</button><button class="btn sm" onclick="lzAprobar('${c.id}')">Aprobar</button></span></li>`).join('')}</ul>`:'<div class="limpieza-empty">Nada pendiente.</div>'}
    <h4>No finalizaron</h4>
    ${av.length?`<ul class="limpieza-mini">${av.map(x=>`<li><span>${lzE(lzNm(x))} · ${lzE(lzCorta(x.f))}</span><span class="limpieza-tag no">${lzPct(x)}%</span></li>`).join('')}</ul>`:'<div class="limpieza-empty">Nadie ha dejado su día sin cerrar.</div>'}
  </div>`;
}
/* ---------- faltantes ---------- */
function lzViewFalt(){
  const adm=lzEsAdm(lzMe());
  const pend=(LZ.falt||[]).filter(x=>!x.c), comp=(LZ.falt||[]).filter(x=>x.c).sort((a,b)=>a.cEn<b.cEn?1:-1);
  return `<div class="limpieza-card${lzA()}">
    <div class="limpieza-ban ${pend.length&&adm?'urg':'ok'}" style="cursor:default"><span><b>${pend.length?pend.length+' por comprar':'Nada pendiente'}</b><br><span>${adm?(pend.length?'palomea lo que ya se compró':'Todo comprado ✓'):'anota lo que falte con el formulario'}</span></span></div>
    <h4>Anotar qué falto</h4>
    <div class="limpieza-row"><input id="lp-fn" type="text" placeholder="Ej. jabón, papel, tijeras…"><input id="lp-fq" type="text" placeholder="Cant." style="max-width:80px"></div>
    <div class="limpieza-chips" style="margin:6px 0">${LP_CATS.map(c=>`<button class="limpieza-chip ${LZ.fcat===c?'on':''}" onclick="lzFcat('${c}')">${c}</button>`).join('')}</div>
    <div class="limpieza-err" id="lp-err"></div>
    <div class="limpieza-bar"><button class="btn" onclick="lzFaltAdd()">＋ Agregar a la lista</button></div>
    ${LP_CATS.map(cat=>{ const xs=pend.filter(x=>x.cat===cat); if(!xs.length) return ''; return `<h4>${cat} <span class="limpieza-tag">${xs.length}</span></h4><ul class="limpieza-mini">${xs.map(x=>`<li><span><b>${lzE(x.n)}${x.q?' · '+lzE(x.q):''}</b><br><span style="font-size:.66rem;color:var(--mut)">${lzE(lzFirst(x.por))} · ${lzE(lzCorta(x.f))}</span></span><span style="display:flex;gap:5px;align-items:center">${adm?`<button class="btn ghost sm" title="Marcar comprado" onclick="lzFaltComprado('${x.id}')">✓ Comprar</button>`:''}${(x.por===lzMe()||adm)?`<button class="limpieza-x" title="Quitar" onclick="lzFaltDel('${x.id}')">×</button>`:''}</span></li>`).join('')}</ul>`; }).join('')}
    ${comp.length?`<details style="margin-top:10px"><summary style="cursor:pointer;font-weight:700;font-size:.8rem">Ya comprado (${comp.length})</summary><ul class="limpieza-mini" style="margin-top:8px">${comp.map(x=>`<li class="done"><span>${lzE(x.n)}${x.q?' · '+lzE(x.q):''}<br><span style="font-size:.64rem">${lzE(x.cat)} · compró ${lzE(lzFirst(x.cPor))} · ${lzE(lzCorta(x.cEn))}</span></span>${adm?`<button class="btn ghost sm" onclick="lzFaltComprado('${x.id}')">↺</button>`:''}</li>`).join('')}</ul>${adm?`<div class="limpieza-bar"><button class="btn ghost sm" style="color:#A3341F" onclick="lzFaltLimpiar()">Vaciar comprados</button></div>`:''}</details>`:''}
  </div>`;
}
function lzFcat(c){ LZ.fcat=c; render(); }
function lzFaltAdd(){
  const n=String(val('lp-fn')||'').trim(), q=String(val('lp-fq')||'').trim();
  const err=m=>{ const e=document.getElementById('lp-err'); if(e) e.textContent=m; };
  if(!n){ err('Escribe qué hace falta.'); return; }
  const dup=(LZ.falt||[]).find(x=>!x.c&&x.n.toLowerCase()===n.toLowerCase());
  if(dup){ err('«'+dup.n+'» ya está en la lista (lo anotó '+lzFirst(dup.por)+').'); return; }
  const id=Date.now().toString(36);
  LZ.falt.push({id,n,q,cat:LZ.fcat,por:lzMe(),f:lzHoy(),c:false,cPor:null,cEn:null}); LZ.added=(LZ.added||[]).concat([id]);
  shareToast('Anotado en '+LZ.fcat);
  lzTouch();
  setTimeout(()=>{ const el=document.getElementById('lp-fn'); if(el) el.focus(); },30);
}
function lzFaltDel(id){ if(!confirm('¿Quitar de la lista?')) return; LZ.falt=(LZ.falt||[]).filter(x=>x.id!==id); lzTouch(); }
function lzFaltComprado(id){ if(!lzEsAdm(lzMe())) return; const x=(LZ.falt||[]).find(y=>y.id===id); if(!x) return; x.c=!x.c; x.cPor=x.c?lzMe():null; x.cEn=x.c?lzHoy():null; lzTouch(); }
function lzFaltLimpiar(){ if(!lzEsAdm(lzMe())) return; if(!confirm('Se borrará el historial de lo comprado. ¿Continuar?')) return; LZ.falt=(LZ.falt||[]).filter(x=>!x.c); lzTouch(); }

/* ---------- calendario ---------- */
function lzViewCal(){
  if(!LZ.conf||!LZ.cal.length) return `<div class="limpieza-card${lzA()}"><h3>Sin calendario</h3><div class="limpieza-sub">Genera el plan en <b>Equipo y reglas</b>.</div><div class="limpieza-bar"><button class="btn" onclick="lzSetTab('equipo')">Ir a configurar</button></div></div>`;
  const ym=lzMes||lzHoy().slice(0,7), [y,m]=ym.split('-').map(Number), f1=new Date(y,m-1,1), last=new Date(y,m,0);
  let cells='', d=lzAdD(f1,-lzWd(f1));
  while(d<=last){
    const k=lzKey(d), a=lzAsig(k);
    if(d.getMonth()!==m-1){ cells+='<div class="limpieza-cell blank"></div>'; }
    else if(!a){ cells+=`<div class="limpieza-cell blank"><span class="d">${d.getDate()}</span></div>`; }
    else{
      const me=a.nom===lzMe(), cls=[me?'me':'', k===lzHoy()?'today':'', a.auto?'miss':(a.fin?'done':''), (lzFiltro&&a.nom!==lzFiltro&&!me)?'dim':''].join(' ');
      const st=a.auto?'Cerrado solo '+lzPct(a)+'%':a.fin?'✓ '+lzPct(a)+'%':(lzPct(a)?lzPct(a)+'%':'');
      cells+=`<button class="limpieza-cell ${cls}" onclick="lzDiaOpen('${k}')"><span class="d">${d.getDate()}</span><span class="p">${lzE(lzFirst(a.nom))}</span><span class="s">${st}</span></button>`;
    }
    d=lzAdD(d,1);
  }
  const rango=(()=>{ const fs=(LZ.cal||[]).map(a=>a.f).sort(); if(!fs.length) return [ym,ym]; return [fs[0].slice(0,7),fs[fs.length-1].slice(0,7)]; })();
  return `<div class="limpieza-card${lzA()}">
    <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:8px">
      <button class="btn ghost sm limpieza-navbtn" onclick="lzMesNav(-1)" ${ym<=rango[0]?'disabled':''}>‹</button>
      <h3 style="margin:0">${LP_MES[m-1]} ${y}</h3>
      <button class="btn ghost sm limpieza-navbtn" onclick="lzMesNav(1)" ${ym>=rango[1]?'disabled':''}>›</button>
      <span class="limpieza-sub" style="margin-left:auto">${lzValida(LZ.cal)?'✓ Rotación validada: nadie repite día en turnos seguidos':'Ojo: por un cambio aprobado alguien repite día'}</span>
    </div>
    <div class="limpieza-chips" style="margin-bottom:8px"><button class="limpieza-chip ${!lzFiltro?'on':''}" onclick="lzFiltro='';render()">Todos</button>${(LZ.personas||[]).map(p=>`<button class="limpieza-chip ${lzFiltro===p?'on':''}" onclick="lzFiltro='${lzE(p)}';render()">${lzE(lzFirst(p))}</button>`).join('')}</div>
    <div class="limpieza-cal">${LP_DC.map(x=>`<div class="hd">${x}</div>`).join('')}${cells}</div>
    <div class="limpieza-legend"><span><i style="background:#FFFDF2;border:1px solid var(--gold)"></i>Tu día</span><span><i style="background:#F2FAF5;border:1px solid #BFE1D1"></i>Finalizado</span><span><i style="background:#FFF3F0;border:1px solid #E8B7AA"></i>Cerrado solo</span><span><i style="background:#fff;border:1px solid var(--line)"></i>Turno</span></div>
  </div>`;
}
function lzMesNav(n){ const [y,m]=(lzMes||lzHoy().slice(0,7)).split('-').map(Number); lzMes=lzKey(new Date(y,m-1+n,1)).slice(0,7); render(); }

/* ---------- drawer ---------- */
function lzDiaOpen(f){ lzSheet={t:'dia',f}; lzMissIdx=-1; lzSheetEn=Date.now(); render(); }
function lzSheetClose(){ lzSheet=null; lzMissIdx=-1; render(); }
function lzDrawer(){
  const f=lzSheet&&lzSheet.f, a=f?lzAsig(f):null, h=lzHoy(), yo=lzMe(), mine=!!a&&a.nom===yo, abierto=mine&&f===h&&!a.fin;
  let body='';
  if(!a){
    body=`<div class="limpieza-empty">Ese día no tiene turno asignado.</div>`;
  } else {
    const p=lzPct(a), hech=a.t.filter(t=>t.h).length;
    body=`${a.fin?`<div class="limpieza-ban ${a.auto?'miss':'done'}" style="margin-bottom:12px;cursor:default"><span>${a.auto?'Se cerró solo':'Finalizado'} · ${lzE(a.finEn?lzCorta(a.finEn.slice(0,10))+' '+a.finEn.slice(11,16):'')}</span></div>`:''}
      <div class="limpieza-prog"><div class="limpieza-ring" style="--p:${p}"><b>${p}%</b></div><div class="cnt">Hechas <b>${hech}</b> de <b>${a.t.length}</b><br>Pendientes <b>${a.t.length-hech}</b></div></div>
      ${a.t.map((tk,i)=>`<button class="limpieza-task ${tk.h?'on':''}" onclick="lzTog(${i})" ${abierto?'':'disabled'}><span class="bx">${tk.h?'✓':''}</span><span class="tx">${lzE(tk.n)}</span>${abierto&&!tk.h?`<span class="falta" onclick="event.stopPropagation();lzMissOpen(${i})">⚠ Falta</span>`:''}</button>${lzMissIdx===i?`<div class="limpieza-miss"><input id="lp-miss" placeholder="¿Qué faltó o no se pudo? (ej. no hay jabón)"><button class="btn sm" onclick="lzMissSave(${i})">Anotar</button><button class="btn ghost sm" onclick="lzMissCancel()">Cancelar</button></div>`:''}`).join('')}
      ${abierto?`<div class="limpieza-bar"><span class="sp"></span><button class="btn" onclick="lzFin()" ${(lzR().completo&&p<100)?'disabled':''}>Finalizar el día</button></div><div class="limpieza-sub" style="margin-top:6px">Cierre automático a las ${lzR().cierre}.${lzR().completo&&p<100?' Este plan exige el 100% para finalizar.':''}</div>`:''}
      ${mine&&f>h&&!a.fin?lzCambioPick(f):''}`;
  }
  return `<div class="limpieza-drawer-wrap" onclick="if(event.target===this)lzSheetClose()"><div class="limpieza-drawer${Date.now()-lzSheetEn<500 ? ' anim' : ''}">
    <div class="limpieza-drawer-h"><div><div class="kick">${f?lzE(lzLarga(f)):''}</div><h3>${a?(mine?'Tu turno':'Turno de '+lzE(lzNm(a))):'Sin turno'}</h3></div><button class="limpieza-x" onclick="lzSheetClose()" aria-label="Cerrar">✕</button></div>
    <div class="limpieza-drawer-b">${body}</div>
    <div class="limpieza-drawer-f"><button class="btn ghost" onclick="lzSheetClose()">Cerrar</button></div>
  </div></div>`;
}
function lzCambioPick(f){
  const h=lzHoy(), lim=lzKey(lzAdD(lzParse(h),28));
  const enCambio=x=>(LZ.cambios||[]).some(c=>c.est==='pend'&&(c.a.f===x||c.b.f===x));
  if(enCambio(f)) return `<div class="limpieza-note" style="margin-top:10px">Cambio en revisión con Administración.</div>`;
  const ops=(LZ.cal||[]).filter(o=>o.f>h&&o.f<=lim&&o.nom!==lzMe()&&!o.fin&&!enCambio(o.f)).sort((x,y)=>x.f<y.f?-1:1);
  return `<div style="margin-top:14px"><h4>¿No vas a estar?</h4><div class="limpieza-sub">Intercambia con alguien. Lo aprueba Administración.</div>
    <div class="limpieza-pick">${ops.length?ops.map(o=>`<button onclick="lzPedir('${f}','${o.f}')">${lzE(lzFirst(lzNm(o)))} · ${lzE(lzCorta(o.f))}</button>`).join(''):'<span class="limpieza-sub">No hay turnos disponibles en 4 semanas.</span>'}</div></div>`;
}
function lzTog(i){
  const a=lzAsig(lzSheet&&lzSheet.f); if(!a||a.nom!==lzMe()||a.f!==lzHoy()||a.fin) return;
  a.t[i].h=!a.t[i].h; lzTouch();
}
function lzMissOpen(i){ lzMissIdx=i; render(); setTimeout(()=>{ const el=document.getElementById('lp-miss'); if(el) el.focus(); },30); }
function lzMissCancel(){ lzMissIdx=-1; render(); }
function lzMissSave(i){
  const a=lzAsig(lzSheet&&lzSheet.f); if(!a) return;
  const txt=String(val('lp-miss')||'').trim()||a.t[i].n;
  LZ.falt.push({id:Date.now().toString(36),n:a.t[i].n+(txt!==a.t[i].n?' · '+txt:''),q:'',cat:'Limpieza',por:lzMe(),f:lzHoy(),c:false,cPor:null,cEn:null});
  lzMissIdx=-1; shareToast('Anotado en Faltantes'); lzTouch();
}
function lzFin(){
  const a=lzAsig(lzSheet&&lzSheet.f); if(!a||a.fin) return;
  const pend=a.t.filter(t=>!t.h).length;
  if(!confirm(pend?(`Te faltan ${pend} tarea(s). Quedará como incompleto (${lzPct(a)}%) y ya no podrás editarlo.`):'¿Finalizar el día? Ya no podrás editarlo.')) return;
  a.fin=true; a.finEn=lzHoy()+'T'+lzHhmm(lzAhora()); shareToast('Día finalizado y guardado'); lzTouch();
}
function lzPedir(f, f2){
  const mine=lzAsig(f), otro=lzAsig(f2); if(!mine||!otro) return;
  if(!confirm('¿Pedir intercambiar tu '+lzLarga(mine.f)+' por el '+lzLarga(otro.f)+' de '+lzNm(otro)+'?')) return;
  LZ.cambios.push({id:Date.now().toString(36), a:{f:mine.f,n:mine.nom}, b:{f:otro.f,n:otro.nom}, est:'pend', por:lzMe(), en:lzHoy()});
  shareToast('Solicitud enviada a Administración'); lzTouch();
}
function lzAprobar(id){
  const c=(LZ.cambios||[]).find(x=>x.id===id); if(!c) return;
  const A=lzAsig(c.a.f), B=lzAsig(c.b.f);
  if(!A||!B||A.fin||B.fin||A.nom!==c.a.n||B.nom!==c.b.n){ c.est='no'; shareToast('Ya no se puede: el turno cambió o se cerró'); lzTouch(); return; }
  const sw=()=>{ const n=A.nom; A.nom=B.nom; B.nom=n; };
  sw(); const ok=lzValida(LZ.cal); sw();
  if(!confirm(ok?A.nom+' pasa al '+lzLarga(B.f)+' y '+B.nom+' al '+lzLarga(A.f)+'. ¿Aprobar?':'Ojo: con este cambio alguien repite el mismo día en turnos seguidos. ¿Aprobar de todos modos?')) return;
  sw(); c.est='ok'; shareToast('Cambio aprobado'); lzTouch();
}
function lzRechazar(id){ const c=(LZ.cambios||[]).find(x=>x.id===id); if(!c) return; c.est='no'; shareToast('Solicitud rechazada'); lzTouch(); }

/* ---------- equipo y reglas ---------- */
function lzViewEquipo(){
  const r=LZ.reglas, conf=LZ.conf;
  return `<div class="limpieza-card${lzA()}">
    <h3>1 · Equipo</h3>
    <div class="limpieza-note">Dirección, Gerencia y Administración aparecen en el sistema pero <b>no entran al rol</b>. A cualquier otra persona se le puede quitar del rol sin justificación.</div>
    <div class="limpieza-team">
      <div class="limpieza-team-head"><span>Persona</span><span>Puesto</span><span>Rol</span><span>Admin</span><span></span></div>
      ${(LZ.gente||[]).map((g,i)=>`<div class="limpieza-trow">
        <div class="limpieza-tperson"><span class="limpieza-av" style="background:hsl(${(String(g.n||'?').split('').reduce((n,ch)=>n+ch.charCodeAt(0),0))%360},42%,52%)">${lzE(lzIni(g.n||'+'))}</span>
          <input type="text" value="${lzE(g.n)}" onchange="lzGenteNombre(${i},this.value)" placeholder="Nombre"></div>
        <select onchange="lzGentePue(${i},this.value)">${['Dirección','Gerencia','Administración','Equipo'].map(p=>`<option ${g.pue===p?'selected':''}>${p}</option>`).join('')}</select>
        ${lzNunca(g)?'<span class="limpieza-na" title="Dirección, Gerencia y Administración no entran al rol">🔒 No entra</span>':`<button class="limpieza-tog ${g.rol?'on':''}" onclick="lzGenteRol(${i})" title="${g.rol?'Está en el rol de limpieza':'Fuera del rol: clic para incluirlo'}">${g.rol?'✓ Rol':'Rol'}</button>`}
        <button class="limpieza-tog adm ${g.adm?'on':''}" onclick="lzGenteAdm(${i})" title="${g.adm?'Administra el rol':'No administra'}">${g.adm?'✓ Admin':'Admin'}</button>
        <button class="limpieza-x" onclick="lzGenteDel(${i})" aria-label="Quitar persona">✕</button>
      </div>`).join('')}
    </div>
    <div class="limpieza-bar"><button class="btn ghost sm" onclick="lzGenteAdd()">＋ Agregar persona</button><span class="limpieza-sub">${(LZ.gente||[]).filter(g=>g.rol&&!lzNunca(g)).length} en el rol · ${(LZ.gente||[]).filter(g=>!lzNunca(g)&&!g.rol).length} quitados · ${(LZ.gente||[]).filter(lzNunca).length} no entran</span></div>

    <h3 style="margin-top:16px">2 · Tareas de cada día</h3>
    ${(LZ.tareas||[]).map((tx,i)=>`<div class="limpieza-row"><span class="limpieza-tag">${i+1}</span><input type="text" value="${lzE(tx)}" onchange="lzTareaSet(${i},this.value)"><button class="limpieza-x" onclick="lzTareaDel(${i})" aria-label="Borrar tarea">✕</button></div>`).join('')}
    <div class="limpieza-row"><span class="limpieza-tag">＋</span><input id="lp-nueva" type="text" placeholder="Nueva tarea"><button class="btn sm" onclick="lzTareaAdd()">Agregar</button></div>
    <div class="limpieza-bar"><button class="btn ghost sm" onclick="lzTareasRestaurar()">Restaurar las de siempre</button></div>

    <h3 style="margin-top:16px">3 · Reglas del plan</h3>
    <h4>Días del rol</h4>
    <div class="limpieza-chips">${LP_DC.map((x,i)=>`<button class="limpieza-chip ${r.dias.indexOf(i)>=0?'on':''}" onclick="lzReglaDia(${i})">${x}</button>`).join('')}</div>
    <div class="limpieza-row" style="margin-top:10px;max-width:220px"><label style="font-size:.74rem;font-weight:700;min-width:140px">Hora de cierre</label><input type="time" value="${r.cierre}" onchange="lzRegla('cierre',this.value)"></div>
    <h4>Aviso antes del cierre</h4>
    <div class="limpieza-chips">${[15,30,60].map(x=>`<button class="limpieza-chip ${r.aviso===x?'on':''}" onclick="lzRegla('aviso',${x})">${x} min</button>`).join('')}</div>
    <h4>Duración del plan</h4>
    <div class="limpieza-chips">${[1,2,3].map(x=>`<button class="limpieza-chip ${r.meses===x?'on':''}" onclick="lzRegla('meses',${x})">${x} mes${x>1?'es':''}</button>`).join('')}</div>
    <h4>Para finalizar el día</h4>
    <div class="limpieza-chips"><button class="limpieza-chip ${!r.completo?'on':''}" onclick="lzRegla('completo',false)">Se permite incompleto</button><button class="limpieza-chip ${r.completo?'on':''}" onclick="lzRegla('completo',true)">Exigir 100%</button></div>
    ${conf?`<div class="limpieza-note" style="margin-top:12px">Ya hay un plan. Si lo generas de nuevo, los días cerrados se conservan,
      el resto se rehace desde hoy con las reglas nuevas y se borran las solicitudes pendientes.
      <br>Rol actual: ${(LZ.plan.personas||[]).map(cE).join(', ')} · ${lzE(lzCorta(LZ.plan.desde))} → ${lzE(lzCorta(LZ.plan.hasta))}</div>`:''}
    <div class="limpieza-bar"><span class="sp"></span><button class="btn" onclick="lzGenerarPlan()">✓ Generar plan</button></div>
    <div class="limpieza-bar"><button class="btn ghost sm" style="color:#A3341F" onclick="lzReset()">Borrar todo</button></div>
  </div>`;
}
function lzGenteNombre(i,v){ LZ.gente[i].n=String(v||'').trim(); lzTouch(); }
function lzGentePue(i,v){ const g=LZ.gente[i]; g.pue=v; if(lzNunca(g)) g.rol=false; lzTouch(); }
function lzGenteRol(i){ const g=LZ.gente[i]; if(lzNunca(g)) return; g.rol=!g.rol; lzTouch(); }
function lzGenteAdm(i){ LZ.gente[i].adm=!LZ.gente[i].adm; lzTouch(); }
function lzGenteDel(i){ LZ.gente.splice(i,1); lzTouch(); }
function lzGenteAdd(){ LZ.gente.push({n:'',pue:'Equipo',rol:true,adm:false}); lzTouch(); }
function lzTareaSet(i,v){ LZ.tareas[i]=String(v||'').trim(); lzTouch(); }
function lzTareaDel(i){ if(LZ.tareas.length===1){ alert('Debe quedar al menos una tarea.'); return; } LZ.tareas.splice(i,1); lzTouch(); }
function lzTareaAdd(){ const v=String(val('lp-nueva')||'').trim(); if(!v) return; if(LZ.tareas.some(x=>x.toLowerCase()===v.toLowerCase())){ alert('Esa tarea ya existe.'); return; } LZ.tareas.push(v); lzTouch(); }
function lzTareasRestaurar(){ LZ.tareas=LP_DEF.slice(); lzTouch(); }
function lzReglaDia(i){ const d=LZ.reglas.dias; LZ.reglas.dias=d.indexOf(i)>=0?d.filter(x=>x!==i):d.concat([i]).sort(); lzTouch(); }
function lzRegla(k,v){ LZ.reglas[k]=v; lzTouch(); }
function lzReset(){ if(!confirm('Se borrará todo: equipo, tareas, reglas, calendario, cambios y faltantes. ¿Seguro?')) return; LZ=lzBlank(); lzSeed(); lzTouch(); }

/* ---------- aviso 30 min antes ---------- */
function lzAviso(){
  try{
    const a=lzAsig(lzHoy()); if(!a||a.nom!==lzMe()||a.fin) return;
    const m=lzAhora(), c=lzCierre(), av=lzToMin(lzR().cierre)- (+lzR().aviso||30);
    if(m<av||m>=c) return;
    const k=LP_AVISO+':'+lzHoy(); if(localStorage.getItem(k)) return;
    localStorage.setItem(k,'1');
    setTimeout(()=>{ if(typeof shareToast==='function') shareToast('⏰ Quedan '+(c-m)+' min para cerrar la revisión de limpieza de hoy.'); },600);
  }catch(_){}
}
