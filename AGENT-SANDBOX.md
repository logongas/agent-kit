# agent-sandbox

agent-sandbox ejecuta un agente (Claude Code u OpenCode) dentro de una microVM de usar y tirar, con [sbx](https://docs.docker.com/ai/sandboxes/), sobre una carpeta de tu proyecto. Le das un prompt, el agente trabaja solo, con todos los permisos, y al acabar la VM se borra y te queda una carpeta con los resultados: lo que cambió (`changes.patch`), la conversación completa (`transcript.jsonl`), las métricas y el estado (`result.json`)...

Lo que tiene la VM:

- El proyecto montado con escritura. Su `.git` va de **solo lectura**: el agente puede leer el historial, pero no hace commits ni cambia de rama. Eso lo decides tú después.
- Sin tu `GH_TOKEN` ni ninguna credencial de tu máquina.
- Red a internet sí (instalar paquetes, buscar documentación), pero a tu red local y a los puertos de tu ordenador (`localhost`, `host.docker.internal`) no.

Es una orden de terminal, `agent-sandbox.sh`. Se puede lanzar a mano, desde un script o desde otra herramienta, que lee la carpeta de resultados.

## Requisitos

Solo en Linux x86_64. **No funciona en Windows** ni en otras arquitecturas: allí el instalador lo avisa y no lo instala.

- `/dev/kvm` con lectura y escritura para tu usuario (`sudo usermod -aG kvm $USER` y vuelve a iniciar sesión).
- Docker Engine, sin `sudo`.
- `sbx`. Docker y `sbx` se instalan con `curl -fsSL https://get.docker.com | sudo SBX=1 sh`.
- `git` y python 3.10 o posterior (el lanzador busca `python3` o `python`).

El instalador no instala nada de esto: si falta algo, te avisa.

## Cómo se instala

```bash
agent-kit-install.sh --con-agent-sandbox
agent-sandbox.sh setup
```

La primera orden deja el comando `agent-sandbox.sh` en `~/.local/bin`. No hay nada que bajar. Una vez instalado, se actualiza solo cada vez que se lanza el instalador (también después de un `git pull` del kit y con `--solo-global`), sin volver a pasar `--con-agent-sandbox`. Es una herramienta de la máquina, no del proyecto: **nunca se guarda en el `agents.config.json`**.

La segunda deja la máquina lista, en siete pasos, cada uno con su línea ✓ o ✗ y lo que hay que hacer si falla:

1. Los requisitos de arriba.
2. El daemon de sbx (si pide reiniciarse, te da la orden `sbx daemon restart`, pero no la lanza).
3. Que sbx no tenga el secreto `github`: si lo tiene, `run` no funciona (ver [Credenciales](#credenciales)).
4. El login de Claude: si falta y hay terminal, abre Claude en un sandbox de usar y tirar para que hagas `/login`.
5. Los proveedores de OpenCode: te enseña los que tiene sbx y cómo añadir uno.
6. Los restos de ejecuciones antiguas (sandboxes `agent-sandbox-*` sin ejecución): con terminal, pregunta y los borra.
7. La plantilla de la VM, `agent-sandbox:latest`: la construye si falta (unos 3 minutos y unos 5 GB en Docker y otros tantos en sbx) y, con terminal, te pregunta si la reconstruyes para tener las últimas versiones.

`setup` sale con 0 si al final todo está listo y con 1 si falta algo. Se puede repetir las veces que haga falta.

## Las órdenes

```bash
agent-sandbox.sh run --output <dir> --prompt "..."   # lanza un prompt en una VM nueva
agent-sandbox.sh answer <dir>                        # contesta la pregunta pendiente de una ejecución
agent-sandbox.sh status <dir>                        # enseña el estado de una ejecución
agent-sandbox.sh stop <dir>                          # para una ejecución
agent-sandbox.sh list                                # lista las ejecuciones en marcha
agent-sandbox.sh setup                               # deja la máquina lista
```

`<dir>` es la carpeta de resultados de la ejecución (la de `--output`).

### `run`

```bash
agent-sandbox.sh run --output /tmp/r1 --prompt "Añade un test para la clase Factura"
agent-sandbox.sh run --output /tmp/r2 --prompt-file prompt.md --model sonnet --timeout 3600
agent-sandbox.sh run --output /tmp/r3 --agent opencode --model opencode/big-pickle --prompt "Explica este proyecto"
agent-sandbox.sh run --output /tmp/r4 --project ~/proyectos/api --prompt-file prompt.md \
    --answerer ./contesta.sh --wait 600
```

`run` va siempre en primer plano: ves el progreso (una línea por herramienta que usa el agente, que también queda en `progress.log`) y, al acabar, su respuesta final y un resumen con el estado, el coste y el tiempo. Cuando acaba, la VM ya está borrada.

| Opción | Qué hace |
|---|---|
| `--output <dir>` | La carpeta de resultados. Es obligatoria y tiene que no existir o estar vacía. |
| `--prompt <texto>` / `--prompt-file <fichero>` | El prompt. Hay que dar uno y solo uno. |
| `--agent claude\|opencode` | El agente. Por defecto, `claude`. |
| `--model <modelo>` | El modelo, tal cual lo entiende el agente (`sonnet`, `haiku`...). Con OpenCode tiene que ser `proveedor/modelo`. |
| `--timeout <segundos>` | Límite de tiempo. Sin él, no hay límite. |
| `--project <dir>` | La carpeta que se monta. Por defecto, la raíz git de la carpeta donde estás. |
| `--answerer <orden>` | Una orden que contesta las preguntas del agente (ver [Las preguntas](#las-preguntas)). |
| `--wait <segundos>` | Cuánto se espera una respuesta antes de que decida el agente. |

Solo puede haber un `run` a la vez en el mismo proyecto (o en una carpeta que lo contenga o esté dentro; los worktrees hermanos sí pueden ir a la vez). Si hay otro, sale con 6 diciendo cuál lo ocupa y sin tocar `--output`. Con **Ctrl+C** (o un `SIGTERM`) la ejecución se para limpiamente: recoge la conversación y los cambios, deja `result.json` con `stopped` y borra la VM. Un segundo Ctrl+C borra la VM sin recoger nada.

Si el agente se queda sin cuota, acaba con `quota_exhausted` (7).

### `status`, `stop` y `list`

Desde otra terminal:

```bash
agent-sandbox.sh list              # ejecuciones en marcha: carpeta, proyecto, agente, estado y desde cuándo
agent-sandbox.sh status /tmp/r1    # agente, proyecto, desde cuándo y la pregunta pendiente (o el resumen si acabó)
agent-sandbox.sh stop /tmp/r1      # lo mismo que Ctrl+C en su terminal
```

`list` marca con `← espera respuesta` las que esperan y avisa de los restos que `setup` borra. Si el `run` murió sin avisar (cerraste la terminal, se apagó el ordenador), `list`, `status` y `stop` cierran esa ejecución huérfana y borran su VM.

### Códigos de salida

| Orden | Código | Cuándo |
|---|---|---|
| `run` | 0 | `completed`: el agente acabó bien. |
| `run` | 1 | `failed`: el agente acabó con un error. |
| `run` | 2 | Error de uso (opciones mal, `--output` ocupada...): no se hace nada. |
| `run` | 3 | `timeout`: se pasó el `--timeout`. |
| `run` | 4 | `stopped`: Ctrl+C, `SIGTERM` o `stop`. |
| `run` | 5 | `infra_error`: falló sbx, la VM, la plantilla o el propio agent-sandbox. |
| `run` | 6 | `busy`: otra ejecución ocupa el proyecto. |
| `run` | 7 | `quota_exhausted`: el agente se quedó sin cuota. |
| `answer` | 0 / 1 | Respuesta escrita / no había pregunta pendiente (o ya estaba contestada). |
| `status` | 0 | La ejecución está en marcha o esperando una respuesta. |
| `status` | el de la ejecución | Ya acabó: el código de su `result.json`. |
| `stop` | 0 / 1 / 5 | Parada o ya había acabado / no se pudo señalar al vigilante / no se pudo borrar la VM. |
| `list` | 0 | Siempre. |
| `setup` | 0 / 1 | Todo listo / falta algo. |
| `answer`, `status`, `stop` | 2 | Argumentos mal o `<dir>` no es una carpeta de resultados. |

## La carpeta de resultados

```
<output>/
├── request.json       lo pedido
├── prompt.md          el prompt tal cual
├── status.json        el estado en vivo
├── progress.log       el progreso legible (lo mismo que sale por la terminal)
├── native/            lo que dejó el agente, sin tocar (su salida, su conversación, sus logs)
├── questions/         las preguntas del agente y sus respuestas (solo si preguntó)
├── transcript.jsonl   la conversación normalizada, igual para Claude y para OpenCode
├── changes.patch      lo que cambió el agente en el proyecto
└── result.json        el estado final, la respuesta final y las métricas
```

- `result.json` se escribe siempre, y el último: cuando existe, ya está todo lo demás. Lleva el estado y su código de salida, la respuesta final, la duración, los tokens y el coste (por modelo), los turnos, las herramientas usadas, la rama y el commit de git del proyecto, los ficheros cambiados y las versiones.
- `changes.patch` se aplica con `git apply` sobre el proyecto tal como estaba al empezar, y también se genera en una carpeta sin git. Sin cambios, queda vacío. Respeta el `.gitignore`.
- Todos los JSON llevan `schema_version`.

El formato campo a campo, que no cambia sin avisar, está en [`agents_wiki/agent-sandbox/contrato.md`](agents_wiki/agent-sandbox/contrato.md).

## Las preguntas

A veces el agente necesita que alguien le decida algo. La pregunta se guarda en `questions/NNN.question.json`, el estado pasa a `waiting_answer` y la ejecución espera. Se contesta de cualquiera de estas formas, y vale la primera que llegue:

- **En la terminal del `run`**: ves la pregunta con sus opciones numeradas, y escribes un número (o varios, si admite varias) o tu propia respuesta.
- **Con `answer`**, desde otra terminal: `agent-sandbox.sh answer /tmp/r1` enseña la pregunta pendiente y lee tu respuesta. Sirve cuando el `run` no tiene terminal.
- **Con `--answerer <orden>`**: una orden que se lanza en tu máquina (con `sh -c`, en la carpeta del proyecto) y recibe la pregunta (el JSON de `questions/NNN.question.json`) por la entrada estándar y escribe la respuesta (`{"answers": [...]}`) por la salida estándar. Tiene 5 minutos para contestar; si falla, la pregunta sigue pendiente para la terminal y los ficheros.
- **Escribiendo el fichero** `questions/NNN.answer.json` (otro programa, o tú a mano). Hay que escribirlo en un temporal y publicarlo sin pisar (`mv -n`): el formato está en el [contrato](agents_wiki/agent-sandbox/contrato.md).

Con `--wait <segundos>`, si nadie contesta a tiempo, el agente recibe un «decide tú lo que te parezca mejor» y sigue. Sin `--wait`, se espera sin límite, hasta el `--timeout` o hasta pararlo. Si no hay terminal ni `--answerer`, la ejecución espera un fichero (o `--wait`).

## Qué protege la VM y qué no

La VM protege tu ordenador **mientras el agente trabaja**: no ve tus ficheros (salvo el proyecto), tu red local, tus puertos ni tus credenciales, y no puede tocar el `.git`.

Lo que no protege:

- **El proyecto está montado en vivo.** El agente puede borrar o cambiar cualquier fichero de la carpeta, y también dejar código que luego se ejecuta en tu máquina (hooks de `.claude/settings.json`, scripts de `package.json`, `.husky/`, `.envrc`...). **Revisa `changes.patch` antes de usar el resultado** o de commitearlo. Si te importa, trabaja sobre una copia, un worktree o una rama que puedas tirar.
- **Internet está abierto.** El agente puede descargar lo que quiera y enviar a cualquier sitio de internet lo que vea en el proyecto: no metas en él secretos que no quieras que vea.
- Lo que el agente escribe en la carpeta de resultados lo recoge agent-sandbox; el agente no puede tocarla si está dentro del proyecto (se monta de solo lectura).

El agente ve tus skills y agentes de `~/.claude` y los del proyecto (también de solo lectura), y el `~/.claude/CLAUDE.md` global, que se añade a las instrucciones de la VM.

## Credenciales

Ninguna clave entra en la VM: las credenciales son **secretos de sbx**, que su proxy pone en las peticiones. Los ves y los cambias con `sbx secret ls` y `sbx secret set <servicio>`.

- **Claude**: el login que hace `setup` (el secreto `anthropic` de sbx). Si hay que repetirlo, vuelve a lanzar `agent-sandbox.sh setup`. También vale una clave de API: `sbx secret set anthropic`.
- **OpenCode**: los modelos gratis `opencode/*` (por ejemplo `opencode/big-pickle`) no necesitan nada. Para los de otros proveedores (openai, google, openrouter, groq...), `sbx secret set <proveedor>`; `setup` te enseña los que tiene sbx. Un proveedor sin secreto no se puede usar.
- **GitHub**: el agente no tiene `GH_TOKEN`. Si sbx tiene el secreto global `github`, su proxy lo pondría en las peticiones de todas las VM, así que `run` se niega a lanzar (`infra_error`) hasta que lo quites con `sbx secret rm github --force`.

## Todo lo demás

Cómo está hecho por dentro, qué se ha medido de sbx, Claude y OpenCode, y por qué se ha decidido así cada cosa está en [`agents_wiki/agent-sandbox/`](agents_wiki/agent-sandbox/ADR.md); cómo se desarrolla y se prueba, en [`agent-sandbox/README.md`](agent-sandbox/README.md).

Vuelve al [`README.md`](README.md).
