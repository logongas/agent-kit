---
description: Qué hay que respetar al tocar el paquete sandbox (--no-input, stdin solo en Copy, límite corto, ErrUnavailable en todo fallo salvo en Run, nunca un sandbox que no sea Ours, Prepare todo o nada, --skills off, Remove con el listado global, guiones de git sin forzar nada), cómo se comportan de verdad sbx 0.55 y git dentro del sandbox (nombres, códigos de exec, SIGTERM, reglas de red y denegación de GitHub, clon de --clone, sandboxes parados, aborts que fallan) y cómo se lanzan sus pruebas de integración.
---

# Los sandboxes del Engine (paquete sandbox)

Qué hace el paquete y por qué (envoltorio fino de sbx con `proc`, `TimedOut`, `ErrUnavailable` y
`Exists`, nombres y prefijo, `Prepare`, `Copy` y los guiones de git) está en arquitectura §3.11 y
§10, en especificación §8 y en [`doc.go`](/software-factory/engine/internal/sandbox/doc.go). Aquí
va lo que no se ve ahí. Cómo se preparan los secretos de sbx en la máquina, en
[entorno](entorno.md).

## Reglas al tocar el código

- **Toda orden lleva `--no-input`, stdin `nil` y un límite corto** (`cmdLimit`, en `short` de
  [`sandboxes.go`](/software-factory/engine/internal/sandbox/sandboxes.go)). Las excepciones:
  `Copy`, que pasa el tar por stdin con `sbx exec -i`, y `Run`, que lleva su propio límite. Tras
  una actualización sbx pregunta si reinicia su daemon y, sin `--no-input`, se queda esperando; con
  `--no-input`, una orden que necesita respuesta falla en vez de preguntar. Por eso lo que pida
  confirmación lleva su `--force` (`policy rm`, `rm`).
- **Todo fallo envuelve `ErrUnavailable`**, salvo con el `ctx` cancelado, que es una parada del
  Engine y sale sin él (`cliError` en
  [`errors.go`](/software-factory/engine/internal/sandbox/errors.go)). Entran los fallos del CLI de
  sbx, un JSON que no se puede leer y **cualquier código distinto de 0 de `Copy` y de los guiones
  de git**, también una salida de `GitState` que no se entiende (ADR-88 de [ADR.md](ADR.md)).
  Así `factory` pregunta siempre a `Exists` si es infraestructura o un fallo del issue.
  - **`Run` queda fuera**: el código de la orden de dentro vuelve en `Exit.Code`, sin error; solo
    el 125 o no poder lanzar sbx dan `ErrUnavailable` (arquitectura §3.11 y §6).
  - **`Prepare` falla sin `ErrUnavailable`** si no hay plantilla (`SetTemplate`) o si el sandbox
    con su nombre es de otro clon. Quien lo llama pasa igualmente todo error de `Prepare` por
    `Exists`.
- **Nunca se toca un sandbox que no sea de la factoría** (`Ours`: prefijo y primer workspace igual
  al clon, especificación §8.1). En la máquina puede haber sandboxes de la persona. `Prepare` lo
  comprueba antes de tocar uno que ya existe.
- **El sandbox se crea con `--skills off`** (especificación §8.2, ADR-87): sin la opción, dentro
  estaría el almacén de skills de la persona en vez de los del Brain.
- **`Prepare` es todo o nada** y nunca permite GitHub (especificación §8.2, ADR-91): si falla sobre
  un sandbox que acaba de crear, lo borra con `Remove`; a uno que ya existía solo le añade las
  reglas que le falten, que mira con `sbx policy ls <n> --json`; los hosts de GitHub de `red` se
  saltan y siempre se deniegan (`githubHosts` en
  [`prepare.go`](/software-factory/engine/internal/sandbox/prepare.go)).
- **`Remove` busca las reglas en el listado global** `sbx policy ls --json`, no en
  `policy ls <n>`, y solo hace `sbx rm` si el sandbox existe (ADR-84). Las reglas que no son
  `editable` son del kit de sbx y no se tocan. Las quita aunque sbx 0.55 ya las borre con `rm`
  (especificación §8.8).
- **`Stop` de un sandbox que no existe da `nil`** (ADR-84).
- **Los nombres salen siempre de `Prefix`, `IssueName` y `VerifyName`, y se leen con `ParseName`**:
  ni `factory`, ni la limpieza, ni los fakes conocen su forma (ADR-83). `Prefix` recorta siempre
  `<dueño>-<repo>` a 30 caracteres (especificación §8.1, arquitectura §3.11).
- El saneado de los nombres es una copia del de `config.Repo.Slug` (ADR-85): si cambia uno, se
  cambia el otro.
- En `Run`, el límite de dentro se redondea hacia arriba a segundos, como mínimo 1, y el del host
  es ese más 300 s (ADR-86).

### Al tocar los guiones de git

Los guiones son las constantes de [`clone.go`](/software-factory/engine/internal/sandbox/clone.go),
que `gitScript` lanza en la raíz del clon del sandbox.

- **Nunca `-f`**, ni siquiera el de `test`: por eso se usa `test -e` y `clean` va como
  `git -c clean.requireForce=false clean -dx`. Tampoco `--force*`, `+` en un refspec, `switch -C`
  ni `branch -D`. Lo comprueba `TestGitScriptsForceNothing` en
  [`clone_test.go`](/software-factory/engine/internal/sandbox/clone_test.go), también con opciones
  delante.
- **Los datos van siempre como argumentos posicionales** (`"$1"`…), nunca dentro del texto del
  guion.
- Los guiones van con `set -e`, y un `--abort` puede fallar: en `ResetTo` y `AbortMerge` cada uno
  lleva detrás, con `||`, lo que hace falta para seguir (ADR-90).
- Los commits que hace el Engine dentro (restos y merge) van con `--no-verify` (ADR-89).
- Un merge con conflicto sale con 1 y deja `MERGE_HEAD`: `StartMerge` no lo toma como error. Sin
  `MERGE_HEAD`, sí.

## Cómo se comporta de verdad sbx (v0.55.0)

Medido con las pruebas de integración y con órdenes a mano.

- **Nombres**: 63 caracteres como máximo (`create` con 64 falla al momento con rc 1, «sandbox name
  cannot exceed 63 characters»). La ayuda de `--name` dice además que cada parte entre puntos
  empieza y acaba en letra o número, así que un nombre no puede acabar en `-`, y que `default` está
  reservado. Es `maxName` en [`names.go`](/software-factory/engine/internal/sandbox/names.go).
- **Códigos de `exec`**: 124 es el `timeout` de dentro; 137, un `kill -9` dentro, también a través
  de `timeout` (no es un timeout); 127, que falta la orden; 125, que sbx no ha podido lanzarla (por
  ejemplo, «error: sandbox '<n>' not found»).
- **SIGTERM a `sbx exec` desde el host**: sbx sale con 1 («context canceled») y la orden **sigue
  viva dentro** hasta `sbx stop`. Por eso el límite va dentro con `timeout` y, tras pasar el del
  host, se para el sandbox. Ese caso no está probado con el `Run` real: habría que esperar el límite
  más 300 s.
- **Sandbox que no existe**: `stop`, `rm --force` y `policy ls <n>` fallan con rc 1 («not found»),
  igual que un fallo de verdad. `policy rm network --sandbox <n> --id <id>` no mira si existe:
  busca la regla en las de `<n>`.
- **Sandboxes parados**: se paran solos enseguida cuando nadie los usa, y un `exec` sobre uno
  parado lo arranca. El aviso «✓ sandbox <n> — started» va a stderr; el paquete solo lee stdout,
  así que no estorba.
- **Reglas de red**:
  - **La denegación de GitHub por sandbox funciona**: gana al `allow **` del propio sandbox y a los
    `allow` globales de sbx, que dejan pasar `github.com` y `**.github.com`. Sin ella, el sandbox
    sí llega a GitHub.
  - Lo denegado lo responde el proxy con `403 Forbidden` y «Blocked by local rule for
    api.github.com:443», pero **`curl -sS` sale con 0**: se reconoce por el texto, no por el
    código.
  - Un `allow` del mismo recurso que un `deny` del mismo sandbox falla con rc 1.
  - Una regla repetida sale con 0 («Already covered») y no se duplica.
  - sbx guarda los hosts en minúsculas: `Prepare` los compara así.
  - Un host inválido falla con rc 1 al momento.
  - El `allow` se guarda con `[tcp]` y el `deny` con `[tcp,udp]`.
  - `sbx rm` borra las añadidas con `--sandbox` y la del kit, y `policy allow --sandbox <n>` falla
    si `<n>` no existe: hoy no quedan reglas huérfanas y ese caso no tiene prueba real.
  - `policy rm` con `--no-input` y sin `--force` falla pidiendo `--force`.
  - La regla del kit tiene `editable: false`.
- **`ls --json`**: un array de objetos con `name`, `id`, `agent`, `status` (`running` o `stopped`),
  `last_used_at`, `mounts`, `workspaces` y `created_at`. Con `--clone`, `workspaces` es la ruta del
  host y el montaje es `<ws>:/run/sandbox/source:ro`. Hay un ejemplo en
  [`testdata/sbx-ls.json`](/software-factory/engine/internal/sandbox/testdata/sbx-ls.json), con
  rutas inventadas.
- **Almacén de skills**: sin `--skills off` (por defecto es `readonly`), sbx monta uno compartido
  de solo lectura en `/home/agent/.claude/skills`, con los skills de la persona: `touch` da
  «Read-only file system» y `rm -rf` da «busy» (ADR-87).
- **El clon de `--clone`**:
  - está en la misma ruta que el workspace del host, sobre la rama sacada en el host;
  - su `origin` es `/run/sandbox/source`, no GitHub (especificación §8.2);
  - `git fetch /run/sandbox/source <sha>` de un SHA alcanzable funciona: así trae el Engine lo que
    quiere dejar en el sandbox;
  - el `~/.gitconfig` de dentro ya trae `safe.directory`, un `excludesFile` (que ignora `.sbx`) y
    un `includeIf`. El Engine le añade su identidad con `git config --global`.
- **Remoto `sandbox-<n>` del clon del host**: `sbx stop` lo quita («is restored when the sandbox
  next starts») y `sbx exec` lo vuelve a poner; por eso existe `Wake`.
- **`rm` de un sandbox creado con `--clone`** avisa de que las ramas traídas se copian en
  `refs/sandboxes/<n>/*`. El Engine trae con `--refmap=` (ver [git](git.md)).
- **`create … claude`** avisa de que «claude now ships as a kit» (el kit usa
  `docker.io/sbx/claude:latest`), aunque se le pase `-t docker/sandbox-templates:claude-code`, y
  tarda unos 8 s. El sandbox lleva la regla de red del kit, que desaparece sola con `sbx rm`.
- Cómo se comporta sbx cuando `proc` mata el grupo, en [proc](proc.md#cómo-se-comporta-de-verdad).

## Cómo se comporta git dentro del sandbox (2.53)

Lo que hace que `ResetTo` y `AbortMerge` sean como son (ADR-90):

- `merge --abort` y `cherry-pick --abort` salen con 128 si se ha cambiado un fichero que el merge
  trajo sin conflicto.
- `reset --hard` quita `MERGE_HEAD` y `CHERRY_PICK_HEAD`, pero **no `.git/sequencer`** (de una
  secuencia de cherry-pick o de un revert), y con ella `switch` se niega. La quita
  `cherry-pick --quit`.
- `rebase --abort` falla con un `git am` a medias, que también deja `rebase-apply`: entonces
  `am --abort`.
- Un rebase parado en un conflicto deja HEAD separado.
- `clean -dx` sin forzar no borra un repositorio git anidado.

## Pruebas

- Las unitarias trabajan sobre salidas grabadas de `sbx ls --json` y `sbx policy ls --json`
  ([`testdata/`](/software-factory/engine/internal/sandbox/testdata/)) y sobre las funciones puras
  de nombres, errores y el texto de los guiones: no lanzan sbx.
- **Las de integración lanzan sbx de verdad** y llevan `//go:build integration` y `SF_IT_SBX=1`.
  Desde `/software-factory/`:

  ```bash
  SF_IT_SBX=1 go test -tags integration ./engine/internal/sandbox/...
  ```

  Tardan unos 122 s (la mayor parte, `TestPrepareIT`) y necesitan el daemon de sbx en marcha y la
  imagen `docker/sandbox-templates:claude-code` ya bajada (crean con `--pull never`).
- Solo crean sandboxes con el prefijo de prueba (`sfit-t20-<hash>-`), y cada uno registra su
  borrado al crearlo (`removeAtEnd`), así que al acabar no queda ninguno, tampoco sus reglas. **No
  hay que tocar los sandboxes de la persona** ni otras reglas de red: al comprobar a mano qué ha
  quedado, se mira solo lo que empieza por `sfit-`.
- **Git en el host**: los repositorios de prueba (un bare que hace de GitHub, un clon auxiliar que
  sube a él y el clon del Engine) van en `t.TempDir()`, con `GIT_CONFIG_GLOBAL=/dev/null` y
  `GIT_CONFIG_NOSYSTEM=1` para no leer la configuración de la persona
  ([`repos_integration_test.go`](/software-factory/engine/internal/sandbox/repos_integration_test.go)).
  El paquete lleva un `TestMain` con `git.ClearInheritedRepo`
  ([`main_test.go`](/software-factory/engine/internal/sandbox/main_test.go)), como pide
  [git](git.md).
- **Rehacer una rama en las pruebas sin forzar**: `push --delete` de la rama y volver a subirla.
- `go test ./...` y `golangci-lint run` no las ven. Que compilan y pasan el linter se comprueba con
  `go vet -tags integration ./...` y `golangci-lint run --build-tags integration` (ver
  [compilar y probar](compilar-y-probar.md#tests)).
