// Arya diaria (Supabase Edge Function): agenda y reporte del equipo en el chat de Arya del portal.
// Secretos: OPENAI_API_KEY, GOOGLE_CLIENT_SECRET, ARYA_EMAIL (el correo del calendario), ARYA_KEY (contraseña de los horarios).
// SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY los pone Supabase solo. «Verify JWT» va APAGADO: la función revisa lo suyo.
// Los números salen del portal y del calendario; la IA solo redacta el «foco» / «qué preparar».
var env = function (k) { return Deno.env.get(k) || ''; };
var CLIENT_ID = '750897224529-ubbga1c9ioo28s2lh8a30l637c187lcn.apps.googleusercontent.com';   // el mismo del portal
var PARA = 'u_car';
var JORNADA_MIN = 450;
var DIAS = ['domingo','lunes','martes','miércoles','jueves','viernes','sábado'];
var MESES = ['ene','feb','mar','abr','may','jun','jul','ago','sep','oct','nov','dic'];
var AREAS = { Consulting: 'Consultoría', Sales: 'Ventas' };
var CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-arya-key', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
var falla = function (msg, status) { var e = new Error(msg); e.status = status || 400; return e; };

async function manana(d) {
  var hoy = iso(d);
  var a;
  try { a = await textoAgenda(hoy, false); } catch (e) { a = '☀️ No pude leer tu agenda: ' + e.message; }
  await enviar(a, 'arya_brief_' + hoy);
  var t;
  try { t = await textoEquipo(d); } catch (e) { t = '📊 No pude generar el reporte del equipo: ' + e.message; }
  await enviar(t, 'arya_equipo_' + hoy);
}
async function noche(d) {
  var sig = sumar(iso(d), 1), a;
  try { a = await textoAgenda(sig, true); } catch (e) { a = '🌙 No pude leer tu agenda de mañana: ' + e.message; }
  await enviar(a, 'arya_manana_' + sig);
}

/* ---------- agenda ---------- */
async function textoAgenda(dia, esNoche) {
  var desde = new Date(dia + 'T00:00:00-06:00'), hasta = new Date(sumar(dia, 1) + 'T00:00:00-06:00');
  var evs = await eventos(desde, hasta);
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
    var ia = await pensar(esNoche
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
async function textoEquipo(ahora) {
  var ayer = sumar(iso(ahora), -1), finde = [0, 6].indexOf(diaSemana(ayer)) >= 0;
  var staff = (await leer('personal', 'id,name,team,active')).filter(function (p) { return p.active !== false; });
  var clientes = mapa((await leer('clientes', 'id,name'))), proyectos = mapa((await leer('proyectos', 'id,cliente_id')));
  var por = {};
  staff.forEach(function (p) { por[p.id] = { p: p, n: 0, h: 0, ag: 0, reg: 0, cli: {} }; });
  (await leer('tareas', 'id,proyecto_id,subtasks')).forEach(function (t) {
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
async function enviar(texto, id) {
  await db('chat_mensajes?on_conflict=id', { method: 'POST', prefer: 'resolution=ignore-duplicates,return=minimal',
    body: { id: id, de: 'arya', para: PARA, texto: texto, adjuntos: [], ts: new Date().toISOString(), editado: false, eliminado: false, origen: 'aviso' } });
}

/* ---------- Google Calendar ---------- */
async function token(params) {
  var r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(Object.assign({ client_id: CLIENT_ID, client_secret: env('GOOGLE_CLIENT_SECRET') }, params)).toString() });
  var d = await r.json();
  if (!r.ok) throw falla('Google: ' + (d.error_description || d.error || r.status));
  return d;
}
async function google(url, acceso) {
  var r = await fetch('https://www.googleapis.com/calendar/v3/' + url, { headers: { Authorization: 'Bearer ' + acceso } });
  if (!r.ok) throw falla('el calendario respondió ' + r.status, 502);
  return r.json();
}
/* se conecta una vez, desde arya-conectar.html: solo se acepta el calendario de ARYA_EMAIL */
async function conectar(code) {
  var d = await token({ code: code, grant_type: 'authorization_code', redirect_uri: 'postmessage' });
  var cal = await google('calendars/primary', d.access_token);
  if (!env('ARYA_EMAIL') || String(cal.id).toLowerCase() !== env('ARYA_EMAIL').toLowerCase()) throw falla('Ese calendario no es el de Dirección (revisa ARYA_EMAIL).', 403);
  if (!d.refresh_token) throw falla('Google no entregó el permiso permanente. Quita el acceso del portal en tu cuenta de Google y vuelve a conectar.');
  await db('arya_google?on_conflict=id', { method: 'POST', prefer: 'resolution=merge-duplicates,return=minimal',
    body: { id: PARA, refresh_token: d.refresh_token, email: cal.id, updated_at: new Date().toISOString() } });
  return { email: cal.id };
}
async function eventos(desde, hasta) {
  var fila = (await db('arya_google?id=eq.' + PARA + '&select=refresh_token'))[0];
  if (!fila) throw falla('falta conectar tu calendario (arya-conectar.html)');
  var acceso = (await token({ refresh_token: fila.refresh_token, grant_type: 'refresh_token' })).access_token;
  var cals = (await google('users/me/calendarList', acceso)).items.filter(function (c) { return c.selected && !c.hidden; });
  var out = [];
  for (var i = 0; i < cals.length; i++) {
    var d = await google('calendars/' + encodeURIComponent(cals[i].id) + '/events?singleEvents=true&maxResults=250&timeMin=' + desde.toISOString() + '&timeMax=' + hasta.toISOString(), acceso);
    (d.items || []).forEach(function (e) {
      if (e.status === 'cancelled') return;
      var todo = !e.start.dateTime;
      var ini = new Date(e.start.dateTime || e.start.date + 'T00:00:00-06:00'), fin = new Date(e.end.dateTime || e.end.date + 'T00:00:00-06:00');
      out.push({ getTitle: function () { return e.summary || '(sin título)'; }, getStartTime: function () { return ini; }, getEndTime: function () { return fin; },
        getLocation: function () { return e.location || e.hangoutLink || ''; }, isAllDayEvent: function () { return todo; } });
    });
  }
  return out;
}

/* ---------- IA y utilidades ---------- */
async function pensar(instruccion, datos) {
  if (!env('OPENAI_API_KEY')) return '';
  try {
    var r = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + env('OPENAI_API_KEY') },
      body: JSON.stringify({ model: env('OPENAI_MODEL') || 'gpt-6.1-terra', reasoning_effort: 'none', max_completion_tokens: 300,
        messages: [{ role: 'system', content: 'Eres Arya, asistente de Dirección. Español, directo y sin relleno. ' + instruccion }, { role: 'user', content: datos }] })
    });
    if (!r.ok) { console.warn('OpenAI ' + r.status + ': ' + (await r.text())); return ''; }
    return String((await r.json()).choices[0].message.content || '').trim();
  } catch (e) { console.warn('OpenAI: ' + e.message); return ''; }
}
function iso(d) { return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d); }
function hora(d) { return new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Mexico_City', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(d); }
function sumar(dia, n) { var d = new Date(dia + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
function diaSemana(dia) { return new Date(dia + 'T12:00:00Z').getUTCDay(); }
function fecha(dia) { return DIAS[diaSemana(dia)] + ' ' + Number(dia.slice(8)) + ' ' + MESES[Number(dia.slice(5, 7)) - 1]; }
function miles(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
function mapa(l) { var m = {}; l.forEach(function (x) { m[x.id] = x; }); return m; }
function nombre(x) { return String(x.p.name || '').split(' ')[0]; }

/* ---------- entrada ---------- */
Deno.serve(async function (req) {
  var json = function (b, s) { return new Response(JSON.stringify(b), { status: s || 200, headers: Object.assign({ 'Content-Type': 'application/json' }, CORS) }); };
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'Solo POST' }, 405);
  try {
    var b = await req.json().catch(function () { return {}; });
    if (b.action === 'conectar') return json(await conectar(String(b.code || '')));
    if (!env('ARYA_KEY') || req.headers.get('x-arya-key') !== env('ARYA_KEY')) throw falla('No autorizado', 401);
    var ahora = b.ahora ? new Date(b.ahora) : new Date();
    if (b.momento === 'manana') await manana(ahora);
    else if (b.momento === 'noche') await noche(ahora);
    else throw falla('momento debe ser manana o noche');
    return json({ ok: true });
  } catch (e) { return json({ error: e.message }, e.status || 500); }
});
