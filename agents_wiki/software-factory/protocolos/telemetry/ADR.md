---
description: Por qué telemetria.jsonl se escribe, se lee y se resume como se hace y qué se descartó.
---

# Decisiones de la telemetría

Cada decisión lleva un número `ADR-NN` correlativo que no se reutiliza.

## ADR-01 · Los valores de las líneas de vuelta son constantes exportadas sin tipo

**Contexto:** el tope y los fallos se cuentan comparando `sesion`, `tipo`, `resultado` y `motivo`
de las líneas de vuelta con textos fijos (`"vuelta"`, `"respuesta"`, `"bien"`, `"vuelta
cortada"`…), y esas líneas las escriben `telemetry` y `factory`.
**Decisión:** `telemetry` exporta esos valores como constantes sin tipo (`SessionTurn`,
`KindNormal`/`KindAnswer`, `ResultStarted`/`OK`/`Failed`/`Quota`/`Cut`, `ReasonCut`, en
`/software-factory/engine/internal/protocolos/telemetry/line.go`) y quien escribe una línea de vuelta las usa.
Al no tener tipo, los campos de `Line` y el `kind` de `Started` siguen siendo `string`.
**Alternativas descartadas:** escribir los literales donde se usan: una errata en `factory` rompería
en silencio el tope o los fallos. Añadirlas cuando las use `factory`: el contrato es de este paquete
desde ya. Un tipo propio (`type Result string`): obligaría a convertir en cada campo de `Line` y
en `Started` sin ganar nada, porque el valor sale de un JSON que puede traer cualquier texto.
**Consecuencias:** un `resultado`, `tipo` o `motivo` nuevo de las líneas de vuelta se añade como
constante en `line.go`, no como literal en `factory`.

## ADR-02 · `fecha` se escribe en segundos, recortada en `Append`

**Contexto:** en la versión en bash `fecha` es ISO 8601 en segundos con zona
(`2026-12-01T22:51:05+01:00`) e `inicio_ms` lleva los milisegundos. Un `time.Time` de Go se
codifica con nanosegundos.
**Decisión:** `Append` recorta `fecha` a segundos antes de codificar, sea cual sea la línea (de
sesión, de red, iniciada o final). `inicio_ms` lleva los milisegundos de la misma lectura del reloj
(`/software-factory/engine/internal/protocolos/telemetry/file.go`).
**Alternativas descartadas:** recortar solo en `Started`: las líneas de sesión y las finales que
monta `factory` saldrían con nanosegundos. Dejar los nanosegundos: rompe el formato de bash. Un
tipo de fecha propio con `MarshalJSON`: más código para lo mismo.
**Consecuencias:** quien monta una `Line` pone el `time.Time` tal cual y no lo recorta. Con una
hora en UTC Go escribe `Z`, no `+00:00`; las expresiones de `telemetria.sh` que leen `fecha` (miran
`^AAAA-MM-DDTHH:MM`) la aceptan igual.

## ADR-03 · En `Tokens` solo `razonamiento` es puntero

**Contexto:** lo que no se sabe va a `null`, pero hacer puntero cada número
de `tokens` complica a quien los suma.
**Decisión:** dentro de `Tokens` solo `razonamiento` es `*int64`; `entrada`, `salida`,
`cache_leida` y `cache_escrita` son `int64`. Lo que puede faltar entero (`tokens`, `modelos`) sí
puede ir a `null`.
**Alternativas descartadas:** todos punteros: en los 339 `telemetria.jsonl` reales de la versión
en bash, el único campo de `tokens` que sale `null` es `razonamiento`, que es también el único
puntero de `agent.Usage`.
**Consecuencias:** si una versión de claude dejara de traer otro campo de `tokens`, saldría `0` y
no `null`; habría que hacerlo puntero en `Tokens` y en `agent.Usage` a la vez.

## ADR-04 · `Lines` salta las líneas con un campo de otro tipo, al revés que ADR-03 de `integraciones/claude/ADR.md`

**Contexto:** el `telemetria.jsonl` puede tener una línea cortada (el Engine se cayó al escribir) o
editada a mano. ADR-03 de `integraciones/claude/ADR.md` tolera un campo de otro tipo en la salida de claude.
**Decisión:** `Lines` salta toda línea que no sea un objeto JSON (también `null`, `42` o una línea
cortada) y toda línea con un campo de otro tipo; los campos desconocidos se aceptan
(`/software-factory/engine/internal/protocolos/telemetry/file.go`).
**Alternativas descartadas:** tolerar el campo de otro tipo como ADR-03 de `integraciones/claude/ADR.md`: aquella es para la salida
de claude, que el Engine no controla; este fichero lo escribe el Engine, y una línea a medio leer
daría cuentas engañosas (una `vuelta` a 0, un `resultado` vacío). Fallar con la primera línea rota:
un issue se quedaría sin poder contar vueltas por una línea.
**Consecuencias:** una línea saltada no cuenta para la vuelta, el tope ni los fallos. Ojo:
`json.Unmarshal("null", &line)` no da error y deja la `Line` vacía; por eso se rechaza lo que no
empieza por `{`.

## ADR-05 · La vuelta en curso es la última `iniciada` del fichero y el final se busca por número de vuelta

**Contexto:** `ConsecutiveFailures` y `TurnsSinceAnswer` tienen que distinguir la `iniciada` de la
vuelta en curso (no cuenta) de las que dejó una caída (cuentan como fallo), y saber cuál tiene
final. Entre la `iniciada` y su final van las líneas de sesión de la vuelta.
**Decisión:** la vuelta en curso es la última línea `iniciada` del fichero, aunque detrás vengan
sesiones suyas, si no tiene final. El final de una `iniciada` es cualquier línea de vuelta con su
mismo `vuelta` en cualquier parte del fichero. Las demás `iniciada` sin final se cuentan como esa
misma línea (con su `tipo`, `fecha` y `vuelta`) con `resultado: "fallo"` y `motivo: "vuelta
cortada"`, en su sitio (`/software-factory/engine/internal/protocolos/telemetry/count.go`).
**Alternativas descartadas:** tomar como vuelta en curso la última línea del fichero: deja de serlo
en cuanto se escribe una sesión.
**Consecuencias:** las cuentas dan lo mismo con la vuelta en curso abierta o ya cerrada, así que
`factory` puede llamarlas antes o después de escribir la línea final.

## ADR-06 · `Append` escribe como jq: sin escapar `<`, `>` ni `&`, y la línea en un solo `Write`

**Contexto:** `encoding/json` escapa por defecto `<`, `>` y `&` (`\u003c`…), y jq, que escribía
el fichero en bash, no. Además una línea escrita en dos trozos podría quedar mezclada o cortada.
**Decisión:** `Append` codifica con `SetEscapeHTML(false)` y escribe la línea entera, con su `\n`,
en un solo `Write` sobre el fichero abierto con `O_APPEND` y modo 0600
(`/software-factory/engine/internal/protocolos/telemetry/file.go`).
**Alternativas descartadas:** el escapado por defecto: un `motivo` o un `resultado` con `<` o `&`
saldría distinto del de bash y peor de leer a mano.
**Consecuencias:** al leer da igual (los dos escapados decodifican igual). Una caída a mitad deja
como mucho una línea cortada al final, que `Lines` salta (ADR-04).

## ADR-07 · `ClosedBlock` da lo que daría `telemetria.sh` sobre el jsonl que escribiría `Append`

**Contexto:** el bloque de «Cerrado» tiene que ser idéntico al de la versión en bash,
pero `ClosedBlock` recibe `[]Line`, no el jsonl: los campos vacíos, las fechas y el orden de las
claves de `modelos` ya no se distinguen como en el fichero de bash.
**Decisión:** la referencia es la salida de `telemetria.sh` sobre el jsonl que escribiría `Append`
con esas líneas. De ahí sale: `fase` y `resultado` vacíos dan `""` en la tabla, no `—`; `donde`
vacío va a `null` en el JSON; `fecha` se escribe con `time.RFC3339Nano`; y, si dos modelos de una
sesión empatan en coste, el principal es el último por nombre, que es lo que hace `max_by` de jq
(el último de mayor valor en el orden de claves) sobre un jsonl de `Append`, donde `encoding/json`
ordena las claves de un map (`/software-factory/engine/internal/protocolos/telemetry/closed.go`,
`closedsum.go`).
**Alternativas descartadas:** distinguir en `Line` lo vacío de lo nulo para copiar cada `—` de
bash: más punteros en `Line` para casos que no hay en ningún jsonl real. Guardar el orden de las
claves de `modelos` para el desempate: `map` no lo tiene y no hay empates reales.
**Consecuencias:** da lo mismo que el programa jq de bash (comparado sobre los 24 jsonl reales de
la máquina y 1500 aleatorios: 0 diferencias). Solo podría diferir con un jsonl editado a mano o de
bash con `null` en `fase`, `sesion`, `resultado`, `duracion_ms`, `vuelta` o `fecha`, con `+00:00`
en `fecha`, o con dos modelos empatados y las claves desordenadas; no hay ninguno.

## ADR-08 · Los números calculados del JSON plegado se escriben como jq 1.7, con `jqFloat`

**Contexto:** jq 1.7 escribe un número calculado (una suma, un `round`) con las cifras justas para
volver a leerlo, pero en notación científica si la primera cifra significativa está en la cuarta
decimal o más allá (`0.000012` → `1.2e-05`, `0.0001` → `0.0001`) o si tiene más de 15 ceros detrás
de sus cifras (`1e+16`). Los números que lee y no toca los repite tal cual. `encoding/json`
escribiría `0.000012` y `1e-7`.
**Decisión:** las sumas y los costes redondeados del JSON plegado son `jqFloat`, con un
`MarshalJSON` que sigue la regla de jq
(`/software-factory/engine/internal/protocolos/telemetry/closedformat.go`).
**Alternativas descartadas:** `float64` con `encoding/json`: un coste pequeño o un total redondo
grande saldrían con otros bytes que bash.
**Consecuencias:** un número calculado nuevo del JSON va como `jqFloat`, no como `float64`.

## ADR-09 · Sin sesiones el bloque dice «No hay telemetría», también con solo líneas de vuelta

**Contexto:** las líneas `sesion: "vuelta"` no cuentan en el bloque. Un fichero con solo líneas de
vuelta se queda sin sesiones. En bash, «No hay telemetría» solo sale si el fichero no existe; con un
fichero sin sesiones el programa jq saca las tablas vacías con «**0 sesiones**».
**Decisión:** sin sesiones tras quitar las líneas de vuelta, `ClosedBlock` da la marca y
`_(No hay telemetría de este issue.)_`, como sin líneas.
**Alternativas descartadas:** copiar el «0 sesiones» de bash: con líneas de vuelta saldría otra
cosa que sin ellas, y las líneas de vuelta no tienen que cambiar el bloque.
**Consecuencias:** las líneas de vuelta nunca cambian el bloque.

## ADR-10 · Un JSON que no se puede codificar deja el aviso de bash, no un error

**Contexto:** `encoding/json` no codifica `Inf` ni `NaN`, y un coste así no se puede escribir en el
JSON plegado. `ClosedBlock` devuelve un `string` para un comentario que se publica igual.
**Decisión:** si el JSON no se puede codificar, el bloque es la marca y
`_(No se ha podido generar la telemetría.)_`, el aviso que pone `cerrar.sh` de la versión en bash
cuando `telemetria.sh` falla.
**Alternativas descartadas:** un `panic`: tumbaría el Engine por un dato de telemetría. Devolver un
error: nadie lo trataría mejor que con ese aviso, y complica la firma.
**Consecuencias:** `ClosedBlock` no falla; un dato imposible solo cuesta las tablas de ese issue.
