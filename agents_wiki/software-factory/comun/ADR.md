---
description: Por qué el módulo Go, el linter y las capas del Engine (qué importa factory y qué es el Runner de los agentes) son como son y qué se descartó, decisión a decisión.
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
**Consecuencias:** lo que factory hace con el issue, el clon y los sandboxes pasa por su manager: no
importa proc ni lock (la prueba de arquitectura lo comprueba) y, de las integraciones, no importa ninguna
(ver ADR-06, que sustituye a lo que esta decisión decía de los tipos y errores de las integraciones).
Un paquete nuevo va en la carpeta de su capa y en la tabla `layers` de la prueba de arquitectura.

## ADR-06 · factory no importa integraciones; los managers reexportan lo que necesita

**Contexto:** con capas no estrictas (ADR-05), factory importaba las integraciones por sus tipos y errores
(`github.Issue`, `sbx.Exit`, `git.Commit`…), que ya salían en las firmas de los managers: los managers
escondían las llamadas pero no los nombres. Así la capa de arriba no se podía resumir en una regla que
se vigilase, y otros paquetes importaban lo que solo pasaban de largo (`workspace` importaba `proc`, `secret` y
`github`, y `sandboxes` importaba `github`).
**Decisión:** factory (sin sus pruebas) no importa ningún paquete de `integraciones/`. Lo que usa de
ellas lo reexportan los managers con alias en su `types.go`: `issues` (`Issue`, `Card`, `Comment`, `Account`,
`CloseReason`, `CloseCompleted`, `CloseNotPlanned`, `ErrUnauthorized`, `ErrAmbiguousBoard`), `sandboxes`
(`Exit`, `GitState`) y `workspace` (`Commit`, `Author`, `ErrEmptySquash`). La regla la vigilan la regla
`factory` de depguard y la prueba de arquitectura, y las pruebas de factory pueden seguir importando
integraciones. Los managers tampoco importan lo que solo pasan: `git.Runner` y `git.Token` son alias de
`proc.Runner` y `secret.Secret` en `integraciones/git` (`workspace` ya no importa `proc` ni `secret`),
`workspace` compara las URL con su `sameURL` privada y no con `github.Repo` (ya no existe
`Config.Repo`), y `sandboxes.Prefix` recibe el `config.Slug` del repositorio y no un `github.Repo`.
**Alternativas descartadas:** tipos propios en cada manager en lugar de alias: aíslan de verdad la forma de los
datos, pero obligan a reescribir muchos accesos y las pruebas (más de cien usos de `sbx.Exit` solo en las de
`factory`). Capas estrictas con una lista de excepciones (cada capa solo importa la de al lado): más rígidas y
con una lista larga de excepciones (`factory` a los protocolos, `infra` a las integraciones, las primitivas desde
cualquiera). Dejarlo como estaba y solo documentar el diagrama. `Prefix` con un método `cfg.Slug()` de
`config.Config`: las pruebas que construyen un `github.Repo` suelto tendrían que armar una `Config`.
**Consecuencias:** un alias esconde el nombre del paquete pero el tipo es el mismo: si una integración cambia
la forma de un tipo, factory lo nota, y un `errors.Is` sobre un alias de error sirve con el original. Un tipo o
un error nuevo de una integración que factory necesite lleva su alias en el `types.go` del manager que habla
con esa herramienta. Siguen siendo imports que se saltan capa, pero con razón: factory a los protocolos, cada
manager a su herramienta, `infra` a las tres para clasificar sus errores, `sandboxes` a `lock` y `config` a
`git`, `github` y `secret` por los tipos de `Config` (ver [capas](arquitectura.md)).

## ADR-07 · El agente se ejecuta con un `Runner` neutro y claude es su implementación, en Protocolos

**Contexto:** `claude` estaba en Integraciones pero no lanza nada (monta los argumentos de `claude -p` y lee su
salida), y factory y telemetry dependían de sus tipos y funciones, así que cambiar el programa que ejecuta al
agente (OpenCode, por ejemplo) obligaba a tocarlos.
**Decisión:** `protocolos/agentrunner` define la interfaz `Runner` (`Command` y `Parse`) y los tipos neutros
`Session`, `Usage`, `ModelUsage` y `ErrNoResult`; `protocolos/claude` es su implementación (`claude.Runner`).
factory y telemetry usan solo `agentrunner`, y `cmd` crea la implementación y se la da a factory en
`factory.Options.Runner` (no es un manager). `Session` conserva como opcionales lo propio de claude
(`Subtype`, `PermissionDenials`, `Subagents`) y tiene un `Status` neutro que calcula cada implementación,
también la cuota agotada (ver [agentrunner](../protocolos/agentrunner/agentrunner.md) y su
[ADR.md](../protocolos/agentrunner/ADR.md)).
**Alternativas descartadas:** dejar `claude` en Integraciones con una excepción para telemetry: no lanza nada y
está atado a un programa concreto. Fusionarlo en `protocolos/agent`: mezcla el contrato del agente (qué se
pide y qué contesta) con el programa que lo ejecuta. Quitar de `Session` lo propio de claude: cambiaría las
líneas de telemetría.
**Consecuencias:** cambiar de programa es añadir otro paquete junto a `claude` que implemente `Runner` y cambiar
lo que crea `cmd`. Lo que `Command` hace con el nombre del skill en otro programa queda por decidir cuando
exista la segunda implementación.
