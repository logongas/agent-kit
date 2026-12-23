#!/usr/bin/env bash
# Prepara lo que se sube como artefacto "e2e", siempre con la misma forma:
#   informe/   el informe de Playwright: la carpeta "playwright-report" con index.html que haya en el
#              proyecto, fuera de node_modules. Si hay varias, la menos profunda (y, a igualdad, la
#              primera por orden alfabético).
#   videos/    lo de .run/videos/
# Se ejecuta desde la raíz de la rama de trabajo.
#
#   artefacto-e2e.sh limpiar             Antes de los e2e: borra los vídeos y los informes que haya,
#                                        para no subir unos viejos o versionados si Playwright no llega
#                                        a escribirlos.
#   artefacto-e2e.sh preparar <carpeta>  Después de los e2e: copia a <carpeta> (que no puede existir,
#                                        salvo que esté vacía) informe/ y videos/, sin enlaces
#                                        simbólicos, que upload-artifact seguiría fuera de ella, y da la
#                                        salida hay-informe (true o false).
#
# Variables de entorno:
#   GITHUB_OUTPUT   La pone GitHub. Obligatoria en "preparar".

set -euo pipefail

videos=.run/videos

uso() {
  echo "Uso: artefacto-e2e.sh limpiar | preparar <carpeta>" >&2
  exit 2
}

# Las carpetas (o enlaces) "playwright-report" del proyecto, separadas por NUL. find no sigue enlaces.
informes() {
  find . \( -name node_modules -o -name .git \) -prune -o -name playwright-report -prune -print0 |
    LC_ALL=C sort -z
}

# Si $1 es un enlace simbólico, avisa y lo borra.
quitar_enlace() {
  if [[ -L $1 ]]; then
    echo "::warning::$1 es un enlace simbólico: no se sube."
    rm -f -- "$1"
  fi
}

case ${1:-} in
  limpiar)
    (($# == 1)) || uso
    quitar_enlace .run
    rm -rf -- "$videos"
    while IFS= read -r -d '' ruta; do
      rm -rf -- "$ruta"
    done < <(informes)
    ;;
  preparar)
    if (($# != 2)) || [[ -z $2 ]]; then uso; fi
    destino=$2
    : "${GITHUB_OUTPUT:?falta la variable GITHUB_OUTPUT}"
    if [[ -e $destino || -L $destino ]]; then
      if ! [[ -d $destino && ! -L $destino && -z $(ls -A -- "$destino") ]]; then
        echo "::error::$destino ya existe y no está vacía." >&2
        exit 1
      fi
    fi

    # De fuera adentro.
    quitar_enlace .run
    quitar_enlace "$videos"

    informe=
    profundidad=0
    while IFS= read -r -d '' ruta; do
      quitar_enlace "$ruta"
      [[ -f $ruta/index.html && ! -L $ruta/index.html ]] || continue
      barras=${ruta//[^\/]/}
      if [[ -z $informe ]] || ((${#barras} < profundidad)); then
        informe=$ruta
        profundidad=${#barras}
      fi
    done < <(informes)

    mkdir -p -- "$destino/informe" "$destino/videos"
    # -R -P copia los enlaces como enlaces, sin seguirlos, y después se borran.
    if [[ -n $informe ]]; then
      echo "Informe de Playwright: ${informe#./}"
      cp -R -P -- "$informe/." "$destino/informe/"
    fi
    if [[ -d $videos ]]; then
      cp -R -P -- "$videos/." "$destino/videos/"
    fi
    find "$destino" -type l -print -delete

    if [[ -n $informe ]]; then
      echo "hay-informe=true" >>"$GITHUB_OUTPUT"
    else
      echo "hay-informe=false" >>"$GITHUB_OUTPUT"
    fi
    ;;
  *)
    uso
    ;;
esac
