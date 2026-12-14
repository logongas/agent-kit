---
description: Cómo se hacen los tests e2e con el kit - k-test-e2e con todo el conocimiento, los tests en un anexo de la especificación, un plan de tareas que depura la app y crea los .spec.ts test a test, cuatro skills de acción que usan playwright-cli (sin el servidor MCP ni los agentes de Playwright) y dos scripts globales.
sources:
  - resource: lluvia-de-ideas.md
---

# Tests e2e en el agent-kit: diseño

Cierra la forma de hacer tests e2e de regresión con el kit: qué lleva cada
tipo de plan, qué piezas hay (un skill de conocimiento, cuatro skills de
acción y dos scripts), cómo encajan con las piezas de Playwright y dónde se
guarda cada fichero. Las tareas para construirlo irán en otro plan.

## Intención

La de [`lluvia-de-ideas.md`](lluvia-de-ideas.md): que los proyectos en los que
se trabaja con el kit tengan tests e2e de regresión hechos siempre igual,
primero en local y más adelante en la Software Factory, con estos criterios:
mínimamente invasivo, sin tocar `/do-plan` ni `/do-plan-aplicar`, y todo lo que
se pueda hacer con un script, con un script.

Lo propio de este documento es pasar de las ideas y las dudas a un diseño
cerrado, con el que el siguiente plan (el de tareas) pueda construir las
piezas sin volver a decidir nada.

## Contexto

Lo que ya está en la lluvia de ideas no se repite. Lo averiguado en esta fase:

- **`/do-plan-aplicar` hace cada check en un subagente `general-purpose`**
  (`skills/global/do-plan-aplicar/SKILL.md:228`), sin reintentos: si uno queda
  en ❌, para. **Un subagente puede lanzar otros subagentes** (lo confirma el
  usuario), así que un skill lanzado desde un check puede repartir su trabajo
  en subagentes.
- **agent-progress pinta las barras de cualquier markdown con checks**
  (`agent-progress/README.md`), así que todo lo que vaya en un plan con checks
  se ve en él sin hacer nada.
- **`planes.py` trata como plan cualquier `.md` de la raíz de la carpeta del
  proyecto** (`~/.claude/skills/do-plan/planes.py:228`, `planes_raiz`); los
  ficheros de la subcarpeta con el nombre del plan son anexos y nunca son
  candidatos a «último plan».
- **Lo que el kit ya instala de Playwright**:
  - `skills/global/playwright-cli.instalar.py`: el comando `playwright-cli`
    (`npm install -g @playwright/cli`) y su skill `playwright-cli`, global. Es
    el único skill de Playwright (sale de `playwright-cli install --skills`).
  - `agents/global/playwright-test.instalar.py`: el servidor MCP
    `playwright-test` para el usuario, que usan los agentes
    `playwright-test-planner`, `-generator` y `-healer` (salen de
    `npx playwright init-agents --loop=claude`). El servidor usa el Playwright
    del `node_modules` del proyecto: **sin `@playwright/test` en el proyecto no
    arranca**, y arranca al abrir la sesión.
  - **No instala** `@playwright/test` en el proyecto ni sus navegadores: son de
    cada proyecto.
- **`playwright-cli` ya hace lo mismo que los agentes, sin MCP.** Su referencia
  `skills/global/playwright-cli/references/test-generation.md` tiene el flujo
  completo (planificar, generar y sanar):
  - El seed se lanza como un test normal y en segundo plano, con
    `npx playwright test <seed> --debug=cli`, y se queda en pausa.
  - `playwright-cli attach tw-XXXX` se engancha a esa sesión y recorre la app
    (`snapshot`, `click`, `fill`...).
  - Cada acción imprime su código Playwright, que es con lo que se escribe el
    `.spec.ts`.
  - El plan que escribe tiene el mismo formato `.plan.md` que el planner.

  Como el seed lo lanza el agente, lleva `TEST_E2E_BASE_URL` y se ejecuta
  desde la carpeta del config. Con el servidor MCP, en cambio, el seed se
  ejecuta dentro del servidor, que Claude Code arranca al abrir la sesión: no
  tiene la variable y busca el config y `@playwright/test` en la raíz, porque
  se lanza sin `--config`.
- **Probado con una prueba de concepto**, en
  [`diseno/poc-playwright-cli.md`](diseno/poc-playwright-cli.md). Se hizo con
  la app `prueba-bucle-ralph` y 3 tests, cada uno con un observador y un
  generador en subagentes. Los 3 `.spec.ts` pasaron a la primera, con buena
  calidad y sin procesos huérfanos. Pero el mecanismo de la referencia **no
  funciona tal como está escrito** (`resume`, `-s`, cómo parar), y aparecieron
  fallos del diseño (la carpeta `test-results/` compartida, tests que se pisan
  los datos, errores esperados). Las dos cosas están recogidas en §5, §6, §8 y
  §9. `--debug=cli` existe desde Playwright **1.59.0**.
- **`secretaria-virtual`** tiene las tres piezas de Playwright (el skill, los
  tres agentes con su `.mcp.json` y `@playwright/test` en `package.json`) y un
  `src/test/e2e/seed.spec.ts`, que se ejecuta antes de explorar o de generar
  para dejar la página en su punto de partida:

  ```ts
  test('seed', async ({ page }) => {
    await page.goto('/#/login');
    await expect(page).toHaveURL(/#\/login/);
  });
  ```

  Su formato de descripción tiene tres familias atadas a su pipeline y a
  Axelor; lo común (título, estado inicial con usuarios, pasos
  Dado/Cuando/Entonces con los nombres reales entre «comillas» y resultado
  esperado) es lo que se trae.
- **`npx playwright test` no tiene opción para la URL base**: se pasa con una
  variable de entorno que lee `playwright.config.ts`.
- **Las 32 reglas del curso** (`cursos:sdd:14-test-e2e`, sección 6) están
  copiadas literalmente en [`diseno/reglas.md`](diseno/reglas.md). Son una
  lista encontrada en internet que supone que un mismo agente describe, recorre
  y escribe el test, así que no encajan tal cual: se han rehecho y repartido
  por papel en [`diseno/reglas-por-papel.md`](diseno/reglas-por-papel.md) (ver
  §9).
- **Primer proyecto de prueba**: `/home/logongas/Documentos/ensenyament/proyecto/prueba2`,
  un CRUD de comunidades autónomas con back en Java (Maven) y front en
  Angular, con wiki (`agents_wiki/comun/arrancar.md` dice cómo se arranca) y
  sin tests e2e.

## Diseño

### 1. Las piezas

| Pieza | Tipo | Dónde | Qué hace |
|---|---|---|---|
| `k-test-e2e` | Skill de conocimiento, global | `skills/global/k-test-e2e/` | **Todo el conocimiento**: qué pone cada tipo de plan, formato de los tests, dónde va cada fichero, cómo se prepara un proyecto, las reglas para escribir tests y cómo se usan los scripts y los skills de acción. Se carga por su descripción cuando hay que hacer tests e2e, así `/do-plan` sabe qué escribir sin cambiar |
| `do-test-e2e-depurar` | Skill de acción, global | `skills/global/` | Depura la app para **un** test: arregla el código |
| `do-test-e2e-crear` | Skill de acción, global | `skills/global/` | Crea el `.spec.ts` de **un** test |
| `do-test-e2e-reparar` | Skill de acción, global | `skills/global/` | Repara **un** test que falla: decide test o código |
| `do-test-e2e-reparar-todos` | Skill de acción, global | `skills/global/` | Orquestador: ejecuta la suite, escribe un plan con un check por test que falla y lo aplica |
| `test-e2e-check-install.sh` | Script bash | `test-e2e/` en la raíz del kit | Comprueba que la máquina y el proyecto pueden ejecutar tests e2e |
| `test-e2e-run.sh` | Script bash | `test-e2e/` en la raíz del kit | Ejecuta un test o la suite |

Para manejar el navegador se usa solo `playwright-cli` (comando y skill, que
el kit ya instala). **El kit deja de instalar** el servidor MCP
`playwright-test` y los agentes `playwright-test-planner`, `-generator` y
`-healer`:

- Se borran `agents/global/playwright-test-*.md`,
  `agents/global/playwright-test.instalar.py` y sus enlaces
  `playwright-test-*.instalar.py`. El instalador ya quita los enlaces de
  `~/.claude/agents` que apuntan a agentes que no existen.
- El instalador quita la entrada `playwright-test` del `~/.claude.json` del
  usuario (`claude mcp remove -s user playwright-test`) si existe.
- `agents/global/AGENTS.md` deja de hablar de los agentes y del servidor.

Los skills de acción solo ejecutan; lo que hay que saber está en `k-test-e2e`.
`depurar`, `crear` y `reparar` trabajan siempre sobre un solo test, y los
lanza un check de un plan; `reparar-todos` es el único que lanza la persona.

### 2. Qué lleva cada tipo de plan

#### Plan que no se aplica (especificación, PRD...)

Solo **los tests**, en **un único fichero** anexo al plan, con el nombre del
plan seguido de `.test-e2e.md`:

```
spec.md
spec/
└── spec.test-e2e.md     ← todos los tests de esta especificación
```

- La numeración (`Test 001`, `Test 002`...) empieza en 001 en cada plan.
- Lo revisa la persona: es el contrato de lo que la app **debe** hacer.
- No hay tests manuales: todo test lo tiene que poder hacer un agente. Lo que
  no se puede probar va en la sección «Not covered» del anexo, con el motivo.
- Quien lo escribe sigue las reglas de la especificación (§9).

#### Plan que se aplica (tareas, por fases)

Las fases de e2e van **al final del mismo plan de tareas** que implementa la
funcionalidad (así una especificación da un solo plan de tareas, y
`/do-plan-aplicar` las aplica seguidas). Siempre en **fases** (son muchos
checks). Orden: primero se depuran todos los tests y después se crean todos.

```
Fase: preparar (solo si el proyecto aún no tiene e2e)
- [ ] Preparar el proyecto para tests e2e (ver §6)
- [ ] Comprobar: test-e2e-check-install.sh
- [ ] Actualizar la wiki (carpeta de los tests, config, cómo se arranca la app y su URL)

Fase: depurar la app
- [ ] Comprobar: test-e2e-check-install.sh
- [ ] Depurar Test 001 de spec/spec.test-e2e.md → <carpeta>/test-001-alta.plan.md
- [ ] Depurar Test 002 ...
- [ ] ...
- [ ] Actualizar la wiki

Fase: crear los tests
- [ ] Crear <carpeta>/test-001-alta.spec.ts
- [ ] Crear <carpeta>/test-002-....spec.ts
- [ ] ...
- [ ] Suite: test-e2e-run.sh --url <url> --all
- [ ] Actualizar la wiki
```

- **Un check por test** al depurar y otro al crear: cada uno lanza el skill
  sobre ese test y `/do-plan-aplicar` lo marca, así el progreso se ve en el
  plan y en agent-progress.
- **`<carpeta>` la decide quien escribe el plan de tareas**, y va escrita en
  los checks. La primera vez que el proyecto tiene e2e, la elige él, donde la
  arquitectura de la app diga que van los tests e2e; las siguientes, la que
  diga la wiki del proyecto (que se actualiza como siempre, en la última
  tarea). Los tests se organizan en subcarpetas (una nueva para el plan o una
  que ya exista y trate de lo mismo), nunca todos juntos.
- **El número en el proyecto es único por carpeta**: si la carpeta ya tiene un
  `test-001-*`, el plan de tareas asigna los siguientes libres, y cada check
  de depurar dice qué `Test NNN` del anexo va a qué `test-MMM-<slug>`.
- **La `<url>` de los checks sale de la wiki**, que dice cómo se arranca la
  app y en qué URL queda; quien escribe el plan de tareas la copia en los
  checks. La primera vez la deja en la wiki la fase «preparar».
- **Si un test no se consigue depurar o crear, ❌ y el plan se para**, como
  cualquier check de `/do-plan-aplicar`.

### 3. Formato de `<plan>.test-e2e.md`

Sin cabecera YAML ni sección de precondiciones (todos los tests empiezan desde
el principio de la aplicación, que no tiene por qué tener login). Secciones y
pasos en inglés:

```markdown
# Test 001 — Alta de un alumno

## Initial state
- <datos de los que parte>

| User | Password | Role |
|---|---|---|
| admin | admin | Administrador |

## Steps
1. **When** they log in as `admin`.
2. **Then** they see «Inicio».
3. **When** they open «Alumnos».
4. **Then** the list does not show «Ana <timestamp>».
5. **When** they press «Nuevo», type «Ana <timestamp>» in «Nombre» and press «Guardar».
6. **Then** ...

## Expected result
- After reloading, the list shows «Ana <timestamp>».

# Not covered
- <entrada o caso que no se prueba>: <motivo>.
```

- Un `# Test NNN — <nombre>` por test, uno detrás de otro en el mismo fichero,
  y al final, si hace falta, un `# Not covered` con lo que no se prueba y por
  qué.
- «Initial state» solo enumera lo que la app ya trae al arrancar (sus datos
  iniciales, como los usuarios); todo lo demás lo crea el test en sus pasos,
  por la interfaz.
- El login, si la app lo tiene, es un paso más, hecho por la interfaz.
- Cada **When**/**And** de acción va seguido de su **Then** observable.
- La tabla de usuarios solo si la app tiene login (login y contraseña de cada
  usuario que interviene).
- Cada test se entiende solo, sin leer los demás.
- Nombres reales de pantallas, botones y mensajes entre «comillas»; sin
  selectores ni código.
- Cada viñeta de «Expected result» acaba siendo un `expect` del `.spec.ts`.

### 4. Dónde va cada fichero

| Fichero | Dónde | Quién lo escribe | Se commitea |
|---|---|---|---|
| `<plan>.test-e2e.md`, todos los tests | Anexo del plan (`spec/spec.test-e2e.md`) | Quien escribe la especificación | Sí |
| `test-NNN-<slug>.plan.md`, uno por test | Donde la arquitectura de la app diga que van los e2e, en su subcarpeta | El **observador**, al depurar, a partir de su test del anexo | Sí: queda constancia |
| `test-NNN-<slug>.spec.ts` | Junto a su `.plan.md` | El **generador**, a partir del `.plan.md` | Sí |
| `playwright.config.ts` (con `retries: 0`) | Donde el agente considere su sitio (la raíz, `front/`...) | El agente, la primera vez | Sí |
| `seed.spec.ts` | En la carpeta de los tests e2e | El agente, la primera vez | Sí |
| `fixtures.ts` (el fixture de errores, con `erroresEsperados`) | En la carpeta de los tests e2e | El agente, la primera vez | Sí |
| Dónde están los tests y el config, cómo se arranca la app y en qué URL queda | La wiki del proyecto | La tarea de actualizar la wiki | Sí |
| `test-results/`, `playwright-report/`, `.playwright-cli/`... | `.gitignore` | El agente, la primera vez | No |

El `.plan.md` y el `.spec.ts` van siempre juntos, con el mismo nombre base:
cada `.spec.ts` sale de su `.plan.md`.

El `.plan.md` tiene el formato del apartado «Write the spec file» de la
referencia `test-generation.md` de `playwright-cli` (no uno propio), con **un
grupo y un escenario**:

- `**Seed:**` del grupo: el `seed.spec.ts`.
- `**File:**` del escenario: la ruta del `.spec.ts` (`test-NNN-<slug>.spec.ts`,
  junto al `.plan.md`). Así el generador sabe dónde escribirlo sin elegir el
  nombre.
- «Application Overview»: de dónde sale el test (la ruta del anexo y su
  `Test NNN`), para poder ir del test del proyecto al de la especificación.

### 5. Los scripts

En la carpeta `test-e2e/` de la raíz del kit (los `.sh` en su raíz y lo común
en `lib/`, como `github/` y `git-manager/`). **El instalador los deja
siempre** en `~/.local/bin`, también con `--solo-global` y desde el hook
`post-merge`, sin `--con-*` ni entrada en `agents.config.json`; en Windows,
solo los enlaces para Git Bash, sin `.cmd`. Se lanzan sin necesidad de ningún
skill.

#### `test-e2e-check-install.sh`

Comprueba, sin instalar nada, y dice qué falta:

- De la máquina: el comando `playwright-cli` y su skill.
- Del proyecto:
  - `@playwright/test` **1.59.0 o posterior**, la primera versión con
    `npx playwright test --debug=cli`.
  - El navegador instalado.
  - El `playwright.config.ts` (buscado como en `test-e2e-run.sh`) y que lea
    `TEST_E2E_BASE_URL`.
  - El `seed.spec.ts`.

No comprueba ni el servidor MCP ni los agentes de Playwright, porque ya no se
usan.

#### `test-e2e-run.sh`

```bash
test-e2e-run.sh --url http://localhost:8081 --all
test-e2e-run.sh --url http://localhost:8081 --test e2e/matriculas/test-001-alta.spec.ts
test-e2e-run.sh --url ... --all --config front/playwright.config.ts
```

- Todos los argumentos con nombre.
- `--url`, obligatorio: la URL de la app **ya levantada**. El script no
  arranca la app. Así puede haber varias apps a la vez, una por worktree.
- `--all` o `--test <fichero o carpeta>`: uno de los dos y solo uno, para no
  lanzar la suite entera sin querer. Con una carpeta se ejecutan juntos todos
  sus tests, como hace `crear` para ver si el test nuevo se pisa con los
  demás.
- `--config`, opcional. Si no se da, busca `playwright.config.*`:
  1. en la raíz;
  2. si no está, con `git ls-files --cached --others --exclude-standard`
     (solo si es un repositorio de git; ve también los ficheros recién
     creados y no entra en `node_modules`);
  3. si no lo encuentra, o encuentra varios, falla y lo dice.
- Ejecuta `npx playwright test` desde la carpeta del config con
  `TEST_E2E_BASE_URL=<url>`. Por eso el `playwright.config.ts` de cada
  proyecto tiene que tener `use: { baseURL: process.env.TEST_E2E_BASE_URL }`:
  el nombre es fijo y lo dice `k-test-e2e`.
- La ruta de `--test` es relativa a la carpeta desde la que se lanza el script
  (o absoluta); el script la convierte en relativa a la carpeta del config
  antes de pasársela a `npx playwright test`.
- Cada ejecución lleva su propio `--output=<carpeta temporal nueva>` y
  `PLAYWRIGHT_HTML_OPEN=never`. En la prueba de concepto, dos
  `playwright test` en la misma carpeta se pisaban `test-results/`: el segundo
  la vaciaba y mataba al primero. El script dice al acabar dónde ha dejado esa
  carpeta, para poder mirar las trazas de los fallos.
- Al acabar, lista los ficheros `.spec.ts` que han fallado, uno por línea y con
  la misma forma con la que se pasarían a `--test`, que es lo que usa
  `do-test-e2e-reparar-todos`. Sale con 0 si todo pasa y con un código
  distinto si falla algún test o el propio script.

### 6. Preparar un proyecto que no tiene e2e

Lo hace el agente que aplica el plan, la primera vez, siguiendo `k-test-e2e`:

- Añade `@playwright/test` (1.59.0 o posterior) al proyecto como dependencia
  de desarrollo e instala el navegador.
- Crea el `playwright.config.ts` donde considere que es su sitio, con `baseURL`
  leído de `TEST_E2E_BASE_URL` y `retries: 0` (un reintento esconde un
  fallo).
- Crea el `seed.spec.ts`: basta con ir al principio de la app
  (`page.goto('/')` y comprobar que ha cargado, por ejemplo con su
  encabezado).
- Crea `fixtures.ts`, con el fixture de errores, que hace fallar un test si hay un
  `console.error` o una respuesta 5xx que no se espera. Todos los
  `.spec.ts` importan `test` y `expect` de ahí. El fixture tiene una opción
  `erroresEsperados: RegExp[]`, que se usa con `test.use`, para los errores
  que el test provoca a propósito. Por ejemplo, un 400 de validación escribe
  «Failed to load resource… 400» en la consola.
- Añade al `.gitignore` lo que no se commitea.
- Averigua cómo se arranca la app y en qué URL queda, lo comprueba
  arrancándola y lo deja escrito en la wiki (en la tarea de actualizar la wiki
  de la fase), si la wiki aún no lo dice.

Como no hay servidor MCP que arrancar, después de preparar no hace falta abrir
una sesión nueva: las fases siguen seguidas.

### 7. La app

- **La wiki del proyecto dice cómo se arranca la app y en qué URL queda.** De
  ahí sale la URL de los checks (§2).
- **Antes de usarla**, el skill mira si ya responde en la URL (la levantó la
  persona a mano). Si no, la arranca como diga la wiki. Si la wiki no lo dice,
  acaba mal (❌) diciendo que falta en la wiki, sin intentar adivinarlo.
- Si la levanta un agente, la deja desacoplada (`nohup`, `setsid`): un
  proceso lanzado en segundo plano por un subagente puede morir con él.
- **Después de cambiar el código**, el corrector recompila y reinicia la app
  como diga la wiki (salvo que diga que tiene recarga en caliente) y espera a
  que responda en la URL. Si no puede, acaba mal (❌).
- **Dos fallos seguidos**: si dentro de una misma ejecución de `depurar`,
  `crear` o `reparar` fallan dos ejecuciones seguidas, se reinicia la app una
  vez (solo si la arrancó un agente o la wiki dice cómo) y se sigue. El
  reinicio no cuenta como intento. Entre checks no se aplica: cada check es un
  subagente nuevo y el primer ❌ ya para el plan.

### 8. Los skills de acción

En cada uno, el orquestador es el skill y cada papel es un subagente
`general-purpose`. Todos cargan `k-test-e2e` y `playwright-cli`. Hay cuatro
papeles:

- El **observador** recorre la app siguiendo un test y escribe el `.plan.md`.
  Lo hace como el apartado «Planning» de `test-generation.md`.
- El **generador** escribe el `.spec.ts` a partir del `.plan.md`, como el
  apartado «Generate».
- El **corrector** arregla el código de la app y la deja en marcha con el
  código nuevo (§7).
- El **analizador** decide si un fallo es del test o de la app.

Cada papel sigue sus reglas (§9), que están en su propio fichero dentro de
`k-test-e2e`.

El apartado «Heal» de `test-generation.md` no se usa.

El observador, el generador y el analizador manejan el navegador con el seed
lanzado con `--debug=cli`.

#### Cómo se usa `playwright-cli` (lo dice `k-test-e2e`)

El mecanismo de `test-generation.md` no funciona tal como está escrito; este
es el que funcionó en la prueba de concepto:

1. **Lanzar el seed** desde la carpeta del config, en segundo plano y con la
   salida en un log propio:
   `TEST_E2E_BASE_URL=<url> PLAYWRIGHT_HTML_OPEN=never npx playwright test <seed> --debug=cli --output=<carpeta temporal propia> > <log> 2>&1`
   - Esperar al nombre de la sesión con `until grep -q 'tw-' <log>`. Tarda
     2 o 3 segundos.
   - Anotar los PID de `npm exec` (el de `$!`) y de su `node` hijo.
2. **Engancharse** con `playwright-cli attach tw-XXXX`. **Todas** las órdenes
   siguientes llevan `-s=tw-XXXX`; sin él, van a la sesión `default`.
3. **No arrancar con `resume`**, porque acaba el seed y cierra el navegador. Se
   usa `pause-at <seed>:<última línea con código>` y después `step-over`: el
   test queda en pausa con la página viva.
4. **Después de `reload` o de navegar, volver a hacer `snapshot` o `find`**:
   los refs cambian de prefijo.
5. **Revisar el código generado antes de copiarlo.** Si sale CSS, `nth-child`
   o un `getByText` con el texto de los hijos, se cambia por
   `getByRole(...).filter({ hasText })` y se valida con
   `run-code`.
6. **Acabar con `-s=tw-XXXX resume`**: el test termina y el proceso sale solo,
   con su navegador.
   - Después se comprueba con `ps` que los dos PID ya no existen y, si siguen,
     se matan por PID.
   - Nunca se para con `close` (deja el `playwright test` en pausa para
     siempre), ni con `close-all` o `kill-all`, que matarían las sesiones de
     otros.

Donde `test-generation.md` choca con `k-test-e2e`, manda `k-test-e2e`, y así
lo dice el propio skill:

- Nada de `test.fixme`.
- No se pregunta a la persona: decide el analizador.
- Se usa `test.step` en vez de comentarios.
- Se usa el fixture de errores.
- El observador no añade escenarios ni casos límite.
- El observador anota en el `.plan.md` los errores que el test provoca a
  propósito (un 4xx de validación), y el generador los declara con
  `erroresEsperados`.

#### `do-test-e2e-depurar` (un test; arregla el **código**)

Recibe el `Test NNN` del anexo, la ruta del `.plan.md` de destino y la URL.

1. Lanza el **observador** con ese test y el `seed.spec.ts`: recorre la app
   siguiendo solo los pasos de ese test, sin escenarios nuevos, y escribe en el
   `.plan.md` lo que la app **hace** en cada paso, aunque no sea lo esperado.
2. Compara el `.plan.md` con lo que el test dice que la app **debe** hacer.
3. Si no coincide (también si un elemento que el test necesita no tiene un
   nombre accesible estable), un subagente **corrector** arregla el código de
   la app, la reinicia si hace falta (§7) y se vuelve al paso 1.
4. Como máximo **5 vueltas**; si no lo consigue, acaba mal (❌).

Nunca cambia el test del anexo. El `.plan.md` final, el de la app ya
arreglada, se commitea.

#### `do-test-e2e-crear` (un test; escribe el **test**)

Recibe la ruta del `.plan.md` y la URL.

1. Lanza el **generador** con el `.plan.md` y el `seed.spec.ts`: escribe el
   `.spec.ts` junto al `.plan.md`.
2. Lo ejecuta con `test-e2e-run.sh --test <el .spec.ts>`.
3. **Comprueba que el test sabe fallar** (ver fallar el test):
   - guarda una copia del `.spec.ts`;
   - cambia su última aserción por la contraria (`toBeVisible` por
     `not.toBeVisible`...);
   - lo ejecuta y espera rojo;
   - y lo restaura desde la copia.

   Si sigue en verde, el test no comprueba nada.
4. **Lo ejecuta junto a los demás de su carpeta**, en paralelo
   (`test-e2e-run.sh --test <carpeta>`). Así se ve si se pisa los datos con
   ellos: en la prueba de concepto, un test que pasaba solo fallaba al
   ejecutarse a la vez que otro que borraba datos.
5. Si falla cualquiera de los pasos 2 a 4, vuelve a lanzar el generador, con
   el motivo. Como máximo **3 intentos**; si sigue fallando, acaba mal (❌).

Nunca toca el código de la app: cuando se crea, la app ya está depurada, así
que si el test falla el problema está en el test, y se vuelve a crear, no se
sana.

#### `do-test-e2e-reparar` (un test que falla; arregla **test o código**)

Recibe el `.spec.ts` que falla y la URL.

1. El **analizador** reproduce el fallo con `--debug=cli` y `playwright-cli`
   y decide, mirando la intención de los cambios en `git log` y
   `git diff`, si ha cambiado la funcionalidad (el test está desfasado) o es
   un error de la app.
2. Si es **del test**: actualiza el `.plan.md` a la nueva funcionalidad y
   vuelve a generar el `.spec.ts` con el **generador**, como en crear. El
   anexo de la especificación (`spec/spec.test-e2e.md`) no se toca ni se deja
   ninguna nota: es parte de un plan ya aplicado y queda como historia; desde
   ese momento, lo que vale es el `.plan.md`.
3. Si es **del código**: un corrector arregla la app, como en depurar.
4. Lo vuelve a ejecutar con `test-e2e-run.sh --test`; si sigue en rojo, acaba
   mal (❌).

#### `do-test-e2e-reparar-todos` (la suite; orquestador)

1. Ejecuta `test-e2e-run.sh --all`, que lista los ficheros que fallan.
2. Crea un plan nuevo en la carpeta de planes (la ruta la da
   `planes.py nueva`), directamente un `tareas.md` con un check por cada
   fichero de esa lista («Reparar `<fichero>`», que lanza `do-test-e2e-reparar`) y uno final
   con la suite.
3. Lanza `/do-plan-aplicar` sobre ese `tareas.md`.

Así el progreso, los ✅/❌, los tiempos y agent-progress funcionan como en
cualquier plan, y queda constancia de qué se reparó. Un test que no se
consigue reparar para el plan; se retoma volviendo a aplicarlo.

### 9. Las reglas

Las 32 reglas del curso ([`diseno/reglas.md`](diseno/reglas.md)) son una
lista encontrada en internet que supone que un mismo agente describe, recorre
y escribe el test. En el kit son papeles distintos, así que **las reglas son
del kit**, rehechas a partir de las del curso y repartidas por papel en
[`diseno/reglas-por-papel.md`](diseno/reglas-por-papel.md): cada una va al
papel que la aplica, y se mantiene, se modifica, se fusiona o se elimina
(la 1, la 17 y la 32).

- **Un fichero por papel** dentro de `k-test-e2e`: especificación,
  observador, corrector, generador, analizador, skills de acción y
  preparación. Cada subagente lee solo las suyas.
- **Renumeradas** en cada fichero, y se citan por nombre («el fixture de
  errores», «ver fallar el test»), nunca por número.
- **Las reglas decididas en este diseño** se fusionan con las del curso:
  - **Los tests se pueden repetir**: todo código o nombre que cree un test
    lleva un timestamp.
  - **Solo se comprueban los datos propios**: nunca recuentos, contadores ni
    listados globales, que otro test puede cambiar a la vez. En la prueba de
    concepto, el observador razonó mal sobre los datos compartidos y el
    generador lo siguió al pie de la letra. Sustituye a «comprobar los efectos
    secundarios (contadores...)» del curso.
  - **Se limpia siempre lo creado**: ningún test de la prueba de concepto lo
    hizo sin que se le pidiera.
  - **Dos fallos seguidos** → reiniciar la app (§7).
- **Todo por la interfaz**: se elimina la regla del curso que permitía
  preparar datos por API, porque los tests empiezan desde el principio de la
  app y el observador no puede observar una preparación por API. Por eso el
  login es un paso más y «Initial state» solo enumera lo que la app ya trae.

## Decisiones

Todas las ha dicho o confirmado el usuario en esta sesión.

- **El skill de conocimiento se llama `k-test-e2e`** y contiene todo el
  conocimiento; los skills de acción solo ejecutan.
- **Los skills son globales** (`skills/global/`).
- **Cuatro skills de acción**: `do-test-e2e-depurar`, `do-test-e2e-crear` y
  `do-test-e2e-reparar` (un test cada uno) y `do-test-e2e-reparar-todos`
  (orquestador). Reparar uno y reparar todos son skills distintos porque no se
  parecen: uno repara un test y el otro crea y aplica un plan.
- **Depurar es un skill**, no una tarea suelta: así separa quien observa la app
  de quien arregla el código.
- **Un check por test** al depurar y al crear; **primero se depuran todos y
  después se crean todos**; el plan de tareas va **por fases**.
- **Un test que no se consigue depurar, crear o reparar para el plan** (❌).
- **Se usa `playwright-cli` y no el servidor MCP `playwright-test` ni sus
  agentes**, y el kit deja de instalarlos (borra los agentes y su
  `.instalar.py`, y quita el servidor de `~/.claude.json`). Hay dos motivos:
  - Con `--debug=cli` el seed lo lanza el agente, con `TEST_E2E_BASE_URL` y
    desde la carpeta del config. El servidor, en cambio, se arranca al abrir
    la sesión, sin la URL y buscando el config y `@playwright/test` en la raíz.
  - Los papeles son subagentes `general-purpose`, que cargan `k-test-e2e`,
    mientras que los agentes de Microsoft no se pueden editar ni cargar
    skills.

  Además, no hace falta abrir una sesión nueva después de preparar el
  proyecto. Candidata a ADR (`agents_wiki/test-e2e/ADR.md`).
- **Papeles**: depurar usa el **observador** (y el corrector); crear, solo el
  **generador**; reparar, el **analizador** y, según el caso, el generador o
  el corrector. **El apartado «Heal» de `playwright-cli` no se usa**: el
  `.plan.md` es la fuente y el `.spec.ts` siempre sale del generador, y así no
  hay riesgo de que tape un error con un `fixme`.
- **Reparar un test desfasado actualiza su `.plan.md`** y regenera el
  `.spec.ts`; no se parchea el `.spec.ts`.
- **`do-test-e2e-reparar-todos` escribe un `tareas.md` y lo aplica con
  `/do-plan-aplicar`**, para que todo funcione como hasta ahora (progreso,
  estado, tiempos). Candidata a ADR (`agents_wiki/test-e2e/ADR.md`).
- **Los tests del plan van en un único fichero `<plan>.test-e2e.md`**, en el
  anexo del plan (`spec/spec.test-e2e.md`), y no uno por test. Va en el anexo
  y no junto al plan porque `planes.py` tomaría por un plan cualquier `.md` de
  la raíz.
- **Numeración**: empieza en cada plan; en el proyecto, única por carpeta.
- **Formato del test**: sin YAML, sin precondiciones, secciones y
  Given/When/Then/And en inglés, tabla de usuarios solo si hay login.
- **No hay tests manuales.**
- **Nombres de los ficheros del proyecto**: `test-NNN-<slug>.plan.md` (lo
  escribe el observador) y `test-NNN-<slug>.spec.ts`, juntos, donde la
  arquitectura de la app diga. Se queda `.plan.md` y no `.spec.md`, porque en
  el kit `spec` ya es la especificación y `.spec.md`/`.spec.ts` se confunden.
- **El `.plan.md` se commitea**: es parte normal del desarrollo y queda
  constancia.
- **La carpeta de los tests la decide quien escribe el plan de tareas**; la
  primera vez la elige él y queda en la wiki.
- **Preparar un proyecto sin e2e lo hace el agente que aplica el plan**
  (`@playwright/test`, navegador, `playwright.config.ts` donde considere,
  `seed.spec.ts`, `.gitignore`), no el instalador del kit.
- **Scripts en bash**: `test-e2e-check-install.sh` y `test-e2e-run.sh`, en
  `test-e2e/` en la raíz del kit, **instalados siempre** en `~/.local/bin`.
  Candidata a ADR (`agents_wiki/test-e2e/ADR.md`): son órdenes que se lanzan
  sin skill, como las de `github/` y `git-manager/`.
- **`test-e2e-run.sh`**: argumentos con nombre; `--url` obligatorio; `--all`
  o `--test`, uno y solo uno; `--config` opcional, buscado en la raíz, después
  con `git ls-files` y, si no, falla.
- **Los scripts no arrancan la app**: reciben su URL; la app la levanta la
  persona o el agente.
- **La URL llega a Playwright con la variable `TEST_E2E_BASE_URL`**, fija, que
  lee el `playwright.config.ts`.
- **`check-install`** comprueba `playwright-cli` y su skill y, en el proyecto,
  `@playwright/test` (en una versión con `--debug=cli`), el navegador, el
  config (y que lea `TEST_E2E_BASE_URL`) y el `seed.spec.ts`. No comprueba el
  servidor MCP ni los agentes de Playwright.
- **Límites**: 5 vueltas al depurar y 3 intentos al crear.
- **Dos fallos seguidos**: solo dentro de una misma ejecución de un skill (un
  solo test); se reinicia la app una vez y el reinicio no gasta intento.
- **Datos repetibles**: los nombres y códigos que crea un test llevan
  timestamp.
- **Las reglas son del kit, no las del curso**: rehechas y repartidas por
  papel según [`diseno/reglas-por-papel.md`](diseno/reglas-por-papel.md), en
  un fichero por papel dentro de `k-test-e2e`, renumeradas y citadas por
  nombre. `diseno/reglas.md` queda como fuente histórica.
- **Se elimina preparar datos por API**: todo por la interfaz.
- **El login es un paso por la interfaz**, escrito como acción con su
  resultado.
- **«Initial state» solo enumera lo que la app ya trae al arrancar**; lo demás
  lo crea el test.
- **Cada When/And de acción va seguido de su Then.**
- **El anexo de tests tiene una sección «Not covered»** con lo que no se
  prueba y por qué; sustituye al informe final del curso.
- **Un elemento sin nombre accesible estable es una discrepancia** que anota
  el observador y arregla el corrector con un `aria-label` (o un
  `data-testid`).
- **El `playwright.config.ts` lleva `retries: 0`.**
- **Donde `test-generation.md` de `playwright-cli` choca con `k-test-e2e`,
  manda `k-test-e2e`**: sin `test.fixme`, sin preguntar a la persona, con
  `test.step` y con el fixture de errores.
- **Arrancar la app**: si ya responde en la URL, se usa; si no, se arranca
  como diga la wiki; si la wiki no lo dice, ❌. La fase «preparar» lo
  averigua y lo deja en la wiki.
- **La URL de los checks sale de la wiki**, junto a cómo se arranca la app.
- **El corrector deja la app en marcha con el código nuevo**: recompila y
  reinicia como diga la wiki (salvo recarga en caliente) y espera a que
  responda; si no puede, ❌.
- **Las fases de e2e van al final del mismo plan de tareas** que implementa
  la funcionalidad.
- **`reparar` no toca la especificación** ni deja nota en el `.plan.md`: el
  anexo queda como historia y desde entonces vale el `.plan.md`.
- **Primer proyecto de prueba**: `prueba2`
  (`/home/logongas/Documentos/ensenyament/proyecto/prueba2`); después, uno
  real.
- **Al depurar, el observador se limita al test**: solo sus pasos, sin
  escenarios nuevos, anotando lo que la app hace de verdad.
- **El `.plan.md` tiene el formato de la referencia de `playwright-cli`**, con
  un grupo y un escenario: su `**Seed:**`, el `**File:**` del `.spec.ts` de
  destino y, en «Application Overview», el anexo y el `Test NNN` de los que
  sale.
- **`test-e2e-run.sh` convierte la ruta de `--test`** en relativa a la
  carpeta del config, **lista al acabar los `.spec.ts` que fallan** (es lo que
  usa `do-test-e2e-reparar-todos`) y sale con 0 solo si todo pasa.
- **La preparación crea el fixture de errores** en `fixtures.ts` (falla
  con un `console.error` o un 5xx no esperado), que usan todos los
  `.spec.ts`, con la opción `erroresEsperados` para los errores provocados a
  propósito.
- **La decisión de usar `playwright-cli` está validada** por la prueba de
  concepto ([`diseno/poc-playwright-cli.md`](diseno/poc-playwright-cli.md)).
- **`k-test-e2e` explica el mecanismo de `playwright-cli` que funciona**:
  - lanzar el seed con un log propio y esperar al `tw-XXXX`;
  - `-s=tw-XXXX` en todas las órdenes;
  - arrancar con `pause-at` y `step-over`, no con `resume`;
  - repetir `snapshot` después de recargar;
  - revisar el código generado;
  - parar con `resume` y comprobar los PID; nunca `close`.
- **`@playwright/test` 1.59.0 o posterior**, que lo comprueba
  `check-install`.
- **Cada ejecución de Playwright con su propio `--output`**, en
  `test-e2e-run.sh` y en los seeds, para que puedan convivir varias.
- **`--test` admite también una carpeta.**
- **`crear` comprueba que el test sabe fallar**, cambiando la
  última aserción por la contraria, **y lo ejecuta junto a los de su
  carpeta**. Un fallo en cualquiera de las dos cosas cuenta como intento.
- **Reglas añadidas**: solo se comprueban los datos propios (nada de
  recuentos globales), y siempre se limpia lo creado.

## Dudas pendientes

Nada.

### Discrepancias con los planes anteriores

Con [`lluvia-de-ideas.md`](lluvia-de-ideas.md):

- **Dos skills de acción → cuatro**: depurar pasa a ser skill y reparar se
  parte en `reparar` y `reparar-todos`.
- **Un fichero por test `t-NNN-<slug>.desc.md` en `spec/e2e/` → un solo
  `spec/spec.test-e2e.md`**; en el proyecto no van las descripciones sino los
  `.plan.md` del observador.
- **Un script Python `e2e.py` con subórdenes → dos scripts bash** instalados
  globalmente.
- **Paso «llevar las descripciones» → desaparece**: el `.plan.md` lo escribe el
  observador al depurar.
- **La planificación de Playwright, descartada allí como fuente de las
  descripciones**, se usa aquí para **observar** la app al depurar; la fuente
  sigue siendo la especificación, así que no choca con lo descartado.
- **Generador, runner, verificador y sanador en crear → solo el generador** y
  el runner.
- **Las piezas de Playwright que ya instalaba el kit → solo `playwright-cli`**:
  el servidor MCP `playwright-test` y sus agentes se dejan de instalar.
- **Campo `manual` y estado `[-]` → no hay tests manuales.**
- **Contrato de la app (opciones A, B, C) → ninguno**: los scripts reciben la
  URL y no arrancan nada.
- **Las 32 reglas del curso tal cual → reglas propias del kit**, rehechas y
  repartidas por papel (`diseno/reglas-por-papel.md`); se eliminan tres.

## Descartado

- **El servidor MCP `playwright-test` y los agentes `playwright-test-planner`,
  `-generator` y `-healer`**: el servidor arranca al abrir la sesión, sin
  `TEST_E2E_BASE_URL` y buscando el config y `@playwright/test` en la raíz. Un
  `.mcp.json` en cada proyecto con `--config` arreglaría lo segundo, pero no
  lo primero. Además, los agentes no se pueden editar ni cargar skills, y
  obligaban a abrir una sesión nueva después de preparar el proyecto.
- **Sanar** (el `playwright-test-healer` o el apartado «Heal» de
  `playwright-cli`): arregla solo el `.spec.ts`, dejaría el `.plan.md`
  desfasado y puede marcar el test como `skip` o `fixme` y tapar un error.
- **Sanar el test en `crear`**: la app ya está depurada; si falla, se vuelve a
  generar.
- **Un verificador adversario en `crear`**: basta con el generador y el runner.
- **Que el observador sea la fuente de lo que la app debe hacer**: la fuente es
  la especificación; el observador solo observa.
- **Un fichero de descripción por test en el anexo** y **una carpeta `e2e/` en
  el anexo**: un solo fichero es más fácil de revisar.
- **`spec.test-e2e.md` en la raíz de la carpeta del proyecto, junto al plan**:
  `planes.py` lo tomaría por un plan y lo propondría como último.
- **Cambiar `planes.py`** para que ignore `*.test-e2e.md`: sería tocar
  `/do-plan`.
- **`.spec.md` como nombre del fichero del observador**: se confunde con
  `.spec.ts` y con la especificación.
- **Un script que copie las descripciones al proyecto** (`llevar`): el destino
  depende de cada proyecto; como script sería un `cp`.
- **Una sola orden con subórdenes (`e2e.py check`...)** y **un parámetro
  `--check`**: son dos scripts con su nombre.
- **`test-e2e-run.sh` con argumentos posicionales** (`<url> [config]`): todos
  van con nombre.
- **Buscar el config solo con `git ls-files`**: no ve un fichero recién creado
  sin `--others` y el proyecto podría no ser de git; primero va la raíz.
- **Que los scripts arranquen la app** (`webServer`, contrato del proyecto):
  no es su responsabilidad, y la URL permite varias apps a la vez.
- **`BASE_URL` como variable**: es tan genérica que la app puede usarla para
  otra cosa.
- **Que el instalador del kit añada `@playwright/test` al proyecto**: tocaría
  el `package.json` de cada proyecto; el instalador solo pone enlaces y el
  config.
- **Que `reparar` lleve su propia lista de checks** (fuera de un plan): mejor
  un plan normal, que ya da progreso y estado.
- **Un solo skill de reparar con dos modos**: hacen cosas distintas, van en dos
  skills.
- **Tests manuales** (`manual: <motivo>`): todo test lo hace un agente.
- **Cabecera YAML y sección de precondiciones en el test**: el número y el
  nombre van en el título, y todos empiezan desde el principio de la app.
- **Usar las 32 reglas del curso tal cual**: suponen que un mismo agente
  describe, recorre y escribe el test; aquí son papeles distintos.
- **Un solo fichero de reglas con el papel en cada una**: cada subagente
  leería reglas que no le tocan.
- **Conservar la numeración del curso**: ya no son esas reglas, y tendría
  huecos.
- **Preparar datos por API en un `beforeEach`** (regla 17 del curso): el
  observador no puede observarlo y rompe «desde el principio de la app».
- **El informe final** (regla 32 del curso): lo sustituyen «Not covered» del
  anexo y las trampas del `.plan.md` y del `.spec.ts`.
- **«Recorrer la app antes de describir» como regla** (regla 1 del curso): es
  el papel del observador; quien escribe la especificación no puede.
- **Que el login sea un estado de partida (`storageState`)**: tests más
  rápidos, pero otro mecanismo y rompe «desde el principio de la app».
- **❌ directo si la wiki no dice cómo arrancar la app, aunque ya responda en
  la URL**: obliga a la wiki cuando la persona ya la ha levantado.
- **«Dos fallos seguidos» de cualquier test, entre checks**: no puede pasar,
  porque cada check es un subagente nuevo y el primer ❌ para el plan.
- **Que la URL la diga la persona o la busque cada skill**: la wiki ya dice
  cómo se arranca la app y es donde se busca.
- **Dar por hecho que la app tiene recarga en caliente** después de corregir:
  falla en los backends que no la tienen.
- **Un plan de tareas aparte para e2e**: dos planes y dos hojas por
  especificación.
- **Que `reparar` actualice la especificación**: tocaría el anexo de un plan
  ya aplicado.
- **Lo ya descartado en la lluvia de ideas** sigue descartado.

## Fuera de alcance

- Las tareas para construir todo esto: van en el siguiente plan.
- La Software Factory (fases de verificación, red de seguridad con e2e).
- Los demás tipos de test (ArchUnit, mutación, CRAP, CPD, seguridad, UX...).
- Pasar `secretaria-virtual` a usar los skills del kit.
