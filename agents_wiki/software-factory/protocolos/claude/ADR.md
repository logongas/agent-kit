---
description: Por qué la implementación de claude lee la salida de claude -p como la lee (cuota agotada, créditos, campos con otro tipo) y qué se descartó.
---

# Decisiones de claude

Cada decisión lleva un número `ADR-NN` correlativo que no se reutiliza.

## ADR-01 · La cuota agotada se reconoce por `api_error` y, solo si falta, por el texto de `result`

**Contexto:** no se sabía cómo sale la cuota agotada de Claude Code y no se pudo provocar; según Claude Code 2.1.336 el objeto `result` lleva `is_error` true,
`api_error_status` 429, `api_error` `usage_limit_reached` y `result` `You've hit your <límite> ·
resets <hora>` ([agent](../agent/agent.md)). `api_error` es un campo `@internal` de Claude Code.
**Decisión:** la cuota agotada (`quotaExhausted`, que da `Status` `StatusQuota`) es `is_error` y, si viene `api_error`, que valga
`usage_limit_reached`; si no viene, que `result` empiece por `You've hit your`
(`/software-factory/engine/internal/protocolos/claude/session.go`). Si viene `api_error`, manda él, para que un
error que no es de cuota no pase por cuota por su texto.
**Alternativas descartadas:** mirar solo `api_error`: es interno, y si Claude Code lo quita la
cuota contaría como fallo sin que nadie lo note. Tomar como cuota todo 429: también lo dan la
limitación temporal del servidor y la política de la organización. Añadir como respaldo
`You've reached your`: no se sabe cómo sigue ese texto ni de qué error es.
**Consecuencias:** `testdata/salida-cuota-sintetica.json` está construida a mano, no es una salida
real: la primera cuota agotada de verdad que quede en `sesiones/` hay que contrastarla con ella. Si
Claude Code cambia el valor de `api_error` o el texto, la cuota contará como fallo de la vuelta.

## ADR-02 · `model_requires_usage_credits` es un fallo de la sesión, no cuota agotada

**Contexto:** Claude Code da `api_error` `model_requires_usage_credits` cuando el modelo pide
créditos de uso: puede ser el límite semanal de un modelo, que pasa, o un plan que no incluye el
modelo, que es permanente. Desde la salida no se distinguen.
**Decisión:** por decisión de la persona, cuenta como fallo de la sesión, no como cuota: no da `StatusQuota` sino `StatusOK` o `StatusError`, según el `subtype`.
**Alternativas descartadas:** tratarlo como cuota: en el caso permanente el Engine esperaría a que
vuelva la cuota para siempre, sin que nadie se entere.
**Consecuencias:** si es el límite semanal de un modelo, las vueltas fallan y los issues acaban en
la ronda `fallos` en vez de esperar.

## ADR-03 · Un campo de la salida de claude con otro tipo no tira la sesión

**Contexto:** `Parse` decodifica el objeto `result` con `encoding/json`. Si otra versión de
Claude Code cambia el tipo de un campo de telemetría, `json.Unmarshal` devuelve
`*json.UnmarshalTypeError` pero sigue decodificando el resto.
**Decisión:** `decodeResult` acepta ese error y se queda con lo decodificado
(`/software-factory/engine/internal/protocolos/claude/session.go`); cualquier otro error es `ErrNoResult`.
**Alternativas descartadas:** ser estricto: se perdería `structured_output` y la vuelta contaría
como fallo por un dato de telemetría.
**Consecuencias:** el campo con otro tipo queda a cero; si es un puntero, apunta a cero en vez de
quedar `nil`, así que en la telemetría sale `0` y no `null`, y no se nota que el dato faltaba.
