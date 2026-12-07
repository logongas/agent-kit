# Software Factory

La Software Factory lleva los issues de un repositorio de GitHub desde que la persona los aprueba
hasta que se fusionan en la rama de desarrollo. Cada issue pasa por las fases de un **Brain**
(planear, implementar, crear tests, depurar), con un agente de Claude Code dentro de un sandbox de
`sbx` por issue. Cuando la fábrica no puede decidir algo, o cuando da el issue por terminado,
pregunta a la persona en el propio issue y espera su respuesta.

Tiene tres partes:

| Parte | Dónde | Qué hace |
| --- | --- | --- |
| **Engine** | [`engine/`](engine/), el binario `software-factory` | El bucle. Es lo único que toca GitHub (issues, comentarios, tablero, etiquetas), hace el git del host (clon propio, push, fusión) y maneja los sandboxes, la red de seguridad, la telemetría y el log. No ejecuta Claude Code en el host |
| **Brain** | [`brain/<tipo>/`](brain/), embebido en el binario | El proceso para un tipo de proyecto: las fases, los skills de los agentes y la plantilla del sandbox. El primero es [`java-angular`](brain/java-angular/) |
| **Proyecto** | El repositorio de GitHub | El código, su wiki, los planes que escribe la fábrica y el skill obligatorio `do-software-factory-build`. No sabe nada de la fábrica |

Desde el sandbox solo se programa: no tiene acceso a GitHub ni token. Los agentes hacen commits en
su clon y el Engine comprueba lo que tocan, los sube y comenta.

Un Engine en marcha es una **factoría**: un repositorio, su fichero de configuración y su carpeta
de trabajo.

Este fichero explica cómo instalarla y usarla. Lo demás (qué hace al arrancar, `--run-once`, esperas y
fallos, cómo se para, la carpeta de trabajo, las pruebas y cómo añadir un Brain) está en
[DETALLES.md](DETALLES.md).

## Puesta en marcha en un ordenador limpio

En orden; cada paso enlaza con su sección.

1. **Comprobar el equipo**: Linux con `/dev/kvm` accesible (`sudo usermod -aG kvm $USER` y volver a
   iniciar sesión), `git` 2.38 o posterior y un usuario que no sea root. Ver
   [Requisitos del host](#requisitos-del-host).
2. **Instalar Docker Engine y `sbx`**, y entrar en sbx:

   ```bash
   curl -fsSL https://get.docker.com | sudo SBX=1 sh
   sbx diagnose        # sin fallos
   sbx login
   ```

3. **Hacer el login de Claude en sbx**, una vez por máquina, a mano
   ([cómo](#el-login-de-claude-en-sbx)). `sbx secret ls -g` tiene que enseñar `anthropic` y no
   `github` ([por qué](#sin-secreto-github-en-sbx)).
4. **Instalar el agent-kit**, que trae la Software Factory: baja el Engine y deja el comando
   `software-factory` ([Instalar](#instalar)):

   ```bash
   git clone https://github.com/logongas/agent-kit.git ~/Documentos/desarrollo/agent-kit
   ~/Documentos/desarrollo/agent-kit/bin/agent-kit-install.sh --solo-global
   ```

   Si avisa de algo que falta en el equipo (KVM, Docker, `sbx`, el login de Claude), se arregla con los pasos 1 a 3 y se
   vuelve a lanzar.
5. **Preparar el proyecto**: la rama de desarrollo en GitHub y el skill `do-software-factory-build` en ella
   ([Preparar el proyecto](#preparar-el-proyecto)).
6. **Crear el token clásico de GitHub** ([El token de GitHub](#el-token-de-github)).
7. **Lanzar una factoría**, sin argumentos: `software-factory` pregunta lo que necesita (repositorio,
   token…), guarda la configuración y la arranca. Dejarla en marcha en una terminal o en `tmux`
   ([Lanzar una factoría](#lanzar-una-factoría)):

   ```bash
   software-factory
   ```

   La primera vez crea el tablero del proyecto y construye la plantilla del sandbox, y eso tarda unos
   minutos. Mientras no pueda arrancar del todo, el log dice qué le falta. Opcional, una vez creado
   el tablero: desactivar en su web la actualización automática del estado de los issues
   ([explicación](#una-vez-en-la-web-del-tablero-opcional)).
8. **Trabajar con ella**: abrir un issue, que entra en Backlog, y mover su tarjeta a **Pendiente**
   ([Trabajar con la fábrica](#trabajar-con-la-fábrica)).

## Requisitos del host

- **Linux con KVM**: `/dev/kvm` existe y el usuario puede leerlo y escribirlo (normalmente, estando
  en el grupo `kvm`: `sudo usermod -aG kvm $USER` y volver a iniciar sesión). Si la máquina es
  virtual, necesita virtualización anidada.
- **Docker Engine**, que el usuario pueda usar sin `sudo`: el Engine construye con él la plantilla
  del sandbox. No hace falta Docker Desktop.
- **`sbx`**. Docker Engine y `sbx` se instalan juntos con
  `curl -fsSL https://get.docker.com | sudo SBX=1 sh`. Después:
  - `sbx diagnose` sin fallos;
  - `sbx login`;
  - el login de Claude hecho en sbx ([abajo](#el-login-de-claude-en-sbx));
  - sin secreto `github` en sbx ([abajo](#sin-secreto-github-en-sbx)).
- **`git` 2.38 o posterior** (usa `git merge-tree --write-tree`).
- **`/run/lock` escribible** por el usuario: ahí van los cerrojos.
- **Un usuario del sistema, que no es root**, para todas las factorías de la máquina: el login de
  Claude y los secretos de sbx son por usuario, y los cerrojos se crean solo para él.
- **Un token clásico de GitHub** por factoría ([abajo](#el-token-de-github)).

No hacen falta `gh`, `node`, `claude`, `jq`, `flock`, `timeout` ni `iconv` en el host: todo eso o lo hace
el Engine o va dentro del sandbox.

Disco: la plantilla de `java-angular` ocupa unos 3,2 GB en Docker y otros 3,7 GB en sbx, y mientras
se construye deja un tar temporal de más de 3 GB en la carpeta de trabajo.

## Instalar

El instalador del kit, `agent-kit-install.sh`, deja la Software Factory lista junto con los skills y
agentes globales (con `--sin-factory` no la toca):

- **El Engine**: un binario estático de Linux x86-64, sin dependencias (los Brains van dentro). Baja la
  última [release](https://github.com/logongas/agent-kit/releases) a
  `~/.local/share/software-factory/engine`, y solo si no es ya la que tiene.
- **El comando `software-factory`**: un enlace en `~/.local/bin` al lanzador del kit
  ([`bin/software-factory`](bin/software-factory)), que es el que pregunta y guarda las
  configuraciones, y pasa al Engine lo demás. Es un script de bash: no hace falta compilar nada.
- **Avisos** de lo que falta en el equipo (`/dev/kvm`, Docker, `sbx`, `git` 2.38, `/run/lock`, el
  login de Claude en sbx). Solo avisa: no instala nada de eso.

```bash
git clone https://github.com/logongas/agent-kit.git ~/Documentos/desarrollo/agent-kit
~/Documentos/desarrollo/agent-kit/bin/agent-kit-install.sh --solo-global
```

- Si `software-factory` dice que no encuentra la orden, `~/.local/bin` no está en el `PATH`: el
  instalador lo añade a `~/.bashrc` y `~/.zshrc`, así que basta con abrir una terminal nueva.
- **Actualizar**: `git pull` en el kit. El hook que instala el kit vuelve a lanzar el instalador, que
  baja el Engine si hay uno nuevo. Con la factoría en marcha, el Engine nuevo se usa al pararla
  (Ctrl+C) y volver a lanzarla. Las configuraciones y las carpetas de trabajo no cambian.
- Si en `~/.local/bin` hay un `software-factory` que es un binario de una instalación antigua, el
  instalador no lo toca y lo avisa: se borra y se vuelve a lanzar.

## Preparar sbx

### El login de Claude en sbx

Los agentes usan la cuenta de Claude de la persona, que se guarda en sbx (el secreto `anthropic`) y
vale para todos los sandboxes del usuario. El Engine no lo hace: se hace una vez por máquina, a mano,
en un sandbox de usar y tirar sobre una carpeta **vacía** (sin `--clone`, sbx monta la carpeta con
escritura, así que no se hace sobre un repositorio):

```bash
mkdir -p /tmp/sbx-login && cd /tmp/sbx-login
sbx run claude --name sf-login --rm
```

Dentro, `/login` en Claude y salir. `sbx secret ls -g` (los secretos globales, que son los que
mira el Engine) tiene que enseñar `anthropic`. Vale la plantilla
por defecto de sbx: la de la fábrica la construye el Engine cuando ya hay login.

Sin ese login el Engine no termina de arrancar: lo dice en el log («sbx no tiene el login de
Claude») y lo vuelve a mirar cada `espera_min`. **`sbx reset` lo borra**: después hay que
repetirlo.

### Sin secreto `github` en sbx

Si sbx tiene un secreto global `github`, su proxy se lo pone a las peticiones de **todos** los
sandboxes de la máquina, y el agente podría escribir en GitHub. El Engine avisa al arrancar
(«sbx tiene el secreto github»). Se mira con `sbx secret ls -g` y se quita con
`sbx secret rm github --force`.

## Preparar el proyecto

- **La rama de desarrollo** (la del campo `rama`) tiene que existir en GitHub: de ella salen las
  ramas `issue-N` y en ella se fusionan. No tiene que ser la rama principal del repositorio.
- **El skill `do-software-factory-build`** en `.claude/skills/do-software-factory-build/` de la rama de desarrollo: sin él, la
  fábrica no coge issues. Qué es y cómo se escribe, con un ejemplo para Java + Angular, en
  [`brain/java-angular/proyecto/README.md`](brain/java-angular/proyecto/README.md).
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
que falte se ve después, en el log, cuando GitHub rechaza la operación. El token no sale nunca en el log, en la telemetría ni en el clon (no se
guarda en `.git/config` ni en la URL del remoto).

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
| `rama` | sí | La rama de desarrollo: de ella salen las `issue-N` y en ella se fusionan |
| `wiki` | sí | Carpeta de la wiki en el proyecto |
| `planes` | sí | Carpeta de los planes en el proyecto. Los de un issue van en `<planes>/<N>-<título del issue en minúsculas, sin acentos y con guiones>/`, o en la `<planes>/<N>-*` que ya exista (si hay más de una, la vuelta falla) |
| `red` | sí | Lista de a dónde pueden conectarse los sandboxes, además de lo que ya deja sbx: lo que acepta `sbx policy allow network` (`"ejemplo.com"`, `"*.ejemplo.com"`, `"**"` para todo). Puede ser `[]`, pero el campo tiene que estar. GitHub queda siempre fuera, aunque se pida (también con `"**"`) |
| `carpeta_trabajo` | sí | Ruta **absoluta** de la [carpeta de trabajo](DETALLES.md#la-carpeta-de-trabajo) de esta factoría |
| `espera_min` | no (5) | Minutos que duerme cuando no hay issues que coger y entre intentos de las comprobaciones que esperan al arrancar |
| `tope_vueltas` | no (30) | Vueltas buenas en un issue, desde la última respuesta de la persona, antes de pararlo y preguntarle. Las fallidas y las cortadas no cuentan |
| `fallos_max` | no (3) | Vueltas fallidas seguidas en un issue antes de pedirle ayuda a la persona |
| `persona` | no (la cuenta del token) | La cuenta a la que se menciona (`@persona`) cuando la fábrica pregunta. Ver [abajo](#persona) |
| `git_autor` | no (la cuenta del token) | `{ "nombre": "...", "correo": "..." }`, los dos obligatorios: autor de los commits que hace el Engine en el host (la fusión de la rama de desarrollo y el commit final del issue). Por defecto, el nombre de la cuenta del token (o su login) y su correo `noreply` de GitHub |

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
  "red": ["**"],
  "carpeta_trabajo": "/home/ana/factorias/tienda",
  "espera_min": 5,
  "persona": "ana-revisa"
}
```

`red` depende de lo que necesite el proyecto: el `do-software-factory-build` de ejemplo de `java-angular`, por
ejemplo, descarga en el build del cliente una hoja de estilos de `fonts.googleapis.com`. Con
`["**"]` no hay que pensarlo. El número del tablero no va en la configuración: el Engine lo
busca por el nombre del repositorio.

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
  rama de desarrollo, las carpetas de la wiki y los planes, la red y la persona; enseña un resumen,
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
| 1 | No puede arrancar: configuración ilegible o incompleta, otra factoría del mismo repositorio en marcha, el cerrojo, la carpeta de trabajo o el log no se pueden abrir o crear, Brain inválido, token que no vale o sin los scopes, `/dev/kvm` inaccesible, falta `sbx`, `docker` o `git`, la carpeta de trabajo tiene el clon de otro repositorio o un clon roto que no se puede rehacer. O, con `--run-once`, la vuelta no termina: tendría que esperar, se ha acabado la cuota de Claude o ha fallado antes de elegir issue |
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
  trabajo en la rama `issue-N`, con un comentario `### Fase` y un informe de vuelta con los commits.
- **Cuando pregunta**, publica un comentario que menciona a `persona` y pasa la tarjeta a **Humano**.
  Pregunta si tiene dudas, si da el issue por terminado («Terminado: falta tu revisión»), si no sabe
  resolver un conflicto con la rama de desarrollo, si llega a `tope_vueltas` o si falla `fallos_max`
  vueltas seguidas. **Para responder**: marcar las casillas del comentario (una por pregunta), si hace
  falta escribir un comentario propio (`D-nn: ...` para la opción «Otra» de una duda) y mover la
  tarjeta a **Respondido**. Cada comentario explica cómo responder.
- **Al aceptar el cierre** («Acepto cerrar»), la fábrica trae la rama de desarrollo, hace
  `git merge --squash` con el commit `feat(#N): <título del issue>`, vuelve a pasar todas las pruebas
  antes del push, lo sube, comenta «Cerrado» con la telemetría, borra la rama `issue-N` (si nadie la
  ha cambiado después de comprobarla), mueve la tarjeta a **Hecho** y cierra el issue.
- La persona puede subir sus propios commits a `issue-N` o a la rama de desarrollo: la fábrica los
  ve en la vuelta siguiente. Con una ronda de **dudas** (o la del tope) abierta, no: esa ronda solo
  vale si `issue-N` sigue en el commit en el que se abrió. En la de revisión y en la de fallos sí se puede subir antes
  de responder (las pruebas del cierre los incluyen), y en la de conflicto es justo lo que se pide.
  Lo que no se hace nunca es reescribir la historia de `issue-N`.

Mientras trabaja en un issue, este lleva la etiqueta `agente trabajando`.

Esperas entre vueltas, fallos de un issue o de la infraestructura y cuota de Claude agotada: ver
[Esperas, fallos y cuota](DETALLES.md#esperas-fallos-y-cuota).

## Parar

**Ctrl+C o SIGTERM**: la parada es limpia y sale con 0. Puede tardar hasta un par de minutos; un
segundo Ctrl+C no lo acelera. Lo que la vuelta en curso no hubiera subido ya se pierde y la vuelta se
repite al volver a arrancar. Qué hace exactamente, y qué pasa si el Engine se cae sin parada limpia,
en [DETALLES.md](DETALLES.md#parar).
