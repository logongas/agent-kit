---
description: Tareas del JSON del grafo de human-code (human-code/lib/grafo) - esquema, tipos de TypeScript, crearArbol, el comprobador del contrato en Python y el ejemplo de la rama 23 en human-code/example. En dos fases.
sources:
  - resource: diseno/1-grafo-json.md
  - resource: diseno.md
---

# Tareas 1 · El JSON del grafo

Hacer la primera pieza de human-code: el formato de `grafo.json` escrito de forma que se pueda comprobar, con qué recorrerlo, y un ejemplo real y completo, el de la rama 23. Es lo que usan las otras tres piezas para construirse y probarse.

## Intención

La de [diseno.md](diseno.md#intención). Lo propio de esta pieza: el visualizador (2), la app (3) y el escáner (4) solo se entienden entre sí por el JSON. Hoy el formato está solo en palabras, en el [anexo 1](diseno/1-grafo-json.md), y los datos de la rama 23, dentro del prototipo, con otro formato y con una relación guardada al revés. Si cada pieza lo interpreta a su manera, se verá al juntarlas.

Al acabar:

- hay un solo sitio que dice qué campos tiene el JSON, y un programa que dice, con palabras, qué incumple un fichero;
- las piezas 2 y 3 trabajan con datos de verdad sin esperar al escáner;
- el escáner encuentra hecha la comprobación del grafo y de las vistas, que necesita para `escanear` y `validar`.

## Contexto

### Lo que ya está hecho y probado

Al escribir este plan se hizo un borrador de toda la pieza, en carpetas temporales y con Node 24.22, pnpm 12.31 y Python 3.12. Está en [`tareas-1-grafo-json/`](tareas-1-grafo-json/):

| Fichero | Qué es |
|---|---|
| `borrador/package.json`, `borrador/tsconfig.json` | Los de `human-code/lib/` |
| `borrador/grafo/` | El esquema, los tipos, `crearArbol` y `index.ts` |
| `borrador/escaner/` | El comprobador (`esquema.py`, `grafo.py`, `validar.py`) y dos trozos del escáner que el ejemplo necesita (`receta.py`, `pantallas.py`) |
| [`desde_prototipo.py`](tareas-1-grafo-json/desde_prototipo.py) | Saca el ejemplo del prototipo. Es de un solo uso |
| [`fuera.json`](tareas-1-grafo-json/fuera.json) | Los 284 ficheros cambiados que no están en el mapa |

Las carpetas `borrador/grafo/` y `borrador/escaner/` van a las del mismo nombre de `human-code/lib/`. **Son el punto de partida**: se copian, se revisan contra el anexo y se cambian si hace falta. Lo que no llevan es tests, ni `__init__.py`. Con el borrador salió:

- El ejemplo entero, que cumple el contrato: 156 piezas, 46 carpetas, 399 relaciones (361 `usa`, 19 `implementa`, 10 `abre`, 5 `http` y 4 `datos`; por `flujo`, 263 `directo`, 117 `no` y 19 `inverso`), 299 ficheros, 24 peticiones HTTP, 8 pantallas, 13 vistas y 284 ficheros fuera. Estados: 25 nuevas, 20 cambiadas, 47 recetas y 64 iguales. Dos ejecuciones dan los mismos bytes.
- Las 8 vistas de pantalla calculadas tienen las mismas piezas y carpetas que las del prototipo.
- El comprobador vio 37 roturas distintas hechas a propósito, y tarda 0,1 segundos.
- `tsc` y `node --test` pasan, y `ajv` acepta el esquema en modo estricto y da por bueno el ejemplo.

### De dónde salen los datos

El proyecto de prueba **ya no es el del prototipo** (ha perdido las interfaces `HttpApi`, y salen 152 piezas), así que no se lee de él. Todo está en la carpeta de este plan:

- Los 299 ficheros del mapa, en sus dos versiones, están en [`prototipo.html`](diseno/referencias/prototipo.html). Se ha comprobado que los 169 de antes son iguales, byte a byte, a los del commit base, añadiéndoles el salto de línea del final, que el prototipo perdió.
- Los 284 de fuera no estaban en ningún sitio. Se han rehecho con el git del proyecto, quitando lo que ha cambiado después, y se han guardado en `fuera.json`. La cuenta cuadra con la de entonces. Uno (`paginado.ts`, de un ejemplo de su wiki) se ha deducido, porque ya no existe.
- Las capturas son las de [`capturas-ejemplo/`](diseno/referencias/capturas-ejemplo/).

### El kit

- `scripts/setup.sh` instala las dependencias, `scripts/build.sh` compila y `scripts/test-offline-fast.sh` lanza bloques: `bloque "<nombre>" <orden>`, con las funciones de `scripts/lib/comun.sh`. `tests_python <carpeta> [opciones]` es `python3 -B -m unittest discover -s <carpeta>`, desde la raíz del kit. Los nombres y el contrato de las recetas del `justfile` no cambian.
- `node --test` lanza los `.ts` sin compilar. Si el patrón no encuentra ningún fichero, **sale con 0**.
- En la raíz de una herramienta solo va lo que se lanza, `tests/` y `example/`; el código, en `lib/` (ADR-01 de `/agents_wiki/comun/ADR.md`). Los README son solo para el usuario (ADR-02): esta pieza no lleva ninguno. El Python del kit vale en la 3.8 (ADR-01 de `/agents_wiki/instalador/ADR.md`).

## Cómo queda

```
human-code/
├── example/                       la rama 23. Son datos de prueba
│   ├── grafo.json                 entero, con sus vistas: 2 MB, 0,2 comprimido
│   ├── vistas.json                {vistas, avisos}: las escritas a mano
│   ├── pantallas.json             {pantallas}
│   ├── human-code.config.json     la configuración para el escáner
│   └── capturas/                  8 png, 0,6 MB
└── lib/
    ├── package.json, pnpm-lock.yaml, tsconfig.json, .gitignore      de grafo, visualizador y app
    ├── grafo/
    │   ├── grafo.schema.json      la forma del JSON. La única copia
    │   ├── tipos.ts               los tipos, a la par del esquema
    │   ├── arbol.ts               crearArbol
    │   ├── index.ts               lo único que importan las otras piezas
    │   └── tests/                 *.test.ts, datos.ts y minimo.json
    └── escaner/
        ├── __init__.py
        ├── esquema.py             un valor contra el esquema. No sabe nada del grafo
        ├── grafo.py               Indice y comprobar_grafo
        ├── validar.py             errores_de_vistas
        ├── receta.py              los nombres que no cuentan al comparar dos hermanas
        ├── pantallas.py           las vistas de las pantallas
        └── tests/                 test_*.py
```

### La interfaz

Para TypeScript, `grafo/index.ts` exporta los tipos del anexo 1, `FORMATO` (`1`) y:

```ts
interface Arbol {                                 // solo lectura: nadie modifica lo que devuelve
  existe(id: unknown): id is Id;
  nodo(id: Id): Nodo;                             // falla si no existe
  pieza(id: Id): Pieza;                           // falla si no existe o es una carpeta
  esCarpeta(id: Id): boolean;
  hijos(id: Id): readonly Id[];                   // ordenados por id; "" es la raíz
  ruta(id: Id): readonly Id[];                    // de la raíz al propio nodo
  piezas(id: Id): readonly Id[];                  // los ficheros de dentro; él mismo, si lo es
  salen(id: Id): readonly Relacion[];             // las que lo tienen en `de`
  entran(id: Id): readonly Relacion[];            // las que lo tienen en `a`
  relaciones: readonly Relacion[];                // ordenadas por de, a, clase y en
  estados: readonly Estado[];
}
function crearArbol(grafo: Grafo): Arbol;
```

Es lo de [la arquitectura del visualizador](notas/arquitectura-visualizador.md#lo-que-se-necesita-de-libgrafo) más `pieza`, `esCarpeta`, `salen` y `entran`, que pide [el `Modelo` de la app](notas/arquitectura-app.md#3-ficheros). `Nodo` es `Carpeta | Pieza`, que se distinguen por `clase`. El tipo de un elemento de `avisos` se llama `AvisoDeMirar`, para no chocar con el `Aviso` del visualizador.

Para Python, con `human-code/lib` en la ruta:

```python
# esquema.py
def errores(valor, esquema=ESQUEMA, donde="") -> list[str]
def definicion(nombre) -> dict                                    # el esquema de una parte: definicion("vista")
# grafo.py
def comprobar_grafo(grafo) -> list[str]                           # todo menos las vistas y los avisos
class Indice:                                                     # Indice(grafo)
    nodos; pantallas; ficheros                                    # diccionarios por id o por ruta
    es_pieza(id); es_carpeta(id); existe_ahora(id); duena(ruta); antecesores(id)
    saltos_desde(x) -> list[str]; salto_valido(x, y) -> bool      # anexo 1, «Salto válido», sin `vuelta`
# validar.py
def errores_de_vistas(indice, vistas, avisos) -> list[str]        # las listas de un grafo entero o las de un vistas.json
# receta.py
def nombres(mia, suya, entidades, irregulares=None) -> list       # receta.nombres; además, formas, plural, usadas y entidad_propia
# pantallas.py
def vistas_de_pantallas(nodos, relaciones, pantallas) -> list     # además, alcance
```

Como programa, desde `human-code/lib`: `python3 -B -m escaner.grafo <grafo.json>` escribe los errores y sale con 1, o dice que cumple y sale con 0.

## Reglas de todas las tareas

- Ni commits ni ninguna orden de git que escriba (`add`, `stash`, `checkout`, `reset`…). **No se escribe nada en el proyecto de prueba**, ni hace falta leerlo.
- El código no nombra el proyecto de prueba ni sus entidades, tampoco en los comentarios, y no cita este plan. Sí pueden hacerlo `example/` y los tests.
- El Python, con la biblioteca estándar y válido en la 3.8: sin `match`, `removeprefix` ni `list[str]` fuera de una anotación. Cada módulo lleva `from __future__ import annotations`.
- El TypeScript, sin nada que haya que compilar (`erasableSyntaxOnly`): ni `enum` ni propiedades en el constructor. Los imports acaban en `.ts`.
- Textos, comentarios y nombres, en español.
- Si el borrador y el [anexo 1](diseno/1-grafo-json.md) se contradicen, manda el anexo.

## Fases

1. [El contrato](tareas-1-grafo-json-001.md): el esquema, los tipos, `crearArbol` y el comprobador, probados con un grafo mínimo y dentro de las recetas de `just`.
2. [El ejemplo de la rama 23](tareas-1-grafo-json-002.md): `human-code/example/`, entero y comprobado, con los números de la lista de aceptación.

## Decisiones

Las de [diseno.md](diseno.md#decisiones), sobre todo la 19 (esquema genérico), 21 (máximo de 4 vistas de arquitectura), 25 (usar human-code no necesita Node), 28 («Comparar con…») y 31 (borrados y renombrados). Y las de [registro.md](notas/registro.md); las que se han tomado al escribir este plan son:

- **El esquema es la única copia de la forma, y Python lo interpreta** con un módulo de unas 80 líneas. El [anexo 4](diseno/4-escaner.md#comprobaciones) decía de comprobarla a mano. **Candidata a ADR**, en `agents_wiki/human-code/ADR.md`.
- **«Depende de» y «por aquí pasa la ejecución» son dos campos** (anexo 1, `relaciones`). Ya estaba en el diseño. **Candidata a ADR**, en el mismo fichero.
- **El comprobador vive en `escaner/`**, en Python: lo necesitan `escanear` y `validar`, que no pueden pedir Node.
- **Tipos escritos a mano, con un test que los compara con el esquema.**
- **`ajv`, solo para los tests**: comprueba que el esquema es correcto y que el intérprete propio no lo entiende a su manera.
- **El ejemplo sale de la foto del prototipo, no de la carpeta viva.**
- **El código del proyecto de prueba entra sin retocar**: 299 ficheros, las rutas de 284 más y 8 capturas. El proyecto es público y del mismo dueño; se ha buscado, y no hay datos de personas reales ni rutas de la máquina. La contraseña y la clave de firma que salen son las de desarrollo.
- **El programa que saca el ejemplo se queda en la carpeta del plan.** Lo aprovechable para el escáner (`receta.py`, `pantallas.py`, `grafo.py` y `validar.py`) sí va a `human-code/lib/escaner/`.

## Documentación

Con el skill `k-wiki`, al acabar cada fase:

| Fase | Página |
|---|---|
| 1 | Nuevas: `agents_wiki/human-code/grafo.md` (qué es el JSON, dónde está escrita su forma, qué mira cada módulo, cómo se cambia un campo), `agents_wiki/human-code/glosario.md` y `agents_wiki/human-code/ADR.md`, con los dos ADR de abajo |
| 1 | `agents_wiki/index.md`: `human-code/` en la lista de carpetas, un apartado con sus páginas y la tabla de recetas (`setup`, `build` y `test-offline-fast`) |
| 1 | `AGENTS.md`, en «Carpetas»: la línea de `human-code/` |
| 1 | `agents_wiki/comun/ADR.md`, ADR-01: `human-code/` en la lista de herramientas |
| 2 | `agents_wiki/human-code/grafo.md`: el ejemplo, qué datos lleva y de dónde son |

Texto propuesto de los ADR:

```markdown
## ADR-01 · La forma del JSON está escrita una sola vez, en un esquema que Python interpreta

**Contexto:** el JSON lo escribe Python y lo lee TypeScript. Usar human-code no puede pedir nada que instalar, y la biblioteca estándar de Python no trae con qué comprobar un JSON Schema.
**Decisión:** la forma está en `human-code/lib/grafo/grafo.schema.json`. `escaner/esquema.py` interpreta las palabras de JSON Schema que usa, y falla si aparece otra. En código solo se comprueba lo que un esquema no puede decir: referencias, saltos, líneas citadas.
**Alternativas descartadas:** comprobar cada campo a mano en Python (dos copias de lo mismo, que se separan en cuanto se añade un campo); el paquete `jsonschema` (obliga a instalar algo); generar los tipos de TypeScript desde el esquema (otra dependencia y un fichero generado, para unas 70 líneas que un test ya compara).
**Consecuencias:** un campo nuevo se añade en el esquema y en `tipos.ts`. Si el esquema necesita una palabra nueva, hay que enseñársela a `esquema.py`. Un campo desconocido es siempre un error.

## ADR-02 · «Depende de» y «por aquí pasa la ejecución» son campos distintos de una relación

**Contexto:** quien implementa una interfaz depende de ella, pero la ejecución va al revés, de la interfaz a quien la implementa. Con un solo sentido, el mapa decía que un módulo común dependía de uno de negocio, y era falso.
**Decisión:** `de` depende siempre de `a`, y `flujo` dice por dónde va la ejecución: `directo`, `inverso` o `no`. Ninguna pieza mezcla las dos lecturas en una misma flecha.
**Alternativas descartadas:** guardar la relación en el sentido de la ejecución (la dependencia sale al revés); guardar dos relaciones (se pintan como un ciclo que no existe).
**Consecuencias:** un salto de un recorrido se busca con `flujo`, no con `de` y `a`. Quien pregunta «a quién afecta» tiene que subir de la clase a su interfaz.
```

## Dudas pendientes

Ninguna.

## Descartado

- **Leer el ejemplo del proyecto de prueba vivo**: ha cambiado y no da los números del diseño.
- **Un ejemplo pequeño inventado, en vez del real**: no enseña los problemas de verdad (carpetas grandes, el SQL de 767 KB, rótulos que no caben). El grafo mínimo de los tests es otra cosa: sirve para romperlo regla a regla.
- **Quitar del ejemplo el SQL grande**: es más de la mitad del texto, pero comprimido pesa poco, y es el caso que prueba que la página no se bloquea.
- **Guardar el programa que lee el prototipo en `human-code/`**: nombraría el proyecto de prueba y dejaría de valer al llegar el escáner.
- **Juntar `vistas.json` y `pantallas.json` en `grafo.json` y no guardarlos**: son la entrada de `validar` y de `escanear`, y el modelo de cómo se escriben.
- **Generar los tipos desde el esquema**, **comprobar la forma a mano** y **`jsonschema`**: en el ADR-01.

## Fuera de alcance

- El visualizador (2), la app (3) y el escáner (4): adaptadores, git, el parecido de las recetas, deducir las entidades, las órdenes de `human-code.sh` y unir `vistas.json` a un grafo.
- Instalar human-code, su `README.md` y su comando: son de la pieza 4.
- Las dependencias de las otras piezas (`esbuild`, `playwright`, Shiki…).
