#!/usr/bin/env bash
# agent-progress — barras de progreso de las tareas de un plan, en una ventana nueva.
#
# Solo elige el python y lanza progreso.py (la app está en la carpeta lib/ de al lado de este script).
# Nunca instala nada: el venv con Rich (~/.local/share/agent-progress/venv) lo crea
# agent-kit-install.sh. Python: el del venv si existe; si no, el primero de python3, python o py
# que pueda importar rich; si ninguno, error.
#
#   agent-progress.sh [--refresco SEGUNDOS] [--panel ID | --sin-herdr] [--en-esta-terminal] <plan>/tareas.md

set -euo pipefail

APP="$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")/lib"
VENV="${XDG_DATA_HOME:-$HOME/.local/share}/agent-progress/venv"

error() { printf 'agent-progress: %s\n' "$*" >&2; exit 1; }

[ -f "$APP/progreso.py" ] || error "no está la app ($APP/progreso.py)."

PYTHON=""
if [ -x "$VENV/bin/python" ]; then
    PYTHON="$VENV/bin/python"
elif [ -x "$VENV/Scripts/python.exe" ]; then
    # Git Bash en Windows
    PYTHON="$VENV/Scripts/python.exe"
else
    for p in python3 python py; do
        if command -v "$p" >/dev/null 2>&1 && "$p" -c 'import rich' >/dev/null 2>&1; then
            PYTHON="$p"
            break
        fi
    done
    [ -n "$PYTHON" ] || error "falta Rich: lanza agent-kit-install.sh"
fi

exec "$PYTHON" -B "$APP/progreso.py" "$@"
