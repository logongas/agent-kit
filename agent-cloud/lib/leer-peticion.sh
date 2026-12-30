#!/usr/bin/env bash
# Saca la rama, el agente, el modelo y el prompt del issue que ha lanzado el workflow, comprueba que
# son válidos y que la rama existe en el repositorio, y los deja para los siguientes pasos. Salen del
# texto del issue (.issue.body). La rama puede estar vacía: la elige después elegir-rama.sh.
# Si la petición la ha puesto agent-cloud.sh, está al final del texto entre dos líneas,
# "<!-- agent-cloud:inicio ID -->" y "<!-- agent-cloud:fin ID -->", y solo se lee lo de dentro. ID son 16
# cifras hexadecimales que no están en ningún otro sitio del texto: valen las marcas del último "fin", y
# cualquier otra, del prompt o del resto del issue, no cuenta. Se rechaza si hay marcas pero la última
# línea no es un "fin", o si su ID no está justo una vez en cada marca. Sin marcas se lee todo el texto.
# Los campos van tal como los deja el formulario: una línea "### Rama", su valor,
# "### Agente", su valor, "### Modelo", su valor, "### Prompt" y su valor. La rama es la del primer
# "### Rama" y el prompt, todo lo que hay tras el primer "### Prompt" posterior, aunque contenga otros
# títulos. "### Agente" y "### Modelo" solo cuentan entre esos dos y pueden faltar. Se quitan las
# líneas en blanco que rodean a cada valor, los finales de línea "\r\n" pasan a "\n" y un valor
# "_No response_" (campo sin rellenar) cuenta como vacío.
# El agente es "claude" (también si está vacío) u "opencode". El modelo vacío es "sonnet" con Claude;
# con OpenCode hay que escribirlo, como "proveedor/modelo". Con Claude no lleva "/".
# El texto de la petición nunca se evalúa, y ni el texto del issue ni el prompt se escriben en el log.
#
# Variables de entorno (obligatorias salvo que se diga; GitHub Actions ya define las tres primeras):
#   GITHUB_EVENT_PATH  JSON del evento.
#   GITHUB_OUTPUT      Fichero de salidas del paso: si la petición es válida se le añaden
#                      "rama=<rama>", "agente=<claude|opencode>" y "modelo=<modelo>". Solo la rama puede estar vacía.
#   GITHUB_REPOSITORY  Repositorio, como "propietario/nombre".
#   GH_TOKEN           Token con el que gh consulta la rama (basta "contents: read").
#                      En local se puede omitir si gh ya tiene la sesión iniciada.
#   FICHERO_PROMPT     Fichero en el que se escribe el prompt, sin añadir nada.
#   HAY_CLAVE_CLAUDE   Opcional: "false" si el secreto CLAUDE_CODE_OAUTH_TOKEN no tiene valor, y
#                      entonces se rechaza pedir Claude. Aquí no llega el secreto.
#   FICHERO_MOTIVO     Opcional: si la petición falla, se escribe en él el motivo, en una línea y
#                      apto para publicarlo como comentario: no repite nada de la petición (ni la
#                      rama, el agente o el modelo). Si acaba bien no se toca. Ante un fallo inesperado, o si falta una
#                      variable obligatoria, puede no existir: quien lo lea pone un motivo genérico.

set -euo pipefail

# $1: motivo, sin nada que venga de la petición. $2 (opcional): detalle, que solo va al log.
fallar() {
  if [[ -n ${FICHERO_MOTIVO:-} ]]; then
    printf '%s\n' "$1" >"$FICHERO_MOTIVO"
  fi
  printf 'Error: %s\n' "$1" >&2
  if [[ -n ${2:-} ]]; then
    printf 'Detalle: %s\n' "$2" >&2
  fi
  exit 1
}

: "${GITHUB_EVENT_PATH:?falta la variable GITHUB_EVENT_PATH}"
: "${GITHUB_OUTPUT:?falta la variable GITHUB_OUTPUT}"
: "${GITHUB_REPOSITORY:?falta la variable GITHUB_REPOSITORY}"
: "${FICHERO_PROMPT:?falta la variable FICHERO_PROMPT}"

jq -e 'type == "object"' "$GITHUB_EVENT_PATH" >/dev/null 2>&1 ||
  fallar "no se puede leer el evento: GITHUB_EVENT_PATH no es un fichero con un objeto JSON."

# La petición queda como {"rama": ..., "agente": ..., "modelo": ..., "prompt": ...}.
peticion=$(jq -c '
  def en_blanco: test("^\\s*$");
  # De una lista de líneas, el texto sin las líneas en blanco de los extremos.
  def valor:
    . as $lineas
    | [range(length) | select($lineas[.] | en_blanco | not)] as $llenas
    | (if $llenas == [] then "" else $lineas[$llenas[0]:$llenas[-1] + 1] | join("\n") end)
    | if . == "_No response_" then "" else . end;
  # De las líneas del issue, las de la petición; null si las marcas están mal.
  def entre_marcas:
    . as $lineas
    | (map(select(en_blanco | not)) | last // "") as $ultima
    | if $ultima | test("^<!-- agent-cloud:fin [0-9a-f]{16} -->$") then
        indices([$ultima]) as $fin
        | indices([$ultima | sub(":fin "; ":inicio ")]) as $inicio
        | if ($inicio | length) == 1 and ($fin | length) == 1 and $inicio[0] < $fin[0]
          then $lineas[$inicio[0] + 1:$fin[0]] else null end
      elif any(.[]; test("^\\s*<!--\\s*agent-cloud:(inicio|fin)\\b")) then null
      else . end;
  (.issue.body? // "" | tostring | split("\n") | map(sub("\r$"; "")) | entre_marcas) as $lineas
  # De las líneas que hay antes del prompt, los campos. Cada uno llega hasta el título siguiente;
  # un título repetido se queda dentro de un valor, que así no es válido.
  | def campos:
      . as $lineas
      | index(["### Agente"]) as $agente
      | index(["### Modelo"]) as $modelo
      | ([$agente, $modelo, ($lineas | length)] | map(select(. != null)) | sort) as $cortes
      | def campo($titulo):
          if $titulo == null then ""
          else $lineas[$titulo + 1:first($cortes[] | select(. > $titulo))] | valor end;
        {rama: ($lineas[:$cortes[0]] | valor), agente: campo($agente), modelo: campo($modelo)};
    if $lineas == null then {marcas_mal: true} else
    ($lineas | index(["### Rama"])) as $rama
  | if $rama == null then empty else
      $lineas[$rama + 1:]
      | index(["### Prompt"]) as $prompt
      | if $prompt == null then empty else
          (.[:$prompt] | campos) + {prompt: (.[$prompt + 1:] | valor)}
        end
    end
    end
' "$GITHUB_EVENT_PATH") || fallar "no se puede leer el texto del issue."
[[ $peticion != '{"marcas_mal":true}' ]] ||
  fallar "las marcas de la petición ('agent-cloud:inicio' y 'agent-cloud:fin') están mal o hay texto detrás de ellas. Vuelve a lanzar agent-cloud.sh desde la rama del issue, o bórralas."
[[ -n $peticion ]] ||
  fallar "el issue no tiene el formato del formulario: hacen falta una línea '### Rama' y después una línea '### Prompt'. Crea el issue con el formulario 'agent-cloud'."

jq -e '.prompt | test("\\S")' <<<"$peticion" >/dev/null ||
  fallar "falta el prompt (el campo 'Prompt' del issue) o está vacío."

# Se mira en jq porque $(...) quita los saltos de línea finales, y una rama con varias líneas
# podría colar otras salidas en GITHUB_OUTPUT.
jq -e '.rama | test("[[:cntrl:]]") | not' <<<"$peticion" >/dev/null ||
  fallar "el nombre de la rama no es válido: tiene saltos de línea u otros caracteres de control."
rama=$(jq -r '.rama' <<<"$peticion")

# --branch expande atajos como @{-1}: solo vale si devuelve exactamente lo que se le ha dado.
if [[ -n $rama ]] &&
  { ! normalizada=$(git check-ref-format --branch "$rama" 2>/dev/null) || [[ $normalizada != "$rama" ]]; }; then
  fallar "el nombre de la rama no es válido."
fi

# El agente, contra una lista cerrada; el modelo, contra un patrón que no le deja empezar por "-"
# (se pasará como argumento a una orden). Se miran en jq por lo mismo que la rama.
agente=$(jq -r '.agente | if . == "" then "claude" elif . == "claude" or . == "opencode" then .
  else "" end' <<<"$peticion")
[[ -n $agente ]] ||
  fallar "el agente no es válido: el campo 'Agente' del issue tiene que ser claude u opencode."

if [[ $agente == claude && ${HAY_CLAVE_CLAUDE:-} == false ]]; then
  fallar "falta el secreto CLAUDE_CODE_OAUTH_TOKEN, que hace falta para trabajar con Claude: créalo en el repositorio (claude setup-token y gh secret set CLAUDE_CODE_OAUTH_TOKEN) o pide opencode en el campo 'Agente' del issue."
fi

if jq -e '.modelo == ""' <<<"$peticion" >/dev/null; then
  [[ $agente == claude ]] ||
    fallar "falta el modelo: con OpenCode hay que escribirlo en el campo 'Modelo' del issue, como proveedor/modelo."
  modelo=sonnet
else
  if [[ $agente == claude ]]; then
    patron='\A[A-Za-z0-9][A-Za-z0-9._:@\[\]-]{0,99}\z'
    motivo="el modelo no es válido para Claude: escribe en el campo 'Modelo' del issue un nombre como sonnet u opus, o déjalo vacío."
  else
    patron='\A(?=.{1,100}\z)[A-Za-z0-9][A-Za-z0-9._:-]*(/[A-Za-z0-9@][A-Za-z0-9._:@-]*)+\z'
    motivo="el modelo no es válido para OpenCode: hay que escribirlo en el campo 'Modelo' del issue como proveedor/modelo."
  fi
  jq -e --arg patron "$patron" '.modelo | test($patron)' <<<"$peticion" >/dev/null || fallar "$motivo"
  modelo=$(jq -r '.modelo' <<<"$peticion")
fi

if [[ -n $rama ]]; then
  codificada=$(jq -rn --arg rama "$rama" '$rama | @uri')
  if ! respuesta=$(gh api "repos/$GITHUB_REPOSITORY/branches/$codificada" --jq '.name' 2>&1); then
    [[ $respuesta == *"HTTP 404"* ]] && fallar "la rama indicada no existe en el repositorio." "rama '$rama'"
    fallar "no se ha podido consultar la rama indicada en el repositorio." "rama '$rama': $respuesta"
  fi
  # GitHub redirige las ramas renombradas: el nombre tiene que ser el pedido.
  [[ $respuesta == "$rama" ]] || fallar "la rama indicada no existe en el repositorio." "rama '$rama'"
fi

jq -j '.prompt' <<<"$peticion" >"$FICHERO_PROMPT"
printf 'rama=%s\nagente=%s\nmodelo=%s\n' "$rama" "$agente" "$modelo" >>"$GITHUB_OUTPUT"
printf 'Petición leída: rama %s, agente %s, modelo %s.\n' "${rama:-sin indicar}" "$agente" "$modelo"
