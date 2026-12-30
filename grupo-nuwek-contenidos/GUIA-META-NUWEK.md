# App de Meta de Grupo Nuwek

Esta versión no trae ninguna llave de Meta. Usa una app nueva, distinta a la del otro sistema. Mientras no pegues las llaves, Facebook, Instagram y WhatsApp no se pueden conectar de verdad.

Antes de empezar necesitas la dirección fija del panel (por ejemplo `https://panel.gruponuwek.com`). Abajo aparece como `TU-DIRECCION`. Con la dirección temporal `trycloudflare.com` funciona, pero tendrías que cambiarla en Meta cada vez que se reinicie.

> Meta cambia los nombres de sus pantallas seguido. Si un botón se llama distinto, busca el equivalente.

## 1. Crea la app
1. Entra a <https://developers.facebook.com/apps> y haz clic en **Crear app**.
2. Nombre: `Grupo Nuwek Contenidos` (o el que prefieras). Correo de contacto: uno que revises.
3. En **Casos de uso**, elige los de administrar páginas de Facebook, contenido y mensajes de Instagram, medición de anuncios (Marketing API) y, si lo vas a usar, WhatsApp. Si dos casos no se pueden combinar o no encuentras alguno, elige **Otro** y después el tipo **Empresa**.
4. Conecta el **portafolio comercial de Grupo Nuwek** y termina.

## 2. Datos básicos
En **Configuración de la app → Básica**:

| Campo | Valor |
|---|---|
| Dominios de la app | `TU-DIRECCION` sin `https://` |
| Política de privacidad | `https://TU-DIRECCION/privacy` |
| Condiciones del servicio | `https://TU-DIRECCION/terms` |
| Eliminación de datos (instrucciones) | `https://TU-DIRECCION/data-deletion` |
| Ícono | `public/icons/icon-1024.png` o tu isologo |

Ahí mismo están el **Identificador de la app** (App ID) y la **Clave secreta**.

## 3. Inicio de sesión con Facebook para empresas
1. Si no aparece en el menú, agrégalo como producto.
2. En **Configuración → URI de redireccionamiento de OAuth válidos** agrega:
   - `https://TU-DIRECCION/oauth/callback/meta`
   - `https://TU-DIRECCION/oauth/callback/whatsapp`
3. En **Configuraciones** haz clic en **Crear configuración**:
   - Token de acceso: **de usuario**.
   - Activos: páginas, cuentas de Instagram y cuentas publicitarias.
   - Permisos: `pages_show_list`, `pages_read_engagement`, `read_insights`, `pages_manage_posts`, `instagram_basic`, `instagram_manage_insights`, `instagram_content_publish`, `business_management`, `ads_read`, `pages_read_user_content`, `pages_manage_engagement`, `pages_manage_metadata`, `instagram_manage_comments`, `pages_messaging`, `instagram_manage_messages`.
4. Copia el **Identificador de configuración** (Configuration ID).

Quita los permisos que no vayas a usar: el usuario tiene que aceptar todos los que pidas. Los de comentarios y mensajes solo hacen falta para la **Bandeja**.

Para WhatsApp puedes crear una segunda configuración con `whatsapp_business_management`, `whatsapp_business_messaging` y `business_management`, o conectarlo con token permanente desde **Conexiones → WhatsApp**.

## 4. Pega las llaves en el panel
1. En el panel: **Ajustes → Llaves de las redes → Meta**.
2. Pega el **App ID**, la **clave secreta** y el **Configuration ID**. La clave secreta se guarda cifrada. No la mandes por chat ni por correo.
3. Haz clic en **Probar llaves**.
4. Ve a **Conexiones** y conecta Facebook + Instagram.

## 5. Para que conecten tus clientes
Con la app en desarrollo solo pueden conectar las personas con un rol en ella. Para cuentas de clientes que Grupo Nuwek no administra necesitas:
1. La **verificación del negocio** en el portafolio comercial.
2. **Acceso avanzado** a los permisos, en **Revisión de la app**. Meta pide un video de cómo se usa cada permiso.
3. Pasar la app a modo **Activo**.

## 6. Webhook (opcional: comentarios, menciones y leads)
1. En el archivo `.env` escribe una palabra secreta en `META_WEBHOOK_VERIFY_TOKEN=` y reinicia el panel.
2. En la app, en **Webhooks**, usa la dirección `https://TU-DIRECCION/webhooks/meta` y esa misma palabra.

---

El sistema usa la Graph API v26.0, publicada por Meta en julio de 2026. Referencias: [crear una app](https://developers.facebook.com/docs/development/create-an-app/), [inicio de sesión para empresas](https://developers.facebook.com/documentation/facebook-login/facebook-login-for-business), [versión 26.0](https://developers.facebook.com/docs/graph-api/changelog/version26.0).
