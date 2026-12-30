#!/bin/bash
# Mac: el panel se enciende solo (sin ventanas) cada vez que entras a tu usuario, y se reinicia si se cae.
cd "$(dirname "$0")" || exit 1
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
DIR="$(pwd)"; LABEL="com.gruponuwek.panel"; PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
command -v node >/dev/null 2>&1 || { echo "Primero instala Node.js y abre una vez 'Iniciar Grupo Nuwek.command'."; read -r -p "Enter para cerrar…"; exit 1; }
[ -d node_modules ] || npm install
chmod +x servidor-oculto.sh
mkdir -p "$HOME/Library/LaunchAgents" data
cat > "$PLIST" <<PL
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key><array><string>/bin/bash</string><string>$DIR/servidor-oculto.sh</string></array>
  <key>WorkingDirectory</key><string>$DIR</string>
  <key>EnvironmentVariables</key><dict><key>PATH</key><string>$(dirname "$(command -v node)"):/usr/bin:/bin:/usr/sbin:/sbin</string></dict>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><dict><key>SuccessfulExit</key><false/></dict>
  <key>ThrottleInterval</key><integer>10</integer>
</dict></plist>
PL
launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null
launchctl bootstrap "gui/$(id -u)" "$PLIST" && echo "Listo. Grupo Nuwek ya está encendido y arrancará solo cada vez que entres a tu Mac."
sleep 4; open "http://localhost:3010"
read -r -p "Enter para cerrar esta ventana (el panel sigue encendido)…"
