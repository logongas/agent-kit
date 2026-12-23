---
description: Qué es agent-cloud (un agente, Claude Code u OpenCode, en GitHub Actions a partir de un issue etiquetado) y cómo está hecho - los ficheros del kit y los de cada proyecto, la orden agent-cloud.sh, los workflows compartidos, las carpetas, los jobs y sus permisos, la petición, el agente y el modelo, los secretos, la subida de los cambios, la comprobación, Pages, el progreso, el gasto de cada agente, el cierre del issue, las reglas de seguridad y los riesgos y comportamientos conocidos
---

# Arquitectura de agent-cloud

agent-cloud ejecuta un agente en GitHub Actions sobre una rama de un proyecto. Se le pide con un issue etiquetado, que se puede crear desde la terminal con [`agent-cloud.sh`](#la-orden-agent-cloudsh), sube los commits a la rama (sin pull request), comprueba el resultado en otra máquina, publica el informe de los tests e2e en GitHub Pages, comenta lo que ha costado y, si todo ha ido bien, cierra el issue.

El agente es Claude Code u OpenCode, y cada petición elige cuál y con qué modelo (ADR-07 de [ADR.md](ADR.md)).

## Ficheros

En el kit (cómo se desarrolla, en [`/agent-cloud/README.md`](/agent-cloud/README.md)):

| Dónde | Qué es |
|---|---|
| `/.github/workflows/agent-cloud.yml` | La entrada (`workflow_call`): permiso, lectura de la petición y cola por rama |
| `/.github/workflows/agent-cloud-ejecutar.yml` | El trabajo (`workflow_call`), en cinco jobs. Está aparte para que la cola lo cubra entero |
| `/agent-cloud/agent-cloud.sh` | La [orden de terminal](#la-orden-agent-cloudsh) que crea el issue |
| `/agent-cloud/lib/` | Los scripts de los jobs, en bash, y `progreso.py`, que explican en su cabecera sus variables de entorno, y `orden.sh`, lo que hace `agent-cloud.sh` |
| `/agent-cloud/plantilla/` | Lo que lleva cada proyecto, con las mismas rutas |
| `/agent-cloud/tests/` | Tests de los scripts y de la orden ([pruebas.md](pruebas.md)) |

Los workflows compartidos están fuera de `agent-cloud/` porque GitHub obliga a que estén en `.github/workflows/` (ADR-02 de [ADR.md](ADR.md)).

En cada proyecto, tres ficheros, que copia de la plantilla [el instalador](instalacion.md) (`--con-agent-cloud`) y se commitean:

| Fichero | Qué es |
|---|---|
| `.github/workflows/agent-cloud.yml` | Con la etiqueta `agent-cloud` en un issue, llama al workflow del kit en `master` con los permisos y los dos secretos |
| `.github/ISSUE_TEMPLATE/agent-cloud.yml` | El formulario, con los campos `Rama`, `Agente`, `Modelo` y `Prompt` |
| `.github/actions/agent-cloud-preparar/action.yml` | Prepara Ubuntu para el proyecto. Entrada: `proyecto`. Viene para un back de Java en `servidor/` y un front de npm en `cliente/`, y hay que adaptarla (comentarios `ADAPTAR`) |

Además el proyecto necesita las recetas `build`, `test-offline-fast`, `start`, `info`, `test-online-slow` y `stop` en su `justfile`, y en GitHub la etiqueta `agent-cloud`, el secreto del agente que se vaya a usar ([Los secretos](#los-secretos)) y Pages con origen «GitHub Actions».

## La orden `agent-cloud.sh`

```
agent-cloud.sh [--agent claude|opencode] [--model MODELO] [--] "PROMPT"
```

Crea el issue etiquetado para la rama actual, escribe su URL y termina. Es de bash (`/agent-cloud/lib/orden.sh`), usa `git` y `gh` y deja en la salida estándar solo la URL. Sale con 0 si ha creado el issue, con 1 si algo falla y con 2 si está mal escrita.

Antes de crearlo comprueba, para no dejar un issue que la ejecución va a rechazar o que trabaje sobre algo distinto de lo que se ve en local:

- El agente, el modelo y el prompt, con los mismos límites que `leer-peticion.sh`.
- Que `origin` es de `github.com` (con los `insteadOf` aplicados o tal como está escrito) y que la rama por defecto del repositorio tiene `.github/workflows/agent-cloud.yml`.
- Que la rama actual existe en `origin` y no tiene commits sin subir. Los cambios sin commitear solo dan un aviso.
- En la rama principal de desarrollo o en la rama por defecto pide confirmación, porque los commits van directos a ella; sin terminal no sigue.

El texto del issue es el mismo que deja el formulario ([La petición](#la-petición)) y se pasa a `gh` por la entrada estándar, sin evaluarlo. El título es la primera línea del prompt con texto, recortada a 80 caracteres. No mira los secretos: eso lo hace el workflow.

## Las carpetas de cada job

- `kit/`: `agent-kit`, de donde salen los scripts. La entrada `ref-kit` (por defecto `master`) permite probar otra rama.
- `config/`: la rama por defecto del proyecto, de donde sale `agent-cloud-preparar`.
- `proyecto/`: la rama de trabajo.

## Los jobs

| Job | Qué hace | Permisos del `GITHUB_TOKEN` | Secretos |
|---|---|---|---|
| `permiso` | Comprueba quién lo pide, lee la rama, el agente, el modelo y el prompt, deja el artefacto `agent-cloud-prompt` y, si falla, lo explica en el issue | `contents: read`, `issues: write` | No |
| `ejecutar` | Llama a `agent-cloud-ejecutar.yml`, en la cola `agent-cloud-<rama>` | `contents: write`, `issues: write`, `pages: write`, `id-token: write` | Los recibe y los pasa |
| `trabajar` | Prepara la máquina, instala el agente pedido y los skills, lanza el agente, lleva el progreso y deja sus commits y el gasto | `contents: read`, `issues: write` | La clave del agente pedido, solo en el paso que lo lanza |
| `subir` | Sube los commits a la rama y anuncia «subiendo» y «comprobando» | `contents: write`, `issues: write` | No |
| `comprobar` | Compila, prueba, arranca y pasa los e2e a lo que ha quedado en la rama | `contents: read` | No |
| `pages` | Publica la portada, el informe y los vídeos | `pages: write`, `id-token: write` | No |
| `resultado` | Deja el progreso en «terminado», comenta el gasto y el resultado y cierra el issue si toca | `issues: write` | No |

Los artefactos se llaman `agent-cloud-prompt`, `agent-cloud-bundle`, `agent-cloud-gasto`, `agent-cloud-logs` y `agent-cloud-pages-<intento>`, menos `e2e`. Se guardan 30 días, salvo el de Pages, que tiene el plazo de su action.

`pages` y `resultado` bajan `agent-kit` sin `contents: read` porque es público.

## La petición

El workflow no lee el formulario sino el texto del issue (`/agent-cloud/lib/leer-peticion.sh`): la rama es lo que hay tras el primer `### Rama`, y el prompt, todo lo que sigue al primer `### Prompt` posterior, aunque tenga otros títulos. Por eso `Prompt` es el último campo del formulario. `### Agente` y `### Modelo` solo cuentan entre esos dos y pueden faltar. Vale el texto que tenía el issue al ponerle la etiqueta, y el agente no recibe ni el título ni los comentarios.

| `Agente` | `Modelo` vacío | `Modelo` escrito |
|---|---|---|
| `claude` o vacío | `sonnet` | Un nombre sin `/` |
| `opencode` | Se rechaza | `proveedor/modelo` |

El agente se compara con esa lista cerrada y el modelo con un patrón que no le deja empezar por `-`, porque se pasa como argumento a la orden del agente. El patrón solo mira la forma: un modelo que no existe falla al lanzar el agente.

La petición se rechaza, con un comentario que no repite nada del issue, si no se puede confirmar el permiso de escritura (ADR-05 de [ADR.md](ADR.md)), si el issue no tiene ese formato, si la rama o el prompt están vacíos, si el agente o el modelo no valen, si se pide Claude sin su secreto o si la rama no es válida o no existe. La rama no se crea.

## Los secretos

| Secreto | Para | Si falta |
|---|---|---|
| `CLAUDE_CODE_OAUTH_TOKEN` | Claude Code (la suscripción) | La petición de Claude se rechaza en `permiso`, que solo recibe si tiene valor |
| `OPENCODE_API_KEY` | OpenCode | No se comprueba: los modelos gratis `opencode/*` funcionan sin clave. Una clave mala hace fallar al agente, también con un modelo gratis |

Ninguno es obligatorio en los workflows, y al agente solo le llega el suyo. OpenCode no recibe claves de otros proveedores: la petición admite cualquier `proveedor/modelo`, pero uno que necesite la clave de su proveedor no la tiene.

## El agente

`trabajar` instala solo el agente pedido, en su última versión y con su instalador oficial (`instalar-agente.sh`), enlaza en `$HOME/.claude/skills` los skills globales de la copia `kit/`, de donde los leen los dos, e instala `playwright-cli` (`instalar-skills.sh`). `ejecutar-agente.sh` lo lanza con el prompt por la entrada estándar (ADR-04 de [ADR.md](ADR.md)):

| Agente | Orden | Sin pedir permisos | Instrucciones fijas |
|---|---|---|---|
| Claude Code | `claude -p --output-format json` | `--dangerously-skip-permissions` | `--append-system-prompt` |
| OpenCode | `opencode run --standalone --format json` | `--auto` | No tiene esa opción: van en un fichero fuera del proyecto, que no acaba en un commit, cargado con `instructions` de `OPENCODE_CONFIG_CONTENT` |

- Las instrucciones son las mismas: leer `AGENTS.md`, decidir él lo que no esté claro, comprobar con `just`, no hacer push ni cambiar de rama y, si aplica un plan, no abrir `agent-progress`, parar si ya está aplicado y marcar cada tarea al terminarla.
- Claude va sin tareas en segundo plano (`CLAUDE_CODE_DISABLE_BACKGROUND_TASKS=1`): con `claude -p`, los subagentes en segundo plano hacen que el principal espere de más o los deje a medias.
- El paso acaba bien aunque el agente falle, para que se guarden los cambios. El rojo lo pone después `resultado-agente.sh`, que solo escribe en el log el motivo del error.
- OpenCode acaba bien si sale con 0, ha terminado algún paso (`step_finish`) y no ha dejado ningún evento `error`. Con OpenCode 2.6.7, un modelo que no existe, un modelo sin `/` y una clave mala salen con código 1 y un evento `error`.

No hay tope propio de tiempo ni de gasto.

## La subida de los cambios

`guardar-cambios.sh` commitea lo que haya quedado sin commitear y mete los commits nuevos en un bundle. `subir` lo aplica a la rama (`subir-cambios.sh`): si la rama ha avanzado, hace un rebase, y nunca fuerza. No se sube nada si hay conflicto o si el agente ha dejado commits distintos en la rama de trabajo y fuera de ella; quedan en el artefacto. `subir` corre también con `trabajar` en rojo si hay commits. El push va con el `GITHUB_TOKEN`, con el que GitHub no admite cambios en `.github/workflows/`.

## La comprobación

`comprobar` corre en una máquina limpia sobre el commit que ha quedado en la rama. No deshace nada: solo decide el color.

| Paso | Qué hace | Cuándo |
|---|---|---|
| Compilar | `just build` | Si la máquina se ha preparado |
| Tests | `just test-offline-fast` | Si compila |
| Arrancar | `just start` | Si compila, aunque fallen los tests |
| Responde | `comprobar-arranque.sh`: todos los servicios de `just info` están `running` y la URL de la app (la de `front` o, si no hay, la de `back`) contesta con un código menor que 500 | Si arranca |
| Tests e2e | `just test-online-slow` | Si arranca |

Una receta que falla, también porque está sin implementar, pone la ejecución en rojo.

No hay rutas ni puertos de ningún proyecto. `artefacto-e2e.sh` borra antes de los e2e los informes y vídeos que haya, y después prepara el artefacto `e2e` como `informe/` (la carpeta `playwright-report` con `index.html` menos profunda, fuera de `node_modules`) y `videos/` (de `.run/videos/`), sin enlaces simbólicos.

Si el artefacto `e2e` lleva informe, `pages` publica en GitHub Pages una portada (`portada.sh`), el informe y los vídeos, aunque los e2e hayan fallado. Cada publicación sustituye a la anterior, y la cola `pages` es de todo el repositorio. Sin informe queda publicado lo que hubiera. GitHub puede tardar en listar el artefacto recién subido y `deploy-pages` no encontrarlo ([actions/deploy-pages#451](https://github.com/actions/deploy-pages/issues/451)): el job espera un minuto y vuelve a publicar una vez, sin subirlo otra vez.

## El progreso, el gasto y el issue

**Progreso** (`progreso.py`, ADR-06 de [ADR.md](ADR.md)): un comentario por ejecución, haya plan o no, con el estado («en marcha», «trabajando», «subiendo», «comprobando», «terminado»), el agente, el modelo pedido y el enlace a la ejecución. Hay plan si detrás de `/do-plan-aplicar` viene la ruta de un `.md` (vale la primera) que existe dentro de la rama y que, él o sus fases `X-NNN.md`, tiene checks; entonces enseña además la barra y las tareas. `trabajar` da el id del comentario y el estado del plan (`sin-plan`, `completo`, `incompleto` o vacío si no se puede leer), y los demás jobs solo cambian la línea del estado. Nunca hace fallar la ejecución.

**Gasto**: `extraer-gasto.sh` deja en `gasto.json`, con la misma forma para los dos agentes, solo números, booleanos y los nombres de los modelos (`claude-*`, o `proveedor/modelo` con OpenCode). `comentario-gasto.sh` hace con ello el comentario: el agente, el modelo pedido, la tabla por modelo, el resultado de `subir` y de cada paso de `comprobar` y los enlaces. Si el agente no deja un resultado, el gasto no se conoce. Con Claude sale del JSON de `claude -p`, y el dinero es el precio de lista de la API, no lo que se paga con la suscripción.

Con OpenCode, la salida de `opencode run` no lleva los pasos de los subagentes, que son sesiones aparte (ADR-08 de [ADR.md](ADR.md)):

- El gasto se suma de las sesiones que guarda OpenCode: las que aparecen en la salida y sus descendientes por `parentID`, en cualquier nivel. Por eso `extraer-gasto.sh` corre en la misma máquina y con el mismo `HOME` que el agente.
- Se piden con `opencode api --standalone GET /api/session`, desde una carpeta vacía para no cargar la configuración de ningún proyecto. La lista va por páginas y el cursor se pone en la ruta, porque con `--param` no hace caso.
- Si no se pueden leer, se suman solo los pasos de la salida, con el nombre del modelo pedido, y `gasto.json` lleva `"incompleto": true`. También si hay gasto de un modelo cuyo nombre no pasa el patrón. El comentario avisa de que falta gasto.
- Los tokens de salida incluyen los de razonamiento.

**Cierre** (`cerrar-issue.sh`): el issue se cierra si `trabajar`, `subir` y `comprobar` acaban bien, `pages` acaba bien o no se ejecuta y el estado del plan es `sin-plan` o `completo`. Una tarea en ❌ o pendiente no pone la ejecución en rojo, pero el issue se deja abierto y el comentario lo dice.

## Reglas de seguridad

Se impide que alguien sin escritura ponga al agente a trabajar; quienes la tienen son de confianza. Todo cambio en los workflows las respeta:

1. Solo se ejecuta si tienen `write` o `admin` el autor del issue, quien pone la etiqueta y, en un re-run, quien relanza. Se comprueba antes de leer la petición, y un error al consultarlo es un no.
2. El prompt, la rama y cualquier texto de fuera nunca van en un `${{ }}` dentro de un `run:` ni se evalúan: se leen con `jq` o se pasan por `env:`, entre comillas.
3. El agente no recibe el `GITHUB_TOKEN`: el checkout de la rama en `trabajar` lleva `persist-credentials: false`, y el token solo está en el `env:` de los pasos del progreso.
4. El agente recibe solo su clave, en el `env:` del paso que lo lanza. El agente y el modelo también son texto de fuera: se validan y se pasan por `env:`.
5. Logs, artefactos, comentarios y web pueden ser públicos: nada de la conversación del agente ni `--verbose`. `progreso.py` no escribe el prompt en el log, solo lee ficheros que, resueltos los enlaces simbólicos, están dentro de la rama, y evita que una `@` de una tarea avise a alguien.
6. `permissions: {}` en cada workflow y lo mínimo en cada job. El job que llama a otro workflow concede la suma de lo que piden los de dentro, y lo mismo el workflow del proyecto.
7. Las actions van fijadas por el SHA de su commit, con la versión en un comentario. `agent-kit` y `playwright-cli` se usan en su última versión a propósito.
8. Los scripts salen de `agent-kit` y la preparación de la máquina, de la rama por defecto del proyecto: nunca de la rama de trabajo, que la escribe el agente.
9. `comprobar` ejecuta código de la rama: no lleva secretos ni permisos de escritura. Por eso es `subir` quien anuncia que se está comprobando.
10. El formulario no lleva `labels:`: GitHub pondría la etiqueta también al issue de un desconocido.

## Riesgos y comportamientos conocidos

- **Una tarea de un plan que no se puede hacer no pone la ejecución en rojo.** El issue queda abierto y el comentario dice que quedan tareas, pero no por qué ha fallado la tarea.
- **Si falla la comprobación, el motivo solo está en la tabla.** La ejecución sale en rojo por `comprobar`, los commits se quedan en la rama y el issue abierto. El comentario no lo dice con una frase: hay que mirar el resultado de cada paso.
- **La web de Pages enseña la última ejecución publicada**, sea de la rama que sea, también si esa rama ya se ha borrado.
- **El agente no está aislado del token del progreso.** Comparte máquina y usuario con pasos que llevan `GH_TOKEN` (`issues: write` y `contents: read`). Se acepta porque el token no puede escribir en el repositorio y el prompt es de alguien con escritura.
- **Las cachés las puede escribir la rama de trabajo.** `trabajar` y `comprobar` ejecutan su código y, como el evento `issues` corre sobre la rama por defecto, las cachés que guardan (las de Maven y npm de la plantilla) quedan en el ámbito de esa rama.
- **El artefacto `agent-cloud-logs` sigue enlaces simbólicos.** Sube `proyecto/.run/*.log` tal cual: un enlace creado por el código de la rama mete en el artefacto el fichero al que apunta. Solo el artefacto `e2e` se limpia de enlaces.
- **Del gasto de OpenCode no está probado** un coste distinto de 0 (se ha medido con modelos gratis), los tokens escritos en caché (`cache.write`) ni una ejecución a la que han matado.
- **Sin ruta de un plan se cierra el issue aunque queden tareas.** `/do-plan-aplicar` sin argumento o con una carpeta, o con un `.md` que no existe o no tiene checks, da `sin-plan`.
- **Si se cancela la ejecución, el progreso no llega a «terminado».** `resultado` no se ejecuta: tampoco hay comentario de gasto ni se cierra el issue.
