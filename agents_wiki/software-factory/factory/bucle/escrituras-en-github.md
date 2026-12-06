---
description: En qué orden usa la vuelta lo que escribe en GitHub (comentar después de subir, Fetch tras un push desde el host antes de leer el clon, la marca de la ronda con lo que devuelve el push, commits de los comentarios, commit vacío) y en qué página está la regla de cada cosa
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
- **Todo push a `issue-N`** pasa por `PushIssue`, el del sandbox (`land`) y el del host; el de la
  rama de desarrollo del cierre, por `PushBranch`
  ([`workspace`](/agents_wiki/software-factory/managers/workspace/workspace.md#reglas-al-subir-al-remoto-y-a-los-commits-de-la-sesión)).
  `land` y el merge en el host de la rama de desarrollo no reintentan un push rechazado; el cierre
  sí, con `workspace.Raced` (ver [cierre-y-descarte.md](cierre-y-descarte.md)).
- **La marca de la ronda `dudas`** lleva el HEAD de los commits que da `land`, no el
  `origin/issue-N` del clon; la de `cerrar` lleva el SHA verificado por la red (ver
  [terminado-y-red.md](terminado-y-red.md)). Tras un push a `issue-N` desde el host, la vuelta hace
  `Fetch` antes de leer el clon o preparar el sandbox; la regla está en
  [`workspace`](/agents_wiki/software-factory/managers/workspace/workspace.md#reglas-al-subir-al-remoto-y-a-los-commits-de-la-sesión).
- **Los commits de un comentario** van del más antiguo al más nuevo (`commentCommits`), y `land` los
  da al revés
  ([`issues`](/agents_wiki/software-factory/managers/issues/issues.md#reglas-al-tocar-lo-que-la-vuelta-escribe-en-github)).
- **El commit vacío** de una fase solo va tras una sesión de fase que ha ido bien, y `CommitLeftovers`
  solo con el estado de git comprobado: lo hace `land` en cada sesión (ver [sesiones.md](sesiones.md) y
  [`workspace`](/agents_wiki/software-factory/managers/workspace/workspace.md#reglas-al-subir-al-remoto-y-a-los-commits-de-la-sesión)).
- **La ronda que abre la vuelta** va por `openRound` y la respuesta aplicada por `publishAnswer`
  (ver [vuelta-de-respuesta.md](vuelta-de-respuesta.md)).
