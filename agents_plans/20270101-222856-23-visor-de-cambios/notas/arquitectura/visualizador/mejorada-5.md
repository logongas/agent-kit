---
description: Propuesta 5 mejorada para el visualizador de human-code, con un orden propio en TypeScript sin ELK ni repaso, funciones puras hasta el texto del SVG, un solo fichero con DOM, la API exacta y las medidas hechas con un prototipo que ya incluye ratón, teclado, animación y rótulos.
---

# Visualizador: propuesta 5 mejorada

**En una frase**: la página calcula el orden en unos 5 ms con un Sugiyama propio, sin ELK y sin repaso. Todo son funciones puras hasta el texto del SVG, y un solo fichero toca el DOM.

**(medido)** sale de un prototipo nuevo, ya borrado, de unas 280 líneas muy apretadas. Se ejecutó en Node 24 y en Chromium con `file://`, con los datos de la rama 23 sacados de `prototipo.html`: 156 piezas, 46 carpetas y 399 relaciones. Lo que lleva **(supuesto)** no se ha probado. Como esos datos no traen `flujo`, se ha tomado `"no"` cuando el destino es un modelo.

## 1. Dónde se calcula el orden

**En la página, al crear el visualizador, con un algoritmo propio y síncrono.** No hay ELK, ni Worker, ni «Calculando…», ni nada en el JSON.

| | Minificado | gzip | Tiempo |
|---|---|---|---|
| ELK (`elkjs` 0.12.2, con esbuild) + `afina` | 1.496 KB | 451 KB | unos 2,3 s (medida de la primera versión) |
| **Propio: orden + colocar + trazar** | **12 KB** | **6 KB** | **4-6 ms** el orden |
| Prototipo entero, con dibujo, ratón y teclado | 24 KB | 11 KB | |

Calidad con las figuras nuevas y el mismo `colocar` y trazado (cruces / flechas que pisan un edificio / largo / largo tapado) **(medido)**:

| Caso | Flechas | `orden.json` de ELK | **Propio** |
|---|---|---|---|
| Cerrado, con todas las flechas | 32 | 23 / 0 / 206 / 1,2 | 24 / 0 / 204 / 1,2 |
| Listado por páginas | 10 | 0 / 0 / 48 / 0 | 0 / 0 / 51 / 0 |
| `api` centrada, como una punta | 9 | 0 / 0 / 48 / 2,1 | 0 / 0 / 45 / 2,7 |
| Las 5 vistas con pasos | 42 | 0 / 0 / 203 / 2,8 | 0 / 0 / 205 / 2,8 |
| Las 44 carpetas, centradas una a una | | 3 / 0 / 1.025 / 22 | 2 / 0 / 1.005 / 21 |
| Las 156 piezas, seleccionadas una a una | | 47 / 0 / 4.288 / 127 | 53 / 0 / 4.242 / 119 |

- No son comparables una a una con la tabla de `diseno.md`: `casos.json` no está y los casos se han rehecho.
- «Cerrado con todas las flechas» no se ve nunca (decisión 27). Cambiando solo los nombres, sus cruces van de 21 a 27 en 20 intentos **(medido)**: una diferencia de 3 cruces no significa nada.

### El repaso se quita

La primera versión intercambiaba vecinos hasta que no mejoraba nada. Costaba 0,8 s en este prototipo y se ha comprobado que **no aporta (medido)**: 24 cruces con él y 24 sin él en «cerrado», 1 y 1 en las 44 carpetas, 0 y 0 en las vistas. Solo baja de 51 a 44 en `api` con una flecha por pieza, que ya no se pinta. Con él desaparecen el bloqueo con ramas grandes y los escalones de 300 y 1.000 nodos.

| Nodos (lo de dentro de `front` y `back`, repetido) | 202 | 402 | 802 | 1.602 |
|---|---|---|---|---|
| Ordenar, primera vez (medido) | 4 ms | 5 ms | 15 ms | 53 ms |

Una sola carpeta con 200 hijos y 600 relaciones tarda 0,5 s **(medido)**. Es el peor caso y es aceptable.

### Por qué no las otras

- **ELK en la página**: 1,5 MB en cada HTML para el mismo resultado.
- **Python al escanear**: sin repaso ya no haría falta tener `colocar` en dos lenguajes, así que es viable. Se descarta porque ahorra 5 ms y a cambio mete en el contrato un dato que solo entiende el visualizador. Además, cambiar un peso obligaría a volver a escanear.

### «Una sola vez por rama» (decisión 18)

Dentro de un HTML el orden es único: no depende de lo abierto, filtrado o seleccionado. Nodos y relaciones se ordenan por `id`, los empates se rompen por `id` con `<` y no hay azar. Barajando la entrada sale lo mismo 30 de 30 veces **(medido)**.

**Lo que no cumple**: si el agente arregla algo y se vuelve a generar el HTML, el grafo es otro y algo puede cambiar. Quitando una pieza al azar y mirando un mapa normal (`back/territorio` y `api` abiertas), cambió alguna pareja en 4 de 20 intentos, siempre de arriba abajo; con todo abierto, en 11 de 40, y ahí también de izquierda a derecha **(medido)**. Se acepta «por rama» como «por grafo» y **hay que apuntarlo en `registro.md`**. Si molesta, `crearVisualizador` recibiría el orden anterior como tercer parámetro.

### El algoritmo (`orden.ts`, unas 100 líneas legibles)

Por carpeta, con sus hijos y las relaciones de lo que llevan dentro, de las dos versiones y en sentido de **ejecución** (`flujo: "inverso"` se da la vuelta; es lo que pone `domain` antes que `persistence`):

1. Peso: `flujo: "no"` 0,1; `abre` 2; lo demás 1. Dar 3 a `implementa` y tratar aparte los *mappers* da lo mismo, así que no se hace. `abre` a 2 sí sirve: con 1, el listado pasa de 51 a 67 de largo y sale un cruce **(medido)**.
2. Entre dos hijos manda el sentido que más pesa. Los demás ciclos, con la fila de Eades.
3. Capa = camino más largo. Después, 8 pasadas llevan cada nodo a la capa posible que menos alarga sus flechas.
4. 8 barridos de baricentro; se queda el de menos cruces.
5. Una capa de más de 4 se parte en columnas. **A la derecha va lo que más tira hacia la derecha** (peso que sale menos peso que entra). Baja de 28 a 24 los cruces de «cerrado» **(medido)**. La idea es de las propuestas 3 y 6.
6. Lo que no tiene relaciones, en una última columna.

Sale `controller → usecase → domain → persistence` en `back/territorio` y `app → common, inicio, portada → trabajador, territorio → auth, ui → api → util` en `front` **(medido)**.

## 2. Módulos

```
human-code/lib/visualizador/
├── tipos.ts          EstadoMapa, Aviso, Visualizador y las formas internas
├── ajustes.ts        TODOS los números y colores que se pueden tocar
├── iso.ts            puro  proyección, cámara, encajar y tapa()
├── orden.ts          puro  calcularOrden y capas()
├── colocar.ts        puro  orden + abiertas + visibles → sitio de cada nodo
├── flechas.ts        puro  EstadoMapa → flechas juntadas y números de los pasos
├── trazar.ts         puro  sitio + flechas → camino de cada una
├── rotulos.ts        puro  qué rótulos salen, con qué texto y dónde caben
├── dibujar.ts        puro  Escena → texto SVG. Una función por figura
├── visualizador.ts   DOM   lo último pintado, animación, cámara, ratón, teclado y avisos
├── medir.ts          las medidas; lo usan los tests y quien toca ajustes.ts
└── tests/            *.test.ts, navegador.test.ts y prueba.html
```

La app importa `crearVisualizador` y los tipos, nada más. El índice del árbol (`nodo`, `hijos`, `ruta`, `piezas`) es de `lib/grafo`, porque la app también lo necesita. **Ese índice no se modifica nunca** (`readonly`): un `ruta(id).reverse()` rompió el prototipo entero, y el compilador lo habría evitado. Se calculan unas 900 líneas **(supuesto)**.

### Firmas

```ts
// tipos.ts, lo interno
type Id = string;
type Punto = readonly [number, number];
interface Caja { x: number; y: number; ancho: number; fondo: number; figura: "fichero" | "abierta" | "cerrada" }
type Sitio = ReadonlyMap<Id, Caja>;
type Orden = Readonly<Record<Id, readonly (readonly Id[])[]>>;      // "" es la raíz
interface Flecha {
  de: Id; a: Id;                       // ya subidas a lo que se ve
  turno: number;                       // orden de trazado: 0 pasos, 1 extra, 2… cada grupo
  papel: "paso" | "vuelta" | "acompaña" | "comparar" | "relacion";
  cuantas: number; ciclo: boolean; aTrazos: boolean; apagada: boolean;
  http: readonly string[];             // peticiones juntadas; vacío si no es http
  pasos: readonly number[];            // posiciones, desde 0
}
interface Camara { escala: number; x: number; y: number }
interface Escena { arbol: Arbol; estado: EstadoMapa; sitio: Sitio; camara: Camara;
                   flechas: readonly Flecha[]; caminos: readonly (readonly Punto[] | null)[];
                   rotulos: readonly Rotulo[]; enMovimiento: boolean }

// iso.ts
function proyectar(c: Camara, x: number, y: number, z?: number): Punto;
function encajar(arbol: Arbol, sitio: Sitio, ids: "todo" | readonly Id[], ancho: number, alto: number): Camara;
function tapa(c: Caja, altura: number, x: number, y: number): boolean;

// orden.ts
function calcularOrden(arbol: Arbol, relaciones: readonly Relacion[]): Orden;
function capas(ids: readonly Id[], aristas: readonly Arista[]): Id[][];     // lo que se cambiaría por otro algoritmo

// colocar.ts
function colocar(arbol: Arbol, relaciones: readonly Relacion[], orden: Orden,
                 abiertas: ReadonlySet<Id>, seVe: (pieza: Id) => boolean): Sitio;

// flechas.ts
function sacarFlechas(arbol: Arbol, relaciones: readonly Relacion[], e: EstadoMapa, sitio: Sitio): Flecha[];
function numerosDe(arbol: Arbol, e: EstadoMapa, sitio: Sitio): Map<Id, { texto: string; pasos: number[] }>;

// trazar.ts
function trazar(arbol: Arbol, sitio: Sitio, flechas: readonly Flecha[]): (Punto[] | null)[];

// rotulos.ts
interface Pedido { id: Id; lineas: string[]; numero?: string; marca?: string; en: Punto; prioridad: 0|1|2|3|4 }
interface Rotulo extends Pedido { x: number; y: number; ancho: number; alto: number; guia: boolean }
function pedirRotulos(e: Omit<Escena, "rotulos">): Pedido[];
function ponerRotulos(p: Pedido[], medir: (texto: string) => number, zona: Rect, duros: Rect[], blandos: Rect[],
                      previos?: Map<Id, Punto>): { puestos: Rotulo[]; perdidos: Pedido[] };

// dibujar.ts
function dibujar(e: Escena): string;                // escapa todo texto que venga del JSON
```

Lo único del navegador que necesita lo puro es medir un texto, y se le pasa: `canvas` en la página y `7,4 px · letras` en los tests.

### De `mostrar(estado)` al SVG

```
mostrar(estado)
 ├ ¿cambian abiertas o visibles?           → colocar                     1-6 ms en cerrado; no mira version ni flechas
 ├ ¿cambia lo anterior o el encuadre?      → cámara (apartado 6) y animar
 ├ ¿cambian sitio, version, pasos o flechas? → sacarFlechas → trazar     2-50 ms en mapas normales
 ├ ¿cambia algo que no sea resaltado ni flechas? → rótulos               1-2 ms
 └ dibujar → svg.innerHTML                                               hasta 4 ms, con 1.163 elementos
```

Se compara por contenido: una clave de texto con las listas ordenadas. Se repinta siempre entero. Pasar el ratón de punta a punta, con una pieza seleccionada, cuesta 5,6 ms de mediana y 26 como máximo en Chromium **(medido con 82 nodos en tres mapas)**.

## 3. Colocación

1. **Un solo suelo.** Toda carpeta tiene la cara de arriba en `z = 0` y sus 0,3 cuelgan hacia abajo. Se ven apiladas, las flechas van por un plano y la altura de un fichero se mide desde su carpeta sin sumar niveles. Sustituye a mi `z = 0,3 · profundidad`, que obligaba a hacer rampas. Es de las propuestas 1, 2, 3 y 4.
2. Fichero 1×1, de 0,9 a 2,86. Carpeta cerrada 2×2: se distingue de un edificio.
3. Las capas van en fila. Cada nodo se acerca a la altura de sus vecinos sin adelantar a nadie (regresión monótona, 24 vueltas).
4. **Tiran todas las relaciones entre lo visible, de las dos versiones, no las flechas pintadas.** Así ni el ratón, ni la selección ni `version` pueden mover nada.
5. **Lo que no tiene relaciones se pega arriba** (propuesta 6). Hace sobrar el muelle de la primera versión: la escala del mapa inicial es la misma sin él, 33,8 **(medido)**.
6. Las raíces van en U. **El espejo sale de la posición en `orden[""]`, no de lo que se ve**, y se aplica también con una sola raíz.
7. Si falta una carpeta en el orden, error con su nombre.

### Qué se garantiza de «nada cambia de lado»

| | Resultado (medido) |
|---|---|
| De izquierda a derecha y dentro de una columna | **0 siempre**, por construcción |
| Esconder `front` o `back` | 0 de 27. Con el espejo de la referencia, 24 de 27 |
| Un solo clic en (+) o (−) desde 5 mapas normales | 0 de 96 clics |
| 473 pasos al azar de abrir, cerrar, esconder y filtrar | 1 paso, 1 pareja, de arriba abajo |
| Entre las 13 vistas y los 3 casos, todos con todos | 6 de 1.610 parejas, de arriba abajo |

Lo que queda es la altura relativa entre columnas distintas. No se promete; se vigila.

### Edificios que se tapan

Con 0,5 de altura y todo abierto, ninguna tapa queda tapada a más de la mitad; la peor, al 25 %. Con 0,8 hay una, al 66 % **(medido)**. Los huecos y el 0,5 del diseño se quedan como están.

### Antes / Después

- Se coloca lo visible en las dos versiones, y la cámara no se mueve.
- En «Antes», lo que aún no existía deja el contorno a trazos en el suelo, **solo el de más afuera**: una carpeta nueva es un contorno, no uno por cada cosa que lleva dentro. Con todo abierto son 12 y no más de 72 **(medido)**. No se pulsan.
- Si es punta de un paso, conserva su rótulo y su número, apagados, y la flecha también se apaga. En «Listado por páginas», que en «Antes» no tenía ninguno de sus 9 destinos, salen los 9 números **(medido)**.
- En «Después», lo borrado deja el hueco vacío y su carpeta dice «2 borradas».

## 4. Flechas

### Cuáles (`sacarFlechas`)

El orden importa:

1. Relaciones de la `version` y la `lectura`.
2. **A trazos**: desde cada pieza visible se recorren solo piezas que no están en `visibles`; si se llega a otra visible sin relación directa, hay flecha a trazos. Va **antes** de filtrar: si no, al pasar por un controlador con `usecase` escondido no saldría nada.
3. Las que cumplen algún grupo, mirando las puntas visibles.
4. Cada punta sube a lo más concreto que se ve. **Excepción: una carpeta abierta nombrada en `grupos` cuenta como una sola punta.** Es lo que hace que centrar `api` dé 9 flechas y 0 cruces en lugar de 22 y 43 **(medido)**, y que pasar por `front` no saque cientos. No hace falta campo en la API.
5. Se juntan las de iguales puntas. Si hay en los dos sentidos, `ciclo`. Los pasos no se juntan con las demás.

Un paso con las dos puntas en el mismo sitio no lleva flecha, pero **conserva el número**: con `back` cerrado, el rótulo de `back` dice `3–8` **(medido)**. Si hay `pasos` y además `flechas`, los pasos se apagan.

### Por dónde (`trazar`)

Es la cuadrícula de la referencia, con estos cambios:

- **Por turnos**: primero los pasos, luego `extra` y luego cada grupo en el orden de la lista. Una flecha solo esquiva a las de turnos anteriores o iguales. Sin turnos, pasar el ratón desviaba alguna flecha de la pieza seleccionada en 70 de 337 casos; con ellos, en 0 de 368 **(medido)**.
- **A\*** con arrays tipados en lugar de Dijkstra (propuestas 1, 3 y 4).
- **Lo tapado, exacto**, sin el tope de 1,6. `tapa()` la usan el coste y las medidas:

```ts
/** ¿Tapa el edificio este punto del suelo? Se mira por la diagonal que va hacia el ojo. */
const tapa = (c: Caja, altura: number, x: number, y: number): boolean =>
  Math.min(altura, c.x + c.ancho - x, c.y + c.fondo - y) - Math.max(0, c.x - x, c.y - y) > 0.02;
```

- Coste de ir tapada: 3. El castigo por entrar por detrás se quita: con él había más cruces (76 frente a 67) y casi lo mismo tapado (29 frente a 30) **(medido)**.
- Celda de 0,2, y de 0,3 si la cuadrícula pasa de 15.000. Ninguna flecha pisa un edificio con ninguna de las dos.

| Al pasar por un nodo, en Node (medido) | Mediana | p90 | Máximo |
|---|---|---|---|
| Mapa inicial | 2 | 4 | 5 ms |
| Todo `features/territorio` abierto | 3 | 9 | 48 ms |
| Más `api`, `shared/ui` y todo `back/territorio` (120 figuras) | 5 | 35 | 85 ms |
| Las 46 carpetas abiertas | 7 | 45 | 249 ms |

El visualizador espera 60 ms con el ratón quieto antes de avisar `pasar`, para no trazar lo que solo se cruza **(supuesto: el prototipo avisaba al momento)**.

## 5. Pintado y rótulos

**De abajo arriba**: carpetas por profundidad con su nombre en el suelo; contornos de «Antes»; flechas; edificios por `x + y`; **las mismas flechas al 30 %**, para que se intuya lo que pasa por detrás; líneas guía, rótulos y números; botones; ficha.

| Prioridad | Quién | Hasta dónde se aleja |
|---|---|---|
| 0 | Pasos y seleccionado | sin límite |
| 1 | `marcas` | 110 px |
| 2 | Carpetas: las cerradas y las abiertas cuyo nombre no cabe en el suelo | 110 px |
| 3 | Piezas nuevas, cambiadas o borradas | 60 px |
| 4 | Receta, sin cambios y apagados | 30 px |

- **Nunca se pisan**: otro rótulo (con su número dentro), la punta de un paso ni un botón. **Se evitan si se puede**: las tapas de los edificios.
- **Tope de 40, solo para las prioridades 3 y 4, y contando solo lo que cae en la ventana.** Al acercarse vuelven los nombres.
- **Una carpeta cerrada lleva dos líneas**: «territorio» y «45 de 45». En una no cabía sobre la losa de 2×2.
- Una pieza apagada que es punta de una flecha `comparar` conserva su rótulo, en gris.
- **Los rótulos no dependen de `resaltado` ni de `flechas`**, así que al pasar el ratón no se mueven. La píldora con el número de relaciones busca sitio después, a lo largo de su flecha; si no hay, no sale.
- **Ficha**: junto al nodo `resaltado`, encima de todo y sin recolocar nada: «municipio-listado · Nuevo · +87 −0». Ahí están las líneas exactas, el estado en palabras y el nombre de lo que perdió el rótulo.
- El color de la letra depende del fondo: sobre «Sin cambios» (`#3a5068`) el texto oscuro del prototipo no se lee y tiene que ser claro.

Resultado en Chromium con la letra real, en los tres tamaños que pide la aceptación **(medido, 17 casos: los 13 del grafo, cerrado, `api`, `back/territorio` entero y todo abierto)**:

| Mapa | Solapes | Pasos o seleccionado perdidos | `marcas` perdidas | Lo peor en una pantalla |
|---|---|---|---|---|
| 944×760 (ventana de 1600×900) | 0 | 0 | 0 | 2 de 26, prioridad 4 |
| 692×714 (1280×800) | 0 | 0 | 0 | 1 de prioridad 3 y 10 de la 4 |
| 624×714 (1280×800, con captura) | 0 | 0 | 0 | 11 de prioridad 4 |
| 580×330 (al lado del código) | 0 | 0 | 0 | para eso está `soloRotulos` |

**Lo que no queda bien**: el rótulo de una carpeta cerrada puede tapar la punta de una flecha que no es un paso. Evitarlo haría bailar los rótulos al pasar, que es peor.

**Botones**: (−) o (+) siempre, en la esquina cercana; (◎) y (✕) al lado, en la carpeta `resaltado`. Con carpetas anidadas quedan muy juntos, pero no se montan en la vista mirada. Si se montan, el de dentro se corre por su borde **(supuesto)**.

## 6. Cámara, animación, ratón y teclado

**Cámara**
- Encaja el `encuadre` con escala máxima de 46. Cada vez que cambia `encuadre`, o se llama a `encuadrar()`, vuelve a encajar.
- Arrastrar y la rueda (de 8 a 110, hacia el cursor; menos de 8 si el mapa no cabe) son solo del visualizador.
- **Si la persona la ha movido, abrir, cerrar o esconder conserva la escala y deja quieto el nodo del último aviso.** Probado: `territorio` queda en el mismo píxel al abrirlo.
- `version` no la mueve. Un `ResizeObserver` vuelve a encajar si no se ha tocado a mano.
- Al arrastrar, los rótulos se mueven con el mapa y se recolocan al soltar.

**Animación**: 250 ms con `k²(3−2k)`, sitios y cámara a la vez. Lo nuevo crece desde el centro de su carpeta. Flechas y rótulos salen al acabar. Un `mostrar` a medias parte del último fotograma pintado. Con `prefers-reduced-motion`, sin animación. Al abrir las 46 carpetas de golpe salen 17 fotogramas **(medido)**.

**Ratón**: un solo juego de oyentes en el `<svg>`, con `data-id` y `data-accion`. Tres reglas, las tres probadas:
- **Pulsar es `pointerdown` y `pointerup` sobre la misma clave** moviéndose menos de 5 px, no `click`. Repintando entre medias, los cuatro casos de la crítica 4 avisan.
- **Para `pasar` se busca con `elementsFromPoint` saltándose las flechas.** Si no, la flecha que sale bajo el ratón apaga la carpeta y el mapa parpadea. Ratón quieto en 20 puntos de carpetas: un aviso como máximo en cada uno.
- `pasar` solo avisa si el `id` cambia.

**Teclado**: el `<svg>` es una sola parada de Tab, con `role="application"` y `aria-activedescendant`; cada nodo lleva `id`, `role="button"` y `aria-label`.

| Tecla | Qué hace |
|---|---|
| Flechas | Al nodo más cercano en esa dirección de la pantalla. Avisa `pasar`, así que salen su ficha y sus flechas |
| Intro | `pulsar` |
| `+`, `−`, `c`, Supr | `abrir`, `cerrar`, `centrar`, `esconder` |

Escape no se toca: es de la app. Pulsar flechas y pasos con el teclado se hace en los paneles de la app, que los tienen en listas. Que Tab no recorra las 156 piezas se aparta del anexo 2: **va a `registro.md`**.

## 7. API

```ts
function crearVisualizador(contenedor: Element, grafo: Grafo): Visualizador;   // calcula el orden

interface Visualizador {
  mostrar(estado: EstadoMapa): void;                  // siempre completo
  encuadrar(): void;                                  // vuelve al encuadre del estado
  alAvisar(f: (aviso: Aviso) => void): void;          // un solo oyente
  destruir(): void;
}

interface EstadoMapa {
  version: "antes" | "ahora";
  abiertas: readonly Id[];
  visibles: readonly Id[] | null;          // piezas de las DOS versiones
  apagados: readonly Id[];
  seleccionado: Id | null;
  resaltado: Id | null;                    // bajo el ratón, el foco o la zona de la captura
  flechas: { lectura: "dependencia" | "ejecucion";
             grupos: readonly { de: readonly Id[] | null; a: readonly Id[] | null }[] } | null;
  extra: readonly { de: Id; a: Id; papel: "acompaña" | "comparar" }[];
  pasos: readonly { de: Id | null; a: Id; vuelta?: boolean }[];
  pasoActual: number | null;               // posición, desde 0; el rótulo enseña +1
  rotulos: Readonly<Record<Id, string>>;
  marcas: Readonly<Record<Id, string>>;
  soloRotulos: readonly Id[] | null;       // null: todos
  encuadre: "todo" | readonly Id[];
}

type Aviso =
  | { accion: "pulsar" | "abrir" | "cerrar" | "centrar" | "esconder"; id: Id }
  | { accion: "pasar"; id: Id | null }
  | { accion: "pulsar-flecha"; de: Id; a: Id }
  | { accion: "pulsar-paso"; paso: number }           // posición, desde 0
  | { accion: "pulsar-fondo" };
```

`Orden` deja de ser público; es `Record<Id, Id[][]>` dentro del visualizador.

| Cambio respecto al diseño | Por qué |
|---|---|
| Sin `cargar` ni `calcularOrden` | Hay un grafo por página y ordenar tarda 5 ms |
| `flechas.grupos`, en orden | «Sale de X **o** llega a X». El orden es el de trazado: la app pone primero la selección y luego el ratón |
| `resaltado` | El ratón y la captura encienden una pieza sin seleccionarla. No va en la dirección de la página |
| `soloRotulos` | El mapa pequeño de al lado del código, con solo el rótulo de la pieza |
| `encuadrar()` | «Ver todo» después de arrastrar: el estado no ha cambiado y `mostrar` no haría nada |
| `pulsar-paso` con número | En un rótulo «3–8» manda el primero o, si el actual está dentro, el siguiente |
| `pulsar-fondo` | Para quitar la selección |

**Lo que la app tiene que respetar**
- `visibles` lleva también lo borrado en «Después». Si lo quitara, el mapa se movería al cambiar de versión.
- Al recibir `pasar`, manda `mostrar` con `resaltado` y su grupo, el último de la lista.
- Un `id` que no existe se ignora con un `console.warn`: un enlace viejo no puede dejar el mapa en blanco.

**Cambios al JSON del grafo: ninguno.** Hace falta que `flujo` y `en` estén en todas las relaciones, que `de` y `a` sean piezas y que los `id` sean únicos. Son reglas que ya dice el anexo 1 y que comprueba `validar`. El visualizador solo conoce los estados `igual`, `receta` y `borrado`, y las clases `http` y `abre`.

## 8. Compilar y depender

- **En el HTML, ninguna dependencia.** Para desarrollar: `typescript`, `esbuild` y `playwright`, en un solo `package.json` en `human-code/lib/`.
- El visualizador no se compila aparte: la app lo importa y esbuild hace el único paquete. `tsc --noEmit` comprueba los tipos.
- Imports con `.ts`, `"type": "module"` y `erasableSyntaxOnly`: Node 24 ejecuta los tests sin compilar. Así ha corrido el prototipo.
- En `orden.ts` y `colocar.ts`, solo operaciones exactas y `Math.sqrt`; nada de `Math.hypot` ni `localeCompare`, que pueden variar entre navegadores.

## 9. Cómo se prueba y se mide

| Qué | Cómo | Receta |
|---|---|---|
| `orden` | Cadena, ciclo de 2 y de 3, capa de 9, sin relaciones, `inverso`; barajar da lo mismo; las cuatro capas del back | `test-offline-fast` |
| `colocar` | Nada se solapa ni se sale de su carpeta; mismo sitio con otra `version` u otras `flechas`; esconder `front` no gira `back`; 0 cambios en x y en cada columna en 200 pasos al azar con semilla | fast |
| `flechas` | Las dos lecturas de `ComprobadorUsuario`; juntar; ciclo; a trazos con `grupos`; carpeta abierta como una punta; `3–8`; «Antes» conserva los números | fast |
| `trazar`, `tapa` | `tapa` a mano; rodea un edificio; **los caminos del primer grupo son idénticos con y sin el segundo** | fast |
| `rotulos` | Sin solapes; pasos y `marcas` no se pierden a 624×714; el tope no quita carpetas | fast |
| `dibujar` | Alturas 0,90, 1,42 y 2,86; un nombre con `<` sale escapado | fast |
| `visualizador` | Chromium con `file://` y `prueba.html`: los cuatro clics con repintado en medio (`mouse.down`, espera, `mouse.up`), ratón quieto, pasar sin que se mueva nada, abrir con zoom, teclado, consola limpia | `test-offline-slow` |

**`medir.ts`** usa las mismas funciones que la página. `node medir.ts grafo.json` imprime la tabla y, con `--svg <carpeta>`, deja el dibujo de cada caso (propuesta 4). Casos: cerrado, las vistas, cada carpeta centrada, cada pieza seleccionada y 200 pasos al azar.

| Medida | Cómo | ¿Hace fallar un test? |
|---|---|---|
| Flechas sobre edificios | Muestras cada 0,05 dentro de una base ajena | Sí, si no es 0 |
| Cambian de lado en x o en su columna | Hermanos que invierten su orden | Sí, si no es 0 |
| Cambian de lado arriba o abajo | Igual, entre columnas | Sí, si pasa del 1 % de los pasos |
| Rótulos solapados, pasos perdidos | Con las cajas finales | Sí, si no es 0 |
| Cruces en las vistas | Tramos que se cortan | Sí, si pasa de 3 entre las 5 |
| Cruces de lo demás, largo, tapado, rótulos perdidos | `tapa()` para lo tapado | No: se imprimen junto a los últimos |

Lo de la última fila no ata la mano a quien cambie un hueco: los límites solo protegen lo que nunca debe pasar.

**Por dónde empezar**: `orden`, `colocar`, `trazar` y `medir` con el `grafo.json` nuevo, que ya trae `flujo`, y repetir la tabla del apartado 1. Es «lo primero, volver a medir» del diseño.

## 10. Dónde se toca cada cosa

| Lo que pedirá la persona | Dónde | Qué pasa (medido: 16 casos y 44 carpetas) |
|---|---|---|
| Altura de los edificios | `ajustes.ts` → `ALTURA.porLineas` (0,5) | 0,3: un tercio menos tapado. 0,8: una tapa medio oculta |
| Tamaño de la carpeta cerrada | `FIGURA.cerrada` (2) | 1,8: un 4 % más de escala. 2,4: un 8 % menos |
| Más o menos aire | `HUECO`, por profundidad | ×0,8: 10 % menos de largo y 7 % más de escala, sin más cruces. ×1,25: 12 % más de largo |
| Que las flechas se escondan menos | `COSTE.tapado` (3) | 1,6: casi el doble tapado, menos cruces. 5: un tercio menos tapado, 4 cruces más |
| Piezas por columna | `ORDEN.porColumna` (4) | 5: 13 cruces menos, pero el mapa inicial baja de 34 a 28 de escala |
| Colores de carpetas, flechas y rótulos | `COLOR`. Los de estado, en `estados` del JSON | |
| Qué rótulos salen, y su texto | `rotulos.ts` → `prioridad()` y `texto()`; tope y distancias en `ROTULO` | |
| Otra figura | `dibujar.ts` → `fichero()` o `carpeta()`. Si tapa distinto, también `tapa()` | |
| Otro botón | `dibujar.ts` → `botones()` y un caso en `Aviso` | |
| Otro algoritmo de orden | `capas()` en `orden.ts` | |
| Duración, escalas, espera del ratón | `MOVIMIENTO` | |

Las cifras de la tabla se midieron antes de quitar el castigo por detrás: valen para comparar entre sí. Como ya no hay repaso, **los huecos y las figuras no cambian el orden**: tocarlos mueve distancias, nunca quién va al lado de quién.

```ts
export const HUECO = { x: [2.2, 1.7, 1.5, 1.2, 1, 1], y: [2.8, 1.1, 0.8, 0.7, 0.7, 0.7], borde: 0.45, arriba: 0.35, nombre: 0.85 };
export const COSTE = { celda: 0.2, girar: 0.9, cruzar: 1.6, encima: 1.2, tapado: 3, pisar: 6 };
```

## 11. Lo que no se ha comprobado

- No estaba en el prototipo: flechas a trazos, `http`, `comparar`, `extra` aparte, píldoras, pasos apagados, piezas borradas, `soloRotulos`, botones que se montan y la espera de 60 ms.
- Solo Chromium: se intentó Firefox y Playwright falló antes de poder medir. Tampoco se ha probado con un lector de pantalla.
- Una sola rama. Con más de dos raíces, la U alterna no se ha visto.
- El peso de `flujo: "no"` está aproximado por tipo.
- Con todo abierto la escala es 7,8 y los edificios no se leen: hay que acercarse.

## Qué ha cambiado y por qué

| Cambio | De dónde sale |
|---|---|
| **Fuera el repaso**, los escalones por tamaño, el muelle, el castigo por detrás y el peso de `implementa` | Crítica 5 (grave 4) y crítica 1 (6). Se pedía un tope de trabajo; al medir, quitarlo todo sale igual y es más simple |
| El espejo de la U sale del orden | Crítica 5 (grave 1). Cierto: 24 de 27, y ahora 0 |
| Flechas por turnos | Crítica 5 (grave 2). Cierto: 70 de 337, y ahora 0 |
| `encuadrar()` y cámara que conserva la escala | Crítica 5 (grave 3) y propuesta 3 |
| Ficha, `resaltado` para ratón y foco, `soloRotulos`, pasos apagados, tramo `3–8` | Crítica 5 (5, 6 y 9) |
| Medido a 692×714, 624×714 y 580×330, con la letra real | Crítica 5 (7) |
| Rótulo de carpeta en dos líneas | Crítica 5 (8). Mis «159 px» eran la diagonal del rombo, no el sitio útil |
| A trazos antes que `grupos`; el tope de 40 no toca a las carpetas y cuenta la ventana | Críticas 2 y 3, que valían también para la mía |
| `elementsFromPoint` sin flechas | Crítica 4 (2) |
| Suelo plano, A\*, `dibujar` como texto, `crearVisualizador(contenedor, grafo)` | Propuestas 1, 2, 3 y 4 |
| Sueltos arriba y reparto de las capas de más de 4 | Propuestas 3 y 6 |
| `juntas` desaparece de la API | Era un campo; basta una regla. Mismo resultado: 9 flechas y 0 cruces |
| `escena.ts` y `pintar.ts` pasan a ser `dibujar.ts` | Crítica 5 (menores): solo juntaba llamadas |
| Un `id` desconocido se ignora con aviso | Crítica 5 (menores) |
| Los tiempos de ELK y los míos no se comparan como ventaja | Crítica 5 (menores). Cierto: lo lento era el repaso. ELK se quita por peso |

**Lo que no se acepta, con su prueba**

- *El contorno de «Antes» llena el mapa* (crítica 4, 6): pintando solo el de más afuera son 12 con todo abierto. `objetivo.md` lo pide, porque enseña que todo sigue en su sitio.
- *El orden debería ir en Python para conservarlo entre generaciones* (crítica 6, 3): el cambio existe, pero en un mapa normal fue de 4 de 20 al quitar una pieza y nunca de izquierda a derecha. No compensa un campo más en el contrato; queda dicho cómo se añadiría.
- *Un campo `enCarpeta` o `juntarEn`* (propuestas 1, 2, 4 y 6): en todos los casos conocidos, la carpeta que se junta es la que ya se nombra en el grupo.
