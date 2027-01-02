---
description: Qué pinta el visualizador y qué promete (su API con los tipos, figuras, alturas, colocación, flechas, rótulos y números). Cómo lo hace por dentro está en la arquitectura del visualizador.
---

# 2. El visualizador

Recibe un [`grafo.json`](1-grafo-json.md) y un `EstadoMapa`, y pinta. No sabe qué es un filtro, una captura, un recorrido ni un diff: solo qué nodos se ven, qué carpetas están abiertas y qué flechas van. Tampoco cambia nada por su cuenta: si se pulsa (−), **avisa**, y es la app la que le manda el estado nuevo.

Este anexo dice **qué** hace. Los módulos, los algoritmos con su código, los números ajustables, las medidas y las pruebas están en [arquitectura-visualizador](../notas/arquitectura-visualizador.md). Si se contradicen, manda este anexo.

## API

```ts
function crearVisualizador(contenedor: HTMLElement, grafo: Grafo, avisar: (aviso: Aviso) => void): Visualizador;
function alturaDe(lineas: number): number;        // la fórmula de la altura, para la leyenda de la app

interface Visualizador {
  mostrar(estado: EstadoMapa): void;              // siempre el estado completo, no los cambios; síncrono
  encuadrar(): void;                              // olvida la cámara de la persona y vuelve al `encuadre`
  destruir(): void;
}
```

Hay un grafo por página. El orden de los nodos lo calcula `crearVisualizador` y no sale fuera.

### `EstadoMapa`

```ts
interface EstadoMapa {
  version: "antes" | "ahora";
  lectura: "dependencia" | "ejecucion";
  abiertas: readonly Id[];
  visibles: readonly Id[] | null;
  apagados: readonly Id[];
  seleccionado: Id | null;
  flechas: readonly Grupo[];
  resaltado: { ids: readonly Id[]; flechas: readonly Grupo[] } | null;
  extra: readonly { de: Id; a: Id; papel: "acompaña" | "comparar" }[];
  pasos: readonly { de: Id | null; a: Id; vuelta?: boolean }[];
  pasoActual: number | null;
  rotulos: Readonly<Record<Id, string>>;
  marcas: Readonly<Record<Id, string>>;
  encuadre: "todo" | readonly Id[];
  compacto: boolean;
}
interface Grupo { de: readonly Id[] | null; a: readonly Id[] | null }
```

| Campo | Qué es |
|---|---|
| `version` | Qué nodos y relaciones cuentan, según su `en` |
| `lectura` | `"dependencia"`: todas las relaciones, de `de` a `a`. `"ejecucion"`: solo las de `flujo` distinto de `"no"`, y las `"inverso"` dadas la vuelta. Es una para todo el mapa |
| `abiertas` | Carpetas abiertas. El resto se pinta cerrado |
| `visibles` | Piezas que se ven, **de las dos versiones**, o `null` si todas. Una carpeta se ve si tiene dentro algo visible. Si se quitaran las borradas en «Ahora», el mapa se movería |
| `apagados` | Ids que se ven atenuados |
| `seleccionado` | Pieza o carpeta |
| `flechas` | Qué relaciones se pintan: las que cumplan **alguno** de los grupos. `[]` es ninguna |
| `resaltado` | Lo que está bajo el ratón, aquí o en la captura. Nunca recoloca, ni mueve la cámara, los rótulos o las demás flechas |
| `extra` | Flechas sueltas. `"comparar"` va en gris, con las piezas que son su punta y no la de un paso |
| `pasos` | Las flechas numeradas; las de vuelta, a trazo fino |
| `pasoActual` | Posición **desde 0**, o `null` para ver todos igual. El rótulo enseña uno más |
| `rotulos` | Texto que sustituye al nombre |
| `marcas` | Un signo en el rótulo, para unirlo con la captura: una letra, o `▣` en la página de una pantalla |
| `encuadre` | A qué se acerca la cámara |
| `compacto` | El mapa pequeño de al lado del código: solo los rótulos del seleccionado y del paso actual, y sin botones |

- En un `Grupo`, `de` y `a` se cumplen a la vez, y `null` es cualquiera. «Las que tocan X» son dos: `[{de: ["front/api"], a: null}, {de: null, a: ["front/api"]}]`. Una carpeta vale por todo lo que lleva dentro, y es **una sola punta aunque esté abierta**: sale una flecha por vecino, y ninguna de las de dentro.
- Si hay `pasos` y los grupos de `flechas` o de `resaltado` pintan alguna, los pasos se atenúan. Si no pintan ninguna, no.
- Un id de `encuadre`, `resaltado`, `marcas` o `seleccionado` que está dentro de una carpeta cerrada vale por esa carpeta.
- Un id desconocido se ignora con un `console.warn`: puede venir de un enlace viejo.

### `Aviso`

```ts
type Aviso =
  | { accion: "pulsar" | "pasar"; id: Id | null }
  | { accion: "abrir" | "cerrar" | "centrar" | "esconder"; id: Id }
  | { accion: "pulsar-flecha"; de: Id; a: Id }
  | { accion: "pulsar-paso"; paso: number };
```

| `accion` | Cuándo |
|---|---|
| `"pulsar"` | Se pulsa una pieza o una carpeta; con `null`, el fondo |
| `"pasar"` | El ratón o el foco entra en un nodo; con `null`, sale |
| `"abrir"`, `"cerrar"` | (+) y (−) de una carpeta |
| `"centrar"`, `"esconder"` | (◎) y (✕) |
| `"pulsar-flecha"` | Con `de` y `a`, que pueden ser carpetas |
| `"pulsar-paso"` | Con su posición, desde 0. En un rótulo con varios («3–8»), el primero o, si el actual está dentro, el siguiente |

## Figuras

La unidad es el lado de un edificio: 1.

| | Fichero | Carpeta |
|---|---|---|
| Qué parece | Un edificio | Una superficie un poco elevada |
| Base | Siempre cuadrada, de 1×1 | Cerrada, de 2×2. Abierta, según lo que tenga dentro y cómo quede colocado |
| Altura | `3·C + 0,5 · log₁₀(1 + líneas)` | `C = 0,3`, siempre |
| Color | El de su `estado` | Uno solo y neutro, que no es de ningún estado |

- `líneas` es `mas + menos`. Un fichero sin cambios mide 0,9, **justo el triple que una carpeta**. No hay tope: hasta `V4__territorio.sql`, el fichero más largo de la rama 23, se queda en poco más del triple que uno sin cambios.

  | Líneas cambiadas | 0 | 1 | 10 | 100 | 200 | 8.381 |
  |---|---|---|---|---|---|---|
  | Altura | 0,90 | 1,05 | 1,42 | 1,90 | 2,05 | 2,86 |

  El precio del logaritmo es que 100 y 200 líneas casi no se distinguen. Por eso el número exacto sale en la ficha, al pasar por la pieza.
- La altura de un fichero se mide desde el suelo de su carpeta. **Todas las carpetas tienen la cara de arriba en el mismo plano**, y su canto de 0,3 cuelga hacia abajo: se ven igual de elevadas, y las flechas no necesitan rampas.
- Una carpeta **cerrada** es la misma superficie sin nada encima, con su rótulo en dos líneas: «controller» y «15 de 15» (piezas que no están `igual`, del total), más «· 2 borradas» si las hay. Su altura no cambia: cuánto ha cambiado lo dice el texto.
- Un nodo apagado baja de opacidad pero conserva figura y color.
- Los botones (−), (◎) y (✕) van en la esquina más cercana de la superficie; en una cerrada, (+) en lugar de (−). Para no llenar el mapa, (◎) y (✕) salen al pasar por la carpeta, con el foco o si está seleccionada; (−) y (+), siempre.

Dibujadas y medidas con los datos de la rama 23, ninguna flecha pisa un edificio y ningún tejado queda tapado a más de la mitad.

## Colocación

**Ordenar**, una sola vez, al crear el visualizador. Un grafo por carpeta: sus hijos, unidos por las relaciones de todo lo que llevan dentro, y un algoritmo Sugiyama propio que da a cada hijo **columna y fila**. Sin ELK: da la misma calidad, tarda unos 7 ms y el visualizador entero pesa 31 KB, frente a 1,5 MB ([medidas](../notas/arquitectura-visualizador.md#2-dónde-se-calcula-el-orden)).

- Usa la lectura de **ejecución**, no la de dependencia. Con la otra, `persistence` quedaría antes que `domain`, porque es ella la que implementa sus interfaces, y no saldría controller → usecase → domain → persistence.
- Pesos: 10; `"abre"`, 20; `flujo: "no"`, 1.
- Se calcula con los nodos y relaciones de las dos versiones juntas.
- Una capa con más de 4 nodos se parte en varias columnas, para siempre, para que la carpeta no salga larguísima.
- En un ciclo (provincia y municipio se usan en los dos sentidos) manda el sentido con más peso.
- Para el mismo grafo sale siempre igual. Si la rama cambia y se genera otro, algo puede cambiar de sitio.

**Colocar**, en cada `mostrar`. Pone las columnas una tras otra y las filas con un centro común, y suma posiciones. Solo quita los huecos de lo que no se ve.

- Las posiciones dependen **solo** de `abiertas` y `visibles`. Nada cambia de lado, ni en horizontal ni en vertical, al abrir, cerrar, filtrar o esconder; y al pasar a «Antes», no se mueve nada.
- Las raíces van en U: `front` arriba, de izquierda a derecha, y `back` debajo, de derecha a izquierda, con su entrada bajo la salida del front.

**Antes / Después.** Ocupa sitio lo visible de las dos versiones. En «Antes», lo que aún no existía deja en el suelo un contorno a trazos, solo el de más afuera, sin rótulo y sin poder pulsarse. En «Ahora», lo borrado deja el hueco y suma en el contador de su carpeta. Un paso cuyo destino no existe en esa versión conserva su rótulo y su número, atenuados.

El código está en [El orden](../notas/arquitectura-visualizador.md#5-el-orden-ordents) y [La colocación](../notas/arquitectura-visualizador.md#6-la-colocación-colocarts).

## Flechas

- Van **a lo más concreto que se vea**: si una punta está en una carpeta cerrada, la flecha llega a la carpeta.
- Las que acaban con las mismas puntas se juntan en una, con su número. Si hay en los dos sentidos, una sola con dos puntas y otro color: es un ciclo de verdad, porque solo se pinta una lectura.
- **Si pasa por algo escondido, a trazos**: cuando el camino de una pieza visible a otra visible solo atraviesa piezas que no están en `visibles`. No desaparece, porque parecería que no hay relación. Estar en una carpeta cerrada no es estar escondido.
- Las `http` llevan otro color y su texto, con cuántas peticiones juntan: «HTTP 16».
- El trazado busca el camino más barato por una cuadrícula: cuesta girar, cruzar otra flecha y, sobre todo, pasar por encima o por detrás de un edificio. Los pasos se trazan los primeros, para que tengan el mejor camino.
- Se pintan debajo de los edificios y otra vez encima, muy tenues, para no perderlas.

Detalle en [Las flechas](../notas/arquitectura-visualizador.md#7-las-flechas).

## Rótulos y números

- Cada pieza visible lleva su nombre; cada carpeta abierta, el suyo escrito en el suelo.
- Un paso se numera en el rótulo de su destino, con el número dentro. Si una pieza recibe varios, salen todos: «1 · 4», «3–8». El primer paso sin `de` numera `a`. Un paso con las dos puntas en la misma carpeta cerrada no lleva flecha, pero su número sale en ella.
- Si no cabe junto a su pieza, el rótulo se separa con una línea guía. Prioridad: pasos; seleccionado, `marcas` y puntas de `comparar`; carpetas cerradas; lo nuevo, cambiado o borrado; lo demás; y los apagados.
- Un rótulo nunca tapa a otro, un botón ni la punta de una flecha numerada. Los de los pasos y las marcas no se pierden nunca.
- Hay un tope de 40, que solo cuenta los de las tres últimas prioridades que caen en la ventana: al acercarse vuelven los nombres.
- **Ficha**: junto al nodo bajo el ratón o con el foco salen su nombre, su estado con palabras y sus líneas («Nuevo · +87 −0»), o «4 de 6 cambiadas». La pone el visualizador sin que la app haga nada.

Detalle en [Pintado y rótulos](../notas/arquitectura-visualizador.md#8-pintado-y-rótulos).

## Cámara

- Encaja lo del `encuadre` cuando este cambia o se llama a `encuadrar()`; y cuando cambian las figuras o el tamaño, si la persona no la ha movido. Arrastrar desplaza y la rueda acerca hacia el cursor. No se gira, y no avisa a la app.
- Si la persona la ha movido, al abrir o cerrar se queda quieto lo último que pulsó.
- **Al entrar en `compacto` se guarda la cámara de la persona, y al salir se devuelve** si el `encuadre` y las figuras son los de antes. Si no, mirar un fichero haría perder el sitio.
- Cambiar a la vez de tamaño, `compacto` y `encuadre` es un solo encaje; `mostrar` y `encuadrar()` seguidos, una sola animación.
- El paso de un estado a otro se anima poco (250 ms) para que se vea qué se abre. Con `prefers-reduced-motion`, nada.

Detalle en [Cámara, animación, ratón y teclado](../notas/arquitectura-visualizador.md#9-cámara-animación-ratón-y-teclado).

## Accesibilidad y tamaño

- El color no es la única señal: el rótulo lleva el estado en la forma de su borde, y la ficha lo dice con palabras.
- El mapa es **una sola parada de Tab**. Dentro se va con las flechas al nodo más cercano en esa dirección; Intro pulsa; `+`, `-`, `c` y Supr abren, cierran, centran y esconden. Escape y las demás teclas son de la app.
- Probado con 156 piezas. Con más, lo que falla antes es que no se lea, no la velocidad.

## Pruebas

Los tests solo fallan por **reglas**: una flecha que pisa un edificio, dos hermanos que cambian de lado, un rótulo tapado o un paso o una marca sin rótulo. Los cruces y el largo se miden y se imprimen. Los rótulos se prueban a 1012×814 y 624×714 y, con la banda del paso, a 736×532 y 960×632. El resto, en [Compilar, probar y medir](../notas/arquitectura-visualizador.md#11-compilar-probar-y-medir).
