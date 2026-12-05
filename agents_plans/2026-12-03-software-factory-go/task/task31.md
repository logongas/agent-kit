---
type: tecnico
title: Tarea 31 · Cierre y descarte
description: closeIssue con traer la rama de desarrollo, squash con la telemetría, red de seguridad antes del push, tres intentos de push, comprobación (ronda fallos si no cuadra) y finishClose repetible con el issue cerrado lo último, cierre o descarte cortado; discard con Cerrado sin fusionar.
---

# Tarea 31 · Cierre y descarte

## Objetivo

Fusionar un issue terminado en la rama de desarrollo con un squash, con las mismas garantías que hoy:

- red de seguridad antes del push;
- reintentos si alguien sube a la vez;
- comprobación de la fusión;
- cierre con la telemetría.

Y descartar un issue cerrándolo sin fusionar.

## Depende de

Tareas 11, 29 y 30.

## Qué hay que hacer

En `finish.go` (especificación §6.5; arquitectura §6):

1. **`closeIssue(ctx, t)`**, un bucle de **hasta tres intentos** sobre los pasos 1-4. En cada salida con fallo **antes del push** de `<rama>` se ejecuta `undo := func() { repo.ResetHard(ctx, "origin/"+rama) }`. Las operaciones con GitHub van dentro de `infra` (`Push` mira antes `RemoteSHA`). Nada se fuerza. Pasos:
   1. `Fetch`. `files := MergeConflicts("origin/issue-N", "origin/<rama>")`:
      - con conflictos → ronda `conflictos` «al cerrar» (`ConflictData.AtClose` y `Files` con esa lista, los dos SHA en la marca), Humano y fin;
      - si no, merge en HEAD separado (`Detach(origin/issue-N)`, `Merge origin/<rama>`; el clon no tiene ramas locales `issue-N`, arquitectura §3.9), `Push("HEAD", "issue-N")`, solo avance rápido, y `SwitchDev`;
      - `ErrRejected` de ese push (alguien ha subido a `issue-N`): `SwitchDev` y otro intento desde el paso 1, que cuenta en los tres; `*git.PushRefusedError`: `SwitchDev` y `*failure` con el mensaje, sin más intentos.
   2. En `<rama>` (igual que `origin/<rama>`), `SquashCommit("origin/issue-N", "feat(#N): <título exacto>", {<carpeta_issue>/telemetria.jsonl: copia de issues/<N>/telemetria.jsonl})`, con la `carpeta_issue` de la vuelta (`t.folder`, la misma ruta que ignora `closeAlreadyPushed`). Con `ErrEmptySquash`:
      - si `closeAlreadyPushed` (hay un `feat(#N)` **posterior a la ronda**): es un cierre cortado y se sigue en el paso 5;
      - si no, `*failure{"nada que fusionar"}`.
   3. **`safetyNet(<rama>, "refs/heads/<rama>")` antes del push** (tarea 29): el sandbox trae la rama local del clon del Engine. Si falla:
      - `undo`;
      - comentario `Verification` (rama `<rama>` con el squash);
      - **Pendiente**;
      - fin.
   4. `Push(<rama>, <rama>)`, solo avance rápido. Con `ErrRejected`: `undo` y otra vez al paso 1. Tres rechazos seguidos son `*failure{"push rechazado 3 veces"}`: el squash ya está deshecho y el issue se queda en Respondido (tarea 32). Con `*git.PushRefusedError`: `undo` y `*failure` con el mensaje de GitHub, sin más intentos (decisión 45).
   5. Comprobar la fusión: `HEAD == origin/<rama>`, y `origin/<rama>` e `issue-N` sin diferencias, salvo la copia de la telemetría (`ChangedFiles`). Se apunta el SHA de `origin/issue-N` comprobado. Si no cuadra: **ronda `fallos` directa** (variante «la fusión ya subida no cuadra» de arquitectura §12, con lo que no cuadra), Humano y fin, **sin `undo`** (la fusión ya está en GitHub y no se arregla sola).
   6. Si cuadra, **`finishClose`** con ese SHA.
   - Si algo falla antes del 5, no se cierra ni se borra nada y la rama local queda como la remota.
2. **`finishClose(ctx, t, checked string)`**, el paso 6, que **se puede repetir**. En este orden, cerrando el issue **lo último** (especificación §6.5, decisión 46):
   1. `comment.Closed` (SHA corto, título, red bien, línea `Rama` y `telemetry.ClosedBlock(lines, carpeta)`). Si `RemoteSHA(issue-N)` ya no es `checked`, `BranchKept`: «se conserva en GitHub: ha cambiado después de la comprobación»;
   2. `DeleteRemoteBranch(issue-N)` **solo si** `RemoteSHA(issue-N) == checked`. Si ha cambiado entre el comentario y el borrado, se deja y se apunta en el log. No hay rama local que borrar (arquitectura §3.9);
   3. `Remove` del sandbox, si existe;
   4. tarjeta a **Hecho** (sin issue status);
   5. `Close(completed)`, si sigue abierto.
   - Cada parte mira antes si ya está hecha, y lo hecho solo cuenta si es **posterior a la ronda** que se aplica: un «Cerrado» de un cierre anterior de un issue reabierto no cuenta.
   - Una caída entre Hecho y cerrar la recoge la limpieza de cada vuelta (tarea 25).
3. **Cierre o descarte cortado** en `respond.go` (especificación §6.3 paso 1; arquitectura §6), en el sitio que dejó la tarea 30, antes de leer respuestas ni lanzar agentes:
   - `closed == "cerrado"` (hay «Cerrado» después de la ronda) → `finishClose`;
   - `closed == "sin fusionar"` → el final de `discard`;
   - ronda `cerrar` y `closeAlreadyPushed(devLog, n, diff, telemetryPath)`, pura: `devLog` es `Log(<SHA de la ronda>..origin/<rama>)`, así que solo cuenta un `feat(#N): ...` **posterior a la ronda**; `diff` son los ficheros que difieren entre `origin/<rama>` y `origin/issue-N`, sin contar `telemetryPath` (`<carpeta_issue>/telemetria.jsonl`; no lee ningún fichero). Si es verdad: comprobar la fusión (paso 5) y `finishClose` con el SHA de `origin/issue-N` comprobado, sin agente.
4. **`discard(ctx, t, from string)`** (especificación §6.5 «Descarte»), con el mismo orden y que también se puede repetir:
   1. `comment.ClosedUnmerged`: motivo con la URL de la ronda, rama conservada en su SHA corto, bloque de telemetría;
   2. `Remove` del sandbox;
   3. Hecho;
   4. lo último, `Close(not_planned)`.
   - La rama remota **se conserva** (no hay rama local que borrar). Lo «ya hecho» solo cuenta si es posterior a la ronda.
5. Conectar `Cerrar` de la tarea 30: `cerrar` → `closeIssue`, `dudas` → `discard`.
6. **Telemetría** del cierre: la copia del squash va en `<carpeta_issue>/telemetria.jsonl` y es la de ese momento. El bloque de «Cerrado» ya incluye la sesión de respuesta y la red del cierre, porque se compone después. La línea final de la vuelta del cierre **no** está en «Cerrado»: se escribe después de componerlo y solo queda en `issues/<N>/` (arquitectura §11).

## Fuera de esta tarea

- El descarte desde las rondas `fallos` y `conflictos` (tarea 32), que reutiliza `discard`.

## Cómo se prueba que está hecha

```bash
go test ./engine/internal/factory/...
golangci-lint run
```

Con fakes y git real:

- [ ] **Cierre feliz**:
  - un único commit `feat(#N): <título>` en `origin/<rama>`, con `telemetria.jsonl` en la carpeta del issue;
  - comentario Cerrado con la telemetría (incluida la sesión `respuestas-cerrar`) y la línea `Rama`: borrada;
  - `issue-N` borrada en GitHub;
  - sandbox borrado;
  - Hecho;
  - issue cerrado como completado, lo último;
  - la línea final de la vuelta del cierre está en `issues/<N>/telemetria.jsonl` y no en el bloque de «Cerrado».
  - Orden de efectos: push → «Cerrado» → borrar la rama → borrar el sandbox → Hecho → cerrar el issue.
- [ ] **Push rechazado dos veces y bien a la tercera**: otro «desarrollador» sube a `<rama>` entre intentos; al final hay un solo squash encima de sus commits.
- [ ] Tres rechazos → no se cierra nada, `<rama>` local = `origin/<rama>`, línea `vuelta` `fallo` con `push rechazado 3 veces` y el issue sigue en Respondido.
- [ ] Push de `<rama>` rehusado por un hook `pre-receive` → squash deshecho y línea `fallo` con el mensaje, sin más intentos.
- [ ] Push de `issue-N` rechazado en el paso 1 → `SwitchDev` y otro intento, que cuenta en los tres; rehusado por un hook → fallo con el mensaje, sin reintentar.
- [ ] Squash vacío sin `feat(#N)` posterior a la ronda → línea `fallo` «nada que fusionar»; no sube a `Run`.
- [ ] **Cierre cortado tras el push** (el `feat(#N)` ya está en `origin/<rama>` y el issue sigue abierto): la vuelta siguiente solo hace `finishClose`, sin agente ni otro squash.
- [ ] **Cierre cortado en cada punto del paso 6** (tras «Cerrado», tras borrar la rama, tras Hecho): la vuelta siguiente (Respondido) o la limpieza de la vuelta (abierto en Hecho, tarea 25) lo terminan, sin duplicar «Cerrado», y el issue se cierra lo último.
- [ ] **Issue reabierto** con un «Cerrado» y un `feat(#N)` de un cierre anterior: no cuentan como hechos; el cierre nuevo se hace entero.
- [ ] Rama `issue-N` que cambia después de la comprobación → se conserva y «Cerrado» lo dice en la línea `Rama`.
- [ ] `closeAlreadyPushed`, con una tabla (sin `feat(#N)`, `feat(#N)` anterior a la ronda, con diferencias, diferencia solo en la telemetría).
- [ ] **Fusión que no cuadra** tras el push → ronda `fallos` (variante), Humano, sin `undo` ni cierre.
- [ ] **Red del cierre que falla** → nada subido, squash deshecho, Verificación, Pendiente y el sandbox de la respuesta borrado. Si la persona vuelve a mover la tarjeta a Respondido → «Respuesta no recogida: la última ronda ya se aplicó», sin fusionar nada.
- [ ] Conflicto al traer `<rama>` → ronda `conflictos` «al cerrar» con la lista de ficheros de `MergeConflicts`, y Humano.
- [ ] **Descarte**: Cerrado sin fusionar, sandbox borrado, Hecho, `not_planned` lo último y la rama remota sigue.
- [ ] Descarte cortado tras «Cerrado sin fusionar» → la vuelta siguiente lo termina sin duplicar el comentario.
- [ ] Tras un cierre y un descarte, `git branch` en el clon solo lista la rama de desarrollo.

## Cambios respecto al plan

- **De la tarea 28**: en `devbranch.go`, `mergeOnHost` ya hace el merge de la rama de desarrollo en el host (`Detach`, `Merge`, push y `SwitchDev` en un `defer`, `MergeAbort` si el merge falla, y `Fetch` tras el push por ADR-117), y `pushIssue` (en `session.go`) sube un SHA a `issue-N` mirando antes `RemoteSHA`. Ojo: los dos convierten `ErrRejected` en `*failure{"push rechazado"}`, y el paso 1 del cierre necesita distinguirlo para otro intento: al reutilizarlos, que el rechazo se pueda reconocer (por ejemplo, que `pushIssue` envuelva `git.ErrRejected` en el `*failure`) en vez de duplicar el merge.
- **De la tarea 29**: `safetyNet(ctx, t, branch, ref)` está en `finish.go` con la firma del plan; ya borra su sandbox (con `defer`), escribe `verificar.log` y su línea de telemetría (fase `Respondido` en una vuelta de respuesta) y sigue la regla de `boxErr`. El comentario del paso 3 es `Verification` con `Branch: <rama>` y `Squash: true`. Para traer el clon dentro de `infra` está `f.fetchOrigin`. Con `refs/heads/<rama>` no hace falta `Fetch` antes de la red (el squash es local), pero cualquier lectura de `origin/issue-N` tras un push desde el host sí lo necesita (ADR-117), como hace `terminated`.
- **De la tarea 30**: `respond.go` deja los sitios con un `TODO` y un WARN en el log, que devuelven nil:
  - el cierre o descarte cortado, en `respond` justo después de `readRound` (`r.closed` es `closedMerged` o `closedUnmerged`), y el de `closeAlreadyPushed` antes de `roundProblem`. Con `issue-N` borrada `respond` no calcula la carpeta (`t.folder` queda vacío): `finishClose` y el final de `discard` no pueden contar con ella;
  - `Cerrar` en `applyAnswer` (`nextClose` → `closeIssue`, `nextDiscard` → `discard`). Después, `answer` borra el sandbox con `removeBox` (y con `dropBox` si hay error), que es lo que pide especificación §8.8 aunque la red del cierre devuelva el issue a Pendiente. Como `closeIssue`/`discard` ya borran el sandbox, no se borra dos veces: o se quita el borrado de `answer` para esos casos, o se cuenta con que `Remove` de un sandbox que ya no existe no falla.
  - Las pruebas de `respond_test.go` no cubren aún el cierre: `TestAfterAnswer` ya fija `nextClose`/`nextDiscard`.

## Referencias

- `../especificacion.md` §6.2 paso 4, §6.3 paso 1 (cierre o descarte cortado), §6.5, §6.6 (ronda `conflictos` al cerrar), §9.4, §8.7, §8.8, decisiones 35, 45, 46 y 48.
- `../arquitectura.md` §3.9 (`MergeConflicts`, `SquashCommit`, `ErrEmptySquash`, `RemoteSHA`, `PushRefusedError`), §4 (`roundInfo.closed`), §6 «Terminado y cierre» y tabla de funciones puras (`closeAlreadyPushed`), §7, §11, §12 (`Cerrado sin fusionar`, variante de la ronda `fallos`), decisión 35.

## Al terminar

- `go test ./...` y `golangci-lint run` en verde.
- `/do-git-commit` y marcar la tarea en `../task.md`.
