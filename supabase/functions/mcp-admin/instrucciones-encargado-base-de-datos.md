# Instrucciones para publicar el conector de consulta con Claude

**Para:** el encargado de la base de datos (Supabase) del portal Gestión Nuwek
**Fecha:** 30 de noviembre de 2026
**Proyecto de Supabase:** `wxxuxaodpikkelrjkacs`
**Archivos:** `supabase/functions/mcp-admin/index.ts` y `README.md` en el repositorio `gestion-total-nuwek`

## Qué es

Es una función nueva de Supabase (Edge Function) llamada `mcp-admin`. Permite que Dirección y Gerencia le hagan
preguntas a su asistente de IA (Claude) sobre el portal: tareas pendientes y vencidas, agenda, citas, carga de
trabajo, clientes y finanzas.

- **Solo lee.** No crea, no cambia y no borra nada.
- Lee la base con la llave secreta (`service_role`), que se queda dentro de Supabase.
- Cada persona entra con su usuario y su código del portal, y ve solo lo de su **perfil**: Super usuario (todo),
  Finanzas (clientes, proyectos y finanzas), Recursos humanos (tiempos y carga de trabajo) o Project manager
  (sus proyectos: etapas, frentes, tareas, subtareas y subsubtareas). Dirección siempre es Super usuario.

Tiempo estimado: **20 minutos** para los pasos 1 a 5, **sin contar el paso 0**.

---

## Paso 0 · OBLIGATORIO antes de encenderlo: cerrar la tabla `personal`

**Situación actual:** la llave pública del portal (la que está en `js/core/supabase-config.js` y que cualquiera puede ver)
puede leer **toda** la tabla `personal`, incluyendo la columna `password` (el código de 6 dígitos), RFC, CURP, NSS,
sueldo y salud. Si se enciende el conector así, alguien de fuera podría leer el código de una persona de Dirección y
entrar con él.

**Ojo: no basta con cambiar permisos en la base.** Hoy el portal descarga `personal` completa (`select('*')`) y revisa
el código **en el navegador** (`js/gestion/app.js`, inicio de sesión). Si solo se quita el permiso, **nadie podrá
entrar al portal**. Por eso el paso 0 se hace en este orden y en coordinación con quien programa el portal:

1. **Programación (portal):** que el inicio de sesión se valide en el servidor (el Puente ya tiene la acción `login` en
   `apps-script/notion-puente/Code.gs`, y la función `google-auth` también), y que el portal pida a `personal` solo
   las columnas no sensibles.
> ⛔ **NO CORRER TODAVÍA (actualizado el 1 de diciembre de 2026).** Este SQL se corrió antes de tiempo y el portal dejó
> de funcionar («No se pudo conectar con la base de datos»); se revirtió con
> `grant select, insert, update on personal to anon, authenticated;`. Solo se puede correr cuando programación
> confirme por escrito que el inicio de sesión del portal ya se valida en el servidor **y** que el portal ya no lee
> ni guarda las columnas sensibles. Probarlo primero en una copia del proyecto si es posible.

2. **Base de datos (tú), SOLO cuando programación confirme el punto 1.** SQL Editor → pega y corre:

   ```sql
   -- La llave pública ya no puede leer ni escribir las columnas sensibles de «personal».
   revoke select, insert, update on personal from anon, authenticated;
   grant select (id, name, first_name, second_name, last_name, role_puesto, perm, team, tipo, color,
                 photo_url, join_date, email_work, phone_work, birthday, city, skills, active, filtros, favoritos)
     on personal to anon, authenticated;
   -- Las funciones de Supabase y el Puente siguen leyendo todo con la llave secreta (service_role).
   ```

   > Si el portal también guarda cambios del personal (Catálogos → Personal), esos guardados deben pasar al servidor;
   > si no, darán «permission denied». Coordinar con programación antes de correr este SQL.

3. **Cambiar los códigos** de todas las personas de Dirección y Gerencia (los actuales pudieron haberse visto).
4. **Comprobar:** abrir el portal en una ventana de incógnito → F12 → Consola y escribir
   `store.d.staff.map(u => u.password)`. Debe salir vacío o `undefined`. Y probar que el inicio de sesión sigue funcionando.

**No continuar con los pasos 1 a 5 hasta que el paso 0 esté hecho.**

---

## Paso 1 · Crear la tabla de la bitácora

Supabase → **SQL Editor** → New query → pega y **Run**:

```sql
create table if not exists mcp_bitacora (
  id bigint generated always as identity primary key,
  ts timestamptz not null default now(),
  user_id text,
  accion text not null,          -- login, login_fallido, consulta, consulta_error
  detalle jsonb
);
create index if not exists mcp_bitacora_user_ts on mcp_bitacora (user_id, ts desc);
alter table mcp_bitacora enable row level security;   -- sin políticas: solo la llave secreta la usa
```

Guarda quién entró, quién preguntó qué y cuándo. También bloquea 15 minutos a quien falle el código 5 veces.

## Paso 1b · Crear la tabla de perfiles (actualización del 1 de diciembre de 2026)

SQL Editor → New query → pega y **Run**. Se puede correr aunque la función ya esté publicada; **no afecta al portal**
(es una tabla nueva que el portal no usa).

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

**Dar acceso a una persona:** Table Editor → `mcp_accesos` → **Insert row**:

| Columna | Qué poner |
| --- | --- |
| `user_id` | El id de la persona (tabla `personal`, columna `id`, ej. `u_123`) |
| `perfil` | `super` (todo), `finanzas`, `rh`, `pm` o `ninguno` (sin acceso) |
| `nota` | Opcional, ej. «Autorizó Carlos» |

O con SQL, por nombre (cambia el nombre y el perfil):

```sql
insert into mcp_accesos (user_id, perfil, nota)
select id, 'pm', 'Autorizó Dirección' from personal where name ilike 'Michell%'
on conflict (user_id) do update set perfil = excluded.perfil, nota = excluded.nota;
```

**Quitar el acceso:** borrar su fila (o poner `ninguno`). **Ver quién tiene acceso:**
`select a.perfil, p.name, a.nota from mcp_accesos a join personal p on p.id = a.user_id order by a.perfil, p.name;`

Dirección no necesita fila. Quien ya entraba por `MCP_ROLES` (Gerencia) o `MCP_PERSONAS` sigue entrando como Super
usuario mientras no tenga fila; si tiene fila, manda la fila.

## Paso 2 · Publicar la función

1. Supabase → **Edge Functions** → **Deploy a new function** → **Via Editor**.
2. Nombre: **`mcp-admin`** (exactamente así).
3. Borra el ejemplo, pega **todo** el contenido de `supabase/functions/mcp-admin/index.ts` y presiona **Deploy**.

## Paso 3 · Apagar «Verify JWT» en esa función

Edge Functions → `mcp-admin` → **Details / Settings** → apagar **Verify JWT** (*Enforce JWT verification*) → Save.

Es necesario porque el asistente no manda la llave de Supabase: la función revisa su propio pase firmado. Apagarlo
**solo** en `mcp-admin`; las otras funciones (`notion`, `google-auth`) se quedan como están.

## Paso 4 · Poner el secreto

Edge Functions → **Secrets** → Add new secret:

| Nombre | Valor |
| --- | --- |
| `MCP_SECRET` | Una frase al azar de **32 caracteres o más** (de un administrador de contraseñas). No se comparte con nadie. |
| `MCP_LOGIN_URL` | La dirección del portal + `/conectar-claude.html`, por ejemplo `https://<dirección-del-portal>/conectar-claude.html` (ver paso 4b). |
| `MCP_PERSONAS` *(opcional, forma anterior)* | Personas con acceso de Super usuario, por nombre o id, separadas por comas. Mejor usar la tabla `mcp_accesos` (paso 1b). |
| `MCP_PM_ALCANCE` *(opcional)* | `todos` para que los Project manager vean todos los proyectos. Por defecto ven solo los suyos. |
| `MCP_ROLES` *(opcional)* | `gerencia,gerente` es el valor por defecto. Con `gerencia,gerente,pm` entran también los PM. |

`SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY` ya vienen puestas por Supabase.

## Paso 4b · Publicar la página de entrada con el portal

Supabase muestra como **texto** (y con acentos rotos) cualquier página HTML que salga de `*.supabase.co`; es una regla
de seguridad de Supabase. Por eso la página donde cada persona escribe su código vive en el portal:
**`conectar-claude.html`**, en la raíz del repositorio.

1. Subir `conectar-claude.html` a GitHub junto con el resto del portal, para que quede publicado en la misma dirección.
2. Abrir `https://<dirección-del-portal>/conectar-claude.html`: debe decir «Abre esta página desde Claude…».
3. Poner esa dirección completa en el secreto `MCP_LOGIN_URL` (paso 4). La función solo acepta entradas desde ahí.

## Paso 5 · Comprobar que funciona

1. Abrir en el navegador:
   `https://wxxuxaodpikkelrjkacs.supabase.co/functions/v1/mcp-admin/.well-known/oauth-protected-resource`
   Debe mostrar un texto que empieza con `{"resource":"https://wxxuxaodpikkelrjkacs.supabase.co/functions/v1/mcp-admin"`.
   Si dice que falta `MCP_SECRET`, revisar el paso 4.
2. Conectar a una persona de Dirección (sección siguiente) y preguntar «¿qué tareas vencidas hay hoy?».
3. Probar que **no** entran: un PM (con su código correcto) y un código equivocado.
4. Revisar que aparezcan los registros: `select ts, user_id, accion, detalle from mcp_bitacora order by ts desc limit 20;`

---

## Conexión en Claude (lo hace cada persona con acceso)

1. claude.ai → **Configuración** → **Conectores** → **Agregar conector personalizado**.
   En cuentas de equipo, un dueño de la organización lo agrega una vez y cada persona solo presiona «Conectar».
2. Nombre: `Gestión Nuwek`. URL: `https://wxxuxaodpikkelrjkacs.supabase.co/functions/v1/mcp-admin`.
   No llenar nada en opciones avanzadas.
3. **Conectar** → se abre la página «Conectar Claude con Gestión Nuwek» → elegir su nombre, escribir su código del
   portal → **Conectar**.
4. Ya queda disponible en la web, la app de escritorio y el celular. Se renueva solo durante 30 días; después vuelve
   a pedir el código.

---

## Seguridad: qué protege y qué no

**Lo que protege**

| Medida | Qué evita |
| --- | --- |
| La llave secreta nunca sale de Supabase; la pública no se usa | Que alguien con la llave pública use el conector |
| El puesto se revisa en el servidor **en cada pregunta** | Que alguien sin el puesto, o a quien se lo quitaron, siga consultando |
| El pase deja de servir si cambia el código, el puesto o se desactiva a la persona | Pases viejos o de personas que ya no están |
| Pase firmado (HMAC-SHA256) de 8 horas, renovable 30 días | Pases inventados o alterados |
| Solo acepta regresar a direcciones de Claude, con PKCE | Que otra página robe el inicio de sesión |
| Bloqueo de 15 minutos tras 5 códigos equivocados | Adivinar el código probando |
| Solo lectura | Cambios o borrados desde el asistente |
| Nunca devuelve `password`, RFC, CURP, NSS, sueldo, salud ni teléfonos | Que esos datos salgan hacia el asistente |
| Finanzas solo con el permiso «Finanzas y KPIs» | Que Gerencia vea finanzas si en el portal no las ve |
| Bitácora `mcp_bitacora` | Saber quién consultó qué y cuándo |
| Cambiar `MCP_SECRET` | Sacar a todos de golpe si hace falta |

**Lo que NO protege (riesgos que quedan)**

1. **Sin el paso 0 no es seguro.** Mientras la tabla `personal` siga abierta, cualquiera puede leer los códigos.
2. **El código de 6 dígitos es débil** para un acceso tan amplio. Lo mitiga el bloqueo por intentos. A futuro conviene
   guardar los códigos cifrados (hash), no en texto.
3. **La información sale hacia el asistente:** lo que responde queda en las conversaciones de quien pregunta. Conviene
   revisar la configuración de privacidad de las cuentas de Claude del equipo.
4. **La página de entrada muestra los nombres** de las personas de Dirección y Gerencia (no sus códigos).
5. **Probado en parte en el Supabase real.** La función ya publicada responde y Claude llega a la página de entrada.
   El resto se probó contra una base de prueba (72 de 72 pruebas bien) y en un navegador. Falta la prueba completa
   en producción después de publicar `conectar-claude.html`.

## Si algo falla

| Síntoma | Qué revisar |
| --- | --- |
| No conecta | Paso 5.1 y que «Verify JWT» esté apagado en `mcp-admin` |
| «Tu usuario no tiene perfil» | Falta su fila en `mcp_accesos` (paso 1b) o dice `ninguno` |
| «Tu perfil no incluye…» | Esa consulta no es de su perfil; cambiarlo en `mcp_accesos` si debe tenerla |
| «Demasiados intentos» | Esperar 15 minutos |
| Pide volver a conectar | Le cambiaron el código o el puesto, o pasaron 30 días |
| Error «permission denied» en el portal después del paso 0 | Falta pasar alguna lectura o guardado del portal al servidor (programación) |
