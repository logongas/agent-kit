#!/usr/bin/env bash
# agent-cloud.sh -- pide a un agente en GitHub Actions un cambio en el proyecto, en el issue y la rama
# del trabajo. Ver `agent-cloud.sh --help`. La implementación está en lib/orden.sh.
# shellcheck source-path=SCRIPTDIR
set -euo pipefail

root="$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")"
# shellcheck source=lib/orden.sh
source "$root/lib/orden.sh"

ayuda() {
    cat <<'TXT'
Uso: agent-cloud.sh [--agent claude|opencode] [--model MODELO] [--] "PROMPT"
     agent-cloud.sh --check

Pone a un agente a trabajar en GitHub, escribe la URL del issue y termina: el progreso se ve en el
issue. Se lanza desde la carpeta del proyecto, con todo commiteado y subido:

  - En la rama de un issue (issue_<número>_<título>) usa ese issue, que tiene que estar abierto, y esa
    rama. Se puede repetir: la petición anterior se reemplaza.
  - En la rama principal (ramaPrincipalDesarrollo de agents.config.json) crea el issue y su rama en
    origin, sin cambiar de rama en local. A la rama principal no se sube nada.
  - En otra rama no se puede.

  --agent AGENTE   claude (por defecto) u opencode.
  --model MODELO   Con claude, vacío es sonnet. Con opencode es obligatorio: proveedor/modelo.
  --               Lo que sigue es el prompt, aunque empiece por "-".
  --check          No lanza nada: solo dice si se puede usar en este proyecto y en esta rama, sin mirar
                   si está todo commiteado y subido. Va sola.
  -h, --help       Esta ayuda.

El prompt es un solo argumento: va entre comillas.

Códigos de salida: 0 lanzado (o se puede usar), 1 fallo (si algo ha quedado a medias, dice qué), 2 uso incorrecto.
TXT
}

main() {
    local agente=claude modelo="" prompt="" hay_prompt=0 opciones=1

    if [[ ${1:-} == --check ]]; then
        (($# == 1)) || ac_uso "--check va sola"
        ac_comprobar_proyecto
        ac_comprobar_rama
        echo "agent-cloud se puede usar en la rama $AC_RAMA"
        return 0
    fi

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
    ac_comprobar_subido
    ac_lanzar "$agente" "$modelo" "$prompt"
}

main "$@"
