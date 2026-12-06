---
description: Por qué el token se oculta en todas las formas de volcarlo y qué se descartó.
---

# Decisiones de secret

Cada decisión lleva un número `ADR-NN` correlativo que no se reutiliza.

## ADR-01 · `secret.Secret` se oculta también con `Format` y `MarshalText`

**Contexto:** el token no puede salir nunca en un `fmt`, un `slog` ni un JSON,
y `String` y `LogValue` no bastan: con `%#v` `fmt` llama a
`GoString`; con un verbo que no vale para un string (`%d`) `fmt` imprime
`%!d(secret.Secret=<token>)` sin llamar a ningún método; y `LogValue` solo actúa cuando el valor
del atributo es el propio `Secret`: `slog.NewJSONHandler(...).Info("x", "cfg", cfg)` y
`json.Marshal(cfg)` serializan el struct con `encoding/json` y sacaban el token.
**Decisión:** `Secret` lleva además `Format(fmt.State, rune)`, que escribe `***` con cualquier
verbo, y `MarshalText()`, que devuelve `***`
(`/software-factory/engine/internal/primitivas/secret/secret.go`). No lleva `GoString` ni `UnmarshalText`.
**Alternativas descartadas:** solo `String` (falla con `%#v`); solo `GoString` además de `String`
(falla con `%d`); `GoString` junto a `Format` (con `Format`, `fmt` nunca lo llama: código muerto);
no añadir `MarshalText` porque hoy nadie serializa `Config` (la seguridad del token no puede
depender de qué handler de `slog` se use).
**Consecuencias:** `Format` y `MarshalText` parecen sobrar al lado de `String` y `LogValue`, pero
no se quitan: cada uno tapa un camino distinto, y las pruebas de `secret_test.go` (del paquete `secret` y de `config`)
recorren los verbos `%v %+v %#v %s %d %x %q` y `slog` de texto y JSON. Serializar `Config` y
volver a leerla deja el token en `***`: `Config` no se guarda para releerla. El `_, _ =` de
`Format` es inevitable, porque `Format` no devuelve error.
