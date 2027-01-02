---
description: El formato de grafo.json, campo a campo, con los saltos válidos de las vistas y un ejemplo real de la rama 23. Es el contrato entre el escáner, el skill, la app y el visualizador.
---

# 1. El JSON del grafo

`grafo.json` tiene todo lo que hace falta para enseñar una rama. Lo escribe el [escáner](4-escaner.md), lo carga la [app](3-app.md) y la app se lo pasa al [visualizador](2-visualizador.md). No nombra ningún lenguaje ni framework: los tipos y los estados son listas que van dentro del propio JSON.

Reglas generales:

- Los `id` de los nodos son únicos, rutas con `/` y estables entre ejecuciones. Nadie deduce nada de su texto: el padre está en `padre`.
- Toda referencia (`padre`, `de`, `a`, `raiz`…) apunta a un `id` que existe.
- Las rutas de fichero parten de la raíz del repositorio, con `/`. Las líneas empiezan en 1, y el salto de línea final no abre otra: un texto de 63 líneas que acaba en salto no tiene la 64.
- Hay un solo árbol para las dos versiones. Lo que solo existe en una lo dice el campo `en`: `"antes"`, `"ahora"` o `"ambas"`.
- Un campo opcional que no se usa no se escribe. Los demás van siempre, aunque sean una lista vacía.

El formato no lleva el orden del mapa: lo calcula el visualizador al abrir la página. Tampoco hay ningún fichero `orden.json`.

## Raíz

| Campo | Qué es |
|---|---|
| `formato` | Versión de este formato: `1`. Con otra, `construir` y la app se niegan |
| `comparacion` | `{titulo, base, actual}`: qué se compara. `base` es un commit; `actual`, un commit o `"trabajo"` (la carpeta de trabajo) |
| `estados` | `[{id, nombre, color}]`, en el orden de la leyenda |
| `tipos` | `[{id, nombre}]` |
| `nodos` | El árbol |
| `relaciones` | Quién usa a quién |
| `ficheros` | El contenido, por ruta |
| `pantallas` | Las capturas y sus zonas |
| `vistas` | Lo que se ha elegido enseñar |
| `avisos` | La lista corta de «qué mirar» |
| `fuera` | Los ficheros cambiados que el mapa no enseña |

Los `id` de estado son fijos y están siempre los cinco: `nuevo`, `cambiado`, `receta`, `igual` y `borrado`. La app y el visualizador los distinguen; su nombre y su color sí se pueden cambiar. Los `id` de `tipos` son libres.

## `nodos`

Un nodo es una carpeta o una pieza. Una pieza puede juntar varios ficheros.

| Campo | En | Qué es |
|---|---|---|
| `id`, `padre`, `nombre` | todos | `padre` es `null` en las raíces (`front`, `back`) |
| `clase` | todos | `"carpeta"` o `"fichero"`. Decide la figura |
| `en` | todos | En qué versión existe. El de una carpeta sale de sus piezas: `"ambas"` si tuvo alguna en cada versión |
| `tipo` | fichero | Un `id` de `tipos` |
| `estado` | fichero | Un `id` de `estados` |
| `lineas` | fichero | `{mas, menos}`, sumando sus ficheros, sin los tests. Decide la altura |
| `ficheros` | fichero | Rutas que forman la pieza, en el orden de las pestañas. Al menos una |
| `rutaAntes` | fichero, opcional | `{ruta: ruta de antes}`, de los ficheros renombrados. La pieza es la misma, con el `id` de ahora |
| `tests` | fichero | Rutas de sus tests. No cuentan en `lineas` ni en `estado` |
| `receta` | fichero, opcional | La pieza hermana a la que más se parece: ver abajo |

Una pieza `borrado` tiene `en: "antes"`; una `nuevo` o `receta`, `en: "ahora"`. El estado de una carpeta no se guarda: se calcula contando lo que tiene dentro.

### `receta`

`{de, parecido, nombres?}`. Va también si no llega al límite y la pieza es `nuevo`: dice por qué no es receta.

| Campo | Qué es |
|---|---|
| `de` | El `id` de la hermana |
| `parecido` | Cuánto se parecen, de 0 a 1, con dos decimales |
| `nombres` | `[{mio: [formas], suyo: [formas]}]`: los textos que no cuentan al comparar las dos |

`nombres` permite que `municipio-tabla` y `provincia-tabla` se comparen sin que salte a la vista cada «municipio»:

```json
"nombres": [
  { "mio": ["Municipio", "municipio"], "suyo": ["Provincia", "provincia"] },
  { "mio": ["Municipios", "municipios"], "suyo": ["Provincias", "provincias"] }
]
```

- Cada elemento es un **grupo de nombres que valen lo mismo**. Hay dos: primero el singular y después el plural. Un grupo vacío en los dos lados no se escribe; en uno solo, sí, con su lista vacía.
- Dentro de un grupo van todas las escrituras que aparecen de verdad en los ficheros de esa pieza o en su ruta, con guiones, mayúsculas, acentos y espacios: `comunidad-autonoma`, `ComunidadAutonoma`, «Comunidad autónoma». Las dos listas no van por parejas ni tienen que medir lo mismo.
- Son textos literales: se distinguen mayúsculas y acentos. Gana siempre la forma más larga.
- Solo el nombre **propio** de cada pieza. El del padre o el del hijo se queda encendido: es justo el «salvo esto».
- Sin `nombres`, no se ofrece comparar con la hermana.

Cómo se saca, en [el escáner](4-escaner.md#receta-repetida).

## `relaciones`

`{de, a, clase, flujo, en, detalle?}`. `de` y `a` son siempre **piezas**, nunca carpetas, y `de` **depende de** `a`. Por dónde pasa la ejecución lo dice `flujo`:

| `flujo` | Significado | Ejemplo |
|---|---|---|
| `"directo"` | La ejecución va de `de` a `a` | Un listado usa su API |
| `"inverso"` | Va de `a` a `de`: se llama a la interfaz y responde quien la implementa | `TrabajadorModuleImpl` implementa `ComprobadorUsuario` |
| `"no"` | No pasa: solo usa su tipo | Un servicio que recibe un modelo |

Con un solo sentido, el prototipo decía que `shared` dependía de `trabajador`, y era falso. Con los dos campos, el mapa de dependencias solo pinta `trabajador → shared`, y un recorrido puede ir de `shared` a `trabajador`. **Ninguna pieza mezcla las dos lecturas en la misma flecha.**

`clase` dice cómo es la relación: `"usa"`, `"abre"` (abre otra pantalla o diálogo), `"implementa"`, `"http"` y `"datos"`. Un escáner puede añadir otras: quien no conozca una clase la trata como `"usa"`.

`detalle` es una lista de textos. Es obligatorio en las `"http"` (las peticiones, `GET /api/Municipio/{}`) y en las `"datos"` (las tablas); en las demás no va.

Dos piezas pueden tener varias relaciones, pero no dos con la misma `clase` y el mismo `en`.

### Salto válido

Lo usan los pasos y las `flechas` de las vistas. Una **flecha de ejecución** de `x` a `y` es una relación de ahora (`en` distinto de `"antes"`) con `flujo: "directo"`, `de: x` y `a: y`; o con `flujo: "inverso"`, `de: y` y `a: x`. El salto de `x` a `y` es válido si:

- hay una flecha de ejecución de `x` a `y`; o
- hay una de `x` a una interfaz `i`, y otra de `i` a `y` que viene de una relación `"inverso"`. Así un recorrido va del caso de uso a `MunicipioServiceImpl` sin parar en `MunicipioService`.

Con `vuelta: true`, el paso es la respuesta de uno de ida: vale si el salto válido es de `y` a `x`. Por ejemplo, el diálogo que al cerrarse devuelve `true` al listado que lo abrió. De los saltos del prototipo, solo dos la necesitan: el 4 de «Padre e hijos» y el 5 de «Listado y detalle» (comprobado).

## `ficheros`

Objeto con la ruta como clave: `{lenguaje, antes, ahora}`. Están todos los de las piezas y los de sus tests, hayan cambiado o no. `antes` y `ahora` son el texto completo, o `null` si no existe en esa versión. En un renombrado, la clave es la ruta de ahora y `antes` es el texto que tenía en la otra.

`lenguaje` es un nombre de Shiki. La página conoce `angular-ts`, `angular-html`, `scss`, `java`, `sql` y `properties`. Uno desconocido no es un error: sale sin color.

Ni el coloreado ni el diff van aquí: los calcula la app al abrir el fichero. Es lo que más engordaba la página.

## `pantallas`

| Campo | Qué es |
|---|---|
| `id`, `nombre` | `id`, con minúsculas, números y guiones: da nombre a su captura y a su vista. Único |
| `imagen` | Ruta relativa al JSON; un `data:` si va incrustada; o `null` si no hay captura, y entonces se ven sus zonas sobre un recuadro |
| `ancho`, `alto` | Tamaño en píxeles, el de las coordenadas de las zonas |
| `raiz` | Piezas que la forman, la propia al final: `[marco, página]`. Al menos una |
| `nota` | Opcional. Por ejemplo, que no tiene componente propio |
| `zonas` | `[{id, x, y, ancho, alto, nodo, accion, rotulo?, fuera?}]` |

En una zona, `id` es único dentro de su pantalla y `nodo`, una pieza. `accion` es `"contiene"` (ahí está el componente) o `"abre"` (un botón que lo abre). `fuera: true` si no se ve en la captura, como el paginador, que queda más abajo; entonces `rotulo` lo dice («paginador, más abajo»).

El orden de la lista es el de las letras (A, B…), y las de después se pueden pulsar encima de las de antes: por eso van de mayor a menor.

## `vistas`

Una vista es una selección del mapa. Las de arquitectura, los recorridos y las pantallas tienen la misma forma.

| Campo | Qué es |
|---|---|
| `id`, `nombre` | `id`, con minúsculas, números y guiones: sale en la dirección de la página. Único |
| `grupo` | `"arquitectura"` (4 como máximo), `"recorrido"` o `"pantalla"`. Las del último las genera el escáner |
| `ejemplo` | Opcional: con qué se cuenta («municipio») |
| `abiertas` | Carpetas abiertas. Si está una, están todas las que la contienen |
| `visibles` | Piezas que se ven. Puede haberlas dentro de una carpeta que no está en `abiertas`: entonces se ve la carpeta, cerrada |
| `flechas` | `[{de, a}]`, las que acompañan sin ser un paso |
| `pasos` | `[{de, a, frase, vuelta?, codigo?}]`. El número es su posición, desde 1. `de` es `null` solo en el primero, si empieza la persona. Vacío en las pantallas |
| `rotulos` | Opcional, `{nodo: texto}`: rótulo distinto en esta vista («+ paginador») |
| `pantalla` | Opcional, `{id, zonas}`: captura, y los `id` de las zonas que llevan letra |
| `notas` | Opcional, `[{titulo, texto}]`: «Igual en», «Salvo» |
| `comparar` | Opcional, `{nombre, visibles, flechas}`: el camino normal, en gris. Como en la vista; sus carpetas las abre la app |

Las puntas de `pasos` y `flechas` están en `visibles`. Las de `comparar.flechas`, en `comparar.visibles` o en `visibles`.

`codigo` es `{fichero, desde, hasta, marca?}`. No lleva el texto: se lee de `ficheros[fichero].ahora`. `marca` es un texto literal que está **dentro de una** de esas líneas, no repartido entre dos. En un paso, el fichero es de la pieza `de` o de la `a`. Conviene citar una o dos líneas: se ven en una banda de alto fijo.

Las reglas completas, en [lo que rechaza `validar`](4-escaner.md#lo-que-rechaza-validar).

## `avisos`

`[{titulo, texto, nodos, codigo?}]`: qué mirar primero. Como las vistas, lo escribe el skill. `nodos` lleva al menos uno, pieza o carpeta; el primero es el que queda seleccionado al pulsar el aviso.

## `fuera`

`[{ruta, motivo}]`, por orden de ruta: cada fichero que la rama ha cambiado, creado o borrado y que no está en ninguna pieza ni entre sus tests. Lo escribe `escanear`. En la rama 23 eran 284 de 457: sin esta lista parecería que no existen.

`motivo` es un texto para la persona, y se repite igual en todos los del mismo caso, para agruparlos. Los del escáner están en [su anexo](4-escaner.md#lo-que-queda-fuera-del-mapa).

```json
"fuera": [
  { "ruta": "agents_wiki/index.md", "motivo": "No está en ninguna raíz" }
]
```

## Ejemplo

Datos reales de la rama 23, de la foto del prototipo. Está recortado: solo van algunas piezas, y de `ficheros`, uno, con el texto cortado en `…`; en el fichero real van todos y enteros. Las líneas citadas existen. También se ha quitado la `receta` de las piezas cuya hermana no está aquí.

```json
{
  "formato": 1,
  "comparacion": { "titulo": "Rama 23", "base": "db5431386a86da86e6bcf7f9c6594372ff24292b", "actual": "trabajo" },
  "estados": [
    { "id": "nuevo", "nombre": "Nuevo", "color": "#f99b1c" },
    { "id": "cambiado", "nombre": "Cambiado", "color": "#5bb8f5" },
    { "id": "receta", "nombre": "Receta repetida", "color": "#7d92aa" },
    { "id": "igual", "nombre": "Sin cambios", "color": "#3a5068" },
    { "id": "borrado", "nombre": "Borrado", "color": "#ff8fa8" }
  ],
  "tipos": [
    { "id": "pagina", "nombre": "Página" },
    { "id": "componente", "nombre": "Componente" },
    { "id": "api", "nombre": "API" },
    { "id": "controller", "nombre": "Controlador" }
  ],
  "nodos": [
    { "id": "front", "padre": null, "nombre": "front", "clase": "carpeta", "en": "ambas" },
    { "id": "front/api", "padre": "front", "nombre": "api", "clase": "carpeta", "en": "ambas" },
    { "id": "front/features/territorio", "padre": "front", "nombre": "features/territorio", "clase": "carpeta", "en": "ahora" },
    { "id": "front/features/territorio/municipio", "padre": "front/features/territorio", "nombre": "municipio", "clase": "carpeta", "en": "ahora" },
    { "id": "front/features/territorio/provincia", "padre": "front/features/territorio", "nombre": "provincia", "clase": "carpeta", "en": "ahora" },
    { "id": "back", "padre": null, "nombre": "back", "clase": "carpeta", "en": "ambas" },
    { "id": "back/territorio", "padre": "back", "nombre": "territorio", "clase": "carpeta", "en": "ahora" },
    { "id": "back/territorio/controller", "padre": "back/territorio", "nombre": "controller", "clase": "carpeta", "en": "ahora" },
    { "id": "front/features/territorio/municipio/municipio-listado", "padre": "front/features/territorio/municipio", "nombre": "municipio-listado", "clase": "fichero", "en": "ahora", "tipo": "pagina", "estado": "nuevo", "lineas": { "mas": 87, "menos": 0 },
      "ficheros": [
        "banco/front/src/app/features/territorio/municipio/paginas/municipio-listado/municipio-listado.ts",
        "banco/front/src/app/features/territorio/municipio/paginas/municipio-listado/municipio-listado.html"
      ],
      "tests": [
        "banco/front/src/app/features/territorio/municipio/paginas/municipio-listado/municipio-listado.spec.ts"
      ]
    },
    { "id": "front/features/territorio/municipio/municipio-tabla", "padre": "front/features/territorio/municipio", "nombre": "municipio-tabla", "clase": "fichero", "en": "ahora", "tipo": "componente", "estado": "receta", "lineas": { "mas": 34, "menos": 0 },
      "ficheros": [
        "banco/front/src/app/features/territorio/municipio/componentes/municipio-tabla/municipio-tabla.ts",
        "banco/front/src/app/features/territorio/municipio/componentes/municipio-tabla/municipio-tabla.html"
      ],
      "tests": [
        "banco/front/src/app/features/territorio/municipio/componentes/municipio-tabla/municipio-tabla.spec.ts"
      ],
      "receta": { "de": "front/features/territorio/provincia/provincia-tabla", "parecido": 0.97, "nombres": [{ "mio": ["Municipio", "municipio"], "suyo": ["Provincia", "provincia"] }, { "mio": ["Municipios", "municipios"], "suyo": ["Provincias", "provincias"] }] }
    },
    { "id": "front/features/territorio/provincia/provincia-listado", "padre": "front/features/territorio/provincia", "nombre": "provincia-listado", "clase": "fichero", "en": "ahora", "tipo": "pagina", "estado": "receta", "lineas": { "mas": 37, "menos": 0 },
      "ficheros": [
        "banco/front/src/app/features/territorio/provincia/paginas/provincia-listado/provincia-listado.ts",
        "banco/front/src/app/features/territorio/provincia/paginas/provincia-listado/provincia-listado.html"
      ],
      "tests": [
        "banco/front/src/app/features/territorio/provincia/paginas/provincia-listado/provincia-listado.spec.ts"
      ]
    },
    { "id": "front/features/territorio/provincia/provincia-tabla", "padre": "front/features/territorio/provincia", "nombre": "provincia-tabla", "clase": "fichero", "en": "ahora", "tipo": "componente", "estado": "receta", "lineas": { "mas": 34, "menos": 0 },
      "ficheros": [
        "banco/front/src/app/features/territorio/provincia/componentes/provincia-tabla/provincia-tabla.ts",
        "banco/front/src/app/features/territorio/provincia/componentes/provincia-tabla/provincia-tabla.html"
      ],
      "tests": [
        "banco/front/src/app/features/territorio/provincia/componentes/provincia-tabla/provincia-tabla.spec.ts"
      ],
      "receta": { "de": "front/features/territorio/municipio/municipio-tabla", "parecido": 0.97, "nombres": [{ "mio": ["Provincia", "provincia"], "suyo": ["Municipio", "municipio"] }, { "mio": ["Provincias", "provincias"], "suyo": ["Municipios", "municipios"] }] }
    },
    { "id": "front/api/municipio", "padre": "front/api", "nombre": "municipio-api", "clase": "fichero", "en": "ahora", "tipo": "api", "estado": "nuevo", "lineas": { "mas": 84, "menos": 0 },
      "ficheros": [
        "banco/front/src/app/api/municipio/municipio-api.ts",
        "banco/front/src/app/api/municipio/municipio.model.ts"
      ],
      "tests": [
        "banco/front/src/app/api/municipio/municipio-api.spec.ts"
      ]
    },
    { "id": "front/api/provincia", "padre": "front/api", "nombre": "provincia-api", "clase": "fichero", "en": "ahora", "tipo": "api", "estado": "receta", "lineas": { "mas": 65, "menos": 0 },
      "ficheros": [
        "banco/front/src/app/api/provincia/provincia-api.ts",
        "banco/front/src/app/api/provincia/provincia.model.ts"
      ],
      "tests": [
        "banco/front/src/app/api/provincia/provincia-api.spec.ts"
      ]
    },
    { "id": "back/territorio/controller/MunicipioHttpApi", "padre": "back/territorio/controller", "nombre": "MunicipioHttpApi", "clase": "fichero", "en": "ahora", "tipo": "controller", "estado": "nuevo", "lineas": { "mas": 61, "menos": 0 },
      "ficheros": [
        "banco/back/src/main/java/com/fpmislata/banco/territorio/internal/controller/MunicipioHttpApi.java"
      ],
      "tests": []
    },
    { "id": "back/territorio/controller/MunicipioController", "padre": "back/territorio/controller", "nombre": "MunicipioController", "clase": "fichero", "en": "ahora", "tipo": "controller", "estado": "receta", "lineas": { "mas": 54, "menos": 0 },
      "ficheros": [
        "banco/back/src/main/java/com/fpmislata/banco/territorio/internal/controller/MunicipioController.java"
      ],
      "tests": [
        "banco/back/src/test/java/com/fpmislata/banco/territorio/internal/controller/MunicipioControllerTest.java"
      ]
    }
  ],
  "relaciones": [
    { "de": "front/features/territorio/municipio/municipio-listado", "a": "front/api/municipio", "clase": "usa", "flujo": "directo", "en": "ahora" },
    { "de": "front/features/territorio/municipio/municipio-listado", "a": "front/features/territorio/municipio/municipio-tabla", "clase": "usa", "flujo": "directo", "en": "ahora" },
    { "de": "front/features/territorio/provincia/provincia-listado", "a": "front/api/provincia", "clase": "usa", "flujo": "directo", "en": "ahora" },
    { "de": "front/features/territorio/provincia/provincia-listado", "a": "front/features/territorio/provincia/provincia-tabla", "clase": "usa", "flujo": "directo", "en": "ahora" },
    { "de": "front/api/municipio", "a": "back/territorio/controller/MunicipioHttpApi", "clase": "http", "flujo": "directo", "en": "ahora", "detalle": ["GET /api/Municipio/pagina", "PUT /api/Municipio/{}"] },
    { "de": "back/territorio/controller/MunicipioController", "a": "back/territorio/controller/MunicipioHttpApi", "clase": "implementa", "flujo": "inverso", "en": "ahora" }
  ],
  "ficheros": {
    "banco/front/src/app/features/territorio/municipio/paginas/municipio-listado/municipio-listado.ts": { "lenguaje": "angular-ts", "antes": null, "ahora": "import { …" }
  },
  "pantallas": [
    { "id": "municipios", "nombre": "Municipios", "imagen": "capturas/municipios.png", "ancho": 1280, "alto": 800, "raiz": ["front/features/territorio/municipio/municipio-listado"],
      "zonas": [
        { "id": "municipio-tabla", "x": 264, "y": 232, "ancho": 992, "alto": 500, "nodo": "front/features/territorio/municipio/municipio-tabla", "accion": "contiene" }
      ]
    }
  ],
  "vistas": [
    {
      "id": "listado-por-paginas", "grupo": "arquitectura", "nombre": "Listado por páginas", "ejemplo": "municipio",
      "abiertas": ["front", "front/api", "front/features/territorio", "front/features/territorio/municipio", "back", "back/territorio", "back/territorio/controller"],
      "visibles": [
        "front/features/territorio/municipio/municipio-listado",
        "front/api/municipio",
        "back/territorio/controller/MunicipioHttpApi",
        "back/territorio/controller/MunicipioController"
      ],
      "flechas": [],
      "pasos": [
        { "de": null, "a": "front/features/territorio/municipio/municipio-listado", "frase": "Cambias un filtro: vuelve a la página 0", "codigo": { "fichero": "banco/front/src/app/features/territorio/municipio/paginas/municipio-listado/municipio-listado.ts", "desde": 37, "hasta": 37, "marca": "computation: () => 0" } },
        { "de": "front/features/territorio/municipio/municipio-listado", "a": "front/api/municipio", "frase": "Pide una página con los filtros", "codigo": { "fichero": "banco/front/src/app/api/municipio/municipio-api.ts", "desde": 19, "hasta": 19, "marca": "'pagina'" } },
        { "de": "front/api/municipio", "a": "back/territorio/controller/MunicipioHttpApi", "frase": "Entra en el back por GET /pagina", "codigo": { "fichero": "banco/back/src/main/java/com/fpmislata/banco/territorio/internal/controller/MunicipioHttpApi.java", "desde": 35, "hasta": 36, "marca": "@GetMapping(\"/pagina\")" } },
        { "de": "back/territorio/controller/MunicipioHttpApi", "a": "back/territorio/controller/MunicipioController", "frase": "Pasa los datos y traduce la respuesta", "codigo": { "fichero": "banco/back/src/main/java/com/fpmislata/banco/territorio/internal/controller/MunicipioController.java", "desde": 30, "hasta": 30, "marca": "useCase.listarPagina(" } }
      ],
      "rotulos": { "back/territorio/controller/MunicipioHttpApi": "MunicipioHttpApi + /pagina" },
      "pantalla": { "id": "municipios", "zonas": ["municipio-tabla"] },
      "notas": [{ "titulo": "Salvo", "texto": "municipio no deja pedirlos todos: sin página, exige la provincia" }],
      "comparar": { "nombre": "provincia, que los pide todos", "visibles": ["front/features/territorio/provincia/provincia-listado", "front/api/provincia"], "flechas": [{ "de": "front/features/territorio/provincia/provincia-listado", "a": "front/api/provincia" }] }
    }
  ],
  "avisos": [
    { "titulo": "municipio-listado no sigue la receta", "texto": "Es el único con filtros y páginas.", "nodos": ["front/features/territorio/municipio/municipio-listado"] }
  ],
  "fuera": [
    { "ruta": "agents_wiki/index.md", "motivo": "No está en ninguna raíz" },
    { "ruta": "banco/back/src/test/java/com/fpmislata/banco/territorio/internal/domain/service/RepositoriosFalsos.java", "motivo": "Test que no es de ninguna pieza" }
  ]
}
```

El paso 4 va de la interfaz a quien la implementa: es un salto válido porque esa relación tiene `flujo: "inverso"`.
