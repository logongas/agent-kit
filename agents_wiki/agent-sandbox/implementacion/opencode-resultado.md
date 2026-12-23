---
description: Cómo se recoge la conversación de OpenCode por su API con el servidor vivo (opencode_native.py - export y mensajes de la sesión principal y de cada hija en native/, paginación solo con cursor, ids validados, una recogida que nunca lanza), cómo se lee después (load_conversation, el export o los mensajes), de dónde salen los números de result.json (tokens y coste de la principal más las hijas, models, turns, duration_api_ms, final_message, agent_version, agent_exit_code null) y cómo se clasifica el estado final (outcome, la cuota por reglas, interrupted sin pedirlo es failed).
---

# OpenCode: la conversación y el resultado

Con Claude la conversación se trae de la VM con un `tar` ([`Execution`](execution.md#la-recogida-y-la-extracción-segura-del-tar));
con OpenCode, **por la API del servidor, que sigue vivo** ([opencode](opencode.md#el-servidor-sigue-vivo-hasta-shutdown)).
Lo hace `/agent-sandbox/lib/agent_sandbox/opencode_native.py`. Después `transcript.py` y `result.py` leen lo recogido de
`native/`, como con Claude.

## Qué se recoge

`collect_native(api, ctx, session_id, hint_children)` deja en `native/` (el JSON tal como lo da la API, con sangría):

| Fichero | Qué es |
|---|---|
| `opencode-export.json` | `GET /api/experimental/session/<id>/export` de la sesión principal: `{"data": {"info": {la sesión}, "messages": […]}}` en orden cronológico y con el `idle` final. Es la fuente del transcript |
| `opencode-messages.json` | `GET /api/session/<id>/message?order=asc`, todas las páginas: los mismos mensajes. Solo vale para el transcript si falta el export |
| `opencode-export-<id>.json`, `opencode-messages-<id>.json` | lo mismo de **cada sesión hija** (un subagente) |
| `opencode-events.jsonl`, `opencode-server.log` | los eventos y la salida del servidor, que escribe el vigilante mientras corre |

**Ni el export ni los mensajes de la principal incluyen a los subagentes** ([comportamiento](../comportamiento.md#subagentes)),
así que se buscan las hijas (`find_children`): las de `GET /api/session` con `parentID` (en cualquier nivel) y las que el
vigilante vio crear en los eventos (`session.created` con `parentID`), por si la lista no las diera.

- **Paginación.** Los mensajes y las sesiones se piden página a página mientras la respuesta traiga `cursor.next`, que la API
  da también en la última página: se para con una página vacía o un cursor repetido (y a las 500 páginas). La página 2 se
  pide **solo con `?cursor=`** (con `order` a la vez da 400). Los mensajes se guardan sin repetir ids.
- **Los ids de las hijas salen de la VM**, así que se validan (`ses_…` sin separadores de ruta) antes de usarlos en un nombre de
  fichero o en una ruta de la API.
- **Nunca lanza.** Un fallo de la API (un código de error, un JSON raro) se anota y se sigue con lo demás: el `error` de
  `result.json` dice «recogida a medias: …» si se guardó algo, o «No se recogió la conversación de OpenCode: …» si no. Si la API
  no responde (curl no conecta, sbx falla), se deja de intentar todo con un solo aviso, porque cada intento puede tardar. Un
  fallo de la recogida **no cambia el estado** de la ejecución.
- Sin sesión (el servidor no llegó a crearla) no hay nada que recoger y la recogida queda sin error, con el transcript vacío.

## Con `--terminal`: todas las sesiones

La persona puede abrir más sesiones en el TUI, así que `collect_native(…, every_session=True)` recoge **todas las de
`GET /api/session`** (la VM es de una sola ejecución) y devuelve un `OpenCodeCollectInfo` con lo que los ficheros no
dicen: la entrada de cada sesión en la lista, si la lista llegó entera (`listed`) y de cuáles faltan mensajes
(`incomplete`). La creada antes de abrir el TUI va en `opencode-export.json` y las demás, en `opencode-export-<id>.json`.

`load_every_session(native, initial_id, info)` las lee. Principales son las que no tienen `parentID`; `main` es la del
mensaje del asistente más reciente y `others`, las demás. De una copia (`fork`) se descartan los mensajes anteriores a
su `time.created`, que repiten los del original; `native/` los conserva. Los números salen de
`result.opencode_terminal_numbers`, y `Execution` los pasa como los de Claude (`terminal_metrics`), no por
`RunOutcome.opencode`, que es `None` para que el estado salga del código de salida
([contrato](../contrato.md#run---terminal)).

## Cómo se lee

`load_conversation(native, session_id)` devuelve una `Conversation` con la sesión principal (`main`) y las hijas
(`children`). Para cada sesión usa el export y, si falta o no vale, los mensajes. Las hijas son los
`opencode-export-*.json` y `opencode-messages-*.json` que haya. Lo que no se puede leer queda en `warnings`, y sin export ni
mensajes de la principal, `main` es `None`. Tampoco lanza. [El transcript](transcript.md#opencode) se hace de ahí.

## De dónde sale cada número de `result.json`

`Execution` pasa la conversación leída a `result.build_result(conversation=…)`. Con Claude, estos números salen del evento
`result`; con OpenCode no hay, y salen de la sesión y de los mensajes:

| Campo | De dónde |
|---|---|
| `tokens` y `cost_usd` | la sesión principal (`info` del export, o la última lectura de la API) **más cada sesión hija**. Una sesión sin números suma los de sus mensajes. Los de la principal ya incluyen el título que OpenCode genera al final |
| `models` y `models_used` | por modelo (`proveedor/modelo`), la suma de `tokens` y `cost` de los mensajes del asistente de **todas** las sesiones. El título no está en los mensajes (lo genera otro modelo), así que `models` suma algo menos que `tokens` y `cost_usd`. Sin mensajes, un solo modelo, el de la sesión, con los totales |
| `turns` | los mensajes `assistant` de todas las sesiones |
| `duration_api_ms` | la suma de `streamed − created` de cada mensaje del asistente (`completed − created` si falta `streamed`; `null` si no hay ninguno). Con subagentes **se solapa**: es tiempo de API acumulado, no de reloj |
| `final_message` | el último texto del último mensaje del asistente de la **sesión principal** que tenga texto |
| `agent_version` | `GET /api/info` (`version`) o, si no llegó, `opencode --version` en la VM, sin el prefijo `opencode v` |
| `session_id` | el de la sesión principal |
| `tool_calls`, `subagents` | del transcript, igual que con Claude (cuentan también lo de las hijas) |
| `agent_exit_code` | `null` casi siempre ([opencode](opencode.md#el-servidor-sigue-vivo-hasta-shutdown)) |

`tokens.reasoning` de la sesión puede no coincidir con la suma por mensaje: viene así de OpenCode. Con modelos gratis `opencode/*`
el coste es 0.

Si fallan el export y los mensajes, no hay transcript (uno vacío diría «no pasó nada»), `tool_calls`, `subagents`, `turns`,
`final_message` y `duration_api_ms` quedan en `null` con la nota en `error`, y `tokens`, `cost_usd` y `models` salen de la
sesión tal como la dio la API.

## Cómo se clasifica el estado

Antes de mirar la sesión, igual que con Claude: una excepción es `infra_error`, una parada pedida es `stopped` y pasar el
límite del host es `timeout` ([`Execution`](execution.md#la-clasificación-del-estado)). Si la sesión acabó
(`result.classify_opencode`, por su `outcome`):

| `outcome` | Estado |
|---|---|
| `succeeded` | `completed` |
| `failed` | `quota_exhausted` si su `error` es de cuota; si no, `failed`, con el `error` de OpenCode (`tipo: mensaje`) en el texto |
| `interrupted` (sin que lo pidiera agent-sandbox) | `failed` |

El `error` es el de `session.execution.failed` y, si ese evento no llegó, el del `idle` de la conversación recogida
(`last_error`). **Una cuota agotada se reconoce por reglas** (`opencode.is_quota_error`), no por un único valor, y no se ha
podido comprobar con una cuota real ([ADR-14](../ADR.md#adr-14--la-cuota-agotada-de-opencode-se-reconoce-por-reglas-sobre-su-error)):

- su `type` es de la lista `QUOTA_ERROR_TYPES` (`provider.free-limit`, `provider.go-limit`, `provider.budget-limit`,
  `provider.model-budget-limit`, `provider.quota`, `provider.chatgpt-limit` y `provider.chatgpt-workspace-limit`); o
- su `status` es 402; o
- su `status` es 429, el tipo no es `provider.rate-limit` y su mensaje o su cuerpo hablan de cuota, créditos o facturación.

Cualquier otro error (`provider.auth`, `provider.no-route`, `provider.rate-limit`, `aborted`, `tool.execution`…) es `failed`.

Si no hay `outcome` (se paró, se pasó el límite o el servidor murió antes de que acabara la sesión), no se mira la sesión: lo
dice la parada, el límite del host o el código del servidor (124 `timeout`, 125 `infra_error`, otro `failed`).
