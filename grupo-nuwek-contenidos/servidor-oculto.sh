#!/bin/bash
# Lo usa el inicio automático en Mac (launchd). Corre el panel sin ventana.
cd "$(dirname "$0")" || exit 1
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
mkdir -p data; rm -f data/detener.flag
[ -d node_modules ] || npm install >> data/servidor.log 2>&1
exec /usr/bin/caffeinate -s node server.js >> data/servidor.log 2>&1
