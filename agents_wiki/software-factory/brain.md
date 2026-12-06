---
description: Qué rechaza la carga de un Brain además de que haya fases, los cinco agentes, sus skills y la plantilla (brain.json estricto, fases que chocan por su slug, {fase} fuera del agente fase), en qué se separa Slug del slug de bash, qué hay que hacer al tocar k-wiki o la carpeta agents/, qué son do-factory-comun (contrato y formatos) y do-factory-planes-desfasados, qué lee y qué devuelve do-factory-siguiente-fase (la entrada, la salida estructurada, el caso Humano con dudas.md y commit sin push, los skills de fase de ~/.claude/skills/ y que el skill personal gana al del proyecto, cómo reconoce el merge de la rama de desarrollo), qué cambia en los skills de fase (la entrada, do-proyecto y el filtro de creando tests, fallo_entorno, k-wiki, planes desfasados, el «Al terminar» con fase.v1, do-proyecto lo cambia la persona), la tensión del motivo en planeando, lo visto en las sesiones reales, qué hacen do-factory-fusionar, do-factory-dudas y do-factory-cerrar (un lado que contiene al otro, do-proyecto como en HEAD o en MERGE_HEAD, merge --abort y reset --hard, ha_surgido que no se publica, los posteriores siempre de la persona, D-tope en dudas.md, la duda abierta fuera de la ronda, Aprobado por la persona (revisión), casilla contra comentario) y lo visto en sus sesiones, qué es proyecto/ (el README para los proyectos, la plantilla de issue opcional y el do-proyecto de ejemplo; embebido pero no copiado al sandbox ni en el hash de la plantilla, POSIX sh, el filtro de test solo a -Dtest), cómo se lanzan los scripts de los skills, cómo descomprimir el tar del home y qué no cubre el hash de la plantilla.
---

# El Brain (paquete `brain`)

El Brain embebido y uno local con `--brain` se cargan por el mismo camino
([`load.go`](/software-factory/engine/internal/brain/load.go)); lo que se valida y el
formato de `brain.json` están ahí. Aquí va lo que no se ve en ese código.

## `brain.json` se lee en modo estricto

Además de lo básico (que hay fases y no se repiten ni usan un nombre reservado, que están los cinco tipos de agente con skill, modelo y `timeout_s` mayor que 0, que cada skill existe y que está `plantilla/Dockerfile`), la carga falla con (ADR-23 de [ADR.md](ADR.md)):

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
  [`/skills/global/k-wiki/`](/skills/global/k-wiki/): en el sandbox no hay agent-kit y el binario es
  autosuficiente. Al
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
    **No describe nada que haga el Engine** (dónde se trabaja en el host, la telemetría, que está en
    [formato-telemetria.md](formato-telemetria.md), el bloque de «Cerrado», la publicación de los
    comentarios): lo poco que cuenta de la fábrica es para entender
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
  `/do-factory-siguiente-fase`: un skill personal gana a uno del proyecto
  con el mismo nombre, y **se ha visto en sesiones reales**: en las tres sesiones de `decidir-fase`,
  en las cuatro de fase y en las siete de `fusionar` y `respuestas-*` del banco se cargó el de `~/.claude/skills/` y ningún `do-factory-*` del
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
- **Planeando acabó `success` cortada, una vez**: en un recorrido real con la factoría de prueba, la
  sesión de Planeando de una vuelta terminó con `stop_reason` `tool_use` a los 13 turnos y 60 s, y su
  informe decía que la sesión se cortó antes de terminar el patrón y que `tareas.md` no estaba
  escrito (se sospechó que fue a mitad del patrón de `do-factory-decidir`, sin confirmar). En las
  demás vueltas de Planeando de ese recorrido (la de la e2e del Engine y la de un issue de cuatro
  fases) fue bien. Sin explicar. Qué es `stop_reason` y qué hace el Engine con él, en
  [agent](agent.md#la-salida-de-claude--p---output-format-json).
- Creando tests puso una vez `compila` `si` con la orden de `test` y otra `no_probado`: las dos
  valen, porque la orden es de `proyecto.sh`.

## `do-factory-fusionar`, `do-factory-dudas` y `do-factory-cerrar`

Son los skills de los agentes `fusionar`, `respuestas-dudas` y `respuestas-cerrar`
([`brain/java-angular/skills/`](/software-factory/brain/java-angular/skills/)). Se lanzan como los
demás, con `/<skill> ~/factory/entrada.json`, no preguntan nada y terminan con commits sin push y
una salida estructurada (`fusionar.v1`, `respuestas-dudas.v1` y `respuestas-cerrar.v1`): no comentan,
no mueven el issue ni lo cierran, porque eso lo hace la fábrica con la salida. `dudas` y `cerrar` solo
tienen el modo respuestas: el modo interactivo de la versión en bash ya no existe. En el Brain no hay
`do-factory-conflictos`: la ronda `conflictos` no tiene agente.

### `fusionar`

- **El merge llega empezado y a medias** (`MERGE_HEAD`): lo empieza la fábrica en el sandbox. La
  intención del otro lado sale de `desarrollo.issues` de la entrada (el título y el cuerpo de los
  issues de los `feat(#M)` que trae), no de GitHub.
- **«Si un lado ya contiene lo que hace el otro, queda ese lado»**: es la regla general para
  resolver, y se comprueba comparando lo que cambia cada lado, no por el nombre de los commits. Pasa
  cuando la rama de desarrollo trae, en un `feat(#M)`, el mismo cambio que el issue y algo más
  encima. Es lo que prueba `fusionar-conflicto` (ADR-150 de [ADR.md](ADR.md)).
- **Cada fichero de `.claude/skills/do-proyecto/` queda igual que en HEAD o que en `MERGE_HEAD`**,
  también si git lo ha fusionado solo, sin conflicto; si no, se cancela. La fábrica lo vigila con
  `forbidden` sobre los ficheros propios de la sesión (ADR-120).
- **Compila con `proyecto.sh compilar`**; los tests no se arreglan aquí, los verá Depurando. Si falla
  el entorno, se cancela y el `motivo` dice qué falla.
- **Para cancelar, `git merge --abort`, y si falla, `git reset --hard`**: el abort falla si se ha
  cambiado un fichero que el merge trajo sin conflicto, y el reset hace lo mismo sin tocar ningún
  commit. Después, un commit solo de `notas.md`.
- **`informe.ha_surgido` va `nada`, con el `detalle` vacío, y no se publica**: `MergeReport`
  ([`report.go`](/software-factory/engine/internal/comment/report.go)) pone en su lugar
  `conflicto resuelto: <ficheros>` o `conflicto sin resolver: <ficheros>` con el motivo. Un fallo de
  entorno va en `motivo`, no en `ha_surgido`.
- Los commits que lista el informe de Fusionando son solo los de la sesión: el merge, `notas.md` y
  los restos (ADR-149).

### `dudas`

- **Lee `ronda.texto`**, con un bloque `#### D-nn · <pregunta>` por duda y sus casillas, como los
  pone la plantilla `dudas` o `tope` del Engine, y **`ronda.posteriores`** para los `D-nn: …`.
- **Todos los `posteriores` son de la persona, sea cual sea su `autor`**, también los de la cuenta
  del token: la fábrica ya ha comprobado los permisos. Lo prueba
  `respuestas-dudas-cuenta-token`.
- **Devuelve `Pendiente`, `Humano` o `Cerrar`**: `Pendiente` con un commit `[Humano] Dudas
  resueltas: …` y un comentario `### Dudas resueltas` que acaba en `- **Desde**: <url>` (los commits
  los añade la fábrica); `Humano`, sin commits, con un comentario que empieza por `### Falta algo en tu
  respuesta`, el título que deja abierta la misma ronda; `Cerrar`, sin commits y con el comentario
  vacío.
- **Una duda abierta de `dudas.md` que no está en la ronda no se toca**: sigue abierta, y la fábrica
  la preguntará en otra ronda. En la versión en bash daba «Falta algo».
- **La ronda del tope** tiene solo `D-tope`, que no está en `dudas.md`. «Seguir otras N vueltas» y
  «Otra» se apuntan al final de `dudas.md` como una duda ya resuelta,
  `## D-tope · vuelta <n> · ¿Qué hace la fábrica con este issue?`, con `Estado: [x]` (la vuelta la
  distingue de la de otro tope anterior). Ese formato no lo recoge «dudas.md» de `formatos.md`, que
  solo describe las `D-nn`; como queda resuelta, no cuenta como abierta. «Cambiar el plan» va a
  `cambios-plan.md` con `· Prueba: D-tope`, y «Cerrarlo sin fusionar» devuelve `Cerrar`.

### `cerrar`

- **«Acepto cerrar»** devuelve `Cerrar`, sin commits y con el comentario vacío: lo pone el cierre.
- **«Que la fábrica siga»** apunta lo que pide la persona en `cambios-plan.md` si cambia un plan, o
  en `notas.md` si es del código, con un commit `[Humano] Revisión: …`, y devuelve `Pendiente` con
  `### Revisión: la fábrica sigue`. Un cambio de `prd.md` lleva `· Aprobado por la persona
  (revisión)`, que `do-factory-fase-planeando` acepta como el `(D-nn)` de `dudas` (ADR-151).
- **La casilla y el comentario pueden contradecirse**: «Acepto cerrar» marcado con un comentario en
  `posteriores` que pide cambios da `Humano`, igual que ninguna casilla, las dos, o «Que la fábrica
  siga» sin ningún comentario que diga qué quiere.

### Lo observado en las sesiones de `fusionar` y `respuestas-*`

Como en las de fase, comportamiento observado en el banco, no reglas:

- **`fusionar` resolvió sin cargar `do-factory-decidir`**, aunque el skill manda cada duda sobre qué
  tiene que quedar a él. Se quedó con el lado de desarrollo en los tres ficheros y compiló con
  `proyecto.sh`.
- **`respuestas-dudas-casilla` apuntó además un C-01 en `cambios-plan.md`**, como se hizo en la
  historia real de ese issue.
- `respuestas-dudas-cuenta-token` apuntó la respuesta escrita con la cuenta del token.
- `respuestas-cerrar-sigue` lo apuntó como un C-02 en `cambios-plan.md`: el banco no dice si era
  mejor `cambios-plan.md` o `notas.md`.

## Los scripts de los skills se lanzan con su intérprete delante

Un script de un skill se lanza siempre con su intérprete y la ruta: `bash <ruta>` los del Brain
(`bash ~/.claude/skills/do-factory-planes-desfasados/planes-desfasados.sh <carpeta>`) y
`sh .claude/skills/do-proyecto/proyecto.sh <acción>` el `do-proyecto`, aunque el tar del home les dé
0755: así no dependen del bit de ejecución, que en `do-proyecto` es el que tenga el repositorio del
proyecto. Los `SKILL.md` lo dicen así.

## `proyecto/` y el `do-proyecto` de ejemplo

[`brain/java-angular/proyecto/`](/software-factory/brain/java-angular/proyecto/) es lo que el Brain
da a los proyectos, no a los sandboxes. Tiene tres cosas:

- [`README.md`](/software-factory/brain/java-angular/proyecto/README.md): la documentación para los
  proyectos. Qué tiene que tener un repositorio para usar la fábrica (el skill `do-proyecto`, su
  interfaz y quién puede cambiarlo) y la plantilla de issue. Es lo que se le da a quien prepara un
  proyecto; la wiki no lo repite.
- [`ISSUE_TEMPLATE/fabrica.yml`](/software-factory/brain/java-angular/proyecto/ISSUE_TEMPLATE/fabrica.yml):
  la plantilla de issue «Trabajo para la fábrica», que el proyecto copia a su
  `.github/ISSUE_TEMPLATE/`. Es **opcional**: es de GitHub, no de la fábrica, que solo lee la
  sección `Planes` del cuerpo del issue.
- [`do-proyecto/`](/software-factory/brain/java-angular/proyecto/do-proyecto/): el skill
  `do-proyecto` de ejemplo para un proyecto Java + Angular, `SKILL.md` y `proyecto.sh`, con las
  acciones `compilar`, `test [filtro]` y `verificar`. No es del Brain sino de cada proyecto, que lo
  tiene en su `.claude/skills/do-proyecto/`; los agentes no lo tocan nunca (`contrato.md`).

Reglas:

- **Todo `proyecto/` va embebido** (el `//go:embed all:brain` de
  [`brains.go`](/software-factory/brains.go) lo coge todo), pero **no se copia al sandbox, no lo mira
  la carga y no entra en el hash de la plantilla**: `WriteHomeTar` solo lleva `skills/` y `agents/`
  ([`hometar.go`](/software-factory/engine/internal/brain/hometar.go)), `Load` solo mira
  `brain.json`, `plantilla/Dockerfile` y los `SKILL.md` de `skills/`, y el hash de la plantilla
  solo cubre `plantilla/` (`Template` en
  [`brain.go`](/software-factory/engine/internal/brain/brain.go)). Así, cambiar el README, la
  plantilla de issue o el ejemplo no reconstruye la plantilla del sandbox.
- **El `do-proyecto` de ejemplo lo usa el banco de skills**, que lo pone en un commit encima de la
  `base` de un caso que no lo trae (ADR-141 de [ADR.md](ADR.md)), salvo si el caso lleva
  `sin_do_proyecto` (ADR-145).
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
sola. Con el Brain embebido no pasa (embed da 0444 a todo). Cambiar un skill no cambia el hash:
los skills van en el tar del home, no en la plantilla.
