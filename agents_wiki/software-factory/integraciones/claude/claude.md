---
description: Qué es el cliente de claude (paquete claude) y cómo es la salida de claude -p --output-format json y cómo la lee el Engine (Args monta la orden, ParseOutput y Session leen structured_output, --verbose, telemetría, una sesión success cortada con stop_reason tool_use, campos con otro tipo), cómo se reconoce la cuota agotada (QuotaExhausted) y cómo se sacan salidas reales de claude para las pruebas.
---

# El cliente de `claude` (salida de `claude -p`)

El paquete [`claude`](/software-factory/engine/internal/integraciones/claude/doc.go) monta la orden de
`claude -p` y lee su salida; no la lanza: quien la lanza en el sandbox, con sus límites y sus ficheros
de salida, es `factory`. No sabe nada del contrato de los agentes: el `structured_output` lo devuelve
tal cual.

- [`args.go`](/software-factory/engine/internal/integraciones/claude/args.go): `Args(skill, input, model, schema)` da los argumentos de `claude -p`
  (el skill sobre el fichero de entrada, `--model`, `--dangerously-skip-permissions`,
  `--output-format json` y `--json-schema`).
- [`session.go`](/software-factory/engine/internal/integraciones/claude/session.go): `ParseOutput` y `Session` (con `Usage`, `ModelUsage`, `ErrNoResult`
  y `QuotaExhausted`), que leen la salida.

Aquí va lo que no se ve ahí. Los esquemas que se le pasan a `claude` con `--json-schema` y el contrato con los
agentes están en [agent](/agents_wiki/software-factory/protocolos/agent/agent.md).

## La salida de `claude -p --output-format json`

- El resultado validado llega en `structured_output` del objeto `"type":"result"`, y `result` trae
  ese mismo JSON como texto. Sin `--json-schema`, o con `subtype` `error_max_turns`, no hay
  `structured_output` (con `error_max_turns`, tampoco `result`).
- Con `--verbose` la salida es un array de eventos (`system`, `assistant`, `user`,
  `rate_limit_event`, `result`), y el `result` es el último.
- Telemetría: el razonamiento está en `usage.output_tokens_details.thinking_tokens`, los subagentes
  en `subagent_stats.spawned` y las denegaciones son la longitud de `permission_denials`.
  `modelUsage` incluye lo que gastan los subagentes y no cuadra con `usage`.
- **Una sesión puede acabar con `subtype` `success` y `stop_reason` `tool_use`**, es decir, cortada
  tras una llamada a una herramienta sin haber terminado: se vio una vez, en una sesión de
  Planeando (13 turnos, 60 s), cuyo informe dijo que se cortó antes de terminar el patrón y que
  `tareas.md` no estaba escrito. Sin explicar; en las demás sesiones de Planeando de ese recorrido
  no pasó. El Engine no mira `stop_reason` (no está en el código): esa vuelta acabó `bien` y publicó su
  informe, que era el que decía que la sesión se había cortado (ver
  [brain](../../protocolos/brain/skills-de-la-fabrica.md#lo-visto-en-las-sesiones-reales)).
- Un campo que llega con otro tipo (otra versión de claude) no tira la sesión: se queda a cero,
  y si es un puntero apunta a cero en vez de quedar `nil`, así que en la telemetría sale `0` y no
  `null` (ADR-03). Un campo que no viene sí queda `nil`.

### Cuota agotada

No se ha podido provocar: la forma sale del esquema del mensaje result y del código de Claude Code
2.1.336. El objeto `result` lleva `is_error` true, `subtype` `success`, `terminal_reason`
`api_error`, `api_error_status` 429, `api_error_type` `rate_limit_error`, `api_error`
`usage_limit_reached` y `result` `You've hit your <límite> · resets <hora>`. `api_error` está
marcado `@internal` en Claude Code, que dice que un valor desconocido se trate como ausente.

- Cómo lo reconoce `QuotaExhausted` y por qué, en ADR-01 de [ADR.md](ADR.md). Si `api_error` viene,
  manda él: un `429` cualquiera **no** es cuota (también lo dan la limitación temporal del servidor y
  la política de la organización).
- `model_requires_usage_credits` es fallo, no cuota (ADR-02).
- Si una versión nueva de claude cambia `api_error` o el texto de `result`, se cambia solo
  `QuotaExhausted`, que es la única que sabe esto.

## La opción `--json-schema` en la versión de claude

- El Claude Code de la plantilla del Brain lista `--json-schema` en `claude -p --help` (medido con
  la 2.1.337). La plantilla hace `claude update` en cada construcción, así que una versión nueva
  podría cambiarlo.

Lo que `--json-schema` acepta y rechaza del esquema (sin `$schema`, sin `allOf` en la raíz, `"type"`
en cada rama) son reglas para quien toca un esquema y están en
[agent](/agents_wiki/software-factory/protocolos/agent/agent.md#cómo-se-comporta---json-schema-de-claude-code).

## Cómo se prueba

```bash
go test ./engine/internal/integraciones/claude/...
```

`Args` se prueba en `args_test.go`; `ParseOutput` y `QuotaExhausted`, en `session_test.go` con las
`testdata/salida-*.json` de [`claude/testdata/`](/software-factory/engine/internal/integraciones/claude/testdata/): son salidas reales de
`claude -p` sacadas en un sandbox de usar y tirar, salvo `salida-cuota-sintetica.json`, construida a
mano con la forma de arriba sobre una salida real de error de API. Para sacar otras:

- Se crea el sandbox con `sbx create … claude <carpeta vacía>`, se hace `claude update` dentro y se
  lanza claude con la entrada estándar sin terminal. Al acabar, `sbx rm` (ver
  [entorno](../../comun/entorno.md)).
- Para provocar una denegación hay que lanzar claude con `--permission-mode default`: con el modo
  por defecto del sandbox, `Write` se permite y no sale ninguna.
- Antes de guardarlas se quitan los datos de uso de la cuenta: `credential_expires_at`, lo que trae
  el evento `system/init` (se deja solo su identificación) y el `rate_limit_info` de
  `rate_limit_event`.
