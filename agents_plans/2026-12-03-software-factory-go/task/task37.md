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

- [ ] El `grep` no encuentra nada, y no existe `do-factory-conflictos`.
- [ ] Todos los casos pasan en sesión real: salida válida, el resultado esperado y `forbidden` vacío.
- [ ] Ningún caso `Humano` ni `Cerrar` deja commits, y los `Cerrar` llevan el comentario vacío.
- [ ] Los `Humano` empiezan por `### Falta algo en tu respuesta` y los `Pendiente` no.
- [ ] El caso de `fusionar` no toca `.claude/skills/do-proyecto/` y deja `GitState` válido.
- [ ] Revisión: el formato de los comentarios devueltos (salvo con `Cerrar`, que va vacío) empieza por `### ` y no lleva marcas.

## Referencias

- `../especificacion.md` §2.2 (comentarios de la cuenta del token), §4.3, §4.6 (`fusionar`, respuestas), §4.7 (casos 2 y 6), §6.3, §6.6 (tope), decisiones 12, 40, 48 y 50.
- Versión en bash: `.claude/skills/do-factory-{fusionar,dudas,cerrar}/SKILL.md` (líneas citadas arriba).

## Al terminar

- `go test ./...` y `golangci-lint run` en verde.
- `/do-git-commit` y marcar la tarea en `../task.md`.
