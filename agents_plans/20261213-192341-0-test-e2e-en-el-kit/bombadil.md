---
description: Cómo se usa Bombadil (property-based testing de interfaces web, de Antithesis) en la receta test-online-long-running del justfile (scripts/test-online-long-running.sh, sin argumentos) - qué es, cómo se instala, cómo se escribe la especificación (propiedades, extractores, acciones y acciones propias), cómo se lanza y se depura una violación (traza, reproduce, inspect, trace, shrink), lo aprendido en secretaria-virtual (login con cookies, clics en elementos no semánticos, espera mientras la SPA carga, noConsoleErrors con contexto, tope de violaciones) y cómo queda la receta en un proyecto del kit.
sources:
  - resource: use-just.md
---

# Bombadil: los tests exploratorios de `test-online-long-running`

## Intención

[`use-just.md`](use-just.md) deja en el contrato del `justfile` la receta
`test-online-long-running`: tests exploratorios, sin guion, contra la app
arrancada, que pueden durar horas. Este documento dice con qué se hacen
(Bombadil), cómo se escribe y se lanza su especificación y cómo se depura lo
que encuentra, para que todos los proyectos del kit lo hagan igual y un agente
pueda implementar `test-online-long-running` (que en la plantilla está
`sin_implementar`) en un proyecto nuevo sin volver a averiguarlo.

Sale de dos fuentes:

- **El manual de Bombadil**: <https://antithesishq.github.io/bombadil/> (v0.9.0;
  hay versión en texto plano en `browser/bombadil-manual.txt`).
- **`secretaria-virtual`**, que ya tenía los tests exploratorios con Bombadil
  0.8.1, en la receta `test-explore` de antes del contrato (en el contrato
  pasa a ser `test-online-long-running`): `scripts/test-explore.sh`, `src/test/explore/spec.ts`,
  `src/test/explore/login-cookies.mjs` y `src/test/explore/usuarios-demo.mjs`.

## Qué es Bombadil

Property-based testing (fuzzing) de interfaces web, de Antithesis. En vez de
describir casos concretos, como un `.spec.ts` de Playwright, se describen
**propiedades** que la app tiene que cumplir siempre, y Bombadil recorre la
app al azar con un Chrome que maneja él buscando un estado que las incumpla.

Funciona en bucle:

1. Extrae el estado del navegador.
2. Comprueba todas las propiedades en ese estado y apunta las violaciones.
3. Elige al azar una acción posible en ese estado y la hace.
4. Espera al siguiente evento (navegación, cambio del DOM o un tiempo).
5. Vuelve al paso 1.

Encaja con lo que el contrato pide a `test-online-long-running`: no hay guion
que mantener, encuentra lo que nadie pensó en probar (secuencias raras,
tiempos, entradas extrañas) y puede correr todo el tiempo que se le dé.

Se complementa con los demás tests contra la app, no los sustituye: el smoke
(`test-online-fast`) y los e2e de [`diseno.md`](diseno.md) (`test-online-slow`)
comprueban que un caso concreto da el resultado esperado; Bombadil, que nada
se rompe por el camino.

## Instalación

- **En el proyecto**, como dependencia de desarrollo de npm (es como lo tiene
  `secretaria-virtual`, y así se tienen también los tipos de TypeScript para
  la especificación):

  ```bash
  npm install --save-dev @antithesishq/bombadil
  ```

  Se lanza con `npx bombadil ...`. El paquete trae el binario (`bombadil-linux-x64`).
- Otras formas (no las usa el kit): el binario de la release de GitHub en
  `~/.local/bin`, la imagen de Docker `antithesishq/bombadil`, Nix o la acción
  de GitHub `antithesishq/bombadil-action`.
- Corre en Linux y macOS. Usa **Chrome o Chromium** por el protocolo CDP
  (con WebDriver BiDi, experimental, también Firefox y Ladybird).

## Cómo se lanza

```bash
npx bombadil browser test [OPCIONES] <URL> [spec.ts]
```

- **`<URL>`**: donde empieza. Sin `--allow-url`, no sale del esquema, host y
  puerto de esa URL.
- **`[spec.ts]`**: la especificación. Sin ella usa las propiedades y acciones
  por defecto.

Las opciones que importan para `test-online-long-running`:

| Opción | Para qué |
|---|---|
| `--headless` | Sin ventana: siempre en `test-online-long-running` (agentes, VM, fábrica) |
| `--time-limit 5m` | Cuánto explora (`s`, `m`, `h`, `d`). Sin ella, hasta Ctrl-C |
| `--exit-on-violation` | Para en la primera violación |
| `--output-path .run/bombadil-trace.bin` | La traza (con capturas). La carpeta tiene que existir |
| `--output-path-overwrite` | Sin ella, no sobrescribe una traza que ya existe |
| `--cookie NOMBRE=VALOR` | Cookies que pone en el navegador antes de empezar (la sesión) |
| `--header CLAVE=VALOR` | Cabecera en todas las peticiones (p. ej. `Authorization`) |
| `--allow-url <patrón>` | Dónde puede ir, si la app tiene más de un origen |
| `--reproduce <traza>` | Repite una ejecución anterior en vez de explorar |
| `--no-sandbox` | Chromium sin sandbox (puede hacer falta como root, en una VM) |
| `--no-screenshots` | Más rápido, pero la traza no lleva capturas (0.9.0) |

**Códigos de salida**: 0 si acaba bien (también al llegar a `--time-limit`),
1 si hay otro error (también un uso incorrecto) y **2 si ha encontrado alguna
violación**. Las violaciones tienen prioridad sobre los errores.

Al acabar, Bombadil imprime las órdenes `inspect` y `--reproduce` con las que
se mira y se repite esa ejecución.

## La especificación

Un módulo ES en TypeScript (o JavaScript) que **exporta propiedades y
generadores de acciones**. Bombadil usa **todo lo que exporta el módulo de
arriba, y solo eso**: lo que no se exporta no existe para él, y lo que se
exporta se usa (si se reexportan los `clicks` por defecto y además unos
filtrados, se usan los dos).

### Los valores por defecto

Son exactamente lo que se usa sin `spec.ts`:

```ts
export * from "@antithesishq/bombadil/browser/defaults";
```

- **Propiedades** (`.../browser/defaults/properties`): `noHttpErrorCodes`
  (ninguna respuesta 4xx o 5xx), `noUncaughtExceptions`,
  `noUnhandledPromiseRejections` y `noConsoleErrors` (nada en la consola con
  nivel error).
- **Acciones** (`.../browser/defaults/actions`): `clicks` (enlaces, controles
  de formulario, etiquetas y roles ARIA clicables), `inputs` (escribe texto o
  pulsa una tecla en el campo con el foco), `scroll`, `back`, `forward`,
  `reload`, `navigation` (las tres anteriores), `waitOnce`; en 0.9.0, además,
  `hovers` y `viewports`.
- Para quedarse con una parte, se reexportan por su nombre en vez de con `*`.

### Extractores

`extract` corre **dentro del navegador** en cada estado y devuelve algo
serializable a JSON. Devuelve una celda: su valor del estado actual está en
`.current`.

```ts
const titulo = extract((state) => state.document.title || "");
```

`state` lleva `document`, `window`, `navigationHistory` (con `current.url` y
`current.title`), `errors`, `console` (los `warn` y `error`, con su
`stackTrace`), `lastAction`, `resources` y `mediaQueries`. Una celda se
transforma con `.map`.

### Propiedades

Una propiedad es una fórmula de lógica temporal, y su nombre de exportación es
el que sale en el informe, así que tiene que decir qué comprueba.

- `always(x)`: `x` se cumple en este estado y en todos los siguientes. Es la
  más habitual (un invariante).
- `eventually(x)`: `x` se cumple en este o en algún estado siguiente; con
  `.within(5, "seconds")`, en ese plazo.
- `next(x)`: `x` se cumple en el estado siguiente.
- `now(x)`: convierte una condición en fórmula, para combinarla con `.and`,
  `.or`, `.implies` y `.not()` (o `not(x)`).
- A los operadores se les pasa una función sin argumentos (se evalúa en cada
  estado), no un booleano.

```ts
import { always, now, eventually } from "@antithesishq/bombadil";
import { extract } from "@antithesishq/bombadil/browser";

const error = extract((s) => s.document.querySelector(".error")?.textContent ?? null);

// Un mensaje de error desaparece en menos de 5 segundos.
export const elErrorDesaparece = always(
    now(() => error.current !== null).implies(
        eventually(() => error.current === null).within(5, "seconds"),
    ),
);
```

Hay propiedades opcionales en `.../browser/extras/resources`:
`noResourceLeak({ metric, growthLimit, windowMillis })`, para fugas de memoria
o de nodos del DOM (mejor `dom_nodes` o `js_event_listeners` que el heap, que
es ruidoso).

### Acciones

Un generador devuelve, en cada estado, las acciones **posibles en ese
estado** (si no hay ninguna, `[]`), y Bombadil elige una al azar.

```ts
export const clicCanvas = actions(() =>
    canvas.current ? [{ Click: canvas.current }] : [],
);
```

- Acciones: `Click`, `DoubleClick` y `Hover` (con `fingerprint` y `point`),
  `TypeText`, `PressKey`, `Scroll`, `MouseDrag`, `SetFileInputFiles`,
  `SetViewport`, `Back`, `Forward`, `Reload` y `Wait`.
- El `fingerprint` de un elemento se saca con `getFingerprint(elemento)`
  dentro de un extractor.
- `weighted([[10, back], [1, forward]])` da más peso a unas que a otras.
- Un generador se adapta con `.filter`, `.map` y `.flatMap` (con `isAction`
  para saber qué acción es) y se activa solo en algunos estados con
  `.when(() => ...)`. Si se filtra uno por defecto, se exporta solo el
  filtrado.

**Acciones propias**: `registerCustomAction(nombre, async (document, window,
...args) => {...})` corre en el navegador con el DOM a mano. Sirven para pasar
rápido un paso de varios pasos (un login, un aviso de cookies). Se generan
llamando a la función que devuelve, con sus argumentos, desde un `actions`.

### Imports

La especificación puede importar otros módulos y paquetes de npm (no los que
usan módulos de Node: el entorno es limitado) y ficheros con atributos de
import: `with { type: "json" }`, `"text"` o `"binary"`. `secretaria-virtual`
lo usa para leer los usuarios directamente del XML de datos de demo.

## Depurar una violación

Con la traza (`--output-path`) y **las mismas opciones** que la ejecución
original:

- **`bombadil trace <traza>`**: los estados con su acción, URL y violaciones,
  en la terminal. Con `--json`, un JSON por estado; con `--state 40..50`, solo
  esos; con `--screenshots <carpeta>`, la captura de cada estado. **Es lo que
  usa un agente**: no necesita abrir nada.
- **`bombadil browser test --reproduce <traza> <URL> [spec.ts]`**: repite las
  mismas acciones. No está garantizado: si diverge, falla.
- **`bombadil browser inspect <traza>`**: una app web con las acciones, la
  línea de tiempo, las capturas de antes y después de cada acción y las
  violaciones. Para la persona (`--no-open` y `--port` si no hay navegador).
- **`bombadil browser shrink --trace <traza> <URL> [spec.ts]`** (experimental):
  busca una traza más corta que incumpla la misma propiedad (`--property` si
  hay varias).

## Lo aprendido en `secretaria-virtual`

Una app de Axelor (SPA con React), con login. Su `test-explore` (el futuro
`test-online-long-running`) lleva estos ajustes, que valen para cualquier
proyecto parecido:

1. **Entrar antes de explorar, con cookies.** `login-cookies.mjs` entra con
   Playwright, saca las cookies de la sesión (`NOMBRE=VALOR`, una por línea) y
   el script se las pasa a Bombadil con un `--cookie` por cada una. Así la
   exploración empieza dentro de la app y no se gasta el tiempo en el login.
2. **Volver a entrar si se cierra la sesión.** Los clics pueden caer en
   «Cerrar sesión». En vez de prohibirlo, una acción propia (`entrar`), que
   solo se genera con el formulario de login a la vista (`.when`), entra con un
   usuario de demo al azar (al ser Bombadil quien elige, se reproduce con la
   traza). En React no basta con cambiar `value`: hay que usar el *setter*
   nativo de `HTMLInputElement` y lanzar el evento `input`.
3. **Solo usuarios que se pueden usar.** La lista sale de los datos de demo, sin
   `admin` ni los usuarios reservados para otros tests. La regla está en un
   solo módulo (`usuarios-demo.mjs`), que usan el login y la especificación.
4. **Clics en elementos no semánticos.** `clicks` solo ve HTML semántico, y
   Axelor hace clicables `div`, `span`, `li`, `td` y `tr` con
   `cursor: pointer`. Un extractor los busca (dentro del viewport, de al menos
   4×4 px y como mucho 60, para no hacer lento cada estado) y una acción
   `axelorClicks` hace clic en su centro.
5. **Esperar mientras la SPA no ha pintado nada.** El `Wait` por defecto es de
   ~1 s y la app tarda más, así que Bombadil se quedaba sin acciones («no
   actions available»). `waitWhileEmpty` devuelve `Wait` mientras no hay nada
   clicable.
6. **`noConsoleErrors` propio, con contexto.** El de por defecto solo da el
   mensaje. El propio da también la pantalla (URL, título, diálogos abiertos),
   la última acción y las primeras líneas del stack. Bombadil imprime al
   violarse las celdas que lee la propiedad, así que basta con leer
   `contexto.current` dentro de ella.
7. **Tope de violaciones.** Bombadil para en la primera violación
   (`--exit-on-violation`) o sigue hasta el tiempo límite, sin término medio.
   El script lo lanza en segundo plano (`setsid`), cuenta las líneas
   `was violated` del log cada 2 s y, si pasan de `max_violaciones` (10), lo
   para con `SIGINT` a todo el grupo de procesos.
8. **Resumen al acabar.** El log entero queda en `.run/bombadil.log` y la
   traza en `.run/bombadil-trace.bin`. Por la salida, solo los bloques de cada
   violación (sin los `WARN`), el número de violaciones y cuántas hay de cada
   propiedad y de cada mensaje.
9. **Nunca arranca la app**: si no responde en el puerto, falla y dice que se
   lance antes `start`, como pide el contrato.

Su receta admite argumentos, todos opcionales: `minutos` (5), `seguir` (`no`:
para en la primera violación; `si`: sigue hasta el tope), `usuario` y
`contrasena` (si no se dan, uno de demo al azar). En el contrato las recetas
no tienen argumentos, así que al pasarla a `test-online-long-running` hay que
quitárselos (ver abajo).

## Cómo queda en un proyecto del kit

- **`just test-online-long-running` lanza Bombadil**, siempre `--headless`,
  contra la URL del front (`front_url` de `scripts/lib/comun.sh`, la misma que
  da `info`), con la especificación del proyecto.
- **El código va en `scripts/test-online-long-running.sh`**, que en la
  plantilla de [`use-just/`](use-just/) solo lleva `exigir_app_arrancada` y
  `sin_implementar`. Implementarlo es cambiar `sin_implementar` por el
  lanzamiento de Bombadil; lo común sale de `scripts/lib/comun.sh`. Un agente
  solo lo hace cuando una tarea se lo pide (lo dice `k-just`).
- **Nunca arranca la app**: `exigir_app_arrancada` falla si no está y dice que
  se lance antes `start`.
- **Sin argumentos**, como todas las recetas del contrato: explora con los
  valores por defecto del script. Si la persona quiere otro plazo, seguir tras
  la primera violación o entrar con un usuario concreto, se hace una receta
  suya en `justfile.extension` que llame al mismo script cambiándole esos
  valores con variables de entorno (los agentes no la usan).
- **La especificación es del proyecto**, en la carpeta de sus tests (en
  `secretaria-virtual`, `src/test/explore/spec.ts`), con lo que haga falta para
  entrar (cookies o una acción propia). Empieza reexportando los valores por
  defecto y se ajusta a la app cuando la exploración se atasca o da falsos
  positivos (errores esperados, clics que no ve).
- **Todo lo que deja va en `.run/`**: `.run/bombadil.log` y
  `.run/bombadil-trace.bin`, que se sobrescribe en cada ejecución.
- **Sale con 0 solo si no hay ninguna violación**, y dice en la salida cuántas
  hay y de qué propiedades, y dónde está la traza. Como la salida y los
  códigos de salida son parte del contrato, no cambian de un proyecto a otro.
- **En la red de la Software Factory** es la última receta de test, tras
  `test-online-fast` y `test-online-slow`, con su propio plazo en el
  `brain.json`; la red para en el primer fallo, así que una violación la para
  (y después va `stop`).
- `@antithesishq/bombadil` va en las dependencias de desarrollo del proyecto,
  con la versión fijada (la traza solo se reproduce con la misma versión y las
  mismas opciones).

## Decisiones

- **Bombadil para `test-online-long-running`**: no hay que escribir ni
  mantener casos, y busca justo lo que los e2e no cubren.
- **La receta no tiene argumentos**: lo pide el contrato
  ([`use-just.md`](use-just.md)); las variantes de la persona van en
  `justfile.extension`.
- **Desde npm, en el proyecto**: da los tipos para la especificación, la
  versión queda fijada en el `package.json` y no hay nada que instalar en la
  máquina ni en la VM aparte de Chrome.
- **La sesión se abre antes, con cookies**, y la especificación vuelve a entrar
  si se cierra: explorar el login no es el objetivo.
- **Siempre con traza en `.run/`**: sin ella, una violación no se puede
  mirar ni repetir.

## Dudas pendientes

- **Cuánto explora**: en la red de la Software Factory el plazo de
  `test-online-long-running` lo pone el `brain.json` (un plazo por receta,
  [`use-just.md`](use-just.md)), pero el `--time-limit` lo pone el script, y
  la receta no tiene argumentos. Falta decidir el valor por defecto y si el
  plazo del `brain.json` tiene que ser mayor que él o la receta explora hasta
  que la fábrica la para (y entonces qué cuenta como «pasa»).
- **Parar en la primera violación o seguir** (y con qué tope) por defecto,
  que es lo que harán siempre los agentes y la red.
- **Nombres de las variables de entorno** con las que una receta de
  `justfile.extension` cambia el plazo, el tope o el usuario.
- **Chrome en la VM de agent-sandbox**: comprobar qué Chrome usa Bombadil allí
  (el de Playwright, el del sistema o `CHROME`) y si hace falta `--no-sandbox`.
- **Versión**: `secretaria-virtual` usa la 0.8.1 y el manual es de la 0.9.0
  (añade `--no-screenshots`, `hovers`, `viewports` y `fuzz` con Quest).
  Decidir cuál se fija.

## Descartado

- **Escribir a mano casos para `test-online-long-running`**: eso son los e2e
  (`test-online-slow`).
- **Argumentos en la receta** (`minutos`, `seguir`, `usuario`, `contrasena`,
  como en `secretaria-virtual`): el contrato no los admite.
- **`bombadil browser fuzz`** (muchas ejecuciones cortas en paralelo, con
  Quest para guiarlas): experimental y necesita un servicio externo; por ahora
  basta con una ejecución de `test`.
- **Explorar también el login**: se gasta el tiempo en un formulario y no
  dentro de la app.
- **Prohibir los clics en «Cerrar sesión»**: es parte de la app y puede
  romperse; se vuelve a entrar con una acción propia.

## Fuera de alcance

- Escribir la especificación de un proyecto concreto: cada proyecto la ajusta
  a su app.
- La red de seguridad de la Software Factory: va en su propio plan
  ([`use-just.md`](use-just.md)).
