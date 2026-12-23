---
description: Por qué se llama agent-cloud, el código está en agent-kit y los proyectos llaman a su workflow, solo se entra con un issue etiquetado, los agentes se lanzan con su orden y no con sus actions oficiales, el issue exige permiso de escritura a su autor y a quien etiqueta el progreso de un plan lo copia un script, el agente y el modelo se eligen en cada petición y el gasto de OpenCode se suma de sus sesiones, y qué se descartó en cada caso
---

# Decisiones de agent-cloud

## ADR-01 · Se llama agent-cloud

**Contexto:** la herramienta que ejecuta un agente en GitHub Actions necesita un nombre.
**Decisión:** `agent-cloud`. *Cloud* es la palabra que usan Claude, Codex, Copilot y Cursor para un agente que trabaja en la nube, y sigue a agent-sandbox y agent-progress.
**Alternativas descartadas:** `cloud-agent` (rompe el patrón `agent-*`) y `agent-actions` (ata el nombre a GitHub).
**Consecuencias:** la etiqueta, los workflows y los artefactos se llaman `agent-cloud`. Así tampoco chocan con el `claude.yml` que instala la action oficial de Claude.

## ADR-02 · El código está en agent-kit y los proyectos llaman a su workflow

**Contexto:** varios proyectos usan lo mismo, y un arreglo tiene que llegar a todos.
**Decisión:** cada proyecto lleva tres ficheros y usa `agent-kit` en `master`.
**Alternativas descartadas:** copiar todo en cada proyecto, porque hay que reinstalar para actualizar y decidir qué pasa con lo cambiado a mano.
**Consecuencias:** un fallo en `master` llega a todos los proyectos, y los workflows compartidos tienen que estar en `.github/workflows/`, fuera de `agent-cloud/`.

## ADR-03 · Solo se entra con un issue etiquetado

**Contexto:** hay que elegir por dónde se pide un trabajo y dónde se ve cómo va.
**Decisión:** la única entrada es un issue con la etiqueta `agent-cloud`, y no hay `workflow_dispatch`. Lanzarlo desde la terminal es crear ese issue, con `agent-cloud.sh`.
**Alternativas descartadas:** lanzar sin issue, porque el resultado solo se vería en la pestaña Actions y son dos caminos que probar.
**Consecuencias:** siempre hay un issue en el que comentar el progreso, el gasto y el rechazo, y que cerrar.

## ADR-04 · Los agentes se lanzan con su orden, no con sus actions oficiales

**Contexto:** Claude y OpenCode tienen actions oficiales, como `anthropics/claude-code-action`, que ya saben lanzarlos en un workflow.
**Decisión:** el workflow instala el agente y ejecuta `claude -p` u `opencode run`, y el push lo hace otro job.
**Alternativas descartadas:** las actions oficiales, que crean sus propias ramas y pull requests y no comprueban el permiso del autor del issue cuyo texto es el prompt.
**Consecuencias:** la comprobación de permisos y la subida de los cambios son código propio, y hay que mantenerlos.

## ADR-05 · Un issue solo lanza al agente si su autor y quien pone la etiqueta tienen escritura

**Contexto:** en un repositorio público cualquiera puede crear un issue, cuyo texto es el prompt.
**Decisión:** la señal es la etiqueta, y el workflow consulta a GitHub el permiso de las dos personas antes de leer la petición.
**Alternativas descartadas:** fiarse solo de la etiqueta, porque un desconocido podría esconder instrucciones en el texto, por ejemplo en un comentario HTML, y que alguien la pusiera sin verlas.
**Consecuencias:** para atender el issue de un desconocido, alguien con escritura crea otro con sus palabras.

## ADR-06 · El progreso de un plan lo copia al issue un script, no el agente

**Contexto:** al aplicar un plan desde un issue se quiere ver en él qué tareas van hechas. El agente no recibe el `GITHUB_TOKEN`, y `/do-plan-aplicar` ya marca cada tarea en el fichero del plan.
**Decisión:** `/agent-cloud/lib/progreso.py` corre a la vez que el agente, lee los checks de los ficheros y los copia a un comentario del issue. El token lo reciben solo los pasos que lo lanzan.
**Alternativas descartadas:** pedir al agente en el prompt que cree y edite el comentario: hay que darle el token, gasta de la suscripción y puede olvidarse de marcar una tarea.
**Consecuencias:** el progreso depende del formato de los checks de `/do-plan-aplicar`: si cambia, hay que cambiar el script. El script y el agente comparten máquina y usuario, así que el token no está aislado de él; por eso solo puede leer el repositorio y escribir en issues.

## ADR-07 · El agente y el modelo se eligen en cada petición

**Contexto:** hay dos agentes, cada uno con su clave y con muchos modelos.
**Decisión:** el issue dice el agente y el modelo. El agente vacío es `claude` y su modelo vacío es `sonnet`; con OpenCode hay que escribir el modelo. Cada agente tiene su secreto (`CLAUDE_CODE_OAUTH_TOKEN` y `OPENCODE_API_KEY`).
**Alternativas descartadas:** un modelo fijo o por proyecto, porque se quiere elegir en cada trabajo; y un modelo por defecto en OpenCode, porque sus modelos cambian y el fijado dejaría de existir.
**Consecuencias:** agente y modelo son texto de fuera que hay que validar, y ningún secreto es obligatorio en el workflow: que falte el de Claude se comprueba al leer la petición.

## ADR-08 · El gasto de OpenCode se suma de sus sesiones

**Contexto:** la salida de `opencode run --format json` da el coste y los tokens de cada paso de la sesión principal, pero no de los subagentes, que son sesiones aparte.
**Decisión:** `/agent-cloud/lib/extraer-gasto.sh` pide a OpenCode sus sesiones y suma las de la salida y sus descendientes. Si no puede leerlas, suma los pasos de la salida y el comentario avisa de que falta gasto.
**Alternativas descartadas:** sumar solo la salida, porque con subagentes el gasto sale incompleto sin que se note.
**Consecuencias:** depende de `GET /api/session` de la última versión de OpenCode, que es la que se instala: si cambia, el gasto sale marcado como incompleto.
