#!/usr/bin/env bash
# Requisito de los agentes playwright-test-*: el servidor MCP playwright-test,
# configurado una vez para el usuario (~/.claude.json) y no en cada proyecto.
# Usa el Playwright del node_modules de cada proyecto: donde no lo hay, el servidor
# no arranca (Claude Code lo marca como fallido) y los agentes no tienen sus herramientas.
# Lo lanza agent-kit-install.sh cada vez que enlaza los agentes: si ya está, no hace nada.
# Los playwright-test-*.instalar.sh son enlaces a este script.
set -euo pipefail

CONFIG="$HOME/.claude.json"
if command -v jq >/dev/null && [ -f "$CONFIG" ]; then
    jq -e '.mcpServers["playwright-test"]' "$CONFIG" >/dev/null && exit 0
elif command -v claude >/dev/null; then
    # Desde $HOME, para no ver el .mcp.json del proyecto en el que se lance
    (cd "$HOME" && claude mcp get playwright-test 2>/dev/null | grep -q 'User config') && exit 0
fi

if ! command -v claude >/dev/null; then
    echo "⚠ No está el comando claude para configurar el servidor MCP playwright-test. Cuando lo tengas: claude mcp add -s user playwright-test -- npx playwright run-test-mcp-server" >&2
    exit 1
fi
echo "  Configurando el servidor MCP playwright-test para el usuario (claude mcp add -s user)…"
(cd "$HOME" && claude mcp add -s user playwright-test -- npx playwright run-test-mcp-server)
