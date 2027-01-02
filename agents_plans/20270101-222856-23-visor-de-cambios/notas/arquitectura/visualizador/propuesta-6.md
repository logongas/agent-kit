# Visualizador: propuesta 6

**En una frase**: todo son funciones puras que acaban en una `Escena` (polígonos, flechas y rótulos ya en píxeles) y un solo fichero la convierte en SVG; el orden lo calcula la propia página con un Sugiyama pequeño, sin ELK, en unos 70 ms.

Lo marcado **[M]** lo he medido con un prototipo mío (unas 150 líneas muy apretadas de TypeScript, ya borrado) y los datos reales de la rama 23 (156 piezas, 46 carpetas, 399 relaciones), en Node 24 y en Chromium sin ventana con `file://`. Lo marcado **[S]** es supuesto.

## 1. Dónde se calcula el orden

**En la página, al cargar el grafo, con un algoritmo propio en TypeScript y síncrono.** No se guarda en el JSON, no hay Worker ni «Calculando…».

### Peso y tiempo [M]

| | ELK (`elkjs` 0.12.2) | Propio |
|---|---|---|
| Peso minificado con esbuild | 1.496 KB | unos 18 KB **todo** el prototipo (orden, colocar, trazar, rótulos y pintado) |
| Con gzip / brotli | 452 / 347 KB | 8,6 KB con gzip |
| Solo leer el script en Chromium | 53-59 ms | inapreciable |
| Calcular el orden de la rama 23 | 2,4-2,7 s en Node, con `afina`; 0,4 s sin él | 44-83 ms en Chromium |
| Con 406 y 810 nodos (la rama copiada 2 y 4 veces) | no medido | 19 y 39 ms (*) |
| Licencia | EPL-2.0 o GPL-3.0 | la del kit |

(*) Menos que con una sola copia porque el repaso solo mira los dos primeros niveles y las copias bajan el árbol uno.

Casi todo el tiempo de la referencia no es ELK: es `afina`, que llama a `colocar` miles de veces.

### Calidad [M]

Los dos órdenes, con **el mismo** `colocar` y el mismo trazado y las figuras nuevas. Cada celda es cruces / flechas que pisan un edificio / largo.

| Orden | 5 vistas con pasos | Todo cerrado, 33 flechas | 44 carpetas, centradas una a una |
|---|---|---|---|
| ELK + `afina` | 0 / 0 / 178 | 20 / 0 / 197 | 1 / 0 / 1000 |
| Propio + repaso corto | 0 / 0 / 183 | 20 / 0 / 197 | 1 / 0 / 993 |

En `front` y `back` salen las mismas columnas que con ELK, y `back/territorio` da controller → usecase → domain → persistence.

Para no ajustarlo a un solo proyecto, lo repetí con 8 grafos sacados de este quitando al azar un 20 % de las piezas y un 20 % de las relaciones. Suma de cruces, cerrado / centradas: ELK + `afina` 69 / 4; propio con repaso corto 80 / 7; propio con repaso completo 68 / 5 (pero unos 650 ms). El corto es algo peor en «todo cerrado con todas las flechas», que la decisión 27 impide ver. Si otra rama lo pide, se sube `ORDEN.hondo`.

### Por qué no las otras

- **ELK en la página**: 1,5 MB más en cada HTML y más de 2 s de página bloqueada para el mismo resultado.
- **Python al escanear**: cumple a la letra «una vez por rama», pero el repaso necesita `colocar`, que tiene que estar también en la página. Serían dos `colocar` en dos lenguajes, y cada cambio de huecos habría que hacerlo dos veces. Tiempo en Python: no medido.
- **Orden de ELK precalculado al desarrollar**: imposible, depende de la rama.

**¿Es único por rama?** Sí: el resultado depende solo del grafo. Se ordenan nodos y relaciones por `id` antes de empezar; barajando la entrada salió idéntico 8 de 8 veces **[M]**. El HTML lleva dentro su propia versión del algoritmo, así que una rama ya generada no cambia al actualizar el kit. Para que tampoco dependa del navegador, en `orden.ts` y `colocar.ts` se usa `Math.sqrt` y no `Math.hypot` ni `log10` (no están obligados a dar el mismo último decimal).

### El algoritmo (`orden.ts`)

Por cada carpeta, con sus hijos y las relaciones de lo que llevan dentro, en lectura de ejecución:

1. Una relación por pareja; si hay en los dos sentidos, manda el de más peso.
2. Romper ciclos con la fila de Eades; lo que vaya hacia atrás se da la vuelta.
3. Capas por camino más largo y, después, mover cada nodo dentro de su holgura a donde menos alargue sus flechas.
4. Ordenar cada capa por baricentro, 8 pasadas de ida y vuelta.
5. Partir las capas de más de 4. **Lo que más relaciones manda hacia delante va en la columna más cercana a lo que usa**; sin esta regla salían 26 cruces en vez de 22 **[M]**.
6. Lo que no se relaciona con nadie, en la última columna.
7. Repaso corto: cambiar vecinos de columna si baja el coste, solo en las carpetas de los dos primeros niveles y con 8 vueltas de acercamiento. Baja de 22 a 20 cruces.

Pesos: `implementa` 3, `abre` 2, `flujo: "no"` 0,1, lo demás 1. **Los *mappers* no necesitan caso especial**: las cifras de arriba son con ellos pesando 1.

Probado y descartado por no mejorar nada **[M]**: 8 y 24 comienzos al azar.

## 2. Módulos

```
human-code/lib/visualizador/
├── index.ts          <- lo único que importa la app: crearVisualizador y los tipos
├── tipos.ts          <- EstadoMapa, Aviso, Caja, Flecha, Escena
├── ajustes.ts        <- TODOS los números y colores que se pueden tocar
├── orden.ts          <- Grafo -> Orden
├── colocar.ts        <- Orden + abiertas + visibles -> cajas en el suelo
├── flechas.ts        <- Grafo + EstadoMapa -> qué flechas salen, juntas y con su clase
├── trazar.ts         <- cajas + flechas -> por dónde va cada una
├── rotular.ts        <- qué rótulos se piden y dónde caben
├── escena.ts         <- cámara, proyección, figuras y orden de pintado -> Escena
├── pintar.ts         <- Escena -> SVG                          (DOM)
├── visualizador.ts   <- guarda lo último, anima, ratón y teclado (DOM)
├── medir.ts          <- las medidas; solo lo usan los tests y la receta de medir
└── tests/
```

Solo `pintar.ts` y `visualizador.ts` tocan el DOM. Lo demás se prueba con Node. El ancho de un texto entra como función (`ancho: (texto: string, px: number) => number`): `canvas` en el navegador, `0,58 · px · letras` en los tests.

El árbol (`padre`, `hijos`, `ruta(id)`) y «`de`/`a` en cada lectura» se toman de `lib/grafo`, que los necesita también la app. No se crea una clase «motor», ni un árbol de figuras, ni eventos internos.

```ts
// orden.ts
export type Orden = Record<Id, Id[][]>;              // "" = raíz; capas de izquierda a derecha
export function calcularOrden(arbol: Arbol, relaciones: Relacion[]): Orden;

// colocar.ts
export interface Caja { x: number; y: number; z: number; ancho: number; fondo: number; alto: number;
                        forma: "edificio" | "cerrada" | "abierta" }
export type Cajas = Map<Id, Caja>;
export function colocar(arbol: Arbol, orden: Orden, abiertas: Set<Id>, seVe: (id: Id) => boolean,
                        uniones: Union[], vueltas?: number): Cajas;

// flechas.ts
export interface Flecha { de: Id; a: Id; cuantas: number; ciclo: boolean; aTrazos: boolean; texto: string | null;
                          clase: "normal" | "http" | "paso" | "pasoActual" | "vuelta" | "acompaña" | "comparar" }
export function queFlechas(grafo: Grafo, arbol: Arbol, e: EstadoMapa): Flecha[];
export function numerosDe(arbol: Arbol, e: EstadoMapa): Map<Id, string>;      // "1 · 4", "3–8"

// trazar.ts
export type Punto = [number, number];
export function trazar(arbol: Arbol, cajas: Cajas, flechas: Flecha[]): (Punto[] | null)[];

// rotular.ts
export interface Peticion { id: Id; texto: string; numero?: string; marca?: string; x: number; y: number; prioridad: 0|1|2|3 }
export interface Rotulo extends Peticion { caja: Rect; guia: boolean }
export function rotular(p: Peticion[], ancho: Ancho, zona: Rect, duros: Rect[], blandos: Rect[]): { puestos: Rotulo[]; sinSitio: Id[] };

// escena.ts
export interface Camara { escala: number; x: number; y: number }
export function encuadrar(cajas: Cajas, ids: Id[] | "todo", zona: Rect): Camara;
export function hacerEscena(d: DatosEscena, cam: Camara): Escena;              // figuras de atrás adelante, flechas, rótulos, botones
```

### De `mostrar(estado)` al SVG

```
mostrar(e) ─ ¿cambian abiertas o visibles? ─ sí → colocar ─┐
           ─ ¿cambian cajas o lo que dice queFlechas? ─ sí → trazar ─┤
           ─ ¿cambia encuadre (o las cajas)? ─ sí → encuadrar ───────┤
                                         animar 250 ms (solo cajas y cámara)
                                                  └→ hacerEscena → pintar
```

- `visualizador.ts` guarda el último estado, cajas, rutas y cámara, y compara por contenido. No hay más caché.
- Pasar el ratón solo cambia `flechas` y `resaltado`: no recoloca, no anima y no mueve la cámara.
- **Se repinta entero siempre**, también al acercar o arrastrar. Con el prototipo, todo menos trazar costó entre 2 y 10 ms, incluso con las 156 piezas abiertas **[M]**: no compensa actualizar por partes.

Tiempos por estado en Chromium **[M]**: colocar 0,1-1,9 ms; trazar 25-30 ms en una vista, 25-60 en lo que toca a una pieza o carpeta y 95-190 en los peores casos (33 flechas a la vez); rotular 0-3; pintar 1-3.

## 3. Colocación con las figuras nuevas

`colocar` es la de referencia pasada a TypeScript, con estos cambios:

- Edificio de 1×1; carpeta cerrada de 1,8×1,8 y 0,3 de alto. Cada nivel de carpeta sube 0,3 (`z`).
- **No recibe las flechas que se pintan, sino todas las relaciones entre lo visible.** En la referencia recibía las pintadas: con eso, pasar el ratón movería el mapa.
- **No mira `version`**: coloca lo visible en las dos. En «Antes», lo que aún no existía deja su contorno a trazos en el suelo; en «Ahora», lo borrado deja su hueco vacío y el contador de su carpeta lo dice.
- Una carpeta sin `orden` es un error, no una columna silenciosa.
- La columna de los que no se relacionan con nadie se pega arriba. Sin eso bailaba (abajo).

### «Nada cambia de lado» [M]

En los 59 estados probados (13 vistas y cada carpeta abierta con sus padres), comparados todos con todos: de 77.738 parejas de hermanos cambian 337 (0,4 %). **Nunca de izquierda a derecha ni dentro de una columna**: solo arriba o abajo entre columnas distintas, y son unas seis parejas, sobre todo `application.properties` con `db`. Antes de pegar arriba los sueltos eran 1.305. La causa es el acercamiento a los vecinos; sin él bajan a 36 (medido antes de pegarlos), pero con 25 cruces en vez de 20 en todo cerrado. Recomiendo dejar el acercamiento y probar en los tests la parte que sí es absoluta.

### Alturas [M]

Un edificio tapa en el suelo **su base corrida en diagonal hacia el fondo**, no el cuadrado grande de la referencia. Consecuencias:

- En perpendicular tapa como mucho 1, mida lo que mida. Una flecha que llega por detrás se acorta `min(alto, lo que queda de lado)`, y desaparecen los topes de 1,6 y 1.
- Con un hueco de 0,7 entre edificios, ninguno tenía la tapa medio tapada por otro con el 0,5 de altura; de media, el 0,1 % de la tapa con todo abierto. `V4__territorio` (2,86) incluido.
- El 0,5 tiene margen: con 0,8 sigue sin haber ninguno; con 1,2, dos de 156. **Se mantienen 0,5 y los huecos de la referencia.**

```ts
/** ¿tapa la caja el punto (x, y) del suelo? Se mira por la diagonal que va hacia el ojo. */
export function tapa(c: Caja, x: number, y: number): boolean {
  const desde = Math.max(0, c.x - x, c.y - y);
  const hasta = Math.min(c.alto, c.x + c.ancho - x, c.y + c.fondo - y);
  return hasta - desde > 0.05;
}
```

## 4. Flechas

**Qué sale** (`queFlechas`): relaciones de la versión y la lectura pedidas → las que cumplen algún grupo → cada punta a lo más concreto que se vea (o a la carpeta de `juntar`) → juntar las de mismas puntas, sumar y marcar `ciclo` si hay en los dos sentidos. A trazos: desde cada pieza visible se recorre la lectura atravesando solo piezas que no están en `visibles`; si llega a otra visible y no hay relación directa, va a trazos. Estar dentro de una carpeta cerrada **no** es estar escondido.

**Por dónde va** (`trazar`): el camino más barato por una cuadrícula de 0,2, como en la referencia, con la sombra en diagonal y 1 más por entrar o salir por detrás de un edificio. Los pasos, primero. Ninguna pisó un edificio en los 50 casos de la tabla.

**Altura al pintarla**: probé a que siguiera el suelo, y en cada escalón de carpeta hacía un diente feo. Repartir la diferencia de altura a lo largo del camino deja los tramos rectos (visto en capturas). Si la punta es una carpeta abierta, se usa la altura de su superficie.

**Encima o debajo**: las flechas se pintan encima de todas las figuras. Una flecha escondida detrás de un edificio engaña más que una que lo roza.

## 5. Pintado, rótulos y botones

- **Orden de las figuras**: recorriendo el árbol. Cada carpeta abierta se pinta y luego su contenido, y los hermanos van de atrás adelante por «queda detrás en la diagonal» (`a` acaba antes de que empiece `b` en x o en y). No vale ordenar por `x + y + (w + h)/2`: falla con cajas de tamaños distintos, y ahora cada nivel tiene su altura.
- **Rótulos** (`rotular`): por prioridad (0 pasos; 1 seleccionado, resaltado y `marcas`; 2 carpetas; 3 lo demás), se prueban sitios de cerca a lejos. Obstáculos **duros**, que nunca se pisan: rótulos ya puestos (con su número dentro), puntas de flechas numeradas, píldoras y botones. **Blandos**, que solo pueden pisar las prioridades 0 y 1: las flechas y las tapas de los **otros** edificios cambiados.
- Contar las tapas baja las tapadas por un rótulo ajeno de 7 a 1 en la pantalla Municipios, y de 7 a 5 con `shared/ui` abierta, a cambio de 1 o 2 rótulos menos **[M]**. En los siete casos, ninguno de prioridad 0 se quedó sin sitio.
- A los 40 puestos solo entran los de prioridad 0 y 1. Por debajo de 14 de escala se ponen solo los de carpetas: con todo abierto sale a 8,7 y se ven 40 rótulos ilegibles de 202.
- Al que no cabe se le ve el nombre al pasar. `resaltado` tiene prioridad 1.
- **Nombre en el suelo** como en el prototipo; por debajo de 9 px pasa a rótulo. Las flechas pueden cruzarlo: cuesta poco, no está prohibido.
- **Botones**: (−)/(+) siempre, en la esquina cercana; (◎) y (✕) al lado, si la carpeta es la `resaltado` o la `seleccionado`. Si dos se pisan (carpetas anidadas), el de dentro se corre por su borde derecho.

## 6. Animación, cámara, ratón y teclado

- **Animación**: 250 ms, `k²(3 − 2k)`, interpolando cajas y cámara. Lo que aparece crece desde el centro de su carpeta. Flechas y rótulos se quitan al empezar y salen al acabar, así no se trazan en cada paso. Un `mostrar` a mitad parte de lo que se ve. Con `prefers-reduced-motion`, sin animación.
- **Cámara**: se ajusta al `encuadre` con escala máxima 46. Si la persona ha arrastrado o acercado (rueda, entre 8 y 110), manda la suya hasta que cambie `encuadre`; al abrir o cerrar entonces, la carpeta tocada se queda en el mismo punto de la pantalla. Un `ResizeObserver` vuelve a encuadrar si no la ha tocado. La zona libre es el propio contenedor: la app lo dimensiona con su rejilla, y el visualizador no sabe de paneles.
- **Ratón**: un solo escuchador en el `svg`, con `data-id` y `data-accion`. «Pulsar» se decide con `pointerdown` y `pointerup` sobre el mismo `id`, no con `click`: al repintar entre medias, el elemento ya es otro. Más de 4 px es arrastrar. `pasar` solo avisa si cambia el `id`.
- **Teclado**: el foco está en el `svg` (`tabindex=0`), así sobrevive a repintar. Las flechas van a la pieza visible más cercana en esa dirección de la pantalla; Intro pulsa; `+` y `−` abren y cierran. Tab entra y sale del mapa; recorrer 150 piezas con Tab no sirve. Una zona `aria-live` dice «municipio-listado, Nuevo, 87 líneas».
- **No solo color**: la misma frase sale en la ficha de la pieza resaltada, y el borde del rótulo cambia por estado (liso, doble, a puntos…).

## 7. API exacta

```ts
export function crearVisualizador(contenedor: Element): Visualizador;

export interface Visualizador {
  cargar(grafo: Grafo): void;                 // calcula el orden
  mostrar(estado: EstadoMapa): void;          // siempre completo
  alAvisar(f: (aviso: Aviso) => void): void;
  destruir(): void;
}

export interface EstadoMapa {
  version: "antes" | "ahora";
  abiertas: Id[];
  visibles: Id[] | null;
  apagados: Id[];
  seleccionado: Id | null;
  resaltado: Id | null;                       // nuevo
  flechas: { lectura: "dependencia" | "ejecucion"; grupos: { de: Id[] | null; a: Id[] | null }[]; juntar?: Id[] } | null;
  extra: { de: Id; a: Id; papel: "acompaña" | "comparar" }[];
  pasos: { de: Id | null; a: Id; vuelta?: boolean }[];
  pasoActual: number | null;
  rotulos: Record<Id, string>;
  marcas: Record<Id, string>;
  encuadre: "todo" | Id[];
}

export type Aviso =
  | { accion: "pulsar" | "abrir" | "cerrar" | "centrar" | "esconder"; id: Id }
  | { accion: "pasar"; id: Id | null }
  | { accion: "pulsar-flecha"; de: Id; a: Id }
  | { accion: "pulsar-paso"; paso: number };
```

Cambios respecto al anexo 2:

| Cambio | Motivo |
|---|---|
| `calcularOrden` y `Orden` salen de la API; `cargar(grafo)` | Tarda 70 ms: la app no tiene que saber que existe. Lo usan solo los tests |
| `flechas.grupos` en vez de `de` y `a` | «Sale de X **o** llega a X» (hueco 2 de `objetivo.md`) |
| `flechas.juntar` | Al centrar `api` abierta, las flechas a lo más concreto son 22 con 37 cruces; llevándolas a `api` son 9 con 0 **[M]**. Es lo que pide el punto 19 de la aceptación |
| `resaltado` | Lo que enciende la captura o el ratón. Sin él, la zona de una captura no puede encender su pieza. La app lo pone al recibir `pasar` |
| `pulsar-paso` lleva `paso: number`, desde 0 como `pasoActual` | Un número en un `id` de texto es una trampa |

Reglas para la app: no meter `resaltado` ni las flechas de pasar en la URL, y esperar unos 60 ms antes de pedir flechas al pasar **[S]**.

### Cambios al JSON

- **Ninguno por el orden**: no hay `orden` en el grafo ni `orden.json`.
- El visualizador confía en que todo `padre`, `de` y `a` existe, que no hay dos `id` iguales y que una pieza no es padre de nadie. Lo comprueba `validar`, no él.
- `flujo` tiene que estar bien puesto: pesa en el orden. Si todo saliera `"directo"`, los modelos tirarían de la colocación.

## 8. Compilar, dependencias y pruebas

- **Dependencias de ejecución: ninguna.** De desarrollo: `typescript` (comprobar tipos) y `esbuild` (compilar). El visualizador no se compila solo: lo importa la app y sale dentro de `plantilla.html`. `playwright`, solo para las pruebas en navegador.
- Node 24 ejecuta TypeScript quitando los tipos, así que **las pruebas puras son `node --test`, sin compilar ni instalar nada** (así corrió el prototipo). Exige imports con `.ts` y, en `tsconfig`, `allowImportingTsExtensions`, `erasableSyntaxOnly`, `strict` y `noEmit`.
- Recetas: `just build` comprueba tipos y compila; `test-offline-fast`, las puras; `test-offline-slow`, las de navegador.

| Parte | Prueba |
|---|---|
| `orden` | Grafos pequeños a mano: cadena, ciclo, capa de 9, suelto, `inverso`. Barajar la entrada da lo mismo. En el ejemplo, controller → usecase → domain → persistence |
| `colocar` | Ninguna caja se pisa; cada una cabe en su carpeta; entre estados nada cambia de izquierda a derecha ni dentro de su columna; `version` y las flechas no influyen |
| `flechas` | Lecturas, grupos, `juntar`, ciclo, a trazos, carpeta cerrada, `3–8`. Ninguna flecha de `shared` a `trabajador` en dependencia |
| `trazar` | Ninguna pisa un edificio; la punta toca su caja; salen todas |
| `rotular` | Ningún rótulo pisa otro ni un obstáculo duro; los de prioridad 0 salen todos |
| `escena` | Orden de pintado con cajas de tamaños distintos; encuadre dentro de la zona |
| `pintar`, `visualizador` | Playwright con `file://`: avisos al pulsar, pasar, arrastrar y con el teclado; sin errores en consola. Capturas para mirarlas, no comparadas píxel a píxel |

### Las medidas (`medir.ts`)

```ts
export function medir(cajas: Cajas, flechas: Flecha[], rutas: (Punto[] | null)[]): { cruces: number; pisan: number; largo: number; trasEdificio: number };
export function cambianDeLado(arbol: Arbol, a: Cajas, b: Cajas): { enX: Id[][]; enY: Id[][]; total: number };
export function tapados(escena: Escena): { tapasDeEdificio: Id[]; numeros: Id[]; sinSitio: Id[] };
```

- **Cruces**: tramos de dos rutas que se cortan. **Pisan**: la ruta entra en la base de un edificio ajeno. **Tras edificio**: largo que queda en la sombra (`tapa`).
- **Rótulos tapados**: sobre la `Escena`, en píxeles: un rótulo sobre el centro de la tapa de otro, sobre un número o sobre una punta numerada.
- Un test las pasa al ejemplo de la rama 23 con **límites con holgura**: 0 pisadas, 0 cruces en las 5 vistas con pasos, 25 como mucho en todo cerrado, 0 números tapados. `node medir.ts` imprime la tabla entera: es lo que se mira al tocar `ajustes.ts`.

## 9. Dónde se toca cada cosa

| Lo que pedirá | Dónde |
|---|---|
| Altura de ficheros y carpetas, tamaño de la cerrada | `ajustes.ts` → `FIGURA` y `altura()` |
| Colores de carpetas, flechas, rótulos | `ajustes.ts` → `COLOR`. Los de estado vienen en el JSON |
| Huecos, piezas por columna, pesos del orden | `ajustes.ts` → `HUECO`, `ORDEN`, `PESO` |
| Que las flechas eviten más una cosa u otra | `ajustes.ts` → `TRAZO` |
| Otra figura (tejado, ventanas) | `escena.ts` → `caras(caja, color)` |
| Qué rótulos salen y cuál manda | `escena.ts` → `prioridad(id)`, una función de pocas líneas |
| Dónde se prueba a poner un rótulo | `rotular.ts` → lista de sitios |
| Grosor, trazos y texto de una flecha | `escena.ts` → `estiloFlecha(flecha)` |
| Qué flechas salen | La app (`grupos`). Cómo se juntan, `flechas.ts` |
| Velocidad, escalas, arrastre | `ajustes.ts` → `MOVIMIENTO` |

`ajustes.ts`, con los valores medidos:

```ts
export const FIGURA = { lado: 1, carpeta: 0.3, cerrada: 1.8, base: 0.9, porLog: 0.5 };
export const altura = (lineas: number) => FIGURA.base + FIGURA.porLog * Math.log10(1 + lineas);
export const HUECO = { x: [2.2, 1.7, 1.5, 1.2, 1, 1], y: [2.8, 1.1, 0.8, 0.7, 0.7, 0.7], lado: 0.45, arriba: 0.35, nombre: 0.85 };
export const ORDEN = { porColumna: 4, pasadas: 4, largo: 0.15, hondo: 2, vueltas: 8 };
export const PESO = { implementa: 3, abre: 2, soloTipo: 0.1, otra: 1 };
export const TRAZO = { celda: 0.2, pisar: 6, girar: 0.9, cruzar: 1.6, encima: 1.2, sombra: 1.6, porDetras: 1, nombre: 0.6 };
```

## 10. Lo que no está comprobado

- Animación, cámara a mano, teclado, botones, números de paso, `aTrazos` y ficha: diseñados, no probados.
- La sombra de las flechas se mide en el suelo, no con la altura repartida con la que se pintan; puede haber roces de hasta unos 1,5 de alto que la medida no ve. `tapados`, sobre la `Escena`, debería cubrirlo.
- Trazar en un equipo lento: con 95-190 ms aquí en los peores casos, puede notarse. Si pasa, celda de 0,25 antes que optimizar.
- Solo hay un proyecto real. Los 8 grafos recortados salen de él.
- Los rótulos de carpeta cerrada largos («features/territorio · 45 de 45») se separan con guía si hay muchas flechas. Con la regla de abrir sin flechas debería pasar poco **[S]**.
