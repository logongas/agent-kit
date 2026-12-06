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
| **Proyecto** | El repositorio de GitHub | El código, su wiki, los planes que escribe la fábrica y el skill obligatorio `do-proyecto`. No sabe nada de la fábrica |

Desde el sandbox solo se programa: no tiene acceso a GitHub ni token. Los agentes hacen commits en
su clon y el Engine comprueba lo que tocan, los sube y comenta.

Un Engine en marcha es una **factoría**: un repositorio, su fichero de configuración y su carpeta
de trabajo.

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
- Para compilar: **Go 1.27.4 o posterior** (la línea `go` de [`go.mod`](go.mod)).

No hacen falta `gh`, `node`, `claude`, `jq`, `flock`, `timeout` ni `iconv` en el host: todo eso o lo hace
el Engine o va dentro del sandbox.

Disco: la plantilla de `java-angular` ocupa unos 3,2 GB en Docker y otros 3,7 GB en sbx, y mientras
se construye deja un tar temporal de más de 3 GB en la carpeta de trabajo.

## Instalar y compilar

Con Go instalado:

```bash
go install github.com/logongas/agent-kit/software-factory/engine/cmd/software-factory@latest
```

O desde una copia del repositorio, en esta carpeta:

```bash
go build ./engine/cmd/software-factory      # deja ./software-factory
```

Los Brains van dentro del binario: no hay que instalar nada más. `software-factory --help` enseña
el uso y la versión: la revisión de git con la que se compiló o, con `go install`, la versión del
módulo.

## Preparar el proyecto

- **La rama de desarrollo** (la del campo `rama`) tiene que existir en GitHub: de ella salen las
  ramas `issue-N` y en ella se fusionan. No tiene que ser la rama principal del repositorio.
- **El skill `do-proyecto`** en `.claude/skills/do-proyecto/` de la rama de desarrollo: sin él, la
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

Un JSON por factoría, fuera del repositorio del proyecto, con permisos **600** porque lleva el token:

```bash
chmod 600 ~/factorias/tienda.json
```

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
| `carpeta_trabajo` | sí | Ruta **absoluta** de la [carpeta de trabajo](#la-carpeta-de-trabajo) de esta factoría |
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

`red` depende de lo que necesite el proyecto: el `do-proyecto` de ejemplo de `java-angular`, por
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

## Lanzar una factoría

```
software-factory --config <fichero> [--brain <carpeta>] [--run-once] [-i|--issue-filter N|LOGIN]
```

| Opción | Qué hace |
| --- | --- |
| `--config <fichero>` | Obligatoria: la configuración de la factoría |
| `--brain <carpeta>` | Usa el Brain de esa carpeta en vez del embebido que dice la configuración. Es para desarrollar un Brain |
| `--run-once` | Una sola vuelta y sale ([abajo](#--run-once)) |
| `-i`, `--issue-filter N\|LOGIN` | Solo el issue `N` o, si no es un número, los issues cuyo autor es esa cuenta (sin distinguir mayúsculas). Los demás requisitos para coger un issue siguen |

Por ejemplo:

```bash
software-factory --config ~/factorias/tienda.json
```

No tiene subcomandos ni órdenes a mano: el Engine prepara todo lo que necesita y se recupera solo de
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

### Qué hace al arrancar

1. Lee la configuración y coge el cerrojo del repositorio: **un Engine por repositorio y máquina**.
   Un segundo Engine del mismo repositorio sale con 1 («ya hay una factoría de … en esta máquina»).
2. Comprueba lo que, si falla, le hace salir con 1: KVM, `sbx`, `docker` y `git`, el Brain y el
   token.
3. Mira que la rama de desarrollo existe en GitHub, y clona el repositorio en la carpeta de trabajo
   o trae el que ya tiene. Si el clon está roto, lo vacía y lo vuelve a clonar una vez (y, pasadas
   las comprobaciones del paso 4, borra los sandboxes de la factoría, que trabajaban sobre él); si
   es de otro repositorio, sale con 1 sin tocarlo.
4. Comprueba lo que, si falla, **espera** (lo dice en el log y lo vuelve a mirar cada `espera_min`,
   sin salir, repitiendo también el paso 3): la rama de desarrollo, el daemon de sbx, el login de
   Claude y `do-proyecto` en la rama de desarrollo, y en esa misma comprobación prepara **el
   tablero**. Se arregla sin relanzar el Engine. El tablero es, entre los proyectos de la cuenta
   dueña del repositorio, el que se llama como el repositorio (si hay varios, el que está enlazado al
   repositorio; si sigue sin estar claro, espera). Si no hay ninguno, lo crea. Lo enlaza al
   repositorio y le pone las columnas (Backlog, Pendiente, una por fase del Brain, Hecho, Humano y
   Respondido) y una vista de tablero `Kanban`. Si cambian las fases, completa las columnas sin
   perder las tarjetas; las que sobran se borran si ninguna tarjeta las usa y, si no, se quedan al
   final, y sus issues no se cogen hasta que la persona los mueva a otra columna. No está probado
   con repositorios de una organización.
5. Avisa en el log de lo que conviene arreglar pero no impide trabajar: el secreto `github` en sbx
   y `persona` igual a la cuenta del token.
6. Crea la etiqueta `agente trabajando`.
7. Construye la **plantilla** del sandbox del Brain si no existe, si ha cambiado o si tiene más de
   7 días (para traer el Claude Code del día). La primera vez tarda unos minutos. Lo vuelve a mirar
   al empezar cada vuelta; si reconstruir una que solo es vieja falla, sigue con la que hay.
8. Limpia los restos de una caída anterior ([abajo](#parar)).

**A mano, una vez, al preparar el tablero**: en la web del proyecto, apagar la sincronización
automática del proyecto con el issue status de GitHub. La API de GitHub no deja leerla ni cambiarla,
así que el Engine no la toca. Si se queda encendida no se rompe nada, porque manda el tablero: el
siguiente movimiento de la fábrica vuelve a poner el issue status que toca.

### `--run-once`

Hace **una vuelta** y sale con **0**, también si no había ningún issue que coger o si la vuelta ha
fallado por culpa del issue (el fallo se cuenta como siempre). Es para pruebas y para lanzarlo a mano.

Nunca se queda esperando. Si algo le haría esperar, sale con **1**, sin esperar, con el motivo en el
log:

- una comprobación del arranque que espera (el daemon de sbx, el login de Claude, la rama de
  desarrollo, `do-proyecto`, el tablero, también si es ambiguo);
- que falte `do-proyecto` en la rama de desarrollo al empezar la vuelta;
- un fallo de infraestructura (GitHub, la red, sbx o docker);
- la cuota de Claude agotada.

Antes de salir deshace lo que la vuelta tenga a medias, como en una [parada](#parar): no sube lo que
quede pendiente y su línea final en la telemetría es `cortada`, que no cuenta para nada. Con la
cuota agotada la línea es `cuota`, que tampoco cuenta, y los commits de una sesión de fase o de
fusionar sí se suben, como en el modo normal ([abajo](#esperas-fallos-y-cuota)).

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

### Esperas, fallos y cuota

- **Entre vueltas** espera 20 s (GitHub tarda unos segundos en enseñar lo que se acaba de escribir).
  Sin issues que coger, duerme `espera_min`.
- **Fallo de infraestructura** (GitHub caído o sin cupo, la red, sbx, docker): repite la misma
  operación, sin contarlo en ningún issue y sin pararse, tras esperar 1, 2, 5 y 10 minutos y después
  cada 10 (con el cupo de GitHub agotado, hasta la hora que da GitHub). Lo dice en el log.
- **Fallo de un issue** (la sesión del agente se pasa de tiempo o no devuelve lo que debe, toca lo
  que no puede, GitHub rechaza su push…): no se comenta en el issue; queda en el log y en su
  telemetría, y la vuelta siguiente lo reintenta. Con `fallos_max` fallos seguidos, pregunta a la
  persona («Fallos: falta tu ayuda»). Los commits de una sesión de fase o de fusionar que falla se
  suben igual, sin informe; los de los demás agentes se descartan.
- **Cuota de Claude agotada**: la vuelta acaba con la línea `cuota`, que no cuenta ni para el tope
  ni para los fallos, los commits de la sesión siguen la regla de los fallos y el Engine espera
  (1, 2, 5, 10 minutos…) antes de la vuelta siguiente.

## Parar

**Ctrl+C o SIGTERM**: la parada es limpia y sale con **0**:

- no coge trabajo nuevo y mata a sus procesos hijos;
- si hay un agente trabajando, para su sandbox;
- **no sube nada pendiente de la vuelta cortada**: lo que el agente haya hecho y no estuviera ya
  subido se pierde;
- escribe en la telemetría del issue la línea final `cortada`, que no cuenta ni para el tope ni para
  los fallos;
- quita la etiqueta `agente trabajando` y suelta los cerrojos.

Puede tardar hasta un par de minutos en dejarlo todo; un segundo Ctrl+C no lo acelera (para matarlo
de golpe hace falta `kill -9`, que cuenta como una caída). Lo que quede a medias lo recoge la limpieza del
arranque siguiente: quita la etiqueta de todos los issues, devuelve los sandboxes de los issues en el
bucle exactamente a `origin/issue-N` (sin subir nada de ellos) y borra los demás. La vuelta cortada
se repite.

Si el Engine se cae sin parada limpia (un `kill -9`, un corte de luz), la vuelta que estaba a medias
cuenta como un fallo del issue: así, un issue que tumba el Engine una y otra vez acaba preguntando a
la persona en vez de repetirse para siempre.

## Git: nunca se fuerza nada

Ni el Engine ni los agentes fuerzan nada en git: ningún `push --force`, ningún `reset` de una rama
remota. Todo push es de avance rápido. Si algo solo saldría forzando (alguien ha reescrito
`issue-N`, GitHub rechaza un push), **se pierde ese trabajo** (los commits de esa sesión no se suben)
y el proceso sigue: la vuelta cuenta como fallida y la siguiente empieza desde lo que hay en GitHub.
Al cerrar, si alguien sube a la vez a la rama de desarrollo o a `issue-N`, lo intenta hasta tres
veces en total; a la tercera es un fallo de la vuelta y el issue se queda en Respondido.

Un push rechazado por una protección de rama o un hook del repositorio no se reintenta: la vuelta
falla con el mensaje de GitHub.

## La carpeta de trabajo

Una por factoría (`carpeta_trabajo`); dos factorías no comparten carpeta. Si no existen, el Engine
crea la carpeta y las de dentro con permisos 700 (las que ya existen se quedan como estén), y el log,
la telemetría y las sesiones con 600:

```
<carpeta_trabajo>/
├── clon/                    clon propio del repositorio; workspace de los sandboxes; sin secretos
├── logs/
│   ├── engine.log           log de hoy
│   └── engine-AAAA-MM-DD.log  logs de días anteriores (se borran a los 30 días)
└── issues/<N>/
    ├── telemetria.jsonl     una línea por sesión de agente y por red de seguridad, y dos por vuelta
    ├── verificar.log        salida de la última red de seguridad
    └── sesiones/            de cada agente: <AAAAMMDD-HHMMSS>-<tipo>.entrada.json, .json, .err y .txt
```

- **`clon/` es del Engine**: no se trabaja en él. Tiene sacada la rama de desarrollo, igual que en
  GitHub; las `issue-N` solo están como `origin/issue-N`. Si al arrancar está roto, lo vacía y lo
  vuelve a clonar una vez.
- **`issues/<N>/` no se borra al cerrar el issue**: si se reabre, la numeración de vueltas sigue. La
  telemetría entra en git una sola vez, en el commit del cierre, como
  `<carpeta del issue>/telemetria.jsonl`.
- Si la carpeta de trabajo tiene el clon de **otro repositorio**, el Engine sale con 1 sin tocarla: se
  usa otra carpeta o se borra la vieja entera (`clon/` e `issues/`).
- Mientras construye la plantilla, deja en ella un `plantilla-*.tar` de más de 3 GB; si la
  construcción se corta, lo borra el arranque siguiente.

## Varias factorías en una máquina

- Cada factoría tiene **su configuración y su carpeta de trabajo**, y se lanza con su propio
  `software-factory --config ...`. Todas con **el mismo usuario del sistema**.
- **Un Engine por repositorio y máquina**: el cerrojo es
  `/run/lock/software-factory-<dueño>-<repo>-<hash>.lock`.
- Los sandboxes se llaman `<dueño>-<repo>-<hash>-issue-N` (y `…-verificar-<rama>` los de la red de
  seguridad). Un Engine solo toca los suyos: los que llevan su prefijo **y** tienen su clon como
  workspace. Los demás sandboxes de la máquina no los toca nunca.
- **La plantilla es una por Brain**, compartida: `software-factory-<brain>:<hash>`. Si dos Engines
  quieren construirla a la vez, uno espera al otro.
- **El daemon de sbx es de toda la máquina**. Cuando sbx se actualiza hay que reiniciarlo, y eso para
  los sandboxes de todas las factorías: el Engine que lo encuentra desfasado espera a que las demás
  acaben lo que estaban haciendo con sus sandboxes y lo reinicia una sola vez.
- El login de Claude y los secretos de sbx son del usuario: valen para todas.

## Cómo se prueba

Desde esta carpeta. `golangci-lint` es la v2 y comprueba también el formato (`gofumpt` y
`goimports`); `golangci-lint fmt` lo arregla.

```bash
go build ./...
go vet ./...
go test ./...
golangci-lint run
```

Las pruebas que usan cosas de verdad llevan una etiqueta de compilación y `go test ./...` no las ve.
Que compilan y pasan el linter se comprueba sin lanzarlas:

```bash
for tag in integration skills e2e; do
  go vet -tags $tag ./... && golangci-lint run --build-tags $tag
done
```

- **`integration`**: el paquete `sandbox` contra sbx y docker de verdad. Solo con `SF_IT_SBX=1`:

  ```bash
  SF_IT_SBX=1 go test -tags integration ./engine/internal/sandbox/...
  ```

  Necesita el daemon de sbx en marcha, docker, la imagen `docker/sandbox-templates:claude-code` ya
  bajada y el login de Claude en sbx. Solo crea sandboxes y plantillas que empiezan por `sfit-` y los
  borra al acabar.
- **`skills`**: el banco de pruebas de los skills del Brain. Lanza cada caso de
  [`engine/internal/factory/testdata/skills/`](engine/internal/factory/testdata/skills/) en un
  sandbox con la plantilla real. Los casos sin `orden` en su `caso.json` lanzan una sesión de Claude
  de verdad (gastan cuota); los que llevan `orden` la lanzan en el sandbox, sin Claude. Solo con
  `SF_IT_SBX=1`, y siempre con `-timeout` (si `go test` corta a los 10 minutos, el sandbox se queda):

  ```bash
  SF_IT_SBX=1 SF_SKILLS_REPO=<copia del repositorio de prueba> \
    go test -tags skills -timeout 3h -run Skills ./engine/internal/factory/...
  ```

  - `SF_SKILLS_REPO` es opcional: la ruta o la URL de una copia del repositorio de prueba (un
    proyecto Java + Angular). Sin ella, lo clona de GitHub (`skillsSource` en
    [`skills_test.go`](engine/internal/factory/skills_test.go)). No escribe nunca en él.
  - Necesita la plantilla real ya cargada en sbx: la construye el Engine al arrancar; el banco no.
  - Un caso solo: `-run Skills/<carpeta del caso>`. Con `-v` se ve la salida de cada sesión.
- **`e2e`, el cliente de GitHub**: el paquete `github` contra GitHub de verdad. **Escribe en el repositorio** de la
  configuración que se le da (crea y cierra dos issues `[e2e:github] …`, usa su tablero y crea y
  borra un proyecto de usar y tirar), así que se lanza solo contra un repositorio de pruebas, sin
  ningún Engine en marcha sobre él:

  ```bash
  SF_E2E_CONFIG=<configuración de una factoría de pruebas> \
    go test -tags e2e -count=1 -v ./engine/internal/github/...
  ```

  - `SF_E2E_CONFIG` es una configuración de factoría completa y válida, con una rama de desarrollo
    que existe; sin la variable, la prueba se salta.
  - Antes: ningún issue `[e2e:` abierto ni proyecto `[e2e:github]` de una ejecución anterior, y el
    workflow «Auto-add» del tablero apagado (si un issue nuevo ya tiene tarjeta, la prueba para).
  - Si el repositorio no tiene tablero, lo crea, como el Engine.
  - Si se corta antes de acabar (Ctrl+C), el proyecto `[e2e:github] <fecha>` hay que borrarlo a
    mano.
- **`e2e`, el Engine**: una vuelta del Engine compilado, con GitHub, sbx y Claude de verdad (gasta
  cuota: dos sesiones, `decidir-fase` y Planeando). Crea un issue `[e2e:engine] <fecha> …` con una
  lista de planes, lo pone en Pendiente con `gh` y la cuenta del token, y lanza
  `software-factory --config <fichero> --run-once -i <N>`. Comprueba la salida 0, los comentarios
  `### Fase: Planeando` y su informe de vuelta, los commits de `issue-N` y la telemetría:

  ```bash
  SF_E2E_CONFIG=<configuración de una factoría de pruebas> \
    go test -tags e2e -count=1 -v -timeout 90m ./engine/cmd/software-factory/...
  ```

  - `SF_E2E_CONFIG` es la configuración completa de la factoría, la que se le da al Engine; sin la
    variable, la prueba se salta. Necesita `gh` en el `PATH`, además de lo que necesita el Engine.
  - Antes: el tablero ya existe (el Engine ha arrancado alguna vez sobre el repositorio), ningún
    Engine en marcha sobre él, el workflow «Auto-add» del tablero apagado y ningún issue abierto que
    no sea de una prueba.
  - Siempre con `-timeout`: sin él, `go test` corta a los 10 minutos sin limpiar. La prueba para el
    Engine unos minutos antes de ese plazo, para que dé tiempo a la limpieza.
  - Al acabar, también si falla, deja la tarjeta en Backlog, cierra el issue como not planned y borra
    su rama `issue-N`. El sandbox del issue lo borra el Engine la próxima vez que arranque.

Las pruebas no se lanzan nunca con variables `GIT_DIR`, `GIT_WORK_TREE`, `GIT_INDEX_FILE` u otras que
digan a git qué repositorio usar: las pruebas con git real escribirían en ese repositorio.

## Cómo añadir un Brain nuevo

Un Brain nuevo es **una carpeta nueva** en `brain/<tipo>/`: va embebido en el binario sin cambiar
código, y una factoría lo elige con `"brain": "<tipo>"`. Lleva:

- `brain.json`: el nombre (el de su plantilla, `software-factory-<nombre>:<hash>`), las fases en
  orden y el skill, el modelo y el tiempo máximo de cada tipo de agente (`decidir-fase`, `fase`,
  `fusionar`, `respuestas-dudas` y `respuestas-cerrar`), más `verificar_timeout_s` para la red de
  seguridad. Cada fase es una columna del tablero, y no puede llamarse como una columna o un estado
  de la fábrica (Backlog, Pendiente, Hecho, Humano, Respondido, Terminado, Error, Fusionando). El
  skill del agente `fase` lleva `{fase}`, que se cambia por el nombre de la fase en minúsculas, sin
  acentos y con guiones («Creando tests» → `do-factory-fase-creando-tests`).
- `plantilla/Dockerfile`: la plantilla del sandbox, con todo lo que necesita ese tipo de proyecto.
  Toda la carpeta `plantilla/` es su contexto de construcción.
- `skills/`: un `SKILL.md` por cada skill de `brain.json` (y los que estos usen). Se copian a
  `~/.claude/skills/` del sandbox antes de cada sesión.
- `agents/`, si tiene subagentes: se copian a `~/.claude/agents/`.
- `proyecto/`: la documentación para los proyectos, que no se copia al sandbox.

[`brain/java-angular/`](brain/java-angular/) sirve de modelo. Mientras se escribe, se prueba sin
recompilar con `--brain <carpeta>`. El Engine comprueba el Brain al arrancar y, si no vale, sale con
1 diciendo qué falta («Brain inválido»).

## Glosario

Los identificadores del código van en inglés; los textos, el log y los comentarios, en español.

| Código | Español |
| --- | --- |
| Round | ronda |
| Turn | vuelta |
| Phase | fase |
| Column | columna |
| SafetyNet | red de seguridad |
| Doubt | duda |
| Answer | respuesta |
| Board | tablero |

- **Vuelta**: una pasada del bucle, que trabaja un issue.
- **Ronda**: un comentario de la fábrica que pregunta algo a la persona y pasa el issue a Humano.
  Vale solo mientras está abierta.
- **Red de seguridad**: `proyecto.sh verificar` en un sandbox nuevo, sin Claude, antes de pedir la
  revisión y antes de subir la fusión.
- **Rama de desarrollo**: la del campo `rama`, de la que salen las `issue-N` y en la que se fusionan.
