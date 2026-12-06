---
description: Por qué el Runner de los agentes tiene solo dos métodos y por qué la Session neutra conserva lo opcional del programa y gana un Status, y qué se descartó.
---

# Decisiones de agentrunner

Cada decisión lleva un número `ADR-NN` correlativo que no se reutiliza.

## ADR-01 · `Runner` tiene dos métodos, `Command` y `Parse`, y no lanza la orden

**Contexto:** ejecutar al agente son dos cosas que dependen del programa: la orden que lo lanza y cómo se lee su
salida. Para poder cambiar de programa (OpenCode, por ejemplo) sin tocar `factory`, las dos tienen que ir detrás
de una misma interfaz.
**Decisión:** la interfaz `Runner` tiene `Command(skill, input, model string, schema []byte) []string` y
`Parse(stdout []byte) (Session, error)`; `factory` lanza lo que da `Command` en el sandbox y pasa a `Parse`
el stdout. El paquete se llama `agentrunner`.
**Alternativas descartadas:** llamar al paquete `protocolos/runner`: se confunde con `proc.Runner`, que lanza
procesos del host.
**Consecuencias:** `Runner` no lanza nada: el límite de tiempo, el sandbox y los ficheros de salida son de
`factory` y de los sandboxes, así que una implementación nueva solo monta una orden y lee un stdout. Cómo se pasa el nombre del skill a otro programa queda por decidir con la segunda implementación.

## ADR-02 · `Session` conserva lo opcional del programa y tiene un `Status` neutro de cuatro valores

**Contexto:** la sesión de claude lleva cosas que solo da claude (`Subtype`, `PermissionDenials`,
`Subagents`), y `factory` miraba el `subtype` y la cuota para decidir cómo había acabado. En una `Session`
neutra había que decidir qué hacer con eso.
**Decisión:** la `Session` neutra conserva `Subtype`, `PermissionDenials` y `Subagents` como opcionales (vacíos
o `nil` si el programa no los da) y gana `Status`, que calcula cada implementación: `StatusNone` (valor cero:
no hay sesión), `StatusOK`, `StatusQuota` y `StatusError`. `factory` y `telemetry` miran `Status`; cómo
reconoce la cuota cada programa es privado de su implementación.
**Alternativas descartadas:** quitar de `Session` lo propio de `claude`: las líneas de telemetría
([formato](../telemetry/formato-telemetria.md)) dejarían de llevar `subagentes`, `permisos_denegados` y
el `subtype` del resultado. Tres valores (`ok`, `quota`, `error`) y reconocer «no hay sesión» por `Subtype ==
""`: cuela en `factory` un detalle de la salida de claude; con `StatusNone`
como cero, `Session{}` es «sin sesión» sin que nadie mire un campo de `claude`.
**Consecuencias:** `Subtype` sigue siendo el motivo del fallo en la línea de telemetría, pero solo con
`StatusError`. Otro programa que no tenga un `subtype` lo deja vacío y traduce su salida solo a un `Status`.
