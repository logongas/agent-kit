#!/usr/bin/env bash
# Comprueba que la app recién arrancada responde: todos los servicios que da "just info" están
# running, y la URL de la app (la de front o, si no hay, la de back) contesta con un código menor
# que 500. Un proyecto sin aplicación ("services" vacío) se da por bueno: no hay nada que comprobar.
# Se ejecuta en la carpeta del proyecto, después de "just start". No tiene argumentos ni
# variables de entorno.

set -euo pipefail

fallar() {
  echo "::error::$1"
  exit 1
}

info=$(just info)
printf '%s\n' "$info"
jq -e '.services | type == "object" and all(.[]; type == "object")' >/dev/null 2>&1 <<<"$info" ||
  fallar "just info no da los servicios en el formato esperado."

if jq -e '.services == {}' >/dev/null <<<"$info"; then
  echo "El proyecto no tiene ningún servicio: no hay nada que comprobar."
  exit 0
fi

fallo=0
parados=$(jq -r '.services | to_entries[] | select(.value.running != true) | .key' <<<"$info")
while IFS= read -r servicio; do
  [[ -n $servicio ]] || continue
  echo "::error::just info no da running en $servicio"
  fallo=1
done <<<"$parados"

url=$(jq -r '.services | (.front // .back).url // empty' <<<"$info")
[[ -n $url ]] || fallar "just info no da la URL de front ni la de back."
# Solo http y https: así tampoco puede pasar por una opción de curl.
[[ $url =~ ^https?:// ]] || fallar "La URL de la app no es http ni https: $url"

# Sin respuesta, curl falla y deja el código 000.
codigo=$(curl --silent --output /dev/null --max-time 30 --write-out '%{http_code}' "$url") || true
echo "$url: $codigo"
if ! [[ $codigo =~ ^[1-4][0-9][0-9]$ ]]; then
  echo "::error::$url no responde con un código menor que 500 (responde $codigo)"
  fallo=1
fi

exit "$fallo"
