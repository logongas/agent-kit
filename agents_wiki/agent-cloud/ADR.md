---
description: Por qué se llama agent-cloud, el código está en agent-kit y los proyectos llaman a su workflow, solo se entra con el issue del trabajo, con la petición en su texto y la etiqueta, los agentes se lanzan con su orden y no con sus actions oficiales, el issue exige permiso de escritura a su autor y a quien etiqueta, el progreso de un plan lo copia un script, el agente y el modelo se eligen en cada petición, el gasto de OpenCode se suma de sus sesiones, nunca se cierra el issue ni se sube nada a la rama principal, aplicar y reparar comparten un límite de 5 h 30 min y el resultado lo commitea el último job sin ejecutar código de la rama, y qué se descartó en cada caso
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

## ADR-03 · Solo se entra con el issue del trabajo, con la petición en su texto y la etiqueta

**Contexto:** hay que elegir por dónde se pide un trabajo y dónde se ve cómo va. Un trabajo tiene ya su issue y su rama, y en él se puede lanzar a un agente varias veces.
**Decisión:** la única entrada es la etiqueta `agent-cloud` en el issue del trabajo, y no hay `workflow_dispatch`. La petición va al final del texto del issue, entre dos marcas, y cada una reemplaza a la anterior. Lanzarlo desde la terminal, con `agent-cloud.sh`, es escribirla y poner la etiqueta. Con el formulario, todo el texto del issue es la petición.
**Alternativas descartadas:**
- *Lanzar sin issue*: el resultado solo se vería en la pestaña Actions y son dos caminos que probar.
- *Un issue nuevo por petición*: un trabajo que ya tiene issue acabaría con varios, y con sus cambios en ramas distintas.
- *La petición en un comentario*: el evento de poner la etiqueta trae el texto del issue, no sus comentarios, y habría que decidir cuál vale y comprobar quién escribió cada uno.

**Consecuencias:** siempre hay un issue en el que comentar el progreso y el rechazo. El prompt se queda escrito en él. Las marcas llevan un identificador al azar, para que un texto con marcas parecidas no pase por la petición.

## ADR-04 · Los agentes se lanzan con su orden, no con sus actions oficiales

**Contexto:** Claude y OpenCode tienen actions oficiales, como `anthropics/claude-code-action`, que ya saben lanzarlos en un workflow.
**Decisión:** el workflow instala el agente y ejecuta `claude -p` u `opencode run`, y el push lo hace otro job.
**Alternativas descartadas:** las actions oficiales, que crean sus propias ramas y pull requests y no comprueban el permiso del autor del issue cuyo texto es el prompt.
**Consecuencias:** la comprobación de permisos y la subida de los cambios son código propio, y hay que mantenerlos.

## ADR-05 · Un issue solo lanza al agente si su autor y quien pone la etiqueta tienen escritura

**Contexto:** en un repositorio público cualquiera puede crear un issue, cuyo texto lleva el prompt, y su autor puede cambiarlo cuando quiera.
**Decisión:** la señal es la etiqueta, y el workflow consulta a GitHub el permiso de las dos personas antes de leer la petición y de crear la rama. `agent-cloud.sh` mira el del autor antes de lanzar, para no dejar una petición que se va a rechazar.
**Alternativas descartadas:** fiarse solo de la etiqueta, porque un desconocido podría esconder instrucciones en el texto, por ejemplo en un comentario HTML, y que alguien la pusiera sin verlas.
**Consecuencias:** en el issue de un desconocido no se puede trabajar con agent-cloud: alguien con escritura crea otro con sus palabras.

## ADR-06 · El progreso de un plan lo copia al issue un script, no el agente

**Contexto:** al aplicar un plan desde un issue se quiere ver en él qué tareas van hechas. El agente no recibe el `GITHUB_TOKEN`, y `/do-plan-aplicar` ya marca cada tarea en el fichero del plan.
**Decisión:** `/agent-cloud/lib/progreso.py` corre a la vez que el agente, lee los checks de los ficheros y los copia a un comentario del issue. El token lo reciben solo los pasos que lo lanzan.
**Alternativas descartadas:** pedir al agente en el prompt que cree y edite el comentario: hay que darle el token, gasta de la suscripción y puede olvidarse de marcar una tarea.
**Consecuencias:** el progreso depende del formato de los checks de `/do-plan-aplicar`: si cambia, hay que cambiar el script. El script y el agente comparten máquina y usuario, así que el token no está aislado de él; por eso solo puede leer el repositorio y escribir en issues.

## ADR-07 · El agente y el modelo se eligen en cada petición

**Contexto:** hay dos agentes, cada uno con su clave y con muchos modelos.
**Decisión:** la petición dice el agente y el modelo, y el que repara los tests usa los mismos. El agente vacío es `claude` y su modelo vacío es `sonnet`; con OpenCode hay que escribir el modelo. Cada agente tiene su secreto (`CLAUDE_CODE_OAUTH_TOKEN` y `OPENCODE_API_KEY`).
**Alternativas descartadas:** un modelo fijo o por proyecto, porque se quiere elegir en cada trabajo; y un modelo por defecto en OpenCode, porque sus modelos cambian y el fijado dejaría de existir.
**Consecuencias:** agente y modelo son texto de fuera que hay que validar, y ningún secreto es obligatorio en el workflow: que falte el de Claude se comprueba al leer la petición.

## ADR-08 · El gasto de OpenCode se suma de sus sesiones

**Contexto:** la salida de `opencode run --format json` da el coste y los tokens de cada paso de la sesión principal, pero no de los subagentes, que son sesiones aparte.
**Decisión:** `/agent-cloud/lib/extraer-gasto.sh` pide a OpenCode sus sesiones y suma las de la salida y sus descendientes. Si no puede leerlas, suma los pasos de la salida y lo marca como incompleto; un gasto incompleto queda a `null` en el `.aplicado.json` del plan.
**Alternativas descartadas:** sumar solo la salida, porque con subagentes el gasto sale incompleto sin que se note.
**Consecuencias:** depende de `GET /api/session` de la última versión de OpenCode, que es la que se instala: si cambia, el gasto de los planes aplicados con OpenCode no se conoce.

## ADR-09 · Cloud nunca cierra el issue ni sube nada a la rama principal

**Contexto:** el agente trabaja solo, y su trabajo hay que revisarlo. En la forma de trabajar del kit, un issue acaba en un solo commit en la rama principal, que hace `/do-git-issue-close`.
**Decisión:** agent-cloud trabaja siempre en una rama que no es la principal. Si se pide sin rama o con la principal, usa la del issue o la crea. El issue queda abierto, acabe como acabe.
**Alternativas descartadas:**
- *Cerrar el issue si todo sale en verde*: diría que está hecho sin que el cambio esté en la rama principal.
- *Que cloud lleve también la rama a la principal*: entraría código sin revisar.
- *Trabajar en la rama principal pidiendo confirmación*: desde la web no hay a quién pedírsela, y un fallo del agente quedaría en la rama de todos.
- *Crear el worktree al lanzarlo*: no valdría para lo que se lanza desde la web.

**Consecuencias:** el trabajo lo termina la persona con `/do-git-issue-close`, que por eso crea el worktree si la rama solo está en `origin`. Las ramas que no se terminan se quedan en `origin`.

## ADR-10 · Aplicar y reparar comparten un límite de 5 h 30 min

**Contexto:** GitHub corta un job a las 6 horas, y con él se pierde lo que no se haya subido. Un plan grande y la reparación de sus tests pueden pasar de ahí.
**Decisión:** los dos agentes trabajan en el mismo job, con un límite común de 5 h 30 min desde que empieza. Al llegar se corta al que esté trabajando, con todo lo que haya lanzado, y se sube lo hecho. La ejecución sale en rojo.
**Alternativas descartadas:**
- *Reparar en otro job*: tendría sus propias 6 horas, pero en una máquina nueva, en la que habría que volver a instalar las dependencias.
- *Reservar una parte fija del tiempo a reparar*: cortaría antes los planes largos.
- *Dejar que corte GitHub*: se pierde todo.

**Consecuencias:** un plan que lo gasta todo queda sin reparar, y se repara después con `/do-test-reparar`. Un plan cortado se retoma lanzándolo otra vez desde la rama del issue: lo que está en ✅ no se repite.

## ADR-11 · El resultado lo commitea el último job, sin ejecutar código de la rama

**Contexto:** el gasto se sabe cuando acaba cada agente, y cómo han quedado los tests, después de `comprobar`, cuando los cambios ya están subidos. Los dos van en el `.aplicado.json` del plan (ADR-01 de [los planes](/agents_wiki/planes/TEMA.md)).
**Decisión:** el job `resultado` hace un segundo commit, solo con ese fichero. Como puede escribir en el repositorio y el fichero está en una rama en la que ha escrito el agente, la lee de los objetos de git, sin bajarla a una carpeta, y usa el `planes.py` del kit.
**Alternativas descartadas:**
- *Que lo escriba el agente*: no sabe lo que gasta ni cómo ha ido la comprobación.
- *Bajar la rama y cambiar el fichero*: un enlace simbólico puesto por el agente haría leer o escribir fuera del plan con permiso de escritura.
- *Decirlo solo en el comentario*: serían dos sitios para lo mismo.

**Consecuencias:** la rama acaba con un commit que no ha pasado por `comprobar`, y no hace falta, porque solo cambia el JSON. Al terminar el issue se junta con los demás.
