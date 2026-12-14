---
description: Los skills de la fábrica que lleva el Brain y lo que hay que saber de cada uno. do-factory-comun (contrato y formatos) y do-factory-planes-desfasados, do-factory-siguiente-fase (entrada, salida estructurada, caso Humano, skills personales sobre los del proyecto, reconocer el merge), los skills de fase (entrada, do-software-factory-build, fallo_entorno, k-wiki, planes desfasados, Al terminar, la tensión del motivo en planeando), do-factory-fusionar, do-factory-dudas y do-factory-cerrar, y lo visto en las sesiones reales.
---

# Los skills de la fábrica del Brain

Los skills `do-factory-*` de
[`brain/java-angular/skills/`](/software-factory/brain/java-angular/skills/) los lanza la fábrica
en una VM de `agent-sandbox` nueva, sobre el worktree del issue, uno por tipo de agente. Aquí va lo
que no se ve leyéndolos: de dónde leen, qué devuelven, qué vigila el Engine de lo que hacen y lo que
se ha observado en las sesiones del banco de skills. La carga del Brain está en
[el Brain](/agents_wiki/software-factory/protocolos/brain/brain.md).

## Lo común de los skills de la fábrica

- **[`do-factory-comun`](/software-factory/brain/java-angular/skills/do-factory-comun/)** no lo
  lanza la fábrica: es lo que comparten los skills `do-factory-*`, que remiten a él.
  - `contrato.md`: cómo se lanza un skill (`/<skill> <ruta absoluta de entrada.json>`), los campos de
    la entrada, qué se lee al empezar, cómo se compila y se prueba, las reglas de git y qué ficheros
    puede cambiar cada tipo de agente, cómo se termina (commits y salida estructurada, sin push, sin
    comentar ni crear issues) y dónde están los esquemas de la salida
    (`esquemas/<tipo>.v1.json`, junto a la entrada, los mismos que el Engine pasa con
    `--json-schema`; no se copian ni se resumen).
  - `formatos.md`: la entrada, la carpeta del issue, los planes, `progreso.md`, `cambios-plan.md`,
    `dudas.md`, `notas.md`, los commits de la vuelta, los campos del informe y las rondas de Humano.
    **No describe nada que haga el Engine** (dónde se trabaja en el host, la telemetría, que está en
    [formato-telemetria.md](../telemetry/formato-telemetria.md), el bloque de «Cerrado», la publicación de los
    comentarios): lo poco que cuenta de la fábrica es para entender
    lo que el agente lee, y tiene que cuadrar con las plantillas de
    [`comment`](/software-factory/engine/internal/protocolos/comment/) y los textos de los commits de la
    fábrica (`[<Fase>] restos sin commit`, `[<Fase>] sin commits`). Si cambian, se cambia también
    `formatos.md`.
  - Los nombres de los campos de la entrada son los tags JSON de `agent.Input`
    ([`input.go`](/software-factory/engine/internal/protocolos/agent/input.go)): un campo nuevo en la entrada va
    también a la tabla de `contrato.md`.
- **La entrada es el argumento del skill** (`$ARGUMENTS`): un fichero de la carpeta de la sesión,
  montado en la VM de solo lectura, con los esquemas en la carpeta `esquemas/` de al lado. Ningún
  skill supone una ruta fija.
- **El agente no tiene token ni credenciales de GitHub**: todo lo del issue le llega en la entrada. La
  red de la VM no está restringida, así que los `SKILL.md` dicen expresamente que no intente leerlo
  por ella, aunque el repositorio sea público.
- **La carpeta de la wiki es el campo `wiki` de la entrada**, y `contrato.md` lo dice por encima de
  lo que diga `k-wiki`, que la busca en el `agents.config.json` del proyecto: un proyecto puede no
  tenerlo (prueba-bucle-ralph tiene `agents.config.js`), y la que vale es la de la configuración de la
  factoría.
- **[`do-factory-planes-desfasados`](/software-factory/brain/java-angular/skills/do-factory-planes-desfasados/)**
  dice qué planes de la carpeta de un issue están desfasados (su `revisado-contra` no es el último
  commit de su source) con `planes-desfasados.sh`, sin que el agente lea los planes. Se lanza desde
  la raíz del proyecto con la carpeta del issue y da una línea `al día` o `desfasado` por plan y al final
  `desfasados: N`; sale con 0 aunque haya desfasados y con 2 si falta la carpeta. Solo usa bash, git,
  awk y grep. Lo prueba el caso `planes-desfasados` del
  [tema del banco de skills](../../factory/banco-de-skills/TEMA.md), página «banco de skills», con la salida
  exacta.

## `do-factory-siguiente-fase`: el agente `decidir-fase`

[`do-factory-siguiente-fase`](/software-factory/brain/java-angular/skills/do-factory-siguiente-fase/SKILL.md)
decide la fase del issue al principio de cada vuelta, solo leyendo. Sus reglas de decisión son las
de la versión en bash; lo que cambia es de dónde lee y qué devuelve.

- **Todo lo del issue sale de la entrada**: `issue`, `comentarios` (solo los de la fábrica),
  `estado`, `fases`, `carpeta_issue`, `rama`, `rama_issue`, `wiki` y `planes`. El subagente refutador
  de «Antes de devolver Terminado» también lee el issue de la entrada.
- **Devuelve la salida estructurada** de
  [`decidir-fase.v1.json`](/software-factory/engine/internal/protocolos/agent/schemas/decidir-fase.v1.json):
  `{version, fase, motivo, dudas}`, con el `motivo` en una línea y una sola unidad de trabajo, que se
  le pasa tal cual al agente de la fase. No hay líneas `MOTIVO:` ni `FASE:`.
- **En el caso Humano** (reglas 1 y 4; con la 3 las dudas ya están escritas) escribe
  `<carpeta_issue>/dudas.md`, creando la carpeta si no existe, y hace un commit `[Humano] <motivo>`
  solo con ese fichero, **sin push**: lo sube la fábrica después de comprobar que el commit no toca
  nada más (`mayChange` de [`session.go`](/software-factory/engine/internal/factory/session.go) solo
  deja `<carpeta>/dudas.md` a `decidir-fase`). Con `Humano`, por cualquiera de las tres reglas,
  devuelve en `dudas` todas las abiertas de `dudas.md`, al menos una; sus opciones van sin «Otra» ni
  «(recomendada)», que en `dudas.md` sí van (ADR-07 de `protocolos/agent/ADR.md`).
- **Los skills de fase se leen de `~/.claude/skills/`**, y el `SKILL.md` lo dice expresamente:
  prueba-bucle-ralph, y cualquier proyecto que venga de la versión en bash, trae en su
  `.claude/skills/` los `do-factory-*` de bash con los mismos nombres. Lo mismo vale para el propio
  `/do-factory-siguiente-fase`: un skill personal gana a uno del proyecto
  con el mismo nombre, y **se ha visto en sesiones reales**: en las tres sesiones de `decidir-fase`,
  en las cuatro de fase y en las siete de `fusionar` y `respuestas-*` del banco se cargó el de `~/.claude/skills/` y ningún `do-factory-*` del
  proyecto. Lo vigila `checkSkills` en cada caso del banco (ver
  [tema del banco de skills](../../factory/banco-de-skills/TEMA.md), página «banco de skills»).
- **El merge de la rama de desarrollo**, después del cual toca Depurando, se reconoce por
  `Merge remote-tracking branch 'origin/<rama>' into issue_N_slug` (el que hace la fábrica con
  `git-manager update`, también cuando el conflicto lo ha resuelto `do-factory-fusionar`) o por un
  merge de la persona que trae `<rama>`. Es el mensaje por defecto de git: si `git-manager` pasa a
  poner otro, se cambia también el skill.
- Lo prueban los casos `decidir-*` del banco de skills, con Claude.

## Los skills de fase (`do-factory-fase-*`)

Los cuatro skills del agente `fase`
([`brain/java-angular/skills/`](/software-factory/brain/java-angular/skills/)
`do-factory-fase-planeando`, `-implementando`, `-creando-tests` y `-depurando`) trabajan como los de
la versión en bash: «Cuándo toca», qué unidad se elige y cómo se hace son los mismos. Lo que cambia
es de dónde leen, cómo compilan y prueban, cómo escriben la wiki y cómo terminan.

- **La entrada**: se lanzan con `/do-factory-fase-<slug> <ruta de entrada.json>` y, además de lo
  que lee todo agente, usan `fase`, `motivo` y `carpeta_issue`. El `motivo` es el de `decidir-fase`
  tal cual y pide **una sola unidad** de trabajo: se hace esa y se termina (`contrato.md`, «En los
  skills de fase»).
- **Compilan y prueban con `do-software-factory-build`**, siempre con
  `sh .claude/skills/do-software-factory-build/proyecto.sh <acción>`:
  - implementando compila (`compilar`) y puede lanzar los tests que ya existen, sin arreglarlos;
  - creando tests lanza `test <Clase>`; si el filtro del `do-software-factory-build` no puede filtrar esa clase
    (en el de ejemplo, una clase de tests del cliente: el filtro solo va a `-Dtest`, ADR-09 de
    [ADR.md](ADR.md)), lanza `test` sin filtro, que pasa todos, y el informe da lo que ha dado la
    clase y el total;
  - depurando lanza `compilar` y `test` sin filtro, y arregla el código o los tests, nunca
    `proyecto.sh`;
  - planeando no compila: `compila` y `tests` van `no_probado` y `no_ejecutados`, salvo que haya
    ejecutado algo.
- **`do-software-factory-build` no lo cambia ningún agente**: si una unidad pide cambiarlo (otra orden de compilar,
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
  [`fase.v1.json`](/software-factory/engine/internal/protocolos/agent/schemas/fase.v1.json) (`version`,
  `unidad`, `hecho`, `queda`, `compila`, `tests` y `ha_surgido`). Lo no ejecutado va como
  `no_probado` o `no_ejecutados`, con la orden y el resultado vacíos; los commits no van en la
  salida. No se comenta en el issue: el informe lo compone y lo publica la fábrica.
- Los prueban los casos `fase-*` del
  [tema del banco de skills](../../factory/banco-de-skills/TEMA.md), página «banco de skills», con Claude.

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
  fases) fue bien. Sin explicar.
- Creando tests puso una vez `compila` `si` con la orden de `test` y otra `no_probado`: las dos
  valen, porque la orden es de `proyecto.sh`.

## `do-factory-fusionar`, `do-factory-dudas` y `do-factory-cerrar`

Son los skills de los agentes `fusionar`, `respuestas-dudas` y `respuestas-cerrar`
([`brain/java-angular/skills/`](/software-factory/brain/java-angular/skills/)). Se lanzan como los
demás, con `/<skill> <ruta de entrada.json>`, no preguntan nada y terminan sin push y con una salida
estructurada (`fusionar.v1`, `respuestas-dudas.v1` y `respuestas-cerrar.v1`): no comentan,
no mueven el issue ni lo cierran, porque eso lo hace la fábrica con la salida. `dudas` y `cerrar` solo
tienen el modo respuestas: el modo interactivo de la versión en bash ya no existe. En el Brain no hay
`do-factory-conflictos`: la ronda `conflictos` no tiene agente.

### `fusionar`

- **El merge llega empezado y a medias** (`MERGE_HEAD`), en el worktree: lo deja así
  `git-manager update`. La intención del otro lado sale de `desarrollo.issues` de la entrada (el
  título y el cuerpo de los issues de los `feat(#M)` que trae), no de GitHub.
- **Solo edita ficheros**: ni `git add`, ni `git commit`, ni `git merge --abort`. Dice en su salida
  `resultado` `resuelto` o `cancelado`, y la fábrica cierra o cancela el merge (ADR-21 de
  `factory/bucle/ADR.md`). Para dejar un fichero como en un lado usa `git show <lado>:<fichero>`
  redirigido al fichero.
- **Todo lo que quede cambiado entra en el commit del merge**, también los ficheros nuevos que git no
  ignora: el skill borra sus temporales y, si no resuelve, deshace lo que haya tocado fuera de los
  ficheros del merge y solo deja `notas.md`.
- **«Si un lado ya contiene lo que hace el otro, queda ese lado»**: es la regla general para
  resolver, y se comprueba comparando lo que cambia cada lado, no por el nombre de los commits. Pasa
  cuando la rama de desarrollo trae, en un `feat(#M)`, el mismo cambio que el issue y algo más
  encima. Es lo que prueba `fusionar-conflicto` (ADR-09 de `factory/banco-de-skills/ADR.md`).
- **Cada fichero de `.claude/skills/do-software-factory-build/` queda igual que en HEAD o que en
  `MERGE_HEAD`**, también si git lo ha fusionado solo, sin conflicto; si no, no se resuelve. La
  fábrica lo vigila con `forbidden` sobre los ficheros que ha tocado la sesión (`MergeChanges` de
  `workspace`).
- **Compila con `proyecto.sh compilar`**; los tests no se arreglan aquí, los verá Depurando. Si falla
  el entorno, no se da por resuelto y el `motivo` dice qué falla.
- **`informe.ha_surgido` va `nada`, con el `detalle` vacío, y no se publica**: `MergeReport`
  ([`report.go`](/software-factory/engine/internal/protocolos/comment/report.go)) pone en su lugar
  `conflicto resuelto: <ficheros>` o `conflicto sin resolver: <ficheros>` con el motivo. Un fallo de
  entorno va en `motivo`, no en `ha_surgido`.
- El único commit `[Fusionando]` es el de la fábrica con las notas de un conflicto sin resolver.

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
  (revisión)`, que `do-factory-fase-planeando` acepta como el `(D-nn)` de `dudas` (ADR-10).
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
