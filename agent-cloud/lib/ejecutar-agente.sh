#!/usr/bin/env bash
# Lanza el agente pedido (Claude Code u OpenCode) sobre el proyecto de la carpeta actual, con el
# prompt por la entrada estándar. El agente ya está instalado (instalar-agente.sh).
# Acaba bien aunque el agente falle: de eso se ocupa resultado-agente.sh, después de guardar los cambios.
# Se lanza dos veces: con el prompt de la petición y, si ha aplicado un plan, con el de reparar los tests.
#
# Al llegar a LIMITE lo corta, con todo lo que haya lanzado, y acaba bien. Si ya ha pasado, ni lo lanza.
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
#   SHA_BASE                 Commit de partida de la rama. El agente la recibe como AGENT_KIT_SHA_BASE.
#   LIMITE                   Hora, en segundos desde 1970, en la que se corta al agente. Opcional: vacía,
#                            sin límite.
#   ESPERA_CORTE             Segundos que se le dan para acabar por su cuenta al cortarlo. Opcional: 30.
#   GITHUB_OUTPUT            Fichero de salidas del paso: se le añaden "codigo=<código de salida>" (124 si
#                            no se ha lanzado) y "cortado=true|false".
#   RUNNER_TEMP              Con OpenCode. Carpeta, fuera del proyecto, del fichero de instrucciones.
#                            Opcional: la de temporales.

set -euo pipefail

: "${FICHERO_PROMPT:?falta la variable FICHERO_PROMPT}"
: "${FICHERO_RESULTADO:?falta la variable FICHERO_RESULTADO}"
: "${FICHERO_ERRORES:?falta la variable FICHERO_ERRORES}"
: "${SHA_BASE:?falta la variable SHA_BASE}"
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
Si te piden /do-plan-aplicar, eres la llamada de dentro de cloud, no la de la persona: sáltate los pasos 3 y 4 del skill. No compruebes ni preguntes el sitio ni el modelo, no ofrezcas ni abras agent-progress y no lances otro agente: aplica tú el plan, aquí. Al acabar no lances la reparación de los tests del paso 8: la lanza después el workflow.
Si aplicas un plan con /do-plan-aplicar, marca cada tarea en el fichero del plan en cuanto la termines, antes de empezar la siguiente: el progreso del issue se saca de ahí.'

terminar() {
  printf 'codigo=%s\ncortado=%s\n' "$1" "$2" >>"$GITHUB_OUTPUT"
}

queda=
if [[ -n ${LIMITE:-} ]]; then
  queda=$((LIMITE - $(date +%s)))
  if ((queda <= 0)); then
    terminar 124 true
    echo "No queda tiempo: $nombre no se lanza."
    exit 0
  fi
fi
espera=${ESPERA_CORTE:-30}

# Los procesos del agente se reconocen por esta variable, que heredan todos. "timeout" solo para los de
# su grupo, y cada orden de la herramienta Bash y cada receta larga (nohup con "set -m") van en otro.
# No se exporta, para no encontrar también a las órdenes de este script.
marca=$$-$(date +%s%N)
restos() {
  grep -lzsxF "AGENT_KIT_EJECUCION=$marca" /proc/[0-9]*/environ | cut -d/ -f3 || true
}
# Para lo que quede del agente: primero por las buenas.
parar_restos() {
  local pids fin senal=TERM
  fin=$((SECONDS + espera))
  while mapfile -t pids < <(restos) && ((${#pids[@]})); do
    ((SECONDS < fin)) || senal=KILL
    # Entre mirarlo y pararlo, alguno puede haber acabado.
    kill -s "$senal" "${pids[@]}" 2>/dev/null || true
    if ((SECONDS >= fin + 30)); then
      echo "::warning::No se han podido parar todos los procesos de $nombre."
      return
    fi
    sleep 0.2
  done
}

export AGENT_KIT_SITIO=cloud AGENT_KIT_SHA_BASE=$SHA_BASE
limitar=()
[[ -z $queda ]] || limitar=(timeout -k "$espera" "$queda")
codigo=0
if [[ $agente == claude ]]; then
  # Sin tareas en segundo plano: con «claude -p» y subagentes en segundo plano, el principal
  # espera de más con sleep o acaba dejando a los subagentes a medias.
  AGENT_KIT_EJECUCION=$marca CLAUDE_CODE_DISABLE_BACKGROUND_TASKS=1 \
    "${limitar[@]}" claude -p --model "$modelo" --dangerously-skip-permissions \
    --output-format json --append-system-prompt "$instrucciones" \
    <"$FICHERO_PROMPT" >"$FICHERO_RESULTADO" 2>"$FICHERO_ERRORES" || codigo=$?
else
  # OpenCode no tiene --append-system-prompt: las instrucciones van en un fichero, fuera del
  # proyecto para que no acabe en un commit, que se le pasa en "instructions" de su configuración.
  fichero_instrucciones=$(mktemp "${RUNNER_TEMP:-${TMPDIR:-/tmp}}/agent-cloud-instrucciones.XXXXXX.md")
  printf '%s\n' "$instrucciones" >"$fichero_instrucciones"
  configuracion=$(jq -cn --arg fichero "$fichero_instrucciones" '{instructions: [$fichero]}')
  AGENT_KIT_EJECUCION=$marca OPENCODE_CONFIG_CONTENT=$configuracion \
    "${limitar[@]}" opencode run --standalone --auto --format json --model "$modelo" \
    <"$FICHERO_PROMPT" >"$FICHERO_RESULTADO" 2>"$FICHERO_ERRORES" || codigo=$?
fi

# 124: ha acabado al pedírselo timeout; 137: ha habido que matarlo.
if [[ -n $queda && $codigo =~ ^(124|137)$ ]] && (($(date +%s) >= LIMITE)); then
  parar_restos
  # Un git al que se ha matado deja su cerrojo, y con él no se podrían guardar los cambios.
  if carpeta_git=$(git rev-parse --git-dir 2>/dev/null); then
    find "$carpeta_git" -name '*.lock' -type f -delete || true
  fi
  terminar "$codigo" true
  echo "$nombre se ha cortado al llegar al límite de tiempo."
  exit 0
fi

terminar "$codigo" false
printf '%s ha terminado con el código %s.\n' "$nombre" "$codigo"
