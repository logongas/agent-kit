#!/usr/bin/env bash
# Lanzador de agent-sandbox: busca un python 3.10 o posterior y lanza el paquete agent_sandbox.
# La carpeta real se saca con readlink -f, porque este script se lanza desde un enlace.
set -euo pipefail

raiz="$(dirname "$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")")"

for p in python3 python; do
    if command -v "$p" >/dev/null 2>&1 \
        && "$p" -c 'import sys; sys.exit(0 if sys.version_info >= (3, 10) else 1)' >/dev/null 2>&1; then
        export PYTHONPATH="$raiz${PYTHONPATH:+:$PYTHONPATH}"
        exec "$p" -m agent_sandbox "$@"
    fi
done

echo "agent-sandbox necesita python 3.10 o posterior (se ha probado python3 y python)" >&2
exit 5
