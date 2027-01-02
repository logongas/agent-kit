---
description: Fase 1 del JSON del grafo - human-code/lib con el esquema, los tipos, crearArbol y el comprobador en Python, sus tests con un grafo mínimo y su sitio en setup, build y test-offline-fast.
---

# Fase 1 · El contrato

Deja escrito el formato de `grafo.json` de forma que se puede comprobar, y con qué recorrerlo desde TypeScript. Todavía sin el ejemplo: se prueba con un grafo mínimo. Las reglas y la interfaz están en [el plan](tareas-1-grafo-json.md#cómo-queda).

- [✅] Crear human-code/lib con el esquema, los tipos y su sitio en just
  Partir de [`borrador/`](tareas-1-grafo-json/borrador/): `package.json` y `tsconfig.json` van a `human-code/lib/`, y `grafo.schema.json`, `tipos.ts` e `index.ts`, a `human-code/lib/grafo/`. `index.ts` exporta también `arbol.ts`, que es de la tarea siguiente: hasta entonces, sin esa línea. Repasar el esquema y los tipos campo a campo con el [anexo 1](diseno/1-grafo-json.md): si no coinciden, manda el anexo. Añadir `human-code/lib/.gitignore` con `node_modules/` y el `pnpm-lock.yaml` que deja `pnpm install`. Las versiones son exactas, como pide la app, y se han probado con el borrador: no se cambian por un rango.

  **El grafo mínimo**, `human-code/lib/grafo/tests/minimo.json`: escrito a mano, válido, de nombres neutros (`cliente`, `pedido`) y con lo justo para poder romper cada regla en los tests de esta fase. Lo usan los tests de las dos lenguas, y lleva:
  - Dos raíces con alguna carpeta dentro y una pieza de cada estado, también una `borrado`, con sus ficheros de pocas líneas y un test. Una renombrada, con `rutaAntes`. Una con `receta` y `nombres`.
  - Una interfaz con quien la implementa (`flujo: "inverso"`), quien la llama, una relación con `flujo: "no"`, una `"abre"`, una `"http"` y una `"datos"` con su `detalle`, y una de `en: "antes"`.
  - Una pantalla con dos zonas, una de ellas `"abre"`; su vista de grupo `"pantalla"`; una vista de arquitectura con un paso sin `de`, uno normal, uno que salta la interfaz y uno con `vuelta`, todos con `codigo`, y con `flechas`, `rotulos`, `notas`, `pantalla` y `comparar`; un aviso con `codigo`; y un fichero en `fuera`.

  Las reglas que tiene que cumplir son las de los borradores de `grafo.py` y `validar.py`: se puede comprobar ya con ellos, sin copiarlos aún.

  **Tests**, en `human-code/lib/grafo/tests/`, con `node:test` y `node:assert/strict`. `datos.ts` lee el esquema y el grafo mínimo. `esquema.test.ts` comprueba:
  - Con `ajv` (`import { Ajv2020 } from 'ajv/dist/2020.js'`, opciones `strict: true, strictRequired: false, allowUnionTypes: true, allErrors: true`), que el esquema compila, que el grafo mínimo vale y que deja de valer con un campo de más, con otro `formato` y sin un campo obligatorio.
  - Que los tipos dicen lo mismo que el esquema. Una tabla con todos los tipos que tienen su definición en el esquema, hecha así, falla al compilar si se separa del tipo y falla en el test si se separa del esquema (sus `properties` y `required`):

    ```ts
    type Campos<X> = { [K in keyof X]-?: undefined extends X[K] ? 'opcional' : 'va' };
    const nota: Campos<Nota> = { titulo: 'va', texto: 'va' };
    ```

  **En el kit:**
  - `scripts/setup.sh`: `(cd human-code/lib && pnpm install --frozen-lockfile)`, al final.
  - `scripts/build.sh`: `(cd human-code/lib && pnpm run tipos)`, que es `tsc`. No genera nada: solo mira los tipos.
  - `scripts/test-offline-fast.sh`: un bloque `"human-code/lib"`, que entra en la carpeta y lanza `pnpm test`; si no hay `node_modules`, falla diciendo que se lance antes `just setup`, como `entrar_human_markdown` en `scripts/lib/comun.sh`. El patrón del `package.json`, `*/tests/*.test.ts`, ya vale para `visualizador/` y `app/`, y deja fuera las subcarpetas de `tests/`, donde irán los de navegador.
  - Los comentarios de esos scripts y los de las recetas `setup` y `build` del `justfile`, que solo hablan de human-markdown.

  Hecha cuando, desde la raíz, `just build` acaba bien y `just test-offline-fast` enseña el bloque nuevo con sus tests, que no son 0.
- [✅] Hacer crearArbol, para recorrer el grafo desde TypeScript
  Copiar `arbol.ts` del [borrador](tareas-1-grafo-json/borrador/grafo/arbol.ts) a `human-code/lib/grafo/`, revisarlo y exportarlo en `index.ts`. La interfaz y lo que promete cada función están en [La interfaz](tareas-1-grafo-json.md#la-interfaz): es lo que piden [el visualizador](notas/arquitectura-visualizador.md#lo-que-se-necesita-de-libgrafo) y [la app](notas/arquitectura-app.md#3-ficheros).

  Lo que no se ve a simple vista:
  - Se ordena por código de carácter, no con `localeCompare`: el mapa no puede cambiar con el idioma del navegador.
  - Están los nodos y las relaciones de las dos versiones. Quien quiera una sola mira `en`.
  - Las listas son `readonly`, para que `tsc` no deje darles la vuelta ni ordenarlas en su sitio. Calcularlas dos veces da la misma.
  - No cambia el grafo que recibe.

  Tests en `tests/arbol.test.ts`, con el grafo mínimo: los hijos de la raíz (`""`) y los de una carpeta, en orden; `ruta` de una pieza, de una raíz y de `""`; `piezas` de una carpeta, de una pieza y de `""`; `salen` y `entran`; barajar los nodos y las relaciones de la entrada da lo mismo; `nodo` y `pieza` fallan, nombrando el `id`, con uno que no existe, y `pieza`, con una carpeta; `existe` con algo que no es un texto; y el grafo no cambia.

  Hecha cuando pasan los tests y `pnpm run tipos` no da errores en `human-code/lib`.
- [✅] Comprobar en Python que un grafo cumple el contrato
  Copiar [`esquema.py`](tareas-1-grafo-json/borrador/escaner/esquema.py) y [`grafo.py`](tareas-1-grafo-json/borrador/escaner/grafo.py) a `human-code/lib/escaner/`, con un `__init__.py` vacío, y revisarlos con el [anexo 1](diseno/1-grafo-json.md). `grafo.py` nombra a `validar.py` dentro de `main`: llega en la tarea siguiente, así que aquí no se prueba lanzarlo como programa.

  - `esquema.py` interpreta `grafo.schema.json`. Solo conoce las palabras que se usan y lanza un `ValueError` con cualquier otra, para que una regla del esquema no se ignore sin que nadie lo sepa. Cada error dice dónde: «vistas[2].pasos[0]: falta «frase»».
  - `grafo.py` comprueba lo que el esquema no puede decir y da **todos** los errores, no solo el primero. Si falla la forma, da solo esos, porque lo demás no se puede mirar. No comprueba las vistas ni los avisos.
  - `Indice` no cambia el grafo, y `antecesores` no se cuelga con un grafo que tiene ciclos.

  Tests con `unittest` en `human-code/lib/escaner/tests/` (con su `__init__.py`), sobre copias de `human-code/lib/grafo/tests/minimo.json`:
  - `test_esquema.py`: un caso por cada palabra de `CONOCIDAS` que comprueba algo, `true` donde va un número, y una palabra desconocida.
  - `test_grafo.py`: el mínimo no da errores. Un caso por cada error que puede dar `grafo.py`, que rompe una sola cosa y mira el mensaje; entre ellos, un `id` repetido, un padre que no existe, un ciclo, un `en` que no cuadra con el estado o con lo que hay dentro, un fichero en dos piezas y otro en ninguna, una relación con una carpeta, una repetida, un `detalle` que falta y otro que sobra, una receta sin hermana, zonas de menor a mayor y `fuera` desordenado. `salto_valido`: directo, el de una interfaz a quien la implementa y el que se salta la interfaz valen; al revés, con `flujo: "no"` y con `en: "antes"`, no.

  En `scripts/test-offline-fast.sh`, el bloque `"human-code/lib/escaner"`: `tests_python human-code/lib/escaner/tests -t human-code/lib`. Hace falta `-t` para que se pueda importar `escaner`.

  Hecha cuando `just test-offline-fast` enseña el bloque nuevo y pasa.
- [✅] Comprobar en Python las vistas y los avisos
  Copiar [`validar.py`](tareas-1-grafo-json/borrador/escaner/validar.py) a `human-code/lib/escaner/` y revisarlo con los apartados [`vistas`](diseno/1-grafo-json.md#vistas), [`avisos`](diseno/1-grafo-json.md#avisos) y [Salto válido](diseno/1-grafo-json.md#salto-válido) del anexo 1, y con [lo que rechaza `validar`](diseno/4-escaner.md#lo-que-rechaza-validar), del 4.

  `errores_de_vistas(indice, vistas, avisos)` sirve para las de un grafo entero y para las de un `vistas.json` que aún no se ha unido. Por eso quedan fuera las dos reglas que solo son de `vistas.json` y que pondrá el escáner: que no haya vistas del grupo `"pantalla"` ni un `id` que empiece por `pantalla-`. Tampoco se hacen aquí la orden `validar` ni unir las vistas al grafo.

  Ojo con dos cosas que parecen errores y no lo son: una pieza visible dentro de una carpeta cerrada vale, y un paso con `vuelta` es válido si el salto existe al revés.

  Tests en `tests/test_validar.py`, sobre el grafo mínimo: no da errores, y un caso por cada regla de la lista, con su mensaje. Entre ellos: el salto que solo existe al revés, que propone `"vuelta": true`; la quinta vista de arquitectura; la marca que no está en sus líneas y la que está repartida entre dos; líneas que no hay, también la siguiente a la última en un texto que acaba en salto de línea, que no existe aunque `split("\n")` dé un trozo vacío; código que no es de ninguna de las dos puntas; un paso que no se vería, por tener las dos puntas en la misma carpeta cerrada; `comparar` con una flecha que no existe; y varios errores a la vez, que salen todos.
  Probar también `python3 -B -m escaner.grafo` desde `human-code/lib`: con el mínimo sale con 0; con uno roto, escribe los errores y sale con 1.

  Hecha cuando pasan los tests del escáner.
- [✅] Comprobar que todo funciona
  Lanzar desde la raíz `just build` y `just test-offline-fast`: los dos acaban bien, y en el segundo salen los bloques `human-code/lib` y `human-code/lib/escaner`, con tests. Además:
  - Borrar `human-code/lib/node_modules` y lanzar `just setup`: lo instala todo. Lanzarlo otra vez no cambia nada.
  - Quitar un campo de `tipos.ts` hace fallar `just build`, y quitarlo solo del esquema, los tests. Dejarlo después como estaba.
  - Los `.py` de `human-code/lib` se analizan con `ast.parse(texto, feature_version=(3, 8))`, para ver que valen en la 3.8.
  - `git status --short` no enseña `node_modules` ni `__pycache__`, y nada de `human-code/lib` fuera de los tests nombra el proyecto de prueba (`grep -rniE 'mislata|municipio|provincia|trabajador' human-code/lib --include=*.py --include=*.ts --include=*.json --exclude-dir=node_modules --exclude-dir=tests`).
- [✅] Actualizar la wiki
  Cargar el skill `k-wiki` y seguirlo. Lo de la fase 1 de [Documentación](tareas-1-grafo-json.md#documentación):
  - `agents_wiki/human-code/grafo.md`, `agents_wiki/human-code/glosario.md` (pieza, carpeta, receta, hermana, relación y su `flujo`, salto, vista, paso, zona, fuera) y `agents_wiki/human-code/ADR.md`, con los dos ADR cuyo texto está allí, `ADR-01` y `ADR-02`. Las otras piezas añadirán los suyos detrás.
  - `agents_wiki/index.md`, el ADR-01 de `agents_wiki/comun/ADR.md` y la línea de `human-code/` en «Carpetas» del `AGENTS.md`, que de momento es «un visor de los cambios de una rama; en construcción».

  La wiki no repite la lista de campos, que está en el esquema: dice dónde está y lo que no se ve en él. No nombra los planes ni los enlaza.
