---
description: "Cómo se prueba el cliente de sbx y de docker: unitarias sobre salidas grabadas, sbx y docker falsos para la plantilla, el daemon y los secretos, la integración con sbx de verdad (SF_IT_SBX=1, tiempos, requisitos, solo sandboxes sfit-, borrado de cada recurso al crearlo), git del host en las pruebas y cómo se comprueba que compilan y pasan el linter."
---

# Pruebas del cliente de sbx y de docker (integraciones/sbx)

Cómo se prueba el paquete [sbx](/agents_wiki/software-factory/integraciones/sbx/sbx.md), en
[`/software-factory/engine/internal/integraciones/sbx/`](/software-factory/engine/internal/integraciones/sbx/), y, de lo que hace
`managers/sandboxes` sobre él, lo que necesita sbx de verdad (ver
[sandboxes](/agents_wiki/software-factory/managers/sandboxes/sandboxes.md)).

## Pruebas

- Las unitarias trabajan sobre salidas grabadas de sbx (`ls`, `policy ls`, `template ls`,
  `secret ls` y el aviso de reinicio, en
  [`testdata/`](/software-factory/engine/internal/integraciones/sbx/testdata/)) y sobre las funciones puras
  de nombres, errores y el texto de los guiones: no lanzan el sbx de verdad.
- **La plantilla, el daemon y los secretos se prueban con un sbx y un docker falsos**:
  [`fakebin_test.go`](/software-factory/engine/internal/integraciones/sbx/fakebin_test.go) pone un guion con
  esos nombres por delante en el `PATH` y los lanza con el `proc` real, porque `proc` no se falsea. El guion apunta las órdenes que recibe, guarda la entrada si el último
  argumento es `-` y responde con la salida y el código que le pida la prueba.
- **`RestartDaemon` nunca se prueba de verdad**: pararía los sandboxes de toda la máquina, también
  los de la persona. Solo tiene la prueba con el sbx falso, y `TestDaemonIT` solo lee.
- **Las de integración lanzan sbx de verdad** y llevan `//go:build integration` y `SF_IT_SBX=1`.
  Están en dos paquetes: `integraciones/sbx` (`TestSandboxesIT`, `TestMissingIT`, `TestSecretsIT` y
  `TestDaemonIT`) y `managers/sandboxes` (`TestPrepareIT`, `TestPrepareRollbackIT`,
  `TestSafetyNetIT`, `TestNameLimitIT` y `TestTemplateIT`, que usa el cliente de sbx y de docker de
  verdad). Desde `/software-factory/`:

  ```bash
  SF_IT_SBX=1 go test -tags integration ./engine/internal/integraciones/sbx/... ./engine/internal/managers/sandboxes/...
  ```

  Tardan minutos (la mayor parte, `TestPrepareIT` y `TestTemplateIT`, que construye una plantilla) y necesitan
  el daemon de sbx en marcha, docker y la imagen `docker/sandbox-templates:claude-code` ya bajada
  (crean con `--pull never`). `TestSecretsIT` espera el secreto global `anthropic`.
- Solo crean sandboxes con el prefijo de prueba (`sfit-t20-sbx-` en `sbx` y `sfit-t20-<hash>-` en
  `managers/sandboxes`, distintos para que los dos paquetes, que `go test` lanza a la vez, no
  choquen), y cada uno registra su borrado al crearlo (`removeAtEnd`), así que al acabar no queda ninguno, tampoco sus reglas. **No
  hay que tocar los sandboxes de la persona** ni otras reglas de red: al comprobar a mano qué ha
  quedado, se mira solo lo que empieza por `sfit-`.
- **La plantilla de prueba se borra al acabar**: `TestTemplateIT` construye una mínima con el
  prefijo `sfit-t22-plantilla:` y registra antes de construirla (`removeTemplateAtEnd`) su borrado
  de sbx (`template rm --force`) y de Docker, que comprueba que ya no está. Las demás plantillas e
  imágenes no se tocan.
- **Git en el host**: los repositorios de prueba (un bare que hace de GitHub, un clon auxiliar que
  sube a él y el clon del Engine) van en `t.TempDir()`, con `GIT_CONFIG_GLOBAL=/dev/null` y
  `GIT_CONFIG_NOSYSTEM=1` para no leer la configuración de la persona
  ([`repos_integration_test.go`](/software-factory/engine/internal/managers/sandboxes/repos_integration_test.go),
  de `managers/sandboxes`). Ese paquete lleva un `TestMain` con `git.ClearInheritedRepo`
  ([`main_test.go`](/software-factory/engine/internal/managers/sandboxes/main_test.go)), como pide
  [git](../git/git.md).
- **Rehacer una rama en las pruebas sin forzar**: `push --delete` de la rama y volver a subirla.
- `go test ./...` y `golangci-lint run` no las ven. Que compilan y pasan el linter se comprueba con
  `go vet -tags integration ./...` y `golangci-lint run --build-tags integration` (ver
  [compilar y probar](../../comun/compilar-y-probar.md#tests)).
