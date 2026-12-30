---
description: Carpetas de back/src (config, seguridad, spec, vista, peticion, front, common, conversion), schema/ y test/, app.setup.ts y el prefijo api con sus excepciones, la configuración de arranque con los argumentos del servidor (--spec, --panel opcional, --port, --front, --token), cargada una vez por proceso, los guards del token y de Host y Origin (@Publico), el FrontController que sirve el front compilado con el token en index.html, el formato de errores {mensajes}, la validación con Zod, la lectura tolerante de spec.json y su versión, la escritura de la vista con PATCH /api/vista, el envío de peticiones al agente con herdr (POST /api/Peticion, GET /api/Agente, HerdrService), el ciclo de vida (los comandos start y stop, .human-markdown.json y .human-markdown.log), la escritura atómica y el lock, y cómo se compila y se prueba el back
---

# Arquitectura del back

El back es una app de NestJS 12 en `/human-markdown/lib/back`, en ESM y con Vitest: los imports relativos acaban en
`.js`, no existe `__dirname` (se usa `import.meta.dirname`) y los mocks son `vi.fn()`. Escucha solo
en `127.0.0.1`. Su razón de ser (hacer de puente entre el front y herdr) está en
[Arquitectura](../comun/arquitectura.md); las palabras propias, en [Glosario del back](glosario.md).

## Árbol

```
back/
├─ package.json, nest-cli.json, tsconfig*.json
├─ vitest.config.ts, vitest.config.e2e.ts     unitarios (src) y e2e (test)
├─ schema/spec.schema.json                    el JSON Schema de spec.json
├─ test/                                      e2e (*.e2e-spec.ts), fixtures/ y helpers/ de los tests
└─ src/
   ├─ main.ts                                 valida la configuración y el agente, crea la app y escucha
   ├─ cli.ts                                  los comandos build, start y stop (sin Nest): ver cli.md
   ├─ app.setup.ts                            configureApp(app): lo que comparten main.ts y los e2e
   ├─ app.module.ts                           módulo raíz: importa los módulos y registra el filtro y el pipe globales
   ├─ config/                                 la configuración de arranque
   ├─ seguridad/                              los guards globales (Host y Origin, token) y @Publico()
   ├─ spec/                                   leer spec.json y su versión: GET /api/spec.json y /api/spec/version
   ├─ vista/                                  guardar la vista en spec.json: PATCH /api/vista
   ├─ peticion/                               hablar con el agente por herdr: POST /api/Peticion y GET /api/Agente
   ├─ front/                                  servir el front compilado, con el token en index.html
   ├─ ciclo-vida/                             lanzar y parar el servidor: start, stop y el fichero de estado
   ├─ conversion/                             de spec.md a spec.json: ver conversion.md
   └─ common/                                 utilidades sin módulo: errores, escritura atómica y lock
```

Los tests unitarios van al lado del código, como `<nombre>.spec.ts`; los e2e, en `test/`; los
datos de prueba, en `test/fixtures/` y las utilidades de los tests, en `test/helpers/`. Las
carpetas de funcionalidades (un módulo de Nest por cada una, como `spec/`) se añaden dentro de `src/`.
`public/` (el front compilado, ver [`front/`](#front-servir-el-front-compilado)) no está en el
árbol porque lo genera el build del front y git lo ignora.

`conversion/` es un módulo de Nest (`ConversionModule`) que `AppModule` no importa: lo usa el
comando `build`, que corre sin arrancar Nest (ver [Comandos](cli.md)). `ciclo-vida/` tampoco es un
módulo: son funciones que usa `cli.ts`.

## `main.ts` y `app.setup.ts`

`main.ts` hace, por este orden:

1. Valida la configuración de arranque (`arranqueConfigDelProceso()`). Si no es válida escribe los
   errores en `stderr` y sale con código 1, antes de crear la app.
2. Si se pasó `--panel`, comprueba que hay un agente en herdr con `comprobarAgente`
   (`src/peticion/comprobar-agente.ts`, que usa `HerdrService.agente`): si el panel no existe o no
   tiene agente, o herdr no responde, escribe el motivo en `stderr` y sale con código 1, sin
   escuchar. Sin panel no se consulta herdr.
3. Crea la app con `AppModule` y le aplica `configureApp`.
4. Activa los hooks de apagado (`app.enableShutdownHooks()`): `SIGTERM` (la señal con la que `stop`
   para el servidor) y `SIGINT` cierran la app de forma ordenada antes de salir.
5. Escucha en `127.0.0.1` y en el puerto configurado.

`configureApp(app)` (`src/app.setup.ts`) es lo que hay que hacer a la app además de crearla: hoy,
el prefijo global `api`, del que se excluye la ruta del `FrontController` (`RUTAS_FUERA_DEL_PREFIJO`,
ver [`front/`](#front-servir-el-front-compilado)). Los tests con `Test.createTestingModule` no ejecutan `main.ts`, así que
llaman a `configureApp` ellos mismos para ver la app igual que en producción. Todo lo que sea
configurar la app va ahí, no en `main.ts`.

## Configuración de arranque

Lo que el servidor necesita saber al arrancar viene de **argumentos de línea de comandos**, no del
entorno (ADR-08 de [ADR.md](ADR.md)): ninguna variable `HM_*` lo configura. Se leen con `parseArgs`
de `node:util` (todos de texto, sin posicionales), se validan con Zod y se guardan en
`ArranqueConfig` (`src/config/arranque.config.ts`). `cargarArranqueConfig(argv)` es una función pura
que recibe los argumentos (sin `node` ni el script) y lanza un `ArranqueConfigError` con **un mensaje
por argumento** (`--port: debe estar entre 1 y 65535`); un argumento desconocido también es un
error. Un argumento opcional vacío cuenta como no puesto.

| Argumento | Qué es | Si falta |
|-----------|--------|----------|
| `--spec` | Ruta del `spec.json`. Se pasa a absoluta y tiene que ser un fichero que existe | Error |
| `--panel` | Id del panel de herdr al que se mandan las peticiones (`w11:p2`). Opcional (`ArranqueConfig.panel` es `string \| null`) | `null`: sin agente |
| `--port` | Puerto, un entero de 1 a 65535 (`esquemaPuerto`, que reutiliza también `--port` de `start`) | 3000 |
| `--front` | Carpeta del front compilado, la que sirve `front/`. Se pasa a absoluta; no hace falta que exista | `back/public/browser` (`FRONT_POR_DEFECTO`) |
| `--token` | Token de esta ejecución. Solo para los tests: queda visible en `ps` y en el historial (ADR-07 de [ADR.md](ADR.md)) | Uno aleatorio (32 bytes en hexadecimal) |

`arranqueConfigDelProceso()` carga la configuración **una sola vez por proceso** de
`process.argv.slice(2)` y devuelve siempre el mismo objeto, para que el token generado sea único:
la usan `main.ts` y el `useFactory` de `ArranqueConfigModule`
(`src/config/arranque-config.module.ts`), que ofrece `ArranqueConfig` a la app. No es `@Global()`: lo
importa cada módulo que lo necesite (hoy, `AppModule`, `SeguridadModule`, `SpecModule`,
`VistaModule`, `PeticionModule` y `FrontModule`). Los e2e lo sustituyen con
`overrideProvider(ArranqueConfig)` y no leen los argumentos.

Sin `--panel`, el servidor arranca pero no tiene a quién mandar peticiones: `POST /api/Peticion` y
`GET /api/Agente` responden 409 (ver [`peticion/`](#peticion-hablar-con-el-agente)).

Quien normalmente lanza el servidor es el comando `start` (ver
[`ciclo-vida/`](#ciclo-vida-lanzar-y-parar-el-servidor)). A mano, tras `pnpm run build`,
`node dist/main.js --spec <ruta/spec.json> [--panel <id>]`; y con `pnpm run start` (`nest start`),
que lanza `main.ts`, los argumentos van sin `--` delante (pnpm lo pasaría tal cual): `pnpm run start --spec <ruta/spec.json> [--panel <id>]`.

## `spec/`: leer `spec.json` y su versión

`SpecModule` (`src/spec/spec.module.ts`) importa `ArranqueConfigModule`, declara `SpecController` y
exporta `SpecFileService`, para que lo use también quien escriba `spec.json` (`VistaModule`).
`AppModule` lo importa. Los endpoints y su contrato están en [API](../comun/api.md); ADR-01 de [ADR.md](ADR.md)
explica por qué el front consulta una versión.

- **`SpecController`** (`src/spec/spec.controller.ts`): solo HTTP. `GET /api/spec.json` devuelve
  `leer().json` y `GET /api/spec/version` devuelve `{ version }`, los dos con
  `Cache-Control: no-store`.
- **`SpecFileService`** (`src/spec/spec-file.service.ts`): lee `ArranqueConfig.spec` y da el JSON
  con su versión (ver [Versión](glosario.md)).
  - `leer()` hace `stat` y calcula la versión `<mtimeMs>-<size>`. Si es la de la última lectura
    buena devuelve la cacheada, sin releer ni parsear: así el polling cada 2 s sale barato.
    Si ha cambiado, lee y hace `JSON.parse`.
  - **Una lectura es buena** si parsea y la raíz es un objeto. Un JSON a medias (escritura en
    curso), vacío o válido pero que no es un objeto (`[]`, `null`, `42`…) no lo es, y tampoco un
    fichero que ya no existe: en esos casos `leer()` devuelve la última buena **con su versión**,
    para que el front no vea un salto ni un error. Un fichero que no parsea se anota en el log
    (`Logger.warn`) una vez por cada versión rota, no en cada consulta, y no se vuelve a parsear
    mientras no cambie.
  - Si todavía no hay ninguna lectura buena (el back arrancó con el fichero roto o sin él) lanza
    `ServiceUnavailableException`, un 503 con un mensaje que lleva la ruta y el motivo; el filtro lo
    responde como `{ mensajes }`. En cuanto el fichero es bueno, lo lee.
  - `version()` es la versión de `leer()`.
  - `invalidar()` hace que la siguiente `leer()` relea el fichero aunque fecha y tamaño no hayan
    cambiado (quien escriba `spec.json` lo llama después de escribir). Conserva la última buena
    como respaldo por si la relectura coge el fichero a medias.

La versión cambia tras `build`: cambia la fecha de modificación aunque el tamaño no.

## `vista/`: guardar lo que hace la persona

`VistaModule` (`src/vista/vista.module.ts`) importa `ArranqueConfigModule` y `SpecModule`, declara
`VistaController`, y exporta `VistaService`. `AppModule` lo importa. Es el único sitio del servidor
que escribe `spec.json`; por qué el back y no el front, en ADR-02 de [ADR.md](ADR.md). El contrato
del endpoint está en [API](../comun/api.md).

- **`VistaController`** (`src/vista/vista.controller.ts`): solo HTTP. `PATCH /api/vista` valida el
  cuerpo con `@Body({ schema })` y llama a `VistaService.aplicar`.
- **`cambiosVistaSchema`** (`src/vista/vista.schema.ts`): el esquema Zod del cuerpo, un
  `z.strictObject` con tres mapas opcionales, `revisado`, `pendiente` y `posiciones`. Las claves
  siguen los patrones de `vista` del schema JSON (`schema/spec.schema.json`) y las huellas son 8
  dígitos hexadecimales. Un valor `null` borra la entrada. Rechaza con 400 un cuerpo sin ninguno de
  los tres mapas y cualquier clave de más (también `fecha`: la pone el back). Los mensajes por
  defecto de Zod salen en inglés. Si el cuerpo trae una clave `__proto__`, el pipe de Nest la quita
  antes de validar, sin error.
- **`VistaService`** (`src/vista/vista.service.ts`): `aplicar(cambios)` devuelve `{ version }` y hace
  todo dentro de `conLock`:
  1. Relee `spec.json` **del disco**, no la caché de `SpecFileService`, para no pisar lo que
     acabe de escribir `build`. Si no es un objeto JSON válido, lanza un error y no escribe (el
     lock se libera igualmente; el filtro lo responde como 500).
  2. Fusiona los cambios en `vista`, que crea como última clave si falta. Si `vista` o uno de sus
     mapas no es un objeto lo trata como vacío. Para un mapa que `cambios` no menciona no hace
     nada.
  3. Escribe con `escribirAtomico` y `textoJson`, llama a `SpecFileService.invalidar()` y devuelve
     la versión del fichero escrito (la misma que dará después `GET /api/spec/version`).

  El resto del JSON y el orden de sus claves quedan como estaban. Cada mapa se fusiona así:
  - `revisado[clave] = { huella }` guarda `{ huella, fecha }` con la fecha de hoy, `AAAA-MM-DD` y
    **local** de la máquina.
  - `pendiente[S-nn | Q-nn] = { huella, decision, texto? }` guarda la decisión tal cual.
  - `posiciones[claveDiagrama] = { nodo: { x, y } }` **reemplaza** el mapa entero de ese diagrama.
  - `null` borra la entrada. Si se borra la última de un mapa, este queda `{}`.

  Las claves se guardan como propiedades propias (`Object.defineProperty`), no con `mapa[clave] = …`,
  para que una clave `__proto__` no cambie el prototipo del mapa.

## `peticion/`: hablar con el agente

`PeticionModule` (`src/peticion/peticion.module.ts`) importa `ArranqueConfigModule`, declara
`PeticionController` y `AgenteController`, y exporta `HerdrService`. `AppModule` lo importa. Los
endpoints y sus errores están en [API](../comun/api.md); qué es un panel y un agente, en el
[Glosario](glosario.md).

- **`PeticionController`** (`src/peticion/peticion.controller.ts`): solo HTTP. `POST /api/Peticion`
  (200, no 201) valida el cuerpo con `@Body({ schema })` y llama a
  `HerdrService.enviar(panel, mensaje)` con el panel del arranque, nunca uno del cuerpo. Si el
  servidor se arrancó sin `--panel` responde 409 sin llamar a herdr.
- **`peticionSchema`** (`src/peticion/peticion.schema.ts`): `z.object({ mensaje })` con
  `mensaje` = texto sin espacios en los extremos y de al menos un carácter. No es estricto (a
  diferencia del de `vista/`): una clave de más, como un `panel`, se ignora.
- **`AgenteController`** (`src/peticion/agente.controller.ts`): `GET /api/Agente` devuelve
  `{ panel }` de `ArranqueConfig`. No llama a herdr. Sin `--panel` responde 409.
- **`panelRequerido`** (`src/peticion/panel-requerido.ts`): lo que usan los dos controladores para
  leer el panel de `ArranqueConfig`; si es `null` lanza un `ConflictException` (409, que el filtro
  deja como `{ mensajes }`) con «El servidor se arrancó sin --panel: no hay agente al que mandar
  peticiones».
- **`comprobarAgente`** (`src/peticion/comprobar-agente.ts`): `comprobarAgente(panel)` pregunta con
  `HerdrService.agente` (instanciado a mano, con `ejecutarProceso`) y devuelve `null` si el panel
  tiene un agente (cualquiera) o el mensaje del problema («El panel X no existe o no tiene ningún
  agente», «No se pudo consultar herdr: …»). Lo usa `main.ts` al arrancar con `--panel`.
- **`HerdrService`** (`src/peticion/herdr.service.ts`): el único sitio que ejecuta `herdr`. Lanza el
  programa con los argumentos separados (`execFile`, sin shell, así que el mensaje no se interpreta)
  a través de la función `EjecutarProceso` que recibe inyectada con el token `EJECUTAR_PROCESO`
  (`src/peticion/ejecutar-proceso.ts`, que por defecto es `execFile` de `node:child_process`).
  - `enviar(panel, mensaje)` ejecuta `herdr agent prompt <panel> <mensaje>`, sin `--wait`. Si va
    bien devuelve `{ aviso }` con la salida estándar sin espacios en los extremos, o `{}` si queda
    vacía. Si falla, mira la salida de error: si contiene `agent_blocked` lanza un
    `ConflictException` (409) con «El agente está esperando un permiso; respóndele en herdr y vuelve
    a enviar.»; en cualquier otro caso (también si `herdr` no existe, `ENOENT`) un
    `BadGatewayException` (502) con la salida de error o, si está vacía, el mensaje del error.
  - `agente(panel)` ejecuta `herdr agent get <panel>` y devuelve `{ agente, estado }` (por ejemplo
    `claude` e `idle`), o `null` si herdr dice que no hay agente. La respuesta de herdr es
    `{"id":"cli:agent:get","result":{"agent":{"agent":"claude","agent_status":"idle","pane_id":…},"type":"agent_info"}}`:
    el nombre está en `result.agent.agent` y el estado en `result.agent.agent_status`. Un panel que
    no existe y un panel sin agente dan lo mismo: salida con código 1 y
    `{"error":{"code":"agent_not_found",…}}` por la salida de error, que se traduce en `null`. Otro
    fallo, o una respuesta que no es lo esperado, es un 502. Ningún endpoint lo usa: solo
    `comprobarAgente`, para comprobar al arrancar que el panel tiene un agente (ver
    [`main.ts`](#maints-y-appsetupts)).

Limitaciones conocidas de `enviar`: no hay tiempo máximo (`execFile` se llama sin `timeout`) y no
se ha comprobado qué hace herdr con un mensaje que empieza por `-` (podría tomarlo por una opción
suya).

## `seguridad/`: quién puede llamar

El back ejecuta `herdr` y escribe ficheros, y escucha en `127.0.0.1`: sin protección, cualquier web
abierta en el navegador podría llamarlo. `SeguridadModule` (`src/seguridad/seguridad.module.ts`)
importa `ArranqueConfigModule` y registra **dos guards globales** con `APP_GUARD` y `useExisting`
(así un test puede sustituirlos con `overrideProvider`). Los guards globales se ejecutan en el orden
en que se registran, y ese orden importa: primero `OriginGuard` y después `TokenGuard`, así que un
`Host` u `Origin` ajeno responde 403 aunque falte el token (no 401). `AppModule` lo importa. El
contrato visto desde fuera está en [API](../comun/api.md); qué es el token, en el
[Glosario](glosario.md).

- **`OriginGuard`** (`src/seguridad/origin.guard.ts`): la petición debe ir dirigida al propio
  servidor. El `Host` debe ser `127.0.0.1:<puerto>` o `localhost:<puerto>` (el puerto de
  `ArranqueConfig`; sin distinguir mayúsculas, que no cuentan en un nombre de host). Un dominio
  ajeno que resuelva a `127.0.0.1` (DNS rebinding) manda su propio `Host` y se rechaza. El `Origin`,
  si viene, debe ser exactamente `http://127.0.0.1:<puerto>` o `http://localhost:<puerto>`
  (`Origin: null` no lo es); sin `Origin` pasa (un GET del mismo origen, `curl`), porque el token ya
  protege. Falla con `ForbiddenException`: 403 con `{ mensajes }`.
  **Se aplica a todas las rutas y no respeta `@Publico()`**: el `index.html` que reparte el back
  lleva el token, y un `Host` ajeno también tiene que quedar fuera ahí.
- **`TokenGuard`** (`src/seguridad/token.guard.ts`): exige la cabecera `X-HM-Token` igual a
  `ArranqueConfig.token`, comparada con `crypto.timingSafeEqual` (que exige la misma longitud: una
  longitud distinta es que no coincide). Falta o no coincide: `UnauthorizedException`,
  401 con `{ mensajes: ['Falta el token o no es válido'] }`.
  **Está cerrado por defecto**: exige el token a todo lo que no lleve `@Publico()`, no solo a lo
  que cuelgue de `/api`. Mirar el prefijo de la ruta sería peor: `/API/spec.json` (Express no
  distingue mayúsculas en las rutas) lo esquivaría.
- **`@Publico()`** (`src/seguridad/publico.decorator.ts`): marca un controller o una ruta como sin
  token (solo quita el token, no `OriginGuard`). Hoy solo lo lleva `FrontController`; no se usa
  nunca en `/api`.

## `front/`: servir el front compilado

El back sirve el front en su mismo puerto, así que no hay CORS ni proxy (ver
[Arquitectura](../comun/arquitectura.md)). `FrontModule` (`src/front/front.module.ts`) importa
`ArranqueConfigModule` y declara `FrontController` y `FrontService`. Va **el último** en los
`imports` de `AppModule`: su ruta recoge todo lo que no tiene otra, y Nest registra las rutas en el
orden de los módulos.

- **`FrontController`** (`src/front/front.controller.ts`): `@Publico()` y un único `@Get('{*ruta}')`.
  Solo atiende `GET` (y `HEAD`); lo demás sin ruta es el 404 de siempre. Resuelve cada petición así:
  1. **`/api` y `/api/*`** (sin controller que los atienda, porque `FrontModule` es el último) →
     404 con `{ mensajes }`, no la página del front.
  2. **Un fichero que existe** en la carpeta del front → `res.sendFile` (con ETag, `304` y tipo de
     contenido; `dotfiles: 'deny'`).
  3. **Cualquier otra ruta** (`/`, `/datos/entidades`: las del router de Angular) → `index.html`
     con el token y `Cache-Control: no-store`.
  4. **Sin carpeta de front** → 503 con una página HTML que dice que hay que compilarlo
     (`cd lib/front && pnpm exec ng build`).
- **`FrontService`** (`src/front/front.service.ts`): la lógica sin HTTP.
  - `indexConToken()` lee `index.html` **del disco en cada petición** (con `ng build --watch`
    cambia mientras el back está arrancado) y mete `<meta name="hm-token" content="<token>">`
    justo después de `<head>`, con el token escapado. **`index.html` nunca sale crudo**: ni por
    esta ruta ni como fichero, porque `ficheroEstatico` lo descarta.
  - `ficheroEstatico(ruta)` devuelve la ruta relativa de lo que se puede servir tal cual, o
    `undefined` si no existe, es una carpeta, se sale de la carpeta del front (`..`), es un fichero
    oculto o es `index.html`.
  - `paginaSinFront()` es la página del 503.

**Por qué un controller propio y no `@nestjs/serve-static` o `useStaticAssets`.** Esos son
middleware de Express: no pasan por los guards, así que no podrían exigir (ni dejar de exigir) el
token con el mismo mecanismo, ni inyectarlo en el `index.html`, que necesita el token del arranque.
Con un controller `@Publico()` los estáticos siguen pasando por `OriginGuard` (que frena el DNS
rebinding también sobre ellos) y el `index.html` se sirve con el token.

**Por qué la ruta queda fuera del prefijo `api`.** `/` y `/datos/entidades` son páginas, no API.
`configureApp` lo hace con `setGlobalPrefix('api', { exclude: RUTAS_FUERA_DEL_PREFIJO })`, que
exporta `front.controller.ts`. La ruta `{*ruta}` va **escapada** en esa lista (`\{\*ruta\}`):
`exclude` compara el patrón como una expresión, y sin escapar `{*ruta}` casaría con todas las rutas
(también con `spec.json`, que perdería su prefijo).

El front compilado sale en `back/public/browser` (lo escribe `ng build` del front, ver
[Arquitectura del front](../front/arquitectura.md)); `--front` apunta a otra carpeta si hace
falta. `back/public/` está en `.gitignore`.

## `ciclo-vida/`: lanzar y parar el servidor

Lo que Claude usa para levantar y parar el back sin dejar procesos sueltos (el uso de los
comandos y sus mensajes están en [Comandos](cli.md)). No es un módulo de Nest: son funciones que
llama `cli.ts` y que corren **fuera** del servidor, en el proceso del comando.

- **`estado.ts`** (`src/ciclo-vida/estado.ts`): el fichero de estado y el de log.
  - `.human-markdown.json` (`rutaEstado`) va **junto al `spec.json`** (no en el directorio
    temporal del sistema) y guarda `{ pid, port, url }` (`EstadoServidor`): el PID del
    servidor, su puerto y la URL que se le da a la persona; el token no se guarda. Quien lo lee
    (`stop`, el siguiente `start`) sabe qué proceso es y cómo hablarle. Hay uno por `spec.json`.
  - `.human-markdown.log` (`rutaLog`) recibe la salida estándar y de error del servidor; es donde
    mirar si algo falla, y lo que `start` enseña si el servidor no llega a arrancar.
  - `escribirEstado` escribe con `escribirAtomico` (ver [`common/`](#common)); `leerEstado` da
    `null` si no existe **o no tiene la forma de un estado** (no es JSON, le falta un campo o lleva un
    `token`, de una versión anterior que lo guardaba): un estado ilegible se trata como «no arrancado»; `borrarEstado` no falla si no existe;
    `pidVivo(pid)` comprueba con la señal 0, sin molestar al proceso (un proceso de otro usuario,
    `EPERM`, también existe).
- **`start.ts`**: `start(opciones)` comprueba, lanza `dist/main.js` desacoplado con la
  configuración de arranque como argumentos (`--spec`, `--port`, y `--panel`, `--front` y `--token`
  solo si se le dieron; rutas absolutas) y escribe el estado cuando `GET /` responde. El entorno del
  servidor es el de `start`, sin variables propias de la app, y en Windows sale sin ventana de
  consola (`windowsHide`, ver [Comandos](cli.md)). No comprueba el agente: lo hace el
  servidor al arrancar. Reutiliza `esquemaPuerto`, `PUERTO_POR_DEFECTO` y `FRONT_POR_DEFECTO` de la
  configuración.
- **`stop.ts`**: `stop(opciones)` para el PID del estado (`SIGTERM`, y `SIGKILL` si no termina) y
  borra el estado. Siempre por PID.

Los pasos, mensajes y códigos de salida de cada comando, en [Comandos](cli.md).

## Errores y validación

Todo error responde `{ "mensajes": string[] }`, que es lo que lee `mensajesError()` del front. El
formato por defecto de Nest (`{ statusCode, message, error }`) no lo entiende. Lo garantizan dos
providers globales de `AppModule`, registrados con `APP_FILTER` y `APP_PIPE` para que reciban
inyección y también los vea el módulo de test:

- **`ErroresFilter`** (`src/common/errores.filter.ts`): una `HttpException` conserva su status y su
  mensaje (si es una lista, un mensaje por elemento): así el 503 de `SpecFileService` llega como
  `{ mensajes: ["No se puede leer … y no hay una versión buena anterior: …"] }`. Cualquier otro error es un 500 con
  `Error interno del servidor`: el detalle va al log, nunca al cliente.
- **`StandardSchemaValidationPipe`**, de `@nestjs/common`, con esquemas de Zod
  (`@Body({ schema })`). Un cuerpo inválido es un 400 con **un mensaje por campo** y la ruta del
  campo delante (`revisado.R-01.huella: …`).

Un controller que solo existe para probar esto se declara en el módulo de test
(`test/errores.e2e-spec.ts`), no en la aplicación.

## `common/`

Utilidades que importan los módulos que las necesitan; no es un módulo de Nest. Hoy son las dos con
las que se escribe `spec.json`, que pueden hacerlo a la vez dos procesos (el comando `build` y el
back, con `VistaService`):

- **`escribirAtomico(ruta, texto)`** (`src/common/escritura-atomica.ts`): ver
  [Escritura atómica](glosario.md). Escribe un temporal en la misma carpeta y lo renombra sobre
  `ruta`; si algo falla borra el temporal y `ruta` queda como estaba. En Windows el `rename` falla un
  momento con `EPERM`, `EBUSY` o `EACCES` si un antivirus o un lector tiene `ruta` abierta, así que
  ante esos tres errores se reintenta hasta 10 veces, esperando 50 ms × intento (50, 100, 150…), y
  luego se lanza el error; cualquier otro error se lanza al momento. Su tercer parámetro
  (`rename` y `esperar` sustituibles) existe solo para probar el reintento.
  `textoJson(valor)` da el texto con el que se escribe todo JSON (2 espacios y salto de línea final).
- **`conLock(rutaSpec, fn, opciones?)`** (`src/common/lock.ts`): ver [Lock](glosario.md). Ejecuta
  `fn` con el fichero `<rutaSpec>.lock` en exclusiva.
  - Lo crea con la bandera `wx` y el PID de quien lo tiene dentro, y lo borra al acabar `fn`,
    también si lanza.
  - Si ya existe, reintenta cada 50 ms hasta 5 s y luego lanza un error que dice qué lock es y quién
    lo tiene.
  - Si el PID del lock ya no existe, o el lock está vacío y tiene más de un segundo, es huérfano y
    se roba.

Se usan juntas: quien modifica `spec.json` lo hace dentro de `conLock`, lee el fichero **dentro**
del lock (para no pisar lo que haya escrito el otro) y lo escribe con `escribirAtomico` (así lo
hacen el comando [`build`](cli.md) y `VistaService`). Solo con
el renombrado atómico quedaría una ventana entre leer y escribir en la que se podría perder una
marca de la persona; solo con el lock, un lector podría ver el fichero a medias.

## Compilar y probar

Desde `/human-markdown/lib/back`:

| Comando | Qué hace |
|---------|----------|
| `pnpm run build` | `nest build`: compila a `dist/` (`tsconfig.build.json` deja fuera los `**/*.spec.ts`). Deja `dist/cli.js` (los comandos) y `dist/main.js` (el servidor que lanza `start`) |
| `pnpm test` | Unitarios: `src/**/*.spec.ts` |
| `pnpm run test:e2e` | e2e con supertest: `test/**/*.e2e-spec.ts` |
| `pnpm run lint` | oxlint |

Los e2e crean la app con `Test.createTestingModule({ imports: [AppModule] })`, sustituyen la
configuración con `overrideProvider(ArranqueConfig).useValue(...)` (no leen los argumentos del
proceso: construyen `new ArranqueConfig(spec, panel, port, token, front)`) y llaman a `configureApp(app)`. Como los guards son globales, toda llamada de un e2e pasa
por ellos: `test/helpers/token.ts` da `conHost(app)` (un cliente de supertest con el `Host`
`127.0.0.1:3000`, el del puerto de la configuración de prueba, porque supertest escucha en un
puerto al azar y `OriginGuard` lo rechazaría) y `conToken(app)` (lo mismo más `X-HM-Token` con el
token de prueba); `leerTokenDe(url)` saca el token de un servidor en marcha del `<meta name="hm-token">`
de su `GET /`; los tests de seguridad (`seguridad.e2e-spec.ts`, `origin.e2e-spec.ts`) comprueban
cada endpoint de `/api` sin token, con uno incorrecto y con el bueno. Los del front
(`test/front.e2e-spec.ts`) usan la carpeta `test/fixtures/front/` (un `index.html` mínimo y un
`main.js`) y no necesitan compilar el front. **No se debe ejecutar `prettier --write` sobre
`test/fixtures/`**: reformatea los fixtures y los rompe. Los de `spec/` (`test/spec.e2e-spec.ts`) apuntan la
configuración a una copia temporal de `test/fixtures/banco-cuentas/spec.json`, que reescriben o
rompen para comprobar la versión y la lectura tolerante. Los de `vista/` (`test/vista.e2e-spec.ts`)
hacen lo mismo con un `PATCH /api/vista`; sus unitarios incluyen una prueba de concurrencia:
muchas llamadas a `aplicar` a la vez y un `build`, sin que se pierda ninguna marca. Los de
`peticion/` (`test/peticion.e2e-spec.ts`) sustituyen `HerdrService` con
`overrideProvider(HerdrService)`, y los unitarios de `HerdrService` simulan la ejecución del
proceso con `EJECUTAR_PROCESO`: nunca se manda un prompt real a herdr. Solo `ejecutar-proceso.spec.ts`
ejecuta procesos de verdad, y lo hace con `node`.

Los e2e del CLI (`test/start.e2e-spec.ts`, `test/stop.e2e-spec.ts` y `test/cli.e2e-spec.ts`)
lanzan **procesos de verdad** (`node dist/cli.js …` y el servidor que arranca `start`), así que
necesitan `pnpm run build` hecho antes. Usan los helpers de `test/helpers/procesos.ts` (puertos
libres elegidos por el test, `lanzarCli`, `lanzarMain`, matar por PID), el front de
`test/fixtures/front/` y un `herdr` falso, `test/fixtures/bin/herdr`, que va el primero en el `PATH`: responde
a `agent get` según `HM_FAKE_HERDR_AGENTE` (`claude`, `otro` o `ninguno`; es una variable del herdr falso, no de la app) y a `agent prompt`
guardando sus argumentos en el fichero de `HM_FAKE_HERDR_PROMPT_FILE`. `cli.e2e-spec.ts` recorre el
uso real: `build`, `start`, lectura de la especificación, `PATCH /api/vista`, `POST /api/Peticion`
al herdr falso, un `build` nuevo que conserva la vista y `stop`; siempre para el servidor al final,
por PID. `lanzarCli` quita del entorno las `HM_*` heredadas y, solo para el comando `start`, añade
`--front` con el front de los tests (`build` y `stop` no lo conocen); `lanzarMain` lanza
`node dist/main.js` directo con los argumentos que se le den. Como el estado no guarda el token, las
llamadas a `/api` lo sacan del servidor con `leerTokenDe(url)`, o lo fijan con `start --token`.
`start.e2e-spec.ts` cubre también un panel sin agente (el servidor sale y `start` cuenta el motivo
con las últimas líneas del log), un panel con un agente que no es `claude`, el arranque sin
`--panel` (sin consultar herdr y con el 409 de `POST /api/Peticion` y `GET /api/Agente`) y el
servidor lanzado directo sin `--spec`. Los unitarios de `ciclo-vida/` (`estado.spec.ts`, `stop.spec.ts`) usan ficheros
temporales y procesos de usar y tirar.
