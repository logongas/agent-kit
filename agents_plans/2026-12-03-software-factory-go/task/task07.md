---
type: tecnico
title: Tarea 07 · Paquete agent (salida de Claude Code)
description: ParseOutput, Session y QuotaExhausted, con salidas reales de claude -p guardadas en testdata y comprobación a mano de structured_output.
---

# Tarea 07 · Paquete `agent`: leer la salida de Claude Code

## Objetivo

Sacar de la salida de `claude -p --output-format json` el resultado estructurado y los datos de telemetría, y reconocer la cuota agotada. Antes hay que **comprobar con un Claude Code real** lo que la arquitectura deja abierto: que el JSON validado llega en `structured_output` (lo dice la documentación; falta verlo con el Claude Code de la plantilla) y cómo aparece la cuota agotada.

## Depende de

Tarea 06.

## Qué hay que hacer

1. **Comprobación a mano** (arquitectura «Contexto / Claude Code» y «Sin comprobar todavía»):
   - Crear un sandbox de usar y tirar con la base `docker/sandbox-templates:claude-code` sobre una carpeta vacía, y hacer `claude update` dentro.
   - Lanzar `claude -p "Devuelve fase Implementando con motivo prueba" --model sonnet --output-format json --json-schema '<Schema(DecidePhase, fases)>'`, con la entrada estándar sin terminal.
   - Confirmar que el JSON validado llega en `structured_output` y que `result` es el texto. Si no es así, apuntarlo en «Resultado» y aplicar la alternativa de especificación §4.4 (el agente escribe el JSON en la ruta `salida` de la entrada).
   - Guardar en `testdata/` salidas reales:
     - un objeto suelto con éxito;
     - un array de eventos (con `--verbose`, si da array);
     - una sin `structured_output`;
     - una con `subtype` `error_max_turns` (`--max-turns 1` con una tarea larga);
     - si se puede provocar o se encuentra en `~/.local/state/factory/sesiones/`, una de cuota agotada.
   - Se quitan de esas salidas los datos personales que no hagan falta.
   - Borrar el sandbox y sus reglas de red.
2. **Código** (arquitectura §3.6):
   ```go
   type Session struct {
       Subtype string; IsError bool; Result string
       Structured json.RawMessage // structured_output
       Usage Usage; Models map[string]ModelUsage
       CostUSD *float64; Turns *int; DurationMs, DurationAPIMs *int64
       ID string; PermissionDenials *int; Subagents *int // PermissionDenials nil si la salida no trae permission_denials
   }
   var ErrNoResult = errors.New("sin resultado")
   func ParseOutput(stdout []byte) (Session, error) // último "type":"result", suelto o en un array
   func (s Session) QuotaExhausted() bool
   ```
   - `Usage` y `ModelUsage` llevan los campos de tokens que usa la telemetría: entrada, salida, caché leída, caché escrita y razonamiento si existe. Hay que mirar `formatos.md` «Telemetría» en `/home/logongas/Documentos/desarrollo/bucle-ralph/prueba-bucle-ralph/factory/formatos.md:307-344` para saber qué se necesita.
   - `QuotaExhausted` es la **única** función que sabe cómo sale la cuota agotada. Se escribe según lo visto en la comprobación.
   - Lo que no viene queda `nil` (será `null` en la telemetría).

## Fuera de esta tarea

- Lanzar claude desde el Engine (tarea 26).

## Cómo se prueba que está hecha

```bash
go test ./engine/internal/agent/...
golangci-lint run
```

- [x] La comprobación a mano está apuntada en «Resultado»: campo real del JSON validado y forma de la cuota agotada.
- [x] `ParseOutput` sobre cada salida de `testdata/`: objeto suelto, array (coge el **último** `result`), sin resultado (`ErrNoResult`), `error_max_turns` (subtype leído) y cuota (`QuotaExhausted` true).
- [x] La salida con éxito da `Structured` que pasa `Decode` de la tarea 06.
- [x] Coste, turnos, duraciones, `session_id`, denegaciones, subagentes y modelos se leen; los campos puntero (coste, turnos, duraciones, subagentes, denegaciones), si faltan, son `nil`.

## Resultado

Comprobado el 2026-12-04 con Claude Code 2.1.336 (el de `docker/sandbox-templates:claude-code` tras `claude update`), en un sandbox de usar y tirar, con la entrada estándar sin terminal:

- **Salida estructurada**: el JSON validado llega en **`structured_output`** del objeto `"type":"result"`. `result` trae ese mismo JSON como texto (no un texto aparte). Sin `--json-schema` no hay `structured_output`; con `error_max_turns` tampoco (ni `result`). Con `--verbose` la salida es un array de eventos (`system`, `assistant`, `user`, `rate_limit_event`, `result`) y el result es el último. No hace falta la alternativa del fichero de salida de especificación §4.4, y la persona decidió quitar el campo `salida` de `entrada.json` (`Input.Output`), que solo servía para ella.
- **`--json-schema` y los esquemas de la tarea 06** (cambiados en esta tarea, ver task06 «Cambios respecto al plan»):
  - Con `"$schema": "https://json-schema.org/draft/2020-12/schema"` claude sale con 1 antes de empezar: `--json-schema is not a valid JSON Schema: no schema with key or ref "https://json-schema.org/draft/2020-12/schema"`. Los ficheros ya no lo llevan y el compilador de Go fija el draft 2020-12.
  - La API rechaza `allOf`/`anyOf`/`oneOf` en la raíz: sesión con `is_error` true, `subtype` `success`, `api_error_status` 400 y `result` `API Error: 400 tools.8.custom.input_schema: input_schema does not support oneOf, allOf, or anyOf at the top level`. Los `respuestas-*` pasan a `if/then/else` anidados.
  - `if/then`, `not`, `pattern`, `const` y `minItems` funcionan: Claude Code valida (Ajv) y el modelo reintenta hasta cumplir (`Humano` con `dudas: []` → «rejected: '/dudas: must NOT have fewer than 1 items'» y añade una duda; `Humano` con comentario «hola» → «### Falta algo en tu respuesta\nhola»). Un `required` que se le pide omitir lo rellena (`motivo: "-"`): ADR-16 sigue valiendo. Los cinco esquemas finales se han pasado a `--json-schema` sin errores ni avisos.
  - Ajv avisa en stderr (`strict mode: missing type "array" for keyword "minItems" … (strictTypes)`) si una rama `then`/`not` usa `minItems` o `pattern` sin `"type"`; con el `"type"` puesto no sale nada.
- **Cuota agotada**: no se ha podido provocar ni había ninguna en `~/.local/state/factory/sesiones/` (615 ficheros, ninguno con error de cuota). Su forma sale del propio Claude Code 2.1.336 (el esquema del mensaje result y el código que lo arma): `is_error` true, `subtype` `success`, `terminal_reason` `api_error`, `api_error_status` 429, `api_error_type` `rate_limit_error`, **`api_error` `usage_limit_reached`** (campo marcado `@internal`: «treat an unknown value as absent», el texto es el respaldo) y `result` `You've hit your <límite> · resets <hora>`. `QuotaExhausted` es: `is_error` y `api_error` = `usage_limit_reached`, o, si no viene `api_error`, `result` empieza por `You've hit your`. `testdata/salida-cuota-sintetica.json` está construida a mano con esa forma sobre una salida real de error de API.
- **`model_requires_usage_credits` es fallo, no cuota** (decisión de la persona): `api_error` = `model_requires_usage_credits` (el modelo pide créditos de uso: el límite semanal de un modelo, o un plan que no lo incluye, que es permanente) cuenta como fallo de la sesión, como dicen especificación §6.9 y arquitectura §7. Se descartó tratarlo como cuota porque el caso permanente dejaría la fábrica esperando para siempre.
- Telemetría: los tokens de razonamiento están en `usage.output_tokens_details.thinking_tokens`, los subagentes en `subagent_stats.spawned` y las denegaciones son la longitud de `permission_denials` (como en bash). `modelUsage` trae los modelos usados.

## Referencias

- `../especificacion.md` §4.4.
- `../arquitectura.md` §3.6, «Contexto / Claude Code», «Sin comprobar todavía», §13 (`agent`).
- https://code.claude.com/docs/en/headless

## Al terminar

- `go test ./...` y `golangci-lint run` en verde.
- `/do-git-commit` y marcar la tarea en `../task.md`.
