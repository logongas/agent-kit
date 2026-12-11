---
description: Reescribir el README del kit para que hable solo de los skills y del flujo de trabajo de un alumno (issue, plan, aplicar, commit, corregir, wiki, commit, cerrar), y llevar la instalación, la Software Factory y human-markdown a ficheros propios en la raíz.
---

# README de los skills y del flujo de trabajo

El README del kit pasa a explicar a un alumno cómo usar los skills en su día a día; la instalación del kit, la Software Factory y human-markdown se van a ficheros aparte en la raíz.

## Intención

Ahora el `README.md` habla casi solo del instalador (grupos, `agents.config.json`, Windows, estructura del repositorio) y no dice nada de los skills ni de cómo se trabaja con ellos. Un alumno que llega al kit no sabe qué skills hay, para qué sirve cada uno ni en qué orden se usan.

Se quiere que el README sea la guía de uso del alumno: qué hace cada skill, cuándo y dónde se lanza, y sobre todo **el flujo de trabajo global** con issues y git: crear el issue, planificar, aplicar el plan, commitear lo del agente, corregir el código a mano, que la wiki aprenda de esas correcciones, commitear, repetir si hace falta, y cerrar el issue. Lo que no es uso diario (instalador, Software Factory, human-markdown) sale del README a ficheros propios, enlazados desde él.

## Contexto

- `README.md` actual (93 líneas): instalación, Windows, uso del instalador, `agents.config.json` («Qué lleva el proyecto»), estructura. Todo ese contenido pasa a `INSTALACION.md`.
- `AGENTS.md`: documentación del kit para agentes, con la sección «Estructura» (árbol de carpetas). Solo se le añaden los ficheros nuevos.
- `software-factory/README.md` y `human-markdown/README.md`: los README técnicos de cada aplicación. **No se tocan**; los ficheros nuevos de la raíz enlazan a ellos.
- Skills globales que entran en el README (`skills/global/`): `do-git-issue-create`, `do-git-update`, `do-git-commit`, `do-git-issue-close`, `do-plan`, `do-plan-aplicar`, `do-agent-progress`, `do-wiki-update`, `k-wiki`. Lo que se dice de cada uno sale de su `SKILL.md` (y `funcionamiento.md` en los `do-git-*`); hay que comprobarlo ahí al redactar.
- Hechos de los skills en los que se apoya el flujo (comprobados en sus `SKILL.md`):
  - `do-git-issue-create "<descripción>"`: solo en la carpeta principal y en la rama `ramaPrincipalDesarrollo` (por defecto `develop`). Enseña el issue (título, Problema/Solución, tipo) y espera OK; crea el issue con `gh`/`glab`, la rama `issue_<nnn>_<titulo_acortado>` y el worktree `../<repositorio>-wt-<rama>`, hace `npm ci` en él y sube la rama. Guarda y recupera con stash lo pendiente de la carpeta principal.
  - `do-git-commit [qué]`: agrupa los cambios por funcionalidad o arreglo, enseña una tabla y espera OK. En un worktree o rama con número (la del issue): commits con solo la descripción y push de la rama, **nunca crea issues**. En la carpeta principal en `develop` (atajo): crea un issue por grupo, commit `<tipo>(#nnn):<título>`, push y cierra los issues.
  - `do-git-update`: exige no tener nada sin commitear. En la rama del issue hace merge de `origin/develop`; en `develop` (carpeta principal), rebase. Luego push.
  - `do-git-issue-close [nnn]`: solo en la carpeta principal en `develop`; sin número enseña los worktrees de issues y pregunta. La rama del issue tiene que estar commiteada. Trae `develop` a la rama si avanzó, junta todos los commits en uno `<tipo>(#nnn):<título del issue>` en `develop` (squash), push, cierra el issue y borra worktree y rama (local y en origin). Espera OK.
  - Los cuatro `do-git-*`: ante un conflicto lo resuelve un subagente, enseña una tabla de cómo y pregunta si continuar, abortar o cambiar algo. Necesitan `gh` (GitHub) o `glab` (GitLab) con sesión iniciada (`do-git-update` no) y la rama de desarrollo de `agents.config.json`.
  - `do-plan [tema]`: con Opus (si no, pregunta). Solo lectura (un hook impide modificar nada que no sea el plan). Pregunta todo lo que no sabe y, al acabar, pregunta si guarda el plan. Lo deja en `agents_plans/AAAAMMDD-HHMMSS-n-slug/` (`n` = número del issue si se está en su rama, `0` si no). Los planes se pueden encadenar (especificación → análisis → diseño → tareas) y las tareas llevan checks `- [ ]`; si son muchas, se reparten en fases (`tareas-001.md`...). También sirve solo para pensar. **El hook sigue activo el resto de la sesión: para aplicar hay que abrir una sesión nueva.**
  - `do-plan-aplicar [plan]`: con Sonnet (si no, pregunta). Sin argumento propone el último plan sin aplicar. Hace cada tarea en un subagente y la marca ✅ o ❌; un ❌ lo para todo. Al acabar actualiza la wiki y deja `<plan>.aplicado.json` (el plan ya no se vuelve a proponer). **No commitea.** Al empezar ofrece abrir agent-progress.
  - `do-agent-progress [plan]`: abre en otra ventana de terminal barras de progreso del plan y de cada fase y la tarea actual; se sale con `q`. Solo lee. Con herdr avisa además si el agente está bloqueado o parado. Necesita Python (Rich lo instala el lanzador la primera vez).
  - `do-wiki-update [commit | rango | ruta]`: sin argumento mira los cambios sin commitear. Para cuando el programador ha modificado el código que escribió el agente: saca de cada corrección la regla general y la escribe en la wiki para que el agente no repita el error. No toca el código ni commitea; lista el código que incumple la regla nueva.
  - `k-wiki`: lo carga el agente solo cuando necesita leer o escribir la wiki. El alumno no tiene que hacer nada con él.
- Grupos del proyecto (`skills/<grupo>/`): `java` (`java-spring-framework`), `angular` (`angular-developer`, `angular-material-developer`), `nestjs` (`nestjs`, `nestjs-auth`, `nestjs-data`, `nestjs-feature`, `nestjs-production`, `nestjs-testing`). Globales de herramienta: skill `playwright-cli` y agentes `playwright-test-generator`, `playwright-test-healer`, `playwright-test-planner` (`agents/global/`).

## Tareas

- [✅] Crear `/INSTALACION.md` con todo lo del README actual que no es de los skills: instalación (clonar y lanzar `agent-kit-install.sh`, qué hace la primera vez, hook `post-merge`), Windows, uso del instalador en un proyecto (opciones, qué hace cada vez, menú de grupos), `agents.config.json` (sus claves `repositorio`, `ramaPrincipalDesarrollo`, `wiki`, `planes` y `"logongas/agent-kit"`, tomando de `AGENTS.md` lo que haga falta para explicarlas), los enlaces que solo toca si apuntan al kit, y la estructura del repositorio con cómo se añade un grupo, skill o agente. Las opciones `--con-factory` y `--con-human-markdown` enlazan a `SOFTWARE-FACTORY.md` y `HUMAN-MARKDOWN.md`. Tuteo. Hecho cuando no se pierde nada del README actual (compararlo con `git show HEAD:README.md`).
- [✅] Crear `/SOFTWARE-FACTORY.md`: qué es la Software Factory contada para el alumno (de `software-factory/README.md`: lleva los issues de GitHub aprobados por la persona hasta fusionarlos, con un agente en un sandbox por issue, y pregunta en el propio issue), en qué máquinas funciona (Linux x86_64; no en Windows), cómo se instala (`agent-kit-install.sh --con-factory`, comando `software-factory`, se actualiza sola después) y enlace a `software-factory/README.md` para todo lo demás. Corto (una pantalla). Hecho cuando no contradice a `software-factory/README.md` ni a `AGENTS.md`.
- [✅] Crear `/HUMAN-MARKDOWN.md`: qué es human-markdown contado para el alumno (de `human-markdown/README.md`: app en el navegador para revisar la especificación `spec.md` que escribe el agente y pedirle cambios; la usa el agente con el skill global `human-markdown`, también desde `/do-plan` al escribir una especificación), requisitos (node 20+, herdr), cómo se instala (`agent-kit-install.sh --con-human-markdown`, comando `human-markdown`, se actualiza solo) y enlace a `human-markdown/README.md`. Corto. Hecho cuando no contradice a `human-markdown/README.md` ni a `AGENTS.md`.
- [✅] Reescribir `/README.md` para el alumno, tuteando, con el detalle de **uso, no de funcionamiento** (por skill: la orden con un ejemplo, cuándo usarlo, dónde lanzarlo y lo que hay que saber; 4-8 líneas; lo interno queda en cada `SKILL.md`, enlazado). Secciones, en este orden:
    1. **Título e introducción**: skills para Claude Code y OpenCode que dan un flujo de trabajo con issues, git, planes y wiki.
    2. **Instalación**, breve: clonar y lanzar el instalador (las tres órdenes) y, en el proyecto, `agent-kit-install.sh`; enlace a `INSTALACION.md` para todo lo demás (Windows, opciones, `agents.config.json`).
    3. **El día a día**: un diagrama **mermaid** del ciclo y debajo los pasos numerados con las órdenes:
        1. Empezar una tarea en la carpeta principal, en `develop`: `/do-git-issue-create "..."` → issue, rama `issue_nnn_...` y worktree `../<repo>-wt-issue_nnn_...`.
        2. Abrir Claude en el worktree; todo lo que sigue, hasta cerrar, se hace allí.
        3. Planificar con Opus: `/do-plan ...` → `tareas.md` con checks (si es grande, encadenar especificación → análisis → diseño → tareas).
        4. Aplicar en una **sesión nueva** y con Sonnet: `/do-plan-aplicar` (ofrece agent-progress; al acabar actualiza la wiki).
        5. Commitear lo que ha hecho el agente: `/do-git-commit`.
        6. Revisar y corregir el código a mano.
        7. `/do-wiki-update` (solo ve tus correcciones, porque lo del agente ya está commiteado) y `/do-git-commit`.
        8. Si al issue le falta algo, volver al paso 3 con otro plan (un issue puede llevar varias vueltas). Si `develop` ha avanzado y necesitas lo nuevo, `/do-git-update`.
        9. Terminar en la carpeta principal: `/do-git-issue-close nnn` → un solo commit en `develop`, issue cerrado, worktree y rama borrados. Y vuelta al paso 1.
        10. Atajo para cambios pequeños: trabajar directamente en `develop` y `/do-git-commit` crea y cierra los issues.

        El diagrama tiene que reflejar el bucle de las vueltas (paso 8) y el de un issue nuevo (paso 9).
    4. **Git** (`do-git-issue-create`, `do-git-update`, `do-git-commit`, `do-git-issue-close`): al principio una línea con los requisitos (`gh` o `glab` con sesión iniciada y la rama de desarrollo de `agents.config.json`, por defecto `develop`, con enlace a `INSTALACION.md`); que todos enseñan lo que van a hacer y esperan OK, y que los conflictos los resuelve un subagente y te pregunta. Luego una subsección por skill, diciendo si va en la carpeta principal o en el worktree.
    5. **Planes** (`do-plan`, `do-plan-aplicar`, `do-agent-progress`): dónde quedan los planes (`agents_plans/`, con el número del issue en la carpeta), la cadena de planes y las fases, Opus para planificar y Sonnet para aplicar, sesión nueva para aplicar, los checks ✅/❌ y qué hacer con un ❌ (arreglar y dejarlo en `- [ ]`), que aplicar no commitea, y agent-progress (qué enseña, `q` para salir, herdr opcional).
    6. **Wiki** (`do-wiki-update`, `k-wiki`): solo los dos skills, sin explicar la wiki. `do-wiki-update` es para cuando modificas el código tras aplicar un plan, corrigiendo lo que hizo el agente, para que no repita el error; de `k-wiki`, que no tienes que hacer nada con él porque lo usa el agente cuando necesita la wiki.
    7. **Herramientas por tecnología**: los grupos del proyecto (`java`, `angular`, `nestjs`, con sus skills) se instalan en un proyecto (`agent-kit-install.sh --grupos ...`, enlace a `INSTALACION.md`) para usar una tecnología concreta; no son parte del flujo de trabajo sino herramientas, y a medida que los agentes mejoran dejan de hacer falta. En el mismo apartado, `playwright-cli` y los agentes de Playwright, que están en todos los proyectos.
    8. **Aplicaciones**: una o dos frases de la Software Factory y de human-markdown con enlace a `SOFTWARE-FACTORY.md` y `HUMAN-MARKDOWN.md`.

  No se nombra `/do-programar`. Hecho cuando cada afirmación sobre un skill coincide con su `SKILL.md` y el mermaid es válido (bloque ```` ```mermaid ```` con un `flowchart`).
- [✅] En `/AGENTS.md`, sección «Estructura», añadir al árbol `README.md` (uso de los skills y flujo de trabajo), `INSTALACION.md`, `SOFTWARE-FACTORY.md` y `HUMAN-MARKDOWN.md`, con una línea de qué es cada uno. Nada más de `AGENTS.md` cambia.
- [✅] Comprobar: todos los enlaces relativos de `README.md`, `INSTALACION.md`, `SOFTWARE-FACTORY.md` y `HUMAN-MARKDOWN.md` apuntan a ficheros que existen; ningún fichero nombra `do-programar`; nada del README antiguo se ha perdido (está en `INSTALACION.md` o en el README nuevo); `software-factory/README.md` y `human-markdown/README.md` no han cambiado (`git diff --stat`).

## Decisiones

- El README habla solo de los skills y del flujo; la instalación va a `INSTALACION.md`, con una instalación breve en el README que enlaza a él.
- La Software Factory y human-markdown tienen cada una su fichero nuevo en la raíz (`SOFTWARE-FACTORY.md`, `HUMAN-MARKDOWN.md`), contado para el alumno y enlazando a su README técnico, que no se toca. Se nombran al final del README.
- Se escribe para el alumno que lo usa: tuteo, uso y no funcionamiento.
- Orden del README: flujo primero, luego git, planes, wiki, herramientas por tecnología y aplicaciones.
- En el flujo, **se commitea lo del agente antes de corregirlo**, para que `/do-wiki-update` sin argumento vea solo las correcciones del alumno. Los commits intermedios desaparecen con el squash al cerrar el issue.
- Un issue puede llevar varias vueltas plan → aplicar → commit → corregir → wiki → commit.
- El flujo principal es con issue y worktree; el modo sin issue previo (en `develop`, `/do-git-commit` crea y cierra los issues) sale como atajo para cambios pequeños.
- Por defecto un plan de tareas con checks por vuelta; la cadena especificación → análisis → diseño → tareas, si la tarea es grande.
- El flujo se cuenta con un diagrama mermaid y pasos numerados.
- Los grupos `java`/`angular`/`nestjs` y Playwright (`playwright-cli` y sus agentes) van en una sección de herramientas por tecnología: no son del flujo y dejan de hacer falta según mejoran los agentes.
- La sección de wiki habla solo de los dos skills, sin explicar qué es la wiki.
- Los requisitos de git van en una línea al principio de su sección; el detalle de `agents.config.json`, en `INSTALACION.md`.
- De `AGENTS.md` solo se actualiza la estructura.
- No se menciona `/do-programar`.

## Documentación

Nada: la wiki del kit (`agents_wiki/`) no habla del README ni de la organización de la documentación de usuario.

## Dudas pendientes

Nada.

## Descartado

- Enlazar sin más a los README de `software-factory/` y `human-markdown/`, sin fichero nuevo: el usuario quiere un fichero propio para cada una.
- Un fichero común para las dos aplicaciones: el usuario prefiere uno por cada una.
- Ficheros nuevos dentro de cada carpeta (`software-factory/USO.md`...): van en la raíz, junto al README.
- Aplicar, corregir y usar `/do-wiki-update <rango>` sin commit intermedio: más difícil para un alumno.
- Una sola vuelta (un plan) por issue.
- Diagrama ASCII o solo pasos: se elige mermaid, que pintan GitHub y GitLab.
- Explicar en el README qué es la wiki (carpetas, ADR, glosario).
- Detalle completo de cada skill en el README: queda en cada `SKILL.md`.

## Fuera de alcance

- Cambiar los README técnicos `software-factory/README.md` y `human-markdown/README.md`.
- Cambiar cualquier skill o el instalador.
- Mencionar `/do-programar`.
- Cambiar de `AGENTS.md` algo que no sea la estructura.
