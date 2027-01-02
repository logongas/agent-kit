---
description: Propuesta 5 para el visualizador de human-code, con un Sugiyama propio en TypeScript en lugar de ELK, módulos puros y un solo fichero que toca el DOM, y las medidas con las figuras nuevas.
---

# Visualizador: propuesta 5

**En una frase**: un Sugiyama propio en TypeScript (unas 40 líneas muy apretadas en la prueba) sustituye a ELK, el mapa se calcula entero con funciones puras y un solo módulo escribe SVG.

Para medir se hizo un prototipo en TypeScript (orden, colocación, trazado, rótulos y dibujo) con los datos reales de la rama 23 sacados de `prototipo.html`: 156 piezas, 46 carpetas y 399 relaciones. Se ejecutó en Node 24 y en Chromium con `file://`. Lo que lleva **(medido)** sale de ahí; lo que lleva **(supuesto)** no se ha probado. El prototipo se ha borrado: los números y las constantes que hay que llevarse están aquí.

## 1. Dónde se calcula el orden

**En la página, al cargar, con un algoritmo propio en TypeScript.** Sin ELK, sin Worker, sin nada en el JSON.

| | Peso en el HTML | gzip | Tiempo en Chromium | Nota |
|---|---|---|---|---|
| ELK (`elkjs` 0.12.2, con esbuild) + `afina` de la referencia | 1.508 KB | unos 451 KB | 2,3 s | bloquea la página |
| **Propio, 4 pasadas** | **7,3 KB** (con `colocar`) | **3,6 KB** | **0,65-0,68 s** | el elegido |
| Propio, 1 pasada | igual | igual | 0,23-0,30 s | algo peor |

Todo **(medido)**. El visualizador de prueba completo (dibujo y rótulos incluidos) pesa 17,5 KB y 8,4 KB con gzip.

**Por qué basta**: no hay un grafo grande, sino uno por carpeta, con pocos hijos. ELK solo se usaba para sacar las capas; quien quita los cruces es el repaso posterior, que ya era nuestro. Las capas salen prácticamente iguales: `controller → usecase → domain → persistence` en `back/territorio`, y `app → … → ui → api → util` en `front`.

**Calidad con las figuras nuevas** (edificios de 0,9 a 2,86; mismo `colocar` y mismo trazado para los dos) **(medido)**:

| Caso | Flechas | Cruces ELK / propio | Largo ELK / propio | Sobre edificios | Tapado ELK / propio |
|---|---|---|---|---|---|
| Cerrado, con todas las flechas | 32 | 21 / 25 | 215 / 213 | 0 / 0 | 1,6 / 1,3 |
| Listado por páginas | 10 | 0 / 0 | 50 / 51 | 0 / 0 | 4,6 / 2,8 |
| `api` centrada | 9 | 0 / 0 | 49 / 52 | 0 / 0 | 4,6 / 3,1 |
| Suma de 17 casos (estos, las otras 12 vistas y 2 con todo abierto) | | 25 / 29 | 655 / 679 | 0 / 0 | 29,9 / 27,1 |
| Parejas que cambian de lado, entre los 17 | | 16 / 0 de 3.120 | | | |

«Tapado» es el largo de flecha que queda detrás de un edificio. Lo peor del propio son 4 cruces más en «cerrado con todas las flechas», que no sale nunca solo: al abrir no hay flechas. Los números no se comparan uno a uno con los de `diseno.md`: los casos se han rehecho y salen más flechas.

**Alternativas descartadas**

- *ELK en la página*: 1,5 MB y 2,3 s para una calidad equivalente. Un Worker no arregla el `file://` desde fichero, y desde un `Blob` sería más código.
- *Python al escanear*: el repaso llama a `colocar` cientos de veces (944 en esta rama, **medido**), así que habría que tener `colocar` en dos lenguajes y mantener iguales los huecos. Además, cambiar un hueco obligaría a volver a escanear. El tiempo en Python no se ha medido.
- *Guardar el orden en el JSON*: sobra. Con los mismos datos sale siempre igual.

**Determinista**: nodos y relaciones se ordenan por `id` antes de empezar, los empates se rompen por `id` y no se usa `Math.random` ni `Math.hypot` (su precisión depende del navegador; se usa `Math.sqrt`). Barajando la entrada de 5 maneras sale el mismo orden las 5 **(medido)**.

**Ramas mayores**: duplicando el grafo (404 nodos), 3,7 s; triplicándolo (606), 10 s, con 4 pasadas en Node **(medido)**. Por eso las pasadas dependen del tamaño: 4 hasta 300 nodos, 1 por encima y 0 desde 1.000. Con 0 pasadas tarda 9 ms y las flechas salen un 25 % más largas **(medido con 202 nodos, antes del muelle del apartado 3)**. Sigue siendo determinista: depende solo del grafo.

## 2. Módulos

```
human-code/lib/visualizador/
├── index.ts          exporta crearVisualizador y los tipos de la API
├── ajustes.ts        TODAS las constantes: figuras, colores, huecos, costes, rótulos
├── indice.ts         puro  el grafo preparado: hijos, rutas, aristas de cada lectura
├── orden.ts          puro  calcularOrden
├── colocar.ts        puro  orden + abiertas + visibles → sitio de cada nodo
├── flechas.ts        puro  EstadoMapa → flechas juntadas, con su clase, número y trazos
├── trazar.ts         puro  sitio + flechas → camino de cada una
├── proyeccion.ts     puro  cámara, suelo → pantalla, encuadre, zoom, qué tapa un edificio
├── rotulos.ts        puro  qué rótulos salen, con qué texto, y dónde caben
├── escena.ts         puro  junta lo anterior: estado → Escena
├── pintar.ts         DOM   Escena + cámara → SVG. No decide nada
├── visualizador.ts   DOM   estado actual, memoria, animación, ratón, teclado y avisos
└── pruebas/          *.test.ts, medidas.ts, medir.ts
```

Los tipos del grafo vienen de `../grafo/`. Si `grafo/` ya trae un índice del árbol, `indice.ts` se queda en las aristas. Tamaño **(supuesto)**: unas 900 líneas legibles; la prueba, apretada, eran 180.

### Firmas

```ts
// indice.ts
type Id = string;
interface Arista { de: Id; a: Id; peso: number; relaciones: Relacion[] }
interface Indice {
  nodo(id: Id): Nodo; hijos(id: Id | ""): Id[]; ruta(id: Id): Id[];   // de la raíz a él
  piezas(id: Id): Id[];                                              // todas las de dentro
  ejecucion: Arista[]; dependencia: Arista[];                        // las dos lecturas, nunca juntas
}
function crearIndice(grafo: Grafo): Indice;
function puntaVisible(ix: Indice, abiertas: Set<Id>, id: Id): Id;    // lo más concreto que se ve

// orden.ts
type Orden = Record<Id | "", Id[][]>;
function calcularOrden(grafo: Grafo): Orden;                         // síncrona

// colocar.ts — x, y en el suelo; z, altura a la que se apoya
interface Caja { x: number; y: number; z: number; ancho: number; fondo: number; alto: number;
                 figura: "fichero" | "abierta" | "cerrada" }
type Sitio = Map<Id, Caja>;
function colocar(ix: Indice, orden: Orden, abiertas: Set<Id>, seVe: (id: Id) => boolean): Sitio;

// flechas.ts
interface Flecha { de: Id; a: Id; papel: "relacion" | "paso" | "acompaña" | "comparar";
                   cuantas: number; ciclo: boolean; http: string[]; porEscondido: boolean;
                   paso?: number; vuelta?: boolean }
function sacarFlechas(ix: Indice, estado: EstadoMapa): Flecha[];

// trazar.ts
type Punto = [number, number];
function trazar(ix: Indice, sitio: Sitio, flechas: Flecha[]): (Punto[] | null)[];

// proyeccion.ts
interface Camara { escala: number; x: number; y: number }
function aPantalla(c: Camara, x: number, y: number, z: number): Punto;
function encajar(sitio: Sitio, ids: Id[] | "todo", ancho: number, alto: number): Camara;
function tapa(edificio: Caja, x: number, y: number, z: number): boolean;
function sueloEn(sitio: Sitio, x: number, y: number): number;

// rotulos.ts
interface Pedido { id: Id; texto: string; numero?: string; marca?: string; en: Punto; prioridad: 0|1|2|3 }
interface Rotulo extends Pedido { x: number; y: number; ancho: number; guia: boolean }
function pedirRotulos(ix: Indice, estado: EstadoMapa, sitio: Sitio, c: Camara): Pedido[];
function ponerRotulos(pedidos: Pedido[], obstaculos: Obstaculos, previos: Map<Id, Punto>,
                      medir: (texto: string) => number): { puestos: Rotulo[]; perdidos: Pedido[] };

// escena.ts
interface Escena { sitio: Sitio; flechas: Flecha[]; caminos: (Punto[] | null)[]; estado: EstadoMapa }
function crearEscena(ix: Indice, orden: Orden, estado: EstadoMapa, anterior?: Escena): Escena;

// pintar.ts
function pintar(svg: SVGSVGElement, ix: Indice, escena: Escena, c: Camara, rotulos: Rotulo[]): void;
```

El ancho de un texto es lo único del navegador que necesita `rotulos.ts`, y se le pasa: `canvas.measureText` en la página, `0,56 · letra · longitud` en los tests.

### De `mostrar(estado)` al SVG

```
mostrar(estado)
 ├ ¿iguales abiertas y visibles?  sí → mismo sitio ; no → colocar           (≤ 2,3 ms)
 ├ sacarFlechas → trazar, si han cambiado flechas o sitio                   (7-110 ms)
 ├ ¿iguales version, abiertas, visibles, encuadre?  sí → ni cámara ni animación ; no → encajar y animar
 ├ pedirRotulos + ponerRotulos                                              (≤ 5 ms)
 └ pintar                                                                   (≤ 9 ms)
```

Tiempos máximos **(medidos)**. Trazar tarda 7-27 ms en las vistas, unos 56 con todo abierto y las flechas de una pieza, y 92-110 con 32 flechas a la vez.

**`colocar` no recibe las flechas.** En la referencia sí, y entonces pasar el ratón movería el mapa. Aquí acerca cada nodo a sus vecinos con todas las relaciones de ejecución entre lo que se ve. Por eso el sitio depende solo de `abiertas` y `visibles`, y al pasar por un nodo no se mueve nada por construcción. Cuesta poco: 717 de largo frente a 635 en la primera medida, antes de los ajustes que siguen.

## 3. Algoritmos

### Orden (`orden.ts`)

Por carpeta: sumar el peso de las relaciones entre sus hijos → en los dos sentidos, manda el que más pesa → quitar ciclos con una fila de Eades → capa = camino más largo, y luego acercar cada nodo a sus vecinos sin romper el orden → 8 barridos de baricentro → lo que no tiene relaciones, en una capa al final → partir las capas de más de 4. Después, el repaso de la referencia: cambia dos vecinos si el mapa mejora, sumando todos los niveles de apertura; solo se vuelven a evaluar los niveles en los que esa carpeta está abierta.

- Pesos: implementa 3, abre 2, `flujo: "no"` 0,1, resto 1. **Los *mappers* no necesitan trato aparte**: sin él, los tres casos del diseño salen igual **(medido)**. Así el visualizador no mira `tipo`.
- Dentro del repaso bastan 6 vueltas de acercar en lugar de 24: misma calidad y casi la mitad de tiempo **(medido)**.

### Colocación (`colocar.ts`)

Es la de la referencia (capas en fila, acercar con regresión monótona, raíces en U y la segunda en espejo), con estos cambios:

1. Fichero 1×1. Carpeta cerrada **2×2** y 0,3 de alto: se distingue de un edificio, y a escala 46 cabe encima un rótulo de unos 159 px.
2. Cada carpeta se apoya en la de fuera: `z = 0,3 · profundidad`.
3. **Un muelle flojo (0,05) hacia el centro de la carpeta.** Sin él, lo que no tiene relaciones se queda lejos y la carpeta sale con media superficie vacía: se vio en `back`. Con él, la escala del mapa cerrado pasa de 26 a 32 y las parejas que cambian de lado, de 26 a 0 **(medido)**.
4. Si falta `orden[carpeta]`, error, no una columna en silencio.

**«Nada cambia de lado»** se garantiza dentro de una columna y entre columnas de izquierda a derecha, porque salen del orden. La altura relativa de dos nodos de columnas distintas puede variar al abrir: hoy da 0 de 3.120, pero es una medida, no una garantía.

**Antes / Ahora**: se coloca con lo visible de las dos versiones. En «Antes», lo que aún no existía deja su contorno a trazos en el suelo. En «Ahora», una pieza borrada deja el hueco vacío y su carpeta dice «2 borradas».

### Flechas (`flechas.ts` y `trazar.ts`)

- `sacarFlechas`: elige la lectura, se queda con las que cumplen algún grupo, lleva cada punta a lo más concreto que se ve, junta las iguales y marca el ciclo si hay en los dos sentidos. `porEscondido`: búsqueda desde cada pieza visible atravesando solo piezas que no están en `visibles`.
- El trazado es el Dijkstra de la referencia, con arrays en el montículo. Cambios:
  - **Se quita el tope de 1,6.** Lo que tapa un edificio se calcula exacto: el punto `(x, y)` del suelo se ve en el mismo sitio que `(x+t, y+t)` a altura `t`, así que está tapado si alguna `t` cae dentro del edificio. Es `tapa()`, y la usan el trazado y las medidas.
  - Coste de lo tapado, de 1,6 a **3**: el largo tapado baja de 45 a 27, con 717 → 721 de largo total **(medido)**.
  - Entrar o salir por las dos caras de atrás de un edificio cuesta **2** más: de 30 a 23 con una pasada **(medido)**. Queda ampliarlo a las carpetas abiertas: en `api`, tres puntas acaban detrás de sus edificios.
- **La flecha sigue el suelo** y sube a las carpetas. Con escalones exactos salen dientes de sierra; se promedia la altura 0,6 a cada lado y queda una rampa limpia **(visto en capturas)**.

### Orden de pintado

1. Carpetas, por profundidad; 2. nombres del suelo; 3. flechas; 4. edificios, por `x + y`; 5. **las mismas flechas otra vez al 30 %**; 6. líneas guía, botones, píldoras y rótulos.

Así un edificio tapa la flecha que pasa por detrás, que es lo correcto, pero se sigue viendo por dónde va. Pintarlas encima del todo, como el prototipo, hace que parezca que trepan por la fachada.

### Rótulos (`rotulos.ts`)

| Prioridad | Quién | Hasta dónde se aleja |
|---|---|---|
| 0 | Pasos, seleccionado, `resaltado` | 150 px |
| 1 | `marcas`, carpetas cerradas, puntas de una flecha pintada | 110 px |
| 2 | Nuevo y cambiado, carpetas sin sitio para el nombre en el suelo | 60 px |
| 3 | Lo demás; los apagados, solo al pasar | 30 px |

- **Obstáculos duros**: rótulos ya puestos, punta de cada flecha, botones, píldoras, nombres del suelo y la tapa de los edificios de prioridad 0 y 1. **Blandos**: las flechas; los de prioridad 0 y 1 pueden pisarlas si no hay otro sitio.
- El número del paso va **dentro** del rótulo. Como dos rótulos no se pisan nunca, ningún rótulo tapa un número.
- El de prioridad 0 que no quepa se pone en el hueco libre más cercano de todo el mapa. Nunca se pierde.
- Tope de 40; los de prioridad 0 y 1 no cuentan para él.
- **Estables al pasar**: si el sitio y la cámara no han cambiado, cada rótulo prueba primero donde estaba y los blandos no cuentan. Solo se aparta el que taparía la punta de una flecha nueva **(supuesto)**.
- Texto de una carpeta cerrada: «controller · 15 de 15», sobre todas sus piezas de esa versión, sin contar los filtros.

**Resultado (medido en un mapa de 1000×760)**: 0 solapes y ninguno de prioridad 0 o 1 perdido en los 9 casos comprobados. Se pierden 4 de 22 en `api` y 5 de 27 en la pantalla «Una provincia», todos de prioridad 2 o 3. Con todo abierto salen 40 de 202.

## 4. Cámara, animación, ratón y teclado

- **Cámara**: `encajar` al cambiar `encuadre`, con escala máxima de 46. Arrastrar y la rueda (de 8 a 110, hacia el cursor) son solo del visualizador: no avisan ni van en el estado. Si la persona ha movido la cámara, se respeta hasta que cambien `encuadre`, `visibles` o `abiertas`. Un `ResizeObserver` vuelve a encajar. «Todo abierto» cabe con escala 7,9, menor que 8: la rueda no aleja más de lo que pida el encaje.
- **Arrastrar** solo mueve el grupo raíz con `transform`, sin repintar. La rueda sí repinta, porque los rótulos no cambian de tamaño.
- **Animación**: 250 ms con `k²(3−2k)`. Primero se calcula todo, y luego se interpolan cajas y cámara; lo nuevo crece desde el centro de su carpeta. Las flechas y los rótulos del final aparecen en los últimos 80 ms: trazar en cada fotograma no da tiempo. Si llega otro `mostrar`, se parte de donde estaba. Con `prefers-reduced-motion`, sin animación.
- **Repintar entero**: son de 90 a 830 elementos y menos de 9 ms **(medido)**. No hace falta comparar con lo que había.
- **Ratón por delegación**: un solo oyente en el SVG busca `data-id` y `data-accion`. Como se repinta, pulsar se decide con `pointerdown` y `pointerup` (menos de 5 px y mismo `id`), no con `click`; y `pasar` solo avisa si el `id` cambia.
- **Teclado**: el SVG es una sola parada de Tab. Las flechas mueven un foco interno al nodo visible más cercano en esa dirección de la pantalla; Intro pulsa; `+` y `−` abren y cierran; `c` centra y Supr esconde. El foco se dice con `aria-activedescendant`, que aguanta que se repinte. Cada nodo lleva `role="img"` y un `aria-label`: «municipio-listado, nuevo, 87 líneas más». **Cambia el diseño**: Tab no recorre las piezas una a una, porque con 156 dejaría a la persona atrapada en el mapa.
- **Botones**: (−) y (+) siempre; (◎) y (✕) al pasar o con el foco. Van en la esquina cercana; si dos se pisan, el de la carpeta de fuera se desliza por su borde.

## 5. API

```ts
function crearVisualizador(contenedor: Element): Visualizador;
function calcularOrden(grafo: Grafo): Orden;          // para tests y medidas; la app no la necesita

interface Visualizador {
  cargar(grafo: Grafo, orden?: Orden): void;          // sin orden, lo calcula: bloquea unos 0,7 s
  mostrar(estado: EstadoMapa): void;                  // siempre el estado completo
  alAvisar(f: (aviso: Aviso) => void): void;
  destruir(): void;
}

interface EstadoMapa {
  version: "antes" | "ahora";
  abiertas: Id[];
  visibles: Id[] | null;          // piezas de las DOS versiones: el visualizador aplica `version`
  apagados: Id[];
  seleccionado: Id | null;
  resaltado: Id | null;           // nuevo: el de la zona de la captura por la que pasa el ratón
  flechas: { lectura: "dependencia" | "ejecucion";
             grupos: { de: Id[] | null; a: Id[] | null }[];   // sale la que cumpla alguno
             juntas: Id[] } | null;                           // nuevo: carpetas abiertas con una sola punta
  extra: { de: Id; a: Id; papel: "acompaña" | "comparar" }[];
  pasos: { de: Id | null; a: Id; vuelta?: boolean }[];
  pasoActual: number | null;
  rotulos: Record<Id, string>;
  marcas: Record<Id, string>;
  encuadre: "todo" | Id[];
}

type Aviso =
  | { accion: "pulsar" | "abrir" | "cerrar" | "centrar" | "esconder"; id: Id }
  | { accion: "pasar"; id: Id | null }
  | { accion: "pulsar-flecha"; de: Id; a: Id }
  | { accion: "pulsar-paso"; paso: number }
  | { accion: "pulsar-fondo" };   // nuevo: para quitar la selección
```

| Cambio respecto al diseño | Por qué |
|---|---|
| `flechas.grupos` | `de` y `a` a la vez no pueden decir «las que lo tocan» |
| `flechas.juntas` | Al centrar `api`, abierta, tienen que salir pocas flechas desde la carpeta, no una por pieza. Con ella, 9 **(medido)** |
| `resaltado` | Pasar por una zona enciende su pieza sin seleccionarla |
| `calcularOrden` síncrona y `orden` opcional | Ya no hay ELK. La app pinta «Calculando…», espera dos `requestAnimationFrame` y llama a `cargar` |
| `pulsar-paso` con número y `Aviso` como unión | TypeScript comprueba cada caso |

Un `id` desconocido en `mostrar` es un error con su nombre: los datos llegan validados y callarlo escondería un fallo de la app.

**Cambios al JSON del grafo: ninguno.** El visualizador usa `id`, `padre`, `nombre`, `clase`, `en`, `estado`, `lineas`, `estados[].{id, nombre, color}` y, de las relaciones, `de`, `a`, `clase`, `flujo`, `en` y `detalle`. `flujo` tiene que estar bien puesto: de él sale el orden de las capas.

## 6. Compilar y depender

- **En el HTML: ninguna dependencia.** Para desarrollar, `typescript`, `esbuild` y `playwright`, en un solo `package.json` en `human-code/lib/`, compartido con la app.
- El visualizador no se compila por separado: la app lo importa y esbuild hace el único paquete. `tsc --noEmit` comprueba los tipos.
- Imports con `.ts` y solo sintaxis que se pueda borrar (`erasableSyntaxOnly`): así `node --test` ejecuta los tests sin compilar ni vitest **(medido con un caso mínimo en Node 24; necesita `"type": "module"`)**.

## 7. Cómo se prueba y se mide

| Qué | Dónde | Cómo |
|---|---|---|
| `orden` | `just test-offline-fast` | Cadenas, ciclos, más de 4 por capa, sin relaciones; el mismo resultado con la entrada barajada |
| `colocar` | rápido | Nada se solapa, los hijos caben en su carpeta, abrir y cerrar no cambia el orden, mismo sitio con flechas distintas |
| `flechas` | rápido | Grupos, las dos lecturas (`TrabajadorModuleImpl`), juntar, ciclo, `porEscondido`, `juntas` |
| `trazar` y `tapa` | rápido | Rodea un edificio; `tapa` con posiciones calculadas a mano |
| `rotulos` | rápido | Sin solapes, los pasos no se pierden, tope de 40, estables con `previos` |
| `pintar` y `visualizador` | `just test-offline-slow` | Playwright: avisos al pulsar, pasar sin mover nada, teclado, animación, `file://` sin errores en la consola |
| Medidas | rápido | `medidas.ts` sobre el `grafo.json` de ejemplo, con límites |

`medidas.ts` es puro y da, para cada caso: **cruces** (segmentos que se cortan), **sobre edificios** (flechas que pisan una base ajena), **largo**, **tapado** (con `tapa`, cada 0,05), **cambian de lado** (parejas de hermanos entre cada dos casos) y **rótulos** (pedidos, puestos, perdidos por prioridad y solapes). Los casos son las vistas del propio grafo más «cerrado», «`api` centrada», «todo abierto con `V4__territorio`» y «todo abierto con `tabla`».

`node visualizador/pruebas/medir.ts` imprime la tabla. El test pone límites con holgura, no números exactos: 0 sobre edificios, 0 solapes, 0 pasos perdidos, menos del 1 % de cambios de lado, 0 cruces en las vistas y como mucho 32 con todo cerrado. Si no, cada ajuste de un hueco rompería los tests.

## 8. Dónde se toca cada cosa

Casi todo está en `ajustes.ts`, con un comentario por valor:

| Lo que pedirá la persona | Dónde | Qué pasa al cambiarlo (medido, suma de 17 casos) |
|---|---|---|
| Altura de los edificios | `FIGURA.porLineas` (0,5) | 0,3: tapado 30. 0,8: tapado 20 y 31 cruces. El mapa aguanta todo ese rango |
| Alto de carpeta, tamaño de la cerrada | `FIGURA.carpeta` (0,3), `FIGURA.cerrada` (2) | |
| Huecos | `HUECO` por profundidad | ×0,8: 42 cruces. ×1,25: 28, y un 8 % más de largo. Por eso se queda como está |
| Por dónde van las flechas | `COSTE` (girar, cruzar, tapado, detrás…) | Tapado 5 en lugar de 3 no mejora |
| Colores | `COLOR`; los de estado, en el JSON | |
| Qué rótulos salen | `prioridad()` en `rotulos.ts`; distancias y tope, en `ROTULO` | |
| Qué texto lleva un rótulo | `texto()` en `rotulos.ts` | |
| La forma de una figura | `pintar.ts`, una función por figura | Si ocupa otra base, también `colocar.ts` |
| Orden de las capas | `PESO`; 4 por columna | |
| Duración de la animación | `ANIMACION` | |

Los huecos y el tamaño de las figuras entran en el repaso del orden: al cambiarlos, el orden puede variar un poco. Es lo esperado, y otra razón para no guardarlo.

## 9. Riesgos y lo que no se ha comprobado

- No se ha construido: animación, teclado, botones (◎) y (✕), deslizar los (−), píldoras con el número, trazos por lo escondido, «Antes», rótulos estables al pasar.
- Solo se ha probado con una rama y en Chromium. Otra con más raíces que `front` y `back` iría en U alterna, que no se ha visto.
- Con todo abierto, la escala es 7,9 y los edificios no se leen. Es de tamaño, no de colocación: hay que acercarse.
- En `api` abierta, `municipio-api`, que es nueva, se queda sin rótulo. Lo primero que se probaría es subir la prioridad 2 de 60 a 90 px.
