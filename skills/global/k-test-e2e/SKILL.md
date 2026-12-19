---
name: k-test-e2e
description: Cómo se hacen los tests e2e (de regresión, con Playwright) en los proyectos del kit - los escenarios que van a ser tests e2e (el bloque escenario de human-markdown, en un spec.md o en un fichero de escenarios), las fases de e2e de un plan de tareas, dónde va cada fichero (.guion.md, .spec.ts, config, seed, fixtures), cómo se prepara un proyecto, cómo se maneja el navegador con playwright-cli, las reglas por papel (observador, corrector, generador, verificador, analizador) y qué hace cada skill do-test-e2e-*. Cargar SIEMPRE antes de escribir escenarios que van a ser tests e2e (en un spec.md o en un fichero de escenarios), de escribir un plan de tareas con fases de e2e, de preparar un proyecto para e2e, y antes de depurar, crear o reparar un test e2e (los skills do-test-e2e-depurar, do-test-e2e-crear, do-test-e2e-reparar y do-test-e2e-reparar-todos, y sus subagentes). Este skill dice qué fichero de references/ lee cada uno; no escribir ni tocar tests e2e sin cargarlo.
---

# k-test-e2e

Todo el conocimiento de los tests e2e del kit: qué lleva cada tipo de plan, el formato de los
escenarios, dónde va cada fichero, cómo se prepara un proyecto y las reglas que sigue cada papel. Los
skills de acción solo ejecutan; lo que hay que saber está aquí y en `k-just`.

Vocabulario: **escenario** (`ESC-nn`, lo que el usuario hace y espera ver) → **guion** (`.guion.md`, lo
que la app hace de verdad al recorrerlo) → **test** (`.spec.ts`, lo único que se llama «test»).

Las órdenes de este skill son de bash: en Windows, lánzalas con la herramienta Bash (Git Bash), no con PowerShell.

## Las piezas

| Pieza | Qué es |
|---|---|
| `k-test-e2e` | Este skill: el conocimiento de e2e |
| `k-just` | El contrato del `justfile` del proyecto (recetas, salida de `info`, cuándo puede un agente cambiarlo) |
| `do-test-e2e-depurar` | Depura la app para **un** escenario: escribe su guion y arregla el código |
| `do-test-e2e-crear` | Crea el `.spec.ts` de **un** guion |
| `do-test-e2e-reparar` | Repara **un** test que falla: decide si es del test o del código |
| `do-test-e2e-reparar-todos` | Orquestador: ejecuta la suite, escribe un plan con un check por test que falla y lo aplica |
| `justfile` | Del proyecto: compila, arranca, para, dice la URL y pasa la suite |

## Lo que no cambia

- **El navegador se maneja solo con `playwright-cli`** (cargar el skill `playwright-cli`). No hay
  servidor MCP de Playwright ni agentes `playwright-test-*`.
- **La app se arranca, se para, se compila y se sabe su URL solo con `just`** desde la raíz del
  proyecto (`just start`, `just stop`, `just build`, `just info`): cargar `k-just`. La suite e2e
  entera es `just test-online-slow`. Nunca se deduce nada de esto del `package.json`, del
  `pom.xml` ni de la wiki (la única ocasión en que se miran para el `justfile` es al implementar sus
  recetas al preparar el proyecto, ver `k-just`).
- **El kit no tiene scripts de e2e.** Dónde está el config de Playwright, qué variable lee para la
  URL, cómo se ejecuta un test suelto y si el proyecto tiene lo que necesita lo deduce el agente
  leyendo el código del proyecto, con lo que dicen las referencias.
- **El `justfile` y `scripts/` solo se cambian si la tarea lo pide expresamente** (por ejemplo,
  «Preparar el proyecto para tests e2e»), nunca para que pase un test.
- **No hay tests manuales**: todo escenario lo tiene que poder hacer un agente.
- Las reglas se citan por su nombre en negrita («el fixture de errores», «ver fallar el test»),
  nunca por número.

## Qué leer

Las referencias están en [`references/`](references/). Cada uno lee **solo lo suyo**; en los
skills de acción, cada subagente lee lo de su papel.

### Conocimiento

| Fichero | Qué dice | Quién lo lee |
|---|---|---|
| [`formato.md`](references/formato.md) | Los escenarios (el bloque `escenario` de human-markdown, en un `spec.md` o en un fichero de escenarios) y dónde van | Quien escribe escenarios que van a ser tests e2e; quien escribe un plan de tareas; el skill `depurar`, el observador y el corrector (para entender el escenario que reciben) |
| [`plan-de-tareas.md`](references/plan-de-tareas.md) | Las fases de e2e al final de un plan de tareas, los estados de los checks, la carpeta de cada fichero de escenarios, y el modo sin plan | Quien escribe un plan de tareas con e2e (`/do-plan`); quien aplica un plan con fases de e2e |
| [`ficheros.md`](references/ficheros.md) | Dónde va cada fichero y el formato del guion (`.guion.md`) | Quien escribe un plan de tareas; quien prepara el proyecto; el observador, el corrector, el generador y el verificador; los skills de acción |
| [`preparar.md`](references/preparar.md) | Preparar un proyecto que no tiene e2e: `justfile`, `@playwright/test`, config, seed, fixture de errores, `.gitignore` | Quien prepara un proyecto para e2e; el generador (para usar `fixtures.ts`) |
| [`app.md`](references/app.md) | La app y `just`: URL, arrancar, reiniciar, dos fallos seguidos y ejecutar un test suelto o una carpeta | Los skills de acción y todos sus subagentes (observador, corrector, generador, analizador); quien prepara el proyecto; quien escribe un plan de tareas (los checks que pasan la suite) |
| [`playwright-cli.md`](references/playwright-cli.md) | El mecanismo de `playwright-cli` que funciona (sesión, `-s=`, `pause-at`, cerrar sin dejar procesos) y lo que manda sobre `test-generation.md` | El observador, el generador y el analizador |
| [`skills.md`](references/skills.md) | Qué hace cada skill de acción, qué recibe, cuándo acaba bien o mal, y los cinco papeles con su fichero de reglas | Los skills de acción; quien escribe un plan de tareas (para saber qué lanza cada check) |

### Reglas por papel

| Fichero | Quién lo lee |
|---|---|
| [`reglas-especificacion.md`](references/reglas-especificacion.md) | Quien escribe los escenarios que van a ser tests e2e (qué probar), junto con `formato.md` |
| [`reglas-observador.md`](references/reglas-observador.md) | El **observador** (`do-test-e2e-depurar`): escribe el guion y pone lo que hace repetible el test |
| [`reglas-corrector.md`](references/reglas-corrector.md) | El **corrector** (`do-test-e2e-depurar` y `do-test-e2e-reparar`) |
| [`reglas-generador.md`](references/reglas-generador.md) | El **generador** (`do-test-e2e-crear` y `do-test-e2e-reparar`) |
| [`reglas-verificador.md`](references/reglas-verificador.md) | El **verificador** (`do-test-e2e-crear` y `do-test-e2e-reparar`) |
| [`reglas-analizador.md`](references/reglas-analizador.md) | El **analizador** (`do-test-e2e-reparar`) |
| [`reglas-skills.md`](references/reglas-skills.md) | Los propios skills de acción (`depurar`, `crear` y `reparar`), que orquestan a los subagentes |
| [`reglas-preparacion.md`](references/reglas-preparacion.md) | Quien prepara un proyecto para e2e |

## Según lo que se hace

- **Escribir escenarios que van a ser tests e2e**: `formato.md` y `reglas-especificacion.md`.
- **Escribir un plan de tareas con fases de e2e**: `plan-de-tareas.md`, `formato.md`, `ficheros.md`,
  `skills.md` y `app.md`.
- **Preparar un proyecto para e2e**: cargar `k-just`, y leer `preparar.md`, `ficheros.md`, `app.md`
  y `reglas-preparacion.md`.
- **Depurar un escenario** (`do-test-e2e-depurar`): el skill lee `skills.md`, `app.md`, `ficheros.md`,
  `formato.md` y `reglas-skills.md`; el observador, `playwright-cli.md`, `app.md`, `ficheros.md`,
  `formato.md` y `reglas-observador.md`; el corrector, `app.md`, `formato.md`, `ficheros.md` y
  `reglas-corrector.md`.
- **Crear un test** (`do-test-e2e-crear`): el skill lee `skills.md`, `app.md`, `ficheros.md` y
  `reglas-skills.md`; el generador, `playwright-cli.md`, `app.md`, `ficheros.md`, `preparar.md` y
  `reglas-generador.md`; el verificador, `ficheros.md` y `reglas-verificador.md`.
- **Reparar un test** (`do-test-e2e-reparar`): el skill lee `skills.md`, `app.md`, `ficheros.md` y
  `reglas-skills.md`; el analizador, `playwright-cli.md`, `app.md` y `reglas-analizador.md`; según
  el caso, el generador y el verificador (lo de arriba) o el corrector.
- **Reparar todos** (`do-test-e2e-reparar-todos`): `skills.md`, `app.md` y `plan-de-tareas.md`
  (los estados de los checks); cada check lanza `do-test-e2e-reparar`.

Si algo de `playwright-cli` choca con lo que dicen estas referencias, manda `k-test-e2e`.
