#!/usr/bin/env bash
# Dice qué planes de la carpeta de un issue están desfasados.
# El uso, en ayuda() (al final) o con --help.
#
# Un plan está desfasado si su source ha cambiado después de que se escribiera
# o repasara: su `revisado-contra` no es el último commit del source
# (git log -1 -- <source>). Ver formatos.md de do-factory-comun, "Los planes".
#
# Escribe una línea por plan con source:
#   al día      spec.md (source prd.md)
#   desfasado   tareas.md (source spec.md: revisado-contra 3f2a9c1, último commit 8b11d04)
# y al final "desfasados: N".
#
# Se lanza desde la raíz del proyecto, dentro del sandbox. Solo usa bash, git, awk y
# grep.
#
# Códigos de salida: 0 bien (aunque haya desfasados), 2 uso incorrecto o falta la carpeta.
set -euo pipefail
shopt -s inherit_errexit

# Globales:
#   CARPETA      el argumento (leer_argumentos)
#   desfasados   cuántos van (revisar_plan los suma)

main() {
  leer_argumentos "$@"
  desfasados=0
  local plan
  for plan in "$CARPETA"/*.md; do
    [[ -e "$plan" ]] || continue
    [[ "$(cabecera "$plan" type)" == "plan" ]] || continue
    revisar_plan "$plan"
  done
  echo "desfasados: $desfasados"
}

# Una línea por source del plan: al día o desfasado. Suma los desfasados en
# $desfasados.
revisar_plan() {
  local plan="$1" nombre revisado src ultimo
  nombre="${plan##*/}"
  revisado="$(cabecera "$plan" revisado-contra)"
  while IFS= read -r src; do
    [[ -n "$src" ]] || continue
    ultimo="$(git log -1 --format=%H -- "$CARPETA/$src" 2>/dev/null || true)"
    if [[ -z "$ultimo" ]]; then
      echo "desfasado   $nombre (source $src: no tiene ningún commit)"; desfasados=$((desfasados+1))
    elif [[ -z "$revisado" ]]; then
      echo "desfasado   $nombre (source $src: el plan no tiene revisado-contra; último commit ${ultimo:0:7})"; desfasados=$((desfasados+1))
    elif [[ "$revisado" != "$ultimo" ]]; then
      echo "desfasado   $nombre (source $src: revisado-contra ${revisado:0:7}, último commit ${ultimo:0:7})"; desfasados=$((desfasados+1))
    else
      echo "al día      $nombre (source $src)"
    fi
  done < <(sources "$plan")
}

# =====================================================================================
# Bajo nivel
# =====================================================================================
leer_argumentos() {
  case "${1:-}" in -h|--help|help) ayuda; exit 0 ;; esac
  [[ $# -eq 1 && -n "$1" ]] || { ayuda >&2; exit 2; }
  CARPETA="${1%/}"; readonly CARPETA
  [[ -d "$CARPETA" ]] || { echo "No existe la carpeta $CARPETA" >&2; exit 2; }
}

# Valor de una clave de la cabecera YAML (entre las dos primeras líneas ---).
cabecera() {
  awk -v k="$2" 'NR==1 && $0!="---" {exit} NR>1 && $0=="---" {exit}
                 NR>1 && index($0, k":")==1 {sub("^"k":[ ]*",""); gsub(/^"|"$/,""); print; exit}' "$1"
}

# Los resource de sources que son ficheros de la carpeta (sin URL ni "/").
sources() {
  awk 'NR==1 && $0!="---" {exit} NR>1 && $0=="---" {exit}
       /^sources:/ {dentro=1; next}
       dentro && /^[^ -]/ {dentro=0}
       dentro && /resource:/ {sub(/.*resource:[ ]*/,""); gsub(/^"|"$/,""); print}' "$1" \
    | grep -Ev '^[A-Za-z][A-Za-z0-9+.-]*:|^/' || true
}

# =====================================================================================
# Mensajes de ayuda: en este bloque solo están los textos de ayuda
# =====================================================================================
ayuda() {
  printf '%s\n' \
    'Uso: bash ~/.claude/skills/do-factory-planes-desfasados/planes-desfasados.sh <carpeta-del-issue>' \
    '' \
    'Dice qué planes de la carpeta de un issue están desfasados: los que tienen un' \
    'revisado-contra distinto del último commit de su source. Una línea por plan con' \
    'source y, al final, "desfasados: N". Se lanza desde la raíz del proyecto.'
}

# Todo en una línea: bash lee el script mientras lo ejecuta; así ya ha leído
# hasta el final antes de empezar.
main "$@"; exit
