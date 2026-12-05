// Package sandbox maneja los sandboxes de sbx (Docker Sandboxes) de la factoría y su plantilla con
// los CLI de sbx y de docker, lanzados con proc.
//
// Lo aprendido de sbx, que no se ve en el código:
//
//   - El límite de una orden va dentro del sandbox (timeout): matar sbx exec en el host no mata lo
//     de dentro. Medido: con SIGTERM a sbx exec, sbx sale con 1 («context canceled») y la orden
//     sigue viva dentro. Por eso pasar el límite del host es timeout con cualquier código, y tras
//     un timeout se para el sandbox.
//   - 124 es el timeout de dentro; 137, un SIGKILL dentro (también a través de timeout), que no es
//     timeout. 125 es que sbx no ha podido lanzar la orden (p. ej. el sandbox no existe); 127, que
//     falta la orden.
//   - Nunca la terminal como entrada y siempre --no-input: tras una actualización, sbx pregunta si
//     reinicia su daemon y se queda esperando la respuesta (en un grupo de fondo, parado por
//     SIGTTIN).
//   - El remoto sandbox-<n> del clon solo existe con el sandbox en marcha: sbx lo quita al pararlo
//     y lo repone al arrancarlo (Wake).
//   - Reglas de red: en sbx 0.55, sbx rm borra las reglas --sandbox del sandbox y no se puede
//     añadir una a un sandbox que no existe, pero la versión en bash las vio sobrevivir al sandbox
//     con un sbx anterior. Por eso Remove las quita antes una a una por id, desde el listado
//     global: policy ls <n>, stop y rm fallan con 1 si el sandbox no existe. policy rm --sandbox
//     <n> no mira si existe: busca la regla en las de <n>.
//   - Una denegación de red por sandbox gana a un allow de «**» del mismo sandbox y a los allow
//     globales de sbx (que dejan pasar GitHub): el proxy responde 403 «Blocked by local rule». Un
//     allow del mismo recurso que un deny del mismo sandbox falla con 1; uno repetido sale con 0
//     («Already covered») sin duplicar la regla. sbx guarda los hosts en minúsculas.
//   - Sin --skills off, sbx monta en ~/.claude/skills un almacén de skills compartido de solo
//     lectura, que no se puede vaciar ni escribir.
//   - Con --clone, el clon del sandbox está en la misma ruta que el workspace del host, sobre la
//     rama sacada en el host, y su origin es /run/sandbox/source (el clon del Engine, de solo
//     lectura), no GitHub: sus refs origin/* son las ramas locales del clon del Engine.
//   - sbx no ve las imágenes del Docker del host: la plantilla se pasa con docker image save y sbx
//     template load. sbx guarda el nombre normalizado de Docker (factory-x:v1 sale como repository
//     docker.io/library/factory-x y tag v1), y el created_at de sbx template ls --json es el de la
//     imagen, no el de la carga: una plantilla cargada hoy desde una imagen vieja sale vieja.
package sandbox
