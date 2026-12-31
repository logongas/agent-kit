---
description: Cómo marca la persona lo que ha revisado, qué cubre cada marca y cuándo deja de valer
---

# Revisado

Todo lo que hay en la especificación y en el diseño lo tiene que revisar una persona. Por eso cada
artefacto lleva una marca de **revisado** (✅ marcado, ☐ sin marcar).

## Qué cubre cada marca

**Una marca cubre solo lo que está escrito en ese artefacto.** Lo que tiene identificador o bloque
propio tiene su propia marca, aunque se vea dentro de otro artefacto: revisar una pantalla no es
revisar sus reglas, y revisar una entidad no es revisar sus operaciones. Por ejemplo:

- La **entidad** cubre su descripción, sus campos, sus relaciones y sus restricciones de campo (las
  `RES` con `campo:`, que no tienen marca propia: si cambia el texto, el mensaje o el ejemplo de una,
  la entidad vuelve a quedar sin revisar); no sus `RES` de entidad, sus `CC` ni sus operaciones.
- La **operación** cubre quién la hace y qué ve; no sus `VAL` ni sus `RN`.
- Una **operación no declarada** se revisa para confirmar que de verdad no se permite.
- El **caso de uso** cubre sus pasos, pantallas y alternativas; no las reglas de las operaciones
  que dispara ni sus escenarios.
- La **pantalla** cubre su boceto y adónde lleva cada botón; no sus `RUI`.
- Cada **diagrama** (de entidades, de pantallas, de estados, flujo de un caso de uso) tiene su
  propia marca: se revisa que la imagen de conjunto cuenta lo correcto.
- Los **supuestos** y las **preguntas** se marcan solos al confirmarlos, corregirlos o
  responderlos.

## Reglas

1. **La marca cae sola si cambia lo que cubre.** Se guarda una huella del texto revisado; si el
   texto cambia, la huella ya no coincide y el artefacto vuelve a estar sin revisar. Los cambios de
   sangría o de líneas en blanco no cuentan. Un diagrama cae si cambia cualquier artefacto que sale en él.
2. **«Revisado del todo» se calcula, no se marca.** Un artefacto con otros dentro está revisado del
   todo cuando lo están él y todos los suyos. La app lo enseña como progreso (`Cuenta 7/9`) en el
   artefacto, en cada vista y en el total.
3. **Solo la persona marca.** El agente nunca marca nada.
4. **Se guarda junto al markdown**, en `spec.json` (y `design.json`), no en la app ni en el
   navegador: la marca se ve al momento y, si no se puede guardar, se deshace y la app lo avisa.
   La fecha de la marca es la del día en que se guarda.
