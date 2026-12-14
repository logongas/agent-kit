---
description: Qué rechaza la carga de un Brain además de que haya fases (brain.json estricto, fases que chocan por su slug, {fase} fuera del agente fase), en qué se separa Slug del slug de bash, los skills del Brain (la copia de k-wiki, la carpeta agents/), cómo se lanzan los scripts de los skills y que un Brain no dice nada de la VM de los agentes.
---

# El Brain (paquete `brain`)

El Brain embebido y uno local con `--brain` se cargan por el mismo camino
([`load.go`](/software-factory/engine/internal/protocolos/brain/load.go)); lo que se valida y el
formato de `brain.json` están ahí. Aquí va lo que no se ve en ese código.

Los skills de la fábrica y lo que se ha visto en sus sesiones están en
[skills de la fábrica](/agents_wiki/software-factory/protocolos/brain/skills-de-la-fabrica.md); el
`proyecto/` del Brain y el `do-software-factory-build` de ejemplo, en
[proyecto](/agents_wiki/software-factory/protocolos/brain/proyecto.md). Cómo llegan los skills a los
agentes, en [`sandboxes`](/agents_wiki/software-factory/managers/sandboxes/sandboxes.md).

## `brain.json` se lee en modo estricto

Además de lo básico (que hay fases y no se repiten ni usan un nombre reservado, que están los cinco
tipos de agente con skill, modelo y `timeout_s` mayor que 0, que cada skill existe y que
`verificar_timeout_s` es mayor que 0), la carga falla con (ADR-01 de [ADR.md](ADR.md)):

- un campo que no conoce, en la raíz o en un agente (una errata como `timeout` por `timeout_s`);
- algo después del objeto JSON;
- `nombre` vacío;
- un tipo de agente que no es de los cinco: un `brain.json` de la versión en bash, con su agente
  `conflictos`, no carga;
- `{fase}` en el skill de un agente que no es `fase`: a los demás se les llama sin fase.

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
y descompone con NFKD (ADR-04). Lo usan el skill de cada fase, la carpeta de planes del issue y, con
`_` en vez de `-`, el nombre de su rama. Lo que hay que saber al usarlo:

- **No da lo mismo que bash con letras que no se descomponen** (ß, æ, ø, œ, ł): cuentan como
  separador. «Straße» da `stra-e` y bash daba `strasse`.
- **Puede dar `""`** si el texto no tiene letras latinas ni cifras (un título solo con emojis o en
  otro alfabeto). Quien forme con él un nombre tiene que tratarlo: la rama usa `sin_titulo`
  (`workspace.BranchName`), pero la carpeta de planes sale `<planes>/<N>-`. La versión en bash salía
  con error en ese caso (`carpeta_issue`).

## Skills del Brain

- `k-wiki` de `brain/java-angular/skills/` es una **copia exacta** de
  [`/skills/global/k-wiki/`](/skills/global/k-wiki/): a la VM de un agente no llegan los skills de la
  persona y el binario es autosuficiente. Al cambiar `skills/global/k-wiki` hay que volver a copiarlo
  al Brain. Lo vigila `TestKWikiCopies`
  ([`embedded_test.go`](/software-factory/engine/internal/protocolos/brain/embedded_test.go)), no el
  linter, y la prueba se salta si no encuentra los originales (el módulo copiado fuera de agent-kit).
- **Los subagentes de `agents/` no llegan al agente**: `ExtractSkills` los copia a `agents/` dentro
  de la carpeta de skills, y `agent-sandbox` no tiene opción para montar subagentes (ADR-05). Los
  skills de un Brain no pueden dar por hecho ninguno; `java-angular` no lleva carpeta `agents/`.
- Un skill con `..` en su nombre no es una ruta válida de `fs.FS`: la carga falla en vez de mirar
  fuera de `skills/`. Por eso la ruta del `SKILL.md` no se forma con `path.Join`, que la limpiaría.

## Los scripts de los skills se lanzan con su intérprete delante

Un script de un skill se lanza siempre con su intérprete y la ruta: `bash <ruta>` los del Brain
(`bash ~/.claude/skills/do-factory-planes-desfasados/planes-desfasados.sh <carpeta>`) y
`sh .claude/skills/do-software-factory-build/proyecto.sh <acción>` el `do-software-factory-build`,
aunque `ExtractSkills` deje ejecutables los `.sh`: así no dependen del bit de ejecución, que en
`do-software-factory-build` es el que tenga el repositorio del proyecto. Los `SKILL.md` lo dicen así.

## Un Brain no dice nada de la VM

La VM de los agentes no es del Brain: todos usan la red y la plantilla de
[agent-sandbox](/agents_wiki/agent-sandbox/contrato.md) (ADR-12 de [`comun/ADR.md`](../../comun/ADR.md)).
