#!/usr/bin/env bash
# Borra TODOS los datos de la base de datos y la deja como recién creada, solo si es la de desarrollo.
# exigir_bd_desarrollo va siempre antes de borrar, y no se quita ni se relaja para que la receta pase.
set -euo pipefail
# shellcheck source=scripts/lib/comun.sh
source "$(dirname "$0")/lib/comun.sh"

if puerto_ocupado "$back_port"; then
    echo "La app está arrancada: lanza antes stop" >&2
    exit 1
fi
exigir_bd_desarrollo
sin_implementar
