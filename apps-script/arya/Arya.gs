/**
 * Arya diaria: agenda y reporte del equipo en el chat de Arya del portal.
 * Vive en script.google.com (cuenta de Dirección). La clave de OpenAI va en Propiedades del script: OPENAI_API_KEY.
 * Los números salen del portal y del calendario; la IA solo redacta el «foco» / «qué preparar».
 */
var TZ = 'America/Mexico_City';
var SB_URL = 'https://wxxuxaodpikkelrjkacs.supabase.co/rest/v1/';
var SB_KEY = 'sb_publishable_jkSQwyt_z7o9bAdOD8XgOw_ruAPWS8t';   // la llave pública del portal
var PARA = 'u_car';
var JORNADA_MIN = 450;
var MODELO = 'gpt-6.1-terra';   // se puede cambiar con la propiedad OPENAI_MODEL
var DIAS = ['domingo','lunes','martes','miércoles','jueves','viernes','sábado'];
var MESES = ['ene','feb','mar','abr','may','jun','jul','ago','sep','oct','nov','dic'];
var AREAS = { Consulting: 'Consultoría', Sales: 'Ventas' };

/* ---------- se corren solas ---------- */
function manana(ahora) {
  var d = ahora instanceof Date ? ahora : new Date(), hoy = iso(d);
  enviar(textoAgenda(hoy, false), 'arya_brief_' + hoy);
  var t;
  try { t = textoEquipo(d); }
  catch (e) { t = '📊 No pude generar el reporte del equipo: ' + e.message; }
  enviar(t, 'arya_equipo_' + hoy);
}
function noche(ahora) {
  var d = ahora instanceof Date ? ahora : new Date(), sig = sumar(iso(d), 1);
  enviar(textoAgenda(sig, true), 'arya_manana_' + sig);
}

/* ---------- se corren a mano ---------- */
function instalar() {
  ScriptApp.getProjectTriggers().forEach(function (t) { ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('manana').timeBased().everyDays(1).atHour(5).nearMinute(50).inTimezone(TZ).create();
  ScriptApp.newTrigger('noche').timeBased().everyDays(1).atHour(19).nearMinute(45).inTimezone(TZ).create();
}
function probar() {
  var d = new Date(), marca = '_prueba_' + d.getTime();
  enviar(textoAgenda(iso(d), false), 'arya_brief' + marca);
  enviar(textoEquipo(d), 'arya_equipo' + marca);
}

/* ---------- agenda ---------- */
function textoAgenda(dia, esNoche) {
  var desde = new Date(dia + 'T00:00:00-06:00'), hasta = new Date(sumar(dia, 1) + 'T00:00:00-06:00');
  var evs = [];
  CalendarApp.getAllCalendars().filter(function (c) { return c.isSelected() && !c.isHidden(); })
    .forEach(function (c) { evs = evs.concat(c.getEvents(desde, hasta)); });
  var todo = evs.filter(function (e) { return e.isAllDayEvent(); });
  var con = evs.filter(function (e) { return !e.isAllDayEvent(); }).sort(function (a, b) { return a.getStartTime() - b.getStartTime(); });
  var t = [(esNoche ? '🌙 Brief de mañana — ' : '☀️ Brief de hoy — ') + fecha(dia)];
  if (!evs.length) t.push('', 'Sin eventos en el calendario.');
  if (esNoche && con.length) t.push('', 'Primer compromiso: ' + hora(con[0].getStartTime()) + ' · ' + con[0].getTitle());
  if (con.length) {
    t.push('');
    con.forEach(function (e) { t.push('• ' + hora(e.getStartTime()) + '–' + hora(e.getEndTime()) + ' · ' + e.getTitle() + (e.getLocation() ? ' · ' + e.getLocation() : '')); });
  }
  if (todo.length) { t.push('', 'Pendientes del día:'); todo.forEach(function (e) { t.push('• ' + e.getTitle()); }); }
  if (!esNoche) {
    var libre = huecos(con, new Date(dia + 'T08:00:00-06:00'), new Date(dia + 'T19:00:00-06:00'));
    if (libre.length) t.push('', 'Huecos libres: ' + libre.join(', '));
  }
  var alertas = choques(con);
  if (alertas.length) t.push('', '⚠️ ' + alertas.join('\n⚠️ '));
  if (evs.length) {
    var ia = pensar(esNoche
      ? 'Di en máximo 3 viñetas qué conviene dejar preparado esta noche, SOLO a partir de estos títulos. Si no se deduce nada, responde «Nada en particular».'
      : 'Di en máximo 2 líneas las 1 o 2 cosas más importantes del día según esta agenda. No inventes datos.', t.join('\n'));
    if (ia) t.push('', (esNoche ? 'Preparar hoy en la noche: ' : 'Foco del día: ') + ia);
  }
  return t.join('\n');
}
function huecos(evs, ini, fin) {
  var r = [], libre = ini;
  evs.concat([{ getStartTime: function () { return fin; }, getEndTime: function () { return fin; } }]).forEach(function (e) {
    var a = e.getStartTime() < fin ? e.getStartTime() : fin;
    if (a - libre >= 3600000) r.push(hora(libre) + '–' + hora(a));
    if (e.getEndTime() > libre) libre = e.getEndTime();
  });
  return r;
}
function choques(evs) {
  var r = [];
  for (var i = 1; i < evs.length; i++) {
    var a = evs[i - 1], b = evs[i];
    if (b.getStartTime() < a.getEndTime()) r.push('Empalme: ' + a.getTitle() + ' y ' + b.getTitle());
    else if (b.getStartTime() - a.getEndTime() === 0) r.push('Sin descanso entre ' + a.getTitle() + ' y ' + b.getTitle());
  }
  return r;
}

/* ---------- reporte del equipo (solo ayer) ---------- */
function textoEquipo(ahora) {
  var ayer = sumar(iso(ahora), -1), finde = [0, 6].indexOf(diaSemana(ayer)) >= 0;
  var staff = leer('personal', 'id,name,team,active').filter(function (p) { return p.active !== false; });
  var clientes = mapa(leer('clientes', 'id,name')), proyectos = mapa(leer('proyectos', 'id,cliente_id'));
  var por = {};
  staff.forEach(function (p) { por[p.id] = { p: p, n: 0, h: 0, ag: 0, reg: 0, cli: {} }; });
  leer('tareas', 'id,proyecto_id,subtasks').forEach(function (t) {
    (t.subtasks || []).forEach(function (s) {
      var x = por[s.personId];
      if (!x || s.unida || String(s.date || '').slice(0, 10) !== ayer) return;
      x.n++; x.ag += Number(s.durMin) || 0; x.reg += Number(s.timeSpent) || 0;
      if (s.done) {
        x.h++;
        var pr = proyectos[t.proyecto_id], c = pr && clientes[pr.cliente_id], nom = c ? c.name : 'Interno';
        x.cli[nom] = (x.cli[nom] || 0) + 1;
      }
    });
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

/* ---------- portal, IA y utilidades ---------- */
function leer(tabla, campos) {
  var out = [];
  for (var desde = 0; ; desde += 1000) {
    var r = UrlFetchApp.fetch(SB_URL + tabla + '?select=' + campos + '&order=id.asc&limit=1000&offset=' + desde,
      { headers: { apikey: SB_KEY, Authorization: 'Bearer ' + SB_KEY }, muteHttpExceptions: true });
    if (r.getResponseCode() !== 200) throw new Error('el portal respondió ' + r.getResponseCode() + ' al leer ' + tabla);
    var p = JSON.parse(r.getContentText());
    out = out.concat(p);
    if (p.length < 1000) return out;
  }
}
/* id fijo por día: si Google repite la ejecución, no se duplica el mensaje */
function enviar(texto, id) {
  var r = UrlFetchApp.fetch(SB_URL + 'chat_mensajes?on_conflict=id', {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { apikey: SB_KEY, Authorization: 'Bearer ' + SB_KEY, Prefer: 'resolution=ignore-duplicates,return=minimal' },
    payload: JSON.stringify({ id: id, de: 'arya', para: PARA, texto: texto, adjuntos: [], ts: new Date().toISOString(), editado: false, eliminado: false, origen: 'aviso' })
  });
  if (r.getResponseCode() >= 300) throw new Error('No se pudo dejar el mensaje en el chat: ' + r.getContentText());
}
function pensar(instruccion, datos) {
  var props = PropertiesService.getScriptProperties(), key = props.getProperty('OPENAI_API_KEY');
  if (!key) return '';
  try {
    var r = UrlFetchApp.fetch('https://api.openai.com/v1/chat/completions', {
      method: 'post', contentType: 'application/json', muteHttpExceptions: true, headers: { Authorization: 'Bearer ' + key },
      payload: JSON.stringify({ model: props.getProperty('OPENAI_MODEL') || MODELO, reasoning_effort: 'none', max_completion_tokens: 300,
        messages: [{ role: 'system', content: 'Eres Arya, asistente de Dirección. Español, directo y sin relleno. ' + instruccion }, { role: 'user', content: datos }] })
    });
    if (r.getResponseCode() !== 200) { console.warn('OpenAI: ' + r.getContentText()); return ''; }
    return String(JSON.parse(r.getContentText()).choices[0].message.content || '').trim();
  } catch (e) { console.warn('OpenAI: ' + e.message); return ''; }
}
function iso(d) { return Utilities.formatDate(d, TZ, 'yyyy-MM-dd'); }
function hora(d) { return Utilities.formatDate(d, TZ, 'HH:mm'); }
function sumar(dia, n) { var d = new Date(dia + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
function diaSemana(dia) { return new Date(dia + 'T12:00:00Z').getUTCDay(); }
function fecha(dia) { return DIAS[diaSemana(dia)] + ' ' + Number(dia.slice(8)) + ' ' + MESES[Number(dia.slice(5, 7)) - 1]; }
function miles(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
function mapa(l) { var m = {}; l.forEach(function (x) { m[x.id] = x; }); return m; }
function nombre(x) { return String(x.p.name || '').split(' ')[0]; }
