---
description: Qué hay que respetar al tocar las sesiones (runInBox único que lanza Run, land único que escribe la línea de sesión, cómo se marca «sin esquema», qué devuelve land con error, el *infra.Failure de land gana a la cuota, motivo y resultado que no coinciden) y lo que la vuelta guarda en turnCtx (blocks solo de land, los HEAD como valores)
---

# Las sesiones (`runAgent` y `land`)

Una sesión es una orden del agente dentro del sandbox del issue
([`session.go`](/software-factory/engine/internal/factory/session.go)): `runAgent` la lanza y
`land` comprueba sus commits, escribe su línea y los sube.

## Reglas al tocar las sesiones (`runAgent` y `land`)

- **Todo error de `f.boxes` con el issue elegido pasa por `BoxErr`, dentro de la operación que se
  pasa a `infra`**: la regla, con sus únicas excepciones, está en
  [`infra`](/agents_wiki/software-factory/managers/infra/infra.md#reglas-al-tocar-infra-y-boxerr).
- **`runInBox` es el único que lanza una orden con `f.boxes.Run`**, para las sesiones y para la
  red: deja los ficheros de salida vacíos en cada intento de `infra` (lo escrito en un intento que
  sbx no pudo lanzar no es de la orden) y trata como bueno el límite pasado aunque no se haya
  podido parar el sandbox, porque repetir sería lanzar la orden entera otra vez. Un `Run` suelto
  tendría que repetir las dos cosas y `BoxErr`.
- **`land` es el único que escribe la línea de la sesión** y decide su resultado, después de
  comprobar los commits y antes de subirlos: así una respuesta `Humano` o `Cerrar` con commits queda
  como `sin esquema`. `runAgent` solo la prepara en el `sessionOutcome`, y su campo `line` no se toca en
  ningún otro sitio. Si `runAgent` da error, la sesión no tiene línea.
- **Quien llama marca una salida «sin esquema»** (la que pasa el esquema pero no vale, ADR-01 de `protocolos/comment/ADR.md`)
  poniendo `fail = &infra.Failure{Reason: resultNoSchema}` y `result = nil` en el `sessionOutcome` antes
  de `land`. Es la única forma: `land` lo ve, escribe la línea con `sin esquema` y descarta los
  commits de `decidir-fase` y `respuestas-*` (ADR-04).
- **Qué devuelve `land` con error** (ADR-04): los commits de la sesión que ha subido, también con
  error (en `fusionar`, sin los que llegan con la rama de desarrollo, ADR-19). El
  error es un `*infra.Failure` de `land`, infraestructura, la parada o un error sin clase; el fallo o la
  cuota de la sesión no vuelven como error, así que quien llama mira `s.fail` y `s.quota` después
  de `land` aunque dé nil. Un push rechazado que tampoco puede devolver el sandbox a `before` da
  los dos errores juntos: el motivo se saca con `errors.As` y la clase, con `infra.Classify`.
- **Si `land` da un `*infra.Failure` en una sesión que además se ha quedado sin cuota, gana el
  `*infra.Failure`**: quien llama devuelve el error de `land` antes de mirar `s.err()`. Es así en todo el
  paquete; si se cambia, se cambia en todos los sitios que llaman a `land`.
- **El motivo de la vuelta y el resultado de la línea pueden no coincidir** (ADR-03): con rc 1 y
  JSON válido, el motivo es «rc 1» y la línea dice `success`; con la cuota, la línea dice
  `sin esquema`.

## Reglas al guardar el estado de la vuelta (`turnCtx`)

Lo que `fusionar` y `bringDevBranch` dejan en la vuelta (el merge de la rama de desarrollo en el
host está contado en
[`workspace`](/agents_wiki/software-factory/managers/workspace/workspace.md#reglas-al-traer-la-rama-de-desarrollo)):

- **`turnCtx.blocks` solo lo escribe `land`**, y solo al descartar un merge por `badMerge`
  (ADR-06). `turnCtx.devSHA` lo pone `mergeInBox` antes de la sesión; los dos son por vuelta.
- **Los HEAD de la vuelta viajan como valores, no en `turnCtx`** (ADR-06): `bringDevBranch`
  devuelve el HEAD del sandbox ya preparado (o `""`), como `decidePhase` devuelve `pushed`. Un HEAD
  guardado en `turnCtx` caduca en cuanto se sube algo.
