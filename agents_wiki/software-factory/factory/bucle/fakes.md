---
description: Cómo son los dobles de las pruebas del Engine (fakes.GitHub en memoria con las escrituras en orden y los errores inyectados por campos y por qué, el tablero borrado que se rehace como un proyecto nuevo, fakes.Sandboxes en lugar de agent-sandbox sobre el worktree de verdad, git-manager sin doble, los helpers de git, newTestEnv y refusePushes de factory), qué contrato tienen que seguir, qué no simulan y cómo se coge su mutex
---

# Los dobles de las pruebas

Están en [`internal/fakes`](/software-factory/engine/internal/fakes/doc.go), fuera de las capas:
los usan las pruebas de `factory` y las de `managers/issues`, `managers/workspace` e
`integraciones/gitmanager`, y solo los pueden importar los `*_test.go` (depguard y la prueba de
arquitectura lo vigilan, ver [las capas](/agents_wiki/software-factory/comun/arquitectura.md)). Son
dos, `fakes.GitHub` y `fakes.Sandboxes`, las dos herramientas que no se pueden usar de verdad en una
prueba: GitHub y las VM. `git`, `git-manager.sh`, `proc` y lo demás se prueban reales.

`newTestEnv`, `startEnv` y los helpers que se apoyan en los dobles son de las pruebas de `factory`
([`env_test.go`](/software-factory/engine/internal/factory/env_test.go) y los demás `*_test.go`
del paquete). Las pruebas de `factory` sí pueden importar las integraciones (ADR-06 de
[`comun/ADR.md`](/agents_wiki/software-factory/comun/ADR.md): la regla es solo para su código de
producción), y el entorno de las pruebas (`wiring.factory`, en `env_test.go`) arma los managers como
`main`.

## `fakes.GitHub`

Es `github.Client` en memoria (`NewGitHub()`).

- **En memoria**: `Issues[n-1]` es el issue n (un `fakes.Issue`, con el `github.Issue`, su
  `Status`, sus `Labels` y sus `Comments`). Las ramas no son de `github.Client`: son las del bare
  `origin` del entorno, y se miran con git real.
- **Se prepara** con los helpers (`AddIssue`, `PutCard`, `AddComment`) o con sus campos (`Perms`,
  `TokenAccount`, `Labels`, `CommentEditors`, `Ambiguous`, `BoardGone`). `PutCard` y `AddComment` son
  la persona en la web, moviendo la tarjeta o comentando: no cuentan como escritura del Engine.
- **`Calls` y `Writes`**: `Calls` apunta, en orden y con sus argumentos, cada llamada que llega a
  GitHub; `Writes`, solo las escrituras del Engine en los issues y sus tarjetas, una línea corta
  por escritura. Para comprobar el orden de los efectos se compara `Writes` entera. Una escritura
  que no cambia nada no se apunta, como en GitHub: `RemoveLabel` sin la etiqueta, `SetIssueStatus`
  con el mismo status o a un issue cerrado. Un comentario se apunta por su título, sin las marcas
  (`### Fase: …`).
- **Errores inyectados por campos, no por métodos**: `Errs[método]` es una cola de
  `fakes.Injected`; cada llamada a ese método saca la primera entrada. Las pruebas necesitan que
  una llamada concreta falle, y en GitHub también que la escritura se haga y la respuesta se pierda.
  Es una cola por método y no un solo error: así puede fallar la segunda llamada y no la primera.
  - `Injected{Err: e}`: la llamada falla sin hacer nada.
  - `Injected{Err: e, Lost: true}`: la escritura se hace (y se apunta en `Writes`) y la llamada
    devuelve `e`. Es la respuesta perdida: GitHub lo ha hecho y el Engine no lo sabe. En una
    lectura, `Lost` no cambia nada.
  - La clave es el nombre del método como texto: con una errata el error no sale nunca. Por eso
    una prueba que inyecta comprueba al final que la cola se ha gastado (`requireSpent`).
  - Un error inyectado solo se gasta si la llamada llega a GitHub: `Move` a una columna que no está
    en `b.Columns` falla antes, sin apuntarse en `Calls` ni sacar nada de la cola.
- **Los errores del tablero salen sin envolver**: el cliente real envuelve el
  `*github.BoardGoneError` con contexto («leer las tarjetas del tablero: …») y el fake no. Se
  reconocen con `errors.As`, nunca comparando el texto del error ni la línea del log.

## El tablero borrado

- `BoardGone = true` es la persona borrando el proyecto con el Engine en marcha: `Cards` y `Move`
  dan `*github.BoardGoneError` hasta el siguiente `EnsureBoard`. Entonces el `Board` que tiene el
  Engine deja de valer, y el código que rehace el tablero tiene que usar el nuevo.
- Ese `EnsureBoard` crea un proyecto nuevo, como hace GitHub: el número siguiente, ids nuevos de las
  columnas y ninguna tarjeta. Un `Board` de antes da también `*github.BoardGoneError`. No es un
  híbrido con ids nuevos y las mismas tarjetas: con él pasaría una prueba de un código que rehace el
  tablero sin guardar el `Board` nuevo.
- Una prueba que rehace el tablero tiene que usar el `Board` que devuelve `EnsureBoard` y contar con
  que las tarjetas hay que volver a añadirlas, que es lo que hace `Move`.
- No se modela un campo Status borrado y vuelto a crear dentro del mismo proyecto: no hace falta
  para probar cómo se rehace el tablero, y por eso un campo Status rehecho por separado no se puede
  probar con el fake.
- Con `Ambiguous`, `EnsureBoard` da `github.ErrAmbiguousBoard`.

## `fakes.Sandboxes`

Hace de `agent-sandbox.sh` sin VM (`NewSandboxes()`): es `sandboxes.Agents`, por debajo del
`sandboxes.Manager` real, así que sus reintentos se prueban con él.

- **El «agente» es el campo `Agent`** (`fakes.AgentFunc`). Recibe el `RunSpec` de la sesión y trabaja
  sobre `spec.Project`, que es el worktree de verdad, con git de verdad; lee su entrada de
  `spec.Mounts`. Devuelve un `RunResult` (`fakes.ClaudeOutput`, `Failed`, `TimedOut` o `Quota`), y
  `Run` le añade los commits que haya hecho y escribe el `result.json`. Corre sin el mutex cogido:
  puede mirar el fake mientras tanto. Con el contexto cancelado tiene que volver.
- **`Verify` es la verificación del proyecto**, un script de `sh` que corre de verdad en la carpeta
  que se verifica: con 0 pasa, con 3 es el plazo y con otro código falla. Lo usan `Exec` (la red de
  Terminado) y la orden de `VerifyCommand` (la que lanza `git-manager close`).
- **Como el de verdad**, una carpeta de resultados usada es un error de uso, un agente sin estado es
  infraestructura y la cuota, `sandboxes.ErrQuota`. `ReadExecResult` es el del adaptador real.
- **Errores**: `Errs[método]` es una cola de `error`, sin `Lost`, donde un `nil` deja pasar la
  llamada. Con un error en `VerifyCommand`, la orden que da no llega a dejar `result.json`, como una
  VM que no arranca. `Calls` apunta cada llamada.

## `git-manager.sh` no tiene doble

`fakes.GitManagerPath` da el `git-manager.sh` del kit
([`git-manager/`](/git-manager/README.md)), y salta la prueba si en la máquina no se puede lanzar
(pide bash 4 y git 2.38). Lo que una prueba necesita que le pase se consigue con ganchos de git en el
clon o en `origin`, o envolviendo el `proc.Runner` (ver [pruebas.md](pruebas.md)).

## Los helpers de git

`fakes.RunGit` lanza git en una carpeta con el entorno de las pruebas (sin la configuración de la
persona y con una identidad fija, ver [git](../../integraciones/git/git.md)) y `fakes.AgentCommit`
es el commit de un «agente» en su worktree.

## `newTestEnv` y `refusePushes` (de `factory`)

- **`newTestEnv`** monta en `t.TempDir()`:
  - `origin`, un bare que hace de GitHub para git, con `main` y `develop`, que llevan el skill
    `do-software-factory-build`;
  - `work`, el clon de la persona: lo que la persona sube se hace con un commit en `work` y un push;
  - el clon del Engine en `<carpeta_trabajo>/clon`, hecho con `workspace.Prepare`;
  - la configuración de la factoría, con el Brain `java-angular`.

  `startEnv` le añade `fakes.GitHub` y `fakes.Sandboxes` y arma la factoría con los managers como
  `main` (`wiring.factory`), así que una prueba puede poner algo encima de lo que la factoría lanza
  (`e.run.hook`, o `wrap` para apilar) sin cambiar la factoría.
- **`refusePushes`** pone en `origin` un hook `pre-receive` que rehúsa todo push con el mensaje que
  se le da, como una protección de rama: `git-manager` lo da como `*gitmanager.PushRefusedError`.
  Rehúsa también los de `work`, así que lo que tenga que subir la persona se sube antes.
  `refuseDeletes` solo rehúsa borrar ramas.
- El paquete `factory` tiene su `TestMain` con `git.ClearInheritedRepo()` (ver
  [git.md](../../integraciones/git/git.md)).

## Reglas al tocar los dobles

- **Siguen el contrato real, no el que conviene a la prueba**: un fake más permisivo deja pasar un
  `factory` o un manager que falla contra GitHub o `agent-sandbox`. En concreto:
  - los 404 que no son error: `Permission` da `none` y `RemoveLabel` da nil con cualquier 404 (ver
    [github.md](../../integraciones/github/github.md));
  - `OpenIssues` da los issues sin `Body`;
  - un issue que no existe da `*github.PermanentError` 404;
  - una columna que no está en `b.Columns` da `*github.PermanentError` 422 sin llamar a GitHub;
  - un comentario de más de 65 536 caracteres da `*github.PermanentError` 422 (el tope de la SF;
    GitHub admite algo más);
  - los códigos y los errores de `agent-sandbox` son los de su
    [contrato](/agents_wiki/agent-sandbox/contrato.md) y
    [agentsandbox](../../integraciones/agentsandbox/agentsandbox.md).

  Antes de cambiar un método del fake se lee el comentario del método en la interfaz y su página.
- **El retraso de las lecturas de GitHub no se simula**: en el fake, una lectura ve lo que se
  acaba de escribir. Una prueba de `factory` no detecta código que dé por hecho que una lectura ve
  la escritura de justo antes; eso se razona con
  [el retraso de las lecturas](../../integraciones/github/github.md#retraso-de-las-lecturas-después-de-escribir). Las
  pruebas de `Run` comprueban que espera `readDelay`, no que con él se lea lo escrito.
- **Un helper de un `_test.go` se añade con la primera prueba que lo usa**: sin ella, el linter
  `unused` falla.
- **`sync.Mutex` no es reentrante**: los métodos y los helpers (`AddIssue`, `PutCard`, `AddComment`)
  cogen `Mu` solos, y las funciones internas que dicen «se llama con mu cogido» no lo cogen. Un
  helper que llame a un método del fake con `Mu` cogido se queda bloqueado para siempre. Una prueba
  que toca los campos con el Engine en marcha en otra goroutine coge `Mu`.
- **Las variables de paquete** (`planningStatuses`, `gitEnv`) no se modifican nunca.
