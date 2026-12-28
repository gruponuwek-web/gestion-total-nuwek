// ============================================================
//  GESTIÓN DE COBRANZA · CFDI 4.0 (Nuwek)
//  Módulo aditivo: vive dentro de app.js pero en su propio archivo.
//  Reutiliza store / Supabase / permisos existentes.
//  Todo lo nuevo de cada pago se guarda en el jsonb "detalle".
// ============================================================

/* ---------------- constantes ---------------- */
const COB_RFC_NUWEK = 'PRE190412AB1';
const COB_FORMA_PAGO = {
  '01':'01 · Efectivo','02':'02 · Cheque nominativo','03':'03 · Transferencia SPEI',
  '04':'04 · Tarjeta de crédito','05':'05 · Monedero electrónico','06':'06 · Dinero electrónico',
  '08':'08 · Vales de despensa','28':'28 · Tarjeta de débito','29':'29 · Tarjeta de servicios',
  '30':'30 · Aplicación de anticipos','99':'99 · Por definir'
};
const COB_REGIMEN = { '601':'601 · General de Ley Personas Morales','603':'603 · Personas Morales con Fines no Lucrativos','605':'605 · Sueldos y Salarios','606':'606 · Arrendamiento','607':'607 · Régimen de Enajenación o Adquisición de Bienes','608':'608 · Demás ingresos','610':'610 · Residentes en el Extranjero sin Establecimiento Permanente','611':'611 · Ingresos por Dividendos','612':'612 · Personas Físicas con Actividades Empresariales','614':'614 · Ingresos por intereses','615':'615 · Régimen de los ingresos por obtención de premios','616':'616 · Sin obligaciones fiscales','620':'620 · Sociedades Cooperativas de Producción','621':'621 · Incorporación Fiscal','622':'622 · Actividades Agrícolas, Ganaderas, Silvícolas y Pesqueras','623':'623 · Opcional para Grupos de Sociedades','624':'624 · Coordinados','625':'625 · Régimen de las Actividades Empresariales con ingresos a través de Plataformas Tecnológicas','626':'626 · Régimen Simplificado de Confianza (RESICO)' };
const COB_USO_CFDI = { 'G01':'G01 · Adquisición de mercancías','G02':'G02 · Devoluciones, descuentos o bonificaciones','G03':'G03 · Gastos en general','I01':'I01 · Construcciones','I04':'I04 · Equipo de cómputo y accesorios','I08':'I08 · Otra maquinaria y equipo','D01':'D01 · Médicos, dentales y gastos hospitalarios','D10':'D10 · Pagos por servicios educativos','P01':'P01 · Por definir','S01':'S01 · Sin efectos fiscales','CP01':'CP01 · Pagos' };
const COB_MOTIVOS = {
  '01':'01 · Comprobante emitido con errores con relación (requiere UUID sustituto)',
  '02':'02 · Comprobante emitido con errores sin relación',
  '03':'03 · No se llevó a cabo la operación',
  '04':'04 · Operación nominativa relacionada en la factura global'
};
const COB_ST = {
  pendiente:{t:'Programado',c:'#6ea8ff'},
  facturado:{t:'Facturado',c:'#f2b544'},
  parcial:{t:'Pago parcial',c:'#f2b544'},
  pagada:{t:'Pagada',c:'#54d68a'},
  vencida:{t:'Vencida',c:'#ff6b5e'},
  cancelada:{t:'Cancelada',c:'#93a69d'}
};

/* ---------------- estado del módulo ---------------- */
let cobSelClient = '';        // '' = Vista Global
let cobProjId = '';
let cobTab = 'dia';           // dia | agenda | auditoria
let cobCalMode = 'mes';       // mes | semana
let cobCalMonth = todayISO().slice(0,7);
let cobCalWeek = todayISO();
let cobOpenMenu = '';         // payId con menú abierto
let cobCliOpen = false;       // menú de clientes abierto (se despliega hacia abajo)
let cobCliQ = '', cobCliFilter = 'todos';   // búsqueda y filtro del resumen por cliente
let cobHl = '';               // payId resaltado
let cobModal = null;          // {kind, payId, parsed, errors...}
let cobLogLoaded = false;
let cobFilter = '';           // búsqueda de obligaciones (texto)
let cobStatus = 'todas';      // filtro por estado
let cobAnimKey = '';          // detecta cambio de vista para animar la entrada
let cobEntering = false;
let cobEnterUsed = false;     // la animación de entrada se usa una sola vez por vista
let cobEnterTimer = null;
let cobKpiSig = '';           // evita re-animar los KPIs si los montos no cambian

/* ---------------- utilidades ---------------- */
function cE(s){ return String(s==null?'':s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;'); }
function cNum(v){ const n=parseFloat(String(v==null?'':v).replace(/[^0-9.\-]/g,'')); return isFinite(n)?n:0; }
function cISO(d){ return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0'); }
function cDate(iso){ if(!iso) return null; const m=/^(\d{4})-(\d\d)-(\d\d)/.exec(String(iso)); if(!m) return null; const d=new Date(+m[1],+m[2]-1,+m[3]); return (!isNaN(d.getTime())&&d.getFullYear()===+m[1]&&d.getMonth()===+m[2]-1&&d.getDate()===+m[3])?d:null; }
function cDays(a,b){ const A=cDate(a),B=cDate(b); if(!A||!B) return 0; return Math.round((B-A)/86400000); }
function cMonthAdd(iso,n){ const d=cDate(iso)||new Date(); const y=d.getFullYear(), m=d.getMonth()+n; const last=new Date(y,m+1,0).getDate(); return cISO(new Date(y,m,Math.min(d.getDate(),last))); }
function cDayAdd(iso,n){ const d=cDate(iso)||new Date(); return cISO(new Date(d.getFullYear(),d.getMonth(),d.getDate()+n)); }
function cMesCorto(ym){ if(!ym) return ''; const d=cDate(ym+'-01'); return d?d.toLocaleDateString('es-MX',{month:'long',year:'numeric'}):ym; }
function cShort(n){ const s=String(n||'').trim(); if(!s) return '—'; const w=s.split(/\s+/); return w[0].length>14?w[0].slice(0,14):w[0]; }
function cMoney(n){ return money(Math.round(+n||0)); }
function cK(n){ const v=Math.round((+n||0)); if(Math.abs(v)>=1000000) return '$'+(v/1000000).toFixed(1)+'M'; if(Math.abs(v)>=1000) return '$'+Math.round(v/1000)+'k'; return '$'+v; }

/* Números de KPI que "suben" al entrar (solo presentación: el valor final ya está pintado). */
function cKpiNum(n,isMoney){
  const v=Math.round(+n||0), m=isMoney!==false;
  return `<span class="cob-num" data-cobn="${v}" data-money="${m?1:0}">${m?cMoney(v):String(v)}</span>`;
}
function cobCountUp(){
  if(typeof document==='undefined'||!document.querySelectorAll) return;
  const reduce=(typeof window!=='undefined'&&window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const canAnim=!reduce&&typeof requestAnimationFrame==='function';
  document.querySelectorAll('.cob-num[data-cobn]').forEach(el=>{
    const target=+el.dataset.cobn||0, isM=el.dataset.money==='1';
    const paint=v=>{ el.textContent=isM?cMoney(v):String(Math.round(v)); };
    if(!canAnim||!target){ paint(target); return; }
    const t0=performance.now(), dur=780;
    const step=t=>{
      const p=Math.min(1,(t-t0)/dur), e=1-Math.pow(1-p,3);
      paint(target*e);
      if(p<1) requestAnimationFrame(step); else paint(target);
    };
    requestAnimationFrame(step);
    /* si la animación no corre (pestaña oculta, movimiento reducido a mitad…), el valor real aparece igual */
    setTimeout(()=>{ if(el&&el.isConnected!==false) paint(target); },dur+150);
  });
}

function cFechaLarga(iso){ const d=cDate(iso); if(!d) return '—'; return d.toLocaleDateString('es-MX',{day:'numeric',month:'long',year:'numeric'}); }
function cFechaCorta(iso){ const d=cDate(iso); if(!d) return '—'; return d.toLocaleDateString('es-MX',{day:'2-digit',month:'short'}); }
function cTs(ts){ try{ return new Date(ts).toLocaleString('es-MX',{day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit'}); }catch(_){ return '—'; } }
function cobHora(ts){ try{ const d=new Date(ts); if(isNaN(d.getTime())) return ''; return d.toLocaleTimeString('es-MX',{hour:'2-digit',minute:'2-digit'}).replace(/\s+/g,' '); }catch(_){ return ''; } }

/* ---------------- permisos ---------------- */
function cobMe(){ return (store.d.staff||[]).find(u=>u.id===currentUser)||{id:currentUser,name:'—',perm:'colab'}; }
function cobRoleName(){
  const u=cobMe();
  if(u.perm==='gerencia') return 'admin';
  if(/^estrella\b/i.test((u.name||'').trim())) return 'finanzas';
  if(/^karen\b/i.test((u.name||'').trim())) return 'operativo';
  if(u.perm==='gerente') return 'finanzas';
  try{ if(typeof canFor==='function'&&(canFor(currentUser,'cob_cancelar')||canFor(currentUser,'cob_contrato'))) return 'finanzas'; }catch(_){}
  return 'operativo';
}
function cobRoleLabel(){ const r=cobRoleName(); return r==='admin'?'Dirección':r==='finanzas'?'Supervisión / Finanzas':'Operativo'; }
function cobCan(k){
  if(!cobEsFinanzas()) return false;   // el apartado es solo para Carlos, Estrella y Karen
  const r=cobRoleName();
  if(r==='admin') return true;
  const fin={ver:1,crear:1,xml:1,abonar:1,rep:1,cancelar:1,contrato:1,fechas:1,bancos:1};
  const ops={ver:1,crear:1,xml:1,abonar:1,rep:1,bancos:1};
  if(r==='finanzas') return !!fin[k];
  return !!ops[k];
}
/* El apartado de Cobranza es solo para Carlos, Estrella y Karen (por persona, no por rol) */
function cobEsFinanzas(){ return /^(carlos|estrella|karen)\b/i.test((cobMe().name||'').trim()); }
/* Ajustes de contrato y esquema fiscal: solo Estrella, por persona.
   (Carlos y Karen también son gerencia/admin por rol, pero sin esta opción.) */
function cobCanAjustes(){ return /^estrella\b/i.test((cobMe().name||'').trim()); }

/* ---------------- modelo de cobranza ---------------- */
function cAbonado(x){ const ab=(x.abonos||[]).reduce((n,a)=>n+(+a.monto||0),0); if(ab>0) return ab; return payCobrado(x); }
function cCancelada(x){ return !!(x.cancelacion&&x.cancelacion.fecha)||payEstado(x)==='cancelada'; }
/* Monto base de la obligación: lo que realmente le pertenece. Si parte del saldo se trasladó
   al siguiente pago, esa parte ya se cuenta en la obligación siguiente (no se cuenta dos veces). */
function cBase(x){ return Math.max(0,(+x.amount||0)-(+x.arrastre||0)); }
function cSaldo(x){ if(cCancelada(x)) return 0; return Math.max(0,(+x.amount||0)-cAbonado(x)-(+x.arrastre||0)); }
function cVencida(x){
  if(cCancelada(x)) return false;
  const e=payEstado(x); if(e==='cobrado'||e==='conciliado') return false;
  if(cSaldo(x)<=0) return false;
  return !!x.dueDate && x.dueDate < todayISO();
}
function cEstado(x){
  if(cCancelada(x)) return 'cancelada';
  if(cSaldo(x)<=0.5) return 'pagada';
  if(cVencida(x)) return 'vencida';
  if((x.abonos||[]).length||payEstado(x)==='parcial') return 'parcial';
  if(x.factura&&(x.factura.uuid||x.factura.folio)) return 'facturado';
  return 'pendiente';
}
function cActivo(p){ return !!p && p.status!=='cancelled'; }
/* Una sola pasada sobre pagos y proyectos; el resultado se comparte
   durante el mismo render y se descarta al terminar la tarea. */
let cobRowsCache=null, cobRowsTimer=0;
function cRows(){
  if(cobRowsCache) return cobRowsCache;
  const byProj={};
  (store.d.payments||[]).forEach(x=>{ if(x.projectId){ (byProj[x.projectId]=byProj[x.projectId]||[]).push(x); } });
  const rows=[];
  (store.d.projects||[]).forEach(p=>{
    if(!cActivo(p)) return;
    const c=store.client(p.clientId)||{id:p.clientId,name:'—'};
    (byProj[p.id]||[]).forEach(x=>rows.push({x,p,c}));
  });
  cobRowsCache=rows;
  if(!cobRowsTimer&&typeof setTimeout==='function') cobRowsTimer=setTimeout(()=>{ cobRowsCache=null; cobRowsTimer=0; },0);
  return rows;
}
function cRowOf(payId){ return cRows().find(r=>r.x.id===payId)||null; }
function cOpenRows(rows){ return (rows||[]).filter(r=>!cCancelada(r.x)&&cSaldo(r.x)>0.5); }
function cNextDue(rows){
  const open=cOpenRows(rows).filter(r=>r.x.dueDate).sort((a,b)=>a.x.dueDate<b.x.dueDate?-1:1);
  return open.length?open[0].x.dueDate:'';
}
function cBucketVencido(rows){
  let d1=0,d2=0,d3=0,n1=0,n2=0,n3=0; const hoy=todayISO();
  (rows||[]).forEach(r=>{
    if(!cVencida(r.x)) return;
    const dd=Math.max(1,cDays(r.x.dueDate,hoy));
    const s=cSaldo(r.x);
    if(dd<=30){ d1+=s; n1++; } else if(dd<=60){ d2+=s; n2++; } else { d3+=s; n3++; }
  });
  return {d1,d2,d3,n1,n2,n3,total:d1+d2+d3,n:n1+n2+n3};
}
function cCobradoMes(rows){
  const ym=todayISO().slice(0,7); let t=0;
  (rows||[]).forEach(r=>{
    (r.x.abonos||[]).forEach(a=>{ if((a.fecha||'').slice(0,7)===ym) t+=+a.monto||0; });
    const cb=r.x.cobro;
    if(cb&&cb.fecha&&cb.fecha.slice(0,7)===ym&&!(r.x.abonos||[]).length) t+=(+cb.monto||0);
  });
  return t;
}

/* ---------------- recordatorios de pagos ---------------- */
/* Una sola función alimenta la campana global, el aviso diario y la agenda.
   Clasifica los pagos abiertos con fecha en: vencidos, hoy, mañana (1 día antes)
   y próximos dentro de 7 días. Ignora cancelados y los que ya están cubiertos. */
function cobReminders(rows){
  const hoy=todayISO();
  const open=(rows||cRows()).filter(r=>!cCancelada(r.x)&&cSaldo(r.x)>0.5&&r.x.dueDate);
  const mk=(r,tipo,dias)=>({payId:r.x.id,clientId:r.c.id,cliente:r.c.name,projectId:r.p.id,proyecto:r.p.name,
    monto:cSaldo(r.x),due:r.x.dueDate,dias,tipo});
  const R={vencidas:[],hoy:[],manana:[],semana:[],montoVencido:0,montoManana:0,criticos:0,total:0};
  open.forEach(r=>{
    const d=cDays(hoy,r.x.dueDate);
    if(d<0) R.vencidas.push(mk(r,'vencida',-d));
    else if(d===0) R.hoy.push(mk(r,'hoy',0));
    else if(d===1) R.manana.push(mk(r,'manana',1));
    else if(d<=7) R.semana.push(mk(r,'semana',d));
  });
  R.vencidas.sort((a,b)=>b.dias-a.dias||String(a.cliente).localeCompare(String(b.cliente)));
  ['hoy','manana','semana'].forEach(k=>R[k].sort((a,b)=>a.due<b.due?-1:(a.due>b.due?1:0)));
  R.montoVencido=R.vencidas.reduce((n,x)=>n+x.monto,0);
  R.montoManana=R.manana.reduce((n,x)=>n+x.monto,0);
  R.criticos=R.vencidas.length+R.hoy.length+R.manana.length;
  R.total=R.criticos+R.semana.length;
  return R;
}
function cobRemindLabel(x){
  if(x.tipo==='vencida') return 'Vencida hace '+x.dias+(x.dias===1?' día':' días');
  if(x.tipo==='hoy') return 'Vence hoy';
  if(x.tipo==='manana') return 'Vence mañana · 1 día antes';
  return 'Vence en '+x.dias+(x.dias===1?' día':' días');
}
/* Items para la campana global del portal: el recordatorio aparece estés donde estés. */
function cobReminderItems(){
  try{
    if(typeof session==='undefined'||!session||!cobCan('ver')) return [];
    const R=cobReminders(cRows()), now=Date.now();
    const put=(x,prio)=>({id:'cob:'+x.payId,type:'cob',ts:now+prio,x,label:cobRemindLabel(x),tid:''});
    return R.vencidas.map(x=>put(x,3)).concat(R.hoy.map(x=>put(x,2)),R.manana.map(x=>put(x,1)));
  }catch(_){ return []; }
}
function goCobInv(payId){
  try{ if(typeof notifOpen!=='undefined') notifOpen=false; }catch(_){}
  if(typeof go==='function') go('cobranza'); else view='cobranza';
  cobOpenInv(payId);
}
function cobNotifToast(msg,payId){
  try{
    if(typeof document==='undefined'||!document.createElement) return;
    const t=document.createElement('div'); t.className='nf-toast'; t.textContent=msg;
    t.onclick=()=>{ t.remove(); goCobInv(payId); };
    if(typeof notifRoot==='function') notifRoot().appendChild(t);
    setTimeout(()=>t.remove(),6000);
  }catch(_){}
}
/* Aviso de resumen una vez al día: no se repite en cada re-render ni al cambiar de vista. */
function cobRemindDaily(rows){
  try{
    if(typeof session==='undefined'||!session||!cobCan('ver')) return;
    const key='nuwekCobRemind:'+todayISO()+':'+(currentUser||'');
    if(typeof localStorage==='undefined'||!localStorage||localStorage.getItem(key)) return;
    const R=cobReminders(rows||cRows());
    if(!R.criticos) return;
    try{ localStorage.setItem(key,'1'); }catch(_){}
    const p=[];
    if(R.vencidas.length) p.push(R.vencidas.length+' vencido'+(R.vencidas.length>1?'s':'')+' por '+cK(R.montoVencido));
    if(R.hoy.length) p.push(R.hoy.length+' vencen hoy');
    if(R.manana.length) p.push(R.manana.length+' vencen mañana');
    setTimeout(()=>{ if(typeof shareToast==='function') shareToast('🔔 Recordatorio de cobranza: '+p.join(' · ')); },900);
  }catch(_){}
}
function cobShowReminders(){
  if(cobBanksOpen) cobBanksOpen=false;
  cobTab='agenda'; render();
  setTimeout(()=>{ if(typeof document!=='undefined'&&document.querySelector){ const el=document.querySelector('.cob-side'); if(el) el.scrollIntoView({behavior:'smooth',block:'center'}); } },60);
}

/* ---------------- auditoría ---------------- */
async function dbSaveCobLog(e){
  try{
    const row={id:e.id,ts:e.ts,user_id:e.userId||null,accion:e.accion||'',detalle:e.detalle||'',proyecto_id:e.projectId||null,cliente_id:e.clientId||null};
    const {error}=await sb.from('cobranza_log').upsert(row);
    if(error) console.warn('cobranza_log:',error.message);
  }catch(err){ console.warn('cobranza_log red:',err&&err.message||err); }
}
async function dbLoadCobLog(){
  try{
    const {data,error}=await sb.from('cobranza_log').select('*').order('ts',{ascending:false}).limit(300);
    if(error) throw error;
    return (data||[]).map(r=>({id:r.id,ts:r.ts,userId:r.user_id,accion:r.accion||'',detalle:r.detalle||'',projectId:r.proyecto_id||null,clientId:r.cliente_id||null}));
  }catch(_){ return null; }
}
function cobAudit(accion,detalle,ctx){
  const e={id:'cl_'+Date.now().toString(36)+Math.random().toString(36).slice(2,5),ts:new Date().toISOString(),userId:currentUser,accion,detalle:detalle||'',projectId:(ctx&&ctx.projectId)||null,clientId:(ctx&&ctx.clientId)||null};
  store.d.cobLog=(store.d.cobLog||[]).concat([e]).slice(-600); store.save();
  dbSaveCobLog(e);
}
function cobLoadLog(){
  if(cobLogLoaded) return; cobLogLoaded=true;
  dbLoadCobLog().then(list=>{
    if(!list||!list.length) return;
    const have=new Set((store.d.cobLog||[]).map(e=>e.id));
    store.d.cobLog=(list.filter(e=>!have.has(e.id))).concat(store.d.cobLog||[]).sort((a,b)=>(a.ts<b.ts?1:-1));
    store.save(); setTimeout(render,50);
  }).catch(()=>{});
}

/* ---------------- fechas del contrato ---------------- */
function cobMonthOffset(startISO,dueISO){
  const a=cDate(startISO), b=cDate(dueISO);
  if(!a||!b) return 0;
  return (b.getFullYear()-a.getFullYear())*12+(b.getMonth()-a.getMonth());
}
function cobDueFor(startISO,day,offset){
  const a=cDate(startISO); if(!a) return '';
  const mi=a.getMonth()+offset, y=a.getFullYear()+Math.floor(mi/12), m=((mi%12)+12)%12;
  const last=new Date(y,m+1,0).getDate();
  return cISO(new Date(y,m,Math.min(Math.max(1,+day||1),last)));
}
function cobLocked(x){
  if(cCancelada(x)) return true;
  if(x.factura&&(x.factura.uuid||x.factura.folio)) return true;
  if((x.abonos||[]).length) return true;
  const e=payEstado(x); return e==='cobrado'||e==='conciliado'||e==='parcial';
}
// Recalcula SOLO los vencimientos pendientes (los ya facturados / cobrados no se tocan).
// Usa el orden del calendario para conservar meses consecutivos exactos al cambiar fecha de inicio o día de cobro.
function cobRegenPending(pid){
  const p=store.project(pid); if(!p||!p.startDate) return 0;
  let n=0;
  const list=store.paymentsOf(pid).slice().sort((a,b)=>(a.dueDate||'')<(b.dueDate||'')?-1:(a.dueDate||'')>(b.dueDate||'')?1:0);
  let lastOff=-1;
  list.forEach((x,i)=>{
    if(cobLocked(x)) return;
    /* el desplazamiento se conserva por mes real (no por posición): si falta un mes
       intermedio, los siguientes no se recorren */
    let off=x.dueDate?cobMonthOffset(p.startDate,x.dueDate):i;
    if(!isFinite(off)||off<0) off=i;
    if(off<lastOff) off=lastOff;
    lastOff=off;
    const nd=cobDueFor(p.startDate,p.paymentDay||1,off);
    if(nd&&nd!==x.dueDate){ store.updatePayment(x.id,{dueDate:nd}); n++; }
  });
  return n;
}

/* ---------------- vista: contenedor ---------------- */
function cobranzaBody(){
  if(!cobCan('ver')) return '<div class="cob"><div class="cob-panel"><div class="cob-panel-b">No tienes acceso a Cobranza. Pídeselo a Dirección.</div></div></div>';
  cobRemindDaily(cRows());
  if(cobSelClient && !store.client(cobSelClient)) cobSelClient='';
  /* La animación de entrada corre al abrir Cobranza o Bancos, no al cambiar de cliente (evita parpadeos). */
  const key=cobBanksOpen?'banks':cobGastosOpen?'gastos':cobEmpresasOpen?'empresas':cobPresupuestosOpen?'presupuestos':'main';
  if(key!==cobAnimKey){
    cobAnimKey=key; cobEntering=true; cobEnterUsed=false;
    if(typeof clearTimeout==='function') clearTimeout(cobEnterTimer);
    cobEnterTimer=setTimeout(()=>{ cobEntering=false; if(typeof document!=='undefined'&&document.querySelector){ const el=document.querySelector('.cob'); if(el) el.classList.remove('cob-enter'); } },1000);
  }
  /* la clase de entrada se emite una sola vez: una actualización en vivo dentro del
     primer segundo no debe reiniciar las animaciones (eso era el parpadeo). */
  const useEnter=cobEntering&&!cobEnterUsed;
  cobEnterUsed=true;
  const html='<div class="cob'+(useEnter?' cob-enter':'')+'">'+cobHeader()+(cobBanksOpen?cobBancosView():(cobGastosOpen&&typeof gastosView==='function'?gastosView():(cobEmpresasOpen&&typeof empresasView==='function'?empresasView():(cobPresupuestosOpen&&typeof presupuestosView==='function'?presupuestosView():(cobSelClient?cobClientView(cobSelClient):cobGlobalView())))))+cobModals()+'</div>';
  const animateKpis=useEnter;   // solo al entrar a la vista: las actualizaciones en vivo no reinician los números
  cobEntering=false;   // la entrada ya se incluyó en este render: no se repite al redibujar
  const sig=(html.match(/data-cobn="\d+"/g)||[]).join('|');
  if(animateKpis&&sig!==cobKpiSig){ cobKpiSig=sig; setTimeout(cobCountUp,60); }
  if(cobCliOpen) setTimeout(cobCliPlaceMenu,0);
  return html;
}

function cobHeader(){
  const clients=(store.d.clients||[]).filter(c=>c.activo!==false).sort((a,b)=>(a.name||'').localeCompare(b.name||''));
  const cur=clients.find(c=>c.id===cobSelClient);
  const cliDD=`<div class="cob-ctl">
      <label>Cliente</label>
      <div class="cob-dd">
        <button type="button" class="cob-dd-btn" onclick="cobCliToggle(event)" aria-haspopup="listbox" aria-expanded="${cobCliOpen?'true':'false'}">
          <span>${cur?cE(cur.name):'🌐 Todas las cuentas'}</span>
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>
        </button>
        ${cobCliOpen?`<div class="cob-dd-menu" role="listbox">${[['__global','🌐 Todas las cuentas']].concat(clients.map(c=>[c.id,c.name])).map(([id,nm])=>
          `<button type="button" role="option" aria-selected="${((id==='__global'&&!cobSelClient)||id===cobSelClient)?'true':'false'}" class="cob-dd-item${((id==='__global'&&!cobSelClient)||id===cobSelClient)?' on':''}" onclick="cobPickClient('${id}')">${cE(nm)}</button>`).join('')}</div>`:''}
      </div>
    </div>`;
  const R=cobReminders(cRows());
  const tip=R.criticos?`${R.criticos} recordatorio(s): ${R.vencidas.length} vencido(s), ${R.hoy.length} hoy, ${R.manana.length} mañana`:'Sin recordatorios urgentes';
  return `<div class="cob-top">
    <div class="cob-title">
      <span class="cob-eyebrow">CFDI 4.0 · Finanzas</span>
      <h2>Gestión de Finanzas</h2>
      <span class="cob-sub">Empresas, bancos, movimientos, conciliación, cobranza y presupuestos · <b>${cE(cobMe().name||'—')}</b> · ${cobRoleLabel()}</span>
    </div>
    <div class="cob-top-ctl">
      ${cliDD}
      ${typeof cobToggleEmpresas==='function'?`<button type="button" class="cob-remind${cobEmpresasOpen?' on':''}" onclick="cobToggleEmpresas()" title="Empresas y razones sociales" aria-label="Empresas">
        <span class="cob-remind-bell" aria-hidden="true">🏢</span><span class="cob-remind-txt">Empresas</span>
      </button>`:''}
      <button type="button" class="cob-remind${cobBanksOpen?' on':''}" onclick="cobToggleBancos()" title="Bancos, cuentas y tarjetas" aria-label="Bancos, cuentas y tarjetas">
        <span class="cob-remind-bell" aria-hidden="true">🏦</span><span class="cob-remind-txt">Bancos</span>
      </button>
      ${typeof cobToggleGastos==='function'?`<button type="button" class="cob-remind${cobGastosOpen?' on':''}" onclick="cobToggleGastos()" title="Movimientos: ingresos, egresos y transferencias" aria-label="Movimientos">
        <span class="cob-remind-bell" aria-hidden="true">💸</span><span class="cob-remind-txt">Movimientos</span>
      </button>`:''}
      ${typeof cobOpenConciliacion==='function'?`<button type="button" class="cob-remind" onclick="cobOpenConciliacion()" title="Conciliar movimientos bancarios con facturas y gastos" aria-label="Conciliación">
        <span class="cob-remind-bell" aria-hidden="true">⇄</span><span class="cob-remind-txt">Conciliación</span>
      </button>`:''}
      <button type="button" class="cob-remind${!cobEmpresasOpen&&!cobBanksOpen&&!cobGastosOpen&&!cobPresupuestosOpen?' on':''}" onclick="cobGoCobranza()" title="Planes de cobro por cliente, facturas y vencimientos" aria-label="Cobranza">
        <span class="cob-remind-bell" aria-hidden="true">💰</span><span class="cob-remind-txt">Cobranza</span>
      </button>
      ${typeof cobTogglePresupuestos==='function'?`<button type="button" class="cob-remind${cobPresupuestosOpen?' on':''}" onclick="cobTogglePresupuestos()" title="Presupuesto mensual por categoría" aria-label="Presupuestos">
        <span class="cob-remind-bell" aria-hidden="true">🎯</span><span class="cob-remind-txt">Presupuestos</span>
      </button>`:''}
      <button type="button" class="cob-remind${R.criticos?' has':''}" onclick="cobShowReminders()" title="${tip}" aria-label="${tip}">
        <span class="cob-remind-bell" aria-hidden="true">🔔</span><span class="cob-remind-txt">Recordatorios</span>${R.criticos?`<span class="cob-remind-n">${R.criticos}</span>`:''}
      </button>
      <label class="cob-toggle" title="Consolidado de todas las cuentas">
        <input type="checkbox" ${cobSelClient?'':'checked'} onchange="cobToggleGlobal(this.checked)">
        <span>Vista Global (Todas las cuentas)</span>
      </label>
    </div>
  </div>`;
}

/* ---------------- vista global ---------------- */
/* --- utilidades del resumen por cliente --- */
function cobCliAvatar(name){
  const s=String(name||'?').trim();
  let h=0; for(let i=0;i<s.length;i++) h=(h*31+s.charCodeAt(i))%360;
  const ini=s.split(/\s+/).map(w=>w[0]).slice(0,2).join('').toUpperCase()||'?';
  return `<span class="cob-cli-av" style="background:hsl(${h},52%,62%)" aria-hidden="true">${cE(ini)}</span>`;
}
function cobCliQSet(v){
  cobCliQ=v; render();
  const el=document.getElementById('cob-cliq');
  if(el){ el.focus(); try{ el.setSelectionRange(v.length,v.length); }catch(_){} }
}
function cobCliFilterSet(f){ cobCliFilter=f; render(); }
function cobDaysTo(iso){
  const d=cDate(iso); if(!d) return null;
  const t0=new Date(); t0.setHours(0,0,0,0);
  return Math.round((d-t0)/86400000);
}
function cobCliLastAbono(cr){
  let best=null;
  (cr||[]).forEach(r=>(r.x.abonos||[]).forEach(a=>{ const f=String(a.fecha||''); if(!best||f>String(best.fecha||'')) best=a; }));
  return best;
}
function cobCliMailUrl(id){
  const c=store.client(id)||{};
  const cr=cRows().filter(r=>r.c.id===id&&!cCancelada(r.x)&&cSaldo(r.x)>0.5).sort((a,b)=>(a.x.dueDate||'')<(b.x.dueDate||'')?-1:1);
  const p=(c.people||[]).find(x=>x.email)||{};
  if(!p.email) return '';
  const saldo=cr.reduce((n,r)=>n+cSaldo(r.x),0);
  const lines=cr.slice(0,25).map(r=>'- '+(r.x.dueDate||'sin fecha')+' · '+cMoney(cSaldo(r.x))+(r.x.factura&&r.x.factura.uuid?' · UUID '+r.x.factura.uuid:''));
  const body=['Hola'+(p.name?' '+String(p.name).split(' ')[0]:'')+',','','Compartimos el estado de cuenta de '+c.name+'.','Saldo pendiente: '+cMoney(saldo),'']
    .concat(lines).concat(['','Quedamos atentos.','Nuwek']).join('\n');
  return 'mailto:'+String(p.email).trim()+'?subject='+encodeURIComponent('Cobranza · '+c.name)+'&body='+encodeURIComponent(body);
}
function cobCliMail(id){
  const url=cobCliMailUrl(id);
  if(!url){ if(typeof shareToast==='function') shareToast('Este cliente no tiene correo registrado.'); return; }
  try{ window.location.href=url; }catch(_){}
}
function cobCliData(c){
  const cr=cRows().filter(r=>r.c.id===c.id);
  const saldo=cr.reduce((n,r)=>n+cSaldo(r.x),0);
  const vv=cr.filter(r=>cVencida(r.x)).reduce((n,r)=>n+cSaldo(r.x),0);
  const nVenc=cr.filter(r=>cVencida(r.x)).length;
  const nd=cNextDue(cr);
  const last=cobCliLastAbono(cr);
  const contratado=cr.filter(r=>!cCancelada(r.x)).reduce((n,r)=>n+cBase(r.x),0);
  const cobrado=cr.filter(r=>!cCancelada(r.x)).reduce((n,r)=>n+cAbonado(r.x),0);
  let est='Al corriente', cls='pendiente';
  if(!cr.length){ est='Sin calendario'; cls='cancelada'; }
  else if(vv>0){ est='Con vencidos'; cls='vencida'; }
  else if(saldo<=0.5){ est='Liquidado'; cls='pagada'; }
  return {c,cr,saldo,vv,nVenc,nd,last,est,cls,contratado,cobrado};
}
function cobGlobalView(){
  const rows=cRows();
  /* también se listan clientes inactivos si tienen pagos: así la tabla cuadra con los KPIs */
  const clients=(store.d.clients||[]).filter(c=>c.activo!==false||rows.some(r=>r.c.id===c.id))
    .slice().sort((a,b)=>((a.activo===false)-(b.activo===false))||String(a.name||'').localeCompare(String(b.name||'')));
  const activeClients=clients.filter(c=>store.projectsOf(c.id).some(cActivo));
  const porCobrar=rows.reduce((n,r)=>n+cSaldo(r.x),0);
  const cobrado=rows.reduce((n,r)=>n+cAbonado(r.x),0);
  const cobMes=cCobradoMes(rows);
  const v=cBucketVencido(rows);
  const contratado=rows.reduce((n,r)=>n+cBase(r.x),0);
  const pctCobTotal=contratado?Math.min(100,Math.round(cobrado/contratado*100)):0;
  const pctVencTotal=porCobrar?Math.min(100,Math.round(v.total/porCobrar*100)):0;
  const hoyK=todayISO(), semK=cobWeekRange(hoyK);
  const sumPerK=list=>{ const p=list.filter(r=>cSaldo(r.x)>0.5); return {n:p.length,m:p.reduce((n,r)=>n+cSaldo(r.x),0)}; };
  const sHoyK=sumPerK(rows.filter(r=>r.x.dueDate===hoyK));
  const sSemK=sumPerK(rows.filter(r=>r.x.dueDate>hoyK&&r.x.dueDate<=semK[6]));
  const sMesK=sumPerK(rows.filter(r=>(r.x.dueDate||'').slice(0,7)===hoyK.slice(0,7)));
  const sRestoK={n:Math.max(0,sMesK.n-sHoyK.n-sSemK.n),m:Math.max(0,sMesK.m-sHoyK.m-sSemK.m)};   // lo demás del mes (antes y después de esta semana)
  /* filas de detalle con punto de color, conteo, monto y barra proporcional */
  const maxOf=a=>Math.max(1,...a.map(x=>+x||0));
  const krow=(lab,cnt,amt,pct,cls)=>`<div class="cob-krow">
    <span class="cob-kdot ${cls}"></span>
    <div class="cob-klab"><b>${lab}</b><small>${cnt}</small></div>
    <div class="cob-kright"><span class="cob-kamt">${cMoney(amt)}</span><div class="cob-kbar"><i class="${cls}" style="width:${amt>0?Math.max(3,Math.round(pct)):0}%"></i></div></div>
  </div>`;
  const mxVen=Math.max(v.d1,v.d2,v.d3,1);
  const kpis=`<div class="cob-kpis">
    <div class="cob-kpi"><div class="lab">💰 Total por cobrar</div><div class="big">${cKpiNum(porCobrar)}</div><div class="sub">contratado <b>${cMoney(contratado)}</b></div>
      <div class="cob-track"><i style="width:${contratado?Math.min(100,Math.round(cobrado/contratado*100)):0}%;background:var(--cob-green)"></i></div>
      <div class="cob-leg"><span><i class="cob-dot" style="background:var(--cob-green)"></i>Cobrado ${cMoney(cobrado)} · ${pctCobTotal}%</span><span>Cobrado este mes <b>${cMoney(cobMes)}</b> · ${cMesCorto(todayISO().slice(0,7))}</span></div></div>
    <div class="cob-kpi cob-kpi-cobros"><div class="lab">🗓 Cobros por vencer</div>
      <div class="big">${cKpiNum(sMesK.m)}</div><div class="sub">${sMesK.n} cobro(s) programado(s) para este mes</div>
      ${krow('Hoy',sHoyK.n+' cobro'+(sHoyK.n===1?'':'s'),sHoyK.m,sHoyK.m/maxOf([sHoyK.m,sSemK.m,sRestoK.m])*100,'gold')}
      ${krow('Esta semana',sSemK.n+' cobro'+(sSemK.n===1?'':'s'),sSemK.m,sSemK.m/maxOf([sHoyK.m,sSemK.m,sRestoK.m])*100,'gold')}
      ${krow('Resto del mes',sRestoK.n+' cobro'+(sRestoK.n===1?'':'s'),sRestoK.m,sRestoK.m/maxOf([sHoyK.m,sSemK.m,sRestoK.m])*100,'gold2')}
      <a class="cob-kfoot" onclick="cobVerCalendario()">Ver calendario de cobros →</a></div>
    <div class="cob-kpi k-red"><div class="lab">⚠ Vencido</div><div class="big">${cKpiNum(v.total)}</div><div class="sub">${v.n} factura(s) vencida(s) · ${pctVencTotal}% del saldo total</div>
      ${krow('1–30 días',v.n1+' factura(s)',v.d1,v.d1/mxVen*100,'red1')}
      ${krow('31–60 días',v.n2+' factura(s)',v.d2,v.d2/mxVen*100,'red2')}
      ${krow('+60 días',v.n3+' factura(s)',v.d3,v.d3/mxVen*100,'red3')}
      <a class="cob-kfoot" onclick="cobVerVencidos()">Ver ${v.n} facturas vencidas →</a></div>
  </div>`;

  /* ---- resumen por cliente: búsqueda, filtros, totales y tabla ---- */
  const cliData=clients.map(c=>cobCliData(c));
  const q=cobCliQ.trim().toLowerCase();
  const base=cliData.filter(x=>!q||String(x.c.name||'').toLowerCase().indexOf(q)>=0||String(x.c.rfc||'').toLowerCase().indexOf(q)>=0);
  const counts={todos:base.length,vencidos:base.filter(x=>x.vv>0).length,liquidados:base.filter(x=>x.cr.length&&x.saldo<=0.5).length};
  const list=base.filter(x=>cobCliFilter==='vencidos'?x.vv>0:cobCliFilter==='liquidados'?(x.cr.length&&x.saldo<=0.5):true);
  const totSaldo=list.reduce((n,x)=>n+x.saldo,0), totVenc=list.reduce((n,x)=>n+x.vv,0);
  const chips=[['todos','Todos'],['vencidos','Con vencidos'],['liquidados','Liquidados']]
    .map(([k,l])=>`<button type="button" class="cob-fchip${cobCliFilter===k?' on':''}" onclick="cobCliFilterSet('${k}')">${l} <span class="n">${counts[k]}</span></button>`).join('');
  const table=`<div class="cob-panel cob-cli-panel">
    <div class="cob-panel-h"><h3>Resumen por cliente</h3><span class="cob-mut" style="font-size:.72rem">Clic en un cliente para entrar a su cobranza</span></div>
    <div class="cob-panel-b" style="padding:10px 12px 12px">
      <div class="cob-cli-bar">
        <div class="cob-search" style="max-width:260px"><input id="cob-cliq" type="search" placeholder="Buscar cliente o RFC…" value="${cE(cobCliQ)}" oninput="cobCliQSet(this.value)"></div>
        <div class="cob-chips">${chips}</div>
        <div class="cob-cli-sum">
          <span>Saldo total por cobrar: <b>${cMoney(totSaldo)}</b></span>
          <span class="red">Total vencido: <b>${cMoney(totVenc)}</b></span>
        </div>
      </div>
      <div class="cob-cli-scroll">
      <table class="cob-tbl cob-cli-tbl"><thead><tr><th>Cliente</th><th>Estado</th><th class="num">Saldo por cobrar</th><th class="num">Vencido</th><th>Próximo vencimiento</th><th>Último abono</th><th class="num">Acciones</th></tr></thead><tbody>
      ${list.map(x=>{
        /* barra de avance de cobro con colorimetría financiera:
           verde = casi liquidado/liquidado · ámbar = a medias · naranja = bajo · rojo = apenas empieza */
        const liq=x.cr.length&&x.saldo<=0.5&&x.contratado>0;
        const pctCob=x.contratado>0?(liq?100:Math.min(100,Math.round(x.cobrado/x.contratado*100))):0;
        const barCls=x.contratado<=0?'none':(liq||pctCob>=75?'ok':pctCob>=50?'mid':pctCob>=25?'low':'bad');
        const barTip=x.contratado>0?`${pctCob}% cobrado (${cMoney(x.cobrado)} de ${cMoney(x.contratado)})`:'Sin monto contratado';
        const dd=cobDaysTo(x.nd);
        const nd=x.nd?`${cFechaCorta(x.nd)}<div class="cob-cli-sub${dd<0?' late':''}">${dd===0?'Hoy':dd<0?'⏰ Hace '+Math.abs(dd)+' días':'En '+dd+' días'}</div>`:'<span class="cob-mut">—</span>';
        const mail=!!cobCliMailUrl(x.c.id);
        return `<tr onclick="cobPickClient('${x.c.id}')" style="cursor:pointer">
          <td><div class="cob-cli-name">${cobCliAvatar(x.c.name)}<div><b>${cE(x.c.name)}${x.c.activo===false?' <span class="cob-tag-inact">inactivo</span>':''}${!x.c.rfc?'<span class="cob-tag-rfc">⚠ Sin RFC</span>':''}</b>
            <div class="cob-cli-sub">${x.cr.length} factura(s) · ${x.nVenc} vencida(s)</div></div></div></td>
          <td><span class="cob-badge ${x.cls}">${x.est}</span></td>
          <td class="num"><b>${cMoney(x.saldo)}</b><div class="cob-saldo-bar-wrap" title="${barTip}"><div class="cob-saldo-bar"><i class="${barCls}" style="width:${pctCob}%;${x.contratado>0?'min-width:5px':''}"></i></div><span class="cob-saldo-pct">${x.contratado>0?pctCob+'%':'—'}</span></div></td>
          <td class="num" style="color:${x.vv?'var(--cob-red)':'var(--cob-mut)'};font-weight:${x.vv?'700':'400'}">${x.vv?cMoney(x.vv):'—'}</td>
          <td>${nd}</td>
          <td>${x.last?`${cMoney(x.last.monto)}<div class="cob-cli-sub">${cFechaCorta(x.last.fecha)}</div>`:'<span class="cob-mut">—</span>'}</td>
          <td class="num"><div class="cob-cli-acts">
            <button class="cob-icon" title="${mail?'Enviar estado de cuenta por correo':'Sin correo registrado'}" onclick="event.stopPropagation();cobCliMail('${x.c.id}')" ${mail?'':'disabled'}>✉️</button>
            <button class="cob-icon" title="Recordatorios de cobranza" onclick="event.stopPropagation();cobShowReminders()">🔔</button>
            <button class="cob-btn sm ghost" onclick="event.stopPropagation();cobPickClient('${x.c.id}')">Ver →</button>
          </div></td>
        </tr>`;
      }).join('')||`<tr><td colspan="7" class="cob-tbl-empty">Ningún cliente coincide con la búsqueda.</td></tr>`}
      </tbody></table></div>
    </div>
  </div>`;

  const gtabs=`<div class="cob-tabs" style="margin-bottom:12px"><button class="${cobGlobalTab==='panel'?'on':''}" onclick="cobGlobalTabSet('panel')">🗂 Panel</button><button class="${cobGlobalTab==='clientes'?'on':''}" onclick="cobGlobalTabSet('clientes')">👥 Clientes <span class="cob-tab-badge">${clients.length}</span></button></div>`;
  return kpis+gtabs+(cobGlobalTab==='clientes'?table:`<div class="cob-grid2">
    <div>${cobCalendar(rows,'todas las cuentas')}</div>
    <div>${cobSidePanel(rows)}</div>
  </div>`);
}

/* ---------------- vista por cliente ---------------- */
/* ---------------- vista por cliente ---------------- */
let cobCliTab='todos', cobPlanQ='', cobGlobalTab='panel';
function cobCliTabSet(t){ cobCliTab=t||'todos'; render(); cobScrollTo('.cob-plan','start'); }
function cobGlobalTabSet(t){ cobGlobalTab=t||'panel'; render(); cobScrollTop(); }
function cobVerVencidos(){ cobCliFilter='vencidos'; cobGlobalTab='clientes'; render(); }
function cobVerCalendario(){ const el=document.getElementById('cob-cal-panel'); if(el) el.scrollIntoView({behavior:'smooth',block:'start'}); }
function cobPlanQSet(v){
  cobPlanQ=v; render();
  const el=document.getElementById('cob-planq');
  if(el){ el.focus(); try{ el.setSelectionRange(v.length,v.length); }catch(_){} }
}
function cobOpenContract(cid){ if(!cobCanAjustes()){ alert('Tu perfil no puede editar el contrato: solo Estrella puede ajustar el contrato y el esquema fiscal.'); return; } cobModal={kind:'contrato', cid}; render(); }
function cobDateDash(iso){
  const d=cDate(iso); if(!d) return '—';
  return d.toLocaleDateString('es-MX',{day:'2-digit',month:'short',year:'numeric'}).replace(/\s+/g,'-').replace(/\./g,'');
}
function cobParcMap(cid){
  const m={};
  store.projectsOf(cid).forEach(pp=>{
    const pays=store.paymentsOf(pp.id).slice().sort((a,b)=>(a.dueDate||'')<(b.dueDate||'')?-1:(a.dueDate||'')>(b.dueDate||'')?1:0);
    pays.forEach((y,i)=>{ m[y.id]={i:i+1,n:pays.length}; });
  });
  return m;
}
function cobCliAlert(rows,c){
  const venc=rows.filter(r=>!cCancelada(r.x)&&cSaldo(r.x)>0.5&&cVencida(r.x)).sort((a,b)=>(a.x.dueDate||'')<(b.x.dueDate||'')?-1:1);
  if(!venc.length) return '';
  const total=venc.reduce((n,r)=>n+cSaldo(r.x),0), parc=cobParcMap(c.id)[venc[0].x.id]||{};
  return `<div class="cob-cli-alert">💡 <div>
    <b>Tienes ${venc.length} pago(s) vencido(s) por cobrar de este contrato (Total vencido: ${cMoney(total)} MXN).</b>
    <div>Acción prioritaria: Registrar pago y generar Complemento de Pago (REP 2.0) de la parcialidad ${parc.i||'?'}/${parc.n||'?'} (${cFechaCorta(venc[0].x.dueDate)}).</div>
  </div></div>`;
}
function cobClientKpis(rows,p){
  const hoy=todayISO();
  const contratado=rows.reduce((n,r)=>n+cBase(r.x),0);
  const cobrado=rows.reduce((n,r)=>n+cAbonado(r.x),0);
  const pct=contratado?Math.min(100,Math.round(cobrado/contratado*100)):0;
  const pagadas=rows.filter(r=>!cCancelada(r.x)&&cSaldo(r.x)<=0.5).length;
  const mens=p?+p.monthlyPay||0:0;
  const v=cBucketVencido(rows);
  const vencRows=rows.filter(r=>!cCancelada(r.x)&&cSaldo(r.x)>0.5&&cVencida(r.x));
  const atrasos=vencRows.map(r=>Math.max(0,Math.abs(cDays(hoy,r.x.dueDate)||0))).sort((a,b)=>a-b);
  const minD=atrasos.length?atrasos[0]:0, maxD=atrasos.length?atrasos[atrasos.length-1]:0;
  const futRows=rows.filter(r=>!cCancelada(r.x)&&cSaldo(r.x)>0.5&&!cVencida(r.x));
  const futTotal=futRows.reduce((n,r)=>n+cSaldo(r.x),0);
  const nextFut=futRows.filter(r=>r.x.dueDate).sort((a,b)=>(a.x.dueDate||'')<(b.x.dueDate||'')?-1:1)[0]||null;
  const firstVenc=vencRows.slice().sort((a,b)=>(a.x.dueDate||'')<(b.x.dueDate||'')?-1:1)[0];
  return `<div class="cob-cli-kpis">
    <div class="cob-cli-kpi">
      <div class="lab">Ingresos</div>
      <div class="big">${cMoney(cobrado)} <small>MXN</small></div>
      <div class="sub">de ${cMoney(contratado)} · <span class="tag">${pct}% cobrado</span></div>
      <div class="barpct">${pct}% completado</div>
      <div class="bar"><i style="width:${pct}%"></i></div>
      <div class="foot">${pagadas} de ${rows.length} mensualidades${mens?` de ${cMoney(mens)}`:''} · IVA incl.</div>
    </div>
    <div class="cob-cli-kpi red">
      <div class="lab">Total vencido (deuda exigible)</div>
      <div class="big">${cMoney(v.total)} <small>MXN</small></div>
      <div class="tag red">⚠ ${vencRows.length} parcialidades atrasadas</div>
      <div class="foot">${vencRows.length?`De ${minD===maxD?minD:minD+' a '+maxD} días de retraso · Requiere gestión`:'Sin atrasos'}</div>
    </div>
    <div class="cob-cli-kpi blue">
      <div class="lab">Por vencer (vigente)</div>
      <div class="big">${cMoney(futTotal)} <small>MXN</small></div>
      <div class="tag amber">📅 ${futRows.length} mensualidades futuras</div>
      <div class="foot">${nextFut?`Próximo cobro: ${cobDateDash(nextFut.x.dueDate)} (${cMoney(cSaldo(nextFut.x))})`:'Sin cobros futuros'}</div>
    </div>
    <div class="cob-cli-kpi orange">
      <div class="lab">Primer atraso / antigüedad</div>
      <div class="big">${maxD} días</div>
      <div class="sub">de atraso acumulando ${cMoney(v.total)}</div>
      ${firstVenc?`<div class="tag amber">⏳ 1er vencido: ${cMoney(cSaldo(firstVenc.x))}</div>`:''}
      <div class="foot">${firstVenc?`Del ${cobDateDash(firstVenc.x.dueDate)} al ${cobDateDash(hoy)} (Hoy)`:'Sin vencimientos atrasados'}</div>
    </div>
  </div>`;
}
function cobClientSide(c,p,rows){
  const canC=cobCan('contrato'), canF=cobCan('fechas');
  const projs=store.projectsOf(c.id).filter(cActivo);
  const reg=c.regimenFiscal?(COB_REGIMEN[c.regimenFiscal]||c.regimenFiscal):'—';
  const uso=c.usoCFDI?(COB_USO_CFDI[c.usoCFDI]||c.usoCFDI):'—';
  const met=c.metodoPago||'PPD', form=c.formaPago||'99';
  const rfc=(c.rfc||'').toUpperCase();
  const cp=(String(c.location||'').match(/\b\d{5}\b/)||[])[0]||'';
  const dl=list=>`<dl>${list.map(([k,x])=>`<dt>${k}</dt><dd>${x}</dd>`).join('')}</dl>`;
  return `<aside class="cob-cli-side">
    <h4>Resumen del Contrato y Cliente</h4>
    <div class="cob-cli-box"><h5>Datos del Contrato</h5>
      ${dl([
        ['Proyecto', projs.length>1?`<select onchange="cobPickProject(this.value)">${projs.map(pp=>`<option value="${cE(pp.id)}" ${p&&pp.id===p.id?'selected':''}>${cE(pp.name)}</option>`).join('')}</select>`:(p?cE(p.name):'—')],
        ['Inicio', p&&p.startDate?cFechaCorta(p.startDate):'—'],
        ['Día de cobro', p?`${p.paymentDay||1} de cada mes (${p.months||0} meses)`:'—'],
        ['Pago mensual', p?cMoney(p.monthlyPay):'—'],
        ['Precio contratado', p?cMoney(store.paymentsOf(p.id).reduce((n,x)=>n+cBase(x),0)):'—'],
        ['Esquema IVA', 'IVA 16% incluido']
      ])}
    </div>
    <div class="cob-cli-box"><h5>Datos Fiscales (SAT CFDI 4.0)</h5>
      ${dl([
        ['Cliente', cE(c.name)],
        ['RFC', c.rfc?cE(rfc)+(rfc==='XAXX010101000'?' · RFC Genérico':''):'sin registrar'],
        ['C.P. Fiscal', cp||'—'],
        ['Régimen', cE(reg)],
        ['Uso CFDI', cE(uso)],
        ['Método de pago', cE(met)+' · '+(met==='PPD'?'Pago en parcialidades':'Pago en una exhibición')],
        ['Forma de pago', cE(COB_FORMA_PAGO[form]||form)]
      ])}
    </div>
    ${rfc==='XAXX010101000'?'<div class="cob-cli-note">ℹ CFDI 4.0: RFC Genérico activo. Pendiente confirmar el RFC real del cliente.</div>':''}
    ${cobCanAjustes()?`<button class="cob-cli-edit" onclick="cobOpenContract('${c.id}')">✏️ Editar contrato y esquema fiscal</button>`:''}
  </aside>`;
}
function cobClientPlan(rows,c,parcMap){
  const cnt={
    todos:rows.length,
    vencidos:rows.filter(r=>!cCancelada(r.x)&&cSaldo(r.x)>0.5&&cVencida(r.x)).length,
    porvencer:rows.filter(r=>!cCancelada(r.x)&&cSaldo(r.x)>0.5&&!cVencida(r.x)).length,
    pagados:rows.filter(r=>cSaldo(r.x)<=0.5).length
  };
  let list=rows;
  if(cobCliTab==='vencidos') list=rows.filter(r=>!cCancelada(r.x)&&cSaldo(r.x)>0.5&&cVencida(r.x));
  else if(cobCliTab==='porvencer') list=rows.filter(r=>!cCancelada(r.x)&&cSaldo(r.x)>0.5&&!cVencida(r.x));
  else if(cobCliTab==='pagados') list=rows.filter(r=>cSaldo(r.x)<=0.5);
  const q=cobPlanQ.trim().toLowerCase();
  if(q) list=list.filter(r=>[r.p.name,r.x.dueDate,r.x.nota,(r.x.factura||{}).uuid,(r.x.factura||{}).folio].filter(Boolean).join(' ').toLowerCase().indexOf(q)>=0);
  list=list.slice().sort((a,b)=>(a.x.dueDate||'')<(b.x.dueDate||'')?-1:(a.x.dueDate||'')>(b.x.dueDate||'')?1:0);
  const of=rows.map(r=>r.x.factura).filter(f=>f&&(f.uuid||f.folio))[0]||null;
  const origin=of
    ?`<div class="cob-origin">🧾 Factura Origen CFDI 4.0 vinculada: <b>Folio ${cE(of.folio||of.serie||String(of.uuid||'').slice(0,8))}</b> · <b>${cMoney(of.total||0)} MXN</b> (Método: <b>${cE(of.metodoPago||'PPD')}</b> · Forma: <b>${cE(COB_FORMA_PAGO[of.formaPago]||of.formaPago||'Por definir')}</b>) · Timbrada SAT</div>`
    :`<div class="cob-origin">🧾 Sin factura origen vinculada. Carga el XML de la primera obligación para vincularla.</div>`;
  const tabs=[['todos','Todos los cobros'],['vencidos','Vencidos'],['porvencer','Por vencer'],['pagados','Pagados']];
  return `<div class="cob-panel cob-plan">
    <div class="cob-panel-h"><h3>Plan de Cobros y Facturas</h3>
      <div style="display:flex;gap:8px;align-items:center">
      ${rows.some(r=>!cCancelada(r.x)&&cSaldo(r.x)>0.5)?`<button class="cob-btn sm" onclick="cobOpenFac('${c.id}')" title="Borrador de factura por proyecto o grupal">🧾 Facturar</button>`:''}
      <div class="cob-search" style="max-width:240px"><input id="cob-planq" type="search" placeholder="Buscar…" value="${cE(cobPlanQ)}" oninput="cobPlanQSet(this.value)"></div></div></div>
    <div class="cob-panel-b">
      <div class="cob-plan-tabs">${tabs.map(([k,l])=>`<button class="${cobCliTab===k?'on':''}" onclick="cobCliTabSet('${k}')">${l} <span>${cnt[k]||0}</span></button>`).join('')}</div>
      ${origin}
      <div class="cob-plan-wrap"><table class="cob-tbl cob-plan-tbl"><thead><tr><th>Parc.</th><th>Fecha cobro</th><th>Concepto</th><th>Estado</th><th class="num">Monto (IVA inc.)</th><th>Complemento de pago (REP 2.0)</th><th class="num">Acciones</th></tr></thead><tbody>
        ${list.length?list.map(r=>cobPlanRow(r,parcMap[r.x.id]||{})).join(''):'<tr><td colspan="7" class="cob-tbl-empty">Nada en esta pestaña.</td></tr>'}
      </tbody></table></div>
    </div>
  </div>`;
}
/* Etiqueta visible según bonos: "Bono N pagado" mientras va por partes y
   "Pago completado" al liquidarse. El estado interno no cambia (pagada/parcial). */
function cobBonoLabel(x){
  const ab=x.abonos||[];
  const reg=ab.filter(a=>!a.extra).length;
  const ext=ab.filter(a=>a.extra).length;
  const arr=+x.arrastre||0;
  if(cCancelada(x)) return null;
  if(cSaldo(x)<=0.5){
    let sub='';
    if(reg>1) sub='en '+reg+' bonos';
    else if(reg===1&&arr>0.5) sub='1 bono + traslado';
    else if(reg===1) sub='en 1 pago';
    else if(arr>0.5) sub='cubierto por traslado';
    if(ext>0) sub=(sub?sub+' · ':'')+(ext>1?ext+' bonos extra':'con bono extra');
    return {txt:'Pago completado',cls:'pagada',sub};
  }
  if(reg>0){
    const dd=x.dueDate?cDays(todayISO(),x.dueDate):null;
    let sub='Saldo '+cMoney(cSaldo(x));
    if(dd!=null&&dd<0) sub='Vencido · '+Math.abs(dd)+' días de atraso · '+sub;
    else if(dd===0) sub='Vence hoy · '+sub;
    else if(dd!=null) sub=sub+' · en '+dd+' días';
    if(ext>0) sub+=' · bono extra';
    return {txt:'Bono '+reg+' pagado',cls:(dd!=null&&dd<0)?'vencida':'parcial',sub};
  }
  return null;
}
/* Estado visible completo de una obligación (plan de cobros y detalle). */
function cobEstadoPlan(x){
  if(cCancelada(x)) return {txt:'Cancelada',cls:'cancelada',sub:''};
  const bono=cobBonoLabel(x); if(bono) return bono;
  const dd=x.dueDate?cDays(todayISO(),x.dueDate):null;
  if(dd!=null&&dd<0) return {txt:'Vencido · '+Math.abs(dd)+' días de atraso',cls:'vencida',sub:''};
  if(dd===0) return {txt:'Vence hoy',cls:'vencida',sub:''};
  if(dd!=null) return {txt:'Por vencer (en '+dd+' días)',cls:'facturado',sub:''};
  return {txt:'Pendiente',cls:'pendiente',sub:''};
}
function cobPlanRow(r,parc){
  const x=r.x, p=r.p, f=x.factura||{};
  const dd=x.dueDate?cDays(todayISO(),x.dueDate):null;
  const pagada=cSaldo(x)<=0.5, cancel=cCancelada(x);
  const est=cobEstadoPlan(x);
  const estTxt=est.txt, estCls=est.cls, estSub=est.sub||'';
  const reps=x.rep||[], ab=(x.abonos||[]).length, par=`Parcialidad ${parc.i||'?'}/${parc.n||'?'}`;
  let rep;
  if(reps.length) rep=`<span class="cob-rep ok">✓ REP cargado</span><div class="cob-tbl-sub">${par}</div>`;
  else if(ab) rep=`<span class="cob-rep falta">⚠ Falta REP</span><div class="cob-tbl-sub">${par}</div>`;
  else if(f.uuid&&dd>0) rep=`<span class="cob-rep prog">Programada</span><div class="cob-tbl-sub">${par}</div>`;
  else rep=`<span class="cob-rep none">Pendiente de pago</span>`;
  const pri=(!cancel&&!pagada)
    ?`<button class="cob-btn sm" onclick="cobOpenAbono('${x.id}')">${ab?'＋ Otro abono':'⚡ Registrar pago'}${f.uuid&&!ab?' + REP':''}</button>`
    :`<button class="cob-btn sm ghost" onclick="cobOpenInv('${x.id}')">Ver detalle</button>${(!cancel&&cobCan('abonar'))?`<button class="cob-btn sm ghost cob-bono-btn" title="Registrar un pago extra sobre esta obligación liquidada" onclick="cobOpenAbono('${x.id}',true)">🎁 Bono</button>`:''}`;
  return `<tr id="cob-inv-${x.id}"${cobHl===x.id?' class="hl"':''}>
    <td><b>${parc.i||'?'}/${parc.n||'?'}</b></td>
    <td>${x.dueDate?cobDateDash(x.dueDate):'—'}</td>
    <td>Mensualidad ${parc.i||''} · ${cE(p.name)}</td>
    <td><span class="cob-badge ${estCls}">${estTxt}</span>${estSub?`<div class="cob-tbl-sub">${estSub}</div>`:''}</td>
    <td class="num"><b>${cMoney(+x.amount||0)}</b> <small>MXN</small></td>
    <td>${rep}</td>
    <td class="num"><div class="cob-plan-acts">${pri}<button class="cob-dots-btn" title="Más acciones" onclick="cobInvMenu(event,'${x.id}')">⋯</button></div></td>
  </tr>`;
}
/* menú flotante de acciones (no lo recorta la tabla) */
let cobPopEsc=null;
function cobPopClose(){
  const m=document.getElementById('cob-pop-menu'); if(m&&m.parentNode) m.parentNode.removeChild(m);
  if(cobPopEsc){ try{ document.removeEventListener('keydown',cobPopEsc,true); }catch(_){} cobPopEsc=null; }
}
function cobPopOutside(e){ if(e&&e.target&&e.target.closest&&e.target.closest('.cob-bmenu')) return; cobPopClose(); }
function cobPopOpen(ev,items){
  if(ev){ ev.stopPropagation(); ev.preventDefault(); }
  cobPopClose();
  const btn=ev&&ev.currentTarget; if(!btn) return;
  const r=btn.getBoundingClientRect();
  const m=document.createElement('div'); m.className='cob-bmenu'; m.id='cob-pop-menu';
  m.style.cssText='position:fixed;z-index:9000;right:'+Math.max(8,Math.round(window.innerWidth-r.right))+'px;top:'+(r.bottom+4)+'px';
  m.innerHTML=items.map(it=>`<button class="${it.danger?'danger':''}" onclick="cobPopClose();${it.fn}">${it.label}</button>`).join('');
  document.body.appendChild(m);
  const mh=m.offsetHeight||150;
  if(r.bottom+4+mh>window.innerHeight-8) m.style.top=Math.max(8,Math.round(r.top-4-mh))+'px';
  cobPopEsc=e=>{ if(e.key==='Escape') cobPopClose(); };
  try{ document.addEventListener('keydown',cobPopEsc,true); }catch(_){}
  setTimeout(()=>{ try{ document.addEventListener('click',cobPopOutside,{once:true}); }catch(_){} },0);
}
function cobInvMenu(ev,xid){
  const r=cRowOf(xid); if(!r) return;
  const x=r.x, f=x.factura||{}, items=[];
  if(cobCan('abonar')&&!cCancelada(x)&&cSaldo(x)>0.5) items.push({label:(x.abonos||[]).length?'＋ Registrar otro abono':'＋ Registrar abono', fn:`cobOpenAbono('${xid}')`});
  items.push(f.uuid?{label:'🔑 Ver XML', fn:`cobOpenXml('${xid}')`}:{label:'📥 Cargar XML', fn:`cobOpenXml('${xid}')`});
  if(cobCan('contrato')||cobCan('fechas')) items.push({label:'✏️ Editar obligación', fn:`cobOpenEdit('${xid}')`});
  if((x.rep||[]).length) items.push({label:'📄 Ver complementos', fn:`cobOpenRep('${xid}')`});
  if((f.uuid||f.folio)&&!cCancelada(x)) items.push({label:'⛔ Cancelar factura', fn:`cobOpenCancel('${xid}')`, danger:true});
  cobPopOpen(ev,items);
}
function cobClientView(cid){
  const c=store.client(cid)||{name:'—'};
  const projs=store.projectsOf(cid).filter(cActivo);
  if(!projs.some(p=>p.id===cobProjId)) cobProjId=projs.length?projs[0].id:'';
  const p=store.project(cobProjId)||projs[0]||null;
  const rows=cRows().filter(r=>r.c.id===cid);
  const parcMap=cobParcMap(cid);
  const venc=rows.filter(r=>!cCancelada(r.x)&&cSaldo(r.x)>0.5&&cVencida(r.x)).sort((a,b)=>(a.x.dueDate||'')<(b.x.dueDate||'')?-1:1);
  const first=venc[0]||rows.find(r=>!cCancelada(r.x)&&cSaldo(r.x)>0.5)||null;
  const rfc=(c.rfc||'').toUpperCase();
  const cp=(String(c.location||'').match(/\b\d{5}\b/)||[])[0]||'';
  const pills=[`RFC: ${cE(rfc||'sin registrar')}`].concat(rfc==='XAXX010101000'?['RFC Genérico (Público General)']:[]).concat(cp?['C.P. Fiscal: '+cp]:[]);
  return `<div class="cob-cli-view">
    <div class="cob-cli-crumb"><a onclick="cobPickClient('__global')">← Volver a cobranza</a><span>/</span><a onclick="go('clientes')">Clientes</a><span>/</span><b>${cE(c.name)}</b></div>
    <div class="cob-cli-head">
      <div class="cob-cli-head-l">
        <h2>${cE(c.name)}</h2>
        <div class="cob-cli-tags">${pills.map(x=>`<span>${x}</span>`).join('')}</div>
        <div class="cob-cli-sub">Contrato: <b>${p?cE(p.name):'Sin proyecto'}</b>${p?` (${p.months||0} mensualidades de ${cMoney(p.monthlyPay)} MXN · IVA 16% incluido)`:''}</div>
      </div>
      <div class="cob-btnrow" style="align-items:flex-start">
        ${cobCanAjustes()?`<button class="cob-btn ghost" onclick="cobOpenContract('${c.id}')">⚙ Ajustes de contrato</button>`:''}
      </div>
    </div>
    ${cobCliAlert(rows,c)}
    ${cobClientKpis(rows,p)}
    <div class="cob-cli-cols">
      <div>${cobClientPlan(rows,c,parcMap)}</div>
      ${cobClientSide(c,p,rows)}
    </div>
  </div>`;
}
/* ---------------- panel contrato + esquema fiscal ---------------- */
function cobContractPanel(c){
  const projs=store.projectsOf(c.id).filter(cActivo);
  const p=store.project(cobProjId)||projs[0]||null;
  const canC=cobCan('contrato'), canF=cobCan('fechas'), canA=cobCanAjustes();
  const dis=(ok)=>ok?'':'disabled';
  const start=(p&&p.startDate)||(typeof contractStartDate!=='undefined'?contractStartDate:'')||'';
  const projSel=projs.length>1?`<div class="cob-field"><label>Proyecto</label><select id="cob-f-proj" onchange="cobPickProject(this.value)">${projs.map(pp=>`<option value="${pp.id}" ${p&&pp.id===p.id?'selected':''}>${cE(pp.name)}</option>`).join('')}</select></div>`:
    (p?`<div class="cob-field"><label>Proyecto</label><div class="cob-hint" style="margin:0;color:var(--cob-ink);font-size:.82rem">${cE(p.name)}</div></div>`:'');
  const t=(p&&p.months)||0, mp=(p&&p.monthlyPay)||0, price=(p&&p.price)||0;
  const eqCalc=t*mp;
  const eqTxt=`${t||0} meses × ${cMoney(mp)} = ${cMoney(eqCalc)}${price&&Math.abs(price-eqCalc)>0.5?` · ⚠ El precio contratado capturado es ${cMoney(price)}`:' · coincide con el precio contratado ✓'}`;
  const cpFiscal=(String(c.location||'').match(/\b\d{5}\b/)||[])[0]||'';
  return cobHead('📄 Contrato y Esquema Fiscal',p?cE(p.name):'')+`<div class="cob-modal-body">
      ${projSel}
      ${!p?'<div class="cob-obls-empty">Este cliente no tiene proyectos activos.</div>':`
      <div class="cob-field"><label>Fecha de inicio del contrato</label><input id="cob-f-start" type="date" value="${start}" ${dis(canA)}><div class="cob-hint">Los meses se cuentan desde aquí, en meses consecutivos exactos.</div></div>
      <div class="cob-field row">
        <div><label>Día de cobro</label><input id="cob-f-day" type="number" min="1" max="31" value="${(p.paymentDay||1)}" ${dis(canA)}></div>
        <div><label># meses</label><input id="cob-f-months" type="number" min="1" value="${t}" oninput="cobContractCalc()" ${dis(canA)}></div>
      </div>
      <div class="cob-field row">
        <div><label>Pago mensual</label><input id="cob-f-monthly" type="number" value="${mp}" oninput="cobContractCalc()" ${dis(canA)}></div>
        <div><label>Precio contratado</label><input id="cob-f-price" type="number" value="${price}" oninput="cobContractCalc()" ${dis(canA)}></div>
      </div>
      <div class="cob-hint" id="cob-f-eq" style="margin:-4px 0 10px">${eqTxt}</div>
      ${(p&&t&&store.paymentsOf(p.id).length&&store.paymentsOf(p.id).length!==+t)?`<div class="cob-hint" style="margin:-4px 0 10px">⚠ El calendario actual tiene ${store.paymentsOf(p.id).length} obligaciones y el contrato dice ${t} meses: para ajustarlo, guarda y pulsa «Generar faltantes del calendario».</div>`:''}
      <div class="cob-sep"></div>
      <div class="cob-field"><label>RFC del cliente (receptor)</label><input id="cob-f-rfc" value="${cE(c.rfc||'')}" placeholder="XAXX010101000" ${dis(canA)}></div>
      <div class="cob-field"><label>Razón social</label><input id="cob-f-razon" value="${cE(c.razon||c.name||'')}" ${dis(canA)}></div>
      <div class="cob-field"><label>Código postal fiscal (cliente)</label><input id="cob-f-cp" inputmode="numeric" maxlength="5" value="${cpFiscal}" placeholder="Ej. 83440 · se puede dejar vacío y se llena solo al cargar el XML" ${dis(canA)}></div>
      <div class="cob-field row">
        <div><label>Régimen fiscal</label><select id="cob-f-reg" ${dis(canA)}>${['',...Object.keys(COB_REGIMEN)].map(k=>`<option value="${k}" ${((c.regimenFiscal||'')===k)?'selected':''}>${k?cE(COB_REGIMEN[k]):'— elegir —'}</option>`).join('')}</select></div>
        <div><label>Uso CFDI</label><select id="cob-f-uso" ${dis(canA)}>${Object.keys(COB_USO_CFDI).map(k=>`<option value="${k}" ${((c.usoCFDI||'G03')===k)?'selected':''}>${cE(COB_USO_CFDI[k])}</option>`).join('')}</select></div>
      </div>
      <div class="cob-field row">
        <div><label>Método de pago</label><select id="cob-f-met" ${dis(canA)}><option value="PPD" ${((c.metodoPago||'PPD')==='PPD')?'selected':''}>PPD · Pago en parcialidades o diferido</option><option value="PUE" ${c.metodoPago==='PUE'?'selected':''}>PUE · Pago en una sola exhibición</option></select></div>
        <div><label>Forma de pago</label><select id="cob-f-forma" ${dis(canA)}>${Object.keys(COB_FORMA_PAGO).map(k=>`<option value="${k}" ${((c.formaPago||'03')===k)?'selected':''}>${cE(COB_FORMA_PAGO[k])}</option>`).join('')}</select></div>
      </div>
      <div class="cob-hint">El CFDI 4.0 debe incluir el RFC <b>${COB_RFC_NUWEK}</b> (emisor o receptor) y validar versión, método PPD/PUE, subtotal, IVA 16% y total.</div>
      ${canA?'':`<div class="cob-lock" style="margin-top:10px">🔒 <span><b>Solo lectura.</b> Tu perfil (${cobRoleLabel()}) puede cargar XML y registrar abonos, pero no editar el contrato ni el esquema fiscal (solo Estrella).</span></div>`}
      `}
</div>
${canA&&p?`<div class="cob-modal-foot cob-contrato-foot"><button class="cob-btn ghost" onclick="cobCloseModal()">Cerrar</button><button class="cob-btn ghost" onclick="cobRegenAndSave()">↻ Recalcular vencimientos pendientes</button><button class="cob-btn teal cob-gen-btn" onclick="cobGenCalendar()" aria-label="Generar calendario de ${t||0} meses"><span class="cob-gen-ico" aria-hidden="true">🧾</span><span class="cob-gen-txt">${store.paymentsOf(p.id).length?'Generar faltantes del calendario':'Generar calendario'}</span><span class="cob-gen-mes">${t||0} meses</span></button><button class="cob-btn" onclick="cobSaveContract()">💾 Guardar contrato</button></div>`:`<div class="cob-modal-foot"><button class="cob-btn ghost" onclick="cobCloseModal()">Cerrar</button></div>`}`;
}


/* ---------------- panel lateral: agenda / auditoría ---------------- */
function cobSidePanel(rows){
  const tab=['dia','agenda','auditoria'].indexOf(cobTab)>=0?cobTab:'dia';
  const vis=(rows||[]).filter(r=>!cCancelada(r.x)&&r.x.dueDate&&!(cobCalHideLiq&&cSaldo(r.x)<=0.5));
  const dayList=(cobCalByDay(vis))[cobCalDay]||[];
  const body=tab==='auditoria'?cobAuditoria():tab==='agenda'?cobAgenda(rows):cobDiaBody(dayList);
  const n=cobReminders(rows).criticos;
  return `<div class="cob-panel cob-side">
    <div class="cob-panel-b" style="padding-bottom:6px">
      <div class="cob-tabs">
        <button class="${tab==='dia'?'on':''}" onclick="cobTabSet('dia')">📅 Día ${cFechaCorta(cobCalDay)}<span class="cob-tab-badge">${dayList.length}</span></button>
        <button class="${tab==='agenda'?'on':''}" onclick="cobTabSet('agenda')">🔔 Agenda${n?`<span class="cob-tab-badge">${n}</span>`:''}</button>
        <button class="${tab==='auditoria'?'on':''}" onclick="cobTabSet('auditoria')">🧭 Bitácora</button>
      </div>
    </div>
    <div class="cob-panel-b" style="padding-top:0">${body}</div>
  </div>`;
}

/* detalle del día elegido en el calendario */
function cobDiaBody(list){
  const pend=(list||[]).filter(r=>cSaldo(r.x)>0.5);
  const total=(list||[]).reduce((n,r)=>n+cSaldo(r.x),0);
  const cobrado=(list||[]).reduce((n,r)=>n+cAbonado(r.x),0);
  return `<div class="cob-dia-h">${cE(cobCalDayTitle(cobCalDay))} · ${pend.length} cuenta(s) pendiente(s) por ${cMoney(total)}</div>
    <div class="cob-dia-list">${(list||[]).length?list.map(cobCalEventCard).join(''):'<div class="cob-ag-empty">Sin movimientos este día.</div>'}</div>
    <div class="cob-cal-side-f"><span>Cobrado: <b>${cMoney(cobrado)}</b></span><span>Pendiente: <b>${cMoney(total)}</b></span></div>`;
}

function cobAgenda(rows){
  const hoy=todayISO(), R=cobReminders(rows);
  const open=cOpenRows(rows).filter(r=>r.x.dueDate);
  const overdue=open.filter(r=>cVencida(r.x)).sort((a,b)=>a.x.dueDate<b.x.dueDate?-1:1);
  const today=open.filter(r=>r.x.dueDate===hoy);
  const manana=open.filter(r=>cDays(hoy,r.x.dueDate)===1).sort((a,b)=>a.x.dueDate<b.x.dueDate?-1:1);
  const week=open.filter(r=>{ const d=cDays(hoy,r.x.dueDate); return d>=2&&d<=7; }).sort((a,b)=>a.x.dueDate<b.x.dueDate?-1:1);
  const rowHtml=(r,red,soon)=>`<div class="cob-ag-row" onclick="cobOpenInv('${r.x.id}')">
    <div class="cob-ag-when ${red?'red':(soon?'soon':'')}">${red?Math.abs(cDays(hoy,r.x.dueDate))+'d':(soon?'1d':cFechaCorta(r.x.dueDate))}</div>
    <div class="cob-ag-main"><b>${cE(r.c.name)}</b><span>${cE(r.p.name)} · ${cMoney(cSaldo(r.x))}</span></div>
    <span class="cob-badge ${red?'vencida':(soon?'facturado':'pendiente')}">${red?'Vencida':(soon?'Mañana':cFechaCorta(r.x.dueDate))}</span>
  </div>`;
  const cup=r=>`<div class="cob-ag-cup" onclick="cobOpenInv('${r.x.id}')" title="${cE(r.c.name)} · ${cE(r.p.name)}"><b>${cE(r.c.name)}</b><span>${cMoney(cSaldo(r.x))}</span><small>${Math.abs(cDays(hoy,r.x.dueDate))}d atraso · ${cE(r.p.name)}</small></div>`;
  const sec=(t,arr,red,soon,esVenc)=>{
    const inner=!arr.length?'<div class="cob-ag-empty">Nada por aquí.</div>'
      :(esVenc?`<div class="cob-ag-cups">${arr.slice(0,12).map(cup).join('')}</div>`+(arr.length>12?`<div class="cob-hint" style="margin-top:6px">…y ${arr.length-12} más: encuéntralos en el calendario.</div>`:'')
      :arr.slice(0,8).map(r=>rowHtml(r,red,soon)).join(''));
    return `<details class="cob-ag-sec" open><summary class="cob-ag-h" style="cursor:pointer"><span>${t}</span><span>${arr.length}</span></summary>${inner}</details>`;
  };
  const sum=R.criticos?`<div class="cob-remind-sum" role="status">🔔 <span><b>${R.criticos}</b> recordatorio(s) · ${R.vencidas.length} vencido(s) por ${cMoney(R.montoVencido)}, ${R.hoy.length} hoy, ${R.manana.length} mañana por ${cMoney(R.montoManana)}</span></div>`:'';
  return sum+sec('🔴 Vencidos',overdue,true,false,true)+sec('📌 Vencen HOY',today,false)+sec('🌅 Vencen MAÑANA · 1 día antes',manana,false,true)+sec('⏭ Próximos 7 días',week,false)
    +`<div class="cob-hint">Los recordatorios se calculan con las fechas reales de cada obligación. Clic en un renglón para abrir la factura y registrar el cobro.</div>`;
}

function cobAuditoria(){
  cobLoadLog();
  const list=(store.d.cobLog||[]).slice().sort((a,b)=>a.ts<b.ts?1:-1);
  if(!list.length) return '<div class="cob-ag-empty">Aún no hay movimientos registrados.</div>';
  return `<div class="cob-audit">${list.map(e=>{
    const u=(store.d.staff||[]).find(x=>x.id===e.userId)||{name:'—'};
    const r=cobRoleNameOf(e.userId);
    const ini=(u.name||'?').trim()[0]||'?';
    return `<div class="cob-aud">
      <div class="cob-aud-avatar ${r==='finanzas'?'estrella':r==='admin'?'admin':''}">${cE(ini)}</div>
      <div class="cob-aud-b"><div class="cob-aud-t"><b>${cE(u.name||'—')}</b> · ${cE(e.accion)}</div>
        ${e.detalle?`<div class="cob-aud-d">${cE(e.detalle)}</div>`:''}
        <div class="cob-aud-ts">${cTs(e.ts)}</div></div>
    </div>`;
  }).join('')}</div>`;
}
function cobRoleNameOf(uid){
  const u=(store.d.staff||[]).find(x=>x.id===uid)||{name:''};
  if(u.perm==='gerencia') return 'admin';
  if(/^estrella\b/i.test((u.name||'').trim())||u.perm==='gerente') return 'finanzas';
  return 'operativo';
}

/* ---------------- calendario interactivo (no fiscal) ---------------- */
/* Indicadores por color: vencido/pendiente · liquidado · por vencer */
const COB_CAL_KINDS={venc:['Vencido/Pendiente','#B84A33'],liq:['Liquidado','#2E8A5D'],xcob:['Por vencer','#C98A1E']};
let cobCalDay=todayISO(), cobCalHideLiq=false;
function cobCalKind(x){
  if(cSaldo(x)<=0.5) return 'liq';                 // pagada / liquidada
  const hoy=todayISO();
  if(x.dueDate&&x.dueDate<=hoy) return 'venc';     // vencida o vence hoy
  return 'xcob';                                  // todavía no vence
}
function cobCalByDay(rows){
  const map={}, prio={venc:0,xcob:1,liq:2};
  (rows||[]).forEach(r=>{ (map[r.x.dueDate]=map[r.x.dueDate]||[]).push(r); });
  Object.keys(map).forEach(k=>map[k].sort((a,b)=>(prio[cobCalKind(a.x)]-prio[cobCalKind(b.x)])||((+b.x.amount||0)-(+a.x.amount||0))));
  return map;
}
function cobCalPickDay(iso){ cobCalDay=iso; cobCalWeek=iso; render(); }
function cobCalToggleLiq(on){ cobCalHideLiq=!!on; render(); }
function cobCalChip(r){
  const k=cobCalKind(r.x), amt=cSaldo(r.x);
  return `<div class="cob-cev k-${k}" title="${cE(COB_CAL_KINDS[k][0]+' · '+r.c.name+' · '+cMoney(amt)+' · '+(r.x.dueDate||''))}" onclick="event.stopPropagation();cobOpenInv('${r.x.id}')">${k==='liq'?'✓ ':''}${cK(amt)} · ${cE(cShort(r.c.name))}</div>`;
}
function cobCalDayTitle(iso){ const d=cDate(iso); if(!d) return ''; const s=d.toLocaleDateString('es-MX',{weekday:'long',day:'numeric',month:'long'}); return s.charAt(0).toUpperCase()+s.slice(1); }
function cobCalEventCard(r){
  const x=r.x, saldo=cSaldo(x), k=cobCalKind(x), dd=cobDaysTo(x.dueDate);
  const when=dd===0?'Vence hoy':dd<0?'Venció hace '+Math.abs(dd)+' días':'Vence en '+dd+' días';
  const folio=x.factura&&x.factura.folio?'Fac. #'+x.factura.folio:(x.factura&&x.factura.uuid?'UUID '+String(x.factura.uuid).slice(0,8):'Obligación '+cShort(x.id));
  const badge=k==='liq'?'<span class="cob-cal-badge liq">LIQUIDADO</span>':k==='venc'?'<span class="cob-cal-badge pend">PENDIENTE</span>':'<span class="cob-cal-badge next">POR VENCER</span>';
  const acts=k==='liq'?'':`${cobCan('abonar')?`<button class="cob-btn sm" onclick="cobOpenAbono('${x.id}')">Registrar pago</button>`:''}<button class="cob-btn sm ghost" onclick="cobCliMail('${r.c.id}')" title="Enviar recordatorio por correo">🔔 Recordar</button>`;
  return `<div class="cob-cal-card">
    <div class="cob-cal-card-h"><b>${cE(r.c.name)}</b><span>${cMoney(k==='liq'?(+x.amount||0):saldo)}</span></div>
    <div class="cob-cal-card-m">${cE(folio)} · ${when} · ${cFechaCorta(x.dueDate)}</div>
    <div class="cob-cal-card-f"><div class="cob-cal-acts">${acts}</div>${badge}</div>
  </div>`;
}
function cobMonthGrid(ym,byDay){
  const first=cDate(ym+'-01'); if(!first) return '';
  const y=first.getFullYear(), m=first.getMonth();
  const offset=(first.getDay()+6)%7;
  const start=new Date(y,m,1-offset);
  const hoy=todayISO();
  const wd=['Lun','Mar','Mié','Jue','Vie','Sáb','Dom'];
  let html='<div class="cob-cal">'+wd.map(w=>`<div class="wd">${w}</div>`).join('');
  for(let i=0;i<42;i++){
    const d=new Date(start.getFullYear(),start.getMonth(),start.getDate()+i);
    const iso=cISO(d), out=d.getMonth()!==m, isToday=iso===hoy, sel=iso===cobCalDay;
    const day=byDay[iso]||[];
    const tot=day.reduce((n,r)=>n+cSaldo(r.x),0);
    html+=`<div class="cell${out?' out':''}${isToday?' today':''}${sel?' sel':''}" onclick="cobCalPickDay('${iso}')">
      <div class="cell-h"><span class="dn">${d.getDate()}</span>${tot?`<span class="cell-tot">${cK(tot)}</span>`:''}</div>
      ${day.slice(0,3).map(cobCalChip).join('')}
      ${day.length>3?`<div class="cob-cev more" onclick="event.stopPropagation();cobCalPickDay('${iso}')">+${day.length-3} más</div>`:''}
    </div>`;
  }
  return html+'</div>';
}
function cobWeekRange(iso){
  const d=cDate(iso)||new Date();
  const off=(d.getDay()+6)%7;
  const mon=new Date(d.getFullYear(),d.getMonth(),d.getDate()-off);
  const arr=[]; for(let i=0;i<7;i++) arr.push(cISO(new Date(mon.getFullYear(),mon.getMonth(),mon.getDate()+i)));
  return arr;
}
function cobWeekGrid(days,byDay){
  const hoy=todayISO();
  const wd=['Lunes','Martes','Miércoles','Jueves','Viernes','Sábado','Domingo'];
  return '<div class="cob-cal-week">'+days.map((iso,i)=>{
    const evs=byDay[iso]||[];
    return `<div class="cob-cal-wd${iso===hoy?' today':''}${iso===cobCalDay?' sel':''}" onclick="cobCalPickDay('${iso}')"><h4>${wd[i]} ${cFechaCorta(iso)}</h4><div class="b">
      ${evs.length?evs.map(cobCalChip).join(''):'<span class="cob-mut" style="font-size:.68rem">—</span>'}
    </div></div>`;
  }).join('')+'</div>';
}
function cobCalendar(rows,scopeLabel){
  const ym=cobCalMonth, hoy=todayISO();
  const todos=(rows||[]).filter(r=>!cCancelada(r.x)&&r.x.dueDate);
  const vis=todos.filter(r=>!(cobCalHideLiq&&cSaldo(r.x)<=0.5));
  const byDay=cobCalByDay(vis);
  const semana=cobWeekRange(cobCalWeek);
  const stat=list=>{ const p=list.filter(r=>cSaldo(r.x)>0.5); return {n:p.length,m:p.reduce((n,r)=>n+cSaldo(r.x),0)}; };
  const sHoy=stat(todos.filter(r=>r.x.dueDate===hoy));
  const sSem=stat(todos.filter(r=>r.x.dueDate>=semana[0]&&r.x.dueDate<=semana[6]));
  const sMes=stat(todos.filter(r=>(r.x.dueDate||'').slice(0,7)===hoy.slice(0,7)));
  const d0=cDate(ym+'-01');
  const mesLbl=d0?(d0.toLocaleDateString('es-MX',{month:'long',year:'numeric'})):ym;
  const lbl=cobCalMode==='mes'?mesLbl.charAt(0).toUpperCase()+mesLbl.slice(1):cFechaCorta(semana[0])+' – '+cFechaCorta(semana[6]);
  return `<div class="cob-panel cob-cal-panel" id="cob-cal-panel">
    <div class="cob-panel-h cob-cal-head">
      <div><h3>🗓 Calendario de cobranza</h3><span class="cob-mut" style="font-size:.72rem">No fiscal · ${cE(scopeLabel)}</span></div>
    </div>
    <div class="cob-panel-b">
      <div class="cob-cal-tools">
        <div class="cob-views"><button class="${cobCalMode==='mes'?'on':''}" onclick="cobCalModeSet('mes')">Mes</button><button class="${cobCalMode==='semana'?'on':''}" onclick="cobCalModeSet('semana')">Semana</button></div>
        <div class="cob-cal-nav">
          <button onclick="cobCalNav(-1)" title="Anterior">‹</button>
          <button onclick="cobCalToday()" title="Hoy" style="width:auto;padding:0 10px;font-size:.72rem">Hoy</button>
          <button onclick="cobCalNav(1)" title="Siguiente">›</button>
        </div>
        <div class="cob-cal-lbl">${lbl}</div>
        <label class="cob-cal-switch"><input type="checkbox" ${cobCalHideLiq?'checked':''} onchange="cobCalToggleLiq(this.checked)"><span class="sw"></span>Ocultar liquidados</label>
      </div>
      <div class="cob-cal-legend" style="margin:0 0 10px">${Object.keys(COB_CAL_KINDS).map(k=>`<span><i style="background:${COB_CAL_KINDS[k][1]}"></i>${COB_CAL_KINDS[k][0]}</span>`).join('')}</div>
      ${cobCalMode==='mes'?cobMonthGrid(ym,byDay):cobWeekGrid(semana,byDay)}
    </div>
  </div>`;
}
/* ---------------- interacción de vista ---------------- */
function cobCliToggle(e){
  if(e&&e.stopPropagation) e.stopPropagation();
  cobCliOpen=!cobCliOpen; render();
  if(cobCliOpen) setTimeout(()=>{
    cobCliPlaceMenu();
    try{ document.addEventListener('click',cobCliOutside,{once:true}); window.addEventListener('scroll',cobCliOnScroll,{once:true,passive:true}); }catch(_){}
  },0);
}
/* el menú se coloca fijo junto al botón (el encabezado recorta lo que se sale) */
function cobCliPlaceMenu(){
  try{
    const btn=document.querySelector('.cob-dd-btn'), menu=document.querySelector('.cob-dd-menu');
    if(!btn||!menu||!btn.getBoundingClientRect) return;
    const r=btn.getBoundingClientRect();
    const w=Math.min(320,Math.max(Math.round(r.width),190));
    menu.style.left=Math.max(8,Math.min(Math.round(r.left),window.innerWidth-w-8))+'px';
    menu.style.top=Math.round(r.bottom+6)+'px';
    menu.style.minWidth=w+'px';
  }catch(_){}
}
function cobCliOnScroll(){ if(cobCliOpen){ cobCliOpen=false; render(); } }
function cobCliOutside(e){
  if(e&&e.target&&e.target.closest&&e.target.closest('.cob-dd')) return;
  if(cobCliOpen){ cobCliOpen=false; render(); }
}
function cobPickClient(v){
  cobCliOpen=false; cobGastosOpen=false; cobEmpresasOpen=false; cobBanksOpen=false; cobPresupuestosOpen=false;
  if(v==='__global'){ cobSelClient=''; }
  else { cobSelClient=v||''; cobProjId=''; }
  cobOpenMenu=''; cobHl=''; cobFilter=''; cobStatus='todas'; render(); cobScrollTop();
}
function cobToggleGlobal(on){ cobCliOpen=false; cobGastosOpen=false; cobEmpresasOpen=false; cobBanksOpen=false; cobPresupuestosOpen=false; if(on){ cobSelClient=''; } else { const cs=(store.d.clients||[]).filter(c=>c.activo!==false); cobSelClient=cs.length?cs[0].id:''; cobProjId=''; } cobOpenMenu=''; cobFilter=''; cobStatus='todas'; render(); cobScrollTop(); }
function cobPickProject(pid){ cobProjId=pid; render(); }
/* direccionamiento: lleva la vista a lo recién abierto (formularios, apartados, secciones) */
function cobScrollTo(sel,block,offset){
  setTimeout(()=>{ try{
    const el=typeof sel==='string'?document.querySelector(sel):sel; if(!el) return;
    if(block==='nearest'){ el.scrollIntoView({behavior:'smooth',block:'nearest'}); return; }
    const y=el.getBoundingClientRect().top+window.scrollY-(offset==null?80:offset);   // 80px: deja libre el topbar fijo
    window.scrollTo({top:Math.max(0,y),behavior:'smooth'});
  }catch(_){} },80);
}
function cobScrollTop(){ try{ window.scrollTo({top:0,behavior:'smooth'}); }catch(_){ window.scrollTo(0,0); } }
function cobTabSet(t){ cobTab=t; if(t==='auditoria') cobLoadLog(); render(); cobScrollTo('.cob-side','nearest'); }
function cobCalModeSet(m){ cobCalMode=m; render(); }
function cobCalNav(n){
  if(cobCalMode==='mes'){ cobCalMonth=cMonthAdd(cobCalMonth+'-01',n).slice(0,7); if(cobCalDay.slice(0,7)!==cobCalMonth) cobCalDay=cobCalMonth+'-01'; }
  else { cobCalWeek=cDayAdd(cobCalWeek,n*7)||todayISO(); const r=cobWeekRange(cobCalWeek); cobCalWeek=r[0]; if(cobCalDay<r[0]||cobCalDay>r[6]) cobCalDay=r[0]; }
  render();
}
function cobCalToday(){ cobCalMonth=todayISO().slice(0,7); cobCalWeek=todayISO(); cobCalDay=todayISO(); render(); }
function cobOpenInv(payId){
  const r=cRowOf(payId); if(!r) return;
  /* «Ver detalle» abre la ventana de detalle con los bonos/pagos de la obligación. */
  cobModal={kind:'detalle',payId}; cobHl=payId; cobOpenMenu=''; cobPopClose();
  render();
}
/* desde el detalle: ir al plan del cliente y resaltar la fila */
function cobGoClientPlan(payId){
  const r=cRowOf(payId); if(!r) return;
  cobModal=null; cobSelClient=r.c.id; cobProjId=r.p.id; cobCliTab='todos'; cobHl=payId; cobOpenMenu='';
  render();
  setTimeout(()=>{ const el=document.getElementById('cob-inv-'+payId); if(el) el.scrollIntoView({behavior:'smooth',block:'center'}); },60);
}

/* equivalencia en vivo: meses × pago mensual vs precio contratado (solo informativo) */
function cobContractCalc(){
  const el=document.getElementById('cob-f-eq'); if(!el) return;
  const m=+val('cob-f-months')||0, mp=+val('cob-f-monthly')||0, pr=+val('cob-f-price')||0;
  const calc=m*mp;
  el.innerHTML=`${m} meses × ${cMoney(mp)} = ${cMoney(calc)}`+(Math.abs(pr-calc)>0.5?` · ⚠ El precio contratado capturado es ${cMoney(pr)}`:' · coincide con el precio contratado ✓');
}

/* Ajusta la cantidad de obligaciones al # de meses del contrato: crea las faltantes y
   elimina las pendientes sobrantes (desde la última hacia atrás). Las bloqueadas
   (con factura, abonos, REP, liquidadas o canceladas) nunca se tocan. */
function cobReconcileMonths(p){
  const out={added:0,removed:0};
  const months=+p.months||0; if(!months||!p.startDate) return out;
  const list=store.paymentsOf(p.id).slice().sort((a,b)=>(a.dueDate||'')<(b.dueDate||'')?-1:(a.dueDate||'')>(b.dueDate||'')?1:0);
  if(list.length>months){
    let excess=list.length-months;
    const pendDesc=list.filter(x=>!cobLocked(x)).slice().reverse();
    for(const x of pendDesc){
      if(excess<=0) break;
      if(typeof store.removePayment==='function') store.removePayment(x.id);
      else { store.d.payments=store.d.payments.filter(z=>z.id!==x.id); if(store.save)store.save(); }
      excess--; out.removed++;
    }
  } else if(list.length<months){
    for(let i=list.length;i<months;i++){
      const nd=cobDueFor(p.startDate,p.paymentDay||1,i); if(!nd) break;
      let nid='pay_'+p.id+'_'+i, k=0;
      while(store.d.payments.some(z=>z.id===nid)) nid='pay_'+p.id+'_'+i+'x'+(++k);
      const np={id:nid,projectId:p.id,dueDate:nd,amount:+p.monthlyPay||0,paid:false,paidDate:null};
      store.d.payments.push(np);
      if(store.save)store.save();
      if(typeof dbSavePayment==='function') dbSavePayment(np);
      out.added++;
    }
  }
  return out;
}

/* ---------------- contrato: guardar ---------------- */
/* Lee el formulario y lo persiste en el proyecto/cliente. Devuelve el resumen o null. */
function cobApplyContractForm(){
  const p=store.project(cobProjId); if(!p){ alert('No hay proyecto para guardar.'); return null; }
  const c=store.client(p.clientId)||{};
  const start=val('cob-f-start')||p.startDate||'';
  const day=Math.max(1,Math.min(31,+val('cob-f-day')||p.paymentDay||1));
  const beforeMonthly=+p.monthlyPay||0;
  const numOr=(id,fb)=>{ const v=val(id); return (v===''||v==null)?fb:Math.max(0,+v||0); };
  const patchC={
    price:numOr('cob-f-price',+p.price||0),
    monthlyPay:numOr('cob-f-monthly',beforeMonthly),
    months:numOr('cob-f-months',+p.months||0),
    startDate:start,
    paymentDay:day
  };
  const beforeDates=p.startDate+'|'+p.paymentDay;
  store.updateProject(p.id,patchC);
  if(c.id){
    const patchCli={rfc:(val('cob-f-rfc')||'').trim().toUpperCase(),razon:(val('cob-f-razon')||'').trim(),regimenFiscal:val('cob-f-reg')||'',usoCFDI:val('cob-f-uso')||'G03',metodoPago:val('cob-f-met')||'PPD',formaPago:val('cob-f-forma')||'03'};
    const cpF=(val('cob-f-cp')||'').trim();
    if(/^\d{5}$/.test(cpF)) patchCli.location=cobConCP(c.location,cpF);
    store.updateClient(c.id,patchCli);
  }
  return {p,c,start,day,patchC,changed:beforeDates!==(start+'|'+day),beforeMonthly};
}
/* Si cambió el pago mensual, las obligaciones pendientes toman el nuevo monto base
   (conservando el arrastre ya cargado sobre ellas). Devuelve cuántas se actualizaron. */
function cobSyncPendingAmounts(p,monthlyPay){
  let n=0;
  store.paymentsOf(p.id).filter(x=>!cobLocked(x)).forEach(x=>{
    const na=Math.round((Math.max(0,+monthlyPay||0)+(+x.arrastre||0))*100)/100;
    if(Math.abs((+x.amount||0)-na)>0.5){ store.updatePayment(x.id,{amount:na}); n++; }
  });
  return n;
}
function cobSaveContract(){
  if(!cobCanAjustes()){ alert('Tu perfil no puede editar el contrato: solo Estrella puede ajustar el contrato y el esquema fiscal.'); return; }
  const r=cobApplyContractForm(); if(!r) return;
  const rec=cobReconcileMonths(r.p);   // meses: crear faltantes / quitar pendientes sobrantes
  const nAmt=(+r.beforeMonthly||0)!==(+r.patchC.monthlyPay||0)?cobSyncPendingAmounts(r.p,r.patchC.monthlyPay):0;
  let n=0; if(r.changed) n=cobRegenPending(r.p.id);
  cobAudit('Actualizó contrato',r.p.name+' · inicio '+r.start+' · día '+r.day+(r.changed?' · '+n+' vencimiento(s) recalculado(s)':'')+(rec.added?' · +'+rec.added+' obligacion(es) generada(s)':'')+(rec.removed?' · '+rec.removed+' pendiente(s) eliminada(s) al ajustar a '+r.patchC.months+' meses':'')+(nAmt?' · '+nAmt+' pendiente(s) con monto actualizado':''),{projectId:r.p.id,clientId:r.c.id});
  cobModal=null;   // la ventana se cierra: el resultado se ve en la vista del cliente
  let msgSave='💾 Contrato guardado · '+r.patchC.months+' meses de '+cMoney(r.patchC.monthlyPay)+' · inicio '+cFechaCorta(r.start)+' · día '+r.day+(r.changed&&n?' · '+n+' vencimiento(s) recalculado(s)':'')+(rec.added?' · +'+rec.added+' obligacion(es) generada(s)':'')+(rec.removed?' · '+rec.removed+' pendiente(s) eliminada(s)':'')+(nAmt?' · '+nAmt+' pendiente(s) con monto actualizado':'');
  const nPaysSave=store.paymentsOf(r.p.id).length;
  if(r.patchC.months&&nPaysSave>r.patchC.months) msgSave+=' · Quedan '+nPaysSave+' obligaciones porque hay bloqueadas que no se eliminan (contrato: '+r.patchC.months+' meses).';
  shareToast(msgSave);
  render();
}
function cobRegenAndSave(){
  if(!cobCanAjustes()){ alert('Tu perfil no puede editar el contrato: solo Estrella puede ajustar el contrato y el esquema fiscal.'); return; }
  const p0=store.project(cobProjId);
  if(p0&&!((val('cob-f-start')||'')||p0.startDate)){ alert('Define la fecha de inicio del contrato para poder recalcular los vencimientos.'); return; }
  const r=cobApplyContractForm(); if(!r) return;   // recalcular también guarda el resto del formulario
  const rec=cobReconcileMonths(r.p);
  const nAmt=(+r.beforeMonthly||0)!==(+r.patchC.monthlyPay||0)?cobSyncPendingAmounts(r.p,r.patchC.monthlyPay):0;
  const n=cobRegenPending(r.p.id);
  cobAudit('Recalculó vencimientos',r.p.name+' · '+n+' fecha(s) pendientes movidas · día '+r.day+(rec.added?' · +'+rec.added+' obligacion(es) generada(s)':'')+(rec.removed?' · '+rec.removed+' pendiente(s) eliminada(s)':''),{projectId:r.p.id,clientId:r.c.id});
  cobModal=null;   // la ventana se cierra: el resultado se ve en el plan de cobros
  const nPays=store.paymentsOf(r.p.id).length, meses=r.patchC.months;
  let msg=n?('↻ '+n+' vencimiento(s) recalculado(s) al día '+r.day+' (inicio '+cFechaCorta(r.start)+').'):('Las fechas ya coinciden con el inicio '+cFechaCorta(r.start)+' y el día '+r.day+': no hubo vencimientos por mover.');
  if(rec.added||rec.removed) msg+=' Calendario ajustado a '+meses+' meses (+'+rec.added+' generada(s), -'+rec.removed+' eliminada(s)).';
  if(nAmt) msg+=' '+nAmt+' pendiente(s) con monto actualizado al nuevo pago mensual.';
  else if(meses&&nPays!==meses) msg+=' El calendario tiene '+nPays+' obligaciones y el contrato '+meses+' meses (hay bloqueadas que no se eliminan): usa «Generar faltantes del calendario» para ajustarlo.';
  shareToast(msg);
  render();
}

function cobGenCalendar(){
  if(!cobCanAjustes()){ alert('Tu perfil no puede editar el contrato: solo Estrella puede ajustar el contrato y el esquema fiscal.'); return; }
  const r=cobApplyContractForm(); if(!r) return;   // genera con lo tecleado en el formulario, no con lo guardado antes
  const p=store.project(cobProjId); if(!p) return;
  if(!p.startDate||!(+p.months>0)){ alert('Define la fecha de inicio y el número de meses.'); return; }
  if(store.paymentsOf(p.id).length && !confirm('Ya hay obligaciones en este proyecto. Se conservan las que tienen factura, abonos o cancelación y se generan las faltantes. ¿Continuar?')) return;
  store.generatePayments(p);
  cobAudit('Generó calendario',p.name+' · '+p.months+' meses desde '+p.startDate,{projectId:p.id,clientId:p.clientId});
  shareToast('🧾 Calendario generado con '+p.months+' obligaciones.');
  render();
}

/* ---------------- modales ---------------- */
function cobModals(){
  if(!cobModal) return '';
  const k=cobModal.kind;
  let card='';
  if(k==='xml') card=cobXmlModal();
  else if(k==='abono') card=cobAbonoModal();
  else if(k==='abonos') card=cobAbonosListModal();
  else if(k==='cancel') card=cobCancelModal();
  else if(k==='rep') card=cobRepModal();
  else if(k==='edit') card=cobEditModal();
  else if(k==='fac') card=cobFacturaModal();
  else if(k==='contrato') card=cobContractPanel(store.client(cobModal.cid)||{});
  else if(k==='detalle') card=cobDetalleModal();
  else if(k==='conciliacion'&&typeof conciliacionModal==='function') card=conciliacionModal();
  return `<div class="cob-modal${k==='conciliacion'?' conciliacion-overlay':''}" onclick="if(event.target===this)cobCloseModal()"><div class="cob-modal-card${k==='detalle'?' wide':''}${k==='conciliacion'?' conciliacion-cardwrap':''}${k==='conciliacion'&&typeof concAbiertaEn!=='undefined'&&Date.now()-concAbiertaEn<600?' anim-once':''}">${card}</div></div>`;
}
function cobCloseModal(){ cobPopClose(); cobModal=null; render(); }
/* Esc cierra la ventana de cobranza (captura: evita que el atajo global cierre otra cosa). */
if(typeof document!=='undefined'&&document.addEventListener) document.addEventListener('keydown',ev=>{
  if(ev.key!=='Escape'||!cobModal) return;
  ev.preventDefault(); ev.stopPropagation();
  cobCloseModal();
},true);
function cobOpenXml(payId){
  if(!cobCan('xml')){ alert('Tu perfil no puede cargar XML.'); return; }
  const r=cRowOf(payId); if(!r) return;
  cobModal={kind:'xml',payId,parsed:null,errors:[],warnings:[],manual:false};
  render();
}
function cobOpenAbono(payId,extra){ if(!cobCan('abonar')){ alert('Tu perfil no puede registrar abonos.'); return; } cobModal={kind:'abono',payId,extra:!!extra}; render(); }
function cobOpenAbonos(payId){ cobModal={kind:'abonos',payId}; render(); }
function cobOpenCancel(payId){ if(!cobCan('cancelar')){ alert('Solo Supervisión/Finanzas o Dirección pueden cancelar facturas.'); return; } cobModal={kind:'cancel',payId,motivo:'02',uuid2:''}; render(); }
function cobOpenRep(payId){ if(!cobCan('rep')){ alert('Tu perfil no puede cargar complementos de pago.'); return; } cobModal={kind:'rep',payId,parsed:null,errors:[]}; render(); }
function cobOpenEdit(payId){
  const r=cRowOf(payId); if(!r) return;
  if(!cobCan('contrato')&&!cobCan('fechas')){ alert('Tu perfil no puede editar fechas ni montos.'); return; }
  cobModal={kind:'edit',payId,due:r.x.dueDate||'',amount:r.x.amount||0}; render();
  setTimeout(cobEditCalc,0);
}
function cobHead(title,sub){ return `<div class="cob-modal-head"><div><h3>${title}</h3>${sub?`<div class="cob-mut" style="font-size:.76rem;margin-top:2px">${sub}</div>`:''}</div><button class="x" onclick="cobCloseModal()">×</button></div>`; }

/* ---- modal: cargar XML CFDI 4.0 ---- */
function cobXmlModal(){
  const r=cRowOf(cobModal.payId); if(!r) return cobHead('Factura','');
  const x=r.x, f=x.factura||{}, m=cobModal;
  const already=f.uuid;
  const parsed=m.parsed;
  const alertErr=m.errors.length?`<div class="cob-alert err"><b>Corrige antes de guardar:</b><ul>${m.errors.map(e=>`<li>${cE(e)}</li>`).join('')}</ul></div>`:'';
  const alertWarn=m.warnings.length?`<div class="cob-alert warn"><b>Avisos:</b><ul>${m.warnings.map(e=>`<li>${cE(e)}</li>`).join('')}</ul></div>`:'';
  const parsedHtml=parsed?`<div class="cob-alert ok">✅ XML leído${m.errors.length?' con pendientes':' y validado'}</div>
    <div class="cob-parse">
      <div class="r"><span>UUID</span><b>${cE(parsed.uuid||'—')}</b></div>
      <div class="r"><span>Serie / Folio</span><b>${cE((parsed.serie||'')+' '+(parsed.folio||''))}</b></div>
      <div class="r"><span>Emisor</span><b>${cE(parsed.nombreEmisor||'')} · ${cE(parsed.rfcEmisor||'')}</b></div>
      <div class="r"><span>Receptor</span><b>${cE(parsed.nombreReceptor||'')} · ${cE(parsed.rfcReceptor||'')}</b></div>
      <div class="r"><span>Método / Forma</span><b>${cE(parsed.metodoPago||'—')} / ${cE(parsed.formaPago||'—')}</b></div>
      <div class="r"><span>Subtotal</span><b>${cMoney(parsed.subtotal)}</b></div>
      <div class="r"><span>IVA 16%</span><b>${cMoney(parsed.iva)}</b></div>
      <div class="r"><span>Total</span><b>${cMoney(parsed.total)}</b></div>
    </div>
    ${parsed.uuid?`<div class="cob-uuidbox"><code>${cE(parsed.uuid)}</code><button class="cob-btn sm ghost" onclick="cobCopy('${cE(parsed.uuid)}')">Copiar UUID</button></div>`:''}`:'';
  const showUpload=!already||m.reupload;
  return cobHead('📥 Cargar XML · CFDI 4.0',cE(r.c.name)+' · '+cE(r.p.name)+' · obligación '+cMoney(x.amount))+
    `<div class="cob-modal-body">
      ${already&&!m.reupload?`<div class="cob-alert ok">Esta obligación ya tiene factura cargada: <b>${cE(f.uuid||f.folio||'—')}</b></div>
        <div class="cob-parse"><div class="r"><span>UUID</span><b>${cE(f.uuid||'—')}</b></div><div class="r"><span>Total CFDI</span><b>${cMoney(f.total)}</b></div><div class="r"><span>Método</span><b>${cE(f.metodoPago||'—')}</b></div><div class="r"><span>Estado SAT</span><b>${f.cancelacion?'Cancelada':'Vigente'}</b></div></div>
        <div class="cob-btnrow" style="margin-top:12px"><button class="cob-btn ghost" onclick="cobModal.reupload=true;render()">↻ Reemplazar XML</button></div>`:''}
      ${showUpload?`
      <div class="cob-drop" onclick="document.getElementById('cob-xml-file').click()" ondragover="event.preventDefault();this.classList.add('over')" ondragleave="this.classList.remove('over')" ondrop="cobXmlDrop(event)">
        <div style="font-size:1.6rem;margin-bottom:6px">📄</div><b>Arrastra el XML aquí</b> o haz clic para elegirlo<div class="cob-hint">Solo el XML original del SAT (CFDI 4.0) · factura de ingreso</div>
      </div>
      <input type="file" id="cob-xml-file" accept=".xml,text/xml,application/xml" style="display:none" onchange="cobXmlFile(this)">
      ${alertErr}${alertWarn}${parsedHtml}
      <div class="cob-sep"></div>
      <details ${m.manual?'open':''}><summary style="cursor:pointer;font-size:.78rem;color:var(--cob-mut)">Contingencia: capturar UUID sin XML</summary>
        <div class="cob-parse" style="grid-template-columns:1fr 1fr">
          <div class="r"><span>UUID</span><input id="cobm-uuid" value="${cE(m.manualUuid||'')}" placeholder="XXXXXXXX-XXXX-XXXX-XXXX-XXXXXXXXXXXX" style="width:100%;margin-top:4px"></div>
          <div class="r"><span>Folio</span><input id="cobm-folio" value="${cE(m.manualFolio||'')}" placeholder="A-1234" style="width:100%;margin-top:4px"></div>
          <div class="r"><span>Total</span><input id="cobm-total" type="number" value="${m.manualTotal||''}" placeholder="39000" style="width:100%;margin-top:4px"></div>
          <div class="r"><span>Método</span><select id="cobm-met" style="width:100%;margin-top:4px"><option value="PPD">PPD</option><option value="PUE">PUE</option></select></div>
        </div>
        <div class="cob-btnrow" style="margin-top:8px"><button class="cob-btn ghost sm" onclick="cobXmlManualSave()">Guardar captura manual</button></div>
      </details>`:''}
    </div>
    <div class="cob-modal-foot">
      <button class="cob-btn ghost" onclick="cobCloseModal()">Cerrar</button>
      ${showUpload?`<button class="cob-btn" ${(!parsed||m.errors.length)?'disabled':''} onclick="cobXmlSave()">💾 Guardar factura</button>`:''}
    </div>`;
}

function cobXmlFile(input){
  const f=input&&input.files&&input.files[0]; if(!f) return;
  const payId=cobModal&&cobModal.payId;
  const rd=new FileReader();
  rd.onload=()=>{ if(!cobModal||cobModal.payId!==payId) return; const res=cobParseXml(String(rd.result||''),cRowOf(payId)); cobModal.parsed=res.d; cobModal.errors=res.errors; cobModal.warnings=res.warnings; render(); };
  rd.onerror=()=>{ if(!cobModal||cobModal.payId!==payId) return; cobModal.errors=['No se pudo leer el archivo.']; render(); };
  rd.readAsText(f,'UTF-8');
}
function cobXmlDrop(ev){
  ev.preventDefault(); const el=ev.currentTarget; if(el) el.classList.remove('over');
  const f=ev.dataTransfer&&ev.dataTransfer.files&&ev.dataTransfer.files[0]; if(!f) return;
  const payId=cobModal&&cobModal.payId;
  const rd=new FileReader();
  rd.onload=()=>{ if(!cobModal||cobModal.payId!==payId) return; const res=cobParseXml(String(rd.result||''),cRowOf(payId)); cobModal.parsed=res.d; cobModal.errors=res.errors; cobModal.warnings=res.warnings; render(); };
  rd.readAsText(f,'UTF-8');
}

/* ---- parser CFDI 4.0 / REP 2.0 ---- */
function cobFind(doc,name){ const all=doc.getElementsByTagName('*'); for(let i=0;i<all.length;i++){ if((all[i].localName||'').toLowerCase()===name.toLowerCase()) return all[i]; } return null; }
function cobFindAll(doc,name){ const out=[],all=doc.getElementsByTagName('*'); for(let i=0;i<all.length;i++){ if((all[i].localName||'').toLowerCase()===name.toLowerCase()) out.push(all[i]); } return out; }
function cobParseXml(text,r){
  const out={ok:false,errors:[],warnings:[],d:{}};
  let doc;
  try{ doc=new DOMParser().parseFromString(text,'application/xml'); }catch(_){ out.errors.push('El archivo no es un XML válido.'); return out; }
  if(doc.getElementsByTagName('parsererror').length){ out.errors.push('El archivo no se pudo interpretar como XML. Usa el XML original del SAT (no una vista previa ni un PDF).'); return out; }
  const comp=cobFind(doc,'Comprobante');
  if(!comp){ out.errors.push('No se encontró el nodo <Comprobante>.'); return out; }
  const at=(el,n)=>el?(el.getAttribute(n)||''):'';
  const d=out.d;
  d.version=at(comp,'Version');
  d.tipo=at(comp,'TipoDeComprobante');
  d.noCertificado=at(comp,'NoCertificado')||'';
  d.serie=at(comp,'Serie'); d.folio=at(comp,'Folio'); d.fecha=at(comp,'Fecha');
  d.moneda=at(comp,'Moneda')||'MXN';
  d.metodoPago=at(comp,'MetodoPago')||at(comp,'MetodoDePago');
  d.formaPago=at(comp,'FormaPago');
  d.subtotal=cNum(at(comp,'SubTotal')); d.total=cNum(at(comp,'Total')); d.descuento=cNum(at(comp,'Descuento'));
  const em=cobFind(doc,'Emisor'), re=cobFind(doc,'Receptor');
  d.rfcEmisor=(at(em,'Rfc')||'').toUpperCase(); d.nombreEmisor=at(em,'Nombre');
  d.regimenEmisor=at(em,'RegimenFiscal')||'';
  d.rfcReceptor=(at(re,'Rfc')||'').toUpperCase(); d.nombreReceptor=at(re,'Nombre');
  d.regimenReceptor=at(re,'RegimenFiscalReceptor')||'';
  d.usoCFDIReceptor=at(re,'UsoCFDI')||'';
  d.cpReceptor=at(re,'DomicilioFiscalReceptor')||'';
  const tfd=cobFind(doc,'TimbreFiscalDigital');
  d.uuid=(at(tfd,'UUID')||'').toUpperCase();
  let iva=0;
  cobFindAll(doc,'Traslado').forEach(t=>{ if(at(t,'Impuesto')==='002') iva+=cNum(at(t,'Importe')); });
  d.iva=iva;

  // --- validaciones CFDI 4.0 ---
  if(!d.tipo) out.warnings.push('El XML no trae TipoDeComprobante; se asumió que es una factura de Ingreso (I).');
  else if(d.tipo==='P') out.errors.push('Este XML es un complemento de pago. Cárgalo con el botón «REP 2.0» del abono.');
  else if(d.tipo!=='I') out.errors.push('TipoDeComprobante = "'+d.tipo+'". Se esperaba una factura de Ingreso (I).');
  if(d.version!=='4.0') out.errors.push('Versión del CFDI: "'+(d.version||'desconocida')+'". Debe ser exactamente 4.0.');
  if(!d.uuid) out.errors.push('No se encontró el UUID del Timbre Fiscal Digital.');
  else if(!/^[0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12}$/.test(d.uuid)) out.errors.push('El UUID no tiene el formato correcto.');
  const nuwe=COB_RFC_NUWEK;
  if(!d.rfcEmisor&&!d.rfcReceptor) out.errors.push('El XML no trae RFC de emisor ni de receptor.');
  else if(d.rfcEmisor!==nuwe&&d.rfcReceptor!==nuwe) out.errors.push('El RFC '+nuwe+' no aparece en el XML (ni como emisor ni como receptor). Verifica que sea la factura correcta.');
  const esperado=((r&&r.c&&r.c.rfc)||'').toUpperCase();
  if(esperado&&d.rfcReceptor&&d.rfcReceptor!==esperado&&d.rfcEmisor!==esperado) out.warnings.push('El RFC del cliente en su ficha ('+esperado+') no coincide con el del XML ('+d.rfcReceptor+').');
  if(!d.metodoPago) out.errors.push('Falta el Método de Pago (MetodoPago). Debe ser PPD o PUE.');
  else if(['PPD','PUE'].indexOf(d.metodoPago)<0) out.errors.push('Método de Pago "'+d.metodoPago+'". Solo se aceptan PPD o PUE.');
  if(!(d.subtotal>0)) out.errors.push('El SubTotal debe ser mayor a cero.');
  if(d.subtotal>0){
    const esperadoIva=d.subtotal*0.16;
    if(d.iva<=0) out.errors.push('No se encontró el IVA 16% (traslado 002) en el XML.');
    else if(Math.abs(d.iva-esperadoIva)>1) out.errors.push('El IVA ('+cMoney(d.iva)+') no corresponde al 16% del subtotal ('+cMoney(esperadoIva)+').');
  }
  if(d.total>0&&d.subtotal>0&&Math.abs(d.total-(d.subtotal+d.iva))>1) out.errors.push('El Total ('+cMoney(d.total)+') no coincide con SubTotal + IVA ('+cMoney(d.subtotal+d.iva)+').');
  if(!(d.total>0)) out.errors.push('El Total debe ser mayor a cero.');
  if(r&&r.x&&d.total>0){
    const monto=+r.x.amount||0, sub=d.subtotal, tot=d.total;
    if(monto>0&&Math.abs(tot-monto)>1&&Math.abs(sub-monto)>1) out.warnings.push('El Total del CFDI ('+cMoney(tot)+') y el SubTotal ('+cMoney(sub)+') no coinciden con el monto de la obligación ('+cMoney(monto)+'). Revisa si es un abono o una factura global.');
  }
  out.ok=!out.errors.length;
  return out;
}

/* deja el C.P. fiscal dentro del texto de ubicación (así lo lee el panel de Datos Fiscales) */
function cobConCP(location,cp){
  const loc=String(location||'').replace(/\b\d{5}\b/g,'').replace(/\bCP\s*$/i,'').replace(/\s+/g,' ').trim();
  return (loc?loc+' ':'')+'CP '+cp;
}

function cobXmlSave(){
  if(!cobCan('xml')){ alert('Tu perfil no puede cargar XML.'); return; }
  const m=cobModal;
  if(!m||!m.parsed||m.errors.length) return;
  const r=cRowOf(m.payId); if(!r) return;
  const d=m.parsed;
  const fac={uuid:d.uuid,version:d.version,serie:d.serie,folio:d.folio,fecha:(d.fecha||'').slice(0,10),rfcEmisor:d.rfcEmisor,nombreEmisor:d.nombreEmisor,regimenEmisor:d.regimenEmisor||'',rfcReceptor:d.rfcReceptor,nombreReceptor:d.nombreReceptor,regimenReceptor:d.regimenReceptor||'',usoCFDIReceptor:d.usoCFDIReceptor||'',cpReceptor:d.cpReceptor||'',metodoPago:d.metodoPago,formaPago:d.formaPago,moneda:d.moneda,subtotal:d.subtotal,iva:d.iva,total:d.total,manual:false,cargadoPor:currentUser,ts:new Date().toISOString()};
  const est=cSaldo(r.x)<=0.5?'cobrado':((r.x.abonos||[]).length?'parcial':'facturado');
  store.updatePayment(r.x.id,{factura:fac,estado:est,paid:est==='cobrado'});
  /* Los datos fiscales del cliente se llenan desde el XML solo si están vacíos:
     nunca se sobrescribe un RFC/régimen ya capturado. */
  const patchCli={};
  const cCli=r.c||{};
  if(d.rfcEmisor===COB_RFC_NUWEK){          // Nuwek emite: el receptor es el cliente
    if((!cCli.rfc||cCli.rfc==='XAXX010101000')&&d.rfcReceptor&&d.rfcReceptor!=='XAXX010101000') patchCli.rfc=d.rfcReceptor;
    if(!cCli.razon&&d.nombreReceptor) patchCli.razon=d.nombreReceptor;
    if(!cCli.regimenFiscal&&d.regimenReceptor) patchCli.regimenFiscal=d.regimenReceptor;
    if(!cCli.usoCFDI&&d.usoCFDIReceptor) patchCli.usoCFDI=d.usoCFDIReceptor;
    if(/^\d{5}$/.test(d.cpReceptor||'')){
      const locNueva=cobConCP(cCli.location,d.cpReceptor);
      if(locNueva!==String(cCli.location||'')) patchCli.location=locNueva;
    }
  } else if(d.rfcReceptor===COB_RFC_NUWEK){ // el cliente emite a Nuwek: el emisor es el cliente
    if((!cCli.rfc||cCli.rfc==='XAXX010101000')&&d.rfcEmisor&&d.rfcEmisor!=='XAXX010101000') patchCli.rfc=d.rfcEmisor;
    if(!cCli.razon&&d.nombreEmisor) patchCli.razon=d.nombreEmisor;
    if(!cCli.regimenFiscal&&d.regimenEmisor) patchCli.regimenFiscal=d.regimenEmisor;
  }
  if(d.metodoPago&&!cCli.metodoPago) patchCli.metodoPago=d.metodoPago;
  if(d.formaPago&&!cCli.formaPago) patchCli.formaPago=d.formaPago;
  const fiscalesAuto=Object.keys(patchCli).length>0;
  if(fiscalesAuto&&cCli.id) store.updateClient(cCli.id,patchCli);
  cobAudit('Cargó XML de factura',r.c.name+' · UUID '+d.uuid+' · '+cMoney(d.total)+(fiscalesAuto?' · datos fiscales del cliente actualizados desde el XML':''),{projectId:r.p.id,clientId:r.c.id});
  cobModal=null;
  shareToast('🧾 Factura CFDI 4.0 validada y guardada.'+(fiscalesAuto?' Datos fiscales del cliente actualizados desde el XML.':''));
  render();
}
function cobXmlManualSave(){
  if(!cobCan('xml')){ alert('Tu perfil no puede cargar XML.'); return; }
  const m=cobModal; if(!m) return;
  const uuid=(val('cobm-uuid')||'').trim().toUpperCase();
  const folio=(val('cobm-folio')||'').trim();
  const total=+val('cobm-total')||0;
  const met=val('cobm-met')||'PPD';
  if(!uuid||!total){ alert('Captura al menos el UUID y el total.'); return; }
  const r=cRowOf(m.payId); if(!r) return;
  const fac={uuid,folio,serie:'',fecha:todayISO(),metodoPago:met,total,subtotal:Math.round(total/1.16*100)/100,iva:Math.round((total-total/1.16)*100)/100,manual:true,cargadoPor:currentUser,ts:new Date().toISOString()};
  const est=cSaldo(r.x)<=0.5?'cobrado':((r.x.abonos||[]).length?'parcial':'facturado');
  store.updatePayment(r.x.id,{factura:fac,estado:est,paid:est==='cobrado'});
  cobAudit('Capturó factura manual (contingencia)',r.c.name+' · UUID '+uuid+' · '+cMoney(total),{projectId:r.p.id,clientId:r.c.id});
  cobModal=null; shareToast('Factura capturada manualmente. Recuerda completar el XML cuando lo tengas.');
  render();
}

/* ---- modal: abono ---- */
function cobAbonoModal(){
  const r=cRowOf(cobModal.payId); if(!r) return cobHead('Abono','');
  const x=r.x, total=+x.amount||0, ab=cAbonado(x), saldo=cSaldo(x);
  const extra=!!cobModal.extra||saldo<=0.5;   // obligación liquidada: solo cabe un bono adicional
  const next=(store.paymentsOf(x.projectId)||[]).filter(y=>y.dueDate>x.dueDate&&!cCancelada(y)&&cSaldo(y)>0).sort((a,b)=>a.dueDate<b.dueDate?-1:1)[0]||null;
  return cobHead(extra?'🎁 Registrar bono adicional':'💵 Registrar cobro / abono',
    cE(r.c.name)+' · vence '+(x.dueDate?cFechaCorta(x.dueDate):'—')+(extra?' · obligación liquidada':''))+
  `<div class="cob-modal-body">
    <div class="cob-parse" style="grid-template-columns:repeat(3,1fr)">
      <div class="r"><span>Total obligación</span><b>${cMoney(total)}</b></div>
      <div class="r"><span>Ya cobrado</span><b style="color:var(--cob-green)">${cMoney(ab)}</b></div>
      <div class="r"><span>${extra?'Bono acumulado':'Saldo por cobrar'}</span><b style="color:${extra||saldo<=0.5?'var(--cob-green)':'var(--cob-red)'}">${cMoney(extra?Math.max(0,ab-total):saldo)}</b></div>
    </div>
    <div class="cob-sep"></div>
    <div class="cob-field row">
      <div><label>Fecha real del pago</label><input id="cob-a-fecha" type="date" value="${todayISO()}"></div>
      <div><label>Monto del ${extra?'bono':'abono'}</label><input id="cob-a-monto" type="number" min="0" step="0.01" value="${extra?0:saldo}" oninput="cobAbonoCalc()"></div>
    </div>
    ${extra?'':`<div class="cob-quick"><span>Monto rápido:</span>
      ${[25,50,75,100].map(pc=>`<button type="button" class="cob-mini" onclick="cobAbonoPct(${pc})">${pc===100?'Saldo completo':pc+'%'}</button>`).join('')}
    </div>`}
    <div class="cob-hint" style="margin:4px 0 8px">${extra
      ?'La obligación ya está pagada. Este <b>bono adicional</b> se suma a lo cobrado y queda en el historial con la etiqueta «bono»; no modifica el plan de cobros.'
      :'Puedes cobrar solo una parte: cambia el monto y la obligación queda como <b>«Parcial»</b> con el saldo pendiente.'}</div>
    <div class="cob-field"><label>Forma de pago</label><select id="cob-a-forma">${Object.keys(COB_FORMA_PAGO).map(k=>`<option value="${k}" ${((r.c.formaPago||'03')===k)?'selected':''}>${cE(COB_FORMA_PAGO[k])}</option>`).join('')}</select></div>
    <div class="cob-field"><label>Referencia bancaria (opcional)</label><input id="cob-a-ref" placeholder="Ej. SPEI 123456 / cheque 0045"></div>
    <div class="cob-field"><label>Nota (opcional)</label><input id="cob-a-nota" placeholder="${extra?'Ej. bono por volumen / ajuste a favor':'Ej. abono parcial acordado'}"></div>
    ${!extra&&next?`<div class="cob-radio" style="margin-top:6px"><label style="cursor:pointer"><input type="checkbox" id="cob-a-carry" onchange="cobAbonoCalc()"> Trasladar el saldo por cobrar al siguiente pago (${cFechaCorta(next.dueDate)} · ${cMoney(next.amount)})</label></div>`:''}
    <div class="cob-alert ok" id="cob-a-preview">${extra?`Bono de <b>${cMoney(0)}</b> · se sumará a lo cobrado`:`Nuevo saldo: <b>${cMoney(0)}</b>`}</div>
    ${!extra&&next?`<div class="cob-hint">Si trasladas el saldo, el siguiente pago sube y esta obligación queda cubierta administrativamente. Ej.: 39,000 con abono de 25,000 → 14,000 se suman al mes siguiente (39,000 + 14,000 = 53,000).</div>`:''}
  </div>
  <div class="cob-modal-foot"><button class="cob-btn ghost" onclick="cobCloseModal()">Cancelar</button><button class="cob-btn" onclick="cobSaveAbono()">${extra?'Registrar bono':'Registrar abono'}</button></div>`;
}
function cobAbonoCalc(){
  const r=cRowOf(cobModal&&cobModal.payId); if(!r) return;
  const saldo=cSaldo(r.x);
  const extra=!!(cobModal&&cobModal.extra)||saldo<=0.5;
  const monto=Math.max(0,+val('cob-a-monto')||0);
  const prev=document.getElementById('cob-a-preview');
  if(!prev) return;
  if(extra){ prev.innerHTML='Bono de <b>'+cMoney(monto)+'</b> · se sumará a lo cobrado'; return; }
  const carry=document.getElementById('cob-a-carry');
  const resto=Math.max(0,saldo-monto);
  if(carry&&carry.checked&&resto>0) prev.innerHTML='Saldo de esta obligación: <b>'+cMoney(0)+'</b> · se trasladan <b>'+cMoney(resto)+'</b> al siguiente pago.';
  else prev.innerHTML='Nuevo saldo: <b>'+cMoney(resto)+'</b>'+(resto>0.5&&monto>0?' · quedará como <b>Parcial</b>':'');
}
/* montos rápidos para un cobro parcial */
function cobAbonoPct(pc){
  const r=cRowOf(cobModal&&cobModal.payId); if(!r) return;
  const el=document.getElementById('cob-a-monto'); if(!el) return;
  el.value=Math.round(cSaldo(r.x)*(+pc||0)/100*100)/100;
  cobAbonoCalc();
}
function cobSaveAbono(){
  if(!cobCan('abonar')){ alert('Tu perfil no puede registrar abonos.'); return; }
  const m=cobModal; const r=cRowOf(m&&m.payId); if(!r) return;
  const x=r.x, saldo=cSaldo(x);
  const extra=!!(m&&m.extra)||saldo<=0.5;   // bono adicional sobre una obligación ya liquidada
  const fecha=val('cob-a-fecha')||todayISO();
  const monto=+val('cob-a-monto')||0;
  const forma=val('cob-a-forma')||'03';
  const ref=(val('cob-a-ref')||'').trim();
  const nota=(val('cob-a-nota')||'').trim();
  const carryEl=document.getElementById('cob-a-carry'); const carry=!!(carryEl&&carryEl.checked)&&!extra;
  if(!(monto>0)){ alert('El monto del '+(extra?'bono':'abono')+' debe ser mayor a cero.'); return; }
  if(!extra&&monto>saldo+1){ alert('El monto ('+cMoney(monto)+') supera el saldo por cobrar ('+cMoney(saldo)+').'); return; }
  const abonos=(x.abonos||[]).concat([Object.assign({id:'ab_'+Date.now().toString(36)+Math.random().toString(36).slice(2,5),fecha,monto,formaPago:forma,referencia:ref,nota,por:currentUser,ts:new Date().toISOString()},extra?{extra:true}:{})]);
  const nuevoAb=abonos.reduce((n,a)=>n+(+a.monto||0),0);
  const resto=Math.max(0,(+x.amount||0)-nuevoAb);
  const patch={abonos};
  let movido=0;
  if(carry&&resto>0.5){
    const next=(store.paymentsOf(x.projectId)||[]).filter(y=>y.dueDate>x.dueDate&&!cCancelada(y)).sort((a,b)=>a.dueDate<b.dueDate?-1:1)[0];
    if(next){
      store.updatePayment(next.id,{amount:(+next.amount||0)+Math.round(resto*100)/100,nota:(next.nota?next.nota+' · ':'')+'Incluye '+cMoney(resto)+' trasladados de '+cFechaCorta(x.dueDate)});
      patch.arrastre=Math.round(resto*100)/100; movido=resto;
    }
  }
  patch.cobro={monto:nuevoAb,fecha};
  if(extra){ patch.estado='cobrado'; patch.paid=true; patch.paidDate=x.paidDate||fecha; }
  else { patch.estado=(nuevoAb+(patch.arrastre||0)>= (+x.amount||0)-0.5)?'cobrado':'parcial'; patch.paid=patch.estado==='cobrado'; patch.paidDate=fecha; }
  patch.nota=[x.nota,nota].filter(Boolean).join(' · ');
  store.updatePayment(x.id,patch);
  cobAudit(extra?'Registró bono adicional':'Registró abono',r.c.name+' · '+cMoney(monto)+' · '+COB_FORMA_PAGO[forma]+(movido?' · trasladó '+cMoney(movido):'')+(ref?' · ref '+ref:''),{projectId:r.p.id,clientId:r.c.id});
  cobModal=null;
  shareToast((extra?'🎁 Bono adicional de ':'💵 Abono de ')+cMoney(monto)+' registrado.'+(movido?' Saldo de '+cMoney(movido)+' trasladado.':''));
  render();
}

/* tabla de bonos/pagos de una obligación (la usan el detalle y la lista de abonos) */
function cobAbonosTable(r){
  const list=(r.x.abonos||[]).slice().sort((a,b)=>String(a.fecha||'').localeCompare(String(b.fecha||''))||String(a.ts||'').localeCompare(String(b.ts||'')));
  if(!list.length) return '<div class="cob-obls-empty">Sin bonos ni pagos registrados todavía.</div>';
  let seq=0, acum=0;
  const rows=list.map(a=>{
    acum+=+a.monto||0;
    const esExtra=!!a.extra;
    seq++;
    const u=(store.d.staff||[]).find(z=>z.id===(a.por||''))||{name:'—'};
    const forma=cE(COB_FORMA_PAGO[a.formaPago||a.forma]||a.formaPago||a.forma||'—');
    const ref=a.referencia||a.ref||'';
    const nota=a.nota||'';
    return `<tr><td><b>${seq}</b></td><td>${cFechaCorta(a.fecha)}${a.ts&&cobHora(a.ts)?`<div class="cob-tbl-sub" title="Hora real en que se registró el movimiento">🕐 reg. ${cobHora(a.ts)}</div>`:''}</td><td>Bono ${seq} pagado${esExtra?' <span class="cob-rep prog">🎁 extra</span>':''}</td><td class="num"><b>${cMoney(a.monto)}</b><div class="cob-tbl-sub">acum. ${cMoney(acum)}</div></td><td>${forma}${ref?`<div class="cob-tbl-sub">${cE(ref)}</div>`:''}</td><td>${cE(u.name)}${nota?`<div class="cob-tbl-sub">${cE(nota)}</div>`:''}</td></tr>`;
  }).join('');
  const arr=+r.x.arrastre||0;
  return `<table class="cob-tbl"><thead><tr><th>N.º</th><th>Fecha y hora</th><th>Concepto</th><th class="num">Monto</th><th>Forma / Referencia</th><th>Quién</th></tr></thead><tbody>${rows}</tbody></table><div class="cob-leg" style="margin-top:10px"><span>Total cobrado <b>${cMoney(cAbonado(r.x))}</b></span><span>Saldo por cobrar <b>${cMoney(cSaldo(r.x))}</b></span>${arr>0.5?`<span>↪ Trasladado a la siguiente mensualidad <b>${cMoney(arr)}</b></span>`:''}</div>`;
}

/* ---- modal: detalle de la obligación (bonos, pagos, factura y REP) ---- */
function cobDetalleModal(){
  const r=cRowOf(cobModal.payId); if(!r) return cobHead('Detalle','');
  const x=r.x, p=r.p, f=x.factura||{};
  const parc=cobParcMap(r.c.id)[x.id]||{};
  const est=cobEstadoPlan(x);
  const total=+x.amount||0, cobrado=cAbonado(x), saldo=cSaldo(x);
  const pct=total?Math.min(100,Math.round(cobrado/total*100)):0;
  const abonos=x.abonos||[], reps=x.rep||[];
  const cancel=cCancelada(x);
  const puede=cobCan('abonar')&&saldo>0.5&&!cancel;
  const esExtra=cobCan('abonar')&&saldo<=0.5&&!cancel;
  const repTxt=reps.length?('✓ '+reps.length+' cargado(s)'):(abonos.length?'⚠ Falta REP':'Pendiente de pago');
  const folioTxt=(f.serie||'')+(f.folio||'')||f.uuid||'';
  const acts=[];
  if(cobCan('xml')&&!cancel) acts.push(`<button class="cob-btn sm ghost" onclick="cobOpenXml('${x.id}')">${f.uuid?'🔑 Ver XML':'📥 Cargar XML'}</button>`);
  if(cobCan('rep')&&f.uuid&&(f.metodoPago==='PPD'||(f.metodoPago||'')==='')&&abonos.length) acts.push(`<button class="cob-btn sm ghost" onclick="cobOpenRep('${x.id}')">➕ REP 2.0</button>`);
  if((cobCan('contrato')||cobCan('fechas'))&&!cancel) acts.push(`<button class="cob-btn sm ghost" onclick="cobOpenEdit('${x.id}')">✏️ Editar obligación</button>`);
  acts.push(`<button class="cob-btn sm ghost" onclick="cobGoClientPlan('${x.id}')">➡️ Ver en Plan de Cobros</button>`);
  return cobHead('👁 Detalle de la obligación',
    cE(r.c.name)+' · '+cE(p.name)+(parc.i?` · Parcialidad ${parc.i}/${parc.n}`:'')+(x.dueDate?' · vence '+cFechaCorta(x.dueDate):''))+
  `<div class="cob-modal-body">
    <div class="cob-parse" style="grid-template-columns:repeat(3,1fr)">
      <div class="r"><span>Total obligación</span><b>${cMoney(total)}</b></div>
      <div class="r"><span>Cobrado</span><b style="color:var(--cob-green)">${cMoney(cobrado)}</b></div>
      <div class="r"><span>Saldo por cobrar</span><b style="color:${saldo>0.5?'var(--cob-red)':'var(--cob-green)'}">${cMoney(saldo)}</b></div>
    </div>
    <div class="cob-det-est"><span class="cob-badge ${est.cls}">${est.txt}</span>${est.sub?`<span class="cob-mut" style="font-size:.74rem">${cE(est.sub)}</span>`:''}<span class="cob-mut" style="font-size:.74rem;margin-left:auto">${pct}% cobrado</span></div>
    ${(cobrado>0||saldo>0)?`<div class="cob-prog" style="margin-top:0"><i style="width:${pct}%"></i></div>`:''}
    <div class="cob-sep"></div>
    <b style="font-size:.88rem">💵 Bonos y pagos registrados</b> <span class="cob-mut" style="font-size:.74rem">(${abonos.length})</span>
    <div style="margin-top:8px">${cobAbonosTable(r)}</div>
    ${puede?`<div class="cob-abono-cta" style="margin-top:12px"><button class="cob-btn" onclick="cobOpenAbono('${x.id}')">＋ ${abonos.length?'Registrar otro abono':'Registrar pago'}</button><span>Puedes abonar cualquier cantidad hasta ${cMoney(saldo)}.</span></div>`:''}
    <div class="cob-sep"></div>
    <b style="font-size:.88rem">🧾 Factura y complementos</b>
    <div class="cob-parse" style="grid-template-columns:1fr 1fr;margin-top:8px">
      <div class="r"><span>Factura</span><b>${folioTxt?cE(folioTxt):'Sin factura cargada'}</b></div>
      <div class="r"><span>Total CFDI</span><b>${f.total?cMoney(f.total):'—'}</b></div>
      <div class="r"><span>UUID</span><b style="font-size:.68rem;word-break:break-all">${cE(f.uuid||'—')}</b></div>
      <div class="r"><span>Método / Forma</span><b>${cE(f.metodoPago||'—')}${f.formaPago?' / '+cE(COB_FORMA_PAGO[f.formaPago]||f.formaPago):''}</b></div>
      <div class="r"><span>Complemento REP 2.0</span><b>${repTxt}</b></div>
      <div class="r"><span>Fecha de cobro</span><b>${x.dueDate?cobDateDash(x.dueDate):'—'}</b></div>
      ${x.nota?`<div class="r"><span>Nota</span><b>${cE(x.nota)}</b></div>`:''}
    </div>
    ${reps.length?`<table class="cob-tbl" style="margin-top:8px"><thead><tr><th>Fecha REP</th><th class="num">Monto</th><th>UUID REP</th></tr></thead><tbody>${reps.map(z=>`<tr><td>${cFechaCorta(z.fecha)}</td><td class="num">${cMoney(z.monto)}</td><td style="font-size:.68rem">${cE(z.uuid||'—')}</td></tr>`).join('')}</tbody></table>`:''}
    <div class="cob-btnrow" style="margin-top:12px">${acts.join('')}</div>
  </div>
  <div class="cob-modal-foot"><button class="cob-btn ghost" onclick="cobCloseModal()">Cerrar</button>${puede?`<button class="cob-btn" onclick="cobOpenAbono('${x.id}')">＋ ${abonos.length?'Nuevo abono':'Registrar pago'}</button>`:esExtra?`<button class="cob-btn" onclick="cobOpenAbono('${x.id}',true)">🎁 Bono adicional</button>`:''}</div>`;
}

/* ---- modal: lista de abonos ---- */
function cobAbonosListModal(){
  const r=cRowOf(cobModal.payId); if(!r) return cobHead('Abonos','');
  const list=(r.x.abonos||[]).slice().sort((a,b)=>(a.fecha||'')<(b.fecha||'')?-1:1);
  const saldo=cSaldo(r.x);
  const puede=cobCan('abonar')&&saldo>0.5&&!cCancelada(r.x);
  const extra=cobCan('abonar')&&saldo<=0.5&&!cCancelada(r.x);
  const sig=cobNextOpenOf(r);
  let cta='';
  if(puede){
    cta=`<div class="cob-abono-cta"><button class="cob-btn" onclick="cobOpenAbono('${r.x.id}')">＋ Registrar otro abono</button><span>Puedes abonar cualquier cantidad hasta ${cMoney(saldo)}. La obligación seguirá como «Parcial».</span></div>`;
  } else if(extra){
    cta=`<div class="cob-abono-cta"><button class="cob-btn" onclick="cobOpenAbono('${r.x.id}',true)">🎁 Registrar bono adicional</button><span>Esta obligación ya está liquidada. Si el cliente pagó de más, regístralo como bono adicional (se suma a lo cobrado).</span></div>`
      +(sig?`<div class="cob-abono-cta alt"><button class="cob-btn ghost" onclick="cobOpenAbono('${sig.id}')">➡️ Abonar a la siguiente mensualidad · ${cFechaCorta(sig.dueDate)} · ${cMoney(cSaldo(sig))}</button></div>`:'');
  } else {
    cta=`<div class="cob-hint">${cCancelada(r.x)?'Esta obligación está cancelada: no admite más abonos.':'Obligación liquidada: no queda saldo por abonar.'}</div>`;
  }
  return cobHead('💵 Abonos registrados',cE(r.c.name)+' · '+cMoney(r.x.amount))+
  `<div class="cob-modal-body">
    <div class="cob-parse" style="grid-template-columns:repeat(3,1fr);margin-bottom:10px">
      <div class="r"><span>Total obligación</span><b>${cMoney(+r.x.amount||0)}</b></div>
      <div class="r"><span>Cobrado</span><b style="color:var(--cob-green)">${cMoney(cAbonado(r.x))}</b></div>
      <div class="r"><span>Saldo por cobrar</span><b style="color:${saldo>0.5?'var(--cob-red)':'var(--cob-green)'}">${cMoney(saldo)}</b></div>
    </div>
    ${cta}
    ${cobAbonosTable(r)}</div>
  <div class="cob-modal-foot"><button class="cob-btn ghost" onclick="cobCloseModal()">Cerrar</button>${puede?`<button class="cob-btn" onclick="cobOpenAbono('${r.x.id}')">＋ Nuevo abono</button>`:extra?`<button class="cob-btn" onclick="cobOpenAbono('${r.x.id}',true)">🎁 Bono adicional</button>`:''}</div>`;
}
/* siguiente obligación abierta del mismo proyecto (para cobrar después de liquidar una) */
function cobNextOpenOf(r){
  return (store.paymentsOf(r.p.id)||[]).filter(y=>!cCancelada(y)&&cSaldo(y)>0.5)
    .sort((a,b)=>(a.dueDate||'')<(b.dueDate||'')?-1:1)[0]||null;
}

/* ---- modal: cancelar factura ---- */
function cobCancelModal(){
  const r=cRowOf(cobModal.payId); if(!r) return cobHead('Cancelar factura','');
  const f=r.x.factura||{};
  const otros=cRows().filter(z=>z.x.id!==r.x.id&&z.x.factura&&z.x.factura.uuid).map(z=>z.x.factura.uuid);
  return cobHead('⛔ Cancelar factura ante el SAT',cE(r.c.name)+' · UUID '+(f.uuid||'—'))+
  `<div class="cob-modal-body">
    <div class="cob-alert err">La cancelación es definitiva y queda registrada en la bitácora con tu usuario y la fecha/hora. Después debes timbrar la factura sustituta si aplica.</div>
    <div class="cob-field"><label>Motivo de cancelación (SAT)</label><select id="cob-c-motivo">${Object.keys(COB_MOTIVOS).map(k=>`<option value="${k}" ${k==='02'?'selected':''}>${cE(COB_MOTIVOS[k])}</option>`).join('')}</select></div>
    <div class="cob-field"><label>UUID sustituto (obligatorio en motivo 01)</label><input id="cob-c-uuid" placeholder="UUID de la factura que la sustituye" list="cob-uuid-list"><datalist id="cob-uuid-list">${otros.map(u=>`<option value="${u}">`).join('')}</datalist></div>
    <div class="cob-field"><label>Nota interna (opcional)</label><input id="cob-c-nota" placeholder="Ej. se reexpide con RFC corregido"></div>
  </div>
  <div class="cob-modal-foot"><button class="cob-btn ghost" onclick="cobCloseModal()">Volver</button><button class="cob-btn danger" onclick="cobSaveCancel()">⛔ Cancelar factura</button></div>`;
}
function cobSaveCancel(){
  if(!cobCan('cancelar')){ alert('Solo Supervisión/Finanzas o Dirección pueden cancelar facturas.'); return; }
  const r=cRowOf(cobModal&&cobModal.payId); if(!r) return;
  const motivo=val('cob-c-motivo')||'02';
  const uuid2=(val('cob-c-uuid')||'').trim().toUpperCase();
  const nota=(val('cob-c-nota')||'').trim();
  if(motivo==='01'&&!uuid2){ alert('El motivo 01 exige el UUID de la factura que sustituye.'); return; }
  if(!confirm('¿Cancelar definitivamente la factura '+(r.x.factura&&r.x.factura.uuid||'')+'?\n\nMotivo '+motivo+': '+COB_MOTIVOS[motivo])) return;
  const cancelacion={fecha:todayISO(),motivo,sustituto:uuid2||'',nota,por:currentUser,ts:new Date().toISOString()};
  store.updatePayment(r.x.id,{cancelacion,estado:'cancelada',paid:false});
  cobAudit('Canceló factura',r.c.name+' · UUID '+(r.x.factura&&r.x.factura.uuid||'—')+' · motivo '+motivo+(uuid2?' · sustituye '+uuid2:'')+(nota?' · '+nota:''),{projectId:r.p.id,clientId:r.c.id});
  cobModal=null; shareToast('⛔ Factura cancelada y registrada en bitácora.');
  render();
}

/* ---- modal: REP 2.0 ---- */
function cobRepModal(){
  const r=cRowOf(cobModal.payId); if(!r) return cobHead('REP 2.0','');
  const f=r.x.factura||{}; const reps=r.x.rep||[]; const m=cobModal;
  return cobHead('📄 Complemento de Pago · REP 2.0',cE(r.c.name)+' · factura '+(f.uuid||'—'))+
  `<div class="cob-modal-body">
    <div class="cob-alert ok">Para facturas PPD: carga el XML del complemento (TipoDeComprobante = P) y se registra el abono automáticamente ligado al UUID de esta factura.</div>
    <div class="cob-drop" onclick="document.getElementById('cob-rep-file').click()" ondragover="event.preventDefault();this.classList.add('over')" ondragleave="this.classList.remove('over')" ondrop="cobRepDrop(event)">
      <div style="font-size:1.6rem;margin-bottom:6px">📄</div><b>Arrastra el XML del REP 2.0</b> o haz clic para elegirlo
    </div>
    <input type="file" id="cob-rep-file" accept=".xml,text/xml,application/xml" style="display:none" onchange="cobRepFile(this)">
    ${m.errors.length?`<div class="cob-alert err"><ul>${m.errors.map(e=>`<li>${cE(e)}</li>`).join('')}</ul></div>`:''}
    ${m.parsed?`<div class="cob-alert ok">✅ REP leído · pago ${cMoney(m.parsed.monto)} · ${cE(m.parsed.fechaPago||'')} · ${m.parsed.doctos.length} documento(s)</div>
      <div class="cob-parse"><div class="r"><span>UUID REP</span><b>${cE(m.parsed.uuid||'—')}</b></div><div class="r"><span>Forma de pago</span><b>${cE(COB_FORMA_PAGO[m.parsed.formaPago]||m.parsed.formaPago||'—')}</b></div></div>
      <div class="cob-btnrow" style="margin-top:10px"><button class="cob-btn" onclick="cobSaveRep()">💵 Registrar abono del REP</button></div>`:''}
    ${reps.length?`<div class="cob-sep"></div><b style="font-size:.78rem">Complementos ya cargados</b>
      <table class="cob-tbl" style="margin-top:6px"><thead><tr><th>Fecha</th><th class="num">Monto</th><th>UUID REP</th></tr></thead><tbody>${reps.map(z=>`<tr><td>${cFechaCorta(z.fecha)}</td><td class="num">${cMoney(z.monto)}</td><td style="font-size:.68rem">${cE(z.uuid||'—')}</td></tr>`).join('')}</tbody></table>`:''}
  </div>
  <div class="cob-modal-foot"><button class="cob-btn ghost" onclick="cobCloseModal()">Cerrar</button></div>`;
}
function cobRepFile(input){
  const f=input&&input.files&&input.files[0]; if(!f) return;
  const payId=cobModal&&cobModal.payId;
  const rd=new FileReader();
  rd.onload=()=>{ if(!cobModal||cobModal.payId!==payId) return; const res=cobParseRep(String(rd.result||''),cRowOf(payId)); cobModal.parsed=res.d; cobModal.errors=res.errors; render(); };
  rd.readAsText(f,'UTF-8');
}
function cobRepDrop(ev){
  ev.preventDefault(); const el=ev.currentTarget; if(el) el.classList.remove('over');
  const f=ev.dataTransfer&&ev.dataTransfer.files&&ev.dataTransfer.files[0]; if(!f) return;
  const payId=cobModal&&cobModal.payId;
  const rd=new FileReader();
  rd.onload=()=>{ if(!cobModal||cobModal.payId!==payId) return; const res=cobParseRep(String(rd.result||''),cRowOf(payId)); cobModal.parsed=res.d; cobModal.errors=res.errors; render(); };
  rd.readAsText(f,'UTF-8');
}
function cobParseRep(text,r){
  const out={errors:[],d:null};
  let doc; try{ doc=new DOMParser().parseFromString(text,'application/xml'); }catch(_){ out.errors.push('XML inválido.'); return out; }
  if(doc.getElementsByTagName('parsererror').length){ out.errors.push('No se pudo interpretar el XML.'); return out; }
  const comp=cobFind(doc,'Comprobante'); if(!comp){ out.errors.push('No se encontró <Comprobante>.'); return out; }
  const at=(el,n)=>el?(el.getAttribute(n)||''):'';
  const tipo=at(comp,'TipoDeComprobante');
  if(tipo!=='P'){ out.errors.push('TipoDeComprobante = "'+(tipo||'—')+'". Un complemento de pago debe ser tipo P.'); return out; }
  const d={tipo,fechaPago:'',monto:0,formaPago:'',uuid:'',doctos:[]};
  const tfd=cobFind(doc,'TimbreFiscalDigital'); d.uuid=(at(tfd,'UUID')||'').toUpperCase();
  const pago=cobFind(doc,'Pago'); if(!pago){ out.errors.push('No se encontró el nodo Pago (Pago20:Pago).'); return out; }
  d.fechaPago=at(pago,'FechaPago')||'';
  d.monto=cNum(at(pago,'Monto'));
  d.formaPago=at(pago,'FormaDePagoP')||'';
  cobFindAll(doc,'DoctoRelacionado').forEach(el=>d.doctos.push({uuid:(at(el,'IdDocumento')||'').toUpperCase(),impPagado:cNum(at(el,'ImpPagado'))}));
  if(!d.uuid) out.errors.push('El REP no trae UUID (Timbre Fiscal Digital).');
  if(!(d.monto>0)) out.errors.push('El REP no trae un Monto de pago válido.');
  if(!d.doctos.length) out.errors.push('El REP no trae documentos relacionados (DoctoRelacionado).');
  if(r){
    const fac=(r.x.factura||{}).uuid||'';
    if(fac&&!d.doctos.some(z=>z.uuid===fac)) out.errors.push('El REP no corresponde al UUID de esta factura ('+fac+').');
    if(d.monto>cSaldo(r.x)+1) out.errors.push('El monto del REP ('+cMoney(d.monto)+') supera el saldo por cobrar ('+cMoney(cSaldo(r.x))+').');
  }
  out.d=d; return out;
}
function cobSaveRep(){
  if(!cobCan('rep')){ alert('Tu perfil no puede cargar complementos de pago.'); return; }
  const m=cobModal; const r=cRowOf(m&&m.payId); if(!r||!m.parsed) return;
  const d=m.parsed, x=r.x;
  if(d.uuid&&(x.rep||[]).some(z=>z.uuid===d.uuid)){ alert('Ese complemento ya está cargado.'); return; }
  const fecha=(d.fechaPago||'').slice(0,10)||todayISO();
  const abonos=(x.abonos||[]).concat([{id:'ab_'+Date.now().toString(36),fecha,monto:d.monto,formaPago:d.formaPago||'03',referencia:'REP '+(d.uuid||''),nota:'Complemento de pago 2.0',por:currentUser,ts:new Date().toISOString()}]);
  const ab=abonos.reduce((n,a)=>n+(+a.monto||0),0);
  const rep=(x.rep||[]).concat([{uuid:d.uuid,fecha,monto:d.monto,doctos:d.doctos,formaPago:d.formaPago,ts:new Date().toISOString()}]);
  const nuevoEstado=ab+(+x.arrastre||0)>=(+x.amount||0)-0.5?'cobrado':'parcial';
  store.updatePayment(x.id,{abonos,rep,cobro:{monto:ab,fecha},estado:nuevoEstado,paid:nuevoEstado==='cobrado',paidDate:fecha});
  cobAudit('Cargó REP 2.0',r.c.name+' · UUID '+d.uuid+' · '+cMoney(d.monto),{projectId:r.p.id,clientId:r.c.id});
  cobModal=null; shareToast('📄 REP 2.0 guardado · abono de '+cMoney(d.monto)+' registrado.');
  render();
}

/* ---- modal: editar fecha/monto ---- */
function cobEditModal(){
  const r=cRowOf(cobModal.payId); if(!r) return cobHead('Editar','');
  const canC=cobCan('contrato'), canF=cobCan('fechas');
  const x=r.x, total0=+x.amount||0;
  const sub0=Math.round(total0/1.16*100)/100;
  const pays=store.paymentsOf(r.p.id).slice().sort((a,b)=>String(a.dueDate||'').localeCompare(String(b.dueDate||'')));
  const n=pays.findIndex(y=>y.id===x.id)+1;
  const title=n>0?'Editar Mes '+n:'Editar obligación';
  return cobHead(title,cE(r.c.name)+' · '+cE(r.p.name))+
  `<div class="cob-modal-body cob-edit">
    <div class="cob-edit-grid">
      <div class="cob-field"><label>Subtotal (sin impuestos)</label><input id="cob-e-sub" type="number" step="0.01" min="0" value="${sub0.toFixed(2)}" oninput="cobEditCalc()" ${canC?'':'disabled'}></div>
      <div class="cob-field"><label>Fecha programada</label><input id="cob-e-due" type="date" value="${x.dueDate||''}" ${canF||canC?'':'disabled'}></div>
      <div class="cob-field"><label class="cob-check"><input id="cob-e-iva" type="checkbox" checked onchange="cobEditCalc()" ${canC?'':'disabled'}> Aplicar IVA (16%)</label></div>
      <div class="cob-field"><label>Retención (%)</label><input id="cob-e-ret" type="number" min="0" max="100" step="0.01" value="0" oninput="cobEditCalc()" ${canC?'':'disabled'}></div>
    </div>
    <div class="cob-sum" id="cob-e-sum" aria-live="polite"></div>
    ${(x.abonos||[]).length?'<div class="cob-alert err" style="margin-top:12px">Esta obligación ya tiene abonos: cambia el monto solo si es una corrección real.</div>':''}
  </div>
  <div class="cob-modal-foot cob-edit-foot"><button class="cob-btn ghost" onclick="cobCloseModal()">Cancelar</button><button class="cob-btn primary" onclick="cobSaveEdit()">Guardar cambios</button></div>`;
}
function cobEditTotals(){
  const sub=Math.max(0,+val('cob-e-sub')||0);
  const ivaEl=document.getElementById('cob-e-iva');
  const iva=ivaEl&&ivaEl.checked?sub*0.16:0;
  const ret=sub*(Math.min(100,Math.max(0,+val('cob-e-ret')||0))/100);
  return {sub, iva, ret, total:Math.round((sub+iva-ret)*100)/100};
}
function cobEditCalc(){
  const box=document.getElementById('cob-e-sum'); if(!box) return;
  const t=cobEditTotals();
  const m=n=>'$'+(Number(n)||0).toLocaleString('es-MX',{minimumFractionDigits:2,maximumFractionDigits:2});
  box.innerHTML=`<div class="r"><span>Subtotal:</span><b>${m(t.sub)}</b></div>`+
    `<div class="r"><span>IVA (16%):</span><b>${t.iva?'+':''}${m(t.iva)}</b></div>`+
    (t.ret>0?`<div class="r"><span>Retención:</span><b>−${m(t.ret)}</b></div>`:'')+
    `<div class="r tot"><span>Total Factura:</span><b>${m(t.total)}</b></div>`;
}
function cobSaveEdit(){
  if(!cobCan('contrato')&&!cobCan('fechas')){ alert('Tu perfil no puede editar fechas ni montos.'); return; }
  const r=cRowOf(cobModal&&cobModal.payId); if(!r) return;
  const due=val('cob-e-due')||r.x.dueDate;
  const t=cobEditTotals();
  if(cobCan('contrato')&&!(t.total>0)){ alert('El total de la factura debe ser mayor a cero.'); return; }
  const patch={dueDate:due};
  if(cobCan('contrato')) patch.amount=t.total;
  store.updatePayment(r.x.id,patch);
  cobAudit('Editó obligación',r.c.name+' · '+cFechaCorta(due)+' · '+cMoney(t.total),{projectId:r.p.id,clientId:r.c.id});
  cobModal=null; shareToast('Obligación actualizada.'); render();
}

/* ---------------- copiar ---------------- */
function cobCopy(t){
  try{ navigator.clipboard.writeText(t).then(()=>{ if(typeof shareToast==='function') shareToast('UUID copiado.'); },()=>prompt('Copia:',t)); }
  catch(_){ prompt('Copia:',t); }
}

/* ================== FACTURACIÓN · borrador por proyecto o grupal ==================
   No timbra CFDI: arma el resumen (subtotal, IVA y total) de las obligaciones
   pendientes de un proyecto o de todos los proyectos del cliente, listo para
   copiar o imprimir. El CFDI timbrado se registra con «Cargar XML». */
let cobFacMode='proyecto', cobFacProjId='';
function cobOpenFac(cid){ cobModal={kind:'fac', cid}; cobFacMode='proyecto'; cobFacProjId=''; render(); }
function cobFacModeSet(m){ if(cobFacMode===m) return; cobFacMode=m; render(); }
function cobFacPick(v){ cobFacProjId=v; render(); }
function cobFacRows(){
  const cm=cobModal; if(!cm||!cm.cid) return [];
  let rows=cRows().filter(r=>r.c.id===cm.cid&&!cCancelada(r.x)&&cSaldo(r.x)>0.5)
    .sort((a,b)=>(a.x.dueDate||'')<(b.x.dueDate||'')?-1:(a.x.dueDate||'')>(b.x.dueDate||'')?1:0);
  if(cobFacMode==='proyecto'){
    const pid=cobFacProjId||(rows[0]&&rows[0].p.id);
    rows=rows.filter(r=>r.p.id===pid);
  }
  return rows;
}
function cobFacGroups(rows){
  const g={};
  (rows||[]).forEach(r=>{ (g[r.p.id]=g[r.p.id]||{p:r.p, items:[]}).items.push(r); });
  return Object.keys(g).map(k=>g[k]);
}
function cobFacTotals(){
  const rows=cobFacRows(), total=rows.reduce((n,r)=>n+(+r.x.amount||0),0);
  const sub=total/1.16;
  return { n:rows.length, total, sub, iva:total-sub };
}
function cobMoney2(n){ return '$'+(Math.round((+n||0)*100)/100).toLocaleString('es-MX',{minimumFractionDigits:2,maximumFractionDigits:2}); }
function cobFacClient(){ const cm=cobModal; return (cm&&store.client(cm.cid))||{name:'Cliente'}; }
function cobFacDraft(){
  const c=cobFacClient(), rows=cobFacRows(), groups=cobFacGroups(rows);
  const total=rows.reduce((n,r)=>n+(+r.x.amount||0),0), sub=total/1.16;
  return { c, mode:cobFacMode, groups, n:rows.length, total, sub, iva:total-sub };
}
function cobFacText(){
  const d=cobFacDraft();
  const lines=[];
  lines.push('BORRADOR DE FACTURA · Nuwek');
  lines.push('Cliente: '+d.c.name+(d.c.rfc?' · RFC '+d.c.rfc:''));
  if(d.c.razon) lines.push('Razón social: '+d.c.razon);
  if(d.c.regimenFiscal) lines.push('Régimen: '+d.c.regimenFiscal+(COB_REGIMEN[d.c.regimenFiscal]?' · '+COB_REGIMEN[d.c.regimenFiscal]:''));
  lines.push('Alcance: '+(d.mode==='grupal'?'Grupal · todos los proyectos del cliente':('Proyecto · '+(d.groups[0]?d.groups[0].p.name:'—'))));
  lines.push('');
  d.groups.forEach(g=>{
    lines.push('▸ '+g.p.name);
    g.items.forEach(r=>{ lines.push('  '+cFechaCorta(r.x.dueDate)+'  '+cobMoney2(+r.x.amount||0)+'  '+(r.x.factura&&r.x.factura.uuid?'UUID '+r.x.factura.uuid:'')); });
  });
  lines.push('');
  lines.push('Subtotal: '+cobMoney2(d.sub));
  lines.push('IVA (16%): '+cobMoney2(d.iva));
  lines.push('Total: '+cobMoney2(d.total));
  lines.push('');
  lines.push('Solo datos identificativos: sin NIP, CVV ni claves.');
  return lines.join('\n');
}
function cobFacCopy(){
  const txt=cobFacText();
  try{ navigator.clipboard.writeText(txt).then(()=>{ if(typeof shareToast==='function') shareToast('Resumen de facturación copiado.'); },()=>prompt('Copia el resumen:',txt)); }
  catch(_){ prompt('Copia el resumen:',txt); }
}
function cobFacPrint(){
  const d=cobFacDraft(), c=d.c;
  const hoy=new Date();
  const fecha=hoy.toLocaleDateString('es-MX',{day:'2-digit',month:'long',year:'numeric'})+' · '+hoy.toLocaleTimeString('es-MX',{hour:'2-digit',minute:'2-digit'});
  const projRows=d.groups.map(g=>{
    const gt=g.items.reduce((n,r)=>n+(+r.x.amount||0),0);
    return `<section class="proj"><h3><span>${cE(g.p.name)}</span><span>${cobMoney2(gt)}</span></h3>
      <table><thead><tr><th>Fecha</th><th>Concepto</th><th class="num">Monto</th></tr></thead><tbody>
      ${g.items.map(r=>`<tr><td>${cFechaCorta(r.x.dueDate)}</td><td>Obligación ${cE(r.x.factura&&r.x.factura.folio?'folio '+r.x.factura.folio:cShort(r.x.id))}${r.x.factura&&r.x.factura.uuid?` <small>· UUID ${cE(r.x.factura.uuid)}</small>`:''}</td><td class="num">${cobMoney2(+r.x.amount||0)}</td></tr>`).join('')}
      </tbody></table></section>`;
  }).join('');
  const css=`
    :root{--emerald:#1f3a2e;--gold:#e4bc58;--ink:#1b2721;--mut:#6b7a73;--line:#e6e2d6;--cream:#fbfaf5}
    *{box-sizing:border-box}
    body{font:13px/1.55 'Inter',Arial,Helvetica,sans-serif;color:var(--ink);margin:0;background:#fff}
    .doc{max-width:780px;margin:0 auto;padding:34px 38px 26px}
    header{display:flex;justify-content:space-between;align-items:flex-start;gap:20px;padding-bottom:18px;border-bottom:2px solid var(--emerald)}
    .brand{display:flex;align-items:center;gap:12px}
    .logo{width:46px;height:46px;border-radius:13px;display:grid;place-items:center;background:linear-gradient(135deg,#f7dc8d,#d4a63a);color:#1e1706;font:800 23px 'Sora',Arial,sans-serif;box-shadow:0 10px 20px -10px rgba(212,166,58,.9)}
    .brand b{display:block;font:800 21px 'Sora',Arial,sans-serif;letter-spacing:-.02em;color:var(--emerald);line-height:1.1}
    .brand small{color:var(--mut);font-size:10.5px;letter-spacing:.14em;text-transform:uppercase}
    .doc-type{text-align:right}
    .doc-type h1{margin:0;font:800 15px 'Inter',Arial,sans-serif;letter-spacing:.08em;text-transform:uppercase;color:var(--emerald)}
    .doc-type .tag{display:inline-block;margin-top:7px;padding:3px 10px;border-radius:999px;background:#fff4d6;border:1px solid #ecd9a0;color:#6b520d;font-size:10px;font-weight:800;letter-spacing:.06em}
    .doc-type .meta{margin-top:7px;color:var(--mut);font-size:11px}
    .cols{display:grid;grid-template-columns:1fr 1fr;gap:16px;margin:20px 0 6px}
    .box{border:1px solid var(--line);border-radius:12px;padding:12px 14px;background:var(--cream)}
    .box h2{margin:0 0 7px;font:800 9.5px 'Inter',Arial,sans-serif;letter-spacing:.13em;text-transform:uppercase;color:var(--mut)}
    .box p{margin:2px 0}
    .box b{color:var(--emerald)}
    .scope{margin:14px 0 4px;font-size:11.5px;color:var(--mut)}
    .scope b{color:var(--emerald)}
    .proj{margin-top:16px}
    .proj h3{display:flex;justify-content:space-between;gap:12px;margin:0 0 6px;font:800 12.5px 'Inter',Arial,sans-serif;color:var(--emerald)}
    .proj h3 span:last-child{font-variant-numeric:tabular-nums}
    table{width:100%;border-collapse:collapse}
    th{text-align:left;font:800 9.5px 'Inter',Arial,sans-serif;letter-spacing:.09em;text-transform:uppercase;color:var(--mut);padding:6px 8px;border-bottom:1px solid var(--line)}
    td{padding:7px 8px;border-bottom:1px solid #f1eee4;font-size:12px}
    td small{color:var(--mut)}
    td.num,th.num{text-align:right;font-variant-numeric:tabular-nums}
    .totals{margin-left:auto;width:320px;margin-top:18px;border:1px solid var(--line);border-radius:12px;overflow:hidden}
    .totals .r{display:flex;justify-content:space-between;padding:8px 14px;border-bottom:1px solid var(--line);background:#fff}
    .totals .r span{color:var(--mut)}
    .totals .r b{font-variant-numeric:tabular-nums}
    .totals .r.tot{background:var(--emerald);border:0;font-size:14px}
    .totals .r.tot span{color:#cfe0d6}
    .totals .r.tot b{color:#f7dc8d}
    .note{margin-top:22px;padding:10px 13px;border-left:3px solid var(--gold);background:#fffbe9;border-radius:0 8px 8px 0;font-size:11.5px;color:#6b520d}
    footer{margin-top:26px;padding-top:12px;border-top:1px solid var(--line);display:flex;justify-content:space-between;gap:14px;color:var(--mut);font-size:10.5px}
    .wm{position:fixed;top:44%;left:50%;transform:translate(-50%,-50%) rotate(-24deg);font:800 84px Arial,sans-serif;letter-spacing:.08em;color:rgba(180,50,30,.08);z-index:0;pointer-events:none}
    @media print{.doc{padding:0} body{-webkit-print-color-adjust:exact;print-color-adjust:exact} @page{margin:14mm}}
    @media(max-width:640px){.cols{grid-template-columns:1fr}.doc{padding:20px 16px}}`;
  const html='<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Borrador de factura · '+cE(c.name)+'</title><style>'+css+'</style></head><body><div class="doc"><div class="wm">BORRADOR</div>'+
    '<header><div class="brand"><span class="logo">N</span><div><b>Nuwek</b><small>Gestión Nuwek</small></div></div>'+
    '<div class="doc-type"><h1>Borrador de factura</h1><span class="tag">NO ES UN CFDI</span><div class="meta">'+cE(fecha)+'</div></div></header>'+
    '<div class="cols"><div class="box"><h2>Emisor</h2><p><b>Nuwek</b></p><p>RFC: '+cE(COB_RFC_NUWEK)+'</p><p>Gestión Nuwek</p></div>'+
    '<div class="box"><h2>Receptor</h2><p><b>'+cE(c.name)+'</b></p>'+(c.razon?'<p>'+cE(c.razon)+'</p>':'')+(c.rfc?'<p>RFC: '+cE(c.rfc)+'</p>':'<p>RFC: sin registrar</p>')+
    (c.regimenFiscal?'<p>Régimen: '+cE(c.regimenFiscal)+(COB_REGIMEN[c.regimenFiscal]?' · '+cE(COB_REGIMEN[c.regimenFiscal].split('·')[1]||''):'')+'</p>':'')+
    (c.usoCFDI?'<p>Uso CFDI: '+cE(c.usoCFDI)+' · '+cE(COB_USO_CFDI[c.usoCFDI]||'')+'</p>':'')+'</div></div>'+
    '<div class="scope">Alcance: <b>'+(d.mode==='grupal'?'Grupal · todos los proyectos del cliente':('Proyecto · '+(d.groups[0]?cE(d.groups[0].p.name):'—')))+'</b> · '+d.n+' obligación(es) en '+d.groups.length+' proyecto(s)</div>'+
    projRows+
    '<div class="totals"><div class="r"><span>Subtotal</span><b>'+cobMoney2(d.sub)+'</b></div><div class="r"><span>IVA (16%)</span><b>'+cobMoney2(d.iva)+'</b></div><div class="r tot"><span>Total</span><b>'+cobMoney2(d.total)+'</b></div></div>'+
    '<div class="note">Solo datos identificativos: sin NIP, CVV ni claves bancarias. El CFDI timbrado se registra en el portal con «Cargar XML».</div>'+
    '<footer><span>Nuwek · Gestión Nuwek</span><span>Documento de trabajo · no es un CFDI</span></footer></div></body></html>';
  try{
    const w=window.open('','_blank');
    if(!w){ cobFacCopy(); return; }
    w.document.write(html); w.document.close();
    setTimeout(()=>{ try{ w.focus(); w.print(); }catch(_){} },150);
  }catch(_){ cobFacCopy(); }
}
function cobFacturaModal(){
  const cm=cobModal; const c=cobFacClient();
  const allRows=cRows().filter(r=>r.c.id===cm.cid&&!cCancelada(r.x)&&cSaldo(r.x)>0.5);
  const projs=[]; allRows.forEach(r=>{ if(!projs.some(p=>p.id===r.p.id)) projs.push(r.p); });
  if(!allRows.length) return cobHead('🧾 Facturación · '+c.name,'')+`<div class="cob-modal-body"><div class="cob-obls-empty">Este cliente no tiene obligaciones pendientes por facturar.</div></div><div class="cob-modal-foot"><button class="cob-btn ghost" onclick="cobCloseModal()">Cerrar</button></div>`;
  if(cobFacMode==='proyecto'&&!cobFacProjId) cobFacProjId=projs[0]&&projs[0].id;
  const modes=`<div class="cob-views" style="margin-bottom:12px">
      <button class="${cobFacMode==='proyecto'?'on':''}" onclick="cobFacModeSet('proyecto')">Por proyecto</button>
      <button class="${cobFacMode==='grupal'?'on':''}" onclick="cobFacModeSet('grupal')">Grupal del cliente</button>
    </div>`;
  const pick=cobFacMode==='proyecto'?`<div class="cob-field"><label>Proyecto a facturar</label><select onchange="cobFacPick(this.value)">${projs.map(p=>`<option value="${cE(p.id)}" ${cobFacProjId===p.id?'selected':''}>${cE(p.name)}</option>`).join('')}</select></div>`:'';
  const d=cobFacDraft();
  const groups=d.groups.map(g=>{
    const gt=g.items.reduce((n,r)=>n+(+r.x.amount||0),0);
    return `<div class="cob-fac-group"><div class="cob-fac-group-h"><b>${cE(g.p.name)}</b><span>${cobMoney2(gt)}</span></div>
      <table class="cob-tbl"><thead><tr><th>Fecha</th><th>Concepto</th><th class="num">Monto</th></tr></thead><tbody>
        ${g.items.map(r=>`<tr><td>${cFechaCorta(r.x.dueDate)}</td><td>Obligación ${cE(r.x.factura&&r.x.factura.folio?'folio '+r.x.factura.folio:cShort(r.x.id))}${r.x.factura&&r.x.factura.uuid?`<div class="cob-tbl-sub">UUID ${cE(r.x.factura.uuid)}</div>`:''}</td><td class="num">${cMoney(+r.x.amount||0)}</td></tr>`).join('')}
      </tbody></table></div>`;
  }).join('');
  const sum=`<div class="cob-fac-sum">
      <div class="r"><span>Subtotal</span><b>${cobMoney2(d.sub)}</b></div>
      <div class="r"><span>IVA (16%)</span><b>${cobMoney2(d.iva)}</b></div>
      <div class="r tot"><span>Total ${d.mode==='grupal'?'grupal':''}</span><b>${cobMoney2(d.total)}</b></div>
      <div class="cob-hint" style="margin-top:6px">${d.n} obligación(es) · ${d.groups.length} proyecto(s) · el CFDI timbrado se registra con «Cargar XML».</div>
    </div>`;
  return cobHead('🧾 Facturación · '+c.name,(c.rfc?'RFC '+c.rfc:'sin RFC')+(c.razon?' · '+c.razon:''))+
    `<div class="cob-modal-body">${modes}${pick}${groups}${sum}</div>
    <div class="cob-modal-foot"><button class="cob-btn ghost" onclick="cobCloseModal()">Cerrar</button><button class="cob-btn teal" onclick="cobFacCopy()">📋 Copiar resumen</button><button class="cob-btn" onclick="cobFacPrint()">🖨 Imprimir</button></div>`;
}

/* ================== ADMINISTRACIÓN BANCARIA ==================
   Apartado de Cobranza: bancos → cuentas → tarjetas.
   Solo datos identificativos: nunca NIP, CVV, contraseñas ni claves. */
let cobBanksOpen=false, cobGastosOpen=false, cobEmpresasOpen=false, cobPresupuestosOpen=false, cobBankData=null, cobBankLocal=false, cobBankTab='bancos';
let cobBankQ='', cobBankEstado='', cobBankBancoId='', cobBankCuentaId='', cobBankEmpFiltro='', cobBankForm=null;

function cobBankEmpty(){ return {bancos:[],cuentas:[],tarjetas:[]}; }
function cobBankLocalGet(){ try{ return JSON.parse(localStorage.getItem('nuwekBancos')||'null'); }catch(_){ return null; } }
function cobBankLocalSet(v){ try{ localStorage.setItem('nuwekBancos', JSON.stringify(v)); }catch(_){} }
function cobBankNormalize(v){
  if(!v) return cobBankEmpty();
  if(Array.isArray(v)){   // formato anterior: bancos con cuentas y tarjetas anidadas
    const out=cobBankEmpty();
    v.forEach(b0=>{
      const b={id:b0.id||uid('bk_'),name:b0.name||'Banco',color:b0.color||'#1f3a2e',activo:b0.activo!==false};
      out.bancos.push(b);
      (b0.cuentas||[]).forEach(a0=>{
        const a={id:a0.id||uid('ct_'),bankId:b.id,titular:'',numero:a0.numero||'',clabe:a0.clabe||'',tipo:'Cheques',moneda:a0.moneda||'MXN',estado:a0.estado||'activa',descripcion:a0.alias||''};
        out.cuentas.push(a);
        (a0.tarjetas||[]).forEach(t0=>out.tarjetas.push({id:t0.id||uid('tc_'),accountId:a.id,titular:t0.titular||'',tipo:t0.tipo||'Crédito',marca:t0.marca||'Visa',last4:t0.last4||'',vence:t0.vence||'',estado:t0.estado||'activa',descripcion:t0.alias||''}));
      });
    });
    return out;
  }
  return {bancos:Array.isArray(v.bancos)?v.bancos:[],cuentas:Array.isArray(v.cuentas)?v.cuentas:[],tarjetas:Array.isArray(v.tarjetas)?v.tarjetas:[]};
}
function cobBankDataGet(){ return cobBankData||cobBankNormalize(cobBankLocalGet()); }

/* ---------- cargar: tablas reales → si no existen, ajustes JSON ---------- */
async function cobBankLoad(){
  const before=cobBankData?JSON.stringify(cobBankData):'';
  const wasLocal=cobBankLocal;
  let remote=null;
  try{ if(typeof dbLoadBanking==='function') remote=await dbLoadBanking(); }catch(e){ remote=null; }
  if(remote){
    const remNorm=cobBankNormalize({bancos:Array.isArray(remote.bancos)?remote.bancos:[],cuentas:Array.isArray(remote.cuentas)?remote.cuentas:[],tarjetas:Array.isArray(remote.tarjetas)?remote.tarjetas:[]});
    const local=cobBankNormalize(cobBankLocalGet());
    /* respaldo en la tabla de ajustes: también se fusiona para no perder lo que se guardó ahí
       cuando las tablas aún no existían (antes de correr bancos.sql) */
    let kv={bancos:[],cuentas:[],tarjetas:[]};
    try{ const {data}=await sb.from('settings').select('value').eq('key','bancos').maybeSingle(); if(data&&data.value) kv=cobBankNormalize(JSON.parse(data.value)); }catch(_){}
    const mergeById=(remArr,...mas)=>{ const m=new Map(remArr.map(x=>[x.id,x])); mas.forEach(arr=>(arr||[]).forEach(x=>m.set(x.id,x))); return [...m.values()]; };
    const merged={bancos:mergeById(remNorm.bancos,local.bancos,kv.bancos),cuentas:mergeById(remNorm.cuentas,local.cuentas,kv.cuentas),tarjetas:mergeById(remNorm.tarjetas,local.tarjetas,kv.tarjetas)};
    let allOk=true;
    for(const b of merged.bancos){ if(!remNorm.bancos.some(x=>x.id===b.id)){ try{ if(!(await dbSaveBanco(b))) allOk=false; }catch(_){ allOk=false; } } }
    for(const c of merged.cuentas){ if(!remNorm.cuentas.some(x=>x.id===c.id)){ try{ if(!(await dbSaveCuenta(c))) allOk=false; }catch(_){ allOk=false; } } }
    for(const x of merged.tarjetas){ if(!remNorm.tarjetas.some(t=>t.id===x.id)){ try{ if(!(await dbSaveTarjeta(x))) allOk=false; }catch(_){ allOk=false; } } }
    cobBankData=merged;
    cobBankLocal=!allOk;
    cobBankLocalSet(cobBankData);
  }else{
    let local=cobBankNormalize(cobBankLocalGet()), kvOk=false;
    try{
      const {data,error}=await sb.from('settings').select('value').eq('key','bancos').maybeSingle();
      if(error) throw error;
      kvOk=true;
      if(data&&data.value){ const v=cobBankNormalize(JSON.parse(data.value)); if(v.bancos.length||v.cuentas.length||v.tarjetas.length) local=v; }
    }catch(_){ kvOk=false; }
    cobBankData=local; cobBankLocal=!kvOk;
  }
  /* solo se redibuja si algo cambió: sin parpadeos al abrir el apartado */
  const after=cobBankData?JSON.stringify(cobBankData):'';
  if(after!==before||wasLocal!==cobBankLocal) render();
}
/* ---------- guardar: primero las tablas; si no existen, la tabla de ajustes ---------- */
async function cobBankPersist(kind,item,del){
  const data=cobBankDataGet();
  let dbOk=false;
  try{
    if(typeof dbSaveBanco==='function'){
      if(kind==='banco') dbOk=del?await dbDeleteBanco(item.id):await dbSaveBanco(item);
      else if(kind==='cuenta') dbOk=del?await dbDeleteCuenta(item.id):await dbSaveCuenta(item);
      else dbOk=del?await dbDeleteTarjeta(item.id):await dbSaveTarjeta(item);
    }
  }catch(_){ dbOk=false; }
  cobBankLocalSet(data);
  if(dbOk){ cobBankLocal=false; return; }
  let kvOk=false;
  try{
    if(typeof sb!=='undefined'&&sb){ const {error}=await sb.from('settings').upsert({key:'bancos',value:JSON.stringify(data)},{onConflict:'key'}); kvOk=!error; }
  }catch(_){ kvOk=false; }
  cobBankLocal=true;   // no quedó en las tablas: se muestra como pendiente, aunque haya respaldo en ajustes
  render();
}

/* ---------- consultas de relación ---------- */
/* Logo del banco: iniciales sobre el color de su marca (no se incluyen archivos de marcas registradas). */
const COB_BANK_BRANDS=[
  [/bbva/i,'#072146','BBVA'],
  [/santander/i,'#EC0000','SAN'],
  [/banorte/i,'#EB1C2D','BN'],
  [/hsbc/i,'#DB0011','HSBC'],
  [/banamex|citibanamex|citibank/i,'#0B4EA2','CITI'],
  [/scotiabank/i,'#EC111A','SCO'],
  [/inbursa/i,'#F58220','INB'],
  [/azteca/i,'#0072BC','AZT'],
  [/afirme/i,'#007A33','AFI'],
  [/monex/i,'#003B71','MX'],
  [/banregio/i,'#00447C','BR'],
  [/baj[ií]o/i,'#004990','BBAJIO'],
  [/compartamos/i,'#00A650','COMP'],
  [/bancoppel/i,'#0B3C8A','PEP'],
  [/nubank|^nu$/i,'#820AD1','NU'],
  [/klar/i,'#F50A47','KLAR'],
  [/hey banco|^hey$/i,'#111111','HEY'],
  [/bienestar/i,'#6A1B9A','BE'],
  [/banj[eé]rcito/i,'#004B8D','BJ']
];
function cobBankIni(n){
  const w=String(n||'?').trim().split(/\s+/);
  const s=w.length>1?((w[0][0]||'')+(w[1][0]||'')):w[0].slice(0,2);
  return (s||'?').toUpperCase();
}
function cobBankLogo(bank){
  const b=typeof bank==='string'?cobBankDataGet().bancos.find(x=>x.id===bank):bank;
  const name=(b&&b.name)||'';
  if(!name) return '';
  const hit=COB_BANK_BRANDS.find(x=>x[0].test(name));
  const bg=hit?hit[1]:((b&&b.color)||'#1f3a2e');
  const txt=hit?hit[2]:cobBankIni(name);
  return `<span class="cob-bk-logo" style="background:${cE(bg)}" title="${cE(name)}" aria-hidden="true">${cE(txt)}</span>`;
}
function cobBankName(id){ const b=cobBankDataGet().bancos.find(x=>x.id===id); return b?b.name:'—'; }
function cobBankCuenta(id){ return cobBankDataGet().cuentas.find(x=>x.id===id)||null; }
function cobBankAccountsOf(bankId){ return cobBankDataGet().cuentas.filter(c=>c.bankId===bankId); }
function cobBankCardsOf(accountId){ return cobBankDataGet().tarjetas.filter(t=>t.accountId===accountId); }
function cobBankCuentaLabel(id){ const c=cobBankCuenta(id); if(!c) return '—'; return (c.titular||'Cuenta')+' · '+cobMaskNum(c.numero||c.clabe); }
function cobBankBadge(on,onTxt,offTxt){ return on?`<span class="cob-badge on">${onTxt}</span>`:`<span class="cob-badge off">${offTxt}</span>`; }
function cobMaskNum(n){ n=String(n||''); if(!n) return '—'; return n.length>4?'•••• '+n.slice(-4):n; }

/* ---------- navegación y filtros ---------- */
function cobGoCobranza(){
  cobEmpresasOpen=false; cobBanksOpen=false; cobGastosOpen=false; cobPresupuestosOpen=false;
  if(typeof cobBankLiveStop==='function') cobBankLiveStop();
  render(); cobScrollTop();
}
function cobToggleBancos(){
  cobBanksOpen=!cobBanksOpen; cobBankForm=null;
  if(cobBanksOpen){
    cobGastosOpen=false; cobEmpresasOpen=false; cobPresupuestosOpen=false;
    cobBankTab='bancos'; cobBankQ=''; cobBankEstado=''; cobBankBancoId=''; cobBankCuentaId=''; cobBankEmpFiltro='';
    cobBankLiveStart();
    if(typeof empresasLoad==='function'&&!(typeof empAll==='function'&&empAll().length)) empresasLoad();   // nombres de empresa para agrupar
    /* se pinta de inmediato con lo que ya hay guardado y luego se refresca sin parpadeo */
    if(cobBankData===null){ cobBankData=cobBankNormalize(cobBankLocalGet()); render(); cobScrollTop(); cobBankLoad().catch(()=>{}); return; }
  } else cobBankLiveStop();
  render();
  if(cobBanksOpen) cobScrollTop();
}
/* datos en vivo: mientras el apartado está abierto se refresca desde Supabase */
let cobBankLive=null;
function cobBankLiveStart(){
  if(cobBankLive) return;
  cobBankLive=setInterval(()=>{ try{ if(typeof view!=='undefined'&&view!=='cobranza'){ cobBankLiveStop(); return; } if(document.hidden||!cobBanksOpen||cobBankForm) return; cobBankLoad().catch(()=>{}); }catch(_){} },20000);
  try{ document.addEventListener('visibilitychange',cobBankOnVisible); }catch(_){}
}
function cobBankLiveStop(){
  if(cobBankLive){ clearInterval(cobBankLive); cobBankLive=null; }
  try{ document.removeEventListener('visibilitychange',cobBankOnVisible); }catch(_){}
}
function cobBankOnVisible(){ if(typeof view!=='undefined'&&view!=='cobranza'){ cobBankLiveStop(); return; } if(!document.hidden&&cobBanksOpen&&!cobBankForm) cobBankLoad().catch(()=>{}); }
function cobBankTabSet(tab){ cobBankTab=tab; cobBankForm=null; render(); }
function cobBankSetFilter(k,v){
  if(k==='estado') cobBankEstado=v;
  else if(k==='banco'){ cobBankBancoId=v; cobBankCuentaId=''; }
  else if(k==='cuenta') cobBankCuentaId=v;
  render();
}
function cobBankSetQ(v){
  cobBankQ=v; render();
  const el=document.getElementById('cob-bq');
  if(el){ el.focus(); try{ el.setSelectionRange(v.length,v.length); }catch(_){} }
}
function cobBankSeeAccounts(bankId){ cobBankTab='cuentas'; cobBankBancoId=bankId; cobBankCuentaId=''; cobBankForm=null; render(); }
function cobBankSeeCards(bankId,accountId){ cobBankTab='tarjetas'; cobBankBancoId=bankId||''; cobBankCuentaId=accountId||''; cobBankForm=null; render(); }

/* ---------- activar / desactivar ---------- */
function cobBankToggle(kind,id){
  const d=JSON.parse(JSON.stringify(cobBankDataGet()));
  let item=null;
  if(kind==='banco'){ item=d.bancos.find(x=>x.id===id); if(item) item.activo=item.activo===false; }
  else if(kind==='cuenta'){ item=d.cuentas.find(x=>x.id===id); if(item) item.estado=item.estado==='activa'?'inactiva':'activa'; }
  else { item=d.tarjetas.find(x=>x.id===id); if(item) item.estado=item.estado==='activa'?'inactiva':'activa'; }
  if(!item) return;
  cobBankData=d; render(); cobBankPersist(kind,item,false);
  try{ cobAudit((item.estado==='activa'||item.activo!==false?'Activó':'Desactivó')+' en Bancos', kind==='banco'?item.name:kind==='cuenta'?item.titular+' · '+cobMaskNum(item.numero):item.marca+' · '+item.last4); }catch(_){}
}

/* ---------- eliminar ---------- */
function cobBankRemove(kind,id){
  const d=cobBankDataGet();
  const msg=kind==='banco'?`¿Eliminar el banco «${cobBankName(id)}»?\n\nSe eliminarán sus ${cobBankAccountsOf(id).length} cuenta(s) y sus tarjetas.`
    :kind==='cuenta'?`¿Eliminar esta cuenta bancaria?\n\nSe eliminarán sus ${cobBankCardsOf(id).length} tarjeta(s).`
    :'¿Eliminar esta tarjeta?';
  if(!confirm(msg)) return;
  const nd=JSON.parse(JSON.stringify(d));
  if(kind==='banco'){
    const accIds=d.cuentas.filter(c=>c.bankId===id).map(c=>c.id);
    nd.bancos=nd.bancos.filter(b=>b.id!==id);
    nd.cuentas=nd.cuentas.filter(c=>c.bankId!==id);
    nd.tarjetas=nd.tarjetas.filter(t=>accIds.indexOf(t.accountId)<0);
  } else if(kind==='cuenta'){
    nd.cuentas=nd.cuentas.filter(c=>c.id!==id);
    nd.tarjetas=nd.tarjetas.filter(t=>t.accountId!==id);
  } else nd.tarjetas=nd.tarjetas.filter(t=>t.id!==id);
  cobBankData=nd; render(); cobBankPersist(kind,{id},true);
  try{ cobAudit('Eliminó en Bancos', kind==='banco'?'Banco':kind==='cuenta'?'Cuenta bancaria':'Tarjeta'); }catch(_){}
}

/* ---------- formularios ---------- */
function cobBankFormOpen(kind,opts){
  opts=opts||{};
  cobBankForm={kind, id:opts.id||null, bankId:opts.bankId||null, accountId:opts.accountId||null, empresaId:opts.empresaId||'', draft:{}};
  render(); setTimeout(()=>{ const f=document.querySelector('.cob-bform'); if(f&&f.scrollIntoView) f.scrollIntoView({block:'center',behavior:'smooth'}); },40);
}
function cobBankFormCancel(){ cobBankForm=null; render(); }
function cobBankDraft(e){
  const f=cobBankForm, el=e&&e.target; if(!f||!el||!el.id) return;
  f.draft=f.draft||{}; f.draft[el.id]=el.type==='checkbox'?el.checked:el.value;
}
function bD(id,fallback){ const f=cobBankForm; return f&&f.draft&&f.draft[id]!==undefined?f.draft[id]:fallback; }

function cobBankFormSave(){
  const f=cobBankForm; if(!f) return;
  const d=JSON.parse(JSON.stringify(cobBankDataGet()));
  let ent=null;
  if(f.kind==='banco'){
    const name=(val('bk-name')||'').trim();
    if(!name){ alert('Escribe el nombre del banco.'); return; }
    if(d.bancos.some(b=>b.id!==f.id&&(b.name||'').trim().toLowerCase()===name.toLowerCase())){ alert('Ya existe un banco con ese nombre.'); return; }
    const prev=f.id?d.bancos.find(b=>b.id===f.id):null;
    const ent0={id:f.id||uid('bk_'),name,color:val('bk-color')||'#1f3a2e',activo:prev?prev.activo!==false:true};
    if(prev) ent=Object.assign(prev,ent0); else { d.bancos.push(ent0); ent=ent0; }
  } else if(f.kind==='cuenta'){
    const bankId=val('bc-banco')||f.bankId;
    if(!bankId||!d.bancos.some(b=>b.id===bankId)){ alert('Elige el banco de la cuenta.'); return; }
    const titular=(val('ba-titular')||'').trim();
    if(!titular){ alert('Escribe el nombre del titular.'); return; }
    const numero=(val('ba-num')||'').trim(), clabe=(val('ba-clabe')||'').trim();
    if(!numero&&!clabe){ alert('Escribe el número de cuenta o la CLABE.'); return; }
    if(clabe&&!/^[0-9]{18}$/.test(clabe)){ alert('La CLABE debe tener 18 dígitos.'); return; }
    if(numero&&d.cuentas.some(c=>c.id!==f.id&&c.bankId===bankId&&(c.numero||'')===numero)){ alert('Ese número de cuenta ya existe en este banco.'); return; }
    if(clabe&&d.cuentas.some(c=>c.id!==f.id&&(c.clabe||'')===clabe)){ alert('Esa CLABE ya está registrada en otra cuenta.'); return; }
    const ent0={id:f.id||uid('ct_'),bankId,empresaId:val('ba-empresa')||'',titular,numero,clabe,tipo:val('ba-tipo')||'Cheques',moneda:val('ba-moneda')||'MXN',estado:val('ba-estado')||'activa',descripcion:(val('ba-desc')||'').trim()};
    const prev=f.id?d.cuentas.find(c=>c.id===f.id):null;
    if(prev) ent=Object.assign(prev,ent0); else { d.cuentas.push(ent0); ent=ent0; }
  } else {
    const accountId=val('tc-cuenta')||f.accountId;
    const acc=d.cuentas.find(c=>c.id===accountId);
    if(!acc){ alert('Elige la cuenta bancaria de la tarjeta.'); return; }
    const last4=(val('bc-last4')||'').replace(/\D/g,'').slice(-4);
    if(last4.length!==4){ alert('Escribe los últimos 4 dígitos de la tarjeta.'); return; }
    const tipo=val('bc-tipo')||'Crédito';
    if(d.tarjetas.some(t=>t.id!==f.id&&t.accountId===accountId&&t.last4===last4&&(t.tipo||'')===tipo)){ alert('Ya existe una tarjeta con esos últimos 4 dígitos y ese tipo en esta cuenta.'); return; }
    const vence=(val('bc-venc')||'').trim();
    if(vence&&!/^(0[1-9]|1[0-2])\/[0-9]{2}$/.test(vence)){ alert('El vencimiento debe ser MM/AA, por ejemplo 08/29.'); return; }
    const ent0={id:f.id||uid('tc_'),accountId,titular:(val('bc-titular')||'').trim()||acc.titular||'',tipo,marca:val('bc-marca')||'Visa',last4,vence,estado:val('bc-estado')||'activa',descripcion:(val('bc-desc')||'').trim()};
    const prev=f.id?d.tarjetas.find(t=>t.id===f.id):null;
    if(prev) ent=Object.assign(prev,ent0); else { d.tarjetas.push(ent0); ent=ent0; }
  }
  cobBankData=d; cobBankForm=null; render();
  cobBankPersist(f.kind==='banco'?'banco':f.kind==='cuenta'?'cuenta':'tarjeta',ent,false);
  try{ cobAudit((f.id?'Editó':'Agregó')+' en Bancos', f.kind==='banco'?('Banco · '+ent.name):f.kind==='cuenta'?('Cuenta · '+ent.titular+' · '+cobMaskNum(ent.numero||ent.clabe)):('Tarjeta · '+ent.marca+' '+ent.last4)); }catch(_){}
}

function cobBankFormHTML(){
  const f=cobBankForm; if(!f) return '';
  const d=cobBankDataGet();
  let title='', fields='';
  if(f.kind==='banco'){
    const cur=f.id?d.bancos.find(b=>b.id===f.id)||{}:{};
    title=f.id?'Editar banco':'Nuevo banco';
    fields=`<div class="cob-field"><label>Nombre del banco *</label><input id="bk-name" value="${cE(bD('bk-name',cur.name||''))}" placeholder="Ej. BBVA, Santander, Banorte…"></div>
      <div class="cob-field"><label>Color</label><input id="bk-color" type="color" value="${cE(bD('bk-color',cur.color||'#1f3a2e'))}"></div>`;
  } else if(f.kind==='cuenta'){
    const cur=f.id?d.cuentas.find(c=>c.id===f.id)||{}:{};
    const bankId=bD('bc-banco',cur.bankId||f.bankId||'')||(()=>{ const first=d.bancos[0]; return first?first.id:''; })();
    title=f.id?'Editar cuenta bancaria':'Nueva cuenta bancaria';
    const tipo=bD('ba-tipo',cur.tipo||'Cheques'), mon=bD('ba-moneda',cur.moneda||'MXN'), est=bD('ba-estado',cur.estado||'activa');
    fields=`<div class="cob-field"><label>Banco *</label><select id="bc-banco">${d.bancos.map(b=>`<option value="${cE(b.id)}" ${bankId===b.id?'selected':''}>${cE(b.name)}</option>`).join('')}</select></div>
      <div class="cob-field"><label>Empresa</label><select id="ba-empresa"><option value="">— sin empresa —</option>${(typeof empAll==='function'?empAll():[]).map(e=>`<option value="${e.id}" ${(bD('ba-empresa',cur.empresaId||f.empresaId||'')===e.id)?'selected':''}>${cE(e.nombre)}</option>`).join('')}</select></div>
      <div class="cob-field"><label>Titular *</label><input id="ba-titular" value="${cE(bD('ba-titular',cur.titular||''))}" placeholder="Nombre del titular"></div>
      <div class="cob-field"><label>Número de cuenta</label><input id="ba-num" value="${cE(bD('ba-num',cur.numero||''))}" placeholder="Ej. 0123456789"></div>
      <div class="cob-field"><label>CLABE interbancaria</label><input id="ba-clabe" maxlength="18" inputmode="numeric" value="${cE(bD('ba-clabe',cur.clabe||''))}" placeholder="18 dígitos"></div>
      <div class="cob-field"><label>Tipo de cuenta</label><select id="ba-tipo">${['Cheques','Ahorro','Nómina','Inversión','Crédito','Otra'].map(x=>`<option ${tipo===x?'selected':''}>${x}</option>`).join('')}</select></div>
      <div class="cob-field"><label>Moneda</label><select id="ba-moneda">${['MXN','USD','EUR'].map(x=>`<option ${mon===x?'selected':''}>${x}</option>`).join('')}</select></div>
      <div class="cob-field"><label>Estado</label><select id="ba-estado"><option value="activa" ${est==='activa'?'selected':''}>Activa</option><option value="inactiva" ${est==='inactiva'?'selected':''}>Inactiva</option></select></div>
      <div class="cob-field"><label>Descripción / observaciones</label><input id="ba-desc" value="${cE(bD('ba-desc',cur.descripcion||''))}" placeholder="Opcional"></div>`;
  } else {
    const cur=f.id?d.tarjetas.find(t=>t.id===f.id)||{}:{};
    const accountId=bD('tc-cuenta',cur.accountId||f.accountId||'')||(()=>{ const first=d.cuentas[0]; return first?first.id:''; })();
    title=f.id?'Editar tarjeta':'Nueva tarjeta';
    const tipo=bD('bc-tipo',cur.tipo||'Crédito'), marca=bD('bc-marca',cur.marca||'Visa'), est=bD('bc-estado',cur.estado||'activa');
    const groups={};
    d.cuentas.forEach(c=>{ (groups[c.bankId]=groups[c.bankId]||[]).push(c); });
    const opts=Object.keys(groups).map(bid=>`<optgroup label="${cE(cobBankName(bid))}">${groups[bid].map(c=>`<option value="${cE(c.id)}" ${accountId===c.id?'selected':''}>${cE((c.titular||'Cuenta')+' · '+cobMaskNum(c.numero||c.clabe))}</option>`).join('')}</optgroup>`).join('');
    fields=`<div class="cob-field"><label>Cuenta bancaria *</label><select id="tc-cuenta">${opts}</select></div>
      <div class="cob-field"><label>Titular</label><input id="bc-titular" value="${cE(bD('bc-titular',cur.titular||''))}" placeholder="Nombre en la tarjeta"></div>
      <div class="cob-field"><label>Tipo de tarjeta</label><select id="bc-tipo">${['Crédito','Débito'].map(x=>`<option ${tipo===x?'selected':''}>${x}</option>`).join('')}</select></div>
      <div class="cob-field"><label>Marca</label><select id="bc-marca">${['Visa','Mastercard','American Express','Otra'].map(x=>`<option ${marca===x?'selected':''}>${x}</option>`).join('')}</select></div>
      <div class="cob-field"><label>Últimos 4 dígitos *</label><input id="bc-last4" inputmode="numeric" maxlength="4" value="${cE(bD('bc-last4',cur.last4||''))}" placeholder="1234"></div>
      <div class="cob-field"><label>Vencimiento (MM/AA)</label><input id="bc-venc" maxlength="5" value="${cE(bD('bc-venc',cur.vence||''))}" placeholder="08/29"></div>
      <div class="cob-field"><label>Estado</label><select id="bc-estado"><option value="activa" ${est==='activa'?'selected':''}>Activa</option><option value="inactiva" ${est==='inactiva'?'selected':''}>Inactiva</option></select></div>
      <div class="cob-field"><label>Descripción / observaciones</label><input id="bc-desc" value="${cE(bD('bc-desc',cur.descripcion||''))}" placeholder="Opcional"></div>`;
  }
  if(!d.bancos.length&&f.kind!=='banco') return '<div class="cob-bform"><div class="cob-alert warn" style="margin:0">Primero registra un banco.</div><div class="cob-btnrow" style="margin-top:10px"><button class="cob-btn ghost" onclick="cobBankFormCancel()">Cerrar</button></div></div>';
  if(!d.cuentas.length&&f.kind==='tarjeta') return '<div class="cob-bform"><div class="cob-alert warn" style="margin:0">Primero registra una cuenta bancaria.</div><div class="cob-btnrow" style="margin-top:10px"><button class="cob-btn ghost" onclick="cobBankFormCancel()">Cerrar</button></div></div>';
  return `<div class="cob-bform" oninput="cobBankDraft(event)" onchange="cobBankDraft(event)">
    <div class="cob-bform-h"><b>${title}</b><button class="x" onclick="cobBankFormCancel()" title="Cerrar">×</button></div>
    <div class="cob-bform-grid">${fields}</div>
    ${f.kind==='tarjeta'?'<div class="cob-hint">Solo se guardan datos de identificación. Nunca escribas NIP, CVV ni contraseñas.</div>':''}
    <div class="cob-btnrow" style="margin-top:10px"><button class="cob-btn" onclick="cobBankFormSave()">Guardar</button><button class="cob-btn ghost" onclick="cobBankFormCancel()">Cancelar</button></div>
  </div>`;
}

/* ---------- vista: bancos con sus cuentas y tarjetas ---------- */
let cobBankCollapsed={}, cobBankCards={}, cobBankRevealed={}, cobCardOpen={};
/* candado de datos bancarios: pide el PIN del usuario del portal antes de mostrar
   números completos (cuenta/CLABE) o los datos de una tarjeta. Se recuerda solo en esta sesión. */
let cobBankPin=null, cobBankPinErr='', cobBankPinTries=0, cobBankPinLock=0;
function cobBankPinScroll(to){
  setTimeout(()=>{ try{ const el=document.querySelector(to); if(el) el.scrollIntoView({behavior:'smooth',block:'center'}); }catch(_){} },40);
}
function cobBankPinAsk(kind,id,accId){
  if(Date.now()<cobBankPinLock){ cobBankPin={kind,id,accId}; cobBankPinErr='Demasiados intentos: espera 2 minutos.'; render(); return; }
  cobBankPin={kind,id,accId}; cobBankPinErr=''; render();
  cobBankPinScroll('#cob-pinbox');
  setTimeout(()=>{ const el=document.getElementById('cob-pin'); if(el) el.focus(); },80);
}
function cobBankPinCancel(){ cobBankPin=null; cobBankPinErr=''; render(); }
function cobBankPinOk(){
  if(!cobBankPin) return;
  if(Date.now()<cobBankPinLock){ cobBankPinErr='Demasiados intentos: espera 2 minutos.'; render(); return; }
  const pin=String(val('cob-pin')||'').trim();
  let pass=''; try{ pass=String(((store.person&&store.person(currentUser))||{}).password||''); }catch(_){ pass=''; }
  if(pin&&pass&&pin===pass){
    cobBankPinTries=0;
    const kind=cobBankPin.kind, id=cobBankPin.id;
    if(kind==='acc') cobBankRevealed[id]=true; else cobCardOpen[id]=true;
    cobBankPin=null; cobBankPinErr=''; render();
    cobBankPinScroll(kind==='acc'?('#cob-accnum-'+id):('#cob-card-'+id));   // de regreso al dato
  } else {
    cobBankPinTries++;
    if(cobBankPinTries>=5){ cobBankPinLock=Date.now()+120000; cobBankPinTries=0; cobBankPinErr='Demasiados intentos: espera 2 minutos.'; }
    else cobBankPinErr='PIN incorrecto ('+(5-cobBankPinTries)+' intento(s) antes de bloquear).';
    render();
  }
}
function cobBankPinBox(){
  if(!cobBankPin) return '';
  return `<div class="cob-pinbox" id="cob-pinbox"><div class="cob-pinbox-h">🔐 Verifica tu identidad</div>
    <div class="cob-mut" style="font-size:.74rem;margin-bottom:8px">Escribe tu PIN de ingreso al portal (6 cifras) para ver los datos completos.</div>
    <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
      <input id="cob-pin" type="password" inputmode="numeric" maxlength="6" autocomplete="off" placeholder="••••••" style="letter-spacing:4px;max-width:140px" onkeydown="if(event.key==='Enter')cobBankPinOk()">
      <button class="cob-btn sm" onclick="cobBankPinOk()">Ver datos</button>
      <button class="cob-btn ghost sm" onclick="cobBankPinCancel()">Cancelar</button>
      ${cobBankPinErr?`<span style="color:var(--cob-red);font-size:.74rem;font-weight:600">${cE(cobBankPinErr)}</span>`:''}
    </div></div>`;
}
function cobBankTree(){
  const d=cobBankDataGet();
  return d.bancos.map(b=>Object.assign({},b,{
    cuentas:d.cuentas.filter(c=>c.bankId===b.id).map(c=>Object.assign({},c,{tarjetas:d.tarjetas.filter(t=>t.accountId===c.id)}))
  }));
}
function cobBankExpanded(id){ return cobBankCollapsed[id]!==true; }
function cobBankToggleOpen(id){ if(cobBankExpanded(id)) cobBankCollapsed[id]=true; else delete cobBankCollapsed[id]; render(); }
function cobBankToggleCards(id){ cobBankCards[id]=!cobBankCards[id]; render(); }
/* menú ⋯ flotante (fuera de la tabla, para que no lo recorte el scroll) */
function cobBankMenuClose(){ const m=document.getElementById('cob-bmenu-pop'); if(m&&m.parentNode) m.parentNode.removeChild(m); }
function cobBankMenuOutside(e){ if(e&&e.target&&e.target.closest&&e.target.closest('.cob-bmenu')) return; cobBankMenuClose(); }
function cobBankMenuOpen(ev,bankId,accId){
  if(ev){ ev.stopPropagation(); ev.preventDefault(); }
  cobBankMenuClose();
  const btn=ev&&ev.currentTarget; if(!btn) return;
  const r=btn.getBoundingClientRect();
  const a=(cobBankDataGet().cuentas||[]).find(c=>c.id===accId)||{};
  const est=a.estado==='activa';
  const tarjs=(cobBankDataGet().tarjetas||[]).filter(t=>t.accountId===accId);
  const m=document.createElement('div');
  m.className='cob-bmenu'; m.id='cob-bmenu-pop';
  m.style.cssText='position:fixed;z-index:9000;right:'+Math.max(8,Math.round(window.innerWidth-r.right))+'px;top:'+(r.bottom+4)+'px';
  m.innerHTML=
    `<button onclick="cobBankMenuClose();cobBankFormOpen('tarjeta',{bankId:'${bankId}',accountId:'${accId}'})">＋ Agregar tarjeta</button>`+
    tarjs.map(t=>`<button onclick="cobBankMenuClose();cobBankFormOpen('tarjeta',{id:'${t.id}',bankId:'${bankId}',accountId:'${accId}'})">✏️ Editar tarjeta •••• ${cE(t.last4||'')}</button>`).join('')+
    tarjs.map(t=>`<button class="danger" onclick="cobBankMenuClose();cobBankRemove('tarjeta','${t.id}')">🗑 Eliminar tarjeta •••• ${cE(t.last4||'')}</button>`).join('')+
    `<button onclick="cobBankMenuClose();cobBankFormOpen('cuenta',{id:'${accId}',bankId:'${bankId}'})">✏️ Editar cuenta</button>`+
    `<button onclick="cobBankMenuClose();cobBankToggle('cuenta','${accId}')">${est?'⏸ Desactivar':'▶ Activar'}</button>`+
    `<button class="danger" onclick="cobBankMenuClose();cobBankRemove('cuenta','${accId}')">🗑 Eliminar cuenta</button>`;
  document.body.appendChild(m);
  const mh=m.offsetHeight||150;
  if(r.bottom+4+mh>window.innerHeight-8) m.style.top=Math.max(8,Math.round(r.top-4-mh))+'px';
  setTimeout(()=>{ try{ document.addEventListener('click',cobBankMenuOutside,{once:true}); }catch(_){} },0);
}
function cobBankReveal(id){ if(cobBankRevealed[id]){ delete cobBankRevealed[id]; render(); return; } cobBankPinAsk('acc',id); }
function cobBankCardData(cardId,accId){ if(cobCardOpen[cardId]){ delete cobCardOpen[cardId]; render(); return; } cobBankPinAsk('card',cardId,accId); }
function cobBankNum(n,id){
  const v=String(n||''); if(!v) return '—';
  if(cobBankRevealed[id]||v.length<=4) return cE(v);
  return '•••• '+cE(v.slice(-4));
}
function cobBankAccRow(b,a){
  const canEdit=cobCan('bancos'), cards=a.tarjetas||[], open=!!cobBankCards[a.id], est=a.estado==='activa';
  const empN=(a.empresaId&&typeof empName==='function')?empName(a.empresaId):'';
  const cardsTxt=cards.length?(cards.length===1?`1 tarjeta (•••• ${cE(cards[0].last4||'')})`:`${cards.length} tarjetas`):'Sin tarjetas';
  return `<tr class="cob-acc-row">
    <td><b>${cE(a.titular||'Sin titular')}</b>${a.descripcion?`<div class="cob-tbl-sub">${cE(a.descripcion)}</div>`:''}${empN?`<div class="emp-chip">🏢 ${cE(empN)}</div>`:'<div class="cob-tbl-sub">Sin empresa</div>'}</td>
    <td><span class="cob-acc-num" id="cob-accnum-${a.id}">${cobBankNum(a.numero,a.id)}${a.clabe?' · CLABE '+cobBankNum(a.clabe,a.id):''}</span>
      <button class="cob-icon xs" title="Mostrar los datos completos (pide tu PIN)" onclick="cobBankReveal('${a.id}')">${cobBankRevealed[a.id]?'🙈':'👁'}</button></td>
    <td><span class="cob-mini-chip">${cE(a.tipo||'Cheques')} · ${cE(a.moneda||'MXN')}</span></td>
    <td><button class="cob-cardcount" onclick="cobBankToggleCards('${a.id}')" title="Ver las tarjetas de esta cuenta">
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="2.5" y="5" width="19" height="14" rx="3"/><path d="M2.5 10h19"/></svg>
      ${cardsTxt}</button></td>
    <td>${cobBankBadge(est,'ACTIVA','INACTIVA')}</td>
    <td><div class="cob-rowacts">
      ${canEdit?`<button class="cob-mini" onclick="cobBankMenuOpen(event,'${b.id}','${a.id}')" title="Más acciones" aria-haspopup="true">⋯</button>`:''}
    </div></td>
  </tr>`+
  (open?`<tr class="cob-acc-cards"><td colspan="6"><div class="cob-cards-wrap">
      ${cards.length?cards.map(t=>{ const abierta=!!cobCardOpen[t.id]; return `<div class="cob-cardv" id="cob-card-${t.id}" style="--cc:${cE(t.color||'#4F46E5')}">
        <div class="cob-cardv-top"><span class="cob-cardv-brand">${cE(t.marca||'Tarjeta')}</span><span class="cob-cardv-tipo">${cE(t.tipo||'Tarjeta')}</span></div>
        <div class="cob-cardv-chip" aria-hidden="true"></div>
        <div class="cob-cardv-num">•••• •••• •••• <b>${cE(t.last4||'')}</b></div>
        <div class="cob-cardv-bot">
          <div><span>Titular</span><b>${cE(t.titular||'—')}</b></div>
          <div style="text-align:right"><span>Vence</span><b>${cE(t.vence||'—')}</b></div>
        </div>
        <button type="button" class="cob-cardv-more" onclick="event.stopPropagation();cobBankCardData('${t.id}','${a.id}')">${abierta?'🙈 Ocultar datos':'🔓 Ver datos'}</button>
        ${abierta?`<div class="cob-cardv-data">
          <div><span>Marca · tipo</span><b>${cE(t.marca||'')} · ${cE(t.tipo||'')}</b></div>
          <div><span>Últimos 4</span><b>${cE(t.last4||'—')}</b></div>
          <div><span>Cuenta</span><b class="mono">${cE(a.numero||'—')}</b></div>
          <div><span>CLABE</span><b class="mono">${cE(a.clabe||'—')}</b></div>
          <div class="cob-cardv-note">Por seguridad, el número completo de la tarjeta y el CVV nunca se guardan en el sistema.</div>
        </div>`:''}
      </div>`; }).join(''):'<span class="cob-mut" style="font-size:.78rem">Esta cuenta no tiene tarjetas.</span>'}
      ${canEdit?`<button class="cob-add-card" onclick="cobBankFormOpen('tarjeta',{bankId:'${b.id}',accountId:'${a.id}'})">＋ Tarjeta</button>`:''}
    </div></td></tr>`:'');
}
function cobBankSection(b, empresaId){
  const canEdit=cobCan('bancos'), open=cobBankExpanded(b.id);
  const nAcc=(b.cuentas||[]).length, nCard=(b.cuentas||[]).reduce((n,a)=>n+(a.tarjetas||[]).length,0);
  return `<section class="cob-bank-sec">
    <div class="cob-bank-sec-h">
      ${cobBankLogo(b)}
      <div class="cob-bank-sec-nm"><b>${cE(b.name)}</b>
        <div class="cob-mut">${nAcc} cuenta(s) · ${nCard} tarjeta(s) ${cobBankBadge(b.activo!==false,'ACTIVO','INACTIVO')}</div></div>
      <div class="cob-btnrow" style="margin-left:auto">
        <button class="cob-mini caret" onclick="cobBankToggleOpen('${b.id}')" title="${open?'Contraer':'Expandir'}">${open?'▾':'▸'}</button>
        ${canEdit?`<button class="cob-btn ghost sm" onclick="cobBankFormOpen('cuenta',{bankId:'${b.id}'${empresaId?`,empresaId:'${empresaId}'`:''}})">＋ Agregar cuenta</button>
        <button class="cob-btn ghost sm" onclick="cobBankFormOpen('banco',{id:'${b.id}'})">✏️ Editar banco</button>
        <button class="cob-mini" onclick="cobBankToggle('banco','${b.id}')" title="${b.activo!==false?'Desactivar banco':'Activar banco'}">${b.activo!==false?'⏸':'▶'}</button>
        <button class="cob-mini danger" onclick="cobBankRemove('banco','${b.id}')" title="Eliminar banco">🗑️</button>`:''}
      </div>
    </div>
    ${open?`<div class="cob-bank-sec-b">
      ${(b.cuentas||[]).length?`<table class="cob-tbl cob-acc-tbl"><thead><tr><th>Titular / alias</th><th>Cuenta / CLABE</th><th>Tipo · Moneda</th><th>Tarjetas</th><th>Estado</th><th>Acciones</th></tr></thead><tbody>${b.cuentas.map(a=>cobBankAccRow(b,a)).join('')}</tbody></table>`
        :'<div class="cob-obls-empty">Este banco aún no tiene cuentas.</div>'}
    </div>`:''}
  </section>`;
}
function cobBancosView(){
  const canEdit=cobCan('bancos');
  const all=cobBankTree();
  const q=cobBankQ.trim().toLowerCase(), est=cobBankEstado;
  const has=s=>String(s||'').toLowerCase().indexOf(q)>=0;
  const accMatch=(b,a)=>!q||has(b.name)||has(a.titular)||has(a.numero)||has(a.clabe)||has(a.descripcion)||(a.tarjetas||[]).some(t=>has(t.last4)||has(t.titular)||has(t.marca));
  const list=all.map(b=>Object.assign({},b,{cuentas:(b.cuentas||[]).filter(a=>accMatch(b,a))}))
    .filter(b=>(!est||(est==='activo'?b.activo!==false:b.activo===false))&&(!q||has(b.name)||b.cuentas.length));
  const nAcc=all.reduce((n,b)=>n+(b.cuentas||[]).length,0);
  const nCard=all.reduce((n,b)=>n+b.cuentas.reduce((m,a)=>m+(a.tarjetas||[]).length,0),0);
  const sync=`<span class="cob-bank-sync${cobBankLocal?' local':''}">${cobBankLocal?'● Solo este navegador':'✓ Sincronizado con el equipo'}</span>`;
  const note=cobBankLocal?'<div class="cob-alert warn" style="margin:0 0 12px">No se pudo sincronizar con el equipo; los cambios quedaron guardados en este navegador. Revisa tu conexión e inténtalo de nuevo.</div>':'';
  const emptyMsg=cobBankEmpFiltro
    ? `<div class="cob-panel"><div class="cob-panel-b" style="text-align:center;padding:30px">🏢 ${cE(typeof empName==='function'?empName(cobBankEmpFiltro):'Esta empresa')} aún no tiene cuentas bancarias. Agrega un banco con «＋ Nuevo banco» y luego su cuenta.</div></div>`
    : '<div class="cob-panel"><div class="cob-panel-b" style="text-align:center;padding:30px">🏦 No hay bancos que coincidan.'+(canEdit?' Agrega uno con «＋ Nuevo banco».':'')+'</div></div>';
  return `<div class="cob-banks">
    <div class="cob-banks-head">
      <div class="cob-banks-title"><span class="cob-eyebrow">Finanzas · Administración bancaria</span>
        <h3>Bancos, cuentas y tarjetas ${sync}</h3>
        <div class="cob-mut">Consulta y administración de cuentas bancarias de la empresa · Solo datos de identificación, sin claves ni NIP</div>
      </div>
      <div class="cob-btnrow"><button class="cob-btn ghost sm" onclick="cobToggleBancos()">← Volver a Cobranza</button></div>
    </div>
    ${note}
    <div class="cob-banks-bar">
      <div class="cob-search" style="max-width:340px"><input id="cob-bq" type="search" placeholder="Nombre, titular, cuenta, CLABE…" value="${cE(cobBankQ)}" oninput="cobBankSetQ(this.value)"></div>
      ${cobBankEmpFiltro?`<button class="cob-fchip on" onclick="cobBankEmpFiltro='';render()">🏢 ${cE(typeof empName==='function'?empName(cobBankEmpFiltro):'Empresa')} ✕</button>`:''}
      ${canEdit?`<button class="cob-btn" style="margin-left:auto" onclick="cobBankFormOpen('banco')">＋ Nuevo banco</button>`:''}
    </div>
    ${cobBankFormHTML()}
    ${cobBankPinBox()}
    ${list.length?(()=>{
      /* agrupado por empresa (y dentro, por banco): cada cuenta pertenece a una empresa.
         Los bancos sin cuentas también se muestran (en el grupo filtrado o en «Sin empresa»)
         para poder agregarles su cuenta: nunca quedan ocultos. */
      const emps=(typeof empAll==='function')?empAll().filter(e=>e.activo!==false):[];
      const base=cobBankEmpFiltro?emps.filter(e=>e.id===cobBankEmpFiltro):emps;
      const grupos=base.map(e=>({id:e.id,nombre:e.nombre})).concat(cobBankEmpFiltro?[]:[{id:'',nombre:'Sin empresa'}]);
      /* red de seguridad: si una cuenta trae una empresa que no está en la lista (aún no cargada o borrada),
         se muestra igual en su grupo para que ninguna cuenta quede oculta */
      list.forEach(b=>(b.cuentas||[]).forEach(a=>{ const id=a.empresaId||''; if(!grupos.some(g=>g.id===id)) grupos.push({id, nombre:id?('Empresa sin registrar ('+id+')'):'Sin empresa'}); }));
      const vistos={};
      const partes=[];
      grupos.forEach(gr=>{
        const sub=list.map(b=>Object.assign({},b,{cuentas:(b.cuentas||[]).filter(a=>(a.empresaId||'')===gr.id)})).filter(b=>b.cuentas.length);
        sub.forEach(b=>{ vistos[b.id]=1; });
        if(gr.id===(cobBankEmpFiltro||'')){
          list.filter(b=>!vistos[b.id]&&!(b.cuentas||[]).length).forEach(b=>{ sub.push(Object.assign({},b,{cuentas:[]})); vistos[b.id]=1; });
        }
        if(!sub.length) return;
        const n=sub.reduce((m,b)=>m+b.cuentas.length,0);
        partes.push(`<div class="emp-grupo"><div class="emp-grupo-h">🏢 ${cE(gr.nombre)} <span>${n} cuenta(s) · ${sub.length} banco(s)</span></div>${sub.map(b=>cobBankSection(b,gr.id)).join('')}</div>`);
      });
      return partes.join('');
    })():emptyMsg}
    <div class="cob-mut" style="font-size:.74rem">${all.length} banco(s) registrados · ${nAcc} cuenta(s) · ${nCard} tarjeta(s) · Los cambios quedan registrados en la bitácora de auditoría</div>
  </div>`;
}
