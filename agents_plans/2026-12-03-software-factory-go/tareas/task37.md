---
type: tecnico
title: Tarea 37 · Brain - fusionar, dudas y cerrar
description: Adaptar do-factory-fusionar al agente fusionar y reducir do-factory-dudas y do-factory-cerrar al modo respuestas con salida tipada, probados con sesiones reales.
---

# Tarea 37 · Brain: `do-factory-fusionar`, `do-factory-dudas` y `do-factory-cerrar`

## Objetivo

Que los agentes `fusionar`, `respuestas-dudas` y `respuestas-cerrar` trabajen con el contrato nuevo. `dudas` y `cerrar` pierden el modo interactivo y todo lo que hoy gestiona la fábrica (mover, comentar, cerrar): solo aplican respuestas y devuelven `Pendiente | Humano | Cerrar`.

## Depende de

Tarea 36.

## Qué hay que hacer

1. **`do-factory-fusionar`** (44 líneas):
   - La intención del otro lado sale de `desarrollo` en `entrada.json` (commit e issues `feat(#M)`), en vez de `issue_manager.sh leer M` (L19).
   - Compila con `do-proyecto` (L32).
   - El merge ya llega empezado y a medias. El skill lo termina (commit `[Fusionando] ...`) o lo cancela (`git merge --abort`), con `notas.md`.
   - **Nunca deja marcas de conflicto**: un merge hecho con bloques (`<<<<<<< `, `=======`, `>>>>>>> `) se descarta entero (especificación §4.7, caso 6). Si no sabe resolver un fichero, cancela el merge.
   - `.claude/skills/do-proyecto/` queda como en `issue-N` o como en el commit de desarrollo que se trae; nunca otra cosa (especificación §4.7).
   - Al terminar (L38-44):
     - sin push y sin comentario;
     - devuelve `fusionar.v1` como salida estructurada: `resultado` (`resuelto | cancelado`), `ficheros`, `motivo` e `informe` con los campos del informe de vuelta (`compila`, `tests`, `ha_surgido`... como en la tarea 36). Manda git: el Engine mira `MERGE_HEAD`, si la rama de desarrollo está dentro y si quedan bloques de conflicto.
2. **`do-factory-dudas`** (97 líneas), **solo modo respuestas**:
   - Fuera:
     - el modo interactivo y `AskUserQuestion`;
     - `issue_manager.sh` (L18, L23, L28, L58, L79-80, L95);
     - `git push` (L72-78);
     - `cerrar.sh --descartar` (L94);
     - `respuestas.md`;
     - las líneas `HUMANO:`.
   - Lee la ronda de `entrada.json` (`ronda.texto` con las casillas marcadas y `ronda.posteriores` con los comentarios `D-nn:`).
   - Apunta las respuestas en `<carpeta_issue>/dudas.md` (y en `cambios-plan.md` si cambia un plan), con commit `[Humano] Dudas resueltas: ...`. Solo puede tocar `<carpeta_issue>/`.
   - Los comentarios posteriores pueden ser de la cuenta del token (sin la marca): son de la persona y valen como respuestas (especificación §2.2).
   - Devuelve `respuestas-dudas.v1` como salida estructurada (`resultado` y `comentario`):
     - `Pendiente` con `comentario` `### Dudas resueltas`, cada duda con su respuesta y `- **Desde**: <url>` (los commits los añade el Engine). **Nunca** empieza por `### Falta algo en tu respuesta`;
     - `Humano`, **sin commits**, con un comentario que **empieza por `### Falta algo en tu respuesta`** y dice lo que falta: ese título deja abierta la ronda (especificación §4.6, §6.3, decisión 40; lo exige el esquema);
     - `Cerrar` («Cerrarlo sin fusionar»), **sin commits** y con el comentario vacío.
   - **Ronda del tope**: `D-tope` solo está en el comentario de la ronda, no en `dudas.md`. «Seguir» y «Otra» se apuntan en `dudas.md`, «Cambiar el plan» va a `cambios-plan.md` y «Cerrarlo sin fusionar» devuelve `Cerrar`.
3. **`do-factory-cerrar`** (92 líneas), **solo modo respuestas**:
   - Fuera:
     - `cerrar.sh` y sus códigos;
     - `--verificar`;
     - `verificar.log`;
     - `factory.verificar`;
     - `issue_manager.sh`;
     - abrir la ronda (L65; la abre el Engine);
     - `git push`;
     - `HUMANO:`;
     - `AskUserQuestion`.
   - Devuelve `respuestas-cerrar.v1` como salida estructurada:
     - «Acepto cerrar» → `Cerrar`, **sin commits** y con el comentario vacío, porque lo pone el cierre;
     - «Que la fábrica siga» → `cambios-plan.md` o `notas.md` con commit `[Humano] Revisión: ...` y `Pendiente` con su comentario;
     - nada claro → `Humano` sin commits, con el comentario que empieza por `### Falta algo en tu respuesta`.
   - En los dos skills, lo que no tiene commit se tira al acabar la sesión y solo se toca `<carpeta_issue>/`.
4. Confirmar que **no** existe `do-factory-conflictos` en el Brain (no se copió en la tarea 08).

**Casos de `testdata/skills/`**:

- `fusionar` con un conflicto sencillo preparado en una rama de prueba → `resuelto`, git sin `MERGE_HEAD` y sin bloques de conflicto en los ficheros cambiados.
- `respuestas-dudas`:
  - con una casilla marcada → `Pendiente` y commit en la carpeta del plan;
  - con la respuesta `D-01: ...` en un comentario de la cuenta del token sin la marca → `Pendiente` con esa respuesta;
  - sin casillas ni comentario → `Humano` sin commits, con `### Falta algo en tu respuesta`;
  - con «Cerrarlo sin fusionar» en una ronda de tope → `Cerrar`.
- `respuestas-cerrar`:
  - «Acepto cerrar» → `Cerrar`;
  - «Que la fábrica siga» con un comentario → `Pendiente` y commit `[Humano] Revisión`.

## Fuera de esta tarea

- La ronda `conflictos` y la `fallos`, que no tienen agente.

## Cómo se prueba que está hecha

```bash
grep -nE 'issue_manager|gh |git push|agents\.config\.js|\.factory/|cerrar\.sh|verificar\.sh|^HUMANO:|AskUserQuestion|respuestas\.md' brain/java-angular/skills/do-factory-{fusionar,dudas,cerrar}/SKILL.md
test ! -e brain/java-angular/skills/do-factory-conflictos && echo sin-conflictos
go test ./...
SF_IT_SBX=1 go test -tags skills -run 'Skills/(fusionar|respuestas)' ./engine/internal/factory/...
```

- [x] El `grep` no encuentra nada, y no existe `do-factory-conflictos`.
- [x] Todos los casos pasan en sesión real: salida válida, el resultado esperado y `forbidden` vacío.
- [x] Ningún caso `Humano` ni `Cerrar` deja commits, y los `Cerrar` llevan el comentario vacío.
- [x] Los `Humano` empiezan por `### Falta algo en tu respuesta` y los `Pendiente` no.
- [x] El caso de `fusionar` no toca `.claude/skills/do-proyecto/` y deja `GitState` válido.
- [x] Revisión: el formato de los comentarios devueltos (salvo con `Cerrar`, que va vacío) empieza por `### ` y no lleva marcas.

## Cambios respecto al plan

- **`fusionar` en el banco** (de la tarea 34): con una entrada de `fusionar`, el banco empieza antes el merge del commit `desarrollo.commit` con `StartMerge` del sandbox, como `mergeInBox`, así que ese commit tiene que estar en el repositorio de prueba. Después falla si queda el merge a medias o se ha hecho con bloques de conflicto. El conflicto lo pone el caso: `base` y `desarrollo.commit` tienen que chocar (ramas o commits preparados en prueba-bucle-ralph o en la copia de `SF_SKILLS_REPO`).
- **Casos del banco** (de la tarea 34): cada caso es una carpeta `engine/internal/factory/testdata/skills/<caso>/` con `caso.json` (`base`: la rama o el commit de prueba-bucle-ralph del que sale `issue-N`; `resultado`: los campos que tiene que llevar la salida, con su valor; `commits`: el prefijo de los commits, al menos uno y todos con él, o vacío si no tiene que dejar ninguno) y `entrada.json` (la entrada de la sesión: de ella salen también el issue, la vuelta, la carpeta, la rama, la wiki, los planes y los comentarios de la fábrica). El banco comprueba además (en fusionar) que no queda nada sin commit, que la salida pasa `agent.Decode`, que no hay ficheros prohibidos y que el sandbox queda en `issue-N` sin nada a medias. El nombre de la carpeta es el del subtest: para que case con el `-run` de abajo, empieza por `fusionar` o por `respuestas`.
- **Las órdenes del banco llevan `-timeout`** (de la tarea 34): `go test` corta a los 10 minutos y una sesión puede durar hasta su `timeout_s` de `brain.json`. Por ejemplo `SF_IT_SBX=1 SF_SKILLS_REPO=<copia local de prueba-bucle-ralph> go test -tags skills -timeout 3h -run 'Skills/(fusionar|respuestas)' ./engine/internal/factory/...`; sin `SF_SKILLS_REPO`, el banco clona prueba-bucle-ralph de GitHub. La plantilla real tiene que estar ya en sbx: el banco no la construye.
- **`sin_do_proyecto` en `caso.json`** (de la tarea 35): sube la `base` tal cual, sin el commit sin prefijo del `do-proyecto` de ejemplo encima. Puede hacer falta en los casos de `respuestas-*`, que no compilan: con ese commit, el HEAD de `issue-N` ya no es el `ronda.sha` de la entrada y hay un commit «de la persona» después de la ronda.
- **El banco mira qué `SKILL.md` se ha cargado** (de la tarea 36): en toda sesión, `checkSkills` lee en la transcripción de Claude Code del sandbox (`~/.claude/projects/*/<session_id>.jsonl`) las líneas «Base directory for this skill: <carpeta>» y falla si el skill lanzado no viene de `~/.claude/skills/` o si se ha cargado algún `do-factory-*` del `.claude/skills/` del proyecto. prueba-bucle-ralph trae `do-factory-fusionar`, `-dudas` y `-cerrar` de bash con los mismos nombres. Además, en las fases, `checkCommands` exige que `compila.orden` y `tests.orden` (si se han ejecutado) sean de `.claude/skills/do-proyecto/proyecto.sh`; el `informe` de `fusionar` no lo mira: si hace falta, se le pasa también.

## Referencias

- `../especificacion.md` §2.2 (comentarios de la cuenta del token), §4.3, §4.6 (`fusionar`, respuestas), §4.7 (casos 2 y 6), §6.3, §6.6 (tope), decisiones 12, 40, 48 y 50.
- Versión en bash: `.claude/skills/do-factory-{fusionar,dudas,cerrar}/SKILL.md` (líneas citadas arriba).

## Al terminar

- `go test ./...` y `golangci-lint run` en verde.
- `/do-git-commit` y marcar la tarea en `../tareas.md`.
