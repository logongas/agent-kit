#!/usr/bin/env bash
# Lanza una receta de just y dice cómo ha acabado. Si no está implementada, se salta y acaba bien, con
# el mismo criterio que el skill do-test-reparar: no existe en el justfile, o falla y escribe la línea
# "ERROR: <receta>.sh no está implementado". Si la receta falla, el script también.
# Se ejecuta en la carpeta del proyecto.
#
# Uso: pasar-receta.sh <receta>
#
# Variables de entorno:
#   ARRANCAR       Solo con las recetas que necesitan la app: cómo ha acabado "start". Con "no implementada",
#                  que la receta diga que la app no está arrancada cuenta también como no implementada.
#   GITHUB_OUTPUT  La pone GitHub: se le añade "resultado=bien|mal|no implementada".

set -euo pipefail

receta=${1:?Uso: pasar-receta.sh <receta>}
: "${GITHUB_OUTPUT:?falta la variable GITHUB_OUTPUT}"

terminar() {
  echo "resultado=$1" >>"$GITHUB_OUTPUT"
  [[ $1 != "no implementada" ]] || echo "::notice::La receta $receta no está implementada: se salta."
  [[ $1 != mal ]] || exit 1
  exit 0
}

# Si el justfile tiene un error tampoco se encuentra la receta, pero eso sí es un fallo.
if ! just --show "$receta" >/dev/null 2>&1 && just --summary >/dev/null 2>&1; then
  terminar "no implementada"
fi

# A un fichero y no a un "tee": lo que "start" deja en segundo plano tendría abierta la tubería y no acabaría nunca.
log=$(mktemp)
tail -n +1 -f "$log" &
tail=$!
codigo=0
just "$receta" >"$log" 2>&1 </dev/null || codigo=$?
sleep 1 # Para que tail llegue al final.
kill "$tail"

((codigo != 0)) || terminar bien
if grep -qxF "ERROR: $receta.sh no está implementado" "$log"; then
  terminar "no implementada"
fi
if [[ ${ARRANCAR:-} == "no implementada" ]] && grep -q "La app no está arrancada" "$log"; then
  terminar "no implementada"
fi
terminar mal
