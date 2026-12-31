// Arya diaria (Supabase Edge Function): el día de cada quien y el reporte del equipo, en el chat de Arya del portal.
// Todo sale de las actividades del gestor (Supabase); no lee Google.
// Secretos: ARYA_KEY (contraseña de los horarios), OPENAI_API_KEY. Opcional: ARYA_EQUIPO=si → cada persona recibe su día.
// SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY los pone Supabase solo. «Verify JWT» va APAGADO: la función revisa lo suyo.
var env = function (k) { return Deno.env.get(k) || ''; };
var openaiKey = function () { return env('OPENAI_API_KEY') || env('openAI_API_KEY'); };
var PARA = 'u_car';
var JORNADA_MIN = 450;
var DIAS = ['domingo','lunes','martes','miércoles','jueves','viernes','sábado'];
var MESES = ['ene','feb','mar','abr','may','jun','jul','ago','sep','oct','nov','dic'];
var AREAS = { Consulting: 'Consultoría', Sales: 'Ventas' };
var falla = function (msg, status) { var e = new Error(msg); e.status = status || 400; return e; };

async function manana(d) {
  var hoy = iso(d), g = null, error = '';
  try { g = await gestor(); } catch (e) { error = e.message; }
  if (!g) { await enviar(PARA, '☀️ No pude leer el gestor: ' + error, 'arya_error_' + hoy); return; }
  await enviar(PARA, await textoDia(g, PARA, hoy, false), 'arya_brief_' + hoy);
  await enviar(PARA, textoEquipo(g, d), 'arya_equipo_' + hoy);
  await enviar(PARA, textoHoyEquipo(g, hoy), 'arya_hoyequipo_' + hoy);
  if (env('ARYA_EQUIPO') !== 'si') return;
  for (var i = 0; i < g.staff.length; i++) {
    var p = g.staff[i];
    if (p.id !== PARA && delDia(g, p.id, hoy).length) await enviar(p.id, await textoDia(g, p.id, hoy, false), 'arya_dia_' + p.id + '_' + hoy);
  }
}
async function noche(d) {
  var sig = sumar(iso(d), 1), t;
  try { t = await textoDia(await gestor(), PARA, sig, true); } catch (e) { t = '🌙 No pude leer el gestor: ' + e.message; }
  try { var e = await textoEntradas(iso(d)); if (e) t += '\n\n' + e; } catch (err) { t += '\n\nNo pude leer las entradas de hoy.'; }
  await enviar(PARA, t, 'arya_manana_' + sig);
}
/* quién registró su entrada hoy y desde dónde */
async function textoEntradas(hoy) {
  var j = await db('jornadas?select=persona_id,entrada,lat,lng&fecha=eq.' + hoy + '&order=entrada.asc');
  if (!j.length) return '';
  var docs = await db('jornada_docs?select=coleccion,id,data&coleccion=in.(dia,solicitud)&limit=1000&order=id.desc');
  var gente = mapa(await leer('personal', 'id,name'));
  return '📍 Entradas de hoy\n' + j.filter(function (r) { return r.entrada; }).map(function (r) {
    var dia = docs.find(function (x) { return x.coleccion === 'dia' && x.id === r.persona_id + '_' + hoy; });
    var ho = docs.find(function (x) { return x.coleccion === 'solicitud' && x.data && x.data.tipo === 'Home office' && x.data.pid === r.persona_id && String(x.data.fecha).slice(0, 10) === hoy; });
    var lugar = ho && ho.data.fuera ? '⚠ Home office fuera de su domicilio' : (dia && dia.data && dia.data.ubicEnt && dia.data.ubicEnt.lugar) || (ho ? 'Home office' : 'sin lugar guardado');
    var hora = new Date(r.entrada).toLocaleTimeString('es-MX', { timeZone: 'America/Mexico_City', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
    return '• ' + ((gente[r.persona_id] || {}).name || r.persona_id) + ' ' + hora + ' · ' + lugar + (ho && ho.data.motivo ? ' · ' + ho.data.motivo : '') + (r.lat != null && r.lng != null ? '\n  https://maps.google.com/?q=' + r.lat + ',' + r.lng : '');
  }).join('\n');
}

/* ---------- actividades del gestor ---------- */
async function gestor() {
  var staff = (await leer('personal', 'id,name,team,active,perm')).filter(function (p) { return p.active !== false; });
  var clientes = mapa(await leer('clientes', 'id,name')), proyectos = mapa(await leer('proyectos', 'id,cliente_id,status,name,pm_ids'));
  var acts = [], entregas = [], arbol = [];
  (await leer('tareas', 'id,proyecto_id,name,status,due_date,responsible_id,subtasks')).forEach(function (t) {
    var pr = proyectos[t.proyecto_id], c = pr && clientes[pr.cliente_id];
    var vigente = !(pr && (pr.status === 'concluded' || pr.status === 'cancelled'));
    if (vigente) arbol.push({ id: t.id, pms: (pr && pr.pm_ids) || [], cliente: c ? c.name : 'Interno', nom: t.name || '(sin nombre)', due: String(t.due_date || '').slice(0, 10), hecha: t.status === 'done', pausa: t.status === 'on-hold', de: t.responsible_id, subs: (t.subtasks || []).filter(function (s) { return !s.unida; }) });
    if (t.due_date && t.status !== 'done' && vigente)
      entregas.push({ de: t.responsible_id, dia: String(t.due_date).slice(0, 10), nom: t.name || '(sin nombre)', cliente: c ? c.name : 'Interno', pausa: t.status === 'on-hold' });
    (t.subtasks || []).forEach(function (s) {
      if (s.unida) return;
      acts.push({ de: s.personId, dia: String(s.date || '').slice(0, 10), hora: /^\d\d:\d\d/.test(s.time || '') ? s.time.slice(0, 5) : '',
        nom: s.name || '(sin nombre)', cliente: c ? c.name : 'Interno', tarea: t.name || '(sin nombre)', proyecto: (pr && pr.name) || '', dur: Number(s.durMin) || 0, reg: Number(s.timeSpent) || 0, hecha: !!s.done });
    });
  });
  return { staff: staff, acts: acts, entregas: entregas, arbol: arbol };
}
function delDia(g, id, dia) {
  return g.acts.filter(function (a) { return a.de === id && a.dia === dia; })
    .sort(function (a, b) { return (a.hora || '99').localeCompare(b.hora || '99'); });
}
var aMin = function (h) { return Number(h.slice(0, 2)) * 60 + Number(h.slice(3)); };
var deMin = function (m) { return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); };
var linea = function (a) {
  return '• ' + (a.hora ? a.hora + (a.dur ? '–' + deMin(aMin(a.hora) + a.dur) : '') + ' · ' : '') + a.nom + ' · ' + a.cliente + (a.hecha ? ' ✓' : '');
};
async function textoDia(g, id, dia, esNoche) {
  var l = delDia(g, id, dia), con = l.filter(function (a) { return a.hora; }), sin = l.filter(function (a) { return !a.hora; });
  var t = [(esNoche ? '🌙 Tu día de mañana — ' : '☀️ Tu día — ') + fecha(dia)];
  if (!l.length) t.push('', 'Sin actividades en el gestor.');
  if (esNoche && con.length) t.push('', 'Primer compromiso: ' + con[0].hora + ' · ' + con[0].nom);
  if (con.length) t.push('', con.map(linea).join('\n'));
  if (sin.length) t.push('', 'Sin hora:', sin.map(linea).join('\n'));
  if (!esNoche && con.length) {
    var libre = huecos(con); if (libre.length) t.push('', 'Huecos libres: ' + libre.join(', '));
  }
  var al = choques(con);
  if (al.length) t.push('', '⚠️ ' + al.join('\n⚠️ '));
  if (l.length) {
    var ia = await pensar(esNoche
      ? 'Di en máximo 3 viñetas qué conviene dejar preparado esta noche, SOLO a partir de estas actividades. Si no se deduce nada, responde «Nada en particular».'
      : 'Di en máximo 2 líneas las 1 o 2 cosas más importantes del día según estas actividades. No inventes datos.', t.join('\n'));
    if (ia) t.push('', (esNoche ? 'Preparar hoy en la noche: ' : 'Foco del día: ') + ia);
  }
  return t.join('\n');
}
function huecos(con) {
  var r = [], libre = 480, fin = 1140;
  con.concat([{ hora: deMin(fin), dur: 0 }]).forEach(function (a) {
    var ini = Math.min(aMin(a.hora), fin);
    if (ini - libre >= 60) r.push(deMin(libre) + '–' + deMin(ini));
    libre = Math.max(libre, aMin(a.hora) + a.dur);
  });
  return r;
}
function choques(con) {
  var r = [];
  for (var i = 1; i < con.length; i++) {
    var a = con[i - 1], b = con[i];
    if (aMin(b.hora) < aMin(a.hora) + a.dur) r.push('Empalme: ' + a.nom + ' y ' + b.nom);
  }
  return r;
}
function textoHoyEquipo(g, dia, todos) {
  var t = ['👥 El equipo hoy — ' + fecha(dia)], sin = [];
  g.staff.forEach(function (p) {
    if (p.id === PARA && !todos) return;   // en el aviso diario su día va en un mensaje aparte
    var l = delDia(g, p.id, dia), n = p.name.split(' ')[0];
    if (!l.length) return sin.push(n);
    t.push('', n + ' (' + l.length + ')', l.map(linea).join('\n'));
  });
  if (sin.length) t.push('', 'Sin actividades hoy: ' + sin.join(', '));
  return t.join('\n');
}

/* lo planeado de mañana en adelante, para planear: fecha → quién → qué */
function textoProximo(g, hoy, dias) {
  var hasta = sumar(hoy, dias), nom = {}, por = {};
  g.staff.forEach(function (p) { nom[p.id] = p.name.split(' ')[0]; });
  g.acts.forEach(function (a) { if (nom[a.de] && a.dia > hoy && a.dia <= hasta) (por[a.dia] = por[a.dia] || []).push(a); });
  var t = [], largo = 0, fin = hasta, fechas = Object.keys(por).sort();
  for (var i = 0; i < fechas.length; i++) {
    var dia = fechas[i];
    var bloque = fecha(dia) + '\n' + por[dia].sort(function (a, b) { return nom[a.de].localeCompare(nom[b.de]) || (a.hora || '99').localeCompare(b.hora || '99'); })
      .map(function (a) { return '  ' + nom[a.de] + ': ' + linea(a).slice(2); }).join('\n');
    if (largo + bloque.length > 24000) { fin = fechas[i - 1] || hoy; break; }   // que no se dispare el costo
    largo += bloque.length; t.push(bloque);
  }
  return 'LO QUE VIENE (actividades ya planeadas hasta el ' + fecha(fin) + '; después de esa fecha no tienes datos):\n' + (t.join('\n') || 'Nada planeado todavía.');
}

/* fechas de entrega de las tareas abiertas (la misma regla de «vencida» del portal) */
function textoEntregas(g, hoy) {
  var nom = {};
  g.staff.forEach(function (p) { nom[p.id] = p.name.split(' ')[0]; });
  var l = g.entregas.slice().sort(function (a, b) { return a.dia.localeCompare(b.dia); });
  var ven = l.filter(function (e) { return e.dia < hoy; }), deHoy = l.filter(function (e) { return e.dia === hoy; }), pro = l.filter(function (e) { return e.dia > hoy; });
  var fila = function (e) { return '• ' + fecha(e.dia).replace(/^(\S{3})\S*/, '$1') + (e.dia.slice(0, 4) === hoy.slice(0, 4) ? '' : ' ' + e.dia.slice(0, 4)) + ' · ' + (nom[e.de] || 'sin responsable') + ' · ' + e.nom + ' · ' + e.cliente + (e.pausa ? ' (en pausa)' : ''); };
  var bloque = function (titulo, x, max) { return x.length ? '\n' + titulo + ':\n' + x.slice(0, max).map(fila).join('\n') + (x.length > max ? '\n(y ' + (x.length - max) + ' más)' : '') : ''; };
  return 'ENTREGAS DE TAREAS (fecha límite, solo tareas sin terminar de proyectos vigentes): ' + ven.length + ' vencidas, ' + deHoy.length + ' vencen hoy, ' + pro.length + ' próximas.'
    + bloque('Vencidas', ven.slice().reverse(), 120) + bloque('Vencen hoy', deHoy, 60) + bloque('Próximas', pro, 80)
    + '\nActividades agendadas hoy en total: ' + g.acts.filter(function (a) { return a.dia === hoy && nom[a.de]; }).length + '.';
}

var llano = function (s) { return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim(); };
function buscaPersona(g, texto) {
  var q = llano(texto), c = q ? g.staff.filter(function (p) { return llano(p.name) === q || llano(p.name).split(' ')[0] === q; }) : [];
  return c.length === 1 ? c[0] : null;
}
/* pendientes tal cual están en el gestor: tarea → subtarea → sub-subtarea (no lo redacta la IA) */
function textoDetalle(g, hoy, cliente, quien) {
  var nom = {};
  g.staff.forEach(function (p) { nom[p.id] = p.name.split(' ')[0]; });
  var q = llano(cliente).replace(/\s+/g, ''), es = quien ? quien.id : '';
  if (!q && !es) return '';
  var suya = function (s) { return !es || s.personId === es || (s.team || []).indexOf(es) >= 0; };
  var dia = function (d) { return d ? fecha(d).replace(/^(\S{3})\S*/, '$1') + (d.slice(0, 4) === hoy.slice(0, 4) ? '' : ' ' + d.slice(0, 4)) : ''; };
  var sangria = function (n) { return '\u00a0'.repeat(n); };   // el chat no respeta espacios normales
  var fila = function (s, marca, n) {
    var cuando = dia(String(s.date || '').slice(0, 10)) + (/^\d\d:\d\d/.test(s.time || '') ? ' ' + s.time.slice(0, 5) : '');
    return sangria(n) + marca + ' ' + (s.name || '(sin nombre)') + (cuando ? ' · ' + cuando : '') + (!es && nom[s.personId] ? ' · ' + nom[s.personId] : '') + (s.done ? ' ✓' : '');
  };
  var bloques = [], clientes = {};
  g.arbol.forEach(function (t) {
    if (q && llano(t.cliente).replace(/\s+/g, '').indexOf(q) < 0) return;
    var abierta = function (s) { return !s.done && suya(s); };
    var madres = t.subs.filter(function (s) { return !s.parentId || !t.subs.some(function (x) { return x.id === s.parentId; }); });
    var lineas = [];
    madres.forEach(function (m) {
      var hijas = t.subs.filter(function (s) { return s.parentId === m.id && abierta(s); });
      if (!abierta(m) && !hijas.length) return;
      lineas.push(fila(m, '–', 3));
      hijas.forEach(function (h) { lineas.push(fila(h, '·', 8)); });
    });
    if (!lineas.length && (t.hecha || (es && t.de !== es))) return;
    clientes[t.cliente] = 1;
    bloques.push({ cliente: t.cliente, due: t.due || '9999', txt: '▪️ ' + t.nom + (t.due ? ' · vence ' + dia(t.due) + (t.due < hoy && !t.hecha ? ' ⚠️ vencida' : '') : '') + (t.pausa ? ' (en pausa)' : '') + (!es && nom[t.de] ? ' · ' + nom[t.de] : '') + (lineas.length ? '\n' + lineas.join('\n') : '') });
  });
  var varios = Object.keys(clientes).length > 1;
  var titulo = '📋 Pendientes' + (quien ? ' de ' + quien.name.split(' ')[0] : '') + (Object.keys(clientes).length === 1 ? ' en ' + Object.keys(clientes)[0] : '');
  if (!bloques.length) return titulo + ': no encontré pendientes' + (cliente ? ' de «' + cliente + '»' : '') + '.';
  var out = titulo, faltan = 0;
  bloques.sort(function (a, b) { return (varios ? a.cliente.localeCompare(b.cliente) : 0) || a.due.localeCompare(b.due); }).forEach(function (x) {
    var trozo = '\n\n' + (varios ? '[' + x.cliente + '] ' : '') + x.txt;
    if (out.length + trozo.length > 12000) faltan++; else out += trozo;
  });
  return out + (faltan ? '\n\n(Faltan ' + faltan + ' tareas: pídelo por cliente.)' : '');
}
/* tiempos: los suma el sistema, no la IA. q = {persona, cliente, proyecto, tarea, desde, hasta, por} */
function textoTiempos(g, hoy, q, quien) {
  var nom = {};
  g.staff.forEach(function (p) { nom[p.id] = p.name.split(' ')[0]; });
  var p = quien || (q.persona ? buscaPersona(g, q.persona) : null);
  if (!quien && q.persona && !p) return '⏱️ No encontré a «' + q.persona + '».';
  var esFecha = function (d) { return /^\d{4}-\d\d-\d\d$/.test(d || ''); };
  var desde = esFecha(q.desde) ? q.desde : hoy.slice(0, 8) + '01', hasta = esFecha(q.hasta) ? q.hasta : hoy;
  var junto = function (x) { return llano(x).replace(/\s+/g, ''); };
  var toca = function (a, campo) { return !q[campo] || junto(a[campo]).indexOf(junto(q[campo])) >= 0; };
  var l = g.acts.filter(function (a) { return nom[a.de] && (!p || a.de === p.id) && a.dia >= desde && a.dia <= hasta && toca(a, 'cliente') && toca(a, 'proyecto') && toca(a, 'tarea'); });
  var dia = function (d) { return fecha(d).replace(/^(\S{3})\S*/, '$1') + (d.slice(0, 4) === hoy.slice(0, 4) ? '' : ' ' + d.slice(0, 4)); };
  var titulo = '⏱️ Tiempos' + [p && nom[p.id], q.cliente, q.proyecto, q.tarea].filter(Boolean).map(function (x) { return ' · ' + x; }).join('') + ' · ' + (desde === hasta ? dia(desde) : 'del ' + dia(desde) + ' al ' + dia(hasta));
  if (!l.length) return titulo + '\nSin actividades en ese periodo.';
  var horas = function (m) { return m >= 60 ? Math.floor(m / 60) + ' h' + (m % 60 ? ' ' + (m % 60) + ' min' : '') : m + ' min'; };
  var suma = function (x, k) { return x.reduce(function (s, a) { return s + a[k]; }, 0); };
  var hechas = function (x) { return x.filter(function (a) { return a.hecha; }).length; };
  var sin = l.filter(function (a) { return a.hecha && !a.reg; }).length;
  var cab = titulo + '\nTotal: ' + horas(suma(l, 'reg')) + ' registrados · ' + suma(l, 'dur') + ' agendados · ' + hechas(l) + '/' + l.length + ' hechas'
    + (sin ? '\n⚠️ ' + sin + (sin === 1 ? ' hecha' : ' hechas') + ' sin tiempo capturado' : '');
  var filas, por = String(q.por || '');
  var clave = { persona: function (a) { return nom[a.de]; }, cliente: function (a) { return a.cliente; }, proyecto: function (a) { return (a.proyecto || 'Sin proyecto') + ' · ' + a.cliente; }, tarea: function (a) { return a.tarea + ' · ' + a.cliente; }, dia: function (a) { return a.dia; } }[por];
  if (clave) {
    var grupos = {};
    l.forEach(function (a) { var k = clave(a); (grupos[k] = grupos[k] || []).push(a); });
    filas = Object.keys(grupos).sort(function (a, b) { return por === 'dia' ? a.localeCompare(b) : suma(grupos[b], 'reg') - suma(grupos[a], 'reg'); })
      .map(function (k) { var x = grupos[k]; return '• ' + (por === 'dia' ? dia(k) : k) + ' — ' + horas(suma(x, 'reg')) + ' · ' + suma(x, 'dur') + ' agendados · ' + hechas(x) + '/' + x.length; });
  } else {
    filas = l.slice().sort(function (a, b) { return a.dia.localeCompare(b.dia) || (a.hora || '99').localeCompare(b.hora || '99'); }).map(function (a) {
      return '• ' + dia(a.dia) + ' · ' + nom[a.de] + ' · ' + a.nom + ' · ' + a.cliente + ' — ' + (a.reg ? a.reg + (a.dur ? ' de ' + a.dur : '') + ' min' : 'sin tiempo' + (a.dur ? ' (' + a.dur + ' agendados)' : '')) + (a.hecha ? ' ✓' : '');
    });
  }
  var out = cab + '\n';
  for (var i = 0; i < filas.length; i++) {
    if (out.length + filas[i].length > 9000) return out + '\n(y ' + (filas.length - i) + ' renglones más: pide un periodo más corto o agrúpalo)';
    out += '\n' + filas[i];
  }
  return out;
}
var PIDE_DETALLE = 'Para CUALQUIER pregunta de tiempos (cuánto se tardó, si capturó, horas por persona, cliente, proyecto, tarea o día) llena "tiempos" con {"persona":"","cliente":"","proyecto":"","tarea":"","desde":"AAAA-MM-DD","hasta":"AAAA-MM-DD","por":"actividad|persona|cliente|proyecto|tarea|dia"}; deja vacío lo que no filtre. El sistema calcula y pega los números debajo: nunca digas que no tienes los tiempos ni adelantes cifras.\n'
  + 'Si piden el detalle de pendientes (tareas, subtareas, «santo y seña») de un cliente o de una persona, NO los enlistes tú ni los resumas: llena "detalle" con {"cliente":"","persona":""} y en "respuesta" pon solo una frase corta; el sistema pega debajo la lista exacta.\n';
var conDetalle = function (j, g, hoy, quien) {
  var d = j.detalle, extra = d && typeof d === 'object' ? textoDetalle(g, hoy, String(d.cliente || ''), quien || buscaPersona(g, d.persona)) : '';
  var q = j.tiempos;
  return [String(j.respuesta || ''), extra, q && typeof q === 'object' ? textoTiempos(g, hoy, q, quien) : ''].filter(Boolean).join('\n\n');
};

/* ---------- proponer subtareas (Dirección, o el PM en sus proyectos). Aquí no se escribe nada ---------- */
function tareasQuePuede(g, uid) {
  return g.arbol.filter(function (t) { return !t.hecha && (uid === PARA || t.pms.indexOf(uid) >= 0); });
}
function textoParaProponer(g, uid) {
  var l = tareasQuePuede(g, uid);
  if (!l.length) return '';
  return 'Puedes PROPONER subtareas (y sub-subtareas) en las tareas de la lista de abajo. No las creas tú: aparece un botón «Agregar al gestor» y la persona decide. No puedes editar, borrar ni marcar nada.\n'
    + 'Para proponer, llena "subtareas" con {"cliente":"","tarea":"nombre exacto de la lista","items":[{"nombre":"","persona":"","fecha":"AAAA-MM-DD o vacío","madre":"subtarea bajo la que cuelga, o vacío"}]}. Si piden cambios, manda la lista completa otra vez. No inventes personas ni fechas: déjalas vacías.\n'
    + 'PERSONAS: ' + g.staff.map(function (p) { return p.name.split(' ')[0]; }).join(', ') + '\n'
    + 'TAREAS:\n' + l.map(function (t) {
      var madres = t.subs.filter(function (s) { return !s.parentId && !s.done; }).map(function (s) { return s.name; }).slice(0, 8);
      return t.cliente + ' · ' + t.nom + (madres.length ? ' (subtareas: ' + madres.join(' | ') + ')' : '');
    }).slice(0, 250).join('\n') + '\n';
}
function propuesta(j, g, uid) {
  var s = j.subtareas;
  if (!s || !Array.isArray(s.items) || !s.items.length) return null;
  var junto = function (x) { return llano(x).replace(/\s+/g, ''); };
  var c = junto(s.cliente), n = junto(s.tarea);
  var l = tareasQuePuede(g, uid).filter(function (t) { return junto(t.nom) === n && (!c || junto(t.cliente) === c); });
  if (l.length !== 1) return null;
  var t = l[0], nuevas = [];
  var items = s.items.slice(0, 20).filter(function (i) { return i && String(i.nombre || '').trim(); }).map(function (i) {
    var p = buscaPersona(g, i.persona), m = junto(i.madre), vieja = m ? t.subs.filter(function (x) { return !x.parentId && junto(x.name) === m; })[0] : null;
    var nueva = m && !vieja ? nuevas.map(junto).indexOf(m) : -1, madre = vieja ? vieja.name : nueva >= 0 ? nuevas[nueva] : '';
    nuevas.push(madre ? '' : String(i.nombre).trim());   // solo las de primer nivel pueden tener hijas
    return { nombre: String(i.nombre).trim().slice(0, 200), personaId: p ? p.id : '', persona: p ? p.name.split(' ')[0] : '',
      fecha: /^\d{4}-\d\d-\d\d$/.test(i.fecha || '') ? i.fecha : '', madreId: vieja ? vieja.id : '', madre: madre, madreNueva: nueva };
  });
  return items.length ? { tareaId: t.id, tarea: t.nom, cliente: t.cliente, items: items } : null;
}

/* ---------- reporte del equipo (solo ayer) ---------- */
function textoEquipo(g, ahora) {
  var ayer = sumar(iso(ahora), -1), finde = [0, 6].indexOf(diaSemana(ayer)) >= 0;
  var por = {};
  g.staff.forEach(function (p) { por[p.id] = { p: p, n: 0, h: 0, ag: 0, reg: 0, cli: {} }; });
  g.acts.forEach(function (a) {
    var x = por[a.de];
    if (!x || a.dia !== ayer) return;
    x.n++; x.ag += a.dur; x.reg += a.reg;
    if (a.hecha) { x.h++; x.cli[a.cliente] = (x.cli[a.cliente] || 0) + 1; }
  });
  var todos = Object.keys(por).map(function (k) { return por[k]; });
  var activos = todos.filter(function (x) { return x.n; });
  var titulo = '📊 Equipo — ayer ' + fecha(ayer);
  if (!activos.length) return titulo + '\nNadie tuvo actividades.';
  var suma = function (l, k) { return l.reduce(function (s, x) { return s + x[k]; }, 0); };
  var posible = function (reg, gente) { return finde ? '' : ' de ' + miles(gente * JORNADA_MIN) + ' posibles (' + Math.round(reg * 100 / (gente * JORNADA_MIN)) + '%)'; };
  var t = [titulo, 'Total: ' + suma(activos, 'h') + '/' + suma(activos, 'n') + ' · ' + miles(suma(activos, 'reg')) + ' min reg. (' + miles(suma(activos, 'ag')) + ' agendados)' + posible(suma(activos, 'reg'), todos.length)];
  var equipos = [];
  todos.forEach(function (x) { var e = x.p.team || 'Sin área'; if (equipos.indexOf(e) < 0) equipos.push(e); });
  ['Marketing', 'Consulting', 'Sales', 'Directivo', 'Apoyo'].concat(equipos.filter(function (e) { return ['Marketing', 'Consulting', 'Sales', 'Directivo', 'Apoyo'].indexOf(e) < 0; })).forEach(function (eq) {
    var gente = todos.filter(function (x) { return (x.p.team || 'Sin área') === eq; }), con = gente.filter(function (x) { return x.n; });
    if (!con.length) return;
    t.push('', (AREAS[eq] || eq).toUpperCase());
    con.sort(function (a, b) { return b.reg - a.reg; }).forEach(function (x) {
      t.push('• ' + nombre(x) + ' ' + x.h + '/' + x.n + ' actividades = ' + x.reg + ' min registrados (' + x.ag + ' agendados)' + (finde ? '' : ' · ' + Math.round(x.reg * 100 / JORNADA_MIN) + '% de jornada'));
      var c = Object.keys(x.cli).sort(function (a, b) { return x.cli[b] - x.cli[a]; }).map(function (k) { return x.cli[k] + ' ' + k; });
      t.push('    ' + (c.join(' + ') || 'sin hechas'));
    });
    t.push('Total área: ' + suma(con, 'h') + '/' + suma(con, 'n') + ' · ' + miles(suma(con, 'reg')) + ' min reg.' + posible(suma(con, 'reg'), gente.length));
  });
  var al = [];
  var lista = function (etq, l, f) { if (l.length) al.push('• ' + etq + ': ' + l.map(f || nombre).join(', ')); };
  lista('Hizo actividades pero no capturó tiempo', activos.filter(function (x) { return x.h && !x.reg; }));
  lista('Registró menos del 50% de lo agendado', activos.filter(function (x) { return x.ag && x.reg < x.ag / 2; }));
  lista('Pendientes de ayer', activos.filter(function (x) { return x.n > x.h; }), function (x) { return nombre(x) + ' ' + (x.n - x.h); });
  if (!finde) lista('Sin nada agendado ayer', todos.filter(function (x) { return !x.n && ['Marketing', 'Consulting', 'Sales'].indexOf(x.p.team) >= 0; }));
  if (al.length) t.push('', '⚠️ Alertas', al.join('\n'));
  return t.join('\n');
}

/* ---------- portal (llave de servicio) ---------- */
async function db(path, opt) {
  opt = opt || {};
  var key = env('SUPABASE_SERVICE_ROLE_KEY');
  var r = await fetch(env('SUPABASE_URL') + '/rest/v1/' + path, {
    method: opt.method || 'GET', body: opt.body ? JSON.stringify(opt.body) : undefined,
    headers: Object.assign({ apikey: key, Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' }, opt.prefer ? { Prefer: opt.prefer } : {})
  });
  if (!r.ok) throw falla('la base respondió ' + r.status + ' en ' + path.split('?')[0], 500);
  return opt.method ? null : r.json();
}
async function leer(tabla, campos) {
  var out = [];
  for (var desde = 0; ; desde += 1000) {
    var p = await db(tabla + '?select=' + campos + '&order=id.asc&limit=1000&offset=' + desde);
    out = out.concat(p);
    if (p.length < 1000) return out;
  }
}
/* id fijo por día: si el horario se repite, no se duplica el mensaje */
async function enviar(para, texto, id) {
  await db('chat_mensajes?on_conflict=id', { method: 'POST', prefer: 'resolution=ignore-duplicates,return=minimal',
    body: { id: id, de: 'arya', para: para, texto: texto, adjuntos: [], ts: new Date().toISOString(), editado: false, eliminado: false, origen: 'aviso' } });
}

/* ---------- IA y utilidades ---------- */
async function pensar(instruccion, datos) {
  if (!openaiKey()) return '';
  try {
    var r = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + openaiKey() },
      body: JSON.stringify({ model: env('OPENAI_MODEL') || 'gpt-6.1-terra', reasoning_effort: 'none', max_completion_tokens: 300,
        messages: [{ role: 'system', content: 'Eres Arya, asistente de Dirección. Español, directo y sin relleno. ' + instruccion }, { role: 'user', content: datos }] })
    });
    if (!r.ok) { console.warn('OpenAI ' + r.status + ': ' + (await r.text())); return ''; }
    return String((await r.json()).choices[0].message.content || '').trim();
  } catch (e) { console.warn('OpenAI: ' + e.message); return ''; }
}
function iso(d) { return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d); }
function sumar(dia, n) { var d = new Date(dia + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
function diaSemana(dia) { return new Date(dia + 'T12:00:00Z').getUTCDay(); }
function fecha(dia) { return DIAS[diaSemana(dia)] + ' ' + Number(dia.slice(8)) + ' ' + MESES[Number(dia.slice(5, 7)) - 1]; }
function miles(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
function mapa(l) { var m = {}; l.forEach(function (x) { m[x.id] = x; }); return m; }
function nombre(x) { return String(x.p.name || '').split(' ')[0]; }

/* ---------- quién habla ---------- */
var TOPE_DIA = 30, FALLOS_MAX = 5, PASE_DIAS = 30;
async function persona1(uid) {
  var f = await db('personal?select=id,name,password,active&id=eq.' + encodeURIComponent(uid));
  return f[0] && f[0].active !== false && f[0].password ? f[0] : null;
}
async function firma(uid, vence, clave) {
  var enc = new TextEncoder(), k = await crypto.subtle.importKey('raw', enc.encode(env('ARYA_KEY')), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  var bytes = new Uint8Array(await crypto.subtle.sign('HMAC', k, enc.encode(uid + '|' + vence + '|' + clave)));   // cambiar el código anula el pase
  return Array.from(bytes).map(function (x) { return x.toString(16).padStart(2, '0'); }).join('');
}
/* marcas internas (usos del día y códigos fallados) en la misma tabla privada */
async function marcar(tipo, uid) {
  await db('arya_platica', { method: 'POST', prefer: 'return=minimal', body: { id: tipo + '_' + uid + '_' + Date.now() + '_' + Math.floor(Math.random() * 1e6), persona: tipo + ':' + uid, ts: new Date().toISOString(), datos: {} } });
}
async function cuantas(tipo, uid, desde) {
  return (await db('arya_platica?select=id&persona=eq.' + tipo + ':' + encodeURIComponent(uid) + '&ts=gte.' + desde + '&limit=60')).length;
}
async function entrar(b) {
  var uid = String(b.uid || '');
  if (await cuantas('fallo', uid, new Date(Date.now() - 15 * 60000).toISOString()) >= FALLOS_MAX) throw falla('Demasiados intentos. Espera 15 minutos.', 429);
  var p = await persona1(uid);
  if (!p || p.password !== String(b.pin || '')) { await marcar('fallo', uid); throw falla('No autorizado', 401); }
  var vence = Date.now() + PASE_DIAS * 86400000;
  return { pase: uid + '|' + vence + '|' + await firma(uid, vence, p.password) };
}
/* Dirección entra con ARYA_KEY; el equipo, con el pase que recibió al escribir su código */
async function quien(b, req) {
  if (!env('ARYA_KEY')) throw falla('No autorizado', 401);
  if (req.headers.get('x-arya-key') === env('ARYA_KEY')) return PARA;
  var t = String(b.pase || '').split('|'), p = t.length === 3 && Number(t[1]) > Date.now() ? await persona1(t[0]) : null;
  if (!p || t[2] !== await firma(t[0], Number(t[1]), p.password)) throw falla('No autorizado', 401);
  return p.id;
}

/* ---------- platicar ---------- */
async function leerManual() {
  try { var m = (await db('arya_manual?select=texto&limit=1'))[0]; return m ? String(m.texto) : ''; } catch (e) { console.warn('manual: ' + e.message); return ''; }
}
async function conversar(sistema, b) {
  var previos = (Array.isArray(b.historial) ? b.historial : []).slice(-12).map(function (m) { return { role: m.role === 'assistant' ? 'assistant' : 'user', content: String(m.content || '').slice(0, 3000) }; });
  var r = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + openaiKey() },
    body: JSON.stringify({ model: env('OPENAI_MODEL') || 'gpt-6.1-terra', reasoning_effort: 'none', max_completion_tokens: 1800, response_format: { type: 'json_object' },
      messages: [{ role: 'system', content: sistema }].concat(previos, [{ role: 'user', content: String(b.texto || '').slice(0, 3000) }]) })
  });
  if (!r.ok) throw falla('OpenAI respondió ' + r.status + ': ' + (await r.text()).slice(0, 300), 502);
  var t = String((await r.json()).choices[0].message.content || '');
  try { return JSON.parse(t); } catch (e) { return { respuesta: t }; }
}
var fijo = function (t) { return { respuesta: t, mensaje: '', regla: '', paraId: '', para: '' }; };
var comando = function (b) { return String(b.texto || '').trim().toLowerCase().replace('ñ', 'n'); };

/* alguien del equipo: al modelo solo le llegan SUS datos */
async function platicarPersona(b, ahora, uid) {
  var cmd = comando(b);
  if (cmd === '/equipo') return fijo('El reporte del equipo es solo para Dirección.');
  if (!openaiKey()) throw falla('Arya no está disponible: avisa a Dirección.', 500);
  var hoyReal = iso(new Date());
  if (await cuantas('uso', uid, hoyReal + 'T06:00:00Z') >= TOPE_DIA) throw falla('Ya usaste tus ' + TOPE_DIA + ' mensajes de hoy. Mañana seguimos.', 429);
  await marcar('uso', uid);
  var todo = await gestor(), hoy = iso(ahora), ayer = sumar(hoy, -1);
  var yo = todo.staff.filter(function (p) { return p.id === uid; })[0], jefe = todo.staff.filter(function (p) { return p.id === PARA; })[0];
  if (!yo) throw falla('No autorizado', 401);
  if (cmd === '/midia') return fijo(await textoDia(todo, uid, hoy, false));
  if (cmd === '/manana') return fijo(await textoDia(todo, uid, sumar(hoy, 1), true));
  var suyo = function (x) { return x.de === uid; };
  var g = { staff: [yo], acts: todo.acts.filter(suyo), entregas: todo.entregas.filter(suyo) };
  var deAyer = delDia(g, uid, ayer).map(function (a) { return linea(a) + (a.hecha ? ' [' + a.reg + ' min registrados]' : ' [pendiente]'); }).join('\n');
  var manual = await leerManual();
  var sistema = 'Eres Arya, asistente de Grupo Nuwek. Español, directa y sin relleno. Hoy es ' + fecha(hoy) + '.\n'
    + (manual ? '\nTU PERSONALIDAD (las reglas de abajo mandan sobre ella):\n' + manual + '\n\nREGLAS:\n' : '')
    + 'Quien te habla es ' + yo.name + ', integrante del equipo (no es Dirección): aplica el trato operativo.\n'
    + 'Solo tienes SUS actividades, tiempos y entregas. Si pregunta por otra persona o por análisis del equipo, di que eso lo ve Dirección. No opines de compañeros. Nada de finanzas ni contraseñas.\n'
    + (textoParaProponer(todo, uid) || 'No puedes cambiar datos ni agregar tareas.\n')
    + 'Si quiere avisarle algo a ' + (jefe ? jefe.name.split(' ')[0] : 'Dirección') + ', pon en "mensaje" el aviso tal como lo diría esa persona y explica que al tocar Enviar le llega. Tú no envías nada.\n'
    + PIDE_DETALLE + 'Contesta en JSON: {"respuesta":"lo que le dices","mensaje":"aviso para Dirección o vacío","detalle":null,"tiempos":null' + (tareasQuePuede(todo, uid).length ? ',"subtareas":null' : '') + '}.\n'
    + '\n' + textoHoyEquipo(g, hoy, true).replace('El equipo hoy', 'Tu día de hoy') + '\n\nAyer:\n' + (deAyer || 'Sin actividades.')
    + '\n\n' + textoProximo(g, hoy, 60) + '\n\n' + textoEntregas(g, hoy);
  var j = await conversar(sistema, b), aviso = String(j.mensaje || '');
  return { subtareas: propuesta(j, todo, uid), respuesta: conDetalle(j, todo, hoy, yo), mensaje: aviso, regla: '', paraId: aviso ? PARA : '', para: aviso ? (jefe ? jefe.name : 'Dirección') : '' };
}

async function platicar(b, ahora) {
  var cmd = comando(b);
  if (cmd === '/equipo')   // el reporte sale exacto, sin gastar IA
    return fijo(textoEquipo(await gestor(), ahora) + '\n\n¿A quién le mando mensaje de Arya y sobre qué?');
  if (cmd === '/midia') return fijo(await textoDia(await gestor(), PARA, iso(ahora), false));
  if (cmd === '/manana') return fijo(await textoDia(await gestor(), PARA, sumar(iso(ahora), 1), true));
  if (!openaiKey()) throw falla('Falta el secreto OPENAI_API_KEY en Supabase (Edge Functions → Secrets).', 500);
  var g = await gestor(), hoy = iso(ahora), ayer = sumar(hoy, -1), memoria = [];
  try { memoria = await db('arya_memoria?select=texto&order=id.desc&limit=200'); } catch (e) { console.warn('memoria: ' + e.message); }
  var esRegla = function (m) { return String(m.texto).indexOf('REGLA: ') === 0; };
  var reglas = memoria.filter(esRegla).reverse().map(function (m) { return '- ' + String(m.texto).slice(7); });   // la más nueva al final
  var ejemplos = memoria.filter(function (m) { return !esRegla(m); }).slice(0, 15);
  var manual = await leerManual();
  var detalle = g.staff.map(function (p) {
    var l = delDia(g, p.id, ayer);
    return l.length ? p.name + ' (ayer): ' + l.map(function (a) { return a.nom + ' · ' + a.cliente + (a.hecha ? ' [hecha, ' + a.reg + ' min]' : ' [pendiente]'); }).join('; ') : '';
  }).filter(Boolean).join('\n');
  var sistema = 'Eres Arya, asistente de Dirección de Grupo Nuwek. Español, directa y sin relleno. Hoy es ' + fecha(hoy) + '.\n'
    + (manual ? '\nTU PERSONALIDAD (síguela al hablar y al redactar; las reglas de abajo mandan sobre ella):\n' + manual + '\n\nREGLAS:\n' : '')
    + 'Quien te habla es ' + (g.staff.filter(function (p) { return p.id === PARA; })[0] || { name: 'Dirección' }).name + ' (Dirección): «yo» y «mi día» se refieren a esa persona.\n'
    + 'Puedes ayudar a planear (días más libres, quién está cargado). No creas ni mueves actividades por tu cuenta.\n'
    + textoParaProponer(g, PARA)
    + 'Solo hablas de actividades, tiempos, pendientes, clientes y proyectos, y SOLO con los datos de abajo; si no están, dilo. No das finanzas ni contraseñas y no puedes cambiar datos.\n'
    + 'Cuando te pidan un mensaje para alguien, redáctalo en voz de Arya (saluda diciendo «soy Arya»), amable, con el párrafo de acción al final separado por una línea en blanco. Tú no envías nada: Dirección revisa y envía.\n'
    + 'Contesta en JSON: {"respuesta":"lo que le dices a Dirección","para":"nombre de la persona o vacío","mensaje":"borrador del mensaje o vacío","regla":"preferencia nueva o vacío","detalle":null,"subtareas":null,"tiempos":null}.\n'
    + PIDE_DETALLE
    + 'Si Dirección pide algo sobre cómo quiere que respondas o redactes de aquí en adelante, cúmplelo y ponlo en "regla" como una instrucción corta (sin nombres de clientes ni datos). No la repitas si ya está abajo. Tú no la guardas: Dirección confirma.\n'
    + (reglas.length ? '\nREGLAS QUE DIRECCIÓN TE HA PUESTO (cúmplelas; si dos se contradicen, gana la de más abajo):\n' + reglas.join('\n') + '\n' : '')
    + (ejemplos.length ? '\nMensajes que a Dirección le gustaron (imita su estilo):\n' + ejemplos.map(function (m) { return '---\n' + m.texto; }).join('\n') + '\n' : '')
    + '\nEQUIPO: ' + g.staff.map(function (p) { return p.name; }).join(', ')
    + '\n\n' + textoEquipo(g, ahora) + '\n\nDetalle de actividades de ayer:\n' + detalle + '\n\n' + textoHoyEquipo(g, hoy, true) + '\n\n' + textoProximo(g, hoy, 60) + '\n\n' + textoEntregas(g, hoy);
  var j = await conversar(sistema, b);
  var cand = buscaPersona(g, j.para);
  return { subtareas: propuesta(j, g, PARA), respuesta: conDetalle(j, g, hoy), mensaje: String(j.mensaje || ''), regla: String(j.regla || ''), paraId: cand ? cand.id : '', para: cand ? cand.name : String(j.para || '') };
}

/* ---------- entrada ---------- */
Deno.serve(async function (req) {
  var cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-arya-key', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
  var json = function (b, s) { return new Response(JSON.stringify(b), { status: s || 200, headers: Object.assign({ 'Content-Type': 'application/json' }, cors) }); };
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'Solo POST' }, 405);
  try {
    var b = await req.json().catch(function () { return {}; });
    if (b.action === 'entrar') return json(await entrar(b));
    var yo = await quien(b, req);
    var ahora = b.ahora ? new Date(b.ahora) : new Date();
    if (b.action === 'platicar') return json(yo === PARA ? await platicar(b, ahora) : await platicarPersona(b, ahora, yo));
    if (b.action === 'avisar') {
      var aviso = String(b.texto || '').trim().slice(0, 2000), p0 = await persona1(yo);
      if (!aviso || yo === PARA) throw falla('No hay aviso que mandar.');
      await enviar(PARA, '📩 ' + String(p0.name).split(' ')[0] + ' me pidió avisarte:\n\n' + aviso, 'arya_aviso_' + yo + '_' + Date.now());
      return json({ ok: true });
    }
    if (yo !== PARA && b.action !== 'platica_leer' && b.action !== 'platica_guardar') throw falla('Solo Dirección.', 403);
    if (b.action === 'recordar') {
      var texto = String(b.texto || '').trim().slice(0, 2000);
      if (!texto) throw falla('No hay nada que recordar.');
      await db('arya_memoria', { method: 'POST', prefer: 'return=minimal', body: { texto: (b.tipo === 'regla' ? 'REGLA: ' : '') + texto } });
      return json({ ok: true });
    }
    if (b.action === 'platica_leer') {   // lo platicado, para verlo en cualquier pestaña o equipo
      var filas = await db('arya_platica?select=id,ts,datos&persona=eq.' + encodeURIComponent(yo) + '&order=ts.desc&limit=30');
      filas.forEach(function (x) { if (yo !== PARA) x.id = String(x.id).replace(yo + ':', ''); });
      return json({ platicas: filas.sort(function (x, y) { return String(x.ts).localeCompare(String(y.ts)); }) });
    }
    if (b.action === 'platica_guardar') {
      if (!b.id || !b.datos || JSON.stringify(b.datos).length > 20000) throw falla('Plática no válida.');
      await db('arya_platica?on_conflict=id', { method: 'POST', prefer: 'resolution=merge-duplicates,return=minimal', body: { id: (yo === PARA ? '' : yo + ':') + String(b.id), persona: yo, ts: b.ts, datos: b.datos } });
      return json({ ok: true });
    }
    if (b.momento === 'manana') await manana(ahora);
    else if (b.momento === 'noche') await noche(ahora);
    else throw falla('momento debe ser manana o noche');
    return json({ ok: true });
  } catch (e) { return json({ error: e.message }, e.status || 500); }
});
