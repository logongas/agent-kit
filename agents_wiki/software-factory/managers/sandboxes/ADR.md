---
description: Por qué las ejecuciones en las VM se repiten y se suman como se hace y qué se descartó.
---

# Decisiones de sandboxes

Cada decisión lleva un número `ADR-NN` correlativo que no se reutiliza.

## ADR-09 · Cada intento de una ejecución usa la misma carpeta de resultados, vacía, y la del anterior se aparta a `-intento-N`

**Contexto:** `agent-sandbox.sh` exige que la carpeta de `--output` no exista o esté vacía. Una VM
que falla es un fallo de la infraestructura y la ejecución se repite, y lo que dejó el intento
fallido (`result.json`, la conversación, los logs) es lo que explica qué pasó.
**Decisión:** los reintentos van dentro de `Manager.Run` y `Manager.Exec`, y antes de cada intento
`keepPrevious` renombra la carpeta con contenido al primer `<carpeta>-intento-N` libre
(`/software-factory/engine/internal/managers/sandboxes/manager.go`). Quien lanza da una sola ruta y
encuentra en ella lo del último intento.
**Alternativas descartadas:**
- *Borrarla*: se pierde lo que explica el fallo.
- *Que `factory` repita la operación con una carpeta nueva cada vez*: tendría que saber de los
  reintentos, y el resultado y la telemetría de los intentos anteriores se perderían.

**Consecuencias:** una sesión o una red que ha fallado por la infraestructura deja varias carpetas.

## ADR-10 · El resultado de un `Run` repetido suma lo de todos los intentos

**Contexto:** la telemetría tiene una línea por sesión, cada intento gasta cuota y los commits de un
intento cortado se quedan en el worktree.
**Decisión:** `addAttempt`
(`/software-factory/engine/internal/managers/sandboxes/attempts.go`) suma la duración, los turnos,
los tokens, el coste, los permisos denegados y los subagentes, junta los commits y deja el resto
como lo da el último.
**Alternativas descartadas:**
- *Devolver solo el último*: el coste de la sesión sale por debajo del real y no se puede avisar de
  un commit de un intento anterior que no esté en la rama.
- *Una línea de telemetría por intento*: `factory` tendría que recibir el resultado de cada uno, y la
  tabla de «Cerrado» contaría como sesiones las que no lo son.

**Consecuencias:** `duration_ms` de la línea de una sesión es la suma de sus VM, sin las esperas
entre ellas.
