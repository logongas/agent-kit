# Propuesta 2: arquitectura del visualizador

**Resumen de lo que decide**

1. **Sin ELK y sin nada en Python**: el orden lo calcula la página al abrirse, con un Sugiyama propio de unas 60 líneas de TypeScript. Tarda 3-7 ms, pesa 2 KB y da medidas parecidas a las de ELK, que pesa 1,65 MB. Con eso desaparecen `Orden` y `calcularOrden` de la API.
2. **Todas las carpetas están en el plano `z = 0` y su grosor se pinta hacia abajo.** Se ven elevadas 0,3, pero no tapan nada. Solo tapan los edificios.
3. **La colocación depende solo de `abiertas` y `visibles`**, nunca de las flechas pintadas. Por eso pasar el ratón o seleccionar no puede mover nada.
4. **Casi todo es puro**: de `EstadoMapa` a una escena de cadenas SVG por capas. Un solo fichero toca el DOM.

Lo marcado **(medido)** sale de un prototipo que he escrito y ejecutado (Node 24 y Chromium sin ventana, con `file://` y los datos de la rama 23 sacados de `prototipo.html`; equipo de 12 núcleos). Lo demás es **(supuesto)**. El prototipo era temporal y se ha borrado.

## 1. Dónde se calcula el orden

### Cifras (medido)

| | ELK (`elkjs`, última de npm) | Propio en TypeScript |
|---|---|---|
| Peso minificado | 1.649.276 B (`elk.bundled.js`) | 2.239 B |
| Con gzip | 478.786 B | 1.101 B |
| Comprimido y en base64, como podría ir en el HTML | 638 KB | no hace falta |
| Cargar + primer `layout` en Chromium | 55 + 71 ms | 0 |
| Ordenar la rama 23, sin repaso | 222-346 ms (Node) | 3,3-6,5 ms (Chromium) |
| Con el repaso `afina` de la referencia | 2.441-2.471 ms (Node) | 1.700-2.200 ms; 1.300 con un `colocar` más rápido |
| Con `file://` | Funciona: `elk.bundled.js` lo hace sin Worker real, bloqueando la página | Sin problema: es síncrono |
| Asíncrono | Sí | No |

Con 1.010 nodos, el propio tarda 10 ms; con 60 hermanos y 360 relaciones en una carpeta, 61 ms. Barajando 200 veces nodos y relaciones sale siempre el mismo orden.

### Calidad, con las figuras nuevas (medido)

Mismo `colocar` y mismo trazado en todas las filas; lo único que cambia es el orden. Cerrado / paginado / `api` centrada.

| Orden | Cruces | Flechas sobre edificios | Largo | Cambian de lado |
|---|---|---|---|---|
| ELK + repaso (`orden.json`) | 22/0/0 | 0/0/0 | 204/40/49 | 0 de 491 |
| **Propio, sin repaso** | **20/0/0** | **0/0/0** | **188/44/41** | **2 de 491** |
| Propio, sin repaso, `implementa` y `abre` con peso 1 | 20/0/0 | 0/0/0 | 188/63/41 | 0 de 491 |
| Propio + repaso, con los pesos de la fila anterior | 16/0/0 | 0/0/0 | 202/63/50 | 0 de 491 |

- Mis casos no son idénticos a los de la tabla de `diseno.md` (`casos.json` no está y los he rehecho: «cerrado» tiene 32 flechas, sin quitar `util` ni `app`). Las filas de aquí se comparan entre sí, no con aquella tabla.
- «Cambian de lado» compara todas las parejas de hermanos en seis casos: los tres, «Padre e hijos», `back/db` abierta y todo abierto. El 2 son parejas de capas distintas cuya altura relativa cambia; dentro de una capa y entre capas el orden es fijo por construcción.
- No gana en todo. Con `back/db` abierta, `orden.json` da 0 cruces y el propio, 4-6.

### Opciones, atacadas

- **ELK en la página.** A favor: probado y mantenido. En contra: 1,65 MB para usar una función de un algoritmo, y un «Calculando…». Lo que justificaba ELK era la calidad, y aquí no la mejora.
- **En Python, guardado en los datos.** A favor: la página no calcula. En contra: se ahorran 5 ms, a cambio de un campo más en el JSON, otra cosa que validar y que el orden quede lejos de quien lo usa. Cambiar un peso obligaría a volver a escanear.
- **Propio en TypeScript. Elegida.** En contra: hay que mantenerlo. Son 60 líneas sin dependencias, con tests, y si un día no basta se cambia un solo fichero.
- **El repaso no se incluye.** Baja 4 cruces en una vista que se abre sin flechas y cuesta 1,3 s y 35 líneas. Si hiciera falta, va en `orden.ts` y no toca nada más.

### El algoritmo (`orden.ts`)

Por cada carpeta, con sus hijos como nodos y, como aristas, las relaciones de **ejecución** de las dos versiones, subidas al hijo donde se separan:

1. Peso por relación, entero para que sumar no dependa del orden: `implementa` 30, `abre` 20, el resto 10; `flujo: "no"`, siempre 1. Los *mappers* no necesitan peso propio (medido: mismos cruces y largo).
2. Ciclos: entre dos, gana el sentido con más peso. En los demás, secuencia voraz de Eades (sumideros al final, fuentes al principio).
3. Capas: camino más largo; después 8 pasadas que llevan cada nodo a la capa posible que menos alarga sus flechas.
4. Dentro de la capa: 12 barridos de baricentro; los empates, por `id`.
5. Los que no tienen relaciones van en una última capa. Una capa de más de 4 se parte en columnas.

En la rama 23 sale `controller → usecase → domain → persistence` en `back/territorio`, y `app → portada, inicio, territorio → trabajador, common → ui, auth → api → util` en `front` (medido).

**Determinista en todos los navegadores**: solo `+ − × ÷` y comparaciones, sin `Math.hypot`, sin azar y ordenando por `id` con `<`, no con `localeCompare`. Solo probado en V8.

## 2. Módulos

```
human-code/lib/visualizador/
├── index.ts          exporta crearVisualizador y los tipos; nada más es público
├── tipos.ts          Visualizador, EstadoMapa, Aviso, Caja, Flecha, Rotulo, Escena
├── ajustes.ts        TODOS los números y colores que la persona querrá tocar
├── arbol.ts          índice del grafo: hijos, ruta, dentroDe, recuentos
├── orden.ts          el orden de cada carpeta (apartado 1)
├── colocar.ts        orden + abiertas + visibles -> posición de cada caja
├── flechas.ts        estado -> qué flechas se pintan (juntar, ciclos, trazos, pasos)
├── rutas.ts          flechas + posiciones -> por dónde va cada una
├── rotulos.ts        qué rótulos salen y dónde
├── figuras.ts        proyección y dibujo: cajas, flechas y rótulos como texto SVG
├── escena.ts         une lo anterior: (modelo, estado, cámara) -> Escena
├── visualizador.ts   lo único que toca el DOM: capas, cámara, animación, ratón, teclado
├── medir.ts          las medidas de calidad (solo desarrollo y tests)
└── tests/            *.test.ts (node) y navegador.test.ts (Playwright)
```

Sin clases ni inyección de dependencias: funciones y un cierre en `visualizador.ts`. Calculo unas 900 líneas en total (supuesto); mi prototipo de orden, colocación, rutas, rótulos y pintado ocupa 125 líneas muy apretadas.

| Módulo | Firma principal | ¿Puro? |
|---|---|---|
| `arbol.ts` | `indexar(g: Grafo): Arbol` | Sí |
| `orden.ts` | `ordenar(a: Arbol, rel: Relacion[]): Orden` | Sí |
| `colocar.ts` | `colocar(a: Arbol, o: Orden, abiertas: Set<string>, visible: (id) => boolean, enlaces: Enlace[]): Map<string, Caja>` | Sí |
| `flechas.ts` | `elegirFlechas(a: Arbol, rel: Relacion[], e: EstadoMapa): Flecha[]` | Sí |
| `rutas.ts` | `trazar(cajas: Map<string, Caja>, f: Flecha[], a: Arbol): Punto[][]` | Sí |
| `rotulos.ts` | `elegirRotulos(...): Rotulo[]` y `colocarRotulos(r, duros, blandos, zona): {puestos, perdidos}` | Sí |
| `figuras.ts` | `proyectar(c: Camara)`, `edificio()`, `losa()`, `flecha()`, `rotulo()`, todas `-> string` | Sí |
| `escena.ts` | `componer(m: Modelo, e: EstadoMapa, cam: Camara, t: MedirTexto): Escena` | Sí |
| `visualizador.ts` | `crearVisualizador(contenedor, grafo)` | No: DOM |

`MedirTexto = (texto: string) => number` se pasa desde fuera: en la página usa un `canvas` con caché; en los tests, 7,3 px por letra. Es lo único del navegador que necesita la parte pura.

```ts
interface Caja { x: number; y: number; w: number; h: number; clase: "pieza" | "abierta" | "cerrada" }
type Orden = Record<string, string[][]>;              // interno: ya no sale del visualizador
interface Flecha { de: string; a: string; cuantas: number; ciclo: boolean; trazos: boolean;
                   papel: "normal" | "http" | "acompaña" | "comparar" | "paso"; pasos: number[]; vuelta: boolean }
interface Escena { suelo: string; flechas: string; edificios: string; encima: string; rotulos: string; botones: string }
```

### De `mostrar(estado)` al SVG

```
mostrar(e)
 1. ¿cambian abiertas o visibles?   -> colocar           (< 3 ms, medido)
 2. elegirFlechas -> trazar                              (5-64 ms en las vistas medidas)
 3. ¿cambia 1, el encuadre o el tamaño? -> cámara nueva
 4. componer -> Escena -> cada capa se cambia solo si su texto es distinto
 5. si ha cambiado 1 o 3, animar
```

- Las claves de los pasos 1 y 3 son el texto de esos campos ordenados, comparado con el anterior. **Pasar el ratón solo llega al 2 y al 4** (hueco 4 de `objetivo.md`).
- Una capa es un `<g>` y se reemplaza entera con `innerHTML`. Pintar y medir el DOM cuesta 1-2 ms en vistas normales y 4,7 con las 156 piezas abiertas, 1.095 elementos (medido). No hace falta comparar elemento a elemento.
- Todo texto que venga del JSON pasa por `escapar()` en `figuras.ts`; hay un test con `<`, `&` y comillas.

## 3. Colocación

- **Edificio** 1×1, alto `0,9 + 0,5·log₁₀(1 + líneas)`. Con estas alturas **ningún edificio queda tapado en más del 60 %**, ni con todo abierto (0 de 156) ni en `back/db` con `V4__territorio` (0 de 15) (medido). Los huecos de la referencia valen sin tocarlos.
- **Losa**: la cara de arriba en `z = 0` y los lados de `z = −0,3` a `0`. Anidadas se ven escalonadas. Gracias a esto no hay que sumar alturas por profundidad ni en las flechas ni al pulsar. Exige que el margen interior sea de al menos 0,3; es 0,45.
- **Cerrada**: 1,9×1,9. Su rótulo la rebasa a veces, y se lee bien en las capturas.
- **Alineación**: cada nodo se acerca a la altura de sus vecinos sin adelantar a nadie (como la referencia), con dos cambios:
  - usa **todas** las relaciones de ejecución entre lo visible, no las flechas pintadas. Con las de cada vista cambiaban 17 parejas de 491; así, 0-2 (medido);
  - una capa no puede empezar antes que su carpeta ni estirarse más que la capa más alta ×1,3. Sin esos dos límites, con todo abierto el mapa llegaba a 157 de fondo; con ellos, 46 (medido).
- **Antes / Después**: se coloca con lo visible en las dos versiones. Lo que no existe en la elegida deja su contorno a trazos en el suelo, sin rótulo ni flechas.
- **Raíces en U**, igual que la referencia: las impares, en espejo y desplazadas bajo su entrada. Vale para cualquier número de raíces.
- Una carpeta sin nada visible no se pinta. Un `id` que no exista en `abiertas` o `visibles` se ignora.

## 4. Flechas

`elegirFlechas`: filtra por versión, lectura y `grupos`; sube cada punta a lo más concreto que se ve; junta las iguales; dos sentidos dan `ciclo`. Los pasos no se juntan con las demás, pero dos pasos con las mismas puntas son una flecha con los dos números. Una flecha cuyas puntas acaban en el mismo sitio no se pinta; su paso conserva el número en el rótulo.

**A trazos**: desde cada pieza visible se recorren solo piezas fuera de `visibles`; si se llega a otra visible sin relación directa, flecha a trazos.

`trazar` es el Dijkstra de la referencia (celda 0,2; girar, cruzar, ir encima, pisar), con el suelo tapado **exacto** en lugar del recorte a 1,6:

```ts
/** ¿El edificio tapa este punto del suelo? Un punto a altura t se ve donde el suelo (x−t, y−t). */
const tapa = (v: Caja, alto: number, x: number, y: number) =>
  Math.max(0, v.x - x, v.y - y) <= Math.min(alto, v.x + v.w - x, v.y + v.h - y);
```

- Entrando por el centro de una cara trasera, el edificio solo tapa los últimos 0,5 de flecha, **mida lo que mida**. Por eso la altura nueva no estropea las puntas.
- La punta se acorta hasta donde su propio edificio deja de taparla, y elegir ese lado tiene un coste. Puntas tapadas: 0 en cerrado y en el paginado, 2 de 9 en `api`, donde la flecha acaba en una carpeta abierta detrás de otros edificios (medido). Largo tapado: 1 % / 0 % / 5 %.

**Tiempo de trazado al pasar por un nodo** (medido, Node):

| Mapa | Celda 0,2: mediana / p90 / máx. | Celda 0,3 |
|---|---|---|
| Cerrado | 9 / 22 / 25 ms | 3 / 10 / 12 |
| 17 carpetas abiertas, todo visible | 41 / 138 / 280 ms | 16 / 57 / 116 |
| Todo abierto (no hay botón para eso) | 61 / 274 / 636 ms | 25 / 106 / 279 |

Celda 0,2 y, si la cuadrícula es grande (más de 15.000 celdas), 0,3. El aviso `pasar` se manda tras 60 ms de ratón quieto en un nodo, para no trazar al cruzar el mapa.

## 5. Pintado, rótulos y cámara

**Orden de las capas**, de abajo arriba:

1. `suelo`: losas por profundidad, contornos de «Antes».
2. `flechas`.
3. `edificios`, por `x + y`. Las bases no se solapan y son iguales, así que ese orden es exacto.
4. `encima`: las mismas flechas al 30 % y sin eventos. Lo que pasa por detrás se intuye en vez de perderse. No se usan trazos para esto, que ya significan otra cosa. También van aquí los nombres del suelo.
5. `rotulos` y números de las flechas.
6. `botones`.

**Rótulos.** Dos listas de obstáculos:

- *Duros*, que nunca se pisan: rótulos ya puestos (con su número dentro), puntas de flechas numeradas, números de flecha y botones. Así, «ninguno tapa el número de otro» se cumple por construcción.
- *Blandos*, que se evitan pagando: flechas y edificios.

Se recorren por prioridad: 0 pasos, 1 seleccionado y `marcas`, 2 carpetas y lo que no está `igual`, 3 nombres de carpeta que no caben en el suelo, 4 lo demás. Cada uno coge la posición libre más barata de una rejilla alrededor de su pieza, con línea guía si se aleja más de 20 px. A partir de 40, solo entran los de prioridad 0 y 1. Si uno de estos no cabe, se busca en toda la zona y, si tampoco, se encima sobre uno de menos prioridad, que se retira: un paso nunca se pierde.

Medido a 1012×800: cerrado 17 de 17, paginado 11 de 11 (los 8 números), `api` 22 de 22, `db` 30 de 32. Entre 0,1 y 12 ms. La retirada del último párrafo no se ha probado.

**Cámara.** `{S, X, Y}`. Encaja el `encuadre` en el contenedor con un margen de 30 px y `S ≤ 46`. El visualizador ocupa **todo** su contenedor y la app decide cuánto mide; un `ResizeObserver` vuelve a encajar. Arrastrar (desde 5 px) y la rueda (`S` de 8 a 110, hacia el cursor) cambian la cámara, que se mantiene hasta que cambien `abiertas`, `visibles` o `encuadre`. Cámara, foco y nodo bajo el ratón son lo único que guarda el visualizador por su cuenta: no alteran *qué* se ve. Arrastrar mueve un `transform`; al soltar se recolocan los rótulos.

**Animación.** 250 ms, `k²(3 − 2k)`, con cajas y cámara a la vez; lo nuevo crece desde el centro de su carpeta. Mientras dura se pintan solo losas y edificios; flechas y rótulos entran al final con un fundido de CSS. Un `mostrar` a mitad parte de donde esté. Con `prefers-reduced-motion` no hay animación. Componer y pintar cuesta 1-6 ms (medido), así que cabe en un fotograma; la animación en sí no se ha probado.

**Ratón.** Un solo juego de escuchas en el `<svg>`, con `data-id` y `data-accion`. Se usa `pointerdown` + `pointerup` sobre el mismo `data-id`, no `click`: si una capa se reemplaza entre medias, `click` llega al padre. `pasar` no se repite si el `id` es el mismo.

**Teclado.** El `<svg>` tiene un solo `tabindex="0"` y `aria-activedescendant`, para que reemplazar capas no pierda el foco. Las flechas van al nodo más cercano en esa dirección de la pantalla; `Inicio` y `Fin`, al primero y al último; `Intro`, pulsar; `+` y `−`, abrir y cerrar; `c`, centrar; `Supr`, esconder. Tab entra y sale del mapa. El nodo con foco manda el aviso `pasar`, así que enseña sus flechas igual que el ratón. Las teclas que atiende no suben a la app; Escape siempre sube. Cada nodo lleva `aria-label` con nombre, estado en palabras y líneas.

**Botones.** (−)/(+) en la esquina cercana, siempre; (◎) y (✕) al pasar o con el foco. Si dos se pisan con carpetas anidadas, el de la interior se desplaza por su borde derecho de 18 en 18 px.

## 6. La API

```ts
export function crearVisualizador(contenedor: HTMLElement, grafo: Grafo): Visualizador;

export interface Visualizador {
  mostrar(estado: EstadoMapa): void;                  // siempre el estado completo
  alAvisar(f: (aviso: Aviso) => void): void;          // un solo oyente: la app
  destruir(): void;                                   // quita escuchas, ResizeObserver y el SVG
}

export interface EstadoMapa {
  version: "antes" | "ahora";
  abiertas: string[];
  visibles: string[] | null;                          // piezas; null = todas
  apagados: string[];
  seleccionado: string | null;
  resaltados: string[];                               // NUEVO
  flechas: {
    lectura: "dependencia" | "ejecucion";
    grupos: { de: string[] | null; a: string[] | null }[];   // CAMBIA: vale la que cumpla alguno
    juntarEn?: string[];                              // NUEVO
  } | null;
  extra: { de: string; a: string; papel: "acompaña" | "comparar" }[];
  pasos: { de: string | null; a: string; vuelta?: boolean }[];
  pasoActual: number | null;
  rotulos: Record<string, string>;
  marcas: Record<string, string>;
  encuadre: "todo" | string[];
  compacto: boolean;                                  // NUEVO
}

export type Aviso =
  | { accion: "pulsar" | "abrir" | "cerrar" | "centrar" | "esconder"; id: string }
  | { accion: "pasar"; id: string | null }
  | { accion: "pulsar-flecha"; de: string; a: string }
  | { accion: "pulsar-paso"; paso: number };          // CAMBIA: posición desde 0, como pasoActual
```

`Orden`: deja de ser público, y con él `cargar` y `calcularOrden`. La página tiene un solo grafo y ordenar ya no tarda ni es asíncrono.

| Cambio | Por qué |
|---|---|
| `flechas.grupos` | «Las que tocan X» es «salen de X **o** llegan a X» (hueco 2) |
| `flechas.juntarEn` | Una carpeta abierta cuenta como una sola punta. El diseño pide «a lo más concreto que se vea» y a la vez que centrarse en `api` deje 7 flechas entre carpetas: sin esto se contradicen. (◎) manda `["front/api"]` |
| `resaltados` | Encender una pieza al pasar por su zona de la captura sin seleccionarla |
| `compacto` | El mapa pequeño de al lado del código: solo el rótulo del seleccionado, sin botones |
| `pulsar-paso` con número | No hay motivo para que sea texto |
| `mostrar` no lanza | Un `id` desconocido se ignora. Un enlace viejo no puede romper la página |

**En el JSON del grafo**: ningún campo nuevo. Necesita que se cumpla lo que ya dice el anexo 1: `flujo` y `en` en todas las relaciones, `lineas` y `estado` en las piezas, `estados[].color`. Se confirma que **no hay `orden.json`** ni orden dentro del grafo, y que el orden en que vengan nodos y relaciones no importa. «2 borradas» lo cuenta el visualizador con las piezas `en: "antes"`.

**En la app**: no hay «Calculando…». El estado efímero del ratón se combina en la app y se manda con `mostrar` completo. Al abrir, `flechas` es `null`.

## 7. Compilar, probar y medir

**Dependencias de desarrollo**: `typescript`, `esbuild` y `playwright`. **De ejecución: ninguna.** El visualizador no se compila solo: la app lo importa y `esbuild` lo mete en el único script del HTML. Un `package.json` en `human-code/lib/`, compartido con `grafo/` y `app/`. `tsc --noEmit` con `strict` comprueba los tipos.

Los tests puros se lanzan con `node --test`: Node 24 ejecuta `.ts` directamente (comprobado), sin vitest. Obliga a importar con `.ts` y a no usar `enum` ni propiedades de parámetro.

| Parte | Cómo se prueba | Receta |
|---|---|---|
| `orden` | Cadena, rombo, ciclo de 2 y de 3, capa de 5 partida, sueltos; barajar la entrada da lo mismo | `test-offline-fast` |
| `colocar` | Nada se solapa; todo cabe en su padre; el orden se cumple en 50 combinaciones al azar con semilla; las flechas del estado no mueven nada | `test-offline-fast` |
| `flechas` | `shared` y `trabajador` en las dos lecturas; juntar, ciclo, trazos, `grupos`, `juntarEn`, dos pasos iguales | `test-offline-fast` |
| `rutas` | `tapa` contra casos hechos a mano; ninguna pisa un edificio; con sitio, la punta se ve | `test-offline-fast` |
| `rotulos` | Ninguno se pisa; pasos y seleccionado salen siempre; tope de 40 | `test-offline-fast` |
| `figuras`, `escena` | Alturas 0,90 / 1,42 / 2,86; escapado; una `Escena` sin flechas al abrir | `test-offline-fast` |
| `visualizador` | Chromium con `file://`: avisos, arrastrar sin pulsar, rueda, teclado, foco tras repintar, pasar no mueve nada, sin errores en la consola | `test-offline-slow` |

Datos: el `grafo.json` de ejemplo de la rama 23 que deja la pieza 1. No hay comparación de capturas píxel a píxel: fallaría con cada cambio que pida la persona.

### `medir.ts`

`medir(cajas, rutas, flechas, rotulos): Medidas`, sobre los mismos datos que se pintan. Se lanza a mano con `node lib/visualizador/medir.ts grafo.json` y enseña una tabla con cerrado, paginado, `api`, «Padre e hijos», `back/db` y todo abierto.

| Medida | Cómo |
|---|---|
| Cruces | Parejas de tramos que se cortan de verdad |
| Flechas sobre edificios | Muestreo cada 0,05 dentro de una base ajena |
| Largo, y % tapado | Suma de tramos; % de muestras con `tapa` verdadero |
| Puntas tapadas | La punta cumple `tapa` con algún edificio |
| Parejas que cambian de lado | Hermanos cuyo orden en `x` o en `y` se invierte entre dos casos |
| Edificios tapados | 192 puntos de sus tres caras; cuenta si más del 60 % queda detrás de otro |
| Rótulos | Perdidos, con guía y solapados (esta tiene que ser 0) |

Un test falla si se pasan unos límites con holgura en los tres casos de la tabla: cruces 25/1/1, sobre edificios 0/0/0, largo 230/60/60, solapados 0. Son una alarma, no un valor exacto: se cambian a sabiendas.

## 8. Dónde se toca cada cosa

| Lo que pedirá la persona | Fichero |
|---|---|
| Color de un estado | `estados` del JSON (lo escribe el escáner) |
| Colores de carpetas, flechas, rótulos y fondo | `ajustes.ts`, `COLORES` |
| Altura de edificios y losas | `ajustes.ts`, función `altura(lineas)` y `LOSA` |
| Huecos, margen, tamaño de una cerrada, piezas por columna | `ajustes.ts`, `HUECOS` |
| Que las flechas giren menos, se separen o rodeen más | `ajustes.ts`, `COSTES` (cada uno con una línea que dice qué hace subirlo) |
| Qué queda cerca de qué | `ajustes.ts`, `PESOS` por clase de relación |
| Qué rótulos salen y cuántos | `rotulos.ts`, `elegirRotulos`; tope y distancias, en `ajustes.ts` |
| Otra figura, sombras, un icono | `figuras.ts`: `edificio()` o `losa()`. Si cambia la base o lo que tapa, también `tapa` |
| Qué se ve delante | El orden de las capas en `visualizador.ts` |
| Duración, zoom, teclas | `ajustes.ts` |

`ajustes.ts` son constantes con comentario, sin opciones al crear el visualizador ni fichero de configuración: se cambia, se compila y se ve. Después de tocar huecos, costes o alturas, se lanza `medir.ts`.

## 9. Lo que no se ha comprobado

- «Antes» con piezas perdidas, los trazos, el gris de «Comparar con…», la animación, el teclado, los botones que se pisan y el arrastre: no estaban en el prototipo.
- `flujo` no existe en los datos viejos. Como `"no"` he usado «el destino es un modelo»; con los datos del escáner nuevo **hay que repetir la tabla del apartado 1**.
- Solo una rama y solo Chromium. Con otra forma de proyecto el orden propio podría salir peor; es un fichero aislado y el repaso o ELK se pueden poner detrás de la misma función.
- Con «Todo cerrado» y las 32 flechas a la vez sigue habiendo 20 cruces: no es de colocación, es que son muchas. Por eso se abre sin ellas.
