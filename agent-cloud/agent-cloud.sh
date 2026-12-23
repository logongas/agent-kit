#!/usr/bin/env bash
# agent-cloud.sh -- pide a un agente en GitHub Actions un cambio en la rama actual del proyecto,
# creando el issue que lo lanza. Ver `agent-cloud.sh --help`. La implementación está en lib/orden.sh.
# shellcheck source-path=SCRIPTDIR
set -euo pipefail

root="$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")"
# shellcheck source=lib/orden.sh
source "$root/lib/orden.sh"

ayuda() {
    cat <<'TXT'
Uso: agent-cloud.sh [--agent claude|opencode] [--model MODELO] [--] "PROMPT"

Crea en GitHub el issue que pone a un agente a trabajar en la rama actual, escribe su URL y
termina: el progreso se ve en el issue. Se lanza desde la carpeta del proyecto. La rama tiene que
estar en origin y sin commits por subir; los cambios sin commitear no le llegan al agente.

  --agent AGENTE   claude (por defecto) u opencode.
  --model MODELO   Con claude, vacío es sonnet. Con opencode es obligatorio: proveedor/modelo.
  --               Lo que sigue es el prompt, aunque empiece por "-".
  -h, --help       Esta ayuda.

El prompt es un solo argumento: va entre comillas. En la rama principal de desarrollo o en la rama
por defecto pide confirmación, y sin terminal no sigue.

Códigos de salida: 0 issue creado, 1 fallo (no se ha podido crear el issue), 2 uso incorrecto.
TXT
}

main() {
    local agente=claude modelo="" prompt="" hay_prompt=0 opciones=1

    while (($#)); do
        if ((opciones)); then
            case $1 in
                -h | --help)
                    ayuda
                    return 0
                    ;;
                --agent)
                    (($# > 1)) || ac_uso "falta el valor de --agent"
                    agente=$2
                    shift 2
                    continue
                    ;;
                --agent=*)
                    agente=${1#*=}
                    shift
                    continue
                    ;;
                --model)
                    (($# > 1)) || ac_uso "falta el valor de --model"
                    modelo=$2
                    shift 2
                    continue
                    ;;
                --model=*)
                    modelo=${1#*=}
                    shift
                    continue
                    ;;
                --)
                    opciones=0
                    shift
                    continue
                    ;;
                -*)
                    # Sin repetir el argumento: puede ser un prompt que empieza por "-".
                    ac_uso "opción desconocida (si el prompt empieza por '-', ponle '--' delante)"
                    ;;
            esac
        fi
        ((!hay_prompt)) || ac_uso "sobran argumentos: el prompt es uno solo, entre comillas"
        prompt=$1
        hay_prompt=1
        shift
    done

    ac_comprobar_peticion "$agente" "$modelo" "$prompt"
    ac_comprobar_proyecto
    ac_comprobar_rama
    ac_confirmar_rama
    ac_crear_issue "$agente" "$modelo" "$prompt"
}

main "$@"
