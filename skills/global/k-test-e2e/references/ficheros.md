# Dónde va cada fichero y el formato del `.plan.md`

Lo lee quien escribe un plan de tareas, quien prepara el proyecto, el observador, el corrector, el
generador y el verificador, y los skills de acción.

## Dónde va cada fichero

| Fichero | Dónde | Quién lo escribe | Se commitea |
|---|---|---|---|
| `<plan>.test-e2e.md`, todos los tests | Anexo del plan (`spec/spec.test-e2e.md`) | Quien escribe la especificación | Sí |
| `test-NNN-<slug>.plan.md`, uno por test | Donde la arquitectura de la app diga que van los e2e, en su subcarpeta | El **observador**, al depurar, a partir de su test del anexo | Sí: queda constancia |
| `test-NNN-<slug>.spec.ts` | Junto a su `.plan.md` | El **generador**, a partir del `.plan.md` | Sí |
| `playwright.config.ts` (con `retries: 0`) | Donde el agente considere su sitio (la raíz, `front/`...) | El agente, la primera vez | Sí |
| `seed.spec.ts` | En la carpeta de los tests e2e | El agente, la primera vez | Sí |
| `fixtures.ts` (el fixture de errores, con `erroresEsperados`) | En la carpeta de los tests e2e | El agente, la primera vez | Sí |
| `justfile` y `scripts/` (`start`, `stop`, `build`, `info` y `test-online-slow` implementadas) | La raíz del proyecto | El agente, al preparar, si faltan (ver [`preparar.md`](preparar.md)) | Sí |
| Dónde están los tests y el config | La wiki del proyecto | La tarea de actualizar la wiki | Sí |
| `test-results/`, `playwright-report/`, `.playwright-cli/`, `.run/`... | `.gitignore` | El agente, la primera vez | No |

- La carpeta de los e2e (con `seed.spec.ts` y `fixtures.ts`) tiene **subcarpetas**, una por tema o
  por plan: los tests nunca van todos juntos. Cada `.spec.ts` está en una subcarpeta, y los dos
  ficheros comunes, en la carpeta que las contiene.
- **El `.plan.md` y el `.spec.ts` van siempre juntos, con el mismo nombre base**: cada `.spec.ts`
  sale de su `.plan.md`.
- Si más adelante `do-test-e2e-reparar` arregla el `.spec.ts`, **el `.plan.md` no se actualiza**
  (ni el anexo de la especificación): cuentan cómo era el test al crearlo, y desde ese momento lo
  que vale es el `.spec.ts`.
- Se llama `.plan.md` (y no `.spec.md`) porque en el kit `spec` ya es la especificación, y
  `.spec.md` y `.spec.ts` se confundirían.

## El formato del `.plan.md`

Es el del apartado «Write the spec file» de la referencia `test-generation.md` de `playwright-cli`
(no uno propio), con **un grupo y un escenario**:

- **`**Seed:**`** del grupo: la ruta del `seed.spec.ts`.
- **`**File:**`** del escenario: la ruta del `.spec.ts` (`test-NNN-<slug>.spec.ts`, junto al
  `.plan.md`). Así el generador sabe dónde escribirlo, sin elegir el nombre.
- **«Application Overview»**: de dónde sale el test (la ruta del anexo y su `Test NNN`), para poder
  ir del test del proyecto al de la especificación.
- El `.plan.md` dice lo que la app **hace**, no lo que debería hacer. Las discrepancias con el test
  (resultados distintos, elementos sin nombre accesible, errores no provocados) no van en el
  fichero: el observador las devuelve al skill en su respuesta, en una lista «No coincide», y el
  skill las pasa al corrector. El `.plan.md` que se queda es el de la ronda sin discrepancias.
- Los pasos están escritos al nivel del usuario, con los nombres reales (rol y nombre accesible)
  que ve el observador, y cada resultado observable va en una viñeta `- expect:`; cada una acaba
  siendo una aserción del `.spec.ts`.
- Al final del escenario, `**Notes:**` con viñetas para lo que el generador necesita saber y no
  cabe en un paso: las trampas (esperas, foco, formatos que cambian al guardar), el valor que
  muestra la app cuando transforma lo escrito, cómo se borra lo que el test crea («Para limpiar:
  …», si el observador lo ha visto en la app), y los **errores que el test provoca a propósito**
  (un 4xx de validación y el texto que deja en la consola), que el generador declara con
  `erroresEsperados`.

Ejemplo (la ruta de `Seed` y de `File` es relativa a la raíz del proyecto):

```markdown
# Alta de un alumno Test Plan

## Application Overview

Test 001 de `/agents_plans/20261201-101500-0-alumnos/spec/spec.test-e2e.md` («Alta de un alumno»).
Alta de un alumno desde «Alumnos» → «Nuevo». La app no tiene login. Tras guardar, el alumno
aparece en la lista y sigue ahí al recargar.

## Test Scenarios

### 1. Alumnos

**Seed:** `front/e2e/seed.spec.ts`

#### 1.1. test-001-alta

**File:** `front/e2e/alumnos/test-001-alta.spec.ts`

**Steps:**
  1. Abrir la aplicación
    - expect: se ve el encabezado «Alumnos» (heading, nivel 1)
  2. Comprobar la lista
    - expect: no hay ninguna fila con «Ana <timestamp>»
  3. Pulsar el botón «Nuevo»
    - expect: se abre el diálogo «Nuevo alumno» con los campos «Nombre» y «Edad» y los botones «Cancelar» y «Guardar»
  4. Escribir «Ana <timestamp>» en «Nombre» y pulsar «Guardar»
    - expect: el diálogo se cierra y la lista muestra una fila con «Ana <timestamp>»
  5. Recargar la página
    - expect: la lista sigue mostrando la fila con «Ana <timestamp>»

**Notes:**
  - El botón «Guardar» no se activa hasta que «Nombre» tiene texto.
  - La app guarda el nombre sin los espacios del principio y del final: la fila muestra lo escrito, recortado.
  - Tras «Guardar» la lista tarda en recargarse: esperar a que aparezca la fila.
  - Para limpiar: el botón «Borrar Ana <timestamp>» de la fila abre «Borrar alumno»; «Aceptar» borra.
```

Sin errores provocados no hay viñeta de errores. Con un 400 provocado a propósito, por ejemplo:

```markdown
  - Error provocado: al guardar con la edad vacía, el back responde 400 y la consola muestra
    «Failed to load resource: the server responded with a status of 400 ()» (el navegador
    deja los paréntesis vacíos, sin «Bad Request»)
    → `erroresEsperados: [/400/]`.
```
