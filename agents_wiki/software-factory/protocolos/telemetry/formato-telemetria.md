---
description: El formato de telemetria.jsonl, la telemetría de un issue (dónde está y cuándo se escribe cada línea, los campos y valores de las líneas de vuelta, de sesión de agente y de red de seguridad, el orden del resultado de una sesión, cómo se cuentan los fallos seguidos y las vueltas cortadas, cómo se arma el bloque de telemetría del comentario «Cerrado» y un ejemplo).
---

# El formato de `telemetria.jsonl`

Cada issue tiene su `telemetria.jsonl` en la carpeta de trabajo de la factoría:
`issues/<N>/telemetria.jsonl` (ver «La carpeta de trabajo» en los
[detalles del Engine](/software-factory/DETALLES.md#la-carpeta-de-trabajo)). Es **la única memoria entre vueltas**: el número
de la vuelta siguiente, los fallos seguidos y el tope de vueltas salen de él, y el bloque de
telemetría del comentario de cierre también. Una línea es un objeto JSON y solo se añade al final.

Lo escribe y lo lee el paquete `telemetry`
([`line.go`](/software-factory/engine/internal/protocolos/telemetry/line.go) tiene el tipo `Line`, con sus
etiquetas JSON; el resto, en la misma carpeta). Qué hay que respetar al tocarlo está en
[telemetry.md](telemetry.md). Esta página cuenta cómo es el fichero, sin repetir lo que el código
dice mejor: los nombres exactos de los campos y de las constantes se miran en `line.go`.

## Qué líneas hay y cuándo se escribe cada una

Todas tienen los mismos campos (los que no valen para un tipo salen en `null`, o no salen). Lo que
las distingue es `sesion`:

| Línea | `sesion` | Quién la escribe y cuándo |
|-------|----------|---------------------------|
| Vuelta, `iniciada` | `vuelta` | `startTurn`, al elegir el issue, antes de lanzar nada |
| Sesión de agente | el tipo de agente (`decidir-fase`, `fusionar`, `respuestas-dudas`, `respuestas-cerrar`) o, si es el agente de fase, el nombre del skill (`do-factory-fase-…`) | `land`, al acabar la sesión y saber si hay commits; una sola vez por sesión |
| Red de seguridad | `red de seguridad` | `safetyNet`, al acabar la orden de verificar |
| Vuelta, final | `vuelta` | `recordTurn`, al acabar la vuelta; o `abandon`, que escribe `cortada` si la vuelta se corta por una parada |

Una vuelta deja, por tanto, su `iniciada`, **ninguna o varias** líneas de sesión y de red, y su
línea final, en ese orden. Si la sesión no llega a lanzarse o a guardarse (infraestructura que no
responde, una parada), no hay línea de sesión. Si no se puede escribir la línea de una sesión o de
una red solo se avisa en el log: es para las tablas de «Cerrado» y no vale parar la vuelta por ella.
Si se cae el Engine a mitad, la vuelta se queda con su `iniciada` y sin línea final (ver
[Cómo se cuentan los fallos](#cómo-se-cuentan-los-fallos-y-el-tope)).

## Los campos

Todos van siempre en la línea salvo los que dicen «solo en…», que se omiten. Lo que no se sabe va a
`null`: `fecha` e `inicio_ms` salen de la misma lectura del reloj.

| Campo | Tipo | Qué es |
|-------|------|--------|
| `fecha` | texto ISO 8601, en segundos, con zona (`Z` si es UTC) | Sesión y red: cuándo empezaron (la red, antes de preparar su sandbox). Vuelta: cuándo se escribe la línea |
| `inicio_ms` | entero | La misma hora, en milisegundos desde 1970 |
| `issue` | entero | Número del issue |
| `vuelta` | entero | Número de la vuelta: la mayor del fichero más uno, contando también las `iniciada` |
| `fase` | texto | Sesión de agente de fase: la fase que lanza. `decidir-fase`: la fase que ha elegido, o `Error` si su resultado no vale. `fusionar`: `Fusionando`. `respuestas-*`: `Respondido`. Red: `Terminado` en la vuelta normal y `Respondido` en la de respuesta. Líneas de vuelta: `""` |
| `sesion` | texto | Ver la tabla de arriba |
| `tipo` | `normal` o `respuesta` | Solo en las líneas de vuelta: si la vuelta trabaja el issue o aplica la respuesta de una ronda |
| `donde` | `sandbox` o `verificar` | Solo en sesión y red: `sandbox` la sesión de agente, `verificar` la red. No sale en las de vuelta |
| `session_id` | texto o `null` | El id de la sesión de claude; `null` si claude no dejó salida y en red y vuelta |
| `rc` | entero o `null` | Código de salida de la orden lanzada (124 con un timeout); `null` en las de vuelta |
| `resultado` | texto | Ver los valores más abajo |
| `motivo` | texto | Solo en la línea final `fallo` de una vuelta: por qué ha fallado (`timeout`, `rc 1`, `sin esquema`, el motivo que dé `factory`…) |
| `error` | `true`, `false` o `null` | Sesión: si ha ido mal (`is_error` de claude, o un `resultado` que no es `success`). Red: si ha fallado. Vuelta: `null` |
| `duracion_ms` | entero | Lo que ha durado: de la sesión, solo la orden; de la red, lo que ha esperado la vuelta, desde antes de preparar el sandbox, con las esperas de infraestructura incluidas. En las de vuelta, `0` |
| `duracion_claude_ms`, `duracion_api_ms` | entero o `null` | Lo que cuenta claude de su duración total y de la de la API |
| `turnos` | entero o `null` | Turnos de la sesión, según claude |
| `tokens` | objeto o `null` | Los de la salida de claude (`usage`), no la suma de los modelos: `entrada`, `salida`, `cache_leida`, `cache_escrita` y `razonamiento`, que es el único que puede ser `null`. `null` entero si claude no dejó salida |
| `modelos` | objeto o `null` | Por cada modelo (`claude-…`), con los subagentes incluidos: `coste_usd`, `entrada`, `salida`, `cache_leida`, `cache_escrita` |
| `coste_usd` | número o `null` | Coste que dice claude de la sesión |
| `subagentes`, `permisos_denegados` | entero o `null` | Lo que dice claude |
| `dentro_de_sesion` | `false` | Solo en la red de seguridad: hoy siempre `false` (ninguna red corre ya dentro de una sesión) |

Sin salida de claude (no hay objeto de resultado: lo normal en un timeout), todos los campos de
claude de una sesión salen `null` y solo quedan `rc`, `resultado`, `error` y las duraciones.

### `resultado`

- **Sesión de agente**: el primero que se cumple de esta lista (`sessionResult`, en
  [`session.go`](/software-factory/engine/internal/factory/session.go)):
  1. `timeout`: el límite vencido o el código 124.
  2. `sin JSON`: claude no ha dejado objeto de resultado.
  3. El `subtype` de claude, si no es `success` (`error_max_turns`…).
  4. `sin esquema`: la salida no trae `structured_output` o no cumple el esquema del agente.
  5. `success`.

  `resultado` habla de la salida: con `rc` distinto de 0 y una salida buena sale `success` y el
  fallo se ve en `rc` y en `error`; el motivo de la vuelta será «rc N». `land` lo cambia a
  `sin esquema` (y `error` a `true`) si después ve que la respuesta no vale, por ejemplo una
  respuesta Humano o Cerrar de `respuestas-*` con commits. La cuota agotada no tiene `resultado`
  propio: la salida de claude no trae `structured_output`, así que sale `sin esquema`; que es cuota
  lo dice la línea final de la vuelta.
- **Red de seguridad**: `bien` o `mal`.
- **Vuelta**: `iniciada` (la primera línea), y la final, que es una de `bien`, `fallo` (con su
  `motivo`), `cuota` (cuota de Claude agotada) o `cortada` (parada limpia, o `--run-once` que
  tendría que esperar). Una red de seguridad que da `mal` en la vuelta normal no es un fallo de la
  vuelta: el issue sigue en el bucle y la vuelta acaba `bien`.

## Un ejemplo

Una vuelta normal (la 1 del issue 22) con una sesión de `decidir-fase` y una red de seguridad que
pasa. Los valores son inventados; las líneas las ha escrito el código de `Append` (cada una va en
una sola línea de fichero):

```jsonl
{"fecha":"2026-12-01T22:51:05+01:00","inicio_ms":1796161865855,"issue":22,"vuelta":1,"fase":"","sesion":"vuelta","tipo":"normal","session_id":null,"rc":null,"resultado":"iniciada","error":null,"duracion_ms":0,"duracion_claude_ms":null,"duracion_api_ms":null,"turnos":null,"tokens":null,"modelos":null,"coste_usd":null,"subagentes":null,"permisos_denegados":null}
{"fecha":"2026-12-01T22:51:07+01:00","inicio_ms":1796161867855,"issue":22,"vuelta":1,"fase":"Terminado","sesion":"decidir-fase","donde":"sandbox","session_id":"37dfad6b-0000-4000-8000-000000000001","rc":0,"resultado":"success","error":false,"duracion_ms":10719,"duracion_claude_ms":10343,"duracion_api_ms":9395,"turnos":7,"tokens":{"entrada":4,"salida":1237,"cache_leida":32811,"cache_escrita":34318,"razonamiento":223},"modelos":{"claude-sonnet-5-5":{"coste_usd":0.1529311,"entrada":4,"salida":1237,"cache_leida":32811,"cache_escrita":34318}},"coste_usd":0.1529311,"subagentes":0,"permisos_denegados":0}
{"fecha":"2026-12-01T22:52:25+01:00","inicio_ms":1796161945855,"issue":22,"vuelta":1,"fase":"Terminado","sesion":"red de seguridad","donde":"verificar","session_id":null,"rc":0,"resultado":"bien","error":false,"duracion_ms":65000,"duracion_claude_ms":null,"duracion_api_ms":null,"turnos":null,"tokens":null,"modelos":null,"coste_usd":null,"subagentes":null,"permisos_denegados":null,"dentro_de_sesion":false}
{"fecha":"2026-12-01T22:53:35+01:00","inicio_ms":1796162015855,"issue":22,"vuelta":1,"fase":"","sesion":"vuelta","tipo":"normal","session_id":null,"rc":null,"resultado":"bien","error":null,"duracion_ms":0,"duracion_claude_ms":null,"duracion_api_ms":null,"turnos":null,"tokens":null,"modelos":null,"coste_usd":null,"subagentes":null,"permisos_denegados":null}
```

Una línea final de fallo es igual que la última con `"resultado":"fallo"` y un `"motivo"` detrás
de él (`"motivo":"rc 1"`, por ejemplo).

## Cómo se cuentan los fallos y el tope

Las cuentas están en [`count.go`](/software-factory/engine/internal/protocolos/telemetry/count.go) y solo
miran las líneas de vuelta. Siguen **el orden del fichero**, nunca `inicio_ms` (el reloj puede ir
hacia atrás).

- **Siguiente vuelta**: la mayor `vuelta` del fichero más uno, con las `iniciada` incluidas, para
  que una vuelta cortada no repita número.
- **Fallos seguidos** (`ConsecutiveFailures`, que se compara con `fallos_max`): las vueltas `fallo`
  desde la última vuelta `bien`, de cualquier tipo. `cuota` y `cortada` ni cuentan ni cortan la
  cuenta. Con `fallos_max` fallos seguidos se abre la ronda `fallos` (ver [tema del bucle](../../factory/bucle/TEMA.md), página «bucle y vuelta»).
- **Vuelta cortada**: una `iniciada` sin línea final de la misma `vuelta` (el Engine se cayó) cuenta
  como un fallo con `motivo: "vuelta cortada"`, en el sitio de su `iniciada`. Ese fallo no está en
  el fichero: se saca al leer. La última `iniciada` del fichero es la vuelta en curso y no cuenta;
  por eso las cuentas dan lo mismo con la línea de la vuelta en curso abierta o ya cerrada.
- **Tope de vueltas** (`TurnsSinceAnswer`, que se compara con `tope_vueltas`): las vueltas `normal`
  y `bien` desde la última vuelta `respuesta` y `bien`. Los fallos, las `cuota` y las `cortada` no
  cuentan.
- **Líneas rotas**: `Lines` salta lo que no es un objeto JSON y las líneas con un campo de otro
  tipo (una escritura cortada, una edición a mano); acepta campos que no conoce. Una línea saltada
  no cuenta para nada.

## El bloque de telemetría del comentario «Cerrado»

El comentario «Cerrado» (y el de «Cerrado sin fusionar») lleva al final un bloque que arma
`ClosedBlock` ([`closed.go`](/software-factory/engine/internal/protocolos/telemetry/closed.go)) con las líneas
del fichero **en el momento de comentar**: la sesión de respuesta y la red del cierre ya están; la
línea final de esa vuelta se escribe después y no sale. La carpeta del issue en el repositorio
(`t.folder`) se pasa para citar dónde está el fichero.

- **Qué cuenta**: las líneas de sesión y de red, ordenadas por `inicio_ms`. Las líneas de vuelta no
  son sesiones y no cuentan.
- **Qué lleva**: empieza con la marca `<!-- factory:telemetria -->` (la que reconoce `comment.Strip`,
  ver [comment.md](../comment/comment.md)); después, la tabla «Telemetría por sesión» con una fila por sesión
  (en la fila, `(rc N)`, `(error)` o el `resultado` si la sesión ha ido mal, y `(dentro de la
  sesión)` si `dentro_de_sesion` es `true`, algo que solo traen jsonl antiguos), el total, las tablas
  «por fase» y «por modelo», la nota de que el coste es el de lista de la API y no lo que se paga
  con suscripción, y los mismos datos en JSON dentro de un `<details>`.
- **Las sumas**: la duración de una red con `dentro_de_sesion` a `true` no se suma (ya la cuenta
  la sesión). Los tokens y el coste de una sesión son la suma de sus `modelos` o, si no los trae,
  los de `tokens`. El modelo principal de una sesión es el de más coste; en un empate, el último por
  nombre.
- **Si no cabe**: el bloque ocupa como mucho 60 000 bytes, para que el comentario no pase de los
  65 536 caracteres de GitHub. Si las sesiones no caben, la tabla deja las últimas, con una fila
  «N sesiones anteriores (en `<carpeta>/telemetria.jsonl`)» delante, y el JSON se escribe sin las
  sesiones y con `sesiones_en` apuntando a ese fichero. Sin carpeta del issue (`t.folder` vacía: no
  hay rama `issue-N` o el issue tiene varias carpetas de planes), dice «el jsonl del issue».
- **Sin sesiones**, o sin ninguna línea, el bloque es la marca y `_(No hay telemetría de este
  issue.)_`. Si el JSON no se pudo codificar, la marca y `_(No se ha podido generar la telemetría.)_`.
- **El fichero en git**: el squash del cierre lleva una copia del jsonl tal como está al cerrar, en
  `<carpeta del issue>/telemetria.jsonl`. «Cerrado sin fusionar» no la lleva.

Las decisiones de formato (que el bloque sea byte a byte el de la versión en bash, cómo se escriben
los números) están en [ADR.md](ADR.md), ADR-02 a ADR-10.
