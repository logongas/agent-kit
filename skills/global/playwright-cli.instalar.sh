#!/usr/bin/env bash
# Requisito del skill playwright-cli: el comando playwright-cli (paquete npm @playwright/cli).
# Lo lanza agent-kit-install.sh cada vez que enlaza el skill: si ya está, no hace nada.
set -euo pipefail

command -v playwright-cli >/dev/null && exit 0

if ! command -v npm >/dev/null; then
    echo "⚠ playwright-cli no está instalado y no hay npm: instala Node.js y luego: npm install -g @playwright/cli@latest" >&2
    exit 1
fi
echo "  Instalando playwright-cli (npm install -g @playwright/cli@latest)…"
npm install -g @playwright/cli@latest
