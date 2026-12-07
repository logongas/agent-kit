---
description: Back NestJS que sirve el spec.json y el front, guarda lo que revisa la persona, manda las peticiones al agente por herdr y convierte spec.md en spec.json; lo levanta y lo para Claude con comandos, y el front se entera de los cambios por polling.
sources:
  - resource: /agents_wiki/comun/arquitectura.md
  - resource: /agents_wiki/dominio/peticion-de-cambio.md
  - resource: /agents_wiki/dominio/revisado.md
  - resource: /agents_wiki/dominio/flujo-de-trabajo.md
---

# Back NestJS de human-markdown

Construir `back/`: un servidor NestJS local que hace de puente entre el front Angular, el fichero `spec.json` y el agente (Claude Code en herdr), más los comandos con los que Claude lo levanta, lo para y regenera `spec.json` desde `spec.md`.

## Intención

- **Problema.** El front ya está construido (fases 0 a 5) pero no tiene back. Carga `GET /api/spec.json` de un mock en `front/public/api/`, guarda lo revisado, las posiciones de los diagramas y las decisiones de pendientes solo en `localStorage` (la wiki dice que debe ir en `spec.json`: `revisado.md`, regla 4), y `POST /api/Peticion` no tiene nadie detrás. Un navegador no puede ejecutar `herdr`.
- **Cómo se usa.** Quien trabaja es **Claude**, no la persona: un skill le dice que existe human-markdown, y es él quien levanta el servidor cuando lo necesita, edita `spec.md`, regenera `spec.json` y para el servidor. La persona solo mira el navegador, revisa y pide cambios con el robot 🤖.
- **Problema de fondo: cada petición al agente puede cambiar cualquier parte de la especificación.** Hoy el front carga una sola vez el JSON entero y no se entera de nada más. El back tiene que dejar que el front detecte el cambio y vuelva a leer todo.
- **Al acabar.** Existe `back/` con tests; `start` / `stop` / `build` funcionan desde la línea de comandos; el front (adaptado en la última fase) detecta que Claude ha cambiado el `spec.json`, guarda lo que revisa la persona a través del back y manda peticiones al panel de herdr que recibió el back al arrancar; hay un skill que explica a Claude cómo usarlo todo; la wiki lo documenta.

## Contexto

### Qué hay hoy (comprobado leyendo el código)

- **Front** (`/human-markdown/front/src/app`):
  - `api/api.ts`: `API_BASE_URL = '/api'`, `apiUrl()` y `mensajesError()` (lee `error.mensajes[]`, luego `error.mensaje`, y si no `status statusText`).
  - `api/spec/spec-api.ts`: `getSpec()` = `httpResource` de `GET /api/spec.json`. Es la única lectura.
  - `api/peticion/peticion-api.ts`: `POST /api/Peticion` con `{panel?, mensaje}` y respuesta `{aviso?}`.
  - `core/spec/spec.service.ts`: el modelo `Especificacion` es un `computed` del recurso; si el JSON cambia se rehace entero y se repinta todo.
  - No hay `reload()`, polling, SSE, websockets ni interceptores. Tampoco proxy ni environments.
  - Lo que guarda la persona está en `localStorage`: `hs-revisado:<proyecto>/<modulo>`, `hs-pendiente:…`, `hs-layout:…/<claveDiagrama>` y `hs-ask-pane`. `core/vista/exportar.service.ts` lo fusiona en `vista` y lo descarga a mano.
  - `mlt-recurso` (`shared/ui/componentes/recurso/`) envuelve el menú y el `router-outlet`: muestra `mlt-cargando` mientras carga.
  - `httpResource` sin `defaultValue`: `value()` falla si hay error; `SpecService` comprueba `hasValue()`.
  - La huella de revisado del front es FNV-1a de `JSON.stringify(pieza)` (`core/spec/referencias.ts`, `modelo.ts`), **distinta** de la del prototipo (FNV-1a del texto markdown). Las marcas hechas con el prototipo no valen para el front.
- **Wiki** (`/agents_wiki/human-markdown/`): `comun/arquitectura.md` ya prevé «Back: Node.js con NestJS 12 que envía prompts a herdr y obtiene el JSON»; `front/arquitectura.md` dice que `api/` refleja una carpeta por controller (`Peticion`, `spec.json`). No hay `back/` ni `comun/api.md`.
- **No existe `back/`** en el repo (solo `front/`, `agents_plans/`, `agents_wiki/`).
- **Prototipo `human-spec`** (`/home/logongas/Documentos/desarrollo/human-spec/`): no tiene servidor HTTP. Lo reutilizable:
  - `prototipos/src/hs-core.js` (1131 líneas, un IIFE): el parser puro (≈ 400 líneas) es `parseSpec` (líneas 269-311) con los `parsers` por tipo de bloque (137-267: actor, entidad, accion, regla, caso-uso, escenario, estados, diagrama, breadboard, wireframe) y helpers (13-135). Solo de `indexModel` hacen falta `accionesDe` y `escenariosDe`. No se porta nada de DOM, `localStorage`, wireframes, popovers ni «pedir cambios».
  - `prototipos/md2json.mjs` (156 líneas): `mdToJson` mapea el modelo al JSON (`clean` quita vacíos, `textoDeSeccion`, `campo()`, `operacion()`, `paso()`, fusión de pantallas wireframe + breadboard, escenarios anidados en su caso de uso) y **conserva `vista`** del spec.json previo (`{...clean(out), vista: vista || {}}`).
  - `prototipos/FORMATOS.md` (318 líneas): formato de `spec.md` (front-matter, tabla de requisitos, supuestos/preguntas, bloques con tipo) y de spec.json/`vista`.
  - `prototipos/spec.schema.json` (478 líneas, JSON Schema 2020-12, `additionalProperties:false`).
  - **Caso de prueba de oro**: `examples/banco-cuentas/spec/spec.md` (946 líneas) → `spec.json` (2710 líneas); el generador del prototipo da una salida idéntica a ese JSON.
  - `enviar-prompt.js`: `execFile('herdr', ['agent','prompt', panel, texto, ('--wait')])`; el panel es un id tipo `w11:p2`.
  - Defectos del parser a corregir en el portado: un bloque `regla` suelto lanza `TypeError`; un bloque desconocido se ignora sin avisar; no valida nada (ids duplicados, referencias rotas, enums); el schema exige `estados`, `supuestos` y `preguntas` pero `clean` los descarta si están vacíos; emite `$schema` con ruta relativa fija a un fichero que no está en este repo.
  - El prototipo describía (sin implementar) la seguridad: escuchar solo en 127.0.0.1, comprobar `Origin`, token aleatorio inyectado en el HTML.
  - Formato del mensaje al agente (`askPrompt`, y su versión actual en `front/src/app/core/peticion/peticion.ts`): cuatro líneas (`[human-markdown] Petición de cambio desde «…» (<url>)`, fuente de verdad, `Dónde: …`, `Petición: …`). Lo construye el front; el back solo lo reenvía.
- **Skills de Nest** del proyecto (`/.claude/skills/nestjs*`): `nest new` crea un proyecto ESM con Vitest; imports relativos acaban en `.js`; no se usa `tsx`; DTOs/esquemas por feature; validación con Zod y `StandardSchemaValidationPipe`; un módulo por feature, sin `@Global()` ni `SharedModule`.

### Modelo de funcionamiento

```
Claude ──start/stop/build──▶ comandos del back
Claude ──edita──▶ spec.md ──build──▶ spec.json
Front ──GET /api/spec/version cada 2 s──▶ Back ──▶ fecha+tamaño de spec.json
Front ──si cambió: GET /api/spec.json──▶ Back
Front ──PATCH /api/vista──▶ Back ──escribe `vista` en spec.json──▶ (lock + atómico)
Front ──POST /api/Peticion──▶ Back ──herdr agent prompt <panel> "<texto>"──▶ Claude
```

## Diseño

### Comandos (los usa Claude)

| Comando | Qué hace |
|---|---|
| `start --spec <ruta/spec.json> --panel <id herdr> [--port N]` | Lanza el back en segundo plano, espera a que responda y escribe `.human-markdown.json` junto al spec.json con `pid`, `port`, `url` y `token`. Imprime la URL. Puerto fijo por defecto, `--port` lo cambia; falla si está ocupado. |
| `stop --spec <ruta/spec.json>` | Lee `.human-markdown.json`, para el proceso por su PID y borra el fichero. |
| `build --spec <ruta/spec.json>` | Convierte el `spec.md` de la misma carpeta y con el mismo nombre en spec.json, valida con el schema, conserva `vista` y escribe atómicamente. Si hay errores no escribe nada y los imprime en texto para que Claude los corrija. |

### Endpoints (prefijo `/api`)

| Endpoint | Detalle |
|---|---|
| `GET /api/spec.json` | La especificación completa. No cambia respecto al contrato actual del front. |
| `GET /api/spec/version` | `{ version }`, derivada de fecha de modificación y tamaño de spec.json. Es lo que consulta el polling cada 2 s. |
| `PATCH /api/vista` | `{ revisado?, pendiente?, posiciones? }`, cada uno un mapa clave→valor; un valor `null` borra la entrada. Relee spec.json bajo lock, fusiona, escribe atómicamente y devuelve `{ version }` para que el front no se recargue por su propia escritura. |
| `POST /api/Peticion` | `{ mensaje }` (sin `panel`: lo fija el arranque). Ejecuta `herdr agent prompt <panel> "<mensaje>"`. Devuelve `{ aviso? }`. Si herdr rechaza (agente esperando un permiso, `agent_blocked`), 409 con `{ mensajes }`. |
| `GET /api/Agente` | `{ panel }`, para enseñar el agente destino (solo lectura) en el diálogo. |

- **Errores**: filtro global de excepciones que responde `{ mensajes: string[] }` (el formato por defecto de Nest, `{statusCode, message, error}`, no lo entiende `mensajesError()` del front).
- **Seguridad**: escucha solo en 127.0.0.1; cada llamada a `/api/*` debe llevar el token (cabecera) y un `Origin`/`Host` del propio servidor; el token es aleatorio por arranque y el back lo inyecta en el `index.html` que sirve. Los estáticos no llevan token.
- **Servir el front**: el propio back sirve el build de Angular (`front/dist/...`) y hace fallback a `index.html` (con el token) para las rutas del router; un solo puerto, sin CORS.
- **Versión y polling**: el back no necesita aviso de Claude. Lee spec.json validando que es JSON; si falla al parsear (lectura a medias) conserva la última versión buena.
- **Escritura** (`build` y `PATCH /api/vista`): ambos toman el mismo fichero `.lock`, releen spec.json justo antes de escribir y escriben a un temporal que renombran.

### Estructura de `back/` (NestJS 12, ESM, Vitest, Zod)

```
back/
├─ package.json, nest-cli.json, tsconfig*.json
├─ schema/spec.schema.json         copia del schema, sin $schema relativo
├─ test/                           e2e (supertest) y fixtures (banco-cuentas)
└─ src/
   ├─ main.ts                      arranque del servidor (lee la config)
   ├─ cli.ts                       start | stop | build (node:util parseArgs)
   ├─ app.module.ts
   ├─ config/                      ArranqueConfig: --spec, --panel, --port, token (Zod)
   ├─ spec/                        SpecModule: SpecController, SpecService, SpecFileService
   ├─ conversion/                  ConversionModule: parser/ (un fichero por bloque),
   │                               MarkdownToSpecService, SpecValidatorService (ajv)
   ├─ vista/                       VistaModule: VistaController, VistaService, schemas Zod
   ├─ peticion/                    PeticionModule: PeticionController, AgenteController,
   │                               HerdrService (execFile), schemas Zod
   ├─ seguridad/                   TokenGuard, OriginGuard, TokenService
   ├─ front/                       FrontController (index.html con token), estáticos
   └─ common/                      filtro de errores {mensajes}, escritura atómica, lock
```

- Un módulo por feature; controllers solo HTTP; la lógica en services; `HerdrService` aísla el `execFile` para poder simularlo en los tests; `AppModule` importa los módulos; ningún `@Global()` ni `SharedModule`.
- `common/` no es un módulo: son utilidades (funciones/clases) que importan los módulos que las necesitan.
- Guards, filtro y pipe globales registrados como providers `APP_GUARD`, `APP_FILTER`, `APP_PIPE` (reciben inyección y los ve el módulo de test).
- Validación de cuerpos con Zod (`@Body({ schema })`, `StandardSchemaValidationPipe`).
- Imports relativos con `.js`; no se importan como `import type` las clases inyectadas.

### Fases

Cada fase se planifica en detalle cuando se vaya a implementar (como se hizo con el front); aquí solo su objetivo.

1. **Andamio.** `nest new` en `back/` (ESM + Vitest), configuración de arranque validada, `AppModule` vacío que arranca; script de build y de test.
2. **Conversión.** Portar el parser puro y `mdToJson` a TypeScript (un fichero por bloque, modelo tipado, sin los campos solo de huella); validar con ajv (`Ajv2020`) y fallar con errores claros (bloque desconocido, `regla` suelto, ids duplicados, referencias rotas, enums); conservar `vista`; escritura atómica con `.lock`. Tests: golden con `banco-cuentas` (spec.md → spec.json idéntico) y unitarios por bloque. Comando `build`.
3. **Spec y versión.** `GET /api/spec.json` y `GET /api/spec/version`; lectura tolerante a escrituras a medias.
4. **Vista.** `PATCH /api/vista` con fusión bajo lock; tests de concurrencia con el comando `build`.
5. **Petición.** `POST /api/Peticion`, `GET /api/Agente`, `HerdrService`; mapeo de `agent_blocked` a 409; filtro de errores `{mensajes}`.
6. **Seguridad y front estático.** Token, Origin, escucha en 127.0.0.1; servir `front/dist` con `index.html` e inyección del token.
7. **Ciclo de vida.** Comandos `start` y `stop` con `.human-markdown.json`; prueba real de arranque, petición con `curl` y parada.
8. **Skill para Claude.** `SKILL.md` que le dice que existe human-markdown y cuándo/cómo usar `start`, `build` y `stop`, y qué hacer con los errores de `build`.
9. **Adaptar el front.** Polling de versión cada 2 s con recarga de `spec.json`; guardar revisado/posiciones/pendientes con `PATCH /api/vista` en lugar de `localStorage` (y `exportar` deja de ser necesario); quitar el campo de panel del diálogo y mostrar el agente de `GET /api/Agente`; enviar el token; quitar el mock `public/api/spec.json`; comprobar que `mlt-recurso` no tapa la pantalla durante la recarga; prueba de extremo a extremo con el navegador.

## Decisiones

Todas tomadas con el usuario en esta conversación.

1. **Proyecto nuevo**, carpeta propia, no continúa el plan del front.
2. **Quien lo maneja es Claude**: levanta y para el servidor con comandos y regenera spec.json; hay un skill que se lo explica. Al levantarlo le pasa como mínimo el spec.json y el id del panel de herdr.
3. **El front se entera de los cambios por polling cada 2 s** de una URL de versión (fecha de modificación y tamaño de spec.json); si cambia, vuelve a leer todo. *Candidata a ADR* en `back/ADR.md`: no websocket ni SSE (el servidor lo arranca y para Claude y el polling se recupera solo cuando vuelve a levantarse; app local de un solo usuario; solo se tocaría si hace falta cambio instantáneo, y entonces SSE antes que websocket).
4. **Claude no avisa al back** de que cambió spec.json: el back lo detecta solo.
5. **El back es el único que escribe lo que hace la persona** (`vista`: revisado, posiciones y pendientes) en spec.json, por petición del front (`PATCH /api/vista`). *Candidata a ADR* en `back/ADR.md`: no `localStorage`, que contradice `revisado.md` regla 4 y se pierde al cambiar de navegador.
6. **Claude convierte spec.md en spec.json ejecutando el comando `build`** (parser portado a TypeScript); el back solo sirve el fichero. spec.md está en la misma carpeta y con el mismo nombre que spec.json. *Candidata a ADR*: no se reutiliza `hs-core.js` con `vm`, ni lo escribe Claude a mano, ni el back vigila spec.md.
7. **`build` valida con el schema y falla con errores claros**, sin escribir spec.json si hay errores (así el front nunca recibe un JSON roto). *Candidata a ADR* en `back/ADR.md`.
8. **El back sirve el front** en un solo puerto (sin CORS ni segundo proceso).
9. **El panel de herdr lo recibe el back al arrancar**; el front deja de pedirlo.
10. **Seguridad**: 127.0.0.1 + comprobación de `Origin` + token aleatorio por arranque inyectado en el HTML.
11. **Ciclo de vida**: comandos `start` / `stop` con fichero de estado `.human-markdown.json` junto al spec.json (pid, puerto, url, token).
12. **Puerto fijo** con `--port` opcional.
13. **Concurrencia**: `.lock` compartido entre el comando y el back, relectura del spec.json antes de escribir y escritura atómica (temporal + rename).
14. **El skill de Claude entra en el plan** (fase 8) y **la adaptación del front también** (fase 9).
15. **Estructura de carpetas, clases y endpoints** (y `GET /api/Agente`, `PATCH /api/vista` con `null` para borrar, 409 para `agent_blocked`): los ha propuesto Claude por encargo del usuario y los ha aprobado.

## Documentación

Al aplicar el plan hay que actualizar la wiki (`/agents_wiki/human-markdown/`):

- `index.md`: añadir las páginas nuevas.
- `comun/arquitectura.md`: el back sirve también el front y el flujo de comandos de Claude; polling de versión; quién escribe spec.json.
- `comun/api.md` (nueva): contrato front↔back (endpoints, formato de errores `{mensajes}`, token, versión).
- `back/arquitectura.md` (nueva): carpetas de `back/src`, módulos, comandos `start`/`stop`/`build`, `.human-markdown.json`, lock y escritura atómica.
- `back/glosario.md` (nuevo): términos propios del back (versión, vista, panel, lock…).
- `back/ADR.md` (nuevo), con las decisiones 3, 5, 6 y 7:
  - **ADR-01 · El front detecta los cambios por polling de una versión, no por websocket ni SSE.** Contexto: el agente puede cambiar cualquier parte de la especificación. Decisión: `GET /api/spec/version` cada 2 s y recarga completa. Descartado: websocket (bidireccional innecesario, reconexión a mano), SSE (conexión abierta y más código), parches parciales (referencias cruzadas). Consecuencias: retraso de hasta 2 s; el front se recupera solo si el back se reinicia.
  - **ADR-02 · El back es el único que escribe `vista` en spec.json.** Descartado: `localStorage`. Consecuencias: lock y escritura atómica compartidos con `build`.
  - **ADR-03 · spec.json lo genera un comando que Claude ejecuta, con el parser portado a TypeScript.** Descartado: reutilizar `hs-core.js` con `vm`, que Claude escriba el JSON a mano, que el back vigile spec.md.
  - **ADR-04 · `build` valida y no escribe si hay errores.**
- `front/arquitectura.md` y `front/ADR.md`: lo que cambie al adaptar el front (sin `localStorage` de revisado/pendiente/posiciones, polling, token, sin panel en el diálogo).
- `dominio/revisado.md` y `dominio/peticion-de-cambio.md`: solo si cambia algo que cuenten (el agente destino lo fija el arranque, no la persona).

## Dudas pendientes

No se han hablado con el usuario; hay que cerrarlas al planificar la fase correspondiente:

- **Número de puerto por defecto** (decidido: fijo con `--port` opcional, pero no cuál).
- **Schema**: qué hacer con `estados`, `supuestos` y `preguntas` cuando están vacíos (emitir arrays vacíos o relajar el schema) y con `$schema` (omitirlo o apuntar al copiado en `back/schema/`); `SpecMarca.fecha` (opcional en el front, obligatoria en el schema).
- **Atributos desconocidos de una regla**: el prototipo los ignora; al validar, ¿error, aviso o se conservan?
- **Cabecera del token** (nombre) y cómo la lee el front (meta tag o variable global inyectada en `index.html`).
- **¿Solo paneles de herdr cuyo agente sea `claude`?** (el prototipo lo preveía) y cómo se comprueba.
- **Dónde vive el skill** (`.claude/skills/human-markdown/SKILL.md` del proyecto o en `~/.claude`) y cómo localiza Claude el comando (ruta de `back/dist/cli.js`).
- **Cómo se compila y se entrega el front** para que el back lo sirva (`front/dist/...` con `ng build`; ruta configurable).
- **Mock del front**: qué hacer con `front/public/api/spec.json` en desarrollo cuando no haya back (¿se borra o se deja para tests?).
- **Migración**: las marcas ya guardadas en `localStorage` no se trasladan (decisión implícita: ver «Fuera de alcance»); confirmar si hay algo que migrar.
- **Si el filtro `{mensajes}` debe cubrir también los errores de validación de Zod** con un mensaje por campo.

## Descartado

- **Websocket** para avisar al front: bidireccional innecesario y reconexión manual cuando Claude reinicia el back.
- **SSE**: válido, pero más código y conexión abierta; el polling basta para una app local de un solo usuario.
- **Cambios parciales (patch) hacia el front**: demasiado complejo por las referencias cruzadas entre piezas.
- **Que Claude avise al back** de cada cambio: un paso más que puede olvidar.
- **Seguir con `localStorage`** para revisado, posiciones y pendientes: contradice la wiki y se pierde al cambiar de navegador.
- **Reutilizar `hs-core.js` con `vm`**: JS de navegador sin tipos y difícil de testear.
- **Que Claude escriba spec.json a mano**: frágil, el JSON es muy grande.
- **Que el back vigile spec.md y regenere**: dos ficheros que vigilar y una responsabilidad más.
- **`ng serve` aparte con proxy** como forma normal de uso: dos procesos y dos puertos.
- **Puerto libre aleatorio**: se prefirió puerto fijo con `--port` opcional.
- **Estado en el directorio temporal del sistema**: se prefiere junto al spec.json.
- **Sin bloqueo (solo rename atómico)**: deja una ventana donde una marca de la persona se puede perder.
- **Sin seguridad o solo 127.0.0.1**: el back puede ejecutar herdr y escribir ficheros.

## Fuera de alcance

- La integración con herdr más allá de enviar prompts (listar paneles, leer la salida del agente, esperar a que termine con `--wait`).
- Migrar a `spec.json` las marcas que la persona ya tenga en `localStorage`.
- Cambios en el formato de la especificación, en el parser más allá de portarlo y validarlo, o en el prototipo `human-spec`.
- Autenticación de usuarios o uso remoto del back (solo local, 127.0.0.1).
- Despliegue, empaquetado como binario o publicación del paquete.
- El diseño (`design.md`) y sus vistas: el back solo trata `spec.json`.
