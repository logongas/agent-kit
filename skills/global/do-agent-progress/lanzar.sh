#!/usr/bin/env bash
# Abre agent-progress en una ventana de terminal nueva.
# Uso: lanzar.sh [--herdr] <tareas.md> [argumentos de la app]
#   Los argumentos restantes se pasan a la app tal cual (--refresco 2, por ejemplo).
#   Sin --herdr: ventana nueva; si el agente está en herdr, vigila su panel.
#   --herdr:     panel de herdr debajo del agente, sin aviso (herdr ya lo da) y sin cambiar el foco.
# No cierra los que se hubieran abierto antes.

set -euo pipefail

error() { printf '%s\n' "$*" >&2; exit 1; }

en_herdr=0
[ "${1:-}" != --herdr ] || { en_herdr=1; shift; }
[ $# -ge 1 ] && [ -f "$1" ] || error "Uso: lanzar.sh [--herdr] <tareas.md> [argumentos de la app] (no existe: ${1:-})"
fichero="$(readlink -f "$1")"
shift
# herdr suele estar en ~/.local/bin, que el agente puede no tener en el PATH.
export PATH="$PATH:$HOME/.local/bin"
# La app vive en este skill (la carpeta real, por si lanzar.sh se llama por un enlace).
skill="$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")"
app="$skill/agent-progress/bin/agent-progress"
[ -x "$app" ] || error "No está la app de agent-progress: $app"
a_mano="En una terminal: $(printf '%q ' "$app" "$fichero" "$@")"

# Rich: la app lo necesita. Se usa el python del lanzador de la app (el venv si existe; si no, el
# primero de python3, python o py que arranque). Si no puede importar rich, se crea el venv.
datos="${XDG_DATA_HOME:-$HOME/.local/share}/agent-progress"
venv="$datos/venv"
python_sistema=""
for p in python3 python py; do
    if command -v "$p" >/dev/null 2>&1 && "$p" -c '' >/dev/null 2>&1; then
        python_sistema="$p"
        break
    fi
done
if [ -x "$venv/bin/python" ]; then python="$venv/bin/python"; else python="$python_sistema"; fi
[ -n "$python" ] || error "Falta python (se ha probado python3, python y py). Instálalo y vuelve a lanzar esto. $a_mano"
if ! "$python" -c 'import rich' >/dev/null 2>&1; then
    echo "Preparando Rich para agent-progress (solo la primera vez): $venv"
    # Para crear el venv no se usa el python del propio venv, que se borra al recrearlo.
    "${python_sistema:-$python}" -m venv --clear "$venv" >/dev/null &&
        "$venv/bin/python" -m pip install --quiet --disable-pip-version-check -r "$skill/agent-progress/requirements.txt" ||
        {
            rm -rf "$venv"
            error "No he podido preparar Rich para agent-progress: falta red (para instalar rich) o falta el módulo venv (en Debian y Ubuntu: apt install python3-venv). $a_mano"
        }
fi

if [ "$en_herdr" = 1 ]; then
    command -v herdr >/dev/null && [ -n "${HERDR_PANE_ID:-}" ] || error "Este agente no está en herdr. $a_mano"
    panel="$(herdr pane split "$HERDR_PANE_ID" --direction down --ratio 0.7 --cwd "$(dirname "$fichero")" --no-focus |
        "$python" -c 'import json, sys; print(json.load(sys.stdin)["result"]["pane"]["pane_id"])')"
    herdr pane rename "$panel" agent-progress >/dev/null
    herdr pane run "$panel" "$(printf '%q ' "$app" "$fichero" "$@")" >/dev/null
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
orden+=("$fichero" "$@")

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
