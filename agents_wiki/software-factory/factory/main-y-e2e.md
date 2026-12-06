---
description: Qué hace main del Engine (run devuelve el código y el mensaje y solo main escribe en os.Stderr, la parada durante el arranque y con un segundo Ctrl-C) y cómo se lanza la prueba e2e del Engine contra GitHub, sbx y Claude (la orden con -timeout 90m y por qué no ./..., qué necesita y qué deja, el SIGTERM por el contexto, el plazo que descuenta engineGrace y la limpieza, gh por depguard y lo medido).
---

# main del Engine y su prueba e2e

El punto de entrada del Engine es
[`main.go`](/software-factory/engine/cmd/software-factory/main.go), en `engine/cmd/software-factory/`.
Cómo se lanza una factoría está en el [README del Engine](/software-factory/README.md#lanzar-una-factoría);
esta página cuenta lo que `main` hace con el código de salida y con la parada, y cómo se prueba una
vuelta del Engine entera.

## main del Engine

- **`run(args)` devuelve `(código, mensaje)`** y solo `main` escribe el mensaje en `os.Stderr` y
  sale con el código (ADR-01 de [ADR.md](ADR.md)). Los tests prueban `run`. `main` escribe también
  el error de `git.ClearInheritedRepo`, que va antes de `run`.
- **`main` es el único sitio que arma los managers con las herramientas de verdad**:
  `newManagers` crea el `infra.Retrier`, los managers `sandboxes`, `workspace` e `issues` (con
  `github.New` y `sbx.New`) y la comprobación de la máquina, y se los da a `factory.New`
  (`factory.Managers`). `main` crea también el `Runner` de los agentes (`claude.Runner{}`) y se lo da en
  `factory.Options.Runner`. `factory` no importa ninguna integración, ni `proc` ni `lock`: lo comprueban
  depguard y la prueba de arquitectura (ver [las capas](/agents_wiki/software-factory/comun/arquitectura.md)). El
  `Retrier` y el manager de los sandboxes se necesitan el uno al otro, y `newManagers` lo resuelve
  con un `retry` que llama al `Retrier` cuando ya está hecho.
- **Parar**: durante el arranque escribe «parada durante el arranque» y sale con 0. Un segundo
  Ctrl-C no acorta la parada; solo `kill -9`, que cuenta como caída (ver [factory](bucle/bucle-y-vuelta.md)).

## Prueba del Engine contra GitHub, sbx y Claude (e2e)

[`e2e_test.go`](/software-factory/engine/cmd/software-factory/e2e_test.go) (`TestE2E`, con
`//go:build e2e`) lleva una vuelta del Engine compilado, con GitHub, sbx y Claude de verdad, sobre
la factoría de `SF_E2E_CONFIG` (gasta cuota: dos sesiones, `decidir-fase` y Planeando). Por qué
compila el binario y por qué hace lo de la persona con `gh`, en ADR-02 y ADR-03 de
[ADR.md](ADR.md); por qué no borra el sandbox, en ADR-04. Las reglas de ADR-16 de `integraciones/github/ADR.md` (issues propios,
parar si ya tiene tarjeta, leer repitiendo) valen también aquí.

- **Solo la lanza la persona**, desde `/software-factory/`:

  ```bash
  SF_E2E_CONFIG=$HOME/factorias/prueba-bucle-ralph.json go test -tags e2e -count=1 -v -timeout 90m ./engine/cmd/software-factory/...
  ```

  - **Siempre con `-timeout`**: sin él, `go test` corta a los 10 minutos y la vuelta con Claude no
    cabe. Corta sin pasar por los `t.Cleanup`.
  - **Con esa ruta y no con `./...`**: con `./...` correrían a la vez la e2e del paquete `github` y
    esta, contra el mismo repositorio y el mismo tablero.
- **Qué necesita**: `gh` en el `PATH` (la prueba lo lanza con `GH_TOKEN` puesto con el token de la
  configuración; ver ADR-03), el tablero ya creado por el Engine (si no hay exactamente uno de la
  cuenta dueña con el nombre del repositorio, la prueba falla y dice que se arranque antes el
  Engine), el workflow Auto-add del tablero apagado, ningún Engine en marcha sobre el repositorio
  y lo que necesita el Engine (sbx, el login de Claude).
- **Qué hace**: crea el issue `[e2e:engine] <RUN> …` con `### Planes` y una lista de un plan que
  aún no existe (`- [x] tareas.md`), para que la primera vuelta vaya a Planeando; lo mueve a
  Pendiente y espera a verlo allí; lanza `software-factory --config <F> --run-once -i <N>`, y
  comprueba la salida 0, el comentario `### Fase: Planeando` de la fábrica y su informe de vuelta
  (con SHA cortos sin comillas invertidas que son commits de `<rama de desarrollo>...issue-N`), que
  `issue-N` tiene commits y la telemetría (`decidir-fase` y `do-factory-fase-planeando` una vez
  cada una, y dos líneas de vuelta de tipo `normal`, `iniciada` y `bien`).
- **Al acabar**, también si falla, el `t.Cleanup` deja la tarjeta en Backlog, cierra el issue como
  not planned y borra la rama `issue-N`. El sandbox sigue vivo hasta que el Engine arranque otra
  vez (su limpieza lo borra; ADR-04), así que `sbx ls` lo enseña después de la prueba.
- **Si se mata con `kill`** no corre la limpieza: el issue `[e2e:engine]` hay que cerrarlo a mano
  como not planned y borrar su rama `issue-N`.
- **El Engine va en su propio grupo de procesos** (`proc`), y el Ctrl-C de la terminal no le llega:
  la prueba coge SIGINT y SIGTERM con `signal.NotifyContext` y los pasa por el contexto, con lo que
  `proc` manda SIGTERM al Engine y le da `engineGrace` (4 minutos: el `runGrace` de 1 minuto de
  sandbox, el `abandonLimit` de 2 de factory y margen) para parar limpio.
- **El plazo del contexto descuenta del `-timeout`** `engineGrace` y el plazo de la limpieza
  (`cleanupLimit`, 3 minutos), porque cuando vence el `-timeout` `go test` no corre los
  `t.Cleanup`. Un `-timeout` más corto que esos 7 minutos falla al empezar con un mensaje claro.
- **Regla de `depguard`**: las pruebas de `cmd/` no pueden importar go-github, githubv4 ni
  `os/exec`, así que hablan con GitHub por `gh` y lanzan procesos con `proc`.
- **Medido**: la vuelta del Engine entera tarda de 1 min 45 s a 2 min 25 s (`decidir-fase` unos
  7 u 8 s y Planeando de 1 min 7 s a 1 min 44 s), y la prueba entera de 119 a 158 s. GitHub enseñó
  la tarjeta en Pendiente al cabo de 1 s, y los comentarios ya estaban a la vista al salir el
  Engine.
- Para ver que compila sin lanzarla: `go vet -tags e2e ./engine/cmd/software-factory/...` y
  `golangci-lint run --build-tags e2e`.
