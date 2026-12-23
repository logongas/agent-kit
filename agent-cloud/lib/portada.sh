#!/usr/bin/env bash
# Crea el sitio que se publica en GitHub Pages a partir del artefacto "e2e":
#   informe/     el informe/ del artefacto tal cual
#   videos/      los .webm del videos/ del artefacto
#   index.html   la portada, que no carga nada de fuera y usa rutas relativas
#
# Uso: portada.sh <carpeta del artefacto e2e> <carpeta del sitio>
# La carpeta del sitio no puede existir, salvo que esté vacía. Falla si no hay informe; puede no haber
# vídeos. No copia enlaces simbólicos.
#
# Variables de entorno:
#   RAMA            La rama que se ha probado. Obligatoria.
#   COMMIT          El SHA del commit que se ha probado. Obligatoria.
#   E2E             needs.comprobar.outputs.e2e: "bien", "mal" o "no ejecutado". Obligatoria.
#   URL_EJECUCION   La URL https de la ejecución en GitHub Actions. Obligatoria.
#   FECHA           El texto de la fecha. Si está vacía, la de ahora en UTC.

set -euo pipefail
shopt -s nullglob

fallar() {
  echo "::error::$1" >&2
  exit 1
}

if (($# != 2)); then
  echo "Uso: portada.sh <carpeta del artefacto e2e> <carpeta del sitio>" >&2
  exit 2
fi
artefacto=$1
sitio=$2

: "${RAMA:?falta la variable RAMA}"
: "${COMMIT:?falta la variable COMMIT}"
: "${E2E:?falta la variable E2E}"
: "${URL_EJECUCION:?falta la variable URL_EJECUCION}"
[[ $URL_EJECUCION == https://* ]] || fallar "URL_EJECUCION no es una URL https."
fecha=${FECHA:-$(date -u '+%d-%m-%Y %H:%M UTC')}

informe=$artefacto/informe
videos=$artefacto/videos

for ruta in "$informe" "$informe/index.html"; do
  [[ ! -L $ruta ]] || fallar "$ruta es un enlace simbólico."
done
[[ -f $informe/index.html ]] || fallar "No hay informe de Playwright en $informe."
if [[ -e $sitio || -L $sitio ]]; then
  [[ -d $sitio && ! -L $sitio && -z $(ls -A -- "$sitio") ]] || fallar "$sitio ya existe y no está vacía."
fi

# Las sustituciones van entre comillas para que bash no interprete el "&".
escapar_html() {
  local t=$1
  t=${t//&/'&amp;'}
  t=${t//</'&lt;'}
  t=${t//>/'&gt;'}
  t=${t//\"/'&quot;'}
  t=${t//\'/'&#39;'}
  printf '%s' "$t"
}

# Codifica byte a byte un nombre de fichero para usarlo como un tramo de una URL.
codificar_url() {
  local LC_ALL=C t=$1 c i codigo
  for ((i = 0; i < ${#t}; i++)); do
    c=${t:i:1}
    case $c in
      [a-zA-Z0-9._~-]) printf '%s' "$c" ;;
      *)
        printf -v codigo '%d' "'$c"
        printf '%%%02X' "$((codigo & 0xFF))"
        ;;
    esac
  done
}

mkdir -p -- "$sitio/informe" "$sitio/videos"
# -R -P copia los enlaces como enlaces, sin seguirlos, y después se borran.
cp -R -P -- "$informe/." "$sitio/informe/"
find "$sitio/informe" -type l -delete

nombres=()
if [[ -d $videos && ! -L $videos ]]; then
  for video in "$videos"/*.webm; do
    [[ -f $video && ! -L $video ]] || continue
    cp -- "$video" "$sitio/videos/"
    nombres+=("${video##*/}")
  done
fi

case $E2E in
  bien) clase=bien texto="Los tests e2e han pasado" ;;
  mal) clase=mal texto="Los tests e2e han fallado" ;;
  *) clase=otro texto="Los tests e2e no se han ejecutado" ;;
esac

{
  cat <<'HTML'
<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Tests e2e de la última ejecución</title>
<link rel="icon" href="data:,">
<style>
  :root { color-scheme: light dark; }
  body { font-family: system-ui, sans-serif; line-height: 1.5; max-width: 60rem; margin: 0 auto; padding: 1rem; overflow-wrap: anywhere; }
  h1 { font-size: 1.5rem; line-height: 1.2; }
  h2 { font-size: 1rem; margin: 2rem 0 0.5rem; }
  dt { font-weight: bold; }
  dd { margin: 0 0 0.5rem; }
  video { display: block; width: 100%; height: auto; aspect-ratio: 16 / 9; background: #000; }
  a { display: inline-block; padding: 0.25rem 0; }
  .resultado { border-left: 0.4rem solid; padding: 0.5rem 0.75rem; font-weight: bold; }
  .bien { border-color: #1a7f37; }
  .mal { border-color: #cf222e; }
  .otro { border-color: #9a6700; }
</style>
</head>
<body>
<h1>Tests e2e de la última ejecución</h1>
HTML
  printf '<p class="resultado %s">%s</p>\n' "$clase" "$texto"
  echo "<dl>"
  printf '<dt>Rama</dt><dd>%s</dd>\n' "$(escapar_html "$RAMA")"
  printf '<dt>Commit</dt><dd><code>%s</code></dd>\n' "$(escapar_html "$COMMIT")"
  printf '<dt>Fecha</dt><dd>%s</dd>\n' "$(escapar_html "$fecha")"
  echo "</dl>"
  printf '<p><a href="%s">Ejecución en GitHub Actions</a></p>\n' "$(escapar_html "$URL_EJECUCION")"
  echo '<p><a href="informe/index.html">Informe de Playwright</a></p>'
  if ((${#nombres[@]} == 0)); then
    echo "<p>No hay vídeos.</p>"
  fi
  for nombre in "${nombres[@]}"; do
    url=videos/$(codificar_url "$nombre")
    printf '<h2>%s</h2>\n' "$(escapar_html "${nombre%.webm}")"
    printf '<video controls preload="metadata" playsinline src="%s"></video>\n' "$url"
    printf '<p><a href="%s">Abrir el vídeo</a></p>\n' "$url"
  done
  echo "</body>"
  echo "</html>"
} >"$sitio/index.html"
