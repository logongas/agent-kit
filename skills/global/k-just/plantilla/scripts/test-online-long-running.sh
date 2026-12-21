#!/usr/bin/env bash
# Tests exploratorios, sin guion, que pueden durar horas. Necesita la app arrancada: no la arranca.
# Se implementa con Bombadil: este script se sustituye por el de la plantilla del skill k-test-bombadil.
set -euo pipefail
# shellcheck source=scripts/lib/comun.sh
source "$(dirname "$0")/lib/comun.sh"

exigir_app_arrancada
sin_implementar
