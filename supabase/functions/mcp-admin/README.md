# Conector de Claude para Dirección y Gerencia (`mcp-admin`)

Con este conector, Dirección y Gerencia le pueden preguntar a Claude (en la web, la app de escritorio, el celular o
Claude Code) por la información del portal: tareas pendientes y vencidas, agenda, citas y lo que respondió el
cliente, carga de trabajo de cada persona, clientes y, solo si tienes el permiso, finanzas.

**Solo consulta.** No crea, no cambia y no borra nada en la base.

```
Claude  →  función «mcp-admin» en Supabase (revisa quién eres en cada pregunta)  →  base de Supabase
```

## ⚠️ Antes de encenderlo

Hoy la tabla `personal` se puede leer con la llave pública (informe de errores del 30 de noviembre de 2026, punto 1).
Mientras siga así, alguien de fuera podría ver el código de una persona de Dirección y entrar al conector con él.
**Primero hay que cerrar eso y cambiar los códigos de Dirección y Gerencia.** El conector ya funciona igual
después de ese arreglo, porque lee la base con la llave secreta.

## Quién puede entrar

- Por defecto: **Dirección** (`gerencia`) y **Gerencia** (`gerente`). Si alguien está en un perfil personalizado
  (Catálogos → 🔐 Perfiles), cuenta el puesto base de ese perfil, igual que en el portal.
- **Finanzas** (`finanzas_cliente`) solo para quien tiene el permiso «Finanzas y KPIs» (Dirección siempre lo tiene).
- Para dejar entrar también a los PM: agrega el secreto `MCP_ROLES` = `gerencia,gerente,pm`.
- Para dar acceso a **una persona en particular** sin cambiar su puesto en el portal: agrega el secreto `MCP_PERSONAS`
  con su nombre tal como aparece en el portal (o su id), separados por comas. Ejemplo: `Anahí` o `Anahí,Jaime`.
  Para quitárselo, bórrala de la lista. Finanzas sigue dependiendo del permiso «Finanzas y KPIs» de su perfil.
- Si a alguien le cambias el código, el puesto o lo desactivas, pierde el acceso en su siguiente pregunta.
- Para sacar a todos de golpe: cambia el secreto `MCP_SECRET`.

## Herramientas

| Herramienta | Qué responde |
| --- | --- |
| `panorama_hoy` | Vencidas, lo que vence hoy y en 7 días, actividades de hoy (de todos o de una persona) |
| `buscar_tareas` | Tareas por persona, estado, cliente, proyecto, fechas, urgentes o texto |
| `ver_tarea` | Una tarea con subtareas, comentarios recientes e historial |
| `agenda` | Actividades con fecha en un rango, por persona o cliente, o solo citas |
| `carga_de_trabajo` | Tareas y actividades de cada persona activa |
| `buscar_clientes` / `ver_cliente` | Clientes, contactos (nombre, puesto, correo), proyectos y próximas citas |
| `estado_citas` | Citas con el cliente y su respuesta (confirmó, reprogramar, canceló, sin respuesta) |
| `finanzas_cliente` | Pagos pendientes, vencidos y pagados por cliente (solo con permiso de finanzas) |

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
- (Opcional) `MCP_ROLES` = `gerencia,gerente` (el valor por defecto).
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
| «Tu puesto no tiene acceso» | La persona no es Dirección ni Gerencia (o `MCP_ROLES`). |
| «Demasiados intentos» | Esperar 15 minutos. |
| Claude pide volver a conectar | Le cambiaron el código o el puesto, o pasaron 30 días. |
| Claude no encuentra la página de inicio de sesión | Escríbele a quien mantiene el portal: puede hacer falta un subdominio propio delante de Supabase. |

Para ver la bitácora: Supabase → Table Editor → `mcp_bitacora`, o en el SQL Editor:
`select ts, user_id, accion, detalle from mcp_bitacora order by ts desc limit 100;`

## Pruebas automáticas

En `pruebas/` hay 44 pruebas de punta a punta contra una base **falsa** (no tocan la base real): inicio de sesión,
permisos por puesto, bloqueo por intentos, la página de entrada del portal, las 9 herramientas y que nunca salgan datos sensibles.
Con [Deno](https://deno.com) instalado: `bash supabase/functions/mcp-admin/pruebas/correr-pruebas.sh`.
Córrelas antes de publicar cualquier cambio a `index.ts`.
