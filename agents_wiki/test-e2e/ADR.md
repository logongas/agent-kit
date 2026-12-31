---
description: Por qué los tests e2e se hacen con playwright-cli y no con el servidor MCP playwright-test ni sus agentes (que el kit no instala), cómo se lanza el seed y quiénes son los papeles, y qué se descartó; por qué los agentes compilan, arrancan y prueban un proyecto solo con su justfile (just) y no con una orden del kit por encima; cómo sabe reset-database-develop que la base de datos es la de desarrollo (una marca dentro de ella) y por qué no basta la URL; cómo se crean los datos únicos de un test (timestamp, salvo que el escenario diga que el valor exacto importa, o un valor libre elegido al ejecutarse si el campo no lo admite, y no un código fijo); por qué se instala la última versión de @playwright/test (1.59.0 es el mínimo por --debug=cli, pero con ella playwright-cli attach falla); por qué, cuando fallan varios tests, los repara do-test-reparar, con los demás del proyecto, y no un plan con un check por test; por qué hay tres nombres, escenario (ESC-nn), guion (.guion.md) y test (.spec.ts), cada uno con una sola cosa; por qué los escenarios son los ESC-nn de human-markdown (en un spec.md o en un fichero suelto) y la repetibilidad del test (estado inicial, login, timestamps, recargar, antes y después) la pone el observador al escribir el guion y no quien escribe el escenario; y por qué al reparar un e2e se puede relajar o reescribir sin un cambio intencionado, si es demasiado estricto o tautológico.
---

# Decisiones de los tests e2e

Cada decisión lleva un número `ADR-NN` correlativo que no se reutiliza.

## ADR-01 · Los tests e2e se hacen con `playwright-cli`, no con el servidor MCP `playwright-test` ni sus agentes

**Contexto:** Playwright ofrece dos caminos para que un agente explore una aplicación y genere tests e2e: su servidor MCP `playwright-test`, con sus agentes (planner, generator y healer), y la herramienta de línea de órdenes `playwright-cli`, que el kit ya lleva como skill global (`skills/global/playwright-cli/`, instalado por `skills/global/playwright-cli.instalar.py`). El kit necesitaba uno solo para los tests e2e de los proyectos.

**Decisión:** los tests e2e se hacen con `playwright-cli`; el kit no instala el servidor MCP `playwright-test` ni los agentes de Playwright. El agente lanza el seed él mismo con `--debug=cli`, con la URL de la aplicación y desde la carpeta del config de Playwright. Los papeles (planificar, generar y reparar) son subagentes `general-purpose` que cargan el skill `k-test-e2e`, así que no hace falta abrir otra sesión después de preparar un proyecto.

**Alternativas descartadas:**
- El servidor MCP `playwright-test`: arranca con la sesión del agente, sin la URL de la aplicación (que se conoce más tarde) y buscando el config de Playwright en la raíz del proyecto, no en la carpeta donde está de verdad. Además, un servidor MCP nuevo obliga a abrir otra sesión para que se vea.
- Los agentes de Playwright (planner, generator y healer): sus instrucciones no se pueden editar (se pierden al actualizarlos) ni pueden cargar skills, así que no pueden seguir las reglas del kit.

**Consecuencias:** un proyecto queda listo para los tests e2e sin reiniciar la sesión. Las reglas de cada papel viven en un skill del kit, que se edita aquí y se ve al momento en todos los proyectos. El kit solo mantiene de Playwright el skill `playwright-cli` (de terceros, documentado en [Skills de terceros](/agents_wiki/skills-de-terceros.md)).

## ADR-02 · Los agentes compilan, arrancan y prueban un proyecto solo con su `justfile`

**Contexto:** los tests e2e necesitan que un agente compile, arranque y pare la app y sepa su URL. Sin un contrato, el agente lo deducía de la wiki, el `package.json` o el `pom.xml`. Hacía falta un único contrato por proyecto que valga igual en la máquina de la persona, en agent-sandbox y en la CI.

**Decisión:** el `justfile` de la raíz del proyecto es el contrato, con las recetas `setup`, `build`, `start`, `stop`, `info`, `reset-database-develop` y `test-<offline|online>-<fast|slow|long-running>`, sin argumentos y con nombre, salida y códigos de salida que no cambian. Los agentes solo lanzan esas recetas con `just` y nunca deducen órdenes. Las recetas propias de la persona van en `justfile.extension`. El proyecto no sabe nada del sandbox. El skill global `k-just` dice qué hace cada receta y cuándo puede un agente cambiar el `justfile` (solo si una tarea se lo pide expresamente, nunca para que pase un test). El kit instala `just` 1.59.0 en la máquina de la persona (el instalador, siempre) y en la VM de agent-sandbox (su Dockerfile).

**Alternativas descartadas:**
- Una orden del kit por encima de `just` (`app-manager.sh`): por ahora no aporta nada.
- JSON en el repositorio o una entrada en `agents.config.json`: todo vive en el `justfile`.
- Una receta `verify` del proyecto: quien quiera comprobarlo todo encadena las del contrato.
- Una receta `status`: sobra, `info` lleva el `running` de cada servicio.
- Filtros en las recetas (una ruta en `test-online-slow`...): un test suelto lo ejecuta el agente con la herramienta del proyecto (`pnpm exec playwright test <ruta>`).
- Recetas para lo que hace un agente (abrir la sesión de `playwright-cli`, crear tests...): el `justfile` es para órdenes fijas, no para lanzar agentes.
- Código o recetas propias dentro del `justfile`: deja de leerse de un vistazo y se mezcla con el contrato. El código va en `scripts/` y lo propio en `justfile.extension`.
- Que `just` a secas lance una receta del contrato: compilaría por error; enseña la ayuda.
- Que los agentes cambien el `justfile` sin que se les pida: la red perdería su garantía.
- Admitir un tiempo `proyecto.sh` y `justfile`: dos caminos que mantener.

**Consecuencias:** los agentes, la persona y la CI comparten el mismo contrato y el skill `k-just` es lo primero que se carga para compilar, arrancar o probar. Un proyecto sin `justfile` no puede usar los tests e2e del kit hasta que se cree (lo hace la preparación del proyecto, desde la plantilla de `k-just`). Las recetas sin tests de su tipo existen igual y fallan (`sin_implementar`).

## ADR-03 · Los datos que crea un test llevan timestamp; si el campo no lo admite, se elige un valor libre al ejecutarse

**Contexto:** un test e2e se tiene que poder repetir y no chocar con los datos de otros tests. Hay campos que no admiten un timestamp, como un código de 2 dígitos.

**Decisión:** todo nombre o código que crea el test lleva un timestamp (`Date.now()`; `<timestamp>` en el guion), aunque el escenario dé un valor («Aragón» → «Aragón `<timestamp>`»), salvo que el escenario diga que el valor exacto importa. Lo pone el observador al escribir el guion (ADR-07). Lo que ya existe en la app (usuarios, contraseñas, datos iniciales) se usa exacto. Si el campo no admite timestamp, el test elige al ejecutarse un valor libre mirando por la interfaz lo que hay en la app (por ejemplo, un código del 20 al 99 que no esté en la tabla), y el resto de los datos lleva timestamp; ni el escenario ni el guion fijan ese valor, y el observador anota en `**Notes:**` lo que ha mirado. Mirar la tabla para elegir el valor no es comprobar un listado global.

**Alternativas descartadas:**
- Un código fijo por test: falla si una ejecución anterior se quedó a medias sin limpiar.
- Exigir timestamp en todos los campos: no cabe en un código corto.
- Respetar siempre el valor del escenario y borrar al final: si una ejecución se corta, la siguiente falla.

**Consecuencias:** los tests con campos acotados dependen del estado de la app al ejecutarse y llevan un paso para elegir el valor. Las reglas están en `skills/global/k-test-e2e/references/` (observador y generador).

## ADR-04 · Se instala la última versión de `@playwright/test`

**Contexto:** el seed se lanza con `pnpm exec playwright test --debug=cli` y el agente se conecta a él con `playwright-cli attach`. `--debug=cli` existe desde `@playwright/test` 1.59.0, pero no basta con esa versión: con 1.59.0 y `playwright-cli` 0.1.25, `attach` falla con «Cannot read properties of undefined (reading 'tools')»; con 1.66.1 funciona.

**Decisión:** al preparar un proyecto se instala `@playwright/test` como dependencia de desarrollo en la carpeta del config, en la última versión (`pnpm add --save-dev @playwright/test@latest`), y el navegador con `pnpm exec playwright install chromium`. 1.59.0 es el mínimo, no la versión que se pide: la comprobación es que `pnpm exec playwright --version` dé la última y que `attach` funcione. Si `attach` da el error de arriba, se sube la versión a la última y se vuelve a instalar el navegador.

**Alternativas descartadas:**
- Fijar 1.59.0: es la primera versión con `--debug=cli`, pero no funciona con el `playwright-cli` que instala el kit.
- Fijar una versión concreta más nueva: quedaría desfasada al actualizarse `playwright-cli`, que es de terceros.
- Pedir «1.59.0 o posterior»: deja instalar justo la versión que falla.

**Consecuencias:** la versión mínima y la que funciona no son la misma, así que no se pide el mínimo; quien prepare un proyecto comprueba que `attach` funciona, no solo la versión (lo dice `skills/global/k-test-e2e/references/preparar.md`).

## ADR-05 · Cuando fallan varios tests e2e, los repara `do-test-reparar`, no un plan

**Contexto:** `do-test-e2e-reparar` repara un solo test. Cuando la suite falla en varios, algo tiene que pasarla, reparar cada uno y volver a pasarla. Hace falta sobre todo al acabar un plan, y entonces pueden fallar también los tests que no son e2e.

**Decisión:** lo hace `do-test-reparar`, que pasa todos los tests del proyecto y lanza `do-test-e2e-reparar` en un subagente por cada e2e que falla, de uno en uno porque comparten la app. Ningún check de un plan pasa la suite e2e entera. Si uno no se consigue reparar, se deshace lo que haya tocado y se sigue con los demás.

**Alternativas descartadas:**
- Un skill solo para los e2e, que escriba un plan con un check por test que falla y lo aplique con `/do-plan-aplicar`: da progreso en agent-progress, el tiempo de cada test y poder retomarlo donde se quedó. Pero hace menos que `do-test-reparar`, se para en el primer test que no se consigue reparar, deja un plan nuevo cada vez y, como al acabar un plan se reparan los tests, haría falta una señal para no reparar dos veces.
- Un último check en el plan que pase la suite: un test desfasado por el propio plan lo dejaría parado en un ❌.

**Consecuencias:** no se ve el progreso test a test y, si la reparación se corta, se empieza de nuevo; se acepta, porque los tests ya reparados pasan y no se vuelven a tocar. Como cada test se repara aparte, `do-test-e2e-reparar` no exige que los demás de su carpeta pasen: basta con que los que fallan ya fallaran antes de arreglar nada («Junto a los demás», en `skills/global/k-test-e2e/references/reglas-skills.md`). `do-test-e2e-reparar` borra el test de una funcionalidad eliminada, pero `do-test-reparar` lo restaura y propone borrarlo, como con cualquier otro test (ver [Aplicar un plan](../planes/TEMA.md)).

## ADR-06 · Escenario, guion y test: un nombre para cada cosa

**Contexto:** «plan», «spec» y «test» nombraban cada uno tres cosas. El fichero que recoge lo que la app hace de verdad no era un plan (se llamaba así porque Playwright llama «test plan» a su formato), y «el test falla» no decía si era el escenario, ese fichero o el `.spec.ts`.

**Decisión:** el **escenario** (`ESC-nn`) es lo que el usuario hace y espera ver; el **guion** (`test-NNN-<slug>.guion.md`) es lo que la app hace de verdad al recorrerlo, con los nombres reales; el **test** (`test-NNN-<slug>.spec.ts`) es lo único que se llama «test». Un escenario se recorre (guion) y se convierte en un test. `NNN` es el número del `ESC` a tres cifras, y los guiones y tests de un fichero de escenarios van en una carpeta propia que elige quien escribe el plan de tareas, con un nombre que dé sentido a todos sus tests. El guion mantiene los encabezados del formato de Playwright (`Test Plan`, `Test Scenarios`).

**Alternativas descartadas:**
- «Caso» por el escenario: en human-markdown un caso de uso (`CU-nn`) tiene escenarios.
- «Recorrido» por el guion: lo eligió la persona.
- `esc-07-<slug>` como nombre de fichero: se prefirió mantener el prefijo `test-`.
- Que el plan de tareas asigne un número propio a cada test: con una carpeta por fichero de escenarios, el `ESC-nn` ya es único en la carpeta.
- Cambiar los encabezados de Playwright del guion: el generador conoce ese formato.

**Consecuencias:** los checks de depurar dicen «Depurar `ESC-07` de `<fichero de escenarios>` → `<carpeta>/test-007-<slug>.guion.md`».

## ADR-07 · Los escenarios son los `ESC-nn` de human-markdown, y la repetibilidad la pone el observador

**Contexto:** el anexo e2e de la especificación (en inglés, con «Test NNN») y el bloque `escenario` de human-markdown describían lo mismo en dos formatos. El anexo llevaba además las reglas que hacen repetible un test (timestamp, recargar, antes y después, datos propios, login).

**Decisión:** los escenarios de los tests e2e se escriben con el bloque `escenario` de human-markdown, en un `spec.md` o en un fichero suelto de escenarios (fuera de un `spec.md`, `caso:` puede faltar). Todos pasan a tests. Quien los escribe sigue las reglas de qué probar de `skills/global/k-test-e2e/references/reglas-especificacion.md`. El escenario es funcional y puede ser tan detallado como se quiera: lo que fija se respeta. Lo que falta para que el test se pueda repetir (crear la partida por la interfaz, el login, timestamps, recargar, antes y después) lo añade el observador al escribir el guion.

**Alternativas descartadas:**
- Mantener el anexo en inglés: dos formatos para lo mismo.
- Que quien escribe el escenario ponga timestamps y recargas: el escenario deja de leerse bien.
- Añadir campos al bloque `escenario` para el e2e o marcar cuáles se prueban: obliga a tocar el código de human-markdown.
- Una sección aparte con lo que no se prueba: si un escenario no se puede probar, el corrector lo dice y su check acaba en ❌.

**Consecuencias:** `/do-test-e2e-depurar` recibe el fichero de escenarios y el `ESC-nn`. Las reglas de repetibilidad están en `skills/global/k-test-e2e/references/reglas-observador.md`.

## ADR-08 · Un e2e demasiado estricto se relaja y uno tautológico se reescribe, sin un cambio intencionado que lo explique

**Contexto:** al reparar, un test solo se da por desfasado si un cambio intencionado de la app modificó lo que comprueba. Pero hay tests que fallan sin que nadie haya cambiado nada a propósito y sin que la app tenga un error, porque el test está mal hecho. Con solo esa regla, el fallo sería de la app y se cambiaría código que está bien.

**Decisión:** hay dos casos más en los que se cambia el test. Si es **demasiado estricto** (falla por algo que el escenario no pide: un texto exacto, un orden, un tiempo), se relaja solo eso. Si es **tautológico** (comprueba cómo está hecho el código y no lo que ve la persona), se reescribe para comprobar el comportamiento del guion. El analizador tiene que dar la línea del test que lo demuestra y citar lo que dice el guion; sin guion, o en la duda, no se toca nada. El verificador lo comprueba por su cuenta y solo lo acepta si se sigue comprobando todo lo que pide el guion. El test cambiado tiene que saber fallar, como los demás.

**Alternativas descartadas:**
- Cambiar el test solo si hay un cambio intencionado: obliga a retorcer la app para un test mal hecho.
- Dejar relajar una aserción siempre que se explique: se acabaría relajando el test que ha encontrado un error. El guion es la medida que no depende de quien repara.

**Consecuencias:** el guion sirve también al reparar, aunque no se actualice: lo que un cambio intencionado ya había modificado no se le exige al test. Un e2e sin guion no se puede relajar ni reescribir por estos dos motivos. Las reglas están en `skills/global/k-test-e2e/references/` (`reglas-analizador.md`, `reglas-generador.md` y `reglas-verificador.md`).

## ADR-09 · `reset-database-develop` solo borra una base de datos local que lleva dentro la marca de desarrollo

**Contexto:** la receta borra todos los datos, y nunca puede hacerlo en producción. El script no tiene forma directa de saber a qué base de datos está conectado: `localhost` puede ser un túnel a producción o la propia máquina de producción.

**Decisión:** `exigir_bd_desarrollo` (en `scripts/lib/comun.sh` de la plantilla de `k-just`) exige que la URL sea de esta máquina y que la base de datos lleve dentro una marca, que se pone solo al crear la de desarrollo desde cero. Si falta algo o no se puede comprobar, no se borra. Una base de datos que ya existía la marca la persona, nunca un agente.

**Alternativas descartadas:**
- Mirar solo la URL o el puerto: no distingue un túnel.
- Una variable de entorno o un `.env` (`ENTORNO=desarrollo`): describe la máquina desde la que se lanza, no la base de datos a la que se conecta.
- Marcar producción en vez de desarrollo: si se olvida la marca, se borra. Al revés, si se olvida, solo falla.
- Pedir confirmación por teclado: las recetas las lanzan agentes, que contestarían que sí.
- Poner la marca en una migración: llegaría también a producción.

**Consecuencias:** cada proyecto escribe la consulta de la marca para su motor. En PostgreSQL es un comentario de la base de datos, que un `pg_dump` sin `--create` no copia. Restaurar en producción una copia que sí lleve la marca anularía esa comprobación.
