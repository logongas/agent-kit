---
description: Los cinco tipos de regla (RES, CC, VAL, RN, RUI), dónde se escribe cada uno, cómo elegir el tipo y cuándo una restricción es de un campo y cuándo de la entidad
---

# Reglas

No hay una lista de reglas suelta: cada regla es de un tipo y se escribe donde se aplica.

| Tipo | Qué es | Dónde vive |
|------|--------|------------|
| `RES` restricción | Se cumple **siempre**, en todas las operaciones de la entidad. Es de un campo o de la entidad entera | En la entidad |
| `CC` campo calculado | Un valor que pone el sistema; nadie lo escribe | En la entidad |
| `VAL` validación | Se comprueba **antes** de una operación. Si falla no cambia nada y se ve su mensaje | En la operación |
| `RN` regla de negocio | Lo que el sistema **hace después** de una operación aceptada. Nunca bloquea | En la operación |
| `RUI` regla de pantalla | Solo cambia **lo que se ve**: mostrar, ocultar, avisar, valores por defecto | En la pantalla |

## Cómo se elige el tipo

- «No puedes» → `VAL`.
- «Ahora hago esto» → `RN`.
- «Ahora ves esto» → `RUI`.
- Un valor que pone el sistema → `CC`.

## Restricción de campo o de entidad

Cada restricción es **de campo** o **de entidad**. No hay una lista cerrada de restricciones de
campo: la que sea, si cumple el criterio. Lo decide el agente al escribir la especificación y la
persona lo revisa y lo corrige. Por qué es así, en ADR-09 de [ADR.md del back](../back/ADR.md).

**De campo**: se comprueba mirando **solo el valor de ese campo**.
- El reloj no cuenta como un valor de fuera: `hoy`, `ahora`, `hoy − 18 años`.
- Es **corta**: una pequeña expresión que da verdadero o falso con solo el valor del campo y el
  reloj.
- **Un algoritmo no es una expresión.** Si para comprobarla hace falta un procedimiento (la letra
  del DNI, el dígito de control de un IBAN), no es de campo aunque solo mire un campo.
- Ejemplos: requerido, longitud mínima, «solo dígitos», `< 1000`, «cumple esta expresión
  regular», «anterior a hoy».

**De entidad**: necesita algo más que el valor del campo: otros registros, otros campos, el estado
anterior, otra entidad o un algoritmo. Lo es aunque nombre un solo campo y aunque sea muy simple.
- Ejemplos: que algo no se repita («no hay dos cuentas con el mismo IBAN»), «el código no se
  cambia», «la fecha de fin es posterior a la de inicio», «la clave es obligatoria si el tipo es
  EMPRESA», «el DNI lleva la letra que le corresponde».

**En la duda, de entidad**: una regla de entidad no se pierde; una escondida bajo un campo, sí.

Un caso que se confunde es la unicidad. «El email es único entre todos los trabajadores, también los
dados de baja» nombra un solo campo, pero no es de campo: para comprobarla no basta el valor del
`email` de un registro, hace falta el de todas las demás filas. Es de entidad (una `RES` sin
`campo:`), igual que cualquier regla que compare un registro con los demás («solo una cuenta
principal por cliente»). El criterio es qué necesita la regla para comprobarse, no cuántos campos
nombra. `build` no lo detecta, porque un `campo:` que existe es válido: lo decide quien escribe la
especificación y lo revisa la persona.

Cómo se marca en la especificación:
- Una `RES` con `campo:` es de ese campo; sin él, es de la entidad. No hay ningún otro atributo que
  marque el alcance.
- Una restricción de campo corta se escribe en la línea del propio campo, como texto libre
  (`requerido`, `> 0`). Si necesita un mensaje, un ejemplo o una explicación, es una `RES` con
  `campo:`.
- Que algo sea único no es una restricción de campo: es una `RES` de entidad. Tampoco existe
  «obligatorio» ni «autogenerado» como marca del campo: lo primero es la restricción `requerido`; un
  campo autogenerado (un `id`) es un campo calculado cuya `CC` dice «número consecutivo».
- Un campo calculado también tiene restricciones, de campo o de entidad: son el contrato de su `CC`. Lo
  que lo calcula tiene que cumplirlas siempre; cómo se calcula lo dice su `CC`.
- El `campo:` de una `RES` tiene que ser un atributo de su entidad (calculado o no), no una relación. El `campo:` de una `VAL` es otra cosa: dice en qué campo del formulario sale el
  mensaje.

## Más reglas

- **El mensaje de error es parte de la validación.** Por eso las alternativas de un caso de uso
  no incluyen los fallos de las reglas.
- **Lo obvio también se escribe**: que un campo es requerido va en su línea (`requerido`) y, en la
  operación que lo envía, es una `VAL` con su mensaje.
- Una `RES` de campo sale junto a su campo en la ficha de la entidad, en la columna Restricciones,
  y no en la lista de restricciones de la entidad ni en la vista de las `RES`. Se revisa con la
  entidad: no tiene marca de revisado propia (ver [Revisado](revisado.md)). El `campo:` de una `VAL`
  no cambia nada de esto: dice en qué campo del formulario sale su mensaje.
- Una `RUI` que solo refleja en la pantalla una validación lo dice (`refleja VAL-02`): la que
  protege de verdad es la `VAL`.
- Cada regla lleva, si hace falta, un ejemplo con datos concretos y los requisitos que cubre.
