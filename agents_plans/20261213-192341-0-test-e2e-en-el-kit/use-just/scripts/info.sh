#!/usr/bin/env bash
# Los servicios, cómo conectarse a cada uno y si están arrancados, en JSON (formato del contrato, en servicios_json).
# Es la fuente de la verdad. Sale con 0 aunque algún servicio esté parado: eso lo dice `running`.
set -euo pipefail
# shellcheck source=scripts/lib/comun.sh
source "$(dirname "$0")/lib/comun.sh"

up() { puerto_ocupado "$1" && echo true || echo false; }
servicios_json "$(up "$back_port")" "$(up "$front_port")" "$(up "$db_port")"
