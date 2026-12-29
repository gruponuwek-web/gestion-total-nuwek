const test=require('node:test'), assert=require('node:assert'), fs=require('fs'), path=require('path'), vm=require('vm');
const src=fs.readFileSync(path.join(__dirname,'../js/gestion/arya-platicar.js'),'utf8');
function portal(resp){
  const llamadas=[], enviados=[], guardado={}, guardadas=[];
  const ctx={console,JSON,Date,Promise,SUPABASE_URL:'https://x.test',chS:{replies:[],cur:'arya'},
    document:{addEventListener(){}}, localStorage:{getItem:k=>guardado[k]||null,setItem:(k,v)=>{guardado[k]=v},removeItem:k=>{delete guardado[k]}},
    prompt:()=>'clave', chEsc:s=>String(s), chRenderLog(){}, isDireccion:()=>true,
    chAryaEnvia:async(para,texto)=>{enviados.push([para,texto]);return {id:'m'}},
    fetch:async(u,o)=>{const cuerpo=JSON.parse(o.body); if(cuerpo.action==='platica_guardar'){guardadas.push(cuerpo); return {ok:true,status:200,json:async()=>({ok:true})}} if(cuerpo.action!=='platica_leer') llamadas.push({u,key:o.headers['x-arya-key'],body:cuerpo}); const r=resp(JSON.parse(o.body)); return {ok:r.status<300,status:r.status,json:async()=>r.body}}};
  vm.createContext(ctx); vm.runInContext(src,ctx); return {ctx,llamadas,enviados,guardado,guardadas,run:s=>vm.runInContext(s,ctx)};
}
const borrador=b=>b.action==='platicar'?{status:200,body:{respuesta:'Va',para:'Ana López',paraId:'a',mensaje:'Hola Ana'}}:{status:200,body:{ok:true}};

test('Platicando aparece el borrador; solo se envía al tocar Enviar y luego ofrece recordarlo',async()=>{
  const p=portal(borrador); await p.run(`chPlaticar('dile a Ana')`);
  const r=p.ctx.chS.replies[0]; assert.match(r.html,/Hola Ana/); assert.match(r.html,/data-a="pl-send"/); assert.strictEqual(p.enviados.length,0);
  assert.strictEqual(p.llamadas[0].key,'clave'); assert.strictEqual(p.guardado.nuwekAryaKey,'clave');
  await p.run(`chPlatEnviar('${r.id}')`); await p.run(`chPlatEnviar('${r.id}')`);
  assert.deepStrictEqual(p.enviados,[['a','Hola Ana']]); assert.match(r.html,/data-a="pl-like"/);
  await p.run(`chPlatGuardar('${r.id}')`); assert.deepStrictEqual(p.llamadas.at(-1).body,{action:'recordar',texto:'Hola Ana'});
});
test('La plática lleva lo anterior para poder ajustar, y una contraseña mala se olvida',async()=>{
  const p=portal(borrador); await p.run(`chPlaticar('dile a Ana')`); await p.run(`chPlaticar('más suave')`);
  assert.match(JSON.stringify(p.llamadas[1].body.historial),/Hola Ana/);
  const m=portal(()=>({status:401,body:{error:'No autorizado'}})); await m.run(`chPlaticar('hola')`);
  assert.strictEqual(m.guardado.nuwekAryaKey,undefined); assert.match(m.ctx.chS.replies[0].html,/contraseña/i);
});

test('Una regla propuesta solo se guarda al tocar Guardar; «No» la descarta',async()=>{
  const p=portal(b=>b.action==='platicar'?{status:200,body:{respuesta:'Va',regla:'Frases cortas'}}:{status:200,body:{ok:true}});
  await p.run(`chPlaticar('frases cortas siempre')`); const r=p.ctx.chS.replies[0];
  assert.match(r.html,/¿Guardo esta regla\?/); assert.strictEqual(p.llamadas.length,1);
  await p.run(`chPlatRegla('${r.id}',true)`); await p.run(`chPlatRegla('${r.id}',true)`);
  assert.deepStrictEqual(p.llamadas.slice(1).map(l=>l.body),[{action:'recordar',tipo:'regla',texto:'Frases cortas'}]); assert.match(r.html,/Regla guardada/);
  await p.run(`chPlaticar('otra')`); const s=p.ctx.chS.replies[1]; await p.run(`chPlatRegla('${s.id}',false)`);
  assert.doesNotMatch(s.html,/pl-rule/); assert.strictEqual(p.llamadas.length,3);
});

test('La plática se guarda en la base y vuelve al abrir otra página, sin duplicarse ni pedir contraseña',async()=>{
  const base=[], resp=b=>b.action==='platica_leer'?{status:200,body:{platicas:base}}:borrador(b);
  const a=portal(resp); a.guardado.nuwekAryaKey='clave';
  await a.run(`chPlaticar('dile a Ana')`); await a.run(`chPlatEnviar(chS.replies[0].id)`);
  const ult=a.guardadas.at(-1); assert.deepStrictEqual([ult.action,ult.datos.cmd,ult.datos.mensaje,ult.datos.enviado],['platica_guardar','dile a Ana','Hola Ana',true]);
  base.push({id:ult.id,ts:ult.ts,datos:ult.datos});
  const b=portal(resp); b.guardado.nuwekAryaKey='clave';
  await b.run(`chPlatCargar()`); await b.run(`chPlatCargar()`);
  assert.strictEqual(b.ctx.chS.replies.length,1); assert.match(b.ctx.chS.replies[0].html,/Hola Ana[\s\S]*Enviado/);
  assert.strictEqual(b.guardadas.length,0);                       // cargar no vuelve a guardar
  const sin=portal(resp); await sin.run(`chPlatCargar()`); assert.strictEqual(sin.ctx.chS.replies.length,0); assert.strictEqual(sin.llamadas.length,0);
});

test('Alguien del equipo usa su pase (nunca la contraseña de Dirección) y su aviso va por la función',async()=>{
  const p=portal(b=>b.action==='entrar'?{status:200,body:{pase:'a|1|x'}}:b.action==='platicar'?{status:200,body:{respuesta:'Va',para:'Dir',paraId:'u_car',mensaje:'llego tarde'}}:{status:200,body:{ok:true}});
  p.ctx.currentUser='a'; await p.run(`chAryaEntrar('a','111111')`); await p.run(`chPlaticar('avisa')`);
  const r=p.ctx.chS.replies[0]; assert.strictEqual(p.llamadas[1].body.pase,'a|1|x'); assert.strictEqual(p.llamadas[1].key,undefined);
  await p.run(`chPlatEnviar('${r.id}')`);
  assert.deepStrictEqual(p.llamadas.at(-1).body,{action:'avisar',texto:'llego tarde',pase:'a|1|x'}); assert.strictEqual(p.enviados.length,0);
  assert.doesNotMatch(r.html,/pl-like/);
  p.run(`chPlatSalir()`); assert.strictEqual(p.guardado.nuwekAryaPase,undefined); assert.strictEqual(p.ctx.chS.replies.length,0);
  await p.run(`chPlaticar('hola')`); assert.match(p.ctx.chS.replies[0].html,/vuelve a entrar/);
});

const PLAN={tareaId:'n',tarea:'Procesos',cliente:'Acme',items:[{nombre:'Uno',personaId:'b',persona:'Beto',fecha:'2027-01-20',madreId:'',madre:'',madreNueva:-1},{nombre:'Hija',personaId:'',persona:'',fecha:'',madreId:'',madre:'Uno',madreNueva:0}]};
function conTienda(p,pmIds){
  const puestas=[]; let n=0;
  p.ctx.store={task:id=>id==='n'?{id:'n',projectId:'p',dueDate:'2027-01-31',subtasks:[]}:null,project:()=>({pmIds}),addSubtask:(tid,st)=>{st.id='s'+(++n); puestas.push([tid,st.name,st.personId,st.date,st.parentId||''])}};
  return puestas;
}
test('Las subtareas solo entran al gestor al tocar Agregar, una vez, con su jerarquía',async()=>{
  const p=portal(b=>({status:200,body:{respuesta:'Propongo',subtareas:PLAN}})); const puestas=conTienda(p,[]);
  await p.run(`chPlaticar('propón')`); const r=p.ctx.chS.replies[0]; assert.match(r.html,/pl-add[\s\S]*/); assert.strictEqual(puestas.length,0);
  await p.run(`chPlatAgregar('${r.id}')`); await p.run(`chPlatAgregar('${r.id}')`);
  assert.deepStrictEqual(puestas,[['n','Uno','b','2027-01-20',''],['n','Hija','','2027-01-20','s1']]); assert.match(r.html,/Agregadas/);
});
test('Alguien que no es PM de ese proyecto no puede agregar aunque vea la tarjeta',async()=>{
  const p=portal(b=>b.action==='entrar'?{status:200,body:{pase:'x'}}:{status:200,body:{respuesta:'P',subtareas:PLAN}}); const puestas=conTienda(p,['c']);
  p.ctx.currentUser='a'; await p.run(`chAryaEntrar('a','1')`); await p.run(`chPlaticar('propón')`); const r=p.ctx.chS.replies[0];
  await p.run(`chPlatAgregar('${r.id}')`); assert.strictEqual(puestas.length,0); assert.match(r.html,/PM/);
});
