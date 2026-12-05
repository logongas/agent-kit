---
description: Qué hay que respetar al lanzar sbx desde el paquete sandbox (--no-input, sin entrada y con límite corto, ErrUnavailable salvo con ctx cancelado, nunca un sandbox que no sea Ours, Remove con el listado global, Stop de uno que no existe), cómo se comporta de verdad sbx 0.55 (nombres, códigos de exec, SIGTERM, sandboxes que no existen, reglas de red, ls --json, remoto sandbox-<n>, almacén de skills) y cómo se lanzan sus pruebas de integración.
---

# Los sandboxes del Engine (paquete sandbox)

Qué hace el paquete y por qué (envoltorio fino de sbx con `proc`, `TimedOut`, `ErrUnavailable` y
`Exists`, nombres y prefijo) está en arquitectura §3.11, en especificación §8 y en
[`doc.go`](/software-factory/engine/internal/sandbox/doc.go). Aquí va lo que no se ve ahí. Cómo se
preparan los secretos de sbx en la máquina, en [entorno](entorno.md).

## Reglas al tocar el código

- **Toda orden lleva `--no-input`, stdin `nil` y un límite corto** (`cmdLimit` en
  [`sandboxes.go`](/software-factory/engine/internal/sandbox/sandboxes.go)), salvo `Run`, que lleva
  el suyo. Tras una actualización sbx pregunta si reinicia su daemon y, sin `--no-input`, se queda
  esperando; con `--no-input`, una orden que necesita respuesta falla en vez de preguntar. Por eso
  lo que pida confirmación lleva su `--force` (`policy rm`, `rm`).
- **Todo error de sbx envuelve `ErrUnavailable`**, también un JSON que no se puede leer, para que
  `factory` pregunte a `Exists` si es infraestructura o un fallo del issue. La excepción es un
  `ctx` cancelado: es una parada del Engine, no infraestructura, y sale sin `ErrUnavailable`
  (`cliError` en [`errors.go`](/software-factory/engine/internal/sandbox/errors.go)).
- **Nunca se toca un sandbox que no sea de la factoría** (`Ours`: prefijo y primer workspace igual
  al clon, especificación §8.1). En la máquina puede haber sandboxes de la persona.
- **`Remove` busca las reglas en el listado global** `sbx policy ls --json`, no en
  `policy ls <n>`, y solo hace `sbx rm` si el sandbox existe (ADR-84 de [ADR.md](ADR.md)). Las
  reglas que no son `editable` son del kit de sbx y no se tocan. Las quita aunque sbx 0.55 ya las
  borre con `rm` (especificación §8.8).
- **`Stop` de un sandbox que no existe da `nil`** (ADR-84).
- **Los nombres salen siempre de `Prefix`, `IssueName` y `VerifyName`, y se leen con `ParseName`**:
  ni `factory`, ni la limpieza, ni los fakes conocen su forma (ADR-83). `Prefix` recorta siempre
  `<dueño>-<repo>` a 30 caracteres (especificación §8.1, arquitectura §3.11).
- El saneado de los nombres es una copia del de `config.Repo.Slug` (ADR-85): si cambia uno, se
  cambia el otro.
- En `Run`, el límite de dentro se redondea hacia arriba a segundos, como mínimo 1, y el del host
  es ese más 300 s (ADR-86).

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
- **Reglas de red**:
  - `sbx rm` borra las añadidas con `--sandbox` y la del kit, y `policy allow --sandbox <n>` falla
    si `<n>` no existe: hoy no quedan reglas huérfanas y ese caso no tiene prueba real;
  - `policy rm` con `--no-input` y sin `--force` falla pidiendo `--force`;
  - la regla del kit tiene `editable: false`.
- **`ls --json`**: un array de objetos con `name`, `id`, `agent`, `status` (`running` o `stopped`),
  `last_used_at`, `mounts`, `workspaces` y `created_at`. Con `--clone`, `workspaces` es la ruta del
  host y el montaje es `<ws>:/run/sandbox/source:ro`. Hay un ejemplo en
  [`testdata/sbx-ls.json`](/software-factory/engine/internal/sandbox/testdata/sbx-ls.json), con
  rutas inventadas.
- **Almacén de skills**: sbx monta uno compartido de solo lectura en `/home/agent/.claude/skills`
  (opción `--skills`, por defecto `readonly`). Quien copie los skills del Brain a
  `~/.claude/skills` dentro del sandbox se lo encuentra ahí y no puede escribir en él.
- **Remoto `sandbox-<n>` del clon**: `sbx stop` lo quita («is restored when the sandbox next
  starts») y `sbx exec` lo vuelve a poner; por eso existe `Wake`. Un `exec` sobre un sandbox parado
  lo arranca y escribe «✓ sandbox <n> — started» en stderr, que se mezcla con la salida de la orden.
- **`rm` de un sandbox creado con `--clone`** avisa de que las ramas traídas se copian en
  `refs/sandboxes/<n>/*`. El Engine trae con `--refmap=` (ver [git](git.md)).
- **`create … claude`** avisa de que «claude now ships as a kit» (el kit usa
  `docker.io/sbx/claude:latest`), aunque se le pase `-t docker/sandbox-templates:claude-code`, y
  tarda unos 8 s. El sandbox lleva la regla de red del
  kit, que desaparece sola con `sbx rm`.
- Cómo se comporta sbx cuando `proc` mata el grupo, en [proc](proc.md#cómo-se-comporta-de-verdad).

## Pruebas

- Las unitarias trabajan sobre salidas grabadas de `sbx ls --json` y `sbx policy ls --json`
  ([`testdata/`](/software-factory/engine/internal/sandbox/testdata/)) y sobre las funciones puras
  de nombres y errores: no lanzan sbx.
- **Las de integración lanzan sbx de verdad** y llevan `//go:build integration` y `SF_IT_SBX=1`.
  Desde `/software-factory/`:

  ```bash
  SF_IT_SBX=1 go test -tags integration ./engine/internal/sandbox/...
  ```

  Tardan unos 26 s y necesitan el daemon de sbx en marcha y la imagen
  `docker/sandbox-templates:claude-code` ya bajada (crean con `--pull never`).
- Solo crean sandboxes con el prefijo de prueba (`sfit-t20-<hash>-`), y cada uno registra su
  borrado al crearlo, así que al acabar no queda ninguno, tampoco sus reglas. **No hay que tocar
  los sandboxes de la persona** ni otras reglas de red: al comprobar a mano qué ha quedado, se
  mira solo lo que empieza por `sfit-`.
- `go test ./...` y `golangci-lint run` no las ven. Que compilan y pasan el linter se comprueba con
  `go vet -tags integration ./...` y `golangci-lint run --build-tags integration` (ver
  [compilar y probar](compilar-y-probar.md#tests)).
