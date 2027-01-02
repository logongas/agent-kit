# shellcheck shell=bash
# Código común de los scripts que lanza el justfile. Se carga con `source`, no se ejecuta.

# Para las recetas que necesitan una aplicación (start, stop, reset-database-develop y las test-online-*): el kit no tiene ninguna.
# Acaba bien, para que el kit siga el mismo camino que los demás proyectos.
sin_aplicacion() {
    echo "$(basename "$0" .sh): agent-kit no tiene ninguna aplicación, no hay nada que hacer"
    exit 0
}

# Para los scripts que aún no tienen código: falla, para que una receta vacía nunca parezca que pasa.
sin_implementar() {
    echo "ERROR: $(basename "$0") no está implementado" >&2
    exit 1
}

# Lanza un bloque de una receta de test y sigue aunque falle: `bloque <nombre> <orden> [argumentos]`.
# La orden puede ser una función. Al final de la receta va `resumen_bloques`.
bloques_fallidos=()
bloque() {
    local nombre="$1" inicio=$SECONDS codigo
    shift
    echo "=== $nombre"
    # Fuera de un `if` o un `||`, para que el `set -e` siga valiendo dentro de la función.
    set +e
    (set -e; "$@")
    codigo=$?
    set -e
    if [ "$codigo" -eq 0 ]; then
        echo "=== $nombre: bien ($((SECONDS - inicio)) s)"
    else
        echo "=== $nombre: FALLA ($((SECONDS - inicio)) s)"
        bloques_fallidos+=("$nombre")
    fi
}

# Dice qué bloques han fallado y sale con error si hay alguno.
resumen_bloques() {
    if [ "${#bloques_fallidos[@]}" -eq 0 ]; then
        echo "$(basename "$0" .sh): todo bien"
        return 0
    fi
    echo "ERROR: $(basename "$0" .sh): han fallado:" >&2
    printf '  - %s\n' "${bloques_fallidos[@]}" >&2
    exit 1
}

# Tests de Python de una carpeta: `tests_python <carpeta> [opciones de discover]`.
tests_python() {
    python3 -B -m unittest discover -s "$@"
}

# Entra en una parte de human-markdown (back o front). Las dependencias las instala setup.sh.
entrar_human_markdown() {
    cd "human-markdown/lib/$1"
    if [ ! -d node_modules ]; then
        echo "ERROR: faltan las dependencias de human-markdown/lib/$1: lanza antes just setup" >&2
        return 1
    fi
}

# Entra en human-code/lib. Las dependencias las instala setup.sh.
entrar_human_code() {
    cd human-code/lib
    if [ ! -d node_modules ]; then
        echo "ERROR: faltan las dependencias de human-code/lib: lanza antes just setup" >&2
        return 1
    fi
}

# Entra en la app de human-code, que tiene sus propias dependencias. Las instala setup.sh.
entrar_app_human_code() {
    cd human-code/lib/app
    if [ ! -d node_modules ]; then
        echo "ERROR: faltan las dependencias de human-code/lib/app: lanza antes just setup" >&2
        return 1
    fi
}
