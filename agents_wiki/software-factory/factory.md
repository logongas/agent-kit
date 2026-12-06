---
description: Qué hay que respetar al tocar el arranque (qué error es un clon roto, permisos del clon, la etiqueta de la plantilla solo por template(b), plantilla anterior y su carpeta temporal, tar de la plantilla borrados al principio, sandboxes borrados tras el arreglo, al arrancar lo del issue también espera salvo dos WARN, la limpieza del final con Prepare y HasCommit, cleanedBox), el bucle y la vuelta (infraestructura como lista cerrada, dos backoffs, el cerrojo del daemon suelto al esperar y al reiniciar, la etiqueta en el defer, abandon con el clon antes del Stop sin cerrojo, f.current vaciado al acabar, inLoop y los sandboxes fuera del bucle, cierres cortados que se saltan, espera entre vueltas, stopped por nilerr, afterCut tras fallos_max fallos con una caída al final, recordTurn único que escribe la línea final y después abre la ronda fallos con ERROR y nil si no puede y la marca de RemoteSHA, el tope entre findFolder y bringDevBranch), lo que la vuelta escribe en GitHub (todo comentario por publish después del push, deduplicación por texto normalizado con clockSkew menor que readDelay, todo movimiento por move, lo subido se toma del push y no de origin/issue-N, todo push a issue-N por pushIssue, Fetch tras un push desde el host, commits del más antiguo al más nuevo, commit vacío solo tras una sesión buena), el paso 8 (el merge en el host deja el clon en la rama de desarrollo, sin MERGE_HEAD si se mata en el hook, «resuelto» lo decide git después de land, turnCtx.blocks solo de land, los HEAD como valores, solo los ficheros y los commits propios de fusionar), Terminado y la red de seguridad (fetchOrigin antes y el SHA verificado en la marca de cerrar, el sandbox de la red borrado por un defer fuera de infra, Exists sin boxErr, la línea de la red solo de safetyNet), la vuelta de respuesta (BranchExists antes del Fetch y nunca un error del clon por «no existe», el fallo de varias carpetas de planes aplazado hasta leer la ronda y tolerado solo con una ronda fallos válida, con t.folder vacío, discard que lo admite y pushedClose que devuelve folderFail, HasCommit antes de IsAncestor, el título de Pendiente en Go, el sandbox solo con Pendiente y dropBox con error, sin compensar tras subir o publicar, toda ronda por openRound, roundURL puesto por respond y vaciado con el primer efecto en GitHub, checkConflict sin otro Fetch, casillas con Checked), el cierre y el descarte (el orden de efectos con Close lo último, todo lo de después del push repetible, otro intento solo con ErrRejected o errDevMoved y el clon limpio por joinCleanup, pushIssue frente a pushBranch, la rama de desarrollo dentro de issue-N tras el merge, quién borra el sandbox con Cerrar o Descartar, la fusión comparada por el squash y no por la rama de desarrollo, la que no cuadra acaba en bien, el corte mirado en resumeCut antes de todo y por debajo de las rondas fallos, closedLater antes de pushedClose), el tablero y la elección del issue (tarjeta sin columna, statusFor solo con columnas conocidas, ParseFilter) y las sesiones (todo error de f.boxes por boxErr dentro de infra, runInBox único que lanza Run, land único que escribe la línea de sesión, cómo se marca «sin esquema», qué devuelve land con error, el *failure de land gana a la cuota, motivo y resultado que no coinciden), lo medido en un recorrido real (coste y tiempos de un issue, la espera del bucle, el Ctrl+C y el arranque siguiente), y cómo son y se usan los fakes y los helpers de las pruebas de factory (fakeGitHub en memoria con las escrituras en orden y los errores inyectados por campos, el tablero borrado, fakeSandboxes sobre git real, newTestEnv y refusePushes, Run con synctest, sin costura en work y respond, agentes por tipo con byKind y la red con withNet, la cuenta del token sin permiso en el fake, las órdenes git apuntadas con gitArgs, los push en writes), qué contrato tienen que seguir, qué no simulan y cómo se coge su mutex, que no es reentrante, cómo se simula una respuesta perdida de git y una ref de seguimiento vieja (staleTracking), cómo se provoca un Merge del host que falla, cómo se provocan las carreras con un gancho antes de cada orden git del clon y una limpieza que falla con index.lock, cómo se provoca la parada (cancel desde el agente falso, desde hookGit o con una fifo en pre-merge-commit) y se montan los restos de una caída, cómo se prueba el orden de efectos del cierre y que no hay otro intento, y cómo se prueban los fallos y el tope (un Engine nuevo por vuelta, las vueltas de antes escritas en la telemetría, las casillas marcadas como en la web, una ronda fallos encima de un corte, dos carpetas de planes con twoFoldersRound y answerEnvWith).
---

# El arranque y el bucle de la fábrica (paquete factory)

Qué hace el paquete, sus ficheros y los escenarios que se prueban están en arquitectura §3.12, §4,
§6 y §13; el arranque, en especificación §6.1 y arquitectura §6 «Arranque»; las columnas, sus
colores y sus issue status, en especificación §5. Lo de cada función está en los comentarios del
código ([`startup.go`](/software-factory/engine/internal/factory/startup.go),
[`clone.go`](/software-factory/engine/internal/factory/clone.go),
[`board.go`](/software-factory/engine/internal/factory/board.go),
[`pick.go`](/software-factory/engine/internal/factory/pick.go),
[`loop.go`](/software-factory/engine/internal/factory/loop.go),
[`retry.go`](/software-factory/engine/internal/factory/retry.go),
[`turn.go`](/software-factory/engine/internal/factory/turn.go),
[`devbranch.go`](/software-factory/engine/internal/factory/devbranch.go),
[`session.go`](/software-factory/engine/internal/factory/session.go),
[`finish.go`](/software-factory/engine/internal/factory/finish.go),
[`respond.go`](/software-factory/engine/internal/factory/respond.go),
[`cleanup.go`](/software-factory/engine/internal/factory/cleanup.go),
[`fake_test.go`](/software-factory/engine/internal/factory/fake_test.go)…). Aquí va lo que no se
ve ahí.

## Reglas al tocar el arranque

- **Todo error de git sin clase al preparar el clon es un clon roto**, venga de la orden que venga,
  salvo el de `SwitchDev` (ADR-103 de [ADR.md](ADR.md)). Una orden nueva en ese paso que falle por
  algo del remoto tiene que dar `*git.RemoteError` o `git.ErrLimit`: si no, se vuelve a clonar sin
  motivo y la segunda vez es fatal.
- **El arreglo vacía `clon` por dentro y nunca la borra**: los sandboxes de la factoría tienen esa
  carpeta como workspace (arquitectura §6 «Arranque»).
- **Permisos del clon** (ADR-104): `clon` se crea con 0700 justo antes de clonar y no en
  `dirs.create`, y no se le hace `chmod` si ya existe. Un clon de antes con 0775 se corrige a mano
  (`chmod 700`) o borrándolo.
- **Tras el arreglo, `Start` borra los sandboxes de la factoría** con `Ours` y `Remove`, que, como
  `Stop`, no lanzan git: funcionan aunque su remoto `sandbox-<n>` ya no esté en el `.git/config`
  del clon nuevo (medido, ver [sandbox.md](sandbox.md#cómo-se-comporta-de-verdad-sbx-v0550)). Si una
  versión de sbx los hiciera fallar en ese caso, `Start` esperaría para siempre tras el arreglo.
- **La etiqueta de la plantilla sale solo de `template(b)`**
  ([`template.go`](/software-factory/engine/internal/factory/template.go)), que da el contexto de
  construcción del Brain `b` y `software-factory-<brain>:<hash>`. La usan `ensureTemplate` y el banco
  de skills ([compilar y probar](compilar-y-probar.md#banco-de-pruebas-de-los-skills-tag-skills)):
  la fórmula no se escribe en otro sitio, o el banco buscaría una plantilla que el Engine no
  construye.
- **La plantilla anterior es la misma etiqueta, vieja** (ADR-105): si cambia el hash y la
  construcción falla, el arranque espera.
- **La carpeta temporal de `BuildTemplate` es la carpeta de trabajo**, no `/tmp`: el tar de la
  imagen ocupa más de 3 GB y `/tmp` puede ser tmpfs.
- **Los tar de una construcción cortada se borran al principio de `Start`** (`removeTemplateTars`,
  ADR-137 de [ADR.md](ADR.md)), antes de `checkFatal` y de construir la plantilla, y no con la
  limpieza del final: con el disco lleno, la construcción esperaría para siempre antes de llegar a
  ella. El patrón es `sandbox.TemplateTar`, el mismo de `BuildTemplate`; no se copia en `factory`.
- **Al arrancar, un error que en la vuelta sería del issue espera**: no hay issue al que culpar, y
  solo paran `checkFatal` y el git local del clon al prepararlo (arquitectura §6 «Arranque», paso
  5). Por eso un paso nuevo de `Start` que hable con fuera va por `waitAtStart` y no por `infra` a
  secas: con `infra`, un `*github.PermanentError` saldría como `*failure` y pararía el Engine.
  Espera con el backoff de `infra` (1, 2, 5, 10 min), no cada `espera_min`. Hay dos excepciones, que
  solo dejan un WARN y siguen: un sandbox que la limpieza no puede devolver ni borrar con sbx vivo (ADR-135) y los
  tar de la plantilla que no se pueden borrar (ADR-137). Un error de git del clon en la limpieza (el
  `HasCommit` de abajo) no para: espera, como cualquier otro paso de `waitAtStart`.
- **La limpieza del arranque va al final de `Start`, después de `ensureTemplate`** (`cleanAtStart`):
  quita la etiqueta de todos los issues y deja los sandboxes de `Ours` sin nada de la vuelta
  cortada, sin subir nada (especificación §4.7, caso 4). El de un issue en el bucle (`inLoop`) con
  `origin/issue-N` se devuelve a ella con `Prepare(name, issue-N, refs/remotes/origin/issue-N)`,
  nunca con un `ResetTo` a secas, que no trae el commit que la persona haya subido con el Engine
  parado y esperaría para siempre (ADR-134). Si existe `origin/issue-N` lo dice `HasCommit` en el
  clon recién traído, que es de donde trae `Prepare`: no se pregunta a GitHub. Los demás (fuera del
  bucle, sin `issue-N` o de verificación) se borran, y los que `ParseName` no reconoce no se tocan.
  Cada intento de `waitAtStart` lee otra vez el tablero y los sandboxes.
- **Todo `Prepare` o `Remove` de la limpieza va por `cleanedBox`, dentro de la operación de
  `waitAtStart` o de `infra`** (ADR-135): con sbx vivo, el sandbox se queda como está con un WARN;
  con sbx caído, se espera. Fuera de la operación, la orden con sbx caído no se repetiría con el
  backoff de `infra`.

## Reglas al tocar el bucle y la vuelta

- **La infraestructura es una lista cerrada** (`classify`, arquitectura §7, clase 2): un error que
  se arregla repitiendo tiene que envolver uno de los de la lista. Si no, con el issue elegido es un
  `*failure` del issue, y antes de elegir sube a `Run`, que espera con su backoff. No se añade a la
  lista un error que solo sea «de fuera»: lo que no está en ella es del issue.
- **Hay dos backoffs y no se mezclan** (ADR-109 de [ADR.md](ADR.md)): el de `infra` es local a cada
  llamada; el campo `backoff` de `factory` es solo el de `Run` entre vueltas con error, y vuelve a 1
  tras una vuelta buena. `infra` no usa el campo.
- **El cerrojo compartido del daemon se suelta mientras se espera y antes de reiniciar el daemon**
  (ADR-110): la vuelta lo tiene de principio a fin y `pause` lo suelta. `flock` va por descripción
  de fichero abierta, así que el compartido propio bloquea el exclusivo propio: todo lo que coja el
  exclusivo del daemon suelta antes el compartido. El reinicio sin esperar es una vez por llamada a
  `infra`, también con `--run-once`. `abandon` corre cuando la vuelta ya lo ha soltado: si se le
  añade algo que use sbx, no cuenta con él.
- **La etiqueta la quita el `defer` de `labeled`** (ADR-108), registrado antes de `AddLabel`. `work`,
  `respond` y `abandon` no la quitan.
- **`abandon` va en el orden `cleanClone` → `Stop` del sandbox en curso → `cortada`** (ADR-136): los
  tres comparten los 2 minutos de `abandonLimit`, y con sbx colgado el `Stop` se los comería; con
  `errQuota`, `Run` sigue sin pasar por `Start` y el clon tiene que quedar limpio. El `Stop` va
  siempre que haya vuelta en curso (también con `errQuota` y `errWouldWait`), sin el cerrojo del
  daemon, fuera de `infra` y sin `boxErr`: un fallo es un WARN. Lo que se le añada a `abandon` no
  sube nada de un sandbox: lo que quede lo tira el `Prepare` de la vuelta siguiente o la limpieza
  del arranque.
- **Un segundo Ctrl-C no acorta la parada**: el `signal.NotifyContext` de `run`, en
  [`main.go`](/software-factory/engine/cmd/software-factory/main.go), sigue cogiendo SIGINT y SIGTERM
  hasta que `run` vuelve (su `stop` va en un `defer`), así que la segunda señal no hace nada. Solo un
  `kill -9` corta los 2 minutos de `abandonLimit`, y cuenta como caída: la vuelta a medias es un
  fallo del issue. El [README del Engine](/software-factory/README.md#parar) lo dice así.
- **`f.current` es la vuelta en curso y se vacía en cuanto acaba**: `turn` lo vacía cuando `labeled`
  acaba sin error, y `abandon` cuando acaba con error. Si una vuelta buena lo dejara puesto, una
  parada en la espera de `Run` o una vuelta siguiente que falla antes de elegir pararían el sandbox
  ocioso de la anterior. Una salida nueva de `turn` sin error tiene que vaciarlo.
- **La línea final de la vuelta la escribe solo `recordTurn`, desde `labeled`** (arquitectura §7 y
  decisión 36): `work` y `respond` solo devuelven cómo acaba la vuelta (nil, un `*failure`,
  `errQuota`…) y nunca llaman a `t.end`. Una salida nueva de `work` o `respond` devuelve su error;
  `abandon` sigue escribiendo `cortada` con la parada o `errWouldWait`.
- **Tras `fallos_max` fallos con el último una caída, `afterCut` da el fallo de la vuelta sin lanzar
  nada** (ADR-138): una vuelta cortada nunca llega a `recordTurn`, que es el único que abre la ronda
  `fallos`. Va en `labeled` después de `AddLabel` y antes de `work` y `respond`, así que también
  antes de `resumeCut` y del tope; solo salta si el último fallo tiene el motivo
  `telemetry.ReasonCut`, y su motivo (`reasonAfterCut`) es otro, para que la vuelta siguiente no
  vuelva a abrir la ronda. Si se cambia uno de los dos motivos, la ronda se abriría en cada vuelta.
- **`recordTurn` escribe primero la línea `fallo` y después abre la ronda `fallos`** (ADR-132): la
  cuenta sale de la telemetría, con la línea de esta vuelta. Un error del issue al abrirla se apunta
  como ERROR y la vuelta devuelve nil; solo suben la parada y `errWouldWait`, y con ellas `abandon`
  no escribe `cortada`, porque la línea final ya está. La marca de esa ronda sale de `RemoteSHA`
  (`issue-N` o, si la persona la ha borrado, la rama de desarrollo), nunca del clon.
- **El tope se mira en `work` entre `findFolder` y `bringDevBranch`**: después del `Fetch` del paso
  7, para que la marca lleve el `origin/issue-N` de ahora (también lo que la persona haya subido), y
  antes de traer la rama de desarrollo y de preparar el sandbox, que la vuelta que abre la ronda no
  necesita. Puede leer el SHA del clon porque entre ese `Fetch` y la ronda no se sube nada (a
  diferencia de la ronda `fallos`, ADR-132).
- **Cada vuelta borra, sin subir nada, los sandboxes de los issues fuera del bucle**
  (`removeOutOfLoop` en `choose`, después de `syncBoard` y antes de `closeCut`, con la misma lectura
  del tablero). «En el bucle» lo decide solo `inLoop`, también en el arranque: tarjeta no cerrada en
  Pendiente o en una fase; todo lo demás (sin tarjeta, sin columna, en una columna que ya no es fase,
  Humano, Respondido, Hecho) está fuera. Respondido puede estar fuera porque la vuelta de respuesta
  prepara su sandbox con `Prepare`. Los sandboxes de verificación no se miran: los borra la red
  siguiente de su rama o el arranque (ADR-122).
- **`closeCut` salta el issue con un `*failure`** y lo apunta como WARN (ADR-107); la
  infraestructura, `errWouldWait` y la parada siguen subiendo. Igual hace `cleanedBox` con un
  sandbox que no se deja borrar (ADR-135). Son las únicas excepciones a «antes de elegir, un error
  del issue espera como infraestructura».
- **Tras una vuelta trabajada, `Run` espera `readDelay`** (ADR-106). Cubre lo que lee la vuelta
  siguiente, no lo que se lee dentro de la misma vuelta justo después de escribir (ver
  [el retraso de las lecturas](github.md#retraso-de-las-lecturas-después-de-escribir)).
- **`Run` mira la parada con `stopped(ctx)`, no con `ctx.Err()`**: con la parada devuelve nil a
  propósito, y el linter `nilerr` lo marca si se ve tras `ctx.Err()`. No se pone `//nolint` (ver
  [compilar y probar](compilar-y-probar.md)).

## Reglas al tocar lo que la vuelta escribe en GitHub

- **Todo comentario pasa por `publish`** (ADR-116 de [ADR.md](ADR.md)), y siempre después del push
  de los commits que cita (especificación §7). Nunca `f.gh.Comment` suelto: repetirlo sin
  `published` duplicaría el comentario tras una respuesta perdida.
- **La deduplicación de `publish` compara el texto normalizado y usa el margen `clockSkew`**, que
  tiene que seguir siendo menor que `readDelay` (ADR-116): si no, un `### Fase` igual de la vuelta
  anterior contaría como ya publicado y se perdería.
- **Todo movimiento de la tarjeta del issue pasa por `move`** (ADR-115): solo él pide otra vez la
  tarjeta a `AddCard` si el tablero se ha rehecho durante la vuelta. Un `SetColumn` suelto con
  `t.item` esperaría para siempre con el proyecto borrado.
- **Lo subido a `issue-N` se toma de lo que devuelve el push, nunca de `origin/issue-N` del clon**
  (ADR-117): la marca de la ronda `dudas` usa el HEAD de los commits que da `land` (`head`), y el
  clon solo se lee después de un `Fetch`. Con la respuesta del push perdida, `origin/issue-N` del
  clon se queda viejo. La de `cerrar` lleva el SHA verificado por la red (ver
  [Terminado y la red de seguridad](#reglas-al-tocar-terminado-y-la-red-de-seguridad)).
- **Todo push a `issue-N` pasa por `pushIssue`**, el del sandbox (`land`) y el del host (también el
  merge en el host del cierre): va dentro de `infra`, mira `RemoteSHA` antes de cada intento y
  convierte el rechazo en el `*failure` «push rechazado» (que envuelve además `git.ErrRejected`, para
  que el cierre lo reconozca, ADR-128) o «push rechazado por GitHub: …», sin forzar ni reintentar.
  Un `f.repo.Push` suelto a `issue-N` tendría que repetir todo eso. Lo que añade `land` (devolver el
  sandbox a `before` si se rechaza) va aparte, en `push`.
- **El push de la rama de desarrollo del cierre va por `pushBranch`**, no por `pushIssue`: es el
  mismo push dentro de `infra`, pero deja el `git.ErrRejected` tal cual para que el cierre empiece
  otro intento. A `issue-N` nunca se sube con `pushBranch`: se perdería el `*failure` «push
  rechazado».
- **Tras un push a `issue-N` desde el host, `Fetch` antes de leer el clon o preparar el sandbox**
  (ADR-117): el paso 7 va en el orden `BranchExists` → `Push` (si falta) → `Fetch`, y el merge en el
  host hace `Fetch` tras su push. Sin él, con la respuesta perdida, el sandbox saldría del
  `origin/issue-N` de antes.
- **En un comentario, los commits van del más antiguo al más nuevo** (`commentCommits`), como `git
  log --reverse` en bash y como en los goldens de `comment`; `land` los da del más nuevo al más
  antiguo, así que nunca se pasan tal cual a una plantilla.
- **`CommitLeftovers` solo se llama con el estado de git comprobado** (especificación §4.7): con un
  estado inválido no se hace nada y lo da `land`. El commit vacío solo va tras una sesión de fase
  que ha ido bien (ADR-118).

## Reglas al tocar las sesiones (`runAgent` y `land`)

- **Todo error de `f.boxes` con el issue elegido pasa por `boxErr`, dentro de la operación que se
  pasa a `infra`** (ADR-112 de [ADR.md](ADR.md)): `f.infra(ctx, …, func(ctx) error { return
  f.boxErr(ctx, name, f.boxes.X(…)) })`. Fuera de `infra`, un sandbox borrado a mano se esperaría
  para siempre; sin `boxErr`, un `ErrUnavailable` sería infraestructura aunque sbx responda. Las
  únicas excepciones son el borrado del sandbox de la red de seguridad al acabar (ADR-122) y el
  `Stop` de `abandon` (ADR-136), cuyos errores solo se apuntan.
- **`runInBox` es el único que lanza una orden con `f.boxes.Run`**, para las sesiones y para la
  red: deja los ficheros de salida vacíos en cada intento de `infra` (lo escrito en un intento que
  sbx no pudo lanzar no es de la orden) y trata como bueno el límite pasado aunque no se haya
  podido parar el sandbox, porque repetir sería lanzar la orden entera otra vez. Un `Run` suelto
  tendría que repetir las dos cosas y `boxErr`.
- **`land` es el único que escribe la línea de la sesión** y decide su resultado (arquitectura
  decisión 30). `runAgent` solo la prepara en el `sessionOutcome`, y su campo `line` no se toca en
  ningún otro sitio. Si `runAgent` da error, la sesión no tiene línea.
- **Quien llama marca una salida «sin esquema»** (la que pasa el esquema pero no vale, ADR-42)
  poniendo `fail = &failure{reason: resultNoSchema}` y `result = nil` en el `sessionOutcome` antes
  de `land`. Es la única forma: `land` lo ve, escribe la línea con `sin esquema` y descarta los
  commits de `decidir-fase` y `respuestas-*` (ADR-114).
- **Qué devuelve `land` con error** (ADR-114): los commits de la sesión que ha subido, también con
  error (en `fusionar`, sin los que llegan con la rama de desarrollo, ADR-149). El
  error es un `*failure` de `land`, infraestructura, la parada o un error sin clase; el fallo o la
  cuota de la sesión no vuelven como error, así que quien llama mira `s.fail` y `s.quota` después
  de `land` aunque dé nil. Un push rechazado que tampoco puede devolver el sandbox a `before` da
  los dos errores juntos: el motivo se saca con `errors.As` y la clase, con `classify`.
- **Si `land` da un `*failure` en una sesión que además se ha quedado sin cuota, gana el
  `*failure`**: quien llama devuelve el error de `land` antes de mirar `s.err()`. Es así en todo el
  paquete; si se cambia, se cambia en todos los sitios que llaman a `land`.
- **El motivo de la vuelta y el resultado de la línea pueden no coincidir** (ADR-113): con rc 1 y
  JSON válido, el motivo es «rc 1» y la línea dice `success`; con la cuota, la línea dice
  `sin esquema`.

## Reglas al tocar el paso 8 (traer la rama de desarrollo)

- **El merge en el host deja el clon en la rama de desarrollo**: `SwitchDev` va en un `defer`
  registrado justo después de `Detach`, así que tira el merge también si el push se rechaza. Si
  `Merge` falla, se hace `MergeAbort` antes, y solo si hay `MERGE_HEAD` (sin él, `MergeAbort`
  falla; con él, `SwitchDev` falla). Si la vuelta se para mientras el push o el `Fetch` esperan en
  `infra`, el `SwitchDev` del `defer` no llega a lanzarse (el ctx está cancelado) y el clon se queda
  con HEAD separado: lo arregla `cleanClone`, en `abandon` o al arrancar. Si la parada mata `git
  merge` durante el hook `pre-merge-commit`, no queda `MERGE_HEAD` (ver
  [git.md](git.md#cómo-se-comporta-de-verdad-git)): `cleanClone` no llama a `MergeAbort` y lo
  deshacen `SwitchDev` y `ResetHard`. Una salida nueva del merge en el host no puede dejar el clon
  de otra forma que `cleanClone` no sepa arreglar.
- **«Resuelto» lo decide git en `mergeInBox`, después de `land`** (ADR-119), no la salida de
  `fusionar` ni `land`, aunque arquitectura §6 diga otra cosa.
- **`turnCtx.blocks` solo lo escribe `land`**, y solo al descartar un merge por `badMerge`
  (ADR-119). `turnCtx.devSHA` lo pone `mergeInBox` antes de la sesión; los dos son por vuelta.
- **Los HEAD de la vuelta viajan como valores, no en `turnCtx`** (ADR-119): `bringDevBranch`
  devuelve el HEAD del sandbox ya preparado (o `""`), como `decidePhase` devuelve `pushed`. Un HEAD
  guardado en `turnCtx` caduca en cuanto se sube algo.
- **En `fusionar`, `forbidden` y los bloques se miran solo en los ficheros que no están como en
  `devSHA`** (ADR-120): lo que llega tal cual de la rama de desarrollo, también lo de `do-proyecto`,
  no es de la sesión.
- **En `fusionar`, `bring` y `land` devuelven solo los commits de la sesión** (`sessionCommits` de
  [`session.go`](/software-factory/engine/internal/factory/session.go), ADR-149): `before..sha` sin
  los de `before..devSHA`, que llegan con el merge de la rama de desarrollo (los `feat(#M)` de otros
  issues y lo que haya entre ellos). Con eso, el `- **Commits**:` del informe de Fusionando y las
  líneas «commits subidos» y «commits de la sesión descartados» del log solo cuentan lo propio: el
  merge, el commit de `notas.md` y los restos. Con los demás agentes, la lista es `before..sha` tal
  cual.
  - **El primero de la lista es el tip** (`sha`), así que `head(commits, before)` de
    `mergeInBox` vale: `sha` desciende de `before`, así que si fuera alcanzable desde `devSHA`,
    `before` también lo sería, traer la rama de desarrollo no habría dado conflicto y `fusionar` no
    se habría lanzado.
  - **La lista no decide qué se sube ni qué se descarta**: `hasCommits` es `sha != before`, y el
    push, `discardCommits` y `landFailure` no la miran.
  - Lo comprueba `TestBringDevBranchResolvedByFusionar`
    ([`devbranch_test.go`](/software-factory/engine/internal/factory/devbranch_test.go)): el informe
    acaba en la línea entera `- **Commits**: <merge> Merge commit '<dev>' into issue-1`, sin el
    commit que llega de desarrollo.

## Reglas al tocar Terminado y la red de seguridad

- **Antes de la red sobre `issue-N` va `fetchOrigin`, y se verifica la ref `origin/issue-N` leída
  justo después, sin otro `Fetch` en medio** (ADR-123): la Verificación y la marca de `cerrar`
  llevan ese SHA, y los commits y el diff de la ronda salen de él, no de `origin/issue-N` releído
  ni del HEAD de `land`. La red sobre la rama de desarrollo con el squash local va sobre
  `refs/heads/<rama>` y no necesita `Fetch`.
- **El sandbox de la red lo borra el `defer` de `safetyNet`, fuera de `infra` y sin `boxErr`**
  (ADR-122), registrado antes de prepararlo: así también se borra el de un `Prepare` fallido o
  repetido. Es una excepción a ADR-112, como el `Stop` de `abandon` (ADR-136). Si falla queda un WARN y el sandbox se queda hasta la
  siguiente red de esa rama, que lo ve con `Exists` y lo borra antes de preparar; la limpieza de
  cada vuelta no lo mira. Ese `Remove` puede correr sin el cerrojo compartido del daemon si `pause`
  ya lo había soltado (ADR-110): no se le añade nada que cuente con él.
- **Al preparar la red, el error de `Exists` va tal cual, sin `boxErr`**: es la misma pregunta que
  haría `boxErr`, y si falla, sbx no responde (infraestructura).
- **La línea de telemetría de la red la escribe solo `safetyNet`**, no `land`, y si falla `Append`
  queda un WARN, como la de una sesión. Su fase y su duración siguen a bash (ver
  [telemetry.md](telemetry.md)).

## Reglas al tocar la vuelta de respuesta

- **El orden de `respond`** es `BranchExists(issue-N)` dentro de `infra` → `fetchOrigin` → la
  carpeta, solo si existe `issue-N` → `readRound` → el cierre o descarte cortado → `roundProblem`
  (ADR-124 de [ADR.md](ADR.md)). Si `issue-N` existe lo dice GitHub: **nunca se toma un error del
  clon por «la rama no existe»**. Un error del clon es un fallo o infraestructura, nunca una
  «Respuesta no recogida».
- **La carpeta se calcula en su sitio, pero su fallo de «varias carpetas de planes» se aplaza hasta
  leer la ronda** (ADR-155): `respond` guarda ese `*failure` y solo lo tolera si la última ronda es
  `fallos` y vale; con cualquier otra (`dudas`, `cerrar`, `conflictos` o una inválida) lo devuelve
  como antes, sin lanzar nada. Un error de la carpeta que no sea ese `*failure` falla enseguida.
  Tolerado, `t.folder` queda `""` y `t.folderFail` guarda el fallo:
  - `discard` lo admite (`ClosedBlock` acepta `""`), y «Reintentar» y «Falta algo en tu respuesta»
    no usan la carpeta;
  - `pushedClose` devuelve `t.folderFail` si hay un `feat(#N)` posterior a la ronda `cerrar`: sin
    carpeta no sabe qué copia de la telemetría ignorar, y «Reintentar» podría llevar a Pendiente un
    issue ya fusionado;
  - no se extiende a `conflictos`: su salida ya existe por `fallos`.
- **`HasCommit` antes de `IsAncestor`** con el SHA de una marca, y `descends` solo donde lo usa
  `roundProblem` (ADR-125): con un SHA que el clon no tiene, `IsAncestor` da error y no false (ver
  [git.md](git.md#cómo-se-comporta-de-verdad-git)), y la ronda acabaría en `fallos` en vez de no
  recogerse. Vale también para los `IsAncestor` sobre `m.SHA` y `m.DevSHA` de `conflictos`.
- **El título de un `Pendiente` lo comprueba Go, no el esquema** (ADR-42): `checkAnswer` compone
  `AnswerApplied(comentario, nil)` y mira `KeepsRound` y `Closing` sobre esos bytes, antes de `land`.
  Lo marca como cualquier «sin esquema» (ver [las sesiones](#reglas-al-tocar-las-sesiones-runagent-y-land)).
  Si se toca `AnswerApplied`, tiene que seguir dando el mismo título con commits y sin ellos.
- **El sandbox de la vuelta de respuesta solo se queda con `Pendiente`**. Con `Humano` o `Cerrar`
  se borra siempre, también si fallan el comentario o el movimiento (especificación §8.8). Sin
  error, con `Humano` lo borra `answer`; con `Cerrar` y con el descarte, no: lo borra cada salida del
  cierre o del descarte en su sitio del orden (ADR-127, ver
  [el cierre y el descarte](#reglas-al-tocar-el-cierre-y-el-descarte)).
- **Con error, el sandbox lo borra solo `dropBox`**:
  - pasa el error por `asFailure` antes de unirlo con el del borrado; si no, un `*failure` de
    `removeBox` taparía el motivo de la vuelta;
  - no borra con la parada ni con `errWouldWait`: la vuelta queda cortada y la siguiente prepara
    el sandbox otra vez;
  - si falla `prepareBox` no se llama, como en `work`: `Prepare` ya borra lo que ha creado
    (ADR-91).

  Una salida nueva con error después de preparar el sandbox pasa por `dropBox`.
- **Tras subir o publicar, un error no se compensa** (ADR-126): no se publica ni se mueve nada
  más, y la vuelta siguiente da «Respuesta no recogida».
- **Toda ronda que abre la vuelta va por `openRound`**: publicar, Humano y borrar el sandbox, en
  ese orden (especificación §6.6, §8.8). También la del tope, las del cierre (`conflictos` al cerrar
  y la variante de `fallos`) y la ronda `fallos` por `fallos_max`, que `recordTurn` abre después de
  la línea final (ADR-132).
- **`t.roundURL` lo pone `respond` y lo vacía el primer efecto de la respuesta en GitHub**
  (ADR-133): con él, la ronda `fallos` dice «Tus respuestas a <URL> no se han aplicado». Todo
  comentario que aplica una respuesta va por `publishAnswer`, no por `publish`; un efecto nuevo que
  no sea un comentario (un push, la fusión) vacía el campo él mismo justo después. Traer la rama de
  desarrollo a `issue-N` al cerrar no lo vacía. Se pone después de `resumeCut` y `roundProblem`: un
  corte o una «Respuesta no recogida» no aplican ninguna respuesta.
- **`checkConflict` no repite el `Fetch`**: el paso 1 de especificación §6.7 es el de `respond`
  (ADR-124), y comprueba el `r.head` que ya ha validado `roundProblem`. Con la rama reescrita (no
  parte de `m.SHA`) no busca bloques: no hay desde dónde, y se buscan cuando la persona responda
  otra vez. Si `m.DevSHA` está dentro, los bloques no se buscan en los ficheros que están como en él
  (ADR-120).
- **Las casillas de `fallos` y `conflictos` se leen con `comment.Checked`**, que no cuenta las de los
  bloques de código ni las de detrás de una valla sin cerrar (ver [comment.md](comment.md)): la ronda
  `fallos` lleva dentro lo último de la salida del agente.

## Reglas al tocar el cierre y el descarte

- **El orden de efectos es el de especificación §6.5**, y en el código queda así: borrar el
  sandbox de la red (el `defer` de `safetyNet`) → push de la rama de desarrollo → «Cerrado» →
  borrar `issue-N` → borrar el sandbox del issue → Hecho → `Close`. **`Close` es lo último**: lo hace
  `closeOut`, también para el descarte, y después solo va la etiqueta que quita el `defer` de
  `labeled` (ADR-108). Un efecto nuevo va antes de `Close`; si fuera después, una caída lo perdería,
  porque un issue cerrado ya no se recoge como cierre cortado. `TestCloseIssue` fija el orden
  comparando `writes` entera.
- **Todo lo que va después del push se puede repetir** (especificación §6.5): la vuelta siguiente
  vuelve a llamar a `finishClose` o a `closeOut` sobre lo que haya quedado a medias. «Cerrado» no se
  publica otra vez (`finishClose` con la fusión vacía, ADR-129), `issue-N` se lee con `RemoteSHA` y
  una rama ya borrada no se toca. Un paso nuevo ahí tiene que poder repetirse tras una caída a
  medias.
- **Solo se empieza otro intento con `closeRaced`** (`git.ErrRejected` o `errDevMoved`) **y con el
  clon ya limpio** (ADR-128): la rama de desarrollo local igual que `origin/<rama>` y sin HEAD
  separado. Por eso:
  - toda salida con error antes del push deshace el squash, y la limpieza se une al error con
    `joinCleanup`, nunca con `errors.Join`, que dejaría `ErrRejected` en la cadena con el clon a
    medio deshacer. El `defer SwitchDev` de `mergeOnHost` también usa `joinCleanup`;
  - un error nuevo dentro del intento solo envuelve `ErrRejected` o `errDevMoved` si es alguien que
    ha subido antes y el clon vuelve limpio: si no, empezaría otro intento;
  - `closeRaced` solo se usa en el cierre. `land` y el paso 8 no reintentan un push rechazado
    aunque el error de `pushIssue` envuelva `ErrRejected`.
- **Tras el merge en el host del cierre, `origin/<rama>` tiene que estar dentro de `origin/issue-N`**
  (ADR-128): el `Fetch` de después del push (ADR-117) puede traer commits de otro a la rama de
  desarrollo, y el squash los llevaría sin que `issue-N` los tenga. No se quita esa comprobación ni
  el `Fetch`.
- **Quién borra el sandbox del issue con Cerrar o Descartar** (ADR-127): `closeOut` (cierre,
  descarte y sus cortes), `closeNetFailed` (la red del cierre que falla, después de mover a
  Pendiente) y `openRound` (`conflictos` al cerrar y la fusión que no cuadra); con error,
  `dropBox`. `answer` no lo borra en esos casos. Una salida nueva sin error de `closeIssue` o
  `discard` lo borra ella misma, antes de `Close`.
- **La fusión subida se compara con `issue-N` por el squash, no por la rama de desarrollo**, en
  `checkClose` y en `pushedClose` (ADR-129, ADR-130): otro puede subir a la rama de desarrollo
  justo después del push o mientras la persona responde. Si se toca uno de los dos criterios, se
  toca el otro: una fusión que `checkClose` da por mala y `pushedClose` por buena abre una ronda
  `fallos` cuya respuesta no sirve de nada.
- **La fusión subida que no cuadra devuelve nil** después de abrir la ronda `fallos` (ADR-130): la
  vuelta acaba en `bien` y pone a cero la cuenta de fallos. No se convierte en `*failure`: con
  `fallos_max` fallos de antes, `recordTurn` abriría otra ronda `fallos` encima. Tampoco se deshace
  nada: la fusión ya está en GitHub.
- **El cierre o descarte cortado se mira en `resumeCut`, antes que nada más de la vuelta de
  respuesta** (justo después de `readRound`, sin agente ni respuestas), y sobre `round.cut`, no
  sobre la última ronda: las rondas `fallos` no lo tapan (ADR-131). Por eso:
  - toda vuelta de respuesta pasa por `resumeCut` antes de poder acabar en `bien`: una salida nueva
    que acabe en `bien` antes de él taparía el corte para siempre, porque `closedLater` la tomaría
    por el final de ese cierre;
  - `closedLater` va antes de `closeOut` y de `pushedClose`: el `feat(#N)` de un cierre terminado de
    un issue reabierto también es posterior a su ronda `cerrar`;
  - tras «Cerrado», `finishClose` no vuelve a publicarlo, y el SHA comprobado de `issue-N` sale de
    `pushedClose`, que se mira desde la ronda `cerrar` de debajo de las `fallos`; si no cuadra,
    `issue-N` se conserva (ADR-129).

  Solo cuenta lo que es posterior a la ronda: `scanRounds` empieza de cero en cada marca que no
  salta, y `pushedClose` busca los `feat(#N)` en `Log(<SHA de la ronda>..origin/<rama>)`, con
  `HasCommit` antes (ADR-125). Sin `issue-N` no hay fusión que comprobar ni rama que borrar. Un
  cierre cortado ya en Hecho no llega aquí: lo cierra `closeCut` (ADR-107). Lo que no se ve (una
  vuelta normal sobre un corte, los casos que `closedLater` no distingue) está en las consecuencias
  de ADR-131.
- **La comprobación de después del push hace `Fetch` antes de leer el clon** (ADR-117); la red de
  antes del push no lo necesita (ver
  [Terminado y la red de seguridad](#reglas-al-tocar-terminado-y-la-red-de-seguridad)).

## Reglas al tocar el tablero y la elección

- **Una tarjeta sin columna se trata en `syncBoard` como un issue sin tarjeta, salvo el
  `AddCard`**: `SetColumn(Backlog)` y después su issue status Backlog (ADR-98 de
  [ADR.md](ADR.md)). En la vuelta en que se ve, `pick` la salta y la apunta en `skip`, porque lee
  las mismas tarjetas.
- **`statusFor` solo recibe columnas de `columns`**: toda columna que no es de la fábrica la toma
  por una fase y da «In progress» (ADR-100). Quien la llame con una columna leída del tablero la
  filtra antes, con `isPhase` (`brain.IsPhase`) o dejando que `pick` la descarte.
- **`ParseFilter` solo toma por issue un número positivo**; lo demás es una cuenta (ADR-99).

## Medido en un recorrido real contra GitHub, sbx y Claude

Hechos de un recorrido a mano con la factoría de prueba (prueba-bucle-ralph, una cuenta personal,
sin `git_autor` ni `persona` distinta del token), con el Engine en bucle y sin `--run-once`. No son
reglas.

- **Un issue pequeño llevado de Pendiente a cerrado** (Planeando, Implementando, Creando tests y
  Depurando, Terminado, ronda `cerrar` y cierre; sin ronda `dudas`): 3,63 $ (estimado a precio de
  lista: 2,53 $ de opus y 1,10 $ de sonnet), 7 min 37 s de sesiones, 12 sesiones (10 de agente y 2
  de la red de seguridad), 6 vueltas y 55 turnos, el bloque de «Cerrado». De reloj pasaron unos
  16 min 26 s, de los que unos 5 min son la espera del Engine tras «Respondido»: con el Engine en
  bucle y sin issues, `Run` espera `espera_min` (5 por defecto, «no hay issues espera=5m0s» en el
  log) antes de ver la respuesta.
- **El cierre** dejó un solo commit nuevo en la rama de desarrollo, `feat(#N): <título>` con la
  `telemetria.jsonl` del issue, encima de un commit que la persona había metido en esa rama antes
  (el Engine lo trajo a `issue-N` con «rama de desarrollo fusionada en el host»). El autor del
  squash fue la cuenta del token, porque esa factoría no tenía `git_autor`; con `git_autor` no se
  ha probado.
- **Ctrl+C (SIGINT) a mitad de una sesión de Planeando**: el Engine sale con 0 en unos 2 s (SIGTERM
  en el bucle, en 1 s), sin ningún `sbx` hijo vivo; `origin/issue-N` no se mueve, la línea final de
  la vuelta es `cortada` y el issue queda sin etiqueta. La sesión cortada deja su `.json` vacío y
  un `.err` con «Error: context canceled», y no escribe línea de sesión en la telemetría (solo la
  `cortada` de la vuelta). Al arrancar otra vez, la limpieza del arranque lo dice en el log
  («sandbox limpio sin subir nada», «devolverlo a refs/remotes/origin/issue-N»), el sandbox vuelve
  a `origin/issue-N` y la fábrica repite la vuelta, que acaba `bien`.
- **El issue status** no se miró a mano en cada fase: en vivo solo se vieron *Todo* (Pendiente),
  *In progress* tras Respondido y *In review* en Humano; el de las fases lo cubre `TestStatusFor`.

## Los fakes

Están en [`fake_test.go`](/software-factory/engine/internal/factory/fake_test.go), así que solo
los ven las pruebas del paquete. Son los dos únicos fakes de la arquitectura: git, `proc` y lo
demás se prueban reales.

### `fakeGitHub`

- **En memoria**: `issues[n-1]` es el issue n. Las ramas no están en el fake: son las del bare
  `origin` del entorno, y `BranchExists` las mira con git real.
- **Se prepara** con los helpers (`addIssue`, `putCard`) o con sus campos (`perms`, `account`,
  `labels`, `editors`, `ambiguous`, `boardGone`). `putCard` es la persona moviendo la tarjeta en la
  web: no cuenta como escritura del Engine.
- **`calls` y `writes`**: `calls` apunta, en orden y con sus argumentos, cada llamada que llega a
  GitHub; `writes`, solo las escrituras del Engine en los issues y sus tarjetas, una línea corta
  por escritura. Para comprobar el orden de los efectos se compara `writes` entera. Una escritura
  que no cambia nada no se apunta, como en GitHub: `RemoveLabel` sin la etiqueta, `SetIssueStatus`
  con el mismo status o a un issue cerrado. Un comentario se apunta por su título, sin las marcas
  (`### Fase: …`).
- **Errores inyectados por campos** (ADR-101): `errs[método]` es una cola; cada llamada a ese
  método saca la primera entrada.
  - `injected{err: e}`: la llamada falla sin hacer nada.
  - `injected{err: e, lost: true}`: la escritura se hace (y se apunta en `writes`) y la llamada
    devuelve `e`. Es la respuesta perdida: GitHub lo ha hecho y el Engine no lo sabe. En una
    lectura, `lost` no cambia nada.
  - La clave es el nombre del método como texto: con una errata el error no sale nunca. Por eso
    una prueba que inyecta comprueba al final que la cola se ha gastado.
  - Un error inyectado solo se gasta si la llamada llega a GitHub: `SetColumn` con una columna que
    no está en `b.Options` falla antes, sin apuntarse en `calls` ni sacar nada de la cola.
- **Los errores del tablero salen sin envolver**: el cliente real envuelve el
  `*github.BoardGoneError` con contexto («leer las tarjetas del tablero N: …») y el fake no. Se
  reconocen con `errors.As`, nunca comparando el texto del error ni la línea del log.

### El tablero borrado

- `boardGone = true` es la persona borrando el proyecto con el Engine en marcha (especificación
  §6.9): `Cards`, `AddCard` y `SetColumn` dan `*github.BoardGoneError` hasta el siguiente
  `EnsureBoard`.
- Ese `EnsureBoard` crea un proyecto nuevo (ADR-102): el número siguiente, ids nuevos de proyecto,
  campo y opciones, y ninguna tarjeta. Los items son `PVTI_<proyecto>_<issue>`, así que un item o
  un `Board` de antes dan también `*github.BoardGoneError`.
- Una prueba que rehace el tablero tiene que usar el `Board` que devuelve `EnsureBoard` y contar con
  que las tarjetas hay que volver a añadirlas.
- No se modela un campo Status borrado y vuelto a crear dentro del mismo proyecto.
- Con `ambiguous`, `EnsureBoard` da `github.ErrAmbiguousBoard`.

### `fakeSandboxes`

- **Cada sandbox es git real**: una carpeta con `clon`, un clon del clon del Engine (que hace de
  `/run/sandbox/source`), y `home`, donde `Copy` extrae su tar. Mientras está en marcha, `clon` es
  el remoto `sandbox-<nombre>` del clon del Engine, así que `git.FetchSandbox` es el real.
- **En marcha o parado, como sbx**: lo arranca cualquier orden que se lanza dentro (`Prepare`,
  `Copy`, `Run`, los métodos de git y `Wake`), y lo paran `Stop`, `RestartDaemon` y un `Run` que
  acaba con `TimedOut`. Parado, su remoto no está en el clon del Engine, y `Stop` y `Remove` no
  fallan si el remoto ya no está, como sbx real (ver [sandbox.md](sandbox.md)).
- **El «agente» es el campo `agent`** (`agentFunc`). Recibe el clon, donde hace sus commits
  (`agentCommit`), y `home`, donde lee lo que ha copiado `Copy` (`entrada.json`, los esquemas).
  Escribe la salida de claude con `claudeOutput` y devuelve el `sandbox.Exit`. Corre sin el mutex
  cogido: puede mirar el fake mientras tanto. Un rebase a medias u otra rama sacada los deja él con
  git en el clon.
- **Antes de preparar un sandbox nuevo hace falta `SetTemplate`**, como en el real.
- **Los nombres salen de `sandbox.IssueName` o `sandbox.VerifyName` con
  `sandbox.Prefix(cfg.Repo)`**: `Prepare` rehúsa cualquier otro. Es una salvaguarda del fake, no
  del contrato: el `Prepare` real no mira el nombre.
- **Errores**: `errs[método]` es una cola de `error`, sin `lost`. `removeByHand` es la persona con
  `sbx rm`: desde entonces sus órdenes dan `sandbox.ErrUnavailable` y `Exists` da false. `daemon` es
  la cola de lo que da `DaemonNeedsRestart`.

### `newTestEnv` y `refusePushes`

- **`newTestEnv`** monta en `t.TempDir()`:
  - `origin`, un bare que hace de GitHub para git, con `main` y `develop`;
  - `work`, el clon de la persona: lo que la persona sube se hace con un commit en `work` y un push;
  - el clon del Engine, hecho con `git.Clone`;
  - la configuración de la factoría, con el Brain `java-angular`.
- **`refusePushes`** pone en `origin` un hook `pre-receive` que rehúsa todo push con el mensaje que
  se le da, como una protección de rama: el push del Engine da `*git.PushRefusedError`. Rehúsa
  también los de `work`, así que lo que tenga que subir la persona se sube antes.
- El git que lanzan las pruebas fuera de `git.Repo` va por `runGit`, `setupGit` y `commit`, con
  `testGitEnv`: sin la configuración de la persona y con la identidad del Engine dentro de los
  sandboxes. El paquete tiene su `TestMain` con `git.ClearInheritedRepo()` (ver
  [git.md](git.md)).

## Reglas al tocar los fakes

- **Siguen el contrato real, no el que conviene a la prueba**: un fake más permisivo deja pasar un
  `factory` que falla contra GitHub o sbx. En concreto:
  - los 404 que no son error: `Permission` da `none`, `BranchExists` da false y `RemoveLabel` da
    nil con cualquier 404 (ver [github.md](github.md));
  - un issue que no existe da `*github.PermanentError` 404;
  - un valor que no se conoce (una columna que no está en `b.Options`) da `*github.PermanentError`
    422 sin llamar a GitHub;
  - en los sandboxes, todo fallo envuelve `sandbox.ErrUnavailable` salvo en `Run`, que da el código
    del agente en `Exit.Code` y `ErrUnavailable` solo si el sandbox no existe (ADR-88; ver
    [sandbox.md](sandbox.md)).

  Antes de cambiar un método del fake se lee el comentario del método en la interfaz y su página.
- **El retraso de las lecturas de GitHub no se simula**: en el fake, una lectura ve lo que se
  acaba de escribir. Una prueba de `factory` no detecta código que dé por hecho que una lectura ve
  la escritura de justo antes; eso se razona con
  [el retraso de las lecturas](github.md#retraso-de-las-lecturas-después-de-escribir). Las
  pruebas de `Run` comprueban que espera `readDelay`, no que con él se lea lo escrito.
- **Un helper o un campo nuevo se añade con la primera prueba que lo usa**: sin ella, el linter
  `unused` falla (ADR-101).
- **`sync.Mutex` no es reentrante**: los métodos y los helpers (`addIssue`, `putCard`,
  `removeByHand`) cogen `mu` solos, y las funciones internas que dicen «se llama con mu cogido» no
  lo cogen. Un helper que llame a un método del fake con `mu` cogido se queda bloqueado para
  siempre. Una prueba que toca los campos con el Engine en marcha en otra goroutine coge `mu`.
- **Las variables de paquete de las pruebas** (`planningStatuses`, `testGitEnv`) no se modifican
  nunca.

## Pruebas del arranque, del bucle y de las sesiones

- **Todo lo que espera se prueba dentro de `synctest.Test`**: las esperas de `Run` e `infra` son
  minutos del reloj falso y la prueba acaba enseguida. Se comprueba cuánto ha esperado con
  `time.Since` y en qué momento ha leído contando las llamadas al fake tras `synctest.Wait()`.
- **`Run` en marcha va por `runInBackground`**, que devuelve la función que lo para y comprueba que
  da nil. Con el Engine en marcha, las llamadas se cuentan con `ghCalls` y `sbxCalls`, que cogen el
  mutex del fake.
- **Las esperas se leen del log**: `waitsOf` e `infraWaits` dan, en orden, las que se han apuntado
  con un mensaje. Una prueba que inyecta errores acaba con `requireSpent` (ADR-101), que mira las
  colas de `fakeGitHub` y de `fakeSandboxes`.
- **`startEnv`** (en [`startup_test.go`](/software-factory/engine/internal/factory/startup_test.go))
  es el entorno de las pruebas de `Start` y `Run`; `started` da la factoría ya arrancada con las
  llamadas y escrituras del arranque borradas, e `issueIn` abre un issue de la persona en una
  columna. Su carpeta de cerrojos es un `t.TempDir()`: el exclusivo del daemon se prueba sin tocar
  `/run/lock`.
- **Sin costura en `work` y `respond`** (ADR-111): una prueba que necesita que fallen provoca el
  error con los fakes (`errs["AddLabel"]` con `lost`, un error en `Cards`) o espera a que `work` lo
  dé de verdad. No se añade un campo `func` a `factory` para cambiarlos.
- **Una prueba cuya vuelta llega a `work` necesita agentes**: el `agent` del fake sirve a todas las
  sesiones de la vuelta, así que se le da uno por tipo con `byKind` (en
  [`turn_test.go`](/software-factory/engine/internal/factory/turn_test.go)), que mira el tipo en el
  `entrada.json` copiado al home. `workingAgents` deja una vuelta normal que va bien. Una sesión de
  un tipo que la prueba no espera es un error de la prueba.
- **La red de seguridad no lleva `entrada.json`**, así que `byKind` no la reconoce: una vuelta que
  llega a la red reparte con `withNet` (en
  [`finish_test.go`](/software-factory/engine/internal/factory/finish_test.go)), que mira el
  nombre del sandbox con `sandbox.ParseName` y da al de verificación el «agente» de la red
  (`netDoing`, que comprueba además la orden).
- **La cuenta del token no tiene permiso en el fake**: `Permission` da `none` a todo login sin
  entrada en `perms`, también a `fabrica`, que en GitHub tiene `write` porque sube a `issue-N`. Una
  prueba en la que los comentarios de la cuenta del token sin la marca tienen que entrar como
  respuestas de la persona le da `e.gh.perms["fabrica"] = "write"`; sin eso se quedan fuera y la
  prueba no mira lo que cree.
- **Que una orden git no se lanza** (por ejemplo, que en `dudas` no se mira si la rama desciende de
  la ronda) se comprueba abriendo el clon con `git.Open` sobre un `proc.Runner` que apunta los
  argumentos de cada orden (`gitArgs` en
  [`respond_test.go`](/software-factory/engine/internal/factory/respond_test.go)).
- **El orden subir → comentar se comprueba en `writes`**: el clon del Engine se abre sobre un
  `proc.Runner` que lanza el git real y apunta en `writes` cada `git push` que sale bien
  (`pushesInWrites`), así los push y los comentarios quedan en la misma lista.
- **Una respuesta perdida de git se simula con un `proc.Runner` que lanza la orden real** y después
  falsea su resultado (`lostPushAnswer` en
  [`session_test.go`](/software-factory/engine/internal/factory/session_test.go), como
  `deleteOnFetch` en `clone_test.go`): el `git push` llega al remoto y el envoltorio devuelve un 128
  con «fatal: the remote end hung up unexpectedly», que `git` clasifica como `*git.RemoteError`. Se
  monta abriendo el clon con `git.Open` sobre ese runner y se pone en `f.repo`. No se envuelve
  `git.Repo` fabricando el error: se saltaría la clasificación real, y git se prueba real.
- **`lostPushAnswer` sola no deja vieja la ref de seguimiento**: el push real mueve
  `origin/<rama>` del clon (ver [git.md](git.md#cómo-se-comporta-de-verdad-git)), y con la
  respuesta perdida de verdad no se movería. Para probar lo que depende de eso (el `Fetch` tras un
  push desde el host, ADR-117) se envuelve con `staleTracking` (en
  [`devbranch_test.go`](/software-factory/engine/internal/factory/devbranch_test.go)), que devuelve
  la ref a su valor de antes del push.
- **Las carreras se provocan con un gancho antes de cada orden git del clon del Engine**
  (`hookGit` en [`finish_test.go`](/software-factory/engine/internal/factory/finish_test.go)): el
  gancho recibe los argumentos de la orden antes de lanzarla y, en el momento justo, sube algo a
  `origin` desde `work`, como otra persona a la vez que el Engine. Así se prueba:
  - un push rechazado: subir a la misma rama justo antes del `push` del Engine (`racer`, que cuenta
    cuántas veces lo hace);
  - la rama de desarrollo que avanza durante el merge en el host: subir a ella justo antes del primer
    `fetch` de después del push a `issue-N`;
  - la fusión que no cuadra: subir justo antes del `fetch` de después del push de la rama de
    desarrollo;
  - `issue-N` que cambia después de la comprobación: subir antes de la lectura número k de
    `ls-remote … refs/heads/issue-N`;
  - un cierre cortado en un punto: poner `refusePushes` justo antes del primer `--delete`, para que
    falle el borrado de `issue-N` y la vuelta acabe ahí.

  Lo que sube el gancho va con `pushOn`, desde `work`, nunca con git sobre el clon del Engine, que
  está a mitad de una orden. Se monta con `pushesInWrites` debajo, así que los push y los borrados de
  ramas siguen en `writes`.
- **Una limpieza de git que falla se provoca creando `.git/index.lock` en el clon** justo antes de
  la orden (en el gancho): con el índice bloqueado, `git reset --hard` falla de verdad.
- **El orden de los efectos del cierre se ve en `writes` entera**: `pushesInWrites` apunta
  `push <rama>` y `delete <rama>`, y los sandboxes de `closeEnv` van envueltos en `removesInWrites`,
  que apunta `remove <sandbox>`. Tras una carrera o un fallo, `requireCloneClean` comprueba que el
  clon se ha quedado solo con la rama de desarrollo y sin squash sin subir.
- **Una prueba de una carrera exige el motivo exacto y que no haya otro intento** (ninguna orden
  `fetch` después de la que falla): si solo mira que la vuelta falla, pasa también sin el arreglo,
  porque el intento siguiente falla por otro lado. Se comprueba deshaciendo el arreglo a mano y
  viendo que la prueba falla.
- **Lo que una función pura recibe ya filtrado se prueba fuera de su tabla**: `closeCommits`
  recibe el log desde la ronda, así que «un `feat(#N)` anterior a la ronda no cuenta» se prueba con
  un issue reabierto de verdad y con `issue-N` igual que la rama de desarrollo; con diferencias, el
  diff ya no cuadra y la prueba no mira el log.
- **La cuenta de fallos y el tope se prueban con un Engine nuevo en cada vuelta** (`e.started`): así
  se ve que salen de la telemetría y sobreviven a un reinicio. Las vueltas de antes no se lanzan: se
  escriben en la telemetría (`writeTurn`, `priorFailures`, con una `iniciada` sin final para una
  vuelta cortada), y la prueba solo lanza la que llega al límite.
- **La respuesta de la persona a `fallos` o `conflictos` se monta como en la web**: `tick` marca la
  casilla en el comentario del fake y `putCard` mueve la tarjeta a Respondido.
- **Las dos carpetas de planes bajo una ronda `fallos` se montan con `twoFoldersRound`**
  ([`failures_test.go`](/software-factory/engine/internal/factory/failures_test.go)): lleva el
  issue con dos carpetas en `issue-N` por `fallos_max` vueltas que fallan, marca las casillas pedidas
  y lo deja en Respondido. Con otra ronda (`dudas`, `cerrar`, `conflictos`) se monta con
  `answerEnvWith`, que es `answerEnv` con los ficheros del commit de `issue-N` a elegir
  ([`respond_test.go`](/software-factory/engine/internal/factory/respond_test.go)).
- **Para dejar una ronda `fallos` encima de un corte** se pone en la cola de errores del método que
  corta el cierre (`Comment` o `SetColumn`) un 422 por cada vuelta que tiene que fallar y un
  `injected{}` (la llamada sale bien) en la que abre cada ronda, en el orden en que llegan las
  llamadas.
- **La parada se provoca cancelando el `ctx` de `Run` desde dentro de la vuelta**, en el punto
  justo, y `Run` tiene que devolver nil (en
  [`cleanup_test.go`](/software-factory/engine/internal/factory/cleanup_test.go)):
  - a mitad de una sesión, desde el «agente» del fake: hace sus commits, llama a `cancel()`, espera
    a `<-ctx.Done()` y devuelve el código 143;
  - antes de una orden git del clon, desde `hookGit` (por ejemplo, justo antes del push de la rama de
    desarrollo, con el squash ya hecho);
  - a mitad del merge en el host, con un hook `pre-merge-commit` que escribe en una fifo
    (`syscall.Mkfifo`) y se queda esperando (`exec sleep 60`); una goroutine se bloquea leyendo la
    fifo y cancela cuando el hook escribe, así que `proc` mata git dentro del hook
    (`stopDuringTheMerge`). El `t.Cleanup` abre la fifo para escribir sin bloquear, para despertar la
    goroutine si el hook no llega a correr.

  `requireStopped` comprueba lo que deja una parada limpia: un `Stop` del sandbox del issue, la
  etiqueta quitada y la línea final `cortada`.
- **Los restos de una caída se montan a mano antes de `Start`**: `leftBox` deja en el fake un
  sandbox como lo dejó una vuelta de antes, `leaveACutTurn` le pone commits sin subir, un rebase a
  medias, cambios sin commit y una compilación ignorada en `target/`, y `boxDir` da su clon. Una
  vuelta cortada por una caída es una `iniciada` sin final en la telemetría (`writeTurn`) y un Engine
  nuevo. `withSandboxes` (en `clone_test.go`) pone el sandbox en marcha en un issue en el bucle con
  su `issue-N`: si no, la limpieza del arranque lo borraría y las pruebas del arreglo del clon
  pasarían sin él.
- **Un `Merge` del host que falla aunque `MergeConflicts` lo daba por limpio** se provoca con un
  hook `pre-merge-commit` que sale con 1 en el `.git/hooks` del clon del Engine: deja el merge a
  medias con `MERGE_HEAD`, como un fallo real (ver [git.md](git.md#cómo-se-comporta-de-verdad-git)).
  `MergeConflicts` no lo ve, porque `merge-tree` no lanza hooks.
