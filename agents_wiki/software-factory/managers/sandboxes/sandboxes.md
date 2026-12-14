---
description: Qué hay que respetar al tocar managers/sandboxes, lo que la factoría hace con las VM de agent-sandbox, una por agente (no las nombra ni las limpia, los reintentos de Run y Exec con la carpeta de resultados vacía, el resultado que suma todos los intentos, la extracción de los skills del Brain y sus permisos, CheckMachine y CheckSetup).
---

# Las VM de los agentes (managers/sandboxes)

Lo que la factoría hace con las VM de agent-sandbox: deja en disco los skills del Brain, lanza cada
agente y cada verificación repitiendo lo que falla por la infraestructura, da la orden de la
verificación del cierre y comprueba que la máquina está lista. Las VM las crea y las borra
`agent-sandbox.sh`, a través del adaptador
[agentsandbox](../../integraciones/agentsandbox/agentsandbox.md): aquí no se les pone nombre, ni se
preparan, ni se limpian. El código está en
[`/software-factory/engine/internal/managers/sandboxes/`](/software-factory/engine/internal/managers/sandboxes/manager.go):

- [`manager.go`](/software-factory/engine/internal/managers/sandboxes/manager.go): `Manager`, que
  embebe `Agents` (es `agentsandbox.Client`: `VerifyCommand`, `ReadExecResult` y `CheckSetup` se usan
  tal cual) y añade `Run` y `Exec`, que repiten.
- [`attempts.go`](/software-factory/engine/internal/managers/sandboxes/attempts.go): cómo se suman
  los intentos de un `Run`.
- [`skills.go`](/software-factory/engine/internal/managers/sandboxes/skills.go): `ExtractSkills`.
- [`types.go`](/software-factory/engine/internal/managers/sandboxes/types.go): los alias de los
  tipos, estados y errores de `agentsandbox` que salen en las firmas, para que `factory` no importe
  la herramienta (ADR-06 de [`comun/ADR.md`](../../comun/ADR.md)). Son los mismos tipos y errores.
- [`machine.go`](/software-factory/engine/internal/managers/sandboxes/machine.go): `CheckMachine`.

Qué se le da a cada agente (skills, carpeta de entrada, esquema, identidad de git) y qué se comprueba
al acabar está en el [tema del bucle](../../factory/bucle/TEMA.md), página «sesiones». La VM no lleva
token ni credenciales (ADR-10 de [`comun/ADR.md`](../../comun/ADR.md)).

## Reglas al tocar `Run` y `Exec`

- **Solo se repite `ErrUnavailable`**: la cuota agotada (`ErrQuota`) y el uso incorrecto
  (`ErrUsage`) salen a la primera. La clasificación y las esperas son las de
  [infra](../infra/infra.md): el `Manager` recibe un `Retry` (`infra.Retrier.Do`) que pone `main`,
  que es quien sabe si hay `--run-once`.
- **Cada intento empieza con la carpeta de resultados sin usar**, porque agent-sandbox la exige nueva
  o vacía: lo del anterior se aparta a `<carpeta>-intento-N` (`keepPrevious`). El log recibe seguida
  la salida de todos (ADR-09 de [ADR.md](ADR.md)).
- **El `RunResult` junta todos los intentos que han dejado `result.json`** (ADR-10): la telemetría se
  suma, `GitCommit` es el del primero y `Commits` son los de todos; el resto (`Status`,
  `StructuredOutput`, `GitCommitEnd`…) es del último. El `ExecResult` es solo el del último.
- **Una VM que se quede de una caída del Engine no se limpia desde aquí**: agent-sandbox limpia las
  ejecuciones huérfanas y no deja dos a la vez en el mismo proyecto (ver su
  [contrato](/agents_wiki/agent-sandbox/contrato.md#busy-6)).

## Los skills del Brain

`ExtractSkills(brain, dir)` borra `dir` y escribe en él lo que hay en `skills/` del Brain, una carpeta
por skill. `Start` lo llama una vez, con `<carpeta_trabajo>/brain/skills`, y todas las sesiones dan
esa misma carpeta a `--skills`: el Brain se carga una vez al arrancar, así que no hay nada que
copiar en cada sesión.

- Si el Brain tiene `agents/`, se extrae en `dir/agents/`, pero no llega al agente como subagentes
  (ADR-05 de [`protocolos/brain/ADR.md`](../../protocolos/brain/ADR.md)).
- Las carpetas y los `.sh` quedan con 0755 y el resto con 0644, con un `chmod` después de crearlos,
  que no depende del umask: `go:embed` da 0444 a todo y los scripts no se podrían ejecutar, y dentro
  de la VM el agente no tiene por qué ser el mismo usuario.

## La máquina

- `CheckMachine` comprueba que están en el `PATH` `git`, `gh` y las órdenes del kit que lanza la
  factoría. Su error para el Engine: no es de ningún issue. De `integraciones/github`,
  `integraciones/gitmanager` y `agentsandbox` solo se usan aquí los nombres de las órdenes.
- Lo que además necesita agent-sandbox (sbx, docker, KVM, el login…) lo dice `CheckSetup`
  (`agent-sandbox.sh setup --check`), que el arranque repite hasta que cuadra (ver el
  [tema del bucle](../../factory/bucle/TEMA.md), página «el arranque»).

## Cómo se prueba

```bash
go test ./engine/internal/managers/sandboxes/...
```

[`manager_test.go`](/software-factory/engine/internal/managers/sandboxes/manager_test.go) usa el
adaptador de verdad sobre un `proc.Runner` que hace de `agent-sandbox.sh`: cada ejecución deja el
`result.json` y sale con el código que diga el caso, y sale con 2 si la carpeta de `--output` no está
vacía, como la orden. Las pruebas de `factory` usan el doble `fakes.Sandboxes` (ver el
[tema del bucle](../../factory/bucle/TEMA.md), página «los dobles»).
