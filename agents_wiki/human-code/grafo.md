---
description: Qué es grafo.json, el JSON con todo lo que human-code enseña de una rama - dónde está escrita su forma (grafo.schema.json), lo que el esquema no dice (ids, versiones, relaciones, saltos, textos y líneas), cómo se recorre desde TypeScript con crearArbol, qué comprueba cada módulo de Python y qué no comprueba nadie, qué es el ejemplo de human-code/example y qué números suyos fijan los tests, cómo se cambia un campo y cómo se prueba
---

# El JSON del grafo

`grafo.json` lleva todo lo que human-code necesita para enseñar una rama: las carpetas y piezas del código, quién usa a quién, el
texto de los ficheros antes y ahora, las pantallas y las vistas elegidas. Es el contrato entre quien lo escribe, en Python, y
quien lo enseña, en TypeScript. Lo enseñan el
[visualizador](visualizador.md), que pinta el mapa, y la [app](app.md), la página que decide qué se ve en él y que enseña el código. Todavía no hay programa que
lo genere: se trabaja con [un ejemplo](#el-ejemplo).

Las palabras con un sentido propio (pieza, hermana, salto…) están en el [glosario](glosario.md).

## Dónde está

En `/human-code/lib/`:

| Fichero | Qué es |
|---|---|
| `grafo/grafo.schema.json` | La forma: qué campos hay, cuáles son obligatorios y qué valores admiten. Es la única copia ([ADR-01](ADR.md)) |
| `grafo/tipos.ts` | Los mismos campos, como tipos de TypeScript |
| `grafo/arbol.ts` | `crearArbol`, para recorrer un grafo |
| `grafo/index.ts` | Lo que se importa desde el resto del TypeScript: los tipos, `FORMATO` y `crearArbol` |
| `escaner/esquema.py` | Comprueba un valor contra el esquema. No sabe nada del grafo |
| `escaner/grafo.py` | Comprueba lo que une unas partes con otras, menos las vistas y los avisos. Su `Indice` sirve para consultar un grafo |
| `escaner/validar.py` | Comprueba las vistas y los avisos |
| `escaner/receta.py` | Calcula `receta.nombres`: los nombres propios de dos hermanas, que no cuentan al compararlas |
| `escaner/pantallas.py` | Calcula las vistas del grupo `pantalla`, que no se escriben a mano |
| `escaner/construir.py` | Mete el grafo y las capturas en la página ([cómo](plantilla.md#construir)) |

El Python usa solo la biblioteca estándar, con sintaxis que vale en la 3.8. El TypeScript se ejecuta con Node sin compilarlo; `tsc` solo mira
los tipos.

## Lo que no se ve en el esquema

- **El formato no nombra ningún lenguaje ni framework.** Los tipos de pieza van en `tipos`, y los nombres y colores de los
  estados, en `estados`. Los estados sí son fijos: los cinco, una vez cada uno.
- **El padre de un nodo está en `padre`**, no en el texto de su `id`.
- **Hay un solo árbol para las dos versiones.** `en` dice en cuál existe cada cosa. En una pieza depende de su estado: `borrado` es
  `antes`; `nuevo` y `receta`, `ahora`; las demás, `ambas`. En una carpeta sale de las piezas que lleva dentro.
- **El estado de una carpeta no se guarda**, ni el orden del mapa, ni el diff, ni el coloreado: los calcula quien lo enseña.
- **Cada fichero es de una sola pieza**, como código o como test.
- **`lenguaje` es el nombre que le da Shiki** (`angular-ts`, `java`…). El esquema admite cualquier texto: uno que la app no conozca sale [sin color](app.md#el-coloreado).
- **Una pieza `nuevo` también puede llevar `receta`**: dice a cuál se parece más, aunque no lo bastante para tener ese estado.
- **`de` depende siempre de `a`.** Por dónde va la ejecución lo dice `flujo` ([ADR-02](ADR.md)). Las relaciones unen piezas, nunca
  carpetas. Las de clase `http` y `datos`, y solo ellas, llevan `detalle`: las peticiones o las tablas.
- **Un renombrado es la misma pieza**: la clave en `ficheros` es la ruta de ahora, `antes` es el texto que tenía con la otra, y la
  ruta vieja está en `rutaAntes`.
- **Las líneas empiezan en 1 y el salto de línea final no abre otra**: un texto de 63 líneas que acaba en salto no tiene la 64.
- **Las zonas de una pantalla van de mayor a menor**, para que las grandes no tapen a las pequeñas al pulsar.

### Saltos

Los pasos y las flechas de una vista solo pueden ir por un salto válido, `Indice.salto_valido`:

- una flecha de ejecución: una relación `directo`, de `de` a `a`, o una `inverso`, de `a` a `de`;
- o dos, si la segunda va de una interfaz a quien la implementa: así un recorrido puede no parar en la interfaz.

No cuentan las relaciones que solo son de `antes` ni las de `flujo: "no"`. Un paso con `vuelta: true` es la respuesta de otro, y el
salto se busca al revés. Si solo existe al revés, el error lo dice y propone poner o quitar `vuelta`.

Una pieza visible dentro de una carpeta cerrada vale: se ve la carpeta. Lo que no vale, en una vista de arquitectura, es un paso
con las dos puntas dentro de la misma carpeta cerrada, porque no se vería.

### Los nombres de una receta

`receta.nombres` lo calcula `nombres`, de `receta.py`, con las entidades que se le dan: no las deduce, ni mide el parecido.

- El singular y el plural van en grupos aparte, y solo con las escrituras que aparecen en las rutas o en el código, con sus acentos.
- Se busca sin mirar los acentos, pero distinguiendo mayúsculas, y gana la forma más larga: así `ClienteService` no se lee como
  «Clientes» y «ervice». Todo en minúsculas no se puede distinguir, y `clienteservice` sí se lee mal.
- La entidad de una pieza es la del último tramo de su `id` que nombre alguna.

### Las vistas de las pantallas

`vistas_de_pantallas`, de `pantallas.py`, da una por pantalla. Se ve lo que se alcanza desde su `raiz`, más las piezas de sus zonas:

- no se pasa por una relación `abre`, que lleva a otra pantalla, ni cuentan las que solo son de `antes`;
- se incluye la pieza a la que se llega por `http`, pero no se sigue desde ella, salvo que también se llegue por otro camino;
- solo se abren las carpetas del árbol de `raiz`: si es del front, el back se queda cerrado.

## Recorrerlo desde TypeScript

`crearArbol(grafo)` da un `Arbol` de solo lectura y no cambia el grafo.

- Ordena por código de carácter y no con `localeCompare`, para que el mapa no cambie con el idioma del navegador ni con el orden
  del JSON.
- Da los nodos y las relaciones de las dos versiones: quien quiera una sola mira `en`.
- `""` es la raíz en `hijos`, `ruta` y `piezas`, pero no es un nodo: `existe("")` es `false` y `nodo("")` falla.
- Con un `id` que no existe, `nodo`, `pieza`, `esCarpeta`, `ruta` y `piezas` fallan; `hijos`, `salen` y `entran` dan una lista vacía. Si
  el `id` viene de fuera, se mira antes con `existe`.

## Comprobar un grafo

Desde `/human-code/lib`:

```bash
python3 -B -m escaner.grafo <grafo.json>
```

Dice que cumple el contrato y sale con 0, o escribe los errores y sale con 1. Va por partes, y cada una da todos sus errores:

1. La forma, con el esquema. Si falla, no se mira nada más.
2. Lo que une unas partes con otras, con `comprobar_grafo`. Si falla, no se miran las vistas.
3. Las vistas y los avisos, con `errores_de_vistas`, que también sirve para unas vistas que aún no están en el grafo.

**No lo comprueba nadie**: que `parecido` tenga dos decimales, que una pieza de `ambas` versiones tenga texto en las dos, ni que una
vista del grupo `pantalla` vaya sin pasos.

## El ejemplo

`/human-code/example/` tiene un grafo entero y real: los cambios de una rama de una aplicación de Angular y Spring. Son datos de
prueba, para construir y probar human-code con un caso de verdad; para usarlo no hacen falta.

| Fichero | Qué es |
|---|---|
| `grafo.json` | El grafo entero, con sus vistas y sus pantallas. Son 2 MB, y `.gitattributes` lo quita de los diff |
| `vistas.json` | Las vistas escritas a mano (las de arquitectura y los recorridos) y los avisos, iguales que en el grafo. Las de pantalla no están, porque se calculan |
| `pantallas.json` | Las pantallas con sus zonas, iguales que en el grafo |
| `capturas/` | El PNG de cada pantalla, con su `id` por nombre |
| `human-code.config.json` | La rama principal y las carpetas del código de ese proyecto. Todavía no lo lee nadie |

**Lleva cosas de otro proyecto**: el código entero de los ficheros del mapa, las rutas de los demás ficheros cambiados (en `fuera`) y las
capturas. Ese proyecto es público y del mismo dueño que el kit; las claves que salen en su código son las de desarrollo. Con otro
proyecto habría que volver a mirar si se puede publicar.

**No se retoca a mano**, porque dejaría de ser lo que había en la rama. Si un test del ejemplo falla, primero se mira por qué.

**Es una foto de un momento concreto.** El proyecto ha seguido cambiando, así que los números se comparan con la foto y no con él. Como
lleva el texto de cada fichero del mapa antes y ahora, con ella se puede rehacer un repositorio con esos ficheros en las dos versiones. De los
de `fuera` solo están la ruta y el motivo.

### Lo que fijan los tests

`escaner/tests/test_ejemplo.py` comprueba que cumple el contrato y que tiene esto:

- 156 piezas (25 `nuevo`, 20 `cambiado`, 47 `receta`, 64 `igual` y ninguna `borrado`) y 46 carpetas; toda pieza en `receta` lleva `nombres`.
- 399 relaciones, 184 de ellas en `ambas` versiones: 263 `directo`, 117 `no` y 19 `inverso`. Las `http` suman 24 peticiones.
- 299 ficheros en el mapa y 284 en `fuera`.
- `TrabajadorModuleImpl` implementa `ComprobadorUsuario`, con flujo `inverso`, y nada de `back/shared` depende de `back/trabajador`: es el
  caso del [ADR-02](ADR.md).
- 13 vistas: 3 de arquitectura y 2 recorridos, con código en todos sus pasos, y las 8 de pantalla, que son las que calcula `pantallas.py`. Solo
  `listado-por-paginas` lleva `comparar`.
- 8 pantallas, cada una con su captura del tamaño que dice. Las de `pantallas.json` y las vistas de `vistas.json` son las del grafo.

En TypeScript, `esquema.test.ts` lo pasa por `ajv` y `arbol.test.ts` lo recorre.

## Cambiar un campo

1. En `grafo.schema.json`. Si usa una palabra de JSON Schema que no está en `CONOCIDAS`, de `esquema.py`, hay que enseñársela: si no,
   falla.
2. En `tipos.ts` y en la tabla de `grafo/tests/esquema.test.ts`. Si la tabla no coincide con los tipos, falla `just build`; si no coincide con el
   esquema, fallan los tests. Solo compara qué campos hay y cuáles son opcionales, no sus valores: un valor nuevo de una lista
   (`flujo`, `grupo`…) se cambia a mano en los dos sitios.
3. En `grafo.py` o `validar.py`, si hay algo que comprobar que el esquema no dice.
4. En `grafo/tests/minimo.json`, si el campo es obligatorio o tiene una regla que probar.

Si el cambio hace que `/human-code/example/grafo.json` deje de cumplir el contrato, como un campo obligatorio nuevo, fallan también los
tests del ejemplo: hay que volver a generarlo, y en human-code aún no hay con qué.

## Probarlo

`just test-offline-fast` lo prueba en dos bloques, `human-code/lib` (TypeScript) y `human-code/lib/escaner` (Python). Sueltos:

```bash
(cd human-code/lib && pnpm test)                                                # necesita just setup
python3 -B -m unittest discover -s human-code/lib/escaner/tests -t human-code/lib
```

Los dos usan `grafo/tests/minimo.json`, un grafo pequeño escrito a mano con lo justo para romper cada regla, y [el ejemplo](#el-ejemplo), que
no se rompe: sirve para ver que todo vale con datos reales. En TypeScript el esquema se
comprueba con `ajv`, que es solo para los tests: así se ve que el esquema es correcto sin fiarse de `esquema.py`.
