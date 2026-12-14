---
name: do-factory-fase-implementando
model: opus
description: Fase Implementando de la fábrica. Hace una tarea de tareas.md (o, si el issue no tiene tareas.md, todo su último plan), comprueba que compila, actualiza la wiki y termina con su commit y los campos de su informe de vuelta como salida estructurada, sin push.
argument-hint: "<ruta de entrada.json>"
disable-model-invocation: true
---

# /do-factory-fase-implementando $ARGUMENTS

Es el agente `fase` del contrato de los skills de la fábrica (`~/.claude/skills/do-factory-comun/contrato.md`): qué leer al empezar, cómo se compila y se prueba, qué se puede tocar en git y qué se hace al terminar. Los formatos están en `formatos.md`, en la misma carpeta.

Además de lo que lee todo agente (`contrato.md`, «Al empezar, leer»), de la entrada, el fichero `$ARGUMENTS`, usas `fase`, `motivo` y `carpeta_issue` (`<carpeta>` en lo que sigue). El `motivo` es por qué ha elegido esta fase `decidir-fase`, tal cual, y pide una sola unidad de trabajo: se hace esa y se termina.

## Cuándo toca

- Hay alguna unidad `[ ]` en `progreso.md`, o el issue tiene planes pero todavía no tiene `progreso.md`.
- El código de la aplicación no compila, o no se sabe: el último commit toca código y ningún informe posterior dice que compila.

## Terminada cuando

- Todas las unidades de `progreso.md` están `[x]` y corresponden a las tareas de `tareas.md` (o a la única unidad `TODO`, si no hay `tareas.md`), y el código de cada una existe.
- El último informe de Implementando o de Depurando, posterior al último commit que toca código de la aplicación, dice que **la aplicación compila**, con la orden y su resultado. Los tests no cuentan aquí: son de Depurando.

## Una vuelta: una unidad

### Qué unidad toca

- Si el motivo dice que **no compila**, la unidad es arreglar eso, aunque todas las tareas estén `[x]`.
- Si no, **la primera unidad `[ ]` de `progreso.md`**.
- Si no existe `progreso.md`, se crea primero con `formatos.md`, «progreso.md»: una línea por tarea de `tareas.md`, o una sola `TODO · <último plan>` si el issue no tiene `tareas.md`.
- **Sin `tareas.md`**, la unidad es todo lo que pide el último plan de la lista, en una vuelta.

### Cómo se hace

1. Leer el código afectado y cómo se hacen ya cosas parecidas en el proyecto: se siguen sus convenciones y nombres. Los nombres del dominio salen del glosario de la wiki.
2. Hacer la tarea siguiendo `diseno.md` (si está) y la tarea, sin salirse de ella. Lo Descartado y lo Fuera de alcance de los planes no se hace.
3. Cada decisión que no prevé el plan, a `do-factory-decidir`. Lo decidido va **directamente** al `ADR.md` de su parte en la wiki, con el número siguiente, y la regla que sale de él a la página que la aplica.
4. **Los tests no se escriben aquí**: los escribe Creando tests sin ver el código, para no heredar sus errores. Sí se pueden lanzar los que ya existen, con `do-software-factory-build`, y contar el resultado en el informe, pero no se arreglan.
5. **Compilar** la aplicación con el skill `do-software-factory-build`: `sh .claude/skills/do-software-factory-build/proyecto.sh compilar` (`contrato.md`, «Compilar y probar»). Si no compila, se arregla dentro de esta vuelta; si no se consigue, se cuenta en el informe y en `notas.md`. Si falla por el entorno y no por el código, es `fallo_entorno` y se termina.
6. Marcar la unidad `[x]` en `progreso.md` solo si está hecha y compila.

### La wiki

Es el último paso de cada unidad: la wiki cuenta cómo es el proyecto ahora, así que se actualiza en la misma vuelta que cambia el código. Se escribe con el skill `k-wiki`, en la carpeta `wiki` de la entrada.

- Las páginas que cambian por esta unidad: lo que dice la sección **Documentación** de los planes y lo que se haya hecho de verdad. Se escribe lo que hay en el código, no lo que decía el plan.
- Las **candidatas a ADR** de los planes que esta unidad pone en práctica: se escriben en el `ADR.md` de su parte con el número siguiente, y se apuntan en `progreso.md`, «Decisiones pasadas a la wiki», para no pasarlas dos veces. El plan no se toca.
- **Cómo se compila, se prueba y se arranca**, si esta unidad cambia algo de eso y la wiki lo cuenta. Las órdenes de las fases y de la fábrica son las de `do-software-factory-build`, que no se toca: si esta unidad pide cambiarlo, se dice en `notas.md` y en `hecho`: lo cambia la persona.
- `index.md` al crear, mover o borrar una página o cambiar su `description`.
- **Nunca se enlazan ni se mencionan los planes.**

### El informe

La unidad de trabajo es la tarea: `TAREA-03 · Proyecto Angular`, `TODO · spec.md`, o `compilación` si se ha arreglado solo eso. `compila` es obligatorio: la orden y lo que salió.

## Al terminar (obligatorio, aunque no se haya podido hacer nada)

La vuelta no ha terminado hasta hacer estos pasos, en este orden (`contrato.md`, «Al terminar, siempre»). Sin ellos, la vuelta siguiente no sabe qué ha pasado y la da por perdida.

1. **`notas.md`**: añadir al final de `<carpeta>/notas.md` qué se intentó, qué pasó y qué se probaría después (formato en `formatos.md`).
2. **Commit**, de todo lo que quede (si ya se hicieron commits durante la vuelta, este recoge el resto), en la rama del issue y **sin push**: los commits los sube la fábrica.
   ```bash
   git add -A
   git commit -m "[Implementando] <unidad de trabajo>: <resumen en una línea>"
   ```
   La sesión termina en la rama del issue, sin un rebase, un merge ni un cherry-pick a medias y sin haber reescrito la historia (`contrato.md`, «Git»): si no, la fábrica la descarta entera.
3. **Los campos del informe, como salida estructurada**, con el esquema `esquemas/fase.v1.json` de la carpeta de la entrada (`formatos.md`, «Los campos del informe»):
   - `version`: `1`; `unidad`, `hecho` y `queda`.
   - `compila`: `estado` (`si`, `no` o `no_probado`), la `orden` exacta de `do-software-factory-build` que se lanzó y su `resultado`.
   - `tests`: `estado` (`pasan`, `fallan` o `no_ejecutados`), la `orden` exacta de `do-software-factory-build` y su `resultado`.
   - `ha_surgido`: `tipo` (`nada`, `dudas`, `cambio_plan`, `nada_que_hacer` o `fallo_entorno`) y `detalle`: `D-nn en dudas.md`, `C-nn en cambios-plan.md` o qué falla del entorno.

   Lo que no se ha ejecutado se dice como no ejecutado: `no_probado` o `no_ejecutados`, con la orden y el resultado vacíos. Los commits no van en la salida.

No se comenta en el issue: la fábrica compone el informe con esta salida y lo publica después de subir los commits.
