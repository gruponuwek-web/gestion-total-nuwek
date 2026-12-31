const test=require('node:test'), assert=require('node:assert');
const {gateAplica,gateEstado}=require('../js/gestion/entrada-gate.js');
const eva={id:'eva',active:true,tipo:'Interno'};

test('solo Dirección, quien no checa, externos y el portal de clientes quedan fuera de la regla',()=>{
  assert.equal(gateAplica('eva',eva,false),true);
  assert.equal(gateAplica('u_car',{id:'u_car'},false),false);
  assert.equal(gateAplica('eva',eva,true),false);
  assert.equal(gateAplica('x',{id:'x',tipo:'Externo'},false),false);
  assert.equal(gateAplica('',null,false),false);
});
test('sin entrada de hoy no hay portal; con entrada sí; si no se puede consultar, se deja pasar',()=>{
  assert.equal(gateEstado({checa:'normal',entradas:[]}),'bloqueado');
  assert.equal(gateEstado({checa:null,entradas:[]}),'bloqueado');
  assert.equal(gateEstado({checa:'campo',entradas:[{entrada:'2027-01-04T15:00:00Z'}]}),'libre');
  assert.equal(gateEstado({checa:'no',entradas:[]}),'libre');
  assert.equal(gateEstado(null),'sin-dato');
});

const vm=require('node:vm'), fs=require('node:fs'), path=require('node:path');
function portal(session,{entradas=[],falla=false}={}){
  const db={entradas,falla}, nodos={}, timers=[];
  const nodo=()=>({style:{},set innerHTML(v){this.html=v;},querySelector:()=>({}),remove(){delete nodos[this.id];}});
  const q=t=>{ const o={select:()=>o,eq:()=>o,then:r=>r(db.falla?{error:{message:'sin red'}}:{data:t==='jornadas'?db.entradas:[{checa:'normal'}]})}; return o; };
  const ctx=vm.createContext({window:{},session,store:{person:id=>({id,active:true,tipo:'Interno'})},todayISO:()=>'2027-01-04',sb:{from:q},logout(){},
    document:{getElementById:id=>nodos[id]||null,createElement:nodo,body:{appendChild:n=>{nodos[n.id]=n;}},querySelector:()=>null},
    setTimeout:f=>{timers.push(f);return 1;},clearTimeout(){},encodeURIComponent});
  vm.runInContext(fs.readFileSync(path.join(__dirname,'../js/gestion/entrada-gate.js'),'utf8'),ctx);
  const espera=()=>new Promise(r=>setImmediate(r));
  return {db,sync:async()=>{vm.runInContext('gateSync()',ctx);await espera();},reloj:async()=>{const f=timers.pop();if(f)f();await espera();},tapado:()=>!!nodos['gate-entrada']};
}
test('sin entrada tapa el portal y se abre solo al checar',async()=>{
  const p=portal('eva'); await p.sync(); assert.equal(p.tapado(),true);
  p.db.entradas=[{entrada:'2027-01-04T15:00:00Z'}]; await p.reloj(); assert.equal(p.tapado(),false);
});
test('Dirección entra sin checar; si la base falla nadie se queda fuera',async()=>{
  const d=portal('u_car'); await d.sync(); assert.equal(d.tapado(),false);
  const f=portal('eva',{falla:true}); await f.sync(); assert.equal(f.tapado(),false);
});
