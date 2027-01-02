#!/usr/bin/env bash
# Instala lo que necesita el kit para compilarse y probarse: pnpm, si falta, y las dependencias del back y del front de human-markdown
# y las de human-code y su app, con el Chromium de sus tests de navegador.
# No instala Node ni Python. Se puede repetir: solo instala lo que falta o está anticuado.
set -euo pipefail

if ! command -v npm >/dev/null; then
    echo "ERROR: falta Node (con npm): instálalo y vuelve a lanzar setup" >&2
    exit 1
fi

# pnpm viene de npm, que está en cualquier Node (corepack ya no). La versión exacta la pone cada package.json.
if ! command -v pnpm >/dev/null; then
    npm install -g pnpm@12 || { echo "ERROR: no se ha podido instalar pnpm: instálalo (https://pnpm.io) y vuelve a lanzar setup" >&2; exit 1; }
fi

human-markdown/lib/instalar-dependencias
(cd human-code/lib && pnpm install --frozen-lockfile && pnpm exec playwright install chromium --only-shell)
(cd human-code/lib/app && pnpm install --frozen-lockfile)
