---
description: Interfaz de agent-sandbox.sh, el ejecutor de prompts de Claude Code u OpenCode en una VM aislada de sbx (una por ejecución) con el proyecto montado en vivo, git de solo lectura, preguntas al humano o a un contestador, y una carpeta de resultados con métricas y la conversación completa.
---

# Especificación · agent-sandbox

Definir la interfaz de `agent-sandbox.sh`: órdenes, opciones, carpeta de
resultados, preguntas, estados y códigos de salida. Debe valer igual para
Claude Code y para OpenCode. Cómo se implementa queda para el plan siguiente
(`diseno.md`).

## Intención

- **Qué se quiere.** Lanzar un prompt a un agente de IA para que trabaje sin
  nadie delante, con todos los permisos, pero sin poner en peligro el
  ordenador real.
- **Para qué sirve.** Por ejemplo:
  - Un proyecto tiene un plan por implementar. Se lanza «implementa este
    plan» y el agente trabaja en una máquina virtual entera, donde puede
    instalar, levantar contenedores y probar.
  - Estás programando, abres una consola y lanzas un prompt sabiendo que se
    ejecuta aislado.
- **Situación de partida.**
  - La Software Factory ya usa `sbx` (Docker Sandboxes, una microVM por
    sandbox), pero está atada a su bucle de issues de GitHub.
  - Allí el agente nunca pregunta: deja sus dudas en un fichero y termina.
  - Guarda métricas, pero no la conversación del agente, que se pierde al
    borrar el sandbox.
  - Solo admite Claude Code.
- **Qué se quiere conseguir.** Una pieza independiente, con una interfaz de
  órdenes sencilla y reutilizable desde cualquier sitio. Al acabar cada
  ejecución deja:
  - las métricas de lo que ha costado (dinero, tokens, modelo, tiempo,
    fecha...);
  - toda la conversación, para que haya trazabilidad.
- **Las preguntas.** Cuando el agente necesita preguntar, no se inventa la
  respuesta. Pregunta, y contesta una persona o un programa (por ejemplo,
  otro modelo).
- **Uso futuro.** La Software Factory la usará más adelante, en otro plan.
  Por eso la interfaz es un contrato estable, sobre todo la carpeta de
  resultados.

## Contexto

- **sbx en la Software Factory.** Cómo se usa está en
  `agents_wiki/software-factory/integraciones/sbx/` (`sbx.md`,
  `comportamiento-de-sbx.md`, `ADR.md`) y en
  `agents_wiki/software-factory/managers/sandboxes/`. Lo relevante aquí:
  - **Agentes de serie.** `sbx create`/`sbx run` traen `claude` y `opencode`.
  - **Workspaces.** Montan los workspaces en la misma ruta que en el host
    (`PATH[:TARGET][:ro]`) y admiten workspaces extra de solo lectura.
  - **Red.** La política de red se fija por sandbox (`sbx policy allow|deny
    network`).
  - **Login de Claude.** Se guarda como secreto global `anthropic` de sbx: el
    proxy de sbx lo pone en las peticiones y la clave no entra en la VM
    (`software-factory/README.md:127-145`).
  - **Matar el proceso.** Matar `sbx exec` en el host no mata la orden de
    dentro; el límite de tiempo hay que ponerlo dentro
    (`software-factory/engine/internal/integraciones/sbx/doc.go:6-12`).
  - **Requisitos.** Linux x86_64, `/dev/kvm`, Docker Engine y sbx
    (`SOFTWARE-FACTORY.md:9`, `software-factory/README.md:73-96`).
  - **Montajes de solo lectura dentro de uno con escritura.** `sbx run
    --help` (v0.55) dice que un workspace `:ro`, incluso de un solo fichero,
    deja esa ruta fuera de alcance dentro de un workspace con escritura. Es lo
    que permite el `.git` de solo lectura y tapar la carpeta de resultados.
  - **Credenciales de GitHub.** Si sbx tiene un secreto global `github`, su
    proxy lo pone en las peticiones de **todos** los sandboxes
    (`software-factory/README.md`, «Sin secreto `github` en sbx»). Dentro hay
    además una variable `GH_TOKEN` de origen desconocido; en la SF no importa
    porque su red bloquea GitHub
    (`agents_wiki/software-factory/integraciones/sbx/comportamiento-de-sbx.md`).
  - **Red local.** Que el sandbox no llegue a la red local ni a la máquina
    real no está medido en la wiki.
- **Claude Code sin interfaz** (`claude -p`):
  - **Resultado.** Con `--output-format json|stream-json` da un objeto
    `result` con `total_cost_usd`, `usage`, `modelUsage` por modelo
    (subagentes incluidos), `num_turns`, `duration_ms`, `duration_api_ms`,
    `session_id`, `subtype` e `is_error`.
  - **Conversación.** Queda en
    `~/.claude/projects/<proyecto>/<session_id>.jsonl`, dentro de la VM.
  - **Preguntas.** `AskUserQuestion` no se ofrece en `-p` si no hay quien
    conteste. Un hook `PreToolUse` sobre `AskUserQuestion` puede devolver las
    respuestas con `updatedInput`
    (https://code.claude.com/docs/en/hooks.md). **Sin comprobar**: si la
    herramienta no se ofrece, el hook nunca salta. Es el mayor riesgo del
    diseño; las alternativas son una herramienta MCP propia para preguntar o
    `--permission-prompt-tool`. El formato de las preguntas no depende de
    cuál se use.
- **OpenCode** (v2.0.32 en esta máquina):
  - `opencode run --format json --model proveedor/modelo --auto`.
  - `opencode session export` para la conversación.
  - `opencode stats --json --cost`.
  - Sin comprobar si tiene una herramienta para preguntar al humano.
- **Interfaz neutra de la SF.** Ya existe `agentrunner.Runner`, con
  `Command` y `Parse`
  (`software-factory/engine/internal/protocolos/agentrunner/runner.go`). Es
  una referencia, pero esta pieza es independiente y no la reutiliza.
- **Enlaces de los skills.** Los skills de proyecto (`.claude/skills/*`) son
  enlaces simbólicos al kit, fuera de la carpeta del proyecto. Dentro de la VM
  hay que resolverlos.
- **Worktrees.** En un worktree de git, `.git` es un fichero que apunta al
  `.git` del repositorio principal, también fuera de la carpeta.

## Especificación

### Requisitos y plataforma

- **Solo Linux x86_64**, con los mismos requisitos que la Software Factory:
  `/dev/kvm`, Docker Engine sin `sudo` y `sbx`.
- **Instalación.** Se instala con `agent-kit-install.sh --con-agent-sandbox`.
  El instalador:
  - enlaza el lanzador `agent-sandbox/bin/agent-sandbox.sh` en
    `~/.local/bin`;
  - añade `agent-sandbox` a `aplicaciones` en el `agents.config.json` del
    proyecto;
  - avisa de los requisitos que falten.

  En otra plataforma avisa y no lo instala, como la Software Factory.
- **Sin secreto `github` en sbx.** `setup` y `run` comprueban que sbx no
  tiene un secreto global `github`. Si lo tiene, `setup` lo avisa y `run`
  falla con `infra_error` sin lanzar el agente: con él, el agente podría
  escribir en GitHub.
- **Dónde vive.** El código está en la carpeta `agent-sandbox/` de la raíz del
  kit.
- **Idioma.** Todo va en inglés: órdenes, opciones, nombres de ficheros y
  campos de los JSON. Los mensajes para la persona van en español, como el
  resto del kit.

### Órdenes

```
agent-sandbox.sh run    --output <dir> (--prompt "<text>" | --prompt-file <file>)
                        [--agent claude|opencode] [--model <model>] [--timeout <seconds>]
                        [--project <dir>] [--answerer <command>] [--wait <seconds>]
                        [-d] [--json]
agent-sandbox.sh answer <dir>
agent-sandbox.sh status <dir> [-f]
agent-sandbox.sh stop   <dir>
agent-sandbox.sh list
agent-sandbox.sh setup
```

#### `run`

Lanza un prompt en una VM nueva.

- **`--output <dir>`, obligatoria.** Es la carpeta de resultados, y la
  ejecución se identifica por ella (`answer`, `status` y `stop` la reciben).
  - Tiene que no existir o estar vacía: si tiene algo, es un error de uso. Así
    nunca se mezclan dos ejecuciones.
  - Puede estar en cualquier sitio, también dentro del proyecto. En ese caso
    se monta de solo lectura dentro de la VM, para que el agente no pueda
    contestarse sus propias preguntas ni tocar `status.json` o
    `result.json`, y no entra en `changes.patch`.
- **`--prompt "<text>"` o `--prompt-file <file>`.** Se da exactamente una de
  las dos.
- **`--agent claude|opencode`.** Por defecto `claude`.
- **`--model <model>`.** Se pasa tal cual al agente: un alias o nombre en
  Claude, `proveedor/modelo` en OpenCode. Sin ella, el modelo por defecto del
  agente.
- **`--timeout <seconds>`.** Número entero de segundos. Pasado ese tiempo se
  para el agente y la ejecución acaba en `timeout`. Cuenta el tiempo de
  reloj desde que arranca, incluido el que pasa esperando respuestas. Sin
  ella no hay límite.
- **`--project <dir>`.** La carpeta que se monta. Por defecto es la raíz git
  de la carpeta actual (`git rev-parse --show-toplevel`; en un worktree, la
  raíz del worktree). Si no es un repositorio git, la carpeta actual.
- **`--answerer <command>` y `--wait <seconds>`.** Ver «Preguntas».
- **Sin `-d`, en primer plano.**
  - Mientras corre, enseña el progreso: una línea legible por acción del
    agente.
  - Si el agente pregunta, la pregunta sale en esta terminal.
  - Al acabar, enseña la respuesta final del agente y un resumen (estado,
    coste, tiempo, modelo).
  - Sale con el código de salida de la ejecución.
- **Con `-d`, en segundo plano.** Imprime la ruta de `--output` y devuelve la
  consola en cuanto la ejecución ha arrancado. Lo que pase después se ve con
  `status` y `list`. No hay notificaciones de escritorio.
- **`--json`.** Por la salida estándar sale solo el contenido de
  `result.json` al acabar, pensado para scripts.
- **Una ejecución por carpeta de proyecto.** Si ya hay otra en marcha en esa
  misma carpeta, o en una que contiene a esta o que está dentro de ella,
  falla con `busy` y no toca `--output`. Carpetas distintas sí pueden ir a la
  vez, también los worktrees de un mismo repositorio, que es una de las
  formas de uso previstas.
- **Registro de la máquina.** Cada ejecución en marcha se apunta en un
  registro del usuario (por ejemplo `~/.local/state/agent-sandbox/`), con su
  carpeta de resultados y su proyecto. Es lo que usan `busy` y `list`, porque
  la carpeta de resultados puede estar en cualquier sitio. Al acabar se
  quita.
- **Ejecuciones huérfanas.** Si el proceso que vigila la ejecución muere sin
  acabarla (se cierra la terminal, se reinicia la máquina...), `status`,
  `list` y la comprobación de `busy` lo detectan: borran la VM si queda, la
  ejecución acaba en `infra_error` (con `error` diciendo que quedó huérfana)
  y sale del registro.

#### `answer <dir>`

Contesta la pregunta pendiente de una ejecución, de forma interactiva:

- enseña la pregunta y sus opciones;
- recoge la respuesta;
- escribe el fichero de respuesta (ver «Preguntas»).

Si no hay ninguna pregunta pendiente, es un error.

#### `status <dir> [-f]`

- Enseña el estado de la ejecución. Si ha acabado, también su resumen.
- Si espera una respuesta, enseña la pregunta.
- Con `-f`, sigue el progreso hasta que acaba.

#### `stop <dir>`

Para el agente y borra la VM. La ejecución acaba en `stopped` y escribe su
`result.json` con lo que se tenga.

#### `list`

Lista las ejecuciones en marcha en la máquina. De cada una da:

- la carpeta de resultados y el proyecto;
- el agente;
- el estado (sobre todo si espera respuesta);
- cuándo empezó.

#### `setup`

- Comprueba los requisitos de la máquina.
- Prepara lo que necesite la VM.
- Ayuda a hacer el login de Claude y de OpenCode, una vez por máquina.

### La VM

- **Una VM por ejecución.** Se crea al empezar y se borra al acabar, sea cual
  sea el estado final.
- **Proyecto montado en vivo**, en la misma ruta que en el host: el agente
  escribe directamente en los ficheros del proyecto.
- **Git de solo lectura, de forma estricta.**
  - El agente puede leer la historia (`log`, `diff`, `show`...).
  - No puede hacer commits, crear ramas, cambiar de rama, hacer stash ni nada
    que escriba en el repositorio.
  - En un worktree, esto incluye el `.git` del repositorio principal, que
    también se monta de solo lectura.
- **Red.** Tiene salida a todo internet, GitHub incluido. No tiene acceso a la
  red local ni a la máquina real (se comprueba en el diseño). Dentro no hay
  credenciales de GitHub: puede bajar, pero no subir. Para eso no basta con
  no meterlas: se exige que sbx no tenga el secreto `github` y el diseño
  averigua de dónde sale el `GH_TOKEN` del sandbox y lo quita.
- **Skills y agentes.** Ve los del proyecto (`.claude/skills` y
  `.claude/agents`, con sus enlaces al kit resueltos) y los globales de la
  persona (`~/.claude/skills` y `~/.claude/agents`), de solo lectura. No ve la
  configuración ni los hooks personales. Lo que sí está en el proyecto (sus
  hooks de `.claude/settings.json`, sus servidores MCP, su `AGENTS.md`) se
  aplica dentro de la VM, como en cualquier sesión en esa carpeta.
- **CPU y memoria.** Las que da sbx por defecto; no se eligen.
- **Nombres de los sandboxes** con un prefijo propio (`agent-sandbox-`), para
  no confundirlos con los de la Software Factory y poder limpiar los que
  queden huérfanos.
- **Lo que la VM no protege.** Con el proyecto montado en vivo, el agente
  puede dejar en él código que luego se ejecuta en el ordenador real: hooks
  de `.claude/settings.json`, scripts de `package.json`, `.husky/`,
  `.envrc`, tareas del editor... La VM protege el ordenador **durante** la
  ejecución; lo que cambió en el proyecto se revisa con `changes.patch`
  antes de usarlo o commitearlo.

### Preguntas

- **Cuándo.** Cuando el agente necesita una decisión que no le corresponde,
  pregunta, y la ejecución se para (estado `waiting_answer`) hasta que llega
  la respuesta. Después sigue en la misma sesión.
- **Pregunta y respuesta son ficheros** en `questions/` de la carpeta de
  resultados:
  - `NNN.question.json`, la pregunta. `NNN` es un número de tres cifras, en
    orden.
  - `NNN.answer.json`, la respuesta. La puede escribir cualquiera, así que
    otros programas (la Software Factory) pueden contestar escribiendo el
    fichero.
  - **El fichero de respuesta se escribe de forma atómica**: primero en un
    temporal de la misma carpeta que no acabe en `.answer.json` y luego se
    renombra. Así nunca se lee a medias. Es parte del contrato.
  - **Gana la primera respuesta.** Si llegan dos (la terminal y `answer`,
    por ejemplo), vale la que primero deja el fichero; a la otra se le dice
    que la pregunta ya está contestada y no se escribe nada.
- **Formato de la pregunta.** Es el de `AskUserQuestion`: una o varias
  preguntas, cada una con su texto, una etiqueta corta, opciones (etiqueta y
  descripción) y si admite selección múltiple. Siempre se puede contestar con
  texto libre en lugar de una opción.
- **La respuesta.** Dice, por cada pregunta, las opciones elegidas o el texto
  libre, y quién contestó: `human`, `answerer`, `file` o `wait_expired`.
- **Quién contesta, en este orden:**
  1. Si hay `--answerer <command>`: se lanza esa orden de shell en el host,
     con el contenido de `NNN.question.json` por la entrada estándar. Lo que
     escribe por la salida estándar es la respuesta, en JSON, con el formato
     de `NNN.answer.json` sin el campo de quién contestó (lo pone
     agent-sandbox: `answerer`). Si falla (código distinto de 0 o JSON no
     válido), la pregunta sigue pendiente para los siguientes.
  2. En primer plano, la persona en la terminal.
  3. En cualquier caso, `answer <dir>`, o un programa que escriba el fichero
     de respuesta.
- **`--wait <seconds>`.** Si pasado ese tiempo nadie ha contestado, se le dice
  al agente que decida él. La respuesta queda como `wait_expired`. El tiempo
  empieza a contar al aparecer la pregunta, con el `--answerer` incluido. Sin
  `--wait`, espera sin límite (hasta `--timeout` o `stop`).
- **Opcional por agente.** Si un agente no admite preguntas (puede pasarle a
  OpenCode, se comprobará en el diseño), decide él y lo anota: lo que habría
  preguntado y lo que decidió quedan como un evento en `transcript.jsonl`.
  `result.json` dice si el agente admitía preguntas (`questions_supported`).

### Carpeta de resultados

Es el contrato con quien lanza. Su forma no cambia sin cambiar esta
especificación.

Todos los JSON (`request.json`, `status.json`, `result.json`, preguntas,
respuestas y cada evento de `transcript.jsonl`) llevan un campo
`schema_version`, para que quien los lee sepa qué versión del contrato tiene
delante.

```
<output>/
├── request.json        lo pedido
├── prompt.md           el prompt tal cual
├── status.json         estado en vivo
├── progress.log        el progreso legible (lo mismo que se ve en primer plano)
├── questions/
│   ├── 001.question.json
│   └── 001.answer.json
├── transcript.jsonl    conversación normalizada
├── native/             conversación y salida originales del agente
├── changes.patch       lo que cambió en el proyecto
└── result.json         estado final, respuesta final y métricas
```

- **`request.json`**: agente, modelo pedido, carpeta del proyecto, todas las
  opciones de `run` y la fecha de la petición.
- **`status.json`**, actualizado mientras corre:
  - el estado y la fecha de la última actualización;
  - la pregunta pendiente, si la hay;
  - lo necesario para que `status`, `stop` y `list` encuentren la ejecución.
- **`transcript.jsonl`**: la conversación completa, subagentes incluidos, con
  el mismo formato para los dos agentes.
  - Cada línea es un evento: mensaje de la persona, mensaje del agente,
    razonamiento, llamada a herramienta, resultado de herramienta, pregunta,
    respuesta, inicio o fin de subagente, error.
  - Cada evento lleva su fecha, quién lo produce (el agente principal o qué
    subagente) y su contenido.
- **`native/`**: lo que da cada agente, sin tocar. En Claude, la salida de
  `claude -p` y los `.jsonl` de la sesión y de sus subagentes. En OpenCode, su
  salida JSON y el export de la sesión.
- **`changes.patch`**: el `git diff` del proyecto desde el estado del
  principio hasta el final, incluidos los ficheros nuevos.
  - El estado del principio es la carpeta tal como estaba al arrancar, con
    sus cambios sin commitear y sus ficheros nuevos, no `HEAD`. Como `.git` es
    de solo lectura para el agente, esa foto se guarda fuera del proyecto.
  - No entra la carpeta de resultados si está dentro del proyecto.
  - Con el proyecto montado en vivo, si la persona edita mientras el agente
    trabaja, sus cambios también salen en el patch.
- **`result.json`** (lo que no sepa un agente va a `null`):
  - **Ejecución:** `status`, `exit_code` (el de agent-sandbox, el de la
    tabla de estados), `agent_exit_code` (el del proceso del agente),
    `error`, `started_at`,
    `finished_at`, `duration_ms`, `duration_api_ms` y `waiting_ms` (el tiempo
    esperando respuestas).
  - **Agente:** `agent`, `agent_version`, `model_requested`, `models_used`.
  - **Respuesta:** `final_message`, la respuesta final del agente.
  - **Consumo:**
    - `tokens`: `input`, `output`, `cache_read`, `cache_write`,
      `reasoning`;
    - `cost_usd` y `models` (por modelo: tokens y coste);
    - `turns`, `subagents` y `tool_calls` (número por herramienta);
    - `questions` (número de preguntas) y `questions_supported`.
  - **Proyecto:** `project`, `git_branch` y `git_commit` al empezar, y
    `files_changed`.
  - **Entorno:** `host`, `executor_version`, `sbx_version` y `session_id`.

### Estados y códigos de salida

| Estado            | Significado                                       | Código |
|-------------------|---------------------------------------------------|--------|
| `running`         | en marcha (solo en `status.json`)                 | —      |
| `waiting_answer`  | parada esperando respuesta (solo en `status.json`) | —      |
| `completed`       | el agente acabó bien                              | 0      |
| `failed`          | el agente acabó con error                         | 1      |
| —                 | error de uso (argumentos mal): no hay ejecución   | 2      |
| `timeout`         | pasó `--timeout`                                  | 3      |
| `stopped`         | se paró con `stop`                                | 4      |
| `infra_error`     | falló sbx o la VM                                 | 5      |
| —                 | `busy`: ya hay otra en esa carpeta; no hay ejecución | 6   |
| `quota_exhausted` | el agente agotó su cuota                          | 7      |

`quota_exhausted` va aparte para que quien lanza (la Software Factory) pueda
esperar y reintentar.

Un fallo interno de agent-sandbox (un error no previsto del propio programa)
acaba en `infra_error` (5), nunca en `failed` (1), que queda solo para cuando
falla el agente.

## Decisiones

- **Pieza independiente de la Software Factory**, en su propia carpeta
  `agent-sandbox/`, sin reutilizar código del Engine. La SF la usará después;
  esta pieza se tiene que poder usar sola desde cualquier sitio.
  **Candidata a ADR** (`agents_wiki`, página de agent-sandbox, cuando se
  cree).
- **Primero la interfaz y, en otro plan, el diseño.** Así quedan separados el
  contrato y la implementación.
- **Se usa sbx** para la VM: ya está probado en la Software Factory y trae los
  dos agentes.
- **Proyecto montado en vivo**, no un clon. Es lo que se quiere al estar
  programando y lanzar un prompt.
- **Una VM por ejecución**, que se borra al acabar. Cada ejecución empieza
  limpia y no queda nada vivo.
- **Solo Linux x86_64**, como la Software Factory.
- **Git estricto, de solo lectura.** El agente no hace commits, ni crea ni
  cambia ramas: decide quien lanza. Se impone en la VM, no solo se le pide
  al agente. **Candidata a ADR.**
- **Varias ejecuciones a la vez, pero una por carpeta.** Con la carpeta
  montada en vivo, dos agentes en la misma carpeta se pisarían, y también en
  carpetas anidadas. Los worktrees son la forma de lanzar varias sobre un
  mismo repositorio.
- **Registro de ejecuciones en la máquina**, con detección de huérfanas.
  Sin él, `list` y `busy` no podrían encontrar carpetas de resultados que
  están en cualquier sitio, y una ejecución cuyo vigilante muere dejaría el
  proyecto bloqueado para siempre.
- **La VM protege el ordenador durante la ejecución, no lo que queda en el
  proyecto.** Con el montaje en vivo, el agente puede dejar código que luego
  corre fuera (hooks, scripts). Se acepta: se revisa con `changes.patch`.
  Se descartó montar de solo lectura partes del proyecto como
  `.claude/settings.json`, porque el agente a veces tiene que tocarlas.
- **Sin secreto `github` en sbx, comprobado en cada `run`.** Abrir la red a
  GitHub solo es seguro si el proxy de sbx no pone credenciales.
- **La carpeta de resultados, de solo lectura dentro de la VM.** Así el
  agente no puede contestarse ni falsear su resultado aunque esté dentro del
  proyecto.
- **Respuestas atómicas y gana la primera.** Al poder escribirlas cualquiera,
  el contrato tiene que decir cómo se escriben y qué pasa si llegan dos.
- **`schema_version` en todos los JSON**, para poder cambiar el contrato sin
  romper a quien lo lee.
- **`--timeout` cuenta el tiempo esperando respuestas.** Es un límite de
  reloj: quien lanza sabe cuándo acaba, como muy tarde.
- **La carpeta de resultados es obligatoria y es el contrato.**
  - Debe estar vacía o no existir.
  - Puede estar en cualquier sitio.
  - Identifica la ejecución.
- **Preguntas como ficheros.** Puede contestar una persona, `answer`,
  cualquier programa que escriba el fichero o la orden de `--answerer` (por
  ejemplo, otro modelo). El `--answerer` contesta primero y, si falla, la
  persona. **Candidata a ADR.**
- **Formato de preguntas de `AskUserQuestion`, siempre con texto libre.**
- **Las preguntas son opcionales por agente.** Si OpenCode no las admite,
  decide él y queda anotado.
- **`--wait` opcional.** Por defecto se espera sin límite.
- **Primer plano por defecto y `-d` para segundo plano.** Sin `-d`, la
  pregunta y el final se ven en la misma terminal. Con `-d`, solo con
  `status` y `list`, sin notificaciones de escritorio.
- **El prompt va como argumento** (`--prompt`) **o en un fichero**
  (`--prompt-file`).
- **Opciones de `run`.** Además del agente, se eligen el modelo, el tiempo
  máximo y la carpeta del proyecto. Por defecto, `claude` y la raíz git de la
  carpeta actual. No hay coste máximo, ni CPU ni memoria.
- **Duraciones en segundos enteros.**
- **Red: todo internet, GitHub incluido**, sin credenciales de GitHub.
- **Skills y agentes del proyecto y globales, de solo lectura**, sin la
  configuración ni los hooks personales.
- **Conversación nativa y normalizada.**
- **Subórdenes `run`, `answer`, `status`, `stop`, `list` y `setup`.**
- **Instalación con `--con-agent-sandbox`**, como human-markdown.
- **Todo en inglés**: el nombre `agent-sandbox.sh`, las órdenes, las opciones
  y los campos.
- **La implementación será en Python, con el lanzador `agent-sandbox.sh` en
  bash** (como `agent-kit-install.sh`). El usuario dejó la elección a lo más
  limpio: hay mucho JSON, subórdenes y procesos que vigilar mientras se espera
  una respuesta. Se descartó PowerShell porque solo es para Linux. Se concreta
  en el diseño.

## Dudas pendientes

Son detalles de comportamiento que no se han hablado. Se resuelven al empezar
el diseño, preguntando:

- **`--json` en primer plano.** ¿El progreso y las preguntas salen por la
  salida de error para no mezclarse con el JSON?
- **Códigos de salida de las otras órdenes.** ¿`status` devuelve el de la
  ejecución cuando ya ha acabado? ¿Qué devuelven `answer`, `stop` (también
  sobre una ejecución ya acabada), `list` y `setup`?
- **Ctrl+C en primer plano.** ¿Equivale a `stop`, pasa la ejecución a
  segundo plano o pregunta? Propuesta: equivale a `stop`, y una segunda
  Ctrl+C no espera a recoger la conversación.
- **Límite de tiempo del `--answerer`.** Si se cuelga, bloquea la pregunta.
  ¿Se le pone uno fijo, una opción, o lo limita solo `--wait`?
- **`changes.patch` sin git.** Si `--project` no es un repositorio, ¿se
  guarda una foto de la carpeta para hacer el diff, o no hay patch y
  `files_changed` va a `null`?
- **`~/.claude/CLAUDE.md` global.** ¿Lo ve el agente, como los skills
  globales, o se queda fuera como la configuración personal?
- **Credenciales de OpenCode.** A diferencia del login de Claude, su clave
  probablemente entra en la VM. ¿Se acepta o se busca la forma de ponerla en
  el proxy de sbx?
- **Nombre de la orden.** `human-markdown` va sin extensión y
  `agent-kit-install.sh` la conserva solo por compatibilidad. ¿Se queda
  `agent-sandbox.sh` o pasa a `agent-sandbox`?
- **`agent-sandbox` en `aplicaciones` de `agents.config.json`.** Es una
  herramienta de la máquina, no del proyecto. Si se queda, hay que añadirla
  a la lista de `aplicaciones` de `AGENTS.md` e `INSTALACION.md` y decir si
  se actualiza sola, como las otras dos.
- **Formato exacto de cada JSON.** Falta el de las preguntas y respuestas, de
  `status.json` y de los eventos de `transcript.jsonl`. Esta especificación
  fija su contenido; el diseño fija los nombres y tipos de cada campo.
- **Proveedores de OpenCode.** ¿Qué proveedores y logins admite `setup`?

## Descartado

- **Clonar el proyecto dentro de la VM, como la SF.** Lo que se quiere es
  trabajar sobre la carpeta real.
- **VM por proyecto reutilizada.** Se prefiere una limpia en cada ejecución.
- **Que el agente haga commits** (con la identidad de la persona o con un
  autor propio), y **pedirle solo que no los haga**. El control de git es
  estricto y de quien lanza.
- **Que el agente nunca pregunte, como en la SF.** Se quiere que pregunte.
- **Terminar la ejecución al preguntar y reanudarla después.** Se queda
  esperando en la misma sesión.
- **Notificaciones de escritorio.**
- **Prompt solo por stdin.** Solo vale argumento o fichero.
- **Duraciones con unidades (`30m`, `2h`).** Solo segundos.
- **`--coste` máximo, `--cpus` y `--memory`.**
- **Prohibir la carpeta de resultados dentro del proyecto.** Se permite, pero
  la VM la ve de solo lectura.
- **Montar de solo lectura los ficheros del proyecto que se ejecutan en el
  host** (`.claude/settings.json`, hooks, scripts). El agente a veces tiene
  que tocarlos; se revisan en `changes.patch`.
- **Red sin GitHub o con lista de hosts.**
- **Ver solo los skills del proyecto, o ninguno.**
- **Guardar solo la conversación nativa, o solo la normalizada.**
- **Nombres en español** (`lanzar`, `ejecutor`...) **y otros nombres
  propuestos** (`agent-box`, `agent-runner`...).
- **Bash puro o un lanzador PowerShell.**

## Fuera de alcance

- **Cómo se implementa:** plantilla de la VM, montajes, hook de preguntas,
  parseo de cada agente, normalización. Va en el plan siguiente,
  `diseno.md`.
- **Que la Software Factory use agent-sandbox.** Va en otro plan.
- **Windows y macOS.**
