/* ================== MI JORNADA · checador real + lugar de trabajo ==================
   Datos reales en Supabase (sql/jornadas.sql):
   - Checador (entrada, comida, regreso, salida) con la HORA DEL SERVIDOR vía RPC.
   - Lugares de trabajo (home office, oficina) con coordenadas, radio (geocerca) y mapa.
   - Google Maps si hay llave (window.GMAPS_KEY); si no, mapa de OpenStreetMap y enlace a Google Maps.
   - Sin la tabla, guarda en este navegador y lo avisa. */
let JN=null, jnMsg='', jnLugarMsg='', jnCargando=false, jnBorrador=null, jnLibre=true;
let jnStripMin=(()=>{ try{ return localStorage.getItem('jnStripMin')==='1'; }catch(_){ return false; } })();
function jnStripToggle(){ jnStripMin=!jnStripMin; try{ localStorage.setItem('jnStripMin', jnStripMin?'1':'0'); }catch(_){} render(); }

const JN_LKEY='nuwekJornadas', JN_LLKEY='nuwekJornadaLugares';
function jnId(p){ return p+Date.now().toString(36)+Math.random().toString(36).slice(2,5); }
function jnLocal(k){ try{ return JSON.parse(localStorage.getItem(k)||'null'); }catch(_){ return null; } }
function jnLocalSet(k,v){ try{ localStorage.setItem(k,JSON.stringify(v)); }catch(_){} }
function jnHoyISO(){ return todayISO(); }
function jnHora(ts){ if(!ts) return '—'; const d=new Date(ts); return isNaN(d)?'—':String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0'); }
function jnFecha(ts){ if(!ts) return ''; const d=new Date(ts); return isNaN(d)?'':d.toLocaleDateString('es-MX',{day:'2-digit',month:'short'}); }
function jnMe(){ return { id:currentUser, nombre:String(((store.person&&store.person(currentUser))||{}).name||'').trim() }; }
function jnHoy(){ return ((JN&&JN.jornadas)||[]).find(j=>j.fecha===jnHoyISO()&&j.personaId===currentUser)||null; }
function jnMinutos(a){
  if(!a) return 0;
  const t=s=>s?new Date(s).getTime():0;
  const fin=t(a.salida)||Date.now();
  let ms=fin-(t(a.entrada)||fin);
  if(a.salidaComida&&a.regresoComida) ms-=Math.max(0,t(a.regresoComida)-t(a.salidaComida));
  return Math.max(0,Math.round(ms/60000));
}
function jnHoras(min){ const m=Math.max(0,+min||0); return Math.floor(m/60)+' h '+(m%60)+' min'; }

async function jnLoad(){
  if(jnCargando) return; jnCargando=true;
  const desde=cDayAdd(jnHoyISO(),-31)||jnHoyISO();
  const lugares=(typeof dbLoadLugares==='function')?await dbLoadLugares():null;
  const jornadas=(typeof dbLoadJornadas==='function')?await dbLoadJornadas(desde):null;
  const lLocal=jnLocal(JN_LLKEY), jLocal=jnLocal(JN_LKEY);
  JN={
    lugares:Array.isArray(lugares)?lugares:(Array.isArray(lLocal)?lLocal:[]),
    jornadas:Array.isArray(jornadas)?jornadas:(Array.isArray(jLocal)?jLocal:[]),
    base:Array.isArray(lugares)&&Array.isArray(jornadas)
  };
  jnCargando=false;
  render();
}
async function jnChecar(tipo){
  const me=jnMe(); if(!me.id) return;
  jnMsg='Obteniendo tu ubicación y la hora del servidor…'; render();
  const pos=await jnUbicacion(true);
  const r=(typeof dbChecarJornada==='function')?await dbChecarJornada(me.id,tipo,pos&&pos.lat,pos&&pos.lng):null;
  if(r&&r.id){
    const arr=(JN.jornadas||[]).filter(j=>j.id!==r.id).concat([{ id:r.id, personaId:me.id, fecha:String(r.fecha||'').slice(0,10), entrada:r.entrada, salidaComida:r.salida_comida, regresoComida:r.regreso_comida, salida:r.salida }]);
    JN.jornadas=arr; JN.base=true;
    const paso=tipo==='entrada'?'Entrada':tipo==='salida_comida'?'Salida a comer':tipo==='regreso_comida'?'Regreso de comer':'Salida';
    const hora=jnHora(tipo==='entrada'?r.entrada:tipo==='salida_comida'?r.salida_comida:tipo==='regreso_comida'?r.regreso_comida:r.salida);
    jnMsg='✓ '+paso+' registrada a las '+hora+(r.dentro_geocerca===false?' · ⚠ estás a '+Math.round(r.distancia_m)+' m del lugar (fuera del radio)':'');
  } else {
    /* respaldo local (sin tablas o sin conexión) */
    const hoy=jnHoyISO(), arr=(JN.jornadas||[]).slice(); let j=arr.find(x=>x.fecha===hoy&&x.personaId===me.id);
    if(!j){ j={ id:jnId('jr_'), personaId:me.id, fecha:hoy, entrada:null, salidaComida:null, regresoComida:null, salida:null }; arr.push(j); }
    const ahora=new Date().toISOString();
    if(tipo==='entrada'&&!j.entrada) j.entrada=ahora;
    else if(tipo==='salida_comida'&&!j.salidaComida) j.salidaComida=ahora;
    else if(tipo==='regreso_comida'&&!j.regresoComida) j.regresoComida=ahora;
    else if(tipo==='salida'&&!j.salida) j.salida=ahora;
    else { jnMsg='Ese paso ya está registrado hoy.'; render(); return; }
    JN.jornadas=arr; jnLocalSet(JN_LKEY,arr);
    jnMsg='⚠ Sin conexión a las tablas: se guardó en este navegador ('+jnHora(ahora)+').';
  }
  render();
}
/* devuelve {lat,lng,acc} si el navegador lo permite; con silencioso=true no se queja */
function jnUbicacion(silencioso){
  return new Promise(res=>{
    if(!navigator.geolocation){ if(!silencioso) jnMsg='Este navegador no da ubicación.'; res(null); return; }
    navigator.geolocation.getCurrentPosition(
      p=>res({ lat:+p.coords.latitude.toFixed(6), lng:+p.coords.longitude.toFixed(6), acc:Math.round(p.coords.accuracy||0) }),
      e=>{ if(!silencioso) jnMsg='No se pudo obtener la ubicación: '+e.message; res(null); },
      { enableHighAccuracy:true, timeout:10000, maximumAge:30000 }
    );
  });
}
async function jnUsarUbicacion(){
  jnLugarMsg='Pidiendo tu ubicación…'; render();
  const p=await jnUbicacion(false);
  if(!p){ render(); return; }
  jnBorrador=Object.assign({},jnBorrador||{nombre:'Home office',direccion:'',radio:150},p);
  jnLugarMsg='Ubicación capturada (±'+p.acc+' m). Ponle nombre y guarda.';
  render();
  jnGeocodifica(p.lat,p.lng);   // si hay llave: llena la dirección sola
}
async function jnLugarGuardar(){
  if(!jnBorrador||jnBorrador.lat==null){ jnLugarMsg='Primero toca «Usar mi ubicación actual».'; render(); return; }
  const nombre=(val('jn-l-nombre')||'').trim()||'Mi lugar';
  const direccion=(val('jn-l-dir')||'').trim();
  const radio=Math.max(50,Math.min(2000,+val('jn-l-radio')||150));
  const l={ id:jnBorrador.id||jnId('lg_'), personaId:currentUser, nombre, direccion, lat:jnBorrador.lat, lng:jnBorrador.lng, radio, activo:true };
  const idx=(JN.lugares||[]).findIndex(x=>x.id===l.id);
  const arr=(JN.lugares||[]).slice(); if(idx>=0) arr[idx]=l; else arr.push(l);
  JN.lugares=arr; jnLocalSet(JN_LLKEY,arr);
  if(typeof dbSaveLugar==='function'){ const ok=await dbSaveLugar(l); if(!ok) jnLugarMsg='⚠ Guardado solo en este navegador.'; else jnLugarMsg=''; }
  jnBorrador=null; jnLugarMsg=jnLugarMsg||'Lugar guardado ✓'; render();
}
async function jnLugarBorrar(id){
  if(!confirm('¿Eliminar este lugar de trabajo?')) return;
  JN.lugares=(JN.lugares||[]).filter(x=>x.id!==id); jnLocalSet(JN_LLKEY,JN.lugares);
  if(typeof dbDeleteLugar==='function') await dbDeleteLugar(id);
  render();
}
function jnEditarLugar(id){
  const l=(JN.lugares||[]).find(x=>x.id===id); if(!l) return;
  jnBorrador=Object.assign({},l); jnLugarMsg=''; render();
}
/* mapa: Google Maps si hay llave; si no, OpenStreetMap (sin llave) + enlace a Google Maps */
function jnMapaHtml(lat,lng){
  const tiene=(lat!=null&&lng!=null);
  return `<div class="jn-map" id="jn-map" data-lat="${tiene?+lat:''}" data-lng="${tiene?+lng:''}"></div>
    <div class="jn-map-pie">${tiene?`<a href="https://www.google.com/maps/search/?api=1&query=${+lat},${+lng}" target="_blank" rel="noopener">Abrir en Google Maps ↗</a>`:'<span>Haz clic en el mapa para marcar tu punto, o usa «Usar mi ubicación actual».</span>'}<span>Mapa gratuito OpenStreetMap</span></div>`;
}
/* Leaflet + OpenStreetMap (gratis, sin llave): mapa interactivo con marcador y clic para marcar */
function jnCargarMapa(){
  if(window.L){ jnInitMap(); return; }
  if(!document.getElementById('jn-leaflet-css')){
    const lk=document.createElement('link'); lk.id='jn-leaflet-css'; lk.rel='stylesheet'; lk.href='https://unpkg.com/leaflet@1.9.4/dist/leaflet.css'; document.head.appendChild(lk);
  }
  if(document.getElementById('jn-leaflet-js')) return;
  const sc=document.createElement('script'); sc.id='jn-leaflet-js'; sc.src='https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
  sc.onload=()=>{ try{ jnInitMap(); }catch(_){} }; document.head.appendChild(sc);
}
function jnInitMap(){
  const el=document.getElementById('jn-map');
  if(!el||!window.L||el.dataset.lmap) return;
  try{
    const lat=el.dataset.lat?+el.dataset.lat:null, lng=el.dataset.lng?+el.dataset.lng:null;
    const centro=(lat!=null&&lng!=null)?[lat,lng]:[32.5089,-114.9186];
    const mp=L.map(el,{ zoomControl:true, attributionControl:true }).setView(centro, lat!=null?16:13);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',{ maxZoom:19, attribution:'© OpenStreetMap' }).addTo(mp);
    let mk=null;
    if(lat!=null&&lng!=null) mk=L.marker(centro).addTo(mp);
    mp.on('click', ev=>{
      jnBorrador=Object.assign({},jnBorrador||{nombre:'Home office',direccion:'',radio:150},{ lat:+ev.latlng.lat.toFixed(6), lng:+ev.latlng.lng.toFixed(6) });
      jnLugarMsg='Punto marcado en el mapa. Ponle nombre, dirección y guarda.';
      render();
    });
    el.dataset.lmap='1';
    window.__jnMapa=mp;
  }catch(_){}
}
function jnCargarGmaps(){
  if(!window.GMAPS_KEY) return;
  if(window.google&&google.maps){ jnMapsReady(); return; }
  if(document.getElementById('jn-gmaps-script')) return;
  const sc=document.createElement('script'); sc.id='jn-gmaps-script';
  sc.src='https://maps.googleapis.com/maps/api/js?key='+encodeURIComponent(window.GMAPS_KEY)+'&libraries=places&loading=async&callback=jnMapsReady';
  sc.async=true; document.head.appendChild(sc);
}
/* con la llave puesta: mapa, autocompletado de direcciones (Places) y dirección desde coordenadas (Geocoding) */
function jnMapsReady(){
  jnAttachPlaces();
  jnInitMap();
}
function jnAttachPlaces(){
  try{
    const inp=document.getElementById('jn-l-dir');
    if(!inp||inp.dataset.pac||jnLibre||!(window.google&&google.maps)) return;
    if(google.maps.places&&google.maps.places.PlaceAutocompleteElement){
      /* widget nuevo (Places API New) */
      const el=new google.maps.places.PlaceAutocompleteElement({ includedRegionCodes:['mx'] });
      el.id='jn-l-dir-pac';
      el.style.width='100%';
      inp.style.display='none';
      inp.parentNode.insertBefore(el, inp.nextSibling);
      inp.dataset.pac='1';
      el.addEventListener('gmp-select', async ev=>{
        try{
          const place=ev.placePrediction.toPlace();
          await place.fetchFields({ fields:['location','formattedAddress','displayName'] });
          const loc=place.location;
          jnBorrador=Object.assign({},jnBorrador||{nombre:'Home office',radio:150},{ lat:+loc.lat().toFixed(6), lng:+loc.lng().toFixed(6), direccion:place.formattedAddress||(place.displayName&&place.displayName.text)||'' });
          jnLugarMsg='Dirección elegida en Google Maps.';
          render();
        }catch(_){}
      });
    } else if(google.maps.places&&google.maps.places.Autocomplete){
      const ac=new google.maps.places.Autocomplete(inp,{ fields:['geometry','formatted_address','name'] });
      inp.dataset.pac='1';
      ac.addListener('place_changed',()=>{
        const pl=ac.getPlace(), g=pl.geometry&&pl.geometry.location;
        if(!g) return;
        jnBorrador=Object.assign({},jnBorrador||{nombre:'Home office',radio:150},{ lat:+g.lat().toFixed(6), lng:+g.lng().toFixed(6), direccion:pl.formatted_address||pl.name||inp.value });
        jnLugarMsg='Dirección elegida en Google Maps.';
        render();
      });
    }
  }catch(_){}
}
/* OpenStreetMap · Nominatim: 1 solicitud por segundo como máximo; si falla, se reintenta una vez */
async function jnNominatim(url){
  for(let i=0;i<2;i++){
    try{ const r=await fetch(url,{ headers:{ 'Accept':'application/json' } }); if(r.ok) return await r.json(); }catch(_){}
    await new Promise(x=>setTimeout(x,1200));
  }
  return null;
}
/* Geoapify (opcional, plan gratuito): se usa solo si hay llave configurada */
function jnGeoKey(){ return !!(window.GEOAPIFY_KEY&&String(window.GEOAPIFY_KEY).length>10); }
function jnGeoapifyUrl(path,params){
  return 'https://api.geoapify.com/v1/'+path+'?'+new URLSearchParams(Object.assign({ apiKey:window.GEOAPIFY_KEY, lang:'es' },params||{})).toString();
}
async function jnGeoapifyBuscar(q){
  try{
    const r=await fetch(jnGeoapifyUrl('geocode/search',{ text:q, limit:'1', filter:'countrycode:mx' }));
    const j=await r.json(); const f=j&&j.features&&j.features[0];
    if(!f) return null;
    const p=f.properties||{}, co=f.geometry&&f.geometry.coordinates;
    return { lat:+co[1], lng:+co[0], dir:p.formatted||q };
  }catch(_){ return null; }
}
async function jnGeoapifyReversa(lat,lng){
  try{
    const r=await fetch(jnGeoapifyUrl('geocode/reverse',{ lat:String(lat), lon:String(lng) }));
    const j=await r.json(); const f=j&&j.features&&j.features[0];
    return f?((f.properties||{}).formatted||null):null;
  }catch(_){ return null; }
}
function jnGeocodifica(lat,lng){
  /* dirección desde coordenadas: Geoapify si hay llave; si no, OpenStreetMap (gratis, sin llave) */
  const porOSM=async()=>{
    const j=await jnNominatim('https://nominatim.openstreetmap.org/reverse?format=json&accept-language=es&lat='+lat+'&lon='+lng);
    if(j&&j.display_name&&jnBorrador){ jnBorrador.direccion=j.display_name; render(); }
  };
  const porGeo=async()=>{
    const dir=await jnGeoapifyReversa(lat,lng);
    if(dir&&jnBorrador){ jnBorrador.direccion=dir; render(); } else porOSM();
  };
  if(jnGeoKey()){ porGeo(); return; }
  porOSM();
}
/* búsqueda de direcciones: Geoapify si hay llave; si no, OpenStreetMap · Nominatim */
async function jnBuscarDir(){
  const q=String(val('jn-l-dir')||'').trim();
  if(!q){ jnLugarMsg='Escribe una dirección o lugar para buscar.'; render(); return; }
  jnLugarMsg='Buscando «'+q+'»…'; render();
  let hit=null;
  if(jnGeoKey()) hit=await jnGeoapifyBuscar(q);
  if(!hit){
    const j=await jnNominatim('https://nominatim.openstreetmap.org/search?format=json&limit=1&accept-language=es&countrycodes=mx&q='+encodeURIComponent(q));
    if(j&&j[0]) hit={ lat:+j[0].lat, lng:+j[0].lon, dir:j[0].display_name };
  }
  if(hit){
    jnBorrador=Object.assign({},jnBorrador||{nombre:'Home office',radio:150},{ lat:hit.lat, lng:hit.lng, direccion:hit.dir });
    jnLugarMsg='Encontrado: '+hit.dir;
  } else jnLugarMsg='No se encontró esa dirección. Intenta con calle, colonia y ciudad.';
  render();
}

/* ---------- vista ---------- */
function jornadaNativaView(){
  if(!JN){ if(typeof jnLoad==='function') setTimeout(jnLoad,0); return '<div class="jn-card">Cargando tu jornada…</div>'; }
  setTimeout(jnCargarMapa,0);
  const me=jnMe(), a=jnHoy();
  const hecho=k=>!!(a&&a[k]);
  const puedeEntrada=!hecho('entrada'), puedeComida=hecho('entrada')&&!hecho('salidaComida'), puedeRegreso=hecho('salidaComida')&&!hecho('regresoComida'), puedeSalida=hecho('entrada')&&!hecho('salida');
  const min=jnMinutos(a);
  const lugarSel=(JN.lugares||[])[0]||null;
  const bLat=jnBorrador&&jnBorrador.lat!=null?jnBorrador.lat:(lugarSel?lugarSel.lat:null);
  const bLng=jnBorrador&&jnBorrador.lng!=null?jnBorrador.lng:(lugarSel?lugarSel.lng:null);
  const ult=(JN.jornadas||[]).filter(j=>j.personaId===currentUser).slice(0,10);
  return `<div class="jn-wrap">
    <div class="jn-head"><div>
      <span class="limpieza-eyebrow">Actividades · Jornadas</span>
      <h3 class="jn-title">📍 Mi jornada</h3>
      <div class="jn-sub">${cE(me.nombre||'—')} · ${JN.base?'✓ Datos reales del equipo':'● Guardado en este navegador'} · checaje con la hora del servidor</div>
    </div><div class="limpieza-btnrow"><button class="btn ghost sm" onclick="jnStripToggle()">${jnStripMin?'⇲ Expandir':'⇱ Minimizar'}</button><button class="btn ghost sm" onclick="jnLoad()">↻ Actualizar</button></div></div>
    ${jnMsg?`<div class="jn-msg">${cE(jnMsg)}</div>`:''}
    <div class="jn-grid">
      <div class="jn-card">
        <h3>🕒 Checador de hoy <span class="jn-fecha">${cE(jnFecha(jnHoyISO()))}</span></h3>
        ${a?`<div class="jn-times">
          <div><span>Entrada</span><b>${jnHora(a.entrada)}</b></div>
          <div><span>Comida</span><b>${jnHora(a.salidaComida)}${a.regresoComida?' → '+jnHora(a.regresoComida):''}</b></div>
          <div><span>Salida</span><b>${jnHora(a.salida)}</b></div>
          <div class="tot"><span>Trabajado</span><b>${jnHoras(min)}</b></div>
        </div>`:'<div class="jn-empty">Aún no has checado hoy.</div>'}
        <div class="jn-btns">
          <button class="jn-b ${puedeEntrada?'pri':''}" onclick="jnChecar('entrada')" ${puedeEntrada?'':'disabled'}>▶ Entrada</button>
          <button class="jn-b" onclick="jnChecar('salida_comida')" ${puedeComida?'':'disabled'}>🍽 Salir a comer</button>
          <button class="jn-b" onclick="jnChecar('regreso_comida')" ${puedeRegreso?'':'disabled'}>↩ Regreso</button>
          <button class="jn-b ${puedeSalida?'pri':''}" onclick="jnChecar('salida')" ${puedeSalida?'':'disabled'}>⏹ Salida</button>
        </div>
        <div class="jn-hint">La hora la pone el servidor (no el reloj del celular). Si tienes un lugar registrado, se valida la distancia.</div>
      </div>
      <div class="jn-card">
        <h3>🏠 Mi lugar de trabajo <span class="jn-fecha">home office / oficina</span></h3>
        ${(JN.lugares||[]).length?`<ul class="jn-lugares">${JN.lugares.map(l=>`<li><div><b>${cE(l.nombre)}</b><span>${cE(l.direccion||'Sin dirección')} · radio ${l.radio} m · ${(+l.lat).toFixed(4)}, ${(+l.lng).toFixed(4)}</span></div><div class="jn-lugar-acts"><button class="jn-mini" title="Editar" onclick="jnEditarLugar('${l.id}')">✏️</button><button class="jn-mini danger" title="Eliminar" onclick="jnLugarBorrar('${l.id}')">🗑</button></div></li>`).join('')}</ul>`:'<div class="jn-empty">Aún no tienes un lugar registrado.</div>'}
        <div class="jn-form">
          <div class="jn-row"><input id="jn-l-nombre" placeholder="Nombre (ej. Home office)" value="${cE((jnBorrador&&jnBorrador.nombre)||'Home office')}"><input id="jn-l-radio" type="number" min="50" max="2000" step="10" placeholder="Radio m" value="${(jnBorrador&&jnBorrador.radio)||150}" style="max-width:110px"></div>
          <input id="jn-l-dir" placeholder="Dirección o referencia (opcional)" value="${cE((jnBorrador&&jnBorrador.direccion)||'')}" onkeydown="if(event.key==='Enter'){event.preventDefault();jnBuscarDir();}">
          <div class="limpieza-btnrow" style="margin-top:6px">
            <button class="btn sm" onclick="jnUsarUbicacion()">📍 Usar mi ubicación actual</button>
            <button class="btn ghost sm" onclick="jnBuscarDir()">🔎 Buscar la dirección escrita</button>
            <button class="btn sm" onclick="jnLugarGuardar()" ${(jnBorrador&&jnBorrador.lat!=null)?'':'disabled'}>💾 Guardar lugar</button>
            ${jnBorrador&&jnBorrador.id?'<button class="btn ghost sm" onclick="jnBorrador=null;render()">Cancelar edición</button>':''}
          </div>
          ${jnLugarMsg?`<div class="jn-hint">${cE(jnLugarMsg)}</div>`:''}
          ${jnMapaHtml(bLat,bLng)}
        </div>
      </div>
    </div>
    <div class="jn-card">
      <h3>🧾 Últimos registros</h3>
      ${ult.length?`<div class="jn-tbl-wrap"><table class="jn-tbl"><thead><tr><th>Fecha</th><th>Entrada</th><th>Comida</th><th>Salida</th><th class="num">Horas</th></tr></thead><tbody>${ult.map(j=>`<tr><td>${cE(jnFecha(j.fecha))}</td><td>${jnHora(j.entrada)}</td><td>${jnHora(j.salidaComida)}${j.regresoComida?' → '+jnHora(j.regresoComida):''}</td><td>${jnHora(j.salida)}</td><td class="num">${jnHoras(jnMinutos(j))}</td></tr>`).join('')}</tbody></table></div>`:'<div class="jn-empty">Sin registros todavía.</div>'}
    </div>
  </div>`;
}
