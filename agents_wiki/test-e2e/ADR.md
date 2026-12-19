---
description: Por qué los tests e2e se hacen con playwright-cli y no con el servidor MCP playwright-test ni sus agentes (que el kit no instala), cómo se lanza el seed y quiénes son los papeles, y qué se descartó; por qué los agentes compilan, arrancan y prueban un proyecto solo con su justfile (just) y no con una orden del kit por encima; cómo se crean los datos únicos de un test (timestamp, o un valor libre elegido al ejecutarse si el campo no lo admite, y no un código fijo); por qué se instala la última versión de @playwright/test (1.59.0 es el mínimo por --debug=cli, pero con ella playwright-cli attach falla); y por qué do-test-e2e-reparar-todos escribe un plan con un check por test que falla y lo aplica con do-plan-aplicar, en vez de llevar su propia lista de checks.
---

# Decisiones de los tests e2e

Cada decisión lleva un número `ADR-NN` correlativo que no se reutiliza.

## ADR-01 · Los tests e2e se hacen con `playwright-cli`, no con el servidor MCP `playwright-test` ni sus agentes

**Contexto:** Playwright ofrece dos caminos para que un agente explore una aplicación y genere tests e2e: su servidor MCP `playwright-test`, con sus agentes (planner, generator y healer), y la herramienta de línea de órdenes `playwright-cli`, que el kit ya lleva como skill global (`skills/global/playwright-cli/`, instalado por `skills/global/playwright-cli.instalar.py`). El kit necesitaba uno solo para los tests e2e de los proyectos.

**Decisión:** los tests e2e se hacen con `playwright-cli`; el kit no instala el servidor MCP `playwright-test` ni los agentes de Playwright. El agente lanza el seed él mismo con `--debug=cli`, con la URL de la aplicación y desde la carpeta del config de Playwright. Los papeles (planificar, generar y reparar) son subagentes `general-purpose` que cargan el skill `k-test-e2e`, así que no hace falta abrir otra sesión después de preparar un proyecto.

**Alternativas descartadas:**
- El servidor MCP `playwright-test`: arranca con la sesión del agente, sin la URL de la aplicación (que se conoce más tarde) y buscando el config de Playwright en la raíz del proyecto, no en la carpeta donde está de verdad. Además, un servidor MCP nuevo obliga a abrir otra sesión para que se vea.
- Los agentes de Playwright (planner, generator y healer): sus instrucciones no se pueden editar (se pierden al actualizarlos) ni pueden cargar skills, así que no pueden seguir las reglas del kit.

**Consecuencias:** un proyecto queda listo para los tests e2e sin reiniciar la sesión. Las reglas de cada papel viven en un skill del kit, que se edita aquí y se ve al momento en todos los proyectos. El kit solo mantiene de Playwright el skill `playwright-cli` (de terceros, documentado en `agents/global/AGENTS.md`).

## ADR-02 · Los agentes compilan, arrancan y prueban un proyecto solo con su `justfile`

**Contexto:** los tests e2e necesitan que un agente compile, arranque y pare la app y sepa su URL. Sin un contrato, el agente lo deducía de la wiki, el `package.json` o el `pom.xml`, y la Software Factory tenía su propio `proyecto.sh`, que no arrancaba nada. Hacía falta un único contrato por proyecto que valga igual en la máquina de la persona, en agent-sandbox y en la Software Factory.

**Decisión:** el `justfile` de la raíz del proyecto es el contrato, con las recetas `build`, `start`, `stop`, `info` y `test-<offline|online>-<fast|slow|long-running>`, sin argumentos y con nombre, salida y códigos de salida que no cambian. Los agentes solo lanzan esas recetas con `just` y nunca deducen órdenes. Las recetas propias de la persona van en `justfile.extension`. El proyecto no sabe nada del sandbox. El skill global `k-just` dice qué hace cada receta y cuándo puede un agente cambiar el `justfile` (solo si una tarea se lo pide expresamente, nunca para que pase un test). El kit instala `just` 1.59.0 en la máquina de la persona (el instalador, siempre) y en la VM de agent-sandbox (su Dockerfile).

**Alternativas descartadas:**
- Una orden del kit por encima de `just` (`app-manager.sh`): por ahora no aporta nada.
- JSON en el repositorio o una entrada en `agents.config.json`: todo vive en el `justfile`.
- Una receta `verify` del proyecto: la red de la Software Factory encadena las del contrato.
- Una receta `status`: sobra, `info` lleva el `running` de cada servicio.
- Filtros en las recetas (una ruta en `test-online-slow`...): un test suelto lo ejecuta el agente con la herramienta del proyecto (`npx playwright test <ruta>`).
- Recetas para lo que hace un agente (abrir la sesión de `playwright-cli`, crear tests...): el `justfile` es para órdenes fijas, no para lanzar agentes.
- Código o recetas propias dentro del `justfile`: deja de leerse de un vistazo y se mezcla con el contrato. El código va en `scripts/` y lo propio en `justfile.extension`.
- Que `just` a secas lance una receta del contrato: compilaría por error; enseña la ayuda.
- Que los agentes cambien el `justfile` sin que se les pida: la red perdería su garantía.
- Admitir un tiempo `proyecto.sh` y `justfile`: dos caminos que mantener.

**Consecuencias:** los agentes y la Software Factory comparten el mismo contrato y el skill `k-just` es lo primero que se carga para compilar, arrancar o probar. Un proyecto sin `justfile` no puede usar los tests e2e del kit hasta que se cree (lo hace la preparación del proyecto, desde la plantilla de `k-just`). Las recetas sin tests de su tipo existen igual y fallan (`sin_implementar`).

## ADR-03 · Los datos que crea un test llevan timestamp; si el campo no lo admite, el test elige un valor libre al ejecutarse

**Contexto:** un test e2e se tiene que poder repetir y no chocar con los datos de otros tests. Para eso, todo nombre o código que crea lleva un timestamp. Pero hay campos que no lo admiten, como un código de 2 dígitos.

**Decisión:** todo nombre o código que crea el test lleva un timestamp (`Date.now()`; `<timestamp>` en el `.plan.md` y en la especificación). Si el campo no lo admite, el test elige al ejecutarse un valor libre mirando por la interfaz lo que hay en la app (por ejemplo, un código del 20 al 99 que no esté en la tabla), y el resto de los datos lleva timestamp. La especificación y el `.plan.md` no fijan ese valor: el observador anota en `**Notes:**` lo que ha mirado en la app para elegirlo. Mirar la tabla para elegir el valor no es comprobar un listado global: lo que se comprueba después sigue siendo solo lo propio.

**Alternativas descartadas:**
- Un código fijo por test: falla si una ejecución anterior se quedó a medias sin limpiar.
- Exigir timestamp en todos los campos: no cabe en un código corto.

**Consecuencias:** los tests con campos acotados dependen del estado de la app al ejecutarse (necesitan que quede algún valor libre) y llevan un paso para elegirlo. Las reglas están en `skills/global/k-test-e2e/references/` (especificación, observador y generador).

## ADR-04 · Se instala la última versión de `@playwright/test`

**Contexto:** el seed se lanza con `npx playwright test --debug=cli` y el agente se conecta a él con `playwright-cli attach`. `--debug=cli` existe desde `@playwright/test` 1.59.0, pero no basta con esa versión: con 1.59.0 y `playwright-cli` 0.1.25, `attach` falla con «Cannot read properties of undefined (reading 'tools')»; con 1.66.1 funciona.

**Decisión:** al preparar un proyecto se instala `@playwright/test` como dependencia de desarrollo en la carpeta del config, en la última versión (`npm install --save-dev @playwright/test@latest`), y el navegador con `npx playwright install chromium`. 1.59.0 es el mínimo, no la versión que se pide: la comprobación es que `npx playwright --version` dé la última y que `attach` funcione. Si `attach` da el error de arriba, se sube la versión a la última y se vuelve a instalar el navegador.

**Alternativas descartadas:**
- Fijar 1.59.0: es la primera versión con `--debug=cli`, pero no funciona con el `playwright-cli` que instala el kit.
- Fijar una versión concreta más nueva: quedaría desfasada al actualizarse `playwright-cli`, que es de terceros.
- Pedir «1.59.0 o posterior»: deja instalar justo la versión que falla.

**Consecuencias:** la versión mínima y la que funciona no son la misma, así que no se pide el mínimo; quien prepare un proyecto comprueba que `attach` funciona, no solo la versión (lo dice `skills/global/k-test-e2e/references/preparar.md`).

## ADR-05 · `do-test-e2e-reparar-todos` escribe un plan con un check por test que falla y lo aplica con `/do-plan-aplicar`

**Contexto:** cuando la suite e2e falla en varios tests, hay que repararlos uno a uno con `do-test-e2e-reparar`, y la persona quiere ver el progreso, qué test acabó bien (✅) o mal (❌) y cuánto tardó cada uno.

**Decisión:** `do-test-e2e-reparar-todos` asegura la app, ejecuta la suite con `just test-online-slow`, escribe un plan nuevo (directamente un `tareas.md`) con un check «Reparar `<fichero>`» por cada `.spec.ts` que falla y un último check que vuelve a lanzar la suite, y lo aplica con `/do-plan-aplicar`. Así tiene progreso, ✅/❌, tiempos y agent-progress como cualquier plan, y un test que no se consigue reparar para el plan y se retoma volviendo a aplicarlo. Como cada test roto por el mismo cambio intencionado tiene su propio check, `do-test-e2e-reparar` no exige que los demás de su carpeta pasen cuando ya fallaban por ese mismo cambio.

**Alternativas descartadas:**
- Que `reparar-todos` lleve su propia lista de checks fuera de un plan: habría que reimplementar el progreso, los ✅/❌, los tiempos y la reanudación que ya da aplicar un plan.

**Consecuencias:** cada ejecución de `reparar-todos` deja un plan nuevo en la carpeta de planes del proyecto. La excepción de «Junto a los demás» está en `skills/global/k-test-e2e/references/reglas-skills.md`.
