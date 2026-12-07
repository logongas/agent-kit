---
description: Qué rechaza la carga de un Brain además de que haya fases (brain.json estricto, fases que chocan por su slug, {fase} fuera del agente fase), en qué se separa Slug del slug de bash, los skills del Brain (la copia de k-wiki, la carpeta agents/), cómo se lanzan los scripts de los skills, cómo se escribe y se descomprime el tar del home del sandbox (fecha, extra, permisos), el Dockerfile de la plantilla y qué no cubre su hash.
---

# El Brain (paquete `brain`)

El Brain embebido y uno local con `--brain` se cargan por el mismo camino
([`load.go`](/software-factory/engine/internal/protocolos/brain/load.go)); lo que se valida y el
formato de `brain.json` están ahí. Aquí va lo que no se ve en ese código.

Los skills de la fábrica y lo que se ha visto en sus sesiones están en
[skills de la fábrica](/agents_wiki/software-factory/protocolos/brain/skills-de-la-fabrica.md); el
`proyecto/` del Brain y el `do-software-factory-build` de ejemplo, en
[proyecto](/agents_wiki/software-factory/protocolos/brain/proyecto.md).

## `brain.json` se lee en modo estricto

Además de lo básico (que hay fases y no se repiten ni usan un nombre reservado, que están los cinco tipos de agente con skill, modelo y `timeout_s` mayor que 0, que cada skill existe y que está `plantilla/Dockerfile`), la carga falla con (ADR-01 de [ADR.md](ADR.md)):

- un campo que no conoce, en la raíz o en un agente (una errata como `timeout` por `timeout_s`);
- algo después del objeto JSON;
- `nombre` vacío: hace falta para la etiqueta de la imagen del Brain;
- un tipo de agente que no es de los cinco: un `brain.json` de la versión en bash, con su agente
  `conflictos`, no carga;
- `{fase}` en el skill de un agente que no es `fase`: a los demás se les llama sin fase.

El `nombre` no se valida como etiqueta de Docker: un nombre que Docker no acepte fallará al
construir la imagen, no al cargar.

Al añadir un campo a `brain.json` hay que añadirlo también al `manifest` de `load.go`: si no, todos
los Brain que lo lleven dejan de cargar.

## Las fases se comparan por su slug

El skill de una fase sale del `Slug` de su nombre, así que dos fases chocan si dan el mismo slug,
aunque se escriban distinto (ADR-02). Por eso la carga rechaza:

- dos fases con el mismo slug («Creando tests» y «creando-tests»);
- una fase cuyo slug es el de un nombre reservado («hecho», «HUMANO»);
- una fase cuyo slug sale vacío (sin letras latinas ni cifras).

`IsPhase`, en cambio, compara el nombre exacto: el nombre de la columna del tablero es el de
`brain.json`, letra por letra.

## `Slug` y el `slug` de bash

[`Slug`](/software-factory/engine/internal/protocolos/brain/slug.go) imita al `slug` de la versión en bash
(`iconv -t ascii//TRANSLIT`, minúsculas y `[^a-z0-9]+` → `-`, sin guiones en los extremos; ADR-03)
y descompone con NFKD (ADR-04). Lo que hay que saber al usarlo:

- **No da lo mismo que bash con letras que no se descomponen** (ß, æ, ø, œ, ł): cuentan como
  separador. «Straße» da `stra-e` y bash daba `strasse`.
- **Puede dar `""`** si el texto no tiene letras latinas ni cifras (un título solo con emojis o en
  otro alfabeto). Quien forme con él la carpeta del issue tiene que tratarlo: si no, saldría
  `<planes>/<N>-`. La versión en bash salía con error en ese caso (`carpeta_issue`).

## Skills del Brain

- `k-wiki` de `brain/java-angular/skills/` es una **copia exacta** de
  [`/skills/global/k-wiki/`](/skills/global/k-wiki/): en el sandbox no hay agent-kit y el binario es
  autosuficiente. Al
  cambiar `skills/global/k-wiki` hay que volver a copiarlo al Brain. Lo vigila
  `TestKWikiCopies` ([`embedded_test.go`](/software-factory/engine/internal/protocolos/brain/embedded_test.go)),
  no el linter, y la prueba se salta si no encuentra los originales (el módulo copiado fuera de
  agent-kit).
- El Brain no tiene carpeta `agents/` mientras no tenga subagentes, y no se crea vacía con un
  `.gitkeep` (ADR-05). Quien copie los subagentes al sandbox la trata como opcional.
- Un skill con `..` en su nombre no es una ruta válida de `fs.FS`: la carga falla en vez de mirar
  fuera de `skills/`. Por eso la ruta del `SKILL.md` no se forma con `path.Join`, que la limpiaría.

## Los scripts de los skills se lanzan con su intérprete delante

Un script de un skill se lanza siempre con su intérprete y la ruta: `bash <ruta>` los del Brain
(`bash ~/.claude/skills/do-factory-planes-desfasados/planes-desfasados.sh <carpeta>`) y
`sh .claude/skills/do-software-factory-build/proyecto.sh <acción>` el `do-software-factory-build`, aunque el tar del home les dé
0755: así no dependen del bit de ejecución, que en `do-software-factory-build` es el que tenga el repositorio del
proyecto. Los `SKILL.md` lo dicen así.

## El tar del home del sandbox

`WriteHomeTar` da los mismos bytes para el mismo contenido: orden alfabético, fecha
`time.Unix(0, 0)` (1970-01-01) y dueño 0/0 en todas las entradas. Lo que hay que saber al usarlo:

- **La fecha es `time.Unix(0, 0)` y no la fecha cero** (`time.Time{}`): la fecha cero es negativa
  respecto a Unix, USTAR no la puede guardar y `archive/tar` cambiaría de formato solo. Con
  `time.Unix(0, 0)` GNU tar lo lista y lo descomprime sin avisos; con nombres de más de 100
  caracteres `archive/tar` pasa a PAX por su cuenta y el tar sigue siendo determinista.
- **Los extra no pisan al Brain**: un extra en la ruta de un fichero del Brain, una ruta que sea
  fichero y carpeta a la vez o una ruta absoluta o con `..` da error (ADR-06). Los extra van fuera
  de `.claude/`.
- **El bit de ejecución lo da el nombre**: 0755 a carpetas y `.sh`, 0644 al resto (ADR-08). Un
  script de un skill que no acabe en `.sh` no se podrá ejecutar en el sandbox.
- **Al descomprimirlo en el sandbox** (quien lo copia):
  - el tar lleva dueño 0/0 y una entrada `.claude/`: descomprimido como root sin
    `--no-same-owner`, `~/.claude` quedaría de root y Claude Code no podría escribir en él. Hay que
    descomprimir como el usuario del sandbox o con `--no-same-owner`;
  - sobre un `~/.claude` que ya existe, tar le pone 0755 y fecha de 1970;
  - un skill que se haya quitado del Brain no desaparece del sandbox solo por descomprimir encima.

## El Dockerfile de la plantilla

[`plantilla/Dockerfile`](/software-factory/brain/java-angular/plantilla/Dockerfile) es la plantilla
del sandbox del Brain `java-angular`, y la construye el Engine con
`docker build --pull --no-cache`. Sus comentarios tienen que ser ciertos para el Brain en Go, y así lo
dicen: que es esa plantilla (no una «para este proyecto») y que la construye el Engine sin caché (no
un `construir.sh`). El resto de comentarios, que explican lo aprendido (Chrome `.deb`,
`claude update`), se conservan tal cual. Una copia literal del Dockerfile de la versión en bash
dejaría documentación falsa en el fichero.

Si el Engine deja de construir la imagen sin caché, hay que cambiar el comentario del Dockerfile que
explica por qué `claude update` trae siempre la última versión.

## El hash de la plantilla

`Template` hace el hash de `plantilla/` con la ruta, la longitud y el contenido de cada fichero
(ADR-07). **No incluye los permisos**: con un `--brain` local, un `chmod +x` en `plantilla/`
cambia lo que copia el `COPY` del Dockerfile pero no la etiqueta, y la imagen no se reconstruye
sola. Con el Brain embebido no pasa (embed da 0444 a todo). Cambiar un skill no cambia el hash:
los skills van en el tar del home, no en la plantilla.
