const test=require('node:test'), assert=require('node:assert');
const {esFestivo}=require('../js/core/festivos.js');

test('festivos oficiales de México en 2027',()=>{
  const de2027=[];
  for(let d=new Date(Date.UTC(2027,0,1));d.getUTCFullYear()===2027;d.setUTCDate(d.getUTCDate()+1)){
    const f=d.toISOString().slice(0,10); if(esFestivo(f)) de2027.push(f);
  }
  assert.deepStrictEqual(de2027,['2027-01-01','2027-02-01','2027-03-15','2027-05-01','2027-09-16','2027-11-15','2027-12-25']);
});
test('el 1 de octubre solo en cambio de gobierno',()=>{
  assert.ok(esFestivo('2030-10-01')); assert.strictEqual(esFestivo('2027-10-01'),'');
});
