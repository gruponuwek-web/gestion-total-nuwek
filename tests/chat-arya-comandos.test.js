const test=require('node:test'), assert=require('node:assert'), fs=require('fs'), path=require('path'), vm=require('vm');
const lee=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');
const chat=lee('js/gestion/chat.js');
const trozo=chat.slice(chat.indexOf('/* [ARYA · REPORTES]'), chat.indexOf('/* [/ARYA · REPORTES] */'));
const DB={personal:[{id:'u_car',name:'Dir Uno',team:'Directivo',active:true},{id:'a',name:'Ana López',team:'Marketing',active:true}],
  clientes:[{id:'k',name:'Acme'}],proyectos:[{id:'p',cliente_id:'k'}],tareas:[{id:'t',proyecto_id:'p',subtasks:[{id:'1',personId:'a',date:'HOY',time:'10:00',durMin:30,name:'Diseño'}]}]};
function chatCon(direccion){
  const hoy=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Mexico_City'}).format(new Date());
  const ctx={console,JSON,Date,Math,Intl,Response,Promise,SUPABASE_URL:'https://x.test',SUPABASE_KEY:'k',
    isDireccion:()=>direccion, chMe:()=>direccion?'u_car':'a', chEsc:s=>String(s), chRenderLog(){}, chS:{replies:[]},
    fetch:async url=>({ok:true,status:200,text:async()=>lee('supabase/functions/arya/index.ts'),
      json:async()=>url.includes('offset=0')?JSON.parse(JSON.stringify(DB[url.match(/rest\/v1\/(\w+)/)[1]]).replace('HOY',hoy)):[]})};
  vm.createContext(ctx); vm.runInContext(trozo,ctx); return ctx;
}
const correr=async(c,cmd)=>{ await vm.runInContext(`chAryaCmd('${cmd}')`,c); return c.chS.replies.at(-1).html; };

test('/midia, /ayer y /equipo salen con las reglas de Arya, sin IA',async()=>{
  const d=chatCon(true);
  assert.match(await correr(d,'/midia'),/Tu día/);
  assert.match(await correr(d,'/ayer'),/Equipo — ayer/);
  assert.match(await correr(d,'/equipo'),/Ana \(1\)<br>• 10:00–10:30 · Diseño · Acme/);
});
test('Quien no es Dirección solo ve su día',async()=>{
  const c=chatCon(false);
  assert.match(await correr(c,'/midia'),/Diseño/);
  assert.match(await correr(c,'/equipo'),/Solo Dirección/);
  assert.match(await correr(c,'/ayer'),/Solo Dirección/);
});
