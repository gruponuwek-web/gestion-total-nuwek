// Páginas HTML del servidor: consentimiento demo, resultado OAuth, legales.
import { config } from './config.js';

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const shell = (title, body) => `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title><link rel="icon" href="/icons/icon.svg" type="image/svg+xml"><link rel="stylesheet" href="/assets/nuwek.css">
<style>
:root{--bg:#f7f7f5;--card:#fff;--ink:#0b0f0e;--mut:#5c6661;--line:#e2e4e0;--brand:#223c36;--ok:#16a34a;--bad:#dc2626}
*{box-sizing:border-box}body{margin:0;font-family:"Open Sans",system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:var(--bg);color:var(--ink);display:grid;place-items:center;min-height:100vh;padding:16px}
.card{background:var(--card);border:1px solid var(--line);border-radius:20px;max-width:460px;width:100%;padding:28px;box-shadow:0 10px 40px rgba(10,20,17,.06)}
h1{font-size:20px;margin:0 0 6px}p{color:var(--mut);font-size:14px;line-height:1.55}ul{padding-left:18px;color:var(--ink);font-size:14px;line-height:1.7}
.tag{display:inline-block;font-size:11px;font-weight:800;letter-spacing:.06em;text-transform:uppercase;background:#fef3c7;color:#92400e;border-radius:8px;padding:4px 8px;margin-bottom:12px}
.row{display:flex;gap:10px;margin-top:20px}button,a.btn{flex:1;border:0;border-radius:12px;padding:12px 16px;font-weight:800;font-size:14px;cursor:pointer;text-align:center;text-decoration:none}
.pri{background:var(--brand);color:#fff}.pri:hover{filter:brightness(1.08)}.sec{background:#f2f2f2;color:var(--ink)}.sec:hover{background:#e2e4e0}
button:focus-visible,a:focus-visible{outline:3px solid #f3da5d;outline-offset:2px}
.icon{width:48px;height:48px;border-radius:14px;display:grid;place-items:center;font-size:24px;margin-bottom:14px}
.nwlogo{display:block;width:170px;margin:0 auto 20px}
</style></head><body><div style="width:100%;max-width:460px"><img class="nwlogo" src="/brand/nuwek-horizontal.svg" alt="Grupo Nuwek">${body}</div></body></html>`;

export function demoConsentPage({ provider, state, redirect }) {
  return shell('Simulador de autorización', `<main class="card" role="main">
  <span class="tag">Modo demo · simulación</span>
  <h1>Autorizar acceso a ${esc(provider.name)}</h1>
  <p>Esta pantalla <strong>simula</strong> la página oficial de autorización. Con las llaves reales en <code>.env</code>, aquí verías la pantalla de inicio de sesión de la plataforma.</p>
  <p>${esc(config.appName)} podrá:</p>
  <ul>${provider.permissions.map(p => `<li>${esc(p)}</li>`).join('')}</ul>
  <form method="post" action="/oauth/demo/approve" class="row">
    <input type="hidden" name="state" value="${esc(state)}"><input type="hidden" name="provider" value="${esc(provider.id)}"><input type="hidden" name="redirect" value="${esc(redirect)}">
    <button type="submit" name="decision" value="deny" class="sec">Cancelar</button>
    <button type="submit" name="decision" value="allow" class="pri" autofocus>Permitir</button>
  </form></main>`);
}

export function resultPage({ ok, title, message, returnTo }) {
  return shell(title, `<main class="card" role="main">
  <div class="icon" style="background:${ok ? '#dcfce7' : '#fee2e2'}">${ok ? '✓' : '!'}</div>
  <h1>${esc(title)}</h1><p>${esc(message)}</p>
  ${returnTo ? `<div class="row"><a class="btn pri" href="${esc(returnTo)}">Continuar</a></div>` : '<p>Ya puedes cerrar esta ventana.</p>'}
  </main>${ok && returnTo ? `<script>setTimeout(()=>location.href=${JSON.stringify(returnTo)},1500)</script>` : ''}`);
}

export function legalPage(kind) {
  const name = esc(config.appName);
  const pages = {
    privacy: ['Aviso de privacidad', `<p>${name} es una herramienta de gestión de redes sociales para agencias. Cuando un usuario conecta una cuenta (Facebook, Instagram, WhatsApp, TikTok, Google, LinkedIn o X), guardamos únicamente los tokens de acceso necesarios —cifrados con AES-256— y las métricas agregadas de sus perfiles, páginas y campañas.</p><p>Los datos se usan solo para mostrar reportes al cliente y a su agencia y, cuando el cliente lo programa, para publicar contenido aprobado. No vendemos ni compartimos datos con terceros.</p><p>Puedes desconectar una cuenta en cualquier momento desde el panel o revocar el acceso desde la configuración de la plataforma. Para pedir la eliminación de tus datos visita <a href="/data-deletion">/data-deletion</a>.</p>`],
    terms: ['Términos de servicio', `<p>Al conectar tus cuentas autorizas a ${name} a leer estadísticas y, si lo programas, publicar contenido en tu nombre. Puedes retirar la autorización cuando quieras. El servicio se ofrece "tal cual" y la agencia que lo opera es responsable del contenido que publica.</p>`],
    deletion: ['Eliminación de datos', `<p>Para eliminar tus datos: 1) desconecta la cuenta desde el panel o desde la configuración de la plataforma (en Facebook: Configuración › Apps y sitios web). 2) Al recibir la revocación, borramos los tokens y métricas asociadas. También puedes escribir a la agencia que te envió el link de conexión.</p>`],
  };
  const [t, body] = pages[kind];
  return shell(t, `<main class="card" role="main" style="max-width:720px"><h1>${t}</h1>${body}</main>`);
}

/** Resultado del OAuth cuando se abrió en ventana emergente: avisa al panel y se cierra sola. */
export function popupResultPage({ ok, title, message, payload, returnTo, origin }) {
  return shell(title, `<main class="card" role="main">
  <div class="icon" style="background:${ok ? '#dcfce7' : '#fee2e2'}">${ok ? '✓' : '!'}</div>
  <h1>${esc(title)}</h1><p>${esc(message)}</p><p id="hint" style="display:none">Ya puedes cerrar esta ventana.</p>
  ${returnTo ? `<div class="row"><a class="btn sec" href="${esc(returnTo)}">Volver al panel</a></div>` : ''}
  </main><script>(function(){var d=${JSON.stringify({ type: 'nuwek-oauth', ok, message, ...(payload || {}) }).replace(/</g, '\\u003c')};
  try{ if(window.opener && !window.opener.closed){ window.opener.postMessage(d, ${JSON.stringify(origin || config.publicUrl)}); setTimeout(function(){ window.close(); document.getElementById('hint').style.display='block'; }, ${ok ? 700 : 2500}); return; } }catch(e){}
  ${ok && returnTo ? `setTimeout(function(){ location.href=${JSON.stringify(returnTo)}; }, 1200);` : ''}})();</script>`);
}
