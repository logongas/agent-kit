---
description: Reorganizar bin/, agent-progress/, github/, agent-sandbox/ y human-markdown/ para que en su raíz solo estén los comandos (bash .sh y .cmd), README, AGENTS.md, tests/ y example/, y la implementación en lib/; renombrar agent-progress y human-markdown a .sh (y sus skills), quitar el .ps1 del instalador y enlazar siempre las órdenes de github.
---

# Carpetas de herramientas: comandos en la raíz e implementación en lib/

Reorganizar las carpetas del kit que tienen órdenes públicas. Al entrar en una, lo primero que se
ve es el comando que hay que lanzar (en Linux y en Windows), y los detalles de implementación están
dentro de `lib/`.

## Intención

Ahora mismo, en cada herramienta, el comando está escondido en `bin/` y la implementación está
mezclada en la raíz. En `agent-progress/`, por ejemplo, los `.py` están en la raíz junto a
`README.md` y el comando está en `bin/agent-progress`. Quien entra en la carpeta no ve a simple
vista qué se lanza y se distrae con los detalles. El usuario quiere que la raíz de cada carpeta diga
claramente qué hace: el comando (uno por sistema), su documentación, sus tests y sus ejemplos. Todo
lo demás va en `lib/`.

De paso:
- El instalador pierde el `.ps1`: en Windows basta un `.cmd`, como en Linux basta el `.sh`.
- Los `.cmd` de Windows pasan a estar en el repositorio, a la vista. Antes solo los generaba el
  instalador en `~/.local/bin`.
- El instalador enlaza siempre las órdenes de github. Antes había que enlazarlas a mano.
- Todos los comandos bash del kit acaban en `.sh`, por coherencia: `agent-progress` pasa a
  `agent-progress.sh` y `human-markdown` a `human-markdown.sh`. Eso cambia también los skills que
  los lanzan.

Al acabar, todo funciona igual que antes (instalador, hooks, tests), con los comandos
`agent-progress.sh` y `human-markdown.sh`. Las instalaciones que ya existen se arreglan solas al
relanzar el instalador, también desde el hook `post-merge`:
- los enlaces de `~/.local/bin`, incluido el cambio de nombre: se crea el `.sh` y se quita el
  enlace antiguo sin extensión;
- los `.cmd`;
- el hook `pre-commit` de human-markdown.

## Contexto

- **Carpetas afectadas** (software-factory **no**):
  - `bin/`: el instalador.
  - `agent-progress/`
  - `github/`
  - `agent-sandbox/`
  - `human-markdown/`
- **Cómo encuentran hoy los lanzadores su código**: todos usan `readlink -f "${BASH_SOURCE[0]}"`
  y suben un nivel desde `bin/`.
  - `agent-progress/bin/agent-progress:13`: `APP=.../..`.
  - `github/bin/github-issue.sh:11` y `github-kanban.sh:18`: `root=dirname dirname` y después
    `source "$root/lib/common.sh"`.
  - `agent-sandbox/bin/agent-sandbox.sh:6,11`: `raiz=dirname dirname`,
    `PYTHONPATH=$raiz` y `python -m agent_sandbox`.
  - `human-markdown/bin/human-markdown:16`: `APP=${HUMAN_MARKDOWN_APP:-.../../app}`, y lanza
    `$APP/back/dist/cli.js`.
  - `bin/agent-kit-install.sh`: lanza `agent-kit-install.py` de su misma carpeta.
  - `bin/agent-kit-install.py:66`: `KIT = Path(__file__).resolve().parent.parent`.
- **Instalador** (`bin/agent-kit-install.py`), rutas fijas:
  - `instalar_agent_sandbox` (l. 572): `agent-sandbox/bin/agent-sandbox.sh`.
  - `instalar_human_markdown` (l. 600): `human-markdown/bin/human-markdown`.
  - `HOOK_PRE_COMMIT` (l. 76-80) y l. 626-627: `human-markdown/bin/pre-commit`.
  - `cmd_human_markdown` (l. 796): `human-markdown\app\back\dist\cli.js`.
  - `cmd_agent_progress` (l. 800-813): `agent-progress\progreso.py` y la ruta absoluta del venv.
  - `preparar_venv_agent_progress` (l. 1013): `agent-progress/requirements.txt`.
  - `instalar_agent_progress` (l. 1031): `agent-progress/bin/agent-progress`.
  - `cmd_instalador` (l. 784-788): `powershell ... -File bin\agent-kit-install.ps1`.
  - `instalar_comando_propio_windows` (l. 917-921).
  - `comprobar_windows` (l. 732) mira el enlace
    `skills/global/k-human-markdown/references/ejemplo-spec.md`.
  - `escribir_cmd(dest, lineas, marca)` (l. 827-852) solo rehace un `.cmd` que ya existe si
    contiene la `marca`. Si no, lo deja y avisa. Las marcas actuales son:
    - `agent-kit-install.ps1`
    - `human-markdown\app\back\dist\cli.js`
    - `agent-progress\progreso.py`
- **Enlaces ya instalados que quedan rotos tras mover**: `app_instalada` (l. 406-414) usa
  `realpath`, que no es estricto, así que reconoce como del kit un enlace roto que apunta dentro
  del kit. `enlazar_lanzador` lo rehace. agent-progress se enlaza siempre. Por tanto los enlaces de
  `~/.local/bin` se arreglan solos. **El hook `pre-commit`** no: el instalador solo lo escribe si
  no existe, y el hook lanza `human-markdown/bin/pre-commit` solo si existe
  (`[ ! -x "$script" ] || exec`), así que tras mover dejaría de recompilar sin avisar.
- **Tests del instalador** (`bin/test_agent_kit_install.py`):
  - La l. 27 apunta a `agent-kit-install.py` en su misma carpeta.
  - Las l. 101, 132 y 144 copian el instalador a `kit/bin/` y lo lanzan desde allí.
  - Las l. 108-111 y 1302 construyen el kit falso con las rutas `*/bin/*`.
  - Hay muchos `assertEnlace(...)` con destino `kit/<carpeta>/bin/<cmd>`: l. 699, 729, 751…
    1750, 1355-1456.
  - Las l. 1627-1764 cubren los `.cmd`, y las l. 1888-1901 el enlace `ejemplo-spec.md`.
- **Tests de cada herramienta**:
  - `agent-progress/tests/test_*.py`: `APP = parent.parent`, `sys.path` y
    `EXAMPLE = APP/"example"/"tareas.md"`.
  - `github/tests/fakegh.py:36-38`: `BIN_DIR = ../bin`.
  - `github/tests/test_common.py:715-717` hace `source ../lib/common.sh`.
  - `github/tests/fakes/common-driver.sh:29,33`.
  - `github/tests/e2e.sh:77-78`: `../bin/*.sh`.
  - `agent-sandbox/tests/_path.py:10`: `RAIZ` va a `sys.path`.
  - `agent-sandbox/tests/test_cli.py:12`: `RAIZ/bin/agent-sandbox.sh`.
  - `agent-sandbox/tests/it/_itpath.py`: `RAIZ` y `KIT`.
  - `agent-sandbox/agent_sandbox/template.py:48-50`: busca `template/` al lado del paquete, así
    que vale si los dos van juntos a `lib/`.
- **human-markdown**:
  - `bin/compilar-app`:
    - l. 15-16: `HM=<bin>/..` y `RAIZ=dirname HM`.
    - l. 30-33: `$HM/back` y `$HM/front`.
    - l. 39: excluye `':!human-markdown/app'`.
    - l. 50-65: copia a `app/back`.
  - `bin/pre-commit`: mira `human-markdown/back` y `human-markdown/front`, lanza
    `human-markdown/bin/compilar-app --indice` y hace `git add -A -f -- human-markdown/app`.
  - `front/angular.json:23` (`../back/public`) y las rutas de `back/src` son relativas entre ellas,
    así que siguen valiendo si `back/` y `front/` se mueven juntos.
  - `.gitattributes:4`: `human-markdown/app/** -text -diff linguist-generated`.
  - `skills/global/k-human-markdown/references/ejemplo-spec.md` es un enlace de git a
    `../../../../human-markdown/back/test/fixtures/banco-cuentas/spec.md`.
  - `.claude/skills/do-human-markdown-desarrollar/SKILL.md` nombra
    `human-markdown/{app,front,back,bin/compilar-app}` (l. 9-60).
- **Quién lanza los comandos que cambian de nombre**:
  - `agent-progress` lo lanzan `skills/global/do-agent-progress/SKILL.md` (l. 9 y 32) y lo nombra
    `skills/global/do-plan-aplicar/SKILL.md` (l. 172-175).
  - `human-markdown` lo lanzan `skills/global/k-human-markdown/SKILL.md` (l. 27-111, unas 10
    veces), `skills/global/k-human-markdown/references/formato.md`,
    `skills/global/do-plan/SKILL.md` (`human-markdown build`) y
    `.claude/skills/do-human-markdown-desarrollar/SKILL.md`.
  - Además aparecen en `AGENTS.md`, `INSTALACION.md`, `HUMAN-MARKDOWN.md`,
    `human-markdown/README.md`, `agents_wiki/human-markdown/comun/arquitectura.md` y
    `agents_wiki/agent-sandbox/{ADR,implementacion/instalador}.md`.
  - `app_instalada(nombre)` (l. 406-414) mira `~/.local/bin/<nombre>`, y `resolver_aplicaciones`
    (l. 694-696) la llama con el nombre de la aplicación, `human-markdown`. Con el nombre nuevo
    del enlace hay que mirar `human-markdown.sh` y también el enlace antiguo `human-markdown`,
    para reconocer las instalaciones que ya existen (como ya se hace con `LANZADOR_AGENT_SANDBOX`).
- **github**: el instalador no lo instala. Su `README.md:40` dice que se enlacen a mano
  `github-issue.sh` y `github-kanban.sh` en `~/.local/bin`. Ningún skill los usa.
- **software-factory queda fuera**: su ejecutable es el Engine de la release de GitHub, no algo de
  esta carpeta. Además es un módulo Go (`go:embed`, `.goreleaser.yaml` y el workflow de release
  con `workdir: software-factory`).
- Las rutas antiguas aparecen también en `AGENTS.md`, `INSTALACION.md`, `README.md`,
  `HUMAN-MARKDOWN.md`, `AGENT-SANDBOX.md`, los `README.md` de cada carpeta y la wiki
  (`agents_wiki/{agent-progress,github,agent-sandbox,human-markdown}/**` e `index.md`). En total
  son unas 100 menciones.

## Estructura final

```
bin/
├── agent-kit-install.sh        ← Linux / Git Bash (sin cambios de sitio)
├── agent-kit-install.cmd       ← Windows (nuevo; sustituye a agent-kit-install.ps1)
├── lib/agent-kit-install.py
└── tests/test_agent_kit_install.py

agent-progress/
├── agent-progress.sh           ← bash (antes bin/agent-progress)
├── agent-progress.cmd          ← Windows (nuevo)
├── README.md
├── AGENTS.md
├── example/                    ← plan de ejemplo
├── tests/
└── lib/  progreso.py ventana.py extraer.py pintar.py agente.py requirements.txt screenshot.png

github/
├── github-issue.sh
├── github-kanban.sh
├── README.md
├── tests/
└── lib/  common.sh

agent-sandbox/
├── agent-sandbox.sh
├── README.md
├── tests/                      ← con it/, fakes/, data/
└── lib/  agent_sandbox/ template/

human-markdown/
├── human-markdown.sh           ← bash (antes bin/human-markdown)
├── human-markdown.cmd          ← Windows (nuevo)
├── README.md
└── lib/  back/ front/ app/ compilar-app pre-commit
```

- Todos los comandos bash acaban en `.sh` (software-factory aparte).
- Los `.cmd` no cambian de nombre: `agent-progress.cmd` y `human-markdown.cmd`, como
  `agent-kit-install.cmd`, así que en PowerShell y cmd se escribe `agent-progress` y
  `human-markdown`.
- Los skills usan los nombres `.sh`. En Windows se ejecutan con Git Bash, donde el instalador deja
  los enlaces `.sh` en `~/.local/bin`.
- github no tiene `.cmd`: sus órdenes son de bash y en Windows se usan desde Git Bash.
- agent-sandbox no tiene `.cmd`: solo funciona en Linux x86_64.
- Los tests de human-markdown siguen dentro de `lib/back` y `lib/front`, porque son parte de esos
  proyectos Nest y Angular.

**Los `.cmd` del repositorio y los de `~/.local/bin`**:
- Un `.cmd` no se puede enlazar: `%~dp0` sería `~/.local/bin`. Por eso el instalador escribe en
  `~/.local/bin` un `.cmd` mínimo, con la ruta absoluta, que llama al del kit:
  `@"<kit>\agent-progress\agent-progress.cmd" %*`, como última línea.
- Los `.cmd` del kit encuentran su `lib\` con `%~dp0`.
- `escribir_cmd` tiene que reconocer como suyos tanto el `.cmd` antiguo (marca antigua) como el
  nuevo, para rehacerlo. Se cambia para que acepte una lista de marcas.

**Enlaces con el nombre antiguo**: el instalador tendrá una función (en la fase 2, y se reutiliza
en la 5) que quita `~/.local/bin/<nombre antiguo>` si es un enlace que apunta al kit, aunque esté
roto, y lo dice (`  - agent-progress (ahora agent-progress.sh)`). Si no es un enlace, o apunta
fuera del kit, no se toca.

## Fases

1. [Fase 1 · bin/ del kit](tareas-001.md): `agent-kit-install.py` pasa a `bin/lib/` y sus tests a
   `bin/tests/`. Entra `bin/agent-kit-install.cmd` y se quita el `.ps1`. `escribir_cmd` acepta
   varias marcas.
2. [Fase 2 · agent-progress](tareas-002.md): `agent-progress.sh` y el `.cmd` en la raíz, `lib/`,
   `tests/` y `example/`. El instalador enlaza `agent-progress.sh` y quita el enlace antiguo, y
   los skills lanzan `agent-progress.sh`.
3. [Fase 3 · github](tareas-003.md): los `.sh` en la raíz y `common.sh` en `lib/`. El
   instalador los enlaza siempre en `~/.local/bin` y avisa si falta `gh`.
4. [Fase 4 · agent-sandbox](tareas-004.md): `agent-sandbox.sh` en la raíz, y `agent_sandbox/` y
   `template/` en `lib/`.
5. [Fase 5 · human-markdown](tareas-005.md):
   - `human-markdown.sh` y el `.cmd` van a la raíz, y `back/`, `front/`, `app/`, `compilar-app` y
     `pre-commit` a `lib/`.
   - El instalador enlaza `human-markdown.sh` y quita el enlace antiguo.
   - Los skills lanzan `human-markdown.sh`.
   - El instalador migra el hook `pre-commit` ya instalado.
   - Se actualizan `.gitattributes`, el enlace `ejemplo-spec.md` y el skill
     `do-human-markdown-desarrollar`.

Los ficheros se mueven con `git mv`, para conservar la historia.

## Decisiones

- **Nombre `lib/`**: lo propuso el usuario. `github/` ya lo usaba con ese sentido. `src` no encaja
  con tests, ejemplos ni la app compilada.
- **En la raíz**: los comandos (uno por sistema), `README.md`, `AGENTS.md` si lo hay, `tests/` y
  `example/`. Los tests y los ejemplos quedan fuera de `lib/` porque el usuario lo prefiere así,
  como es habitual.
- **`.cmd` en el repositorio** para lo que funciona en Windows (instalador, agent-progress,
  human-markdown), y en `~/.local/bin` un `.cmd` mínimo que lo llama. Así, quien entra en la
  carpeta ve el comando de Windows.
- **Todos los comandos bash acaban en `.sh`**: `agent-progress` pasa a `agent-progress.sh` y
  `human-markdown` a `human-markdown.sh`, por coherencia con `agent-kit-install.sh`,
  `agent-sandbox.sh` y `github-*.sh`. Los skills cambian con ellos. Los `.cmd` conservan el
  nombre sin `.sh`. El instalador quita los enlaces antiguos. **Candidata a ADR** (va dentro del
  de la regla de carpetas).
- **Se quita `agent-kit-install.ps1`**: un `.cmd` busca python igual de bien y funciona en cmd y en
  PowerShell sin `-ExecutionPolicy Bypass`, así que queda un lanzador por sistema.
  **Candidata a ADR** (reescribe «El instalador es Python» en `AGENTS.md`).
- **software-factory no se reorganiza**: su ejecutable es la release de GitHub, no algo de esta
  carpeta.
- **github se instala siempre**, como agent-progress: sin `--con-*`, sin entrada en
  `agents.config.json`, también con `--solo-global` y desde `post-merge`. En Windows solo los
  enlaces `.sh` para Git Bash. Si falta `gh`, se avisa y se enlaza igual.
- **El hook `pre-commit` lo migra el instalador**: si contiene `human-markdown/bin/pre-commit`, lo
  cambia por `human-markdown/lib/pre-commit` y lo dice.
- **Los planes antiguos de `agents_plans/` no se tocan**. La wiki y los docs sí se actualizan.
- **Regla de carpetas: candidata a ADR** en la sección «Decisiones» de `AGENTS.md`.

## Documentación

Se actualiza en cada fase, al acabarla, lo que corresponde a su carpeta:

- **Fase 1**:
  - `AGENTS.md`:
    - El árbol de «Estructura» de `bin/`.
    - La sección «Windows», donde la instalación pasa a ser
      `<kit>\bin\agent-kit-install.cmd --solo-global`, sin `.ps1`.
    - La sección «Uso», con la línea del `.ps1`.
    - Los ADR nuevos (ver abajo).
  - `INSTALACION.md`: lo mismo de Windows, el `.ps1` y las rutas de `bin/`.
  - `agents_wiki/index.md`: la frase de `bin/`, que nombra el `.ps1`.
- **Fase 2**:
  - `agent-progress/README.md` y `agent-progress/AGENTS.md`: rutas, el comando
    `agent-progress.sh`, órdenes de tests y de `progreso.py`, `screenshot.png` y el `.cmd` del
    repositorio.
  - Skills: `do-agent-progress` y `do-plan-aplicar` (no es wiki, pero se cambia en la misma
    fase).
  - `agents_wiki/agent-progress/{ADR,arquitectura,pruebas}.md`.
  - `AGENTS.md` (la viñeta de agent-progress) e `INSTALACION.md:25`.
- **Fase 3**:
  - `github/README.md`: ya no hay que enlazar a mano; rutas.
  - `github/tests/README.md`.
  - `agents_wiki/github/{arquitectura,github-issue,github-kanban,pruebas}.md`.
  - `AGENTS.md` y `INSTALACION.md`: que el instalador deja siempre `github-issue.sh` y
    `github-kanban.sh`, como agent-progress.
  - `README.md` si nombra las órdenes.
- **Fase 4**:
  - `agent-sandbox/README.md` y `agent-sandbox/tests/README.md`.
  - `agents_wiki/agent-sandbox/**` (unas 40 menciones de `agent_sandbox/`, `template/`, `tests/`
    y `bin/`).
  - `AGENTS.md` (viñeta de agent-sandbox) y `AGENT-SANDBOX.md`.
- **Fase 5**:
  - `human-markdown/README.md`, con el comando `human-markdown.sh`.
  - Skills: `k-human-markdown` (y su `references/formato.md`), `do-plan` y
    `do-human-markdown-desarrollar`.
  - `agents_wiki/agent-sandbox/{ADR,implementacion/instalador}.md`, donde nombran el comando
    `human-markdown`.
  - `agents_wiki/human-markdown/comun/{arquitectura,ADR}.md`,
    `agents_wiki/human-markdown/back/*` y `agents_wiki/human-markdown/front/**`, donde nombran
    `human-markdown/{back,front,app,bin}`.
  - `AGENTS.md`: la viñeta de human-markdown y la nota de las claves leídas con `sed` por
    `human-markdown/lib/pre-commit`.
  - `INSTALACION.md` y `HUMAN-MARKDOWN.md`.

ADR nuevos para la sección «Decisiones» de `AGENTS.md`, en la fase 1, que es la que introduce la
regla:

- **En cada herramienta, la raíz solo dice qué se lanza: la implementación va en `lib/`.**
  En la raíz de `bin/`, `agent-progress/`, `github/`, `agent-sandbox/` y `human-markdown/` solo
  están:
  - el comando, uno por sistema: bash para Linux y Git Bash, y `.cmd` para Windows si la
    herramienta funciona en Windows;
  - `README.md` y `AGENTS.md`;
  - `tests/` y `example/`.

  Todo lo demás va en `lib/`. Así quien entra en la carpeta ve qué hace sin perderse en los
  detalles. Los comandos bash acaban siempre en `.sh`, y los `.cmd` llevan el nombre sin `.sh`
  (`human-markdown.sh` y `human-markdown.cmd`). Los `.cmd` están en el repositorio y encuentran `lib\` con `%~dp0`. En `~/.local/bin`
  el instalador deja otro `.cmd` de una línea que los llama, porque un `.cmd` enlazado no sabe
  dónde está el kit. software-factory no sigue la regla, porque su ejecutable es la release de
  GitHub. Se descartó `src/` como nombre, porque no encaja con la app compilada.
- **El instalador es Python** (reescrita):
  - `bin/lib/agent-kit-install.py` es Python 3.8+ sin dependencias.
  - Lo lanzan `bin/agent-kit-install.sh` (Linux y Git Bash) y `bin/agent-kit-install.cmd`
    (Windows, en cmd y en PowerShell), para tener un solo código en Linux y Windows.
  - El `.sh` conserva su nombre y su sitio para que sigan valiendo los enlaces, el hook
    `post-merge` y la documentación.
  - Se descartaron un `.ps1` gemelo del instalador y adaptar el bash a Git Bash.
  - También se descartó lanzarlo con un `.ps1`: PowerShell no ejecuta scripts sin
    `-ExecutionPolicy Bypass`, y desde cmd no se lanza por su nombre, así que obligaba a tener
    además un `.cmd`.

## Dudas pendientes

Nada.

## Descartado

- **`src/`, `interno/` o `_lib/` como nombre**: `src` no encaja con tests, ejemplos ni la app
  compilada. Los otros dos son menos habituales.
- **Tests dentro de `lib/`**: el usuario los prefiere al lado.
- **`example/` dentro de `tests/` o de `lib/`**: es un ejemplo de uso, útil para quien entra en la
  carpeta.
- **Seguir con el `.ps1`**, con o sin `.cmd` en el repositorio: dos lanzadores para un sistema.
- **Dejar un `human-markdown/bin/pre-commit` que reenvíe** al nuevo, en vez de migrar el hook:
  volvería a haber un `bin/`.
- **Solo avisar del hook antiguo**: obliga a editarlo a mano.
- **Instalar github con `--con-github`** (en el config o solo en la máquina): el usuario lo quiere
  siempre, como agent-progress.
- **Llamar a los `.cmd` `human-markdown.sh.cmd`** (para escribir lo mismo que en Linux): el
  nombre queda raro, y en Windows los skills van por Git Bash, que ya tiene el `.sh`.
- **`.cmd` para github**: sus órdenes son de bash y en Windows se usan desde Git Bash.
- **Cambiar el nombre de `bin/`** (por ejemplo `agent-kit-install/`): obligaría a migrar enlaces,
  hooks y `.cmd` ya instalados.
- **Reorganizar software-factory**, moviendo el módulo Go a `lib/`, con o sin cambiar el module
  path: su ejecutable no está en la carpeta.

## Fuera de alcance

- La carpeta `software-factory/`.
- Corregir las rutas de los planes antiguos de `agents_plans/`.
- El lanzador `software-factory/bin/software-factory` sigue sin `.sh`: la carpeta no se toca.
