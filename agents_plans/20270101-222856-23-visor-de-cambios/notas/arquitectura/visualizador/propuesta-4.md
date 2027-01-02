# Propuesta 4: arquitectura del visualizador

**(medido)** = ejecutado el 2-1-2027 con los datos de la rama 23 sacados de `prototipo.html` (156 piezas, 46 carpetas, 399 relaciones), las figuras nuevas y, donde se dice, Chromium con `file://`. **(supuesto)** = sin comprobar. El código de las pruebas era temporal y se ha borrado; aquí queda lo que hace falta para rehacerlo.

## 1. Lo que se decide, en corto

1. **El orden lo calcula la página, con un Sugiyama propio en TypeScript de unas 100 líneas, sin ELK.** 5 ms en el navegador y menos de 10 KB minificado, colocación y trazado incluidos **(medido)**. Ni Python ni el JSON saben nada de la colocación.
2. **Se quita el repaso `afina`**: costaba 2 s y no mejora lo que se ve (apartado 3).
3. **Las posiciones no dependen de las flechas pintadas**, sino de todas las relaciones del grafo. En `colocar.mjs` dependían: pasar el ratón habría movido el mapa.
4. **Todo es puro hasta el texto del SVG.** Solo un fichero toca el DOM, y repinta entero con `innerHTML`: 1 ms en una vista y 3,4 ms con las 202 cosas abiertas **(medido)**. No hacen falta diferencias ni nodos persistentes.
5. **Las flechas se pintan en el suelo, debajo de los edificios, y otra vez encima al 35 %.** Se entiende la profundidad y ninguna se pierde. Probado en captura.

## 2. Módulos y flujo

En `human-code/lib/visualizador/`. Ocho ficheros, todos puros salvo el último:

| Fichero | Responsabilidad | Depende de |
|---|---|---|
| `ajustes.ts` | **Todos los números y colores que se tocan**. Sin lógica, salvo `alturaDe` | nada |
| `arbol.ts` | Índice del grafo: padre, hijos, ruta, hojas de una carpeta | `grafo/` |
| `orden.ts` | Las capas de cada carpeta. Una vez por grafo | arbol, ajustes |
| `colocar.ts` | Rectángulo de cada nodo visible | arbol, orden, ajustes |
| `flechas.ts` | Qué flechas van: lectura, grupos, juntar, ciclos, a trazos | arbol |
| `trazar.ts` | Por dónde va cada flecha; `tapado()` | ajustes |
| `dibujar.ts` | Proyección, cámara, figuras, rótulos: devuelve el SVG como texto | ajustes, colocar, trazar |
| `visualizador.ts` | **El único con DOM**: caché, animación, ratón, teclado, avisos | todos |

Si `dibujar.ts` pasa de unas 300 líneas, se saca `rotulos.ts`, que ya es una función aparte. Además, `medir.ts` (solo desarrollo) y los `*.test.ts`.

```
cargar(grafo) ─> crearArbol ─> calcularOrden            (una vez)

mostrar(estado)
  ├─ ¿version, abiertas o visibles distintos? ─> colocar ─> Posiciones
  ├─ ¿lo anterior, o flechas/extra/pasos?      ─> elegirFlechas ─> trazar ─> Trazadas
  ├─ ¿lo primero, encuadre o tamaño?           ─> encajar ─> Camara
  └─ siempre                                    ─> dibujar ─> texto ─> svg.innerHTML
```

Cada paso guarda su última entrada y salida. La comparación se hace por **contenido** (una clave de texto con las listas ordenadas), para que la app pueda mandar un estado recién hecho cada vez. Si solo cambian `seleccionado`, `apagados`, `pasoActual` o las flechas, no se recoloca, no se anima y no se mueve la cámara.

### Firmas

```ts
// arbol.ts
export interface Arbol {
  nodo(id: string): Nodo;
  hijos(id: string | null): readonly string[];  // ordenados por id
  ruta(id: string): readonly string[];          // de la raíz al propio nodo
  piezas(id: string): readonly string[];        // las hojas de dentro; la propia, si es una
  relaciones: readonly Relacion[];
}
export function crearArbol(grafo: Grafo): Arbol;

// orden.ts
export type Orden = ReadonlyMap<string | null, readonly (readonly string[])[]>; // null: las raíces
export function calcularOrden(arbol: Arbol): Orden;                             // síncrona

// colocar.ts   (x crece hacia abajo a la derecha; y, hacia abajo a la izquierda)
export interface Caja { x: number; y: number; w: number; h: number;
                        figura: 'pieza' | 'abierta' | 'cerrada' }
export type Posiciones = ReadonlyMap<string, Caja>;
export function colocar(arbol: Arbol, orden: Orden,
  que: { abiertas: ReadonlySet<string>; visibles: ReadonlySet<string> | null }): Posiciones;

// flechas.ts
export interface Flecha {
  de: string; a: string;             // ya subidas a lo que se ve
  clase: 'normal' | 'http' | 'ciclo' | 'paso' | 'vuelta' | 'acompaña' | 'comparar';
  cuantas: number; indirecta: boolean; pasos: number[]; texto?: string;
}
export function elegirFlechas(arbol: Arbol, estado: EstadoMapa): Flecha[];

// trazar.ts
export type Punto = readonly [number, number];
export interface Trazada { flecha: Flecha; puntos: readonly Punto[] }
export function trazar(arbol: Arbol, pos: Posiciones, flechas: readonly Flecha[]): Trazada[];
export function tapado(x: number, y: number, edificio: Caja, altura: number): boolean;

// dibujar.ts
export interface Camara { s: number; x: number; y: number }
export interface Escena { arbol: Arbol; estados: readonly Estado[]; estado: EstadoMapa;
  pos: Posiciones; trazadas: readonly Trazada[]; camara: Camara; ancho: number; alto: number;
  encima: string | null; foco: string | null; rotulos: readonly Rotulo[] }
export interface Rotulo { id: string; texto: string; numeros: string; marca: string; prioridad: number;
  ancho: number; dx: number; dy: number }        // dx, dy: separación de su ancla
export type MedirTexto = (texto: string, px: number) => number;
export function encajar(arbol: Arbol, pos: Posiciones, ids: 'todo' | readonly string[], ancho: number, alto: number): Camara;
export function ponerRotulos(e: Omit<Escena, 'rotulos'>, medir: MedirTexto): { puestos: Rotulo[]; perdidos: string[] };
export function dibujar(e: Escena): string;      // escapa todo texto que venga del grafo
```

`MedirTexto` es lo único que el código puro necesita del navegador: dentro es `canvas.measureText`; en los tests, `t.length * 7.4`.

## 3. Dónde se calcula el orden

| Opción | Peso en el HTML | Tiempo | Cruces, suma de 8 casos | Veredicto |
|---|---|---|---|---|
| ELK en la página, con `afina` | 1.507 KB (456 KB gzip) | 90 ms de carga + 2.250 ms | 54 | Descartada |
| ELK en la página, sin `afina` | igual | 90 + 620 ms | 69 | Descartada |
| Sugiyama propio, con `afina` | < 10 KB | 2.070 ms en Node | 56 | Descartada |
| **Sugiyama propio, sin `afina`** | **9,4 KB (4,7 gzip), con colocar y trazar** | **5 ms** | **54 (58 con los pesos del diseño)** | **Elegida** |

Todo **(medido)**: pesos con elkjs 0.12.2 y `esbuild --minify`; tiempos de ELK y del propio sin `afina`, en Chromium; las cuatro filas, con el mismo trazado y todavía tirando de las flechas pintadas (apartado 4). El paquete suelto `elk.bundled.js` pesa 1.649 KB, 479 KB gzip.

- **¿Es casualidad de esta rama?** En 30 grafos hechos quitando al azar el 35 % de las piezas: 789 cruces el propio y 805 ELK; gana en 16, pierde en 12 y empata en 2. Las flechas salen un 6 % más largas **(medido)**. Tiene sentido: cada carpeta es un grafo de pocos nodos.
- **Determinista**: barajando nodos y relaciones sale el mismo orden 50 de 50 veces **(medido)**, porque lo primero es ordenar por `id`. No hay azar ni semilla.
- **`file://`**: es síncrono y dura menos que un fotograma. No hay Worker, ni «Calculando…», ni promesa.
- **Por qué no en Python**: también sería rápido y tampoco necesitaría nada más, pero metería en `grafo.json` un dato que solo entiende el visualizador, y tocar la colocación obligaría a volver a escanear. Y con ELK fuera desaparece el motivo para sacarlo de la página.
- **Licencia**: elkjs es EPL-2.0 o GPL-3; no llevarla dentro del HTML ahorra la pregunta.

### El algoritmo (por carpeta)

1. Cada relación se sube a los dos hermanos donde se separan las rutas de sus puntas y se apunta en su carpeta, en sentido de **ejecución** (`inverso`, al revés). Peso 1; con `flujo: "no"`, 0,1. Cuentan las relaciones de las dos versiones.
2. Ciclos: secuencia voraz de Eades con pesos (fuentes al principio, sumideros al final, y si no, quien más saldo tenga). Así manda el sentido con más relaciones.
3. Capas por el camino más largo, y después cada nodo se mueve a la capa válida donde sus flechas pesan menos, hasta que nada cambia.
4. Ocho pasadas de baricentro. En empate, gana el `id`.
5. Los que no tienen relaciones, en una capa al final. Una capa de más de 4 se parte.

Sale lo que pide el diseño: en `back/territorio`, controller → usecase → domain → persistence **(medido)**.

**Pesos**: los de `medir.mjs` (implementa 3, abre 2, mappers 0,1) no aportan. Con «solo `flujo: no` pesa 0,1» hay 56 cruces con `afina`, los mismos. El prototipo no guarda `flujo`, así que se ha aproximado con «el destino es un modelo»: hay que repetirlo con el ejemplo de verdad **(supuesto)**.

## 4. Colocación

Es `colocar` de la referencia (columnas, regresión monótona y U), con cinco cambios:

1. **Tira con todas las relaciones entre lo visible, no con las flechas.** Parejas que cambian de lado, entre los 8 casos: **0 de 351**, frente a 6 con las flechas y 15 con `orden.json` y el código viejo **(medido)**. El precio, más cruces: 71 frente a 58. Se paga: la decisión 18 manda.
2. **Lo que no tiene relaciones se centra a la altura media de sus hermanos.** Antes `BancoApplication` y `application.properties` se quedaban lejos y `back` salía medio vacío; el mapa inicial pasa de 27,7 a 34,3 px por unidad en 1012×810 **(medido)**.
3. Edificio de 1×1; carpeta cerrada de 2×2 (las pruebas, con 1,9).
4. **El suelo es plano.** Toda superficie tiene la tapa en `z = 0` y el canto de 0,3 cuelga hacia abajo. En isométrico no se distingue de apoyar una carpeta sobre otra (subir 0,3 es lo mismo que correrse 0,3 en diagonal), las flechas no dan saltos en los bordes y la altura de un fichero se mide sola desde su carpeta.
5. Una carpeta sin orden es un error con su nombre, no una columna callada.

**Huecos**: con los de la referencia (`HUECO`) ningún edificio tapa más de media azotea de otro en ninguno de los casos, ni siquiera `V4__territorio` con 2,86 **(medido: 0 con 3 o más de 5 puntos tapados)**. No se cambian.

**Antes / Después**: se coloca con lo visible de las **dos** versiones. En «Antes», lo que aún no existía es un contorno a trazos en el suelo. En «Ahora», lo borrado deja el hueco sin dibujo y lo cuenta su carpeta. `colocar` no recibe la versión: así no puede mover nada por ella.

Tiempo: 1,2 ms; 4,3 con todo abierto **(medido)**. Las carpetas abiertas sin nada visible no se colocan.

## 5. Flechas

### Elegir

Filtrar por lectura y por grupos → subir cada punta a lo más concreto que se vea → juntar por pareja → si hay en los dos sentidos, `ciclo`. Los pasos no se juntan con las demás, y dos pasos con las mismas puntas comparten flecha («3–8»).

`indirecta` (a trazos): desde cada pieza visible se recorre hacia delante solo por piezas escondidas hasta dar con otra visible. Se omite si ya hay una directa.

### Trazar

La cuadrícula de la referencia (celda 0,2; coste por girar, cruzar, ir encima y pisar), con esto distinto:

- **Sombra de verdad.** Un punto del suelo queda tapado si avanzando en `(t, t, t)` se entra en el edificio:
  `max(b.x − x, b.y − y, 0) < min(b.x + b.w − x, b.y + b.h − y, altura)`.
  Sustituye a la caja recortada a 1,6. La misma función la usan el coste, el recorte de la punta y la medida.
- **A\* con un montón de arrays tipados** en lugar de Dijkstra con arrays pequeños: mismos caminos, entre 4 y 6 veces más rápido (una ejecución de cada).

  | | Dijkstra | A* |
  |---|---|---|
  | Todo cerrado, 33 flechas | 175 ms | 47 ms |
  | Vista del paginado, 10 | 55 ms | 13 ms |
  | Una pieza con 16, todo abierto | 654 ms | 102 ms |

- **La punta se corta donde deja de estar tapada por su propio edificio**, medio lado como mucho, no según la altura: con el corte antiguo las flechas flotaban lejos del edificio (visto en captura y corregido).
- Coste de la sombra, 1,6. Con 0, el largo tapado sube de 25 a 168 (suma de porcentajes); con 3 solo baja a 20 y los cruces pasan de 58 a 66 **(medido)**.

Al pasar el ratón se espera 60 ms antes de avisar, para no trazar lo que solo se cruza.

## 6. Dibujo

Orden de pintado, de abajo arriba:

1. Superficies por profundidad: cantos, tapa y nombre en el suelo. Las cerradas, igual, más claras.
2. Contornos a trazos de «Antes».
3. Flechas, al 100 %: comparar, acompañan, normales, pasos, paso actual.
4. Edificios por `x + y`.
5. Las mismas flechas al 35 %, con `pointer-events: none`.
6. Píldoras con el número de relaciones; líneas guía; rótulos; botones; foco del teclado.

Cada flecha lleva además un trazo invisible de 12 px para poder pulsarla. Lo que se pulsa lleva `data-id`, `data-flecha` o `data-boton`; un solo manejador usa `closest`.

**Rótulos.** Por prioridad (pasos, seleccionado, marcas, carpetas, lo demás) se prueban sitios de cerca a lejos. Obstáculos: rótulos ya puestos y puntas de los pasos. Como los pasos van primero y cada número está **dentro** de su rótulo, nadie puede tapar un número. Pasos y seleccionado buscan hasta 170 px y, si ni así caben, se ponen igualmente sin pisar otro número; los demás, 70 px y se pierden. Más de 40: solo carpetas y prioritarios.

| Zona | Caso | Rótulos | Perdidos | Con línea guía | Pasos perdidos |
|---|---|---|---|---|---|
| 1012×810 | Al abrir | 17 | 0 | 2 | |
| 1012×810 | Paginado | 11 | 0 | 1 | 0 |
| 1012×810 | `api` centrada | 22 | 0 | 6 | |
| 692×710 (pantalla de 1280×800) | Al abrir | 17 | 1 | 12 | |
| 692×710 | Paginado | 11 | 0 | 6 | 0 |
| cualquiera | Todo abierto | 202 | más de la mitad | | |

**(medido)** con ancho de letra estimado; las filas de 692 son de antes del cambio 2 del apartado 4. Ponerlos cuesta de 1 a 3 ms.

**Cámara.** `encajar` mete el `encuadre` en el contenedor, con `s` máximo 46. El visualizador no sabe de paneles: la app le da el hueco libre, y un `ResizeObserver` vuelve a encajar. Arrastrar desplaza y la rueda acerca hacia el cursor (8 a 110). Lo que la persona ha movido se respeta hasta que cambien las posiciones o el `encuadre`. La cámara manual no va en el estado: no cambia qué se ve.

**Animación.** 250 ms con `k²(3 − 2k)` entre las cajas y cámaras de antes y de ahora; lo nuevo crece desde el centro de su carpeta. Mientras dura, las flechas no se pintan y los rótulos conservan el `dx, dy` del final: no bailan ni se recalculan. Con `prefers-reduced-motion`, sin animación. Un `mostrar` a medias arranca desde lo que se ve.

**Teclado.** Como se repinta entero, el foco es del `<svg>` (`tabindex=0`, `role="application"`, `aria-activedescendant`) y el nodo enfocado, una variable interna. Tab entra y sale. Flechas: al vecino más cercano en esa dirección de la pantalla. Intro o espacio: pulsar. `+` / `−`: abrir y cerrar. `c`: centrar. `Supr`: esconder. Enfocar avisa `pasar`, así que salen sus flechas. Escape no se toca: es de la app.

## 7. API

```ts
export function crearVisualizador(contenedor: Element, avisar: (aviso: Aviso) => void): Visualizador;

export interface Visualizador {
  cargar(grafo: Grafo): void;             // calcula el orden; no pinta
  mostrar(estado: EstadoMapa): void;      // siempre completo; síncrono
  destruir(): void;
}

export interface EstadoMapa {
  version: 'antes' | 'ahora';
  abiertas: readonly string[];
  visibles: readonly string[] | null;     // piezas; null, todas
  apagados: readonly string[];
  seleccionado: string | null;
  resaltados: readonly string[];          // contorno: al pasar por una zona de la captura
  flechas: {
    lectura: 'dependencia' | 'ejecucion';
    grupos: readonly { de: readonly string[] | null; a: readonly string[] | null; enCarpeta?: boolean }[];
  } | null;
  extra: readonly { de: string; a: string; papel: 'acompaña' | 'comparar' }[];
  pasos: readonly { de: string | null; a: string; vuelta?: boolean }[];
  pasoActual: number | null;              // desde 0; el rótulo enseña +1
  rotulos: Readonly<Record<string, string>>;
  marcas: Readonly<Record<string, string>>;
  encuadre: 'todo' | readonly string[];
}

export type Aviso =
  | { accion: 'pulsar'; id: string | null }                            // null: el fondo
  | { accion: 'pasar'; id: string | null }
  | { accion: 'abrir' | 'cerrar' | 'centrar' | 'esconder'; id: string }
  | { accion: 'pulsar-flecha'; de: string; a: string }
  | { accion: 'pulsar-paso'; paso: number };
```

Cambios respecto al diseño, con su motivo:

| Cambio | Motivo |
|---|---|
| `calcularOrden` y `Orden` salen de la API | Son 5 ms: es asunto interno de `cargar`. `Orden` sigue siendo un tipo de `orden.ts` |
| `alAvisar` pasa a ser un argumento | Solo hay un oyente y siempre hace falta |
| `Aviso` es una unión y el paso es un número | El compilador comprueba cada caso; nada de números como texto |
| `flechas.grupos` | «Sale de X **o** llega a X» no se podía decir |
| `grupos[].enCarpeta` | La flecha acaba en el borde de la carpeta nombrada aunque esté abierta. Con `api` centrada: de 22 flechas y 42 cruces a **9 flechas y 0 cruces (medido)** |
| `resaltados` | La captura enciende una pieza sin seleccionarla |
| `pulsar` con `null` | Pulsar el fondo quita la selección |

Un `id` que no existe lanza un error que lo nombra; `mostrar` antes de `cargar`, también.

**Cambios al JSON del grafo: ninguno obligatorio.** No lleva orden ni posiciones. Se necesita que se cumpla lo que ya dice: `flujo` en todas las relaciones, extremos que sean piezas y `en` en nodos y relaciones. El orden de `nodos` no importa.

## 8. Compilar y dependencias

- En el HTML: **ninguna dependencia**. En desarrollo: `typescript` (comprueba) y `esbuild` (junta), más Playwright para las pruebas en navegador.
- El visualizador no se compila por separado: la app importa `visualizador.ts` y esbuild lo mete en `plantilla.html`. Un solo `package.json` en `human-code/lib/`, no uno por pieza.
- Los imports llevan `.ts` y `erasableSyntaxOnly`: Node 24 ejecuta los tests sin compilar (`node --test`, **probado**; hace falta `"type": "module"`). Esto solo obliga a quien desarrolla.

## 9. Pruebas y medidas

| Qué | Cómo |
|---|---|
| `orden` | Grafo de juguete con las cuatro capas; un ciclo; barajar la entrada 20 veces; capa de 9 partida; una relación `inverso` |
| `colocar` | Ninguna caja se solapa; los hijos caben en su carpeta; ninguna pareja cambia de lado entre estados; mismas posiciones en `antes` y `ahora` |
| `flechas` | Las dos lecturas de `ComprobadorUsuario`; cerrar junta y suma; ciclo; a trazos; `grupos` y `enCarpeta` |
| `trazar` | Ninguna pisa un edificio ajeno; `tapado` con casos a mano; A* da el mismo coste que con heurística 0 |
| `dibujar` | `V4__territorio` mide 2,86 y un fichero igual, 0,9; ningún rótulo pisa otro; «45 de 45»; un nombre con `<` sale escapado |
| `visualizador` | Playwright con `file://`: (+)/(−), pasar sin que se mueva nada, arrastrar, rueda, teclado, consola limpia |

Todo menos la última fila va con `node --test` en `test-offline-fast`; la última, en `test-offline-slow`.

**`medir.ts`** recorre los casos (cerrado, las 4 vistas de arquitectura, `api` suelta y junta, una pieza muy usada con todo abierto), imprime la tabla y, con `--svg <carpeta>`, deja el dibujo de cada uno: se ve el resultado sin abrir la app. Mide:

- **Cruces**: pares de tramos que se cortan. **Sobre edificios**: tramos dentro de la base de otro.
- **Largo**, en unidades, y **% tapado**: puntos cada 0,05 con `tapado()`. **Puntas tapadas**, aparte.
- **Cambian de lado**: hermanos que invierten su orden en x o en y entre dos casos cualesquiera.
- **Rótulos**: perdidos, con guía y, recalculado desde las cajas finales, números pisados.

Un test guarda topes que no se pueden empeorar: 0 cambios de lado, 0 sobre edificios, 0 cruces en las vistas y 0 números pisados. Cruces y largo del mapa cerrado solo se informan: atarlos haría fallar cualquier ajuste legítimo.

### Cómo queda frente a la referencia

Figuras nuevas en las dos; cruces / sobre edificios / largo **(medido)**:

| Caso | `orden.json` y trazado viejo | Propuesta |
|---|---|---|
| Cerrado, las 33 flechas | 19 / 0 / 219 | 17 / 0 / 193 |
| Paginado | 0 / 0 / 44 | 0 / 0 / 70 |
| `api`, flechas a cada pieza | 28 / 0 / 198 | **42** / 0 / 220 |
| `api`, `enCarpeta` | sin medir | 0 / 0 / 43 |
| Otras 3 vistas y la pieza suelta | 12 / 0 / 442 | 12 / 0 / 558 |
| Cambian de lado (8 casos) | 15 de 351 | **0 de 351** |

Lo peor: flechas más largas en las vistas y `api` con sus flechas sueltas. Es el precio de que nada se mueva. Si molesta, se prueba primero a subir en `colocar` el peso de las relaciones entre piezas visibles en la vista.

## 10. Dónde se toca cada cosa

Lo que se pedirá casi seguro está en `ajustes.ts`:

```ts
export const PIEZA = { lado: 1, base: 0.9, porLineas: 0.5 };
export const alturaDe = (lineas: number): number => PIEZA.base + PIEZA.porLineas * Math.log10(1 + lineas);
export const CARPETA = { alto: 0.3, cerrada: 2, borde: 0.45, arriba: 0.35, nombre: 0.85 };
export const HUECO = { x: [2.2, 1.7, 1.5, 1.2, 1, 1], y: [2.8, 1.1, 0.8, 0.7, 0.7, 0.7] }; // por profundidad
export const ORDEN = { maxPorColumna: 4, pesoSinFlujo: 0.1 };
export const TRAZADO = { celda: 0.2, girar: 0.9, cruzar: 1.6, encima: 1.2, pisar: 6, sombra: 1.6 };
export const ROTULOS = { maximo: 40, lejos: 70, lejosPrioritario: 170 };
export const COLOR = { suelo: ['#1d3247', '#234059', '#2b4d6c', '#345b7e', '#3c678e'], cerrada: '#56708a' /* … */ };
export const ANIMACION = 250;
```

| Se pide | Se toca |
|---|---|
| Alturas, huecos, colores de flechas y suelo | `ajustes.ts` |
| Color de un estado | `estados[].color` del JSON (lo pone el escáner) |
| Otra figura | `pintarPieza` o `pintarCarpeta` en `dibujar.ts`; si deja de ser un prisma, también `tapado` |
| Que las flechas eviten más algo | `TRAZADO` y `medir.ts` para ver el efecto |
| Otra forma de trazar | `trazar.ts` entero: recibe cajas y flechas, devuelve puntos |
| Qué rótulos salen y su prioridad | `candidatos()` en `dibujar.ts`, una lista con su prioridad |
| Qué dice una carpeta cerrada | `textoDeCarpeta()` en `dibujar.ts` |
| Otro botón | `BOTONES` en `dibujar.ts` y un caso en `Aviso` |
| Otra disposición de `front` y `back` | El final de `colocar.ts` (la U) |

## 11. Riesgos y lo no comprobado

- La animación, el teclado y el ratón no se han programado: solo el dibujo fijo y los tiempos de repintado.
- «Antes» con piezas borradas no se ha probado: la rama 23 no tiene. Tampoco `indirecta`.
- `flujo: "no"` está aproximado por tipo.
- Una pieza con muchas relaciones y todo abierto tarda de 100 a 220 ms en trazar. Ahí el mapa ya va a 7 px por unidad y no se lee. Si molesta, celda de 0,25 **(supuesto)**.
- Con ramas mucho mayores, el Sugiyama propio solo se ha probado recortando esta, no ampliándola. Cambiarlo por ELK sería tocar solo `orden.ts` (y volver asíncrono `cargar`).
