---
name: do-factory-fase-creando-tests
model: opus
description: Fase Creando tests de la fábrica. Escribe una clase de tests por vuelta a partir de los planes y de las firmas públicas, sin leer los cuerpos del código, la ejecuta y termina con su commit y los campos de su informe de vuelta como salida estructurada, sin push.
argument-hint: "<ruta de entrada.json>"
disable-model-invocation: true
---

# /do-factory-fase-creando-tests $ARGUMENTS

Es el agente `fase` del contrato de los skills de la fábrica (`~/.claude/skills/do-factory-comun/contrato.md`): qué leer al empezar, cómo se compila y se prueba, qué se puede tocar en git y qué se hace al terminar. Los formatos están en `formatos.md`, en la misma carpeta.

Además de lo que lee todo agente (`contrato.md`, «Al empezar, leer»), de la entrada, el fichero `$ARGUMENTS`, usas `fase`, `motivo` y `carpeta_issue` (`<carpeta>` en lo que sigue). El `motivo` es por qué ha elegido esta fase `decidir-fase`, tal cual, y pide una sola unidad de trabajo: se hace esa y se termina.

## Cuándo toca

- Alguna unidad que pide tests no tiene apuntados en `progreso.md`, sección «Tests», todos los que pide:
  - Con `tareas.md`: cada tarea `[x]` cuya línea `Tests:` no es `no`. `unitarios y API` son dos clases.
  - Sin `tareas.md`: cada criterio `ESC-nn` de `spec.md` necesita un test de API. Sin `spec.md` ni `tareas.md`, no hay tests que pedir.

## Terminada cuando

- Cada unidad que pide tests tiene en `progreso.md` las clases que pide, y esas clases existen en el repositorio.
- Que los tests pasen no es de esta fase: es de Depurando.

## Una vuelta: una clase de tests

### Qué clase toca

La primera que falte, en el orden de `progreso.md` (con `tareas.md`) o de `spec.md` (sin él). Una clase puede cubrir varios `ESC-nn` relacionados, pero no varias tareas.

### Sin leer los cuerpos del código

Quien escribe los tests no hereda los errores de quien escribió el código. Por eso:

- **Se lee**: `spec.md` (qué tiene que pasar), `diseno.md` (el contrato: rutas, cuerpos, códigos, tipos), la tarea, la wiki y **solo las firmas públicas** de las clases que se prueban (paquete, nombre, constructores y métodos públicos con sus tipos). Para sacarlas sin leer los cuerpos: `grep -n "public " <fichero>` o `javap -public` sobre lo compilado.
- **No se lee**: el cuerpo de ningún método de la aplicación, ni los tests de otras clases para copiar lo que comprueban. Sí se puede mirar un test existente para ver solo cómo se monta (anotaciones, configuración).
- Si el contrato de los planes y las firmas no cuadran, no se adapta el test al código: se apunta en `cambios-plan.md` (si el plan está mal) o se escribe el test según el plan y se deja que falle (si es el código el que está mal). Cuál de las dos, con `do-factory-decidir` si no es obvio.

### Cómo son los tests

- **Unitarios**: JUnit, de una clase cada vez.
- **De API**: `@SpringBootTest(webEnvironment = RANDOM_PORT)` y peticiones HTTP reales al puerto aleatorio, en caja negra: solo lo que se ve desde fuera (código, cabeceras, cuerpo).
- Cada test dice en su nombre o en un comentario qué `ESC-nn` o qué parte de la tarea comprueba.
- Comprobaciones concretas (el código exacto, el campo y su valor), no «no falla».
- Datos en memoria: cada test prepara lo suyo y no depende del orden ni de otro test.

### Al acabar la clase

1. **Ejecutarla sola**, con el skill `do-software-factory-build`: `sh .claude/skills/do-software-factory-build/proyecto.sh test <Clase>`. Qué admite como filtro lo dice su `SKILL.md`: si no puede filtrar esta clase (por ejemplo, si el filtro solo vale para los tests del servidor), se lanza `test` sin filtro, que pasa todos. Si falla por el entorno y no por el código, es `fallo_entorno` y se termina. Si **no compila** porque el test está mal escrito, se arregla el test. Si falla un test, **no se toca el código ni se debilita el test**: se cuenta en el informe y lo verá Depurando.
2. Apuntarla en `progreso.md`, sección «Tests», con la unidad que cubre.
3. Un test que aparezca en «Tests borrados» de `progreso.md` no se vuelve a escribir.

### El informe

La unidad de trabajo es la clase: `SaludApiTest · TAREA-02`. `tests` lleva la orden y el resultado de ejecutar la clase; si se han pasado todos, lo que ha dado la clase y el total.

## Al terminar (obligatorio, aunque no se haya podido hacer nada)

La vuelta no ha terminado hasta hacer estos pasos, en este orden (`contrato.md`, «Al terminar, siempre»). Sin ellos, la vuelta siguiente no sabe qué ha pasado y la da por perdida.

1. **`notas.md`**: añadir al final de `<carpeta>/notas.md` qué se intentó, qué pasó y qué se probaría después (formato en `formatos.md`).
2. **Commit**, de todo lo que quede (si ya se hicieron commits durante la vuelta, este recoge el resto), en la rama del issue y **sin push**: los commits los sube la fábrica.
   ```bash
   git add -A
   git commit -m "[Creando tests] <unidad de trabajo>: <resumen en una línea>"
   ```
   La sesión termina en la rama del issue, sin un rebase, un merge ni un cherry-pick a medias y sin haber reescrito la historia (`contrato.md`, «Git»): si no, la fábrica la descarta entera.
3. **Los campos del informe, como salida estructurada**, con el esquema `esquemas/fase.v1.json` de la carpeta de la entrada (`formatos.md`, «Los campos del informe»):
   - `version`: `1`; `unidad`, `hecho` y `queda`.
   - `compila`: `estado` (`si`, `no` o `no_probado`), la `orden` exacta de `do-software-factory-build` que se lanzó y su `resultado`.
   - `tests`: `estado` (`pasan`, `fallan` o `no_ejecutados`), la `orden` exacta de `do-software-factory-build` y su `resultado`.
   - `ha_surgido`: `tipo` (`nada`, `dudas`, `cambio_plan`, `nada_que_hacer` o `fallo_entorno`) y `detalle`: `D-nn en dudas.md`, `C-nn en cambios-plan.md` o qué falla del entorno.

   Lo que no se ha ejecutado se dice como no ejecutado: `no_probado` o `no_ejecutados`, con la orden y el resultado vacíos. Los commits no van en la salida.

No se comenta en el issue: la fábrica compone el informe con esta salida y lo publica después de subir los commits.
