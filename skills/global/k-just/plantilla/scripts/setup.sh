#!/usr/bin/env bash
# Instala todo lo que necesita la app para compilar, arrancar y probarse, menos los runtimes (Java, Node...).
# Se puede repetir: lo que ya está no se toca. Si falta un runtime, falla y dice cuál.
set -euo pipefail
# shellcheck source=scripts/lib/comun.sh
source "$(dirname "$0")/lib/comun.sh"

sin_implementar
