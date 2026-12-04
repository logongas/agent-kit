---
name: do-factory-fase-depurando
model: opus
description: Fase Depurando de la fábrica. Compila todo y pasa los tests; si algo falla, arregla un solo fallo por vuelta después de encontrar su causa con do-factory-decidir en modo causa (el código, el test o un plan), y termina con su commit y su informe de vuelta.
argument-hint: "<carpeta-del-issue> \"<motivo>\""
disable-model-invocation: true
---

# /do-factory-fase-depurando <carpeta> "<motivo>"

Sigue `factory/contrato.md`: qué leer al empezar, cómo se trabaja y qué se hace al terminar. Los formatos están en `factory/formatos.md`.

## Cuándo toca

- Hay tests y el último informe que los ejecutó dice que alguno falla o no compila.
- Hay tests y ningún informe los ha ejecutado todos después del último commit que toca código o tests.

## Terminada cuando

- El último informe de Depurando, **posterior al último commit que toca código o tests**, dice que compila todo, tests incluidos, y que pasan todos los unitarios y los de API, con la orden y el resultado (cuántos pasan y que fallan 0).

## Una vuelta: un fallo

1. **Ejecutar todo**: compilar y pasar todos los tests con las órdenes de la página de desarrollo de la wiki (por ejemplo `./mvnw verify` en el servidor y la compilación del cliente).
2. **Si todo pasa**: no se toca nada. La vuelta deja su commit (con `notas.md`) y su informe con el resultado: eso es lo que da la fase por terminada.
3. **Si algo falla**, se elige **un solo fallo**: primero lo que no compila (código o tests), después el primer test que falla. Los demás se dejan para otras vueltas.
4. **Buscar la causa antes de tocar nada**, con `do-factory-decidir` en modo causa. Se le pasan la salida del fallo, el test, los planes y `notas.md` (lo que ya se probó). El culpable es uno de estos:
   - **El código**: se arregla el código.
   - **El test**: se arregla **sin debilitarlo** (no se quita una comprobación ni se relaja para que pase). Si lo que comprobaba ya no existe porque el plan lo quitó, se borra y se apunta en `progreso.md`, «Tests borrados», con el motivo.
   - **Un plan**: se apunta en `cambios-plan.md` con la prueba, y la vuelta termina ahí.
5. **Test o código, por la intención.** Un test está desactualizado **solo si un cambio deliberado, pedido por los planes del issue, cambió lo que comprueba**. Se mira con `git log` y `git diff` qué cambió y si lo pedía un plan. Si no, el fallo es del código. Que sea más fácil cambiar el test no es un motivo.
6. **Volver a ejecutar todo** después del arreglo, y contar el resultado en el informe. Si el arreglo rompe otra cosa, se cuenta: no se arregla también en esta vuelta.

## Qué queda escrito

- **La causa** del fallo va a `notas.md`: qué se vio, qué causas se descartaron y por qué. Solo es un ADR, en el `ADR.md` de su parte de la wiki, si deja una regla para el futuro.
- **La wiki**: si el arreglo cambia algo que la wiki cuenta, se actualiza en esta vuelta, siguiendo su `wiki-update.md`.

## El informe

La unidad de trabajo es el fallo: `SaludApiTest.devuelveOk`, `compilación de los tests`, o `nada que hacer` si todo pasa. **Compila** y **Tests** son obligatorios, con la orden y el resultado de la última ejecución, la de después del arreglo.

## Al terminar (obligatorio, aunque no se haya podido hacer nada)

La vuelta no ha terminado hasta hacer estos pasos, en este orden. Sin ellos, la vuelta siguiente no sabe qué ha pasado y la da por perdida.

1. **`notas.md`**: añadir al final de `<carpeta>/notas.md` qué se intentó, qué pasó y qué se probaría después (formato en `factory/formatos.md`).
2. **Commit y push**, de todo lo que quede (si ya se hicieron commits durante la vuelta, este recoge el resto):
   ```bash
   git add -A
   git commit -m "[Depurando] <unidad de trabajo>: <resumen en una línea>"
   git push origin issue-N
   git log --format='%h %s' <primer commit de la vuelta>^..HEAD
   ```
3. **El informe en el issue**, después del push: escribirlo en un fichero temporal con el formato de `factory/formatos.md`, «Los comentarios en el issue» (con los SHA de los commits de la vuelta sin comillas invertidas, para que GitHub los enlace; sin la marca de la fábrica, que la pone `issue_manager.sh`), y publicarlo:
   ```bash
   factory/lib/issue_manager.sh comentar N --fichero /tmp/informe.md
   ```

Escribir el informe solo en la respuesta no vale: lo que lee la fábrica es el comentario del issue.
