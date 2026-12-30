# Investigar una violación

Lo lee quien investiga o arregla una violación que ha encontrado Bombadil.

## Qué pasó: la traza

Cada vuelta deja su traza en `.run/bombadil/vuelta-NN-<spec>-trace.bin`. Se mira con **las mismas
opciones** que la ejecución original:

- **`pnpm exec bombadil trace <traza>`**: los estados con su acción, URL y violaciones, en la terminal. Es
  lo que usa el agente. `--state 40..50` para ver solo esos; `--json` para un JSON por estado;
  `--screenshots <carpeta>` para sacar la captura de cada estado y mirarla.
- **`pnpm exec bombadil browser test --reproduce <traza> <URL> <spec>`**: repite las mismas acciones. No
  está garantizado: si la app ha cambiado o hay tiempos, diverge y falla.
- **`pnpm exec bombadil browser inspect <traza>`**: una app web con la línea de tiempo y las capturas de
  antes y después de cada acción. Es para la persona: el agente no la abre.

Lo primero es el bloque de la violación en el log (`<prefijo>.log`): la propiedad, el estado y el
valor de las celdas que lee (con el `noConsoleErrors` propio, la URL, los diálogos, la última acción
y el stack). Después, en la traza, **las acciones de antes**: cuál la provocó.

## De quién es: de la app o de la spec

| Qué se ve | De quién es | Qué se arregla |
|---|---|---|
| Un 5xx, una excepción sin capturar, un `console.error` que la app no espera, un valor mal pintado | De la app | El código de la app |
| Un 4xx o un `console.error` que la app provoca a propósito y trata bien (un 404 que enseña «No encontrado», un 401 al caducar la sesión que lleva al login) | De la spec | La spec: se excluye **ese** caso concreto en la propiedad, con un comentario que dice por qué es esperado |
| El objetivo `eventually` violado porque la spec no supo avanzar | De la spec | La acción que falta en esa pantalla (ver [`explorar.md`](explorar.md)) |
| El objetivo violado porque la app no deja avanzar (un botón que no responde, un error al guardar) | De la app | El código de la app |

- **En la duda, es de la app.** Un error que «no molesta» pero sale en la consola es un error.
- **Nunca se quita una propiedad ni se relaja entera** (quitar `noConsoleErrors`, aceptar todos los
  4xx): se excluye solo el caso demostrado.
- Después de arreglar, la misma spec con una vuelta corta (`SPECS=<spec> VUELTAS=1 MINUTOS=1 just
  test-online-long-running`) y, si se reproduce, `--reproduce` con la traza.
