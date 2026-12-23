---
description: Borrar la Software Factory, dejar agent-sandbox solo para trabajar en la terminal con Claude u OpenCode, y crear agent-cloud, que ejecuta un agente en GitHub Actions a partir de un issue o de la orden agent-cloud.sh, en siete fases.
---

# agent-cloud: agentes en GitHub Actions en lugar de la Software Factory

Se borra la Software Factory y se sustituye por `agent-cloud`, una herramienta pequeña del kit que ejecuta Claude Code u OpenCode en GitHub Actions. `agent-sandbox` se queda, pero solo para trabajar con el agente en la terminal.

## Intención

La Software Factory es un programa propio en Go que hace de orquestador: unas 38.000 líneas en git (13.000 sin tests), más 58 páginas de wiki. GitHub Actions ya da casi todo eso: máquinas, colas, permisos, logs y artefactos. En `prueba-bucle-ralph` se ha hecho lo mismo con unas 2.500 líneas y funciona. Se quiere:

- dejar de mantener la fábrica;
- tener lo nuevo en el kit, para instalarlo en cualquier proyecto con muy pocos ficheros y arreglarlo en un solo sitio;
- lanzarlo sin salir de la terminal mientras se programa, como `claude --cloud` o Codex Cloud, y ver el progreso en un issue;
- quitar de `agent-sandbox` lo que existía para que lo usara un programa (carpeta de resultados, preguntas en ficheros, tokens y coste), porque ahora solo lo usa una persona en su terminal.

Al acabar hay dos herramientas claras: `agent-sandbox.sh` (el agente en una VM de tu ordenador, hablas con él y sales con `/exit`) y `agent-cloud.sh` (el agente en GitHub, trabaja solo y sube los commits a la rama).

## Contexto

### Antes de aplicar

En `agent-kit` hay cambios sin commitear que hay que commitear antes: el modo `run --terminal` de `agent-sandbox` (código, tests, wiki y docs), que es la base de la fase 2, y ficheros borrados en `human-markdown/lib/app` que la persona tiene que mirar. La fase 1 empieza comprobándolo.

### De dónde sale lo nuevo

`P` = `/home/logongas/Documentos/desarrollo/prueba-bucle-ralph`. Se explica en `P/run-cloud.md` y `P/agents_wiki/comun/claude-en-github.md`; los ADR-05, 06 y 07 están en `P/agents_wiki/comun/ADR.md` y lo descartado, en `P/agents_plans/20261223-010453-0-claude-en-github-actions/`. El código:

- `P/.github/workflows/claude.yml` (entrada, permiso y cola) y `claude-ejecutar.yml` (jobs `trabajar`, `subir`, `comprobar`, `pages` y `gasto`).
- `P/.github/claude/`: 13 scripts de bash, `progreso.py` y `test_progreso.py`.
- `P/.github/actions/preparar-ubuntu/action.yml` y `P/.github/ISSUE_TEMPLATE/claude.yml`.

Lo que lleva fijo de ese proyecto: `cliente/` y `servidor/` (en `preparar-ubuntu`, `artefacto-e2e.sh`, `portada.sh` y `claude-ejecutar.yml`), y back y front obligatorios, `/health` y los puertos 8080 y 4200 (en `comprobar-arranque.sh`).

### Cómo lo hacen otros

El nombre habitual es *cloud*: Claude (*cloud sessions*, `claude --cloud "..."`), Codex Cloud, Copilot (*cloud agent*, que también corre en GitHub Actions y se prepara con un `copilot-setup-steps.yml` del proyecto) y Cursor (*Cloud Agents*). Todos trabajan en una rama y ofrecen un PR; aquí se sube directamente a la rama pedida.

### Hechos comprobados

- **Workflows compartidos de GitHub:** tienen que estar en `.github/workflows/` del repositorio que los ofrece. `agent-kit` es público, así que los pueden llamar repositorios públicos y privados. El contexto `github` es el de quien llama. Quien llama concede los permisos y el llamado solo puede bajarlos. Los secretos se pasan expresamente. Los minutos son de quien llama.
- **`opencode run` (v2.0.32)**, probado con `printf '/skill ARG' | opencode run --standalone --auto --format json --model opencode/big-pickle`: lee el prompt por la entrada estándar, encuentra el skill de `~/.claude/skills`, espera a los subagentes, sale con 0 y escribe un JSON por línea. Los eventos `step_finish` llevan `part.cost` y `part.tokens` (`input`, `output`, `reasoning`, `cache.read` y `cache.write`). Los modelos gratis `opencode/*` funcionan sin clave. Los subagentes son sesiones aparte (`agents_wiki/agent-sandbox/comportamiento.md`, «Subagentes»): su gasto no está probado que salga en esa salida.
- **El TUI de OpenCode** acepta `--auto` y `--prompt <texto>`, pero no `--model`: el modelo tendría que ir en la configuración (`OPENCODE_CONFIG_CONTENT` con `{"model":"proveedor/modelo"}`). Eso no está probado.
- **OpenCode 2** se instala con `curl -fsSL https://opencode.ai/v2/install | bash -s -- --no-modify-path`, en `~/.opencode/bin` (`agent-sandbox/lib/template/Dockerfile`).
- **El instalador** (`lib/agent-kit-install.py`) no copia hoy ficheros a los proyectos: solo enlaza. `instalar_aplicaciones` no recibe el proyecto y el hook `post-merge` solo lanza `--solo-global`.
- **`prueba-bucle-ralph`** tiene el secreto `CLAUDE_CODE_OAUTH_TOKEN` y la etiqueta `claude`. No tiene `OPENCODE_API_KEY`.

El inventario de lo que toca la fábrica está en [tareas/inventario.md](tareas/inventario.md) y el diseño de `agent-cloud`, en [tareas/agent-cloud.md](tareas/agent-cloud.md).

## Fases

1. [Borrar la Software Factory](tareas-001.md): el kit sin la fábrica, con los ordenadores donde estaba limpios de lo seguro.
2. [agent-sandbox en la terminal](tareas-002.md): `agent-sandbox.sh ["mensaje"]` abre Claude u OpenCode en la VM.
3. [Quitar lo que sobra de agent-sandbox](tareas-003.md): sin código, tests ni documentación del modo de resultados.
4. [agent-cloud en el kit, con Claude](tareas-004.md): los workflows compartidos y los scripts, sin nada propio de un proyecto.
5. [OpenCode, agente y modelo](tareas-005.md): se eligen en cada petición.
6. [La orden, el instalador y la documentación](tareas-006.md): `agent-cloud.sh` y `--con-agent-cloud`.
7. [prueba-bucle-ralph y la prueba real](tareas-007.md): el proyecto pasa a usar `agent-cloud` y se prueba en GitHub.

## Decisiones

Tomadas con el usuario:

- **Se llama `agent-cloud`**: *cloud* es la palabra de Claude, Codex, Copilot y Cursor, y sigue a `agent-sandbox` y `agent-progress`. Candidata a ADR (`agents_wiki/agent-cloud/ADR.md`).
- **El código vive en `agent-kit`** y los proyectos llaman a su workflow, siempre lo último de `master`, como los skills: un arreglo llega a todos sin reinstalar, y un fallo también. Candidata a ADR (el mismo).
- **La preparación de la máquina es una plantilla**, la de `prueba-bucle-ralph` tal cual (con `cliente/`, `servidor/` y comentarios de qué cambiar). Se copia si no existe, se adapta a mano o con un agente y no se vuelve a pisar.
- **Solo se lanza con un issue etiquetado.** Se quita `workflow_dispatch`. `agent-cloud.sh "..."` crea el issue con la etiqueta, enseña su URL y vuelve enseguida: el progreso se ve en el issue. Candidata a ADR (el mismo).
- **Comentario de progreso siempre**, también sin plan: en marcha, trabajando, subiendo, comprobando y terminado, con el enlace a la ejecución. Si hay plan, además sus tareas.
- **Los issues se cierran si la ejecución acaba en verde**, vengan de la orden o del formulario. Con un plan que acaba con tareas en ❌ o pendientes, la ejecución sigue en verde, pero el issue no se cierra.
- **Agente y modelo, en cada petición.** Modelo vacío: con Claude, `sonnet`; con OpenCode se rechaza, porque sus modelos cambian y uno fijo dejaría de existir. La clave de OpenCode va en otro secreto, `OPENCODE_API_KEY`.
- **La etiqueta y el workflow se llaman `agent-cloud`**: la action oficial de Claude instala un `claude.yml`.
- **Una receta de `just` sin implementar pone la ejecución en rojo**, como cualquier fallo.
- **GitHub Pages se publica siempre**, en todos los proyectos.
- **Se puede lanzar sobre la rama principal.** `agent-cloud.sh` pide confirmación; desde un issue no se pregunta.
- **Instalación con `--con-agent-cloud`**, guardada en `aplicaciones` de `agents.config.json`.
- **`agent-sandbox` es solo para la terminal**: sin orden `run`, con Claude y OpenCode, `.git` de solo lectura salvo `--git rw`, y las órdenes `list`, `stop` y `setup`. Candidata a ADR (`agents_wiki/agent-sandbox/ADR.md`).
- **`github/` se queda**, aunque ya no lo usa ningún skill.
- **El instalador limpia lo seguro de la fábrica** (la orden y el ejecutable) y solo avisa de las configuraciones con token, los servicios de systemd y la imagen de Docker.
- **Se borran las releases y las etiquetas `v0.1.0`, `v0.1.1`, `v0.1.2` y `v0.2.0`** de `agent-kit`.
- **La prueba real está autorizada dentro del plan**: hacer push a `master` de `agent-kit` y de `prueba-bucle-ralph`, crear issues y una rama desechable, y gastar de la suscripción.

Propuestas en el repaso final, que el usuario aceptó al mandar guardar el plan:

- De `agent-sandbox` se quitan también `--mount`, `--no-user-config` y `--skills`.
- `agent-sandbox.sh stop [<proyecto>]`: sin argumento, el proyecto actual.
- `agent-cloud.sh` tiene `--agent` y `--model`; falla si la rama no está subida o tiene commits sin subir, y solo avisa si hay cambios sin commitear.
- La prueba con OpenCode usa un modelo gratis, sin clave.
- `--con-agent-cloud` es solo para GitHub: en GitLab avisa y no instala. En Windows la orden va con Git Bash, sin `.cmd`.
- Los planes antiguos de la fábrica se quedan en `agents_plans/` como historial, y `git-manager` no se toca.

## Documentación

- **Fase 1:** se borra `agents_wiki/software-factory/` y su sección de `agents_wiki/index.md`. Se quitan las menciones y enlaces de `agent-sandbox/`, `git-manager/`, `github/` y `test-e2e/` (lista en el inventario). En `agent-sandbox/ADR.md` se borran ADR-01 y ADR-23.
- **Fase 2:** en `agent-sandbox/`, `implementacion/terminal.md`, `execution.md`, `gestion.md`, `registro.md` y `comportamiento.md` (el TUI de OpenCode). ADR-25 se reescribe:

  > **agent-sandbox es solo para trabajar en la terminal.** Contexto: existía para que otro programa lanzara agentes y leyera una carpeta de resultados; ese programa era la Software Factory, que ya no existe. Decisión: `agent-sandbox.sh ["mensaje"]` abre el TUI de Claude u OpenCode en la VM y no deja nada al acabar. Descartado: mantener el modo sin terminal, porque para trabajar solo está agent-cloud. Consecuencias: no hay resultados, preguntas en ficheros, tokens ni coste; lo que cambia se ve con git.

- **Fase 3:** se borran las páginas `contrato.md`, `implementacion/contestar.md`, `exec.md`, `foto.md`, `opencode.md`, `opencode-preguntas.md`, `opencode-resultado.md`, `preguntas.md` y `transcript.md`, los ADR que solo hablan de lo quitado (03, 07, 08, 12, 13, 14, 18, 19, 20 y 24) y lo de los demás que ya no valga.
- **Fase 4:** páginas nuevas `agents_wiki/agent-cloud/arquitectura.md`, `ADR.md` y `pruebas.md`, y su sección en `index.md`. Los ADR-05, 06 y 07 de `prueba-bucle-ralph` pasan a ese `ADR.md`, y además:

  > **Se llama agent-cloud.** Es la palabra que usan Claude, Codex, Copilot y Cursor para un agente que trabaja en la nube, y sigue a agent-sandbox y agent-progress. Descartado: `cloud-agent` (rompe el patrón `agent-*`) y `agent-actions` (ata el nombre a GitHub).

  > **El código está en agent-kit y los proyectos llaman a su workflow.** Decisión: cada proyecto lleva tres ficheros y usa `agent-kit` en `master`. Descartado: copiar todo en cada proyecto, porque hay que reinstalar para actualizar y decidir qué pasa con lo cambiado a mano. Consecuencias: un fallo en `master` llega a todos los proyectos, y los workflows compartidos tienen que estar en `.github/workflows/`, fuera de `agent-cloud/`.

  > **Solo se entra con un issue etiquetado.** Decisión: la orden de terminal crea un issue y no hay `workflow_dispatch`. Descartado: lanzar sin issue, porque el resultado solo se vería en la pestaña Actions y son dos caminos que probar.

- **Fase 5:** en `agents_wiki/agent-cloud/`, el agente, el modelo, los secretos y el gasto de OpenCode.
- **Fase 6:** página `agents_wiki/agent-cloud/instalacion.md`; fuera de la wiki, `docs/AGENT-CLOUD.md`, `docs/INSTALACION.md`, `README.md` y `AGENTS.md`.
- **Fase 7:** lo aprendido en la prueba real. En `prueba-bucle-ralph`, `claude-en-github.md` y sus ADR-05 a 07 se reducen a cómo usa agent-cloud, con enlace al kit, y `run-cloud.md` se borra.

## Dudas pendientes

Se resuelven probando al llegar a su fase:

- Cómo se le da el modelo al TUI de OpenCode y si `--auto` basta para que no pida permisos en la VM (fase 2).
- Si la salida de `opencode run --format json` incluye el gasto de los subagentes. Si no, se suma leyendo sus sesiones y, si no se puede, el comentario dice que el gasto es solo el de la sesión principal (fase 5).

## Descartado

- **Copiar todo el código en cada proyecto:** hay que reinstalar para actualizar.
- **Una preparación de la máquina por grupo del kit, una receta de `just` o una plantilla que detecte lo que hay:** el usuario prefiere la plantilla de `prueba-bucle-ralph` y adaptarla.
- **Lanzar con `workflow_dispatch`:** ver Decisiones.
- **Que `agent-cloud.sh` se quede siguiendo la ejecución, o una opción `--watch`:** el progreso está en el issue.
- **`agent-cloud.sh setup`:** la instalación va con el instalador, como las demás aplicaciones.
- **Modelo fijo o por proyecto:** se elige en cada petición.
- **Saltarse las recetas sin implementar y hacer Pages opcional:** decidido por el usuario.
- **Rechazar la rama principal:** basta con la confirmación de la orden.
- **Usar solo `claude --cloud`:** no tiene issues, progreso del plan, comprobación en otra máquina ni vídeos, y es solo para Claude.
- **Las actions oficiales de Claude y OpenCode:** crean sus propias ramas y PR, y no comprueban el permiso del autor del issue.
- **Borrar `github/` o `agent-sandbox`:** el usuario los quiere conservar.
- **`exec` en `agent-sandbox`:** lo usaba sobre todo la fábrica.
- **Tres planes en vez de uno con fases.**

## Fuera de alcance

- GitLab CI.
- Que el agente de la nube cambie `.github/workflows/`, converse en los comentarios o corrija lo que falle en `comprobar`.
- Crear un pull request o una rama nueva por ejecución.
- Llevar a la nube la conversación o los cambios sin commitear, como hace Codex.
- Cambiar `git-manager` (aunque `pull`, `close --fichero` y `close --verificar` solo los usaba la fábrica) y `github/`.
- Borrar `~/.local/state/factory/` y la imagen `factory-prueba-bucle-ralph:v1`, que parecen de otra cosa.
