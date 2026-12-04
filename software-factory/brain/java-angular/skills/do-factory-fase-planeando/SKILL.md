---
name: do-factory-fase-planeando
model: opus
description: Fase Planeando de la fábrica. Escribe o repasa un solo plan de la carpeta de un issue (prd.md, spec.md, diseno.md o tareas.md, los que pida el issue), sin preguntar, y termina con su commit y su informe de vuelta.
argument-hint: "<carpeta-del-issue> \"<motivo>\""
disable-model-invocation: true
---

# /do-factory-fase-planeando <carpeta> "<motivo>"

Sigue `factory/contrato.md`: qué leer al empezar, cómo se trabaja y qué se hace al terminar. Los formatos están en `factory/formatos.md`.

## Cuándo toca

- Falta alguno de los planes que pide el issue en su sección `Planes` (los marcados; ver `factory/formatos.md`, «Los planes»).
- Hay algún cambio `[ ]` en `cambios-plan.md`.
- `factory/planes-desfasados.sh <carpeta>` da algún plan desfasado.

## Terminada cuando

- Existen todos los planes que pide la sección `Planes` del issue, completos (con todas sus secciones) y coherentes entre sí y con el cuerpo del issue.
- `cambios-plan.md` no tiene ningún cambio `[ ]`.
- `factory/planes-desfasados.sh <carpeta>` da `desfasados: 0`.

## Una vuelta: un plan

### Qué plan toca

El primero de esta lista, y solo ese:

1. El que pide el **primer cambio `[ ]`** de `cambios-plan.md`.
2. El **primer plan desfasado**, en el orden de la lista del issue.
3. El **primer plan que falta**, en el orden de la lista del issue.

Si el motivo de `siguiente-fase` apunta a otro, manda esta lista, y se dice en el informe.

### Qué lleva cada plan

| Plan | Qué cuenta |
| --- | --- |
| `prd.md` | El problema, los usuarios, el alcance y las prioridades. Sin detalles técnicos |
| `spec.md` | El comportamiento, con criterios de aceptación numerados `ESC-nn`, cada uno comprobable |
| `diseno.md` | Los datos, las interfaces (el contrato de la API: rutas, cuerpos, códigos) y los flujos |
| `tareas.md` | Pasos pequeños y ordenados `TAREA-nn`, cada uno con su línea `Tests:`. Una tarea cabe en una vuelta: si no, se parte |

**En `tareas.md` ninguna tarea es escribir tests.** Los tests los escribe la fase Creando tests, después del código y sin leerlo, para no heredar sus errores. Se piden con la línea `Tests:` de la tarea que hace el código: la tarea del endpoint lleva `Tests: API`, no hay una tarea aparte para su test.

Cada plan parte del anterior de la lista y del cuerpo del issue. Lo que ya dice el anterior no se copia: se enlaza. Las Decisiones, lo Descartado y lo Fuera de alcance de los anteriores siguen valiendo.

### Cómo se escribe

1. **Investigar antes**: el código (si lo hay) y la wiki. Si el plan va a cambiar código, mirar cómo se hacen ya cosas parecidas en el proyecto. Para buscar en mucho código, un subagente `Explore` con `model: "sonnet"`, diciéndole que no modifique nada y que devuelva ficheros y líneas.
2. **Lo que el issue no dice no se esquiva.** Si algo cambia el comportamiento que verá quien use la aplicación (qué pasa con una entrada vacía o mal formada, límites, errores, permisos) y el issue no lo dice, no se manda a «Fuera de alcance»: es una duda. «Fuera de alcance» es solo para lo que el issue excluye o lo que es claramente de otro issue. Si el issue dice que algo lo decide la persona, va directo a `dudas.md`.
3. **Cada duda, a `do-factory-decidir`**, en modo diseño. Lo decidido va a la sección **Decisiones** del plan, en formato ADR (contexto, decisión, alternativas descartadas, consecuencias). Si es una regla que condiciona cambios futuros, se marca `Candidata a ADR: <fichero de la wiki>`: la pasará a la wiki `do-factory-fase-implementando`. Si devuelve `A HUMANO`, va a `dudas.md`, con sus `Opciones` (formato en `factory/formatos.md`), y el plan se deja como esté. Si el issue dice que algo lo decide la persona, la duda va directa a `dudas.md`, también con sus `Opciones`: las razonables que se vean al investigar, con la recomendada la primera.
4. **Escribirlo** con la cabecera y las secciones de `factory/formatos.md`, «Los planes». Con `sources` hacia el plan anterior de la lista y `revisado-contra` con el SHA de `git log -1 --format=%H -- <carpeta>/<source>`.
5. **La wiki no se toca**: la actualiza quien cambia el código. El plan dice en **Documentación** qué páginas cambiarán.

### Aplicar un cambio de plan o repasar uno desfasado

- **Se corrige en el sitio**: se reescribe lo que estaba mal, sin dejar «antes decía». El histórico está en git.
- **Corregir un plan no tira el código**: `diseno.md` y `tareas.md` dicen cómo debe quedar y se sigue desde lo que hay.
- Un plan desfasado se repasa contra su source: se cambia lo que ya no cuadra. **Siempre** se actualiza `revisado-contra`, aunque no cambie nada más.
- Al aplicar un cambio, se marca `[x]` en `cambios-plan.md` con `· Aplicado`.
- **`prd.md` solo se cambia si lo ha aprobado la persona**: un cambio que lo pide sin `Aprobado por la persona (D-nn)` no se aplica; se pasa a `dudas.md` y se deja `[ ]`.
- **Al quitar una tarea no se renumeran las demás**: su número queda sin usar (`TAREA-01`, `TAREA-02`, `TAREA-04`...), porque los informes, los commits y `progreso.md` citan las tareas por su número. Una tarea nueva lleva el número siguiente al más alto que haya existido.
- **Al cambiar `tareas.md`**: en `progreso.md`, las tareas nuevas o cambiadas quedan `[ ]` (se añade su línea o se desmarca), y las que se quitan se borran de la lista. Si no existía `progreso.md`, se crea con todas las tareas en `[ ]`.

### El informe

La unidad de trabajo es el plan: `spec.md (nuevo)`, `tareas.md (C-02)`, `tareas.md (desfasado)`. **Compila** y **Tests**: «no se ha probado», salvo que se haya ejecutado algo.

## Al terminar (obligatorio, aunque no se haya podido hacer nada)

La vuelta no ha terminado hasta hacer estos pasos, en este orden. Sin ellos, la vuelta siguiente no sabe qué ha pasado y la da por perdida.

1. **`notas.md`**: añadir al final de `<carpeta>/notas.md` qué se intentó, qué pasó y qué se probaría después (formato en `factory/formatos.md`).
2. **Commit y push**, de todo lo que quede (si ya se hicieron commits durante la vuelta, este recoge el resto):
   ```bash
   git add -A
   git commit -m "[Planeando] <unidad de trabajo>: <resumen en una línea>"
   git push origin issue-N
   git log --format='%h %s' <primer commit de la vuelta>^..HEAD
   ```
3. **El informe en el issue**, después del push: escribirlo en un fichero temporal con el formato de `factory/formatos.md`, «Los comentarios en el issue» (con los SHA de los commits de la vuelta sin comillas invertidas, para que GitHub los enlace; sin la marca de la fábrica, que la pone `issue_manager.sh`), y publicarlo:
   ```bash
   factory/lib/issue_manager.sh comentar N --fichero /tmp/informe.md
   ```

Escribir el informe solo en la respuesta no vale: lo que lee la fábrica es el comentario del issue.
