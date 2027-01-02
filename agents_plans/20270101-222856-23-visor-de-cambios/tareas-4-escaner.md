---
description: Tareas del escáner de human-code (Python, human-code/lib/escaner) y de lo que hace falta para usarlo - el comando human-code.sh, su instalación, el README y el skill do-human-code, que elige las vistas. En cinco fases.
sources:
  - resource: diseno/4-escaner.md
  - resource: diseno.md
---

# Tareas 4 · El escáner y el uso de human-code

Hacer la última pieza de human-code: el programa que saca `grafo.json` del código y de git, las órdenes que lo convierten en un HTML, y el skill que elige qué enseñar. Al acabar, a partir de una rama cualquiera se llega a `human-code.html` sin escribir nada en el repositorio que se mira.

## Intención

La de [diseno.md](diseno.md#intención). Lo propio de esta pieza: el visualizador y la app ya funcionan, pero solo con el ejemplo de la rama 23. Falta poder usarlos con **cualquier** rama, y que cueste poco: la persona lanza `/do-human-code` y abre una página.

El JSON completo se crea en dos partes:

| Parte | Quién | Qué hace |
|---|---|---|
| Lo mecánico | `human-code.sh`, en Python | Nodos, estados, relaciones, recetas, ficheros, lo que queda fuera, las capturas y las vistas de las pantallas. Dos ejecuciones iguales dan lo mismo |
| Lo que exige criterio | El skill `do-human-code` | La configuración del proyecto, qué pantallas capturar, las vistas de arquitectura, los recorridos, las notas y qué mirar. Escribe `vistas.json`, y `validar` no deja pasar nada que no esté en el código |

**El hilo conductor: nada escribe en el repositorio mirado.** Ni ficheros, ni `__pycache__`, ni el índice de git. Cada fase lo comprueba.

## Contexto

### Qué hay y qué se espera de las otras piezas

Las piezas 1, 2 y 3 se aplican antes que esta. El contrato son los anexos [1](diseno/1-grafo-json.md) y [4](diseno/4-escaner.md); si algo se contradice, mandan ellos. Se espera encontrar:

- `human-code/example/`, de la pieza 1: `grafo.json` con los 299 ficheros de la rama 23 en sus dos versiones, `vistas.json`, `capturas/` y `human-code.config.json`. Si falta alguno de los tres últimos, lo crea la tarea que lo necesita, con los datos de [vistas-a-mano.py](diseno/referencias/vistas-a-mano.py), [capturas-ejemplo/](diseno/referencias/capturas-ejemplo/) y [la configuración del anexo 4](diseno/4-escaner.md#raices).
- `human-code/lib/escaner/`, empezado por la pieza 1, con sus tests: `esquema.py` (interpreta `lib/grafo/grafo.schema.json`), `grafo.py` (`comprobar_grafo` e `Indice`), `validar.py` (`errores_de_vistas`), `receta.py` (`formas` y `nombres`) y `pantallas.py` (`vistas_de_pantallas`); su interfaz está en `tareas-1-grafo-json.md`, «La interfaz» (sin enlace a propósito: agent-progress contaría sus tareas como de este plan). **Se amplían, no se escriben otra vez**: sus firmas y sus tests se quedan como están, y las tareas que los nombran añaden lo que falta. También está `lib/grafo/tests/minimo.json`, el grafo mínimo de los tests. `test-offline-fast.sh` ya tiene el bloque `human-code/lib/escaner`.
- `human-code/lib/plantilla.html`, de la pieza 3, con un solo hueco `/*DATOS*/` y `<meta name="human-code" content="formato=1">`.
- `human-code/lib/escaner/construir.py`, de la pieza 3, con `incrustar` y `construir(carpeta, salida=None)`, y sus tests en `tests/test_construir.py`. Se lanza suelto, y así lo usan los tests de navegador de la app. Aquí se une al comando: no puede haber dos.

### Lo que ya está probado

Al escribir este plan se programaron las reglas del anexo 4 en [prueba-escaner.py](tareas-4-escaner/prueba-escaner.py) y se lanzaron contra la foto de la rama 23, que monta [montar-foto.py](tareas-4-escaner/montar-foto.py). Son pruebas: se consultan, no se copian tal cual. Salió todo:

- 156 piezas y 46 carpetas, con los mismos `id`, estados (25, 20, 47 y 64) y líneas que el prototipo.
- 399 relaciones, 184 de ellas también antes: 361 `usa`, 19 `implementa`, 10 `abre`, 5 `http` y 4 `datos`. Comparadas una a una, no falta ni sobra ninguna. Por `flujo`: 263 `directo`, 117 `no` y 19 `inverso`.
- 24 peticiones unidas y ninguna suelta.
- Las 8 vistas de pantalla, con las mismas piezas visibles que el prototipo.
- 0,2 segundos.

Trampas que aparecieron, ya resueltas en las tareas:

- Con la regla de las entidades del anexo salían también `repository`, `service`, `dao` y `entity`. No cambiaban los estados, pero ensuciarían `receta.nombres`.
- El nombre de una pieza que sustituye a su carpeta: «salvo que ya lo contenga» tiene que ser sin distinguir mayúsculas, o sale `mapper/SesionMapper`.
- `httpResource` aparece en los `import` y en los comentarios: solo cuenta si le sigue `(` o `<`.
- Los textos de la foto no acaban en salto de línea. Hay que añadirlo en las dos versiones, o `git` cuenta una línea de más.
- Con Playwright, `bounding_box()` da `None` en un componente con `display: contents`. Un `Range` sobre su contenido sí da el rectángulo.

### El kit

- `scripts/test-offline-fast.sh` y `scripts/test-offline-slow.sh` lanzan bloques: `bloque "<nombre>" tests_python <carpeta>` (`scripts/lib/comun.sh`), que es `python3 -B -m unittest discover -s <carpeta>` desde la raíz del kit.
- `agent-progress/agent-progress.sh` y `.cmd` son el modelo de un lanzador que solo busca un Python.
- El instalador es `lib/agent-kit-install.py`. Lo que hace con human-markdown está en `instalar_human_markdown()`, `cmd_human_markdown()`, `resolver_aplicaciones()`, `aplicaciones_instaladas()`, `instalar_aplicaciones()`, `crear_parser()`, `leer_argumentos()`, `main()` y `preguntar_aplicaciones()`.
- Los skills de `skills/global/` los enlaza solo el instalador: no hay que apuntarlos en ningún sitio.
- En la raíz de una herramienta solo va lo que se lanza, y su código en `lib/` (ADR-01 de `/agents_wiki/comun/ADR.md`); los README son solo para el usuario (ADR-02); el código vale en Python 3.8 (ADR-01 de `/agents_wiki/instalador/ADR.md`).

## Cómo queda

```
human-code/
├── human-code.sh, .cmd      buscan un Python 3.8 o posterior y lanzan lib/human_code.py
├── README.md
├── example/                 la rama 23, regenerada con el escáner
└── lib/
    ├── human_code.py        el arranque: comprueba la versión y llama a escaner.cli
    └── escaner/
        ├── cli.py           las órdenes y sus argumentos. Lo único que escribe en la consola
        ├── esquema.py       un valor contra grafo.schema.json. De la pieza 1, sin cambios
        ├── comun.py         ErrorHumanCode, escribir() a un temporal que se renombra, leer_json()
        ├── grafo.py         comprobar_grafo() e Indice: consultar un grafo (árbol, saltos válidos)
        ├── validar.py       vistas.json → lista de errores; unirlas al grafo
        ├── construir.py     grafo + capturas + plantilla → HTML
        ├── configuracion.py human-code.config.json → Config
        ├── versiones.py     git y la carpeta de trabajo: las dos versiones y qué ha cambiado. Lo único que llama a git
        ├── piezas.py        ficheros → piezas, con su estado y sus líneas; tests sueltos y `fuera`
        ├── arbol.py         las carpetas: crear, sustituir, plegar
        ├── relaciones.py    las de las dos versiones, juntas, y front con back
        ├── receta.py        entidades, formas, parecido y nombres
        ├── pantallas.py     pantallas.json → pantallas y vistas del grafo
        ├── escanear.py      une todo lo anterior
        ├── capturar.py      Playwright. Lo único que lo importa
        ├── resumen.py       el grafo contado en texto, para el skill
        ├── adaptadores/     base.py (tipos y Protocol), angular.py, spring.py; __init__.py, la lista
        └── tests/
skills/global/do-human-code/ SKILL.md y references/
```

Reglas de todo el código, que valen para cada tarea:

- **Python 3.8, solo la biblioteca estándar.** Cada módulo empieza por `from __future__ import annotations`. Nada de `match`, `removeprefix`, `is_relative_to`, `zip(strict=)`, `a | b` entre diccionarios ni `list[str]` fuera de una anotación.
- **Nada específico de un lenguaje fuera de `adaptadores/`**, y nada que nombre el proyecto de prueba fuera de `tests/` y de `example/`.
- Las funciones reciben y devuelven datos; solo escriben ficheros `comun.escribir()` y, en la consola, `cli.py`. Lo que avisa se devuelve como lista de textos.
- Un fallo previsto es `ErrorHumanCode(mensaje)`, que dice qué hacer. `cli.py` lo escribe en la salida de error, sin traza, y sale con 1.
- Todo lo que se escribe va ordenado: dos ejecuciones dan los mismos bytes.
- Textos, comentarios y nombres, en español.
- Los tests, con `unittest`, en `lib/escaner/tests/test_<módulo>.py`.

## Fases

1. [El comando, validar y construir](tareas-4-escaner-001.md): con el `grafo.json` de ejemplo y un `vistas.json` se obtiene el HTML, sin Node.
2. [Ficheros, piezas y carpetas](tareas-4-escaner-002.md): `escanear` saca de un repositorio un grafo válido, con sus nodos, estados y líneas, y todavía sin relaciones.
3. [Relaciones y recetas](tareas-4-escaner-003.md): el grafo está completo menos las pantallas, y cuadra con la foto de la rama 23.
4. [Pantallas y capturas](tareas-4-escaner-004.md): `capturar` y las vistas de pantalla. El ejemplo se regenera con el escáner.
5. [Usarlo](tareas-4-escaner-005.md): el skill `do-human-code`, la instalación y el README, probados de principio a fin, y el escáner probado con otras ramas.

## Decisiones

Las de [diseno.md](diseno.md#decisiones), sobre todo la 21 (las vistas las elige un skill y el escáner las valida), 22 (no depende de ningún proyecto), 23 (`merge-base`), 24 (un HTML por rama), 25 (Python), 26 (Playwright) y 30 a 32 (valores de partida, borrados y hermano). Y las de [registro.md](notas/registro.md); las que se han tomado al escribir este plan son:

- **El resultado va a `~/.local/share/human-code/<proyecto>/<rama>/`**, y una salida dentro del repositorio mirado es un error.
- **La configuración, fuera del repositorio si no la tiene**: el skill la guarda en `~/.local/share/human-code/<proyecto>/`.
- **Dos órdenes más**: `carpeta`, que dice dónde va el resultado, y `resumen`, que cuenta el grafo en texto.
- **Los adaptadores hablan de rutas de fichero** y el núcleo las pasa a piezas. El anexo 4 decía piezas.
- **Una entidad no puede llamarse como un tipo del adaptador.**
- **Una relación cuyo `flujo` o `detalle` cambia** se parte en dos, una de `"antes"` y otra de `"ahora"`.
- **Playwright, en su propio entorno**, `~/.local/share/human-code/venv`, que no crea nadie sin que la persona lo pida.
- **human-code se instala como human-markdown**: se pregunta, tiene su opción `--human-code` y se guarda en el config.
- **El skill se llama `do-human-code`**, porque lo lanza la persona.

## Documentación

Con el skill `k-wiki`, en `agents_wiki/human-code/` (que ya habrán creado las otras piezas) y en `agents_wiki/index.md`:

| Fase | Qué se actualiza |
|---|---|
| 1 | Página nueva `escaner.md`: qué es, sus módulos, `validar` y `construir`. En `index.md`, su línea y la fila de `just test-offline-fast` |
| 2 | `escaner.md`: las dos versiones, las piezas, el árbol y cómo se garantiza que no escribe en el repositorio. ADR nuevos |
| 3 | `escaner.md`: relaciones, recetas y cómo se añade un adaptador. Qué es la foto de la rama 23 y cómo se rehace el ejemplo. ADR nuevo |
| 4 | `escaner.md`: capturas y sus pruebas. En `index.md`, la fila de `just test-offline-slow` |
| 5 | Página nueva `uso.md`: el skill y dónde se guarda cada cosa. `escaner.md`: con qué otras ramas se ha probado. `instalador/arquitectura.md`, `agent-sandbox/ADR.md` (ADR-15) y `agent-sandbox/implementacion/instalador.md`, que enumeran las aplicaciones. El resumen de `index.md` y `comun/ADR.md` (ADR-01), si no nombran ya `human-code/` |

ADR que se añaden a `agents_wiki/human-code/ADR.md`, con el número que toque y solo si otra pieza no lo ha escrito ya:

- **El escáner nunca escribe en el repositorio que mira.** Contexto: se lanza sobre ramas a medias, con cosas sin commitear. Decisión: solo órdenes de git que leen, con `GIT_OPTIONAL_LOCKS=0` y sin `fsmonitor`; los renombrados se calculan con copias en una carpeta temporal y `git diff --no-index`; el resultado va fuera. Descartado: `git add -N`, que toca el índice, y una carpeta ignorada en el proyecto, que obliga a cambiar su `.gitignore`. Consecuencia: los tests comparan el repositorio entero, con su `.git`, antes y después.
- **La rama se compara con el `merge-base`, no con `HEAD`.** Descartado: `HEAD`, porque con la rama commiteada el diff sale vacío.
- **Expresiones regulares y no un analizador de cada lenguaje.** Contexto: el escáner no puede instalar nada. Decisión: expresiones regulares, con la foto de la rama 23 como red (399 relaciones idénticas). Descartado: `tree-sitter` o el compilador de TypeScript, que obligan a instalar. Consecuencia: si en otro proyecto fallan, se cambia solo ese adaptador.
- **Las vistas las escribe un agente y las comprueba el programa.** Descartado: deducirlas del código, que no sabe qué es importante, y fiarse de lo que escribe el agente, que puede citar saltos o líneas que no existen.

## Dudas pendientes

Ninguna.

## Discrepancias con los planes anteriores

Con el [anexo 4](diseno/4-escaner.md):

- `relaciones`, `extremos` y `etiquetas` de un adaptador devuelven rutas de fichero, no piezas.
- El nombre que se antepone a una pieza que sustituye a su carpeta es solo el de la carpeta donde estaba, y no se antepone si ya lo contiene sin distinguir mayúsculas.
- Las entidades no incluyen las carpetas que se llaman como un `id` de `tipos` de su adaptador.
- «La foto que lleva `prototipo.html`» se toma de `human-code/example/grafo.json`, que lleva los mismos textos: un test del kit no puede depender de la carpeta de un plan.
- Hay dos órdenes que no están en el anexo, `carpeta` y `resumen`.
- El anexo decía de comprobar también la forma a mano. La dice el esquema de la pieza 1, `lib/grafo/grafo.schema.json`, que interpreta `esquema.py`; en código solo va lo que un esquema no puede decir. El anexo ya está corregido.

## Descartado

- **Que `capturar` instale Playwright solo**: baja un navegador entero. Dice las órdenes, y el skill las lanza si la persona quiere.
- **Una copia de `playwright` en el Python del sistema** (`pip install`): Ubuntu no deja instalar fuera de un entorno.
- **Guardar el resultado en el proyecto** (`target/`, `.human-code/`): es escribir en el repositorio mirado.
- **Que el skill lea `grafo.json`**: el de la rama 23 pasa de 1,4 MB. Para eso está `resumen`.
- **Comprobar la forma del JSON campo a campo en Python**: ya la dice el esquema de la pieza 1, y serían dos copias.
- **Un hook de git como el de human-markdown**: que la plantilla no esté vieja ya lo comprueba un test.

## Fuera de alcance

- Adaptadores de otros lenguajes.
- Cambiar el visualizador o la app, salvo lo imprescindible para que lean lo que escribe el escáner.
- Usar human-code dentro del sandbox o en GitHub Actions.
- Publicar el HTML en algún sitio.
