---
description: Cómo se hacen los tests e2e con el kit - k-test-e2e con todo el conocimiento, los tests en un anexo de la especificación, un plan de tareas que depura la app y crea los .spec.ts test a test, cuatro skills de acción que usan playwright-cli (sin el servidor MCP ni los agentes de Playwright), y el justfile del proyecto (explicado en k-just) para arrancar la app, saber su URL y pasar la suite; sin scripts propios de e2e en el kit.
sources:
  - resource: lluvia-de-ideas.md
  - resource: use-just.md
---

# Tests e2e en el agent-kit: diseño

Cierra la forma de hacer tests e2e de regresión con el kit: qué lleva cada
tipo de plan, qué piezas hay (un skill de conocimiento y cuatro skills de
acción, más el `justfile` de cada proyecto), cómo encajan con las piezas de
Playwright y dónde se guarda cada fichero. Las tareas para construirlo irán en
otro plan.

El flujo, en diagramas: cómo funciona por dentro en
[`diseno/flujo-test-e2e.html`](diseno/flujo-test-e2e.html), y cómo lo usa el
programador en [`diseno/uso-test-e2e.html`](diseno/uso-test-e2e.html).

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

  Como el seed lo lanza el agente, le pasa la URL de la app y se ejecuta
  desde la carpeta del config. Con el servidor MCP, en cambio, el seed se
  ejecuta dentro del servidor, que Claude Code arranca al abrir la sesión: no
  tiene la URL y busca el config y `@playwright/test` en la raíz, porque se
  lanza sin `--config`.
- **Probado con una prueba de concepto**, en
  [`diseno/poc-playwright-cli.md`](diseno/poc-playwright-cli.md). Se hizo con
  la app `prueba-bucle-ralph` y 3 tests, cada uno con un observador y un
  generador en subagentes. Los 3 `.spec.ts` pasaron a la primera, con buena
  calidad y sin procesos huérfanos. Pero el mecanismo de la referencia **no
  funciona tal como está escrito** (`resume`, `-s`, cómo parar), y aparecieron
  fallos del diseño (la carpeta `test-results/` compartida, tests que se pisan
  los datos, errores esperados). Las dos cosas están recogidas en §5, §6, §8 y
  §9. `--debug=cli` existe desde Playwright **1.59.0**.
- **El `justfile` es el contrato de cada proyecto**
  ([`use-just.md`](use-just.md), plantilla en [`use-just/`](use-just/)): con
  él se compila, se arranca, se para, se sabe la URL y se pasan los tests,
  igual en la máquina de la persona, en agent-sandbox y en la Software
  Factory. Lo explica el skill global `k-just`. Antes, cómo se arrancaba la
  app y en qué URL quedaba lo tenía que decir la wiki.
- **`secretaria-virtual`** tiene las tres piezas de Playwright (el skill, los
  tres agentes con su `.mcp.json` y `@playwright/test` en `package.json`), un
  `justfile` y un `src/test/e2e/seed.spec.ts`, que se ejecuta antes de explorar
  o de generar para dejar la página en su punto de partida:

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
  variable de entorno que lee `playwright.config.ts`. Qué variable es cosa de
  cada proyecto (la ponen su `scripts/test-online-slow.sh` y quien lanza el
  seed).
- **Las 32 reglas del curso** (`cursos:sdd:14-test-e2e`, sección 6) son una
  lista encontrada en internet que supone que un mismo agente describe, recorre
  y escribe el test, así que no encajan tal cual: se han rehecho y repartido
  por papel en [`diseno/reglas-por-papel.md`](diseno/reglas-por-papel.md) (ver
  §9).
- **Primer proyecto de prueba**: `/home/logongas/Documentos/ensenyament/proyecto/prueba2`,
  un CRUD de comunidades autónomas con back en Java (Maven) y front en
  Angular, con wiki (`agents_wiki/comun/arrancar.md` dice cómo se arranca) y
  sin tests e2e ni `justfile`.

## Diseño

### 1. Las piezas

| Pieza | Tipo | Dónde | Qué hace |
|---|---|---|---|
| `k-test-e2e` | Skill de conocimiento, global | `skills/global/k-test-e2e/` | **Todo el conocimiento de e2e**: qué pone cada tipo de plan, formato de los tests, dónde va cada fichero, cómo se prepara un proyecto, las reglas para escribir tests, cómo se usa `playwright-cli` y los skills de acción. Se carga por su descripción cuando hay que hacer tests e2e, así `/do-plan` sabe qué escribir sin cambiar |
| `k-just` | Skill de conocimiento, global | `skills/global/k-just/` | El contrato del `justfile` (ver [`use-just.md`](use-just.md)): sus recetas, la salida de `info` y cuándo puede un agente cambiar el `justfile` y `scripts/` y cuándo no. No es solo de e2e |
| `do-test-e2e-depurar` | Skill de acción, global | `skills/global/` | Depura la app para **un** test: arregla el código |
| `do-test-e2e-crear` | Skill de acción, global | `skills/global/` | Crea el `.spec.ts` de **un** test |
| `do-test-e2e-reparar` | Skill de acción, global | `skills/global/` | Repara **un** test que falla: decide test o código |
| `do-test-e2e-reparar-todos` | Skill de acción, global | `skills/global/` | Orquestador: ejecuta la suite, escribe un plan con un check por test que falla y lo aplica |
| `justfile` | Del proyecto | La raíz del proyecto | `build`, `start`, `stop`, `info` (URL y si está levantada) y `test-online-slow` (la suite e2e) |

**El kit no tiene scripts propios de e2e.** La suite se pasa con
`just test-online-slow`, la app se arranca con `just start` y su URL sale de
`just info`; lo demás (dónde está el config, cómo se ejecuta un test suelto, si
el proyecto tiene lo que necesita) lo deduce el agente leyendo el código,
guiado por `k-test-e2e`.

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

Los skills de acción solo ejecutan; lo que hay que saber está en `k-test-e2e`
y en `k-just`. `depurar`, `crear` y `reparar` trabajan siempre sobre un solo
test. Normalmente los lanza un check de un plan, pero la persona también puede
lanzarlos a mano, con sus argumentos, para hacer los pasos sin plan (ver
[`diseno/uso-test-e2e.html`](diseno/uso-test-e2e.html), apartado 6).
`reparar-todos` lo lanza siempre la persona. Preparar un proyecto no es un
skill: a mano se le pide al agente, que sigue `k-test-e2e` y `k-just`.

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
- [ ] Preparar el proyecto para tests e2e, en <carpeta de los e2e> (ver §6)
- [ ] Actualizar la wiki (carpeta de los tests y config)

Fase: depurar la app
- [ ] Depurar Test 001 de spec/spec.test-e2e.md → <carpeta>/test-001-alta.plan.md
- [ ] Depurar Test 002 ...
- [ ] ...
- [ ] Comprobar: just build, just test-offline-fast y, levantando la app si hace falta (§7), just test-online-slow
- [ ] Actualizar la wiki

Fase: crear los tests
- [ ] Crear <carpeta>/test-001-alta.spec.ts
- [ ] Crear <carpeta>/test-002-....spec.ts
- [ ] ...
- [ ] Suite: levantar la app si hace falta (§7) y just test-online-slow
- [ ] Actualizar la wiki
```

- **Un check por test** al depurar y otro al crear: cada uno lanza el skill
  sobre ese test y `/do-plan-aplicar` lo marca, así el progreso se ve en el
  plan y en agent-progress.
- **La fase de depurar acaba comprobando** que lo corregido no ha roto nada:
  `just build`, `just test-offline-fast` y la suite e2e que ya había, con
  `just test-online-slow`. Si `test-offline-fast` no está implementada (falla
  con el mensaje «no está implementado»), se salta. Si falla `build` o
  fallan los tests de `test-offline-fast`, ❌ y el plan se para, como
  cualquier check.
- **Los checks que pasan la suite levantan antes la app si hace falta** (§7),
  porque `test-online-slow` nunca la arranca: así el plan se puede retomar en
  ese check con la app parada.
- **Los checks no llevan la URL**: cada skill la pide a `just info` (§7). Así
  el mismo plan vale en otra máquina, en otro worktree o con otro `.env`.
- **`<carpeta>` la decide quien escribe el plan de tareas**, y va escrita en
  los checks. La primera vez que el proyecto tiene e2e, la elige él, donde la
  arquitectura de la app diga que van los tests e2e; las siguientes, la que
  diga la wiki del proyecto (que se actualiza como siempre, en la última
  tarea). Los tests se organizan en subcarpetas (una nueva para el plan o una
  que ya exista y trate de lo mismo), nunca todos juntos. El check de
  preparar lleva la carpeta de los e2e (la que contiene esas subcarpetas),
  donde van `seed.spec.ts` y `fixtures.ts`.
- **El número en el proyecto es único por carpeta**: si la carpeta ya tiene un
  `test-001-*`, el plan de tareas asigna los siguientes libres, y cada check
  de depurar dice qué `Test NNN` del anexo va a qué `test-MMM-<slug>`.
- **Si un test no se consigue depurar o crear, ❌ y el plan se para**, como
  cualquier check de `/do-plan-aplicar`. La persona lee el motivo, lo arregla
  (el código, o el test del anexo si estaba mal pedido), vuelve a dejar ese
  check como `- [ ]` y vuelve a aplicar el plan, que sigue donde se quedó.
  Con un check en ❌, `/do-plan-aplicar` no hace nada.
- **El estado de cada test se lee en el plan y lo confirman los ficheros**,
  con las marcas de `/do-plan-aplicar` (`[ ]`, `[✅]` y `[❌]`), sin ninguna
  nueva:

  | Check | `[✅]` | `[❌]` |
  |---|---|---|
  | Depurar | Existe su `.plan.md` | No hay `.plan.md` |
  | Crear | Existe su `.spec.ts`, verde y verificado | No hay `.spec.ts` |
  | Reparar | Reparado, o ya pasaba | No reparado |

  Solo se deja lo que ha salido bien: si `depurar` acaba mal, borra el
  `.plan.md`, y si `crear` acaba mal, borra el `.spec.ts`. Así ningún test a
  medias rompe la suite y los ficheros nunca contradicen al plan. Lo que el
  corrector haya cambiado en el código no se deshace: la persona lo ve en el
  diff.
- **Si un check de la suite falla por un test anterior** (la funcionalidad
  nueva lo ha dejado desfasado o ha roto algo), también ❌. La persona lanza
  `/do-test-e2e-reparar-todos`, revisa qué se ha dado por desfasado, vuelve a
  dejar ese check como `- [ ]` y vuelve a aplicar el plan, que lo repite.

#### Sin plan

La persona puede hacer lo mismo a mano: escribe un `.test-e2e.md` (con el
formato de §3, donde quiera: no tiene por qué ser el anexo de un plan), pide
preparar el proyecto si hace falta y lanza ella `do-test-e2e-depurar` y
`do-test-e2e-crear` test a test, en ese orden, eligiendo la carpeta y el
número de cada `.plan.md`. Sin plan no hay progreso en agent-progress ni se
retoma donde se quedó.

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
| `justfile` y `scripts/` (`start`, `stop`, `build`, `info` y `test-online-slow` implementadas) | La raíz del proyecto | El agente, al preparar, si faltan (§6) | Sí |
| Dónde están los tests y el config | La wiki del proyecto | La tarea de actualizar la wiki | Sí |
| `test-results/`, `playwright-report/`, `.playwright-cli/`, `.run/`... | `.gitignore` | El agente, la primera vez | No |

El `.plan.md` y el `.spec.ts` van siempre juntos, con el mismo nombre base:
cada `.spec.ts` sale de su `.plan.md`. Si más adelante `reparar` arregla el
`.spec.ts`, el `.plan.md` no se actualiza: cuenta cómo era el test al crearlo.

El `.plan.md` tiene el formato del apartado «Write the spec file» de la
referencia `test-generation.md` de `playwright-cli` (no uno propio), con **un
grupo y un escenario**:

- `**Seed:**` del grupo: el `seed.spec.ts`.
- `**File:**` del escenario: la ruta del `.spec.ts` (`test-NNN-<slug>.spec.ts`,
  junto al `.plan.md`). Así el generador sabe dónde escribirlo sin elegir el
  nombre.
- «Application Overview»: de dónde sale el test (la ruta del anexo y su
  `Test NNN`), para poder ir del test del proyecto al de la especificación.

### 5. El `justfile` del proyecto

Los e2e usan solo estas recetas del contrato de [`use-just.md`](use-just.md),
que explica `k-just`:

| Receta | Para qué la usan los e2e |
|---|---|
| `just info` | La URL de la app (`services.front.url`) y si está levantada (`running`). Es la fuente de la verdad |
| `just start` | Arrancar la app si no lo está; vuelve cuando responde y la deja desacoplada |
| `just stop` y `just build` | Reiniciar la app con el código nuevo, después de que el corrector lo cambie |
| `just test-online-slow` | La suite e2e entera: los checks de comprobar del plan, `reparar-todos`, la persona, la CI y la red de la Software Factory |

- **`test-online-slow` no recibe argumentos**, como todas las recetas del
  contrato: siempre la suite entera. Su script sabe la URL (la misma de
  `info`), lanza `npx playwright test` desde la carpeta del config con su
  propio `--output` y `PLAYWRIGHT_HTML_OPEN=never`, y sale con 0 solo si todo
  pasa. Nunca arranca la app.
- **Un test suelto o una carpeta los ejecuta el agente directamente** con
  `npx playwright test <ruta>`, desde la carpeta del config, con la URL de
  `just info` en la variable que lea el config y con su propio
  `--output=<carpeta temporal nueva>`. En la prueba de concepto, dos
  `playwright test` en la misma carpeta se pisaban `test-results/`: el segundo
  la vaciaba y mataba al primero. Cómo hacerlo lo dice `k-test-e2e`; dónde
  está el config y qué variable lee lo deduce el agente del código.
- **No hay recetas propias de e2e** en el contrato: lo que necesitan los
  skills de e2e (la sesión de `playwright-cli`, ejecutar un test suelto) es
  trabajo de agente, no de un script del proyecto.
- **El agente solo cambia el `justfile` y `scripts/` cuando una tarea se lo
  pide expresamente**, como «Preparar el proyecto para tests e2e»; nunca para
  que pase un test. Lo dice `k-just`.

### 6. Preparar un proyecto que no tiene e2e

Lo hace el agente que aplica el plan, la primera vez (o, sin plan, el agente
al que la persona se lo pide), siguiendo `k-test-e2e` y `k-just`:

- Si el proyecto no tiene `justfile`, lo crea desde la plantilla de
  [`use-just/`](use-just/); y deja implementadas `build`, `start`, `stop`,
  `info` y `test-online-slow` (las demás pueden seguir con `sin_implementar`).
- Añade `@playwright/test` (1.59.0 o posterior, la primera versión con
  `npx playwright test --debug=cli`) al proyecto como dependencia de
  desarrollo e instala el navegador.
- Crea el `playwright.config.ts` donde considere que es su sitio, con `baseURL`
  leído de una variable de entorno, `retries: 0` (un reintento esconde un
  fallo) y `workers: 1`: los tests se ejecutan en secuencia, como en
  `secretaria-virtual`, porque comparten una sola app y sus datos.
- Crea el `seed.spec.ts`: basta con ir al principio de la app
  (`page.goto('/')` y comprobar que ha cargado, por ejemplo con su
  encabezado).
- Crea `fixtures.ts`, con el fixture de errores, que hace fallar un test si
  hay un `console.error` o una respuesta 5xx que no se espera. Todos los
  `.spec.ts` importan `test` y `expect` de ahí. El fixture tiene una opción
  `erroresEsperados: RegExp[]`, que se usa con `test.use`, para los errores
  que el test provoca a propósito. Por ejemplo, un 400 de validación escribe
  «Failed to load resource… 400» en la consola.
- Añade al `.gitignore` lo que no se commitea.
- Lo comprueba: `just start`, `just info` (con `running`) y
  `just test-online-slow` con el seed, que pasa.

No hay un script que compruebe la instalación: lo que falte lo ve el agente
al leer el proyecto y al ejecutar.

Como no hay servidor MCP que arrancar, después de preparar no hace falta abrir
una sesión nueva: las fases siguen seguidas.

### 7. La app

- **`just info` dice la URL y si la app está levantada.**
- **Antes de usarla**, el skill mira `just info`: si todos los servicios
  que lista (solo los que el proyecto tiene) tienen `running` verdadero (la
  levantó la persona a mano u otro check), la usa; si no, lanza `just start`.
  Si `start` falla (también si está `sin_implementar`), acaba mal (❌), sin
  intentar arrancarla de otra forma.
- **Después de cambiar el código**, el corrector lanza `just stop`,
  `just build` y `just start` (`start` vuelve cuando la app responde). Si
  alguna falla, acaba mal (❌).
- **Dos fallos seguidos**: si dentro de una misma ejecución de `crear` o
  `reparar` fallan dos ejecuciones seguidas del test, se reinicia la app una
  vez (`just stop` y `just start`) y se sigue. El reinicio no cuenta como
  intento. En `depurar` no se aplica: no ejecuta tests y el corrector ya
  reinicia la app en cada vuelta. Entre checks tampoco: cada check es un
  subagente nuevo y el primer ❌ ya para el plan.

### 8. Los skills de acción

En cada uno, el orquestador es el skill y cada papel es un subagente
`general-purpose`. Todos cargan `k-test-e2e` y `playwright-cli`. Hay cinco
papeles:

- El **observador** recorre la app siguiendo un test y escribe el `.plan.md`.
  Lo hace como el apartado «Planning» de `test-generation.md`.
- El **generador** escribe el `.spec.ts` a partir del `.plan.md`, como el
  apartado «Generate».
- El **corrector** arregla el código de la app y la deja en marcha con el
  código nuevo (§7).
- El **analizador** decide si un fallo es del test o de la app.
- El **verificador** juzga el trabajo del generador, sin tocarlo: al crear,
  que el `.spec.ts` es fiel a su `.plan.md`; al reparar, que el arreglo no
  lo debilita. Que el test pase no le prueba nada.

Cada papel sigue sus reglas (§9), que están en su propio fichero dentro de
`k-test-e2e`.

El apartado «Heal» de `test-generation.md` no se usa.

El observador y el generador manejan el navegador con el seed lanzado con
`--debug=cli`. El analizador lanza igual el `.spec.ts` que falla, y lo para
con `pause-at` en la línea que falla.

#### Cómo se usa `playwright-cli` (lo dice `k-test-e2e`)

El mecanismo de `test-generation.md` no funciona tal como está escrito; este
es el que funcionó en la prueba de concepto. Lo hace el propio subagente, no
una receta de `just`:

1. **Lanzar el seed** desde la carpeta del config, en segundo plano y con la
   salida en un log propio, con la URL de `just info` en la variable que lea
   el config:
   `<VARIABLE>=<url> PLAYWRIGHT_HTML_OPEN=never npx playwright test <seed> --debug=cli --output=<carpeta temporal propia> > <log> 2>&1 &`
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
6. **Acabar la sesión con `-s=tw-XXXX resume`**: el test del seed termina y el
   proceso sale solo, con su navegador. No tiene nada que ver con parar la
   app.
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

Recibe el fichero de los tests (`spec/spec.test-e2e.md`), el `Test NNN` y la
ruta del `.plan.md` de destino. La app, con `just info` y `just start` (§7).

1. Lanza el **observador** con ese test y el `seed.spec.ts`: recorre la app
   siguiendo solo los pasos de ese test, sin escenarios nuevos, y escribe en el
   `.plan.md` lo que la app **hace** en cada paso, aunque no sea lo esperado,
   y los `console.error` y las respuestas 5xx que vea.
2. Compara el `.plan.md` con lo que el test dice que la app **debe** hacer.
3. Si no coincide (también si un elemento que el test necesita no tiene un
   nombre accesible estable, o si hay un `console.error` o un 5xx que el test
   no provoca a propósito: el fixture de errores haría fallar el `.spec.ts`,
   y `crear` no puede arreglar la app), un subagente **corrector** arregla el
   código de la app, la reinicia (§7) y se vuelve al paso 1.
4. Como máximo **5 vueltas**; si no lo consigue, acaba mal (❌).
5. Si el corrector ve que el test no se puede cumplir arreglando el código
   (se contradice, o choca con el resto de la especificación), no toca nada
   y el skill acaba mal (❌) ya, sin gastar las vueltas, diciendo qué hay que
   cambiar en el test.

Nunca cambia el test del anexo. El `.plan.md` final, el de la app ya
arreglada, se commitea. Si acaba mal, borra el `.plan.md`: solo existe el de
un test depurado.

#### `do-test-e2e-crear` (un test; escribe el **test**)

Recibe la ruta del `.plan.md`. La app, con `just info` y `just start` (§7).

1. Lanza el **generador** con el `.plan.md` y el `seed.spec.ts`: escribe el
   `.spec.ts` junto al `.plan.md`.
2. Lo ejecuta solo, con `npx playwright test <el .spec.ts>` (§5).
3. **Comprueba que el test sabe fallar** (ver fallar el test):
   - guarda una copia del `.spec.ts`;
   - cambia su última aserción por la contraria (`toBeVisible` por
     `not.toBeVisible`...);
   - lo ejecuta y espera rojo;
   - y lo restaura desde la copia.

   Si sigue en verde, el test no comprueba nada.
4. Lanza el **verificador**, un subagente distinto del generador, que
   comprueba que el `.spec.ts` es fiel a su `.plan.md`: cada paso tiene su
   acción y cada resultado esperado, su `expect`, sin nada relajado. Solo
   dictamina; no toca el test.
5. **Lo ejecuta junto a los demás de su carpeta**
   (`npx playwright test <carpeta>`). Así se ve si deja los datos de forma
   que otro test falla, o al revés: en la prueba de concepto, un test que
   pasaba solo fallaba junto a otro que borraba datos.
6. Si falla cualquiera de los pasos 2 a 5, vuelve a lanzar el generador, con
   el motivo. Como máximo **3 intentos**; si sigue fallando, borra el
   `.spec.ts` y acaba mal (❌).

Nunca toca el código de la app: cuando se crea, la app ya está depurada, así
que si el test falla el problema está en el test, y se vuelve a crear, no se
sana.

#### `do-test-e2e-reparar` (un test que falla; arregla **test o código**)

Recibe el `.spec.ts` que falla. La app, con `just info` y `just start` (§7).

Antes de nada lo ejecuta con `npx playwright test <el .spec.ts>` (§5): si
pasa, acaba bien (✅) sin tocar nada. Pasa en `reparar-todos`, cuando la
reparación de un test anterior ya ha arreglado este.

1. El **analizador** reproduce el fallo lanzando el `.spec.ts` con
   `--debug=cli` y parándolo con `playwright-cli` en la línea que falla, y
   decide, mirando la intención de los cambios en `git log` y
   `git diff`, si ha cambiado la funcionalidad (el test está desfasado) o es
   un error de la app. Como en `secretaria-virtual`:
   - El criterio es la **intención**: el test solo está desfasado si un
     cambio intencionado de la app modificó o eliminó lo que comprueba. Sin
     ese cambio, el fallo es de la app, aunque cambiar el test sea más fácil.
   - **Si no puede decidir, no se toca nada**: acaba mal (❌) diciendo el
     síntoma y lo que hay a favor de cada cosa, y decide la persona.
2. Si es **del test**: el **generador** arregla directamente el `.spec.ts`
   para la nueva funcionalidad, con lo que le dice el analizador y su sesión
   de `playwright-cli`, y con los pasos y los límites de `crear` (3 intentos,
   ver fallar el test y junto a los demás). Si agota los intentos, acaba mal
   (❌) sin borrar el `.spec.ts` ni deshacer nada. Ni el `.plan.md` ni el
   anexo de la especificación (`spec/spec.test-e2e.md`) se tocan, ni se deja
   ninguna nota en ellos: quedan como historia y, desde ese momento, lo que
   vale es el `.spec.ts`. Si el cambio intencionado eliminó la funcionalidad
   que el test comprueba, el test se borra (el `.spec.ts` y su `.plan.md`)
   en vez de arreglarse: lo borra el propio skill, sin lanzar el generador.
3. Si es **del código**: un corrector arregla la app, como en depurar, y se
   vuelve a ejecutar el test; si sigue en rojo, otra vuelta del corrector con
   el fallo nuevo. Como máximo **3 vueltas**.
4. Si se ha arreglado o borrado el test, el **verificador** revisa el diff:
   cada cambio se explica por el cambio intencionado (ninguna aserción se ha
   quitado ni relajado sin ese motivo), no hay `test.skip`, `test.fixme` ni
   `test.fail`, solo cambia ese test y, si se ha borrado, la funcionalidad ya
   no existe. Si lo rechaza, acaba mal (❌). No se deshace nada: el plan se para
   y la persona ve el diff antes de commitear.
5. Al acabar cualquiera de los dos caminos, lo vuelve a ejecutar con
   `npx playwright test <el .spec.ts>`; si sigue en rojo, acaba mal (❌). Si
   el test se ha borrado, no hay nada que ejecutar.

#### `do-test-e2e-reparar-todos` (la suite; orquestador)

1. Levanta la app si hace falta (§7) y ejecuta `just test-online-slow`. De su
   salida (la de Playwright) saca los `.spec.ts` que fallan.
2. Crea un plan nuevo en la carpeta de planes (la ruta la da
   `planes.py nueva`), directamente un `tareas.md` con un check por cada
   `.spec.ts` que falla («Reparar `<fichero>`», que lanza
   `do-test-e2e-reparar`) y uno final con `just test-online-slow`.
3. Lanza `/do-plan-aplicar` sobre ese `tareas.md`.

Así el progreso, los ✅/❌, los tiempos y agent-progress funcionan como en
cualquier plan, y queda constancia de qué se reparó. Un test que no se
consigue reparar para el plan; se retoma dejando su check como `- [ ]` y
volviendo a aplicarlo.

### 9. Las reglas

Las 32 reglas del curso (`cursos:sdd:14-test-e2e`, sección 6) son una
lista encontrada en internet que supone que un mismo agente describe, recorre
y escribe el test. En el kit son papeles distintos, así que **las reglas son
del kit**, rehechas a partir de las del curso y repartidas por papel en
[`diseno/reglas-por-papel.md`](diseno/reglas-por-papel.md): cada una va al
papel que la aplica, y se mantiene, se modifica, se fusiona o se elimina
(la 1, la 17 y la 32).

- **Un fichero por papel** dentro de `k-test-e2e`: especificación,
  observador, corrector, generador, verificador, analizador, skills de
  acción y preparación. Cada subagente lee solo las suyas.
- **Renumeradas** en cada fichero, y se citan por nombre («el fixture de
  errores», «ver fallar el test»), nunca por número.
- **Las reglas decididas en este diseño** se fusionan con las del curso:
  - **Los tests se pueden repetir**: todo código o nombre que cree un test
    lleva un timestamp.
  - **Solo se comprueban los datos propios**: nunca recuentos, contadores ni
    listados globales, que otro test puede cambiar. En la prueba de
    concepto, el observador razonó mal sobre los datos compartidos y el
    generador lo siguió al pie de la letra. Sustituye a «comprobar los efectos
    secundarios (contadores...)» del curso.
  - **Se limpia siempre lo creado**, y solo por la interfaz: el generador
    averigua cómo se borra en su sesión de `playwright-cli`. Si la app no
    deja borrar, no se limpia y se dice en un comentario del `.spec.ts`.
    Ningún test de la prueba de concepto limpió sin que se le pidiera.
  - **Dos fallos seguidos** → reiniciar la app (§7).
- **Todo por la interfaz**: se elimina la regla del curso que permitía
  preparar datos por API, porque los tests empiezan desde el principio de la
  app y el observador no puede observar una preparación por API. Por eso el
  login es un paso más y «Initial state» solo enumera lo que la app ya trae.

## Decisiones

Todas las ha dicho o confirmado el usuario.

- **El skill de conocimiento se llama `k-test-e2e`** y contiene todo el
  conocimiento de e2e; los skills de acción solo ejecutan.
- **Los skills son globales** (`skills/global/`).
- **Cuatro skills de acción**: `do-test-e2e-depurar`, `do-test-e2e-crear` y
  `do-test-e2e-reparar` (un test cada uno) y `do-test-e2e-reparar-todos`
  (orquestador). Reparar uno y reparar todos son skills distintos porque no se
  parecen: uno repara un test y el otro crea y aplica un plan.
- **Depurar es un skill**, no una tarea suelta: así separa quien observa la app
  de quien arregla el código.
- **Un check por test** al depurar y al crear; **primero se depuran todos y
  después se crean todos**; el plan de tareas va **por fases**.
- **Un test que no se consigue depurar, crear o reparar para el plan** (❌),
  con las marcas que ya usa `/do-plan-aplicar`; no hay una marca nueva.
- **Solo se deja lo que ha salido bien**: `depurar` borra el `.plan.md` y
  `crear` borra el `.spec.ts` si acaban mal.
- **Se usa `playwright-cli` y no el servidor MCP `playwright-test` ni sus
  agentes**, y el kit deja de instalarlos (borra los agentes y su
  `.instalar.py`, y quita el servidor de `~/.claude.json`). Hay dos motivos:
  - Con `--debug=cli` el seed lo lanza el agente, con la URL de la app y
    desde la carpeta del config. El servidor, en cambio, se arranca al abrir
    la sesión, sin la URL y buscando el config y `@playwright/test` en la raíz.
  - Los papeles son subagentes `general-purpose`, que cargan `k-test-e2e`,
    mientras que los agentes de Microsoft no se pueden editar ni cargar
    skills.

  Además, no hace falta abrir una sesión nueva después de preparar el
  proyecto. Candidata a ADR (`agents_wiki/test-e2e/ADR.md`).
- **Papeles**: depurar usa el **observador** (y el corrector); crear, el
  **generador** y el **verificador**; reparar, el **analizador** y, según el
  caso, el generador y el verificador, o el corrector. **El apartado «Heal»
  de `playwright-cli` no se usa**: si el fallo es del test o de la app lo
  decide el analizador, y el `.spec.ts` lo escribe o lo arregla siempre el
  generador con sus reglas, y así no hay riesgo de que tape un error con un
  `fixme`.
- **Reparar un test desfasado arregla directamente su `.spec.ts`**; el
  `.plan.md` no se actualiza y queda como historia, igual que el anexo.
- **`do-test-e2e-reparar-todos` escribe un `tareas.md` y lo aplica con
  `/do-plan-aplicar`**, para que todo funcione como hasta ahora (progreso,
  estado, tiempos). Candidata a ADR (`agents_wiki/test-e2e/ADR.md`).
- **Los tests del plan van en un único fichero `<plan>.test-e2e.md`**, en el
  anexo del plan (`spec/spec.test-e2e.md`), y no uno por test. Va en el anexo
  y no junto al plan porque `planes.py` tomaría por un plan cualquier `.md` de
  la raíz.
- **El fichero de los tests es un argumento de los skills**, no de `just`.
- **Numeración**: empieza en cada plan; en el proyecto, única por carpeta.
- **Formato del test**: sin YAML, sin precondiciones, secciones y
  When/Then/And en inglés, tabla de usuarios solo si hay login.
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
  (`justfile` si falta, `@playwright/test`, navegador, `playwright.config.ts`
  donde considere, `seed.spec.ts`, `fixtures.ts`, `.gitignore`), no el
  instalador del kit.
- **El `justfile` del proyecto es la única forma de arrancar, parar y
  compilar la app, saber su URL y pasar la suite**
  ([`use-just.md`](use-just.md)). Sustituye a la wiki para todo eso.
- **`just info` es la fuente de la verdad**: la URL de cada servicio y si está
  levantado (`running`).
- **La suite e2e es `just test-online-slow`**, sin argumentos.
- **El kit no tiene scripts de e2e**: se quitan `test-e2e-check-install.sh` y
  `test-e2e-run.sh`. La suite la pasa `just`, y el resto (dónde está el
  config, qué falta, ejecutar un test suelto) lo hace el agente deduciéndolo
  del código.
- **Un test suelto o una carpeta los ejecuta el agente con
  `npx playwright test`**, desde la carpeta del config, con la URL de
  `just info` y su propio `--output`.
- **No hay recetas de `just` propias de e2e**: ni para ejecutar un test, ni
  para la sesión de `playwright-cli`, ni para crear tests a partir de su
  fichero. Lo que lanza o necesita un agente no va en el `justfile`.
- **`k-just`, skill global de conocimiento**, explica el contrato del
  `justfile` y cuándo puede un agente cambiarlo: solo cuando una tarea se lo
  pide expresamente (como preparar el proyecto), nunca para que pase un test.
  Basta con decírselo: no hace falta impedirlo de otra forma.
- **`just` lo instala el instalador del kit** (`agent-kit-install.sh` y
  `.cmd`), no un `k-just.instalar.py` (ver [`use-just.md`](use-just.md)): en
  Linux con `cargo`, que instala si falta; si la versión de `cargo` no vale,
  avisa. En Windows, el binario de las releases de GitHub.
- **Los checks del plan no llevan URL**: cada skill la pide a `just info`.
- **La variable con la URL que lee el `playwright.config.ts` es cosa de cada
  proyecto**: no hay un nombre fijo del kit.
- **Límites**: 5 vueltas al depurar, 3 intentos al crear y 3 al reparar (del
  generador o del corrector). Agotados, el test queda en ❌, el plan se para y
  lo mira la persona; no se sigue con los demás tests.
- **Dos fallos seguidos**: solo dentro de una misma ejecución de `crear` o
  `reparar` (un solo test); se reinicia la app una vez y el reinicio no gasta
  intento.
- **Datos repetibles**: los nombres y códigos que crea un test llevan
  timestamp.
- **Las reglas son del kit, no las del curso**: rehechas y repartidas por
  papel según [`diseno/reglas-por-papel.md`](diseno/reglas-por-papel.md), en
  un fichero por papel dentro de `k-test-e2e`, renumeradas y citadas por
  nombre. Esas son las reglas definitivas.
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
- **Un `console.error` o un 5xx que el test no provoca es una discrepancia**
  que anota el observador al depurar y arregla el corrector.
- **El `playwright.config.ts` lleva `retries: 0`** y `workers: 1`: los tests
  se ejecutan en secuencia, como en `secretaria-virtual`.
- **Donde `test-generation.md` de `playwright-cli` choca con `k-test-e2e`,
  manda `k-test-e2e`**: sin `test.fixme`, sin preguntar a la persona, con
  `test.step` y con el fixture de errores.
- **Arrancar la app**: si `just info` dice que todos los servicios están
  levantados, se usa; si no, `just start`; si falla, ❌.
- **El corrector deja la app en marcha con el código nuevo**: `just stop`,
  `just build` y `just start`; si alguna falla, ❌.
- **Las fases de e2e van al final del mismo plan de tareas** que implementa
  la funcionalidad.
- **`reparar` no toca la especificación ni el `.plan.md`**, ni deja ninguna
  nota en ellos: quedan como historia y desde entonces vale el `.spec.ts`.
- **`reparar` acaba bien sin hacer nada si el test que recibe ya pasa.**
- **El analizador reproduce el fallo con el `.spec.ts` que falla**, no con el
  seed.
- **Test o app lo decide la intención** del cambio (`git log` y `git diff`);
  sin un cambio intencionado, el fallo es de la app. **Si el analizador no
  puede decidir, no se toca nada** y acaba en ❌ con las dos evidencias.
- **Un test cuya funcionalidad se eliminó a propósito se borra**, con su
  `.plan.md`.
- **Un test que no se puede cumplir con código** para `depurar` con ❌ sin
  gastar las vueltas.
- **Primer proyecto de prueba**: `prueba2`
  (`/home/logongas/Documentos/ensenyament/proyecto/prueba2`); después, uno
  real.
- **Al depurar, el observador se limita al test**: solo sus pasos, sin
  escenarios nuevos, anotando lo que la app hace de verdad.
- **El `.plan.md` tiene el formato de la referencia de `playwright-cli`**, con
  un grupo y un escenario: su `**Seed:**`, el `**File:**` del `.spec.ts` de
  destino y, en «Application Overview», el anexo y el `Test NNN` de los que
  sale.
- **La preparación crea el fixture de errores** en `fixtures.ts` (falla
  con un `console.error` o un 5xx no esperado), que usan todos los
  `.spec.ts`, con la opción `erroresEsperados` para los errores provocados a
  propósito.
- **La decisión de usar `playwright-cli` está validada** por la prueba de
  concepto ([`diseno/poc-playwright-cli.md`](diseno/poc-playwright-cli.md)).
- **`k-test-e2e` explica el mecanismo de `playwright-cli` que funciona**, que
  hace el propio subagente:
  - lanzar el seed con un log propio y esperar al `tw-XXXX`;
  - `-s=tw-XXXX` en todas las órdenes;
  - arrancar con `pause-at` y `step-over`, no con `resume`;
  - repetir `snapshot` después de recargar;
  - revisar el código generado;
  - acabar la sesión con `resume` y comprobar los PID; nunca `close`.
- **`@playwright/test` 1.59.0 o posterior.**
- **Cada ejecución de Playwright con su propio `--output`**, en
  `test-online-slow`, en los tests sueltos y en los seeds, para que puedan
  convivir varias.
- **`crear` comprueba que el test sabe fallar**, cambiando la
  última aserción por la contraria, **y lo ejecuta junto a los de su
  carpeta**. Un fallo en cualquiera de las dos cosas cuenta como intento.
- **Hay un verificador, distinto del generador**: en `crear` comprueba que
  el `.spec.ts` es fiel a su `.plan.md` (si no, cuenta como intento) y en
  `reparar`, que el arreglo no debilita el test (si lo rechaza, ❌).
- **Reglas añadidas**: solo se comprueban los datos propios (nada de
  recuentos globales), y siempre se limpia lo creado, solo por la interfaz;
  si la app no deja borrar, no se limpia y se anota en el `.spec.ts`.
- **La fase de depurar acaba con un check de comprobar**: `just build`,
  `just test-offline-fast` y `just test-online-slow`.
- **Si la suite del plan falla por un test anterior, ❌**: la repara la
  persona con `/do-test-e2e-reparar-todos`, deja el check como `- [ ]` y
  vuelve a aplicar el plan. El check de la suite no repara solo.
- **`just info` solo lista los servicios que el proyecto tiene**: una app sin
  base de datos no lleva `db`, y «todos con `running`» sigue valiendo.

## Dudas pendientes

Nada.

### Discrepancias con los planes anteriores

Con [`lluvia-de-ideas.md`](lluvia-de-ideas.md):

- **Dos skills de acción → cuatro**: depurar pasa a ser skill y reparar se
  parte en `reparar` y `reparar-todos`.
- **Un fichero por test `t-NNN-<slug>.desc.md` en `spec/e2e/` → un solo
  `spec/spec.test-e2e.md`**; en el proyecto no van las descripciones sino los
  `.plan.md` del observador.
- **Un script Python `e2e.py` con subórdenes → ningún script del kit**: la
  suite y la app van con el `justfile` del proyecto, y el resto lo hacen los
  agentes. Es una excepción al criterio «todo lo que se pueda hacer con un
  script, con un script»: dónde está el config, qué variable lee y cómo se
  ejecuta un test suelto dependen de cada proyecto.
- **Paso «llevar las descripciones» → desaparece**: el `.plan.md` lo escribe el
  observador al depurar.
- **La planificación de Playwright, descartada allí como fuente de las
  descripciones**, se usa aquí para **observar** la app al depurar; la fuente
  sigue siendo la especificación, así que no choca con lo descartado.
- **Generador, runner, verificador y sanador en crear → generador, runner y
  verificador**, sin sanador.
- **Las piezas de Playwright que ya instalaba el kit → solo `playwright-cli`**:
  el servidor MCP `playwright-test` y sus agentes se dejan de instalar.
- **Campo `manual` y estado `[-]` → no hay tests manuales.**
- **Contrato de la app (opciones A, B, C) → la B, con `just`**: el `justfile`
  del proyecto, no `webServer` ni `proyecto.sh`.

Con la versión anterior de este diseño (antes de [`use-just.md`](use-just.md)):

- **`test-e2e-check-install.sh` y `test-e2e-run.sh` → desaparecen.**
- **La wiki dice cómo se arranca la app y su URL → `just start` y
  `just info`**; la wiki solo dice dónde están los tests y el config.
- **La URL va en los checks → la pide cada skill a `just info`.**
- **`TEST_E2E_BASE_URL` fija → la variable la decide el proyecto.**
- **Dejar la app desacoplada con `nohup`/`setsid` → lo hace `just start`.**

## Descartado

- **El servidor MCP `playwright-test` y los agentes `playwright-test-planner`,
  `-generator` y `-healer`**: el servidor arranca al abrir la sesión, sin
  la URL y buscando el config y `@playwright/test` en la raíz. Un
  `.mcp.json` en cada proyecto con `--config` arreglaría lo segundo, pero no
  lo primero. Además, los agentes no se pueden editar ni cargar skills, y
  obligaban a abrir una sesión nueva después de preparar el proyecto.
- **Sanar** (el `playwright-test-healer` o el apartado «Heal» de
  `playwright-cli`): no decide si el fallo es del test o de la app, pregunta
  a la persona y puede marcar el test como `skip` o `fixme` y tapar un error.
- **Sanar el test en `crear`**: la app ya está depurada; si falla, se vuelve a
  generar.
- **Deshacer sola una reparación que falla o que el verificador rechaza**
  (como en `secretaria-virtual`): el ❌ para el plan y la persona ve el diff.
- **Ejecutar los tests en paralelo** (`fullyParallel`, varios workers): se
  ejecutan en secuencia, como en `secretaria-virtual`.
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
- **Scripts de e2e en el kit** (`test-e2e-check-install.sh`,
  `test-e2e-run.sh`, `e2e.py`): la suite es `just test-online-slow`, y buscar
  el config, comprobar la instalación o ejecutar un test suelto lo hace el
  agente leyendo el código.
- **Un grupo de recetas `e2e` en el `justfile`** (`e2e-info`, `e2e-check`,
  `e2e-run`, `e2e-debug-start`, `e2e-debug-stop`): `e2e-run` es
  `test-online-slow`, y las demás son trabajo de agente, no de un script del
  proyecto.
- **Una receta que cree los tests a partir de su fichero**
  (`just e2e-create spec/spec.test-e2e.md`): tendría que lanzar un agente
  desde el `justfile` y perdería el check por test.
- **Que `test-online-slow` reciba una ruta** para ejecutar un test o una
  carpeta: el agente lo hace directamente con `npx playwright test`.
- **Impedir de otra forma que un agente cambie el `justfile`**: basta con
  que `k-just` diga cuándo puede y cuándo no.
- **Que los scripts o los skills arranquen la app por su cuenta** (`webServer`,
  `nohup` en el skill, órdenes sacadas de la wiki): la arranca `just start`.
- **La URL escrita en los checks del plan**, **que la diga la persona** o
  **que salga de la wiki**: sale de `just info`.
- **Una variable fija para la URL** (`TEST_E2E_BASE_URL`, y antes
  `BASE_URL`): es un detalle interno del proyecto.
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
- **«Dos fallos seguidos» de cualquier test, entre checks**: no puede pasar,
  porque cada check es un subagente nuevo y el primer ❌ para el plan.
- **Dar por hecho que la app tiene recarga en caliente** después de corregir:
  falla en los backends que no la tienen; se reinicia siempre con `just`.
- **Un plan de tareas aparte para e2e**: dos planes y dos hojas por
  especificación.
- **Que `reparar` actualice la especificación**: tocaría el anexo de un plan
  ya aplicado.
- **Que `reparar` actualice el `.plan.md`** y regenere el `.spec.ts` a partir
  de él: el `.plan.md` es de cuando se creó el test, como el plan; después se
  alinean el código y el `.spec.ts`.
- **Lo ya descartado en la lluvia de ideas** sigue descartado.

## Fuera de alcance

- Las tareas para construir todo esto: van en el siguiente plan.
- La Software Factory (fases de verificación, red de seguridad con e2e): el
  paso de `proyecto.sh` a `just` va en su propio plan ([`use-just.md`](use-just.md)).
- Los demás tipos de test (ArchUnit, mutación, CRAP, CPD, seguridad, UX...).
- Pasar `secretaria-virtual` a usar los skills del kit.
- Que el plan siga con los demás tests cuando uno no sale (por ejemplo, con
  una coletilla en la tarea que lea `/do-plan-aplicar`): por ahora se para
  siempre en el primer ❌; se verá más adelante.
