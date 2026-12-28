/* ================== EMPRESAS · razones sociales dentro de Finanzas ==================
   Cada empresa (razón social) agrupa sus bancos/cuentas/tarjetas y sus movimientos.
   - Se registran datos fiscales: nombre comercial, razón social, RFC, tipo de persona,
     régimen fiscal, C.P., domicilio y estado (activa/inactiva).
   - Los datos de Supabase viven en la tabla «empresas» (sql/empresas.sql); si aún no
     existe, se guardan en este navegador.
   Solo la ven los perfiles de Finanzas (Carlos, Estrella y Karen), igual que Cobranza. */
let empForm=null, empErr='', empLocal=false, empQ='';

const EMP_TIPOS=['Persona física','Persona física con actividad empresarial','S.A. de C.V.','S.A.S.','S. de R.L.','S.A.P.I. de C.V.','Sociedad Civil','Asociación Civil','Otra'];

function empAll(){ return Array.isArray(store.d.empresas)?store.d.empresas:[]; }
function empOf(id){ return empAll().find(e=>e.id===id)||null; }
function empName(id){ const e=empOf(id); return e?e.nombre:'Sin empresa'; }
function empId(){ return 'emp_'+Date.now().toString(36)+Math.random().toString(36).slice(2,6); }
/* desde una empresa: ver y administrar sus cuentas bancarias */
function empVerCuentas(id){
  cobEmpresasOpen=false; cobGastosOpen=false; if(typeof cobPresupuestosOpen!=='undefined') cobPresupuestosOpen=false; cobBanksOpen=true; cobBankEmpFiltro=id||''; cobBankForm=null;
  if(typeof cobBankLiveStart==='function') cobBankLiveStart();
  render();
  if(typeof cobScrollTop==='function') cobScrollTop();
}
function empLocalRead(){ try{ return JSON.parse(localStorage.getItem('nuwekEmpresas')||'null'); }catch(_){ return null; } }
function empLocalSet(){ try{ localStorage.setItem('nuwekEmpresas',JSON.stringify(empAll())); }catch(_){} }
function empQSet(v){ empQ=v; render(); const el=document.getElementById('emp-q'); if(el){ el.focus(); try{ el.setSelectionRange(v.length,v.length); }catch(_){} } }
function empRegimenLbl(k){ if(!k) return '—'; try{ return COB_REGIMEN[k]||k; }catch(_){ return k; } }

async function empresasLoad(){
  if(typeof dbLoadEmpresas==='function'){
    const r=await dbLoadEmpresas();
    if(Array.isArray(r)){ store.d.empresas=r; empLocal=false; }
    else { const l=empLocalRead(); if(Array.isArray(l)) store.d.empresas=l; empLocal=true; }
  } else { const l=empLocalRead(); if(Array.isArray(l)) store.d.empresas=l; }
  render();
}
function cobToggleEmpresas(){
  if(!cobEmpresasOpen&&!cobEsFinanzas()){ alert('Solo Carlos, Estrella y Karen tienen acceso a Finanzas.'); return; }
  cobEmpresasOpen=!cobEmpresasOpen;
  if(cobEmpresasOpen){
    cobBanksOpen=false; cobGastosOpen=false; if(typeof cobPresupuestosOpen!=='undefined') cobPresupuestosOpen=false; if(typeof cobBankLiveStop==='function') cobBankLiveStop();
    empForm=null; empErr=''; empresasLoad();
  }
  render();
}

/* ---------- formulario ---------- */
function empFormOpen(id){
  if(!cobEsFinanzas()) return;
  empErr='';
  if(typeof animReset==='function') animReset('emp-form');
  empForm=id?JSON.parse(JSON.stringify(empOf(id)||{})):{id:'',nombre:'',alias:'',razonSocial:'',rfc:'',tipoPersona:'',regimenFiscal:'',cp:'',domicilio:'',email:'',telefono:'',activo:true};
  render();
  setTimeout(()=>{ const el=document.getElementById('emp-f-nombre'); if(el) el.focus(); },30);
}
function empFormClose(){ empForm=null; empErr=''; render(); }
function empFormRead(){
  if(!empForm) return;
  const v=id=>val(id);
  Object.assign(empForm,{nombre:v('emp-f-nombre'),alias:v('emp-f-alias'),razonSocial:v('emp-f-razon'),rfc:(v('emp-f-rfc')||'').toUpperCase(),tipoPersona:v('emp-f-tipo'),regimenFiscal:v('emp-f-reg'),cp:v('emp-f-cp'),domicilio:v('emp-f-domicilio'),email:v('emp-f-email'),telefono:v('emp-f-tel')});
}
function empFormSave(){
  if(!cobEsFinanzas()||!empForm) return;
  empFormRead();
  const nombre=(empForm.nombre||'').trim();
  if(!nombre){ empErr='Escribe el nombre comercial de la empresa.'; render(); return; }
  const rfc=(empForm.rfc||'').trim().toUpperCase();
  if(rfc&&!/^[A-ZÑ&]{3,4}\d{6}[A-Z0-9]{3}$/.test(rfc)){ empErr='El RFC no tiene un formato válido (ej. ABC010203XY1).'; render(); return; }
  if(rfc&&empAll().some(e=>e.id!==empForm.id&&String(e.rfc||'').toUpperCase()===rfc)){ empErr='Ya existe otra empresa con ese RFC.'; render(); return; }
  const prev=empOf(empForm.id);
  const e=Object.assign({},empForm,{nombre,rfc,ts:prev?prev.ts:new Date().toISOString()});
  if(!e.id) e.id=empId();
  if(prev) Object.assign(prev,e); else store.d.empresas=empAll().concat([e]);
  empForm=null; empErr=''; empLocalSet();
  if(typeof dbSaveEmpresa==='function') dbSaveEmpresa(e).then(ok=>{ if(!ok) shareToast('⚠ Guardada solo en este navegador (sin tabla empresas en la base).'); });
  if(typeof cobAudit==='function') cobAudit(prev?'Editó empresa':'Registró empresa', e.nombre+(e.rfc?' · '+e.rfc:''),{});
  shareToast((prev?'✏️ Empresa actualizada: ':'🏢 Empresa registrada: ')+e.nombre);
  render();
}
function empToggle(id){
  const e=empOf(id); if(!e) return;
  e.activo=e.activo===false;
  empLocalSet(); if(typeof dbSaveEmpresa==='function') dbSaveEmpresa(e);
  if(typeof cobAudit==='function') cobAudit(e.activo?'Activó empresa':'Desactivó empresa', e.nombre,{});
  shareToast(e.activo?'Empresa activa.':'Empresa inactiva.'); render();
}
function empRemove(id){
  if(!cobEsFinanzas()) return;
  const e=empOf(id); if(!e) return;
  const nCuentas=(typeof cobBankDataGet==='function')?cobBankDataGet().cuentas.filter(c=>c.empresaId===id).length:0;
  if(!confirm('¿Eliminar la empresa «'+e.nombre+'»?'+(nCuentas?'\n\nSus '+nCuentas+' cuenta(s) bancaria(s) quedarán en «Sin empresa».':''))) return;
  store.d.empresas=empAll().filter(x=>x.id!==id); empLocalSet();
  /* las cuentas de esa empresa quedan sin empresa (se conservan) */
  if(nCuentas&&typeof cobBankDataGet==='function'){
    cobBankDataGet().cuentas.filter(c=>c.empresaId===id).forEach(c=>{ c.empresaId=''; if(typeof dbSaveCuenta==='function') dbSaveCuenta(c); });
    cobBankLocalSet(cobBankDataGet());
  }
  if(typeof dbDeleteEmpresa==='function') dbDeleteEmpresa(id);
  if(typeof cobAudit==='function') cobAudit('Eliminó empresa', e.nombre,{});
  shareToast('Empresa eliminada.'); render();
}

/* ---------- vista ---------- */
function empFormHtml(){
  if(!empForm) return '';
  const f=empForm;
  const regs=Object.keys(COB_REGIMEN||{});
  return `<div class="emp-form${typeof animOnce==='function'?animOnce('emp-form'):''}">
    <div class="emp-form-h"><b>${f.id?'✏️ Editar empresa':'🏢 Nueva empresa'}</b><button class="x" onclick="empFormClose()" title="Cerrar">×</button></div>
    ${empErr?`<div class="gas-err">⚠ ${cE(empErr)}</div>`:''}
    <div class="emp-form-grid">
      <div class="cob-field"><label>Nombre comercial *</label><input id="emp-f-nombre" value="${cE(f.nombre||'')}" placeholder="Ej. Grupo Nuwek"></div>
      <div class="cob-field"><label>Nombre corto / alias</label><input id="emp-f-alias" value="${cE(f.alias||'')}" placeholder="Ej. AORC, GNBDMS, ELOAN" style="text-transform:uppercase"></div>
      <div class="cob-field"><label>Razón social / nombre fiscal</label><input id="emp-f-razon" value="${cE(f.razonSocial||'')}" placeholder="Ej. Nuwek S.A. de C.V."></div>
      <div class="cob-field"><label>RFC</label><input id="emp-f-rfc" value="${cE(f.rfc||'')}" maxlength="13" placeholder="Ej. NUW150320A12" style="text-transform:uppercase"></div>
      <div class="cob-field"><label>Tipo de persona</label><input id="emp-f-tipo" list="emp-tipos" value="${cE(f.tipoPersona||'')}" placeholder="Elige o escribe una figura"><datalist id="emp-tipos">${EMP_TIPOS.map(x=>`<option value="${cE(x)}">`).join('')}</datalist></div>
      <div class="cob-field"><label>Régimen fiscal</label><select id="emp-f-reg"><option value="">— elegir —</option>${regs.map(k=>`<option value="${k}" ${f.regimenFiscal===k?'selected':''}>${cE(COB_REGIMEN[k])}</option>`).join('')}</select></div>
      <div class="cob-field"><label>Código postal fiscal</label><input id="emp-f-cp" inputmode="numeric" maxlength="5" value="${cE(f.cp||'')}" placeholder="Ej. 83440"></div>
      <div class="cob-field"><label>Domicilio fiscal</label><input id="emp-f-domicilio" value="${cE(f.domicilio||'')}" placeholder="Calle, número, colonia, ciudad"></div>
      <div class="cob-field"><label>Correo</label><input id="emp-f-email" type="email" value="${cE(f.email||'')}" placeholder="contacto@empresa.mx"></div>
      <div class="cob-field"><label>Teléfono</label><input id="emp-f-tel" value="${cE(f.telefono||'')}" placeholder="Opcional"></div>
    </div>
    <div class="emp-form-foot"><button class="cob-btn ghost" onclick="empFormClose()">Cancelar</button><button class="cob-btn" onclick="empFormSave()">${f.id?'Guardar cambios':'Guardar empresa'}</button></div>
  </div>`;
}
function empresasView(){
  const list=empAll();
  const q=empQ.trim().toLowerCase();
  const vis=list.filter(e=>!q||[e.nombre,e.alias,e.razonSocial,e.rfc].join(' ').toLowerCase().indexOf(q)>=0);
  let d={bancos:[],cuentas:[],tarjetas:[]}; try{ d=(typeof cobBankDataGet==='function')?cobBankDataGet():d; }catch(_){}
  const cuentasDe=id=>d.cuentas.filter(c=>(c.empresaId||'')===id).length;
  const bancoDe=id=>[...new Set(d.cuentas.filter(c=>(c.empresaId||'')===id).map(c=>c.bankId))].length;
  const sinEmpresa=d.cuentas.filter(c=>!c.empresaId).length;
  const sync=`<span class="cob-bank-sync${empLocal?' local':''}">${empLocal?'● Solo este navegador':'✓ Sincronizado con el equipo'}</span>`;
  return `<div class="emp-wrap">
    <div class="emp-head">
      <div><span class="cob-eyebrow">Finanzas · Empresas</span>
        <h3 class="emp-title">Empresas <span class="emp-count">${list.length}</span> ${sync}</h3>
        <div class="cob-mut" style="font-size:.74rem">Razones sociales de la organización. Cada empresa agrupa sus bancos, cuentas, tarjetas y movimientos.</div>
      </div>
      <div class="cob-btnrow"><button class="cob-btn ghost sm" onclick="cobToggleEmpresas()">← Volver a Cobranza</button></div>
    </div>
    <div class="emp-bar">
      <div class="cob-search" style="max-width:280px"><input id="emp-q" type="search" placeholder="Buscar empresa, razón social o RFC…" value="${cE(empQ)}" oninput="empQSet(this.value)"></div>
      <button class="cob-btn" style="margin-left:auto" onclick="empFormOpen()">＋ Nueva empresa</button>
    </div>
    ${empFormHtml()}
    ${sinEmpresa?`<div class="gas-demo off">Hay ${sinEmpresa} cuenta(s) bancaria(s) sin empresa. Asígnalas entrando a Bancos → editar cuenta.</div>`:''}
    ${vis.length?`<div class="emp-tbl-wrap"><table class="cob-tbl emp-tbl"><thead><tr><th>Empresa</th><th>RFC</th><th>Tipo de persona</th><th>Régimen</th><th class="num">Bancos</th><th class="num">Cuentas</th><th>Estado</th><th class="num">Acciones</th></tr></thead><tbody>
      ${vis.map(e=>`<tr class="${e.activo===false?'emp-off':''}">
        <td><b>${cE(e.nombre)}</b>${e.alias?` <span class="cob-tbl-sub" style="display:inline">(${cE(e.alias)})</span>`:''}${e.razonSocial?`<div class="cob-tbl-sub">${cE(e.razonSocial)}</div>`:''}${e.cp?`<div class="cob-tbl-sub">C.P. ${cE(e.cp)}</div>`:''}</td>
        <td>${e.rfc?cE(e.rfc):'<span class="cob-mut">—</span>'}</td>
        <td>${e.tipoPersona?cE(e.tipoPersona):'<span class="cob-mut">—</span>'}</td>
        <td>${e.regimenFiscal?cE(empRegimenLbl(e.regimenFiscal)):'<span class="cob-mut">—</span>'}</td>
        <td class="num">${bancoDe(e.id)}</td>
        <td class="num">${cuentasDe(e.id)}</td>
        <td><span class="cob-badge ${e.activo===false?'off':'on'}">${e.activo===false?'INACTIVA':'ACTIVA'}</span></td>
        <td class="num"><div class="cob-rowacts">
          <button class="cob-mini" title="Ver sus cuentas bancarias" onclick="empVerCuentas('${e.id}')">🏦</button>
          <button class="cob-mini" title="Editar empresa" onclick="empFormOpen('${e.id}')">✏️</button>
          <button class="cob-mini" title="${e.activo===false?'Activar':'Desactivar'}" onclick="empToggle('${e.id}')">${e.activo===false?'▶':'⏸'}</button>
          <button class="cob-mini danger" title="Eliminar empresa" onclick="empRemove('${e.id}')">🗑️</button>
        </div></td>
      </tr>`).join('')}
    </tbody></table></div>`:`<div class="cob-panel"><div class="cob-panel-b" style="text-align:center;padding:30px">🏢 ${list.length?'Ninguna empresa coincide con la búsqueda.':'Aún no hay empresas registradas.'} Crea la primera con «＋ Nueva empresa».</div></div>`}
  </div>`;
}
