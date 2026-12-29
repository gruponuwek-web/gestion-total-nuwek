const test=require('node:test'), assert=require('node:assert'), fs=require('fs'), path=require('path'), vm=require('vm');
const src=fs.readFileSync(path.join(__dirname,'../supabase/functions/arya/index.ts'),'utf8');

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
  const enviados=[], guardado=[], events=o.events||[];
  const env={SUPABASE_URL:'https://x.test',SUPABASE_SERVICE_ROLE_KEY:'srv',ARYA_KEY:'clave',ARYA_EMAIL:'dir@ejemplo.test',OPENAI_API_KEY:o.key||'',GOOGLE_CLIENT_SECRET:'s'};
  const res=(c,b)=>({ok:c<300,status:c,json:async()=>b,text:async()=>JSON.stringify(b)});
  const g=e=>{const [t,i,f,x={}]=e;return {summary:t,location:x.lugar,start:x.todo?{date:i.slice(0,10)}:{dateTime:i},end:x.todo?{date:f.slice(0,10)}:{dateTime:f}}};
  let handler;
  const ctx={console,JSON,Date,Math,Intl,URLSearchParams,encodeURIComponent,Response,
    Deno:{env:{get:k=>env[k]},serve:f=>{handler=f}},
    fetch:async(url,opt={})=>{
      if(url.includes('openai')) return o.iaFalla?res(500,{}):res(200,{choices:[{message:{content:'Preparar la propuesta'}}]});
      if(url.includes('oauth2.googleapis')) return res(200,{access_token:'a',refresh_token:'r'});
      if(url.includes('calendarList')) return res(200,{items:[{id:'c1',selected:true}]});
      if(url.includes('/events?')){const q=new URL(url).searchParams;return res(200,{items:events.filter(e=>new Date(e[1])<new Date(q.get('timeMax'))&&new Date(e[2])>new Date(q.get('timeMin'))).map(g)})}
      if(url.endsWith('calendars/primary')) return res(200,{id:o.otroCorreo?'otro@ejemplo.test':'dir@ejemplo.test'});
      if(url.includes('arya_google')){ if(opt.method!=='GET'){guardado.push(JSON.parse(opt.body));return res(201,null)} return res(200,o.sinCalendario?[]:[{refresh_token:'r'}]); }
      if(url.includes('chat_mensajes')){ enviados.push(JSON.parse(opt.body)); return res(201,null); }
      if(o.sinPortal) return res(500,{message:'caído'});
      return res(200,url.includes('offset=0')?DB[url.match(/rest\/v1\/(\w+)/)[1]]:[]);
    }};
  vm.createContext(ctx); vm.runInContext(src,ctx);
  const llamar=async(body,key)=>{const r=await handler({method:'POST',json:async()=>body,headers:{get:()=>key||null}});return {status:r.status,body:await r.json()}};
  return {enviados,guardado,llamar,run:x=>vm.runInContext(x,ctx)};
}
const MARTES='new Date("2027-01-12T05:50:00-06:00")';

test('El reporte de ayer sale por área con jornada de 450 min y las alertas',async()=>{
  const t=await arya().run(`textoEquipo(${MARTES})`);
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
test('El brief lista la agenda, pendientes, huecos y empalmes; no inventa nada',async()=>{
  const events=[['Junta Acme','2027-01-12T09:00:00-06:00','2027-01-12T10:00:00-06:00',{lugar:'Oficina'}],['Llamada','2027-01-12T09:30:00-06:00','2027-01-12T10:30:00-06:00'],['Pagar renta','2027-01-12T00:00:00-06:00','2027-01-13T00:00:00-06:00',{todo:true}]];
  const t=await arya({events}).run(`textoAgenda("2027-01-12",false)`);
  assert.match(t,/09:00–10:00 · Junta Acme · Oficina/);
  assert.match(t,/Pendientes del día:\n• Pagar renta/);
  assert.match(t,/Huecos libres: 08:00–09:00, 10:30–19:00/);
  assert.match(t,/Empalme: Junta Acme y Llamada/);
  assert.match(await arya().run(`textoAgenda("2027-01-12",false)`),/Sin eventos/);
});
test('En la mañana manda dos mensajes de Arya solo a Dirección, y en la noche uno',async()=>{
  const p=arya(); await p.run(`manana(${MARTES})`); await p.run(`noche(${MARTES})`);
  assert.strictEqual(p.enviados.length,3);
  assert.deepStrictEqual(p.enviados.map(m=>m.de+'>'+m.para),['arya>u_car','arya>u_car','arya>u_car']);
  assert.match(p.enviados[2].texto,/Brief de mañana — miércoles 13 ene/);
});
test('Con clave agrega el foco de la IA; si la IA falla, el mensaje sale igual',async()=>{
  const events=[['Junta','2027-01-12T09:00:00-06:00','2027-01-12T10:00:00-06:00']];
  assert.match(await arya({events,key:'x'}).run(`textoAgenda("2027-01-12",false)`),/Foco del día: Preparar la propuesta/);
  const t=await arya({events,key:'x',iaFalla:true}).run(`textoAgenda("2027-01-12",false)`);
  assert.match(t,/Junta/); assert.doesNotMatch(t,/Foco/);
});
test('Si el portal no responde, Arya lo dice en lugar de inventar',async()=>{
  const p=arya({sinPortal:true}); await p.run(`manana(${MARTES})`);
  assert.match(p.enviados[1].texto,/No pude generar el reporte/);
});
test('Sin la contraseña de los horarios no corre; con ella sí',async()=>{
  const p=arya(); assert.strictEqual((await p.llamar({momento:'manana'})).status,401); assert.strictEqual(p.enviados.length,0);
  assert.strictEqual((await p.llamar({momento:'manana'},'clave')).status,200); assert.strictEqual(p.enviados.length,2);
});
test('Solo se puede conectar el calendario de Dirección, y si falta, Arya lo dice',async()=>{
  const malo=arya({otroCorreo:true}); assert.strictEqual((await malo.llamar({action:'conectar',code:'c'})).status,403); assert.strictEqual(malo.guardado.length,0);
  const bueno=arya(); assert.strictEqual((await bueno.llamar({action:'conectar',code:'c'})).status,200); assert.strictEqual(bueno.guardado[0].id,'u_car');
  const sin=arya({sinCalendario:true}); await sin.run(`noche(${MARTES})`); assert.match(sin.enviados[0].texto,/falta conectar tu calendario/);
});
