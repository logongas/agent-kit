---
description: La vuelta de la fábrica (arranque, bucle, sesiones, Terminado y red de seguridad, vuelta de respuesta, cierre y descarte, elección del issue) y cómo se prueba (lo medido en un recorrido real, los fakes y los helpers de las pruebas del paquete factory, con los fakes de `internal/fakes`)
---

# El bucle y la vuelta de la fábrica (paquete factory)

Páginas del tema:

- [arranque.md](arranque.md): qué hay que respetar del arranque (`Start`) en lo que es de la vuelta, es decir, que un error del issue espera con el backoff de `infra`.
- [bucle-y-vuelta.md](bucle-y-vuelta.md): las reglas de `Run` y de la vuelta: etiqueta en el `defer`, `abandon`, `f.current`, línea final con `recordTurn`, `afterCut`, ronda `fallos`, tope, espera entre vueltas y `stopped`.
- [escrituras-en-github.md](escrituras-en-github.md): en qué orden usa la vuelta lo que escribe en GitHub (comentar después de subir, `Fetch` tras un push desde el host, commits de los comentarios, commit vacío) y dónde está cada regla.
- [sesiones.md](sesiones.md): `runAgent`, `runInBox` y `land`: la línea de la sesión, «sin esquema», qué devuelve `land` con error, el `*infra.Failure` frente a la cuota, motivo y resultado, y lo que guarda `turnCtx`.
- [terminado-y-red.md](terminado-y-red.md): Terminado y la red de seguridad: `Fetch` y el SHA verificado, `Exists` sin `BoxErr` y la línea de telemetría de la red.
- [vuelta-de-respuesta.md](vuelta-de-respuesta.md): el orden de `respond`, la carpeta de planes aplazada, el título de `Pendiente`, el sandbox de la respuesta, `dropBox`, `openRound`, `roundURL` y las casillas.
- [cierre-y-descarte.md](cierre-y-descarte.md): el orden de efectos del cierre con `Close` lo último, lo que se repite tras el push, otro intento solo con `workspace.Raced`, quién borra el sandbox, la fusión comparada por el squash y el corte mirado en `resumeCut`.
- [eleccion.md](eleccion.md): la elección del issue: `ParseFilter` y qué hace la vuelta antes de elegir.
- [medido.md](medido.md): lo medido en un recorrido real contra GitHub, sbx y Claude (coste y tiempos de un issue, la espera del bucle, Ctrl+C y el arranque siguiente).
- [fakes.md](fakes.md): cómo son los fakes que usan las pruebas de `factory` (`fakes.GitHub`, el tablero borrado, `fakes.Sandboxes`, `newTestEnv`, `refusePushes`) y qué contrato siguen.
- [pruebas.md](pruebas.md): cómo se prueban el arranque, el bucle y las sesiones: `synctest`, `byKind`, `withNet`, respuestas perdidas, carreras, paradas, restos de una caída, el cierre y los fallos.

## Qué es este tema

La vuelta es lo que hace la fábrica con un issue cada vez que `Run` lo elige: lo prepara, lanza las
sesiones del agente, sube lo que han hecho, escribe en GitHub y acaba de una de varias formas
(bien, fallo, cuota, corte). Si la persona ha respondido, la vuelta es de respuesta: lee la
ronda, aplica la respuesta y puede cerrar o descartar el issue. El tema recoge lo que hay que
respetar al tocarla y cómo se prueba, y está repartido por lo que cuenta cada página.

Qué hace el paquete, sus ficheros, el arranque, las columnas con sus colores y sus issue status, y
los escenarios que se prueban está en los comentarios del
código ([`doc.go`](/software-factory/engine/internal/factory/doc.go),
[`startup.go`](/software-factory/engine/internal/factory/startup.go),
[`clone.go`](/software-factory/engine/internal/factory/clone.go),
[`states.go`](/software-factory/engine/internal/factory/states.go),
[`pick.go`](/software-factory/engine/internal/factory/pick.go),
[`loop.go`](/software-factory/engine/internal/factory/loop.go),
[`retry.go`](/software-factory/engine/internal/factory/retry.go),
[`turn.go`](/software-factory/engine/internal/factory/turn.go),
[`devbranch.go`](/software-factory/engine/internal/factory/devbranch.go),
[`session.go`](/software-factory/engine/internal/factory/session.go),
[`finish.go`](/software-factory/engine/internal/factory/finish.go),
[`respond.go`](/software-factory/engine/internal/factory/respond.go),
[`failures.go`](/software-factory/engine/internal/factory/failures.go),
[`conflict.go`](/software-factory/engine/internal/factory/conflict.go),
[`cleanup.go`](/software-factory/engine/internal/factory/cleanup.go),
[`env_test.go`](/software-factory/engine/internal/factory/env_test.go)…). Aquí va lo que no se
ve ahí.

## Lo que la vuelta usa y se cuenta en otro sitio

Lo que la vuelta pide al issue de GitHub, al clon, a los reintentos y a los sandboxes tiene sus
reglas en la página de su manager, y las páginas de este tema solo dicen cuándo y en qué orden lo
usa la vuelta:

- [`infra`](/agents_wiki/software-factory/managers/infra/infra.md): qué es infraestructura, los dos backoffs, el cerrojo del daemon soltado al esperar y `BoxErr`.
- [`workspace`](/agents_wiki/software-factory/managers/workspace/workspace.md): el clon, los push a `issue-N` y a la rama de desarrollo, el merge en el host, los commits de la sesión y los conflictos.
- [`issues`](/agents_wiki/software-factory/managers/issues/issues.md): el tablero, `publish`, `move` y el cierre cortado en Hecho.
- [`sandboxes`](/agents_wiki/software-factory/managers/sandboxes/sandboxes.md): la plantilla, el daemon, la limpieza del arranque y del final, y el borrado de los sandboxes.
