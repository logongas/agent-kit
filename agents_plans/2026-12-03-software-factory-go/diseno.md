---
type: plan
title: Arquitectura en Go del Engine y estructura del Brain de la Software Factory
description: Paquetes, tipos, interfaces, flujo de control, errores, concurrencia, pruebas y estructura de carpetas del Engine en Go y del Brain embebido.
sources:
  - resource: especificacion.md
---

# Arquitectura en Go del Engine y estructura del Brain

Cómo se programa en Go el Engine (`software-factory`) que describe `especificacion.md` y cómo se organiza y se embebe la carpeta del Brain (`brain/java-angular/`). Fija paquetes, tipos, interfaces, flujo de control, errores, concurrencia y pruebas para que el código salga pequeño, idiomático y fácil de mantener.

## Intención

La de `especificacion.md`: portar la fábrica de bash a un Engine en Go, un Brain embebido por tipo de proyecto y un proyecto que no sabe nada de la fábrica.

Lo propio de este diseño: la versión en bash funciona, pero se rompió por su estructura (scripts que se llaman entre sí, estado repartido, errores que paran todo). La reescritura solo sale a cuenta si el código en Go se entiende y se cambia sin miedo. Por eso aquí manda la arquitectura:

- **Legible**: un humano encuentra en qué fichero se decide cada transición de la sección 6 de la especificación, y entiende qué ofrece cada paquete leyendo un solo fichero corto: su interfaz.
- **Sin "AI slop"**: no hay capas, factorías ni paquetes que no se ganen su sitio. Las reglas son verificables y casi todas las comprueba el linter.
- **Testeable**: las decisiones son funciones puras con pruebas de tabla. Los bordes (GitHub, sandbox) tienen fakes en memoria, y git es real en un tmpdir.

## Contexto

### Lo que hay hoy

- `agent-kit/software-factory/` está vacía. El repositorio es `https://github.com/logongas/agent-kit`, y de ahí sale el módulo `github.com/logongas/agent-kit/software-factory`.
- Versión en bash de referencia (para el comportamiento, no para copiar su estructura): `/home/logongas/Documentos/desarrollo/bucle-ralph/prueba-bucle-ralph/factory/`. Las consultas GraphQL de bajo coste están en `util/kanban.sh` (`project_query` y `item ls` con `fieldValueByName`). `setIssueStatus` y `planningStatuses` están en `util/github.sh`. Lo aprendido de sbx está en la cabecera de `util/sandbox.sh`, los textos de hoy en `factory.sh` (`texto_*`) y la telemetría y sus tablas en `formatos.md` («Telemetría»).
- En la máquina hay git 2.43.0 (tiene `merge-tree --write-tree`), Docker 29.10.1, sbx v0.55.0 y, tras `source ~/.profile`, Go 1.27.4 y golangci-lint 2.15.0 (sin cargar `~/.profile` no están en el `PATH`).

### sbx (v0.55.0, ayuda local `sbx <orden> --help`)

- `sbx policy deny network --sandbox <nombre> <host>` existe. Las reglas de distinto alcance conviven («a global allow and a sandbox-scoped deny can coexist, and the deny rule takes precedence»). **Se puede denegar GitHub por sandbox**, como recoge la especificación (8.2): el aviso alternativo solo se da si falla al implementarlo. En el mismo alcance no se puede añadir la regla contraria a una que ya existe: primero se quita con `sbx policy rm network --id`.
- `sbx exec` devuelve el código de la orden. **125 si sbx no ha podido lanzarla** (por ejemplo, el sandbox no existe) y 127 si falta la orden. Tiene `-i` para mantener stdin abierto (necesario para pasar un tar por la entrada estándar), `-w`, `-e` y `-u`.
- `sbx cp SANDBOX:/ruta` copia carpetas. Aun así se prefiere tar por `exec -i`, porque en una sola orden borra los skills viejos y extrae los nuevos.
- `sbx ls --json` da el nombre y los `workspaces` de cada sandbox. Es también la orden con la que se mira si sbx funciona cuando falla crear el sandbox de un issue (especificación 6.9). `--no-input` es global: lo que necesitaría una respuesta falla con la orden que habría que lanzar.

### Claude Code

- `claude -p ... --output-format json --json-schema '<esquema en línea>'` devuelve el resultado validado en el campo **`structured_output`** del objeto de resultado, como dice la especificación (4.4); `result` trae ese mismo JSON como texto. Si no hay salida válida (sin `--json-schema`, `error_max_turns`), el campo no está. Un esquema inválido es un error antes de empezar. Fuente: https://code.claude.com/docs/en/headless. **Comprobado** con Claude Code 2.1.336 (tarea 07).
- `--json-schema` **no acepta** `"$schema"` del draft 2020-12 (claude sale con 1 antes de empezar) ni `allOf`/`anyOf`/`oneOf` en la raíz del esquema (la API lo rechaza con un 400). Sí aplica `if/then`, `not`, `pattern`, `const` y `minItems`: valida y el modelo reintenta hasta cumplir; un `required` que se le pide omitir lo rellena. Una rama `then` o `not` con `minItems` o `pattern` sin su `"type"` hace que Claude Code escriba avisos (`strictTypes`) en stderr. Comprobado con Claude Code 2.1.336 (tarea 07).
- **Cuota agotada** (sacada del esquema y del código de Claude Code 2.1.336, sin poder provocarla; tarea 07): el objeto de resultado lleva `is_error` true, `subtype` `success`, `api_error_status` 429, `api_error` `usage_limit_reached` y `result` «You've hit your <límite> · resets <hora>». `api_error` es un campo interno de Claude Code, así que el texto de `result` es el respaldo. Se aísla en una sola función, `agent.Session.QuotaExhausted()`.

### Bibliotecas

- **go-github** (REST): la versión mayor más alta publicada es la v93 (https://pkg.go.dev/github.com/google/go-github/v93/github). Se usa la última al implementar. `Issue.IssueDependenciesSummary.BlockedBy` existe (`github/issues.go`). *A comprobar*: que expone `status` del issue; si no, se lee en la consulta GraphQL del tablero.
- **shurcooL/githubv4** (GraphQL): consultas como structs con etiquetas `graphql:"..."`. No expone las cabeceras de la respuesta, así que el cupo se lee en un `http.RoundTripper` propio. Las entradas de mutaciones que no traiga generadas (por ejemplo `SetIssueStatusInput`) se pueden declarar en el paquete propio con el mismo nombre de tipo, porque githubv4 saca el tipo GraphQL del nombre del tipo Go (*a comprobar*).
- **santhosh-tekuri/jsonschema/v6** (v6.0.3, junio de 2026): `NewCompiler`, `AddResource`, `Compile`, `Schema.Validate(any)`. Admite draft 2020-12.
- **go:embed**: no sube con `..` ni sigue enlaces simbólicos. Sin el prefijo `all:` deja fuera los ficheros que empiezan por `.` o `_`. `embed.FS` no guarda los permisos (todo es 0444), así que los `.sh` se marcan ejecutables al hacer el tar.
- **os/exec**: `SysProcAttr{Setpgid: true}` (grupo propio) y `syscall.Kill(-pgid, sig)` para matar el grupo entero. `cmd.Stdin == nil` es `/dev/null`: nunca la terminal.
- **testing/synctest** (estable desde Go 1.25): reloj falso en las pruebas de esperas y timeouts, sin interfaz de reloj en el código.
- **log/slog**: un `Handler` propio para el formato de línea de la especificación (9.2).

### Sin comprobar todavía (se comprueba al implementar)

El límite de longitud de los nombres de sbx, si go-github devuelve el issue status por REST, si githubv4 acepta tipos de entrada declarados fuera, y si el tablero y todo lo de GitHub funcionan igual con repositorios y proyectos de organización.

## Cuerpo

### 1. Principios de diseño (reglas verificables)

**Se aplican:**

1. **Cada paquete con comportamiento se usa a través de su interfaz** (sección 5, decisión 7). La interfaz la define el **paquete que la implementa**, en el fichero `<paquete>.go`, que solo contiene la interfaz (o las interfaces) con un comentario por método: es lo que lee un humano para saber qué ofrece el paquete sin leer la implementación. La implementación es un tipo **sin exportar** (`git.Repo` lo implementa `repo`), con la comprobación `var _ Repo = (*repo)(nil)`, y los constructores devuelven la interfaz. Sin prefijo `I` ni sufijo `Interface`. Los structs de datos, los errores tipados y las funciones puras no llevan interfaz.
2. **Paquetes por lo que hacen, no por capa técnica.** Nada de `utils`, `helpers`, `common`, `models`, `services`, `managers`, `types` (linter `revive:var-naming` y revisión). Un paquete tiene una responsabilidad que cabe en una línea.
3. **El dominio no importa infraestructura.** `agent`, `comment`, `telemetry`, `brain` y `config` no importan `proc`, `git`, `github`, `sandbox` ni `os/exec`. Lo comprueba `depguard`.
4. **Los tipos de las bibliotecas no salen de su paquete**: go-github y githubv4 solo en `internal/github`, `os/exec` solo en `internal/proc` (`depguard`).
5. **Errores**: se envuelven con `%w` y contexto en español en minúscula (`fmt.Errorf("subir issue-%d: %w", n, err)`). Se clasifican con `errors.As` (sección 7). Sin `panic` (`forbidigo`), sin `log.Fatal` fuera de `main`, sin errores ignorados (`errcheck`).
6. **`context.Context` como primer parámetro** de toda función que haga E/S o espere (`contextcheck`, `noctx`).
7. **Comentarios**: solo el porqué y lo aprendido a golpes (124/137, SIGTTIN, el daemon de sbx...). Cada paquete tiene su `doc.go` o comentario de paquete. Un comentario que repite el código se borra en la revisión.
8. **Funciones cortas**: `funlen` (80 líneas / 50 sentencias) y `gocognit` (20). Los pasos largos de la vuelta se parten en métodos con nombre del paso de la especificación.
9. **Sin estado global**: ni variables de paquete mutables ni `init()`. Las dependencias se pasan en el constructor (también las plantillas de los comentarios: `comment.New` devuelve un `comment.Texts` que `main` crea y pasa a `factory`). **Las instancias se crean a mano en `main`** (decisión 7): `main` llama a los constructores y pasa cada dependencia, como interfaz, al constructor que la necesita. Ningún paquete crea las dependencias de otro, salvo `factory`, que abre el clon (`git.Open`/`git.Clone`) cuando ya conoce el autor por defecto, con el `proc.Runner` que le pasa `main`. Sin contenedor de inyección.
10. **Sin goroutines en la lógica**: el bucle es secuencial (un issue por vuelta). Solo `proc` usa goroutines (copiar tuberías, matar al vencer el plazo).
11. **Identificadores en inglés** (decisión 3), con el glosario del README: Round = ronda, Turn = vuelta, Phase = fase, Column = columna, SafetyNet = red de seguridad, Doubt = duda, Answer = respuesta, Board = tablero. Comentarios del código, log y textos de GitHub en español; los nombres JSON siguen en español porque son el contrato.
12. **La historia no se reescribe nunca** (decisión 22): todo push es de avance rápido y ninguna orden git del Engine fuerza nada: ni `-f` ni ninguna opción que empiece por `--force` en ningún subcomando, ni `+` en un refspec escrito por el Engine, ni `branch -D`, ni `switch -C`. Las refs de seguimiento `origin/*` del clon se dejan con el refspec por defecto de git: solo reflejan GitHub tal como está, no publican nada. Lo que se trae de un sandbox no se guarda en ninguna ref (`FetchSandbox` usa `--refmap=` y lee `FETCH_HEAD`). Si algo solo saldría forzando, se descarta ese trabajo y el proceso sigue coherente: **perder código es aceptable; romper la coherencia, no**. Una prueba de `git` (sección 13) recorre las órdenes que lanza `Repo` y falla si alguna lleva una de esas opciones o si `FetchSandbox` no lleva `--refmap=`.

**Se rechazan explícitamente:** inyección de dependencias con framework (wire, fx); cobra o viper (bastan `flag` y `encoding/json`); `Manager`, `Service`, `Handler` genéricos; un `Repository` sobre GitHub; interfaz de reloj (se usa `synctest`); fakes de git y de `proc` (se prueban reales); mocks generados (gomock, mockery); testify; patrón `Option func(*T)` para constructores de dos parámetros; una capa `usecase` o `ports/adapters` con carpetas propias.

### 2. Árbol de carpetas

```
software-factory/
├── go.mod                          module github.com/logongas/agent-kit/software-factory
├── go.sum
├── brains.go                       package softwarefactory: //go:embed all:brain → var Brains embed.FS
├── .golangci.yml
├── README.md                       instalar, compilar, configurar, glosario, login de Claude en sbx (orden documentada)
├── brain/
│   └── java-angular/
│       ├── brain.json              manifiesto (especificación 4.2)
│       ├── plantilla/              contexto de construcción de la imagen (solo esto entra en el hash)
│       │   └── Dockerfile
│       ├── skills/                 se copian a ~/.claude/skills/ del sandbox
│       │   ├── do-factory-comun/           SKILL.md, formatos.md, contrato.md
│       │   ├── do-factory-siguiente-fase/  SKILL.md (agente decidir-fase)
│       │   ├── do-factory-decidir/         SKILL.md (interno: razonador-refutador-juez)
│       │   ├── do-factory-fase-planeando/
│       │   ├── do-factory-fase-implementando/
│       │   ├── do-factory-fase-creando-tests/
│       │   ├── do-factory-fase-depurando/
│       │   ├── do-factory-fusionar/
│       │   ├── do-factory-dudas/           solo modo respuestas
│       │   ├── do-factory-cerrar/          solo modo respuestas
│       │   ├── do-factory-planes-desfasados/  SKILL.md y planes-desfasados.sh
│       │   └── k-wiki/                     copia de agent-kit/skills/global (decisión 2)
│       ├── agents/                 se copian a ~/.claude/agents/ (subagentes, si los hay)
│       └── proyecto/               documentación para el proyecto; no se copia al sandbox
│           ├── README.md           el skill do-proyecto y la plantilla de issue (opcional)
│           ├── do-proyecto/        ejemplo: SKILL.md y proyecto.sh para Java + Angular
│           └── ISSUE_TEMPLATE/fabrica.yml
└── engine/
    ├── cmd/software-factory/
    │   └── main.go                 flags, configuración, cerrojo, log, cableado, señales
    └── internal/
        ├── config/                 leer y validar el JSON de la factoría
        ├── logging/                handler de slog con el formato de línea y fichero rotado por día
        ├── proc/                   lanzar órdenes del host: grupo de procesos, límites, stdin cerrado
        ├── lock/                   cerrojos flock en /run/lock
        ├── brain/                  cargar y validar un Brain desde un fs.FS; tar de skills; hash de la plantilla
        ├── agent/                  tipos de agente, entrada.json, resultados tipados, esquemas, salida de claude
        │   └── schemas/            *.v1.json embebidos
        ├── telemetry/              telemetria.jsonl: líneas, lectura, cuenta del tope y de los fallos, bloque de «Cerrado»
        ├── comment/                marcas, rondas y textos de los comentarios (plantillas embebidas)
        │   └── templates/          *.md.tmpl
        ├── git/                    git del host por exec: clon, fetch, merge, squash, push con token
        ├── github/                 REST (go-github) y GraphQL (githubv4): issues, comentarios, tablero, cupo
        ├── sandbox/                sbx y docker: crear, red, ejecutar con límite, copiar, borrar, daemon, plantilla
        └── factory/                el bucle: arranque, vuelta, respuesta, cierre, rondas, fallos, reintentos, limpieza
```

**Embed (decisión 1):** go:embed no puede subir con `..`, así que `engine/` no puede embeber `../brain`. Se resuelve con el `go.mod` en `software-factory/`, la raíz común de `engine/` y `brain/`. Un único fichero Go en la raíz, `brains.go`, declara:

```go
package softwarefactory

import "embed"

// Brains holds every Brain under brain/<tipo>/. A new Brain is a new folder: no code changes.
//
//go:embed all:brain
var Brains embed.FS
```

`main` hace `fs.Sub(softwarefactory.Brains, "brain/"+cfg.Brain)`, y con `--brain <carpeta>` hace `os.DirFS(carpeta)`. Desde ahí todo trabaja sobre un `fs.FS`: el mismo camino para el embebido y el local.

**Compilar e instalar:** `go build ./engine/cmd/software-factory` o `go install github.com/logongas/agent-kit/software-factory/engine/cmd/software-factory@latest`. La versión sale de `debug.ReadBuildInfo()` (`vcs.revision`), sin `-ldflags`.

### 3. Paquetes

| Paquete | Responsabilidad (una línea) | Depende de |
| --- | --- | --- |
| `cmd/software-factory` | Leer flags, cargar configuración, coger el cerrojo, montar el log y las dependencias, lanzar `factory`, salir con el código correcto | todos |
| `config` | Leer, completar por defecto y validar el JSON de una factoría | stdlib |
| `logging` | Escribir el log con el formato de la especificación, rotado por día y sin el token | stdlib |
| `proc` | Lanzar una orden del host en su grupo de procesos, con stdin cerrado, límite de tiempo y muerte del grupo | stdlib |
| `lock` | Cerrojos `flock` exclusivos y compartidos en `/run/lock` | `x/sys/unix` |
| `brain` | Cargar y validar `brain.json`, resolver el skill de cada agente, empaquetar skills y agentes, hash y contexto de la plantilla | `agent`, `x/text`, stdlib |
| `agent` | Tipos de agente, `entrada.json`, resultados tipados con sus esquemas y lectura de la salida de Claude Code | `jsonschema/v6` |
| `telemetry` | Escribir y leer `telemetria.jsonl`, número de vuelta, cuenta del tope y de los fallos, y bloque de «Cerrado» | stdlib |
| `comment` | Marcas de la fábrica y de ronda, limpieza del texto de los agentes y el texto de cada comentario | `agent`, stdlib |
| `git` | Órdenes git sobre el clon del Engine, con el token solo en el entorno de cada orden | `proc`, `config` (`Secret`, `Author`) |
| `github` | Todo lo que se lee y escribe en GitHub, con el cupo y la clasificación de sus errores (pasajeros o no) | go-github, githubv4, `config` (`Repo`, `Secret`) |
| `sandbox` | Sandboxes de sbx de una factoría y la plantilla del Brain | `proc`, `config` (`Repo`) |
| `factory` | El bucle de la especificación (sección 6) y sus decisiones | `config`, `brain`, `agent`, `telemetry`, `comment`, `git`, `lock` (cerrojos del daemon y de la plantilla), `proc` (`Runner`, para `LookPath` y para abrir el clon), `x/sys/unix` (solo `Access`), `github` y `sandbox` (sus interfaces y structs de datos) |

Grafo (sin ciclos; las flechas son «importa»):

```
main ──► factory ──► agent ◄── brain
  │         │  ├───► comment ──► agent
  │         │  ├───► telemetry
  │         │  ├───► config ◄── git, github, sandbox
  │         │  ├───► lock
  │         │  ├───► proc (Runner)
  │         │  ├───► git ──► proc
  │         │  ├───► github (interfaz Client y structs de datos)
  │         │  └───► sandbox (interfaz Sandboxes y structs de datos) ──► proc
  ├──► logging, lock, config, proc, brain, comment, github, sandbox
```

Dominio puro (sin E/S salvo ficheros propios): `agent`, `comment`, `telemetry`, `brain`, `config`. `depguard` prohíbe que importen `proc`, `git`, `github`, `sandbox`, `os/exec`, go-github y githubv4. No hay paquete `domain` (decisión 8): `factory` usa los structs planos de `github`, `git` y `sandbox`.

En cada apartado de abajo, los métodos con receptor sin exportar (`(r *repo)`) son los de la interfaz del paquete (sección 5): la interfaz tiene esos mismos métodos, en `<paquete>.go`.

#### 3.1 `config`

```go
type Config struct {
    Repo        Repo          // de "repositorio": Owner, Name
    Token       Secret
    Brain       string
    DevBranch   string        // "rama"
    Wiki        string
    Plans       string        // "planes"
    Network     []string      // "red"
    Dir         string        // "carpeta_trabajo"
    Wait        time.Duration // "espera_min", 5 min por defecto: sin candidatos y comprobaciones que esperan
    MaxTurns    int           // "tope_vueltas", 30: vueltas buenas desde la última respuesta
    MaxFailures int           // "fallos_max", 3
    Person      string        // vacío: la cuenta del token (lo completa factory al arrancar)
    GitAuthor   *Author       // nil: la cuenta del token
}
type Repo struct{ Owner, Name string }
func (r Repo) String() string // "dueño/nombre"
func (r Repo) Slug() string   // "<dueño>-<repo>-<hash>" saneado, con 6 hexadecimales del SHA-256 de strings.ToLower(String()) (GitHub no distingue mayúsculas en dueño/repo: Owner/Repo y owner/repo son la misma factoría): cerrojo y prefijo de sandboxes
func (r Repo) URL() string    // "https://github.com/<dueño>/<repo>.git": el origin del clon del Engine
func (r Repo) SameURL(u string) bool // u es este repositorio en github.com, sin distinguir mayúsculas y con o sin ".git" (como Slug); ssh u otro servidor, false
type Author struct{ Name, Email string }

// Secret never prints: fmt and slog show "***".
type Secret string
func (Secret) String() string
func (Secret) LogValue() slog.Value
func (s Secret) Reveal() string

func Load(path string) (Config, error)
```

`URL` y `SameURL` están en `config` para que el cerrojo, el prefijo de los sandboxes, el `origin` del clon y la comprobación de que un clon que ya existe es de este repositorio salgan del mismo sitio y con la misma regla de mayúsculas. *Cambiado en la tarea 24 por decisión de la persona.*

Decodifica con `DisallowUnknownFields` (decisión 17: un campo desconocido es error al arrancar), comprueba los obligatorios, que `carpeta_trabajo` sea absoluta y que `repositorio` tenga la forma `dueño/nombre`. El aviso por los permisos distintos de 600 lo da `main` con `os.Stat`: `config` no escribe en el log.

#### 3.2 `logging`

```go
func New(dir string, stdout io.Writer, redact ...string) (*slog.Logger, io.Closer, error)
```

- `dailyFile` (decisión 14): un `io.Writer` sobre `logs/engine.log`. Al primer `Write` de un día nuevo renombra el fichero a `engine-AAAA-MM-DD.log` y abre otro, y borra los de más de 30 días. Sin lumberjack.
- `lineHandler` (implementa `slog.Handler`) escribe `2026-12-03 10:15:02 [issue-12] mensaje clave=valor`. `[factory]` si no hay atributo `issue`, `[issue-N]` si lo hay. El resto de atributos va al final como `clave=valor` (duración, rc, ruta de la sesión).
- El destino pasa por un `strings.Replacer` que cambia el token por `***`: es una segunda barrera, porque el token ya es `config.Secret`.
- `logger.With("issue", n)` da el logger de un issue para toda la vuelta.

#### 3.3 `proc`

```go
type Cmd struct {
    Name   string
    Args   []string
    Dir    string
    Env    []string      // se añade a os.Environ()
    Stdin  io.Reader     // nil: /dev/null, nunca la terminal
    Stdout io.Writer     // nil: se guarda y vuelve en Result
    Stderr io.Writer     // nil: se guarda y vuelve en Result
    Limit  time.Duration // 0: sin límite propio (solo ctx)
    Grace  time.Duration // tras SIGTERM al grupo, SIGKILL al grupo
}
type Result struct {
    ExitCode   int
    Stdout     []byte // solo si Cmd.Stdout es nil
    Stderr     []byte // solo si Cmd.Stderr es nil
    LimitHit   bool   // venció Limit (no ctx)
    Elapsed    time.Duration
}
// Runner, en proc.go: lanzar órdenes del host. Lo usan git, sandbox y factory.
type Runner interface {
    Run(ctx context.Context, c Cmd) (Result, error)
    LookPath(name string) (string, error)
}
type runner struct{}
func New() Runner

type ExitError struct{ Cmd string; Code int; Stderr string } // código ≠ 0
```

- `Setpgid: true`. Al vencer `Limit` o cancelarse `ctx`, manda SIGTERM a `-pgid` y SIGKILL a `-pgid` tras `Grace`. Lo hace a mano, no con `cmd.Cancel`, porque exec solo mataría al proceso padre y no al grupo.
- Al volver `Wait`, manda **siempre** SIGKILL a `-pgid`: nada del grupo sobrevive a `Run`. Lo que tenga que seguir vivo (un daemon) sale del grupo con `setsid`.
- `WaitDelay = max(Grace, 1 s)`, **solo** para dejar de esperar a las tuberías de stdout y stderr que se queda un hijo cuando la orden ya ha salido; no mata a nadie, porque el contexto de exec no se cancela (`context.WithoutCancel`). `exec.ErrWaitDelay` (la orden salió con 0) no es un error. El `Read` de un `Stdin` que no sea nil no puede bloquearse sin fin: `Wait` espera a la copia, y `WaitDelay` no la corta (un lector en memoria vale; un `io.Pipe` sin nadie que escriba, no).
- `exec.CommandContext(context.WithoutCancel(ctx), …)` y no `exec.Command`, que prohíbe `noctx`: la cancelación la sigue haciendo `proc` sobre el grupo. Si `ctx` ya está cancelado, no lanza la orden.
- Errores: si no se puede lanzar, o `ctx` ya estaba cancelado, un error sin `Result`. Si no, todos con `Result` relleno: si se cancela `ctx`, uno que envuelve `ctx.Err()`; si vence `Limit`, uno que lo dice («<orden> pasó el límite de <Limit>»), sea cual sea el código, porque la orden no ha acabado sola (sbx captura SIGTERM y puede salir con 0); si no, un código ≠ 0 se devuelve como `*ExitError`: quien llama decide si es fallo (git `merge-base --is-ancestor` usa el 1 como «no»).
- El SIGKILL final, `WaitDelay`, `CommandContext` y el error de `Limit` se cambiaron al implementar la tarea 04, por decisión de la persona (antes: «`*ExitError` con cualquier código ≠ 0» y «no con `WaitDelay`»).
- Es el único paquete que importa `os/exec`.

#### 3.4 `lock`

```go
// Lock, en lock.go: un cerrojo cogido.
type Lock interface { Release() error }
type lock struct{ f *os.File }
var ErrBusy = errors.New("cerrojo ocupado")
func TryExclusive(path string) (Lock, error)                 // sin espera: ErrBusy
func Exclusive(ctx context.Context, path string) (Lock, error) // espera; LOCK_NB cada segundo para poder cancelar
func Shared(ctx context.Context, path string) (Lock, error)
func (l *lock) Release() error
```

Usa `golang.org/x/sys/unix` (`syscall` está congelado). Rutas, todas construidas en `main` o `factory`:

- `/run/lock/software-factory-<dueño>-<repo>-<hash>.lock`: una factoría por repositorio y máquina. `<dueño>-<repo>-<hash>` es el mismo prefijo saneado de los sandboxes, con 6 hexadecimales del SHA-256 de `dueño/repo` (3.11; especificación 8.1), que da `config.Repo.Slug()`.
- `/run/lock/software-factory-sbx-daemon.lock`: daemon de sbx, compartido o exclusivo.
- `/run/lock/software-factory-plantilla-<brain>.lock`: construir la plantilla.

#### 3.5 `brain`

```go
// Brain, en brain.go: un Brain cargado y válido.
type Brain interface {
    Name() string
    Phases() []string
    VerifyTimeout() time.Duration
    Agent(kind agent.Kind, phase string) Spec
    IsPhase(name string) bool
    WriteHomeTar(w io.Writer, extra map[string][]byte) error
    Template() (fs.FS, string, error)
}
type brain struct {
    name          string
    phases        []string
    agents        map[agent.Kind]Spec
    verifyTimeout time.Duration
    fsys          fs.FS
}
type Spec struct {
    Skill   string
    Model   string
    Timeout time.Duration
}
func Load(fsys fs.FS) (Brain, error)
func (b *brain) Agent(kind agent.Kind, phase string) Spec // resuelve {fase} con Slug
func (b *brain) IsPhase(name string) bool
func (b *brain) WriteHomeTar(w io.Writer, extra map[string][]byte) error
func (b *brain) Template() (fs.FS, string, error)          // contexto de plantilla/ y hash corto
func Slug(s string) string                                  // sin acentos, minúsculas, guiones
```

- `Load` valida:
  - que hay fases y no se repiten;
  - que ninguna fase usa un nombre reservado (Backlog, Pendiente, Humano, Respondido, Hecho, Terminado, Error, Fusionando);
  - que están los cinco tipos de agente, con `skill`, `modelo` y `timeout_s` > 0;
  - que cada skill existe en `skills/<skill>/SKILL.md`, comprobando todas las fases en el caso de `{fase}`;
  - que `plantilla/Dockerfile` existe.

  Un Brain inválido para el arranque.
- `WriteHomeTar` escribe un tar con `.claude/skills/...`, `.claude/agents/...` y los extra (`factory/entrada.json` y `factory/esquemas/<tipo>.v1.json` de todos los tipos, sacados de `agent.Schema`). Pone 0755 a los `.sh` (embed los da como 0444) y 0644 al resto.
- El contexto de construcción de la imagen es solo `plantilla/` (decisión 12): cambiar un skill no reconstruye la imagen, porque los skills se copian en cada sesión. El hash es SHA-256 de las rutas y contenidos de `plantilla/` en orden. Los primeros 12 hexadecimales dan la etiqueta `software-factory-<brain>:<hash>`.
- `Slug` usa `golang.org/x/text/unicode/norm` (descomponer y quitar marcas), de modo que «Creando tests» da `creando-tests`. La misma función sirve para la carpeta del issue (`carpeta_issue`).
- `k-wiki` va **copiado** en `skills/` del Brain (decisión 2). Una prueba (`TestKWikiCopies`) compara cada fichero de la copia, por ruta y contenido, con `agent-kit/skills/global/k-wiki/` y falla si se separan (se salta si el original no está). *Cambiado en la tarea 38 por decisión de la persona*: antes eran dos skills, `k-wiki-read` y `k-wiki-update`.

#### 3.6 `agent`

```go
type Kind string
const (
    DecidePhase    Kind = "decidir-fase"
    Phase          Kind = "fase"
    Merge          Kind = "fusionar"
    AnswersDoubts  Kind = "respuestas-dudas"
    AnswersClose   Kind = "respuestas-cerrar"
)

// Input is ~/factory/entrada.json.
type Input struct {
    Version     int          `json:"version"`
    Kind        Kind         `json:"tipo"`
    Issue       Issue        `json:"issue"`
    Comments    []Comment    `json:"comentarios"`
    State       string       `json:"estado,omitempty"`
    Phases      []string     `json:"fases,omitempty"`
    Phase       string       `json:"fase,omitempty"`
    Reason      string       `json:"motivo,omitempty"`
    Folder      string       `json:"carpeta_issue"`
    DevBranch   string       `json:"rama"`
    IssueBranch string       `json:"rama_issue"`
    Wiki        string       `json:"wiki"`
    Plans       string       `json:"planes"`
    Person      string       `json:"persona,omitempty"`
    Round       *RoundInput  `json:"ronda,omitempty"`
    Dev         *DevInput    `json:"desarrollo,omitempty"`
    Turn        int          `json:"vuelta"`
}
type Issue struct{ Repo string `json:"repositorio"`; Number int `json:"numero"`; Title string `json:"titulo"`; Body string `json:"cuerpo"`; URL string `json:"url"` }
type Comment struct{ Date time.Time `json:"fecha"`; Author string `json:"autor,omitempty"`; Body string `json:"texto"` }
type RoundInput struct{ Kind string `json:"tipo"`; SHA string `json:"sha"`; URL string `json:"url"`; Body string `json:"texto"`; Replies []Comment `json:"posteriores"` }
type DevInput struct{ Commit string `json:"commit"`; Issues []Issue `json:"issues"` }

// Resultados (version 1).
type PhaseDecision struct {
    Version int     `json:"version"`
    Phase   string  `json:"fase"`
    Reason  string  `json:"motivo"`
    Doubts  []Doubt `json:"dudas"`
}
type Doubt struct {
    ID          string   `json:"id"`
    Question    string   `json:"pregunta"`
    Context     string   `json:"contexto"`
    Options     []Option `json:"opciones"`
    Recommended string   `json:"respuesta_recomendada"`
    Discarded   string   `json:"descartado"`
    Open        string   `json:"abierto"`
}
type Option struct{ Text string `json:"texto"`; Recommended bool `json:"recomendada,omitempty"` }

type Report struct {
    Version   int    `json:"version,omitempty"` // 1 en `fase`; no va dentro de `informe` de `fusionar`
    Unit      string `json:"unidad"`
    Done      string `json:"hecho"`
    Remaining string `json:"queda"`
    Compiles  Check  `json:"compila"` // estado: si | no | no_probado
    Tests     Check  `json:"tests"`   // estado: pasan | fallan | no_ejecutados
    Arose     Arose  `json:"ha_surgido"`
}
type Check struct {
    State   string `json:"estado"`
    Command string `json:"orden"`
    Result  string `json:"resultado"`
}
type Arose struct {
    Kind   string `json:"tipo"` // nada | dudas | cambio_plan | nada_que_hacer | fallo_entorno
    Detail string `json:"detalle"`
}

type MergeResult struct {
    Version int      `json:"version"`
    Result  string   `json:"resultado"` // resuelto | cancelado
    Files   []string `json:"ficheros"`
    Reason  string   `json:"motivo"`
    Report  Report   `json:"informe"`
}
type Answer struct {
    Version int    `json:"version"`
    Result  string `json:"resultado"` // Pendiente | Humano | Cerrar
    Comment string `json:"comentario"`
}

// Schema returns the JSON Schema to pass to claude --json-schema for kind.
// For decidir-fase the phase enum is built from phases.
func Schema(kind Kind, phases []string) ([]byte, error)
func Decode[T any](kind Kind, phases []string, raw json.RawMessage) (T, error)

// Session is what claude -p --output-format json returns (last "type":"result" object).
type Session struct {
    Subtype           string
    IsError           bool
    Result            string
    Structured        json.RawMessage // campo structured_output
    Usage             Usage
    Models            map[string]ModelUsage
    CostUSD           *float64
    Turns             *int
    DurationMs        *int64
    DurationAPIMs     *int64
    ID                string
    PermissionDenials *int // nil si la salida no trae permission_denials
    Subagents         *int
}
func ParseOutput(stdout []byte) (Session, error) // objeto suelto o array; ErrNoResult si no hay
func (s Session) QuotaExhausted() bool           // la única función que sabe cómo sale la cuota agotada
```

**Esquemas (decisión 5):**

- Ficheros `schemas/<tipo>.v1.json` embebidos y escritos a mano: son el contrato. El sandbox no ve `engine/`, así que antes de cada sesión `factory` los copia (ya con las fases en el de `decidir-fase`) a `~/factory/esquemas/`, junto a `entrada.json`, y `contrato.md` remite ahí en vez de copiarlos (especificación 4.5). Llevan `"version": {"const": 1}` y `additionalProperties: false`. Se validan con `santhosh-tekuri/jsonschema/v6`. No llevan `"$schema"` ni `allOf`/`anyOf`/`oneOf` en la raíz, porque `--json-schema` no los acepta (Contexto / Claude Code): el draft 2020-12 lo fija el compilador de Go y las reglas entre campos van con `if/then` (en `respuestas-*`, `if/then/else` anidados).
- El de `decidir-fase` es una plantilla en la que el Engine pone el `enum` de `fase` (las fases del Brain más `Humano`, `Terminado` y `Error`). Así Claude Code valida también eso.
- `informe` dentro de `fusionar` usa el mismo `Report` sin `version` (su esquema no la admite); por eso `version` lleva `omitempty`.
- Las reglas entre campos que caben en el esquema van con `if/then` (`dudas` con `minItems: 1` si `fase` es `Humano`; `comentario` vacío si `resultado` es `Cerrar` y empezando por `### ` si no). Las que no caben van en Go dentro de `Decode`: en `decidir-fase` (solo ahí), `motivo` no vacío y de una sola línea. En `respuestas-*`, el esquema fija también el título: con `Humano`, `comentario` empieza por `### Falta algo en tu respuesta`; con `Pendiente`, no (ese título deja la ronda abierta, especificación 6.3). Las que dependen de los commits (`Humano` o `Cerrar` con commits) no son del esquema: las mira `factory` al traer los commits (`discardCommits`, sección 6) y son fallo de esquema igual.

**Versionado:** Engine y Brain se publican juntos en el mismo binario, así que el Engine acepta **solo** la versión vigente. Un cambio incompatible crea `*.v2.json`, sube la `version` del struct y se adapta el Brain en el mismo commit. Con `--brain` local desfasado, lo que no cuadra es fallo de esquema, como dice la especificación.

**Prueba de coherencia:** un ejemplo válido por tipo en `testdata/` pasa el esquema, se decodifica al struct y se vuelve a codificar idéntico. Así se detecta si el struct y el esquema se separan.

#### 3.7 `telemetry`

```go
type Line struct {
    Date          time.Time             `json:"fecha"`
    StartMs       int64                 `json:"inicio_ms"`
    Issue         int                   `json:"issue"`
    Turn          int                   `json:"vuelta"`
    Phase         string                `json:"fase"`
    Session       string                `json:"sesion"` // tipo de agente, skill de fase, "red de seguridad", "vuelta"
    TurnKind      string                `json:"tipo,omitempty"` // solo en "vuelta": normal | respuesta
    Where         string                `json:"donde,omitempty"`  // sandbox | verificar | (no va en "vuelta")
    SessionID     *string               `json:"session_id"`
    RC            *int                  `json:"rc"`
    Result        string                `json:"resultado"` // sesión: timeout | sin JSON | <subtype> | sin esquema | success (9.3); red: bien | mal; vuelta: iniciada | bien | fallo | cuota | cortada
    Reason        string                `json:"motivo,omitempty"` // solo en "vuelta" con fallo
    Error         *bool                 `json:"error"`
    DurationMs    int64                 `json:"duracion_ms"`
    ClaudeMs      *int64                `json:"duracion_claude_ms"`
    APIMs         *int64                `json:"duracion_api_ms"`
    Turns         *int                  `json:"turnos"`
    Tokens        *Tokens               `json:"tokens"`
    Models        map[string]ModelCost  `json:"modelos"`
    CostUSD       *float64              `json:"coste_usd"`
    Subagents     *int                  `json:"subagentes"`
    Denied        *int                  `json:"permisos_denegados"`
    InsideSession *bool                 `json:"dentro_de_sesion,omitempty"` // red: siempre false
}
// Log, en telemetry.go: el telemetria.jsonl de un issue.
type Log interface {
    Append(l Line) error
    Lines() ([]Line, error)
}
type file struct{ path string }
func Open(path string) Log            // no toca el disco hasta el primer Append o Lines
func (f *file) Append(l Line) error   // O_APPEND, una línea
func (f *file) Lines() ([]Line, error) // salta las rotas
func NextTurn(lines []Line) int
func ConsecutiveFailures(lines []Line) []Line // "vuelta" con fallo desde la última bien, más las iniciada sin final (vuelta cortada); cuota y cortada no cuentan ni cortan
func TurnsSinceAnswer(lines []Line) int        // "vuelta" normal y bien desde la última respuesta y bien (tope, 6.8); iniciada, cuota y cortada no cuentan
func Started(issue, turn int, kind string, now time.Time) Line // la línea iniciada
func ClosedBlock(lines []Line, folder string) string // marca, tres tablas, nota, JSON plegado, ≤ 60 000 bytes
```

`ConsecutiveFailures` y `TurnsSinceAnswer` son las únicas que cuentan el tope y los fallos, y siguen **el orden del fichero** (solo se escribe añadiendo al final; no se ordena por `inicio_ms`, que depende del reloj): el Engine no guarda nada en memoria entre vueltas, así que un reinicio no cambia lo que hace. Una línea `iniciada` sin línea final con su mismo `vuelta` (la caída del Engine la dejó así) cuenta como una `fallo` con motivo `vuelta cortada`, en el sitio de la `iniciada`; la última `iniciada` del fichero sin final es la de la vuelta en curso y no cuenta. `NextTurn` mira también las `iniciada`, así que una vuelta cortada no repite número (especificación 9.3). `ClosedBlock` sigue al pie de la letra `formatos.md` («El bloque de "Cerrado"»). Se comprueba con golden files generados a partir de un jsonl real y del resultado de `telemetria.sh`. Los nombres exactos de los campos JSON se copian de `formatos.md` al implementar; los de arriba son orientativos.

#### 3.8 `comment`

```go
const Mark = "<!-- factory -->"
type RoundKind string // dudas | cerrar | conflictos | fallos
type Marker struct {
    Kind   RoundKind
    Issue  int
    SHA    string // issue-N, completo
    DevSHA string // solo en conflictos
}
func (m Marker) String() string                 // <!-- factory:humano:... -->
// ParseMarker looks only at the second line of body (especificación 6.6).
// found: that line starts with "<!-- factory:humano:"; valid: it parses.
func ParseMarker(body string) (m Marker, found, valid bool)
func IsFactory(body, author, account string) bool // autor == cuenta **y** primera línea == Mark; si no, es de la persona
func KeepsRound(body string) bool                 // «Respuesta no recogida», «Falta algo en tu respuesta», «Falta algo en tu conflicto»
func Closing(body string) (closed, unmerged bool) // «Cerrado» o «Cerrado sin fusionar»
func Strip(body string) string                    // quita Mark, marca de ronda y marca de telemetría
func Publish(text string) string                  // Mark + "\n" + text
func Sanitize(text string, max int) string        // texto que no escribe el Engine: sin "<!--" y recortado (especificación 7)
func Round(m Marker, title, person, text string) string

// Commit is what a comment shows of a commit. comment cannot import git (dominio):
// factory converts []git.Commit into []comment.Commit.
type Commit struct{ SHA, Subject string }

// Texts holds the parsed templates. main creates it once and passes it to factory.New:
// no package state (principio 9).
// Texts, en comment.go: un método por comentario, con los mismos nombres que los de abajo.
type texts struct{ t *template.Template }
func New() (Texts, error) // compila templates/*.md.tmpl; un error aquí es fatal al arrancar

// Un tipo de datos por comentario y un método que lo compone.
func (x *texts) PhaseChange(d PhaseChangeData) string
func (x *texts) TurnReport(phase string, r agent.Report, commits []Commit) string
func (x *texts) MergeReport(d MergeReportData) string // informe de Fusionando: campos de fusionar + Ha surgido «conflicto resuelto: <ficheros>» o «conflicto sin resolver: <ficheros y por qué>»
func (x *texts) Verification(d VerificationData) string
func (x *texts) DoubtsRound(d DoubtsData) string
func (x *texts) TopeRound(d TopeData) string
func (x *texts) CloseRound(d CloseData) string
func (x *texts) ConflictRound(d ConflictData) string   // AtClose y Files: al cerrar (o con un merge que quedó con bloques) lista los ficheros
func (x *texts) FailuresRound(d FailuresData) string
func (x *texts) NotCollected(person, reason string) string
func (x *texts) MissingAnswer(d MissingData) string    // fallos y conflictos: ninguna casilla o las dos
func (x *texts) Retry(d RetryData) string
func (x *texts) AnswerApplied(text string, commits []Commit) string // comentario de respuestas-*: texto saneado + Commits
func (x *texts) ConflictCollected(d ConflictCollectedData) string
func (x *texts) ConflictMissing(d ConflictMissingData) string
func (x *texts) Closed(d ClosedData) string            // BranchKept: la rama issue-N se conserva porque ha cambiado
func (x *texts) ClosedUnmerged(d ClosedData) string
const MaxLen = 65536
```

- Los textos viven en `templates/*.md.tmpl` (`text/template`, embebidos), uno por comentario (decisión 6). Los métodos solo preparan datos: SHA corto, «sí/no/no se ha probado», recorte de la salida a 40 líneas y del `diff --stat` a 200.
- Ningún método devuelve error. Las plantillas se compilan una vez en `New`, que llama `main` (un error ahí es fatal al arrancar, como un Brain inválido); `TestTemplatesParse` lo cubre. No hay `MustParse` ni plantillas en variables de paquete (principio 9).
- `ParseMarker` solo mira la segunda línea, donde la pone `Round`: una marca escrita en otro sitio del comentario (por ejemplo, citada) no es una marca. Los tres estados (`found`, `valid`) separan «no hay ronda» de «marca mal formada» (especificación 6.3).
- Si un comentario pasa de `MaxLen`, se recortan los bloques largos («… N líneas más»).
- **Todo texto que no escribe el Engine** pasa por `Sanitize` dentro del método que compone el comentario, no en quien llama: así no hay camino que se lo salte. Es lo que viene de un agente (campos del informe y de `fusionar`, dudas, comentario de respuesta), la salida de `proyecto.sh` en `Verification`, lo último de la salida de una sesión en `FailuresRound`, los asuntos de commit (`Commit.Subject`), los nombres de fichero (`diff --stat`, ficheros en conflicto, motivos de `ConflictMissing`) y los mensajes de error de GitHub en un motivo de fallo. Una prueba de cada plantilla mete `<!-- factory:humano:... -->` en cada uno de esos campos y comprueba que no sale.

#### 3.9 `git`

```go
// Repo, en git.go: las órdenes git sobre el clon del Engine (los métodos de abajo).
type repo struct {
    run   proc.Runner
    dir   string
    env   []string // GIT_TERMINAL_PROMPT=0, identidad, cabecera de autorización
}
// dev is the development branch ("rama"): the only local branch of the clone.
func Open(run proc.Runner, dir, dev string, token config.Secret, author config.Author) Repo
func Clone(ctx context.Context, run proc.Runner, url, dir, dev string, token config.Secret, author config.Author) (Repo, error) // clone --branch <dev>

func (r *repo) Fetch(ctx context.Context, remote string, refspecs ...string) error
func (r *repo) FetchSandbox(ctx context.Context, sandbox, branch string) (string, error) // fetch --refmap= sandbox-<n> refs/heads/<branch>; SHA de FETCH_HEAD, sin tocar ninguna ref
func (r *repo) RevParse(ctx context.Context, rev string) (string, error)
func (r *repo) IsAncestor(ctx context.Context, a, b string) (bool, error)
func (r *repo) MergeConflicts(ctx context.Context, ours, theirs string) ([]string, error) // merge-tree --write-tree --name-only: ficheros en conflicto; vacío = limpio
func (r *repo) Merge(ctx context.Context, rev, msg string) error
func (r *repo) MergeAbort(ctx context.Context) error
func (r *repo) MergeInProgress() bool                                     // para deshacer restos al arrancar y al abandonar
func (r *repo) OnDev(ctx context.Context) (bool, error)                   // ¿HEAD está en la rama de desarrollo? false con HEAD separado o en otra rama
func (r *repo) OriginURL(ctx context.Context) (string, error)             // config --local --get remote.origin.url (fuera de un repositorio sale con 128, así que un 1 es que falta origin); sin origin, error sin clase
func (r *repo) SquashCommit(ctx context.Context, rev, msg string, extra map[string][]byte) (string, error) // merge --squash <rev> (origin/issue-N) sobre la rama de desarrollo
func (r *repo) ResetHard(ctx context.Context, rev string) error // solo con HEAD en la rama de desarrollo (si no, error): deshacer un squash sin subir
func (r *repo) SwitchDev(ctx context.Context) error             // switch <rama> y merge --ff-only origin/<rama>
func (r *repo) Detach(ctx context.Context, rev string) error    // switch --detach <rev>: trabajar sobre origin/issue-N sin rama local
func (r *repo) Push(ctx context.Context, rev, branch string) error // solo avance rápido; ErrRejected o *PushRefusedError
func (r *repo) DeleteRemoteBranch(ctx context.Context, branch string) error
func (r *repo) Log(ctx context.Context, rng string) ([]Commit, error)      // SHA, asunto
func (r *repo) DiffStat(ctx context.Context, rng string) (string, error)
func (r *repo) ChangedFiles(ctx context.Context, from, to string) ([]string, error)
func (r *repo) ConflictMarkers(ctx context.Context, rev string, files []string) ([]string, error) // solo bloques completos: "<<<<<<< ", "=======", ">>>>>>> " en ese orden
func (r *repo) HasFile(ctx context.Context, rev, path string) (bool, error) // cat-file -e
func (r *repo) Dirs(ctx context.Context, rev, path string) ([]string, error) // ls-tree -d: carpetas de planes del issue
func (r *repo) RemoteSHA(ctx context.Context, branch string) (string, error) // ls-remote: ¿el push ya entró? "" si la rama no existe
var ErrRejected = errors.New("push rechazado") // no es de avance rápido: alguien ha subido antes
var ErrEmptySquash = errors.New("nada que fusionar") // SquashCommit sin cambios: factory mira si es un cierre cortado (especificación 6.5)
// PushRefusedError: GitHub refuses the push for another reason (branch protection, a pre-receive hook,
// a change in .github/workflows/ without the workflow scope). Msg is GitHub's message.
type PushRefusedError struct{ Branch, Msg string }
```

- Por qué exec de `git` y no go-git: el merge, `merge --squash`, `merge-tree --write-tree` y el remoto `sandbox-<nombre>` (local, del propio sbx) son exactamente lo que hace git. go-git no tiene un merge de tres vías completo ni `merge-tree`. Además la persona y los agentes usan el mismo git, así que un comportamiento distinto sería una fuente de errores.
- **Token (decisión 18):** nunca en `.git/config` ni en la URL. Cada orden recibe en el entorno `GIT_CONFIG_COUNT=1`, `GIT_CONFIG_KEY_0=http.https://github.com/.extraheader` y `GIT_CONFIG_VALUE_0=Authorization: Basic <base64("x-access-token:"+token)>` (git ≥ 2.31). No sale en la línea de órdenes (`ps`) ni en ficheros. El remoto `origin` es `https://github.com/<dueño>/<repo>.git`.
- **Sin forzar nada** (principio 12): `Push` es `git push origin <rev>:refs/heads/<rama>` sin más opciones; `DeleteRemoteBranch` es `git push origin --delete <rama>`, sin más. `FetchSandbox` es `git fetch --refmap= sandbox-<n> refs/heads/issue-N` y lee `FETCH_HEAD`: comprobado en la máquina, sin `--refmap=` un `git fetch sandbox-<n> issue-N` actualiza también `refs/remotes/sandbox-<n>/issue-N` con el refspec del remoto, que lleva `+` (una actualización forzada). Con `--refmap=` vacío el SHA solo queda en `FETCH_HEAD`, así que un descarte en el sandbox nunca exige actualizar una ref a la fuerza.
- **La rama de desarrollo:** `Repo` la conoce desde `Open`/`Clone`. `Clone` hace `git clone --branch <rama>` (sin `--single-branch`, así el refspec de `origin` sigue trayendo todas las ramas), de modo que la rama por defecto de GitHub no queda como rama local. `ResetHard` y `SquashCommit` comprueban antes que HEAD está en esa rama.
- **Sin ramas locales `issue-N` en el clon del Engine:** el merge de la rama de desarrollo en el host se hace con `Detach(origin/issue-N)` + `Merge` y se sube con `Push("HEAD", "issue-N")`; el squash usa `origin/issue-N`; crear la rama es `Push("origin/<rama>", "issue-N")`. La única rama local es la de desarrollo. Así no puede quedar nunca una `issue-N` local atrasada o con commits sin subir (tras una caída no habría forma de ponerla al día ni de borrarla sin forzar) y no hay ramas locales que borrar. Lo que quede a medias en HEAD separado se tira volviendo con `SwitchDev`. Los sandboxes traen `refs/remotes/origin/issue-N` del clon (`/run/sandbox/source`), que `Push` deja al día.
- El autor `git_autor` va en `GIT_AUTHOR_*` y `GIT_COMMITTER_*`. No se toca la configuración global de la persona.
- **Techo del repositorio:** el entorno de cada orden lleva `GIT_CEILING_DIRECTORIES=<carpeta que contiene el clon>`. Sin él, con un `.git` roto o vacío en `<carpeta_trabajo>/clon`, git busca un repositorio hacia arriba y, si la carpeta de trabajo está dentro de otro repositorio, `Fetch` o `ResetHard` irían contra ese. Con el techo, un clon roto da un error local sin clase, que es lo que dispara el arreglo del arranque (§6 «Arranque», §7).
- **`OnDev` y `OriginURL`** son para el arranque: la limpieza solo llama a `SwitchDev` si HEAD no está en la rama de desarrollo (con un squash sin subir, `SwitchDev` fallaría por no ser de avance rápido), y `OriginURL` comprueba que un clon que ya existe es de este repositorio antes del `Fetch`. *Cambiado en la tarea 24 por decisión de la persona.*
- **Errores:** un fallo de red o de autenticación contra GitHub se devuelve como `*git.RemoteError` (infraestructura, se reintenta la operación). Un push rechazado se separa por el texto de git: `[rejected] ... (non-fast-forward)` o `(fetch first)` es `ErrRejected` (alguien ha subido antes); `[remote rejected]` (protección de rama, hook, falta de `workflow`) es `*PushRefusedError` con el mensaje de GitHub, que `factory` convierte en `*failure` sin reintentar (especificación 6.9). Cualquier otro error de git en el host (por ejemplo un `Merge` que falla aunque `MergeConflicts` dijo limpio, o un `ls-tree` que falla) es un error sin clase, que con el issue elegido es `*failure` (sección 7). `Push` se puede repetir: antes de reintentar, quien llama mira `RemoteSHA` y, si el remoto ya está en el SHA que se subía, la operación está hecha.

#### 3.10 `github`

```go
// Client, en github.go: todo lo que el Engine hace en GitHub (los métodos de abajo).
type client struct { rest *gogithub.Client; gql *githubv4.Client; repo config.Repo }
func New(token config.Secret, repo config.Repo) Client

// Arranque
func (c *client) Account(ctx context.Context) (Account, error)       // login, id, nombre, scopes (X-OAuth-Scopes): hacen falta repo, project y workflow
func (c *client) EnsureBoard(ctx context.Context, columns []Column) (Board, error)
func (c *client) EnsureLabel(ctx context.Context, name, color string) error
func (c *client) RemoveLabelEverywhere(ctx context.Context, name string) error
func (c *client) BranchExists(ctx context.Context, branch string) (bool, error) // 404 → false, nil

// Cada vuelta
func (c *client) Cards(ctx context.Context, b Board) ([]Card, error) // una consulta paginada de 100 en 100
func (c *client) OpenIssues(ctx context.Context) ([]Issue, error)    // REST, paginado, sin PR
func (c *client) Issue(ctx context.Context, n int) (Issue, error)
func (c *client) Comments(ctx context.Context, n int) ([]Comment, error) // siempre paginado
func (c *client) Editors(ctx context.Context, commentNodeID string) ([]string, error) // "ghost" si borrada
func (c *client) Permission(ctx context.Context, login string) (string, error) // 404 (cuenta sin relación o borrada) → "none", nil
func (c *client) AddCard(ctx context.Context, b Board, issueNodeID string) (string, error)
func (c *client) SetColumn(ctx context.Context, b Board, itemID, column string) error
func (c *client) SetIssueStatus(ctx context.Context, n int, status string) error // nunca a un cerrado
func (c *client) AddLabel(ctx context.Context, n int, name string) error
func (c *client) RemoveLabel(ctx context.Context, n int, name string) error
func (c *client) Comment(ctx context.Context, n int, body string) (string, error) // URL
func (c *client) Close(ctx context.Context, n int, reason CloseReason) error

type Issue struct { Number int; NodeID, Title, Body, URL, Author string; Open bool; Created time.Time; BlockedBy int }
type Comment struct { ID int64; NodeID, Author, Body, URL string; Created time.Time }
type Card struct { ItemID string; Issue int; Column string; IssueStatus string; Closed bool }
type Board struct { ProjectID, StatusFieldID string; Options map[string]string; Number int }
type Column struct { Name, Color string }

type RateLimitError struct{ Reset time.Time }
// ErrAmbiguousBoard: several projects named like the repository and no single one linked to it.
var ErrAmbiguousBoard = errors.New("tablero ambiguo")
// PermanentError is a GitHub error that repeating cannot fix (422, 404 of something that must exist).
// It is a failure of the turn of the issue, not infrastructure (especificación 6.9).
type PermanentError struct{ Status int; Msg string }
// BoardGoneError: the board, its Status field or one of its options no longer exists
// (GraphQL NOT_FOUND on the project, or 422 for an unknown option). factory rebuilds the board once (6.9).
type BoardGoneError struct{ Msg string }
// ErrUnauthorized: 401. Infrastructure (it is retried), but the log says the token is not valid.
var ErrUnauthorized = errors.New("token no válido")
```

- **REST:** issues abiertos, issue, comentarios, permiso, etiquetas, comentar, cerrar con `state_reason`, la cuenta y sus scopes (cabecera de `GET /user`) y si existe la rama.
- **GraphQL:** el tablero (buscar el proyecto por nombre, `repositories`, `fields`, `views`, `items`), las mutaciones del tablero (`createProjectV2`, `linkProjectV2ToRepository`, `updateProjectV2Field` con la lista completa conservando ids, `createProjectV2View`, `addProjectV2ItemById`, `updateProjectV2ItemFieldValue`), `userContentEdits`, `planningStatuses` y `setIssueStatus`.
- **Consulta de tarjetas de bajo coste** (2–4 puntos por página), la misma que `kanban.sh item ls`:
  ```go
  var q struct {
      RepositoryOwner struct {
          Owner struct {
              ProjectV2 struct {
                  Items struct {
                      PageInfo struct{ HasNextPage bool; EndCursor githubv4.String }
                      Nodes []struct {
                          ID     string
                          Status struct {
                              Value struct{ Name string } `graphql:"... on ProjectV2ItemFieldSingleSelectValue"`
                          } `graphql:"fieldValueByName(name: \"Status\")"`
                          Content struct {
                              Issue struct {
                                  Number     int
                                  State      string
                                  Repository struct{ NameWithOwner string }
                              } `graphql:"... on Issue"`
                          }
                      }
                  } `graphql:"items(first: 100, after: $cursor)"`
              } `graphql:"projectV2(number: $number)"`
          } `graphql:"... on ProjectV2Owner"`
      } `graphql:"repositoryOwner(login: $owner)"`
  }
  ```
  Si el issue status no viene en REST con go-github, se añade aquí `status { name }` del issue (*a comprobar* el nombre del campo).
- **Cupo:** un `rateTransport` (`http.RoundTripper`) envuelve el transporte de los dos clientes. Pone la cabecera `Authorization` y convierte 403/429 con cupo agotado (o con `Retry-After`) en `*RateLimitError`. Cuando se agota, la espera sale de la respuesta en curso: `Retry-After`, o `X-RateLimit-Reset` si `X-RateLimit-Remaining` es 0; sin ninguna de las dos, es infraestructura. No se guarda estado entre llamadas. Nunca se usa la consulta `rateLimit`; para medir el cupo a mano se usa `GET /rate_limit`, que no lo gasta, pero no refleja el gasto al momento: el gasto de una llamada se mide con `X-RateLimit-Remaining` de las respuestas (medido en la tarea 19). Cambiado en la tarea 16 por decisión de la persona: antes, el transporte guardaba `X-RateLimit-Remaining/Reset` en un campo `limits` del cliente, que nadie leía.
- **Clasificación de errores:** `rateTransport` y una función `classify` dejan cada error en una de tres clases: `*RateLimitError` (esperar hasta `Reset`), `*PermanentError` (4xx que no son cupo ni 401) y el resto (5xx, red, 401), que es infraestructura. Un 401 se envuelve con `ErrUnauthorized` para que el log diga «token no válido». Antes de `classify`, cada método trata los 404 que no son errores: en `BranchExists` es «no existe» y en `Permission` es «sin permiso» (`none`). En las operaciones del tablero, un `NOT_FOUND` del proyecto o del campo `Status`, o un 422 por una opción de `Status` que ya no existe, es `*BoardGoneError` y no `*PermanentError`: no es culpa del issue. Los errores de GraphQL que llegan con HTTP 200 se clasifican por su `type`: `RATE_LIMITED` es cupo; `NOT_FOUND`, `FORBIDDEN`, `UNPROCESSABLE` y `VALIDATION` (como 422) son `*PermanentError`, o `*BoardGoneError` si son del tablero (404 o 422); cualquier otro, o uno desconocido, es infraestructura. Cambiado en la tarea 19 por decisión de la persona: GitHub da `VALIDATION` («The single select option Id does not belong to the field») en `updateProjectV2ItemFieldValue` con un id de opción de `Status` que no es del campo (lo que deja una opción borrada; medido también con una borrada de verdad); como infraestructura se reintentaría para siempre sin rehacer el tablero. `factory` no mira códigos HTTP.
- **Caché de permisos:** no está en `Client` (que no tiene estado), sino en `factory`, por vuelta.
- El token solo está en el `rateTransport`. Los errores de go-github llevan la URL, no la cabecera.

#### 3.11 `sandbox`

```go
// Sandboxes, en sandbox.go: los sandboxes de la factoría y su plantilla (los métodos de abajo).
type sandboxes struct {
    run       proc.Runner
    prefix    string        // repo.Slug() + "-": <dueño>-<repo>-<hash>- (recortado si hace falta; el hash se queda)
    workspace string        // el clon del Engine
    template  string
    hosts     []string      // "red"
}
func New(run proc.Runner, repo config.Repo, workspace string, hosts []string) Sandboxes
func (s *sandboxes) SetTemplate(tag string)
func IssueName(prefix string, n int) string
func VerifyName(prefix, branch string) string

func (s *sandboxes) Ours(ctx context.Context) ([]Info, error)            // prefijo y workspace
// Prepare creates the sandbox if missing (all or nothing), always (re)applies network, git identity
// and GitHub denials, fetches ref from /run/sandbox/source and leaves the clone exactly there with ResetTo.
func (s *sandboxes) Prepare(ctx context.Context, name, branch, ref string) error
func (s *sandboxes) Copy(ctx context.Context, name string, tar io.Reader, clean []string) error
func (s *sandboxes) Run(ctx context.Context, name string, limit time.Duration, out, errw io.Writer, args ...string) (Exit, error)
func (s *sandboxes) Head(ctx context.Context, name string) (string, error)
func (s *sandboxes) GitState(ctx context.Context, name string) (GitState, error) // rama sacada y operación a medias
func (s *sandboxes) CommitLeftovers(ctx context.Context, name, msg, emptyMsg, since string) error // emptyMsg "": sin commit vacío
// ResetTo cancels any rebase, merge or cherry-pick in progress, then reset --hard and clean -dx
// (also ignored files), switches to branch (switch -c if it does not exist) and leaves it at sha.
func (s *sandboxes) ResetTo(ctx context.Context, name, branch, sha string) error
func (s *sandboxes) StartMerge(ctx context.Context, name, devSHA string) error // fetch de la fuente y merge que queda a medias
func (s *sandboxes) MergeInProgress(ctx context.Context, name string) (bool, error) // ¿hay MERGE_HEAD en el clon?
func (s *sandboxes) AbortMerge(ctx context.Context, name string) error      // merge --abort si hay MERGE_HEAD; si no, nada
func (s *sandboxes) Wake(ctx context.Context, name string) error            // sbx exec <n> true: crea el remoto sandbox-<n>
func (s *sandboxes) Stop(ctx context.Context, name string) error
func (s *sandboxes) Remove(ctx context.Context, name string) error          // reglas de red una a una por id y después sbx rm, sin pregunta de confirmación
func (s *sandboxes) Exists(ctx context.Context, name string) (bool, error)  // sbx ls: error si sbx no responde (6.9)
func (s *sandboxes) DaemonNeedsRestart(ctx context.Context) (bool, error)
func (s *sandboxes) RestartDaemon(ctx context.Context) error
func (s *sandboxes) Secrets(ctx context.Context) ([]string, error)
func (s *sandboxes) TemplateAge(ctx context.Context, tag string) (time.Duration, bool, error)
func (s *sandboxes) BuildTemplate(ctx context.Context, tag string, buildCtx fs.FS, tmpDir string) error

type Exit struct { Code int; TimedOut bool; Elapsed time.Duration }
type GitState struct { Branch string; InProgress string } // InProgress: "" | rebase | merge | cherry-pick
var ErrUnavailable = errors.New("sbx, docker o una orden del Engine en el sandbox ha fallado") // fallos del CLI y cualquier código ≠ 0 de sbx, de Copy y de los guiones de git; de Run, solo el 125 o no poder lanzar sbx (cambiado en la tarea 21 por decisión de la persona); en BuildTemplate, los fallos de docker (también el límite de docker build) y del tar de la imagen (cambiado en la tarea 22 por decisión de la persona)
```

- **Envoltorio fino:** cada método es una o dos órdenes `sbx --no-input ...` (`BuildTemplate`: `docker build`, `docker image save` y `sbx template load`) a través de `proc`, con stdin `nil` salvo en `Copy`, que usa `exec -i` y un tar por la entrada estándar, y en `docker build` de `BuildTemplate`, que recibe el contexto como tar en memoria por la entrada estándar. docker no tiene `--no-input`: tampoco lleva la terminal como entrada. *Cambiado en la tarea 22 por decisión de la persona.*
- **`Run`:** lanza `sbx exec -w <workspace> <n> timeout <s> <args>` con `proc.Cmd{Limit: limit + 300s, Grace: 60s}`. `TimedOut` vale si el código es 124, o con `LimitHit` y cualquier código (sbx captura SIGTERM y puede salir con 0 o 143; cambiado al implementar la tarea 04). Con `TimedOut` hace `Stop`.
- **Git dentro del sandbox:** `Prepare`, `GitState`, `CommitLeftovers`, `ResetTo`, `StartMerge`, `MergeInProgress` y `AbortMerge` son guiones de `sh` cortos con argumentos (`sh -c '...' sh "$1"`), como `repo pull-branch` de `sandbox.sh`, contra `/run/sandbox/source`. Ninguno fuerza nada (principio 12): `ResetTo` usa `rebase --abort`, `merge --abort`, `cherry-pick --abort`, `am --abort`, `cherry-pick --quit` (que quita `.git/sequencer`, que `reset --hard` deja), `reset --hard`, `clean` y `switch`/`switch -c`; los `--abort` pueden fallar sin parar el guion, porque el `reset --hard` de después deja el clon igual (precisado en la tarea 21). Los commits que hace el Engine dentro (restos y merge) van con `--no-verify`, para que un hook del proyecto no bloquee un commit mecánico. El `clean -fd` se lanza como `git -c clean.requireForce=false clean -d`, que hace lo mismo sin la opción `-f`: así la regla «ninguna orden lleva `-f`» de la prueba no tiene excepciones (`clean` solo borra ficheros sin seguimiento del clon del sandbox; no toca historia ni refs).
- **`clean` también de lo ignorado** (decisión 28): `git -c clean.requireForce=false clean -dx` borra además lo que ignora git dentro del clon (`node_modules`, `target/`...). Así cada vuelta parte de un clon idéntico a `origin/issue-N` y un artefacto viejo nunca puede dar un fallo espurio ni ocultar uno real. Las dependencias descargadas fuera del clon (`~/.m2`, la caché de npm) se quedan, así que el coste es pequeño.
- **`Prepare` deja siempre el clon en `ref`** con `ResetTo`, sin `merge --ff-only`: si la persona ha borrado o rehecho `issue-N`, o una vuelta cortada dejó un rebase a medias, otra rama sacada o HEAD separado, el sandbox vuelve a `origin/issue-N` sin fallo. Fuera de una vuelta no hay nada pendiente de subir (especificación 8.8). `ref` es `refs/remotes/origin/issue-N` para el sandbox del issue y `refs/heads/<rama>` (con el squash) o `refs/remotes/origin/issue-N` para la red de seguridad.
- **`Prepare` es todo o nada:** si falla después de `create`, borra el sandbox. Si el sandbox ya existe, vuelve a poner la red (solo los hosts que falten, `sbx policy ls <n> --json`), la identidad de git y las denegaciones de `github.com`, `*.github.com`, `*.githubusercontent.com` y `api.github.com`: un sandbox que una caída dejó a medias queda completo.
- **`Prepare` falla, o una orden da `ErrUnavailable`** (sandbox del issue o de la red de seguridad, decisión 9): `factory` llama a `Exists`. Si sbx no responde, es infraestructura y se reintenta; si responde (exista el sandbox o no, por ejemplo porque alguien lo borró a mano), el fallo es del issue (`*failure`) y la vuelta siguiente lo crea de nuevo.
- **`CommitLeftovers` nunca con un merge a medias:** quien llama mira antes `MergeInProgress` y, si lo hay, `AbortMerge`. Así nunca se hace por error el commit de un merge sin resolver.
- **`BuildTemplate`:** `docker build --pull --no-cache -t <tag> -` con el contexto en un tar por stdin (desde el `fs.FS`, sin carpeta temporal), después `docker image save -o <tmp>` y `sbx template load <tmp>`.
- **Nombres:** saneados `[a-z0-9-]`, con el prefijo `config.Repo.Slug()`, que lleva **siempre** 6 hexadecimales del SHA-256 de `dueño/repo` (`a-b/c` y `a/b-c` darían si no el mismo nombre). El límite de sbx es 63 (`maxName`, medido). La función pura `Prefix(repo config.Repo)` recorta **siempre** `<dueño>-<repo>` a 30 caracteres (el hash se queda), así que el prefijo es el mismo para todos los sandboxes de la factoría; `VerifyName` corta además el final de la rama si pasa de 63, y `ParseName` es la inversa (la usan la limpieza y los fakes). *Cambiado en la tarea 20 por decisión de la persona*: antes se recortaba solo si un nombre pasaba del límite.

#### 3.12 `factory`

```go
// Factory, en factory.go: arrancar y lanzar el bucle. Lo usa main.
type Factory interface {
    Start(ctx context.Context) error
    Run(ctx context.Context) error
}
type factory struct {
    cfg      config.Config
    run      proc.Runner
    brain    brain.Brain
    gh       github.Client
    repo     git.Repo         // lo crea Start (Open o Clone) cuando ya conoce el autor por defecto
    boxes    sandbox.Sandboxes
    texts    comment.Texts
    log      *slog.Logger
    dirs     dirs             // <carpeta_trabajo>/{clon,logs,issues}
    opts     Options
    account  github.Account
    board    github.Board
    backoff  backoff          // ritmo de las esperas de infraestructura en curso (1, 2, 5, 10... min); no decide nada del proceso
    current  int              // issue en curso, para la parada; un solo goroutine
}
type Options struct { RunOnce bool; Filter Filter } // Filter y ParseFilter están en pick.go
func New(cfg config.Config, run proc.Runner, b brain.Brain, gh github.Client, boxes sandbox.Sandboxes, texts comment.Texts, log *slog.Logger, opts Options) Factory
func (f *factory) Start(ctx context.Context) error // 6.1 pasos 3–10; solo devuelve error fatal, errWouldWait (--run-once) o ctx
func (f *factory) Run(ctx context.Context) error   // el bucle; nil al parar por señal
```

Ficheros (uno por apartado de la especificación):

| Fichero | Contenido | Especificación |
| --- | --- | --- |
| `factory.go` | Solo la interfaz `Factory` | — |
| `loop.go` | `factory`, `New`, `Run`, esperas (`backoff`) | 6.2, 6.9 |
| `retry.go` | `infra`: reintentar una operación de infraestructura hasta que sale, y `publish` sin duplicar comentarios | 6.9 |
| `startup.go` | `Start`: comprobaciones que paran, que esperan, avisos, clon, tablero, etiqueta, plantilla, limpieza | 6.1 |
| `board.go` | `columns(brain)`, `statusFor(column)`, `syncBoard`, `boardOp` (rehace el tablero una vez si ha desaparecido) | 5, 6.2.3, 6.9 |
| `pick.go` | `pick` (pura), `Filter` (`-i`) y `ParseFilter` | 6.2.5 |
| `turn.go` | `turn` (pasos 1–5 y línea `iniciada`), `labeled` (etiqueta y línea final con `recordTurn`), `work`: rama, carpeta del issue, tope, decidir-fase, comentario de fase, según la fase (*cambiado en la tarea 27*) | 6.2 |
| `devbranch.go` | `bringDevBranch` y agente `fusionar` | 6.2.8 |
| `session.go` | `runAgent`: copiar Brain, entrada y esquemas, lanzar claude, guardar sesión, clasificar; `land` (estado de git, commits, línea de sesión, subir), `forbidden`, `discardCommits`, `issueFolder` | 4.4–4.7, 9.3 |
| `respond.go` | `respond`, `readRound`, `lastRound` y `roundProblem` (puras), cierre y descarte cortados | 6.3 |
| `finish.go` | `safetyNet`, `terminated`, `closeIssue`, `discard` | 6.4, 6.5, 8.7 |
| `conflict.go` | `applyConflict` (casillas) y `checkConflict` | 6.7 |
| `failures.go` | `failure`, `recordTurn`, tope, ronda `fallos` y su aplicación, `boxAnswer` | 6.8, 6.9 |
| `template.go` | `ensureTemplate`: al arrancar y al empezar cada vuelta | 8.9 |
| `cleanup.go` | limpieza de sandboxes, cierre de los issues abiertos en Hecho con «Cerrado», parada limpia y `abandon` (deshacer la vuelta a medias y escribir `cortada`, también con `--run-once`) | 2.1, 6.1.10, 6.2.4, 6.10 |

### 4. Modelo de dominio

- **Issue y tarjeta:** `github.Issue` y `github.Card` son structs planos. El Engine no tiene su propio «Issue de dominio»: lo que decide algo cabe en funciones con esos datos.
- **Estados y columnas:** son `string` con constantes en `factory` (`colBacklog = "Backlog"`, `colPending = "Pendiente"`, `colHuman`, `colAnswered`, `colDone`). Las fases salen de `brain.Phases()`.
  - `columns(b)` da el orden y los colores de la especificación (tabla 5): GRAY, GRAY, fases en BLUE, YELLOW, ORANGE, PURPLE en ciclo, GREEN, RED, PINK (PINK solo para Respondido).
  - `statusFor(col)` da el issue status: Backlog→Backlog, Pendiente→Todo, fase→In progress, Humano→In review, Respondido→In progress. Hecho no se pone, porque el issue está cerrado.
- **Ronda:** `comment.Marker`. Qué ronda hay y si vale son dos funciones puras en `respond.go`:
  ```go
  // lastRound finds the last factory comment (comment.IsFactory) whose second line is a round
  // marker, and reads what the factory published after it.
  func lastRound(comments []github.Comment, account string) roundInfo
  type roundInfo struct {
      comment      *github.Comment // nil: no hay ninguna
      marker       comment.Marker
      valid        bool   // la marca se entiende (comment.ParseMarker)
      open         bool   // después solo hay comentarios de la fábrica con comment.KeepsRound
      closed       string // "cerrado" | "sin fusionar" si después hay «Cerrado» o «Cerrado sin fusionar»
  }
  // roundProblem says why a round cannot be collected; "" if it can.
  func roundProblem(r roundInfo, issue int, head string, descends bool, badEditor string) string
  ```
  Sin ronda: «no hay ningún comentario de la fábrica que abra una ronda». Marca mal formada: «la marca de la última ronda está mal formada». Ronda cerrada (`!open`): «la última ronda ya se aplicó» (especificación 6.3, decisión 40). Después, la regla del SHA: `dudas` exige `head == m.SHA`; `cerrar` y `fallos` aceptan `head == m.SHA || descends`; `conflictos` no mira el SHA de `issue-N` y usa `m.DevSHA`. `closed` no es un problema: `respond` lo mira antes y termina el cierre o el descarte cortado.
- **Resultados de agente:** los structs de `agent`, con sus esquemas (3.6).
- **Telemetría:** `telemetry.Line` (3.7). Las líneas `sesion: "vuelta"` llevan `tipo` `normal|respuesta`, `resultado` `iniciada|bien|fallo|cuota|cortada` y `motivo`.
- **Lo que el Engine recuerda en memoria:** nada que decida el proceso. Dentro de una vuelta, la caché de permisos. Entre vueltas solo vive en `Factory` el `backoff`, que es el **ritmo** de las esperas de infraestructura y de cuota (cuánto dormir la próxima vez): no decide qué se hace con ningún issue, y un reinicio lo pone a cero sin más consecuencia que esperar 1 minuto en vez de 10. El tope y los fallos salen de `telemetria.jsonl`; todo lo demás, de git y GitHub.

### 5. Interfaces de los paquetes

Cada paquete con comportamiento lo ofrece con una interfaz (decisión 7), definida en el propio paquete, en `<paquete>.go`. Ese fichero **solo** tiene la interfaz, con un comentario por método que dice qué hace y qué errores devuelve: es lo que revisa un humano para saber qué ofrece el paquete. La implementación va en otros ficheros del paquete, en un tipo sin exportar, con `var _ <Interfaz> = (*<tipo>)(nil)` para que el compilador compruebe que la cumple.

| Paquete | Interfaz (en `<paquete>.go`) | Implementación | Constructor | La usa |
| --- | --- | --- | --- | --- |
| `proc` | `Runner` | `runner` | `New() Runner` | `git`, `sandbox`, `factory`, pruebas de `lock` |
| `lock` | `Lock` | `lock` | `TryExclusive`, `Exclusive`, `Shared` (devuelven `Lock`) | `main`, `factory` |
| `brain` | `Brain` | `brain` | `Load(fs.FS) (Brain, error)` | `main`, `factory` |
| `telemetry` | `Log` | `file` | `Open(path) Log` | `factory` |
| `comment` | `Texts` | `texts` | `New() (Texts, error)` | `main`, `factory` |
| `git` | `Repo` | `repo` | `Open`, `Clone` (devuelven `Repo`) | `factory` |
| `github` | `Client` | `client` | `New(token, repo) Client` | `main`, `factory` |
| `sandbox` | `Sandboxes` | `sandboxes` | `New(run, repo, workspace, hosts) Sandboxes` | `main`, `factory` |
| `factory` | `Factory` | `factory` | `New(...) Factory` | `main` |

Sin interfaz: `config` (datos), `logging` (devuelve un `*slog.Logger`, que ya es la abstracción de la biblioteca estándar), `agent` (tipos, esquemas y funciones puras) y las funciones puras y structs de datos de los demás paquetes (`comment.ParseMarker`, `telemetry.NextTurn`, `sandbox.IssueName`, `github.Issue`...).

Reglas:

- **Quien recibe una dependencia la guarda como interfaz**; solo el constructor del propio paquete conoce el tipo concreto. Ningún paquete importa la implementación de otro: no puede, porque no está exportada.
- **Interfaces del tamaño del borde.** `git.Repo`, `github.Client`, `sandbox.Sandboxes` y `comment.Texts` son grandes porque el borde lo es; partirlas solo para que sean pequeñas obligaría a varios fakes del mismo objeto. `interfacebloat` sube a 25 solo en esos cuatro ficheros.
- **Una interfaz no obliga a un fake.** En las pruebas de `factory` se usan fakes de `github.Client` (`fakeGitHub`, en memoria) y de `sandbox.Sandboxes` (`fakeSandboxes`, que simula a un agente haciendo commits en un repositorio local expuesto como remoto `sandbox-<n>` del clon, así que `git.FetchSandbox` es real), porque sin ellos habría que tener la red, un servidor que imite GraphQL o sbx con KVM y minutos por prueba. El resto se usa real: git en `t.TempDir()`, `proc` con procesos reales, `telemetry` y `comment` tal cual, el Brain sobre `fstest.MapFS`. Los fakes de git podrían mentir justo en lo delicado.
- **No hay interfaz para** el reloj (`synctest`), el sistema de ficheros (`t.TempDir()`, `fstest.MapFS`) ni el log (un `slog.Logger` sobre un `bytes.Buffer`).
- **Montaje en `main`**, a mano y en orden: `config.Load` → `lock.TryExclusive` → `logging.New` → `proc.New` → `brain.Load` → `comment.New` → `github.New` → `sandbox.New(run, ...)` → `factory.New(cfg, run, brain, gh, boxes, texts, log, opts)` → `Start` y `Run`. `main.go` es el mapa de cómo se conecta todo.

### 6. Flujo de control

**Funciones por paso, no máquina de estados explícita (decisión 4).** El estado vive en GitHub (columna) y en git (HEAD, marcas). Cada vuelta lee el estado, hace un camino lineal con salidas tempranas y escribe el estado nuevo. Una tabla de transiciones tendría pocas filas y escondería lo importante, que es el orden de los efectos (push antes de comentar, comentario antes de mover). Las **decisiones** sí se aíslan en funciones puras y se prueban con tablas:

| Decisión | Función pura | Dónde |
| --- | --- | --- |
| Qué issue se coge y por qué se saltan otros | `pick(cards, issues, filter, canWrite, isPhase func(string) bool) (choice, []skip)` (`isPhase` es `brain.IsPhase`; una columna que no es una fase ni un estado conocido se salta y se apunta, como una tarjeta sin columna) | `pick.go` |
| Cuál es la última ronda y si sigue abierta | `lastRound(comments, account) roundInfo` (sección 4) | `respond.go` |
| Si la ronda vale | `roundProblem(r roundInfo, ...)` (sin ronda, mal formada, ya aplicada, otro issue, editor sin permiso, SHA) | `respond.go` |
| Qué hace la respuesta de un agente | `afterAnswer(kind comment.RoundKind, r agent.Answer) next` (Pendiente, Humano, Cerrar→cierre o descarte) | `respond.go` |
| Qué ficheros puede tocar un agente | `forbidden(kind agent.Kind, folder string, files []string) []string` (`.claude/skills/do-proyecto/` para todos; en `fusionar`, `files` son los que difieren a la vez de `before` y del commit de desarrollo, así que traer los cambios de la persona en esa carpeta no cuenta) | `session.go` |
| Si los commits de una sesión se suben o se descartan (4.7) | `discardCommits(kind agent.Kind, c landCheck) bool` (`landCheck`: `failed`, `answer`, `hasCommits`, `forbidden`, `rewritten`, `badGitState`, `badMerge`) | `session.go` |
| Cuál es la carpeta de planes del issue | `issueFolder(plans string, n int, title string, existing []string) (string, error)` (más de una → fallo) | `session.go` |
| Qué responde la persona en `fallos` y `conflictos` | `boxAnswer(body, proceed string) (ok, discard bool, problem string)` (`proceed` es «Reintentar» o «Ya está resuelto»; la otra casilla es «Cerrarlo sin fusionar»; ninguna o las dos → `problem`) | `failures.go` |
| Si toca ronda de tope | `telemetry.TurnsSinceAnswer(lines) >= cfg.MaxTurns` | `failures.go` |
| Si toca ronda de fallos | `len(telemetry.ConsecutiveFailures(lines)) >= cfg.MaxFailures` | `failures.go` |
| Resultado de la sesión para la telemetría | `sessionResult(exit, session, schemaErr) string` (orden de 9.3) | `session.go` |
| Si un cierre se cortó después del push | `pushedClose(ctx, t, roundSHA) (squash, checked string, err error)`: `HasCommit(roundSHA)` (ADR-125), los `feat(#N)` de `Log(<SHA de la ronda>..origin/<rama>)` (`closeCommits`, así que solo cuentan los posteriores a la ronda y no el de un cierre anterior de un issue reabierto) y `origin/issue-N` igual que uno de ellos (del más nuevo al más viejo; un `feat(#N)` hecho a mano después no tapa el squash) o que `origin/<rama>` según `ChangedFiles`, sin contar `<carpeta_issue>/telemetria.jsonl` (`mergeDiff`, la misma ruta que usa el squash). Comparar con el squash y no solo con `origin/<rama>` deja ver el corte aunque la rama de desarrollo haya avanzado después. *Cambiado en la tarea 32 por decisión de la persona.* | `respond.go` |
| Si un error es de infraestructura, del issue o de parar | `classify(err error) errClass` (con el issue elegido, lo que no es infraestructura conocida, cuota ni ctx es del issue; sección 7) | `retry.go` |

**Arranque (6.1)** reparte el trabajo así:

- `main` hace los pasos 1–2 y lo que no necesita la red: `config.Load`, aviso por permisos, `lock.TryExclusive` en `/run/lock/software-factory-<cfg.Repo.Slug()>.lock` (con `ErrBusy` sale con un mensaje y código 1), el Brain (`brain.Load`; inválido → sale con 1), `comment.New()` (plantillas; si fallan, sale con 1), el log, `github.New` y `sandbox.New`. **No crea `git.Repo`**: el autor por defecto de los commits es la cuenta del token, que solo se conoce tras `Account`.
- `Factory.Start` hace el resto:
  1. `checkFatal`: `Account` (los scopes incluyen `repo`, `project` y `workflow`; si falta la cabecera, el token no es clásico), `unix.Access("/dev/kvm", R_OK|W_OK)` y `run.LookPath` (`proc.Runner`) de `sbx`, `docker` y `git`. Con la cuenta ya conocida completa `cfg.Person` y `cfg.GitAuthor` si están vacíos.
  2. **Clon** (especificación 6.1, paso 4): `git.Open(clon, cfg.DevBranch, ...)` si existe, y `Fetch --prune`; si no, `git.Clone(..., cfg.DevBranch, ...)`. Va dentro de `infra` (un fallo de red espera; con `--run-once`, `errWouldWait`). Si `<rama>` no existe en GitHub, el clon no se puede hacer: es una comprobación que espera, como en el paso 3. Después, la limpieza del clon (`MergeInProgress` → `MergeAbort`; HEAD separado → `SwitchDev`; squash sin subir → `ResetHard origin/<rama>`).
     - Con el clon ya existente, antes del `Fetch`, `OriginURL` se compara con `cfg.Repo.SameURL`: si es otro repositorio, es fatal sin tocar nada.
     - Tras el `Fetch` o el `Clone`, `origin/<rama>` tiene que estar en el clon.
     - **Clon roto** (§7, clase 4): un error sin clase de `Open`/`OriginURL` (sin `origin`), `Clone`, `MergeAbort` o `ResetHard`, o `origin/<rama>` que no llega al clon aunque exista en GitHub, lleva al arreglo. El de `SwitchDev` no decide: se apunta y sigue `ResetHard`, que arregla lo que deja el propio Engine (un squash con conflicto, la rama de desarrollo reescrita con HEAD separado). Antes del arreglo se mira otra vez `BranchExists`: si la rama no existe, se espera. El arreglo se hace una vez por `Start`: WARN, `os.Lstat` (un enlace o un fichero en `clon` es fatal sin tocar nada), vaciar la carpeta por dentro (`ReadDir` + `RemoveAll` de cada entrada; vaciarla y no borrarla conserva la carpeta que montan los sandboxes) y `Clone` en la misma carpeta. Un `*git.RemoteError` o `git.ErrLimit` del reclonado espera, repitiendo «vaciar + `Clone`»; un error sin clase, o no poder vaciarla, es fatal con los dos errores.
     - Si ha habido arreglo, justo después de `waitReady` (con el daemon ya comprobado) y antes de la etiqueta y la plantilla, se borran con `Remove` todos los sandboxes de `Ours`: su workspace era el clon vaciado, y sbx tenía sus remotos `sandbox-<n>` en el `.git/config` de antes. Un fallo es infraestructura y espera; con `--run-once`, `errWouldWait`. Si el proceso muere entre el reclonado y ese borrado, el arranque siguiente ve un clon sano y hace la limpieza normal del paso 5, cuyo `Prepare` va por `sbx exec`, que vuelve a poner el remoto.
     - *Cambiado en la tarea 24 por decisión de la persona.*
  3. `waitReady`, un bucle cada `espera_min` hasta que todo cuadra: secreto `anthropic`, daemon, `origin/<rama>` y el skill `do-proyecto` (con `HasFile` en el clon ya traído) y un tablero sin ambigüedad (`EnsureBoard` devuelve `github.ErrAmbiguousBoard` si hay varios proyectos con el nombre del repositorio y ninguno o más de uno está enlazado; especificación 6.1.7). Con `--run-once` no espera: devuelve `errWouldWait` y `main` sale con 1.
  4. `warn`: secreto `github`; `persona` igual a la cuenta del token (las menciones no le notificarán). El aviso por `red` con GitHub o `**` queda solo para el caso de que la denegación por sandbox falle (especificación 8.2).
  5. Tablero (el que ha dejado listo `waitReady`), etiqueta, plantilla (`ensureTemplate`) y limpieza de restos. La etiqueta, la plantilla y el borrado de sandboxes tras el arreglo van dentro de `infra` (con `backoff`; con `--run-once`, `errWouldWait`), y cualquier error suyo espera, también el que en la vuelta sería del issue (un `*github.PermanentError`, la plantilla del Brain, el cerrojo de la plantilla): al arrancar solo paran `checkFatal` y el git local del clon (*cambiado en la tarea 25*: antes esperaban cada `espera_min`). **Nunca sube nada de un sandbox**; los de issues en el bucle se devuelven a `origin/issue-N` con `Prepare(name, issue-N, refs/remotes/origin/issue-N)` y los demás se borran. `Prepare` y no `ResetTo`, que no trae nada al sandbox: si la persona ha subido a `issue-N` con el Engine parado, el SHA nuevo no está en el sandbox y `ResetTo` fallaría siempre. Si el issue está en el bucle pero `origin/issue-N` ya no existe (se mira con `HasCommit` en el clon recién traído, que es de donde trae `Prepare`), su sandbox también se borra: el paso 7 de la vuelta crea la rama otra vez desde `origin/<rama>`. *Precisado en la tarea 33*: antes decía `ResetTo`. Dos excepciones a «todo error del arranque espera» (*precisado en la tarea 33*): un sandbox de la limpieza cuyo `Prepare` o `Remove` falla con sbx vivo (`boxErr` da un `*failure`) se deja como está con un WARN y la limpieza sigue con los demás (`cleanedBox`, como `closeCut` en ADR-107; con sbx caído, espera); y los `plantilla-*.tar` que dejó una construcción cortada se borran al principio de `Start`, antes de construir la plantilla, con un WARN si no se pueden borrar (con el disco lleno, la construcción fallaría y el arranque esperaría para siempre).

**Vuelta (6.2)**, en `Run`:

```go
for ctx.Err() == nil {
    worked, err := f.turn(ctx)
    if err != nil || ctx.Err() != nil {
        // Siempre: deshacer lo que la vuelta dejó a medias y, si su línea «iniciada» aún no
        // tiene línea final, escribir «cortada» (especificación 6.10).
        f.abandon(context.WithoutCancel(ctx))
    }
    switch {
    case ctx.Err() != nil:
        return nil
    case errors.Is(err, errWouldWait): // solo con --run-once
        return err
    case err != nil && f.opts.RunOnce: // errQuota con --run-once: lo que esperaría sale con 1 (especificación 2.1)
        return err
    case err != nil: // errQuota, o un error antes de elegir issue: esperar y volver a empezar
        f.log.Error("vuelta sin terminar", "err", err)
        f.backoff.wait(ctx, err)
        continue
    }
    f.backoff = backoff{} // tras una vuelta buena, la espera por error vuelve a 1 min
    if f.opts.RunOnce { return nil }
    wait := readDelay // 20 s: GitHub tarda en dar en sus lecturas lo recién escrito (especificación 6.2, «Entre vueltas»)
    if !worked { wait = f.cfg.Wait }
    sleep(ctx, wait)
}
```

*Cambiado en la tarea 25 por decisión de la persona*: tras una vuelta que ha trabajado, `Run` espera `readDelay` (20 s) antes de la siguiente, para que no lea el tablero ni los comentarios de antes de las escrituras de la anterior; antes empezaba enseguida. La parada corta la espera, y con `--run-once` no se llega a ella.

`turn` hace los pasos 1–5 (daemon con el cerrojo, `ensureTemplate` si la plantilla falta, ha cambiado o tiene más de 7 días —decisión 11; si no se puede construir y hay una anterior, sigue con ella—, `do-proyecto` (si falta, con `--run-once` devuelve `errWouldWait`), `Cards` una vez, sincronizar, limpiar sin subir nada, cerrar los issues abiertos en Hecho con «Cerrado» como último comentario de la fábrica —un `*failure` de uno de ellos se apunta y ese issue se salta; *cambiado en la tarea 25 por decisión de la persona*—, `pick`). **Sincronizar** (`syncBoard`) es la excepción a la decisión 13: no va dentro de `infra`; un fallo se apunta y la vuelta sigue (especificación 6.2.3), porque solo escribe un reflejo. Un `*github.PermanentError` en los pasos 1–5, antes de elegir issue, no tiene issue al que culpar: salvo al cerrar los cierres cortados, que sí tienen issue y lo saltan, se trata como infraestructura (espera con `backoff`) y se apunta claro en el log. Con el issue elegido, `turn` escribe la línea `iniciada` (`telemetry.Started`) y marca la vuelta como abierta en `turnCtx`; pone la etiqueta (con un `defer` que la quita con `context.WithoutCancel`) y llama a `respond` (Respondido) o a `work` (en el bucle), salvo que `afterCut` dé el fallo de una vuelta tras `fallos_max` fallos seguidos con el último una caída, que no lanza nada y lleva a la ronda `fallos` (§7; *precisado en la tarea 33*). `work` sigue los pasos 7–11 con un método por paso y devuelve cómo acaba la vuelta; la línea final del paso 12 la escribe `recordTurn` desde `labeled` (*cambiado en la tarea 27*): la carpeta del issue (`issueFolder`) y el tope se calculan **dentro de `work` y de `respond`**, después del `Fetch` del paso 7, para que un `*failure` suyo (varias carpetas de planes, un `ls-tree` que falla) pase por la línea de vuelta y la cuenta de fallos, salvo en `respond` con una ronda `fallos` como última, que guarda el `*failure` «varias carpetas de planes» hasta leer la ronda y lo tolera (el descarte, «Reintentar» y «Falta algo» no usan la carpeta; un cierre cortado debajo sí, y entonces falla). *Cambiado en la fase 2 por decisión de la persona*.

**Con el issue elegido, todo error es del issue** (especificación 6.9, decisión 41): `work` y `respond` convierten con `asFailure` cualquier error que no sea de infraestructura conocida (`infra` solo devuelve cuando la operación sale, cuando el error no es de infraestructura, con `errWouldWait` o con ctx), `errQuota`, `errWouldWait` ni ctx en un `*failure{err.Error()}`. Así un `Merge` del host que falla aunque `MergeConflicts` dijo limpio, un error de `ls-tree` o un dato que no cuadra acaban en la línea `fallo` y, tras `fallos_max`, en la ronda `fallos`, en vez de subir a `Run` y repetir el mismo issue para siempre.

Cada efecto que publica sigue el orden **traer → comprobar → subir → comentar → mover**, encapsulado en:

```go
// land checks the sandbox git state, brings its branch to the host, checks it, writes the
// session telemetry line and pushes it. It returns the new commits; with discard the sandbox
// goes back to before.
func (f *factory) land(ctx context.Context, t *turnCtx, kind agent.Kind, before string, s sessionOutcome) ([]git.Commit, error)
```

`land`, en este orden:

1. `GitState`: el sandbox tiene que estar en `issue-N` y sin operación a medias (el merge que se espera de `fusionar` ya lo ha resuelto quien llama con `MergeInProgress`/`AbortMerge`). Quien llama a `CommitLeftovers` (fase y `fusionar`) mira `GitState` **antes**: con un estado inválido no hace el commit de restos y `land` da el fallo. Si no, `*failure{"estado de git inválido"}` y se descarta (especificación 4.7, caso 7).
2. `Wake` y `FetchSandbox`; comprueba que desciende de `before` (si no, historia reescrita) y los ficheros con `forbidden`.
3. Decide con `discardCommits` (especificación 4.7). Aquí ya se sabe si una respuesta `Humano` o `Cerrar` trae commits, así que **escribe la línea de la sesión** (`sessionResult`, con `sin esquema` en ese caso; especificación 9.3). `runAgent` no la escribe: solo prepara sus datos en `sessionOutcome`.
4. Si se descartan: `ResetTo(before)` y no sube nada. Si no: sube con `infra` y devuelve los commits para el comentario.
5. En `decidir-fase` y `respuestas-*`, después de subir, `ResetTo(<HEAD traído>)`: sus cambios sin commit se tiran para que no los suba el `CommitLeftovers` de la sesión siguiente.

Es el único sitio desde el que un commit del sandbox llega a GitHub.

**Push de `issue-N` rechazado en `land`** (`ErrRejected`: alguien ha subido a la rama durante la vuelta; o `*git.PushRefusedError`: protección de rama, hook o falta de `workflow`): no se fuerza ni se mezcla nada sin comprobar. Se descartan los commits de la sesión (`ResetTo(before)`) y es un `*failure{"push rechazado"}` o `*failure{"push rechazado por GitHub: <mensaje>"}` (este no se reintenta en la vuelta); la vuelta siguiente trabaja sobre lo que haya en `origin/issue-N`. Se pierde el trabajo de esa sesión y el proceso sigue coherente (principio 12). Guardar los commits en el sandbox no serviría de nada: la vuelta siguiente lo deja en `origin/issue-N` (3.11, `Prepare`).

```go
// sessionOutcome is what one agent session left: runAgent fills it, land and the caller read it.
type sessionOutcome struct {
    session agent.Session   // vacía si no hubo salida de claude
    exit    sandbox.Exit
    result  json.RawMessage // structured_output ya validado; nil si falló
    fail    *failure        // timeout, rc, sin JSON, sin esquema...; nil si fue bien
    quota   bool            // cuota agotada (clase 3)
    line    telemetry.Line  // la línea de la sesión, que escribe land
}
func (f *factory) runAgent(ctx context.Context, t *turnCtx, kind agent.Kind, in agent.Input) (sessionOutcome, error) // error: solo infraestructura o ctx
```

Antes de la **primera sesión de la vuelta** (`fusionar` o `decidir-fase`), `work` llama a `Prepare(name, "issue-N", "refs/remotes/origin/issue-N")`, que deja el sandbox exactamente en `origin/issue-N` (3.11); en una vuelta de respuesta, igual con un sandbox nuevo. Si una orden de sbx da `ErrUnavailable` (ver 3.11: el 125 de `Run` o no poder lanzar sbx, o cualquier fallo de las demás órdenes, también un guion de git que falla dentro; *cambiado en la tarea 21 por decisión de la persona*), `factory` mira `Exists`: si sbx responde, `*failure` (el sandbox se ha borrado a mano o no se puede usar); si no, infraestructura.

`turnCtx` lleva lo que comparte una vuelta: issue, `carpeta_issue` (la calcula `work` o `respond`; queda vacía si no hay `issue-N` o si `respond` tolera las dos carpetas bajo una ronda `fallos`; *cambiado en la fase 2 por decisión de la persona*), `devSHA` (el commit de la rama de desarrollo que trae `fusionar`, para `forbidden` y `badMerge`), nombre del sandbox, número de vuelta, tipo de vuelta (`normal` o `respuesta`), si su línea `iniciada` sigue sin final, logger con `issue`, `telemetry.Log`, permisos cacheados y fase anterior.

**Vuelta de respuesta (6.3):** `respond` hace `Fetch` (sin crear `issue-N`), `issueFolder` y `readRound` (`lastRound` + `Editors` + `roundProblem`). Primero, el **cierre o descarte cortado** (`resumeCut`): si `lastRound` dice que después de la ronda ya hay «Cerrado», `finishClose`; si hay «Cerrado sin fusionar», el final de `discard`; si la ronda es `cerrar` y `pushedClose` ve la fusión subida, `finishClose` con el SHA de `origin/issue-N` que ha comprobado (paso 5). Si la última ronda es `fallos`, `readRound` mira el corte desde la última ronda que no es `fallos`, o desde la primera `fallos` si no hay otra (`scanRounds`, que salta ese tipo), con lo publicado después contado hasta el final, para que las rondas `fallos` de las vueltas que no consiguen terminarlo no lo tapen. Antes de `finishClose`, `closeOut` y `pushedClose`, `resumeCut` mira en la telemetría si hay una vuelta `respuesta`/`bien` posterior al último «Cerrado» o «Cerrado sin fusionar» (`closedLater`, con el margen `clockSkew` hacia atrás): si la hay, ese cierre terminó y el issue se ha reabierto, y no es un corte. *Cambiado en la tarea 32 por decisión de la persona.* Si no, y hay problema, publica `NotCollected` y mueve a Humano. Esa vuelta, y las de `ConflictMissing` y «Falta algo en tu respuesta» (`fallos` y `conflictos`), escriben la línea `respuesta`/`bien`: no son fallos de la fábrica, así que no cuentan para la ronda `fallos`. Ponen el tope a cero, pero el issue se queda en Humano y solo vuelve al bucle si la persona lo mueve a mano. Si no, sigue según `m.Kind`: `applyConflict`, `applyFailures` o `runAgent(AnswersDoubts|AnswersClose)` en un sandbox nuevo + `land` + `afterAnswer`. Si la sesión falla, `land` descarta sus commits, se borra el sandbox, la línea de vuelta es `fallo` y el issue **se queda en Respondido** sin comentar (la ronda sigue abierta y valiendo). El sandbox de una vuelta de respuesta se queda solo si el resultado es `Pendiente`; con `Cerrar` se borra siempre, también si la red de seguridad del cierre falla y el issue vuelve a Pendiente (especificación 8.8).

**Terminado y cierre (6.4, 6.5):** en `finish.go`.

- `terminated` hace la red de seguridad sobre `issue-N`, el comentario `Verification` y, si pasa, la ronda `cerrar` y borra el sandbox.
- `closeIssue` es un bucle de hasta tres intentos sobre los pasos 1–4. Paso 1: `MergeConflicts`; con conflictos, ronda `conflictos` «al cerrar» con esos ficheros (`ConflictData.AtClose`, `Files`); si no, `Detach`, `Merge`, `Push("HEAD", "issue-N")` y `SwitchDev`; un `ErrRejected` de ese push hace `SwitchDev` y otro intento (cuenta en los tres). Paso 2: `SquashCommit` con la copia de la telemetría en `<carpeta_issue>/telemetria.jsonl`; con `ErrEmptySquash`, si `pushedClose` ve la fusión subida (un `feat(#N)` posterior a la ronda), es un cierre cortado y se sigue en el paso 5; si no, `*failure{"nada que fusionar"}`. Paso 4: `ErrRejected` del push de la rama de desarrollo vuelve al 1; tres seguidos son `*failure`; `*git.PushRefusedError` es `*failure` sin más intentos. Usa la función `undo := func() { repo.ResetHard(ctx, "origin/"+rama) }` en cada salida con fallo antes del push. Después comprueba la fusión (`checkClose`: `Fetch` tras el push, ADR-117; el squash en la historia de `origin/<rama>` con `HasCommit` antes de `IsAncestor`, ADR-125; y `ChangedFiles(squash, origin/issue-N)` sin la copia de la telemetría) y apunta el SHA de `issue-N` comprobado. Un commit de otro subido a la rama de desarrollo justo después no la descuadra. Si no cuadra (el squash ya no está en `origin/<rama>`, o `issue-N` ha cambiado), abre directamente la ronda `fallos` (sin `undo`: la fusión ya está en GitHub y no se arregla sola). Si cuadra, `finishClose`. *Cambiado en la tarea 32 por decisión de la persona*: antes pedía `HEAD` = `origin/<rama>` y comparaba `origin/<rama>` con `issue-N`.
- `finishClose` es el paso 6 y se puede repetir. Orden: `Closed` (con `BranchKept` si `RemoteSHA(issue-N)` ya no es el SHA comprobado), `DeleteRemoteBranch` solo si `RemoteSHA(issue-N)` sigue en ese SHA (si ha cambiado entre el comentario y el borrado, se deja y se apunta en el log), `Remove` del sandbox, tarjeta a Hecho y, **lo último**, `Close`. Cada parte mira antes si ya está hecha, y lo hecho solo cuenta si es **posterior a la ronda** que se aplica (un «Cerrado» de un cierre anterior de un issue reabierto no cuenta). La usan `closeIssue` y el cierre cortado; en un cierre cortado el SHA comprobado es el de `origin/issue-N` en la comprobación del paso 5.
- `discard` hace `ClosedUnmerged`, borra el sandbox, Hecho y, lo último, cierre *not planned*; la rama remota se conserva. No hay rama local que borrar (3.9). Se puede repetir igual que `finishClose`.
- `bringDevBranch` sin conflicto: `Detach(origin/issue-N)`, `Merge(origin/<rama>)`, `Push("HEAD", "issue-N")` y `SwitchDev`. Si el push se rechaza (alguien ha subido a `issue-N` durante la vuelta, o una protección o un hook), se tira el merge con `SwitchDev` y es un `*failure`, igual que en `land`: la vuelta siguiente lo vuelve a intentar sobre lo que haya. Si `Merge` falla, `MergeAbort`, `SwitchDev` y `*failure`.
- `bringDevBranch` con conflicto: `Prepare` (si es la primera sesión), `StartMerge`, agente `fusionar`. Después, siempre en este orden: `MergeInProgress` → `AbortMerge` si quedó a medias (el merge no se ha resuelto) → `GitState` válido → `CommitLeftovers("[Fusionando] restos sin commit", "", before)` (sin commit vacío) → `land`. **Resuelto** lo decide `land` sobre lo traído (es donde se conoce): no hubo que abortar, `IsAncestor(devSHA, <traído>)` y `ConflictMarkers` no encuentra bloques en `ChangedFiles(before, <traído>)`. Si el merge quedó hecho pero con bloques, `land` lo marca `badMerge` y se descarta (especificación 4.7, caso 6). Resuelto: push e informe con `MergeReport`. Sin resolver: `land` sube los commits que no son el merge (p. ej. `notas.md`), informe y ronda `conflictos` (con los ficheros con bloques en el propio comentario si se descartó).

**Conflicto (6.7):** `applyConflict` lee las casillas con `boxAnswer(body, "Ya está resuelto")`: «Cerrarlo sin fusionar» → `discard`; ninguna o las dos → `MissingAnswer` y Humano. Con «Ya está resuelto», `checkConflict` no hace otro `Fetch`: usa el de `respond` (`BranchExists` + `Fetch`, ADR-124) y el `origin/issue-N` que ha leído `readRound`; mira `IsAncestor(m.SHA, origin/issue-N)` (la persona no ha reescrito la rama), `IsAncestor(m.DevSHA, origin/issue-N)` y `ConflictMarkers` (solo bloques completos) sobre `ChangedFiles(m.SHA, origin/issue-N)`. Con todo bien, publica `ConflictCollected` y mueve a Pendiente. Si no, publica `ConflictMissing` y mueve a Humano.

**Tope (6.8):** se mira en `work` después del `Fetch` del paso 7, para que la marca lleve el SHA actual de `issue-N`. `telemetry.TurnsSinceAnswer` cuenta las vueltas `normal` buenas desde la última vuelta de `respuesta` buena: vuelve a cero cuando la persona responde una ronda y sobrevive a un reinicio. En `tope_vueltas`, publica `TopeRound` con la fase y el motivo del último comentario `### Fase` de la fábrica, mueve a Humano y escribe la línea final `normal`/`bien`.

**Tablero desaparecido (6.9):** las operaciones del tablero (`Cards`, `AddCard`, `SetColumn`) van por `boardOp`: con `*github.BoardGoneError`, vuelve a llamar a `EnsureBoard` en la misma vuelta, guarda el `Board` nuevo y repite la operación una vez. Si vuelve a fallar, es infraestructura y el log dice qué falta (proyecto, campo `Status` u opción).

**Fallos (6.9):** en `failures.go` (sección 7). La marca de la ronda `fallos` lleva el SHA de `origin/issue-N`, que siempre existe porque el paso 7 (crear la rama) va antes que todo lo que puede fallar en el issue; si aun así no existe en GitHub (la persona la ha borrado), lleva el de `origin/<rama>`, desde el que la vuelta siguiente la volverá a crear, así que «el SHA o un descendiente» se sigue cumpliendo (especificación 6.6).

### 7. Errores, reintentos y esperas

Cuatro clases, sin sentinelas de más. Ante la duda se elige la que menos riesgo tiene: no subir nada sin comprobar y no invalidar una ronda.

1. **Fallo de la vuelta en un issue** (tipo sin exportar de `factory`):
   ```go
   type failure struct {
       reason string // "timeout", "rc 1", "sin JSON", "sin esquema", "Error: <motivo>", "ficheros prohibidos: ...",
                     // "historia reescrita", "estado de git inválido", "varias carpetas de planes", "sandbox: <error>", "GitHub 422: ...",
                     // "push rechazado", "push rechazado por GitHub: <mensaje>", "push rechazado 3 veces", "nada que fusionar",
                     // "vuelta cortada" (solo al contar, 3.7), o el texto de cualquier otro error sin clase (asFailure)
   }
   func (e *failure) Error() string
   ```
   Lo crean `runAgent`, `land` (también con el push de `issue-N` rechazado o rehusado y con un estado de git inválido), `issueFolder`, `closeIssue`, `bringDevBranch`, la creación o el uso del sandbox del issue o de la red de seguridad (con `Exists` respondiendo), `infra` cuando GitHub devuelve `*github.PermanentError` o git `*git.PushRefusedError` (`closeCut` no lo convierte en fallo de vuelta: lo apunta y salta el issue; *cambiado en la tarea 25 por decisión de la persona*), y `asFailure` con **cualquier otro error sin clase** una vez elegido el issue (decisión 31 de este diseño), y `afterCut` (`labeled`, antes de `work`/`respond`) cuando el issue lleva `fallos_max` fallos seguidos y el último es una vuelta cortada por una caída: no lanza nada, y con su `fallo` `recordTurn` abre la ronda (especificación 6.2 paso 12; *precisado en la tarea 33*). `work` y `respond` solo lo devuelven: los commits ya los ha subido o descartado `land` según `discardCommits`. La línea final la escribe un solo sitio, `recordTurn` (`failures.go`), que llama `labeled` con el error de `AddLabel`, `afterCut`, `work` o `respond` ya pasado por `asFailure`: con un `*failure` (`errors.As`) escribe la línea `vuelta` con `fallo` y `motivo` y, si hay `fallos_max` seguidos, abre la ronda; después **devuelve nil**: para el bucle la vuelta ha terminado. *Cambiado en la tarea 27*: antes la escribían `work` y `respond` cada uno.
2. **Infraestructura:** errores de GitHub que no son `PermanentError` (5xx, red, 401 con `ErrUnauthorized`, cupo; `*github.BoardGoneError` después del segundo intento de `boardOp`), `*git.RemoteError`, `sandbox.ErrUnavailable` con sbx sin responder (`Exists` falla) o de `BuildTemplate` (docker y el tar de la imagen, sin preguntar a `Exists`; precisado en la tarea 22), y los límites de las órdenes cortas. Es una lista cerrada: lo que no está aquí, con el issue elegido, es `*failure`. **No suben a `Run`**: cada operación que habla con fuera va envuelta en
   ```go
   // infra repite op hasta que sale, se acaba el contexto o el error no es de infraestructura.
   // Espera 1, 2, 5, 10, 10... min (con *github.RateLimitError, hasta Reset + 5 s) y no tiene el cerrojo de sbx mientras espera.
   func (f *factory) infra(ctx context.Context, what string, op func(context.Context) error) error
   ```
   Así la vuelta sigue donde estaba (subir, después comentar) y no hay vueltas perdidas. Con `--run-once`, en vez de esperar devuelve `errWouldWait`: `Run` hace entonces la misma limpieza que una parada por señal (`abandon`, sección 8: `MergeAbort` y `SwitchDev` si había un merge en HEAD separado, `ResetHard origin/<rama>` si había un squash sin subir, `sbx stop` del sandbox en curso y la línea final `cortada`; no sube nada; la etiqueta ya la ha quitado el `defer` de la vuelta, registrado antes de `AddLabel`, ADR-108; *cambiado en la tarea 25*) y `main` sale con 1 (especificación 2.1). Las operaciones se escriben para poder repetirse: `Push` mira antes `RemoteSHA`; `publish` mira antes si ya hay un comentario de la fábrica con ese mismo texto desde que empezó la operación (una respuesta perdida tras crearlo no lo duplica; *precisado en la tarea 27*: el texto se compara con los saltos de línea como `\n` y sin lo que sobra al final, y el principio de la operación se adelanta 10 s por si el reloj de la máquina va por delante del de GitHub); mover tarjetas, etiquetas, cerrar y borrar ramas son idempotentes.
3. **Cuota de Claude agotada** (`Session.QuotaExhausted()`): la sesión acaba; `land` trata sus commits como los de un fallo (los de `fase` y `fusionar` se suben sin informe, los demás se descartan), `work`/`respond` devuelven `errQuota`, `recordTurn` escribe la línea de vuelta `cuota` (no cuenta) y lo devuelve, y `Run` lo convierte en una espera con `backoff` antes de la vuelta siguiente.
4. **Fatal:** solo lo que devuelven `config.Load`, `lock.TryExclusive`, `brain.Load` (Brain inválido), `comment.New` y `Factory.Start` (`checkFatal`, un clon del Engine de otro repositorio y un error de git local sin clase en el clon que no se arregla volviéndolo a clonar). `main` escribe el error y sale con 1. **Dentro del bucle no hay errores fatales.**

   El error de git local sin clase es el que da `Start` al abrir, clonar o limpiar el clon del Engine y no es `*git.RemoteError` (infraestructura, se reintenta), `git.ErrLimit` ni ctx: un clon corrupto, sin permisos, el disco lleno… Antes de darlo por fatal, `Start` intenta arreglarlo **una vez**: vacía la carpeta del clon del Engine (`<carpeta_trabajo>/clon`, solo lo que hay dentro, nunca nada fuera de ella) y vuelve a clonar, apuntándolo en el log como WARN; después borra los sandboxes de la factoría (§6 «Arranque»). Si el arreglo también falla, es fatal. También es fatal, sin arreglo y sin tocar nada, un clon cuyo `origin` es otro repositorio. No se pierde nada: lo que haya sin subir en el clon es de una vuelta cortada y nunca se sube (especificación 4.7, caso 4). *Cambiado en la tarea 24 por decisión de la persona*: antes no se decía qué pasaba con ese error.

Reglas adicionales:

- **Comentario tras el push:** `publish` va dentro de `infra`, así que se reintenta hasta que sale, sin duplicarse. Nunca se guarda en disco.
- **Sin pánico:** `forbidigo` prohíbe `panic` y `log.Fatal` fuera de `main`.
- **Mensajes:** los errores llevan contexto en español y se registran una sola vez, en el punto donde se deciden (no se registra y se devuelve a la vez). `infra` registra cada espera con su motivo.

### 8. Concurrencia, señales y tiempos

- **Contexto de punta a punta:** `main` crea `ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGTERM, os.Interrupt)`. Todo lo que hace E/S lo recibe. Las esperas usan `select` con `ctx.Done()` y `time.After`, nunca `time.Sleep` (`forbidigo`).
- **Parada (6.10):** al cancelarse `ctx`, `proc` mata el grupo de procesos de la orden en curso. `factory` ve `ctx.Err()` y hace la limpieza con `cleanup := context.WithoutCancel(ctx)` y un límite de 2 minutos, en este orden: primero el clon (`cleanClone`: `MergeAbort` y `SwitchDev` si había un merge en HEAD separado, `ResetHard origin/<rama>` si había un squash sin subir), después `sbx stop` del sandbox de la vuelta en curso, si la hay (lo de dentro no muere al matar `sbx exec`), y por último, si la vuelta tiene su línea `iniciada` sin final, escribir la línea final `cortada`. El clon va primero porque es git local y rápido, y con sbx colgado el `Stop` se comería el límite; con `errQuota`, `Run` sigue sin pasar por `Start`, así que el clon tiene que quedar limpio. El `Stop` va sin el cerrojo del daemon, fuera de `infra` y sin `boxErr`: un fallo es un WARN. Se hace siempre que haya vuelta en curso, también con `errQuota` y `errWouldWait`; una vuelta que ha acabado bien ya no está en curso (*precisado en la tarea 33*). La línea `cortada` (no cuenta ni corta las cuentas: una parada limpia no es culpa del issue; especificación 9.3). **No sube nada** (especificación 4.7, caso 4); lo que quede en el sandbox lo deshace la limpieza del arranque siguiente o el `Prepare` de la vuelta siguiente. Después sale `Run` con nil, `main` suelta los cerrojos (`defer`) y termina con 0. La etiqueta del issue en curso no la quita `abandon`: la quita el `defer` de la vuelta, registrado antes de `AddLabel`, con `context.WithoutCancel`, en toda salida (ADR-108; *cambiado en la tarea 25*). Esta limpieza es la función `abandon` de `cleanup.go`, y `Run` la llama **siempre** que `turn` acaba con error: con `errWouldWait` (`--run-once`, `main` sale con 1), con `errQuota` (la línea final ya es `cuota`, así que no escribe `cortada`) y con cualquier error antes de elegir issue (no hay vuelta abierta). Así ninguna salida de `turn` deja una vuelta a medias.
- **Grupos de procesos:** cada orden lleva su propio grupo (`Setpgid`). Esto mata a los nietos, evita que un Ctrl+C en la terminal llegue a los hijos (lo gestiona el Engine) y, como stdin es `/dev/null`, no hay SIGTTIN.
- **Límites (8.5):**
  - dentro del sandbox, `timeout <s>`;
  - en el host, `Limit = s + 300s` y `Grace = 60s`;
  - 124 → timeout; con `LimitHit`, timeout con cualquier código (un 137 sin `LimitHit` es un SIGKILL dentro; cambiado al implementar la tarea 04: antes, «137 → timeout solo con `LimitHit`», que dejaba sin `Stop` a un sbx que sale con 0 o 143);
  - con timeout, `sbx stop`.
  - Las órdenes cortas (git, sbx ls, docker) llevan un límite propio razonable (5 min; 60 min para `docker build`). Pasarlo es un error de infraestructura.
- **Cerrojos:**
  - repositorio: exclusivo sin espera, todo el proceso;
  - daemon (decisión 10, especificación 8.6): `Shared` desde el paso 1 de la vuelta hasta el final de la parte que usa sandboxes, **soltado mientras `infra` espera** y vuelto a coger antes de reintentar. `DaemonNeedsRestart` se mira **sin** cerrojo; si hace falta reiniciar (al empezar la vuelta o porque una orden de sbx ha fallado por eso), se coge `Exclusive` (espera a que las demás factorías acaben esa parte o se pongan a esperar), **se vuelve a mirar `DaemonNeedsRestart`** (otra factoría puede haberlo reiniciado mientras se esperaba; así no hay dos reinicios seguidos), se reinicia solo si sigue haciendo falta, se suelta y se coge `Shared`;
  - plantilla: `Exclusive` mientras se construye. Al conseguirlo se vuelve a mirar con `TemplateAge` si la etiqueta con ese hash existe **y** no tiene más de 7 días; solo entonces no se construye otra vez (mirar solo si existe impediría reconstruirla por edad, porque la etiqueta vieja ya existe).
- **Goroutines:** solo en `proc` (copia de tuberías y temporizador del grupo) y en `signal.NotifyContext`. `factory` es secuencial y no tiene mutex.

### 9. GitHub

Ver 3.10. Además:

- **Por vuelta, una sola lectura del tablero:** `Cards` + `OpenIssues` (REST, paginado de 100, `issue_dependencies_summary` incluido, sin PR). Con eso se sincroniza, se limpia y se elige.
- **Paginación** con `ListOptions{PerPage: 100}` y `resp.NextPage` en REST, y `pageInfo` en GraphQL. Los comentarios siempre paginados.
- **Comentarios de la fábrica:** `comment.IsFactory(c.Body, c.Author, account.Login)`: de la cuenta del token **y** con la marca en la primera línea. Nunca se filtra solo por la cuenta: los comentarios de esa cuenta sin la marca son de la persona (que puede usar la misma cuenta) y entran como respuestas y comentarios posteriores de la ronda (especificación 2.2, decisión 50). Lo que va a `entrada.json` pasa por `comment.Strip`.
- **Ediciones:** se filtran con `Editors` y `canWrite` (caché por vuelta). `ghost` nunca tiene permiso.
- **El token** solo está en `rateTransport` y en el entorno de cada orden git. `config.Secret` impide que salga en `fmt` o `slog`. El log pasa además por el `Replacer`. La telemetría no tiene ningún campo donde pueda ir.

### 10. git y sbx

- git en el host: ver 3.9 (exec, token en `GIT_CONFIG_*`, solo avance rápido y sin opciones de forzar, `merge-tree --write-tree` para saber si hay conflicto sin tocar el árbol).
- Del sandbox al host: `Wake` (`sbx exec <n> true`) y después `git fetch --refmap= sandbox-<n> refs/heads/issue-N` y el SHA de `FETCH_HEAD`, comparado con el HEAD de antes de la sesión. Sin `--refmap=`, git actualizaría `refs/remotes/sandbox-<n>/issue-N` con el refspec del remoto (que lleva `+`); con él no se guarda en ninguna ref, así que un descarte nunca obliga a forzar nada. El host nunca hace `fetch` en una rama que tiene sacada.
- Del host al sandbox: dentro, `git fetch /run/sandbox/source refs/remotes/origin/issue-N` y `ResetTo(FETCH_HEAD)`: cancelar operaciones a medias, `reset --hard`, `clean -dx`, `switch` (o `switch -c` si la rama no existe en el sandbox) y dejar la rama en ese commit. Sin `merge --ff-only`, que fallaría para siempre si la persona rehace `issue-N`. Para la red de seguridad, `fetch` + `switch` en un sandbox nuevo: la rama de desarrollo ya existe en su clon y se usa sin `-c`; una rama que no exista, con `switch -c` (precisado en la tarea 21).
- sbx siempre con `--no-input` y sin terminal. La red, solo por sandbox, más las denegaciones de GitHub.

### 11. Configuración, log, telemetría y carpeta de trabajo

- `dirs` en `factory`: `clon/`, `logs/` e `issues/<N>/` (con `telemetria.jsonl`, `verificar.log` con la salida de la última red de seguridad y `sesiones/`), creadas en `Start` con 0700 (especificación 9.1).
- Cada sesión deja en `issues/<N>/sesiones/` `<AAAAMMDD-HHMMSS>-<tipo>.entrada.json`, `.json` (stdout de claude escrito según llega; lleva el `structured_output`), `.err` y `.txt` (`Session.Result`). El log apunta solo la ruta.
- La línea de telemetría de la sesión la escribe `land` al acabar cada sesión, también si falla, después de comprobar los commits y antes de subirlos: una respuesta `Humano` o `Cerrar` con commits sale ya como `sin esquema` (decisión 30). La línea `vuelta` `iniciada` la escribe `turn` al elegir el issue; la final (con `tipo` y `resultado`), `recordTurn` desde `labeled` cuando acaban `work` o `respond`, también en los fallos (*cambiado en la tarea 27*), o `abandon` con `cortada`. La red de seguridad escribe la suya con `dentro_de_sesion: false`.
- La copia de la telemetría del squash va en `<carpeta_issue>/telemetria.jsonl`, con la `carpeta_issue` de la vuelta (la misma ruta que ignora `pushedClose`), y es la de ese momento: la red de seguridad del cierre queda en `issues/<N>/` y en el bloque de «Cerrado», no en git. La línea final de la vuelta del cierre solo queda en `issues/<N>/`: se escribe después de componer «Cerrado», y las tablas no cuentan las líneas `vuelta` (tampoco la `iniciada` que sí lleva la copia).
- «Cerrado» se compone después de la sesión de respuesta y de la red del cierre, así que ya las incluye: `f.texts.Closed(comment.ClosedData{..., Telemetry: telemetry.ClosedBlock(lines, folder)})`.

### 12. Textos nuevos o cambiados (aceptados por la persona)

**La persona ha aceptado estos textos** (2026-12-04, decisión 29 de la especificación). Al implementar el paso 7 de la sección 15 se generan los golden files a partir de ellos; no hace falta otra revisión.

Van en `engine/internal/comment/templates/`. Aquí se muestran sin las dos líneas de marcas, que pone `comment.Round` (la marca de ronda, siempre en la segunda línea) o `comment.Publish`. `<...>` son datos.

**Párrafo «Cómo responder»** (dudas, tope, cerrar, conflictos, fallos: va en todas las rondas). Desaparece «O, si lo prefieres, con Claude»:

> Para responder desde GitHub: marca **una casilla por pregunta** en este comentario; si eliges «<casilla que pide comentario>», escribe un comentario tuyo <qué lleva>. Cuando acabes, **mueve la tarjeta a Respondido**.

**Ronda `dudas`:**

````markdown
### Dudas: falta tu respuesta
@<persona>, hay dudas que solo puedes responder tú. Para responder desde GitHub: marca **una casilla por pregunta** en este comentario; si eliges «Otra», escribe un comentario tuyo con una línea `D-nn: ...` por duda. Cuando acabes, **mueve la tarjeta a Respondido**.

#### D-01 · <pregunta>

<contexto>

- [ ] <opción recomendada> (recomendada)
- [ ] <otra opción>
- [ ] Otra: la escribo en un comentario `D-01: ...`

- **Respuesta recomendada**: <...>
- **Descartado**: <...>
- **Abierto**: <...>
````

**Ronda del tope:**

````markdown
### Tope de vueltas
@<persona>, la fábrica lleva <tope_vueltas> vueltas en este issue desde tu última respuesta sin terminarlo y no sigue sin ti. La última fase ha sido <fase>: <motivo>. Para responder desde GitHub: marca **una casilla**; si eliges «Cambiar el plan» u «Otra», escribe un comentario tuyo con una línea `D-tope: ...`. Cuando acabes, **mueve la tarjeta a Respondido**.

#### D-tope · ¿Qué hace la fábrica con este issue?

- [ ] Seguir otras <tope_vueltas> vueltas (recomendada)
- [ ] Cambiar el plan (lo explico en un comentario `D-tope: ...`)
- [ ] Cerrarlo sin fusionar (la rama `issue-<N>` se conserva en GitHub)
- [ ] Otra: la escribo en un comentario `D-tope: ...`
````

**Ronda `cerrar`:**

````markdown
### Terminado: falta tu revisión
@<persona>, la fábrica da este issue por terminado y todas las pruebas pasan en un clon limpio. Revísalo antes de fusionarlo en `<rama>`: [la comparación <rama>...issue-<N>](https://github.com/<dueño>/<repo>/compare/<rama>...issue-<N>). Si quieres cambiar algo tú, sube tus commits a `issue-<N>` antes de responder: el cierre vuelve a pasar todas las pruebas con ellos.

**Commits**:
- <sha> <asunto>

**Cambios**:
```
<git diff --stat origin/<rama>...issue-<N>>
```

**Mensaje de la fusión**: `feat(#<N>): <título>`. Al cerrar, se trae `<rama>`, se hace `git merge --squash`, se vuelven a pasar todas las pruebas antes del push y se cierra el issue.

- [ ] Acepto cerrar
- [ ] Que la fábrica siga (lo explico en un comentario)

Para responder desde GitHub: marca **una casilla**; si eliges «Que la fábrica siga», escribe un comentario tuyo con lo que quieres que haga. Cuando acabes, **mueve la tarjeta a Respondido**.
````

**Ronda `conflictos`** (traer la rama de desarrollo, o «al cerrar»):

````markdown
### Conflicto: falta tu ayuda
@<persona>, <al traer | al cerrar, al traer> `<rama>` (en <sha dev corto>) a `issue-<N>` hay conflictos que la fábrica no ha sabido resolver. <al traer, con notas: Lo que ha visto está en `<carpeta_issue>/notas.md`. | al cerrar, o con un merge que quedó con marcas: Chocan estos ficheros:>
<- `<fichero>` (uno por línea; solo al cerrar o con un merge descartado)>

Esto se resuelve a mano, con tu git:

```
git fetch origin
git switch issue-<N>          # si no la tienes: git switch -c issue-<N> origin/issue-<N>
git merge --ff-only origin/issue-<N>
git merge <SHA completo de la rama de desarrollo>
# resuelve los conflictos, y después:
git add <ficheros>
git commit
git push origin issue-<N>
```

Súbelo con un push normal, encima de lo que ya hay: la fábrica necesita que `issue-<N>` siga partiendo de <sha issue corto>.

- [ ] Ya está resuelto
- [ ] Cerrarlo sin fusionar (la rama `issue-<N>` se conserva en GitHub)

Para responder desde GitHub: marca **una casilla** y **mueve la tarjeta a Respondido**. Con «Ya está resuelto», la fábrica comprobará que `issue-<N>` parte de <sha issue corto>, que contiene <sha dev corto> y que no quedan bloques de conflicto (`<<<<<<<` … `=======` … `>>>>>>>`), y seguirá: la vuelta siguiente lo compilará y probará.
````

**Conflicto recogido:**

```markdown
### Conflicto recogido
- **Rama**: issue-<N> en <sha corto>, que ya contiene <sha dev corto> de `<rama>`.
- **Siguiente**: la fábrica sigue; la próxima vuelta lo compilará y probará.
```

**Conflicto sin recoger** (vuelve a Humano, misma ronda):

```markdown
### Falta algo en tu conflicto
@<persona>, en <URL de la ronda>, `issue-<N>` (en <sha corto>) todavía no está listo:
- ya no parte de <sha issue corto>, el commit de la ronda: se ha reescrito la rama. Recupera ese commit en `issue-<N>`.
- no contiene <sha dev corto> de `<rama>`: falta `git merge <SHA completo>` y su push.
- quedan marcas de conflicto en `<fichero>` (líneas <n>, <m>).

Corrígelo, sube `issue-<N>` y vuelve a mover la tarjeta a **Respondido**.
```

**Respuesta no recogida.** El cierre es siempre el mismo; cambia el motivo:

```markdown
### Respuesta no recogida
@<persona>, no he recogido tus respuestas: <motivo>. Mueve la tarjeta a **Pendiente** si quieres que la fábrica siga; si hace falta, abrirá una ronda nueva.
```

Motivos:

- «no hay ningún comentario de la fábrica que abra una ronda»;
- «la marca de la última ronda está mal formada»;
- «la última ronda ya se aplicó» (después de ella la fábrica ya ha publicado su resultado; decisión 40 de la especificación);
- «la última ronda es del issue <M>, no de este»;
- «el comentario de la ronda lo ha editado @<login>, que no tiene permiso de escritura»;
- «`issue-<N>` ha cambiado desde la ronda (la ronda es de <sha> y la rama está en <sha>)» (dudas);
- «`issue-<N>` ya no parte de <sha>, el commit de la ronda» (cerrar, fallos).

**Ronda `fallos`:**

````markdown
### Fallos: falta tu ayuda
@<persona>, la fábrica ha fallado <fallos_max> vueltas seguidas en este issue y no lo vuelve a intentar sin ti. Si sabes arreglarlo, puedes subir antes tus commits a `issue-<N>`. Para responder desde GitHub: marca **una casilla** y **mueve la tarjeta a Respondido**.
<si fallaba al aplicar tu respuesta a una ronda (de cualquier tipo, también `conflictos` y `fallos`; *cambiado en la tarea 32 por decisión de la persona*):> Tus respuestas a <URL de la ronda> no se han aplicado; con «Reintentar», si siguen haciendo falta, la fábrica abrirá otra ronda.

| Vuelta | Fecha | Sesión | Fallo |
| ---: | --- | --- | --- |
| <v> | <dd-mm hh:mm> | <sesión> | <timeout (7200 s) · rc 1 · sin JSON · sin esquema · Error: <motivo> · ficheros prohibidos: <lista> · historia reescrita · estado de git inválido · varias carpetas de planes · sandbox: <error> · GitHub 422: <mensaje> · push rechazado · push rechazado por GitHub: <mensaje> · push rechazado 3 veces · nada que fusionar · vuelta cortada · <otro error> |

**Lo último de la salida** (vuelta <v>, <sesión>):
```
<últimas 20 líneas de .txt o, si no hay, de .err>
```

- [ ] Reintentar
- [ ] Cerrarlo sin fusionar (la rama `issue-<N>` se conserva en GitHub)
````

**Variante de la ronda `fallos` cuando la fusión ya subida no cuadra** (cierre, paso 5; la abre el Engine al momento, sin esperar a `fallos_max`). Sustituye el primer párrafo y la tabla:

```markdown
@<persona>, he subido la fusión de este issue a `<rama>` (<sha corto> feat(#<N>): <título>), pero al comprobarla no cuadra: <qué no cuadra: la fusión ya no está en `origin/<rama>` | la fusión e `issue-<N>` se diferencian en <ficheros>> (*cambiado en la tarea 32 por decisión de la persona*). No toco `<rama>` sin ti. Revísala y arréglala tú en `<rama>` si hace falta. Con «Reintentar» el issue vuelve a Pendiente y la fábrica sigue trayendo `<rama>` tal como esté; con «Cerrarlo sin fusionar» lo cierra sin tocar más `<rama>`.<si se diferencian en ficheros:> Pero la fusión ya está en `<rama>`: si dejas `issue-<N>` igual que ella o llevas esos cambios a `<rama>`, la fábrica termina el cierre marques lo que marques.
```

**Falta algo en tu respuesta (fallos y conflictos):**

```markdown
### Falta algo en tu respuesta
@<persona>, en <URL de la ronda>: hay que marcar una sola casilla, «<Reintentar | Ya está resuelto>» o «Cerrarlo sin fusionar», y <no hay ninguna marcada | están marcadas las dos>.

Corrígelo allí y vuelve a mover la tarjeta a **Respondido**.
```

**Reintentar aplicado:**

```markdown
### Reintentar
- **Desde**: <URL de la ronda>
- **Siguiente**: la fábrica vuelve a intentarlo; la cuenta de fallos empieza de cero.
```

**Cerrado sin fusionar:**

```markdown
### Cerrado sin fusionar
- **Motivo**: lo has pedido en <URL de la ronda>.
- **Rama**: `issue-<N>` se conserva en GitHub, en <sha corto>.

<!-- factory:telemetria -->
...
```

Los textos que no cambian (`### Fase`, «Informe de vuelta», `### Verificación`, `### Cerrado`) salen de la especificación y de `formatos.md`. «Cerrado» añade la línea `- **Rama**: ...` de la especificación (6.5): borrada, o conservada porque ha cambiado después de la comprobación. El informe de `Fusionando` (`MergeReport`) es el «Informe de vuelta» con la fase `Fusionando` y en **Ha surgido** `conflicto resuelto: <ficheros>` o `conflicto sin resolver: <ficheros y por qué>`.

### 13. Pruebas

- **Unitarias de tabla** (stdlib `testing` y `go-cmp` para los diffs) en:
  - `config`: campos que faltan, defectos, desconocidos;
  - `brain`: `Load` sobre `fstest.MapFS`, `Slug`, nombres reservados y `{fase}`; además una prueba que carga **el Brain embebido real** y la que compara la copia de `k-wiki-*`;
  - `agent`: `ParseOutput` con salidas reales de claude guardadas en `testdata/` (objeto suelto, array, sin resultado, error_max_turns, y una de cuota construida a mano), `Decode` válido e inválido por tipo y la coherencia esquema↔struct;
  - `telemetry`: `NextTurn` (también con una `iniciada` sin final), `ConsecutiveFailures` (con líneas `cuota` y `cortada` entre medias, que no cuentan ni cortan; una `iniciada` sin final en medio cuenta como `vuelta cortada`; la última `iniciada`, la de la vuelta en curso, no cuenta), `TurnsSinceAnswer` (vuelve a cero tras una respuesta, no cuenta fallos, `iniciada`, `cuota` ni `cortada`), líneas rotas, límite de 60 000 bytes;
  - `comment`: `ParseMarker`/`String` ida y vuelta (también la marca de `conflictos` con dos SHA), sus tres estados (sin marca, válida, mal formada) y que una marca fuera de la segunda línea no cuenta; `IsFactory` (un comentario de la cuenta del token sin la marca no es de la fábrica), `KeepsRound`, `Closing`, `TestTemplatesParse` (sobre `New`) y que ningún texto que no escribe el Engine (campos de agente, salida de `proyecto.sh`, salida de sesión, asuntos de commit, nombres de fichero, mensajes de GitHub) con `<!--` sale en ninguna plantilla;
  - `sandbox` y `config`: nombres con el hash siempre (`a-b/c` y `a/b-c`, `my.repo` y `my-repo` dan prefijos distintos) y recorte que conserva el hash;
  - `factory`: las funciones puras de la tabla de la sección 6.
- **Golden files** (`testdata/*.golden`, flag `-update`): cada plantilla de `comment` y `telemetry.ClosedBlock`. Los goldens de los textos de la sección 12 (aceptados) son lo que vería la persona.
- **`proc` real:** `sh -c 'sleep 100 & sleep 100'` comprueba que el límite mata el grupo entero; SIGTERM ignorado acaba en SIGKILL; con stdin `nil`, `[ -t 0 ]` es falso.
- **`git` real:** repositorio bare de «origin» y clon en `t.TempDir()`. Cubre `Clone` con `--branch` (la única rama local es la de desarrollo), merge limpio y con conflicto, `MergeConflicts` (con la lista de ficheros), squash con fichero extra y squash vacío (`ErrEmptySquash`), `ResetHard` con HEAD fuera de la rama de desarrollo (error), push rechazado (`ErrRejected`), push rehusado por un hook `pre-receive` del bare (`*PushRefusedError` con su mensaje), `ConflictMarkers` (un bloque completo sí; una línea `=======` suelta no), `FetchSandbox` (después no existe ninguna `refs/remotes/sandbox-*`) y que el token no queda en `.git/config` ni en la URL (comprobado leyendo el fichero).
- **«Nada se fuerza»:** las pruebas de `git` ponen primero en el `PATH` un `git` falso (un guion en `t.TempDir()`) que apunta sus argumentos en un fichero y lanza el `git` real; así no hace falta ningún gancho ni un `proc.Runner` falso. Una prueba lee ese registro de todas las órdenes que lanza `Repo` y falla si alguna lleva `-f` o una opción que empiece por `--force` en cualquier subcomando, un refspec propio que empiece por `+`, `branch -D` o `switch -C`, o si `FetchSandbox` no lleva `--refmap=` (principio 12). Lo mismo para los guiones de git de `sandbox` (se comprueba su texto).
- **`github` con `httptest.Server`:** respuestas REST y GraphQL grabadas. Comprueba la consulta enviada (texto y variables), la paginación, `*RateLimitError` desde las cabeceras, que `X-OAuth-Scopes` se lee bien (falta `workflow` → error al arrancar), el 404 de `BranchExists` (false) y de `Permission` (`none`), el 401 con `ErrUnauthorized` y `*BoardGoneError` con un `NOT_FOUND` del proyecto. No se mockea go-github: se le da otro `BaseURL`.
- **`factory` con fakes:** `fakeGitHub` en memoria (issues, comentarios, tarjetas, permisos) y `fakeSandboxes` (cada «agente» es una función de prueba que hace commits en un repositorio local expuesto como remoto `sandbox-<n>` y devuelve un JSON), sobre **git real**. Escenarios:
  - vuelta de fase feliz (comprobando el orden push→comentario);
  - Humano con dudas;
  - Terminado→red bien→ronda cerrar;
  - respuesta Pendiente, Humano con commits y Cerrar con commits (se descartan), y Cerrar→cierre;
  - respuesta cuya sesión falla después de hacer un commit: no se sube nada, el issue sigue en Respondido y la ronda sigue valiendo en la vuelta siguiente;
  - ficheros prohibidos e historia reescrita (se descartan); fallo de `decidir-fase` con commit (se descarta); fallo de `fase` con commits (se suben sin informe);
  - push rechazado dos veces y bien a la tercera; tres veces (fallo);
  - cierre cortado tras el push (la vuelta siguiente solo termina el paso 6, sin agente) y fusión que no cuadra (ronda `fallos`);
  - 3 fallos→ronda fallos→Reintentar;
  - conflicto respondido bien, sin el commit de desarrollo, con marcas y con la rama reescrita;
  - tope, y que vuelve a cero tras responder la ronda del tope aunque sea el único issue;
  - GitHub caído a mitad de la vuelta (se espera y se sigue en la misma operación; el comentario no sale duplicado si el primer intento sí se creó);
  - 422 de GitHub (fallo de la vuelta, no espera infinita);
  - sandbox que no se crea con sbx vivo (fallo del issue) y con sbx caído (infraestructura);
  - cuota agotada (línea `cuota`, no cuenta);
  - limpieza al arrancar (no sube nada; resetea los del bucle, borra los demás);
  - parada por señal a mitad de agente (no sube nada; la línea final es `cortada`);
  - `--run-once` con una comprobación que espera (sale con 1).
  - ronda ya aplicada: «Acepto cerrar» con la red del cierre que falla (issue a Pendiente) y la persona que mueve la tarjeta otra vez a Respondido → «Respuesta no recogida: la última ronda ya se aplicó», sin fusionar nada; una ronda con «Falta algo en tu respuesta» después sigue abierta;
  - respuesta `Humano` de `respuestas-*` sin el título `### Falta algo en tu respuesta` (sin esquema) y `Pendiente` con ese título (sin esquema);
  - comentarios de la persona con la cuenta del token (sin la marca) que se cogen como respuestas `D-nn:` y como posteriores de la ronda;
  - errores sin clase con el issue elegido (squash vacío sin `feat(#N)`, `Merge` del host que falla, error de `ls-tree` en `issueFolder`): línea `fallo`, cuenta para `fallos_max` y acaban en la ronda `fallos`; nunca suben a `Run`;
  - push de `issue-N` rechazado en el paso 1 del cierre: `SwitchDev` y otro intento, que cuenta en los tres; push rehusado por un hook (fallo con el mensaje, sin reintentar);
  - sandbox con estado sucio al empezar la vuelta (cambios sin commit, rebase a medias, otra rama sacada, `origin/issue-N` rehecha por la persona): `Prepare` lo deja en `origin/issue-N` y la vuelta sigue; sesión que deja un rebase a medias u otra rama (fallo `estado de git inválido` y `ResetTo(before)`); cambios sin commit de `decidir-fase` que no suben con los restos de la fase;
  - sandbox borrado a mano (125 con sbx vivo: fallo del issue; con sbx caído: infraestructura);
  - agente que cambia `.claude/skills/do-proyecto/proyecto.sh` (prohibido y descartado); `fusionar` que trae el cambio de la persona en esa carpeta desde la rama de desarrollo (permitido);
  - `fusionar` que deja el merge hecho con bloques de conflicto: se descarta y la ronda lista los ficheros; `fusionar` resuelto con cambios sin commit (`[Fusionando] restos sin commit`, sin commit vacío);
  - ronda `conflictos`: «Ya está resuelto», «Cerrarlo sin fusionar» (descarte), ninguna y las dos («Falta algo en tu respuesta»); «al cerrar» con los ficheros en el comentario;
  - cierre cortado en cada punto del paso 6 (tras «Cerrado», tras borrar la rama, tras Hecho): la vuelta o la limpieza siguiente lo terminan y el issue se cierra lo último; issue reabierto con un «Cerrado» y un `feat(#N)` de un cierre anterior (no cuentan como hechos); rama `issue-N` que cambia después de la comprobación (se conserva y «Cerrado» lo dice);
  - vuelta cortada por una caída (una `iniciada` sin final): cuenta como fallo; parada por señal y `--run-once` que tendría que esperar escriben `cortada` y no cuentan; `Run` llama a `abandon` con cualquier error de `turn`;
  - tope mirado después del `fetch`: la marca lleva el SHA actual de `issue-N` y el texto la fase y el motivo del último `### Fase`;
  - tablero borrado con el Engine en marcha (`EnsureBoard` otra vez y la operación repetida una vez);
  - `--run-once` sin `do-proyecto` en la rama de desarrollo (sale con 1).

  Las esperas y el backoff se prueban con `testing/synctest`.
- **Integración** (`//go:build integration`, y además `SF_IT_SBX=1`): `sandbox` contra sbx real con una plantilla mínima (crear, red con denegación de GitHub, `Prepare` sobre un sandbox ya existente, `ResetTo` desde un rebase a medias y desde otra rama, `GitState`, exec con timeout 124/137, 125 con el sandbox borrado, cp por tar, borrar reglas).
- **De punta a punta** (`//go:build e2e`, `SF_E2E_CONFIG=<fichero>`): una vuelta con `--run-once` contra un repositorio de pruebas en GitHub.
- **No se mockea:** git, el sistema de ficheros, `proc`, la validación de JSON Schema, las plantillas ni el log.

### 14. Herramientas

- **Go:** la versión estable al implementar (≥ 1.25 por `testing/synctest`), con `go` y `toolchain` fijados en `go.mod`.
- **Formato:** `gofumpt` y `goimports` (como formatters de golangci-lint v2).
- **golangci-lint v2** (`.golangci.yml`):
  - por defecto: `errcheck`, `govet`, `staticcheck`, `unused`, `ineffassign`;
  - además: `revive` (exported, var-naming, receiver-naming), `errorlint`, `nilerr`, `bodyclose`, `noctx`, `contextcheck`, `interfacebloat` (máx. 10, 25 en `git/git.go`, `github/github.go`, `sandbox/sandbox.go` y `comment/comment.go`), `funlen` (80/50), `gocognit` (20), `unparam`, `usestdlibvars`, `gosec` (sin G204, porque se lanzan órdenes a propósito);
  - `depguard`: go-github y githubv4 solo en `internal/github`, `os/exec` solo en `internal/proc`, y el dominio sin infraestructura (sección 3);
  - `forbidigo`: `^panic$`, `^log\.`, `^time\.Sleep$` y `^fmt\.Print` fuera de `main`. Anclados: sin anclar, `log\.` casa también con `slog.` y prohíbe el log (comprobado con golangci-lint 2.15).
- **Sin Makefile:** `go build ./engine/cmd/software-factory`, `go test ./...`, `go test -tags integration ./engine/internal/sandbox`, `golangci-lint run`. Las órdenes van en el README.
- **Dependencias** (todas): go-github, githubv4, `santhosh-tekuri/jsonschema/v6`, `golang.org/x/sys`, `golang.org/x/text` y, en pruebas, `google/go-cmp`. Sin testify ni gomock.

### 15. Orden de implementación (pasos pequeños y verificables)

1. Esqueleto: `go.mod`, `brains.go`, `brain/java-angular/brain.json` y `plantilla/Dockerfile` (los de hoy), `.golangci.yml`, `main` con flags. Verificación: `go build`, `golangci-lint run`.
2. `config` + `config.Secret` + `logging`, con sus pruebas.
3. `proc` y `lock`, con pruebas de procesos y cerrojos reales.
4. `brain`: `Load`, `Slug`, tar y hash; prueba con el Brain embebido.
5. `agent`: esquemas v1, `Input`, resultados, `ParseOutput`. Comprobación manual en un sandbox con la plantilla: `claude -p ... --json-schema` da `structured_output`, y cómo sale la cuota agotada.
6. `telemetry`: escribir y leer, contar y `ClosedBlock`, comparando con la salida de `telemetria.sh` sobre un jsonl real.
7. `comment`: marcas y plantillas, con goldens de los textos de la sección 12 (ya aceptados).
8. `git`, con pruebas sobre repositorios reales.
9. `github`: cliente, `rateTransport`, REST, consulta de tarjetas, `EnsureBoard`, `SetIssueStatus`, con `httptest`. Prueba manual contra el repositorio de pruebas (tablero y proyecto de organización: *a comprobar*).
10. `sandbox`: CLI, nombres (comprobar el límite de sbx), red con denegación de GitHub, daemon, plantilla. Pruebas de integración.
11. `factory.Start` (6.1) con fakes.
12. `factory.work` sin conflictos (6.2), `infra` y `publish` (6.9), y `runAgent`/`land`/`discardCommits` (4.4–4.7).
13. Traer la rama de desarrollo y `fusionar` (6.2.8) y ronda `conflictos`.
14. Terminado, red de seguridad y ronda `cerrar` (6.4).
15. Vuelta de respuesta (6.3) con `respuestas-*`.
16. Cierre, cierre cortado y descarte (6.5).
17. Comprobación de conflicto (6.7), tope (6.8), fallos y ronda `fallos` (6.9), y `infra` con sus reintentos.
18. Parada por señal y limpieza (6.10, 6.1.10).
19. Adaptación de los skills del Brain al contrato (plan aparte) y prueba de punta a punta en el repositorio de pruebas.

## Decisiones

**Heredadas de `especificacion.md`** (ver allí, «Decisiones»), que condicionan este diseño:

- Tres partes, Engine en `agent-kit/software-factory/engine/` y Brains en `agent-kit/software-factory/brain/<tipo>/`, embebidos con go:embed, con `--brain` para uno local (decisiones 1 y 4).
- Sin Claude Code en el host; todo agente en un sandbox (2).
- El Engine es el único que toca GitHub y git en el host (3, 10).
- Contrato `do-proyecto` y red de seguridad sin Claude (5).
- `entrada.json` fuera del clon y salida tipada con esquema y `version`, validada por el Engine (6, 7).
- Informe de vuelta compuesto por el Engine (8).
- Comprobación de los ficheros que tocan los agentes y de que no reescriben la historia, y descarte de commits en los casos de 4.7 (9, 31).
- La historia no se reescribe nunca: nada se fuerza en git y, si hace falta, se pierde código antes que la coherencia (39). De aquí salen el principio 12 y las decisiones 22 y 23 de este diseño.
- Regla del SHA de la ronda y marca de `conflictos` con dos SHA (14, 32).
- Configuración JSON por factoría y línea de órdenes (15, 16).
- go-github para REST y githubv4 para GraphQL, consultas de bajo coste y caché de permisos por vuelta (17).
- Cerrojos flock por repositorio, daemon y plantilla (18).
- Nombres de sandbox (19), plantilla compartida por Brain (21), red con GitHub denegado (22) y vida del sandbox (23).
- Clasificación de fallos; la infraestructura reintenta la misma operación con esperas 1/2/5/10 y, con el cupo de GitHub agotado, `Retry-After` o `X-RateLimit-Reset`; cuota que no cuenta; ronda `fallos` (24).
- Carpeta de trabajo y telemetría versión 1 con los cambios de 9.3, con `tipo` y `resultado` `iniciada|bien|fallo|cuota|cortada` en las líneas de vuelta (27, 49).
- Tope contado con la telemetría (33), vuelta de respuesta que falla sin subir nada (34), cierre retomable (35), `--run-once` que sale con 1 en vez de esperar (36), `carpeta_trabajo` y `carpeta_issue` (37) y cerrojo del daemon suelto en las esperas (38).
- Ronda abierta solo hasta que la fábrica publica su resultado (40); todo error con el issue elegido es del issue (41); sandbox en `origin/issue-N` al empezar cada vuelta y estado de git comprobado tras cada sesión (42); `do-proyecto` intocable (43); todo texto que no escribe el Engine, saneado (44); push rehusado por protección o hook y scope `workflow` (45); issue cerrado lo último y lo «ya hecho» posterior a la ronda (46); hash siempre en los nombres (47); ronda `conflictos` con casillas (48); vuelta `iniciada` (49); comentarios de la cuenta del token sin marca, de la persona (50).
- Criterio general: **prima el menor riesgo de fallo**; y de la segunda revisión: **jamás se fuerza nada en git**, perder código es aceptable y romper la coherencia del proceso no.
- Los textos nuevos o cambiados se redactan aquí y los revisa la persona (29).

**De este diseño**, tomadas por el usuario (los números se citan en el Cuerpo):

1. **`go.mod` en `software-factory/`** y un único `brains.go` en la raíz con `//go:embed all:brain`. `go build` y `go install` funcionan solos, sin copias que se desfasen; las rutas de la especificación se respetan y un Brain nuevo es solo una carpeta.
2. **`k-wiki` copiado en el Brain**, con una prueba que falla si la copia se separa de `agent-kit/skills/global/k-wiki/`. El binario sigue siendo autosuficiente. *Cambiado en la tarea 38 por decisión de la persona*: antes eran dos skills, `k-wiki-read` y `k-wiki-update`.
3. **Identificadores Go en inglés** con un glosario en el README; comentarios, log y textos en español; nombres JSON en español (son el contrato).
4. **Funciones por paso, no máquina de estados explícita**, con las decisiones aisladas en funciones puras probadas con tablas. Lo importante es el orden de los efectos, que una tabla escondería.
5. **Validación con `santhosh-tekuri/jsonschema/v6`** y esquemas escritos a mano; el de `decidir-fase` se genera con el `enum` de las fases del Brain. Engine y Claude validan con el mismo esquema.
6. **Textos de los comentarios en plantillas `text/template` embebidas**, una por comentario, con golden files: la persona revisa Markdown, no Go.
7. **Cada paquete con comportamiento se usa a través de una interfaz definida en el propio paquete** (en `<paquete>.go`, solo la interfaz), con la implementación sin exportar y los constructores devolviendo la interfaz; las instancias se crean a mano en `main`, sin contenedor de inyección (wire, fx). Así un humano revisa qué ofrece cada paquete leyendo un fichero de pocas líneas en vez de la implementación entera. Por eso no se usa `ireturn`. Tomada por la persona al preparar la implementación (cambia la de «solo dos interfaces, `GitHub` y `Sandboxes`, en `factory`»). Fakes solo de `github.Client` y `sandbox.Sandboxes`: git se prueba real, el reloj con `testing/synctest`, `proc` con procesos reales; los fakes de git podrían mentir justo en lo delicado.
8. **Sin paquete `domain`**: `factory` usa los structs planos de `github`, `git` y `sandbox`; los tipos de go-github no salen de `internal/github` (`depguard`).
9. **Un fallo al crear o usar el sandbox se clasifica en el momento con `Sandboxes.Exists`** (`sbx ls`): si sbx responde es del issue (también si el sandbox ya no existe), si no es infraestructura. Sin nada en memoria (especificación 6.9).
10. **Cerrojo compartido del daemon durante toda la parte de la vuelta que usa sandboxes, suelto mientras `infra` espera**: un reinicio a mitad de un agente de dos horas lo pararía, y tenerlo durante una espera bloquearía el reinicio que la arreglaría (especificación 8.6 y decisión 38).
11. **La plantilla se mira al arrancar y al empezar cada vuelta** (sin agentes en marcha de esta factoría), para que un Engine de larga vida renueve Claude Code; si no se puede construir y hay una anterior, se sigue con ella.
12. **El contexto de construcción de la imagen es solo `plantilla/`**: cambiar un skill no reconstruye la imagen.
13. **Toda operación con fuera va dentro de `infra`** (salvo sincronizar el tablero, que solo apunta el fallo, especificación 6.2.3), que la repite hasta que sale; las operaciones se escriben para poder repetirse (`Push` mira `RemoteSHA`, `publish` no duplica). No hay vueltas perdidas ni comentarios pendientes.
14. **Log con un writer propio**: un fichero por día y borrado de los de más de 30 días, sin lumberjack.
15. **Herramientas**: Go estable (≥ 1.25), golangci-lint v2 con `depguard` y `forbidigo` (y la lista de la sección 14), gofumpt, sin Makefile.
16. **Bibliotecas auxiliares**: `golang.org/x/sys/unix`, `golang.org/x/text` y `go-cmp` en pruebas; sin testify ni gomock.
17. **Un campo desconocido en la configuración es un error al arrancar**: una errata en `tope_vueltas` pasaría desapercibida con el valor por defecto.
18. **El token llega a git con `GIT_CONFIG_COUNT`/`KEY`/`VALUE` en el entorno de cada orden**: no sale en `ps` ni en ficheros, y no hace falta ningún script.
19. **Un único punto por el que un commit del sandbox llega a GitHub: `land`**, con la decisión de subir o descartar en la función pura `discardCommits`. Así las reglas de 4.7 se prueban con una tabla y no hay otro camino que se las salte.
20. **`github` clasifica sus errores** (`RateLimitError`, `PermanentError`, resto): `factory` no mira códigos HTTP, y un 422 no se queda esperando para siempre.
21. **Todo texto que no escribe el Engine se sanea dentro de `comment`** (`Sanitize`), no en quien llama: lo de los agentes, la salida de `proyecto.sh` y de las sesiones, asuntos de commit, nombres de fichero y mensajes de GitHub.
22. **La historia no se reescribe nunca**: ni el Engine ni los agentes fuerzan nada en git (push solo de avance rápido; ni `-f` ni opciones `--force*` en ningún subcomando, sin `+` en los refspecs propios, sin `branch -D`, sin `switch -C`; `FetchSandbox` con `--refmap=`). Si algo solo saldría forzando, se descarta ese trabajo: perder código es aceptable siempre que todo el proceso siga coherente.
23. **Push de `issue-N` rechazado durante una vuelta**: se descartan los commits de la sesión y es un fallo del issue; la vuelta siguiente parte de lo que haya en `origin/issue-N`.
24. **Las respuestas no recogidas** («Respuesta no recogida», conflicto sin recoger, «Falta algo» de `fallos`) escriben la línea `respuesta`/`bien`: no son fallos de la fábrica. Ponen el tope a cero, pero el issue solo vuelve al bucle si la persona lo mueve.
25. **`comment.New()` devuelve un `comment.Texts`** con las plantillas, y los textos son métodos suyos; `main` lo crea y lo pasa a `factory.New`. Sin `MustParse` ni plantillas en variables de paquete (principio 9). `MergeReport` compone el informe de `Fusionando`, que `TurnReport` no podía.
26. **`Start` crea el `git.Repo`** (`Open` o `Clone`) después de `Account`, cuando ya conoce el autor por defecto; `New` no lo recibe. `Open`/`Clone` reciben la rama de desarrollo, `Clone` usa `--branch <rama>` (la única rama local) y `ResetHard` comprueba que HEAD está en ella. El clon va antes de las comprobaciones que miran `origin/<rama>` y `do-proyecto`.
27. **`FetchSandbox` con `--refmap=`**: sin él, `git fetch sandbox-<n> issue-N` actualiza `refs/remotes/sandbox-<n>/issue-N` con un refspec con `+` (comprobado en la máquina). Una prueba falla si alguna orden de `Repo` lleva `-f`, `--force*`, `+` propio, `branch -D` o `switch -C`, o si `FetchSandbox` no lleva `--refmap=`.
28. **`ResetTo` borra también lo ignorado** (`clean -dx`, decidido por la persona): prima no tener fallos espurios ni raros por restos de compilaciones anteriores sobre ahorrar tiempo; las cachés fuera del clon se conservan. `Prepare` deja siempre el sandbox en `origin/issue-N` con `ResetTo`, sin `merge --ff-only`, y si el sandbox ya existe le vuelve a poner red, identidad y denegaciones.
29. **Los esquemas de salida se copian al sandbox** (`~/factory/esquemas/`) junto a `entrada.json`: `contrato.md` remite ahí. Es lo más simple: una sola fuente, la que ya usa `--json-schema`, sin copias que se separen.
30. **La línea de telemetría de la sesión la escribe `land`**, después de comprobar los commits y antes de subirlos: así una respuesta `Humano` o `Cerrar` con commits queda como `sin esquema`, coherente con 9.3 de la especificación, y `discardCommits` no tiene que reescribir ninguna línea.
31. **Con el issue elegido, todo error sin clase es `*failure`** (`asFailure` en `work` y `respond`); `issueFolder` y el tope se calculan dentro de `work`/`respond`, después del `Fetch`; `Run` llama **siempre** a `abandon` cuando `turn` acaba con error. Ningún error repite un issue para siempre fuera de la cuenta de fallos.
32. **Tablero desaparecido**: `boardOp` llama otra vez a `EnsureBoard` y repite la operación una vez; si sigue fallando, infraestructura con log claro. `github` lo marca con `*BoardGoneError` para que no sea `*PermanentError` (no es culpa del issue).
33. **`git.Push` separa `ErrRejected`** (no es de avance rápido: se reintenta donde toca) **de `*git.PushRefusedError`** (protección, hook, scope): fallo del issue con el mensaje de GitHub, sin reintentar. El token necesita `workflow`.
34. **La ronda se lee con `lastRound`**: marca solo en la segunda línea (`ParseMarker` con tres estados), abierta mientras después solo haya comentarios de la fábrica con `KeepsRound`, y con «Cerrado»/«Cerrado sin fusionar» detrás como cierre o descarte cortado. El esquema de `respuestas-*` fija el título de `Humano` para que la ronda siga abierta solo cuando debe.
35. **Final del cierre y del descarte con el issue cerrado lo último** y la tarjeta a Hecho justo antes: una caída deja el issue abierto y lo recoge la vuelta siguiente (Respondido) o la limpieza (abierto en Hecho con «Cerrado»). La rama remota solo se borra si `RemoteSHA` sigue en el SHA comprobado. Lo «ya hecho» y el `feat(#N)` solo cuentan si son posteriores a la ronda.
36. **Vuelta `iniciada`**: `turn` escribe la línea al elegir el issue; `recordTurn`, desde `labeled`, la final (*cambiado en la tarea 27*); `abandon` escribe `cortada` en una parada limpia. `ConsecutiveFailures` cuenta una `iniciada` sin final como `vuelta cortada`.

## Documentación

`agent-kit` tiene wiki en `/agents_wiki/` (campo `wiki` de `agents.config.json`); lo de la Software Factory va en `/agents_wiki/software-factory/` y sus decisiones en `/agents_wiki/software-factory/ADR.md`. Esta arquitectura no escribe nada en ella: la wiki se va rellenando al implementar, con lo que no se vea en el código y las decisiones que no estén ya aquí (ver `orquestador.md`).

## Dudas pendientes

Ninguna. Quedan los puntos *a comprobar al implementar* del Contexto («Sin comprobar todavía») y la revisión de los textos de la sección 12 por la persona.

### Discrepancias con los planes anteriores

Ninguna abierta. Las que había ya están recogidas en `especificacion.md`:

- El campo `structured_output` de la salida de Claude Code y que sbx 0.55 permite denegar GitHub por sandbox (4.4, 8.2 y decisiones 7 y 22).
- De la segunda revisión, que cambió los dos documentos a la vez: dónde está el `Dockerfile` (ahora `brain/<tipo>/plantilla/Dockerfile` en los dos), la ruta del cerrojo (con `<hash>` y `.lock` en los dos), si la línea de vuelta del cierre entra en «Cerrado» (no: se escribe después, como decía este diseño), el orden del arranque (el clon antes de las comprobaciones que esperan), `clean -dx` (también lo ignorado; decisión de la persona) y el orden del final del cierre (issue cerrado lo último). La especificación manda; este diseño la sigue.

## Descartado

- **go-git en vez de exec de git:** sin merge de tres vías completo ni `merge-tree`; el comportamiento distinto al git de la persona sería una fuente de errores.
- **cobra o viper:** cuatro flags y un JSON; `flag` y `encoding/json` bastan.
- **Interfaz de reloj:** `synctest` lo prueba sin capas.
- **Interfaces en el paquete que las usa (lado del consumidor, lo habitual en Go):** dicen qué necesita cada paquete, pero repiten la misma interfaz en varios sitios y no dejan un fichero corto por paquete con lo que ofrece, que es lo que quiere revisar la persona.
- **Contenedor de inyección (fx, dig, wire):** con una decena de piezas, el montaje a mano en `main` se lee en un fichero y los errores salen al compilar.
- **Solo dos interfaces, `GitHub` y `Sandboxes`, en `factory`** (la decisión 7 de antes): obligaba a leer la implementación entera para saber qué ofrece un paquete.
- **Mocks generados (gomock, mockery) y testify:** fakes a mano más legibles; la biblioteca estándar basta.
- **Paquetes por capa (`domain`, `ports`, `adapters`, `usecases`):** separan por tecnología lo que se entiende por funcionalidad.
- **`cmd.Cancel` + `WaitDelay` para matar:** exec solo mata al padre, no al grupo. `WaitDelay` sí se usa, solo para dejar de esperar a las tuberías (§3.3).
- **Un goroutine por issue o workers:** la especificación excluye el paralelismo dentro de un Engine.
- **Guardar estado propio en disco o en memoria entre vueltas** (cola de comentarios, SHA de ronda, contador del tope, fallos al crear sandbox): lo excluye la especificación; todo sale de git, GitHub y la telemetría.
- **`docker build` sobre una carpeta temporal:** el contexto va por stdin como tar desde el `fs.FS`.
- **Leer el JSON de `result`:** se usa `structured_output`, ya validado; el texto es tan frágil como `FASE:`.
- **Varias versiones de esquema a la vez:** Engine y Brain van en el mismo binario.
- **Enlaces simbólicos para embeber el Brain:** go:embed no los sigue.
- **`go.mod` en `engine/` con un paso que copia `brain/` antes de compilar:** es un paso que se olvida y deja copias desfasadas.
- **Mover los Brains a `engine/brain/`:** cambia las rutas decididas en la especificación.
- **`go.mod` en la raíz de `agent-kit`:** mezcla el módulo con todo `agent-kit`.
- **Que el Engine lea `k-wiki-*` de `~/.claude/skills` en tiempo de ejecución:** ata el Engine a cómo está instalada la máquina.
- **Identificadores Go en español:** chocan con la biblioteca estándar y las bibliotecas que se usan.
- **Máquina de estados explícita** (tipo `State` y tabla de transiciones): añade una capa sin quitar ninguna prueba y esconde el orden de los efectos.
- **Generar los esquemas desde los structs (invopop/jsonschema):** el contrato dependería de etiquetas Go.
- **Validar sin biblioteca (`DisallowUnknownFields` + `Validate()`):** duplica en Go lo que ya dice el esquema.
- **Textos con `strings.Builder` en Go:** la persona tendría que leer Go para revisarlos.
- **Contar en memoria los fallos al crear el sandbox (`boxFails`) y el tope (`streak`):** se perdían al reiniciar; el tope se ponía a cero con cualquier otro issue y no tras su propia ronda, y como se coge siempre el más antiguo, un issue sin sandbox podía no llegar nunca a contarse y parar a los demás.
- **Reintentar la vuelta entera ante un fallo de infraestructura:** repite trabajo y, si el fallo es al comentar, deja commits sin informe; se reintenta la operación.
- **Dar por perdida la vuelta si no se puede comentar tras el push** (antes, decisión 13): el comentario se reintenta hasta que sale, sin duplicarse.
- **Subir lo que quede en un sandbox al arrancar o al parar:** no se sabe de qué sesión es ni si pasa las comprobaciones, y podría invalidar una ronda.
- **Cerrojo del daemon solo por orden `sbx`:** entre dos órdenes que dependen una de otra (copiar el Brain y lanzar el agente) un reinicio podría dejar el sandbox a medias.
- **Mirar la plantilla vieja solo al arrancar:** un Engine de larga vida no renovaría Claude Code.
- **Parar el Engine si no se puede reconstruir la plantilla y hay una anterior:** una plantilla vieja no es motivo para parar.
- **Todo el Brain como contexto de la imagen:** cambiar un skill reconstruiría la imagen.
- **lumberjack:** rota por tamaño, no por día.
- **Un campo desconocido en la configuración solo como aviso:** una errata pasaría desapercibida.
- **Token por `-c http.extraHeader` en la línea de órdenes o por `GIT_ASKPASS`:** el primero sale en `ps`; el segundo exige un script.
- **Makefile:** las órdenes son tres y van en el README.
- **Forzar en git (push forzado, fetch con `+`, `branch -D`, `switch -C`) en cualquier caso**, también para no perder trabajo: se prefiere perder código a romper la coherencia (decisión 22).
- **Guardar en el sandbox los commits de un push de `issue-N` rechazado**: su rama quedaría separada de `origin/issue-N` y cada vuelta siguiente fallaría sin culpa del issue.
- **Un `resultado` nuevo en la telemetría para las respuestas no recogidas**: cambiaría el formato fijado en la especificación; el issue ya se queda en Humano.
- **`MustParse` de las plantillas en una variable de paquete:** estado global (principio 9); `comment.New` devuelve un `Texts`.
- **Crear `git.Repo` en `main`:** el autor por defecto (la cuenta del token) solo se conoce tras `Account`.
- **`git fetch sandbox-<n> issue-N` sin `--refmap=`:** actualiza una ref de seguimiento con un refspec con `+`.
- **`merge --ff-only` para poner al día el sandbox:** falla para siempre si la persona rehace `issue-N`; `ResetTo` no falla.
- **Conservar lo ignorado en `ResetTo` (`clean -d` sin `-x`):** más rápido, pero un artefacto viejo (`target/`, `node_modules`) podría dar un fallo espurio u ocultar uno real.
- **Copiar o resumir los esquemas en `contrato.md`:** dos versiones del contrato que se separarían; se copian los mismos ficheros al sandbox.
- **Escribir la línea de la sesión en `runAgent` y corregirla después en `land`:** el fichero solo se escribe añadiendo; se escribe una vez, cuando ya se sabe todo.
- **Buscar la marca de ronda en todo el comentario:** una marca citada en el texto contaría como ronda.
- **Que la última ronda con marca valga siempre:** una ronda ya aplicada volvería a valer.
- **Marcar la ronda como usada editando su comentario:** sería escribir estado en GitHub con una edición que la persona también puede hacer; basta con mirar qué publicó la fábrica después.
- **Patrones de `forbidigo` sin anclar:** `log\.` prohíbe también `slog.`.

## Fuera de alcance

- Reescribir los skills del Brain `java-angular` (siguiente-fase, fases, fusionar, dudas, cerrar, planes desfasados): aquí solo se fija dónde van y su contrato. Será otro plan.
- Lo del PDF ya excluido en la especificación: servicio de systemd, `install`/`uninstall`/`list`, autoactualización, rama `factory-logs`, varias máquinas, parada remota, «mejor de n», paralelismo dentro de un Engine.
- Agentes que crean issues.
- Las mejoras de `prd2.md` no decididas.
- Empaquetado y publicación del binario (releases, goreleaser).
- El contenido del `proyecto.sh` de cada proyecto: el Brain solo trae un ejemplo.
