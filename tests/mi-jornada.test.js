const test=require('node:test'), assert=require('node:assert');
const {rjRol,rjZona,rjRecesoMin}=require('../registro-jornada/mi-jornada.js');

const emps=[{id:'c_ana',cat:{id:'ana'},jefe:null},{id:'c_beto',cat:{id:'beto'},jefe:'c_ana'},{id:'c_eva',cat:{id:'eva'},jefe:null}];

test('cada quien entra a lo que le toca',()=>{
  const rol=(yo,solo)=>rjRol(yo,emps,solo).role;
  assert.equal(rol({id:'eva',admin:true,rh:true}),'admin');
  assert.equal(rol({id:'eva',rh:true}),'rh');
  assert.equal(rol({id:'ana'}),'jefe');
  assert.equal(rol({id:'beto'}),'trabajador');
  assert.equal(rol({id:'eva',admin:true},true),'trabajador');
  assert.equal(rjRol({id:'beto'},emps).id,'c_beto');
  assert.equal(rjRol({id:'nadie'},emps).id,null);
});

/* distancia de mentira: 1 unidad de latitud = 1 metro */
const dist=(a,b)=>Math.abs(a.lat-b.lat);
const base={campo:null,ho:false,hoLocs:[{n:'Casa',lat:1000}],places:[{nombre:'Oficina Nuwek',tipo:'Oficina',lat:0,radio:50},{nombre:'Cliente',tipo:'Cliente',lat:500,radio:50}],radioHO:100};
const zona=(lat,extra)=>rjZona(lat==null?null:{lat,lng:0},Object.assign({},base,extra),dist);

test('sin ubicación del celular no se puede checar',()=>{
  assert.equal(zona(null).ok,false); assert.equal(zona(null,{campo:'Obra'}).ok,false);
});
test('en oficina solo dentro del radio; una geocerca de cliente no cuenta como oficina',()=>{
  assert.deepStrictEqual([zona(30).ok,zona(30).lugar,zona(30).dist],[true,'Oficina Nuwek',30]);
  assert.equal(zona(80).ok,false); assert.equal(zona(500).ok,false);
});
test('en home office solo desde una ubicación registrada',()=>{
  assert.equal(zona(1040,{ho:true}).lugar,'Home office · Casa'); assert.equal(zona(10,{ho:true}).ok,false);
  assert.equal(zona(10,{ho:true,hoLocs:[]}).ok,false);
});
test('en campo se checa desde donde esté y se guarda la posición',()=>{
  const z=zona(9999,{campo:'Obra'});
  assert.deepStrictEqual([z.ok,z.lugar,z.gps],[true,'Campo · Obra','9999.00000, 0.00000']);
});
test('minutos de receso del día',()=>{
  assert.equal(rjRecesoMin([{ini:new Date(2027,0,4,11,0),fin:new Date(2027,0,4,11,25)},{ini:new Date(2027,0,4,16,0)}]),25);
});

test('el diseño del celular no esconde la capa de Jornadas',()=>{
  const fs=require('node:fs'), css=fs.readFileSync(__dirname+'/../css/estilos.css','utf8');
  const regla=css.split('\n').find(l=>l.startsWith('body.mv-on>*:not(')&&l.includes('display:none'));
  assert.ok(regla.includes(':not(#mv-jr)'));
});
