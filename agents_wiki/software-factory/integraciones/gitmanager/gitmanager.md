---
description: Cómo está hecho el paquete gitmanager, el adaptador de git-manager.sh - su interfaz Client y su Config, qué subcomando lanza cada método, con qué argumentos, entorno y plazos, qué hace Close con la verificación y su salida, cómo traduce los códigos de salida a sus errores y cómo se prueba con el git-manager.sh real.
---

# El paquete gitmanager: el adaptador de git-manager.sh

El git de las ramas de issue que toca el remoto, la rama base o hace merges. El paquete lanza
[`git-manager.sh`](../../../git-manager/git-manager.md) con `proc`, lee su `--json` y traduce su código
de salida a errores (ADR-08 de [`comun/ADR.md`](../../comun/ADR.md)). Lo usa
[`managers/workspace`](../../managers/workspace/workspace.md); el `fetch`, las lecturas y lo que se escribe solo
en local son de [`integraciones/git`](../git/git.md). La interfaz, con el contrato de cada
método y sus tipos, está en
[`gitmanager.go`](/software-factory/engine/internal/integraciones/gitmanager/gitmanager.go).

## Interfaz

`New(run proc.Runner, cfg Config) Client`. `Config` es:

| Campo | Qué es |
|---|---|
| `Command` | Un nombre que se busca en el `PATH` o una ruta; vacío, `git-manager.sh` |
| `Repo` | El clon (la carpeta principal de git-manager), ruta absoluta |
| `Base` | La rama base |
| `Token` | El token de GitHub |
| `Author` | El nombre y el correo de los commits que haga la orden |
| `VerifyTimeout` | El plazo de la verificación de `Close`, que se suma al de la orden |

## Correspondencia con la orden

Todas las órdenes llevan `--repo <clon> --base <base> --json`; `n` es el número del issue.

| Método | Orden | Lo que no sale de la orden |
|---|---|---|
| `Start(n, slug, carpeta)` | `start n SLUG [--carpeta C]` | Sin `carpeta`, el worktree queda junto al clon |
| `Status(n, desde, contiene)` | `status n [--desde SHA] [--contiene SHA]` | `DesciendeDe`, `Contiene` y `Bloques` solo se rellenan si se pregunta |
| `Pull(n)` | `pull n` | |
| `Update(n)` | `update n` | |
| `Continue(n)` | `update n --continue` | |
| `Abort(n)` | `update n --abort` | No devuelve nada más que el error |
| `Push(n)` | `push n` | |
| `Close(n, msg, ficheros, verificar, verifyLog)` | `close n -m MSG [--fichero DEST=ORIGEN]... [--verificar CMD]` | Los `--fichero` van ordenados por destino; un destino con `=` es `ErrUsage` sin lanzar nada, porque la orden parte por el primero |
| `Remove(n, conservarRemota)` | `remove n [--conservar-remota]` | |

## Cómo se lanza

- **Entorno**: el token en `GIT_MANAGER_TOKEN` (nunca en los argumentos), la identidad en `GIT_AUTHOR_*` y
  `GIT_COMMITTER_*`, y lo que aísla de la configuración de la persona y de lo heredado, que la orden no
  hace por sí sola: `GIT_CONFIG_PARAMETERS=`, `GIT_CONFIG_GLOBAL=/dev/null`, `GIT_CONFIG_NOSYSTEM=1`,
  `GIT_TERMINAL_PROMPT=0`, `GIT_ASKPASS=` y, en `GIT_CONFIG_*`, `core.excludesFile` y `core.attributesFile`
  en `/dev/null`, porque `~/.config/git/ignore` y `attributes` de la persona se leen aunque se aísle la
  configuración (ADR-02 de
  [`git/ADR.md`](../git/ADR.md)). La orden de `--verificar` hereda todo esto, menos `GIT_MANAGER_TOKEN`,
  que `git-manager.sh` quita al arrancar.
- **Los ganchos y filtros del repositorio corren**, también en el worktree que escriben los agentes, y
  ven la cabecera del token (ver
  [git-manager](../../../git-manager/arquitectura.md#entorno-de-git)): el adaptador no los corta, al
  contrario que `git.Local` (ADR-13 de [`git/ADR.md`](../git/ADR.md)). El solo lectura de `hooks` y
  `config` en la VM no impide que un agente que quiera escriba uno: es un riesgo aceptado (ADR-13 de
  [`comun/ADR.md`](../../comun/ADR.md)).
- **Plazos**: `Limit` de 10 min y `Grace` de 10 s. `Close` tiene `10 min + VerifyTimeout` y `Grace` de
  90 s, para que la verificación, que puede ser una VM, se pare tras SIGTERM.
- **La salida de `Close`**: stderr, donde van juntos los mensajes de la orden y la salida de la
  verificación, se escribe entero en `verifyLog` (`nil`: se descarta) y se guardan sus últimos 64 KiB
  para el error. Un fallo al escribir en `verifyLog` no corta la orden.

## Errores

Todos llevan delante `git-manager <subcomando> <n>:`. Con el `ctx` cancelado sale el error del `ctx`. El
token se tacha de stderr antes de clasificar.

| Salida | Error | Qué lleva |
|---|---|---|
| 2 | `ErrUsage`: una orden mal lanzada, un fallo del Engine | |
| 3 | `ErrNotFound` | |
| 4 y 5 | `ErrUnavailable` (red o autenticación; falta un requisito) | |
| 10 | `*ConflictError` | `Files`, de `conflictos` del JSON |
| 11 | `ErrBaseOutside` | |
| 12 | `ErrOriginMoved` | |
| 13 | `ErrVerifyFailed` | Las últimas 20 líneas de stderr, con lo que ha escrito la verificación |
| 14 | `ErrNothingToMerge` | |
| 15 | `*DirtyError` | `Files`, sacados del mensaje; `nil` si no los nombra (un merge a medias) |
| 16 | `*MismatchError` | `Squash` y `Files` (`ficheros`), del JSON |
| 1 con `remote:` o `! [remote rejected]` | `*PushRefusedError` | `Lines`: esas líneas |
| 1, otro | Sin clase | La última línea de stderr |
| Otro código, límite vencido, orden que no se puede lanzar o JSON que no se entiende | `ErrUnavailable` | Si no se puede lanzar, dice que la instala `agent-kit-install.sh` |

- **`ErrVerifyFailed` no dice que el código del issue esté mal**: `git-manager.sh` convierte en 13
  cualquier código distinto de 0 de la verificación, también un fallo de infraestructura. Quien verifica
  con [`agentsandbox`](../agentsandbox/agentsandbox.md) lo distingue con `ReadExecResult`.
- **Los mensajes de la orden son parte del contrato**: se reconocen por el prefijo
  `git-manager.sh: error: ` (antes puede haber avisos y la salida de la verificación), y los ficheros del
  15 salen del texto en inglés de `dirtyFiles`
  ([`errors.go`](/software-factory/engine/internal/integraciones/gitmanager/errors.go)). Si se cambia un
  mensaje en `git-manager/`, se mira `errors.go`. Un nombre de fichero que lleve `, ` sale partido.

## Pruebas

Con el `git-manager.sh` real del kit, sobre un origin desnudo en `t.TempDir()`: no hay doble.
`fakes.GitManagerPath(t)` da su ruta (`../git-manager/git-manager.sh` desde la raíz del módulo) y salta la
prueba si no está o si la máquina no tiene bash 4 o git 2.38. Los errores se provocan con git de verdad
(un hook `pre-receive`, una `--verificar` que falla o que sube a la rama base). Los casos en que la orden
no puede o no contesta bien se prueban con un script de `sh` en su lugar
([`errors_test.go`](/software-factory/engine/internal/integraciones/gitmanager/errors_test.go)). El
paquete lleva su `TestMain` con `git.ClearInheritedRepo`.
