---
type: tecnico
title: Tarea 27 · work (vuelta normal sin conflictos)
description: Rama issue-N antes de todo lo que puede fallar, carpeta del issue tras el fetch, sandbox del issue en origin/issue-N, decidir-fase, comentario de fase, Humano con ronda dudas, agente de fase con restos, push e informe de vuelta, asFailure y línea final de la vuelta.
---

# Tarea 27 · `work`: la vuelta normal

## Objetivo

Hacer los pasos 7, 9, 10, 11 (salvo Terminado) y 12 de la vuelta, para un issue en Pendiente o en una fase, cuando la rama de desarrollo ya está dentro de `issue-N`. Al acabar, la fábrica ya puede llevar un issue por sus fases.

## Depende de

Tareas 13 y 26.

## Qué hay que hacer

En `turn.go`, `work(ctx, t)`, con un método por paso de especificación §6.2:

1. **Rama** (paso 7), lo primero de la vuelta:
   - `Fetch`;
   - si no existe `issue-N` en GitHub (`BranchExists`), se crea desde `origin/<rama>` subiéndola con `Push("origin/<rama>", "issue-N")` (solo avance rápido; el clon no tiene ramas locales `issue-N`, arquitectura §3.9).
   - Va **antes que todo lo que puede fallar en el issue**: así una ronda, también la de `fallos`, siempre tiene un SHA de `issue-N` subido para su marca (especificación §6.2 paso 7, §6.6).
   - Todo con GitHub, dentro de `infra` (tarea 25).
2. **Carpeta del issue**, con `origin/issue-N` ya traído (especificación §4.5, §6.2 paso 7; arquitectura §6, decisión 31 del diseño):
   - `issueFolder(plans, n, title, existing)`, pura (`session.go`): `existing` son las carpetas `<planes>/<N>-*` de `origin/issue-N`, con `git.Dirs`; si no hay ninguna, `<planes>/<N>-<Slug(título)>`; si hay más de una, `*failure{"varias carpetas de planes"}`.
   - Se guarda en `t.folder` para la entrada, `forbidden` y el squash.
3. **Tope** (paso 7): después de la carpeta. Aquí solo el sitio, con un `TODO` que la tarea 32 sustituye (ronda del tope y fin de la vuelta).
4. **Traer la rama de desarrollo** (paso 8): aquí solo el caso «ya está dentro» (`IsAncestor`). Los demás se hacen en la tarea 28; hasta entonces, se deja un `TODO` que la tarea 28 sustituye.
5. **Sandbox y `decidir-fase`** (paso 9):
   - antes de la **primera sesión de la vuelta**, `boxes.Prepare(name, "issue-N", "refs/remotes/origin/issue-N")`: lo crea si falta, le vuelve a poner red, identidad y denegaciones, y deja el clon **exactamente** en `origin/issue-N` con `ResetTo`, sea cual sea su estado (especificación §6.2 paso 9, decisión 42).
   - Si `Prepare` falla, `boxes.Exists` (decisión 9): si sbx responde, es `*failure{"sandbox: <error>"}`; si no, es infraestructura y `infra` repite `Prepare`;
   - entrada con `estado` (columna actual) y `fases`;
   - `runAgent(DecidePhase)`, `agent.Decode[PhaseDecision]` y `land(DecidePhase, before, outcome)`. Si la sesión ha fallado, `land` descarta sus commits; si ha ido bien, `land` tira sus cambios sin commit.
6. **Comentario de fase** (paso 10): `comment.PhaseChange` con «Antes» (la columna) y «Motivo». **No** se publica con `Error`, que es un fallo de la vuelta.
7. **Según la fase** (paso 11):
   - **Humano**:
     - ronda `dudas` con `comment.DoubtsRound(dudas)` y la marca con el HEAD de `issue-N` **ya subido**;
     - mover a Humano;
     - `boxes.Remove`.
   - **Una fase**:
     - si cambia, `SetColumn` + `SetIssueStatus`;
     - entrada con `fase` y `motivo`;
     - `runAgent(Phase)`;
     - si `GitState` es válido, `boxes.CommitLeftovers(name, "[<Fase>] restos sin commit", "[<Fase>] sin commits", before)`; si no, `land` lo da como «estado de git inválido» (especificación §6.2 paso 11, §4.7);
     - `land`, con el push;
     - **después**, `comment.TurnReport(fase, report, commits)`, con los `[]git.Commit` convertidos a `[]comment.Commit`.
     - Si la sesión ha fallado o ha sido cuota, `land` sube igual los commits (con `restos sin commit` si quedan cambios) y no hay informe.
   - **Error**: fallo de la vuelta, `*failure{"Error: <motivo>"}`, sin comentario de fase.
   - **Terminado**: se deja para la tarea 29.
8. **Publicar tras el push** (`retry.go`, arquitectura §7, decisión 13):
   - `publish(ctx, n, body)` va dentro de `infra`: se repite hasta que sale, con sus esperas, y la vuelta sigue después;
   - sin duplicar: antes de cada reintento mira si ya hay un comentario de la fábrica con ese mismo texto desde que empezó la operación (una respuesta perdida tras crearlo no lo duplica);
   - nunca se guarda en disco.
9. **Mover** = `SetColumn` (por `boardOp`) + `SetIssueStatus(statusFor(col))`, dentro de `infra`. El tablero manda: un fallo del issue status se apunta y se sigue.
10. **Línea final de la vuelta** (paso 12), `sesion: "vuelta"` y `tipo: "normal"`. Antes, `work` pasa todo error por `asFailure` (tarea 25): con el issue elegido, lo que no es infraestructura conocida, cuota, `errWouldWait` ni ctx es `*failure` (especificación §6.9, decisión 41).
    - `resultado: "bien"` si la vuelta acaba bien;
    - con `*failure` (`errors.As`): `fallo` y `motivo`, y `work` devuelve nil; la ronda `fallos` la añade la tarea 32;
    - con cuota: `cuota`, y `work` devuelve `errQuota`;
    - con `errWouldWait` o `ctx` cancelado: **sin línea final**; `work` lo devuelve y `abandon` escribe `cortada` (tarea 25).
    - Los commits de una vuelta fallida ya los ha subido o descartado `land` con `discardCommits` (especificación §4.7, §6.9).
11. Orden de efectos obligatorio: **traer → comprobar → subir → comentar → mover**.

## Fuera de esta tarea

- El conflicto (28), Terminado (29), las respuestas (30), el tope y los fallos (32).

## Cómo se prueba que está hecha

```bash
go test ./engine/internal/factory/...
golangci-lint run
```

Escenarios con fakes y git real:

- [x] **Vuelta de fase feliz**:
  - Pendiente;
  - `decidir-fase` devuelve Implementando;
  - el agente de fase hace un commit y devuelve el informe.
  - Se comprueba con el registro ordenado del `fakeGitHub`:
    - comentario `### Fase`;
    - tarjeta a Implementando;
    - commit en `origin/issue-N` **antes** del comentario del informe;
    - informe con el SHA corto sin comillas invertidas;
    - etiqueta quitada.
- [x] Agente de fase que no hace commits → commit vacío `[Implementando] sin commits` subido.
- [x] Agente que deja cambios sin commit → `[Implementando] restos sin commit`.
- [x] **Humano con dudas**:
  - `decidir-fase` hace el commit `[Humano] ...` en `dudas.md` y devuelve dos dudas;
  - ronda `dudas` con la marca del SHA subido;
  - tarjeta en Humano;
  - sandbox borrado.
- [x] Issue sin rama `issue-N` → se crea desde `origin/<rama>` antes de la carpeta del issue y del sandbox.
- [x] `issueFolder`, con una tabla: ninguna carpeta (sale la del título con slug), una (se usa) y dos (`*failure`).
- [x] Dos carpetas `<planes>/<N>-*` en `issue-N` → línea `fallo` «varias carpetas de planes», sin sandbox ni agente.
- [x] Error sin clase con el issue elegido (un `ls-tree` que falla en `issueFolder`) → línea `fallo` con su texto y `work` devuelve nil: no sube a `Run`.
- [x] Sandbox con estado sucio al empezar (cambios sin commit, rebase a medias, otra rama sacada, `origin/issue-N` rehecha por la persona) → `Prepare` lo deja en `origin/issue-N` y la vuelta sigue.
- [x] Cambios sin commit de `decidir-fase` → no suben con los `restos sin commit` de la fase.
- [x] Comentario que falla dos veces y va a la tercera → se publica tras esperar 1 y 2 min (`synctest`), y la vuelta sigue.
- [x] Comentario que se crea pero cuya respuesta se pierde → no sale duplicado.
- [x] Hay una línea `vuelta` `iniciada` y otra final con `tipo: normal` y `bien` en la telemetría.
- [x] `decidir-fase` que falla tras un commit → no se sube, línea `fallo` con el motivo, `work` devuelve nil.
- [x] Agente de fase con timeout y un commit → el commit se sube, sin informe, y línea `fallo`.
- [x] Cuota agotada en el agente de fase → commits subidos sin informe, línea `cuota` y `errQuota`.
- [x] `decidir-fase` devuelve `Error` → línea `fallo` con «Error: <motivo>» y sin comentario `### Fase`.
- [x] `Prepare` falla con sbx vivo (`Exists` responde) → línea `fallo` con «sandbox: ...»; con sbx caído → `infra` espera y repite.
- [x] 422 al comentar → `*failure`, sin esperar para siempre.

## Cambios respecto al plan

- **De la tarea 19**: «Mover» con una columna cuya opción de `Status` se ha borrado da (medido con un id de opción que no es del campo y con una opción borrada de verdad) un error GraphQL `VALIDATION`, que `github` da como `*github.BoardGoneError` (arquitectura §3.10, cambiado en la tarea 19 por decisión de la persona), así que `boardOp` rehace el tablero y repite. **Confirmado con la e2e de la tarea 19**: GitHub tarda en enseñar lo escrito (medido: hasta 3 s en `Cards` y hasta 5 s en `OpenIssues`). Riesgo: el `Cards` de la vuelta siguiente puede leer todavía la columna de antes del `SetColumn`. *Resuelto en la tarea 25 por decisión de la persona*: `Run` espera `readDelay` (20 s) tras una vuelta que ha trabajado (ver «De la tarea 25»).
- **De la tarea 25**:
  - Pasan aquí, ampliando «Cuota agotada en el agente de fase», las pruebas de la tarea 25 que necesitan que `work` devuelva un error de verdad: con la cuota agotada, la etiqueta se quita, la línea final es `cuota` y no `cortada` (`abandon` no escribe nada con la vuelta ya cerrada), sin `RunOnce` `Run` espera con `backoff` y hace otra vuelta, y con `RunOnce` `Run` devuelve `errQuota` sin esperar.
  - `turnCtx` no tiene aún `carpeta_issue`: se añade aquí, con `issueFolder`.
  - Ya están `infra`, `classify`, `asFailure`, `failure`, `boardOp` (`f.addCard`, `f.setColumn`, `f.cards`), `turnCtx.end(result, reason)` (escribe la línea final y cierra la vuelta) y `telemetry.Ended`. `turn` pone la etiqueta (y escribe `fallo` si `AddLabel` da `*failure`) y la quita con un `defer`; `work` empieza en el paso 7.
  - El retraso de las lecturas de GitHub entre vueltas (el `Cards` de la vuelta siguiente tras un `SetColumn`) está resuelto: `Run` espera `readDelay` (20 s) tras una vuelta que ha trabajado y acaba sin error (decisión de la persona en la tarea 25; especificación §6.2 «Entre vueltas», arquitectura §6).
  - **Abierto para esta tarea**: la espera no cubre las lecturas dentro de la misma vuelta. Un `EnsureBoard` de `boardOp` (tablero desaparecido) justo después de un `SetColumn` de esta vuelta puede leer el tablero sin ese cambio. Hay que ver qué pasa en ese caso y decidir si hace falta algo.
- **En esta tarea**:
  - **El `EnsureBoard` dentro de la vuelta no necesita nada más**. Lo único que decide `EnsureBoard` con las tarjetas que lee es qué opción de `Status` que sobra (que no está en `columns(brain)`) puede borrar sin dejar una tarjeta sin columna (ADR-80). El Engine solo mueve tarjetas a columnas de `columns(brain)`, que nunca sobran, así que una lectura vieja tras su propio `SetColumn` no puede borrar la opción a la que la ha movido: como mucho conserva una opción vieja de la que la tarjeta acaba de salir, que se borra en un arranque posterior. Lo que sí hacía falta, y se ha hecho: si el proyecto se ha borrado, el `EnsureBoard` de `boardOp` crea uno nuevo sin tarjetas y el item leído al elegir ya no existe; `move` vacía `t.item` cuando `SetColumn` falla y el intento siguiente pide la tarjeta a `AddCard` (idempotente) en el tablero nuevo. Sin eso, mover a una fase esperaría para siempre.
  - **Paso 7 en este orden: `BranchExists` → `Push` (si falta) → `Fetch`**, con un solo `Fetch` después del push y no antes: si la respuesta del push se pierde, git no mueve `origin/issue-N` en el clon; con el `Fetch` detrás, la carpeta del issue y el sandbox siempre lo ven. `origin/<rama>` ya lo ha traído el paso 2.
  - **La línea final la escribe un solo sitio, `recordTurn` (`failures.go`)**, llamado desde `labeled` con el error de `AddLabel`, `work` o `respond` pasado por `asFailure`; `work` y `respond` solo devuelven cómo acaba la vuelta. Así el fallo de la etiqueta (nota de la tarea 25 en la 32) ya pasa por lo mismo que los de `work` y `respond`.
  - **El informe enseña los commits del más viejo al más nuevo** (`commentCommits`), como `git log --reverse` en bash; `land` los da del más nuevo al más viejo. La marca de la ronda `dudas` lleva el HEAD que devuelve `land` (o el de antes de la sesión si no hay commits), no `origin/issue-N` del clon, que no se mueve si la respuesta del push se pierde.
  - **`publish` busca el duplicado por el texto normalizado (ver más abajo) entre los comentarios de la fábrica creados desde el principio de la operación**, con ese principio adelantado 10 s (`clockSkew`): la fecha es la de GitHub, en segundos, y el reloj de la máquina puede ir algo por delante. 10 s es menos que `readDelay`, así que un comentario igual de una vuelta anterior queda fuera. Antes de repetir siempre ha esperado al menos 1 min (`infra`), más que el retraso de las lecturas.
  - **El commit vacío `[<Fase>] sin commits` solo tras una sesión de fase que ha ido bien** (*cambiado en la tarea 27 por decisión de la persona*; especificación §6.2 paso 11 y §6.9): si ha fallado (timeout, rc, sin JSON, sin esquema) o se ha quedado sin cuota, `commitLeftovers` pasa `emptyMsg` vacío; los `restos sin commit` se guardan igual en todos los casos. La sesión fallida ya queda en la telemetría, y un commit vacío por vuelta fallida solo ensuciaría `issue-N`.
  - **`publish` compara los textos normalizados**: `\r\n` como `\n` y sin espacios ni saltos al final, por si GitHub guarda el texto con CRLF o recorta el final; si no, no reconocería su comentario y lo duplicaría.
  - **`arquitectura.md` puesta al día** (decisión de la persona): §6 y §7 dicen que la línea final la escribe solo `recordTurn` desde `labeled`, que la etiqueta la quita el `defer` de la vuelta y no `abandon` (§7 y §8, de la tarea 25), cómo deduplica `publish`, y el fragmento de `infra` está en español.

## Referencias

- `../especificacion.md` §4.5 (`carpeta_issue`), §6.2 pasos 7-12, §4.6 (informe), §4.7, §6.6 (ronda dudas), §6.9, §7 (después del push), decisiones 41 y 42.
- `../arquitectura.md` §3.8 (`comment.Commit`), §3.11 (`Prepare`), §6 «Vuelta» y tabla de funciones puras (`issueFolder`), §7 (`failure`, `infra`, `publish`, cuota), decisiones 9, 13, 19 y 31.

## Al terminar

- `go test ./...` y `golangci-lint run` en verde.
- `/do-git-commit` y marcar la tarea en `../task.md`.
