#!/usr/bin/env bash
# Explica el proyecto y las recetas (es lo que sale con `just` a secas).
set -euo pipefail
# shellcheck source=scripts/lib/comun.sh
source "$(dirname "$0")/lib/comun.sh"

cat <<'TXT'
Fichero .env (opcional, en la raíz; no se sube a git)
  BACK_PORT   Puerto del back.   Por defecto 8080.
  FRONT_PORT  Puerto del front.  Por defecto 4200.
  DB_PORT     Puerto de la BD.   Por defecto 5432.
Si no existe el .env, o falta una variable, se usa su valor por defecto.
TXT
echo "Valores actuales: BACK_PORT=$back_port  FRONT_PORT=$front_port  DB_PORT=$db_port  (.env: $([ -f .env ] && echo existe || echo no existe))"
just --list
