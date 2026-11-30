/* ================== CITAS · INVITACIÓN Y RECORDATORIO POR CORREO (2026-11-27) ==================
   Dirección, Gerencia y PM ven el botón «✉️» en cada cita con contactos del cliente (📅 Citas de la ficha del cliente y
   pestaña 📅 Sesión de la subtarea). El correo lo manda el Puente (apps-script/notion-puente, acción «citaCorreo»)
   desde su cuenta de Google, a los contactos del cliente invitados a la cita que tengan correo en su ficha.
   Trae fecha, lugar (link de Meet o dirección), objetivo, quién va por Nuwek y los botones CONFIRMAR / REPROGRAMAR /
   CANCELAR, que abren la página de la sesión (#/sesion/tarea/subtarea/código/acción) con esa respuesta ya elegida:
   se guarda en la cita como siempre (Confirmadas / Piden reprogramar / Canceladas).
   - La primera vez el botón dice «Enviar invitación»; después, «Enviar recordatorio».
   - El Puente manda solo UN recordatorio automático un día antes de cada cita a la que ya se le mandó la invitación.
   - Lo enviado a mano queda en la cita: s.sesion.correos = [{ ts, tipo, por, a:[correos] }]. */
const CM_ROLES = ['gerencia', 'gerente', 'pm'];   // Dirección, Gerencia, PM
function cmCanSend(){ try{ if (window.CLIENT_ONLY || !session) return false; return CM_ROLES.includes(profileBase(currentUser)); }catch(_){ return false; } }
function cmRoot(tid, sid){ const t = store.task(tid); const s = t && (t.subtasks || []).find(x => x.id === sid); return s ? citaRoot(t, s) : null; }
function cmContactos(R){ const p = store.project(R.t.projectId) || {}; const c = store.client(p.clientId) || { people: [] }; const inv = R.s.invitados || []; return (c.people || []).filter(q => inv.includes(q.id)); }
const cmMailOk = m => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(m || '').trim());
const cmLog = s => ((s && s.sesion) || {}).correos || [];
function cmBtnHtml(tid, sid, big){
  if (!cmCanSend()) return ''; const R = cmRoot(tid, sid); if (!R || !(R.s.invitados || []).length) return '';
  const lbl = cmLog(R.s).some(x => x.tipo === 'invitacion') ? 'Enviar recordatorio' : 'Enviar invitación';
  return big ? `<button type="button" class="btn ghost" onclick="cmSend('${tid}','${sid}')">✉️ ${lbl} por correo</button>`
    : `<button class="btn ghost sm" title="${lbl} por correo al cliente (con botones para confirmar, reprogramar o cancelar)" onclick="cmSend('${tid}','${sid}')">✉️</button>`; }
function cmSentHtml(s){ const l = cmLog(s); if (!l.length) return ''; const x = l[l.length - 1], n = (x.a || []).length;
  return `<div class="muted" style="font-size:.72rem;margin-top:2px">✉️ ${x.tipo === 'recordatorio' ? 'Recordatorio enviado' : 'Invitación enviada'} ${esc(new Date(x.ts).toLocaleString('es-MX', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }))} a ${n} contacto${n === 1 ? '' : 's'}${l.length > 1 ? ' · ' + l.length + ' envíos' : ''}</div>`; }
let cmBusy = false;
async function cmSend(tid, sid){
  if (cmBusy || !cmCanSend()) return; const R = cmRoot(tid, sid); if (!R) return;
  const people = cmContactos(R), con = people.filter(q => cmMailOk(q.email)), sin = people.filter(q => !cmMailOk(q.email));
  if (!con.length){ alert('Ninguno de los contactos del cliente en esta cita tiene correo en su ficha.\n\nAgrega el correo en la ficha del cliente (contactos) y vuelve a intentar.'); return; }
  if (!NOTION_URL || !notionPass()){ alert('Para mandar correos, GN necesita el pase del Puente: sal de GN y vuelve a entrar con tu usuario y código.'); return; }
  const tipo = cmLog(R.s).some(x => x.tipo === 'invitacion') ? 'recordatorio' : 'invitacion';
  const last = sesLast(R.s); let reabrir = false;
  if (last && !sesCanRespond(R.s) && last.estado !== 'confirmado')
    reabrir = confirm(`El cliente ya respondió: ${last.estado === 'cancelado' ? 'canceló' : 'pidió reprogramar'}.\n\n¿Permitir que responda de nuevo con este correo?\n(Aceptar = sí · Cancelar = el correo solo muestra los detalles)`);
  const msg = `Se mandará ${tipo === 'invitacion' ? 'la invitación' : 'un recordatorio'} de «${R.s.name}» a:\n\n${con.map(q => '• ' + (q.name || '') + ' <' + q.email.trim() + '>').join('\n')}`
    + (sin.length ? '\n\nSin correo en su ficha (a ellos no les llega): ' + sin.map(q => q.name || '—').join(', ') : '')
    + '\n\nEl correo trae botones para confirmar, reprogramar o cancelar. ¿Enviar?';
  if (!confirm(msg)) return;
  cmBusy = true; shareToast('✉️ Enviando…');
  try{
    await dbPatchSubtask(R.t.id, R.s.id, sub => {
      if (!sub.shareToken) sub.shareToken = Math.random().toString(36).slice(2, 8) + Math.random().toString(36).slice(2, 8);
      if (reabrir) sub.sesion = Object.assign({}, sub.sesion || {}, { reabierta: Date.now() }); });
    const r = await notionCall({ action: 'citaCorreo', tid: R.t.id, sid: R.s.id, tipo, base: location.origin + location.pathname });
    const a = r.enviados || [];
    try{ await dbPatchSubtask(R.t.id, R.s.id, sub => { const ses = Object.assign({}, sub.sesion || {}); ses.correos = (ses.correos || []).concat([{ ts: new Date().toISOString(), tipo, por: currentUser, a }]).slice(-20); sub.sesion = ses; }); }
    catch(e){ console.warn('No se guardó el registro del correo:', e); }
    if (typeof logEvent === 'function') logEvent(R.t.id, (tipo === 'invitacion' ? 'Mandó la invitación' : 'Mandó un recordatorio') + ' por correo de «' + R.s.name + '» a ' + a.join(', '));
    render(); shareToast(`✉️ ${tipo === 'invitacion' ? 'Invitación enviada' : 'Recordatorio enviado'} a ${a.length} contacto${a.length === 1 ? '' : 's'}.`);
    if ((r.sinCorreo || []).length) setTimeout(() => alert('No les llegó a: ' + r.sinCorreo.join(', ')), 300);
  }catch(e){
    alert('No se pudo mandar el correo: ' + (e.message || e) + (e.code === 'accion' ? '\n\n(El Puente todavía no tiene la versión con correos: hay que publicar la nueva versión de la app web.)' : ''));
    render();
  }finally{ cmBusy = false; }
}
