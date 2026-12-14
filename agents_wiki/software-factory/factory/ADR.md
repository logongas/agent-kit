---
description: Por qué main devuelve el código de salida como lo hace y cómo se prueba la e2e del Engine, y qué se descartó.
---

# Decisiones de la fábrica

Cada decisión lleva un número `ADR-NN` correlativo que no se reutiliza.

## ADR-01 · `run` devuelve el código y el mensaje, y solo `main` escribe en `os.Stderr`

**Contexto:** `errcheck` se queja de `fmt.Fprint*` sobre un `io.Writer` cualquiera, pero no sobre
`os.Stderr`, que está en su lista de exclusiones. Pasar un `io.Writer` a `run` para probarlo
obligaba a tratar un error que no se puede tratar.
**Decisión:** `run(args)` devuelve `(código, mensaje)` y `main` escribe el mensaje en `os.Stderr` y
sale con el código (`/software-factory/engine/cmd/software-factory/main.go`). Los tests prueban
`run`.
**Alternativas descartadas:** `_, _ = fmt.Fprint…` (manejo de errores de relleno); escribir en
`os.Stderr` dentro de `run` (no se puede probar).
**Consecuencias:** `main` escribe también el error de `git.ClearInheritedRepo`, que va antes de
`run`. Lo que falla con el log ya abierto va al log, no al mensaje.

## ADR-02 · La e2e del Engine compila el binario y lo lanza con `proc`

**Contexto:** la prueba de punta a punta del Engine tiene que comprobar la salida del proceso real
(`--run-once -i N` sale con 0) sobre GitHub, agent-sandbox y Claude de verdad. El Engine tiene su punto de
entrada en `main`, que llama a `git.ClearInheritedRepo` y a `run`, y `run` a `engine`
([`main.go`](/software-factory/engine/cmd/software-factory/main.go)).
**Decisión:** [`e2e_test.go`](/software-factory/engine/cmd/software-factory/e2e_test.go) hace
`go build` del paquete en una carpeta temporal y lanza el binario con `proc`, con
`--config <SF_E2E_CONFIG> --run-once -i <N>`. Lo que comprueba es el código de salida del proceso,
los comentarios, los commits y la telemetría que deja.
**Alternativas descartadas:**
- Llamar en el propio proceso de la prueba a `run()` o a `engine()`: se salta `main()`, que limpia
  las variables `GIT_*` heredadas, y no hay código de salida de proceso que comprobar.
- Relanzar el binario de la prueba desde un `TestMain`, como se hace con un hijo escrito en Go
  (ver [compilar y probar](../comun/compilar-y-probar.md#tests)): se descartó sin que quede escrito otro
  porqué que lo de arriba.

**Consecuencias:** compilar el Engine cuenta en el tiempo de la prueba (límite de 5 minutos para
el `go build`). El Engine corre en su propio grupo de procesos, así que el Ctrl-C de la terminal
no le llega y la prueba se lo pasa por el contexto (ver
[main y e2e](main-y-e2e.md#prueba-del-engine-contra-github-agent-sandbox-y-claude-e2e)).

## ADR-03 · Sustituido por ADR-04: la e2e del Engine hacía lo de la persona con `gh`

**Sustituido** por
[ADR-04](#adr-04--la-e2e-del-engine-hace-lo-que-haría-la-persona-con-las-órdenes-del-kit). La prueba no
lanza `gh`.

## ADR-04 · La e2e del Engine hace lo que haría la persona con las órdenes del kit

**Contexto:** la prueba tiene que crear el issue, ponerlo en Pendiente, leer sus comentarios y los
commits de su rama, y al acabar dejarlo en Backlog, cerrado y sin su worktree ni su rama. El Engine
hace eso con las órdenes del kit (ADR-08 de [`comun/ADR.md`](../comun/ADR.md)). La prueba está en
`cmd/software-factory`, y las reglas de `depguard` de
[`.golangci.yml`](/software-factory/.golangci.yml) prohíben, también en los `_test.go`, importar
`os/exec` fuera de `engine/internal/primitivas/proc`.
**Decisión:** la SF y sus pruebas hablan con GitHub por el mismo sitio. La prueba lanza
`github-issue.sh` y `github-kanban.sh` con `proc` y el token de la configuración en `GH_TOKEN`, con lo
que actúa como la cuenta del token; los commits los lee con `integraciones/git` en el clon del Engine,
y el worktree y la rama los borra con `integraciones/gitmanager`.
**Alternativas descartadas:**
- *Lanzar `gh` desde la prueba*: un segundo camino a GitHub, con su propia forma de buscar el tablero
  y mover tarjetas, que las órdenes ya tienen.
- *Usar `github.Client`*: no crea issues ni busca un tablero sin asegurarlo. Asegurarlo con
  `EnsureBoard` pide copiar a la prueba la lista de columnas del manager `issues`, y con otras columnas
  cambiaría el tablero real. Añadirle métodos que el Engine no usa agranda la interfaz solo para la
  prueba.

**Consecuencias:** la prueba necesita las órdenes del kit en el `PATH`, y `gh` por las de GitHub. Como
el tablero lo busca por su título (el nombre del repositorio, como el Engine) y no lo crea, tiene que
existir antes, creado por un Engine. Solo toca issues que crea ella, con el título `[e2e:…]`, y se para
si el issue nuevo ya tiene tarjeta en el tablero, porque el tablero es el de una factoría de verdad.
