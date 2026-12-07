#!/bin/sh
# Compila y prueba el proyecto: el servidor (Spring Boot con el wrapper de Maven, en servidor/) y el
# cliente (Angular, en cliente/). El uso, en uso() o sin acción.
#
# Es POSIX: se lanza con sh, sin depender del bit de ejecución. Va solo a la raíz del repositorio,
# así que se puede lanzar desde cualquier carpeta.
#
# Códigos de salida: 0 si va bien; el de la orden que falla, o 2 si el uso no es correcto.
set -eu

uso() {
  cat >&2 <<'FIN'
Uso: sh .claude/skills/do-software-factory-build/proyecto.sh <accion> [args]

Acciones:
  compilar        compila el servidor y el cliente, sin tests
  test [filtro]   compila y pasa los tests del servidor y los del cliente; con filtro, solo
                  los del servidor que casan (-Dtest de Maven: una clase, Clase#metodo o un
                  patrón), sin los del cliente
  verificar       todas las pruebas desde un clon limpio
FIN
  exit 2
}

# Instala las dependencias del cliente si faltan o si package-lock.json ha cambiado después de
# instalarlas (npm ci deja node_modules/.package-lock.json).
dependencias_cliente() {
  [ -n "$(find node_modules/.package-lock.json -newer package-lock.json 2>/dev/null)" ] || npm ci
}

cd "$(dirname "$0")/../../.."
[ $# -ge 1 ] || uso
accion=$1
shift
case $accion in
  compilar)
    [ $# -eq 0 ] || uso
    (cd servidor && ./mvnw -q compile)
    (cd cliente && dependencias_cliente && npm run build)
    ;;
  test)
    [ $# -le 1 ] || uso
    (cd servidor && ./mvnw test ${1:+"-Dtest=$1"})
    if [ -z "${1:-}" ]; then
      (cd cliente && dependencias_cliente && npx ng test --no-watch --browsers=ChromeHeadless)
    fi
    ;;
  verificar)
    [ $# -eq 0 ] || uso
    (cd servidor && ./mvnw -q verify)
    (cd cliente && npm ci && npm run build && npx ng test --no-watch --browsers=ChromeHeadless)
    ;;
  *)
    uso
    ;;
esac
