# Software Factory

La Software Factory lleva los issues de un repositorio de GitHub desde que la persona los aprueba
hasta que se fusionan en la rama de desarrollo. Cada issue pasa por las fases de un **Brain**
(planear, implementar, crear tests, depurar), con agentes de Claude Code que corren cada uno en una
VM nueva de [agent-sandbox](../AGENT-SANDBOX.md), sobre el worktree del issue. Cuando la fábrica no
puede decidir algo, o cuando da el issue por terminado, pregunta a la persona en el propio issue y
espera su respuesta.

Tiene tres partes:

| Parte | Dónde | Qué hace |
| --- | --- | --- |
| **Engine** | [`engine/`](engine/), el binario `software-factory` | El bucle. Es lo único que toca GitHub (issues, comentarios, tablero, etiquetas), lleva el git del host (clon propio, worktrees, push, fusión) y lanza los agentes, la red de seguridad, la telemetría y el log. Para todo eso usa las órdenes del kit. No ejecuta Claude Code en el host |
| **Brain** | [`brain/<tipo>/`](brain/), embebido en el binario | El proceso para un tipo de proyecto: las fases y los skills de los agentes. El primero es [`java-angular`](brain/java-angular/) |
| **Proyecto** | El repositorio de GitHub | El código, su wiki, los planes que escribe la fábrica y el skill obligatorio `do-software-factory-build`. No sabe nada de la fábrica |

Desde la VM solo se programa: tiene internet, GitHub incluido, pero no la red local, y no lleva
token ni credenciales, así que desde ella no puede subir nada. Los agentes hacen commits en el
worktree del issue y el Engine comprueba los ficheros que tocan, los sube y comenta.

> **Riesgo de seguridad conocido y aceptado: los hooks de git no están protegidos.** El `.git` se
> monta con escritura (`--git rw`), con los hooks y la configuración de solo lectura, pero eso solo
> evita accidentes: el agente tiene `sudo` en la VM y puede saltárselo
> ([detalle](../AGENT-SANDBOX.md#solo-lectura-dentro-de-una-carpeta-con-escritura)). Después,
> `git-manager.sh` ejecuta los hooks locales **en tu ordenador**, con tus permisos y con el token de
> la factoría en el entorno. Un agente engañado por contenido de terceros (el texto de un issue o de
> un comentario, una página web) podría dejar un hook que ejecute código en tu máquina y robe el
> token. No se ha probado en la fábrica. Si no puedes asumir ese riesgo, no lances una factoría.

Un Engine en marcha es una **factoría**: un repositorio, su fichero de configuración y su carpeta
de trabajo.

Este fichero explica cómo instalarla y usarla. Lo demás (qué hace al arrancar, `--run-once`, esperas y
fallos, cómo se para, la carpeta de trabajo, las pruebas y cómo añadir un Brain) está en
[DETALLES.md](DETALLES.md).

## Puesta en marcha en un ordenador limpio

En orden; cada paso enlaza con su sección.

1. **Comprobar el equipo** e instalar lo que falte: Linux x86_64 con `/dev/kvm` accesible
   (`sudo usermod -aG kvm $USER` y volver a iniciar sesión), Docker Engine y `sbx` (después,
   `sbx login`), `git` 2.38 o posterior, `gh`, python 3.10 o posterior y un usuario que no sea root.
   Ver [Requisitos del host](#requisitos-del-host).

   ```bash
   curl -fsSL https://get.docker.com | sudo SBX=1 sh
   sbx login
   ```

2. **Instalar el agent-kit** con la Software Factory: baja el Engine, deja el comando
   `software-factory` y las órdenes del kit que usa, también `agent-sandbox.sh`
   ([Instalar](#instalar)):

   ```bash
   git clone https://github.com/logongas/agent-kit.git ~/Documentos/desarrollo/agent-kit
   ~/Documentos/desarrollo/agent-kit/bin/agent-kit-install.sh --solo-global --con-factory
   ```

   Si avisa de algo que falta en el equipo, se arregla y se vuelve a lanzar.
3. **Preparar la máquina para los agentes**, en una terminal
   ([Preparar la máquina para los agentes](#preparar-la-máquina-para-los-agentes)):

   ```bash
   agent-sandbox.sh setup
   ```

4. **Preparar el proyecto**: la rama de desarrollo en GitHub y el skill `do-software-factory-build` en ella
   ([Preparar el proyecto](#preparar-el-proyecto)).
5. **Crear el token clásico de GitHub** ([El token de GitHub](#el-token-de-github)).
6. **Lanzar una factoría**, sin argumentos: `software-factory` pregunta lo que necesita (repositorio,
   token…), guarda la configuración y la arranca. Dejarla en marcha en una terminal o en `tmux`
   ([Lanzar una factoría](#lanzar-una-factoría)):

   ```bash
   software-factory
   ```

   La primera vez crea el tablero del proyecto. Mientras no pueda arrancar del todo, el log dice qué
   le falta. Opcional, una vez creado el tablero: desactivar en su web la actualización automática
   del estado de los issues ([explicación](#una-vez-en-la-web-del-tablero-opcional)).
7. **Trabajar con ella**: abrir un issue, que entra en Backlog, y mover su tarjeta a **Pendiente**
   ([Trabajar con la fábrica](#trabajar-con-la-fábrica)).

## Requisitos del host

- **Lo que pide [agent-sandbox](../AGENT-SANDBOX.md#requisitos)**, que es quien lanza las VM de los
  agentes: Linux x86_64 con `/dev/kvm` accesible (si la máquina es virtual, necesita
  virtualización anidada), Docker Engine sin `sudo` (no hace falta Docker Desktop), `sbx`, `git` y
  python 3.10 o posterior.
- **`git` 2.38 o posterior** y bash 4 o posterior.
- **`gh` 2.40 o posterior**, que usan `github-issue.sh` y `github-kanban.sh`. No hace falta
  `gh auth login`: usan el token de la factoría.
- **Las órdenes del kit** en el `PATH`: `agent-sandbox.sh`, `git-manager.sh`, `github-issue.sh` y
  `github-kanban.sh`. Las deja el instalador. Si falta alguna, o `git` o `gh`, el Engine no arranca.
- **`/run/lock` escribible** por el usuario: ahí van los cerrojos.
- **Un usuario del sistema, que no es root**, para todas las factorías de la máquina: el login de
  Claude y los secretos de sbx son por usuario, y los cerrojos se crean solo para él.
- **Un token clásico de GitHub** por factoría ([abajo](#el-token-de-github)).

No hacen falta `node`, `claude` ni `jq` en el host: lo que necesitan los agentes va en la VM.

Disco: la plantilla de las VM, `agent-sandbox:latest`, ocupa unos 5 GB en Docker y otros tantos en
sbx. Además, la carpeta de trabajo de cada factoría tiene el clon y un worktree por cada issue
empezado y sin cerrar, con lo que se compile en él (`node_modules`, `target`…).

## Instalar

El instalador del kit, `agent-kit-install.sh`, instala la Software Factory con `--con-factory`:

- **El Engine**: un binario estático de Linux x86-64, sin dependencias (los Brains van dentro). Baja la
  última [release](https://github.com/logongas/agent-kit/releases) a
  `~/.local/share/software-factory/engine`, y solo si no es ya la que tiene.
- **El comando `software-factory`**: un enlace en `~/.local/bin` al lanzador del kit
  ([`bin/software-factory`](bin/software-factory)), que es el que pregunta y guarda las
  configuraciones, y pasa al Engine lo demás. Es un script de bash: no hace falta compilar nada.
- **[agent-sandbox](../AGENT-SANDBOX.md)**: el comando `agent-sandbox.sh`. Las órdenes de GitHub y
  `git-manager.sh` las deja el instalador siempre.
- **Avisos** de lo que falta en el equipo (`git` 2.38, `gh`, `/run/lock`, ser root, `/dev/kvm`,
  Docker, `sbx`, python 3.10) y de que hay que lanzar `agent-sandbox.sh setup`. Solo avisa: no
  instala nada de eso.

```bash
git clone https://github.com/logongas/agent-kit.git ~/Documentos/desarrollo/agent-kit
~/Documentos/desarrollo/agent-kit/bin/agent-kit-install.sh --solo-global --con-factory
```

- Una vez instalada, se actualiza cada vez que se lanza el instalador, sin volver a pasar
  `--con-factory`.
- Si `software-factory` dice que no encuentra la orden, `~/.local/bin` no está en el `PATH`: el
  instalador lo añade a `~/.bashrc` y `~/.zshrc`, así que basta con abrir una terminal nueva.
- **Actualizar**: `git pull` en el kit. El hook que instala el kit vuelve a lanzar el instalador, que
  baja el Engine si hay uno nuevo. Con la factoría en marcha, el Engine nuevo se usa al pararla
  (Ctrl+C) y volver a lanzarla. Las configuraciones y las carpetas de trabajo no cambian.
- Si en `~/.local/bin` hay un `software-factory` que es un binario de una instalación antigua, el
  instalador no lo toca y lo avisa: se borra y se vuelve a lanzar.

## Preparar la máquina para los agentes

```bash
agent-sandbox.sh setup
```

Se hace una vez por máquina, en una terminal. Comprueba los requisitos y el daemon de sbx, hace el
login de Claude (los agentes usan la cuenta de Claude de la persona) y construye la plantilla de las
VM. Qué hace en cada paso, en [AGENT-SANDBOX.md](../AGENT-SANDBOX.md#cómo-se-instala).

- sbx no puede tener el secreto global `github`: su proxy lo pondría en las peticiones de **todas**
  las VM de la máquina, y el agente podría escribir en GitHub. Se quita con
  `sbx secret rm github --force`.
- **Claude Code** en las VM se actualiza al reconstruir la plantilla, volviendo a lanzar
  `agent-sandbox.sh setup` y aceptando reconstruirla.
- **`sbx reset` borra el login de Claude**: después hay que repetir el `setup`.

Al arrancar, el Engine lo comprueba con `agent-sandbox.sh setup --check`. Mientras falte algo, no
termina de arrancar: lo dice en el log («la máquina no está lista para los agentes», con lo que
falta) y lo vuelve a mirar cada `espera_min`.

## Preparar el proyecto

- **La rama de desarrollo** (la del campo `rama`) tiene que existir en GitHub: de ella salen las
  ramas de los issues, `issue_N_slug` (el número y el título en minúsculas, sin acentos y con
  guiones bajos), y en ella se fusionan. No tiene que ser la rama principal del repositorio.
- **El skill `do-software-factory-build`** en `.claude/skills/do-software-factory-build/` de la rama de desarrollo: sin él, la
  fábrica no coge issues. Qué es y cómo se escribe, con un ejemplo para Java + Angular, en
  [`brain/java-angular/proyecto/README.md`](brain/java-angular/proyecto/README.md). Corre en la VM
  de agent-sandbox, donde Java por defecto es el 21: el mismo README dice qué trae y cómo usar el 25.
- **Opcional**: la plantilla de issue «Trabajo para la fábrica», en
  `.github/ISSUE_TEMPLATE/fabrica.yml` de la rama por defecto del repositorio (el mismo README lo
  explica).

## El token de GitHub

Un token **clásico** (no de permisos finos: esos no pueden usar los proyectos de GitHub de una cuenta
de usuario), creado en <https://github.com/settings/tokens/new>, con los scopes:

- `repo`;
- `project`;
- `workflow`: hace falta para subir commits que cambian `.github/workflows/`. Sin él, GitHub
  rechazaría esos push y el issue no podría avanzar.

Al arrancar, el Engine lee los scopes del token y **no arranca** si no es clásico o si le falta
alguno de los tres: sale con 1 y dice cuál falta («al token le faltan los scopes workflow»). Si el
token deja de valer con el Engine en marcha (caduca, se revoca), el Engine no se para: espera y
reintenta, y el log dice «GitHub dice que el token no vale».

La cuenta del token es la **cuenta de la fábrica**: con ella publica los comentarios, mueve las
tarjetas y sube los commits. Necesita permiso de escritura en el repositorio y en el tablero, y, si
el tablero aún no existe, poder crear un proyecto en la cuenta dueña del repositorio (en un
repositorio de usuario, es la propia cuenta dueña). El Engine solo comprueba los scopes: un permiso
que falte se ve después, en el log, cuando GitHub rechaza la operación. La fábrica no escribe el token en el log, en la telemetría ni en el clon (no se
guarda en `.git/config` ni en la URL del remoto); los hooks de git del clon sí lo reciben (ver el
aviso del principio).

## El fichero de configuración

Un JSON por factoría, fuera del repositorio del proyecto y con permisos **600** porque lleva el
token. **No hace falta escribirlo**: `software-factory` sin argumentos lo crea preguntando los
valores (por defecto, los del repositorio y el `agents.config.json` de la carpeta donde se lanza) y
lo guarda en `~/.config/software-factory/<nombre>.json`. Su `carpeta_trabajo` es
`~/.local/share/software-factory/factorias/<nombre>`. Para cambiar un valor después, o para los
campos opcionales que no pregunta (`espera_min`, `tope_vueltas`, `fallos_max`, `git_autor`), se edita
ese fichero.

Si no tiene 600, el Engine arranca igual pero lo avisa en el log («la configuración lleva el token y
no tiene permisos 600»).

| Campo | Obligatorio | Qué es |
| --- | --- | --- |
| `repositorio` | sí | `dueño/nombre` en GitHub |
| `token` | sí | El token clásico de [arriba](#el-token-de-github) |
| `brain` | sí | Qué Brain embebido usa: `java-angular` |
| `rama` | sí | La rama de desarrollo: de ella salen las `issue_N_slug` y en ella se fusionan |
| `wiki` | sí | Carpeta de la wiki en el proyecto |
| `planes` | sí | Carpeta de los planes en el proyecto. Los de un issue van en `<planes>/<N>-<título del issue en minúsculas, sin acentos y con guiones>/`, o en la `<planes>/<N>-*` que ya exista (si hay más de una, la vuelta falla) |
| `carpeta_trabajo` | sí | Ruta **absoluta** de la [carpeta de trabajo](DETALLES.md#la-carpeta-de-trabajo) de esta factoría |
| `espera_min` | no (5) | Minutos que duerme cuando no hay issues que coger y entre intentos de las comprobaciones que esperan al arrancar |
| `tope_vueltas` | no (30) | Vueltas buenas en un issue, desde la última respuesta de la persona, antes de pararlo y preguntarle. Las fallidas y las cortadas no cuentan |
| `fallos_max` | no (3) | Vueltas fallidas seguidas en un issue antes de pedirle ayuda a la persona |
| `persona` | no (la cuenta del token) | La cuenta a la que se menciona (`@persona`) cuando la fábrica pregunta. Ver [abajo](#persona) |
| `git_autor` | no (la cuenta del token) | `{ "nombre": "...", "correo": "..." }`, los dos obligatorios: autor de los commits de la fábrica (los de los agentes, la fusión de la rama de desarrollo y el commit final del issue). Por defecto, el nombre de la cuenta del token (o su login) y su correo `noreply` de GitHub |

Los números tienen que ser mayores que 0. Un campo que el Engine no conoce es un error (para que una
errata en un campo opcional no pase desapercibida), igual que uno obligatorio que falta.

Ejemplo, con datos inventados:

```json
{
  "repositorio": "ana-dev/tienda",
  "token": "ghp_EjemploInventadoNoEsUnTokenDeVerdad00",
  "brain": "java-angular",
  "rama": "develop",
  "wiki": "agents_wiki",
  "planes": "agents_plans",
  "carpeta_trabajo": "/home/ana/factorias/tienda",
  "espera_min": 5,
  "persona": "ana-revisa"
}
```

El número del tablero no va en la configuración: el Engine lo busca por el nombre del repositorio.

### `persona`

- **Por defecto es la cuenta del token**, y entonces las menciones no le llegan: GitHub no avisa a
  una cuenta de sus propias menciones. El Engine lo avisa al arrancar («persona es la cuenta del
  token: GitHub no le avisa de sus propias menciones»).
- **Para recibir los avisos**, `persona` tiene que ser otra cuenta, con permiso de escritura en el
  repositorio (si no, sus respuestas no cuentan) y en el proyecto del tablero (para mover tarjetas).
- **La persona puede escribir con la cuenta del token**: un comentario es de la fábrica solo si es
  de esa cuenta **y** empieza por la marca `<!-- factory -->`, que la fábrica pone en los suyos y
  GitHub no enseña. Los demás comentarios de esa cuenta son de la persona y cuentan como respuestas.

## Lanzar una factoría

```
software-factory                       # pregunta cuál de las guardadas o una nueva
software-factory <nombre> [opciones]   # la guardada con ese nombre
software-factory --config <fichero> [--brain <carpeta>] [--run-once] [-i|--issue-filter N|LOGIN]
```

- **Sin argumentos**: si ya hay configuraciones en `~/.config/software-factory/`, enseña una lista
  numerada con su repositorio y la opción «Una factoría nueva»; si no hay ninguna, va directo a la
  nueva. Para una nueva pregunta el repositorio, el nombre con el que se guarda, el token, el Brain, la
  rama de desarrollo, las carpetas de la wiki y los planes y la persona; enseña un resumen,
  guarda el fichero con permisos 600 y pregunta si la lanza ya.
- **Con un nombre** que no empiece por `-`: lanza esa factoría guardada, y el resto de opciones pasan
  al Engine (`software-factory tienda --run-once`).
- **Con una opción** (`--config`, `--help`…): pasa todo al Engine tal cual, sin preguntar nada.

| Opción del Engine | Qué hace |
| --- | --- |
| `--config <fichero>` | Obligatoria: la configuración de la factoría |
| `--brain <carpeta>` | Usa el Brain de esa carpeta en vez del embebido que dice la configuración. Es para desarrollar un Brain |
| `--run-once` | Una sola vuelta y sale ([detalles](DETALLES.md#--run-once)) |
| `-i`, `--issue-filter N\|LOGIN` | Solo el issue `N` o, si no es un número, los issues cuyo autor es esa cuenta (sin distinguir mayúsculas). Los demás requisitos para coger un issue siguen |

El Engine no tiene subcomandos ni órdenes a mano: prepara todo lo que necesita y se recupera solo de
los errores. Lo normal es dejarlo en marcha en una terminal (o en `tmux`).

**Dónde mirar**: el log sale por la salida estándar y en `<carpeta_trabajo>/logs/engine.log`, una
línea por suceso (`fecha hora [factory|issue-N] mensaje`). Lo que falla antes de abrir el log (la
configuración, el cerrojo) sale solo por la salida de errores.

**Códigos de salida**:

| Código | Cuándo |
| --- | --- |
| 0 | Se ha parado con Ctrl+C o SIGTERM, o con `--run-once` tras una vuelta |
| 1 | No puede arrancar: configuración ilegible o incompleta, otra factoría del mismo repositorio en marcha, el cerrojo, la carpeta de trabajo o el log no se pueden abrir o crear, Brain inválido, token que no vale o sin los scopes, falta `git`, `gh`, `github-issue.sh`, `github-kanban.sh`, `git-manager.sh` o `agent-sandbox.sh`, la carpeta de trabajo tiene el clon de otro repositorio o un clon roto que no se puede rehacer. O, con `--run-once`, la vuelta no termina: tendría que esperar, se ha acabado la cuota de Claude o ha fallado antes de elegir issue |
| 2 | Las opciones están mal, o `--help`: enseña el uso |

Lo que hace al arrancar, paso a paso, está en [DETALLES.md](DETALLES.md#qué-hace-al-arrancar).

### Una vez, en la web del tablero (opcional)

**Qué pasa.** Cada issue de GitHub tiene un estado propio, el *issue status* (por ejemplo *In
progress* o *In review*). Un proyecto de GitHub, como el tablero de la fábrica, puede estar
configurado para cambiar ese estado solo cuando mueves una tarjeta de columna. La fábrica ya pone ese
estado ella misma cada vez que mueve una tarjeta (*In progress* en las fases, *In review* en Humano).

**Qué hay que hacer.** Una vez, cuando el Engine haya creado el tablero, abre el proyecto en la web de
GitHub y, en su configuración, desactiva esa actualización automática del estado del issue.

**Por qué a mano.** La API de GitHub no deja ver si está activada ni cambiarla, así que el Engine no
puede hacerlo por ti.

**Si no lo haces** no se rompe nada: manda el tablero, y la próxima vez que la fábrica mueva el issue
vuelve a poner el estado que toca. Lo único que puedes ver es que el estado de un issue cambie un
momento por su cuenta. Dónde está exactamente el ajuste en la web de GitHub no lo he comprobado.

## Trabajar con la fábrica

Todo se hace desde GitHub, en el tablero y en los issues:

- **Un issue nuevo** entra solo en el tablero, en **Backlog**, en la vuelta siguiente. La fábrica no
  coge nada de Backlog (ni sin tarjeta, ni con la tarjeta sin columna).
- **Aprobarlo**: mover la tarjeta a **Pendiente**. Para retirarlo, devolverla a Backlog.
- La fábrica solo coge issues **abiertos**, cuyo **autor tiene permiso de escritura** en el
  repositorio y **sin bloqueos abiertos** (las dependencias «blocked by» de GitHub). Para trabajar la
  idea de alguien sin permiso, la persona abre un issue propio. Coge primero los de Respondido y
  después los de Pendiente o una fase, del más antiguo al más nuevo, uno por vuelta.
- **Cada vuelta** decide la fase del issue, mueve la tarjeta a esa columna y hace una unidad de
  trabajo en la rama `issue_N_slug` del issue, en su worktree de la carpeta de trabajo, con un
  comentario `### Fase` y un informe de vuelta con los commits.
- **Cuando pregunta**, publica un comentario que menciona a `persona` y pasa la tarjeta a **Humano**.
  Pregunta si tiene dudas, si da el issue por terminado («Terminado: falta tu revisión»), si no sabe
  resolver un conflicto con la rama de desarrollo, si llega a `tope_vueltas` o si falla `fallos_max`
  vueltas seguidas. **Para responder**: marcar las casillas del comentario (una por pregunta), si hace
  falta escribir un comentario propio (`D-nn: ...` para la opción «Otra» de una duda) y mover la
  tarjeta a **Respondido**. Cada comentario explica cómo responder.
- **Al aceptar el cierre** («Acepto cerrar»), la fábrica trae la rama de desarrollo, hace
  `git merge --squash` con el commit `feat(#N): <título del issue>`, vuelve a pasar todas las pruebas
  antes del push, lo sube, comenta «Cerrado» con la telemetría, borra el worktree y la rama
  `issue_N_slug` (la de GitHub, si nadie la ha cambiado después de comprobarla), mueve la tarjeta a
  **Hecho** y cierra el issue.
- La persona puede subir sus propios commits a la rama del issue o a la de desarrollo: la fábrica
  los ve en la vuelta siguiente. Con una ronda de **dudas** (o la del tope) abierta, no: esa ronda
  solo vale si la rama del issue sigue en el commit en el que se abrió. En la de revisión y en la
  de fallos sí se puede subir antes de responder (las pruebas del
  cierre los incluyen), y en la de conflicto es justo lo que se pide.
  Lo que no se hace nunca es reescribir la historia de la rama del issue.

Mientras trabaja en un issue, este lleva la etiqueta `agente trabajando`.

Esperas entre vueltas, fallos de un issue o de la infraestructura y cuota de Claude agotada: ver
[Esperas, fallos y cuota](DETALLES.md#esperas-fallos-y-cuota).

## Parar

**Ctrl+C o SIGTERM**: la parada es limpia y sale con 0. Puede tardar hasta un par de minutos; un
segundo Ctrl+C no lo acelera. Lo que la vuelta en curso no hubiera subido ya se pierde y la vuelta se
repite al volver a arrancar. Qué hace exactamente, y qué pasa si el Engine se cae sin parada limpia,
en [DETALLES.md](DETALLES.md#parar).
