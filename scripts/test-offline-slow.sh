#!/usr/bin/env bash
# Tests del código por sí solo, lentos: los bloques de más de un minuto, los e2e del back de human-markdown
# y los de navegador de human-code.
# No llama a github/tests/e2e.sh ni a git-manager/tests/e2e.sh: necesitan GitHub y, sin sus variables, acaban
# bien sin probar nada.
set -euo pipefail
# shellcheck source=scripts/lib/comun.sh
source "$(dirname "$0")/lib/comun.sh"

back_e2e() { entrar_human_markdown back && pnpm run build && pnpm run test:e2e; }
navegador_human_code() {
    entrar_human_code
    local parte ficheros=()
    for parte in visualizador app; do
        ficheros+=("$parte"/tests/navegador/*.test.ts)
        # Sin ficheros, node --test acabaría bien sin probar nada.
        if [ ! -e "${ficheros[-1]}" ]; then
            echo "ERROR: no hay ningún test de navegador en human-code/lib/$parte" >&2
            return 1
        fi
    done
    node --test "${ficheros[@]}"
}

bloque "github/tests" tests_python github/tests
bloque "git-manager/tests" tests_python git-manager/tests
bloque "agent-sandbox/tests" tests_python agent-sandbox/tests
bloque "e2e de human-markdown/lib/back" back_e2e
bloque "navegador de human-code/lib" navegador_human_code

resumen_bloques
