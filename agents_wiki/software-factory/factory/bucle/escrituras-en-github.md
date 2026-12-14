---
description: En qué orden usa la vuelta lo que escribe en GitHub (comentar después de subir, mover la tarjeta, subir la rama del issue, la marca de la ronda con el SHA ya subido, commits de los comentarios, commit vacío) y en qué página está la regla de cada cosa
---

# Lo que la vuelta escribe en GitHub

Cómo se escribe en GitHub y en el remoto lo cuentan los managers; esta página solo dice cuándo y
en qué orden lo usa la vuelta, con un enlace a la regla:

- **Subir y después comentar**: todo comentario pasa por `Publish` y va siempre después del push de
  los commits que cita; la regla y su deduplicación están en
  [`issues`](/agents_wiki/software-factory/managers/issues/issues.md#reglas-al-tocar-lo-que-la-vuelta-escribe-en-github).
  El orden subir → comentar se comprueba en `Writes` (ver [pruebas.md](pruebas.md)).
- **Mover la tarjeta**: todo movimiento pasa por `Move`
  ([`issues`](/agents_wiki/software-factory/managers/issues/issues.md#reglas-al-tocar-lo-que-la-vuelta-escribe-en-github)).
  En el cierre, «Hecho» va antes de `Close` (ver [cierre-y-descarte.md](cierre-y-descarte.md)).
- **Toda subida de una rama la hace `git-manager.sh`** (`push`, `update`, `close`), a través de
  [`workspace`](/agents_wiki/software-factory/managers/workspace/workspace.md): el git de la SF no
  sube nada. Los commits de un agente solo llegan a GitHub por `land`, salvo el del merge de
  `fusionar` y sus notas (ver [sesiones.md](sesiones.md)). `land` no reintenta un push que han
  adelantado; el cierre sí (ver [cierre-y-descarte.md](cierre-y-descarte.md)).
- **La marca de una ronda lleva un SHA ya subido**: la de `dudas`, el HEAD de los commits que da
  `land`; la de `cerrar`, el SHA verificado por la red (ver
  [terminado-y-red.md](terminado-y-red.md)); la de `conflictos`, el de la rama tras el merge
  cancelado y sus notas; la de `fallos`, el que dice GitHub (ADR-15 de [ADR.md](ADR.md)).
- **Los commits de un comentario** van del más antiguo al más nuevo (`commentCommits`), y `land` los
  da al revés
  ([`issues`](/agents_wiki/software-factory/managers/issues/issues.md#reglas-al-tocar-lo-que-la-vuelta-escribe-en-github)).
- **El commit vacío** de una fase solo va tras una sesión de fase que ha ido bien, y los restos sin
  commit solo se guardan con el worktree en su rama y sin nada a medias (`commitLeftovers`, ADR-05
  de [ADR.md](ADR.md)).
- **La ronda que abre la vuelta** va por `openRound` y la respuesta aplicada por `publishAnswer`
  (ver [vuelta-de-respuesta.md](vuelta-de-respuesta.md)).
