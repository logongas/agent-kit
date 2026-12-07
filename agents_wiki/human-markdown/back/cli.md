---
description: Los comandos del back (node dist/cli.js) - build (de dónde lee, qué escribe, formato de los errores, cómo trata la vista previa y el lock), start (qué comprueba y en qué orden, cómo lanza el servidor en segundo plano, .human-markdown.json y .human-markdown.log) y stop (SIGTERM, SIGKILL y qué hace sin servidor), con sus códigos de salida y por qué corren sin arrancar Nest
---

# Comandos del back

`back/src/cli.ts` es el comando con el que el agente (Claude) maneja el back: genera `spec.json` a
partir de `spec.md` (`build`), levanta el servidor en segundo plano (`start`) y lo para (`stop`).
Tras `npm run build` del back se lanza con:

```bash
node back/dist/cli.js build --spec <ruta/spec.json>
node back/dist/cli.js start --spec <ruta/spec.json> --panel <id> [--port N]
node back/dist/cli.js stop  --spec <ruta/spec.json>
```

El orden normal de uso de Claude es `start` → editar `spec.md` y `build` las veces que haga falta →
`stop`. `main(argv)` (exportado) ejecuta el comando con los argumentos sin `node` ni el script y
**devuelve** el código de salida; no llama a `process.exit`. Solo si el módulo es el que lanza
`node` (y no un `import` de un test) pone `process.exitCode` con ese valor. Por eso `cli.spec.ts`
lo prueba llamando a `main` con ficheros temporales. Una opción o un comando desconocido, o una
opción obligatoria que falta, escriben el error y el texto de uso en `stderr` y salen con 1.

Ningún comando crea una app de Nest en su propio proceso: son de un solo uso. `build` instancia a
mano sus servicios; `start` y `stop` solo usan ficheros, procesos y `HerdrService` (`start` lanza
el servidor de Nest como otro proceso).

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

`src/ciclo-vida/start.ts`. Levanta el servidor (`dist/main.js`, el de `npm run start:prod`) como un
proceso aparte, desacoplado del comando, para que siga vivo cuando `start` termina. Imprime solo la
URL (`http://127.0.0.1:<puerto>/`) por `stdout` y sale con 0. El token no se imprime: solo queda
en el [fichero de estado](glosario.md).

- **`--spec`** y **`--panel`** son obligatorios; **`--port`** es opcional (3000 por defecto, el
  mismo `esquemaPuerto` que valida `HM_PORT`).
- **Comprobaciones, en este orden**, cada una con un mensaje claro por `stderr` y código 1, sin
  lanzar nada:
  1. **Ya arrancado**: si hay estado y su PID vive, error con la URL (`Ya está arrancado en …`).
     Un estado cuyo PID ya no existe, o que no se puede leer, es de un servidor muerto: se borra y
     se sigue. Va primero para que un segundo `start` diga «ya arrancado» y no «puerto ocupado».
  2. **`--port`** válido (entero de 1 a 65535).
  3. **El `spec.json` existe** (si no: «ejecuta antes `build`»).
  4. **El panel tiene un agente `claude`**: `HerdrService.agente` (`herdr agent get <panel>`). Panel
     inexistente o sin agente, otro agente distinto de `claude`, o herdr que no responde, son
     errores distintos. Es lo único que consulta a herdr; no manda ningún prompt.
  5. **El puerto está libre** en `127.0.0.1` (se abre y se cierra).
  6. **El front está compilado**: `index.html` en `HM_FRONT` (si está en el entorno) o en
     `back/public/browser`; si no, dice que se compile con `cd front && npx ng build`.
- **Lanzamiento.** Genera un token nuevo (`randomBytes(32)` en hexadecimal) y ejecuta `main.js`
  con `HM_SPEC`, `HM_PANEL`, `HM_PORT` y `HM_TOKEN` (la configuración de arranque de
  [Arquitectura del back](arquitectura.md)), `detached` y `unref`, con su salida estándar y de error
  en `.human-markdown.log` junto al `spec.json` (se sobrescribe en cada arranque).
- **Espera.** Hasta 10 s a que `GET /api/spec/version` con el token responda 200. Si el proceso
  termina antes, o no responde a tiempo, lo mata, enseña las últimas 20 líneas del log y sale con 1,
  sin escribir el estado.
- **Estado.** Cuando responde, escribe `.human-markdown.json` con `{ pid, port, url, token }`
  (`escribirEstado`, escritura atómica). El PID es el del servidor, no el del comando.

## `stop`

`src/ciclo-vida/stop.ts`. Lee el estado junto al `spec.json` y para el servidor **por su PID**
(nunca por el nombre del proceso, para no matar otros `node`).

- **Sin estado** (o ilegible, que borra): escribe `no estaba arrancado` y sale con 0. No es un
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
