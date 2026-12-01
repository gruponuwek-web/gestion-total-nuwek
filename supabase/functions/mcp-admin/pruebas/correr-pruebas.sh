#!/usr/bin/env bash
# Pruebas automáticas de la función mcp-admin con una base FALSA (no toca la base real).
# Requiere Deno 2 (https://deno.com). Uso: bash supabase/functions/mcp-admin/pruebas/correr-pruebas.sh
set -u
cd "$(dirname "$0")"
ENV="SUPABASE_URL=http://localhost:8001 SUPABASE_SERVICE_ROLE_KEY=SRV MCP_SECRET=una-frase-larga-de-prueba-123456 MCP_BASE_URL=http://localhost:8000/mcp-admin"
fallas=0
deno run -A mock.ts >/dev/null 2>&1 & M=$!
trap 'kill $M ${F:-} 2>/dev/null' EXIT
# 1) Página de entrada servida por la propia función (sin MCP_LOGIN_URL)
env $ENV deno run -A ../index.ts >/dev/null 2>&1 & F=$!; sleep 4
deno run -A test.ts || fallas=1
kill $F; wait $F 2>/dev/null
# 2) Página de entrada publicada en el portal (con MCP_LOGIN_URL)
env $ENV MCP_LOGIN_URL=http://localhost:9000/conectar-claude.html deno run -A ../index.ts >/dev/null 2>&1 & F=$!; sleep 4
echo; deno run -A test-pagina.ts || fallas=1
kill $F; wait $F 2>/dev/null
# 3) Acceso a una persona concreta (MCP_PERSONAS), por nombre
env $ENV MCP_PERSONAS=Michell deno run -A ../index.ts >/dev/null 2>&1 & F=$!; sleep 4
echo; deno run -A test-personas.ts || fallas=1
exit $fallas
