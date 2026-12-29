const test=require('node:test');
const assert=require('node:assert');
const {rjdbFilas,rjdbCambios,rjdbLeer}=require('../registro-jornada/db-equipo.js');

const base=()=>({
  turnos:[{id:'t1',nombre:'Oficina',tipo:'Diurno',zona:'x',dias:{L:{ent:'09:00'}}}],
  personas:[{pid:'u1',jefePid:null,checa:'normal',turno:'t1',recesoOn:true,receso:30}],
  vacaciones:[],ho:{u1:[]},reglas:{tol:10}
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
