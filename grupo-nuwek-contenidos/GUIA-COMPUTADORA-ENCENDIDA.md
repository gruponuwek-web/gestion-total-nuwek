# Instalar Grupo Nuwek en una computadora Windows que se queda encendida

Al terminar, el panel se enciende solo al prender la computadora, aunque nadie inicie sesión. Si en esa computadora ya hay otra instalación del sistema, no se toca: esta usa la carpeta `C:\GrupoNuwek` y el puerto 3010.

## Instalación (10 a 15 minutos)
1. Conecta la computadora al cargador y a internet. Si puedes, usa cable de red.
2. Copia **grupo-nuwek-contenidos-v1.4.0.zip** al Escritorio. Clic derecho → **Extraer todo** → **Extraer**.
3. Dentro de la carpeta, haz doble clic en **INSTALAR EN ESTA COMPUTADORA.bat** y acepta el permiso de administrador.
4. Contesta lo que pregunta: el nombre que verán los clientes (Enter para dejar Grupo Nuwek) y la contraseña del panel.
5. Al final aparece la dirección. Queda guardada en el escritorio, en **DIRECCIONES Grupo Nuwek.txt**.

## Para que nunca se apague
- El instalador ya desactiva la suspensión con el cargador conectado. También puedes cerrar la tapa.
- **Si se va la luz:** en la BIOS activa **"Restore on AC Power Loss" → On** (o "Power On with AC").
- Un **no-break** pequeño evita que se apague en cortes breves.

## Botones útiles (en `C:\GrupoNuwek`)
| Botón | Para qué |
|---|---|
| **VER DIRECCIONES.bat** | Muestra la dirección del panel |
| **REINICIAR PANELES.bat** | Reinicia el panel si algo se traba |
| **DETENER PANELES.bat** | Lo apaga hasta que reinicies la computadora |

## Importante
- La dirección `trycloudflare.com` **cambia si la computadora se reinicia**. Para una dirección fija, configura un dominio en **Ajustes → Internet y acceso → Mi dominio** (sección B de [GUIA-SERVIDOR-PROPIO.md](GUIA-SERVIDOR-PROPIO.md)).
- Las llaves de Meta se pegan en **Ajustes → Llaves de las redes**. Ver [GUIA-META-NUWEK.md](GUIA-META-NUWEK.md).
