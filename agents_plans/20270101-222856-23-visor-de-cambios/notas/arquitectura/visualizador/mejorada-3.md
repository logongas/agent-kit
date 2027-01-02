---
description: Propuesta 3 mejorada para el visualizador de human-code, con el orden calculado en la página por un Sugiyama propio sin repaso, posiciones que no dependen de las flechas, el ratón en capas aparte y todas las cifras repetidas en un prototipo con Chromium.
---

# Visualizador: propuesta 3, mejorada

**En una frase:** la página ordena el mapa al abrirse con un Sugiyama propio (unos 7 ms, sin ELK), todo es puro hasta el texto del SVG, y lo que sale al pasar el ratón va en capas aparte, así que no puede mover nada.

**[M]** = medido ahora, con un prototipo nuevo en TypeScript (orden, colocación, trazado, rótulos, pintado, ratón, cámara y animación), los datos de la rama 23 sacados de `prototipo.html` (156 piezas, 46 carpetas, 399 relaciones), Node 24 y Chromium con `file://`. **[S]** = supuesto. El prototipo se ha borrado; el algoritmo está en el apartado 1.

## 1. Dónde se calcula el orden: en la página, dentro de `cargar`

| | ELK 0.12.2 | Propio |
|---|---|---|
| Peso minificado | 1.496 KB | **26 KB, con todo el visualizador de prueba** [M] |
| Con gzip | 451 KB | **12 KB** [M] |
| Tiempo | 0,35 s él solo; 2-3,5 s con el repaso de la referencia (críticas 3 y 6) | **7-8 ms** en Chromium; 15 con la CPU 4 veces más lenta [M] |

Calidad, con el mismo `colocar`, el mismo trazado y las figuras nuevas. Cada celda es cruces / flechas que pisan un edificio / largo / largo tapado [M]:

| Orden | Cerrado, todas las flechas | 5 vistas con pasos | `api`, junta | 46 carpetas | 156 piezas |
|---|---|---|---|---|---|
| ELK + repaso (`orden.json`) | 23/0/206/1 | 0/0/160/5 | 0/0/48/1 | 0/0/852/17 | 23/0/3368/113 |
| **Propio** | 23/0/206/1 | 0/0/164/3 | 0/0/47/3 | 1/0/832/15 | 22/0/3289/100 |

«46 carpetas» y «156 piezas» suman una situación por nodo: su ruta abierta y solo sus flechas.

- **ELK se descarta por el peso**: 1,5 MB en cada HTML para el mismo resultado. Con `file://` funciona en el hilo principal, pero un Worker desde fichero no.
- **En Python se descarta**: metería en el JSON un dato que solo entiende el visualizador, y cambiar un peso obligaría a volver a escanear. El motivo de las dos `colocar` ya no vale: sin repaso, el orden no usa `colocar`. Si un día hace falta, son unas 60 líneas.
- **No hay repaso**, ni el de las raíces de mi versión anterior. Sus 18 cruces frente a los 23 de ahora caen dentro del ruido: cambiando solo los nombres de las cosas, «cerrado» da de 18 a 24 en 12 intentos [M].
- **Determinista**: todo se ordena por `id` con `<`. Barajar la entrada da lo mismo 20 de 20 veces [M]. En `orden.ts` solo hay sumas, restas, productos, divisiones y una raíz cuadrada.
- **Tamaño**: una sola carpeta con 100 hijos y 300 relaciones, 64 ms; con 200 y 600, 385 ms [M].

**Lo que no cumple del todo:** «una vez por rama» es, en realidad, una vez por grafo. Si se corrige la rama y se vuelve a escanear, el orden se recalcula. Quitando piezas al azar, algo cambia de lado en 2 de 12 intentos con una pieza, 6 de 12 con tres y 11 de 12 con ocho [M]. Dentro de un mismo HTML no cambia nunca. El diseño lo acepta («siempre sale igual para el mismo grafo»), pero hay que apuntarlo en `registro.md`. La salida, si molesta, es guardar el orden anterior y pasárselo a `capas`.

### El algoritmo

Para cada carpeta, un grafo con sus hijos. Cada relación se sube a los dos hermanos donde se separan sus rutas, **en lectura de ejecución** (las `inverso`, dadas la vuelta) y con las de las dos versiones. Peso: 1, y 0,1 con `flujo: "no"`. Dar más peso a `abre` o a `implementa` no mejora nada [M], así que no se hace.

```ts
// orden.ts (núcleo del prototipo, para no tener que deducirlo del texto)
export function capas(ids: string[], ar: Arista[]): string[][] {
  // 1. En los dos sentidos manda el de más peso; si empatan, el id menor
  const pw = new Map(ar.map(e => [e.a + '\n' + e.b, e.w])), inv = (e: Arista) => pw.get(e.b + '\n' + e.a) ?? 0;
  let E = ar.filter(e => e.w > inv(e) + 1e-9 || (Math.abs(e.w - inv(e)) <= 1e-9 && e.a < e.b))
            .map(e => ({ ...e, w: Math.max(.05, e.w - inv(e)) })).sort(porIds);
  const con = ids.filter(i => E.some(e => e.a === i || e.b === i)), sueltos = ids.filter(i => !con.includes(i));
  // 2. Ciclos: fila de Eades con pesos (sumideros al final, fuentes al principio, y si no, el de más saldo)
  const fila = eades(con, E), pos = new Map(fila.map((i, k) => [i, k]));
  E = E.map(e => pos.get(e.a)! < pos.get(e.b)! ? e : { ...e, a: e.b, b: e.a });
  // 3. Camino más largo y 8 pasadas: cada nodo va al extremo de su margen que acorta sus flechas
  const L = new Map<string, number>();
  for (const i of fila) L.set(i, Math.max(0, ...E.filter(e => e.b === i).map(e => L.get(e.a)! + 1)));
  for (let p = 0; p < 8; p++) for (const i of con) {
    const en = E.filter(e => e.b === i), sa = E.filter(e => e.a === i);
    const lo = Math.max(0, ...en.map(e => L.get(e.a)! + 1));
    const hi = sa.length ? Math.min(...sa.map(e => L.get(e.b)! - 1)) : L.get(i)!;
    const tira = suma(en) - suma(sa);
    if (tira < 0 && hi >= lo) L.set(i, hi); else if (tira > 0) L.set(i, lo);
  }
  // 4. 24 pasadas de baricentro, alternando el sentido; empates por id; se queda la de menos cruces
  const C = baricentro(agrupar(con, L), E);
  // 5. Lo que no tiene relaciones, en una última capa
  if (sueltos.length) C.push(sueltos);
  // 6. Se parte la capa de más de max(4, techo(raíz(hijos))): a la derecha, los que más tiran hacia la derecha
  return C.flatMap(l => partir(l, E));
}
```

Sale `controller → usecase → domain → persistence` en `back/territorio` y `app → common, inicio, portada → trabajador, territorio → auth, ui → api → util` en `front` [M].

## 2. Módulos

```
human-code/lib/visualizador/
├── index.ts          lo que se exporta: crearVisualizador y los tipos
├── tipos.ts          EstadoMapa, Resaltado, Aviso, Visualizador, y los que cruzan módulos
├── ajustes.ts        TODOS los números y colores
├── orden.ts          Grafo -> Orden                                      puro
├── colocar.ts        Orden + abiertas + visibles -> Sitios               puro
├── flechas.ts        qué flechas van, cómo se juntan, números de pasos   puro
├── trazar.ts         por dónde va cada una; tapa()                       puro
├── camara.ts         proyección y encaje                                 puro
├── rotulos.ts        qué rótulos se piden y dónde caben                  puro
├── dibujar.ts        figuras, flechas y rótulos -> texto SVG             puro
├── visualizador.ts   EL ÚNICO CON DOM: capas, animación, ratón, teclado, avisos
├── medir.ts          las medidas (tests y `node medir.ts`)
└── tests/            *.test.ts, pagina.html, medidas.json
```

- El índice del árbol (`indexar`: nodo, hijos ordenados, ruta, piezas y relaciones en cada lectura) es de `lib/grafo`, porque la app también lo usa.
- Lo único que lo puro necesita del navegador es medir un texto, y se le pasa como función: `canvas` en la página, `7,4 · letras` en los tests.
- Sin clases y sin `escena.ts`: unir los pasos son diez líneas de `visualizador.ts`.
- Tamaño de referencia: el prototipo son 230 líneas muy apretadas; legible, unas 900 [S].

### Firmas

```ts
// orden.ts
export type Orden = Record<string, string[][]>;                    // "" = raíz; capas de izquierda a derecha
export function calcularOrden(ind: Indice): Orden;
export function capas(ids: string[], aristas: Arista[]): string[][];   // lo que se cambiaría por otro algoritmo

// colocar.ts: NO recibe ni las flechas ni la versión
export interface Sitio { x: number; y: number; w: number; h: number; forma: 'edificio' | 'abierta' | 'cerrada' }
export type Sitios = Map<string, Sitio>;
export function colocar(ind: Indice, orden: Orden, abiertas: Set<string>, ocupa: (id: string) => boolean): Sitios;

// flechas.ts
export interface Flecha {
  de: string; a: string;                                           // ya subidas a lo que se ve
  papel: 'relacion' | 'paso' | 'vuelta' | 'acompaña' | 'comparar';
  cuantas: number; ciclo: boolean;
  oculta: boolean;                                                 // pasa por algo escondido: a trazos
  http: string[] | null;                                           // las peticiones, juntadas
  tenue: boolean;                                                  // un paso que no existe en esta versión
}
export function queFlechas(ind: Indice, e: EstadoMapa): Flecha[];
export function numerosDePasos(ind: Indice, e: EstadoMapa): Map<string, { texto: string; pasos: number[] }>;

// trazar.ts
export type Punto = [number, number];
export function prepararPlano(ind: Indice, sitios: Sitios): Plano;     // la cuadrícula, una vez por colocación
export function trazar(plano: Plano, flechas: Flecha[], fijas?: (Punto[] | null)[]): (Punto[] | null)[];
export function tapa(s: Sitio, alto: number, x: number, y: number): boolean;

// camara.ts
export interface Camara { s: number; x: number; y: number }
export function proyectar(c: Camara, x: number, y: number, z?: number): Punto;
export function encajar(ind: Indice, sitios: Sitios, ids: 'todo' | string[], ancho: number, alto: number): Camara;

// rotulos.ts
export interface Peticion { id: string; texto: string; numero?: string; marca?: string; prioridad: 0|1|2|3|4|5; en: Punto }
export interface Rotulo extends Peticion { caja: Rect; guia: boolean }
export function pedirRotulos(d: Dibujo, c: Camara): Peticion[];
export function ponerRotulos(p: Peticion[], duros: Rect[], blandos: Blando[], zona: Rect, medir: MedirTexto,
                             previos?: Map<string, Punto>): { puestos: Rotulo[]; perdidos: Peticion[] };

// dibujar.ts: Dibujo = { ind, estado, sitios, flechas, rutas }, datos sueltos
export function dibujarFiguras(d: Dibujo, c: Camara): { suelo: string; edificios: string; botones: string };
export function dibujarFlechas(f: Flecha[], rutas: (Punto[] | null)[], c: Camara): string;
export function dibujarRotulos(r: Rotulo[]): string;              // todo texto del grafo pasa por escapar()
```

### De `mostrar(estado)` al SVG

```
cargar(grafo)    -> indexar -> calcularOrden                                    (una vez)
mostrar(estado)
  ¿cambian abiertas o visibles?  -> colocar + prepararPlano -> animar           1-5 ms
  siempre                        -> queFlechas -> trazar                        0-11 ms en las vistas
  ¿encuadre, o lo primero sin cámara manual?  -> encajar
  siempre                        -> dibujar + rótulos -> innerHTML de cada capa 2-7 ms (la primera vez, 14)
resaltar(r)      -> trazar solo lo nuevo, con las rutas del estado fijas -> capas «pasar» y «ficha»
```

Tiempos en Chromium [M]. Se compara por contenido, con las listas ordenadas. `version` **no** está en la primera comparación: cambiarla no mueve nada.

## 3. Colocación

Es la de `colocar.mjs` (columnas, acercamiento monótono de 24 vueltas, raíces en U), con estos cambios:

1. **Tira con todas las relaciones entre lo visible**, de las dos versiones, no con las flechas pedidas. Mismas `abiertas` y `visibles`, mismo dibujo siempre.
2. **Un muelle flojo (0,05) hacia la altura media de la carpeta** (de la propuesta 5). Sin él, en 480 pasos al azar (abrir, cerrar, esconder, filtrar) había 33 parejas que cambiaban arriba y abajo; con él, **0**. En otros 1.000 pasos, 1 pareja; de izquierda a derecha, ninguna [M]. Con el orden de ELK pasa lo mismo: lo arregla la colocación, no el orden.
3. **El espejo de la U sale de la posición en `orden[""]`, no de lo visible.** Así, esconder `front` no da la vuelta a `back`: 0 parejas [M].
4. Edificio de 1×1; carpeta cerrada de 2×2. Los huecos de la referencia no se tocan: ningún tejado queda tapado a más de la mitad [M], `V4__territorio` incluido.
5. **Un solo suelo**: la cara de arriba de toda carpeta está en `z = 0` y sus 0,3 cuelgan hacia abajo. Las flechas van por un plano y la altura de un edificio se mide desde su carpeta.
6. Si falta el orden de una carpeta, error con su nombre.

**Garantizado por construcción**: el orden de las columnas y el de dentro de cada columna. La altura entre columnas distintas es una medida muy buena, no una garantía.

**Antes / Ahora**: `visibles` lleva piezas de las dos versiones. En «Antes», lo que aún no existía deja su contorno a trazos, sin rótulo y sin poder pulsarse. En «Ahora», lo borrado deja el hueco vacío y lo cuenta el rótulo de su carpeta.

## 4. Flechas

**Cuáles van** (`flechas.ts`), en este orden, que importa:

1. Relaciones de la versión y la lectura pedidas.
2. Caminos entre dos piezas visibles que solo atraviesan piezas fuera de `visibles`: `oculta`, salvo que haya una relación directa.
3. **Después**, el filtro de `grupos`, mirando las puntas visibles. Si se filtra antes, las de trazos se pierden.
4. Cada punta sube a la primera carpeta cerrada, o a la que nombre `juntarEn` aunque esté abierta. Si coinciden, no se pinta.
5. Se juntan las iguales; si hay de los dos sentidos, `ciclo`.

Los pasos solo pasan por el 4. Su **número sale de los pasos, no de las flechas**: con `back` cerrado, la vista del paginado enseña `1`, `2`, `3–8` y `9` [M]. En «Antes», los pasos que no existían conservan contorno, número y flecha, atenuados: salen los 9 [M]. Si un paso lleva a algo escondido, no sale su número.

**El camino** (`trazar.ts`): la cuadrícula de la referencia, con:

- **Sombra exacta**, que usan el trazado, el recorte de la punta y las medidas:

  ```ts
  export const tapa = (s, alto, x, y) =>
    Math.min(alto, s.x + s.w - x, s.y + s.h - y) - Math.max(0, s.x - x, s.y - y) > .05;
  ```
- **A\*** con montículo en arrays tipados.
- **Coste de pasar por detrás, 2,2** (era 1,6). Suma de todas las situaciones de la tabla [M]: con 1,6, 41 cruces y 167 de largo tapado; con 2,2, 46 y 122; con 3, 53 y 98. Cobrar aparte por entrar por detrás (propuestas 5 y 6) **empeora las dos cosas**, así que no se hace.
- **Turnos**: primero los pasos; las de `resaltar`, siempre después y con las demás fijas.

**Pasar por una carpeta abierta** era el fallo más serio de mi versión. Con `juntarEn` [M]:

| Abierto | Figuras | Peor nodo, flechas sueltas | Mediana / peor, juntas |
|---|---|---|---|
| Entrada | 19 | 39 ms | 2 / 4 ms |
| + `front/features/territorio` | 39 | 295 ms | 3 / 45 ms |
| + resto del front y `back/territorio` | 125 | 2.319 ms | 6 / 119 ms |
| Todo | 202 | 3.850 ms | 10 / 397 ms |

La app pone siempre en `juntarEn` el nodo por el que se pasa o que se centra. Además `pasar` espera 60 ms. Si aún molesta, `costes.celda` a 0,3 tarda la mitad, con cruces parecidos [M].

## 5. Capas, rótulos y botones

Un `<g>` por capa, de abajo arriba:

1. `suelo`: carpetas por profundidad, nombres en el suelo y contornos.
2. `flechas`, y `pasar` (las de `resaltar`).
3. `edificios`, por `x + y`.
4. `encima` y `encima-pasar`: las mismas flechas al 30 %. Se intuye lo que va por detrás (idea de las propuestas 2, 4 y 5; comprobado en capturas).
5. `rotulos`, `botones` y `ficha`.

**Ésta es la pieza que arregla el ratón**: `resaltar` solo escribe en `pasar`, `encima-pasar` y `ficha`. Las demás no se tocan: 0 cambios en 34 nodos [M]. Las flechas de `pasar` no reciben eventos, así que el mapa no parpadea.

**La ficha** sale siempre junto al nodo señalado: «municipio-api · nuevo · +84 −0». Cubre el número exacto de líneas, el estado en palabras y el nombre de lo apagado o perdido. Puede tapar otros rótulos mientras dura, pero nunca un número, una marca ni la punta de un paso. La pinta el visualizador, porque es quien sabe dónde cabe.

**Rótulos**, por prioridad:

| | Quién | Se aleja hasta |
|---|---|---|
| 0 | Pasos | 400 px |
| 1 | Seleccionado y `marcas` | 400 px |
| 2 | Carpetas **cerradas** | 140 px |
| 3 | Nuevo y cambiado | 60 px |
| 4 | Lo demás, y las abiertas cuyo nombre no cabe en el suelo | 60 px |
| 5 | Apagados | 60 px |

- **Duros**, nunca se pisan: rótulos ya puestos (con su número dentro), puntas de los pasos, píldoras y botones. **Blandos**, se pagan: flechas (6) y **tejados de otros** (25). Contar los tejados baja los tapados de 45 a 4 en las 13 vistas grandes, sin perder rótulos [M] (idea de la propuesta 6).
- **El máximo de 40 cuenta solo lo que cae en la ventana** y solo quita de la 3 a la 5. Así, acercarse devuelve los nombres.
- `previos`: si la colocación no ha cambiado, cada rótulo prueba primero donde estaba. Al seleccionar cada nodo de la entrada no se movió ninguno [M].
- Si un paso no cabe ni a 400 px, retira el rótulo de menor prioridad que le estorbe; si solo estorban pasos, va al borde libre más cercano con su línea guía [S].
- El borde lleva el estado con color y trazo (grueso, fino, puntos, rayas, nada).
- Una pieza en la punta de una flecha `comparar` va en gris, pero conserva su rótulo aunque esté en `apagados`.

Resultados, con letras de verdad y sin ningún solape en ningún caso [M]:

| Mapa | 13 vistas | `back/territorio` entero (79 figuras) |
|---|---|---|
| 944×814 (pantalla de 1600×900) | 0 perdidos | 31 puestos y 48 perdidos; encuadrando `persistence`, 0 |
| 624×714 (1280×800 con captura) | 13 perdidos, todos de prioridad 4 | 22 puestos |
| 580×330 (al ver código) | Ningún paso perdido en las 5 con pasos | |

**Botones**: (−)/(+) siempre, en la esquina cercana; (◎) y (✕) en la capa `ficha`, solo al pasar o con el foco, y con el `data-id` de su carpeta para que llegar a ellos no cuente como salir. Si dos (−) se pisan, el de la carpeta de dentro se corre por su borde.

## 6. Cámara, animación, ratón y teclado

- **Cámara**: escala de 8 a 110, y 46 como máximo al encajar. Arrastrar mueve el `transform`; la rueda acerca hacia el cursor y recoloca los rótulos una vez por fotograma.
- **Si la persona la ha movido, se respeta también al abrir y cerrar**: misma escala y la carpeta pulsada quieta en la pantalla (0,00 px de desvío [M]). Solo se vuelve a encajar si cambia `encuadre` o se llama a `encuadrar()`. Un `ResizeObserver` encaja si no la ha movido.
- **Animación** de 250 ms con `k²(3 − 2k)`, interpolando sitios y cámara; lo nuevo crece desde el centro de su carpeta. Mientras dura solo se pintan figuras: 17 fotogramas, el peor de 2,2 ms en las vistas y 7 con todo abierto [M]. Otro `mostrar` a mitad parte de lo que se ve. Al acabar se vuelve a aplicar el último `resaltar`. Con `prefers-reduced-motion`, sin animación.
- **Ratón**: escuchas solo en el `<svg>`. Pulsar es `pointerdown` y `pointerup` con el mismo `data-id` y menos de 4 px, no `click`: 5 de 5 combinaciones de tiempos llegan [M]. El nodo de `pasar` se busca con `elementsFromPoint`, saltándose las flechas: con el ratón quieto, ningún punto de 12 dio más de un aviso [M].
- **Teclado**: el `<svg>` es una sola parada de Tab, con `role="application"` y `aria-activedescendant` (los `id` del DOM son `n0`, `n1`…, porque los del grafo llevan `/`). Flechas: al nodo más cercano en esa dirección; Intro pulsa; `+` y `−` abren y cierran; `c` centra; Supr esconde. Mover el foco avisa `pasar`. Escape no se captura. **Cambia el diseño**: Tab no recorre las piezas una a una. Se apunta en el registro.

## 7. La API

```ts
export function crearVisualizador(contenedor: Element): Visualizador;

export interface Visualizador {
  cargar(grafo: Grafo): void;                     // calcula el orden; síncrono
  mostrar(estado: EstadoMapa): void;              // siempre completo
  resaltar(r: Resaltado | null): void;            // efímero: no recoloca, no anima, no mueve la cámara ni los rótulos
  encuadrar(): void;                              // vuelve al encuadre del estado, aunque se haya movido la cámara
  alAvisar(f: (aviso: Aviso) => void): void;
  destruir(): void;
}

export interface PeticionFlechas {
  lectura: 'dependencia' | 'ejecucion';
  grupos: { de: string[] | null; a: string[] | null }[];   // sale la que cumpla alguno
  juntarEn?: string[];                                     // carpetas abiertas que cuentan como una sola punta
}

export interface EstadoMapa {
  version: 'antes' | 'ahora';
  abiertas: string[];
  visibles: string[] | null;                      // piezas de las DOS versiones; null, todas
  apagados: string[];
  seleccionado: string | null;
  flechas: PeticionFlechas | null;
  extra: { de: string; a: string; papel: 'acompaña' | 'comparar' }[];
  pasos: { de: string | null; a: string; vuelta?: boolean }[];
  pasoActual: number | null;                      // posición, desde 0; el rótulo enseña +1
  rotulos: Record<string, string>;
  marcas: Record<string, string>;
  encuadre: 'todo' | string[];
  compacto: boolean;                              // mapa pequeño junto al código: solo pasos y seleccionado, sin botones
}

export interface Resaltado { nodos: string[]; flechas: PeticionFlechas | null }   // con un solo nodo, sale su ficha

export type Aviso =
  | { accion: 'pulsar'; id: string | null }       // null: el fondo
  | { accion: 'pasar'; id: string | null }
  | { accion: 'abrir' | 'cerrar' | 'centrar' | 'esconder'; id: string }
  | { accion: 'pulsar-flecha'; de: string; a: string }
  | { accion: 'pulsar-paso'; paso: number };      // desde 0
```

| Cambio respecto al diseño | Motivo |
|---|---|
| `Orden` y `calcularOrden` salen de la API | Son 7 ms: no hay «Calculando…» ni promesa |
| `flechas.grupos` | «Sale de X **o** llega a X» no se podía pedir |
| `flechas.juntarEn` | Con `api` abierta: de 27 flechas y 62 cruces a 9 y 0 [M] |
| `resaltar()` aparte de `mostrar()` | El ratón y las zonas de la captura no son estado ni van en la URL. Separarlo impide, por construcción, que pasar mueva algo |
| `encuadrar()` | Tras arrastrar, el estado no ha cambiado y `mostrar` no haría nada |
| `compacto` | El mapa de al lado del código lleva solo el rótulo de la pieza |
| `Aviso` por variantes, `paso` numérico, `pulsar` con `null` | El compilador obliga a mirar cada caso; pulsar el fondo deselecciona |

- **Paso de un rótulo con varios** (`3–8`, `1 · 4`): se avisa el siguiente al actual dentro del grupo; si no hay, el primero.
- **Con `pasos` y `flechas` a la vez**, los pasos se atenúan.
- **Un `id` desconocido** se ignora con `console.warn`: un enlace viejo no puede dejar la página en blanco. `mostrar` antes de `cargar` lanza un error.

**JSON del grafo: ningún campo nuevo.** Hay que dejar escrito que `flujo` y `en` van en todas las relaciones, que `de` y `a` son siempre piezas, que `igual` y `borrado` son ids de estado fijos (los usa el contador) y que el visualizador solo distingue la clase `http`.

## 8. Compilar y probar

- **En el HTML, ninguna dependencia.** De desarrollo: `typescript` (`tsc --noEmit`), `esbuild` y `playwright`, en un solo `package.json` en `human-code/lib/`, compartido con la app. El visualizador no se compila aparte: la app lo importa.
- Los tests puros van con `node --test` sobre los `.ts`. Piden `"type": "module"`, imports con `.ts`, `erasableSyntaxOnly` y nada de `enum`.
- **Datos**: el `grafo.json` de ejemplo de la pieza 1. No se hace otro con nombres cambiados: cambiarlos cambia el orden (apartado 1).

| Qué | Qué se comprueba | Receta |
|---|---|---|
| `orden` | Entrada barajada; ciclo; capa de 9; sueltos; las cuatro capas del back con el JSON nuevo (`inverso`) | `test-offline-fast` |
| `colocar` | Nada se solapa; los hijos caben; **paseo al azar con semilla** (abrir, cerrar, esconder, filtrar); esconder `front` | fast |
| `flechas` | Las dos lecturas de `ComprobadorUsuario`; juntar; ciclo; trazos con `grupos`; `juntarEn`; `3–8`; la vista 0 en «Antes», con 9 números | fast |
| `trazar` | Ninguna pisa un edificio; `tapa` con casos a mano; con `fijas`, lo nuevo no cambia lo que había | fast |
| `rotulos`, `dibujar` | Sin solapes; los pasos salen todos en los tres tamaños; 0,90 y 2,86 de alto; `<` escapado | fast |
| `visualizador` | `tests/pagina.html` con `file://`: `mouse.down`, espera y `mouse.up` (`locator.click()` no detecta el clic perdido); ratón quieto, un solo aviso; **las capas fijas, idénticas tras `resaltar`**; arrastrar y abrir; teclado; consola limpia | `test-offline-slow` |

### `medir.ts`

```ts
export interface Medidas { cruces: number; pisan: number; largo: number; tapado: number }
export function medir(d: Dibujo): Medidas;
export function cambianDeLado(ind: Indice, a: Sitios, b: Sitios): { enX: string[][]; enY: string[][]; total: number };
export function medirRotulos(r: Rotulo[], d: Dibujo, c: Camara): { solapes: number; tejados: number; perdidos: number[] };
```

- **Cruces**: tramos que se cortan. **Pisan**: entran en la base de un edificio o una carpeta cerrada ajenos. **Tapado**: muestras cada 0,1 con `tapa`. **Tejados**: rótulos sobre el centro del tejado de otro. **Perdidos**: por prioridad.
- **Situaciones**: cerrado, las vistas, cada carpeta, cada pieza, `back/territorio` entero y el paseo al azar; los rótulos, en los tres tamaños.
- **Fallan el test solo las reglas de verdad**: `pisan`, `solapes`, `enX` y pasos perdidos, a 0; `enY`, como mucho el 1 % de los pasos del paseo. Cruces, largo y tapado **no lo hacen fallar**: `node medir.ts` los imprime junto a los de `medidas.json`, y `--guardar` los acepta. Si no, agrandar un hueco a propósito rompería los tests.

**Frente al listón del diseño** (cerrado / paginado / `api`) [M]:

| | Cruces | Pisan | Largo | Cambian de lado |
|---|---|---|---|---|
| Diseño: ELK, figuras viejas | 22/0/0 | 0/0/0 | 193/39/47 | 0 |
| Esta propuesta, figuras nuevas | 23/0/0 | 0/0/0 | 206/53/47 | 0 |

Los casos se han rehecho (`casos.json` no está), así que la comparación es aproximada. Lo único claramente peor es el largo del paginado. El prototipo lo dibuja limpio, con un solo rodeo por fuera del front.

## 9. Dónde se toca cada cosa

```ts
export const ajustes = {
  figuras:   { lado: 1, carpeta: .3, cerrada: 2, base: .9, porLineas: .5 },
  huecos:    { x: [2.2, 1.7, 1.5, 1.2, 1, 1], y: [2.8, 1.1, .8, .7, .7, .7], lado: .45, arriba: .35, nombre: .85 },
  costes:    { celda: .2, girar: .9, cruzar: 1.6, encima: 1.2, tapado: 2.2, pisar: 6 },
  orden:     { columna: 4, pesoTipo: .1, pasadas: 24 },
  colocar:   { vueltas: 24, muelle: .05 },
  rotulos:   { alto: 22, letra: 13, maximo: 40, lejos: [400, 400, 140, 60, 60, 60], flecha: 6, tejado: 25 },
  movimiento:{ animacion: 250, espera: 60, arrastre: 4, escala: [8, 46, 110] },
  apagado:   { pieza: .15, carpeta: .4, detras: .3 },
  colores:   { /* suelo por profundidad, cerrada, flechas, rótulos */ },
};
export const altura = (lineas: number) => ajustes.figuras.base + ajustes.figuras.porLineas * Math.log10(1 + lineas);
```

| La persona pide… | Se toca |
|---|---|
| Alturas, tamaño de una cerrada, grosor | `ajustes.figuras`, `altura()` |
| Más o menos hueco | `ajustes.huecos`, por profundidad |
| Colores | `ajustes.colores`. Los de estado, en `estados` del JSON |
| Flechas que rodeen más o crucen menos | `ajustes.costes`, y después `node medir.ts` |
| Otra forma de flecha, grosor o qué color manda | `estiloDe(flecha)` y `camino()` en `dibujar.ts` |
| Qué rótulos salen | `prioridad()` en `rotulos.ts`; cuántos y hasta dónde, `ajustes.rotulos` |
| Qué dice una carpeta cerrada, o la ficha | `textoDe()` y `textoFicha()` en `rotulos.ts` |
| Otra figura | `edificio()` o `losa()` en `dibujar.ts`; si tapa distinto, `tapa()` |
| Otro botón | `botones()` en `dibujar.ts` y una `accion` en `Aviso` |
| Qué queda delante | La lista de capas de `visualizador.ts` |
| Otro algoritmo de orden o de trazado | `capas()` o `trazar()`, sin tocar lo demás |

## 10. Sin comprobar

- Una sola rama y solo Chromium. `flujo: "no"` está aproximado con «el destino es un modelo»: con el escáner nuevo hay que repetir las tablas. Es la primera tarea, antes de pintar.
- No construidos: teclado, rueda, (◎) y (✕), (−) que se pisan, píldoras, `compacto`, «Comparar con…», `marcas` y piezas borradas. Las píldoras y las marcas ocuparán sitio: los rótulos perdidos subirán algo.
- Las flechas a trazos están programadas en el prototipo, pero no probadas con un caso.
- Con `back/territorio` entero en la ventana se pierde más de la mitad de los nombres. Es falta de sitio: hay que acercarse, centrar o pasar por encima.
- Otros navegadores: las posiciones podrían variar en el último decimal; el orden no debería [S].

## Qué ha cambiado y por qué

**Fallos ciertos de la crítica 3, arreglados**

| Fallo | Arreglo |
|---|---|
| 1. Las posiciones dependían de las flechas | `colocar` ya no las recibe; tampoco la versión |
| 2. Pasar por una carpeta abierta costaba segundos | Confirmado (2,3 y 3,9 s). `juntarEn`, espera de 60 ms y cuadrícula ya preparada |
| 3. El máximo de 40 rótulos se pasaba en lo normal | Cuenta la ventana; lo nuevo y cambiado, antes; `back/territorio`, entre las medidas |
| 4. `resaltar` no decía qué pasa con los rótulos | Capas aparte y ficha; lo demás no se toca |
| 5. `Flecha.tipo` mezclaba cosas | `papel`, `http` y `ciclo` por separado |
| 6. El resultado depende de los nombres | Confirmado (18-24). Fuera el fichero con nombres cambiados y fuera «mejor que ELK» |
| 7. Topes que estorban | Solo fallan las reglas de verdad |
| 8. API sin cerrar | Definidos el paso que se avisa y el orden del filtro; `cargar` sin `orden` |

**Fallos de otras críticas que también eran míos**: esconder `front` giraba `back` (1 y 5), los pasos desaparecían en «Antes» y al cerrar `back` (1 y 2), se perdía la cámara al abrir (4), filtrar antes de seguir lo escondido (1 y 2), y el orden entre dos escaneos (6), que no se arregla pero ahora se dice y se mide.

**Cogido de otras propuestas**: el muelle (5); `juntarEn` y `compacto` (2); devolver texto SVG, con un solo fichero que toca el DOM (1, 2 y 4); flechas otra vez en tenue (2, 4 y 5); tejados como obstáculo (6); rótulos estables (5).

**Lo que mantengo, con pruebas**

- **`resaltar()` como método aparte**, frente al campo `resaltado` de las demás. Con el campo, las flechas del ratón se trazan junto a las seleccionadas y las desvían (críticas 2, 5 y 6), y repintar pierde clics (crítica 4). Con capas aparte no pasa ninguna de las dos cosas.
- **Sin repaso** (1, 5 y 6 lo llevan): cuesta de 30 ms a varios segundos y su mejora cae dentro del ruido de los nombres.
- **Sin pesos para `implementa` y `abre`, ni coste por entrar por detrás**: no mejoran nada.
- **El contorno en «Antes»** (la crítica 4 pide quitarlo): es lo que hace ver que cada cosa sigue en su sitio, y `objetivo.md` lo recomienda.

**Quitado por simplicidad**: el repaso de las raíces, `pesoAbre`, `escena.ts`, el `orden` opcional de `cargar` y los datos de prueba propios.
