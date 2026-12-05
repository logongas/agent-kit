---
type: tecnico
title: Tarea 25 · Bucle Run, esperas y pasos 1-5 de la vuelta
description: Run con backoff y abandon siempre que turn falla, infra que repite la operación, classify y asFailure, errWouldWait, cerrojo del daemon, comprobación de do-proyecto, lectura única del tablero con boardOp, sincronizar, cerrar los issues abiertos en Hecho, elegir, línea iniciada, etiqueta y --run-once.
---

# Tarea 25 · El bucle: `Run`, esperas y principio de la vuelta

## Objetivo

Poner en marcha el bucle de verdad:

- cada vuelta comprueba el daemon y `do-proyecto`;
- lee el tablero una vez, sincroniza, cierra los cierres cortados en Hecho y elige issue;
- escribe la línea `iniciada`, pone la etiqueta y llama a un `work`/`respond` vacío.

Duerme si no hay trabajo y, ante un fallo de infraestructura, repite la misma operación con *backoff*, sin pararse nunca.

## Depende de

Tarea 24.

## Qué hay que hacer

1. **`loop.go` `Run`** (arquitectura §6 «Vuelta»):
   ```go
   for ctx.Err() == nil {
       worked, err := f.turn(ctx)
       if err != nil || ctx.Err() != nil {
           // Siempre: deshacer lo que la vuelta dejó a medias y, si su línea
           // iniciada no tiene final, escribir cortada (especificación §6.10).
           f.abandon(context.WithoutCancel(ctx))
       }
       switch {
       case ctx.Err() != nil:
           return nil
       case errors.Is(err, errWouldWait): // solo con --run-once
           return err
       case err != nil && f.opts.RunOnce: // errQuota con --run-once: lo que esperaría sale con 1 (especificación §2.1)
           return err
       case err != nil: // errQuota, o un error antes de elegir issue: esperar y volver a empezar
           f.log.Error("vuelta sin terminar", "err", err)
           f.backoff.wait(ctx, err)
           continue
       }
       if f.opts.RunOnce { return nil }
       if !worked { sleep(ctx, f.cfg.Wait) }
   }
   ```
   - `Run` llama a `abandon` **siempre** que `turn` acaba con error (arquitectura §8, decisión 31 del diseño): ninguna salida de `turn` deja una vuelta a medias.
   - `backoff`: 1, 2, 5 y 10 minutos, y después 10; con `*github.RateLimitError`, hasta `Reset` + 5 s. Vuelve a 1 cuando la operación sale.
   - `sleep` con `select` sobre `ctx.Done()`.
   - Con `--run-once` sale con 0 tras una vuelta, también si no hay issues.
   - Con `--run-once` y `errQuota`, no espera: `Run` devuelve el error y `main` sale con 1 (especificación §2.1). La línea final ya es `cuota`, así que `abandon` no escribe `cortada`.
2. **`retry.go` `infra`** (arquitectura §7 clase 2, decisión 13): toda operación con fuera de la vuelta (GitHub, git contra GitHub, sbx, docker) va dentro de
   ```go
   func (f *factory) infra(ctx context.Context, what string, op func(context.Context) error) error
   ```
   - Repite **la misma operación** hasta que sale, se acaba `ctx` o el error no es de infraestructura. No hay vueltas perdidas: la vuelta sigue donde estaba.
   - `classify(err) errClass`, pura: infraestructura, del issue o de parar. La infraestructura es una **lista cerrada** (arquitectura §7 clase 2): errores de GitHub que no son `PermanentError` (5xx, red, 401 con `ErrUnauthorized`, cupo; `*github.BoardGoneError` tras el segundo intento de `boardOp`), `*git.RemoteError`, `sandbox.ErrUnavailable` con sbx sin responder, docker y los límites de las órdenes cortas.
   - `*github.PermanentError` (422, 404 de algo que debía existir) → `*failure{"GitHub <código>: ..."}`, sin esperar. `*git.PushRefusedError` → `*failure{"push rechazado por GitHub: <mensaje>"}`, sin reintentar. El tipo `failure` (solo `reason` y `Error()`) se crea aquí, en `failures.go`; la tarea 32 hace el resto.
   - **`asFailure(err) error`** (`failures.go`): con el issue elegido, convierte en `*failure{err.Error()}` todo error que no sea infraestructura conocida, `errQuota`, `errWouldWait` ni ctx (especificación §6.9 «Regla general», decisión 41). La usan `work` y `respond` (tareas 27 y 30).
   - Espera con `backoff` y apunta cada espera con su motivo en el log. Un 401 se reintenta y el log dice que el token no vale.
   - **Suelta el cerrojo compartido del daemon mientras espera** y lo vuelve a coger antes de reintentar; si la orden falló porque el daemon pide reinicio, lo reinicia antes con el exclusivo, después de volver a mirar `DaemonNeedsRestart` (decisión 10).
   - Con `--run-once`, en vez de esperar devuelve `errWouldWait`, que sube hasta `Run`. `main` sale con 1. No cuenta en ningún issue (especificación §2.1).
   - Las operaciones de `Start` con fuera que no son comprobaciones de `waitReady` (clon, etiqueta, plantilla) pasan también a ir dentro de `infra` (arquitectura §6 «Arranque» paso 2).
3. **`cleanup.go` `abandon`**, primera versión (la completa la tarea 33): con `context.WithoutCancel`,
   - `ResetHard origin/<rama>` si había un squash sin subir;
   - quitar la etiqueta del issue en curso (`f.current`);
   - si la vuelta tiene su línea `iniciada` sin final, escribir la línea final `cortada` (no cuenta, especificación §9.3);
   - no sube nada.
4. **`board.go` `boardOp`** (arquitectura §6 «Tablero desaparecido», decisión 32 del diseño): `Cards`, `AddCard` y `SetColumn` van por `boardOp`. Con `*github.BoardGoneError`, llama otra vez a `EnsureBoard(columns(brain))`, guarda el `Board` nuevo y repite la operación una vez. Si vuelve a fallar, es infraestructura y el log dice qué falta (proyecto, campo `Status` u opción).
5. **`turn`**, pasos 1-5 de especificación §6.2 y la línea `iniciada`:
   - Daemon (decisión 10): `DaemonNeedsRestart` sin cerrojo. Si hace falta, `lock.Exclusive` del daemon, volver a mirar, reiniciar solo si sigue haciendo falta, soltar y apuntarlo. Después `lock.Shared` hasta el final de la parte que usa sandboxes (se suelta al acabar la vuelta y mientras `infra` espera).
   - `ensureTemplate`: si la plantilla falta, ha cambiado el hash o tiene más de 7 días; al empezar la vuelta esta factoría no tiene agentes en marcha (decisión 11). Si no se puede construir y hay una anterior, sigue con ella.
   - `do-proyecto` en `origin/<rama>` (tras `Fetch`). Si falta, no se coge ningún issue: log claro y `worked = false`. Con `--run-once`, devuelve `errWouldWait` y `main` sale con 1 (especificación §6.2 paso 2).
   - `Cards` (por `boardOp`) + `OpenIssues` una sola vez; `syncBoard`; limpieza; `pick` con `canWrite` cacheado **por vuelta** y `isPhase` = `brain.IsPhase`.
   - `syncBoard` **no** va dentro de `infra` (excepción a la decisión 13): solo escribe un reflejo, así que un fallo se apunta en el log y la vuelta sigue (especificación §6.2.3).
   - **Limpieza** con esa misma lectura (especificación §6.2 paso 4): un issue **abierto con la tarjeta en Hecho** cuyo último comentario de la fábrica (`comment.IsFactory`) es «Cerrado» o «Cerrado sin fusionar» (`comment.Closing`) se cierra: completado o *not planned*, según el comentario. Si el último es otro, lo ha movido la persona y no se toca. Los sandboxes de esta limpieza son de la tarea 33.
   - Un `*github.PermanentError` en estos pasos, antes de elegir issue, no tiene issue al que culpar: `turn` lo devuelve como error, `Run` lo trata como infraestructura (espera con `backoff`) y el log lo apunta claro.
   - Sin candidatos: «no hay issues» en el log y `worked = false`.
   - Con el issue elegido, **la línea `iniciada`** (`telemetry.Started`) en `issues/<N>/telemetria.jsonl`, con el `tipo` de la vuelta (especificación §6.2, §9.3). `turnCtx` la marca como abierta: la cierran `work`/`respond` con la línea final o `abandon` con `cortada`.
   - `turnCtx` (arquitectura §6):
     - issue, nombre del sandbox;
     - `carpeta_issue`, vacía aquí: la calculan `work` y `respond` después del `Fetch` (tareas 27 y 30), para que un `*failure` suyo pase por la línea de vuelta;
     - tipo de vuelta (`normal` o `respuesta`);
     - número de vuelta con `telemetry.NextTurn` (mira también las `iniciada`);
     - si su línea `iniciada` sigue sin final;
     - logger `With("issue", n)`;
     - `telemetry.Log` en `issues/<N>/telemetria.jsonl`;
     - permisos cacheados;
     - fase anterior (la columna).
   - Etiqueta `agente trabajando` con un `defer` que la quita con `context.WithoutCancel`.
   - Llama a `f.respond(ctx, t)` si es Respondido o a `f.work(ctx, t)` si no. Aquí se dejan como métodos que escriben en el log la línea final `bien` y devuelven nil; las tareas 26-32 los rellenan.
6. **`main`**: tras `Start`, `Run`. Sale con 0 si `Run` devuelve nil y con 1 si devuelve `errWouldWait` o `errQuota` (solo con `--run-once`).

## Fuera de esta tarea

- La limpieza de sandboxes del paso 4 y el resto de `abandon` (tarea 33).
- `work` y `respond` (tareas 27-32), con la carpeta del issue y el tope.

## Cómo se prueba que está hecha

```bash
go test ./engine/internal/factory/...
golangci-lint run
```

Con fakes y `testing/synctest`:

- [x] Sin issues y `RunOnce` → una vuelta y nil, sin dormir.
- [x] Error de GitHub con `RunOnce` (en `Cards`, y en un `work` de prueba con la etiqueta ya puesta) → `Run` devuelve `errWouldWait` enseguida, sin esperar; en el segundo caso, con la etiqueta quitada y la línea final `cortada`. `main` saldría con 1.
- [x] `RunOnce` sin `do-proyecto` en la rama de desarrollo → `errWouldWait`; `main` saldría con 1.
- [x] `Run` llama a `abandon` con cualquier error de `turn` (`errWouldWait`, `errQuota`, error antes de elegir issue); con `errQuota` no escribe `cortada`.
- [x] Issue elegido → línea `iniciada` con su `vuelta` y su `tipo`, antes de `work`/`respond`.
- [x] Sin issues y sin `RunOnce` → duerme `espera_min` y vuelve a mirar.
- [x] `Cards` falla tres veces y sale a la cuarta → `infra` espera 1, 2 y 5 min y la vuelta sigue en la misma operación, sin empezar otra; el siguiente fallo vuelve a esperar 1.
- [x] `RateLimitError` con `Reset` dentro de 17 min → espera 17 min y 5 s.
- [x] `*github.PermanentError` con un issue ya elegido → `*failure`, sin esperar; `*git.PushRefusedError` → `*failure` con el mensaje.
- [x] `classify` y `asFailure`, con una tabla: un error sin clase es `*failure`; infraestructura, `errQuota`, `errWouldWait` y ctx pasan tal cual.
- [x] Tablero borrado con el Engine en marcha (`Cards` da `*github.BoardGoneError`) → `EnsureBoard` otra vez y `Cards` repetida una vez; si vuelve a fallar, espera de infraestructura con el motivo en el log.
- [x] Issue abierto en Hecho con «Cerrado» como último comentario de la fábrica → se cierra como completado; con «Cerrado sin fusionar» → *not planned*; con otro último comentario → no se toca.
- [x] `*github.PermanentError` en `Cards` (antes de elegir issue) → no culpa a ningún issue: `Run` espera con `backoff` y lo apunta en el log.
- [x] `syncBoard` con una escritura que falla → se apunta, sin esperar, y la vuelta sigue hasta `pick`.
- [x] Mientras `infra` espera, el cerrojo compartido del daemon está suelto (otro proceso puede cogerlo exclusivo).
- [x] Un `work` que devuelve `errQuota` → `Run` espera con `backoff` y hace otra vuelta; con `RunOnce`, devuelve el error sin esperar.
- [x] Sin `do-proyecto` → no se elige nada aunque haya candidatos.
- [x] Con un Pendiente → se pone la etiqueta, se llama a `work` y se quita la etiqueta al final, también si `work` devuelve error.
- [x] Con daemon que necesita reinicio → se reinicia con el cerrojo exclusivo (comprobado en un fichero de cerrojo de `t.TempDir()`).
- [x] `canWrite` se llama una vez por login y vuelta.

## Cambios respecto al plan

- **De la tarea 24**:
  - `Factory` (`factory.go`) solo tiene `Start`: esta tarea le añade `Run`, con su implementación, y `main` lo llama tras `Start`.
  - El arranque espera con `waitFor` (cada `espera_min`, sin `backoff`; también con `*github.RateLimitError`). Aquí pasan a `infra` las esperas de infraestructura del arranque: el clon (`*git.RemoteError`, `git.ErrLimit`), `Account` sin red o sin cupo (hasta `Reset` con `*github.RateLimitError`), la etiqueta y la plantilla. Las comprobaciones que esperan (`anthropic`, daemon, `origin/<rama>`, `do-proyecto`, tablero ambiguo) siguen cada `espera_min`.
- **Los límites de las órdenes cortas** (de la tarea 04): `proc.Run` da un error sin tipo cuando vence un límite (con `Result.LimitHit`), y `classify` no ve el `Result`. Los paquetes de borde lo convierten en un error que entra en la lista cerrada: `sandbox.ErrUnavailable` para las órdenes `sbx` (tarea 20), el que elija `git` (tarea 14) y el de `docker build` (tarea 22). `classify` reconoce esos, no el error de `proc`.
  - **Elegido en la tarea 14**: `git.ErrLimit` (centinela, con `errors.Is`), para cualquier orden git, también las que hablan con el remoto. No es `*git.RemoteError`, que sigue siendo solo red o autenticación: `classify` reconoce los dos como infraestructura.
  - **Elegido en la tarea 22** (por decisión de la persona): docker no tiene error propio. Todo fallo de `BuildTemplate` (`docker build`, también su límite de 60 min, `docker image save`, `sbx template load` y el tar de la imagen en la carpeta temporal) envuelve `sandbox.ErrUnavailable`, cuyo texto pasa a «sbx, docker o una orden del Engine en el sandbox ha fallado» (arquitectura §3.11). `BuildTemplate` se llama sin issue elegido, así que su `ErrUnavailable` es infraestructura sin preguntar a `Exists`. Solo un fallo al montar el contexto desde el `fs.FS` del Brain sale sin él.
- **Los errores de GitHub que son infraestructura** (de la tarea 16): un `classify` puro no sabe que un `*url.Error`, un 5xx o un error GraphQL sin clase vienen de GitHub. `github` envuelve todos los de infraestructura (5xx, red, plazo vencido, error GraphQL desconocido, 401) con el centinela `github.ErrUnavailable` (un 401 lleva además `ErrUnauthorized`), y `classify` lo reconoce con `errors.Is`. `*github.RateLimitError` y `*github.BoardGoneError` no lo llevan; un `ctx` cancelado sale tal cual, sin él.
  - Cada petición HTTP a GitHub tiene un plazo de 60 s dentro de `github`. Su error cumple también `errors.Is(err, context.DeadlineExceeded)`, así que la parada no se deduce del error: la decide `infra` mirando su propio `ctx.Err()`. Prueba de `infra`: un plazo vencido de GitHub con el `ctx` vivo se reintenta (y con el issue elegido no da `*failure`); con el `ctx` cancelado sale sin esperar.

- **De la tarea 19** (ver su «Resultado»):
  - `EnsureBoard` también puede dar `*github.BoardGoneError` (el proyecto no tiene campo `Status`, desaparece mientras se prepara, o GitHub rechaza una de sus escrituras con un 404 o un 422, también `VALIDATION`). Dentro de `boardOp`, que llama a `EnsureBoard`, eso es «vuelve a fallar»: infraestructura con el motivo en el log.
  - Un id de opción de `Status` que no es del campo (lo que deja una opción borrada, comprobado también con una borrada de verdad) llega de GitHub como un error GraphQL `VALIDATION`, que `github` clasifica como 422 y, en el tablero, como `*github.BoardGoneError` (arquitectura §3.10, cambiado en la tarea 19 por decisión de la persona): `boardOp` sí rehace el tablero en ese caso.
  - Un `NOT_FOUND` de un issue o de una tarjeta que ya no existen en `AddCard` o `SetColumn` también es `*github.BoardGoneError`: `boardOp` rehace el tablero sin necesidad y repite con el mismo id, y el segundo fallo es infraestructura.
  - **Confirmado con la e2e de la tarea 19**: GitHub tarda en enseñar lo recién escrito (medido: hasta 5 s en `OpenIssues` y hasta 3 s en `Cards`). Riesgo: la lectura única del tablero de la vuelta (`Cards` + `OpenIssues`) puede no ver un `SetColumn` o un `AddCard` de la vuelta anterior, ni un issue recién creado, y el `EnsureBoard` de `boardOp` justo después de mover una tarjeta puede no ver que usa una opción sobrante y borrarla. Cómo se resuelve se decide en esta tarea.

- **Hecho en la tarea 25** (decidido al implementarla; solo las dos últimas, por decisión de la persona, cambian `especificacion.md` y `arquitectura.md`):
  - **Pruebas que necesitan que `work` falle** (decidido por el `decididor` por consenso): `work` y `respond` son métodos stub sin costura para las pruebas (un campo `work func(...)` en `factory` sería un mock parcial del propio objeto, contra arquitectura §5). Lo que se provoca con los fakes se prueba aquí: el error de GitHub con la etiqueta ya puesta, con `errs["AddLabel"]` con `lost` (la etiqueta se pone, la respuesta se pierde, `infra` da `errWouldWait`, el `defer` la quita y `abandon` escribe `cortada`); las ramas de `Run` con error, con un `*github.PermanentError` en `Cards`. Pasan a otras tareas, donde el error sale de verdad: «un `work` que devuelve `errQuota`» (backoff y otra vuelta; con `RunOnce`, `Run` lo devuelve sin esperar), «`abandon` no escribe `cortada` con `errQuota`» y «la etiqueta se quita también si `work` devuelve error» → tarea 27; lo mismo con `respond` → tarea 30; «error de GitHub con `RunOnce` dentro de `work`» → tarea 33.
  - **La etiqueta la quita el `defer` de la vuelta, no `abandon`**: el `defer` se registra antes de `AddLabel` (si su respuesta se pierde, la etiqueta puede estar puesta) y la quita con `context.WithoutCancel` en toda salida, también con error o parada; `abandon` corre después, así que quitarla allí otra vez sería una llamada de más. La quita sin `infra` (con la parada no se puede esperar a GitHub): si falla se apunta, y la quita la vuelta siguiente del issue o la limpieza del arranque.
  - **`abandon` usa `cleanClone`** (la limpieza del clon de `Start`) para el squash sin subir: hace también `MergeAbort` y `SwitchDev` de un merge en HEAD separado, que la tarea 33 pedía; con un límite de 2 min. No sube nada.
  - **Un `*failure` al poner la etiqueta** (un `*github.PermanentError` de `AddLabel`) escribe la línea final `fallo` con su motivo y la vuelta acaba sin error: con el issue elegido, todo error es del issue (decisión 41).
  - **`infra` lleva su propio `backoff` en cada llamada**; el campo `backoff` de `factory` es solo el de `Run` entre vueltas con error, y vuelve a 1 cuando una vuelta acaba bien. Si los compartieran, una operación que sale en una vuelta pondría a 1 la espera de la cuota, que dejaría de crecer.
  - **Si falla una orden de sbx** (`sandbox.ErrUnavailable`), `infra` suelta el cerrojo compartido del daemon, mira `DaemonNeedsRestart` y, si lo reinicia (con el exclusivo, mirando otra vez con él), repite sin esperar, también con `--run-once`. Reinicia como mucho una vez por llamada a `infra`: si la orden sigue fallando tras reiniciar, espera como cualquier fallo de infraestructura (sin esto, un daemon que siempre dice que hay que reiniciarlo daría un bucle sin esperas). `restartDaemon` devuelve si ha reiniciado.
  - **`infra` envuelve con la operación el error del issue** (`<operación>: <motivo>` en un `*failure`), para que el log y la línea `fallo` digan dónde falló.
  - **`classify` toma `sandbox.ErrUnavailable` siempre por infraestructura**: con el issue elegido, quien usa el sandbox pregunta antes a `Exists` y, si sbx responde, ya devuelve `*failure` (tarea 26).
  - **Las esperas del arranque pasan a `infra`, con lo que manda la tarea 24**: la etiqueta, la plantilla y el borrado de sandboxes tras el arreglo van por `waitAtStart`, que es `infra` tomando por infraestructura (`*startupError`) lo que la vuelta tomaría por un error del issue: un `*github.PermanentError` de `EnsureLabel`, un error sin clase de `removeSandboxes`, y en `ensureTemplate` los de `brain.Template()`, `lock.Exclusive` o la construcción sin plantilla anterior. Así siguen esperando (task24.md, «Esperas del arranque»: solo paran `checkFatal` y el git local del clon), ahora con `backoff` y no cada `espera_min`; con `--run-once`, `errWouldWait`. Se descartó dejarlos fatales, que cambiaba la tarea 24 sin decisión de la persona.
  - **El 401 de `Account` al arrancar sigue parando** (especificación §6.1, paso 3): dentro de `infra` va como `fatalError`, que no deja ver el error de dentro. `fatalCloneError` pasa a llamarse `fatalError`.
  - **`turnCtx` sin `carpeta_issue`**: ningún código de esta tarea la usa; la añade la tarea 27 con `issueFolder`.
  - **`telemetry.Ended`** (nueva, junto a `Started`): la línea final de una vuelta.
  - **Espera de 20 s entre vueltas** (*cambiado en la tarea 25 por decisión de la persona*, a propuesta del `decididor`): tras una vuelta que ha trabajado, `Run` espera `readDelay` (20 s) antes de la siguiente, por el retraso de las lecturas de GitHub (medido en la tarea 19). Con `--run-once` no espera y la parada corta la espera. Cambia el fragmento de `Run` de arquitectura §6 y añade «Entre vueltas» a especificación §6.2.
  - **`closeCut` salta el issue con un error permanente** (*cambiado en la tarea 25 por decisión de la persona*): un `*failure` (un `*github.PermanentError`) al leer los comentarios o al cerrar un issue con el cierre cortado se apunta con un WARN (issue, operación y error) y ese issue se salta; la vuelta sigue con los demás hasta `pick`. Sin comentario ni telemetría. Los fallos de infraestructura siguen en `infra`. Antes paraba todas las vueltas. Anotado en especificación §6.2 paso 4 y arquitectura §6.

## Referencias

- `../especificacion.md` §2.1, §6.2 pasos 1-5 y la línea `iniciada`, §6.9 (regla general, infraestructura, tablero borrado y cuota), §6.10, §8.6, §9.3, decisiones 41, 46 y 49.
- `../arquitectura.md` §3.12 (`board.go`, `cleanup.go`), §6 «Vuelta», «Tablero desaparecido» y la tabla de funciones puras (`classify`), §7 clases 2 y 3, §8, decisiones 10, 11, 13, 31, 32 y 36.

## Al terminar

- `go test ./...` y `golangci-lint run` en verde.
- `/do-git-commit` y marcar la tarea en `../task.md`.
