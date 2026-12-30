#!/usr/bin/env bash
# Decide si el agente (Claude Code u OpenCode) ha acabado bien. Si no, falla mostrando solo el motivo
# del error, nunca la salida entera ni la conversación.
#
# Con OpenCode acaba bien si sale con 0, ha terminado algún paso y no ha dejado ningún evento "error".
#
# Variables de entorno (obligatorias salvo que se diga):
#   AGENTE             "claude" u "opencode". Opcional: vacía, "claude".
#   FICHERO_RESULTADO  Salida del agente: con Claude, el objeto JSON de "claude -p --output-format
#                      json"; con OpenCode, los JSON por línea de "opencode run --format json".
#   FICHERO_ERRORES    Su salida de error.
#   CODIGO_AGENTE      Su código de salida.
#   CORTADO            "true" si se le ha cortado al llegar al límite de tiempo, o no se ha llegado a
#                      lanzar por eso: entonces ha acabado mal. Opcional.

set -euo pipefail

: "${FICHERO_RESULTADO:?falta la variable FICHERO_RESULTADO}"
: "${FICHERO_ERRORES:?falta la variable FICHERO_ERRORES}"
: "${CODIGO_AGENTE:?falta la variable CODIGO_AGENTE}"

# El motivo se escribe en una sola línea, recortado y escapado, para que nada de su texto
# pueda interpretarse como una orden del workflow.
fallar() {
  local motivo
  motivo=$(printf '%s' "$1" | tr '\r\n' '  ')
  motivo=${motivo:0:500}
  printf '::error::%s\n' "${motivo//'%'/%25}"
  exit 1
}

[[ ${CORTADO:-} != true ]] || fallar "El agente se ha cortado al llegar al límite de 5 h 30 min."

sin_resultado() {
  local detalle
  detalle=$(tail -n 5 "$FICHERO_ERRORES" 2>/dev/null || true)
  fallar "$1 no ha dejado un resultado (código de salida $CODIGO_AGENTE). ${detalle:-Sin mensaje de error.}"
}

# Las líneas que no son un objeto JSON (una a medias, si lo han matado) no cuentan.
comprobar_opencode() {
  local eventos error
  eventos=$(jq -Rn '[inputs | fromjson? | objects] |
    { eventos: length,
      pasos: map(select(.type == "step_finish")) | length,
      # Del error, solo su tipo, su estado y su mensaje: la respuesta del proveedor se queda fuera.
      error: (map(select(.type == "error") | .error) | if length == 0 then null else
        (last | if type == "object" then
          [.type, (.status | if . == null then empty else "HTTP \(.)" end), .message]
          | map(select(. != null) | tostring) | join(" · ")
        else "error sin detalle" end) end) }' "$FICHERO_RESULTADO" 2>/dev/null) || sin_resultado OpenCode

  error=$(jq -r '.error // empty' <<<"$eventos")
  [[ -z $error ]] || fallar "OpenCode ha fallado: $error"
  jq -e '.eventos > 0' <<<"$eventos" >/dev/null || sin_resultado OpenCode
  [[ $CODIGO_AGENTE == 0 ]] || fallar "OpenCode ha terminado con el código de salida $CODIGO_AGENTE."
  jq -e '.pasos > 0' <<<"$eventos" >/dev/null || fallar "OpenCode no ha terminado ningún paso."

  echo "OpenCode ha acabado sin errores."
}

case ${AGENTE:-claude} in
  claude) ;;
  opencode)
    comprobar_opencode
    exit 0
    ;;
  *) fallar "El agente no es válido: tiene que ser claude u opencode." ;;
esac

# -s: el fichero tiene que ser exactamente un objeto de resultado.
if ! jq -es 'length == 1 and (.[0] | type == "object" and (.is_error | type == "boolean"))' \
  "$FICHERO_RESULTADO" >/dev/null 2>&1; then
  detalle=$(tail -n 5 "$FICHERO_ERRORES" 2>/dev/null || true)
  fallar "Claude no ha dejado un resultado (código de salida $CODIGO_AGENTE). ${detalle:-Sin mensaje de error.}"
fi

if jq -e '.is_error' "$FICHERO_RESULTADO" >/dev/null; then
  fallar "Claude ha fallado: $(jq -r '
    [.subtype, (.api_error_status | if . == null then empty else "HTTP \(.)" end), (.errors[]?), .result]
    | map(select(. != null and . != "success") | tostring) | join(" · ")' "$FICHERO_RESULTADO")"
fi

[[ $CODIGO_AGENTE == 0 ]] || fallar "Claude ha terminado con el código de salida $CODIGO_AGENTE."

echo "Claude ha acabado sin errores."
