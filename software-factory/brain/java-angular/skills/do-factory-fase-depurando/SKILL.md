---
name: do-factory-fase-depurando
model: opus
description: Fase Depurando de la fábrica. Compila todo y pasa los tests; si algo falla, arregla un solo fallo por vuelta después de encontrar su causa con do-factory-decidir en modo causa (el código, el test o un plan), y termina con su commit y los campos de su informe de vuelta como salida estructurada, sin push.
argument-hint: "<ruta de entrada.json>"
disable-model-invocation: true
---

# /do-factory-fase-depurando $ARGUMENTS

Es el agente `fase` del contrato de los skills de la fábrica (`~/.claude/skills/do-factory-comun/contrato.md`): qué leer al empezar, cómo se compila y se prueba, qué se puede tocar en git y qué se hace al terminar. Los formatos están en `formatos.md`, en la misma carpeta.

Además de lo que lee todo agente (`contrato.md`, «Al empezar, leer»), de la entrada, el fichero `$ARGUMENTS`, usas `fase`, `motivo` y `carpeta_issue` (`<carpeta>` en lo que sigue). El `motivo` es por qué ha elegido esta fase `decidir-fase`, tal cual, y pide una sola unidad de trabajo: se hace esa y se termina.

## Cuándo toca

- Hay tests y el último informe que los ejecutó dice que alguno falla o no compila.
- Hay tests y ningún informe los ha ejecutado todos después del último commit que toca código o tests.

## Terminada cuando

- El último informe de Depurando, **posterior al último commit que toca código o tests**, dice que compila todo, tests incluidos, y que pasan todos los unitarios y los de API, con la orden y el resultado (cuántos pasan y que fallan 0).

## Una vuelta: un fallo

1. **Ejecutar todo**: compilar y pasar todos los tests con el skill `do-software-factory-build`: `sh .claude/skills/do-software-factory-build/proyecto.sh compilar` y `sh .claude/skills/do-software-factory-build/proyecto.sh test`, sin filtro. Si falla por el entorno y no por el código, es `fallo_entorno` y se termina: aquí se arreglan el código y los tests, nunca `proyecto.sh`.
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
- **La wiki**: si el arreglo cambia algo que la wiki cuenta, se actualiza en esta vuelta, con el skill `k-wiki`.

## El informe

La unidad de trabajo es el fallo: `SaludApiTest.devuelveOk`, `compilación de los tests`, o `nada que hacer` si todo pasa. `compila` y `tests` son obligatorios, con la orden y el resultado de la última ejecución, la de después del arreglo.

## Al terminar (obligatorio, aunque no se haya podido hacer nada)

La vuelta no ha terminado hasta hacer estos pasos, en este orden (`contrato.md`, «Al terminar, siempre»). Sin ellos, la vuelta siguiente no sabe qué ha pasado y la da por perdida.

1. **`notas.md`**: añadir al final de `<carpeta>/notas.md` qué se intentó, qué pasó y qué se probaría después (formato en `formatos.md`).
2. **Commit**, de todo lo que quede (si ya se hicieron commits durante la vuelta, este recoge el resto), en la rama del issue y **sin push**: los commits los sube la fábrica.
   ```bash
   git add -A
   git commit -m "[Depurando] <unidad de trabajo>: <resumen en una línea>"
   ```
   La sesión termina en la rama del issue, sin un rebase, un merge ni un cherry-pick a medias y sin haber reescrito la historia (`contrato.md`, «Git»): si no, la fábrica la descarta entera.
3. **Los campos del informe, como salida estructurada**, con el esquema `esquemas/fase.v1.json` de la carpeta de la entrada (`formatos.md`, «Los campos del informe»):
   - `version`: `1`; `unidad`, `hecho` y `queda`.
   - `compila`: `estado` (`si`, `no` o `no_probado`), la `orden` exacta de `do-software-factory-build` que se lanzó y su `resultado`.
   - `tests`: `estado` (`pasan`, `fallan` o `no_ejecutados`), la `orden` exacta de `do-software-factory-build` y su `resultado`.
   - `ha_surgido`: `tipo` (`nada`, `dudas`, `cambio_plan`, `nada_que_hacer` o `fallo_entorno`) y `detalle`: `D-nn en dudas.md`, `C-nn en cambios-plan.md` o qué falla del entorno.

   Lo que no se ha ejecutado se dice como no ejecutado: `no_probado` o `no_ejecutados`, con la orden y el resultado vacíos. Los commits no van en la salida.

No se comenta en el issue: la fábrica compone el informe con esta salida y lo publica después de subir los commits.
