---
description: Diseño de las cinco capas no estrictas del Engine (Primitivas, Integraciones, Protocolos, Managers, SoftwareFactory) y sus tres fases - partir la wiki y los 156 ADR por capa y paquete, mover y partir paquetes con depguard y prueba de arquitectura, y sacar los managers de factory.
sources:
  - resource: plan.md
  - resource: /agents_wiki/software-factory/ADR.md
---

# Cinco capas del Engine y wiki por capas

Organizar el código del Engine (`/software-factory/engine/`) en cinco capas no estrictas y
partir la wiki de la Software Factory con la misma forma: una carpeta por capa y, dentro, una por
paquete, cada una con su `ADR.md`.

## Intención

**El problema.** La wiki de la SF tiene todas las páginas en una sola carpeta
(`/agents_wiki/software-factory/`) y un único `ADR.md` con 156 decisiones (2892 líneas). Para
saber por qué git, sbx o el tablero son como son hay que leer un fichero enorme que lo mezcla
todo. En el código pasa algo parecido: todos los paquetes están al mismo nivel en
`engine/internal/`, y `factory` (unas 6400 líneas sin pruebas) junta el bucle de la SF con la
gestión del issue en GitHub, del clon, de los sandboxes y de los reintentos.

**Lo que se quiere.** Una organización por capas que se vea en el código y en la wiki, como la
que tenían los scripts de bash (`util/` → `lib/` → `factory.sh`, en
`/home/logongas/Documentos/desarrollo/bucle-ralph/prueba-bucle-ralph/factory/`), pero más fina:

| Capa | Carpeta | Qué es | Paquetes |
|------|---------|--------|----------|
| 5 · SoftwareFactory | `factory/` | La propia SF: bucle, vuelta, fases, respuesta, cierre, fallos y tope | `factory` |
| 4 · Managers | `managers/` | Dan a la SF el issue, el clon y los sandboxes en términos de la fábrica | `infra`, `workspace`, `issues`, `sandboxes` |
| 3 · Protocolos | `protocolos/` | Formatos y contratos de la SF, sin I/O externo | `config`, `brain`, `comment`, `telemetry`, `agent` |
| 2 · Integraciones | `integraciones/` | Un cliente por herramienta o servicio externo, sin saber nada de la SF | `git`, `github`, `sbx`, `claude` |
| 1 · Primitivas | `primitivas/` | Lo más bajo: procesos, cerrojos, log y el secreto | `proc`, `lock`, `logging`, `secret` |

`cmd/software-factory` está fuera de las capas: crea y conecta todo, y nadie lo importa.

**Regla:** una capa importa de cualquiera de las de debajo y nunca de las de encima. Dentro de una
capa se puede importar sin ciclos (`brain` y `comment` importan `agent`; `sandboxes` importa
`infra`). Lo que `factory` hace con el issue, el clon y los sandboxes pasa por su manager. De
`integraciones` solo coge tipos y errores (`github.Issue`, `git.Commit`, `git.ErrRejected`…).

**Al acabar:**
- cada paquete está en la carpeta de su capa;
- depguard y una prueba Go hacen cumplir la regla;
- `factory` solo tiene lo que es la SF;
- la wiki tiene la misma forma que el código, con los ADR repartidos;
- un diagrama (`assets/capas.svg`) lo enseña de un vistazo.

## Contexto

### Imports internos de hoy (sin pruebas)

- Sin imports internos: `proc`, `config`, `lock`, `logging`, `telemetry`, `agent`.
- `brain` → `agent`; `comment` → `agent`.
- `git` → `config`, `proc`; `github` → `config`; `sandbox` → `config`, `proc`.
- `factory` → todos los demás.
- `main` importa casi todo.

No hay ciclos. depguard (`/software-factory/.golangci.yml:38-75`) tiene las reglas `github`,
`exec` y `dominio`. `dominio` ya prohíbe a `agent`, `comment`, `telemetry`, `brain` y `config`
importar `proc`, `git`, `github` y `sandbox`: es la capa Protocolos.

### `config` (`engine/internal/config/`)

- **Específico de la SF:** `Config` y `Load` (`config.go:16,62`) leen el JSON de la factoría.
- **Genéricos:**
  - `Secret` (`secret.go:11`). Lo usan `git/repo.go:37,44,54,74`, `github/client.go:28,33`, `github/transport.go:18,25` y `main.go:120`.
  - `Repo{Owner,Name}` con `String`, `URL` y `SameURL` (`repo.go:10-24`). Lo usan `github/client.go:16`, `sandbox/sandboxes.go:48`, `sandbox/names.go:34` y `factory`.
  - `Author` (`config.go:33`, con tags json `nombre`/`correo`). Lo usan `git/repo.go` y `factory/clone.go:121,131,145`.
- **`Repo.Slug` y `sanitize`** (`repo.go:34-40`) son de la SF: el nombre del cerrojo y el prefijo de los sandboxes. `sandbox/names.go:21,86-92` repite `hashLen` y `sanitize`.

### `sandbox` (`engine/internal/sandbox/`)

- **Genérico, de sbx y docker:**
  - `errors.go` entero;
  - `parse.go` menos `ours`;
  - `daemon.go`;
  - `template.go`;
  - de `sandboxes.go`: `Exists`, `Run`, `Copy`, `Wake`, `Stop` y `Remove`;
  - de `clone.go`: `GitState`, `Head`, `CommitLeftovers`, `ResetTo`, `StartMerge`, `MergeInProgress`, `AbortMerge` y los guiones de git.
- **De la SF:**
  - `names.go` entero (`Prefix`, `IssueName`, `VerifyName`, `ParseName`, `Kind`);
  - `Ours`/`ours`;
  - `prepare.go` (`Prepare`, `githubHosts`, `network`, `checkOurs`, `SetTemplate`);
  - `setUpScript` (`clone.go:141-145`, identidad git `factory`);
  - `New(run, config.Repo, …)` (`sandboxes.go:48`).
- **Lo que complica partirlo:** un solo struct `sandboxes` (`sandboxes.go:34-40`) mezcla `prefix`, `hosts`, `template` y `workspace`, y `Prepare` usa `Exists`, `Remove`, `ResetTo`, `networkRules` y `gitScript`.
- **La interfaz `Sandboxes`** (`sandbox.go:22-98`):
  - De la SF: `SetTemplate`, `Ours` y `Prepare`.
  - Genéricos: los otros 18 métodos.

### `git` y `github`

- **`git`** solo depende de `config` por `Secret` y `Author` (`repo.go:37-95`). Las ramas llegan por parámetro; `issue-N` solo sale en comentarios.
- **`github`** mezcla dos cosas:
  - Un cliente genérico: issues, comentarios, etiquetas, permisos y cuenta.
  - El tablero, con dos cosas fijas de la SF:
    - la vista `kanbanView = "Kanban"` (`ensureboard.go:17-19`);
    - el título del proyecto = nombre del repo (`ensureboard.go:97,180`).

### `agent` y el lanzamiento de `claude`

- **`agent/result.go`** es genérico de `claude -p` y no depende del resto del paquete:
  - `Session`, `Usage`, `ModelUsage`;
  - `ParseOutput`, `ErrNoResult`;
  - `QuotaExhausted`.
- **El contrato de la SF:**
  - `agent/input.go`: `Kind`, `Input`, `entrada.json`;
  - `agent/schema.go`: `Schema`, `Decode` y los tipos por agente;
  - `schemas/`.
- **`launch`** (`factory/session.go:244`) monta la orden `claude -p … --output-format json --json-schema …` y la lanza en el sandbox.
- **`readOutput`** (`session.go:319`) junta `ParseOutput` y `Decode`.

### `logging`

No importa nada interno. Lo único propio de la SF:
- la clave `issue` (`handler.go:15-16`);
- la etiqueta por defecto `[factory]` (`handler.go:54-57`).

### `factory`

- **Reintentos:** `retry.go` tiene `classify`, `infra`, `boxErr`, `publish`/`published`, `unrepeatable`, `retry`, `pause` y `daemonRestarted`.
  - Depende de `f.shared` (el cerrojo del daemon), `f.restartDaemon` (`startup.go:274`), `f.boxes`, `f.gh`, `f.account`, `backoff`/`sleep` (`loop.go`) y `failure` (`failures.go`).
  - Hay 37 llamadas a `f.infra` sin contar las pruebas.
- **Reparto aproximado por manager:**
  - `infra`: `retry.go` y `backoff`/`sleep`.
  - `workspace`: `clone.go`, `devbranch.go`, `conflict.go` y la parte de git de `finish.go` y `session.go` (push, squash, commits de la sesión).
  - `issues`: `board.go`, `publish`, las rondas de `respond.go` y el cierre en GitHub de `finish.go`.
  - `sandboxes`: `template.go`, `cleanup.go`, el daemon de `startup.go` y `holdDaemon`/`takeShared`/`releaseShared`/`prepareBox`/`removeBox` de `turn.go`.
  - Se queda en `factory`: `loop.go`, `factory.go`, `turn.go` (la vuelta), `pick.go`, la sesión de `session.go` y `failures.go`.
- **Pruebas:** unas 10 000 líneas. `fake_test.go` tiene 1215 líneas (fakeGitHub, fakeSandboxes, newTestEnv, claudeOutput) y `fake_sandboxes_test.go` 159.

### Wiki

- **Citas `ADR-NN`:**
  - En las páginas: factory 80, github 37, compilar-y-probar 22, comment 22, sandbox 20, brain 18, git 16, agent 14, telemetry 13, log 4, lock 2, formato-telemetria 2, configuracion 1.
  - En `ADR.md`: 97 entre ADR.
  - En el código: 18 citas en 13 ficheros `.go`:
    - `factory/finish.go` 3 y `factory/respond.go` 3;
    - `factory/failures_test.go` 2;
    - 1 en cada uno de `factory/conflict.go`, `factory/devbranch.go`, `factory/loop_test.go`, `factory/cleanup_test.go`, `factory/fake_test.go`, `github/ensureboard.go`, `github/issues.go`, `git/main_test.go`, `cmd/software-factory/main.go` y `cmd/software-factory/e2e_test.go`.
  - Fuera de la wiki citan ADR de esta wiki `agents_plans/2026-12-03-software-factory-go/diseno.md` y `tareas/task*.md`. Son planes y no se actualizan. No son de esta wiki (no se tocan) `brain/java-angular/skills/do-factory-comun/formatos.md:150`, los `SKILL.md` de `k-wiki` y `factory/testdata/skills/*/entrada.json`.
- **Secciones de las páginas largas:**
  - `factory.md` (675 líneas):
    - 24 arranque;
    - 74 bucle y vuelta;
    - 144 lo que la vuelta escribe en GitHub;
    - 181 sesiones;
    - 215 rama de desarrollo;
    - 255 Terminado y red de seguridad;
    - 274 vuelta de respuesta;
    - 335 cierre y descarte;
    - 399 tablero y elección;
    - 410 medido;
    - 438 fakes (444 `fakeGitHub`, 471 tablero borrado, 483 `fakeSandboxes`, 505 `newTestEnv`);
    - 520 reglas de los fakes;
    - 548 pruebas.
  - `brain.md` (367 líneas):
    - 11-51 `brain.json` y slug;
    - 52-288 skills;
    - 289 scripts;
    - 297 `proyecto/`;
    - 344 tar del home;
    - 361 hash de la plantilla.
  - `github.md` (335 líneas):
    - 11 reglas;
    - 72 `EnsureBoard`;
    - 100 retraso de las lecturas;
    - 129 comportamiento real;
    - 228 pruebas;
    - 254 e2e del paquete;
    - 285 e2e del Engine.
  - `sandbox.md` (300 líneas):
    - 13 reglas;
    - 116 comportamiento de sbx;
    - 197 plantilla, daemon y secretos;
    - 246 git dentro del sandbox;
    - 260 pruebas.
  - `compilar-y-probar.md` (323 líneas):
    - 12 compilar;
    - 28 lanzar;
    - 53 versión;
    - 70 linter;
    - 87 trampas de golangci-lint;
    - 124 tests;
    - 181 banco de skills;
    - 316 depguard.

### Ficheros escritos antes de este diseño (sin commit)

En esta sesión, antes de `/do-plan`, se escribieron tres cosas que siguen sin commit y describen tres capas:
- `/agents_wiki/software-factory/arquitectura.md`;
- `/agents_wiki/software-factory/assets/capas.svg`;
- una línea en `/agents_wiki/index.md`.

## Diseño

### Árbol del código al final

```
engine/
├─ cmd/software-factory/                 fuera de las capas
└─ internal/
   ├─ primitivas/    proc  lock  logging  secret
   ├─ integraciones/ git  github  sbx  claude
   ├─ protocolos/    config  brain  comment  telemetry  agent
   ├─ managers/      infra  workspace  issues  sandboxes
   ├─ factory/                           capa 5 (el paquete sigue llamándose factory)
   └─ fakes/                             fuera de las capas; solo lo importan los *_test.go
```

### Árbol de la wiki al final de la fase 1

```
agents_wiki/software-factory/
├─ comun/
│  ├─ ADR.md                 01, 03, 04, 05, 156 + ADR nuevo de las capas
│  ├─ arquitectura.md        las cinco capas, la regla y el diagrama
│  ├─ compilar-y-probar.md   sin el banco de skills ni la e2e del Engine
│  ├─ entorno.md
│  └─ assets/  capas.svg, capas.py
├─ primitivas/
│  ├─ proc/     proc.md
│  ├─ lock/     lock.md, ADR.md
│  ├─ logging/  log.md, ADR.md
│  └─ secret/   secret.md (la parte de Secret de configuracion.md), ADR.md
├─ integraciones/
│  ├─ git/      git.md, ADR.md
│  ├─ github/   github.md, comportamiento-de-la-api.md, pruebas.md, ADR.md
│  ├─ sbx/      sbx.md, comportamiento-de-sbx.md, pruebas.md, ADR.md
│  └─ claude/   claude.md (la salida de claude -p de agent.md), ADR.md
├─ protocolos/
│  ├─ config/   configuracion.md
│  ├─ brain/    brain.md, skills-de-la-fabrica.md, proyecto.md, ADR.md
│  ├─ comment/  comment.md, ADR.md
│  ├─ telemetry/ telemetry.md, formato-telemetria.md, ADR.md
│  └─ agent/    agent.md, ADR.md
├─ managers/
│  ├─ infra/     infra.md, ADR.md
│  ├─ workspace/ workspace.md, ADR.md
│  ├─ issues/    issues.md, ADR.md
│  └─ sandboxes/ sandboxes.md, ADR.md
└─ factory/
   ├─ ADR.md               06, 152-154
   ├─ main-y-e2e.md        main y la e2e del Engine (de compilar-y-probar.md y github.md 285-335)
   ├─ bucle/               tema
   │  ├─ TEMA.md, ADR.md
   │  └─ arranque.md, bucle-y-vuelta.md, escrituras-en-github.md, sesiones.md,
   │     terminado-y-red.md, vuelta-de-respuesta.md, cierre-y-descarte.md,
   │     eleccion.md, medido.md, fakes.md, pruebas.md
   └─ banco-de-skills/     tema
      └─ TEMA.md, ADR.md, banco-de-skills.md (compilar-y-probar.md 181-315)
```

- **Páginas de un paquete:** las que salen de lo que hoy está en otra página citan los ficheros de hoy, por ejemplo `/software-factory/engine/internal/sandbox/names.go` para `managers/sandboxes`. Cada fase de código cambia las rutas de las páginas que toca.
- **Páginas de factory.md que van a managers:**
  - el tablero y lo que la vuelta escribe en GitHub → `issues.md`;
  - el clon y la rama de desarrollo → `workspace.md`;
  - `infra` y el backoff → `infra.md`;
  - sandboxes, daemon, plantilla y limpieza → `sandboxes.md`.
  - Lo que es la vuelta se queda en `factory/bucle/`.
- **Nombres de las páginas nuevas:** son una propuesta. Al partir, se ajustan a lo que cuente cada trozo.

### Reparto de los ADR

El número nuevo es correlativo dentro de cada `ADR.md` y sigue el orden de los viejos. Si al
partir el cuerpo de un ADR dice que es de otra parte, manda el cuerpo.

| Carpeta | ADR viejos | Nº |
|---------|-----------|----|
| `comun` | 01, 03, 04, 05, 156 + nuevo | 6 |
| `primitivas/secret` | 07 | 1 |
| `primitivas/logging` | 08-11 | 4 |
| `primitivas/lock` | 12-13 | 2 |
| `integraciones/git` | 55-65 | 11 |
| `integraciones/github` | 66-82 | 17 |
| `integraciones/sbx` | 84, 86, 88, 89, 90, 92-97 | 11 |
| `integraciones/claude` | 20, 21, 22 | 3 |
| `protocolos/agent` | 14-19, 146 | 7 |
| `protocolos/brain` | 02, 23-31, 144, 151 | 12 |
| `protocolos/telemetry` | 32-41 | 10 |
| `protocolos/comment` | 42-54 | 13 |
| `managers/infra` | 109, 110, 112 | 3 |
| `managers/workspace` | 103, 104, 117, 120, 121, 125 | 6 |
| `managers/issues` | 98, 100, 107, 115, 116 | 5 |
| `managers/sandboxes` | 83, 85, 87, 91, 105, 122, 134, 135, 137 | 9 |
| `factory` | 06, 152, 153, 154 | 4 |
| `factory/bucle` | 99, 101, 102, 106, 108, 111, 113, 114, 118, 119, 123, 124, 126-133, 136, 138, 149, 155 | 24 |
| `factory/banco-de-skills` | 139-143, 145, 147, 148, 150 | 9 |

`protocolos/config` y `primitivas/proc` se quedan sin `ADR.md`.

**Revisión al partir.** Se mira si siguen siendo ADR según `k-wiki` los que podrían ser un valor
del código o no tener alternativas (02, 10, 30, 32, 34, 53, 74, 85, 86, 97, 99, 156), y los que
solo tratan de cómo son las pruebas (101, 102, 111):
- Los que no lo sean pasan a la página técnica que los aplica o a un comentario junto al código, y salen del reparto.
- Se cuentan en el informe de la fase.

### El ADR nuevo (`comun/ADR.md`)

```markdown
## ADR-06 · El Engine tiene cinco capas no estrictas

**Contexto:** todos los paquetes estaban al mismo nivel y factory mezclaba la SF con la gestión
del issue, el clon, los sandboxes y los reintentos.
**Decisión:** cinco capas: Primitivas, Integraciones, Protocolos, Managers y SoftwareFactory, cada
una en su carpeta de engine/internal/. Cada capa importa de cualquiera de las de debajo y nunca
de las de encima; cmd está fuera y nadie lo importa. Lo vigilan depguard y una prueba con go list.
**Alternativas descartadas:** capas estrictas (cada una solo usa la de justo debajo): con git,
github y sbx en Integraciones, las capas de encima repetirían 63 métodos (git.Repo 24,
sandbox.Sandboxes 21, github.Client 18) y unos 35 tipos y errores solo para pasarlos. Tres capas
(util, lib, factory): util mezclaba primitivas del sistema con clientes de herramientas.
**Consecuencias:** factory puede usar tipos y errores de Integraciones, pero lo que hace con el
issue, el clon y los sandboxes pasa por su manager. Un paquete nuevo va en la carpeta de su capa
y en la tabla de la prueba de arquitectura.
```

(El número sale del orden en `comun/ADR.md`: si la revisión quita algún ADR de `comun`, cambia.)

### Fase 1 · Wiki

1. **Tabla.** Escribir la tabla de renumeración `viejo → carpeta, nuevo` como anexo del plan (`diseno/renumeracion.tsv`). Antes se revisan los ADR dudosos.
2. **Script Python de una pasada** (en el anexo `diseno/`, no en la wiki):
   - parte `ADR.md` por `^## ADR-`, escribe cada sección en el `ADR.md` de su carpeta con el número nuevo en dos cifras y pone a cada fichero su frontmatter y su título;
   - reescribe cada `ADR-NN` con una sola `re.sub`, porque varias pasadas de `sed` se pisarían:
     - en la misma carpeta (o en el mismo tema) queda `ADR-MM`;
     - en otra carpeta queda ``ADR-MM de `<capa>/<paquete>/ADR.md` ``;
     - en los 13 ficheros `.go` queda la ruta entera de la wiki;
   - reescribe los enlaces entre páginas con un mapa `página vieja (y ancla) → ruta nueva`. Desde fuera de un tema solo se enlaza su `TEMA.md`;
   - informa de:
     - un `ADR-NN` que no esté en la tabla;
     - un `ADR-1[0-9][0-9]` que quede;
     - un enlace a una página que ya no existe;
     - una cita a un número que no existe en su destino.
3. **Mover y partir las páginas** según el árbol, con `git mv` cuando la página se mueve entera, para conservar la historia.
4. **Escribir lo nuevo:**
   - los `TEMA.md` de `factory/bucle` y `factory/banco-de-skills`;
   - las páginas de managers con el trozo de `factory.md` que les toca;
   - `claude.md` y `secret.md`.
5. **Rehacer `comun/arquitectura.md`** con las cinco capas, la regla, la tabla paquete→capa y lo que falta en el código para cumplirla. Generar `assets/capas.svg` con `assets/capas.py`.
6. **Rehacer `/agents_wiki/index.md`:** una línea por página con su `description` y, de cada tema, solo su `TEMA.md`.
7. **Comprobar:**
   - el informe del script, sin avisos;
   - `grep -rn "ADR-" agents_wiki software-factory --include=*.go --include=*.md`, revisado;
   - ninguna página sin frontmatter;
   - `go build ./... && golangci-lint run`, que no se rompa nada por los comentarios.

### Fase 2 · Código: mover y partir paquetes

Cada paso compila y pasa `go test ./...` y `golangci-lint run`, y actualiza las rutas de sus páginas de la wiki.

1. **`primitivas/secret`:** llevar allí `Secret`.
   - `Repo` (sin `Slug`) pasa a `github`.
   - `Author` pasa a `git`.
   - `Slug` y `sanitize` se quedan en `config`, como función sobre `github.Repo`.
   - `config` importa `github` y `git`.
   - `sandbox.New` recibe el prefijo como `string`.
   - Se quita la copia de `hashLen` y `sanitize` de `sandbox/names.go` si el prefijo llega hecho.
2. **`logging`:** la etiqueta por defecto y la clave del issue pasan a ser parámetros de `New`. `main` pasa `factory` e `issue`, así que la salida no cambia.
3. **`github.EnsureBoard`:** recibe el título del proyecto y el nombre de la vista. `factory` le pasa el nombre del repo y `Kanban`.
4. **Partir `agent`:**
   - `result.go` va a `integraciones/claude`;
   - en `claude` va también una función que monta los argumentos de `claude -p` (modelo, esquema, formato de salida), sacada de `launch`;
   - lanzarla en el sandbox sigue donde está;
   - `agent` (el contrato) se queda.
5. **Partir `sandbox`:**
   - lo genérico va a `integraciones/sbx` (recibe nombres ya hechos);
   - `names.go`, `Ours`, `prepare.go` y `setUpScript` van a `managers/sandboxes`, que usa `sbx`;
   - la interfaz se parte igual: `SetTemplate`, `Ours` y `Prepare` van a `sandboxes`.
6. **Mover las carpetas** a `primitivas/`, `integraciones/`, `protocolos/` y `managers/` (`git mv` y cambiar los imports). Poner las rutas nuevas en las reglas `github`, `exec` y `dominio` de depguard; `dominio` pasa a ser la regla de `protocolos`.
7. **Reglas de capa en depguard**, en modo `lax`:
   - `primitivas` no importa nada de `integraciones`, `protocolos`, `managers` ni `factory`;
   - `integraciones` no importa nada de `protocolos`, `managers` ni `factory`;
   - `protocolos` no importa nada de `managers` ni `factory`;
   - `managers` no importa `factory`;
   - nadie importa `cmd`;
   - `fakes` solo se importa desde `*_test.go`.
8. **Prueba de arquitectura en Go:** recorre `go list -deps -f '{{.ImportPath}} {{.Imports}}' ./engine/...` y lo compara con una tabla paquete→capa. Falla si:
   - un paquete no tiene capa;
   - un paquete importa de una capa superior;
   - `cmd` es importado por alguien.

   Lleva un caso negativo que comprueba que detecta un import prohibido.

### Fase 3 · Sacar los managers de factory

Cada paso con las pruebas en verde. Las APIs de los managers reciben números de issue y valores, y no `*turnCtx`: devuelven lo que `factory` guarda.

1. **`engine/internal/fakes`:** llevar allí `fakeGitHub`, `fakeSandboxes` y los helpers de `fake_test.go` y `fake_sandboxes_test.go`. Sin cambios de comportamiento.
2. **`managers/infra`:** `classify`, `infra` (como `Retrier.Do`), `retry`, `pause`, `backoff`, `sleep`, `unrepeatable`, `failure`, `errWouldWait`, `errQuota` y `startupError`.
   - El daemon le llega como interfaz (`Release`, `Take`, `RestartIfNeeded`) para no depender de `sandboxes`.
   - `f.infra` queda como envoltorio, así que sus 37 llamadas no cambian.
   - Hay que conservar el orden de ADR-110 y ADR-112 (cerrojo compartido soltado al esperar, `boxErr` dentro de la operación).
3. **`managers/sandboxes`** (lo que ya tiene de la fase 2, más):
   - el daemon y sus cerrojos (`holdDaemon`, `takeShared`, `releaseShared`, `restartDaemon`, `daemonLock`);
   - `boxErr`, `prepareBox`, `removeBox`, `resetBox`;
   - la plantilla (`template.go`);
   - la limpieza (`cleanSandboxes`, `removeOutOfLoop`, `removeSandboxes`, `removeTemplateTars`).

   Implementa la interfaz del daemon de `infra`. Con esto `factory` deja de importar `lock`.
4. **`managers/workspace`:**
   - `clone.go`;
   - las ramas (`issueBranch`, `pushIssue`, `pushBranch`, `deleteIssueBranch`, `remoteSHA`);
   - los commits y el merge (`squashIssue`, `undoSquash`, `sessionCommits`, `checkMerge`, `ownFiles`, `conflictFiles`, la parte de git de `mergeOnHost`, `conflict.go`);
   - `issueFolder`.

   Con esto `factory` deja de importar `proc`.
5. **`managers/issues`:**
   - `board.go` (habla de estados, no de columnas, y `Move` devuelve la tarjeta nueva);
   - `publish`/`published`;
   - la etiqueta «agente trabajando»;
   - leer comentarios y rondas (`lastRound`, `scanRounds`, la lectura de `readRound`);
   - cerrar el issue en GitHub;
   - la cuenta y los permisos.
6. **Telemetría:** los constructores de líneas (`sessionLine`, `safetyNetLine`, `closedTelemetry`) pasan a `telemetry` con parámetros sueltos.
7. **`main`:** crea los managers y se los pasa a `factory.New`. Activar en la prueba de arquitectura la tabla final.
8. **Wiki:** en cada paso, las páginas de `managers/` pasan a citar sus paquetes nuevos y `comun/arquitectura.md` quita lo que ya está hecho de su lista de «lo que falta».

## Decisiones

Todas tomadas con el usuario en esta sesión.

- **Capas no estrictas.**
  - Por qué: con cinco capas las estrictas obligarían a repetir tipos y métodos (`issues` necesita `comment` y `github`; `factory` usa `Protocolos` directamente).
  - **Candidata a ADR** en `/agents_wiki/software-factory/comun/ADR.md` (texto arriba).
- **Nombres:**
  - de las capas: Primitivas, Integraciones, Protocolos, Managers y SoftwareFactory;
  - de las carpetas: en minúscula y sin número (`primitivas`, `integraciones`, `protocolos`, `managers`, `factory`);
  - de los managers: `infra`, `workspace` (singular: hay un solo clon), `issues` y `sandboxes`;
  - el paquete de la capa 5 sigue llamándose `factory`.
- **Alcance:** todo, en tres fases, por este orden: wiki, código y managers.
- **Wiki por capa final ya en la fase 1:** también lo que en el código aún no está partido (`sbx`/`sandboxes`, `claude`/`agent`, los managers), citando los ficheros de hoy.
- **Los tipos genéricos de `config`, cada uno a su dueño:**
  - `Secret` a `primitivas/secret`;
  - `Repo` (sin `Slug`) a `github`;
  - `Author` a `git`;
  - `Slug` se queda en `config`.
- **El tablero se queda en `github`**, con el título y la vista por parámetro. La política (columnas, título) va a `managers/issues`, como `kanban.sh` frente a `kanban_manager.sh` en bash.
- **El cliente `claude`** lee la salida y monta la orden. No la lanza.
- **`logging`:** la etiqueta y la clave del issue van por parámetro.
- **Los ADR dudosos se revisan al partir**, en la fase 1.
- **`factory/` en la wiki:** un `ADR.md` (main y e2e) y dos temas, `bucle/` y `banco-de-skills/`.
- **Páginas largas:** se parten las de más de 250 líneas (`brain`, `github`, `sandbox`). Las demás quedan en una página.
- **Fakes:** van a `engine/internal/fakes`, fuera de las capas y solo para `*_test.go`.
- **Comprobación de la regla:** depguard más una prueba Go con `go list`.
- **Páginas comunes:** en `/agents_wiki/software-factory/comun/` van `ADR.md`, `arquitectura.md`, `compilar-y-probar.md`, `entorno.md` y `assets/`.
- **Diagrama:** `assets/capas.svg` y el script `assets/capas.py` que lo genera (Graphviz apilaba mal las capas).

## Documentación

- **`/agents_wiki/index.md`:** se rehace con las carpetas `comun`, `primitivas`, `integraciones`, `protocolos`, `managers` y `factory`, una línea por página y solo el `TEMA.md` de cada tema.
- **`/agents_wiki/software-factory/ADR.md`:** desaparece, repartido según la tabla.
- **`comun/ADR.md`:** lleva el ADR nuevo «El Engine tiene cinco capas no estrictas» (texto arriba).
- **`comun/arquitectura.md`:** se rehace (hoy cuenta tres capas) con las cinco capas, la regla, la tabla paquete→capa y lo que falta. El diagrama, en `assets/capas.svg`, se rehace con las cinco capas.
- **`comun/compilar-y-probar.md`:** pierde el banco de skills (a `factory/banco-de-skills/`) y la e2e del Engine (a `factory/main-y-e2e.md`). En la fase 2 gana cómo se lanza la prueba de arquitectura y las reglas de capa de depguard.
- **`factory.md`:** se reparte entre `factory/bucle/` y las páginas de `managers/`.
- **`brain.md`, `github.md` y `sandbox.md`:** se parten. `sandbox.md` se reparte entre `integraciones/sbx/` y `managers/sandboxes/`.
- **`agent.md`:** se reparte entre `protocolos/agent/` e `integraciones/claude/`.
- **`configuracion.md`:** se reparte entre `protocolos/config/` y `primitivas/secret/`.
- **Cada página que cite una ruta de código:** cambia la ruta cuando su paquete se mueve (fases 2 y 3).
- **Los 13 ficheros `.go` con citas `ADR-NN`:** se actualizan en la fase 1.

## Dudas pendientes

Ninguna.

### Discrepancias con los planes anteriores

- **`plan.md` (este mismo proyecto)** proponía tres capas (`util`, `lib`, `factory`), con `logging` y `secret` en `util` junto a `git`, `github` y `sbx`, y `agent` en `lib`. Lo sustituye este diseño: cinco capas, `agent` partido y otro árbol de wiki. `plan.md` no se toca.
- **`/agents_plans/2026-12-03-software-factory-go/diseno.md`** decía «no hay capas, factorías ni paquetes que no se ganen su sitio». Este diseño añade capas y paquetes (los managers), y sus porqués están en el ADR nuevo.
- **Ficheros escritos antes de `/do-plan` y sin commit:** `/agents_wiki/software-factory/arquitectura.md`, `/agents_wiki/software-factory/assets/capas.svg` y la línea de `arquitectura.md` en `/agents_wiki/index.md` cuentan tres capas. La fase 1 los rehace y los lleva a `comun/`.

## Descartado

- **Capas estrictas:** obligan a repetir 63 métodos y unos 35 tipos solo para pasarlos, y el bash tampoco lo era.
- **Tres capas (`util`, `lib`, `factory`):** `util` mezclaba primitivas del sistema con clientes de herramientas.
- **Estricta «barata» con `git`, `github` y `sandbox` en la capa de la SF:** hace que la capa genérica deje de serlo.
- **Repetir `secret` y `lock` en Integraciones para esconder el sistema operativo:** `proc` y `lock` ya lo esconden (el sistema operativo es `os/exec` y `syscall.Flock`), así que serían envoltorios que solo pasan la llamada.
- **Reexportar los tipos con alias** para contentar a depguard: la dependencia sigue ahí.
- **Juntar `Secret`, `Repo` y `Author` en un paquete de Primitivas:** `Repo` y `Author` no son primitivas.
- **Llevar el tablero a `managers/issues`:** Projects v2 es API de GitHub.
- **Que `claude` también lance la orden en el sandbox:** se llevaría los timeouts y los ficheros de salida, que son de la SF.
- **Una sola pasada de `sed` para renumerar:** las sustituciones se pisan.
- **Carpetas de capa con número (`c1primitivas`) o sin carpetas de capa:** menos legible, y en el segundo caso depguard tendría que enumerar paquetes.
- **Mover los ADR sin revisarlos:** el usuario prefiere revisarlos al partir.
- **`factory/` como un solo tema con unos 56 ADR:** seguía siendo demasiado.
- **Graphviz para el diagrama:** ponía las capas una al lado de otra.

## Fuera de alcance

- Cambiar el comportamiento del Engine: todo es mover, partir y renombrar, y las pruebas existentes tienen que seguir pasando.
- Actualizar las citas `ADR-NN` de los planes anteriores (`2026-12-03-software-factory-go`): los planes no se mantienen.
- El Brain (`/software-factory/brain/`) y sus skills, salvo las páginas de la wiki que los describen.
