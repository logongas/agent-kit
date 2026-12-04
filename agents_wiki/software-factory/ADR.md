---
type: decision
title: Decisiones de la Software Factory
description: Por qué la Software Factory en Go es como es y qué se descartó, decisión a decisión.
tags: []
sources:
  - resource: /agents_plans/2026-12-03-software-factory-go/arquitectura.md
  - resource: /agents_plans/2026-12-03-software-factory-go/especificacion.md
  - resource: /agents_plans/2026-12-03-software-factory-go/task.md
---

# Decisiones de la Software Factory

Decisiones tomadas al construir la Software Factory (`/software-factory/`) que no están ya en
`especificacion.md` ni en `arquitectura.md`. Cada una lleva un número `ADR-NN` correlativo que no se
reutiliza.

## ADR-01 · `go.mod` fija solo la línea `go`, sin `toolchain`

**Contexto:** arquitectura §14 pide `go` y `toolchain` fijados en `go.mod` a la versión instalada.
Con `toolchain go1.27.4` igual a `go 1.27.4`, `go mod tidy` borra la línea `toolchain`, y si se
deja a mano `go build` falla con «updates to go.mod needed».
**Decisión:** `go.mod` lleva solo `go <versión instalada>` (hoy `go 1.27.4`); la toolchain queda
implícita en ella.
**Alternativas descartadas:** `go 1.27.0` + `toolchain go1.27.4`: la línea `go` dejaría de ser la
versión instalada. Las dos líneas iguales: no aguanta el primer `go mod tidy`.
**Consecuencias:** al subir de versión de Go se cambia la línea `go`; no se añade `toolchain` salvo
que sea distinta de la línea `go`.

## ADR-02 · El Dockerfile del Brain es el de bash con los comentarios que ya no eran ciertos corregidos

**Contexto:** la tarea 01 pide copiar el Dockerfile de la versión en bash conservando sus
comentarios, pero dos ya no eran ciertos en Go: decía ser la plantilla «para este proyecto» y que
`construir.sh` la construye sin caché.
**Decisión:** se copia con esas dos líneas reescritas: es la plantilla del sandbox del Brain
`java-angular`, y la construye el Engine con `docker build --pull --no-cache` (especificación §8.9).
El resto de comentarios, que explican lo aprendido (Chrome `.deb`, `claude update`), se conserva.
**Alternativas descartadas:** la copia literal, que dejaría documentación falsa en el Dockerfile.
**Consecuencias:** si el Engine deja de construir la imagen sin caché, hay que cambiar el
comentario de `/software-factory/brain/java-angular/plantilla/Dockerfile` que explica por qué
`claude update` trae siempre la última versión.

## ADR-03 · El tope de 25 de `interfacebloat` se emula con una exclusión por texto

**Contexto:** `interfacebloat` es 10 en todo el código y 25 en las interfaces de borde de `git`,
`github`, `sandbox` y `comment` (arquitectura §5). golangci-lint v2 no deja ajustar un linter por
ruta.
**Decisión:** una regla de `linters.exclusions.rules` en `/software-factory/.golangci.yml` con la
ruta de esos cuatro ficheros y `text: "methods: (1[1-9]|2[0-5])$"`, que casa con el mensaje
«the interface has more than 10 methods: N» solo para N de 11 a 25. Con 26 o más sigue fallando.
**Alternativas descartadas:** excluir `interfacebloat` entero en esos ficheros: quitaría el tope.
**Consecuencias:** la excepción depende del texto del mensaje del linter: si una versión de
golangci-lint lo cambia, las interfaces de borde de más de 10 métodos empezarán a fallar y hay que
ajustar el `text`. Una interfaz de más de 10 métodos fuera de esos cuatro ficheros falla.

## ADR-04 · Los nombres de paquete los vigila `revive:package-naming`, no `var-naming`

**Contexto:** arquitectura principio 2 dice que `revive:var-naming` prohíbe paquetes como `utils` o
`common`. En golangci-lint 2.15 (revive v1.17.1) `var-naming` ya no lo hace: un `package utils`
pasaba el linter.
**Decisión:** `revive` lleva además la regla `package-naming`.
**Alternativas descartadas:** dejar solo `var-naming` como dice la arquitectura: no detecta nada.
**Consecuencias:** quien lea en la arquitectura `var-naming` para los paquetes debe entender
`package-naming`.

## ADR-05 · `forbidigo` mira los tipos (`analyze-types: true`)

**Contexto:** sin tipos, `forbidigo` compara el texto de la llamada, y `^log\.` prohibía también
`log.Info` sobre un `*slog.Logger` guardado en una variable `log`, que es el nombre que usa
arquitectura §5.
**Decisión:** `forbidigo` con `analyze-types: true`: `^log\.` solo casa con el paquete `log`.
**Alternativas descartadas:** `forbidigo` sin tipos, que es como viene: obligaría a no usar el
nombre `log` que da la arquitectura.
**Consecuencias:** las variables pueden llamarse como un paquete prohibido (`log`) sin que el linter
las confunda con él.

## ADR-06 · `run` devuelve el código y el mensaje, y solo `main` escribe en `os.Stderr`

**Contexto:** `errcheck` se queja de `fmt.Fprint*` sobre un `io.Writer` cualquiera, pero no sobre
`os.Stderr`, que está en su lista de exclusiones. Pasar un `io.Writer` a `run` para probarlo
obligaba a tratar un error que no se puede tratar.
**Decisión:** `run(args)` devuelve `(código, mensaje)` y `main` escribe el mensaje en `os.Stderr` y
sale con el código (`/software-factory/engine/cmd/software-factory/main.go`). Los tests prueban
`run`.
**Alternativas descartadas:** `_, _ = fmt.Fprint…` (manejo de errores de relleno); escribir en
`os.Stderr` dentro de `run` (no se puede probar).
**Consecuencias:** es provisional: cuando `main` monte el Engine (tarea 24) puede cambiar la forma de
`run`.

## ADR-07 · `config.Secret` se oculta también con `Format` y `MarshalText`

**Contexto:** el token no puede salir nunca en un `fmt`, un `slog` ni un JSON (arquitectura §3.1),
y la arquitectura solo le da `String` y `LogValue`. Con eso no basta: con `%#v` `fmt` llama a
`GoString`; con un verbo que no vale para un string (`%d`) `fmt` imprime
`%!d(config.Secret=<token>)` sin llamar a ningún método; y `LogValue` solo actúa cuando el valor
del atributo es el propio `Secret`: `slog.NewJSONHandler(...).Info("x", "cfg", cfg)` y
`json.Marshal(cfg)` serializan el struct con `encoding/json` y sacaban el token.
**Decisión:** `Secret` lleva además `Format(fmt.State, rune)`, que escribe `***` con cualquier
verbo, y `MarshalText()`, que devuelve `***`
(`/software-factory/engine/internal/config/secret.go`). No lleva `GoString` ni `UnmarshalText`.
**Alternativas descartadas:** solo `String` (falla con `%#v`); solo `GoString` además de `String`
(falla con `%d`); `GoString` junto a `Format` (con `Format`, `fmt` nunca lo llama: código muerto);
no añadir `MarshalText` porque hoy nadie serializa `Config` (la seguridad del token no puede
depender de qué handler de `slog` se use).
**Consecuencias:** `Format` y `MarshalText` parecen sobrar al lado de `String` y `LogValue`, pero
no se quitan: cada uno tapa un camino distinto, y las pruebas de `secret_test.go`
recorren los verbos `%v %+v %#v %s %d %x %q` y `slog` de texto y JSON. Serializar `Config` y
volver a leerla deja el token en `***`: `Config` no se guarda para releerla. El `_, _ =` de
`Format` es inevitable, porque `Format` no devuelve error.
