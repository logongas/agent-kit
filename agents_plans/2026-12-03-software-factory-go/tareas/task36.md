---
type: tecnico
title: Tarea 36 · Brain - los cuatro skills de fase
description: Adaptar do-factory-fase-planeando, -implementando, -creando-tests y -depurando al contrato nuevo (entrada.json, do-proyecto, k-wiki-*, informe como JSON, sin push ni comentarios), probados con sesiones reales.
---

# Tarea 36 · Brain: skills de fase

## Objetivo

Que cada skill de fase haga una unidad de trabajo como hoy, pero:

- lea la entrada de `entrada.json`;
- compile y pruebe con `do-proyecto`;
- use `k-wiki-*`;
- termine devolviendo los campos del informe, sin push ni comentarios.

## Depende de

Tarea 35.

## Qué hay que hacer

Skills en `brain/java-angular/skills/`:

- `do-factory-fase-planeando` (89 líneas);
- `do-factory-fase-implementando` (72);
- `do-factory-fase-creando-tests` (73);
- `do-factory-fase-depurando` (60).

Los cambios son casi iguales en los cuatro:

1. **Contrato**: remitir a `do-factory-comun/contrato.md` en vez de `factory/contrato.md`.
2. **Entrada**: la fase y el **motivo** de `decidir-fase` llegan en `entrada.json` (`fase`, `motivo`), y el motivo pide una sola unidad de trabajo.
3. **Compilar y probar** con el skill `do-proyecto`, en vez de la página de desarrollo de la wiki:
   - implementando L38;
   - creando-tests L48 (`proyecto.sh test <Clase>` en vez de `./mvnw test -Dtest=<Clase>`);
   - depurando L24.
   - **Nunca se cambia `.claude/skills/do-proyecto/`** (especificación §3, decisión 43): si `proyecto.sh` falla por el entorno, `ha_surgido.tipo = fallo_entorno` con el detalle. El Engine descarta la sesión que lo toque. Depurando arregla el código, no el script.
4. **Wiki** con `k-wiki-read` / `k-wiki-update` en vez de `wiki-update.md` (implementando L41-49, depurando L37). Planeando sigue sin tocar la wiki.
5. **Planes desfasados** (planeando L17, L23) con el skill `do-factory-planes-desfasados`.
6. **`do-factory-decidir`**: sin cambios en cómo se usa.
7. **Al terminar**: sustituir el bloque «Al terminar» de cada uno (planeando L72-89, implementando L61-70, creando-tests L56-73, depurando L43-60):
   - `notas.md` y commit(s) `[<Fase>] <unidad>: <resumen>`, como hoy;
   - **sin `git push`** y sin `issue_manager.sh comentar`;
   - el clon en `issue-N`, sin rebase, merge ni cherry-pick a medias y sin reescribir la historia (`do-factory-comun/contrato.md`);
   - devolver el resultado `fase.v1` como salida estructurada (`structured_output`):
     - `unidad`, `hecho`, `queda`;
     - `compila` = `{estado, orden, resultado}`: `estado` `si | no | no_probado`, la orden exacta de `do-proyecto` y su resultado;
     - `tests` = `{estado, orden, resultado}`: `estado` `pasan | fallan | no_ejecutados`;
     - `ha_surgido` = `{tipo, detalle}`: `tipo` `nada | dudas | cambio_plan | nada_que_hacer | fallo_entorno`, y `detalle` (`D-nn en dudas.md`, `C-nn en cambios-plan.md`, qué falla del entorno).
   - Lo no ejecutado se dice como no ejecutado.
8. Fuera las referencias a `agents.config.js`, al informe publicado («lo que lee la fábrica es el comentario del issue») y a `factory/formatos.md` «Los comentarios en el issue».

**Casos de `testdata/skills/`** sobre prueba-bucle-ralph, uno por fase, con un issue pequeño (por ejemplo, uno parecido al 23 «título en rojo»):

- Planeando: escribe un plan y un commit `[Planeando] ...`.
- Implementando: hace una tarea y `compila.estado = si`.
- Creando tests: una clase de tests y `tests.estado = pasan`.
- Depurando: con un test roto a propósito, lo arregla.

## Fuera de esta tarea

- Cambiar cómo trabaja cada fase: solo se adapta el contrato.

## Cómo se prueba que está hecha

```bash
grep -nE 'issue_manager|gh |git push|agents\.config\.js|\.factory/|wiki-update\.md|wiki-read\.md|página de desarrollo|factory/(contrato|formatos)' brain/java-angular/skills/do-factory-fase-*/SKILL.md
go test ./...
SF_IT_SBX=1 go test -tags skills -run 'Skills/fase' ./engine/internal/factory/...
```

- [x] El `grep` no encuentra nada.
- [x] Los cuatro casos pasan en sesión real: la salida pasa `agent.Decode`, hay al menos un commit con el prefijo de la fase y nada sin commit.
- [x] Ningún caso toca `.claude/skills/do-proyecto/` (`forbidden` vacío) y todos dejan `GitState` válido.
- [x] En los casos de implementando y creando tests, `compila.orden` y `tests.orden` son órdenes de `proyecto.sh`.
- [x] Revisión: el diff contra la copia de la tarea 08 solo toca entrada, compilar y probar, wiki y cierre.

## Cambios respecto al plan

- **`k-wiki` en vez de `k-wiki-read` / `k-wiki-update`** (de la tarea 34): el Brain trae `k-wiki`, que sustituyó a los dos; `do-factory-comun/contrato.md` ya remite a él, con la carpeta del campo `wiki` de la entrada.
- **Casos del banco** (de la tarea 34): cada caso es una carpeta `engine/internal/factory/testdata/skills/<caso>/` con `caso.json` (`base`: la rama o el commit de prueba-bucle-ralph del que sale `issue-N`; `resultado`: los campos que tiene que llevar la salida, con su valor; `commits`: el prefijo de los commits, al menos uno y todos con él, o vacío si no tiene que dejar ninguno) y `entrada.json` (la entrada de la sesión: de ella salen también el issue, la vuelta, la carpeta, la rama, la wiki, los planes y los comentarios de la fábrica). El banco comprueba además (en fase y fusionar) que no queda nada sin commit, que la salida pasa `agent.Decode`, que no hay ficheros prohibidos y que el sandbox queda en `issue-N` sin nada a medias. El nombre de la carpeta es el del subtest: para que case con el `-run` de abajo, empieza por `fase`.
- **Las órdenes del banco llevan `-timeout`** (de la tarea 34): `go test` corta a los 10 minutos y una sesión puede durar hasta su `timeout_s` de `brain.json`. Por ejemplo `SF_IT_SBX=1 SF_SKILLS_REPO=<copia local de prueba-bucle-ralph> go test -tags skills -timeout 3h -run 'Skills/fase' ./engine/internal/factory/...`; sin `SF_SKILLS_REPO`, el banco clona prueba-bucle-ralph de GitHub. La plantilla real tiene que estar ya en sbx: el banco no la construye.
- **`sin_do_proyecto` en `caso.json`** (de la tarea 35): sube la `base` tal cual, sin el commit del `do-proyecto` de ejemplo. Es para agentes que no compilan; las fases compilan y prueban con `do-proyecto`, así que sus casos no lo llevan.
- **Los casos salen de la historia real alcanzable de prueba-bucle-ralph** (de esta tarea): la del issue 23 solo queda en commits sueltos de una copia local (su rama se fusionó con squash), así que no sirve de `base`. `fase-planeando` aplica C-01 del issue 13 (`origin/issue-13`, un cambio de plan pequeño en vez de un plan nuevo); `fase-implementando` hace TAREA-04 del issue 22 (`9444c5f`); `fase-creando-tests` escribe `tareas-api.spec.ts` del issue 22 en `171e43b`, donde la suite entera pasa (en `72b7810`, la de `decidir-creando-tests`, tres `.spec.ts` viejos no compilan y `proyecto.sh test` sin filtro, el único que pasa los tests del cliente, fallaría entero; ahí `decidir-fase` elegiría Implementando, pero la base de un caso de fase solo tiene que hacer ciertos su «Cuándo toca» y su motivo); y `fase-depurando` arregla la rotura real de `eebd4b1`: tres tests que dejó desfasados un cambio pedido por el plan, en vez de un test roto a propósito.
- **El banco comprueba qué `SKILL.md` se carga y con qué se compila** (de esta tarea): `checkSkills` lee la transcripción de Claude Code en el sandbox y falla si el skill no es el del Brain; `checkCommands`, si una fase compila o prueba sin `proyecto.sh`.

## Referencias

- `../especificacion.md` §4.3 (`fase`), §4.6 (`fase`), §4.7, §3 (`do-proyecto`), decisiones 42 y 43.
- Banco de pruebas y `do-proyecto` de ejemplo: tarea 34.
- Versión en bash: `.claude/skills/do-factory-fase-*/SKILL.md` (líneas citadas arriba).

## Al terminar

- `go test ./...` y `golangci-lint run` en verde.
- `/do-git-commit` y marcar la tarea en `../tareas.md`.
