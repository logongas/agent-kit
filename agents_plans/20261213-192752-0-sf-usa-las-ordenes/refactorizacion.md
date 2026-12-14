---
description: Plan de alto nivel para que la Software Factory deje su código Go de sbx, GitHub y git y pase a usar agent-sandbox.sh, github-issue.sh, github-kanban.sh y git-manager.sh, en cuatro bloques (probar las órdenes, GitHub, git y sandbox, limpieza y e2e), con el contexto para el plan de tareas que lo detallará.
sources:
  - resource: ../20261213-143217-0-piezas-para-la-software-factory/tareas.md
---

# La Software Factory usa las órdenes del kit

Qué hay que quitar de la Software Factory (SF) y cómo pasa a usar las órdenes del kit, y cómo se comprueba que todo
sigue funcionando. Es un plan de **alto nivel**: las tareas con check irán en un plan hijo (`tareas.md`, en esta misma
carpeta), que tiene que leer este entero antes de nada.

## Intención

La SF es un Engine en Go de unas 13.900 líneas de código y 21.700 de tests. Está bien partido en paquetes, pero ha
quedado como un «monolito modular»: tiene escrito a medida para ella el manejo de sbx, el cliente de GitHub y el git de
las ramas. En los últimos planes se sacaron esas piezas a órdenes genéricas e independientes del kit:

- `agent-sandbox.sh`: un agente o una orden en una VM de sbx;
- `github-issue.sh` y `github-kanban.sh`: GitHub;
- `git-manager.sh`: el git de las ramas de issue.

Se ampliaron con lo que necesitaba la SF (plan de [piezas](../20261213-143217-0-piezas-para-la-software-factory/tareas.md),
ya aplicado), pero la SF no se tocó.

Ahora se quiere que la SF **borre ese código y llame a las órdenes**. Así queda más modular y con menos código ad hoc,
y se queda solo con lo suyo: el bucle y la máquina de estados, el tablero en términos de la fábrica, las fases del
Brain, las rondas de preguntas en los issues y la telemetría. Al acabar, la SF:

- no lanza nunca `sbx`, `docker`, `gh` ni la API de GitHub;
- solo lanza `git` para leer;
- funciona igual de cara a la persona: probado con sus tests y con pruebas reales contra GitHub, sbx y Claude.

**La SF aún está en desarrollo y nadie la usa.** Cualquier cambio incompatible (config, carpetas, nombres de ramas,
comportamiento) está permitido: no hace falta migrar nada ni mantener compatibilidad. Ante la duda de «¿se puede
cambiar cómo funciona X?», la respuesta es sí.

## Contexto

### Cómo debe actuar el plan de tareas

- **Leer la cadena entera**: este plan y el de piezas (sus fases `tareas-001` a `tareas-004` dicen lo que se hizo de
  verdad y sus desviaciones). Respetar sus Decisiones, lo Descartado y lo Fuera de alcance.
- **Analizar el código antes de escribir cada fase**, con subagentes `Explore`: el Engine en `software-factory/engine`,
  su wiki en `agents_wiki/software-factory/` (empezar por `comun/arquitectura.md` y `comun/compilar-y-probar.md`) y la
  interfaz real de cada orden (`--help`, su `README.md` y su wiki en `agents_wiki/{agent-sandbox,github,git-manager}/`).
- **Las fases son los cuatro bloques de abajo, en ese orden.** Si un bloque sale muy grande, se puede partir en varias
  fases, pero sin cambiar el orden. Cada fase deja la SF compilando y con `go test ./...` y `golangci-lint run` en
  verde (desde `software-factory/`, con `source ~/.profile` antes).
- **Si a una orden le falta algo**, se amplía la orden si tiene sentido fuera de la SF (con sus tests, su README y su
  wiki, sin que sepa nada de la SF). Si solo vale para la SF, se resuelve en la SF o se rehace el flujo para no
  necesitarlo. Nunca se vuelve a llamar a sbx, gh o la API de GitHub desde Go.
- **Preguntar** las decisiones nuevas que salgan al detallar, sin suponer, teniendo en cuenta que romper la
  compatibilidad de la SF no es un problema.

### Cómo es hoy la SF

Lo cuenta su wiki (`agents_wiki/software-factory/`) y `software-factory/README.md` y `DETALLES.md`. En resumen:

- **Capas** (los imports solo van hacia abajo, y lo vigila `internal/arquitectura`): primitivas (`proc`, `lock`,
  `logging`, `secret`) → integraciones (`sbx`, `github`, `git`) → protocolos (`agent`, `agentrunner`, `brain`,
  `claude`, `comment`, `config`, `telemetry`) → managers (`sandboxes`, `issues`, `workspace`, `infra`) → `factory` →
  `cmd/software-factory`. `factory` no importa las integraciones: los managers le reexportan tipos y errores.
- **Interfaces y dobles**:
  - `sbx.Client`, unos 24 métodos, envuelto por `sandboxes.Sandboxes`;
  - `github.Client`, 20 métodos, que usa `issues.Manager`;
  - `git.Repo`, unos 25 métodos, que usa `workspace.Manager`;
  - los dobles, en `internal/fakes`: `fakes.GitHub` (en memoria, con fallos inyectables) y `fakes.Sandboxes` (git real
    sobre carpetas, con `AgentFunc` para simular al agente). Casi todos los tests de `factory` (9.200 líneas) dependen
    de ellos.
- **Agentes**:
  - Un sandbox de sbx de larga vida por issue, creado con `--clone` del clon propio, con la red limitada a la lista
    `red` de la config y GitHub siempre bloqueado.
  - Claude se lanza con `claude -p "/<skill> ~/factory/entrada.json" ... --json-schema` (`protocolos/claude`).
  - Los skills del Brain y `entrada.json` se copian al home del sandbox con un tar (`protocolos/brain/hometar.go`).
  - Los commits se traen del sandbox al clon (`FetchSandbox`) y se comprueban los ficheros que puede tocar cada tipo
    de agente (`forbidden`, `mayChange` en `factory/session.go`).
- **git**:
  - Clon propio en `<carpeta_trabajo>/clon`, con solo la rama de desarrollo local y ramas `issue-N` trabajadas con
    HEAD desacoplado.
  - La rama de desarrollo se trae con un merge dentro del sandbox (`factory/devbranch.go`, `StartMerge`), con
    `merge-tree` antes para ver si habrá conflictos. Si los hay, el agente `fusionar` los resuelve.
  - El cierre (`factory/finish.go`) hace el squash con la telemetría dentro, la red de seguridad y el push sin forzar
    con 3 intentos, y borra la rama.
- **Red de seguridad**: `sh .../do-software-factory-build/proyecto.sh verificar` en un sandbox nuevo y limpio
  (`safetyNet`, `runNet`).
- **Plantilla**: el Brain `java-angular` trae su `plantilla/Dockerfile`, y el Engine la construye con docker y la carga
  en sbx (`managers/sandboxes/template.go`).
- **Arranque** (`factory/startup.go`):
  - comprueba la máquina: KVM, sbx, docker y git;
  - comprueba el token: clásico, con `repo`, `project` y `workflow`;
  - comprueba el daemon y el secreto `anthropic` de sbx;
  - comprueba que `do-software-factory-build` está en `origin/<rama>`;
  - asegura el tablero, la etiqueta y la plantilla.
- **Errores y reintentos**: `managers/infra` clasifica los errores (`ErrUnavailable`, `RateLimitError`,
  `PushRefusedError`...) y reintenta con backoff.
- **Pruebas**:
  - `go test ./...`;
  - etiquetas `integration` (`SF_IT_SBX=1`, sbx real), `skills` (Claude real) y `e2e` (`SF_E2E_CONFIG`: GitHub real en
    `integraciones/github/e2e_test.go` y el Engine completo en `cmd/software-factory/e2e_test.go`, con dos sesiones
    reales de Claude, hasta 90 minutos).
- **Publicación**: `.github/workflows/release.yml` con goreleaser al poner una etiqueta `v*`. El instalador baja el
  binario y deja el lanzador `software-factory/bin/software-factory`, que pregunta la config, incluida `red`.

### Cómo son hoy las órdenes

Todas con `--json` y códigos de salida documentados en su wiki.

- **`agent-sandbox.sh`** (Python 3.10, solo Linux x86_64):
  - `run` crea una VM por ejecución y monta el proyecto **en vivo**, en la misma ruta. Vale con un worktree. Opciones:
    - `--git rw`: commits en el `.git`; `result.json` da `git_commit_end` y `commits`;
    - `--no-user-config` y `--skills DIR`;
    - `--mount DIR` (solo lectura);
    - `--json-schema`: `structured_output` puede llegar `null` aunque el estado sea `completed`, así que quien llama lo
      comprueba;
    - `--no-ask`.
  - `exec -- ORDEN` corre en una VM limpia.
  - Códigos 0 a 7: `busy` (6) es por carpeta de proyecto y `quota_exhausted`, 7.
  - `setup` comprueba la máquina, el login de Claude y el secreto `github`, y construye la plantilla
    `agent-sandbox:latest`, que trae todo lo de la plantilla del Brain y más.
- **`github-issue.sh` / `github-kanban.sh`** (bash con `gh api`):
  - Comandos que la SF va a usar: `permission`, `comment-editors`, `whoami` (con los scopes), `status --skip-closed`,
    `view --comments` (con `node_id` y `url`), `items` (con `issue_status`) y `ensure` (tablero con columnas, colores
    y vista).
  - Código 6 para el corte por exceso de peticiones, con el reset en stderr.
  - El token va por `--token`, `GH_TOKEN` o `GITHUB_TOKEN`.
- **`git-manager.sh`** (bash):
  - `start N SLUG [--carpeta]`, `status N [--desde] [--contiene]`, `update N [--continue|--abort]`, `push N`,
    `close N -m MSG [--fichero] [--verificar]` y `remove N`.
  - Códigos 10 a 16: conflicto, base fuera, `origin` movido, verificación fallida...
  - El token va por `--token` o `GIT_MANAGER_TOKEN`.
  - Ramas `issue_N_slug`; el slug lo da quien llama.
  - No tiene «¿existe la rama?», que la SF usa hoy (`BranchExists`).

**Sin probar contra el mundo real:**
- `github/tests/e2e.sh` no se ha lanzado nunca y no cubre `status`, `permission`, `comment-editors`, `whoami` ni la
  creación de la vista;
- los tests de integración de agent-sandbox no cubren `exec`, `--git rw`, `--no-user-config`, `--skills`, `--mount`,
  `--no-ask` ni `--json-schema`;
- git-manager no se ha probado contra GitHub real.

## Cuerpo: lo que cambia, en cuatro bloques

### 1. Probar de verdad las órdenes

Antes de que la SF dependa de ellas, se prueba contra GitHub, sbx y Claude reales lo que solo tiene tests con dobles, y
se arregla en la orden lo que falle:

- el e2e de `github/`, ampliado a lo que no cubre;
- la integración de agent-sandbox con las opciones nuevas;
- git-manager contra un repositorio de pruebas de GitHub: `start`, `update` con conflicto, `close --verificar` con
  `agent-sandbox exec` y `remove`.

La SF no se toca en este bloque.

### 2. GitHub

- `managers/issues` pasa a usar un adaptador fino que lanza `github-issue.sh` y `github-kanban.sh`, con una interfaz
  Go recortada a lo que dan las órdenes.
- Se borra `integraciones/github` (go-github, githubv4, transporte y rate limit).
- `fakes.GitHub` se adapta a la interfaz nueva.
- `managers/infra` clasifica por código de salida: el 6 espera al reset, el 3 es «no existe», el 4 es autenticación,
  y el resto se clasifica por el código y el HTTP del mensaje.
- El arranque comprueba el token con `whoami` y el tablero con `ensure`.

### 3. git y sandbox, juntos

Van juntos porque la VM monta el worktree del issue: cambiar uno sin el otro obliga a código intermedio que se tira.

- **git**:
  - El clon sigue en `<carpeta_trabajo>/clon`, ahora como la carpeta principal de git-manager.
  - Cada issue tiene su worktree dentro de la carpeta de trabajo (`start --carpeta`), con rama `issue_N_slug`.
  - Todo lo que escribe pasa por `git-manager.sh`: `start`, `update`, `push`, `close` y `remove`.
  - La SF solo lanza `git` para leer (diff, show, ls-tree...): ficheros tocados por cada agente, `do-software-factory-build`
    en `origin/<rama>`, carpeta de planes del issue.
  - Se borran `integraciones/git` y lo que escribe de `managers/workspace`: el HEAD desacoplado, el squash, el push y
    `merge-tree`.
- **Agentes**:
  - Cada agente es un `agent-sandbox.sh run --git rw` sobre el worktree del issue, con estas opciones:
    - `--no-user-config` y `--skills` con los skills del Brain;
    - `--mount` de la carpeta con `entrada.json`;
    - `--json-schema` y `--no-ask`.
  - La SF lee `result.json`: `structured_output`, `commits`, consumo y tiempos para la telemetría.
  - Sigue comprobando los ficheros tocados y que no se ha reescrito la historia (`commits` y la ascendencia).
  - Se borran:
    - `integraciones/sbx` y casi todo `managers/sandboxes`;
    - `protocolos/claude` y `agentrunner`, si ya no hacen falta;
    - el tar al home;
    - `FetchSandbox`, porque los commits ya están en el worktree.
- **Traer la rama de desarrollo**:
  - `git-manager.sh update N`.
  - Si sale con 10, el agente `fusionar` resuelve el merge a medias en el worktree (una VM con `--git rw`) y luego va
    `update --continue` o `--abort`.
  - Se borran `mergeInBox`, `StartMerge` y compañía.
- **Cierre**:
  - `git-manager.sh close N -m ... --fichero <telemetría> --verificar 'agent-sandbox.sh exec --project "$GIT_MANAGER_WORKTREE" -- sh .../proyecto.sh verificar'`.
  - Si sale con 12, `update` y se repite. Si sale con 13, la verificación ha fallado.
  - Se borran `safetyNet` y `runNet`.
- **Los dobles**:
  - `fakes.Sandboxes` se rehace sobre la interfaz nueva de «lanzar un agente» y «ejecutar una orden».
  - Hay un doble o git real para la interfaz recortada de git-manager.
  - Los tests de `factory` se adaptan.
- **Los skills del Brain** pasan a leer `entrada.json` de la ruta montada.

### 4. Limpieza y prueba completa

- Se quitan:
  - de la config, la entrada `red`;
  - del lanzador, sus preguntas;
  - del Brain, la plantilla (`brain/java-angular/plantilla/`) y la construcción de la plantilla en el Engine;
  - las comprobaciones de la máquina y de sbx. En su lugar, la SF exige que `agent-sandbox.sh setup` esté hecho y
    que existan las cuatro órdenes, y si no, dice qué falta.
- El instalador: `--con-factory` (y la SF ya instalada) instala también agent-sandbox. github y git-manager ya van
  siempre.
- Se actualizan:
  - `software-factory/README.md` y `DETALLES.md`, `SOFTWARE-FACTORY.md` y `INSTALACION.md`;
  - `AGENTS.md` de la raíz (la línea de la Software Factory y la de agent-sandbox);
  - la wiki `agents_wiki/software-factory/`: se borran las páginas de las integraciones que desaparecen, se rehacen
    las de managers y factory, y se añaden ADR;
  - el test de capas de `internal/arquitectura`.
- Prueba final:
  - `go test ./...` y lint;
  - los tests de las cuatro órdenes;
  - el e2e completo del Engine (`cmd/software-factory/e2e_test.go`, adaptado), con sesiones reales de Claude y un
    repositorio de pruebas de GitHub.

## Decisiones

- **Proyecto de planes nuevo**, con el de piezas en `sources`. El plan de tareas irá en esta misma carpeta.
- **El Engine sigue en Go.** Se borra código y se cambia por llamadas a las órdenes. Reescribirlo tiraría el bucle y
  los tests que ya funcionan.
- **Adaptadores finos detrás de interfaces Go recortadas**: lanzan la orden con `proc` y leen su `--json` y su código.
  Así los dobles y los tests de `factory` se adaptan en lugar de rehacerse. **Candidata a ADR**
  (`agents_wiki/software-factory/comun/ADR.md` o el que corresponda): la SF no habla con sbx, gh ni la API de GitHub,
  solo con las órdenes del kit.
- **git**: un clon en `<carpeta_trabajo>/clon` y worktrees por issue dentro de la carpeta de trabajo, con ramas
  `issue_N_slug` (dejan de existir las `issue-N`). Todo lo que escribe va por git-manager; la SF puede lanzar git
  solo para leer. **Candidata a ADR**.
- **Una VM por cada vez que se lanza un agente** (`agent-sandbox run --git rw` sobre el worktree), en lugar de un
  sandbox por issue. **Candidata a ADR**.
- **Traer la rama de desarrollo**: `git-manager update` en el host. El agente `fusionar` resuelve los conflictos en
  una VM y luego va `update --continue` o `--abort`.
- **Red de seguridad**: `git-manager close --verificar` con `agent-sandbox exec`. Verifica el squash exacto en una VM
  limpia antes de subirlo. **Candidata a ADR**.
- **Se quitan la lista `red` y el bloqueo de GitHub.** La protección es que la VM no lleva token ni credenciales.
  **Candidata a ADR**.
- **Se quita la plantilla del Brain**: se usa `agent-sandbox:latest`. La SF no comprueba la máquina: exige
  `agent-sandbox.sh setup`.
- **`--con-factory` instala también agent-sandbox.** **Candidata a ADR** (en la wiki del instalador o de la SF; cambia
  lo que dice `AGENTS.md` de que agent-sandbox solo se instala con `--con-agent-sandbox`).
- **Si a una orden le falta algo**, se amplía la orden si es genérico. Si no, se resuelve en la SF.
- **Cuatro bloques, en este orden**: probar las órdenes, GitHub, git y sandbox juntos, limpieza con el e2e.
- **Se prueba**: unitarios y lint en cada fase, y pruebas reales de cada orden (bloque 1) y del Engine completo
  (bloque 4).
- **Compatibilidad**: no se mantiene. La SF no la usa nadie.

## Dudas pendientes

Se resuelven al hacer el plan de tareas, analizando el código y preguntando:

- Qué hacer con lo que usa hoy `BranchExists`: un subcomando nuevo en git-manager, `status` o rehacer el flujo.
- Cómo encaja el «conflicto resuelto por la persona» de `respond.go` con `git-manager status --desde --contiene` y
  `update --continue`.
- Qué queda de `protocolos/claude`, `agentrunner` y `managers/sandboxes` (nombres de VM, limpieza al arrancar, `busy`).
- Si los skills del Brain necesitan algo más que leer `entrada.json` de otra ruta. Por ejemplo, los esquemas, que
  hoy van en el tar.
- Qué repositorio de pruebas de GitHub y qué config (`SF_E2E_CONFIG`) se usan en las pruebas reales.
- Concurrencia: con `--git rw` dos worktrees escriben en el mismo `.git` y `busy` no lo impide. Ver si la SF lanza
  agentes de varios issues a la vez.

## Descartado

- *Reescribir el Engine en Python*: tiraría el bucle y unas 22.000 líneas de tests que funcionan.
- *Llamar a las órdenes sin interfaces ni dobles*: obligaba a rehacer casi todos los tests de `factory`.
- *Worktrees junto al clon, en el sitio por defecto de git-manager*: se prefiere todo lo de una factoría dentro de su
  carpeta de trabajo.
- *Restricción de red en agent-sandbox*: ya descartada en el plan de piezas.
- *Hacer el merge de la rama de desarrollo dentro de la VM*: mantenía código de git propio de la SF.
- *Que la SF verifique el worktree con `exec` antes de `close`*: verifica el issue, no el squash ya fusionado con la
  base.
- *Que el instalador no cambie y la SF solo avise si falta agent-sandbox*.
- *Que las órdenes no se toquen más*: lo genérico que falte se añade a la orden.
- *Separar git y sandbox en bloques distintos*: obligaba a un paso intermedio con sbx clonando el worktree.
- *Llevar también la lectura de git a git-manager*: metería en él cosas que solo usa la SF.

## Fuera de alcance

- Lo que el plan de piezas dejó en la SF: el protocolo de preguntas en issues, la telemetría, el Brain, el bucle y las
  primitivas Go (`proc`, `lock`, `logging`, `secret`, los reintentos).
- Las tareas con check: van en el plan de tareas.
- GitLab en la SF.
- Distinguir en agent-sandbox «sbx no responde» de «el sandbox falla», y reutilizar VMs entre ejecuciones.
