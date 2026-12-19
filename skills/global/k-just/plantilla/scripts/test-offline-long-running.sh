#!/usr/bin/env bash
# Tests del código por sí solo, que pueden durar horas (propiedades...). No necesita la app arrancada.
set -euo pipefail
# shellcheck source=scripts/lib/comun.sh
source "$(dirname "$0")/lib/comun.sh"

sin_implementar
