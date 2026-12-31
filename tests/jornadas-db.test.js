const test=require('node:test');
const assert=require('node:assert');
const {rjdbFilas,rjdbCambios,rjdbLeer,rjdbBase,rjdbRevivir}=require('../registro-jornada/db-equipo.js');

const base=()=>({
  turnos:[{id:'t1',nombre:'Oficina',tipo:'Diurno',zona:'x',dias:{L:{ent:'09:00'}}}],
  personas:[{pid:'u1',jefePid:null,checa:'normal',turno:'t1',recesoOn:true,receso:30}],
  vacaciones:[],ho:{u1:[]},reglas:{tol:10},docs:[]
});
const cambios=(antes,ahora,enBase=['t1'])=>rjdbCambios(rjdbFilas(antes),rjdbFilas(ahora),new Set(enBase));

test('sin cambios no se escribe nada',()=>{
  assert.deepStrictEqual(cambios(base(),base()),[]);
});

test('solo se escribe la persona que cambió',()=>{
  const a=base(); a.personas.push({pid:'u2',jefePid:null,checa:'normal',turno:'t1',recesoOn:true,receso:30});
  const b=JSON.parse(JSON.stringify(a)); b.personas[1].jefePid='u1';
  const c=cambios(a,b);
  assert.strictEqual(c.length,1);
  assert.strictEqual(c[0].tabla,'jornada_persona');
  assert.deepStrictEqual(c[0].upsert.map(r=>[r.persona_id,r.jefe_id]),[['u2','u1']]);
});

test('guardar a una persona crea antes su turno si la base no lo tiene',()=>{
  const b=base(); b.personas[0].checa='campo';
  const c=cambios(base(),b,[]);
  assert.deepStrictEqual(c.map(x=>x.tabla),['jornada_turnos','jornada_persona']);
  assert.strictEqual(c[0].upsert[0].id,'t1');
});

test('home office: agrega un día y quita otro',()=>{
  const a=base(); a.ho.u1=['2027-01-04'];
  const b=base(); b.ho.u1=['2027-01-05'];
  const [c]=cambios(a,b);
  assert.strictEqual(c.tabla,'jornada_ausencias');
  assert.deepStrictEqual(c.upsert.map(r=>[r.tipo,r.desde,r.hasta]),[['home','2027-01-05','2027-01-05']]);
  assert.deepStrictEqual(c.borrar,['ho_u1_2027-01-04']);
});

test('vacaciones conservan en qué paso van',()=>{
  const b=base(); b.vacaciones=[{id:'v1',pid:'u1',fecha:'2027-02-01',fin:'2027-02-05',stage:'rh',motivo:'Viaje'}];
  const [c]=cambios(base(),b);
  assert.deepStrictEqual([c.upsert[0].estado,c.upsert[0].etapa],['pedida','rh']);
  const l=rjdbLeer({jornada_ausencias:c.upsert});
  assert.deepStrictEqual(l.vacaciones,[{id:'v1',pid:'u1',fecha:'2027-02-01',fin:'2027-02-05',stage:'rh',motivo:'Viaje'}]);
});

test('lo leído de la base se entiende igual que en pantalla',()=>{
  const l=rjdbLeer({
    jornada_persona:[{persona_id:'u1',jefe_id:'u2',checa:'campo',turno_id:'t1',receso_on:false,receso_min:15}],
    jornada_ausencias:[{id:'h',persona_id:'u1',tipo:'home',desde:'2027-01-30',hasta:'2027-02-01',estado:'aprobada'}],
    jornada_reglas:[{id:'global',data:{tol:5}}]
  });
  assert.deepStrictEqual(l.personas.u1,{jefePid:'u2',checa:'campo',turno:'t1',recesoOn:false,receso:15});
  assert.deepStrictEqual(l.ho.u1,['2027-01-30','2027-01-31','2027-02-01']);
  assert.deepStrictEqual(l.reglas,{tol:5});
});

const doc=(col,id,data)=>({col,id,pid:null,data});

test('un documento nuevo se sube y uno quitado se borra',()=>{
  const a=base(); a.docs=[doc('campo','c1',{lugar:'A'})];
  const b=base(); b.docs=[doc('campo','c2',{lugar:'B'})];
  const [c]=cambios(a,b);
  assert.strictEqual(c.tabla,'jornada_docs');
  assert.deepStrictEqual(c.upsert.map(r=>[r.coleccion,r.id,r.data.lugar]),[['campo','c2','B']]);
  assert.deepStrictEqual(c.borrar,['campo|c1']);
});

test('lo que solo estaba en este navegador se sube al cargar; lo ajeno no se borra',()=>{
  const x=base(); x.docs=[doc('domicilio','u1',[{n:'Casa'}]),doc('config','cfg',{a:1})];
  const enBase=base(); enBase.docs=[doc('config','cfg',{a:1}),doc('campo','de-otro',{})];
  const antes=rjdbBase(rjdbFilas(x),rjdbFilas(enBase));
  const c=rjdbCambios(antes,rjdbFilas(x),new Set(['t1']));
  assert.strictEqual(c.length,1);
  assert.deepStrictEqual(c[0].upsert.map(r=>r.coleccion),['domicilio']);
  assert.deepStrictEqual(c[0].borrar,[]);
});

test('las fechas vuelven como fecha',()=>{
  const v=rjdbRevivir({ts:'2026-12-29T15:00:00.000Z',hist:[{t:'2026-12-29T15:00:00.000Z'}],dia:'2026-12-29'});
  assert.ok(v.ts instanceof Date && v.hist[0].t instanceof Date);
  assert.strictEqual(v.dia,'2026-12-29');
});

test('«No vino» se guarda y se vuelve a leer',()=>{
  const b=base(); b.faltas={u1:['2027-01-04']};
  const [c]=cambios(base(),b);
  assert.deepStrictEqual(c.upsert.map(r=>[r.id,r.tipo,r.desde]),[['falta_u1_2027-01-04','falta','2027-01-04']]);
  assert.deepStrictEqual(rjdbLeer({jornada_ausencias:c.upsert}).faltas,{u1:['2027-01-04']});
});

test('un día dado se guarda como permiso y regresa marcado como dado, no como vacaciones',()=>{
  const b=base(); b.vacaciones=[{id:'r1',pid:'u1',fecha:'2027-01-08',fin:'2027-01-08',stage:'aprobada',motivo:'Día dado',dado:true}];
  const r=[...rjdbFilas(b).jornada_ausencias.values()][0];
  assert.strictEqual(r.tipo,'permiso');
  assert.strictEqual(rjdbLeer({jornada_ausencias:[r]}).vacaciones[0].dado,true);
  const v=rjdbLeer({jornada_ausencias:[Object.assign({},r,{tipo:'vacaciones'})]}).vacaciones[0];
  assert.ok(!v.dado);
});
