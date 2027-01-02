---
description: Qué es el visualizador de human-code (el mapa isométrico de carpetas y piezas) y qué no sabe, su API, quién manda en el estado y lo que tiene que saber quien lo usa, para qué es cada módulo, cómo se ordena y se coloca el mapa para que nada cambie de lado, qué se ve en Antes y en Ahora, qué flechas salen y por dónde van, cómo se compara, los rótulos, las píldoras y la ficha, cuándo se mueve la cámara, el mapa compacto de al lado del código, la animación, el ratón y sus dos trampas, el teclado, cómo se pinta en SVG, qué se toca para cambiar cada cosa, cómo se mide, con las medidas del ejemplo, cómo se prueba y qué no está probado
---

# El visualizador

El visualizador es el mapa de human-code: recibe un [grafo](grafo.md) y un `EstadoMapa`, que dice qué se ve, y lo enseña en
isométrica. Un fichero es un edificio de 1×1, más alto cuanto más ha cambiado ([ADR-03](ADR.md)); una carpeta, una superficie que
se abre y se cierra. Está en `/human-code/lib/visualizador/`.

**Lo que no sabe**: no conoce ningún proyecto, lenguaje ni framework, ni qué es una vista o una pantalla. Solo ve nodos,
relaciones y un estado completo; elegir ese estado es de quien lo usa, que es el visor de la [app](app.md#el-visor).

## La API

Quien lo usa importa solo de `index.ts`: `crearVisualizador`, `alturaDe` (la altura de una pieza según sus líneas cambiadas), `BORDE` (el borde del rótulo de cada estado), `detalle` (lo que dice el mapa de un nodo: «Nuevo · +87 −0» o «4 de 6 cambiadas»), `enlacesDe` (las relaciones que pinta, también las que pasan por piezas que no se ven) y los tipos.

```ts
const mapa = crearVisualizador(contenedor, grafo, aviso => { /* decidir el estado nuevo y llamar a mapa.mostrar(estado) */ });
mapa.mostrar(estado);  // siempre el estado completo, no los cambios
mapa.encuadrar();      // vuelve al encuadre del estado, aunque la persona haya movido la cámara
mapa.destruir();       // quita el SVG y sus oyentes
```

**El visualizador avisa y no cambia nada por su cuenta.** Al pulsar (−) manda `cerrar` con la carpeta, y la carpeta sigue abierta hasta
que llega un `mostrar` sin ella en `abiertas`. El estado es de quien lo usa: el visualizador solo guarda una copia del último. Son
suyos, y no avisa de ellos, la [cámara](#la-cámara) que mueve la persona y el foco del [teclado](#el-teclado).

- **Qué avisa**: `pulsar` una pieza o carpeta (con `null`, el fondo), `abrir`, `cerrar`, `centrar` y `esconder`, de los botones de una
  carpeta o del teclado, `pulsar-flecha`, `pulsar-paso`, de un rótulo con número, y `pasar`, con el nodo que queda bajo el ratón o con el
  foco (con `null`, ninguno).
- **A `pasar` se responde con `resaltado`**: en `ids`, lo que se enciende, y en `flechas`, las que salen mientras tanto.
- **Un `id` que el grafo no tiene no rompe el mapa**: se ignora, con un `console.warn` por cada `id`. Un paso con un destino desconocido
  no se pinta, pero conserva su sitio, para que no cambien los números de los siguientes.
- **Se puede llamar a `mostrar` con cualquier cambio, por pequeño que sea**: las cajas, las flechas, la cámara y los rótulos solo se vuelven a
  calcular si cambia algo de lo que dependen, comparando el contenido y no los objetos.
- **Un `id` de `encuadre`** que está dentro de una carpeta cerrada vale por esa carpeta. Mientras el contenedor mide 0, no se pinta nada.

### Lo que tiene que saber quien lo usa

- **`visibles` lleva solo piezas, y de las dos versiones.** El `id` de una carpeta ahí no cuenta. Si se quitan las borradas al ver «Ahora», el mapa
  se mueve al cambiar de versión. En `apagados` y en los grupos, en cambio, una carpeta vale por todo lo que lleva dentro.
- **`pasoActual` y `pulsar-paso` cuentan desde 0**; los rótulos, desde 1.
- **Las puntas de `pulsar-flecha` son las que se ven**: pueden ser carpetas, siguen la `lectura`, en un ciclo van por orden de `id`, y en una a
  trazos no hay ninguna relación directa entre ellas. Pulsar la flecha de un paso también avisa de `pulsar-flecha`, no de `pulsar-paso`.
- **Las `marcas` las pone quien lo usa**: el visualizador no conoce las pantallas. Cómo salen de una vista se ve en `estadoDeVista`, de `casos.ts`.
- **Esconder algo no lo quita de los demás campos**: puede seguir en `seleccionado` o en `encuadre` sin que se rompa nada.
- **Si se carga una letra con `@font-face`, antes de `crearVisualizador`.** El ancho de los textos se mide con `FUENTE`, y no se repite al llegar la letra.
- **Pedir todas las flechas con todo abierto tarda casi 3 segundos**, y `mostrar` no vuelve hasta que acaba ([medidas](#cómo-se-mide)).

## Los módulos

El camino es `orden` → `colocar` → `flechas` → `trazar` → `dibujar`. Solo `visualizador.ts` toca el DOM: los demás son funciones puras,
que se prueban sin navegador.

| Fichero | Qué hace |
|---|---|
| `tipos.ts` | La API y las formas que pasan de un módulo a otro |
| `ajustes.ts` | Los números y colores que se pueden retocar. Los colores de los estados no: vienen en el JSON |
| `iso.ts` | La proyección, la altura de cada cosa, qué puntos del suelo tapa un edificio, qué ocupa un nombre del suelo, las cuentas de la cámara, el fotograma de la animación y a qué nodo lleva cada flecha del teclado |
| `orden.ts` | La columna y la fila de cada nodo en su carpeta. Se calcula una vez por grafo |
| `colocar.ts` | Del orden, lo abierto y lo visible, a la posición y el tamaño de cada cosa |
| `flechas.ts` | Qué flechas hay y qué números llevan los pasos |
| `trazar.ts` | Por dónde va cada flecha |
| `rotulos.ts` | Qué dicen y dónde van los rótulos, las píldoras, la ficha y los botones de las carpetas |
| `dibujar.ts` | De todo lo anterior al texto del SVG: las figuras y el aspecto de las flechas, los rótulos y los botones |
| `visualizador.ts` | Crea el `<svg>`, recuerda lo calculado, lleva la cámara, la animación, el ratón y el foco, y avisa |
| `index.ts` | Lo que se puede importar desde fuera |
| `casos.ts` | Convierte una vista del JSON en un `EstadoMapa` y da los casos que se miden. Lo usan `medir.ts`, los tests y la página de prueba |
| `medir.ts` | Las medidas y el programa que las imprime. Usa `node:fs`: una página no lo puede importar |

Las unidades son del suelo: 1 es el lado de un edificio. `x` crece hacia abajo a la derecha, e `y`, hacia abajo a la izquierda.

## El orden

`calcularOrden` da a cada nodo una columna y una fila dentro de su carpeta, con un algoritmo propio de tipo Sugiyama
([ADR-04](ADR.md)). En cada carpeta:

1. **Junta las relaciones.** Cada una une a los dos hermanos que llevan dentro sus puntas: la de una pieza de `controller` con otra
   de `usecase` une esas dos carpetas. Pesa 10; 20 si es de clase `abre`, y 1 si su `flujo` es `no`. Los pesos se suman, y si hay
   relaciones en los dos sentidos manda el que más pesa.
2. **Reparte en capas**, de quien empieza a lo que usa. Los ciclos se cortan por donde menos pesan.
3. **Quita cruces** probando otros órdenes dentro de cada capa, y se queda con el mejor.
4. **Hace las columnas**, de 4 nodos como mucho: una capa más larga se parte en varias. Lo que no tiene relaciones va al final.
5. **Reparte cada columna en filas**, para que lo relacionado quede a la par.

- **Siempre se ordena en lectura de ejecución**: una relación `inverso` se da la vuelta. Cambiar la `lectura` del mapa cambia las
  flechas, no los sitios.
- **Se ordenan juntas las dos versiones**: lo borrado y lo nuevo tienen cada uno su sitio, y pasar de una a otra no mueve nada.
- **Los empates se deciden por el `id`**, así que el orden del JSON no influye, pero cambiar nombres sí puede cambiar el mapa.

## Por qué nada cambia de lado

`colocar` no vuelve a ordenar: quita los huecos de lo que no se ve y deja lo demás en su columna y su fila. Las columnas van una tras
otra. Las filas comparten centro en toda la carpeta, y ese centro nunca sube al pasar a la siguiente. Por eso, si una pieza está a la
izquierda o encima de su hermana, lo está en cualquier estado; como mucho, dos de filas distintas quedan a la misma altura.

- Las posiciones dependen **solo** de `abiertas` y `visibles`: ni la selección, ni el ratón, ni la versión pueden mover el mapa.
- Las raíces van una debajo de otra, pegadas por la derecha, y una de cada dos en espejo: así la ejecución baja de una a la
  siguiente en forma de U. Cuenta su puesto en el orden y no entre las visibles: si no, al esconder una la otra se daría la vuelta.
- Una carpeta sin nada visible no está en las cajas, ni lo que lleva dentro una cerrada.

## Antes y Ahora

`version` dice cuál de las dos se ve. **Cambiarla no mueve ni una caja ni la cámara, y no se anima**: ocupa sitio lo visible de las dos.

| | En «Antes», lo que aún no existía | En «Ahora», lo borrado |
|---|---|---|
| Su sitio | Un contorno a trazos en el suelo | Un hueco vacío |
| Una carpeta que solo tiene eso | Un solo contorno, el de más afuera | Otro hueco |
| En la carpeta cerrada que lo contiene | No se cuenta | «4 de 6 · 2 borradas», también en la ficha |

- **Un contorno no es una figura**: no tiene rótulo, no se pulsa (se pulsa lo de detrás) y el teclado no llega a él. Con `OPACIDAD.contorno` a 0
  no sale ninguno.
- **Un paso cuyo destino no existe en la versión conserva su número.** Su rótulo cuelga del suelo, junto al hueco, y sale atenuado, igual que su flecha.
  Si solo falta el origen, no se atenúa. Sin esto, una vista de algo nuevo se quedaría vacía en «Antes».
- Las demás flechas y los contadores son los de la versión que se ve. El color y la altura de una pieza, no: son siempre los del cambio.

## Qué flechas salen

El orden de estos pasos, en `flechas.ts`, importa:

1. **Se eligen las relaciones** de la `version` y se ponen en el sentido de la `lectura`. En `ejecucion` se quitan las de flujo `no`.
2. **Se saltan las piezas escondidas**: si se llega de una pieza visible a otra pasando solo por escondidas, sale una flecha a
   trazos. Se hace antes de mirar los grupos; después, no saldría al pedir una sola pieza.
3. **Se suben a lo que se ve**: la punta que está en una carpeta cerrada pasa a la carpeta. Una carpeta abierta nombrada en un grupo
   también es una sola punta, para no sacar una flecha por cada pieza de dentro.
4. **Se filtran por los grupos** de `flechas`: sale la relación que cumple alguno. Con `[]`, como al abrir el mapa, no sale ninguna.
5. **Se juntan** las de iguales puntas, con su número. Si las hay en los dos sentidos es un ciclo, una sola flecha; se mira en todas
   las relaciones y no solo en las pedidas.

Aparte van los pasos y las de `extra` (las que acompañan a una vista y las de comparar). Una relación no se repite si ya hay una que
acompaña con las mismas puntas; con un paso o una de comparar sí, porque dicen otra cosa.

Los **números de los pasos** salen de los pasos y no de las flechas: un paso sin origen, o con las dos puntas en la misma carpeta
cerrada, no lleva flecha pero conserva su número. En `antes` los pasos salen aunque sus piezas aún no existieran; las de `extra`, no.

### Comparar

Un `extra` con papel `comparar` es el camino con el que se compara la vista. Sale en gris (`COLOR.comparar`), con las piezas que son su punta y sus
rótulos. **Una pieza que también es punta de un paso conserva su color**, y una carpeta cerrada no cambia. El borde del rótulo gris sigue diciendo el estado.

El visualizador no abre ni enseña nada por su cuenta: quien lo usa añade también las piezas a `visibles` y sus carpetas a `abiertas`. Cómo se
hace está en `conComparar`, de `prueba-pagina.ts`. Un `extra` con papel `acompaña` se pinta como una relación normal, pero no atenúa los pasos.

## Por dónde van

`trazar` busca con A\* el camino más barato por una cuadrícula del suelo, con salida y llegada por cualquier lado. Lo que cuesta cada
cosa está en `COSTE`: girar, cruzar otra flecha o ir encima de ella, pasar por detrás de un edificio, pegarse a él y, lo más caro, pisarlo.

- **No pisar es un coste, no una prohibición.** Con `COSTE.pisar` más bajo, una flecha puede atravesar un edificio; lo vigilan los tests.
- Una carpeta cerrada no tapa nada, pero tampoco se pisa. Una abierta sí se cruza.
- Se trazan primero los pasos, luego las de `extra` y luego el resto, y en cada grupo de la más corta a la más larga: las primeras se
  llevan el mejor camino.
- La punta retrocede hasta donde su edificio deja de taparla. En un ciclo, que tiene dos, retroceden las dos.
- Los caminos que se pasan en `ya` se esquivan y no cambian: sirve para añadir flechas sin mover las que hay.
- Una flecha con una punta que no se ve da `null`.

Con todo abierto y cientos de flechas a la vez tarda segundos. En los casos de la tabla, milisegundos.

## Los rótulos

`ponerRotulos` decide qué rótulos salen y dónde. Cada pieza y cada carpeta cerrada pide el suyo, con su nombre o el texto que le da
`rotulos` en el estado. Una carpeta cerrada lleva otra línea, «45 de 45»: las piezas que no están `igual`, del total. Cuenta las de la
`version` que se ve, también las escondidas. Una carpeta abierta ya tiene el nombre en el suelo: solo pide rótulo si ahí no se lee o si
lleva un número o una marca.

**El número de los pasos y la marca van dentro del rótulo**, a la izquierda del nombre, para que no se separen de él. El número es el de
los pasos que llegan a esa pieza («1 · 4», o «3–8» si son más de dos seguidos) y no sale de las flechas: está aunque el paso no tenga flecha. Lo que está dentro
de una carpeta cerrada vale por ella; si ahí caen dos marcas, salen las dos («A · B»).

Eligen sitio por turno, y el que va antes se queda el mejor:

| Prioridad | Cuáles | Lo que se alejan, como mucho |
|---|---|---|
| 0 | Los que llevan número | Sin tope |
| 1 | El seleccionado, los que se comparan y los que tienen marca | Sin tope |
| 2 | Las carpetas cerradas | 110 px |
| 3 | Las piezas nuevas, cambiadas y borradas, y las carpetas abiertas | 70 px |
| 4 | Las demás piezas | 60 px |
| 5 | Lo apagado, también las carpetas | 50 px |

- **Ninguno pisa a otro, a un botón ni a la punta de un paso.** Tapar el tejado de otra pieza o un nombre del suelo solo cuesta
  (`ROTULO.tejado` y `ROTULO.nombre`, en píxeles de más): ocurre si no hay un sitio mejor cerca.
- **Un paso o una marca no se pierden nunca**: por eso los dos primeros no tienen tope. De los demás, el que no encuentra sitio no sale, y
  `ponerRotulos` lo devuelve en `perdidos`.
- **Salen 40 como mucho** de las prioridades 3 a 5 (`ROTULO.maximo`), contando solo los de piezas que caen en la ventana.
- Si la pieza está en la ventana, su rótulo queda entero dentro de ella, mientras haya sitio.
- El que se separa más de 9 px de su pieza lleva una línea guía hasta ella.

**No dependen del ratón**: ni `flechas` ni `resaltado` cuentan al ponerlos, y `EstadoRotulos` los deja fuera a propósito. Si contaran, los
rótulos saltarían de sitio al pasar por el mapa. Tampoco se mueven al ir de un paso a otro, salvo en [`compacto`](#el-mapa-compacto): la punta de cada paso reserva siempre lo que
ocupa cuando es el actual, que es más gruesa.

**El borde dice el estado sin contar con el color**: grueso, nuevo; fino, cambiado; de puntos, receta; de rayas, borrado; sin borde, igual.
El fondo es el color del estado, salvo [al comparar](#comparar). Una carpeta no tiene estado, así que su rótulo es oscuro y sin borde.

Al pulsar un rótulo con número se avisa de `pulsar-paso` con el primero de sus pasos o, si el actual es uno de ellos, con el siguiente;
tras el último, vuelve al primero. Pulsar uno sin número es pulsar su pieza.

### Las píldoras

Una flecha que junta varias relaciones lleva su número en una píldora, y una `http`, cuántas peticiones hace: «HTTP 16». Un paso no la
lleva. Se ponen después de los rótulos, lo más cerca que se pueda de la mitad de su flecha, y **la que no cabe no sale**. Las primeras
flechas de la lista eligen antes. Pulsar una píldora es pulsar su flecha.

### La ficha

Es el cuadro del nodo señalado: el que está bajo el ratón o con el foco y, si no hay, el primero de `resaltado.ids`. Dice su nombre y «Nuevo
· +87 −0» o, en una carpeta, «4 de 6 cambiadas». Las líneas exactas solo se ven aquí, porque la altura no basta para saberlas. Lleva el
nombre del nodo y no el de `rotulos`, que ya está en el rótulo. Va encima de todo, dentro de la ventana y sin eventos, para que el ratón
siga sobre lo que hay debajo. Mientras haya otro sitio, no tapa un rótulo con número, los botones de su carpeta ni la píldora de una flecha
pedida con `flechas`. Con las flechas del ratón es al revés: salen después que la ficha, que no puede saltar, y son sus píldoras las que se
apartan.

## La cámara

Se arrastra con el botón principal, desde 5 px; por debajo, es una pulsación. Un arrastre no avisa de nada al soltar. La rueda acerca y
aleja, entre 8 y 110 px por unidad, con el punto bajo el cursor quieto, y no desplaza la página.

Lo que hace la cámara sola depende de si **la persona la ha movido**:

| Qué pasa | Sin moverla | Movida |
|---|---|---|
| Cambia lo abierto o lo visible | Encaja | Misma escala, y se corre para que la esquina de delante de lo último pulsado siga en su píxel. Si ya no está, no se toca |
| Cambia el tamaño del contenedor | Encaja | No se toca |
| Cambia el `encuadre`, o se llama a `encuadrar()` | Encaja | Encaja, y olvida que la movió |
| Se entra en `compacto` o se sale | Encaja | Al entrar, encaja; al salir, [vuelve la de antes](#el-mapa-compacto) |
| Cambia otra cosa: la `version`, las flechas, el paso, lo del ratón | Quieta | Quieta |

- **Pedir el mismo `encuadre` no es cambiarlo**: para volver a centrar una carpeta ya centrada, quien lo usa llama a `encuadrar()`.
- **Lo último pulsado es siempre un nodo**, también si se pulsa su botón o su rótulo, o con una tecla. El fondo y las flechas no cuentan.
- Al encajar, un mapa muy grande puede quedar a menos de 8 px por unidad: ahí la rueda no aleja más, pero sí acerca.
- Mientras se arrastra, cada rótulo va con su pieza; se recolocan al soltar.

## El mapa compacto

Con `compacto: true` es un mapa pequeño, para ponerlo al lado del código. La app no lo usa: enseña el código en un diálogo. Como mucho salen dos rótulos, el del seleccionado y el del paso actual, y ningún
botón. Ahí un rótulo procura no tapar su propio edificio (`ROTULO.propia`), que es muy pequeño. Lo demás sigue: los nombres del suelo que se leen, las píldoras, la ficha, el ratón y el teclado.

**Al entrar se guarda la cámara de la persona, si la había movido, y al salir se le devuelve**: si no, mirar un fichero le haría perder el sitio.
Mientras tanto se comporta como siempre, empezando por encajar.

- **Solo se devuelve si el `encuadre` y las cajas son los de antes**, comparando su contenido: abrir una carpeta y volver a cerrarla no la pierde. Si
  no lo son, encaja.
- Vuelve tal cual, aunque entretanto haya cambiado el tamaño de la ventana.
- Lo que se mueva dentro de `compacto` no sale de ahí, y llamar a `encuadrar()` dentro olvida también la guardada.
- **El tamaño del contenedor y `mostrar` se cambian en la misma tarea, en cualquier orden y sin transición de CSS**: así es un solo movimiento. Con una
  transición, el mapa se encaja otra vez con cada tamaño intermedio.

## La animación

Si un `mostrar` o un `encuadrar()` cambian de sitio las cajas o la cámara, van juntas hasta el nuevo en 250 ms. Lo que aparece crece desde el
centro de su carpeta, y lo que se va deja de pintarse al empezar.

- **Mientras dura solo salen las figuras y los contornos**: ni flechas, rótulos, nombres del suelo, botones ni ficha, que salen al acabar.
- **No se animan** la primera pintada, lo del ratón, arrastrar, la rueda, cambiar el tamaño ni lo que no mueve nada. Con
  `prefers-reduced-motion` o con `MOVIMIENTO.ms` a 0, nada.
- **`mostrar` es síncrono**: al volver, el estado final ya está calculado. Otro a mitad parte de lo que se ve, sin salto, y
  `mostrar` y `encuadrar()` seguidos son una sola animación.
- Pulsar a mitad vale para la figura que hay debajo en ese momento. Arrastrar o girar la rueda no la cortan: corren todo el recorrido.
- El `<svg>` lleva `data-animando` mientras dura: sirve para esperar a que acabe sin tiempos fijos.

## El ratón

Al pasar por un nodo, su ficha y sus botones salen al momento, sin contar con quien lo usa. `pasar` se manda 60 ms después y solo si el
nodo ha cambiado: al cruzar el mapa deprisa no se piden las flechas de cada pieza. Mientras se arrastra o se anima, no se manda.

**Lo que está bajo el ratón nunca mueve el mapa** ([ADR-05](ADR.md)). Lo de `resaltado.ids` lleva un borde amarillo y sale a plena opacidad
aunque esté apagado. Sus flechas se trazan después de las demás, que no cambian. Si sale alguna flecha de relación, sea de `flechas` o de
`resaltado`, los pasos se atenúan, para que no se confundan.

Dos trampas, que volverían al simplificar el código:

- **No se usa `click`.** Si se repinta con el botón del ratón apretado, el elemento en el que se apretó ya no existe y el navegador no lo
  manda. Se mira qué hay en ese punto al apretar y al soltar, y solo se avisa si es lo mismo.
- **El nodo bajo el ratón se busca saltándose las flechas**, con `elementsFromPoint`. Si no, la flecha que sale al pasar por una carpeta
  se pondría bajo el ratón, lo sacaría de ella y se iría, y vuelta a empezar: el mapa parpadea. Así, pasar por una flecha que cruza una
  carpeta es pasar por la carpeta; pulsarla sí es pulsar la flecha.

Si el mapa cambia bajo el ratón quieto, se mira otra vez qué hay debajo.

## El teclado

El mapa es una sola parada de Tab, y se marca entero al recibir el foco, salvo que sea al pulsarlo con el ratón. Cuenta también el que se le da desde el código, como al cerrar un diálogo: si no se quiere ahí, lo quita quien lo usa ([así lo hace la app](app.md#los-estilos-la-letra-y-los-iconos)). Dentro se va de un nodo a otro, y el que tiene el foco lleva un halo verde, su ficha y sus botones.

| Tecla | Qué hace |
|---|---|
| Flechas | Van al nodo más cercano de los que quedan a 45° o menos de esa dirección de la pantalla. Si no había foco, al seleccionado o a la primera raíz. Avisan de `pasar`, también a los 60 ms |
| Intro | `pulsar` |
| `+` | `abrir`, en una carpeta cerrada |
| `-` | `cerrar` la carpeta abierta en la que se está: la del foco o, desde una pieza o una cerrada, la que la contiene |
| `c` | `centrar`, en una carpeta |
| Supr | `esconder`, una carpeta o una pieza |

- **Estas teclas no llegan a la página**, aunque en ese nodo no hagan nada. Las demás sí, como Escape y Tab, y cualquiera con Ctrl, Alt o
  Meta. Dejar apretada una que no sea una flecha cuenta una vez.
- Si el nodo del foco queda fuera de la ventana, la cámara se corre lo justo, y cuenta como movida por la persona.
- **Si su nodo deja de verse, el foco pasa a la carpeta que lo contiene**: al cerrarla, al esconder la pieza o si no existe en la versión.
- Al salir con Tab se recuerda el nodo. Pulsar con el ratón lo olvida.
- Entre el ratón y el foco, la ficha es de lo último que se ha usado.
- **Para un lector de pantalla**, el `<svg>` es `role="application"`, y `aria-activedescendant` dice qué figura tiene el foco. Cada una es
  `role="button"`, con su nombre y lo que dice la ficha en `aria-label`. Su `id` del HTML es un número, porque los del grafo llevan `/`.
  No se ha probado con ninguno.
- Las flechas del mapa no se pueden pulsar con el teclado.

## Cómo se pinta

`dibujar` recibe una `Escena`, con todo ya calculado, y devuelve un texto: el interior del `<svg>`. `visualizador.ts` lo pone entero con
`innerHTML`, y solo si ha cambiado. Los estilos van en el propio SVG: la página no tiene que poner ningún CSS.

Lo que va después tapa a lo de antes, en este orden:

1. Las carpetas abiertas, de fuera adentro, las cerradas y los contornos de lo que aún no existía.
2. Las flechas.
3. Los nombres de las abiertas, tumbados en el suelo. Van después de todas las carpetas, porque el canto de las de dentro los taparía, y de las
   flechas, que los tacharían. Si la letra no llega a `ROTULO.minSuelo`, o la carpeta lleva rótulo, el nombre no sale. Encima van otra vez las
   **puntas** de las flechas no atenuadas, para que un nombre no esconda adónde llegan, y una zona transparente de 12 px para poder pulsarlas.
4. Los edificios, por `x + y`: el de delante, el último. Basta con eso porque todos miden 1×1 y ninguno pisa a otro.
5. Las mismas flechas otra vez, al 30 % y sin eventos: debajo no parece que trepen por los edificios, y encima no se pierden.
6. Las líneas guía, los rótulos y las píldoras.
7. Los botones.
8. La ficha.

- **El suelo es plano**: la cara de arriba de una carpeta está a la altura 0, esté donde esté, y su canto cuelga hacia abajo. Así las
  flechas van siempre por el mismo plano, sin escalones.
- **En un mapa pequeño las flechas adelgazan**, por debajo de `FLECHA.escala` (26 px por unidad) y hasta `FLECHA.fina`. Su punta va en grosores: si no,
  en `compacto` la de un paso sería más larga que la propia flecha.
- **Lo apagado baja de opacidad y no cambia de color**, porque el color es el estado ([ADR-03](ADR.md)). Una carpeta cerrada se apaga
  si lo está todo lo que se ve de ella. En un rótulo apagado baja más el fondo que la letra, que pasa a ser clara, y nada de detrás lo cruza: se tiene que leer. Lo seleccionado lleva el borde blanco, aunque además esté encendido, y lo que tiene el foco nunca se
  ve apagado.
- **Los botones**: cada carpeta lleva (+) o (−) en su esquina de delante, y la seleccionada y la señalada, además, (◎) y (✕). Si dos quedan a menos de
  18 px, el de la carpeta más pequeña sube por su borde derecho.
- **El color de una flecha** es el primero que se cumple: paso actual, paso, comparar, ciclo, `http`, que toque lo seleccionado, y el normal. El paso actual es
  además más grueso, y el rótulo de su destino lleva un cerco del mismo color: un paso sin flecha, como suele ser el primero, no se señala
  de otra forma. Uno de `vuelta` va a trazo fino y continuo: los trazos sueltos solo dicen que se pasa por algo escondido.
- **Las carpetas abiertas son más claras cuanto más adentro** (`COLOR.suelo`). Ninguno de esos tonos es el de un estado.
- **Todo atributo pasa por `etiqueta`, que lo escapa; un texto hay que pasarlo por `escapar`**: los nombres vienen del código mirado.

Para saber qué hay en un punto, una figura lleva `data-id`; un rótulo, `data-rotulo` y, si tiene número, `data-paso`, con el paso del que
avisaría; una flecha y su píldora, `data-flecha`, con las dos puntas en JSON, y un botón, `data-accion` y
`data-carpeta`. Un contorno lleva `data-contorno`, y no cuenta. Cómo se busca lo que hay debajo está en [El ratón](#el-ratón).

## Si quieres cambiar esto, toca aquello

Casi todo está en `ajustes.ts`. Los colores de los estados están en `estados`, en el JSON.

| Se quiere | Se toca |
|---|---|
| Edificios más o menos altos | `FIGURA.porLineas`, o `alturaDe` |
| Carpetas cerradas más grandes, o con el canto más grueso | `FIGURA.cerrada`, `FIGURA.carpeta` |
| Más o menos aire entre las cosas | `HUECO`, que va por profundidad |
| Más piezas por columna, o que algo quede en otro sitio | `ORDEN`; el algoritmo, en `capas` y `filas`, de `orden.ts`. Recoloca el mapa |
| Otra disposición de las raíces | El final de `colocar.ts` |
| Colores del suelo, las flechas, los rótulos y el gris de comparar | `COLOR` |
| Cuánto se atenúa cada cosa; sin contornos en «Antes» | `OPACIDAD` |
| Otra figura | `edificio` o `superficie`, en `dibujar.ts`. Si tapa otra zona, también `tapa`, en `iso.ts` |
| Flechas que rodeen más o crucen menos | `COSTE` |
| Grosor, trazos y esquinas de las flechas; qué color manda | `FLECHA`; `estilo`, en `dibujar.ts` |
| Qué rótulos salen y cuál manda; cuántos y a qué distancia | `prioridad`, en `rotulos.ts`; `ROTULO` |
| Qué dice una carpeta cerrada o la ficha | `textoCarpeta` y `detalle`, en `rotulos.ts` |
| Qué sale en `compacto` | `pedidos` y `botonesCon`, en `rotulos.ts` |
| Otro botón | `Boton` y `Aviso`, en `tipos.ts`; `botonesDe`, en `rotulos.ts`; `SIGNO`, en `dibujar.ts` |
| Las teclas | `TECLAS` y `FLECHAS`, en `visualizador.ts` |
| Duración de la animación, zoom, espera del ratón | `MOVIMIENTO` |
| Qué flechas salen al pulsar o al pasar | Nada de aquí: lo decide quien lo usa, con los grupos |

- Algunos tests repiten a propósito las medidas de `FIGURA` (las alturas, el 2×2, el triple de una carpeta): si se cambian, se cambian con ellas.
- Con `FIGURA.porLineas` a 0,8 falla otro: un edificio alto tapa la punta de una flecha muy corta que llega a él. Con 0,65 no.

## Cómo se mide

Desde `/human-code/lib`, sin compilar nada:

```bash
node visualizador/medir.ts [grafo.json] [--svg carpeta]    # sin fichero, con el ejemplo
```

Con `--svg` deja además en esa carpeta el dibujo de cada caso, a 1012×814. El ancho de los textos es aproximado, 7,4 px por letra: sin
navegador no se puede medir.

Con [el ejemplo](grafo.md#el-ejemplo) da esto:

| Caso | Flechas | Cruces | Pisan | Largo | Tapado | ms del peor |
|---|---|---|---|---|---|---|
| Cerrado, todas a la vez | 32 | 17 | 0 | 216 | 1 | 27 |
| Vista `listado-por-paginas` | 10 | 0 | 0 | 54 | 0 | 6 |
| `front/api` centrada | 9 | 0 | 0 | 49 | 5 | 3 |
| Las 5 vistas con pasos | 42 | 0 | 0 | 198 | 7 | 6 |
| Las 44 carpetas, una a una | 185 | 2 | 0 | 1002 | 21 | 2 |
| Las 156 piezas, una a una | 538 | 27 | 0 | 4092 | 210 | 6 |

Cambian de lado 0 de 43.789 parejas de hermanos, comparando entre sí 60 estados al azar, y ordenar tarda unos 9 ms. Los tiempos varían
con la máquina; lo demás sale siempre igual.

- **Cruces**: tramos de dos flechas que se cortan. Tocarse en una esquina o ir una sobre otra no cuenta.
- **Pisan**: flechas que pasan por la base de un edificio o una carpeta cerrada que no son sus puntas.
- **Largo** y **tapado**: lo que miden los caminos, y la parte que queda detrás de un edificio ajeno.
- **ms del peor**: colocar, elegir las flechas y trazar, en el caso que más tarda de la fila.

Debajo de las tablas dice también cuánto se tapa el tejado que peor queda: un 1 % con todo abierto y un 2 % en los estados al azar.

La segunda tabla es la de los rótulos: la suma de las 13 vistas del ejemplo, sin comparar, en cada tamaño del mapa.

| Mapa | Puestos | Sin rótulo | Con guía | Se pisan | Pasos y marcas perdidos | Tapan tejados | Tapan nombres |
|---|---|---|---|---|---|---|---|
| 1012×814 | 220 | 0 | 7 | 0 | 0 | 9 | 8 |
| 624×714 | 280 | 18 | 138 | 0 | 0 | 38 | 15 |
| 736×532 | 267 | 4 | 76 | 0 | 0 | 31 | 24 |
| 960×632 | 224 | 0 | 13 | 0 | 0 | 8 | 11 |

- **Puestos** y **sin rótulo**: los que salen y los que no, por falta de sitio o por el tope. Al encoger el mapa se ponen más porque
  menos nombres de carpetas abiertas se leen en el suelo.
- **Se pisan**: con otro rótulo, un botón o la punta de un paso.
- **Tapan tejados** y **tapan nombres**: los de otras piezas y los del suelo, aunque sea solo un trozo. En un mapa pequeño, **algún nombre
  del suelo no se lee entero**. Subir `ROTULO.nombre` lo mejora, a cambio de más líneas guía.

**Después de tocar `HUECO`, `COSTE`, `ORDEN` o `ROTULO`, en `ajustes.ts`, se lanza y se compara con estas tablas**, y si el cambio se queda,
se actualizan. Los tests fallan si una flecha pisa, algo cambia de lado, un rótulo pisa o se pierde un paso o una marca, pero no si hay más
cruces, flechas más largas o más líneas guía ([ADR-06](ADR.md)).

Lo que `medir.ts` no mide, tomado a mano en Chromium con el ejemplo:

| Qué | Cuánto |
|---|---|
| Lo que pesa en la página, junto y minificado | 40 KB; 18 con gzip |
| El `mostrar` más lento de las 13 vistas | 22 ms |
| `mostrar` con todo abierto, sin flechas | De 7 a 10 ms |
| Pasar por un nodo con todo abierto | 15 ms lo normal; 145 el peor |
| `mostrar` con todo abierto y todas las flechas, 399 | 2,8 s, casi todo en `trazar` |

## La página de prueba

Es el mapa solo, sin la app, en un HTML que se abre con `file://`. Desde `/human-code/lib`, con las dependencias de `just setup`:

```bash
node visualizador/tests/prueba.ts [grafo.json]    # sin fichero, con el ejemplo; dice dónde la deja
```

Queda en `visualizador/tests/salida/prueba.html`, que no va a git. **Después de cambiar el código hay que volver a generarla.** Su
política de seguridad (CSP) no deja pedir nada por la red.

Hace de app mínima, en `prueba-pagina.ts`: responde a cada aviso con un estado nuevo, y arriba tiene la vista, la versión, la lectura,
comparar, compacto y «Encuadrar». En la consola, `window.prueba` da el `estado`, los `avisos` recibidos, el `visualizador` y
`poner(campos)`, que cambia parte del estado: `prueba.poner({ seleccionado: null })`.

## Probarlo

Los tests rápidos están en `visualizador/tests/` y van con los demás de TypeScript de human-code ([cómo se lanzan](grafo.md#probarlo)). Usan el
ejemplo, grafos de pocas piezas hechos con `grafoDe`, de `apoyo.ts`, y los 60 estados al azar, que son siempre los mismos. El ejemplo no tiene nada
borrado: para eso está `grafoDeVersiones`, también de `apoyo.ts`. En esos
estados, «ninguna pisa» se comprueba con 50 flechas de cada uno, porque con todas tarda demasiado. Los rótulos se comprueban en las 13
vistas, sin paso y con cada paso como actual, a los cuatro tamaños de la tabla.

`azar.test.ts` pasa 300 `EstadoMapa` al azar, con todos los campos, `id` que no existen y listas vacías, del estado al texto del SVG: nada falla, no
sale ningún `NaN` y se cumplen las reglas. Si falla, imprime el estado con el que lo ha hecho.

Los de navegador, en `visualizador/tests/navegador/`, abren la página de prueba en Chromium y usan el ratón de verdad. También repiten lo
de los rótulos con la letra real, a 736×532 y a 624×714. Son un bloque de
`just test-offline-slow`. Sueltos, desde `/human-code/lib`, tardan menos de medio minuto:

```bash
node --test 'visualizador/tests/navegador/*.test.ts'
```

Cada uno se escribe con `probar`, de su `apoyo.ts`, que también falla si la consola da un error o la página pide algo por la red. Para
pulsar se usa `mapa.pulsar` y no `locator.click()`, que aprieta y suelta seguido y no vería fallos como el de repintar entre medias. Lo que
mueve el mapa se espera con `parado()`, que mira `data-animando`, y no con un tiempo fijo; casi todo lo de `apoyo.ts` ya lo hace. Antes de
comparar dos dibujos hay que sacar el ratón con `apartar()`.

## Lo que no está probado

- **Firefox, Safari, una pantalla táctil y un lector de pantalla.** Todo se ha probado solo con Chromium, ratón y teclado.
- **Un grafo con más de dos raíces**, y **otra rama que no sea la del ejemplo**: las medidas y las capturas son de una sola.
- **Comparar en un mapa pequeño** no pierde pasos ni piezas, pero sí el nombre de alguna carpeta abierta que no cabe: 8 en total a 624×714.
