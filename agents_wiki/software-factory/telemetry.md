---
type: tecnico
title: La telemetría de un issue (paquete telemetry)
description: Qué hay que respetar al escribir líneas de telemetria.jsonl o tocar sus cuentas (constantes de vuelta, fecha en segundos, qué va a null, líneas saltadas, la vuelta en curso) y cómo se prueba la ida y vuelta contra el jsonl real de bash.
tags: []
sources:
  - resource: /software-factory/engine/internal/telemetry/
  - resource: /agents_plans/2026-12-03-software-factory-go/arquitectura.md
  - resource: /agents_plans/2026-12-03-software-factory-go/especificacion.md
  - resource: ADR.md
---

# La telemetría de un issue (paquete `telemetry`)

El formato de `telemetria.jsonl` es el de la versión en bash (`formatos.md`, «Telemetría», en
`/home/logongas/Documentos/desarrollo/bucle-ralph/prueba-bucle-ralph/factory/`) con los cambios de
especificación §9.3. Qué cuenta el tope y los fallos está en especificación §6.8 y §6.9. Aquí va lo
que no se ve en el código.

## Reglas al escribir líneas

- **Los nombres de los campos son los de `formatos.md`**, no los orientativos de arquitectura §3.7.
  Un `telemetria.jsonl` de la versión en bash tiene que leerse y volver a escribirse igual.
- **Los valores de las líneas de vuelta se escriben con las constantes de `line.go`**
  (`ResultOK`, `KindAnswer`, `ReasonCut`…), nunca con literales en `factory`: una errata rompería
  el tope o los fallos sin que nada avise (ADR-32 de [ADR.md](ADR.md)).
- **`fecha` se pone sin recortar**: `Append` la deja en segundos para todas las líneas, e
  `inicio_ms` lleva los milisegundos de la misma lectura del reloj (ADR-33). Con una hora en UTC sale
  `Z` y no `+00:00`.
- **Lo que no se sabe va a `null`** con un puntero sin `omitempty`. En `tokens` solo
  `razonamiento` puede ser `null` (ADR-34). `fase` y `duracion_ms` no son punteros: en las líneas de
  vuelta salen `""` y `0`, no `null`; la línea final de la vuelta la monta `factory` y puede
  rellenarlos.
- **Las cuentas se piden con la `iniciada` de la vuelta en curso ya escrita**: la última `iniciada`
  del fichero sin final es la vuelta en curso y no cuenta; las demás sin final cuentan como fallo
  con `motivo: "vuelta cortada"`. Dan lo mismo con la vuelta en curso abierta o ya cerrada
  (ADR-36).
- **Las cuentas siguen el orden del fichero**, nunca `inicio_ms`: el reloj puede ir hacia atrás.

## Qué se salta al leer

`Lines` es estricta al revés que la lectura de la salida de claude (ADR-22): salta lo que no es un
objeto JSON y las líneas con un campo de otro tipo, y acepta campos desconocidos (ADR-35). Una
línea saltada no cuenta para la vuelta, el tope ni los fallos.

- Trampa de `encoding/json`: `json.Unmarshal([]byte("null"), &line)` no da error y deja la `Line`
  vacía (una vuelta 0). Por eso se rechaza lo que no empieza por `{`, no basta con mirar el error.

## Cómo se escribe

`Append` escribe como jq: sin escapar `<`, `>` ni `&`, y cada línea entera en un solo `Write` con
`O_APPEND` (ADR-37). Si se cambia la forma de escribir hay que mantener las dos cosas.

## Cómo se prueba

```bash
go test ./engine/internal/telemetry/...
```

- `testdata/issue-22.jsonl` es una copia literal del `telemetria.jsonl` real del issue 22 de
  `prueba-bucle-ralph`
  (`agents_plans/22-refactorizar-la-parte-de-angular/telemetria.jsonl`). No se edita: es lo que
  prueba que el formato es el de bash.
- Para comparar «el mismo JSON normalizado» se decodifican las dos líneas a `map[string]any`: así no
  cuentan el orden de los campos ni el escapado. Los floats del jsonl real
  (`0.6632859999999999`) vuelven iguales con `float64`.
- La prueba de que las cuentas siguen el orden del fichero solo sirve si ordenar por `inicio_ms`
  diera otro resultado: se construye con `inicio_ms` decrecientes.
