---
description: Fase 1 del visualizador - orden, colocación, flechas, trazado y medidas, sin dibujar nada, para comprobar con los datos de verdad que la colocación aguanta y ajustarla si sale peor.
---

# Fase 1 · Medir la colocación

Deja el núcleo del mapa como funciones puras con sus tests, y `node visualizador/medir.ts`, que imprime las medidas con el grafo de ejemplo. Es lo primero que [pide el diseño](diseno.md#lo-primero-volver-a-medir): si sale peor, se ajusta en esta fase.

- [✅] Preparar la carpeta del visualizador con sus tipos, sus ajustes y la proyección
  Sigue las [reglas de todas las tareas](tareas-2-visualizador.md#reglas-de-todas-las-tareas).

  Antes de escribir, mirar lo que ha dejado la pieza 1 ([tabla](tareas-2-visualizador.md#lo-que-tiene-que-estar-hecho-la-pieza-1)): qué exporta `human-code/lib/grafo/`, qué hay en `human-code/lib/package.json` y `tsconfig.json`, y qué hacen con `human-code/lib` los scripts `scripts/setup.sh`, `build.sh` y `test-offline-fast.sh`. Comprobar que `tsc` mira también `visualizador/` y que el bloque rápido lanza `visualizador/tests/*.test.ts` (y no los de subcarpetas); si no, ampliarlo ahí. Ojo: `node --test` con un patrón que no encuentra nada sale con 0.

  Crear en `human-code/lib/visualizador/`:
  - `tipos.ts`: la API entera, tal como está en el [anexo 2](diseno/2-visualizador.md#api) (`Visualizador`, `EstadoMapa`, `Grupo`, `Aviso`), y las formas que cruzan módulos de [Interfaces entre módulos](notas/arquitectura-visualizador.md#interfaces-entre-módulos) (`Punto`, `Caja`, `Cajas`, `Camara`, `Flecha`, `Camino`, `MedirTexto`, `Rotulo`). Los tipos del JSON se importan de `grafo/`, no se repiten.
  - `ajustes.ts`: el código del [apartado 10](notas/arquitectura-visualizador.md#10-ajustests), con un comentario corto en lo que no se entienda solo (`HUECO.x` y `.y` van por profundidad; `ROTULO.lejos`, por prioridad).
  - `iso.ts`: `proyectar`, `alto`, `tapa` y `encajar`. `tapa` está escrita en [Por dónde](notas/arquitectura-visualizador.md#por-dónde-trazarts). `encajar` deja 30 px de margen y no pasa de `MOVIMIENTO.escala[1]`; cuenta la altura de los edificios y el canto de las carpetas; con `ids` vacío o sin nada visible, encaja todo; y no da `NaN` si no hay cajas o el tamaño es 0.

  Tests, `tests/iso.test.ts`: `alturaDe` da 0,90, 1,05, 1,42, 1,90, 2,05 y 2,86 para 0, 1, 10, 100, 200 y 8.381 líneas; `tapa` con casos a mano (un punto justo detrás de un edificio, uno a su lado, uno delante y uno más lejos de lo que alcanza su altura); `encajar` deja todas las esquinas dentro de la ventana.

  Hecha cuando `pnpm exec tsc -p .` no da errores en `human-code/lib` y los tests nuevos salen en `just test-offline-fast`.

- [✅] Calcular el orden y la colocación
  Sigue las [reglas de todas las tareas](tareas-2-visualizador.md#reglas-de-todas-las-tareas).

  Crear `orden.ts` con el código del [apartado 5](notas/arquitectura-visualizador.md#5-el-orden-ordents) y `colocar.ts` con el del [apartado 6](notas/arquitectura-visualizador.md#6-la-colocación-colocarts). Ese código está probado: se copia, con sus `import`, y se escribe lo que falta, que es `cruces(C, E, col)` (descrita en un comentario del propio código) y el tipo `Medido`, una `Caja` con `id` y `dentro: Medido[]`. Los bucles que van en una línea larga se pueden partir para leerlos mejor, sin cambiar lo que hacen. Un grafo sin nodos da un mapa vacío, no un error; una carpeta con hijos y sin orden sí es un error, con su nombre.

  Crear también `tests/apoyo.ts`: lee `human-code/example/grafo.json`, hace su árbol, da un generador al azar con semilla, 60 estados al azar (carpetas abiertas, piezas visibles y algunos sin `front`) y una función para escribir a mano un grafo pequeño en pocas líneas. Lo usan todos los tests que vienen.

  Tests:
  - `tests/orden.test.ts`: una cadena sale en columnas seguidas; ciclos de 2 y de 3 (en el de 2 manda el de más peso); 9 hijos en la misma capa se parten en columnas de 4 como mucho; los que no tienen relaciones van al final; una relación `inverso` se da la vuelta; barajar los nodos y las relaciones da lo mismo; en el ejemplo, `back/territorio` sale `controller`, `usecase`, `domain`, `persistence`, una por columna.
  - `tests/colocar.test.ts`, con los 60 estados: ninguna caja se solapa con una hermana ni se sale de su carpeta, y **ninguna pareja de hermanos cambia de lado** entre dos estados cualesquiera, en x ni en y (en x no cuentan las raíces). Un fichero mide 1×1 y una carpeta cerrada 2×2. Esconder `front` no da la vuelta a `back`. Una carpeta sin nada visible no está en las cajas.

  Hecha cuando pasan esos tests.

- [✅] Elegir qué flechas salen y qué números llevan los pasos
  Sigue las [reglas de todas las tareas](tareas-2-visualizador.md#reglas-de-todas-las-tareas).

  Crear `flechas.ts` con `enlacesDe`, `flechasFijas`, `flechasDeGrupos`, `numerosDe` y `textoNumeros`, con las firmas de [Interfaces entre módulos](notas/arquitectura-visualizador.md#interfaces-entre-módulos) y los cinco pasos, **en su orden**, de [Cuáles](notas/arquitectura-visualizador.md#cuáles-flechasts-en-este-orden-que-importa). Lo que promete cada campo está en [EstadoMapa](diseno/2-visualizador.md#estadomapa) y en [Flechas](diseno/2-visualizador.md#flechas) del anexo 2.

  Crear `casos.ts`, puro: `estadoDeVista(grafo, idDeVista | null, cambios?)` hace el `EstadoMapa` de una vista del JSON como lo hará la app. Con `null`, el mapa al abrirse: las raíces abiertas, `visibles: null` y `flechas: []`. Con una vista, sus `abiertas`, `visibles`, `pasos` y `rotulos`; sus `flechas` van en `extra` con papel `acompaña`; las zonas de su captura, en `marcas` con letras desde la A; y en las del grupo `pantalla`, además, `▣` en la última pieza de `raiz` si no lleva ya una letra. `lectura`, `dependencia`. Ahí van también los casos que se miden: cerrado, las vistas, cada carpeta centrada y cada pieza. Lo usan `medir.ts`, los tests y la página de prueba.

  Tests, `tests/flechas.test.ts`:
  - `ComprobadorUsuario`: en `dependencia`, la flecha va de `TrabajadorModuleImpl` a la interfaz y no hay ninguna de `shared` a `trabajador`; en `ejecucion`, al revés.
  - Las de iguales puntas se juntan con su número. Un ciclo es una sola flecha, y lo es igual si el grupo solo pide un sentido.
  - Con una pieza intermedia fuera de `visibles`, sale una a trazos entre las otras dos, también con un grupo. Si la intermedia solo está en una carpeta cerrada, no es a trazos.
  - Una carpeta abierta nombrada en un grupo es una sola punta: una flecha por vecino y ninguna de las de dentro.
  - Al abrir, ninguna flecha. En «Listado por páginas» con `back` cerrado, `numerosDe` y `textoNumeros` dan `3–8` en `back`. Un paso sin `de` numera su destino y no lleva flecha. En `version: "antes"` siguen los 9 números.
  - `textoNumeros([0, 3])` es `1 · 4`, y `textoNumeros([2, 3, 4])`, `3–5`.

  Hecha cuando pasan esos tests.

- [✅] Trazar el camino de cada flecha
  Sigue las [reglas de todas las tareas](tareas-2-visualizador.md#reglas-de-todas-las-tareas).

  Crear `trazar.ts` con `trazar(arbol, cajas, flechas, ya?)`. Se parte de la función `rutas` de [colocar.mjs](diseno/referencias/colocar.mjs) (cuadrícula, salidas y llegadas por cualquier lado, coste de girar, cruzar, ir encima y pisar) y se le hacen los cinco cambios de [Por dónde](notas/arquitectura-visualizador.md#por-dónde-trazarts): sombra exacta con `tapa`, sin los topes de 1,6 y 1; A\* con un montículo en arrays tipados; primero los pasos, luego `extra` y luego lo demás; la punta retrocede hasta donde su edificio deja de taparla; y celda de 0,3 si salen más de 15.000. Una carpeta cerrada no tapa nada (su altura es 0), pero tampoco se pisa. Los costes salen de `COSTE`.

  Los caminos de `ya` se esquivan y **no se cambian**: así las flechas del ratón no mueven las demás. Una flecha sin camino posible da `null`.

  Tests, `tests/trazar.test.ts`: dos piezas en línea dan una recta; con un edificio en medio, lo rodea; en las 13 vistas, en «cerrado» con todas sus flechas, centrando cada carpeta y en los 60 estados al azar, **ninguna flecha pisa un edificio ni una carpeta cerrada ajenos**; los caminos de `ya` son los mismos después; dos llamadas iguales dan lo mismo.

  Hecha cuando pasan esos tests y el bloque rápido de human-code sigue por debajo de un minuto.

- [✅] Medir con los datos de verdad y ajustar si sale peor
  Sigue las [reglas de todas las tareas](tareas-2-visualizador.md#reglas-de-todas-las-tareas).

  Crear `medir.ts` con `medir`, `cambianDeLado` y el programa `node visualizador/medir.ts [grafo.json]`, que se lanza desde `human-code/lib` y, sin argumento, usa el ejemplo. Las firmas y cómo se cuenta cada cosa están en [Compilar, probar y medir](notas/arquitectura-visualizador.md#11-compilar-probar-y-medir). Imprime una tabla con flechas, cruces, las que pisan, largo y largo tapado, y los milisegundos, de: cerrado con todas las flechas a la vez; «Listado por páginas»; `front/api` centrada; la suma de las 5 vistas con pasos; la de las carpetas centradas una a una; y la de las 156 piezas una a una. Debajo, las parejas que cambian de lado en los 60 estados. Los tests de las tareas anteriores usan estas funciones, no otras iguales.

  Lanzarlo y comparar con la fila «Propio» del [apartado 2](notas/arquitectura-visualizador.md#2-dónde-se-calcula-el-orden), que se midió suponiendo el `flujo`. En cruces / pisan / largo:

  | Cerrado | Listado por páginas | `api` centrada | 5 vistas | Carpetas | Piezas |
  |---|---|---|---|---|---|
  | 17/0/217 | 0/0/54 | 0/0/50 | 0/0/198 | 2/0/1001 | 31/0/4099 |

  Sale peor, y **hay que ajustar**, si pasa algo de esto:
  - Alguna flecha pisa un edificio o alguna pareja cambia de lado. Esto no se deja sin arreglar.
  - Más de 33 cruces en cerrado, más de 2 en el listado o en `api`, o más de 5 en las 5 vistas juntas. Hasta 33 es lo que cambiaba solo por los nombres.
  - Un largo más de un 20 % mayor en cualquier columna.

  Antes de tocar números, buscar un error en el código o en los casos (la causa más probable de un salto grande) y comparar el orden de `front` y de `back/territorio` con el que da el apartado 5. Después, por este orden y de uno en uno: `COSTE`, `HUECO`, los pesos de `ORDEN`. Se deja el mejor resultado y, en un comentario de `ajustes.ts`, por qué ese valor. Si los cruces o el largo siguen peor tras unos 6 intentos, se deja el mejor y se dice: no es motivo para fallar. Sin ajustes, no se toca nada.

  Hecha cuando `node visualizador/medir.ts` imprime la tabla con 0 pisadas y 0 cambios de lado, los tests pasan y el informe lleva la tabla nueva junto a la de arriba y lo que se haya ajustado.

- [✅] Comprobar que la fase funciona
  Lanzar desde la raíz `just build` y `just test-offline-fast`: los dos acaban bien, y en la salida se ve el bloque de human-code con los tests de `iso`, `orden`, `colocar`, `flechas` y `trazar`, no con 0 tests.

  Lanzar `node visualizador/medir.ts` desde `human-code/lib` y mirar que las pisadas y los cambios de lado son 0, y que ordenar y trazar cada caso suelto son milisegundos. Mirar que nada de `human-code/lib/visualizador/` fuera de `tests/` y `casos.ts` nombra una pieza del ejemplo, y que `git status` solo enseña cambios en `human-code/`, `scripts/` y los planes.

- [✅] Actualizar la wiki con la colocación y las medidas
  Cargar el skill `k-wiki` y seguirlo. Crear `agents_wiki/human-code/visualizador.md` (o completarla, si existe) con lo de la fase 1 de [Documentación](tareas-2-visualizador.md#documentación): qué es el visualizador y qué no sabe, para qué es cada módulo, cómo se ordena (pesos, lectura de ejecución, las dos versiones juntas), por qué nada cambia de lado, qué flechas salen y por dónde, y cómo se mide, con **la tabla que ha dado `medir.ts` en esta fase**. Decir que el dibujo aún no está.

  Añadir a `agents_wiki/human-code/ADR.md` los dos primeros ADR de esa sección, con los números siguientes. Enlazar la página en `agents_wiki/index.md`, en el apartado de human-code. La wiki no cita los planes ni el diseño: lo que haga falta de ellos se reescribe.

  Hecha cuando las páginas están en el índice con su misma `description` y lo que afirman se ve en el código.
