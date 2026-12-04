---
type: tecnico
title: Entorno de la máquina para la Software Factory
description: Cómo cargar Go y golangci-lint en la shell, cómo se comporta sbx con los secretos al prepararlo o limpiarlo sin terminal y qué deja un sandbox de usar y tirar de claude.
tags: []
sources:
  - resource: /agents_plans/2026-12-03-software-factory-go/task/task00.md
  - resource: /agents_plans/2026-12-03-software-factory-go/especificacion.md
---

# Entorno de la máquina para la Software Factory

Lo que necesita la máquina (versiones mínimas de Go, golangci-lint v2, git, Docker, sbx, KVM y
`/run/lock`) y cómo se comprueba está en
[task00.md](/agents_plans/2026-12-03-software-factory-go/task/task00.md). Aquí va lo que no se ve
ahí.

## Cargar el entorno

Go (`~/.local/go/bin`) y golangci-lint (`~/go/bin`) **no** están en el `PATH` de una shell nueva ni
de la de un agente: hay que hacer `source ~/.profile` antes de `go` o `golangci-lint`. Si una orden
dice `command not found`, falta esto. No se instala nada.

## Secretos de sbx

- En la máquina **no** debe haber un secreto global `github`: el proxy de sbx lo pondría en las
  peticiones de todos los sandboxes (especificación, «Cosas del entorno que condicionan el diseño» y 6.1, paso 6). Puede quedar uno de la
  versión en bash (`prueba-bucle-ralph`); `sbx secret ls` lo muestra.
- `sbx secret rm <servicio>` pide confirmación por terminal: sin terminal (un agente, un script)
  falla con `stdin is not a terminal ... use --force to skip confirmation`. Hay que usar
  `sbx secret rm <servicio> --force` (o `-f`). El flag global `--no-input` hace que cualquier orden
  que necesite una respuesta falle en vez de preguntar.
- En `sbx secret set` y `sbx secret rm` el ámbito global es el de por defecto: un servicio sin
  `--sandbox` es global y no hay que pasar `--global`. En `sbx secret ls`, `--global` (`-g`) solo
  filtra la lista.
- El login de Claude es el secreto `anthropic`; si falta, se crea a mano como dice la
  especificación 8.9.

## Sandboxes de usar y tirar para pruebas a mano

- `sbx create … claude <carpeta>` avisa de que «claude now ships as a kit» y usa
  `docker.io/sbx/claude:latest`. El sandbox lleva una regla de red del kit que no se puede editar y
  que desaparece sola con `sbx rm`: al limpiar no hay que borrar reglas de red a mano.
- Cómo se sacan con ellos salidas de `claude -p` para las pruebas, en [agent](agent.md).
