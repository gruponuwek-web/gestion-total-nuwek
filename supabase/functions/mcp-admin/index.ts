// ================== Conector de Claude para Dirección y Gerencia (Supabase Edge Function «mcp-admin») ==================
// Deja que Claude (web, escritorio, celular y Claude Code) CONSULTE el portal: tareas, agenda, citas, clientes y carga
// de trabajo. Es de SOLO LECTURA: no crea, no cambia y no borra nada en la base.
//
// Cómo se protege:
//   - Lee la base con la llave SECRETA de Supabase (SUPABASE_SERVICE_ROLE_KEY), que nunca sale de aquí. No usa la pública.
//   - Cada persona entra con su usuario y su código del portal (página /authorize). Solo pasan los puestos de
//     MCP_ROLES (por defecto Dirección «gerencia» y Gerencia «gerente»), igual que los perfiles del portal.
//   - Claude recibe un pase firmado con MCP_SECRET. En CADA pregunta se vuelve a leer a la persona: si ya no está
//     activa, si le cambiaron el código o el puesto, el pase deja de servir.
//   - Nunca devuelve códigos, RFC, CURP, NSS, sueldos, salud ni teléfonos personales.
//   - Cada inicio de sesión y cada consulta quedan en la tabla mcp_bitacora (y ahí se cuentan los intentos fallidos).
//
// Secretos (Supabase → Edge Functions → Secrets): MCP_SECRET (obligatorio). Opcionales: MCP_ROLES, MCP_BASE_URL.
// SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY los pone Supabase solo. Ver README.md.

const SB_URL = (Deno.env.get("SUPABASE_URL") ?? "").replace(/\/+$/, "");
const SB_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const SECRET = Deno.env.get("MCP_SECRET") ?? "";
const ROLES = (Deno.env.get("MCP_ROLES") || "gerencia,gerente").split(",").map((s) => s.trim()).filter(Boolean);
// Personas con acceso aunque su puesto no esté en MCP_ROLES: ids («u_123») o nombres tal como están en el portal, separados por comas.
const PERSONAS_EXTRA = (Deno.env.get("MCP_PERSONAS") || "").split(",").map((s) => s.trim()).filter(Boolean);
const BASE = (Deno.env.get("MCP_BASE_URL") || SB_URL + "/functions/v1/mcp-admin").replace(/\/+$/, "");
// Página de entrada publicada con el portal (conectar-claude.html). Ver README, paso 4.
const LOGIN_URL = (Deno.env.get("MCP_LOGIN_URL") || "").trim();
const LOGIN_ORIGIN = (() => { try { return LOGIN_URL ? new URL(LOGIN_URL).origin : ""; } catch { return ""; } })();
const TZ = "America/Mexico_City";
const NOMBRE = "Gestión Nuwek";
const VERSION = "1.0.0";

const ACCESS_HORAS = 8;          // el pase de Claude dura 8 horas…
const REFRESH_DIAS = 30;         // …y Claude lo renueva solo durante 30 días
const CODE_MIN = 5;              // el código de autorización vale 5 minutos
const MAX_FALLOS = 5, BLOQUEO_MIN = 15;
const PERM_LABEL: Record<string, string> = { gerencia: "Dirección", gerente: "Gerencia", pm: "Project Manager", colab: "Colaborador" };

// Solo estas direcciones pueden recibir el permiso (web, escritorio, celular) y Claude Code en la computadora.
const REDIRECT_OK = (u: string) => {
  try {
    const x = new URL(u);
    if (x.protocol === "https:" && ["claude.ai", "claude.com"].includes(x.hostname)) return true;
    if (x.protocol === "http:" && ["localhost", "127.0.0.1"].includes(x.hostname)) return true;
    return false;
  } catch { return false; }
};

// ---------------------------------------------------------------- firmas (pases sin tabla) ----------------------------
const enc = new TextEncoder();
const b64u = (b: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const b64uStr = (s: string) => b64u(enc.encode(s));
const fromB64u = (s: string) => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0)));
let _key: CryptoKey | null = null;
async function hmac(data: string) {
  if (!_key) _key = await crypto.subtle.importKey("raw", enc.encode(SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return b64u(await crypto.subtle.sign("HMAC", _key, enc.encode(data)));
}
function same(a: string, b: string) {
  a = String(a); b = String(b);
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

async function firmar(tipo: string, obj: Record<string, unknown>) {
  const body = b64uStr(JSON.stringify(obj));
  return body + "." + (await hmac(tipo + "." + body));
}
async function leerFirma(tipo: string, tok: string): Promise<Record<string, any> | null> {
  if (typeof tok !== "string" || tok.indexOf(".") < 0) return null;
  const [body, sig] = tok.split(".");
  if (!same(await hmac(tipo + "." + body), sig || "")) return null;
  try {
    const o = JSON.parse(fromB64u(body));
    if (o.exp && !(o.exp > Date.now())) return null;
    return o;
  } catch { return null; }
}
const huella = async (code: string) => (await hmac("v:" + String(code))).slice(0, 16); // cambia si cambia el código
async function sha256b64u(s: string) { return b64u(await crypto.subtle.digest("SHA-256", enc.encode(s))); }

// ---------------------------------------------------------------- Supabase (REST con la llave secreta) -----------------
async function sb(path: string, init: RequestInit = {}) {
  const r = await fetch(SB_URL + "/rest/v1/" + path, {
    ...init,
    headers: { apikey: SB_KEY, Authorization: "Bearer " + SB_KEY, "Content-Type": "application/json", ...(init.headers || {}) },
  });
  if (!r.ok) throw new Error("La base respondió " + r.status + ": " + (await r.text()).slice(0, 200));
  const txt = await r.text();   // «return=minimal» responde 201 sin cuerpo
  return txt ? JSON.parse(txt) : null;
}
// Trae todas las filas (Supabase da máximo 1,000 por consulta).
async function sbAll(tabla: string, select: string, extra = "") {
  const out: any[] = [];
  for (let from = 0; ; from += 1000) {
    const rows = await sb(`${tabla}?select=${select}${extra}&order=id.asc`, { headers: { Range: `${from}-${from + 999}`, "Range-Unit": "items" } });
    out.push(...(rows || []));
    if (!rows || rows.length < 1000) break;
  }
  return out;
}
async function bitacora(user_id: string, accion: string, detalle: unknown) {
  try {
    await sb("mcp_bitacora", { method: "POST", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ user_id, accion, detalle }) });
  } catch (e) { console.warn("No se pudo escribir en mcp_bitacora:", (e as Error).message); }
}
async function fallosRecientes(uid: string) {
  const desde = new Date(Date.now() - BLOQUEO_MIN * 60000).toISOString();
  try {
    const rows = await sb(`mcp_bitacora?select=id&user_id=eq.${encodeURIComponent(uid)}&accion=eq.login_fallido&ts=gte.${desde}`);
    return (rows || []).length;
  } catch { return 0; }
}

// ---------------------------------------------------------------- personas y puestos -----------------------------------
async function persona(uid: string) {
  const rows = await sb(`personal?id=eq.${encodeURIComponent(uid)}&select=id,name,perm,password,active`);
  return (rows || [])[0] || null;
}
let _perfiles: any[] | null = null;
async function perfiles() {
  if (_perfiles) return _perfiles;
  try { _perfiles = (await sb("perfiles?select=*")) || []; } catch { _perfiles = []; }
  return _perfiles!;
}
// Igual que el portal: si la persona está en un perfil personalizado, manda la base de ese perfil; si no, su puesto.
async function puestoBase(u: any) {
  const cust = (await perfiles()).find((p) => !["gerencia", "gerente", "pm", "colab"].includes(p.id) && Array.isArray(p.miembros) && p.miembros.includes(u.id));
  return (cust && cust.base) || u.perm || "colab";
}
async function puedeFinanzas(u: any) {
  const base = await puestoBase(u);
  if (base === "gerencia") return true;
  const ps = await perfiles();
  const cust = ps.find((p) => !["gerencia", "gerente", "pm", "colab"].includes(p.id) && Array.isArray(p.miembros) && p.miembros.includes(u.id));
  if (cust) return !!(cust.perms || {}).finanzas;
  const b = ps.find((p) => p.id === base);
  return !!((b && b.perms) || {}).finanzas;
}
const esExtra = (u: any) => PERSONAS_EXTRA.some((x) => x === u.id || norm(x) === norm(u.name));
async function permitido(u: any) { return esExtra(u) || ROLES.includes(await puestoBase(u)); }
async function puedeEntrar(u: any) {
  return !!u && u.active !== false && !!u.password && (await permitido(u));
}

// ---------------------------------------------------------------- respuestas HTTP --------------------------------------
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, content-type, mcp-protocol-version, mcp-session-id",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Expose-Headers": "WWW-Authenticate, Mcp-Session-Id",
};
const json = (o: unknown, status = 200, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify(o), { status, headers: { ...CORS, "Content-Type": "application/json", "Cache-Control": "no-store", ...extra } });
const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
const html = (body: string, status = 200) =>
  new Response(`<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${NOMBRE} · Claude</title>
<style>body{font-family:system-ui,-apple-system,Segoe UI,sans-serif;background:#f4f2ee;color:#222;margin:0;display:flex;min-height:100vh;align-items:center;justify-content:center}
.c{background:#fff;border-radius:14px;box-shadow:0 4px 20px #0001;padding:28px;max-width:380px;width:calc(100% - 32px)}h1{font-size:1.15rem;margin:0 0 6px}p{color:#555;font-size:.9rem;line-height:1.4}
label{display:block;font-size:.85rem;margin:14px 0 4px;color:#444}select,input{width:100%;box-sizing:border-box;padding:10px;border:1px solid #ccc;border-radius:8px;font-size:1rem}
button{margin-top:18px;width:100%;padding:11px;border:0;border-radius:8px;background:#3f7d6e;color:#fff;font-size:1rem;cursor:pointer}.e{background:#fdeceb;color:#c0392b;padding:10px;border-radius:8px;font-size:.88rem}</style></head>
<body><div class="c">${body}</div></body></html>`, { status, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "X-Frame-Options": "DENY" } });

// ---------------------------------------------------------------- OAuth (para que Claude inicie sesión) ----------------
const metaRecurso = () => ({ resource: BASE, authorization_servers: [BASE], bearer_methods_supported: ["header"], resource_name: NOMBRE });
const metaServidor = () => ({
  issuer: BASE,
  authorization_endpoint: BASE + "/authorize",
  token_endpoint: BASE + "/token",
  registration_endpoint: BASE + "/register",
  response_types_supported: ["code"],
  grant_types_supported: ["authorization_code", "refresh_token"],
  code_challenge_methods_supported: ["S256"],
  token_endpoint_auth_methods_supported: ["none"],
  scopes_supported: ["consulta"],
  subject_types_supported: ["public"],
});
const noAutorizado = (msg = "Falta iniciar sesión.") =>
  json({ error: "invalid_token", error_description: msg }, 401, {
    "WWW-Authenticate": `Bearer resource_metadata="${BASE}/.well-known/oauth-protected-resource", error="invalid_token"`,
  });

async function registrar(req: Request) {
  let b: any = {};
  try { b = await req.json(); } catch { /* vacío */ }
  const uris: string[] = Array.isArray(b.redirect_uris) ? b.redirect_uris.map(String) : [];
  if (!uris.length || !uris.every(REDIRECT_OK)) return json({ error: "invalid_redirect_uri", error_description: "Solo se aceptan direcciones de Claude." }, 400);
  const client_id = await firmar("cli", { ru: uris, n: String(b.client_name || "Claude").slice(0, 60) });
  return json({
    client_id, client_id_issued_at: Math.floor(Date.now() / 1000), redirect_uris: uris, client_name: b.client_name || "Claude",
    token_endpoint_auth_method: "none", grant_types: ["authorization_code", "refresh_token"], response_types: ["code"],
  }, 201);
}

async function paramsAutorizar(p: URLSearchParams) {
  const cli = await leerFirma("cli", p.get("client_id") || "");
  const ru = p.get("redirect_uri") || "";
  if (!cli) return { error: "Este enlace de Claude no es válido. Vuelve a conectar desde Claude." };
  if (!ru || !(cli.ru || []).includes(ru) || !REDIRECT_OK(ru)) return { error: "La dirección de regreso no es de Claude." };
  if ((p.get("response_type") || "code") !== "code") return { error: "Tipo de respuesta no soportado." };
  if (!p.get("code_challenge") || (p.get("code_challenge_method") || "S256") !== "S256") return { error: "Falta la protección PKCE (S256)." };
  return { ok: true, ru, cid: p.get("client_id")! };
}
// Personas que pueden aparecer en la lista de la página de entrada (solo nombre e id).
async function nombresPermitidos() {
  const staff = await sbAll("personal", "id,name,perm,active", "&active=neq.false");
  const lista: any[] = [];
  for (const u of staff) if (await permitido(u)) lista.push({ id: u.id, name: u.name });
  return lista.sort((a, b) => String(a.name).localeCompare(String(b.name), "es"));
}
// Revisa usuario y código. Devuelve { error } o { redirect } (la dirección de Claude con el código de autorización).
async function intentarEntrar(p: URLSearchParams): Promise<{ error?: string; redirect?: string }> {
  const v = await paramsAutorizar(p);
  if (v.error) return { error: v.error };
  const uid = p.get("uid") || "", pin = p.get("pin") || "";
  if (!uid || !pin) return { error: "Elige tu nombre y escribe tu código." };
  if ((await fallosRecientes(uid)) >= MAX_FALLOS) return { error: `Demasiados intentos. Espera ${BLOQUEO_MIN} minutos.` };
  const u = await persona(uid);
  if (!u || u.active === false || !u.password || !same(String(u.password), pin)) {
    await bitacora(uid, "login_fallido", { motivo: "código" });
    return { error: "Usuario o código incorrecto." };
  }
  if (!(await puedeEntrar(u))) {
    await bitacora(uid, "login_fallido", { motivo: "puesto", puesto: u.perm });
    return { error: "Tu puesto no tiene acceso a la consulta con Claude." };
  }
  const code = await firmar("code", {
    w: u.id, v: await huella(u.password), cc: p.get("code_challenge"), ru: v.ru, cid: await sha256b64u(v.cid!), exp: Date.now() + CODE_MIN * 60000,
  });
  await bitacora(u.id, "login", { cliente: "Claude" });
  const back = new URL(v.ru!);
  back.searchParams.set("code", code);
  if (p.get("state")) back.searchParams.set("state", p.get("state")!);
  return { redirect: back.toString() };
}

// --- Página de entrada en el portal (MCP_LOGIN_URL) ---
// Supabase muestra como TEXTO cualquier página HTML servida desde *.supabase.co, así que la página de entrada vive
// en el portal (conectar-claude.html) y habla con esta función solo con JSON. Solo se acepta ese origen.
const corsLogin = () => ({ ...CORS, "Access-Control-Allow-Origin": LOGIN_ORIGIN || "null", Vary: "Origin" });
const jsonLogin = (o: unknown, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { ...corsLogin(), "Content-Type": "application/json", "Cache-Control": "no-store" } });
async function opcionesLogin(req: Request) {
  const p = new URL(req.url).searchParams;
  const v = await paramsAutorizar(p);
  if (v.error) return jsonLogin({ error: v.error }, 400);
  return jsonLogin({ nombre: NOMBRE, puestos: ROLES.map((r) => PERM_LABEL[r] || r), personas: await nombresPermitidos() });
}
async function entrarLogin(req: Request) {
  if (!LOGIN_ORIGIN || req.headers.get("origin") !== LOGIN_ORIGIN) return jsonLogin({ error: "Origen no permitido." }, 403);
  let b: any = {};
  try { b = await req.json(); } catch { return jsonLogin({ error: "Datos inválidos." }, 400); }
  const p = new URLSearchParams(Object.entries(b || {}).map(([k, x]) => [k, String(x ?? "")]));
  const r = await intentarEntrar(p);
  return jsonLogin(r, r.error ? 400 : 200);
}

// --- Página de entrada servida por la función (solo funciona con un dominio propio delante de Supabase) ---
async function formulario(p: URLSearchParams, error = "") {
  const lista = await nombresPermitidos();
  const ocultos = ["client_id", "redirect_uri", "state", "code_challenge", "code_challenge_method", "scope", "resource"]
    .map((k) => `<input type="hidden" name="${k}" value="${esc(p.get(k) || "")}">`).join("");
  return html(`<h1>Conectar Claude con ${NOMBRE}</h1>
<p>Entra con tu usuario y tu código del portal. Solo pueden conectarse ${ROLES.map((r) => PERM_LABEL[r] || r).join(" y ")}. Claude podrá <b>consultar</b> la información, no cambiarla.</p>
${error ? `<div class="e">${esc(error)}</div>` : ""}
<form method="post" action="${BASE}/authorize">${ocultos}
<label>Tu nombre</label><select name="uid" required><option value="">Elige…</option>${lista.map((u) => `<option value="${esc(u.id)}">${esc(u.name)}</option>`).join("")}</select>
<label>Tu código de acceso</label><input name="pin" type="password" inputmode="numeric" autocomplete="current-password" required>
<button>Conectar</button></form>`);
}
async function autorizar(req: Request) {
  if (req.method === "GET") {
    const url = new URL(req.url);
    // Con página en el portal: se manda allá con los mismos datos que trajo Claude.
    if (LOGIN_URL) return new Response(null, { status: 302, headers: { Location: LOGIN_URL + url.search, "Cache-Control": "no-store" } });
    const v = await paramsAutorizar(url.searchParams);
    if (v.error) return html(`<h1>No se puede conectar</h1><div class="e">${esc(v.error)}</div>`, 400);
    return formulario(url.searchParams);
  }
  if ((req.headers.get("content-type") || "").includes("json")) return entrarLogin(req);
  const p = new URLSearchParams(await req.text());
  const r = await intentarEntrar(p);
  if (r.redirect) return new Response(null, { status: 302, headers: { Location: r.redirect, "Cache-Control": "no-store" } });
  if (r.error && !(await paramsAutorizar(p)).ok) return html(`<h1>No se puede conectar</h1><div class="e">${esc(r.error)}</div>`, 400);
  return formulario(p, r.error);
}
async function pases(u: any) {
  const v = await huella(u.password);
  return {
    access_token: await firmar("at", { w: u.id, v, exp: Date.now() + ACCESS_HORAS * 3600000 }),
    token_type: "Bearer",
    expires_in: ACCESS_HORAS * 3600,
    refresh_token: await firmar("rt", { w: u.id, v, exp: Date.now() + REFRESH_DIAS * 86400000 }),
    scope: "consulta",
  };
}
async function token(req: Request) {
  const ct = req.headers.get("content-type") || "";
  const p = ct.includes("json") ? new URLSearchParams(Object.entries(await req.json().catch(() => ({}))).map(([k, x]) => [k, String(x)])) : new URLSearchParams(await req.text());
  const err = (e: string, d: string) => json({ error: e, error_description: d }, 400);
  const g = p.get("grant_type");
  let w = "", v = "";
  if (g === "authorization_code") {
    const c = await leerFirma("code", p.get("code") || "");
    if (!c) return err("invalid_grant", "Código vencido o inválido.");
    if (c.ru !== p.get("redirect_uri")) return err("invalid_grant", "La dirección de regreso no coincide.");
    if (p.get("client_id") && c.cid !== (await sha256b64u(p.get("client_id")!))) return err("invalid_grant", "El cliente no coincide.");
    if (!p.get("code_verifier") || (await sha256b64u(p.get("code_verifier")!)) !== c.cc) return err("invalid_grant", "PKCE no coincide.");
    w = c.w; v = c.v;
  } else if (g === "refresh_token") {
    const r = await leerFirma("rt", p.get("refresh_token") || "");
    if (!r) return err("invalid_grant", "Vuelve a iniciar sesión.");
    w = r.w; v = r.v;
  } else return err("unsupported_grant_type", "Solo authorization_code y refresh_token.");
  const u = await persona(w);
  if (!u || !(await puedeEntrar(u)) || !same(await huella(u.password), v)) return err("invalid_grant", "Tu acceso cambió: vuelve a iniciar sesión.");
  return json(await pases(u));
}
// Revisa el pase en CADA pregunta y devuelve a la persona (o null).
async function quienPregunta(req: Request) {
  const h = req.headers.get("authorization") || "";
  const m = h.match(/^Bearer\s+(.+)$/i);
  if (!m) return null;
  const t = await leerFirma("at", m[1].trim());
  if (!t) return null;
  const u = await persona(t.w);
  if (!u || !(await puedeEntrar(u)) || !same(await huella(u.password), t.v)) return null;
  return u;
}

// ---------------------------------------------------------------- datos del portal ------------------------------------
type Datos = { staff: any[]; clientes: any[]; proyectos: any[]; tareas: any[] };
async function cargar(): Promise<Datos> {
  const [staff, clientes, proyectos, tareas] = await Promise.all([
    sbAll("personal", "id,name,role_puesto,perm,team,email_work,active"),
    sbAll("clientes", "id,name,activo,tipo,contactos,general_responsible_id"),
    sbAll("proyectos", "id,name,cliente_id,status,start_date,end_date,pm_ids"),
    sbAll("tareas", "id,proyecto_id,name,subtitle,status,due_date,responsible_id,subtasks,urgente,tags,ciclo"),
  ]);
  return { staff, clientes, proyectos, tareas };
}
const norm = (s: unknown) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
function hoy(offsetDias = 0) {
  const d = new Date(Date.now() + offsetDias * 86400000);
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}
const sumaDias = (iso: string, n: number) => new Date(Date.parse(iso + "T12:00:00Z") + n * 86400000).toISOString().slice(0, 10);
const dia = (x: unknown) => (typeof x === "string" && /^\d{4}-\d{2}-\d{2}/.test(x) ? x.slice(0, 10) : "");
const ABIERTA = (t: any) => !["done", "cancelled", "concluded"].includes(t.status || "to-do");
const ESTADO: Record<string, string> = { "to-do": "Por hacer", "in-progress": "En proceso", ajuste: "En ajuste", "on-hold": "En pausa", done: "Terminada", cancelled: "Cancelada", concluded: "Concluida", active: "Activo" };

function indices(d: Datos) {
  const persona = new Map(d.staff.map((u) => [u.id, u]));
  const cliente = new Map(d.clientes.map((c) => [c.id, c]));
  const proyecto = new Map(d.proyectos.map((p) => [p.id, p]));
  const tarea = new Map(d.tareas.map((t) => [t.id, t]));
  const nom = (id: string) => (id ? (persona.get(id)?.name || id) : "");
  const proyDe = (t: any) => proyecto.get(t.proyecto_id);
  const cliDe = (t: any) => cliente.get(proyDe(t)?.cliente_id);
  const contacto = (c: any, id: string) => (c?.contactos || []).find((q: any) => q.id === id);
  return { persona, cliente, proyecto, tarea, nom, proyDe, cliDe, contacto };
}
// Encuentra personas por nombre o id (ej. «mich» → Michell). Devuelve los ids.
function buscaPersonas(d: Datos, q?: string) {
  if (!q) return null;
  const n = norm(q);
  const ids = d.staff.filter((u) => u.id === q || norm(u.name).includes(n)).map((u) => u.id);
  if (!ids.length) throw new Error(`No encontré a nadie del equipo con «${q}». Usa la herramienta carga_de_trabajo para ver los nombres.`);
  return new Set(ids);
}
function buscaClientes(d: Datos, q?: string) {
  if (!q) return null;
  const n = norm(q);
  const ids = d.clientes.filter((c) => c.id === q || norm(c.name).includes(n)).map((c) => c.id);
  if (!ids.length) throw new Error(`No encontré ningún cliente con «${q}».`);
  return new Set(ids);
}
const ultimaRespuesta = (s: any) => { const r = (s.sesion && s.sesion.respuestas) || []; return r.length ? r[r.length - 1] : null; };
// Las citas «unidas» apuntan a otra subtarea (la principal); se muestran una sola vez.
function* subtareas(d: Datos) {
  for (const t of d.tareas) for (const s of (Array.isArray(t.subtasks) ? t.subtasks : [])) if (!s.unida) yield { t, s };
}
const recorta = <T>(arr: T[], lim: number) => ({ total: arr.length, mostrando: Math.min(arr.length, lim), hay_mas: arr.length > lim, items: arr.slice(0, lim) });
const limite = (x: unknown, def = 50, max = 200) => Math.max(1, Math.min(max, Number(x) || def));

// ---------------------------------------------------------------- herramientas ---------------------------------------
type Tool = { name: string; description: string; inputSchema: any; run: (a: any, u: any) => Promise<unknown> };
const S = (props: Record<string, any>, req: string[] = []) => ({ type: "object", properties: props, required: req, additionalProperties: false });
const P = {
  persona: { type: "string", description: "Nombre (o parte) de la persona del equipo, ej. «Michell»" },
  cliente: { type: "string", description: "Nombre (o parte) del cliente" },
  desde: { type: "string", description: "Fecha inicial AAAA-MM-DD" },
  hasta: { type: "string", description: "Fecha final AAAA-MM-DD" },
  limite: { type: "integer", description: "Máximo de resultados (50 por defecto)" },
};

function filaTarea(ix: ReturnType<typeof indices>, t: any, today: string) {
  const subs = (t.subtasks || []).filter((s: any) => !s.unida);
  return {
    id: t.id, tarea: t.name, proyecto: ix.proyDe(t)?.name || "", cliente: ix.cliDe(t)?.name || "",
    responsable: ix.nom(t.responsible_id), estado: ESTADO[t.status] || t.status, fecha_limite: dia(t.due_date) || null,
    vencida: ABIERTA(t) && !!dia(t.due_date) && dia(t.due_date) < today, urgente: !!t.urgente,
    subtareas_pendientes: subs.filter((s: any) => !s.done).length, subtareas_total: subs.length,
  };
}
function filaSub(ix: ReturnType<typeof indices>, t: any, s: any) {
  const c = ix.cliDe(t);
  const r = ultimaRespuesta(s);
  return {
    fecha: dia(s.date) || null, hora: s.time || null, duracion_min: s.durMin || null, actividad: s.name, tarea: t.name, tarea_id: t.id, subtarea_id: s.id,
    proyecto: ix.proyDe(t)?.name || "", cliente: c?.name || "", responsable: ix.nom(s.personId),
    participantes: (s.team || []).map(ix.nom).filter(Boolean),
    invitados_cliente: (s.invitados || []).map((id: string) => ix.contacto(c, id)?.name || "contacto").filter(Boolean),
    hecha: !!s.done, respuesta_cliente: r ? r.estado : null,
  };
}

const TOOLS: Tool[] = [
  {
    name: "panorama_hoy",
    description: "Resumen del día en el portal: tareas vencidas, lo que vence hoy y en los próximos 7 días, y las actividades/citas de hoy. Opcional: de una sola persona.",
    inputSchema: S({ persona: P.persona }),
    async run(a) {
      const d = await cargar(), ix = indices(d), today = hoy(), semana = sumaDias(today, 7);
      const quien = buscaPersonas(d, a.persona);
      const mia = (t: any) => !quien || quien.has(t.responsible_id);
      const abiertas = d.tareas.filter((t) => ABIERTA(t) && mia(t));
      const vencidas = abiertas.filter((t) => dia(t.due_date) && dia(t.due_date) < today);
      const hoyT = abiertas.filter((t) => dia(t.due_date) === today);
      const prox = abiertas.filter((t) => dia(t.due_date) > today && dia(t.due_date) <= semana);
      const hoyS = [...subtareas(d)].filter(({ s }) => dia(s.date) === today && (!quien || quien.has(s.personId) || (s.team || []).some((x: string) => quien.has(x))))
        .sort((x, y) => String(x.s.time || "99").localeCompare(String(y.s.time || "99")));
      const ord = (arr: any[]) => arr.sort((x, y) => dia(x.due_date).localeCompare(dia(y.due_date)));
      return {
        hoy: today, persona: a.persona || "todo el equipo",
        totales: { tareas_abiertas: abiertas.length, vencidas: vencidas.length, vencen_hoy: hoyT.length, vencen_proximos_7_dias: prox.length, actividades_hoy: hoyS.length },
        vencidas: recorta(ord(vencidas).map((t) => filaTarea(ix, t, today)), 30),
        vencen_hoy: recorta(hoyT.map((t) => filaTarea(ix, t, today)), 30),
        proximos_7_dias: recorta(ord(prox).map((t) => filaTarea(ix, t, today)), 30),
        actividades_hoy: recorta(hoyS.map(({ t, s }) => filaSub(ix, t, s)), 50),
      };
    },
  },
  {
    name: "buscar_tareas",
    description: "Busca tareas del portal por persona responsable, estado, cliente, proyecto, rango de fecha límite, urgentes o texto. Úsala para «tareas pendientes de X», «qué está vencido en el cliente Y», etc.",
    inputSchema: S({
      persona: { type: "string", description: "Responsable de la tarea o de alguna subtarea pendiente (nombre o parte)" },
      estado: { type: "string", enum: ["pendientes", "vencidas", "terminadas", "todas"], description: "pendientes por defecto" },
      cliente: P.cliente, proyecto: { type: "string", description: "Nombre (o parte) del proyecto" },
      desde: { type: "string", description: "Fecha límite desde AAAA-MM-DD" }, hasta: { type: "string", description: "Fecha límite hasta AAAA-MM-DD" },
      texto: { type: "string", description: "Palabras en el nombre, subtítulo, etiquetas o subtareas" },
      urgentes: { type: "boolean", description: "Solo urgentes" }, limite: P.limite,
    }),
    async run(a) {
      const d = await cargar(), ix = indices(d), today = hoy();
      const quien = buscaPersonas(d, a.persona), clis = buscaClientes(d, a.cliente);
      const pr = a.proyecto ? norm(a.proyecto) : "", tx = a.texto ? norm(a.texto) : "";
      const estado = a.estado || "pendientes";
      const out = d.tareas.filter((t) => {
        if (estado === "pendientes" && !ABIERTA(t)) return false;
        if (estado === "vencidas" && !(ABIERTA(t) && dia(t.due_date) && dia(t.due_date) < today)) return false;
        if (estado === "terminadas" && ABIERTA(t)) return false;
        if (quien && !quien.has(t.responsible_id) && !(t.subtasks || []).some((s: any) => !s.done && quien.has(s.personId))) return false;
        if (clis && !clis.has(ix.proyDe(t)?.cliente_id)) return false;
        if (pr && !norm(ix.proyDe(t)?.name).includes(pr)) return false;
        if (a.desde && !(dia(t.due_date) >= a.desde)) return false;
        if (a.hasta && !(dia(t.due_date) && dia(t.due_date) <= a.hasta)) return false;
        if (a.urgentes && !t.urgente) return false;
        if (tx && !norm([t.name, t.subtitle, ...(t.tags || []), ...(t.subtasks || []).map((s: any) => s.name)].join(" ")).includes(tx)) return false;
        return true;
      }).sort((x, y) => (dia(x.due_date) || "9999").localeCompare(dia(y.due_date) || "9999"));
      return { hoy: today, filtro: { ...a, estado }, ...recorta(out.map((t) => filaTarea(ix, t, today)), limite(a.limite)) };
    },
  },
  {
    name: "ver_tarea",
    description: "Detalle completo de UNA tarea: subtareas (responsable, fecha, hora, si está hecha, respuesta del cliente), comentarios recientes e historial de cambios. Pide el id que devuelven las otras herramientas, o parte del nombre.",
    inputSchema: S({ tarea: { type: "string", description: "Id de la tarea (recomendado) o parte de su nombre" } }, ["tarea"]),
    async run(a) {
      const d = await cargar(), ix = indices(d), today = hoy();
      let t = ix.tarea.get(a.tarea);
      if (!t) {
        const n = norm(a.tarea), m = d.tareas.filter((x) => norm(x.name).includes(n));
        if (!m.length) throw new Error(`No encontré la tarea «${a.tarea}».`);
        if (m.length > 1) return { aviso: "Hay varias tareas con ese nombre; vuelve a llamar con el id.", opciones: m.slice(0, 15).map((x) => filaTarea(ix, x, today)) };
        t = m[0];
      }
      const id = encodeURIComponent(t.id);
      const [coms, log] = await Promise.all([
        sb(`comentarios?select=user_id,text,ts&tarea_id=eq.${id}&order=ts.desc&limit=20`).catch(() => []),
        sb(`log?select=*&tarea_id=eq.${id}&order=ts.desc&limit=20`).catch(() => []),
      ]);
      return {
        ...filaTarea(ix, t, today), subtitulo: t.subtitle || "", etiquetas: t.tags || [],
        subtareas: (t.subtasks || []).filter((s: any) => !s.unida).map((s: any) => filaSub(ix, t, s)),
        comentarios_recientes: (coms || []).map((c: any) => ({ fecha: c.ts, quien: ix.nom(c.user_id), texto: String(c.text || "").slice(0, 600) })),
        historial_reciente: (log || []).map((l: any) => ({ fecha: l.ts, quien: ix.nom(l.user_id), cambio: String(l.action ?? l.text ?? "").slice(0, 300) })),
      };
    },
  },
  {
    name: "agenda",
    description: "Actividades con fecha (sesiones, citas, reuniones, entregas) en un rango. Por defecto de hoy a 7 días. Filtra por persona (responsable o participante), cliente o solo citas con invitados del cliente.",
    inputSchema: S({ desde: P.desde, hasta: P.hasta, persona: P.persona, cliente: P.cliente, solo_citas: { type: "boolean", description: "Solo actividades con contactos del cliente invitados" }, incluir_hechas: { type: "boolean" }, limite: P.limite }),
    async run(a) {
      const d = await cargar(), ix = indices(d);
      const desde = a.desde || hoy(), hasta = a.hasta || sumaDias(desde, 7);
      const quien = buscaPersonas(d, a.persona), clis = buscaClientes(d, a.cliente);
      const out = [...subtareas(d)].filter(({ t, s }) => {
        const f = dia(s.date);
        if (!f || f < desde || f > hasta) return false;
        if (!a.incluir_hechas && s.done) return false;
        if (quien && !quien.has(s.personId) && !(s.team || []).some((x: string) => quien.has(x))) return false;
        if (clis && !clis.has(ix.proyDe(t)?.cliente_id)) return false;
        if (a.solo_citas && !(s.invitados || []).length) return false;
        return true;
      }).sort((x, y) => (dia(x.s.date) + (x.s.time || "99")).localeCompare(dia(y.s.date) + (y.s.time || "99")));
      return { desde, hasta, ...recorta(out.map(({ t, s }) => filaSub(ix, t, s)), limite(a.limite, 100)) };
    },
  },
  {
    name: "carga_de_trabajo",
    description: "Cuánto trabajo tiene cada persona activa del equipo: tareas abiertas y vencidas como responsable, subtareas pendientes, actividades y minutos agendados en los próximos 7 días.",
    inputSchema: S({ equipo: { type: "string", description: "Opcional: solo un equipo (ej. Marketing)" } }),
    async run(a) {
      const d = await cargar(), today = hoy(), semana = sumaDias(today, 7);
      const fila = new Map<string, any>();
      for (const u of d.staff) if (u.active !== false && (!a.equipo || norm(u.team).includes(norm(a.equipo))))
        fila.set(u.id, { persona: u.name, puesto: PERM_LABEL[u.perm] || u.perm, rol: u.role_puesto || "", equipo: u.team || "", tareas_abiertas: 0, tareas_vencidas: 0, subtareas_pendientes: 0, subtareas_vencidas: 0, actividades_7_dias: 0, minutos_7_dias: 0 });
      for (const t of d.tareas) if (ABIERTA(t)) {
        const f = fila.get(t.responsible_id);
        if (f) { f.tareas_abiertas++; if (dia(t.due_date) && dia(t.due_date) < today) f.tareas_vencidas++; }
      }
      for (const { s } of subtareas(d)) if (!s.done) {
        const f = fila.get(s.personId); if (!f) continue;
        f.subtareas_pendientes++;
        const sd = dia(s.date);
        if (sd && sd < today) f.subtareas_vencidas++;
        if (sd && sd >= today && sd <= semana) { f.actividades_7_dias++; f.minutos_7_dias += Number(s.durMin) || 0; }
      }
      return { hoy: today, personas: [...fila.values()].sort((x, y) => y.tareas_abiertas + y.subtareas_pendientes - x.tareas_abiertas - x.subtareas_pendientes) };
    },
  },
  {
    name: "buscar_clientes",
    description: "Lista de clientes con sus proyectos activos y tareas abiertas/vencidas. Filtra por texto o solo activos.",
    inputSchema: S({ texto: { type: "string" }, solo_activos: { type: "boolean", description: "true por defecto" }, limite: P.limite }),
    async run(a) {
      const d = await cargar(), ix = indices(d), today = hoy(), tx = norm(a.texto || "");
      const out = d.clientes.filter((c) => (a.solo_activos === false || c.activo !== false) && (!tx || norm(c.name).includes(tx))).map((c) => {
        const proys = d.proyectos.filter((p) => p.cliente_id === c.id);
        const pids = new Set(proys.map((p) => p.id));
        const ts = d.tareas.filter((t) => pids.has(t.proyecto_id) && ABIERTA(t));
        return {
          id: c.id, cliente: c.name, activo: c.activo !== false, tipo: c.tipo || "", responsable_general: ix.nom(c.general_responsible_id),
          proyectos: proys.length, proyectos_activos: proys.filter((p) => !["cancelled", "done", "concluded"].includes(p.status)).length,
          tareas_abiertas: ts.length, tareas_vencidas: ts.filter((t) => dia(t.due_date) && dia(t.due_date) < today).length,
        };
      }).sort((x, y) => String(x.cliente).localeCompare(String(y.cliente), "es"));
      return recorta(out, limite(a.limite, 100));
    },
  },
  {
    name: "ver_cliente",
    description: "Ficha de un cliente: contactos (nombre, puesto y correo), proyectos con su avance y las próximas actividades/citas.",
    inputSchema: S({ cliente: { type: "string", description: "Id o nombre (o parte) del cliente" } }, ["cliente"]),
    async run(a) {
      const d = await cargar(), ix = indices(d), today = hoy();
      const ids = [...buscaClientes(d, a.cliente)!];
      if (ids.length > 1 && !ix.cliente.get(a.cliente)) return { aviso: "Hay varios clientes con ese nombre; vuelve a llamar con el id.", opciones: ids.slice(0, 20).map((id) => ({ id, cliente: ix.cliente.get(id).name })) };
      const c = ix.cliente.get(ids[0]);
      const proys = d.proyectos.filter((p) => p.cliente_id === c.id);
      const pids = new Set(proys.map((p) => p.id));
      const prox = [...subtareas(d)].filter(({ t, s }) => pids.has(t.proyecto_id) && !s.done && dia(s.date) >= today)
        .sort((x, y) => (dia(x.s.date) + (x.s.time || "")).localeCompare(dia(y.s.date) + (y.s.time || ""))).slice(0, 20);
      return {
        id: c.id, cliente: c.name, activo: c.activo !== false, tipo: c.tipo || "", responsable_general: ix.nom(c.general_responsible_id),
        contactos: (c.contactos || []).map((q: any) => ({ nombre: q.name || "", puesto: q.role || q.puesto || "", correo: q.email || "" })),
        proyectos: proys.map((p) => {
          const ts = d.tareas.filter((t) => t.proyecto_id === p.id);
          return {
            proyecto: p.name, estado: ESTADO[p.status] || p.status || "", inicio: dia(p.start_date) || null, fin: dia(p.end_date) || null,
            pm: (p.pm_ids || []).map(ix.nom), tareas_total: ts.length, tareas_abiertas: ts.filter(ABIERTA).length,
            tareas_vencidas: ts.filter((t) => ABIERTA(t) && dia(t.due_date) && dia(t.due_date) < today).length,
          };
        }),
        proximas_actividades: prox.map(({ t, s }) => filaSub(ix, t, s)),
      };
    },
  },
  {
    name: "estado_citas",
    description: "Citas con contactos del cliente invitados y lo que respondió el cliente (confirmado, reprogramar, cancelado o sin respuesta), y si ya se le mandó la invitación por correo. Por defecto de hace 7 días a 30 días adelante.",
    inputSchema: S({ desde: P.desde, hasta: P.hasta, cliente: P.cliente, respuesta: { type: "string", enum: ["confirmado", "reprogramar", "cancelado", "sin_respuesta", "todas"] }, limite: P.limite }),
    async run(a) {
      const d = await cargar(), ix = indices(d);
      const desde = a.desde || sumaDias(hoy(), -7), hasta = a.hasta || sumaDias(hoy(), 30), clis = buscaClientes(d, a.cliente);
      const want = a.respuesta || "todas";
      const out = [...subtareas(d)].filter(({ t, s }) => {
        const f = dia(s.date);
        if (!(s.invitados || []).length || !f || f < desde || f > hasta) return false;
        if (clis && !clis.has(ix.proyDe(t)?.cliente_id)) return false;
        const r = ultimaRespuesta(s);
        if (want === "sin_respuesta") return !r;
        if (want !== "todas") return r && r.estado === want;
        return true;
      }).sort((x, y) => (dia(x.s.date) + (x.s.time || "")).localeCompare(dia(y.s.date) + (y.s.time || ""))).map(({ t, s }) => {
        const r = ultimaRespuesta(s), correos = (s.sesion && s.sesion.correos) || [];
        return { ...filaSub(ix, t, s), respondio_el: r ? r.ts : null, razon: r ? r.razon || "" : "", invitacion_enviada: correos.some((x: any) => x.tipo === "invitacion"), ultimo_correo: correos.length ? correos[correos.length - 1].ts : null };
      });
      const cuenta = (e: string | null) => out.filter((x) => x.respuesta_cliente === e).length;
      return { desde, hasta, resumen: { confirmadas: cuenta("confirmado"), piden_reprogramar: cuenta("reprogramar"), canceladas: cuenta("cancelado"), sin_respuesta: cuenta(null) }, ...recorta(out, limite(a.limite, 100)) };
    },
  },
  {
    name: "finanzas_cliente",
    description: "Pagos por cliente: lo pendiente, lo vencido y lo pagado en un rango. Solo para quien tiene el permiso «Finanzas y KPIs» en el portal.",
    inputSchema: S({ cliente: P.cliente, desde: { type: "string", description: "Pagos con vencimiento desde AAAA-MM-DD (por defecto, hace 90 días)" }, hasta: P.hasta }),
    async run(a, u) {
      if (!(await puedeFinanzas(u))) throw new Error("Tu perfil no tiene el permiso «Finanzas y KPIs» en el portal.");
      const d = await cargar(), ix = indices(d), today = hoy();
      const clis = buscaClientes(d, a.cliente), desde = a.desde || sumaDias(today, -90), hasta = a.hasta || sumaDias(today, 365);
      const pagos = await sbAll("pagos", "id,proyecto_id,amount,due_date,paid,paid_date,detalle");
      const por = new Map<string, any>();
      for (const p of pagos) {
        const pr = ix.proyecto.get(p.proyecto_id), c = pr && ix.cliente.get(pr.cliente_id);
        if (!c || (clis && !clis.has(c.id))) continue;
        const f = dia(p.due_date);
        if (f && (f < desde || f > hasta)) continue;
        const x = por.get(c.id) || { cliente: c.name, pendiente: 0, vencido: 0, pagado: 0, pagos_pendientes: [] as any[] };
        const m = Number(p.amount) || 0;
        if (p.paid) x.pagado += m;
        else {
          x.pendiente += m;
          if (f && f < today) x.vencido += m;
          x.pagos_pendientes.push({ proyecto: pr.name, monto: m, vence: f || null, vencido: !!f && f < today, detalle: p.detalle || "" });
        }
        por.set(c.id, x);
      }
      const out = [...por.values()].sort((x, y) => y.vencido - x.vencido || y.pendiente - x.pendiente);
      out.forEach((x) => x.pagos_pendientes.sort((p: any, q: any) => String(p.vence).localeCompare(String(q.vence))));
      return { moneda: "MXN", desde, hasta, clientes: out };
    },
  },
];

// ---------------------------------------------------------------- MCP (JSON-RPC por HTTP) ------------------------------
const PROTOCOLOS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];
const INSTRUCCIONES = `Conector de SOLO LECTURA del portal ${NOMBRE} (gestión de tareas, proyectos, clientes y citas de Nuwek).
Las fechas están en hora de la Ciudad de México. «Vencida» = abierta con fecha límite anterior a hoy.
Para preguntas generales empieza con panorama_hoy o carga_de_trabajo; para detalle usa ver_tarea o ver_cliente con el id que te devuelven.
No hay herramientas para cambiar datos: si piden un cambio, indica que se hace en el portal.`;

async function rpc(msg: any, u: any) {
  const id = msg.id;
  const ok = (result: unknown) => ({ jsonrpc: "2.0", id, result });
  const fail = (code: number, message: string) => ({ jsonrpc: "2.0", id, error: { code, message } });
  switch (msg.method) {
    case "initialize": {
      const pedido = msg.params?.protocolVersion;
      return ok({
        protocolVersion: PROTOCOLOS.includes(pedido) ? pedido : PROTOCOLOS[1],
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: "gestion-nuwek", title: NOMBRE, version: VERSION },
        instructions: INSTRUCCIONES,
      });
    }
    case "ping": return ok({});
    case "tools/list":
      return ok({ tools: TOOLS.map((t) => ({ name: t.name, description: t.description, inputSchema: t.inputSchema, annotations: { readOnlyHint: true, openWorldHint: false } })) });
    case "tools/call": {
      const t = TOOLS.find((x) => x.name === msg.params?.name);
      if (!t) return fail(-32602, "Herramienta desconocida: " + msg.params?.name);
      const args = msg.params?.arguments || {};
      _perfiles = null;
      try {
        const r = await t.run(args, u);
        await bitacora(u.id, "consulta", { herramienta: t.name, argumentos: args });
        return ok({ content: [{ type: "text", text: JSON.stringify(r, null, 1) }] });
      } catch (e) {
        await bitacora(u.id, "consulta_error", { herramienta: t.name, argumentos: args, error: String((e as Error).message) });
        return ok({ isError: true, content: [{ type: "text", text: "No se pudo: " + (e as Error).message }] });
      }
    }
    case "resources/list": return ok({ resources: [] });
    case "prompts/list": return ok({ prompts: [] });
    default:
      if (id === undefined || id === null) return null; // notificación: no lleva respuesta
      return fail(-32601, "Método no soportado: " + msg.method);
  }
}
async function mcp(req: Request) {
  if (req.method === "GET") return new Response(null, { status: 405, headers: { ...CORS, Allow: "POST" } });
  if (req.method === "DELETE") return new Response(null, { status: 200, headers: CORS });
  const u = await quienPregunta(req);
  if (!u) return noAutorizado("Inicia sesión con tu usuario y código del portal.");
  let body: any;
  try { body = await req.json(); } catch { return json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "JSON inválido" } }, 400); }
  const lote = Array.isArray(body) ? body : [body];
  const res = (await Promise.all(lote.map((m) => rpc(m, u)))).filter(Boolean);
  if (!res.length) return new Response(null, { status: 202, headers: CORS });
  return json(Array.isArray(body) ? res : res[0]);
}

// ---------------------------------------------------------------- rutas ------------------------------------------------
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (!SECRET || SECRET.length < 24) return json({ error: "server_error", error_description: "Falta el secreto MCP_SECRET (mínimo 24 caracteres) en Supabase." }, 500);
  // En Supabase la ruta llega como /mcp-admin/<algo>; nos quedamos con <algo>.
  const path = new URL(req.url).pathname.replace(/^.*?\/mcp-admin/, "").replace(/\/+$/, "") || "/";
  try {
    if (path.startsWith("/.well-known/oauth-protected-resource")) return json(metaRecurso());
    if (path.startsWith("/.well-known/oauth-authorization-server") || path.startsWith("/.well-known/openid-configuration")) return json(metaServidor());
    if (path === "/register" && req.method === "POST") return await registrar(req);
    if (path === "/authorize/opciones") return await opcionesLogin(req);
    if (path === "/authorize") return await autorizar(req);
    if (path === "/token" && req.method === "POST") return await token(req);
    if (path === "/" || path === "/mcp") return await mcp(req);
    return json({ error: "not_found" }, 404);
  } catch (e) {
    console.error(e);
    return json({ error: "server_error", error_description: String((e as Error).message || e) }, 500);
  }
});
