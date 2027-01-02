# Visualizador: propuesta 3

**En una frase:** se quita ELK. El orden lo calcula la página con un Sugiyama propio de unas 150 líneas (unos 15 ms, unos 5 KB comprimido junto con la colocación y el trazado), y todo lo que no es crear elementos SVG son funciones puras que se prueban con `node --test`.

Marcas: **[M]** medido para esta propuesta (rama 23 sacada de `prototipo.html`: 156 piezas, 46 carpetas, 399 relaciones; Node 24 y Chromium en esta máquina). **[S]** supuesto.

## 1. Dónde se calcula el orden

| Opción | Peso en el HTML | Tiempo | Cruces cerrado/paginado/api | Cruces en 46 carpetas / 156 piezas |
|---|---|---|---|---|
| ELK + repaso (`colocar.mjs`), en la página | **1.496 KB** minificado, **451 KB** con gzip [M] | 2,1 s; 7 s con la CPU 4 veces más lenta [M] | 18/0/0 | 286 / 16 |
| **Propio en TypeScript + repaso de las raíces** | **10 KB**, 4,9 con gzip, con colocación y trazado incluidos [M] | 4-7 ms el orden en Chromium, 6 ms el repaso en Node [M] | **18/0/0** | 292 / 27 |
| Propio sin repaso | igual | 4-7 ms [M] | 30/0/0 | 281 / 30 |
| En Python, guardado en los datos | 0 | no medido | sería el mismo algoritmo | igual |

Todas las filas llevan las figuras y el trazado nuevos de los apartados 4 y 5. Las «46 carpetas / 156 piezas» son 202 situaciones: cada carpeta con las flechas que entran y salen, y cada pieza con las suyas, que es lo que de verdad se pinta al centrar o seleccionar.

**Se elige el propio, en la página.**

- ELK pesa más que todo el texto del código de la rama (1,39 MB), y bloquearía la página 2 s. Un `Worker` desde fichero falla con `file://` [M]; haría falta un `Blob`, más complicado.
- ELK solo aportaba las capas de cada carpeta, que son grafos pequeños (15 hijos como máximo). El grueso de los 2 s era el repaso, que llama miles de veces a `colocar`.
- **En Python se descarta**: el escáner tendría que saber de colocación, `Orden` entraría en el contrato, y cambiar el algoritmo obligaría a volver a escanear. Su única ventaja, no cargar la página, desaparece con 15 ms.
- «Una vez por rama» se cumple porque la función es **determinista**: ordena los `id` antes de empezar, no usa azar ni reloj, y da lo mismo barajando la entrada (20 de 20 [M]). Se llama una vez, en `cargar`.

**En contra, dicho claro:** solo se ha medido con una rama. ELK cruza algo menos al seleccionar piezas (16 frente a 27, en 156 situaciones) y las flechas del paginado salen más largas (56 frente a 44). Si otra rama sale mal, se cambia una sola función (`capas`), que recibe ids y aristas y devuelve columnas.

### El algoritmo (`orden.ts`)

Para cada carpeta, un grafo con sus hijos y las relaciones de lo que llevan dentro:

1. **Peso** de cada relación, en la lectura de ejecución (las `inverso`, dadas la vuelta): `flujo: "no"` 0,1; `abre` 2; lo demás 1. Dar 3 a `implementa` no cambia nada, y bajar los *mappers* tampoco mejora [M]. Con `abre` a 1, el paginado sale más largo (62 frente a 43) [M].
2. **Dos sentidos**: manda el de más peso; si empatan, el `id` menor.
3. **Ciclos**: Eades-Lin-Smyth con pesos.
4. **Capas**: camino más largo; luego cada nodo se mueve, dentro de su margen, hacia donde acorta.
5. **Orden en la capa**: 24 pasadas de baricentro; se queda la de menos cruces.
6. **Partir capas** de más de `max(4, ⌈√hijos⌉)`. A la derecha van los que más tiran hacia la derecha (peso que sale menos peso que entra). Este detalle bajó los cruces de 286 a 253 [M, antes de cambiar el trazado]. La raíz cuadrada es para carpetas muy planas [S]: en la rama 23 nunca actúa.
7. Los que no tienen relaciones, en una última capa.
8. **Repaso de las raíces**: se intercambian vecinos dentro de `""`, `front` y `back`, con sus hijos cerrados, si bajan los cruces. Solo ahí: repasar todos los niveles tarda 1,6 s y **empeora** las demás situaciones [M].

Sale `controller → usecase → domain → persistence` en `back/territorio`, y `auth, ui` entre `territorio` y `api` en el front [M]. Con cuatro veces más piezas (808 nodos), 27 ms; una carpeta plana de 200 hijos y 600 relaciones, 0,7 s [M].

## 2. Resultado de «volver a medir»

| | Cruces | Flechas sobre edificios | Largo | Parejas que cambian |
|---|---|---|---|---|
| Listón del diseño (ELK una vez, figuras viejas) | 22/0/0 | 0/0/0 | 193/39/47 | 0 |
| **Propuesta, figuras nuevas** [M] | 18/0/0 | 0/0/0 | 206/56/42 | 0 de 120 |

- **No empeora en cruces, pisadas ni parejas. Empeora en largo** en dos de los tres casos (+7 % y +44 %).
- En ninguna de las 215 situaciones una pareja de hermanos cambia de lado en horizontal. En vertical cambian 66 de 13.638 (con ELK, 72), siempre entre columnas distintas. [M, sin el repaso de las raíces]
- **Los edificios altos tapan menos de lo que se temía.** Un punto del suelo lo tapa un edificio que está en su diagonal, no en todo un cuadrado de lado `z`. Ningún tejado queda tapado a más de la mitad en las 215 situaciones, ni ningún nombre de suelo a más del 30 % (0 de 919) [M]. El 0,5 de la altura y `HUECO` se quedan como están.
- Rótulos, en un mapa de 1000×760 con un ancho de letra aproximado: ninguno perdido en las 13 vistas (216), 46 de 1.090 con una carpeta abierta y 22 de 3.865 con una pieza. Cerca de la mitad necesitan línea guía [M].
- Nunca hay más de 40 rótulos a la vez en esas situaciones [M]; solo pasa al abrir casi todo.

## 3. Módulos

```
human-code/lib/visualizador/
├── index.ts          lo que se exporta
├── tipos.ts          EstadoMapa, Aviso, Orden, Visualizador, Escena
├── ajustes.ts        TODAS las constantes: figuras, colores, huecos, costes, rótulos
├── orden.ts          calcularOrden(grafo)                       puro
├── flechas.ts        qué flechas van y cómo se juntan           puro
├── colocar.ts        posiciones a partir del orden              puro
├── trazar.ts         el camino de cada flecha                   puro
├── isometria.ts      proyección, sombra de un edificio, cámara  puro
├── rotulos.ts        qué rótulos salen y dónde                  puro
├── escena.ts         une lo anterior: estado -> Escena          puro
├── pintar.ts         Escena -> elementos SVG                    DOM
├── visualizador.ts   estado, animación, ratón, teclado, avisos  DOM
└── test/             *.test.ts, medir.ts, rama.json, pagina.html
```

Recorrer el árbol (`indexar`: nodos por id, hijos, ruta, piezas de una carpeta) está en `lib/grafo`, porque la app también lo necesita. `puro` quiere decir sin `document` ni `window`: lo único del navegador que necesitan, medir un texto, se les pasa como función.

### Flujo de `mostrar(estado)`

```
estado ─> juntarFlechas ─> colocar ─> trazar ─> Escena (unidades del suelo)
                                                   │  encajar(zona) o la cámara de la persona
                                                   v
                           rotular (píxeles) ─> pintar ─> SVG
```

`visualizador.ts` guarda el último estado y la última `Escena`. Si `version`, `abiertas`, `visibles` y `encuadre` no cambian, **no recoloca, no anima y no mueve la cámara**: solo rehace flechas, rótulos y colores.

### Firmas

```ts
// orden.ts
export function calcularOrden(grafo: Grafo): Orden;
export function capas(ids: string[], aristas: Arista[]): string[][];   // lo que se cambiaría por otro algoritmo

// flechas.ts
export interface Flecha {
  de: string; a: string;             // lo más concreto que se ve
  tipo: 'normal' | 'http' | 'ciclo' | 'paso' | 'vuelta' | 'acompaña' | 'comparar';
  cuantas: number;
  oculta: boolean;                   // pasa por algo escondido: a trazos
  paso?: number;                     // posición en `pasos`
}
export function juntarFlechas(ind: Indice, e: EstadoMapa, pedidas: PeticionFlechas | null): Flecha[];
export function numerosDePasos(ind: Indice, e: EstadoMapa): Map<string, string>;   // "1 · 4", "3–8"

// colocar.ts
export interface Sitio { x: number; y: number; w: number; h: number; forma: 'edificio' | 'abierta' | 'cerrada' }
export type Sitios = Map<string, Sitio>;
export function colocar(ind: Indice, orden: Orden, abiertas: Set<string>,
                        ocupa: (id: string) => boolean, flechas: Flecha[]): Sitios;

// trazar.ts
export type Punto = [number, number];
export function trazar(sitios: Sitios, flechas: Flecha[], alto: (id: string) => number): (Punto[] | null)[];

// isometria.ts
export interface Camara { s: number; x: number; y: number }
export function proyectar(c: Camara, x: number, y: number, z?: number): Punto;
export function tapa(s: Sitio, alto: number, x: number, y: number): boolean;
export function encajar(sitios: Sitios, alto: (id: string) => number, ancho: number, altoPx: number): Camara;

// rotulos.ts
export function rotular(escena: Escena, c: Camara, ancho: number, alto: number,
                        medir: (texto: string, px: number) => number): Rotulo[];

// escena.ts
export function prepararEscena(ind: Indice, orden: Orden, e: EstadoMapa): Escena;

// pintar.ts
export function pintar(svg: SVGSVGElement, escena: Escena, rotulos: Rotulo[], c: Camara): void;
```

`Escena` son datos sueltos (`{sitios, flechas, rutas, piezas: [{id, alto, color, opacidad, fantasma, seleccionado, texto, marca, numero}]}`), sin clases.

## 4. Figuras y colocación

- **Un solo plano.** El suelo de todas las carpetas, abiertas o cerradas, está en `z = 0`, y los 0,3 de grosor se pintan **hacia abajo**. Se ve una carpeta apoyada en otra, al cerrar una no salta de altura, y las flechas van siempre por el mismo plano sin escalones. Un edificio mide desde 0 hacia arriba.
- Edificio de 1×1. Carpeta cerrada de 2×2: cabe su rótulo y no se confunde con un edificio (visto en un dibujo de prueba).
- `colocar` es la de `colocar.mjs` sin `ordenar`: capas una tras otra, acercamiento de 24 vueltas y raíces en U. Cuesta 1 ms con todo abierto [M]. Si falta `orden[c]`, lanza un error en lugar de ponerlo todo en una columna.
- **Antes / Después**: ocupa sitio todo lo visible en *cualquiera* de las dos versiones. En «Antes», lo que aún no existía deja su contorno a trazos. En «Ahora», lo borrado deja el hueco vacío y lo cuenta el rótulo de su carpeta (Decisión 31). Solo `visibles` quita huecos.

## 5. Flechas

**Qué flechas** (`flechas.ts`): filtra por `version` y lectura, lleva cada punta a la primera carpeta cerrada de su ruta y junta las iguales. Si hay de los dos sentidos, una sola de tipo `ciclo`. Los pasos no se juntan con las demás ni con su vuelta. `oculta` sale de recorrer el grafo solo por piezas que no están en `visibles`.

**El camino** (`trazar.ts`): la cuadrícula de `colocar.mjs`, con cuatro cambios, todos probados:

| Cambio | Efecto [M] |
|---|---|
| Sombra exacta (la diagonal) en lugar del cuadrado | Ya no hace falta recortar la altura a 1,6 |
| A\* en lugar de Dijkstra | El peor caso baja de 458 a 177 ms; una vista, 5 ms; una pieza, 23 ms |
| El origen no se recorta: el edificio se pinta encima | La flecha sale de detrás del edificio. Antes quedaba despegada |
| La punta se para justo donde el destino deja de taparla | Se ve siempre, pegada a la silueta |

`costes.tapado` (1,6) es lo que cuesta pasar por detrás de un edificio. Con 3 se tapa un tercio menos, pero cruza un 12 % más al abrir carpetas [M]. Se queda en 1,6.

## 6. Pintado, rótulos y botones

Orden de pintado, en grupos `<g>` fijos: carpetas por profundidad → nombres en el suelo → flechas → flechas de `resaltar` → edificios por `x + y` → líneas guía → rótulos y píldoras → botones. Las carpetas no tapan flechas; los edificios sí.

- Se rehace el SVG entero en cada pintado: 2 ms con 202 figuras, 6 con la CPU 4 veces más lenta [M]. Por eso no hace falta comparar lo viejo con lo nuevo.
- **Rótulos**: para cada uno se prueban posiciones de cerca a lejos. Prohibido pisar otro rótulo, una píldora, un botón o la punta de una flecha numerada; pisar una flecha o un tejado, penaliza. Orden: pasos, seleccionado, marcas, carpetas, resto. Un paso y el seleccionado nunca se pierden. De lo demás, el que no cabe sale al pasar.
- Con más de 40, solo carpetas y los de prioridad alta (`ajustes.rotulos.maximo`).
- El borde del rótulo lleva el estado con trazo distinto: nuevo continuo grueso, cambiado continuo fino, receta a puntos, borrado a trazos, igual sin borde.
- **Botones**: (−) o (+) siempre, en la esquina cercana. (◎) y (✕) solo al pasar o con el foco. Si dos (−) se pisan, el de la carpeta de dentro se corre por su borde izquierdo.

## 7. Cámara, animación y entrada

- La cámara es lo único que el visualizador cambia sin avisar: no afecta a qué se ve, solo desde dónde. Arrastrar desplaza y la rueda acerca hacia el cursor (de 8 a 110). Lo que mueve la persona se respeta hasta que cambie la colocación o se llame a `encuadrar()`.
- Arrastrar solo cambia el `transform` del grupo. Con la rueda se recolocan los rótulos, una vez por fotograma.
- **Animación** de 250 ms, interpolando sitios y cámara con `k²(3 − 2k)`. Las flechas y los rótulos se quitan al empezar y aparecen al acabar, porque sus caminos solo valen en la posición final. Con `prefers-reduced-motion`, sin animación. Un `mostrar` a mitad parte de donde se esté.
- **Ratón**: una sola escucha en el `<svg>`, con `data-id` y `data-accion`. Se compara el `id` al pulsar y al soltar, no el elemento, porque se rehace. `pasar` solo avisa si cambia el `id`.
- **Teclado**: cada figura es un `<g role="button">` con su `aria-label` («municipio-listado, nuevo, 87 líneas más»). Un solo elemento con `tabindex="0"`: Tab entra al mapa, las flechas van a la figura más cercana en esa dirección, Intro pulsa, `+` y `−` abren y cierran, `c` centra y `x` esconde. Tras repintar se devuelve el foco por `id`.
- Un `ResizeObserver` vuelve a encajar cuando cambia el tamaño del contenedor.

## 8. La API

```ts
export function crearVisualizador(contenedor: Element): Visualizador;

export interface Visualizador {
  cargar(grafo: Grafo, orden?: Orden): void;      // sin orden, lo calcula; el parámetro es para los tests
  mostrar(estado: EstadoMapa): void;              // siempre completo
  resaltar(r: Resaltado | null): void;            // efímero: ni recoloca, ni anima, ni mueve la cámara
  encuadrar(): void;                              // vuelve al encuadre del estado
  alAvisar(f: (aviso: Aviso) => void): void;
  destruir(): void;
}

export type Orden = Record<string, string[][]>;   // "" es la raíz; capas de izquierda a derecha

export interface PeticionFlechas {
  lectura: 'dependencia' | 'ejecucion';
  grupos: { de: string[] | null; a: string[] | null }[];   // se pinta la que cumpla alguno
}

export interface EstadoMapa {
  version: 'antes' | 'ahora';
  abiertas: string[];
  visibles: string[] | null;
  apagados: string[];
  seleccionado: string | null;
  flechas: PeticionFlechas | null;
  extra: { de: string; a: string; papel: 'acompaña' | 'comparar' }[];
  pasos: { de: string | null; a: string; vuelta?: boolean }[];
  pasoActual: number | null;
  rotulos: Record<string, string>;
  marcas: Record<string, string>;
  encuadre: 'todo' | string[];
}

export interface Resaltado { nodos: string[]; flechas: PeticionFlechas | null }

export type Aviso =
  | { accion: 'pulsar' | 'abrir' | 'cerrar' | 'centrar' | 'esconder'; id: string }
  | { accion: 'pasar'; id: string | null }
  | { accion: 'pulsar-flecha'; de: string; a: string }
  | { accion: 'pulsar-paso'; paso: number };
```

Cambios respecto al diseño, y por qué:

| Cambio | Motivo |
|---|---|
| `calcularOrden` síncrona y dentro de `cargar` | 15 ms. La app no maneja `Orden` ni enseña «Calculando…» |
| `flechas.grupos` | «Las que lo tocan» no se podía pedir |
| `resaltar()` | Pasar el ratón no puede recolocar, y no va en la URL |
| `encuadrar()` | Volver tras arrastrar: el estado no ha cambiado, y `mostrar` no movería nada |
| `Aviso` por variantes y `paso` como número | El compilador obliga a mirar lo que trae cada uno |

**Cambios en el JSON del grafo: ninguno obligatorio.** El orden no se guarda. Hay que dejar escritas dos cosas: `"igual"` y `"borrado"` son ids de estado fijos (los usa el contador de una carpeta cerrada), y el visualizador distingue las clases `http` y `abre`; las demás las trata como `usa`.

## 9. Compilar, dependencias y pruebas

- **Dependencias de desarrollo**: `typescript` (`tsc --noEmit`), `esbuild` y `playwright-core`. **De ejecución, ninguna.** El visualizador no se compila aparte: lo empaqueta la app en `plantilla.html`.
- Los tests van con `node --test`, que ejecuta `.ts` directamente en Node 24 si el `package.json` lleva `"type": "module"` [M]. Ni Vitest ni jsdom. Condición: imports con `.ts` y nada de `enum`.

| Qué | Cómo | Receta |
|---|---|---|
| `orden` | Mismo resultado barajando la entrada; un ciclo; capas del back en su orden | `test-offline-fast` |
| `flechas` | Casos pequeños a mano: junta, ciclo, trazos, lecturas que no se mezclan, `grupos` | `test-offline-fast` |
| `colocar`, `trazar`, `isometria` | Nada se solapa, ninguna flecha pisa un edificio, la punta nunca queda tapada | `test-offline-fast` |
| `rotulos` | Ninguno pisa un número ni la punta de un paso | `test-offline-fast` |
| Medidas | `medir.ts` sobre 215 situaciones, con topes | `test-offline-fast` |
| `pintar`, `visualizador` | Playwright con `test/pagina.html` por `file://`: avisos, teclado, sin errores, `pasar` no mueve nada | `test-offline-slow` |

**`medir.ts`** sustituye a `medir.mjs`, y usa las mismas funciones que la página:

```ts
export interface Medidas {
  cruces: number; sobreEdificios: number; largo: number;
  tapado: number;             // largo de flecha detrás de un edificio
  tejadosTapados: number;     // a más de la mitad
  rotulosPerdidos: number; rotulosTapados: number; lineasGuia: number;
}
export function medir(escena: Escena, rotulos: Rotulo[]): Medidas;
export function parejasQueCambian(a: Sitios, b: Sitios, ind: Indice): number;
```

Las situaciones son las 13 vistas, las 46 carpetas y las 156 piezas, más los tres casos del diseño. `node test/medir.ts` imprime la tabla, para comparar antes y después de tocar un ajuste. El test falla si `sobreEdificios` o `rotulosTapados` no son 0, si alguna pareja cambia en horizontal o si cruces o largo pasan de su tope (lo medido más un 10 %).

`test/rama.json` es el árbol sin código: 65 KB, 5 con gzip [M]. Para no nombrar el proyecto de prueba, los `id` se cambian por otros del mismo largo.

## 10. Dónde se toca cada cosa

| La persona pide… | Se toca |
|---|---|
| Altura, lado del edificio, grosor, tamaño de una cerrada | `ajustes.ts` → `figuras` |
| Colores de carpetas y flechas | `ajustes.ts` → `colores`. Los de los estados, en `estados` del JSON |
| Más o menos hueco | `ajustes.ts` → `huecos` (por profundidad) |
| Que las flechas giren, crucen o se tapen menos | `ajustes.ts` → `costes`, y `node test/medir.ts` |
| Columnas más largas, o pesos de las relaciones | `ajustes.ts` → `orden` |
| Qué rótulos salen y cuántos | `prioridad()` en `rotulos.ts` y `ajustes.rotulos` |
| El texto de una carpeta cerrada | `textoDe()` en `escena.ts` |
| Otra figura | `pintar.ts`, una función por figura; si tapa distinto, `tapa()` |
| Otro algoritmo de orden | `capas()` en `orden.ts` |

```ts
// ajustes.ts (extracto)
export const ajustes = {
  figuras: { lado: 1, carpeta: 0.3, cerrada: 2, base: 0.9, porLineas: 0.5 },
  huecos:  { x: [2.2, 1.7, 1.5, 1.2, 1, 1], y: [2.8, 1.1, .8, .7, .7, .7], lado: .45, arriba: .35, rotulo: .85 },
  costes:  { celda: .2, girar: .9, cruzar: 1.6, encima: 1.2, tapado: 1.6, pisar: 6 },
  orden:   { columna: 4, pesoTipo: 0.1, pesoAbre: 2, pasadas: 24 },
  rotulos: { alto: 22, letra: 13, maximo: 40 },
  animacion: 250,
};
```

## 11. Riesgos y lo que no se ha comprobado

- **Una sola rama medida.** Lo primero, con otro proyecto, es pasar `medir.ts`.
- Las medidas son de un prototipo en JavaScript de esta propuesta, no del código final. El ancho de los rótulos era aproximado (7,4 px por letra): con las letras de verdad cambiarán algo.
- No se han probado los botones, el teclado, la animación ni las píldoras de las flechas.
- Se tomó `flujo: "no"` como «el destino es un modelo», porque los datos viejos no traen `flujo`. Con el escáner nuevo los pesos pueden variar.
- Abrir una carpeta con muchas relaciones llega a 177 ms de trazado. Si molesta, se sube `costes.celda`, a cambio de flechas menos finas.
