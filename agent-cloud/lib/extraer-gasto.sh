#!/usr/bin/env bash
# Saca de lo que ha dejado el agente los números del gasto. El fichero que escribe se publica como
# artefacto, así que solo lleva números, booleanos y los nombres de los modelos. Nunca "result" ni
# ningún otro texto. Si no hay un resultado del agente, no crea el fichero y acaba bien: del error
# se ocupa resultado-agente.sh. Se lanza una vez por agente: el que hace el trabajo y el que repara los tests.
#
# El fichero tiene la misma forma con los dos agentes:
#   {"total_cost_usd", "num_turns", "duration_ms", "is_error",
#    "modelUsage": {"<modelo>": {"costUSD", "inputTokens", "outputTokens",
#                                "cacheReadInputTokens", "cacheCreationInputTokens"}}}
# y con OpenCode además "incompleto": true si falta gasto por sumar.
#
# La salida de "opencode run" no lleva los pasos de los subagentes, que son sesiones aparte: el gasto
# se suma de las sesiones que guarda OpenCode (las de la salida y sus descendientes), así que hay que
# lanzarlo en la misma máquina y con el mismo HOME que el agente, con "opencode" en el PATH. Si no
# se pueden leer, se suman solo los pasos de la salida y se marca "incompleto".
# Con OpenCode, "outputTokens" incluye los de razonamiento, como con Claude.
#
# Variables de entorno (obligatorias salvo que se diga):
#   AGENTE             "claude" u "opencode". Opcional: vacía, "claude".
#   MODELO             Solo con OpenCode, y opcional: el modelo pedido, para poner nombre al gasto
#                      cuando no se pueden leer las sesiones.
#   FICHERO_RESULTADO  Salida del agente (ver resultado-agente.sh).
#   FICHERO_GASTO      Fichero que se crea.
#   GITHUB_OUTPUT      Fichero de salidas del paso: se le añade "hay-gasto=true|false".

set -euo pipefail

: "${FICHERO_RESULTADO:?falta la variable FICHERO_RESULTADO}"
: "${FICHERO_GASTO:?falta la variable FICHERO_GASTO}"
: "${GITHUB_OUTPUT:?falta la variable GITHUB_OUTPUT}"

# Patrón de "proveedor/modelo" de OpenCode: el mismo que acepta leer-peticion.sh.
patron_opencode='\A(?=.{1,100}\z)[A-Za-z0-9][A-Za-z0-9._:-]*(/[A-Za-z0-9@][A-Za-z0-9._:@-]*)+\z'

# Deja en el fichero $1, una por línea, todas las sesiones que guarda OpenCode. La lista va por
# páginas: se sigue el cursor hasta una página vacía. Los parámetros van en la ruta, porque con
# "--param" no hace caso.
leer_sesiones() {
  local destino=$1 ruta='/api/session?limit=100' pagina cursor
  for ((pagina = 0; pagina < 500; pagina++)); do
    # Desde una carpeta vacía, para que no cargue la configuración de ningún proyecto.
    (cd "$temporal" && timeout 120 opencode api --standalone GET "$ruta") \
      </dev/null >"$temporal/pagina.json" 2>/dev/null || return 1
    jq -e '.data | type == "array"' "$temporal/pagina.json" >/dev/null 2>&1 || return 1
    jq -e '.data | length > 0' "$temporal/pagina.json" >/dev/null || return 0
    jq -c '.data[] | objects' "$temporal/pagina.json" >>"$destino" || return 1
    cursor=$(jq -r '.cursor.next // empty' "$temporal/pagina.json") || return 1
    [[ -n $cursor ]] || return 0
    [[ $cursor =~ ^[A-Za-z0-9+/=_-]+$ ]] || return 1
    ruta="/api/session?cursor=$cursor"
  done
  return 1
}

gasto_opencode() {
  temporal=$(mktemp -d) || return 1
  # shellcheck disable=SC2064 # La carpeta, la de ahora.
  trap "rm -rf -- '$temporal'" EXIT

  jq -cn '[inputs | fromjson? | objects]' -R "$FICHERO_RESULTADO" >"$temporal/eventos.json" || return 1
  # Sin ninguna sesión (por ejemplo, con un modelo mal escrito) no hay gasto que apuntar.
  jq -e 'any(.[]; .sessionID | type == "string" and startswith("ses_"))' \
    "$temporal/eventos.json" >/dev/null || return 1

  : >"$temporal/sesiones.jsonl"
  leer_sesiones "$temporal/sesiones.jsonl" || : >"$temporal/sesiones.jsonl"

  # shellcheck disable=SC2016 # Las variables son de jq.
  jq -e --slurpfile sesiones "$temporal/sesiones.jsonl" --arg modelo "${MODELO:-}" \
    --arg patron "$patron_opencode" '
    def n: if type == "number" then . else 0 end;
    def suma(f): map(f | n) | add // 0;
    def uso: {costUSD: suma(.cost), inputTokens: suma(.tokens.input),
              outputTokens: (suma(.tokens.output) + suma(.tokens.reasoning)),
              cacheReadInputTokens: suma(.tokens.cache.read),
              cacheCreationInputTokens: suma(.tokens.cache.write)};
    def nombre: "\(.model.providerID? // "")/\(.model.id? // "")";
    def valido: (.model | type) == "object" and (nombre | test($patron));
    def con_gasto: uso | any(.[]; . > 0);

    . as $eventos
    | ($eventos | map(select(.type == "step_finish") | .part | objects)) as $pasos
    | ($eventos | map(.sessionID | strings | select(startswith("ses_"))) | unique) as $principales
    | ($sesiones | unique_by(.id)) as $todas
    # Las de la salida y sus descendientes, en cualquier nivel.
    | def descendientes($ids):
        ([$todas[] | select(.parentID as $padre | $ids | index([$padre])) | .id] - $ids) as $nuevas
        | if $nuevas == [] then $ids else descendientes($ids + $nuevas) end;
      ($principales - ($todas | map(.id)) == []) as $leidas
    | (if $leidas then
         descendientes($principales) as $ids
         | [$todas[] | select(.id as $id | $ids | index([$id]))]
       else
         ($modelo | split("/")) as $partes
         | $pasos | map({cost, tokens, model: {providerID: $partes[0], id: ($partes[1:] | join("/"))}})
       end) as $mias
    | ($eventos | map(.timestamp | numbers)) as $horas
    | { total_cost_usd: ($mias | suma(.cost)),
        num_turns: ($pasos | length),
        duration_ms: (if $horas == [] then 0 else ($horas | max - min) end),
        is_error: (($pasos | length) == 0 or any($eventos[]; .type == "error")),
        modelUsage: ($mias | map(select(valido)) | group_by(nombre)
                     | map({key: (.[0] | nombre), value: uso}) | from_entries) }
      + if ($leidas | not) or any($mias[]; (valido | not) and ([.] | con_gasto))
        then {incompleto: true} else {} end' "$temporal/eventos.json"
}

gasto_claude() {
  # -s y la condición: el fichero tiene que ser exactamente un objeto de resultado, igual que en
# resultado-agente.sh. Lo que no tenga el tipo esperado se omite. El nombre de un modelo es la
# única cadena que sale, y por eso tiene que parecer un identificador de modelo.
# shellcheck disable=SC2016 # Las variables son de jq.
filtro='
  def numeros($campos):
    . as $origen
    | reduce $campos[] as $campo ({};
        if ($origen[$campo] | type) == "number" then .[$campo] = $origen[$campo] else . end);

  if length == 1 and (.[0] | type == "object" and (.is_error | type == "boolean")) then
    .[0]
    | numeros(["total_cost_usd", "num_turns", "duration_ms"])
      + {is_error}
      + if (.modelUsage | type) == "object" then
          {modelUsage: (.modelUsage
            | with_entries(select(
                (.key | test("\\Aclaude-[a-z0-9.:@\\[\\]-]{1,80}\\z")) and (.value | type) == "object"))
            | map_values(numeros(["costUSD", "inputTokens", "outputTokens",
                                  "cacheReadInputTokens", "cacheCreationInputTokens"])))}
        else {} end
  else empty end'

  jq -es "$filtro" "$FICHERO_RESULTADO"
}

case ${AGENTE:-claude} in
  claude) nombre=Claude gasto=gasto_claude ;;
  opencode) nombre=OpenCode gasto=gasto_opencode ;;
  *)
    echo "::error::El agente no es válido: tiene que ser claude u opencode."
    exit 1
    ;;
esac

# Los mensajes de jq se callan porque pueden citar el texto del JSON.
if "$gasto" >"$FICHERO_GASTO" 2>/dev/null; then
  echo "hay-gasto=true" >>"$GITHUB_OUTPUT"
  echo "Gasto apuntado."
else
  rm -f "$FICHERO_GASTO"
  echo "hay-gasto=false" >>"$GITHUB_OUTPUT"
  echo "$nombre no ha dejado un resultado: no se conoce el gasto."
fi
