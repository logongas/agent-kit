---
description: Qué es agent-cloud (un agente, Claude Code u OpenCode, en GitHub Actions, en el issue y la rama del trabajo) y cómo está hecho - los ficheros del kit y los de cada proyecto, la orden agent-cloud.sh, los workflows compartidos, las carpetas, los jobs y sus permisos, la petición y sus marcas, cómo se elige o se crea la rama, los secretos, el agente y su límite de 5 h 30 min, la reparación de los tests, la subida de los cambios, la comprobación, Pages, el comentario de progreso, el gasto, el commit con el resultado en el .aplicado.json, las reglas de seguridad y los riesgos y comportamientos conocidos
---

# Arquitectura de agent-cloud

agent-cloud ejecuta un agente en GitHub Actions sobre la rama de un issue de un proyecto. Se le pide poniendo la petición en el texto del issue y la etiqueta `agent-cloud`, normalmente con [`agent-cloud.sh`](#la-orden-agent-cloudsh). Sube los commits a esa rama (sin pull request), comprueba el resultado en otra máquina, publica el informe de los tests e2e en GitHub Pages y lo cuenta en un comentario. Si ha aplicado un plan, repara además los tests y guarda en su `.aplicado.json` el gasto y cómo han quedado.

**Nunca cierra el issue ni sube nada a la rama principal** (ADR-09 de [ADR.md](ADR.md)): el trabajo se termina con `/do-git-issue-close`. Cómo encaja con `/do-plan-aplicar`, en [Aplicar un plan](/agents_wiki/planes/TEMA.md#aplicar-en-cloud).

El agente es Claude Code u OpenCode, y cada petición elige cuál y con qué modelo (ADR-07 de [ADR.md](ADR.md)). Cómo se lanza a mano y qué hacer si sale en rojo, en [uso](uso.md).

## Ficheros

En el kit:

| Dónde | Qué es |
|---|---|
| `/.github/workflows/agent-cloud.yml` | La entrada (`workflow_call`): permiso, lectura de la petición, elección de la rama y cola por rama |
| `/.github/workflows/agent-cloud-ejecutar.yml` | El trabajo (`workflow_call`), en seis jobs. Está aparte para que la cola lo cubra entero |
| `/agent-cloud/agent-cloud.sh` | La [orden de terminal](#la-orden-agent-cloudsh) que lanza el trabajo |
| `/agent-cloud/lib/` | Los scripts de los jobs, en bash y Python, que explican en su cabecera qué hacen y sus variables de entorno, y `orden.sh`, lo que hace `agent-cloud.sh`. `slug.sh`, el título acortado de las ramas, lo usan los dos |
| `/agent-cloud/plantilla/` | Lo que lleva cada proyecto, con las mismas rutas |
| `/agent-cloud/tests/` | Tests de los scripts y de la orden ([pruebas.md](pruebas.md)) |

Los workflows compartidos están fuera de `agent-cloud/` porque GitHub obliga a que estén en `.github/workflows/` (ADR-02 de [ADR.md](ADR.md)).

En cada proyecto, tres ficheros, que copia de la plantilla [el instalador](instalacion.md) (`--agent-cloud`) y se commitean:

| Fichero | Qué es |
|---|---|
| `.github/workflows/agent-cloud.yml` | Con la etiqueta `agent-cloud` en un issue, llama al workflow del kit en `master` con los permisos y los dos secretos |
| `.github/ISSUE_TEMPLATE/agent-cloud.yml` | El formulario, con los campos `Rama` (opcional), `Agente`, `Modelo` y `Prompt` |
| `.github/actions/agent-cloud-preparar/action.yml` | Instala en Ubuntu los programas de los `grupos` del `agents.config.json` de la rama de trabajo, con `agent-kit-install.sh --only-tools` de `kit/`; las dependencias, las instala después la receta `setup`. Entrada: `proyecto`. Solo se cambia si el proyecto necesita otro runtime |

En GitHub, el proyecto necesita la etiqueta `agent-cloud`, el secreto del agente que se vaya a usar ([Los secretos](#los-secretos)) y Pages con origen «GitHub Actions». La comprobación usa las recetas de su `justfile`; las que falten se saltan ([La comprobación](#la-comprobación)).

**En el propio agent-kit no se puede usar**: su `.github/workflows/agent-cloud.yml` es el compartido, que solo arranca si lo llama otro workflow. La orden lo detecta y lo dice.

## La orden `agent-cloud.sh`

```
agent-cloud.sh [--agent claude|opencode] [--model MODELO] [--] "PROMPT"
agent-cloud.sh --check
```

Pone la petición en el issue del trabajo, le pone la etiqueta, escribe la URL y termina. Es de bash (`/agent-cloud/lib/orden.sh`), usa `git` y `gh` y deja en la salida estándar solo la URL. Sale con 0 si lo ha lanzado, con 1 si algo falla y con 2 si está mal escrita. Lo que hace depende de la rama actual:

| Rama actual | Qué hace |
|---|---|
| La de un issue (`issue_<nnn>_<slug>`) | Usa ese issue y esa rama. Se puede repetir: la petición anterior se reemplaza |
| La principal (`ramaPrincipalDesarrollo` o, si no está, la rama por defecto) | Crea el issue y, en `origin`, la rama `issue_<nnn>_<slug>` desde la principal. No cambia de rama ni crea nada en local |
| Otra, o ninguna | Para y lo dice |

Antes de lanzar comprueba, para no dejar una petición que la ejecución va a rechazar o que trabaje sobre algo distinto de lo que se ve en local:

- El agente, el modelo y el prompt, con los mismos límites que `leer-peticion.sh`.
- Que `origin` es de `github.com` (con los `insteadOf` aplicados o tal como está escrito) y que la rama por defecto del repositorio tiene `.github/workflows/agent-cloud.yml`, y no es el compartido.
- Que **está todo commiteado y subido**: con cambios sin commitear, también ficheros nuevos, o commits sin subir, para. Que `origin` vaya por delante no importa.
- Que el issue de la rama existe, está abierto, no es un pull request y su autor tiene permiso de escritura.

`--check` mira solo el proyecto y la rama, y no lanza nada: lo usa `/do-plan-aplicar` para saber si puede ofrecer cloud. Los secretos no los mira ninguna de las dos: lo hace el workflow.

- **La petición va al final del texto del issue, entre marcas** ([La petición](#la-petición)); el resto del texto no cambia. Se pasa a `gh` por la entrada estándar, sin evaluarla.
- **La etiqueta va lo último**, porque es lo que arranca el trabajo. Si el issue ya la tenía, se quita antes: solo arranca al ponerla.
- **El título de un issue nuevo** es la primera línea del prompt con texto, recortada a 80 caracteres; si aplica un plan, el nombre de su carpeta. De él salen el nombre de la rama y el mensaje del commit final. El slug (`slug.sh`) sigue las reglas de `/skills/global/do-git-issue-create/SKILL.md` y solo lleva `[a-z0-9_]`, lo que admite `git-manager.sh`.
- **Si falla a medias**, o se corta con Ctrl+C, dice qué ha quedado creado y cómo seguir o borrarlo.

## Las carpetas de cada job

- `kit/`: `agent-kit`, de donde salen los scripts. La entrada `ref-kit` (por defecto `master`) permite probar otra rama.
- `config/`: la rama por defecto del proyecto, de donde sale `agent-cloud-preparar`.
- `proyecto/`: la rama de trabajo.

## Los jobs

| Job | Qué hace | Permisos del `GITHUB_TOKEN` | Secretos |
|---|---|---|---|
| `permiso` | Comprueba quién lo pide, lee la petición, deja el artefacto `agent-cloud-prompt`, elige la rama (y la crea si hace falta) y, si falla, lo explica en el issue | `contents: write`, `issues: write` | No |
| `ejecutar` | Llama a `agent-cloud-ejecutar.yml`, en la cola `agent-cloud-<rama>` | `contents: write`, `issues: write`, `pages: write`, `id-token: write` | Los recibe y los pasa |
| `trabajar` | Prepara la máquina, lanza `just setup` en la rama de trabajo (si falla, el agente no empieza), instala el agente pedido y los skills, lanza el agente y, si ha aplicado un plan, otro que repara los tests; lleva el progreso y deja los commits y el gasto | `contents: read`, `issues: write` | La clave del agente pedido, solo en los pasos que lo lanzan |
| `subir` | Sube los commits a la rama, mira si solo han cambiado `.md` y anuncia «subiendo» y «comprobando» | `contents: write`, `issues: write` | No |
| `comprobar` | Compila, prueba, arranca y pasa los e2e a lo que ha quedado en la rama. No corre si solo han cambiado `.md` | `contents: read` | No |
| `pages` | Publica la portada, el informe y los vídeos, si hay informe | `pages: write`, `id-token: write` | No |
| `resultado` | Guarda el gasto y los tests en el `.aplicado.json` del plan y deja el progreso en «terminado», con el resultado y los enlaces. Corre aunque fallen los demás | `contents: write`, `issues: write` | No |
| `cancelado` | Solo si se cancela la ejecución: deja el progreso en «cancelado» | `issues: write` | No |

Los artefactos se llaman `agent-cloud-prompt`, `agent-cloud-bundle`, `agent-cloud-gasto`, `agent-cloud-logs` y `agent-cloud-pages-<intento>`, menos `e2e`. Se guardan 30 días, salvo el de Pages, que tiene el plazo de su action.

`pages` y `cancelado` bajan `agent-kit` sin `contents: read` porque es público.

## La petición

El workflow no lee el formulario sino el texto del issue (`/agent-cloud/lib/leer-peticion.sh`). Lo escriben `orden.sh` o el formulario de la plantilla: si cambia uno de los tres, hay que cambiar los otros. Sus campos son los del formulario, cada uno con su título (`### Rama`, `### Agente`, `### Modelo` y `### Prompt`), y puede estar de dos formas:

- **Con marcas**, la que pone `agent-cloud.sh`: al final del texto, entre las líneas `<!-- agent-cloud:inicio ID -->` y `<!-- agent-cloud:fin ID -->`. Solo se lee lo de dentro, así que el issue puede tener su propia descripción, incluso con un `### Rama`. `ID` son 16 cifras hexadecimales que no están en ningún otro sitio del texto: así, unas marcas escritas en el prompt o en la descripción no cuentan.
- **Sin marcas**, la del formulario: se lee todo el texto.

La rama es lo que hay tras el primer `### Rama`, y el prompt, todo lo que sigue al primer `### Prompt` posterior, aunque tenga otros títulos. Por eso `Prompt` es el último campo del formulario. `### Agente` y `### Modelo` solo cuentan entre esos dos y pueden faltar. Vale el texto que tenía el issue al ponerle la etiqueta, y el agente no recibe ni el título, ni el resto del texto, ni los comentarios.

| `Agente` | `Modelo` vacío | `Modelo` escrito |
|---|---|---|
| `claude` o vacío | `sonnet` | Un nombre sin `/` |
| `opencode` | Se rechaza | `proveedor/modelo` |

El agente se compara con esa lista cerrada y el modelo con un patrón que no le deja empezar por `-`, porque se pasa como argumento a la orden del agente. El patrón solo mira la forma: un modelo que no existe falla al lanzar el agente.

La petición se rechaza, con un comentario en el issue, si:

- No se puede confirmar el permiso de escritura (ADR-05 de [ADR.md](ADR.md)).
- El issue no tiene ese formato, o hay marcas pero están mal o con texto detrás.
- El prompt está vacío, el agente o el modelo no valen o se pide Claude sin su secreto.
- La rama escrita no es válida o no existe, o no se ha podido elegir una ([abajo](#la-rama)).

El comentario no repite nada de la petición. Lo único que puede nombrar son las ramas del issue, si hay varias.

## La rama

La elige `/agent-cloud/lib/elegir-rama.sh`, lo último del job `permiso`: después de comprobar los permisos y antes de la cola, que va por rama.

| `Rama` de la petición | En qué rama se trabaja |
|---|---|
| Una que no es la principal | En esa, sea o no de un issue |
| Vacía o la principal | En la del issue: la `issue_<nnn>_*` que haya en `origin` o, si no hay, una nueva `issue_<nnn>_<slug>` desde el último commit de la principal, con el slug del título del issue |

- La principal es `ramaPrincipalDesarrollo` del `agents.config.json` **de la rama por defecto** o, si no lo dice, la rama por defecto.
- **Si el issue tiene varias ramas, se rechaza**: no se sabe cuál es. Hay que escribir una en `Rama` o borrar las que sobren.
- Para crearla hace falta `contents: write` en `permiso`. Todo va por la API de GitHub: ese job no baja ninguna rama del proyecto ni ejecuta nada de él.

## Los secretos

| Secreto | Para | Si falta |
|---|---|---|
| `CLAUDE_CODE_OAUTH_TOKEN` | Claude Code (la suscripción) | La petición de Claude se rechaza en `permiso`, que solo recibe si tiene valor |
| `OPENCODE_API_KEY` | OpenCode | No se comprueba: los modelos gratis `opencode/*` funcionan sin clave. Una clave mala hace fallar al agente, también con un modelo gratis |

Ninguno es obligatorio en los workflows, y al agente solo le llega el suyo. OpenCode no recibe claves de otros proveedores: la petición admite cualquier `proveedor/modelo`, pero uno que necesite la clave de su proveedor no la tiene.

## El agente

`trabajar` instala solo el agente pedido, en su última versión y con su instalador oficial (`instalar-agente.sh`), enlaza en `$HOME/.claude/skills` los skills de la copia `kit/`, de donde los leen los dos, e instala `playwright-cli` (`instalar-skills.sh`). Los skills son los globales y los de los `grupos` del `agents.config.json` de la rama de trabajo; los de los grupos van también en `$HOME`, y no en el proyecto, para que no acaben en un commit. Un grupo que no está en el kit o un config que no se puede leer solo dan un aviso. `ejecutar-agente.sh` lo lanza con el prompt por la entrada estándar (ADR-04 de [ADR.md](ADR.md)):

| Agente | Orden | Sin pedir permisos | Instrucciones fijas |
|---|---|---|---|
| Claude Code | `claude -p --output-format json` | `--dangerously-skip-permissions` | `--append-system-prompt` |
| OpenCode | `opencode run --standalone --format json` | `--auto` | No tiene esa opción: van en un fichero fuera del proyecto, que no acaba en un commit, cargado con `instructions` de `OPENCODE_CONFIG_CONTENT` |

- Las instrucciones son las mismas: leer `AGENTS.md`, decidir él lo que no esté claro, comprobar con `just`, no hacer push ni cambiar de rama y, si aplica un plan, hacerlo él mismo (sin los pasos de `/do-plan-aplicar` que eligen el sitio, lanzan a otro agente y reparan los tests) y marcar cada tarea en cuanto la termine.
- Recibe **`AGENT_KIT_SITIO=cloud`**, con la que `/do-plan-aplicar` sabe que no hay a quién preguntar y `planes.py` pone el sitio de la sesión, y **`AGENT_KIT_SHA_BASE`**, el commit de partida, para que `planes.py solo-md` cuente también lo commiteado.
- Claude va sin tareas en segundo plano (`CLAUDE_CODE_DISABLE_BACKGROUND_TASKS=1`): con `claude -p`, los subagentes en segundo plano hacen que el principal espere de más o los deje a medias.
- El paso acaba bien aunque el agente falle, para que se guarden los cambios. El rojo lo pone después `resultado-agente.sh`, que solo escribe en el log el motivo del error.
- OpenCode acaba bien si sale con 0, ha terminado algún paso (`step_finish`) y no ha dejado ningún evento `error`. Con OpenCode 2.6.7, un modelo que no existe, un modelo sin `/` y una clave mala salen con código 1 y un evento `error`.

### La reparación de los tests

Si el agente ha dejado aplicado el plan de la petición, `trabajar` lanza otro, igual y en la misma máquina, con `/do-test-reparar <plan>` (`sesion-plan.sh reparar`). Lo ha dejado aplicado si el `.aplicado.json` definitivo existe y no es el que ya había en la rama al empezar. Sin plan, o si le quedan tareas, no se repara.

El plan de la petición lo busca `progreso.py`: es la primera ruta de un `.md` que hay detrás de `/do-plan-aplicar` y existe en la rama; si es la de una fase, el plan que la tiene. **Sin esa ruta en el prompt no se sabe qué plan es**: el agente puede aplicarlo igual, pero no se reparan los tests ni se guarda el gasto.

### El límite de 5 h 30 min

GitHub corta un job a las 6 horas, y entonces se pierde todo. Por eso los dos agentes comparten un límite de 5 h 30 min **desde que empieza el job** (ADR-10 de [ADR.md](ADR.md)), y el job, uno de 350 minutos:

- El límite tiene que ser menor que el del job, para que dé tiempo a guardar lo hecho: si cambia uno, hay que mirar el otro. Los dos están en `agent-cloud-ejecutar.yml`.
- Cada agente se lanza con `timeout` y el tiempo que quede. Si ya no queda, no se lanza.
- Al llegar al límite se para también todo lo que haya lanzado el agente. `timeout` solo avisa a su grupo de procesos, y cada orden de la herramienta Bash va en otro, así que los procesos se reconocen por una variable de entorno que heredan todos, `AGENT_KIT_EJECUCION`, que se busca en `/proc/*/environ`. No se paran los de otro usuario (`sudo`) ni los contenedores.
- **La ejecución sale en rojo, pero lo hecho se sube**, y el comentario dice que se ha cortado. Lo comprueba `comprobar` como siempre.
- La sesión que el agente deja abierta en el `.aplicado.json` la cierra `sesion-plan.sh cerrar`, también si el agente ha fallado: la de aplicar, en el temporal, y el plan se puede retomar; la de reparar, en el definitivo, con `tests` en `sin comprobar`. Su gasto no se conoce, porque el agente solo lo da al acabar.

No hay tope de gasto.

## La subida de los cambios

`guardar-cambios.sh` commitea lo que haya quedado sin commitear y mete los commits nuevos en un bundle. `subir` lo aplica a la rama (`subir-cambios.sh`): si la rama ha avanzado, hace un rebase, y nunca fuerza. No se sube nada si hay conflicto o si el agente ha dejado commits distintos en la rama de trabajo y fuera de ella; quedan en el artefacto. `subir` corre también con `trabajar` en rojo si hay commits. El push va con el `GITHUB_TOKEN`, con el que GitHub no admite cambios en `.github/workflows/`: si el agente los toca, el push falla entero.

`subir` dice además si el agente **solo ha cambiado ficheros `.md`**, o nada, con la regla de [`planes.py solo-md`](/agents_wiki/planes/TEMA.md#solo-md). Mira del commit de partida al último del agente, antes de cualquier rebase, así que lo que hayan subido otros no cuenta. Entonces `comprobar` y `pages` no corren.

## La comprobación

`comprobar` corre en una máquina limpia sobre el commit que ha quedado en la rama. No deshace nada: solo decide el color.

| Paso | Qué hace | Cuándo | Límite |
|---|---|---|---|
| Instalar | `just setup` | Si hay `justfile` y la máquina se ha preparado. Si falla, no se hace nada más y no sale como fila propia en el comentario | |
| Compilar | `just build` | Si `setup` acaba bien o no está implementada | |
| Tests rápidos | `just test-offline-fast` | Si compila | 60 min |
| Tests lentos | `just test-offline-slow` | Si compila, aunque fallen los rápidos | 120 min |
| Arrancar | `just start` | Si compila, aunque fallen los tests | |
| Responde | `just info` y `comprobar-arranque.sh`: todos los servicios están `running` y la URL de la app (la de `front` o, si no hay, la de `back`) contesta con un código menor que 500. Si `services` está vacío, el proyecto no tiene aplicación y se da por bueno | Si arranca | |
| Tests e2e | `just test-online-slow` | Si arranca o `start` no está implementada, aunque no responda | 120 min |

- **Una receta sin implementar se salta y no es un fallo** (`pasar-receta.sh`): la que no existe en el `justfile`, o la que falla y escribe la línea `ERROR: <receta>.sh no está implementado`. Es el mismo criterio que `/do-test-reparar`. Si falta `start`, que los e2e digan que la app no está arrancada cuenta también como no implementada.
- **Sin `justfile` no se comprueba nada** y el job acaba en verde: el comentario dice «Sin comprobar».
- Cada paso acaba en `bien`, `mal`, `no implementada` o `no ejecutado` (`resumen-comprobacion.sh`). Con un `mal`, la ejecución sale en rojo.
- Los límites hacen que una receta colgada sea un fallo suyo y que el job no llegue a las 6 horas.

No hay rutas ni puertos de ningún proyecto. `artefacto-e2e.sh` borra antes de los e2e los informes y vídeos que haya, y después prepara el artefacto `e2e` como `informe/` (la carpeta `playwright-report` con `index.html` menos profunda, fuera de `node_modules`) y `videos/` (de `.run/videos/`), sin enlaces simbólicos.

Si el artefacto `e2e` lleva informe, `pages` publica en GitHub Pages una portada (`portada.sh`), el informe y los vídeos, aunque los e2e hayan fallado. Cada publicación sustituye a la anterior, y la cola `pages` es de todo el repositorio. Sin informe queda publicado lo que hubiera. GitHub puede tardar en listar el artefacto recién subido y `deploy-pages` no encontrarlo ([actions/deploy-pages#451](https://github.com/actions/deploy-pages/issues/451)): el job espera un minuto y vuelve a publicar una vez, sin subirlo otra vez.

## El progreso

`progreso.py` (ADR-06 de [ADR.md](ADR.md)) lleva **un comentario por ejecución**, haya plan o no, con el estado, la rama, el agente, el modelo pedido y el enlace a la ejecución. Los estados son «en marcha», «trabajando», «reparando los tests», «subiendo», «comprobando», «terminado» y «cancelado».

- **Si el plan de la petición tiene checks**, él o sus fases `X-NNN.md`, enseña además la barra y las tareas. Los demás jobs cambian solo la línea del estado, con el id del comentario que da `trabajar`.
- **Al acabar** añade cómo ha ido cada cosa (el trabajo del agente, subir, cada paso de `comprobar` y publicar la web) y los enlaces al commit con el trabajo, a los vídeos y el informe, a la web y a la ejecución. Lo mismo va al resumen de la ejecución. En un re-run, el resultado se cambia en vez de repetirse.
- **No dice el gasto**: está en el `.aplicado.json` ([abajo](#el-gasto-y-el-resultado-del-plan)).
- Nunca hace fallar la ejecución.

`/do-git-issue-close` lee la línea `**Estado:**` del último comentario para no borrar la rama en la que se está trabajando: si cambia su formato, hay que cambiar el skill.

## El gasto y el resultado del plan

**El gasto**: `extraer-gasto.sh` se lanza una vez por agente y deja `gasto.json` y `gasto-reparar.json` en el artefacto `agent-cloud-gasto`, con la misma forma para Claude y OpenCode: solo números, booleanos y los nombres de los modelos (`claude-*`, o `proveedor/modelo` con OpenCode). Si el agente no deja un resultado, el gasto no se conoce. Con Claude sale del JSON de `claude -p`, y el dinero es el precio de lista de la API, no lo que se paga con la suscripción. Sin plan, el gasto solo está en ese artefacto.

Con OpenCode, la salida de `opencode run` no lleva los pasos de los subagentes, que son sesiones aparte (ADR-08 de [ADR.md](ADR.md)):

- El gasto se suma de las sesiones que guarda OpenCode: las que aparecen en la salida y sus descendientes por `parentID`, en cualquier nivel. Por eso `extraer-gasto.sh` corre en la misma máquina y con el mismo `HOME` que el agente.
- Se piden con `opencode api --standalone GET /api/session`, desde una carpeta vacía para no cargar la configuración de ningún proyecto. La lista va por páginas y el cursor se pone en la ruta, porque con `--param` no hace caso.
- Si no se pueden leer, se suman solo los pasos de la salida, con el nombre del modelo pedido, y `gasto.json` lleva `"incompleto": true`. También si hay gasto de un modelo cuyo nombre no pasa el patrón.
- Los tokens de salida incluyen los de razonamiento.

**El resultado**: si la petición aplicaba un plan y el agente ha dejado commits, `guardar-resultado.py` pone en el `.aplicado.json` lo que solo se sabe al final y lo sube en un segundo commit, `chore: Guardar el gasto y los tests del plan` (ADR-11 de [ADR.md](ADR.md)). También si `comprobar` ha fallado o el plan se ha parado; entonces, en el temporal.

- El gasto de cada agente va a su sesión, `aplicar` o `reparar`, solo si es de esta ejecución: de sitio `cloud` y que no estaba en la rama al empezar. Un gasto que no se conoce, o incompleto, queda a `null`.
- `tests` va en la sesión `reparar` y sustituye a lo que haya puesto el agente, porque manda lo que se ha visto en la máquina limpia:

  | `tests` | Cuándo |
  |---|---|
  | `no hacen falta` | Solo han cambiado `.md` |
  | `fallan` | Algún paso de `comprobar` ha acabado `mal`, sea de tests o no |
  | `pasan` | Ninguno ha acabado mal y ha pasado al menos una receta de tests |
  | `sin comprobar` | No ha llegado a probarse nada: no hay `justfile`, no hay ninguna receta de tests implementada o `comprobar` no ha llegado a hacerlo |

- **No baja la rama a ninguna carpeta**, porque corre con permiso de escritura y en ella ha escrito el agente: lee de los objetos de git el plan y sus `.aplicado.json`, comprueba que están en la carpeta de planes y que ni ellos ni sus carpetas son enlaces, y hace el commit con el `planes.py` del kit.
- Si la rama ha avanzado, lo rehace sobre la punta nueva, hasta 5 veces. Si no lo consigue, `resultado` sale en rojo y el comentario lo dice. Se puede relanzar solo ese job: no repite lo que ya está guardado.

## Reglas de seguridad

Se impide que alguien sin escritura ponga al agente a trabajar; quienes la tienen son de confianza. Todo cambio en los workflows las respeta:

1. Solo se ejecuta si tienen `write` o `admin` el autor del issue, quien pone la etiqueta y, en un re-run, quien relanza. Se comprueba antes de leer la petición y de crear la rama, y un error al consultarlo es un no.
2. El prompt, la rama y cualquier texto de fuera nunca van en un `${{ }}` dentro de un `run:` ni se evalúan: se leen con `jq` o se pasan por `env:`, entre comillas.
3. El agente no recibe el `GITHUB_TOKEN`: el checkout de la rama en `trabajar` lleva `persist-credentials: false`, y el token solo está en el `env:` de los pasos del progreso.
4. El agente recibe solo su clave, en el `env:` de los pasos que lo lanzan. El agente y el modelo también son texto de fuera: se validan y se pasan por `env:`.
5. Logs, artefactos, comentarios y web pueden ser públicos: nada de la conversación del agente ni `--verbose`. `progreso.py` no escribe el prompt en el log, solo lee ficheros que, resueltos los enlaces simbólicos, están dentro de la rama, y evita que una `@` de una tarea avise a alguien.
6. `permissions: {}` en cada workflow y lo mínimo en cada job. El job que llama a otro workflow concede la suma de lo que piden los de dentro, y lo mismo el workflow del proyecto. Por eso, si un job necesita un permiso nuevo, hay que concederlo además en el job `ejecutar` de `agent-cloud.yml`, en el workflow de `plantilla/` y en el de cada proyecto que ya lo tenga.
7. Las actions van fijadas por el SHA de su commit, con la versión en un comentario. `agent-kit` y `playwright-cli` se usan en su última versión a propósito.
8. Los scripts, también `planes.py`, salen de `agent-kit` (entrada `ref-kit`, por defecto `master`) y la preparación de la máquina, de la rama por defecto del proyecto: nunca de la rama de trabajo, que la escribe el agente.
9. **Ningún job con permiso de escritura en el repositorio ejecuta código de la rama.** `comprobar` sí lo ejecuta, y no lleva secretos ni permisos de escritura: por eso es `subir` quien anuncia que se está comprobando. `permiso` y `resultado` ni siquiera bajan la rama a una carpeta.
10. El formulario no lleva `labels:`: GitHub pondría la etiqueta también al issue de un desconocido. `Prompt` es su último campo ([La petición](#la-petición)).

## Riesgos y comportamientos conocidos

- **Un plan parado en un ❌ no pone la ejecución en rojo.** El agente ha acabado bien, así que el resultado dice «Trabajo del agente: bien»; que el plan se ha parado solo lo dicen la línea «Parado en:» y las tareas, más arriba en el mismo comentario.
- **Sin la ruta de un `.md` en el prompt no se sabe qué plan es** (`/do-plan-aplicar` sin argumento o con una carpeta): no se enseñan las tareas, no se reparan los tests ni se guarda el gasto. `/do-plan-aplicar` la pone siempre.
- **Sin sesión de reparar no se guarda `tests`**: por ejemplo, si no quedaba tiempo para lanzar la reparación. Cómo ha ido la comprobación está en el comentario.
- **Un agente que cambia `.github/workflows/` hace fallar todo el push.** Sus commits quedan en el artefacto `agent-cloud-bundle`.
- **La web de Pages enseña la última ejecución publicada**, sea de la rama que sea, también si esa rama ya se ha borrado.
- **El agente no está aislado del token del progreso.** Comparte máquina y usuario con pasos que llevan `GH_TOKEN` (`issues: write` y `contents: read`). Se acepta porque el token no puede escribir en el repositorio y el prompt es de alguien con escritura.
- **Las cachés las puede escribir la rama de trabajo.** `trabajar` y `comprobar` ejecutan su código y, como el evento `issues` corre sobre la rama por defecto, las cachés que guarde un `agent-cloud-preparar` propio (el de la plantilla no guarda ninguna) quedan en el ámbito de esa rama.
- **El artefacto `agent-cloud-logs` sigue enlaces simbólicos.** Sube `proyecto/.run/*.log` tal cual: un enlace creado por el código de la rama mete en el artefacto el fichero al que apunta. Solo el artefacto `e2e` se limpia de enlaces.
- **Del gasto de OpenCode no está probado** un coste distinto de 0 (se ha medido con modelos gratis), los tokens escritos en caché (`cache.write`) ni una ejecución a la que han matado.
- **Si se cancela la ejecución**, el comentario queda en «cancelado». Lo que ya se había subido se queda en la rama; si el agente estaba trabajando, lo que había hecho se pierde, y tampoco se guarda el gasto.
