---
description: Por qué el módulo Go, el linter y las capas del Engine son como son y qué se descartó, decisión a decisión.
---

# Decisiones comunes del Engine

Cada decisión lleva un número `ADR-NN` correlativo que no se reutiliza.

## ADR-01 · `go.mod` fija solo la línea `go`, sin `toolchain`

**Contexto:** el `go.mod` debía fijar `go` y `toolchain` a la versión instalada.
Con `toolchain go1.27.4` igual a `go 1.27.4`, `go mod tidy` borra la línea `toolchain`, y si se
deja a mano `go build` falla con «updates to go.mod needed».
**Decisión:** `go.mod` lleva solo `go <versión instalada>` (hoy `go 1.27.4`); la toolchain queda
implícita en ella.
**Alternativas descartadas:** `go 1.27.0` + `toolchain go1.27.4`: la línea `go` dejaría de ser la
versión instalada. Las dos líneas iguales: no aguanta el primer `go mod tidy`.
**Consecuencias:** al subir de versión de Go se cambia la línea `go`; no se añade `toolchain` salvo
que sea distinta de la línea `go`.

## ADR-02 · El tope de 25 de `interfacebloat` se emula con una exclusión por texto

**Contexto:** `interfacebloat` es 10 en todo el código y 25 en las interfaces de borde de `git`,
`github`, `sbx`, `sandboxes` y `comment`. golangci-lint v2 no deja ajustar un linter por
ruta.
**Decisión:** una regla de `linters.exclusions.rules` en `/software-factory/.golangci.yml` con la
ruta de esos cinco ficheros (`integraciones/git/git.go`, `integraciones/github/github.go`,
`integraciones/sbx/sbx.go`, `managers/sandboxes/sandboxes.go` y `protocolos/comment/comment.go`) y `text: "methods: (1[1-9]|2[0-5])$"`, que casa con el mensaje
«the interface has more than 10 methods: N» solo para N de 11 a 25. Con 26 o más sigue fallando.
**Alternativas descartadas:** excluir `interfacebloat` entero en esos ficheros: quitaría el tope.
**Consecuencias:** la excepción depende del texto del mensaje del linter: si una versión de
golangci-lint lo cambia, las interfaces de borde de más de 10 métodos empezarán a fallar y hay que
ajustar el `text`. Una interfaz de más de 10 métodos fuera de esos cinco ficheros falla.

## ADR-03 · Los nombres de paquete los vigila `revive:package-naming`, no `var-naming`

**Contexto:** `revive:var-naming` era la regla que prohibía paquetes con nombres como `utils` o
`common`. En golangci-lint 2.15 (revive v1.17.1) `var-naming` ya no lo hace: un `package utils`
pasaba el linter.
**Decisión:** `revive` lleva además la regla `package-naming`.
**Alternativas descartadas:** dejar solo `var-naming`: no detecta nada.
**Consecuencias:** `var-naming` sigue vigilando los identificadores; los nombres de paquete los
vigila `package-naming`.

## ADR-04 · `forbidigo` mira los tipos (`analyze-types: true`)

**Contexto:** sin tipos, `forbidigo` compara el texto de la llamada, y `^log\.` prohibía también
`log.Info` sobre un `*slog.Logger` guardado en una variable `log`, que es el nombre que usa
el código para el logger.
**Decisión:** `forbidigo` con `analyze-types: true`: `^log\.` solo casa con el paquete `log`.
**Alternativas descartadas:** `forbidigo` sin tipos, que es como viene: obligaría a no usar el
nombre `log` para el logger.
**Consecuencias:** las variables pueden llamarse como un paquete prohibido (`log`) sin que el linter
las confunda con él.

## ADR-05 · El Engine tiene cinco capas no estrictas

**Contexto:** todos los paquetes estaban al mismo nivel y factory mezclaba la SF con la gestión
del issue, el clon, los sandboxes y los reintentos.
**Decisión:** cinco capas: Primitivas, Integraciones, Protocolos, Managers y SoftwareFactory, cada
una en su carpeta de engine/internal/. Cada capa importa de cualquiera de las de debajo y nunca
de las de encima; cmd está fuera y nadie lo importa, y fakes (los dobles de prueba compartidos) solo
lo importan los *_test.go. Lo vigilan depguard y una prueba con go list.
**Alternativas descartadas:** capas estrictas (cada una solo usa la de justo debajo): con git,
github y sbx en Integraciones, las capas de encima repetirían las interfaces de borde (git.Repo 24 métodos,
github.Client 18, sbx.Client 24) y decenas de tipos y errores solo para pasarlos. Tres capas
(util, lib, factory): util mezclaba primitivas del sistema con clientes de herramientas.
**Consecuencias:** factory puede usar tipos y errores de Integraciones, pero lo que hace con el
issue, el clon y los sandboxes pasa por su manager: no importa proc ni lock y no construye ni pide
los clientes de github y sbx, que crea main (la prueba de arquitectura lo comprueba). Un paquete
nuevo va en la carpeta de su capa y en la tabla `layers` de la prueba de arquitectura.
