# Conector de Claude para consultar el portal (`mcp-admin`)

Con este conector, las personas autorizadas le pueden preguntar a Claude (en la web, la app de escritorio, el celular o
Claude Code) por la información del portal. Cada quien tiene un **perfil** que decide qué puede consultar:
Super usuario, Finanzas, Recursos humanos o Project manager.

**Solo consulta.** No crea, no cambia y no borra nada en la base.

```
Claude  →  función «mcp-admin» en Supabase (revisa quién eres en cada pregunta)  →  base de Supabase
```

## ⚠️ Antes de encenderlo

Hoy la tabla `personal` se puede leer con la llave pública (informe de errores del 30 de noviembre de 2026, punto 1).
Mientras siga así, alguien de fuera podría ver el código de una persona de Dirección y entrar al conector con él.
**Primero hay que cerrar eso y cambiar los códigos de Dirección y Gerencia.** El conector ya funciona igual
después de ese arreglo, porque lee la base con la llave secreta.

## Perfiles: quién puede entrar y qué ve

| Perfil | Valor en `mcp_accesos` | Qué puede consultar | Herramientas |
| --- | --- | --- | --- |
| **Super usuario** | `super` | Todo el portal | Todas |
| **Finanzas** | `finanzas` | Clientes, proyectos y finanzas | `buscar_clientes`, `ver_cliente`, `buscar_proyectos`, `finanzas_cliente` |
| **Recursos humanos** | `rh` | Tiempos y carga de trabajo de cada persona | `carga_de_trabajo`, `tiempos_por_persona` |
| **Project manager** | `pm` | Módulo de gestión de **sus** proyectos: etapas, frentes, tareas, subtareas, subsubtareas, agenda y citas | `panorama_hoy`, `buscar_tareas`, `ver_tarea`, `agenda`, `estado_citas`, `buscar_proyectos`, `ver_proyecto` |

- **Dirección** (`gerencia`) siempre es Super usuario; no necesita fila.
- A los demás se les da acceso con **una fila en la tabla `mcp_accesos`** (paso 1b): su id y su perfil.
  Para quitarle el acceso a alguien, borra su fila o pon `ninguno`.
- Un **Project manager** solo ve los proyectos donde es PM o tiene tareas o actividades (decisión del 1 de diciembre
  de 2026). Para que vea todos, agrega el secreto `MCP_PM_ALCANCE` = `todos`.
- Claude solo **ve** las herramientas de su perfil, y la función rechaza cualquier otra aunque se pida directo
  (queda en la bitácora como `consulta_negada`).
- Formas anteriores, siguen funcionando: los puestos de `MCP_ROLES` (por defecto Gerencia) y las personas de
  `MCP_PERSONAS` entran como Super usuario, y ven finanzas solo con el permiso «Finanzas y KPIs». Si esa persona
  tiene fila en `mcp_accesos`, manda la fila. Conviene pasar a todos a la tabla.
- Si a alguien le cambias el código, el puesto, el perfil o lo desactivas, pierde el acceso en su siguiente pregunta
  (los perfiles tardan hasta 15 segundos en notarse).
- Para sacar a todos de golpe: cambia el secreto `MCP_SECRET`.

## Herramientas

| Herramienta | Qué responde |
| --- | --- |
| `panorama_hoy` | Vencidas, lo que vence hoy y en 7 días, actividades de hoy (de todos o de una persona) |
| `buscar_tareas` | Tareas por persona, estado, cliente, proyecto, fechas, urgentes o texto |
| `ver_tarea` | Una tarea con subtareas, comentarios recientes e historial |
| `agenda` | Actividades con fecha en un rango, por persona o cliente, o solo citas |
| `carga_de_trabajo` | Tareas y actividades de cada persona activa |
| `tiempos_por_persona` | Minutos agendados y registrados de cada persona en un rango (por defecto, 30 días), con detalle si se pide una persona |
| `buscar_clientes` / `ver_cliente` | Clientes, contactos (nombre, puesto, correo), proyectos y próximas citas |
| `buscar_proyectos` | Proyectos con cliente, estado, fechas, PM y avance |
| `ver_proyecto` | Un proyecto con sus etapas, frentes y, en cada frente, tareas con subtareas y subsubtareas |
| `estado_citas` | Citas con el cliente y su respuesta (confirmó, reprogramar, canceló, sin respuesta) |
| `finanzas_cliente` | Pagos pendientes, vencidos y pagados por cliente |

Nunca devuelve códigos de acceso, RFC, CURP, NSS, sueldos, salud ni teléfonos.

## Instalación en Supabase (una sola vez, desde el navegador)

### 1. Crear la tabla de la bitácora

Supabase → **SQL Editor** → New query → pega esto → **Run**:

```sql
create table if not exists mcp_bitacora (
  id bigint generated always as identity primary key,
  ts timestamptz not null default now(),
  user_id text,
  accion text not null,          -- login, login_fallido, consulta, consulta_error
  detalle jsonb
);
create index if not exists mcp_bitacora_user_ts on mcp_bitacora (user_id, ts desc);
-- Nadie la puede leer ni escribir con la llave pública; solo la función (llave secreta).
alter table mcp_bitacora enable row level security;
```

Ahí queda quién entró, quién preguntó qué y cuándo. También sirve para bloquear 15 minutos a quien falle el código
5 veces.

### 1b. Crear la tabla de perfiles

En el SQL Editor, pega esto → **Run**:

```sql
-- Quién usa el conector de Claude y qué puede consultar. Una fila por persona.
create table if not exists mcp_accesos (
  user_id  text primary key,          -- el id de la persona en «personal» (ej. u_123)
  perfil   text not null check (perfil in ('super', 'finanzas', 'rh', 'pm', 'ninguno')),
  acciones jsonb not null default '{}'::jsonb,  -- las palomitas del portal (Catálogos → 🤖 MCP)
  nota     text,                      -- opcional: por qué o quién lo autorizó
  creado   timestamptz not null default now()
);
-- Si la tabla ya existía sin «acciones»:
alter table mcp_accesos add column if not exists acciones jsonb not null default '{}'::jsonb;
alter table mcp_accesos enable row level security;
-- El portal guarda las palomitas con la llave pública (igual que la tabla «perfiles»):
drop policy if exists "mcp_accesos_portal" on mcp_accesos;
create policy "mcp_accesos_portal" on mcp_accesos for all to anon, authenticated using (true) with check (true);
grant select, insert, update, delete on mcp_accesos to anon, authenticated;
```

**Lo normal es darlo desde el portal:** Catálogos → 🤖 MCP (solo Carlos). Ahí se palomea, por persona, qué puede
consultar. Si una fila trae palomitas en `acciones`, mandan las palomitas; si no (filas hechas a mano), el `perfil` da
todas las palomitas de su área. Qué abre cada palomita:

| Palomita | Claude puede consultar |
| --- | --- |
| `super_usuario` | Todo (igual que Dirección) |
| `fin_clientes` | `buscar_clientes`, `ver_cliente` |
| `fin_proyectos` | `buscar_proyectos` (todos los proyectos) |
| `fin_modulo` | `finanzas_cliente`, `finanzas_resumen` |
| `rh_modulo` | `equipo_rh` (directorio sin datos sensibles), `carga_de_trabajo` |
| `rh_tiempos` | `tiempos_por_persona` |
| `rh_filup` | Reservada: se activará cuando el módulo RH exista en el portal |
| `pm_etapas`, `pm_frentes` | `buscar_proyectos`, `ver_proyecto` (y que salgan etapas / frentes) |
| `pm_tareas` | `panorama_hoy`, `buscar_tareas`, `ver_tarea`, `buscar_proyectos`, `ver_proyecto` (y que salgan las tareas) |
| `pm_subtareas` | `agenda`, `estado_citas` (y que salgan subtareas en tareas y proyectos) |
| `pm_subsubtareas` | Que salgan las subsubtareas |

Lo que no está palomeado no sale en las respuestas. Con palomitas de Project manager solo ve sus proyectos (ver
`MCP_PM_ALCANCE`); si la herramienta se la abre Finanzas o RH, ve todo.

Para dar acceso: **Table Editor** → `mcp_accesos` → **Insert row** → `user_id` = el id de la persona (en la tabla
`personal`, columna `id`) y `perfil` = `super`, `finanzas`, `rh`, `pm` o `ninguno`. O con SQL, por nombre:

```sql
insert into mcp_accesos (user_id, perfil, nota)
select id, 'finanzas', 'Autorizó Dirección' from personal where name ilike 'Anahí%'
on conflict (user_id) do update set perfil = excluded.perfil, nota = excluded.nota;
```

Para ver quién tiene acceso:
`select a.perfil, p.name, a.nota from mcp_accesos a join personal p on p.id = a.user_id order by a.perfil, p.name;`

### 2. Publicar la función

1. Supabase → **Edge Functions** → **Deploy a new function** → **Via Editor**.
2. Nombre: **`mcp-admin`** (exactamente así).
3. Borra el ejemplo, pega **todo** el contenido de `supabase/functions/mcp-admin/index.ts` y presiona **Deploy**.
4. Entra a la función → **Details / Settings** → **apaga «Verify JWT» (Enforce JWT verification)** y guarda.
   Claude no manda la llave de Supabase; la función revisa su propio pase.

### 3. Poner el secreto

Supabase → **Edge Functions** → **Secrets** → **Add new secret**:

- `MCP_SECRET` = una frase larga al azar, de 32 caracteres o más (por ejemplo, la que da
  <https://www.random.org/strings/> o un administrador de contraseñas). Guárdala; no se la des a nadie.
- (Opcional) `MCP_ROLES` = `gerencia,gerente` (el valor por defecto). Esos puestos entran como Super usuario.
- (Opcional) `MCP_PM_ALCANCE` = `todos` si los Project manager deben ver todos los proyectos (por defecto, solo los suyos).
- `MCP_LOGIN_URL` = la dirección del portal + `/conectar-claude.html`
  (por ejemplo `https://<dirección-del-portal>/conectar-claude.html`). Ver el paso 3b.

`SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY` ya vienen puestas.

### 3b. Publicar la página de entrada con el portal

Supabase muestra como **texto** cualquier página HTML que salga de `*.supabase.co` (por seguridad), así que la página
donde cada persona escribe su código vive en el portal: el archivo **`conectar-claude.html`** en la raíz del
repositorio. Se publica igual que el resto del portal (subiendo los cambios a GitHub). Después, pon su dirección
completa en el secreto `MCP_LOGIN_URL`. La función solo acepta entradas que vengan de esa dirección.

### 4. Comprobar que está viva

Abre en el navegador:
<https://wxxuxaodpikkelrjkacs.supabase.co/functions/v1/mcp-admin/.well-known/oauth-protected-resource>

Debe mostrar un texto que empieza con `{"resource":"https://wxxuxaodpikkelrjkacs.supabase.co/functions/v1/mcp-admin"`.
Si dice que falta `MCP_SECRET`, revisa el paso 3.

## Conectarlo a Claude

La dirección del conector es:

```
https://wxxuxaodpikkelrjkacs.supabase.co/functions/v1/mcp-admin
```

### En claude.ai (sirve también para la app de escritorio y el celular)

1. claude.ai → tu foto → **Configuración** → **Conectores** → **Agregar conector personalizado**.
   (En cuentas de equipo, un dueño de la organización lo agrega en la configuración de la organización y cada
   persona después solo presiona «Conectar».)
2. Nombre: `Gestión Nuwek`. URL: la de arriba. No llenes nada en «Opciones avanzadas».
3. Presiona **Agregar** y luego **Conectar**. Se abre la página «Conectar Claude con Gestión Nuwek»: elige tu nombre,
   escribe tu código del portal y presiona **Conectar**.
4. En una conversación nueva, en el menú de herramientas (el botón de ajustes junto al cuadro de texto), revisa que
   «Gestión Nuwek» esté activado y pregunta, por ejemplo:
   - «¿Qué tareas vencidas tiene el equipo hoy?»
   - «¿Qué citas tenemos la próxima semana y quién no ha confirmado?»
   - «¿Quién está más cargado de trabajo?»
   - «Dame el estado de todos los proyectos de [cliente].»

Claude renueva el pase solo durante 30 días; después vuelve a pedir tu código.

### En Claude Code (terminal)

```
claude mcp add --transport http gestion-nuwek https://wxxuxaodpikkelrjkacs.supabase.co/functions/v1/mcp-admin
```

Luego, dentro de Claude Code, escribe `/mcp`, elige `gestion-nuwek` → **Authenticate**, y entra con tu nombre y código
en la página que se abre.

## Si algo falla

| Síntoma | Qué revisar |
| --- | --- |
| Claude dice que no se pudo conectar | Paso 4. Que «Verify JWT» esté apagado. |
| «Tu usuario no tiene perfil» | Falta su fila en `mcp_accesos` (paso 1b), o dice `ninguno`. |
| Claude dice «Tu perfil no incluye…» | Esa consulta no es de su perfil. Cambia el perfil en `mcp_accesos` si debe tenerla. |
| «Demasiados intentos» | Esperar 15 minutos. |
| Claude pide volver a conectar | Le cambiaron el código o el puesto, o pasaron 30 días. |
| Claude no encuentra la página de inicio de sesión | Escríbele a quien mantiene el portal: puede hacer falta un subdominio propio delante de Supabase. |

Para ver la bitácora: Supabase → Table Editor → `mcp_bitacora`, o en el SQL Editor:
`select ts, user_id, accion, detalle from mcp_bitacora order by ts desc limit 100;`

## Pruebas automáticas

En `pruebas/` hay 72 pruebas de punta a punta contra una base **falsa** (no tocan la base real): inicio de sesión,
permisos por perfil (cada perfil ve y puede usar solo lo suyo, el PM solo sus proyectos), bloqueo por intentos, la página
de entrada del portal, las 12 herramientas y que nunca salgan datos sensibles.
Con [Deno](https://deno.com) instalado: `bash supabase/functions/mcp-admin/pruebas/correr-pruebas.sh`.
Córrelas antes de publicar cualquier cambio a `index.ts`.
