---
description: Cómo se prueban el arranque, el bucle y las sesiones de factory (synctest, Run en marcha, sin costura en work y respond, byKind y la red, la cuenta del token sin permiso, gitArgs y pushesInWrites, respuestas perdidas de git-manager y staleTracking, carreras y fallos con ganchos en el clon, paradas, restos de una caída, el orden de efectos del cierre, los fallos y el tope, las dos carpetas de planes)
---

# Pruebas del arranque, del bucle y de las sesiones

Los dobles (`internal/fakes`) y los helpers de entorno que usan están en [fakes.md](fakes.md).

- **Todo lo que espera se prueba dentro de `synctest.Test`**: las esperas de `Run` e `infra` son
  minutos del reloj falso y la prueba acaba enseguida. Se comprueba cuánto ha esperado con
  `time.Since` y en qué momento ha leído contando las llamadas al fake tras `synctest.Wait()`.
- **`Run` en marcha va por `runInBackground`**, que devuelve la función que lo para y comprueba que
  da nil. Con el Engine en marcha, las llamadas se cuentan con `ghCalls` y `agentCalls`, que cogen el
  mutex del fake. `runOnce` lanza una vuelta y exige que `infra` no haya esperado.
- **Las esperas se leen del log**: `waitsOf` e `infraWaits` dan, en orden, las que se han apuntado
  con un mensaje. Una prueba que inyecta errores acaba con `requireSpent`, que mira las
  colas de errores de `fakes.GitHub` y de `fakes.Sandboxes`.
- **`startEnv`** (en [`startup_test.go`](/software-factory/engine/internal/factory/startup_test.go))
  es el entorno de las pruebas de `Start` y `Run`; `started` da la factoría ya arrancada con las
  llamadas y escrituras del arranque borradas, e `issueIn` abre un issue de la persona en una
  columna.
- **Sin costura en `work` y `respond`**: algunas ramas de `Run` y de la vuelta (un `work` que da
  `infra.ErrQuota`, la etiqueta que se quita cuando `work` falla) necesitan que `work` o `respond`
  fallen. Una prueba que lo necesita provoca el error con los fakes (`e.gh.Errs["AddLabel"]` con
  `Lost`, un error en `Cards`) o espera a que `work` lo dé de verdad, con el `work` y el `respond`
  completos. No se añade un campo `func` a `factory` para cambiarlos: sería un mock parcial del
  propio objeto. Una prueba de `factory` no cambia ningún método de `factory`: provoca los errores
  desde `fakes.GitHub`, `fakes.Sandboxes`, git real o el agente falso.
- **Una prueba cuya vuelta llega a `work` necesita agentes**: el `Agent` del fake sirve a todas las
  sesiones de la vuelta, así que se le da uno por tipo con `byKind` (en
  [`turn_test.go`](/software-factory/engine/internal/factory/turn_test.go)), que mira el tipo en el
  `entrada.json` de `spec.Mounts`. `workingAgents` deja una vuelta normal que va bien. Una sesión de
  un tipo que la prueba no espera es un error de la prueba.
- **La red de seguridad es `Verify`**, no un agente: `netDoing` (en
  [`finish_test.go`](/software-factory/engine/internal/factory/finish_test.go)) pone un script que
  escribe una salida, sale con un código y apunta que ha corrido, y comprueba que la orden pedida es
  la de `proyecto.sh verificar`. Los fallos de la VM se inyectan en `e.agents.Errs` (`Exec` o
  `VerifyCommand`).
- **La cuenta del token no tiene permiso en el fake**: `Permission` da `none` a todo login sin
  entrada en `Perms`, también a `fabrica`, que en GitHub tiene `write` porque sube a las ramas. Una
  prueba en la que los comentarios de la cuenta del token sin la marca tienen que entrar como
  respuestas de la persona le da `e.gh.Perms["fabrica"] = "write"`; sin eso se quedan fuera y la
  prueba no mira lo que cree.
- **Que una orden git no se lanza** (por ejemplo, que en `dudas` no se mira si la rama desciende de
  la ronda) se comprueba poniendo con `e.run.hook` un `proc.Runner` que apunta los argumentos de cada
  orden (`gitArgs` en
  [`respond_test.go`](/software-factory/engine/internal/factory/respond_test.go)).
- **El orden subir → comentar se comprueba en `Writes`**: `pushesInWrites` envuelve el `proc.Runner`
  de la factoría y, tras cada orden de `git-manager`, compara las ramas de `origin` y apunta en
  `Writes` `push <rama>` o `delete <rama>`, así los push y los comentarios quedan en la misma lista.
- **Una respuesta perdida de `git-manager` se simula lanzando la orden real y falseando su
  resultado** (`lostAnswer`: el código de un fallo de red). `lostPushAnswer`
  ([`session_test.go`](/software-factory/engine/internal/factory/session_test.go)) la pierde en el
  primer `push`. No se fabrica el error por encima de `gitmanager.Client`: se saltaría la
  clasificación real.
- **La ref de seguimiento vieja se monta aparte**: el `git-manager` real la mueve al subir, y con la
  respuesta perdida de verdad puede no haberse movido. `staleTracking` (en
  [`devbranch_test.go`](/software-factory/engine/internal/factory/devbranch_test.go)) pierde la
  respuesta del primer `update` y devuelve `origin/<rama>` del clon a su valor de antes.
- **Las carreras y los fallos de git se provocan con ganchos en el clon del Engine**, que
  `git-manager` lanza (el git de la SF, no): `cloneHook` y `onPush`, un `pre-push` con la rama en
  `$ref` y `$borrado`, en
  [`finish_test.go`](/software-factory/engine/internal/factory/finish_test.go). Lo que sube el gancho
  va desde el clon de otra persona (`otherPush`), nunca con git sobre el clon del Engine, que está a
  mitad de una orden. Así se prueba:
  - quien sube antes al cerrar, a la rama del issue o a la de desarrollo: `race`, que cuenta los
    push que le quedan por adelantar;
  - un merge que falla sin conflictos: un `pre-merge-commit` que sale con 1;
  - la fusión que no cuadra: un `pre-commit` que mete un fichero en el squash;
  - un borrado de rama rehusado: `refuseDeletes` en `origin`.

  Para cambiar `origin` justo antes de una orden concreta de `git-manager`, `beforeGitManager`.
- **El orden de los efectos del cierre se ve en `Writes` entera**. Tras una carrera o un fallo,
  `requireCloneClean` comprueba que el clon se ha quedado en la rama de desarrollo, sin cambios ni
  commits sin subir y sin más worktrees ni ramas que las de los issues.
- **Una prueba de una carrera exige el motivo exacto y cuántos intentos ha habido**: si solo mira que
  la vuelta falla, pasa también sin el arreglo, porque el intento siguiente falla por otro lado. Se
  comprueba deshaciendo el arreglo a mano y viendo que la prueba falla.
- **La cuenta de fallos y el tope se prueban con un Engine nuevo en cada vuelta** (`e.started`): así
  se ve que salen de la telemetría y sobreviven a un reinicio. Las vueltas de antes no se lanzan: se
  escriben en la telemetría (`writeTurn`, `priorFailures`, con una `iniciada` sin final para una
  vuelta cortada), y la prueba solo lanza la que llega al límite.
- **La respuesta de la persona a `fallos` o `conflictos` se monta como en la web**: `tick` marca la
  casilla en el comentario del fake y `PutCard` mueve la tarjeta a Respondido.
- **Las dos carpetas de planes bajo una ronda `fallos` se montan con `twoFoldersRound`**
  ([`failures_test.go`](/software-factory/engine/internal/factory/failures_test.go)): lleva el
  issue con dos carpetas en su rama por `fallos_max` vueltas que fallan, marca las casillas pedidas
  y lo deja en Respondido. Con otra ronda (`dudas`, `cerrar`, `conflictos`) se monta con
  `answerEnvWith`, que es `answerEnv` con los ficheros del commit de la rama a elegir
  ([`respond_test.go`](/software-factory/engine/internal/factory/respond_test.go)).
- **Para dejar una ronda `fallos` encima de un corte** se pone en la cola de errores del método que
  corta el cierre (`Comment` o `Move`) un 422 por cada vuelta que tiene que fallar y un
  `fakes.Injected{}` (la llamada sale bien) en la que abre cada ronda, en el orden en que llegan las
  llamadas.
- **La parada se provoca cancelando el `ctx` de `Run` desde dentro de la vuelta**, en el punto
  justo, y `Run` tiene que devolver nil (en
  [`cleanup_test.go`](/software-factory/engine/internal/factory/cleanup_test.go)):
  - a mitad de una sesión, desde el «agente» del fake: hace sus commits, llama a `cancel()`, espera
    a `<-ctx.Done()` y devuelve `Failed(143)`;
  - en la verificación, con `Verify = stopScript(...)`;
  - a mitad del merge o antes de un push, con `stopScript` en un gancho del clon (`pre-merge-commit`,
    u `onPush`). `stopScript` escribe en una fifo (`syscall.Mkfifo`) y se queda esperando
    (`exec sleep 60`); una goroutine se bloquea leyendo la fifo y cancela cuando el script escribe, así
    que `proc` mata la orden a mitad. El `t.Cleanup` abre la fifo para escribir sin bloquear, para
    despertar la goroutine si el script no llega a correr.

  `requireStopped` comprueba lo que deja una parada limpia: el worktree en su rama y sin merge ni
  cambios, la etiqueta quitada y la línea final `cortada`.
- **Los restos de una caída se montan a mano antes de `Start`**: `leftWorktree` deja el worktree de un
  issue como lo dejó una vuelta de antes y `leaveACutTurn` le pone commits sin subir, un rebase a
  medias y cambios sin commit. Una vuelta cortada por una caída es una `iniciada` sin final en la
  telemetría (`writeTurn`) y un Engine nuevo. `refuseRemove` hace que un worktree no se pueda borrar,
  bloqueándolo o sin red.
