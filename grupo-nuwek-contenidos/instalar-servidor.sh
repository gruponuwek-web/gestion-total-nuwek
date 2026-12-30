#!/usr/bin/env bash
# Instalador del sistema de contenidos de Grupo Nuwek en un servidor Ubuntu (RackNerd, Contabo, Hetzner, etc.)
# Usa carpeta, servicio, puerto y respaldos propios: puede convivir en el mismo servidor con otra instalación del sistema.
# Uso (como root, en la carpeta donde subiste los archivos):
#   bash instalar-servidor.sh              -> instala o actualiza el panel
# Si junto a este archivo está "datos-nuwek.zip" (carpeta data + .env de una instalación anterior de Grupo Nuwek), los copia.
set -euo pipefail

SRC="$(cd "$(dirname "$0")" && pwd)"
say() { printf '\n\033[1;33m▶ %s\033[0m\n' "$*"; }
warn() { printf '\033[1;33m%s\033[0m\n' "$*"; }

APP=/opt/grupo-nuwek-contenidos; SVC=grupo-nuwek-contenidos; PORT=3010

if [ "$(id -u)" != "0" ]; then echo "Ejecútalo como root (escribe: sudo bash instalar-servidor.sh)"; exit 1; fi
if ! command -v apt-get >/dev/null 2>&1; then
  echo "Este servidor no tiene Ubuntu/Debian. En el panel de RackNerd (SolusVM) reinstala con Ubuntu 24.04 y vuelve a intentarlo."; exit 1
fi

# Escribe o reemplaza una variable del .env sin tocar las demás
set_env() { # archivo clave valor
  local f="$1" k="$2" v="$3"
  touch "$f"
  if grep -q "^$k=" "$f"; then
    local tmp; tmp=$(mktemp); awk -v k="$k" -v v="$v" -F= 'BEGIN{OFS="="} $1==k{print k"="v; next} {print}' "$f" > "$tmp" && cat "$tmp" > "$f" && rm -f "$tmp"
  else
    printf '%s=%s\n' "$k" "$v" >> "$f"
  fi
}
get_env() { grep -E "^$2=" "$1" 2>/dev/null | tail -1 | cut -d= -f2- | tr -d '\r' || true; }

ask_name_pass() { # pregunta nombre y contraseña del panel
  local def="$1"
  read -r -p "  Nombre que verán los clientes [$def]: " NAME </dev/tty || true
  NAME=${NAME:-$def}
  while true; do
    read -r -s -p "  Contraseña para entrar a este panel (mínimo 8 caracteres): " P1 </dev/tty; echo
    read -r -s -p "  Repite la contraseña: " P2 </dev/tty; echo
    if [ "${#P1}" -lt 8 ]; then warn "  Muy corta, intenta otra vez."; continue; fi
    if [ "$P1" != "$P2" ]; then warn "  No coinciden, intenta otra vez."; continue; fi
    break
  done
}

say "1/7 Actualizando el servidor e instalando herramientas"
export DEBIAN_FRONTEND=noninteractive
apt-get update -y -qq
apt-get install -y -qq curl unzip ca-certificates ufw tzdata >/dev/null
timedatectl set-timezone America/Mexico_City 2>/dev/null || true

say "2/7 Instalando Node.js 22"
NODE_MAJOR=$(node -v 2>/dev/null | sed 's/v\([0-9]*\).*/\1/' || echo 0)
if [ "${NODE_MAJOR:-0}" -lt 20 ]; then
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash - >/dev/null
  apt-get install -y -qq nodejs >/dev/null
fi
node -v

# Memoria de respaldo (swap) para servidores de 1–3 GB: evita que se trabe al instalar o con videos grandes
if [ "$(swapon --show | wc -l)" = "0" ] && [ "$(free -m | awk '/Mem:/{print $2}')" -lt 4000 ]; then
  say "Creando 2 GB de memoria de respaldo (swap)"
  fallocate -l 2G /swapfile 2>/dev/null || dd if=/dev/zero of=/swapfile bs=1M count=2048 status=none
  chmod 600 /swapfile && mkswap /swapfile >/dev/null && swapon /swapfile
  grep -q '/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

say "3/7 Copiando el sistema a $APP"
systemctl stop "$SVC" 2>/dev/null || true
mkdir -p "$APP"
if [ -f "$SRC/server.js" ]; then
  tar -C "$SRC" --exclude=./data --exclude=./node_modules --exclude=./.env --exclude=./bin --exclude='./datos-nuwek*.zip' -cf - . | tar -C "$APP" -xf -
else
  ZIP=$(ls -t "$SRC"/grupo-nuwek-contenidos-*.zip 2>/dev/null | head -1 || true)
  [ -n "$ZIP" ] || { echo "No encontré el sistema. Sube grupo-nuwek-contenidos-vX.zip junto a este archivo."; exit 1; }
  rm -rf /tmp/nuwek-instalador && mkdir -p /tmp/nuwek-instalador && unzip -oq "$ZIP" -d /tmp/nuwek-instalador
  rm -rf /tmp/nuwek-instalador/grupo-nuwek-contenidos/data /tmp/nuwek-instalador/grupo-nuwek-contenidos/.env /tmp/nuwek-instalador/grupo-nuwek-contenidos/bin
  cp -R /tmp/nuwek-instalador/grupo-nuwek-contenidos/. "$APP/"
fi
rm -rf "${APP:?}/bin" # el túnel de Windows/Mac no sirve aquí: el sistema descarga solo el de Linux

if [ -f "$SRC/datos-nuwek.zip" ]; then
  say "Copiando tus datos (clientes, archivos, conexiones y .env)"
  rm -rf /tmp/nuwek-datos && mkdir -p /tmp/nuwek-datos && unzip -oq "$SRC/datos-nuwek.zip" -d /tmp/nuwek-datos
  D=$(find /tmp/nuwek-datos -maxdepth 3 -type d -name data | head -1 || true)
  E=$(find /tmp/nuwek-datos -maxdepth 3 -type f -name .env | head -1 || true)
  if [ -d "$APP/data" ] && [ -n "$D" ]; then # por si algo sale mal, guarda lo que había
    mkdir -p /root/respaldos && tar -C "$APP" -czf "/root/respaldos/grupo-nuwek-contenidos-antes-de-importar-$(date +%Y%m%d-%H%M).tar.gz" data
  fi
  [ -n "$D" ] && { rm -rf "$APP/data"; cp -R "$D" "$APP/data"; rm -f "$APP/data/server.pid" "$APP/data/servidor.log" "$APP/data/detener.flag"; echo "  ✓ carpeta data"; }
  [ -n "$E" ] && { cp "$E" "$APP/.env"; sed -i 's/\r$//' "$APP/.env"; echo "  ✓ archivo .env"; }
  rm -rf /tmp/nuwek-datos
  mv "$SRC/datos-nuwek.zip" "$SRC/datos-nuwek.ya-instalado-$(date +%Y%m%d-%H%M).zip" # para que una actualización futura no regrese datos viejos
fi

ENVF="$APP/.env"
[ -f "$ENVF" ] || cp "$APP/.env.example" "$ENVF"
set_env "$ENVF" PORT "$PORT"
set_env "$ENVF" DEMO_MODE false
[ -n "$(get_env "$ENVF" TUNNEL)" ] || set_env "$ENVF" TUNNEL quick
set_env "$ENVF" APP_TIMEZONE America/Mexico_City
if [ -z "$(get_env "$ENVF" APP_PASSWORD)" ] && ! grep -q '"APP_PASSWORD"' "$APP/data/settings.json" 2>/dev/null; then
  say "Datos de este panel"
  ask_name_pass "Grupo Nuwek"
  set_env "$ENVF" APP_NAME "$NAME"
  set_env "$ENVF" APP_PASSWORD "$P1"
  unset P1 P2
fi
chmod 600 "$ENVF"

say "4/7 Instalando dependencias (1–3 minutos)"
cd "$APP"
npm ci --omit=dev --no-audit --no-fund --loglevel=error
mkdir -p "$APP/data"

say "5/7 Dejando el sistema encendido siempre (se reinicia solo si falla o si se reinicia el servidor)"
cat > "/etc/systemd/system/$SVC.service" <<UNIT
[Unit]
Description=Grupo Nuwek - sistema de contenidos
After=network-online.target
Wants=network-online.target

[Service]
WorkingDirectory=$APP
ExecStart=$(command -v node) server.js
Restart=always
RestartSec=5
Environment=NODE_ENV=production
Environment=TZ=America/Mexico_City
LimitNOFILE=65536

[Install]
WantedBy=multi-user.target
UNIT
systemctl daemon-reload
systemctl enable --now "$SVC" >/dev/null

say "6/7 Respaldo automático diario de tus datos (se guardan los últimos 7 días en /root/respaldos)"
mkdir -p /root/respaldos
cat > /etc/cron.daily/respaldo-grupo-nuwek <<'CRON'
#!/bin/sh
mkdir -p /root/respaldos
d=/opt/grupo-nuwek-contenidos
[ -d "$d/data" ] || exit 0
tar -C "$d" -czf "/root/respaldos/grupo-nuwek-contenidos-$(date +%Y%m%d).tar.gz" data .env 2>/dev/null
find /root/respaldos -name 'grupo-nuwek-contenidos-2*.tar.gz' -mtime +7 -delete
CRON
chmod 755 /etc/cron.daily/respaldo-grupo-nuwek

# Comando corto para ver la dirección del panel
cat > /usr/local/bin/direccion-nuwek <<'DIR'
#!/bin/sh
u=$(journalctl -u grupo-nuwek-contenidos -n 400 --no-pager 2>/dev/null | grep 'Panel en internet' | grep -oE 'https://[^ ]+' | tail -1)
echo "Grupo Nuwek: ${u:-todavía no hay dirección (espera un minuto o revisa Ajustes → Internet y acceso)}"
DIR
chmod 755 /usr/local/bin/direccion-nuwek

say "7/7 Protegiendo el servidor (solo se abre SSH; el panel sale por el túnel seguro de Cloudflare)"
ufw allow OpenSSH >/dev/null
ufw --force enable >/dev/null

echo
echo "Esperando a que el sistema arranque…"
URL=""
for _ in $(seq 1 60); do
  sleep 2
  URL=$(journalctl -u "$SVC" --since "-4 min" --no-pager 2>/dev/null | grep 'Panel en internet' | grep -oE 'https://[^ ]+' | tail -1 || true)
  curl -fs -o /dev/null "http://localhost:$PORT/api/me" -m 2 && [ -n "$URL" ] && break
done

echo
printf '\033[1;32m✅ Grupo Nuwek quedó instalado y encendido.\033[0m\n'
if [ -n "$URL" ]; then
  echo "   Tu panel:  $URL"
else
  echo "   El sistema está encendido. Para ver tu dirección escribe:  direccion-nuwek"
fi
echo
echo "Comandos útiles:"
echo "   Ver la dirección del panel:      direccion-nuwek"
echo "   Ver si está encendido:           systemctl status $SVC"
echo "   Reiniciarlo:                     systemctl restart $SVC"
echo "   Ver mensajes:                    journalctl -u $SVC -f"
exit 0
