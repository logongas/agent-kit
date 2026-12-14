---
description: Por qué el bucle, la vuelta, las sesiones, la red de seguridad, la respuesta y el cierre de la fábrica son como son y qué se descartó.
---

# Decisiones del bucle y la vuelta

Cada decisión lleva un número `ADR-NN` correlativo que no se reutiliza.

## ADR-01 · Tras una vuelta que ha trabajado, `Run` espera 20 s antes de la siguiente

**Contexto:** GitHub tarda en enseñar lo recién escrito: hasta 5 s en `OpenIssues` y 3 s en
`Cards` (ver [github.md](../../integraciones/github/github.md#retraso-de-las-lecturas-después-de-escribir)). Cada vuelta lee
el tablero, los issues y los comentarios al empezar y no recuerda nada de la anterior.
Si empieza justo después, lee el estado de antes de las escrituras de la
anterior: una tarjeta recién pasada de Respondido a Pendiente se lee aún en Respondido y se
publica un «Respuesta no recogida» falso; también puede leer una fase en vez de Humano, un issue
recién cerrado como abierto o comentarios viejos para `decidir-fase`.
**Decisión:** después de una vuelta que ha trabajado un issue y ha acabado sin error, `Run` espera
`readDelay` (20 s) antes de la siguiente
([`loop.go`](/software-factory/engine/internal/factory/loop.go)). Sin issues duerme `espera_min`;
tras un error, el backoff. Con `--run-once` no espera y la parada corta la espera.
**Alternativas descartadas:** no hacer nada: da los falsos de arriba. Leer hasta ver lo escrito:
la vuelta siguiente no sabe qué escribió la anterior, porque el Engine no recuerda nada entre
vueltas. Comprobar la telemetría del issue en `pick`: solo cubre la columna del issue trabajado,
no los comentarios ni los demás issues. 30 s: la persona eligió 20 s, cuatro veces el retraso
más largo medido.
**Consecuencias:** cada vuelta trabajada cuesta 20 s más. La espera cubre lo que se lee en la
vuelta siguiente, no lo que se lee dentro de la misma vuelta justo después de escribir (ver
[github.md](../../integraciones/github/github.md#retraso-de-las-lecturas-después-de-escribir)).

## ADR-02 · La etiqueta «agente trabajando» la quita un `defer` de la vuelta, no `abandon`

**Contexto:** la etiqueta se quita al acabar toda vuelta, también la que falla o se corta.
`abandon` solo corre cuando la vuelta acaba con error o con la
parada, y la respuesta de `AddLabel` se puede perder con la etiqueta ya puesta.
**Decisión:** `labeled` ([`turn.go`](/software-factory/engine/internal/factory/turn.go)) registra,
antes de `MarkWorking`, un `defer` que la quita en toda salida con `UnmarkWorking`, que no
reintenta y la quita aunque la parada ya haya llegado: con la parada no se puede esperar a GitHub.
Si falla, se apunta como WARN y la quita la vuelta siguiente de ese issue. `abandon` no la toca.
**Alternativas descartadas:** quitarla en `abandon`: haría falta el `defer` igual para las vueltas
buenas, y sería una llamada de más. Registrar el `defer` después de un `AddLabel` que sale bien: con
la respuesta perdida, la etiqueta se quedaría puesta. Quitarla dentro de `infra`: con la parada,
el `ctx` ya no deja esperar.
**Consecuencias:** quien añada salidas a `work` o `respond` no quita la etiqueta; lo que se añada a
`abandon` no la toca.

## ADR-03 · La línea de una sesión lleva el resultado que dio el agente y sus tokens; el motivo del fallo va aparte

**Contexto:** el `resultado` de la línea de una sesión sigue un orden (`timeout`, `sin JSON`, el
`result_subtype`, `sin esquema`, `success`), pero no estaba fijado qué resultado lleva una sesión con
la cuota agotada, ni qué pasa si el agente sale con un código distinto de 0 y una salida válida. La
salida de cuota trae un `result_subtype` `success`, `is_error` true y ninguna salida estructurada, y
el gasto por modelo cuenta también el de los subagentes y no cuadra con los `tokens`. La versión en
bash saca `resultado` del JSON con el `rc` aparte, y no trata la cuota.
**Decisión** en
[`session.go`](/software-factory/engine/internal/factory/session.go):
- El `resultado` de la línea es el orden de arriba tal cual, sin mirar el código de salida:
  `timeout` es el estado `timeout` de `result.json`; `sin JSON`, que no hay `result.json`; el
  `result_subtype`, solo si el estado es `failed`. Una sesión con cuota queda en `sin esquema`, con
  `error` true: la línea de sesión no tiene un resultado propio para la cuota, que se ve en la línea
  de vuelta (`cuota`).
- El motivo del `*infra.Failure` de la sesión es `timeout`; si no, con un código distinto de 0, «rc N»
  aunque la salida diga otra cosa; si no, el resultado de la línea. Una sesión con código 1 y una
  salida válida deja la línea en `success` (y `error` false si el agente no dice que es un error) y el
  motivo en «rc 1».
- `tokens` son los totales de la sesión; `modelos` va aparte, modelo a modelo.

**Alternativas descartadas:** sumar el gasto por modelo en `tokens`: los jsonl de bash no tienen esa
suma (el bloque de «Cerrado» se prueba contra ellos) y se perdería `razonamiento`. Que el motivo siga
a la línea: se perdería el «rc N» del motivo de la vuelta, o la línea dejaría de decir lo que dio el
agente. Un resultado `cuota` en la línea de sesión: el formato no lo tiene y las tablas de bash no lo
conocen.
**Consecuencias:** el motivo de la vuelta y el resultado de la línea pueden no coincidir. En las
tablas de «Cerrado», una sesión con cuota sale como `sin esquema`.

## ADR-04 · `land` escribe siempre la línea de la sesión y devuelve los commits de la sesión que ha subido también con error

**Contexto:** `land` es el único camino de un commit de un agente a GitHub (salvo el merge de
`fusionar`, ADR-21) y el que escribe la línea de la sesión. Devuelve los commits subidos, y hay que
decidir qué pasa si falla después de subirlos, si no puede mirar el worktree, o si tras un push
rechazado tampoco puede devolver el worktree a `before`.
**Decisión** ([`session.go`](/software-factory/engine/internal/factory/session.go)):
- La línea se escribe siempre, salvo con la parada: también si no se ha podido mirar el worktree, con
  lo que dio la sesión. Si `Append` falla, WARN y se sigue.
- Devuelve los commits de la sesión que ha subido, también con error: falla después de subir si no
  puede limpiar el worktree en `decidir-fase` y `respuestas-*`.
- Su error es un `*infra.Failure` propio (estado de git inválido, historia reescrita, ficheros
  prohibidos, `Humano` o `Cerrar` con commits, push rechazado), infraestructura, la parada o un
  error sin clase. El fallo o la cuota de la sesión no vuelven como error: están en el
  `sessionOutcome`.
- Si un push rechazado no puede devolver el worktree a `before`, devuelve `errors.Join` de los dos:
  `errors.As` da el motivo del push y `infra.Classify`, la clase del `Discard` (la parada y
  `infra.ErrWouldWait` mandan sobre el fallo).
- Quien llama marca una salida que ha pasado el esquema pero no vale (ADR-01 de
  `protocolos/comment/ADR.md`) poniendo en el `sessionOutcome` `fail = &infra.Failure{Reason:
  resultNoSchema}` y `result = nil` antes de `land`; nunca toca la línea.

**Alternativas descartadas:** devolver `nil, err` con error: se perdería que los commits ya están
en GitHub. Devolver el error de `Append`, como hace la línea de vuelta: pararía `land` con los
commits sin subir ni descartar, por una línea que solo sirve para las tablas de «Cerrado». No
escribir la línea si no se puede mirar el worktree: la línea también se escribe para las sesiones que
fallan. Devolver solo el error del `Discard` tras el push rechazado: se perdería el motivo. Que quien
llama cambie el resultado de la línea: habría dos sitios que lo deciden.
**Consecuencias:** quien llama mira `s.fail` y `s.quota` después de `land`, aunque `land` dé nil.
Con la parada, la sesión no deja línea, como en bash. Si no se ha podido mirar el worktree, un
`Cerrar` con commits no sale como `sin esquema`: no se sabe si los tenía.

## ADR-05 · El commit vacío `[<Fase>] sin commits` solo se hace tras una sesión de fase que ha ido bien

**Contexto:** tras la sesión del agente de fase, lo que deja sin commit va a `[<Fase>] restos sin
commit` y, si no ha dejado ningún commit, se hace uno vacío para que `decidir-fase` vea que la fase
ha pasado sin cambios. Con un fallo o con la cuota los commits se
suben igual, sin informe.
**Decisión** (de la persona): el commit vacío solo va si la sesión ha ido bien; tras un fallo
(timeout, rc, sin JSON, sin esquema) o con la cuota agotada, `commitLeftovers`
([`turn.go`](/software-factory/engine/internal/factory/turn.go)) no lo hace. Los restos sin commit
se guardan en todos los casos.
**Alternativas descartadas:** hacerlo siempre que no haya commits: `decidir-fase` podría leer el
commit vacío de una sesión que no llegó a trabajar como «la fase no tenía nada que hacer» y pasar a
otra fase, y cada vuelta sin cuota añadiría un commit vacío a la rama del issue.
**Consecuencias:** una sesión fallida sin commits no deja rastro en la rama del issue: solo queda en la
telemetría y en el log.

## ADR-07 · La red de seguridad de Terminado verifica `origin/<rama del issue>` justo después de un `Fetch`, y la Verificación y la marca de `cerrar` llevan ese SHA

**Contexto:** al llegar a Terminado, `land` acaba de subir la rama del issue, y con la respuesta del
push perdida `origin/<rama>` del clon puede quedarse viejo. La red se pasa sobre un commit concreto, y
la ronda `cerrar` propone fusionar ese SHA.
**Decisión** (`terminated` y `verifyBranch`,
[`finish.go`](/software-factory/engine/internal/factory/finish.go)): hace `Fetch` y `pullWorktree`,
lee el SHA de `refs/remotes/origin/<rama>` sin otro `Fetch` en medio, y la red corre sobre una copia
limpia y suelta del clon en ese commit (`CopyBranch`), que se borra al acabar. La Verificación y la
marca de la ronda `cerrar` llevan ese SHA, y los commits y el diff de la ronda se sacan de él.
**Alternativas descartadas:** verificar el HEAD que devuelve `land`: lo que hay que verificar es lo
que está en `origin`. Verificar en el worktree del issue: puede tener ficheros ignorados y restos de
compilaciones de las sesiones, y lo verificado no sería solo el commit.
**Consecuencias:** si la persona sube a la rama del issue durante la vuelta, se verifican y se
proponen para cerrar commits que `decidir-fase` no ha visto. Es coherente, porque lo que se propone es
justo lo verificado, y la validez de `cerrar` (el SHA o un descendiente) se cumple igual.

## ADR-08 · En la vuelta de respuesta, si la rama del issue existe lo dice `origin/<rama>` tras el `Fetch`; sin ella no hay carpeta y la ronda no se recoge, salvo `fallos`

**Contexto:** la vuelta de respuesta no crea la rama del issue: si no existe, la ronda no cuadra. La
carpeta del issue se lee de la rama, y hace falta saber si existe sin que un fallo del clon pase por
«no existe»: eso acabaría en «Respuesta no recogida» y en Humano.
**Decisión** ([`respond.go`](/software-factory/engine/internal/factory/respond.go)):
- `respond` hace `Fetch` lo primero (y pone al día el worktree, si lo hay), y `issueExists` pregunta
  al clon ya traído: la rama del issue (`Branch`, que da la del worktree o la de `origin`) existe si
  el clon tiene `refs/remotes/origin/<rama>`. La segunda pregunta hace falta porque el worktree
  conserva la rama aunque la hayan borrado en GitHub.
- Sin la rama se salta solo la carpeta. El resto sigue su orden.
- Sin la rama, `head` es `""` y el motivo es «`<rama>` ya no parte de <sha>, el commit de la ronda»,
  en `dudas`, `cerrar` y `conflictos`. En `fallos`, `head` es `origin/<rama de desarrollo>`, sobre la
  que se abre esa ronda sin rama, y vale la regla «el SHA o un descendiente».

**Alternativas descartadas:**
- Tomar un error de `RevParse` del clon por «no existe»: un clon roto o un límite de GitHub acabarían
  en «Respuesta no recogida».
- Preguntar solo a `Branch`: con el worktree creado, daría por viva una rama borrada en GitHub.
- Buscar la carpeta justo antes del agente: cambia el orden de la vuelta, que la busca antes de leer
  la ronda.

**Consecuencias:** una ronda `fallos` sin la rama del issue llega sin carpeta: quien la aplique y la
necesite la saca de otro sitio. El fallo de varias carpetas de planes con una ronda `fallos` se trata
en ADR-20.

## ADR-09 · Si la vuelta de respuesta falla después de subir o de publicar, no se sigue ni se compensa: la vuelta siguiente no recoge la ronda

**Contexto:** `land` puede subir los commits de `respuestas-*` y fallar después (por ejemplo, al
limpiar el worktree tras el push, ADR-04), o llegar la parada entre el push y el
comentario. Con `Pendiente`, también puede publicarse el comentario y fallar el movimiento.
**Decisión:** como en `decidePhase` y `runPhase`: si la sesión o `land` dan error, no se publica ni
se mueve nada, aunque haya commits subidos, y el error sube. Si falla el movimiento después de
publicar, el error sube igual.
**Alternativas descartadas:** publicar y mover igualmente con los commits que devuelve `land`:
sería distinto del resto del paquete, que con error no escribe nada más en GitHub.
**Consecuencias:** en `dudas`, con commits subidos, la vuelta siguiente da «Respuesta no recogida:
la rama del issue ha cambiado desde la ronda» y el issue va a Humano. Con `Pendiente` publicado y el
movimiento fallido, el issue se queda en Respondido, y la vuelta siguiente da «la última ronda ya se
aplicó» y lo lleva a Humano en vez de a Pendiente. En los dos casos la persona lo
mueve a mano. Lo mismo pasa con la parada entre el push y el comentario en `work`.

## ADR-11 · El cierre solo empieza otro intento, hasta tres, con alguien que ha subido mientras tanto, y el intento entero parte de `update`

**Contexto:** mientras la fábrica cierra, alguien puede subir a la rama del issue o a la de
desarrollo. `git-manager close` no fuerza nada: si no puede subir, deja todo como estaba y lo dice
con su código de salida, que distingue ese caso del de un push que rehúsa una protección de rama.
**Decisión** ([`finish.go`](/software-factory/engine/internal/factory/finish.go)):
- Cada intento (`closeAttempt`) es limpiar el worktree, `update` y `close`.
- Solo pide otro intento `workspace.ErrOriginMoved` (alguien ha subido antes a una de las dos ramas)
  o `workspace.ErrBaseOutside` (la de desarrollo ha avanzado entre `update` y `close`, que la
  encuentra fuera de la rama del issue).
- Tras tres intentos, el `*infra.Failure` «push rechazado 3 veces» envuelve el último error, sin nada
  subido a la rama de desarrollo: el issue sigue en Respondido.
- La red de seguridad que no llega a acabar por la infraestructura repite el intento entero dentro de
  `infra`, sin contar en los tres.

**Alternativas descartadas:**
- Reintentar cualquier push fallido: una protección de rama lo seguiría rehusando.
- Repetir solo `close`: con la rama de desarrollo movida, `close` vuelve a dar lo mismo hasta que
  `update` la trae a la rama del issue.
- Que el reintento esté dentro de `git-manager close`: traer la rama de desarrollo puede dar
  conflictos, que para la SF son una ronda `conflictos`.

**Consecuencias:** `movedMeanwhile` solo se usa en el cierre: `land` y la subida de `update` en una
vuelta normal no reintentan. El texto del motivo habla de push rechazados aunque el último intento
haya fallado por `ErrBaseOutside`.

## ADR-12 · Un cierre cortado tras el push se reconoce por un `feat(#N)` posterior a la ronda, y lo termina otro `close` que no puede publicar nada

**Contexto:** la vuelta de respuesta termina sin agente un cierre que se cortó después de subir la
fusión. Hay que saber que la fusión ya está en la rama de desarrollo y que es la de la rama del issue,
que puede haber cambiado, y recoger el worktree y las ramas. Mientras el issue espera a la persona
(sobre todo con rondas `fallos` encima, ADR-14) la rama de desarrollo puede avanzar con commits de
otros.
**Decisión** (`pushedClose` y `finishPushed`,
[`respond.go`](/software-factory/engine/internal/factory/respond.go)):
- Puede haber corte si en `Log(<SHA de la ronda>..origin/<rama>)` (con `HasCommit` antes, ADR-06 de
  `managers/workspace/ADR.md`) hay un `feat(#N)`: el más nuevo es la fusión candidata.
- Con la rama del issue en GitHub, se repite `close` con una verificación que siempre falla
  (`noPublish`). Con el squash ya publicado, `git-manager` no la lanza y solo recoge. Si la fusión no
  es la de la rama de ahora, `close` no la reconoce: da `ErrBaseOutside` o, con la rama de desarrollo
  dentro de la del issue, `ErrVerifyFailed`, sin subir nada, y no era un corte. Si la rama entera ya
  está en la de desarrollo (`ErrNothingToMerge`), el cierre se termina con ese `feat(#N)`.
- Sin la rama del issue, se termina con ese `feat(#N)`: `close` la borra después de subirla.
- Con un `close` sin nada que fusionar en `closeIssue` (`closeEmpty`), `pushedClose` es la
  comprobación de la fusión subida.

**Alternativas descartadas:**
- Comparar en Go el contenido de la fusión con la rama del issue: `git-manager close` ya sabe si su
  squash está publicado, con su mismo criterio.
- Borrar las ramas sin preguntar a `close`: podría borrar commits que alguien subió después.
- Sacar el SHA del texto de «Cerrado»: solo lleva SHA cortos, y lo publicado no es una marca que se
  pueda comprobar.

**Consecuencias:** si la persona cambia la rama del issue después del squash, no hay corte y
«Reintentar» lleva el issue a Pendiente. Si alguien sube a la rama del issue entre el push y el
borrado, `close` la conserva y «Cerrado» lo dice.

## ADR-13 · La fusión subida que no es igual que la rama del issue abre la ronda `fallos` y la vuelta acaba en `bien`

**Contexto:** `git-manager close` comprueba la fusión después de subirla y, si no es igual que la
rama del issue, lo dice con un `MismatchError`. La fusión ya está en GitHub. La línea final la
escribe `recordTurn`: con un `*infra.Failure` escribe `fallo` y, con `fallos_max` seguidos, abre la
ronda `fallos` (ADR-15).
**Decisión** (`closeMismatch`,
[`finish.go`](/software-factory/engine/internal/factory/finish.go)): se abre con `openRound` la
variante de la ronda `fallos` con los ficheros que no cuadran, con la marca en el SHA de
`origin/<rama del issue>` leído tras un `Fetch`, y la vuelta acaba en `bien`. No se deshace ni se
cierra nada.
**Alternativas descartadas:**
- Deshacer la fusión: habría que reescribir la rama de desarrollo, y la SF no fuerza nada.
- Acabar en `fallo`: contaría para `fallos_max`, y con los fallos de antes `recordTurn` abriría una
  segunda ronda `fallos` encima de la que se acaba de abrir.

**Consecuencias:** `bien` no solo no cuenta: **pone a cero** la cuenta de fallos de antes, como la
vuelta de «Reintentar». La ronda deja el issue en Humano hasta que la persona responde. Su respuesta
se respeta: `close` no reconoce como publicada una fusión que no es igual que la rama, así que
`resumeCut` no la toma por un corte (ADR-12). Si la persona trae la rama de
desarrollo a la del issue y la deja igual que la fusión, la vuelta siguiente termina el cierre marque
lo que marque.

## ADR-14 · Las rondas `fallos` no tapan un cierre o descarte cortado, salvo que la telemetría diga que ese cierre terminó y el issue se ha reabierto

**Contexto:** un cierre o descarte cortado (ya hay «Cerrado», «Cerrado sin fusionar» o la fusión
subida) lo termina la vuelta de respuesta siguiente, mirando lo que hay después de la última ronda.
Si esas vueltas siguen fallando, `recordTurn` abre una ronda `fallos`
encima, que pasa a ser la última: el corte deja de verse y «Reintentar» manda a `work` un issue ya
fusionado o descartado. Pero mirar más atrás de la última ronda hace que un «Cerrado» viejo cuente
también en un issue que se cerró del todo y la persona ha reabierto.
**Decisión** (`readRound`, `issues.ScanRounds`, `resumeCut` y `closedLater` en
[`respond.go`](/software-factory/engine/internal/factory/respond.go)):
- La ronda `fallos` se sigue abriendo encima del corte, para avisar a la persona.
- Si la última ronda es `fallos`, el corte se mira desde la última ronda que no es `fallos` o, si no
  hay otra, desde la primera `fallos` (el descarte desde la única ronda `fallos`), con todo lo
  publicado después contado hasta el final. Cualquier vuelta de respuesta, también la de
  «Reintentar», empieza por terminarlo y no llega a `applyFailures`.
- Un «Cerrado» o «Cerrado sin fusionar» no es un corte si la telemetría tiene después una vuelta
  `respuesta` acabada en `bien` (`closedLater`, sobre la fecha en GitHub del último de esos
  comentarios, con el margen `issues.ClockSkew` hacia atrás para la línea de la propia vuelta del cierre).
  Toda vuelta de respuesta sobre un corte empieza por terminarlo y, si no puede, falla: una `bien`
  posterior es la del cierre que llegó hasta `Close`, que va lo último. Se mira antes que la fusión
  subida, porque el `feat(#N)` de ese cierre también es posterior a su ronda `cerrar`.

**Alternativas descartadas:**
- No abrir la ronda `fallos` encima de un corte: el issue seguiría fallando sin avisar a nadie.
- Mirar solo la última ronda, como antes: «Reintentar» llevaba a Pendiente un issue ya fusionado o
  descartado.
- Mirar más atrás sin `closedLater`: un issue reabierto se volvía a cerrar en cuanto la persona lo
  movía a Respondido.

**Consecuencias:**
- Un issue reabierto que la persona pasa de Hecho a Respondido sin ronda nueva da «Respuesta no
  recogida: la última ronda ya se aplicó», en vez de volver a cerrarse.
- `closedLater` no lo ve todo:
  - si la telemetría no recoge el final del cierre (lo terminó la limpieza, hubo una caída entre
    `Close` y la línea final, el corte se cerró a mano o la telemetría se perdió), un issue
    reabierto se vuelve a cerrar una vez, y esa vuelta deja su `bien`;
  - una vuelta de respuesta que acaba en `bien` sin haber visto el corte lo tapa para siempre: una
    ronda con la marca rota por la persona encima, o una ronda nueva que abre `work` sobre el corte;
  - supone el reloj de la máquina a menos de `issues.ClockSkew` del de GitHub y `readDelay` entre vueltas.
- No lo ven las vueltas que no son de respuesta: una vuelta normal sobre un corte (la persona mueve
  la tarjeta a Pendiente a mano) va a `work`, y la limpieza (`CloseCut`, ADR-03 de `managers/issues/ADR.md`) vuelve a cerrar un
  issue reabierto que la persona deja en Hecho. Verlo en `work` costaría una lectura más de
  comentarios en cada vuelta normal y un paso más en la vuelta, y no se ha hecho.

## ADR-15 · La ronda `fallos` de `fallos_max` la abre `recordTurn` después de la línea `fallo`; si no se puede abrir, ERROR y nil, y su marca sale de `RemoteSHA`

**Contexto:** los fallos se cuentan con la telemetría, así que la ronda se
decide con la línea de la vuelta ya escrita. Abrirla puede fallar (un 422 al publicar, el tablero) y
la vuelta ya ha terminado. Su marca lleva el SHA de la rama del issue, y la vuelta
puede haber subido antes de fallar, con la respuesta del push perdida.
**Decisión** (`recordTurn` y `failuresRound` en
[`failures.go`](/software-factory/engine/internal/factory/failures.go)):
- `recordTurn` escribe primero la línea `fallo` y después, si la cuenta llega a `fallos_max`, abre
  la ronda con `openRound`, como todas las demás.
- Si no se puede abrir por algo del issue, lo apunta como ERROR y devuelve nil. Solo suben la parada
  y `infra.ErrWouldWait`, y `abandon` no escribe `cortada`, porque la línea final ya está.
- La marca lleva el `RemoteSHA` de la rama del issue y, si no existe (la persona la ha borrado) o
  hay varias y no se sabe cuál es, el de la rama de desarrollo, desde la que la vuelta siguiente la
  volverá a crear.

**Alternativas descartadas:** devolver el error de abrir la ronda: la vuelta ya tiene su línea final,
y la siguiente vuelta que falle lo vuelve a intentar, porque la cuenta sigue en `fallos_max` o más.
Sacar el SHA del clon: tras un push con la respuesta perdida, `origin/<rama>` del clon puede
quedarse viejo.
**Consecuencias:** una ronda que no se abre no se apunta en ningún sitio más que en el log; si la
vuelta siguiente va bien, la cuenta vuelve a cero y no se abre. La ronda del tope, en cambio, lee el
SHA del clon: va justo después del `Fetch` que crea la rama del issue (`ensureIssueBranch`), sin nada subido en medio.

## ADR-16 · Si una respuesta no se ha aplicado lo dice un campo de la vuelta que pone `respond` y se vacía con el primer efecto en GitHub

**Contexto:** la ronda `fallos` dice «Tus respuestas a <URL> no se han aplicado» si los fallos eran
al aplicar una respuesta a una ronda. Es falso si la vuelta ya ha dejado algo de
esa respuesta en GitHub antes de fallar: commits, un comentario, la fusión.
**Decisión** (`turnCtx.roundURL`, en
[`respond.go`](/software-factory/engine/internal/factory/respond.go) y
[`finish.go`](/software-factory/engine/internal/factory/finish.go)): `respond` lo pone con la URL de
toda ronda que vale, de cualquier tipo, después del corte y de `roundProblem`. Se vacía con el primer
efecto de la respuesta en GitHub: todo comentario que la aplica, que va por `publishAnswer` (el de
`respuestas-*`, «Conflicto recogido», «Falta algo en tu conflicto», «Falta algo en tu respuesta»,
«Reintentar», la Verificación del cierre, «Cerrado sin fusionar»), los commits que sube `answer` y
la fusión subida del cierre (también con el squash vacío). Traer la rama de desarrollo a la del issue
al cerrar no cuenta: un cierre que falla antes del push sí lleva la frase.
**Alternativas descartadas:** deducir de los comentarios de GitHub si la respuesta ya se había
publicado: es otra lectura, y no ve los commits ni la fusión subidos. Ponerlo solo en las rondas que
aplica un agente (`dudas` y `cerrar`): una respuesta a `conflictos` o `fallos` que falla saldría sin
la frase.
**Consecuencias:** un efecto nuevo en GitHub al aplicar una respuesta tiene que vaciarlo. Si falla
«Reintentar», la ronda nueva dice que no se han aplicado las respuestas a la ronda `fallos` anterior.

## ADR-18 · Tras `fallos_max` fallos seguidos con el último una vuelta cortada por una caída, la vuelta no lanza nada y su fallo abre la ronda `fallos`

**Contexto:** una vuelta que tumba el Engine cada vez deja una `iniciada` sin final, que
`telemetry.ConsecutiveFailures` cuenta como fallo «vuelta cortada». Pero la ronda `fallos` solo la
abre `recordTurn` tras escribir una línea `fallo` (ADR-15), y una vuelta cortada nunca pasa por él:
el issue se repetiría para siempre, y ningún error debe dejar un issue repitiéndose para siempre.
**Decisión** (`afterCut` y `reasonAfterCut` en
[`failures.go`](/software-factory/engine/internal/factory/failures.go), llamada en `labeled` de
[`turn.go`](/software-factory/engine/internal/factory/turn.go)):
- `labeled`, después de `MarkWorking` y antes de `work` o `respond` (así también antes de
  `resumeCut` y del tope), llama a `afterCut`.
- Si la cuenta de fallos seguidos llega a `fallos_max` **y el último es una vuelta cortada**
  (`telemetry.ReasonCut`), devuelve el `*infra.Failure` «no se lanza el agente: la vuelta anterior se
  cortó con fallos_max fallos seguidos» y la vuelta no lanza nada.
- `recordTurn` hace lo de siempre: la línea `fallo` y después la ronda `fallos` por `openRound`, con
  una fila por fallo, también la de esta vuelta, sin salida de sesión.
- El motivo es distinto de `ReasonCut`: si no, la vuelta siguiente vería otra cortada al final y
  volvería a abrir la ronda.

**Alternativas descartadas:**
- Abrir la ronda antes de escribir la línea, con filas solo de las cortadas: va contra ADR-15, y una
  caída entre la publicación y la línea la publicaría dos veces.
- Escribir `bien` en las vueltas normales para cortar la cuenta: incoherente, y pondría a cero la
  cuenta de fallos y el tope.
- Mirar en GitHub si ya hay una ronda posterior a las caídas: otra lectura, depende de los relojes, y
  los fallos se cuentan con la telemetría.
- Disparar solo con la cuenta: reabriría la ronda en la vuelta que aplica «Reintentar».

**Consecuencias:**
- No se abre dos veces: tras cualquier ronda `fallos`, el último fallo es una línea `fallo`. La
  vuelta que aplica «Reintentar» o una tarjeta movida a mano a Pendiente lanzan el agente; solo un
  fallo nuevo vuelve a abrir la ronda.
- No choca con ADR-14: la línea es `fallo` y no `bien`, así que `closedLater` sigue viendo un
  cierre cortado y el tope no vuelve a cero; con «Reintentar», `resumeCut` lo termina.
- Huecos aceptados: la ronda abierta así para vueltas de respuesta cortadas no dice «Tus respuestas
  a … no se han aplicado» (`roundURL` solo lo pone `respond`, ADR-16); sin la rama del issue, la
  marca lleva la rama de desarrollo (ADR-15), aunque una ronda debería llevar un SHA de la del issue; si la
  ronda no llega a abrirse en esa vuelta, la línea `fallo` ya está y la vuelta siguiente lanza el
  agente: la abre la siguiente que falle o se caiga.

## ADR-20 · En la vuelta de respuesta, el fallo de varias ramas o carpetas de planes se aplaza hasta leer la ronda y solo se tolera con una ronda `fallos` válida

**Contexto:** `respond` calcula la carpeta del issue antes de leer la ronda (ADR-08). Con dos
carpetas `<planes>/<N>-*` en la rama del issue, o dos ramas `issue_<N>_*`, falla antes de leer nada:
la respuesta a la ronda `fallos` causada por ese mismo fallo no se leería nunca, cada vuelta de
respuesta fallaría, contaría para `fallos_max` y abriría otra ronda `fallos` idéntica, y la persona no
podría salir ni con «Cerrarlo sin fusionar».
**Decisión** ([`respond.go`](/software-factory/engine/internal/factory/respond.go),
[`finish.go`](/software-factory/engine/internal/factory/finish.go)):
- `respond` mantiene su orden, pero ese `*infra.Failure` se aplaza hasta leer la ronda.
- Solo se tolera si la última ronda es `fallos` y vale: `t.folder` queda `""` y `t.folderFail`
  guarda el fallo. Con cualquier otra ronda (`dudas`, `cerrar`, `conflictos` o inválida) se devuelve
  el fallo sin lanzar nada. Un error que no sea ese `*infra.Failure` falla enseguida.
- Bajo `fallos` no necesitan la carpeta «Reintentar», «Falta algo en tu respuesta» ni el descarte,
  que además tolera no saber qué rama es (`ErrSeveralBranches`, `ErrUsage`): las deja todas.
- `resumeCut` devuelve `t.folderFail` si hay una fusión posterior a la ronda `cerrar`: sin carpeta
  no puede repetir `close`, y «Reintentar» podría llevar a Pendiente un issue ya fusionado.
- Las vueltas de respuesta que fallan siguen contando para `fallos_max`; el bucle desaparece porque
  la respuesta a `fallos` acaba en `bien`.

**Alternativas descartadas:**
- No buscar nunca la carpeta con una ronda `fallos`: se pierde cuando es única.
- Leer la ronda antes de la carpeta: mueve el cálculo del sitio que fija el orden de la vuelta de
  respuesta, como ya se descartó en ADR-08.
- Una carpeta perezosa, `planFolder() (string, error)`: toca muchos sitios y obliga a `folder, _ :=`
  en `discard`.
- Extender la excepción a `conflictos`: la salida ya existe por `fallos`.
- Dejar de contar las respuestas fallidas para `fallos_max`: volvería el riesgo de repetir un
  issue para siempre fuera de la cuenta de fallos.

**Consecuencias:** con un cierre ya subido bajo la ronda `fallos` y dos carpetas, la vuelta de
respuesta falla hasta que la persona deje una sola carpeta en la rama del issue.

## ADR-21 · `fusionar` solo edita ficheros; la SF cierra el merge con git-manager

**Contexto:** `git-manager update` deja el merge con conflictos a medias en el worktree, y alguien
tiene que cerrarlo o deshacerlo. Manda git, no lo que diga el agente: hay que comprobar qué ficheros
ha tocado y que no queden bloques de conflicto.
**Decisión** (`closeMerge` y `concludeMerge`,
[`devbranch.go`](/software-factory/engine/internal/factory/devbranch.go)): el agente edita los
ficheros y dice en su salida si lo ha resuelto. La SF comprueba los ficheros tocados
(`MergeChanges`) y lanza `update --continue` (si quedan bloques sale con 10 y no se sube nada) o
`update --abort`. Un commit o un `merge --abort` del agente cuentan como historia reescrita.
**Alternativas descartadas:**
- Que el agente haga el commit y la SF lo suba con `push`: dejaba sin usar `--continue`, que es quien
  comprueba los bloques.

**Consecuencias:** el commit del merge lo hace `git-manager`, con su mensaje. Si la fábrica contradice
a `fusionar`, va un WARN al log y el «por qué» del informe es lo que ha visto ella, no el `motivo`
del agente, que cree haberlo resuelto.
