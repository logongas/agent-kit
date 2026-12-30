#!/usr/bin/env bash
# Tests del código por sí solo, rápidos: los bloques de menos de un minuto. Antes hay que lanzar just build.
set -euo pipefail
# shellcheck source=scripts/lib/comun.sh
source "$(dirname "$0")/lib/comun.sh"

back() { entrar_human_markdown back && pnpm test; }
front() { entrar_human_markdown front && pnpm exec ng test --watch=false; }

bloque "bin/tests" tests_python bin/tests
bloque "agent-progress/tests" tests_python agent-progress/tests
bloque "agent-cloud/tests" tests_python agent-cloud/tests
bloque "skills/global/do-plan" tests_python skills/global/do-plan -p 'test_*.py'
bloque "skills/global/do-plan-aplicar" tests_python skills/global/do-plan-aplicar
bloque "skills/global/do-test-reparar" tests_python skills/global/do-test-reparar
bloque "human-markdown/lib/back" back
bloque "human-markdown/lib/front" front
if command -v shellcheck >/dev/null; then
    bloque "shellcheck de agent-cloud" shellcheck agent-cloud/agent-cloud.sh agent-cloud/lib/*.sh
else
    echo "AVISO: shellcheck no está instalado: no se revisan los scripts de agent-cloud" >&2
fi

resumen_bloques
