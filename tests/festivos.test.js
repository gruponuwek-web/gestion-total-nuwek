const test=require('node:test'), assert=require('node:assert');
const {esFestivo,diaFestivo,medioDia,festivosCargar,festivosFilas,festivosDeFilas,cuentaVacacion,esDeLey}=require('../js/core/festivos.js');

test('festivos oficiales de México en 2027',()=>{
  const de2027=[];
  for(let d=new Date(Date.UTC(2027,0,1));d.getUTCFullYear()===2027;d.setUTCDate(d.getUTCDate()+1)){
    const f=d.toISOString().slice(0,10); if(esFestivo(f)) de2027.push(f);
  }
  assert.deepStrictEqual(de2027,['2027-01-01','2027-02-01','2027-03-15','2027-05-01','2027-09-16','2027-11-15','2027-12-24','2027-12-25','2027-12-31']);
});
test('el 1 de octubre solo en cambio de gobierno',()=>{
  assert.ok(esFestivo('2030-10-01')); assert.strictEqual(esFestivo('2027-10-01'),'');
});

test('se pueden agregar, hacer medio día, quitar y recorrer',()=>{
  festivosCargar({'2027-04-02':{t:'libre',n:'Viernes Santo'},'2027-12-24':{t:'medio',n:'Nochebuena',sal:'13:00'},'2027-12-31':{t:'normal'}});
  assert.strictEqual(esFestivo('2027-04-02'),'Viernes Santo');
  assert.strictEqual(esFestivo('2027-12-24'),''); assert.strictEqual(medioDia('2027-12-24'),'13:00');
  assert.strictEqual(diaFestivo('2027-12-31'),null);
  festivosCargar({});
});
test('lo que se edita en la lista se guarda solo como diferencia',()=>{
  const filas=festivosFilas('2027-09-01','2027-09-30');
  assert.deepStrictEqual(filas,[{orig:'2027-09-16',f:'2027-09-16',n:'Independencia',t:'libre',sal:''}]);
  assert.deepStrictEqual(festivosDeFilas({},filas,'2027-09-01','2027-09-30'),{});
  filas[0].f='2027-09-17';
  filas.push({orig:null,f:'2027-09-15',n:'Grito',t:'medio',sal:'14:00'});
  const x=festivosDeFilas({'2027-04-02':{t:'libre',n:'Viernes Santo'}},filas,'2027-09-01','2027-09-30');
  assert.deepStrictEqual(Object.keys(x).sort(),['2027-04-02','2027-09-15','2027-09-16','2027-09-17']);
  festivosCargar(x);
  assert.strictEqual(esFestivo('2027-09-16'),''); assert.strictEqual(esFestivo('2027-09-17'),'Independencia');
  assert.deepStrictEqual(festivosDeFilas(x,festivosFilas('2027-09-01','2027-09-30'),'2027-09-01','2027-09-30'),x);
  festivosCargar({});
});

test('en vacaciones el medio día cuenta completo y el día libre no cuenta',()=>{
  festivosCargar({'2027-04-01':{t:'medio',n:'Jueves Santo',sal:'13:00'},'2027-04-02':{t:'libre',n:'Viernes Santo'}});
  assert.deepStrictEqual(['2027-03-31','2027-04-01','2027-04-02'].map(cuentaVacacion),[1,1,0]);
  festivosCargar({});
});

test('de ley son solo los de la LFT; Nochebuena y fin de año los regala la empresa',()=>{
  assert.deepStrictEqual(['2027-09-16','2027-12-25','2027-12-24','2027-12-31','2027-04-02'].map(esDeLey),[true,true,false,false,false]);
});
