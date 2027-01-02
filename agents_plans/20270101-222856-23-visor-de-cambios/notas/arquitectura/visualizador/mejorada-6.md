# Visualizador: propuesta 6, mejorada

**En una frase**: funciones puras desde `EstadoMapa` hasta el texto del SVG, un solo fichero que toca el DOM, y el orden calculado en la propia página con un Sugiyama pequeño, sin ELK y sin repaso, en unos 6 ms.

**[M]**: medido el 2-1-2027 con un prototipo nuevo (JavaScript, unas 200 líneas muy apretadas, ya borrado), los datos de `prototipo.html` (156 piezas, 46 carpetas, 399 relaciones), las figuras nuevas, Node 24 y Chromium. **[C]**: medido por otra propuesta o crítica, que se cita. **[S]**: supuesto.

## 1. Dónde se calcula el orden

**En la página, dentro de `cargar(grafo)`, síncrono y en TypeScript.** No hay Worker, ni «Calculando…», ni nada nuevo en el JSON.

| | ELK (`elkjs` 0.12.2) | Propio |
|---|---|---|
| Peso minificado / gzip | 1.496 / 451 KB [C: críticas 3, 5 y 6] | 15 / 7 KB, con colocar, trazar y medir incluidos [M] |
| Ordenar la rama 23 | 0,34 s, y de 2,4 a 3,5 s con el repaso de la referencia [C: crítica 6 y mi primera versión] | 6 ms la primera vez, 2 después [M, Node] |
| 402 / 602 / 802 nodos (la rama repetida dentro de sí misma) | no medido | 4 / 6 / 8 ms [M] |
| Una carpeta plana de 200 hijos y 600 relaciones | no medido | 226 ms [M] |
| `file://` | Bloquea la página; el Worker desde fichero no funciona | Sin problema |

### Calidad [M]

Mismo `colocar` y mismo trazado para todas las filas. Cada celda: cruces / largo / largo tapado por edificios. Flechas que pisan un edificio o una carpeta cerrada ajenos: **0 en todas**.

| Orden | 5 vistas con pasos (42 flechas) | Todo cerrado, las 32 a la vez | 44 carpetas centradas | `api` centrada | Pasar por cada nodo, en 3 estados (429) |
|---|---|---|---|---|---|
| ELK + repaso (`orden.json`) | 0 / 201 / 2 | 19 / 202 / 3 | 1 / 963 / 16 | 0 / 51 / 0,8 | 51 / 5.156 / 49 |
| **Propio** | **0 / 204 / 2** | **20 / 202 / 3** | **1 / 947 / 19** | **0 / 52 / 1,1** | **53 / 5.136 / 59** |
| Propio + repaso corto | 0 / 204 / 2 | 17 / 202 / 3 | 1 / 928 / 22 | 0 / 47 / 3,7 | 59 / 5.108 / 94 |

**El repaso se quita.** Solo mejora «todo cerrado con todas las flechas», que la decisión 27 impide ver, y empeora lo que más se ve, que es pasar el ratón. Además tarda 65 ms aquí y 1,6 s con 802 nodos. En 8 grafos con un 20 % menos de piezas y de relaciones, los cruces de las centradas son 9 sin él y 8 con él.

### Por qué no en Python

Sin repaso, el orden ya no necesita `colocar`, así que mi argumento de antes («habría dos `colocar`») **ya no vale**. Se queda en la página por otros motivos:

- Ahorraría unos 6 ms a cambio de un campo más que escribir, validar y explicar en el JSON.
- Cambiar un peso o el tope por columna obligaría a volver a escanear.
- Quien usa el orden y quien lo calcula están en la misma carpeta y con los mismos tests.

### Qué significa «una vez por rama»

Es una vez **por grafo**, como ya dice el anexo 2 («lo calcula la app al abrirse, una sola vez, y siempre sale igual para el mismo grafo»). Barajando la entrada sale idéntico 50 de 50 veces [M]. Filtrar, abrir o pasar a «Antes» no lo cambia. El HTML lleva dentro su versión del algoritmo: uno ya generado no cambia nunca.

Si el agente corrige algo y se genera **otro** HTML, el grafo es otro y el orden puede variar [M, 30 intentos por fila, todo abierto]:

| Piezas que faltan | Veces que cambia algo | Parejas que cambian | De ellas, de izquierda a derecha |
|---|---|---|---|
| 1 | 9 de 30 | 76 de 13.728 | 4 |
| 3 | 26 de 30 | 205 de 13.470 | 29 |
| 8 | 29 de 30 | 434 de 12.809 | 74 |

Se acepta y **hay que apuntarlo en `registro.md`**. Conservarlo entre generaciones pediría que el escáner leyera el grafo anterior. Si la persona lo echa en falta, la puerta es `cargar(grafo, orden?)`; no se pone ahora porque nadie lo usaría.

### El algoritmo (`orden.ts`)

Por carpeta, con sus hijos y las relaciones de **ejecución** (las `inverso`, dadas la vuelta) de las dos versiones, subidas al hijo donde se separan:

1. Nodos y relaciones se ordenan por `id` con `<`, nunca con `localeCompare`. Los empates, por `id`.
2. Se suman los pesos por pareja. Si hay en los dos sentidos, manda el que más pesa.
3. Ciclos: fila de Eades, y lo que vaya hacia atrás se da la vuelta.
4. Capas por el camino más largo; luego cada nodo va, dentro de su holgura, a donde menos alarga.
5. Ocho pasadas de baricentro.
6. Una capa de más de 4 se parte. **Lo que más relaciones manda hacia delante va en la columna más cercana a lo que usa.**
7. Lo que no se relaciona con nadie, en la última columna.

Pesos: `flujo: "no"` 0,1; `abre` 2; lo demás 1. `implementa` no necesita peso propio: con 1 o con 3 las medidas son iguales salvo ruido [M]. Los *mappers*, tampoco. En `back/territorio` sale controller → usecase → domain → persistence [M]. Solo sumas, restas, productos, divisiones y comparaciones: nada que dependa del navegador.

## 2. Módulos

```
human-code/lib/visualizador/
├── index.ts          lo único que importa la app: crearVisualizador y los tipos de la API
├── tipos.ts          EstadoMapa, Aviso, Caja, Flecha, Ruta, Rotulo, Escena
├── ajustes.ts        TODOS los números y colores que se pueden tocar
├── orden.ts          Grafo -> Orden
├── colocar.ts        orden + abiertas + visibles -> cajas en el suelo
├── flechas.ts        qué flechas salen, las uniones que alinean y los números de los pasos
├── trazar.ts         por dónde va cada flecha
├── geometria.ts      proyectar, encuadrar, tapa
├── rotular.ts        qué rótulos se piden y dónde caben
├── dibujar.ts        Escena -> texto SVG: figuras, flechas, rótulos, botones, ficha
├── visualizador.ts   EL ÚNICO con DOM: recuerda, anima, cámara, ratón, teclado, avisos
├── medir.ts          las medidas; lo usan los tests y `node medir.ts`
└── tests/
```

Todo es puro salvo `visualizador.ts`. El ancho de un texto entra como función: `canvas` en la página, `7,3 px · letras` en los tests. El árbol (`hijos`, `ruta`, `piezas`) sale de `lib/grafo`, porque la app también lo usa. Sin clases, sin eventos internos y sin diferencias entre árboles de figuras.

```ts
// tipos.ts (interno)
export interface Caja { x: number; y: number; ancho: number; fondo: number; figura: "edificio" | "abierta" | "cerrada" }
export type Cajas = ReadonlyMap<Id, Caja>;
export type Punto = readonly [number, number];
export interface Union { de: Id; a: Id; peso: number }            // lo que alinea; nunca se pinta
export interface Flecha {
  de: Id; a: Id;                                                  // ya subidas a lo que se ve
  papel: "relacion" | "paso" | "acompaña" | "comparar";
  turno: number;                                                  // en qué tanda se traza (apartado 4)
  cuantas: number; ciclo: boolean; aTrazos: boolean;
  http: string[];                                                 // las peticiones juntadas; vacío si no es http
  pasos: number[]; vuelta: boolean; atenuada: boolean;
}
export interface Ruta { clave: string; celdas: number[]; puntos: Punto[] }
export interface Camara { escala: number; x: number; y: number; ancho: number; alto: number }
export interface Peticion { id: Id; texto: string; numero: string | null; marca: string | null; prioridad: 0|1|2|3|4|5 }
export interface Rotulo extends Peticion { x: number; y: number; ancho: number; guia: boolean }
export interface Escena { arbol: Arbol; estados: Estado[]; estado: EstadoMapa; cajas: Cajas; camara: Camara;
                          flechas: Flecha[]; rutas: Ruta[]; rotulos: Rotulo[]; foco: Id | null }

// firmas
calcularOrden(arbol: Arbol, relaciones: Relacion[]): Orden;                    // Record<Id, Id[][]>; "" = raíz
unionesVisibles(arbol, relaciones, abiertas, seVe): Union[];                   // flechas.ts
colocar(arbol, orden, abiertas: Set<Id>, seVe: (id: Id) => boolean, uniones: Union[]): Cajas;
queFlechas(arbol, relaciones, estado, cajas): Flecha[];
numerosDe(arbol, estado): Map<Id, string>;                                     // "1 · 4", "3–8"
trazar(arbol, cajas, flechas, previas?: Ruta[]): Ruta[];
proyectar(c: Camara, x, y, z?): Punto;   encuadrar(arbol, cajas, ids: Id[] | "todo", ancho, alto): Camara;
tapa(c: Caja, altura: number, x: number, y: number): boolean;
rotular(escenaSinRotulos, medirTexto): { puestos: Rotulo[]; perdidos: Id[] };
dibujar(e: Escena): string;                                                    // escapa todo texto del grafo
```

### De `mostrar(estado)` al SVG

```
mostrar(e)
 ├ ¿cambian abiertas o visibles?   -> colocar            (version NO está en la clave)
 ├ queFlechas -> trazar(…, previas)                      (solo se trazan las que no estaban)
 ├ ¿cambia encuadre, el tamaño, o las cajas?  -> cámara  (reglas en el apartado 6)
 ├ rotular
 └ dibujar -> svg.innerHTML; si han cambiado cajas o cámara, animado
```

Se compara por contenido, así la app puede mandar un objeto nuevo cada vez. **Se repinta entero siempre**: entre 1,3 y 8 ms, hasta 714 elementos; rotular cuesta de 0,3 a 6 ms, y 12 la primera vez [M, Chromium y Node].

## 3. Colocación

La de `colocar.mjs`, con estos cambios:

- **Edificio de 1×1 y carpeta cerrada de 1,9×1,9.**
- **Un solo suelo.** La cara de arriba de toda carpeta está en `z = 0` y sus 0,3 cuelgan hacia abajo (idea de las propuestas 2, 3 y 4). Se ve igual que apoyar una sobre otra, las flechas no dan saltos y desaparece la altura por nivel. Lo he dibujado con cinco niveles y se lee bien.
- **No recibe las flechas que se pintan**, sino todas las relaciones entre lo que se ve. Con las pintadas, pasar el ratón movería el mapa.
- **No recibe `version`**: coloca lo visible de las dos versiones.
- **El espejo de la U depende del sitio de la raíz en `orden[""]`**, no de las que se ven. Con la regla de la referencia, esconder `front` cambiaba de lado 24 de 27 parejas de `back`; así, 0 [M]. Es el fallo que vio la crítica 5; mi primera versión también lo tenía.
- Las columnas sin relaciones se pegan arriba. Al pulsar la leyenda, las parejas que cambian bajan de 338 a 187 [M].
- Una carpeta sin `orden` es un error con su nombre.

**Alturas.** Con 0,5 por logaritmo, ningún edificio tiene la tapa medio tapada con todo abierto (peor: 20 %); con 0,8 hay uno, y con 1,2, dos [M]. Se quedan 0,5 y los huecos de la referencia.

### «Nada cambia de lado»: qué se garantiza y qué no

- **Por construcción**: de izquierda a derecha entre columnas, y de arriba abajo dentro de una. En 1.000 clics al azar de abrir y cerrar, 0 parejas de hermanos en horizontal [M].
- **No se garantiza**: cuál queda más arriba de dos hermanos de columnas distintas. En esos 1.000 clics pasó en 193, con 214 parejas de 203.557 (0,1 %); siempre las mismas 15. Al quitar o poner un estado de la leyenda, unas 2 parejas por clic [M]. Con `orden.json` de ELK pasa igual o más: es del acercamiento entre vecinos, no del orden.
- El muelle hacia el centro (propuesta 5) lo he probado con fuerzas 0,05 y 0,5: **no lo mejora** [M].

Va a `registro.md`. El test exige 0 en lo primero y pone un límite a lo segundo.

### Antes y Ahora

- En «Antes», lo que aún no existía deja su contorno a trazos en el suelo, sin rótulo ni botones y sin poder pulsarse. Si es una carpeta entera, solo el contorno de la carpeta.
- **Los pasos son la excepción**: sus piezas conservan rótulo y número, atenuados, y su flecha también. Sin esto, la vista «Listado por páginas» se quedaría en «Antes» con 0 de 9 números [C: crítica 2].
- En «Ahora», lo borrado deja su hueco vacío y suma en el rótulo de su carpeta.

## 4. Flechas

**Cuáles salen** (`queFlechas`), en este orden, que importa:

1. Relaciones de la `version` y la `lectura`.
2. **A trazos**: desde cada pieza visible se recorre la lectura solo por piezas que no están en `visibles`; si llega a otra visible sin relación directa, se añade una. Va **antes** de mirar los grupos; al revés, el camino se corta (crítica 2, y era mi fallo).
3. Las que cumplen algún grupo, con sus puntas visibles.
4. Cada punta sube a la carpeta cerrada que la contiene, o a la carpeta nombrada si el grupo lleva `enCarpeta`. Si las dos acaban en el mismo sitio, o una dentro de la otra con `enCarpeta`, no hay flecha.
5. Se juntan las de iguales puntas; si hay en los dos sentidos, `ciclo`.

Los pasos no se juntan con las demás. Un paso puede ser también `http`: conserva su texto. Los números **salen de los pasos, no de las flechas**: con `back` cerrado no hay flecha para los pasos 4 a 8 y el rótulo dice «3–8».

**Al pasar no se mueve ninguna flecha.** Se traza por turnos: 0 pasos, 1 `extra`, y luego cada grupo en el orden en que llega, con `resaltado` el último. Las de un turno no saben nada de las siguientes, así que su camino es el mismo con ratón y sin él: **0 de 5.791 flechas cambiaron en 1.208 combinaciones** de pieza seleccionada y nodo bajo el ratón [M]. Antes cambiaba alguna en 37 de 72 (crítica 6). El resultado depende solo del estado, no de lo que se vio antes.

`previas` es una memoria: si las primeras rutas son las mismas, se reutilizan. El test comprueba que con y sin ella sale lo mismo (así fue en las comprobadas).

**Por dónde van** (`trazar`): cuadrícula de 0,2 con A\* y montón de arrays (idea de las propuestas 1, 3 y 4). Costes: girar 0,9, cruzar 1,6, ir encima de otra 1,2, pisar 6, sombra 3.

- **Sombra**: el punto `(x, y)` está tapado si al avanzar en diagonal se entra en el edificio antes de superar su altura. Sin los topes de 1,6 y 1 de la referencia.
- **Sube de 1,6 a 3**, como en las propuestas 1 y 5: al pasar por cada nodo, el largo tapado baja de 145 a 59, y los cruces suben de 33 a 53 entre 429 flechas [M]. Una flecha que se pierde detrás de un edificio es peor que un cruce. Con 5 baja a 27, con 67 cruces.
- La punta se acorta hasta donde su propio edificio deja de taparla. El origen no se toca: sale de detrás.
- Mi coste `porDetras` se quita: con 0, 1 o 2 sale lo mismo [M].

```ts
/** ¿Tapa un edificio de esta altura el punto (x, y) del suelo? */
export function tapa(c: Caja, altura: number, x: number, y: number): boolean {
  const entra = Math.max(0, c.x - x, c.y - y);
  const sale = Math.min(altura, c.x + c.ancho - x, c.y + c.fondo - y);
  return sale - entra > 0.05;
}
```

**Tiempo de trazar las flechas de un nodo** [M, Node, sin memoria]:

| Mapa | Figuras | Mediana | p90 | Peor |
|---|---|---|---|---|
| Al abrir | 19 | 1 ms | 4 | 4 |
| + todo `features/territorio` | 39 | 5 | 17 | 99 |
| + `api` y `shared/ui` | 60 | 19 | 77 | 155 |
| + todo `back/territorio` | 120 | 11 | 62 | 308 |

Dos reglas lo mantienen ahí: una **carpeta abierta** bajo el ratón se pide con `enCarpeta` (sin eso son hasta 155 flechas y segundos, crítica 3), y `pasar` se avisa tras 60 ms en el mismo nodo. Si en un equipo lento molesta, celda de 0,25: un tercio menos de tiempo, y 66 cruces en lugar de 53.

## 5. Dibujo y rótulos

**De abajo arriba**: carpetas por profundidad y sus nombres → contornos de «Antes» → flechas → edificios por `x + y` → **las mismas flechas al 30 %** → líneas guía, píldoras, rótulos, botones, ficha.

- Las flechas pasan por detrás de los edificios y se intuyen encima (propuestas 1, 2, 4 y 5). Antes las pintaba encima de todo; en el dibujo nuevo se entiende mejor qué va por detrás.
- Con el suelo plano, las carpetas cerradas no tapan nada, y las bases de los edificios son iguales y no se pisan: `x + y` es exacto y sobra el orden «queda detrás», que no era transitivo.

**Prioridad de los rótulos**: 0 pasos; 1 seleccionado, `marcas` y puntas de una flecha `comparar` (en gris); 2 carpetas cerradas, y abiertas cuyo nombre no cabe en el suelo; 3 piezas nuevas, cambiadas o borradas; 4 las demás; 5 apagadas.

- Se prueban sitios de cerca a lejos. **Nunca se pisa** otro rótulo (el número va dentro), la punta de un paso ni un botón. **Se evita** pisar flechas y el centro de la tapa de otro edificio; de la prioridad 2 en adelante, eso último tampoco se permite.
- **Una prioridad 0 o 1 no se pierde nunca**: si no cabe cerca, se busca en todo el mapa. Si ni así, donde menos pise, sin tapar un número.
- **Tope de 40**, contando solo lo que cae dentro de la ventana, así que acercarse devuelve los nombres (crítica 3). Solo afecta a las prioridades 3, 4 y 5.
- **Ya no hay límite por escala.** Mi regla de 14 dejaba mudas 4 de las 8 pantallas a 1280×800, marcas incluidas (crítica 6).

Resultado con anchos de letra reales [M, sin botones ni píldoras]:

| Mapa | 13 vistas: puestos / pedidos | Pasos y marcas perdidos | Al abrir | `api` centrada |
|---|---|---|---|---|
| 944×814 (ventana de 1600×900) | 214 / 216 | 0 | 17 de 17 | 22 de 22 |
| 624×714 (ventana de 1280×800) | 212 / 216 | 0 | 17 de 17 | 21 de 22 |
| 580×330 (al ver código) | 201 / 216 | 0 | 16 de 17 | 21 de 22 |

Con `back/territorio` entero, 38 de 61 a 944×814: los 23 perdidos son de prioridad 3 o más, y salen al acercarse o al pasar.

**Al pasar no salta ningún rótulo**: se colocan sin contar las flechas de `resaltado`; sus píldoras buscan sitio después.

**La ficha** (faltaba; la piden casi todas las críticas): el nodo de `resaltado` o con el foco enseña, encima de todo y sin recibir el ratón, «municipio-listado · Nuevo · +87 −0». La pinta el visualizador, que sabe dónde cabe. Es donde se leen las líneas exactas, el estado en palabras y el nombre que no cupo. El borde del rótulo cambia también por estado.

**Botones**: (−) o (+) siempre, en la esquina cercana; (◎) y (✕) al pasar, con el foco o con la carpeta seleccionada. Si dos se pisan, el de dentro se corre por su borde derecho.

**`compacto`** (propuesta 2), para el mapa de al lado del código: solo los rótulos del seleccionado y del paso actual, y sin botones.

**Atenuar**: apagadas a 0,15 (carpetas cerradas, 0,4). Si hay pasos y además `flechas` o `resaltado`, los pasos bajan a 0,35.

## 6. Cámara, animación, ratón y teclado

- **Cámara**: encaja el `encuadre` en el contenedor, con escala máxima de 46 y un `ResizeObserver`. Arrastrar y la rueda (de 8 a 110, hacia el cursor) no avisan: no cambian qué se ve. El mínimo baja si el encaje pide menos de 8.
- **Si la persona la ha movido**, se conserva la escala y queda quieto en pantalla el nodo del último (+), (−) o (✕). Vuelve a encajar si cambia `encuadre` o si la app llama a **`encuadrar()`** (propuesta 3): «Ver todo» tras arrastrar no cambia el estado, y sin esto no haría nada. `version` no la mueve.
- **Animación**: 250 ms con `k²(3 − 2k)` en cajas y cámara; lo nuevo crece desde el centro de su carpeta. Flechas y rótulos se quitan al empezar y salen al acabar. Un `mostrar` a mitad parte de lo que se ve. Con `prefers-reduced-motion`, sin animación.
- **Qué hay bajo el ratón** se busca con `elementsFromPoint`, saltando las flechas; estas solo cuentan al pulsar (crítica 4). Probado en Chromium con una página mínima: con `closest` sobre el elemento de arriba, 27 avisos seguidos casi sin mover el ratón; así, 1 [M].
- **Pulsar** es `pointerdown` y `pointerup` sobre el mismo `id`, con menos de 5 px. Repintando entre medias, `click` se pierde y esto no [M].
- **Teclado**: el `svg` es una sola parada de Tab, con `role="application"` y `aria-activedescendant`. El foco es una variable interna; moverlo avisa `pasar`, así que salen sus flechas y su ficha. Parte del seleccionado o, si no hay, de la primera raíz.

| Tecla | Hace |
|---|---|
| Flechas | Al nodo visible más cercano en esa dirección de la pantalla |
| Intro | `pulsar` |
| `+` y `-` | `abrir` y `cerrar` |
| `c` y Supr | `centrar` y `esconder` |

Pulsar una flecha o un número con el teclado no se puede: los pasos ya se recorren desde la app. Escape no se toca: es de la app. Que Tab no vaya pieza a pieza se aparta del anexo 2, porque serían hasta 200 paradas: a `registro.md`.

## 7. API exacta

```ts
export function crearVisualizador(contenedor: HTMLElement): Visualizador;

export interface Visualizador {
  cargar(grafo: Grafo): void;                 // calcula el orden; no pinta
  mostrar(estado: EstadoMapa): void;          // siempre completo; síncrono
  encuadrar(): void;                          // olvida la cámara de la persona
  alAvisar(f: (aviso: Aviso) => void): void;
  destruir(): void;
}

export interface GrupoFlechas { de: Id[] | null; a: Id[] | null; enCarpeta?: boolean }

export interface EstadoMapa {
  version: "antes" | "ahora";
  lectura: "dependencia" | "ejecucion";
  abiertas: Id[];
  visibles: Id[] | null;                      // piezas de las DOS versiones; null, todas
  apagados: Id[];
  seleccionado: Id | null;
  flechas: GrupoFlechas[];                    // sale la que cumpla alguno; [] es ninguna
  resaltado: { ids: Id[]; flechas: GrupoFlechas[] } | null;   // lo del ratón: no mueve nada
  extra: { de: Id; a: Id; papel: "acompaña" | "comparar" }[];
  pasos: { de: Id | null; a: Id; vuelta?: boolean }[];
  pasoActual: number | null;                  // desde 0
  rotulos: Record<Id, string>;
  marcas: Record<Id, string>;
  compacto: boolean;
  encuadre: "todo" | Id[];
}

export type Aviso =
  | { accion: "pulsar" | "pasar"; id: Id | null }                          // null: el fondo
  | { accion: "abrir" | "cerrar" | "centrar" | "esconder"; id: Id }
  | { accion: "pulsar-flecha"; de: Id; a: Id }
  | { accion: "pulsar-paso"; paso: number };                               // desde 0
```

| Cambio respecto al anexo 2 | Motivo |
|---|---|
| `Orden` y `calcularOrden` salen; `cargar(grafo)` | Son 6 ms: asunto interno |
| `flechas` es una lista de grupos | «Sale de X **o** llega a X». El orden de la lista es el del trazado |
| `enCarpeta` en el grupo | `api` abierta: de 22 flechas y 37 cruces [C: mi primera versión y la crítica 6] a 9 y 0 [M]. Por grupo, para que el ratón no altere las del seleccionado |
| `lectura` sube de nivel | Es una para todo el mapa: no se puede mezclar |
| `resaltado` | El ratón y la zona de la captura, con sus flechas, y una regla: no mueve nada |
| `encuadrar()` | Volver tras arrastrar |
| `compacto` | El mapa pequeño de al lado del código |
| `pulsar` con `null` | Pulsar el fondo quita la selección |
| `paso` como número | En un rótulo de varios («3–8») se manda el primero; si el actual está dentro, el siguiente |

**Lo que la app tiene que saber**: `visibles` no se filtra por `version`; `resaltado` no va en la URL; «las que tocan X» son dos grupos, y si X es una carpeta llevan `enCarpeta`; las piezas del camino de «Comparar con…» van en `visibles` y no en `apagados`. Un `id` desconocido en el estado se ignora con un `console.warn`, para que un enlace viejo no deje la página en blanco.

**Cambios al JSON del grafo: ningún campo.** Hace falta que `validar` asegure lo que ya dice el anexo 1: `id` únicos, referencias que existen, extremos de relación que son piezas, y `flujo` y `en` en todas. `igual` y `borrado` son ids de estado fijos (los usa el contador de la carpeta).

## 8. Compilar y probar

- **Ninguna dependencia en el HTML.** De desarrollo: `typescript`, `esbuild` y `playwright`, en un solo `package.json` en `human-code/lib/` con `"type": "module"`. El visualizador no se compila aparte: la app lo importa y esbuild lo mete en `plantilla.html`.
- Las pruebas puras corren con `node --test` sobre los `.ts`. Exige imports con `.ts` y, en `tsconfig`, `strict`, `noEmit`, `allowImportingTsExtensions` y `erasableSyntaxOnly`.

| Parte | Prueba |
|---|---|
| `orden` | Cadena, ciclo, capa de 9, suelto, `inverso`; barajar da lo mismo; las cuatro capas del back sobre el JSON nuevo |
| `colocar` | Nada se pisa; todo cabe en su carpeta; paseo de clics con semilla; sin `front`, `back` no cambia; distinta `version` o `flechas`, mismas cajas |
| `flechas` | Las dos lecturas de `ComprobadorUsuario`; juntar, ciclo, `enCarpeta`; a trazos con un grupo de una sola pieza; `3–8` con `back` cerrado; un paso que es `http`; en «Antes» la vista conserva sus 9 números |
| `trazar` | Ninguna pisa; `tapa` con casos a mano; añadir `resaltado` no cambia las demás; con y sin `previas`, lo mismo |
| `rotular` | Ninguno pisa lo prohibido; en los tres tamaños de la tabla salen todos los pasos y marcas; con y sin `resaltado`, mismos sitios |
| `dibujar` | Alturas 0,90 / 1,42 / 2,86; «45 de 45»; un nombre con `<` sale escapado |
| `visualizador` | Playwright con `file://`: ratón quieto sobre una carpeta, un solo aviso; `mouse.down`, espera y `mouse.up` con repintado; arrastrar, rueda, `encuadrar()`, teclado; consola limpia |

Todas van en `test-offline-fast` salvo la última, que va en `test-offline-slow`. Nada de comparar capturas píxel a píxel.

### `medir.ts`

`medir(escena): Medidas` y `cambianDeLado(arbol, a, b)`, con las mismas funciones que la página. Casos: las 13 vistas, todo cerrado, cada carpeta centrada, pasar por cada nodo en tres estados y un paseo de clics.

| Medida | Cómo | ¿Falla el test? |
|---|---|---|
| Flechas sobre edificios | Muestras cada 0,05 dentro de la base de un edificio **o carpeta cerrada** ajenos | Si no es 0 |
| Cruces | Tramos de dos rutas que se cortan | En las 5 vistas, si no es 0; el resto se imprime |
| Largo | Suma de tramos | No, se imprime |
| Largo y puntas tapadas | Muestras con `tapa` de un edificio ajeno | Con un tope del doble de lo medido |
| Parejas que cambian | Hermanos que invierten su centro más de 0,3 | En horizontal, o dentro de una columna, si no es 0; en vertical entre columnas, más del 0,5 % en el paseo de abrir y cerrar |
| Rótulos tapados | En píxeles: un rótulo sobre otro, sobre un número o sobre una punta numerada | Si no es 0 |
| Rótulos perdidos | Por prioridad | Las 0 y 1, si no es 0 |

Los topes blandos no cierran el paso a los cambios legítimos de huecos o figuras (crítica 3). `node medir.ts` imprime la tabla, y con `--svg <carpeta>` deja el dibujo de cada caso (propuesta 4): así se ve un retoque sin abrir la app.

**Primera tarea al programar**: `orden`, `colocar`, `flechas`, `trazar` y `medir`, y repetir la tabla del apartado 1 con el `grafo.json` de verdad, antes de pintar nada.

## 9. Dónde se toca cada cosa

| La persona pide | Se toca |
|---|---|
| Alturas, tamaño de la cerrada, grosor | `ajustes.ts` → `FIGURA` y `altura()` |
| Colores de carpetas, flechas y rótulos | `ajustes.ts` → `COLOR`. Los de estado, en `estados` del JSON |
| Más o menos hueco | `ajustes.ts` → `HUECO`, por profundidad |
| Otra figura (tejado, ventanas) | `dibujar.ts` → `edificio()` o `losa()`; si tapa distinto, `tapa()` |
| Que las flechas eviten más algo | `ajustes.ts` → `TRAZO`, y `node medir.ts` |
| Flechas curvas, grosor, trazos | `dibujar.ts` → `flecha()` |
| Flechas encima de los edificios | `ajustes.ts` → `OPACIDAD.repaso` (0,3; con 1, encima del todo) |
| Qué rótulos salen y cuántos | `rotular.ts` → `prioridad()`; `ajustes.ts` → `ROTULO.tope` |
| Qué dice una carpeta cerrada o la ficha | `rotular.ts` → `textoDe()`; `dibujar.ts` → `ficha()` |
| Qué queda cerca de qué, piezas por columna | `ajustes.ts` → `ORDEN`. Recoloca el mapa |
| Qué flechas salen al pasar o pulsar | La app, con los grupos |
| Sin contornos en «Antes» | `ajustes.ts` → `OPACIDAD.contorno` a 0 |
| Otro algoritmo de orden | `capas()` en `orden.ts` |
| Otro botón | `dibujar.ts` → `botones()` y un caso en `Aviso` |

```ts
// ajustes.ts, extracto con los valores probados
export const FIGURA = { lado: 1, carpeta: 0.3, cerrada: 1.9, base: 0.9, porLog: 0.5 };
export const altura = (lineas: number) => FIGURA.base + FIGURA.porLog * Math.log10(1 + lineas);
export const HUECO = { x: [2.2, 1.7, 1.5, 1.2, 1, 1], y: [2.8, 1.1, 0.8, 0.7, 0.7, 0.7], lado: 0.45, arriba: 0.35, nombre: 0.85 };
export const ORDEN = { porColumna: 4, soloTipo: 0.1, abre: 2, otra: 1 };
export const TRAZO = { celda: 0.2, girar: 0.9, cruzar: 1.6, encima: 1.2, pisar: 6, sombra: 3, junto: 1.5, nombre: 0.6 };
export const ROTULO = { alto: 22, letra: 13, tope: 40, lejos: [170, 170, 90, 60, 60, 60] };
export const MOVIMIENTO = { ms: 250, esperaPasar: 60, escala: [8, 46, 110] };
```

## 10. Lo que no está comprobado

- No se ha construido: animación, cámara a mano, teclado, botones, píldoras, ficha, contornos de «Antes» y `compacto`. Los rótulos se han medido sin botones ni píldoras. Es lo que más riesgo lleva.
- `flujo` no está en los datos viejos: «solo tipo» se ha tomado como «el destino es un modelo».
- Las medidas de los apartados 1 y 4 llevan `implementa` 3 y `porDetras` 1. Con cada uno cambiado por separado los cruces varían en 4 como mucho; la combinación final exacta no se ha medido. Con `abre` a 1 además, la vista del paginado sale con 1 cruce y 66 de largo (47 con ELK): por eso se queda en 2.
- Con todo abierto, `back/shared/util` tarda 435 ms en trazar. No hay botón para llegar ahí.
- Una sola rama real y solo Chromium.

## 11. Qué ha cambiado y por qué

**Fallos ciertos, arreglados**

| Fallo | Quién lo vio | Arreglo |
|---|---|---|
| Sin rótulos ni marcas por debajo de 14 de escala | Crítica 6 | Fuera el límite; el tope de 40 cuenta solo la ventana |
| Las flechas del seleccionado saltan al pasar el ratón | Críticas 2, 5 y 6 | Trazado por turnos |
| El repaso crece mal y aporta poco | Críticas 1 y 6 | Fuera, con cuatro ajustes menos |
| Cifras de «proyectos grandes» que no lo eran | Crítica 6 | Medido repitiendo la rama dentro de sí misma |
| «0 pisadas» no decía nada de la sombra | Crítica 6 | Se publica el largo tapado, cuentan las carpetas cerradas y la sombra cuesta 3 |
| Esconder `front` da la vuelta a `back` | Críticas 1 y 5 | Espejo según `orden[""]` |
| A trazos no salían al pasar | Crítica 2 | Seguir lo escondido antes de filtrar |
| «Antes» dejaba la vista sin números | Crítica 2 | Los pasos conservan rótulo atenuado |
| El ratón quieto parpadeaba sobre una carpeta | Crítica 4 | `elementsFromPoint` sin las flechas |
| No se podía volver a encuadrar | Crítica 5 | `encuadrar()` |
| Faltaban tipos centrales, la ficha, las teclas y qué paso se avisa | Crítica 6 y otras | Apartados 2, 5, 6 y 7 |

**Ideas cogidas**: suelo plano (2, 3 y 4); flechas debajo y repetidas al 30 % (1, 2, 4 y 5); sombra a 3 (1 y 5); A\* (1, 3 y 4); `dibujar` que devuelve texto, con lo que sobra un fichero con DOM (1 y 4); `enCarpeta` por grupo y `medir --svg` (4); `compacto` (2); el resaltado aparte, pero dentro del estado (3).

**Lo que no comparto**

- *Guardar el orden en Python para conservarlo entre generaciones* (crítica 6): el anexo 2 ya define «una vez» como «mismo grafo, mismo orden». Se publica cuánto cambia y se deja escrita la puerta.
- *El muelle al centro quita los cambios de lado* (propuesta 5): con mi colocación no, medido con dos fuerzas.
- *`resaltar()` como segundo método* (propuesta 3): dos entradas que combinar. Como campo, el dibujo sigue dependiendo de un solo estado.
- *Quitar los contornos de «Antes»* (crítica 4): son lo que enseña que todo sigue en su sitio, según `objetivo.md`. Se reducen a la carpeta cuando es nueva entera, y se pueden apagar.
- *Un `id` desconocido es un error* (propuestas 4 y 5): el estado llega de la URL.

**Lo que mantengo de la primera versión**: nada de ELK, todo puro menos el DOM, `ajustes.ts` único, la regla para partir columnas, colocar con todas las relaciones y repintar entero.
