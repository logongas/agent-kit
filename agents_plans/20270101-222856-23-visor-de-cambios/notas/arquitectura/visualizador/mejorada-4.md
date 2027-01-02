# Propuesta 4, mejorada: arquitectura del visualizador

**(medido)** = ejecutado el 2-1-2027 con un prototipo completo (orden, colocación, flechas, rótulos, dibujo, ratón, teclado, cámara y animación; unas 300 líneas muy apretadas), con los datos de la rama 23 sacados de `prototipo.html` (156 piezas, 46 carpetas, 399 relaciones). Node 24 y Chromium con `file://`. **(supuesto)** = sin comprobar. El prototipo era temporal y se ha borrado; aquí están los algoritmos y los valores para rehacerlo.

## 1. Lo que se decide, en corto

1. **El orden lo calcula la página con un Sugiyama propio, sin ELK**, dentro de `cargar`: 2 ms. Ni Python ni el JSON saben de colocación.
2. **El orden da columna y fila.** Los de una fila comparten centro y las filas nunca se adelantan. Así «nada cambia de lado» se cumple **por construcción**, también en vertical, cosa que ninguna de las seis propuestas garantizaba.
3. **Las posiciones dependen solo de `abiertas` y `visibles`.** Ni las flechas, ni el ratón, ni la versión mueven nada.
4. **Todo es puro hasta el texto del SVG.** Un fichero toca el DOM y repinta entero con `innerHTML`, 1 o 2 ms.
5. **Las flechas van en el suelo, debajo de los edificios, y otra vez encima al 35 %.**
6. **Lo que sale al pasar el ratón nunca mueve lo que ya estaba**: ni cajas, ni cámara, ni rótulos, ni los caminos de la selección.

## 2. Módulos y flujo

En `human-code/lib/visualizador/`. Diez ficheros, todos puros salvo el último:

| Fichero | Responsabilidad | Depende de |
|---|---|---|
| `ajustes.ts` | **Todos los números y colores que se tocan.** Sin lógica, salvo `alturaDe` | nada |
| `arbol.ts` | Índice del grafo. Si `lib/grafo` ya lo trae para la app, se usa ese y este fichero sobra | `grafo/` |
| `orden.ts` | Columna y fila de cada nodo en su carpeta. Una vez por grafo | arbol, ajustes |
| `colocar.ts` | Rectángulo de cada nodo visible | arbol, orden, ajustes |
| `flechas.ts` | Qué flechas van: lectura, grupos, juntar, ciclos, a trazos | arbol |
| `trazar.ts` | Por dónde va cada una; `tapado()` | colocar, ajustes |
| `camara.ts` | Proyección y encuadre | colocar |
| `rotulos.ts` | Números de los pasos, qué rótulos salen y dónde | camara |
| `dibujar.ts` | Figuras, flechas, rótulos, botones y ficha: devuelve el SVG como texto | los anteriores |
| `visualizador.ts` | **El único con DOM**: memoria, animación, ratón, teclado, avisos | todos |

Además, `medir.ts` (solo desarrollo) y los `*.test.ts`. Funciones y un cierre: sin clases, eventos internos ni opciones.

```
cargar(grafo) ─> crearArbol ─> calcularOrden                    (una vez, 7 ms en total)

mostrar(estado)
  ├─ ¿abiertas o visibles distintas?   ─> colocar               (< 1 ms)
  ├─ siempre                            ─> elegirFlechas ─> trazar, o lo guardado con esas cajas
  ├─ ¿cajas, encuadre o tamaño?         ─> cámara                (apartado 6)
  ├─ ¿algo que no sea flechas o resaltado? ─> ponerRotulos        (1 a 6 ms; 11 la primera vez)
  └─ ¿cajas o encuadre? animar : pintar ─> dibujar ─> svg.innerHTML   (1 a 2 ms)
```

Las listas se comparan por **contenido**, ordenadas: la app puede mandar un estado recién hecho cada vez. `version` no está en la clave de colocar ni en la de la cámara.

### Firmas

```ts
// arbol.ts
export interface Arbol {
  nodo(id: string): Nodo; existe(id: string): boolean;
  hijos(id: string | null): readonly string[];   // ordenados por id
  ruta(id: string): readonly string[];           // de la raíz al propio nodo
  piezas(id: string): readonly string[];         // las hojas de dentro; la propia, si es una
  relaciones: readonly Relacion[];               // ordenadas
}
export function crearArbol(grafo: Grafo): Arbol;

// orden.ts       [columna][fila]; null = casilla libre. La clave null son las raíces
export type Orden = ReadonlyMap<string | null, readonly (readonly (string | null)[])[]>;
export function calcularOrden(arbol: Arbol): Orden;                 // síncrona

// colocar.ts     (x crece hacia abajo a la derecha; y, hacia abajo a la izquierda)
export interface Caja { x: number; y: number; w: number; h: number; figura: 'pieza' | 'abierta' | 'cerrada' }
export type Posiciones = ReadonlyMap<string, Caja>;
export function colocar(arbol: Arbol, orden: Orden,
  que: { abiertas: ReadonlySet<string>; visibles: ReadonlySet<string> | null }): Posiciones;

// flechas.ts     lo que se da a la vez va en campos distintos: un paso puede ser también http
export interface Flecha {
  de: string; a: string;                         // ya subidas a lo que se ve
  papel: 'relacion' | 'paso' | 'vuelta' | 'acompaña' | 'comparar';
  cuantas: number; http: number;                 // relaciones juntadas, y peticiones
  ciclo: boolean; indirecta: boolean; apagada: boolean;
  pasos: number[];                               // «3–8» es una flecha con varios
  turno: number;                                 // en qué tanda se traza
}
export function elegirFlechas(arbol: Arbol, estado: EstadoMapa): Flecha[];

// trazar.ts
export type Punto = readonly [number, number];
export function trazar(arbol: Arbol, pos: Posiciones, flechas: readonly Flecha[]): (readonly Punto[] | null)[];
export function tapado(x: number, y: number, edificio: Caja, altura: number): boolean;

// camara.ts
export interface Camara { s: number; x: number; y: number }
export function proyectar(c: Camara, x: number, y: number, z?: number): Punto;
export function encajar(arbol: Arbol, pos: Posiciones, ids: 'todo' | readonly string[], ancho: number, alto: number): Camara;

// rotulos.ts
export type MedirTexto = (texto: string, px: number) => number;     // lo único que se pide al navegador
export interface Rotulo { id: string; texto: string; numeros: string; pasos: number[]; marca: string;
  prioridad: number; ancho: number; dx: number; dy: number }        // dx, dy: separación de su ancla
export function numerosDe(arbol: Arbol, pos: Posiciones, pasos: EstadoMapa['pasos']): Map<string, number[]>;
export function ponerRotulos(arbol: Arbol, pos: Posiciones, c: Camara, estado: EstadoMapa, ancho: number, alto: number,
  puntas: readonly Punto[], botones: readonly Rect[], medir: MedirTexto): { puestos: Rotulo[]; perdidos: string[] };

// dibujar.ts
export interface Escena { arbol: Arbol; estados: readonly Estado[]; estado: EstadoMapa; pos: Posiciones;
  flechas: readonly Flecha[]; caminos: readonly (readonly Punto[] | null)[]; camara: Camara;
  ancho: number; alto: number; encima: string | null; foco: string | null;
  rotulos: readonly Rotulo[]; medir: MedirTexto; quieto: boolean }  // quieto: false mientras se anima
export function dibujar(e: Escena): string;      // escapa todo texto que venga del grafo
```

## 3. Dónde se calcula el orden

| Opción | Peso en el HTML | Tiempo | Veredicto |
|---|---|---|---|
| ELK en la página, con el repaso `afina` | 1.507 KB, 456 con gzip | 90 ms de carga + 2.250 | Descartada |
| ELK, sin `afina` | igual | 90 + 620 ms | Descartada |
| En Python, guardado en los datos | unos KB de JSON | no medido | Descartada |
| **Propio, en la página, sin repaso** | **30 KB y 14 con gzip, el visualizador entero** | **2 ms; 8,5 con 802 nodos** | **Elegida** |

Todo lo que lleva número, **(medido)**. El paquete suelto `elk.bundled.js` pesa 1.649 KB, 479 con gzip.

**Calidad**, con el mismo `colocar` y el mismo trazado; cruces / largo / largo tapado **(medido)**:

| Orden | Cerrado, 32 flechas | Las 5 vistas con pasos | 46 carpetas, una a una | 156 piezas, una a una |
|---|---|---|---|---|
| `orden.json` (ELK con `afina`) | 23 / 220 / 1 | 0 / 188 / 11 | 2 / 1.041 / 20 | 22 / 4.133 / 179 |
| **Propio** | 24 / 223 / 0 | 0 / 198 / 7 | 1 / 1.027 / 15 | 25 / 4.059 / 177 |

Ninguna flecha pisa un edificio ajeno. Es **parecido** a ELK, no mejor: los empates los decide el `id`, y con otros nombres el mapa cerrado da de 24 a 27 cruces (12 intentos).

- **Por qué no Python**: el dibujo entraría en `grafo.json` y tocar la colocación obligaría a volver a escanear. Lo que ahorra son 2 ms.
- **`file://`**: es síncrono. Sin Worker, sin «Calculando…» y sin promesa.
- **Determinista**: barajando nodos y relaciones, idéntico 50 de 50 **(medido)**. Ordena por `id` con `<`, no con `localeCompare`; sin azar y solo con operaciones básicas.
- **Único por rama, con un matiz.** Sale del grafo entero, así que un HTML no cambia nunca. Pero si la rama cambia y se vuelve a generar, el orden puede cambiar: quitando 1 pieza cambia algo en 11 de 30 intentos; con 8, en 29 de 30 **(medido, todo abierto)**. El anexo 2 pide «siempre igual para el mismo grafo», y eso se cumple; aun así, **hay que apuntarlo en `registro.md`**. Si molesta, el escáner guardaría el orden anterior y `calcularOrden` lo recibiría: no cambia ningún módulo más.

### El algoritmo (por carpeta)

1. Cada relación se sube a los dos hermanos donde se separan sus rutas, en sentido de **ejecución**: las `inverso`, dadas la vuelta. Cuentan las de las dos versiones. Peso 1; `abre`, 2; `flujo: "no"`, 0,1. Dar 3 a `implementa` no cambia ni una cifra; `abre` a 2 baja el largo de las vistas de 218 a 198 **(medido)**.
2. Ciclos: secuencia voraz de Eades con pesos. Manda el sentido con más relaciones.
3. Capas por el camino más largo; después, cada nodo va a la capa válida donde menos alarga.
4. Ocho pasadas de baricentro. En empate, el `id`.
5. Una capa de más de 4 se parte; lo que más relaciones manda hacia delante, a la derecha (idea de las propuestas 3 y 6). Los que no tienen relaciones, en una columna al final.
6. **Filas**: tantas como la columna más larga. Ocho pasadas en las que cada columna prueba todas las formas de repartir los suyos sin cambiar su orden (como mucho 6) y se queda con la que menos los separa de sus vecinos.

En la rama 23 sale `controller → usecase → domain → persistence` en `back/territorio` **(medido)**.

**Cuidado al preparar los datos viejos**: en `prototipo.html`, `implementa` va de la interfaz a la clase; en el JSON, al revés y con `inverso`. Se convierte en un solo sitio y un test comprueba esas cuatro capas con el JSON definitivo.

## 4. Colocación

```ts
// dentro de una carpeta: columnas una tras otra y, en vertical, filas con centro común
const fin = columnas.map(() => 0);
let centro = 0;
for (let f = 0; f < filas; f++) {
  columnas.forEach((col, k) => { const n = col[f]; if (n) centro = Math.max(centro, fin[k] + n.h / 2); });
  columnas.forEach((col, k) => { const n = col[f]; if (n) { n.y = centro - n.h / 2; fin[k] = centro + n.h / 2 + hueco; } });
}
```

`centro` nunca baja: si `a` está en una fila anterior a `b`, el centro de `a` no queda por debajo del de `b`. Sustituye a las 24 vueltas de regresión monótona de la referencia, que era la causa de los cambios de lado:

| | Cambian de lado | Cerrado: cruces / largo | 46 carpetas: largo | 156 piezas: largo |
|---|---|---|---|---|
| Acercar a los vecinos, como la referencia | 39 de 85.668, todas en vertical | 24 / 211 | 985 | 3.991 |
| **Filas** | **0 de 85.668** | 24 / 223 | 1.017 | 4.008 |

**(Medido** con 1.000 estados al azar, carpetas abiertas y estados de la leyenda quitados, cada uno contra el siguiente; las dos filas, con `abre` a 1. Las filas dan también 0 de 217.968 en otras 3.000, con `front` o `back` escondidos a veces, y 0 en 736 clics de abrir o cerrar.) El precio es de un 1 a un 6 % más de largo; el mapa cerrado mide lo mismo.

El resto:

- Edificio de 1×1; carpeta cerrada de 2×2.
- **El suelo es plano**: toda superficie tiene la tapa en `z = 0` y el canto de 0,3 cuelga hacia abajo. Se ve elevada, las flechas no dan saltos y la altura de un fichero se mide sola desde su carpeta.
- **Raíces en U**, alineadas por la derecha, que es donde `front` llama a `back`. El espejo sale de la posición en el **orden**, no entre lo visible: esconder `front` no da la vuelta a `back` (0 parejas cambian **(medido)**).
- **`visibles` lleva las piezas de las dos versiones**; el visualizador aplica `version`. Si la app quitara las borradas en «Ahora», el mapa se movería.
- **«Antes»**: lo que no existía deja un contorno a trazos, sin rótulo y sin poder pulsarse. Si falta una carpeta entera, solo el contorno de ella: 2 de 19 figuras al abrir y 12 de 155 con tres niveles abiertos **(medido)**. Dentro de una vista, los pasos conservan rótulo y número, atenuados: los 9 de «Listado por páginas» **(visto)**.
- Una carpeta sin orden es un error con su nombre, no una columna callada.

**Huecos y altura no se tocan.** Con todo abierto, ningún edificio tapa apreciablemente la azotea de otro (1 % la peor). Con 0,8 en lugar de 0,5 por década, los cruces siguen igual y el largo tapado sube un 14 % en las piezas **(medido)**.

## 5. Flechas

### Elegir, en este orden

1. Relaciones de la `version` y la `lectura`.
2. **A trazos**: desde cada pieza visible se sigue solo por escondidas hasta otra visible; se omite si ya hay una directa. Va **antes** de filtrar: si no, al esconder `usecase` y pasar por un controlador no saldría (probado: sale).
3. Las que cumplen algún grupo.
4. Subir cada punta a lo más concreto que se vea. **Excepción: una carpeta nombrada en un grupo es un extremo aunque esté abierta**, y no cuenta lo que pasa dentro de ella. Con `api` centrada, 9 flechas y 0 cruces, en lugar de 22 y 42. Evita además que pasar por `front` abierta trace 155 flechas.
5. Juntar por pareja; en los dos sentidos, `ciclo`.

Los pasos no se juntan con las demás. Si en una vista hay a la vez `pasos` y `flechas`, los pasos se atenúan. Un paso con las dos puntas en la misma carpeta cerrada no lleva flecha, pero **su número no se pierde**: sale de `numerosDe`, no de las flechas. Con `back` cerrado se lee `3–8` **(medido)**.

### Trazar

La cuadrícula de la referencia (celda 0,2; coste por girar, cruzar, ir encima y pisar), con esto distinto:

- **Por tandas**: pasos, `extra` y cada grupo en su orden. La app pone primero la selección y después el ratón, y lo ya trazado no ve lo que viene detrás: 0 de 7.470 caminos de la selección cambian al pasar el ratón **(medido)**. Depende solo del estado, no de lo que hubiera antes.
- **Sombra exacta.** Un punto del suelo queda tapado si avanzando en `(t, t, t)` se entra en el edificio:

  ```ts
  Math.max(b.x - x, b.y - y, 0) < Math.min(b.x + b.w - x, b.y + b.h - y, altura)
  ```
  Una sola función para el coste, el recorte de la punta y la medida. Coste 1,6: con 3, las piezas bajan de 177 a 97 de largo tapado, pero suben de 25 a 39 cruces **(medido)**.
- **A\*** con montón de arrays tipados.
- La punta se corta donde deja de taparla su propio edificio.

Lo trazado se guarda por lista de flechas hasta que cambien las cajas. Al pasar por un nodo **(medido en Node)**:

| Abierto | Cajas | Mediana | 90 % | Peor |
|---|---|---|---|---|
| Al abrir | 19 | 1 ms | 3 | 3 |
| Dos niveles | 83 | 7 | 35 | 91 |
| Tres niveles | 155 | 14 | 70 | 186 |
| Todo | 202 | 12 | 70 | 330 |

Si molesta, `celda` a 0,3 lo deja en la mitad.

## 6. Dibujo

Orden de pintado, de abajo arriba:

1. Superficies por profundidad: cantos, tapa y nombre en el suelo. Contornos de «Antes».
2. Flechas, al 100 %, con un trazo invisible de 12 px para pulsarlas.
3. Edificios por `x + y`: exacto, porque todas las bases son iguales y no se pisan.
4. Las mismas flechas al 35 %, sin eventos.
5. Líneas guía, rótulos, píldoras con el número de relaciones, botones y ficha.

**Rótulos.** Por prioridad: 0 pasos; 1 seleccionado y marcas; 2 carpetas y `comparados`; 3 nuevo, cambiado o borrado; 4 los demás; 5 apagados. Cada uno prueba sitios de cerca a lejos sin pisar rótulos, puntas de pasos ni botones.

- El número va **dentro** del rótulo y los rótulos no se pisan: nadie tapa un número.
- Los pasos buscan en todo el mapa; los de prioridad 1, hasta 170 px; los demás, hasta 70 y se pierden.
- El tope de 40 cuenta solo lo que cae en la ventana, para que acercarse devuelva nombres (idea de la crítica 3), y solo afecta a las prioridades 3 a 5.
- **No reciben las flechas del ratón.** Las píldoras buscan sitio después, a lo largo de su flecha, y si no caben no salen.

Al abrir y las 13 vistas, 233 figuras en total **(medido con la letra de verdad)**:

| Mapa | Perdidos | Con línea guía | Pasos perdidos | Rótulos que se pisan |
|---|---|---|---|---|
| 1012×810 (ventana de 1600×900) | 1 | 66 | 0 de 35 | 0 |
| 692×710 (1280×800) | 12 | 178 | 0 | 0 |
| 624×714 (1280×800 con captura) | 19 | 202 | 0 | 0 |
| 580×330 (al ver código) | 60 | 230 | 0 | 0 |

A 580×330 no hay quien lo lea: para eso está `compacto`, con solo el rótulo del seleccionado y sin botones.

**Ficha.** Lo que está bajo el ratón, con el foco o en `resaltado` enseña una ficha de dos líneas: nombre y «Receta repetida · +54 −0», o «45 de 45 cambiadas» en una carpeta. Da las líneas exactas, dice el estado con palabras y devuelve el nombre de los rótulos perdidos o apagados. Se coloca al final, no mueve nada y evita **todos** los números de paso, incluido el de su propia pieza (el prototipo tapaba ese: visto en captura).

**Botones.** (−) o (+) siempre, en la esquina cercana; (◎) y (✕), al pasar, con el foco o al seleccionar. Si dos se pisan, el de la carpeta de dentro se corre por su borde.

**El color no es la única señal**: el borde del rótulo cambia con el estado (grueso, fino, a puntos, a trazos, sin borde).

**Cámara.** `encajar` mete el `encuadre` en el contenedor, con `s` máximo 46. Si la persona arrastra o usa la rueda (8 a 110), manda la suya hasta que cambie `encuadre` o se llame a `encajar()`. Mientras, al abrir o cerrar una carpeta se conserva la escala y **la esquina del botón pulsado no se mueve de la pantalla** (medido: 0,0 px). Un `ResizeObserver` vuelve a encajar solo si la cámara no es suya.

**Animación.** 250 ms con `k²(3 − 2k)`, cajas y cámara; lo nuevo crece desde el centro de su carpeta. Mientras dura no hay flechas ni ficha, y los rótulos conservan su `dx, dy` final. Unos 17 repintados por cambio; el peor fotograma, 19 ms con 112 cajas **(medido)**. Un `mostrar` a medias sale de lo que se ve. Con `prefers-reduced-motion`, sin animación.

**Ratón.** Dos trampas que hay que evitar, encontradas por la crítica 4:

- **Nada de `click`**: si se repinta con el botón apretado, el navegador no lo manda. Se guarda qué hay debajo en `pointerdown` y se compara en `pointerup`; más de 5 px es arrastrar. Los cuatro ritmos de la crítica funcionan **(medido)**.
- **Para `pasar` se saltan las flechas** con `elementsFromPoint`. Si no, la flecha que sale bajo el ratón lo «saca» de la carpeta y el mapa parpadea. Con el ratón quieto 1,5 s sobre una carpeta con 18 flechas, un solo aviso **(medido)**.

La ficha sale al momento; el aviso `pasar`, a los 60 ms, para no trazar lo que solo se cruza.

**Teclado.** El foco es del `<svg>` (`tabindex=0`, `role="application"`, `aria-activedescendant`), porque los nodos se rehacen. Cada figura lleva `role="button"` y `aria-label`.

| Tecla | Qué hace |
|---|---|
| Tab | Entra y sale del mapa. Cambia el anexo 2: recorrer 156 piezas con Tab atrapa. **Va a `registro.md`** |
| Flechas | Al más cercano en esa dirección de la pantalla; se llega a todos (19 de 19 y 44 de 44 **(medido)**) |
| Intro o espacio | `pulsar` |
| `+` `−` `c` `Supr` | `abrir`, `cerrar`, `centrar`, `esconder` |

Mover el foco avisa `pasar`. Escape y lo demás suben a la app.

## 7. API

```ts
export function crearVisualizador(contenedor: Element, avisar: (aviso: Aviso) => void): Visualizador;

export interface Visualizador {
  cargar(grafo: Grafo): void;             // calcula el orden; no pinta
  mostrar(estado: EstadoMapa): void;      // siempre completo; síncrono
  encajar(): void;                        // olvida la cámara de la persona («Ver todo», buscar otra vez)
  destruir(): void;
}

export interface EstadoMapa {
  version: 'antes' | 'ahora';
  abiertas: readonly string[];
  visibles: readonly string[] | null;     // piezas de las dos versiones; null, todas
  apagados: readonly string[];
  comparados: readonly string[];          // piezas de «Comparar con…»: en gris y con rótulo
  seleccionado: string | null;
  resaltado: string | null;               // la zona de la captura por la que se pasa
  flechas: {
    lectura: 'dependencia' | 'ejecucion';
    grupos: readonly { de: readonly string[] | null; a: readonly string[] | null }[]; // la que cumpla alguno, y en su orden
  } | null;
  extra: readonly { de: string; a: string; papel: 'acompaña' | 'comparar' }[];
  pasos: readonly { de: string | null; a: string; vuelta?: boolean }[];
  pasoActual: number | null;              // desde 0; el rótulo enseña +1
  rotulos: Readonly<Record<string, string>>;
  marcas: Readonly<Record<string, string>>;
  encuadre: 'todo' | readonly string[];
  compacto: boolean;                      // el mapa pequeño de al lado del código
}

export type Aviso =
  | { accion: 'pulsar' | 'pasar'; id: string | null }                  // null: el fondo, o fuera
  | { accion: 'abrir' | 'cerrar' | 'centrar' | 'esconder'; id: string }
  | { accion: 'pulsar-flecha'; de: string; a: string }
  | { accion: 'pulsar-paso'; pasos: readonly number[] };               // varios si dice «3–8»
```

`Orden` sigue existiendo, pero es interno de `orden.ts`. Cambios respecto al anexo 2:

| Cambio | Motivo |
|---|---|
| `calcularOrden` y `Orden` salen de la API | Son 2 ms, asunto interno de `cargar` |
| `alAvisar` pasa a ser un argumento | Hay un solo oyente y siempre hace falta |
| `flechas.grupos` | «Sale de X **o** llega a X» no se podía decir. Una carpeta nombrada es un extremo |
| `comparados` | «Comparar» enciende piezas, no solo flechas; `apagados` les quitaría el nombre |
| `resaltado`, `compacto` | La captura enciende sin seleccionar; el mapa pequeño |
| `encajar()` | Tras arrastrar, mandar el mismo `encuadre` no cambiaba nada |
| `Aviso` es una unión, y `pasos` una lista | Lo comprueba el compilador. Con varios pasos, elige la app: el siguiente al actual dentro del grupo o, si no, el primero |

**Ids que no existen** (un enlace viejo): se ignoran con un `console.warn`; no dejan la página en blanco y el test de consola limpia los descubre. `mostrar` antes de `cargar` sí lanza un error.

**Cambios al JSON del grafo: ninguno.** Hace falta que se cumpla lo que ya dice: `flujo` y `en` en todo, extremos que sean piezas, `detalle` en las `http` (de ahí sale «HTTP 16») y los cinco `id` de estado. El orden de `nodos` no importa.

## 8. Compilar y dependencias

- En el HTML, **ninguna**. En desarrollo: `typescript`, `esbuild` y Playwright, en un solo `package.json` en `human-code/lib/`, con la app.
- No se compila por separado: la app importa `visualizador.ts` y esbuild lo mete en `plantilla.html`.
- Imports con `.ts`, `erasableSyntaxOnly` y `"type": "module"`: Node 24 ejecuta los tests sin compilar (`node --test`). Solo afecta a quien desarrolla.

## 9. Pruebas y medidas

| Qué | Cómo |
|---|---|
| `orden` | Las cuatro capas del back; un ciclo; capa de 9 partida; una `inverso`; barajar la entrada 20 veces |
| `colocar` | Nada se solapa; los hijos caben; **0 parejas cambian de lado en 300 estados al azar con semilla**, con filtros y sin `front` |
| `flechas` | `ComprobadorUsuario` en las dos lecturas; ciclo; a trazos con grupo; carpeta abierta como extremo; paso que además es `http` |
| `trazar` | Ninguna pisa un edificio; `tapado` con casos a mano; **los caminos del grupo 1, iguales con y sin el 2** |
| `rotulos` | `3–8` con `back` cerrado; nadie pisa a nadie; los pasos salen todos a 580×330; cambiar las flechas no mueve rótulos |
| `dibujar` | 2,86 y 0,9 de alto; «45 de 45»; un nombre con `<` sale escapado; «Antes» en una vista conserva sus 9 números |
| `visualizador` | Playwright con `file://`: pulsar con `mouse.down`, espera y `mouse.up` (`locator.click()` no ve el fallo); ratón quieto, un aviso; (+) con cámara propia; arrastrar; teclado; consola limpia |

Todo menos la última fila, en `test-offline-fast` con `node --test`; la última, en `test-offline-slow`. Sin comparar capturas píxel a píxel: fallaría con cada cambio que se pida.

**`medir.ts`** usa las mismas funciones que la página, imprime la tabla y, con `--svg <carpeta>`, deja el dibujo de cada caso: se ve el efecto de un ajuste sin abrir la app. Casos: cerrado, las vistas del grafo, cada carpeta y cada pieza una a una, y todo abierto.

- **Cruces**: pares de tramos que se cortan. **Sobre edificios**: tramos dentro de la base de otro.
- **Largo** y **largo tapado**: puntos cada 0,1 con `tapado()`. **Puntas tapadas**, aparte (16 de 189 en las carpetas).
- **Cambian de lado**: hermanos que invierten su orden, contando x e y por separado.
- **Rótulos**: perdidos, con guía, y pisados, recalculado desde las cajas finales. En Node, con ancho de letra estimado; en Playwright, con el de verdad.

El test solo falla por **reglas**: 0 cambios de lado, 0 sobre edificios, 0 números pisados, 0 pasos perdidos. Cruces y largo se imprimen y se comparan a ojo: con topes, agrandar un hueco a propósito rompería los tests.

## 10. Dónde se toca cada cosa

```ts
// ajustes.ts
export const PIEZA = { lado: 1, base: 0.9, porLineas: 0.5 };
export const alturaDe = (lineas: number): number => PIEZA.base + PIEZA.porLineas * Math.log10(1 + lineas);
export const CARPETA = { alto: 0.3, cerrada: 2, borde: 0.45, arriba: 0.35, nombre: 0.85 };
export const HUECO = { x: [2.2, 1.7, 1.5, 1.2, 1, 1], y: [2.8, 1.1, 0.8, 0.7, 0.7, 0.7] }; // por profundidad
export const ORDEN = { maxPorColumna: 4, pesoSinFlujo: 0.1, pesoAbre: 2 };
export const TRAZADO = { celda: 0.2, girar: 0.9, cruzar: 1.6, encima: 1.2, pisar: 6, sombra: 1.6 };
export const ROTULO = { alto: 22, letra: 13, maximo: 40, lejos: 70, lejosPrioritario: 170, minSuelo: 9 };
export const COLOR = { suelo: ['#1d3247', '#234059', '#2b4d6c', '#345b7e', '#3c678e'], cerrada: '#56708a' /* … */ };
export const MOVIMIENTO = { animacion: 250, espera: 60, arrastre: 5, escala: [8, 46, 110] };
```

| Se pide | Se toca | Qué pasa (medido) |
|---|---|---|
| Altura de los edificios | `PIEZA.porLineas` | De 0,3 a 0,8 apenas cambian los cruces |
| Más o menos hueco | `HUECO` | ×0,8: largo −10 %. ×1,25: +13 %, y 25 cruces de las piezas pasan a 31 |
| Que las flechas eviten más algo | `TRAZADO` | Apartado 5 |
| Colores de suelo y flechas | `COLOR`. Los de estado, en `estados[].color` del JSON | |
| Otra figura | `pintarPieza` o `pintarCarpeta` en `dibujar.ts`; si deja de ser un prisma, también `tapado` | |
| Otra forma de trazar | `trazar.ts` entero: recibe cajas y flechas, devuelve puntos | |
| Qué rótulos salen | `prioridad()` en `rotulos.ts` y `ROTULO` | |
| Qué dice una carpeta cerrada, o la ficha | `textoDeCarpeta()` en `rotulos.ts`, `ficha()` en `dibujar.ts` | |
| Otro botón | `botones()` en `dibujar.ts` y un caso en `Aviso` | |
| Quitar los contornos de «Antes» | Una línea en `dibujar.ts` | |
| Otra disposición de `front` y `back` | `raices()` en `colocar.ts` | |

## 11. Riesgos y lo no comprobado

- **Solo hay una rama de verdad**, y `flujo: "no"` está aproximado con «el destino es un modelo». Con el `grafo.json` de ejemplo se repiten las tablas de los apartados 3 y 4 antes de seguir.
- **Solo Chromium.** Lo intenté en Firefox con el Playwright que bajé y la prueba se quedó colgada sin llegar a cargar la página; no sé si es la versión. Safari, sin probar. Tampoco un lector de pantalla.
- «Antes» con piezas **borradas** no se ha probado: la rama 23 no tiene.
- `comparados` se ve, pero su gris se parece demasiado al de «receta»: necesita otra señal, por ejemplo el borde. Encenderlo con las 8 piezas de provincia no cambia nada de lado, pero sí ensancha el mapa, y deja 1 cruce.
- A 1280×800 tres de cada cuatro rótulos llevan línea guía. Se lee, pero va justo.
- Con todo abierto, trazar lo de una pieza puede tardar 330 ms; a esa escala el mapa ya no se lee.

## 12. Qué ha cambiado y por qué

**Fallos ciertos de la crítica 4, arreglados y probados en Chromium**

| Fallo | Arreglo |
|---|---|
| 1. Se perdían clics al repintar | `pointerdown` y `pointerup` en lugar de `click` |
| 2. El mapa parpadeaba sobre una carpeta | `pasar` se salta las flechas |
| 3. «0 cambian de lado» solo valía para 8 casos | Filas con centro común: ahora es por construcción |
| 4. Faltaba lo que sale al pasar | La ficha |
| 5. Apagados y «Comparar» a medias | Prioridad 5 y `comparados` |
| 6. `version` en la clave de colocar | Fuera; y escrito que `visibles` lleva las dos versiones |
| 7. (+) quitaba la cámara de la persona | Se conserva, con el botón quieto, y `encajar()` |
| 8 a 10. Varios pasos, pasos sin sitio, `implementa` del revés | `pasos[]`, búsqueda sin tope y la conversión en un solo sitio |

**Lo que no acepto, del fallo 6**: quitar los contornos de «Antes». `objetivo.md` los pide dos veces (apartados 2 y 6.23), y el anexo 3 solo dice que lo demás no se reordene. La crítica temía 72 contornos; pintando solo el más exterior son 2 al abrir y 12 con tres niveles. Sí acepto que no lleven rótulo ni se puedan pulsar.

**Fallos de otras propuestas que también tenía la mía**

- El espejo de `back` dependía de que `front` se viera (críticas 1 y 5).
- El ratón movía las flechas de la selección (críticas 2, 5 y 6). Cojo las tandas por grupo de la 5 y no «dejar quietas las que ya estaban», de la 6: así el dibujo sale del estado y no de lo que hubo antes.
- Las flechas a trazos se buscaban después de filtrar (crítica 2).
- Pasar por una carpeta abierta podía costar segundos (crítica 3). Con su regla, el antiguo campo `enCarpeta` sobra.
- `clase` mezclaba cosas que se dan a la vez (crítica 3).
- Los números de los pasos dependían de las flechas (crítica 1).
- No decía que al regenerar la rama el orden puede cambiar (crítica 6).

**Ideas cogidas**: `compacto` y el aviso en lugar del error, de la 2 y la 1; `encajar()`, de la 3 (`encuadrar`); partir las columnas por el lado al que tiran, de la 3 y la 6; los topes solo para reglas, de la crítica 3.

**Lo que mantengo frente a otras**

- **Sin repaso `afina`** (lo usan la 1 y la 5; la 3 y la 6, recortado): sin él los resultados ya son los de ELK, y con él vuelven los tiempos que crecen con la rama.
- **Suelo plano** (la 5 y la 6 suben cada nivel y tienen que suavizar las flechas).
- **Flechas debajo y repetidas encima** (la 6 las pinta encima de todo, y parecen trepar por las fachadas).

**Cambios míos**: las filas; `camara.ts` y `rotulos.ts` aparte, porque `dibujar.ts` quedaba grande; `abre` con peso 2; y el dato de «cruces algo mejores que ELK», que retiro: es un empate.
