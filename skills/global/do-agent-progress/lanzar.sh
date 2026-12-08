#!/usr/bin/env bash
# Abre agent-progress en una ventana de terminal nueva.
# Uso: lanzar.sh [--herdr] <tareas.md>
#   Sin --herdr: ventana nueva; si el agente está en herdr, vigila su panel.
#   --herdr:     panel de herdr debajo del agente, sin aviso (herdr ya lo da) y sin cambiar el foco.
# No cierra los que se hubieran abierto antes.

set -euo pipefail

error() { printf '%s\n' "$*" >&2; exit 1; }

en_herdr=0
[ "${1:-}" != --herdr ] || { en_herdr=1; shift; }
[ $# = 1 ] && [ -f "$1" ] || error "Uso: lanzar.sh [--herdr] <tareas.md> (no existe: ${1:-})"
fichero="$(readlink -f "$1")"
export PATH="$PATH:$HOME/.local/bin"
app="$(command -v agent-progress)" || error "Falta agent-progress: ejecuta agent-kit-install.sh --solo-global"
a_mano="En una terminal: agent-progress $(printf '%q' "$fichero")"

if [ "$en_herdr" = 1 ]; then
    command -v herdr >/dev/null && [ -n "${HERDR_PANE_ID:-}" ] || error "Este agente no está en herdr. $a_mano"
    panel="$(herdr pane split "$HERDR_PANE_ID" --direction down --ratio 0.7 --cwd "$(dirname "$fichero")" --no-focus |
        python3 -c 'import json, sys; print(json.load(sys.stdin)["result"]["pane"]["pane_id"])')"
    herdr pane rename "$panel" agent-progress >/dev/null
    herdr pane run "$panel" "$(printf '%q ' "$app" "$fichero")" >/dev/null
    herdr pane wait-output "$panel" --match 'q para salir' --timeout 10000 >/dev/null 2>&1 || {
        herdr pane read "$panel" >&2 || true
        error "agent-progress no ha arrancado en el panel $panel"
    }
    echo "agent-progress abierto en el panel $panel de herdr: $fichero"
    exit 0
fi

command -v x-terminal-emulator >/dev/null && [ -n "${DISPLAY:-}${WAYLAND_DISPLAY:-}" ] ||
    error "No puedo abrir una ventana de terminal. $a_mano"

# La ventana puede no heredar este entorno (hay terminales que usan un proceso ya abierto):
# lo que necesita para hablar con herdr se le pasa en la orden.
orden=("$app")
vigila=""
if [ -n "${HERDR_PANE_ID:-}" ]; then
    entorno=()
    [ -z "${HERDR_SOCKET_PATH:-}" ] || entorno+=("HERDR_SOCKET_PATH=$HERDR_SOCKET_PATH")
    [ -z "${HERDR_BIN_PATH:-}" ] || entorno+=("HERDR_BIN_PATH=$HERDR_BIN_PATH")
    orden=(env "${entorno[@]}" "$app" --panel "$HERDR_PANE_ID")
    vigila=", vigilando a $HERDR_PANE_ID"
fi
orden+=("$fichero")

procesos() { pgrep -f -- 'progreso\.py' | sort || true; }
antes="$(procesos)"
setsid -f x-terminal-emulator -T agent-progress -e "${orden[@]}" </dev/null >/dev/null 2>&1

# Ha arrancado si aparece un proceso nuevo y sigue vivo un momento después.
for _ in 1 2 3 4 5 6 7 8 9 10; do
    sleep 0.5
    nuevo="$(comm -13 <(printf '%s\n' "$antes") <(procesos) | head -n1)"
    [ -z "$nuevo" ] || break
done
[ -n "${nuevo:-}" ] && sleep 1 && kill -0 "$nuevo" 2>/dev/null ||
    error "agent-progress no ha arrancado en la ventana nueva. $a_mano"
echo "agent-progress abierto en una ventana nueva$vigila: $fichero"
