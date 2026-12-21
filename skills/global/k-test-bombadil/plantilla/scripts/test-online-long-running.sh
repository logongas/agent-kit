#!/usr/bin/env bash
# Tests exploratorios con Bombadil (skill k-test-bombadil). Necesita la app arrancada: no la arranca.
# Da VUELTAS vueltas (10) de MINUTOS minutos (3); en cada una elige al azar una de las specs de SPECS (por defecto src/test/bombadil/spec*.ts) y lanza bombadil.sh.
# Ejemplo: SPECS=src/test/bombadil/spec-alumno.ts VUELTAS=1 MINUTOS=1 just test-online-long-running
# No para en la primera vuelta que falla: sigue hasta el final y sale con 1 si alguna tuvo violaciones. Log y traza de cada vuelta en .run/bombadil/.
set -euo pipefail
# shellcheck source=scripts/lib/comun.sh
source "$(dirname "$0")/lib/comun.sh"

vueltas=${VUELTAS:-10} minutos=${MINUTOS:-3}
if [ -n "${SPECS:-}" ]; then
    read -ra specs <<< "$SPECS"
else
    shopt -s nullglob
    specs=(src/test/bombadil/spec*.ts)
fi
[ "${#specs[@]}" -gt 0 ] || { echo "No hay specs de Bombadil (src/test/bombadil/spec*.ts)" >&2; exit 1; }
for spec in "${specs[@]}"; do [ -f "$spec" ] || { echo "SPECS: no existe «$spec»" >&2; exit 1; }; done
exigir_app_arrancada
mkdir -p .run/bombadil

fallidas=0
declare -A lanzadas
for ((vuelta = 1; vuelta <= vueltas; vuelta++)); do
    spec=${specs[RANDOM % ${#specs[@]}]}
    nombre=$(basename "$spec" .ts)
    echo "=== Vuelta $vuelta/$vueltas: $nombre (${minutos} min) ==="
    lanzadas[$nombre]=$(( ${lanzadas[$nombre]:-0} + 1 ))
    code=0
    "$(dirname "$0")/bombadil.sh" "$minutos" "$spec" "$(printf '.run/bombadil/vuelta-%02d-%s' "$vuelta" "$nombre")" || code=$?
    if [ "$code" -ne 0 ]; then
        echo "=== Vuelta $vuelta ($nombre): FALLÓ con código $code ===" >&2
        fallidas=$((fallidas + 1))
    fi
done

echo "=== Resumen: $vueltas vueltas, $fallidas con violaciones ==="
for nombre in "${!lanzadas[@]}"; do echo "  $nombre: ${lanzadas[$nombre]}"; done
[ "$fallidas" -eq 0 ]
