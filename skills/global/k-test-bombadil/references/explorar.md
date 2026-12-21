# Que la exploración llegue lejos

Lo lee quien escribe o cambia una spec y quien investiga por qué la exploración se atasca. Sale de
`secretaria-virtual` (Axelor, SPA con React y login), pero vale para cualquier app parecida.

## Al azar no se pasa de la superficie

Con las acciones por defecto, Bombadil prueba bien la pantalla en la que está, pero **casi nunca
completa un flujo de varios pasos**: crear un registro, rellenar un formulario entero y enviarlo, y
menos un flujo que pasa por varios usuarios (en `secretaria-virtual`, un expediente lo crea el
alumno, lo verifica el administrativo y lo firman el secretario y el director). Lo que no se alcanza
no se prueba.

Por eso hay dos clases de spec:

- **`spec.ts`, exploración libre**: los valores por defecto con los ajustes de abajo. Prueba la
  navegación y las pantallas sueltas con un usuario cualquiera.
- **`spec-<rol>.ts`, una por rol cuyo flujo hay que recorrer**: entra siempre con ese usuario y guía
  la exploración hacia un objetivo.

## Una spec por rol, guiada por la pantalla

1. **Un extractor describe la pantalla** en JSON: si se ve el login, los diálogos abiertos, el estado
   del registro abierto, los botones visibles, los campos visibles con su valor, los mensajes de
   error. Va en un `comun.ts` que comparten todas las specs.
2. **Cada acción solo se ofrece cuando tiene sentido**, con `.when` sobre ese extractor: «abrir el
   trámite» sin registro en pantalla, «rellenar» en «Entrada de datos», «firmar y presentar» en
   «Pendiente de presentación», «aceptar» con un diálogo abierto.
3. **Lo que se elige es al azar, pero con semilla**: los valores de los campos y el orden en que se
   rellenan salen de una semilla que es argumento de la acción. Bombadil elige la semilla, así que la
   traza se reproduce. Nunca `Math.random()` dentro de una acción.
4. **El objetivo es una propiedad `eventually`** sin plazo: si se acaba el tiempo sin llegar, es una
   violación. Así una spec que se atasca no pasa en verde sin haber probado nada.
5. **Al llegar al objetivo, se espera**: una variable del módulo recuerda que ya se logró y una acción
   devuelve solo `Wait`, para no crear más registros.

```ts
import { eventually } from "@antithesishq/bombadil";
import { actions } from "@antithesishq/bombadil/browser";
import { abrirNuevoTramite, pantalla, pulsarBoton, rellenarTexto, loginComo } from "./comun.ts";

export { noConsoleErrors, noHttpErrorCodes, noUncaughtExceptions, noUnhandledPromiseRejections, waitOnce, waitWhileEmpty } from "./comun.ts";

const SEMILLAS = [1, 2, 3, 5, 8, 13, 21, 34];
// valores["field:nia"](semilla) da un NIA distinto para cada semilla (hash de la semilla, sin Math.random).

export const iniciarSesion = loginComo("alumno1@mislata.es", "demo1234");

export const elegirTramite = actions(() => [abrirNuevoTramite("Anulación de matrícula en ciclo formativo")])
    .when(() => !pantalla.current.login && pantalla.current.estado === "" && pantalla.current.dialogos.length === 0);

export const rellenarEntrada = actions(() =>
    vacios(CAMPOS).flatMap((campo) => SEMILLAS.map((semilla) => rellenarTexto(campo, valores[campo](semilla)))),
).when(() => pantalla.current.estado === "Entrada de datos");

export const firmarYPresentar = actions(() => [pulsarBoton("Firmar y presentar la solicitud")])
    .when(() => pantalla.current.estado === "Pendiente de presentación");

export const expedientePresentado = eventually(() => pantalla.current.estado === "Pendiente de verificación");
```

- Una spec por rol **puede no encontrar trabajo** (el director sin expedientes pendientes de su firma
  porque esa vuelta no ha pasado antes por el alumno). Su objetivo tiene que contar con ello o la
  receta tiene que dar suficientes vueltas (ver [`receta.md`](receta.md)).
- Si una validación de la app impide repetir (ya hay una solicitud para ese ciclo), la spec lo lee de
  los mensajes de error de la pantalla y ofrece la acción que lo resuelve (elegir otro ciclo).

## Tropiezos ya resueltos

- **El login no se explora.** Una acción propia `entrar(usuario, contraseña)` que solo se ofrece con
  el formulario de login a la vista (`.when`). Si un clic cierra la sesión, vuelve a entrar. En la
  exploración libre, entra con un usuario de demo al azar (Bombadil elige cuál, así que se
  reproduce); los usuarios salen de los datos de demo, sin `admin` ni los reservados para otros tests.
  Si el login es lento, se puede entrar antes con Playwright y pasar las cookies a Bombadil
  (`--cookie NOMBRE=VALOR`, una por cookie).
- **React no se entera de `input.value = ...`.** Hay que usar el *setter* nativo y lanzar `input`:

  ```ts
  Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value")?.set?.call(input, valor);
  input.dispatchEvent(new window.Event("input", { bubbles: true }));
  ```

  (con `HTMLTextAreaElement.prototype` para un `textarea`), y después `blur()` si la app guarda el
  campo al salir.
- **`clicks` solo ve HTML semántico.** Los `div`, `span`, `li`, `td` y `tr` que la app hace clicables
  con `cursor: pointer` necesitan un extractor que los busque (en el viewport, de al menos 4×4 px y
  como mucho 60, para no hacer lento cada estado) y una acción que pulse en su centro
  (`{ Click: { fingerprint, point } }`). Sin «Cerrar sesión».
- **Los manejadores de clic pueden estar en un hijo** (`[role=gridcell]`, `[data-testid=title]`), no
  en el contenedor: `click()` sobre el contenedor no hace nada.
- **`back`, `forward` y `reload` deshacen el recorrido**: con el mismo peso que los clics, la
  exploración no pasaba del inicio. No se exportan.
- **La SPA tarda en pintar.** El `Wait` por defecto es de ~1 s; si no hay nada que pulsar, Bombadil
  para con «no actions available». Una acción `waitWhileEmpty` devuelve `Wait` mientras la pantalla
  está vacía.
- **Recorridos que se hacen a 30 ms no salen.** Un menú que se anima o un asistente que carga del
  servidor casi nunca se completa con clics sueltos: una acción propia hace el recorrido entero
  esperando a cada elemento (`esperarHasta(condicion, ms)`).
- **`noConsoleErrors` con contexto.** El de por defecto solo da el mensaje. Uno propio da también la
  pantalla (URL, título, diálogos abiertos), la última acción y las primeras líneas del stack:

  ```ts
  const contexto = extract((s) => ({
      url: s.navigationHistory.current.url,
      dialogos: Array.from(s.document.querySelectorAll("[role=dialog]")).map((d) => (d.textContent ?? "").trim().slice(0, 100)),
      ultimaAccion: JSON.stringify(s.lastAction),
  }));
  const erroresConsola = extract((s) => s.console.filter((e) => e.level === "error").map((e) => ({
      mensaje: e.args.map((a) => (typeof a === "string" ? a : JSON.stringify(a))).join(" "),
      stack: (e.stackTrace ?? []).slice(0, 6).map((f) => `${f.name || "(anónima)"} ${f.url}:${f.line + 1}:${f.column + 1}`),
  })));

  export const noConsoleErrors = always(() => {
      contexto.current; // se lee para que salga en el informe
      return erroresConsola.current.length === 0;
  });
  ```

## Señales de que la spec se atasca

En el log o con `bombadil trace` (ver [`violaciones.md`](violaciones.md)):

- «no actions available»: falta una acción para esa pantalla (o el `Wait` mientras carga).
- La misma URL durante cientos de estados, o vueltas de idas y venidas entre dos pantallas: falta
  guiar con `.when`, o hay `back`/`reload` exportados.
- El objetivo `eventually` violado al acabar el tiempo sin una violación antes: la spec no sabe
  avanzar desde alguna pantalla; mira en la traza en cuál se queda.
