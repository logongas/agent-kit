---
type: tecnico
title: Tarea 34 · Brain - skill común, planes desfasados, do-proyecto de ejemplo y banco de pruebas de skills
description: do-factory-comun con formatos.md y contrato.md adaptados (esquemas en ~/factory/esquemas/), do-factory-planes-desfasados con su script, el do-proyecto de ejemplo para Java + Angular y la prueba Go con build tag skills que lanza un agente real en un sandbox.
---

# Tarea 34 · Brain: `do-factory-comun`, `do-factory-planes-desfasados`, `do-proyecto` de ejemplo y banco de pruebas de skills

## Objetivo

Preparar lo que comparten todos los skills del Brain:

- `formatos.md` y `contrato.md` adaptados al contrato nuevo;
- el cálculo de planes desfasados como script del Brain;
- el skill `do-proyecto` de ejemplo para Java + Angular, que necesitan los skills para compilar y probar;
- una prueba Go que lanza un skill de verdad en un sandbox y valida su salida. La usan las tareas 35-37.

## Depende de

Tarea 33 (Engine completo; se usa `runAgent`) y tarea 22 (plantilla real construida).

## Qué hay que hacer

Origen: `/home/logongas/Documentos/desarrollo/bucle-ralph/prueba-bucle-ralph/factory/` (`formatos.md`, 408 líneas; `contrato.md`, 43; `planes-desfasados.sh`, 98).

1. **`brain/java-angular/skills/do-factory-comun/`**:
   - `SKILL.md`: qué es (formatos y contrato comunes de los skills de la fábrica) y cuándo leer cada fichero.
   - **`contrato.md`** adaptado:
     - **Al empezar, leer**: `~/factory/entrada.json`, la ruta que llega como argumento. Antes eran `issue_manager.sh leer/comentarios` y `agents.config.js`; ahora rama, wiki y planes vienen en la entrada.
     - `AGENTS.md` del proyecto.
     - Para la wiki, los skills `k-wiki-read` y `k-wiki-update` (copiados en el Brain en la tarea 08), en vez de `agents_wiki/wiki-read.md` y `wiki-update.md` (decisión de este plan). La carpeta de la wiki es la del campo `wiki` de la entrada.
     - Para compilar y probar, el skill `do-proyecto` del proyecto (`proyecto.sh compilar | test [filtro]`), no la página de desarrollo de la wiki.
     - **Al terminar**:
       - commits con el prefijo de la fase;
       - **sin `git push`** y sin comentar;
       - devolver el resultado de su tipo de agente como salida estructurada: Claude Code lo valida con `--json-schema` y el Engine lo lee de `structured_output`. No se escribe en un fichero ni en el texto final;
       - sin GitHub (no hay red ni token);
       - nunca crear issues.
     - **Git** (especificación §4.7, decisiones 39 y 42): no cambiar de rama, no hacer push, no forzar nada y no reescribir la historia (sin rebase, amend ni reset de commits hechos). Terminar en `issue-N`, sin un rebase, merge ni cherry-pick a medias (salvo el merge de `fusionar`, que se termina o se cancela): si no, el Engine descarta la sesión («estado de git inválido»). Los cambios sin commit de `decidir-fase` y `respuestas-*` se tiran: lo que vale se commitea.
     - **`.claude/skills/do-proyecto/` no se toca nunca** (decisión 43): es la red de seguridad. Si `proyecto.sh` falla por el entorno, se dice en el informe (`fallo_entorno`), no se arregla el script.
     - `do-factory-decidir` con `--model` explícito, como hoy.
     - **Esquemas**: remite a `~/factory/esquemas/<tipo>.v1.json`, donde el Engine deja en cada sesión los mismos esquemas que pasa con `--json-schema` (especificación §4.5, decisión 29 del diseño). No los copia ni los resume: solo dice qué fichero corresponde a cada tipo y que los nombres JSON van en español.
     - Los campos de la entrada con sus nombres: `issue`, `comentarios`, `estado`, `fases`, `fase`, `motivo`, `carpeta_issue`, `rama`, `rama_issue`, `wiki`, `planes`, `persona`, `ronda`, `desarrollo`, `vuelta`.
   - **`formatos.md`** adaptado. Se conservan:
     - «La carpeta del issue», «Los planes», `progreso.md`, `cambios-plan.md`, `dudas.md`, `notas.md`;
     - «Los commits de la vuelta»;
     - «Leer el issue», que ahora es `entrada.json`, con la lista de planes del cuerpo (`### Planes` con casillas, o el formato antiguo `## Planes`).

     Se quitan o reducen, porque son del Engine:
     - «Dónde se trabaja en el host», «Intercambio sandbox/host `.factory/`», «Telemetría», «El bloque de "Cerrado"»;
     - «Los comentarios de Humano» y «Responder desde GitHub» pasan a describir lo que llega en `entrada.json` (`ronda`, `posteriores`);
     - «Los comentarios en el issue» se sustituye por «Los campos del informe».
2. **`brain/java-angular/skills/do-factory-planes-desfasados/`**:
   - `SKILL.md` y `planes-desfasados.sh`, copiado y adaptado:
     - se lanza desde la raíz del clon, con la carpeta del issue;
     - salida igual (`al día` / `desfasado` / `desfasados: N`);
     - solo bash, git, awk y grep.
   - El `SKILL.md` dice cómo invocarlo: `bash ~/.claude/skills/do-factory-planes-desfasados/planes-desfasados.sh <carpeta>`. El tar lo deja con 0755, pero se invoca con `bash` por si acaso.
3. **`brain/java-angular/proyecto/do-proyecto/`**, el ejemplo para Java + Angular (especificación §3; arquitectura §2). Va aquí, y no en la tarea 38, para que el banco y las tareas 35-37 tengan con qué compilar y probar:
   - `SKILL.md`: cuándo y cómo se usa, con el parámetro de acción.
   - `proyecto.sh <accion> [args]`, que sale con 0 si va bien, con las órdenes de hoy:
     - `compilar`: `cd servidor && ./mvnw -q compile` y el build del cliente;
     - `test [filtro]`: `./mvnw test [-Dtest=<filtro>]` y `npx ng test --no-watch --browsers=ChromeHeadless`;
     - `verificar`: `cd servidor && ./mvnw -q verify` y `cd cliente && npm ci && npm run build && npx ng test --no-watch --browsers=ChromeHeadless`.
     - Las órdenes salen de `agents.config.js` `factory.verificar` y de la wiki de prueba-bucle-ralph.
     - Sin acción o con una desconocida, sale con ≠ 0 y un mensaje de uso.
4. **Banco de pruebas de skills** en `engine/internal/factory/skills_test.go`, con `//go:build skills` y `SF_IT_SBX=1`:
   - prepara un clon local de `logongas/prueba-bucle-ralph` (o de una ruta dada por `SF_SKILLS_REPO`) como clon del Engine;
   - si el clon no tiene `.claude/skills/do-proyecto/` (prueba-bucle-ralph no lo tiene hasta la tarea 39), copia ahí `brain/java-angular/proyecto/do-proyecto/` en un commit del clon de prueba, debajo de la rama de cada caso, que no se sube a GitHub;
   - crea el sandbox con la plantilla real;
   - para cada caso de `testdata/skills/<caso>/`, lanza `runAgent` con el `kind` y la `entrada.json` del caso (y la rama del caso) y comprueba con `agent.Decode`, más las comprobaciones propias del caso: commits esperados, ficheros tocados (`forbidden` vacío, también para `.claude/skills/do-proyecto/`) y `GitState` válido;
   - borra el sandbox al acabar.
   - Un caso mínimo para esta tarea: `planes-desfasados` lanzado con `Run` (sin Claude) sobre una carpeta de planes del repo da la salida esperada.

## Fuera de esta tarea

- Adaptar los skills de cada agente (tareas 35-37).
- El `README.md` de `proyecto/` y la plantilla de issue (tarea 38), y añadir `do-proyecto` a prueba-bucle-ralph (tarea 39).

## Cómo se prueba que está hecha

```bash
go test ./...                                                      # el Brain embebido sigue cargando
bash -n brain/java-angular/proyecto/do-proyecto/proyecto.sh
SF_IT_SBX=1 go test -tags skills -run Skills ./engine/internal/factory/...
golangci-lint run
grep -rnE 'issue_manager|gh |git push|agents\.config\.js|\.factory/|cerrar\.sh|verificar\.sh|agent/schemas' brain/java-angular/skills/do-factory-comun brain/java-angular/skills/do-factory-planes-desfasados
```

- [ ] El `grep` no encuentra nada.
- [ ] `contrato.md` dice cómo leer la entrada, dónde están los esquemas (`~/factory/esquemas/`), cómo compilar y probar con `do-proyecto`, que `.claude/skills/do-proyecto/` no se toca, que la wiki se lee y escribe con `k-wiki-*`, cómo dejar git al terminar y que se devuelve el resultado como salida estructurada, sin push.
- [ ] `proyecto.sh` sin acción o con una desconocida sale con ≠ 0 y un mensaje de uso.
- [ ] En el clon de prueba del banco, `sh .claude/skills/do-proyecto/proyecto.sh compilar` sale con 0 en el sandbox con la plantilla.
- [ ] La prueba `skills` de planes desfasados pasa en el sandbox real.
- [ ] Revisión: `formatos.md` no describe nada que haga ya el Engine.

## Cambios respecto al plan

- **Sin `salida` en la entrada** (de la tarea 07): la entrada ya no lleva el campo `salida` (la ruta para escribir el JSON si no hubiera salida estructurada): la tarea 07 comprobó que Claude Code da `structured_output`, y la persona decidió quitarlo (especificación §4.5).

## Referencias

- `../especificacion.md` §3, §4.1, §4.4-4.7, §8.3, decisiones 26, 28, 39, 42 y 43.
- `../arquitectura.md` §2 (árbol de `skills/` y `proyecto/`), §3.6 (`Input`, resultados y esquemas), decisiones 2 y 29.
- Versión en bash: `factory/contrato.md`, `factory/formatos.md`, `factory/planes-desfasados.sh`.

## Al terminar

- `go test ./...` y `golangci-lint run` en verde.
- `/do-git-commit` y marcar la tarea en `../task.md`.
