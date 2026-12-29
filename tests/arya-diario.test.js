const test=require('node:test'), assert=require('node:assert'), fs=require('fs'), path=require('path'), vm=require('vm');
const src=fs.readFileSync(path.join(__dirname,'../apps-script/arya/Arya.gs'),'utf8');

const DB={
  personal:[{id:'u_car',name:'Dir Uno',team:'Directivo',active:true},{id:'a',name:'Ana López',team:'Marketing',active:true},{id:'b',name:'Beto Ruiz',team:'Marketing',active:true},{id:'c',name:'Cleo Paz',team:'Consulting',active:true},{id:'z',name:'Baja Vieja',team:'Marketing',active:false}],
  clientes:[{id:'k',name:'Acme'}], proyectos:[{id:'p',cliente_id:'k'}],
  tareas:[{id:'t',proyecto_id:'p',subtasks:[
    {id:'1',personId:'a',date:'2027-01-11',done:true,durMin:60,timeSpent:45},
    {id:'2',personId:'a',date:'2027-01-11',done:false,durMin:30,timeSpent:0},
    {id:'3',personId:'b',date:'2027-01-11',done:true,durMin:60,timeSpent:0},
    {id:'4',personId:'b',date:'2027-01-11',done:true,durMin:60,timeSpent:999,unida:true},
    {id:'5',personId:'a',date:'2027-01-10',done:true,durMin:60,timeSpent:500}]}],
};
function arya(o={}){
  const enviados=[], events=o.events||[];
  const ev=(t,i,f,x={})=>({getTitle:()=>t,getStartTime:()=>new Date(i),getEndTime:()=>new Date(f),getLocation:()=>x.lugar||'',isAllDayEvent:()=>!!x.todo});
  const ctx={console,JSON,Date,Math,
    Utilities:{formatDate:(d,tz,f)=>{const p=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:tz,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(d).map(x=>[x.type,x.value]));return f==='HH:mm'?p.hour+':'+p.minute:p.year+'-'+p.month+'-'+p.day},getUuid:()=>'uuid'+enviados.length},
    PropertiesService:{getScriptProperties:()=>({getProperty:k=>k==='OPENAI_API_KEY'?o.key||null:null})},
    CalendarApp:{getAllCalendars:()=>[{isSelected:()=>true,isHidden:()=>false,getEvents:(i,f)=>events.map(e=>ev(...e)).filter(e=>e.getStartTime()<f&&e.getEndTime()>i)}]},
    UrlFetchApp:{fetch:(url,opt={})=>{
      const res=(c,b)=>({getResponseCode:()=>c,getContentText:()=>JSON.stringify(b)});
      if(url.includes('openai')) return o.iaFalla?res(500,{}):res(200,{choices:[{message:{content:'Preparar la propuesta'}}]});
      if(url.includes('chat_mensajes')){ enviados.push(JSON.parse(opt.payload)); return res(201,{}); }
      if(o.sinPortal) return res(500,{message:'caído'});
      return res(200,url.includes('offset=0')?DB[url.match(/rest\/v1\/(\w+)/)[1]]:[]);
    }}};
  vm.createContext(ctx); vm.runInContext(src,ctx);
  return {ctx,enviados,run:s=>vm.runInContext(s,ctx)};
}
const MARTES='new Date("2027-01-12T05:50:00-06:00")';

test('El reporte de ayer sale por área con jornada de 450 min y las alertas',()=>{
  const t=arya().run(`textoEquipo(${MARTES})`);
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
test('El brief lista la agenda, pendientes, huecos y empalmes; no inventa nada',()=>{
  const events=[['Junta Acme','2027-01-12T09:00:00-06:00','2027-01-12T10:00:00-06:00',{lugar:'Oficina'}],['Llamada','2027-01-12T09:30:00-06:00','2027-01-12T10:30:00-06:00'],['Pagar renta','2027-01-12T00:00:00-06:00','2027-01-13T00:00:00-06:00',{todo:true}]];
  const t=arya({events}).run(`textoAgenda("2027-01-12",false)`);
  assert.match(t,/09:00–10:00 · Junta Acme · Oficina/);
  assert.match(t,/Pendientes del día:\n• Pagar renta/);
  assert.match(t,/Huecos libres: 08:00–09:00, 10:30–19:00/);
  assert.match(t,/Empalme: Junta Acme y Llamada/);
  assert.match(arya().run(`textoAgenda("2027-01-12",false)`),/Sin eventos/);
});
test('En la mañana manda dos mensajes de Arya solo a Dirección, y en la noche uno',()=>{
  const p=arya(); p.run(`manana(${MARTES})`); p.run(`noche(${MARTES})`);
  assert.strictEqual(p.enviados.length,3);
  assert.deepStrictEqual(p.enviados.map(m=>m.de+'>'+m.para),['arya>u_car','arya>u_car','arya>u_car']);
  assert.match(p.enviados[2].texto,/Brief de mañana — miércoles 13 ene/);
});
test('Con clave agrega el foco de la IA; si la IA falla, el mensaje sale igual',()=>{
  const events=[['Junta','2027-01-12T09:00:00-06:00','2027-01-12T10:00:00-06:00']];
  assert.match(arya({events,key:'x'}).run(`textoAgenda("2027-01-12",false)`),/Foco del día: Preparar la propuesta/);
  const t=arya({events,key:'x',iaFalla:true}).run(`textoAgenda("2027-01-12",false)`);
  assert.match(t,/Junta/); assert.doesNotMatch(t,/Foco/);
});
test('Si el portal no responde, Arya lo dice en lugar de inventar',()=>{
  const p=arya({sinPortal:true}); p.run(`manana(${MARTES})`);
  assert.match(p.enviados[1].texto,/No pude generar el reporte/);
});
