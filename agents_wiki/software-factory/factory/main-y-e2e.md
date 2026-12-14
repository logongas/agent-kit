---
description: Qué hace main del Engine (run devuelve el código y el mensaje y solo main escribe en os.Stderr, la parada durante el arranque y con un segundo Ctrl-C) y cómo se lanza la prueba e2e del Engine contra GitHub, agent-sandbox y Claude (la orden con -timeout 90m y por qué no ./..., qué necesita, qué hace con las órdenes del kit y qué deja, el SIGTERM por el contexto, el plazo que descuenta engineGrace y la limpieza, los procesos con proc por depguard y lo medido).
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
  `newManagers` crea el `infra.Retrier`, los managers `sandboxes` (con `agentsandbox.New`),
  `workspace` e `issues` (con `github.New`) y la comprobación de la máquina, y se los da a
  `factory.New` (`factory.Managers`). Los managers repiten con `Retrier.Do`. `factory` no importa
  ninguna integración, ni `proc` ni `lock`: lo comprueban depguard y la prueba de arquitectura (ver
  [las capas](/agents_wiki/software-factory/comun/arquitectura.md)).
- **Parar**: durante el arranque escribe «parada durante el arranque» y sale con 0. Un segundo
  Ctrl-C no acorta la parada; solo `kill -9`, que cuenta como caída (ver [factory](bucle/bucle-y-vuelta.md)).

## Prueba del Engine contra GitHub, agent-sandbox y Claude (e2e)

[`e2e_test.go`](/software-factory/engine/cmd/software-factory/e2e_test.go) (`TestE2E`, con
`//go:build e2e`) lleva una vuelta del Engine compilado, con GitHub, agent-sandbox y Claude de verdad, sobre
la factoría de `SF_E2E_CONFIG` (gasta cuota: dos sesiones, `decidir-fase` y Planeando). Por qué
compila el binario y por qué hace lo de la persona con las órdenes del kit, en ADR-02 y ADR-04 de
[ADR.md](ADR.md). Solo toca issues propios `[e2e:…]`, se para
si el issue nuevo ya tiene tarjeta y repite las lecturas de lo que acaba de escribir (ADR-16 de
[`integraciones/github/ADR.md`](../integraciones/github/ADR.md)).

- **Solo la lanza la persona**, desde `/software-factory/`:

  ```bash
  SF_E2E_CONFIG=$HOME/factorias/prueba-bucle-ralph.json go test -tags e2e -count=1 -v -timeout 90m ./engine/cmd/software-factory/...
  ```

  - **Siempre con `-timeout`**: sin él, `go test` corta a los 10 minutos y la vuelta con Claude no
    cabe. Corta sin pasar por los `t.Cleanup`.
  - **Con esa ruta y no con `./...`**: es la única prueba `e2e` del módulo, y así no se lanza con ella
    nada más.
- **Qué necesita**:
  - `go` y lo que necesita el Engine: `git`, `gh` y las órdenes del kit en el `PATH`, y
    `agent-sandbox.sh setup --check` con 0.
  - El tablero ya creado por el Engine: si no hay exactamente un proyecto abierto de la cuenta dueña
    con el nombre del repositorio, la prueba falla y dice que se arranque antes el Engine.
  - El workflow Auto-add del tablero apagado y ningún Engine en marcha sobre el repositorio.
  - Un repositorio de pruebas cuyo `proyecto.sh` verifique dentro de la VM. El de
    `prueba-bucle-ralph` pide Java 25 y su `proyecto.sh` pone `JAVA_HOME` al 25, porque el de por
    defecto de la VM es el 21 (ver
    [qué tiene que tener el proyecto](/software-factory/brain/java-angular/proyecto/README.md)).
- **Lo de la persona**, con `github-issue.sh` y `github-kanban.sh` y el token de la configuración en
  `GH_TOKEN`: busca el tablero (`list`), crea el issue (`create`), mueve la tarjeta (`move`), la lee
  (`items`) y lee la cuenta (`whoami`) y los comentarios (`view --comments`). Los commits los lee
  con git en el clon del Engine, `<carpeta_trabajo>/clon`.
- **Qué hace**: crea el issue `[e2e:engine] <RUN> …` con `### Planes` y una lista de un plan que
  aún no existe (`- [x] tareas.md`), para que la primera vuelta vaya a Planeando; lo mueve a
  Pendiente y espera a verlo allí; lanza `software-factory --config <F> --run-once -i <N>`, y
  comprueba:
  - la salida 0;
  - el comentario `### Fase: Planeando` de la fábrica y su informe de vuelta, con SHA cortos sin
    comillas invertidas;
  - que `origin/issue_<N>_…` tiene commits por encima de `origin/<rama de desarrollo>` y que los SHA
    del informe son de ellos;
  - la telemetría: `decidir-fase` y `do-factory-fase-planeando` una vez cada una, que han ido bien y
    traen lo que sale del `result.json` de agent-sandbox (sesión, duraciones, turnos, coste, tokens y
    modelos), y dos líneas de vuelta de tipo `normal`, `iniciada` y `bien`.
- **Al acabar**, también si falla, el `t.Cleanup` deja la tarjeta en Backlog, cierra el issue como
  not planned y borra su worktree y su rama, en local y en GitHub, con `git-manager.sh remove <N>`.
  Si el worktree tiene cambios sin commitear, los descarta antes. El issue no se borra del
  repositorio de pruebas.
- **La carpeta de trabajo no se borra**: quedan para mirarlos `issues/<N>/sesiones/`, `brain/skills`
  y `logs/`.
- **Si se mata con `kill`** no corre la limpieza: el issue `[e2e:engine]` hay que cerrarlo a mano
  como not planned y borrar su rama con
  `git-manager.sh --repo <carpeta_trabajo>/clon --base <rama de desarrollo> remove <N>`. El Engine
  solo borra por su cuenta los worktrees de issues cerrados, no la rama (ver
  [el tema del bucle](bucle/TEMA.md), página «el arranque»).
- **El Engine va en su propio grupo de procesos** (`proc`), y el Ctrl-C de la terminal no le llega:
  la prueba coge SIGINT y SIGTERM con `signal.NotifyContext` y los pasa por el contexto, con lo que
  `proc` manda SIGTERM al Engine y le da `engineGrace` (4 minutos: el minuto que tiene agent-sandbox
  para parar, el `abandonLimit` de 2 de factory y margen) para parar limpio.
- **El plazo del contexto descuenta del `-timeout`** `engineGrace` y el plazo de la limpieza
  (`cleanupLimit`, 3 minutos), porque cuando vence el `-timeout` `go test` no corre los
  `t.Cleanup`. Un `-timeout` más corto que esos 7 minutos falla al empezar con un mensaje claro.
- **Regla de `depguard`**: las pruebas de `cmd/` no pueden importar `os/exec`, así que lanzan los
  procesos, las órdenes del kit incluidas, con `proc`.
- **Medido** (2026-12-14, contra `prueba-bucle-ralph`): la prueba entera tarda 2 min 44 s y la vuelta
  del Engine 2 min 20 s. `decidir-fase` (`claude-sonnet-5-5`), 31 s y 0,24 USD; Planeando
  (`claude-opus-5-5`), 1 min 14 s y 0,88 USD. GitHub enseñó la tarjeta en Pendiente al cabo de 1 s,
  y los comentarios ya estaban a la vista al salir el Engine.
- Para ver que compila sin lanzarla: `go vet -tags e2e ./engine/cmd/software-factory/...` y
  `golangci-lint run --build-tags e2e`.
