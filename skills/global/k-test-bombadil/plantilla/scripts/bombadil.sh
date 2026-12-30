#!/usr/bin/env bash
# Una exploración con Bombadil (npm: @antithesishq/bombadil). Solo la llama test-online-long-running.sh (no tiene receta de just).
# Uso: bombadil.sh <minutos> <spec.ts> <prefijo>. Para en la primera violación. Log en <prefijo>.log y traza en <prefijo>-trace.bin.
# Sale con el código de Bombadil: 0 bien (también al llegar al tiempo límite), 2 si hay alguna violación, 1 si hay otro error.
set -euo pipefail
# shellcheck source=scripts/lib/comun.sh
source "$(dirname "$0")/lib/comun.sh"

minutos=$1 spec=$2 prefijo=$3
# La URL de la app: la del front; si el proyecto no tiene front, cambiar por "$back_url".
url=$front_url

code=0
pnpm exec bombadil browser test --headless --exit-on-violation --time-limit "${minutos}m" \
    --output-path "$prefijo-trace.bin" --output-path-overwrite "$url" "$spec" > "$prefijo.log" 2>&1 || code=$?

# Solo los bloques de cada violación, sin los WARN.
grep -av WARN "$prefijo.log" | awk '/was violated/ {p=1} /^[0-9][0-9]:[0-9][0-9]\.[0-9]+ / || /^Test finished/ {p=0} p' || true
echo "Violaciones: $(grep -ac 'was violated' "$prefijo.log" || true) (log: $prefijo.log, traza: $prefijo-trace.bin)"
exit $code
