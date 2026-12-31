const test=require('node:test'), assert=require('node:assert'), fs=require('fs'), path=require('path'), vm=require('vm');
const src=fs.readFileSync(path.join(__dirname,'../supabase/functions/arya/index.ts'),'utf8');

const DB={
  personal:[{id:'u_car',password:'999999',name:'Dir Uno',team:'Directivo',active:true},{id:'a',password:'111111',name:'Ana López',team:'Marketing',active:true},{id:'b',name:'Beto Ruiz',team:'Marketing',active:true},{id:'c',password:'333333',name:'Cleo Paz',team:'Consulting',active:true},{id:'z',name:'Baja Vieja',team:'Marketing',active:false}],
  clientes:[{id:'k',name:'Acme'}], proyectos:[{id:'p',cliente_id:'k'}],
  tareas:[{id:'t',proyecto_id:'p',subtasks:[
    {id:'1',personId:'a',date:'2027-01-11',done:true,durMin:60,timeSpent:45},
    {id:'2',personId:'a',date:'2027-01-11',done:false,durMin:30,timeSpent:0},
    {id:'3',personId:'b',date:'2027-01-11',done:true,durMin:60,timeSpent:0},
    {id:'4',personId:'b',date:'2027-01-11',done:true,durMin:60,timeSpent:999,unida:true},
    {id:'5',personId:'a',date:'2027-01-10',done:true,durMin:60,timeSpent:500},
    {id:'6',personId:'u_car',date:'2027-01-12',time:'09:00',durMin:60,name:'Junta Acme'},
    {id:'7',personId:'u_car',date:'2027-01-12',time:'09:30',durMin:60,name:'Llamada'},
    {id:'8',personId:'u_car',date:'2027-01-12',name:'Pagar renta'},
    {id:'9',personId:'a',date:'2027-01-12',time:'10:00',durMin:30,name:'Diseño'}]}],
};
function arya(o={}){
  const enviados=[], aIA=[], memoria=[], platicas=[], urls=[];
  const env={SUPABASE_URL:'https://x.test',SUPABASE_SERVICE_ROLE_KEY:'srv',ARYA_KEY:'clave',ARYA_EQUIPO:o.equipo||'',OPENAI_API_KEY:o.key||''};
  if(o.nombreClave){ env[o.nombreClave]=env.OPENAI_API_KEY; delete env.OPENAI_API_KEY; }
  const res=(c,b)=>({ok:c<300,status:c,json:async()=>b,text:async()=>JSON.stringify(b)});
  let handler;
  const ctx={console,JSON,Date,Math,Intl,Response,crypto:globalThis.crypto,TextEncoder,encodeURIComponent,
    Deno:{env:{get:k=>env[k]},serve:f=>{handler=f}},
    fetch:async(url,opt={})=>{
      urls.push(url); const uno=url.match(/personal\?select=[^&]*&id=eq\.(\w+)/);
      if(uno) return res(200,DB.personal.filter(x=>x.id===uno[1]));
      if(/persona=eq\.uso/.test(url)) return res(200,Array(o.usos||0).fill({id:'u'}));
      if(/persona=eq\.fallo/.test(url)) return res(200,Array(o.fallos||0).fill({id:'f'}));
      if(url.includes('openai')){ aIA.push(JSON.parse(opt.body)); return o.iaFalla?res(500,{}):res(200,{choices:[{message:{content:o.ia||'Preparar la propuesta'}}]}); }
      if(url.includes('/jornada_docs')) return res(200,o.docs||[]);
      if(url.includes('/jornadas?')) return res(200,o.jornadas||[]);
      if(url.includes('arya_platica')){ if(opt.method==='POST'){platicas.push(JSON.parse(opt.body));return res(201,null)} return res(200,o.platicas||[]); }
      if(url.includes('arya_manual')) return res(200,o.manual?[{texto:o.manual}]:[]);
      if(url.includes('arya_memoria')){ if(opt.method==='POST'){memoria.push(JSON.parse(opt.body));return res(201,null)} return res(200,o.memoria||[]); }
      if(url.includes('chat_mensajes')){ enviados.push(JSON.parse(opt.body)); return res(201,null); }
      if(o.sinPortal) return res(500,{message:'caído'});
      if(o.extra&&url.includes('/tareas')) return res(200,url.includes('offset=0')?DB.tareas.concat({id:'t2',proyecto_id:'p',subtasks:o.extra}):[]);
      if(o.proyectos&&url.includes('/proyectos')) return res(200,url.includes('offset=0')?o.proyectos:[]);
      if(o.tareas&&url.includes('offset=0')&&url.includes('/proyectos')) return res(200,DB.proyectos.concat({id:'viejo',cliente_id:'k',status:'concluded'}));
      if(o.tareas&&url.includes('/tareas')) return res(200,url.includes('offset=0')?DB.tareas.concat(o.tareas):[]);
      return res(200,url.includes('offset=0')?DB[url.match(/rest\/v1\/(\w+)/)[1]]:[]);
    }};
  vm.createContext(ctx); vm.runInContext(src,ctx);
  const llamar=async(body,key)=>{const r=await handler({method:'POST',json:async()=>body,headers:{get:()=>key||null}});return {status:r.status,body:await r.json()}};
  return {enviados,aIA,memoria,platicas,urls,llamar,run:x=>vm.runInContext(x,ctx)};
}
const MARTES='new Date("2027-01-12T05:50:00-06:00")';
const dia=(p,id='u_car',noche=false)=>p.run(`gestor().then(g=>textoDia(g,"${id}","2027-01-12",${noche}))`);

test('El reporte de ayer sale por área con jornada de 450 min y las alertas',async()=>{
  const t=await arya().run(`gestor().then(g=>textoEquipo(g,${MARTES}))`);
  assert.match(t,/Equipo — ayer lunes 11 ene/);
  assert.match(t,/Ana 1\/2 actividades = 45 min registrados \(90 agendados\) · 10% de jornada/);
  assert.match(t,/1 Acme/);
  assert.match(t,/Total área: 2\/3 · 45 min reg\. de 900 posibles \(5%\)/);
  assert.match(t,/Total: 2\/3 · 45 min reg\. \(150 agendados\) de 1,800 posibles \(3%\)/);
  assert.match(t,/no capturó tiempo: Beto/);
  assert.match(t,/Pendientes de ayer: Ana 1/);
  assert.match(t,/Sin nada agendado ayer: Cleo/);
  assert.doesNotMatch(t,/Baja|999|500/);
});
test('El día de cada quien sale de sus actividades: horario, sin hora, huecos y empalmes',async()=>{
  const t=await dia(arya());
  assert.match(t,/09:00–10:00 · Junta Acme · Acme/);
  assert.match(t,/Sin hora:\n• Pagar renta · Acme/);
  assert.match(t,/Huecos libres: 08:00–09:00, 10:30–19:00/);
  assert.match(t,/Empalme: Junta Acme y Llamada/);
  assert.doesNotMatch(t,/Diseño/);
  assert.match(await dia(arya(),'c'),/Sin actividades en el gestor/);
});
test('Por defecto todo le llega solo a Dirección, con el día de cada quien',async()=>{
  const p=arya(); await p.run(`manana(${MARTES})`); await p.run(`noche(${MARTES})`);
  assert.strictEqual(p.enviados.length,4);
  assert.ok(p.enviados.every(m=>m.de==='arya'&&m.para==='u_car'));
  assert.match(p.enviados[2].texto,/Ana \(1\)\n• 10:00–10:30 · Diseño/);
  assert.match(p.enviados[2].texto,/Sin actividades hoy: Beto, Cleo/);
  assert.match(p.enviados[3].texto,/Tu día de mañana — miércoles 13 ene/);
});
test('Con el envío al equipo encendido, solo recibe su día quien tiene actividades',async()=>{
  const p=arya({equipo:'si'}); await p.run(`manana(${MARTES})`);
  assert.deepStrictEqual(p.enviados.map(m=>m.para),['u_car','u_car','u_car','a']);
  assert.match(p.enviados[3].texto,/Diseño/); assert.doesNotMatch(p.enviados[3].texto,/Junta/);
});
test('Con clave agrega el foco de la IA; si la IA falla, el mensaje sale igual',async()=>{
  assert.match(await dia(arya({key:'x'})),/Foco del día: Preparar la propuesta/);
  const t=await dia(arya({key:'x',iaFalla:true})); assert.match(t,/Junta/); assert.doesNotMatch(t,/Foco/);
});
test('Si el gestor no responde, Arya lo dice en lugar de inventar',async()=>{
  const p=arya({sinPortal:true}); await p.run(`manana(${MARTES})`);
  assert.match(p.enviados[0].texto,/No pude leer el gestor/);
});
test('Sin la contraseña de los horarios no corre; con ella sí',async()=>{
  const p=arya(); assert.strictEqual((await p.llamar({momento:'manana'})).status,401); assert.strictEqual(p.enviados.length,0);
  assert.strictEqual((await p.llamar({momento:'manana'},'clave')).status,200); assert.strictEqual(p.enviados.length,3);
});

test('Platicar: responde con los datos del gestor y arma el borrador para la persona correcta',async()=>{
  const p=arya({key:'x',ia:JSON.stringify({respuesta:'Va el borrador',para:'ana',mensaje:'Hola Ana, soy Arya.'}),memoria:[{texto:'Saluda corto'}]});
  const r=await p.llamar({action:'platicar',texto:'dile a Ana que registre',ahora:'2027-01-12T09:00:00-06:00'},'clave');
  assert.strictEqual(r.status,200); assert.deepStrictEqual([r.body.paraId,r.body.para,r.body.mensaje],['a','Ana López','Hola Ana, soy Arya.']);
  const enviado=JSON.stringify(p.aIA[0].messages); assert.match(enviado,/Saluda corto/); assert.match(enviado,/Pendientes|actividades/); assert.match(enviado,/dile a Ana/);
  assert.strictEqual(p.enviados.length,0);   // platicar nunca envía nada
});
test('Platicar: pide la contraseña y explica qué falta si la IA no puede',async()=>{
  assert.strictEqual((await arya({key:'x'}).llamar({action:'platicar',texto:'hola'})).status,401);
  const r=await arya().llamar({action:'platicar',texto:'hola'},'clave'); assert.match(r.body.error,/OPENAI_API_KEY/);
  const f=await arya({key:'x',iaFalla:true}).llamar({action:'platicar',texto:'hola'},'clave'); assert.match(f.body.error,/OpenAI/);
});
test('«Así me gusta» guarda el ejemplo',async()=>{
  const p=arya(); assert.strictEqual((await p.llamar({action:'recordar',texto:'Hola, corto y claro'},'clave')).status,200);
  assert.strictEqual(p.memoria[0].texto,'Hola, corto y claro');
});

test('Platicar usa la personalidad guardada en la base, sin cambiar las reglas de seguridad',async()=>{
  const p=arya({key:'x',manual:'Manual de prueba: cortesía con carácter'}); await p.llamar({action:'platicar',texto:'hola'},'clave');
  const s=p.aIA[0].messages[0].content;
  assert.match(s,/cortesía con carácter/); assert.match(s,/Tú no envías nada/);
  assert.ok(s.indexOf('Manual de prueba')<s.indexOf('Tú no envías nada'));
});

test('La clave de OpenAI se encuentra aunque el secreto tenga otras mayúsculas',async()=>{
  const p=arya({key:'x',nombreClave:'openAI_API_KEY'});
  const r=await p.llamar({action:'platicar',texto:'hola'},'clave'); assert.strictEqual(r.status,200);
});

test('Las reglas guardadas van aparte de los ejemplos, en orden, y Arya puede proponer una nueva',async()=>{
  const p=arya({key:'x',ia:JSON.stringify({respuesta:'Va',regla:'Frases cortas'}),memoria:[{texto:'REGLA: segunda'},{texto:'Hola, ejemplo que gustó'},{texto:'REGLA: primera'}]});
  const r=await p.llamar({action:'platicar',texto:'de ahora en adelante, frases cortas'},'clave');
  assert.strictEqual(r.body.regla,'Frases cortas');
  const s=p.aIA[0].messages[0].content;
  assert.match(s,/REGLAS QUE DIRECCIÓN TE HA PUESTO[^\n]*\n- primera\n- segunda/);
  assert.match(s,/le gustaron[\s\S]*ejemplo que gustó/); assert.doesNotMatch(s,/---\nREGLA/);
  assert.strictEqual(p.memoria.length,0);   // proponer no guarda
});
test('Guardar una regla la marca como regla',async()=>{
  const p=arya(); await p.llamar({action:'recordar',tipo:'regla',texto:'Frases cortas'},'clave');
  assert.strictEqual(p.memoria[0].texto,'REGLA: Frases cortas');
});

test('Al platicar, Arya también ve el día de quien le habla (Dirección), con horas y hechas',async()=>{
  const p=arya({key:'x'}); await p.llamar({action:'platicar',texto:'dame mi día',ahora:'2027-01-12T09:00:00-06:00'},'clave');
  const s=p.aIA[0].messages[0].content;
  assert.match(s,/Quien te habla es Dir Uno/);
  assert.match(s,/Dir \(3\)\n• 09:00–10:00 · Junta Acme/); assert.match(s,/Pagar renta/);
  const t=await p.run(`gestor().then(g=>textoHoyEquipo(g,"2027-01-12"))`); assert.doesNotMatch(t,/Junta Acme/);   // el aviso diario no repite su día
});

test('Al platicar, Arya ve lo que viene (60 días), por fecha, sin lo de después',async()=>{
  const extra=[{id:'f1',personId:'a',date:'2027-01-20',time:'11:00',durMin:60,name:'Expo cliente'},{id:'f2',personId:'b',date:'2027-01-15',name:'Entrega'},{id:'f3',personId:'a',date:'2027-06-01',name:'Muy lejos'}];
  const p=arya({key:'x',extra}); await p.llamar({action:'platicar',texto:'qué viene',ahora:'2027-01-12T09:00:00-06:00'},'clave');
  const s=p.aIA[0].messages[0].content;
  assert.match(s,/LO QUE VIENE[^\n]*sábado 13 mar/);
  assert.match(s,/viernes 15 ene\n  Beto: Entrega · Acme\nmiércoles 20 ene\n  Ana: 11:00–12:00 · Expo cliente · Acme/);
  assert.doesNotMatch(s.slice(s.indexOf('LO QUE VIENE')),/Muy lejos/);
});

test('/equipo devuelve el reporte de ayer tal cual, sin IA, y pregunta a quién avisar',async()=>{
  const p=arya({key:'x'}); const r=await p.llamar({action:'platicar',texto:' /Equipo ',ahora:'2027-01-12T09:00:00-06:00'},'clave');
  assert.match(r.body.respuesta,/Equipo — ayer lunes 11 ene[\s\S]*Alertas[\s\S]*¿A quién le mando mensaje/);
  assert.strictEqual(p.aIA.length,0);
});

test('/midia y /mañana devuelven el brief de Dirección de hoy y de mañana',async()=>{
  const p=arya({key:'x'}); const pide=texto=>p.llamar({action:'platicar',texto,ahora:'2027-01-12T09:00:00-06:00'},'clave');
  assert.match((await pide('/midia')).body.respuesta,/Tu día — martes 12 ene[\s\S]*Junta Acme/);
  for(const c of ['/mañana','/Manana']) assert.match((await pide(c)).body.respuesta,/Tu día de mañana — miércoles 13 ene/);
});

test('Al platicar, Arya ve entregas vencidas, de hoy y próximas, sin lo hecho ni proyectos cerrados',async()=>{
  const t=(id,name,due,o={})=>({id,proyecto_id:'p',name,due_date:due,status:'to-do',responsible_id:'a',subtasks:[],...o});
  const tareas=[t('v','Atrasada','2027-01-05'),t('h','De hoy','2027-01-12'),t('f','Próxima','2027-02-01',{status:'in-progress'}),
    t('x','Ya hecha','2027-01-05',{status:'done'}),t('y','De proyecto cerrado','2027-01-05',{proyecto_id:'viejo'})];
  const p=arya({key:'x',tareas}); await p.llamar({action:'platicar',texto:'qué vence',ahora:'2027-01-12T09:00:00-06:00'},'clave');
  const s=p.aIA[0].messages[0].content;
  assert.match(s,/ENTREGAS DE TAREAS[^\n]*: 1 vencidas, 1 vencen hoy, 1 próximas/);
  assert.match(s,/Vencidas:\n• mar 5 ene · Ana · Atrasada · Acme/); assert.match(s,/Vencen hoy:\n• mar 12 ene · Ana · De hoy/); assert.match(s,/Próximas:\n• lun 1 feb · Ana · Próxima/);
  assert.doesNotMatch(s,/Ya hecha|De proyecto cerrado/);
});

test('La función guarda y devuelve las pláticas de Dirección, en orden y solo con contraseña',async()=>{
  const p=arya({key:'x',platicas:[{id:'p2',ts:'2027-01-12T10:00:00Z',datos:{cmd:'b'}},{id:'p1',ts:'2027-01-12T09:00:00Z',datos:{cmd:'a'}}]});
  assert.strictEqual((await p.llamar({action:'platica_leer'})).status,401);
  const r=await p.llamar({action:'platica_leer'},'clave'); assert.deepStrictEqual(r.body.platicas.map(x=>x.id),['p1','p2']);
  assert.strictEqual((await p.llamar({action:'platica_guardar',id:'p3',ts:'2027-01-12T11:00:00Z',datos:{cmd:'c'}},'clave')).status,200);
  assert.deepStrictEqual([p.platicas[0].id,p.platicas[0].persona,p.platicas[0].datos.cmd],['p3','u_car','c']);
});

const AHORA='2027-01-12T09:00:00-06:00';
const entrar=async(p,uid='a',pin='111111')=>(await p.llamar({action:'entrar',uid,pin})).body.pase;
test('El equipo entra con su código; con código malo no, y tras 5 fallos se bloquea',async()=>{
  const p=arya({key:'x'}); assert.match(await entrar(p),/^a\|\d+\|[0-9a-f]{64}$/);
  assert.strictEqual((await p.llamar({action:'entrar',uid:'a',pin:'000000'})).status,401); assert.strictEqual(p.platicas.at(-1).persona,'fallo:a');
  assert.strictEqual((await arya({key:'x',fallos:5}).llamar({action:'entrar',uid:'a',pin:'111111'})).status,429);
});
test('Cada quien recibe SOLO sus datos, sin reglas ni ejemplos de Dirección',async()=>{
  const tareas=[{id:'e',proyecto_id:'p',name:'Entrega de Beto',due_date:'2027-01-05',status:'to-do',responsible_id:'b',subtasks:[{id:'b1',personId:'b',date:'2027-01-12',name:'Cosa de Beto'}]}];
  const p=arya({key:'x',tareas,memoria:[{texto:'REGLA: secreta'},{texto:'ejemplo privado'}]}); const pase=await entrar(p);
  const r=await p.llamar({action:'platicar',texto:'¿qué hace Beto?',ahora:AHORA,pase}); assert.strictEqual(r.status,200);
  const s=p.aIA[0].messages[0].content;
  assert.match(s,/Quien te habla es Ana López/); assert.match(s,/Diseño/);
  assert.doesNotMatch(s,/Cosa de Beto|Entrega de Beto|Junta Acme|Pagar renta|secreta|ejemplo privado|Equipo — ayer/);
  assert.strictEqual(p.platicas.at(-1).persona,'uso:a');
});
test('El equipo no ve el reporte, no guarda reglas ni dispara horarios, y un pase alterado no sirve',async()=>{
  const p=arya({key:'x'}); const pase=await entrar(p);
  assert.match((await p.llamar({action:'platicar',texto:'/equipo',pase})).body.respuesta,/solo para Dirección/);
  assert.strictEqual(p.aIA.length,0);
  assert.strictEqual((await p.llamar({action:'recordar',texto:'x',pase})).status,403);
  assert.strictEqual((await p.llamar({momento:'manana',pase})).status,403);
  assert.strictEqual((await p.llamar({action:'platicar',texto:'hola',pase:pase.replace('a|','b|')})).status,401);
  assert.strictEqual(p.memoria.length,0); assert.strictEqual(p.enviados.length,0);
});
test('Tope de 30 al día, avisos a Dirección y pláticas separadas por persona',async()=>{
  const lleno=arya({key:'x',usos:30}); const r=await lleno.llamar({action:'platicar',texto:'hola',pase:await entrar(lleno)});
  assert.strictEqual(r.status,429); assert.strictEqual(lleno.aIA.length,0);
  const p=arya({key:'x',platicas:[{id:'a:p1',ts:'2027-01-12T09:00:00Z',datos:{cmd:'a'}}]}); const pase=await entrar(p);
  await p.llamar({action:'avisar',texto:'llego tarde',pase});
  assert.strictEqual(p.enviados[0].para,'u_car'); assert.match(p.enviados[0].texto,/Ana me pidió avisarte[\s\S]*llego tarde/);
  await p.llamar({action:'platica_guardar',id:'p2',ts:AHORA,datos:{cmd:'b'},pase}); assert.deepStrictEqual([p.platicas.at(-1).id,p.platicas.at(-1).persona],['a:p2','a']);
  assert.deepStrictEqual((await p.llamar({action:'platica_leer',pase})).body.platicas.map(x=>x.id),['p1']);
  assert.ok(p.urls.some(u=>/arya_platica\?.*persona=eq\.a&/.test(u)));
});

const ARBOL=[
  {id:'n',proyecto_id:'p',name:'Procesos',due_date:'2027-01-05',status:'to-do',responsible_id:'a',subtasks:[
    {id:'m',name:'Mapear compras',personId:'a',date:'2027-01-13'},
    {id:'h',parentId:'m',name:'Entrevistar almacén',personId:'a',date:'2027-01-14',time:'10:00'},
    {id:'y',parentId:'m',name:'Ya quedó',personId:'a',done:true},
    {id:'o',name:'De Beto',personId:'b'}]},
  {id:'q',proyecto_id:'p',name:'Cerrada',status:'done',responsible_id:'a',subtasks:[{id:'q1',name:'vieja',personId:'a',done:true}]},
];
test('El detalle de pendientes sale exacto: tarea, subtarea y sub-subtarea, solo de esa persona',async()=>{
  const p=arya({key:'x',tareas:ARBOL,ia:JSON.stringify({respuesta:'Va completo:',detalle:{cliente:'acme',persona:'Ana'}})});
  const r=(await p.llamar({action:'platicar',texto:'santo y seña de Ana en Acme',ahora:'2027-01-12T09:00:00-06:00'},'clave')).body.respuesta;
  assert.match(r,/^Va completo:\n\n📋 Pendientes de Ana en Acme/);
  assert.match(r,/▪️ Procesos · vence mar 5 ene ⚠️ vencida\n\u00a0+– Mapear compras · mié 13 ene\n\u00a0+· Entrevistar almacén · jue 14 ene 10:00/);
  assert.doesNotMatch(r,/Ya quedó|De Beto|Cerrada|vieja/);
  assert.match(p.aIA[0].messages[0].content,/"detalle"/);
});
test('Alguien del equipo solo puede sacar su propio detalle',async()=>{
  const p=arya({key:'x',tareas:ARBOL,ia:JSON.stringify({respuesta:'Va:',detalle:{cliente:'Acme',persona:'Beto'}})}); const pase=await entrar(p);
  const r=(await p.llamar({action:'platicar',texto:'detalle de Beto',pase})).body.respuesta;
  assert.match(r,/Mapear compras/); assert.doesNotMatch(r,/De Beto/);
});

const PROP=(o={})=>JSON.stringify({respuesta:'Propongo:',subtareas:{cliente:'Acme',tarea:'procesos',items:[{nombre:'Definir perfil',persona:'Beto',fecha:'2027-01-20'},{nombre:'Validar',madre:'mapear compras'},{nombre:'Nueva madre'},{nombre:'Su hija',madre:'Nueva madre',persona:'Nadie'}]},...o});
test('Arya propone subtareas resueltas contra el gestor, sin escribir nada',async()=>{
  const p=arya({key:'x',tareas:ARBOL,ia:PROP()}); const r=(await p.llamar({action:'platicar',texto:'propón',ahora:AHORA},'clave')).body;
  assert.strictEqual(r.subtareas.tareaId,'n'); const i=r.subtareas.items;
  assert.deepStrictEqual([i[0].personaId,i[0].fecha,i[1].madreId,i[3].madreNueva,i[3].personaId],['b','2027-01-20','m',2,'']);
  assert.match(p.aIA[0].messages[0].content,/Acme · Procesos/);
});
test('Solo Dirección y el PM del proyecto pueden proponer; el resto del equipo no',async()=>{
  const pms=[{id:'p',cliente_id:'k',pm_ids:['c'],name:'Proy'}];
  const otro=arya({key:'x',tareas:ARBOL,proyectos:pms,ia:PROP()}); const a=(await otro.llamar({action:'platicar',texto:'propón',pase:await entrar(otro)})).body;
  assert.strictEqual(a.subtareas,null); assert.doesNotMatch(otro.aIA[0].messages[0].content,/"subtareas"/);
  const pm=arya({key:'x',tareas:ARBOL,proyectos:pms,ia:PROP()}); const c=(await pm.llamar({action:'platicar',texto:'propón',pase:await entrar(pm,'c','333333')})).body;
  assert.strictEqual(c.subtareas.tareaId,'n'); assert.match(pm.aIA[0].messages[0].content,/"subtareas"/);
});

const HORAS=[{id:'w',proyecto_id:'p',name:'Campaña',status:'to-do',subtasks:[
  {id:'w1',name:'Diseñar',personId:'a',date:'2027-01-12',durMin:60,timeSpent:50,done:true},
  {id:'w2',name:'Publicar',personId:'a',date:'2027-01-12',durMin:30,done:true},
  {id:'w3',name:'Revisar',personId:'b',date:'2027-01-05',durMin:60,timeSpent:90,done:true}]}];
const tiempos=async(q,o={})=>{ const p=arya({key:'x',tareas:HORAS,ia:JSON.stringify({respuesta:'Va:',tiempos:q}),...o}); const pase=o.como?await entrar(p):null;
  return (await p.llamar({action:'platicar',texto:'tiempos',ahora:AHORA,...(pase?{pase}:{})},pase?null:'clave')).body.respuesta; };
test('Los tiempos salen calculados: por persona en un día, con las hechas sin capturar',async()=>{
  const r=await tiempos({persona:'Ana',desde:'2027-01-12',hasta:'2027-01-12',por:'actividad'});
  assert.match(r,/⏱️ Tiempos · Ana · mar 12 ene\nTotal: 50 min registrados · 120 agendados · 2\/3 hechas\n⚠️ 1 hecha sin tiempo capturado/);
  assert.match(r,/• mar 12 ene · Ana · Diseñar · Acme — 50 de 60 min ✓/); assert.match(r,/Publicar · Acme — sin tiempo \(30 agendados\) ✓/);
});
test('Tiempos agrupados por persona, por tarea y filtrados por cliente en el mes',async()=>{
  const r=await tiempos({cliente:'acme',tarea:'campaña',por:'persona'});
  assert.match(r,/Tiempos · acme · campaña · del vie 1 ene al mar 12 ene\nTotal: 2 h 20 min/); assert.match(r,/• Beto — 1 h 30 min · 60 agendados · 1\/1\n• Ana — 50 min · 90 agendados · 2\/2/);
  assert.match(await tiempos({por:'tarea'}),/• Campaña · Acme — 2 h 20 min/);
});
test('Alguien del equipo solo ve sus propios tiempos',async()=>{
  const r=await tiempos({persona:'Beto',por:'persona'},{como:true}); assert.match(r,/• Ana/); assert.doesNotMatch(r,/Beto/);
});

test('el mensaje de la noche dice quién entró hoy y desde dónde',async()=>{
  const p=arya({jornadas:[{persona_id:'u_car',entrada:'2027-01-12T15:05:00+00:00',lat:19.4,lng:-99.1}],
    docs:[{coleccion:'solicitud',id:'r1',data:{tipo:'Home office',pid:'u_car',fecha:'2027-01-12',motivo:'Cuido a mi mamá',fuera:{dist:4000}}}]});
  await p.run(`noche(${MARTES})`);
  const t=JSON.stringify(p.enviados);
  assert.ok(/Entradas de hoy/.test(t),t); assert.ok(/09:05/.test(t)); assert.ok(/fuera de su domicilio/.test(t));
  assert.ok(/Cuido a mi mamá/.test(t)); assert.ok(/maps\.google\.com\/\?q=19\.4,-99\.1/.test(t));
});
