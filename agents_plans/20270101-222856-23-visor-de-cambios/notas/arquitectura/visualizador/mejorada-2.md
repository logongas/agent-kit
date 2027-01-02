# Propuesta 2, mejorada: arquitectura del visualizador

**Lo que decide**

1. **Sin ELK y sin nada en Python.** El orden lo calcula la página al abrirse con un Sugiyama propio: 7 ms en Chromium y 4 KB. `Orden` y `calcularOrden` salen de la API.
2. **Cada carpeta es una rejilla.** El orden da a cada nodo una columna **y una fila** fijas, y colocar es sumar anchos y altos. Así nada cambia de lado, ni en horizontal ni en vertical, por construcción. Ninguna otra propuesta lo consigue.
3. **Las posiciones dependen solo de `abiertas` y `visibles`**: ni de la versión, ni de las flechas, ni del ratón.
4. **Las flechas se trazan por turnos.** Las que ya se ven no se mueven al pasar el ratón.
5. **Casi todo es puro**: de `EstadoMapa` a textos SVG por capas. Un solo fichero toca el DOM.

**(medido)**: prototipo en TypeScript rehecho para esta versión, con los datos de la rama 23 sacados de `prototipo.html`, en Node 24 y Chromium sin ventana con `file://`. Ya está borrado; lo que no se deduce del texto está en el apartado 3 como código. **(supuesto)**: sin comprobar. **(críticas)**: lo midió el autor de una crítica.

## 1. Dónde se calcula el orden

| | ELK (`elkjs` 0.12.2) | Propio |
|---|---|---|
| Peso minificado / gzip | 1.496.469 / 451.185 B | 4.048 / 1.973 B |
| Visualizador de prueba entero, sin ELK | | 19.868 / 9.408 B |
| Ordenar la rama 23 | 0,3-0,4 s; con el repaso de la referencia, 2-3,5 s (críticas) | **7 ms** en Chromium; 4-9 en Node |
| Con `file://` | Funciona en el hilo principal, bloqueándolo | Síncrono, menos de un fotograma |
| Licencia | EPL-2.0 o GPL-3.0 | la del kit |

Pesos y tiempos propios, **(medido)**. Con la rama copiada dentro de sí misma: 406 nodos, 5 ms; 810, 9; 1.618, 19. Lo que crece es una carpeta plana enorme: 100 hijos, 117 ms; 200 hijos y 600 relaciones, 0,8 s **(medido)**. Barajando nodos y relaciones sale igual 50 de 50 veces **(medido)**.

### Calidad, con las figuras nuevas (medido)

Cada celda es cruces / largo / largo tapado por un edificio ajeno. Mismo trazado en todas. «Alineada» es la colocación de la referencia, tirando de todas las relaciones visibles.

| | ELK + alineada | Propio + alineada | ELK + rejilla | **Propio + rejilla** |
|---|---|---|---|---|
| Cerrado, 32 flechas a la vez | 18 / 232 / 3 | 18 / 232 / 3 | 20 / 224 / 0 | **20 / 224 / 0** |
| Paginado | 0 / 46 / 2 | 0 / 49 / 0 | 0 / 45 / 3 | **0 / 49 / 2** |
| `api` centrada, 9 flechas | 1 / 78 / 3 | 0 / 75 / 4 | 0 / 56 / 3 | **0 / 56 / 3** |
| Las 5 vistas con pasos | 0 / 184 / 11 | 0 / 186 / 9 | 0 / 191 / 10 | **0 / 195 / 8** |
| Centrado en cada una de 44 carpetas | 3 / 1.044 / 27 | 4 / 1.039 / 26 | 1 / 1.040 / 13 | **0 / 1.043 / 13** |
| Cada una de las 156 piezas | 20 / 3.990 / 213 | 26 / 3.967 / 210 | 17 / 4.227 / 146 | **12 / 4.203 / 153** |
| Flechas que pisan un edificio | 0 | 0 | 0 | **0** |
| Parejas que cambian de lado, 60 estados al azar entre sí | 3.156 de 125.965 | 2.099 | 0 | **0** |
| Escala del mapa al abrir (1012×800) | 27,4 | 27,4 | 34,9 | **34,9** |
| Escala media de las 13 vistas (692×714) | 19,4 | 20,1 | 18,7 | **18,7** |

- Los 60 estados abren carpetas al azar y la mitad esconde además el 40 % de las piezas. Con la alineación, 789 de las 1.770 comparaciones cambian algo de lado.
- **Precio de la rejilla**: las flechas de una pieza son un 6 % más largas y las vistas salen un 7 % más pequeñas. A cambio tapa menos, cruza menos y el mapa de entrada sale un 27 % más grande.
- **¿Casualidad de esta rama?** En 20 grafos quitando el 30 % de las piezas, con rejilla: 1.631 cruces el propio y 1.604 ELK (con una pasada de repaso); gana en 9 y pierde en 11 **(medido)**. Es **parecido** a ELK, no mejor. No justifica 1,5 MB.

### Opciones descartadas

- **ELK en la página**: 1,5 MB por HTML para la misma calidad.
- **En Python, guardado en los datos**: ahorra 7 ms a cambio de un campo más en el contrato y de volver a escanear para cambiar un peso.
- **Repaso (`afina`)**: no hace falta. Con la rejilla, los casos que se ven quedan en 0 cruces, y quitarlo elimina la caché y el «Calculando…».

### Qué quiere decir «una vez por rama»

Es una vez **por grafo**: dentro de un HTML no cambia nunca. Si el agente sigue trabajando y se vuelve a generar, puede cambiar. Con 1 pieza distinta se mueve algo de lado en 8 de 20 intentos (85 parejas de 9.120); con 8, en los 20 **(medido)**. La crítica 6 tiene razón en que hay que decirlo. Propongo aceptarlo y **apuntarlo en `registro.md`**, porque afecta a la decisión 18. Si molesta, el sitio es un segundo parámetro de `ordenar` con las columnas y filas anteriores.

## 2. Módulos

```
human-code/lib/visualizador/
├── index.ts          exporta crearVisualizador y los tipos de la API
├── tipos.ts          la API y las formas que cruzan módulos
├── ajustes.ts        TODOS los números y colores que la persona querrá tocar
├── orden.ts          columna y fila de cada nodo en su carpeta
├── colocar.ts        orden + abiertas + visibles -> caja de cada nodo
├── flechas.ts        qué flechas hay, qué números llevan los pasos
├── rutas.ts          por dónde va cada flecha; tapa()
├── camara.ts         proyección, encajar, mover, acercar
├── rotulos.ts        qué rótulos salen y dónde; la ficha
├── figuras.ts        edificio, losa, flecha, rótulo, botón -> texto SVG
├── escena.ts         une lo anterior: capas de texto SVG en su orden
├── visualizador.ts   lo único que toca el DOM: capas, animación, ratón, teclado, avisos
├── medir.ts          las medidas (solo desarrollo y tests)
├── prueba.html       página mínima con el visualizador y el ejemplo, sin app
└── tests/
```

Funciones sueltas y un cierre en `visualizador.ts`: sin clases, sin eventos internos. El índice del árbol (`hijos`, `ruta`, `piezas`) va en `lib/grafo`, porque la app también lo usa (de la 1, la 3 y la 6).

```ts
type Id = string;
type Punto = [number, number];
interface Sitio { columna: number; fila: number }                         // dentro de su carpeta
interface Caja { x: number; y: number; w: number; h: number; clase: "pieza" | "abierta" | "cerrada" }
interface Flecha {
  de: Id; a: Id;                        // lo que se ve: pieza, carpeta cerrada o carpeta nombrada en el grupo
  papel: "relacion" | "paso" | "acompaña" | "comparar";
  turno: number;                        // orden de trazado (apartado 4)
  cuantas: number; ciclo: boolean; http: string[]; trazos: boolean; vuelta: boolean; apagada: boolean;
  pasos: number[];
}
interface Escena { suelo: string; flechas: string; edificios: string; encima: string; rotulos: string; botones: string }

// orden.ts
ordenar(a: Arbol, rel: Relacion[]): Map<Id, Sitio>
capas(ids: Id[], aristas: Aristas): Id[][]                 // lo que se cambiaría por otro algoritmo
// colocar.ts
colocar(a: Arbol, sitio: Map<Id, Sitio>, abiertas: Set<Id>, seVe: (id: Id) => boolean): Map<Id, Caja>
// flechas.ts
elegirFlechas(a: Arbol, rel: Relacion[], e: EstadoMapa): Flecha[]
numerosDePasos(a: Arbol, e: EstadoMapa): Map<Id, number[]>               // "3–8" se escribe al pintar
// rutas.ts
trazar(cajas: Map<Id, Caja>, f: Flecha[], alto: (id: Id) => number, previas?: Punto[][]): (Punto[] | null)[]
tapa(v: Caja, alto: number, x: number, y: number): boolean
// rotulos.ts
pedirRotulos(...): Peticion[]
ponerRotulos(p: Peticion[], duros: Rect[], blandos: Rect[], zona: Rect, yaPuestos?: Rotulo[]): { puestos: Rotulo[]; perdidos: Peticion[] }
// escena.ts
componer(d: DatosEscena, medirTexto: (texto: string, px: number) => number): Escena
```

`medirTexto` es lo único del navegador que necesita la parte pura: `canvas` en la página y 7,3 px por letra en los tests. `DatosEscena` son cajas, flechas, rutas, rótulos, cámara y estado, sin lógica.

### De `mostrar(estado)` al SVG

| Paso | Cuándo | Coste (medido) |
|---|---|---|
| 1. `colocar` | Cambian `abiertas` o `visibles` | menos de 3 ms |
| 2. `elegirFlechas` y `trazar` | Cambian las cajas, `version`, `flechas`, `extra` o `pasos` | apartado 4 |
| 3. `encajar` | Cambia `encuadre`, o las cajas sin cámara movida a mano | nada |
| 4. `componer` y pintar | Siempre; cada capa se cambia solo si su texto es distinto | 1-7 ms; 11 con todo abierto (1.171 elementos) |
| 5. Animar | Cambian las cajas o la cámara | cuadro de 2 ms; 15 con todo abierto |

Se compara por contenido. **`version` no está en los pasos 1 ni 3**: pasar a «Antes» no mueve nada ni toca la cámara. Todo texto del JSON pasa por `escapar()`.

## 3. Orden y colocación

### `orden.ts`

Por carpeta, con sus hijos ordenados por `id` y las relaciones de **las dos versiones** en lectura de **ejecución** (las `inverso`, dadas la vuelta: sin esto las capas del back salen mal), subidas a los hermanos donde se separan:

1. Peso, entero: `implementa` 30, `abre` 20, resto 10; `flujo: "no"`, 1. Con todos a 10, el paginado pasa de 49 a 68 de largo **(medido)**. Los *mappers* no se tratan aparte.
2. Entre dos hijos manda el sentido con más peso. Otros ciclos: secuencia voraz de Eades.
3. Columna: camino más largo, y 8 pasadas hacia donde menos alarga.
4. Una columna de más de 4 se parte; lo que más tira hacia delante, a la derecha (de la 3 y la 6). Sin esa regla, los cruces de las 156 piezas suben de 12 a 21 **(medido)**.
5. 12 barridos de baricentro; se queda el de menos cruces. Empates, por `id` con `<`, nunca `localeCompare`.
6. Los que no tienen relaciones, en columnas al final.
7. **Filas**: cada nodo se acerca a la fila media de sus vecinos sin adelantar a nadie de su columna, y se redondea a entero.

Sale `controller → usecase → domain → persistence` en `back/territorio` y `app → … → auth, ui → api → util` en `front` **(medido)**. El paso nuevo:

```ts
export function filas(columnas: Id[][], peso: (a: Id, b: Id) => number): Map<Id, Sitio> {
  const todos = columnas.flat(), max = Math.max(...columnas.map(l => l.length)), y = new Map<Id, number>();
  for (const l of columnas) l.forEach((id, k) => y.set(id, k + (max - l.length) / 2));
  for (let v = 0; v < 16; v++) for (const l of v % 2 ? [...columnas].reverse() : columnas) {
    const bloques: { suma: number; n: number }[] = [];              // regresión monótona
    l.forEach((id, k) => {
      let s = 0.5 * (max - 1) / 2, t = 0.5;                         // tira flojo hacia el centro
      for (const j of todos) if (j !== id) { const p = peso(id, j) + peso(j, id); s += p * y.get(j)!; t += p; }
      let b = { suma: s / t - k, n: 1 };
      while (bloques.length && bloques.at(-1)!.suma / bloques.at(-1)!.n > b.suma / b.n) {
        const a = bloques.pop()!; b = { suma: a.suma + b.suma, n: a.n + b.n };
      }
      bloques.push(b);
    });
    let k = 0; for (const b of bloques) for (let i = 0; i < b.n; i++, k++) y.set(l[k], b.suma / b.n + k);
  }
  const sitio = new Map<Id, Sitio>();
  columnas.forEach((l, columna) => {
    let ultima = -Infinity, tope = max - 1;
    const f = l.map(id => ultima = Math.max(ultima + 1, Math.round(y.get(id)!)));
    for (let k = f.length - 1; k >= 0; k--) { f[k] = Math.min(f[k], tope); tope = f[k] - 1; }   // que no se salga
    l.forEach((id, k) => sitio.set(id, { columna, fila: f[k] }));
  });
  return sitio;
}
```

### `colocar.ts`

Recursiva, sin iterar y sin mirar relaciones. Para cada carpeta abierta:

```ts
// ancho de cada columna = el de su mayor ocupante visible; alto de cada fila, igual.
// Una columna o fila sin nadie visible no ocupa. Cada hijo va centrado en su celda.
function pistas(hijos: Medido[], eje: "columna" | "fila", lado: "w" | "h", hueco: number, desde: number) {
  const mayor = new Map<number, number>();
  for (const n of hijos) mayor.set(n.sitio[eje], Math.max(mayor.get(n.sitio[eje]) ?? 0, n[lado]));
  const inicio = new Map<number, number>(); let p = desde;
  for (const k of [...mayor.keys()].sort((a, b) => a - b)) { inicio.set(k, p); p += mayor.get(k)! + hueco; }
  return { inicio, mayor, fin: p - hueco };
}
```

- **Por qué nada cambia de lado**: dos hermanos de distinta fila están siempre en ese orden vertical, abra lo que se abra y se esconda lo que se esconda. Los de la misma fila van centrados uno con otro. En columnas, igual.
- **Raíces en U**: una debajo de otra, alineadas por su borde derecho; las impares, en espejo. El espejo sale de su posición **en el orden**, no entre lo visible: esconder `front` no le da la vuelta a `back`. Con la regla de la referencia cambiaban 18 de 21 parejas; ahora, 0 **(medido)**.
- **Edificio** 1×1, alto `0,9 + 0,5·log₁₀(1 + líneas)`. **Carpeta cerrada** 2×2. Huecos, los de la referencia: ninguna tapa queda escondida más de un 2 %, tampoco con `V4__territorio` ni con todo abierto **(medido)**.
- **Losa**: la cara de arriba en `z = 0` y el canto de 0,3 hacia abajo. Una sola altura para flechas, ratón y rótulos.
- **Antes / Después**: ocupa sitio lo visible de las **dos** versiones. En «Antes», lo que aún no existía deja un contorno tenue a trazos, sin rótulo y sin poder pulsarse. Se puede apagar en `ajustes.ts`: en la rama 23 son 72 de 156 piezas y quizá estorbe. En «Después», lo borrado deja el hueco vacío.
- Una carpeta sin nada visible no se pinta.

## 4. Flechas

`elegirFlechas`, en este orden:

1. Relaciones de la `version` y la `lectura`.
2. **A trazos**: desde cada pieza visible se recorren solo piezas fuera de `visibles`. Si se llega a otra visible sin relación directa, flecha a trazos. Estar en una carpeta cerrada no es estar escondido.
3. `grupos`, mirando los extremos visibles. Filtrar antes que el punto 2 perdería las de trazos.
4. Cada punta sube a lo más concreto que se vea. **Excepción: una carpeta nombrada en `de` o `a` es una sola punta, aunque esté abierta**, y sus flechas de dentro no salen. `api` centrada da 9 flechas y 0 cruces; a cada pieza son 22 y 42 (propuesta 4, confirmado en su crítica).
5. Se juntan las de mismas puntas; en los dos sentidos, `ciclo`. Un paso nunca se junta con una relación.

**Pasos.** Los números salen de `numerosDePasos`, no de las flechas: con `back` cerrado, los pasos 4 a 8 no tienen flecha, pero su rótulo dice `3–8`. Un paso con un extremo escondido no pinta flecha; su número sale si se ve su destino. **En «Antes», un extremo que aún no existía conserva su rótulo y su número, atenuados, y su flecha.** Sin esto se perderían todos los números: en las cinco vistas, ninguno de los destinos existía antes (críticas). Si hay `pasos` y `flechas` a la vez, los pasos se atenúan.

**Trazado**: la cuadrícula de la referencia, con estos cambios.

- **Turnos**: pasos, `extra` y cada grupo en su orden. Dentro de un turno, de corta a larga. Las de un turno no saben nada de las siguientes, así que no se mueven. La app pone primero el grupo de la selección y al final el del ratón. En 858 parejas de seleccionada y nodo bajo el ratón cambia **0** rutas; sin turnos, en 307 **(medido)**.
- **A\*** con arrays tipados (de la 1, la 3 y la 4). Con `previas` solo se trazan las nuevas.
- **Sombra exacta**, la misma función para trazar, acortar la punta y medir:

```ts
/** ¿El edificio tapa este punto del suelo? Un punto a altura t se ve donde el suelo (x−t, y−t). */
export const tapa = (v: Caja, alto: number, x: number, y: number) =>
  Math.max(0, v.x - x, v.y - y) < Math.min(alto, v.x + v.w - x, v.y + v.h - y);
```

- Costes: sombra 1,6 y entrar o salir por detrás, 1 (de la 6). Con sombra 3, lo tapado de las 156 piezas baja de 153 a 92, pero los cruces suben de 12 a 33 **(medido)**. Como lo tapado se sigue viendo tenue, pesa más el cruce.

Tiempo de trazar al pasar por un nodo, en Node **(medido)**:

| Abierto | Celda 0,2: mediana / p90 / máx. | Celda 0,3 |
|---|---|---|
| Entrada | 2 / 8 / 15 ms | 1 / 2 / 2 |
| `territorio` del front | 6 / 19 / 102 | 3 / 8 / 49 |
| Además `api`, `shared/ui` y `back/territorio` (120 nodos) | 10 / 51 / 209 | 4 / 25 / 56 |
| Todo | 15 / 77 / 306 | 6 / 38 / 221 |

La excepción del punto 4 evita los segundos que vio la crítica 3 al pasar por una carpeta abierta: como mucho hay 29 flechas. Celda 0,2 hasta 15.000 celdas y 0,3 a partir de ahí (el corte es supuesto); con ninguna se pisa un edificio. `pasar` espera 60 ms de ratón quieto.

## 5. Pintado, rótulos, cámara y entrada

**Capas**, de abajo arriba: `suelo` (losas por profundidad, contornos) → `flechas` → `edificios` por `x + y`, exacto porque las bases son iguales y no se solapan → `encima` (las mismas flechas al 30 %, y los nombres del suelo) → `rotulos` → `botones`. Visto en capturas: se entiende qué va por detrás y no se pierde.

**Apagados**: 0,15 una pieza y 0,4 una carpeta. Las piezas que son punta de un `extra` `"comparar"` van en gris, pero con su rótulo.

### Rótulos

| Prioridad | Quién | Se aleja hasta |
|---|---|---|
| 0 | Destinos de pasos | 170 px y, si no, donde haya sitio en todo el mapa |
| 1 | Seleccionado, `resaltados`, `marcas` | 140 px y, si no, igual |
| 2 | Carpetas cerradas | 110 px |
| 3 | `nuevo`, `cambiado`, `borrado`, y carpetas abiertas cuyo nombre no cabe en el suelo | 70 px |
| 4 | Lo demás | 50 px |
| 5 | Apagados | 40 px |

- El tope de 40 cuenta **solo lo que cae en la ventana** (crítica 3) y solo frena a las prioridades 3 a 5: una carpeta cerrada nunca pierde «controller · 15 de 15» por él. Acercarse devuelve los que faltaban.
- **Duros**, nunca se pisan: rótulos ya puestos, con su número dentro; puntas de flechas numeradas; botones; nombres del suelo. **Blandos**, se evitan pagando: flechas, píldoras y tapas de edificios. Línea guía si se aleja más de 20 px.
- **Fijos al pasar el ratón**: se colocan con las flechas fijas (pasos, `extra` y todos los grupos menos los nuevos) y no se recalculan al pasar. Las flechas del ratón van debajo.
- **La ficha.** El nodo bajo el ratón o con el foco cambia su rótulo por una ficha: «municipio-listado · Nuevo · +87 −0». Se coloca la última, con los demás quietos; así se leen las líneas exactas y los rótulos perdidos. Probada en todos los nodos de 18 mapas: siempre encuentra sitio a 1012×800 (364) y a 692×714 (417) **(medido)**. El mismo texto va a una zona `aria-live`.
- El borde del rótulo distingue el estado sin color: liso, fino, a puntos, a trazos o sin borde.

Medido con ancho de letra aproximado, sin píldoras ni (◎)/(✕) y con las carpetas abiertas sin sitio en la prioridad 2 (al verlas quitar sitio a las piezas las he bajado a la 3, sin volver a medir), en 18 mapas: la entrada, cerrado con todas las flechas, `api`, `back/territorio` entero, las 13 vistas y el paginado con `back` cerrado.

| Mapa | Rótulos | Perdidos | De ellos, en `back/territorio` entero | Solapados | Números de paso perdidos |
|---|---|---|---|---|---|
| 1012×800 (ventana de 1600×900) | 364 | 46 | 39 | 0 | 0 |
| 692×714 (1280×800) | 417 | 81 | 45 | 0 | 0 |
| 624×714 (1280×800 con captura) | 451 | 99 | 46 | 0 | 0 |

Los demás perdidos son casi todos de prioridad 4. A 580×330, al ver código, se usa `compacto`: solo el rótulo del seleccionado.

### Cámara y animación

- `encajar` deja 30 px de margen y escala máxima de 46. Arrastrar desde 5 px; la rueda, de 8 a 110 hacia el cursor. El visualizador ocupa todo su contenedor; un `ResizeObserver` reencaja si la persona no ha movido la cámara.
- **Con la cámara movida a mano, abrir o cerrar no la quita**: conserva la escala y deja quieto en pantalla el nodo pulsado. Solo la cambian un `encuadre` distinto o `encuadrar()`, que hace falta para «Ver todo» tras arrastrar.
- 250 ms con `k²(3 − 2k)`, cajas y cámara a la vez; lo nuevo crece desde su carpeta. Flechas y rótulos salen al final. Un `mostrar` a medias parte de lo que se ve. Con `prefers-reduced-motion`, sin animación.

### Ratón y teclado

- **Pulsar** se decide con `pointerdown` y `pointerup` sobre el mismo `data-id` y `data-accion`, nunca con `click`. Los cuatro tiempos con los que se perdían clics en la crítica 4 funcionan **(medido)**.
- **Pasar** busca el nodo con `elementsFromPoint`, saltándose las flechas: con ellas el mapa parpadeaba. Con el ratón quieto 1,5 s sobre `front`, un solo aviso, y el suelo y los edificios, idénticos **(medido)**.
- El `<svg>` es una parada de Tab: `role="application"`, `aria-label` y `aria-activedescendant` hacia nodos con `role="button"` y un `id` generado (los del grafo llevan `/`). Se aparta del anexo 2: recorrer 156 piezas con Tab atraparía a la persona. **Va al registro.**
- Las flechas del teclado van al nodo más cercano dentro de 45° en esa dirección. Así se llega a todos los nodos desde cualquiera, en los 16 mapas probados; con un cono más abierto, no **(medido)**. Intro pulsa, `+`/`−` abren y cierran, `c` centra, `Supr` esconde. El foco avisa `pasar`. Escape no se toca.
- (−)/(+) siempre, en la esquina cercana; (◎) y (✕), al pasar o con el foco. Si dos botones se pisan, el segundo se corre por el borde derecho.

## 6. La API

```ts
export function crearVisualizador(contenedor: HTMLElement, grafo: Grafo): Visualizador;

export interface Visualizador {
  mostrar(estado: EstadoMapa): void;                  // siempre el estado completo
  encuadrar(): void;                                  // vuelve al encuadre del estado
  alAvisar(f: (aviso: Aviso) => void): void;          // un solo oyente: la app
  destruir(): void;
}

export interface EstadoMapa {
  version: "antes" | "ahora";
  abiertas: string[];
  visibles: string[] | null;            // piezas de las DOS versiones; null = todas
  apagados: string[];
  seleccionado: string | null;
  resaltados: string[];                 // NUEVO: los enciende la zona de una captura
  flechas: {
    lectura: "dependencia" | "ejecucion";
    grupos: { de: string[] | null; a: string[] | null }[];   // CAMBIA: vale la que cumpla alguno; en orden
  } | null;
  extra: { de: string; a: string; papel: "acompaña" | "comparar" }[];
  pasos: { de: string | null; a: string; vuelta?: boolean }[];
  pasoActual: number | null;            // desde 0
  rotulos: Record<string, string>;
  marcas: Record<string, string>;
  encuadre: "todo" | string[];
  compacto: boolean;                    // NUEVO: el mapa pequeño de al lado del código
}

export type Aviso =
  | { accion: "pulsar" | "pasar"; id: string | null }        // null: el fondo
  | { accion: "abrir" | "cerrar" | "centrar" | "esconder"; id: string }
  | { accion: "pulsar-flecha"; de: string; a: string }
  | { accion: "pulsar-paso"; paso: number };                 // desde 0
```

| Cambio respecto al diseño | Motivo |
|---|---|
| `Orden`, `calcularOrden` y `cargar` desaparecen | Una página tiene un grafo, y ordenar son 7 ms |
| `flechas.grupos` | «Sale de X **o** llega a X». Su orden decide qué se traza primero |
| Carpeta nombrada = una punta | Lo que pide (◎). Es una regla, sin campo nuevo |
| `resaltados`, `compacto`, `encuadrar()` | Zona de captura, mapa pequeño y «Ver todo» tras arrastrar |
| `pulsar` con `null` | Pulsar el fondo quita la selección |
| `pulsar-paso` con número | En un rótulo `3–8`, avisa del siguiente a `pasoActual` si está dentro; si no, del primero |

- `mostrar` ignora un `id` desconocido y lo dice con `console.warn`: un enlace viejo no puede dejar la página en blanco.
- El visualizador enseña la ficha y los botones del nodo bajo el ratón por su cuenta; las flechas las pide la app al recibir `pasar`.

**En el JSON del grafo: ningún campo nuevo.** Exige lo que ya dice el anexo 1 y comprueba `validar`: `flujo` y `en` en todas las relaciones, extremos que sean piezas e `id` únicos. No hay `orden.json`. **En la app**: sin «Calculando…»; `visibles` no se filtra por versión.

## 7. Compilar, probar y medir

**De ejecución, ninguna dependencia.** De desarrollo, `typescript`, `esbuild` y `playwright`, en un `package.json` único en `human-code/lib/`. El visualizador no se compila aparte: la app lo importa y `esbuild` lo mete en `plantilla.html`. Las pruebas puras van con `node --test` sobre los `.ts`; exige `"type": "module"`, imports con `.ts` y `erasableSyntaxOnly`.

| Parte | Prueba |
|---|---|
| `orden` | Cadena, rombo, ciclos de 2 y 3, columna de 9, sueltos, una `inverso`; barajar da lo mismo; las cuatro capas del back con el JSON nuevo |
| `colocar` | Nada se solapa ni se sale; **0 parejas cambian de lado en 60 estados al azar con semilla**, con filtros y sin `front`; igual en las dos versiones |
| `flechas` | `shared` y `trabajador` en las dos lecturas; ciclo; trazos con `grupos`; carpeta nombrada; `3–8` con `back` cerrado; «Antes» conserva los 9 números del paginado |
| `rutas` | `tapa` con casos a mano; ninguna pisa un edificio; añadir un grupo no cambia las anteriores |
| `rotulos` | Ninguno se pisa; pasos y `marcas` salen siempre, también a 624×714; las carpetas, antes que las piezas |
| `escena`, `figuras` | Alturas 0,90 / 1,42 / 2,86; un nombre con `<` sale escapado; sin flechas al abrir |
| `visualizador` | Chromium con `prueba.html` y `file://`: `down`, espera y `up` sobre una pieza; ratón quieto, un solo `pasar`; rótulos quietos; arrastrar; cámara al abrir; teclado; consola limpia |

Todo va en `test-offline-fast`, salvo la última fila, en `test-offline-slow`. Sin comparar capturas píxel a píxel.

**`medir.ts`** usa las funciones de la página y los casos del apartado 1. `node lib/visualizador/medir.ts grafo.json` imprime la tabla; con `--svg <carpeta>` deja los dibujos (de la 4).

| Medida | Cómo | Límite en el test |
|---|---|---|
| Parejas que cambian de lado | Hermanos cuyo orden en x o en y se invierte | 0 |
| Flechas sobre edificios | Muestreo cada 0,05 dentro de una base ajena, también de carpeta cerrada | 0 |
| Rótulos solapados, números tapados | Sobre las cajas finales | 0 |
| Cruces en las vistas con pasos | Tramos que se cortan de verdad | 0 |
| Otros cruces, largo, largo tapado, perdidos, con guía, escala | | Solo se imprimen |

Solo fallan las reglas de verdad. Un tope en cruces o largo rompería el test cada vez que la persona pida más hueco (crítica 3).

**Por dónde empezar**: `orden`, `colocar`, `rutas` y `medir`, repitiendo las tablas con el JSON del escáner nuevo, antes de pintar nada.

## 8. Dónde se toca cada cosa

| Lo que pedirá la persona | Dónde |
|---|---|
| Color de un estado | `estados` del JSON |
| Otros colores y opacidades | `ajustes.ts` → `COLORES` |
| Alturas, tamaño de una cerrada, grosor | `ajustes.ts` → `altura(lineas)`, `FIGURA` |
| Huecos y margen | `ajustes.ts` → `HUECOS`, por profundidad |
| Que una cosa esté en otra columna o fila | `orden.ts`; los pesos y las 4 por columna, en `ajustes.ts` → `ORDEN` |
| Flechas que giren, crucen o se tapen menos | `ajustes.ts` → `COSTES` |
| Curvas, grosor o trazos de una flecha | `figuras.ts` → `flecha()` |
| Qué rótulos salen y cuál manda | `rotulos.ts` → `prioridad()`; tope y distancias, en `ajustes.ts` |
| Qué dice un rótulo o la ficha | `rotulos.ts` → `textoDe()`, `textoDeFicha()` |
| Otra figura | `figuras.ts` → `edificio()`, `losa()`. Si tapa distinto, también `tapa` |
| Otro botón | `figuras.ts` → `botones()` y un caso en `Aviso` |
| Otra disposición de `front` y `back` | El final de `colocar.ts` |
| Duración, zoom, teclas | `ajustes.ts` |

`ajustes.ts` son constantes, cada una con una línea que dice qué hace subirla. Tras tocar huecos, costes o alturas, se lanza `medir.ts`.

## 9. Lo que no se ha comprobado

- «Antes» y sus contornos, los trazos, el gris de «Comparar con…», las píldoras, (◎)/(✕), la cámara a mano, `compacto` y un lector de pantalla. Tampoco los rótulos quietos al pasar, que el prototipo recolocaba.
- `flujo` no está en los datos viejos: se ha tomado `"no"` si el destino es un modelo.
- Una sola rama real y solo Chromium. Los 20 grafos recortados salen de ella.
- El número de columnas sin nada a la derecha de `front` y `back` deja esquinas vacías; en capturas se lee bien.
- Con todo abierto la escala es 7: hay que acercarse. Y con las 32 flechas del mapa cerrado a la vez sigue habiendo maraña, por eso se abre sin ellas.

## 10. Qué ha cambiado y por qué

**Arreglado, porque era cierto**

| Crítica | Cambio |
|---|---|
| 2.1: «Antes» deja una vista sin pasos | Los extremos de los pasos conservan rótulo, número y flecha, atenuados |
| 2.2: parejas que cambian de lado, sin límite en los tests | La rejilla: 0 por construcción, con test. Mi «2 de 491» incumplía la decisión 18 |
| 2.3: las flechas de la selección saltan al pasar | Turnos y `previas`: 0 de 858 |
| 2.4: las carpetas pierden el rótulo por encima de 40 | Prioridad propia, fuera del tope, que ahora cuenta la ventana |
| 2.5: los trazos se pierden si se filtra antes | Nuevo orden en `elegirFlechas` |
| 2.6 y 2.7: ficha y `apagados` sin definir | La ficha, las opacidades y su prioridad |
| 2.8: trazado lento | A\*, `previas`, y una carpeta abierta es una sola punta |
| 2.9: «parecido a ELK» con tres casos | 44 carpetas, 156 piezas y 20 grafos recortados |
| 2.10 a 2.12: paso agrupado, rótulos contradictorios, rol del `<svg>` | Reglas escritas |
| 2.13: prototipo borrado | El código que decide está en el apartado 3 |
| 1.2 y 5.1: esconder `front` voltea `back` (también me pasaba) | El espejo sale del orden |
| 4.1, 4.2, 4.7, 5.3: parpadeo, clics, cámara | `elementsFromPoint`, `pointerup`, cámara que se conserva y `encuadrar()` |
| 6.3: «por rama» es «por grafo» | Dicho, con cifras, y para el registro |

**Cogido de otras**: A\* (1, 3, 4), índice en `lib/grafo` y `prueba.html` (1), partir columnas con criterio (3, 6), una carpeta como una sola punta (4, 5, 6; yo tenía `juntarEn` y ahora es una regla sin campo), `--svg` y pulsar el fondo (4, 5), coste de llegar por detrás (6).

**Mantenido, con pruebas**

- **Sin repaso** (contra la 1, la 5 y la 6): en lo que se ve ya hay 0 cruces.
- **Sombra a 1,6**, no 3 (contra la 1 y la 5): a 3, los cruces de las piezas casi se triplican.
- **Losa hacia abajo**, no carpetas que suben 0,3 por nivel (contra la 5 y la 6): evita rampas y dientes en las flechas.
- **Flechas bajo los edificios y tenues encima** (contra la 6): encima de todo, parece que trepan por la fachada.
- **Contorno de lo que no existía en «Antes»** (contra la crítica 4): hace ver que es el mismo sitio. Queda apagable.
