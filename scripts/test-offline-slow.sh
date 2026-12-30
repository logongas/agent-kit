#!/usr/bin/env bash
# Tests del código por sí solo, lentos: los bloques de más de un minuto y los e2e del back de human-markdown.
# No llama a github/tests/e2e.sh ni a git-manager/tests/e2e.sh: necesitan GitHub y, sin sus variables, acaban
# bien sin probar nada.
set -euo pipefail
# shellcheck source=scripts/lib/comun.sh
source "$(dirname "$0")/lib/comun.sh"

back_e2e() { entrar_human_markdown back && pnpm run build && pnpm run test:e2e; }

bloque "github/tests" tests_python github/tests
bloque "git-manager/tests" tests_python git-manager/tests
bloque "agent-sandbox/tests" tests_python agent-sandbox/tests
bloque "e2e de human-markdown/lib/back" back_e2e

resumen_bloques
