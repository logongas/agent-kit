---
description: Borrar la Software Factory, completar los resultados que deja agent-sandbox al trabajar en la terminal, con Claude y con OpenCode, y crear agent-cloud, que ejecuta un agente en GitHub Actions a partir de un issue o de la orden agent-cloud.sh, en siete fases.
---

# agent-cloud: agentes en GitHub Actions en lugar de la Software Factory

Se borra la Software Factory y se sustituye por `agent-cloud`, una herramienta pequeña del kit que ejecuta Claude Code u OpenCode en GitHub Actions. `agent-sandbox` se queda entero y mejora: al trabajar con el agente en la terminal deja los mismos resultados que cuando trabaja solo, y vale también con OpenCode.

## Intención

La Software Factory es un programa propio en Go que hace de orquestador: unas 38.000 líneas en git (13.000 sin tests), más 58 páginas de wiki. GitHub Actions ya da casi todo eso: máquinas, colas, permisos, logs y artefactos. En `prueba-bucle-ralph` se ha hecho lo mismo con unas 2.500 líneas y funciona. Se quiere:

- dejar de mantener la fábrica;
- tener lo nuevo en el kit, para instalarlo en cualquier proyecto con muy pocos ficheros y arreglarlo en un solo sitio;
- lanzarlo sin salir de la terminal mientras se programa, como `claude --cloud` o Codex Cloud, y ver el progreso en un issue;
- conservar en `agent-sandbox` lo que usaba la fábrica (la carpeta de resultados, las preguntas, los tokens, el coste, `exec`...) y tenerlo también cuando una persona trabaja en la terminal.

Lo último es por un plan futuro: que a `/do-plan-aplicar` se le diga si aplica el plan en local, en un sandbox o en la nube (GitHub). Para eso hacen falta el modo en que el agente trabaja solo y saber qué ha hecho y qué ha gastado, sea cual sea el modo.

Al acabar hay dos herramientas claras: `agent-sandbox.sh` (el agente en una VM de tu ordenador, solo o contigo en la terminal, y deja una carpeta de resultados) y `agent-cloud.sh` (el agente en GitHub, trabaja solo y sube los commits a la rama).

## Contexto

### Antes de aplicar

En `agent-kit` hay cambios sin commitear que hay que commitear antes: el modo `run --terminal` de `agent-sandbox` (código, tests, wiki y docs), que es la base de las fases 2 y 3, y ficheros borrados en `human-markdown/lib/app` que la persona tiene que mirar. La fase 1 empieza comprobándolo.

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
- **El TUI de OpenCode** acepta `--auto`, `--prompt <texto>`, `--server <url>`, `--session <id>` y `--standalone`, pero no `--model`. Con `--server` y `--session` podría conectarse a un `opencode serve` como el que ya arranca `agent-sandbox`, a una sesión creada con su modelo. Visto en su ayuda, sin probar.
- **`run --terminal` hoy** es solo de Claude y ya deja `request.json`, `status.json`, `native/`, `transcript.jsonl`, `changes.patch` y `result.json`. En este quedan a `null` los tokens, el coste, los modelos, los turnos y la respuesta final, y el transcript lleva solo la conversación más reciente. OpenCode lo rechaza `prepare._check_terminal`, y su recogida (`Execution._collect_opencode`) necesita el servidor vivo y el id de la sesión.
- **Claude guarda el coste en su conversación:** líneas `cost-state` con `totalCostUSD` y `modelUsage` (tokens y coste por modelo). `transcript.py` las ignora. Falta medir cuándo se escriben y qué pasa con `/clear`.
- **OpenCode 2** se instala con `curl -fsSL https://opencode.ai/v2/install | bash -s -- --no-modify-path`, en `~/.opencode/bin` (`agent-sandbox/lib/template/Dockerfile`).
- **El instalador** (`lib/agent-kit-install.py`) no copia hoy ficheros a los proyectos: solo enlaza. `instalar_aplicaciones` no recibe el proyecto y el hook `post-merge` solo lanza `--solo-global`.
- **`prueba-bucle-ralph`** tiene el secreto `CLAUDE_CODE_OAUTH_TOKEN` y la etiqueta `claude`. No tiene `OPENCODE_API_KEY`.

El inventario de lo que toca la fábrica está en [tareas/inventario.md](tareas/inventario.md) y el diseño de `agent-cloud`, en [tareas/agent-cloud.md](tareas/agent-cloud.md).

## Fases

1. [Borrar la Software Factory](tareas-001.md): el kit sin la fábrica, con los ordenadores donde estaba limpios de lo seguro.
2. [Resultados completos de Claude en la terminal](tareas-002.md): `run --terminal` deja todas las conversaciones, los tokens, el coste y la respuesta final.
3. [OpenCode en la terminal, con los mismos resultados](tareas-003.md): `run --terminal --agent opencode`.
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
- **`agent-sandbox` conserva sus dos modos** (`run` con prompt, en que el agente trabaja solo, y `run --terminal`) y todas sus órdenes y opciones: `exec`, `answer`, `status`, las preguntas en ficheros, `--json-schema`, `--no-user-config`, `--skills` y `--mount`. Ya funcionan, tienen tests y hacen falta para el plan futuro de `/do-plan-aplicar`. Candidata a ADR (`agents_wiki/agent-sandbox/ADR.md`, ADR-01).
- **La línea de órdenes no cambia:** el TUI se abre con `run --output <dir> --terminal`, y `--output` sigue siendo obligatoria.
- **`--terminal` vale para Claude y OpenCode y deja los mismos resultados que sin ella**, menos lo que no se pueda saber, que queda a `null`. Candidata a ADR (el mismo, ADR-25).
- **Si en la terminal se abren varias conversaciones, cuentan todas:** el transcript las lleva en orden y las métricas son la suma, para que el gasto sea el real. La respuesta final es la de la última.
- **`github/` se queda**, aunque ya no lo usa ningún skill.
- **El instalador limpia lo seguro de la fábrica** (la orden y el ejecutable) y solo avisa de las configuraciones con token, los servicios de systemd y la imagen de Docker.
- **Las releases y las etiquetas `v0.1.0`, `v0.1.1`, `v0.1.2` y `v0.2.0` de `agent-kit` no se borran en este plan**: las borra el usuario a mano otro día (su ejecutable es el de la fábrica, que ya no existe).
- **La prueba real está autorizada dentro del plan**: hacer push a `master` de `agent-kit` y de `prueba-bucle-ralph`, crear issues y una rama desechable, y gastar de la suscripción.

Propuestas en el repaso final, que el usuario aceptó al mandar guardar el plan:

- `agent-cloud.sh` tiene `--agent` y `--model`; falla si la rama no está subida o tiene commits sin subir, y solo avisa si hay cambios sin commitear.
- La prueba con OpenCode usa un modelo gratis, sin clave.
- `--con-agent-cloud` es solo para GitHub: en GitLab avisa y no instala. En Windows la orden va con Git Bash, sin `.cmd`.
- En `agent-sandbox`, con varias conversaciones, el `session_id` es el de la última. OpenCode en la terminal rechaza las mismas opciones que Claude y su estado sale también del código de salida. El formato de la carpeta de resultados solo se amplía: no se quita ni se renombra ningún campo.
- Los planes antiguos de la fábrica se quedan en `agents_plans/` como historial, y `git-manager` no se toca.

## Documentación

- **Fase 1:** se borra `agents_wiki/software-factory/` y su sección de `agents_wiki/index.md`. Se quitan las menciones y enlaces de `agent-sandbox/`, `git-manager/`, `github/` y `test-e2e/` (lista en el inventario). En `agent-sandbox/ADR.md` se borra ADR-23, los demás ADR se quedan sin las menciones a la fábrica y ADR-01 se reescribe:

  > **agent-sandbox es una pieza independiente.** Contexto: ejecutar un agente en una VM aislada sirve a una persona en su terminal y también a otro programa o a un skill, que necesita saber qué ha hecho el agente, qué ha preguntado y qué ha gastado. Decisión: vive en `/agent-sandbox/`, en Python 3.10+ sin dependencias, y quien lo use lo hace por su línea de órdenes y su carpeta de resultados, que es el contrato. Descartado: dejarlo solo para la terminal y sin resultados, al desaparecer el programa que lo usaba (la Software Factory), porque harán falta para aplicar planes en un sandbox. Consecuencias: la carpeta tiene que seguir siendo estable, por eso sus JSON llevan `schema_version`.

- **Fase 2:** en `agents_wiki/agent-sandbox/`, `contrato.md` (`run --terminal`: las métricas y las varias conversaciones), `comportamiento.md` (lo medido de `cost-state` y `/clear`), `implementacion/terminal.md`, `transcript.md` y `execution.md`. En ADR-25 se cambian las consecuencias, que dicen que no hay coste, tokens ni respuesta final.
- **Fase 3:** en la misma carpeta, `contrato.md`, `comportamiento.md` (el TUI de OpenCode), `implementacion/terminal.md`, `opencode.md`, `opencode-resultado.md`, `execution.md` y `pruebas.md`. En ADR-12, que el servidor también se usa con el TUI, si es la vía elegida. ADR-25 se reescribe, manteniendo de sus alternativas descartadas las que sigan valiendo:

  > **`run --terminal` abre el TUI del agente y deja los mismos resultados.** Contexto: una persona quiere trabajar ella misma con Claude u OpenCode dentro de la VM, y saber después qué se ha hecho y qué se ha gastado. Decisión: el TUI sustituye al vigilante del modo en que el agente trabaja solo; la VM, la recogida y la carpeta de resultados son las mismas, y las métricas salen de la conversación guardada por el agente. Si se abren varias conversaciones, cuentan todas. Descartado: contar solo la última (el gasto saldría incompleto) y calcular el coste con precios propios (cambian). Consecuencias: el estado sale del código de salida, no hay preguntas en ficheros porque las contesta la persona, y lo que el agente no deje escrito queda a `null`.

- **Fase 4:** páginas nuevas `agents_wiki/agent-cloud/arquitectura.md`, `ADR.md` y `pruebas.md`, y su sección en `index.md`. Los ADR-05, 06 y 07 de `prueba-bucle-ralph` pasan a ese `ADR.md`, y además:

  > **Se llama agent-cloud.** Es la palabra que usan Claude, Codex, Copilot y Cursor para un agente que trabaja en la nube, y sigue a agent-sandbox y agent-progress. Descartado: `cloud-agent` (rompe el patrón `agent-*`) y `agent-actions` (ata el nombre a GitHub).

  > **El código está en agent-kit y los proyectos llaman a su workflow.** Decisión: cada proyecto lleva tres ficheros y usa `agent-kit` en `master`. Descartado: copiar todo en cada proyecto, porque hay que reinstalar para actualizar y decidir qué pasa con lo cambiado a mano. Consecuencias: un fallo en `master` llega a todos los proyectos, y los workflows compartidos tienen que estar en `.github/workflows/`, fuera de `agent-cloud/`.

  > **Solo se entra con un issue etiquetado.** Decisión: la orden de terminal crea un issue y no hay `workflow_dispatch`. Descartado: lanzar sin issue, porque el resultado solo se vería en la pestaña Actions y son dos caminos que probar.

- **Fase 5:** en `agents_wiki/agent-cloud/`, el agente, el modelo, los secretos y el gasto de OpenCode.
- **Fase 6:** página `agents_wiki/agent-cloud/instalacion.md`; fuera de la wiki, `docs/AGENT-CLOUD.md`, `docs/INSTALACION.md`, `README.md` y `AGENTS.md`.
- **Fase 7:** lo aprendido en la prueba real. En `prueba-bucle-ralph`, `claude-en-github.md` y sus ADR-05 a 07 se reducen a cómo usa agent-cloud, con enlace al kit, y `run-cloud.md` se borra.

## Dudas pendientes

Se resuelven probando al llegar a su fase:

- Cuándo escribe Claude `cost-state` (con `/exit`, doble Ctrl+C y `stop`) y si tras `/clear` empieza de cero o acumula (fase 2).
- Si el TUI de OpenCode puede conectarse al `opencode serve` de la VM, con su modelo y sin pedir permisos, y si después se pueden exportar todas sus sesiones (fase 3).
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
- **Dejar `agent-sandbox` solo para la terminal, sin carpeta de resultados, y borrar lo que usaba la fábrica** (era la primera versión de este plan): hará falta para aplicar planes en un sandbox.
- **Abrir el TUI con una forma corta, `agent-sandbox.sh ["mensaje"]`, y una carpeta de resultados automática u opcional:** el usuario prefiere la orden como está.
- **Tres planes en vez de uno con fases.**

## Fuera de alcance

- GitLab CI.
- Que `/do-plan-aplicar` pueda aplicar el plan en local, en un sandbox o en la nube (GitHub): será otro plan, y es el motivo de conservar `agent-sandbox` entero.
- Que el agente de la nube cambie `.github/workflows/`, converse en los comentarios o corrija lo que falle en `comprobar`.
- Crear un pull request o una rama nueva por ejecución.
- Llevar a la nube la conversación o los cambios sin commitear, como hace Codex.
- Cambiar `git-manager` (aunque `pull`, `close --fichero` y `close --verificar` solo los usaba la fábrica) y `github/`.
- Borrar las releases y las etiquetas de versión de `agent-kit` en GitHub (las borra el usuario a mano).
- Borrar `~/.local/state/factory/` y la imagen `factory-prueba-bucle-ralph:v1`, que parecen de otra cosa.
