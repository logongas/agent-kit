#!/usr/bin/env bash
# Lanza el agente pedido (Claude Code u OpenCode) sobre el proyecto de la carpeta actual, con el
# prompt por la entrada estándar. El agente ya está instalado (instalar-agente.sh).
# Acaba bien aunque el agente falle: de eso se ocupa resultado-agente.sh, después de guardar los cambios.
#
# Cada agente recibe solo su clave, y ninguno el token de GitHub.
#
# Variables de entorno (obligatorias salvo que se diga):
#   AGENTE                   "claude" u "opencode". Opcional: vacía, "claude".
#   MODELO                   Modelo del agente. Con Claude es opcional (vacía, "sonnet"); con
#                            OpenCode, obligatoria, como "proveedor/modelo".
#   CLAUDE_CODE_OAUTH_TOKEN  Token con el que se autentica Claude Code. Solo con Claude.
#   OPENCODE_API_KEY         Clave de OpenCode. Solo con OpenCode, y opcional: hay modelos gratis.
#   FICHERO_PROMPT           Fichero con el prompt.
#   FICHERO_RESULTADO        Fichero en el que se escribe la salida del agente: con Claude, un objeto
#                            JSON; con OpenCode, un JSON por línea.
#   FICHERO_ERRORES          Fichero en el que se escribe su salida de error.
#   GITHUB_OUTPUT            Fichero de salidas del paso: se le añade "codigo=<código de salida>".
#   RUNNER_TEMP              Con OpenCode. Carpeta, fuera del proyecto, del fichero de instrucciones.
#                            Opcional: la de temporales.

set -euo pipefail

: "${FICHERO_PROMPT:?falta la variable FICHERO_PROMPT}"
: "${FICHERO_RESULTADO:?falta la variable FICHERO_RESULTADO}"
: "${FICHERO_ERRORES:?falta la variable FICHERO_ERRORES}"
: "${GITHUB_OUTPUT:?falta la variable GITHUB_OUTPUT}"

agente=${AGENTE:-claude}
modelo=${MODELO:-}
case $agente in
  claude)
    nombre=Claude
    modelo=${modelo:-sonnet}
    : "${CLAUDE_CODE_OAUTH_TOKEN:?falta el secreto CLAUDE_CODE_OAUTH_TOKEN}"
    # ANTHROPIC_API_KEY tendría prioridad sobre el token de la suscripción.
    unset ANTHROPIC_API_KEY OPENCODE_API_KEY
    ;;
  opencode)
    nombre=OpenCode
    : "${modelo:?falta la variable MODELO, que con OpenCode es obligatoria}"
    unset ANTHROPIC_API_KEY CLAUDE_CODE_OAUTH_TOKEN
    # Vacía (el secreto no existe) no es lo mismo que no tenerla.
    [[ -n ${OPENCODE_API_KEY:-} ]] || unset OPENCODE_API_KEY
    ;;
  *)
    echo "::error::El agente no es válido: tiene que ser claude u opencode."
    exit 1
    ;;
esac
unset GH_TOKEN GITHUB_TOKEN

instrucciones='Antes de empezar, lee el fichero AGENTS.md de la raíz del proyecto y haz lo que dice.
Trabajas en una máquina de GitHub Actions, sin nadie a quien preguntar: si algo no está claro, decide tú.
Comprueba tu trabajo con las recetas de just (just build, just test-offline-fast...).
No hagas git push ni cambies de rama: de subir los commits se ocupa el workflow.
Si aplicas un plan con /do-plan-aplicar:
- No abras agent-progress ni preguntes si hay que abrirlo.
- Si el plan ya está aplicado (tiene su .aplicado.json definitivo, el que no empieza por punto), para sin hacer nada y dilo.
- Marca cada tarea en el fichero del plan en cuanto la termines, antes de empezar la siguiente: el progreso del issue se saca de ahí.'

codigo=0
if [[ $agente == claude ]]; then
  # Sin tareas en segundo plano: con «claude -p» y subagentes en segundo plano, el principal
  # espera de más con sleep o acaba dejando a los subagentes a medias.
  CLAUDE_CODE_DISABLE_BACKGROUND_TASKS=1 claude -p --model "$modelo" --dangerously-skip-permissions \
    --output-format json --append-system-prompt "$instrucciones" \
    <"$FICHERO_PROMPT" >"$FICHERO_RESULTADO" 2>"$FICHERO_ERRORES" || codigo=$?
else
  # OpenCode no tiene --append-system-prompt: las instrucciones van en un fichero, fuera del
  # proyecto para que no acabe en un commit, que se le pasa en "instructions" de su configuración.
  fichero_instrucciones=$(mktemp "${RUNNER_TEMP:-${TMPDIR:-/tmp}}/agent-cloud-instrucciones.XXXXXX.md")
  printf '%s\n' "$instrucciones" >"$fichero_instrucciones"
  configuracion=$(jq -cn --arg fichero "$fichero_instrucciones" '{instructions: [$fichero]}')
  OPENCODE_CONFIG_CONTENT=$configuracion opencode run --standalone --auto --format json --model "$modelo" \
    <"$FICHERO_PROMPT" >"$FICHERO_RESULTADO" 2>"$FICHERO_ERRORES" || codigo=$?
fi

printf 'codigo=%s\n' "$codigo" >>"$GITHUB_OUTPUT"
printf '%s ha terminado con el código %s.\n' "$nombre" "$codigo"
