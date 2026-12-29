const test = require('node:test');
const assert = require('node:assert');
const C = require('../js/gestion/chat-core.js');

test('chLive escapa el HTML y activa ligas sin el punto final', () => {
  const h = C.chLive('<b>x</b> https://a.com/x.\nlinea2');
  assert.ok(!h.includes('<b>'));
  assert.ok(h.includes('&lt;b&gt;'));
  assert.ok(h.includes('<a href="https://a.com/x" target="_blank" rel="noopener">https://a.com/x</a>.'));
  assert.ok(h.includes('<br>'));
});
test('chLive no deja pasar comillas dentro de la liga', () => {
  const h = C.chLive('https://a.com/"onmouseover="x');
  assert.ok(!/href="[^"]*"onmouseover/.test(h));
});
test('chGuess clasifica por palabras', () => {
  assert.strictEqual(C.chGuess('Dile a Dani que revise esto'), 'msg');
  assert.strictEqual(C.chGuess('Mandar la propuesta el viernes'), 'act');
  assert.strictEqual(C.chGuess('Revisar con Eva sus pendientes de la web'), 'palo');
  assert.strictEqual(C.chGuess('Se me ocurre cambiar el logo'), 'nota');
});
test('chValidate pide lo que falta', () => {
  const ctx = { canAssign: false, hasTasks: true, me: 'u1' };
  assert.match(C.chValidate({ k: 'palo', t: 'x', c: '', p: '' }, ctx), /cliente y proyecto/);
  assert.match(C.chValidate({ k: 'act', t: 'x', c: 'c', p: 'p', a: '', d: '2026-12-07', r: 'u1' }, ctx), /tarea/);
  assert.match(C.chValidate({ k: 'act', t: 'x', c: 'c', p: 'p', a: 't', d: '', r: 'u1' }, ctx), /fecha/);
  assert.match(C.chValidate({ k: 'palo', t: 'x', c: 'c', p: 'p', r: 'u2' }, ctx), /otras personas/);
  assert.strictEqual(C.chValidate({ k: 'palo', t: 'x', c: 'c', p: 'p', r: 'u1' }, ctx), '');
  assert.strictEqual(C.chValidate({ k: 'palo', t: 'x', c: 'c', p: 'p', r: 'u2' }, { ...ctx, canAssign: true }), '');
  assert.match(C.chValidate({ k: 'nota', t: '   ' }, ctx), /texto/);
  assert.match(C.chValidate({ k: 'act', t: 'x', c: 'c', p: 'p', a: 't', d: '2026-12-07', r: 'u1' }, { ...ctx, hasTasks: false }), /no tiene tareas/);
});
test('chGroupPalos agrupa por cliente y proyecto', () => {
  const g = C.chGroupPalos([
    { id: 1, cliente: 'A', proyecto: 'P1' }, { id: 2, cliente: 'A', proyecto: 'P2' },
    { id: 3, cliente: 'B', proyecto: 'P1' }, { id: 4, cliente: 'A', proyecto: 'P1' }]);
  assert.strictEqual(g.length, 2);
  assert.strictEqual(g[0].cliente, 'A');
  assert.strictEqual(g[0].proyectos[0].items.length, 2);
});
test('chStatus muestra enviado o leído con hora', () => {
  assert.strictEqual(C.chStatus({}), 'Enviado');
  assert.match(C.chStatus({ leido_ts: '2026-12-07T16:32:00.000Z' }), /^Leído \d{2}:\d{2}$/);
});
test('chMarkEdited / chMarkDeleted', () => {
  assert.deepStrictEqual(C.chMarkEdited({ texto: 'a', leido_ts: 'x' }, 'b'), { texto: 'b', leido_ts: 'x', editado: true });
  const d = C.chMarkDeleted({ texto: 'a', adjuntos: [1] });
  assert.strictEqual(d.eliminado, true);
  assert.strictEqual(d.texto, '');
  assert.deepStrictEqual(d.adjuntos, []);
});
test('chUnread cuenta solo lo recibido sin leer y sin eliminar', () => {
  const m = [{ para: 'me', de: 'x' }, { para: 'me', de: 'x', leido_ts: 'z' }, { para: 'x', de: 'me' }, { para: 'me', de: 'x', eliminado: true }];
  assert.strictEqual(C.chUnread(m, 'me'), 1);
});
test('chMerge no duplica por id y respeta lo más nuevo', () => {
  const r = C.chMerge([{ id: 'a', texto: '1' }], [{ id: 'a', texto: '1', leido_ts: 'z' }, { id: 'b', texto: '2' }]);
  assert.strictEqual(r.length, 2);
  assert.strictEqual(r.find(x => x.id === 'a').leido_ts, 'z');
});
test('chRecipients y mensaje a varias personas', () => {
  assert.deepStrictEqual(C.chRecipients({ tos: ['a', 'b', 'a'] }), ['a', 'b']);
  assert.deepStrictEqual(C.chRecipients({ to: 'x' }), ['x']);
  assert.match(C.chValidate({ k: 'msg', t: 'hola', tos: [] }, {}), /a quién/);
  assert.strictEqual(C.chValidate({ k: 'msg', t: 'hola', tos: ['a', 'b'] }, {}), '');
});
test('chSuggest adivina cliente y proyecto por nombre', () => {
  const cl = [{ id: 'c1', name: 'POC' }, { id: 'c2', name: 'Mega plast' }];
  const pr = [{ id: 'p1', name: 'Sitio web', clientId: 'c1' }, { id: 'p2', name: 'Cierre de año', clientId: 'c2' }, { id: 'p3', name: 'Sitio web', clientId: 'c2' }];
  assert.deepStrictEqual(C.chSuggest('Revisar pendientes del sitio web de POC', cl, pr), { c: 'c1', p: 'p1' });
  assert.deepStrictEqual(C.chSuggest('mandar propuesta a MEGA PLAST', cl, pr), { c: 'c2', p: '' });
  assert.deepStrictEqual(C.chSuggest('cierre de ano', cl, pr), { c: 'c2', p: 'p2' });
  assert.deepStrictEqual(C.chSuggest('Se me ocurre cambiar el logo', cl, pr), { c: '', p: '' });
  assert.deepStrictEqual(C.chSuggest('algo sobre pocos detalles', cl, pr), { c: '', p: '' });
});
test('mensajes de grupo: no leídos y lectura por miembro', () => {
  assert.strictEqual(C.chIsGroup('g_abc'), true);
  assert.strictEqual(C.chIsGroup('u_car'), false);
  const m = [{ de: 'x', para: 'g_1' }, { de: 'x', para: 'g_1', leidos: { me: 'z' } }, { de: 'me', para: 'g_1' }, { de: 'x', para: 'g_1', eliminado: true }];
  assert.strictEqual(C.chUnread(m, 'me'), 1);
  const msg = { de: 'a', para: 'g_1', leidos: { b: 't', c: 't' } };
  assert.deepStrictEqual(C.chGroupRead(msg, ['a', 'b', 'c', 'd']).pending, ['d']);
  assert.strictEqual(C.chGroupStatus(msg, ['a', 'b', 'c', 'd']), 'Leído por 2 de 3');
  assert.strictEqual(C.chGroupStatus({ de: 'a', para: 'g_1' }, ['a', 'b']), 'Enviado');
});
test('chNow: vienes de, estás en, sigue y recesos', () => {
  const t = (h, m) => new Date(2026, 11, 7, h, m).getTime();
  const items = [{ start: t(10, 0), end: t(11, 0), name: 'A' }, { start: t(12, 0), end: t(12, 30), name: 'B' }, { start: t(13, 0), end: t(14, 0), name: 'C' }, { start: t(15, 0), end: t(15, 30), name: 'D' }];
  const r = C.chNow(items, t(12, 35));
  const txt = r.lines.map(x => x.k + ':' + x.text).join('|');
  assert.match(txt, /prev:Vienes de «B»/);
  assert.match(txt, /gap:Estás en receso: faltan 25 min para «C»/);
  assert.match(txt, /next:Sigue «C» a las 13:00/);
  assert.match(txt, /gap:Receso de 14:00 a 15:00/);
  const dentro = C.chNow(items, t(12, 10)).lines.map(x => x.k + ':' + x.text).join('|');
  assert.match(dentro, /cur:Estás en «B» hasta las 12:30/);
  assert.match(dentro, /prev:Vienes de «A»/);
  assert.strictEqual(C.chNow([], t(9, 0)).empty, true);
  assert.match(C.chNow(items, t(16, 0)).lines[1].text, /Ya no tienes más/);
});
test('chZip genera un zip válido', () => {
  const fs = require('fs'), os = require('os'), path = require('path'), cp = require('child_process');
  const enc = new TextEncoder();
  const z = C.chZip([{ name: 'mensajes.txt', data: enc.encode('hola ñandú') }, { name: 'archivos/a.bin', data: new Uint8Array([1, 2, 3, 250]) }]);
  const f = path.join(os.tmpdir(), 'chat-test-' + process.pid + '.zip');
  fs.writeFileSync(f, z);
  const r = cp.spawnSync('unzip', ['-t', f], { encoding: 'utf8' });
  fs.unlinkSync(f);
  assert.strictEqual(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /No errors detected/);
});
test('chBackupText lista mensajes sin los eliminados', () => {
  const t = C.chBackupText('Equipo', [{ de: 'a', texto: 'hola', ts: '2026-12-07T10:00:00Z' }, { de: 'a', texto: 'x', eliminado: true }, { de: 'b', texto: 'ver', adjuntos: [{ n: 'p.pdf' }], ts: '2026-12-07T11:00:00Z' }], id => id.toUpperCase());
  assert.match(t, /A: hola/); assert.ok(!t.includes('x\r')); assert.match(t, /📎 p\.pdf/);
});
test('chMatchPeople encuentra por nombre sin acentos', () => {
  const p = [{ id: 'a', name: 'Jaime' }, { id: 'b', name: 'Daniel Pérez' }, { id: 'c', name: 'Daniela' }];
  assert.deepStrictEqual(C.chMatchPeople('jaime', p).map(x => x.id), ['a']);
  assert.deepStrictEqual(C.chMatchPeople('Daniel', p).map(x => x.id), ['b']);
  assert.deepStrictEqual(C.chMatchPeople('dan', p).map(x => x.id), ['b', 'c']);
  assert.deepStrictEqual(C.chMatchPeople('perez', p).map(x => x.id), ['b']);
  assert.deepStrictEqual(C.chMatchPeople('', p), []);
});
test('chWeekBuckets separa vencido, semana, sin fecha y después', () => {
  const r = C.chWeekBuckets([{ date: '2026-12-04' }, { date: '2026-12-09' }, { date: '2026-12-07' }, { date: '' }, { date: '2026-12-20' }], '2026-12-07', '2026-12-13');
  assert.deepStrictEqual(r.late.map(x => x.date), ['2026-12-04']);
  assert.deepStrictEqual(r.week.map(x => x.date), ['2026-12-07', '2026-12-09']);
  assert.strictEqual(r.nodate.length, 1);
  assert.strictEqual(r.later.length, 1);
});
test('chVoiceEnd detecta «Arya, terminé» y conserva lo dicho antes', () => {
  assert.deepStrictEqual(C.chVoiceEnd('Arya, terminé.'), { end: true, text: '' });
  assert.deepStrictEqual(C.chVoiceEnd('llamar a Eva Arya ya terminé'), { end: true, text: 'llamar a Eva' });
  assert.deepStrictEqual(C.chVoiceEnd('ya terminé el reporte de Eva'), { end: false, text: 'ya terminé el reporte de Eva' });
});
test('chSteps: pasos según el tipo', () => {
  assert.deepStrictEqual(C.chSteps('msg'), ['to', 'ok']);
  assert.deepStrictEqual(C.chSteps('nota'), ['ok']);
  assert.deepStrictEqual(C.chSteps('palo'), ['c', 'p', 'r', 'ok']);
  assert.deepStrictEqual(C.chSteps('act'), ['c', 'p', 'a', 's', 'r', 'd', 'ok']);
  assert.deepStrictEqual(C.chSteps('act', true), ['c', 'p', 'a', 'nt', 'r', 'd', 'ok']);
});
test('chInbox: grupos y personas con mensajes, lo más reciente primero', () => {
  const msgs = [{ de: 'me', para: 'a', ts: '2026-12-01', texto: 'viejo' }, { de: 'a', para: 'me', ts: '2026-12-05', texto: 'nuevo' },
    { de: 'b', para: 'g_1', ts: '2026-12-06', texto: 'hola grupo' }, { de: 'x', para: 'me', ts: '2026-12-07' }];
  const r = C.chInbox(msgs, [{ id: 'g_1', ts: '2026-11-01' }, { id: 'g_2', ts: '2026-12-03' }], 'me', ['a', 'b', 'c']);
  assert.deepStrictEqual(r.map(x => x.id), ['g_1', 'a', 'g_2']);
  assert.strictEqual(r[1].m.texto, 'nuevo');
  assert.strictEqual(r[2].m, null);
});
test('chNextWorkday salta el fin de semana', () => {
  assert.strictEqual(C.chNextWorkday('2026-12-07'), '2026-12-08');
  assert.strictEqual(C.chNextWorkday('2026-12-11'), '2026-12-14');
  assert.strictEqual(C.chNextWorkday('2026-12-12'), '2026-12-14');
});
test('chBrief separa citas, actividades, atrasado, sábado y siguiente día hábil', () => {
  const a = (n, date, extra) => ({ name: n, date, time: '', done: false, cita: null, ...extra });
  const r = C.chBrief([
    a('cita tarde', '2026-12-11', { cita: 'cliente', time: '16:00' }), a('cita temprano', '2026-12-11', { cita: 'interna', time: '09:00' }),
    a('tarea hoy', '2026-12-11'), a('hecha hoy', '2026-12-11', { done: true }), a('vieja', '2026-12-01'), a('vieja hecha', '2026-12-01', { done: true }),
    a('sabado', '2026-12-12'), a('lunes', '2026-12-14'), a('martes', '2026-12-15'), a('sin fecha', '')],
    [{ txt: 'm hoy', date: '2026-12-11' }, { txt: 'm vieja', date: '2026-12-02' }, { txt: 'm lunes', date: '2026-12-14' }, { txt: 'm sin', date: '' }], '2026-12-11');
  assert.strictEqual(r.next, '2026-12-14');
  assert.deepStrictEqual(r.citas.map(x => x.name), ['cita temprano', 'cita tarde']);
  assert.deepStrictEqual(r.acts.map(x => x.name), ['tarea hoy']);
  assert.strictEqual(r.done, 1);
  assert.deepStrictEqual(r.late.map(x => x.name), ['vieja']);
  assert.deepStrictEqual(r.later.map(x => x.name), ['sabado', 'lunes']);
  assert.deepStrictEqual(r.mins.map(x => x.txt), ['m hoy']);
  assert.deepStrictEqual(r.minLate.map(x => x.txt), ['m vieja']);
  assert.deepStrictEqual(r.minNext.map(x => x.txt), ['m lunes']);
  assert.strictEqual(r.minNoDate, 1);
});
test('chCmdSuggest: comandos al escribir / y personas después de /pendientes', () => {
  const p = [{ id: 'a', name: 'Jaime' }, { id: 'b', name: 'Daniel' }];
  const t = v => C.chCmdSuggest(v, p).map(x => x.text);
  assert.deepStrictEqual(t('/'), ['/daily', '/bt', '/now', '/pendientes ', '/encargos', '/midia', '/mañana', '/equipo']);
  assert.deepStrictEqual(t('/p'), ['/pendientes ']);
  assert.deepStrictEqual(t('/BT'), ['/bt']);
  assert.deepStrictEqual(t('/pendientes '), ['/pendientes', '/pendientes Jaime', '/pendientes Daniel']);
  assert.deepStrictEqual(t('/pendientes da'), ['/pendientes Daniel']);
  assert.deepStrictEqual(t('/pendientes Jaime hoy'), []);
  assert.deepStrictEqual(t('hola /'), []);
  assert.deepStrictEqual(t('/zzz'), []);
  assert.strictEqual(C.chCmdSuggest('/p', p)[0].run, false);
});
test('chCmdSuggest: yo salgo primero y me encuentran por mi nombre', () => {
  const p = [{ id: 'me', name: 'Carlos' }, { id: 'a', name: 'Jaime' }];
  const r = C.chCmdSuggest('/pendientes ', p, 'me');
  assert.deepStrictEqual(r.map(x => x.text), ['/pendientes', '/pendientes Jaime']);
  assert.match(r[0].label, /Yo/);
  assert.deepStrictEqual(C.chCmdSuggest('/pendientes car', p, 'me').map(x => x.text), ['/pendientes Carlos']);
});
test('chFold: sección plegable con su cuenta', () => {
  const h = C.chFold('Atrasado', [1, 2, 3], x => '<i>' + x + '</i>', false, 2);
  assert.match(h, /<details class="ch-fold" data-sk="Atrasado">/);
  assert.match(h, /<summary>Atrasado \(3\)<\/summary>/);
  assert.match(h, /… y 1 más/);
  assert.match(C.chFold('Hoy', [1], String, true), /<details class="ch-fold" data-sk="Hoy" open>/);
  assert.strictEqual(C.chFold('Nada', [], String, true), '');
});
test('chCitaMins: la minuta de cada empresa va con su cita; el resto aparte', () => {
  const citas = [{ cid: 'x', time: '10:00', name: 'A' }, { cid: 'x', time: '16:00', name: 'B' }, { cid: 'z', time: '12:00', name: 'C' }];
  const mins = [{ cid: 'x', txt: 'x1' }, { cid: 'y', txt: 'y1' }, { cid: 'x', txt: 'x2' }];
  const r = C.chCitaMins(citas, mins);
  assert.deepStrictEqual(r.citas.map(c => c.mins.map(m => m.txt)), [['x1', 'x2'], [], []]);
  assert.deepStrictEqual(r.rest.map(m => m.txt), ['y1']);
});
test('chGroupMins: minuta por empresa con su próxima cita, primero las que tienen cita', () => {
  const g = C.chGroupMins([{ cid: 'y', cname: 'Y', txt: 'y1' }, { cid: 'x', cname: 'X', txt: 'x1' }, { cid: 'w', cname: 'W', txt: 'w1' }],
    [{ cid: 'x', date: '2026-12-12', time: '10:00' }, { cid: 'x', date: '2026-12-10', time: '' }, { cid: 'w', date: '2026-12-11', time: '09:00' }, { cid: 'y', date: '2026-12-01', time: '' }], '2026-12-09');
  assert.deepStrictEqual(g.map(x => x.cid), ['x', 'w', 'y']);
  assert.strictEqual(g[0].next.date, '2026-12-10');
  assert.strictEqual(g[2].next, null);
});
test('chEncargo: palomeo o actividad para otra persona', () => {
  const subs = { 't|s1': { done: false, date: '2026-12-10' }, 't|s2': { done: true } };
  const ctx = { me: 'c', msgs: [], follow: [], sub: (t, s) => subs[t + '|' + s] || null };
  assert.strictEqual(C.chEncargo({ tipo: 'palomeo', user_id: 'c', responsable: 'c' }, ctx), null);
  assert.strictEqual(C.chEncargo({ tipo: 'nota', user_id: 'c' }, ctx), null);
  assert.deepStrictEqual(C.chEncargo({ tipo: 'palomeo', user_id: 'c', responsable: 'e', hecho: false }, ctx), { who: ['e'], state: 'tiene', done: 0, total: 1, date: '' });
  assert.strictEqual(C.chEncargo({ tipo: 'palomeo', user_id: 'c', responsable: 'e', hecho: true }, ctx).state, 'hecho');
  const a = C.chEncargo({ tipo: 'actividad', user_id: 'c', responsable: 'e', ref: { tid: 't', sid: 's1' } }, ctx);
  assert.strictEqual(a.state, 'tiene'); assert.strictEqual(a.date, '2026-12-10');
  assert.strictEqual(C.chEncargo({ tipo: 'actividad', user_id: 'c', responsable: 'e', ref: { tid: 't', sid: 's2' } }, ctx).state, 'hecho');
  assert.strictEqual(C.chEncargo({ tipo: 'actividad', user_id: 'c', responsable: 'e', ref: { tid: 't', sid: 'x' } }, ctx).state, 'borrado');
});
test('chEncargo: mensaje que la otra persona convierte y cierra', () => {
  const msgs = [{ id: 'm1', para: 'e', leido_ts: null }, { id: 'm2', para: 'j', leido_ts: '2026-12-09' }];
  const x = { tipo: 'mensaje', user_id: 'c', ref: { mids: ['m1', 'm2'] } };
  const sub = () => ({ done: true });
  let r = C.chEncargo(x, { me: 'c', msgs, follow: [], sub });
  assert.deepStrictEqual([r.state, r.done, r.total, r.who], ['visto', 0, 2, ['e', 'j']]);
  r = C.chEncargo(x, { me: 'c', msgs, follow: [{ mensaje_id: 'm1', tipo: 'palomeo', hecho: false }], sub });
  assert.strictEqual(r.state, 'tiene');
  r = C.chEncargo(x, { me: 'c', msgs, follow: [{ mensaje_id: 'm1', tipo: 'palomeo', hecho: true }, { mensaje_id: 'm2', tipo: 'actividad', ref: { tid: 't', sid: 's' } }], sub });
  assert.deepStrictEqual([r.state, r.done], ['hecho', 2]);
  r = C.chEncargo({ tipo: 'mensaje', user_id: 'c', mensaje_id: 'm1' }, { me: 'c', msgs, follow: [], sub });
  assert.strictEqual(r.state, 'enviado');
});
test('chPorClasificar: una nota «sin clasificar» ya no cuenta como pendiente', () => {
  assert.strictEqual(C.chPorClasificar({ tipo: 'captura' }), true);
  assert.strictEqual(C.chPorClasificar({ tipo: 'captura', ref: { libre: true } }), false);
  assert.strictEqual(C.chPorClasificar({ tipo: 'nota' }), false);
});
