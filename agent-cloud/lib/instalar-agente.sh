#!/usr/bin/env bash
# Instala en la máquina solo el agente pedido, con su instalador oficial, y añade su carpeta a
# GITHUB_PATH para los siguientes pasos.
#
# Uso: instalar-agente.sh
#
# Variables de entorno:
#   AGENTE       "claude" u "opencode". Opcional: vacía, "claude".
#   HOME         El agente se instala dentro. Obligatoria.
#   GITHUB_PATH  Fichero de rutas del workflow: se le añade la carpeta del agente. Obligatoria.

set -euo pipefail

: "${HOME:?falta la variable HOME}"
: "${GITHUB_PATH:?falta la variable GITHUB_PATH}"

case ${AGENTE:-claude} in
  claude)
    curl -fsSL https://claude.ai/install.sh | bash
    echo "$HOME/.local/bin" >>"$GITHUB_PATH"
    ;;
  opencode)
    curl -fsSL https://opencode.ai/v2/install | bash -s -- --no-modify-path
    echo "$HOME/.opencode/bin" >>"$GITHUB_PATH"
    ;;
  *)
    printf '::error::El agente no es válido: tiene que ser claude u opencode.\n'
    exit 1
    ;;
esac
