# Dónde va cada fichero y el formato del guion (`.guion.md`)

Lo lee quien escribe un plan de tareas, quien prepara el proyecto, el observador, el corrector, el
generador y el verificador, y los skills de acción.

## Dónde va cada fichero

| Fichero | Dónde | Quién lo escribe | Se commitea |
|---|---|---|---|
| Los escenarios (`ESC-nn`, bloques `escenario`) | Un `spec.md` o un fichero suelto de escenarios (ver [`formato.md`](formato.md)) | Quien escribe los escenarios | Sí |
| `test-NNN-<slug>.guion.md`, uno por escenario | Donde la arquitectura de la app diga que van los e2e, en la subcarpeta de su fichero de escenarios | El **observador**, al depurar, a partir de su escenario | Sí: queda constancia |
| `test-NNN-<slug>.spec.ts`, uno por escenario | Junto a su `.guion.md` | El **generador**, a partir del `.guion.md` | Sí |
| `playwright.config.ts` (con `retries: 0`) | Donde el agente considere su sitio (la raíz, `front/`...) | El agente, la primera vez | Sí |
| `seed.spec.ts` | En la carpeta de los tests e2e | El agente, la primera vez | Sí |
| `fixtures.ts` (el fixture de errores, con `erroresEsperados`) | En la carpeta de los tests e2e | El agente, la primera vez | Sí |
| `justfile` y `scripts/` (`start`, `stop`, `build`, `info` y `test-online-slow` implementadas) | La raíz del proyecto | El agente, al preparar, si faltan (ver [`preparar.md`](preparar.md)) | Sí |
| Dónde están los tests y el config | La wiki del proyecto | La tarea de actualizar la wiki | Sí |
| `test-results/`, `playwright-report/`, `.playwright-cli/`, `.run/`... | `.gitignore` | El agente, la primera vez | No |

- La carpeta de los e2e (con `seed.spec.ts` y `fixtures.ts`) tiene **subcarpetas**, **una por fichero
  de escenarios**: los tests nunca van todos juntos. La elige quien escribe el plan de tareas, con un
  nombre que dé sentido a todos los tests que van dentro (ver [`plan-de-tareas.md`](plan-de-tareas.md)).
  Cada `.spec.ts` está en una subcarpeta, y los dos ficheros comunes, en la carpeta que las contiene.
- **El nombre es `test-NNN-<slug>`**, con `NNN` el número del `ESC-nn` a tres cifras (`ESC-07` →
  `test-007-<slug>`) y `<slug>` corto, en minúsculas y con guiones. Como el `ESC-nn` es único dentro de
  un fichero de escenarios y cada fichero tiene su carpeta, el nombre no se repite dentro de una carpeta.
- **El `.guion.md` y el `.spec.ts` van siempre juntos, con el mismo nombre base**: cada `.spec.ts`
  sale de su `.guion.md`.
- Si más adelante `do-test-e2e-reparar` arregla el `.spec.ts`, **el `.guion.md` no se actualiza**
  (ni los escenarios): cuentan cómo era el test al crearlo, y desde ese momento lo que vale es el
  `.spec.ts`. El guion solo se lee entonces para saber qué tiene que seguir comprobando un test que se
  relaja o se reescribe.
- Se llama guion porque no es un plan (un plan es el plan de tareas) ni se ejecuta: recoge lo que la
  app hace de verdad al recorrer el escenario, con los nombres reales de sus elementos, y de él sale
  el `.spec.ts`. Tampoco se llama `.spec.md`, porque en el kit `spec` ya es la especificación y
  `.spec.md` y `.spec.ts` se confundirían.

## El formato del guion

Es el del apartado «Write the spec file» de la referencia `test-generation.md` de `playwright-cli`
(no uno propio), con **un grupo y un único apartado** `#### 1.1. test-NNN-<slug>`. Los encabezados
`# <Nombre> Test Plan` y `## Test Scenarios` son los de Playwright y se dejan tal cual; ese apartado
es el guion de un solo test, no un escenario (el escenario es el `ESC-nn`):

- **`**Seed:**`** del grupo: la ruta del `seed.spec.ts`.
- **`**File:**`** del apartado: la ruta del `.spec.ts` (`test-NNN-<slug>.spec.ts`, junto al
  `.guion.md`). Así el generador sabe dónde escribirlo, sin elegir el nombre.
- **«Application Overview»**: de dónde sale el guion (`ESC-07` de la ruta del fichero de escenarios),
  para poder ir del test del proyecto a su escenario.
- El guion dice lo que la app **hace**, no lo que debería hacer. Las discrepancias con el escenario
  (resultados distintos, elementos sin nombre accesible, errores no provocados) no van en el
  fichero: el observador las devuelve al skill en su respuesta, en una lista «No coincide», y el
  skill las pasa al corrector. El guion que se queda es el de la ronda sin discrepancias.
- Los pasos están escritos al nivel del usuario, con los nombres reales (rol y nombre accesible)
  que ve el observador (y su `data-testid`, si lo tiene), y cada resultado observable va en una viñeta `- expect:`; cada una acaba
  siendo una aserción del `.spec.ts`.
- Al final del apartado, `**Notes:**` con viñetas para lo que el generador necesita saber y no
  cabe en un paso: las trampas (esperas, foco, formatos que cambian al guardar), el valor que
  muestra la app cuando transforma lo escrito, cómo se borra lo que el test crea («Para limpiar:
  …», si el observador lo ha visto en la app), y los **errores que el test provoca a propósito**
  (un 4xx de validación y el texto que deja en la consola), que el generador declara con
  `erroresEsperados`.

Ejemplo, el de `front/e2e/alumnos/test-001-alta.guion.md` (la ruta de `Seed` y de `File` es relativa a la raíz del proyecto):

```markdown
# Alta de un alumno Test Plan

## Application Overview

`ESC-01` de `/agents_plans/20261201-101500-0-alumnos/spec/spec.md` («Alta de un alumno»).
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
