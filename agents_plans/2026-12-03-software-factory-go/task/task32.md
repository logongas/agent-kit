---
type: tecnico
title: Tarea 32 · Conflicto respondido, tope y fallos
description: applyConflict con casillas y checkConflict sin agente con la marca de dos SHA, tope y ronda del tope contados con la telemetría tras el fetch, failure con recordTurn, ronda fallos tras fallos_max (vueltas cortadas incluidas), boxAnswer y Exists para los fallos del sandbox.
---

# Tarea 32 · Conflicto respondido, tope de vueltas y fallos

## Objetivo

Cerrar los caminos que quedan del bucle:

- comprobar sin agente un conflicto resuelto a mano;
- parar un issue que da demasiadas vueltas;
- contar los fallos seguidos de un issue y pedir ayuda con la ronda `fallos`, que también se aplica sin agente.

## Depende de

Tareas 28, 30 y 31.

## Qué hay que hacer

1. **`failures.go` `boxAnswer(body, proceed string) (ok, discard bool, problem string)`**, pura (arquitectura §6): lee las casillas del comentario de la ronda. `proceed` es «Reintentar» (`fallos`) o «Ya está resuelto» (`conflictos`); la otra casilla es «Cerrarlo sin fusionar». Ninguna o las dos → `problem`.
2. **`conflict.go` `applyConflict`** (especificación §6.7, decisión 48; arquitectura §6 «Conflicto»): `boxAnswer(body, "Ya está resuelto")`:
   - «Cerrarlo sin fusionar» → `discard` (tarea 31);
   - ninguna o las dos → `MissingAnswer` y Humano, **con la misma ronda**; línea `respuesta`/`bien`;
   - «Ya está resuelto» → `checkConflict`.
3. **`conflict.go` `checkConflict`**, con la marca de dos SHA (`m.SHA` de `issue-N` y `m.DevSHA` de la rama de desarrollo):
   - `Fetch` de `issue-N`.
   - `IsAncestor(m.SHA, origin/issue-N)`: la persona no ha reescrito la rama.
   - `IsAncestor(m.DevSHA, origin/issue-N)`: contiene el commit de desarrollo de la marca.
   - `ConflictMarkers(origin/issue-N, ChangedFiles(m.SHA, origin/issue-N))`: solo **bloques completos** (`<<<<<<< `, `=======` y `>>>>>>> ` en ese orden); una línea `=======` suelta no cuenta.
   - No compila: lo hará Depurando.
   - Bien → `ConflictCollected` y Pendiente.
   - Mal → `ConflictMissing` con lo que falta (rama reescrita, falta el merge o marcas en `fichero:líneas`) y Humano, **con la misma ronda**. La línea `vuelta` es `respuesta`/`bien`: no es un fallo de la fábrica y no cuenta para `fallos` (arquitectura decisión 24).
4. **`failures.go` tope** (especificación §6.8; arquitectura §6 «Tope»), en el sitio que dejó la tarea 27: en `work`, **después del `Fetch`** del paso 7 y de la carpeta del issue, para que la marca lleve el SHA actual de `issue-N`:
   - sin nada en memoria: `telemetry.TurnsSinceAnswer(lines) >= cfg.MaxTurns`;
   - cuenta las líneas `vuelta` `normal` y `bien` desde la última `respuesta` y `bien`: vuelve a cero cuando la persona responde una ronda (también la del tope) y sobrevive a un reinicio;
   - no cuentan las vueltas de respuesta, las que fallan, las `iniciada`, las `cuota` ni las `cortada`;
   - al llegar: `TopeRound` (tipo `dudas`, `D-tope`, solo en el comentario) con la fase y el motivo del último comentario `### Fase` de la fábrica y la marca del SHA de `origin/issue-N`, Humano y borrar el sandbox;
   - esa vuelta escribe la línea final `normal`/`bien` (ha hecho lo que tocaba: abrir la ronda).
5. **`failures.go` fallos** (especificación §6.9; arquitectura §7):
   - `work` y `respond` detectan `*failure` con `errors.As`:
     - los commits ya los ha subido o descartado `land` según `discardCommits` (los de `fase` y `fusionar` se suben, los demás se descartan);
     - **sin informe**;
     - `recordTurn`: línea `vuelta` con `fallo` y `motivo` (`tipo` `normal` o `respuesta`);
     - **no** comentan el fallo.
   - Si `len(telemetry.ConsecutiveFailures(lines)) >= fallos_max` (líneas `fallo` desde la última `bien`, más las vueltas cortadas por una caída: una `iniciada` sin final cuenta como `vuelta cortada`; `cuota` y `cortada` no cuentan ni cortan):
     - `FailuresRound` con una fila por fallo (vuelta, fecha, sesión, motivo) y las últimas 20 líneas del `.txt` o el `.err` de la última sesión;
     - si los fallos eran al aplicar una respuesta, la frase «Tus respuestas a <URL de la ronda> no se han aplicado» (arquitectura §12);
     - la marca con el SHA de `origin/issue-N`, que siempre existe porque la rama se crea antes de todo lo que puede fallar (tarea 27); si aun así no existe en GitHub (la persona la ha borrado), el de `origin/<rama>`, desde el que la vuelta siguiente la volverá a crear (especificación §6.6; arquitectura §6 «Fallos»);
     - Humano;
     - borrar el sandbox.
   - Después devuelven nil: para el bucle, la vuelta ha terminado.
   - **Cuota de Claude** (`errQuota`): `land` trata los commits como en un fallo, línea `vuelta` con `cuota` (no cuenta ni corta la cuenta de fallos) y se devuelve `errQuota`.
   - **Aplicar `fallos`** (`applyFailures`) en Respondido, sin agente, con `boxAnswer(body, "Reintentar")` (la ronda vale con el SHA o un descendiente, `roundProblem`):
     - «Reintentar» → `Retry` y Pendiente; la línea `vuelta` es `respuesta` y `bien`, así que la cuenta de fallos empieza de cero;
     - «Cerrarlo sin fusionar» → `discard`;
     - ninguna o las dos → `MissingAnswer` y Humano con la misma ronda; la línea `vuelta` es `respuesta`/`bien`, como en «Respuesta no recogida» (pone el tope a cero, pero el issue solo vuelve al bucle si la persona lo mueve).
   - **Sandbox del issue o de la red que no se crea o ha desaparecido** (arquitectura decisión 9, sin nada en memoria):
     - si `Prepare` falla o una orden da `ErrUnavailable` (en `Run`, el 125; en las demás órdenes de `boxes`, cualquier fallo: ver «Cambios respecto al plan»), `boxes.Exists`;
     - si sbx responde (exista el sandbox o no), es `*failure{"sandbox: <error>"}` del issue (cuenta para `fallos_max`);
     - si no, es infraestructura y se reintenta con `infra`.
6. Conectar todo en `respond` (`conflictos`, `fallos`) y en `work` (tope, `Error` de `decidir-fase` como `*failure{"Error: <motivo>"}`).

## Fuera de esta tarea

- Parada y limpieza (tarea 33).

## Cómo se prueba que está hecha

```bash
go test ./engine/internal/factory/...
golangci-lint run
```

- [ ] `boxAnswer`, con una tabla para `fallos` y `conflictos`: una, otra, ninguna y las dos.
- [ ] **Ronda `conflictos`**: «Cerrarlo sin fusionar» → descarte; ninguna o las dos → «Falta algo en tu respuesta», Humano y la misma ronda.
- [ ] **Conflicto respondido bien**: «Ya está resuelto» y la persona sube un merge limpio a `issue-N` → Conflicto recogido y Pendiente.
- [ ] **Conflicto respondido mal**: sin el commit de desarrollo → «Falta algo en tu conflicto» y Humano; con un bloque de conflicto completo → lo mismo, con el fichero y las líneas; con la rama reescrita (no parte de `m.SHA`) → lo mismo, con ese motivo. Una línea `=======` suelta (Markdown) no cuenta como marca.
- [ ] **Tope**:
  - con `tope_vueltas = 3`, la cuarta vuelta del mismo issue abre la ronda del tope;
  - la marca lleva el SHA de `origin/issue-N` después del `fetch` (también si la persona ha subido algo antes) y el texto, la fase y el motivo del último `### Fase`;
  - esa vuelta escribe la línea final `normal`/`bien`;
  - responder la ronda del tope (vuelta de respuesta `bien`) pone la cuenta a cero, aunque sea el único issue;
  - coger otros issues entre medias no cambia la cuenta, y reiniciar el Engine tampoco;
  - una vuelta fallida, una `cuota` y una `cortada` no cuentan.
- [ ] **3 fallos → ronda `fallos` → Reintentar**:
  - tres vueltas con timeout dejan tres líneas `fallo`, ningún comentario de fallo y, a la tercera, la ronda;
  - con «Reintentar» marcado y Respondido → Pendiente, y la cuenta empieza de cero (una vuelta fallida más no abre ronda).
- [ ] «Falta algo en tu conflicto» y «Falta algo en tu respuesta» escriben la línea `vuelta` `respuesta`/`bien`: no suman a la cuenta de fallos.
- [ ] Los fallos se cuentan tras reiniciar el Engine, porque salen de la telemetría.
- [ ] Dos fallos y una vuelta cortada por una caída (una `iniciada` sin final en medio) → ronda `fallos`, con la fila «vuelta cortada».
- [ ] Errores sin clase con el issue elegido (squash vacío sin `feat(#N)`, `Merge` del host que falla, error de `ls-tree` en `issueFolder`) → líneas `fallo` que cuentan para `fallos_max` y acaban en la ronda `fallos`; nunca suben a `Run`.
- [ ] Respuesta cuya sesión falla `fallos_max` veces → ronda `fallos` con «Tus respuestas ... no se han aplicado».
- [ ] Ronda `fallos` con `issue-N` borrada en GitHub → la marca lleva el SHA de `origin/<rama>`, y con «Reintentar» la ronda vale y la vuelta siguiente crea la rama.
- [ ] Sandbox que no se crea con sbx vivo (`Exists` responde) → fallo del issue y, tras `fallos_max`, ronda `fallos`; con sbx caído → infraestructura, se espera y no cuenta.
- [ ] Cuota agotada → línea `vuelta` `cuota`, no cuenta ni corta la cuenta de fallos.
- [ ] `decidir-fase` → `Error` cuenta como fallo.

## Cambios respecto al plan

- **De la tarea 28**: al traer la rama de desarrollo con `fusionar`, los bloques de conflicto se buscan solo en los ficheros que no están como en `devSHA` (`checkMerge` en `session.go`): un fichero que llega tal cual de la rama de desarrollo puede llevar un bloque a propósito. La comprobación de «Ya está resuelto» sobre `ChangedFiles(m.SHA, origin/issue-N)` tiene el mismo falso positivo; conviene quitar de esa lista los ficheros que están igual que en `m.DevSHA`.
- **`ErrUnavailable` no es solo el 125** (de la tarea 21, por decisión de la persona): cualquier fallo de `Copy` y de los guiones de git dentro del sandbox, también los de `Prepare`, lo envuelve (salvo ctx cancelado); en `Run`, solo el 125 o un fallo del CLI. Todo error de `boxes` pasa por `boxes.Exists` (arquitectura §3.11 y §6).
- **De la tarea 25**: un error del issue al poner la etiqueta (`AddLabel` con un `*failure`, p. ej. un 422) lo trata `turn.labeled` fuera de `work`: apunta «vuelta fallida» y escribe la línea final `fallo` con `t.end`. Al montar aquí el registro de la vuelta y la ronda `fallos`, ese camino tiene que pasar por lo mismo que los fallos de `work` y `respond`, para que cuente igual para `fallos_max`.
- **De la tarea 27**: `recordTurn(t, err)` ya está en `failures.go` y la llama `labeled` para `AddLabel`, `work` y `respond`, así que el fallo de la etiqueta ya pasa por el mismo sitio (la nota de la tarea 25 de arriba queda hecha): aquí se le añade la ronda `fallos` (y el `ctx` que necesite). El tope va en el `TODO` de `work` entre `findFolder` y `bringDevBranch`.
- **De la tarea 30**: `respond.go` deja con un `TODO` y un WARN (`ronda=conflictos|fallos`), que devuelve nil, el sitio de `applyConflict` y `applyFailures`, después de `roundProblem`. Lo que hay que saber:
  - `roundProblem` ya aplica la regla del SHA de `fallos` («el SHA o un descendiente») y no mira el SHA en `conflictos` (salvo sin `issue-N`, que da «ya no parte de»).
  - Con `issue-N` borrada, en una ronda `fallos` `readRound` toma como `head` `origin/<rama>` (especificación §6.6), y `respond` no calcula la carpeta: `t.folder` queda vacío. Si `applyFailures` la necesita, la calcula.
  - `TestRespondToAFailuresRoundWithoutTheIssueBranch` (en `respond_test.go`) lee el WARN del `TODO`: hay que cambiarla al conectar `applyFailures`.
  - Las vueltas de respuesta ya devuelven nil con «Respuesta no recogida» (línea `respuesta`/`bien`), así que la cuenta de fallos y `TurnsSinceAnswer` ya ven lo que deben; las pruebas lo comprueban con `telemetry.ConsecutiveFailures` y `TurnsSinceAnswer`.
  - Si una sesión se queda sin cuota y además `land` da un `*failure` (p. ej. estado de git inválido), gana el `*failure` en `work` y en `respond` (línea `fallo`, cuenta para `fallos_max`). Si se cambia, que sea en todo el paquete.
- **De la tarea 31**:
  - `openRound(ctx, t, round)` (en `turn.go`) publica una ronda, mueve a Humano y borra el sandbox del issue. La usan las rondas dudas, cerrar y conflictos, y la variante de fallos del cierre. Las rondas `fallos` y tope de aquí pueden usarla.
  - La variante de fallos del cierre (`checkClose` en `finish.go`, «la fusión subida no cuadra») abre la ronda `fallos` con `Mismatch`, marcada con el SHA de `origin/issue-N`, y la vuelta devuelve nil (línea final `bien`), por decisión del decididor: la vuelta queda en `bien` y pone a cero la cuenta de fallos, como «Reintentar». `recordTurn` no debe abrir otra ronda `fallos` en esa vuelta. `applyFailures` recibe también esta ronda: «Reintentar» vuelve al bucle como en cualquier ronda `fallos`.
  - `pushIssue` envuelve `git.ErrRejected` en el `*failure` (`%w: %w`), así que `errors.Is(err, git.ErrRejected)` sigue valiendo. `pushBranch(ctx, branch, sha)` (en `session.go`) es el push sin envolver, el que usa el cierre para reintentar.
  - `discard(ctx, t, from)` lee el SHA de `issue-N` con `RemoteSHA` (sin `issue-N`, «Cerrado sin fusionar» va sin SHA). `closeOut(ctx, t, reason)` borra el sandbox, mueve a Hecho y cierra el issue. `finishClose(ctx, t, squash, checked)` es el final del cierre y se puede repetir.
  - Con «Cerrar» y «Descartar», `answer` no borra el sandbox: lo borran el cierre y el descarte. Con un error del cierre (p. ej. el `*failure` «push rechazado 3 veces» o «nada que fusionar»), `answer` hace `dropBox` como con cualquier otro error.

## Referencias

- `../especificacion.md` §6.6 (rondas tope, conflictos y fallos; SHA de la marca), §6.7-6.9, §9.3, decisiones 33, 41, 48 y 49.
- `../arquitectura.md` §3.7 (`ConsecutiveFailures`, `TurnsSinceAnswer`), §3.9 (`ConflictMarkers`), §6 (funciones puras, `boxAnswer`, «Conflicto», «Tope», «Fallos»), §7, §12 (textos), decisiones 9 y 24.

## Al terminar

- `go test ./...` y `golangci-lint run` en verde.
- `/do-git-commit` y marcar la tarea en `../task.md`.
