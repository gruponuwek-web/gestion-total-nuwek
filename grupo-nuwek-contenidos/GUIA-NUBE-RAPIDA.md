# Instalar el sistema de Grupo Nuwek en un servidor (RackNerd) (30–40 minutos)

Al terminar, tu sistema queda encendido las 24 horas en internet:
- publica aunque tus computadoras estén apagadas,
- entras desde cualquier computadora o celular,
- se respalda solo todos los días.

## 0. Compra el servidor
1. En RackNerd elige un plan **KVM VPS de 4 GB** (o el de 8 GB si después vas a agregar más cosas, como Chatwoot).
2. En **Operating System** elige **Ubuntu 24.04 64 bit**. Si no aparece, elige Ubuntu 22.04.
3. Al terminar la compra te llega un correo con la **IP** del servidor (por ejemplo `192.3.45.67`) y la **contraseña de root**. Guárdalo bien y no lo compartas por chat.

Si ya tienes un servidor con otra instalación del sistema, puedes usar ese mismo: esta versión usa otra carpeta, otro servicio y otro puerto.

## 1. Junta los archivos
Arma una carpeta nueva en el Escritorio llamada **subir** con estos 2 archivos, sin descomprimir:
1. `instalar-servidor.sh`
2. `grupo-nuwek-contenidos-v1.4.0.zip`

## 2. Sube los archivos al servidor
**En Windows:** abre la carpeta `subir`, escribe `powershell` en la barra de dirección de arriba y presiona Enter.
**En Mac:** abre **Terminal**, escribe `cd ` (con un espacio), arrastra la carpeta `subir` a la ventana y presiona Enter.

Pega este comando, cambiando la IP por la tuya:
```
scp instalar-servidor.sh grupo-nuwek-contenidos-v1.4.0.zip root@192.3.45.67:/root/
```
- Si pregunta "Are you sure you want to continue connecting", escribe `yes`.
- Escribe la contraseña de root del correo. Al escribirla no se ven las letras: es normal.

## 3. Instala
1. En la misma ventana entra al servidor:
   ```
   ssh root@192.3.45.67
   ```
2. Escribe otra vez la contraseña y después pega:
   ```
   bash instalar-servidor.sh
   ```
3. Te pregunta el **nombre que verán los clientes** (Enter para dejar Grupo Nuwek) y una **contraseña** para el panel, de 8 caracteres o más.
4. Espera de 3 a 5 minutos. Al final aparece:
   **✅ Grupo Nuwek quedó instalado y encendido.**
   **Tu panel: https://….trycloudflare.com**
5. Abre esa dirección y entra con tu contraseña. La marca Grupo Nuwek ya aparece cargada.

## 4. Conecta la app de Meta
Sigue [GUIA-META-NUWEK.md](GUIA-META-NUWEK.md). Hazlo de preferencia cuando ya tengas la dirección fija del siguiente apartado.

## Importante: la dirección `trycloudflare` cambia si el servidor se reinicia
En un servidor esto pasa muy poco, pero cuando pasa tienes que volver a actualizar las direcciones en la app de Meta. Para tener una dirección fija, por ejemplo `panel.gruponuwek.com`:
1. Compra un dominio en Cloudflare (unos 10 dólares al año).
2. Sigue la sección **B** de `GUIA-SERVIDOR-PROPIO.md`. Se configura desde el panel en **Ajustes → Internet y acceso → Mi dominio**.

## Comandos útiles (dentro del servidor)
| Para… | Escribe |
|---|---|
| Ver la dirección del panel | `direccion-nuwek` |
| Ver si está encendido | `systemctl status grupo-nuwek-contenidos` |
| Reiniciarlo | `systemctl restart grupo-nuwek-contenidos` |
| Ver los respaldos diarios | `ls -lh /root/respaldos` |
| Salir del servidor | `exit` |

## Para actualizar a una versión nueva
1. Sube el zip nuevo y `instalar-servidor.sh` con el mismo comando `scp` del paso 2.
2. Entra al servidor y ejecuta `bash instalar-servidor.sh`.

Tus datos no se tocan.

## Seguridad recomendada
- Cambia la contraseña de root la primera vez que entres: escribe `passwd` y escribe la nueva dos veces.
- Nunca compartas la IP junto con la contraseña por WhatsApp ni por correo.
