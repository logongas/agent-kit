---
description: Qué hay que respetar al tocar Run y la vuelta (etiqueta quitada por el defer de labeled, abandon que solo limpia el worktree y escribe la línea cortada, la VM que para agent-sandbox, el segundo Ctrl-C, f.current vaciado al acabar, recordTurn único que escribe la línea final, afterCut, la ronda fallos con ERROR y nil, el tope entre findFolder y bringDevBranch, la espera readDelay y stopped por nilerr)
---

# El bucle y la vuelta

`Run` ([`loop.go`](/software-factory/engine/internal/factory/loop.go)) elige un issue y lanza su
vuelta ([`turn.go`](/software-factory/engine/internal/factory/turn.go)). Esta página recoge lo que
hay que respetar al tocar los dos. Las reglas que son de un manager están en su página:

- Qué es infraestructura (`infra.Classify`) y los dos backoffs:
  [`infra`](/agents_wiki/software-factory/managers/infra/infra.md).
- El worktree de cada issue y lo que se hace con su rama:
  [`workspace`](/agents_wiki/software-factory/managers/workspace/workspace.md).
- `CloseCut`, que salta el issue con un `*infra.Failure` y lo apunta como WARN:
  [`issues`](/agents_wiki/software-factory/managers/issues/issues.md).

## Reglas al tocar el bucle y la vuelta

- **La etiqueta la quita el `defer` de `labeled`** (ADR-02), registrado antes de `AddLabel`. `work`,
  `respond` y `abandon` no la quitan.
- **`abandon`** ([`cleanup.go`](/software-factory/engine/internal/factory/cleanup.go)) corre siempre
  que la vuelta acaba con error o la corta la parada, con un contexto que no se cancela y 2 minutos
  (`abandonLimit`). Cancela el merge a medias del worktree, tira sus cambios sin commitear y, si la
  vuelta tiene su línea `iniciada` sin final, escribe `cortada`. Con `infra.ErrQuota`, `Run` sigue
  sin pasar por `Start`, así que el worktree tiene que quedar limpio. No sube nada: los commits sin
  subir que queden los tira la vuelta siguiente del issue antes de empezar (`restoreWorktree`).
- **A la VM de un agente no hay que hacerle nada al parar**: `agent-sandbox.sh` la para al recibir
  SIGTERM, que llega al cancelarse el contexto de la vuelta.
- **Un segundo Ctrl-C no acorta la parada**: el `signal.NotifyContext` de `run`, en
  [`main.go`](/software-factory/engine/cmd/software-factory/main.go), sigue cogiendo SIGINT y SIGTERM
  hasta que `run` vuelve (su `stop` va en un `defer`), así que la segunda señal no hace nada. Solo un
  `kill -9` corta los 2 minutos de `abandonLimit`, y cuenta como caída: la vuelta a medias es un
  fallo del issue. Los [detalles del Engine](/software-factory/DETALLES.md#parar) lo dice así.
- **`f.current` es la vuelta en curso y se vacía en cuanto acaba**: `turn` lo vacía cuando `labeled`
  acaba sin error, y `abandon` cuando acaba con error. Si una vuelta buena lo dejara puesto, una
  parada en la espera de `Run` o una vuelta siguiente que falla antes de elegir limpiarían el worktree
  de la anterior y escribirían sobre su telemetría. Una salida nueva de `turn` sin error tiene que
  vaciarlo.
- **El cuerpo del issue elegido lo lee `readBody` en `labeled`, después de `afterCut`** y antes de
  `work` o `respond`: `OpenIssues` no lo trae (ADR-17 de `integraciones/github/ADR.md`). Si no se puede
  leer, la vuelta falla y cuenta para `fallos_max`.
- **La línea final de la vuelta la escribe solo `recordTurn`, desde `labeled`**: `work` y `respond`
  solo devuelven cómo acaba la vuelta (nil, un `*infra.Failure`, `infra.ErrQuota`…) y nunca llaman a
  `t.end`. Una salida nueva de `work` o `respond` devuelve su error; `abandon` sigue escribiendo
  `cortada` con la parada o `infra.ErrWouldWait`.
- **Tras `fallos_max` fallos con el último una caída, `afterCut` da el fallo de la vuelta sin lanzar
  nada** (ADR-18): una vuelta cortada nunca llega a `recordTurn`, que es el único que abre la ronda
  `fallos`. Va en `labeled` después de `MarkWorking` y antes de `work` y `respond`, así que también
  antes de `resumeCut` y del tope; solo salta si el último fallo tiene el motivo
  `telemetry.ReasonCut`, y su motivo (`reasonAfterCut`) es otro, para que la vuelta siguiente no
  vuelva a abrir la ronda. Si se cambia uno de los dos motivos, la ronda se abriría en cada vuelta.
- **`recordTurn` escribe primero la línea `fallo` y después abre la ronda `fallos`** (ADR-15): la
  cuenta sale de la telemetría, con la línea de esta vuelta. Un error del issue al abrirla se apunta
  como ERROR y la vuelta devuelve nil; solo suben la parada y `infra.ErrWouldWait`, y con ellas
  `abandon` no escribe `cortada`, porque la línea final ya está. La marca de esa ronda sale de
  `RemoteSHA` (la rama del issue o, si la persona la ha borrado, la de desarrollo), nunca del clon.
- **El tope se mira en `work` entre `findFolder` y `bringDevBranch`**: después de
  `ensureIssueBranch`, que deja la rama y trae el clon, para que la marca lleve el
  `origin/<rama del issue>` de ahora (también lo que la persona haya subido), y antes de traer la rama
  de desarrollo y de lanzar ningún agente, que la vuelta que abre la ronda no necesita. Puede leer el
  SHA del clon porque entre ese momento y la ronda no se sube nada (a diferencia de la ronda `fallos`,
  ADR-15).
- **`ensureIssueBranch` limpia el worktree antes de `Start`**: `Start` y lo que viene después no
  admiten un worktree movido de su rama, y traer la rama de desarrollo subiría commits que no han
  pasado por `land`.
- **Tras una vuelta trabajada, `Run` espera `readDelay`** (ADR-01). Cubre lo que lee la vuelta
  siguiente, no lo que se lee dentro de la misma vuelta justo después de escribir (ver
  [el retraso de las lecturas](../../integraciones/github/github.md#retraso-de-las-lecturas-después-de-escribir)).
- **`Run` mira la parada con `stopped(ctx)`, no con `ctx.Err()`**: con la parada devuelve nil a
  propósito, y el linter `nilerr` lo marca si se ve tras `ctx.Err()`. No se pone `//nolint` (ver
  [compilar y probar](../../comun/compilar-y-probar.md)).
