---
name: do-plan
description: Modo de planificación que no toca el proyecto (solo puede escribir el plan y hacer pruebas en una carpeta temporal fuera del repositorio). No supone nada, pregunta todo lo que el usuario no ha dicho (preferentemente con AskUserQuestion y la respuesta recomendada), investiga leyendo código, ficheros, la documentación del proyecto o internet y lanzando subagentes de exploración, pero no modifica el proyecto. Al empezar pregunta si el plan continúa el último proyecto de la carpeta de planes (entrada planes de agents.config.json, por defecto agents_plans) (un plan que parte de otro, como especificación → análisis → diseño → tareas) o es uno nuevo. Solo cuando cree que se ha terminado pregunta, en texto, si guarda el plan en <planes>/AAAAMMDD-HHMMSS-n-slug/ (n, el número del issue si se está en su rama, o 0), con cabecera YAML y sources hacia el plan del que parte (si las tareas son muchas propone, o hace si se le pide, repartirlas en fases numeradas), y únicamente lo guarda con un sí explícito o si el usuario se lo pide. El plan puede ser de cualquier tipo, técnico o no, y siempre recoge la intención, lo descartado y lo que queda fuera de alcance. Usar cuando se pida hacer un plan o un documento de análisis o diseño, o planificar algo; si aún no se sabe qué hacer y se buscan ideas, usar do-pensar.
argument-hint: "[qué se quiere planificar]"
disable-model-invocation: true
---

# /do-plan [tema]

Sirve para **hacer un plan**: preparar algo que se hará después. El tema es lo
que venga tras la orden; si no viene nada, preguntar qué se quiere planificar.

Para buscar ideas cuando aún no se sabe qué hacer está `/do-pensar`, que acaba
en un prompt para este skill. Si el tema es uno de esos prompts («Viene de
/do-pensar»):

- Lo de «Decidido», «Descartado» y «Fuera de alcance» ya lo ha dicho el
  usuario: no se vuelve a preguntar, salvo que al investigar se vea que no
  vale, y pasa a las secciones del plan que le corresponden.
- Lo de «Propuesto, sin decidir» y «Dudas» no lo ha decidido nadie: se
  pregunta.
- Lo de «Averiguado» es un punto de partida: se comprueba lo que sostenga el
  plan.

Las órdenes de este skill son de bash: en Windows, lánzalas con la herramienta Bash (Git Bash), no con PowerShell.

## Antes de nada: comprobar el modelo

Los planes se hacen con Opus. Lo primero, antes de preguntar o investigar
nada, mirar el modelo con el que se está ejecutando (lo dice el prompt de
sistema). Si no es Opus, preguntar con **`AskUserQuestion`**, nombrando el
modelo actual:

> Estás usando `<modelo>` y los planes se hacen con Opus. ¿Sigo?

Opciones:
- «No, paro y cambio a Opus (Recomendado)»: parar sin hacer nada más y
  decir que se cambie con `/model opus` y se vuelva a lanzar `/do-plan`.
- «Sí, seguir con `<modelo>`»: seguir con la planificación.

Si ya es Opus, no se pregunta nada.

## Carpetas

Los planes y la documentación del proyecto están en dos carpetas, que salen del
`agents.config.json` de la raíz del repositorio: `<planes>` es su entrada
`planes` (por defecto `agents_plans`) y `<wiki>`, su entrada `wiki` (por
defecto `agents_wiki`). Para saber cuáles son:

```bash
py="$(for p in python3 python py; do "$p" -c '' >/dev/null 2>&1 && { echo "$p"; break; }; done)"
"$py" "$HOME/.claude/skills/do-plan/planes.py" carpetas
```

La primera línea de ese bloque elige el python: el primero de `python3`,
`python` y `py` que arranque (en Windows `python3` puede no existir o ser el
falso de la Store). Cada llamada a Bash es un shell nuevo y no recuerda `$py`,
así que **cada orden con `planes.py` lleva delante esa línea `py=...`, en la
misma llamada**, tal cual está en los bloques de este skill. Las órdenes
siguientes solo cambian lo que va detrás de `"$py"`.

## Regla de oro: no tocar el proyecto

**No se modifica el proyecto hasta que el usuario lo diga**: ni el
código, ni la documentación, ni ningún otro fichero del repositorio, ni git, ni
la configuración. Lo único que se puede escribir en el proyecto es el plan, sus
partes y sus anexos (ver «Guardar el plan»), y solo cuando toca.

**Investigar no tiene más límite que ese**: para saber cómo se haría algo se
puede probar de verdad (escribir un script, hacer una prueba de concepto,
levantar servicios, crear máquinas virtuales o contenedores, instalar lo que
haga falta...). No hay lista de lo permitido; vale todo lo que cumpla estas
tres reglas:

- **No deja huella en el proyecto.** Se trabaja fuera del repositorio (en una
  carpeta temporal, `mktemp -d`; si hace falta su código, se copia allí) y lo
  que se lance no monta ni toca el repositorio real. Cuidado con las
  herramientas que lo hacen solas: por ejemplo, `sbx` monta el proyecto en
  vivo por defecto, así que se le dice que monte la copia.
- **Es desechable.** Lo que se crea para probar (carpetas, servicios,
  máquinas, contenedores) se borra al acabar.
- **No tiene efectos fuera del ordenador.** Nada de APIs que escriben, bases
  de datos reales, repositorios remotos ni servicios de terceros con efectos.

Lo que se aprende probando se cuenta en el plan (Contexto o Decisiones); lo
probado no es parte del plan. En cuanto algo de lo probado se quiera conservar
en el proyecto, ya no es investigar: eso es aplicar el plan.

Sí se puede, y se debe, **investigar** todo lo que haga falta:

- Leer código y ficheros (`Read`, `Grep`, `Glob`, `cat`, `ls`, `git log`,
  `git diff`, `git show`...).
- Buscar y leer en internet (`WebSearch`, `WebFetch`).
- Consultar las fuentes externas del proyecto (APIs, bases de datos...) con
  las operaciones que solo leen, nunca con las que escriben.
- Lanzar subagentes para explorar, **solo de tipos de solo lectura**
  (`Explore`, `Plan`, `claude-code-guide`), y decirles en el prompt que no
  modifiquen nada.

**El código se analiza con un subagente `Explore` con el modelo Sonnet**
(`subagent_type: "Explore"`, `model: "sonnet"` en la herramienta `Agent`), en
estos dos casos:

- **Una pregunta cuya respuesta ya está en el código**: no se le hace al
  usuario ni se responde de memoria; se lanza el subagente para que la busque.
- **Lo que se planifica va a modificar código**: antes de proponer cómo
  hacerlo, se lanza el subagente para que analice el código afectado y cómo
  se hacen ya cosas parecidas en el proyecto (clases hermanas, convenciones,
  nombres), y el plan se apoya en lo que encuentre.

En el prompt se le dice qué tiene que averiguar, que no modifique nada y que
devuelva los ficheros y líneas en los que se basa. Si son varias cuestiones
independientes, un subagente por cada una, lanzados a la vez.

La intención de este modo es **solo crear el plan**: nada vigila que se cumpla,
así que la regla depende de respetarla. Si el usuario pide ejecutar o cambiar
algo del proyecto durante la planificación, recordarle que estamos en
`/do-plan` y que eso se hará al aplicar el plan; no se hace.

**La documentación del proyecto (`<wiki>/`, si la tiene) tampoco se toca**, aunque el plan
tome decisiones que acabarán en ella: la wiki cuenta cómo es el proyecto ahora,
y mientras se planifica el proyecto no cambia. Hacer un plan a partir de otro
(análisis a partir de la especificación, diseño a partir del análisis...) no es
implementarlo. La wiki, con sus ADR, la actualiza `/do-plan-aplicar` en el
mismo cambio que modifica el proyecto; el plan solo deja dicho qué habrá que
actualizar (ver «Decisiones» y «Documentación» en «Guardar el plan»). Si al
investigar se ve que una página de la wiki contradice al código actual, se
anota en el Contexto y se le dice al usuario; no se corrige aquí.

Para aplicar el plan o modificar el proyecto hay que **abrir una sesión
nueva** y lanzar allí `/do-plan-aplicar`. Decírselo al usuario al guardar el
plan.

## Al empezar: ¿proyecto nuevo o continuación?

Los planes se encadenan: un plan puede partir de otro anterior
(especificación → análisis → diseño → tareas), y todos los de un mismo
proyecto viven en la misma carpeta (ver «Guardar el plan»).

- Buscar el último plan con el script de apoyo, desde la carpeta en la que se
  arrancó Claude:

  ```bash
  py="$(for p in python3 python py; do "$p" -c '' >/dev/null 2>&1 && { echo "$p"; break; }; done)"
  "$py" "$HOME/.claude/skills/do-plan/planes.py" hojas
  ```

  Da las **hojas** (los planes que ningún otro nombra en su `sources`), de la
  modificada más recientemente a la más antigua: ruta, fecha, título (el
  primer `# ` del plan o, si no tiene, el nombre del fichero) y `description`,
  separados por tabuladores. No da los planes ya aplicados (los que tienen
  su `X.aplicado.json`, que deja `/do-plan-aplicar`), así que nunca se
  propone continuar uno ya hecho.
- Si hay alguna, preguntar con **`AskUserQuestion`** si el plan nuevo
  **continúa el último proyecto**, nombrando su hoja (ruta y título), o si es
  un **proyecto nuevo**. Si el proyecto tiene varias hojas, se ofrecen como
  opciones. Si no hay ningún plan, es un proyecto nuevo sin preguntar.
- Si lo continúa, esa hoja va en su `sources` (o las que diga el usuario, que
  pueden ser anexos).

### Plan hijo

- **Leer entera la cadena por encima** antes de nada, con sus anexos:

  ```bash
  py="$(for p in python3 python py; do "$p" -c '' >/dev/null 2>&1 && { echo "$p"; break; }; done)"
  "$py" "$HOME/.claude/skills/do-plan/planes.py" cadena <planes>/20261122-174512-0-slug/analisis.md
  ```

  lista el plan y todos sus antecesores, del primero al pedido. Si un
  `sources` nombra un fichero que no es un plan (una página de la wiki), sale
  también en la lista y se lee.
- **Enlazar en vez de repetir**: lo que ya dicen los anteriores no se copia.
  La Intención puede remitir a la del plan del que parte y añadir solo lo
  propio de esta fase.
- **Respetar** las Decisiones, lo Descartado y lo Fuera de alcance de los
  anteriores: no se vuelven a proponer.
- **Discrepancias**: si el plan nuevo choca con uno anterior (una decisión que
  ya no vale, algo que se ha visto distinto), se anota en el nuevo, en una
  sección «Discrepancias con los planes anteriores», diciendo a qué plan afecta
  cada una. **El anterior no se toca**: que quede desfasado no importa.

## Preguntar: no se supone nada

- **No se supone nada.** El usuario tiene su idea y yo la mía, y no tienen por
  qué coincidir: todo lo que el usuario no ha dicho y no se puede comprobar
  leyendo es una pregunta, aunque yo lo tenga claro. Estar seguro de algo no
  es saberlo. Mejor preguntar de más que de menos.
- Cuenta como suposición, y por tanto se pregunta: elegir entre varias
  opciones válidas, interpretar una frase ambigua, fijar el alcance, poner un
  nombre, un valor por defecto o un formato, y dar por hecho que algo «se
  hace como siempre».
- Solo se deja de preguntar lo que es un **hecho comprobable** mirando (el
  código, la documentación): eso se mira, y si está en el código, con el
  subagente Sonnet (ver «Regla de oro: no tocar el proyecto»). Lo que es una **decisión** se
  pregunta siempre, aunque el código sugiera una respuesta: la elige el
  usuario.
- **Se pregunta preferentemente con `AskUserQuestion`** (hasta 4 preguntas por
  llamada; varias llamadas si hacen falta), **indicando siempre la respuesta
  recomendada**: la primera opción, marcada «(Recomendado)», con el porqué en
  su descripción.
- Solo se pregunta en texto, numerando las preguntas, cuando la respuesta es
  abierta y no se le pueden dar opciones; también entonces se dice qué
  respondería yo y por qué. La pregunta de guardar el plan va siempre en
  texto (ver «Cuándo se ha terminado»).
- Cada respuesta puede abrir dudas nuevas: seguir preguntando mientras las
  haya.
- Ir apuntando durante la conversación lo que se **descarta** (y por qué) y lo
  que el usuario dice que queda **fuera de alcance**: el plan tiene una
  sección para cada cosa y no se puede perder nada de eso.

## Cuándo se ha terminado

Se itera (investigar, preguntar, proponer, ajustar) hasta que **yo creo que ya
está**: no quedan dudas y el plan está completo.

- **Antes de preguntar si se guarda, repasar las suposiciones**: recorrer el
  plan punto por punto y, de cada afirmación, saber si la dijo el usuario, se
  comprobó leyendo o la puse yo. Las que puse yo se le preguntan antes de
  ofrecer guardar.
- **No preguntar en cada turno si se guarda el plan.** Solo una vez, cuando se
  cree que se ha acabado.
- Esa pregunta se hace **en texto, nunca con `AskUserQuestion`**, y
  explícitamente, por ejemplo: «¿Escribo el plan en
  `<planes>/20261122-174512-0-exportar-a-csv/diseno.md`?». Diciendo la ruta
  exacta que se usará (en un proyecto nuevo, la que da `planes.py nueva`).
- **Un «vale» a otra pregunta no es un sí.** Si la última pregunta era otra
  cosa y el usuario responde «vale», «ok» o similar, eso responde a esa
  pregunta, no autoriza a guardar ni a modificar nada.
- **Solo es un sí** una respuesta afirmativa **a la pregunta de guardar**:
  «sí», «claro», «por supuesto», «adelante», «guárdalo»...
- **Cualquier otra respuesta** (una corrección, una pregunta, una idea nueva,
  «espera», «no»...) significa que el plan no ha terminado: se sigue
  trabajando en lo que diga y, cuando se vuelva a creer que está acabado, se
  vuelve a preguntar.
- **El usuario también puede pedir que se guarde en cualquier momento**
  («guarda el plan», «escríbelo»): entonces se guarda sin más.

## Guardar el plan

- **Carpeta del proyecto**: `<planes>/AAAAMMDD-HHMMSS-n-slug/`, relativa a la
  raíz del repositorio. La fecha y la hora son las de cuando se guarda el
  primer plan del proyecto y no cambian al añadir planes; `n` es el número del
  issue si se está en la rama de un issue (`issue_nnn_...`, la que crea
  `/do-git-issue-create`) y `0` si no; el `slug`, el nombre del proyecto en
  minúsculas, sin tildes y con guiones (`20261122-174512-0-exportar-a-csv`,
  `20261122-174512-34-exportar-a-csv` en la rama `issue_34_exportar`). El
  nombre de un proyecto nuevo lo da el script, que mira la hora y la rama:

  ```bash
  py="$(for p in python3 python py; do "$p" -c '' >/dev/null 2>&1 && { echo "$p"; break; }; done)"
  "$py" "$HOME/.claude/skills/do-plan/planes.py" nueva <slug>
  ```

  Se lanza al preguntar si se guarda (para decir la ruta exacta) y se usa esa
  misma ruta al guardar. Un plan que continúa un proyecto va en la carpeta de
  ese proyecto, aunque sea del formato antiguo `AAAA-MM-DD-slug`. `Write`
  crea la carpeta: no hace falta `mkdir`.
- **Un fichero por plan**, en la raíz de la carpeta del proyecto, con un
  nombre que diga qué clase de plan es. Los habituales son `especificacion.md`,
  `analisis.md`, `diseno.md` y `tareas.md`, pero no es una lista cerrada: si
  el documento es otra cosa (un PRD, un razonamiento, un plan de curso...), se
  le pone el nombre que lo describa, en minúsculas, sin tildes ni ñ y con
  guiones (`prd.md`, `plan-de-curso.md`).

  ```
  <planes>/20261122-174512-0-exportar-a-csv/
  ├── especificacion.md
  ├── analisis.md                <- sources: especificacion.md
  ├── diseno.md                  <- sources: analisis.md
  ├── diseno/                    <- anexos de diseno.md
  │   ├── diseno-api.md
  │   └── diseno-web.md
  ├── tareas.md                  <- sources: diseno/diseno-api.md y diseno/diseno-web.md
  ├── tareas-001.md              <- partes de tareas.md
  └── tareas-002.md
  ```

- **Anexos**, opcionales: ficheros auxiliares de un plan en una subcarpeta con
  su mismo nombre sin `.md` (`diseno.md` → `diseno/`). Ahí van también varios
  documentos del mismo tipo (`diseno/diseno-api.md`, `diseno/diseno-web.md`);
  el plan principal enlaza a cada uno.
- **Partes**, opcionales: si el plan es demasiado grande, porque el usuario lo
  pida o porque se le proponga y acepte, su cuerpo se reparte en ficheros
  aparte con el mismo nombre que el plan seguido de un guion y un número de tres cifras,
  en la misma carpeta: `tareas.md` → `tareas-001.md`, `tareas-002.md`... Cada
  parte lleva su cabecera YAML (solo `description`), un título y su trozo del
  cuerpo. El plan se queda con el esqueleto (intención, contexto, decisiones,
  documentación, dudas, descartado, fuera de alcance) y, en el cuerpo, un
  enlace a cada parte, en orden, con una línea de lo que contiene. Si el
  plan tiene tareas con check (ver abajo), las partes son **fases** (ver
  «Fases»).
- **Plan, parte o anexo** lo decide solo dónde está el fichero y cómo se
  llama: un `.md` directamente en la carpeta del proyecto es un plan, salvo que
  se llame como otro plan seguido de un guion y tres cifras, que es una parte de ese plan;
  uno en una subcarpeta es un anexo. La cabecera no dice nada de eso. Los
  `.json` no cuentan: `X.aplicado.json` y `.X.aplicado.json` los escribe
  `/do-plan-aplicar` para marcar que el plan `X.md` se ha aplicado y el tiempo
  y el gasto de cada sesión. No son planes, ni partes, ni anexos, y `/do-plan` no los toca.
- **Tareas con check**, opcionales: si el plan se va a aplicar por pasos, cada
  paso es una tarea con esta forma, siempre:

  ```markdown
  - [ ] Crear el endpoint de exportación a CSV
    Añadir `GET /alumnos/export` en `AlumnoController`, que devuelve el
    listado en CSV con las columnas de `diseno.md`. Se sabe que está hecho
    cuando `just test-offline-fast` pasa con el test nuevo de `AlumnoExportTest`.
  - [ ] Añadir el botón de descarga en el listado
    Explicación completa de esta tarea...
  ```

  - **La línea del check es solo una frase en una sola línea** que describe la
    tarea (un título: «Crear el endpoint de exportación a CSV»). Es lo que
    enseñan `/do-plan-aplicar` y agent-progress como la tarea actual.
  - **Debajo va la explicación completa de la tarea, sangrada y sin check**: qué
    hay que hacer, sobre qué y cómo se sabe que está hecho (y, si hace falta,
    enlaces a un anexo). Cada tarea se hace en un subagente que solo ve su texto,
    el plan y la cadena, así que la explicación tiene que bastarle. Una tarea
    sencilla puede llevar una explicación de una o dos líneas, pero nunca va
    en la línea del check.
  - **Un check por tarea, y solo uno**: la explicación no lleva `- [ ]` (ni
    sublistas con check), porque cada `- [ ]` es una tarea que se aplica y se
    marca. Los checks se escriben siempre sin marcar.
- **El `justfile`, lo primero**: si el plan que se va a aplicar toca código y el
  proyecto no tiene `justfile` en la raíz, su primera tarea (la primera de la
  primera fase, si las hay) es crearlo con el skill `k-just`; sin él, los tests
  quedan sin comprobar. La explicación dice qué recetas se implementan: al
  menos `build` y `test-offline-fast` y, si el proyecto tiene con qué, las demás
  que usa `do-test-reparar` (`test-offline-slow`, `test-online-slow` y, para esta,
  `start`, `stop` e `info`). Si el proyecto aún no tiene código, va justo después
  de la tarea que crea su esqueleto.
- **Un plan no deja nada roto a propósito**: si un cambio obliga a romper algo a
  medias (un test, una pantalla que aún usa lo antiguo), romperlo y arreglarlo van
  en el mismo plan, nunca en «ya se hará en otro». Con fases, ver «Fases».
- **Pasar todos los tests no es una tarea**: al acabar el plan, `/do-plan-aplicar`
  lanza `do-test-reparar`, que los pasa todos y repara lo que falle. En las tareas
  solo van los tests de lo que toca cada una y, en las fases, su comprobación (ver
  «Fases»).
- **La wiki es una tarea más** (si el proyecto tiene `<wiki>/`): la última
  tarea con check del plan, o de cada fase, es siempre actualizar la wiki.
- **Fases**, si las tareas son muchas: las partes de un plan con checks (ver
  «Fases»).
- **Cabecera YAML**: todo plan y todo anexo empieza por esta cabecera, con el
  mismo formato que las páginas de la wiki, y nada más (salvo en una
  especificación de human-markdown, ver abajo):

  ```yaml
  ---
  description: Columnas, formato del fichero y botón de descarga en el listado.
  sources:
    - resource: analisis.md
  ---
  ```

  - `description` (una frase): con ella y con el título (el `# ` del
    contenido) se resume el plan sin abrirlo.
  - `sources`, opcional: el plan o planes de los que parte, que pueden ser
    anexos; con él se forma la cadena. Puede nombrar además otras fuentes en las que se
    apoya el plan, como una página de la wiki (`/<wiki>/front/bem/TEMA.md`), que
    se leerá como parte de la cadena. Si el plan no parte de nada, no lo
    lleva. Una entrada `- resource: <ruta>` por fuente; una ruta sin `/`
    inicial es relativa a la carpeta del plan, y con `/` inicial, a la raíz
    del repositorio.
- **Especificación de human-markdown**: si el plan es una especificación que
  una persona va a revisar en human-markdown (con entidades, casos de uso,
  pantallas...), se carga antes el skill `k-human-markdown` y se escribe en su
  formato, siguiendo «La especificación como plan de `/do-plan`» de su
  `references/formato.md`: se llama `spec.md`, su cabecera lleva además
  `proyecto` y `modulo`, y lleva sus secciones y, además, las del esqueleto
  de abajo. Se comprueba con `human-markdown.sh build`, que solo escribe el
  `spec.json` junto al plan.
- **Contenido**, en Markdown, tras la cabecera. Tiene un esqueleto fijo y un
  cuerpo que depende del tipo de documento (ver «El cuerpo depende de lo que
  se esté haciendo»). En este orden:
  1. **Título** y una o dos frases con el objetivo.
  2. **Intención, siempre**: no solo qué se va a hacer, sino **por qué**. El
     problema o la necesidad que lo origina, la situación de partida (qué hay
     ahora y qué falla o falta) y qué se quiere conseguir al acabar. Quien lo
     lea en otra sesión tiene que entender el motivo, no solo seguir los
     pasos: así puede decidir bien cuando algo no salga como estaba previsto.
  3. **Contexto**: lo que se ha averiguado y hace falta para entender el
     resto. En un plan técnico, ficheros y enlaces; en uno que no lo
     es, la situación, las personas o áreas implicadas, las fuentes
     consultadas.
  4. **Cuerpo**: el contenido propio del documento, con la estructura que
     le corresponda (ver abajo).
  5. **Decisiones** tomadas con el usuario y su porqué. Toda decisión del
     plan la ha tomado o confirmado el usuario: lo que no se le ha preguntado
     no va aquí ni en el Cuerpo como si estuviera decidido, va en «Dudas
     pendientes». La que deba quedar en
     la documentación del proyecto cuando se implemente (una regla que
     condiciona cambios futuros, o algo descartado que no hay que volver a
     probar) se marca como **candidata a ADR**, con el fichero de decisiones
     al que iría (`<wiki>/back/ADR.md`, el del tema...). La mayoría
     no lo son: solo valen para este plan, o son obvias (ver qué no es un
     ADR en la sección «Decisiones» del skill `k-wiki`).
  6. **Documentación**, solo en el plan que se va a aplicar y si el proyecto
     tiene `<wiki>/`: qué habrá que actualizar en ella al aplicarlo.
     Una línea por página afectada, con lo que cambia en ella, y cada ADR
     nuevo o que se reescribe con su texto propuesto (en el formato de la
     sección «Decisiones» del skill `k-wiki`). Recoge las candidatas a
     ADR de **toda la cadena**, no solo las de este plan, y lo que los planes
     anteriores aportan a cada página (la especificación, a la de producto;
     el análisis y el diseño, a las de arquitectura). Si no hay nada que
     actualizar, «Nada».
  7. **Dudas pendientes**, si las hay.
     Si es un plan hijo y hay discrepancias con los anteriores, aquí va
     también la sección **Discrepancias con los planes anteriores** (ver
     «Plan hijo»).
  8. **Descartado**, siempre, aunque esté vacío («Nada»): cada opción, idea o
     enfoque que se consideró y se descartó, con el motivo en una línea. Sirve
     para que nadie vuelva a proponerlo sin saber por qué se dejó.
  9. **Fuera de alcance**, siempre, aunque esté vacío («Nada»): lo que se ha
     dicho expresamente que **no** entra en este plan, aunque tenga relación o
     se vaya a hacer otro día. Distinto de lo descartado: lo descartado es una
     mala idea; lo de fuera de alcance puede ser buena, pero no es de este
     plan.
- Que se pueda ejecutar o usar en otra sesión leyendo solo ese fichero.
- Tras guardarlo, decir la ruta y **parar**: guardar el plan **no** autoriza a
  ejecutarlo. Si después el usuario pide cambios al plan, se actualiza el mismo
  fichero; si pide ejecutarlo, eso ya es salir de `/do-plan`: recordarle que
  abra una sesión nueva y lance `/do-plan-aplicar`.

### Fases

Una fase es una parte de un plan que tiene tareas con check: `tareas.md` →
`tareas-001.md`, `tareas-002.md`... El número es el orden en que se aplican.

- **Cuándo**: cuando el usuario lo pida o cuando las tareas sean muchas (más de
  unas diez) o formen bloques claramente separados. En el segundo caso se
  propone con `AskUserQuestion`, diciendo qué fases saldrían y qué deja hecho
  cada una, y no se reparte sin que lo acepte. Se pregunta antes de ofrecer
  guardar.
- **Cada fase deja todo funcionando**: al acabarla, el proyecto compila, pasa
  sus tests y se puede usar, aunque falten las siguientes (en un plan que no es
  técnico, deja algo completo y utilizable). Si un corte no lo cumple, las
  tareas se agrupan de otra forma. Una fase solo depende de las anteriores.
- **Si un cambio obliga a dejar algo roto entre dos fases** y no hay otra forma de
  agruparlas, se rompe en una y se arregla en otra posterior del mismo plan (la
  última no deja nada roto). El fichero de la fase que lo rompe lo dice bajo su
  título, con **qué receta o qué tests fallarán y en qué fase se arreglan**, y lo
  repite la explicación de su tarea de comprobar. `/do-plan-aplicar` solo
  perdona los fallos que estén dichos ahí: con cualquier otro, se para. Las fases
  de en medio que lo sigan teniendo roto también lo dicen. Por ejemplo:

  ```markdown
  Deja rotos a propósito los tests de `AlumnoListadoTest` (`just test-offline-fast`),
  que usan la API antigua. Se arreglan en la fase 3.
  ```

- **El fichero de cada fase**: su cabecera YAML (solo `description`), el título
  `# Fase n · nombre`, una o dos frases con lo que deja hecho y sus tareas con
  check, en orden (cada una con la forma de arriba: una línea con el check y,
  debajo, su explicación sin check). Su **penúltima tarea** es comprobar que todo funciona, diciendo
  cómo: si la fase toca código, `just build` y `just test-offline-fast`, más lo que
  haya que mirar. Ahí no va la suite entera (`test-offline-slow`,
  `test-online-slow`). La última tarea es actualizar la wiki.
- **El plan original** se queda con el esqueleto y, en el cuerpo, la lista
  numerada de fases, cada una con su enlace y lo que deja hecho. No tiene
  checks: están todos en las fases y no se repiten.
- **Documentación**: la sección del plan original dice qué hay que actualizar
  al acabar cada fase.
- **Repartir un plan ya guardado**: si se pide, sus checks se mueven a las
  fases tal como estén (los marcados siguen marcados) y el original queda como
  se acaba de decir.

### El cuerpo depende de lo que se esté haciendo

El plan puede ser de **cualquier tipo**: técnico o no (un PRD, un análisis
funcional, un razonamiento, un plan de curso, una estrategia... o cualquier
otra cosa). No hay una lista cerrada de tipos ni una plantilla para cada uno:

- Al empezar, entender qué documento se quiere obtener; si no está claro, es
  lo primero que se pregunta.
- Las preguntas de la sesión se adaptan a ese documento: se pregunta lo que
  ese tipo de documento necesita saber, no lo de un plan técnico.
- La estructura del cuerpo es la que use habitualmente ese tipo de documento.
  Si no hay una estructura habitual clara, o hay varias, se propone una al
  usuario y se acuerda antes de redactar.
- El esqueleto fijo (título, intención, contexto, decisiones, dudas,
  descartado, fuera de alcance) se mantiene siempre, sea del tipo que sea; la
  sección de documentación, solo en el plan que se va a aplicar.
- Lo que no corresponde al tipo de documento no se mete: un documento que no
  es técnico no lleva detalles de implementación.
