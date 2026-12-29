/* Días festivos. Base: descanso obligatorio en México (Ley Federal del Trabajo, art. 74) más 24 y 31 de diciembre.
   Encima van los cambios de la empresa (Jornadas → Configuración → Días festivos), por fecha:
   {t:'libre'|'medio'|'normal', n:nombre, sal:'14:00'}. Lo comparten Jornadas y Orden y limpieza. */
let FESTIVOS_EXTRA={};
function festivosCargar(x){ FESTIVOS_EXTRA=x||{}; }
function festivoBase(f){
  const [y,m,d]=String(f).split('-').map(Number), lunes=Math.ceil(d/7), esLunes=new Date(Date.UTC(y,m-1,d)).getUTCDay()===1;
  if(m===1&&d===1) return 'Año Nuevo';
  if(m===2&&esLunes&&lunes===1) return 'Día de la Constitución';
  if(m===3&&esLunes&&lunes===3) return 'Natalicio de Benito Juárez';
  if(m===5&&d===1) return 'Día del Trabajo';
  if(m===9&&d===16) return 'Independencia';
  if(m===10&&d===1&&(y-2024)%6===0) return 'Cambio de gobierno';
  if(m===11&&esLunes&&lunes===3) return 'Revolución Mexicana';
  if(m===12&&d===24) return 'Nochebuena';
  if(m===12&&d===25) return 'Navidad';
  if(m===12&&d===31) return 'Fin de año';
  return '';
}
/* descanso obligatorio por ley (24 y 31 de diciembre son regalo de la empresa) */
function esDeLey(f){ return !!festivoBase(f)&&!/-12-(24|31)$/.test(f); }
/* qué pasa ese día: null = día normal */
function diaFestivo(f){
  const x=FESTIVOS_EXTRA[f], base=festivoBase(f);
  if(x) return x.t==='normal'?null:{nombre:x.n||base||'Día especial',tipo:x.t,salida:x.t==='medio'?x.sal:''};
  return base?{nombre:base,tipo:'libre',salida:''}:null;
}
function esFestivo(f){ const d=diaFestivo(f); return d&&d.tipo==='libre'?d.nombre:''; }
/* cuánto descuenta ese día de vacaciones: el libre no cuenta; quien pide un medio día usa un día completo */
function cuentaVacacion(f){ return esFestivo(f)?0:1; }
function medioDia(f){ const d=diaFestivo(f); return d&&d.tipo==='medio'?d.salida:''; }
/* la lista editable entre dos fechas */
function festivosFilas(desde,hasta){
  const out=[];
  for(let d=new Date(desde+'T00:00:00Z');d.toISOString().slice(0,10)<=hasta;d.setUTCDate(d.getUTCDate()+1)){
    const f=d.toISOString().slice(0,10), x=FESTIVOS_EXTRA[f], base=festivoBase(f);
    if(!x&&!base) continue;
    out.push({orig:base?f:null,f,n:(x&&x.n)||base,t:x?x.t:'libre',sal:(x&&x.sal)||''});
  }
  return out;
}
/* de la lista editada solo se guarda lo que es distinto a la base; un festivo recorrido deja su fecha original como día normal */
function festivosDeFilas(extra,filas,desde,hasta){
  const out={};
  Object.keys(extra||{}).forEach(f=>{ if(f<desde||f>hasta) out[f]=extra[f]; });
  filas.forEach(r=>{ if(r.orig&&r.orig!==r.f) out[r.orig]={t:'normal'}; });
  filas.forEach(r=>{
    const base=festivoBase(r.f);
    if(base&&r.t==='libre'&&r.n===base){ delete out[r.f]; return; }
    if(r.t==='normal'&&!base) return;
    out[r.f]=r.t==='normal'?{t:'normal'}:r.t==='medio'?{t:r.t,n:r.n,sal:r.sal}:{t:r.t,n:r.n};
  });
  return out;
}
if(typeof module!=='undefined') module.exports={esFestivo,diaFestivo,medioDia,festivosCargar,festivosFilas,festivosDeFilas,cuentaVacacion,esDeLey};
