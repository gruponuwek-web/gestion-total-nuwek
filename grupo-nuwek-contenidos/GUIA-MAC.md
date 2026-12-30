# Grupo Nuwek en Mac

Funciona igual que en Windows. Cambian dos cosas: los archivos de doble clic terminan en `.command` en lugar de `.bat`, y la primera vez macOS pide confirmar que quieres abrirlos.

## 1. Instala Node.js (una sola vez)

1. Entra a <https://nodejs.org/es/download> y descarga el instalador **LTS para macOS (.pkg)**.
2. Ábrelo y haz clic en **Continuar** hasta terminar.

## 2. Pon la carpeta del sistema en un buen lugar

1. Descomprime el `.zip` con doble clic.
2. Mueve la carpeta `grupo-nuwek-contenidos` a tu **carpeta de usuario** (la de la casita en Finder).

Evita **Escritorio**, **Documentos**, **Descargas** e iCloud Drive: macOS protege esas carpetas y el inicio automático podría no tener permiso para leerlas.

¿Ya lo usabas en Windows? Copia ahí también tu carpeta `data` y tu archivo `.env` para tener los mismos clientes, parrillas y conexiones. Otra opción: en Windows usa **Ajustes → Respaldo completo** y en la Mac **Ajustes → Restaurar un respaldo**.

> Tip: en Finder, **Cmd + Shift + .** muestra los archivos ocultos como `.env`.

## 3. Enciéndelo

1. Haz **clic derecho** (o Control + clic) sobre **Iniciar Grupo Nuwek.command** → **Abrir** → **Abrir**.
   - Solo la primera vez, porque macOS bloquea los archivos descargados de internet.
   - Si aún así no te deja, ve a **Ajustes del Sistema → Privacidad y seguridad**, baja y haz clic en **Abrir de todos modos**.
2. Se abre la Terminal.
   - La primera vez instala lo necesario (1–2 minutos).
   - Cuando dice `CRM listo en http://localhost:3010`, se abre el navegador.
3. **No cierres la ventana de la Terminal** mientras lo usas. Puedes minimizarla.
4. Mientras está encendido, la Mac no se duerme si está conectada a la corriente. La pantalla sí puede apagarse.

## 4. Configúralo desde el panel

Todo es igual que en Windows: abajo a la izquierda, **Ajustes, respaldo y app**.

- **Internet y acceso**: contraseña y publicación en internet (prueba rápida o tu dominio). El túnel de Cloudflare se descarga solo.
- **Llaves de las redes**: las llaves de Meta y de las demás redes.

## 5. Que arranque solo (opcional)

- Para activarlo: clic derecho sobre **Activar inicio automático.command** → **Abrir**. Desde entonces el panel se enciende solo, sin ventanas, cada vez que entras a tu Mac, y se reinicia si se cae.
- Para apagarlo: **Detener Grupo Nuwek.command**.
- Para que ya no arranque solo: **Quitar inicio automático.command**.
- Si algo falla, revisa `data/servidor.log`.

Si usas una MacBook como servidor:

1. Déjala conectada a la corriente.
2. En **Ajustes del Sistema → Batería → Opciones**, activa **Evitar el reposo automático cuando la pantalla esté apagada** (con adaptador de corriente).

Ojo: si cierras la tapa, la Mac sí se duerme, salvo que tenga un monitor externo conectado.

## Problemas comunes

| Problema | Qué hacer |
|---|---|
| "No se puede abrir porque es de un desarrollador no identificado" | Clic derecho → **Abrir**. Si sigue, ve a **Ajustes del Sistema → Privacidad y seguridad → Abrir de todos modos**. |
| "zsh: permission denied" | Abre la Terminal, escribe `chmod +x ` (con un espacio al final), arrastra el archivo `.command` a la ventana y presiona Enter. |
| "Ya está encendido en esta computadora" | Ya corre en segundo plano: abre `http://localhost:3010`. |
