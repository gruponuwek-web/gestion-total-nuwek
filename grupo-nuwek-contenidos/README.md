# Grupo Nuwek · Sistema de contenidos

Versión de Grupo Nuwek del sistema de contenidos: misma operación, con la identidad de la guía de estilo de Grupo Nuwek en el panel, los links para clientes y las presentaciones.

**Es una instalación independiente.** Usa su propia carpeta, puerto (3010), servicio, respaldos y app de Meta, así que puede convivir en la misma computadora o servidor con otra instalación del sistema sin compartir datos.

| Para… | Lee |
|---|---|
| Crear la app de Meta y pegar sus llaves | [GUIA-META-NUWEK.md](GUIA-META-NUWEK.md) |
| Instalarlo en un servidor (recomendado) | [GUIA-NUBE-RAPIDA.md](GUIA-NUBE-RAPIDA.md) |
| Dejarlo en una computadora Windows encendida | [GUIA-COMPUTADORA-ENCENDIDA.md](GUIA-COMPUTADORA-ENCENDIDA.md) |
| Usarlo en Mac | [GUIA-MAC.md](GUIA-MAC.md) |
| Publicarlo en Render | [DESPLIEGUE.md](DESPLIEGUE.md) |

La marca vive en `public/brand/` (logos e íconos), `public/assets/nuwek.css`, `tailwind.config.cjs` (colores) y `public/js/nuwek-seed.js` (Núcleo de Marca inicial).

---

Sistema de la agencia para manejar las redes de cada cliente: Núcleo de Marca, ideas, parrilla, aprobaciones del cliente por link, Content Manager, conexiones estilo Metricool y reportes orgánicos y de pauta.

CRM para la agencia: clientes, parrilla, aprobaciones y reportes. Se conecta a **Facebook, Instagram, WhatsApp Business, TikTok, TikTok Ads, Google Ads, YouTube, Google Analytics 4, LinkedIn y X** por medio de OAuth 2.0. Ya no hay que pegar tokens a mano.

---

## 1. El problema que resuelve

| Antes | Ahora |
|---|---|
| Se pegaba un token de Meta a mano y caducaba en horas o días | El cliente da clic en **Conectar**, inicia sesión en la red y autoriza. El servidor guarda un token de larga duración, cifrado |
| Los datos vivían en el navegador de una sola persona (localStorage) | El servidor guarda todo y el equipo ve lo mismo |
| Las métricas se copiaban a mano desde Business Suite | Las métricas se sincronizan solas cada día y también con el botón **Sincronizar** |
| Los tokens vencían sin aviso | El servidor renueva los tokens solo y avisa 7 días antes de que caduque un acceso |
| Había que pedirle contraseñas al cliente | Le mandas un **link por WhatsApp** y él conecta sus redes sin crear una cuenta |

**Usuarios:** el community manager (opera), la persona que dirige la cuenta (revisa los KPIs) y el cliente (conecta sus redes y aprueba).

**KPIs:** seguidores, alcance, visualizaciones, interacciones, % de interacción sobre alcance, guardados y compartidos, gasto, resultados, CPA, CTR, CPC, sesiones web y eventos clave (conversiones) que llegan desde redes.

---

## 2. Arquitectura

```
Navegador (panel)  ──►  Servidor Node.js (server.js)  ──►  APIs oficiales
  index.html             ├─ engine.js     OAuth, tokens, sync, publicar      Meta Graph v26
  js/sync.js             ├─ providers/    un archivo por red                 TikTok v2 / Business
  js/connections.js      ├─ scheduler.js  trabajos automáticos (cron)        Google Ads v25, GA4, YouTube
  js/analytics.js        ├─ crypto.js     AES-256-GCM para los tokens        LinkedIn REST, X v2
  js/publish.js          └─ db.js         data/db.json + respaldos diarios
connect.html (cliente)
```

### Flujo OAuth (igual en todas las redes)

1. Alguien da clic en **Conectar**, ya sea en el panel o en el link del cliente. La ruta es `/oauth/start/:red`.
2. El servidor crea un `state` aleatorio contra CSRF (y PKCE en Google y X) y redirige a la página oficial de la red.
3. El usuario inicia sesión y autoriza. La red regresa a `/oauth/callback/:red?code=...`.
4. El servidor cambia el `code` por tokens usando el **Client Secret**, que nunca sale del servidor.
   - **Meta:** cambia el token corto por uno de 60 días y obtiene los tokens de cada página.
5. Los tokens se cifran y se guardan, ligados al cliente. Después corre la primera sincronización.
6. Si la cuenta tiene varias páginas, el panel pide **elegir cuáles son de este cliente**. Así no se mezclan los datos de dos clientes.

### Trabajos automáticos (`scheduler.js`)

| Cada | Qué hace |
|---|---|
| 1 min | Publica los posts en estado **Programado** que tienen "Publicar automáticamente" y cuya fecha y hora ya pasaron |
| 5 min | Renueva los tokens que vencen pronto (TikTok cada 24 h, X cada 2 h, Google cada 1 h) |
| 6 h | Revisa que cada conexión siga viva. Si se perdió el acceso, la marca como **Reconectar** y avisa |
| Diario a la hora `SYNC_HOUR` | Sincroniza las métricas de todos los clientes |

---

## 3. Instalar en tu computadora (Windows, CMD)

Necesitas **Node.js 20 o más reciente** (nodejs.org, versión LTS).

```cmd
cd %USERPROFILE%\Downloads\grupo-nuwek-contenidos
npm install
copy .env.example .env
npm start
```

Abre **http://localhost:3010**.

- Sin llaves, todas las redes funcionan en **modo demo**: una pantalla de autorización simulada y datos de ejemplo. Sirve para probar el flujo completo hoy mismo.
- Cuando agregas las llaves de una red en `.env` y reinicias con `npm start`, ese mismo botón abre la pantalla oficial de esa red.
- Los datos que tenías en el navegador (localStorage) se suben solos al servidor la primera vez.
- Para verificar que todo funciona, corre `npm test`. Son 278 pruebas.
- **En Mac:** usa los archivos `.command` (ver [GUIA-MAC.md](GUIA-MAC.md)).
- **Sin CMD:** doble clic en `Iniciar Grupo Nuwek.bat` (instala la primera vez, abre el navegador y arranca). Para mandar links reales **gratis** desde tu propia computadora (Cloudflare Tunnel, inicio automático) se activa desde **Ajustes → Internet y acceso** (contraseña, túnel y llaves de cada red, sin editar `.env`); guía: [GUIA-SERVIDOR-PROPIO.md](GUIA-SERVIDOR-PROPIO.md); para un servidor en la nube, [DESPLIEGUE.md](DESPLIEGUE.md).

> Usa **CMD**, no PowerShell, para evitar el bloqueo de `npm` por políticas de ejecución.

## 3.1 Cómo se usa cada sección

| Sección | Qué hace |
|---|---|
| **Dashboard global** | Todas las marcas: posts, pendientes, lo que espera respuesta del cliente, tablero por estado y calendario |
| **Núcleo de Marca** | 15 datos de la marca con % de avance. La *Retroalimentación* revisa la parrilla contra los pilares, el embudo y lo que falta. **Pedir lo que falta al cliente** genera un link donde el cliente responde solo las preguntas pendientes |
| **Content Manager** | Carpetas por cliente con archivos reales (imágenes, video, PDF): subir, arrastrar, buscar, copiar link, descargar y borrar |
| **Lluvia de ideas** | Ideas propias de cada marca en columnas (nuevas, aprobadas, en parrilla, descartadas). **A parrilla** crea el post como borrador |
| **Parrilla & Planner** | Calendario en vista **Mes, Semana y Lista**, con filtros por red y estado. Arrastras un post a otro día y conserva su hora. |
| **Editor de post** | Un post puede ir a **varias redes** (Instagram, Facebook, TikTok, LinkedIn, X, YouTube, Threads, Pinterest), con **copy y formato por red**, contador de caracteres por red y **vista previa en celular**. Formatos: Reel/Video, Carrusel, Imagen, Story y Solo texto. Pestañas: Contenido y **Notas**. Botones **Solo guardar**, **Programar** y **Publicar ya**, además de **duplicar** el post. El arte final se sube aquí y sirve para la aprobación y para la publicación automática |
| **Aprobaciones** | Se envía un post o **la parrilla del mes** por link (con botón de WhatsApp). El cliente ve el arte, el copy y el guion; aprueba, pide cambios o comenta sin crear una cuenta. Todo llega al panel con una notificación |
| **Bandeja** | Comentarios y mensajes directos de Facebook e Instagram del cliente en un solo lugar: filtros (sin responder, respondidos, ocultos), responder público o por DM, respuestas rápidas por cliente, ocultar spam y link a la publicación. Requiere los permisos `pages_read_user_content`, `pages_manage_engagement`, `instagram_manage_comments`, `pages_messaging` e `instagram_manage_messages` en la configuración de Inicio de sesión para empresas |
| **Reportes → Top publicaciones** | Ranking de publicaciones orgánicas (Facebook, Instagram, TikTok) ordenado por **cualquier métrica**: alcance, visualizaciones, interacciones, tasa de interacción, guardados, compartidos, clics, seguidores ganados, tiempo de reproducción de Reels… Tarjetas o tabla, filtros por red y formato, búsqueda en el texto, **link directo a cada publicación** y descarga CSV |
| **Reportes → Todas las métricas** | Explorador con **todo lo que entrega cada API** (más de 70 métricas de Meta: página, Instagram, publicaciones y cada tipo de acción de Meta Ads con su costo). Marcas las que te sirven (se guardan por cliente), las llevas a una presentación como slide de **Métricas elegidas** con comparación contra el periodo anterior, o las descargas en CSV (cuenta, por publicación, por campaña o por anuncio). Las que Meta retire aparecen como "no disponible" sin romper nada. **Métricas calculadas**: engagement rate, totales FB+IG, crecimiento, CTR, costo por lead, ROAS o cualquier fórmula propia (incluso contra el periodo anterior) |
| **Reportes → Anuncios** | Cada anuncio con su creativo, estado, objetivo y métricas (gasto, resultados, costo por resultado, CTR, CPC, impresiones, hook rate, hold rate, ROAS). Incluye rango de fechas libre, búsqueda, filtros por plataforma y estado, orden y "Mejores creativos" |
| **Reportes → Presentaciones** | Reportes en **slides**, guardados en una galería: **Reporte social** (KPIs, mejores videos, carruseles e imágenes, evolución diaria, comparación por plataforma, tipo de contenido, mejores horarios, **comparativa contra el periodo anterior**, insights automáticos y conclusión), **Reporte de Ads** (top anuncios, embudo, tendencia de inversión, comparación por campaña y comparativa) y **Parrilla semanal** (un slide por post y una vista previa del feed). Rango libre (7, 15, 30, 60 o 90 días, este mes, mes pasado o fechas propias). Puedes reordenar (arrastrando), ocultar, duplicar y agregar slides; el panel **Diseño** cambia colores, tipografías, logos de la agencia y del cliente, foto de portada y pie de página (y lo guarda como estilo predeterminado). Slides libres: separador de sección, texto + imagen, imagen completa, dos columnas, frase/testimonio, métricas elegidas y publicación destacada; cada slide puede tener su propio fondo o foto. Presentar en pantalla completa, descargar PDF y compartir por link. El cliente reacciona con emojis, comenta y, en la parrilla, aprueba cada post. Se descarga en PDF |
| **Reportes → Reporte al cliente** | Eliges qué métricas orgánicas y qué columnas de pauta ve el cliente, y **con qué métrica se mide el resultado de cada campaña** (★ marca la recomendada para su objetivo: tráfico → clics en el enlace, video → ThruPlays, mensajes → conversaciones, ventas → compras…). El link del reporte siempre muestra datos al día y se puede descargar en PDF |

Si el cliente aprueba o comenta mientras alguien del equipo está editando, el servidor junta los dos cambios y ninguno se pierde.

### Novedades v1.4

Mejoras traídas de TU SOCIAL MEDIAM, sobre la 1.3:

- **Mejores días y horas** para publicar en Parrilla & Planner y en el editor, con mapa de calor. Sin cuentas conectadas usa una referencia general de México y lo indica.
- **Bandeja rápida**, **métricas completas de Instagram** y **foto de perfil propia** de cada marca (copia en `data/avatars`).
- **Importar PowerPoint o PDF** en Presentaciones, y **Guía de estilo**, **Importar manual** y descarga en **PDF y PowerPoint** en el Núcleo de Marca.
- **Aviso al celular** con la app gratuita ntfy cuando cambia la dirección temporal del panel.
- **Link fijo** con Tailscale Funnel (Windows): `ACTIVAR LINK FIJO.bat`.
- **Reinicio automático** al copiar código nuevo en `src/` o `server.js`, si el panel corre con el inicio automático.
- Las historias ya no piden ni muestran copy, y el editor de posts se acomoda en el teléfono.

### Novedades v1.3

- **Subidas pesadas:** los archivos se envían en partes de 20 MB, con porcentaje y reintentos, hasta 400 MB por archivo. Cloudflare rechaza envíos de más de 100 MB, así que antes un reel pesado no pasaba por el túnel. Aplica en el link de arte y en el panel.
- **Link de arte:** los archivos de un carrusel se ordenan por nombre, las fotos HEIC se convierten a JPG cuando el navegador puede abrirlas (si no, se avisa) y los formatos que no se publican (PSD, TIFF…) se rechazan con una explicación.
- **Aprobaciones compactas:** encabezado de una línea, el arte completo al abrir, el texto una sola vez y los botones siempre a la mano en teléfono. El nombre se pide solo la primera vez que se responde.
- **Videos:** se pausan al salir de la pantalla, al cambiar de diapositiva o de publicación y al abrir otra ventana; solo suena uno a la vez y las actualizaciones en vivo ya no cortan el que se está viendo.

### Novedades v1.2
- **Link de arte por post:** el botón **Arte** de cada post da un link para producción audiovisual. Abre solo ese post: sus lineamientos, sus notas, sus comentarios y el espacio para subir el arte final. Siempre es el mismo link y se puede cancelar. El link de toda la parrilla se llama **Link de arte de todos**.
- **Colaboradores:** Instagram admite hasta 3 usuarios en imagen, carrusel y Reel. En Reels de Facebook se invita a otras páginas al publicar (10 invitaciones al día por página). Meta no lo permite por API en imágenes ni carruseles de Facebook: ahí el panel avisa a la hora programada para publicarlo a mano, o lo publica sin colaboradores, según elijas.
- **Historias:** las de Facebook ya se publican solas. Meta no permite agregar el enlace por API en Facebook ni en Instagram: con enlace, el panel avisa a la hora y deja todo listo para copiar.
- **Google Docs:** reconoce fichas en tabla o en texto, guiones con Pitch y Descripción, copy in numerado, calendarios del mes ("POST 1 | …" pone la fecha) e indicaciones de edición. Ignora la plantilla vacía y los comentarios. Si el documento trae más de 12 publicaciones, pregunta cuáles van en la parrilla.

### Google Docs en las parrillas (v1.1)
En **Parrilla & Planner → Parrillas**, cada parrilla acepta uno o varios links de Google Docs:
- Los posts del documento se crean en la parrilla. Después, los cambios del documento se traen solos cada minuto y medio mientras la parrilla está abierta, o con **Traer cambios**.
- El documento se puede ver dentro del panel y abrir en Google Docs para editarlo.
- Si un campo también se editó en el panel, o el post ya está aprobado o programado, no se pisa: aparece en **Revisar cambios**.
- Un post que se quita del documento no se borra de la parrilla. Los publicados no se tocan.
- El documento debe estar compartido como **Cualquier persona con el enlace → Lector**. El panel nunca escribe en el documento.

### Novedades v1.8
- **Más rápido:** cada imagen se guarda también en versión miniatura y versión web. Los links del cliente cargan hasta 10 veces menos datos. Todo viaja comprimido. Las imágenes que ya tenías se optimizan solas en segundo plano.
- **Content Manager:**
  - arrastra archivos o carpetas completas desde tu computadora a cualquier parte de la pantalla;
  - botón "Subir carpeta";
  - colores por carpeta;
  - mover carpetas arrastrándolas o desde su menú.
- **Portada de Reels y videos:** se sube en el editor del post o desde el link de arte. Se ve en la vista previa, el feed, los links y la presentación, y se envía al publicar en Instagram.
- **Imágenes extra en las slides:** se pueden mover y cambiar de tamaño, y salen en el PDF y en PowerPoint.
- **PowerPoint:**
  - ya se ven las vistas previas de los posts y el feed;
  - los videos salen con su portada;
  - las tipografías cambian a fuentes compatibles.

### Novedades v1.7

| Función | Qué hace |
|---|---|
| **Tiempo real** | El panel y los links (revisión, presentación, arte, ideas) se actualizan solos al instante cuando alguien comenta, aprueba, sube un arte o vota. El puntito verde junto a "Equipo" indica que estás en vivo |
| **Versiones del arte** | Cada comentario y aprobación del cliente queda ligado a la versión que vio (V1, V2…). El cliente cambia entre versiones y las **compara lado a lado** |
| **Presentación de parrilla** | Cada post se ve en grande con su vista previa por red, reacciones con emoji, aprobación y comentarios sin encimarse. Tocar un video lo reproduce (ya no cambia de slide) |
| **PowerPoint editable** | Las presentaciones se descargan en .pptx con textos editables (PowerPoint, Keynote o Google Slides) |
| **Importar de Google Docs** | Copia y pega, sube el .docx o pega el link del documento: reconoce la ficha (pilar, título, tipo, funnel, copy out, hashtags, carpeta, referencias, gráfico final), el guion (#, guión, descripción gráfica, foleys, duración), el copy in y el carrusel. Llena un post o crea toda la parrilla |
| **Parrillas** | Tarjetas uniformes, vista de tabla, feed de Instagram y vista previa rápida |
| **Subcarpetas** | Carpetas dentro de carpetas en el Content Manager, con ruta, mover archivos (arrastrando o con "Mover a…") |
| **Tablero de ideas compartido** | Link para el equipo (agrega, vota, comenta, aprueba y descarta arrastrando) o para el cliente (agrega, vota y comenta) |
| **Núcleo de marca con bloques** | Además de texto: cuadros de colores, tablas, diagramas (flujo, embudo, pirámide, mapa mental, ciclo), paleta de colores, imágenes, listas y secciones propias |
| **Íconos reales** | Las vistas previas de Instagram, Facebook, TikTok, LinkedIn y X usan íconos como los de las apps (no emojis) |

---

## 4. Registrar las apps de desarrollador (una sola vez por agencia)

La **Redirect URI** de cada red es `PUBLIC_URL/oauth/callback/<red>`:

| Red | Redirect URI | Dónde se crea |
|---|---|---|
| Facebook + Instagram | `/oauth/callback/meta` | Ver [GUIA-META-NUWEK.md](GUIA-META-NUWEK.md) |
| WhatsApp | `/oauth/callback/whatsapp` | La misma app de Meta, con el producto *WhatsApp* |
| TikTok | `/oauth/callback/tiktok` | developers.tiktok.com, productos *Login Kit* y *Display API* (más *Content Posting API* para publicar) |
| TikTok Ads | `/oauth/callback/tiktok_ads` | business-api.tiktok.com/portal |
| Google Ads | `/oauth/callback/google_ads` | console.cloud.google.com, cliente OAuth tipo "Aplicación web", más el developer token de tu MCC |
| YouTube | `/oauth/callback/youtube` | El mismo cliente de Google, con *YouTube Data API v3* y *YouTube Analytics API* habilitadas |
| GA4 | `/oauth/callback/ga4` | El mismo cliente de Google, con *Analytics Data API* y *Analytics Admin API* habilitadas |
| LinkedIn | `/oauth/callback/linkedin` | linkedin.com/developers, productos *Sign In with OpenID* y *Community Management API* |
| X | `/oauth/callback/x` | developer.x.com, OAuth 2.0, tipo "Web App / Confidential client" |

Páginas que piden las revisiones de las apps, ya incluidas:

- `PUBLIC_URL/privacy`
- `PUBLIC_URL/terms`
- `PUBLIC_URL/data-deletion`
- Callback de eliminación de datos de Meta: `PUBLIC_URL/webhooks/meta/data-deletion`
- Webhook de Meta (comentarios, menciones y leads): `PUBLIC_URL/webhooks/meta`

### Lo que causa la "pesadilla" de las conexiones y cómo evitarla

- **Revisión de la app (App Review).** Mientras la app esté en modo desarrollo, solo funcionan las cuentas agregadas como testers. Para usarla con cualquier cliente:
  - **Meta:** solicita *Acceso avanzado* para `pages_read_engagement`, `read_insights`, `instagram_manage_insights`, `pages_manage_posts`, `instagram_content_publish` y `ads_read`. Necesitas verificar tu negocio y grabar un video del flujo (el modo demo sirve para practicarlo).
  - **TikTok:** pide auditoría para publicar con privacidad pública. Antes de la auditoría solo publica como `SELF_ONLY`.
  - **LinkedIn:** la *Community Management API* requiere aprobación.
  - **Google Ads:** el developer token empieza en nivel *Test*. Solicita *Basic access*.
- **Google en modo "Testing".** Los refresh tokens caducan a los 7 días. Publica la pantalla de consentimiento en *Producción*.
- **Meta cada 90 días.** Meta pide que el usuario renueve el acceso a los datos. El panel lo marca como **Vence pronto** una semana antes. Reenvía el link al cliente y basta con un clic.
- **HTTPS obligatorio.** TikTok, LinkedIn y Meta (en producción) no aceptan `http://` ni `localhost`. Para probar con las llaves reales desde tu compu, usa un túnel, por ejemplo `npx cloudflared tunnel --url http://localhost:3010`, y pon esa URL en `PUBLIC_URL`.
- **X cobra por uso.** Cada lectura y publicación consume créditos de tu cuenta de desarrollador.

---

## 5. Publicar el servidor (para mandar links a clientes)

Guía paso a paso, sin CMD: **[DESPLIEGUE.md](DESPLIEGUE.md)**.

1. Subes el código a GitHub desde el navegador.
2. Render lo publica con `render.yaml`: servidor, disco persistente en `/var/data`, contraseña obligatoria y llave de cifrado generada.
3. Restauras tu respaldo: **Ajustes → Respaldo completo** en tu compu y **Restaurar** en la nube.
4. El panel se instala como **app** (Chrome/Edge, iPhone, Android).

También incluye un `Dockerfile` para Railway, Fly.io o un VPS. En producción (`NODE_ENV=production`) el servidor no arranca sin `APP_PASSWORD`. La URL pública se detecta sola en Render, Railway y Fly.

**Conectar rápido:**
- **Una sola autorización sirve para varios clientes.** Si ya conectaste el Facebook de la agencia, los demás clientes se conectan en un clic eligiendo su página. En *Conexiones* sin cliente seleccionado, la **Asignación rápida** reparte todas las páginas de una vez.
- Las páginas cuyo nombre coincide con el del cliente se eligen solas.
- La autorización se abre en una ventana emergente.
- Las primeras métricas (2 meses) llegan en segundos y el historial completo se descarga en segundo plano.
- Al reconectar una cuenta, el token nuevo se aplica a todas las marcas que la usan.

**Respalda `data/secret.key`** (o define `ENCRYPTION_KEY`). Sin esa llave, los tokens guardados no se pueden leer y habría que reconectar todo.

---

## 6. Buenas prácticas de UX aplicadas

- Cada pantalla responde **qué decisión tomar**:
  - Conexiones muestra en rojo lo que dejó de actualizarse.
  - El dashboard avisa cuando hay conexiones caídas.
  - Pauta muestra CPA, CTR y CPC arriba de la tabla.
- **Estados vacíos útiles.** Por ejemplo, "Aún no hay métricas → Ir a Conexiones".
- **Feedback inmediato:**
  - Indicador de guardado en la barra lateral.
  - Spinners en los botones.
  - Avisos (toasts) con el error real de la API.
  - Confirmación antes de desconectar o publicar.
- **Accesibilidad:**
  - Foco visible.
  - `role="alert"` y `role="status"`.
  - Etiquetas en los formularios.
  - `aria-current` en el menú.
  - Gráficas con texto alternativo.
- **Diseño responsivo.** La página del cliente (`/connect/...`) está pensada primero para celular, porque casi siempre se abre desde WhatsApp.
- **Funciona con mala señal.** Las librerías se sirven desde el propio servidor (sin CDN) y hay copia local si falla el internet.

---

## 7. Escalabilidad y mejoras futuras

- **Base de datos.** `src/db.js` es el único archivo que hay que cambiar para pasar a PostgreSQL. El JSON aguanta bien decenas de clientes. Con más de 100 marcas o varios servidores conviene moverse a PostgreSQL y a una cola de trabajos (BullMQ con Redis).
- **Nuevas redes** (Pinterest, Threads, Google Business Profile). Se agrega un archivo en `src/providers/` con la misma forma y se registra en `providers/index.js`.
- **Usuarios y roles.** Hoy hay una contraseña para todo el equipo. El siguiente paso sería un login por persona y un rol "cliente" con acceso de solo lectura a sus reportes.
- **Alertas por WhatsApp.** Como la conexión de WhatsApp Business ya existe, se puede enviar al equipo una plantilla aprobada cuando una conexión se cae o falla una publicación.
- **Publicación más completa:** subir videos a YouTube, imágenes en LinkedIn y X, e Historias de Instagram.
- **Recordatorio automático por WhatsApp** al cliente cuando tiene posts pendientes de aprobar más de 48 h.
