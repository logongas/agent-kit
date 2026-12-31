# agent-sandbox

agent-sandbox ejecuta un agente (Claude Code u OpenCode) dentro de una microVM de usar y tirar, con [sbx](https://docs.docker.com/ai/sandboxes/), sobre una carpeta de tu proyecto. Le das un prompt, el agente trabaja solo, con todos los permisos, y al acabar la VM se borra y te queda lo que cambió en el proyecto y una carpeta con los resultados: el estado, la respuesta final y lo que ha gastado (`result.json`), el progreso y las preguntas. La conversación no se guarda. También puedes [trabajar tú con él](#--terminal-trabajas-con-el-agente-dentro-de-la-vm) en tu terminal, dentro de la misma VM.

Lo que tiene la VM:

- El proyecto montado con escritura. Su `.git` va de **solo lectura**: el agente puede leer el historial, pero no hace commits ni cambia de rama. Eso lo decides tú después, salvo que lances con `--git rw` para que los haga él. Ese «solo lectura» evita accidentes, pero [un agente que quiera puede saltárselo](#solo-lectura-dentro-de-una-carpeta-con-escritura).
- Sin tu `GH_TOKEN` ni ninguna credencial de tu máquina.
- Lo necesario para programar sin pedir nada: Claude Code y OpenCode, Java 25 (y el 21 instalado) con Maven, Node LTS con las CLI de Angular y Nest, Chrome, Playwright y `playwright-cli`, los clientes de PostgreSQL y MySQL, Python con pip, venv y uv, y `just` 1.59.0, para las recetas del `justfile` del proyecto.
- Red a internet sí (instalar paquetes, buscar documentación), pero a tu red local y a los puertos de tu ordenador (`localhost`, `host.docker.internal`) no.

La forma más cómoda de usarlo es [aplicar un plan](#aplicar-un-plan) con `/do-plan-aplicar`. Por debajo es una orden de terminal, `agent-sandbox.sh`, que también puedes lanzar a mano, desde un script o desde otra herramienta, que lee la carpeta de resultados.

## Requisitos

Solo en Linux x86_64. **No funciona en Windows** ni en otras arquitecturas: allí el instalador lo avisa, no lo instala y sale con error (con `--all`, solo avisa).

- `/dev/kvm` con lectura y escritura para tu usuario (`sudo usermod -aG kvm $USER` y vuelve a iniciar sesión).
- Docker Engine, sin `sudo`.
- `sbx`. Docker y `sbx` se instalan con `curl -fsSL https://get.docker.com | sudo SBX=1 sh`.
- La sesión de Docker iniciada en `sbx`: `sbx login`, una vez por máquina. Si falta, `setup` te ofrece iniciarla.
- `git` y python 3.10 o posterior (el lanzador busca `python3` o `python`).

El instalador instala Docker y `sbx` si faltan y te pone en los grupos `kvm` y `docker` (pide sudo). Docker no admite todas las distribuciones con su instalador: si falla en la tuya, instálalo a mano.

## Cómo se instala

```bash
agent-kit-install.sh --agent-sandbox
```

Instala lo que falte, deja el comando `agent-sandbox.sh` en `~/.local/bin` y, si la máquina aún no está lista, ofrece lanzar `agent-sandbox.sh setup`. Si no puede (en una máquina nueva acabas de entrar en los grupos `kvm` y `docker`), termina diciendo lo que te queda por hacer:

1. Cerrar la sesión del ordenador y volver a entrar.
2. Lanzar `agent-sandbox.sh setup`, que te pide entrar en tu cuenta de Docker y en la de Claude, en el navegador, y construye la plantilla.
Una vez instalado, se actualiza solo cada vez que se lanza el instalador (también después de un `git pull` del kit y con `--update`), sin volver a pasar `--agent-sandbox`. Es una herramienta de la máquina, no del proyecto: **nunca se guarda en el `agents.config.json`**.

`setup` deja la máquina lista, en siete pasos, cada uno con su línea ✓ o ✗ y lo que hay que hacer si falla:

1. Los requisitos de arriba.
2. El daemon de sbx (si pide reiniciarse, te da la orden `sbx daemon restart`, pero no la lanza) y la sesión de Docker: si falta y hay terminal, te pregunta y lanza `sbx login`.
3. Que sbx no tenga el secreto `github`: si lo tiene, `run` no funciona (ver [Credenciales](#credenciales)).
4. El login de Claude: si falta y hay terminal, abre Claude en un sandbox de usar y tirar para que hagas `/login`.
5. Los proveedores de OpenCode: te enseña los que tiene sbx y cómo añadir uno.
6. Los restos de ejecuciones antiguas (sandboxes `agent-sandbox-*` sin ejecución): con terminal, pregunta y los borra.
7. La plantilla de la VM, `agent-sandbox:latest`: la construye si falta (unos 5 minutos y unos 5 GB en Docker y otros tantos en sbx) y, con terminal, te pregunta si la reconstruyes para tener las últimas versiones.

`setup` sale con 0 si al final todo está listo y con 1 si falta algo. Se puede repetir las veces que haga falta.

`agent-sandbox.sh setup --check` solo comprueba, para saber desde un script si la máquina está lista: no cambia ni pregunta nada (no abre el login, no borra restos y no construye la plantilla). Sale con 0 si todo está y, si no, con 1 y una línea en stderr por cada cosa que falta, con lo que hay que hacer. Los restos de sandboxes solo se avisan.

Los dos detectan un login de Claude caducado: le preguntan «hola» a Claude en una VM de usar y tirar, que tarda unos 10 segundos y casi no gasta. Si Claude lo rechaza, [renuévalo](#renovar-el-login-de-claude). Si no se puede saber (sin red, por ejemplo), solo avisan.

## Aplicar un plan

En Claude Code, en la carpeta del proyecto:

```text
/do-plan-aplicar
```

Te pregunta dónde aplicarlo: elige **Sandbox**. También puedes decirlo al lanzarlo: `/do-plan-aplicar en el sandbox`. Si no se puede usar en tu máquina, te dice por qué.

- Se abre una **ventana nueva** en la que ves lo que hace el agente. La sesión desde la que lo lanzas termina: no hace falta que siga abierta.
- **Mira la ventana de vez en cuando**: si el agente tiene una duda, la pregunta sale ahí y espera hasta que contestes. Para seguir las tareas, di que sí cuando te ofrezca agent-progress.
- Usa **Sonnet**. Para otro modelo, dilo al lanzarlo: `/do-plan-aplicar en el sandbox con opus`.
- Cuando el plan queda aplicado, otro agente **pasa los tests y repara lo que falle**, en la misma VM.
- Al final, la ventana enseña cómo han quedado el plan y los tests y lo que ha costado, y espera a que pulses Intro. Lo mismo queda en el `.aplicado.json`, junto al plan.
- Los cambios quedan **sin commitear en tu carpeta**. No la toques mientras trabaja, y revísalos antes de usarlos ([por qué](#qué-protege-la-vm-y-qué-no)).
- **Para pararlo**, Ctrl+C o cierra la ventana. Lo hecho se queda, y el plan se retoma con otro `/do-plan-aplicar`. El gasto de lo que estuviera haciendo se pierde.
- Sin entorno gráfico no puede abrir la ventana: te da la orden para lanzarla tú en una terminal.

Lo que sigue es para usar agent-sandbox directamente, sin un plan.

## Las órdenes

```bash
agent-sandbox.sh run --output <dir> --prompt "..."   # lanza un prompt en una VM nueva
agent-sandbox.sh run --output <dir> --terminal       # abre el agente en tu terminal, dentro de una VM nueva
agent-sandbox.sh exec --output <dir> -- <orden>      # ejecuta una orden, sin agente, en una VM nueva
agent-sandbox.sh answer <dir>                        # contesta la pregunta pendiente de una ejecución
agent-sandbox.sh status <dir>                        # enseña el estado de una ejecución
agent-sandbox.sh stop <dir>                          # para una ejecución
agent-sandbox.sh list                                # lista las ejecuciones en marcha
agent-sandbox.sh setup                               # deja la máquina lista
agent-sandbox.sh setup --check                       # solo comprueba que lo está
```

`<dir>` es la carpeta de resultados de la ejecución (la de `--output`).

### `run`

```bash
agent-sandbox.sh run --output /tmp/r1 --prompt "Añade un test para la clase Factura"
agent-sandbox.sh run --output /tmp/r2 --prompt-file prompt.md --model sonnet --timeout 3600
agent-sandbox.sh run --output /tmp/r3 --agent opencode --model opencode/big-pickle --prompt "Explica este proyecto"
agent-sandbox.sh run --output /tmp/r4 --project ~/proyectos/api --prompt-file prompt.md \
    --answerer ./contesta.sh --wait 600
agent-sandbox.sh run --output /tmp/r5 --prompt "Arregla el fallo y haz un commit" --git rw
agent-sandbox.sh run --output /tmp/r6 --prompt-file prompt.md --no-ask --json-schema esquema.json \
    --no-user-config --skills ~/mi-programa/skills --mount /tmp/entradas
agent-sandbox.sh run --output /tmp/r7 --terminal
agent-sandbox.sh run --output /tmp/r8 --terminal --agent opencode --model opencode/big-pickle
agent-sandbox.sh run --output /tmp/r9 --prompt "Añade el filtro por fecha" --then-prompt "Pasa los tests y arregla lo que falle"
```

`run` va siempre en primer plano: ves el progreso (una línea por herramienta que usa el agente, que también queda en `progress.log`) y, al acabar, su respuesta final y un resumen con el estado, el coste y el tiempo. Cuando acaba, la VM ya está borrada. (Con `--terminal` ves el TUI del agente en lugar del progreso y, al acabar, solo el resumen.)

| Opción | Qué hace |
|---|---|
| `--output <dir>` | La carpeta de resultados. Es obligatoria y tiene que no existir o estar vacía. |
| `--prompt <texto>` / `--prompt-file <fichero>` | El prompt. Hay que dar uno y solo uno, salvo con `--terminal`, donde es opcional (si no das ninguno, no hay `prompt.md`). Dar los dos sigue siendo un error. |
| `--then-prompt <texto>` | Un segundo prompt: si el primero acaba bien (`completed`), se lanza en la misma VM, con el mismo modelo y una conversación nueva. Solo con Claude; no va con `--terminal` ni con `--json-schema`. |
| `--agent claude\|opencode` | El agente. Por defecto, `claude`. |
| `--model <modelo>` | El modelo, tal cual lo entiende el agente (`sonnet`, `haiku`...). Con OpenCode tiene que ser `proveedor/modelo`; con OpenCode conviene darlo siempre, con prompt o con `--terminal`: sin él puede elegir un modelo [para el que la VM no tiene clave](#--terminal-trabajas-con-el-agente-dentro-de-la-vm). |
| `--timeout <segundos>` | Límite de tiempo. Con `--then-prompt`, el de los dos prompts juntos. Sin él, no hay límite. |
| `--project <dir>` | La carpeta que se monta. Por defecto, la raíz git de la carpeta donde estás. |
| `--answerer <orden>` | Una orden que contesta las preguntas del agente (ver [Las preguntas](#las-preguntas)). |
| `--wait <segundos>` | Cuánto se espera una respuesta antes de que decida el agente. |
| `--no-ask` | El agente no puede preguntar: toda pregunta se rechaza al momento y decide él. No va con `--answerer` ni con `--wait`. |
| `--terminal` | Abre el TUI del agente (Claude Code u OpenCode) en tu terminal, dentro de la VM, para trabajar con él tú mismo (ver [`--terminal`](#--terminal-trabajas-con-el-agente-dentro-de-la-vm)). El prompt es opcional. Necesita una terminal y no va con `--answerer`, `--wait`, `--no-ask`, `--json-schema` ni `--timeout`. |
| `--git ro\|rw` | El `.git` del proyecto, de solo lectura (`ro`, por defecto) o con escritura, para que el agente haga commits. Ver [`--git rw`](#--git-rw-el-agente-hace-commits). |
| `--json-schema <fichero>` | Un esquema JSON de lo que tiene que devolver el agente; la salida queda en `structured_output` de `result.json`. Solo con Claude. agent-sandbox no la valida y puede ser `null` aunque la ejecución acabe bien: compruébalo. |
| `--no-user-config` | La VM sin nada tuyo: ni tus skills y agentes de `~/.claude`, ni tu `CLAUDE.md`, ni los destinos de los enlaces de `.claude/skills` y `.claude/agents` del proyecto que apunten fuera de él. |
| `--skills <dir>` | Una carpeta de skills que el agente ve como `~/.claude/skills`. Se puede repetir y exige `--no-user-config`. Se copian sus entradas (lo que cambies durante la ejecución no se ve), así que dos con el mismo nombre en dos carpetas son un error, también ficheros sueltos como `AGENTS.md`. |
| `--mount <dir>` | Una carpeta más que el agente ve, de solo lectura y en la misma ruta. Se puede repetir. No puede ser el proyecto ni contenerlo. |

Solo puede haber un `run` o un `exec` a la vez en el mismo proyecto (o en una carpeta que lo contenga o esté dentro; los worktrees hermanos sí pueden ir a la vez). Si hay otro, sale con 6 diciendo cuál lo ocupa y sin tocar `--output`. Con **Ctrl+C** (o un `SIGTERM`) la ejecución se para limpiamente: recoge el gasto, deja `result.json` con `stopped` y borra la VM; los cambios ya están en el proyecto. Un segundo Ctrl+C borra la VM sin recoger el gasto. **Cerrar la ventana de la terminal** hace lo mismo que un Ctrl+C, también con `--terminal` y en `exec`; si quieres que siga, lánzala con `nohup`.

Si el agente se queda sin cuota, acaba con `quota_exhausted` (7); con `--terminal` no, porque el estado sale del código con el que acaba el agente.

### `--terminal`: trabajas con el agente dentro de la VM

```bash
agent-sandbox.sh run --output /tmp/r7 --terminal
agent-sandbox.sh run --output /tmp/r8 --terminal --prompt "Léete el proyecto y dime cómo se arranca"
agent-sandbox.sh run --output /tmp/r10 --terminal --agent opencode --model opencode/big-pickle
```

En vez de dejar trabajar solo al agente, abre el TUI de Claude Code o de OpenCode en tu terminal, con teclado y pantalla, dentro de la VM: tiene el mismo aislamiento de siempre (sin tu `GH_TOKEN`, sin tu red local, git de solo lectura salvo `--git rw`) y al acabar deja la misma carpeta de resultados, con el gasto en `result.json`. Con prompt, es el primer mensaje; sin él, empiezas a escribir tú.

> **Con OpenCode, pasa `--model`.** Sin él, el modelo lo elige OpenCode, y puede elegir uno de OpenRouter para el que la VM no tiene clave: se abre el TUI, pero el primer mensaje falla con un error 401. Los modelos gratis `opencode/*` no necesitan clave (ver [Credenciales](#credenciales)).

- **Cómo se sale.** Al salir se recoge el gasto y se borra la VM. Las teclas llegan al agente, no a `agent-sandbox.sh`:
  - Claude: `/exit` o **doble Ctrl+C**.
  - OpenCode: `/exit`, Ctrl+D o **Ctrl+C con la entrada vacía** (si hay texto escrito, el primero solo lo borra). Si el agente seguía trabajando, se para antes de recoger.
- Desde otra terminal, `agent-sandbox.sh stop /tmp/r7` también la para. Cerrar la ventana, igual.
- El estado sale del código con el que acaba el agente: 0 es `completed` y otro código es `failed` (con el código en `error`); si sbx no llega a lanzarlo, `infra_error`. `stop` y las señales dan `stopped`.
- Necesita una terminal de verdad (entrada y salida estándar): sin ella, o con `--answerer`, `--wait`, `--no-ask`, `--json-schema` o `--timeout`, sale con 2 sin hacer nada.
- Faltan `questions/` (las preguntas las contestas tú en el TUI) y casi todo el `progress.log` (no lleva las herramientas que usa el agente). Al acabar no se repite la respuesta final, que ya la has visto: solo sale el resumen.

#### Qué hay en los resultados con `--terminal`

El gasto es el de **todas las conversaciones** de la ejecución: al empezar otra (con `/clear` o `/resume` en Claude, y con `/new`, `/clear` o `/fork` en OpenCode) las anteriores se siguen sumando. Para calcularlo se traen de la VM a una carpeta temporal, que se borra siempre: las conversaciones no se guardan.

En `result.json` están:

| Campo | Qué es |
|---|---|
| `tokens`, `models`, `models_used` | El consumo total y por modelo, con los subagentes. |
| `cost_usd`, `duration_api_ms` | El coste y el tiempo de API, según el agente (con los modelos gratis de OpenCode, el coste es 0). |
| `turns` | Los mensajes del agente en las conversaciones, sin contar los de los subagentes. |
| `final_message` | El último texto del agente en la última conversación en la que contestó. |
| `session_id` | El de esa última conversación. |

Siempre quedan a `null` `structured_output`, `result_subtype`, `is_error`, `agent_duration_ms` y `permission_denials`.

Cuándo pueden faltar métricas:

- **Coste y tiempo de API, con Claude.** Claude solo los apunta al cerrar una conversación (al salir, con `/clear` o con `/resume`; con `stop`, agent-sandbox lo cierra antes de recoger). Si alguna no se llegó a cerrar, o se reanudó y no se volvió a cerrar, `cost_usd` y `duration_api_ms` quedan a `null`: no se calculan a partir de precios. Los tokens de esa conversación se suman de sus mensajes, así que salen por debajo del consumo real (faltan las peticiones que Claude hace por su cuenta), y en `models` sus modelos quedan sin coste. El resumen muestra `Coste: ?`.
- **Una conversación no se puede leer o traer.** `error` dice qué ha fallado, sin cambiar el estado, y las sumas que no serían el total quedan a `null`. Con Claude, `tokens`, `cost_usd`, `models`, `turns` y `duration_api_ms`. Con OpenCode, `turns`, `models`, `models_used` y `duration_api_ms`; `tokens` y `cost_usd` se mantienen, salvo que no se haya podido ni listar las conversaciones.
- **No se recogió el gasto** (por ejemplo, con un segundo Ctrl+C en `agent-sandbox.sh`, o si falla la VM): no hay métricas.

### `--git rw`: el agente hace commits

Con `--git rw` se monta con escritura el `.git` del proyecto (en un worktree, también el del repositorio principal). La carpeta del proyecto tiene que ser la raíz del repositorio o del worktree: con una subcarpeta la VM no vería el git, así que `run` y `exec` salen con un error de uso (2).

> **Cuidado: el agente puede cambiar la historia.** No solo hacer commits: también cambiar de rama, reescribir o borrar commits de cualquier rama, borrar ramas y stashes, o commitear lo que tú tenías sin commitear. Lánzalo sobre algo que puedas recuperar (lo que ya esté subido a un remoto, o un clon).

- **Los commits salen a tu nombre.** La VM recibe la identidad de git de tu máquina: `GIT_AUTHOR_NAME` y `GIT_AUTHOR_EMAIL` o, si no están, `git config user.name` y `user.email` en el proyecto. Si falta alguno, se avisa y el agente no puede hacer commits.
- `.git/hooks`, `.git/config` y sus equivalentes (`config.worktree`, los de los submódulos, el fichero `.git` de un worktree) siguen de solo lectura, porque tu git los ejecuta o los lee. Por eso en la VM falla lo que escribe en la configuración (`git config`, `git branch -u`, `git remote add`). Es [una protección limitada](#solo-lectura-dentro-de-una-carpeta-con-escritura).
- El agente no puede hacer push: la VM no tiene credenciales.
- `result.json` dice el commit final (`git_commit_end`) y los commits desde el inicial (`commits`). Para saber si se ha reescrito la historia, comprueba que el inicial (`git_commit`) es antecesor del final (`git merge-base --is-ancestor`).
- `git diff <git_commit>` enseña todo lo que ha cambiado desde el inicio en los ficheros versionados, commiteado o no.

### `exec`: una orden sin agente

```bash
agent-sandbox.sh exec --output /tmp/v1 -- ./mvnw test
agent-sandbox.sh exec --output /tmp/v2 --project ~/proyectos/api --timeout 900 -- sh -c 'pnpm install --frozen-lockfile && pnpm test'
```

Ejecuta la orden en una VM nueva, en la carpeta del proyecto, con los mismos montajes y la misma red que `run`. Sirve, por ejemplo, para verificar en limpio lo que ha hecho un agente.

- Antes de la orden va siempre `--`. No hay shell: para tuberías o `&&`, usa `sh -c '...'`. La orden no recibe entrada.
- Opciones: `--output` (obligatoria), `--project`, `--timeout`, `--git ro|rw` y `--mount`, como en `run`.
- No se montan tus skills ni agentes, ni se añade tu `CLAUDE.md`, ni los enlaces de `.claude/` del proyecto que apunten fuera de él.
- La salida normal y la de errores van juntas a la terminal y a `<output>/exec.log`; los mensajes de agent-sandbox, por la salida de errores.
- Lo que la orden cambie en el proyecto se queda. Con `--git rw`, `result.json` tampoco lista los commits.
- `status`, `stop` y `list` valen igual que con `run`.

### `status`, `stop` y `list`

Desde otra terminal:

```bash
agent-sandbox.sh list              # ejecuciones en marcha: carpeta, proyecto, agente, estado y desde cuándo
agent-sandbox.sh status /tmp/r1    # agente, proyecto, desde cuándo y la pregunta pendiente (o el resumen si acabó)
agent-sandbox.sh stop /tmp/r1      # lo mismo que Ctrl+C en su terminal
```

`list` marca con `← espera respuesta` las que esperan y avisa de los restos que `setup` borra. Si el `run` murió sin avisar (se apagó el ordenador, alguien lo mató con `kill -9`), `list`, `status` y `stop` cierran esa ejecución huérfana y borran su VM.

### Códigos de salida

| Orden | Código | Cuándo |
|---|---|---|
| `run` | 0 | `completed`: el agente acabó bien. |
| `run` | 1 | `failed`: el agente acabó con un error. |
| `run` | 2 | Error de uso (opciones mal, `--output` ocupada...): no se hace nada. |
| `run` | 3 | `timeout`: se pasó el `--timeout`. |
| `run` | 4 | `stopped`: Ctrl+C, `SIGTERM`, `stop` o cerrar la ventana de la terminal. |
| `run` | 5 | `infra_error`: falló sbx, la VM, la plantilla o el propio agent-sandbox. |
| `run` | 6 | `busy`: otra ejecución ocupa el proyecto. |
| `run` | 7 | `quota_exhausted`: el agente se quedó sin cuota. |
| `exec` | 0 / 1 | `completed`: la orden acabó con 0 / `failed`: acabó con otro código (está en `command_exit_code`). |
| `exec` | 2 / 6 | Error de uso / `busy`, como en `run`. |
| `exec` | 3 / 4 / 5 | `timeout` / `stopped` / `infra_error`. |
| `answer` | 0 / 1 | Respuesta escrita / no había pregunta pendiente (o ya estaba contestada). |
| `status` | 0 | La ejecución está en marcha o esperando una respuesta. |
| `status` | el de la ejecución | Ya acabó: el código de su `result.json`. |
| `stop` | 0 / 1 / 5 | Parada o ya había acabado / no se pudo señalar al vigilante / no se pudo borrar la VM. |
| `list` | 0 | Siempre. |
| `setup`, `setup --check` | 0 / 1 | Todo listo / falta algo. |
| `answer`, `status`, `stop` | 2 | Argumentos mal o `<dir>` no es una carpeta de resultados. |

## La carpeta de resultados

```
<output>/
├── request.json       lo pedido
├── prompt.md          el prompt tal cual (solo si se dio prompt: con `--terminal` es opcional)
├── status.json        el estado en vivo
├── progress.log       el progreso legible (lo mismo que sale por la terminal; con `--terminal`, sin las herramientas)
├── questions/         las preguntas del agente y sus respuestas (solo si preguntó)
└── result.json        el estado final, la respuesta final y el gasto
```

Solo se guarda eso: la conversación del agente no queda en ningún sitio, y de lo que hizo solo se ve lo que dice `progress.log`.

**Lo que cambió el agente está en el proyecto**, no en la carpeta de resultados. Se ve con git:

```bash
git status    # los ficheros cambiados, nuevos y borrados
git diff      # los cambios (los ficheros nuevos no salen aquí)
```

Salen mezclados con lo que tú tuvieras sin commitear, así que conviene commitear antes de lanzarlo o usar un worktree. En una carpeta sin git no hay forma de verlos.

La de un `exec` solo tiene `request.json`, `status.json`, `exec.log` y `result.json`, este con el estado, los dos códigos de salida, los tiempos, el proyecto, la rama y el commit, y las versiones.

- `result.json` se escribe siempre, y el último: cuando existe, ya está todo lo demás. Lleva el estado y su código de salida, la respuesta final, la duración, los tokens y el coste (por modelo), los turnos, la rama y el commit de git del proyecto y las versiones (con `--terminal`, [con algunas diferencias](#qué-hay-en-los-resultados-con---terminal)). De Claude, además, la salida estructurada de `--json-schema` y lo que él mismo dice de cómo acabó; con `--git rw`, el commit final y los commits.
- `prompts`, en `result.json`, lleva cómo acabó cada prompt, su respuesta y su gasto. Con `--then-prompt` son dos: el gasto de arriba es la suma (`null` si no se sabe el de alguno) y el estado y la respuesta, los del último.
- Todos los JSON llevan `schema_version`.

El formato campo a campo, que no cambia sin avisar, está en [`agents_wiki/agent-sandbox/contrato.md`](../agents_wiki/agent-sandbox/contrato.md).

## Las preguntas

A veces el agente necesita que alguien le decida algo. La pregunta se guarda en `questions/NNN.question.json`, el estado pasa a `waiting_answer` y la ejecución espera. Se contesta de cualquiera de estas formas, y vale la primera que llegue:

- **En la terminal del `run`**: ves la pregunta con sus opciones numeradas, y escribes un número (o varios, si admite varias) o tu propia respuesta.
- **Con `answer`**, desde otra terminal: `agent-sandbox.sh answer /tmp/r1` enseña la pregunta pendiente y lee tu respuesta. Sirve cuando el `run` no tiene terminal.
- **Con `--answerer <orden>`**: una orden que se lanza en tu máquina (con `sh -c`, en la carpeta del proyecto) y recibe la pregunta (el JSON de `questions/NNN.question.json`) por la entrada estándar y escribe la respuesta (`{"answers": [...]}`) por la salida estándar. Tiene 5 minutos para contestar; si falla, el progreso dice por qué, con el final de lo que escribió por la salida de errores, y la pregunta sigue pendiente para la terminal y los ficheros.
- **Escribiendo el fichero** `questions/NNN.answer.json` (otro programa, o tú a mano). Hay que escribirlo en un temporal y publicarlo sin pisar (`mv -n`): el formato está en el [contrato](../agents_wiki/agent-sandbox/contrato.md).

Con `--no-ask` no hay preguntas: se rechazan al momento y el agente decide. Con `--wait <segundos>`, si nadie contesta a tiempo, el agente recibe un «decide tú lo que te parezca mejor» y sigue. Sin `--wait`, se espera sin límite, hasta el `--timeout` o hasta pararlo. Si no hay terminal ni `--answerer`, la ejecución espera un fichero (o `--wait`).

## Qué protege la VM y qué no

La VM protege tu ordenador **mientras el agente trabaja**: no ve tus ficheros (salvo el proyecto, tus skills y agentes y las carpetas de `--mount`), tu red local, tus puertos ni tus credenciales. El `.git` va de solo lectura, pero eso es [una barrera contra accidentes](#solo-lectura-dentro-de-una-carpeta-con-escritura).

Lo que no protege:

- **El proyecto está montado en vivo.** El agente puede borrar o cambiar cualquier fichero de la carpeta, y también dejar código que luego se ejecuta en tu máquina (hooks de `.claude/settings.json`, scripts de `package.json`, `.husky/`, `.envrc`...). **Revisa con `git status` y `git diff` lo que ha cambiado antes de usar el resultado** o de commitearlo; lo que tu `.gitignore` ignora no sale ahí (`git status --ignored` lo lista). Si te importa, trabaja sobre una copia, un worktree o una rama que puedas tirar.
- **Internet está abierto.** El agente puede descargar lo que quiera y enviar a cualquier sitio de internet lo que vea en el proyecto: no metas en él secretos que no quieras que vea.
- La carpeta de resultados la escribe agent-sandbox. Si está dentro del proyecto se monta de solo lectura, pero con la misma limitación de abajo: mejor ponla fuera.

El agente ve los skills y agentes del proyecto, los tuyos de `~/.claude` (de solo lectura, como los enlaces del proyecto a fuera de él) y el `~/.claude/CLAUDE.md` global, que se añade a las instrucciones de la VM. Con `--no-user-config` no ve nada tuyo.

### Solo lectura dentro de una carpeta con escritura

Lo que se monta de solo lectura **fuera** de toda carpeta con escritura (tus skills, un `--mount` de fuera del proyecto, el `.git` del repositorio principal de un worktree sin `--git rw`) lo impone tu máquina: el agente no puede escribirlo. Lo que está **dentro** de una carpeta con escritura solo lo impone la VM, y en ella el agente tiene `sudo`: puede quitar el montaje (`sudo umount`, `sudo mount -o remount,rw`) y escribir en tu máquina. Pasa con:

- el `.git` del proyecto sin `--git rw` (comprobado en una VM real);
- `hooks`, `config` y demás con `--git rw`;
- `--output` dentro del proyecto;
- `--mount` de una carpeta de dentro del proyecto.

Además, hay huecos que no necesitan `sudo`. Con y sin `--git rw`:

- Los ficheros `.git` de los submódulos en el árbol de trabajo no se protegen: el agente puede cambiarlos para que tu git use en ese submódulo otra carpeta, con sus propios hooks y configuración (basta un `git status` en el repositorio).

Y solo con `--git rw`:

- Si tu máquina reescribe `.git/config` durante la ejecución (`git config`, `git branch -u`, un IDE), la VM puede volver a escribirlo.
- Un `.git/commondir` nuevo no se puede proteger, y con él tu git leería los hooks y la configuración de otra carpeta.

Es decir: **es una barrera contra accidentes, no contra un agente que quiera saltársela**. Un hook o una configuración de git que escriba se ejecuta después en tu máquina, y no sale en `git diff` ni en `git status`. Si no te fías de lo que puede hacer el agente (por ejemplo, porque va a leer contenido de internet o de terceros), lánzalo sobre un clon que puedas tirar, no te fíes después de su `.git`, y no uses `--git rw` en tu repositorio ni en un worktree suyo.

## Credenciales

Ninguna clave entra en la VM: las credenciales son **secretos de sbx**, que su proxy pone en las peticiones. Los ves y los cambias con `sbx secret ls` y `sbx secret set <servicio>`.

- **Claude**: el login que hace `setup` (el secreto `anthropic` de sbx). Si caduca, [renuévalo](#renovar-el-login-de-claude). También vale una clave de API: `sbx secret set anthropic`.
- **OpenCode**: los modelos gratis `opencode/*` (por ejemplo `opencode/big-pickle`) no necesitan nada. Para los de otros proveedores (openai, google, openrouter, groq...), `sbx secret set <proveedor>`; `setup` te enseña los que tiene sbx. Un proveedor sin secreto no se puede usar.
- **GitHub**: el agente no tiene `GH_TOKEN`. Si sbx tiene el secreto global `github`, su proxy lo pondría en las peticiones de todas las VM, así que `run` y `exec` se niegan a lanzar (`infra_error`) hasta que lo quites con `sbx secret rm github --force`.

### Renovar el login de Claude

El login caduca. Lo dicen `setup` y `setup --check`, y `run` falla con un error de autenticación. Lanza `agent-sandbox.sh setup` en una terminal: te ofrece renovarlo. También puedes hacerlo a mano, abriendo Claude en un sandbox de usar y tirar:

```bash
cd "$(mktemp -d)" && sbx run claude --name agent-sandbox-login --rm
```

Dentro, escribe `/login`, entra en el navegador y sal con `/exit`.

## Todo lo demás

Cómo está hecho por dentro, qué se ha medido de sbx, Claude y OpenCode, y por qué se ha decidido así cada cosa está en [`agents_wiki/agent-sandbox/`](../agents_wiki/agent-sandbox/ADR.md); cómo se desarrolla y se prueba, en [`agent-sandbox/README.md`](../agent-sandbox/README.md).

Vuelve al [`README.md`](../README.md).
