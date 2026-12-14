---
description: Por qué el git del Engine lanza y clasifica errores como lo hace, por qué solo escribe en local y lanza git sin ganchos ni fsmonitor, y qué se descartó.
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
**Decisión:** cada orden del paquete lleva `GIT_CONFIG_GLOBAL=/dev/null`,
`GIT_CONFIG_NOSYSTEM=1`, `GIT_CONFIG_PARAMETERS=` y `GIT_ASKPASS=` vacías, `GIT_TERMINAL_PROMPT=0`,
`LC_ALL=C` (los errores se clasifican por el texto de git) y en `GIT_CONFIG_*` la cabecera del token,
`core.excludesFile=/dev/null` y `core.attributesFile=/dev/null` (`~/.config/git/ignore` y
`attributes` se leen aunque se aísle la configuración). `GIT_CONFIG_GLOBAL` pide git ≥ 2.32.
[`gitmanager`](../gitmanager/gitmanager.md) lanza `git-manager.sh` con las mismas variables de
aislamiento, con `core.excludesFile` y `core.attributesFile` en `/dev/null`, porque la orden no se aísla por
sí sola.
**Alternativas descartadas:** neutralizar solo `credential.helper`: es una lista negra que no
acaba (ganchos, firma, `insteadOf`, `askPass`…).
**Consecuencias:** una opción de git que haga falta va en el entorno de la orden o con `-c`, nunca
en la configuración global. El proxy y la CA llegan igual por el entorno (`https_proxy`,
`GIT_SSL_CAINFO`). Con un git anterior a 2.32, `GIT_CONFIG_GLOBAL` se ignoraría sin avisar (la
máquina ya pide 2.38). Lo que lanza la verificación de `close` hereda el aislamiento de `git-manager.sh`.

## ADR-03 · Las variables heredadas que eligen repositorio se quitan del proceso al arrancar, y el paquete `git` se niega a lanzar git si quedan

**Contexto:** `proc` añade `Cmd.Env` a `os.Environ()`. Con `GIT_DIR`, `GIT_INDEX_FILE` y las demás
de `git rev-parse --local-env-vars` (más `GIT_NAMESPACE`) heredadas (un Engine o un `go test`
lanzado desde un gancho de git, un `rebase -x` o a mano), las órdenes van a ese repositorio y no
al clon. Pasó de verdad: un `go test` con `GIT_DIR` apuntando a agent-kit le escribió commits y le
vació el índice.
**Decisión:** `git.ClearInheritedRepo()` las quita con `os.Unsetenv` y devuelve sus nombres; la
llaman `main`, lo primero, y el `TestMain` de cada paquete que pruebe con git real. `workdir.runGit` da
un error sin clase con el nombre de la variable (nunca el valor) si alguna sigue puesta. Una
prueba compara la lista con la de `git rev-parse --local-env-vars`.
**Alternativas descartadas:** un campo `Unset` en `proc.Cmd`: cambia `proc` y no cubre a los helpers de
las pruebas ni a quien se olvide de ponerlo al lanzar algo que lanza git. Fijar `GIT_DIR` y `GIT_WORK_TREE` en cada orden: rompe `clone`. Vaciarlas
en el entorno de la orden: `GIT_DIR=` vacía rompe git. `env -u`: otra orden en medio y lo mismo
que el campo `Unset`. Solo documentarlo: ya pasó.
**Consecuencias:** un paquete nuevo con git real sin su `TestMain` falla en cuanto el paquete lanza git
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

## ADR-11 · «Nada se fuerza» se comprueba en `TestMain`, después de todas las pruebas

**Contexto:** hace falta una prueba que registre las órdenes del paquete durante
todas las pruebas de `git` con un `git` al principio del `PATH`, y falle si alguna fuerza algo.
**Decisión:** `TestMain` pone ese `git` (registra los argumentos de cada orden, separados por
NUL, y lanza el de verdad) y, si `m.Run` sale bien, `checkNothingForced` mira todas las órdenes:
`-f` (también dentro de un grupo como `-fd`), `--force*`, un argumento que empieza por `+`,
`branch -D` y `switch -C`. Lo que preparan las pruebas se
lanza con `realGit`, que no se registra.
**Alternativas descartadas:** un test que corra el último: Go no asegura el orden de los tests.
Un `proc.Runner` falso: `proc` no se falsea.
**Consecuencias:** una prueba nueva del paquete que prepare con git tiene que usar `setupGit`;
con `-run` solo se miran las órdenes de las pruebas lanzadas.

## ADR-12 · `Local` solo escribe en local: lo que toca el remoto, la rama de desarrollo o hace merges va por git-manager

**Contexto:** `git-manager.sh` crea las ramas de issue, les trae la base, las sube y las cierra, que es lo
que necesita la SF y también los skills `do-git-*`. Pero la SF necesita además clonar, traer, leer el
repositorio y tratar lo que un agente deja en el worktree de su issue, que no es genérico.
**Decisión:** `git.Local` solo clona, hace `fetch`, lee y escribe en local en la carpeta: el commit de
los restos (`CommitAll`), volver a un SHA (`ResetTo`, que nunca baja de `origin/<rama>`) y tirar los
cambios sin commitear (`Clean`). No tiene push ni merge: eso es de
[`gitmanager`](../gitmanager/gitmanager.md).
**Alternativas descartadas:** llevar las lecturas y la escritura local a git-manager: metía en él cosas
que solo usa la SF. Que `Local` tenga sus propios merges y push: dos códigos para lo mismo que la orden.
**Consecuencias:** lo que un worktree necesite del remoto se pide a `gitmanager`, salvo el `fetch`.

## ADR-13 · `Local` lanza git sin ganchos ni fsmonitor

**Contexto:** los agentes trabajan con el `.git` del worktree montado con escritura, y el host lanza git en
esa carpeta con el token en el entorno. Un gancho o un fsmonitor que quedaran en la configuración, o el
`core.hooksPath` que pone la instalación de las dependencias de un proyecto (que puede apuntar a una
carpeta del worktree), se ejecutarían en el host.
**Decisión:** el entorno de `Local` añade `core.hooksPath=/dev/null` y `core.fsmonitor=false` en
`GIT_CONFIG_*`, que mandan sobre `.git/config`.
**Alternativas descartadas:** confiar en que agent-sandbox monta `hooks` y `config` de solo lectura
(ADR-17 de [`agent-sandbox/ADR.md`](../../../agent-sandbox/ADR.md)): es una barrera contra accidentes, y no
cubre un `core.hooksPath` que apunte dentro del worktree.
**Consecuencias:** los ganchos del proyecto no corren en los commits de `CommitAll` y `CommitDir`. No corta lo demás que
git ejecuta por configuración (los filtros de `.gitattributes`), y `git-manager.sh`, que es quien sube y
fusiona, sí lanza ganchos y filtros: es un riesgo aceptado (ADR-13 de [`comun/ADR.md`](../../comun/ADR.md)).
