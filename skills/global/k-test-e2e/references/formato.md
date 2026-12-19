# Los escenarios de los tests e2e

Lo lee quien escribe los escenarios que van a ser tests e2e, quien escribe un plan de tareas y, para
entender el escenario que reciben, el skill `depurar`, el observador y el corrector. Para escribirlos, lee
también [`reglas-especificacion.md`](reglas-especificacion.md).

Un **escenario** (`ESC-nn`) es lo que el usuario hace y espera ver. Es el contrato de lo que la app **debe**
hacer y lo revisa la persona.

## Formato

Los escenarios son el bloque ```` ```escenario ```` de human-markdown, tal cual: su formato (cabecera
`ESC-nn · Nombre`, `caso`, `tipo`, `prueba`, `partida`, `pasos`, `espera`) está en
[`k-human-markdown/references/formato.md`](../../k-human-markdown/references/formato.md), en el apartado
`escenario`. Aquí no se copia: léelo allí. No hay un formato propio de los tests e2e.

Los nombres reales de pantallas, botones y mensajes van entre «comillas», sin selectores ni código, y en el
idioma de la app, como en cualquier escenario de human-markdown.

## Dónde van

- **En un `spec.md` de human-markdown**, en `## Casos de uso`, detrás de su caso de uso.
- **En un fichero suelto** que solo tenga escenarios (bloques ```` ```escenario ````), donde la persona
  quiera.
- Puede haber **muchos ficheros** de escenarios. Al skill se le dice en qué fichero están los que tiene que
  recorrer.
- El `ESC-nn` es **único dentro de un fichero**: con el fichero y el `ESC-nn` basta para localizar un
  escenario.
- **`caso:`** es obligatorio dentro de un `spec.md` (lo exige `human-markdown.sh build`). En un fichero
  suelto de escenarios puede faltar.
- **Un fichero suelto nunca va en la raíz de la carpeta de un plan** de `agents_plans/`: `planes.py` toma por
  un plan cualquier `.md` de esa raíz y lo propondría como «último plan». Dentro de una subcarpeta (por
  ejemplo `spec/`) no hay problema.
- Se commitea.
- **Sin plan**, el fichero puede estar donde la persona quiera (ver [`plan-de-tareas.md`](plan-de-tareas.md),
  «Sin plan»).

## Cómo se tratan

- **Todos pasan por el ciclo** completo (depurar → crear) y acaban siendo un test. No hay una sección de
  escenarios «no cubiertos»: si uno no se puede probar por navegador, el corrector de `depurar` lo dice
  («no se puede cumplir con código») y su check acaba en ❌ con el motivo.
- **El detalle que fija el escenario se respeta.** Puede ser tan detallado como quiera quien lo escribe: un
  usuario y su contraseña, entrar por el menú y no por la URL, un valor exacto... El observador lo cumple
  tal cual al escribir el guion y nunca lo contradice.
- Lo que el escenario no dice (crear la `partida` por la interfaz, el login, datos únicos, recargar, comprobar
  antes y después) lo completa el observador al escribir el guion (ver
  [`reglas-observador.md`](reglas-observador.md)), no quien escribe el escenario.
- Cada escenario se entiende solo, sin leer los demás.
- Cada línea de `espera` acaba siendo un `expect` del test: escríbela de forma que se pueda comprobar.
