---
description: Cómo se prueban el arranque, el bucle y las sesiones de factory (synctest, Run en marcha, sin costura en work y respond, byKind y withNet, la cuenta del token sin permiso, gitArgs y pushesInWrites, respuestas perdidas de git y staleTracking, carreras con hookGit, paradas, restos de una caída, el orden de efectos del cierre, los fallos y el tope, las dos carpetas de planes)
---

# Pruebas del arranque, del bucle y de las sesiones

Los fakes (`internal/fakes`) y los helpers de entorno que usan están en [fakes.md](fakes.md).

- **Todo lo que espera se prueba dentro de `synctest.Test`**: las esperas de `Run` e `infra` son
  minutos del reloj falso y la prueba acaba enseguida. Se comprueba cuánto ha esperado con
  `time.Since` y en qué momento ha leído contando las llamadas al fake tras `synctest.Wait()`.
- **`Run` en marcha va por `runInBackground`**, que devuelve la función que lo para y comprueba que
  da nil. Con el Engine en marcha, las llamadas se cuentan con `ghCalls` y `sbxCalls`, que cogen el
  mutex del fake.
- **Las esperas se leen del log**: `waitsOf` e `infraWaits` dan, en orden, las que se han apuntado
  con un mensaje. Una prueba que inyecta errores acaba con `requireSpent`, que mira las
  colas de errores de `fakes.GitHub` y de `fakes.Sandboxes`.
- **`startEnv`** (en [`startup_test.go`](/software-factory/engine/internal/factory/startup_test.go))
  es el entorno de las pruebas de `Start` y `Run`; `started` da la factoría ya arrancada con las
  llamadas y escrituras del arranque borradas, e `issueIn` abre un issue de la persona en una
  columna. Su carpeta de cerrojos es un `t.TempDir()`: el exclusivo del daemon se prueba sin tocar
  `/run/lock`.
- **Sin costura en `work` y `respond`**: algunas ramas de `Run` y de la vuelta (un `work` que da
  `infra.ErrQuota`, la etiqueta que se quita cuando `work` falla) necesitan que `work` o `respond` fallen.
  Una prueba que lo necesita provoca el error con los fakes (`e.gh.Errs["AddLabel"]` con `Lost`, un error
  en `Cards`) o espera a que `work` lo dé de verdad, con el `work` y el `respond` completos. No se
  añade un campo `func` a `factory` para cambiarlos: sería un mock parcial del propio objeto, y los
  únicos fakes son `fakes.GitHub` y `fakes.Sandboxes`. Una prueba de `factory` no cambia ningún método de
  `factory`: provoca los errores desde `fakes.GitHub`, `fakes.Sandboxes`, git real o el agente falso.
- **Una prueba cuya vuelta llega a `work` necesita agentes**: el `Agent` del fake sirve a todas las
  sesiones de la vuelta, así que se le da uno por tipo con `byKind` (en
  [`turn_test.go`](/software-factory/engine/internal/factory/turn_test.go)), que mira el tipo en el
  `entrada.json` copiado al home. `workingAgents` deja una vuelta normal que va bien. Una sesión de
  un tipo que la prueba no espera es un error de la prueba.
- **La red de seguridad no lleva `entrada.json`**, así que `byKind` no la reconoce: una vuelta que
  llega a la red reparte con `withNet` (en
  [`finish_test.go`](/software-factory/engine/internal/factory/finish_test.go)), que mira el
  nombre del sandbox con `sandboxes.ParseName` y da al de verificación el «agente» de la red
  (`netDoing`, que comprueba además la orden).
- **La cuenta del token no tiene permiso en el fake**: `Permission` da `none` a todo login sin
  entrada en `Perms`, también a `fabrica`, que en GitHub tiene `write` porque sube a `issue-N`. Una
  prueba en la que los comentarios de la cuenta del token sin la marca tienen que entrar como
  respuestas de la persona le da `e.gh.Perms["fabrica"] = "write"`; sin eso se quedan fuera y la
  prueba no mira lo que cree.
- **Que una orden git no se lanza** (por ejemplo, que en `dudas` no se mira si la rama desciende de
  la ronda) se comprueba poniendo con `e.run.hook` un `proc.Runner` que apunta los
  argumentos de cada orden git (`gitArgs` en
  [`respond_test.go`](/software-factory/engine/internal/factory/respond_test.go)).
- **El orden subir → comentar se comprueba en `Writes`**: el `proc.Runner` con que la factoría lanza git
  se envuelve (`e.run.hook`) con uno que lanza el git real y apunta en `Writes` de `fakes.GitHub` cada `git push` que sale bien
  (`pushesInWrites`), así los push y los comentarios quedan en la misma lista.
- **Una respuesta perdida de git se simula con un `proc.Runner` que lanza la orden real** y después
  falsea su resultado (`lostPushAnswer` en
  [`session_test.go`](/software-factory/engine/internal/factory/session_test.go), como
  `deleteOnFetch` en `clone_test.go`): el `git push` llega al remoto y el envoltorio devuelve un 128
  con «fatal: the remote end hung up unexpectedly», que `git` clasifica como `*git.RemoteError`. Se
  monta con `e.run.hook` sobre el runner de la factoría. No se envuelve
  `git.Repo` fabricando el error: se saltaría la clasificación real, y git se prueba real.
- **`lostPushAnswer` sola no deja vieja la ref de seguimiento**: el push real mueve
  `origin/<rama>` del clon (ver [git.md](../../integraciones/git/git.md#cómo-se-comporta-de-verdad-git)), y con la
  respuesta perdida de verdad no se movería. Para probar lo que depende de eso (el `Fetch` tras un
  push desde el host, ADR-03 de `managers/workspace/ADR.md`) se envuelve con `staleTracking` (en
  [`devbranch_test.go`](/software-factory/engine/internal/factory/devbranch_test.go)), que devuelve
  la ref a su valor de antes del push.
- **Las carreras se provocan con un gancho antes de cada orden git del clon del Engine**
  (`hookGit` en [`finish_test.go`](/software-factory/engine/internal/factory/finish_test.go)): el
  gancho recibe los argumentos de la orden antes de lanzarla y, en el momento justo, sube algo a
  `origin` desde `work`, como otra persona a la vez que el Engine. Así se prueba:
  - un push rechazado: subir a la misma rama justo antes del `push` del Engine (`racer`, que cuenta
    cuántas veces lo hace);
  - la rama de desarrollo que avanza durante el merge en el host: subir a ella justo antes del primer
    `fetch` de después del push a `issue-N`;
  - la fusión que no cuadra: subir justo antes del `fetch` de después del push de la rama de
    desarrollo;
  - `issue-N` que cambia después de la comprobación: subir antes de la lectura número k de
    `ls-remote … refs/heads/issue-N`;
  - un cierre cortado en un punto: poner `refusePushes` justo antes del primer `--delete`, para que
    falle el borrado de `issue-N` y la vuelta acabe ahí.

  Lo que sube el gancho va con `pushOn`, desde `work`, nunca con git sobre el clon del Engine, que
  está a mitad de una orden. Se monta con `pushesInWrites` debajo, así que los push y los borrados de
  ramas siguen en `Writes`.
- **Una limpieza de git que falla se provoca creando `.git/index.lock` en el clon** justo antes de
  la orden (en el gancho): con el índice bloqueado, `git reset --hard` falla de verdad.
- **El orden de los efectos del cierre se ve en `Writes` entera**: `pushesInWrites` apunta
  `push <rama>` y `delete <rama>`, y los sandboxes de `closeEnv` van envueltos en `removesInWrites`,
  que apunta `remove <sandbox>`. Tras una carrera o un fallo, `requireCloneClean` comprueba que el
  clon se ha quedado solo con la rama de desarrollo y sin squash sin subir.
- **Una prueba de una carrera exige el motivo exacto y que no haya otro intento** (ninguna orden
  `fetch` después de la que falla): si solo mira que la vuelta falla, pasa también sin el arreglo,
  porque el intento siguiente falla por otro lado. Se comprueba deshaciendo el arreglo a mano y
  viendo que la prueba falla.
- **Lo que una función pura recibe ya filtrado se prueba fuera de su tabla**: `closeCommits`
  recibe el log desde la ronda, así que «un `feat(#N)` anterior a la ronda no cuenta» se prueba con
  un issue reabierto de verdad y con `issue-N` igual que la rama de desarrollo; con diferencias, el
  diff ya no cuadra y la prueba no mira el log.
- **La cuenta de fallos y el tope se prueban con un Engine nuevo en cada vuelta** (`e.started`): así
  se ve que salen de la telemetría y sobreviven a un reinicio. Las vueltas de antes no se lanzan: se
  escriben en la telemetría (`writeTurn`, `priorFailures`, con una `iniciada` sin final para una
  vuelta cortada), y la prueba solo lanza la que llega al límite.
- **La respuesta de la persona a `fallos` o `conflictos` se monta como en la web**: `tick` marca la
  casilla en el comentario del fake y `PutCard` mueve la tarjeta a Respondido.
- **Las dos carpetas de planes bajo una ronda `fallos` se montan con `twoFoldersRound`**
  ([`failures_test.go`](/software-factory/engine/internal/factory/failures_test.go)): lleva el
  issue con dos carpetas en `issue-N` por `fallos_max` vueltas que fallan, marca las casillas pedidas
  y lo deja en Respondido. Con otra ronda (`dudas`, `cerrar`, `conflictos`) se monta con
  `answerEnvWith`, que es `answerEnv` con los ficheros del commit de `issue-N` a elegir
  ([`respond_test.go`](/software-factory/engine/internal/factory/respond_test.go)).
- **Para dejar una ronda `fallos` encima de un corte** se pone en la cola de errores del método que
  corta el cierre (`Comment` o `SetColumn`) un 422 por cada vuelta que tiene que fallar y un
  `fakes.Injected{}` (la llamada sale bien) en la que abre cada ronda, en el orden en que llegan las
  llamadas.
- **La parada se provoca cancelando el `ctx` de `Run` desde dentro de la vuelta**, en el punto
  justo, y `Run` tiene que devolver nil (en
  [`cleanup_test.go`](/software-factory/engine/internal/factory/cleanup_test.go)):
  - a mitad de una sesión, desde el «agente» del fake: hace sus commits, llama a `cancel()`, espera
    a `<-ctx.Done()` y devuelve el código 143;
  - antes de una orden git del clon, desde `hookGit` (por ejemplo, justo antes del push de la rama de
    desarrollo, con el squash ya hecho);
  - a mitad del merge en el host, con un hook `pre-merge-commit` que escribe en una fifo
    (`syscall.Mkfifo`) y se queda esperando (`exec sleep 60`); una goroutine se bloquea leyendo la
    fifo y cancela cuando el hook escribe, así que `proc` mata git dentro del hook
    (`stopDuringTheMerge`). El `t.Cleanup` abre la fifo para escribir sin bloquear, para despertar la
    goroutine si el hook no llega a correr.

  `requireStopped` comprueba lo que deja una parada limpia: un `Stop` del sandbox del issue, la
  etiqueta quitada y la línea final `cortada`.
- **Los restos de una caída se montan a mano antes de `Start`**: `leftBox` deja en el fake un
  sandbox como lo dejó una vuelta de antes, `leaveACutTurn` le pone commits sin subir, un rebase a
  medias, cambios sin commit y una compilación ignorada en `target/`, y `boxDir` da su clon. Una
  vuelta cortada por una caída es una `iniciada` sin final en la telemetría (`writeTurn`) y un Engine
  nuevo. `withSandboxes` (en `clone_test.go`) pone el sandbox en marcha en un issue en el bucle con
  su `issue-N`: si no, la limpieza del arranque lo borraría y las pruebas del arreglo del clon
  pasarían sin él.
- **Un `Merge` del host que falla aunque `MergeConflicts` lo daba por limpio** se provoca con un
  hook `pre-merge-commit` que sale con 1 en el `.git/hooks` del clon del Engine: deja el merge a
  medias con `MERGE_HEAD`, como un fallo real (ver [git.md](../../integraciones/git/git.md#cómo-se-comporta-de-verdad-git)).
  `MergeConflicts` no lo ve, porque `merge-tree` no lanza hooks.
