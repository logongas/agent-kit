#!/usr/bin/env bash
# Tests de integración de agent-sandbox, con sbx y los agentes de verdad. Gastan de la suscripción.
set -euo pipefail
# shellcheck source=scripts/lib/comun.sh
source "$(dirname "$0")/lib/comun.sh"

echo "AVISO: estos tests gastan de la suscripción de Claude y necesitan sbx preparado (agent-sandbox.sh setup)"
if ! command -v sbx >/dev/null; then
    echo "ERROR: sbx no está instalado" >&2
    exit 1
fi

export AGENT_SANDBOX_IT=1
bloque "agent-sandbox/tests/it" tests_python agent-sandbox/tests/it

resumen_bloques
