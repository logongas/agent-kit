#!/usr/bin/env bash
# Apoyo de /do-test-reparar: guarda cómo está todo el repositorio antes de reparar, para poder deshacer una
# reparación sin perder los cambios sin commitear que ya hubiera. Se lanza desde cualquier carpeta del repositorio;
# las rutas de los ficheros son siempre desde su raíz.
#
#   copias.sh guardar <copia>                Guarda todos los ficheros (sin los que ignora git) en <copia>, una
#                                            carpeta que no existe, fuera del repositorio.
#   copias.sh cambios <copia>                Lo que ha cambiado desde entonces, una línea por fichero: M (cambiado),
#                                            D (borrado) o A (nuevo), un tabulador y la ruta. Deja en <copia>/antes/
#                                            cómo eran los M y los D.
#   copias.sh deshacer <copia> <fichero>...  Deja esos ficheros como estaban: restaura los M y los D y borra los A.
#
# La copia es un índice de git con sus propios objetos, los dos en <copia>: no toca el índice, la rama ni el .git.
set -euo pipefail

fallo() { echo "ERROR: $*" >&2; exit 1; }

[ $# -ge 2 ] || fallo "uso: copias.sh guardar|cambios <copia>, o copias.sh deshacer <copia> <fichero>..."
orden=$1
mkdir -p "$(dirname "$2")"
copia="$(cd "$(dirname "$2")" && pwd)/$(basename "$2")"
shift 2

raiz=$(git rev-parse --show-toplevel)
cd "$raiz"
indice=$(git rev-parse --path-format=absolute --git-path index)
objetos=$(git rev-parse --path-format=absolute --git-path objects)

# git, pero con el índice y los objetos de la copia
git_copia() {
    GIT_INDEX_FILE="$copia/indice" GIT_OBJECT_DIRECTORY="$copia/objetos" \
        GIT_ALTERNATE_OBJECT_DIRECTORIES="$objetos" git -c core.quotePath=false "$@"
}

if [ "$orden" != guardar ]; then
    [ -f "$copia/indice" ] || fallo "no hay ninguna copia en $copia"
fi

case "$orden" in
    guardar)
        [ ! -e "$copia" ] || fallo "ya existe $copia"
        case "$copia/" in "$raiz"/*) fallo "la copia tiene que estar fuera del repositorio" ;; esac
        mkdir -p "$copia/objetos"
        if [ -f "$indice" ]; then cp "$indice" "$copia/indice"; fi
        git_copia add -A
        ;;
    cambios)
        rm -rf "$copia/antes"
        git_copia diff --name-only --no-renames -z | git_copia checkout-index -z --stdin --prefix="$copia/antes/"
        git_copia diff --name-status --no-renames
        git_copia ls-files --others --exclude-standard | sed $'s/^/A\t/'
        ;;
    deshacer)
        [ $# -ge 1 ] || fallo "faltan los ficheros que hay que deshacer"
        for fichero in "$@"; do
            if git_copia ls-files --error-unmatch -- ":(literal)$fichero" >/dev/null 2>&1; then
                git_copia checkout-index -f -- "$fichero"
            elif [ -n "$(git_copia ls-files --others --exclude-standard -- ":(literal)$fichero")" ]; then
                rm -f -- "$fichero"
            else
                fallo "$fichero no estaba en la copia ni es nuevo: no se toca"
            fi
        done
        ;;
    *) fallo "orden desconocida: $orden" ;;
esac
