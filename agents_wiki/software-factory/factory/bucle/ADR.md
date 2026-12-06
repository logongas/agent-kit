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
antes de `AddLabel`, un `defer` que la quita con `context.WithoutCancel` en toda salida, sin
`infra`: con la parada no se puede esperar a GitHub. Si falla, se apunta como WARN y la quita la
vuelta siguiente de ese issue. `abandon` no la toca.
**Alternativas descartadas:** quitarla en `abandon`: haría falta el `defer` igual para las vueltas
buenas, y sería una llamada de más. Registrar el `defer` después de un `AddLabel` que sale bien: con
la respuesta perdida, la etiqueta se quedaría puesta. Quitarla dentro de `infra`: con la parada,
el `ctx` ya no deja esperar.
**Consecuencias:** quien añada salidas a `work` o `respond` no quita la etiqueta; lo que se añada a
`abandon` no la toca.

## ADR-03 · La línea de una sesión lleva el resultado de claude y los tokens de `usage`, como en bash; el motivo del fallo va aparte

**Contexto:** el `resultado` de la línea de una sesión sigue un orden (`timeout`, `sin JSON`, el
`subtype`, `sin esquema`, `success`) y los tokens son los de todos los modelos, pero no estaba
fijado qué resultado lleva una sesión con la cuota agotada, ni qué pasa si claude sale con un código
distinto de 0 y una salida válida; el motivo del fallo de la vuelta es «rc 1». La salida de
cuota trae `subtype` `success`, `is_error` true y ningún `structured_output`, y `modelUsage` cuenta
también lo que gastan los subagentes y no cuadra con `usage` (ver [agent.md](../../protocolos/agent/agent.md)). La
versión en bash saca `resultado` del JSON con el `rc` aparte, y los `tokens` de `usage`; no trata
la cuota.
**Decisión** en
[`session.go`](/software-factory/engine/internal/factory/session.go):
- El `resultado` de la línea es el orden de arriba tal cual, sin mirar el código salvo el 124. Una
  sesión con cuota queda en `sin esquema`, con `error` true: la línea de sesión no tiene un
  resultado propio para la cuota, que se ve en la línea de vuelta (`cuota`).
- El motivo del `*infra.Failure` de la sesión es `timeout`; si no, con un código distinto de 0, «rc N»
  aunque la salida diga otra cosa; si no, el resultado de la línea. Una sesión con rc 1 y JSON
  válido deja la línea en `success` (y `error` false si `is_error` es false) y el motivo en «rc 1».
- `sin JSON` es la sesión vacía, sin objeto de resultado, no un error de lectura aparte.
- `tokens` son los de `usage`; `modelos` va aparte, modelo a modelo, desde `modelUsage`.

**Alternativas descartadas:** sumar `modelUsage` en `tokens`: los jsonl de bash no tienen esa suma
(el bloque de «Cerrado» se prueba contra ellos) y se perdería `razonamiento`, que solo está en
`usage`. Que el motivo siga a la línea: se perdería el «rc N» del motivo de la vuelta, o la línea
dejaría de decir lo que dio claude. Un resultado `cuota` en la línea de sesión: el formato no lo tiene y
las tablas de bash no lo conocen. Pasar a la clasificación el error de lectura de la salida: la
sesión vacía ya dice que no hubo objeto de resultado.
**Consecuencias:** el motivo de la vuelta y el resultado de la línea pueden no coincidir. En las
tablas de «Cerrado», una sesión con cuota sale como `sin esquema`. Un `subtype` con otro tipo, que
queda vacío (ADR-03 de `integraciones/claude/ADR.md`), cuenta como `sin JSON`.

## ADR-04 · `land` escribe siempre la línea de la sesión y devuelve los commits de la sesión que ha subido también con error

**Contexto:** `land` es el único camino de un commit del sandbox a GitHub y el que escribe la línea
de la sesión. `land` devuelve los commits
nuevos, pero faltaba decidir qué pasa si falla después de subirlos, si no puede traer la rama del sandbox, o si
tras un push rechazado tampoco puede devolver el sandbox a `before`.
**Decisión** ([`session.go`](/software-factory/engine/internal/factory/session.go)):
- La línea se escribe siempre, salvo con la parada: también si no se ha podido traer la rama
  (sandbox borrado, error de git), con lo que dio la sesión. Si `Append` falla, WARN y se sigue.
- Devuelve los commits de la sesión que ha subido, también con error: falla después de subir si no
  puede devolver el sandbox al HEAD traído en `decidir-fase` y `respuestas-*`. En `fusionar` son
  solo los de la sesión, sin los que llegan con la rama de desarrollo (ADR-19), aunque a
  `origin/issue-N` lleguen también esos.
- Su error es un `*infra.Failure` propio (estado de git inválido, historia reescrita, ficheros
  prohibidos, `Humano` o `Cerrar` con commits, push rechazado), infraestructura, la parada o un
  error sin clase. El fallo o la cuota de la sesión no vuelven como error: están en el
  `sessionOutcome`.
- Si un push rechazado no puede devolver el sandbox a `before`, devuelve `errors.Join` de los dos:
  `errors.As` da el motivo del push y `infra.Classify`, la clase del reset (la parada y `infra.ErrWouldWait`
  mandan sobre el fallo).
- Quien llama marca una salida que ha pasado el esquema pero no vale (ADR-01 de `protocolos/comment/ADR.md`) poniendo en el
  `sessionOutcome` `fail = &infra.Failure{Reason: resultNoSchema}` y `result = nil` antes de `land`; nunca
  toca la línea.

**Alternativas descartadas:** devolver `nil, err` con error: se perdería que los commits ya están
en GitHub. Devolver el error de `Append`, como hace la línea de vuelta: pararía `land` con los
commits sin subir ni descartar, por una línea que solo sirve para las tablas de «Cerrado». No
escribir la línea si no se puede traer: la línea también se escribe para las sesiones que fallan.
Devolver solo el error del reset tras el push rechazado: se perdería el motivo. Que quien llama
cambie el resultado de la línea: habría dos sitios que lo deciden.
**Consecuencias:** quien llama mira `s.fail` y `s.quota` después de `land`, aunque `land` dé nil.
Con la parada, la sesión no deja línea, como en bash. Si no se ha podido traer, un `Cerrar` con
commits no sale como `sin esquema`: no se sabe si los tenía.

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
otra fase, y cada vuelta sin cuota añadiría un commit vacío a `issue-N`.
**Consecuencias:** una sesión fallida sin commits no deja rastro en `issue-N`: solo queda en la
telemetría y en el log.

## ADR-06 · En `fusionar`, «resuelto» lo decide `mergeInBox` con git después de `land`; `land` conserva su firma y lo propio de `fusionar` va por `turnCtx`

**Contexto:** tras `fusionar` hay que saber si el conflicto está resuelto, y manda git, no la
salida del agente. Se podía decidir dentro de
`land` («es donde se conoce lo traído»), pero `land` es común a todos los agentes, y lo que solo
usa `fusionar` (el commit de la rama de desarrollo, `devSHA`, y los ficheros con bloques de un
merge descartado, que lista la ronda `conflictos`) tendría que entrar y salir por algún sitio.
Además, el HEAD del que parte `decidir-fase` cambia si `fusionar` ha preparado el sandbox y ha
subido algo.
**Decisión** ([`devbranch.go`](/software-factory/engine/internal/factory/devbranch.go),
[`session.go`](/software-factory/engine/internal/factory/session.go)):
- `land` mantiene su firma. `devSHA` le entra por `turnCtx`, y los ficheros con
  bloques del merge que descarta por `badMerge` le salen por `turnCtx.blocks`, que solo escribe
  `land`.
- «Resuelto» lo decide `mergeInBox` después de `land`: no quedaba `MERGE_HEAD` y `devSHA` está
  dentro de lo subido. No hace falta saber `badMerge`: con el merge descartado, lo subido no
  contiene `devSHA`.
- Si git contradice a `fusionar`, va un WARN al log y el «por qué» de «conflicto sin resolver» en
  el informe es lo que ha visto git (merge a medias, bloques en tales ficheros), no el `motivo`
  del agente, que cree haberlo resuelto.
- Los HEAD de la vuelta viajan como valores: `bringDevBranch` devuelve el HEAD en que deja el
  sandbox (lo subido según el push, ADR-03 de `managers/workspace/ADR.md`), o `""` si no lo ha preparado, y solo entonces `work`
  llama a `prepareBox`.

**Alternativas descartadas:** decidir «resuelto» en `land`: `land`
tendría que devolver algo que solo usa `fusionar`. Devolver los ficheros con bloques en un tercer
valor o en un struct de `land`: cambiaría la firma de `land` y cargaría a `decidePhase`, `runPhase` y
`respond` con un valor que no usan. Guardar el HEAD del sandbox en un campo de `turnCtx`: caduca en
cuanto `decidePhase` sube algo, el mismo riesgo que evita ADR-03 de `managers/workspace/ADR.md`.
**Consecuencias:** `turnCtx` es por vuelta, así que `devSHA` y `blocks` no pasan a la
siguiente.

## ADR-07 · La red de seguridad de Terminado verifica `origin/issue-N` justo después de un `Fetch`, y la Verificación y la marca de `cerrar` llevan ese SHA

**Contexto:** al llegar a Terminado, `land` acaba de subir `issue-N` desde el host, y con la
respuesta del push perdida `origin/issue-N` del clon se queda viejo (ADR-03 de `managers/workspace/ADR.md`). El sandbox de la red
sale de una ref del clon, y la ronda `cerrar` propone fusionar un SHA concreto.
**Decisión:** `terminated` ([`finish.go`](/software-factory/engine/internal/factory/finish.go))
hace `Fetch`, lee el SHA de `refs/remotes/origin/issue-N` y pasa esa misma ref a la red, sin
otro `Fetch` en medio. La Verificación y la marca de la ronda `cerrar` llevan ese SHA, y los commits
y el diff de la ronda se sacan de él.
**Alternativas descartadas:** verificar el HEAD que devuelve `land` (`pushed`): `Prepare` parte de
una ref del clon, y lo que hay que verificar es `origin/issue-N`. Preparar la red sin `Fetch`: con la
respuesta perdida verificaría y propondría un SHA de antes de los commits de `decidir-fase`.
**Consecuencias:** si la persona sube a `issue-N` durante la vuelta, se verifican y se proponen
para cerrar commits que `decidir-fase` no ha visto. Es coherente, porque lo que se propone es
justo lo verificado, y la validez de `cerrar` (el SHA o un descendiente) se cumple igual. La red
sobre la rama de desarrollo con el squash local (`refs/heads/<rama>`) no necesita `Fetch`: esa ref
no viene de GitHub.

## ADR-08 · En la vuelta de respuesta, si existe `issue-N` lo dice GitHub antes del `Fetch`; sin ella no hay carpeta y la ronda no se recoge, salvo `fallos`, que mira `origin/<rama>`

**Contexto:** la vuelta de respuesta no crea `issue-N`: si no existe, la ronda no cuadra.
La vuelta trae el clon, busca la carpeta del issue y lee la ronda, pero la
carpeta se lee de `origin/issue-N` y falla sin ella. Hace falta saber si la rama existe sin que un
fallo del clon pase por «no existe»: eso acabaría en «Respuesta no recogida» y en Humano.
**Decisión** ([`respond.go`](/software-factory/engine/internal/factory/respond.go)):
- Se pregunta a GitHub con `IssueBranchExists` (de `managers/issues`) dentro de `infra`, y **antes** de `Fetch`, como al
  crear la rama (`BranchExists` → `Push` → `Fetch`, ADR-03 de `managers/workspace/ADR.md`). Así el clon tiene siempre la rama que GitHub
  ha dicho que existe, aunque alguien la cree entre las dos llamadas.
- Sin `issue-N` se salta solo la carpeta. El resto sigue su orden.
- Sin `issue-N`, `head` es `""` y el motivo es «`issue-<N>` ya no parte de <sha>, el commit de la
  ronda», en `dudas`, `cerrar` y `conflictos`. En `fallos`, `head` es `origin/<rama>`, sobre la que se
  abre esa ronda sin rama, y vale la regla «el SHA o un descendiente».

**Alternativas descartadas:**
- Tomar un error de `RevParse` del clon por «no existe»: un clon roto o `ErrLimit` acabarían en
  «Respuesta no recogida».
- `RemoteSHA`: da el SHA del remoto, no el del clon traído, que es el que se compara con la marca.
- `Fetch` antes de `IssueBranchExists`: si alguien crea la rama entre los dos, la carpeta se busca en una
  `origin/issue-N` que el clon no tiene y la vuelta acaba en `fallo`, que cuenta para `fallos_max`.
- Buscar la carpeta justo antes del agente: cambia el orden de la vuelta, que la busca antes
  de leer la ronda.

**Consecuencias:** queda la carrera al revés: si se borra `issue-N` entre `IssueBranchExists` y el `Fetch`
(que lleva `--prune`), la carpeta falla y la vuelta acaba en `fallo`. Solo la borran la persona o el
cierre del propio issue. Una ronda `fallos` sin `issue-N` llega sin carpeta: quien la aplique y la
necesite la saca de otro sitio. El fallo de varias carpetas de planes con una ronda `fallos` se trata
en ADR-20.

## ADR-09 · Si la vuelta de respuesta falla después de subir o de publicar, no se sigue ni se compensa: la vuelta siguiente no recoge la ronda

**Contexto:** `land` puede subir los commits de `respuestas-*` y fallar después (por ejemplo, al
devolver el sandbox al HEAD traído tras el push, ADR-04), o llegar la parada entre el push y el
comentario. Con `Pendiente`, también puede publicarse el comentario y fallar el movimiento.
**Decisión:** como en `decidePhase` y `runPhase`: si la sesión o `land` dan error, no se publica ni
se mueve nada, aunque haya commits subidos, y el error sube. Si falla el movimiento después de
publicar, el error sube igual.
**Alternativas descartadas:** publicar y mover igualmente con los commits que devuelve `land`:
sería distinto del resto del paquete, que con error no escribe nada más en GitHub.
**Consecuencias:** en `dudas`, con commits subidos, la vuelta siguiente da «Respuesta no recogida:
`issue-N` ha cambiado desde la ronda» y el issue va a Humano. Con `Pendiente` publicado y el
movimiento fallido, el issue se queda en Respondido con su sandbox, y la vuelta siguiente da «la
última ronda ya se aplicó» y lo lleva a Humano en vez de a Pendiente. En los dos casos la persona lo
mueve a mano. Lo mismo pasa con la parada entre el push y el comentario en `work`.

## ADR-10 · Con Cerrar, el sandbox de la respuesta lo borran el cierre y el descarte en su sitio del orden, no `answer`

**Contexto:** el sandbox de una vuelta de respuesta solo se queda con `Pendiente`; con `Cerrar` se
borra siempre. `answer` lo borraba al acabar, después de aplicar la respuesta.
Pero el cierre y el descarte tienen su propio orden, con el sandbox borrado antes de pasar a Hecho y
el issue cerrado lo último, y la red del cierre que falla, la
ronda `conflictos` al cerrar y la ronda `fallos` de la fusión que no cuadra también acaban la vuelta.
**Decisión** ([`respond.go`](/software-factory/engine/internal/factory/respond.go),
[`finish.go`](/software-factory/engine/internal/factory/finish.go)): con `Cerrar` y con el descarte,
`answer` no borra el sandbox si no hay error. Lo borra cada salida en su sitio: `closeOut` antes de
Hecho y de `Close`, `closeNetFailed` después de mover a Pendiente, y `openRound` después de mover a
Humano. Con error lo sigue borrando `dropBox`. `answer` solo borra con `Humano`.
**Alternativas descartadas:** borrarlo en `answer` después de `closeIssue` o `discard`: ese `Remove`
iría después de cerrar el issue, que dejaría de ser lo último, y una caída entre los dos dejaría el
issue cerrado con su sandbox, sin cierre cortado que lo termine. Borrarlo dos veces (en su
sitio y otra vez en `answer`) contando con que `Remove` de un sandbox que ya no existe no falla: un
efecto más después de `Close` y una llamada a sbx sin motivo.
**Consecuencias:** toda salida nueva sin error de `closeIssue` o `discard` borra el sandbox ella
misma, en su sitio del orden. Si `closeOut` se corta antes de borrarlo, lo borra el cierre cortado
de la vuelta siguiente.

## ADR-11 · El cierre solo empieza otro intento con alguien que ha subido antes (`ErrRejected` o `workspace.ErrDevMoved`) y con el clon ya limpio

**Contexto:** el cierre hace hasta tres intentos si GitHub rechaza un push porque alguien ha subido
antes, a `issue-N` (con el merge en el host) o a la rama de desarrollo. El
push a `issue-N` va por `PushIssue` (con el merge en el host, `MergeOnHost`), que convierte el
rechazo en el `*infra.Failure` «push rechazado». Cada intento parte del clon en la rama de desarrollo igual
que `origin/<rama>`: si el anterior lo deja con el squash o con HEAD separado, el siguiente fusiona
sobre lo que no es. Además, el `Fetch` de después del push del merge (ADR-03 de `managers/workspace/ADR.md`) puede traer commits
que otro ha subido a la rama de desarrollo mientras tanto: el clon queda con una rama de desarrollo
que `issue-N` no tiene dentro, y la comprobación de la fusión subida no cuadraría.
**Decisión** ([`finish.go`](/software-factory/engine/internal/factory/finish.go),
[`session.go`](/software-factory/engine/internal/factory/session.go)):
- Solo pide otro intento un error que envuelve `git.ErrRejected` o `workspace.ErrDevMoved` (`workspace.Raced`).
  Todo lo demás acaba el cierre, también `*git.PushRefusedError`.
- `PushIssue` sigue sin reintentar, pero su `*infra.Failure` «push rechazado» envuelve además
  `git.ErrRejected`, para que el cierre lo reconozca sin duplicar el merge en el host. El push de la
  rama de desarrollo va por `PushBranch`, el mismo push dentro de `infra` (mira antes `RemoteSHA`)
  sin la conversión a `*infra.Failure`: el rechazo llega tal cual.
- Tras el merge en el host, el cierre mira que `origin/<rama>` está dentro de `origin/issue-N`; si
  no, es `workspace.ErrDevMoved`, otro intento. No envuelve `ErrRejected`: no es un push rechazado.
- La limpieza de un intento fallido (deshacer el squash, el `SwitchDev` del merge en el host) se une
  al error con `workspace.JoinCleanup`. Si la limpieza falla, el error deja de envolver `ErrRejected` y
  `workspace.ErrDevMoved` (no hay otro intento), y es un `*infra.Failure` con el motivo corto de la causa («push
  rechazado» o el de su `*infra.Failure`); los textos de los dos errores van solo en el mensaje.
- Tras tres intentos, el `*infra.Failure` «push rechazado 3 veces» envuelve el último error.

**Alternativas descartadas:**
- Reintentar con `errors.Join(causa, limpieza)`: `errors.Is` sigue viendo `ErrRejected` y el
  intento siguiente partiría de un clon a medio deshacer.
- Quedarse con el texto de la causa sin tipo (`errors.New(causa.Error())`): no se reintenta, pero se
  pierde el `*infra.Failure` y el motivo de la línea `fallo` es el texto entero, de varias líneas.
  `errorlint` no deja `%v` con un error.
- Un merge en el host propio del cierre que devuelva el rechazo sin convertir: duplica `MergeOnHost`.
- No mirar la rama de desarrollo tras el merge: la carrera acaba en una ronda `fallos` falsa con la
  fusión ya subida. Envolver `ErrRejected` en `workspace.ErrDevMoved`: no es un rechazo de GitHub.

**Consecuencias:** `workspace.Raced` solo se usa en el cierre: `land` y el merge en el host de la rama de desarrollo siguen sin reintentar
un rechazo, aunque su error envuelva ahora
`git.ErrRejected`. En ese merge, un push rechazado cuyo `SwitchDev` también falla sigue siendo el
`*infra.Failure` «push rechazado». Un intento con `workspace.ErrDevMoved` cuenta en los tres, y si es el último el
motivo sale «push rechazado 3 veces», que no es exacto; el texto del motivo solo habla de push
rechazados, y está por decidir si se cambia.

## ADR-12 · Un cierre cortado tras el push se reconoce por un `feat(#N)` posterior a la ronda, o por la rama de desarrollo, igual que `issue-N`; el SHA comprobado sale de esa comprobación y, si no cuadra, `issue-N` se conserva

**Contexto:** la vuelta de respuesta termina sin agente un cierre que se cortó después de subir la
fusión. Para verlo hay que saber que la fusión ya está en
la rama de desarrollo y que es la de `issue-N`. Mientras el issue espera a la persona (sobre todo
con rondas `fallos` encima, ADR-14) la rama de desarrollo puede avanzar con commits de otros. Y
`issue-N` solo se borra si sigue en el SHA comprobado al cerrar, que no
está guardado en ningún sitio: «Cerrado» solo lleva SHA cortos y no se puede publicar otra vez.
**Decisión** (`pushedClose` y `closeCommits` en
[`respond.go`](/software-factory/engine/internal/factory/respond.go), `finishClose` en
[`finish.go`](/software-factory/engine/internal/factory/finish.go)):
- Hay corte si en `Log(<SHA de la ronda>..origin/<rama>)` (con `HasCommit` antes, ADR-06 de `managers/workspace/ADR.md`) hay un
  `feat(#N)` y `origin/issue-N` es igual, sin contar la copia de la telemetría, **a cualquiera de
  esos `feat(#N)`** (del más nuevo al más viejo) **o a `origin/<rama>`**. Lo primero ve la fusión
  aunque la rama de desarrollo haya avanzado; lo segundo, aunque la persona haya llevado a la rama
  de desarrollo lo que subió a `issue-N` después del squash.
- El SHA comprobado es el de `origin/issue-N` leído en esa comprobación, también tras «Cerrado». Si
  no cuadra es `""`, e `issue-N` se conserva con un WARN en el log.
- `finishClose` recibe la fusión que anuncia «Cerrado» (la que cuadra, o el `feat(#N)` más nuevo si
  lo que cuadra es `origin/<rama>`), o `""` si ya está publicado: entonces empieza en el borrado de
  `issue-N`.
- Con el squash vacío en `closeIssue`, `pushedClose` ya es la comprobación de la fusión subida: no se repite
  la de después del push.

**Alternativas descartadas:**
- Comparar `origin/<rama>` entera con `issue-N`: un commit de otro en la rama de desarrollo tapaba
  el corte, y «Reintentar» mandaba a `work` un issue ya fusionado.
- Mirar solo el `feat(#N)` más nuevo: un `feat(#N)` hecho a mano después del squash tapaba el corte.
- Mirar solo los `feat(#N)`: no vería el caso de la persona que arregla la rama de desarrollo
  dejándola igual que `issue-N` (ADR-13).
- No borrar nunca `issue-N` al terminar un cierre cortado: quedaría en GitHub una rama ya fusionada
  en cada corte. Sacar el SHA del texto de «Cerrado»: solo lleva SHA cortos, y lo publicado no es
  una marca que se pueda comprobar. Borrarla sin comprobar: podría borrar commits que alguien subió
  después.

**Consecuencias:** si la persona cambia `issue-N` después del squash y no lleva el cambio a la rama
de desarrollo, no hay corte: la fusión subida ya no es la de `issue-N`, y «Reintentar» lleva el
issue a Pendiente. Tampoco lo hay si la persona borra `issue-N` antes de «Cerrado»: no hay con qué
comprobar. Si alguien sube a `issue-N` entre el corte y la vuelta siguiente, la rama se conserva y
«Cerrado», si ya estaba publicado, no lo dice: solo queda en el log.

## ADR-13 · La fusión subida cuadra si está en la historia de `origin/<rama>` y es igual que `issue-N`; si no, se abre la ronda `fallos` y la vuelta acaba en `bien`

**Contexto:** tras subir la fusión, el cierre la comprueba después de
un `Fetch` (ADR-03 de `managers/workspace/ADR.md`), que puede traer commits que otro ha subido a la rama de desarrollo justo
después. Si no cuadra, la fusión ya está en GitHub y se abre al momento la variante de la ronda
`fallos`. Una ronda `fallos` encima de una fusión que sí es la de `issue-N` es un
corte que la vuelta de respuesta termina con cualquier respuesta (ADR-12, ADR-14), y esa ronda
promete otra cosa: «Cerrarlo sin fusionar» y «Reintentar». Además, la línea final la escribe
`recordTurn`: con un `*infra.Failure` escribe `fallo` y, con `fallos_max` seguidos, abre la ronda `fallos`
(ADR-15).
**Decisión** (`checkClose` en [`finish.go`](/software-factory/engine/internal/factory/finish.go)):
- La fusión cuadra si el squash está en la historia de `origin/<rama>` (`Contains` de `workspace`: `HasCommit`
  antes de `IsAncestor`, ADR-06 de `managers/workspace/ADR.md`) y `ChangedFiles(squash, origin/issue-N)` solo tiene la copia de la
  telemetría, aunque la rama de desarrollo haya avanzado. Es el mismo criterio que reconoce el corte
  (ADR-12).
- La variante solo se abre si el squash ya no está en `origin/<rama>` (alguien la ha reescrito) o si
  `issue-N` ha cambiado. Se abre con `openRound`, con la marca en el SHA de `origin/issue-N` leído
  en la comprobación, y `checkClose` devuelve nil: la vuelta acaba en `bien`. No se deshace ni se
  cierra nada.

**Alternativas descartadas:**
- Pedir `HEAD` = `origin/<rama>` y comparar `origin/<rama>` con `issue-N`: un commit de otro subido
  justo después abría la ronda con la fusión bien, y la respuesta de la persona no servía de nada.
- Cambiar el texto de la ronda para decir que cualquier respuesta termina el cierre: la ronda se
  seguiría abriendo sin motivo.
- Respetar «Cerrarlo sin fusionar» antes de reanudar el corte cuando la última ronda es `fallos`:
  choca con que las rondas `fallos` no tapan un corte (ADR-14).
- Acabar en `fallo`: contaría para `fallos_max`, y con los fallos de antes `recordTurn` abriría una
  segunda ronda `fallos` encima de la que se acaba de abrir.

**Consecuencias:** `bien` no solo no cuenta: **pone a cero** la cuenta de fallos de antes, como la
vuelta de «Reintentar». La ronda deja el issue en Humano hasta que la persona responde. Queda un
caso en que la respuesta no cuenta: si la ronda se abrió porque `issue-N` cambió y la persona deja
después `issue-N` igual que la fusión, o lleva el cambio a la rama de desarrollo, la vuelta
siguiente termina el cierre como «Cerrado» marque lo que marque, también «Cerrarlo sin fusionar»,
porque la fusión ya está hecha. La plantilla lo avisa en ese caso. Con la rama de desarrollo
reescrita sin el squash no pasa: no hay `feat(#N)` y la respuesta se respeta.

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
la vuelta ya ha terminado. Su marca lleva el SHA de `issue-N`, y la vuelta
puede haber subido desde el host antes de fallar, con la respuesta del push perdida.
**Decisión** (`recordTurn` y `failuresRound` en
[`failures.go`](/software-factory/engine/internal/factory/failures.go)):
- `recordTurn` escribe primero la línea `fallo` y después, si la cuenta llega a `fallos_max`, abre
  la ronda con `openRound`, como todas las demás.
- Si no se puede abrir por algo del issue, lo apunta como ERROR y devuelve nil. Solo suben la parada
  y `infra.ErrWouldWait`, y `abandon` no escribe `cortada`, porque la línea final ya está.
- La marca lleva `RemoteSHA(issue-N)` y, si no existe (la persona la ha borrado),
  `RemoteSHA(<rama>)`, desde la que la vuelta siguiente la volverá a crear.

**Alternativas descartadas:** devolver el error de abrir la ronda: la vuelta ya tiene su línea final,
y la siguiente vuelta que falle lo vuelve a intentar, porque la cuenta sigue en `fallos_max` o más.
Sacar el SHA del clon: tras un push desde el host con la respuesta perdida, `origin/issue-N` del
clon se queda viejo (ADR-03 de `managers/workspace/ADR.md`).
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
la fusión subida del cierre (también con el squash vacío). Traer la rama de desarrollo a `issue-N` al
cerrar no cuenta: un cierre que falla antes del push sí lleva la frase.
**Alternativas descartadas:** deducir de los comentarios de GitHub si la respuesta ya se había
publicado: es otra lectura, y no ve los commits ni la fusión subidos. Ponerlo solo en las rondas que
aplica un agente (`dudas` y `cerrar`): una respuesta a `conflictos` o `fallos` que falla saldría sin
la frase.
**Consecuencias:** un efecto nuevo en GitHub al aplicar una respuesta tiene que vaciarlo. Si falla
«Reintentar», la ronda nueva dice que no se han aplicado las respuestas a la ronda `fallos` anterior.

## ADR-17 · `abandon` deja primero el clon y después para el sandbox de la vuelta en curso, sin el cerrojo del daemon, fuera de `infra` y sin `BoxErr`

**Contexto:** con la parada, `proc` mata `sbx exec`, pero lo que corre dentro del sandbox sigue
(ver [sbx](../../integraciones/sbx/sbx.md)). `abandon` tiene 2 minutos para todo: el clon (`CleanClone`), parar el
sandbox y la línea `cortada`. Con `infra.ErrQuota`, `Run` sigue con la vuelta siguiente sin pasar por
`Start`, así que el clon tiene que quedar limpio. Cuando corre `abandon`, la vuelta ya ha soltado el
cerrojo compartido del daemon.
**Decisión** (`abandon` en [`cleanup.go`](/software-factory/engine/internal/factory/cleanup.go)):
- El orden es `CleanClone` → `f.boxes.Stop` del sandbox de la vuelta en curso (`f.current`) → la
  línea `cortada` si la vuelta está abierta.
- El `Stop` va siempre que haya vuelta en curso: con la parada, con `infra.ErrQuota`, con `infra.ErrWouldWait` y
  con cualquier error de la vuelta.
- Va sin coger el cerrojo del daemon, fuera de `infra` y sin `BoxErr`: si falla, un WARN y nada más.
- `turn` vacía `f.current` cuando la vuelta acaba sin error, y `abandon` cuando acaba con error: una
  vuelta que acaba bien ya no está en curso.

**Alternativas descartadas:**
- El `Stop` primero: con sbx colgado se comería los 2 minutos y el clon se quedaría sin limpiar.
- Coger el cerrojo compartido: si otra factoría está reiniciando el daemon, esperaría a que acabe, y
  ese reinicio ya para el sandbox.
- Dentro de `infra` o con `BoxErr`: con la parada no se puede esperar, y un error que solo se apunta
  no necesita clase (como ADR-05 de `managers/sandboxes/ADR.md`).
- Parar solo con la señal: con `infra.ErrWouldWait` el Engine sale y lo de dentro seguiría en marcha.
- Vaciar `f.current` solo al empezar la vuelta: si la siguiente falla antes de elegir issue,
  `abandon` pararía el sandbox ocioso de la anterior.

**Consecuencias:** es otra excepción a ADR-03 de `managers/infra/ADR.md`, además del borrado del sandbox de la red (ADR-05 de `managers/sandboxes/ADR.md`).
`abandon` no sube nada de un sandbox: lo que quede lo tira el `Prepare` de la vuelta siguiente o la
limpieza del arranque (ADR-06 de `managers/sandboxes/ADR.md`).

## ADR-18 · Tras `fallos_max` fallos seguidos con el último una vuelta cortada por una caída, la vuelta no lanza nada y su fallo abre la ronda `fallos`

**Contexto:** una vuelta que tumba el Engine cada vez deja una `iniciada` sin final, que
`telemetry.ConsecutiveFailures` cuenta como fallo «vuelta cortada». Pero la ronda `fallos` solo la
abre `recordTurn` tras escribir una línea `fallo` (ADR-15), y una vuelta cortada nunca pasa por él:
el issue se repetiría para siempre, y ningún error debe dejar un issue repitiéndose para siempre.
**Decisión** (`afterCut` y `reasonAfterCut` en
[`failures.go`](/software-factory/engine/internal/factory/failures.go), llamada en `labeled` de
[`turn.go`](/software-factory/engine/internal/factory/turn.go)):
- `labeled`, después de `AddLabel` y antes de `work` o `respond` (así también antes de `resumeCut` y
  del tope), llama a `afterCut`.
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
  a … no se han aplicado» (`roundURL` solo lo pone `respond`, ADR-16); sin `issue-N`, la marca
  lleva la rama de desarrollo (ADR-15), aunque una ronda debería llevar un SHA de `issue-N`; si la
  ronda no llega a abrirse en esa vuelta, la línea `fallo` ya está y la vuelta siguiente lanza el
  agente: la abre la siguiente que falle o se caiga.

## ADR-19 · En `fusionar`, `bring` y `land` devuelven solo los commits de la sesión: el filtro lo hace `SessionCommits` de `workspace`, con dos `Log` y la resta en Go

**Contexto:** `bring` daba `Log(before..sha)`. Tras `fusionar`, con el merge hecho, eso incluye
todos los commits de la rama de desarrollo que no estaban en `issue-N`: en el caso del banco,
`feat(#22)`, `feat(#23)` y el commit que hay entre ellos. El informe de Fusionando los listaba en
`- **Commits**:` como si fueran de la sesión, y las líneas «commits subidos» y «commits de la sesión
descartados» del log de `land` los contaban. `land` devuelve los commits
para el comentario, y ADR-04 de `managers/workspace/ADR.md` ya trata como propio de `fusionar` solo lo que no llega tal cual de
la rama de desarrollo, con `ownFiles` calculado por `CheckMerge`.
**Decisión** (`SessionCommits` de
[`commits.go`](/software-factory/engine/internal/managers/workspace/commits.go), que llama `bring` en
[`session.go`](/software-factory/engine/internal/factory/session.go)): `bring` llama a
`f.ws.SessionCommits`, que da `before..sha` y, solo con `agent.Merge` (`devSHA` no vacío), le quita los SHA de
`Log(before..t.devSHA)`, los que llegan con el merge. Con los demás agentes es `before..sha` tal
cual. El primero de la lista es `sha`, así que `head(commits, before)` de `mergeInBox`
vale (ver [workspace](../../managers/workspace/workspace.md#reglas-al-traer-la-rama-de-desarrollo)).
**Alternativas descartadas:**
- Filtrar solo en `mergeInBox`, al componer el informe: `land` seguiría devolviendo, y su log
  contando, commits que no son de la sesión.
- `git log --first-parent`: escondería los commits de la sesión que estén en ramas laterales.
- `IsAncestor` de cada commit contra `devSHA`: una orden git por commit.
- Un método nuevo en `git.Repo`: la interfaz tiene 24 métodos, a uno del tope de 25 de
  `interfacebloat` para las interfaces de borde (ADR-02 de `comun/ADR.md`).
- `Log` variádico (`Log(ctx, revs ...string)`, con `before..sha ^devSHA`), que hace la exclusión en
  una sola orden git y daría los mismos commits: cambia la firma de `Log`.
  Si se cambia, se puede pasar a él sin cambiar
  lo que devuelve `bring`.
- Comprobar con un error que el primero de la lista es `sha`: protege de un estado que el flujo no
  puede producir (si `sha` fuera alcanzable desde `devSHA`, no habría habido conflicto).
**Consecuencias:** en `fusionar`, `SessionCommits` lanza dos `git log`. `hasCommits` es
`sha != before`, y el push, `discardCommits` y `landFailure` no usan la lista: el filtro no
cambia lo que se sube ni lo que se descarta, solo lo que se enseña y se cuenta. El banco de skills recibe los
commits ya filtrados y no filtra nada por su cuenta.

## ADR-20 · En la vuelta de respuesta, el fallo de varias carpetas de planes se aplaza hasta leer la ronda y solo se tolera con una ronda `fallos` válida

**Contexto:** `respond` calculaba la carpeta del issue antes de leer la ronda (ADR-08). Con dos
carpetas `<planes>/<N>-*` en `issue-N`, `findFolder` devolvía el fallo «varias carpetas de planes»
y la respuesta a una ronda `fallos` causada por ese mismo fallo no se leía nunca: cada vuelta de
respuesta fallaba, contaba para `fallos_max` y abría otra ronda `fallos` idéntica. La persona no
podía salir ni con «Cerrarlo sin fusionar» ni con «Falta algo en tu respuesta».
**Decisión** ([`respond.go`](/software-factory/engine/internal/factory/respond.go),
[`turn.go`](/software-factory/engine/internal/factory/turn.go)): extiende ADR-08, que ya salta la
carpeta cuando no existe `issue-N`.
- `respond` mantiene su orden (`BranchExists`, `Fetch`, la carpeta, `readRound`), pero el
  `*infra.Failure` de varias carpetas se aplaza hasta leer la ronda.
- Solo se tolera si la última ronda es `fallos` y vale: `t.folder` queda `""` y `t.folderFail`
  guarda el fallo. Con cualquier otra ronda (`dudas`, `cerrar`, `conflictos` o inválida) se devuelve
  el fallo como antes, sin lanzar nada. Un error de la carpeta que no sea ese `*infra.Failure` falla
  enseguida.
- Bajo `fallos` no necesitan la carpeta «Reintentar», «Falta algo en tu respuesta» ni el descarte
  (`ClosedBlock` admite `""`).
- `pushedClose` devuelve `t.folderFail` si hay un `feat(#N)` posterior a la ronda `cerrar`: sin
  carpeta no sabe qué copia de la telemetría ignorar, y «Reintentar» podría llevar a Pendiente un
  issue ya fusionado.
- Las vueltas de respuesta que fallan siguen contando para `fallos_max`; el bucle desaparece porque
  la respuesta a `fallos` ahora acaba en `bien`.

**Alternativas descartadas:**
- No llamar nunca a `findFolder` con una ronda `fallos`: se pierde la carpeta cuando es única.
- Leer la ronda antes de la carpeta: mueve el cálculo del sitio que fija el orden de la vuelta de
  respuesta, como ya se descartó en ADR-08.
- Una carpeta perezosa, `planFolder() (string, error)`: toca ocho sitios y obliga a `folder, _ :=`
  en `discard`.
- Tolerar solo si la ronda cortada de debajo no es `cerrar`: bloquearía un `cerrar` viejo cuyo
  resultado fue «Que la fábrica siga».
- Filtrar la copia de la telemetría por patrón en vez de por carpeta: sería un segundo criterio y
  obligaría a tocar `mergeDiff` para un caso casi imposible.
- Extender la excepción a `conflictos`: la salida ya existe por `fallos`.
- Dejar de contar las respuestas fallidas para `fallos_max`: volvería el riesgo de repetir un
  issue para siempre fuera de la cuenta de fallos.

**Consecuencias:** con «Cerrado» ya publicado y un `feat(#N)` posterior a la ronda, `pushedClose`
falla aunque `finishClose` no necesitara la carpeta. Con un cierre ya subido bajo la ronda `fallos`
y dos carpetas, la vuelta de respuesta falla hasta que la persona deje una sola carpeta en
`issue-N`.
