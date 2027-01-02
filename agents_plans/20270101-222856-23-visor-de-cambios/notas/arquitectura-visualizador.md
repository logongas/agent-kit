---
description: Arquitectura única del visualizador de human-code, con el orden calculado en la página por un Sugiyama propio, funciones puras hasta el texto del SVG, la API exacta, los algoritmos con su código probado, las medidas, las pruebas y los cambios que exige al diseño.
---

# Arquitectura del visualizador

Une las seis propuestas de `notas/arquitectura/visualizador/`. Se basta sola: para programar no hace falta leerlas. Qué se quiere conservar del prototipo (colores, tamaños) está en `objetivo.md`, apartado 2.

**En una frase:** la página calcula el orden al abrirse con un algoritmo propio de unos 7 ms, sin ELK; todo son funciones puras desde `EstadoMapa` hasta el texto del SVG, y un solo fichero toca el DOM.

**(medido)**: lo he ejecutado para este documento, con un prototipo que junta todas las piezas, los datos de la rama 23 sacados de `prototipo.html` (156 piezas, 46 carpetas, 399 relaciones), Node 24 y Chromium con `file://`. El prototipo se ha borrado; el código que no se deduce del texto está aquí. **(propuesta N)**: lo midió esa propuesta. **(supuesto)**: sin comprobar.

## 1. Decisiones

| # | Decisión | Motivo |
|---|---|---|
| 1 | El orden se calcula **en la página**, síncrono, con un Sugiyama propio | Misma calidad que ELK sin 1,5 MB por HTML (apartado 2) |
| 2 | El orden da a cada nodo **columna y fila** | Es lo único que hace que nada cambie de lado, ni en horizontal ni en vertical, por construcción |
| 3 | Las posiciones dependen **solo de `abiertas` y `visibles`** | Ni el ratón, ni la selección, ni Antes / Después pueden mover el mapa |
| 4 | **Un solo suelo**: la cara de arriba de toda carpeta está en `z = 0` y su canto de 0,3 cuelga hacia abajo | Se ven apiladas, las flechas van por un plano y la altura de un fichero se mide sola desde su carpeta |
| 5 | Todo es puro menos `visualizador.ts`; se repinta entero con `innerHTML` | Se prueba sin navegador. Con los 202 nodos abiertos, `mostrar` tarda 11 ms (medido) |
| 6 | Lo del ratón va en un campo aparte, `resaltado`, y se traza después y sin mover lo demás | El mapa nunca baila al pasar |
| 7 | Flechas **debajo** de los edificios y repetidas encima al 30 % | Encima del todo parece que trepan por la fachada; solo debajo, se pierden |
| 8 | Una carpeta nombrada en un grupo de flechas es **una sola punta**, aunque esté abierta | Centrar `api`: 9 flechas y 0 cruces, en vez de 22 y 42 (propuesta 4) |
| 9 | Ninguna dependencia en el HTML, sin clases y sin eventos internos | Simple y fácil de cambiar |

## 2. Dónde se calcula el orden

| | ELK (`elkjs` 0.12.2, con esbuild) | **Propio** |
|---|---|---|
| Peso minificado | 1.496.473 B | **31.243 B, el visualizador entero** (medido) |
| Con gzip | 451.189 B | **13.721 B** (medido) |
| Ordenar la rama 23 | 0,35 s; con el repaso de `colocar.mjs`, de 2 a 3,5 s (propuestas 3 y 6) | 7 ms la primera vez, 2-3 después; en Chromium, 7 ms con todo el arranque (medido) |
| Una carpeta plana de 200 hijos y 600 relaciones | no medido | 131 ms (medido) |
| Con `file://` | Solo en el hilo principal, bloqueándolo: un Worker desde fichero no funciona | Sin problema |

Calidad, con la misma colocación, el mismo trazado y las figuras nuevas. Cada celda: cruces / flechas que pisan un edificio ajeno / largo / largo tapado por un edificio **(medido)**:

| Orden | Cerrado, las 32 flechas a la vez | Listado por páginas | `api` centrada | 5 vistas con pasos | 44 carpetas, centradas una a una | 156 piezas, una a una |
|---|---|---|---|---|---|---|
| ELK con repaso (`orden.json`) | 23/0/227/0 | 0/0/45/3 | 0/0/47/6 | 0/0/189/9 | 1/0/1009/19 | 33/0/4178/173 |
| **Propio** | 17/0/217/1 | 0/0/54/0 | 0/0/50/4 | 0/0/198/6 | 2/0/1001/21 | 31/0/4099/207 |

Es un **empate**, no una mejora: los empates los decide el `id`, y cambiando solo los nombres «cerrado» va de 18 a 33 cruces en 12 intentos (medido). Diferencias de 5 no significan nada.

- **En Python, guardado en los datos**: ahorra 7 ms a cambio de un campo más en el contrato que solo entiende el visualizador, y de volver a escanear para probar un peso.
- **Sin el repaso `afina`**: es lo que tardaba segundos, y lo que se ve ya tiene 0 cruces.
- **Determinista**: todo se ordena por `id` con `<` (nunca `localeCompare`), los pesos son enteros y no hay azar. Barajando la entrada sale idéntico 50 de 50 veces (medido).
- **«Una vez por rama» es «una vez por grafo».** Dentro de un HTML no cambia nunca. Si se corrige la rama y se genera **otro**, puede cambiar: quitando 1, 3 u 8 piezas, algo cambia de lado en 9, 21 y 28 de 30 intentos, con todo abierto (medido). El anexo 2 pide «siempre igual para el mismo grafo», y eso se cumple. Si molesta, `calcularOrden` recibiría el orden anterior.

Frente a la tabla del diseño (cerrado / paginado / `api`): cruces 17/0/0 (era 22/0/0), sobre edificios 0/0/0 (igual), largo 217/54/50 (era 193/39/47), cambian de lado 0 (igual, pero ahora entre 60 estados al azar y no entre 3). Los casos se han rehecho, porque `casos.json` no está: es una comparación aproximada. Lo peor es el largo.

## 3. Ficheros

```
human-code/lib/
├── package.json         uno solo para grafo, visualizador y app
├── grafo/               tipos del JSON y crearArbol (lo usan la app y el visualizador)
└── visualizador/
    ├── index.ts         lo único que importa la app: crearVisualizador y los tipos de la API
    ├── tipos.ts         la API (apartado 4) y las formas que cruzan módulos
    ├── ajustes.ts       TODOS los números y colores que se van a retocar
    ├── iso.ts           puro   proyectar, encajar, alto, tapa
    ├── orden.ts         puro   columna y fila de cada nodo en su carpeta
    ├── colocar.ts       puro   orden + abiertas + visibles → cajas
    ├── flechas.ts       puro   QUÉ flechas hay y qué números llevan los pasos
    ├── trazar.ts        puro   POR DÓNDE va cada flecha
    ├── rotulos.ts       puro   qué rótulos salen, qué dicen y dónde; botones y ficha
    ├── dibujar.ts       puro   todo lo anterior → texto SVG. Las figuras están aquí
    ├── visualizador.ts  EL ÚNICO con DOM: memoria, cámara, animación, ratón, teclado, avisos
    ├── medir.ts         las medidas; las usan los tests y `node medir.ts`
    └── tests/           *.test.ts, navegador.test.ts y prueba.html (el mapa solo, sin la app)
```

Cada módulo depende solo de los de encima y de `ajustes.ts`, menos `rotulos.ts`, que también usa de `flechas.ts` los números.

### Lo que se necesita de `lib/grafo`

```ts
interface Arbol {                                 // solo lectura: nadie modifica lo que devuelve
  nodo(id: Id): Nodo; existe(id: Id): boolean;
  hijos(id: Id): readonly Id[];                   // ordenados por id; "" es la raíz
  ruta(id: Id): readonly Id[];                    // de la raíz al propio nodo
  piezas(id: Id): readonly Id[];                  // los ficheros de dentro; él mismo, si lo es
  relaciones: readonly Relacion[];                // ordenadas por de, a, clase y en
  estados: readonly Estado[];
}
function crearArbol(grafo: Grafo): Arbol;
```

### Interfaces entre módulos

```ts
type Punto = readonly [number, number];
interface Caja { x: number; y: number; w: number; h: number; figura: "edificio" | "abierta" | "cerrada" }
type Cajas = ReadonlyMap<Id, Caja>;               // solo lo que ocupa sitio. x crece abajo a la derecha; y, abajo a la izquierda
interface Camara { s: number; x: number; y: number }          // píxeles por unidad, y origen
interface Flecha {
  de: Id; a: Id;                                  // ya subidas a lo que se ve
  papel: "relacion" | "paso" | "acompaña" | "comparar";
  cuantas: number; http: readonly string[];       // relaciones juntadas; sus peticiones
  ciclo: boolean; aTrazos: boolean; vuelta: boolean;
  pasos: readonly number[];                       // posiciones, desde 0
}
type Camino = readonly Punto[] | null;            // en unidades del suelo; null si no lo hay
type MedirTexto = (texto: string, px: number) => number;      // canvas en la página; 7,4 px por letra en los tests
interface Rotulo { id: Id; lineas: string[]; numero: string; marca: string; prioridad: number;
                   w: number; h: number; dx: number; dy: number }   // dx, dy: del ancla a su esquina

// iso.ts
proyectar(c: Camara, x: number, y: number, z?: number): Punto       // [c.x + (x−y)·0,866·s, c.y + (x+y)·0,5·s − z·s]
alto(arbol: Arbol, id: Id, c: Caja): number                         // 0 si es una carpeta
tapa(c: Caja, altura: number, x: number, y: number): boolean
encajar(arbol, cajas, ids: "todo" | readonly Id[], ancho, alto): Camara   // margen 30 px, s máximo 46
// orden.ts
type Orden = ReadonlyMap<Id, readonly (readonly (Id | null)[])[]>;  // [columna][fila]; "" es la raíz; null, casilla libre
calcularOrden(arbol: Arbol): Orden
// colocar.ts
colocar(arbol, orden, abiertas: ReadonlySet<Id>, visibles: ReadonlySet<Id> | null): Cajas
// flechas.ts
enlacesDe(arbol, estado): Enlace[]                                  // relaciones entre piezas, ya con las de a trazos
flechasFijas(arbol, cajas, estado, enlaces): Flecha[]               // pasos, extra y estado.flechas
flechasDeGrupos(arbol, cajas, enlaces, grupos, ya?: Flecha[]): Flecha[]   // las del ratón: no repite las de `ya`
numerosDe(arbol, cajas, pasos): Map<Id, number[]>                   // de los pasos, no de las flechas
textoNumeros(n: number[]): string                                   // [0,3] → «1 · 4»; [2,3,4] → «3–5»
// trazar.ts
trazar(arbol, cajas, flechas, ya?: Camino[]): Camino[]              // esquiva los de `ya`, que no se mueven
// rotulos.ts
ponerRotulos(arbol, cajas, camara, estado, fijas, caminos, ancho, alto, medir): { puestos: Rotulo[]; perdidos: Rotulo[] }
botonesDe(cajas, camara, ids, conTodos: ReadonlySet<Id>): { id: Id; accion: string; x: number; y: number }[]
// dibujar.ts
dibujar(e: Escena): string                                          // el interior del <svg>. Escapa todo texto del grafo
```

`Escena` son datos sueltos: árbol, estado, cajas, cámara, flechas, caminos, rótulos, `senalado`, `foco`, ancho, alto, `medir` y `quieta` (falso mientras se anima).

### De `mostrar(estado)` al SVG

```
crearVisualizador → crearArbol → calcularOrden                                       una vez
mostrar(estado)
 ├ ¿cambian abiertas o visibles?                     → colocar
 ├ ¿lo anterior, version, lectura, flechas, extra o pasos? → flechasFijas → trazar
 ├ siempre                                           → las de `resaltado`: flechasDeGrupos → trazar(…, caminos fijos)
 ├ ¿encuadre, o cajas?                               → cámara (apartado 9)
 ├ ¿algo que no sea `resaltado`, o la cámara?        → ponerRotulos
 └ dibujar → svg.innerHTML; si cambian cajas o encuadre, animado
```

Se compara **por contenido**, con una clave `JSON.stringify` de esos campos y las listas ordenadas: la app puede mandar un objeto nuevo cada vez. `version` **no** está en la primera clave ni en la cámara. El peor `mostrar` de las 13 vistas, a 5 tamaños de mapa: 8 ms, sin contar el pintado (medido).

## 4. La API

```ts
function crearVisualizador(contenedor: HTMLElement, grafo: Grafo, avisar: (aviso: Aviso) => void): Visualizador;

interface Visualizador {
  mostrar(estado: EstadoMapa): void;              // siempre el estado completo; síncrono
  encuadrar(): void;                              // olvida la cámara de la persona y vuelve al `encuadre`
  destruir(): void;
}

interface EstadoMapa {
  version: "antes" | "ahora";
  lectura: "dependencia" | "ejecucion";           // una para todo el mapa: no se pueden mezclar
  abiertas: readonly Id[];
  visibles: readonly Id[] | null;                 // piezas de las DOS versiones; null, todas
  apagados: readonly Id[];
  seleccionado: Id | null;
  flechas: readonly Grupo[];                      // sale la que cumpla ALGUNO; [] es ninguna
  resaltado: { ids: readonly Id[]; flechas: readonly Grupo[] } | null;   // lo del ratón; no mueve nada
  extra: readonly { de: Id; a: Id; papel: "acompaña" | "comparar" }[];
  pasos: readonly { de: Id | null; a: Id; vuelta?: boolean }[];
  pasoActual: number | null;                      // desde 0; el rótulo enseña +1
  rotulos: Readonly<Record<Id, string>>;
  marcas: Readonly<Record<Id, string>>;
  encuadre: "todo" | readonly Id[];
  compacto: boolean;                              // el mapa pequeño de al lado del código
}
interface Grupo { de: readonly Id[] | null; a: readonly Id[] | null }    // las dos cosas a la vez; null, cualquiera

type Aviso =
  | { accion: "pulsar" | "pasar"; id: Id | null }                        // null: el fondo, o que el ratón sale
  | { accion: "abrir" | "cerrar" | "centrar" | "esconder"; id: Id }
  | { accion: "pulsar-flecha"; de: Id; a: Id }
  | { accion: "pulsar-paso"; paso: number };                             // desde 0
```

`Orden` y `calcularOrden` no salen del visualizador.

**Lo que la app tiene que saber**

- «Las que tocan X» son dos grupos: `[{de: [X], a: null}, {de: null, a: [X]}]`. Si X es una carpeta, sale una flecha por vecino y nada de lo de dentro.
- Al recibir `pasar` manda `mostrar` con `resaltado: {ids: [id], flechas: lasQueTocan(id)}`, o `null`. Lo mismo al pasar por una zona de la captura. `resaltado` no va en la dirección de la página.
- `visibles` **no se filtra por versión**: si se quitaran las borradas en «Ahora», el mapa se movería.
- «Comparar con…»: las piezas del camino van en `visibles` y no en `apagados`; sus flechas, en `extra` con papel `comparar`. El visualizador pone en gris las piezas que son punta de una de esas y no de un paso.
- «Ver todo» manda el estado inicial **y** llama a `encuadrar()`: tras arrastrar, el estado no ha cambiado.
- En un rótulo con varios pasos («3–8») se avisa el primero o, si el actual está dentro, el siguiente.

**Lo que el visualizador deduce:** si hay `pasos` y además `flechas` o `resaltado.flechas`, los pasos se atenúan; un paso cuyo destino no existe en `version` va atenuado; con el ratón, el foco o `resaltado`, enseña la ficha y los botones de ese nodo sin que la app haga nada.

**Errores.** Un `id` desconocido en el estado se ignora con `console.warn`: viene de la dirección, y un enlace viejo no puede dejar la página en blanco. Una carpeta sin orden sí es un error, con su nombre.

## 5. El orden (`orden.ts`)

Un grafo por carpeta: sus hijos, unidos por las relaciones de todo lo que llevan dentro, de las **dos versiones** y en lectura de **ejecución**. Las `inverso` se dan la vuelta: sin eso sale `controller → persistence, usecase → domain` (crítica 1).

Pesos: 10; `abre` 20; `flujo: "no"` 1. `abre` a 20 baja el largo del listado de 70 a 54 y le quita un cruce; dar más a `implementa` no cambia ninguna cifra, y los *mappers* no necesitan trato aparte (medido). En la rama 23 sale `controller → usecase → domain → persistence` en `back/territorio` y `app → inicio, portada, common → trabajador, territorio → ui, auth → api → util` en `front`.

Este es el código que ha dado las medidas (faltan los `import` y `cruces`, que se describe en su sitio):

```ts
/** Por carpeta ("" es la raíz): [columna][fila]. null es una casilla libre. */
export type Orden = ReadonlyMap<Id, readonly (readonly (Id | null)[])[]>;
export interface Arista { de: Id; a: Id; peso: number }
const porId = (a: Id, b: Id) => a < b ? -1 : a > b ? 1 : 0;
const clave = (a: Id, b: Id) => a + '\n' + b;

export function calcularOrden(arbol: Arbol): Orden {
  const pesos = new Map<Id, Map<string, number>>();
  for (const r of arbol.relaciones) {
    const [de, a] = r.flujo === 'inverso' ? [r.a, r.de] : [r.de, r.a];
    const A = arbol.ruta(de), B = arbol.ruta(a);
    let i = 0; while (A[i] !== undefined && A[i] === B[i]) i++;
    if (!A[i] || !B[i]) continue;
    const c = i ? A[i - 1]! : '', k = clave(A[i]!, B[i]!);
    const w = r.flujo === 'no' ? ORDEN.soloTipo : r.clase === 'abre' ? ORDEN.abre : ORDEN.directo;
    if (!pesos.has(c)) pesos.set(c, new Map());
    const m = pesos.get(c)!; m.set(k, (m.get(k) ?? 0) + w);
  }
  const orden = new Map<Id, (Id | null)[][]>();
  const baja = (c: Id): void => {
    const ids = arbol.hijos(c); if (!ids.length) return;
    const m = pesos.get(c) ?? new Map<string, number>(), aristas: Arista[] = [];
    for (const [k, peso] of m) {
      const [de, a] = k.split('\n') as [Id, Id], otro = m.get(clave(a, de)) ?? 0;
      if (peso > otro || (peso === otro && de < a)) aristas.push({ de, a, peso: peso - otro || 1 });
    }
    aristas.sort((x, y) => porId(clave(x.de, x.a), clave(y.de, y.a)));
    orden.set(c, filas(capas(ids, aristas), aristas));
    ids.forEach(baja);
  };
  baja('');
  return orden;
}

/** Sugiyama: ciclos, capas, cruces y partir las largas. Es lo que se cambiaría por otro algoritmo. */
export function capas(ids: readonly Id[], entrada: readonly Arista[]): Id[][] {
  const con = ids.filter(i => entrada.some(e => e.de === i || e.a === i)), sueltos = ids.filter(i => !con.includes(i));
  const saldo = new Map(con.map(i => [i, 0]));
  for (const e of entrada) { saldo.set(e.de, saldo.get(e.de)! + e.peso); saldo.set(e.a, saldo.get(e.a)! - e.peso); }
  // 1. Ciclos: fila voraz de Eades; lo que vaya hacia atrás se da la vuelta
  const fila = eades(con, entrada), pos = new Map(fila.map((i, k) => [i, k]));
  const E = entrada.map(e => pos.get(e.de)! < pos.get(e.a)! ? e : { de: e.a, a: e.de, peso: e.peso });
  const entran = new Map(con.map(i => [i, E.filter(e => e.a === i)])), salen = new Map(con.map(i => [i, E.filter(e => e.de === i)]));
  // 2. Capa: el camino más largo; después, dentro de su margen, al lado que menos alarga
  const L = new Map<Id, number>();
  for (const i of fila) L.set(i, Math.max(0, ...entran.get(i)!.map(e => L.get(e.de)! + 1)));
  for (let v = 0; v < 8; v++) for (const i of con) {
    const en = entran.get(i)!, sa = salen.get(i)!;
    const min = Math.max(0, ...en.map(e => L.get(e.de)! + 1)), max = sa.length ? Math.min(...sa.map(e => L.get(e.a)! - 1)) : L.get(i)!;
    const tira = en.reduce((s, e) => s + e.peso, 0) - sa.reduce((s, e) => s + e.peso, 0);
    if (tira < 0 && max >= min) L.set(i, max); else if (tira > 0) L.set(i, min);
  }
  const numeros = [...new Set(L.values())].sort((a, b) => a - b);
  let C = numeros.map(n => con.filter(i => L.get(i) === n));
  // 3. Una capa larga se parte; lo que más tira hacia delante, a la derecha
  // 4. Cruces: barridos de baricentro; se queda el mejor
  const col = new Map<Id, number>(); C.forEach((l, k) => l.forEach(i => col.set(i, k)));
  let mejor = C.map(l => [...l]), menos = cruces(mejor, E, col);
  for (let v = 0; v < ORDEN.barridos && menos > 0; v++) {
    const ida = v % 2 === 0, y = new Map<Id, number>();
    const sitio = (l: Id[]) => l.forEach((i, k) => y.set(i, k - (l.length - 1) / 2));
    C.forEach(sitio);
    for (const l of ida ? C : [...C].reverse()) {
      const b = new Map(l.map(i => {
        let s = 0, w = 0; for (const e of ida ? entran.get(i)! : salen.get(i)!) { s += y.get(ida ? e.de : e.a)! * e.peso; w += e.peso; }
        return [i, w ? s / w : y.get(i)!]; }));
      l.sort((p, q) => b.get(p)! - b.get(q)! || porId(p, q)); sitio(l);
    }
    const n = cruces(C, E, col); if (n < menos) { menos = n; mejor = C.map(l => [...l]); }
  }
  // 5. Lo que no tiene relaciones, al final
  return [...mejor.flatMap(l => partir(l, i => saldo.get(i)!)), ...partir(sueltos, () => 0)];
}

function eades(ids: readonly Id[], E: readonly Arista[]): Id[] {
  const quedan = new Set(ids), izq: Id[] = [], der: Id[] = [];
  const peso = (i: Id, sale: boolean) => E.reduce((s, e) => s + ((sale ? e.de === i && quedan.has(e.a) : e.a === i && quedan.has(e.de)) ? e.peso : 0), 0);
  while (quedan.size) {
    let hay = true;
    while (hay) { hay = false; for (const i of [...quedan]) if (!peso(i, true)) { der.unshift(i); quedan.delete(i); hay = true; } }
    hay = true;
    while (hay) { hay = false; for (const i of [...quedan]) if (!peso(i, false)) { izq.push(i); quedan.delete(i); hay = true; } }
    let mejor: Id | undefined, max = -Infinity;
    for (const i of quedan) { const s = peso(i, true) - peso(i, false); if (s > max) { max = s; mejor = i; } }
    if (mejor !== undefined) { izq.push(mejor); quedan.delete(mejor); }
  }
  return [...izq, ...der];
}
function partir(l: readonly Id[], tira: (i: Id) => number): Id[][] {
  if (!l.length) return [];
  const n = Math.ceil(l.length / ORDEN.porColumna), m = Math.ceil(l.length / n);
  const q = n === 1 ? [...l] : [...l].sort((a, b) => tira(a) - tira(b) || porId(a, b));
  return Array.from({ length: n }, (_, k) => q.slice(k * m, k * m + m)).filter(c => c.length);
}
// cruces(C, E, col): pares de aristas que se cortan, con cada nodo en y = k − (largo − 1)/2. Una arista larga es una recta
// de columna a columna: dos se cortan si, en el tramo de x que comparten, cambia cuál va encima.

/** Reparte cada columna en las filas de la carpeta (tantas como la columna más larga) para que lo relacionado quede a la par. */
export function filas(columnas: readonly (readonly Id[])[], aristas: readonly Arista[]): (Id | null)[][] {
  const alto = Math.max(...columnas.map(c => c.length));
  const vecinos = new Map<Id, [Id, number][]>(columnas.flat().map(i => [i, []]));
  for (const e of aristas) { vecinos.get(e.de)!.push([e.a, e.peso]); vecinos.get(e.a)!.push([e.de, e.peso]); }
  const y = new Map<Id, number>();
  for (const c of columnas) { const d = Math.floor((alto - c.length) / 2); c.forEach((i, k) => y.set(i, k + d)); }
  for (let v = 0; v < 8; v++) for (const c of v % 2 ? [...columnas].reverse() : columnas) {
    let mejor = c.map(i => y.get(i)!), menos = Infinity;
    for (const r of repartos(c.length, alto)) {
      let coste = 0;
      c.forEach((i, k) => { for (const [j, w] of vecinos.get(i)!) coste += Math.abs(r[k]! - y.get(j)!) * w; });
      if (!vecinos.get(c[0]!)!.length) coste = r[0]!;                       // los sueltos, arriba
      if (coste < menos) { menos = coste; mejor = r; }
    }
    c.forEach((i, k) => y.set(i, mejor[k]!));
  }
  return columnas.map(c => { const f = Array<Id | null>(alto).fill(null); for (const i of c) f[y.get(i)!] = i; return f; });
}
/** Todas las formas de poner n cosas en orden en m filas. Con 4 por columna, 6 como mucho. */
function repartos(n: number, m: number, desde = 0): number[][] {
  if (!n) return [[]];
  const r: number[][] = [];
  for (let f = desde; f <= m - n; f++) for (const resto of repartos(n - 1, m, f + 1)) r.push([f, ...resto]);
  return r;
}
```

## 6. La colocación (`colocar.ts`)

Fichero, 1×1. Carpeta cerrada, 2×2. Abierta, lo que ocupe lo de dentro. Dentro de una carpeta, columnas una tras otra y **filas con centro común**:

```ts
export function colocar(arbol: Arbol, orden: Orden, abiertas: ReadonlySet<Id>, visibles: ReadonlySet<Id> | null): Cajas {
  const ocupa = (id: Id) => arbol.piezas(id).some(p => !visibles || visibles.has(p));
  const medir = (id: Id, prof: number): Medido => {
    if (arbol.nodo(id).clase === 'fichero') return { id, x: 0, y: 0, w: FIGURA.lado, h: FIGURA.lado, figura: 'edificio', dentro: [] };
    if (!abiertas.has(id)) return { id, x: 0, y: 0, w: FIGURA.cerrada, h: FIGURA.cerrada, figura: 'cerrada', dentro: [] };
    return { id, x: 0, y: 0, figura: 'abierta', ...carpeta(id, prof) };
  };
  const carpeta = (id: Id, prof: number) => {
    const cols = (orden.get(id) ?? error(id)).map(c => c.map(i => i !== null && ocupa(i) ? medir(i, prof + 1) : null)).filter(c => c.some(Boolean));
    const gx = HUECO.x[Math.min(prof, 5)]!, gy = HUECO.y[Math.min(prof, 5)]!, n = Math.max(...cols.map(c => c.length));
    let x = HUECO.borde;
    for (const c of cols) { const w = Math.max(...c.map(m => m?.w ?? 0)); for (const m of c) if (m) m.x = x + (w - m.w) / 2; x += w + gx; }
    const fin = cols.map(() => HUECO.arriba); let centro = 0;
    for (let f = 0; f < n; f++) {
      cols.forEach((c, k) => { const m = c[f]; if (m) centro = Math.max(centro, fin[k]! + m.h / 2); });
      cols.forEach((c, k) => { const m = c[f]; if (m) { m.y = centro - m.h / 2; fin[k] = m.y + m.h + gy; } });
    }
    const dentro = cols.flat().filter(m => m !== null);
    return { dentro, w: Math.max(x - gx + HUECO.borde, Math.min(6, arbol.nodo(id).nombre.length * 0.3 + 0.6)), h: Math.max(...dentro.map(m => m.y + m.h)) + HUECO.nombre };
  };
  // Las raíces, en U: una debajo de otra, pegadas por la derecha; las impares DEL ORDEN, en espejo
  const cajas = new Map<Id, Caja>(), raices = (orden.get('') ?? error('')).flat().filter(i => i !== null);
  const pon = (m: Medido, x: number, y: number, ancho: number, espejo: boolean) => {
    const px = espejo ? x + ancho - m.x - m.w : x + m.x; cajas.set(m.id, { x: px, y: y + m.y, w: m.w, h: m.h, figura: m.figura });
    for (const d of m.dentro) pon(d, px, y + m.y, m.w, espejo);
  };
  let y = 0;
  raices.forEach((id, k) => { if (!ocupa(id)) return; const m = medir(id, 1); pon(m, -m.w, y, m.w, k % 2 === 1); y += m.h + HUECO.y[0]!; });
  return cajas;
}
const error = (id: Id): never => { throw new Error(`La carpeta «${id || 'raíz'}» no tiene orden`); };
```

**Por qué nada cambia de lado:** `centro` nunca baja. Si `a` está en una fila anterior a `b`, su centro no queda por debajo del de `b`, se abra o se esconda lo que sea. Entre 60 estados al azar (carpetas abiertas, filtros y sin `front`), todos con todos: **0 de 56.652 parejas** (medido). Acercar cada nodo a sus vecinos, como hace la referencia, sí las cambia. En 300 estados al azar, ninguna caja se solapa con una hermana ni se sale de su carpeta (medido).

Otra forma de hacerlo, con filas de alto único, sale peor: 28 cruces en «cerrado» y 75 de largo en `api`, frente a 25 y 61 (medido, las dos con una versión anterior del orden).

- **Las raíces, en U**: una debajo de otra, pegadas por la derecha, que es donde `front` llama a `back`. El espejo sale de la posición **en el orden**, no entre lo visible: si no, esconder `front` da la vuelta a `back`.
- **Una carpeta sin nada visible** no está en `Cajas`.
- **Antes / Después**: ocupa sitio lo visible de las dos versiones. En «Antes», lo que aún no existía deja su contorno a trazos en el suelo, **solo el de más afuera** (una carpeta nueva es un contorno, no uno por pieza), sin rótulo y sin poder pulsarse. En «Ahora», lo borrado deja el hueco vacío y suma en el contador de su carpeta. Comprobado: cambiar `version` deja idénticas cajas y cámara (medido).
- **Huecos y altura no se tocan**: con los del diseño ningún tejado queda tapado a más de la mitad, ni con `V4__territorio.sql` (propuestas 1, 3, 5 y 6).

## 7. Las flechas

### Cuáles (`flechas.ts`), en este orden, que importa

1. Relaciones de la `version` y la `lectura`. En ejecución, las `inverso` se dan la vuelta y las `no` se quitan.
2. **A trazos**: desde cada pieza visible se sigue solo por piezas que no están en `visibles`; si se llega a otra visible sin relación directa, hay enlace a trazos. Estar en una carpeta cerrada no es estar escondido. Va **antes** de filtrar: si no, al esconder `usecase` y pasar por `MunicipioController` no saldría la que va a `MunicipioService` (comprobado: sale).
3. Cada punta sube a la primera carpeta de su ruta que esté cerrada **o nombrada en los grupos**. Si coinciden, no hay flecha.
4. Cuentan las que cumplen algún grupo, mirando las piezas de verdad.
5. Se juntan las de iguales puntas. `ciclo` si hay enlaces en los dos sentidos, mirando **toda** la lectura y no solo los grupos, para que no cambie al pasar el ratón.

`pasos` y `extra` solo pasan por el 3 (sin carpetas nombradas). Un paso no se junta con una relación. Un paso con las dos puntas en la misma carpeta cerrada no lleva flecha, pero **su número no se pierde**: sale de `numerosDe`. Con `back` cerrado se lee `3–8` (visto).

### Por dónde (`trazar.ts`)

La cuadrícula de `rutas` en `colocar.mjs` (sale y llega por cualquier lado, mejor por el centro; se traza de corta a larga), con cinco cambios:

1. **Sombra exacta**, sin los topes de 1,6 y 1. La usan el coste, la punta y las medidas:

   ```ts
   /** ¿Tapa el edificio este punto del suelo? Lo tapa si al avanzar en (t, t, t) hacia el ojo se entra en él. */
   const tapa = (c, altura, x, y) =>
     Math.min(altura, c.x + c.w - x, c.y + c.h - y) - Math.max(0, c.x - x, c.y - y) > 0.05;
   ```
2. **A\*** en lugar de Dijkstra (lo que falta, en línea recta por la cuadrícula, hasta la caja de destino), con un montículo en arrays tipados.
3. **Primero los pasos, luego `extra`, luego las relaciones.** Las del ratón van en otra llamada, con las demás ya puestas: no pueden moverlas.
4. **La punta retrocede**, cada 0,05, hasta donde su propio edificio deja de taparla. El origen no se toca: sale de detrás.
5. Celda de 0,2, y de 0,3 si salen más de 15.000 celdas.

**Coste de la sombra: 1,6.** Con 3, las flechas de las 156 piezas bajan de 207 a 110 de largo tapado, pero suben de 31 a 62 cruces (medido). Lo tapado se sigue viendo tenue; un cruce confunde.

Al pasar por un nodo, elegir y trazar sus flechas, en Node (medido):

| Abierto | Figuras | Mediana | 90 % | Peor |
|---|---|---|---|---|
| La entrada | 19 | 2 ms | 8 | 9 |
| Además, todo `features/territorio` | 39 | 3 | 22 | 56 |
| Además, `api`, `shared/ui` y `back/territorio` | 120 | 5 | 27 | 71 |
| Todo | 202 | 6 | 38 | 149 |

## 8. Pintado y rótulos

**De abajo arriba**: carpetas abiertas por profundidad, con su nombre en el suelo → carpetas cerradas → contornos de «Antes» → flechas → zonas transparentes de 12 px para pulsarlas → edificios por `x + y` → las mismas flechas al 30 %, sin eventos → líneas guía → rótulos → píldoras → botones → ficha. `x + y` es un orden exacto porque todas las bases son 1×1, no se pisan y el suelo es plano.

- Color de una flecha, el primero que se cumpla: paso actual, paso, comparar, ciclo, `http`, toca al seleccionado, normal. Grosor: 4 un paso, 6 el actual, 1,8 uno de vuelta, y de 2,2 a 5 las demás según cuántas junta.
- Un paso que además es `http` va con el color de los pasos y sin píldora: la petición ya la dice la frase de la app.
- **Píldora** con el número de relaciones o «HTTP 16»: busca sitio a lo largo de su flecha después de los rótulos; si no cabe, no sale.
- Un apagado baja a 0,15 (carpeta cerrada, 0,4) y conserva el color.
- **El color no es la única señal**: el borde del rótulo es grueso (nuevo), fino (cambiado), de puntos (receta), de rayas (borrado) o sin borde (igual). La letra es clara u oscura según el fondo.
- Una carpeta cerrada lleva dos líneas: «territorio» y «45 de 45» (más «· 2 borradas»). En una no cabe sobre la superficie.

### Rótulos

| Prioridad | Quién | Se aleja hasta |
|---|---|---|
| 0 | Destinos de un paso | 170 px y, si no cabe, el sitio libre más cercano de todo el mapa |
| 1 | Seleccionado, `marcas` y puntas de `comparar` | igual |
| 2 | Carpetas cerradas | 110 px |
| 3 | Nuevo, cambiado o borrado, y carpetas abiertas cuyo nombre no llega a 9 px en el suelo | 70 px |
| 4 | Receta y sin cambios | 60 px |
| 5 | Apagados | 50 px |

Se piden en ese orden y, en empate, de arriba abajo. Para cada uno se prueban sitios alrededor de su ancla (el centro del tejado) y gana el de menos coste: distancia, más 25 por cada tejado ajeno que pise.

- **Nunca se pisa** otro rótulo, un botón ni la punta de una flecha de paso. El número va **dentro** del rótulo: nadie puede taparlo.
- **Tope de 40**, solo para las prioridades 3 a 5 y contando solo lo que cae en la ventana: al acercarse vuelven los nombres.
- **No dependen de `flechas` ni de `resaltado`**, así que al pasar no se mueven.
- `compacto`: solo el rótulo del seleccionado y el del paso actual, y sin botones.

Con la letra real, en Chromium, las 13 vistas sumadas (medido). Rótulos que se pisan: 0. Pasos y marcas perdidos: 0.

| Mapa | Dónde se da | Puestos | Figuras sin rótulo | Con línea guía |
|---|---|---|---|---|
| 1012×814 | Ventana de 1600×900 | 221 | 0 | 82 |
| 944×814 | Además, con captura | 223 | 0 | 109 |
| 692×714 | Ventana de 1280×800 | 261 | 11 | 175 |
| 624×714 | Además, con captura | 274 | 14 | 197 |
| 580×330 | Al ver código, sin `compacto` | 261 | 43 | 206 |

**Ficha.** Junto al nodo bajo el ratón, con el foco o primero de `resaltado.ids`: «municipio-listado» y «Nuevo · +87 −0», o «4 de 6 cambiadas». Encima de todo, sin eventos y sin mover nada. Evita los rótulos con número. Es donde se lee el número exacto que el logaritmo esconde, el estado con palabras y el nombre que no ha cabido.

**Botones.** (−) o (+) siempre, en la esquina más cercana; (◎) y (✕) al lado, subiendo por el borde derecho, en la carpeta bajo el ratón, con el foco o seleccionada. Si uno queda a menos de 18 px de otro, se corre por ese borde.

## 9. Cámara, animación, ratón y teclado

**Cámara.** Es interna: no avisa.
- Cambia `encuadre` o se llama a `encuadrar()`: encaja siempre.
- Cambian las cajas o el tamaño (`ResizeObserver`) y la persona no la ha tocado: encaja.
- Cambian las cajas y **sí** la ha tocado: conserva la escala, y la esquina cercana del último nodo pulsado se queda en el mismo píxel (medido: 0 px de desvío). Si ya no existe, la cámara no se toca.
- Arrastrar desplaza, desde 5 px; la rueda acerca hacia el cursor, de 8 a 110. Al arrastrar, los rótulos van con su ancla y se recolocan al soltar.

**Animación.** 250 ms con `k²(3 − 2k)`, cajas y cámara a la vez; lo nuevo crece desde el centro de su carpeta. Mientras dura solo se pintan figuras. Un `mostrar` a mitad parte de lo que se ve. Con `prefers-reduced-motion`, sin animación.

**Ratón.** Oyentes solo en el `<svg>`; las figuras llevan `data-id`, `data-accion`, `data-paso` o `data-flecha`. Dos trampas, las dos probadas:
- **Nada de `click`**: si se repinta con el botón apretado, el navegador no lo manda. Se guarda qué hay debajo en `pointerdown` y se compara en `pointerup`. Los cuatro ritmos que perdían clics funcionan (medido).
- **`pasar` busca con `elementsFromPoint` saltándose las flechas.** Si no, la flecha que sale bajo el ratón lo «saca» de la carpeta y el mapa parpadea. Con el ratón quieto 1,5 s, un solo aviso (medido).

La ficha sale al momento; el aviso `pasar`, a los 60 ms, para no trazar lo que solo se cruza.

**Teclado.** El `<svg>` es una sola parada de Tab, con `role="application"` y `aria-activedescendant`. Cada figura lleva `role="button"`, `aria-label` y un `id` por número (los del grafo llevan `/`).

| Tecla | Qué hace |
|---|---|
| Flechas | Al nodo más cercano dentro de 45° en esa dirección de la pantalla. Avisa `pasar` |
| Intro | `pulsar` |
| `+`, `-`, `c`, Supr | `abrir`, `cerrar`, `centrar`, `esconder` |

Las teclas que usa no suben a la página; Escape y el resto, sí: son de la app. Sin foco previo, las flechas empiezan por el seleccionado o por la primera raíz.

## 10. `ajustes.ts`

```ts
export const FIGURA = { lado: 1, base: 0.9, porLineas: 0.5, carpeta: 0.3, cerrada: 2 };
export const alturaDe = (lineas: number): number => FIGURA.base + FIGURA.porLineas * Math.log10(1 + lineas);
export const HUECO = { x: [2.2, 1.7, 1.5, 1.2, 1, 1], y: [2.8, 1.1, 0.8, 0.7, 0.7, 0.7], borde: 0.45, arriba: 0.35, nombre: 0.85 };
export const ORDEN = { porColumna: 4, barridos: 12, directo: 10, abre: 20, soloTipo: 1 };
export const COSTE = { celda: 0.2, celdaGrande: 0.3, celdasMax: 15000, girar: 0.9, cruzar: 1.6, encima: 1.2, pisar: 6, sombra: 1.6, junto: 1.5, nombre: 0.6 };
export const ROTULO = { alto: 22, letra: 13, maximo: 40, lejos: [170, 170, 110, 70, 60, 50], tejado: 25, guia: 9, minSuelo: 9 };
export const MOVIMIENTO = { ms: 250, espera: 60, arrastre: 5, escala: [8, 46, 110] };
export const OPACIDAD = { pieza: 0.15, carpeta: 0.4, encima: 0.3, contorno: 1, pasos: 0.35 };
export const COLOR = { suelo: ['#1d3247', '#234059', '#2b4d6c', '#345b7e', '#3c678e'], cerrada: '#56708a', canto: '#47698c', nombre: '#eaf4ff', contorno: '#1f3d57',
  flecha: '#a9c4de', http: '#7fe0c3', ciclo: '#ff6f91', paso: '#f4f8fc', actual: '#ff3d78', elegida: '#ffe27a', comparar: '#9aa7b4', numero: '#e0245e', oscuro: '#14212f', claro: '#eef4fa' };
```

`lejos` y `escala` van por posición: prioridad 0 a 5, y mínimo, máximo al encajar y máximo con la rueda. Los colores de estado no están aquí: vienen en `estados` del JSON.

## 11. Compilar, probar y medir

**Dependencias:** en el HTML, ninguna. De desarrollo, `typescript`, `esbuild` y `playwright`, en el `package.json` de `human-code/lib/`. El visualizador no se compila aparte: la app lo importa y esbuild lo mete en `plantilla.html`.

Los tests corren sobre los `.ts` sin compilar, con `node --test` (Node 24). Exige `"type": "module"`, imports con `.ts` y, en `tsconfig`, `strict`, `noEmit`, `noUncheckedIndexedAccess`, `allowImportingTsExtensions` y `erasableSyntaxOnly`. Datos: el `grafo.json` de ejemplo de la rama 23.

| Parte | Qué se comprueba | Receta |
|---|---|---|
| `orden` | Cadena, ciclos de 2 y 3, columna de 9, sueltos, una `inverso`; barajar la entrada da lo mismo; las cuatro capas de `back/territorio` | `test-offline-fast` |
| `colocar` | En 60 estados al azar con semilla, con filtros y sin `front`: nada se solapa ni se sale de su carpeta y **0 parejas cambian de lado** | fast |
| `flechas` | `ComprobadorUsuario` en las dos lecturas; juntar; ciclo; a trazos con un grupo; carpeta abierta como una punta; `3–8` con `back` cerrado; un paso sin `de`; en «Antes», los 9 números del paginado | fast |
| `trazar`, `iso` | `tapa` con casos a mano; ninguna flecha pisa un edificio; los caminos de `ya` no cambian | fast |
| `rotulos` | Las 13 vistas a 1012×814 y 624×714: 0 pisados y ningún paso ni marca perdido; cambiar `flechas` o `resaltado` no mueve ninguno | fast |
| `dibujar` | Alturas 0,90, 1,42 y 2,86; «45 de 45»; un nombre con `<` sale escapado; sin flechas al abrir | fast |
| `visualizador` | Chromium, `file://` y `prueba.html`: `mouse.down`, espera y `mouse.up` (`locator.click()` no ve el clic perdido); ratón quieto, un aviso; abrir con la cámara movida; arrastrar y `encuadrar()`; cambiar de versión sin que se mueva nada; teclado; consola limpia | `test-offline-slow` |

No se comparan capturas píxel a píxel: fallarían con cada retoque.

**`medir.ts`** usa las mismas funciones que la página. `node medir.ts grafo.json` imprime la tabla del apartado 2; con `--svg <carpeta>` deja el dibujo de cada caso, para ver un retoque sin abrir la app.

```ts
interface Medidas { flechas: number; cruces: number; pisan: number; largo: number; tapado: number }
medir(arbol, cajas, flechas, caminos): Medidas
cambianDeLado(arbol, a: Cajas, b: Cajas): [cambian: number, parejas: number]
medirRotulos(arbol, cajas, camara, puestos): { pisados: number; tejados: number; conGuia: number }
```

| Medida | Cómo | ¿Falla el test? |
|---|---|---|
| Flechas sobre edificios | Muestras cada 0,05 dentro de la base de un edificio o carpeta cerrada ajenos | Si no es 0 |
| Parejas que cambian de lado | Hermanos cuyos centros invierten su orden en x o en y (en x no cuentan las raíces) | Si no es 0 |
| Rótulos tapados | Con las cajas finales: un rótulo sobre otro, sobre un botón o sobre la punta de un paso | Si no es 0 |
| Pasos y marcas sin rótulo | | Si no es 0 |
| Cruces, largo, largo tapado (con `tapa`), tejados pisados, perdidos, con guía | | No: se imprimen y se miran |

Solo fallan las **reglas**. Un tope en cruces o largo rompería los tests cada vez que la persona pidiera más hueco.

Casos: cerrado, las vistas del grafo, cada carpeta y cada pieza una a una con lo que las toca, y los 60 estados al azar.

## 12. Orden de construcción

Cada paso deja algo que se puede ver o lanzar.

1. **`lib/grafo`** (tipos y `crearArbol`) y el `package.json`. Queda: los tests del árbol.
2. **`ajustes`, `iso`, `orden`, `colocar`, `flechas`, `trazar` y `medir`**. Queda: `node medir.ts` con la tabla del apartado 2, ya con el `flujo` de verdad. Es «lo primero, volver a medir» del diseño: **si pisa algún edificio, o sale claramente peor que la fila «Propio», se ajusta antes de seguir**.
3. **`dibujar`** sin rótulos, y `medir --svg`. Queda: el dibujo de cada vista en ficheros SVG.
4. **`visualizador.ts` mínimo** (`mostrar`, `encajar`, pulsar, abrir y cerrar) con `prueba.html`. Queda: un mapa que se abre y se cierra con `file://`.
5. **`rotulos`**: rótulos, números, botones, ficha y píldoras. Queda: las 13 vistas legibles.
6. **Ratón, cámara, animación y teclado**, con su test de navegador.
7. **Antes / Después, `comparar`, `compacto` y borrados.** Queda completo, y la app ya puede usarlo. En `agents_wiki/human-code/` se escribe cómo funciona y por qué.

La app puede empezar tras el paso 4: la API no cambia después.

## 13. Si quieres cambiar X, toca Y

Las cifras comparan cada cambio con los valores de partida; se midieron con una versión anterior del orden.

| La persona pide | Se toca | Qué pasa (medido) |
|---|---|---|
| Edificios más o menos altos | `FIGURA.porLineas` o `alturaDe` | De 0,3 a 0,8, los mismos cruces; el largo tapado crece con la altura |
| Carpeta cerrada más grande, canto más grueso | `FIGURA.cerrada`, `FIGURA.carpeta` | |
| Más o menos aire | `HUECO`, por profundidad | ×0,8: un 10 % menos de largo y el mapa 8 % más grande. ×1,25: de un 7 a un 15 % más de largo |
| Piezas por columna | `ORDEN.porColumna` | 5: menos cruces, pero el mapa de entrada sale un 13 % más pequeño |
| Colores de suelo, flechas y rótulos | `COLOR`. Los de estado, en `estados` del JSON | |
| Otra figura (tejado, ventanas) | `edificio()` o `superficie()` en `dibujar.ts`. Si tapa distinto, también `tapa()` | |
| Flechas que rodeen más o crucen menos | `COSTE` | Apartado 7 |
| Flechas curvas, grosor, trazos, qué color manda | `redondo()` y `estilo()` en `dibujar.ts` | |
| Flechas encima del todo, o solo debajo | `OPACIDAD.encima` a 1 o a 0 | |
| Otro algoritmo de trazado | `trazar()` entero: recibe cajas y flechas, devuelve puntos | |
| Qué rótulos salen y cuál manda | `prioridad()` en `rotulos.ts`; cuántos y hasta dónde, `ROTULO` | |
| Qué dice una carpeta cerrada o la ficha | `textoCarpeta()` y `detalle()` en `rotulos.ts` | |
| Que una cosa quede en otro sitio | Los pesos, en `ORDEN`; el algoritmo, en `capas()` y `filas()` | Recoloca el mapa |
| Otra disposición de `front` y `back` | El final de `colocar.ts` | |
| Otro botón | `botonesDe()` y una `accion` en `Aviso` | |
| Qué flechas salen al pasar o pulsar | La app, con los grupos | |
| Sin contornos en «Antes» | `OPACIDAD.contorno` a 0 | |
| Duración, zoom, espera del ratón | `MOVIMIENTO` | |
| Teclas | `onkeydown` en `visualizador.ts` | |

Después de tocar huecos, costes o alturas: `node medir.ts`.

## 14. Riesgos y lo que no está comprobado

- **`flujo` de verdad.** Los datos viejos no lo traen: se ha tomado `"no"` si el destino es un modelo. Por eso se mide otra vez en el paso 2. Cuidado al convertir los datos viejos: en ellos `implementa` va de la interfaz a la clase, al revés que en el JSON.
- **Una sola rama** y solo Chromium. Firefox, Safari y un lector de pantalla, sin probar. Tampoco más de dos raíces.
- **Sin probar en el prototipo**: piezas borradas, `compacto`, `apagados` y el paso de vuelta. Las píldoras y la ficha se han visto en capturas, sin contar cuántas no caben.
- **Mucho abierto a la vez.** Con `back/territorio` abierto dos niveles, en un mapa de 1012 px, muchas piezas pierden el rótulo y los nombres de las carpetas quedan lejos. Es falta de sitio: hay que acercarse, centrar o pasar por encima.
- **A 1280×800, dos de cada tres rótulos llevan línea guía.** Se lee, pero va justo. Lo arregla la app dando más ancho al mapa.
- El rótulo de una carpeta cerrada puede tapar la punta de una flecha que no es un paso. Evitarlo haría bailar los rótulos al pasar.
- El gris de «Comparar con…» se parece al de «receta». Si confunde, se cambia `COLOR.comparar`.

## 15. Descartado

- **ELK o dagre en la página**, **el orden en Python** y **el repaso `afina`**: apartado 2.
- **Acercar cada nodo a sus vecinos** (regresión monótona, con o sin muelle): el dibujo sale algo más corto, pero cambia parejas de arriba abajo.
- **Subir 0,3 cada nivel de carpeta**: obliga a hacer rampas en las flechas.
- **`resaltar()` como segundo método**: dos entradas que combinar. Como campo, el dibujo depende de un solo estado y sigue sin mover nada, porque se traza aparte.
- **Un campo para juntar en una carpeta** (`toca`, `juntarEn`, `enCarpeta`): siempre es la carpeta que ya se nombra en el grupo.
- **`cargar(grafo)`**: una página tiene un grafo, y sobraba el error de «`mostrar` antes de `cargar`».
- **Un `<g>` por capa y cambiar solo lo distinto**: repintar entero basta.
- **Quitar los contornos de «Antes»**: son lo que enseña que todo sigue en su sitio; pintando solo los de fuera son pocos.
- **Tab pieza a pieza**: serían hasta 200 paradas.

Para más adelante, si hace falta: conservar el orden entre generaciones, pulsar flechas con el teclado y guardar las rutas ya trazadas.

## 16. Cambios al diseño

**JSON del grafo (anexo 1): ningún campo nuevo y ningún fichero `orden.json`.** Hay que dejar escrito, y que lo compruebe `validar`:
- `flujo` y `en` van en todas las relaciones, y `en` en todos los nodos, también en las carpetas.
- `de` y `a` de una relación son siempre piezas; los `id` son únicos.
- `detalle` va en todas las `http`: de ahí sale «HTTP 16».
- `nuevo`, `cambiado`, `receta`, `igual` y `borrado` son `id` fijos de estado: el visualizador usa los cinco (borde del rótulo, prioridad y contadores). De las clases solo distingue `http`, `abre` e `implementa`.

**API (anexo 2)**

| Diseño | Ahora | Motivo |
|---|---|---|
| `crearVisualizador(contenedor)` y `cargar(grafo, orden)` | `crearVisualizador(contenedor, grafo, avisar)` | Un grafo por página y un solo oyente |
| `calcularOrden(): Promise<Orden>` | Desaparece de la API, con `Orden` | Es interno y tarda 7 ms |
| `alAvisar(f)` | El tercer argumento | |
| — | `encuadrar()` | Volver después de arrastrar |
| `flechas: {lectura, de, a}` o `null` | `lectura` arriba, y `flechas: Grupo[]` | «Sale de X **o** llega a X». `[]` es ninguna |
| — | `resaltado` | Lo del ratón y lo de las zonas de la captura, sin mover nada |
| — | `compacto` | El mapa de al lado del código |
| `visibles` sin aclarar | Piezas de las dos versiones | Antes / Después en el mismo sitio |
| `Aviso` con `id?`, `de?`, `a?` | Unión por `accion`; `paso` numérico; `pulsar` con `null` | Lo comprueba el compilador; pulsar el fondo quita la selección |

**Comportamiento (anexo 2)**
- Las carpetas no suben al anidarse: su canto cuelga hacia abajo.
- Una carpeta cerrada mide 2×2, y su rótulo va en dos líneas.
- Una carpeta nombrada en un grupo es una sola punta.
- Las filas son fijas; «acerca cada nodo a la altura de sus vecinos» deja de ser cierto.
- No hay repaso que intercambie vecinos, ni ELK.
- Tab entra y sale del mapa; dentro se va con las flechas.
- El tope de 40 rótulos no cuenta las carpetas cerradas, los pasos, el seleccionado ni las marcas, y solo mira la ventana.
- «Antes» deja contornos a trazos, y los pasos que no existían conservan rótulo y número, atenuados.

**App (anexo 3)**: sin «Calculando…» ni `calcularOrden`; `visibles` sin filtrar por versión; lo que dice «Lo que la app tiene que saber» del apartado 4.

**`diseno.md`**: las dos dudas pendientes quedan resueltas (la colocación aguanta; el orden, en la página y sin ELK). Las 32 decisiones se respetan; de la 18 se lee «por rama» como «por grafo».
