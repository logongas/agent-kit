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
(`--run-once -i N` sale con 0) sobre GitHub, sbx y Claude de verdad. El Engine tiene su punto de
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
[github](main-y-e2e.md#prueba-del-engine-contra-github-sbx-y-claude-e2e)).

## ADR-03 · La e2e del Engine hace con `gh` y `GH_TOKEN` lo que haría la persona, no con `github.Client`

**Contexto:** la prueba tiene que crear el issue, ponerlo en Pendiente, leer sus comentarios y las
ramas, y al acabar dejarlo en Backlog, cerrado y sin `issue-N`. Está en `cmd/software-factory`, y
las reglas de `depguard` de [`.golangci.yml`](/software-factory/.golangci.yml) prohíben, también en
los `_test.go`, importar go-github y githubv4 fuera de `engine/internal/integraciones/github` y `os/exec` fuera
de `engine/internal/primitivas/proc`.
**Decisión:** la prueba lanza el CLI `gh` con `proc` y le pone el token de la configuración en
`GH_TOKEN`: actúa como la cuenta del token, que es lo que haría la persona. Busca el tablero con
`gh project list` y `gh project field-list`, y mueve la tarjeta con `gh project item-add` e
`item-edit`.
**Alternativas descartadas:**
- Copiar a la prueba la lista de columnas del manager `issues` para llamar a `EnsureBoard`: sería un
  duplicado, y con otras columnas cambiaría el tablero real.
- Exportar la lista de columnas de `issues`, añadir a `github.Client` métodos que el Engine no usa, o hablar
  GraphQL a mano: se descartaron sin que quede escrito el porqué.

**Consecuencias:** la prueba necesita `gh` en el `PATH`. Como el tablero lo busca por su título
(el nombre del repositorio, como el Engine) y no lo crea, tiene que existir antes, creado por un
Engine. Las reglas de ADR-16 de `integraciones/github/ADR.md` (solo issues propios `[e2e:…]`, parar si el issue ya tiene tarjeta)
valen también aquí.

## ADR-04 · La e2e del Engine no borra el sandbox del issue: lo deja a la limpieza del arranque siguiente

**Contexto:** tras la vuelta queda vivo el sandbox del issue de la prueba. Borrarlo a mano desde la
prueba sería otra orden de sbx que la prueba tendría que conocer; la limpieza del arranque del
Engine ya borra los sandboxes de los issues que no están en el bucle, como un issue en Backlog (ver
[factory](bucle/arranque.md#reglas-al-tocar-el-arranque)).
**Decisión:** el `t.Cleanup` de la prueba deja la tarjeta en Backlog, cierra el issue como not
planned y borra la rama `issue-N`, y no toca el sandbox: lo borra el Engine la próxima vez que
arranque.
**Alternativas descartadas:** relanzar el Engine desde el `t.Cleanup` para que haga su limpieza:
es frágil justo cuando la prueba falla por culpa del Engine.
**Consecuencias:** después de la e2e hay un sandbox vivo (`sbx ls`) hasta el siguiente arranque, y
quien lo vea no tiene que borrarlo a mano. Un corte con `kill`, que no pasa por `t.Cleanup`,
deja además el issue `[e2e:engine]` abierto y su rama `issue-N`: se cierran y se borran a mano.
