---
description: Los comandos del back (node dist/cli.js) - build (de dónde lee, qué escribe, formato de los errores, cómo trata la vista previa y el lock), start (qué comprueba y en qué orden, cómo lanza el servidor en segundo plano con sus argumentos, el panel opcional, .human-markdown.json y .human-markdown.log) y stop (SIGTERM, SIGKILL y qué hace sin servidor), con sus códigos de salida y por qué corren sin arrancar Nest
---

# Comandos del back

`back/src/cli.ts` es el comando con el que el agente (Claude) maneja el back: genera `spec.json` a
partir de `spec.md` (`build`), levanta el servidor en segundo plano (`start`) y lo para (`stop`).
Tras `pnpm run build` del back, desde `/human-markdown/lib`, se lanza con:

```bash
node back/dist/cli.js build --spec <ruta/spec.json>
node back/dist/cli.js start --spec <ruta/spec.json> [--panel <id>] [--port N] [--front <carpeta>] [--token <t>]
node back/dist/cli.js stop  --spec <ruta/spec.json>
```

Instalado, se lanza con la orden `human-markdown.sh <comando> ...` (`human-markdown.cmd` en
Windows), que ejecuta el `cli.js` de la app compilada (ver
[Arquitectura](../comun/arquitectura.md#cómo-se-instala-y-se-compila)).

El orden normal de uso de Claude es `start` → editar `spec.md` y `build` las veces que haga falta →
`stop`. `main(argv)` (exportado) ejecuta el comando con los argumentos sin `node` ni el script y
**devuelve** el código de salida; no llama a `process.exit`. Solo si el módulo es el que lanza
`node` (y no un `import` de un test) pone `process.exitCode` con ese valor. Por eso `cli.spec.ts`
lo prueba llamando a `main` con ficheros temporales. Una opción o un comando desconocido, o una
opción obligatoria que falta, escriben el error y el texto de uso en `stderr` y salen con 1.

Ningún comando crea una app de Nest en su propio proceso: son de un solo uso. `build` instancia a
mano sus servicios; `start` y `stop` solo usan ficheros y procesos (`start` lanza el servidor de Nest
como otro proceso).

## `build`

La conversión en sí está en [Conversión](conversion.md); aquí, lo que hace el comando alrededor.
Por qué existe y por qué falla sin escribir, en ADR-03 y ADR-04 de [ADR.md](ADR.md).

### Entrada y salida

- **Entrada**: `--spec` es la ruta del `spec.json` (existente o no). El `spec.md` es el de la
  **misma carpeta y con el mismo nombre** (`proyecto/spec.json` lee `proyecto/spec.md`).
- **Salida**: reescribe `spec.json` entero y escribe `spec.json generado` en `stdout`.
- **Errores**: todos van a `stderr`, uno por línea y sin escribir nada:
  - los del `spec.md` (parseo y semántica): `spec.md:<línea>: <mensaje>`;
  - los del schema: `ruta/en/el/json: mensaje`;
  - `No existe <ruta del spec.md>`, y los de uso (falta `--spec`, opción o comando desconocidos,
    con el texto de uso).
- **Código de salida**: 0 si ha generado; 1 en cualquier error, también si no se pudo tomar el lock.

### Qué hace

Instancia a mano `MarkdownToSpecService`, `SpecSemanticaService` y `SpecValidatorService` (sin
`NestFactory`) y:

1. Convierte y valida sin `vista`, **sin tomar el lock**: los errores del `spec.md` no dependen de
   la `vista`, y así no se bloquea nada por un markdown roto. Si hay errores, los escribe y sale con 1.
2. Toma el lock del `spec.json` (`conLock`). **Dentro**, relee la `vista` del `spec.json` actual,
   vuelve a convertir con ella, valida con el schema y escribe con `escribirAtomico`. Se relee
   dentro del lock para no pisar lo que el back haya guardado de la persona entretanto. Ver `common/`
   en [Arquitectura del back](arquitectura.md).

Si el `spec.json` anterior no existe, no es JSON o su `vista` no es un objeto, no hay `vista` que
conservar y se genera con `{}`. Si es un objeto pero con una forma que el schema no admite, es un
error del schema, sale con 1 y no escribe: es mejor avisar que perder en silencio el trabajo de la
persona.

## `start`

`src/ciclo-vida/start.ts`. Levanta el servidor (`dist/main.js`, el de `pnpm run start:prod`) como un
proceso aparte, desacoplado del comando, para que siga vivo cuando `start` termina. Imprime solo la
URL (`http://127.0.0.1:<puerto>/`) por `stdout` y sale con 0. El token no se imprime ni queda en el
[fichero de estado](glosario.md): `start` no lo conoce, lo genera el servidor y solo lo lleva el
`index.html` que sirve.

- **`--spec`** es obligatorio. Opcionales: **`--panel`** (sin él, el servidor arranca sin agente y
  las peticiones al agente dan 409; ver [API](../comun/api.md)), **`--port`** (3000 por defecto, el
  mismo `esquemaPuerto` que valida el servidor), **`--front <carpeta>`** (la del front compilado;
  `back/public/browser` por defecto) y **`--token <t>`**, solo para los tests: se reenvía tal cual
  al servidor para fijar su token (queda visible en `ps` y en el historial del shell); sin él, el
  servidor genera uno (ADR-07 de [ADR.md](ADR.md)).
- **Comprobaciones, en este orden**, cada una con un mensaje claro por `stderr` y código 1, sin
  lanzar nada:
  1. **Ya arrancado**: si hay estado y su PID vive, error con la URL (`Ya está arrancado en …`).
     Un estado cuyo PID ya no existe, o que no se puede leer (incluido el que lleva un `token`, de
     una versión anterior), se borra y se sigue. Va primero para que un segundo `start` diga «ya arrancado» y no «puerto ocupado».
  2. **`--port`** válido (entero de 1 a 65535).
  3. **El `spec.json` existe** (si no: «ejecuta antes `build`»).
  4. **El puerto está libre** en `127.0.0.1` (se abre y se cierra).
  5. **El front está compilado**: `index.html` en la carpeta de `--front` o, si no se dio, en
     `back/public/browser`; si no, dice que se compile con `cd lib/front && pnpm exec ng build`.

  `start` no consulta a herdr: si hay `--panel`, quien comprueba que el panel tiene un agente
  (cualquiera, no solo `claude`) es el servidor al arrancar, y si no lo tiene sale con 1 (ver
  [Arquitectura del back](arquitectura.md)); `start` lo cuenta con las últimas líneas del log (ver
  «Espera»).
- **Lanzamiento.** Ejecuta `main.js` con los argumentos del servidor (la configuración de arranque
  de [Arquitectura del back](arquitectura.md)): `--spec` y `--port` siempre, y `--panel`, `--front` y
  `--token` solo si se le dieron, con las rutas ya absolutas. `detached`, `unref` y
  `windowsHide: true` (en Windows, sin él el servidor abriría una ventana de consola que la persona
  tendría que dejar abierta; en Linux no tiene efecto), con el entorno de `start` y su salida
  estándar y de error en `.human-markdown.log` junto al `spec.json` (se sobrescribe en cada
  arranque). No genera ningún token: el servidor genera el suyo, salvo que se le diera `--token`.
- **Espera.** Hasta 10 s a que `GET /` (público, sin cabeceras) responda 200. Eso prueba que el
  servidor escucha y sirve el front, no que lea el `spec.json`. Si el proceso termina antes, o no
  responde a tiempo, lo mata, enseña las últimas 20 líneas del log (con el motivo, por ejemplo que
  el panel no tiene agente) y sale con 1, sin escribir el estado.
- **Estado.** Cuando responde, escribe `.human-markdown.json` con `{ pid, port, url }`
  (`escribirEstado`, escritura atómica). El PID es el del servidor, no el del comando.

## `stop`

`src/ciclo-vida/stop.ts`. Lee el estado junto al `spec.json` y para el servidor **por su PID**
(nunca por el nombre del proceso, para no matar otros `node`).

- **Sin estado** (o ilegible, que borra; también lo es el de una versión anterior que guardaba un
  `token`, así que no para ese servidor y hay que cerrarlo a mano una vez): escribe `no estaba arrancado` y sale con 0. No es un
  error: dejar parado lo que ya estaba parado es lo que se pedía.
- **PID vivo**: `SIGTERM` y espera hasta 5 s a que desaparezca; si no, avisa por `stderr` y manda
  `SIGKILL` con otros 5 s. Si ni así muere, sale con 1 **conservando** el estado (el servidor
  sigue ahí y hay que poder volver a intentarlo).
- **PID muerto**: no hay nada que parar.
- Al final borra el estado, escribe `parado` y sale con 0. No necesita que exista el `spec.json`.

`SIGTERM` cierra el servidor de forma ordenada (sin dejar un `.lock` suelto) porque `main.ts` llama
a `app.enableShutdownHooks()`.

## Límites conocidos

- Ni `start` ni `stop` comprueban que el PID guardado sea de verdad el del servidor: si el
  servidor murió por su cuenta y el sistema reutilizó ese PID para otro proceso, `stop` lo
  pararía y `start` creería que sigue arrancado. Es un riesgo conocido y no se ha tratado.
- Hay un estado por `spec.json` (carpeta), no por puerto: dos `spec.json` en carpetas distintas
  pueden tener cada uno su servidor, en puertos distintos.
