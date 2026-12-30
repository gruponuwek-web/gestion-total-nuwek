# Tu computadora como servidor (gratis)

El sistema sigue corriendo en una computadora tuya, y **Cloudflare Tunnel** (gratuito) le da una dirección pública con `https`. Así tus clientes abren sus links desde cualquier lugar, sin pagar servidor y sin abrir puertos del módem.

Lo ideal es usar una computadora que se quede **prendida en la oficina**. Si la apagas o se va el internet, el panel y los links dejan de responder hasta que vuelva. No pierdes datos.

Hay dos modos:

| | Modo prueba | Modo fijo |
|---|---|---|
| Costo | Gratis | Gratis + un dominio (unos 10–15 USD al año) |
| Dirección | Temporal, por ejemplo `https://palabras-al-azar.trycloudflare.com` | La tuya, por ejemplo `https://panel.gruponuwek.com` |
| ¿Cambia? | Sí, en cada reinicio: los links enviados dejan de abrir | Nunca |
| Para Meta | No conviene: habría que actualizar Meta en cada reinicio | Sí |
| Uso | Probar hoy mismo | Trabajar con clientes |

---

## Antes de empezar (una vez)

1. Copia los archivos nuevos encima de tu carpeta `grupo-nuwek-contenidos`. **No borres** tu archivo `.env` ni la carpeta `data`.
2. Haz doble clic en **Iniciar Grupo Nuwek.bat**.

Todo lo demás se hace en el panel, en **Ajustes, respaldo y app → Internet y acceso** (abajo a la izquierda). Ya no hace falta abrir `.env`: lo que guardes ahí se aplica al momento, sin reiniciar.

## A. Modo prueba (2 minutos, sin dominio)

1. En **1. Contraseña del panel**, escribe una contraseña de al menos 8 caracteres y haz clic en **Guardar**. Sin contraseña no se publica, para que nadie más entre a tu panel.
2. En **2. Publicar en internet**, elige **Prueba rápida** y haz clic en **Guardar y publicar**.
   - La primera vez descarga Cloudflare (unos 40 MB).
   - En segundos aparece tu dirección `https://….trycloudflare.com`, con botones **Copiar** y **Abrir**.
3. Ábrela desde tu celular con datos móviles para comprobar que funciona desde fuera.

## B. Modo fijo con tu dominio (unos 30 minutos, una sola vez)

### 1. Consigue un dominio en Cloudflare

1. Crea una cuenta gratis en <https://dash.cloudflare.com/sign-up>.
2. Para comprar el dominio ahí mismo, entra a **Registro de dominios → Registrar dominios**. Busca uno (por ejemplo `gruponuwek.com`) y cómpralo. Cloudflare lo vende a precio de costo.
3. Si ya tienes un dominio comprado en otro lado (GoDaddy, Akky, Hostinger…):
   - en Cloudflare haz clic en **Agregar un dominio**, elige el plan **Free** y copia los 2 *nameservers* que te muestra;
   - en la página donde compraste el dominio, reemplaza los nameservers por esos dos;
   - puede tardar desde minutos hasta unas horas en activarse.

### 2. Crea el túnel

1. Entra a <https://one.dash.cloudflare.com>. Si te pide elegir un plan de Zero Trust, elige el **gratuito**.
2. Ve a **Networks → Tunnels → Create a tunnel** y elige **Cloudflared**.
3. Ponle de nombre `grupo-nuwek-contenidos` y haz clic en **Save tunnel**.
4. Cloudflare muestra un comando de instalación. **No lo ejecutes**, porque el sistema enciende el túnel solo. Solo copia el **token**: el texto largo que empieza con `eyJ…`, al final del comando.
5. Haz clic en **Next**. En **Public hostname** llena:
   - **Subdomain**: `panel`
   - **Domain**: tu dominio
   - **Service → Type**: `HTTP`
   - **URL**: `localhost:3010`
6. Haz clic en **Save tunnel**.

### 3. Pega el token en el panel

1. Ve a **Ajustes → Internet y acceso → Mi dominio**.
2. Pega el **token** y tu dirección (`https://panel.gruponuwek.com`).
3. Haz clic en **Guardar y publicar**.

Cuando el túnel conecta, el recuadro de arriba se pone verde y dice **En internet**. En Cloudflare, el túnel aparece como **Healthy**.

> Las llaves de Meta y de las demás redes también se pegan desde el panel: **Ajustes → Llaves de las redes**. Ahí mismo copias la URI de redireccionamiento exacta de cada app y, en Meta, el botón **Probar llaves** confirma que están bien.

### 4. Actualiza tu app de Meta

En <https://developers.facebook.com/apps> → tu app:

- **Configuración de la app → Básica**:
  - Dominios de la app: `panel.gruponuwek.com`
  - Política de privacidad: `https://panel.gruponuwek.com/privacy`
  - Condiciones: `https://panel.gruponuwek.com/terms`
  - Eliminación de datos: `https://panel.gruponuwek.com/data-deletion`
- **Inicio de sesión con Facebook para empresas → Configuración → URI de redireccionamiento de OAuth válidos**: `https://panel.gruponuwek.com/oauth/callback/meta`

Luego, en el panel, ve a **Conexiones** y conecta Facebook + Instagram.

### 5. Instálalo como app

Abre `https://panel.gruponuwek.com` en Chrome o Edge y haz clic en **Instalar como app**, abajo a la izquierda. Haz lo mismo en tu celular. Desde ahí trabajas como con cualquier programa, desde cualquier lugar.

## C. Que se quede encendido solo

1. Doble clic en **Activar inicio automático.bat**.
   - A partir de ahí, el sistema arranca solo y sin ventanas cada vez que entras a Windows en esa computadora.
   - Si se cae, se reinicia solo.
2. Evita que la compu se duerma:
   - Ve a **Configuración → Sistema → Inicio/apagado y batería** (o **Energía**).
   - Pon **Suspender** en **Nunca** cuando esté conectada. La pantalla sí puede apagarse.
3. Si es laptop, evita que se apague al cerrarla:
   - Ve a **Panel de control → Opciones de energía → Elegir el comportamiento del cierre de la tapa**.
   - Elige **No hacer nada** cuando esté conectada.
4. Después de un apagón, prende la compu y entra a tu usuario: el sistema arranca solo.

Archivos útiles:

| Archivo | Para qué |
|---|---|
| **Detener Grupo Nuwek.bat** | Apagarlo (por ejemplo, para actualizar archivos) |
| **Quitar inicio automático.bat** | Que ya no arranque solo |
| `data\servidor.log` | Ver qué pasó si algo falla |

## Respaldos

Tus datos viven en la carpeta `data`. Una vez por semana haz una de estas dos cosas:

- copia esa carpeta a una USB o a Google Drive, o
- descarga **Ajustes → Respaldo completo**.

Respalda también tu `.env`, porque guarda la llave con la que se cifran las conexiones. Guárdalo en un lugar privado.

## Si algo falla

| Problema | Qué hacer |
|---|---|
| "Falta APP_PASSWORD" | Define la contraseña en **Ajustes → Internet y acceso**. |
| "Ya está encendido en esta computadora" | Ya corre en segundo plano: abre `http://localhost:3010`. |
| El túnel no conecta | Revisa el internet. El motivo aparece en **Ajustes → Internet y acceso**. En modo fijo, vuelve a pegar el token completo (Cloudflare → Networks → Tunnels → tu túnel → Configure). |
| Meta dice "URL bloqueada" | La URI del paso B.4 debe coincidir exactamente con tu dirección. |

Cuando tengas presupuesto, puedes pasar todo a un servidor en la nube sin perder nada. Ver DESPLIEGUE.md.
