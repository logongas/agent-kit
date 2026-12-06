---
description: Qué hay que respetar al tocar agentrunner, lo que la SF necesita del programa que ejecuta a un agente (la interfaz Runner con Command y Parse, la Session neutra con sus Status y lo opcional que solo da el programa, Usage, ModelUsage y ErrNoResult), quién crea el Runner (cmd, en factory.Options) y cómo se añade otra implementación además de claude.
---

# El `Runner` de los agentes (paquete `agentrunner`)

[`agentrunner`](/software-factory/engine/internal/protocolos/agentrunner/doc.go) es lo que la SF necesita
del programa que ejecuta a un agente (hoy `claude -p`, mañana puede ser otro): la orden que lo
lanza y lo que devuelve su salida. No sabe con qué programa se ejecuta, no lanza la orden (la
lanza `factory` en el sandbox, con sus límites) y no sabe nada del contrato de los agentes
([agent](../agent/agent.md)): el `structured_output` lo devuelve tal cual. Cada programa es otro paquete que
implementa `Runner`; hoy solo [claude](../claude/claude.md). El porqué de que `claude` esté aquí y no en
Integraciones, en ADR-07 de [`comun/ADR.md`](../../comun/ADR.md).

En [`runner.go`](/software-factory/engine/internal/protocolos/agentrunner/runner.go):

- **`Runner`**, con dos métodos (ADR-01 de [ADR.md](ADR.md)): `Command(skill, input, model, schema)`, la
  orden que lanza el skill sobre el fichero de entrada con ese modelo y pide la salida validada contra el
  esquema, y `Parse(stdout)`, que lee el stdout de esa orden y da la `Session` o `ErrNoResult`.
- **`Session`**: lo que devuelve una ejecución (`Result`, `Structured`, `IsError`, `ID`, `Usage`,
  `Models`, `CostUSD`, `Turns`, `DurationMs`, `DurationAPIMs`), más su `Status` y lo opcional que solo da
  el programa (`Subtype`, `PermissionDenials`, `Subagents`: vacíos o `nil` si no lo da). Lo que la salida no
  trae queda `nil`.
- **`Usage`, `ModelUsage` y `ErrNoResult`**. `ModelUsage` no lleva etiquetas JSON: cada implementación
  lee la salida con las suyas y lo convierte (`claude` tiene un `modelUsage` privado).

## Reglas al tocar `agentrunner`

- **`Status` tiene cuatro valores** (ADR-02): `StatusNone`, `StatusOK`, `StatusQuota` y `StatusError`.
  `StatusNone` es el valor cero (`Session{}`): no hay sesión, el programa no ha dejado salida, que
  `factory` cuenta como «sin JSON»; no se mira `Subtype == ""` para saberlo. Cada implementación decide a cuál
  de los cuatro corresponde su salida (cómo lo hace `claude`, en
  [claude](../claude/claude.md#cómo-se-calcula-el-status)).
- **Quien usa la sesión mira `Status`**, no el `Subtype` ni el texto del resultado: `factory` cuenta la
  cuota agotada con `StatusQuota` y el fallo con `StatusError`, y solo entonces vuelca `Subtype` como resultado
  de la línea de telemetría. La cuota agotada no es `StatusError`: su línea sigue al esquema (sale `sin
  esquema`, ver [sesiones](/agents_wiki/software-factory/factory/bucle/sesiones.md)).
- **Lo opcional de `Session` lo vuelca la telemetría** (`SessionLine`, ver
  [telemetry](../telemetry/telemetry.md)): quitar uno de esos campos cambia el formato de
  `telemetria.jsonl`.
- **El `Runner` lo crea `cmd`** (`claude.Runner{}`) y llega a `factory` en `factory.Options.Runner`, no en
  `factory.Managers`: no es un manager, no habla con ninguna herramienta. En las pruebas de `factory`, el
  `env_test.go` pone `claude.Runner{}` si falta.
- **Otra implementación** (OpenCode…) es otro paquete en `protocolos/` que implementa `Runner` y se añade a las
  reglas `protocolos` de depguard y a la tabla `layers` de la prueba de arquitectura; lo que se cambia en
  `cmd` es el `Runner` que se crea. El nombre del skill que recibe `Command` (`spec.Skill`, hoy el de `claude`,
  que lo lanza como `/<skill> <input>`) habrá que revisarlo entonces.

## Cómo se prueba

El paquete no tiene pruebas propias: no hace nada, es una interfaz y sus tipos. Cada implementación prueba
que `Command` y `Parse` cumplen lo que dice aquí, como las de `claude` (`go test
./engine/internal/protocolos/claude/...`), y `factory` y `telemetry` se prueban con una `Session` hecha a
mano.
