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
