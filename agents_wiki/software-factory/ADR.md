---
description: Por qué la Software Factory en Go es como es y qué se descartó, decisión a decisión.
---

# Decisiones de la Software Factory

Decisiones tomadas al construir la Software Factory (`/software-factory/`): por qué es así y qué se
descartó. Cada una lleva un número `ADR-NN` correlativo que no se reutiliza.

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

**Contexto:** el plan pide copiar el Dockerfile de la versión en bash conservando sus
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
**Consecuencias:** `main` escribe también el error de `git.ClearInheritedRepo`, que va antes de
`run`. Lo que falla con el log ya abierto va al log, no al mensaje.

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

## ADR-08 · En el `io.MultiWriter` del log va primero `stdout` y después el fichero

**Contexto:** el log se escribe con un `io.MultiWriter` del fichero y `stdout` (arquitectura §3.2).
`io.MultiWriter` se para en el primer writer que falla, y `slog.Logger` descarta el error que
devuelve el handler: lo que no llegue al segundo writer se pierde sin aviso. El fallo persistente
probable es el del fichero (disco lleno, demasiados ficheros abiertos, rotación imposible, o un
error al cerrar el viejo o al borrar los antiguos con la línea ya escrita). Que falle `stdout` con
el proceso vivo es raro: SIGHUP lo mata, `nohup` lo redirige a un fichero y una tubería rota da
SIGPIPE.
**Decisión:** `io.MultiWriter(stdout, file)`
(`/software-factory/engine/internal/logging/logging.go`). Tomada por consenso en un debate.
**Alternativas descartadas:** el fichero primero, que parece lo natural: protege del caso raro y
pierde la línea en la consola en el probable. Un writer propio que escriba en los dos aunque falle
uno: el plan pide `io.MultiWriter` y sería una capa más para un caso raro.
**Consecuencias:** si falla `stdout`, el fichero pierde esa línea. El orden parece estar al revés
al leerlo, pero no se cambia.

## ADR-09 · El handler escapa los caracteres no imprimibles del mensaje

**Contexto:** especificación §9.2 pide una línea por suceso. Un mensaje con un salto de línea
(un error de otra biblioteca, un texto de GitHub) partiría la línea, y los valores de los
atributos ya van entre comillas si llevan algo así.
**Decisión:** el `lineHandler` escapa los no imprimibles del mensaje al estilo de Go
(`strconv.Quote`) pero sin las comillas
(`/software-factory/engine/internal/logging/handler.go`). Un mensaje normal sale tal cual.
**Alternativas descartadas:** confiar en que quien registra ponga el texto variable en atributos y
no en el mensaje: una regla que nadie vigila no garantiza la línea única.
**Consecuencias:** un `\n` en un mensaje sale como los dos caracteres `\n`. Lo de una línea por
suceso lo garantiza el handler, no quien llama.

## ADR-10 · El día de un log rotado sale de su nombre, no de la fecha del fichero

**Contexto:** al rotar hay que saber de qué día es cada `engine-AAAA-MM-DD.log` para borrar los de
más de 30 días. La fecha de modificación cambia con solo tocar el fichero, y dentro de
`testing/synctest` es la del reloj real, no la del falso, así que no se podría probar.
**Decisión:** la edad de un log viejo sale de la fecha de su nombre; los ficheros con un nombre que
no casa no se tocan. La fecha de modificación solo se usa para el `engine.log` que deja otro
arranque, que no lleva fecha en el nombre: es del día en que se escribió por última vez.
**Alternativas descartadas:** la fecha de modificación para todos.
**Consecuencias:** renombrar a mano un log viejo cambia cuándo se borra. Un `engine.log` de otro
arranque tocado a mano se rota con el día en que se tocó.

## ADR-11 · La rotación del log nunca se queda atascada

**Contexto:** `dailyFile` rota en el primer `Write` de un día nuevo: renombra `engine.log`, cierra
el viejo, borra los antiguos y abre otro. Cualquiera de esos pasos puede fallar, y si el siguiente
`Write` vuelve a intentar la rotación entera puede machacar un log o no volver a escribir nunca.
**Decisión** (`/software-factory/engine/internal/logging/daily.go`):
- Si `engine.log` no existe al renombrar (`ENOENT`), no hay nada que rotar: se sigue y se abre
  otro. Pasa si alguien lo borra con el Engine en marcha, o si una rotación anterior lo renombró y
  no pudo abrir el nuevo.
- En cuanto `engine.log` está renombrado se apunta el día nuevo; los fallos de después (cerrar el
  viejo, borrar los antiguos) se devuelven, pero la línea se escribe.
- Si no se puede abrir el fichero nuevo, se vuelve a intentar en cada `Write`.
**Alternativas descartadas:** tratar `ENOENT` como error: el log del fichero se perdería para
siempre (o hasta el día siguiente, si la causa del fallo al abrir dura). Apuntar el día solo si
todo va bien: el `Write` siguiente volvería a renombrar y machacaría el log del día anterior.
**Consecuencias:** no se tratan, por raros: renombrar sobre un `engine-<día>.log` que ya existe
(reloj hacia atrás: se sobrescribe), un `Rename` que falla siempre por otra causa (se reintenta en
cada `Write` y el fichero no recibe líneas), borrar la carpeta de logs (se recupera si vuelve) y un
`Close` a la vez que se escribe.

## ADR-12 · Los ficheros de cerrojo se crean con modo 0600: un solo usuario por máquina

**Contexto:** `lock` abre el fichero de cerrojo con `O_CREAT` en `/run/lock`, y el modo podía ser
0644 o 0600. En la máquina `/proc/sys/fs/protected_regular` vale 2 y `/run/lock` es
`drwxrwxrwt` (sticky y escribible por todos): un `O_CREAT` sobre un fichero que ya existe y es de
otro usuario falla con `EACCES` aunque sus permisos dejen leerlo.
**Decisión:** el fichero se crea con 0600
(`/software-factory/engine/internal/lock/flock.go`), como supone la especificación: todos los
Engines de la máquina corren con el mismo usuario.
**Alternativas descartadas:** 0644 para compartir los cerrojos de máquina entre usuarios: no basta,
porque el `O_CREAT` falla igual; haría falta abrir sin `O_CREAT` cuando el fichero existe. Además,
0644 hace saltar `gosec` G302.
**Consecuencias:** un Engine de otro usuario no puede coger un cerrojo que haya creado otro (el
del daemon de sbx o el de la plantilla): falla con `EACCES` al abrir, no con `ErrBusy`. Si algún
día hay Engines de varios usuarios en la misma máquina, hay que cambiar cómo se abre el fichero, no
solo el modo.

## ADR-13 · Con `ctx` ya cancelado, `Exclusive` y `Shared` no cogen el cerrojo aunque esté libre

**Contexto:** arquitectura §3.4 solo dice que la espera se puede cancelar. Con `ctx` ya cancelado
y el cerrojo libre, un `flock` con `LOCK_NB` lo conseguiría a la primera.
**Decisión:** `Exclusive` y `Shared` miran `ctx.Err()` antes de abrir el fichero y, si está
cancelado, devuelven su error sin coger nada. Es la misma convención que `proc`, que no lanza la
orden con `ctx` cancelado ([proc](proc.md)).
**Alternativas descartadas:** mirar `ctx` solo mientras se espera: durante la parada se cogerían
cerrojos (el del daemon de sbx) que nadie va a usar.
**Consecuencias:** quien coja un cerrojo durante la limpieza de la parada tiene que pasar un
contexto sin cancelar (`context.WithoutCancel`), como hace la limpieza con `proc`.
`TryExclusive` no recibe `ctx` y no cambia.

## ADR-14 · Un fichero de esquema por tipo, aunque `respuestas-dudas` y `respuestas-cerrar` sean iguales

**Contexto:** los esquemas de `respuestas-dudas` y `respuestas-cerrar` son el mismo salvo el
`title`.
**Decisión:** dos ficheros, `respuestas-dudas.v1.json` y `respuestas-cerrar.v1.json`
(`/software-factory/engine/internal/agent/schemas/`), como dice arquitectura §3.6
(`<tipo>.v1.json`). `Schema` lee el fichero por el nombre del tipo sin casos especiales, la versión
va por fichero y cada uno se copia suelto al sandbox para `--json-schema`.
**Alternativas descartadas:** un fichero compartido con un alias en `Schema`: ahorra unas 30 líneas
a cambio de un caso especial y de atar la versión de los dos tipos.
**Consecuencias:** un cambio en uno se hace también en el otro, salvo que los tipos se separen de
verdad.

## ADR-15 · El `enum` de fases de `decidir-fase` se rellena sustituyendo texto en la plantilla

**Contexto:** el esquema de `decidir-fase` es una plantilla: el `enum` de `fase` son las fases del
Brain más `Humano`, `Terminado` y `Error`. Ese esquema lo lee el agente en el sandbox
(arquitectura decisión 29).
**Decisión:** la plantilla lleva `"enum": "__FASES__"` (entre comillas, el fichero sigue siendo
JSON válido) y `Schema` reemplaza ese texto con `bytes.Replace` por el `json.Marshal` de la lista
(`/software-factory/engine/internal/agent/schema.go`). Conserva el orden y el formato del fichero
escrito a mano.
**Alternativas descartadas:** decodificar a `map` y volver a codificar: ordena las claves
alfabéticamente y necesita aserciones de tipo. `text/template`: el fichero deja de ser JSON válido
y no se puede compilar ni revisar como esquema.
**Consecuencias:** el hueco tiene que aparecer una sola vez en la plantilla. Lo que se escribe a
mano en el fichero (orden, `description`) es lo que ve el agente.

## ADR-16 · En los esquemas de los agentes todo es `required` salvo `opciones[].recomendada`

**Contexto:** especificación §4.6 no dice qué campos son obligatorios en cada resultado. Go no
distingue un campo que falta de uno vacío al decodificar, y para el modelo un campo opcional se lee
como «puedes no darlo».
**Decisión:** en todos los objetos de todos los esquemas todas las propiedades son `required`,
salvo `opciones[].recomendada`; los vacíos se escriben explícitos (`[]`, `""`), y el `informe` de
`fusionar` no admite `version`. Tomada por consenso en un debate.
**Alternativas descartadas:** exigir solo lo que la especificación hace obligatorio: un campo que
falta pasaría como vacío sin que nadie lo note.
**Consecuencias:** se apoya en que Claude Code valida con `--json-schema` y hace reintentar al
modelo hasta que cumple: un `required` que el modelo no tiene que dar lo rellena (con `"-"`, por
ejemplo) en vez de omitirlo ([agent](agent.md)). Los `testdata/*.valid.json` no pueden llevar
`"recomendada": false`: el `omitempty` lo quita al volver a codificar.

## ADR-17 · El error de validación de `jsonschema/v6` se envuelve sin reformatear

**Contexto:** el error de validación acaba en el log como «sin esquema» y tiene que decir qué campo
falla. El de `jsonschema/v6` es multilínea y ya nombra el campo (`at '/fase': …`).
**Decisión:** `Decode` lo envuelve con el tipo de agente (`fmt.Errorf("%s: %w", …)`) sin tocarlo.
**Alternativas descartadas:** aplanarlo a las causas hoja: código propio que recorre el árbol del
error para algo que el handler del log ya resuelve (escapa los saltos de línea, ADR-09).
**Consecuencias:** el error ocupa varias líneas lógicas, que en el log salen escapadas en una.

## ADR-18 · El título de `Humano` se ancla a la línea y el `not` de `Pendiente` no

**Contexto:** en `respuestas-*`, con `Humano` el `comentario` empieza por `### Falta algo en tu
respuesta`, y con `Pendiente` no puede empezar por ningún título que el Engine lea como suyo: los
de `comment.KeepsRound` (`### Respuesta no recogida`, `### Falta algo en tu respuesta`, `### Falta
algo en tu conflicto`), que dejan la ronda abierta (especificación §6.3), ni los de
`comment.Closing` (`### Cerrado`, `### Cerrado sin fusionar`), que la cierran. `KeepsRound` y
`Closing` comparan la línea del título entera.
**Decisión:** con `Humano`, `pattern` `^### Falta algo en tu respuesta(\r?\n|$)`; con `Pendiente`,
`not` `pattern` `^### (Respuesta no recogida|Falta algo en tu (respuesta|conflicto)|Cerrado)`, sin
anclar el final: rechaza todo lo que empiece por uno de esos textos (también `### Cerrado sin
fusionar` y `### Falta algo en tu respuesta anterior`).
**Alternativas descartadas:** dejar sin anclar el `pattern` de `Humano`: pasaría un `### Falta algo
en tu respuestas` que `KeepsRound` no lee como suyo, y la ronda se daría por respondida al revés de
lo que dice `resultado`. Anclar el `not` de `Pendiente` a la línea: bastaría con lo que leen hoy
`KeepsRound` y `Closing`, pero dejaría de bastar si una de las dos pasara a mirar el prefijo, y un
`Pendiente` no necesita empezar por esos textos.
**Consecuencias:** el esquema no es la garantía: valida antes de `Sanitize`, y `### Cerr<!--ado`
lo pasa y se publica como `### Cerrado`. La que decide es la comprobación en Go de ADR-42; el `not`
sirve para que el modelo se corrija dentro de la sesión. Un título nuevo que lea el Engine se añade
a `KeepsRound` o `Closing` y también a este `not`. El regex con alternancias anidadas no se ha
probado con `--json-schema` real (lo cubrirá el banco de pruebas de skills).

## ADR-19 · El `motivo` no vacío de `decidir-fase` lo comprueba el esquema, no Go

**Contexto:** arquitectura §3.6 pone «`motivo` no vacío y de una sola línea» en Go dentro de
`Decode`; el plan pone el «no vacío» en el esquema (`minLength: 1`).
**Decisión:** se sigue al plan: `minLength: 1` en `decidir-fase.v1.json`, y Go solo comprueba
que sea de una línea. Así el agente ve la regla en el esquema que lee.
**Alternativas descartadas:** las dos reglas en Go, como dice la arquitectura: el agente no vería
en el esquema que el motivo no puede ir vacío.
**Consecuencias:** un `motivo` solo de espacios pasa. Donde arquitectura §3.6 dice que el «no
vacío» va en Go, vale esta decisión.

## ADR-20 · La cuota agotada se reconoce por `api_error` y, solo si falta, por el texto de `result`

**Contexto:** arquitectura «Contexto / Claude Code» no dice cómo sale la cuota agotada.
No se pudo provocar; según Claude Code 2.1.336 el objeto `result` lleva `is_error` true,
`api_error_status` 429, `api_error` `usage_limit_reached` y `result` `You've hit your <límite> ·
resets <hora>` ([agent](agent.md)). `api_error` es un campo `@internal` de Claude Code.
**Decisión:** `QuotaExhausted` es `is_error` y, si viene `api_error`, que valga
`usage_limit_reached`; si no viene, que `result` empiece por `You've hit your`
(`/software-factory/engine/internal/agent/session.go`). Si viene `api_error`, manda él, para que un
error que no es de cuota no pase por cuota por su texto.
**Alternativas descartadas:** mirar solo `api_error`: es interno, y si Claude Code lo quita la
cuota contaría como fallo sin que nadie lo note. Tomar como cuota todo 429: también lo dan la
limitación temporal del servidor y la política de la organización. Añadir como respaldo
`You've reached your`: no se sabe cómo sigue ese texto ni de qué error es.
**Consecuencias:** `testdata/salida-cuota-sintetica.json` está construida a mano, no es una salida
real: la primera cuota agotada de verdad que quede en `sesiones/` hay que contrastarla con ella. Si
Claude Code cambia el valor de `api_error` o el texto, la cuota contará como fallo de la vuelta.

## ADR-21 · `model_requires_usage_credits` es un fallo de la sesión, no cuota agotada

**Contexto:** Claude Code da `api_error` `model_requires_usage_credits` cuando el modelo pide
créditos de uso: puede ser el límite semanal de un modelo, que pasa, o un plan que no incluye el
modelo, que es permanente. Desde la salida no se distinguen.
**Decisión:** por decisión de la persona, cuenta como fallo de la sesión (especificación §6.9,
arquitectura §7), no como cuota: `QuotaExhausted` da `false`.
**Alternativas descartadas:** tratarlo como cuota: en el caso permanente el Engine esperaría a que
vuelva la cuota para siempre, sin que nadie se entere.
**Consecuencias:** si es el límite semanal de un modelo, las vueltas fallan y los issues acaban en
la ronda `fallos` en vez de esperar.

## ADR-22 · Un campo de la salida de claude con otro tipo no tira la sesión

**Contexto:** `ParseOutput` decodifica el objeto `result` con `encoding/json`. Si otra versión de
Claude Code cambia el tipo de un campo de telemetría, `json.Unmarshal` devuelve
`*json.UnmarshalTypeError` pero sigue decodificando el resto.
**Decisión:** `decodeResult` acepta ese error y se queda con lo decodificado
(`/software-factory/engine/internal/agent/session.go`); cualquier otro error es `ErrNoResult`.
**Alternativas descartadas:** ser estricto: se perdería `structured_output` y la vuelta contaría
como fallo por un dato de telemetría.
**Consecuencias:** el campo con otro tipo queda a cero; si es un puntero, apunta a cero en vez de
quedar `nil`, así que en la telemetría sale `0` y no `null`, y no se nota que el dato faltaba.

## ADR-23 · `brain.json` se valida en modo estricto

**Contexto:** arquitectura §3.5 dice qué valida `Load`, pero no qué hacer con lo que sobra en
`brain.json`: campos que no conoce, un tipo de agente de más (el `conflictos` de la versión en bash,
que en Go no existe) o `{fase}` en un agente al que no se llama
con fase.
**Decisión:** la carga falla con un campo desconocido (`DisallowUnknownFields`), con contenido
después del objeto, con `nombre` vacío, con un tipo de agente que no es de los cinco y con `{fase}`
en el skill de un agente que no es `fase` (`/software-factory/engine/internal/brain/load.go`). El
`nombre` no se valida como etiqueta de Docker.
**Alternativas descartadas:** el modo tolerante de `encoding/json`: una errata en un campo o un
agente que sobra pasarían en silencio y el Brain se usaría con valores que nadie ha escrito.
Validar el `nombre` como etiqueta de Docker: lo hará `docker build` al construir la imagen.
**Consecuencias:** `nombre` es obligatorio porque forma la etiqueta `software-factory-<brain>:<hash>`
de la imagen. Un campo nuevo en `brain.json` hay que añadirlo al `manifest` de `load.go` antes de
usarlo en un Brain. Un `brain.json` de la versión en bash no carga sin quitarle `conflictos`.

## ADR-24 · Las fases se comparan por su `Slug`, no por su texto

**Contexto:** `Load` tiene que rechazar fases repetidas y con nombre reservado (arquitectura §3.5).
El skill de cada fase sale de `do-factory-fase-{fase}` con el `Slug` de su nombre, así que dos
fases que solo cambian en mayúsculas, acentos o signos comparten skill.
**Decisión:** la repetición y los nombres reservados se comparan por `Slug`: se rechazan dos fases
con el mismo slug, una cuyo slug es el de un reservado («hecho», «HUMANO») y una con slug vacío.
`IsPhase` sigue comparando el nombre exacto.
**Alternativas descartadas:** comparar el texto exacto o con `strings.EqualFold`: dejarían pasar
«Creando tests» y «creando-tests», que comparten skill, o «Hécho» frente a «Hecho».
**Consecuencias:** una fase que no tiene letras latinas ni cifras no se puede usar.

## ADR-25 · `Slug` hace un guion por cada tanda de lo que no es `[a-z0-9]`, como el `slug` de bash

**Contexto:** arquitectura §3.5 pide «sin acentos, minúsculas, guiones», y `Slug` da también la
carpeta del issue (`carpeta_issue`, especificación §4.5), que en la versión en bash salía de
`slug` (`iconv -t ascii//TRANSLIT | tr | sed -E 's/[^a-z0-9]+/-/g; s/^-|-$//g'`).
**Decisión:** tras quitar las marcas, cada tanda de caracteres que no sean letra o cifra ASCII es
un solo guion, y no hay guiones en los extremos (`/software-factory/engine/internal/brain/slug.go`).
**Alternativas descartadas:** convertir solo los espacios en guiones: un `/` u otro signo del título
de un issue acabaría en `carpeta_issue` y rompería la ruta.
**Consecuencias:** las carpetas de issue que creaba la versión en bash salen igual, salvo las
letras de ADR-26. `Slug` puede dar `""`: quien forme con él una ruta tiene que tratarlo.

## ADR-26 · `Slug` descompone con NFKD, no con NFD

**Contexto:** arquitectura §3.5 manda usar `golang.org/x/text/unicode/norm` para quitar los
acentos. NFD separa la letra de su acento (ñ = n + virgulilla), pero deja tal cual las formas de
compatibilidad (º, ligaduras como ﬁ, superíndices), que el `iconv //TRANSLIT` de bash sí convertía.
**Decisión:** `Slug` usa `norm.NFKD` y se salta las marcas (`unicode.Mn`): º da `o` y ﬁ da `fi`.
**Alternativas descartadas:** NFD: más lejos de lo que hacía bash. Una tabla de transliteración
para las letras que no se descomponen: código de más para casos raros, y el plan manda usar
`norm`.
**Consecuencias:** las letras que no se descomponen (ß, æ, ø, œ, ł) cuentan como separador:
«Straße» da `stra-e`, cuando bash daba `strasse`.

## ADR-27 · El Brain no lleva carpeta `agents/` mientras no tenga subagentes

**Contexto:** la arquitectura prevé `brain/<nombre>/agents/` para los subagentes, que se copian a
`~/.claude/agents/` del sandbox, pero `java-angular` aún no tiene ninguno. Ni git ni `go:embed`
guardan una carpeta vacía.
**Decisión:** la carpeta no existe hasta que haya un subagente, y quien copia los subagentes al
sandbox la trata como opcional.
**Alternativas descartadas:** crearla con un `.gitkeep`: se embebería y acabaría copiado en
`~/.claude/agents/` del sandbox.
**Consecuencias:** el primer subagente del Brain crea la carpeta; la carga no la comprueba.

## ADR-28 · Un extra de `WriteHomeTar` que choca con un fichero del Brain da error

**Contexto:** `WriteHomeTar` junta en un tar los ficheros del Brain (`.claude/skills/`,
`.claude/agents/`) y los `extra` que le pasa quien llama (arquitectura §3.5). Nada impide que un
extra caiga en la ruta de un fichero del Brain o que una ruta sea a la vez fichero y carpeta.
**Decisión:** la llamada falla si un extra tiene la ruta de un fichero del Brain, si no es una ruta
válida de `fs.FS` (absoluta, con `..`, o `.`) o si una ruta del tar es fichero y a la vez carpeta
de otra (`/software-factory/engine/internal/brain/hometar.go`).
**Alternativas descartadas:** dejar que el extra pise: sustituía en silencio el fichero de un
skill, y `{"factory", "factory/x"}` o un extra `.claude` daban un tar con un fichero y una carpeta
en la misma ruta, que no se descomprime bien.
**Consecuencias:** los extra solo pueden ir fuera de lo que ocupa el Brain (hoy, `factory/`).

## ADR-29 · El hash de la plantilla es SHA-256 de `ruta\0longitud\0contenido` de cada fichero, sin permisos

**Contexto:** la etiqueta de la imagen sale de un hash de «las rutas y contenidos de `plantilla/`
en orden» (arquitectura §3.5, decisión 12), sin decir cómo se juntan.
**Decisión:** por cada fichero, en el orden de `fs.WalkDir` (alfabético), entra en el SHA-256
`ruta\0longitud\0` y el contenido; la etiqueta usa los 12 primeros hexadecimales
(`/software-factory/engine/internal/brain/template.go`). Los permisos no entran.
**Alternativas descartadas:** solo `ruta\0contenido`: es ambiguo, porque un fichero `a` con
`"xb\0y"` daría los mismos bytes que `a` = `"x"` y `b` = `"y"`. Meter los permisos: el plan dice
«rutas y contenidos», y con el Brain embebido todos son 0444.
**Consecuencias:** con un `--brain` local, un `chmod +x` en `plantilla/` cambia lo que copia el
`COPY` del Dockerfile sin cambiar la etiqueta, así que no se reconstruye la imagen. Con el Brain
embebido no pasa.

## ADR-30 · La fecha de las entradas del tar del home es `time.Unix(0, 0)`

**Contexto:** el tar del home tiene que dar los mismos bytes para el mismo contenido, así que
lleva una fecha fija.
**Decisión:** `ModTime: time.Unix(0, 0)` (1970-01-01) y dueño 0/0 en todas las entradas.
**Alternativas descartadas:** `time.Time{}` (la fecha cero): es negativa respecto a Unix, USTAR no
la puede guardar y `archive/tar` cambia de formato solo.
**Consecuencias:** GNU tar lo lista y lo descomprime sin avisos. Con nombres de más de 100
caracteres `archive/tar` pasa a PAX por su cuenta y el tar sigue siendo determinista.

## ADR-31 · El tar del home se escribe a mano, sin `tar.Writer.AddFS`

**Contexto:** `archive/tar` trae `AddFS`, que escribe un `fs.FS` entero.
**Decisión:** `writeTar` arma cada cabecera: ruta con prefijo, modo, fecha y dueño
(`/software-factory/engine/internal/brain/hometar.go`).
**Alternativas descartadas:** `AddFS`: toma el modo y la fecha del `fs.FileInfo` (embed da 0444 y
fecha cero, ver ADR-30) y no deja poner el prefijo `.claude/` ni mezclar los extra.
**Consecuencias:** los permisos (0755 a carpetas y `.sh`, 0644 al resto) los decide el nombre, no
el `fs.FS`: un ejecutable que no acabe en `.sh` sale sin bit de ejecución.

## ADR-32 · Los valores de las líneas de vuelta son constantes exportadas sin tipo

**Contexto:** el tope y los fallos se cuentan comparando `sesion`, `tipo`, `resultado` y `motivo`
de las líneas de vuelta con textos fijos (`"vuelta"`, `"respuesta"`, `"bien"`, `"vuelta
cortada"`…), y esas líneas las escriben `telemetry` y `factory`.
**Decisión:** `telemetry` exporta esos valores como constantes sin tipo (`SessionTurn`,
`KindNormal`/`KindAnswer`, `ResultStarted`/`OK`/`Failed`/`Quota`/`Cut`, `ReasonCut`, en
`/software-factory/engine/internal/telemetry/line.go`) y quien escribe una línea de vuelta las usa.
Al no tener tipo, los campos de `Line` y el `kind` de `Started` siguen siendo `string`.
**Alternativas descartadas:** escribir los literales donde se usan: una errata en `factory` rompería
en silencio el tope o los fallos. Añadirlas cuando las use `factory`: el contrato es de este paquete
desde ya. Un tipo propio (`type Result string`): obligaría a convertir en cada campo de `Line` y
en `Started` sin ganar nada, porque el valor sale de un JSON que puede traer cualquier texto.
**Consecuencias:** un `resultado`, `tipo` o `motivo` nuevo de las líneas de vuelta se añade como
constante en `line.go`, no como literal en `factory`.

## ADR-33 · `fecha` se escribe en segundos, recortada en `Append`

**Contexto:** en la versión en bash `fecha` es ISO 8601 en segundos con zona
(`2026-12-01T22:51:05+01:00`) e `inicio_ms` lleva los milisegundos. Un `time.Time` de Go se
codifica con nanosegundos.
**Decisión:** `Append` recorta `fecha` a segundos antes de codificar, sea cual sea la línea (de
sesión, de red, iniciada o final). `inicio_ms` lleva los milisegundos de la misma lectura del reloj
(`/software-factory/engine/internal/telemetry/file.go`).
**Alternativas descartadas:** recortar solo en `Started`: las líneas de sesión y las finales que
monta `factory` saldrían con nanosegundos. Dejar los nanosegundos: rompe el formato de bash. Un
tipo de fecha propio con `MarshalJSON`: más código para lo mismo.
**Consecuencias:** quien monta una `Line` pone el `time.Time` tal cual y no lo recorta. Con una
hora en UTC Go escribe `Z`, no `+00:00`; las expresiones de `telemetria.sh` que leen `fecha` (miran
`^AAAA-MM-DDTHH:MM`) la aceptan igual.

## ADR-34 · En `Tokens` solo `razonamiento` es puntero

**Contexto:** «lo que no se sabe va a `null`» (arquitectura §3.7), pero hacer puntero cada número
de `tokens` complica a quien los suma.
**Decisión:** dentro de `Tokens` solo `razonamiento` es `*int64`; `entrada`, `salida`,
`cache_leida` y `cache_escrita` son `int64`. Lo que puede faltar entero (`tokens`, `modelos`) sí
puede ir a `null`.
**Alternativas descartadas:** todos punteros: en los 339 `telemetria.jsonl` reales de la versión
en bash, el único campo de `tokens` que sale `null` es `razonamiento`, que es también el único
puntero de `agent.Usage`.
**Consecuencias:** si una versión de claude dejara de traer otro campo de `tokens`, saldría `0` y
no `null`; habría que hacerlo puntero en `Tokens` y en `agent.Usage` a la vez.

## ADR-35 · `Lines` salta las líneas con un campo de otro tipo, al revés que ADR-22

**Contexto:** el `telemetria.jsonl` puede tener una línea cortada (el Engine se cayó al escribir) o
editada a mano. ADR-22 tolera un campo de otro tipo en la salida de claude.
**Decisión:** `Lines` salta toda línea que no sea un objeto JSON (también `null`, `42` o una línea
cortada) y toda línea con un campo de otro tipo; los campos desconocidos se aceptan
(`/software-factory/engine/internal/telemetry/file.go`).
**Alternativas descartadas:** tolerar el campo de otro tipo como ADR-22: aquella es para la salida
de claude, que el Engine no controla; este fichero lo escribe el Engine, y una línea a medio leer
daría cuentas engañosas (una `vuelta` a 0, un `resultado` vacío). Fallar con la primera línea rota:
un issue se quedaría sin poder contar vueltas por una línea.
**Consecuencias:** una línea saltada no cuenta para la vuelta, el tope ni los fallos. Ojo:
`json.Unmarshal("null", &line)` no da error y deja la `Line` vacía; por eso se rechaza lo que no
empieza por `{`.

## ADR-36 · La vuelta en curso es la última `iniciada` del fichero y el final se busca por número de vuelta

**Contexto:** `ConsecutiveFailures` y `TurnsSinceAnswer` tienen que distinguir la `iniciada` de la
vuelta en curso (no cuenta) de las que dejó una caída (cuentan como fallo), y saber cuál tiene
final. Entre la `iniciada` y su final van las líneas de sesión de la vuelta.
**Decisión:** la vuelta en curso es la última línea `iniciada` del fichero, aunque detrás vengan
sesiones suyas, si no tiene final. El final de una `iniciada` es cualquier línea de vuelta con su
mismo `vuelta` en cualquier parte del fichero. Las demás `iniciada` sin final se cuentan como esa
misma línea (con su `tipo`, `fecha` y `vuelta`) con `resultado: "fallo"` y `motivo: "vuelta
cortada"`, en su sitio (`/software-factory/engine/internal/telemetry/count.go`).
**Alternativas descartadas:** tomar como vuelta en curso la última línea del fichero: deja de serlo
en cuanto se escribe una sesión.
**Consecuencias:** las cuentas dan lo mismo con la vuelta en curso abierta o ya cerrada, así que
`factory` puede llamarlas antes o después de escribir la línea final.

## ADR-37 · `Append` escribe como jq: sin escapar `<`, `>` ni `&`, y la línea en un solo `Write`

**Contexto:** `encoding/json` escapa por defecto `<`, `>` y `&` (`\u003c`…), y jq, que escribía
el fichero en bash, no. Además una línea escrita en dos trozos podría quedar mezclada o cortada.
**Decisión:** `Append` codifica con `SetEscapeHTML(false)` y escribe la línea entera, con su `\n`,
en un solo `Write` sobre el fichero abierto con `O_APPEND` y modo 0600
(`/software-factory/engine/internal/telemetry/file.go`).
**Alternativas descartadas:** el escapado por defecto: un `motivo` o un `resultado` con `<` o `&`
saldría distinto del de bash y peor de leer a mano.
**Consecuencias:** al leer da igual (los dos escapados decodifican igual). Una caída a mitad deja
como mucho una línea cortada al final, que `Lines` salta (ADR-35).

## ADR-38 · `ClosedBlock` da lo que daría `telemetria.sh` sobre el jsonl que escribiría `Append`

**Contexto:** el bloque de «Cerrado» tiene que ser idéntico al de la versión en bash,
pero `ClosedBlock` recibe `[]Line`, no el jsonl: los campos vacíos, las fechas y el orden de las
claves de `modelos` ya no se distinguen como en el fichero de bash.
**Decisión:** la referencia es la salida de `telemetria.sh` sobre el jsonl que escribiría `Append`
con esas líneas. De ahí sale: `fase` y `resultado` vacíos dan `""` en la tabla, no `—`; `donde`
vacío va a `null` en el JSON; `fecha` se escribe con `time.RFC3339Nano`; y, si dos modelos de una
sesión empatan en coste, el principal es el último por nombre, que es lo que hace `max_by` de jq
(el último de mayor valor en el orden de claves) sobre un jsonl de `Append`, donde `encoding/json`
ordena las claves de un map (`/software-factory/engine/internal/telemetry/closed.go`,
`closedsum.go`).
**Alternativas descartadas:** distinguir en `Line` lo vacío de lo nulo para copiar cada `—` de
bash: más punteros en `Line` para casos que no hay en ningún jsonl real. Guardar el orden de las
claves de `modelos` para el desempate: `map` no lo tiene y no hay empates reales.
**Consecuencias:** da lo mismo que el programa jq de bash (comparado sobre los 24 jsonl reales de
la máquina y 1500 aleatorios: 0 diferencias). Solo podría diferir con un jsonl editado a mano o de
bash con `null` en `fase`, `sesion`, `resultado`, `duracion_ms`, `vuelta` o `fecha`, con `+00:00`
en `fecha`, o con dos modelos empatados y las claves desordenadas; no hay ninguno.

## ADR-39 · Los números calculados del JSON plegado se escriben como jq 1.7, con `jqFloat`

**Contexto:** jq 1.7 escribe un número calculado (una suma, un `round`) con las cifras justas para
volver a leerlo, pero en notación científica si la primera cifra significativa está en la cuarta
decimal o más allá (`0.000012` → `1.2e-05`, `0.0001` → `0.0001`) o si tiene más de 15 ceros detrás
de sus cifras (`1e+16`). Los números que lee y no toca los repite tal cual. `encoding/json`
escribiría `0.000012` y `1e-7`.
**Decisión:** las sumas y los costes redondeados del JSON plegado son `jqFloat`, con un
`MarshalJSON` que sigue la regla de jq
(`/software-factory/engine/internal/telemetry/closedformat.go`).
**Alternativas descartadas:** `float64` con `encoding/json`: un coste pequeño o un total redondo
grande saldrían con otros bytes que bash.
**Consecuencias:** un número calculado nuevo del JSON va como `jqFloat`, no como `float64`.

## ADR-40 · Sin sesiones el bloque dice «No hay telemetría», también con solo líneas de vuelta

**Contexto:** las líneas `sesion: "vuelta"` no cuentan en el bloque. Un fichero con solo líneas de
vuelta se queda sin sesiones. En bash, «No hay telemetría» solo sale si el fichero no existe; con un
fichero sin sesiones el programa jq saca las tablas vacías con «**0 sesiones**».
**Decisión:** sin sesiones tras quitar las líneas de vuelta, `ClosedBlock` da la marca y
`_(No hay telemetría de este issue.)_`, como sin líneas.
**Alternativas descartadas:** copiar el «0 sesiones» de bash: con líneas de vuelta saldría otra
cosa que sin ellas, y el plan pide que las líneas de vuelta no cambien el bloque.
**Consecuencias:** las líneas de vuelta nunca cambian el bloque.

## ADR-41 · Un JSON que no se puede codificar deja el aviso de bash, no un error

**Contexto:** `encoding/json` no codifica `Inf` ni `NaN`, y un coste así no se puede escribir en el
JSON plegado. `ClosedBlock` devuelve un `string` para un comentario que se publica igual.
**Decisión:** si el JSON no se puede codificar, el bloque es la marca y
`_(No se ha podido generar la telemetría.)_`, el aviso que pone `cerrar.sh` de la versión en bash
(`formatos.md`, «El bloque de "Cerrado"») cuando `telemetria.sh` falla.
**Alternativas descartadas:** un `panic`: tumbaría el Engine por un dato de telemetría. Devolver un
error: nadie lo trataría mejor que con ese aviso, y complica la firma.
**Consecuencias:** `ClosedBlock` no falla; un dato imposible solo cuesta las tablas de ese issue.

## ADR-42 · Go comprueba que un `Pendiente` no publica un título del Engine, sobre lo que se publica

**Contexto:** con `Pendiente`, el `comentario` del agente es la primera línea de
`AnswerApplied`, así que su título es el que leen `KeepsRound` y `Closing`. Si un agente escribe
`### Cerrado` (por ejemplo, por una inyección desde el issue), `lastRound` vería un cierre cortado y
una vuelta posterior cerraría el issue sin fusionar; con un título de `KeepsRound`, la ronda
seguiría abierta y se aplicaría otra vez. El esquema no basta (ADR-18): valida antes de `Sanitize`,
que borra `<!--` y `\r` sin poner nada en su lugar, así que `### Cerr<!--ado` o `### Falta algo en
tu<!-- respuesta` pasan cualquier `not` y se publican como `### Cerrado` o `### Falta algo en tu
respuesta`.
**Decisión:** decide Go, sobre los mismos bytes que se publican. En `respond`, tras
`Decode[Answer]` y antes de `land`, si el resultado es `Pendiente` se compone
`texts.AnswerApplied(comentario, nil)`; si da `KeepsRound` o `Closing` (`closed` o `unmerged`), es
un fallo `sin esquema`: `respond` lo marca en el mismo dato del que `land` saca el fallo de esquema
y sigue por `land`, que descarta los commits y escribe la línea de sesión. Se compone con `nil`
porque los commits van detrás del texto (especificación §4.6): `AnswerApplied` tiene que dar el
mismo título con y sin commits (lo fija una prueba de `comment`). Precedente: arquitectura
decisión 30 (solo `land` decide el resultado de la sesión). Decidido por consenso en un debate.
**Alternativas descartadas:** solo el esquema, con reglas sobre `<!--` y `\r`: metería en `agent`
cómo funcionan `Sanitize` y el recorte de `comment`. Un título propio del Engine delante del texto
del agente: cambia especificación §4.6 y su decisión 40. Otra marca para `Closing` y `KeepsRound`:
cambia arquitectura §3.8. Hacerlo en `discardCommits`: es una función pura sobre booleanos
(arquitectura decisión 19). Que `AnswerApplied` neutralice los títulos: no conoce el `resultado` y no
distinguiría el `### Falta algo en tu respuesta` legítimo de `Humano`.
**Consecuencias:** es correcto por construcción: lo que se comprueba es lo que se publicaría. Con
`Humano` no hace falta, porque su `pattern` ancla la línea entera. El esquema se amplía solo como
ayuda al modelo (ADR-18).

## ADR-43 · `Strip` quita el bloque de telemetría entero, de su marca al final

**Contexto:** arquitectura §3.8 dice que `Strip` quita la marca de telemetría. Detrás de esa marca
el comentario de «Cerrado» lleva hasta 60 KB de tablas y JSON (especificación §7), que no le sirven
a ningún agente.
**Decisión:** `Strip` corta desde la línea que es exactamente `<!-- factory:telemetria -->` hasta el
final, además de quitar los `\r`, `Mark`, la marca de ronda y los espacios del final
(`/software-factory/engine/internal/comment/marker.go`). La constante `telemetryMark` repite la de
`telemetry` a propósito: `comment` no importa `telemetry`.
**Alternativas descartadas:** quitar solo la línea de la marca: dejaría todo el bloque en
`entrada.json`.
**Consecuencias:** es seguro cortar hasta el final porque un texto saneado no puede llevar esa
línea (no tiene `<!--`). Si `telemetry` cambia su marca, hay que cambiar también `telemetryMark`.

## ADR-44 · El recorte a `MaxLen` acorta primero los bloques de código más largos y deja sus primeras líneas

**Contexto:** un comentario de más de 65 536 caracteres (runas, no bytes) lo rechaza GitHub con un
422. Arquitectura §3.8 dice que se recortan los bloques largos con «… N líneas más», pero no cuáles
ni qué se hace si no basta.
**Decisión:** `fit` acorta los bloques de código cerrados (los que ve `codeBlocks`, vallas de
`` ` `` o de `~` con la regla de ADR-49) de mayor a menor, uno a uno y solo lo necesario: conserva
sus primeras líneas y pone «… N líneas más» antes de la valla de cierre. Un bloque sin cerrar no
cuenta. Si aun así no cabe, corta el texto a `MaxLen` como último recurso.
**Alternativas descartadas:** conservar las últimas líneas del bloque: las salidas largas ya llegan
recortadas a sus últimas 40 o 20 líneas por las plantillas. Dejar el texto largo: GitHub lo rechaza.
**Consecuencias:** el corte final puede partir una línea o dejar una valla abierta, pero el
comentario se publica. Como las marcas van al principio, el corte nunca las quita. Para que el
corte final no se lleve las casillas, los campos ajenos fuera de valla tienen sus propios límites
(ADR-51).

## ADR-45 · `Sanitize` quita también los `\r`, y en una sola pasada

**Contexto:** todo lo que lee marcas en `comment` quita los `\r` antes (los comentarios editados en
la web de GitHub llegan con `\r\n`), así que `<\r!--` en un texto saneado se leería como `<!--`.
Además, quitar `<!--` con `strings.ReplaceAll` repetido hasta que no quede ninguno (porque quitar
uno puede formar otro: `<!<!----`) es cuadrático.
**Decisión:** `Sanitize` quita los `\r` y los `<!--` en una sola pasada, borrando cada `<!--` en
cuanto aparece en lo ya escrito, también el que se forma al quitar otro
(`/software-factory/engine/internal/comment/publish.go`).
**Alternativas descartadas:** dejar los `\r`: abre una marca falsa. `ReplaceAll` en bucle: coste
cuadrático con un texto de agente hecho a propósito.
**Consecuencias:** el texto saneado pierde sus `\r` (en Markdown no cambia nada). Quien lea marcas
de otra forma tiene que normalizar `\r` igual que `splitLines`.

## ADR-46 · `ParseMarker` es estricta con el formato que escribe `Marker.String`

**Contexto:** el plan pide tipo conocido, N positivo, SHA de 40 hexadecimales y `DevSHA` solo en
`conflictos`, pero no si se aceptan variantes que `String` nunca escribe.
**Decisión:** solo vale lo que escribiría `String`: N sin signo ni ceros a la izquierda, SHA en
hexadecimal minúscula, y la línea tiene que empezar por la marca (con espacios delante no es
marca). Una marca inválida devuelve el `Marker` vacío. Los cuerpos con `\r\n` se leen igual que con
`\n`.
**Alternativas descartadas:** aceptar las variantes (`+3`, `007`, SHA en mayúsculas): ninguna sale
del Engine, así que solo podrían venir de alguien que edita a mano el comentario.
**Consecuencias:** una marca retocada a mano queda `found` y no `valid`: la «marca de la última ronda
mal formada» de `respond`.

## ADR-47 · `Sanitize` va campo a campo, y entre dos campos ajenos va texto del Engine

**Contexto:** las plantillas de `comment` sanean cada campo que no escribe el Engine por
separado. Dos campos saneados pegados (uno acaba en `<!` y el siguiente empieza por `--`) vuelven a
formar `<!--`.
**Decisión:** regla de las plantillas: entre dos campos que no escribe el Engine va siempre texto
del Engine que no pueda completar un `<!--` (no guiones ni `!` sueltos en la frontera). La prueba
de inyección de cada plantilla mira el cuerpo completo, con variantes que empiezan por `-`, `--` o
`!--` y acaban en `<`, `<!` o `<!-`.
**Alternativas descartadas:** sanear el comentario entero ya compuesto: habría que saltarse a mano
las marcas y el bloque de telemetría, que sí escribe el Engine, y escondería errores de las
plantillas.
**Consecuencias:** al escribir o cambiar una plantilla hay que mirar las fronteras entre campos; el
linter no lo vigila.

## ADR-48 · Las vallas alrededor de texto ajeno llevan una comilla más que el texto, y se cierran las que el texto deja abiertas

**Contexto:** el texto que no escribe el Engine puede traer líneas de valla que cierren una valla de
la plantilla antes de tiempo, o dejar una valla abierta que se empareje con una del Engine
posterior. En los dos casos, líneas del Engine (las casillas, «Cómo responder») caen dentro de un
bloque de código: en GitHub no se pueden marcar y `fit` podría recortarlas.
**Decisión:** reglas de las plantillas: la valla que rodea texto ajeno (salida de `proyecto.sh`,
lo último de la salida de una sesión, `diff --stat`) lleva una comilla invertida más que la
secuencia de comillas más larga del texto, y como mínimo 3 (`fenceFor`). El texto ajeno de varias
líneas que va fuera de una valla y deja una abierta se cierra al final de ese texto (`closeFences`),
mirado sobre el texto ya saneado y recortado (el recorte puede dejar abierta una valla que estaba
cerrada) y con el escáner de ADR-49: la valla que se añade copia la sangría, el carácter y la
longitud de la de apertura, y cabe en el límite del campo. Si el texto va detrás de un prefijo del
Engine en la misma línea (`- **Hecho**: `), su primera línea no cuenta como valla, porque en el
comentario no empieza la línea: cerrarla como si lo fuera abriría un bloque que se traga el resto.
**Alternativas descartadas:** escapar o quitar las comillas en `Sanitize`: cambia el texto más allá
de lo que piden especificación §7 y su decisión 44.
**Consecuencias:** los bloques que ve `codeBlocks` en un comentario compuesto son exactamente las
vallas que pone la plantilla, y ninguna línea del Engine queda dentro de un bloque (salvo lo que no
cubre ADR-49). Lo comprueba `foreign_test.go` sobre el cuerpo completo.

## ADR-49 · Un solo escáner de vallas, con la regla de CommonMark sin contenedores, también para `~~~`

**Contexto:** `codeBlocks` (y con él `fit`) solo veía vallas de comillas invertidas, pero GitHub
también abre bloques con `~~~`, y las plantillas tienen que cerrar las vallas que deja abiertas un
texto ajeno con la misma regla con la que `codeBlocks` ve los bloques (ADR-48).
**Decisión:** `fence.go` es el único sitio que decide qué es una valla, y lo usan `codeBlocks`,
`fit`, `closeFences` y `fenceFor`. Regla de CommonMark sin contenedores: 3 o más `` ` `` o `~` con
como mucho 3 espacios de sangría (un tabulador ya no es valla, es código sangrado); la cierra solo
el mismo carácter, igual o más largo y sin info; una de comillas con comillas en la info es código
en línea y no abre. Decidido por consenso en un debate.
**Alternativas descartadas:** un escáner solo de comillas: con el texto ajeno `~~~` /
```` ``` ```` / `~~~` ningún cierre deja bien a la vez GitHub y `codeBlocks`. Aceptar cualquier
sangría (como hacía `codeBlocks` con `TrimSpace`): una línea de 4 espacios y ```` ``` ```` es código
sangrado para GitHub, y cerrarla añadiría una valla que se traga las casillas.
**Consecuencias:** no se modelan las listas: quedan sin cubrir una valla dentro de una lista cuyo
cierre tiene otra sangría y una valla de lista abierta seguida de texto en la columna 0 dentro del
mismo campo.

## ADR-50 · El texto ajeno que va en un sitio de una línea se aplana tras `Sanitize`

**Contexto:** un salto de línea en un texto ajeno que va en un título de duda, una casilla, una
lista de ficheros o de commits, un campo de una línea del informe o una celda de la tabla de
`fallos` puede añadir casillas, campos o filas: por ejemplo, un nombre de fichero con
`\n- [x] Cerrarlo sin fusionar` en la ronda `conflictos`.
**Decisión:** en esos sitios, tras `Sanitize` los saltos de línea pasan a espacios (`line`), y en
las celdas además `|` pasa a `\|` (`cell`). El texto de varias líneas (`hecho`, `queda`, contexto,
recomendada, descartado, abierto, texto de `AnswerApplied`) sigue en varias líneas, con las vallas
cerradas (ADR-48). Decidido por consenso en un debate.
**Alternativas descartadas:** solo cerrar vallas: deja tablas rotas y casillas inyectadas. Aplanar
dentro de `Sanitize`: cambiaría su contrato (arquitectura §3.8) para todos los que la usan.
**Consecuencias:** un campo ajeno nuevo de una línea se prepara con `line` o `cell`, no con
`Sanitize` suelto; el linter no lo vigila.

## ADR-51 · Los límites de `Sanitize` dependen de dónde va el campo

**Contexto:** `fit` acorta los bloques de código y, si no basta, corta el final del comentario. Un
campo ajeno enorme fuera de una valla no se puede acortar así y empujaría las casillas, que van al
final, más allá del corte.
**Decisión:** 1000 runas (`lineMax`) en los campos de una línea; 10 000 (`textMax`) en los de varias
líneas fuera de valla, que en la ronda `dudas` se reparten entre las dudas (no es exacto: la
pregunta y las opciones no se reparten); `MaxLen` en lo que va dentro de una valla, porque eso lo
acorta `fit`. El texto de `AnswerApplied` se recorta al espacio que dejan la marca y los commits,
para que el corte final no se lleve los commits, pero siempre se le reserva el doble de su primera
línea más un salto, por si es una valla y se le añade la de cierre, para que el título salga igual
con y sin commits (ADR-42). En las salidas (`Verification`, `fallos`) se toman primero las últimas
40 o 20 líneas y después se sanea, para que el recorte de `Sanitize` no se coma lo último.
**Alternativas descartadas:** `MaxLen` en todos los campos: un campo enorme haría que el corte
final se llevara las casillas.
**Consecuencias:** muchas dudas con muchas opciones de 1000 caracteres aún pueden pasar de `MaxLen`
y perder las últimas casillas (límite conocido, poco realista).

## ADR-52 · `- **Commits**:` lleva el primer commit en la línea y los demás debajo, en el mismo elemento

**Contexto:** especificación §4.6 enseña `- **Commits**:` con un solo commit en la línea, pero una
vuelta puede subir varios o ninguno.
**Decisión:** en el informe de vuelta y en `AnswerApplied`, el primer commit va en la misma línea y
los demás debajo, sangrados 2 espacios, en el mismo elemento de la lista (GitHub enseña cada salto
de línea de un comentario). Sin commits, el informe pone `ninguno` y `AnswerApplied` no pone la
línea.
**Alternativas descartadas:** una lista anidada solo cuando hay varios: el campo cambiaría de forma
según cuántos commits haya. Una lista anidada siempre: deja de ser el formato de especificación
§4.6 con un solo commit.
**Consecuencias:** con un commit sale exactamente el formato de especificación §4.6.

## ADR-53 · El `diff --stat` de la ronda `cerrar` se recorta a 200 líneas, con la del resumen

**Contexto:** arquitectura §3.8 dice que el `diff --stat` se recorta «a 200»; en bash, `--stat=200`
era el ancho de las líneas, no cuántas.
**Decisión:** son líneas de ficheros: si pasa de 200, las 200 primeras, «… N líneas más» y la
última, la del resumen. Se sanea después de elegirlas, para que el recorte de `Sanitize` no parta
la del resumen.
**Alternativas descartadas:** leer el 200 como ancho, como en bash: el ancho lo fija git al
sacarlo, y un `diff --stat` de miles de ficheros seguiría llenando el comentario.
**Consecuencias:** `git.DiffStat` pasa además `--stat=200` como ancho: sin él git abrevia con `...`
las rutas largas. También `-c core.quotePath=false`, para que las rutas con acentos salgan tal
cual y no entre comillas con escapes octales.

## ADR-54 · Si una plantilla falla al ejecutar, se publica lo que haya salido con una nota del error

**Contexto:** ningún método de `Texts` devuelve error, pero `text/template` puede fallar al
ejecutar, no solo al compilar (`New`), por ejemplo con un campo que no existe en el dato.
**Decisión:** `render` devuelve lo que haya salido hasta el error y detrás la nota «(No se ha
podido componer el resto de este comentario: <error>)», y el comentario se publica así.
**Alternativas descartadas:** un `panic`: tumbaría el Engine por un texto. Devolver un error:
cambia la interfaz y nadie lo trataría mejor. No publicar nada: se perdería el comentario.
**Consecuencias:** solo pasa con una plantilla mal escrita, y los goldens las ejecutan todas.

## ADR-55 · El límite vencido de cualquier orden git es el centinela `git.ErrLimit`

**Contexto:** `proc.Run` da un error sin tipo cuando vence el límite (con `Result.LimitHit`), y
`classify` no ve el `Result`: `git` tenía que convertirlo en un error de infraestructura que
`classify` reconozca.
**Decisión:** un centinela `git.ErrLimit`, envuelto con la orden («git fetch --prune origin: pasó
el límite de 5m0s»), para todas las órdenes git, también las que hablan con el remoto. Se mira
antes que el texto de stderr o el código de salida: la salida de una orden cortada a medias no es
fiable. Un `Clone` o `Fetch` colgado da `ErrLimit`; uno que falla al momento por red,
`*RemoteError`, y `classify` toma los dos como infraestructura.
**Alternativas descartadas:** meterlo en `*RemoteError`: este es solo red o autenticación
(especificación §6.9, arquitectura §3.9), y un merge local colgado no es red. Un tipo
`*LimitError`: no lleva ningún dato que no esté en el texto. Un error tipado en `proc`: se
descartó al hacer `proc`.
**Consecuencias:** se prueba con la función pura `cmdError` y el `proc.Result` del límite, sin
fakes de `proc` (la arquitectura los rechaza) ni esperar los 5 minutos. En el clon del arranque,
`*git.RemoteError` o `git.ErrLimit` es infraestructura (espera y reintenta).

## ADR-56 · El git del Engine no lee la configuración de la persona

**Contexto:** el Engine corre con el usuario de la persona. Su `~/.gitconfig` (en esta máquina,
`credential.helper=store`) o un `GIT_ASKPASS` heredado harían que, si GitHub rechaza el token, git
subiera con las credenciales de la persona; sus ganchos, `gpgsign`, `autocrlf` o `insteadOf`
cambiarían lo que hace git. La arquitectura dice «no se toca la configuración global»: ni se escribe ni
se lee.
**Decisión:** cada orden lleva `GIT_CONFIG_GLOBAL=/dev/null`, `GIT_CONFIG_NOSYSTEM=1`,
`GIT_CONFIG_PARAMETERS=` y `GIT_ASKPASS=` vacías, `GIT_TERMINAL_PROMPT=0`, `LC_ALL=C` (los errores
se clasifican por el texto de git) y `GIT_CONFIG_COUNT=3`: la cabecera del token,
`core.excludesFile=/dev/null` y `core.attributesFile=/dev/null` (`~/.config/git/ignore` y
`attributes` se leen aunque se aísle la configuración). `GIT_CONFIG_GLOBAL` pide git ≥ 2.32.
**Alternativas descartadas:** neutralizar solo `credential.helper`: es una lista negra que no
acaba (ganchos, firma, `insteadOf`, `askPass`…).
**Consecuencias:** una opción de git que haga falta va en el entorno de la orden o con `-c`, nunca
en la configuración global. El proxy y la CA llegan igual por el entorno (`https_proxy`,
`GIT_SSL_CAINFO`). Con un git anterior a 2.32, `GIT_CONFIG_GLOBAL` se ignoraría sin avisar (la
máquina ya pide 2.38).

## ADR-57 · Las variables heredadas que eligen repositorio se quitan del proceso al arrancar, y `Repo` se niega a lanzar git si quedan

**Contexto:** `proc` añade `Cmd.Env` a `os.Environ()`. Con `GIT_DIR`, `GIT_INDEX_FILE` y las demás
de `git rev-parse --local-env-vars` (más `GIT_NAMESPACE`) heredadas (un Engine o un `go test`
lanzado desde un gancho de git, un `rebase -x` o a mano), las órdenes van a ese repositorio y no
al clon. Pasó de verdad: un `go test` con `GIT_DIR` apuntando a agent-kit le escribió commits y le
vació el índice.
**Decisión:** `git.ClearInheritedRepo()` las quita con `os.Unsetenv` y devuelve sus nombres; la
llaman `main`, lo primero, y el `TestMain` de cada paquete que pruebe con git real. `repo.exec` da
un error sin clase con el nombre de la variable (nunca el valor) si alguna sigue puesta. Una
prueba compara la lista con la de `git rev-parse --local-env-vars`.
**Alternativas descartadas:** un campo `Unset` en `proc.Cmd`: cambia `proc` y no cubre `sbx` ni los
helpers de las pruebas. Fijar `GIT_DIR` y `GIT_WORK_TREE` en cada orden: rompe `clone`. Vaciarlas
en el entorno de la orden: `GIT_DIR=` vacía rompe git. `env -u`: otra orden en medio y lo mismo
que el campo `Unset`. Solo documentarlo: ya pasó.
**Consecuencias:** un paquete nuevo con git real sin su `TestMain` falla en cuanto `Repo` lanza git
con una variable heredada, pero sus helpers que lanzan git con `proc` no están protegidos. El log
del arranque apunta solo los nombres de las variables quitadas (`GIT_CONFIG_PARAMETERS` puede
llevar un token).

## ADR-58 · `ChangedFiles` va sin detección de renombrados

**Contexto:** con la detección de renombrados de git, un fichero movido sale en
`git diff --name-only` solo con su ruta nueva.
**Decisión:** `--no-renames`: un fichero movido sale con su ruta vieja y la nueva.
**Alternativas descartadas:** el comportamiento por defecto: quien mira los ficheros protegidos no
vería que uno sale de su sitio.
**Consecuencias:** un movimiento cuenta como un borrado y un alta.

## ADR-59 · `SwitchDev` no comprueba que el árbol esté limpio

**Contexto:** `SwitchDev` vuelve a la rama de desarrollo tirando lo que quede en HEAD separado.
**Decisión:** no comprueba antes que el árbol esté limpio; `git switch` falla solo si lo que hay
choca. Un merge a medias se deshace antes con `MergeAbort`.
**Alternativas descartadas:** exigir un árbol limpio: un HEAD separado sucio se quedaría sin salida,
porque `SwitchDev` es justo la forma de salir de él.
**Consecuencias:** quien deja un merge a medias tiene que llamar a `MergeAbort` antes de `SwitchDev`.
Un `SquashCommit` que falla tras el `merge --squash` no deja `MERGE_HEAD`: se deshace con
`ResetHard`.

## ADR-60 · `*RemoteError` se reconoce por el texto de stderr de git

**Contexto:** git sale con 128 tanto por un fallo de red o de autenticación como por casi
cualquier otro error, así que el código de salida no distingue un fallo de infraestructura.
**Decisión:** en las órdenes que hablan con el remoto, es `*RemoteError` si stderr trae
`unable to access '` (los errores de curl: conexión, DNS, TLS, HTTP 5xx), `Authentication failed
for '`, `could not read Username for '`, `could not read Password for '`, `RPC failed`,
`early EOF` o `the remote end hung up unexpectedly`, con `LC_ALL=C` (ADR-56). Lo demás, como un
`fetch` de una rama que no existe en el remoto, es un error sin clase.
**Alternativas descartadas:** el código de salida: es el mismo para todo.
**Consecuencias:** sin `LC_ALL=C` la clasificación falla en silencio; un texto nuevo de git que no
esté en la lista sale como error sin clase.

## ADR-61 · `ConflictMarkers` lee con `ls-tree` y `cat-file blob`, no con `git show rev:fichero`

**Contexto:** lo directo es leer cada fichero con `git show rev:fichero`. Los ficheros llegan de
`ChangedFiles`, así que pueden estar borrados en `rev`, y uno puede ser una carpeta. `git show`
sale con 128 tanto en esos casos como cuando `rev` no existe, y solo se separarían por el texto.
**Decisión:** un `git ls-tree -r -z <rev> -- <ficheros>` da el objeto de los que son ficheros en
`rev`, y cada uno se lee con `git cat-file blob <objeto>`. Lo que no sale (borrado o carpeta) no
tiene bloques; un `rev` que no existe es error, porque «sin bloques» daría por resuelto el
conflicto. Un bloque es una línea que empieza por `<<<<<<< `, después una `=======` y después
una que empieza por `>>>>>>> `; el `\r` del final de línea se ignora (CRLF).
**Alternativas descartadas:** `git show` fichero a fichero: obliga a clasificar errores por el
texto. `git cat-file --batch -Z`: una sola orden, pero pide git 2.42 y la máquina pide 2.38.
**Consecuencias:** una orden `cat-file` por fichero con objeto; `ls-tree` toma las rutas tal cual,
sin comodines.

## ADR-62 · Los extra de `SquashCommit` se añaden con `update-index --add` y se escriben con `os.Root`

**Contexto:** `SquashCommit` añade al commit los ficheros extra (la copia de la telemetría en la
carpeta del issue). `git add` sale con error si el `.gitignore` del proyecto ignora la ruta (por
ejemplo `*.jsonl`), y `git add -f` está prohibido (arquitectura principio 12): cada cierre de un
proyecto así fallaría. La carpeta del issue la crean los agentes, así que un enlace simbólico o
un `..` en ella podría llevar la escritura fuera del clon.
**Decisión:** se escriben con `os.Root` sobre la raíz del clon y se añaden con
`git update-index --add -- <rutas>`, que no mira los ignorados. «Nada que fusionar»
(`ErrEmptySquash`) se mira con `git diff --cached --quiet` justo después del `merge --squash` y
antes de escribir los extra.
**Alternativas descartadas:** `git add`: falla con una ruta ignorada. `git add -f`: fuerza.
`os.WriteFile` con la ruta unida a mano: un enlace en la carpeta del issue escribiría fuera.
**Consecuencias:** los extra solos nunca hacen un commit, y con `ErrEmptySquash` no queda nada
escrito. Con otro fallo tras el `merge --squash` no hay `MERGE_HEAD`: se deshace con `ResetHard`.

## ADR-63 · `PushRefusedError.Msg` sale de stderr entero, y los rechazos se miran antes que la red

**Contexto:** el mensaje de un `[remote rejected]` de GitHub (protección de rama, hook, scope
`workflow`) va en las líneas `remote:`, que llegan antes que la del rechazo y pueden ser muchas.
`proc.ExitError.Stderr` guarda solo las 20 últimas líneas. El texto de un hook lo escribe quien
quiere y puede llevar uno de los textos de red de ADR-60.
**Decisión:** `Push` lee `Result.Stderr` entero. `Msg` junta las líneas `remote:` sin el prefijo
ni el relleno del final y, detrás, el motivo entre paréntesis del `[remote rejected]`.
`ErrRejected` es `[rejected]` con `(non-fast-forward)` o `(fetch first)`. Los dos rechazos se
miran antes que los textos de red.
**Alternativas descartadas:** `ExitError.Stderr`: perdería el principio de un mensaje largo.
Mirar la red primero: un hook con «unable to access '» en su mensaje saldría como `*RemoteError` y
se reintentaría como infraestructura en vez de ser un fallo del issue.
**Consecuencias:** `Msg` puede tener varias líneas; quien lo publique lo trata como texto ajeno.

## ADR-64 · `DeleteRemoteBranch` borra `refs/heads/<rama>`, y una rama que ya no existe no es error

**Contexto:** la arquitectura dice `git push origin --delete <rama>`, sin más. Con el nombre corto,
una etiqueta del mismo nombre en GitHub haría la orden ambigua. Tiene que ser idempotente
(arquitectura §7).
**Decisión:** `git push origin --delete refs/heads/<rama>`, sin opciones; si falla con
`remote ref does not exist` en stderr, no es error.
**Alternativas descartadas:** el nombre corto: choca con una etiqueta. Mirar antes con
`ls-remote` si existe: una orden más y una carrera entre las dos.
**Consecuencias:** sigue sin forzar nada; el texto se lee con `LC_ALL=C` (ADR-56).

## ADR-65 · «Nada se fuerza» se comprueba en `TestMain`, después de todas las pruebas

**Contexto:** la arquitectura (§13) pide una prueba que registre las órdenes de `Repo` durante
todas las pruebas de `git` con un `git` al principio del `PATH`, y falle si alguna fuerza algo.
**Decisión:** `TestMain` pone ese `git` (registra los argumentos de cada orden, separados por
NUL, y lanza el de verdad) y, si `m.Run` sale bien, `checkNothingForced` mira todas las órdenes:
`-f` (también dentro de un grupo como `-fd`), `--force*`, un argumento que empieza por `+`,
`branch -D`, `switch -C` y un `fetch sandbox-*` sin `--refmap=`. Lo que preparan las pruebas se
lanza con `realGit`, que no se registra.
**Alternativas descartadas:** un test que corra el último: Go no asegura el orden de los tests.
Un `proc.Runner` falso: la arquitectura no los quiere.
**Consecuencias:** una prueba nueva del paquete que prepare con git tiene que usar `setupGit`;
con `-run` solo se miran las órdenes de las pruebas lanzadas. No ve un `--refmap=+…`.

## ADR-66 · Los errores GraphQL se clasifican con una copia de la respuesta que el transporte deja en un hueco del ctx

**Contexto:** arquitectura §3.10 pide clasificar los errores GraphQL igual que los de REST: por el
código HTTP si no es 200 y por el `type` de cada error si llega con 200. githubv4
(shurcooL/graphql) no deja ver ninguna de las dos cosas: con un no 200 da un error de texto sin
tipo, y con 200 solo decodifica `message` y `locations`. Además, GitHub no siempre usa
`UNPROCESSABLE` para lo que REST daría como 422: un id de opción de `Status` que no es del campo
(una opción ajena o una borrada de verdad) llega con 200 y `type: VALIDATION` (medido, ver
[github.md](github.md#cómo-se-comportan-de-verdad-las-bibliotecas-y-la-api)).
**Decisión:** `client.query` mete en el ctx un hueco (como hace `httptrace`) y `rateTransport`
apunta ahí una copia de la respuesta y de su cuerpo, sin interpretarla. Con ella, `query` decide:
- si no es 200, la pasa por `gogithub.CheckResponse`, que da los mismos tipos que REST y así
  `classify` es una sola función para los dos;
- si es 200 con `errors`, un `RATE_LIMITED` en **cualquier** posición manda sobre el primer error
  (si hay que esperar, da igual qué más haya fallado); si no, se clasifica el primero por su
  `type`, y un `type` permanente lleva el código HTTP equivalente (`NOT_FOUND` 404, `FORBIDDEN`
  403, `UNPROCESSABLE` y `VALIDATION` 422), para que el «del tablero» de `classify` (decisión 32)
  valga igual para REST y GraphQL. `VALIDATION` como 422 lo decidió la persona: GitHub lo da en `updateProjectV2ItemFieldValue` con un
  id de opción de `Status` que no es del campo, que es lo que deja una opción borrada, y como
  infraestructura se reintentaría para siempre sin rehacer el tablero;
- con error, los datos parciales de la respuesta no se usan.

Las mutaciones van por un `client.mutate` igual.
**Alternativas descartadas:** un `graphQLTransport` que convierta los errores, en una capa aparte
o dentro de `rateTransport`: rompe el contrato de `http.RoundTripper` (no interpretar la
respuesta) más allá de la única excepción, el cupo. Mirar solo el primer error: un `RATE_LIMITED`
detrás de otro error se tomaría por un fallo del issue o por infraestructura y no se esperaría
hasta `Reset`. Usar los datos parciales: quien llama no sabría qué parte vale. Dejar `VALIDATION`
como infraestructura: `SetColumn` con una opción borrada se reintentaría para siempre y `boardOp`
no rehará el tablero.
**Consecuencias:** ninguna llamada GraphQL usa `c.gql` directamente. Un 200 sin `errors` que no
se puede decodificar (una struct de consulta mal escrita) queda como infraestructura y se
reintentaría para siempre: las consultas se prueban con respuestas reales. Con `board`, cualquier
`NOT_FOUND` es `*BoardGoneError`, también el de un id que no es del tablero (el `issueNodeID` de
`AddCard` de un issue que no existe, el item de `SetColumn` que la persona ha quitado): `boardOp`
rehace el tablero sin necesidad y repite con el mismo id (medido).

## ADR-67 · go-github va sin su comprobación de cupo, y un límite que no dice hasta cuándo esperar es infraestructura

**Contexto:** el cliente no guarda el cupo entre llamadas: lo lee de la respuesta en curso
(decisión de la persona, en arquitectura §3.10). go-github v93, por su cuenta, sí lo guarda: tras
una respuesta con `X-RateLimit-Remaining: 0` corta las peticiones siguientes con su propio
`*RateLimitError` sin salir a la red, y mientras dura un `Retry-After` con `*AbuseRateLimitError`.
Ninguno de los dos es `*ErrorResponse`.
**Decisión:** go-github va con `WithDisableRateLimitCheck`: toda petición sale a la red y el cupo
lo decide solo `rateTransport`. Lo que no es `*github.RateLimitError` del paquete (un
`*AbuseRateLimitError`, el `*RateLimitError` de go-github, un 429 sin cabeceras, un 403 de cupo
sin `Retry-After` ni `X-RateLimit-Reset`, un `RATE_LIMITED` de GraphQL sin cabeceras) es
infraestructura, nunca `*PermanentError`.
**Alternativas descartadas:** dejar la comprobación de go-github: sería un estado de cupo oculto,
contra lo que dice §3.10, y su error no lleva el `Reset` del paquete. Tomar el límite secundario
como `*PermanentError`: repetir sí lo arregla, y contaría como fallo del issue.
**Consecuencias:** un límite sin hora de espera se reintenta con la espera de infraestructura de
`infra` (1, 2, 5, 10… min). Nunca se usa la consulta `rateLimit`. Lo que gasta una llamada se mide
con `X-RateLimit-Remaining` de las propias respuestas: `GET /rate_limit` no lo gasta, pero tampoco
refleja el gasto al momento (arquitectura §3.10, línea «Cupo»).

## ADR-68 · Cada petición a GitHub tiene un plazo de 60 s, en el `http.Client`

**Contexto:** ni la arquitectura ni la especificación ponían plazo a las peticiones a GitHub. Sin
él, una conexión colgada para la factoría para siempre. GitHub corta en su lado las que pasan de
10 s.
**Decisión:** 60 s por petición, del envío al final del cuerpo, en el `http.Client` de los dos
clientes (REST y GraphQL). `newWithURLs` recibe el plazo para que las pruebas usen uno corto.
**Alternativas descartadas:** el plazo en el ctx: el error no llevaría la URL y se confundiría con
la parada. En `factory.infra`: mide la operación entera, con todas sus páginas.
`Transport.ResponseHeaderTimeout`: no cubre la lectura del cuerpo.
**Consecuencias:** el error de `http.Client.Timeout` cumple
`errors.Is(err, context.DeadlineExceeded)`, así que por el error no se distingue de una parada:
quien tenga que saber si es la parada mira su propio `ctx.Err()`. Es infraestructura
(ADR-69).

## ADR-69 · Los errores de infraestructura de GitHub llevan el centinela `github.ErrUnavailable`, sin ser una clase nueva

**Contexto:** arquitectura §7 dice que la infraestructura es una lista cerrada (lo que no está en
ella, con el issue elegido, es `*failure`) y que no hay «sentinelas de más». Pero el `classify`
puro de `factory` no puede saber que un `*url.Error`, un 5xx o un error GraphQL sin clase vienen
de GitHub: un GitHub lento acabaría como fallo del issue.
**Decisión:** `github` envuelve con `ErrUnavailable` todo error de infraestructura: 5xx, red, plazo
vencido, 401 (que lleva además `ErrUnauthorized`), error GraphQL desconocido y límite que no dice
hasta cuándo esperar. No lo llevan `*RateLimitError`, `*PermanentError`, `*BoardGoneError` ni el
ctx cancelado, que sale tal cual. `factory` lo reconoce con `errors.Is`. Es lo mismo que
`sandbox.ErrUnavailable` y `git.ErrLimit` (ADR-55): **no añade ninguna clase** a §7, solo hace
reconocible una entrada que ya está en su lista («errores de GitHub que no son
`PermanentError`»).
**Alternativas descartadas:** que `factory` mire tipos de la red y de go-github: tendría que
conocer go-github, que solo puede importar `github` (depguard). Tomar como infraestructura todo
error sin clase: rompe la lista cerrada de §7.
**Consecuencias:** un error de infraestructura nuevo de `github` se envuelve con `ErrUnavailable`
o acabará como `*failure`.

## ADR-70 · El token solo va al host de la petición que lanza el Engine

**Contexto:** `http.Client` quita `Authorization` al seguir un redirect a otro host, pero
`rateTransport` pone la cabecera después, en cada `RoundTrip`, también en los redirects. Además,
go-github guarda en sus errores la petición que llegó al transporte.
**Decisión:** `rateTransport` pone el token solo si la petición va al mismo host que la primera de
la cadena de redirects, y lo pone en una copia: la respuesta apunta a la petición sin el token.
**Alternativas descartadas:** no seguir redirects: GitHub los usa (repositorios renombrados).
Confiar en `http.Client`: no ve la cabecera, que aún no está puesta.
**Consecuencias:** lo comprueba `TestRedirectToOtherHostWithoutToken`. Quien añada otro transporte
o cliente HTTP en el paquete pone el token de la misma forma.

## ADR-71 · `BranchExists` usa `Git.GetRef`, no `Repositories.GetBranch`

**Contexto:** `BranchExists` necesita que el 404 llegue como `*ErrorResponse` (para darlo como
«no existe» antes de `classify`) y que la petición tenga el plazo de ADR-68. En go-github v93,
`Repositories.GetBranch` llama a `Transport.RoundTrip` directamente, sin pasar por el
`http.Client`, y da sus 404 y 422 como errores de texto.
**Decisión:** `BranchExists` pide `Git.GetRef("heads/"+rama)` (`GET /git/ref/heads/<rama>`).
GitHub busca la ref exacta y go-github escapa cada segmento de la rama.
**Alternativas descartadas:** `Repositories.GetBranch`: sin plazo, y `classify` tomaría su 404 por
infraestructura, así que una rama que no existe se reintentaría siempre. `GET /git/matching-refs`:
busca por prefijo (`issue-1` encontraría `issue-12`).
**Consecuencias:** `Repositories.GetBranch` no se usa en el paquete. Antes de usar otra llamada de
go-github se mira que pase por el `http.Client` y dé `*ErrorResponse`.

## ADR-72 · Las listas REST se leen enteras con un solo `allPages`, antes de escribir sobre ellas

**Contexto:** `OpenIssues`, `Comments` y `RemoveLabelEverywhere` paginan igual (100 por página,
`resp.NextPage`). `RemoveLabelEverywhere` lista los issues con la etiqueta y se la quita: si la
quita mientras pagina, la lista de GitHub encoge y la paginación por `page` se salta issues.
**Decisión:** un genérico `allPages[T]` en `client.go` lee todas las páginas y devuelve la lista
entera; quien escribe lo hace después, sobre esa lista. `RemoveLabelEverywhere` hace todos los
GET antes del primer DELETE.
**Alternativas descartadas:** un bucle de paginación en cada método: tres copias del mismo código.
Quitar la etiqueta página a página: se salta issues.
**Consecuencias:** una lista se tiene entera en memoria; para los tamaños de un repositorio de la
fábrica no importa. `TestRemoveLabelEverywhere` comprueba la secuencia exacta de peticiones.
También se quita la etiqueta de las pull requests que la tengan, porque `GET /issues` las incluye.

## ADR-73 · `EnsureLabel` no escribe si la etiqueta ya tiene el color

**Contexto:** `EnsureLabel` crea la etiqueta si no existe y le pone el color si existe con otro.
GitHub puede devolver el color en otras mayúsculas que las pedidas.
**Decisión:** primero lee la etiqueta. Si no existe (404), la crea. Si el color coincide sin
distinguir mayúsculas, no hace nada; si no, un PATCH solo con el color.
**Alternativas descartadas:** PATCH siempre: una escritura en cada llamada aunque no cambie nada.
Crear y, si da 422 porque ya existe, actualizar: también escribe siempre. Comparar el color
exacto: un `0E8A16` frente a un `0e8a16` haría un PATCH inútil cada vez.
**Consecuencias:** en el caso normal, `EnsureLabel` es un solo GET. El 404 de `GetLabel` se trata
antes de `classify`.

## ADR-74 · Un autor sin login es `ghost`

**Contexto:** GitHub da como `ghost` las cuentas borradas, pero el usuario de un issue o de un
comentario puede llegar nulo o sin login. Con la cadena vacía, el autor acabaría en
`Permission("")`.
**Decisión:** `Issue.Author` y `Comment.Author` son `ghost` si el usuario no trae login.
**Alternativas descartadas:** dejar la cadena vacía y que cada uso la trate: es fácil olvidarlo, y
`Permission("")` pide una ruta que no es la de ninguna cuenta.
**Consecuencias:** `ghost` nunca tiene permiso de escritura: `Permission("ghost")` da `read` en un
repositorio público (medido, ver [github.md](github.md)), y quien decide por el
permiso lo trata como a cualquier cuenta sin `write`.

## ADR-75 · `Cards` pide también `field(name: "Status")`, y un id que no es `StatusFieldID` es `*BoardGoneError`

**Contexto:** arquitectura §3.10 y su decisión 32 dicen que, en el tablero, un `NOT_FOUND` del
campo `Status` es `*BoardGoneError`. Pero la consulta de tarjetas de §3.10 lee la columna solo con
`fieldValueByName(name: "Status")`, y con un campo que no existe eso da `null` sin error (medido,
ver [github.md](github.md)): con el campo borrado o renombrado, todas las tarjetas saldrían sin
columna, en Backlog, y `factory` pondría el issue status Backlog a todos los issues.
**Decisión:** la consulta de `Cards` pide además, en el proyecto,
`field(name: "Status") { ... on ProjectV2SingleSelectField { id } }`. Si el campo no existe, GitHub
da `NOT_FOUND` y `classify` lo hace `*BoardGoneError`. Si existe pero su id no es
`b.StatusFieldID` (vuelto a crear, o que ya no es de selección única y llega sin id), también es
`*BoardGoneError{Msg: "campo Status"}`: las escrituras con `StatusFieldID` fallarían. Cuesta lo
mismo que la consulta sin el campo.
**Alternativas descartadas:** dejar la consulta de §3.10 tal cual, solo con `fieldValueByName`: no
ve un campo `Status` desaparecido y lo deja todo en Backlog.
**Consecuencias:** el `StatusFieldID` que devuelve `EnsureBoard` tiene que ser el id del campo que
lee `Cards`; si no, cada `Cards` da `*BoardGoneError` y `boardOp` rehace el tablero en cada vuelta.
`EnsureBoard` lo saca del campo de selección única que se llama `Status` (ADR-81).

## ADR-76 · Una columna o un issue status que no existen son `*PermanentError` 422 sin llamar a GitHub, no `*BoardGoneError`

**Contexto:** `SetColumn` recibe una columna que puede no estar en `b.Options`, y `SetIssueStatus`
un nombre que puede no estar en los `planningStatuses` del repositorio. Las columnas salen del
Brain y `EnsureBoard` las crea todas, así que una que falta es un error de programación, no un
tablero roto.
**Decisión:** los dos dan `*PermanentError` con `Status` 422, sin mandar la mutación.
**Alternativas descartadas:** `*BoardGoneError` para la columna: `boardOp` rehace el tablero, que
sigue sin esa columna, y el segundo fallo pasa a infraestructura, que se reintenta para siempre.
Un error sin clase: el contrato de `Client` deja todo error en una de sus tres clases
(arquitectura §7).
**Consecuencias:** en «Mover», `SetColumn` y `SetIssueStatus` van dentro de `infra`, y
ahí un `*PermanentError` acaba en `*failure`. Un fallo de `SetIssueStatus` se apunta y se sigue,
no se devuelve: el tablero manda.

## ADR-77 · Las listas GraphQL paginan con un bucle en cada método, sin genérico, y `Editors` da cada cuenta una vez

**Contexto:** hay tres listas GraphQL paginadas con `pageInfo` y el cursor en `after`: los items
del tablero (`boardItems`, que usan `Cards` y `EnsureBoard`), los editores de un comentario
(`Editors`) y los proyectos de la cuenta (`EnsureBoard`, ADR-79). Las listas REST tienen un
genérico, `allPages` (ADR-72). `userContentEdits` da una entrada por edición, así que la misma
cuenta sale tantas veces como haya editado; bash lo arreglaba con `sort -u`.
**Decisión:** cada lista lleva su propio bucle de paginación; solo comparten `pageInfo`. Una lista
que necesitan dos métodos se lee con una sola función (`boardItems`), no con un bucle en cada uno.
`Editors` quita los repetidos mientras pagina y deja las cuentas en el orden en que aparecen.
**Alternativas descartadas:** un genérico de paginación GraphQL como `allPages`: las tres consultas
tienen la lista a distinta profundidad en su struct y solo comparten el cursor y `pageInfo`; el
genérico costaría unas 15 líneas y ahorraría unas 9. Devolver las cuentas repetidas y que las quite quien las usa, como hacía bash: es fácil
olvidarlo.
**Consecuencias:** una lista GraphQL nueva lleva su bucle. El genérico solo compensa si llegan
varias más de forma parecida.

## ADR-78 · `Cards` compara el repositorio de cada tarjeta sin distinguir mayúsculas

**Contexto:** un tablero puede tener issues de varios repositorios, y `Cards` se queda solo con los
de este comparando `Repository.NameWithOwner` con el `config.Repo` del Engine. GitHub da
`nameWithOwner` con sus mayúsculas, y el repositorio de la configuración lo escribe la persona,
que puede ponerlas de otra forma; GitHub no distingue mayúsculas en los nombres.
**Decisión:** la comparación es con `strings.EqualFold`.
**Alternativas descartadas:** comparar exacto: con `Duena/Repo` en la configuración y
`duena/repo` en GitHub, `Cards` descartaría todas las tarjetas y la fábrica vería el tablero
vacío.
**Consecuencias:** ninguna más: dos repositorios que solo se distinguen en mayúsculas no pueden
existir en GitHub.

## ADR-79 · `EnsureBoard` busca el tablero recorriendo todos los proyectos de la cuenta, lo crea sin enlazar y adopta los cerrados

**Contexto:** especificación §6.1.7 pide, entre los proyectos de la cuenta dueña, el que se llama
como el repositorio; si hay varios, el enlazado; si no hay ninguno, crearlo; todo idempotente.
GraphQL ofrece `projectsV2(query:)`, pero es una búsqueda: casa trozos del título (`bucl` encuentra
`prueba-bucle-ralph`), no distingue mayúsculas y acepta `is:open` e `is:closed`. GitHub tarda unos
segundos en enseñar lo que se acaba de escribir (ver [github.md](github.md)). `createProjectV2`
admite un `repositoryId` para crearlo ya enlazado. La especificación no dice qué hacer con un
proyecto cerrado.
**Decisión:**
- Se recorren todos los proyectos de la cuenta, paginados, y se comparan por el título entero sin
  distinguir mayúsculas (como ADR-78).
- Si solo uno se llama así, es el tablero, esté enlazado o no (si no, se enlaza). Si hay varios, el
  único enlazado al repositorio; con ninguno o más de uno enlazado, `ErrAmbiguousBoard` sin
  escribir nada, y `factory` espera (arquitectura §6, `waitReady`).
- Se crea con `createProjectV2` **sin** `repositoryId` y se enlaza aparte con
  `linkProjectV2ToRepository`.
- Un proyecto cerrado se adopta igual que uno abierto (decisión de la persona).

**Alternativas descartadas:** `projectsV2(query:)`: devuelve proyectos con otro nombre, y si aún no
viera uno recién creado, `EnsureBoard` crearía otro. Crear con `repositoryId`: si se perdiera la
respuesta y se volviera a intentar, quedarían dos proyectos enlazados y el tablero sería ambiguo
para siempre; creándolo sin enlazar, el que se enlaza es el que se usa. Descartar los proyectos
cerrados: con el tablero cerrado por la persona, el Engine crearía otro con el mismo nombre.
**Consecuencias:** una consulta por cada 100 proyectos de la cuenta. Un tablero cerrado sigue
siendo el tablero de la fábrica. No está probado con organizaciones.

## ADR-80 · `EnsureBoard` manda las opciones de `Status` con su id y mira las que están en uso por `optionId` en todas las tarjetas

**Contexto:** `updateProjectV2Field` reemplaza la lista entera de opciones de `Status`: conserva
(con su id y sus tarjetas) las que van con su `id`, crea las que van sin él y borra las que no van;
una tarjeta con una opción borrada se queda sin columna. El esquema de GitHub admite el `id` en
cada opción, pero `ProjectV2SingleSelectFieldOptionInput` de githubv4 no lo tiene, y githubv4
tampoco trae `CreateProjectV2ViewInput`. Especificación §6.1.7: las columnas que sobran se borran
solo si ninguna tarjeta las usa; si alguna la usa, se quedan al final.
**Decisión:**
- El paquete declara `UpdateProjectV2FieldInput` (con opciones que llevan `id`) y
  `CreateProjectV2ViewInput`, exportadas y con el nombre del tipo GraphQL, como
  `SetIssueStatusInput`.
- Las opciones en uso se miran por el `optionId` de **todas** las tarjetas del proyecto: de este
  repositorio, de otros y las que no son issues. Las tarjetas solo se leen si sobra alguna opción,
  con el mismo recorrido de `Cards` (`boardItems`, ADR-77).
- `updateProjectV2Field` solo se llama si la lista cambia.

**Alternativas descartadas:** la entrada de githubv4: sin ids, GitHub crearía de nuevo todas las
opciones y todas las tarjetas perderían la columna. Filtrar las tarjetas por repositorio, como
`Cards`: una opción que solo usa una tarjeta de otro repositorio se borraría y esa tarjeta se
quedaría sin columna. Comparar por el nombre de la columna: GitHub decide por id qué opción se
conserva.
**Consecuencias:** comprobado contra GitHub que con el id se conservan la opción, su id y sus
tarjetas. Las tarjetas leídas solo deciden qué opción **que sobra** se borra, y el Engine solo
mueve tarjetas a columnas de `columns(brain)`, que nunca sobran: un `EnsureBoard` que lee las
tarjetas sin ver aún un `SetColumn` del Engine (retraso de las lecturas, ver
[github.md](github.md#retraso-de-las-lecturas-después-de-escribir)) no puede borrar la opción a la
que la ha movido. Como mucho conserva una opción vieja de la que la tarjeta acaba de salir, y la
borra un arranque posterior.

## ADR-81 · `EnsureBoard` lee los proyectos con `fields(first: 100)`, y un proyecto sin `Status` o que desaparece es `*BoardGoneError`

**Contexto:** `boardOp` llama a `EnsureBoard` cuando el tablero se ha roto (arquitectura §6.9), y
un tablero roto no es culpa del issue (decisión 32). Para desempatar, los proyectos que se llaman
como el repositorio se leen a la vez con `nodes(ids:)`. Pedido con `field(name: "Status")`, un
proyecto sin ese campo da `NOT_FOUND` en toda la consulta. Un proyecto borrado entre la búsqueda y
`nodes(ids:)` llega como `null`, sin error.
**Decisión:**
- Los proyectos se leen con `fields(first: 100)` y se toma el campo de selección única que se llama
  `Status`; su id es el `StatusFieldID`, el mismo que comprueba `Cards` (ADR-75).
- Buscar y crear el proyecto van sin `board`. Leer los elegidos y todo lo que se hace sobre el
  tablero (enlazar, columnas, tarjetas, vista) va con `board`.
- Un proyecto sin campo `Status`, o elegidos que llegan todos como `null`, dan `*BoardGoneError`.

**Alternativas descartadas:** `field(name: "Status")`: un proyecto sin el campo tumbaría la lectura
de los demás al desempatar. `*PermanentError` para un proyecto sin `Status`: con el issue elegido
acabaría como fallo del issue. Buscar con `board`: un `NOT_FOUND` ahí es del repositorio o de la
cuenta, y rehacer el tablero no lo arregla.
**Consecuencias:** `fields(first: 100)` basta sin paginar: un proyecto tiene como mucho 50 campos.
Si el proyecto sigue sin `Status` en el segundo intento de `boardOp`, es infraestructura y el log
dice «campo Status».

## ADR-82 · La prueba e2e escribe solo en issues propios y en un proyecto de usar y tirar, y espera a ver lo escrito

**Contexto:** el paquete se prueba contra GitHub de verdad en prueba-bucle-ralph, y hace falta
escribir. El tablero de ese repositorio es el de la fábrica de bash y ya está completo:
`EnsureBoard` no manda nada sobre él, y probar en él una opción borrada o un cambio de fases lo
estropearía. GitHub tarda segundos en enseñar lo escrito.
**Decisión:**
- La prueba crea sus propios issues, `[e2e:github] <RUN> …`, y al acabar los deja cerrados como
  not planned y con la tarjeta en Hecho. En el tablero real no pone
  tarjetas en Pendiente, en una fase ni en Respondido, y no borra opciones.
- Las escrituras de `EnsureBoard` (crear, enlazar, columnas, quitar fases con una tarjeta en una,
  vista) y los casos que rompen algo (opción borrada de verdad, item borrado) van en un proyecto de
  usar y tirar, `[e2e:github] <RUN>`, que se borra al acabar.
- Se comprueba por `Client`; la API directa solo prepara los datos.
- Toda lectura justo después de una escritura repite cada 2 s, hasta 30 s, y apunta cuánto tardó.
- El cupo de `Cards` se mide con `X-RateLimit-Remaining` de sus respuestas.
- Si un issue recién creado ya tiene tarjeta, para: hay un Engine o la fábrica de bash en marcha,
  o el workflow Auto-add del proyecto está activo.

**Alternativas descartadas:** usar issues que ya existen: el repositorio no tiene abiertos, y
podría estar usándolos la fábrica. Forzar las escrituras de `EnsureBoard` sobre el tablero real:
habría que estropearlo antes. Un programa de prueba sin commitear: no se podría repetir igual. Leer
una sola vez después de escribir: falla por el retraso de GitHub, aunque todo esté bien.
**Consecuencias:** cada ejecución deja en el tablero real dos tarjetas más en Hecho y dos issues
cerrados. Si se corta a mano, los issues `[e2e:` que queden abiertos y el proyecto
`[e2e:github]` hay que cerrarlos y borrarlo a mano. Cómo se lanza, en
[github.md](github.md#prueba-contra-github-e2e).

## ADR-83 · El prefijo de los sandboxes sale de la función pura `sandbox.Prefix`, que recorta siempre, y `ParseName` es su inversa

**Contexto:** `factory` necesita el prefijo de la factoría para llamar a `IssueName` y
`VerifyName`, la limpieza al arrancar tiene que saber de qué es cada sandbox de `Ours`, y el fake de
`Sandboxes` de las pruebas de `factory` tiene que dar los mismos nombres. sbx no acepta más de 63
caracteres, y `<dueño>-<repo>` puede ser largo.
**Decisión:**
- `Prefix(repo config.Repo)` es una función pura exportada, que usa también `New`. Recorta
  **siempre** `<dueño>-<repo>` a 30 caracteres, una sola vez, y deja el hash (especificación §8.1,
  arquitectura §3.11): el prefijo mide como mucho 38 y quedan 25 para `issue-` y los 19 dígitos de
  un int64.
- `VerifyName` corta además el final de la rama si el nombre pasa de 63, y quita siempre los `-`
  finales, que sbx no acepta.
- `ParseName(prefix, name)` es la inversa, con comprobación de ida y vuelta. La limpieza y el fake
  usan estas funciones y no conocen la forma de los nombres.

**Alternativas descartadas:** un método `Prefix()` en `Sandboxes`: sería un getter de un dato de
configuración dentro de una interfaz de borde, y el fake podría inventarse otro prefijo. Recortar
cada nombre por separado solo si pasa del límite, y reconocerlos por `-<hash>-`: los sandboxes de una
factoría tendrían prefijos distintos y tres funciones conocerían la forma interna del prefijo. Un
hash de la rama en el nombre de verificación: no hace falta, porque que dos ramas den el mismo
nombre no estorba (ver Consecuencias).
**Consecuencias:** dos ramas pueden dar el mismo sandbox de verificación; no estorba, porque una
factoría verifica una rama cada vez y tira el sandbox si ya existe. `ParseName` no devuelve la
rama, que puede estar cortada. Un nombre con el prefijo que no sale de `IssueName` ni de
`VerifyName` da `ok` false y la limpieza lo deja como está.

## ADR-84 · `Remove` busca las reglas en el listado global y `Stop` de un sandbox que no existe da `nil`

**Contexto:** `sbx policy ls <n>`, `sbx stop` y `sbx rm` fallan con rc 1 si el sandbox no existe,
igual que si falla sbx (medido con sbx 0.55). `Remove` tiene que quitar las reglas de red de un
sandbox aunque ya no exista (especificación §8.8), y la limpieza y los errores pueden llamar a
`Stop` o a `Remove` sobre un sandbox que alguien ha borrado a mano.
**Decisión:**
- `Remove` lee `sbx policy ls --json` global y quita, una a una por id con `--force`, las reglas con
  `applies_to` `sandbox:<n>`, de red y `editable` (las del kit no lo son). Después lanza
  `sbx rm --force` solo si el sandbox existe según `sbx ls`.
- `Stop` mira antes `Exists` y, si no existe, devuelve `nil` sin lanzar `sbx stop`, como la versión
  en bash.

**Alternativas descartadas:** `sbx policy ls <n> --json`: falla si el sandbox no existe y entonces
sus reglas no se quitarían.
**Consecuencias:** `Remove` es idempotente (un segundo `Remove` da `nil`) y cada `Stop` y `Remove`
lanza un `sbx ls` más. Un fallo de sbx sigue siendo error con `ErrUnavailable`.

## ADR-85 · `sandbox` tiene su propia copia del saneado de nombres, sin exportarlo de `config`

**Contexto:** `VerifyName` sanea la rama con las mismas reglas (`[a-z0-9-]`, minúsculas) que
`config.Repo.Slug` usa para dueño y repositorio.
**Decisión:** `sanitize` está duplicado en
[`names.go`](/software-factory/engine/internal/sandbox/names.go).
**Alternativas descartadas:** exportarlo de `config`: amplía una API que arquitectura §3.1 deja
cerrada, y son las reglas de nombres de sbx, que son de `sandbox`.
**Consecuencias:** si cambian las reglas de nombres de sbx, hay que cambiar las dos copias.

## ADR-86 · El límite de dentro de `Run` se redondea hacia arriba a segundos, como mínimo 1, y el del host es ese más 300 s

**Contexto:** `Run` pasa el límite, en segundos enteros, a `timeout <s>` dentro del sandbox, y
`timeout 0` no pone límite. El del host es `límite + 300 s` (arquitectura §3.11).
**Decisión:** `<s>` es el límite redondeado hacia arriba a segundos, como mínimo 1, y el límite del
host es `<s>` más 300 s.
**Alternativas descartadas:** truncar: un límite de menos de un segundo daría `timeout 0`, sin
límite.
**Consecuencias:** una orden puede durar dentro hasta casi un segundo más de lo pedido.

## ADR-87 · El sandbox se crea con `--skills off`

**Contexto:** sin la opción `--skills` (por defecto `readonly`), sbx 0.55 monta en
`/home/agent/.claude/skills` un almacén de skills compartido de solo lectura, con los skills de la
persona: `touch` da «Read-only file system» y `rm -rf` da «busy». `Copy` tiene que vaciar esa
carpeta y poner en ella los skills del Brain (especificación §8.3), y los de la persona ganarían por
nombre a los del Brain.
**Decisión:** `create` lleva `--skills off` (especificación §8.2, `create` en
[`prepare.go`](/software-factory/engine/internal/sandbox/prepare.go)).
**Alternativas descartadas:**
- `--skills readwrite`: el `rm -rf` de `Copy` borraría el almacén de la persona.
- `CLAUDE_CONFIG_DIR` para que Claude Code busque los skills en otra carpeta: no está medido y el
  almacén seguiría montado y visible.
- Cambiar `skills.defaultMode` de sbx: toca la configuración de la máquina de la persona.

**Consecuencias:** dentro del sandbox solo están los skills que copia el Engine. Un sandbox creado a
mano sin la opción no sirve para probar `Copy`.

## ADR-88 · Todo fallo de `Copy` y de los guiones de git envuelve `ErrUnavailable`; en `Run`, solo el 125 o no poder lanzar sbx

**Contexto:** `factory` reconoce `ErrUnavailable` y pregunta a `Exists` si es infraestructura o un
fallo del issue (arquitectura §3.11 y §6). sbx también sale con 1 por errores suyos, así que el
código de un `sbx exec` no dice si ha fallado sbx o la orden de dentro. En `Run`, en cambio, la
orden de dentro es la del agente o la de `verificar`, y su código es un dato.
**Decisión:**
- Cualquier código distinto de 0 de `Copy` y de los guiones de git (`Head`, `GitState`,
  `CommitLeftovers`, `ResetTo`, `StartMerge`, `MergeInProgress`, `AbortMerge` y la parte de git de
  `Prepare`), y una salida de `GitState` que no se entiende, envuelven `ErrUnavailable`, como los
  fallos del CLI. Todos pasan por `short` y `cliError`
  ([`sandboxes.go`](/software-factory/engine/internal/sandbox/sandboxes.go),
  [`errors.go`](/software-factory/engine/internal/sandbox/errors.go)).
- `Run` queda fuera: el código de dentro vuelve en `Exit.Code` sin error, y solo el 125 o no poder
  lanzar sbx dan `ErrUnavailable`.
- Con el `ctx` cancelado, ninguno lleva `ErrUnavailable`: es una parada del Engine.

**Alternativas descartadas:**
- Que un código distinto de 0 de un guion sea un error sin `ErrUnavailable`, tomado como fallo del
  issue: un fallo de sbx con 1 se tomaría por culpa del issue.
- En `Run`, tratar el 1 como `ErrUnavailable`: el agente o `verificar` saliendo con 1 serían
  infraestructura. El 1 que da sbx al recibir SIGTERM nunca llega a `Exit.Code`, porque antes se
  miran `LimitHit` y el `ctx` cancelado.
- En `Run`, devolver a la vez `Exit` y un error: quien llama tendría que mirar los dos.

**Consecuencias:** tras un error de `Copy` o de un guion, `factory` siempre pregunta a `Exists`:
si sbx responde, es un fallo del issue. `Prepare` falla sin `ErrUnavailable` en dos casos que no son
de sbx (no hay plantilla, o el sandbox con su nombre es de otro clon), y quien lo llama pasa
igualmente todo error suyo por `Exists`.

## ADR-89 · Los commits que hace el Engine dentro del sandbox van con `--no-verify`

**Contexto:** el Engine hace commits mecánicos dentro del sandbox: los restos que deja una sesión
(`CommitLeftovers`) y el merge de la rama de desarrollo (`StartMerge`). Un hook del proyecto
(husky, por ejemplo) puede fallar o necesitar cosas que no están instaladas.
**Decisión:** `git commit --no-verify` y `git merge --no-verify` en
[`clone.go`](/software-factory/engine/internal/sandbox/clone.go) (arquitectura §3.11).
**Alternativas descartadas:** dejar que pasen los hooks: un hook roto se convertiría en un fallo
del issue en un commit que no ha escrito nadie.
**Consecuencias:** lo que comprobaría el hook lo comprueba después `decidir-fase`.

## ADR-90 · `ResetTo` y `AbortMerge` abortan sin atascarse: `reset --hard` si `merge --abort` falla, y `cherry-pick --quit`

**Contexto:** medido con git 2.53 dentro del sandbox: `merge --abort` y `cherry-pick --abort` salen
con 128 si se ha cambiado un fichero que el merge trajo sin conflicto; `reset --hard` no quita
`.git/sequencer` (una secuencia de cherry-pick o un revert) y con ella `switch` se niega;
`rebase --abort` falla con un `git am` a medias. Los guiones van con `set -e`.
**Decisión:** en [`clone.go`](/software-factory/engine/internal/sandbox/clone.go):
- `ResetTo` hace `rebase --abort || am --abort`, `merge --abort || true` y
  `cherry-pick --abort || cherry-pick --quit`, y después `reset --hard`, `clean -dx` y `switch`.
- `AbortMerge` hace `merge --abort || reset --hard`.
- `GitState` cuenta `rebase-apply` (también de `am`) como `rebase`, y `REVERT_HEAD` y `sequencer`
  como `cherry-pick`.

**Alternativas descartadas:** parar el guion en el primer `--abort` que falla: el sandbox quedaría
atascado en cada vuelta sin culpa del issue.
**Consecuencias:** los cambios que se hicieron sobre un merge a medias se descartan, igual que
cuando la fusión no está resuelta. Tras `ResetTo` el clon queda en el commit pedido, sin nada a
medias; lo prueba `TestPrepareIT` con un rebase, un merge, un cherry-pick, una secuencia de
cherry-pick y un `git am` a medias.

## ADR-91 · `Prepare` es todo o nada, solo añade las reglas de red que faltan y nunca permite los hosts de GitHub

**Contexto:** `Prepare` crea el sandbox o retoma uno que ya existe (por ejemplo, uno que una caída
dejó a medias) y le pone red, denegaciones de GitHub e identidad (especificación §8.2). Medido con
sbx 0.55: un `allow` del mismo recurso que un `deny` del mismo sandbox falla con rc 1, un host
inválido falla con rc 1 al momento, una regla repetida da «Already covered» sin duplicarse, sbx
guarda los hosts en minúsculas, y la denegación por sandbox gana al `allow **` y a los `allow`
globales que dejan pasar GitHub.
**Decisión:** en [`prepare.go`](/software-factory/engine/internal/sandbox/prepare.go):
- Si falla después de crear el sandbox, lo borra con `Remove` (también sus reglas) y devuelve los
  dos errores juntos. Uno que ya existía no se borra.
- Si el sandbox ya existe y no está en `Ours`, falla sin tocarlo.
- Lee las reglas con `sbx policy ls <n> --json` y añade solo los `allow` y los `deny` que faltan,
  comparando en minúsculas.
- Los hosts de GitHub (`githubHosts`) se saltan aunque estén en `red`, `**` incluido, y siempre se
  deniegan.

**Alternativas descartadas:**
- Permitir GitHub si `red` lo pide: sbx rechaza el `allow` porque ya hay un `deny`, y el agente
  podría leer el issue sin filtrar.
- Avisar al arrancar cuando `red` incluye GitHub o `**` (la alternativa de especificación §8.2):
  no hace falta, porque la denegación funciona.

**Consecuencias:** un sandbox nuevo nunca se queda a medias, y uno existente a medias queda
completo. Quitar un host de `red` no se lo quita a los sandboxes que ya existen. Cuando el sandbox
ya existe, `Prepare` lanza dos `sbx ls` seguidos (`Exists` y `Ours`).

## ADR-92 · `Secrets` solo da los secretos globales de sbx

**Contexto:** el Engine mira los secretos de sbx al arrancar: que esté `anthropic` (el login de
Claude) y que no haya `github` (especificación §6.1.5, §6.1.6 y §8.9). Un secreto de ámbito
sandbox no da el login a los sandboxes nuevos de la factoría ni lo pone el proxy en todos.
**Decisión:** `Secrets` lanza `sbx secret ls -g --json` y devuelve solo los `name` de `secrets`
([`daemon.go`](/software-factory/engine/internal/sandbox/daemon.go),
[`parse.go`](/software-factory/engine/internal/sandbox/parse.go)). El campo `secret` no se lee.
**Alternativas descartadas:** listar sin filtro: un `anthropic` de un solo sandbox daría un falso
«hay login», y un `github` de un solo sandbox, un aviso falso.
**Consecuencias:** un secreto de ámbito sandbox no cuenta para el Engine, ni para bien ni para mal.

## ADR-93 · Los fallos de docker y del tar de la imagen envuelven `ErrUnavailable`

**Contexto:** `BuildTemplate` lanza `docker build`, `docker image save` y `sbx template load`, y
deja la imagen en un tar en `tmpDir`. `ErrUnavailable` era solo de sbx y de las órdenes del Engine
en el sandbox, y docker se lanza en el host. Se llama sin issue elegido, así que no hay issue al
que echarle la culpa.
**Decisión:** por decisión de la persona, `ErrUnavailable` cubre también docker, con el texto
«sbx, docker o una orden del Engine en el sandbox ha fallado» (arquitectura §3.11 y §7):
- un fallo de docker, también su límite vencido (`LimitHit`), pasa por `cliError`
  ([`errors.go`](/software-factory/engine/internal/sandbox/errors.go));
- crear, cerrar y borrar el tar de la imagen son fallos de la máquina (disco lleno, `tmpDir` que no
  existe) y también lo envuelven ([`template.go`](/software-factory/engine/internal/sandbox/template.go));
- solo el fallo al montar el contexto desde el `fs.FS` sale sin él: es del Brain.

**Alternativas descartadas:** un centinela nuevo para docker: la arquitectura pide «sin sentinelas
de más» (§7), y para `factory` es la misma clase de error.
**Consecuencias:** un error de `BuildTemplate` con `ErrUnavailable` es infraestructura sin
preguntar a `Exists`; en los métodos que trabajan sobre un sandbox se sigue preguntando
(ADR-88).

## ADR-94 · El tar del contexto de `docker build` conserva los modos del `fs.FS`

**Contexto:** `BuildTemplate` monta el contexto en memoria con `tar.Writer.AddFS` desde la carpeta
`plantilla/` del Brain. Con `embed`, todos los ficheros tienen 0444, así que un script copiado tal
cual no se puede ejecutar.
**Decisión:** el tar lleva los modos que da el `fs.FS`; un script de `plantilla/` se copia en el
`Dockerfile` con `COPY --chmod`.
**Alternativas descartadas:** normalizar los modos al montar el tar, por ejemplo por el nombre
como el tar del home: los permisos no entran en el hash de la plantilla (ADR-29) y ADR-31 es solo
para el tar del home. Con `COPY --chmod`, los permisos están escritos en el `Dockerfile`, cuyo
contenido sí entra en el hash.
**Consecuencias:** quien escribe el `Dockerfile` de un Brain decide los permisos con `COPY --chmod`.
Con un `--brain` local, los modos de los ficheros sí llegan al tar, pero un `chmod` sin
`COPY --chmod` no cambia la etiqueta (ADR-29).

## ADR-95 · `DaemonNeedsRestart` mira el aviso en stdout y stderr solo si la orden falla

**Contexto:** tras actualizar sbx, con `--no-input`, toda orden falla pidiendo reiniciar el daemon.
`sbx version` no consulta el daemon, y no se sabe si el aviso sale por stdout o por stderr: no se ha
podido capturar sin actualizar sbx.
**Decisión:** `DaemonNeedsRestart` lanza `sbx ls --json` y, solo si falla, sin límite vencido y con
el `ctx` vivo, busca «needs to restart» o «sbx daemon restart», sin distinguir mayúsculas, en las
dos salidas, como la versión en bash con `2>&1`
([`daemon.go`](/software-factory/engine/internal/sandbox/daemon.go)). Si falla por otra cosa,
`ErrUnavailable`.
**Alternativas descartadas:** buscar el texto siempre, también con la orden bien: arriesga
reinicios que no hacen falta, y un reinicio para los sandboxes de todas las factorías de la
máquina.
**Consecuencias:** si una versión nueva de sbx cambia el texto, el aviso sale como `ErrUnavailable`
y no como reinicio. `testdata/sbx-daemon-restart.stderr` está reconstruido con los textos del
binario de sbx 0.55.

## ADR-96 · `imageRef` normaliza el nombre de la plantilla como Docker

**Contexto:** `sbx template ls --json` guarda el nombre normalizado de Docker (`x:v1` sale como
`docker.io/library/x` y `v1`), y `TemplateAge` tiene que encontrar la plantilla por su etiqueta.
**Decisión:** `imageRef` ([`parse.go`](/software-factory/engine/internal/sandbox/parse.go)) separa
repositorio y etiqueta (sin etiqueta, `latest`) y completa el repositorio como Docker: sin `/`,
`docker.io/library/`; con un primer tramo sin `.` ni `:` y que no es `localhost`, `docker.io/`; si
no, tal cual. Se compara `repository` y `tag` exactos.
**Alternativas descartadas:** comparar por sufijo, como la versión en bash: confundiría
`x/foo:t` con `foo:t`.
**Consecuencias:** si sbx cambiara cómo guarda los nombres, `TemplateAge` diría que la plantilla no
está y se volvería a construir.

## ADR-97 · `docker image save` y `sbx template load` llevan el límite corto; `docker build`, 60 min

**Contexto:** las órdenes cortas tienen 5 min y `docker build`, 60 min (arquitectura §8). Faltaba
saber si `save` y `load` de una imagen de varios GB caben en 5 min. Con la plantilla real (3,2 GB),
`docker build --pull --no-cache` tardó unos 37 s, `docker image save` 27 s y `sbx template load`
12 s.
**Decisión:** `save` y `load` van con `cmdLimit` (5 min), y `docker build` con `buildLimit`
(60 min), en [`sandboxes.go`](/software-factory/engine/internal/sandbox/sandboxes.go).
**Alternativas descartadas:** un límite propio para `save` y `load`: el corto les deja un margen de
más de 4 veces. El límite corto para `docker build`: sin caché baja la base y todo lo que instala
la plantilla, y depende de la red.
**Consecuencias:** si la plantilla crece mucho o el disco es lento, `save` o `load` pueden pasar
de 5 min y dar `ErrUnavailable`; entonces necesitarían su propio límite.

## ADR-98 · Una tarjeta sin columna se pone en Backlog con `SetColumn`, no solo con su issue status

**Contexto:** especificación §5 dice que sin tarjeta o con la tarjeta sin columna un issue está en
Backlog. Una tarjeta se queda sin columna si la persona la saca a «No Status» o si el Engine falla
entre el `AddCard` y el `SetColumn` de un issue nuevo.
**Decisión:** `syncBoard` ([`board.go`](/software-factory/engine/internal/factory/board.go)) trata
una tarjeta sin columna como un issue sin tarjeta, salvo el `AddCard`: `SetColumn(Backlog)` y
después el issue status Backlog. Si `SetColumn` falla, se apunta y se sigue; la vuelta siguiente lo
repite.
**Alternativas descartadas:** ponerle solo el issue status Backlog, leyendo especificación §6.2.3
al pie de la letra: deja para siempre sin columna la tarjeta de un `SetColumn` que ha fallado tras
el `AddCard`.
**Consecuencias:** `Cards` puede ir unos segundos por detrás de lo escrito (ver
[github.md](github.md#retraso-de-las-lecturas-después-de-escribir)), así que una tarjeta que la
persona acaba de sacar de «No Status» puede volver a Backlog. En la vuelta en que se ve, `pick` la
salta, porque lee las mismas tarjetas.

## ADR-99 · `ParseFilter` solo toma por issue un número positivo

**Contexto:** `-i` lleva un número de issue o una cuenta, y `Filter` con `Issue` 0 y `Author` vacío
no filtra nada.
**Decisión:** `ParseFilter` ([`pick.go`](/software-factory/engine/internal/factory/pick.go)) da
`Issue` solo si el valor es un número mayor que 0; cualquier otro valor va a `Author`.
**Alternativas descartadas:** tomar por issue cualquier entero: `-i 0` daría un filtro vacío y la
fábrica cogería cualquier issue, justo lo contrario de lo que se pide con `-i`.
**Consecuencias:** `-i 0` o `-i -3` filtran por una cuenta con ese nombre, que no coincide con
ningún autor, y no se coge nada.

## ADR-100 · `statusFor` da «In progress» a toda columna que no es de la fábrica

**Contexto:** `statusFor` da el issue status de una columna. Las fases son las del Brain, así que
para distinguir una fase de una columna desconocida (una fase que ya no está en el Brain) tendría
que saber cuáles son.
**Decisión:** `statusFor` ([`board.go`](/software-factory/engine/internal/factory/board.go)) solo
recibe columnas de `columns`: su `default` da «In progress» para Respondido y para cualquier otra
columna, que toma por una fase, y Hecho da `("", false)`. Una columna sin nombre no le llega,
porque `syncBoard` la pone antes en Backlog (ADR-98), y una desconocida tampoco, porque `pick` no
coge ese issue.
**Alternativas descartadas:** devolver `("", false)` para una columna desconocida: necesitaría
`isPhase` como parámetro, y quien la llama ya ha descartado esas columnas: complicaría la firma
solo para un caso que no llega.
**Consecuencias:** quien llame a `statusFor` con una columna leída del tablero la filtra antes con
`isPhase` o con `pick`; si no, una columna desconocida recibe «In progress» sin aviso.

## ADR-101 · Los errores de los fakes de `factory` se inyectan con campos, no con métodos

**Contexto:** las pruebas de `factory` necesitan que una llamada concreta al `fakeGitHub` o al
`fakeSandboxes` falle, y en GitHub también que la escritura se haga y la respuesta se pierda. Los
fakes se escriben antes que la mayoría de las pruebas que los usan, y el linter `unused` falla con
todo método de un `_test.go` que no use nadie.
**Decisión:** cada fake tiene un campo `errs` que es, por método, una cola de lo que dan sus
próximas llamadas ([`fake_test.go`](/software-factory/engine/internal/factory/fake_test.go)). En el
`fakeGitHub` cada entrada es un `injected{err, lost}`: con `lost`, la llamada hace lo suyo y
devuelve el error igual. En el `fakeSandboxes`, un `error`.
**Alternativas descartadas:** métodos como `failNext…`: mientras ninguna prueba los usa, `unused`
no deja el linter en verde. Un error por método sin cola: no deja que falle la segunda llamada y
no la primera.
**Consecuencias:** la clave es el nombre del método como texto, y una errata hace que el error no
salga nunca; por eso la prueba comprueba que la cola se ha gastado. Lo mismo vale para cualquier
helper de los fakes: se añade con la primera prueba que lo usa.

## ADR-102 · El tablero borrado del `fakeGitHub` se rehace como un proyecto nuevo, con ids nuevos y sin tarjetas

**Contexto:** con el Engine en marcha, la persona puede borrar el proyecto del tablero
(especificación §6.9). Entonces todo lo que el Engine tiene del tablero (el `Board` y los items)
deja de valer, y el código que rehace el tablero tiene que usar el `Board` nuevo.
**Decisión:** con `boardGone`, `Cards`, `AddCard` y `SetColumn` dan `*github.BoardGoneError`.
El `EnsureBoard` siguiente crea un proyecto con el número siguiente, ids nuevos de proyecto, campo
y opciones, y sin tarjetas. Los items llevan el número del proyecto (`PVTI_<proyecto>_<issue>`), y
un `Board` o un item de antes dan `*github.BoardGoneError`
([`fake_test.go`](/software-factory/engine/internal/factory/fake_test.go)).
**Alternativas descartadas:** un híbrido con ids nuevos y las mismas tarjetas: no es lo que hace
GitHub al borrar un proyecto, y con él pasaba la prueba un código que rehacía el tablero sin
guardar el `Board` nuevo. Modelar también un campo Status borrado y vuelto a crear dentro del
mismo proyecto: no hace falta para probar cómo se rehace el tablero.
**Consecuencias:** las pruebas que rehacen el tablero tienen que contar con que las tarjetas
desaparecen y hay que volver a añadirlas. Un campo Status rehecho por separado no se puede probar
con el fake.

## ADR-103 · Todo error de git sin clase al preparar el clon del arranque es un clon roto, salvo el de `SwitchDev`, y antes de arreglarlo se mira otra vez la rama en GitHub

**Contexto:** arquitectura §6 «Arranque» y §7 (clase 4) dicen que un error de git local sin clase
al abrir, clonar o limpiar el clon del Engine se arregla una vez vaciando la carpeta y volviendo a
clonar, y nombran `Open`/`OriginURL`, `Clone`, `MergeAbort` y `ResetHard`. Pero con un clon roto
puede fallar cualquier orden del paso del clon (`Fetch`, `OnDev`, `IsAncestor`, `RevParse`), y git
da también errores sin clase que no son del clon: un `fetch` de una rama que ya no existe en el
remoto (ver [git.md](git.md#errores)).
**Decisión:** `classifyClone`
([`clone.go`](/software-factory/engine/internal/factory/clone.go)) no mira de qué orden viene el
error: todo lo que no es `*git.RemoteError`, `git.ErrLimit`, la parada o un fallo que el arreglo no
arregla (un `origin` de otro repositorio, no poder vaciar la carpeta) es un clon roto. Antes de
arreglarlo se vuelve a mirar `BranchExists`: si la rama de desarrollo ya no existe en GitHub, se
espera, también después del arreglo. El fallo de `SwitchDev` no decide: se sigue con
`ResetHard origin/<rama>`, y solo si este falla su error lleva también el de `SwitchDev`.
**Alternativas descartadas:** una lista cerrada de órdenes que llevan al arreglo: un `Fetch` o un
`RevParse` sobre un clon roto sería fatal sin intentar arreglarlo, y cada orden nueva obligaría a
decidir. Tomar por clon roto el fallo de `SwitchDev`: falla en estados que deja el propio Engine (un
squash con conflicto, que no deja `MERGE_HEAD`; la rama de desarrollo reescrita en GitHub con el
clon en HEAD separado) y que `ResetHard` arregla, así que se volvería a clonar sin necesidad.
Arreglar sin volver a mirar la rama: una rama borrada en GitHub justo después de la primera mirada
deja el clon sin `origin/<rama>`, se tomaría por clon roto y el segundo intento sería fatal.
**Consecuencias:** una orden nueva en el paso del clon que falle por algo del remoto tiene que dar
`*git.RemoteError` o `git.ErrLimit`; si no, se toma por clon roto, y la segunda vez en el mismo
`Start` es fatal con los dos errores.

## ADR-104 · La carpeta del clon se crea con 0700 justo antes de clonar, y no se corrigen los permisos de las que ya existen

**Contexto:** las carpetas de la carpeta de trabajo son solo para la persona (0700, arquitectura
§11). `git clone` crea la carpeta de destino con la umask: el clon real quedó en 0775.
`os.MkdirAll` no cambia los permisos de una carpeta que ya existe.
**Decisión:** antes de `git.Clone`, `Start` crea `clon` con `os.Mkdir(…, 0o700)` (`git clone`
funciona en una carpeta vacía que ya existe), en
[`clone.go`](/software-factory/engine/internal/factory/clone.go). `dirs.create` crea la raíz,
`logs` e `issues`, pero no `clon`: que `clon` exista es lo que dice que ya hay un clon. Una carpeta
que ya existe (la raíz, `logs`, `issues`, un `clon` sano o el que vacía el arreglo) se queda con
los permisos que tenga.
**Alternativas descartadas:** un `os.Chmod(clon, 0o700)` en cada arranque: si `clon` es un enlace
(se usa si apunta a un clon sano) cambiaría los permisos de su destino, y `gosec` G302 rechaza un
`os.Chmod` con 0700, sin poder usar `//nolint` (ver [compilar y probar](compilar-y-probar.md)).
Crear `clon` en `dirs.create`: el arranque encontraría una carpeta vacía, la tomaría por un clon y
acabaría en el arreglo en cada primer arranque.
**Consecuencias:** lo que protege los ficheros es la raíz en 0700; un `clon` con más permisos dentro
de ella no los deja ver a otros. Un clon hecho antes con la umask (0775) se corrige a mano con
`chmod 700` o borrándolo.

## ADR-105 · La «plantilla anterior» es la misma etiqueta con más de 7 días: si cambia el hash y no se puede construir, se espera

**Contexto:** especificación §8.9: si la construcción de la plantilla falla y hay una anterior, se
sigue con ella. La etiqueta es `software-factory-<brain>:<hash>`, y el hash cambia con el
Dockerfile y su contexto.
**Decisión:** `ensureTemplate`
([`template.go`](/software-factory/engine/internal/factory/template.go)) solo sigue con la
plantilla que hay si es la misma etiqueta y lo que falla es reconstruirla por vieja. Si ha cambiado
el hash, no hay plantilla con la etiqueta nueva: un fallo de la construcción es de infraestructura
y el arranque espera.
**Alternativas descartadas:** seguir con la plantilla de otro hash del mismo Brain:
`sandbox.Sandboxes` solo pregunta por una etiqueta (`TemplateAge`) y no lista las de un Brain, y
esa plantilla es de otro Dockerfile, sin lo que ha cambiado en el Brain.
**Consecuencias:** un cambio en la plantilla del Brain que no construye para la factoría hasta que
se arregle; una plantilla que solo es vieja nunca la para.

## ADR-106 · Tras una vuelta que ha trabajado, `Run` espera 20 s antes de la siguiente

**Contexto:** GitHub tarda en enseñar lo recién escrito: hasta 5 s en `OpenIssues` y 3 s en
`Cards` (ver [github.md](github.md#retraso-de-las-lecturas-después-de-escribir)). Cada vuelta lee
el tablero, los issues y los comentarios al empezar y no recuerda nada de la anterior
(especificación §6.2). Si empieza justo después, lee el estado de antes de las escrituras de la
anterior: una tarjeta recién pasada de Respondido a Pendiente se lee aún en Respondido y se
publica un «Respuesta no recogida» falso; también puede leer una fase en vez de Humano, un issue
recién cerrado como abierto o comentarios viejos para `decidir-fase`.
**Decisión:** después de una vuelta que ha trabajado un issue y ha acabado sin error, `Run` espera
`readDelay` (20 s) antes de la siguiente
([`loop.go`](/software-factory/engine/internal/factory/loop.go)). Sin issues duerme `espera_min`;
tras un error, el backoff. Con `--run-once` no espera y la parada corta la espera. Está en
especificación §6.2 «Entre vueltas» y en el fragmento de `Run` de arquitectura §6.
**Alternativas descartadas:** no hacer nada: da los falsos de arriba. Leer hasta ver lo escrito:
la vuelta siguiente no sabe qué escribió la anterior, porque el Engine no recuerda nada entre
vueltas. Comprobar la telemetría del issue en `pick`: solo cubre la columna del issue trabajado,
no los comentarios ni los demás issues. 30 s: la persona eligió 20 s, cuatro veces el retraso
más largo medido.
**Consecuencias:** cada vuelta trabajada cuesta 20 s más. La espera cubre lo que se lee en la
vuelta siguiente, no lo que se lee dentro de la misma vuelta justo después de escribir (ver
[github.md](github.md#retraso-de-las-lecturas-después-de-escribir)).

## ADR-107 · `closeCut` salta el issue en Hecho que GitHub no deja comprobar o cerrar, y lo apunta como WARN en el log

**Contexto:** antes de elegir, cada vuelta cierra los issues abiertos en Hecho cuyo cierre se cortó
(especificación §6.2, paso 4). Un error de GitHub que repetir no arregla (un 404 al leer sus
comentarios, un 422 al cerrarlo) antes de elegir no tiene issue al que culpar y se espera como
infraestructura: un solo issue así paraba todas las vueltas, una tras otra.
**Decisión:** `closeCut` ([`cleanup.go`](/software-factory/engine/internal/factory/cleanup.go))
apunta ese `*failure` como WARN en `engine.log`, con el issue, la operación y el error, salta el
issue y sigue con los demás hasta `pick`. Sin comentario en el issue y sin línea de telemetría. Un
fallo de infraestructura, `errWouldWait` y la parada siguen subiendo como siempre.
**Alternativas descartadas:** parar la vuelta, como decía el plan: un issue roto deja la fábrica
entera sin trabajar. Avisar con un comentario en el issue: es justo lo que GitHub está
rechazando. Una línea en su telemetría: la telemetría es por vuelta con el issue elegido, y este
no se elige.
**Consecuencias:** la persona solo lo ve en el log, y el WARN sale en cada vuelta hasta que cierra
el issue o le cambia la tarjeta a mano.

## ADR-108 · La etiqueta «agente trabajando» la quita un `defer` de la vuelta, no `abandon`

**Contexto:** la etiqueta se quita al acabar toda vuelta, también la que falla o se corta
(especificación §6.2, paso 12). `abandon` solo corre cuando la vuelta acaba con error o con la
parada, y la respuesta de `AddLabel` se puede perder con la etiqueta ya puesta.
**Decisión:** `labeled` ([`turn.go`](/software-factory/engine/internal/factory/turn.go)) registra,
antes de `AddLabel`, un `defer` que la quita con `context.WithoutCancel` en toda salida, sin
`infra`: con la parada no se puede esperar a GitHub. Si falla, se apunta como WARN y la quita la
vuelta siguiente de ese issue. `abandon` no la toca.
**Alternativas descartadas:** quitarla en `abandon`: haría falta el `defer` igual para las vueltas
buenas, y sería una llamada de más. Registrar el `defer` después de un `AddLabel` que sale bien: con
la respuesta perdida, la etiqueta se quedaría puesta. Quitarla dentro de `infra`: con la parada,
el `ctx` ya no deja esperar.
**Consecuencias:** quien añada salidas a `work` o `respond` no quita la etiqueta; lo que se añada a
`abandon` no la toca.

## ADR-109 · `infra` lleva su propio backoff en cada llamada, separado del de `Run`

**Contexto:** hay dos esperas con la misma serie 1, 2, 5, 10 min (especificación §6.9): la de
`infra` entre intentos de una operación, y la de `Run` entre vueltas que acaban con error
(`errQuota` o un error antes de elegir). `factory` tiene un campo `backoff` (arquitectura §4).
**Decisión:** cada llamada a `infra` empieza su backoff en 1 min
([`retry.go`](/software-factory/engine/internal/factory/retry.go)). El campo `backoff` de `factory`
es solo el de `Run`, y vuelve a 1 cuando una vuelta acaba bien
([`loop.go`](/software-factory/engine/internal/factory/loop.go)).
**Alternativas descartadas:** un solo backoff para los dos: si se pusiera a 1 al salir cualquier
operación, con la cuota de Claude agotada cada vuelta lo pondría a 1 antes de llegar a la sesión, y
la espera de la cuota no crecería nunca; si no se pusiera a 1, un fallo de red de hace horas haría
esperar 10 min al siguiente.
**Consecuencias:** la espera por cuota crece de vuelta en vuelta; la de infraestructura empieza en
1 min en cada operación que falla, aunque otra de la misma vuelta ya haya esperado.

## ADR-110 · Si falla una orden de sbx, `infra` reinicia el daemon sin esperar y una sola vez por operación, después de soltar su cerrojo compartido

**Contexto:** una orden de sbx puede fallar porque el daemon pide reinicio (especificación §8.6).
Reiniciarlo para los sandboxes de todas las factorías de la máquina. La vuelta tiene el cerrojo
compartido del daemon, y `flock` es de la descripción de fichero abierta, no del proceso (ver
[lock.md](lock.md)): el exclusivo que coge `restartDaemon` abre el fichero otra vez y espera al
compartido de la propia factoría.
**Decisión:** `pause` ([`retry.go`](/software-factory/engine/internal/factory/retry.go)) suelta
primero el compartido. Si el error es `sandbox.ErrUnavailable` y el daemon se ha reiniciado (con el
exclusivo, mirando otra vez si hace falta), repite la operación sin esperar, también con
`--run-once`. Solo la primera vez en cada llamada a `infra`: si la orden vuelve a fallar, espera con
el backoff como cualquier fallo de infraestructura. Antes de repetir vuelve a coger el compartido.
**Alternativas descartadas:** esperar también tras reiniciar: el reinicio es el arreglo, y con
`--run-once` daría `errWouldWait` por algo ya arreglado. Reiniciar cada vez que lo pida: un daemon
que siempre pide reinicio daría un bucle de reinicios sin esperas que para los sandboxes de toda la
máquina. Reiniciar con el compartido cogido: la factoría se bloquea a sí misma.
**Consecuencias:** cualquier código de `factory` que coja el exclusivo del daemon tiene que haber
soltado antes el compartido de la vuelta.

## ADR-111 · `work` y `respond` no tienen costura para las pruebas

**Contexto:** algunas ramas de `Run` y de la vuelta (un `work` que da `errQuota`, la etiqueta que
se quita cuando `work` falla) necesitan que `work` o `respond` fallen, y mientras eran un esbozo no
fallaban nunca.
**Decisión:** son métodos de `factory` sin costura. Lo que se puede provocar con los fakes se prueba
con ellos (un error inyectado en `AddLabel` o en `Cards`); el resto se prueba donde el error sale de
verdad, con el `work` y el `respond` completos.
**Alternativas descartadas:** un campo `work func(...)` en `factory` que las pruebas cambian: sería
un mock parcial del propio objeto, y los únicos fakes de la arquitectura son los de GitHub y sbx.
**Consecuencias:** una prueba de `factory` no cambia ningún método de `factory`: provoca los errores
desde `fakeGitHub`, `fakeSandboxes`, git real o el agente falso.

## ADR-112 · Todo error de `f.boxes` con el issue elegido pasa por `boxErr` dentro de la operación que se pasa a `infra`

**Contexto:** un fallo al usar el sandbox del issue se clasifica en el momento con `Exists`: si sbx
responde es del issue, si no es infraestructura (arquitectura decisión 9). `classify` toma
`sandbox.ErrUnavailable` siempre por infraestructura: es una función pura sobre el error, sin `ctx`
ni el nombre del sandbox, y se usa también antes de elegir el issue. Además `Prepare` falla sin
`ErrUnavailable` en dos casos que no son de sbx (ADR-88).
**Decisión:** la pregunta a `Exists` la hace `boxErr`
([`retry.go`](/software-factory/engine/internal/factory/retry.go)) **dentro** de la operación que
se pasa a `infra`, con **todo** error de `f.boxes`, no solo con `ErrUnavailable`. Si sbx responde,
exista el sandbox o no, la operación devuelve ya el `*failure` «sandbox: <error>», que `infra` no
repite y la vuelta siguiente arregla con `Prepare`; si `Exists` también falla, devuelve el error tal
cual e `infra` espera o reinicia el daemon (ADR-110). Con la parada no pregunta. Hay dos
excepciones, órdenes cuyo error solo se apunta y que van fuera de `infra` y sin `boxErr`: el borrado
del sandbox de la red de seguridad al acabar, en un `defer` (ADR-122), y el `Stop` del sandbox de la
vuelta en curso en `abandon` (ADR-136). La limpieza de sandboxes antes de elegir issue también pasa
por `boxErr` dentro de la operación, pero un `*failure` suyo se apunta y no para nada (ADR-135).
**Alternativas descartadas:** preguntar a `Exists` fuera de `infra`, con lo que devuelve: `infra`
ya habría esperado y repetido con su backoff una orden sobre un sandbox borrado a mano, que no
vuelve nunca. Preguntar en `classify`: dejaría de ser pura y no tiene el nombre del sandbox. Pasar
por `Exists` solo `ErrUnavailable`: quien llama tendría que saber qué errores de `Prepare` lo
llevan y cuáles no.
**Consecuencias:** cada fallo de una orden de sbx cuesta un `sbx ls` más. Un sandbox borrado a mano
durante la vuelta es un fallo del issue y cuenta para `fallos_max`.

## ADR-113 · La línea de una sesión lleva el resultado de especificación §9.3 y los tokens de `usage`, como en bash; el motivo del fallo va aparte

**Contexto:** especificación §9.3 da el orden del `resultado` de la línea de una sesión (`timeout`,
`sin JSON`, el `subtype`, `sin esquema`, `success`) y pide «tokens de todos los modelos», pero no
fija qué resultado lleva una sesión con la cuota agotada, ni qué pasa si claude sale con un código
distinto de 0 y una salida válida; arquitectura §7 pone «rc 1» como motivo del fallo. La salida de
cuota trae `subtype` `success`, `is_error` true y ningún `structured_output`, y `modelUsage` cuenta
también lo que gastan los subagentes y no cuadra con `usage` (ver [agent.md](agent.md)). La
versión en bash saca `resultado` del JSON con el `rc` aparte, y los `tokens` de `usage`; no trata
la cuota.
**Decisión** (del orquestador, porque la especificación no lo fijaba), en
[`session.go`](/software-factory/engine/internal/factory/session.go):
- El `resultado` de la línea es el orden de §9.3 tal cual, sin mirar el código salvo el 124. Una
  sesión con cuota queda en `sin esquema`, con `error` true: la línea de sesión no tiene un
  resultado propio para la cuota, que se ve en la línea de vuelta (`cuota`).
- El motivo del `*failure` de la sesión es `timeout`; si no, con un código distinto de 0, «rc N»
  aunque la salida diga otra cosa; si no, el resultado de la línea. Una sesión con rc 1 y JSON
  válido deja la línea en `success` (y `error` false si `is_error` es false) y el motivo en «rc 1».
- `sin JSON` es la sesión vacía, sin objeto de resultado, no un error de lectura aparte.
- `tokens` son los de `usage`; `modelos` va aparte, modelo a modelo, desde `modelUsage`.

**Alternativas descartadas:** sumar `modelUsage` en `tokens`: los jsonl de bash no tienen esa suma
(el bloque de «Cerrado» se prueba contra ellos) y se perdería `razonamiento`, que solo está en
`usage`. Que el motivo siga a la línea: se perdería el «rc N» que pide arquitectura §7, o la línea
dejaría de decir lo que dio claude. Un resultado `cuota` en la línea de sesión: §9.3 no lo tiene y
las tablas de bash no lo conocen. Pasar a la clasificación el error de lectura de la salida: la
sesión vacía ya dice que no hubo objeto de resultado.
**Consecuencias:** el motivo de la vuelta y el resultado de la línea pueden no coincidir. En las
tablas de «Cerrado», una sesión con cuota sale como `sin esquema`. Un `subtype` con otro tipo, que
queda vacío (ADR-22), cuenta como `sin JSON`.

## ADR-114 · `land` escribe siempre la línea de la sesión y devuelve los commits de la sesión que ha subido también con error

**Contexto:** `land` es el único camino de un commit del sandbox a GitHub y el que escribe la línea
de la sesión (arquitectura decisiones 19 y 30). Arquitectura §6 dice que devuelve los commits
nuevos, pero no qué pasa si falla después de subirlos, si no puede traer la rama del sandbox, o si
tras un push rechazado tampoco puede devolver el sandbox a `before`.
**Decisión** ([`session.go`](/software-factory/engine/internal/factory/session.go)):
- La línea se escribe siempre, salvo con la parada: también si no se ha podido traer la rama
  (sandbox borrado, error de git), con lo que dio la sesión. Si `Append` falla, WARN y se sigue.
- Devuelve los commits de la sesión que ha subido, también con error: falla después de subir si no
  puede devolver el sandbox al HEAD traído en `decidir-fase` y `respuestas-*`. En `fusionar` son
  solo los de la sesión, sin los que llegan con la rama de desarrollo (ADR-149), aunque a
  `origin/issue-N` lleguen también esos.
- Su error es un `*failure` propio (estado de git inválido, historia reescrita, ficheros
  prohibidos, `Humano` o `Cerrar` con commits, push rechazado), infraestructura, la parada o un
  error sin clase. El fallo o la cuota de la sesión no vuelven como error: están en el
  `sessionOutcome`.
- Si un push rechazado no puede devolver el sandbox a `before`, devuelve `errors.Join` de los dos:
  `errors.As` da el motivo del push y `classify`, la clase del reset (la parada y `errWouldWait`
  mandan sobre el fallo).
- Quien llama marca una salida que ha pasado el esquema pero no vale (ADR-42) poniendo en el
  `sessionOutcome` `fail = &failure{reason: resultNoSchema}` y `result = nil` antes de `land`; nunca
  toca la línea.

**Alternativas descartadas:** devolver `nil, err` con error: se perdería que los commits ya están
en GitHub. Devolver el error de `Append`, como hace la línea de vuelta: pararía `land` con los
commits sin subir ni descartar, por una línea que solo sirve para las tablas de «Cerrado». No
escribir la línea si no se puede traer: §9.3 la pide también para las sesiones que fallan.
Devolver solo el error del reset tras el push rechazado: se perdería el motivo. Que quien llama
cambie el resultado de la línea: habría dos sitios que lo deciden.
**Consecuencias:** quien llama mira `s.fail` y `s.quota` después de `land`, aunque `land` dé nil.
Con la parada, la sesión no deja línea, como en bash. Si no se ha podido traer, un `Cerrar` con
commits no sale como `sin esquema`: no se sabe si los tenía.

## ADR-115 · Si `SetColumn` falla, `move` vacía la tarjeta de la vuelta y el intento siguiente la pide a `AddCard`

**Contexto:** la vuelta mueve la tarjeta con el item que leyó al elegir el issue. Si la persona
borra el proyecto durante la vuelta, `boardOp` rehace el tablero con `EnsureBoard`, que crea uno
nuevo sin tarjetas (especificación §6.9): el item leído es del proyecto viejo, `SetColumn` vuelve a
dar `*github.BoardGoneError` y mover a una fase esperaría para siempre. Lo que lee `EnsureBoard` con
retraso no es el problema: no puede borrar una columna a la que ha movido el Engine (ADR-80).
**Decisión:** `move` ([`board.go`](/software-factory/engine/internal/factory/board.go)) vacía
`t.item` cada vez que `SetColumn` falla, y el intento siguiente, ya con el tablero que da
`boardOp`, pide la tarjeta a `AddCard`, que no la duplica si ya está. Todo movimiento de la tarjeta
del issue en la vuelta pasa por `move`.
**Alternativas descartadas:** llamar siempre a `AddCard` antes de `SetColumn`: una mutación más en
cada movimiento para un caso raro. Comparar el id del proyecto del tablero con el de cuando se leyó
el item: no ve un tablero rehecho entre `Cards` y `syncBoard`, y en ese caso esperaría para siempre.
**Consecuencias:** un `SetColumn` que falla por otra cosa cuesta un `AddCard` de más al repetir.
Riesgo conocido, sin medir: si en una misma vuelta hay dos `EnsureBoard` por `BoardGone` con pocos
segundos entre ellos y la segunda lectura no ve aún la opción de `Status` que creó la primera, la
crearía otra vez con otro id y la tarjeta recién movida se quedaría sin columna. Hacen falta dos
borrados seguidos y no está medido que las opciones de un campo tarden en verse.

## ADR-116 · `publish` solo busca el duplicado al repetir: un comentario de la fábrica con el mismo texto normalizado, creado desde el principio de la operación menos 10 s

**Contexto:** todo comentario va dentro de `infra` y se repite hasta que sale (arquitectura §7,
decisión 13). Si GitHub lo crea y la respuesta se pierde, repetir lo duplicaría. GitHub da la fecha
de un comentario en segundos y con su reloj, que no es el de la máquina; un comentario puede repetir
a propósito el texto de uno anterior (el mismo `### Fase` en dos vueltas).
**Decisión** ([`retry.go`](/software-factory/engine/internal/factory/retry.go)):
- El primer intento publica sin mirar. Antes de cada repetición, `published` busca un comentario
  de la fábrica (`comment.IsFactory`) con el mismo texto creado desde el principio de la operación
  adelantado `clockSkew` (10 s).
- Los textos se comparan normalizados: `\r\n` como `\n` y sin espacios ni saltos al final, por si
  GitHub los guarda así.
- `clockSkew` es menor que `readDelay` (ADR-106): un comentario igual de una vuelta anterior queda
  siempre fuera.

**Alternativas descartadas:** comparar con la fecha truncada a segundos y sin margen: duplica si el
reloj de la máquina va por delante del de GitHub. Mirar si el último comentario de la fábrica es
igual: se tragaría un comentario repetido a propósito. Leer los comentarios antes del primer
intento y buscar después uno nuevo: una lectura más por cada comentario, para un caso raro. Comparar
el texto exacto: si GitHub cambia los finales de línea o recorta el final, no reconocería el suyo y
lo duplicaría.
**Consecuencias:** el retraso de las lecturas no molesta, porque `infra` espera al menos 1 min antes
de repetir. Puede duplicar si el reloj de la máquina va más de unos 10 s por delante del de GitHub.
No está comprobado contra GitHub qué hace con los finales de línea y los blancos del final: la
normalización cubre lo que se supone, no lo medido. Si se sube `clockSkew` o se baja `readDelay`,
`clockSkew` tiene que seguir siendo menor.

## ADR-117 · Lo subido a `issue-N` se toma de lo que dice el push, no de `origin/issue-N` del clon: tras un push desde el host se trae el clon y la marca de la ronda `dudas` usa el HEAD que da `land`

**Contexto:** si la respuesta de un `git push` se pierde, el push ha llegado a GitHub pero git no
mueve `origin/issue-N` en el clon del Engine. `infra` lo repite, el reintento ve la rama ya subida y
no sube nada, y `origin/issue-N` sigue viejo hasta el siguiente `Fetch`. Del clon salen la carpeta
del issue y el sandbox (`Prepare` parte de `refs/remotes/origin/issue-N`). Hay dos push que se hacen
desde el host antes de preparar el sandbox: el del paso 7, que crea `issue-N` desde `origin/<rama>`
si no existe (especificación §6.2), y el del merge sin conflictos de la rama de desarrollo del
paso 8. La ronda `dudas` lleva en su marca el SHA de `issue-N` ya subido (especificación §6.6).
**Decisión:**
- Todo push a `issue-N` hecho desde el host va seguido de un `Fetch`, dentro de `infra`, antes de
  leer el clon o preparar el sandbox:
  - el paso 7 es `BranchExists` → `Push` (si falta) → `Fetch`
    ([`turn.go`](/software-factory/engine/internal/factory/turn.go), `ensureIssueBranch`), con un
    solo `Fetch` y después del push; `origin/<rama>` ya está traída por el `Fetch` del paso 2;
  - el merge en el host (`mergeOnHost` en
    [`devbranch.go`](/software-factory/engine/internal/factory/devbranch.go)) hace `Fetch` después
    del push de `issue-N`.
- La marca de la ronda `dudas` lleva el HEAD que sale de los commits que devuelve `land` (o el de
  antes de la sesión si no hay ninguno), nunca `origin/issue-N` del clon. La de `cerrar` lleva el
  SHA que ha pasado la red de seguridad, leído de `origin/issue-N` justo después de un `Fetch`
  (ADR-123).

**Alternativas descartadas:** `Fetch` antes de crear la rama: tras el push haría
falta un segundo `Fetch` o la carpeta y el sandbox verían un `origin/issue-N` viejo o inexistente.
Confiar en que el push mueve la ref de seguimiento: lo hace cuando la respuesta llega, pero con la
respuesta perdida el sandbox saldría de antes del merge y el push de `decidir-fase` acabaría en
«push rechazado». Leer la marca de `origin/issue-N` del clon: con la respuesta del push perdida
llevaría un SHA de antes de los commits de `decidir-fase`.
**Consecuencias:** un `Fetch` más en cada merge en el host. Si alguien crea `issue-N` con otra
historia entre `BranchExists` y `Push`, el push da un error que envuelve `git.ErrRejected`, sin
clase, que es un fallo de la vuelta; la vuelta siguiente ve la rama y sigue. Un push nuevo desde el
host a `issue-N` necesita su `Fetch` detrás.

## ADR-118 · El commit vacío `[<Fase>] sin commits` solo se hace tras una sesión de fase que ha ido bien

**Contexto:** tras la sesión del agente de fase, lo que deja sin commit va a `[<Fase>] restos sin
commit` y, si no ha dejado ningún commit, se hace uno vacío para que `decidir-fase` vea que la fase
ha pasado sin cambios (especificación §6.2, paso 11). Con un fallo o con la cuota los commits se
suben igual, sin informe (especificación §6.9).
**Decisión** (de la persona): el commit vacío solo va si la sesión ha ido bien; tras un fallo
(timeout, rc, sin JSON, sin esquema) o con la cuota agotada, `commitLeftovers`
([`turn.go`](/software-factory/engine/internal/factory/turn.go)) no lo hace. Los restos sin commit
se guardan en todos los casos. Está en especificación §6.2 paso 11 y §6.9.
**Alternativas descartadas:** hacerlo siempre que no haya commits: `decidir-fase` podría leer el
commit vacío de una sesión que no llegó a trabajar como «la fase no tenía nada que hacer» y pasar a
otra fase, y cada vuelta sin cuota añadiría un commit vacío a `issue-N`.
**Consecuencias:** una sesión fallida sin commits no deja rastro en `issue-N`: solo queda en la
telemetría y en el log.

## ADR-119 · En `fusionar`, «resuelto» lo decide `mergeInBox` con git después de `land`; `land` conserva su firma y lo propio de `fusionar` va por `turnCtx`

**Contexto:** tras `fusionar` hay que saber si el conflicto está resuelto, y manda git, no la
salida del agente (especificación §4.6, §6.2 paso 8). Arquitectura §6 pone esa decisión dentro de
`land` («es donde se conoce lo traído»), pero `land` es común a todos los agentes, y lo que solo
usa `fusionar` (el commit de la rama de desarrollo, `devSHA`, y los ficheros con bloques de un
merge descartado, que lista la ronda `conflictos`) tendría que entrar y salir por algún sitio.
Además, el HEAD del que parte `decidir-fase` cambia si `fusionar` ha preparado el sandbox y ha
subido algo.
**Decisión** ([`devbranch.go`](/software-factory/engine/internal/factory/devbranch.go),
[`session.go`](/software-factory/engine/internal/factory/session.go)):
- `land` mantiene la firma de arquitectura §6. `devSHA` le entra por `turnCtx`, y los ficheros con
  bloques del merge que descarta por `badMerge` le salen por `turnCtx.blocks`, que solo escribe
  `land`.
- «Resuelto» lo decide `mergeInBox` después de `land`: no quedaba `MERGE_HEAD` y `devSHA` está
  dentro de lo subido. No hace falta saber `badMerge`: con el merge descartado, lo subido no
  contiene `devSHA`.
- Si git contradice a `fusionar`, va un WARN al log y el «por qué» de «conflicto sin resolver» en
  el informe es lo que ha visto git (merge a medias, bloques en tales ficheros), no el `motivo`
  del agente, que cree haberlo resuelto.
- Los HEAD de la vuelta viajan como valores: `bringDevBranch` devuelve el HEAD en que deja el
  sandbox (lo subido según el push, ADR-117), o `""` si no lo ha preparado, y solo entonces `work`
  llama a `prepareBox`.

**Alternativas descartadas:** decidir «resuelto» en `land`, como pone aún arquitectura §6: `land`
tendría que devolver algo que solo usa `fusionar`. Devolver los ficheros con bloques en un tercer
valor o en un struct de `land`: cambiaría arquitectura §6 y cargaría a `decidePhase`, `runPhase` y
`respond` con un valor que no usan. Guardar el HEAD del sandbox en un campo de `turnCtx`: caduca en
cuanto `decidePhase` sube algo, el mismo riesgo que evita ADR-117.
**Consecuencias:** arquitectura §6 (`bringDevBranch` con conflicto) aún dice que «resuelto» lo
decide `land`; manda el código. `turnCtx` es por vuelta, así que `devSHA` y `blocks` no pasan a la
siguiente.

## ADR-120 · Los bloques de conflicto (y en `fusionar`, `forbidden`) miran solo los ficheros que no llegan tal cual de la rama de desarrollo

**Contexto:** lo que trae `fusionar` cambia, desde el HEAD de antes de la sesión, todos los
ficheros que llegan con el merge además de los que toca él. Entre los que llegan puede haber un
cambio de la persona en `.claude/skills/do-proyecto/`, que está permitido (especificación §4.7), o
un fichero con un bloque de conflicto a propósito (un ejemplo en la documentación). Especificación
§4.6 pide buscar bloques en «los ficheros que cambia la sesión»; arquitectura §6 dice todo
`ChangedFiles(before, traído)`. Con «Ya está resuelto» de la ronda `conflictos` pasa lo mismo: el
merge de la persona trae esos ficheros, y especificación §6.7 busca en `ChangedFiles(<SHA issue>,
HEAD)`.
**Decisión:** `ownFiles` ([`session.go`](/software-factory/engine/internal/factory/session.go))
se queda con los ficheros de la lista que tampoco están como en el commit de la rama de desarrollo:
esos son los que no llegan tal cual con el merge. Lo usan los dos sitios:
- `checkMerge`, en `fusionar`: solo a ellos se les aplica `forbidden` y solo en ellos se buscan
  bloques para `badMerge` (si `devSHA` ya está dentro de lo traído);
- `checkConflict` ([`conflict.go`](/software-factory/engine/internal/factory/conflict.go)), con
  `m.DevSHA` de la marca, si ya está dentro de `issue-N`.

**Alternativas descartadas:** mirar todo `ChangedFiles(before, traído)` o `ChangedFiles(<SHA issue>,
HEAD)`, como ponen arquitectura §6 y especificación §6.7: un fichero con un bloque a propósito en la
rama de desarrollo haría descartar todos los merges y no dejaría recoger nunca la respuesta a la
ronda `conflictos`, y un cambio de la persona en `do-proyecto` contaría como prohibido. No se pierde
nada al estrechar: un fichero con un conflicto sin resolver nunca está como en el commit de la rama
de desarrollo.
**Consecuencias:** manda el código sobre lo que dicen arquitectura §6 y especificación §6.7. Los
bloques solo se quitan así si el commit de la rama de desarrollo está dentro: un commit con marcas
que no es un merge (un squash a mano) se sube en `fusionar` y queda como «no resuelto», y en la
ronda `conflictos` sin el merge se buscan en todos los ficheros cambiados desde la ronda.

## ADR-121 · En la entrada `desarrollo` de `fusionar`, `feat(#M):` vale con o sin espacio, y un issue M que GitHub no da se salta

**Contexto:** la entrada `desarrollo` lleva los issues `feat(#M)` que trae la rama de desarrollo
(especificación §4.5). Los commits que deja `do-git-issue-close` van sin espacio tras los dos
puntos (`feat(#37):Vuelta…`). M puede ser un issue borrado o transferido, o un número que no es un
issue, y GitHub da entonces un `*github.PermanentError`.
**Decisión** (`featIssue` y `devIssue` en
[`devbranch.go`](/software-factory/engine/internal/factory/devbranch.go)): el asunto se reconoce
con o sin espacio tras `feat(#M):`. Un M que GitHub no da se salta con un WARN en el log; los demás
errores siguen la clase de siempre.
**Alternativas descartadas:** exigir `feat(#M): ` con espacio: se perderían los issues de los
cierres de la persona. Tratar el `*github.PermanentError` como algo del issue (un fallo de la
vuelta): no es el issue de la vuelta, y cada vuelta que trajera ese commit fallaría.
**Consecuencias:** a `fusionar` le puede faltar el contexto de un issue que ya no existe.

## ADR-122 · El sandbox de la red de seguridad lo borra un `defer` fuera de `infra` y sin `boxErr`; si se queda, lo borra la siguiente red de esa rama

**Contexto:** el sandbox de la red de seguridad se borra siempre al acabar (especificación §8.7),
también si la preparación falla, si la orden falla o si llega la parada. Todo error de `f.boxes`
con el issue elegido va por `boxErr` dentro de `infra` (ADR-112), pero con la parada no se puede
esperar, y un error que solo se va a apuntar no necesita clase.
**Decisión:** `safetyNet` ([`finish.go`](/software-factory/engine/internal/factory/finish.go))
registra, antes de preparar el sandbox, un `defer` que lo borra con `context.WithoutCancel`, fuera
de `infra` y sin `boxErr`. Si falla, solo se apunta un WARN. La preparación de la red mira antes
con `Exists` si queda uno con ese nombre y lo borra (este sí, por `boxErr` dentro de `infra`).
Es el mismo razonamiento que la etiqueta (ADR-108).
**Alternativas descartadas:** borrarlo dentro de `infra`: con la parada el `ctx` no deja esperar, y
sin ella una red que acaba con sbx caído esperaría solo para borrar algo que no sirve. Borrarlo solo
al final, sin `defer`: se quedaría con la parada y con cada salida con error. Pasar el error por
`boxErr`: clasificaría un error que solo se apunta.
**Consecuencias:** es una excepción a ADR-112, como el `Stop` de `abandon` (ADR-136). Un sandbox
de red que no se ha podido borrar (sbx caído) se queda hasta la siguiente red de la misma rama: la de la rama de desarrollo, en el
siguiente cierre; la de un issue que no vuelve a Terminado, hasta la limpieza del arranque
(especificación §6.1); la limpieza de cada vuelta solo mira los sandboxes de issues. Con
`--run-once` o con la parada durante una espera de `infra`, `pause` ya ha soltado el cerrojo
compartido del daemon (ADR-110) y ese `Remove` lanza sbx sin él: como mucho falla y deja el WARN.

## ADR-123 · La red de seguridad de Terminado verifica `origin/issue-N` justo después de un `Fetch`, y la Verificación y la marca de `cerrar` llevan ese SHA

**Contexto:** al llegar a Terminado, `land` acaba de subir `issue-N` desde el host, y con la
respuesta del push perdida `origin/issue-N` del clon se queda viejo (ADR-117). El sandbox de la red
sale de una ref del clon, y la ronda `cerrar` propone fusionar un SHA concreto (especificación §6.4
y §6.6).
**Decisión:** `terminated` ([`finish.go`](/software-factory/engine/internal/factory/finish.go))
hace `fetchOrigin`, lee el SHA de `refs/remotes/origin/issue-N` y pasa esa misma ref a la red, sin
otro `Fetch` en medio. La Verificación y la marca de la ronda `cerrar` llevan ese SHA, y los commits
y el diff de la ronda se sacan de él.
**Alternativas descartadas:** verificar el HEAD que devuelve `land` (`pushed`): `Prepare` parte de
una ref del clon, y la especificación dice `origin/issue-N`. Preparar la red sin `Fetch`: con la
respuesta perdida verificaría y propondría un SHA de antes de los commits de `decidir-fase`.
**Consecuencias:** si la persona sube a `issue-N` durante la vuelta, se verifican y se proponen
para cerrar commits que `decidir-fase` no ha visto. Es coherente, porque lo que se propone es
justo lo verificado, y la validez de `cerrar` (el SHA o un descendiente) se cumple igual. La red
sobre la rama de desarrollo con el squash local (`refs/heads/<rama>`) no necesita `Fetch`: esa ref
no viene de GitHub.

## ADR-124 · En la vuelta de respuesta, si existe `issue-N` lo dice GitHub antes del `Fetch`; sin ella no hay carpeta y la ronda no se recoge, salvo `fallos`, que mira `origin/<rama>`

**Contexto:** la vuelta de respuesta no crea `issue-N`: si no existe, la ronda no cuadra
(especificación §6.3). Arquitectura §6 pone `Fetch`, la carpeta del issue y `readRound`, pero la
carpeta se lee de `origin/issue-N` y falla sin ella. Hace falta saber si la rama existe sin que un
fallo del clon pase por «no existe»: eso acabaría en «Respuesta no recogida» y en Humano.
**Decisión** ([`respond.go`](/software-factory/engine/internal/factory/respond.go)):
- Se pregunta a GitHub con `BranchExists` dentro de `infra`, y **antes** de `fetchOrigin`, como el
  paso 7 (`BranchExists` → `Push` → `Fetch`, ADR-117). Así el clon tiene siempre la rama que GitHub
  ha dicho que existe, aunque alguien la cree entre las dos llamadas.
- Sin `issue-N` se salta solo la carpeta. El resto va en el orden de especificación §6.3.
- Sin `issue-N`, `head` es `""` y el motivo es «`issue-<N>` ya no parte de <sha>, el commit de la
  ronda», en `dudas`, `cerrar` y `conflictos`. En `fallos`, `head` es `origin/<rama>`, sobre la que se
  abre esa ronda sin rama (especificación §6.6), y vale la regla «el SHA o un descendiente».

**Alternativas descartadas:**
- Tomar un error de `RevParse` del clon por «no existe»: un clon roto o `ErrLimit` acabarían en
  «Respuesta no recogida».
- `RemoteSHA`: da el SHA del remoto, no el del clon traído, que es el que se compara con la marca.
- `Fetch` antes de `BranchExists`: si alguien crea la rama entre los dos, la carpeta se busca en una
  `origin/issue-N` que el clon no tiene y la vuelta acaba en `fallo`, que cuenta para `fallos_max`.
- Buscar la carpeta justo antes del agente: se aparta del orden de especificación §6.3 y de
  arquitectura §6.

**Consecuencias:** queda la carrera al revés: si se borra `issue-N` entre `BranchExists` y el `Fetch`
(que lleva `--prune`), la carpeta falla y la vuelta acaba en `fallo`. Solo la borran la persona o el
cierre del propio issue. Una ronda `fallos` sin `issue-N` llega sin carpeta: quien la aplique y la
necesite la saca de otro sitio. El fallo de varias carpetas de planes con una ronda `fallos` se trata
en ADR-155.

## ADR-125 · Un commit de ronda que el clon no tiene no desciende: se mira con `HasCommit` antes de `IsAncestor`, que sigue dando error con un rev que no existe

**Contexto:** las rondas `cerrar` y `fallos` valen si `issue-N` está en el SHA de la marca o en un
descendiente. Si la persona ha reescrito `issue-N` y el clon es nuevo (se ha vuelto a clonar), el
SHA de la marca no está en el clon, y `git merge-base --is-ancestor` sale con 128, no con 1. Sería
un error del issue, no un «no»: la vuelta acabaría en `fallo` y contaría para la ronda `fallos` en
vez de dar «Respuesta no recogida».
**Decisión:**
- `git.Repo.HasCommit` (`rev-parse --verify --quiet <sha>^{commit}`, con el 1 como «no»).
- En la vuelta de respuesta se llama antes de `IsAncestor`. Tras el `Fetch`, un commit que el clon
  no tiene no está en la historia de ninguna rama de origin, así que no desciende y el motivo es
  «ya no parte de». Los demás errores de git siguen siendo errores.
- `descends` solo se calcula donde lo usa `roundProblem`: en `cerrar` y `fallos` con un HEAD
  distinto del de la marca. En `dudas` (que exige el mismo SHA) no se lanza ninguna de las dos
  órdenes.

**Alternativas descartadas:** que `IsAncestor` dé false con un rev que no existe: taparía errores,
como un nombre de ref mal escrito, en `land`, en la comprobación del merge y en la de `conflictos`.
Calcular `descends` siempre: en `dudas` el 128 saldría sin hacer falta.
**Consecuencias:** la interfaz `git.Repo` tiene 24 métodos, a uno del tope de 25 de
`interfacebloat` para las interfaces de borde (ADR-03). Todo `IsAncestor` nuevo sobre un SHA que
viene de un comentario (el de una marca, como `m.SHA` o `m.DevSHA` en `conflictos`) va detrás de
`HasCommit`.

## ADR-126 · Si la vuelta de respuesta falla después de subir o de publicar, no se sigue ni se compensa: la vuelta siguiente no recoge la ronda

**Contexto:** `land` puede subir los commits de `respuestas-*` y fallar después (por ejemplo, al
devolver el sandbox al HEAD traído tras el push, ADR-114), o llegar la parada entre el push y el
comentario. Con `Pendiente`, también puede publicarse el comentario y fallar el movimiento.
**Decisión:** como en `decidePhase` y `runPhase`: si la sesión o `land` dan error, no se publica ni
se mueve nada, aunque haya commits subidos, y el error sube. Si falla el movimiento después de
publicar, el error sube igual.
**Alternativas descartadas:** publicar y mover igualmente con los commits que devuelve `land`:
sería distinto del resto del paquete, que con error no escribe nada más en GitHub.
**Consecuencias:** en `dudas`, con commits subidos, la vuelta siguiente da «Respuesta no recogida:
`issue-N` ha cambiado desde la ronda» y el issue va a Humano. Con `Pendiente` publicado y el
movimiento fallido, el issue se queda en Respondido con su sandbox, y la vuelta siguiente da «la
última ronda ya se aplicó» y lo lleva a Humano en vez de a Pendiente. En los dos casos la persona lo
mueve a mano. Lo mismo pasa con la parada entre el push y el comentario en `work`.

## ADR-127 · Con Cerrar, el sandbox de la respuesta lo borran el cierre y el descarte en su sitio del orden, no `answer`

**Contexto:** el sandbox de una vuelta de respuesta solo se queda con `Pendiente`; con `Cerrar` se
borra siempre (especificación §8.8). `answer` lo borraba al acabar, después de aplicar la respuesta.
Pero el cierre y el descarte tienen su propio orden, con el sandbox borrado antes de pasar a Hecho y
el issue cerrado lo último (especificación §6.5, decisión 46), y la red del cierre que falla, la
ronda `conflictos` al cerrar y la ronda `fallos` de la fusión que no cuadra también acaban la vuelta.
**Decisión** ([`respond.go`](/software-factory/engine/internal/factory/respond.go),
[`finish.go`](/software-factory/engine/internal/factory/finish.go)): con `Cerrar` y con el descarte,
`answer` no borra el sandbox si no hay error. Lo borra cada salida en su sitio: `closeOut` antes de
Hecho y de `Close`, `closeNetFailed` después de mover a Pendiente, y `openRound` después de mover a
Humano. Con error lo sigue borrando `dropBox`. `answer` solo borra con `Humano`.
**Alternativas descartadas:** borrarlo en `answer` después de `closeIssue` o `discard`: ese `Remove`
iría después de cerrar el issue, que dejaría de ser lo último, y una caída entre los dos dejaría el
issue cerrado con su sandbox, sin cierre cortado que lo termine. Borrarlo dos veces (en su
sitio y otra vez en `answer`) contando con que `Remove` de un sandbox que ya no existe no falla: un
efecto más después de `Close` y una llamada a sbx sin motivo.
**Consecuencias:** toda salida nueva sin error de `closeIssue` o `discard` borra el sandbox ella
misma, en su sitio del orden. Si `closeOut` se corta antes de borrarlo, lo borra el cierre cortado
de la vuelta siguiente.

## ADR-128 · El cierre solo empieza otro intento con alguien que ha subido antes (`ErrRejected` o `errDevMoved`) y con el clon ya limpio

**Contexto:** el cierre hace hasta tres intentos si GitHub rechaza un push porque alguien ha subido
antes, a `issue-N` en el paso 1 o a la rama de desarrollo en el paso 4 (especificación §6.5). El
push a `issue-N` va por `pushIssue` (con el merge en el host, `mergeOnHost`), que convierte el
rechazo en el `*failure` «push rechazado». Cada intento parte del clon en la rama de desarrollo igual
que `origin/<rama>`: si el anterior lo deja con el squash o con HEAD separado, el siguiente fusiona
sobre lo que no es. Además, el `Fetch` de después del push del merge (ADR-117) puede traer commits
que otro ha subido a la rama de desarrollo mientras tanto: el clon queda con una rama de desarrollo
que `issue-N` no tiene dentro, y la comprobación del paso 5, ya con la fusión subida, no cuadraría.
**Decisión** ([`finish.go`](/software-factory/engine/internal/factory/finish.go),
[`session.go`](/software-factory/engine/internal/factory/session.go)):
- Solo pide otro intento un error que envuelve `git.ErrRejected` o `errDevMoved` (`closeRaced`).
  Todo lo demás acaba el cierre, también `*git.PushRefusedError`.
- `pushIssue` sigue sin reintentar, pero su `*failure` «push rechazado» envuelve además
  `git.ErrRejected`, para que el cierre lo reconozca sin duplicar el merge en el host. El push de la
  rama de desarrollo va por `pushBranch`, el mismo push dentro de `infra` (mira antes `RemoteSHA`)
  sin la conversión a `*failure`: el rechazo llega tal cual.
- Tras el merge en el host, el cierre mira que `origin/<rama>` está dentro de `origin/issue-N`; si
  no, es `errDevMoved`, otro intento. No envuelve `ErrRejected`: no es un push rechazado.
- La limpieza de un intento fallido (deshacer el squash, el `SwitchDev` del merge en el host) se une
  al error con `joinCleanup`. Si la limpieza falla, el error deja de envolver `ErrRejected` y
  `errDevMoved` (no hay otro intento), y es un `*failure` con el motivo corto de la causa («push
  rechazado» o el de su `*failure`); los textos de los dos errores van solo en el mensaje.
- Tras tres intentos, el `*failure` «push rechazado 3 veces» envuelve el último error.

**Alternativas descartadas:**
- Reintentar con `errors.Join(causa, limpieza)`: `errors.Is` sigue viendo `ErrRejected` y el
  intento siguiente partiría de un clon a medio deshacer.
- Quedarse con el texto de la causa sin tipo (`errors.New(causa.Error())`): no se reintenta, pero se
  pierde el `*failure` y el motivo de la línea `fallo` es el texto entero, de varias líneas.
  `errorlint` no deja `%v` con un error.
- Un merge en el host propio del cierre que devuelva el rechazo sin convertir: duplica `mergeOnHost`.
- No mirar la rama de desarrollo tras el merge: la carrera acaba en una ronda `fallos` falsa con la
  fusión ya subida. Envolver `ErrRejected` en `errDevMoved`: no es un rechazo de GitHub.

**Consecuencias:** `closeRaced` solo se usa en el cierre: `land` y el paso 8 siguen sin reintentar
un rechazo (especificación §4.7 caso 5, decisión 45), aunque su error envuelva ahora
`git.ErrRejected`. En el paso 8, un push rechazado cuyo `SwitchDev` también falla sigue siendo el
`*failure` «push rechazado». Un intento con `errDevMoved` cuenta en los tres, y si es el último el
motivo sale «push rechazado 3 veces», que no es exacto; la especificación solo habla de push
rechazados, y está por decidir si se cambia el texto.

## ADR-129 · Un cierre cortado tras el push se reconoce por un `feat(#N)` posterior a la ronda, o por la rama de desarrollo, igual que `issue-N`; el SHA comprobado sale de esa comprobación y, si no cuadra, `issue-N` se conserva

**Contexto:** la vuelta de respuesta termina sin agente un cierre que se cortó después de subir la
fusión (especificación §6.3 paso 1, decisión 35). Para verlo hay que saber que la fusión ya está en
la rama de desarrollo y que es la de `issue-N`. Mientras el issue espera a la persona (sobre todo
con rondas `fallos` encima, ADR-131) la rama de desarrollo puede avanzar con commits de otros. Y
`issue-N` solo se borra si sigue en el SHA comprobado en el paso 5 (especificación §6.5), que no
está guardado en ningún sitio: «Cerrado» solo lleva SHA cortos y no se puede publicar otra vez.
**Decisión** (`pushedClose` y `closeCommits` en
[`respond.go`](/software-factory/engine/internal/factory/respond.go), `finishClose` en
[`finish.go`](/software-factory/engine/internal/factory/finish.go)):
- Hay corte si en `Log(<SHA de la ronda>..origin/<rama>)` (con `HasCommit` antes, ADR-125) hay un
  `feat(#N)` y `origin/issue-N` es igual, sin contar la copia de la telemetría, **a cualquiera de
  esos `feat(#N)`** (del más nuevo al más viejo) **o a `origin/<rama>`**. Lo primero ve la fusión
  aunque la rama de desarrollo haya avanzado; lo segundo, aunque la persona haya llevado a la rama
  de desarrollo lo que subió a `issue-N` después del squash.
- El SHA comprobado es el de `origin/issue-N` leído en esa comprobación, también tras «Cerrado». Si
  no cuadra es `""`, e `issue-N` se conserva con un WARN en el log.
- `finishClose` recibe la fusión que anuncia «Cerrado» (la que cuadra, o el `feat(#N)` más nuevo si
  lo que cuadra es `origin/<rama>`), o `""` si ya está publicado: entonces empieza en el borrado de
  `issue-N`.
- Con el squash vacío en `closeIssue`, `pushedClose` ya es la comprobación del paso 5: no se repite
  la de después del push.

**Alternativas descartadas:**
- Comparar `origin/<rama>` entera con `issue-N`: un commit de otro en la rama de desarrollo tapaba
  el corte, y «Reintentar» mandaba a `work` un issue ya fusionado.
- Mirar solo el `feat(#N)` más nuevo: un `feat(#N)` hecho a mano después del squash tapaba el corte.
- Mirar solo los `feat(#N)`: no vería el caso de la persona que arregla la rama de desarrollo
  dejándola igual que `issue-N` (ADR-130).
- No borrar nunca `issue-N` al terminar un cierre cortado: quedaría en GitHub una rama ya fusionada
  en cada corte. Sacar el SHA del texto de «Cerrado»: solo lleva SHA cortos, y lo publicado no es
  una marca que se pueda comprobar. Borrarla sin comprobar: podría borrar commits que alguien subió
  después.

**Consecuencias:** si la persona cambia `issue-N` después del squash y no lleva el cambio a la rama
de desarrollo, no hay corte: la fusión subida ya no es la de `issue-N`, y «Reintentar» lleva el
issue a Pendiente. Tampoco lo hay si la persona borra `issue-N` antes de «Cerrado»: no hay con qué
comprobar. Si alguien sube a `issue-N` entre el corte y la vuelta siguiente, la rama se conserva y
«Cerrado», si ya estaba publicado, no lo dice: solo queda en el log.

## ADR-130 · La fusión subida cuadra si está en la historia de `origin/<rama>` y es igual que `issue-N`; si no, se abre la ronda `fallos` y la vuelta acaba en `bien`

**Contexto:** tras subir la fusión, el cierre la comprueba (especificación §6.5 paso 5) después de
un `Fetch` (ADR-117), que puede traer commits que otro ha subido a la rama de desarrollo justo
después. Si no cuadra, la fusión ya está en GitHub y se abre al momento la variante de la ronda
`fallos` (arquitectura §12). Una ronda `fallos` encima de una fusión que sí es la de `issue-N` es un
corte que la vuelta de respuesta termina con cualquier respuesta (ADR-129, ADR-131), y esa ronda
promete otra cosa: «Cerrarlo sin fusionar» y «Reintentar». Además, la línea final la escribe
`recordTurn`: con un `*failure` escribe `fallo` y, con `fallos_max` seguidos, abre la ronda `fallos`
(ADR-132).
**Decisión** (`checkClose` en [`finish.go`](/software-factory/engine/internal/factory/finish.go)):
- La fusión cuadra si el squash está en la historia de `origin/<rama>` (`contains`: `HasCommit`
  antes de `IsAncestor`, ADR-125) y `ChangedFiles(squash, origin/issue-N)` solo tiene la copia de la
  telemetría, aunque la rama de desarrollo haya avanzado. Es el mismo criterio que reconoce el corte
  (ADR-129).
- La variante solo se abre si el squash ya no está en `origin/<rama>` (alguien la ha reescrito) o si
  `issue-N` ha cambiado. Se abre con `openRound`, con la marca en el SHA de `origin/issue-N` leído
  en la comprobación, y `checkClose` devuelve nil: la vuelta acaba en `bien`. No se deshace ni se
  cierra nada.

**Alternativas descartadas:**
- Pedir `HEAD` = `origin/<rama>` y comparar `origin/<rama>` con `issue-N`: un commit de otro subido
  justo después abría la ronda con la fusión bien, y la respuesta de la persona no servía de nada.
- Cambiar el texto de la ronda para decir que cualquier respuesta termina el cierre: la ronda se
  seguiría abriendo sin motivo.
- Respetar «Cerrarlo sin fusionar» antes de reanudar el corte cuando la última ronda es `fallos`:
  choca con que las rondas `fallos` no tapan un corte (ADR-131).
- Acabar en `fallo`: contaría para `fallos_max`, y con los fallos de antes `recordTurn` abriría una
  segunda ronda `fallos` encima de la que se acaba de abrir.

**Consecuencias:** `bien` no solo no cuenta: **pone a cero** la cuenta de fallos de antes, como la
vuelta de «Reintentar». La ronda deja el issue en Humano hasta que la persona responde. Queda un
caso en que la respuesta no cuenta: si la ronda se abrió porque `issue-N` cambió y la persona deja
después `issue-N` igual que la fusión, o lleva el cambio a la rama de desarrollo, la vuelta
siguiente termina el cierre como «Cerrado» marque lo que marque, también «Cerrarlo sin fusionar»,
porque la fusión ya está hecha. La plantilla lo avisa en ese caso. Con la rama de desarrollo
reescrita sin el squash no pasa: no hay `feat(#N)` y la respuesta se respeta.

## ADR-131 · Las rondas `fallos` no tapan un cierre o descarte cortado, salvo que la telemetría diga que ese cierre terminó y el issue se ha reabierto

**Contexto:** un cierre o descarte cortado (ya hay «Cerrado», «Cerrado sin fusionar» o la fusión
subida) lo termina la vuelta de respuesta siguiente, mirando lo que hay después de la última ronda
(especificación §6.3 paso 1). Si esas vueltas siguen fallando, `recordTurn` abre una ronda `fallos`
encima, que pasa a ser la última: el corte deja de verse y «Reintentar» manda a `work` un issue ya
fusionado o descartado. Pero mirar más atrás de la última ronda hace que un «Cerrado» viejo cuente
también en un issue que se cerró del todo y la persona ha reabierto.
**Decisión** (`readRound`, `scanRounds`, `resumeCut` y `closedLater` en
[`respond.go`](/software-factory/engine/internal/factory/respond.go)):
- La ronda `fallos` se sigue abriendo encima del corte, para avisar a la persona.
- Si la última ronda es `fallos`, el corte se mira desde la última ronda que no es `fallos` o, si no
  hay otra, desde la primera `fallos` (el descarte desde la única ronda `fallos`), con todo lo
  publicado después contado hasta el final. Cualquier vuelta de respuesta, también la de
  «Reintentar», empieza por terminarlo y no llega a `applyFailures`.
- Un «Cerrado» o «Cerrado sin fusionar» no es un corte si la telemetría tiene después una vuelta
  `respuesta` acabada en `bien` (`closedLater`, sobre la fecha en GitHub del último de esos
  comentarios, con el margen `clockSkew` hacia atrás para la línea de la propia vuelta del cierre).
  Toda vuelta de respuesta sobre un corte empieza por terminarlo y, si no puede, falla: una `bien`
  posterior es la del cierre que llegó hasta `Close`, que va lo último. Se mira antes que la fusión
  subida, porque el `feat(#N)` de ese cierre también es posterior a su ronda `cerrar`.

**Alternativas descartadas:**
- No abrir la ronda `fallos` encima de un corte: el issue seguiría fallando sin avisar a nadie.
- Mirar solo la última ronda, como antes: «Reintentar» llevaba a Pendiente un issue ya fusionado o
  descartado.
- Mirar más atrás sin `closedLater`: un issue reabierto se volvía a cerrar en cuanto la persona lo
  movía a Respondido.

**Consecuencias:**
- Un issue reabierto que la persona pasa de Hecho a Respondido sin ronda nueva da «Respuesta no
  recogida: la última ronda ya se aplicó», en vez de volver a cerrarse.
- `closedLater` no lo ve todo:
  - si la telemetría no recoge el final del cierre (lo terminó la limpieza, hubo una caída entre
    `Close` y la línea final, el corte se cerró a mano o la telemetría se perdió), un issue
    reabierto se vuelve a cerrar una vez, y esa vuelta deja su `bien`;
  - una vuelta de respuesta que acaba en `bien` sin haber visto el corte lo tapa para siempre: una
    ronda con la marca rota por la persona encima, o una ronda nueva que abre `work` sobre el corte;
  - supone el reloj de la máquina a menos de `clockSkew` del de GitHub y `readDelay` entre vueltas.
- No lo ven las vueltas que no son de respuesta: una vuelta normal sobre un corte (la persona mueve
  la tarjeta a Pendiente a mano) va a `work`, y la limpieza (`closeCut`, ADR-107) vuelve a cerrar un
  issue reabierto que la persona deja en Hecho. Verlo en `work` costaría una lectura más de
  comentarios en cada vuelta normal y un paso más en especificación §6.2, y no se ha hecho.

## ADR-132 · La ronda `fallos` de `fallos_max` la abre `recordTurn` después de la línea `fallo`; si no se puede abrir, ERROR y nil, y su marca sale de `RemoteSHA`

**Contexto:** los fallos se cuentan con la telemetría (especificación §6.9), así que la ronda se
decide con la línea de la vuelta ya escrita. Abrirla puede fallar (un 422 al publicar, el tablero) y
la vuelta ya ha terminado. Su marca lleva el SHA de `issue-N` (especificación §6.6), y la vuelta
puede haber subido desde el host antes de fallar, con la respuesta del push perdida.
**Decisión** (`recordTurn` y `failuresRound` en
[`failures.go`](/software-factory/engine/internal/factory/failures.go)):
- `recordTurn` escribe primero la línea `fallo` y después, si la cuenta llega a `fallos_max`, abre
  la ronda con `openRound`, como todas las demás.
- Si no se puede abrir por algo del issue, lo apunta como ERROR y devuelve nil. Solo suben la parada
  y `errWouldWait`, y `abandon` no escribe `cortada`, porque la línea final ya está.
- La marca lleva `RemoteSHA(issue-N)` y, si no existe (la persona la ha borrado),
  `RemoteSHA(<rama>)`, desde la que la vuelta siguiente la volverá a crear.

**Alternativas descartadas:** devolver el error de abrir la ronda: la vuelta ya tiene su línea final,
y la siguiente vuelta que falle lo vuelve a intentar, porque la cuenta sigue en `fallos_max` o más.
Sacar el SHA del clon: tras un push desde el host con la respuesta perdida, `origin/issue-N` del
clon se queda viejo (ADR-117).
**Consecuencias:** una ronda que no se abre no se apunta en ningún sitio más que en el log; si la
vuelta siguiente va bien, la cuenta vuelve a cero y no se abre. La ronda del tope, en cambio, lee el
SHA del clon: va justo después del `Fetch` del paso 7, sin nada subido en medio.

## ADR-133 · Si una respuesta no se ha aplicado lo dice un campo de la vuelta que pone `respond` y se vacía con el primer efecto en GitHub

**Contexto:** la ronda `fallos` dice «Tus respuestas a <URL> no se han aplicado» si los fallos eran
al aplicar una respuesta a una ronda (arquitectura §12). Es falso si la vuelta ya ha dejado algo de
esa respuesta en GitHub antes de fallar: commits, un comentario, la fusión.
**Decisión** (`turnCtx.roundURL`, en
[`respond.go`](/software-factory/engine/internal/factory/respond.go) y
[`finish.go`](/software-factory/engine/internal/factory/finish.go)): `respond` lo pone con la URL de
toda ronda que vale, de cualquier tipo, después del corte y de `roundProblem`. Se vacía con el primer
efecto de la respuesta en GitHub: todo comentario que la aplica, que va por `publishAnswer` (el de
`respuestas-*`, «Conflicto recogido», «Falta algo en tu conflicto», «Falta algo en tu respuesta»,
«Reintentar», la Verificación del cierre, «Cerrado sin fusionar»), los commits que sube `answer` y
la fusión subida del cierre (también con el squash vacío). Traer la rama de desarrollo a `issue-N` al
cerrar no cuenta: un cierre que falla antes del push sí lleva la frase.
**Alternativas descartadas:** deducir de los comentarios de GitHub si la respuesta ya se había
publicado: es otra lectura, y no ve los commits ni la fusión subidos. Ponerlo solo en las rondas que
aplica un agente (`dudas` y `cerrar`): una respuesta a `conflictos` o `fallos` que falla saldría sin
la frase.
**Consecuencias:** un efecto nuevo en GitHub al aplicar una respuesta tiene que vaciarlo. Si falla
«Reintentar», la ronda nueva dice que no se han aplicado las respuestas a la ronda `fallos` anterior.

## ADR-134 · La limpieza del arranque devuelve el sandbox de un issue en el bucle con `Prepare` desde `origin/issue-N` del clon, y si esa rama existe lo dice `HasCommit` en el clon

**Contexto:** al arrancar, el sandbox de un issue en el bucle se conserva (sus cachés valen) pero
sin nada de la vuelta cortada, y sin subir nada (especificación §4.7, caso 4, y §6.1). `ResetTo`
deja el clon del sandbox en un commit, pero no trae nada: si la persona ha subido a `issue-N` con el
Engine parado, el sandbox no tiene ese commit, `ResetTo` falla con `ErrUnavailable` y `Start`
esperaría para siempre. Si `origin/issue-N` ya no existe, el sandbox se borra (la vuelta crea la
rama otra vez desde la rama de desarrollo), y hay que distinguir «no existe» de un error.
**Decisión** (`cleanSandboxes` en
[`cleanup.go`](/software-factory/engine/internal/factory/cleanup.go)):
- El sandbox se devuelve con `Prepare(name, issue-N, refs/remotes/origin/issue-N)`, que trae la ref
  del clon del Engine (`/run/sandbox/source`) y acaba en el mismo `ResetTo`.
- Si existe `origin/issue-N` se mira con `git.Repo.HasCommit` sobre la ref, en el clon recién traído
  por `waitReady`, que es justo de donde trae `Prepare`. La salida 1 de `rev-parse --verify` es
  «no existe» y el sandbox se borra; cualquier otro error es del clon y no se toma por «no existe»:
  sube y el arranque espera (`waitAtStart`).
- La limpieza va al final de `Start`, después de `ensureTemplate`: si un sandbox desaparece entre
  `Ours` y `Prepare`, `Prepare` lo crea entero con la plantilla, sin error.

**Alternativas descartadas:**
- `ResetTo` con el SHA de `origin/issue-N`: el caso de arriba espera para siempre.
- `ResetTo` y, si falla, `Remove`: borra el sandbox y sus cachés en un caso frecuente (la persona
  sube con el Engine parado).
- Preguntar a GitHub con `BranchExists` o `RemoteSHA`: deja una carrera con el clon, que es de donde
  trae `Prepare` (la rama puede existir en GitHub y no en el clon, o al revés), y es una llamada más
  por sandbox.

**Consecuencias:** `HasCommit` acepta un SHA o una ref. El `Prepare` del arranque corre, como el
resto de `Start`, sin el cerrojo compartido del daemon. Un sandbox que `Prepare` no puede devolver
con sbx vivo se deja como está (ADR-135).

## ADR-135 · Un sandbox que la limpieza no puede devolver ni borrar con sbx vivo se deja como está con un WARN, al arrancar y en cada vuelta

**Contexto:** la limpieza de sandboxes del arranque y la de cada vuelta (borrar los de los issues
fuera del bucle) van antes de elegir issue. Un error que repetir no arregla (sbx responde, pero un
sandbox concreto no se deja devolver ni borrar) no tiene issue al que culpar: al arrancar todo error
espera, y antes de elegir se espera como infraestructura. Un solo sandbox así pararía el arranque o
todas las vueltas, como pasaba con `closeCut` (ADR-107).
**Decisión:** cada `Prepare` o `Remove` de la limpieza pasa por `cleanedBox`
([`cleanup.go`](/software-factory/engine/internal/factory/cleanup.go)), dentro de la operación de
`waitAtStart` o de `infra`. `cleanedBox` lo pasa por `boxErr` (ADR-112): si da un `*failure` (sbx
responde), apunta un WARN con el sandbox, la operación y el error, devuelve nil y la limpieza sigue
con los demás; sin comentario y sin línea de telemetría. Si sbx no responde, devuelve el error y se
espera (con `--run-once`, `errWouldWait`). Es la misma regla que ADR-107, aplicada a los sandboxes.
**Alternativas descartadas:** meter el paso entero en `waitAtStart` o `infra` sin más: un sandbox
roto pararía el arranque o todas las vueltas. Llamar a `boxErr` fuera de la operación: el `*failure`
no se repetiría y, al arrancar, esperaría como cualquier error del arranque.
**Consecuencias:** el sandbox sucio nunca llega a una sesión: la vuelta de su issue lo pasa antes por
`Prepare`, la limpieza de la vuelta siguiente vuelve a intentar borrar el de un issue fuera del bucle
y la red de seguridad borra el suyo antes de usarlo. La persona solo lo ve en el log, con un WARN en
cada intento.

## ADR-136 · `abandon` deja primero el clon y después para el sandbox de la vuelta en curso, sin el cerrojo del daemon, fuera de `infra` y sin `boxErr`

**Contexto:** con la parada, `proc` mata `sbx exec`, pero lo que corre dentro del sandbox sigue
(ver [sandbox.md](sandbox.md)). `abandon` tiene 2 minutos para todo: el clon (`cleanClone`), parar el
sandbox y la línea `cortada`. Con `errQuota`, `Run` sigue con la vuelta siguiente sin pasar por
`Start`, así que el clon tiene que quedar limpio. Cuando corre `abandon`, la vuelta ya ha soltado el
cerrojo compartido del daemon.
**Decisión** (`abandon` en [`cleanup.go`](/software-factory/engine/internal/factory/cleanup.go)):
- El orden es `cleanClone` → `f.boxes.Stop` del sandbox de la vuelta en curso (`f.current`) → la
  línea `cortada` si la vuelta está abierta.
- El `Stop` va siempre que haya vuelta en curso: con la parada, con `errQuota`, con `errWouldWait` y
  con cualquier error de la vuelta.
- Va sin coger el cerrojo del daemon, fuera de `infra` y sin `boxErr`: si falla, un WARN y nada más.
- `turn` vacía `f.current` cuando la vuelta acaba sin error, y `abandon` cuando acaba con error: una
  vuelta que acaba bien ya no está en curso.

**Alternativas descartadas:**
- El `Stop` primero: con sbx colgado se comería los 2 minutos y el clon se quedaría sin limpiar.
- Coger el cerrojo compartido: si otra factoría está reiniciando el daemon, esperaría a que acabe, y
  ese reinicio ya para el sandbox.
- Dentro de `infra` o con `boxErr`: con la parada no se puede esperar, y un error que solo se apunta
  no necesita clase (como ADR-122).
- Parar solo con la señal: con `errWouldWait` el Engine sale y lo de dentro seguiría en marcha.
- Vaciar `f.current` solo al empezar la vuelta: si la siguiente falla antes de elegir issue,
  `abandon` pararía el sandbox ocioso de la anterior.

**Consecuencias:** es otra excepción a ADR-112, además del borrado del sandbox de la red (ADR-122).
`abandon` no sube nada de un sandbox: lo que quede lo tira el `Prepare` de la vuelta siguiente o la
limpieza del arranque (ADR-134).

## ADR-137 · Los `plantilla-*.tar` de una construcción cortada se borran al principio de `Start`, con el patrón que exporta `sandbox`

**Contexto:** `BuildTemplate` deja el tar de la imagen (más de 3 GB) en la carpeta de trabajo
mientras construye la plantilla y lo borra al acabar, pero un SIGKILL o una caída a mitad lo deja
ahí. Con el disco lleno, la construcción siguiente falla y el arranque espera para siempre.
**Decisión:** `removeTemplateTars`
([`startup.go`](/software-factory/engine/internal/factory/startup.go)) corre al principio de
`Start`, justo después de crear las carpetas y antes de `checkFatal`. Recorre la carpeta con
`os.ReadDir` y compara cada nombre con `filepath.Match(sandbox.TemplateTar, …)`, la misma constante
que usa `os.CreateTemp` en `BuildTemplate`
([`template.go`](/software-factory/engine/internal/sandbox/template.go)). Un fallo al leer o al
borrar es un WARN y el arranque sigue.
**Alternativas descartadas:** borrarlos con la limpieza, al final de `Start`: con el disco lleno la
construcción de la plantilla esperaría antes de llegar a ella. Copiar el patrón en `factory`: se
desincronizaría del de `BuildTemplate`. `filepath.Glob` con la carpeta delante: una ruta con `[` o
`*` sería un patrón.
**Consecuencias:** es una excepción a «al arrancar todo error espera»: solo ocupa disco. Como va
antes de `checkFatal`, una segunda factoría mal configurada con la misma carpeta de trabajo borraría
el tar que la otra está construyendo; lo peor es que la otra vuelve a construir la plantilla.

## ADR-138 · Tras `fallos_max` fallos seguidos con el último una vuelta cortada por una caída, la vuelta no lanza nada y su fallo abre la ronda `fallos`

**Contexto:** una vuelta que tumba el Engine cada vez deja una `iniciada` sin final, que
`telemetry.ConsecutiveFailures` cuenta como fallo «vuelta cortada». Pero la ronda `fallos` solo la
abre `recordTurn` tras escribir una línea `fallo` (ADR-132), y una vuelta cortada nunca pasa por él:
el issue se repetiría para siempre, contra especificación §6.2 paso 12 y §6.9.
**Decisión** (`afterCut` y `reasonAfterCut` en
[`failures.go`](/software-factory/engine/internal/factory/failures.go), llamada en `labeled` de
[`turn.go`](/software-factory/engine/internal/factory/turn.go)):
- `labeled`, después de `AddLabel` y antes de `work` o `respond` (así también antes de `resumeCut` y
  del tope), llama a `afterCut`.
- Si la cuenta de fallos seguidos llega a `fallos_max` **y el último es una vuelta cortada**
  (`telemetry.ReasonCut`), devuelve el `*failure` «no se lanza el agente: la vuelta anterior se
  cortó con fallos_max fallos seguidos» y la vuelta no lanza nada.
- `recordTurn` hace lo de siempre: la línea `fallo` y después la ronda `fallos` por `openRound`, con
  una fila por fallo, también la de esta vuelta, sin salida de sesión.
- El motivo es distinto de `ReasonCut`: si no, la vuelta siguiente vería otra cortada al final y
  volvería a abrir la ronda.

**Alternativas descartadas:**
- Abrir la ronda antes de escribir la línea, con filas solo de las cortadas: va contra ADR-132, y una
  caída entre la publicación y la línea la publicaría dos veces.
- Escribir `bien` en las vueltas normales para cortar la cuenta: incoherente, y pondría a cero la
  cuenta de fallos y el tope.
- Mirar en GitHub si ya hay una ronda posterior a las caídas: otra lectura, depende de los relojes, y
  los fallos se cuentan con la telemetría.
- Disparar solo con la cuenta: reabriría la ronda en la vuelta que aplica «Reintentar».

**Consecuencias:**
- No se abre dos veces: tras cualquier ronda `fallos`, el último fallo es una línea `fallo`. La
  vuelta que aplica «Reintentar» o una tarjeta movida a mano a Pendiente lanzan el agente; solo un
  fallo nuevo vuelve a abrir la ronda.
- No choca con ADR-131: la línea es `fallo` y no `bien`, así que `closedLater` sigue viendo un
  cierre cortado y el tope no vuelve a cero; con «Reintentar», `resumeCut` lo termina.
- Huecos aceptados: la ronda abierta así para vueltas de respuesta cortadas no dice «Tus respuestas
  a … no se han aplicado» (`roundURL` solo lo pone `respond`, ADR-133); sin `issue-N`, la marca
  lleva la rama de desarrollo (ADR-132), aunque una ronda debería llevar un SHA de `issue-N`; si la
  ronda no llega a abrirse en esa vuelta, la línea `fallo` ya está y la vuelta siguiente lanza el
  agente: la abre la siguiente que falle o se caiga.

## ADR-139 · El banco de pruebas de skills nunca construye la plantilla ni reinicia el daemon de sbx: si falta la plantilla, falla

**Contexto:** el banco de pruebas de skills (`//go:build skills`,
[`skills_test.go`](/software-factory/engine/internal/factory/skills_test.go)) lanza los skills del
Brain en un sandbox con la plantilla real, `software-factory-java-angular:<hash>`. Esa plantilla es
de todas las factorías de la máquina, y el daemon de sbx también: reiniciarlo para todos los
sandboxes de la máquina, también los de la persona.
**Decisión:** `newSkillsBench` saca la etiqueta con `template(b)`, solo mira con `TemplateAge` que
la plantilla está en sbx y, si no está, la prueba falla diciendo que la construye el Engine al
arrancar. Los sandboxes del banco van envueltos en `noDaemonRestart`, cuyo `RestartDaemon` da error.
**Alternativas descartadas:** llamar a `ensureTemplate`, que la construiría si falta o la rehará si
tiene más de 7 días: tocaría la plantilla que están usando las factorías y añadiría minutos y más de
3 GB de disco a una prueba. Dejar que `infra` reinicie el daemon si sbx lo pide: pararía todos los
sandboxes de la máquina en mitad de sus sesiones.
**Consecuencias:** antes de lanzar el banco hay que haber arrancado el Engine al menos una vez con
el Brain de ahora (con un cambio en `plantilla/` cambia el hash y la etiqueta). Si en una sesión de
un caso con Claude falla una orden de sbx con el daemon pidiendo reinicio, `infra` no lo reinicia
y, como la factoría va con `--run-once`, la sesión acaba con error en vez de esperar.

## ADR-140 · El banco coge el cerrojo compartido real del daemon de sbx, y las factorías de sus casos llevan sus cerrojos en una carpeta temporal

**Contexto:** una factoría de la máquina que necesite reiniciar el daemon de sbx pide el cerrojo
exclusivo de `/run/lock/software-factory-sbx-daemon.lock` (`restartDaemon` en
[`startup.go`](/software-factory/engine/internal/factory/startup.go)), y solo lo consigue cuando
ninguna vuelta tiene el compartido. Si el banco no lo cogiera, una factoría podría reiniciar el
daemon en mitad de una sesión del banco.
**Decisión:** `holdDaemonLock` hace `f := &factory{lockDir: lock.Dir}` y `f.takeShared`: el mismo
fichero que `daemonLock()`, sin repetir el nombre. Lo coge antes de la primera orden de sbx y lo
suelta con un `t.Cleanup` registrado antes del borrado del sandbox, así que (las limpiezas van en
orden inverso) el sandbox se borra con el cerrojo todavía cogido. Las factorías de cada caso tienen
`lockDir` en un `t.TempDir()`.
**Alternativas descartadas:** el mismo `lock.Dir` también en las factorías de los casos: si `infra`
fuera a reiniciar el daemon, `restartDaemon` pediría el exclusivo sobre el compartido que tiene el
propio proceso y se quedaría esperando para siempre, antes de llegar a `noDaemonRestart` (ADR-139).
No coger ningún cerrojo: el banco dura minutos u horas con un sandbox en marcha.
**Consecuencias:** mientras corre el banco, una factoría que quiera reiniciar el daemon espera a que
acabe. `lslocks` enseña el cerrojo `READ` del proceso `factory.test`.

## ADR-141 · Las ramas de los casos del banco se crean en un bare temporal clonado del repositorio de prueba, con el `do-proyecto` del Brain en un commit encima de `base`

**Contexto:** cada caso del banco necesita su `issue-N` en el «GitHub» del clon del Engine, a partir
de una rama o un commit de prueba-bucle-ralph (`base`), y ese repositorio todavía puede no tener
`.claude/skills/do-proyecto/`, que los skills necesitan para compilar y probar.
**Decisión:** `newSkillsBench` clona el repositorio (GitHub o `SF_SKILLS_REPO`) con
`clone --bare --no-hardlinks` a un `t.TempDir()`, que hace de GitHub, más un clon `work` desde el
que se suben las ramas y el clon del Engine sobre la rama de desarrollo. `prepare` saca `base`, le
pone encima en un commit el `do-proyecto` de ejemplo del Brain si no lo trae y el caso no lleva
`sin_do_proyecto` (ADR-145), y sube `issue-N`; la de un caso anterior se borra antes con
`push --delete`, sin forzar.
**Alternativas descartadas:** escribir las ramas en el repositorio de origen: el banco ensuciaría
una copia que es de la persona. Crear ramas de prueba en GitHub: necesitaría token y red, dejaría
restos si la prueba se corta y el sandbox no llega a GitHub de todos modos.
**Consecuencias:** el repositorio de origen no se toca nunca. El commit del `do-proyecto` de ejemplo
solo existe en el bare temporal. `--no-hardlinks` evita que el bare comparta objetos con una copia
local de la persona.

## ADR-142 · El banco usa un solo sandbox para todos los casos, preparado con la rama `issue-N` de cada uno

**Contexto:** cada caso del banco necesita un sandbox de la plantilla real en su `issue-N`.
**Decisión:** hay un solo sandbox, `sfit-skills-<hash>-issue-1` (`benchIssue`), que `prepare` deja en
la rama de cada caso con `Prepare`, aunque el issue del caso no sea el 1. Se borra al empezar, si
lo dejó una ejecución cortada, y al acabar con `t.Cleanup`.
**Alternativas descartadas:** un sandbox por caso, con su número de issue: cada creación con la
plantilla real cuesta unos 25 s, y habría más sandboxes que limpiar si la prueba se corta.
**Consecuencias:** el nombre del sandbox no dice el issue del caso. `Prepare` deja el clon del
sandbox en la `issue-N` del caso, pero lo que queda fuera del clon (el home) pasa de un caso al
siguiente.

## ADR-143 · Los casos con Claude del banco pasan por `runAgent` y `bring` de verdad, con un GitHub que solo da los comentarios

**Contexto:** el banco tiene que probar los skills del Brain tal como los lanza la vuelta: con la
entrada, los esquemas y el home que monta el Engine, y con las comprobaciones que hace al traer lo
que deja la sesión.
**Decisión:** `runSession` monta una factoría con `--run-once` y un `skillsGitHub` que solo
implementa `Comments` (los de la entrada, con la marca de la fábrica), lanza `runAgent` con el tipo y
la `entrada.json` del caso y después `bring`: comprueba `GitState`, que no se reescribe la historia,
los ficheros prohibidos y, en `fusionar`, `badMerge` (antes hace `StartMerge` con
`desarrollo.commit`, como `mergeInBox`). Además mira la salida contra `resultado`, que el skill
cargado es el del Brain (`checkSkills`, ADR-147), el prefijo de los commits, en `decidir-fase` las
opciones de las dudas (`checkOptions`, ADR-146), en `fase` que compila y prueba con `proyecto.sh`
(`checkCommands`) y, en `fase` y `fusionar`, que no queda nada sin commit.
**Alternativas descartadas:** lanzar `claude` a mano con `Run`: no probaría la entrada ni los
esquemas que monta el Engine, ni lo que `bring` rechaza.
**Consecuencias:** si `runAgent` necesita otra llamada a GitHub, `skillsGitHub` entra en pánico (la
interfaz embebida es nil) y hay que añadirla; para `decidir-fase` bastan los comentarios. Los casos
con Claude gastan cuota.

## ADR-144 · En el `do-proyecto` de ejemplo, el filtro de `test` va solo a `-Dtest` del servidor, y con filtro no se pasan los tests del cliente

**Contexto:** `proyecto.sh test [filtro]` tiene que pasar, con filtro, solo los tests que casan. El
proyecto de ejemplo tiene tests del servidor (JUnit, con Maven) y del cliente (`ng test`), con
filtros de forma distinta. El único skill que filtra es el de la fase de crear tests, que filtra por
clase JUnit.
**Decisión:** con un filtro no vacío, `test` lanza solo `./mvnw test -Dtest=<filtro>`; sin filtro, o
con uno vacío, el servidor y el cliente
([`proyecto.sh`](/software-factory/brain/java-angular/proyecto/do-proyecto/proyecto.sh)). Un filtro
que no casa con ningún test falla, y un `.spec.ts` no vale como filtro.
**Alternativas descartadas:** repartir el filtro por la forma: un `*.spec.ts` a
`npx ng test --include` y lo demás a `-Dtest`. Funcionaría (`--include` existe en el builder de
karma, toma globs relativos a `cliente/` y falla si no casa ninguno), pero añade algo que no usa
ningún skill y obliga al agente a conocer dos tipos de filtro y cómo escribir las rutas. Pasar el
cliente entero también con filtro: no cumple «con filtro, solo los que casan».
**Consecuencias:** los tests del cliente se prueban con `test` sin filtro o con `verificar`. Un
proyecto que necesite filtrar los del cliente lo pone en su propio `proyecto.sh`: el `SKILL.md` de
`do-proyecto` es de cada proyecto, y `contrato.md` remite a él para saber qué admite el filtro.

## ADR-145 · Un caso del banco con `sin_do_proyecto` sube su `base` tal cual, sin el commit del `do-proyecto` de ejemplo

**Contexto:** el banco pone encima de la `base` de un caso, en un commit sin prefijo, el
`do-proyecto` de ejemplo del Brain si la base no lo trae (ADR-141). Las reglas de
[`do-factory-siguiente-fase`](/software-factory/brain/java-angular/skills/do-factory-siguiente-fase/SKILL.md)
leen un commit sin prefijo de fase posterior al último informe como código de la persona que nadie
ha compilado ni probado. En un caso de `decidir-fase` con historia de vueltas, ese commit hace que
la fase esperada deje de ser segura: podría salir Implementando o Depurando en vez de la que toca.
En producción el `do-proyecto` llega con la rama de desarrollo, no como un commit suelto encima de
`issue-N`.
**Decisión:** `caso.json` admite `"sin_do_proyecto": true` (`NoDoProyecto` de `skillCase` en
[`skills_test.go`](/software-factory/engine/internal/factory/skills_test.go)): con él, `prepare` sube
la `base` tal cual. Va en negativo para que los casos que no lo llevan sigan como estaban. Lo lleva
`decidir-creando-tests`; `decidir-planeando` y `decidir-humano-sin-planes` no lo necesitan, porque
en ellos deciden las reglas 1 y 5 del skill, que van antes que la de los informes que no cuadran.
**Alternativas descartadas:** confiar en que el modelo no tenga en cuenta ese commit: las reglas
admiten las dos lecturas. Precisar las reglas del skill para que lo ignore: cambiaría las reglas de
decisión solo para que pase una prueba. Montar un caso que acabe en Depurando, donde ese commit no
cambia lo esperado: las ramas de issue de prueba-bucle-ralph están fusionadas con squash, así que los
SHA de los informes no existirían, y Depurando no sale sin tests.
**Consecuencias:** con `sin_do_proyecto` y una `base` sin `do-proyecto`, la sesión no puede compilar
ni probar: solo vale para agentes que no lo hacen. Un caso cuya entrada lleve un SHA que tenga que
ser el HEAD de `issue-N` (el de una ronda) también lo necesita: con el commit encima, HEAD ya no es
ese SHA.

## ADR-146 · En la salida de `decidir-fase` las opciones de las dudas no llevan «Otra» ni «(recomendada)»: los pone el Engine

**Contexto:** en `dudas.md` las opciones de una duda llevan la recomendada la primera, terminada en
«(recomendada)», y la última es siempre «Otra: la escribo en un comentario `D-nn: ...`»
(`formatos.md` de `do-factory-comun`). Con `Humano`, `decidir-fase` devuelve esas dudas en `dudas`, y
el Engine compone con ellas la ronda: `options` de
[`rounds.go`](/software-factory/engine/internal/comment/rounds.go) pone primero la recomendada y le
añade « (recomendada)», y [`dudas.md.tmpl`](/software-factory/engine/internal/comment/templates/dudas.md.tmpl)
añade siempre la casilla «Otra». Si el agente copia las opciones tal cual, salen dos veces.
**Decisión:** en `dudas[].opciones` van solo las opciones reales; la recomendada se marca con
`"recomendada": true`. En `dudas.md` siguen yendo «Otra» y «(recomendada)». Se dice en cuatro sitios:
«El caso Humano» del skill, una viñeta de `formatos.md`, la `description` de `opciones` en
[`decidir-fase.v1.json`](/software-factory/engine/internal/agent/schemas/decidir-fase.v1.json), que el
modelo ve con `--json-schema`, y el banco, donde `checkOptions` falla si una opción empieza por
«Otra:» o lleva «(recomendada)».
**Alternativas descartadas:** que el Engine quite o deduplique lo que traiga el agente: cómo se
compone la ronda es cosa del Engine (especificación §4.6, que dice que «Otra» la añade el Engine), y
el agente solo da las opciones.
**Consecuencias:** el Engine no se defiende: si el modelo no hace caso, la ronda las enseña dos
veces. Lo único que lo vigila es el banco, y solo en los casos que acaban en `Humano`.

## ADR-147 · El banco ve qué `SKILL.md` ha cargado cada sesión leyendo en el sandbox la transcripción de Claude Code

**Contexto:** prueba-bucle-ralph, y cualquier proyecto que venga de la versión en bash, trae en su
`.claude/skills/` los `do-factory-*` de bash con los mismos nombres que los del Brain. La
especificación dice que gana el skill personal (`~/.claude/skills/`), pero el banco no podía verlo:
la carpeta de la factoría de cada caso está en un `t.TempDir()` que se borra al acabar, el log solo
dice `skill=<nombre>` y la salida de `claude -p --output-format json` no dice qué se cargó.
**Decisión:** `checkSkills`
([`skills_test.go`](/software-factory/engine/internal/factory/skills_test.go)) lanza en el sandbox el
guion `skillDirs`, que saca de `~/.claude/projects/*/<session_id>.jsonl` las líneas
`Base directory for this skill: <carpeta>`, y falla si el skill del agente no es
`$HOME/.claude/skills/<skill>` o si algún `do-factory-*` cargado no está ahí. Vale para todas las
sesiones con Claude, también las de `decidir-fase`, y con `-v` enseña los skills cargados.
**Alternativas descartadas:** conservar la carpeta de la factoría del caso en vez de borrarla:
dejaría restos de cada ejecución para mirarlos a mano, y la transcripción ya está en el sandbox, que
el banco tiene mientras corre el caso. Pasar el Engine a `--output-format stream-json` para ver lo
que va haciendo Claude: cambiaría cómo lanza y lee las sesiones el Engine
([agent](agent.md)) solo para una prueba.
**Consecuencias:** no toca el Engine, pero depende de un formato no documentado de Claude Code: si
cambia la carpeta o el nombre de la transcripción, o el texto de esa línea, la lista sale vacía y
fallan todos los casos con Claude. Los skills que cargan los subagentes van en otra transcripción y
no se miran. Solo comprueba de dónde viene cada skill, no que la sesión cargue todos los que pide su
`SKILL.md`.

## ADR-148 · La base de un caso de fase del banco es un punto real de prueba-bucle-ralph donde se cumple lo que pide la fase, aunque `decidir-fase` no eligiera ahí esa fase

**Contexto:** un caso `fase-*` del banco necesita una `base` de prueba-bucle-ralph y los comentarios
de la fábrica hasta ella. Para `fase-creando-tests`, lo natural era la base de
`decidir-creando-tests` (`72b7810`), pero ahí tres `.spec.ts` viejos no compilan, y `proyecto.sh test`
sin filtro, el único que pasa los tests del cliente (ADR-144), fallaría entero; además el agente
podría ponerse a arreglar esos specs, que no son de su unidad, y el resultado no sería estable.
**Decisión:** la base de un caso de fase solo tiene que hacer ciertos el «Cuándo toca» de la fase y
su motivo, y dejar la suite como pide el caso: no tiene que ser un punto en el que `decidir-fase`
elegiría esa fase. `fase-creando-tests` sale de `171e43b`, donde la suite entera pasa (ahí
`decidir-fase` elegiría Implementando). Las bases son commits alcanzables de las ramas de issue de
GitHub, y los comentarios de la entrada son los reales hasta la base, con un último `### Fase:` cuyo
motivo no lleva órdenes de bash. `fase-depurando` arregla una rotura real de la historia (`eebd4b1`:
tres tests que dejó desfasados un cambio pedido por el plan).
**Alternativas descartadas:** la base del caso de `decidir-fase` equivalente: con la suite rota, el
caso no prueba la fase sino lo que haga el agente con fallos ajenos. Una rotura hecha a propósito
para depurando: no cuadraría con los comentarios reales de la entrada. La historia de un issue que
solo queda en commits sueltos de una copia local (su rama se fusionó con squash): se pierde con un
`gc` y no está en GitHub.
**Consecuencias:** un caso de fase y el de `decidir-fase` de la misma fase no tienen por qué compartir
base, y la entrada de un caso de fase puede no ser la que daría `decidir-fase` en ese punto. Las
bases que sirven están en `origin/issue-22`, `origin/issue-13` y `origin/issue-12` (ver
[compilar y probar](compilar-y-probar.md#banco-de-pruebas-de-los-skills-tag-skills)).

## ADR-149 · En `fusionar`, `bring` y `land` devuelven solo los commits de la sesión: el filtro va en `bring`, con dos `Log` y la resta en Go

**Contexto:** `bring` daba `Log(before..sha)`. Tras `fusionar`, con el merge hecho, eso incluye
todos los commits de la rama de desarrollo que no estaban en `issue-N`: en el caso del banco,
`feat(#22)`, `feat(#23)` y el commit que hay entre ellos. El informe de Fusionando los listaba en
`- **Commits**:` como si fueran de la sesión, y las líneas «commits subidos» y «commits de la sesión
descartados» del log de `land` los contaban. Arquitectura §6 dice que `land` «devuelve los commits
para el comentario», y ADR-120 ya trata como propio de `fusionar` solo lo que no llega tal cual de
la rama de desarrollo, con `ownFiles` calculado en `bring`.
**Decisión** (`sessionCommits` de
[`session.go`](/software-factory/engine/internal/factory/session.go)): `bring` llama a
`sessionCommits`, que da `before..sha` y, solo con `agent.Merge`, le quita los SHA de
`Log(before..t.devSHA)`, los que llegan con el merge. Con los demás agentes es `before..sha` tal
cual. El primero de la lista es `sha`, así que `head(commits, before)` de `mergeInBox`
vale (ver [factory.md](factory.md#reglas-al-tocar-el-paso-8-traer-la-rama-de-desarrollo)).
**Alternativas descartadas:**
- Filtrar solo en `mergeInBox`, al componer el informe: `land` seguiría devolviendo, y su log
  contando, commits que no son de la sesión.
- `git log --first-parent`: escondería los commits de la sesión que estén en ramas laterales.
- `IsAncestor` de cada commit contra `devSHA`: una orden git por commit.
- Un método nuevo en `git.Repo`: la interfaz tiene 24 métodos, a uno del tope de 25 de
  `interfacebloat` para las interfaces de borde (ADR-03).
- `Log` variádico (`Log(ctx, revs ...string)`, con `before..sha ^devSHA`), que hace la exclusión en
  una sola orden git y daría los mismos commits: cambia la firma de `Log` que fija arquitectura
  §3.9, y no se ha cambiado arquitectura para esto. Si se cambia, se puede pasar a él sin cambiar
  lo que devuelve `bring`.
- Comprobar con un error que el primero de la lista es `sha`: protege de un estado que el flujo no
  puede producir (si `sha` fuera alcanzable desde `devSHA`, no habría habido conflicto).
**Consecuencias:** en `fusionar`, `bring` lanza dos `git log`. `hasCommits` es
`sha != before`, y el push, `discardCommits` y `landFailure` no usan la lista: el filtro no
cambia lo que se sube ni lo que se descarta, solo lo que se enseña y se cuenta. El banco de skills recibe los
commits ya filtrados y no filtra nada por su cuenta.

## ADR-150 · El caso de `fusionar` del banco usa un conflicto real de la historia de prueba-bucle-ralph, `c6d1863` contra `d8e3703`

**Contexto:** con una entrada de `fusionar`, el banco empieza en el sandbox, como `mergeInBox`, el
merge de `desarrollo.commit` con `StartMerge`, así que la `base` del caso y ese commit tienen que
chocar. El banco no escribe nunca en el repositorio de prueba (ADR-141), y la entrada lleva los
comentarios reales de la fábrica en el issue.
**Decisión:** `fusionar-conflicto` sale de `c6d1863`, el final de `origin/issue-22`, con el issue 22,
y trae `d8e3703`, un commit de la rama `developer` de prueba-bucle-ralph. El merge choca en
`cliente/src/app/shared/common/inicio/` (`inicio.html`, `inicio.spec.ts` e `inicio.ts`: add/add,
rename/delete y contenido). `developer` ya trae `feat(#22)`, cuyo `cliente/` es idéntico al de
`c6d1863`, más `feat(#23)`, así que lo correcto es quedarse con el lado de desarrollo; el caso pide
`resuelto` y commits `[Fusionando] `. `desarrollo.issues` lleva los issues 22 y 23, como los daría
`devInput`.
**Alternativas descartadas:** fabricar el conflicto en el bare o en el origen: no hacía falta, porque
la historia ya tiene uno. Un commit sintético: no cuadraría con los comentarios reales de la
entrada, como en ADR-148.
**Consecuencias:** el caso prueba la regla «si un lado ya contiene lo que hace el otro, queda ese
lado» de `do-factory-fusionar`, no la mezcla de dos intenciones compatibles. Depende de que
`c6d1863` siga alcanzable: está en `origin/issue-22`, una rama remota de una copia local (ver
[compilar y probar](compilar-y-probar.md#banco-de-pruebas-de-los-skills-tag-skills)).

## ADR-151 · Un cambio de `prd.md` que pide la persona al revisar el cierre lleva `· Aprobado por la persona (revisión)`, y planeando lo aplica

**Contexto:** `prd.md` solo lo puede cambiar la persona: `do-factory-fase-planeando` solo aplicaba un
cambio de `prd.md` de `cambios-plan.md` si llevaba `· Aprobado por la persona (D-nn)`, que pone
`do-factory-dudas`; si no, lo pasaba a `dudas.md`. En la versión en bash, `do-factory-cerrar`
apuntaba lo que pedía la persona en la revisión con `· Aprobado por la persona`, sin `(D-nn)`, así
que un cambio de `prd.md` pedido al revisar el cierre no se aplicaba nunca.
**Decisión:** `do-factory-cerrar` lo apunta con `· Aprobado por la persona (revisión)` (y `· Prueba:
revisión de la persona (<url de la ronda>)`), y `formatos.md` de `do-factory-comun` y
`do-factory-fase-planeando` aceptan las dos formas.
**Alternativas descartadas:** ponerle un `D-nn`: no hay ninguna duda de `dudas.md` con ese número.
Mandarlo a `dudas.md`: preguntaría otra vez lo que la persona ya ha decidido en la revisión.
**Consecuencias:** la especificación no fija el texto de la aprobación. Una forma nueva de aprobar
un cambio de `prd.md` se añade a la vez en `formatos.md` y en planeando.

## ADR-152 · La e2e del Engine compila el binario y lo lanza con `proc`

**Contexto:** la prueba de punta a punta del Engine tiene que comprobar la salida del proceso real
(`--run-once -i N` sale con 0) sobre GitHub, sbx y Claude de verdad. El Engine tiene su punto de
entrada en `main`, que llama a `git.ClearInheritedRepo` y a `run`, y `run` a `engine`
([`main.go`](/software-factory/engine/cmd/software-factory/main.go)).
**Decisión:** [`e2e_test.go`](/software-factory/engine/cmd/software-factory/e2e_test.go) hace
`go build` del paquete en una carpeta temporal y lanza el binario con `proc`, con
`--config <SF_E2E_CONFIG> --run-once -i <N>`. Lo que comprueba es el código de salida del proceso,
los comentarios, los commits y la telemetría que deja.
**Alternativas descartadas:**
- Llamar en el propio proceso de la prueba a `run()` o a `engine()`: se salta `main()`, que limpia
  las variables `GIT_*` heredadas, y no hay código de salida de proceso que comprobar.
- Relanzar el binario de la prueba desde un `TestMain`, como se hace con un hijo escrito en Go
  (ver [compilar y probar](compilar-y-probar.md#tests)): se descartó sin que quede escrito otro
  porqué que lo de arriba.

**Consecuencias:** compilar el Engine cuenta en el tiempo de la prueba (límite de 5 minutos para
el `go build`). El Engine corre en su propio grupo de procesos, así que el Ctrl-C de la terminal
no le llega y la prueba se lo pasa por el contexto (ver
[github](github.md#prueba-del-engine-contra-github-sbx-y-claude-e2e)).

## ADR-153 · La e2e del Engine hace con `gh` y `GH_TOKEN` lo que haría la persona, no con `github.Client`

**Contexto:** la prueba tiene que crear el issue, ponerlo en Pendiente, leer sus comentarios y las
ramas, y al acabar dejarlo en Backlog, cerrado y sin `issue-N`. Está en `cmd/software-factory`, y
las reglas de `depguard` de [`.golangci.yml`](/software-factory/.golangci.yml) prohíben, también en
los `_test.go`, importar go-github y githubv4 fuera de `engine/internal/github` y `os/exec` fuera
de `engine/internal/proc`.
**Decisión:** la prueba lanza el CLI `gh` con `proc` y le pone el token de la configuración en
`GH_TOKEN`: actúa como la cuenta del token, que es lo que haría la persona. Busca el tablero con
`gh project list` y `gh project field-list`, y mueve la tarjeta con `gh project item-add` e
`item-edit`.
**Alternativas descartadas:**
- Copiar a la prueba la lista de columnas de `factory` para llamar a `EnsureBoard`: sería un
  duplicado, y con otras columnas cambiaría el tablero real.
- Exportar `factory.Columns`, añadir a `github.Client` métodos que el Engine no usa, o hablar
  GraphQL a mano: se descartaron sin que quede escrito el porqué.

**Consecuencias:** la prueba necesita `gh` en el `PATH`. Como el tablero lo busca por su título
(el nombre del repositorio, como el Engine) y no lo crea, tiene que existir antes, creado por un
Engine. Las reglas de ADR-82 (solo issues propios `[e2e:…]`, parar si el issue ya tiene tarjeta)
valen también aquí.

## ADR-154 · La e2e del Engine no borra el sandbox del issue: lo deja a la limpieza del arranque siguiente

**Contexto:** tras la vuelta queda vivo el sandbox del issue de la prueba. Borrarlo a mano desde la
prueba sería otra orden de sbx que la prueba tendría que conocer; la limpieza del arranque del
Engine ya borra los sandboxes de los issues que no están en el bucle, como un issue en Backlog (ver
[factory](factory.md#reglas-al-tocar-el-arranque)).
**Decisión:** el `t.Cleanup` de la prueba deja la tarjeta en Backlog, cierra el issue como not
planned y borra la rama `issue-N`, y no toca el sandbox: lo borra el Engine la próxima vez que
arranque.
**Alternativas descartadas:** relanzar el Engine desde el `t.Cleanup` para que haga su limpieza:
es frágil justo cuando la prueba falla por culpa del Engine.
**Consecuencias:** después de la e2e hay un sandbox vivo (`sbx ls`) hasta el siguiente arranque, y
quien lo vea no tiene que borrarlo a mano. Un corte con `kill`, que no pasa por `t.Cleanup`,
deja además el issue `[e2e:engine]` abierto y su rama `issue-N`: se cierran y se borran a mano.

## ADR-155 · En la vuelta de respuesta, el fallo de varias carpetas de planes se aplaza hasta leer la ronda y solo se tolera con una ronda `fallos` válida

**Contexto:** `respond` calculaba la carpeta del issue antes de leer la ronda (ADR-124). Con dos
carpetas `<planes>/<N>-*` en `issue-N`, `findFolder` devolvía el fallo «varias carpetas de planes»
y la respuesta a una ronda `fallos` causada por ese mismo fallo no se leía nunca: cada vuelta de
respuesta fallaba, contaba para `fallos_max` y abría otra ronda `fallos` idéntica. La persona no
podía salir ni con «Cerrarlo sin fusionar» ni con «Falta algo en tu respuesta».
**Decisión** ([`respond.go`](/software-factory/engine/internal/factory/respond.go),
[`turn.go`](/software-factory/engine/internal/factory/turn.go)): extiende ADR-124, que ya salta la
carpeta cuando no existe `issue-N`.
- `respond` mantiene su orden (`BranchExists`, `fetchOrigin`, la carpeta, `readRound`), pero el
  `*failure` de varias carpetas se aplaza hasta leer la ronda.
- Solo se tolera si la última ronda es `fallos` y vale: `t.folder` queda `""` y `t.folderFail`
  guarda el fallo. Con cualquier otra ronda (`dudas`, `cerrar`, `conflictos` o inválida) se devuelve
  el fallo como antes, sin lanzar nada. Un error de la carpeta que no sea ese `*failure` falla
  enseguida.
- Bajo `fallos` no necesitan la carpeta «Reintentar», «Falta algo en tu respuesta» ni el descarte
  (`ClosedBlock` admite `""`).
- `pushedClose` devuelve `t.folderFail` si hay un `feat(#N)` posterior a la ronda `cerrar`: sin
  carpeta no sabe qué copia de la telemetría ignorar, y «Reintentar» podría llevar a Pendiente un
  issue ya fusionado.
- Las vueltas de respuesta que fallan siguen contando para `fallos_max`; el bucle desaparece porque
  la respuesta a `fallos` ahora acaba en `bien`.

**Alternativas descartadas:**
- No llamar nunca a `findFolder` con una ronda `fallos`: se pierde la carpeta cuando es única.
- Leer la ronda antes de la carpeta: mueve el cálculo del sitio que fija el orden de la vuelta de
  respuesta, como ya se descartó en ADR-124.
- Una carpeta perezosa, `planFolder() (string, error)`: toca ocho sitios y obliga a `folder, _ :=`
  en `discard`.
- Tolerar solo si la ronda cortada de debajo no es `cerrar`: bloquearía un `cerrar` viejo cuyo
  resultado fue «Que la fábrica siga».
- Filtrar la copia de la telemetría por patrón en vez de por carpeta: sería un segundo criterio y
  obligaría a tocar `mergeDiff` para un caso casi imposible.
- Extender la excepción a `conflictos`: la salida ya existe por `fallos`.
- Dejar de contar las respuestas fallidas para `fallos_max`: volvería el riesgo de repetir un
  issue para siempre fuera de la cuenta de fallos.

**Consecuencias:** con «Cerrado» ya publicado y un `feat(#N)` posterior a la ronda, `pushedClose`
falla aunque `finishClose` no necesitara la carpeta. Con un cierre ya subido bajo la ronda `fallos`
y dos carpetas, la vuelta de respuesta falla hasta que la persona deje una sola carpeta en
`issue-N`.
