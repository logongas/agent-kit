---
description: Qué hay que respetar del arranque (Start) - qué órdenes comprueba que están, el token con whoami, la rama de desarrollo antes de clonar, lo que la máquina necesita para los agentes, los skills del Brain, la limpieza de lo que dejó una caída, con qué espera cada cosa y que un error que en la vuelta sería del issue espera con el backoff de infra por waitAtStart
---

# El arranque

`Start` ([`startup.go`](/software-factory/engine/internal/factory/startup.go)) comprueba lo
instalado y el token, prepara el clon, la etiqueta, los skills de los agentes y el tablero, y recoge
lo que dejó una caída, antes de que `Run` empiece las vueltas. Lo del clon (qué error es un clon
roto, sus permisos, el arreglo) está en
[`workspace`](/agents_wiki/software-factory/managers/workspace/workspace.md), y los skills que ven
los agentes, en
[`sandboxes`](/agents_wiki/software-factory/managers/sandboxes/sandboxes.md). Aquí va lo que el
arranque comparte con la vuelta.

## Los pasos, en orden

GitHub se toca por las órdenes del kit (ver
[github](/agents_wiki/software-factory/integraciones/github/github.md)), las ramas de los issues por
`git-manager.sh` (ver
[gitmanager](/agents_wiki/software-factory/integraciones/gitmanager/gitmanager.md)) y las VM por
`agent-sandbox.sh` (ver
[agentsandbox](/agents_wiki/software-factory/integraciones/agentsandbox/agentsandbox.md)):

| Paso | Con qué | Si falla |
|---|---|---|
| Las órdenes están (`CheckMachine`): `git`, `gh`, `github-issue.sh`, `github-kanban.sh`, `git-manager.sh` y `agent-sandbox.sh` | `LookPath` | Para: «X no está instalado: lanza agent-kit-install.sh». El instalador no instala `gh`, solo avisa |
| La cuenta del token (`readAccount`): token clásico con `repo`, `project` y `workflow` | `whoami` | Para con un 401, un token no clásico o un scope que falta; si GitHub no responde, espera con el backoff de `infra` |
| La rama de desarrollo existe, antes de clonar (`devOnGitHub`) | `git ls-remote` por la URL | Espera cada `espera_min`, con «mirar si la rama …» también si la URL no responde |
| El clon (`workspace.Prepare`) | `git` | Ver [`workspace`](/agents_wiki/software-factory/managers/workspace/workspace.md) |
| La máquina está lista para los agentes (`checkReady`) | `agent-sandbox.sh setup --check` | Espera cada `espera_min`, con lo que dice la orden |
| El skill `do-software-factory-build` del proyecto (`SKILL.md` y `proyecto.sh`) en `origin/<rama>` | `git` sobre el clon | Espera cada `espera_min` |
| El tablero | `github-kanban.sh ensure` | Espera cada `espera_min`; un tablero ambiguo, también |
| La etiqueta «agente trabajando» | `label create --force` | `waitAtStart` |
| Los skills del Brain, en `<carpeta_trabajo>/brain/skills`, borrando los de antes | El Brain embebido | `waitAtStart` |
| La limpieza (`cleanAtStart`): quitar la etiqueta de todos los issues y borrar los worktrees de los cerrados | GitHub y `git-manager.sh remove` | `waitAtStart`; un worktree que no se puede borrar solo deja un WARN |

Las tres comprobaciones de `checkReady` (la máquina, `do-software-factory-build` y el tablero) se
juntan en un solo motivo, y cada intento vuelve a traer el clon, así que un push que arregla algo se
ve en el intento siguiente. Con `--run-once` no se espera: `Start` da `infra.ErrWouldWait`.

Los worktrees de los issues abiertos se quedan como están, también los de los que están fuera del
bucle: la vuelta de cada issue limpia el suyo antes de empezar. La telemetría no se toca: la línea
`iniciada` sin final ya cuenta como fallo.

## Reglas al tocar el arranque

- **Al arrancar, un error que en la vuelta sería del issue espera**: no hay issue al que culpar, y
  solo paran `checkFatal` y el git local del clon al prepararlo. Por eso un paso nuevo de `Start` que
  hable con fuera va por `waitAtStart` y no por `infra` a secas: con `infra`, un
  `*github.PermanentError` saldría como `*infra.Failure` y pararía el Engine; `waitAtStart` lo
  envuelve en un `*infra.StartupError` y espera. Espera con el backoff de `infra` (1, 2, 5, 10 min),
  no cada `espera_min`.
- **La única excepción que solo deja un WARN y sigue** es el worktree de un issue cerrado que no se
  puede borrar (`removeClosedWorktrees`,
  [`cleanup.go`](/software-factory/engine/internal/factory/cleanup.go)): un worktree bloqueado a mano
  no puede parar el arranque ni todas las vueltas. La infraestructura sí espera.
