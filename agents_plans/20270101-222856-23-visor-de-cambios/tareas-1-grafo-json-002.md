---
description: Fase 2 del JSON del grafo - human-code/example con el grafo.json entero de la rama 23, sus vistas, pantallas, capturas y configuración, sacado del prototipo, y los tests que fijan sus números.
---

# Fase 2 · El ejemplo de la rama 23

Deja `human-code/example/`, con datos reales y completos. Con él, las piezas 2 y 3 se construyen sin esperar al escáner, y el escáner tiene con qué compararse. De dónde sale cada dato y qué entra en el repositorio está en [el plan](tareas-1-grafo-json.md#de-dónde-salen-los-datos).

- [✅] Hacer los nombres de receta y las vistas de pantalla, que después usará el escáner
  Copiar [`receta.py`](tareas-1-grafo-json/borrador/escaner/receta.py) y [`pantallas.py`](tareas-1-grafo-json/borrador/escaner/pantallas.py) a `human-code/lib/escaner/` y revisarlos.

  - `receta.py`: `nombres(mia, suya, entidades)` da [`receta.nombres`](diseno/1-grafo-json.md#receta), siguiendo «Sus formas» y «Los nombres» de [Receta repetida](diseno/4-escaner.md#receta-repetida). Solo el nombre propio de cada pieza, con el singular y el plural en grupos aparte, y solo las escrituras que aparecen, con sus acentos. Se busca sin mirar los acentos, pero distinguiendo mayúsculas, y gana siempre la forma más larga. No se deducen las entidades ni se mide el parecido: eso es del escáner.
  - `pantallas.py`: `vistas_de_pantallas(nodos, relaciones, pantallas)`, según [Las vistas de las pantallas](diseno/4-escaner.md#las-vistas-de-las-pantallas).

  Tests en `human-code/lib/escaner/tests/`, con casos escritos a mano:
  - `test_receta.py`: las 10 escrituras de un nombre de dos palabras; el plural tras vocal y tras consonante, y uno irregular; `ClienteService` no se lee como el plural «Clientes» y «ervice», y `Clientes` no se queda en `Cliente`; un texto con acentos sale con ellos; la entidad del último tramo del `id` manda sobre la de sus carpetas; un grupo que solo existe en un lado lleva la otra lista vacía, y uno vacío en los dos no sale.
  - `test_pantallas.py`, con el grafo mínimo y algún caso más: no se pasa por una `"abre"`, se para en la primera pieza a la que se llega por una `"http"`, no cuenta lo de `en: "antes"`, entran las piezas de las zonas, y solo se abren las carpetas del árbol de `raiz`.

  Hecha cuando pasan los tests del escáner.
- [✅] Generar human-code/example con los datos de la rama 23
  Lanzar, desde la raíz del kit, `python3 -B <carpeta del plan>/tareas-1-grafo-json/desde_prototipo.py human-code`. Lee el prototipo, las capturas y `fuera.json`, usa los módulos de `human-code/lib/escaner/` y **no escribe nada si el resultado no cumple el contrato**. Deja `grafo.json`, `vistas.json`, `pantallas.json` y `capturas/`. Si falla porque en la fase 1 ha cambiado el nombre de algo, se adapta el programa, que es de un solo uso. No se corrige el ejemplo a mano.

  Lo que hace con los datos viejos, por si hay que mirarlo:
  - Da la vuelta a las `implementa` y les pone `flujo: "inverso"`. El `"no"` lo saca del código: en el front, si todo lo que se importa son tipos; en el back, si el destino es un `dto`, `model` o `entity`.
  - Cambia los `id` de los cuatro `rutas`, que ahora se llaman como su fichero (`municipio.routes`), y los tipos, que siguen [los adaptadores](diseno/4-escaner.md#los-adaptadores).
  - Pone `vuelta` en los dos pasos que la necesitan y escribe el `comparar` del paginado, con el camino de provincia, de `provincia-listado` a `ProvinciaDaoImpl`.
  - Pone las zonas de mayor a menor.

  Escribir además `human-code/example/human-code.config.json`, con la [configuración de la rama 23](diseno/4-escaner.md#raices) tal cual y `"ramaPrincipal": "master"`. Lo de capturar se añade en la pieza 4, al rehacer el ejemplo (`tareas-4-escaner-004.md`): hasta entonces nadie lo lee.

  En el `.gitattributes` de la raíz, con un comentario: `human-code/example/grafo.json -diff linguist-generated`. Son 2 MB que no se leen en un diff.

  Mirar a mano, en el `grafo.json`: la `receta` de `municipio-tabla` es la del [ejemplo del anexo](diseno/1-grafo-json.md#ejemplo); `ComprobadorUsuario` está en una `implementa` cuyo `de` es `TrabajadorModuleImpl`; el paso 2 de «Listado por páginas» cita la línea 19 de `municipio-api.ts`.

  Hecha cuando `python3 -B -m escaner.grafo ../example/grafo.json`, desde `human-code/lib`, dice que cumple el contrato, y lanzar otra vez el generador deja los mismos bytes.
- [✅] Fijar con tests lo que tiene que tener el ejemplo
  Son los puntos 1 a 3 de la [lista de aceptación](notas/objetivo.md#7-lista-de-aceptación), y lo que dan por hecho las otras piezas. Cuando el escáner regenere el ejemplo, estos tests dirán si ha cambiado algo.

  En `human-code/lib/escaner/tests/test_ejemplo.py`:
  - `comprobar_grafo` y `errores_de_vistas` no dan ningún error.
  - 156 piezas y 46 carpetas; estados, 25 `nuevo`, 20 `cambiado`, 47 `receta`, 64 `igual` y ninguno `borrado`; 399 relaciones, 184 con `en: "ambas"`; 263 `directo`, 117 `no` y 19 `inverso`; 24 peticiones en las `http`; 299 ficheros; 284 en `fuera`.
  - La relación de `TrabajadorModuleImpl` a `ComprobadorUsuario` es `implementa` e `inverso`, y no hay ninguna de `back/shared` a `back/trabajador`.
  - 13 vistas: 3 de arquitectura y 2 recorridos, con 9, 4, 5, 9 y 9 pasos, todos con `codigo`; y las 8 de pantalla. Solo `listado-por-paginas` lleva `comparar`. Las de `vistas.json` y sus avisos son las mismas que las del grafo, y `vistas_de_pantallas` da las otras 8.
  - Las 8 pantallas tienen su captura en `capturas/`, del tamaño que dicen (el ancho y el alto de un PNG son los bytes 16 a 24). Las pantallas de `pantallas.json` son las del grafo.
  - Toda pieza en estado `receta` lleva `nombres`.

  En `human-code/lib/grafo/tests/`: `datos.ts` lee también el ejemplo; `esquema.test.ts` lo pasa por `ajv`; y `arbol.test.ts` mira que `hijos('')` es `['back', 'front']`, que `piezas('')` son 156, que `piezas('back/territorio')` son 45 y la `ruta` de `front/api/municipio`.

  Hecha cuando pasan los dos bloques de human-code en `just test-offline-fast`.
- [✅] Comprobar que todo funciona
  Lanzar desde la raíz `just build` y `just test-offline-fast`: los dos acaban bien, con los bloques `human-code/lib` y `human-code/lib/escaner`. Además:
  - En una copia temporal del ejemplo, romper un salto y una `marca` en `grafo.json` y pasarle `escaner.grafo`: los dos salen con su vista y su número de paso. Borrar la copia.
  - `du -sh human-code/example` da unos 2,6 MB, y no hay en él rutas de la máquina (`grep -rl '/home/' human-code/example` no encuentra nada).
  - Abrir dos capturas y ver que son la pantalla que dice su nombre.
  - `git status --short` solo enseña cambios de este plan.
- [✅] Actualizar la wiki
  Cargar el skill `k-wiki` y seguirlo. En `agents_wiki/human-code/grafo.md`, un apartado sobre el ejemplo:
  - Qué es cada fichero de `human-code/example/`, para qué se usa y que son datos de prueba.
  - Qué lleva de otro proyecto: el código entero de los ficheros del mapa, las rutas de los demás y las capturas. Que es público y del mismo dueño, y que no se retoca a mano.
  - Que es una foto de un momento concreto: el proyecto ha seguido cambiando, así que los números se comparan con la foto y no con él. Como lleva los textos en las dos versiones, con ella se puede rehacer un repositorio para probar el escáner.
  - Qué números están fijados en los tests.

  Repasar que la `description` de la página y la de `agents_wiki/index.md` siguen siendo la misma frase.
