/* ================== GASTOS DIARIOS · submódulo de Finanzas ==================
   Registro del día a día: qué se gastó, cuándo, quién lo hizo, quién lo registró,
   cómo se pagó y si hay comprobante (CFDI / ticket / pendiente).
   - Lo ven Carlos, Estrella y Karen (igual que Cobranza: cobEsFinanzas()).
   - Autorizar/rechazar y definir el presupuesto: solo Estrella y Carlos.
   - Datos en Supabase («gastos» y «gastos_presupuestos», ver sql/gastos.sql) con
     respaldo en este navegador si las tablas aún no existen.
   Nunca se piden NIP, CVV ni claves bancarias: solo datos de identificación. */
const GAS_CATS={operacion:'Operación y servicios',viaticos:'Viáticos y transporte',insumos:'Insumos y oficina',software:'Software y licencias',mantenimiento:'Mantenimiento',otros:'Otros'};
const GAS_MET={transferencia:'Transferencia SPEI',tdc:'TDC/TD',efectivo:'Caja chica',cheque:'Cheque'};
const GAS_COMP={cfdi:'Factura CFDI',ticket:'Ticket adjunto',pendiente:'Pendiente de factura'};
const GAS_ICONS={operacion:'⚙️',viaticos:'🚗',insumos:'📎',software:'💻',mantenimiento:'🔧',otros:'📦'};
/* personas ficticias para los datos de ejemplo (no se mezclan con el equipo real) */
const GAS_DEMO_PEOPLE={dp1:'Carlos M.',dp2:'Daniela Reyes',dp3:'Sofía Torres',dp4:'Jorge López'};
const GAS_COLORS=['#D9A227','#B84A33','#2E8A5D','#3D6FA8','#8A5AA0','#C0692D'];

let gasQ='', gasCat='', gasWho='', gasMet='', gasEstado='', gasComp='', gasTipoF='', gasMes=todayISO().slice(0,7);
let gasForm=null, gasPresForm=false, gasLocal=false;

/* ---------- datos ---------- */
function gasAll(){ return Array.isArray(store.d.gastos)?store.d.gastos:[]; }
function gasList(){ return gasAll(); }
function gasPresAll(){ return Array.isArray(store.d.gastosPres)?store.d.gastosPres:[]; }
function gasStaff(){ try{ return store.activeStaff?store.activeStaff():(store.d.staff||[]); }catch(_){ return store.d.staff||[]; } }
function gasPersonName(id){ if(GAS_DEMO_PEOPLE[id]) return GAS_DEMO_PEOPLE[id]; const u=(store.d.staff||[]).find(x=>x.id===id); return u?u.name:'—'; }
function gasMesRows(mes){ const m=mes||gasMes; return gasList().filter(g=>String(g.fecha||'').slice(0,7)===m); }
function gasPresRows(mes){ return gasPresAll().filter(x=>x.mes===(mes||gasMes)); }
function gasPresOf(mes){ return gasPresRows(mes).reduce((n,x)=>n+(+x.monto||0),0); }
function gasCatPres(cat,mes){ const x=gasPresAll().find(z=>z.mes===(mes||gasMes)&&z.categoria===cat); return x?+x.monto||0:0; }
function gasMesList(){ const set={}; gasList().forEach(g=>{ const m=String(g.fecha||'').slice(0,7); if(m) set[m]=1; }); set[todayISO().slice(0,7)]=1; return Object.keys(set).sort().reverse(); }
function gasMesLbl(mes){ const d=cDate((mes||gasMes)+'-01'); return d?d.toLocaleDateString('es-MX',{month:'long',year:'numeric'}):(mes||''); }
function gasId(){ return 'gas_'+Date.now().toString(36)+Math.random().toString(36).slice(2,6); }
/* cuentas y tarjetas registradas en Bancos, para saber de dónde salió el dinero */
function gasCuentas(){
  const out=[];
  try{
    const d=(typeof cobBankDataGet==='function')?cobBankDataGet():{bancos:[],cuentas:[],tarjetas:[]};
    (d.cuentas||[]).forEach(c=>{ const bk=(d.bancos||[]).find(b=>b.id===c.bankId)||{}; const fin=String(c.numero||c.clabe||'').slice(-4); out.push({id:c.id, label:[bk.name||'Banco', c.titular||'', fin?'•••• '+fin:''].filter(Boolean).join(' · ')}); });
    (d.tarjetas||[]).forEach(t=>{ out.push({id:t.id, label:[t.marca||'Tarjeta', t.last4?'•••• '+t.last4:'', t.tipo||''].filter(Boolean).join(' · ')}); });
  }catch(_){}
  return out;
}

/* ---------- permisos (los de Cobranza + autorización de Estrella/Carlos) ---------- */
function gasGuard(){ if(!cobEsFinanzas()){ alert('Solo Carlos, Estrella y Karen tienen acceso a Finanzas.'); return false; } return true; }
function gasCanAutorizar(){ return /^(estrella|carlos)\b/i.test((cobMe().name||'').trim()); }
function gasCanEdit(g){ if(!cobEsFinanzas()) return false; if(!g) return true; return gasCanAutorizar()||g.registradoPor===currentUser; }

/* ---------- filtros ---------- */
function gasFiltered(mes){
  const q=gasQ.trim().toLowerCase();
  return gasMesRows(mes).filter(g=>{
    if(gasCat&&g.categoria!==gasCat) return false;
    if(gasWho&&g.personaId!==gasWho) return false;
    if(gasMet&&g.metodo!==gasMet) return false;
    if(gasEstado&&g.estado!==gasEstado) return false;
    if(gasComp&&g.comprobante!==gasComp) return false;
    if(gasTipoF&&(g.tipo||'gasto')!==gasTipoF) return false;
    if(!q) return true;
    return [g.concepto,g.referencia,g.uuid,gasPersonName(g.personaId),GAS_CATS[g.categoria],GAS_MET[g.metodo],GAS_COMP[g.comprobante],g.cuentaLabel,g.cuentaDestinoLabel]
      .filter(Boolean).join(' ').toLowerCase().indexOf(q)>=0;
  }).sort((a,b)=>String((b.fecha||'')+(b.hora||'')).localeCompare(String((a.fecha||'')+(a.hora||''))));
}
function gasQSet(v){ gasQ=v; render(); const el=document.getElementById('gas-q'); if(el){ el.focus(); try{ el.setSelectionRange(v.length,v.length); }catch(_){} } }
function gasSet(k,v){ if(k==='cat') gasCat=v; else if(k==='who') gasWho=v; else if(k==='met') gasMet=v; else if(k==='est') gasEstado=v; else if(k==='tipo') gasTipoF=v; render(); }
function gasMesSet(v){ gasMes=v||todayISO().slice(0,7); render(); }
function gasComprobFilter(v){ gasComp=v||''; render(); }

/* ---------- respaldo local y sincronización ---------- */
function gasLocalRead(k){ try{ return JSON.parse(localStorage.getItem(k==='pres'?'nuwekGastosPres':'nuwekGastos')||'null'); }catch(_){ return null; } }
function gasLocalSet(){ try{ localStorage.setItem('nuwekGastos',JSON.stringify(gasAll())); localStorage.setItem('nuwekGastosPres',JSON.stringify(gasPresAll())); }catch(_){} }
async function gastosLoad(){
  if(typeof dbLoadGastos==='function'){
    const r=await dbLoadGastos();
    if(Array.isArray(r)){ store.d.gastos=r; gasLocal=false; }
    else { const l=gasLocalRead(); if(Array.isArray(l)) store.d.gastos=l; gasLocal=true; }
  } else { const l=gasLocalRead(); if(Array.isArray(l)) store.d.gastos=l; }
  if(typeof dbLoadGastosPres==='function'){
    const pr=await dbLoadGastosPres();
    if(Array.isArray(pr)&&pr.length) store.d.gastosPres=pr;
    else if(!gasPresAll().length){ const lp=gasLocalRead('pres'); if(Array.isArray(lp)) store.d.gastosPres=lp; }
  }
  render();
}
function cobToggleGastos(){
  if(!cobGastosOpen&&!cobEsFinanzas()){ alert('Solo Carlos, Estrella y Karen tienen acceso a Finanzas.'); return; }
  cobGastosOpen=!cobGastosOpen;
  if(cobGastosOpen){ cobBanksOpen=false; cobEmpresasOpen=false; if(typeof cobPresupuestosOpen!=='undefined') cobPresupuestosOpen=false; if(typeof cobBankLiveStop==='function') cobBankLiveStop(); gasForm=null; gasPresForm=false; gastosLoad(); }
  render();
  if(cobGastosOpen) cobScrollTop();
}
function cobTogglePresupuestos(){
  if(!cobPresupuestosOpen&&!cobEsFinanzas()){ alert('Solo Carlos, Estrella y Karen tienen acceso a Finanzas.'); return; }
  cobPresupuestosOpen=!cobPresupuestosOpen;
  if(cobPresupuestosOpen){ cobBanksOpen=false; cobEmpresasOpen=false; cobGastosOpen=false; if(typeof cobBankLiveStop==='function') cobBankLiveStop(); gasForm=null; gasPresForm=false; gastosLoad(); }
  render();
  if(cobPresupuestosOpen) cobScrollTop();
}

/* ---------- acciones ---------- */
let gasFormErr='';
function gasFormOpen(id){
  if(!gasGuard()) return;
  const g=id?gasAll().find(z=>z.id===id):null;
  if(g&&!gasCanEdit(g)){ alert('Solo Estrella o Carlos pueden editar gastos registrados por otra persona.'); return; }
  gasPresForm=false; gasFormErr='';
  if(typeof animReset==='function') animReset('gas-form');
  gasForm=g?JSON.parse(JSON.stringify(g)):{id:'',tipo:'gasto',fecha:todayISO(),hora:'',categoria:'operacion',concepto:'',monto:'',personaId:currentUser,metodo:'transferencia',referencia:'',comprobante:'pendiente',uuid:'',proyectoId:'',nota:'',cuentaId:'',cuentaLabel:'',cuentaDestinoId:'',cuentaDestinoLabel:'',estado:'registrado'};
  render();
  /* si las cuentas de Bancos aún no están cargadas, se traen para poder elegirlas */
  try{ if(typeof cobBankLoad==='function'&&cobBankData===null) cobBankLoad().then(()=>{ if(gasForm) render(); }).catch(()=>{}); }catch(_){}
  setTimeout(()=>{ const el=document.getElementById('gas-f-conc'); if(el) el.focus({preventScroll:true}); },160);
}
function gasFormClose(){ gasForm=null; gasFormErr=''; render(); }
function gasTipoSet(v){ if(!gasForm) return; gasFormRead(); gasForm.tipo=v||'gasto'; gasFormErr=''; render(); }
/* guarda lo tecleado en el borrador: si hay un error, al redibujar no se pierde nada */
function gasFormRead(){
  if(!gasForm) return;
  const el=id=>document.getElementById(id);
  const get=(id,fn)=>{ const e=el(id); if(e) gasForm[fn||id]=e.value; };   // solo lo que está en pantalla: no vacía lo demás
  get('gas-f-fecha'); get('gas-f-cat','categoria'); get('gas-f-conc','concepto'); get('gas-f-monto','monto');
  get('gas-f-persona','personaId'); get('gas-f-met','metodo'); get('gas-f-ref','referencia'); get('gas-f-comp','comprobante');
  get('gas-f-uuid','uuid'); get('gas-f-proy','proyectoId'); get('gas-f-nota','nota');
  const lbl=e=>e&&e.selectedOptions&&e.selectedOptions[0]?(e.value?e.selectedOptions[0].textContent:''):'';
  const cta=el('gas-f-cuenta'); if(cta){ gasForm.cuentaId=cta.value; gasForm.cuentaLabel=lbl(cta); }
  const cta2=el('gas-f-cuenta2'); if(cta2){ gasForm.cuentaDestinoId=cta2.value; gasForm.cuentaDestinoLabel=lbl(cta2); }
  const tp=el('gas-f-tipo'); if(tp) gasForm.tipo=tp.value||'gasto';
}
function gasIvaCalc(){
  const m=+val('gas-f-monto')||0, iva=Math.round((m-m/1.16)*100)/100, el=document.getElementById('gas-f-iva');
  if(el) el.innerHTML=m>0?`Subtotal ${cMoney(m-iva)} + IVA 16% ${cMoney(iva)} = <b>${cMoney(m)}</b>`:'Escribe el monto: aquí verás cuánto es IVA.';
}
function gasFormSave(){
  if(!gasGuard()||!gasForm) return;
  gasFormRead();
  if((gasForm.tipo||'gasto')==='transferencia') return gasTransSave();
  const conc=(gasForm.concepto||'').trim(), monto=+gasForm.monto||0, fecha=gasForm.fecha||todayISO();
  if(!conc){ gasFormErr='Falta el concepto: escribe qué se gastó (ej. «Gasolina camioneta reparto»).'; render(); setTimeout(()=>{ const el=document.getElementById('gas-f-conc'); if(el) el.focus(); },30); return; }
  if(!(monto>0)){ gasFormErr='Falta el monto: escribe cuánto se pagó (mayor a cero).'; render(); setTimeout(()=>{ const el=document.getElementById('gas-f-monto'); if(el) el.focus(); },30); return; }
  const iva=Math.round((monto-monto/1.16)*100)/100;
  const prev=gasAll().find(z=>z.id===gasForm.id);
  const g=Object.assign({},gasForm,{
    fecha, hora:gasForm.hora||'', categoria:gasForm.categoria||'otros', concepto:conc, monto, iva,
    personaId:gasForm.personaId||'', metodo:gasForm.metodo||'', referencia:(gasForm.referencia||'').trim(),
    comprobante:gasForm.comprobante||'pendiente', uuid:(gasForm.uuid||'').trim().toUpperCase(),
    proyectoId:gasForm.proyectoId||'', nota:(gasForm.nota||'').trim(),
    registradoPor:prev?prev.registradoPor:currentUser, ts:prev?prev.ts:new Date().toISOString()
  });
  if(!g.id) g.id=gasId();
  if(prev) Object.assign(prev,g); else store.d.gastos=gasAll().concat([g]);
  gasForm=null; gasLocalSet();
  if(typeof dbSaveGasto==='function') dbSaveGasto(g).then(ok=>{ if(!ok) shareToast('⚠ Guardado solo en este navegador (sin conexión a la base).'); });
  if(typeof cobAudit==='function') cobAudit(prev?'Editó gasto':'Registró gasto', g.concepto+' · '+cMoney(g.monto)+' · '+(GAS_CATS[g.categoria]||g.categoria),{});
  shareToast((prev?'✏️ Gasto actualizado: ':'💸 Gasto registrado: ')+cMoney(g.monto));
  render();
}
function gasRemove(id){
  if(!gasGuard()) return;
  const g=gasAll().find(z=>z.id===id); if(!g) return;
  if(!gasCanEdit(g)){ alert('Solo Estrella o Carlos pueden eliminar gastos de otra persona.'); return; }
  if(g.transferenciaId){
    if(!confirm('Es una transferencia: se eliminarán sus DOS movimientos (salida y entrada) de '+cMoney(g.monto)+'. ¿Continuar?')) return;
    const ids=gasAll().filter(z=>z.transferenciaId===g.transferenciaId).map(z=>z.id);
    store.d.gastos=gasAll().filter(z=>z.transferenciaId!==g.transferenciaId); gasLocalSet();
    if(typeof dbDeleteGasto==='function') ids.forEach(x=>dbDeleteGasto(x));
    if(typeof cobAudit==='function') cobAudit('Eliminó transferencia', cMoney(g.monto)+' · '+(g.cuentaLabel||'')+' → '+(g.cuentaDestinoLabel||''),{});
    shareToast('Transferencia eliminada (2 movimientos).'); render(); return;
  }
  if(!confirm('¿Eliminar el gasto «'+g.concepto+'» de '+cMoney(g.monto)+'?')) return;
  store.d.gastos=gasAll().filter(z=>z.id!==id); gasLocalSet();
  if(typeof dbDeleteGasto==='function') dbDeleteGasto(id);
  if(typeof cobAudit==='function') cobAudit('Eliminó gasto', g.concepto+' · '+cMoney(g.monto),{});
  shareToast('Gasto eliminado.'); render();
}
function gasAuth(id,ok){
  if(!gasGuard()) return;
  if(!gasCanAutorizar()){ alert('Solo Estrella y Carlos pueden autorizar gastos.'); return; }
  const g=gasAll().find(z=>z.id===id); if(!g) return;
  if(!ok&&!confirm('¿Rechazar el gasto «'+g.concepto+'» de '+cMoney(g.monto)+'?')) return;
  g.estado=ok?'autorizado':'rechazado'; g.autorizadoPor=currentUser; g.autorizadoTs=new Date().toISOString();
  gasLocalSet(); if(typeof dbSaveGasto==='function') dbSaveGasto(g);
  if(typeof cobAudit==='function') cobAudit(ok?'Autorizó gasto':'Rechazó gasto', g.concepto+' · '+cMoney(g.monto),{});
  shareToast(ok?'✓ Gasto autorizado.':'Gasto rechazado.'); render();
}

/* ---------- presupuesto ---------- */
function gasPresOpen(){ if(!gasGuard()) return; if(!gasCanAutorizar()){ alert('Solo Estrella y Carlos pueden definir el presupuesto.'); return; } gasForm=null; gasPresForm=true; render(); cobScrollTo('#gas-pres-panel','start'); }
function gasPresClose(){ gasPresForm=false; render(); }
async function gasPresSave(){
  if(!gasGuard()||!gasCanAutorizar()) return;
  const mes=gasMes, arr=gasPresAll().slice();
  for(const k of Object.keys(GAS_CATS)){
    const monto=+val('gas-p-'+k)||0;
    const i=arr.findIndex(z=>z.mes===mes&&z.categoria===k);
    if(monto<=0){ if(i>=0){ arr.splice(i,1); if(typeof dbDeleteGastoPres==='function') await dbDeleteGastoPres(mes,k); } continue; }
    if(i>=0) arr[i].monto=monto; else arr.push({mes,categoria:k,monto});
    if(typeof dbSaveGastoPres==='function') await dbSaveGastoPres({mes,categoria:k,monto});
  }
  store.d.gastosPres=arr; gasPresForm=false; gasLocalSet();
  shareToast('🎯 Presupuesto de '+gasMesLbl(mes)+' guardado.'); render();
}

/* ---------- exportar ---------- */
function gasCsvCell(v){ const s=String(v==null?'':v); return /[",;\r\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s; }
function gasExportCsv(){
  if(!gasGuard()) return;
  const list=gasFiltered(gasMes).filter(g=>!g.demo);   // solo gastos reales: el ejemplo no va a contabilidad
  if(!list.length){ shareToast('No hay movimientos reales que exportar con este filtro.'); return; }
  const head=['Fecha','Tipo','Hora','Categoría','Concepto','Monto','IVA','Persona','Método','Cuenta','Cuenta destino','Referencia','Comprobante','UUID','Estado','Registró','Nota'];
  const lines=[head].concat(list.map(g=>[g.fecha,g.tipo||'gasto',g.hora,GAS_CATS[g.categoria]||g.categoria,g.concepto,g.monto,g.iva,gasPersonName(g.personaId),GAS_MET[g.metodo]||g.metodo,g.cuentaLabel||'',g.cuentaDestinoLabel||'',g.referencia,GAS_COMP[g.comprobante]||g.comprobante,g.uuid,g.estado,gasPersonName(g.registradoPor),g.nota])).map(r=>r.map(gasCsvCell).join(','));
  try{
    const blob=new Blob(['\ufeff'+lines.join('\r\n')],{type:'text/csv;charset=utf-8'});
    const a=document.createElement('a'); a.href=URL.createObjectURL(blob); a.download='gastos-'+gasMes+'.csv';
    document.body.appendChild(a); a.click(); a.remove();
    shareToast('📄 CSV de '+list.length+' movimiento(s) descargado.');
  }catch(_){ shareToast('No se pudo generar el CSV en este navegador.'); }
}

/* ---------- vista ---------- */
function gasDayTitle(f){
  const hoy=todayISO(), ayer=cDayAdd(hoy,-1), d=cDate(f);
  const lbl=d?d.toLocaleDateString('es-MX',{weekday:'long',day:'numeric',month:'short'}):f;
  const cap=lbl.charAt(0).toUpperCase()+lbl.slice(1);
  return (f===hoy?'HOY · ':f===ayer?'AYER · ':'')+cap;
}
function gasRowHtml(g){
  const tipo=g.tipo||'gasto', esTrans=tipo==='transferencia', esIngreso=tipo==='ingreso';
  const comp=g.comprobante==='cfdi'?['✓ Factura CFDI','ok']:g.comprobante==='ticket'?['🧾 Ticket','tk']:['⚠ Pendiente','warn'];
  const tipoPill=esTrans?['⇄ Transferencia','mut']:esIngreso?['💰 Ingreso','tk']:comp;
  const est=g.estado==='autorizado'?['✓ Autorizado','ok']:g.estado==='rechazado'?['✕ Rechazado','bad']:['· Registrado','mut'];
  const canE=!g.demo&&gasCanEdit(g)&&!esTrans;
  const pn=gasPersonName(g.personaId), ini=pn.split(/\s+/).map(w=>w[0]).slice(0,2).join('').toUpperCase();
  const cuentas=esTrans?`${cE(g.cuentaLabel||'—')} → ${cE(g.cuentaDestinoLabel||'—')}`:(g.cuentaLabel?'🏦 '+cE(g.cuentaLabel):'');
  return `<div class="gas-row${g.demo?' demo':''}${esTrans?' trans':''}">
    <span class="gas-ico" aria-hidden="true">${esTrans?'⇄':(GAS_ICONS[g.categoria]||'💸')}</span>
    <div class="gas-main"><b>${cE(g.concepto||'Sin concepto')}</b>
      <small><span class="gas-mav">${cE(ini)}</span>${cE(pn)}${esTrans?'':` · ${cE(GAS_MET[g.metodo]||g.metodo||'sin método')}`}${cuentas?' · '+cuentas:''}${g.referencia?' · '+cE(g.referencia):''}</small>
      ${g.uuid?`<small class="gas-uuid">UUID ${cE(g.uuid)}</small>`:''}
    </div>
    <span class="gas-pill ${tipoPill[1]}" title="${esTrans?'Salida y entrada entre cuentas propias':cE(GAS_COMP[g.comprobante]||g.comprobante)}">${tipoPill[0]}</span>
    <span class="gas-pill est ${est[1]}">${est[0]}</span>
    ${g.demo?'<span class="gas-pill mut">ejemplo</span>':''}
    <b class="gas-amt">${cMoney(g.monto)}</b>
    <div class="gas-acts">
      ${canE?`<button title="Editar" onclick="gasFormOpen('${g.id}')">✏️</button>`:''}
      ${!g.demo&&!esTrans&&gasCanAutorizar()&&g.estado!=='autorizado'?`<button title="Autorizar" class="ok" onclick="gasAuth('${g.id}',true)">✓</button>`:''}
      ${!g.demo&&!esTrans&&gasCanAutorizar()&&g.estado!=='rechazado'?`<button title="Rechazar" onclick="gasAuth('${g.id}',false)">✕</button>`:''}
      ${canE?`<button class="danger" title="Eliminar" onclick="gasRemove('${g.id}')">🗑️</button>`:''}
    </div>
  </div>`;
}
function gasDonut(cats,total){
  const tot=cats.reduce((n,c)=>n+c.m,0);
  if(!tot) return '<div class="gas-donut empty"></div>';
  let acc=0;
  const stops=cats.map((c,i)=>{ const from=acc/tot*360; acc+=c.m; return `${c.color} ${from}deg ${acc/tot*360}deg`; }).join(',');
  return `<div class="gas-donut" style="background:conic-gradient(${stops})"><div class="gas-donut-in"><b>${cK(total)}</b><span>este mes</span></div></div>`;
}
function gasFormHtml(){
  if(!gasForm) return '';
  const f=gasForm, edit=!!f.id;
  const optsM=Object.keys(GAS_CATS).map(k=>`<option value="${k}" ${f.categoria===k?'selected':''}>${GAS_CATS[k]}</option>`).join('');
  const optsMet=Object.keys(GAS_MET).map(k=>`<option value="${k}" ${f.metodo===k?'selected':''}>${GAS_MET[k]}</option>`).join('');
  const optsP=gasStaff().map(u=>`<option value="${u.id}" ${f.personaId===u.id?'selected':''}>${cE(u.name)}</option>`).join('');
  const optsProj=(store.d.projects||[]).filter(p=>p.status!=='cancelled').map(p=>`<option value="${p.id}" ${f.proyectoId===p.id?'selected':''}>${cE(p.name)} · ${cE((store.client(p.clientId)||{}).name||'')}</option>`).join('');
  const cuentas=gasCuentas();
  const optsCta=cuentas.map(c=>`<option value="${c.id}" ${f.cuentaId===c.id?'selected':''}>${cE(c.label)}</option>`).join('');
  const monto=+f.monto||0, iva=monto>0?Math.round((monto-monto/1.16)*100)/100:0;
  const hint=t=>`<div class="gas-hint">${t}</div>`;
  if((f.tipo||'gasto')==='transferencia') return gasTransFormHtml();
  return `<div class="cob-modal gas-modal" onclick="if(event.target===this)gasFormClose()"><div class="cob-modal-card gas-modal-card${animOnce('gas-form')}">
    <div class="cob-modal-head"><div><h3>${edit?'✏️ Editar movimiento':((f.tipo||'gasto')==='ingreso'?'💰 Nuevo ingreso':'💸 Nuevo gasto')}</h3><div class="cob-mut" style="font-size:.76rem;margin-top:2px">Solo Concepto y Monto son obligatorios ★</div></div><button class="x" onclick="gasFormClose()" title="Cerrar">×</button></div>
    <div class="cob-modal-body">
    ${edit?'':`<div class="gas-form-sec">Tipo de movimiento</div><div class="gas-form-grid"><div class="cob-field" style="grid-column:1/-1"><label>Tipo</label>${gasTipoSel((gasForm&&gasForm.tipo)||'gasto')}<div class="gas-hint">Egreso = sale dinero · Ingreso = entra dinero · Transferencia = lo mueves entre tus cuentas.</div></div></div>`}
    <div class="gas-form-help">Lo demás es para saber <b>quién</b> gastó, <b>cómo</b> se pagó y si hay <b>comprobante</b>. Ejemplo: «Gasolina camioneta reparto» · $1,200 · Viáticos · TDC BBVA *4821.</div>
    ${gasFormErr?`<div class="gas-err">⚠ ${cE(gasFormErr)}</div>`:''}
    <div class="gas-form-sec">1 · ¿Qué ${(f.tipo||'gasto')==='ingreso'?'ingresó':'se gastó'} y cuánto?</div>
    <div class="gas-form-grid">
      <div class="cob-field" style="grid-column:1/-1"><label>Concepto ★</label><input id="gas-f-conc" value="${cE(f.concepto||'')}" placeholder="Ej. Gasolina camioneta reparto">${hint('Qué se compró o pagó, en pocas palabras.')}</div>
      <div class="cob-field"><label>Monto ★ (IVA incluido)</label><input id="gas-f-monto" type="number" min="0" step="0.01" value="${f.monto||''}" oninput="gasIvaCalc()">${hint('Lo que se pagó, ya con IVA.')}</div>
      <div class="cob-field"><label>Desglose automático</label><div class="cob-hint" id="gas-f-iva" style="margin:0">${monto>0?`Subtotal ${cMoney(monto-iva)} + IVA 16% ${cMoney(iva)} = <b>${cMoney(monto)}</b>`:'Escribe el monto: aquí verás cuánto es IVA.'}</div></div>
    </div>
    <div class="gas-form-sec">2 · ¿Cuándo y quién?</div>
    <div class="gas-form-grid">
      <div class="cob-field"><label>Fecha</label><input id="gas-f-fecha" type="date" value="${f.fecha||todayISO()}"></div>
      <div class="cob-field"><label>Categoría</label><select id="gas-f-cat">${optsM}</select>${hint('Para agrupar en los reportes.')}</div>
      <div class="cob-field"><label>Quién hizo el gasto</label><select id="gas-f-persona">${optsP}</select>${hint('La persona que gastó, no quien lo captura.')}</div>
      <div class="cob-field"><label>Cuenta de banco</label><select id="gas-f-cuenta"><option value="">— sin cuenta —</option>${optsCta}</select>${hint(cuentas.length?'De dónde salió el dinero.':'Registra cuentas o tarjetas en el apartado Bancos para elegirlas aquí.')}</div>
    </div>
    <div class="gas-form-sec">3 · ¿Cómo se pagó y con qué comprobante?</div>
    <div class="gas-form-grid">
      <div class="cob-field"><label>Método de pago</label><select id="gas-f-met">${optsMet}</select>${hint('Cómo salió el dinero.')}</div>
      <div class="cob-field"><label>Referencia / folio</label><input id="gas-f-ref" value="${cE(f.referencia||'')}" placeholder="Ej. BBVA *4821 / SPEI 123456">${hint('Opcional: ayuda a rastrear el pago.')}</div>
      <div class="cob-field"><label>Comprobante</label><select id="gas-f-comp">${Object.keys(GAS_COMP).map(k=>`<option value="${k}" ${f.comprobante===k?'selected':''}>${GAS_COMP[k]}</option>`).join('')}</select>${hint('CFDI = ya tienes factura · Ticket = recibo · Pendiente = falta factura.')}</div>
      <div class="cob-field"><label>UUID de la factura (opcional)</label><input id="gas-f-uuid" value="${cE(f.uuid||'')}" placeholder="XXXXXXXX-XXXX-XXXX-XXXX-XXXXXXXXXXXX">${hint('Viene en el XML, si tienes la factura.')}</div>
    </div>
    <div class="gas-form-sec">4 · Extras (opcional)</div>
    <div class="gas-form-grid">
      <div class="cob-field"><label>Proyecto / cliente</label><select id="gas-f-proy"><option value="">— sin proyecto —</option>${optsProj}</select></div>
      <div class="cob-field"><label>Nota</label><input id="gas-f-nota" value="${cE(f.nota||'')}" placeholder="Ej. autorizado por Estrella para el viaje"></div>
    </div>
    </div>
    <div class="cob-modal-foot"><button class="cob-btn ghost" onclick="gasFormClose()">Cancelar</button><button class="cob-btn gas-save" onclick="gasFormSave()"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>${edit?'Guardar cambios':'Guardar movimiento'}</button></div>
  </div></div>`;
}
/* ---------- transferencia entre cuentas propias ---------- */
function gasTipoSel(tipo){
  return `<select id="gas-f-tipo" onchange="gasTipoSet(this.value)">
    <option value="gasto" ${tipo==='gasto'?'selected':''}>💸 Egreso (gasto)</option>
    <option value="ingreso" ${tipo==='ingreso'?'selected':''}>💰 Ingreso</option>
    <option value="transferencia" ${tipo==='transferencia'?'selected':''}>⇄ Transferencia entre cuentas propias</option>
  </select>`;
}
function gasTransFormHtml(){
  const f=gasForm||{};
  const cuentas=gasCuentas();
  const opts=sel=>`<option value="">— elegir cuenta —</option>`+cuentas.map(c=>`<option value="${c.id}" ${sel===c.id?'selected':''}>${cE(c.label)}</option>`).join('');
  return `<div class="cob-modal gas-modal" onclick="if(event.target===this)gasFormClose()"><div class="cob-modal-card gas-modal-card${animOnce('gas-form')}">
    <div class="cob-modal-head"><div><h3>⇄ Nueva transferencia</h3><div class="cob-mut" style="font-size:.76rem;margin-top:2px">Mueve dinero entre tus cuentas · no es gasto ni ingreso</div></div><button class="x" onclick="gasFormClose()" title="Cerrar">×</button></div>
    <div class="cob-modal-body">
      <div class="gas-form-sec">Tipo de movimiento</div>
      <div class="gas-form-grid"><div class="cob-field" style="grid-column:1/-1"><label>Tipo</label>${gasTipoSel('transferencia')}</div></div>
      ${gasFormErr?`<div class="gas-err">⚠ ${cE(gasFormErr)}</div>`:''}
      <div class="gas-form-sec">1 · Transferencia entre cuentas</div>
      <div class="gas-form-grid">
        <div class="cob-field"><label>Cuenta de origen ★</label><select id="gas-f-cuenta">${opts(f.cuentaId)}</select><div class="gas-hint">De dónde sale el dinero.</div></div>
        <div class="cob-field"><label>Cuenta de destino ★</label><select id="gas-f-cuenta2">${opts(f.cuentaDestinoId)}</select><div class="gas-hint">A dónde llega el dinero.</div></div>
        <div class="cob-field"><label>Importe ★</label><input id="gas-f-monto" type="number" min="0" step="0.01" value="${f.monto||''}"><div class="gas-hint">Cuánto se transfiere (no genera IVA).</div></div>
        <div class="cob-field"><label>Fecha</label><input id="gas-f-fecha" type="date" value="${f.fecha||todayISO()}"></div>
        <div class="cob-field"><label>Referencia / folio</label><input id="gas-f-ref" value="${cE(f.referencia||'')}" placeholder="Ej. SPEI 123456"></div>
        <div class="cob-field"><label>Nota</label><input id="gas-f-nota" value="${cE(f.nota||'')}" placeholder="Ej. fondeo a Banamex"></div>
      </div>
      <div class="gas-form-help" style="margin-top:10px">Al guardar se registran <b>dos movimientos ligados</b>: la salida en la cuenta de origen y la entrada en la de destino. Se validan cuentas e importe y se evita registrarla dos veces.</div>
    </div>
    <div class="cob-modal-foot"><button class="cob-btn ghost" onclick="gasFormClose()">Cancelar</button><button class="cob-btn gas-save" onclick="gasFormSave()"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>Registrar transferencia</button></div>
  </div></div>`;
}
async function gasTransSave(){
  const f=gasForm||{};
  const monto=Math.round((+f.monto||0)*100)/100;
  const origenId=f.cuentaId||'', destinoId=f.cuentaDestinoId||'', fecha=f.fecha||todayISO();
  if(!origenId||!destinoId){ gasFormErr='Elige la cuenta de origen y la de destino.'; render(); return; }
  if(origenId===destinoId){ gasFormErr='La cuenta de origen y la de destino deben ser distintas.'; render(); return; }
  if(!(monto>0)){ gasFormErr='El importe de la transferencia debe ser mayor a cero.'; render(); return; }
  /* anti-duplicado: mismo origen, destino, monto y fecha en los últimos 20 s */
  const dup=gasAll().some(z=>z.tipo==='transferencia'&&z.fecha===fecha&&Math.abs((+z.monto||0)-monto)<0.005&&z.cuentaId===origenId&&z.cuentaDestinoId===destinoId&&(Date.now()-Date.parse(z.ts||0))<20000);
  if(dup){ gasFormErr='Esa transferencia ya se registró hace un momento (evita duplicados).'; render(); return; }
  const emp=id=>{ try{ const c=cobBankDataGet().cuentas.find(x=>x.id===id); return c?(c.empresaId||''):''; }catch(_){ return ''; } };
  const trId='tr_'+Date.now().toString(36)+Math.random().toString(36).slice(2,6);
  const base={fecha,hora:'',tipo:'transferencia',categoria:'transferencia',monto,iva:0,personaId:currentUser,metodo:'transferencia',referencia:(f.referencia||'').trim(),comprobante:'pendiente',uuid:'',proyectoId:'',nota:(f.nota||'').trim(),estado:'registrado',registradoPor:currentUser,ts:new Date().toISOString(),transferenciaId:trId};
  const a=Object.assign({},base,{id:gasId(),concepto:'Transferencia enviada',cuentaId:origenId,cuentaLabel:f.cuentaLabel||'',cuentaDestinoId:destinoId,cuentaDestinoLabel:f.cuentaDestinoLabel||'',empresaId:emp(origenId),empresaDestinoId:emp(destinoId)});
  const b=Object.assign({},base,{id:gasId(),concepto:'Transferencia recibida',cuentaId:destinoId,cuentaLabel:f.cuentaDestinoLabel||'',cuentaDestinoId:origenId,cuentaDestinoLabel:f.cuentaLabel||'',empresaId:emp(destinoId),empresaDestinoId:emp(origenId)});
  let enRpc=false;
  try{
    if(typeof sb!=='undefined'&&sb&&typeof sb.rpc==='function'){
      const {error}=await sb.rpc('registrar_transferencia',{p_id_salida:a.id,p_id_entrada:b.id,p_monto:monto,p_fecha:fecha,p_cuenta_origen:origenId,p_cuenta_destino:destinoId,p_origen_label:a.cuentaLabel,p_destino_label:b.cuentaLabel,p_empresa_origen:a.empresaId||null,p_empresa_destino:b.empresaId||null,p_referencia:a.referencia,p_nota:a.nota,p_por:currentUser});
      if(!error) enRpc=true;
    }
  }catch(_){}
  store.d.gastos=gasAll().concat([a,b]);
  if(!enRpc&&typeof dbSaveGasto==='function'){ dbSaveGasto(a); dbSaveGasto(b); }
  gasLocalSet();
  gasForm=null; gasFormErr='';
  if(typeof cobAudit==='function') cobAudit('Registró transferencia', cMoney(monto)+' · '+(a.cuentaLabel||'')+' → '+(b.cuentaLabel||''),{});
  shareToast('⇄ Transferencia de '+cMoney(monto)+' registrada'+(enRpc?'':' (guardado local)')+'.');
  render();
}
function gasPresHtml(){  if(!gasPresForm) return '';
  return `<div class="gas-form" id="gas-pres-panel">
    <div class="gas-form-h"><b>🎯 Presupuesto de ${gasMesLbl(gasMes)}</b><button class="x" onclick="gasPresClose()" title="Cerrar">×</button></div>
    <div class="cob-hint" style="margin:0 0 10px">Define cuánto piensa gastar por categoría. El total suma las categorías y alimenta la tarjeta «Presupuesto disponible».</div>
    <div class="gas-pres-grid">${Object.keys(GAS_CATS).map(k=>`<div class="cob-field"><label>${GAS_CATS[k]}</label><input id="gas-p-${k}" type="number" min="0" step="0.01" value="${gasCatPres(k)||''}" placeholder="0"></div>`).join('')}</div>
    <div class="gas-form-foot"><button class="cob-btn ghost" onclick="gasPresClose()">Cancelar</button><button class="cob-btn" onclick="gasPresSave()">Guardar presupuesto</button></div>
  </div>`;
}
function presupuestosView(){
  const mes=gasMes, esGasto=g=>(g.tipo||'gasto')==='gasto';
  const gastosMes=gasMesRows(mes).filter(esGasto);
  const total=gastosMes.reduce((n,g)=>n+(+g.monto||0),0);
  const pres=gasPresOf(mes), disp=pres-total;
  const pct=pres>0?Math.min(100,Math.round(total/pres*100)):0;
  const pctReal=pres>0?Math.round(total/pres*100):0;
  const canEdit=gasCanAutorizar();
  const sync=`<span class="cob-bank-sync${gasLocal?' local':''}">${gasLocal?'● Solo este navegador':'✓ Sincronizado con el equipo'}</span>`;
  return `<div class="gas-wrap">
    <div class="gas-head">
      <div>
        <span class="cob-eyebrow">Finanzas · Presupuestos</span>
        <h3 class="gas-title">Presupuestos
          <select class="gas-mes" onchange="gasMesSet(this.value)">${gasMesList().map(m=>`<option value="${m}" ${m===mes?'selected':''}>${cE(gasMesLbl(m))}</option>`).join('')}</select>
          ${sync}
        </h3>
      </div>
      <div class="gas-bar">
        <button class="cob-btn ghost sm" onclick="cobToggleGastos()">💸 Ver movimientos</button>
        <button class="cob-btn ghost sm" onclick="cobGoCobranza()">← Volver a Cobranza</button>
      </div>
    </div>
    <div class="gas-kpis">
      <div class="cob-kpi"><div class="lab">🎯 Presupuesto del mes</div><div class="big">${pres>0?cMoney(pres):'Sin definir'}</div>
        <div class="sub">${Object.keys(GAS_CATS).length} categorías · ${cE(gasMesLbl(mes))}</div></div>
      <div class="cob-kpi"><div class="lab">💸 Gastado este mes</div><div class="big">${cMoney(total)}</div>
        <div class="sub">${gastosMes.length} egreso(s) registrado(s)</div></div>
      <div class="cob-kpi"><div class="lab">${disp<0?'⚠ Excedido':'💰 Disponible'}</div><div class="big" style="color:${disp<0?'var(--cob-red)':'var(--cob-green)'}">${pres>0?cMoney(Math.abs(disp)):'—'}</div>
        <div class="sub">${pres>0?(disp<0?'Por encima del presupuesto':'Margen restante del mes'):'Define un presupuesto abajo'}</div></div>
      <div class="cob-kpi"><div class="lab">📊 Consumo</div><div class="big" style="color:${pctReal>=100?'var(--cob-red)':pctReal>=80?'#E8A33D':'var(--cob-green)'}">${pres>0?pctReal+'%':'—'}</div>
        <div class="sub">${pres>0?`${cMoney(total)} de ${cMoney(pres)}`:'Sin meta asignada'}</div>
        ${pres>0?`<div class="cob-track"><i style="width:${pct}%;background:${pctReal>=100?'var(--cob-red)':pctReal>=80?'#E8A33D':'var(--cob-green)'}"></i></div>`:''}</div>
    </div>
    <div class="gas-panel">
      <div class="gas-panel-h">
        <h3>Presupuesto por categoría · ${cE(gasMesLbl(mes))}</h3>
        <span class="cob-mut">${canEdit?'Edita los montos y guarda para actualizar el control mensual':'Vista de solo lectura (solo Carlos y Estrella editan presupuestos)'}</span>
      </div>
      <div style="padding:14px">
        <div class="gas-pres-grid">
          ${Object.keys(GAS_CATS).map(k=>{
            const catPres=gasCatPres(k,mes);
            const catGast=gastosMes.filter(g=>g.categoria===k).reduce((n,g)=>n+(+g.monto||0),0);
            const catDisp=catPres-catGast;
            const catPct=catPres>0?Math.min(100,Math.round(catGast/catPres*100)):0;
            const over=catPres>0&&catGast>catPres;
            return `<div class="cob-field" style="background:#FBFAF6;border:1px solid var(--cob-line);border-radius:11px;padding:10px 12px">
              <label style="display:flex;justify-content:space-between;align-items:center;gap:6px">
                <span>${GAS_ICONS[k]||'📦'} ${GAS_CATS[k]}</span>
                <small style="color:${over?'var(--cob-red)':'var(--cob-mut)'};font-weight:700">${catPres>0?Math.round(catGast/catPres*100)+'%':'—'}</small>
              </label>
              ${canEdit?`<input id="gas-p-${k}" type="number" min="0" step="0.01" value="${catPres||''}" placeholder="0">`:`<div style="font-family:'Syne';font-size:1.05rem;font-weight:700;padding:4px 0">${catPres>0?cMoney(catPres):'Sin definir'}</div>`}
              <div class="gas-hint" style="display:flex;justify-content:space-between;gap:8px;margin-top:6px">
                <span>Gastado: <b>${cMoney(catGast)}</b></span>
                <span style="color:${over?'var(--cob-red)':'var(--cob-green)'}">${catPres>0?(over?'Excedido '+cMoney(Math.abs(catDisp)):'Disp. '+cMoney(catDisp)):'Sin límite'}</span>
              </div>
              ${catPres>0?`<div class="cob-track" style="margin-top:5px"><i style="width:${catPct}%;background:${over?'var(--cob-red)':catPct>=80?'#E8A33D':'var(--cob-green)'}"></i></div>`:''}
            </div>`;
          }).join('')}
        </div>
        ${canEdit?`<div class="gas-form-foot" style="margin-top:8px"><button class="cob-btn" onclick="gasPresSave()">Guardar presupuestos</button></div>`:''}
      </div>
    </div>
  </div>`;
}
function gastosView(){
  const mes=gasMes, rowsMes=gasMesRows(mes);
  const esGasto=g=>(g.tipo||'gasto')==='gasto';
  const gastosMes=rowsMes.filter(esGasto);
  const ingresosMes=rowsMes.filter(g=>g.tipo==='ingreso').reduce((n,g)=>n+(+g.monto||0),0);
  const total=gastosMes.reduce((n,g)=>n+(+g.monto||0),0);
  const antMes=cMonthAdd(mes+'-01',-1).slice(0,7);
  const ant=gasMesRows(antMes).filter(esGasto).reduce((n,g)=>n+(+g.monto||0),0);
  const delta=ant>0?Math.round((total-ant)/ant*100):null;
  const hoy=todayISO(), deHoy=gasList().filter(g=>g.fecha===hoy&&esGasto(g));
  const presReal=gasPresOf(mes);
  const pres=presReal;
  const disp=pres-total, pct=pres>0?Math.min(100,Math.round(total/pres*100)):0;
  const pend=gastosMes.filter(g=>g.comprobante==='pendiente'), pendM=pend.reduce((n,g)=>n+(+g.monto||0),0);
  const list=gasFiltered(mes);
  const days={}; list.forEach(g=>{ (days[g.fecha]=days[g.fecha]||[]).push(g); });
  const dayKeys=Object.keys(days).sort().reverse();
  /* categorías y personas del mes (solo gastos; las transferencias no son gasto) */
  const cats=Object.keys(GAS_CATS).map((k,i)=>({k,label:GAS_CATS[k],m:gastosMes.filter(g=>g.categoria===k).reduce((n,g)=>n+(+g.monto||0),0),color:GAS_COLORS[i%GAS_COLORS.length]})).filter(c=>c.m>0).sort((a,b)=>b.m-a.m);
  const byP={}; gastosMes.forEach(g=>{ const k=g.personaId||'?'; byP[k]=(byP[k]||0)+(+g.monto||0); });
  const people=Object.keys(byP).map(k=>({id:k,m:byP[k],n:gastosMes.filter(g=>(g.personaId||'?')===k).length})).sort((a,b)=>b.m-a.m);
  const sync=`<span class="cob-bank-sync${gasLocal?' local':''}">${gasLocal?'● Solo este navegador':'✓ Sincronizado con el equipo'}</span>`;
  return `<div class="gas-wrap">
    <div class="gas-head">
      <div>
        <span class="cob-eyebrow">Finanzas · Movimientos</span>
        <h3 class="gas-title">Movimientos
          <select class="gas-mes" onchange="gasMesSet(this.value)">${gasMesList().map(m=>`<option value="${m}" ${m===mes?'selected':''}>${cE(gasMesLbl(m))}</option>`).join('')}</select>
          <span class="gas-badge">Vista: Línea de tiempo</span> ${sync}
        </h3>
      </div>
      <div class="gas-bar">
        <div class="cob-search" style="max-width:230px"><input id="gas-q" type="search" placeholder="Buscar gasto, referencia, UUID…" value="${cE(gasQ)}" oninput="gasQSet(this.value)"></div>
        <select class="gas-sel" onchange="gasSet('cat',this.value)"><option value="">Categoría</option>${Object.keys(GAS_CATS).map(k=>`<option value="${k}" ${gasCat===k?'selected':''}>${GAS_CATS[k]}</option>`).join('')}</select>
        <select class="gas-sel" onchange="gasSet('who',this.value)"><option value="">Miembro del equipo</option>${gasStaff().map(u=>`<option value="${u.id}" ${gasWho===u.id?'selected':''}>${cE(u.name)}</option>`).join('')}</select>
        <select class="gas-sel" onchange="gasSet('met',this.value)"><option value="">Método</option>${Object.keys(GAS_MET).map(k=>`<option value="${k}" ${gasMet===k?'selected':''}>${GAS_MET[k]}</option>`).join('')}</select>
        <select class="gas-sel" onchange="gasSet('tipo',this.value)"><option value="">Tipo</option><option value="gasto" ${gasTipoF==='gasto'?'selected':''}>Egresos</option><option value="ingreso" ${gasTipoF==='ingreso'?'selected':''}>Ingresos</option><option value="transferencia" ${gasTipoF==='transferencia'?'selected':''}>Transferencias</option></select>
        ${gasComp?`<button class="cob-fchip on" onclick="gasComprobFilter('')">Por comprobar ✕</button>`:''}
        <button class="cob-btn ghost sm" onclick="gasExportCsv()" title="Descargar el mes filtrado en CSV">⬇ CSV</button>
        <button class="cob-btn" onclick="gasFormOpen()">＋ Nuevo movimiento</button>
        <button class="cob-btn ghost sm" onclick="cobToggleGastos()">← Volver</button>
      </div>
    </div>
    <div class="gas-kpis">
      <div class="cob-kpi"><div class="lab">↑ Gastado este mes</div><div class="big">${cMoney(total)}</div>
        <div class="sub">${delta===null?'sin mes anterior':(delta>=0?'▲ +':'▼ ')+delta+'% vs '+cMesCorto(antMes)}${ingresosMes>0?' · ingresos '+cMoney(ingresosMes):''}</div></div>
      <div class="cob-kpi"><div class="lab">🎯 Presupuesto disponible</div><div class="big" style="color:${disp<0?'var(--cob-red)':'var(--cob-green)'}">${pres>0?cMoney(disp):'Sin definir'}</div>
        <div class="sub">${pres>0?pct+'% consumido de '+cMoney(pres):'Aún no hay presupuesto del mes'}</div>
        ${pres>0?`<div class="cob-track"><i style="width:${pct}%;background:${pct>=100?'var(--cob-red)':pct>=80?'#E8A33D':'var(--cob-green)'}"></i></div>`:''}
        ${gasCanAutorizar()?`<a class="gas-link" onclick="gasPresOpen()">${presReal>0?'Editar presupuesto':'Definir presupuesto'} →</a>`:''}</div>
      <div class="cob-kpi"><div class="lab">📅 Gastos de hoy</div><div class="big">${cMoney(deHoy.reduce((n,g)=>n+(+g.monto||0),0))}</div><div class="sub">${deHoy.length} movimiento(s)</div></div>
      <div class="cob-kpi"><div class="lab">🧾 Por comprobar</div><div class="big" style="color:${pend.length?'#B84A33':'var(--cob-green)'}">${cMoney(pendM)}</div><div class="sub">${pend.length} pendiente(s) de factura</div></div>
    </div>
    ${gasFormHtml()}
    ${gasPresHtml()}
    <div class="gas-grid">
      <div class="gas-panel">
        <div class="gas-panel-h"><h3>Línea de tiempo diaria</h3><span class="cob-mut">Historial de gastos por día · ${list.length} en el filtro</span></div>
        ${dayKeys.length?dayKeys.map(f=>`<div class="gas-day"><div class="gas-day-h"><b>${gasDayTitle(f)}</b><span>Total: ${cMoney(days[f].reduce((n,g)=>n+(+g.monto||0),0))}</span></div>${days[f].map(gasRowHtml).join('')}</div>`).join(''):'<div class="gas-empty">Sin movimientos con este filtro. Registra uno con «＋ Nuevo movimiento».</div>'}
      </div>
      <aside class="gas-side">
        <div class="gas-panel"><div class="gas-panel-h"><h3>Categorías más activas</h3></div>
          <div class="gas-cat-wrap">${gasDonut(cats,total)}
            <div class="gas-cat-list">${cats.length?cats.map(cc=>{ const cp=total?Math.round(cc.m/total*100):0; const bp=gasCatPres(cc.k); return `<div class="gas-cat"><span class="gas-cat-dot" style="background:${cc.color}"></span><span class="gas-cat-n">${cc.label}</span><b>${cMoney(cc.m)}</b><small>${cp}%</small>${bp>0?`<div class="gas-cat-bar"><i style="width:${Math.min(100,Math.round(cc.m/bp*100))}%;background:${cc.m>bp?'var(--cob-red)':cc.color}"></i></div>`:''}</div>`; }).join(''):'<div class="gas-empty">Sin movimientos este mes.</div>'}</div>
          </div></div>
        <div class="gas-panel"><div class="gas-panel-h"><h3>Gastos por persona (quién)</h3></div>
          <div class="gas-people">${people.length?people.map(x=>{ const nm=gasPersonName(x.id), ini=nm.split(/\s+/).map(w=>w[0]).slice(0,2).join('').toUpperCase(); return `<div class="gas-person"><span class="gas-av">${cE(ini)}</span><div><b>${cE(nm)}</b><small>${x.n} gasto(s)</small></div><b>${cMoney(x.m)}</b></div>`; }).join(''):'<div class="gas-empty">Nadie ha gastado este mes.</div>'}</div></div>
        <div class="gas-panel"><div class="gas-panel-h"><h3>Alerta de comprobantes</h3></div>
          ${pend.length?`<div class="gas-alert">⚠ Tienes ${pend.length} movimiento(s) pendientes de factura (${cMoney(pendM)}).<button class="cob-btn sm" onclick="gasComprobFilter('pendiente')">Ver pendientes →</button></div>`:'<div class="gas-ok">✓ Todos los comprobantes del mes están en orden.</div>'}
        </div>
      </aside>
    </div>
  </div>`;
}

/* Esc cierra la ventana del gasto (no la de presupuesto, que es en línea) */
if(typeof document!=='undefined'&&document.addEventListener) document.addEventListener('keydown',ev=>{ if(ev.key==='Escape'&&gasForm){ ev.preventDefault(); ev.stopPropagation(); gasFormClose(); } },true);
