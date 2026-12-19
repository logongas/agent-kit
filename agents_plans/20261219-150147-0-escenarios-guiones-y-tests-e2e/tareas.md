---
description: Unificar los nombres de los tests e2e en escenario (el ESC-nn de human-markdown, en un spec.md o en un fichero suelto), guion (test-NNN-<slug>.guion.md, antes .plan.md) y test (test-NNN-<slug>.spec.ts), con NNN el número del ESC y una carpeta por fichero de escenarios; quitar el anexo en inglés spec.test-e2e.md; y pasar al observador las reglas que hacen repetible un test.
---

# Escenario, guion y test: los nombres de los tests e2e

Renombrar los artefactos de los tests e2e del kit para que cada palabra signifique una sola cosa, y hacer
que los escenarios de los tests e2e sean los `ESC-nn` de human-markdown en lugar de un formato propio.

## Intención

Los nombres de lo que atraviesa un test e2e confunden:

- **«plan»** significa tres cosas: el plan de tareas (`tareas.md`), el plan como proyecto de
  `agents_plans/` y el fichero `test-NNN-<slug>.plan.md`. Este último no es un plan: recoge lo que la app
  hace de verdad cuando el observador la recorre, con los nombres reales de los elementos. Se llama así
  porque Playwright llama «test plan» a ese formato.
- **«spec»** significa tres cosas: la especificación (`spec.md`), el `.spec.ts` (convención de Playwright,
  no se cambia) y `spec.test-e2e.md`.
- **«test»** nombra tres cosas: el «Test 001» del anexo `spec/spec.test-e2e.md`, el `.plan.md` y el
  `.spec.ts`. «El test falla» no dice cuál.

Además, el «Test NNN» del anexo e2e y el bloque `escenario` (`ESC-nn`) de human-markdown **son lo mismo**
(lo que el usuario hace y espera ver) escrito en dos formatos distintos: el anexo en inglés (`Initial
state`, `Steps`, `Expected result`, `# Not covered`) y el bloque de human-markdown en español (`partida`,
`pasos`, `espera`).

Al acabar quedan tres cosas, cada una con un solo nombre:

| | Nombre | Cuántos | Qué es |
|---|---|---|---|
| 1 | **escenario** (`ESC-nn`) | muchos en un fichero | Lo que el usuario hace y espera ver. Es el contrato y lo revisa la persona. Bloque ```` ```escenario ```` de human-markdown, en un `spec.md` o en un fichero suelto de escenarios. |
| 2 | **guion** | uno por escenario | `test-NNN-<slug>.guion.md` (antes `.plan.md`): lo que la app hace de verdad al recorrer el escenario. Lo escribe el observador en `/do-test-e2e-depurar`. |
| 3 | **test** | uno por escenario | `test-NNN-<slug>.spec.ts`: el test ejecutable. Es lo único que se llama «test». Lo escribe el generador en `/do-test-e2e-crear`. |

Un escenario se recorre (guion) y se convierte en un test (`.spec.ts`). El objetivo es que quien lea los
skills, la wiki o un check de un plan sepa siempre de cuál de los tres se habla, y que no haya dos formatos
para escribir lo mismo.

## Contexto

### Requisito antes de aplicar

En el kit hay cambios sin commitear en `skills/global/k-test-e2e/references/` (las reglas de `data-testid`
en `reglas-observador.md`, `reglas-generador.md`, `reglas-corrector.md`, `ficheros.md` y `preparar.md`, y
la regla de que la wiki no lista los tests en `plan-de-tareas.md`). **Se commitean antes de aplicar este
plan** (con `/do-git-commit`), para no mezclarlos con el renombrado. En prueba2 hay también cambios sin
commitear (los 5 `.spec.ts` reparados, `agents_wiki/front/test-e2e.md` y otras páginas, y el plan
`reparar-tests-e2e`); conviene commitearlos también antes. El plan no hace ningún commit: se commitea
después con `/do-git-commit`, en el kit y en prueba2 por separado.

Si al empezar siguen sin commitear, se aplica igual sobre ese estado (las decisiones de `data-testid` ya
están tomadas y no se tocan), pero se le dice a la persona.

### Decisiones anteriores que no cambian

- Las reglas de `data-testid` son una guía y no una obligación: el generador usa `getByTestId` si el
  guion trae un `data-testid`, y si no, `getByRole`. El corrector solo añade un `data-testid` cuando el
  elemento no tiene un nombre accesible estable.
- La wiki del proyecto dice dónde están los tests (la carpeta `front/e2e/`) y no los lista.

### Rutas

- Kit: `/home/logongas/Documentos/desarrollo/agent-kit`.
- Proyecto de prueba (prueba2, `P`): `/home/logongas/Documentos/ensenyament/proyecto/prueba2`.

### Lo que hay hoy (inventario hecho al planificar)

- **Ningún código** (`.py`, `.sh`, `.ts`, `.go`, `.json`, `justfile`) busca `.plan.md` ni lee `# Test
  NNN`: todo es texto en `.md`. Lo único que actúa como «parser» son instrucciones en la prosa de los
  skills: `do-test-e2e-depurar/SKILL.md` («no acaba en `.plan.md`»; «hasta el siguiente `# Test` o
  `# Not covered`») y `do-test-e2e-crear/SKILL.md` («no acaba en `.plan.md`»).
- **Ficheros del kit con `.plan.md`, «Test NNN» o «test» por el escenario**:
  - `skills/global/k-test-e2e/SKILL.md` (descripción y tabla de references).
  - `skills/global/k-test-e2e/references/`: `ficheros.md`, `formato.md`, `plan-de-tareas.md`,
    `skills.md`, `reglas-observador.md`, `reglas-generador.md` (regla «Nombres del `.plan.md`»),
    `reglas-verificador.md` (regla «Fiel al test»), `reglas-skills.md`, `reglas-especificacion.md`,
    `reglas-corrector.md` («Test que no se puede cumplir», «lo que dice el test del anexo»), `app.md`,
    `playwright-cli.md`. `reglas-analizador.md` usa «test» por el `.spec.ts`, que es correcto.
  - `skills/global/do-test-e2e-depurar/SKILL.md` (28 líneas con `.plan.md`, 13 con «Test NNN»; lleva
    dentro los prompts del observador y del corrector).
  - `skills/global/do-test-e2e-crear/SKILL.md` (30 líneas con `.plan.md`; prompts del generador y del
    verificador).
  - `skills/global/do-test-e2e-reparar/SKILL.md` (17 líneas con `.plan.md`; «Test que falla», «Test
    original», «Test ahora» ya se refieren al `.spec.ts` y se quedan).
  - `skills/global/do-test-e2e-reparar-todos/SKILL.md` (una línea).
  - `README.md`, sección «Tests e2e» (líneas ~191-215).
  - `agents_wiki/test-e2e/ADR.md` (ADR-03) y su descripción en `agents_wiki/index.md`.
  - Los `do-test-e2e-*` solo tienen `SKILL.md`: no hay scripts ni carpeta `agentes/`.
- **La palabra «escenario» ya se usa en `k-test-e2e` en el sentido de Playwright**: la parte `#### 1.1.
  test-001-alta` del `.plan.md`, con su `**File:**` («un grupo y un escenario»). Está en `ficheros.md`
  (34, 37, 48), `reglas-generador.md` (18), `playwright-cli.md` (124, 130), `reglas-observador.md` (5),
  `skills.md` (50) y `do-test-e2e-depurar/SKILL.md` (93, 116). Hay que reescribir esas frases para no
  llamar «escenario» a esa parte del guion.
- **«guion» ya aparece en `k-just`** («tests con guion» frente a «sin guion», los exploratorios): significa
  lo mismo, no choca y no se toca.
- **`skills/global/playwright-cli/`** es de terceros (`agents/global/AGENTS.md`: «No se edita aquí»). Dice
  `.plan.md`, «Test Plan» y «Test Scenarios» en `references/test-generation.md`. **No se toca.**
- **`k-human-markdown`** no menciona nada de e2e. El bloque `escenario` está en
  `skills/global/k-human-markdown/references/formato.md` (~399-425): `ESC-nn · Nombre`, `caso: CU-nn`
  (obligatorio), `tipo`, `prueba`, `partida`, `pasos`, `espera`; «los escenarios son la definición de
  «hecho»».
- **prueba2**:
  - 5 ficheros `front/e2e/comunidades-autonomas/test-00N-<slug>.plan.md` (`test-001-alta`,
    `test-002-editar-nombre`, `test-003-borrar`, `test-004-codigo-mal-formado`,
    `test-005-codigo-repetido`), en git. Cada uno empieza por `# <Nombre> Test Plan`, cita «Test 00N de
    `/agents_plans/20261219-005341-0-test-e2e-comunidades/spec/spec.test-e2e.md`» y tiene `## Test
    Scenarios`.
  - Los `.spec.ts`, `seed.spec.ts`, `fixtures.ts`, `playwright.config.ts`, `justfile` y `scripts/` no
    mencionan `.plan.md`.
  - `agents_wiki/front/test-e2e.md:7` dice «Cada test es un par `test-NNN-<slug>.plan.md` (...) y
    `test-NNN-<slug>.spec.ts` (...)». Es la única página de su wiki que lo cita.
  - Su anexo, `agents_plans/20261219-005341-0-test-e2e-comunidades/spec/spec.test-e2e.md`, está en el
    formato antiguo y dentro de un plan.

## El cambio

### 1. Escenarios

- **Formato**: el bloque ```` ```escenario ```` de human-markdown
  (`skills/global/k-human-markdown/references/formato.md`). Desaparece el formato propio del anexo
  (`# Test NNN — ...`, `Initial state`, tabla de usuarios, `Steps` con **When**/**Then**, `Expected
  result`) y desaparece `# Not covered`.
- **Dónde**: da igual. Pueden estar en un `spec.md` de human-markdown (en `## Casos de uso`) o en un
  fichero suelto que solo tenga escenarios. Puede haber muchos ficheros de escenarios. Al skill se le dice
  en qué fichero están; el `ESC-nn` es único dentro de un fichero.
- **`caso:`**: obligatorio solo dentro de un `spec.md` (lo exige `human-markdown.sh build`); en un fichero
  suelto de escenarios puede faltar. No se toca el código de human-markdown.
- **Cuáles**: todos los escenarios de un fichero pasan por el ciclo completo (depurar → crear). Si uno no
  se puede probar por navegador, el corrector de `depurar` lo dice («no se puede cumplir con código») y su
  check acaba en ❌ con el motivo.
- **Detalle**: el escenario puede ser tan detallado como quiera quien lo escribe. Lo que fija (un usuario
  y su contraseña, entrar por el menú y no por la URL...) se respeta tal cual.
- **Reglas de quien escribe escenarios** (`reglas-especificacion.md`, que se queda en `k-test-e2e`,
  reescrito para el bloque `escenario`): solo las de qué probar:
  - **Punto de vista del usuario**.
  - **Todas las entradas** (cada forma de llegar a la funcionalidad tiene su escenario; ya no hay «Not
    covered»).
  - **Cobertura mínima** (feliz, error principal, cancelar o deshacer si existe).
  - **Un escenario, una funcionalidad**.
  - Que el escenario puede fijar el detalle que quiera y que ese detalle se respeta.

  Las de repetibilidad pasan al observador (ver «2. Guion»). Desaparece «Lo que no se puede probar».
- `k-human-markdown`, junto al bloque `escenario`, solo añade que, si los escenarios se van a convertir en
  tests e2e, se cargue `k-test-e2e` (su `reglas-especificacion.md`), y que fuera de un `spec.md` el
  `caso:` puede faltar.

### 2. Guion

- **Nombre**: `test-NNN-<slug>.guion.md`, junto a su `.spec.ts`. `NNN` es el número del `ESC-nn` a tres
  cifras (`ESC-07` → `test-007-<slug>`).
- **Carpeta**: una por fichero de escenarios. La elige quien escribe el plan de tareas, con un nombre que
  dé sentido a todos los tests que van dentro (así el `ESC-nn` no se repite dentro de una carpeta). El
  plan de tareas deja de asignar números.
- **Formato**: sigue siendo el de Playwright (`test-generation.md`, «Write the spec file»), con sus
  encabezados `# <Nombre> Test Plan` y `## Test Scenarios` tal cual. En el texto del kit no se llama
  «escenario» a la parte `#### 1.1. test-NNN-<slug>` del guion.
- **Cita a su escenario**: «`ESC-07` de `<ruta del fichero de escenarios>`» (en lugar de «Test 001 de
  `<anexo>`»).
- **Repetibilidad (la pone el observador)**: el escenario es funcional; el observador, al recorrer la app
  y escribir el guion, completa lo que el escenario no dice, sin contradecir nunca lo que dice. Estas
  reglas salen de `reglas-especificacion.md` y pasan a `reglas-observador.md`:
  - **Estado inicial**: lo de `partida` que la app no trae al arrancar se crea por la interfaz, en pasos
    del guion.
  - **El login es un paso**, por la interfaz, si la app lo tiene y el escenario no lo dice.
  - **Acción y resultado**: cada acción lleva después una comprobación observable.
  - **Un aviso no prueba nada**: lo que espera el escenario se comprueba desde otra vista, después de
    recargar (al borrar, ya no está; al editar, el valor nuevo persiste y el antiguo ya no aparece).
  - **Antes y después**: si se espera que aparezca algo, antes se comprueba que no estaba.
  - **Solo datos propios**: nunca recuentos, contadores ni listados globales.
  - **Datos únicos**: lo que crea el test lleva `<timestamp>` («Aragón» → «Aragón `<timestamp>`»), salvo
    que el escenario diga que el valor exacto importa. Si el campo no admite timestamp, se elige al
    ejecutarse un valor libre mirando la app (ADR-03). Lo que ya existe en la app (usuarios, contraseñas,
    datos iniciales) se usa siempre exacto.

### 3. Test

- `test-NNN-<slug>.spec.ts`, igual que hoy. «Test», «el test» y «los tests» solo se refieren a él.
- `seed.spec.ts`, `fixtures.ts` y `tareas.md` no cambian.

### Los skills

- `/do-test-e2e-depurar <fichero de escenarios> <ESC-nn> <ruta del .guion.md de destino>`: el observador
  lee el bloque ```` ```escenario ```` cuya cabecera empieza por ese `ESC-nn` (esté donde esté dentro del
  fichero), recorre la app y escribe el guion. Si no hay ningún bloque con ese `ESC-nn`, acaba mal sin
  gastar vueltas. El destino tiene que acabar en `.guion.md`.
- `/do-test-e2e-crear <ruta del .guion.md>`: el destino tiene que acabar en `.guion.md`.
- `/do-test-e2e-reparar`: el guion es el `.guion.md` del mismo nombre base; al borrar un test borra
  también su `.guion.md`.
- Check de un plan de tareas: `- [ ] Depurar ESC-07 de <fichero de escenarios> → <carpeta>/test-007-<slug>.guion.md`.
- Nombres de reglas: «Fiel al test» (verificador) pasa a **«Fiel al guion»**, y «Nombres del `.plan.md`»
  (generador) a **«Nombres del guion»**, con todos los sitios que las citan.

## Tareas

- [✅] **Comprobar el punto de partida.** En el kit y en prueba2, `git status`: decir a la persona si los
  cambios del «Requisito antes de aplicar» siguen sin commitear (no se para por ello). Confirmar que en el
  kit no hay ningún código que busque `.plan.md` ni lea `# Test` (`grep -rn --include='*.py'
  --include='*.sh' --include='*.ts' --include='*.go' --include='*.json' -e '\.plan\.md' -e '# Test'`
  fuera de `agents_plans/`, `node_modules/` y `human-markdown/lib/app`). Hecho cuando se ha dicho el
  estado y la búsqueda no da nada (si da algo, se añade a las tareas siguientes que tocan ese fichero).

- [✅] **Escenarios en `k-test-e2e`: `formato.md` y `reglas-especificacion.md`.** En
  `skills/global/k-test-e2e/references/`:
  - Reescribir `formato.md` según «1. Escenarios» del plan: los escenarios usan el bloque ```` ```escenario ````
    de `k-human-markdown` (enlazar a `../../k-human-markdown/references/formato.md`, sin copiar el
    formato); pueden estar en un `spec.md` o en un fichero suelto, y puede haber muchos; el `ESC-nn` es
    único dentro de un fichero; `caso:` puede faltar fuera de un `spec.md`; todos pasan por el ciclo; el
    detalle que fijan se respeta. Quitar el formato del anexo en inglés, `# Not covered`, la numeración
    `Test 001` y lo de «nunca junto al plan, en la raíz de la carpeta del proyecto» solo si ya no aplica
    (un fichero suelto de escenarios dentro de la raíz de una carpeta de `agents_plans/` sí lo tomaría
    `planes.py` por un plan: mantener esa advertencia para ese caso). Cambiar el título del fichero
    (deja de ser «Formato de los tests e2e (`<plan>.test-e2e.md`)»).
  - Reescribir `reglas-especificacion.md` con solo las reglas de qué probar (ver «1. Escenarios»), para el
    bloque `escenario`, citadas por su nombre en negrita. Quitar «Lo que no se puede probar» y las de
    repetibilidad (pasan al observador en otra tarea).
  - Hecho cuando ninguno de los dos ficheros dice «Test NNN», `test-e2e.md`, «Initial state», «Steps»,
    «Expected result» ni «Not covered», y `reglas-especificacion.md` no tiene reglas de timestamp,
    recarga, antes y después, datos propios ni login.

- [✅] **Guion y reglas de los papeles en `k-test-e2e`.** En `skills/global/k-test-e2e/references/`,
  según «2. Guion», «3. Test» y «Los skills» del plan:
  - `ficheros.md`: `.plan.md` → `.guion.md` en la tabla y el texto; reescribir el párrafo que justificaba
    el nombre `.plan.md` frente a `.spec.md` (ahora: se llama guion porque no es un plan ni se ejecuta);
    nombre `test-NNN-<slug>` con `NNN` = número del `ESC`; una carpeta por fichero de escenarios, elegida
    por el plan de tareas; el guion cita «`ESC-07` de `<ruta>`» (corregir el ejemplo, que cita «Test 001
    de ...spec.test-e2e.md»); los encabezados de Playwright del ejemplo (`Test Plan`, `Test Scenarios`)
    se quedan, pero el texto no llama «escenario» a la parte `#### 1.1.`.
  - `reglas-observador.md`: añadir las reglas de repetibilidad de «2. Guion» (estado inicial por la
    interfaz, el login es un paso, acción y resultado, un aviso no prueba nada, antes y después, solo
    datos propios, datos únicos con la excepción de que el escenario diga que el valor exacto importa, y
    que lo que el escenario fija se respeta). `.plan.md` → guion; «su `Test NNN`» → «su escenario».
  - `reglas-generador.md`: regla «Nombres del `.plan.md`» → «Nombres del guion»; `.plan.md` → guion.
  - `reglas-verificador.md`: regla «Fiel al test» → «Fiel al guion».
  - `reglas-corrector.md`: «el test del anexo» → «el escenario»; «Test que no se puede cumplir» →
    «Escenario que no se puede cumplir» (y los sitios que la citen).
  - `plan-de-tareas.md`: checks `Depurar ESC-07 de <fichero de escenarios> → <carpeta>/test-007-<slug>.guion.md`;
    la carpeta la elige quien escribe el plan, una por fichero de escenarios, con un nombre que dé
    sentido a todos sus tests; quitar la asignación de números por el plan («qué `Test NNN` va a qué
    `test-MMM`»); `.plan.md` → `.guion.md` en las tablas (estado de cada check, borrado si `depurar`
    acaba mal).
  - `skills.md`, `reglas-skills.md`, `app.md`, `playwright-cli.md`: `.plan.md` → `.guion.md` o «guion»;
    «Test NNN» y «el test» por el escenario → «escenario» / `ESC-nn`; frases que llaman «escenario» a la
    parte del guion de Playwright, reescritas.
  - Revisar frase a frase: «test» solo por el `.spec.ts`; «plan» solo cambia donde era el `.plan.md`
    («plan de tareas», el plan como proyecto y `planes.py` se quedan).
  - Hecho cuando `grep -rn -e '\.plan\.md' -e 'Test NNN' -e 'Test 00' -e 'test-e2e\.md' skills/global/k-test-e2e/`
    no da nada.

- [✅] **`k-test-e2e/SKILL.md`.** Descripción y cuerpo: «el formato de la especificación con tests e2e (el
  anexo `<plan>.test-e2e.md`)» → los escenarios (bloque `escenario` de human-markdown, en un `spec.md` o
  en un fichero de escenarios); «.plan.md» → «.guion.md»; la tabla de qué reference lee cada uno, al día
  con los nombres nuevos. Añadir el vocabulario en una línea: escenario (`ESC-nn`) → guion
  (`.guion.md`) → test (`.spec.ts`). Hecho cuando no dice `.plan.md`, «anexo» ni `test-e2e.md`, y la
  descripción sigue diciendo cuándo cargarlo (al escribir escenarios que van a ser tests e2e, entre
  otros).

- [✅] **`do-test-e2e-depurar/SKILL.md`.** Según «Los skills» del plan: argumentos `<fichero de escenarios>
  <ESC-nn> <ruta del .guion.md de destino>` (frontmatter `description` y `argument-hint`, H1, tabla de
  argumentos); localizar el bloque ```` ```escenario ```` cuya cabecera empieza por el `ESC-nn` (en lugar
  de «hasta el siguiente `# Test` o `# Not covered`»), y acabar mal sin vueltas si no existe; el destino
  tiene que acabar en `.guion.md`; nombre `test-NNN-<slug>` con `NNN` = número del `ESC`. En los prompts
  embebidos del observador y del corrector: «tu test: <Test NNN>» → «tu escenario: <ESC-nn>», `.plan.md`
  → guion, «el test» por el escenario → «el escenario», y sin llamar «escenario» a la parte `#### 1.1.`
  del guion. Hecho cuando el fichero no dice `.plan.md`, «Test NNN», `# Test` ni `Not covered`.

- [✅] **`do-test-e2e-crear`, `do-test-e2e-reparar` y `do-test-e2e-reparar-todos`.** En sus `SKILL.md`
  (descripción, `argument-hint`, H1, texto y prompts embebidos del generador, el verificador, el
  analizador y el corrector): `.plan.md` → `.guion.md` o «guion»; en `crear`, el argumento tiene que
  acabar en `.guion.md`; en `reparar`, borrar el `.spec.ts` y su `.guion.md`; regla «Fiel al guion».
  «Test que falla», «Test original» y «Test ahora» (el `.spec.ts`) se quedan. Hecho cuando
  `grep -n '\.plan\.md'` en los tres no da nada.

- [✅] **`k-human-markdown`.** En `skills/global/k-human-markdown/references/formato.md`, en el bloque
  `escenario`: decir que `caso:` es obligatorio dentro de un `spec.md` y puede faltar en un fichero suelto
  de escenarios, y que si los escenarios se van a convertir en tests e2e se cargue `k-test-e2e` (sus
  reglas de qué probar están en `references/reglas-especificacion.md`). No cambiar el formato del bloque
  ni el código de human-markdown. Si `k-human-markdown/SKILL.md` enumera lo que lleva un escenario,
  añadir allí la misma referencia en una línea. Hecho cuando `human-markdown.sh build` sobre el ejemplo de
  `k-human-markdown` (si lo tiene) sigue pasando y el texto nuevo está.

- [✅] **`README.md` del kit.** Sección «Tests e2e»: el paso 1 dice que los escenarios son los `ESC-nn`
  de human-markdown (en un `spec.md` o en un fichero de escenarios) y que todos pasan a tests; el paso 2,
  que hay un check por escenario y una carpeta por fichero de escenarios; `### /do-test-e2e-depurar
  <escenarios> <ESC-nn> <.guion.md>` y `### /do-test-e2e-crear <.guion.md>`; «fiel al plan» → «fiel al
  guion». Añadir, al principio de la sección, el vocabulario escenario → guion → test. Hecho cuando la
  sección no dice `.plan.md`, «Test NNN» ni `spec.test-e2e.md`.

- [✅] **prueba2.** En `/home/logongas/Documentos/ensenyament/proyecto/prueba2`:
  - `git mv` de los 5 `front/e2e/comunidades-autonomas/test-00N-<slug>.plan.md` a `.guion.md`. Su texto
    no se cambia (siguen citando «Test 00N de» su anexo antiguo, que es su origen).
  - `agents_wiki/front/test-e2e.md:7`: `test-NNN-<slug>.plan.md` → `test-NNN-<slug>.guion.md` (y «los
    pasos explorados» → «el guion», si encaja).
  - No tocar nada de `agents_plans/` ni los `.spec.ts`.
  - Hecho cuando `find front/e2e -name '*.plan.md'` no da nada, hay 5 `.guion.md` y `grep -rn '\.plan\.md'
    agents_wiki front/e2e` no da nada.

- [✅] **Comprobar que no quedan restos.** En el kit, `grep -rn -e '\.plan\.md' -e 'Test NNN' -e 'test-e2e\.md'
  -e 'Not covered'` en `skills/`, `README.md`, `docs/` y `agents_wiki/` (fuera de `agents_plans/` y de
  `skills/global/playwright-cli/`, que es de terceros): solo puede quedar lo que la tarea de la wiki va a
  cambiar. Leer de corrido `k-test-e2e/SKILL.md`, `formato.md`, `reglas-observador.md` y
  `do-test-e2e-depurar/SKILL.md` y comprobar que «test» solo nombra el `.spec.ts`, «escenario» solo el
  `ESC-nn` y «plan» nunca el guion. `python3 -m unittest discover -s bin/tests` sigue pasando. Hecho
  cuando todo eso se cumple.

- [✅] **Actualizar la wiki del kit.** Según la sección «Documentación» de este plan: reescribir ADR-03 y
  añadir ADR-06 y ADR-07 en `agents_wiki/test-e2e/ADR.md`, actualizar su `description` y la línea
  de `agents_wiki/index.md` que la describe. Cargar antes el skill `k-wiki`. Hecho cuando
  `agents_wiki/test-e2e/ADR.md` no dice `.plan.md`, ADR-03 está reescrito y tiene los dos ADR nuevos.

## Decisiones

- **Tres nombres: escenario, guion y test.** «Test» queda solo para el `.spec.ts`. «Guion» lo eligió la
  persona frente a «recorrido»: es casi ejecutable, pero nadie espera que un guion se ejecute.
  **Candidata a ADR** (`agents_wiki/test-e2e/ADR.md`).
- **Los escenarios e2e son los `ESC-nn` de human-markdown**, con su bloque y su nombre; desaparece el
  formato del anexo en inglés y `# Not covered`. Dónde estén (un `spec.md` o un fichero suelto) da igual:
  al skill se le dice el fichero. **Candidata a ADR**.
- **`caso:` puede faltar fuera de un `spec.md`** (A2): más versátil y menos estricto; no se toca el código
  de human-markdown.
- **Todos los escenarios pasan por el ciclo** depurar → crear.
- **La repetibilidad la pone el observador en el guion** (B1), no quien escribe el escenario: el
  escenario es el contrato que lee la persona y sigue siendo funcional. El escenario puede ser tan
  detallado como quiera, y lo que fija se respeta. **Candidata a ADR**.
- **Datos que crea el test** (1a): llevan `<timestamp>` salvo que el escenario diga que el valor exacto
  importa; lo que ya existe en la app se usa exacto. Cambia ADR-03.
- **Las reglas de qué probar se quedan en `k-test-e2e`** (`reglas-especificacion.md`), y `k-human-markdown`
  solo remite a ellas (2b).
- **`test-NNN-<slug>` con `NNN` = número del `ESC`** (3b′), y **una carpeta por fichero de escenarios**,
  elegida por quien escribe el plan de tareas con un nombre que dé sentido a sus tests. **Candidata a
  ADR** (junto con la de los tres nombres).
- **Al skill se le pasa el fichero y el `ESC-nn`** (4a): basta, porque el `ESC-nn` es único en un fichero.
- **El guion mantiene los encabezados de Playwright** (5a): es el formato de `test-generation.md`.
- **prueba2 no recibe un fichero de escenarios nuevo** (6c): sus guiones se renombran y siguen citando el
  anexo antiguo como origen.
- **Reglas renombradas**: «Fiel al test» → «Fiel al guion»; «Nombres del `.plan.md`» → «Nombres del
  guion».

## Documentación

En `agents_wiki/test-e2e/ADR.md` (y su línea en `agents_wiki/index.md`, y su `description`, que pasan a
mencionar también los tres nombres, que los escenarios son los de human-markdown y que la repetibilidad
la pone el observador):

- **ADR-03, se reescribe**:

  > ## ADR-03 · Los datos que crea un test llevan timestamp; si el campo no lo admite, se elige un valor libre al ejecutarse
  >
  > **Contexto:** un test e2e se tiene que poder repetir y no chocar con los datos de otros tests. Hay
  > campos que no admiten un timestamp, como un código de 2 dígitos.
  >
  > **Decisión:** todo nombre o código que crea el test lleva un timestamp (`Date.now()`; `<timestamp>`
  > en el guion), aunque el escenario dé un valor («Aragón» → «Aragón `<timestamp>`»), salvo que el
  > escenario diga que el valor exacto importa. Lo pone el observador al escribir el guion (ADR-07). Lo
  > que ya existe en la app (usuarios, contraseñas, datos iniciales) se usa exacto. Si el campo no
  > admite timestamp, el test elige al ejecutarse un valor libre mirando por la interfaz lo que hay en la
  > app (por ejemplo, un código del 20 al 99 que no esté en la tabla), y el resto de los datos lleva
  > timestamp; ni el escenario ni el guion fijan ese valor, y el observador anota en `**Notes:**` lo que
  > ha mirado. Mirar la tabla para elegir el valor no es comprobar un listado global.
  >
  > **Alternativas descartadas:**
  > - Un código fijo por test: falla si una ejecución anterior se quedó a medias sin limpiar.
  > - Exigir timestamp en todos los campos: no cabe en un código corto.
  > - Respetar siempre el valor del escenario y borrar al final: si una ejecución se corta, la siguiente falla.
  >
  > **Consecuencias:** los tests con campos acotados dependen del estado de la app al ejecutarse y llevan
  > un paso para elegir el valor. Las reglas están en `skills/global/k-test-e2e/references/`
  > (observador y generador).

- **ADR-06, nuevo**:

  > ## ADR-06 · Escenario, guion y test: un nombre para cada cosa
  >
  > **Contexto:** «plan», «spec» y «test» nombraban cada uno tres cosas: el `.plan.md` no era un plan
  > (Playwright llama «test plan» a su formato), y «el test falla» no decía si era el del anexo, el
  > `.plan.md` o el `.spec.ts`.
  >
  > **Decisión:** el **escenario** (`ESC-nn`) es lo que el usuario hace y espera ver; el **guion**
  > (`test-NNN-<slug>.guion.md`) es lo que la app hace de verdad al recorrerlo, con los nombres reales;
  > el **test** (`test-NNN-<slug>.spec.ts`) es lo único que se llama «test». Un escenario se recorre
  > (guion) y se convierte en un test. `NNN` es el número del `ESC` a tres cifras, y los guiones y tests
  > de un fichero de escenarios van en una carpeta propia que elige quien escribe el plan de tareas, con
  > un nombre que dé sentido a todos sus tests. El guion mantiene los encabezados del formato de
  > Playwright (`Test Plan`, `Test Scenarios`).
  >
  > **Alternativas descartadas:**
  > - «Caso» por el escenario: en human-markdown un caso de uso (`CU-nn`) tiene escenarios.
  > - «Recorrido» por el guion: lo eligió la persona.
  > - `esc-07-<slug>` como nombre de fichero: se prefirió mantener el prefijo `test-`.
  > - Que el plan de tareas asigne un número propio a cada test: con una carpeta por fichero de
  >   escenarios, el `ESC-nn` ya es único en la carpeta.
  > - Cambiar los encabezados de Playwright del guion: el generador conoce ese formato.
  >
  > **Consecuencias:** los checks de depurar dicen «Depurar ESC-07 de <fichero> → <carpeta>/test-007-<slug>.guion.md».
  > Los guiones antiguos de prueba2 se renombraron de `.plan.md` a `.guion.md` y siguen citando su anexo antiguo.

- **ADR-07, nuevo**:

  > ## ADR-07 · Los escenarios son los `ESC-nn` de human-markdown, y la repetibilidad la pone el observador
  >
  > **Contexto:** el anexo e2e (`spec/spec.test-e2e.md`, en inglés, con «Test NNN») y el bloque
  > `escenario` de human-markdown describían lo mismo en dos formatos. El anexo llevaba además las reglas
  > que hacen repetible un test (timestamp, recargar, antes y después, datos propios, login).
  >
  > **Decisión:** los escenarios de los tests e2e se escriben con el bloque `escenario` de human-markdown,
  > en un `spec.md` o en un fichero suelto de escenarios (fuera de un `spec.md`, `caso:` puede faltar).
  > Todos pasan a tests. Quien los escribe sigue las reglas de qué probar de
  > `k-test-e2e/references/reglas-especificacion.md`. El escenario es funcional y puede ser tan detallado
  > como se quiera: lo que fija se respeta. Lo que falta para que el test se pueda repetir (crear la
  > partida por la interfaz, el login, timestamps, recargar, antes y después) lo añade el observador al
  > escribir el guion.
  >
  > **Alternativas descartadas:**
  > - Mantener el anexo en inglés: dos formatos para lo mismo.
  > - Que quien escribe el escenario ponga timestamps y recargas: el escenario deja de leerse bien.
  > - Añadir campos al bloque `escenario` para el e2e o marcar cuáles se prueban: obliga a tocar el código
  >   de human-markdown.
  > - Una sección «Not covered»: si un escenario no se puede probar, el corrector lo dice y su check acaba en ❌.
  >
  > **Consecuencias:** `/do-test-e2e-depurar` recibe el fichero de escenarios y el `ESC-nn`. Las reglas de
  > repetibilidad están en `reglas-observador.md`.

## Dudas pendientes

Nada.

## Descartado

- **Mantener «Test NNN» renombrado a «Escenario NNN» en el anexo**: el «Test NNN» y el `ESC-nn` son lo
  mismo; se usa el de human-markdown.
- **Otro nombre para no chocar con los `ESC-nn`** («Prueba NNN»...): son lo mismo, así que llevan el
  mismo nombre.
- **Que el anexo se genere a partir de los `ESC-nn`**: no hay anexo; los escenarios se leen directamente.
- **Exigir siempre una spec de human-markdown con casos de uso**: `caso:` puede faltar fuera de un `spec.md`.
- **`caso:` opcional siempre** (A3): obliga a tocar el código de human-markdown.
- **Pasar las reglas de qué probar a `k-human-markdown`** (2a): se quedan en `k-test-e2e`.
- **Que el observador decida qué probar** (2c): los escenarios saldrían incompletos.
- **Que quien escribe el escenario ponga la repetibilidad** (B2) o un reparto mixto (B3).
- **Respetar siempre el valor exacto y borrar al final** (1b) y **que el escenario ponga los timestamps** (1c).
- **`esc-07-<slug>`** (3a′) y **`test-NNN-esc-07-<slug>`** (3c) como nombres de fichero.
- **Pasar también el apartado al skill** (4b): sobra, el `ESC-nn` es único en el fichero.
- **Encabezados propios en el guion** (5b): el generador conoce el formato de Playwright.
- **Crear en prueba2 un fichero de escenarios con los 5 pasados a `ESC-nn`** (6a/6b): se dejan como están.

## Fuera de alcance

- `skills/global/playwright-cli/` (de terceros).
- `agents_plans/20261213-192341-0-test-e2e-en-el-kit/` (aplicado; cuenta cómo era entonces).
- En prueba2, `agents_plans/` (el anexo antiguo y el plan `reparar-tests-e2e`) y los `.spec.ts`.
- El código y el formato del bloque `escenario` de human-markdown.
- Hacer los commits: se hacen después con `/do-git-commit`, en el kit y en prueba2 por separado.
