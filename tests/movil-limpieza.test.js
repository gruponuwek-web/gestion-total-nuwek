const test=require('node:test'), assert=require('node:assert'), fs=require('fs'), vm=require('vm'), path=require('path');
const lee=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');

/* portal falso; «hoy» es lunes 4 ene 2027 a las 10:00 */
function portal(){
  const RealDate=Date, AHORA=new RealDate(2027,0,4,10,0).getTime();
  class FakeDate extends RealDate{ constructor(...a){ super(...(a.length?a:[AHORA])); } static now(){ return AHORA; } }
  const staff=['ana','beto','cata'].map(id=>({id,name:id,perm:'staff'}));
  const campos={};
  const ctx={Date:FakeDate,store:{d:{staff}},session:{},currentUser:'ana',window:{},val:id=>campos[id]||'',
    document:{addEventListener(){},querySelectorAll:()=>[],getElementById:()=>null},
    localStorage:{getItem:()=>null,setItem(){}},setInterval(){},setTimeout(){},clearTimeout(){},confirm:()=>true,alert(){},shareToast(){},render(){},console};
  vm.createContext(ctx);
  ['js/core/festivos.js','js/gestion/limpieza.js','js/gestion/movil-limpieza.js'].forEach(f=>vm.runInContext(lee(f),ctx));
  const run=c=>vm.runInContext(c,ctx);
  run(`LZ=lzBlank(); LZ.plan={personas:['ana','beto','cata'],desde:'2027-01-04'};
    LZ.cal=[['2027-01-04','ana'],['2027-01-05','beto'],['2027-01-06','cata'],['2027-01-07','ana']].map(([f,uid])=>({f,uid,nom:uid,t:[{n:'Tirar la basura',h:false},{n:'Vasos',h:false}]}))`);
  return {run, campos, html:()=>run('mvLzHtml()'), act:a=>run(`mvLzAct(${JSON.stringify(a)})`), como:u=>{ ctx.currentUser=u; }};
}

test('Hoy: si me toca, veo «Hoy me toca» y marco mis tareas sin mover la pantalla de escritorio',()=>{
  const p=portal(); assert.match(p.html(),/Hoy me toca/); assert.match(p.html(),/data-v="tog:0"/);
  p.act('tog:0'); assert.equal(p.run('LZ.cal[0].t[0].h'),true); assert.equal(p.run('lzDia'),null); assert.match(p.html(),/50%/);
});
test('Hoy: si no me toca, digo de quién es y no puedo marcar',()=>{
  const p=portal(); p.como('beto'); assert.match(p.html(),/Hoy le toca a <b>ana<\/b>/); assert.doesNotMatch(p.html(),/data-v="tog:/);
});
test('«Te cubro» aparece solo si quien tocaba no vino, y cambia el turno',()=>{
  const p=portal(); p.como('beto'); assert.doesNotMatch(p.html(),/data-v="cubrir"/);
  p.run(`LZ.aus.push({id:'1',uid:'ana',tipo:'falta',de:'2027-01-04',a:'2027-01-04'})`); assert.match(p.html(),/data-v="cubrir"/);
  p.act('cubrir'); assert.equal(p.run('LZ.cal[0].uid'),'beto');
});
test('El botón de faltante está en las tres pestañas, aunque no sea mi turno',()=>{
  const p=portal(); p.como('cata');
  ['hoy','mis','plan'].forEach(t=>{ p.act('tab:'+t); assert.match(p.html(),/Reportar faltante/); });
});
test('Faltante: se anota con texto y categoría y se ve la lista de pendientes',()=>{
  const p=portal(); p.como('cata'); p.act('faltantes'); p.campos['mvlz-fn']='Jabón'; p.run(`lzCat='Baño'`); p.act('anotar');
  assert.equal(p.run('LZ.falt.length'),1); assert.match(p.html(),/Jabón/);
});
test('Mis turnos: solo mis fechas, en lista, con botón para pedir cambio',()=>{
  const p=portal(); p.act('tab:mis'); const h=p.html();
  assert.match(h,/7 de enero/); assert.doesNotMatch(h,/5 de enero/); assert.match(h,/data-v="cambiar:2027-01-07"/);
});
test('Pedir cambio y aceptarlo desde el celular intercambia los días',()=>{
  const p=portal(); p.act('tab:mis'); p.act('cambiar:2027-01-07'); assert.match(p.html(),/data-v="pedir:2027-01-05"/);
  p.act('pedir:2027-01-05'); assert.equal(p.run('LZ.cambios.length'),1);
  p.como('beto'); const id=p.run('LZ.cambios[0].id'); assert.match(p.html(),new RegExp('data-v="aceptar:'+id+'"'));
  p.act('aceptar:'+id); assert.equal(p.run(`lzAsig('2027-01-07').uid`),'beto'); assert.equal(p.run(`lzAsig('2027-01-05').uid`),'ana');
});
test('Plan: calendario del mes con filtro por persona',()=>{
  const p=portal(); p.act('tab:plan'); assert.match(p.html(),/Enero 2027/); assert.match(p.html(),/data-v="fil:beto"/);
  assert.doesNotMatch(p.html(),/mvlz-dim/); p.act('fil:beto'); assert.match(p.html(),/mvlz-dim/);
});
test('El botón del menú dice «Hoy te toca» con el avance',()=>{
  const p=portal(); assert.match(p.run('mvLzTile()'),/Hoy te toca · 0%/); p.como('beto'); assert.doesNotMatch(p.run('mvLzTile()'),/Hoy te toca/);
});
