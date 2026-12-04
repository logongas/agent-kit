---
type: tecnico
title: Las marcas y el envoltorio de los comentarios (paquete comment)
description: Qué hay que respetar al leer marcas o títulos de los comentarios de la fábrica (línea entera, \r normalizados, marca estricta), al sanear texto ajeno (campo a campo, fronteras, vallas) y al recortar a MaxLen, y por qué un Pendiente se comprueba en Go además de en el esquema.
tags: []
sources:
  - resource: /software-factory/engine/internal/comment/
  - resource: /agents_plans/2026-12-03-software-factory-go/arquitectura.md
  - resource: /agents_plans/2026-12-03-software-factory-go/especificacion.md
  - resource: ADR.md
---

# Las marcas y el envoltorio de los comentarios (paquete `comment`)

Qué marcas hay, dónde van y qué estado sale de ellas está en especificación §6.3, §6.6 y §7, y en
arquitectura §3.8 (ver también `doc.go` del paquete). Aquí va lo que no se ve en el código.

## Reglas al leer marcas y títulos

- **Todo lo que lee marcas o títulos quita antes los `\r`** (`splitLines`): los comentarios editados
  en la web de GitHub llegan con `\r\n`. Una función nueva que lea un comentario usa `splitLines`,
  no `strings.Split(body, "\n")`; si no, `<\r!--` o un título con `\r` al final se leerían distinto.
- **`KeepsRound` y `Closing` comparan la línea del título entera**, la primera tras las marcas. El
  `not` de `Pendiente` de los esquemas `respuestas-*` rechaza esos títulos como prefijo (ADR-18 de
  [ADR.md](ADR.md)): un título nuevo que lea el Engine se añade en los dos sitios.
- **El título de un `Pendiente` lo decide Go, no el esquema**: `respond` compone
  `AnswerApplied(comentario, nil)` y, si `KeepsRound` o `Closing` lo leen como suyo, es `sin
  esquema` (ADR-42). Por eso `AnswerApplied` tiene que dar el mismo título con y sin commits.
- **`ParseMarker` solo acepta lo que escribe `Marker.String`**: N sin signo ni ceros a la
  izquierda, SHA en minúscula, la marca al principio de la línea (ADR-46). Si se cambia el formato
  de la marca, se cambian las dos a la vez.
- **`Strip` corta desde la línea exacta `<!-- factory:telemetria -->` hasta el final** (ADR-43).
  `telemetryMark` repite a propósito la constante `closedMarker` de `telemetry`: si cambia una, se
  cambia la otra.

## Reglas al sanear texto ajeno (plantillas de la tarea 13)

`Sanitize` se aplica a cada campo que no escribe el Engine, dentro del método que compone el
comentario (arquitectura decisión 21). Quita `<!--` y `\r` en una sola pasada (ADR-45). Al escribir
una plantilla:

- **Entre dos campos ajenos va texto del Engine que no pueda completar un `<!--`**: nada de guiones
  ni `!` sueltos en la frontera, porque `<!` + `--` de dos campos saneados vuelve a formar la marca
  (ADR-47). La prueba de inyección mira el cuerpo completo, no cada campo.
- **La valla que rodea texto ajeno lleva una comilla invertida más que la secuencia más larga del
  texto, y como mínimo 3**, y el texto ajeno que deja abierta una valla (también `~~~`) se cierra al
  final de ese texto, ya saneado y recortado (ADR-48). Si no, líneas del Engine como las casillas
  caen dentro de un bloque: en GitHub no se pueden marcar y `fit` podría recortarlas. Qué es una
  valla se decide con la misma regla que `codeBlocks` (un helper común, no dos criterios), y las
  `~~~` se cierran aunque `codeBlocks` no las vea, porque GitHub sí las ve.

## El recorte a `MaxLen`

`MaxLen` son caracteres (runas), no bytes: lo que pasa de ahí lo rechaza GitHub con un 422. `fit`
acorta primero los bloques de código cerrados más largos, dejando sus primeras líneas y «… N líneas
más» antes de la valla de cierre, y solo si no basta corta el final (ADR-44). Como las marcas van
al principio, el corte nunca las quita.
