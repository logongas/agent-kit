---
description: Tareas en seis fases para que /do-plan-aplicar aplique un plan en local, en agent-sandbox o en agent-cloud - justfile del kit, gasto en el .aplicado.json, do-test-reparar y do-test-revisar, limpieza de agent-sandbox, aplicar en el sandbox y aplicar en la nube.
sources:
  - resource: diseno.md
---

# Tareas · Aplicar un plan en local, en el sandbox o en la nube

Lleva a la práctica [diseno.md](diseno.md) en seis fases. Cada una deja el kit
funcionando, aunque no se hagan las siguientes.

## Intención

La de [diseno.md](diseno.md): un solo hábito para aplicar un plan, un solo sitio
donde mirar el resultado, un trabajo por issue y que al acabar los tests
funcionen, con menos código.

Las fases van de lo que usan todos los sitios a lo particular de cada uno. Cloud
va al final porque los proyectos usan los workflows y scripts de `master`: sus
cambios llegan a todos en cuanto se suben.

## Contexto

Averiguado leyendo el código (no se ha ejecutado ningún test, VM ni workflow).

- **Este plan cambia los skills con los que se aplica.** `~/.claude/skills`
  enlaza a esta carpeta, así que un cambio en `do-plan/planes.py` se nota al
  momento en la sesión que está aplicando el plan. Por eso
  `planes.py sesion-inicio <plan>` y `planes.py sesion-fin <plan> [--aplicado]`,
  sin más opciones, tienen que seguir funcionando siempre, también con un temporal
  abierto por la versión anterior.
- **`planes.py`** (`skills/global/do-plan/planes.py`): no usa argparse, despacha a
  mano al final del fichero. `sesion_fin` conserva las claves de más de cada
  sesión, pero pierde las de más del nivel superior. Sus tests, en
  `skills/global/do-plan/test_planes.py`, comprueban las claves exactas.
- **Añadir una sesión a un plan ya aplicado ya funciona**: `sesion-inicio` crea un
  temporal y `sesion-fin --aplicado` la añade al final del definitivo.
- **Tokens en local**: dentro de Bash, `CLAUDE_CODE_SESSION_ID` es el nombre del
  `.jsonl` de la sesión, también desde un subagente. Un mismo `message.id` sale en
  varias líneas: sumarlas todas infla mucho el gasto.
- **Skills en la VM**: solo se montan `skills/` y `agents/` del kit, no
  `agent-sandbox/lib` ni `agent-progress/lib`. Un script de un skill que corra
  dentro no puede importar de allí.
- **agent-sandbox**: con Claude y `run` normal, el gasto sale del evento `result`,
  no de `native/`. Con `--terminal` y con OpenCode sí sale de los ficheros
  recogidos.
- **agent-cloud**: los proyectos tienen copiados el workflow que llama, el
  formulario y la acción de preparar, y el instalador no los pisa. El formato de
  la petición actual tiene que seguir valiendo.
- **`git-manager/tests/e2e.sh`** lee `command_exit_code` del `result.json` de
  `agent-sandbox.sh exec`: ese campo y su formato no cambian.

## Tareas

Las fases se aplican en orden.

1. [Fase 1 · El `justfile` de agent-kit](tareas-001.md): el kit se compila y se
   prueba con `just`, como los demás proyectos.
2. [Fase 2 · El `.aplicado.json` con el gasto](tareas-002.md): cada sesión dice su
   tipo, su sitio, su gasto y sus tests, y se puede aplicar una sola fase.
3. [Fase 3 · Reparar los tests y el final en local](tareas-003.md): los skills
   `do-test-reparar` y `do-test-revisar`, lanzados al acabar un plan en local.
4. [Fase 4 · Limpiar agent-sandbox](tareas-004.md): sin conversación, parche ni
   datos en bruto, y con parada limpia al cerrar la ventana.
5. [Fase 5 · Aplicar en el sandbox](tareas-005.md): elegir el sitio y aplicar y
   reparar en una VM, en una ventana nueva.
6. [Fase 6 · Aplicar en la nube](tareas-006.md): el issue y la rama del trabajo,
   la reparación y el JSON también en agent-cloud.

## Decisiones

Se suman a las de [diseno.md](diseno.md). «ADR» marca las candidatas.

### Todos los sitios

- **La reparación va en la misma máquina que el plan, con un agente nuevo y el
  contexto limpio**: conserva lo instalado sin arrastrar la conversación. En
  local, un subagente; en el sandbox y en la nube, un segundo prompt. ADR:
  `agents_wiki/planes/ADR.md`.
- **Pedir una fase aplica solo esa.** El plan queda aplicado, y se repara, cuando
  no queda ningún check pendiente en ninguna. Lo comprueba `planes.py`, no la IA.
  ADR: `agents_wiki/planes/ADR.md`.
- **En local se guarda la cifra de entrada que salga**, aunque queda muy por debajo
  de la real (un 6 % en la mediana de 356 sesiones). La sesión va marcada como
  aproximada.
- **Los modelos van con su nombre completo** (`claude-sonnet-5-6`), que es lo que
  dan los datos.
- **`tests` vale** `pasan`, `fallan`, `sin comprobar` (no hay `justfile`) o
  `no hacen falta` (solo han cambiado `.md`).
- **La regla «solo `.md`» ignora los `*.aplicado.json`**: los escribe el propio
  proceso, y sin eso no se cumpliría nunca.
- **`AGENT_KIT_SITIO`** (`sandbox` o `cloud`) dice al skill dónde corre; sin ella,
  es local.
- **Las decisiones de aplicar planes van en `agents_wiki/planes/`**, carpeta nueva.

### Tests

- **`do-test-reparar` pasa también `test-offline-slow`**, en los proyectos que la
  tienen implementada: si no, los tests de agent-sandbox (unos 6 minutos) no se
  comprobarían al acabar un plan.
- **Los e2e también se pueden relajar o reescribir** si son demasiado estrictos o
  tautológicos: se amplía `do-test-e2e-reparar`. ADR: `agents_wiki/test-e2e/ADR.md`.
- **`do-test-e2e-reparar-todos` se elimina**: `do-test-reparar` hace lo mismo y
  más. Se acepta perder el progreso y la reanudación. ADR:
  `agents_wiki/test-e2e/ADR.md` (revisa el ADR-05).
- **En el `justfile` del kit, las recetas de aplicación acaban bien y dicen que no
  hay aplicación**, para que el kit siga el mismo camino que los demás proyectos.

### Sandbox

- **De `result.json` solo se van los datos que salían de lo eliminado**:
  `files_changed`, `tool_calls` y los de subagentes. ADR:
  `agents_wiki/agent-sandbox/ADR.md`.
- **Cerrar la ventana equivale a Ctrl+C.** ADR: `agents_wiki/agent-sandbox/ADR.md`
  (revisa el ADR-06).
- **El segundo prompt es la opción `--then-prompt` de `run`.**
- **OpenCode sigue dando su gasto**, leído en una carpeta temporal que se borra.

### Cloud

- **La petición va al final del cuerpo del issue**, y se reemplaza si ya había una:
  los workflows ya la leen de ahí y los proyectos no cambian. ADR:
  `agents_wiki/agent-cloud/ADR.md`.
- **Desde la principal se crea solo la rama en origin, sin worktree.**
  `/do-git-issue-close` lo crea si falta, también para lo lanzado desde la web.
- **La rama del formulario es opcional**: vacía o con la principal, cloud crea la
  del issue; con otra, trabaja en esa.
- **Desde una rama que no es la principal ni la de un issue, la orden para.**
- **Aplicar y reparar comparten un límite de 5 h 30 min**; al llegar se corta al
  agente y se sube lo que haya. ADR: `agents_wiki/agent-cloud/ADR.md`.
- **El resultado de las comprobaciones y los enlaces pasan al comentario de
  progreso**, sin el gasto.
- **El JSON lo commitea el último job, sin ejecutar código de la rama.**
- **La prueba real se hace en `logongas/prueba-bucle-ralph`**, con el código nuevo
  en una rama desechable de agent-kit. El usuario ha autorizado las dos cosas para
  la tarea de la prueba de la fase 6, y solo para ella.

## Documentación

Cada fase actualiza la wiki en su última tarea, que dice qué páginas y qué ADR
tocan. En resumen:

| Fase | Páginas |
|---|---|
| 1 | `agents_wiki/index.md` (cómo se compila y se prueba el kit) y las páginas de pruebas |
| 2 | `agents_wiki/planes/TEMA.md` y `ADR.md`, nuevas, enlazadas desde `index.md` |
| 3 | `agents_wiki/planes/`, `agents_wiki/test-e2e/ADR.md` |
| 4 | `agents_wiki/agent-sandbox/` casi entera |
| 5 | `agents_wiki/planes/`, `agents_wiki/agent-sandbox/`, `agents_wiki/agent-progress/` |
| 6 | `agents_wiki/agent-cloud/`, `agents_wiki/planes/`, `agents_wiki/git-manager/` si cambia |

## Dudas pendientes

- **¿El job `comprobar` de cloud pasa también `test-offline-slow`?** El diseño dice
  que el resultado que se guarda es el de ese job, que hoy no la pasa. Si no la
  pasa, el JSON podría decir `pasan` con un test lento roto. Se recomienda que sí,
  cuando esté implementada. Afecta a la fase 6.

## Discrepancias con los planes anteriores

Con [diseno.md](diseno.md):

- Los tests al acabar eran `build`, `test-offline-fast` y `test-online-slow`: se
  añade `test-offline-slow`.
- El cierre de la ventana del sandbox figuraba como límite: aquí se arregla.
- Decía que `do-test-e2e-reparar-todos` no pregunta el sitio: el skill desaparece.
- `do-test-reparar` se lanza «siempre»: también cuando solo han cambiado `.md`,
  pero entonces acaba enseguida, sin pasar tests.
- El ejemplo del JSON usa `sonnet` como nombre del modelo: va el completo.

Con `20261210-234637-0-planes-aplicados`: el JSON ya no guarda solo tiempos.

## Descartado

- **Reparar en una máquina nueva**: habría que reinstalar las dependencias.
- **Reservar una parte fija del tiempo de cloud a reparar**: cortaría antes los
  planes largos.
- **La petición de cloud en un comentario del issue**: hay que elegir cuál vale y
  comprobar a su autor.
- **Lanzar cloud con `workflow_dispatch`**: ya lo descartaba el ADR-03 de
  agent-cloud, y obligaría a cambiar todos los proyectos.
- **Crear el worktree al lanzar cloud desde la principal**: no serviría para lo
  lanzado desde la web.
- **Quitar la rama del formulario**: no se podría seguir en una que ya existe.
- **Mantener `do-test-e2e-reparar-todos`**: haría falta una señal para no reparar
  dos veces.
- **Dejar `result.json` en lo mínimo**: quitaría opciones como `--json-schema`.
- **Poner los tests de agent-sandbox en `test-offline-fast`**: 6 minutos más en
  cada fase.
- **Importar `claude_metrics.py` desde `planes.py`**: no está montado en la VM, y
  calcula el total de la sesión, no el de una franja.
- **Repartir esto en tres planes**: partiría las decisiones comunes.

## Fuera de alcance

- Lo que ya lo está en [diseno.md](diseno.md).
- **Corregir `do-programar`** para que use `just`: otro día.
- **`--then-prompt` con OpenCode o con `--terminal`**: se rechaza como error de uso.
