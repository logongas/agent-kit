---
description: Qué hay que respetar al tocar Terminado y la red de seguridad (Fetch antes y el SHA verificado que lleva la marca de cerrar, Exists sin BoxErr al preparar la red, la línea de telemetría de la red solo de safetyNet)
---

# Terminado y la red de seguridad

La red de seguridad (`safetyNet`,
[`finish.go`](/software-factory/engine/internal/factory/finish.go)) se lanza en Terminado, sobre
`issue-N`, y al cerrar, sobre el squash local de la rama de desarrollo. Cuándo y cómo se borra su
sandbox está en
[`sandboxes`](/agents_wiki/software-factory/managers/sandboxes/sandboxes.md).

## Reglas al tocar Terminado y la red de seguridad

- **Antes de la red sobre `issue-N` va el `Fetch` del clon, y se verifica la ref `origin/issue-N` leída
  justo después, sin otro `Fetch` en medio** (ADR-07): la Verificación y la marca de `cerrar`
  llevan ese SHA, y los commits y el diff de la ronda salen de él, no de `origin/issue-N` releído
  ni del HEAD de `land`. La red sobre la rama de desarrollo con el squash local va sobre
  `refs/heads/<rama>` y no necesita `Fetch`.
- **Al preparar la red, el error de `Exists` va tal cual, sin `BoxErr`**: es la misma pregunta que
  haría `BoxErr`, y si falla, sbx no responde (infraestructura).
- **La línea de telemetría de la red la escribe solo `safetyNet`**, no `land`, y si falla `Append`
  queda un WARN, como la de una sesión. Su fase y su duración siguen a bash (ver
  [telemetry.md](../../protocolos/telemetry/telemetry.md)).
