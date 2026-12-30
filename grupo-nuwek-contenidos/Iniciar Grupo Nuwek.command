#!/bin/bash
# Mac: doble clic para encender Grupo Nuwek. Deja esta ventana abierta mientras lo usas.
cd "$(dirname "$0")" || exit 1
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
printf '\033]0;Grupo Nuwek (no cierres esta ventana)\007'
if ! command -v node >/dev/null 2>&1; then
  echo "Necesitas instalar Node.js (versión LTS). Se abrirá la página de descarga."
  open "https://nodejs.org/es/download"; read -r -p "Cuando lo instales, vuelve a abrir este archivo. Enter para cerrar…"; exit 1
fi
[ -d node_modules ] || { echo "Instalando por primera vez (1-2 minutos)…"; npm install || { read -r -p "Falló la instalación. Enter para cerrar…"; exit 1; }; }
[ -f .env ] || cp .env.example .env
mkdir -p data; rm -f data/detener.flag
( sleep 3; open "http://localhost:3010" ) &
while true; do
  # caffeinate evita que la Mac se duerma mientras el panel está encendido (con corriente)
  /usr/bin/caffeinate -s node server.js; code=$?
  [ "$code" -eq 2 ] && { read -r -p "Enter para cerrar…"; exit 0; }
  [ -f data/detener.flag ] && { rm -f data/detener.flag; exit 0; }
  echo; echo "El servidor se detuvo. Se reinicia en 5 segundos (cierra esta ventana para apagarlo)…"; sleep 5
done
