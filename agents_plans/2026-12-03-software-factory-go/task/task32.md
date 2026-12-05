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

- [x] `boxAnswer`, con una tabla para `fallos` y `conflictos`: una, otra, ninguna y las dos.
- [x] **Ronda `conflictos`**: «Cerrarlo sin fusionar» → descarte; ninguna o las dos → «Falta algo en tu respuesta», Humano y la misma ronda.
- [x] **Conflicto respondido bien**: «Ya está resuelto» y la persona sube un merge limpio a `issue-N` → Conflicto recogido y Pendiente.
- [x] **Conflicto respondido mal**: sin el commit de desarrollo → «Falta algo en tu conflicto» y Humano; con un bloque de conflicto completo → lo mismo, con el fichero y las líneas; con la rama reescrita (no parte de `m.SHA`) → lo mismo, con ese motivo. Una línea `=======` suelta (Markdown) no cuenta como marca.
- [x] **Tope**:
  - con `tope_vueltas = 3`, la cuarta vuelta del mismo issue abre la ronda del tope;
  - la marca lleva el SHA de `origin/issue-N` después del `fetch` (también si la persona ha subido algo antes) y el texto, la fase y el motivo del último `### Fase`;
  - esa vuelta escribe la línea final `normal`/`bien`;
  - responder la ronda del tope (vuelta de respuesta `bien`) pone la cuenta a cero, aunque sea el único issue;
  - coger otros issues entre medias no cambia la cuenta, y reiniciar el Engine tampoco;
  - una vuelta fallida, una `cuota` y una `cortada` no cuentan.
- [x] **3 fallos → ronda `fallos` → Reintentar**:
  - tres vueltas con timeout dejan tres líneas `fallo`, ningún comentario de fallo y, a la tercera, la ronda;
  - con «Reintentar» marcado y Respondido → Pendiente, y la cuenta empieza de cero (una vuelta fallida más no abre ronda).
- [x] «Falta algo en tu conflicto» y «Falta algo en tu respuesta» escriben la línea `vuelta` `respuesta`/`bien`: no suman a la cuenta de fallos.
- [x] Los fallos se cuentan tras reiniciar el Engine, porque salen de la telemetría.
- [x] Dos fallos y una vuelta cortada por una caída (una `iniciada` sin final en medio) → ronda `fallos`, con la fila «vuelta cortada».
- [x] Errores sin clase con el issue elegido (squash vacío sin `feat(#N)`, `Merge` del host que falla, error de `ls-tree` en `issueFolder`) → líneas `fallo` que cuentan para `fallos_max` y acaban en la ronda `fallos`; nunca suben a `Run`.
- [x] Respuesta cuya sesión falla `fallos_max` veces → ronda `fallos` con «Tus respuestas ... no se han aplicado».
- [x] Ronda `fallos` con `issue-N` borrada en GitHub → la marca lleva el SHA de `origin/<rama>`, y con «Reintentar» la ronda vale y la vuelta siguiente crea la rama.
- [x] Sandbox que no se crea con sbx vivo (`Exists` responde) → fallo del issue y, tras `fallos_max`, ronda `fallos`; con sbx caído → infraestructura, se espera y no cuenta.
- [x] Cuota agotada → línea `vuelta` `cuota`, no cuenta ni corta la cuenta de fallos.
- [x] `decidir-fase` → `Error` cuenta como fallo.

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
- **De esta tarea** (decisiones del decididor al implementarla):
  - `checkConflict` no repite el `Fetch`: usa el de `respond` (`BranchExists` + `fetchOrigin`, ADR-124), que es el paso 1 de especificación §6.7, y el `r.head` que ya ha validado `roundProblem`. Con la rama reescrita no busca bloques de conflicto (no hay desde dónde): los busca cuando la persona responda otra vez. Los bloques se buscan en `ChangedFiles(m.SHA, origin/issue-N)` y, si `m.DevSHA` está dentro, sin los ficheros que están como en él (`ownFiles`, común con `checkMerge`). «Falta algo en tu conflicto» lleva los ficheros con sus líneas (`conflictFiles`).
  - `comment` tiene dos funciones libres nuevas: `Checked` (las casillas marcadas fuera de los bloques de código, también detrás de una valla sin cerrar, para que el texto del agente de «Lo último de la salida» no marque nada) y `PhaseChangeOf` (la fase y el motivo de un `### Fase`). Sin ningún `### Fase`, la ronda del tope lleva la columna del issue y el motivo «no hay ningún comentario «### Fase» de la fábrica».
  - `recordTurn` es método de `factory` con `ctx`: escribe la línea `fallo` y después, si toca, abre la ronda `fallos`. Si no se puede abrir por algo que no es la parada ni `errWouldWait`, lo apunta como ERROR y devuelve nil: la vuelta ya ha terminado, y la siguiente que falle lo vuelve a intentar.
  - La marca de la ronda `fallos` sale de `RemoteSHA(issue-N)` y, si no existe, de `RemoteSHA(<rama>)`.
  - «Tus respuestas a <URL> no se han aplicado» sale de `turnCtx.roundURL`, que pone `respond` (ver abajo) y se vacía con el primer efecto de la respuesta en GitHub: commits subidos (`answer`), comentario publicado (`applyAnswer`), la fusión subida o la Verificación del cierre (`closeAttempt`, `closeEmpty` con la fusión ya subida, `closeNetFailed`) y «Cerrado sin fusionar» (`discard`). Traer la rama de desarrollo a issue-N al cerrar no la aplica: un cierre que falla antes del push («nada que fusionar», push rechazado 3 veces) sí lleva la frase.
  - **Cambiado en la tarea 32 por decisión de la persona** (era una pregunta abierta): una ronda `fallos` abierta encima de un cierre o descarte cortado ya no lo tapa. `readRound` calcula `round.cut`: la última ronda o, si es `fallos`, la última que no es `fallos`, o la primera `fallos` si no hay otra (`scanRounds`, que es `lastRound` saltando un tipo salvo cuando aún no hay ronda), con `closed` contado hasta el final. Con una ronda `fallos` de la fusión que no cuadra (ADR-130) encima de `cerrar`, si la persona deja la rama de desarrollo igual que `issue-N`, o `issue-N` igual que el squash, y responde, `pushedClose` lo ve y la vuelta termina el cierre con cualquier respuesta (la plantilla de la variante lo avisa); mientras no cuadre, «Reintentar» va a Pendiente como antes. `resumeCut` mira el corte desde ahí, antes que nada, así que «Reintentar» y cualquier vuelta de respuesta terminan el cierre o el descarte (`finishClose`/`closeOut`) y no vuelven a `work`, salvo en dos casos en que el corte no se ve: `issue-N` cambiada después del squash sin llevar el cambio a la rama de desarrollo, o `issue-N` borrada por la persona antes de «Cerrado» (sin ella `pushedClose` no tiene con qué comprobar). Con la decisión del decididor (por consenso): un «Cerrado» o «Cerrado sin fusionar» no es un corte si la telemetría tiene después una vuelta `respuesta`/`bien` (`closedLater`, margen `clockSkew` hacia atrás, sobre `roundInfo.closedAt`, el del último de esos comentarios); se mira antes de `pushedClose`, cuyo `feat(#N)` viejo también es posterior a la ronda. Así un issue reabierto no se vuelve a cerrar, también el que la persona pasa de Hecho a Respondido sin ronda nueva («Respuesta no recogida: la última ronda ya se aplicó»). No lo ve si la telemetría no lo cuenta (cierre terminado por la limpieza, caída entre `Close` y la línea final, corte cerrado a mano, telemetría perdida): entonces se vuelve a cerrar, y esa vuelta deja su `bien`. Al revés, una vuelta de respuesta que acaba en `bien` sin haber visto el corte (una ronda con la marca rota por la persona encima, o una ronda nueva abierta por `work` sobre el corte) lo tapa para siempre; y `closedLater` supone el reloj de la máquina a menos de `clockSkew` del de GitHub y `readDelay` entre vueltas. Anotado en especificacion.md §6.3 paso 1 y §6.9 y en arquitectura.md «Vuelta de respuesta (6.3)».
  - **Cambiado en la tarea 32 por decisión de la persona** (lo encontró el verificador): `pushedClose` comparaba `origin/<rama>` entera con `issue-N`, y si la rama de desarrollo avanzaba mientras la persona estaba en la ronda `fallos`, el corte dejaba de verse y «Reintentar» mandaba a `work` un issue ya fusionado. Ahora el corte se ve si un `feat(#N)` posterior a la ronda (ver abajo) (`closeCommits` sobre `Log(<SHA de la ronda>..origin/<rama>)`, tras `HasCommit`, ADR-125) es igual que `issue-N`, sin contar la copia de la telemetría, **o** si lo es `origin/<rama>` (la persona ha llevado a la rama de desarrollo lo que subió a `issue-N` después del squash, como en la ronda `fallos` de ADR-130). Si la persona cambia `issue-N` después del squash y no lo lleva a la rama de desarrollo, no hay corte. `checked` sigue siendo el `origin/issue-N` comprobado (ADR-129): `finishClose` solo borra la rama si sigue ahí. `closeAlreadyPushed` desaparece (su prueba pasa a `closeCommits` y `mergeDiff`). Anotado en especificacion.md §6.3 paso 1 y en arquitectura.md (tabla de funciones puras, «Vuelta de respuesta (6.3)», cierre y copia de la telemetría).
  - **Cambiado en la tarea 32 por decisión de la persona**: `roundURL` lo pone `respond` para toda ronda que vale (antes solo `answer`), así que la ronda `fallos` también dice «Tus respuestas a <URL> no se han aplicado» si fallaba al aplicar una respuesta a `conflictos` o `fallos`. Se vacía con el primer efecto en GitHub: `publishAnswer` (todo comentario que aplica la respuesta: el de `respuestas-*`, «Conflicto recogido», «Falta algo en tu conflicto», «Falta algo en tu respuesta», «Reintentar», la Verificación del cierre y «Cerrado sin fusionar»), los commits subidos y la fusión subida. Anotado en arquitectura.md §12.
  - arquitectura.md «Conflicto (6.7)» decía que `checkConflict` hace `Fetch`; corregido: reutiliza el de `respond`.
  - **Cambiado en la tarea 32 por decisión de la persona** (opción a): `checkClose` da la fusión por buena si, tras el `Fetch` de después del push (ADR-117), el squash está en la historia de `origin/<rama>` (`contains`: `HasCommit` antes de `IsAncestor`, ADR-125) y `ChangedFiles(squash, origin/issue-N)` solo tiene la copia de la telemetría, aunque otro haya subido a la rama de desarrollo justo después. Antes pedía `HEAD` = `origin/<rama>` y comparaba `origin/<rama>` con `issue-N`, y ese caso abría la ronda `fallos` que luego `resumeCut` terminaba dijera lo que dijera la persona. La variante de la ronda solo se abre si el squash ya no está en `origin/<rama>` (texto nuevo: «la fusión ya no está en `origin/<rama>`») o si `issue-N` ha cambiado («la fusión e `issue-N` se diferencian en …»). Anotado en especificacion.md §6.5 paso 5 y §6.3 paso 1, y en arquitectura.md (cierre y §12).
  - **Cambiado en la tarea 32 por decisión de la persona**: `pushedClose` recorre todos los `feat(#N)` posteriores a la ronda (`closeCommits`, del más nuevo al más viejo) y no solo el más nuevo, para que un `feat(#N)` hecho a mano después del squash no tape el corte; «Cerrado» anuncia el que cuadra con `issue-N` (o el más nuevo, si lo que cuadra es `origin/<rama>`).
  - Queda un caso en que la variante se abre y `resumeCut` termina el cierre diga lo que diga la persona: si `issue-N` había cambiado tras el squash y la persona lleva ese cambio a la rama de desarrollo (deja `origin/<rama>` igual que `issue-N`) o devuelve `issue-N` al squash, cualquier respuesta a la ronda, también «Cerrarlo sin fusionar», termina el cierre como «Cerrado», porque la fusión ya está hecha.
  - Queda para la persona (no se hace en esta tarea, porque añade un paso a §6.2): una vuelta normal (`work`) sobre un cierre o descarte cortado (la persona mueve la tarjeta a Pendiente a mano) no lo ve. Se podría con `f.comments` + `scanRounds` + `closedLater` (y `pushedClose` para los cortes tras el push sin «Cerrado») antes de `ensureIssueBranch`, sin cambiar interfaces, pero sería una lectura más de comentarios en cada vuelta normal. Lo mismo la limpieza (`closeCut`, §6.2 paso 4), que vuelve a cerrar un issue reabierto que la persona deja en Hecho.

## Referencias

- `../especificacion.md` §6.6 (rondas tope, conflictos y fallos; SHA de la marca), §6.7-6.9, §9.3, decisiones 33, 41, 48 y 49.
- `../arquitectura.md` §3.7 (`ConsecutiveFailures`, `TurnsSinceAnswer`), §3.9 (`ConflictMarkers`), §6 (funciones puras, `boxAnswer`, «Conflicto», «Tope», «Fallos»), §7, §12 (textos), decisiones 9 y 24.

## Al terminar

- `go test ./...` y `golangci-lint run` en verde.
- `/do-git-commit` y marcar la tarea en `../task.md`.
