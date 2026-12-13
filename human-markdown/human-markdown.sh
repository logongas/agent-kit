#!/usr/bin/env bash
# human-markdown.sh — lanzador del CLI de human-markdown (build, start y stop).
#
# Lo enlaza agent-kit-install.sh en ~/.local/bin. La app compilada está en el propio kit, en
# human-markdown/lib/app (está en git: la deja ahí lib/compilar-app).
#
#   human-markdown.sh build --spec <carpeta>/spec.json
#   human-markdown.sh start --spec <carpeta>/spec.json [--panel <panel de herdr>] [--port N] [--front <carpeta>]
#   human-markdown.sh stop  --spec <carpeta>/spec.json
#
# Para usar lo compilado en las carpetas de desarrollo (lib/back/dist y lib/back/public) en vez de lib/app/:
#   HUMAN_MARKDOWN_APP=<kit>/human-markdown/lib human-markdown.sh ...

set -euo pipefail

APP="${HUMAN_MARKDOWN_APP:-$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")/lib/app}"
CLI="$APP/back/dist/cli.js"

error() { printf 'human-markdown: %s\n' "$*" >&2; exit 1; }

command -v node >/dev/null || error "falta node (20 o posterior)."
[ -f "$CLI" ] || error "no está la app ($CLI). Haz git pull en el kit o compílala con human-markdown/lib/compilar-app."

exec node "$CLI" "$@"
