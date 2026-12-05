---
type: tecnico
title: Tarea 28 · Traer la rama de desarrollo y fusionar
description: bringDevBranch con MergeConflicts, merge limpio en el host o agente fusionar en el sandbox (resuelto lo dice git, restos sin commit, descarte de un merge con bloques), informe Fusionando y ronda conflictos con los dos SHA.
---

# Tarea 28 · Traer la rama de desarrollo: merge limpio, `fusionar` y ronda `conflictos`

## Objetivo

Completar el paso 8 de la vuelta:

- si no hay conflictos, el host hace el merge;
- si los hay, lo intenta el agente `fusionar` en el sandbox;
- si no lo resuelve, se pide ayuda a la persona con la ronda `conflictos`.

## Depende de

Tarea 27.

## Qué hay que hacer

En `devbranch.go`, `bringDevBranch(ctx, t) (stop bool, err error)` (especificación §6.2.8):

1. Si `origin/<rama>` ya es antecesor de `origin/issue-N`, no se hace nada.
2. `files := repo.MergeConflicts("origin/issue-N", "origin/<rama>")` (`merge-tree --write-tree`, sin tocar el árbol). Si está vacía, merge limpio en el host:
   - `Detach(origin/issue-N)` (el clon no tiene ramas locales `issue-N`, arquitectura §3.9);
   - `Merge origin/<rama>` (autor `git_autor`, mensaje estándar de merge);
   - `Push("HEAD", "issue-N")`, solo avance rápido, dentro de `infra` (repetible con `RemoteSHA`);
   - `SwitchDev`, porque el clon se deja siempre en la rama de desarrollo.
   - Si el push se rechaza (`ErrRejected`: alguien ha subido a `issue-N` durante la vuelta; o `*git.PushRefusedError`: protección o hook): `SwitchDev` tira el merge y es un `*failure{"push rechazado"}` o `*failure{"push rechazado por GitHub: <mensaje>"}`, como en `land` (arquitectura §6). Nada se fuerza.
   - Si `Merge` falla aunque `MergeConflicts` dijo limpio: `MergeAbort`, `SwitchDev` y `*failure` con el error (error sin clase, decisión 41).
3. Si hay conflictos:
   - `devSHA := RevParse(origin/<rama>)`, guardado en `t.devSHA`;
   - `boxes.Prepare(name, "issue-N", "refs/remotes/origin/issue-N")` si es la primera sesión de la vuelta (con la regla de `Exists` de la tarea 27) y `boxes.StartMerge(name, devSHA)`;
   - entrada con `desarrollo`: el commit y los issues `feat(#M)` que trae. Se sacan de `Log(origin/issue-N..origin/<rama>)` con asunto `feat(#M): ...`, y de cada M se leen título y cuerpo con `gh.Issue` (dentro de `infra`), solo si su autor tiene permiso (`canWrite` cacheado por vuelta);
   - `runAgent(Merge)` y `Decode[MergeResult]`.
   - Después, siempre, en este orden:
     1. `MergeInProgress`: si queda `MERGE_HEAD`, `AbortMerge` (nunca el commit de un merge sin resolver, arquitectura §3.11);
     2. `CommitLeftovers(name, "[Fusionando] restos sin commit", "", before)`: sin commit vacío;
     3. `land(Merge, before, outcome)`. En `fusionar`, `land` pasa a `forbidden` solo los ficheros que difieren a la vuelta de `before` y de `devSHA` (`.claude/skills/do-proyecto/` puede llegar de la rama de desarrollo) y pone `badMerge` si `devSHA` está dentro de lo traído pero `ConflictMarkers` encuentra bloques en `ChangedFiles(before, traído)`: se descarta (especificación §4.7, caso 6).
   - **Manda git** (especificación §4.6): resuelto solo si no quedaba `MERGE_HEAD`, `IsAncestor(devSHA, traído)` y `ConflictMarkers` no encuentra bloques (solo bloques completos) en `ChangedFiles(before, traído)`. Si la salida dice otra cosa, se apunta en el log.
   - **Resuelto**:
     - **después** del push, informe con `comment.MergeReport` (fase `Fusionando` y «Ha surgido: conflicto resuelto: <ficheros>»), con `publish` y los commits como `[]comment.Commit`;
     - la vuelta sigue.
   - **No resuelto**:
     - lo subido por `land` (por ejemplo `notas.md`) se queda, salvo con `badMerge`, que se ha descartado;
     - informe «conflicto sin resolver: ...»;
     - **ronda `conflictos`** (`comment.ConflictRound`, variante «al traer») con la marca `<!-- factory:humano:conflictos:N:<SHA issue>:<devSHA> -->` (SHA de `origin/issue-N` ya subido). Con `badMerge`, el comentario lista los ficheros con bloques (`Files`);
     - mover a Humano y `boxes.Remove`;
     - fin de la vuelta (`stop = true`).
4. **Si la sesión de `fusionar` falla** (timeout, rc ≠ 0, sin esquema) o se acaba la cuota (especificación §6.2.8, §6.9):
   - los mismos pasos 1-3 de arriba: `AbortMerge` si hay `MERGE_HEAD`, `CommitLeftovers` y `land`, que sube sus commits sin informe (`discardCommits`);
   - la vuelta acaba: `*failure` (línea `fallo`) o `errQuota` (línea `cuota`), como en la tarea 27.

## Fuera de esta tarea

- La comprobación del conflicto respondido (tarea 32) y el conflicto al cerrar (tarea 31).

## Cómo se prueba que está hecha

```bash
go test ./engine/internal/factory/...
golangci-lint run
```

Con fakes y git real (el «origin» bare recibe un commit en `<rama>` que choca o no con `issue-N`):

- [x] Sin conflicto → merge en el host con el autor `git_autor`, push de `issue-N`, sin sandbox ni agente, y la vuelta sigue a `decidir-fase`.
- [x] Ya dentro → nada.
- [x] Push de `issue-N` rechazado tras el merge limpio → `SwitchDev`, línea `fallo` «push rechazado» y el clon en la rama de desarrollo; rehusado por un hook → fallo con el mensaje, sin reintentar.
- [x] `Merge` del host que falla aunque `MergeConflicts` dijo limpio → `MergeAbort`, `SwitchDev` y línea `fallo`; no sube a `Run`.
- [x] Con conflicto y un «agente» que lo resuelve (commit de merge en el repositorio del sandbox) → `origin/issue-N` contiene `devSHA`, hay informe `Fusionando` y la vuelta sigue.
- [x] `fusionar` resuelto con cambios sin commit → commit `[Fusionando] restos sin commit`; sin cambios, ningún commit vacío.
- [x] Con conflicto y un agente que lo cancela → `notas.md` subido, informe, ronda `conflictos` con los dos SHA en la marca y las dos casillas, Humano y sandbox borrado.
- [x] Agente que dice «resuelto» pero deja `MERGE_HEAD` → vale lo que dice git (no resuelto), se llama a `AbortMerge` antes de `CommitLeftovers` y queda en el log; ningún commit sube con marcas de conflicto.
- [x] `fusionar` que deja el merge hecho con bloques de conflicto → se descarta (nada subido), y la ronda lista esos ficheros.
- [x] `fusionar` que trae de la rama de desarrollo un cambio de la persona en `.claude/skills/do-proyecto/` → permitido; `fusionar` que cambia esa carpeta por su cuenta → prohibido y descartado.
- [x] La entrada de `fusionar` lleva el issue `feat(#M)` de un autor con permiso, y no el de uno sin permiso.
- [x] `fusionar` con timeout tras un commit → merge cancelado, commit subido sin informe, línea `fallo` y sin ronda.


## Cambios respecto al plan

- **De la tarea 27**: ya están `prepareBox` (Prepare dentro de `infra` con `boxErr` y el SHA de `origin/issue-N`), `commitLeftovers` (mira antes `gitState`), `gitState`, `move`, `publish`, `removeBox`, `head`, `commentCommits` y `sessionOutcome.err()`. `bringDevBranch` está en `devbranch.go` y hoy solo mira `IsAncestor` y devuelve `error`; aquí pasa a `(stop bool, err error)` y `work` lo llama ya entre la carpeta del issue y `prepareBox`. `prepareBox` no lleva la cuenta de «primera sesión de la vuelta»: si el conflicto ya ha preparado el sandbox, `work` no vuelve a llamarlo, y el `before` de `decidir-fase` es el HEAD que deja el `land` de `fusionar`.

- **De la tarea 28** (decididas al implementarla):
  - `bringDevBranch` devuelve `(before string, stop bool, err error)`, no `(stop bool, err error)`: `before` es el HEAD que deja el `land` de `fusionar` en el sandbox ya preparado (lo subido según el push, ADR-117), y `""` si no lo ha preparado (ya dentro o merge en el host). `work` llama a `prepareBox` solo con `""`. Así los HEAD de la vuelta siguen viajando como valores, como `pushed` de `decidePhase`, y no como un campo de `turnCtx` que caduca en cuanto se sube algo.
  - `land` conserva su firma de arquitectura §6. Los ficheros con bloques del merge que descarta por `badMerge` vuelven por `turnCtx.blocks` (lo escribe solo `land`), junto a `turnCtx.devSHA`, que `land` lee para `forbidden` y `badMerge`. «Resuelto» no necesita saber `badMerge`: con el merge descartado, lo subido no contiene `devSHA`.
  - El push de `land` se parte: `pushIssue` (`RemoteSHA` + `Push`, y el `*failure` «push rechazado» o «push rechazado por GitHub: ...») lo usan `land` y el merge en el host; `push` le añade el `ResetTo(before)` del sandbox.
  - Tras el push del merge en el host se hace `Fetch` (dentro de `infra`): si la respuesta del push se pierde, `origin/issue-N` del clon se queda atrás y el sandbox saldría de ahí (ADR-117).
  - `commitLeftovers` recibe `empty bool` en vez del `sessionOutcome`: la fase pasa `s.err() == nil`; `fusionar`, `false`.
  - `badMerge` busca los bloques solo en los ficheros que cambia la propia sesión (los de `ChangedFiles(before, traído)` que tampoco están como en `devSHA`, los mismos que mira `forbidden`), no en todo `ChangedFiles(before, traído)`: un fichero con un conflicto sin resolver nunca está como en `devSHA`, así que no se pierde nada, y uno que llega tal cual de la rama de desarrollo con un bloque a propósito (un ejemplo en la documentación) no hace descartar cada merge. Es lo que dice especificación §4.6 («los ficheros que cambia la sesión»).
  - Si git contradice a `fusionar` (merge a medias, o hecho con bloques), el «por qué» de «conflicto sin resolver» es lo que ha visto git, no el `motivo` del agente, que cree haberlo resuelto.
  - `feat(#M):` se reconoce con o sin espacio detrás: los commits que deja `do-git-issue-close` en la rama de desarrollo van sin él.
  - En la entrada `desarrollo`, un `feat(#M)` cuyo issue GitHub no da (`*github.PermanentError`: borrado, transferido) se salta con un WARN: no es algo del issue de la vuelta y no debe dar un fallo en cada vuelta.

## Referencias

- `../especificacion.md` §6.2.8, §4.3 (`fusionar`), §4.5 (`desarrollo`), §4.6 (`fusionar`), §4.7 (casos 5 y 6, `do-proyecto`), §6.6 (ronda conflictos), §6.7 (bloque de conflicto), §6.9, decisiones 32, 41, 43 y 48.
- `../arquitectura.md` §3.8 (`Marker`, `comment.Commit`, `MergeReport`, `ConflictRound`), §3.9 (`MergeConflicts`, `ConflictMarkers`), §3.11 (`StartMerge`, `MergeInProgress`, `AbortMerge`, `CommitLeftovers`), §3.12 (`devbranch.go`), §6 (`forbidden`, `land`, `discardCommits`, `bringDevBranch`), §7, §12 (texto de la ronda).

## Al terminar

- `go test ./...` y `golangci-lint run` en verde.
- `/do-git-commit` y marcar la tarea en `../task.md`.
