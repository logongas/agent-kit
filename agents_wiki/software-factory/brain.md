---
description: Qué rechaza la carga de un Brain además de lo que pide la especificación (brain.json estricto, fases que chocan por su slug, {fase} fuera del agente fase), en qué se separa Slug del slug de bash, qué hay que hacer al tocar k-wiki o la carpeta agents/, qué son do-factory-comun (contrato y formatos) y do-factory-planes-desfasados, qué lee y qué devuelve do-factory-siguiente-fase (la entrada, la salida estructurada, el caso Humano con dudas.md y commit sin push, los skills de fase de ~/.claude/skills/ y que el skill personal gana al del proyecto, cómo reconoce el merge de la rama de desarrollo), qué cambia en los skills de fase (la entrada, do-proyecto y el filtro de creando tests, fallo_entorno, k-wiki, planes desfasados, el «Al terminar» con fase.v1, do-proyecto lo cambia la persona), la tensión del motivo en planeando, lo visto en las sesiones reales, qué es proyecto/ con el do-proyecto de ejemplo (embebido pero no copiado al sandbox, POSIX sh, el filtro de test solo a -Dtest), cómo se lanzan los scripts de los skills, cómo descomprimir el tar del home y qué no cubre el hash de la plantilla.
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

- `k-wiki` de `brain/java-angular/skills/` es una **copia exacta** de
  [`/skills/global/k-wiki/`](/skills/global/k-wiki/): en el sandbox no hay agent-kit (arquitectura decisión 2). Al
  cambiar `skills/global/k-wiki` hay que volver a copiarlo al Brain. Lo vigila
  `TestKWikiCopies` ([`embedded_test.go`](/software-factory/engine/internal/brain/embedded_test.go)),
  no el linter, y la prueba se salta si no encuentra los originales (el módulo copiado fuera de
  agent-kit).
- El Brain no tiene carpeta `agents/` mientras no tenga subagentes, y no se crea vacía con un
  `.gitkeep` (ADR-27). Quien copie los subagentes al sandbox la trata como opcional.
- Un skill con `..` en su nombre no es una ruta válida de `fs.FS`: la carga falla en vez de mirar
  fuera de `skills/`. Por eso la ruta del `SKILL.md` no se forma con `path.Join`, que la limpiaría.

## Lo común de los skills de la fábrica

- **[`do-factory-comun`](/software-factory/brain/java-angular/skills/do-factory-comun/)** no lo
  lanza la fábrica: es lo que comparten los skills `do-factory-*`, que remiten a él.
  - `contrato.md`: cómo se lanza un skill (`/<skill> ~/factory/entrada.json`), los campos de la
    entrada, qué se lee al empezar, cómo se compila y se prueba, las reglas de git y qué ficheros
    puede cambiar cada tipo de agente, cómo se termina (commits y salida estructurada, sin push, sin
    comentar ni crear issues) y dónde están los esquemas de la salida
    (`~/factory/esquemas/<tipo>.v1.json`, los mismos que el Engine pasa con `--json-schema`; no se
    copian ni se resumen).
  - `formatos.md`: la entrada, la carpeta del issue, los planes, `progreso.md`, `cambios-plan.md`,
    `dudas.md`, `notas.md`, los commits de la vuelta, los campos del informe y las rondas de Humano.
    **No describe nada que haga el Engine** (dónde se trabaja en el host, la telemetría, el bloque de
    «Cerrado», la publicación de los comentarios): lo poco que cuenta de la fábrica es para entender
    lo que el agente lee, y tiene que cuadrar con las plantillas de
    [`comment`](/software-factory/engine/internal/comment/) y los textos de los commits de la
    fábrica (`[<Fase>] restos sin commit`, `[<Fase>] sin commits`). Si cambian, se cambia también
    `formatos.md`.
  - Los nombres de los campos de la entrada son los tags JSON de `agent.Input`
    ([`input.go`](/software-factory/engine/internal/agent/input.go)): un campo nuevo en la entrada va
    también a la tabla de `contrato.md`.
- **La carpeta de la wiki es el campo `wiki` de la entrada**, y `contrato.md` lo dice por encima de
  lo que diga `k-wiki`, que la busca en el `agents.config.json` del proyecto: un proyecto puede no
  tenerlo (prueba-bucle-ralph tiene `agents.config.js`), y la que vale es la de la configuración de la
  factoría.
- **[`do-factory-planes-desfasados`](/software-factory/brain/java-angular/skills/do-factory-planes-desfasados/)**
  dice qué planes de la carpeta de un issue están desfasados (su `revisado-contra` no es el último
  commit de su source) con `planes-desfasados.sh`, sin que el agente lea los planes. Se lanza desde
  la raíz del clon con la carpeta del issue y da una línea `al día` o `desfasado` por plan y al final
  `desfasados: N`; sale con 0 aunque haya desfasados y con 2 si falta la carpeta. Solo usa bash, git,
  awk y grep. Lo prueba el caso `planes-desfasados` del
  [banco de skills](compilar-y-probar.md#banco-de-pruebas-de-los-skills-tag-skills), con la salida
  exacta.

## `do-factory-siguiente-fase`: el agente `decidir-fase`

[`do-factory-siguiente-fase`](/software-factory/brain/java-angular/skills/do-factory-siguiente-fase/SKILL.md)
decide la fase del issue al principio de cada vuelta, solo leyendo. Sus reglas de decisión son las
de la versión en bash; lo que cambia es de dónde lee y qué devuelve.

- **Todo lo del issue sale de `~/factory/entrada.json`**: `issue`, `comentarios` (solo los de la
  fábrica), `estado`, `fases`, `carpeta_issue`, `rama`, `rama_issue`, `wiki` y `planes`. El sandbox
  no llega a GitHub. El subagente refutador de «Antes de devolver Terminado» también lee el issue de
  la entrada.
- **Devuelve la salida estructurada** de
  [`decidir-fase.v1.json`](/software-factory/engine/internal/agent/schemas/decidir-fase.v1.json):
  `{version, fase, motivo, dudas}`, con el `motivo` en una línea y una sola unidad de trabajo, que se
  le pasa tal cual al agente de la fase. No hay líneas `MOTIVO:` ni `FASE:`.
- **En el caso Humano** (reglas 1 y 4; con la 3 las dudas ya están escritas) escribe
  `<carpeta_issue>/dudas.md`, creando la carpeta si no existe, y hace un commit `[Humano] <motivo>`
  solo con ese fichero, **sin push**: lo sube la fábrica después de comprobar que el commit no toca
  nada más (`mayChange` de [`session.go`](/software-factory/engine/internal/factory/session.go) solo
  deja `<carpeta>/dudas.md` a `decidir-fase`). Con `Humano`, por cualquiera de las tres reglas,
  devuelve en `dudas` todas las abiertas de `dudas.md`, al menos una; sus opciones van sin «Otra» ni
  «(recomendada)», que en `dudas.md` sí van (ADR-146 de [ADR.md](ADR.md)).
- **Los skills de fase se leen de `~/.claude/skills/`**, y el `SKILL.md` lo dice expresamente:
  prueba-bucle-ralph, y cualquier proyecto que venga de la versión en bash, trae en su
  `.claude/skills/` los `do-factory-*` de bash con los mismos nombres. Lo mismo vale para el propio
  `/do-factory-siguiente-fase`: la especificación dice que un skill personal gana a uno del proyecto
  con el mismo nombre, y **se ha visto en sesiones reales**: en las tres sesiones de `decidir-fase`
  y en las cuatro de fase del banco se cargó el de `~/.claude/skills/` y ningún `do-factory-*` del
  proyecto. Lo vigila `checkSkills` en cada caso del banco (ver
  [compilar y probar](compilar-y-probar.md#banco-de-pruebas-de-los-skills-tag-skills)).
- **El merge de la rama de desarrollo**, después del cual toca Depurando, se reconoce por
  `Merge branch '<rama>' into issue-N` (el mensaje que pone la fábrica, en
  [`devbranch.go`](/software-factory/engine/internal/factory/devbranch.go)), por un commit
  `[Fusionando] …` (`do-factory-fusionar`) o por un merge de la persona que trae `<rama>`. Si cambia
  el mensaje de `devbranch.go`, se cambia también el skill.
- Lo prueban los casos `decidir-*` del banco de skills, con Claude.

## Los skills de fase (`do-factory-fase-*`)

Los cuatro skills del agente `fase`
([`brain/java-angular/skills/`](/software-factory/brain/java-angular/skills/)
`do-factory-fase-planeando`, `-implementando`, `-creando-tests` y `-depurando`) trabajan como los de
la versión en bash: «Cuándo toca», qué unidad se elige y cómo se hace son los mismos. Lo que cambia
es de dónde leen, cómo compilan y prueban, cómo escriben la wiki y cómo terminan.

- **La entrada**: se lanzan con `/do-factory-fase-<slug> ~/factory/entrada.json` y, además de lo
  que lee todo agente, usan `fase`, `motivo` y `carpeta_issue`. El `motivo` es el de `decidir-fase`
  tal cual y pide **una sola unidad** de trabajo: se hace esa y se termina (`contrato.md`, «En los
  skills de fase»).
- **Compilan y prueban con `do-proyecto`**, siempre con
  `sh .claude/skills/do-proyecto/proyecto.sh <acción>`:
  - implementando compila (`compilar`) y puede lanzar los tests que ya existen, sin arreglarlos;
  - creando tests lanza `test <Clase>`; si el filtro del `do-proyecto` no puede filtrar esa clase
    (en el de ejemplo, una clase de tests del cliente: el filtro solo va a `-Dtest`, ADR-144 de
    [ADR.md](ADR.md)), lanza `test` sin filtro, que pasa todos, y el informe da lo que ha dado la
    clase y el total;
  - depurando lanza `compilar` y `test` sin filtro, y arregla el código o los tests, nunca
    `proyecto.sh`;
  - planeando no compila: `compila` y `tests` van `no_probado` y `no_ejecutados`, salvo que haya
    ejecutado algo.
- **`do-proyecto` no lo cambia ningún agente**: si una unidad pide cambiarlo (otra orden de compilar,
  otro filtro), se dice en `notas.md` y en `hecho`, y lo cambia la persona.
- **`fallo_entorno`**: si compilar o probar falla por el entorno y no por el código, la fase termina
  con `ha_surgido.tipo` `fallo_entorno` y en `detalle` qué falla.
- **La wiki se escribe con `k-wiki`**, en la carpeta `wiki` de la entrada: implementando como último
  paso de cada unidad (con las candidatas a ADR de los planes) y depurando si el arreglo cambia algo
  que la wiki cuenta. **Planeando no toca la wiki**: el plan dice en «Documentación» qué páginas
  cambiarán.
- **Planes desfasados**: planeando los mira con `do-factory-planes-desfasados`, en «Cuándo toca» y en
  «Terminada cuando» (`desfasados: 0`).
- **«Al terminar»**, obligatorio aunque no se haya podido hacer nada y en este orden: una entrada al
  final de `<carpeta>/notas.md`; un commit `[<Fase>] <unidad>: <resumen>` de todo lo que quede,
  **sin push**, con la sesión acabada en la rama del issue, sin nada a medias y sin reescribir la
  historia; y la salida estructurada con
  [`fase.v1.json`](/software-factory/engine/internal/agent/schemas/fase.v1.json) (`version`,
  `unidad`, `hecho`, `queda`, `compila`, `tests` y `ha_surgido`). Lo no ejecutado va como
  `no_probado` o `no_ejecutados`, con la orden y el resultado vacíos; los commits no van en la
  salida. No se comenta en el issue: el informe lo compone y lo publica la fábrica.
- Los prueban los casos `fase-*` del
  [banco de skills](compilar-y-probar.md#banco-de-pruebas-de-los-skills-tag-skills), con Claude.

### Planeando: el motivo frente a su lista

En planeando hay una tensión que viene de la versión en bash y no se ha resuelto: su «Qué plan toca»
da una lista (primer cambio `[ ]` de `cambios-plan.md`, primer plan desfasado, primer plan que
falta) y dice «si el `motivo` apunta a otro, manda esta lista», mientras que `contrato.md` dice «el
motivo manda». Si `decidir-fase` elige un plan que no es el primero de la lista, el modelo puede
seguir cualquiera de las dos; el skill pide que lo diga en el informe.

### Lo visto en las sesiones reales

Comportamiento observado en las sesiones del banco, no reglas: ninguna de estas cosas hace fallar un
caso, porque `checkSkills` solo mira de dónde viene cada skill, no que se carguen todos los que pide
el `SKILL.md`.

- **Implementando escribió en la wiki del proyecto sin cargar `k-wiki`**, aunque el skill dice que
  se escribe con él.
- **Planeando no cargó `do-factory-planes-desfasados`** y aun así contestó `desfasados: 0`.
- **Depurando lanzó `do-factory-decidir` una vez sí y otra no**, aunque el skill pide buscar la causa
  con él; la vez que no, lo dijo en `hecho`, porque el plan ya nombraba la causa.
- Creando tests puso una vez `compila` `si` con la orden de `test` y otra `no_probado`: las dos
  valen, porque la orden es de `proyecto.sh`.

## Los scripts de los skills se lanzan con su intérprete delante

Un script de un skill se lanza siempre con su intérprete y la ruta: `bash <ruta>` los del Brain
(`bash ~/.claude/skills/do-factory-planes-desfasados/planes-desfasados.sh <carpeta>`) y
`sh .claude/skills/do-proyecto/proyecto.sh <acción>` el `do-proyecto`, aunque el tar del home les dé
0755: así no dependen del bit de ejecución, que en `do-proyecto` es el que tenga el repositorio del
proyecto. Los `SKILL.md` lo dicen así.

## `proyecto/` y el `do-proyecto` de ejemplo

[`brain/java-angular/proyecto/do-proyecto/`](/software-factory/brain/java-angular/proyecto/do-proyecto/)
es el skill `do-proyecto` de ejemplo para un proyecto Java + Angular: `SKILL.md` y `proyecto.sh`, con
las acciones `compilar`, `test [filtro]` y `verificar`. No es del Brain sino de cada proyecto, que lo
tiene en su `.claude/skills/do-proyecto/`; los agentes no lo tocan nunca (`contrato.md`).

- **Va embebido** (el `//go:embed all:brain` de
  [`brains.go`](/software-factory/brains.go) lo coge todo), pero **no se copia al sandbox** ni lo mira
  la carga: `WriteHomeTar` solo lleva `skills/` y `agents/`, `Load` solo mira `brain.json`,
  `plantilla/Dockerfile` y los `SKILL.md` de `skills/`, y el hash de la plantilla solo cubre
  `plantilla/`. Lo usa el banco de skills, que lo pone en un commit encima de la `base` de un caso
  que no lo trae (ADR-141 de [ADR.md](ADR.md)), salvo si el caso lleva `sin_do_proyecto` (ADR-145).
- **`proyecto.sh` es POSIX `sh`**: se lanza con `sh`, que puede ser dash, así que nada de bashismos.
  `[ a -nt b ]` no es POSIX (shellcheck SC3013): para saber si un fichero es más nuevo que otro se
  usa `find a -newer b`, como en `dependencias_cliente`, que solo hace `npm ci` si falta
  `node_modules/.package-lock.json` o si `package-lock.json` es más nuevo. Se comprueba con
  `bash -n`, `dash -n` y `shellcheck`.
- **Códigos de salida**: 0 si va bien, el de la orden que falla, o 2 con el uso en stderr si falta la
  acción, no la conoce o sobran argumentos.
- **El filtro de `test` va solo a `-Dtest` del servidor** (ADR-144): con filtro no se pasan los tests
  del cliente, y uno vacío vale lo mismo que no darlo. Lo descartado, en el ADR.
- **`verificar`** lo lanza la red de seguridad en un sandbox limpio, no los agentes: hace `npm ci`
  siempre y es la más lenta.
- **El build del cliente necesita red**: descarga la hoja de Material Icons de
  `fonts.googleapis.com`.
- **`compilar` tarda unos 35 s** en un sandbox nuevo con la plantilla real (Maven, `npm ci` y
  `ng build`). Lo comprueba cada vez el caso `do-proyecto-compilar` del banco.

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
