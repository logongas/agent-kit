---
description: Qué hace falta para que el token (secret.Secret) no salga en fmt, slog, JSON ni en un error de Load, y por qué ninguno de sus cuatro métodos sobra.
---

# El token (`Secret`)

El tipo está en [`secret.go`](/software-factory/engine/internal/primitivas/secret/secret.go), en el
paquete `secret` de las primitivas: lo usan `git`, `github`, `config` y `workspace`, que no
dependen de la SF. Aquí va lo que no se ve ahí.

- `Secret` se oculta con cuatro métodos y ninguno sobra: `String` (`%v`, `%s`), `Format` (todos los
  verbos, también `%#v` y `%d`, que se saltan `String`), `LogValue` (un atributo de `slog` que es
  el propio `Secret`) y `MarshalText` (un struct que lleva el `Secret` dentro, serializado por
  `encoding/json` o por el `JSONHandler` de `slog`). No se quita ninguno (ADR-01 de [ADR.md](ADR.md)).
- El `JSONHandler` de `slog` serializa un struct con `encoding/json` y **no** llama al `LogValue`
  de sus campos. Un tipo que tenga que ocultarse dentro de un struct que se registre necesita
  `MarshalText` (o `MarshalJSON`), no solo `LogValue`.
- `Config` no se serializa para volver a leerse: el token volvería como `***`.
- Los errores de `encoding/json` (Go 1.27) no llevan valores, solo el tipo, el campo o el carácter
  que falla, así que un token mal puesto no sale en el error de `Load`. La excepción: si el token
  se escribe como **clave** del JSON, `DisallowUnknownFields` da `unknown field "<token>"` y el
  error de `Load` lo lleva. `config` no lo tapa.
- Se prueba en `secret_test.go` del paquete `secret` (los verbos y `slog`) y en `secret_test.go` de
  [`protocolos/config`](/software-factory/engine/internal/protocolos/config/secret_test.go), con la
  `Config` entera.

Cómo se lee el JSON de la factoría, y el resto de lo que hace `encoding/json` al leerlo, está en
[configuración](../../protocolos/config/configuracion.md).
