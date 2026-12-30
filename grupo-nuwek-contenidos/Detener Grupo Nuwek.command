#!/bin/bash
cd "$(dirname "$0")" || exit 1
mkdir -p data; touch data/detener.flag
launchctl bootout "gui/$(id -u)/com.gruponuwek.panel" 2>/dev/null
[ -f data/server.pid ] && kill "$(cat data/server.pid)" 2>/dev/null
echo "Grupo Nuwek se detuvo. (Si tienes el inicio automático, volverá a encender la próxima vez que entres a tu Mac.)"
sleep 3
