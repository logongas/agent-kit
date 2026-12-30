# agent-kit

Skills para los agentes de IA ([Claude Code](https://claude.com/claude-code) y [OpenCode](https://opencode.ai)) que te dan un flujo de trabajo completo con issues, git, planes y wiki: creas un issue, planificas con el agente, aplicas el plan, corriges lo que haga falta y cierras el issue, con la wiki aprendiendo de tus correcciones.

Este README cuenta cómo usar los skills. Cómo instalar el kit y qué hace el instalador está en [`INSTALACION.md`](docs/INSTALACION.md).

## Instalación

Una vez por máquina:

```bash
git clone https://github.com/logongas/agent-kit.git ~/Documentos/desarrollo/agent-kit
ln -s ~/Documentos/desarrollo/agent-kit/agent-kit-install.sh ~/bin/agent-kit-install.sh
agent-kit-install.sh --solo-global
```

Y en la carpeta de cada proyecto donde quieras usar los skills:

```bash
agent-kit-install.sh
```

Windows, las opciones del instalador y el fichero `agents.config.json` están en [`INSTALACION.md`](docs/INSTALACION.md).

## Clona tus proyectos con `git-clone.sh`

Es la forma recomendada de clonar los proyectos en los que vas a usar los skills. La orden la deja el instalador del kit:

```bash
git-clone.sh git@github.com:mi-usuario/reservas-api.git
```

Crea una carpeta con el nombre del repositorio y, dentro, una carpeta por rama, que se llama exactamente como su rama:

```
reservas-api/
├── develop          <- clon: aquí se crean y se cierran los issues
├── issue_34_login   <- worktree que crea git-manager.sh start
└── main             <- worktree opcional, solo si hace falta
```

- El clon es la **carpeta principal** y queda en la rama de desarrollo (`ramaPrincipalDesarrollo` de `agents.config.json`). Si el proyecto solo tiene `main`, el clon es `reservas-api/main`.
- Los worktrees de los issues los crea `/do-git-issue-create`, que usa `git-manager.sh start`.

Con un `git clone` normal los skills también funcionan, pero los worktrees quedan sueltos junto a tus demás proyectos. Además, dos proyectos de la misma carpeta pueden chocar si tienen una rama de issue que se llama igual.

Más detalles, en [`git-manager/README.md`](git-manager/README.md#git-clonesh). Para pasar un clon que ya tienes a esta estructura, mira [`INSTALACION.md`](docs/INSTALACION.md#pasar-un-clon-antiguo-a-la-estructura-nueva).

## El día a día

Cada tarea sigue este ciclo. Un issue puede dar varias vueltas (plan, aplicar, corregir) antes de cerrarse, y al cerrarlo empiezas otro.

![El ciclo de un issue](img/ciclo-issue.png)

```mermaid
flowchart TD
    A["1. /do-git-issue-create (carpeta principal, en develop)"] --> B["2. Abrir Claude en el worktree"]
    B --> C["3. /do-plan (Opus)"]
    C --> D["4. /do-plan-aplicar (sesión nueva, Sonnet)"]
    D --> E["5. /do-git-commit"]
    E --> F["6. Revisar y corregir el código a mano"]
    F --> G["7. /do-wiki-update y /do-git-commit"]
    G --> H{"¿Le falta algo al issue?"}
    H -->|"Sí, otra vuelta"| U["8. /do-git-update (si necesitas lo nuevo de develop)"]
    U --> C
    H -->|"No"| I["9. /do-git-issue-close nnn (carpeta principal)"]
```

1. **Empieza una tarea.** En la carpeta principal del proyecto, en la rama `develop`: `/do-git-issue-create "Crear la pantalla de login"`. Crea el issue, la rama `issue_nnn_...` y un worktree en `../issue_nnn_...`.
2. **Abre Claude en el worktree.** Todo lo que sigue, hasta cerrar el issue, se hace allí.
3. **Planifica con Opus.** `/do-plan ...` te va preguntando lo que no sabe y deja un `tareas.md` con checks. Si la tarea es grande, encadena planes: especificación, análisis, diseño y tareas.
4. **Aplica en una sesión nueva y con Sonnet.** `/do-plan-aplicar` te pregunta si lo aplica en esa sesión, en una [VM aislada](docs/AGENT-SANDBOX.md#aplicar-un-plan) o en [GitHub](docs/AGENT-CLOUD.md#aplicar-un-plan), hace las tareas, te ofrece abrir agent-progress (en GitHub, el progreso sale en el issue) y actualiza la wiki. Al acabar pasa todos los tests y repara lo que falle: lee en el resumen qué tests ha cambiado y cuáles propone borrar.
5. **Commitea lo que ha hecho el agente.** `/do-git-commit`. (Si lo has aplicado en GitHub, ya está commiteado en la rama del issue: tráelo al worktree con `git pull`.) Se commitea antes de corregir para que el paso 7 vea solo tus cambios.
6. **Revisa y corrige el código a mano.**
7. **Que la wiki aprenda de tus correcciones.** `/do-wiki-update` (solo ve tus correcciones, porque lo del agente ya está commiteado) y después `/do-git-commit`.
8. **Si al issue le falta algo**, vuelve al paso 3 con otro plan. Si `develop` ha avanzado y necesitas lo nuevo, antes lanza `/do-git-update`.
9. **Termina en la carpeta principal.** `/do-git-issue-close 34`: un solo commit en `develop`, issue cerrado, y worktree y rama borrados. Y vuelta al paso 1 con la tarea siguiente.
10. **Atajo con GitHub.** Si planificas en `develop`, sin crear antes el issue, y aplicas el plan en cloud, se crean solos el issue y su rama, sin worktree. Se termina igual, con `/do-git-issue-close`.
11. **Atajo para cambios pequeños.** Trabaja directamente en `develop`, en la carpeta principal, y lanza `/do-git-commit`: crea un issue por cada cambio, los commitea, hace push y los cierra.

## Git

Skills: [`do-git-issue-create`](skills/global/do-git-issue-create/SKILL.md), [`do-git-update`](skills/global/do-git-update/SKILL.md), [`do-git-commit`](skills/global/do-git-commit/SKILL.md) y [`do-git-issue-close`](skills/global/do-git-issue-close/SKILL.md).

Requisitos: `gh` (GitHub) o `glab` (GitLab) con la sesión iniciada (`gh auth login` o `glab auth login`; `do-git-update` no lo necesita) y la rama de desarrollo, que sale de `ramaPrincipalDesarrollo` en `agents.config.json` (por defecto `develop`; ver [`INSTALACION.md`](docs/INSTALACION.md#agentsconfigjson)).

`do-git-issue-create`, `do-git-update` y `do-git-issue-close` hacen el git de las ramas de issue con [`git-manager.sh`](git-manager/README.md), que deja el instalador y necesita bash 4 y git 2.38 o posterior.

`do-git-issue-create`, `do-git-commit` y `do-git-issue-close` te enseñan lo que van a hacer y esperan tu OK antes de tocar nada; `do-git-update` no pregunta antes. Si hay conflictos, los resuelve un subagente, te enseña una tabla de cómo lo ha hecho y te pregunta si continúas, abortas o cambias algo.

### `/do-git-issue-create "<descripción>"`

```text
/do-git-issue-create "Hay que crear una nueva pantalla de login"
```

- Se lanza en la **carpeta principal**, en la rama de desarrollo. Desde otra rama o desde un worktree se para.
- Te enseña el issue (título, problema y solución, y tipo) y la rama y el worktree que creará, y espera tu OK.
- Crea el issue, la rama `issue_<nnn>_<título_acortado>` y el worktree `../issue_<nnn>_<título_acortado>`, lanza `just setup` en él y sube la rama a `origin`.
- No toca la carpeta principal: la rama sale de lo último de `develop` en `origin`, así que tus cambios sin commitear y tus commits sin subir se quedan allí.
- El título del issue acabará siendo el mensaje del commit final, así que redacta bien la descripción.

### `/do-git-commit`

```text
/do-git-commit
/do-git-commit solo lo del exportador, es un fix
```

- Agrupa los cambios pendientes por funcionalidad o arreglo y te enseña una tabla con un commit por fila. Puedes decirle qué quieres commitear.
- **En el worktree de un issue** (o en una rama con número): hace los commits con solo la descripción, sin tipo ni número, y el push de la rama. **Nunca crea issues**. Es lo que usas en el paso 5 y en el 7.
- **En la carpeta principal, en `develop`** (el atajo): crea un issue por cada grupo, hace los commits `<tipo>(#nnn):<título>`, el push y cierra los issues.
- Si el push falla, hace `fetch` y `rebase` sobre `origin`.

### `/do-git-update`

```text
/do-git-update
```

- Trae a la rama actual lo último de `develop` y hace push de la rama.
- **En el worktree de un issue** lo hace con un merge normal, así los conflictos se resuelven en la rama del issue y no en `develop`. En la carpeta principal, en `develop`, hace un rebase.
- Exige que no haya nada pendiente de commitear: lanza antes `/do-git-commit`.

### `/do-git-issue-close [nnn]`

```text
/do-git-issue-close 34
```

- Se lanza en la **carpeta principal**, en `develop`. Sin número, te enseña los issues abiertos con worktree o con su rama en `origin` y te pregunta cuál.
- Si el trabajo se ha hecho en GitHub con agent-cloud y la rama solo está en `origin`, crea antes su worktree. Si el agente aún está trabajando en ella, se para y te avisa.
- La rama del issue tiene que estar toda commiteada.
- Junta todos los commits de la rama en uno solo en `develop` (`<tipo>(#nnn):<título del issue>`), hace push, cierra el issue y borra el worktree y la rama (también en `origin`). Los commits intermedios del issue desaparecen.
- Si `develop` ha avanzado, lo fusiona antes en la rama del issue.
- No toca los cambios sin commitear de la carpeta principal. Si los tiene, o tiene commits sin subir, su `develop` no se avanza y te avisa.

## Planes

Skills: [`do-plan`](skills/global/do-plan/SKILL.md), [`do-plan-aplicar`](skills/global/do-plan-aplicar/SKILL.md) y [`do-agent-progress`](skills/global/do-agent-progress/SKILL.md).

Los planes quedan en la carpeta `agents_plans/` del proyecto, una subcarpeta por tarea: `AAAAMMDD-HHMMSS-n-slug/`, donde `n` es el número del issue si estás en su rama (y `0` si no). Se commitean con el resto del proyecto.

### `/do-plan [tema]`

```text
/do-plan exportar el listado de alumnos a CSV
```

- Se lanza con **Opus** (si no lo usas, te lo dice y te pregunta). Investiga, te pregunta todo lo que no sabe y no toca el proyecto más que para escribir el plan; para probar cosas escribe en una carpeta temporal fuera del repositorio.
- Al empezar te pregunta si continúa el último plan o es uno nuevo. Los planes se **encadenan**: especificación, análisis, diseño y tareas, cada uno parte del anterior. Para algo pequeño basta un `tareas.md`.
- El plan acaba con tareas con check (`- [ ]`): cada una es una línea con una frase que dice qué se hace y, debajo, sin check, su explicación completa. Si son muchas, te propone repartirlas en **fases** (`tareas-001.md`, `tareas-002.md`...), cada una dejando el proyecto funcionando.
- Solo guarda el plan cuando le dices que sí. También sirve para pensar un tema sin guardar nada.
- **Después de planificar, abre una sesión nueva** para aplicarlo con `/do-plan-aplicar`.

### `/do-plan-aplicar`

```text
/do-plan-aplicar
```

- Se lanza en una **sesión nueva**.
- Busca solo el último plan sin aplicar y te pregunta si es ese.
- Te pregunta **dónde** aplicarlo. También puedes decirlo al lanzarlo: `/do-plan-aplicar en el sandbox`.
  - **Local**: en esa misma sesión, que tiene que usar **Sonnet** (si no, te lo dice y te pregunta).
  - **Sandbox**: lo aplica otro agente en una VM aislada, sobre tu misma carpeta y en una ventana nueva, donde ves lo que hace y contestas sus preguntas. Usa Sonnet, salvo que digas otro (`con opus`). Necesita [agent-sandbox](docs/AGENT-SANDBOX.md#aplicar-un-plan), solo en Linux; si no lo tienes, no te lo ofrece.
  - **Cloud**: lo aplica otro agente en GitHub Actions, sin que tu ordenador tenga que estar encendido. Trabaja en la rama del issue o, si lo lanzas desde `develop`, crea el issue y su rama. Todo tiene que estar commiteado y subido; si solo falta el plan, te ofrece subirlo. El progreso sale en el issue, que nunca se cierra solo. También usa Sonnet, salvo que digas otro. Necesita [agent-cloud](docs/AGENT-CLOUD.md#aplicar-un-plan), solo en GitHub.
- Hace cada tarea en un subagente y la marca con `✅` si sale bien o con `❌` si sale mal. Con un `❌` se para y no hace nada más. Para seguir, arregla lo que falla y deja la tarea otra vez en `- [ ]`.
- Con fases, las aplica todas seguidas y actualiza la wiki al acabar cada una. Si no hay fases, la wiki se actualiza al final.
- Para aplicar una sola fase, dale su fichero: `/do-plan-aplicar <carpeta del plan>/tareas-002.md`.
- Cuando no queda ninguna tarea sin hacer, deja junto al plan un `<plan>.aplicado.json` con el tiempo y los tokens de cada sesión (en local, aproximados; en el sandbox y en cloud, también el coste), y ya no te lo vuelve a proponer.
- Pasa los tests de lo que toca en cada tarea, y `just build` y `just test-offline-fast` al acabar cada fase. Si fallan, la última tarea de la fase queda en `❌` y se para.
- Cuando el plan queda aplicado, lanza [`/do-test-reparar`](#reparar-los-tests), que pasa todos los tests y repara lo que falle. El plan sigue aplicado aunque algo siga fallando; el resultado queda también en el `.aplicado.json`.
- Si el proyecto no tiene `justfile`, te avisa y lo aplica igual, pero los tests quedan sin comprobar.
- **No commitea**: eso lo haces tú con `/do-git-commit`. En cloud sí: los commits quedan en la rama del issue.

### `/do-agent-progress [plan]`

```text
/do-agent-progress
```

- `/do-plan-aplicar` te ofrece abrirlo, salvo en cloud; también puedes lanzarlo tú.
- Abre en una ventana de terminal nueva las barras de progreso del plan y de cada fase, y la tarea que se está haciendo. Solo lee los planes, no cambia nada.
- Sales de la ventana con `q`.
- Si usas herdr, además te avisa cuando el agente está bloqueado o parado.
- El skill solo elige el plan y lanza el comando `agent-progress.sh`, que deja instalado `agent-kit-install.sh` (siempre, también con `--solo-global`). Si no existe, lanza el instalador.

También puedes lanzarlo a mano desde cualquier carpeta; abre siempre una ventana nueva y vuelve:

```bash
agent-progress.sh agents_plans/<plan>/tareas.md
agent-progress.sh --refresco 3 agents_plans/<plan>/tareas.md   # refresca cada 3 s
agent-progress.sh --en-esta-terminal agents_plans/<plan>/tareas.md   # en esta terminal, sin ventana
```

En Windows, desde PowerShell o cmd, el comando es `agent-progress.cmd` (basta escribir `agent-progress`).

Sin entorno gráfico se ejecuta solo en la terminal actual. Dentro de herdr toma el panel de `HERDR_PANE_ID` (o `--panel ID`) para avisar del estado del agente. Más detalle en [`agent-progress/README.md`](agent-progress/README.md).

## Wiki

Skills: [`do-wiki-update`](skills/global/do-wiki-update/SKILL.md) y [`k-wiki`](skills/global/k-wiki/SKILL.md).

### `/do-wiki-update`

- Úsalo cuando, tras aplicar un plan, modificas a mano el código que escribió el agente. De cada corrección saca la regla general y la escribe en la wiki, para que el agente no repita el error.
- Mira los cambios sin commitear (por eso se commitea lo del agente antes de corregirlo).
- Te pregunta cuando no ve el motivo de una corrección.
- No cambia el código ni commitea: te lista el código que incumple la regla nueva, y el commit lo haces tú con `/do-git-commit`.

### `k-wiki`

No tienes que hacer nada con él: lo usa el agente solo, cuando necesita leer la wiki del proyecto o escribir en ella.

## Compilar, arrancar y probar: el `justfile`

Skill: [`k-just`](skills/global/k-just/SKILL.md).

- Cada proyecto tiene en su raíz un `justfile` con las recetas `setup`, `build`, `start`, `stop`, `info`, `reset-database-develop` y `test-<offline|online>-<fast|slow|long-running>`, sin argumentos. Los agentes compilan, arrancan y prueban el proyecto solo con ellas (`just build`, `just start`...).
- `just setup` instala todo lo que necesita la app, menos los runtimes (Java, Node...).
- `just reset-database-develop` borra los datos de la base de datos de desarrollo. Solo borra si la base de datos está en tu máquina y lleva dentro la marca de desarrollo; si no, falla sin tocar nada. Si la tuya ya existía, tienes que marcarla tú (en PostgreSQL, `COMMENT ON DATABASE app IS 'entorno=desarrollo'`).
- No tienes que hacer nada con el skill: lo usa el agente solo. Si el proyecto no tiene `justfile`, pídele que lo cree; parte de la plantilla de [`skills/global/k-just/plantilla/`](skills/global/k-just/plantilla/).
- Tus recetas propias van en `justfile.extension`; los agentes no lo usan ni lo cambian.
- Usa [`just`](https://github.com/casey/just) 1.59.0: lo instala `agent-kit-install.sh` (en Linux lo compila con `cargo`, que instala con `apt` si falta) y la VM de agent-sandbox ya lo trae.

## Reparar los tests

Skills: [`do-test-reparar`](skills/global/do-test-reparar/SKILL.md) y [`do-test-revisar`](skills/global/do-test-revisar/SKILL.md). El proyecto necesita su `justfile` (ver la sección anterior).

### `/do-test-reparar [plan]`

```text
/do-test-reparar
```

- `/do-plan-aplicar` lo lanza solo al acabar un plan. Lánzalo tú cuando falle la suite.
- Pasa `just build`, `test-offline-fast`, `test-offline-slow` y `test-online-slow`. Las recetas sin implementar se las salta y te lo dice.
- Repara lo que falla en **una sola pasada** y lo vuelve a pasar todo. Según la intención de los cambios (el plan, git), arregla el código, o actualiza, relaja o reescribe el test. Lo que no tiene claro no lo toca y te lo cuenta.
- **Nunca borra un test**: te propone cuáles borrar y por qué. Los que cambia los revisa otro agente, y los que rechaza se dejan como estaban.
- No pregunta nada ni commitea, y no pierde lo que tuvieras sin commitear.

### `/do-test-revisar [tests] [--plan <plan>]`

```text
/do-test-revisar
```

- Dice si los tests que se han cambiado siguen comprobando lo importante o si se han cambiado solo para que pasen. Sin argumentos mira los que tienen cambios sin commitear.
- Solo dictamina: no cambia nada ni ejecuta los tests. Lo usa `/do-test-reparar`, y puedes lanzarlo tú antes de commitear.

## Tests e2e

Skills: [`k-test-e2e`](skills/global/k-test-e2e/SKILL.md), [`do-test-e2e-depurar`](skills/global/do-test-e2e-depurar/SKILL.md), [`do-test-e2e-crear`](skills/global/do-test-e2e-crear/SKILL.md), [`do-test-e2e-reparar`](skills/global/do-test-e2e-reparar/SKILL.md) y [`do-test-reparar`](skills/global/do-test-reparar/SKILL.md).

Los tests e2e son de regresión, con Playwright, y los hacen los agentes: tú solo dices qué tiene que comprobar cada escenario. Cómo se hacen (formato, dónde va cada fichero, cómo se prepara un proyecto, las reglas de cada papel) lo cuenta [`k-test-e2e`](skills/global/k-test-e2e/SKILL.md), que el agente carga solo antes de tocar un test e2e; aquí solo está el flujo. El proyecto necesita su `justfile` (ver [Compilar, arrancar y probar](#compilar-arrancar-y-probar-el-justfile)).

Tres palabras, cada una con un solo significado: **escenario → guion → test**.

- **Escenario** (`ESC-nn`): lo que el usuario hace y espera ver. Lo escribes tú y es el contrato.
- **Guion** (`test-NNN-<slug>.guion.md`): lo que la app hace de verdad al recorrer un escenario, con los nombres reales de sus elementos. Lo escribe el agente.
- **Test** (`test-NNN-<slug>.spec.ts`): el test ejecutable de Playwright. Es lo único que se llama «test».

1. **Los escenarios son los `ESC-nn` de human-markdown.** Al planificar con `/do-plan`, los escenarios que van a ser tests e2e se escriben con el bloque `escenario` de human-markdown, en un `spec.md` o en un fichero de escenarios, y todos pasan a tests.
2. **Las fases de e2e van en el plan de tareas.** El plan de tareas acaba con una fase para depurar la app (un check por escenario) y otra para crear los tests (otro check por escenario). Los guiones y los tests de cada fichero de escenarios van en su propia carpeta. `/do-plan-aplicar` los hace como cualquier otra tarea y, al acabar, `do-test-reparar` pasa la suite entera.
3. **Cuando falla la suite**, lanza `/do-test-reparar`: pasa todos los tests del proyecto, no solo los e2e, y repara los que fallan. Cada e2e lo repara con `/do-test-e2e-reparar`.
4. **A mano, sin plan**, puedes lanzar los skills de uno en uno (se pierden el progreso y el retomar donde se quedó).

### `/do-test-e2e-depurar <escenarios> <ESC-nn> <.guion.md>`

- Recorre la app con `playwright-cli` siguiendo los pasos de un escenario y escribe su guion (`.guion.md`) con lo que la app hace de verdad.
- Si la app no hace lo que el escenario dice, arregla el código de la app (hasta 5 vueltas). Nunca cambia el escenario.

### `/do-test-e2e-crear <.guion.md>`

- Escribe el `.spec.ts` de un test a partir de su `.guion.md`, comprueba que sabe fallar y que es fiel al guion, y lo ejecuta junto a los demás de su carpeta (hasta 3 intentos). Nunca toca la app.

### `/do-test-e2e-reparar <.spec.ts>`

- Repara un test que falla: decide, por la intención de los cambios en git, si el fallo es del test (la funcionalidad cambió a propósito, exige algo que el escenario no pide o comprueba cómo está hecho el código) o de la app, y arregla lo que toque. En la duda no toca nada y te lo dice.

## Tests exploratorios: Bombadil

Skill: [`k-test-bombadil`](skills/global/k-test-bombadil/SKILL.md).

- `just test-online-long-running` lanza [Bombadil](https://github.com/antithesishq/bombadil): recorre la app al azar y comprueba en cada estado unas propiedades que tiene que cumplir siempre (ningún 5xx, nada en la consola con nivel error...). No hay casos que escribir ni mantener.
- No hay skills de acción: la especificación se escribe una vez por proyecto (`src/test/bombadil/spec.ts`, y una `spec-<rol>.ts` por cada flujo largo) y una violación se arregla como cualquier error. Pídele al agente que implemente la receta o que investigue una violación; él carga el skill.
- Las variables `VUELTAS`, `MINUTOS` y `SPECS` cambian cuánto explora y con qué specs: `SPECS=src/test/bombadil/spec-alumno.ts VUELTAS=1 MINUTOS=1 just test-online-long-running`.
- Para ver qué pasó en una violación: `pnpm exec bombadil browser inspect .run/bombadil/<vuelta>-trace.bin`.

## Herramientas por tecnología

No son parte del flujo de trabajo, sino herramientas: skills de terceros para usar una tecnología concreta. Se instalan en un proyecto con `agent-kit-install.sh --grupos ...` (ver [`INSTALACION.md`](docs/INSTALACION.md)). A medida que los agentes mejoran, dejan de hacer falta.

| Grupo | Skills | Instalar |
|---|---|---|
| [`java`](skills/java) | `java-spring-framework` | `agent-kit-install.sh --grupos java` |
| [`angular`](skills/angular) | `angular-developer`, `angular-material-developer` | `agent-kit-install.sh --grupos angular` |
| [`nestjs`](skills/nestjs) | `nestjs`, `nestjs-auth`, `nestjs-data`, `nestjs-feature`, `nestjs-production`, `nestjs-testing` | `agent-kit-install.sh --grupos nestjs` |

También hay una herramienta de Playwright, que está en todos los proyectos sin pedirla:

- [`playwright-cli`](skills/global/playwright-cli/SKILL.md): skill para que el agente maneje un navegador, pruebe páginas web y trabaje con tests de Playwright.

## Aplicaciones

- **human-markdown**: app en el navegador para revisar las especificaciones que escribe el agente y pedirle cambios. Mira [`HUMAN-MARKDOWN.md`](docs/HUMAN-MARKDOWN.md).
- **agent-sandbox**: ejecuta Claude Code u OpenCode dentro de una VM de usar y tirar, sobre un proyecto, y deja en una carpeta el estado, la respuesta final y el gasto. Solo en Linux x86_64. Mira [`AGENT-SANDBOX.md`](docs/AGENT-SANDBOX.md).
- **agent-cloud**: ejecuta Claude Code u OpenCode en GitHub Actions en la rama de un issue: se le pide con `/do-plan-aplicar`, con `agent-cloud.sh` o desde la web, sube los commits, los comprueba y lo cuenta en el issue. Solo en GitHub. Mira [`AGENT-CLOUD.md`](docs/AGENT-CLOUD.md).
