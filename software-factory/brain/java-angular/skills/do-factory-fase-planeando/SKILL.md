---
name: do-factory-fase-planeando
model: opus
description: Fase Planeando de la fábrica. Escribe o repasa un solo plan de la carpeta de un issue (prd.md, spec.md, diseno.md o tareas.md, los que pida el issue), sin preguntar, y termina con su commit y los campos de su informe de vuelta como salida estructurada, sin push.
argument-hint: "<ruta de entrada.json>"
disable-model-invocation: true
---

# /do-factory-fase-planeando $ARGUMENTS

Es el agente `fase` del contrato de los skills de la fábrica (`~/.claude/skills/do-factory-comun/contrato.md`): qué leer al empezar, cómo se compila y se prueba, qué se puede tocar en git y qué se hace al terminar. Los formatos están en `formatos.md`, en la misma carpeta.

Además de lo que lee todo agente (`contrato.md`, «Al empezar, leer»), de la entrada, el fichero `$ARGUMENTS`, usas `fase`, `motivo` y `carpeta_issue` (`<carpeta>` en lo que sigue). El `motivo` es por qué ha elegido esta fase `decidir-fase`, tal cual, y pide una sola unidad de trabajo: se hace esa y se termina.

## Cuándo toca

- Falta alguno de los planes que pide el issue en su sección `Planes` (los marcados; ver `formatos.md`, «Los planes»).
- Hay algún cambio `[ ]` en `cambios-plan.md`.
- El skill `do-factory-planes-desfasados` da algún plan desfasado.

## Terminada cuando

- Existen todos los planes que pide la sección `Planes` del issue, completos (con todas sus secciones) y coherentes entre sí y con el cuerpo del issue.
- `cambios-plan.md` no tiene ningún cambio `[ ]`.
- El skill `do-factory-planes-desfasados` da `desfasados: 0`.

## Una vuelta: un plan

### Qué plan toca

El primero de esta lista, y solo ese:

1. El que pide el **primer cambio `[ ]`** de `cambios-plan.md`.
2. El **primer plan desfasado**, en el orden de la lista del issue.
3. El **primer plan que falta**, en el orden de la lista del issue.

Si el `motivo` apunta a otro, manda esta lista, y se dice en el informe.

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
3. **Cada duda, a `do-factory-decidir`**, en modo diseño. Lo decidido va a la sección **Decisiones** del plan, en formato ADR (contexto, decisión, alternativas descartadas, consecuencias). Si es una regla que condiciona cambios futuros, se marca `Candidata a ADR: <fichero de la wiki>`: la pasará a la wiki `do-factory-fase-implementando`. Si devuelve `A HUMANO`, va a `dudas.md`, con sus `Opciones` (formato en `formatos.md`), y el plan se deja como esté. Si el issue dice que algo lo decide la persona, la duda va directa a `dudas.md`, también con sus `Opciones`: las razonables que se vean al investigar, con la recomendada la primera.
4. **Escribirlo** con la cabecera y las secciones de `formatos.md`, «Los planes». Con `sources` hacia el plan anterior de la lista y `revisado-contra` con el SHA de `git log -1 --format=%H -- <carpeta>/<source>`.
5. **La wiki no se toca**: la actualiza quien cambia el código. El plan dice en **Documentación** qué páginas cambiarán.

### Aplicar un cambio de plan o repasar uno desfasado

- **Se corrige en el sitio**: se reescribe lo que estaba mal, sin dejar «antes decía». El histórico está en git.
- **Corregir un plan no tira el código**: `diseno.md` y `tareas.md` dicen cómo debe quedar y se sigue desde lo que hay.
- Un plan desfasado se repasa contra su source: se cambia lo que ya no cuadra. **Siempre** se actualiza `revisado-contra`, aunque no cambie nada más.
- Al aplicar un cambio, se marca `[x]` en `cambios-plan.md` con `· Aplicado`.
- **`prd.md` solo se cambia si lo ha aprobado la persona**: un cambio que lo pide sin `Aprobado por la persona (D-nn)` o `Aprobado por la persona (revisión)` no se aplica; se pasa a `dudas.md` y se deja `[ ]`.
- **Al quitar una tarea no se renumeran las demás**: su número queda sin usar (`TAREA-01`, `TAREA-02`, `TAREA-04`...), porque los informes, los commits y `progreso.md` citan las tareas por su número. Una tarea nueva lleva el número siguiente al más alto que haya existido.
- **Al cambiar `tareas.md`**: en `progreso.md`, las tareas nuevas o cambiadas quedan `[ ]` (se añade su línea o se desmarca), y las que se quitan se borran de la lista. Si no existía `progreso.md`, se crea con todas las tareas en `[ ]`.

### El informe

La unidad de trabajo es el plan: `spec.md (nuevo)`, `tareas.md (C-02)`, `tareas.md (desfasado)`. `compila` y `tests`: `no_probado` y `no_ejecutados`, salvo que se haya ejecutado algo.

## Al terminar (obligatorio, aunque no se haya podido hacer nada)

La vuelta no ha terminado hasta hacer estos pasos, en este orden (`contrato.md`, «Al terminar, siempre»). Sin ellos, la vuelta siguiente no sabe qué ha pasado y la da por perdida.

1. **`notas.md`**: añadir al final de `<carpeta>/notas.md` qué se intentó, qué pasó y qué se probaría después (formato en `formatos.md`).
2. **Commit**, de todo lo que quede (si ya se hicieron commits durante la vuelta, este recoge el resto), en la rama del issue y **sin push**: los commits los sube la fábrica.
   ```bash
   git add -A
   git commit -m "[Planeando] <unidad de trabajo>: <resumen en una línea>"
   ```
   La sesión termina en la rama del issue, sin un rebase, un merge ni un cherry-pick a medias y sin haber reescrito la historia (`contrato.md`, «Git»): si no, la fábrica la descarta entera.
3. **Los campos del informe, como salida estructurada**, con el esquema `esquemas/fase.v1.json` de la carpeta de la entrada (`formatos.md`, «Los campos del informe»):
   - `version`: `1`; `unidad`, `hecho` y `queda`.
   - `compila`: `estado` (`si`, `no` o `no_probado`), la `orden` exacta de `do-software-factory-build` que se lanzó y su `resultado`.
   - `tests`: `estado` (`pasan`, `fallan` o `no_ejecutados`), la `orden` exacta de `do-software-factory-build` y su `resultado`.
   - `ha_surgido`: `tipo` (`nada`, `dudas`, `cambio_plan`, `nada_que_hacer` o `fallo_entorno`) y `detalle`: `D-nn en dudas.md`, `C-nn en cambios-plan.md` o qué falla del entorno.

   Lo que no se ha ejecutado se dice como no ejecutado: `no_probado` o `no_ejecutados`, con la orden y el resultado vacíos. Los commits no van en la salida.

No se comenta en el issue: la fábrica compone el informe con esta salida y lo publica después de subir los commits.
