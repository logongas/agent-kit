---
description: Qué hay que respetar al escribir líneas de telemetria.jsonl (la de sesión, con su resultado (timeout, sin JSON, el subtype de la sesión si acaba en error, sin esquema o success) y los tokens de usage; la de la red de seguridad, con su fase y su duración como bash), tocar sus cuentas (constantes, fecha en segundos, qué va a null, líneas saltadas, la vuelta en curso) o el bloque de «Cerrado» (igual que telemetria.sh, números como jq), y cómo se prueba contra los jsonl y la salida reales de bash.
---

# La telemetría de un issue (paquete `telemetry`)

Qué líneas tiene `telemetria.jsonl`, qué significa cada campo, cómo se cuentan los fallos seguidos y
cómo se arma el bloque de «Cerrado» está en [formato-telemetria.md](formato-telemetria.md); el tipo
`Line` está en [`line.go`](/software-factory/engine/internal/protocolos/telemetry/line.go) y las cuentas en
[`count.go`](/software-factory/engine/internal/protocolos/telemetry/count.go). El formato es el de la versión
en bash (versión 1); lo que cambia es que hay una línea por sesión de agente, una por red de
seguridad y dos por vuelta (`iniciada` y la final). Aquí va lo que hay que respetar al tocarlo y no
se ve en el código.

## Reglas al escribir líneas

- **Los nombres de los campos son los de la versión en bash**, no otros que parezcan más claros.
  Un `telemetria.jsonl` de la versión en bash tiene que leerse y volver a escribirse igual.
- **Los valores de las líneas se escriben con las constantes de `line.go`** (`ResultOK`,
  `KindAnswer`, `ReasonCut`, `SessionSafetyNet`, `WhereVerify`…), nunca con literales en
  `factory`: en las de vuelta, una errata rompería el tope o los fallos sin que nada avise (ADR-01
  de [ADR.md](ADR.md)); en las de sesión y de red, las tablas de «Cerrado».
- **`fecha` se pone sin recortar**: `Append` la deja en segundos para todas las líneas, e
  `inicio_ms` lleva los milisegundos de la misma lectura del reloj (ADR-02). Con una hora en UTC sale
  `Z` y no `+00:00`.
- **Lo que no se sabe va a `null`** con un puntero sin `omitempty`. En `tokens` solo
  `razonamiento` puede ser `null` (ADR-03). `fase` y `duracion_ms` no son punteros: en las líneas de
  vuelta salen `""` y `0`, no `null`.
- **Las cuentas se piden con la `iniciada` de la vuelta en curso ya escrita**: la última `iniciada`
  del fichero sin final es la vuelta en curso y no cuenta; las demás sin final cuentan como fallo
  con `motivo: "vuelta cortada"`. Dan lo mismo con la vuelta en curso abierta o ya cerrada
  (ADR-05).
- **Las cuentas siguen el orden del fichero**, nunca `inicio_ms`: el reloj puede ir hacia atrás.
- **La línea de una sesión** la monta `SessionLine` ([`build.go`](/software-factory/engine/internal/protocolos/telemetry/build.go),
  con la `agentrunner.Session` que da `Parse` del `Runner`, ver [agentrunner](../agentrunner/agentrunner.md)) y la escribe `factory` (solo `land`, ver
  [tema del bucle](../../factory/bucle/TEMA.md), página «bucle y vuelta»), que le pone el `resultado` tal cual (por este orden: `timeout`, `sin JSON`, el `subtype` de la sesión si ha acabado en error (`StatusError`), `sin esquema` y `success`) y los `tokens` de
  `usage`, como bash, no la suma de `modelos` (ADR-03 de `factory/bucle/ADR.md`). El resultado va en `success` aunque el
  `rc` no sea 0: el código va en `rc`, y el motivo «rc N», en la línea de vuelta.
- **La línea de la red de seguridad** la monta `SafetyNetLine` (`build.go`) y la escribe solo
  `safetyNet` de `factory` (ver
  [tema del bucle](../../factory/bucle/TEMA.md), página «bucle y vuelta»), con los valores y la fase de bash: `Terminado` en la vuelta normal y
  `Respondido` en la de respuesta, que es donde va la red del cierre. Su `duracion_ms` es, como en
  bash, lo que ha esperado la vuelta: desde antes de preparar el sandbox hasta que acaba la orden,
  con las esperas de `infra` incluidas (con sbx caído sale inflada en las tablas de «Cerrado»). Las
  de sesión, en cambio, usan solo lo que ha durado la orden (`exit.Elapsed`); con eso la red daría
  menos tiempo que bash en las tablas.

## Qué se salta al leer

`Lines` es estricta al revés que la lectura de la salida de claude (ADR-03 de [`protocolos/claude/ADR.md`](../claude/ADR.md)): salta lo que no es un
objeto JSON y las líneas con un campo de otro tipo, y acepta campos desconocidos (ADR-04). Una
línea saltada no cuenta para la vuelta, el tope ni los fallos.

- Trampa de `encoding/json`: `json.Unmarshal([]byte("null"), &line)` no da error y deja la `Line`
  vacía (una vuelta 0). Por eso se rechaza lo que no empieza por `{`, no basta con mirar el error.

## Cómo se escribe

`Append` escribe como jq: sin escapar `<`, `>` ni `&`, y cada línea entera en un solo `Write` con
`O_APPEND` (ADR-06). Si se cambia la forma de escribir hay que mantener las dos cosas.

## El bloque de «Cerrado»

`ClosedBlock(lines, carpeta)` (y `ClosedBlockOf(log, carpeta)`, que lee las líneas del fichero del
issue de la vuelta) da, byte a byte, lo que daría `factory/telemetria.sh` de la versión en
bash sobre el jsonl que escribiría `Append` con esas líneas (ADR-07). Al tocarlo:

- **La referencia es el programa jq de `telemetria.sh`**: ante una duda se mira
  qué hace jq y se copia, también en los casos raros (cifras, redondeos, desempates).
- **Los números que el bloque calcula** (sumas, `round` a 6 decimales) van como `jqFloat` en el JSON
  plegado, nunca como `float64` (ADR-08). Los que jq lee y no toca los repite tal cual.
- **El modelo principal** de una sesión es el de más coste y, si empatan, el último por nombre
  (ADR-07).
- Sin sesiones (sin líneas o solo líneas de vuelta) sale «No hay telemetría» (ADR-09). Si el JSON no
  se puede codificar, el aviso de bash «No se ha podido generar la telemetría» (ADR-10).

## Cómo se prueba

```bash
go test ./engine/internal/protocolos/telemetry/...
```

- `testdata/closed/bash-N.jsonl` (N = 15, 18, 21, 22, 23) son copias literales de
  `.factory/issue-N/telemetria.jsonl` de `prueba-bucle-ralph`, y `bash-N.golden` la salida de
  `factory/telemetria.sh N <carpeta>/N-…` con la carpeta del issue, lanzado desde esa carpeta (el 21 sin
  carpeta: no tiene la suya). No se editan ni se regeneran: son lo que prueba que el formato y el
  bloque de «Cerrado» son los de bash. `bash-22.jsonl` es también el de la ida y vuelta de
  `Append`/`Lines`.
- Los goldens propios (`resultados`, `vacio`, `grande`) cubren lo que bash no tiene (líneas de
  vuelta, `sin esquema`, el límite de 60 000 bytes) y se regeneran con:

  ```bash
  go test ./engine/internal/protocolos/telemetry/ -update
  ```

  Tras regenerarlos hay que volver a comparar `resultados` con el programa jq de bash. Como
  `telemetria.sh` lee `.factory/issue-N/telemetria.jsonl` de la carpeta principal del repositorio,
  para un jsonl cualquiera se saca el programa y se lanza a mano:

  ```bash
  sed -n '/^def pad2/,/^JQ$/{/^JQ$/!p}' \
    /home/logongas/Documentos/desarrollo/bucle-ralph/prueba-bucle-ralph/factory/telemetria.sh \
    > /tmp/programa.jq
  jq -nrR --arg carpeta planes/7-resultados --argjson limite 60000 -f /tmp/programa.jq \
    < testdata/closed/resultados.jsonl | cmp - testdata/closed/resultados.golden
  ```

  (desde `engine/internal/protocolos/telemetry/`). `--arg carpeta` tiene que ser la carpeta que pasa el test a
  `ClosedBlock` (`""` si no pasa ninguna). El caso grande se genera en el test, sin jsonl en
  `testdata`: para pasarlo por jq hay que volcar antes sus líneas con `Append`.
- Para comparar «el mismo JSON normalizado» se decodifican las dos líneas a `map[string]any`: así no
  cuentan el orden de los campos ni el escapado. Los floats del jsonl real
  (`0.6632859999999999`) vuelven iguales con `float64`.
- La prueba de que las cuentas siguen el orden del fichero solo sirve si ordenar por `inicio_ms`
  diera otro resultado: se construye con `inicio_ms` decrecientes.
