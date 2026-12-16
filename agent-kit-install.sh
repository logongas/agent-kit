#!/usr/bin/env bash
# Lanzador de agent-kit-install.py: busca un python que arranque y le pasa los argumentos.
# La carpeta real se saca con readlink -f, porque este script se lanza desde un enlace.
for p in python3 python py; do
    if command -v "$p" >/dev/null 2>&1 && "$p" -c '' >/dev/null 2>&1; then
        exec "$p" "$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")/lib/agent-kit-install.py" "$@"
    fi
done
echo "Falta python 3.8 o posterior (se ha probado python3, python y py)" >&2
exit 1
