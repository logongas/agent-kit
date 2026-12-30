---
description: Cómo se prueba agent-cloud - en local con python3 -B -m unittest discover -s agent-cloud/tests (órdenes falsas en lugar de las de fuera, sin red), los del instalador en bin/tests, shellcheck y actionlint, qué cubre cada fichero de tests y qué no tiene, y cómo se prueba de verdad en GitHub, qué está comprobado allí, qué no y con qué permiso
---

# Pruebas de agent-cloud

## En local

Desde la raíz del kit, sin GitHub y sin gastar de la suscripción:

```bash
python3 -B -m unittest discover -s agent-cloud/tests
shellcheck agent-cloud/agent-cloud.sh agent-cloud/lib/*.sh
python3 -B -m unittest discover -s bin/tests    # el instalador
actionlint .github/workflows/agent-cloud*.yml agent-cloud/plantilla/.github/workflows/agent-cloud.yml
```

La receta `just test-offline-fast` lanza todo esto menos `actionlint`, que no va en ninguna.

Los tests usan carpetas y repositorios de git temporales y órdenes falsas en lugar de `gh`, `curl`, `claude` y `opencode`. El `just` es falso en `test_arranque_y_e2e.py` y el de verdad en `test_comprobacion.py`:

| Fichero | Qué cubre |
|---|---|
| `test_orden.py` | `agent-cloud.sh`: las opciones, `--check`, lo que comprueba del proyecto, de la rama, del issue y de su autor, que exige todo commiteado y subido, el issue y la rama que crea desde la principal, el título y el slug, relanzar sobre el mismo issue sin tocar el resto de su texto y lo que dice si falla a medias. La petición que escribe la entiende `leer-peticion.sh`. Con `origin` cambiado por uno local con `insteadOf` |
| `test_peticion.py` | `leer-peticion.sh`: con marcas y sin ellas, el agente y el modelo, los rechazos y los títulos dentro del prompt. `elegir-rama.sh`: cuándo crea la rama, cuándo usa la que hay, varias ramas del mismo issue y los fallos |
| `test_agente.py` | `ejecutar-agente.sh` e `instalar-agente.sh`: la orden de cada agente, sus instrucciones, que solo recibe su clave, el sitio y el commit de partida, y el límite de tiempo, con procesos nietos que se resisten |
| `test_skills.py` | `instalar-skills.sh`, en una copia del kit de mentira: los skills globales y los de los grupos del proyecto, sin tocar el proyecto, y los grupos o el config que no valen |
| `test_sesion_plan.py` | `sesion-plan.sh`: cuándo se repara y qué sesión se cierra. Y el final de un plan cortado al aplicar, cortado al reparar o sin tiempo para reparar, con `ejecutar-agente.sh` y `guardar-cambios.sh` |
| `test_gasto.py` | `resultado-agente.sh` y `extraer-gasto.sh` (la suma de las sesiones de OpenCode y cuándo queda incompleta), con salidas de OpenCode 2.6.7 recortadas y sin texto de la conversación |
| `test_cambios.py` | `guardar-cambios.sh` y `subir-cambios.sh`: el commit de lo pendiente, la subida, cuando no hay cambios, el conflicto y `solo-md`, también con un rebase |
| `test_comprobacion.py` | `pasar-receta.sh` (bien, mal, sin implementar, y que no espera a lo que deja en segundo plano) y `resumen-comprobacion.sh` |
| `test_arranque_y_e2e.py` | `comprobar-arranque.sh`, `artefacto-e2e.sh` y `portada.sh` |
| `test_resultado.py` | `guardar-resultado.py`: el gasto y los tests en su sesión, un plan parado o que se vuelve a aplicar, la rama que avanza durante el push, los enlaces y rutas de fuera, un JSON raro y cada valor de `tests` |
| `test_progreso.py` | `progreso.py`: el texto del comentario, la ruta del plan en el prompt, cuándo no hay plan (también los ficheros que salen de la rama), el corte, el resultado y sus enlaces, las órdenes, sus salidas y los fallos de `gh` |
| `test_workflow.py` | Lo que solo se ve leyendo los workflows: el reintento de Pages, que los límites caben en el job, que los dos agentes se lanzan igual, que los cambios se guardan antes de ponerse en rojo, qué jobs pueden escribir y que ninguno cierra el issue |

No tiene tests propios `comprobar-permiso.sh`.

`--con-agent-cloud` ([instalacion.md](instalacion.md)) se prueba en la clase `AgentCloudTest` de `/bin/tests/test_agent_kit_install.py`: el enlace, la copia de la plantilla sin pisar, la etiqueta, `gh` que falta o falla, GitLab, `--solo-global` y el config.

OpenCode se puede probar de verdad en local y sin gastar: en una carpeta temporal y con otro `HOME`, lanzar seguidos `ejecutar-agente.sh`, `resultado-agente.sh` y `extraer-gasto.sh` con un modelo gratis `opencode/*`, sin clave, y un encargo pequeño.

Si no está `actionlint`, se baja de sus [releases](https://github.com/rhysd/actionlint/releases) a una carpeta temporal y se comprueba su suma. Su único error conocido es que no conoce `queue` en `concurrency`: no es un fallo. No mira la action ni el formulario de la plantilla: de ellos solo se comprueba en local que son YAML válido.

## En GitHub

Un workflow solo se comprueba de verdad en GitHub. Está comprobado allí, con Claude (Sonnet), planes pequeños y un proyecto pequeño (el tiempo es el de toda la ejecución, y el dinero, a precio de lista de la API):

| Caso | Qué pasa | Tiempo | Gasto |
|---|---|---|---|
| Un plan, desde la principal | Se crean el issue y su rama. Los commits quedan en la rama del issue y nada en la principal; el `.aplicado.json` lleva las dos sesiones, con su gasto y sus tests, y el comentario, el resultado y los enlaces | 7,6 min | 0,71 $ |
| Otro plan, de dos fases, desde esa rama | Usa el mismo issue y la misma rama | 10,1 min | 0,77 $ |
| Un plan que solo cambia `.md` | `comprobar` y `pages` no corren y `tests` queda en `no hacen falta` | 3,1 min | 0,03 $ |
| Un plan que deja un test roto | La reparación lo arregla y `tests` queda en `pasan` | 7,6 min | 0,81 $ |
| Un issue con el formato del formulario y sin rama, creado con `gh` | Se crea la rama del issue | 2,8 min | |
| Una tarea imposible | El plan se para, el gasto queda en el temporal y la ejecución sale en verde | | |
| Cancelar la ejecución | El comentario queda en «cancelado» | | |
| Relanzar solo el job `resultado` | No repite el commit ni el resultado del comentario | | |
| Terminar un issue sin worktree | Con las órdenes de `/do-git-issue-close` lanzadas a mano, crea el worktree desde la rama de `origin` y lo deja en un commit en la principal | | |

En todos, el issue sigue abierto hasta que se termina.

No está comprobado en GitHub:

- **OpenCode** con la reparación, el `.aplicado.json` y el límite. Sus partes solo tienen tests en local.
- Los skills de los grupos del proyecto (`instalar-skills.sh`).
- El límite de 5 h 30 min, ni una receta de tests de más de 10 minutos.
- `tests` en `fallan` o en `sin comprobar`.
- El formulario en el navegador: el issue de la prueba se creó con `gh`, con su mismo formato.
- El reintento de la publicación en Pages ([La comprobación](arquitectura.md#la-comprobación)): solo tiene `test_workflow.py`.
- El gasto de los subagentes de OpenCode: la salida del agente no se publica, así que allí no se ve si los ha habido. Que sus pasos no salen en `opencode run` y hay que sumarlos de las sesiones está medido en local (ADR-08 de [ADR.md](ADR.md)).

Probarlo gasta de la suscripción y sube código, así que **se pide permiso al dueño antes**. Se hace en un proyecto de prueba, con planes y prompts pequeños; al acabar se borran las ramas y se cierran los issues de prueba.

Para probar una rama de `agent-kit` sin subirla a `master`, en el `.github/workflows/agent-cloud.yml` del proyecto (en su rama por defecto, que es la que usan los issues) se cambian las dos cosas:

```yaml
    uses: logongas/agent-kit/.github/workflows/agent-cloud.yml@<rama>
    with:
      ref-kit: <rama>
```
