---
name: do-factory-fase-implementando
model: opus
description: Fase Implementando de la fábrica. Hace una tarea de tareas.md (o, si el issue no tiene tareas.md, todo su último plan), comprueba que compila, actualiza la wiki y termina con su commit y su informe de vuelta.
argument-hint: "<carpeta-del-issue> \"<motivo>\""
disable-model-invocation: true
---

# /do-factory-fase-implementando <carpeta> "<motivo>"

Sigue `factory/contrato.md`: qué leer al empezar, cómo se trabaja y qué se hace al terminar. Los formatos están en `factory/formatos.md`.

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
- Si no existe `progreso.md`, se crea primero con `factory/formatos.md`, «progreso.md»: una línea por tarea de `tareas.md`, o una sola `TODO · <último plan>` si el issue no tiene `tareas.md`.
- **Sin `tareas.md`**, la unidad es todo lo que pide el último plan de la lista, en una vuelta.

### Cómo se hace

1. Leer el código afectado y cómo se hacen ya cosas parecidas en el proyecto: se siguen sus convenciones y nombres. Los nombres del dominio salen del glosario de la wiki.
2. Hacer la tarea siguiendo `diseno.md` (si está) y la tarea, sin salirse de ella. Lo Descartado y lo Fuera de alcance de los planes no se hace.
3. Cada decisión que no prevé el plan, a `do-factory-decidir`. Lo decidido va **directamente** al `ADR.md` de su parte en la wiki, con el número siguiente, y la regla que sale de él a la página que la aplica.
4. **Los tests no se escriben aquí**: los escribe Creando tests sin ver el código, para no heredar sus errores. Sí se pueden lanzar los que ya existen y contar el resultado en el informe, pero no se arreglan.
5. **Compilar** la aplicación con la orden de la página de desarrollo de la wiki. Antes de que exista esa página (el primer issue la crea), con la que diga el plan. Si no compila, se arregla dentro de esta vuelta; si no se consigue, se cuenta en el informe y en `notas.md`.
6. Marcar la unidad `[x]` en `progreso.md` solo si está hecha y compila.

### La wiki

Es el último paso de cada unidad: la wiki cuenta cómo es el proyecto ahora, así que se actualiza en la misma vuelta que cambia el código. Antes de escribir, leer su `wiki-update.md`.

- Las páginas que cambian por esta unidad: lo que dice la sección **Documentación** de los planes y lo que se haya hecho de verdad. Se escribe lo que hay en el código, no lo que decía el plan.
- Las **candidatas a ADR** de los planes que esta unidad pone en práctica: se escriben en el `ADR.md` de su parte con el número siguiente, y se apuntan en `progreso.md`, «Decisiones pasadas a la wiki», para no pasarlas dos veces. El plan no se toca.
- **La página de desarrollo** (cómo se compila, se prueba y se arranca), si esta unidad cambia algo de eso. La leen todas las fases y el bucle antes de fusionar: las órdenes tienen que ser exactas y estar probadas.
- `index.md` al crear, mover o borrar una página o cambiar su `description`.
- **Nunca se enlazan ni se mencionan los planes.**

### El informe

La unidad de trabajo es la tarea: `TAREA-03 · Proyecto Angular`, `TODO · spec.md`, o `compilación` si se ha arreglado solo eso. **Compila** es obligatorio: la orden y lo que salió.

## Al terminar (obligatorio, aunque no se haya podido hacer nada)

La vuelta no ha terminado hasta hacer estos pasos, en este orden. Sin ellos, la vuelta siguiente no sabe qué ha pasado y la da por perdida.

1. **`notas.md`**: añadir al final de `<carpeta>/notas.md` qué se intentó, qué pasó y qué se probaría después (formato en `factory/formatos.md`).
2. **Commit y push**, de todo lo que quede (si ya se hicieron commits durante la vuelta, este recoge el resto):
   ```bash
   git add -A
   git commit -m "[Implementando] <unidad de trabajo>: <resumen en una línea>"
   git push origin issue-N
   git log --format='%h %s' <primer commit de la vuelta>^..HEAD
   ```
3. **El informe en el issue**, después del push: escribirlo en un fichero temporal con el formato de `factory/formatos.md`, «Los comentarios en el issue» (con los SHA de los commits de la vuelta sin comillas invertidas, para que GitHub los enlace; sin la marca de la fábrica, que la pone `issue_manager.sh`), y publicarlo:
   ```bash
   factory/lib/issue_manager.sh comentar N --fichero /tmp/informe.md
   ```

Escribir el informe solo en la respuesta no vale: lo que lee la fábrica es el comentario del issue.
