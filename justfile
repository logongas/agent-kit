# Recetas para los skills: setup, build, start, stop, info, reset-database-develop y las seis de test
# test-<offline|online>-<fast|slow|long-running>. El contrato (nombres, salida y códigos de salida) no se puede cambiar.
# El código de cada receta está en scripts/<receta>.sh (lo común en scripts/lib/comun.sh); aquí solo se llama.
# El kit no tiene ninguna aplicación que arrancar: start, stop, reset-database-develop y las test-online-* lo dicen y acaban bien, para que
# el kit siga el mismo camino que los demás proyectos.
# Las recetas propias del proyecto o de la persona están en justfile.extension, que se incluye con `import`.

set shell := ["bash", "-euo", "pipefail", "-c"]
set quiet
set dotenv-load
set export

import 'justfile.extension'

# Explica el proyecto y las recetas (es lo que sale con `just` a secas). Va aquí y la primera: una receta importada no puede ser la de por defecto.
# No es del contrato, y `[private]` la quita de `just --list`.
[private]
default:
    scripts/help.sh

# Instala las dependencias de human-markdown (back y front) y de human-code (con su app y el Chromium de sus tests), si faltan o están anticuadas.
[group('app')]
setup:
    scripts/setup.sh

# Compila human-markdown (back y front), sin tocar human-markdown/lib/app, y human-code: los tipos y su app, en human-code/lib/plantilla.html.
[group('app')]
build:
    scripts/build.sh

# No hace nada: el kit no tiene aplicación.
[group('app')]
start:
    scripts/start.sh

# No hace nada: el kit no tiene aplicación.
[group('app')]
stop:
    scripts/stop.sh

# Los servicios, en JSON: ninguno, porque el kit no tiene aplicación.
[group('app')]
info:
    scripts/info.sh

# No hace nada: el kit no tiene base de datos.
[group('app')]
reset-database-develop:
    scripts/reset-database-develop.sh

# Tests del código por sí solo, rápidos (menos de un minuto cada bloque).
[group('test')]
test-offline-fast:
    scripts/test-offline-fast.sh

# Tests del código por sí solo, lentos: github, git-manager, agent-sandbox, los e2e del back de human-markdown y los de navegador de human-code.
[group('test')]
test-offline-slow:
    scripts/test-offline-slow.sh

# Tests de agent-sandbox con sbx y los agentes de verdad. Gastan de la suscripción.
[group('test')]
test-offline-long-running:
    scripts/test-offline-long-running.sh

# No hace nada: el kit no tiene aplicación (sería el smoke test).
[group('test')]
test-online-fast:
    scripts/test-online-fast.sh

# No hace nada: el kit no tiene aplicación (serían los tests e2e y de integración).
[group('test')]
test-online-slow:
    scripts/test-online-slow.sh

# No hace nada: el kit no tiene aplicación (serían los tests exploratorios).
[group('test')]
test-online-long-running:
    scripts/test-online-long-running.sh
