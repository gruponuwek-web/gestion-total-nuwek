// ================== Conector de Claude para consultar el portal (Supabase Edge Function «mcp-admin») ==================
// Deja que Claude (web, escritorio, celular y Claude Code) CONSULTE el portal: tareas, agenda, citas, clientes y carga
// de trabajo. Es de SOLO LECTURA: no crea, no cambia y no borra nada en la base.
//
// Cómo se protege:
//   - Lee la base con la llave SECRETA de Supabase (SUPABASE_SERVICE_ROLE_KEY), que nunca sale de aquí. No usa la pública.
//   - Cada persona entra con su usuario y su código del portal (página /authorize). Cada quien tiene un PERFIL del
//     conector: Super usuario o las palomitas de Finanzas, RH y Project manager que Carlos marca en el portal
//     (Catálogos → 🤖 MCP, tabla mcp_accesos). Cada palomita abre herramientas y decide qué información se ve
//     (ver ACCIONES). Dirección («gerencia») siempre es Super usuario.
//   - Claude recibe un pase firmado con MCP_SECRET. En CADA pregunta se vuelve a leer a la persona: si ya no está
//     activa, si le cambiaron el código o el puesto, el pase deja de servir.
//   - Nunca devuelve códigos, RFC, CURP, NSS, sueldos, salud ni teléfonos personales.
//   - Cada inicio de sesión y cada consulta quedan en la tabla mcp_bitacora (y ahí se cuentan los intentos fallidos).
//
// Secretos (Supabase → Edge Functions → Secrets): MCP_SECRET (obligatorio). Opcionales: MCP_LOGIN_URL, MCP_ROLES,
// MCP_PERSONAS (formas anteriores de dar acceso: dan perfil Super usuario), MCP_PM_ALCANCE, MCP_BASE_URL.
// SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY los pone Supabase solo. Ver README.md.

const SB_URL = (Deno.env.get("SUPABASE_URL") ?? "").replace(/\/+$/, "");
const SB_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const SECRET = Deno.env.get("MCP_SECRET") ?? "";
const ROLES = (Deno.env.get("MCP_ROLES") || "gerencia,gerente").split(",").map((s) => s.trim()).filter(Boolean);
// Personas con acceso aunque su puesto no esté en MCP_ROLES: ids («u_123») o nombres tal como están en el portal, separados por comas.
const PERSONAS_EXTRA = (Deno.env.get("MCP_PERSONAS") || "").split(",").map((s) => s.trim()).filter(Boolean);
// Qué proyectos ve un Project manager: «propios» (por defecto: donde es PM o tiene tareas o actividades) o «todos».
const PM_ALCANCE = (Deno.env.get("MCP_PM_ALCANCE") || "propios").trim().toLowerCase() === "todos" ? "todos" : "propios";
const BASE = (Deno.env.get("MCP_BASE_URL") || SB_URL + "/functions/v1/mcp-admin").replace(/\/+$/, "");
// Página de entrada publicada con el portal (conectar-claude.html). Ver README, paso 4.
const LOGIN_URL = (Deno.env.get("MCP_LOGIN_URL") || "").trim();
const LOGIN_ORIGIN = (() => { try { return LOGIN_URL ? new URL(LOGIN_URL).origin : ""; } catch { return ""; } })();
const TZ = "America/Mexico_City";
const NOMBRE = "Gestión Nuwek";
const VERSION = "1.3.0";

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
// Lecturas que casi no cambian: se guardan 15 segundos para no consultar la base varias veces en la misma pregunta.
// Un cambio de perfil o de acceso se nota, a más tardar, 15 segundos después.
const CACHE_MS = 15000;
function cacheCorta<T>(leer: () => Promise<T>) {
  let valor: T | null = null, cuando = 0;
  return async () => {
    if (valor !== null && Date.now() - cuando < CACHE_MS) return valor;
    valor = await leer(); cuando = Date.now();
    return valor;
  };
}
const perfiles = cacheCorta<any[]>(async () => { try { return (await sb("perfiles?select=*")) || []; } catch { return []; } });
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

// ---------------------------------------------------------------- permisos del conector -------------------------------
// Las palomitas de Catálogos → 🤖 MCP (portal) llegan en mcp_accesos.acciones. Cada palomita abre herramientas y/o
// deja ver una parte de la información. Super usuario abre todo, incluidas las herramientas que se agreguen después.
type Area = "fin" | "rh" | "pm";
const ACCIONES: Record<string, { area: Area; herramientas: string[] }> = {
  // Finanzas
  fin_clientes: { area: "fin", herramientas: ["buscar_clientes", "ver_cliente"] },
  fin_proyectos: { area: "fin", herramientas: ["buscar_proyectos"] },
  fin_modulo: { area: "fin", herramientas: ["finanzas_cliente", "finanzas_resumen"] },
  // Recursos humanos (el módulo RH aún no está en el portal: se consulta con lo que ya registra el portal)
  rh_modulo: { area: "rh", herramientas: ["equipo_rh", "carga_de_trabajo"] },
  rh_tiempos: { area: "rh", herramientas: ["tiempos_por_persona"] },
  rh_filup: { area: "rh", herramientas: [] },          // reservado para el control RH tipo Filup (todavía no existe)
  // Project manager: además de abrir herramientas, deciden qué partes del proyecto se ven (ver nivelPm)
  pm_etapas: { area: "pm", herramientas: ["buscar_proyectos", "ver_proyecto"] },
  pm_frentes: { area: "pm", herramientas: ["buscar_proyectos", "ver_proyecto"] },
  pm_tareas: { area: "pm", herramientas: ["panorama_hoy", "buscar_tareas", "ver_tarea", "buscar_proyectos", "ver_proyecto"] },
  pm_subtareas: { area: "pm", herramientas: ["agenda", "estado_citas"] },
  pm_subsubtareas: { area: "pm", herramientas: [] },
};
const AREA_NOMBRE: Record<Area, string> = { fin: "Finanzas", rh: "Recursos humanos", pm: "Project manager" };
const ACCIONES_DE: Record<string, string[]> = {
  finanzas: Object.keys(ACCIONES).filter((k) => ACCIONES[k].area === "fin"),
  rh: Object.keys(ACCIONES).filter((k) => ACCIONES[k].area === "rh"),
  pm: Object.keys(ACCIONES).filter((k) => ACCIONES[k].area === "pm"),
};
// Cómo se puede escribir el perfil en la tabla mcp_accesos (sin importar acentos ni mayúsculas).
const NOMBRES_PERFIL: Record<string, string> = {
  super: "super", "super usuario": "super", superusuario: "super",
  finanzas: "finanzas",
  rh: "rh", "recursos humanos": "rh",
  pm: "pm", "project manager": "pm",
  ninguno: "ninguno",
};
type Fila = { perfil: string; acciones: Record<string, unknown> };
// Tabla mcp_accesos: (user_id, perfil, acciones). Si aún no tiene la columna «acciones», se lee solo el perfil; si la
// tabla no existe, se toma como vacía.
const accesos = cacheCorta<Map<string, Fila[]>>(async () => {
  let rows: any[] = [];
  try { rows = (await sb("mcp_accesos?select=user_id,perfil,acciones")) || []; }
  catch { try { rows = (await sb("mcp_accesos?select=user_id,perfil")) || []; } catch { rows = []; } }
  const m = new Map<string, Fila[]>();
  for (const r of rows) {
    const acc = r.acciones && typeof r.acciones === "object" && !Array.isArray(r.acciones) ? r.acciones : {};
    const k = String(r.user_id);
    m.set(k, [...(m.get(k) || []), { perfil: String(r.perfil ?? ""), acciones: acc }]);
  }
  return m;
});
type Acceso = { perfil: string; super: boolean; acciones: Set<string>; origen: "direccion" | "tabla" | "secreto" };
const SUPER = (origen: Acceso["origen"]): Acceso => ({ perfil: "super", super: true, acciones: new Set(Object.keys(ACCIONES)), origen });
// Junta las filas de una persona. Si una fila trae palomitas, mandan las palomitas; si no (filas hechas a mano con
// solo el perfil), el perfil da todas las palomitas de su área.
function deFilas(filas: Fila[]): Acceso | null {
  const acciones = new Set<string>();
  let esSuper = false;
  for (const f of filas) {
    if (Object.keys(f.acciones).length) {
      const marcadas = Object.entries(f.acciones).filter(([, v]) => v === true).map(([k]) => k);
      if (marcadas.includes("super_usuario")) esSuper = true;
      marcadas.filter((k) => ACCIONES[k]).forEach((k) => acciones.add(k));
    } else {
      const p = NOMBRES_PERFIL[norm(f.perfil)];
      if (p === "super") esSuper = true;
      else (ACCIONES_DE[p] || []).forEach((k) => acciones.add(k));
    }
  }
  if (esSuper) return SUPER("tabla");
  // Sin ninguna palomita que abra una consulta (ej. solo «Subsubtareas» o solo lo reservado de RH) = sin acceso.
  if (![...acciones].some((k) => ACCIONES[k].herramientas.length)) return null;
  const areas = [...new Set([...acciones].map((k) => ACCIONES[k].area))];
  const perfil = areas.length === 1 ? ({ fin: "finanzas", rh: "rh", pm: "pm" } as const)[areas[0]] : "personalizado";
  return { perfil, super: false, acciones, origen: "tabla" };
}
// El acceso de una persona al conector, o null si no tiene. En orden:
//   1. Dirección («gerencia», también por perfil personalizado) → Super usuario, siempre.
//   2. Sus filas en mcp_accesos (sin palomitas, un perfil desconocido o «ninguno» = sin acceso).
//   3. Formas anteriores: puesto en MCP_ROLES o nombre en MCP_PERSONAS → Super usuario.
async function accesoDe(u: any): Promise<Acceso | null> {
  const base = await puestoBase(u);
  if (base === "gerencia") return SUPER("direccion");
  const filas = (await accesos()).get(String(u.id));
  if (filas !== undefined) return deFilas(filas);
  if (esExtra(u) || ROLES.includes(base)) return SUPER("secreto");
  return null;
}
const tiene = (acc: Acceso, accion: string) => acc.super || acc.acciones.has(accion);
// Palomitas de la persona que abren esta herramienta.
const abrenHerramienta = (acc: Acceso, herramienta: string) => [...acc.acciones].filter((k) => ACCIONES[k]?.herramientas.includes(herramienta));
const puedeUsar = (acc: Acceso, herramienta: string) => acc.super || abrenHerramienta(acc, herramienta).length > 0;
// Qué partes del módulo de gestión ve la persona (para quitar de las respuestas lo que no tiene palomeado).
const nivelPm = (acc: Acceso) => ({
  etapas: tiene(acc, "pm_etapas"), frentes: tiene(acc, "pm_frentes"), tareas: tiene(acc, "pm_tareas"),
  subtareas: tiene(acc, "pm_subtareas"), subsubtareas: tiene(acc, "pm_subsubtareas"),
});
// Nombre del acceso para Claude y para los mensajes.
function nombreAcceso(acc: Acceso) {
  if (acc.super) return "Super usuario";
  return [...new Set([...acc.acciones].map((k) => ACCIONES[k].area))].map((a) => AREA_NOMBRE[a]).join(" + ");
}
// Devuelve el acceso de la persona si puede entrar (activa, con código y con perfil); si no, null.
async function puedeEntrar(u: any): Promise<Acceso | null> {
  if (!u || u.active === false || !u.password) return null;
  return await accesoDe(u);
}
// Texto para la página de entrada: quiénes pueden conectarse.
const quienesPueden = () => [...new Set(["gerencia", ...ROLES].map((r) => PERM_LABEL[r] || r))].join(", ");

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
  for (const u of staff) if (await accesoDe(u)) lista.push({ id: u.id, name: u.name });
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
    await bitacora(uid, "login_fallido", { motivo: "sin perfil", puesto: u.perm });
    return { error: "Tu usuario no tiene perfil para la consulta con Claude. Pídelo a Dirección." };
  }
  const code = await firmar("code", {
    w: u.id, v: await huella(u.password), cc: p.get("code_challenge"), ru: v.ru, cid: await sha256b64u(v.cid!), exp: Date.now() + CODE_MIN * 60000,
  });
  const acc = await accesoDe(u);
  await bitacora(u.id, "login", { cliente: "Claude", perfil: acc?.perfil, acciones: acc && !acc.super ? [...acc.acciones] : undefined });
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
  return jsonLogin({ nombre: NOMBRE, puestos: [quienesPueden(), "las personas con perfil para Claude"], personas: await nombresPermitidos() });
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
<p>Entra con tu usuario y tu código del portal. Solo pueden conectarse ${quienesPueden()} y las personas con perfil para Claude. Claude podrá <b>consultar</b> la información, no cambiarla.</p>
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
  const acc = await puedeEntrar(u);
  if (!acc || !same(await huella(u.password), t.v)) return null;
  u.acceso = acc;
  return u;
}

// ---------------------------------------------------------------- datos del portal ------------------------------------
type Datos = { staff: any[]; clientes: any[]; proyectos: any[]; tareas: any[] };
// Carga lo que la persona puede ver. Si la herramienta que pide solo se la abre una palomita de Project manager (y
// MCP_PM_ALCANCE es «propios»), solo recibe sus proyectos. Si se la abre Finanzas o RH, ve todo (ej. Finanzas con
// «Información de proyectos» ve todos los proyectos aunque también sea PM).
const soloPropios = (u: any) => {
  const acc: Acceso | undefined = u?.acceso;
  if (!acc || acc.super || PM_ALCANCE !== "propios") return false;
  const abren = abrenHerramienta(acc, u.herramienta || "");
  return abren.length > 0 && abren.every((k) => ACCIONES[k].area === "pm");
};
async function cargar(u?: any): Promise<Datos> {
  const d = await cargarTodo();
  return soloPropios(u) ? soloLoSuyo(d, String(u.id)) : d;
}
const participa = (t: any, uid: string) =>
  t.responsible_id === uid || (Array.isArray(t.subtasks) ? t.subtasks : []).some((s: any) => s.personId === uid || (s.team || []).includes(uid));
// Proyectos donde la persona es PM o tiene tareas o actividades, con sus tareas y clientes. Las tareas sin proyecto
// solo si participa en ellas.
function soloLoSuyo(d: Datos, uid: string): Datos {
  const mios = new Set(d.proyectos.filter((p) => (p.pm_ids || []).includes(uid)).map((p) => p.id));
  for (const t of d.tareas) if (t.proyecto_id && participa(t, uid)) mios.add(t.proyecto_id);
  const proyectos = d.proyectos.filter((p) => mios.has(p.id));
  const cids = new Set(proyectos.map((p) => p.cliente_id));
  return {
    staff: d.staff,
    clientes: d.clientes.filter((c) => cids.has(c.id)),
    proyectos,
    tareas: d.tareas.filter((t) => (t.proyecto_id ? mios.has(t.proyecto_id) : participa(t, uid))),
  };
}
async function cargarTodo(): Promise<Datos> {
  const [staff, clientes, proyectos, tareas] = await Promise.all([
    sbAll("personal", "id,name,role_puesto,perm,team,email_work,active"),
    sbAll("clientes", "id,name,activo,tipo,contactos,general_responsible_id"),
    sbAll("proyectos", "id,name,cliente_id,status,start_date,end_date,pm_ids"),
    sbAll("tareas", "id,proyecto_id,frente_id,name,subtitle,status,due_date,responsible_id,subtasks,urgente,tags,ciclo"),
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
// Para gastar menos tokens: quita lo vacío (null, "", [] y {}) antes de mandar la respuesta a Claude. Los false y 0 se quedan.
function limpia(v: any): any {
  if (Array.isArray(v)) return v.map(limpia);
  if (v && typeof v === "object") {
    const o: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v)) {
      const y = limpia(x);
      if (y === null || y === undefined || y === "" || (Array.isArray(y) && !y.length) || (y && typeof y === "object" && !Array.isArray(y) && !Object.keys(y).length)) continue;
      o[k] = y;
    }
    return o;
  }
  return v;
}
const recorta = <T>(arr: T[], lim: number) => ({ total: arr.length, mostrando: Math.min(arr.length, lim), hay_mas: arr.length > lim, items: arr.slice(0, lim) });
const limite = (x: unknown, def = 20, max = 200) => Math.max(1, Math.min(max, Number(x) || def));

// ---------------------------------------------------------------- herramientas ---------------------------------------
type Tool = { name: string; description: string; inputSchema: any; run: (a: any, u: any) => Promise<unknown> };
const S = (props: Record<string, any>, req: string[] = []) => ({ type: "object", properties: props, ...(req.length ? { required: req } : {}), additionalProperties: false });
const P = {
  persona: { type: "string", description: "Persona (nombre o parte)" },
  cliente: { type: "string", description: "Cliente (nombre o parte)" },
  desde: { type: "string", description: "AAAA-MM-DD" },
  hasta: { type: "string", description: "AAAA-MM-DD" },
  limite: { type: "integer", description: "Máx. resultados (20)" },
  resumen: { type: "boolean", description: "Solo conteos, sin detalle (gasta menos)" },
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

const PROY_CERRADO = ["cancelled", "done", "concluded"];
function filaProyecto(ix: ReturnType<typeof indices>, d: Datos, p: any, today: string) {
  const ts = d.tareas.filter((t) => t.proyecto_id === p.id);
  return {
    id: p.id, proyecto: p.name, cliente: ix.cliente.get(p.cliente_id)?.name || "", estado: ESTADO[p.status] || p.status || "",
    inicio: dia(p.start_date) || null, fin: dia(p.end_date) || null, pm: (p.pm_ids || []).map(ix.nom),
    tareas_total: ts.length, tareas_abiertas: ts.filter(ABIERTA).length, tareas_terminadas: ts.filter((t) => !ABIERTA(t)).length,
    tareas_vencidas: ts.filter((t) => ABIERTA(t) && dia(t.due_date) && dia(t.due_date) < today).length,
  };
}
// Subtareas con sus subsubtareas (las que tienen parentId) adentro, como en el portal.
function arbolSubtareas(ix: ReturnType<typeof indices>, t: any) {
  const subs = (Array.isArray(t.subtasks) ? t.subtasks : []).filter((s: any) => !s.unida);
  const ids = new Set(subs.map((s: any) => s.id));
  const corta = (s: any) => ({ id: s.id, actividad: s.name, responsable: ix.nom(s.personId), fecha: dia(s.date) || null, hora: s.time || null, hecha: !!s.done });
  return subs.filter((s: any) => !s.parentId || !ids.has(s.parentId))
    .map((s: any) => ({ ...corta(s), subsubtareas: subs.filter((h: any) => h.parentId === s.id).map(corta) }));
}

const TOOLS: Tool[] = [
  {
    name: "panorama_hoy",
    description: "Resumen del día: tareas vencidas, que vencen hoy y en 7 días, y actividades de hoy. Opcional: una persona.",
    inputSchema: S({ persona: P.persona }),
    async run(a, u) {
      const d = await cargar(u), ix = indices(d), today = hoy(), semana = sumaDias(today, 7);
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
        totales: { tareas_abiertas: abiertas.length, vencidas: vencidas.length, vencen_hoy: hoyT.length, vencen_proximos_7_dias: prox.length, ...(nivelPm(u.acceso).subtareas ? { actividades_hoy: hoyS.length } : {}) },
        vencidas: recorta(ord(vencidas).map((t) => filaTarea(ix, t, today)), 15),
        vencen_hoy: recorta(hoyT.map((t) => filaTarea(ix, t, today)), 15),
        proximos_7_dias: recorta(ord(prox).map((t) => filaTarea(ix, t, today)), 15),
        ...(nivelPm(u.acceso).subtareas ? { actividades_hoy: recorta(hoyS.map(({ t, s }) => filaSub(ix, t, s)), 20) } : {}),
      };
    },
  },
  {
    name: "buscar_tareas",
    description: "Busca tareas por responsable, estado, cliente, proyecto, fecha límite, urgentes o texto.",
    inputSchema: S({
      persona: P.persona,
      estado: { type: "string", enum: ["pendientes", "vencidas", "terminadas", "todas"] },
      cliente: P.cliente, proyecto: { type: "string" }, desde: P.desde, hasta: P.hasta,
      texto: { type: "string" }, urgentes: { type: "boolean" }, limite: P.limite,
    }),
    async run(a, u) {
      const d = await cargar(u), ix = indices(d), today = hoy();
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
    description: "Detalle de UNA tarea: subtareas, comentarios e historial recientes.",
    inputSchema: S({ tarea: { type: "string", description: "Id (mejor) o parte del nombre" } }, ["tarea"]),
    async run(a, u) {
      const d = await cargar(u), ix = indices(d), today = hoy();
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
        ...(nivelPm(u.acceso).subtareas ? { subtareas: (t.subtasks || []).filter((s: any) => !s.unida && (nivelPm(u.acceso).subsubtareas || !s.parentId)).map((s: any) => filaSub(ix, t, s)) } : {}),
        comentarios_recientes: (coms || []).map((c: any) => ({ fecha: c.ts, quien: ix.nom(c.user_id), texto: String(c.text || "").slice(0, 600) })),
        historial_reciente: (log || []).map((l: any) => ({ fecha: l.ts, quien: ix.nom(l.user_id), cambio: String(l.action ?? l.text ?? "").slice(0, 300) })),
      };
    },
  },
  {
    name: "agenda",
    description: "Actividades con fecha (sesiones, citas, entregas) en un rango; por defecto hoy a 7 días. Filtra por persona, cliente o solo citas.",
    inputSchema: S({ desde: P.desde, hasta: P.hasta, persona: P.persona, cliente: P.cliente, solo_citas: { type: "boolean" }, incluir_hechas: { type: "boolean" }, resumen: P.resumen, limite: P.limite }),
    async run(a, u) {
      const d = await cargar(u), ix = indices(d);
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
      if (a.resumen) {
        const porDia: Record<string, number> = {}, porPersona: Record<string, number> = {};
        for (const { s } of out) { porDia[dia(s.date)] = (porDia[dia(s.date)] || 0) + 1; const n = ix.nom(s.personId) || "Sin responsable"; porPersona[n] = (porPersona[n] || 0) + 1; }
        return { desde, hasta, total: out.length, por_dia: porDia, por_persona: porPersona };
      }
      return { desde, hasta, ...recorta(out.map(({ t, s }) => filaSub(ix, t, s)), limite(a.limite, 40)) };
    },
  },
  {
    name: "carga_de_trabajo",
    description: "Carga de trabajo por persona: tareas abiertas y vencidas, subtareas pendientes y lo agendado en 7 días.",
    inputSchema: S({ equipo: { type: "string" } }),
    async run(a, u) {
      const d = await cargar(u), today = hoy(), semana = sumaDias(today, 7);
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
    description: "Clientes con proyectos activos y tareas abiertas/vencidas.",
    inputSchema: S({ texto: { type: "string" }, solo_activos: { type: "boolean" }, limite: P.limite }),
    async run(a, u) {
      const d = await cargar(u), ix = indices(d), today = hoy(), tx = norm(a.texto || "");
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
      return recorta(out, limite(a.limite, 40));
    },
  },
  {
    name: "ver_cliente",
    description: "Ficha de un cliente: contactos, proyectos con avance y próximas actividades.",
    inputSchema: S({ cliente: P.cliente }, ["cliente"]),
    async run(a, u) {
      const d = await cargar(u), ix = indices(d), today = hoy();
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
    description: "Citas con el cliente, su respuesta y si se envió invitación. Por defecto de -7 a +30 días.",
    inputSchema: S({ desde: P.desde, hasta: P.hasta, cliente: P.cliente, respuesta: { type: "string", enum: ["confirmado", "reprogramar", "cancelado", "sin_respuesta", "todas"] }, limite: P.limite }),
    async run(a, u) {
      const d = await cargar(u), ix = indices(d);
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
      return { desde, hasta, resumen: { confirmadas: cuenta("confirmado"), piden_reprogramar: cuenta("reprogramar"), canceladas: cuenta("cancelado"), sin_respuesta: cuenta(null) }, ...recorta(out, limite(a.limite, 40)) };
    },
  },
  {
    name: "finanzas_cliente",
    description: "Pagos por cliente: pendiente, vencido y pagado.",
    inputSchema: S({ cliente: P.cliente, desde: P.desde, hasta: P.hasta }),
    async run(a, u) {
      // Quien entra por MCP_ROLES / MCP_PERSONAS necesita además el permiso «Finanzas y KPIs» del portal.
      if (u.acceso?.origen === "secreto" && !(await puedeFinanzas(u))) throw new Error("Tu perfil no tiene el permiso «Finanzas y KPIs» en el portal.");
      const d = await cargar(u), ix = indices(d), today = hoy();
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
  {
    name: "buscar_proyectos",
    description: "Proyectos con cliente, estado, fechas, PM y avance.",
    inputSchema: S({
      texto: { type: "string" }, cliente: P.cliente, pm: { type: "string" }, solo_activos: { type: "boolean" }, limite: P.limite,
    }),
    async run(a, u) {
      const d = await cargar(u), ix = indices(d), today = hoy();
      const clis = buscaClientes(d, a.cliente), pms = buscaPersonas(d, a.pm), tx = a.texto ? norm(a.texto) : "";
      const out = d.proyectos.filter((p) => {
        if (a.solo_activos !== false && PROY_CERRADO.includes(p.status)) return false;
        if (clis && !clis.has(p.cliente_id)) return false;
        if (pms && !(p.pm_ids || []).some((x: string) => pms.has(x))) return false;
        if (tx && !norm(p.name).includes(tx)) return false;
        return true;
      }).map((p) => filaProyecto(ix, d, p, today)).sort((x, y) => String(x.cliente + x.proyecto).localeCompare(String(y.cliente + y.proyecto), "es"));
      return { hoy: today, ...recorta(out, limite(a.limite, 40)) };
    },
  },
  {
    name: "ver_proyecto",
    description: "Detalle de UN proyecto: etapas, frentes y sus tareas con subtareas. Usa resumen para solo conteos.",
    inputSchema: S({
      proyecto: { type: "string", description: "Id (mejor) o parte del nombre" },
      frente: { type: "string" }, incluir_terminadas: { type: "boolean" }, resumen: P.resumen,
    }, ["proyecto"]),
    async run(a, u) {
      const d = await cargar(u), ix = indices(d), today = hoy();
      let p = ix.proyecto.get(a.proyecto);
      if (!p) {
        const n = norm(a.proyecto), m = d.proyectos.filter((x) => norm(x.name).includes(n));
        if (!m.length) throw new Error(`No encontré el proyecto «${a.proyecto}»` + (soloPropios(u) ? " entre tus proyectos." : "."));
        if (m.length > 1) return { aviso: "Hay varios proyectos con ese nombre; vuelve a llamar con el id.", opciones: m.slice(0, 20).map((x) => filaProyecto(ix, d, x, today)) };
        p = m[0];
      }
      const pid = encodeURIComponent(p.id);
      const [etapas, frentes] = await Promise.all([
        sb(`etapas?select=id,name,start_date,end_date,ord&proyecto_id=eq.${pid}`).catch(() => []),
        sb(`frentes?select=id,name,ord&proyecto_id=eq.${pid}`).catch(() => []),
      ]);
      const porOrden = (x: any, y: any) => (Number(x.ord) || 0) - (Number(y.ord) || 0);
      const ets = (etapas || []).sort(porOrden);
      const etapaDe = (f: string) => (f ? ets.find((e: any) => dia(e.start_date) && f >= dia(e.start_date) && f <= (dia(e.end_date) || "9999"))?.name || null : null);
      const nf = a.frente ? norm(a.frente) : "";
      const tareas = d.tareas.filter((t) => t.proyecto_id === p.id && (a.incluir_terminadas || ABIERTA(t)))
        .sort((x, y) => (dia(x.due_date) || "9999").localeCompare(dia(y.due_date) || "9999"));
      // Solo lo que la persona tiene palomeado: etapas, frentes, tareas, subtareas y subsubtareas.
      const nv = { ...nivelPm(u.acceso) };
      if (a.resumen) nv.tareas = false;   // resumen: frentes con conteos, sin la lista de tareas
      const subs = (t: any) => arbolSubtareas(ix, t).map(({ subsubtareas, ...s }: any) => (nv.subsubtareas ? { ...s, subsubtareas } : s));
      const fila = (t: any) => ({ ...filaTarea(ix, t, today), ...(nv.etapas ? { etapa: etapaDe(dia(t.due_date)) } : {}), ...(nv.subtareas ? { subtareas: subs(t) } : {}) });
      const enFrente = (f: any) => (t: any) => (t.frente_id || null) === f.id || (f.id === null && t.frente_id && !(frentes || []).some((x: any) => x.id === t.frente_id));
      const grupos = [...(frentes || []).sort(porOrden), { id: null, name: "Sin frente" }]
        .filter((f: any) => !nf || norm(f.name).includes(nf))
        .map((f: any) => {
          const ts = tareas.filter(enFrente(f));
          return nv.tareas ? { frente: f.name, tareas: ts.map(fila) } : { frente: f.name, tareas: ts.length };
        })
        .filter((g: any) => (Array.isArray(g.tareas) ? g.tareas.length : g.tareas) || g.frente !== "Sin frente");
      return {
        ...filaProyecto(ix, d, p, today),
        ...(nv.etapas ? { etapas: ets.map((e: any) => ({ etapa: e.name, inicio: dia(e.start_date) || null, fin: dia(e.end_date) || null, actual: !!dia(e.start_date) && today >= dia(e.start_date) && today <= (dia(e.end_date) || "9999") })) } : {}),
        ...(nv.frentes ? { frentes: grupos } : nv.tareas ? { tareas: tareas.map(fila) } : {}),
        nota: nv.tareas && !a.incluir_terminadas ? "Solo tareas abiertas; usa incluir_terminadas para ver todas." : undefined,
      };
    },
  },
  {
    name: "tiempos_por_persona",
    description: "Horas agendadas y registradas por persona; por defecto últimos 30 días. Con persona, detalle por actividad.",
    inputSchema: S({ desde: P.desde, hasta: P.hasta, persona: P.persona, equipo: { type: "string" }, limite: P.limite }),
    async run(a, u) {
      const d = await cargar(u), ix = indices(d), today = hoy();
      const desde = a.desde || sumaDias(today, -30), hasta = a.hasta || today;
      const quien = buscaPersonas(d, a.persona);
      const fila = new Map<string, any>();
      for (const p of d.staff) if (p.active !== false && (!quien || quien.has(p.id)) && (!a.equipo || norm(p.team).includes(norm(a.equipo))))
        fila.set(p.id, { persona: p.name, equipo: p.team || "", actividades: 0, hechas: 0, pendientes: 0, minutos_agendados: 0, minutos_registrados: 0 });
      const detalle: any[] = [];
      for (const { t, s } of subtareas(d)) {
        const f = dia(s.date), x = fila.get(s.personId);
        if (!x || !f || f < desde || f > hasta) continue;
        x.actividades++; if (s.done) x.hechas++; else x.pendientes++;
        x.minutos_agendados += Number(s.durMin) || 0;
        x.minutos_registrados += Number(s.timeSpent) || 0;
        if (quien) detalle.push({ fecha: f, actividad: s.name, tarea: t.name, proyecto: ix.proyDe(t)?.name || "", cliente: ix.cliDe(t)?.name || "", persona: x.persona, minutos_agendados: Number(s.durMin) || 0, minutos_registrados: Number(s.timeSpent) || 0, hecha: !!s.done });
      }
      const personas = [...fila.values()].map((x) => ({ ...x, horas_agendadas: +(x.minutos_agendados / 60).toFixed(1), horas_registradas: +(x.minutos_registrados / 60).toFixed(1) }))
        .sort((x, y) => y.minutos_registrados - x.minutos_registrados || y.minutos_agendados - x.minutos_agendados);
      detalle.sort((x, y) => x.fecha.localeCompare(y.fecha));
      return { desde, hasta, nota: "Tiempo registrado = el que se capturó en cada actividad del portal.", personas, ...(quien ? { detalle: recorta(detalle, limite(a.limite, 40)) } : {}) };
    },
  },
  {
    name: "finanzas_resumen",
    description: "Cobranza de la empresa: cobrado, por cobrar, vencido, lo que vence en 30 días, por mes y clientes con más vencido. Por defecto el año actual.",
    inputSchema: S({ desde: P.desde, hasta: P.hasta }),
    async run(a, u) {
      if (u.acceso?.origen === "secreto" && !(await puedeFinanzas(u))) throw new Error("Tu perfil no tiene el permiso «Finanzas y KPIs» en el portal.");
      const d = await cargar(u), ix = indices(d), today = hoy(), en30 = sumaDias(today, 30);
      const desde = a.desde || today.slice(0, 4) + "-01-01", hasta = a.hasta || today.slice(0, 4) + "-12-31";
      const pagos = await sbAll("pagos", "id,proyecto_id,amount,due_date,paid,paid_date");
      const tot = { cobrado: 0, por_cobrar: 0, vencido: 0, vence_proximos_30_dias: 0 };
      const meses = new Map<string, { mes: string; cobrado: number; por_cobrar: number }>();
      const vencidoPor = new Map<string, number>();
      for (const p of pagos) {
        const pr = ix.proyecto.get(p.proyecto_id); if (!pr) continue;
        const f = dia(p.due_date); if (!f || f < desde || f > hasta) continue;
        const m = Number(p.amount) || 0, mes = meses.get(f.slice(0, 7)) || { mes: f.slice(0, 7), cobrado: 0, por_cobrar: 0 };
        if (p.paid) { tot.cobrado += m; mes.cobrado += m; }
        else {
          tot.por_cobrar += m; mes.por_cobrar += m;
          if (f < today) { tot.vencido += m; const c = ix.cliente.get(pr.cliente_id)?.name || "Sin cliente"; vencidoPor.set(c, (vencidoPor.get(c) || 0) + m); }
          else if (f <= en30) tot.vence_proximos_30_dias += m;
        }
        meses.set(mes.mes, mes);
      }
      return {
        moneda: "MXN", desde, hasta, totales: tot,
        por_mes: [...meses.values()].sort((x, y) => x.mes.localeCompare(y.mes)),
        clientes_con_mas_vencido: [...vencidoPor].sort((x, y) => y[1] - x[1]).slice(0, 10).map(([cliente, vencido]) => ({ cliente, vencido })),
      };
    },
  },
  {
    name: "equipo_rh",
    description: "Directorio del equipo (RH): puesto, rol, equipo, correo de trabajo, proyectos como PM y tareas abiertas.",
    inputSchema: S({ equipo: { type: "string" }, incluir_inactivos: { type: "boolean" } }),
    async run(a, u) {
      const d = await cargar(u);
      const personas = d.staff.filter((p) => (a.incluir_inactivos || p.active !== false) && (!a.equipo || norm(p.team).includes(norm(a.equipo)))).map((p) => ({
        persona: p.name, puesto: PERM_LABEL[p.perm] || p.perm || "", rol: p.role_puesto || "", equipo: p.team || "", correo_trabajo: p.email_work || "",
        activo: p.active !== false,
        pm_de_proyectos_activos: d.proyectos.filter((x) => !PROY_CERRADO.includes(x.status) && (x.pm_ids || []).includes(p.id)).length,
        tareas_abiertas: d.tareas.filter((t) => ABIERTA(t) && t.responsible_id === p.id).length,
      })).sort((x, y) => String(x.equipo + x.persona).localeCompare(String(y.equipo + y.persona), "es"));
      const porEquipo: Record<string, number> = {};
      for (const p of personas) if (p.activo) porEquipo[p.equipo || "Sin equipo"] = (porEquipo[p.equipo || "Sin equipo"] || 0) + 1;
      return { total: personas.length, activos_por_equipo: porEquipo, personas };
    },
  },
];

// ---------------------------------------------------------------- MCP (JSON-RPC por HTTP) ------------------------------
const PROTOCOLOS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];
const INSTRUCCIONES = `Conector de SOLO LECTURA del portal ${NOMBRE} (gestión de tareas, proyectos, clientes y citas de Nuwek).
Las fechas están en hora de la Ciudad de México. «Vencida» = abierta con fecha límite anterior a hoy.
Cada persona ve solo las herramientas e información que tiene habilitadas en el portal (Super usuario, Finanzas, Recursos humanos o Project manager).
Para preguntas generales empieza con panorama_hoy, carga_de_trabajo o buscar_proyectos; para detalle usa ver_tarea, ver_proyecto o ver_cliente con el id que te devuelven.
No hay herramientas para cambiar datos: si piden un cambio, indica que se hace en el portal.
Para ahorrar: usa filtros (persona, cliente, fechas) y «limite»; en preguntas generales usa resumen:true. Los campos vacíos se omiten (sin campo = sin dato).`;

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
        instructions: INSTRUCCIONES + `\nQuien pregunta: ${u.name}, acceso ${nombreAcceso(u.acceso)}.` +
          (u.acceso.super ? "" : ` Permisos marcados: ${[...u.acceso.acciones].join(", ")}. Lo que no esté marcado no aparece en las respuestas.`) +
          (!u.acceso.super && PM_ALCANCE === "propios" && [...u.acceso.acciones].some((k) => ACCIONES[k].area === "pm") ? " En el módulo de gestión solo ve sus proyectos (donde es PM o tiene tareas o actividades)." : ""),
      });
    }
    case "ping": return ok({});
    case "tools/list":
      return ok({ tools: TOOLS.filter((t) => puedeUsar(u.acceso, t.name)).map((t) => ({ name: t.name, description: t.description, inputSchema: t.inputSchema, annotations: { readOnlyHint: true } })) });
    case "tools/call": {
      const t = TOOLS.find((x) => x.name === msg.params?.name);
      if (!t) return fail(-32602, "Herramienta desconocida: " + msg.params?.name);
      const args = msg.params?.arguments || {};
      if (!puedeUsar(u.acceso, t.name)) {
        await bitacora(u.id, "consulta_negada", { herramienta: t.name, perfil: u.acceso.perfil });
        return ok({ isError: true, content: [{ type: "text", text: `Tu acceso (${nombreAcceso(u.acceso)}) no incluye «${t.name}». Pídele a Carlos que lo habilite en el portal (Catálogos → MCP).` }] });
      }
      try {
        const r = await t.run(args, { ...u, herramienta: t.name });   // copia: en un lote cada consulta lleva su herramienta
        await bitacora(u.id, "consulta", { herramienta: t.name, argumentos: args });
        return ok({ content: [{ type: "text", text: JSON.stringify(limpia(r)) }] });   // sin sangrías ni campos vacíos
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
