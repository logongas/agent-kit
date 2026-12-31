---
description: Cómo funciona el instalador del kit (lib/agent-kit-install.py y sus lanzadores) - sus opciones, qué exige, qué pregunta y en qué orden trabaja, los programas y cómo se instala cada uno, qué deja en la máquina y en cada proyecto, qué enlaces toca, --only-tools y cómo sabe que está en una VM o en GitHub Actions (sitio), --update y el hook post-merge, agents.config.json entero y quién lo lee, la limpieza de la Software Factory, Windows, cómo se añade un grupo, un skill, un agente o un .instalar.py, y cómo se prueba
---

# El instalador

El instalador deja el kit en la máquina de la persona y en cada proyecto: instala los programas que faltan, enlaza los
skills y agentes, y deja los comandos en `~/.local/bin`. Es un solo fichero, `/lib/agent-kit-install.py`: Python 3.8 o
posterior, sin dependencias ([ADR-01](ADR.md)). Cómo se instala y qué se contesta a cada pregunta, para quien usa el kit,
está en el [README](/README.md#instalar-agent-kit); esta página cuenta cómo está hecho.

Lo lanzan dos ficheros de la raíz, con los mismos argumentos. Los dos prueban `python3`, `python` y `py`, en ese orden:

| Lanzador | Dónde | Qué python elige |
|---|---|---|
| `/agent-kit-install.sh` | Linux y Git Bash | El primero que arranca. Si es anterior a la 3.8, lo dice el propio instalador y sale con 1 |
| `/agent-kit-install.cmd` | Windows (cmd y PowerShell) | El primero que es de la 3.8 o posterior |

## Opciones

```bash
agent-kit-install.sh                               # pregunta todo, enseña la lista y pide confirmación
agent-kit-install.sh --human-markdown              # la base y human-markdown
agent-kit-install.sh --agent-sandbox               # la base y agent-sandbox (solo Linux x86_64)
agent-kit-install.sh --agent-cloud                 # la base y agent-cloud en este proyecto (solo GitHub)
agent-kit-install.sh --all                         # la base y las tres; la que no se pueda, se avisa y se salta
agent-kit-install.sh --groups java,angular         # la base y esos grupos: sus skills y sus programas
agent-kit-install.sh --groups ""                   # quita los grupos del proyecto
agent-kit-install.sh --no-config                   # no crea agents.config.json
agent-kit-install.sh --only-tools                  # solo los programas (para una VM o GitHub Actions)
agent-kit-install.sh --update                      # solo pone al día los skills y comandos del kit
```

**La base** son los programas, los skills y agentes globales y los comandos del kit. Las **aplicaciones** son
human-markdown, agent-sandbox y agent-cloud: solo se instalan si se piden, si las lleva el config del proyecto o si ya
están en la máquina.

| Cómo se lanza | Qué hace |
|---|---|
| Sin opciones y con terminal | Pregunta todo, enseña la lista y pide confirmación |
| Con una aplicación, `--all` o `--groups` | No pregunta qué instalar: la base y lo pedido. Con terminal, sí ofrece los [pasos de la persona](#los-pasos-de-la-persona) |
| Sin opciones y sin terminal | Instala lo que dice `agents.config.json`. Si el proyecto no lo tiene, avisa, no lo crea y deja los enlaces como están |

- **Cuándo se toca el proyecto.** Nunca en `$HOME`. Con preguntas, si la persona dice que sí. Con `--agent-cloud`, `--all` o `--groups`, siempre. Con solo
  `--human-markdown` o `--agent-sandbox`, que son de la máquina, únicamente si la carpeta ya tiene `agents.config.json`.
- **Sin `--groups`**, una opción que pide algo deja como están los grupos enlazados.
- **`--no-config`** no es pedir nada: sola y con terminal, pregunta igual. Si el proyecto no tiene config, no se guarda nada.
- **`--only-tools`** solo admite `--groups`, y **`--update`** va sola.
- **Los nombres antiguos** (`--grupos` y `--con-*`, en `OPCIONES_ANTIGUAS`) ya no valen: para y dice el nuevo.
  `--solo-global`, el antiguo de `--update`, sí vale, sin salir en la ayuda, porque lo llaman los hooks ya instalados.

## Qué hace cada vez

`main()` prepara el `PATH`, mira [dónde está](#en-una-vm-o-en-github-actions) y, en Windows, [comprueba los
enlaces](#windows). Después, `instalar_todo()`:

1. **Exige lo que no instala** (`requisitos_que_faltan()`): git, su `user.name` y `user.email` (vale también
   `GIT_AUTHOR_NAME` y `GIT_AUTHOR_EMAIL`), y `claude` u `opencode`. Si falta algo, lo dice todo de una vez y sale con 1.
   No comprueba la versión de git, y [git-manager](../git-manager/arquitectura.md) necesita la 2.38.
2. **Decide todo** (`decidir()`), preguntando si hace falta, y lo enseña con los programas que faltan. Hasta aquí no ha
   tocado nada: si se cancela, sale con 1 sin cambios.
3. **Instala los programas** (`instalar_programas()`). Van antes que lo demás, porque lo demás los usa.
4. **Ofrece la sesión** de GitHub o GitLab. Va antes del proyecto porque la etiqueta de agent-cloud la necesita.
5. **Deja lo de la máquina** (`instalar_globales()` e `instalar_aplicaciones()`).
6. **Deja lo del proyecto** (`instalar_proyecto()`).
7. **Ofrece la sesión de Claude** y, si se ha pedido agent-sandbox, su `setup`.
8. **Acaba** (`resumen_final()`) diciendo si ha ido bien o qué no se ha podido instalar (entonces sale con 1), y con «Te
   queda por hacer».

Un programa que falla no para a los demás: queda en `FALLOS`. Al volver a lanzarlo solo se instala lo que falta.

### Lo que se escribe

La persona tiene que distinguir de un vistazo lo que hace el instalador, lo que ha ido mal y lo que tiene que hacer ella:

- **Lo que hace** va con `info()` dentro de un `paso()`, con `+` (nuevo), `~` (cambiado) o `-` (quitado). El título del paso
  solo sale si cambia algo; si no, queda en una línea, «✓ …: sin cambios».
- **Lo que va mal** va con `aviso()`, con `⚠` y por la salida de error. Al acabar se dice cuántos ha habido.
- **Lo que tiene que hacer la persona** no se escribe por el camino: se añade a `PENDIENTE` y sale lo último, numerado. Las
  órdenes van entre `` ` `` y una tarea puede tener más líneas, separadas con `\n`. Solo se apunta lo que falta de verdad, si
  se puede comprobar: `apuntar_commit()` mira en git qué ficheros del proyecto están sin commitear.

Los colores los ponen `pintar()`, por el signo con el que empieza la línea, y `color()`. Solo salen en una terminal: nunca con
la salida redirigida, con `NO_COLOR` ni con `TERM=dumb`.

### Los pasos de la persona

Los que necesitan que entre en sus cuentas se ofrecen uno a uno con `ofrecer()`, también si el instalador lleva opciones:

- la sesión de `gh` (o `glab`, en un proyecto de GitLab), si no la hay;
- la de Claude, si `claude auth status` dice que no hay sesión;
- `agent-sandbox.sh setup`, si se ha pedido agent-sandbox en esa ejecución
  ([cuándo](../agent-sandbox/implementacion/TEMA.md), en su página del instalador).

Lo que ya está hecho no se menciona. Lo que se salta, falla o no se puede preguntar sin terminal queda en `PENDIENTE`, la
lista «Te queda por hacer», y no cambia el código de salida. `apuntar_pendiente()` pone lo primero volver a entrar en la
sesión del ordenador (permisos de KVM y docker recién puestos) o abrir una terminal nueva (`~/.local/bin` no estaba en el
`PATH`). Nada de esto se hace con `--only-tools` ni con `--update`.

### El menú de grupos

`elegir_grupos()` es un menú de texto, igual en todos los sistemas: una lista numerada (`N) [x] grupo — 3 skills,
1 agente`). Se escriben los números de los que se quieren, separados por espacios o comas; Intro deja los marcados y `-`,
ninguno.

Salen marcados los de `agents.config.json`, no los que ya estén enlazados: un proyecto sin la clave del kit sale todo
desmarcado. Un grupo del config que ya no está en el kit se avisa y se quita.

Con el grupo `java`, y si el config no dice la versión, pregunta la de Java y propone la del JDK que haya. Las aplicaciones
solo se preguntan si no están ya en la máquina ni en el config; agent-cloud, en cada proyecto de GitHub que no lo lleve.

## Los programas

`programas_necesarios()` hace la lista. Cada uno es un `Programa`, con una función que dice si ya está y otra que lo
instala. El que ya está y vale no se toca, aunque haya una versión más nueva.

| Programa | Cuándo | Ya vale si | Cómo se instala en Linux |
|---|---|---|---|
| git | Solo con `--only-tools`; en las demás se exige | Está | `apt`, con sudo |
| `python3-venv` | En Linux, si falta el venv de agent-progress | Python tiene `ensurepip` | `apt`, con sudo |
| `gh` (en un proyecto de GitLab, `glab`) | Siempre | Está | En `~/.local`, la última versión |
| Node LTS | Siempre | Es la 22 o posterior y hay `npm` | En `~/.local` |
| `pnpm` | Siempre | Está | `npm install -g` |
| `just` 1.59.0 | Siempre | Responde a `--version` | En `~/.local` |
| Los de los [`.instalar.py`](#un-programa-que-necesita-un-skill), hoy `playwright-cli` | Skills globales y de los grupos | Lo dice `--check` | Lo hace el script (`playwright-cli`, con `npm`) |
| JDK (Temurin) y Maven 3.9.16 | Grupo `java` | JDK: la versión del config o posterior. Maven: está | En `~/.local` |
| Angular CLI | Grupo `angular` | Hay `ng` | `npm install -g` |
| NestJS CLI | Grupo `nestjs` | Hay `nest` | `npm install -g` |
| `herdr` | human-markdown | Está | Con su instalador, en `~/.local/bin` |
| docker, `sbx` y los grupos `kvm` y `docker` | agent-sandbox | Están, y la persona, en los grupos | Con el instalador de Docker y `usermod`, con sudo |

Los de las aplicaciones solo se miran si se piden o las lleva el config. Los de una que simplemente ya está en la máquina,
no.

- **En `~/.local`** ([ADR-02](ADR.md)): `instalar_paquete()` baja el paquete de su web oficial, comprueba su suma, lo deja
  en `${XDG_DATA_HOME:-~/.local/share}/agent-kit` y enlaza sus ejecutables en `~/.local/bin`. Si antes en el `PATH` hay
  otro con el mismo nombre, avisa.
- **Java**: se mira el JDK que usaría Maven, el de `JAVA_HOME` y, si no, el del `PATH`. Si el proyecto no dice la versión,
  vale cualquiera y, si no hay, se instala el 25. `JAVA_HOME` apunta al enlace fijo `agent-kit/jdk`, para que valga al
  cambiar de versión, y se añade a `~/.bashrc` y `~/.zshrc`. Si la persona ya tenía otro `JAVA_HOME`, no se toca y se avisa.
- **`npm`**: si no se puede escribir en su carpeta global (el Node de `apt`) o es la del Node del kit, lo global va en
  `~/.local`, con `NPM_CONFIG_PREFIX` (`preparar_npm()`). La heredan los `.instalar.py`.
- **sudo**: sin terminal se usa `sudo -n`, así que falla si pide contraseña.
- **Windows**: `gh`, `glab`, Node y el JDK van con `winget`; `just.exe` se baja (solo x86-64); Maven y `herdr`, a mano.
- **macOS**: `gh`, `glab`, Node, `just` y el JDK van a mano, porque solo se sabe qué bajar en Linux (`arquitectura()`), y
  git también con `--only-tools`, porque no hay `apt`. Los demás los instala.

## Qué deja en la máquina

| Qué | Función | Dónde se cuenta |
|---|---|---|
| Los skills de `skills/global/` en `~/.claude/skills` y los agentes de `agents/global/` en `~/.claude/agents` | `instalar()` | [Qué enlaces toca](#qué-enlaces-toca) |
| El hook `post-merge` del kit | `instalar_hook_post_merge()` | [`--update`](#--update-y-el-hook-post-merge) |
| `agent-kit-install.sh`, y `~/.local/bin` en el `PATH` (`~/.bashrc` y `~/.zshrc`, los que existan) si no estaba | `instalar_comando_propio()` | |
| `agent-progress.sh` y su venv con Rich | `instalar_agent_progress()` | [agent-progress](../agent-progress/arquitectura.md#rich-y-el-venv) |
| `github-issue.sh` y `github-kanban.sh` | `instalar_github()` | [github](../github/arquitectura.md) |
| `git-manager.sh` y `git-clone.sh` | `instalar_git_manager()` | [git-manager](../git-manager/arquitectura.md) |
| `human-markdown.sh` y el hook `pre-commit` del kit, si se instala | `instalar_human_markdown()` | [human-markdown](../human-markdown/comun/arquitectura.md) |
| `agent-sandbox.sh`, si se instala | `instalar_agent_sandbox()` | [agent-sandbox](../agent-sandbox/implementacion/TEMA.md), en su página del instalador |
| `agent-cloud.sh`, si se instala | `instalar_agent_cloud()` | [agent-cloud](../agent-cloud/instalacion.md) |

Los comandos son enlaces en `~/.local/bin` a los lanzadores del kit. No se copia nada: por eso no se puede mover ni borrar
la carpeta del kit. OpenCode también lee `~/.claude/skills` y `.claude/skills`, así que no hay que configurarle nada para
los skills.

**Una aplicación está instalada** si su comando de `~/.local/bin` apunta al kit, aunque el enlace esté roto
(`app_instalada()`). Desde entonces se pone al día en cada ejecución, también con `--update`, sin repetir su opción. Donde
no se puede (agent-sandbox fuera de Linux x86_64, agent-cloud en un proyecto de GitLab), avisa y no la instala. Además sale
con 1 si se pidió con su propia opción; con `--all` o desde el config, no.

También limpia lo que dejaron versiones anteriores:

- El servidor MCP `playwright-test` de `~/.claude.json` (`quitar_mcp_antiguo()`).
- **La Software Factory**, que ya no está en el kit (`limpiar_software_factory()`). Borra `~/.local/bin/software-factory`,
  si es un enlace al kit, y `engine` y `engine.version` de `~/.local/share/software-factory`. De las factorías, las
  configuraciones (llevan un token), los servicios de systemd del usuario y la imagen de Docker solo avisa, con la orden para
  quitarlos.

### Qué enlaces toca

Los skills y agentes se enlazan, no se copian: al editar uno en el kit se ve al momento en todos los proyectos. Solo hay que
volver a lanzar el instalador en un proyecto cuando se añade o se borra un skill o agente de uno de sus grupos.

- `instalar()` deja en la carpeta los enlaces de los grupos que tocan y quita los demás **enlaces que apuntan al kit**, como
  los de un skill borrado.
- Una carpeta o un fichero real, o un enlace a otro sitio, con el nombre de un skill se deja como está y se avisa.
- En los comandos de `~/.local/bin`, un fichero real se respeta y se avisa, pero un enlace a otro sitio se rehace
  (`enlazar_lanzador()`).

## Qué deja en el proyecto

`instalar_proyecto()`, en la carpeta desde la que se lanza:

1. Crea `agents.config.json` si no lo tiene, con lo contestado o, con opciones, con los valores por defecto.
2. Enlaza en `.claude/skills` y `.claude/agents` los grupos elegidos y quita los enlaces de los demás.
3. Apunta esos enlaces en el `.gitignore` de la raíz del repositorio, en un bloque entre marcas (`actualizar_exclude()`):
   apuntan a rutas de esa máquina. El `.gitignore` se commitea, así nadie los sube por error. Si uno ya estaba commiteado,
   avisa. Si una versión anterior dejó el bloque en `.git/info/exclude`, lo quita de allí.
4. Si lleva agent-cloud, copia sus ficheros, sin pisar ninguno, y crea la etiqueta
   ([agent-cloud](../agent-cloud/instalacion.md)).
5. Guarda en el config los grupos, las aplicaciones y la versión de Java.
6. Crea la carpeta de la wiki, con un `index.md` que solo tiene el título, y la de los planes, con un `.gitkeep`, si no
   existen.

El worktree de un issue no necesita el instalador: `/do-git-issue-create` le copia los enlaces de los grupos.

## `--update` y el hook `post-merge`

`--update` (`actualizar()`) pone al día lo del kit en la máquina y las aplicaciones ya instaladas. No instala programas (si
falta alguno de la base, avisa), no pregunta, no exige los requisitos y no lee ni toca ningún proyecto.

El hook `post-merge` del kit la lanza después de cada `git pull`. Lo pone cualquier ejecución que deje lo de la máquina, si
el kit tiene `.git/hooks` (en un worktree del kit no). Si ya hay un hook, solo lo cambia cuando es uno de los que puso el
kit antes (`HOOKS_POST_MERGE_ANTIGUOS`). A mano, `--update` solo hace falta si se rompe o falta un enlace: por ejemplo, una
instalación tan antigua que su hook llama a `bin/agent-kit-install.sh`, que ya no existe.

## En una VM o en GitHub Actions

`--only-tools` (`instalar_solo_programas()`) prepara una máquina de usar y tirar, sin preguntar nada: solo los programas de
la base y los de los grupos, los de `--groups` o, sin ella, los del `agents.config.json` de la carpeta. No deja skills ni
comandos ni toca el proyecto, y no exige tener git configurado ni un agente ([ADR-03](ADR.md)). La usan:

- la [plantilla de la VM](../agent-sandbox/implementacion/TEMA.md) de agent-sandbox:
  `agent-kit-install.sh --only-tools --groups java,angular,nestjs`;
- `agent-cloud-preparar`, la preparación de [agent-cloud](../agent-cloud/arquitectura.md) en cada proyecto:
  `agent-kit-install.sh --only-tools`.

En GitHub Actions deja además `~/.local/bin` y `JAVA_HOME` para los pasos siguientes (`GITHUB_PATH` y `GITHUB_ENV`).

**`sitio()`** dice dónde está, y allí siempre actúa así, aunque no lleve `--only-tools`:

| Sitio | Cómo lo sabe |
|---|---|
| `sandbox` | El fichero `/etc/agent-kit-sitio` de la imagen de agent-sandbox, o `AGENT_KIT_SITIO=sandbox` |
| `cloud` | `AGENT_KIT_SITIO=cloud` o `GITHUB_ACTIONS=true` |

Si se le pide una aplicación, lo dice y sale con 1 sin tocar nada; `--update` no hace nada y sale con 0. Una imagen anterior
a ese fichero se rehace con `agent-sandbox.sh setup`.

## `agents.config.json`

Los skills necesitan este fichero en la raíz del proyecto, y se commitea:

```json
{
    "repositorio": "gitlab",
    "ramaPrincipalDesarrollo": "develop",
    "wiki": "agents_wiki",
    "planes": "agents_plans",
    "logongas/agent-kit": {
        "grupos": ["java", "angular"],
        "aplicaciones": ["human-markdown"],
        "java": "25"
    }
}
```

| Clave | Qué es | Lo que propone el instalador |
|---|---|---|
| `repositorio` | `github` o `gitlab` | `github` si la URL de `origin` lo contiene; si no, o sin `origin`, `gitlab` |
| `ramaPrincipalDesarrollo` | La rama donde acaba el trabajo y de la que salen las de los issues | `develop`; si no existe, la rama por defecto de `origin` |
| `wiki` | La carpeta de la wiki | `agents_wiki` |
| `planes` | La carpeta de los planes | `agents_plans` |
| `logongas/agent-kit` | Lo que el proyecto lleva del kit. Opcional | Lo rellena él |

Si faltan, los skills usan `develop`, `agents_wiki` y `agents_plans`.

La clave **`logongas/agent-kit`** existe porque los enlaces de los grupos no están en git: es lo que dice qué lleva el
proyecto al clonarlo en otra máquina. La leen el instalador y agent-cloud (`/agent-cloud/lib/instalar-skills.sh`), no los
skills.

- `grupos`: los del menú o los de `--groups`.
- `aplicaciones`: las que ya tenía más las que se piden, solo `human-markdown` y `agent-cloud`. Las que solo están en la
  máquina no se añaden. agent-sandbox nunca se guarda y, si alguien la pone, se quita
  ([ADR-15 de agent-sandbox](../agent-sandbox/ADR.md)). No hay opción para quitar una: se edita el JSON.
- `java`: la versión del JDK, esa o una posterior. Se pregunta con el menú; con opciones se pone a mano.

Reglas del fichero:

- **Cada clave de la raíz va en una línea** (`"clave": "valor"`), porque `/human-markdown/lib/pre-commit`,
  `/git-manager/lib/common.sh` y `/agent-cloud/lib/orden.sh` leen `ramaPrincipalDesarrollo` con `sed`.
- El instalador no cambia los valores de un config que ya existe. Lo reescribe con el módulo `json` (4 espacios, el mismo
  orden y su clave al final si es nueva), y solo si algo cambia.
- Si no es un JSON válido, o la clave del kit no tiene la forma esperada, lo dice y para sin tocar nada.

El instalador no pone ninguna plantilla de wiki. Cómo se lee y se escribe lo dice el skill `k-wiki`, y su descripción ya
dice cuándo cargarlo: el `AGENTS.md` del proyecto no tiene que nombrarla. Los planes son de `do-plan` y `do-plan-aplicar`
([Aplicar un plan](../planes/TEMA.md)).

## Windows

Funciona todo el kit menos agent-sandbox. El código es el mismo que en Linux; lo distinto está en las ramas `es_windows()`.

- **Requisitos**: Git for Windows, que da Git Bash ([ADR-04](ADR.md)); Modo de desarrollador (Configuración → Sistema →
  Para programadores), para los enlaces simbólicos ([ADR-05](ADR.md)); Python 3.8 o posterior; y `winget`, para los
  programas que falten.
- **Clonar**, con enlaces simbólicos y rutas largas (`human-markdown/lib/app` lleva miles de ficheros en `node_modules`), e
  instalar:

  ```powershell
  git clone -c core.symlinks=true -c core.longpaths=true https://github.com/logongas/agent-kit.git
  <kit>\agent-kit-install.cmd
  ```

- **Comprobaciones** (`comprobar_windows()`), antes de hacer nada: que se puede crear un enlace, probándolo; que el kit
  tiene `core.symlinks=true`; y que un enlace del kit lo es de verdad. Si algo falla, explica cómo arreglarlo y sale con 1.
  Si solo falta `core.longpaths`, avisa y sigue.
- **Comandos**, en `%USERPROFILE%\.local\bin`:
  - `agent-kit-install.cmd`, `agent-progress.cmd` y, si se instala, `human-markdown.cmd`, para PowerShell y cmd. Son
    ficheros mínimos que llaman por su ruta absoluta al `.cmd` del kit: uno enlazado buscaría `lib\` (`%~dp0`) junto al
    enlace y no en el kit. Uno que no es del kit se respeta (`escribir_cmd()`).
  - `just.exe`.
  - Los enlaces a todos los `.sh`, para Git Bash. Las órdenes de github, de git-manager y `agent-cloud.sh` son de bash y no
    tienen `.cmd`.
- **`PATH`**: esa carpeta se añade al `Path` del usuario (`HKCU\Environment`), así que hay que abrir una terminal nueva.
  No se toca `~/.bashrc`.
- **El venv de agent-progress** queda en `%USERPROFILE%\.local\share\agent-progress\venv`, y su `.cmd` usa ese python.
- **Los skills**: sus órdenes son de bash y van con la herramienta Bash de Claude Code, no con PowerShell. Cada `SKILL.md`
  con órdenes de bash lo dice al principio. Las que usan Python buscan `python3`, `python` o `py`.
- **Los hooks** del kit (`post-merge` y `pre-commit`) los lanza Git for Windows con su `sh`.
- **Fin de línea**: `/.gitattributes` fuerza LF en todo el repositorio menos `human-markdown/lib/app`, para que los scripts
  de bash no lleguen con CRLF. Los `.cmd` van con CRLF, porque con LF `cmd.exe` falla al saltar a las etiquetas.

Los tests simulan Windows; no hay ninguna prueba en uno de verdad.

## Añadir un grupo, un skill o un agente

- **Un grupo** es una carpeta en `skills/`, en `agents/` o en las dos. Si está en las dos, se pregunta una sola vez y se
  instalan sus skills y sus agentes. No hay que tocar el instalador, salvo que necesite programas propios: van en
  `programas_necesarios()`.
- **Un skill** es una carpeta con su `SKILL.md`. **Un agente** es un fichero `.md`; el `AGENTS.md` de la carpeta es
  documentación y no cuenta (`elementos()`).
- **Un skill de terceros** se copia entero y no se edita ([de dónde sale cada uno](../skills-de-terceros.md)).
- **Un nombre repetido** en dos grupos, o en un grupo y en `global`, se avisa.
- Tras añadirlo o borrarlo en `global/`, basta `--update`. En otro grupo, hay que volver a lanzar el instalador en los
  proyectos que lo usan.

### Un programa que necesita un skill

Si un skill o un agente necesita algo instalado en el ordenador, se pone a su lado un `<nombre>.instalar.py`, como
`/skills/global/playwright-cli.instalar.py`:

- Con `--check` no instala nada: sale con 0 si ya está y con otro código si falta.
- Sin argumentos, lo instala, y sale con otro código que 0 si no puede.

El instalador lo trata como un programa más (`programas_de_skills()`). Si varios comparten script, con enlaces a él, cuenta
una vez.

## Pruebas

- **Los tests**, en `/bin/tests/test_agent_kit_install.py`, usan un kit falso y un `HOME` temporal, sin red. Se lanzan con
  `just test-offline-fast` o solos:

  ```bash
  python3 -m unittest discover -s bin/tests
  ```

- **En una máquina recién instalada**, `/bin/tests/vm/probar.py`, a mano al cambiar el instalador
  ([cómo](../index.md#el-instalador-en-una-máquina-nueva)).
- **Al cambiar una pregunta** o cómo se escribe algo que sale en ellas hay que rehacer [las capturas](../index.md#las-capturas-de-la-documentación) del README.
