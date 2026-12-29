const test=require('node:test'), assert=require('node:assert'), fs=require('fs'), vm=require('vm'), path=require('path');
const src=fs.readFileSync(path.join(__dirname,'../js/gestion/limpieza.js'),'utf8');

/* carga el módulo con un portal falso; «hoy» es lunes 4 ene 2027 a las 10:00 */
function portal(){
  const RealDate=Date, AHORA=new RealDate(2027,0,4,10,0).getTime();
  class FakeDate extends RealDate{ constructor(...a){ super(...(a.length?a:[AHORA])); } static now(){ return AHORA; } }
  const staff=['ana','beto','cata'].map(id=>({id,name:id,perm:'staff'})).concat({id:'jefa',name:'jefa',perm:'gerencia'});
  const ctx={Date:FakeDate,store:{d:{staff}},session:{},currentUser:'jefa',window:{},document:{addEventListener(){},querySelectorAll:()=>[],getElementById:()=>null},
    localStorage:{getItem:()=>null,setItem(){}},setInterval(){},setTimeout(){},clearTimeout(){},confirm:()=>true,alert(){},shareToast(){},render(){},console};
  vm.createContext(ctx); vm.runInContext(src,ctx);
  const run=c=>vm.runInContext(c,ctx);
  run(`LZ=lzBlank(); LZ.plan={personas:['ana','beto','cata'],desde:'2027-01-04'};
    LZ.cal=[['2027-01-04','ana'],['2027-01-05','beto'],['2027-01-06','cata']].map(([f,uid])=>({f,uid,nom:uid,t:[{n:'x',h:false}]}))`);
  return {run, quien:()=>run(`LZ.cal.map(a=>a.uid).join()`), como:u=>{ ctx.currentUser=u; }};
}
const aus=(tipo,uid,f)=>`LZ.aus.push({id:'1',uid:'${uid}',tipo:'${tipo}',de:'${f}',a:'${f}'});`;

test('home office mueve el turno al siguiente disponible y no descuenta cambios',()=>{
  const p=portal(); p.run(aus('ho','beto','2027-01-05')+'lzAjustar()');
  assert.equal(p.quien(),'ana,cata,beto'); assert.equal(p.run(`lzRestantes('beto')`),2);
});
test('con «Respetar HO» apagado el turno no se mueve, pero vacaciones sí',()=>{
  const p=portal(); p.run('LZ.respetarHO=false;'+aus('ho','beto','2027-01-05')+'lzAjustar()');
  assert.equal(p.quien(),'ana,beto,cata');
  p.run(aus('vac','beto','2027-01-05')+'lzAjustar()'); assert.equal(p.quien(),'ana,cata,beto');
});
test('«Te cubro»: quien cubre gana 1, quien faltó pierde 1 y toma su turno',()=>{
  const p=portal(); p.run(aus('falta','ana','2027-01-04')); p.como('beto'); p.run(`lzCubrir('2027-01-04')`);
  assert.equal(p.quien(),'beto,ana,cata'); assert.equal(p.run(`lzRestantes('beto')`),3); assert.equal(p.run(`lzRestantes('ana')`),1);
});
test('«Te cubro» a alguien sin cambios: nadie gana ni pierde y no baja de 0',()=>{
  const p=portal(); p.run(`LZ.reglas={maxCambios:0}; lzAplicarReglas();`+aus('falta','ana','2027-01-04')); p.como('cata'); p.run(`lzCubrir('2027-01-04')`);
  assert.equal(p.quien(),'cata,beto,ana'); assert.equal(p.run(`lzRestantes('cata')`),0); assert.equal(p.run(`lzRestantes('ana')`),0);
});
test('sin falta registrada no hay «Te cubro»',()=>{
  const p=portal(); p.como('beto'); p.run(`lzCubrir('2027-01-04')`); assert.equal(p.quien(),'ana,beto,cata');
});

test('lee de Jornadas el home office y las vacaciones aprobadas y mueve el turno',()=>{
  const p=portal();
  p.run(`lzAusDeJornadas([{id:'h',persona_id:'beto',tipo:'home',desde:'2027-01-05',hasta:'2027-01-05',estado:'aprobada'},
    {id:'v',persona_id:'cata',tipo:'vacaciones',desde:'2027-02-01',hasta:'2027-02-05',estado:'pedida'}]); lzAjustar()`);
  assert.equal(p.quien(),'ana,cata,beto');
  assert.equal(p.run(`lzAus('cata','2027-02-02','vac')`),false);
});
test('si no se puede leer Jornadas, se conserva lo que había',()=>{
  const p=portal(); p.run(aus('ho','beto','2027-01-05')+'lzAusDeJornadas(null)');
  assert.equal(p.run(`lzAus('beto','2027-01-05','ho')`),true);
});
