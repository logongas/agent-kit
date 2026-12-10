---
description: Criterio único para decidir si una restricción es de campo o de entidad en human-markdown, sin catálogo cerrado, con una columna «Restricciones» en la tabla de campos de la entidad.
---

# Diseño · Restricciones de campo y de entidad

Un solo criterio decide dónde vive una restricción: de **campo** si se comprueba mirando solo el valor de ese campo (y el reloj), de **entidad** si necesita algo más. Las de campo se ven en una columna nueva «Restricciones» de la tabla de campos de la entidad; las de entidad siguen en `/reglas/RES` y en el panel «Reglas» de la ficha.

## Intención

**Problema.** Hoy una restricción de un campo no tiene un sitio claro. En la línea del campo del `spec.md` se escriben «modificadores» libres (`obligatorio`, `único`, `> 0`) que la app mezcla con el tipo en la columna Tipo, y una `RES` puede llevar `campo:` pero el build no comprueba que ese campo exista ni qué clase de regla es. Una restricción de entidad (única, «no se cambia», `fechaFin > fechaInicio`) se puede esconder bajo un campo y perderse, y no hay ninguna instrucción que diga al agente cuándo una restricción es de un campo y cuándo de la entidad.

**Qué se quiere.**
- Un criterio único y sin catálogo cerrado: una restricción de campo puede ser cualquiera mientras sea corta y se pueda escribir como una pequeña expresión que da verdadero o falso con solo el valor del campo y el reloj.
- Que el agente lo aplique al escribir la spec y la persona lo revise, con ejemplos en las instrucciones.
- Que la tabla de campos enseñe en una columna todo lo que restringe el valor de cada campo.

**Antecedente descartado.** Una sesión anterior implementó un catálogo cerrado de 14 restricciones (código, schema, front y ADR) que la persona rechazó y se deshizo con un rollback de git: no queda nada en los fuentes (solo un `human-markdown/back/dist/` antiguo que git ignora y una carpeta vacía `agents_plans/20261209-174027-0-restricciones-de-campo`). Este plan parte del código sin catálogo.

## Contexto

Estado actual del código (no hay catálogo cerrado en ningún sitio):

- **Back**, `human-markdown/back`:
  - La línea de un campo es `nombre: tipo, mod1, mod2 — nota`. `entidad.ts:120-137` la separa; `markdown-to-spec.service.ts:143-161` (`campo()`) convierte `obligatorio`, `calculado`, `autogenerado` y `unico` (sin tildes) en booleanos, descarta `opcional` y manda el resto (`> 0`) a `condiciones: string[]`.
  - Modelo `spec.model.ts:43-57` (`SpecCampo`) y schema `schema/spec.schema.json:148-168` (`$defs/campo`, `additionalProperties:false`).
  - Una `RES` (`spec.model.ts:74-78`, schema `:190-198`) admite `campo` y `mensaje` (`ATRIBUTOS_REGLA`, `parser/helpers.ts:198-204`). `campo` es texto libre y **no se comprueba** (comentario de cabecera de `spec-semantica.service.ts:16-17`: «puede nombrar una relación»). La única regla cuyo campo se comprueba es la `CC` (`spec-semantica.service.ts:527-540`).
  - `build` (`src/cli.ts:112-190`) solo tiene errores, sin canal de avisos.
- **Front**, `human-markdown/front/src/app`:
  - Tabla de campos `features/entidad/componentes/campos/` (`campos.html`, `campos.ts`, `filas-campos.ts`): columnas Campo · Tipo · Notas. Los modificadores (`mods`, construidos en `core/spec/modelo.ts:648-654` `campoDe`) salen como texto en la columna Tipo; `reglasExtra` (las `RES` con `campo:` cuyo id no está ya en la nota) salen como chips `mlt-ref` en Notas.
  - Las `RES` salen todas, con y sin `campo`, en el panel «Reglas» de la ficha (`entidad.html:33-46`) y en `/reglas/RES` (`regla-pagina.html:89-91`).
  - Cada `RES` tiene clave de revisión propia (clave = id, `modelo.ts:583`) y casilla `mlt-revision-check`; la huella de `entidad:<nombre>` (`modelo.ts:598-604`) no incluye las reglas, que van como `hijos`.
  - Los enlaces a una regla acaban en `rutaDeReferencia` (`core/spec/enlaces.ts:7-16`), que lleva siempre a `/reglas/<id>`. `ref.ts` y `ref-popover.ts` hacen `navigate(ruta)` sin `queryParams`. Ya existe el mecanismo `/entidades/<E>?campo=<c>` que abre la pestaña Datos y destaca la fila del campo (`entidad.ts:75-92`, `idDeCampo` en `filas-campos.ts:27`).
- **Skill**: `skills/global/human-markdown/references/formato.md` (ejemplo de entidad L151-175, línea de campo L183-192, tabla de reglas L424-431) y `references/ejemplo-spec.md`.
- **Wiki** `agents_wiki/human-markdown/`: `dominio/reglas.md`, `dominio/revisado.md`, `dominio/glosario.md`, `front/artefacto.md`, `back/conversion.md` y los `ADR.md` de `back/` y `front/`.
- **Fixture** `human-markdown/back/test/fixtures/banco-cuentas/` (`spec.md`, `spec.json`, `prototipo-bloques.json`): sus `RES` no llevan `campo:`; sí hay `único` en las líneas 84, 93 y 222 del `spec.md`.

## Cuerpo

### 1. El criterio

**Restricción de campo.** Se puede comprobar mirando solo el valor de ese campo en un registro.
- El reloj no cuenta como valor externo: `hoy`, `ahora`, `hoy − 18 años`.
- Es corta, una pequeña **expresión** lógica que da verdadero o falso, escribible formalmente con solo el valor del campo y el reloj.
- **Un algoritmo no es una expresión**: si para comprobarlo hace falta un procedimiento (la letra del DNI, el dígito de control de un IBAN), no es de campo **aunque solo mire un campo**. Es de entidad.
- Ejemplos: requerido, longitud mínima, «solo dígitos», `< 1000`, cumple una expresión regular, `fecha < hoy`.

**Restricción de entidad.** Necesita algo más que el valor del campo o más que una expresión: otros registros, otros campos, el estado anterior, otra entidad, o un algoritmo. Vale aunque la regla mencione un solo campo y aunque sea muy simple.
- Ejemplos: único o «solo uno lo es», «el código no se cambia», `fechaFin > fechaInicio`, «`apiKey` es obligatoria si `tipo` es EMPRESA», «el DNI lleva la letra que le corresponde».

**En la duda, entidad.** Una regla de entidad no se pierde; una escondida bajo una columna, sí.

**Lo decide el agente al escribir la spec** y la persona revisa y corrige.

### 2. Cómo se escribe (spec.md)

- **Corta, en la línea del campo**, como un modificador de texto libre: `importe: decimal(2), requerido, > 0`. La app la muestra tal cual en la columna.
- **Elaborada** (sigue siendo una expresión sobre el valor del campo, pero necesita explicación, mensaje o ejemplo): una `RES` con `campo:`.
- **De entidad**: una `RES` sin `campo:`.
- No hay atributos nuevos (`afecta:` y `ambito:` descartados): lo marca la propia `RES`, con `campo:` es de ese campo y sin él es de la entidad.
- `campo:` dentro de `valida:` de una acción es **otra cosa** y no cambia: dice en qué campo del formulario sale el mensaje de error.
- `obligatorio` y `único` **dejan de ser modificadores**: se escribe `requerido` (texto libre, como cualquier otra restricción) y la unicidad es una `RES` de entidad. Si el `spec.md` los usa, `build` da error con un mensaje que dice qué escribir.
- `calculado` sigue siendo un modificador especial: el valor no lo escribe la persona, lo calcula el programa, y un campo así no admite restricciones. Cómo se calcula lo dice su regla `CC` del bloque `calculados:` (`calculo:`).
- `autogenerado` **deja de ser un modificador**: un campo autogenerado es un calculado cuya `CC` dice `calculo: número consecutivo` (los `id` del fixture del banco llevan su `CC`). Las instrucciones lo explican. `opcional` se sigue ignorando como hasta ahora.

### 3. Modelo (spec.json)

- Se quitan `obligatorio`, `unico` y `autogenerado` del campo (modelo, schema y `campoDe`). Lo que no es `calculado` va a `condiciones: string[]` (nombre actual, se mantiene).
- `calculado` se mantiene como booleano.

### 4. `build`

- Deja de interpretar `obligatorio`, `único` y `autogenerado` y da error con la línea si aparecen (mensajes: «`obligatorio` ya no es un modificador: escribe `requerido`», «`único` es una restricción de entidad: escribe una `RES` sin `campo:`», «`autogenerado` ya no es un modificador: escribe `calculado` y una `CC` con `calculo: número consecutivo`»).
- El `campo:` de una `RES` debe ser un **atributo** de su entidad:
  - Error si no existe.
  - Error si es una relación (una regla sobre una relación es de entidad: se le quita el `campo:`).
  - Error si es un campo `calculado` (no admite restricciones).
- No hay avisos por palabras clave ni canal de avisos nuevo.
- El `campo:` de una `VAL` no se comprueba, como hoy.

### 5. Pantalla

Tabla de campos de la entidad (la de atributos; la de relaciones no cambia): **Campo · Tipo · Restricciones · Notas**.

- **Tipo**: chip del tipo con su tamaño (`texto(9)`, `decimal(2)`). Ya no lleva modificadores.
- **Restricciones**, siempre visible, sin botón desplegable, sin color:
  - Las restricciones de la línea tal como están escritas (`requerido`, `> 0`...), separadas por « · ».
  - Si el tipo es enumerado, sus valores («Valores: A · B · C»); lo que hoy el campo de estado saca en Notas pasa aquí.
  - Un campo `calculado` lleva solo la palabra «Calculado» **en gris**; cómo se calcula está en su `CC`, en el panel «Reglas» de la ficha.
  - Cada `RES` de campo, como una frase corta (su texto, por ejemplo «El DNI lleva letra válida»). Al ponerse encima o clicar sale el popover de referencias de hoy con su mensaje y sus ejemplos. **Sin casilla de revisado.**
  - Un campo sin restricciones deja la celda vacía (no hay «Opcional»).
  - Sin franja ni asterisco para los obligatorios: «requerido» es una restricción más.
- **Notas**: solo la nota libre de la línea (`— DNI o CIF`), lo que ayuda a entender el campo sin ser una restricción.
- **Enlaces** a una `RES` de campo (desde un caso de uso, una nota, el popover): llevan a su fila en la entidad (`/entidades/<E>?campo=<c>`, que ya abre la pestaña Datos y destaca la fila), no a `/reglas/`.
- **`/reglas/RES`**: lista y cuenta solo las `RES` de entidad, con una nota arriba: «Las restricciones de campo se ven en Entidades, junto a su campo».
- **Panel «Reglas» de la ficha de entidad**: solo las `RES` de entidad.

### 6. Revisión

Las `RES` de campo **no tienen clave ni casilla propias**: se revisan con la entidad, como sus campos. Su contenido entra en la huella de `entidad:<nombre>`, de modo que si cambia el texto, el mensaje o el ejemplo de una, la entidad vuelve a salir como «cambió desde que la revisaste». El avance de `/reglas/RES` y el contador global cuentan solo las `RES` de entidad.

### 7. Para `formato.md` (lo que lee el agente)

- El criterio del alcance (apartado 1) con ejemplos de cada tipo.
- «Una restricción de campo es corta, una pequeña expresión que da verdadero o falso, escribible con solo el valor del campo y el reloj. Si no se puede, es de entidad. En la duda, entidad.»
- Quitar cualquier tabla de catálogo de restricciones (no la tabla de los cinco tipos de regla).
- Corregir el ejemplo de entidad (L151-175): hoy una `RES` lleva `campo: disponible`, que no es un campo declarado en esa entidad.
- La lista de restricciones de campo habituales de abajo, como ayuda (no es un catálogo cerrado: puede ser cualquier otra).

**Lista de restricciones de campo habituales** que se copia a `formato.md` tal cual, como ayuda (no es un catálogo cerrado: puede ser cualquier otra que sea una expresión corta):

| Familia | Ejemplos de cómo se escriben en la línea del campo |
|---------|----------------------------------------------------|
| Obligatoriedad | `requerido` (ni vacío ni en blanco) |
| Longitud | `mínimo 5 caracteres`, `máximo 100 caracteres`, `entre 5 y 100 caracteres` |
| Formato | `solo dígitos`, `solo letras`, `cumple /^[A-Z]{2}\d{6}$/`, `email`, `url`, `código postal de 5 dígitos` |
| Valor numérico | `> 0`, `≥ 0`, `< 1000`, `entre 1 y 12` |
| Fecha u hora | `anterior a hoy`, `hoy o anterior`, `posterior a hoy`, `hoy o posterior`, `anterior a hoy − 18 años`, `posterior a ahora` |
| Valores posibles | los de un enumerado (van en el tipo: `enum(A, B, C)`) |
| Lista | `mínimo 1 elemento`, `máximo 5 elementos` |

No entran en esa lista porque **son de entidad** (`RES` sin `campo:`):
- Los **algoritmos** (letra del DNI, dígito de control, IBAN, validez de un teléfono): no se pueden escribir como una expresión, así que no son de campo aunque solo miren un campo.
- Todo lo que necesita **otro campo, otros registros, el usuario o un fichero** (`único`, `fechaFin > fechaInicio`, «obligatoria si `tipo` es EMPRESA», `igual que`, `distinto de`, tamaño o tipo de un fichero).

## Decisiones

Todas tomadas con el usuario.

1. **Sin catálogo cerrado.** Una restricción de campo es cualquiera mientras sea corta; el catálogo duplicado a mano en back, front y schema se descarta.
2. **Un solo criterio**: de campo si se comprueba con el valor del campo y el reloj, de entidad si no; en la duda, entidad. Lo decide el agente y lo revisa la persona.
3. **Se marca con la propia `RES`** (`campo:` o no); sin atributos nuevos.
4. **`único` no es excepción**: es una `RES` de entidad y `build` da error si aparece como modificador.
5. **`obligatorio` desaparece como booleano**: `requerido` es texto libre, una restricción más; `obligatorio` en la línea da error.
6. **`build` solo comprueba** que el `campo:` de una `RES` es un atributo que existe y no es calculado (relación = error). Sin avisos por palabras clave ni canal de avisos.
7. **Las `RES` de campo salen en la columna Restricciones solo como frase**, con mensaje y ejemplos en el popover (cambia el resumen inicial, que las dibujaba enteras bajo la fila).
8. **Sin casilla de revisado para las `RES` de campo**: se revisan con la entidad y entran en su huella (cambia el resumen inicial, que les daba casilla). El avance de `/reglas/RES` cuenta solo las de entidad.
9. **Notas se queda** para la nota libre; **Tipo** lleva solo el tipo y su tamaño; los valores de un enum y `calculado` (en gris) van en Restricciones.
10. **Visual sin color y sin franja ni asterisco** para los obligatorios; un campo sin restricciones deja la celda vacía.
11. **Instrucciones para el agente**: una lista de restricciones de campo habituales, solo las que son una expresión, que se copia a `formato.md` (tabla del apartado 7).
12. **Un algoritmo no es una restricción de campo**, aunque mire un solo campo (la letra del DNI): una restricción de campo tiene que poder escribirse como una expresión. Es de entidad.
13. **`/reglas/RES-xx` de una `RES` de campo redirige** a la fila de su campo en la entidad.
14. **La propiedad del JSON se sigue llamando `condiciones`**, y el texto de «Valores: A · B · C» y del gris del calculado es el de este diseño.
15. **`autogenerado` desaparece como modificador**: un autogenerado es un `calculado` cuya `CC` dice `calculo: número consecutivo`. La columna enseña de un calculado solo la palabra «Calculado» en gris.

**Candidatas a ADR**:
- Decisiones 1, 2, 3, 4, 5, 6, 12 y 15 → `agents_wiki/human-markdown/back/ADR.md` (ADR-09).
- Decisiones 7 y 8 → `agents_wiki/human-markdown/front/ADR.md` (ADR-18).

El texto propuesto está en la sección «Documentación» de [tareas.md](tareas.md).

## Dudas pendientes

Sin respuesta del usuario; las toma quien aplique el plan con el criterio que se da y avisa si choca con algo:

1. **Código y vocabulario del front**: hoy `Campo.obligatorio` también lo usa el diagrama de entidades y `mlt-campo` (`marcas()`); al quitarlo hay que decidir cómo se ven ahí las restricciones. La propuesta es mostrar solo `calculado` en esos sitios y no repetir las restricciones.

## Descartado

- **Catálogo cerrado de restricciones de campo** (14 ids): duplicado a mano en back, front y schema, y limita lo que se puede escribir.
- **Atributos `afecta:` y `ambito:`** en la `RES`: bastante con `campo:` o no. Se pierde el aviso «ver RES-08» en la columna de un campo; se puede añadir más adelante.
- **Avisos de `build` por palabras clave** («otro», «solo uno», «no se cambia») y canal de avisos: frágiles.
- **`único` como excepción en la línea**, como `obligatorio`: contradice el criterio, y la unicidad necesita otros registros.
- **Casilla de revisado propia** para las `RES` de campo: se revisan con la entidad.
- **`RES` de campo dibujadas enteras bajo su fila**: la columna solo lleva su frase, con el resto en el popover.
- **Franja negra o asterisco** para el campo obligatorio, y la palabra «Opcional» en gris.
- **Mantener `obligatorio` como booleano** que solo se muestra como «Requerido»: ya no es un check, es una restricción más.
- **`campo:` de una `RES` que apunta a una relación**: ya no se permite.
- **Un algoritmo (letra del DNI) como `RES` de campo elaborada**: no se puede escribir como una expresión, así que es de entidad.
- **`autogenerado` como modificador aparte**: es un calculado cuyo cálculo es un número consecutivo.
- **Enseñar en la columna el texto del `calculo:` de un calculado**: ya sale en su `CC` en el panel «Reglas».

## Fuera de alcance

- El `spec.md` del **banco** (otro repositorio) con las `RES` que llevan `campo:` (`RES-09`, `RES-01`, `RES-10`, `RES-26`, `RES-22`, `RES-12`, `RES-20`, `RES-31`, `RES-11`, `RES-05`). Hay que corregirlo allí: dará errores de `build` (`único`, `obligatorio`, `campo:` a una relación o a un calculado) hasta entonces.
- Avisos de `build` y cualquier canal de avisos nuevo.
- El `campo:` de las `VAL` y `valida:` de las acciones.
- Borrar la carpeta vacía `agents_plans/20261209-174027-0-restricciones-de-campo` y limpiar `human-markdown/back/dist/` (la ignora git).
