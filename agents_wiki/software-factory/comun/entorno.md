---
description: Cómo cargar Go y golangci-lint en la shell, cómo se comporta sbx con los secretos al prepararlo o limpiarlo sin terminal, por qué el login de Claude se hace con la plantilla por defecto de sbx y qué hay que respetar con un sandbox de usar y tirar para pruebas a mano.
---

# Entorno de la máquina para la Software Factory

Lo que necesita la máquina (KVM, Docker, sbx, git, `/run/lock`, Go) y cómo se prepara, el login
de Claude en sbx incluido, está en el [README del Engine](/software-factory/README.md#requisitos-del-host),
que es la guía de instalación y uso; golangci-lint es la v2 (ver [compilar y probar](compilar-y-probar.md)).
Aquí va lo que no se ve ahí.

## Cargar el entorno

Go (`~/.local/go/bin`) y golangci-lint (`~/go/bin`) **no** están en el `PATH` de una shell nueva ni
de la de un agente: hay que hacer `source ~/.profile` antes de `go` o `golangci-lint`. Si una orden
dice `command not found`, falta esto. No se instala nada.

## Secretos de sbx

- En la máquina **no** debe haber un secreto global `github`: el proxy de sbx lo pondría en las
  peticiones de todos los sandboxes, y el agente podría escribir en GitHub. El Engine avisa al
  arrancar, pero no lo quita ([README](/software-factory/README.md#sin-secreto-github-en-sbx)). Puede
  quedar uno de la versión en bash (`prueba-bucle-ralph`); `sbx secret ls -g` lo muestra.
- `sbx secret rm <servicio>` pide confirmación por terminal: sin terminal (un agente, un script)
  falla con `stdin is not a terminal ... use --force to skip confirmation`. Hay que usar
  `sbx secret rm <servicio> --force` (o `-f`). El flag global `--no-input` hace que cualquier orden
  que necesite una respuesta falle en vez de preguntar.
- En `sbx secret set` y `sbx secret rm` el ámbito global es el de por defecto: un servicio sin
  `--sandbox` es global y no hay que pasar `--global`. En `sbx secret ls`, `--global` (`-g`) solo
  filtra la lista.
- El login de Claude es el secreto global `anthropic`; si falta, se crea a mano con la orden del
  [README](/software-factory/README.md#el-login-de-claude-en-sbx). Se hace con la **plantilla por
  defecto de sbx**, no con la de la fábrica: el arranque espera al login (`waitReady`, dentro de
  `Start` en [`startup.go`](/software-factory/engine/internal/factory/startup.go)) antes de
  construir la plantilla (`ensureTemplate`), así que en una máquina nueva aún no la hay. **Sin
  probar**: esa orden no se ha lanzado nunca. En la prueba de punta a punta del Engine la máquina
  ya tenía el login (`sbx secret ls -g` enseñaba el servicio `anthropic`) y no se hizo.

## Sandboxes de usar y tirar para pruebas a mano

- Se crean con un nombre que no pueda chocar con los de la persona ni con los de una factoría, y al
  acabar se borran con `sbx --no-input rm --force <n>`. Los demás sandboxes de la máquina no se
  tocan.
- Qué hace sbx al crearlos y borrarlos (el aviso del kit de claude, su regla de red, que `sbx rm`
  ya quita) y el resto de lo medido, en [sbx](../integraciones/sbx/comportamiento-de-sbx.md#cómo-se-comporta-de-verdad-sbx-v0550).
- Cómo se sacan con ellos salidas de `claude -p` para las pruebas, en [agent](../protocolos/agent/agent.md).
