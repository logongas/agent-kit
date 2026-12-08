---
description: Actor obligatorio - la comprobación en build, actores resueltos en spec.json con conversion/actores.ts, cómo lo lee el front, la especificación de ejemplo, el skill y los tests del back.
---

# Parte 3 · Toda operación tiene un actor que existe

Rutas relativas a `/human-markdown/back/` salvo que se diga otra cosa.

## La regla, en un solo sitio: `src/conversion/actores.ts`

Fichero nuevo, con su `actores.spec.ts`:

```ts
/**
 * Los actores declarados a los que corresponde el `actor` de una operación o un caso de uso:
 * cada trozo separado por comas vale por el actor con ese nombre o por los que empiezan por él
 * seguido de un espacio («Cliente» → «Cliente particular» y «Cliente empresa»), sin contar
 * mayúsculas ni tildes. Devuelve los nombres tal como están declarados, sin repetir, en el orden
 * de la declaración, y los trozos que no encajan con ninguno.
 */
export function resolverActores(texto: string, actores: readonly string[]): { actores: string[]; noExisten: string[] };
```

Es la regla de `esActor` de hoy (`src/conversion/spec-semantica.service.ts`, comprobación del actor
de un caso de uso), sacada a una función. `normalizar` se mueve con ella o se importa de donde esté.

## La comprobación: `spec-semantica.service.ts`

- La comprobación del actor de un caso de uso pasa a usar `resolverActores` (mismo mensaje).
- En el bucle `// ---- Acciones`, para cada operación con `a.no === undefined`:
  - Sin `actor` (vacío): error en `a.linea` con
    «La operación E · Op no tiene actor (toda operación que se permite lo lleva)».
  - Con algún trozo en `noExisten`: error en `a.lineaActor ?? a.linea` con
    «La operación E · Op tiene como actor «X», que no existe (no hay ningún bloque actor con ese nombre)».
- Las operaciones con `no:` no se comprueban (no llevan actor).
- La cabecera del fichero deja de decir que el actor de una acción no se comprueba, y dice la regla
  nueva.
- No hay ningún nombre de actor especial: lo que hace la propia aplicación lo hace un actor
  declarado como cualquier otro.

## `actores` en `spec.json`

- `src/conversion/spec.model.ts`: `SpecOperacion` y `SpecCasoUso` ganan `actores?: string[]` y
  `actores: string[]` respectivamente (la operación con `noSePermite` no lo lleva).
- `src/conversion/markdown-to-spec.service.ts`: al armar cada operación permitida (`operacion(a)`)
  y cada caso de uso, `actores: resolverActores(x.actor, nombresDeActores).actores`. `actor` se
  sigue escribiendo como está en `spec.md`.
- `schema/spec.schema.json`:
  - `operacion`: `actores` (array de strings, «Los actores declarados a los que corresponde
    `actor`; lo calcula build»), y `actor` y `actores` obligatorios cuando no hay `noSePermite`
    (en el `if/then` que ya existe). La descripción de `actor` deja de hablar de texto libre.
  - `casoUso`: `actores` obligatorio, con la misma descripción.
  - La descripción de `revisado` cambia «pieza» por «artefacto» ([parte 4](diseno-004.md)).

## El front

`/human-markdown/front/src/app/`:

- `api/spec/spec.model.ts`: `actores` en `SpecOperacion` y `SpecCasoUso`.
- `core/spec/modelo.ts`:
  - `Operacion` y `CasoUso` ganan `actores: string[]` (`[]` en las operaciones implícitas y las no
    permitidas).
  - `casosDeActor(nombre)` y `operacionesSueltasDeActor(nombre)` comparan con `actores.includes(nombre)`
    en vez de con el `actor` exacto. En la especificación de ejemplo, la ficha de «Cliente
    particular» pasa a ver las operaciones con `actor: Cliente`.
  - `sinCalculadoPorElBack` quita también `actores` (del caso de uso), y la huella de la operación
    deja de contarlo: regenerar `spec.json` no da por cambiado lo ya revisado.
- Los chips del actor de la operación y del caso de uso salen de `actores`
  ([parte 1](diseno-001.md) y [parte 2](diseno-002.md)).

## La especificación de ejemplo

`test/fixtures/banco-cuentas/spec.md` (es `references/ejemplo-spec.md` del skill):

- Un bloque `actor` nuevo, `System`, como los demás (con su `icono` y una `nota` que diga que es la
  propia aplicación cuando hace algo sola), detrás de los que ya hay.
- `Movimiento · Crear`: `actor: System`. Se quita el resto del texto («el sistema, nunca el cliente
  (RN-02, RN-04, RN-06)»).
- Se regenera `test/fixtures/banco-cuentas/spec.json` con `build` (gana el actor y `actores` en
  operaciones y casos de uso) y se pone al día `prototipo-bloques.json`.

## El skill

`/skills/global/human-markdown/references/formato.md`:

- Bloque `accion`: «`actor`: texto libre…» pasa a «`actor`: obligatorio si la operación se permite;
  un actor que existe (o su primera palabra, o varios separados por comas), como en los casos de
  uso. Lo que hace la aplicación sola lo hace un actor declarado para ello (por ejemplo, `System`)».
- Bloque `actor`: una línea que diga que también se declara un actor para lo que hace la propia
  aplicación.

`SKILL.md` no necesita cambios por esto (sí por «pieza», [parte 4](diseno-004.md)).

## Tests del back

`npm test` (Vitest) y, tras `npm run build`, `npm run test:e2e`:

- `src/conversion/actores.spec.ts`: nombre entero, primera palabra que vale por varios, varios con
  comas, mayúsculas y tildes, trozos que no existen.
- `src/conversion/spec-semantica.service.spec.ts`:
  - Se sustituye «el actor de una acción es texto libre (no se comprueba)» por tests de: operación
    permitida sin actor, con un actor que no existe, con uno que no existe entre varios, con
    `no:` sin actor (no da error) y con un actor más declarado para lo automático (no da error).
  - Se revisan los tests que crean acciones con `bloque('accion', …)` sin `actor:` y se les añade
    uno que exista.
- `src/conversion/markdown-to-spec.service.spec.ts`: `actores` en una operación y en un caso de
  uso; los tests con acciones sin actores declarados se ajustan.
- Lo que cambia con la fixture (un actor más y líneas desplazadas): `fixture-completo.spec.ts`
  (4 actores), `accion.spec.ts` (`actor` y `lineaActor`), `parse-spec.spec.ts`, `cli.spec.ts`,
  `vista.service.spec.ts` y los e2e que la usan.

En el front, los specs de `modelo.ts` (`casosDeActor`, `operacionesSueltasDeActor`, huella) y los
de los componentes que pintan el actor.
