---
description: Por qué el git del Engine lanza, clasifica errores y deshace merges como lo hace y qué se descartó.
---

# Decisiones del cliente de git

Cada decisión lleva un número `ADR-NN` correlativo que no se reutiliza.

## ADR-01 · El límite vencido de cualquier orden git es el centinela `git.ErrLimit`

**Contexto:** `proc.Run` da un error sin tipo cuando vence el límite (con `Result.LimitHit`), y
`classify` no ve el `Result`: `git` tenía que convertirlo en un error de infraestructura que
`classify` reconozca.
**Decisión:** un centinela `git.ErrLimit`, envuelto con la orden («git fetch --prune origin: pasó
el límite de 5m0s»), para todas las órdenes git, también las que hablan con el remoto. Se mira
antes que el texto de stderr o el código de salida: la salida de una orden cortada a medias no es
fiable. Un `Clone` o `Fetch` colgado da `ErrLimit`; uno que falla al momento por red,
`*RemoteError`, y `classify` toma los dos como infraestructura.
**Alternativas descartadas:** meterlo en `*RemoteError`: este es solo red o autenticación
y un merge local colgado no es red. Un tipo
`*LimitError`: no lleva ningún dato que no esté en el texto. Un error tipado en `proc`: se
descartó al hacer `proc`.
**Consecuencias:** se prueba con la función pura `cmdError` y el `proc.Result` del límite, sin
fakes de `proc` (no se falsea) ni esperar los 5 minutos. En el clon del arranque,
`*git.RemoteError` o `git.ErrLimit` es infraestructura (espera y reintenta).

## ADR-02 · El git del Engine no lee la configuración de la persona

**Contexto:** el Engine corre con el usuario de la persona. Su `~/.gitconfig` (en esta máquina,
`credential.helper=store`) o un `GIT_ASKPASS` heredado harían que, si GitHub rechaza el token, git
subiera con las credenciales de la persona; sus ganchos, `gpgsign`, `autocrlf` o `insteadOf`
cambiarían lo que hace git. No se toca la configuración global: ni se escribe ni
se lee.
**Decisión:** cada orden lleva `GIT_CONFIG_GLOBAL=/dev/null`, `GIT_CONFIG_NOSYSTEM=1`,
`GIT_CONFIG_PARAMETERS=` y `GIT_ASKPASS=` vacías, `GIT_TERMINAL_PROMPT=0`, `LC_ALL=C` (los errores
se clasifican por el texto de git) y `GIT_CONFIG_COUNT=3`: la cabecera del token,
`core.excludesFile=/dev/null` y `core.attributesFile=/dev/null` (`~/.config/git/ignore` y
`attributes` se leen aunque se aísle la configuración). `GIT_CONFIG_GLOBAL` pide git ≥ 2.32.
**Alternativas descartadas:** neutralizar solo `credential.helper`: es una lista negra que no
acaba (ganchos, firma, `insteadOf`, `askPass`…).
**Consecuencias:** una opción de git que haga falta va en el entorno de la orden o con `-c`, nunca
en la configuración global. El proxy y la CA llegan igual por el entorno (`https_proxy`,
`GIT_SSL_CAINFO`). Con un git anterior a 2.32, `GIT_CONFIG_GLOBAL` se ignoraría sin avisar (la
máquina ya pide 2.38).

## ADR-03 · Las variables heredadas que eligen repositorio se quitan del proceso al arrancar, y `Repo` se niega a lanzar git si quedan

**Contexto:** `proc` añade `Cmd.Env` a `os.Environ()`. Con `GIT_DIR`, `GIT_INDEX_FILE` y las demás
de `git rev-parse --local-env-vars` (más `GIT_NAMESPACE`) heredadas (un Engine o un `go test`
lanzado desde un gancho de git, un `rebase -x` o a mano), las órdenes van a ese repositorio y no
al clon. Pasó de verdad: un `go test` con `GIT_DIR` apuntando a agent-kit le escribió commits y le
vació el índice.
**Decisión:** `git.ClearInheritedRepo()` las quita con `os.Unsetenv` y devuelve sus nombres; la
llaman `main`, lo primero, y el `TestMain` de cada paquete que pruebe con git real. `repo.exec` da
un error sin clase con el nombre de la variable (nunca el valor) si alguna sigue puesta. Una
prueba compara la lista con la de `git rev-parse --local-env-vars`.
**Alternativas descartadas:** un campo `Unset` en `proc.Cmd`: cambia `proc` y no cubre `sbx` ni los
helpers de las pruebas. Fijar `GIT_DIR` y `GIT_WORK_TREE` en cada orden: rompe `clone`. Vaciarlas
en el entorno de la orden: `GIT_DIR=` vacía rompe git. `env -u`: otra orden en medio y lo mismo
que el campo `Unset`. Solo documentarlo: ya pasó.
**Consecuencias:** un paquete nuevo con git real sin su `TestMain` falla en cuanto `Repo` lanza git
con una variable heredada, pero sus helpers que lanzan git con `proc` no están protegidos. El log
del arranque apunta solo los nombres de las variables quitadas (`GIT_CONFIG_PARAMETERS` puede
llevar un token).

## ADR-04 · `ChangedFiles` va sin detección de renombrados

**Contexto:** con la detección de renombrados de git, un fichero movido sale en
`git diff --name-only` solo con su ruta nueva.
**Decisión:** `--no-renames`: un fichero movido sale con su ruta vieja y la nueva.
**Alternativas descartadas:** el comportamiento por defecto: quien mira los ficheros protegidos no
vería que uno sale de su sitio.
**Consecuencias:** un movimiento cuenta como un borrado y un alta.

## ADR-05 · `SwitchDev` no comprueba que el árbol esté limpio

**Contexto:** `SwitchDev` vuelve a la rama de desarrollo tirando lo que quede en HEAD separado.
**Decisión:** no comprueba antes que el árbol esté limpio; `git switch` falla solo si lo que hay
choca. Un merge a medias se deshace antes con `MergeAbort`.
**Alternativas descartadas:** exigir un árbol limpio: un HEAD separado sucio se quedaría sin salida,
porque `SwitchDev` es justo la forma de salir de él.
**Consecuencias:** quien deja un merge a medias tiene que llamar a `MergeAbort` antes de `SwitchDev`.
Un `SquashCommit` que falla tras el `merge --squash` no deja `MERGE_HEAD`: se deshace con
`ResetHard`.

## ADR-06 · `*RemoteError` se reconoce por el texto de stderr de git

**Contexto:** git sale con 128 tanto por un fallo de red o de autenticación como por casi
cualquier otro error, así que el código de salida no distingue un fallo de infraestructura.
**Decisión:** en las órdenes que hablan con el remoto, es `*RemoteError` si stderr trae
`unable to access '` (los errores de curl: conexión, DNS, TLS, HTTP 5xx), `Authentication failed
for '`, `could not read Username for '`, `could not read Password for '`, `RPC failed`,
`early EOF` o `the remote end hung up unexpectedly`, con `LC_ALL=C` (ADR-02). Lo demás, como un
`fetch` de una rama que no existe en el remoto, es un error sin clase.
**Alternativas descartadas:** el código de salida: es el mismo para todo.
**Consecuencias:** sin `LC_ALL=C` la clasificación falla en silencio; un texto nuevo de git que no
esté en la lista sale como error sin clase.

## ADR-07 · `ConflictMarkers` lee con `ls-tree` y `cat-file blob`, no con `git show rev:fichero`

**Contexto:** lo directo es leer cada fichero con `git show rev:fichero`. Los ficheros llegan de
`ChangedFiles`, así que pueden estar borrados en `rev`, y uno puede ser una carpeta. `git show`
sale con 128 tanto en esos casos como cuando `rev` no existe, y solo se separarían por el texto.
**Decisión:** un `git ls-tree -r -z <rev> -- <ficheros>` da el objeto de los que son ficheros en
`rev`, y cada uno se lee con `git cat-file blob <objeto>`. Lo que no sale (borrado o carpeta) no
tiene bloques; un `rev` que no existe es error, porque «sin bloques» daría por resuelto el
conflicto. Un bloque es una línea que empieza por `<<<<<<< `, después una `=======` y después
una que empieza por `>>>>>>> `; el `\r` del final de línea se ignora (CRLF).
**Alternativas descartadas:** `git show` fichero a fichero: obliga a clasificar errores por el
texto. `git cat-file --batch -Z`: una sola orden, pero pide git 2.42 y la máquina pide 2.38.
**Consecuencias:** una orden `cat-file` por fichero con objeto; `ls-tree` toma las rutas tal cual,
sin comodines.

## ADR-08 · Los extra de `SquashCommit` se añaden con `update-index --add` y se escriben con `os.Root`

**Contexto:** `SquashCommit` añade al commit los ficheros extra (la copia de la telemetría en la
carpeta del issue). `git add` sale con error si el `.gitignore` del proyecto ignora la ruta (por
ejemplo `*.jsonl`), y `git add -f` está prohibido (nada se fuerza): cada cierre de un
proyecto así fallaría. La carpeta del issue la crean los agentes, así que un enlace simbólico o
un `..` en ella podría llevar la escritura fuera del clon.
**Decisión:** se escriben con `os.Root` sobre la raíz del clon y se añaden con
`git update-index --add -- <rutas>`, que no mira los ignorados. «Nada que fusionar»
(`ErrEmptySquash`) se mira con `git diff --cached --quiet` justo después del `merge --squash` y
antes de escribir los extra.
**Alternativas descartadas:** `git add`: falla con una ruta ignorada. `git add -f`: fuerza.
`os.WriteFile` con la ruta unida a mano: un enlace en la carpeta del issue escribiría fuera.
**Consecuencias:** los extra solos nunca hacen un commit, y con `ErrEmptySquash` no queda nada
escrito. Con otro fallo tras el `merge --squash` no hay `MERGE_HEAD`: se deshace con `ResetHard`.

## ADR-09 · `PushRefusedError.Msg` sale de stderr entero, y los rechazos se miran antes que la red

**Contexto:** el mensaje de un `[remote rejected]` de GitHub (protección de rama, hook, scope
`workflow`) va en las líneas `remote:`, que llegan antes que la del rechazo y pueden ser muchas.
`proc.ExitError.Stderr` guarda solo las 20 últimas líneas. El texto de un hook lo escribe quien
quiere y puede llevar uno de los textos de red de ADR-06.
**Decisión:** `Push` lee `Result.Stderr` entero. `Msg` junta las líneas `remote:` sin el prefijo
ni el relleno del final y, detrás, el motivo entre paréntesis del `[remote rejected]`.
`ErrRejected` es `[rejected]` con `(non-fast-forward)` o `(fetch first)`. Los dos rechazos se
miran antes que los textos de red.
**Alternativas descartadas:** `ExitError.Stderr`: perdería el principio de un mensaje largo.
Mirar la red primero: un hook con «unable to access '» en su mensaje saldría como `*RemoteError` y
se reintentaría como infraestructura en vez de ser un fallo del issue.
**Consecuencias:** `Msg` puede tener varias líneas; quien lo publique lo trata como texto ajeno.

## ADR-10 · `DeleteRemoteBranch` borra `refs/heads/<rama>`, y una rama que ya no existe no es error

**Contexto:** `git push origin --delete <rama>` con el nombre corto: una etiqueta del mismo nombre
en GitHub haría la orden ambigua. Tiene que ser idempotente.
**Decisión:** `git push origin --delete refs/heads/<rama>`, sin opciones; si falla con
`remote ref does not exist` en stderr, no es error.
**Alternativas descartadas:** el nombre corto: choca con una etiqueta. Mirar antes con
`ls-remote` si existe: una orden más y una carrera entre las dos.
**Consecuencias:** sigue sin forzar nada; el texto se lee con `LC_ALL=C` (ADR-02).

## ADR-11 · «Nada se fuerza» se comprueba en `TestMain`, después de todas las pruebas

**Contexto:** hace falta una prueba que registre las órdenes de `Repo` durante
todas las pruebas de `git` con un `git` al principio del `PATH`, y falle si alguna fuerza algo.
**Decisión:** `TestMain` pone ese `git` (registra los argumentos de cada orden, separados por
NUL, y lanza el de verdad) y, si `m.Run` sale bien, `checkNothingForced` mira todas las órdenes:
`-f` (también dentro de un grupo como `-fd`), `--force*`, un argumento que empieza por `+`,
`branch -D`, `switch -C` y un `fetch sandbox-*` sin `--refmap=`. Lo que preparan las pruebas se
lanza con `realGit`, que no se registra.
**Alternativas descartadas:** un test que corra el último: Go no asegura el orden de los tests.
Un `proc.Runner` falso: `proc` no se falsea.
**Consecuencias:** una prueba nueva del paquete que prepare con git tiene que usar `setupGit`;
con `-run` solo se miran las órdenes de las pruebas lanzadas. No ve un `--refmap=+…`.
