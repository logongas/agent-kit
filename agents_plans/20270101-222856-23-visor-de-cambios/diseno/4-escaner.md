---
description: Cómo saca el escáner el grafo.json del código y del diff, con sus órdenes, la configuración de cada proyecto, la receta repetida, unir front y back por la URL, las capturas, los adaptadores y todo lo que se comprueba.
---

# 4. El escáner

Lee el repositorio y escribe [`grafo.json`](1-grafo-json.md). Está en Python (3.8 o posterior, solo la biblioteca estándar) y no hay que compilarlo. No decide qué es importante: eso son las vistas, que escribe el skill. Es la **única** pieza que sabe de lenguajes, y dentro de ella, solo sus adaptadores. Solo lee: no compila, no arranca nada (salvo el navegador de `capturar`), no escribe en el repositorio y no toca git (usa `GIT_OPTIONAL_LOCKS=0`).

## Órdenes

```
human-code.sh capturar  --repo <carpeta> [--config <fichero>] [--url <url>] --salida <carpeta>
human-code.sh escanear  --repo <carpeta> [--config <fichero>] [--base <commit>] [--actual trabajo|<commit>] [--titulo <texto>] --salida <carpeta>
human-code.sh validar   <carpeta>
human-code.sh construir <carpeta>
```

Van en ese orden, y todas trabajan sobre la misma carpeta de salida:

| En la carpeta de salida | Quién lo escribe |
|---|---|
| `pantallas.json` y `capturas/<id>.png` | `capturar`; opcional. También se puede escribir a mano |
| `grafo.json` | `escanear`; `validar` le añade las vistas |
| `vistas.json` | El skill |
| `human-code.html` | `construir`. Es el resultado |

- `escanear` recoge las pantallas y genera [sus vistas](#las-vistas-de-las-pantallas). Las demás vistas y los `avisos` quedan vacíos: después hay que volver a lanzar `validar`. Sin `--titulo`, el título es el nombre de la rama.
- `validar` lee `vistas.json` (`{vistas, avisos}`), lo comprueba y, si está bien, lo une a `grafo.json`, sustituyendo lo que hubiera menos las vistas de las pantallas. Si no, no escribe nada y dice **todo** lo que falla.
- Cada una termina con 0 si va bien y con 1 si falla, con un mensaje que dice qué hacer. Los avisos no la hacen fallar.
- Cada fichero se escribe en uno temporal que después se renombra: nunca queda a medias.

### Contra qué se compara

`base` es el `git merge-base` de lo actual con la rama principal. Con `HEAD`, en cuanto se hace un commit el diff sale vacío. La rama principal es la primera que exista de:

1. `ramaPrincipal`, de la configuración. Si está y no existe, es un error.
2. La que diga `origin/HEAD`.
3. `main`, `master` o `develop`.

De cada nombre se prueba antes `origin/<nombre>` que la rama local. Si no hay ninguna, falla y pide `--base`, que gana a todo.

## La configuración

Es `human-code.config.json`, en la raíz del repositorio que se mira, o el fichero que diga `--config`. Es el único sitio con lo propio de cada proyecto:

| Campo | Qué es |
|---|---|
| `raices` | Qué carpetas se miran: ver abajo. El único obligatorio |
| `ramaPrincipal` | Opcional, el nombre de la rama sin `origin/`: `"develop"` |
| `recetaMinima` | Opcional. Por defecto, 0,80 |
| `entidades` | Opcional, `{singular: plural}` con guiones y sin acentos: `{"pais": "paises", "lapiz": "lapices"}`. Las que no se deducen, o tienen un plural irregular |
| `url`, `ventana`, `entrada`, `pantallas` | Solo para [`capturar`](#capturar) |

Un campo desconocido es un error, para que no pase una errata.

### `raices`

`[{nodo, ruta, adaptador, tests?, omitir?, agrupar?, nombres?, urls?}]`. El `id` de una pieza es `nodo`, más sus carpetas dentro de `ruta`, más su nombre.

| Campo | Qué es |
|---|---|
| `nodo` | De qué nodo cuelga: `front`, `back`, `back/db`. Varias raíces pueden colgar del mismo |
| `ruta` | La carpeta, desde la raíz del repositorio. Ninguna puede estar dentro de otra |
| `adaptador` | `angular` o `spring` |
| `tests` | La carpeta de los tests, si no están en `ruta` |
| `omitir` | Nombres de carpeta que se saltan: no salen ni en el árbol ni en el `id` |
| `agrupar` | Nombres de carpeta que solo agrupan: siguen en el `id`, pero no son un nodo, y su nombre se une al de la siguiente |
| `nombres` | `{carpeta: nombre}`, con la carpeta desde `ruta`. Cambia el nombre que se ve, no el `id`. La clave `"."` es especial: mete los ficheros sueltos de la raíz en una carpeta con ese nombre, que sí está en el `id` |
| `urls` | `{función: prefijo}`: funciones del proyecto que montan una URL. `apiUrl('Municipio', id)` con `{"apiUrl": "/api"}` es `/api/Municipio/{}` |

`omitir` y `agrupar` valen a cualquier profundidad, y solo en su raíz: en el front `shared` agrupa, pero en el back es una carpeta de verdad. La configuración de la rama 23:

```json
{
  "raices": [
    {
      "nodo": "front", "ruta": "banco/front/src/app", "adaptador": "angular",
      "agrupar": ["features", "shared"],
      "omitir": ["paginas", "dialogos", "componentes", "layout"],
      "nombres": { ".": "app" },
      "urls": { "apiUrl": "/api" }
    },
    {
      "nodo": "back", "ruta": "banco/back/src/main/java/com/fpmislata/banco", "adaptador": "spring",
      "tests": "banco/back/src/test/java/com/fpmislata/banco",
      "omitir": ["internal"]
    },
    { "nodo": "back", "ruta": "banco/back/src/main/resources", "adaptador": "spring", "omitir": ["migration"] }
  ]
}
```

| Fichero | Queda en |
|---|---|
| `…/features/territorio/municipio/paginas/municipio-listado/municipio-listado.ts` | `front/features/territorio/municipio/municipio-listado`. Cuelga de la carpeta `municipio`, y esta de la que se llama «features/territorio» |
| `…/app/app.routes.ts` | `front/app/app.routes`, por la clave `"."` |
| `…/territorio/internal/controller/MunicipioController.java` | `back/territorio/controller/MunicipioController` |
| `…/resources/db/migration/V4__territorio.sql` | `back/db/V4__territorio` |

Con esto salen las 156 piezas y las 46 carpetas del prototipo, con los mismos `id` menos los cuatro `rutas`, que ahora se llaman como su fichero, `municipio.routes` (comprobado).

## Pasos

1. **Las dos versiones.** La de antes, de git en `base` (`git cat-file --batch`). La de ahora, de la carpeta de trabajo, **con lo que aún no está en git** y sin lo ignorado, o del commit de `--actual`. Las rutas se piden con `-z`, y el texto se lee como UTF-8.
2. **Qué ha cambiado.** Los ficheros distintos de las dos versiones se copian a una carpeta temporal, fuera del repositorio, y se comparan con `git diff --no-index -M --numstat -z`, que da siempre las dos rutas: es un renombrado solo si son distintas y ninguna es `/dev/null`. Así los renombrados y las líneas salen igual con la rama commiteada que sin commitear.
3. **Ficheros.** Los que reconoce el adaptador de su raíz, con su texto de antes y de ahora.
4. **Nodos.** El adaptador dice a qué pieza va cada fichero.
5. **Líneas y estado**, de lo que han cambiado los ficheros de cada pieza.
6. **Relaciones**, en las dos versiones por separado; después se juntan y se pone `en`.
7. **Front con back**, por la URL.
8. **Receta repetida.**
9. **Árbol.** Se crean las carpetas, y después:
   - una con una sola pieza dentro se sustituye por la pieza, que conserva su `id`. Su nombre lleva delante el de la última carpeta quitada (`core/auth`), salvo que ya lo contenga;
   - una cadena de carpetas con una sola hija se pliega en la última, con los nombres juntos (`a/b`). Las raíces no se quitan ni se pliegan.
10. **Pantallas**, de `pantallas.json`, y sus vistas.
11. **Lo que queda fuera** y las comprobaciones.

## Lo común

### Estado

| Estado | Cuándo |
|---|---|
| `igual` | Ninguno de sus ficheros cambia |
| `cambiado` | Alguno existía antes y alguno cambia |
| `nuevo` | Ninguno existía |
| `receta` | Nuevo, y se parece a un hermano al menos `recetaMinima` |
| `borrado` | Existía y ya no queda ninguno de sus ficheros |

Un fichero que git da por renombrado sigue en su pieza, con el `id` de ahora y la ruta vieja en `rutaAntes`: no es uno borrado y otro nuevo. Solo cuentan las líneas que han cambiado dentro.

Los tests no cuentan: se guardan en `tests` de su pieza. Un `.spec.ts` va a la pieza de su carpeta y su nombre; uno de la carpeta `tests`, a la única pieza de esa raíz que se llama como él sin `Test`, `Tests` o `IT`. Si no hay ninguna, o hay varias, es un test sin pieza.

### Receta repetida

**Qué entidades hay.** Se deducen de las carpetas de verdad, antes de `omitir` y `agrupar`. Dos carpetas hermanas son de dos entidades si, quitando de las rutas de sus ficheros el nombre de la carpeta, todos los de una están en la otra y son **al menos dos ficheros distintos**, sin contar extensiones ni tests. `api/municipio` y `api/provincia` lo son, porque las dos tienen `*-api` y `*.model`; `ui/boton` y `ui/tabla`, no, porque solo coinciden en `*`. El nombre de la carpeta es el singular. El plural pone a cada palabra `s` tras vocal y `es` tras consonante (`comunidades-autonomas`), salvo lo que diga `entidades`.

**Sus formas.** De cada nombre, todas sus escrituras: `comunidad-autonoma`, `comunidad_autonoma`, `COMUNIDAD_AUTONOMA`, `comunidadAutonoma`, `ComunidadAutonoma`, `comunidadautonoma`, «comunidad autonoma», «Comunidad autonoma», «Comunidad Autonoma» y «COMUNIDAD AUTONOMA». Se buscan sin mirar los acentos, pero **distinguiendo mayúsculas** y de la más larga a la más corta: sin distinguirlas, `ProvinciaService` se lee como el plural «Provincias» y «ervice», y dos recetas dejan de serlo (comprobado).

**El parecido.** En la ruta y en el código se cambia el nombre de **cualquier** entidad, en singular o en plural, por la misma marca. Son hermanas las piezas cuyo `id` queda igual. Se comparan línea a línea con `difflib`, sin `autojunk`, sin espacios en los extremos ni líneas vacías, y se guarda la más parecida; si hay empate, la de `id` menor.

**Los nombres.** Después se rellena [`receta.nombres`](1-grafo-json.md#receta), que es otra cosa: solo el nombre propio de cada pieza (el que está en el último tramo de su `id` o, si no, en el más cercano), con el singular y el plural aparte, y solo las escrituras que aparecen, con sus acentos. El parecido dice si es la misma receta; los nombres, qué no cuenta al leer las dos juntas. Por eso `ProvinciaEntity` y `MunicipioEntity` se parecen 1,00 y aun así, al compararlas, se enciende que una nombra a la comunidad y la otra a la provincia.

Valores de la foto de la rama 23: `provincia-selector` 0,98 · `municipio-tabla` 0,97 · `MunicipioController` 0,87 · `municipio-api` 0,74 · `MunicipioHttpApi` 0,66 · `municipio-listado` 0,40. Los tres últimos son `nuevo`, y son justo los que tienen la paginación. Con estas reglas, los estados salen los del prototipo: 25 nuevos, 20 cambiados, 47 recetas y 64 iguales (comprobado).

Dos avisos: si las tres entidades son nuevas, las tres salen `receta`, también la primera que se escribió; y `receta` dice que se parecen, **no que sean iguales**.

### Front con back

Cada adaptador puede dar **extremos**: `{nodo, lado, metodo, url}`, con `lado` `"llama"` o `"atiende"`. El núcleo normaliza la URL (cada parámetro, `{}`; sin lo que va tras `?`) y une los que coinciden en método y URL con una relación `"http"` de `flujo: "directo"`. Las peticiones de la misma pareja van juntas en `detalle`.

Lo que se queda sin pareja se avisa: una llamada sin nadie que la atienda suele ser un error, o del código o del adaptador. En la rama 23 no quedó ninguna.

### Lo que queda fuera del mapa

Un cambio que el mapa no enseña parece que no existe. Por eso todo fichero cambiado del repositorio que no está en una pieza ni entre sus tests va a [`fuera`](1-grafo-json.md#fuera), con uno de estos motivos:

| `motivo` | Cuándo |
|---|---|
| `No está en ninguna raíz` | Por ejemplo, la wiki o los e2e |
| `Ningún adaptador lo reconoce` | Está en una raíz, pero no es de un tipo conocido, o no es una pieza, como `package-info.java` |
| `Test que no es de ninguna pieza` | Un test auxiliar, o que no se ha sabido emparejar |

Uno borrado va con su ruta de antes, y uno renombrado, con la de ahora.

## Las capturas

### `capturar`

Abre con Playwright cada pantalla de la configuración, hace la captura y apunta dónde está cada componente. Necesita la aplicación arrancada y el paquete `playwright` de Python: es lo único que lo importa, y si falta dice cómo instalarlo. Si la aplicación no responde, también lo dice. Las demás órdenes funcionan sin capturas.

| Campo de la configuración | Qué es |
|---|---|
| `url` | Dónde está arrancada la aplicación. La cambia `--url` |
| `ventana` | Opcional, `{ancho, alto}`. Por defecto, 1280×800 |
| `entrada` | Opcional. Los pasos para entrar, una sola vez y antes que todas: la sesión se conserva |
| `pantallas` | `[{id, nombre, raiz, url?, desde?, pasos?, nota?}]` |

En cada pantalla, `raiz` son los `id` de las piezas que la forman, la propia al final. Se empieza en `url` (relativa a la general) o **en otra pantalla, `desde`**, repitiendo su camino; una de las dos, y no las dos. Después se hacen sus `pasos`:

| `accion` | Campos |
|---|---|
| `"ir"` | `url` |
| `"pulsar"` | Un elemento |
| `"escribir"` | Un elemento y `texto` |
| `"esperar"` | Uno de: `url` (con `**`), un elemento, o `ms` |

Un **elemento** se dice con `rol` y `nombre`, como los ve un lector de pantalla, o con `selector`, de CSS. Además, `exacto: true` si `nombre` no es solo una parte; `cual`, `"primero"`, `"ultimo"` o un número desde 1, si hay varios; y `dentro`, otro elemento en el que buscar. Si hay varios y no se dice cuál, es un error. Tras cada paso se espera a que la red se quede quieta.

**Los secretos no van en el fichero**: en `texto` y en `url`, `${VARIABLE}` se cambia por esa variable de entorno. Si no está definida, falla diciendo cuál; su valor no sale nunca en un mensaje.

```json
{
  "url": "http://localhost:4200",
  "entrada": [
    { "accion": "ir", "url": "/entrar" },
    { "accion": "escribir", "rol": "textbox", "nombre": "Email", "texto": "${HUMAN_CODE_USUARIO}" },
    { "accion": "escribir", "rol": "textbox", "nombre": "Contraseña", "texto": "${HUMAN_CODE_CONTRASENA}" },
    { "accion": "pulsar", "rol": "button", "nombre": "Entrar" },
    { "accion": "esperar", "url": "**/panel" }
  ],
  "pantallas": [
    {
      "id": "provincias", "nombre": "Provincias", "url": "/panel/territorios/provincias",
      "raiz": ["front/shared/common/main-layout", "front/features/territorio/provincia/provincia-listado"]
    },
    {
      "id": "provincia", "nombre": "Una provincia", "desde": "provincias",
      "pasos": [{ "accion": "pulsar", "rol": "cell", "nombre": "Valencia", "cual": "primero" }],
      "raiz": ["front/features/territorio/provincia/provincia-detalle"]
    },
    {
      "id": "municipio", "nombre": "Un municipio", "desde": "provincia",
      "pasos": [{ "accion": "pulsar", "rol": "cell", "nombre": "Ademuz", "exacto": true, "dentro": { "rol": "dialog", "cual": "ultimo" } }],
      "raiz": ["front/features/territorio/municipio/municipio-detalle"]
    }
  ]
}
```

`raiz` se escribe a mano porque una página cargada por una ruta, o un diálogo, no tiene etiqueta propia en la pantalla.

### Las zonas

Las deja `capturar` en `pantallas.json`, que es `{"pantallas": [...]}` con la forma de [`pantallas`](1-grafo-json.md#pantallas) en el grafo.

- **`"contiene"`**: los componentes cuya etiqueta (`etiquetas` del adaptador) está escrita en los ficheros de la última pieza de `raiz`. No van los que llevan dentro a otro de ellos, como el marco de la página; ni los que usan esos componentes por dentro. De uno que se repite, la primera.
- **`"abre"`**: en la pantalla que es el `desde` de otra, el rectángulo del primer elemento que se pulsa para ir a la otra. Su `nodo` es la última pieza de `raiz` de la otra.
- `id` es el último tramo del `id` de su pieza (`municipio-tabla`); en las `"abre"`, con `abre-` delante (`abre-municipio-detalle`).
- `fuera: true` si se ve menos de la mitad, como el paginador, y entonces su `rotulo` es «paginador, más abajo».
- Van de mayor a menor superficie.

En las de la rama 23 se midieron a mano.

### Las vistas de las pantallas

No necesitan criterio: `escanear` hace una por pantalla. `id`, `pantalla-` y el suyo; `grupo`, `"pantalla"`; su `nombre`; `pantalla`, con todas sus zonas; sin `flechas` ni `pasos`.

- `visibles`: lo que se alcanza desde `raiz` por sus relaciones de ahora, sin pasar por las `"abre"` y parándose en la primera pieza a la que se llega por una `"http"`; más las de sus zonas.
- `abiertas`: las carpetas que llevan dentro alguna visible, solo en el árbol de `raiz`. El back queda cerrado.

## Los adaptadores

```python
from __future__ import annotations          # para que valga en Python 3.8

class Adaptador(Protocol):
    nombre: str
    tipos: list[Tipo]                                          # id y nombre
    def reconoce(self, ruta: str) -> Reconocido | None: ...    # lenguaje y es_test; None si no es suyo o no es una pieza
    def piezas(self, rutas: list[str]) -> dict[str, Pieza]: ...             # de qué pieza es cada ruta: carpetas, nombre y tipo
    def relaciones(self, ficheros: dict[str, str]) -> list[Relacion]: ...   # de una versión
    def extremos(self, ficheros: dict[str, str]) -> list[Extremo]: ...
    def etiquetas(self, ficheros: dict[str, str]) -> dict[str, str]: ...    # etiqueta del componente -> pieza; vacío si no tiene
```

`piezas` recibe a la vez todas las rutas de su raíz, de las dos versiones, porque la regla de `angular` mira las demás de la carpeta. Las `carpetas` que devuelve son las de verdad: `omitir`, `agrupar` y `nombres` los aplica el núcleo, y también monta los `id`. A cada adaptador se le crea con su raíz de la configuración.

El núcleo no tiene ningún `if` por lenguaje. Un lenguaje nuevo es un adaptador nuevo.

### `angular`

- **Reconoce** `.ts` (`angular-ts`), `.html` (`angular-html`) y `.scss`. Son tests los `.spec.ts`.
- **Pieza**: una carpeta sin subcarpetas en la que algún fichero empieza por el nombre de la carpeta es **una sola pieza**, con todo lo que tiene: el componente (`recurso/recurso.ts`, `.html` y `.scss`), el diálogo con el servicio que lo abre (`municipio-detalle/municipio-detalle-service.ts`), la API con su modelo (`api/municipio/`) y `core/auth`. En las demás carpetas, cada nombre sin extensión es una (`util/fecha.ts`, `app.ts` con `app.html`).
- El orden de sus ficheros: el `.ts` que se llama como ella, el `.html`, el `.scss` y los demás.
- **Tipo**, por la carpeta: `paginas/`, `dialogos/`, `componentes/`, `api/`; si no, `otro`. Las de `api/<recurso>/` se ven con el nombre `<recurso>-api`.
- **Relaciones**: los `import` y los `import()` de rutas relativas. Si el destino es un diálogo, `"abre"`; si no, `"usa"`. Las dos, `flujo: "directo"`. `flujo: "no"` si todo lo que se importa viene de un `.model.ts`, está declarado en el destino como `interface` o `type`, o va con `import type`. Si en una pareja algún import es directo, la relación es directa.
- **Extremos**: las llamadas de `http` y de `httpResource`, con la URL escrita o con una función de `urls`.
- **Etiquetas**: los `selector` que son solo una etiqueta.

### `spring`

- **Reconoce** `.java`, `.sql` y `.properties`. `package-info.java` no es una pieza. Son tests los que están en `tests`.
- **Pieza**: cada fichero es una. Las `.properties` llevan la extensión en el nombre.
- **Tipo**, por el paquete: `controller`, `usecase`, `service`, `repository`, `dao`, `mapper`, `dto`, `model` y `entity`; `sql` para las migraciones; si no, `otro`.
- **Relaciones**:
  - Las clases del proyecto que nombra, importadas o de su paquete, sin contar comentarios: `"usa"`. `flujo: "no"` si el destino es `dto`, `model` o `entity`; si no, `"directo"`.
  - **`implements`**: `de` es la clase y `a` la interfaz, `clase: "implementa"`, `flujo: "inverso"`, en lugar de `"usa"`. Aquí estaba el error del prototipo, que lo guardaba al revés (`ComprobadorUsuario`).
  - Las tablas que nombra el SQL de un DAO, con la migración que las crea: `"datos"`, `flujo: "directo"`.
- **Extremos**: el `@RequestMapping` del tipo más el de cada método, estén en una interfaz `HttpApi` o en el propio controlador.

El prototipo lo hacía todo con expresiones regulares (`referencias/extraer.py`) y bastó para la rama 23. Se empieza así, con las comprobaciones de abajo como red, y se pasa a un analizador de verdad solo donde fallen.

## Comprobaciones

La forma (campos, tipos, valores) está en un solo sitio, el esquema `lib/grafo/grafo.schema.json`, y la comprueba un intérprete propio pequeño, porque la biblioteca estándar no trae con qué. A mano se escribe solo lo que un esquema no puede decir: referencias, saltos, líneas citadas. Cada mensaje dice qué falla, dónde y por qué.

### `escanear`

Falla si:

- el grafo no cumple [el anexo 1](1-grafo-json.md): una referencia que no existe, un `id` repetido, una relación que acaba en una carpeta…;
- un fichero reconocido se queda sin pieza, o está en dos;
- `pantallas.json` está mal formado: no cumple la forma, tiene dos pantallas o dos zonas de una pantalla con el mismo `id`, zonas que no van de mayor a menor o una `fuera` sin `rotulo`. El mensaje nombra ese fichero, que puede estar escrito a mano.

Y avisa, sin fallar, de:

- las llamadas HTTP sin pareja, los tests sin pieza y cuántos ficheros cambiados quedan `fuera`;
- lo de `pantallas.json` que ya no vale, que además **se quita**: una pantalla con una pieza de `raiz` que no existe **ahora**, también si está en el grafo solo con `en: "antes"`, porque la rama la ha borrado; una zona `"contiene"` de un componente que esa pantalla no alcanza (como en `visibles`); una `"abre"` sin una relación `"abre"` de ahora hacia su `nodo` desde algo que sí alcanza. Una captura vieja no impide ver la rama.

### Lo que rechaza `validar`

De una vista:

- un `id` repetido, con otros caracteres que minúsculas, números y guiones, o que empieza por `pantalla-`;
- un `grupo` que no es `"arquitectura"` ni `"recorrido"`, o una **quinta vista de arquitectura**;
- una carpeta de `abiertas` que no existe, no es una carpeta o tiene fuera de `abiertas` a alguna de las que la contienen;
- una pieza de `visibles` que no existe, no es `"fichero"` o solo es de antes. Que esté dentro de una carpeta cerrada sí vale;
- un paso sin `frase`, o sin `de` si no es el primero;
- un paso con `de`, también con `vuelta`, o una de sus `flechas`, que no es un [salto válido](1-grafo-json.md#salto-válido);
- una punta de un paso o de una flecha que no está en `visibles`;
- en una vista de arquitectura, un paso con las dos puntas dentro de la misma carpeta cerrada: no se vería;
- un `codigo` cuyo fichero no está en `ficheros` o no existe ahora, con líneas que no hay, con una `marca` que no está entera dentro de una de ellas o, en un paso, de una pieza que no es ni `de` ni `a`;
- un nodo de `rotulos` que no está en `visibles` ni en `comparar.visibles`, ni es una carpeta con algo visible dentro;
- una `pantalla` o una zona que no existe;
- un `comparar` sin `nombre`, o que no cumple lo mismo que la vista en `visibles` y `flechas`.

De un aviso: que no tenga `titulo` o `nodos`, que un nodo no exista, o su `codigo`, con las mismas reglas. Y cualquier campo desconocido, para que no pase una errata.

Por ejemplo:

```
Vista «padre-e-hijos», paso 4: no hay ningún salto de municipio-detalle a provincia-detalle.
  Al revés sí lo hay: si es la respuesta, ponle "vuelta": true.
```

**Lo que no puede comprobar**: las frases, los rótulos con «+» y las notas «igual / salvo». Son juicio de la IA. Lo único que se puede ofrecer es ponerlo fácil: comparar con el hermano.

### `construir`

Mete `grafo.json` y las capturas en la plantilla ya compilada de la [app](3-app.md#la-plantilla) y escribe `human-code.html`. El código de incrustar, que tiene sus trampas, está en [la wiki](/agents_wiki/human-code/plantilla.md).

- Se niega si la plantilla no tiene exactamente un hueco, o si su `formato` no es el del grafo.
- Cada `imagen` pasa a un `data:`, sin tocar `grafo.json`. Si falta el fichero, `null` y un aviso.

## Pruebas

**La foto de la rama 23.** El proyecto de prueba sigue cambiando: el 2 de enero de 2027 ya no tenía las interfaces `HttpApi`, y salían 152 piezas y 475 ficheros cambiados. Por eso los números no se comprueban contra la carpeta viva, sino contra la foto que lleva `prototipo.html`: los 299 ficheros del mapa en sus dos versiones. Con ellos se monta un repositorio temporal, con lo de antes en un commit y lo de ahora sin commitear. Tienen que salir 156 piezas, 46 carpetas, los estados de arriba, 24 peticiones HTTP unidas y ninguna suelta, y `trabajador → shared` sin vuelta. La foto no lleva los ficheros de fuera del mapa: los 284 no se pueden comprobar con ella. De la carpeta viva solo se comprueba que funciona y que no se escribe nada en ella.

**Un repositorio pequeño de mentira**, creado por los tests en una carpeta temporal, para lo que la rama 23 no tiene: borrados, renombrados (también sin commitear), commits propios, nombres con espacios, ficheros `fuera`, las reglas de `ramaPrincipal` y una cadena de carpetas que se pliega.

**`validar`**: un caso por cada regla de la lista, y que con cualquiera de ellos `grafo.json` queda igual.

**`capturar`**: con una página de mentira y un entorno virtual temporal. Mientras, valen las ocho de `referencias/capturas-ejemplo/`, con las zonas de `referencias/vistas-a-mano.py` en un `pantallas.json` escrito a mano.

Antes de llamarlo genérico hay que pasarlo por otra rama, que es donde se verá lo que se escribió a mano sin darse cuenta.
