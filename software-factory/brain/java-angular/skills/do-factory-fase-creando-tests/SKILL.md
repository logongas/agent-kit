---
name: do-factory-fase-creando-tests
model: opus
description: Fase Creando tests de la fábrica. Escribe una clase de tests por vuelta a partir de los planes y de las firmas públicas, sin leer los cuerpos del código, la ejecuta y termina con su commit y su informe de vuelta.
argument-hint: "<carpeta-del-issue> \"<motivo>\""
disable-model-invocation: true
---

# /do-factory-fase-creando-tests <carpeta> "<motivo>"

Sigue `factory/contrato.md`: qué leer al empezar, cómo se trabaja y qué se hace al terminar. Los formatos están en `factory/formatos.md`.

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

1. **Ejecutarla sola**, con la orden de la página de desarrollo de la wiki (por ejemplo `./mvnw test -Dtest=<Clase>`). Si **no compila** porque el test está mal escrito, se arregla el test. Si falla un test, **no se toca el código ni se debilita el test**: se cuenta en el informe y lo verá Depurando.
2. Apuntarla en `progreso.md`, sección «Tests», con la unidad que cubre.
3. Un test que aparezca en «Tests borrados» de `progreso.md` no se vuelve a escribir.

### El informe

La unidad de trabajo es la clase: `SaludApiTest · TAREA-02`. **Tests** lleva la orden y el resultado de ejecutar la clase.

## Al terminar (obligatorio, aunque no se haya podido hacer nada)

La vuelta no ha terminado hasta hacer estos pasos, en este orden. Sin ellos, la vuelta siguiente no sabe qué ha pasado y la da por perdida.

1. **`notas.md`**: añadir al final de `<carpeta>/notas.md` qué se intentó, qué pasó y qué se probaría después (formato en `factory/formatos.md`).
2. **Commit y push**, de todo lo que quede (si ya se hicieron commits durante la vuelta, este recoge el resto):
   ```bash
   git add -A
   git commit -m "[Creando tests] <unidad de trabajo>: <resumen en una línea>"
   git push origin issue-N
   git log --format='%h %s' <primer commit de la vuelta>^..HEAD
   ```
3. **El informe en el issue**, después del push: escribirlo en un fichero temporal con el formato de `factory/formatos.md`, «Los comentarios en el issue» (con los SHA de los commits de la vuelta sin comillas invertidas, para que GitHub los enlace; sin la marca de la fábrica, que la pone `issue_manager.sh`), y publicarlo:
   ```bash
   factory/lib/issue_manager.sh comentar N --fichero /tmp/informe.md
   ```

Escribir el informe solo en la respuesta no vale: lo que lee la fábrica es el comentario del issue.
