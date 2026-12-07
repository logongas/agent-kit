---
description: Los cinco tipos de regla (RES, CC, VAL, RN, RUI), dónde se escribe cada uno y cómo elegir el tipo
---

# Reglas

No hay una lista de reglas suelta: cada regla es de un tipo y se escribe donde se aplica.

| Tipo | Qué es | Dónde vive |
|------|--------|------------|
| `RES` restricción | Se cumple **siempre**, en todas las operaciones de la entidad | En la entidad |
| `CC` campo calculado | Un valor que pone el sistema; nadie lo escribe | En la entidad |
| `VAL` validación | Se comprueba **antes** de una operación. Si falla no cambia nada y se ve su mensaje | En la operación |
| `RN` regla de negocio | Lo que el sistema **hace después** de una operación aceptada. Nunca bloquea | En la operación |
| `RUI` regla de pantalla | Solo cambia **lo que se ve**: mostrar, ocultar, avisar, valores por defecto | En la pantalla |

## Cómo se elige el tipo

- «No puedes» → `VAL`.
- «Ahora hago esto» → `RN`.
- «Ahora ves esto» → `RUI`.
- Un valor que pone el sistema → `CC`.

## Más reglas

- **El mensaje de error es parte de la validación.** Por eso las alternativas de un caso de uso
  no incluyen los fallos de las reglas.
- **Lo obvio también se escribe**: que un campo es obligatorio es una `VAL` con su mensaje.
- Una `RES` o una `VAL` puede decir a qué campo afecta; entonces sale junto a ese campo en la ficha
  de la entidad.
- Una `RUI` que solo refleja en la pantalla una validación lo dice (`refleja VAL-02`): la que
  protege de verdad es la `VAL`.
- Cada regla lleva, si hace falta, un ejemplo con datos concretos y los requisitos que cubre.
