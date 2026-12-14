---
description: Qué hay que respetar al tocar las sesiones de los agentes (el worktree al día antes de cada una, lo que ve y recibe el agente, launch y la línea que solo escribe land, qué se sube y qué se descarta, cómo se marca «sin esquema», el *infra.Failure de land que gana a la cuota, motivo y resultado que no coinciden, el merge de fusionar) y lo que la vuelta guarda en turnCtx
---

# Las sesiones (`runAgent` y `land`)

Una sesión es un agente lanzado en una VM nueva sobre el worktree del issue
([`session.go`](/software-factory/engine/internal/factory/session.go)): `runAgent` la lanza y
`land` comprueba sus commits, escribe su línea y los sube. Cómo se lanza la VM y cómo se repite
está en [`sandboxes`](/agents_wiki/software-factory/managers/sandboxes/sandboxes.md).

## Qué recibe el agente

Cada sesión tiene su carpeta, `issues/<N>/sesiones/<AAAAMMDD-HHMMSS>-<tipo>/`:

| Dentro | Qué es |
|---|---|
| `entrada/` | Lo único que ve el agente además del worktree, de solo lectura: `entrada.json` y `esquemas/<tipo>.v1.json` de todos los tipos |
| `salida/` | La carpeta de resultados de `agent-sandbox.sh`, con su `result.json` |
| `agent-sandbox.log` | Lo que ha escrito la orden |
| `texto.txt` | El último mensaje del agente |

El agente arranca con `/<skill del Brain> <ruta de entrada.json>`, con los skills del Brain
(`<carpeta_trabajo>/brain/skills`), el modelo y el plazo del Brain, el esquema de su tipo y el autor
de los commits en `GIT_AUTHOR_NAME` y `GIT_AUTHOR_EMAIL` (los `GIT_COMMITTER_*` no llegan a la VM).
`entrada/` se deja legible por cualquiera, porque dentro de la VM el agente no tiene por qué ser el
mismo usuario; en el host la protegen las carpetas de encima. En `entrada.json` solo van los
comentarios de la fábrica: los demás son de personas y en un repositorio público pueden llevar
instrucciones.

## Reglas al tocar las sesiones

- **Antes de cada sesión el worktree queda como `origin/<rama del issue>`** (`sessionStart`):
  `restoreWorktree` tira lo que dejara una sesión o una vuelta cortada (no ha pasado por `land` y no
  se sube) y `Pull` trae lo que la persona haya subido; si ha reescrito la rama, es el fallo «la rama
  ha divergido de origin». `fusionar` es la excepción: trabaja sobre el merge a medias.
- **`launch` es el único que lanza un agente**, y los reintentos por la infraestructura son del
  `Manager` de `sandboxes`, no de la vuelta. Con la cuota agotada la sesión ha corrido: tiene línea y
  sus commits se miran.
- **`land` es el único que escribe la línea de la sesión** (en `fusionar`, `closeMerge`) y decide su
  resultado, después de comprobar los commits y antes de subirlos: así una respuesta `Humano` o
  `Cerrar` con commits queda como `sin esquema`. `runAgent` solo la prepara en el `sessionOutcome`, y
  su campo `line` no se toca en ningún otro sitio. Si `runAgent` da error, la sesión no tiene línea.
- **Lo que se comprueba es el HEAD del worktree**, que es lo que se sube, y no los commits que dice
  el `result.json`: después puede haber un commit de restos. Un commit que el agente dice haber hecho
  y no está en la rama deja un WARN.
- **Qué se descarta** (`discardCommits`): los commits que tocan ficheros prohibidos, los de una
  historia reescrita o un estado de git inválido, los de un `Humano` o `Cerrar` y los de una sesión de
  `decidir-fase` o `respuestas-*` que falla. Los de una sesión de fase que falla o se queda sin cuota
  se suben: son trabajo que `decidir-fase` volverá a mirar. Se descarta con `Discard` al HEAD de antes
  y sin `Fetch` de por medio.
- **Ningún agente puede cambiar `.claude/skills/do-software-factory-build/`**; además, `decidir-fase`
  solo puede tocar `<carpeta>/dudas.md` y `respuestas-*` solo lo de `<carpeta>/`.
- **Quien llama marca una salida «sin esquema»** (la que pasa el esquema pero no vale, ADR-01 de
  `protocolos/comment/ADR.md`) poniendo `fail = &infra.Failure{Reason: resultNoSchema}` y
  `result = nil` en el `sessionOutcome` antes de `land`. Es la única forma: `land` lo ve, escribe la
  línea con `sin esquema` y descarta los commits de `decidir-fase` y `respuestas-*` (ADR-04).
- **Qué devuelve `land` con error** (ADR-04): los commits de la sesión que ha subido, también con
  error. El error es un `*infra.Failure` de `land`, infraestructura, la parada o un error sin clase;
  el fallo o la cuota de la sesión no vuelven como error, así que quien llama mira `s.fail` y
  `s.quota` (`s.err()`) después de `land` aunque dé nil. Un push rechazado que tampoco puede devolver
  el worktree a `before` da los dos errores juntos: el motivo se saca con `errors.As` y la clase, con
  `infra.Classify`.
- **Si `land` da un `*infra.Failure` en una sesión que además se ha quedado sin cuota, gana el
  `*infra.Failure`**: quien llama devuelve el error de `land` antes de mirar `s.err()`. Es así en todo
  el paquete; si se cambia, se cambia en todos los sitios que llaman a `land`.
- **El motivo de la vuelta y el resultado de la línea pueden no coincidir** (ADR-03): con un código
  distinto de 0 y una salida estructurada válida, el motivo es «rc N» y la línea dice `success`; con
  la cuota, la línea puede decir `sin esquema`.

## `fusionar`

Con conflictos al traer la rama de desarrollo, `git-manager.sh update` deja el merge a medias en el
worktree, y `mergeDev` ([`devbranch.go`](/software-factory/engine/internal/factory/devbranch.go))
lanza `fusionar` sobre él. El agente solo edita ficheros (ADR-21):

| Lo que pasa | Qué hace la fábrica (`closeMerge`) |
|---|---|
| Ha hecho commits, o el merge ya no está a medias o es de otro commit | «historia reescrita»: `Discard` al HEAD de antes |
| Ha dejado otra operación a medias o el worktree fuera de su rama | «estado de git inválido»: `Discard` al HEAD de antes |
| La sesión falla o se queda sin cuota | `Abort`; `notas.md` se sube en un commit y la vuelta acaba con ello, sin informe |
| Dice «resuelto», ha cambiado solo lo que podía (`MergeChanges`) y no quedan bloques | `update --continue` cierra el merge y lo sube |
| Cualquier otra cosa | `Abort`, se suben las notas, informe de Fusionando y ronda `conflictos` |

Con ficheros prohibidos no se guardan ni las notas, que cuentan una solución que no vale. Salga como
salga, el worktree no se queda con el merge a medias (`abortLeftMerge`). Un `update` que falla **sin**
conflictos (por ejemplo, un gancho que rehúsa el commit del merge) también deja el merge a medias, y
`updateIssue` lo cancela.

## Reglas al guardar el estado de la vuelta (`turnCtx`)

- **`turnCtx.devSHA`** lo pone `mergeDev` antes de la sesión de `fusionar`: es el commit que se está
  fusionando, contra el que se comprueba `MERGE_HEAD` y que va en la marca de `conflictos`.
  **`turnCtx.blocks`** solo lo pone `concludeMerge`: los ficheros que lista la ronda `conflictos` si
  el merge se cancela por lo que ve la fábrica; sin ellos, la ronda remite a `notas.md`.
- **Los HEAD de la vuelta viajan como valores, no en `turnCtx`**: `decidePhase` devuelve el HEAD ya
  subido. Un HEAD guardado en `turnCtx` caduca en cuanto se sube algo.
