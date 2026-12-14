---
description: Cómo se prueba el paquete github sin lanzar ninguna orden (el proc.Runner falso que comprueba argv, entorno, plazo y entrada y devuelve lo preparado, los ayudantes wantArgs y class) y dónde se prueba contra GitHub de verdad.
---

# Pruebas del adaptador de GitHub

Las órdenes de compilar y probar están en [compilar y probar](../../comun/compilar-y-probar.md); las
reglas del paquete, en [github.md](github.md).

## Con un `proc.Runner` falso

Ninguna prueba del paquete lanza `github-issue.sh`, `github-kanban.sh` ni `gh`: `New` recibe el
`fakeRunner` de
[`client_test.go`](/software-factory/engine/internal/integraciones/github/client_test.go).

- Cada prueba le da, en orden, lo que contesta a cada orden (`ok(stdout)`, `failed(código, mensaje)`, un
  límite vencido o una orden que no se puede lanzar), y una orden de más hace fallar la prueba.
- Apunta cada `proc.Cmd` y lo que lee de su entrada. `wantArgs` compara la orden y sus argumentos, sin
  el `--repo o/r --json` que llevan todas; así una prueba falla si cambia cómo se llama a la orden, no
  solo si cambia el resultado. `TestCommandEnvAndLimits` mira el entorno y los plazos, y que el token
  no va en argv.
- Los errores se comprueban con `class(err)`, que resume la clase tal como la ve `infra`
  ([`errors_test.go`](/software-factory/engine/internal/integraciones/github/errors_test.go)).
- **Los JSON y los mensajes preparados son los de las órdenes**: el adaptador se fía de ellos, y el
  falso acepta cualquiera. Al añadir un caso se copian de la orden (su código o sus tests), no se
  suponen.

Las pruebas de `factory` y de los managers no usan este paquete sino `fakes.GitHub`, que es un
`github.Client` en memoria (ver [los fakes](../../factory/bucle/fakes.md#fakesgithub)).

## Contra GitHub de verdad

El paquete no tiene pruebas `e2e`. Lo que depende de cómo responde GitHub es de las órdenes y lo
comprueba [`github/tests/e2e.sh`](/github/tests/e2e.sh), que se lanza a mano (ver
[pruebas de github/](../../../github/pruebas.md#la-prueba-contra-github-de-verdad-e2esh)). El adaptador
junto con el Engine se recorre en la
[prueba e2e del Engine](../../factory/main-y-e2e.md#prueba-del-engine-contra-github-agent-sandbox-y-claude-e2e).
