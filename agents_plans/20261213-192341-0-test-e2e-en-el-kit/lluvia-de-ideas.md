---
description: Ideas y dudas, sin cerrar, para llevar al kit los tests e2e de secretaria-virtual - un skill k-test-e2e que do-plan carga cuando hacen falta tests e2e, dos skills (crear los .spec.ts y reparar la suite) y unos scripts que hacen todo lo que no necesita a un agente.
---

# Tests e2e en el agent-kit: lluvia de ideas

Recoge lo pensado hasta ahora para llevar al kit la forma de hacer tests e2e
de `secretaria-virtual`, y las dudas que quedan. Es un documento para pensar,
no para aplicar: el siguiente plan saldrá de refinarlo.

## Intención

**El problema.** Quiero que los proyectos en los que trabajo con el kit
tengan tests e2e de regresión hechos siempre igual. Primero en local y, cuando
la forma de trabajar esté clara, también en la Software Factory, que podría
tener fases de verificación posteriores (regresión e2e, seguridad, UX...).

**Situación de partida.**

- En `secretaria-virtual` hay un sistema de tests e2e muy completo y probado.
  Pero está atado a su pipeline `.sdd/` y a Axelor, y es muy pesado: dos
  skills de unas 500 líneas, con varias plantillas por tipo de artefacto.
- En el kit solo están las herramientas de Playwright, que vienen de
  Microsoft: el skill `playwright-cli` y los agentes `playwright-test-*`.
  Falta la forma de trabajar.

**Qué se quiere al acabar** (el refinamiento, no este documento):

- Un skill de conocimiento, `k-test-e2e`, que se cargue por su descripción
  cuando haya que hacer tests e2e. Así `/do-plan` lo carga cuando hace falta
  y sabe qué tiene que poner en cada tipo de plan.
- Dos skills de acción: uno que crea los `.spec.ts` a partir de las
  descripciones y otro que repara la suite.
- Unos scripts que hacen todo lo que se puede hacer sin un agente.

**Criterios que mandan:**

- Ser lo mínimamente invasivo.
- No tocar `/do-plan` ni `/do-plan-aplicar`, que son genéricos.
- Todo lo que se pueda hacer con un script, se hace con un script y el agente
  lo llama.

## Contexto

### Lo que hay en secretaria-virtual

Está en `../educaflow/secretaria-virtual/.claude/skills/`:

| Skill | Qué hace | Qué arregla |
|---|---|---|
| `k-playwright` | Convenciones: pares `t-NNN-<slug>.desc.md` ↔ `.spec.ts` en la misma carpeta, carpeta espejo del código, locators (`getByRole` → `getByLabel` → `getByPlaceholder` → `getByText`), sin `waitForTimeout`, tests autocontenidos e idempotentes (BD compartida que no se resetea), `@manual` excluido por defecto, `_support/auth.ts`, `seed.spec.ts`, qué no se commitea | — |
| `sdd-debug-with-test-e2e-desc` | Trocea `test-e2e-desc.md` en un `.desc.md` autocontenido por test con un índice `[ ]`/`[x]`/`[-]`. Por cada test, un **ejecutor** lo pilota en el navegador (`SUCCESS`/`FAIL`) y un **corrector** arregla el código (hasta 10 ciclos). `DESIGN-ERROR` para y no toca el diseño; `MANUAL` marca `[-]` | El código |
| `sdd-create-tests-e2e` | Para los `[x]` y `[-]`: copia el `.desc.md` al destino. Un **generador** escribe el `.spec.ts`, el **runner** decide verde o rojo, un **verificador** adversario dice `OK`/`INFIEL` y un **sanador** lo arregla (hasta 8 ciclos; si no lo consigue, borra el `.spec.ts` y lo anota en un log). Acaba con la **puerta de regresión**: la suite completa | El test |
| `developer-repair-e2e-tests` | Con la suite en rojo, decide en cada test que falla si es el test o la app, mirando la **intención** en `git log` y `git diff`. Repara, verifica y deshace si rompe otro. Lleva el estado en `repair-e2e-test.md` con el script `scripts/estado.py` | Los dos |

**Ideas de diseño que valen la pena:**

- **Separación de poderes**: quien escribe el test no decide si vale.
- **El veredicto lo da el runner**, no un agente.
- **Al depurar se arregla el código y nunca la descripción; al crear, el test
  y nunca el código.**
- **La app la gestiona el orquestador.** Un proceso lanzado por un subagente
  muere con él.
- Tokens literales en las respuestas de los subagentes.
- Límites de ciclos.
- Estado reanudable con checks.

**Lo que no se trae:**

- El pipeline `.sdd/`.
- Las varias plantillas `template-*` con su `README.md` como contrato.
- La «terna» de identidad.
- Los banners y los `handoffs`.
- Todo lo de Axelor: el login, `run.sh`, `ports.env` y el contenedor `/build`.

**Cómo se ejecuta allí:**

- La app se arranca antes con `./run.sh`; `playwright.config.ts` no tiene
  `webServer`.
- El puerto sale de `ports.env`, uno por worktree.
- Los tests se lanzan con `npx playwright test src/test/e2e`, con
  `workers: 1`.
- Son unos 193 specs.

### Lo que dice el curso

La página `cursos:sdd:14-test-e2e` cuenta el mismo proceso en tres pasos:
descripción, depurar la app y crear el `.spec.ts`. Después viene la
reparación. Añade lo siguiente:

- **32 reglas para escribir tests** (sección 6), en siete bloques:
  - antes de escribir;
  - la descripción;
  - las comprobaciones: un toast no basta, hay que verificar tras recargar;
  - sin atajos por API ni BD;
  - el código;
  - cuando falla: no relajar, ni `skip`, ni reintentos;
  - la entrega: romper a propósito y ver que el test falla.
- **El planner de Playwright describe lo que la app hace, no lo que debe
  hacer.** Por eso las descripciones salen de la especificación.

### Lo que hay en el kit

- `skills/global/playwright-cli` y `agents/global/playwright-test-{planner,generator,healer}.md`
  son copias de Microsoft y no se editan (`agents/global/AGENTS.md`).
- El servidor MCP `playwright-test` está configurado para el usuario, pero
  solo arranca en proyectos que tienen Playwright en `node_modules`.
- Patrón ya usado en el kit: un skill con un script de apoyo al lado. Por
  ejemplo `do-plan/planes.py`, que se llama con la línea `py=...`.
- `/do-plan-aplicar` hace cada check `- [ ]` en un subagente, sin
  reintentos, y lo marca ✅ o ❌. Si queda un ❌, se para.
- La red de seguridad de la Software Factory es
  `proyecto.sh verificar`. La escribe el proyecto y ningún agente la puede
  tocar.

## Cuerpo

### 1. Las piezas

| Pieza | Tipo | Qué hace |
|---|---|---|
| `k-test-e2e` | Skill de conocimiento | Qué poner en un plan cuando hay tests e2e (según el tipo de plan), formatos, convenciones y reglas para escribir tests, dónde va cada cosa y qué scripts hay |
| `do-test-e2e-crear` | Skill de acción | Crea los `.spec.ts` a partir de descripciones que ya pasan (generador, runner, verificador y sanador) |
| `do-test-e2e-reparar` | Skill de acción | Pone la suite en verde, decidiendo test o app |
| Scripts | Python sin dependencias, junto a los skills | Todo lo mecánico (ver §4) |
| Contrato del proyecto | Lo escribe el proyecto | Cómo se arranca, se para y se comprueba la app (ver §5) |

Los nombres de los dos skills de acción son una propuesta (ver Dudas).

### 2. El «interfaz» de los planes: qué pone cada tipo de plan

`k-test-e2e` es quien lo dice. `/do-plan` no cambia: lo carga por la
descripción del skill cuando el plan habla de tests e2e.

**Plan de producto o especificación** (PRD, `spec.md`...): solo se escriben
**las descripciones**.

- Un `t-NNN-<slug>.desc.md` autocontenido por escenario. Lleva:
  - el estado inicial;
  - los usuarios;
  - los pasos «acción → resultado observable» en Dado/Cuando/Entonces;
  - el resultado esperado.
- Van en un anexo del plan, por ejemplo `spec/e2e/`.
- Las revisa la persona al planificar, porque son el contrato de lo que la
  app **debe** hacer.
- Se marcan ya aquí los que necesitan a una persona (`manual: <motivo>` en la
  cabecera), para no descubrirlo al depurar.
- Un script los valida y los numera (ver §4).

**Plan de tareas** (el que se aplica): lleva los checks para hacer los tests
de verdad, en este orden:

1. **Preparar**: comprobar que el proyecto tiene Playwright, configuración y
   contrato de la app, con un script.
2. **Llevar las descripciones** del anexo a la carpeta de los tests del
   proyecto, con un script.
3. **Depurar la app**: un check por descripción, «que `t-NNN` pase en la app
   real, arreglando el código». Aquí se arregla el código, nunca la
   descripción.
4. **Crear los `.spec.ts`**: un check que lanza `do-test-e2e-crear` sobre esa
   carpeta. Aquí se supone que el código ya funciona.
5. **Puerta de regresión**: pasar la suite (la que se decida, ver Dudas), con
   un script.

`k-test-e2e` daría esta lista como plantilla para que `/do-plan` la copie en
el plan de tareas, con las órdenes exactas de los scripts.

### 3. Depurar: ¿tareas del plan o un tercer skill?

Pediste dos skills (crear y reparar). Depurar queda como **tareas del plan**,
guiadas por `k-test-e2e`.

- Cada check lo hace un subagente de `/do-plan-aplicar`. El subagente hace él
  mismo el bucle ejecutar → corregir, hasta un límite.
- Pilota el navegador con `playwright-cli` y deja el veredicto a un script
  cuando se pueda.

Choques con `/do-plan-aplicar` que hay que resolver:

- **Sin reintentos y ❌ para todo**: un test que no se consigue depurar para
  el plan. ¿Es lo que se quiere? Probablemente sí: no tiene sentido crear
  `.spec.ts` de una app que no funciona.
- **No hay estado `[-]`**: por eso los manuales se marcan en la descripción,
  en la especificación, y no generan check de depurar.
- **La app compartida**: si un subagente la arranca en segundo plano, muere
  con él. Hace falta un script que la arranque desacoplada (`setsid`, con
  fichero de pid), idempotente y que se pueda parar por puerto. Así cualquier
  subagente la encuentra levantada.
- **`DESIGN-ERROR`**: si la descripción choca con el diseño, el subagente
  acaba con ❌ y lo explica. No toca la descripción.

La alternativa es un tercer skill, `do-test-e2e-depurar`, que haga el bucle
entero como en `secretaria-virtual`. Entonces el plan tendría un solo check.

### 4. Scripts: lo que no necesita a un agente

Un script, por ejemplo `k-test-e2e/e2e.py`, con subórdenes. Las que se ven
hasta ahora:

| Orden | Qué hace | Quién la usa |
|---|---|---|
| `comprobar` | Playwright instalado, `playwright.config.ts`, `testDir`, `_support/auth.ts`, contrato de la app presente; dice qué falta | Plan de tareas, paso 1 |
| `nueva <carpeta> <slug>` | Siguiente `t-NNN` libre y nombre del fichero | `/do-plan` al escribir descripciones |
| `validar <desc...>` | Formato del `.desc.md`: cabecera, secciones, autocontenido | `/do-plan` y el plan de tareas |
| `llevar <anexo> <destino>` | Copia las descripciones a la carpeta de los tests (sin pisar las de otro plan) | Plan de tareas, paso 2 |
| `pares [carpeta]` | Descripciones sin `.spec.ts` y `.spec.ts` sin descripción | `do-test-e2e-crear`, comprobaciones |
| `app arrancar\|parar\|estado\|url` | Llama al contrato del proyecto, desacoplado e idempotente, y espera a que la app responda | Todos |
| `ejecutar <ficheros...>` | `npx playwright test` con reporter JSON, la salida a un log y no al contexto, e imprime `GREEN`/`RED` por test | `do-test-e2e-crear`, depurar, puerta |
| `suite [--todo]` | Puerta de regresión | Plan de tareas, paso 5; `do-test-e2e-reparar` |
| `estado sync\|pendientes\|aplicar\|marcar\|resumen` | El `estado.py` de reparar, tal cual o casi | `do-test-e2e-reparar` |
| `navegadores-limpiar` | Barre los Chromium huérfanos sin matar el MCP | Antes de cada generador |

Lo que **no** se puede hacer con un script, y por eso es de un agente:

- escribir la descripción;
- pilotar la app para depurar;
- corregir el código;
- generar, verificar y sanar el `.spec.ts`;
- diagnosticar test o app.

Una posibilidad a medias es «romper a propósito y ver que el test falla»
(regla G del curso): un script podría comentar una línea y relanzar el test.

### 5. ¿Cómo se ejecutan los tests e2e?

Hay tres usuarios:

- la persona o la CI: `npx playwright test`;
- los skills, a través de `e2e.py ejecutar`;
- más adelante, la Software Factory, en su red de seguridad.

En los tres hace falta la app levantada. Opciones para ello:

- **A. `webServer` en `playwright.config.ts`**, con
  `reuseExistingServer: true`. Playwright arranca la app solo si no está.
  - Es lo menos invasivo y es estándar.
  - Pero el navegador de `playwright-cli` y los agentes del MCP necesitan la
    app levantada aparte.
  - Y un arranque lento, como el de `secretaria-virtual` con su `clean build`,
    se paga en cada ejecución si no se reutiliza.
- **B. Contrato del proyecto**: un script del proyecto con `arrancar`,
  `parar`, `estado` y `url`, al que llama `e2e.py app`.
  - Podría ser el mismo `proyecto.sh` de la Software Factory, ampliado.
  - Entonces la red de seguridad de la SF podría lanzar los e2e.
- **C. Las dos**: el contrato para los skills y `webServer` apuntando al
  mismo contrato para quien lanza `npx playwright test` a mano.

Dónde se declara el contrato (ver Dudas): un script en una ruta fija, una
entrada en `agents.config.json` o una página de la wiki.

### 6. ¿Dónde se guarda cada cosa?

| Qué | Dónde (propuesta) | Se commitea |
|---|---|---|
| Descripciones mientras se planifica | Anexo del plan (`<plan>/e2e/t-NNN-<slug>.desc.md`) | Sí, con el plan |
| Descripciones ya aplicadas | Junto a su `.spec.ts`, en la carpeta de los tests del proyecto (`testDir` de `playwright.config.ts`), con la regla de carpetas que diga el proyecto | Sí |
| `.spec.ts` | Junto a su descripción | Sí |
| Helpers (`_support/auth.ts`) y `seed.spec.ts` | `testDir/_support/` y `testDir/` | Sí |
| Regla de carpetas (espejo del código...), usuarios de prueba, cómo se hace login | Página de la wiki del proyecto, por ejemplo `<wiki>/pruebas/e2e.md` | Sí |
| Contrato de la app | Ver §5 | Sí |
| Estado de reparar (`repair-e2e-test.md`) | Por decidir: raíz, carpeta temporal o carpeta de planes | Probablemente no |
| Log de fallos al crear (`fail_create_tests.log`) | Por decidir | Probablemente no |
| Log de la app, informes, trazas, `test-results/`, `playwright-report/`, `.playwright-cli/`, `.playwright-mcp/` | Ignorados en `.gitignore` | No |

### 7. Arrancar un proyecto que no tiene e2e

Hoy no está cubierto. Falta:

- `npm init playwright`;
- `playwright.config.ts`, con `baseURL` y quizá `webServer`;
- `_support/auth.ts`, que depende del login de cada app;
- `seed.spec.ts`;
- las entradas del `.gitignore`;
- el contrato de la app;
- la página de la wiki.

Podría ser una orden `e2e.py iniciar` para lo mecánico, más una tarea de
agente para el login, o una sección de `k-test-e2e` que diga cómo hacerlo.

## Decisiones

Las ha dicho el usuario:

- **Mínimamente invasivo.**
- **`/do-plan` y `/do-plan-aplicar` no se tocan**, porque son genéricos y no
  se quieren restringir. La forma de hacer tests e2e va en un skill de
  conocimiento que se carga por su descripción.
- **El skill de conocimiento se llama `k-test-e2e`.**
- **Todo lo que se pueda hacer con un script se hace con un script**, y el
  agente lo llama.
- **Hay que definir el «interfaz» de los planes**: qué pone cada tipo de plan
  cuando hay tests e2e.
- **Dos momentos.**
  - En un plan de producto o especificación, solo las descripciones de los
    tests.
  - En un plan de tareas, todos los pasos: depurar la app hasta que funcione
    y, después, crear los `.spec.ts` (suponiendo ya que el código funciona).
- **Dos skills de acción**: uno que crea los `.spec.ts` a partir de las
  descripciones y otro que repara los tests e2e.
- **Primero en local, en el kit.** La Software Factory viene después, cuando
  la forma de trabajar esté clara.

## Dudas pendientes

1. **Depurar.** ¿Son tareas del plan, una por descripción (§3), o un tercer
   skill `do-test-e2e-depurar`? Yo lo dejaría en tareas, para no añadir un
   skill que solo encadena.
2. **¿Dónde viven los skills?**
   - Opción 1, globales: `k-test-e2e` lo encuentra `/do-plan` en cualquier
     proyecto, como ya pasa con `playwright-cli`.
   - Opción 2, un grupo nuevo `e2e` que elige cada proyecto.
   - Yo diría globales: solo se cargan si se habla de e2e.
3. **Nombres** de los dos skills de acción: `do-test-e2e-crear` y
   `do-test-e2e-reparar`, ¿valen?
4. **Contrato de la app.**
   - ¿Opción A (`webServer`), B (script del proyecto) o C (las dos), de §5?
   - Y si es un script, ¿es el `proyecto.sh` de la Software Factory u otro?
   - ¿Dónde se declara: ruta fija, `agents.config.json` o la wiki?
5. **Puerta de regresión.** ¿Suite completa siempre, o solo la carpeta tocada
   más un smoke, con la completa aparte? En proyectos grandes la completa
   puede tardar mucho.
6. **Descripciones del anexo al proyecto.** ¿Se copian (el anexo queda como
   estaba planificado), se mueven o el plan de tareas apunta a ellas sin
   copiarlas?
7. **¿Cómo sabe `do-test-e2e-crear` qué descripciones pasaron al depurar?**
   - Por los ✅ del plan.
   - Por una marca en la cabecera del `.desc.md` que pone un script.
   - O porque solo se le pasan las de esa carpeta y se da por hecho.
8. **Qué hacer con los tests que no se consiguen depurar.** Con
   `/do-plan-aplicar`, un ❌ para el plan. ¿Vale, o hace falta poder seguir
   con los demás?
9. **Agentes de Microsoft o subagentes propios.** ¿`do-test-e2e-crear` usa
   los agentes `playwright-test-generator` y `healer` del kit, o subagentes
   propios con sus reglas, como en `secretaria-virtual`? Los de Microsoft no
   se pueden editar, y su healer puede tapar bugs.
10. **¿Dónde van las 32 reglas del curso?** ¿En `k-test-e2e` (las lee todo
    el que escribe o revisa un test) o solo en `do-test-e2e-crear`?
11. **Formato exacto del `.desc.md`.**
    - Cabecera: `id`, `origen` (el plan y el escenario), `manual`...
    - Secciones.
    - ¿Hace falta el índice `tests-e2e-desc.md` o basta con los ficheros más
      `e2e.py`?
12. **Proyecto sin e2e** (§7). ¿Orden `e2e.py iniciar`, tarea del plan o las
    dos?
13. **Idempotencia de los datos.** La regla de `secretaria-virtual` (BD
    compartida que no se resetea, datos únicos y limpieza en `finally`), ¿es
    la regla general del kit o depende del proyecto?
14. **Scripts.** ¿Uno solo con subórdenes (`e2e.py`) o uno por skill?
    ¿Python como `planes.py`, para que funcione también en Windows?
15. **Banco de pruebas.** ¿En qué proyecto se prueba primero lo que salga?

## Descartado

- **Cambiar `/do-plan` o `/do-plan-aplicar`** para que sepan de e2e: son
  genéricos y no se quieren restringir.
- **Traer los skills de `secretaria-virtual` tal cual**: están atados al
  pipeline `.sdd/` y son demasiado pesados (plantillas `template-*`, terna de
  identidad, banners, `handoffs`).
- **Usar el planner de Playwright como fuente de las descripciones**:
  describe lo que la app hace, no lo que debe hacer. Las descripciones salen
  de la especificación.
- **Usar `playwright-cli` como suite de regresión**: al improvisar en cada
  ejecución puede pasar por encima de un bug y ocultar la regresión. La suite
  son `.spec.ts` deterministas.
- **Hacer en un mismo paso depurar y crear el `.spec.ts`**: quien arregla el
  código no debe ser quien escribe el test de regresión.

## Fuera de alcance

- La Software Factory: fases de verificación, comentario de progreso y Brain
  que aplica un plan hecho fuera. Se verá cuando esto funcione en local.
- Los demás tipos de test (ArchUnit o Sheriff, mutación, CRAP, CPD, seguridad,
  UX...).
- Pasar `secretaria-virtual` a usar los skills del kit.
- Aplicar nada de esto: este documento solo sirve para seguir refinando en
  otro plan.
