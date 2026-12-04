---
type: tecnico
title: Configuración de una factoría y su token
description: Qué hace falta para que el token no salga en fmt, slog, JSON ni en un error, y cómo se comporta encoding/json al leer el JSON de una factoría.
tags: []
sources:
  - resource: /software-factory/engine/internal/config/secret.go
  - resource: /software-factory/engine/internal/config/config.go
  - resource: /agents_plans/2026-12-03-software-factory-go/arquitectura.md
  - resource: ADR.md
---

# Configuración de una factoría y su token

Qué campos tiene el JSON y cómo se valida está en especificación §2.2, arquitectura §3.1 y
[`config.go`](/software-factory/engine/internal/config/config.go). Aquí va lo que no se ve ahí.

## El token (`config.Secret`)

- `Secret` se oculta con cuatro métodos y ninguno sobra: `String` (`%v`, `%s`), `Format` (todos los
  verbos, también `%#v` y `%d`, que se saltan `String`), `LogValue` (un atributo de `slog` que es
  el propio `Secret`) y `MarshalText` (un struct que lleva el `Secret` dentro, serializado por
  `encoding/json` o por el `JSONHandler` de `slog`). No se quita ninguno (ADR-07 de [ADR.md](ADR.md)).
- El `JSONHandler` de `slog` serializa un struct con `encoding/json` y **no** llama al `LogValue`
  de sus campos. Un tipo que tenga que ocultarse dentro de un struct que se registre necesita
  `MarshalText` (o `MarshalJSON`), no solo `LogValue`.
- `Config` no se serializa para volver a leerse: el token volvería como `***`.
- Los errores de `encoding/json` (Go 1.27) no llevan valores, solo el tipo, el campo o el carácter
  que falla, así que un token mal puesto no sale en el error de `Load`. La excepción: si el token
  se escribe como **clave** del JSON, `DisallowUnknownFields` da `unknown field "<token>"` y el
  error de `Load` lo lleva. `config` no lo tapa.

## `encoding/json` (v1) al leer el JSON

- Las claves casan sin mirar mayúsculas: `"Token"` se lee como `token`.
- Una clave repetida no es error, ni con `DisallowUnknownFields`: gana la última.
- Si un campo es de un struct anónimo, el error de un valor mal puesto saca el tipo entero con sus
  etiquetas. Por eso los structs anidados del JSON (`Author`) son tipos con nombre y con sus
  etiquetas JSON.
