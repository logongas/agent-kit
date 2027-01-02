# Propuesta 1: arquitectura del visualizador

**En una frase:** un Sugiyama propio en TypeScript (sin ELK y sin nada en Python) que ordena en 0,45 s al abrir la página, una cadena de funciones puras de `EstadoMapa` a una cadena de texto SVG, y un único fichero que toca el DOM.

**(medido)** = ejecutado el 2-1-2027 con un prototipo desechable sobre los datos reales de `prototipo.html` (156 piezas, 46 carpetas, 399 relaciones), Node 24 y Chromium con `file://`, con las figuras nuevas (1×1, `0,9 + 0,5·log₁₀(1+líneas)`, carpeta de 0,3). Lo demás es **(supuesto)**. El prototipo se ha borrado; lo que hay que saber de él está aquí.

## 1. Dónde se calcula el orden: en la página, con un Sugiyama propio

| Opción | Peso en el HTML | Tiempo | Cruces | Tapado | Largo |
|---|---|---|---|---|---|
| ELK + `afina` de `colocar.mjs` | **1,50 MB** minificado con esbuild, 451 KB en gzip | 2,2-2,3 s en Node | 43 | 22,0 | 630 |
| **Sugiyama propio + el mismo `afina`, con caché** | **11 KB** minificado, 5,5 en gzip (orden, colocación y trazado juntos) | **0,41-0,48 s** en Chromium | **41** | 17,6 | 645 |
| Propio, sin `afina` | igual | 0,01 s | 51 | 15,3 | 655 |

Todo (medido), sumando 97 flechas de los casos *cerrado*, *api* y las vistas con pasos, con el mismo trazado (el de `colocar.mjs`). «Tapado» son unidades de flecha detrás de un edificio ajeno. Parejas que cambian de lado: 0 por construcción, porque `colocar` nunca altera el orden; el test lo comprueba igual.

- **ELK funciona con `file://`**: `elk.bundled.js` corre en el hilo principal sin Worker (medido: 0,6-0,7 s él solo). Se descarta por peso: 1,5 MB en cada HTML para algo que hacen unas 40 líneas igual de bien.
- **Python al escanear**: cumple «solo Python», pero `afina` evalúa unas 950 veces `colocar` (medido), así que habría que tener la colocación escrita **dos veces** y sincronizada. Cambiar un hueco obligaría a tocar ambas. No se ha medido su tiempo, porque se descarta por esto.
- **Guardarlo en los datos**: no hace falta con 0,45 s. `cargar` recibe el orden como parámetro, así que se puede añadir después sin tocar nada más.
- **Único por rama**: sale del grafo entero (las dos versiones), nunca del estado. **Determinista**: se ordenan nodos y relaciones por `id` antes de empezar y los empates se rompen por `id`; barajar la entrada da el mismo resultado en 4 de 4 (medido). Se compara con `<`, no con `localeCompare`, y se usa `Math.sqrt`, no `Math.hypot`, que puede variar entre navegadores.

El algoritmo, por carpeta:

1. Grafo cociente de sus hijos. Entre dos hijos manda el sentido con más peso. Peso: `flujo: "no"` 0,1; `implementa` 3; `abre` 2; resto 1.
2. Ciclos: las aristas entran de más a menos peso; la que cerraría un ciclo se da la vuelta.
3. Capa = camino más largo desde las fuentes; 8 pasadas acercan cada nodo a sus vecinos.
4. Capas de más de 4, partidas. Sin relaciones, al final.
5. `afina` con el mapa entero: intercambia vecinos si baja el coste, a la vez para todos los niveles de apertura.

Detalles que han salido al medir:

- **El barrido por baricentros sobra**: con él, el resultado final empeora (60 cruces frente a 41). Se parte del orden por `id`.
- Los pesos 3 y 2 sirven de algo: con todo a 1 salen 45 cruces y la vista del paginado mide 63 en vez de 47. Tratar aparte los *mappers* da **exactamente lo mismo**: no se hace, y basta `flujo: "no"`.
- Sale lo que se quería: `controller → usecase → domain → persistence`, y en front `app → … → auth, ui → api → util`.
- De 1,2 s a 0,45 s se baja guardando por nivel la medida de cada carpeta e invalidando solo la que cambia y sus antepasadas.

## 2. Módulos

```
human-code/lib/visualizador/
├── index.ts           exporta crearVisualizador, calcularOrden y los tipos. Lo único que importa la app
├── tipos.ts           la API (sección 4) y las formas internas que cruzan módulos
├── ajustes.ts         TODOS los números y colores que se van a retocar (sección 8)
├── iso.ts             proyección, qué tapa un edificio, caja en pantalla
├── orden.ts           calcularOrden: Sugiyama por carpeta y afina
├── colocar.ts         posiciones en el suelo a partir del orden y lo que se ve
├── flechas.ts         QUÉ flechas hay: lectura, a lo más concreto, juntar, trazos
├── trazar.ts          POR DÓNDE va cada una: A* en cuadrícula
├── rotulos.ts         qué rótulos salen y dónde
├── dibujar.ts         de Escena a texto SVG. Las figuras están aquí
├── visualizador.ts    EL ÚNICO que toca el DOM: SVG, ratón, teclado, cámara, animación, avisos
├── medir.ts           las medidas (sección 7); lo usan el test y `node medir.ts`
├── prueba.html        página mínima con el visualizador y el ejemplo, sin app
└── tests/*.test.ts
```

Todo es puro salvo `visualizador.ts`. El índice del árbol (`hijos`, `ruta`, `Indice`) es de `lib/grafo`, porque la app también lo necesita. Dependencias en una sola dirección: `visualizador → {flechas, colocar, trazar, rotulos, dibujar} → iso → ajustes`.

Interfaces internas:

```ts
type Id = string;
type Punto = readonly [number, number];
interface Caja { x: number; y: number; w: number; h: number; figura: "edificio" | "abierta" | "cerrada" }
type Posiciones = Map<Id, Caja>;
interface Camara { s: number; x: number; y: number }           // escala y origen, en píxeles

// colocar.ts
interface Enlace { de: Id; a: Id; peso: number }
function colocar(ix: Indice, orden: Orden, abiertas: ReadonlySet<Id>, ocupa: (id: Id) => boolean,
                 enlaces: Enlace[], memo?: Map<Id, Medida>): Posiciones;

// flechas.ts
interface Flecha {
  de: Id; a: Id;                  // ya son lo que se ve: pieza o carpeta cerrada
  papel: "normal" | "http" | "ciclo" | "paso" | "pasoActual" | "acompaña" | "comparar";
  cuantas: number; dosPuntas: boolean; aTrazos: boolean; vuelta: boolean;
  numeros: number[]; texto?: string;
}
function queFlechas(ix: Indice, estado: EstadoMapa, pos: Posiciones): Flecha[];

// trazar.ts
function trazar(pos: Posiciones, alto: (id: Id) => number, flechas: Flecha[]): (Punto[] | null)[];

// rotulos.ts
type AnchoTexto = (texto: string, px: number) => number;       // canvas en la página, aproximado en los tests
interface Rotulo { id: Id; caja: Rect; texto: string; numeros?: string; marca?: string; guia?: [Punto, Punto] }
function ponerRotulos(e: EscenaSinRotulos, ancho: AnchoTexto): { puestos: Rotulo[]; perdidos: Id[] };

// dibujar.ts
function dibujar(e: Escena, cam: Camara): string;              // el interior del <svg>, con los textos escapados
```

`dibujar` devuelve **texto**, no nodos: se prueba sin navegador y el repintado es `svg.innerHTML = …`. Como el DOM se rehace entero, nada se guarda en él: los eventos se escuchan en el `<svg>` y el destino sale de `closest("[data-id]")`.

## 3. De `mostrar(estado)` al SVG

```
mostrar(estado)
 ├─ claveGeometria = version + abiertas + visibles + pasos + extra
 │    ¿ha cambiado? → colocar → posiciones nuevas → animar (250 ms)
 ├─ queFlechas(estado, posiciones)
 ├─ trazar          ← caché por (claveGeometria, flechas)
 ├─ encuadre: la cámara solo se mueve si cambian la geometría o `encuadre`
 └─ por fotograma: interpolar → ponerRotulos → dibujar → svg.innerHTML
```

**Pasar el ratón no mueve nada** si no cambian la geometría ni `encuadre`: la app puede mandar `mostrar` en cada `pasar` (hueco 4 de `objetivo.md`).

**Cambio importante respecto a `colocar.mjs` (medido).** Allí, las flechas *pintadas* son las que alinean los nodos, así que pasar por una pieza cambiaría las posiciones. Ahora:

- Con `pasos`, alinean los pasos y `extra`, que no dependen del ratón. Las vistas salen igual de rectas que antes.
- Sin `pasos`, alinean **todas** las relaciones entre lo visible, se pinten o no. Precio: con `api` abierta y todas sus flechas, 49 cruces en vez de 33, y un mapa más alto. En *cerrado* da igual (22 frente a 23).

Tiempos en Chromium (medido, segunda vez que se pinta):

| Caso | Colocar y trazar | Rotular y pintar | Elementos SVG |
|---|---|---|---|
| Vista del paginado, 10 flechas | 8 ms | 2,5 ms | 145 |
| Cerrado, 33 flechas a la vez | 31 ms | 3,5 ms | 166 |
| Las 46 carpetas abiertas, 16 flechas | 187 ms | 3,1 ms, sin rótulos | 640 |

Colocar sin trazar no llega a 2 ms. Lo caro es trazar: durante la animación **no se traza**; las flechas desaparecen y salen al acabar. Con todo abierto, pasar por la pieza más usada tardaría 187 ms: se espera a que el ratón lleve 60 ms quieto, y la caché evita repetirlo.

## 4. La API

```ts
function crearVisualizador(contenedor: Element): Visualizador;
function calcularOrden(grafo: Grafo): Orden;                  // síncrona, pura, unos 0,45 s

interface Visualizador {
  cargar(grafo: Grafo, orden: Orden): void;
  mostrar(estado: EstadoMapa): void;                          // siempre completo
  alAvisar(f: (aviso: Aviso) => void): void;
  destruir(): void;
}

type Orden = Record<Id, Id[][]>;                              // "" es la raíz

interface EstadoMapa {
  version: "antes" | "ahora";
  abiertas: Id[];
  visibles: Id[] | null;
  apagados: Id[];
  seleccionado: Id | null;
  flechas: { lectura: "dependencia" | "ejecucion"; grupos: { de: Id[] | null; a: Id[] | null }[] } | null;
  extra: { de: Id; a: Id; papel: "acompaña" | "comparar" }[];
  pasos: { de: Id | null; a: Id; vuelta?: boolean }[];
  pasoActual: number | null;                                  // posición, desde 0
  rotulos: Record<Id, string>;
  marcas: Record<Id, string>;
  encuadre: "todo" | Id[];
}

type Aviso =
  | { accion: "pulsar" | "abrir" | "cerrar" | "centrar" | "esconder"; id: Id }
  | { accion: "pasar"; id: Id | null }
  | { accion: "pulsar-flecha"; de: Id; a: Id }
  | { accion: "pulsar-paso"; paso: number };                  // posición, desde 0
```

Cambios respecto al diseño:

| Cambio | Por qué |
|---|---|
| `calcularOrden` deja de ser `Promise` | Ya no hay ELK. La app pinta «Calculando…», espera dos `requestAnimationFrame` y la llama |
| `flechas.grupos`: se pinta la que cumpla **alguno** | «Lo que toca X» es `[{de:[X],a:null},{de:null,a:[X]}]`. Con `de` y `a` solos no se puede decir |
| `Aviso` es una unión y `paso` un número | El compilador obliga a la app a tratar cada caso |
| `pasos[].de` admite `null` | El primer paso puede empezar en la persona |

**Errores:** un `id` desconocido en el estado se ignora con un `console.warn`, para que un enlace viejo no deje la página en blanco. Si a `orden` le falta una carpeta, `cargar` lanza un error: el prototipo la ponía en una columna sin avisar.

**Cambios al JSON del grafo: ninguno en los campos.** Se exigen cosas que el escáner valida:

- `de` y `a` de una relación son siempre piezas, nunca carpetas.
- `flujo` está siempre: de él salen el orden y las dos lecturas.
- Los `id` son únicos y estables, porque deciden los empates.

El orden **no** se guarda en el JSON.

## 5. Colocación y trazado

**Un solo suelo.** Todas las carpetas abiertas tienen la cara de arriba en `z = 0`, y su canto de 0,3 cuelga hacia abajo. Se ve como superficies apiladas, pero las flechas van siempre por un plano y la altura de cada edificio se mide desde su carpeta sin sumar niveles. Una cerrada sobresale de 0 a 0,3. Comprobado en capturas: se lee bien con 5 niveles.

**Tamaños.** Edificio 1×1; carpeta cerrada 2,2×2,2, para que quepa el rótulo y no parezca un edificio. Huecos, los de `colocar.mjs`: añadir 0,3 o 0,5 no mejoró los cruces con claridad (46 a 62 frente a 53) y alargó las flechas (medido). **Las alturas nuevas no obligan a separar más**: ningún edificio tiene tapada más de la mitad de su tapa, tampoco con todo abierto (medido). Los que están en la misma fila o columna apenas se tapan; solo lo hacen los que están en diagonal.

**Las raíces, en U**: las impares se reflejan. Reflejar devuelve una copia y no modifica la medida, porque si no rompe la caché.

**Antes / Ahora.** `ocupa(id)` depende de `visibles`, no de `version`: lo que no existe en la versión conserva el sitio. Lo que aún no existía en «Antes» se pinta con el contorno a trazos en el suelo. Un borrado en «Ahora» deja el hueco vacío y suma en el contador de su carpeta.

**Trazado.** El de `colocar.mjs`, con tres cambios:

1. **Sombra exacta.** El suelo `(x, y)` queda tapado por un edificio de altura `z` si existe `t ∈ [0, z]` con `(x+t, y+t)` en su base. Sustituye a la caja con tope de 1,6. Coste de pasar por ahí: 3.

   | Coste de la sombra | Cruces | Tapado | Largo |
   |---|---|---|---|
   | Caja con tope de 1,6 (antes) | 41 | 17,6 | 645 |
   | Exacta, 1,6 | 37 | 23,5 | 610 |
   | **Exacta, 3** | 53 | **9,5** | 637 |
   | Exacta, 5, y castigando llegar por detrás | 72 | 5,9 | 725 |

   Con edificios altos, una flecha escondida es peor que un cruce. Es un número de `ajustes.ts`.
2. **A\* en vez de Dijkstra**, con la distancia al destino y un montículo en arrays tipados. Mismas rutas salvo un empate; el peor caso baja de unos 1.500 a 207 ms en Node (medido).
3. **La punta retrocede** hasta salir de la sombra de su propio destino, en lugar del recorte fijo de 1.

Ninguna flecha pisa un edificio ajeno en ninguna prueba (medido).

**Qué flechas** (`flechas.ts`), en este orden:

1. Relaciones de la `version` y la `lectura`. En ejecución, `inverso` se da la vuelta y `no` se quita.
2. Las que cumplen algún grupo. Un id de carpeta vale por lo de dentro.
3. Si una punta no está en `visibles`, se sigue por lo escondido hasta la siguiente visible: `aTrazos`.
4. Cada punta sube a la carpeta cerrada que la contiene. Si coinciden, se descarta.
5. Se juntan las de iguales puntas; si hay en los dos sentidos, `ciclo`. Si una junta directas e indirectas, va continua.

`pasos` y `extra` solo pasan por 4 y 5, y un paso nunca se junta con una normal.

## 6. Pintado, rótulos, cámara y teclado

**Orden de pintado:** carpetas abiertas, de fuera adentro → flechas → edificios y carpetas cerradas por `x + y + (w + h)/2` → las mismas flechas otra vez, al 22 % de opacidad → nombres del suelo → números de flecha → rótulos → botones.

Cambia respecto al prototipo, que pintaba las flechas encima de todo: con edificios de hasta 2,86, una flecha que va por detrás parecía atravesarlos. La segunda pasada tenue evita que se pierda. Mirado en capturas de cinco casos. Las flechas solo escuchan el ratón en un trazo transparente de 12 px.

**Rótulos.** Orden: pasos, seleccionado, `marcas`, carpetas cerradas, el resto; los apagados, al final. Cada uno prueba posiciones de cerca a lejos y coge la primera que no pise:

1. **Nunca**: otro rótulo, un número de paso, la punta de una flecha numerada, un botón.
2. **Si se puede**: tapas de otros edificios, píldoras, nombres del suelo.

A más de 9 px lleva línea guía. Por encima de 40 solo salen carpetas, pasos, seleccionado y marcas. Los de pasos y el seleccionado no se pierden: si no caben, se acepta pisar el grupo 2. Prueba simplificada (medido; sin números ni botones): 17 rótulos en *cerrado*, 11 en la vista y 22 en *api*, 0 perdidos y 5 con guía.

**Botones**: (−)/(+) siempre en la esquina cercana; (◎) y (✕), al pasar o con el foco. Si dos (−) de carpetas anidadas se pisan, el de dentro se desplaza por su borde.

**Cámara.** Interna: la app solo manda `encuadre`. Encaja en el tamaño real del contenedor (`ResizeObserver`), con `s` de 8 a 110 y 46 como máximo automático, contando las alturas. Si la persona arrastra o acerca, su cámara se respeta hasta que cambien la geometría o `encuadre`.

**Animación.** 250 ms, con `k²(3−2k)`, posiciones y cámara a la vez; lo nuevo crece desde su carpeta. Con `prefers-reduced-motion`, sin animación. Un `mostrar` a media animación parte de donde esté.

**Ratón.** Un clic es bajar y subir en el mismo `data-id` moviéndose menos de 5 px. No se usa `click`: el repintado puede cambiar el elemento entre medias.

**Teclado.** El `<svg>` es una sola parada de Tab, con `aria-activedescendant`, que aguanta el repintado.

| Tecla | Qué hace |
|---|---|
| Flechas | Al nodo visible más cercano en esa dirección de la pantalla. Solo con el foco en el mapa |
| Intro | Avisa `pulsar` |
| `+` y `-` | `abrir` y `cerrar` |
| `c` y Supr | `centrar` y `esconder` |

Mover el foco avisa `pasar`. Escape no se captura: es de la app. Cada nodo lleva `aria-label` con nombre, estado y líneas.

## 7. Compilar, probar y medir

**Dependencias:** ninguna en ejecución. De desarrollo, `typescript` y `esbuild`, en un único `human-code/lib/package.json` compartido con la app; Playwright, solo para los tests en navegador. El visualizador no se compila aparte: esbuild lo junta con la app en la plantilla. `prueba.html` tiene su propia entrada, que no va a git.

**Los tests corren sobre los `.ts` sin compilar**, con `node --test` (Node 24 quita los tipos; probado). Exige en `tsconfig`: `erasableSyntaxOnly`, `allowImportingTsExtensions`, `noEmit`. `tsc` solo comprueba tipos.

| Parte | Cómo se prueba | Receta |
|---|---|---|
| `orden` | Cadena, ciclo, capa de más de 4, carpeta sin relaciones; barajar la entrada da lo mismo | `test-offline-fast` |
| `colocar` | Nadie se solapa ni se sale de su carpeta; sin parejas cambiadas en 50 estados al azar con semilla; cambiar `flechas` no mueve nada | fast |
| `flechas` | Grafo de 6 piezas: dos lecturas, juntar, ciclo, a trazos; con el ejemplo, ninguna dependencia de `shared` a `trabajador` | fast |
| `trazar` | Rodea un edificio; no nace ni acaba dentro | fast |
| `rotulos` | Ninguno pisa números ni puntas en los casos de medida | fast |
| `dibujar` | El texto contiene lo esperado y escapa `<`. Sin capturas de referencia: estorban al retocar | fast |
| `medir` | Ninguna medida supera su límite | fast |
| `visualizador` | Chromium sobre `prueba.html`: pulsar, pasar sin que se mueva nada, arrastrar, rueda, teclado, avisos | `test-offline-slow` |

**`medir.ts`.** Casos sobre el ejemplo: *cerrado* (`front` y `back`), *api* (más `front/api`), cada vista con pasos, *nivel 2* y *todo abierto*.

```ts
interface Medidas {
  cruces: number;          // pares de tramos que se cortan
  pisadas: number;         // flechas que pasan por la base de un edificio ajeno
  tapado: number;          // unidades de flecha detrás de un edificio ajeno
  largo: number;
  cambianDeLado: number;   // parejas de hermanos, entre cada dos casos
  tapasOcultas: number;    // edificios con más de la mitad de la tapa oculta
  rotulosTapados: number;  // rótulos que pisan otro rótulo, un número o una punta numerada
  rotulosPerdidos: number;
}
```

`node medir.ts` imprime la tabla. El test exige 0 en `pisadas`, `cambianDeLado`, `tapasOcultas` y `rotulosTapados`; en `cruces`, `tapado` y `largo`, no pasar del 15 % sobre `tests/medidas.json`, que se rehace con `node medir.ts --guardar` cuando el cambio es a propósito.

## 8. Dónde se toca cada cosa

| La persona pide | Dónde |
|---|---|
| Otros colores de carpeta, flecha o rótulo | `ajustes.ts` → `COLOR`. Los de estado vienen en el JSON |
| Edificios más altos, otra fórmula | `ajustes.ts` → `alturaDe(lineas)`. La usan el dibujo y la sombra |
| Más aire | `ajustes.ts` → `HUECO`, por profundidad |
| Carpeta cerrada mayor, otra altura | `ajustes.ts` → `CARPETA` |
| Otra figura (tejado, ventanas) | `dibujar.ts` → `edificio()` o `carpetaCerrada()`, unas 10 líneas cada una |
| Flechas que rodeen más o crucen menos | `ajustes.ts` → `COSTE` (`giro .9, cruce 1.6, encima 1.2, sombra 3, edificio 6`) |
| Curvas en vez de ángulos | `dibujar.ts` → `camino(puntos)` |
| Qué rótulos salen y cuántos | `rotulos.ts` → `prioridad()`, y `ROTULO.maximo` |
| Animación más lenta | `ajustes.ts` → `MS_ANIMACION` |
| Más columnas por capa, otros pesos | `ajustes.ts` → `ORDEN`. Recoloca el mapa |
| Otro botón en las carpetas | `dibujar.ts` → `botones()` y una `accion` en `Aviso` |

Después de un retoque, `node medir.ts` dice si ha empeorado algo.

## 9. Riesgos y lo que no se ha comprobado

- **El ajuste es con una sola rama.** Las diferencias de 5 o 10 cruces entre opciones pueden ser casualidad. Lo firme son el peso, los tiempos y el 0 en pisadas.
- **Medidas no comparables con la tabla del diseño**: los casos se han rehecho y *api* junta otras flechas.
- **`afina` crece mucho con el tamaño** (relaciones al cuadrado). Con 500 piezas podría tardar varios segundos (supuesto). Salida: un tope de tiempo no vale, porque rompería el determinismo; sí un tope de intercambios.
- **Con todo cerrado y todas las flechas sigue habiendo maraña** (22 cruces). No es problema del trazado: por eso el mapa se abre sin flechas.
- **Piezas sueltas lejos**: al cerrar todo, `BancoApplication` y `application.properties` quedan apartadas en una esquina de `back`. Si molesta, una regla en `colocar` que arrime lo que no tiene relaciones.
- **No probado**: rótulos con números, píldoras y botones a la vez; la animación; el teclado con lector de pantalla; Firefox y Safari; «Antes» con piezas borradas.
