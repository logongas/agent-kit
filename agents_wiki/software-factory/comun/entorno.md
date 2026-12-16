---
description: Cómo cargar Go y golangci-lint en la shell, las órdenes del kit y gh que el Engine necesita en el PATH y cómo comprueba que la máquina está lista para agent-sandbox.
---

# Entorno de la máquina para la Software Factory

Cómo se instala la factoría, paso a paso y como servicio, está en
[`docs/SOFTWARE-FACTORY.md`](/docs/SOFTWARE-FACTORY.md), y lo que necesita la máquina, en el
[README del Engine](/software-factory/README.md#requisitos-del-host); lo que necesitan las VM de los agentes (KVM, Docker, sbx, el login de Claude, la plantilla) lo
prepara `agent-sandbox.sh setup` (ver [`docs/AGENT-SANDBOX.md`](/docs/AGENT-SANDBOX.md) y su
[página de setup](/agents_wiki/agent-sandbox/implementacion/setup.md)): la SF no tiene requisitos ni
preparación propios para las VM. golangci-lint es la v2 (ver
[compilar y probar](compilar-y-probar.md)). Aquí va lo que no se ve ahí.

## Cargar el entorno

Go (`~/.local/go/bin`) y golangci-lint (`~/go/bin`) **no** están en el `PATH` de una shell nueva ni
de la de un agente: hay que hacer `source ~/.profile` antes de `go` o `golangci-lint`. Si una orden
dice `command not found`, falta esto. No se instala nada.

## Las órdenes que lanza el Engine

El Engine habla con GitHub por `github-issue.sh` y `github-kanban.sh`, que necesitan `gh`, hace el git
de las ramas con `git-manager.sh` y lanza los agentes con `agent-sandbox.sh`. Todas, con `git`,
tienen que estar en el `PATH` o el Engine no arranca
([`machine.go`](/software-factory/engine/internal/managers/sandboxes/machine.go)). Las órdenes del kit
las deja `agent-kit-install.sh` (`agent-sandbox.sh`, con `--con-factory` o `--con-agent-sandbox`, ADR-23
de [`agent-sandbox/ADR.md`](../../agent-sandbox/ADR.md)); `gh` se instala aparte, porque el instalador
solo avisa si falta.

Que la máquina está lista para los agentes lo dice `agent-sandbox.sh setup --check`: el arranque lo
repite cada `espera_min` hasta que sale bien, con lo que falta en el log. Entre otras cosas, pide que
sbx no tenga el secreto global `github`, que su proxy pondría en las peticiones de todas las VM.

## Como servicio

La factoría y el daemon de sbx se dejan como servicios del usuario con los ficheros de
[`/software-factory/servicio/`](/software-factory/servicio/); los pasos están en la
[guía de instalación](/docs/SOFTWARE-FACTORY.md). Al tocarlos:

- El paquete `docker-sbx` no trae ningún servicio: el daemon arranca solo con la primera orden `sbx`,
  dentro de la sesión que la lanza.
- La guía copia enteros los dos servicios y los ficheros de ejemplo del proyecto
  (`brain/java-angular/proyecto/`): al cambiar uno, se cambia también en ella.
- `sbx daemon status` sale con 0 aunque el daemon esté parado: se mira que diga `running`.
- Se prueban sin tocar el daemon de la persona lanzando el servicio con un `HOME` temporal.

