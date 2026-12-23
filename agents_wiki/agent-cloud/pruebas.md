---
description: Cómo se prueba agent-cloud - en local con python3 -B -m unittest discover -s agent-cloud/tests (órdenes falsas en lugar de las de fuera, sin red), los del instalador en bin/tests, shellcheck y actionlint, qué cubre cada fichero de tests y qué no tiene, y cómo se prueba de verdad en GitHub, qué está comprobado allí y con qué permiso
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

Los tests usan carpetas temporales y órdenes falsas en lugar de `gh`, `just`, `curl`, `claude` y `opencode`:

| Fichero | Qué cubre |
|---|---|
| `test_orden.py` | `agent-cloud.sh`: las opciones, lo que comprueba del proyecto y de la rama, la confirmación con y sin terminal y el issue que crea, que `leer-peticion.sh` entiende. Con repositorios de git temporales y `origin` cambiado por uno local con `insteadOf` |
| `test_peticion.py` | `leer-peticion.sh`: el agente y el modelo, los rechazos y los títulos dentro del prompt |
| `test_agente.py` | `ejecutar-agente.sh` e `instalar-agente.sh`: la orden de cada agente, sus instrucciones y que solo recibe su clave |
| `test_gasto.py` | `resultado-agente.sh`, `extraer-gasto.sh` (la suma de las sesiones de OpenCode y cuándo queda incompleta) y lo que `comentario-gasto.sh` hace con el gasto, con salidas de OpenCode 2.6.7 recortadas y sin texto de la conversación |
| `test_progreso.py` | `progreso.py`: el texto del comentario, la ruta del plan en el prompt, cuándo no hay plan (también los ficheros que salen de la rama), las órdenes, sus salidas y los fallos de `gh` |
| `test_arranque_y_e2e.py` | `comprobar-arranque.sh` y `artefacto-e2e.sh` |
| `test_cierre.py` | `cerrar-issue.sh` y lo que dice `comentario-gasto.sh` cuando quedan tareas |
| `test_cambios.py` | `guardar-cambios.sh` y `subir-cambios.sh`: el commit de lo pendiente, la subida, cuando no hay cambios, el conflicto y que sus mensajes hablan de «el agente», sin nombrar uno |
| `test_workflow.py` | El reintento de la publicación en Pages de `agent-cloud-ejecutar.yml` |

Los demás scripts de `/agent-cloud/lib/` no tienen tests.

`--con-agent-cloud` ([instalacion.md](instalacion.md)) se prueba en la clase `AgentCloudTest` de `/bin/tests/test_agent_kit_install.py`: el enlace, la copia de la plantilla sin pisar, la etiqueta, `gh` que falta o falla, GitLab, `--solo-global` y el config.

OpenCode se puede probar de verdad en local y sin gastar: en una carpeta temporal y con otro `HOME`, lanzar seguidos `ejecutar-agente.sh`, `resultado-agente.sh` y `extraer-gasto.sh` con un modelo gratis `opencode/*`, sin clave, y un encargo pequeño.

Si no está `actionlint`, se baja de sus [releases](https://github.com/rhysd/actionlint/releases) a una carpeta temporal y se comprueba su suma; puede no conocer `queue` en `concurrency`. No mira la action ni el formulario de la plantilla: de ellos solo se comprueba en local que son YAML válido.

## En GitHub

Un workflow solo se comprueba de verdad en GitHub. Está comprobado allí:

| Caso | Qué pasa |
|---|---|
| Claude, con un cambio pequeño | La orden devuelve la URL del issue en unos segundos, el comentario pasa por todos sus estados, todos los jobs acaban en verde, el comentario dice el gasto y el modelo, se publica la web y se cierra el issue. Si el agente no commitea, los commits los hace el workflow |
| OpenCode (modelo gratis) con un plan de dos tareas | Las dos en ✅, gasto de 0 $ e issue cerrado |
| OpenCode sin modelo | Se rechaza en `permiso`, sin lanzar el agente |
| Un plan con una tarea imposible | Ejecución en verde, issue abierto y un comentario que dice que quedan tareas |
| Un encargo que rompe un test | Ejecución en rojo por `comprobar`, commits en la rama e issue abierto |

No está comprobado en GitHub:

- El reintento de la publicación en Pages ([La comprobación](arquitectura.md#la-comprobación)): solo tiene `test_workflow.py`.
- El gasto de los subagentes de OpenCode: la salida del agente no se publica, así que allí no se ve si los ha habido. Que sus pasos no salen en `opencode run` y hay que sumarlos de las sesiones está medido en local (ADR-08 de [ADR.md](ADR.md)).

Probarlo gasta de la suscripción y sube código, así que **se pide permiso al dueño antes**. Se hace en un proyecto de prueba, con una rama desechable y prompts pequeños; al acabar se borra la rama y se cierran los issues de prueba.

Para probar una rama de `agent-kit` sin subirla a `master`, en el `.github/workflows/agent-cloud.yml` del proyecto (en su rama por defecto, que es la que usan los issues) se cambian las dos cosas:

```yaml
    uses: logongas/agent-kit/.github/workflows/agent-cloud.yml@<rama>
    with:
      ref-kit: <rama>
```
