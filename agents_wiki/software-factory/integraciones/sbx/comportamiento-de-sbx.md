---
description: "Cómo se comportan de verdad sbx 0.55, Docker 29 y git 2.53 dentro del sandbox, medido con las pruebas de integración y a mano: nombres, códigos y stdout de exec, SIGTERM, reglas de red, denegación de GitHub y la variable GH_TOKEN del sandbox, ls --json, almacén de skills, clon de --clone, sandboxes parados, clon del host vuelto a clonar, template ls, secret ls, aviso del daemon, sandbox-kit-assembled, save y load, tiempos y tamaños de la plantilla real y por qué ResetTo y AbortMerge son como son."
---

# Cómo se comporta de verdad sbx (integraciones/sbx)

Lo medido con sbx v0.55.0, Docker 29.10.1 y git 2.53 dentro del sandbox, con las pruebas de
integración y con órdenes a mano. Las reglas que salen de esto, en [sbx](/agents_wiki/software-factory/integraciones/sbx/sbx.md); cómo se prueba,
en [las pruebas](/agents_wiki/software-factory/integraciones/sbx/pruebas.md).

## Cómo se comporta de verdad sbx (v0.55.0)

Medido con las pruebas de integración y con órdenes a mano.

- **Nombres**: 63 caracteres como máximo (`create` con 64 falla al momento con rc 1, «sandbox name
  cannot exceed 63 characters»). La ayuda de `--name` dice además que cada parte entre puntos
  empieza y acaba en letra o número, así que un nombre no puede acabar en `-`, y que `default` está
  reservado. Es `maxName` en [`names.go`](/software-factory/engine/internal/managers/sandboxes/names.go).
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
  [`testdata/sbx-ls.json`](/software-factory/engine/internal/integraciones/sbx/testdata/sbx-ls.json), con
  rutas inventadas. Una vez, `sbx ls` enseñó «6h» de antigüedad en un sandbox de pocos minutos (el
  reloj o la zona horaria de sbx; sin confirmar).
- **Almacén de skills**: sin `--skills off` (por defecto es `readonly`), sbx monta uno compartido
  de solo lectura en `/home/agent/.claude/skills`, con los skills de la persona: `touch` da
  «Read-only file system» y `rm -rf` da «busy» (ADR-02 de `managers/sandboxes/ADR.md`).
- **El clon de `--clone`**:
  - está en la misma ruta que el workspace del host, sobre la rama sacada en el host;
  - su `origin` es `/run/sandbox/source`, no GitHub;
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
  `refs/sandboxes/<n>/*`. El Engine trae con `--refmap=` (ver [git](../git/git.md)).
- **`create … claude`** avisa de que «claude now ships as a kit» (el kit usa
  `docker.io/sbx/claude:latest`), aunque se le pase `-t docker/sandbox-templates:claude-code`, y
  tarda unos 8 s. El sandbox lleva la regla de red del kit, que desaparece sola con `sbx rm`.
- Cómo se comporta sbx cuando `proc` mata el grupo, en [proc](../../primitivas/proc/proc.md#cómo-se-comporta-de-verdad).

## Cómo se comportan de verdad la plantilla, el daemon y los secretos (sbx 0.55 y Docker 29)

Medido con sbx v0.55.0 y Docker 29.10.1, con las pruebas de integración y con la plantilla real.

- **sbx no ve las imágenes del Docker del host**: hay que hacer `docker image save` y
  `sbx template load`.
- **`sbx template ls --json`**: un array de objetos con `id`, `repository`, `tag`, `digest`,
  `flavor`, `created_at` (RFC 3339, UTC) y `size`. Hay un ejemplo en
  [`testdata/sbx-template-ls.json`](/software-factory/engine/internal/integraciones/sbx/testdata/sbx-template-ls.json),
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
  [`testdata/sbx-secret-ls.json`](/software-factory/engine/internal/integraciones/sbx/testdata/sbx-secret-ls.json).
- **`sbx version`** solo da la versión del cliente y no consulta el daemon: por eso
  `DaemonNeedsRestart` usa `sbx ls --json`.
- **El aviso de reinicio del daemon no se ha podido capturar** (haría falta actualizar sbx), y no
  se sabe si sale por stdout o por stderr.
  [`testdata/sbx-daemon-restart.stderr`](/software-factory/engine/internal/integraciones/sbx/testdata/sbx-daemon-restart.stderr)
  está reconstruido con los textos del binario de sbx 0.55 («… has been updated and needs to
  restart …», «daemon restart declined by user», «…; run sbx daemon restart»).
- **Dentro de un sandbox de la plantilla real**, `java -version` escribe antes en stderr «Picked up
  JAVA_TOOL_OPTIONS: -Dhttp.proxyHost=gateway.docker.internal …»: Java va por el proxy de sbx.

### La plantilla real

`software-factory-java-angular:<hash>`, construida con `BuildTemplate` desde el Brain:

- **Tiempos**: 1 min 16 s en total; `docker build --pull --no-cache` unos 37 s,
  `docker image save` 27 s y `sbx template load` 12 s. `Prepare` con ella, unos 17 s.
- **Tamaños**: 3,2 GB en Docker; en sbx, 3,3 GB al cargarla y 3,7 GB al crear el primer sandbox.
- **`proyecto.sh compilar` del `do-software-factory-build` de ejemplo** (Maven, `npm ci` y `ng build`) tarda unos
  35 s en un sandbox nuevo con ella.
- **Versiones medidas dentro**: Google Chrome 158, openjdk 25 y claude 2.1.337, cuyo
  `claude -p --help` lista `--json-schema`.

## Cómo se comporta git dentro del sandbox (2.53)

Lo que hace que `ResetTo` y `AbortMerge` sean como son (ADR-04):

- `merge --abort` y `cherry-pick --abort` salen con 128 si se ha cambiado un fichero que el merge
  trajo sin conflicto.
- `reset --hard` quita `MERGE_HEAD` y `CHERRY_PICK_HEAD`, pero **no `.git/sequencer`** (de una
  secuencia de cherry-pick o de un revert), y con ella `switch` se niega. La quita
  `cherry-pick --quit`.
- `rebase --abort` falla con un `git am` a medias, que también deja `rebase-apply`: entonces
  `am --abort`.
- Un rebase parado en un conflicto deja HEAD separado.
- `clean -dx` sin forzar no borra un repositorio git anidado.
