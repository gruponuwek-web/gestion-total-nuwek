# Subir Grupo Nuwek a internet (sin CMD)

Al terminar tendrás una dirección como `https://grupo-nuwek-contenidos.onrender.com` (o tu propio dominio). Desde ahí:

- tu equipo entra con contraseña desde cualquier compu o celular;
- el panel se instala como **app** (ícono en el escritorio, ventana propia);
- los links de aprobación, presentaciones y conexión **funcionan para tus clientes**;
- las publicaciones programadas y la sincronización diaria corren aunque apagues tu computadora.

Tiempo: unos 20 minutos. Costo aproximado en Render: 7 USD/mes del servidor, más 0.25 USD por GB al mes de disco (2 GB ≈ 0.50 USD). El plan gratuito **no sirve** porque no guarda archivos y borraría tus datos en cada reinicio.

---

## 1. Sube el código a GitHub (desde el navegador)

1. Crea una cuenta en <https://github.com> (si no tienes).
2. Arriba a la derecha haz clic en **+ → New repository**. Nombre: `grupo-nuwek-contenidos`. Elige **Private**. Clic en **Create repository**.
3. En la pantalla siguiente haz clic en **uploading an existing file**.
4. Abre la carpeta del proyecto en tu compu y **arrastra todo su contenido** a la página, **excepto**:
   - `node_modules` (pesa mucho y Render la crea solo),
   - `data` (son tus datos locales; se migran en el paso 5),
   - `.env` (tiene tus claves secretas: **nunca** lo subas).
5. Clic en **Commit changes**.

> El archivo `.gitignore` ya excluye esas carpetas si algún día usas Git, pero al arrastrar archivos GitHub no lo lee: revisa que no se suban.

## 2. Crea el servidor en Render

1. Entra a <https://render.com> y haz clic en **Get Started**. Crea la cuenta con **GitHub** (así ya quedan conectados).
2. En el panel de Render: **New + → Blueprint**.
3. Elige el repositorio `grupo-nuwek-contenidos`. Render lee el archivo `render.yaml` y te muestra el servicio con su disco.
4. Te pedirá llenar estas variables:
   - **APP_PASSWORD**: la contraseña con la que tu equipo entrará al panel. Usa una larga.
   - **META_APP_ID**: el App ID de la app de Meta de Grupo Nuwek (ver [GUIA-META-NUWEK.md](GUIA-META-NUWEK.md)). Puedes dejarlo vacío y pegarlo después desde el panel.
   - **META_APP_SECRET**: la clave secreta de tu app de Meta (Configuración de la app → Básica).
   - **META_CONFIG_ID**: el Configuration ID de esa misma app, o vacío.
5. Clic en **Apply**. En 2–4 minutos verás **Live** y la dirección del panel (`https://grupo-nuwek-contenidos.onrender.com` o parecida). Ábrela y entra con tu contraseña.

`PUBLIC_URL` no hace falta: el panel detecta su propia dirección en Render. Si después conectas tu dominio, agrégala a mano (paso 6).

## 3. Ajusta tu app de Meta para la nueva dirección

En <https://developers.facebook.com/apps> → la app de **Grupo Nuwek**:

1. **Configuración de la app → Básica**
   - *Dominios de la app*: `grupo-nuwek-contenidos.onrender.com` (sin https).
   - *URL de la política de privacidad*: `https://grupo-nuwek-contenidos.onrender.com/privacy`
   - *URL de las condiciones del servicio*: `https://grupo-nuwek-contenidos.onrender.com/terms`
   - *URL de instrucciones para eliminar datos*: `https://grupo-nuwek-contenidos.onrender.com/data-deletion`
   - Guarda los cambios.
2. **Inicio de sesión con Facebook para empresas → Configuración**
   - *URI de redireccionamiento de OAuth válidos*: `https://grupo-nuwek-contenidos.onrender.com/oauth/callback/meta` y `https://grupo-nuwek-contenidos.onrender.com/oauth/callback/whatsapp`
   - Guarda los cambios.
3. Mientras la app esté **en desarrollo**, solo pueden conectar cuentas las personas con un rol en la app. Para conectarte tú, no tienes que hacer nada más. Para que **tus clientes** conecten sus páginas desde el link:
   - agrégalos como testers (Roles de la app), o
   - completa la **Verificación del negocio** y pide **Acceso avanzado** de los permisos en *Revisión de la app*.

## 4. Instálalo como app

Abre el panel en Chrome o Edge y haz clic en el ícono de instalar al final de la barra de direcciones (o en **Instalar como app**, abajo a la izquierda del panel). Desde ahí se abre como un programa más, sin CMD.

- En el celular:
  - **iPhone**: Safari → Compartir → Agregar a inicio.
  - **Android**: Chrome → ⋮ → Instalar app.

## 5. Pasa tus datos de la compu a la nube

1. En el panel **de tu compu** (el de `localhost`): abajo a la izquierda haz clic en **Ajustes, respaldo y app** y luego en **Respaldo completo**. Se descarga un archivo `.json`.
2. En el panel **en la nube**: haz clic en **Ajustes → Restaurar un respaldo** y elige ese archivo.
3. Ve a **Conexiones** y conecta Facebook + Instagram una vez. Con la asignación rápida repartes las páginas entre tus clientes. Por seguridad, las conexiones no viajan en el respaldo: los tokens están cifrados con la llave de cada servidor.

## 6. (Opcional) Tu propio dominio

1. En Render ve a **Settings → Custom Domains** y agrega `panel.gruponuwek.com`.
2. En tu proveedor de dominio crea el registro CNAME que Render te indica.
3. En Render, en **Environment**, agrega `PUBLIC_URL=https://panel.gruponuwek.com`.
4. Repite el paso 3 con el dominio nuevo.

---

## Actualizaciones

Cuando recibas una versión nueva:

1. En GitHub abre el repositorio y haz clic en **Add file → Upload files**.
2. Arrastra los archivos nuevos.
3. Haz clic en **Commit**.

Render la publica sola en un par de minutos. Tus datos viven en el disco `/var/data` y no se tocan.

## Respaldos

- Render guarda una foto diaria del disco.
- Además, el panel guarda 14 días de respaldos en `/var/data/backups`.
- Puedes descargar uno completo cuando quieras desde **Ajustes**.

## Otras nubes

El proyecto incluye un `Dockerfile` que funciona en Railway, Fly.io o cualquier VPS. Necesitas:

- un volumen montado en `/var/data`;
- las variables `NODE_ENV=production`, `APP_PASSWORD`, `ENCRYPTION_KEY` y las llaves de Meta.

## Si algo falla

- **El servicio no arranca y el log dice "Falta APP_PASSWORD"**: agrégala en *Environment* y haz clic en **Manual Deploy**.
- **Meta dice "URL bloqueada" al conectar**: revisa el paso 3.2. La URI debe coincidir exactamente, con `https`.
- **Perdí la llave**: si borras o cambias `ENCRYPTION_KEY`, las conexiones guardadas dejan de abrirse. Solo vuelve a conectar las redes; los demás datos no se pierden.
