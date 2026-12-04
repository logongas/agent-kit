---
type: tecnico
title: El Brain (paquete brain)
description: Qué rechaza la carga de un Brain además de lo que pide la especificación (brain.json estricto, fases que chocan por su slug, {fase} fuera del agente fase), en qué se separa Slug del slug de bash, qué hay que hacer al tocar k-wiki-* o la carpeta agents/, cómo descomprimir el tar del home y qué no cubre el hash de la plantilla.
tags: []
sources:
  - resource: /software-factory/engine/internal/brain/
  - resource: /software-factory/brain/java-angular/brain.json
  - resource: /agents_plans/2026-12-03-software-factory-go/arquitectura.md
  - resource: /agents_plans/2026-12-03-software-factory-go/especificacion.md
  - resource: ADR.md
---

# El Brain (paquete `brain`)

El Brain embebido y uno local con `--brain` se cargan por el mismo camino
([`load.go`](/software-factory/engine/internal/brain/load.go)); lo que se valida está en
arquitectura §3.5 y el formato de `brain.json` en especificación §4.2. Aquí va lo que no sale de
ahí.

## `brain.json` se lee en modo estricto

Además de lo que pide la arquitectura, la carga falla con (ADR-23 de [ADR.md](ADR.md)):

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
aunque se escriban distinto (ADR-24). Por eso la carga rechaza:

- dos fases con el mismo slug («Creando tests» y «creando-tests»);
- una fase cuyo slug es el de un nombre reservado («hecho», «HUMANO»);
- una fase cuyo slug sale vacío (sin letras latinas ni cifras).

`IsPhase`, en cambio, compara el nombre exacto: el nombre de la columna del tablero es el de
`brain.json`, letra por letra.

## `Slug` y el `slug` de bash

[`Slug`](/software-factory/engine/internal/brain/slug.go) imita al `slug` de la versión en bash
(`iconv -t ascii//TRANSLIT`, minúsculas y `[^a-z0-9]+` → `-`, sin guiones en los extremos; ADR-25)
y descompone con NFKD (ADR-26). Lo que hay que saber al usarlo:

- **No da lo mismo que bash con letras que no se descomponen** (ß, æ, ø, œ, ł): cuentan como
  separador. «Straße» da `stra-e` y bash daba `strasse`.
- **Puede dar `""`** si el texto no tiene letras latinas ni cifras (un título solo con emojis o en
  otro alfabeto). Quien forme con él la carpeta del issue tiene que tratarlo: si no, saldría
  `<planes>/<N>-`. La versión en bash salía con error en ese caso (`carpeta_issue`).

## Skills del Brain

- `k-wiki-read` y `k-wiki-update` de `brain/java-angular/skills/` son **copias exactas** de
  [`/skills/global/`](/skills/global/): en el sandbox no hay agent-kit (arquitectura decisión 2). Al
  cambiar un `skills/global/k-wiki-*` hay que volver a copiarlo al Brain. Lo vigila
  `TestKWikiCopies` ([`embedded_test.go`](/software-factory/engine/internal/brain/embedded_test.go)),
  no el linter, y la prueba se salta si no encuentra los originales (el módulo copiado fuera de
  agent-kit).
- El Brain no tiene carpeta `agents/` mientras no tenga subagentes, y no se crea vacía con un
  `.gitkeep` (ADR-27). Quien copie los subagentes al sandbox la trata como opcional.
- Un skill con `..` en su nombre no es una ruta válida de `fs.FS`: la carga falla en vez de mirar
  fuera de `skills/`. Por eso la ruta del `SKILL.md` no se forma con `path.Join`, que la limpiaría.

## El tar del home del sandbox

`WriteHomeTar` da los mismos bytes para el mismo contenido: orden alfabético, fecha
`time.Unix(0, 0)` (no la fecha cero, ADR-30) y dueño 0/0. Lo que hay que saber al usarlo:

- **Los extra no pisan al Brain**: un extra en la ruta de un fichero del Brain, una ruta que sea
  fichero y carpeta a la vez o una ruta absoluta o con `..` da error (ADR-28). Los extra van fuera
  de `.claude/`.
- **El bit de ejecución lo da el nombre**: 0755 a carpetas y `.sh`, 0644 al resto (ADR-31). Un
  script de un skill que no acabe en `.sh` no se podrá ejecutar en el sandbox.
- **Al descomprimirlo en el sandbox** (quien lo copia):
  - el tar lleva dueño 0/0 y una entrada `.claude/`: descomprimido como root sin
    `--no-same-owner`, `~/.claude` quedaría de root y Claude Code no podría escribir en él. Hay que
    descomprimir como el usuario del sandbox o con `--no-same-owner`;
  - sobre un `~/.claude` que ya existe, tar le pone 0755 y fecha de 1970;
  - un skill que se haya quitado del Brain no desaparece del sandbox solo por descomprimir encima.

## El hash de la plantilla

`Template` hace el hash de `plantilla/` con la ruta, la longitud y el contenido de cada fichero
(ADR-29). **No incluye los permisos**: con un `--brain` local, un `chmod +x` en `plantilla/`
cambia lo que copia el `COPY` del Dockerfile pero no la etiqueta, y la imagen no se reconstruye
sola. Con el Brain embebido no pasa (embed da 0444 a todo). Cambiar un skill no cambia el hash
(arquitectura decisión 12).
