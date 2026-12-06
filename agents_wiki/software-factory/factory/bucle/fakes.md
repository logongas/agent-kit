---
description: Cómo son los fakes compartidos de las pruebas del Engine (fakes.GitHub en memoria con las escrituras en orden y los errores inyectados por campos y por qué, el tablero borrado que se rehace como un proyecto nuevo, fakes.Sandboxes sobre git real, los helpers de git, newTestEnv y refusePushes de factory), qué contrato tienen que seguir, qué no simulan y cómo se coge su mutex
---

# Los fakes de las pruebas

Están en [`internal/fakes`](/software-factory/engine/internal/fakes/doc.go), fuera de las capas:
los usan las pruebas de `factory` y las de los managers `issues` y `sandboxes`, y solo los
pueden importar los `*_test.go` (depguard y la prueba de arquitectura lo vigilan, ver
[las capas](/agents_wiki/software-factory/comun/arquitectura.md)). Son los dos únicos fakes,
`fakes.GitHub` y `fakes.Sandboxes`: git, `proc` y lo demás se prueban reales. `newTestEnv`,
`startEnv` y los helpers que se apoyan en los fakes son de las pruebas de `factory`
([`env_test.go`](/software-factory/engine/internal/factory/env_test.go) y los demás `*_test.go`
del paquete).
Las pruebas de `factory` sí pueden importar las integraciones (ADR-06 de
[`comun/ADR.md`](/agents_wiki/software-factory/comun/ADR.md): la regla es solo para su código de
producción), y el entorno de las pruebas (`wiring.factory`, en `env_test.go`) arma los managers como `main` y pone `claude.Runner{}` en `Options.Runner` si la prueba no da otro.

## `fakes.GitHub`

Es `github.Client` en memoria (`NewGitHub(origin)`).

- **En memoria**: `Issues[n-1]` es el issue n (un `fakes.Issue`, con el `github.Issue`, su
  `Status`, sus `Labels` y sus `Comments`). Las ramas no están en el fake: son las del bare
  `Origin` del entorno, y `BranchExists` las mira con git real.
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
  - Un error inyectado solo se gasta si la llamada llega a GitHub: `SetColumn` con una columna que
    no está en `b.Options` falla antes, sin apuntarse en `Calls` ni sacar nada de la cola.
- **Los errores del tablero salen sin envolver**: el cliente real envuelve el
  `*github.BoardGoneError` con contexto («leer las tarjetas del tablero N: …») y el fake no. Se
  reconocen con `errors.As`, nunca comparando el texto del error ni la línea del log.

## El tablero borrado

- `BoardGone = true` es la persona borrando el proyecto con el Engine en marcha: `Cards`, `AddCard` y
  `SetColumn` dan `*github.BoardGoneError` hasta el siguiente `EnsureBoard`. Entonces todo lo que el
  Engine tiene del tablero (el `Board` y los items) deja de valer, y el código que rehace el tablero
  tiene que usar el `Board` nuevo.
- Ese `EnsureBoard` crea un proyecto nuevo, como hace GitHub: el número siguiente, ids nuevos de
  proyecto, campo y opciones, y ninguna tarjeta. Los items son `PVTI_<proyecto>_<issue>`, así que un
  item o un `Board` de antes dan también `*github.BoardGoneError`. No es un híbrido con ids nuevos y
  las mismas tarjetas: con él pasaría una prueba de un código que rehace el tablero sin guardar el
  `Board` nuevo.
- Una prueba que rehace el tablero tiene que usar el `Board` que devuelve `EnsureBoard` y contar con
  que las tarjetas hay que volver a añadirlas.
- No se modela un campo Status borrado y vuelto a crear dentro del mismo proyecto: no hace falta
  para probar cómo se rehace el tablero, y por eso un campo Status rehecho por separado no se puede
  probar con el fake.
- Con `Ambiguous`, `EnsureBoard` da `github.ErrAmbiguousBoard`.

## `fakes.Sandboxes`

Es `sandboxes.Sandboxes` (`NewSandboxes(t, repo, workspace)`).

- **Cada sandbox es git real**: una carpeta con `clon` (`Box.Dir`), un clon del clon del Engine (que
  hace de `/run/sandbox/source`), y `home` (`Box.Home`), donde `Copy` extrae su tar. Mientras está en
  marcha, `clon` es el remoto `sandbox-<nombre>` del clon del Engine, así que `FetchSandbox` de
  `workspace` es el real.
- **En marcha o parado, como sbx**: lo arranca cualquier orden que se lanza dentro (`Prepare`,
  `Copy`, `Run`, los métodos de git y `Wake`), y lo paran `Stop`, `RestartDaemon` y un `Run` que
  acaba con `TimedOut`. Parado, su remoto no está en el clon del Engine, y `Stop` y `Remove` no
  fallan si el remoto ya no está, como sbx real (ver [sbx](../../integraciones/sbx/sbx.md)).
- **El «agente» es el campo `Agent`** (`fakes.AgentFunc`). Recibe el clon, donde hace sus commits
  (`fakes.AgentCommit`), y `home`, donde lee lo que ha copiado `Copy` (`entrada.json`, los
  esquemas). Escribe la salida de claude con `fakes.ClaudeOutput` y devuelve el `sbx.Exit`. Corre
  sin el mutex cogido: puede mirar el fake mientras tanto. Un rebase a medias u otra rama sacada los
  deja él con git en el clon.
- **Antes de preparar un sandbox nuevo hace falta `SetTemplate`**, como en el real.
- **Los nombres salen de `sandboxes.IssueName` o `sandboxes.VerifyName` con
  `sandboxes.Prefix(config.Slug(repo))`**: `Prepare` rehúsa cualquier otro. Es una salvaguarda del fake, no del
  contrato: el `Prepare` real no mira el nombre.
- **Errores**: `Errs[método]` es una cola de `error`, sin `Lost`. `RemoveByHand` es la persona con
  `sbx rm`: desde entonces sus órdenes dan `sbx.ErrUnavailable` y `Exists` da false. `Daemon` es la
  cola de lo que da `DaemonNeedsRestart`.
- **Tiene sus propias pruebas con git real**, en
  [`sandboxes_test.go`](/software-factory/engine/internal/fakes/sandboxes_test.go).

## Los helpers de git

`fakes.RunGit` lanza git en una carpeta con el entorno de las pruebas (sin la configuración de la
persona y con la identidad que el Engine pone dentro de los sandboxes, ver
[git](../../integraciones/git/git.md)); `fakes.AgentCommit` es el commit de un «agente» en el clon de su
sandbox y `fakes.ClaudeOutput`, el stdout de una sesión de claude que acaba bien.

## `newTestEnv` y `refusePushes` (de `factory`)

- **`newTestEnv`** monta en `t.TempDir()`:
  - `origin`, un bare que hace de GitHub para git, con `main` y `develop`;
  - `work`, el clon de la persona: lo que la persona sube se hace con un commit en `work` y un push;
  - el clon del Engine, hecho con `git.Clone`;
  - la configuración de la factoría, con el Brain `java-angular`.

  `startEnv` le añade `fakes.GitHub` y `fakes.Sandboxes` y arma la factoría con los managers como
  `main` (`wiring.factory`), así que una prueba puede poner algo encima de lo que lanza git
  (`e.run.hook`) o de los sandboxes (`e.boxes.hook`) sin cambiar la factoría.
- **`refusePushes`** pone en `origin` un hook `pre-receive` que rehúsa todo push con el mensaje que
  se le da, como una protección de rama: el push del Engine da `*git.PushRefusedError`. Rehúsa
  también los de `work`, así que lo que tenga que subir la persona se sube antes.
- El paquete `factory` tiene su `TestMain` con `git.ClearInheritedRepo()` (ver
  [git.md](../../integraciones/git/git.md)).

## Reglas al tocar los fakes

- **Siguen el contrato real, no el que conviene a la prueba**: un fake más permisivo deja pasar un
  `factory` o un manager que falla contra GitHub o sbx. En concreto:
  - los 404 que no son error: `Permission` da `none`, `BranchExists` da false y `RemoveLabel` da
    nil con cualquier 404 (ver [github.md](../../integraciones/github/github.md));
  - un issue que no existe da `*github.PermanentError` 404;
  - un valor que no se conoce (una columna que no está en `b.Options`) da `*github.PermanentError`
    422 sin llamar a GitHub;
  - en los sandboxes, todo fallo envuelve `sbx.ErrUnavailable` salvo en `Run`, que da el código
    del agente en `Exit.Code` y `ErrUnavailable` solo si el sandbox no existe (ADR-02 de `integraciones/sbx/ADR.md`; ver
    [sbx](../../integraciones/sbx/sbx.md)).

  Antes de cambiar un método del fake se lee el comentario del método en la interfaz y su página.
- **El retraso de las lecturas de GitHub no se simula**: en el fake, una lectura ve lo que se
  acaba de escribir. Una prueba de `factory` no detecta código que dé por hecho que una lectura ve
  la escritura de justo antes; eso se razona con
  [el retraso de las lecturas](../../integraciones/github/github.md#retraso-de-las-lecturas-después-de-escribir). Las
  pruebas de `Run` comprueban que espera `readDelay`, no que con él se lea lo escrito.
- **Un helper de un `_test.go` se añade con la primera prueba que lo usa**: sin ella, el linter
  `unused` falla.
- **`sync.Mutex` no es reentrante**: los métodos y los helpers (`AddIssue`, `PutCard`, `AddComment`,
  `RemoveByHand`) cogen `Mu` solos, y las funciones internas que dicen «se llama con mu cogido»
  (y `CardOf`) no lo cogen. Un helper que llame a un método del fake con `Mu` cogido se queda
  bloqueado para siempre. Una prueba que toca los campos con el Engine en marcha en otra goroutine
  coge `Mu`.
- **Las variables de paquete** (`planningStatuses`, `gitEnv`) no se modifican nunca.
