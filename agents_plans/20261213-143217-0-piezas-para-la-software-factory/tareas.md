---
description: Ampliar agent-sandbox y github/ con lo que le falta a la Software Factory para dejar su código Go de sbx y de GitHub, y crear git-manager/git-manager.sh (el git de las ramas de issue) que usarán la Software Factory y los skills do-git-issue-create, do-git-update y do-git-issue-close.
---

# Piezas para la Software Factory: agent-sandbox, github y git-manager

Dejar listas, como piezas genéricas y reutilizables, las tres órdenes sobre las que se reescribirá después la
Software Factory: `agent-sandbox.sh` (ejecutar un agente o una orden en una VM), `github-issue.sh` y
`github-kanban.sh` (GitHub) y una nueva, `git-manager.sh` (el git de las ramas de issue).

## Intención

La Software Factory (SF) es un Engine en Go de unas 14.000 líneas. Está bien partido en paquetes, pero es un
monolito: no se puede cambiar una parte por otra ni usar sus partes desde fuera. El usuario quiere que la SF deje
de hacer en Go lo que ya hacen las órdenes del kit y pase a llamarlas, para que la SF se quede solo con lo suyo (el
bucle, el tablero, las fases del Brain, las rondas de preguntas en los issues).

Antes de este plan se analizó qué partes de la SF podían ser piezas independientes. Las conclusiones fueron:

- Lo de sbx y Claude ya lo cubre `agent-sandbox`.
- Lo de GitHub ya lo cubren `github-issue.sh` y `github-kanban.sh`.
- Solo el git de las ramas de issue merece ser una orden nueva, porque es lo mismo que hacen a mano los skills
  `do-git-*`. Esa orden es `git-manager.sh`.
- El resto se queda en la SF, porque solo tiene sentido allí: el protocolo de preguntas en comentarios, la
  telemetría, el Brain y la máquina de estados.

Este plan prepara las piezas; **no toca la SF**. Al acabar:

- `agent-sandbox` y `github/` tienen lo que la SF necesita, sin dejar de ser genéricos: no saben nada de la SF.
- `git-manager.sh` existe, lo instala siempre el instalador y lo usan ya los tres skills `do-git-*` de issues. Así
  se prueba con uso real antes de que la SF dependa de él.

La refactorización de la SF va en el plan siguiente.

El usuario pidió además analizar si cada añadido complica mucho cada orden. El resultado está en «Contexto». Todo es
aditivo y lo más grande va aparte: `exec` en su propio módulo y `ensure` reutilizando lo que ya hay.

## Contexto

### Cómo hace hoy la SF lo que pasará a las órdenes

- **sbx y Claude** (`software-factory/engine/internal/integraciones/sbx`, `managers/sandboxes`,
  `protocolos/claude`):
  - Un sandbox por issue, creado con `--clone`. Dentro, el agente hace commits en `issue-N`.
  - Claude se lanza con `claude -p "/<skill> ~/factory/entrada.json" --model M --dangerously-skip-permissions
    --output-format json --json-schema <esquema>` y lee `structured_output`.
  - Los skills del Brain y los ficheros de entrada se copian al home del sandbox con un tar.
  - La red de seguridad lanza `sh .claude/skills/do-software-factory-build/proyecto.sh verificar` en un sandbox
    limpio (`factory/finish.go`, `safetyNet` y `runNet`).
- **GitHub** (`integraciones/github`, `managers/issues`): un cliente Go con 19 operaciones. Las que no tienen hoy
  las órdenes de `github/`, y para qué las usa la SF:

  | Falta | Para qué la usa la SF |
  |---|---|
  | Permiso de escritura de un usuario | Solo trabaja issues y respuestas de quien puede escribir: es una defensa ante repositorios públicos |
  | Editores de un comentario | Descarta una ronda editada por alguien sin permiso |
  | Cuenta y permisos del token | Al arrancar exige un token clásico con `repo`, `project` y `workflow`; sus comentarios son los de esa cuenta |
  | Asegurar el tablero | Buscar o crear el proyecto, enlazarlo, poner las columnas con color sin borrar las que tienen tarjetas, y la vista Kanban |
  | Issue status de cada tarjeta | Sincronizar el tablero sin una petición por tarjeta |
  | No tocar el issue status de los cerrados | Ponerles un estado abierto los reabre |
  | `node_id` y `url` de los comentarios | Para los editores y para enlazar las rondas |
  | Distinguir el corte por exceso de peticiones | Esperar hasta el reset en lugar de reintentar a ciegas |
  | Distinguir un error permanente de uno pasajero | Un 4xx salta el issue; un 5xx se reintenta |
- **git** (`integraciones/git`, `managers/workspace`, `factory/devbranch.go`, `finish.go`, `respond.go`):
  - Un clon propio, con solo la rama de desarrollo local y HEAD desacoplado en `origin/issue-N`.
  - Para traer la rama de desarrollo, mira antes con `git merge-tree --write-tree` si habrá conflictos.
  - Comprueba un conflicto resuelto por la persona: la rama desciende del SHA de la ronda, contiene el de desarrollo
    y no tiene bloques `<<<<<<<`/`=======`/`>>>>>>>`.
  - El squash lleva un fichero extra, la telemetría.
  - La red de seguridad se lanza antes del push. El push nunca se fuerza y se reintenta hasta 3 veces si otro ha
    subido antes.
  - Comprueba que el árbol del squash es el del issue, salvo la telemetría.
  - Borra la rama remota solo si sigue en el SHA comprobado.
  - El token va por `GIT_CONFIG_*` como cabecera `http.https://github.com/.extraheader`.

### Las órdenes de hoy

- **agent-sandbox** (`agent-sandbox/`, Python 3.10, wiki en `agents_wiki/agent-sandbox/`):
  - Subcomandos: `run`, `answer`, `status`, `stop`, `list` y `setup`.
  - Monta el proyecto en vivo con `.git` en solo lectura (ADR-02).
  - Crea una VM por `run` y la borra al acabar.
  - Resultado en `<output>/result.json`, con los códigos 0 a 7.
  - Lanza Claude en modo SDK (stream-json), así que ofrece `AskUserQuestion` (ADR-03).
  - Su plantilla `agent-sandbox:latest` ya trae todo lo de la plantilla del Brain `java-angular` y más. Diferencias:
    Java 21 por defecto (la base trae el 25) y la LTS de Node (la base trae la 22).
- **github/** (bash, `gh api`, wiki en `agents_wiki/github/`):
  - `github-issue.sh`: create, view, list, edit, comment, close, reopen, status y label.
  - `github-kanban.sh`: proyectos, columnas y tarjetas.
  - `--json` y códigos 0 a 5. Hoy el corte por exceso de peticiones sale con 1.
- **Los skills `do-git-*`** (`skills/global/do-git-*/SKILL.md`; sus `funcionamiento.md` y sus
  `agentes/resolver-conflictos.md` son idénticos en los cuatro):
  - Ramas `issue_<nnn>_<titulo_acortado>` y worktrees en `../<repo>-wt-<rama>`.
  - El worktree de un issue se encuentra por su número, solo, en el nombre de la carpeta y en el de la rama.
  - El squash se hace en la carpeta principal, con stash y `reset --hard` para deshacer, y un rebase si el push
    falla.
  - Los conflictos los resuelve un subagente que solo edita ficheros.
  - No tienen ni JSON ni tests: son texto.
- **Convenciones de una orden del kit** (en `github/`): `set -euo pipefail`, raíz con `readlink -f`, `lib/common.sh`
  con prefijo propio, `--json` en una línea, errores `<orden>: error: ...` en stderr y tests con `unittest` que
  lanzan la orden como subproceso. El instalador las enlaza siempre en `instalar_github()` de
  `bin/lib/agent-kit-install.py`, con sus tests en la clase `GithubTest` de `bin/tests/test_agent_kit_install.py`.

### Cuánto complica cada orden

| Orden | Añadidos | Tamaño aprox. | Valoración |
|---|---|---|---|
| agent-sandbox | `--git rw`, `--json-schema`, `--skills` + `--no-user-config`, `--mount`, `--no-ask`, campos en `result.json` | ~200 líneas repartidas | Opciones aditivas; no cambian lo que hace `run` sin ellas |
| agent-sandbox | `exec` | ~250 líneas | Lo más grande; en un módulo aparte, reutilizando VM, registro y estado sin tocar el flujo de `run` |
| github/ | `permission`, `comment-editors`, `whoami`, `--skip-closed`, campos en comentarios e `items` | ~150 líneas | Subcomandos pequeños del mismo estilo |
| github/ | Código 6 y HTTP en el error | ~30 líneas | Cambia el contrato documentado: el corte por exceso de peticiones pasa de 1 a 6 |
| github/ | `github-kanban.sh ensure` | ~150 líneas | Lo más grande; reutiliza las funciones `kb_*` |

## Fases

1. [Fase 1 · agent-sandbox](tareas-001.md): `--git rw`, `--json-schema`, `--skills`/`--no-user-config`,
   `--mount`, `--no-ask`, campos nuevos en `result.json` y el subcomando `exec`.
2. [Fase 2 · github](tareas-002.md): código 6 y HTTP en los errores, `permission`, `comment-editors`, `whoami`,
   `node_id`/`url` en los comentarios, issue status en `items`, `status --skip-closed` y `github-kanban.sh ensure`.
3. [Fase 3 · git-manager](tareas-003.md): la carpeta `git-manager/` con `git-manager.sh` (`start`, `status`,
   `update`, `push`, `close` y `remove`), sus tests, el instalador y la documentación.
4. [Fase 4 · skills do-git-*](tareas-004.md): `do-git-issue-create`, `do-git-update` y `do-git-issue-close` pasan
   a usar `git-manager.sh`.

Las fases 1, 2 y 3 son independientes entre sí. La 4 necesita la 3.

## Decisiones

**El reparto:**
- Este plan es un proyecto nuevo y no continúa ningún plan.
- Solo se saca una pieza nueva, `git-manager.sh`. El protocolo de preguntas en issues, la telemetría, el Brain y el
  bucle se quedan en la SF, porque no tienen otro uso.
- Cuatro fases: agent-sandbox, github, git-manager y skills. La SF no se toca en este plan.

**agent-sandbox:**
- `--git rw`: el agente puede hacer commits. Por defecto sigue siendo de solo lectura. La SF mantiene su modelo de
  agentes que hacen commits. **Candidata a ADR** (`agents_wiki/agent-sandbox/ADR.md`; matiza ADR-02).
- Con `--git rw`, `result.json` dice el commit final y la lista de commits hechos desde el inicial. Quien llama
  comprueba que no se ha reescrito la historia.
- La red no cambia: nunca se restringe ningún host. No hay `--deny-host` ni `--allow-host`. La SF dejará su lista
  `red` y su bloqueo de GitHub, lo que se decide en su plan.
- No hay `--template`: la SF usará la plantilla de agent-sandbox y el Brain dejará de tener plantilla propia.
- `exec` es un subcomando nuevo, en un módulo aparte, para la red de seguridad. **Candidata a ADR**.
- `--json-schema` es solo para Claude. Con OpenCode es un error de uso.
- `--skills DIR` (repetible) va con `--no-user-config`, que no monta los skills, los agentes ni el `CLAUDE.md` de la
  persona. **Candidata a ADR**.
- `--mount DIR` monta un directorio en solo lectura.
- `--no-ask`: el agente no puede preguntar. **Candidata a ADR** (matiza ADR-03).
- `result.json` gana `permission_denials`, `agent_duration_ms`, `result_subtype`, `is_error` y los subagentes que da
  el propio Claude.

**github/:**
- El corte por exceso de peticiones sale con un código nuevo, 6, con el reset en stderr. Todo error de la API lleva
  su estado HTTP en el mensaje. **Candidata a ADR** (`agents_wiki/github/ADR.md`).
- Se añade `github-kanban.sh ensure`. **Candidata a ADR**.
- Se añaden `permission`, `comment-editors`, `whoami`, `node_id`/`url` en los comentarios, el issue status en
  `items` y `status --skip-closed`. Se dejan fuera `list --with-body` y no reescribir una etiqueta con el mismo
  color, porque la SF lo resuelve con lo que ya hay.
- Saber si una rama existe va en `git-manager.sh` (`git ls-remote`), no en `github/`.

**git-manager.sh:**
- La carpeta es `git-manager/` y la orden, `git-manager.sh`.
- Es bash, como `github/`, porque tiene que funcionar en Windows con Git Bash.
- Ramas `issue_<nnn>_<slug>`: el slug lo pasa quien llama y la orden solo comprueba que es `[a-z0-9_]+`.
- El token va por `--token` o `GIT_MANAGER_TOKEN`; sin ninguno, se usan las credenciales de git.
- Subcomandos `start`, `status`, `update` (con `--continue`/`--abort`), `push`, `close` (repetible, con
  `--verificar` y `--fichero`) y `remove`.
- Si el push de `close` lo rechazan porque otro ha subido antes, reintenta quien llama: sale con 12, lanza `update`
  y vuelve a `close`.
- El instalador la deja siempre, como `github/`.
- **Candidatas a ADR** (`agents_wiki/git-manager/ADR.md`): pieza genérica solo de git; conflictos a medias y
  `--continue`; `close` exige la base dentro y hace el squash en un worktree temporal; token por `GIT_CONFIG_*`;
  instalada siempre; el slug lo da quien llama.

**Skills:** este plan incluye que `do-git-issue-create`, `do-git-update` y `do-git-issue-close` usen
`git-manager.sh`. `do-git-commit` no cambia.

## Documentación

Al acabar cada fase:

**Fase 1, agent-sandbox:**
- `agents_wiki/agent-sandbox/contrato.md`:
  - las opciones nuevas de `run` y sus campos en `request.json`;
  - los campos nuevos de `result.json`: `structured_output`, `permission_denials`, `agent_duration_ms`,
    `result_subtype`, `is_error`, `subagents` del propio Claude, `git_commit_end` y `commits`;
  - una sección `exec`, con su carpeta de salida, su `result.json` y sus códigos.
- `agents_wiki/agent-sandbox/comportamiento.md`: `--git rw`, `--no-ask`, el modo `--no-user-config` y `exec`.
- `agents_wiki/agent-sandbox/implementacion/`:
  - `vm.md`: montajes de `--git rw`, `--skills`, `--mount` y `--no-user-config`;
  - `claude.md`: `--json-schema` y `--no-ask`;
  - `preguntas.md` y `opencode-preguntas.md`: `--no-ask`;
  - una página nueva `exec.md`, enlazada en `TEMA.md`;
  - `pruebas.md`: los tests nuevos.
- `agents_wiki/agent-sandbox/ADR.md`, ADR nuevos:

  > ## ADR-17 · `--git rw` deja que el agente haga commits; por defecto el git sigue siendo de solo lectura
  >
  > **Contexto:** ADR-02 monta `.git` en solo lectura para que quien llama decida qué se commitea. La Software
  > Factory trabaja con agentes que hacen commits en la rama del issue, y quiere seguir así al pasar a
  > agent-sandbox.
  > **Decisión:** `run --git rw` monta con escritura el `.git` del proyecto (y, en un worktree, su git común). Sin
  > la opción todo sigue como en ADR-02. Con ella, `result.json` da `git_commit_end` y `commits` (los hechos desde
  > `git_commit`). La VM sigue sin credenciales, así que el agente no puede hacer push.
  > **Alternativas descartadas:**
  > - *Que quien llama aplique `changes.patch` y haga los commits*: obligaba a cambiar el modelo de los agentes de
  >   la Software Factory.
  > **Consecuencias:** con `--git rw` el agente puede cambiar de rama o reescribir la historia. Quien llama lo
  > comprueba con `commits` y la ascendencia del commit final.

  > ## ADR-18 · `exec` ejecuta una orden en una VM limpia, en un módulo aparte de `run`
  >
  > **Contexto:** hace falta ejecutar una orden que no es un agente (la verificación de un proyecto) con el mismo
  > aislamiento que un agente. `Execution` está atada al agente: foto, conversación, transcript y `changes.patch`.
  > **Decisión:** `exec` reutiliza la creación y el borrado de la VM, el registro, `busy`, `status.json` y las
  > señales, pero tiene su propio módulo, sin foto ni transcript. La salida va a `exec.log` y el `result.json` usa
  > los mismos estados y códigos que `run`.
  > **Alternativas descartadas:**
  > - *Generalizar `Execution` con un tipo*: llenaba de ramas un flujo que ya distingue Claude de OpenCode.
  > - *Que un agente lance la orden*: gasta tokens y no es determinista.
  > **Consecuencias:** `status`, `stop` y `list` valen igual para `exec`.

  > ## ADR-19 · `--skills` y `--no-user-config` dan una VM sin nada de la persona
  >
  > **Contexto:** agent-sandbox monta siempre los skills, los agentes y el `CLAUDE.md` de la persona. Un programa
  > como la Software Factory quiere que el agente vea solo sus propios skills.
  > **Decisión:** `--no-user-config` no monta `~/.claude/{skills,agents}`, ni los enlaces de `.claude/` del
  > proyecto, ni añade el `CLAUDE.md` de la persona. `--skills DIR` (repetible) monta en solo lectura, como
  > `~/.claude/skills` de la VM, una carpeta que agent-sandbox compone con las entradas de cada `DIR`.
  > **Alternativas descartadas:**
  > - *Montar cada carpeta en otra ruta y decírselo a Claude*: depende de opciones de Claude no comprobadas.
  > **Consecuencias:** con `--skills` y sin `--no-user-config` es un error de uso, porque no se pueden montar dos
  > fuentes en `~/.claude/skills`.

  > ## ADR-20 · `--no-ask` contesta a toda pregunta que el agente decida él
  >
  > **Contexto:** ADR-03 deja preguntar al agente. Un programa que lo lanza sin nadie delante no quiere preguntas,
  > y sin terminal ni `--answerer` la ejecución se queda esperando hasta el timeout.
  > **Decisión:** con `--no-ask` toda pregunta se rechaza al momento con el mismo texto que una pregunta vencida
  > («decide tú») y no se apunta en `questions`.
  > **Alternativas descartadas:**
  > - *`--wait 1`*: funciona, pero cuenta cada pregunta y suma tiempo de espera.

**Fase 2, github:**
- `agents_wiki/github/github-issue.md`: `permission`, `comment-editors`, `whoami`, `status --skip-closed`, los
  campos nuevos de `view --comments`, y quitar de «Lo que no hace» lo que ya hace.
- `agents_wiki/github/github-kanban.md`: `ensure`, el issue status en `items`, y la nota de lo no comprobado contra
  la API real.
- `agents_wiki/github/arquitectura.md`: la tabla de códigos con el 6, el HTTP en los mensajes y las reglas de
  `ghc_call`.
- `agents_wiki/github/pruebas.md`: las cabeceras del `gh` falso y los tests nuevos.
- `agents_wiki/github/ADR.md`, ADR nuevos:

  > ## ADR-07 · El corte por exceso de peticiones sale con 6 y todo error de la API dice su HTTP
  >
  > **Contexto:** el corte por exceso de peticiones salía con 1, como un 500 o un 422. Quien reintenta necesita
  > saber cuándo esperar al reset y cuándo un error no se arregla reintentando.
  > **Decisión:** código 6 para el corte (primario o secundario), con `rate limit; reset=<epoch>` en stderr. El
  > reset sale de `gh api rate_limit`, que no gasta cuota; en un corte secundario, `retry-after=60`. Los errores de
  > la API llevan `(HTTP nnn)` en el mensaje.
  > **Alternativas descartadas:**
  > - *Seguir con 1 y dejar el dato solo en stderr*: obligaba a quien llama a leer el texto del error.
  > **Consecuencias:** cambia el contrato: quien trataba el corte como 1 tiene que mirar el 6.

  > ## ADR-08 · `ensure` deja un kanban como se pide y se puede repetir
  >
  > **Contexto:** asegurar un tablero (buscarlo o crearlo, enlazarlo, sus columnas y su vista) costaba de 5 a 8
  > llamadas, y la vista Kanban no se podía crear en un proyecto que ya existía.
  > **Decisión:** `github-kanban.sh ensure`:
  > - busca el proyecto por título sin distinguir mayúsculas; si hay varios, desempata por el que está enlazado
  >   al repositorio, y si sigue habiendo varios sale con 2;
  > - si no existe, lo crea, y lo enlaza;
  > - deja las columnas pedidas, en su orden y con su color, conservando los `id`;
  > - las columnas que sobran se borran si no tienen tarjetas y, si tienen, se quedan al final;
  > - crea la vista si falta.
  >
  > Solo escribe lo que cambia.
  > **Alternativas descartadas:**
  > - *Que quien llama lo componga*: muchas llamadas, y no había forma de crear la vista.
  > **Consecuencias:** una columna sobrante con tarjetas no se pierde nunca; quien quiera borrarla usa
  > `column delete`.

**Fase 3, git-manager:**
- Carpeta nueva `agents_wiki/git-manager/`, siguiendo la de `github/`:
  - `git-manager.md`: los subcomandos, sus pasos y su JSON;
  - `arquitectura.md`: `lib/`, los códigos de salida, el token y el entorno de git;
  - `pruebas.md`;
  - `ADR.md`, con estos ADR:

  > ## ADR-01 · git-manager es una pieza genérica solo de git
  >
  > **Contexto:** los skills `do-git-*` y la Software Factory hacen las mismas operaciones de git con las ramas de
  > issue: crearlas, traerles la rama de desarrollo, el squash, el push sin forzar y el borrado. Los skills las
  > tienen escritas en texto y la SF en Go.
  > **Decisión:** `git-manager.sh` hace esas operaciones con git y nada más. No sabe de GitHub ni de GitLab (los
  > issues los crean y cierran quienes lo llaman) ni de sus llamadores. Está en bash, para que funcione con Git Bash
  > en Windows.
  > **Alternativas descartadas:**
  > - *Ponerlo en `github/`*: vale igual para GitLab.
  > - *Python*: casi todo es llamar a git, y bash ya es requisito en Windows.

  > ## ADR-02 · git-manager nunca fuerza y deja los conflictos a medias para quien llama
  >
  > **Contexto:** resolver un conflicto necesita criterio: los skills lo hacen con un subagente y la SF con su
  > agente `fusionar`.
  > **Decisión:** `update` deja el merge a medias en el worktree y sale con 10 y la lista de ficheros. Quien llama
  > edita los ficheros y lanza `update --continue`, que comprueba que no quedan bloques de conflicto y hace el
  > commit y el push, o `update --abort`. Nunca hay `--force`, `+refspec` ni rebase de ramas publicadas.
  > **Consecuencias:** git-manager no decide nada que pueda acabar en un conflicto.

  > ## ADR-03 · `close` exige la rama base dentro del issue y hace el squash en un worktree temporal
  >
  > **Contexto:** los skills hacían el squash en la carpeta principal, con stash, `reset --hard` y un rebase si el
  > push fallaba. La SF comprobaba después que el squash era igual que el issue.
  > **Decisión:**
  > - `close` sale con 11 si la rama base no está dentro del issue, así que el squash no puede dar conflictos y su
  >   árbol es el del issue.
  > - El squash se hace en un worktree temporal sobre `origin/<base>` y se sube sin forzar.
  > - Si lo rechazan, sale con 12, y quien llama lanza `update` y repite.
  > - `close` se puede repetir: si el squash ya está en origin, solo termina la limpieza.
  >
  > **Alternativas descartadas:**
  > - *Reintentar dentro de `close`*: `update` puede dar conflictos, y eso lo resuelve quien llama.
  > **Consecuencias:** la carpeta principal no se toca, salvo para avanzar la rama base si está en ella y limpia.

  > ## ADR-04 · El token va por `GIT_CONFIG_*`, nunca en `.git/config` ni en la URL
  >
  > **Decisión:** con `--token` o `GIT_MANAGER_TOKEN`, cada llamada a git recibe la cabecera de autorización para
  > el host de `origin` por `GIT_CONFIG_COUNT/KEY/VALUE`. Sin token, se usan las credenciales de git de la persona.
  > **Alternativas descartadas:**
  > - *Un credential helper*: lo dejaría escrito en la configuración.

  > ## ADR-05 · El slug de la rama lo da quien llama
  >
  > **Decisión:** `start N SLUG` crea `issue_N_SLUG` y solo comprueba que el slug es `[a-z0-9_]+`.
  > **Alternativas descartadas:**
  > - *Sacarlo del título*: quitar artículos y preposiciones necesita una lista de palabras que no se puede fijar
  >   bien en bash; el skill ya lo hace con criterio.

  > ## ADR-06 · El instalador enlaza siempre git-manager.sh
  >
  > **Decisión:** como `github/` (su ADR-06): también con `--solo-global` y desde `post-merge`, sin `--con-*` ni
  > entrada en `agents.config.json`. En Windows, solo el enlace para Git Bash.
  > **Consecuencias:** los skills `do-git-*` lo pueden dar por instalado.

- `agents_wiki/index.md`: una sección `## git-manager` con sus páginas y la carpeta en el párrafo inicial.

**Fase 4, skills:**
- `agents_wiki/git-manager/ADR.md` y `agents_wiki/github/arquitectura.md`: actualizar donde digan qué usan los
  skills `do-git-*`.
- Fuera de la wiki, los ficheros del kit van como tareas en sus fases.

## Dudas pendientes

- **Se comprueba al aplicar la fase 1** (es su primera tarea), con una llamada real barata:
  - si el evento `result` de stream-json trae `structured_output` cuando se lanza Claude con `--json-schema`;
  - si un prompt `/<skill> <fichero>` se expande igual en modo SDK que con `-p`.
  
  Si `structured_output` no llega, se para la fase y se replantea `--json-schema`.
- **`do-git-issue-create` con `start`:** `start` crea el worktree desde `origin/<base>` sin tocar la carpeta
  principal, así que el stash y el `pull --ff-only` del skill dejan de hacer falta. La fase 4 propone quitarlos y
  mantener la comprobación de que se está en la carpeta principal, pero eso no se ha preguntado. Confirmarlo antes
  de aplicar la fase 4.
- **La cabecera del token con GitLab:** con GitHub se usa `Basic base64(x-access-token:<token>)`. No se ha
  comprobado qué usuario acepta GitLab con un token personal. La fase 3 usa `oauth2:<token>` para los hosts
  `gitlab` y lo deja apuntado como no comprobado.

## Descartado

**agent-sandbox:**
- *`changes.patch` y que la SF haga los commits*: se prefirió `--git rw`, para no cambiar el modelo de los agentes
  de la SF.
- *`--deny-host`, `--allow-host` o un modo de red restringido*: nunca se restringe ningún host.
- *`--template`*: la SF usará la plantilla de agent-sandbox.
- *Lanzar la red de seguridad con `run` y un prompt*: gasta tokens y no es determinista.

**github/:**
- *Seguir saliendo con 1 en el corte por exceso de peticiones y dejar el dato en stderr*: frágil para quien llama.
- *Que la SF componga el tablero con las órdenes que ya hay*: de 5 a 8 llamadas, y sin forma de crear la vista.
- *`list --with-body` y no reescribir una etiqueta con el mismo color*: la SF puede pasar sin ellos.
- *`branch exists` en `github/`*: va en `git-manager.sh`, que vale también para GitLab.

**git-manager.sh:**
- *Ramas `issue-N` o un esquema configurable*: se quedan las de los skills.
- *Python*: se prefirió bash.
- *Solo las credenciales de git, sin token*: la SF necesita pasarlo.
- *Sacar el slug del título dentro de la orden*: lo da quien llama.
- *Que `close` reintente solo*: reintenta quien llama.
- *Instalarlo solo con `--con-git-manager`*: los skills lo necesitan en todas las máquinas.
- *Tres proyectos de planes separados*: un plan con cuatro fases.

**Otras piezas que no se sacan de la SF:**
- *El protocolo de preguntas en comentarios de issues*: no tiene otro uso en el kit, y es asíncrono (horas), así
  que no encaja con el `--answerer` de agent-sandbox.
- *El informe de telemetría*: cuenta vueltas y fases, que son de la SF. Si algún día hace falta fuera, sería un
  `agent-sandbox report`.
- *`proc`, `lock`, `logging`, `secret` y los reintentos*: son herramientas internas de Go; fuera de Go se
  resuelven con `timeout`, `flock` y poco más.

## Fuera de alcance

- Refactorizar la Software Factory para usar estas órdenes: va en el plan siguiente. Ahí se deciden también:
  - quitar su lista `red` y la plantilla del Brain;
  - dónde vive su clon y sus worktrees;
  - cómo cambian sus skills del Brain (`entrada.json` en una ruta del host montada con `--mount`).
- `do-git-commit`: no cambia.
- Distinguir en agent-sandbox «sbx no responde» de «el sandbox falla» (hoy los dos son `infra_error`).
- Reutilizar una VM entre ejecuciones de agent-sandbox.
- Soporte de GitLab en `github/`.
