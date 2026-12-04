---
type: tecnico
title: Tarea 30 · Vuelta de respuesta (dudas y cerrar)
description: respond con readRound y las funciones puras lastRound y roundProblem (ronda abierta), sitio del cierre o descarte cortado, Respuesta no recogida, agentes respuestas-dudas y respuestas-cerrar, afterAnswer (Pendiente, Humano, Cerrar) y cuota.
---

# Tarea 30 · Vuelta de respuesta: leer la ronda y aplicar `respuestas-*`

## Objetivo

Cuando la persona mueve un issue a Respondido:

- comprobar que la ronda vale;
- si no vale, decirlo;
- si vale y es de `dudas` o de `cerrar`, lanzar el agente que aplica las respuestas y hacer lo que devuelva.

## Depende de

Tareas 27 y 29.

## Qué hay que hacer

En `respond.go` (especificación §6.3; arquitectura §6 «Vuelta de respuesta»):

1. **Principio de `respond`**: `Fetch` (sin crear `issue-N`: si no existe, la ronda no cuadra) y la carpeta del issue con `issueFolder` (tarea 27), los dos **dentro de `respond`** para que un `*failure` suyo pase por la línea de vuelta (arquitectura decisión 31).
2. **`lastRound(comments []github.Comment, account string) roundInfo`**, pura (arquitectura §4):
   - busca el último comentario de la fábrica (`comment.IsFactory`) cuya **segunda línea** es una marca de ronda (`comment.ParseMarker`: `found` y `valid`);
   - `open`: después de él la fábrica solo ha publicado comentarios con `comment.KeepsRound` («Respuesta no recogida», «Falta algo en tu respuesta», «Falta algo en tu conflicto»). Cualquier otro comentario de la fábrica la da por aplicada (especificación §6.3, decisión 40);
   - `closed`: `"cerrado"` o `"sin fusionar"` si después hay «Cerrado» o «Cerrado sin fusionar» (`comment.Closing`).
3. **`readRound(ctx, t)`**: `Comments` (paginados), `lastRound`, `Editors` del comentario de la ronda, el HEAD de `origin/issue-N` e `IsAncestor(m.SHA, head)`, y los comentarios **posteriores** de cuentas con permiso que no son de la fábrica. Los de la cuenta del token **sin la marca** son de la persona y sí entran, también como respuestas `D-nn:` (especificación §2.2, decisión 50).
4. **Antes que nada más, el cierre o descarte cortado** (especificación §6.3 paso 1; arquitectura §6 «Vuelta de respuesta»), sin agente ni leer respuestas, porque `issue-N` puede estar ya borrada:
   - `closed == "cerrado"` → terminar el cierre;
   - `closed == "sin fusionar"` → terminar el descarte;
   - ronda `cerrar` y `closeAlreadyPushed` → comprobar la fusión y terminar el cierre.
   - Lo hace la tarea 31 (`finishClose`, `discard`, `closeAlreadyPushed`). Aquí solo el sitio, con un `TODO` que lo apunta en el log.
5. **`roundProblem(r roundInfo, issue int, head string, descends bool, badEditor string) string`**, pura (arquitectura §4). Devuelve uno de los motivos de arquitectura §12, o `""`:
   - sin ronda (`r.comment == nil`): «no hay ningún comentario de la fábrica que abra una ronda»;
   - marca mal formada (`!r.valid`): «la marca de la última ronda está mal formada»;
   - ronda cerrada (`!r.open`): «la última ronda ya se aplicó»;
   - otro issue, editor sin permiso;
   - la regla del SHA: `dudas` exige `head == m.SHA`; `cerrar` y `fallos` aceptan `head == m.SHA || descends`; `conflictos` no mira el SHA de `issue-N` (usa `m.DevSHA`, tarea 32).
   - `closed` no es un problema: el paso 4 lo mira antes.
6. Si hay problema:
   - `comment.NotCollected(persona, motivo)` con `publish`, sin marca de ronda;
   - mover a Humano;
   - línea `vuelta` con `tipo: respuesta` y `resultado: bien`: no es un fallo de la fábrica, así que no cuenta para la ronda `fallos` (arquitectura §6, decisión 24). Pone el tope a cero, pero el issue se queda en Humano y solo vuelve al bucle si la persona lo mueve;
   - fin.
7. Según `m.Kind`:
   - `dudas` y `cerrar`:
     - `Prepare(name, "issue-N", "refs/remotes/origin/issue-N")` de un sandbox **nuevo** para esta vuelta (el de antes se borró al abrir la ronda), con la regla de `Exists` de la tarea 27;
     - entrada con `persona` y `ronda`: tipo, SHA, URL, texto actual **sin marcas** con las casillas marcadas, y posteriores;
     - `runAgent(AnswersDoubts|AnswersClose)` y `Decode[Answer]`. El esquema ya exige que `Humano` empiece por `### Falta algo en tu respuesta` y que `Pendiente` no (arquitectura §3.6): si no, es `sin esquema`.
   - `conflictos` y `fallos`: delegan en la tarea 32. Hasta entonces, un `TODO` que lo deja en el log.
8. **`afterAnswer(kind comment.RoundKind, a agent.Answer) next`**, pura:
   - `Pendiente` → mover a Pendiente (el sandbox se queda);
   - `Humano` → mover a Humano y borrar el sandbox;
   - `Cerrar` en `cerrar` → cierre; en `dudas` → descarte; en otro caso → fallo de esquema.
   - `Humano` o `Cerrar` **con commits** es fallo de esquema (especificación §4.6): lo mira `discardCommits` en `land`, que los descarta, porque la ronda dejaría de valer.
9. Aplicar (arquitectura §6 «Vuelta de respuesta»):
   - `land(ctx, t, kind, before, s)`: `discardCommits` decide si se suben o se descartan, y después tira los cambios sin commit;
   - después, publicar `comment.AnswerApplied(comentario, commits)` (si `comentario` no está vacío) con `publish`;
   - después, mover.
   - Para `Cerrar`, se llama a `closeIssue` o `discard`, que hace la tarea 31. Hasta entonces, un `TODO`.
   - **El sandbox de la vuelta de respuesta se queda solo con `Pendiente`**: con `Humano` o `Cerrar` se borra siempre, también si la red de seguridad del cierre falla y el issue vuelve a Pendiente (especificación §8.8).
10. **Si la sesión falla** (timeout, rc ≠ 0, sin esquema, ficheros prohibidos, estado de git inválido, `Humano`/`Cerrar` con commits):
    - `land` descarta sus commits y se borra el sandbox;
    - no se comenta nada y el issue **se queda en Respondido** (la ronda sigue valiendo, porque `issue-N` no ha cambiado);
    - línea `vuelta` con `fallo` y `motivo`; la cuenta de fallos y la ronda `fallos` son de la tarea 32.
11. **Cuota** en la sesión de respuesta (arquitectura §7 clase 3): `land` descarta sus commits, se borra el sandbox, línea `vuelta` `cuota` y `respond` devuelve `errQuota`. El issue sigue en Respondido.
12. Todo error con el issue elegido pasa por `asFailure` (tarea 25), como en `work`. Al final de `respond`, también en los fallos, la línea final lleva `tipo: respuesta`. Una vuelta de respuesta **no** trae la rama de desarrollo; si acaba `bien`, la cuenta del tope vuelve a cero (`telemetry.TurnsSinceAnswer`, tarea 32).

## Fuera de esta tarea

- Cierre, descarte y cierre o descarte cortado (31); conflicto respondido y `fallos` (32).

## Cómo se prueba que está hecha

```bash
go test ./engine/internal/factory/...
golangci-lint run
```

- [ ] `lastRound`, con una tabla: sin ronda; marca mal formada; marca citada fuera de la segunda línea (no cuenta); ronda seguida de «Falta algo en tu respuesta» (abierta); ronda seguida de la respuesta aplicada (cerrada); ronda seguida de «Cerrado» o «Cerrado sin fusionar» (`closed`); comentario de la cuenta del token sin la marca (no es de la fábrica).
- [ ] `roundProblem`, con una tabla de sus motivos y los casos que valen:
  - `dudas` con HEAD distinto falla;
  - `cerrar` con un descendiente vale;
  - `conflictos` con HEAD distinto vale;
  - ronda cerrada → «la última ronda ya se aplicó».
- [ ] Ronda editada por una cuenta sin permiso (o `ghost`) → «Respuesta no recogida» con el login, y Humano.
- [ ] Sin ronda, y con la marca mal formada → «Respuesta no recogida».
- [ ] **Ronda ya aplicada**: respuesta `Pendiente` aplicada y la persona vuelve a mover la tarjeta a Respondido → «Respuesta no recogida: la última ronda ya se aplicó», sin agente.
- [ ] Tras una «Respuesta no recogida», la línea `vuelta` es `respuesta`/`bien`: no suma a la cuenta de fallos y `TurnsSinceAnswer` vuelve a cero.
- [ ] Comentarios de la persona con la cuenta del token (sin la marca) → entran en `ronda.posteriores` y como respuestas `D-nn:`.
- [ ] Respuesta `Humano` sin el título `### Falta algo en tu respuesta`, y `Pendiente` con ese título → `sin esquema`, línea `fallo` y el issue sigue en Respondido.
- [ ] Respuesta `Pendiente` a `dudas`:
  - commit `[Humano] Dudas resueltas` subido;
  - **después**, el comentario con el SHA enlazado;
  - Pendiente;
  - el sandbox sigue.
- [ ] Respuesta `Humano` sin commits → comentario «Falta algo», Humano y sandbox borrado.
- [ ] Respuesta `Humano` **con** commits, y `Cerrar` con commits → no se suben, el sandbox se borra, línea `vuelta` `fallo` y el issue sigue en Respondido sin comentario.
- [ ] **Sesión que falla después de hacer un commit**: no se sube nada, no se comenta, el issue sigue en Respondido y, en la vuelta siguiente, la ronda sigue valiendo.
- [ ] Cuota agotada en `respuestas-dudas` con un commit → nada subido, sandbox borrado, línea `cuota`, `errQuota` y el issue en Respondido.
- [ ] Las líneas `vuelta` de estas vueltas llevan `tipo: respuesta`.
- [ ] La entrada de la respuesta lleva el texto de la ronda sin marcas y solo los comentarios posteriores de cuentas con permiso.
- [ ] Una vuelta de respuesta no traerá la rama de desarrollo aunque haya avanzado.

## Referencias

- `../especificacion.md` §2.2, §6.3, §4.3, §4.5 (`ronda`), §4.6 (respuestas), §4.7, §8.8, decisiones 14, 31, 34, 40 y 50.
- `../arquitectura.md` §3.8 (`ParseMarker`, `IsFactory`, `KeepsRound`, `Closing`, `AnswerApplied`), §4 (`lastRound`, `roundProblem`), §6 (tabla de funciones puras, `land`, «Vuelta de respuesta»), §7 (cuota), §9 (comentarios de la fábrica), §12 («Respuesta no recogida»), decisión 34.

## Al terminar

- `go test ./...` y `golangci-lint run` en verde.
- `/do-git-commit` y marcar la tarea en `../task.md`.
