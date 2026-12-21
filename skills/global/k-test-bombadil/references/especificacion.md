# La especificación

Lo lee quien escribe o cambia una spec de Bombadil.

Una spec es un módulo ES en TypeScript que **exporta propiedades y generadores de acciones**.
Bombadil usa **todo lo que exporta el módulo, y solo eso**: lo que no se exporta no existe para él, y
lo que se exporta se usa (si se reexportan los `clicks` por defecto y además unos filtrados, se usan
los dos).

## El bucle

1. Extrae el estado del navegador.
2. Comprueba todas las propiedades en ese estado y apunta las violaciones.
3. Elige al azar una de las acciones que ofrecen los generadores en ese estado y la hace.
4. Espera al siguiente evento (navegación, cambio del DOM o un tiempo).
5. Vuelve al paso 1.

## Los valores por defecto

Lo que se usa sin spec:

```ts
export * from "@antithesishq/bombadil/browser/defaults";
```

- **Propiedades** (`@antithesishq/bombadil/browser/defaults/properties`): `noHttpErrorCodes`
  (ninguna respuesta 4xx o 5xx), `noUncaughtExceptions`, `noUnhandledPromiseRejections` y
  `noConsoleErrors` (nada en la consola con nivel error).
- **Acciones** (`@antithesishq/bombadil/browser/defaults/actions`): `clicks` (enlaces, controles de
  formulario, etiquetas y roles ARIA clicables), `inputs` (escribe o pulsa una tecla en el campo con
  el foco), `scroll`, `back`, `forward`, `reload`, `navigation` (las tres anteriores), `waitOnce`.
- Para quedarse con una parte se reexportan por su nombre en vez de con `*`. Es lo normal en cuanto
  la spec se ajusta a la app (ver [`explorar.md`](explorar.md)).

## Extractores

`extract` corre **dentro del navegador** en cada estado y devuelve algo serializable a JSON. Su valor
en el estado actual está en `.current`.

```ts
import { extract } from "@antithesishq/bombadil/browser";

const guardando = extract((s) => s.document.querySelector("[data-testid=guardando]") !== null);
```

`state` lleva `document`, `window`, `navigationHistory` (con `current.url` y `current.title`),
`errors`, `console` (los `warn` y `error`, con su `stackTrace`), `lastAction`, `resources` y
`mediaQueries`. Un extractor se transforma con `.map`.

Para una app con varias pantallas, **un solo extractor que describe la pantalla en JSON** (hay login,
qué diálogos hay abiertos, el estado del registro, los campos visibles con su valor) y que usan todas
las acciones y propiedades (ver [`explorar.md`](explorar.md)).

## Propiedades

Una propiedad es una fórmula de lógica temporal. **Su nombre de exportación es el que sale en el
informe**: tiene que decir qué comprueba.

- `always(x)`: `x` se cumple en este estado y en todos los siguientes. La más habitual (invariante).
- `eventually(x)`: `x` se cumple en este o en algún estado siguiente; con `.within(10, "seconds")`,
  en ese plazo. Sin plazo, si la ejecución acaba sin cumplirse, es una violación: sirve para el
  objetivo de una spec por rol.
- `next(x)`: `x` se cumple en el estado siguiente.
- `now(x)`: convierte una condición en fórmula, para combinarla con `.and`, `.or`, `.implies` y
  `.not()`.
- A los operadores se les pasa **una función sin argumentos** (se evalúa en cada estado), no un booleano.

```ts
import { always, eventually, now } from "@antithesishq/bombadil";

// En pantalla nunca se pinta un valor mal calculado.
export const sinNaNNiUndefined = always(() => !/\bNaN\b|\bundefined\b|\[object Object\]/.test(texto.current));

// El «Guardando...» desaparece en menos de 10 segundos.
export const guardarTermina = always(
    now(() => guardando.current).implies(eventually(() => !guardando.current).within(10, "seconds")),
);
```

Al violarse, Bombadil imprime el valor de las celdas que lee la propiedad. Para dar contexto basta con
leer un extractor dentro de ella (ver «`noConsoleErrors` con contexto» en [`explorar.md`](explorar.md)).

Hay propiedades opcionales en `@antithesishq/bombadil/browser/extras/resources`:
`noResourceLeak({ metric, growthLimit, windowMillis })`, para fugas (mejor `dom_nodes` o
`js_event_listeners` que el heap, que es ruidoso).

## Acciones

Un generador devuelve, en cada estado, **las acciones posibles en ese estado** (si no hay ninguna,
`[]`), y Bombadil elige una al azar entre todas las de todos los generadores.

```ts
import { actions } from "@antithesishq/bombadil/browser";

export const esperarSiVacia = actions(() => (clicables.current.length === 0 ? ["Wait" as const] : []));
```

- Acciones: `Click`, `DoubleClick` y `Hover` (con `fingerprint` y `point`), `TypeText`, `PressKey`,
  `Scroll`, `MouseDrag`, `SetFileInputFiles`, `SetViewport`, `Back`, `Forward`, `Reload` y `Wait`.
- El `fingerprint` de un elemento se saca con `getFingerprint(elemento)` dentro de un extractor.
- `.when(() => ...)` activa el generador solo en algunos estados. Es la pieza clave para guiar la
  exploración.
- `.filter`, `.map` y `.flatMap` adaptan un generador (`isAction` dice qué acción es). Si se filtra
  uno por defecto, se exporta solo el filtrado.
- **El peso de una acción es cuántas veces aparece en la lista**: repetirla la hace más probable.
  `weighted([[10, a], [1, b]])` hace lo mismo entre generadores.

## Acciones propias

`registerCustomAction(nombre, async (document, window, ...args) => {...})` corre **dentro de la
página** con el DOM a mano. Devuelve una función: se genera la acción llamándola con sus argumentos
desde un `actions`.

```ts
import { actions, registerCustomAction } from "@antithesishq/bombadil/browser";

const pulsarBoton = registerCustomAction("pulsarBoton", async (document, window, texto: string) => {
    const boton = Array.from(document.querySelectorAll<HTMLButtonElement>("button"))
        .find((b) => b.getBoundingClientRect().width > 0 && (b.textContent ?? "").trim() === texto);
    boton?.click();
    await new Promise((resolve) => setTimeout(resolve, 500));
});

export const guardar = actions(() => [pulsarBoton("Guardar")]).when(() => pantalla.current.formularioAbierto);
```

- **La función se serializa** para ejecutarse en la página: tiene que ser **autocontenida**. No puede
  usar funciones ni constantes del módulo; sus pequeños helpers (`esperarHasta`, `visible`) se
  repiten dentro de cada una.
- Los argumentos son los datos variables (texto, campo, semilla): así la misma acción vale para
  muchas pantallas y la traza guarda qué se eligió.
- Sirven para pasos que con acciones sueltas casi nunca salen (un login, un recorrido de menú con
  animaciones, un desplegable que carga del servidor): la acción espera a cada elemento antes de
  pulsar el siguiente.

## Imports

La spec puede importar otros módulos del proyecto (un `comun.ts` con lo que comparten las specs) y
paquetes de npm que no usen módulos de Node, y ficheros con atributos de import:
`with { type: "json" }`, `"text"` o `"binary"` (por ejemplo, leer los usuarios de los datos de demo).
