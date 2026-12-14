---
description: Cómo está hecho el paquete agentsandbox, el adaptador de agent-sandbox.sh - su interfaz Client (Run, Exec, VerifyCommand, ReadExecResult y CheckSetup), la orden que lanza cada método, su plazo y su salida, qué lleva el resultado de result.json, cómo traduce los códigos de salida a sus errores y cómo se prueba, sin VM y con la prueba de integración.
---

# El paquete agentsandbox: el adaptador de agent-sandbox.sh

Lanza un agente, o una orden, en una VM aislada. El paquete lanza `agent-sandbox.sh` con `proc`, lee el
`result.json` de su [carpeta de resultados](../../../agent-sandbox/contrato.md) y traduce su código de
salida a errores (ADR-08 de [`comun/ADR.md`](../../comun/ADR.md)). Lo usa
[`managers/sandboxes`](../../managers/sandboxes/sandboxes.md), que repite lo que falla por infraestructura: cada
agente va en su VM (ADR-10 de [`comun/ADR.md`](../../comun/ADR.md)). La interfaz y sus tipos están en
[`agentsandbox.go`](/software-factory/engine/internal/integraciones/agentsandbox/agentsandbox.go) y
[`result.go`](/software-factory/engine/internal/integraciones/agentsandbox/result.go).

## Interfaz y correspondencia con la orden

`New(run proc.Runner, cfg Config) Client`. `Config` solo tiene `Command`: un nombre que se busca en el
`PATH` o una ruta; vacío, `agent-sandbox.sh`.

| Método | Orden | Qué da |
|---|---|---|
| `Run(ctx, RunSpec)` | `run --output O --project P --prompt T [--model M] --timeout S --git rw --no-user-config [--skills D]... [--mount D]... [--json-schema F] --no-ask` | `RunResult`, del `result.json` |
| `Exec(ctx, ExecSpec)` | `exec --output O --project P --timeout S -- cmd...` | `ExecResult`, del `result.json` y de `exec.log` |
| `VerifyCommand(output, timeout, cmd)` | `exec --output O --project "$GIT_MANAGER_WORKTREE" --timeout S -- cmd...` | La orden de shell, sin lanzarla |
| `ReadExecResult(output)` | Ninguna: lee el `result.json` de ese `exec` | `ExecResult` |
| `CheckSetup(ctx)` | `setup --check` | El error, con todo su stderr (una cosa que falta por línea) |

## Run

- **`RunSpec`**: las rutas son absolutas. `Output` no existe o está vacía, así que cada ejecución lleva la
  suya. `Timeout` es de al menos 1 s (menos es `ErrUsage` sin lanzar nada) y se redondea a segundos hacia
  arriba. `Env` se añade al entorno de la orden: es la identidad de git del agente.
- **El agente puede hacer commits** (`--git rw`, así que `Project` es la raíz del repositorio o del
  worktree) y **no ve la configuración de Claude de la persona** (`--no-user-config`): solo los skills de
  `Skills`.
- **Plazos**: `Limit` es `Timeout` más 5 min (crear la VM, recoger la conversación y borrarla) y `Grace`,
  60 s, para que la orden pare su VM tras SIGTERM.
- **Salida**: stdout y stderr van juntos a `Log` (`nil`: se descartan) y se guardan sus últimos 64 KiB
  para el error.
- **`RunResult`**: `Status` dice cómo acabó la sesión; `StructuredOutput` va sin validar contra el esquema
  y es `nil` si el agente no la da, también con `completed`; `Commits` va del más antiguo al más nuevo (al
  revés que `git.Log`); los campos de telemetría que la orden no sabe (un plazo vencido, una parada) son
  `nil` o vacíos, y `Error` es el motivo para la persona.

## Exec

Ejecuta una orden, sin agente, en una VM nueva sobre `Project`. Como en `Run`, `Output` no existe o está
vacía, el plazo es de al menos 1 s y los plazos de proceso son los mismos. No lleva `--git rw` (el `.git` va de
solo lectura) ni `--mount`, y `exec` de agent-sandbox no admite `--skills`. La salida de la
orden va a `Log` según sale y queda entera en `ExecResult.Output`, de `exec.log`.

## Errores

Con el `ctx` cancelado sale el error del `ctx`, sin `ErrUnavailable`: la parada no es un fallo de la
orden. **Con error, `Run` y `Exec` devuelven además lo que diga el `result.json`**, si lo hay: con la cuota
agotada o una parada quedan la telemetría y los commits de la sesión. `Exec` clasifica los códigos como `Run`.

| Salida de `run` y `exec` | Error | `result.json` |
|---|---|---|
| 0, 1, 3 | Ninguno: `Status` es `completed`, `failed` o `timeout` | Se lee; si falta o no se entiende, `ErrUnavailable` |
| 2 | `ErrUsage`: un fallo del Engine | No se lee |
| 6 (proyecto ocupado) | `ErrUnavailable` | No se lee |
| 7 | `ErrQuota` | Se lee si está |
| 4, 5, cualquier otra o límite vencido | `ErrUnavailable` | Se lee si está |
| La orden no se puede lanzar | `ErrUnavailable`, que dice que la instala `agent-kit-install.sh` | No se lee |

Con 2 y 6 no hay ejecución: un `result.json` que hubiera en la carpeta sería de otra. El mensaje es el
`error` del `result.json` o, sin él, las últimas 20 líneas de la salida.

`CheckSetup` da `ErrUsage` con un 2 y `ErrUnavailable` con cualquier otro código, si pasa su plazo de
5 min o si no se puede lanzar.

## La verificación

La verificación antes de pasar un issue a Terminado va con `Exec`. La del cierre no la lanza este paquete:
`VerifyCommand` da la orden de shell, con cada argumento
citado, para el `--verificar` de [`git-manager close`](../gitmanager/gitmanager.md), que la ejecuta en su
worktree temporal. No lleva `--git rw` ni `--mount`: el `.git` va de solo lectura. El plazo de `exec` va en
`VerifyTimeout` de `gitmanager.Config`, para que `close` no la corte antes.

- **git-manager solo dice que ha fallado** (cualquier código distinto de 0 es `ErrVerifyFailed`): con
  `ReadExecResult` se distingue la orden que falla (`CommandExitCode`) de un fallo de infraestructura
  (`Status`). Si no hay `result.json` (no ha llegado a lanzarse), el error cumple `ErrUnavailable` y
  `fs.ErrNotExist`.
- **Funciona con el entorno que pone el adaptador de git-manager** (sin la configuración de git de la
  persona), comprobado con VMs de verdad lanzando `git-manager close --verificar` con
  `agent-sandbox.sh exec`.

## Pruebas

- **Sin VM** ([`agentsandbox_test.go`](/software-factory/engine/internal/integraciones/agentsandbox/agentsandbox_test.go)):
  un `proc.Runner` falso que comprueba el argv, el entorno y los plazos y deja en `--output` el
  `result.json` preparado; la cita de `VerifyCommand` se comprueba lanzando la línea con `sh`.
- **Integración**
  ([`integration_test.go`](/software-factory/engine/internal/integraciones/agentsandbox/integration_test.go)):
  un `Run` de verdad con Haiku sobre un worktree temporal, con un skill y un esquema de prueba, que
  comprueba `StructuredOutput`, `Commits` y el autor del commit. Cómo se lanza, en
  [compilar y probar](../../comun/compilar-y-probar.md#tests).
