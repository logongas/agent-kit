#!/usr/bin/env bash
# Hook PreToolUse de /do-plan: elige python y lanza guardia.py con el JSON de stdin.
# Si no hay python no puede comprobar nada y bloquea (código 2): un hook que falla con otro
# código deja pasar la herramienta, y /do-plan dejaría de ser de solo lectura sin avisar.
py="$(for p in python3 python py; do "$p" -c '' >/dev/null 2>&1 && { echo "$p"; break; }; done)"
if [ -z "$py" ]; then
    echo "do-plan: falta python, se bloquea por seguridad" >&2
    exit 2
fi
exec "$py" "$(dirname "$0")/guardia.py"
