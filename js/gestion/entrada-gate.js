// ============================================================
//  Sin entrada no hay portal
//  Quien checa debe registrar su entrada del día para usar el portal. Dirección siempre entra.
//  Es un candado de pantalla: si no se puede consultar la base, se deja pasar para no parar a nadie.
// ============================================================
const GATE_LIBRES=['u_car'];
function gateAplica(uid,u,soloClientes){
  return !soloClientes&&!!uid&&!!u&&GATE_LIBRES.indexOf(uid)<0&&u.active!==false&&(u.tipo||'Interno')==='Interno';
}
/* d = {checa, entradas} o null si no se pudo consultar */
function gateEstado(d){
  if(!d) return 'sin-dato';
  return d.checa==='no'||d.entradas.some(j=>j.entrada)?'libre':'bloqueado';
}

/* ---------- unión con el portal ---------- */
let gateLibre='', gateT=null, gateViendo='';
async function gateConsultar(uid,f){
  try{
    const [p,j]=await Promise.all([
      sb.from('jornada_persona').select('checa').eq('persona_id',uid),
      sb.from('jornadas').select('entrada').eq('persona_id',uid).eq('fecha',f)
    ]);
    if(p.error||j.error) return null;
    return { checa:(p.data[0]||{}).checa||null, entradas:j.data||[] };
  }catch(_){ return null; }
}
function gateQuitar(){ clearTimeout(gateT); gateT=null; gateViendo=''; const c=document.getElementById('gate-entrada'); if(c) c.remove(); }
function gatePintar(){
  if(document.getElementById('gate-entrada')) return;
  const ver=((document.querySelector('meta[name="app-version"]')||{}).content||'1');
  const c=document.createElement('div'); c.id='gate-entrada';
  c.style.cssText='position:fixed;inset:0;z-index:100500;display:flex;flex-direction:column;background:#223c36;color:#fff';
  c.innerHTML='<div style="display:flex;gap:12px;align-items:center;padding:calc(10px + env(safe-area-inset-top)) 16px 10px"><div style="flex:1"><b>Registra tu entrada para usar el portal</b><div style="font-size:12px;opacity:.8">Se abre solo en cuanto quede registrada, aquí o desde tu celular.</div></div><button style="border:1px solid #ffffff66;border-radius:8px;background:none;color:#fff;padding:6px 14px;font:600 13px inherit">Salir</button></div><iframe title="Mi jornada" allow="geolocation; camera" style="flex:1;border:0;width:100%;background:#fff" src="registro-jornada/index.html?embed=1&yo=1&v='+encodeURIComponent(ver)+'"></iframe>';
  c.querySelector('button').onclick=()=>{ gateQuitar(); logout(); };
  document.body.appendChild(c);
}
/* se llama en cada dibujado y al entrar */
function gateSync(){
  if(typeof session==='undefined'||!session||!gateAplica(session,store.person(session),!!window.CLIENT_ONLY)){ gateQuitar(); return; }
  const uid=session, llave=uid+'|'+todayISO();
  if(gateLibre===llave){ gateQuitar(); return; }
  if(gateViendo===llave) return;
  gateViendo=llave;
  const revisar=async()=>{
    const e=gateEstado(await gateConsultar(uid,todayISO()));
    if(gateViendo!==llave) return;
    if(e==='libre'){ gateLibre=llave; gateQuitar(); return; }
    if(e==='bloqueado') gatePintar();
    gateT=setTimeout(revisar,e==='bloqueado'?5000:60000);
  };
  revisar();
}
if(typeof module!=='undefined') module.exports={gateAplica,gateEstado};
