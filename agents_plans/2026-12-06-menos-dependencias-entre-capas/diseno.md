---
description: Quitar del Engine las dependencias que se saltan una capa sin necesidad - factory deja de importar integraciones con alias en los managers, workspace y sandboxes dejan de importar proc, secret y github, y claude pasa a ser una implementación de una interfaz neutra AgentRunner en Protocolos.
---

# Menos dependencias entre capas del Engine

Reducir las dependencias de código que se saltan una o varias capas en `/software-factory/engine/internal/`,
sin cambiar lo que hace el Engine: `factory` no importa ninguna integración, `workspace` y
`sandboxes` no importan lo que solo usan para pasarlo, y `claude` deja de ser una integración y
pasa a ser una de las implementaciones de un `Runner` de agentes que no depende del programa.

## Intención

**El problema.** Tras organizar el Engine en cinco capas no estrictas
(`/agents_plans/2026-12-06-capas-del-engine/diseno.md`), el diagrama de
[`capas.svg`](/agents_wiki/software-factory/comun/assets/capas.svg) con los imports exactos de cada paquete
muestra 43 imports de producción entre paquetes, y 21 se saltan una o más capas. La regla no
estricta lo permite, pero así la capa no explica gran cosa: casi cualquier paquete puede importar casi
cualquier cosa de debajo. Lo que más enreda:

- `factory` importa las cuatro integraciones (`git`, `github`, `sbx`, `claude`) aunque existen los
  managers para que no las vea. Las usa casi solo por sus tipos (`github.Issue`, `sbx.Exit`,
  `git.Commit`…), que ya salen en las firmas de los managers.
- `workspace` importa `proc` y `secret` solo para pasárselos a `git.Open` y `git.Clone`, y `github` solo
  para un uso de `github.Repo.SameURL`. `sandboxes` importa `github` solo para `Prefix(repo github.Repo)`.
- `claude` está en Integraciones, pero no lanza nada: solo monta los argumentos de `claude -p` y lee su
  salida. Y está atado al programa: si mañana el agente se ejecuta con OpenCode, `factory` y `telemetry`
  tendrían que cambiar.

**Lo que se quiere.** Que las flechas que quedan y se saltan capa sean las que tienen una razón (un
manager y su herramienta, `infra` y los errores de las tres, `factory` y los protocolos), que la regla de
la capa de arriba se pueda escribir en una línea y vigilarla (`factory` no importa integraciones), y que el
programa que ejecuta al agente se pueda cambiar sin tocar `factory`.

## Contexto

Lo averiguado, con ficheros de `/software-factory/engine/internal/` (producción, sin `_test.go`).

**Las 21 flechas que se saltan capa y qué se hace con cada una**

| Flechas | Qué usan | Qué se hace |
|---|---|---|
| `factory`→`github` | `Issue`, `Card`, `Comment`, `Account`, `CloseReason`, `CloseCompleted`, `CloseNotPlanned`, `ErrUnauthorized`, `ErrAmbiguousBoard` | Alias en `issues` |
| `factory`→`sbx` | `Exit`, `GitState` | Alias en `sandboxes` |
| `factory`→`git` | `Commit`, `Author` (startup.go:154), `ErrEmptySquash` (finish.go:204) | Alias en `workspace` |
| `factory`→`claude` | `Session`, `Args`, `ParseOutput` | Interfaz neutra en Protocolos (ver «Cuerpo») |
| `workspace`→`proc`, `secret` | `proc.Runner` y `secret.Secret`, solo para pasarlos a `git.Open` (clone.go:129) y `git.Clone` (clone.go:143) | `git.Runner` y `git.Token` como alias en `git` |
| `workspace`→`github` | `github.Repo`, solo en `Repo.SameURL(u)` (clone.go:154) | `sameURL` privada en `workspace`, sin `Config.Repo` |
| `sandboxes`→`github` | `github.Repo`, solo en `Prefix(repo)` (names.go:32), que hace `config.Slug(repo)` | `Prefix(slug string)` |
| `factory`→`agent`, `brain`, `comment`, `config`, `telemetry` | Funciones reales (`Decode`, `Schema`, `Strip`, `IsFactory`, unas 9 de `telemetry`…) y 17 tipos `*Data` | Se quedan: `factory` es su consumidor natural y ningún manager los posee |
| `workspace`→`git`, `issues`→`github`, `sandboxes`→`sbx` | Llamadas a sus clientes | Se quedan: cada manager es el dueño de su herramienta |
| `infra`→`git`, `github`, `sbx` | Solo tipos de error, para clasificarlos | Se quedan: es la función de `infra` |
| `sandboxes`→`lock` | `Shared`, `Exclusive`, `Release` y `lock.Dir`, usados de verdad | Se queda: es una primitiva |
| `config`→`secret`, `config`→`git`, `config`→`github` | Campos `Token`, `GitAuthor` y `Repo` de `Config` | Se quedan (ver «Fuera de alcance») |

**Alias, ya con sus límites.** Un alias de tipo (`type Issue = github.Issue`) esconde el nombre del paquete
pero el tipo es idéntico: si `github.Issue` cambia de campos, `factory` lo nota igual. Aíslan los imports, no
la forma de los datos. Por lo mismo las pruebas compilan sin cambios.

**Dónde usa `factory` esos símbolos** (en `factory/*.go`): `github.Issue` en pick.go y turn.go; `github.Card` en cleanup.go, pick.go y turn.go;
`github.Comment` en session.go y respond.go; `github.Account` en startup.go:120; `sbx.Exit` en finish.go y
session.go (7 usos, ~12 accesos a `Code`, `TimedOut`, `Elapsed`); `sbx.GitState` en session.go:578;
`git.Commit` en session.go, respond.go (7 usos). `git.ErrRejected` no se usa en código de `factory`, solo
en comentarios.

**`claude` hoy** (`integraciones/claude/`): `args.go` (`Args`), `session.go` (`Session`, `Usage`,
`ModelUsage`, `ErrNoResult`, `ParseOutput`, `Session.QuotaExhausted`), `doc.go` ("No lanza la orden"),
pruebas y `testdata/`. Lo importan en producción `protocolos/telemetry/build.go:6` (solo `claude.Session`) y
`factory/session.go:17`; en pruebas `telemetry/build_test.go`, `agent/claude_test.go` y
`factory/session_test.go`. `agent` y `claude` no tienen relación: `agent` es el contrato de contenido (qué
se pide y qué se contesta) y no cambia.

**Cómo lo vigilan hoy depguard y la prueba de arquitectura**: `/software-factory/.golangci.yml` tiene una
regla por capa más `protocolos` (`agent`, `comment`, `telemetry` y `brain` no importan git, github, sbx, proc
ni managers) y `config` (excepción para `git` y `github`); `arquitectura_test.go` tiene la tabla `layers`
(paquete → capa) y comprueba que `factory` no importe `proc` ni `lock` ni use `github.New`, `github.Client`,
`sbx.New` ni `sbx.Client` (`factoryDenied`, `factoryTools`).

## Cuerpo

### 1. La regla

`factory` (sin sus pruebas) **no importa ningún paquete de `integraciones/`**. Todo lo demás sigue igual:
`factory` puede importar protocolos y managers, los managers sus herramientas y cualquier capa las primitivas.
Las pruebas siguen pudiendo importar integraciones (hoy usan 125 `sbx.Exit` y errores de las herramientas para
montar los casos; con alias los tipos son los mismos y no hay que tocarlas).

Se vigila en:

- **depguard**: regla nueva `factory` con `files: ["**/engine/internal/factory/**", "!$test"]` que prohíbe
  `github.com/logongas/agent-kit/software-factory/engine/internal/integraciones`.
- **`arquitectura_test.go`**: `checkFactory` pasa a prohibir cualquier import de `internal/integraciones/` en
  la producción de `factory`, además de `proc` y `lock`; `checkFactoryTools` y `factoryTools` sobran (si no se
  importa `github` ni `sbx`, no se puede usar `New` ni `Client`) y se quitan. Los casos negativos de la prueba
  se actualizan.

### 2. Alias en los managers (para que `factory` no importe `integraciones`)

Un fichero `types.go` en cada manager, con el comentario «para quien no importa la herramienta»:

| Manager | Alias y reexportaciones |
|---|---|
| `issues` | `type Issue = github.Issue`, `Card`, `Comment`, `Account`, `CloseReason`; `const CloseCompleted = github.CloseCompleted`, `CloseNotPlanned`; `var ErrUnauthorized = github.ErrUnauthorized`, `ErrAmbiguousBoard` |
| `sandboxes` | `type Exit = sbx.Exit`, `GitState` |
| `workspace` | `type Commit = git.Commit`, `Author`; `var ErrEmptySquash = git.ErrEmptySquash` |

`factory` pasa a usar `issues.Issue`, `sandboxes.Exit`, `workspace.Commit`… en lugar de los de la herramienta,
sin cambiar el comportamiento. Un `errors.Is` sobre un alias de error funciona igual (es la misma variable).

### 3. Lo de `workspace` y `sandboxes`

- **`git.Runner` y `git.Token`**: `type Runner = proc.Runner` y `type Token = secret.Secret` en
  `integraciones/git`, que ya importa las dos primitivas; `git.Open` y `git.Clone` los usan en sus firmas.
  `workspace` los usa en `manager.go` (`run`, `New(run, …)`, `Config.Token`) y deja de importar `proc` y
  `secret`. `cmd` sigue pasando un `proc.Runner` y un `secret.Secret`: son tipos idénticos.
- **`sameURL`**: función privada en `workspace/clone.go`, `sameURL(a, b string) bool`, con la misma
  normalización que `github.Repo.SameURL` (sin mayúsculas y sin `.git` final). `checkOrigin` compara contra
  `Config.URL` (en producción es `cfg.Repo.URL()`, así que equivale). Se quita `Config.Repo` y su asignación en
  `cmd/software-factory/main.go:178` y en `factory/env_test.go:60`. La prueba `TestRepoSameURL`
  (`integraciones/github/repository_test.go:17-35`) se copia como prueba de `sameURL`; si `Repo.SameURL` queda
  sin usos en producción, se borra con su prueba.
- **`Prefix(slug string)`**: en `sandboxes/names.go:32`, que ya importa `protocolos/config` para `SlugHashLen` y
  `Sanitize`. Los que llaman hacen `sandboxes.Prefix(config.Slug(cfg.Repo))`: `cmd/main.go:169` y `:170`,
  `factory/finish.go:92`, `factory/turn.go:190`, `fakes/sandboxes.go:72` y las pruebas (`factory/cleanup_test.go:464`,
  `clone_test.go:391`, `sandboxes/manager_test.go`, `integration_test.go`, `names_test.go`). `factory` ya
  importa `config` (loop.go:17).

### 4. El `Runner` de agentes

Dos paquetes nuevos en `protocolos/`, y `integraciones/claude` desaparece:

```
protocolos/agentrunner/   La interfaz y lo que devuelve, sin saber con qué programa se ejecuta
    Runner        interfaz: Command(skill, inputPath, model string, schema []byte) []string
                            Parse(stdout []byte) (Session, error)
    Session       Result, Structured, IsError, ID, Usage, Models, CostUSD, Turns, DurationMs, DurationAPIMs,
                  y lo opcional que solo da el programa: Subtype, PermissionDenials, Subagents (vacíos o nil
                  si no lo da); más Status: ok, cuota agotada o error
    Usage, ModelUsage, ErrNoResult
protocolos/claude/        La implementación para claude -p
    Runner        Command = lo de claude.Args (incluida --dangerously-skip-permissions), Parse = ParseOutput,
                  que calcula Status; lo de api_error y el texto "You've hit your…" se queda aquí
```

- `Session.QuotaExhausted()` desaparece: lo que decía lo calcula la implementación y queda en `Status`. `factory`
  compara `Status` en vez de `Subtype == "success"` (`sessionResult`, session.go:322-340), y la telemetría sigue
  volcando `Subtype`, `PermissionDenials`, `Subagents` y `Models` como hoy: el formato de las líneas
  (`formato-telemetria.md`) no cambia.
- `telemetry.SessionLine` pasa a recibir `agentrunner.Session` y deja de importar `claude`.
- `factory/session.go` (`launch`, `readOutput`) usa un `agentrunner.Runner` en lugar de `claude.Args` y
  `claude.ParseOutput`; `cmd` crea la implementación de `claude` y se la da a `factory`.
- Se mueven con el paquete sus pruebas y `testdata/`; `agent/claude_test.go` importa `protocolos/claude` (mismo
  nivel, y solo en pruebas); `telemetry/build_test.go` y `factory/session_test.go` usan `agentrunner.Session`.
- Dependencias nuevas: `claude`→`agentrunner`, `telemetry`→`agentrunner` (en lugar de →`claude`) y
  `factory`→`agentrunner` (en lugar de →`claude`).

### 5. La prueba de arquitectura y depguard con los paquetes nuevos

- `layers` en `arquitectura_test.go`: quitar `integraciones/claude` y añadir `protocolos/agentrunner` y
  `protocolos/claude` en la capa 3.
- Regla `protocolos` de depguard: añadir `agentrunner` y `claude` a los `files` (no importan `git`, `github`, `sbx`,
  `proc` ni managers).
- El comentario de la regla `config` y el de depguard sobre telemetría (que antes importaba una integración) se
  ajustan.

### 6. Orden de trabajo y qué queda

Cada paso deja el Engine compilando y las pruebas en verde:

1. `git.Runner`, `git.Token` y la limpieza de `workspace` (`proc`, `secret`, `github`).
2. `sandboxes.Prefix(slug)` y sus llamadas.
3. Alias en los managers y cambiar `factory` a usarlos.
4. `agentrunner` + `protocolos/claude`, y mover lo que usa `factory` y `telemetry`.
5. La regla nueva en depguard y en la prueba de arquitectura.
6. La wiki y el diagrama (ver «Documentación»).

**Resultado esperado**: de los 43 imports se quitan 8 (`factory`→`git`, `github`, `sbx`, `claude`;
`workspace`→`proc`, `secret`, `github`; `sandboxes`→`github`) y entran 2 (`factory`→`agentrunner` y
`claude`→`agentrunner`), así que quedan unos 37, y `telemetry`→`claude` pasa a `telemetry`→`agentrunner`. Los
imports que se saltan capa y quedan son los de la tabla de «Contexto» con «Se quedan».

## Decisiones

Todas las tomó o confirmó el usuario.

| Decisión | Por qué | ¿Candidata a ADR? |
|---|---|---|
| Entran las 8 flechas, no solo las de `factory`, ni «solo documentar» | Son las que no tienen razón de diseño | — |
| La regla es «`factory` no importa integraciones»; lo demás como está | Es lo que cumple el código tras los alias; capas estrictas con lista de excepciones es más rígido | Sí: `comun/ADR.md` |
| Las pruebas de `factory` siguen pudiendo importar integraciones | Usan 125 `sbx.Exit`; con alias los tipos son los mismos y no hay que reescribirlas | Parte del ADR anterior |
| Alias en los managers (no tipos propios) | Poco código; tipos propios obligarían a reescribir muchos accesos y pruebas. Límite: aíslan los imports, no la forma de los datos | Parte del ADR anterior |
| `claude` pasa a Protocolos como implementación de una interfaz neutra `AgentRunner`, no una integración | No lanza nada y está atado a un programa que puede cambiar (OpenCode) | Sí: ADR nuevo en `comun/ADR.md` |
| El paquete neutro se llama `protocolos/agentrunner`, y la implementación `protocolos/claude` | Nombre de la propuesta del usuario; `revive:package-naming` lo acepta | Parte del ADR anterior |
| `Session` neutra conserva `Subtype`, `PermissionDenials` y `Subagents` como opcionales y gana `Status` | El formato de la telemetría no cambia; `factory` mira un estado neutro | Parte del ADR anterior |
| `workspace`: función privada `sameURL` y se quita `Config.Repo` | Solo se usa para una comparación; son 2 líneas | No |
| `sandboxes.Prefix(slug string)` | `names.go` ya importa `config`; el tipo de config arrastra `github.Repo` | No |
| `git.Runner` y `git.Token` como alias en `git` | `workspace` solo los pasa a `git.Open` y `git.Clone` | No |
| Las flechas de `factory` a `agent`, `brain`, `comment`, `config` y `telemetry`, y las de `infra`, `sandboxes`→`lock` y cada manager a su herramienta se quedan | Tienen razón de diseño (ver tabla de «Contexto») | No |

## Documentación

Páginas de `/agents_wiki/software-factory/` por actualizar al aplicar el plan:

- `comun/arquitectura.md`: el diagrama; la tabla de capas (Integraciones sin `claude`, Protocolos con
  `agentrunner` y `claude`); «La regla de imports» (ya no dice que `factory` coge tipos y errores de
  integraciones: dice que no las importa y que los alias de los managers lo permiten); «Cómo se cumple y se
  vigila» (regla nueva de depguard, la prueba de arquitectura sin `factoryTools`).
- `comun/assets/capas.py` y `capas.svg`: mover `claude` a Protocolos, añadir `agentrunner`, y los imports que
  cambian en `DEPS`; se regenera con `python3 capas.py > capas.svg`. Los textos del rótulo de `factory` («de
  github, sbx y git solo tipos y errores…») se quitan.
- `comun/ADR.md`: ADR-06 y ADR-07 nuevos (abajo). ADR-05 conserva su texto, que sigue valiendo para las capas, pero
  su «Consecuencias» sobre lo que `factory` puede usar de las integraciones queda superado por el ADR-06; se anota
  «ver ADR-06» en esa línea.
- `integraciones/claude/` pasa a `protocolos/claude/` (`claude.md` y `ADR.md`, con sus tres ADR sin cambiar de número),
  más una página nueva `protocolos/agentrunner/agentrunner.md` y su `ADR.md` (ADR-01: la interfaz es de 2
  métodos; ADR-02: `Session` conserva lo opcional y gana `Status`).
- Páginas que nombran `claude.Session`, `claude.ParseOutput` o `integraciones/claude` y hay que revisar: `index.md`
  (raíz de la wiki), `factory/bucle/ADR.md`, `protocolos/agent/agent.md`, `protocolos/brain/skills-de-la-fabrica.md`,
  `protocolos/telemetry/ADR.md` y `protocolos/telemetry/telemetry.md`.
- Páginas que nombran `sandboxes.Prefix`, `SameURL` o `Prefix(`: `factory/bucle/fakes.md`,
  `managers/sandboxes/ADR.md` y `protocolos/config/configuracion.md`.
- Páginas de los managers y de `git` (`managers/issues/`, `managers/workspace/`, `managers/sandboxes/`,
  `integraciones/git/`): una línea sobre los alias de `types.go` y sobre `git.Runner` y `git.Token`.
- `comun/compilar-y-probar.md`: la prueba de arquitectura (sección «La prueba de arquitectura») ya no comprueba
  `github.New`/`sbx.New`, comprueba que `factory` no importe integraciones.

Texto propuesto de los ADR nuevos (formato del ADR-05):

```
## ADR-06 · factory no importa integraciones; los managers reexportan lo que necesita

**Contexto:** factory importaba git, github, sbx y claude por sus tipos y errores (github.Issue, sbx.Exit,
git.Commit…), que ya salían en las firmas de los managers, así que los managers escondían las llamadas pero
no los nombres.
**Decisión:** factory (sin sus pruebas) no importa ningún paquete de integraciones. Los managers declaran alias
(issues, sandboxes, workspace) para los tipos, constantes y errores que factory usa, y la regla la vigilan depguard
y la prueba de arquitectura. Las pruebas pueden seguir importando integraciones.
**Alternativas descartadas:** tipos propios en cada manager (aísla la forma de los datos pero obliga a reescribir
muchos accesos y pruebas); capas estrictas (cada una solo importa la de al lado): obligaría a una lista larga de
excepciones; dejarlo como estaba y solo documentarlo.
**Consecuencias:** un alias esconde el nombre del paquete pero el tipo es el mismo: si una integración cambia la
forma de un tipo, factory lo nota. Un tipo nuevo de una integración que factory necesite lleva su alias en el manager
que habla con esa herramienta.

## ADR-07 · El agente se ejecuta con un Runner neutro y claude es su implementación, en Protocolos

**Contexto:** claude estaba en Integraciones pero no lanza nada (monta los argumentos de claude -p y lee su salida),
y factory y telemetry dependían de sus tipos y funciones.
**Decisión:** protocolos/agentrunner define la interfaz Runner (Command, Parse) y los tipos neutros Session, Usage,
ModelUsage y ErrNoResult; protocolos/claude es su implementación. factory usa solo agentrunner y cmd crea la
implementación. Session conserva como opcionales los campos propios de claude (Subtype, PermissionDenials,
Subagents) y tiene un Status neutro.
**Alternativas descartadas:** dejar claude en Integraciones con una excepción para telemetry; fusionarlo en
protocolos/agent (mezcla el contrato del agente con una implementación); quitar de Session lo propio de claude
(cambia el formato de la telemetría).
**Consecuencias:** cambiar de programa (por ejemplo OpenCode) es añadir otro paquete junto a claude que implemente
Runner y cambiar lo que crea cmd. La cuota agotada la calcula cada implementación en Status.
```

## Dudas pendientes

- **Cómo recibe `factory` el `Runner`**: como un campo de `factory.Options` (o de `factory.Managers`, que ya
  agrupa lo que crea `cmd`). Propuesta: un campo en `Options`, porque no es un manager. Se decide al aplicar.
- **`brain.Spec.Skill`** (`session.go:230` usa `spec.Skill`): hoy es el nombre del skill de `claude` (`/skill
  input`). OpenCode llama de otra forma a lo mismo; qué hace `Command` con eso queda para cuando exista una
  segunda implementación.
- **El nombre de los valores de `Status`** (`ok`, `cuota agotada`, `error` son los de la decisión; el nombre exacto
  de las constantes en Go).
- **Si `github.Repo.SameURL` queda sin usos en producción** tras mover la comparación: borrarlo con su prueba o
  dejarlo. Se mira al aplicar.

## Descartado

- **Tipos propios en cada manager en lugar de alias**: aísla de verdad la forma de los datos, pero obliga a
  reescribir muchos accesos y las pruebas (125 usos de `sbx.Exit` solo en las de `factory`).
- **Capas estrictas con lista de excepciones** (cada capa solo importa la de al lado): más rígida y con una lista
  larga de excepciones (`factory`→protocolos, `infra`→integraciones, primitivas desde cualquiera).
- **Dejarlo como estaba y solo documentar** el diagrama.
- **Fusionar `claude` en `protocolos/agent`**: mezcla el contrato del agente (qué se pide y qué contesta) con el
  programa concreto que lo ejecuta.
- **Dejar `claude` en Integraciones con una excepción para `telemetry`**: no lanza nada y está atado a un programa.
- **Quitar de `Session` lo propio de `claude`**: cambiaría las líneas de telemetría (`formato-telemetria.md`).
- **`Prefix` recibiendo un método `cfg.Slug()` de `config.Config`**: las pruebas que construyen un `github.Repo`
  suelto tendrían que armar un `Config`.
- **`git.SameURL` en `integraciones/git`**: dos formas de normalizar una URL junto con `github.Repo.SameURL`.
- **`protocolos/runner` como nombre**: se confunde con `proc.Runner`.

## Fuera de alcance

- **Partir `workspace`** (unas 790 líneas; `IssueFolder`, `CheckMerge` y `CheckConflict` dependen de `brain` y
  `comment`): se anota para otro plan.
- **Los imports de `protocolos/config`** (`git.Author`, `github.Repo`, `secret.Secret`): son tipos de texto sin I/O,
  los usan también `workspace`, `issues`, `sandboxes` y `factory`, y las integraciones no pueden importar protocolos
  para mover los tipos hacia arriba. Se queda la excepción de depguard, que se nombra bien en la wiki.
- **Las flechas de `factory` a `agent`, `brain`, `comment`, `config` y `telemetry`**, las de `infra` a las tres
  herramientas y `sandboxes`→`lock`.
- **Escribir una segunda implementación del `Runner`** (OpenCode): el plan solo deja la interfaz lista.
- **Cambiar el formato de la telemetría** o las líneas de `formato-telemetria.md`.
