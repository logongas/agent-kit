---
description: Qué hay que respetar al tocar Terminado y la red de seguridad (Fetch y Pull antes y el SHA verificado que lleva la marca de cerrar, la copia limpia del clon en la que se prueba la rama, la orden de agent-sandbox exec que close lanza sobre el squash, cuándo un fallo de la red es infraestructura y su línea de telemetría)
---

# Terminado y la red de seguridad

La red de seguridad es `proyecto.sh verificar`, todas las pruebas del proyecto, en una VM nueva sin
agente. Se pasa dos veces ([`finish.go`](/software-factory/engine/internal/factory/finish.go)):

| Cuándo | Sobre qué | Cómo |
|---|---|---|
| `decidir-fase` da el issue por terminado (`terminated`) | El commit de la rama del issue, en una copia limpia y suelta del clon (`CopyBranch`) que se borra al acabar | `boxes.Exec`, es decir, `agent-sandbox.sh exec` |
| Al cerrar (`closeVerified`) | El squash sobre la rama de desarrollo, antes de subirlo | `git-manager close --verificar` con la orden de `boxes.VerifyCommand` (ADR-11 de [`comun/ADR.md`](/agents_wiki/software-factory/comun/ADR.md)) |

Si la primera falla, el issue sigue en el bucle sin moverse y no es un fallo de la vuelta: la
siguiente lee la salida en el comentario «Verificación». Si pasa, se abre la ronda `cerrar`. Si
falla la segunda, `close` no sube nada y el issue vuelve a Pendiente.

La salida de la última red queda en `issues/<N>/verificar.log`, y cada red tiene su carpeta de
resultados, `issues/<N>/verificar-<AAAAMMDD-HHMMSS>[-i]/`, porque `agent-sandbox.sh` no admite una
usada.

## Reglas al tocar Terminado y la red de seguridad

- **Antes de la red sobre la rama del issue van el `Fetch` del clon y `pullWorktree`, y se verifica
  la ref `origin/<rama del issue>` leída justo después, sin otro `Fetch` en medio** (ADR-07): la
  Verificación y la marca de `cerrar` llevan ese SHA, y los commits y el diff de la ronda salen de
  él, no de la ref releída ni del HEAD de `land`.
- **`close` da `ErrVerifyFailed` con cualquier código de la verificación**, también si la VM no ha
  llegado a arrancar. Por eso `closeVerified` lee el `result.json` de cada red (`netBroken`): si no
  se puede leer o su estado no es `completed`, `failed` ni `timeout`, es infraestructura, y
  `closeAttempt` repite con `infra` el intento entero.
- **La orden de la verificación es `sh .claude/skills/do-software-factory-build/proyecto.sh verificar`**
  (`verifyCommand`), con `sh` para no depender del bit de ejecución.
- **La línea de telemetría de la red la escribe solo `netLine`**, una por cada red que llega a
  acabar, no `land`, y si falla `Append` queda un WARN, como la de una sesión. Su fase es `Terminado`
  en la vuelta normal y `Respondido` en la de respuesta (ver
  [telemetry.md](../../protocolos/telemetry/telemetry.md)).
