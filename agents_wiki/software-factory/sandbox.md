---
description: Qué hay que respetar al tocar el paquete sandbox (--no-input en sbx, stdin solo en Copy y en el tar de docker build, límite corto salvo en Run y en docker build, ErrUnavailable en todo fallo salvo en Run, también de docker y del tar de la imagen, nunca un sandbox que no sea Ours, Prepare todo o nada, --skills off, Remove con el listado global, guiones de git sin forzar nada, plantilla, daemon y secretos), cómo se comportan de verdad sbx 0.55, Docker 29 y git dentro del sandbox (nombres, códigos y stdout de exec, SIGTERM, reglas de red, denegación de GitHub y la variable GH_TOKEN del sandbox, clon de --clone, sandboxes parados, clon del host vuelto a clonar, aborts que fallan, template ls, secret ls, aviso del daemon, sandbox-kit-assembled, save y load, tiempos y tamaños de la plantilla real) y cómo se prueban con sbx y docker falsos y con integración.
---

# Los sandboxes del Engine (paquete sandbox)

Qué hace el paquete y por qué (envoltorio fino de sbx y de docker con `proc`, `TimedOut`,
`ErrUnavailable` y `Exists`, nombres y prefijo, `Prepare`, `Copy`, los guiones de git y
`BuildTemplate`) está en arquitectura §3.11 y §10, en especificación §8 y en
[`doc.go`](/software-factory/engine/internal/sandbox/doc.go). Aquí va lo que no se ve ahí. Cómo se
preparan los secretos de sbx en la máquina, en [entorno](entorno.md).

## Reglas al tocar el código

- **Ninguna orden lleva la terminal, toda orden de sbx lleva `--no-input` y, salvo tres, stdin
  `nil` y un límite corto** (`cmdLimit`, en `short` de
  [`sandboxes.go`](/software-factory/engine/internal/sandbox/sandboxes.go)). Las excepciones:
  - `Copy` pasa el tar por stdin con `sbx exec -i`;
  - `docker build` de `BuildTemplate` recibe por stdin el tar del contexto, montado en memoria
    desde el `fs.FS` y sin goroutine, y tiene un límite de 60 min (`buildLimit`). Un `Read` de la
    entrada que se bloquee cuelga `proc` aunque venza el límite (ver [proc](proc.md)), y las
    goroutines solo están en `proc`: por eso ni carpeta temporal ni `io.Pipe`;
  - `Run` lleva su propio límite.

  Tras una actualización sbx pregunta si reinicia su daemon y, sin `--no-input`, se queda
  esperando; con `--no-input`, una orden que necesita respuesta falla en vez de preguntar. Por eso
  lo que pida confirmación lleva su `--force` (`policy rm`, `rm`; en las pruebas, `template rm`). **Docker no tiene
  `--no-input`**: sus órdenes (`build`, `image save`) no llevan la terminal como entrada. Los
  límites, en ADR-97 de [ADR.md](ADR.md).
- **Todo fallo envuelve `ErrUnavailable`**, salvo con el `ctx` cancelado, que es una parada del
  Engine y sale sin él (`cliError` en
  [`errors.go`](/software-factory/engine/internal/sandbox/errors.go)). Entran los fallos del CLI de
  sbx **y de docker**, también su límite vencido, un JSON que no se puede leer, **cualquier código
  distinto de 0 de `Copy` y de los guiones de git**, también una salida de `GitState` que no se
  entiende (ADR-88), y **los fallos del tar de la imagen** en `BuildTemplate` (crearlo, cerrarlo y
  borrarlo, ADR-93). Qué cubre y su texto los decidió la persona (arquitectura §3.11 y §7). En los
  métodos que trabajan sobre un sandbox, `factory` pregunta a `Exists` si es infraestructura o un
  fallo del issue, con `boxErr` dentro de la operación de `infra` (ADR-112; ver
  [factory.md](factory.md)).
  - **`Run` queda fuera**: el código de la orden de dentro vuelve en `Exit.Code`, sin error; solo
    el 125 o no poder lanzar sbx dan `ErrUnavailable` (arquitectura §3.11 y §6).
  - **`Prepare` falla sin `ErrUnavailable`** si no hay plantilla (`SetTemplate`) o si el sandbox
    con su nombre es de otro clon. Quien lo llama pasa igualmente todo error de `Prepare` por
    `Exists`.
  - **`BuildTemplate` es infraestructura sin preguntar a `Exists`**: se llama sin issue elegido.
    Solo el fallo al montar el contexto desde el `fs.FS` sale sin `ErrUnavailable`, porque es del
    Brain y no de la máquina.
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

### Al tocar la plantilla, el daemon y los secretos

Están en [`template.go`](/software-factory/engine/internal/sandbox/template.go),
[`daemon.go`](/software-factory/engine/internal/sandbox/daemon.go) y
[`parse.go`](/software-factory/engine/internal/sandbox/parse.go).

- **`BuildTemplate` pasa la imagen a sbx con `docker image save` y `sbx template load`**, porque
  sbx no ve las imágenes del Docker del host. El tar de la imagen va en `tmpDir` y se borra
  siempre, también si algo falla. Su nombre sale del patrón `TemplateTar` (`plantilla-*.tar`), que
  se exporta porque un proceso muerto a mitad lo deja ahí: quien elige `tmpDir` lo usa para borrar
  esos restos (ADR-137 de [ADR.md](ADR.md)). Si se cambia el nombre del tar, se cambia la
  constante, no se escribe el patrón en otro sitio.
- **El tar del contexto conserva los modos del `fs.FS`**: con `embed` son 0444, así que un script
  de `plantilla/` se copia en el `Dockerfile` con `COPY --chmod` (ADR-94).
- **La plantilla se busca en `sbx template ls --json` con su nombre normalizado como Docker**
  (`imageRef`: `x:v1` es `docker.io/library/x` y `v1`; sin etiqueta, `latest`), nunca por sufijo
  (ADR-96).
- **`TemplateAge` da la edad de la imagen, no la de la carga**: una imagen vieja cargada hoy sale
  vieja. Con `docker build --no-cache`, que es como la construye `BuildTemplate`, es la de la
  construcción. Un `created_at` del futuro (reloj desfasado) da 0.
- **`DaemonNeedsRestart` lanza `sbx ls --json`** y solo si falla, sin límite vencido y con el `ctx`
  vivo, busca el aviso de reinicio en stdout y en stderr (ADR-95).
- **`RestartDaemon` para los sandboxes de todas las factorías de la máquina**: quien lo llama
  tiene el cerrojo exclusivo del daemon, que `sandbox` no coge. El daemon que arranca sbx sale del
  grupo de procesos de la orden, así que sobrevive al SIGKILL de `proc` (ver
  [proc](proc.md#cómo-se-comporta-de-verdad)).
- **`Secrets` solo da los secretos globales** (`sbx secret ls -g`, ADR-92) y solo lee su `name`.

## Cómo se comporta de verdad sbx (v0.55.0)

Medido con las pruebas de integración y con órdenes a mano.

- **Nombres**: 63 caracteres como máximo (`create` con 64 falla al momento con rc 1, «sandbox name
  cannot exceed 63 characters»). La ayuda de `--name` dice además que cada parte entre puntos
  empieza y acaba en letra o número, así que un nombre no puede acabar en `-`, y que `default` está
  reservado. Es `maxName` en [`names.go`](/software-factory/engine/internal/sandbox/names.go).
- **Códigos de `exec`**: 124 es el `timeout` de dentro; 137, un `kill -9` dentro, también a través
  de `timeout` (no es un timeout); 127, que falta la orden; 125, que sbx no ha podido lanzarla (por
  ejemplo, «error: sandbox '<n>' not found»).
- **`sbx exec` no mete nada suyo en stdout**: lo que sale por stdout es solo lo de la orden, así que
  se puede comparar byte a byte (el banco de skills compara así la `salida` de un caso). Sus avisos
  van a stderr.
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
    código. Con `curl -sS -o /dev/null -w '%{http_code}'` sale `403`.
  - **Medido dentro del sandbox de un issue** en un recorrido real, con la factoría de prueba (con
    `red: ["**"]`): `git ls-remote origin` responde «Blocked by local rule for github.com:443»
    con 403 y sale con 128; no hay `~/.config/gh` ni `~/.git-credentials`; `sbx secret ls` solo
    tiene el global `anthropic`; los `do-factory-*` están en `~/.claude/skills` y `entrada.json`
    en `/home/agent/factory`, fuera del clon. En las transcripciones de las sesiones de dos
    issues (31 ficheros) no hay ningún `git push`, ni `api.github.com`, ni órdenes `gh` o `curl`.
  - **Hay una variable de entorno `GH_TOKEN` de 40 caracteres que no es el token de la
    configuración** (se comparó sin imprimirla: ninguna coincidencia) y que la persona comparó con
    el token activo de `gh` de la máquina (por hashes) sin que coincidiera. Se toma por un marcador
    de sbx, **sin confirmar del todo**: no se sabe de dónde viene. No da acceso a GitHub porque la
    red lo bloquea; el código del Engine no define `GH_TOKEN` en ningún sitio (solo lo hace la e2e, para `gh` en el host).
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
  rutas inventadas. Una vez, `sbx ls` enseñó «6h» de antigüedad en un sandbox de pocos minutos (el
  reloj o la zona horaria de sbx; sin confirmar).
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
  next starts») y `sbx exec` lo vuelve a poner; por eso existe `Wake`. Los de los sandboxes en
  marcha siguen en el `.git/config`.
- **Clon del host vaciado y vuelto a clonar en la misma carpeta** (el arreglo del clon roto del
  arranque): el `.git/config` nuevo solo tiene `origin`, pero `Ours` sigue encontrando los sandboxes
  por la ruta del workspace, en marcha o parados, y `Stop` y `Remove` salen sin error con los dos:
  no lanzan git, solo `sbx ls`, `stop`, `policy` y `rm`.
- **`rm` de un sandbox creado con `--clone`** avisa de que las ramas traídas se copian en
  `refs/sandboxes/<n>/*`. El Engine trae con `--refmap=` (ver [git](git.md)).
- **`create … claude`** avisa de que «claude now ships as a kit» (el kit usa
  `docker.io/sbx/claude:latest`), aunque se le pase `-t docker/sandbox-templates:claude-code`, y
  tarda unos 8 s. El sandbox lleva la regla de red del kit, que desaparece sola con `sbx rm`.
- Cómo se comporta sbx cuando `proc` mata el grupo, en [proc](proc.md#cómo-se-comporta-de-verdad).

## Cómo se comportan de verdad la plantilla, el daemon y los secretos (sbx 0.55 y Docker 29)

Medido con sbx v0.55.0 y Docker 29.10.1, con las pruebas de integración y con la plantilla real.

- **sbx no ve las imágenes del Docker del host**: hay que hacer `docker image save` y
  `sbx template load`.
- **`sbx template ls --json`**: un array de objetos con `id`, `repository`, `tag`, `digest`,
  `flavor`, `created_at` (RFC 3339, UTC) y `size`. Hay un ejemplo en
  [`testdata/sbx-template-ls.json`](/software-factory/engine/internal/sandbox/testdata/sbx-template-ls.json),
  con nombres inventados.
  - El nombre se guarda normalizado: `x:v1` sale con `repository` `docker.io/library/x` y `tag`
    `v1`.
  - `created_at` es la fecha de creación de la imagen, no la de la carga.
  - El `id` de la imagen en sbx no es el de Docker.
- **`sbx template inspect`** solo funciona con `--cloud`: no sirve para las plantillas locales.
- **`sbx template rm`** pide confirmación: sin terminal va con `-f` (`--force`).
- **`sandbox-kit-assembled`**: al crear el primer sandbox con una plantilla, sbx le añade el kit de
  claude y deja una segunda etiqueta `docker.io/library/sandbox-kit-assembled:<hex>` sobre la misma
  imagen (mismo `id` y mismo `created_at`). sbx solo guarda la última: las anteriores desaparecen
  sin que nadie las borre. No hay que tocarlas.
- **`docker build --pull`** trae la base de Docker Hub si hay una más nueva y entonces mueve la
  etiqueta local de Docker (`docker/sandbox-templates:claude-code`). La plantilla de sbx con ese
  nombre no cambia.
- **`sbx secret ls -g --json`**: un objeto con `secrets` (cada uno con `scope`, `type`, `name` y
  `secret`), `custom_secrets`, `env_only_count` y `shadowed_services`. El campo `secret` es un
  estado (`(oauth configured)`), no la clave, y no se lee. Ejemplo en
  [`testdata/sbx-secret-ls.json`](/software-factory/engine/internal/sandbox/testdata/sbx-secret-ls.json).
- **`sbx version`** solo da la versión del cliente y no consulta el daemon: por eso
  `DaemonNeedsRestart` usa `sbx ls --json`.
- **El aviso de reinicio del daemon no se ha podido capturar** (haría falta actualizar sbx), y no
  se sabe si sale por stdout o por stderr.
  [`testdata/sbx-daemon-restart.stderr`](/software-factory/engine/internal/sandbox/testdata/sbx-daemon-restart.stderr)
  está reconstruido con los textos del binario de sbx 0.55 («… has been updated and needs to
  restart …», «daemon restart declined by user», «…; run sbx daemon restart»).
- **Dentro de un sandbox de la plantilla real**, `java -version` escribe antes en stderr «Picked up
  JAVA_TOOL_OPTIONS: -Dhttp.proxyHost=gateway.docker.internal …»: Java va por el proxy de sbx.

### La plantilla real

`software-factory-java-angular:<hash>`, construida con `BuildTemplate` desde el Brain:

- **Tiempos**: 1 min 16 s en total; `docker build --pull --no-cache` unos 37 s,
  `docker image save` 27 s y `sbx template load` 12 s. `Prepare` con ella, unos 17 s.
- **Tamaños**: 3,2 GB en Docker; en sbx, 3,3 GB al cargarla y 3,7 GB al crear el primer sandbox.
- **`proyecto.sh compilar` del `do-proyecto` de ejemplo** (Maven, `npm ci` y `ng build`) tarda unos
  35 s en un sandbox nuevo con ella.
- **Versiones medidas dentro**: Google Chrome 158, openjdk 25 y claude 2.1.337, cuyo
  `claude -p --help` lista `--json-schema`.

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

- Las unitarias trabajan sobre salidas grabadas de sbx (`ls`, `policy ls`, `template ls`,
  `secret ls` y el aviso de reinicio, en
  [`testdata/`](/software-factory/engine/internal/sandbox/testdata/)) y sobre las funciones puras
  de nombres, errores y el texto de los guiones: no lanzan el sbx de verdad.
- **La plantilla, el daemon y los secretos se prueban con un sbx y un docker falsos**:
  [`fakebin_test.go`](/software-factory/engine/internal/sandbox/fakebin_test.go) pone un guion con
  esos nombres por delante en el `PATH` y los lanza con el `proc` real, porque la arquitectura no
  admite fakes de `proc`. El guion apunta las órdenes que recibe, guarda la entrada si el último
  argumento es `-` y responde con la salida y el código que le pida la prueba.
- **`RestartDaemon` nunca se prueba de verdad**: pararía los sandboxes de toda la máquina, también
  los de la persona. Solo tiene la prueba con el sbx falso, y `TestDaemonIT` solo lee.
- **Las de integración lanzan sbx de verdad** y llevan `//go:build integration` y `SF_IT_SBX=1`.
  Desde `/software-factory/`:

  ```bash
  SF_IT_SBX=1 go test -tags integration ./engine/internal/sandbox/...
  ```

  Tardan unos 165 s (la mayor parte, `TestPrepareIT`, y unos 42 s `TestTemplateIT`) y necesitan
  el daemon de sbx en marcha, docker y la imagen `docker/sandbox-templates:claude-code` ya bajada
  (crean con `--pull never`). `TestSecretsIT` espera el secreto global `anthropic`.
- Solo crean sandboxes con el prefijo de prueba (`sfit-t20-<hash>-`), y cada uno registra su
  borrado al crearlo (`removeAtEnd`), así que al acabar no queda ninguno, tampoco sus reglas. **No
  hay que tocar los sandboxes de la persona** ni otras reglas de red: al comprobar a mano qué ha
  quedado, se mira solo lo que empieza por `sfit-`.
- **La plantilla de prueba se borra al acabar**: `TestTemplateIT` construye una mínima con el
  prefijo `sfit-t22-plantilla:` y registra antes de construirla (`removeTemplateAtEnd`) su borrado
  de sbx (`template rm --force`) y de Docker, que comprueba que ya no está. Las demás plantillas e
  imágenes no se tocan.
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
