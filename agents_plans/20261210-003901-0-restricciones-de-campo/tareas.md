---
description: Dos fases para aplicar el criterio de restricciones de campo y de entidad en human-markdown - back, skill y fixture primero, y front (columna Restricciones, enlaces, revisión) después.
sources:
  - resource: diseno.md
---

# Tareas · Restricciones de campo y de entidad

Aplica el [diseño](diseno.md) en dos fases: el back, el skill y el fixture, y después el front.

## Intención

La de [diseno.md](diseno.md): un criterio único para decidir si una restricción es de campo o de entidad, sin catálogo cerrado, y una columna «Restricciones» en la tabla de campos de la entidad. Esta fase de tareas solo reparte el trabajo; lo propio de cada fase está en su fichero.

## Contexto

El del diseño. Para aplicar:
- Las órdenes de compilar y probar del back y del front están en `human-markdown/README.md` y en sus `package.json`.
- `human-markdown/app/` es la app compilada y **no se edita a mano**: un hook `pre-commit` la recompila al commitear código de la app.
- `human-markdown/back/dist/` es salida compilada que git ignora: no se versiona ni se toca a mano (un build lo regenera).
- La carpeta vacía `agents_plans/20261209-174027-0-restricciones-de-campo` no es de este plan.

## Fases

1. [Fase 1 · Back, skill y fixture](tareas-001.md): `build` deja de aceptar `obligatorio` y `único` como modificadores, comprueba el `campo:` de las `RES`, el modelo y el schema pierden `obligatorio` y `unico`, el skill documenta el criterio y la lista de restricciones habituales, y el fixture del banco se actualiza. El front sigue funcionando.
2. [Fase 2 · Front](tareas-002.md): columna Restricciones, las `RES` de campo como frase con popover, enlaces a la fila del campo, sin casilla y dentro de la huella de la entidad, `/reglas/RES` solo con las de entidad y su nota.

## Decisiones

Las del [diseño](diseno.md#decisiones).

## Documentación

Se actualiza al acabar cada fase, con `/do-plan-aplicar` (no son tareas con check). La wiki cuenta cómo es el proyecto ahora, sin «antes» ni planes.

**Al acabar la fase 1:**
- `agents_wiki/human-markdown/back/conversion.md` (L68 y L157): los modificadores de la línea del campo (`requerido` y condiciones en texto libre, `calculado`; `obligatorio`, `único` y `autogenerado` son error: un autogenerado es un calculado con una `CC` de número consecutivo), y que el `campo:` de una `RES` se comprueba (atributo que existe, no relación, no calculado) mientras el de una `VAL` no.
- `agents_wiki/human-markdown/dominio/reglas.md` (L2-11 y L29): el criterio campo / entidad con sus ejemplos, y que una `RES` con `campo:` es de campo y sin él es de entidad (la frase actual «sale junto a ese campo en la ficha» pasa a hablar de la columna Restricciones).
- `agents_wiki/human-markdown/dominio/glosario.md` (L35): la «Restricción» (`RES`) de entidad y la «Restricción de campo» (la corta en la línea del campo o la `RES` con `campo:`).
- `agents_wiki/human-markdown/back/ADR.md`: **ADR-09 nuevo**, con este texto propuesto:

  ```markdown
  ## ADR-09 · Una restricción es de campo si solo necesita el valor del campo; no hay catálogo cerrado

  **Contexto:** hacía falta decidir dónde vive cada restricción y cómo la ve la persona. Se probó un catálogo cerrado de restricciones de campo (14 ids, duplicado a mano en back, front y schema) y se rechazó.
  **Decisión:** una restricción es de campo si se comprueba con solo el valor del campo y el reloj (`hoy`, `ahora`), y es corta, una pequeña expresión que da verdadero o falso; si necesita otros campos, otros registros, el estado anterior, otra entidad o un algoritmo (la letra del DNI), es de entidad aunque nombre un solo campo. En la duda, de entidad. Lo decide el agente al escribir la spec y la persona lo revisa. Se marca con la propia `RES`: con `campo:` es de campo, sin él es de entidad. La corta va en la línea del campo como texto libre (`requerido`, `> 0`); `obligatorio`, `único` y `autogenerado` no son modificadores (`único` es de entidad; un autogenerado es un `calculado` con una `CC` de número consecutivo). `build` solo comprueba que el `campo:` es un atributo que existe y no es calculado.
  **Alternativas descartadas:** el catálogo cerrado (limita lo que se escribe y se duplica en tres sitios); un algoritmo como restricción de campo (no se puede escribir como una expresión); los atributos `afecta:`/`ambito:` (basta `campo:`); `único` como excepción en la línea (necesita otros registros); avisos de `build` por palabras clave («otro», «solo uno», «no se cambia»), que son frágiles.
  **Consecuencias:** una restricción de entidad escondida bajo un campo se perdería, por eso en la duda es de entidad. El `campo:` de la `VAL` de una acción es otra cosa y no cambia.
  ```

**Al acabar la fase 2:**
- `agents_wiki/human-markdown/front/artefacto.md` (L24, L77-85, L143-151 y L192-198): la columna Restricciones de la tabla de campos (qué lleva), que las `RES` de campo se ven en ella como frase con popover y no en el panel «Reglas» de la ficha, y que `/reglas/RES` solo lista las de entidad.
- `agents_wiki/human-markdown/dominio/revisado.md` (L16): la marca de revisado de la entidad cubre también sus `RES` de campo (entran en su huella) y estas no tienen casilla propia.
- `agents_wiki/human-markdown/dominio/reglas.md`: que las `RES` de campo se revisan con la entidad.
- `agents_wiki/human-markdown/front/ADR.md`: **ADR-18 nuevo**, con este texto propuesto:

  ```markdown
  ## ADR-18 · Las restricciones de campo se ven y se revisan con su campo, sin casilla propia

  **Contexto:** las `RES` con `campo:` salían en la lista de reglas de la entidad y de `/reglas/RES`, lejos del campo al que restringen, cada una con su casilla de revisado.
  **Decisión:** las `RES` de campo salen en la columna «Restricciones» de la tabla de campos, como una frase; el mensaje y los ejemplos, en el popover de referencias. No tienen clave ni casilla: se revisan con la entidad y su contenido entra en la huella de la entidad. `/reglas/RES` y el panel «Reglas» de la ficha solo listan las de entidad, y el enlace a una `RES` de campo lleva a su fila en la entidad.
  **Alternativas descartadas:** dibujarlas enteras bajo la fila del campo (la tabla se hace larga); darles casilla propia (la restricción se revisa con el campo, y el avance de `/reglas/RES` dejaría de coincidir con su lista).
  **Consecuencias:** un cambio en una restricción de campo vuelve a marcar la entidad como cambiada. Cada `RES` de campo solo se ve en la entidad, no en `/reglas/RES`.
  ```
- `agents_wiki/index.md`: solo si cambia la `description` de alguna página.

## Dudas pendientes

Las de [diseno.md](diseno.md#dudas-pendientes).

## Descartado

Lo del [diseño](diseno.md#descartado).

## Fuera de alcance

Lo del [diseño](diseno.md#fuera-de-alcance).
