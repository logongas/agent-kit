---
description: Tareas de la parte 3 - resolverActores en el back, el actor System en la fixture, la regla del actor obligatorio en build, actores en spec.json, el skill, el modelo del front y los chips del actor, y la comprobación final.
---

# Parte 3 · Toda operación tiene un actor que existe

Las tareas de la [parte 3 del diseño](diseno-003.md), con los chips del actor que venían de las
partes 1 y 2 (el de la operación, el del caso de uso `completo` y la columna «Actor» de
`mlt-casos-uso`; ver «Discrepancias» en [tareas.md](tareas.md)).

Rutas del back relativas a `/human-markdown/back/`, y las del front, a
`/human-markdown/front/src/app/`.

- **Tareas del back**: dejan en verde, en `/human-markdown/back`, `npm run lint`, `npm test`,
  `npm run build` y `npm run test:e2e`.
- **Tareas del front**: dejan en verde, en `/human-markdown/front`, `npx ng build` y
  `npx ng test --watch=false`.
- La comprobación final pasa los dos lados.
- «Pieza» no se cambia en esta parte (es de la parte 4).

- [✅] **`resolverActores` en `src/conversion/actores.ts`** (back). Como «La regla, en un solo
      sitio» de [diseno-003.md](diseno-003.md):
  - Fichero nuevo con `resolverActores(texto, actores): { actores: string[]; noExisten: string[] }`
    y su comentario del diseño: cada trozo separado por comas vale por el actor con ese nombre o por
    los que empiezan por él seguido de un espacio, sin contar mayúsculas ni tildes; devuelve los
    nombres como están declarados, sin repetir, en el orden de la declaración.
  - `normalizar` (hoy un `const` local en `spec-semantica.service.ts`, líneas 96-97) se mueve a
    `actores.ts` y se importa desde `spec-semantica.service.ts`.
  - La comprobación del actor de un caso de uso (`esActor`, dentro del bucle de casos de uso)
    pasa a usar `resolverActores`, con el mismo mensaje y la misma línea. No cambia su
    comportamiento.
  - `src/conversion/actores.spec.ts`: nombre entero, primera palabra que vale por varios
    («Cliente» → «Cliente particular» y «Cliente empresa»), varios con comas, mayúsculas y tildes,
    sin repetir, y trozos que no existen.

- [✅] **El actor `System` en la fixture** (back). Como «La especificación de ejemplo» de
      [diseno-003.md](diseno-003.md), en `test/fixtures/banco-cuentas/`:
  - `spec.md`: un bloque `actor` nuevo, `System`, como los demás (con su `icono` y una `nota` que
    diga que es la propia aplicación cuando hace algo sola), detrás de «VISA».
  - `Movimiento · Crear`: `actor: System`; se quita el resto del texto («el sistema, nunca el
    cliente (RN-02, RN-04, RN-06)»).
  - Se regenera `spec.json`: `npm run build` y
    `node dist/cli.js build --spec test/fixtures/banco-cuentas/spec.json`.
  - `prototipo-bloques.json` (modelo intermedio sin líneas que no genera ningún script) se pone al
    día a mano: el actor nuevo y el actor de `Movimiento · Crear`.
  - Se ajustan los tests que cambian con la fixture (un actor más y líneas desplazadas):
    `fixture-completo.spec.ts` (4 actores), `accion.spec.ts`, `cli.spec.ts`, `vista.service.spec.ts`,
    los demás que lean `prototipo-bloques.json` y los e2e.
  - `references/ejemplo-spec.md` del skill es un enlace a este `spec.md`: no se toca.

- [✅] **La regla del actor obligatorio** (back). Como «La comprobación» de
      [diseno-003.md](diseno-003.md), en `src/conversion/spec-semantica.service.ts`:
  - En el bucle `// ---- Acciones`, para cada operación con `a.no === undefined`:
    - sin `actor` (vacío): error en `a.linea` con «La operación E · Op no tiene actor (toda
      operación que se permite lo lleva)»;
    - con algún trozo en `noExisten` de `resolverActores`: error en `a.lineaActor ?? a.linea` con
      «La operación E · Op tiene como actor «X», que no existe (no hay ningún bloque actor con ese
      nombre)». Comprobar antes en `parser/bloques/accion.ts` que la acción tiene `lineaActor`.
  - Las operaciones con `no:` no se comprueban. Ningún nombre de actor es especial.
  - La cabecera del fichero deja de decir que el actor de una acción no se comprueba y dice la
    regla nueva.
  - `spec-semantica.service.spec.ts`: el test «el actor de una acción es texto libre (no se
    comprueba)» se sustituye por los casos de una operación permitida sin actor, con un actor que no
    existe, con uno que no existe entre varios, con `no:` sin actor (sin error) y con un actor más
    declarado para lo automático (sin error). Los tests con acciones sin `actor:` (los de
    `bloque('accion', …)` y los armados a mano) llevan uno que exista.

- [✅] **`actores` en `spec.json`** (back). Como «`actores` en `spec.json`» de
      [diseno-003.md](diseno-003.md):
  - `src/conversion/spec.model.ts`: `SpecOperacion` gana `actores?: string[]` (la operación con
    `noSePermite` no lo lleva) y `SpecCasoUso`, `actores: string[]`.
  - `src/conversion/markdown-to-spec.service.ts`: en `operacion(a)` (las permitidas) y al armar
    cada caso de uso, `actores: resolverActores(x.actor, nombres de M.actores).actores`. `actor` se
    sigue escribiendo como en `spec.md`.
  - `schema/spec.schema.json`:
    - `operacion` gana `actores` (array de strings, «Los actores declarados a los que corresponde
      `actor`; lo calcula build»), y `actor` y `actores` son obligatorios cuando no hay
      `noSePermite` (en el `if/then` que ya existe);
    - la descripción de `actor` deja de hablar de texto libre;
    - `casoUso` gana `actores`, obligatorio, con la misma descripción.
  - Se regenera la fixture `spec.json` como en la tarea anterior.
  - `markdown-to-spec.service.spec.ts`: `actores` en una operación y en un caso de uso, y se ajustan
    los tests con acciones sin actores declarados.

- [✅] **El formato del skill.** Como «El skill» de [diseno-003.md](diseno-003.md), en
      `/skills/global/human-markdown/references/formato.md`:
  - Bloque `accion`: la línea «`actor`: texto libre…» pasa a «`actor`: obligatorio si la operación
    se permite; un actor que existe (o su primera palabra, o varios separados por comas), como en los
    casos de uso. Lo que hace la aplicación sola lo hace un actor declarado para ello (por ejemplo,
    `System`)».
  - Bloque `actor`: una línea que diga que también se declara un actor para lo que hace la propia
    aplicación.
  - `SKILL.md` no cambia en esta parte.
  - Hecho cuando: el formato dice esto y no queda «texto libre» para el actor de una acción.

- [✅] **El modelo del front.** Como «El front» de [diseno-003.md](diseno-003.md):
  - `api/spec/spec.model.ts`: `actores` en `SpecOperacion` (opcional, como en el back) y en
    `SpecCasoUso`.
  - `core/spec/modelo.ts`:
    - `Operacion` y `CasoUso` ganan `actores: string[]`, leído de `spec.json` y dado por presente
      (sin `?? []`), y `[]` en las operaciones implícitas y las no permitidas;
    - `casosDeActor(nombre)` y `operacionesSueltasDeActor(nombre)` comparan con
      `actores.includes(nombre)` en vez de con el `actor` exacto;
    - `sinCalculadoPorElBack` quita también `actores` (del caso de uso), y la huella de la
      operación deja de contarlo.
  - `modelo.spec.ts`: `casosDeActor` y `operacionesSueltasDeActor` con `actores` (un actor que
    vale por dos), y que la huella no cambia al añadir `actores`. Los mocks de `spec.json` de los
    specs que lo necesiten ganan `actores`.

- [✅] **Los chips del actor** (front). Como la parte 1 («Operación», «Actor») y la parte 2 («Caso
      de uso») del diseño:
  - Operación (`features/entidad/componentes/operacion/`): `<span class="c-operacion__actor">👤
    <mlt-texto-enlazado …>` pasa a `👤` seguido de un `<mlt-actor estilo="resumido">` por cada
    nombre de `artefacto().actores`. El 👤 se queda fuera de los chips.
  - Caso de uso `completo` (`features/caso-uso/componentes/caso-uso/`): en la pestaña Flujo,
    «· Actor: {{ actor }}» pasa a «· Actor:» seguido de un `<mlt-actor estilo="resumido">` por cada
    nombre de `artefacto().actores`.
  - `mlt-casos-uso`: la columna «Actor» pasa del texto a los chips `resumido` de `actores`.
  - El artefacto de `mlt-actor` se busca por nombre en `spec.m.actores`.
  - Specs: un chip por actor que enlaza a `/actores/<nombre>`, en los tres sitios.

- [✅] **Comprobación final.** Con el back arrancado sobre la fixture regenerada
      (`test/fixtures/banco-cuentas/`) y el front compilado, con el skill `playwright-cli`, hacer
      capturas y mirarlas:
  - El chip del actor de una operación y el de un caso de uso llevan a `/actores/<nombre>`; el
    `actor: Cliente` sale como dos chips («Cliente particular» y «Cliente empresa»).
  - La ficha de «Cliente particular» ve las operaciones con `actor: Cliente`, y la de `System`,
    `Movimiento · Crear`.
  - Lo que estaba revisado antes de regenerar `spec.json` sigue revisado.
  - Un `build` sobre una copia de la fixture en una carpeta temporal, sin el actor de
    `Movimiento · Crear`, da el error nuevo; con un actor que no existe, el otro.
  - Los dos lados en verde: el back (`npm run lint`, `npm test`, `npm run build`,
    `npm run test:e2e`) y el front (`npx ng build`, `npx ng test --watch=false`).
  - Hecho cuando: todo lo anterior se cumple. Si algo falla, la tarea falla y se dice qué.
