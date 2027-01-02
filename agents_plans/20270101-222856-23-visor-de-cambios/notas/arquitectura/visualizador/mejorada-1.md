# Propuesta 1, mejorada: arquitectura del visualizador

**En una frase:** la página calcula el orden al abrirse con un Sugiyama propio en TypeScript (17 ms, sin ELK), el orden fija también las filas para que nada cambie nunca de lado, y todo son funciones puras de `EstadoMapa` a texto SVG, con un único fichero que toca el DOM.

**(medido)** = ejecutado el 2-1-2027 con un prototipo nuevo de 152 líneas muy apretadas, sobre los datos reales de `prototipo.html` (156 piezas, 46 carpetas, 399 relaciones) pasados al JSON nuevo (`implementa` de la clase a la interfaz, con `flujo: "inverso"`), en Node 24 y en Chromium con `file://`. **(crítica N)** = medido por quien escribió `critica-N.md`. **(supuesto)** = sin probar. `flujo: "no"` está aproximado como «el destino es un modelo», porque los datos viejos no lo traen. El prototipo se ha borrado; aquí está lo necesario para rehacerlo.

## 1. Dónde se calcula el orden: en la página, con un Sugiyama propio

| | ELK y `afina` (`colocar.mjs`) | **Propio** |
|---|---|---|
| Peso minificado con esbuild | 1.496 KB | **18 KB**, con colocar, trazar, rótulos y dibujo incluidos |
| Con gzip | 451 KB | **8,5 KB** |
| Ordenar la rama 23 | 2,2-2,3 s (Node, primera versión) | **4-9 ms** en Node, 17 ms en Chromium la primera vez |
| Con 402 / 602 / 1.002 nodos | no medido | 15 / 21 / 46 ms |
| Una carpeta plana de 200 hijos y 600 relaciones | no medido | 229 ms |

Calidad, con la misma colocación (salvo las filas, apartado 4) y el mismo trazado. Cada celda es cruces / largo / largo tapado por un edificio. Ninguna flecha pisa un edificio ajeno en ningún caso **(medido)**:

| Caso | ELK y `afina` (`orden.json`) | **Propio** |
|---|---|---|
| Cerrado, las 32 flechas a la vez (la app no lo enseña nunca) | 20 / 214 / 1,2 | 21 / 211 / 0 |
| Las 5 vistas con pasos, sumadas | 0 / 200 / 2,7 | 0 / 202 / 2,7 |
| Centrarse en cada una de las 44 carpetas interiores, sumadas | 0 / 883 / 12,8 | 0 / 885 / 11,5 |

Es la misma calidad por 1,5 MB menos.

**Por qué no lo demás**

- **ELK en la página**: funciona con `file://` y sin Worker, pero solo por peso ya no compensa.
- **Python al escanear**: las filas salen de alinear cada carpeta, así que habría que escribir `alinear` en dos lenguajes, y cambiar un hueco obligaría a volver a escanear. Ahorraría 17 ms.
- **Guardarlo en el JSON**: metería en el contrato un dato que solo entiende el visualizador.

**Sin el repaso `afina`.** En mi primera versión costaba casi todo el tiempo, una caché y un «Calculando…». Sin él ya hay 0 cruces en las vistas y al centrarse.

**Determinista:** nodos y relaciones se ordenan por `id` con `<` (no con `localeCompare`), los pesos se suman como enteros y los empates los decide el `id`. Barajando la entrada sale idéntico 20 de 20 veces **(medido)**. En el orden no se usa `Math.hypot`, `log10` ni azar.

**«Una vez por rama» es, en rigor, «una vez por grafo».** Mientras se usa una página, nada se reordena. Pero si se vuelve a generar tras un arreglo, el grafo es otro. Quitando 1, 3 u 8 piezas al azar y recalculando, algo cambia de lado en 7, 11 y 20 de 20 intentos (37, 52 y 197 parejas de unas 9.000) **(medido)**. Le pasa a cualquier algoritmo que no lea el orden anterior. Se acepta, porque conservarlo obliga a guardar un estado entre generaciones, y **hay que apuntarlo en `registro.md`**: es una lectura de la decisión 18. Si molesta, `cargar` recibiría un orden de partida y habría que llevar `orden.ts` a Python.

### El algoritmo (`orden.ts`)

Por cada carpeta, con sus hijos:

1. Cada relación, de las **dos versiones** y en **lectura de ejecución** (`inverso`, dada la vuelta), se sube a los dos hermanos donde se separan sus rutas. Pesos: `flujo: "no"` 0,1; `implementa` 3; `abre` 2; resto 1. Con todo a 1 salen 2 cruces en las vistas en vez de 0 **(medido)**. Los *mappers* no necesitan trato aparte.
2. Entre dos hermanos manda el sentido de más peso. Las aristas entran de más a menos peso; la que cerraría un ciclo se da la vuelta.
3. Columna = camino más largo; después, 8 pasadas llevan cada nodo, dentro de su margen, a donde menos alarga sus flechas.
4. 12 barridos de baricentro; se queda el de menos cruces. Sin ellos, 26 cruces en «cerrado» en vez de 21.
5. Lo que no tiene relaciones, en una última columna. Las de más de 4 se parten.
6. **Filas**: se alinea la carpeta con todos sus hijos cerrados y se apunta el orden de sus centros, de arriba abajo. Es lo que hace que nada cambie de lado (apartado 4).

Salen `controller → usecase → domain → persistence` en `back/territorio` y `app → … → ui, auth → api → util` en `front` **(medido)**.

## 2. Módulos

```
human-code/lib/visualizador/
├── index.ts          lo único que importa la app: crearVisualizador y los tipos de la API
├── tipos.ts          la API (apartado 7) y las formas que cruzan módulos
├── ajustes.ts        TODOS los números y colores que se van a retocar (apartado 9)
├── iso.ts            proyección, cámara, encajar, tapa
├── orden.ts          calcularOrden
├── colocar.ts        orden + abiertas + visibles → cajas
├── flechas.ts        QUÉ flechas hay, y qué número lleva cada nodo
├── trazar.ts         POR DÓNDE va cada flecha
├── rotulos.ts        qué rótulos salen y dónde
├── dibujar.ts        todo lo anterior → texto SVG. Las figuras están aquí
├── visualizador.ts   EL ÚNICO que toca el DOM: ratón, teclado, cámara, animación, avisos
├── medir.ts          las medidas (apartado 8); las usan el test y `node medir.ts`
├── prueba.html       página mínima con el visualizador y un grafo, sin la app
└── tests/*.test.ts
```

El índice del árbol (`hijos`, `ruta`, `hojas`, y `de`/`a` en cada lectura) es de `lib/grafo`, porque la app también lo necesita. No hay clases, motor ni eventos internos: funciones, y un cierre en `visualizador.ts`.

```ts
type Id = string;
type Punto = readonly [number, number];

// iso.ts
interface Camara { s: number; x: number; y: number }                 // escala y origen, en píxeles
function aPantalla(c: Camara, x: number, y: number, z?: number): Punto;
function encajar(cajas: Cajas, alto: Alto, ids: Id[] | "todo", ancho: number, altoPx: number): Camara;
function tapa(edificio: Caja, alto: number, x: number, y: number): boolean;

// orden.ts — interno: no sale del visualizador
interface Orden { columnas: Record<Id, Id[][]>; fila: Map<Id, number> }   // "" es la raíz
function calcularOrden(ix: Indice): Orden;

// colocar.ts
interface Caja { x: number; y: number; w: number; h: number; figura: "pieza" | "abierta" | "cerrada" }
type Cajas = Map<Id, Caja>;
function colocar(ix: Indice, orden: Orden, abiertas: ReadonlySet<Id>, ocupa: (pieza: Id) => boolean): Cajas;

// flechas.ts
interface Flecha {
  de: Id; a: Id;                                   // lo que se ve: pieza, carpeta cerrada o carpeta nombrada en `toca`
  papel: "relacion" | "paso" | "acompaña" | "comparar";
  turno: number;                                   // 0 pasos, 1 extra, 2… los grupos en su orden
  cuantas: number; http: string[];                 // las peticiones juntadas; vacío si no es http
  ciclo: boolean; aTrazos: boolean; vuelta: boolean; actual: boolean; atenuada: boolean;
}
function queFlechas(ix: Indice, e: EstadoMapa, cajas: Cajas): Flecha[];
function numerosDe(ix: Indice, e: EstadoMapa, cajas: Cajas): Map<Id, number[]>;    // de los pasos, no de las flechas

// trazar.ts
type Alto = (id: Id) => number;
function trazar(ix: Indice, cajas: Cajas, alto: Alto, flechas: Flecha[]): Punto[][];

// rotulos.ts
type AnchoTexto = (texto: string) => number;       // canvas en la página; 7,4 px por letra en los tests
interface Rotulo { id: Id; x: number; y: number; w: number; texto: string; numero?: string; marca?: string; guia: boolean; prioridad: number }
function ponerRotulos(d: DatosRotulos, ancho: AnchoTexto): { puestos: Rotulo[]; perdidos: Id[] };

// dibujar.ts
interface Escena { ix: Indice; estado: EstadoMapa; cajas: Cajas; flechas: Flecha[]; caminos: Punto[][];
                   rotulos: Rotulo[]; camara: Camara; ancho: number; alto: number }
type DatosRotulos = Omit<Escena, "rotulos">;
function dibujar(e: Escena): string;               // el interior del <svg>; escapa todo texto que venga del grafo
```

`papel`, `http` y `ciclo` van aparte porque se dan a la vez: el paso de front a back es un paso **y** es `http`. Qué color manda lo decide `estiloDe(flecha)` en `dibujar.ts`.

## 3. De `mostrar(estado)` al SVG

```
mostrar(e)
 ├ ¿cambian abiertas o visibles?          → colocar → rótulos nuevos → animar 250 ms
 ├ ¿cambian cajas, flechas, extra, pasos? → queFlechas → trazar
 ├ ¿cambia encuadre, o las cajas?         → cámara (apartado 6)
 └ dibujar → svg.innerHTML                  siempre entero
```

- Se compara por contenido, con una clave de texto de esos campos ordenados. `version` **no** está en la primera: pasar a «Antes» no mueve nada.
- **Pasar el ratón no mueve nada, ni cajas, ni cámara, ni rótulos, ni las flechas que ya estaban** (apartados 5 y 6).
- Se repinta entero, sin comparar elementos.

Tiempos máximos en Chromium, en las 13 vistas y 5 tamaños de mapa **(medido)**: colocar menos de 1 ms, trazar 13, rotular 5, hacer y meter el SVG 2,4.

## 4. Figuras y colocación

- **Un solo suelo.** La cara de arriba de toda carpeta está en `z = 0` y su canto de 0,3 cuelga hacia abajo. Se lee como superficies apiladas (visto en capturas con 5 niveles), las flechas van por un plano y la altura de un fichero se mide sola desde su carpeta.
- Edificio de 1×1 y `0,9 + 0,5·log₁₀(1 + líneas)`. Carpeta cerrada de 2×2.
- **Las alturas no obligan a separar más.** Con todo abierto, ningún tejado queda tapado a más de la mitad. Los huecos de `colocar.mjs` valen (medido: 0; con 0,8 en vez de 0,5 hay uno).

`colocar` es el de `colocar.mjs` (columnas, regresión monótona y U) con estos cambios:

1. **No recibe las flechas pintadas.** Alinea con todas las relaciones entre lo visible, de las dos versiones. El sitio depende solo de `abiertas` y `visibles`.
2. **Un muelle de 0,05 hacia el centro de la carpeta**, para lo que no tiene relaciones (idea de la 5). La escala del mapa de entrada pasa de 23,9 a 29,9.
3. **La U depende de la posición en el orden, no de lo visible.** La segunda raíz va siempre en espejo, también si se esconde la primera.
4. **Las filas son fijas**, como se explica abajo.
5. Una carpeta sin orden es un error con su nombre, no una columna callada.

### «Nada cambia de lado», garantizado

Las columnas fijan izquierda y derecha. Faltaba arriba y abajo entre columnas distintas, que es lo que fallaba en las seis propuestas: la alineación mueve cada columna por su cuenta. La regla nueva:

> Si `fila(a) < fila(b)`, el centro de `a` nunca queda por debajo del centro de `b`.

Basta con limitar cada columna entre los centros de las demás después de la regresión monótona:

```ts
// y[i]: resultado de la regresión, sin los huecos (off). lo/hi: límites por los centros de otras columnas
lo[i] = max(centros de otras columnas con fila menor) − alto[i]/2 − off[i];
hi[i] = min(centros de otras columnas con fila mayor) − alto[i]/2 − off[i];
for (i hacia abajo)  lo[i] = Math.max(lo[i], lo[i − 1]);
for (i hacia arriba) hi[i] = Math.min(hi[i], hi[i + 1]);
y[i] = Math.min(hi[i], Math.max(lo[i], y[i]));
```

Se parte de una posición que ya la cumple (los nodos entran por fila), y cada vuelta la conserva. 50 estados al azar con semilla (carpetas abiertas y estados de la leyenda quitados), todos con todos **(medido)**:

| | Parejas que cambian | Parejas de estados con algún cambio | Cruces en cerrado / vistas / centradas | Escala de la entrada |
|---|---|---|---|---|
| Solo alinear, como antes | 1.187 de 107.159 | 297 de 1.225 | 17 / 0 / 1 | 23,9 |
| Con el muelle | 47 | 42 | 18 / 0 / 0 | 29,9 |
| **Muelle y filas** | **0** | **0** | 21 / 0 / 0 | 29,8 |

El precio son 3 cruces en una situación que no se enseña. En 200 estados al azar, ninguna caja se solapa ni se sale de su carpeta, y esconder `front` o `back` cambia 0 parejas **(medido)**.

**Antes / Ahora.** `visibles` lleva piezas de las dos versiones y el visualizador aplica `version`. En «Antes», lo que aún no existía deja su contorno a trazos en el suelo (se apaga con `FIGURA.contornoAntes`). En «Ahora», un borrado deja el hueco vacío y suma en el contador de su carpeta. **Los extremos de un paso se pintan siempre**: si no existen en esa versión, contorno, rótulo y número atenuados. Sin esto, las 5 vistas se quedarían sin pasos en «Antes» **(crítica 2)**.

## 5. Flechas

**Qué flechas** (`queFlechas`), en este orden:

1. Relaciones de la `version` y la `lectura`. En ejecución, `inverso` se da la vuelta y `no` se quita.
2. Si una punta no está en `visibles`, se sigue por lo escondido hasta la siguiente visible: `aTrazos`. Se omite si ya hay una directa.
3. **Después** se aplican los grupos, sobre las puntas resultantes. Al revés, pasar por un controlador con `usecase` escondido no enseñaría la flecha a trazos a `MunicipioService`; así, sí **(medido)**.
4. Cada punta sube a la carpeta cerrada que la contiene, o a la carpeta nombrada en `toca`. Si coinciden, no hay flecha.
5. Se juntan las de iguales puntas dentro de su grupo. Una flecha que ya está en un grupo anterior no se repite. `ciclo` se mira en todas las relaciones de la lectura, no solo en las del grupo, para que no cambie al pasar el ratón.

`pasos` y `extra` solo pasan por el 4 y el 5. Un paso con una punta escondida no lleva flecha.

**Los números salen de los pasos, no de las flechas.** Cada paso se apunta en lo que se ve de su destino. Con `back` cerrado sale `3–8` en «Listado por páginas» y `3–9` en los dos recorridos; el paso 1, que no tiene `de`, numera su destino **(medido)**.

**Por dónde van** (`trazar`): la cuadrícula de `colocar.mjs`, con celda de 0,2 y cuatro cambios:

1. **Sombra exacta**, en lugar de la caja con tope de 1,6. La usan el coste, la punta y las medidas:

   ```ts
   /** El suelo (x, y) se ve donde (x+t, y+t) a altura t: está tapado si algún t cae dentro del edificio. */
   const tapa = (v: Caja, alto: number, x: number, y: number) =>
     Math.min(alto, v.x + v.w - x, v.y + v.h - y) > Math.max(0, v.x - x, v.y - y);
   ```

2. **A\***, con un montículo en arrays tipados.
3. **La punta retrocede** hasta salir de la sombra de su propio destino.
4. **Se traza por turnos**: pasos, `extra` y cada grupo en su orden; dentro del turno, de corta a larga. Las de un turno no ven las siguientes. Con una pieza seleccionada y el ratón en otra, cambiaba el camino de alguna flecha de la selección en 165 de 462 parejas; por turnos, en **0 de 462** **(medido)**.

Coste de la sombra **(medido)**; cruces en cerrado / vistas / centradas y tapado en vistas / centradas. Con 0: 18/0/1 y 24,9/43,8. Con 1,6: 20/0/0 y 6,9/21,1. **Con 3: 21/0/0 y 2,7/11,8.** Con 5: 18/1/1 y 1,2/8,3.

**Trazar al pasar por un nodo**, en Node **(medido)**. En la entrada (19 figuras), mediana 2 ms y peor 8; con todo `back/territorio` (79), 3 y 117; con dos niveles enteros (83), 8 y 103; con todo abierto (202), 9 y 340.

Pasar por una carpeta **abierta** enseña las flechas de la carpeta, no las de cada pieza suya. Sin eso, `front` llegaba a 155 flechas y 4 s **(crítica 3)**. Además, `pasar` se avisa tras 60 ms en el mismo nodo. Con celda de 0,3 los peores casos bajan a la mitad: es la salida si en un equipo lento se nota.

## 6. Pintado, rótulos, cámara, ratón y teclado

**Orden de pintado:** carpetas de fuera adentro, con su nombre en el suelo → contornos de «Antes» → flechas → edificios por `x + y` → las mismas flechas al 25 %, sin eventos → píldoras → botones → líneas guía → rótulos → ficha. Un edificio tapa la flecha que pasa por detrás, pero se sigue viendo por dónde va. Mirado en cuatro capturas. Todas las piezas son 1×1 y no se solapan, así que `x + y` es un orden exacto.

**Rótulos.** Se prueban posiciones de cerca a lejos, en ocho direcciones, y se coge la más barata.

Prioridades, y hasta dónde se alejan: 0, pasos (400 px); 1, seleccionado, `marcas` y puntas de una flecha `comparar` (150); 2, carpetas cerradas y abiertas cuyo nombre no cabe en el suelo (150); 3, nuevo, cambiado y borrado (70); 4, receta y sin cambios (70); 5, apagados (70).

- **Nunca se pisan**: otro rótulo, un botón, la punta de una flecha de paso. El número va **dentro** del rótulo, así que nadie puede taparlo. Se evitan pagando 25 px: los tejados de otras piezas.
- El tope de 40 cuenta solo las prioridades 3 a 5 y solo lo que cae en la ventana: acercarse devuelve los nombres (crítica 3).
- Si un paso no cabe ni a 400 px, retira el rótulo que estorbe de menos prioridad **(supuesto: no ha hecho falta nunca)**.
- El borde del rótulo cambia de trazo según el estado: el color no es la única señal.

Con el ancho real de la letra en Chromium y botones, números, marcas y puntas a la vez; suma de las 13 vistas **(medido)**:

| Mapa | Dónde se da | Puestos | Perdidos | De prioridad 0 o 1 | Con guía | Solapes |
|---|---|---|---|---|---|---|
| 1012×814 | 1600×900, panel de 352 | 216 | 0 | 0 | 17 | 0 |
| 944×814 | 1600×900, con captura | 214 | 2 | 0 | 15 | 0 |
| 692×714 | 1280×800, panel de 352 | 238 | 15 | 0 | 75 | 0 |
| 624×714 | 1280×800, con captura | 237 | 28 | 0 | 97 | 0 |
| 580×330 | Al ver código, sin `compacto` | 267 | 56 | 0 | 142 | 0 |

En el mapa de entrada salen los 17 en los cuatro primeros tamaños. Los perdidos son de prioridad 3 a 5, salvo 3 carpetas a 580×330.

**Los rótulos se colocan con la geometría y la cámara, no con el ratón.** Las flechas del ratón van por debajo de ellos. Las píldoras con el número de relaciones buscan sitio después, y si no caben no salen **(supuesto)**.

**Ficha.** El nodo `resaltado` o con el foco lleva una ficha: nombre, estado con palabras y `+87 −0`; en una carpeta, sus contadores. Se coloca la última, puede tapar otros rótulos pero no uno con número, y no mueve nada. Es donde se ve el número exacto que el logaritmo esconde, y el nombre de lo que no ha cabido **(supuesto)**.

**Botones.** (−)/(+) siempre, en la esquina cercana; (◎) y (✕), en la carpeta `resaltado`, `seleccionado` o con el foco. Con carpetas anidadas los (−) quedan en escalera y no se pisan en las capturas a 1012 px; a 624 px dos se montan a medias. Regla: si dos quedan a menos de 18 px, el de dentro se corre por su borde derecho.

**Cámara.** Es interna; la app solo manda `encuadre`. Arrastrar desplaza y la rueda acerca hacia el cursor (8 a 110; 46 de máximo automático).

- Si cambia `encuadre` o la app llama a `encuadrar()`, se encaja siempre.
- Si cambian las cajas o el tamaño y la persona **no** ha tocado la cámara, se encaja.
- Si la ha tocado, se conserva la escala y **el nodo pulsado se queda en el mismo punto de la pantalla** (medido al abrir `back/territorio`: su esquina no se mueve). Si ya no existe, la cámara no se toca.

**Animación.** 250 ms, `k²(3−2k)`, cajas y cámara a la vez; lo nuevo crece desde su carpeta. Las flechas y los rótulos se quitan al empezar y salen al acabar. Un `mostrar` a mitad parte de donde esté. Con `prefers-reduced-motion`, sin animación **(supuesto)**.

**Ratón.** Como se repinta entero, no se usa `click` ni `pointerover`:

- Pulsar: `pointerdown` y `pointerup` sobre el mismo `data-id`, moviéndose menos de 5 px. Cuatro de cuatro clics con un repintado en medio **(medido)**; con `click` se perdían dos de cuatro (crítica 4).
- Pasar: el nodo sale de `elementsFromPoint`, **saltándose las flechas**, y solo avisa si cambia. Con el ratón quieto 1,5 s sobre una carpeta abierta con 7 flechas, un solo aviso **(medido)**; sin eso, 24 (crítica 4).
- Las flechas llevan un trazo transparente de 12 px, que solo cuenta al pulsar.

**Teclado.** El `<svg>` es una sola parada de Tab, con `role="application"` y `aria-activedescendant`. Los nodos llevan `role="button"`, `aria-label` y un `id` del DOM por número, porque los del grafo llevan `/`. Se aparta del diseño («Tab y flechas») a propósito: 156 paradas de Tab atrapan. Va al registro. Sin probar con un lector de pantalla.

Flechas: foco al nodo más cercano en esa dirección de la pantalla, y avisa `pasar`, así que salen sus flechas y su ficha. Intro: `pulsar`. `+` y `-`: `abrir` y `cerrar`. `c` y Supr: `centrar` y `esconder`. Escape no se captura: es de la app.

## 7. La API

```ts
function crearVisualizador(contenedor: Element): Visualizador;

interface Visualizador {
  cargar(grafo: Grafo): void;                       // calcula el orden; síncrono
  mostrar(estado: EstadoMapa): void;                // siempre completo
  encuadrar(): void;                                // vuelve al encuadre del estado tras mover la cámara
  alAvisar(f: (aviso: Aviso) => void): void;
  destruir(): void;
}

interface EstadoMapa {
  version: "antes" | "ahora";
  abiertas: Id[];
  visibles: Id[] | null;                            // piezas, de las DOS versiones
  apagados: Id[];
  seleccionado: Id | null;
  resaltado: Id | null;                             // bajo el ratón o bajo una zona de la captura
  flechas: { lectura: "dependencia" | "ejecucion"; grupos: Grupo[] } | null;
  extra: { de: Id; a: Id; papel: "acompaña" | "comparar" }[];
  pasos: { de: Id | null; a: Id; vuelta?: boolean }[];
  pasoActual: number | null;                        // posición, desde 0
  rotulos: Record<Id, string>;
  marcas: Record<Id, string>;
  encuadre: "todo" | Id[];
  compacto: boolean;                                // al ver código: solo el rótulo del seleccionado o del paso, sin botones
}

type Grupo =
  | { toca: Id[] }                                  // sale de ellos O llega a ellos. Una carpeta cuenta como una sola punta, aunque esté abierta
  | { de: Id[] | null; a: Id[] | null };            // las dos cosas a la vez; hasta cada pieza que se vea

type Aviso =
  | { accion: "pulsar" | "pasar"; id: Id | null }   // null: el fondo, o que el ratón sale
  | { accion: "abrir" | "cerrar" | "centrar" | "esconder"; id: Id }
  | { accion: "pulsar-flecha"; de: Id; a: Id }
  | { accion: "pulsar-paso"; paso: number };        // posición, desde 0
```

`Orden` y `calcularOrden` salen de la API: la app no tiene que saber que existen, ni enseñar «Calculando…».

| Cambio respecto al diseño | Por qué |
|---|---|
| `grupos`, con `toca` | «Las que tocan X» no se podía decir. (◎) en `api` es `{toca: ["front/api"]}`: **9 flechas y 0 cruces**, en vez de 27 y 71 yendo a cada pieza (medido) |
| El orden de los grupos es el de trazado | La app pone la selección primero y el ratón después: por eso no saltan |
| `resaltado` | Una zona de la captura enciende su pieza sin seleccionarla. La app lo devuelve al recibir `pasar` y no lo lleva a la URL |
| `encuadrar()` | Después de arrastrar, mandar el mismo `encuadre` no cambia nada |
| `compacto` | El mapa pequeño al lado del código |
| `Aviso` como unión, `paso` número, `pulsar` con `null` | El compilador comprueba cada caso; pulsar el fondo quita la selección |

Lo que el visualizador **deduce**, sin campo nuevo:

- En una vista, si hay `pasos` y además `flechas`, los pasos se atenúan.
- Un paso cuyo destino no existe en `version` va atenuado.
- La pieza que es punta de una flecha `comparar` y no de un paso va en gris y conserva su rótulo. Encender la comparación del paginado añade 8 piezas y no cambia ninguna de lado **(medido)**.
- Pulsar un rótulo «3–8» avisa el primero; si el actual ya está dentro, el siguiente.

**Errores.** Un `id` desconocido en el estado se ignora con `console.warn`: viene de la dirección y un enlace viejo no puede dejar la página en blanco. En el grafo sí es un error con su nombre.

**Cambios al JSON del grafo: ningún campo.** Se necesita que el escáner valide que `de` y `a` son piezas, que `flujo` y `en` están siempre, y que los `id` son únicos. `igual` y `borrado` son ids de estado fijos: los usa el contador de una carpeta.

## 8. Compilar, probar y medir

**Dependencias de ejecución: ninguna.** De desarrollo, `typescript`, `esbuild` y `playwright`, en un solo `human-code/lib/package.json` compartido con la app. El visualizador no se compila aparte: la app lo importa y esbuild lo mete en la plantilla.

Los tests corren sobre los `.ts` sin compilar, con `node --test` (Node 24; así ha corrido el prototipo). Exige `"type": "module"`, imports con `.ts` y, en `tsconfig`, `strict`, `noEmit`, `erasableSyntaxOnly` y `allowImportingTsExtensions`.

| Parte | Cómo se prueba | Receta |
|---|---|---|
| `orden` | Cadena, ciclo, columna de 9, sueltos, `inverso`; barajar da lo mismo; las cuatro capas del back | `test-offline-fast` |
| `colocar` | 50 estados al azar con semilla: nada se solapa ni se sale, **0 parejas cambian**. Quitar `front`. Cambiar `version` o `flechas` da cajas idénticas | fast |
| `flechas` | Las dos lecturas de `ComprobadorUsuario`; juntar; ciclo; a trazos con grupo; `toca` una carpeta abierta; `3–8`; un paso sin `de`; un paso en «Antes» | fast |
| `trazar` | Ninguna pisa un edificio; `tapa` con casos a mano; los caminos de la selección son iguales con y sin ratón | fast |
| `rotulos` | Las 13 vistas a 1012×814 y a 624×714: 0 solapes y ninguno de prioridad 0 o 1 perdido | fast |
| `dibujar` | Alturas 0,90 / 1,42 / 2,86; «45 de 45»; escapa `<`. Sin comparar imágenes: estorbaría a cada retoque | fast |
| `visualizador` | `prueba.html` en Chromium: `mouse.down`, espera y `mouse.up`; ratón quieto, un aviso; pasar no cambia rótulos ni cámara; abrir con zoom; teclado; consola limpia | `test-offline-slow` |

**`medir.ts`**, puro y con las mismas funciones que la página:

```ts
interface Medidas {
  cruces: number; largo: number;                 // pares de tramos que se cortan; suma de tramos
  pisadas: number;                               // flechas que entran en la base de un edificio o carpeta cerrada ajenos
  tapado: number;                                // largo de flecha con tapa() cierto, cada 0,05
  cambianDeLado: number;                         // parejas de hermanos, en x o en y, entre cada dos estados
  tejadosTapados: number;                        // edificios con más de la mitad del tejado oculto
  rotulosTapados: number;                        // rótulos que pisan otro, un botón o una punta de paso
  rotulosPerdidos: number[];                     // por prioridad
}
```

Casos: cerrado, `api`, las 13 vistas, centrarse en cada carpeta, todo abierto y los 50 estados al azar. `node medir.ts` imprime la tabla y la compara con la última guardada; con `--svg <carpeta>` deja los dibujos (idea de la 4).

**Qué hace fallar el test:** solo las reglas de verdad: 0 en `pisadas`, `cambianDeLado` y `rotulosTapados`, y ningún paso perdido. Cruces y largo se imprimen y solo fallan si se duplican. Un límite ajustado rompería los tests con cada retoque de huecos que pida la persona.

**Volver a medir, caso a caso** (punto 4 de la aceptación) **(medido)**. En cerrado / paginado / `api`: cruces 21/0/0 (el listón del diseño, con las figuras viejas, era 22/0/0), sobre edificios 0/0/0 (igual), largo 211/48/47 (era 193/39/47) y parejas que cambian de lado 0 entre 50 estados (era 0 entre 3 casos). Los casos se han rehecho, así que no son idénticos. Empeora algo el largo en dos de los tres: es lo que hay que apuntar en el registro.

## 9. Dónde se toca cada cosa

```ts
// ajustes.ts, con los valores medidos
export const FIGURA = { lado: 1, base: 0.9, porLineas: 0.5, carpeta: 0.3, cerrada: 2, contornoAntes: true };
export const alturaDe = (lineas: number) => FIGURA.base + FIGURA.porLineas * Math.log10(1 + lineas);
export const HUECO = { x: [2.2, 1.7, 1.5, 1.2, 1, 1], y: [2.8, 1.1, .8, .7, .7, .7],   // por profundidad
                       borde: .45, arriba: .35, nombre: .85, muelle: .05 };
export const ORDEN = { porColumna: 4, barridos: 12, implementa: 3, abre: 2, soloTipo: .1 };
export const COSTE = { celda: .2, girar: .9, cruzar: 1.6, encima: 1.2, sombra: 3, pisar: 6 };
export const ROTULO = { alto: 22, letra: 13, maximo: 40, lejos: [400, 150, 150, 70, 70, 70], tejado: 25 };
export const MOVIMIENTO = { ms: 250, espera: 60, arrastre: 5, escala: [8, 110], encaje: 46 };
```

| La persona pide | Dónde | Qué pasa (medido) |
|---|---|---|
| Edificios más o menos altos | `FIGURA.porLineas`, `alturaDe` | De 0,3 a 1,2 siguen los mismos cruces; como mucho 1 tejado medio tapado |
| Más o menos aire | `HUECO` | ×0,8: 2 cruces al centrarse. ×1,25: 13 % más de largo al centrarse |
| Colores; carpeta cerrada mayor o más alta | `COLOR`, `FIGURA`. Los colores de estado, en `estados` del JSON | |
| Flechas que rodeen o crucen menos | `COSTE` | Tabla del apartado 5 |
| Otro trazado; curvas, grosor, trazos | `trazar.ts` entero; `camino()` y `estiloDe()` en `dibujar.ts` | |
| Otra figura (tejado, ventanas) | `dibujar.ts`, `edificio()` o `superficie()`. Si tapa distinto, también `tapa` | |
| Qué rótulos salen, cuántos y qué dicen | `rotulos.ts`, `prioridad()`, `textoDe()` y `ficha()`; límites, en `ROTULO` | |
| Qué queda cerca de qué | `ORDEN` | Recoloca el mapa |
| Otro botón | `dibujar.ts`, `botones()`, y una `accion` en `Aviso` | |

Después de un retoque, `node medir.ts` dice si ha empeorado algo.

## 10. Lo que no se ha comprobado

- **Una sola rama.** Cambiando solo los nombres de las cosas, «cerrado» da de 17 a 24 cruces **(medido, 12 intentos)**: diferencias de 3 o 4 entre algoritmos no significan nada.
- `flujo` real. Al tener el `grafo.json` de verdad se repite la tabla del apartado 1 antes de dibujar nada.
- Sin construir: ficha, píldoras, animación, teclado, correr los botones, «Antes», contornos, atenuados, `compacto`, y `ciclo` mirado en toda la lectura.
- `tapado` se mide en el suelo. Un rótulo puede tapar un trozo de flecha sin número.
- Firefox y Safari. Más de dos raíces.
- A 624 px de ancho el mapa va a escala 11-13 y cerca del 40 % de los rótulos llevan guía: se lee, pero apretado. Lo arregla la app dando más ancho, no la colocación.

## 11. Qué ha cambiado y por qué

**Fallos ciertos, arreglados**

| Fallo (crítica) | Arreglo |
|---|---|
| «0 cambian de lado» era falso (1, y en las demás 2, 4, 5 y 6) | Filas fijas: 0 por construcción, y medido en 50 estados. Ninguna otra propuesta lo garantiza |
| Esconder `front` daba la vuelta a `back` (1 y 5) | La U sale del orden, no de lo visible |
| 27 flechas al centrarse en `api` (1) | `toca`: 9 flechas. Viene de `enCarpeta` (4), `juntarEn` (2), `juntas` (5) y `juntar` (6); va por grupo, como en la 4, para no cambiar las flechas de la selección |
| Números perdidos al cerrar `back`, y el paso 1 sin sitio (1) | `numerosDe`, aparte de las flechas. Idea de la 3 y la 6 |
| `afina` no compensaba (1) | Fuera, y con él la caché y el «Calculando…». Como en la 2 y la 4 |
| `version` podía mover el mapa, y no se decía que el orden va en lectura de ejecución (1) | Fuera de la clave; escrito, y probado con `implementa` en el sentido nuevo |
| Faltaban `resaltado`, la ficha y los pasos en «Antes» (1, 2, 4, 5) | `resaltado` (5 y 6), ficha y reglas deducidas |
| Filtrar antes de seguir lo escondido (1 y 2) | Se sigue primero |
| Las flechas de la selección saltaban al pasar (2, 5 y 6) | Turnos: de 165 a 0 de 462 |
| Los rótulos podían moverse al pasar (1 y 3) | Se colocan sin las flechas del ratón; comprobado en Chromium |
| La cámara se perdía en cada (+) (1, 4 y 5) | Ancla en el nodo pulsado, como en la 6, y `encuadrar()`, de la 3 |
| Parpadeo sobre una flecha (4); `papel` mezclaba cosas (3) | `elementsFromPoint` sin flechas; `papel`, `http` y `ciclo`, separados |
| Más de 40 rótulos en `back/territorio` (3) | El tope cuenta solo la ventana y nunca las carpetas |
| Rótulos probados sin números ni botones, y solo en grande (1 y 5) | Medidos con todo, en Chromium y a 5 tamaños |

**De otras propuestas, además:** el muelle (5), `compacto` (2) y `medir --svg` (4). **Propio de esta versión:** las filas fijas y `toca`.

**Lo que mantengo, con su motivo**

- **Flechas bajo los edificios y repetidas al 25 %**, no encima de todo como la 6: encima parece que trepan por la fachada.
- **`x + y` para ordenar los edificios.** La crítica 6 exige un orden topológico, pero es para cajas de tamaños distintos y suelos a distinta altura. Aquí las piezas son todas 1×1 y el suelo, plano.
- **Sombra a 3**, no a 1,6 como la 3 y la 4: con el orden nuevo ya no cuesta cruces en lo que se enseña, y tapa la mitad.
- **Contorno en «Antes»**, aunque la crítica 4 pide el hueco vacío: `objetivo.md` lo señala como lo que hace ver que todo sigue en su sitio. Se apaga con un ajuste.
- **No guardar el orden entre generaciones**, aunque la crítica 6 tiene razón en que «por rama» es «por grafo»: está medido, dicho y pendiente del registro.
- **Barridos de baricentro**: antes dije que sobraban. Era cierto solo con `afina`; sin él bajan de 26 a 21 cruces, así que vuelven.
