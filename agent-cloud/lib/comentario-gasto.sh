#!/usr/bin/env bash
# Escribe en la salida estándar, en Markdown, el comentario de una ejecución: qué agente y qué modelo
# han trabajado, el gasto por modelo, cómo han acabado subir y comprobar, los enlaces y, si quedan tareas del plan sin hacer, que
# el issue se deja abierto por eso. Vale para el issue y para el resumen.
#
# El total de dinero es la suma de las filas de la tabla (ya redondeadas a 4 decimales, para que
# cuadre a la vista), no "total_cost_usd", que puede diferir. "total_cost_usd" solo se enseña si
# no hay desglose por modelo. Un dato que falta sale como "—" y no cuenta en el total.
# Los números los formatea jq: el separador decimal es el punto sea cual sea el locale.
#
# Variables de entorno (vacía o sin definir vale en todas menos en las GITHUB_*):
#   AGENTE              "claude" u "opencode". Vacía: "claude".
#   MODELO              El modelo pedido. Vacía o si no parece un modelo: no se dice.
#   FICHERO_GASTO       gasto.json de extraer-gasto.sh. Si no existe, no se conoce el gasto.
#   RESULTADO_SUBIR     needs.subir.result
#   SHA                 needs.subir.outputs.sha, el commit que ha quedado en la rama.
#   RESULTADO_COMPROBAR needs.comprobar.result
#   COMPILAR, TESTS, ARRANCAR, RESPONDE, E2E
#                       Salidas de comprobar (bien, mal o no ejecutado). Vacías: no ejecutado.
#   URL_E2E             needs.comprobar.outputs.url-artefacto-e2e. Solo se enlaza si es un artefacto
#                       de esta ejecución.
#   URL_PAGES           needs.pages.outputs.url, solo si pages ha publicado. Vacía: no se dice nada.
#   ESTADO_PLAN         needs.trabajar.outputs.estado-plan. Solo con "incompleto" se dice algo.
#   GITHUB_SERVER_URL, GITHUB_REPOSITORY, GITHUB_RUN_ID  Las pone GitHub. Obligatorias.

set -euo pipefail

: "${GITHUB_SERVER_URL:?falta la variable GITHUB_SERVER_URL}"
: "${GITHUB_REPOSITORY:?falta la variable GITHUB_REPOSITORY}"
: "${GITHUB_RUN_ID:?falta la variable GITHUB_RUN_ID}"

repositorio="$GITHUB_SERVER_URL/$GITHUB_REPOSITORY"

case ${AGENTE:-claude} in
  claude) nombre=Claude ;;
  opencode) nombre=OpenCode ;;
  *)
    echo "::error::El agente no es válido: tiene que ser claude u opencode." >&2
    exit 1
    ;;
esac

gasto() {
  # shellcheck disable=SC2016 # Las variables son de jq.
  local filtro='
    def numero: if type == "number" and . >= 0 then . else null end;
    def entero: if . == null then "—" else round | tostring end;
    # De diezmilésimas de dólar a texto.
    def dolares:
      if . == null then "—"
      else "\(. / 10000 | floor).\("000\(. % 10000)"[-4:]) $" end;
    def diezmilesimas: numero | if . == null then null else . * 10000 | round end;
    def suma: map(select(. != null)) | if length == 0 then null else add end;
    def fila($nombre): "| \($nombre) | \(.dinero | dolares) | \(.entrada | entero) | \(.salida | entero) | \(.leida | entero) | \(.escrita | entero) |";
    def duracion:
      if . == null then "desconocida"
      else (. / 1000 | round) as $s
        | [ (if $s >= 3600 then "\($s / 3600 | floor) h" else empty end),
            (if $s >= 60 then "\($s % 3600 / 60 | floor) min" else empty end),
            "\($s % 60) s" ] | join(" ")
      end;

    if length != 1 or (.[0] | type) != "object" then error("no es un resultado") else .[0] end
    | ([ .modelUsage | if type == "object" then to_entries[] else empty end
        | select(.value | type == "object")
        # El nombre va dentro de una tabla: fuera lo que la pueda romper.
        | { modelo: (.key | gsub("[^A-Za-z0-9.:@_/\\[\\]-]"; "")),
            dinero: (.value.costUSD | diezmilesimas),
            entrada: (.value.inputTokens | numero),
            salida: (.value.outputTokens | numero),
            leida: (.value.cacheReadInputTokens | numero),
            escrita: (.value.cacheCreationInputTokens | numero) } ]
      | sort_by([-(.dinero // -1), .modelo])) as $modelos
    | (if .is_error == true then "**\($agente) ha terminado con error.**", "" else empty end),
      (if ($modelos | length) > 0 then
         "| Modelo | Dinero | Entrada | Salida | Caché leída | Caché escrita |",
         "|--------|-------:|--------:|-------:|------------:|--------------:|",
         ($modelos[] | fila("`\(.modelo)`")),
         ({ dinero: ($modelos | map(.dinero) | suma),
            entrada: ($modelos | map(.entrada) | suma),
            salida: ($modelos | map(.salida) | suma),
            leida: ($modelos | map(.leida) | suma),
            escrita: ($modelos | map(.escrita) | suma) } | fila("**Total**")),
         (if any($modelos[]; any(.[]; . == null)) then
            "", "Faltan datos (—): el total no los cuenta." else empty end)
       else
         "No se conoce el gasto por modelo."
         + (.total_cost_usd | diezmilesimas
            | if . == null then "" else " Total que da \($agente): \(dolares)." end)
       end),
      (if .incompleto == true then
         "", "**Falta gasto:** no se ha podido sumar todo (el de los subagentes o el de algún modelo)."
       else empty end),
      "",
      "Turnos: \(.num_turns | numero | if . == null then "desconocidos" else entero end). Duración: \(.duration_ms | numero | duracion)."'

  local texto
  if [[ -f ${FICHERO_GASTO:-} ]] && texto=$(jq -ers --arg agente "$nombre" "$filtro" "$FICHERO_GASTO" 2>/dev/null); then
    printf '%s\n' "$texto"
  else
    echo "No se conoce el gasto: $nombre no ha dejado un resultado."
  fi
}

# El "result" de un job: success, failure, cancelled, skipped o vacío.
resultado_job() {
  case ${1:-} in
    success) echo "bien" ;;
    failure | cancelled) echo "mal" ;;
    *) echo "no ejecutado" ;;
  esac
}

fila_resultado() {
  case ${2:-} in
    bien | mal) printf '| %s | %s |\n' "$1" "$2" ;;
    *) printf '| %s | no ejecutado |\n' "$1" ;;
  esac
}

resultados() {
  echo "| Paso | Resultado |"
  echo "|------|-----------|"
  fila_resultado "Subir" "$(resultado_job "${RESULTADO_SUBIR:-}")"
  fila_resultado "Comprobar" "$(resultado_job "${RESULTADO_COMPROBAR:-}")"
  fila_resultado "Compilar" "${COMPILAR:-}"
  fila_resultado "Tests" "${TESTS:-}"
  fila_resultado "Arrancar" "${ARRANCAR:-}"
  fila_resultado "Responde" "${RESPONDE:-}"
  fila_resultado "Tests e2e" "${E2E:-}"
}

enlaces() {
  if [[ ${SHA:-} =~ ^[0-9a-f]{40}$ ]]; then
    echo "- Commit que ha quedado en la rama: [\`${SHA:0:7}\`]($repositorio/commit/$SHA)"
  else
    echo "- Commit que ha quedado en la rama: no se conoce"
  fi
  local ejecucion="$repositorio/actions/runs/$GITHUB_RUN_ID"
  echo "- [Ejecución]($ejecucion)"
  # El prefijo va entre comillas: se compara letra a letra, no como patrón.
  if [[ ${URL_E2E:-} == "$ejecucion/artifacts/"* && ${URL_E2E#"$ejecucion/artifacts/"} =~ ^[0-9]+$ ]]; then
    echo "- [Vídeos e informe de los tests e2e]($URL_E2E) (para descargarlo hay que haber entrado en GitHub)"
  else
    echo "- Vídeos e informe de los tests e2e: no hay"
  fi
  if [[ ${URL_PAGES:-} =~ ^https://[A-Za-z0-9._/-]+$ ]]; then
    echo "- [Informe y vídeos en la web]($URL_PAGES): la página es pública y enseña siempre la última ejecución publicada, no necesariamente esta"
  fi
}

# El modelo va dentro de un código en línea: solo si no puede romperlo.
quien() {
  local patron='^[A-Za-z0-9][]A-Za-z0-9._:@/[-]{0,99}$'
  if [[ ${MODELO:-} =~ $patron ]]; then
    echo "Agente: $nombre. Modelo pedido: \`$MODELO\`."
  else
    echo "Agente: $nombre."
  fi
}

echo "## Gasto de $nombre"
echo
quien
echo
gasto
echo
resultados
echo
enlaces
echo
if [[ ${ESTADO_PLAN:-} == incompleto ]]; then
  echo "**El issue se deja abierto: quedan tareas del plan sin hacer (en ❌ o pendientes).**"
  echo
fi
if [[ $nombre == Claude ]]; then
  echo "_El dinero es el precio de lista de la API, no lo que se paga con la suscripción._"
fi
