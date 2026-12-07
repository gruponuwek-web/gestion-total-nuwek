#!/usr/bin/env bash
# Pruebas automáticas de la función mcp-admin con una base FALSA (no toca la base real).
# Requiere Deno 2 (https://deno.com). Uso: bash supabase/functions/mcp-admin/pruebas/correr-pruebas.sh
set -u
cd "$(dirname "$0")"
ENV="SUPABASE_URL=http://localhost:8001 SUPABASE_SERVICE_ROLE_KEY=SRV MCP_SECRET=una-frase-larga-de-prueba-123456 MCP_BASE_URL=http://localhost:8000/mcp-admin"
fallas=0
M=""; F=""
trap 'kill $M $F 2>/dev/null' EXIT
base(){ [ -n "$M" ] && { kill $M; wait $M 2>/dev/null; }; env "$@" deno run -A mock.ts >/dev/null 2>&1 & M=$!; }
funcion(){ [ -n "$F" ] && { kill $F; wait $F 2>/dev/null; }; env $ENV "$@" deno run -A ../index.ts >/dev/null 2>&1 & F=$!; sleep 4; }
base MOCK_PERFILES=0
# 1) Página de entrada servida por la propia función (sin MCP_LOGIN_URL)
funcion; deno run -A test.ts || fallas=1
# 2) Página de entrada publicada en el portal (con MCP_LOGIN_URL)
funcion MCP_LOGIN_URL=http://localhost:9000/conectar-claude.html; echo; deno run -A test-pagina.ts || fallas=1
# 3) Acceso a una persona concreta (MCP_PERSONAS), por nombre
funcion MCP_PERSONAS=Michell; echo; deno run -A test-personas.ts || fallas=1
# 4) Perfiles en la tabla mcp_accesos (base nueva con datos de perfiles)
base MOCK_PERFILES=1; funcion; echo; deno run -A test-perfiles.ts || fallas=1
# 5) Project manager con MCP_PM_ALCANCE=todos
funcion MCP_PM_ALCANCE=todos; echo; ALCANCE=todos deno run -A test-perfiles.ts || fallas=1
exit $fallas
