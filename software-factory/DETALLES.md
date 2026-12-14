# Software Factory: detalles

Lo que no hace falta para instalar y usar la fábrica (eso está en el [README](README.md)): qué hace al
arrancar, `--run-once`, esperas y fallos, cómo se para, la carpeta de trabajo, varias factorías en una
máquina, las pruebas, cómo añadir un Brain y el glosario.

## Qué hace al arrancar

1. Lee la configuración y coge el cerrojo del repositorio: **un Engine por repositorio y máquina**.
   Un segundo Engine del mismo repositorio sale con 1 («ya hay una factoría de … en esta máquina»).
2. Comprueba lo que, si falla, le hace salir con 1: el Brain, que estén instaladas `git`, `gh`,
   `github-issue.sh`, `github-kanban.sh`, `git-manager.sh` y `agent-sandbox.sh`, y el token.
3. Mira que la rama de desarrollo existe en GitHub, y clona el repositorio en la carpeta de trabajo
   o trae el que ya tiene. Si el clon está roto, lo vacía y lo vuelve a clonar una vez (y borra los
   worktrees, que eran del clon anterior); si es de otro repositorio, sale con 1 sin tocarlo.
4. Comprueba lo que, si falla, **espera** (lo dice en el log y lo vuelve a mirar cada `espera_min`,
   sin salir, repitiendo también el paso 3): la rama de desarrollo, que la máquina está lista para
   los agentes (`agent-sandbox.sh setup --check`) y `do-software-factory-build` en la rama de
   desarrollo, y en esa misma comprobación prepara **el tablero**. Se arregla sin relanzar el
   Engine. El tablero es, entre los proyectos de la cuenta dueña del repositorio, el que se llama
   como el repositorio (si hay varios, el que está enlazado al repositorio; si sigue sin estar
   claro, espera). Si no hay ninguno, lo crea. Lo enlaza al repositorio y le pone las columnas
   (Backlog, Pendiente, una por fase del Brain, Hecho, Humano y Respondido) y una vista de tablero
   `Kanban`. Si cambian las fases, completa las columnas sin perder las tarjetas; las que sobran se
   borran si ninguna tarjeta las usa y, si no, se quedan al final, y sus issues no se cogen hasta que
   la persona los mueva a otra columna. No está probado con repositorios de una organización.
5. Avisa en el log de lo que conviene arreglar pero no impide trabajar: `persona` igual a la cuenta
   del token.
6. Crea la etiqueta `agente trabajando`.
7. Escribe los skills del Brain en la carpeta de trabajo, borrando los de antes.
8. Limpia los restos de una caída anterior ([abajo](#parar)).

## `--run-once`

Hace **una vuelta** y sale con **0**, también si no había ningún issue que coger o si la vuelta ha
fallado por culpa del issue (el fallo se cuenta como siempre). Es para pruebas y para lanzarlo a mano.

Nunca se queda esperando. Si algo le haría esperar, sale con **1**, sin esperar, con el motivo en el
log:

- una comprobación del arranque que espera (la máquina para los agentes, la rama de desarrollo,
  `do-software-factory-build`, el tablero, también si es ambiguo);
- que falte `do-software-factory-build` en la rama de desarrollo al empezar la vuelta;
- un fallo de infraestructura (GitHub, la red o agent-sandbox);
- la cuota de Claude agotada.

Antes de salir deshace lo que la vuelta tenga a medias, como en una [parada](#parar): no sube lo que
quede pendiente y su línea final en la telemetría es `cortada`, que no cuenta para nada. Con la
cuota agotada la línea es `cuota`, que tampoco cuenta, y los commits de una sesión de fase o las
notas de una de fusionar sí se suben, como en el modo normal ([abajo](#esperas-fallos-y-cuota)).

## Esperas, fallos y cuota

- **Entre vueltas** espera 20 s (GitHub tarda unos segundos en enseñar lo que se acaba de escribir).
  Sin issues que coger, duerme `espera_min`.
- **Fallo de infraestructura** (GitHub caído o sin cupo, la red, o agent-sandbox: sbx, docker, la
  VM, el proyecto ocupado o una VM parada desde fuera): repite la misma operación, sin contarlo en
  ningún issue y sin pararse, tras esperar 1, 2, 5 y 10 minutos y después cada 10 (con el cupo de GitHub agotado, hasta la hora que da GitHub). Lo dice en el log.
- **Fallo de un issue** (la sesión del agente se pasa de tiempo o no devuelve lo que debe, toca lo
  que no puede, GitHub rechaza su push…): no se comenta en el issue; queda en el log y en su
  telemetría, y la vuelta siguiente lo reintenta. Con `fallos_max` fallos seguidos, pregunta a la
  persona («Fallos: falta tu ayuda»). Los commits de una sesión de fase que falla se suben igual,
  sin informe (salvo que haya tocado lo que no puede o reescrito la historia); los de los demás
  agentes se descartan. Si falla la de fusionar, se cancela el merge y solo se suben sus notas.
- **Cuota de Claude agotada**: la vuelta acaba con la línea `cuota`, que no cuenta ni para el tope
  ni para los fallos, los commits de la sesión siguen la regla de los fallos y el Engine espera
  (1, 2, 5, 10 minutos…) antes de la vuelta siguiente.

## Parar

**Ctrl+C o SIGTERM**: la parada es limpia y sale con **0**:

- no coge trabajo nuevo y para sus procesos hijos;
- si hay un agente trabajando, agent-sandbox para su VM y la borra;
- **no sube nada pendiente de la vuelta cortada**: lo que el agente haya hecho y no estuviera ya
  subido se pierde;
- escribe en la telemetría del issue la línea final `cortada`, que no cuenta ni para el tope ni para
  los fallos;
- deja el worktree del issue sin merge a medias ni cambios sin commitear;
- quita la etiqueta `agente trabajando` y suelta los cerrojos.

Puede tardar hasta un par de minutos en dejarlo todo; un segundo Ctrl+C no lo acelera (para matarlo
de golpe hace falta `kill -9`, que cuenta como una caída). Lo que quede a medias lo recoge el
arranque siguiente: quita la etiqueta de todos los issues y borra los worktrees de los cerrados. El
de un issue abierto se limpia al empezar su vuelta: vuelve a como está su rama en GitHub, sin subir
nada de él. La vuelta cortada se repite. Las VM que queden huérfanas las limpia agent-sandbox.

Si el Engine se cae sin parada limpia (un `kill -9`, un corte de luz), la vuelta que estaba a medias
cuenta como un fallo del issue: así, un issue que tumba el Engine una y otra vez acaba preguntando a
la persona en vez de repetirse para siempre.

## Git: nunca se fuerza nada

Ni el Engine ni los agentes fuerzan nada en git: ningún `push --force`, ningún `reset` de una rama
remota. Todo push es de avance rápido. Si algo solo saldría forzando (alguien ha reescrito
la rama del issue, GitHub rechaza un push), **se pierde ese trabajo** (los commits de esa sesión no
se suben) y el proceso sigue: la vuelta cuenta como fallida y la siguiente empieza desde lo que hay
en GitHub.
Al cerrar, si alguien sube a la vez a la rama de desarrollo o a la del issue, lo intenta hasta tres
veces en total; a la tercera es un fallo de la vuelta y el issue se queda en Respondido.

Un push rechazado por una protección de rama o un hook del repositorio no se reintenta: la vuelta
falla con el mensaje de GitHub.

## La carpeta de trabajo

Una por factoría (`carpeta_trabajo`); dos factorías no comparten carpeta. Si no existen, el Engine
crea la carpeta y las de dentro con permisos 700 (las que ya existen se quedan como estén), y el log
y la telemetría con 600:

```
<carpeta_trabajo>/
├── clon/                    clon propio del repositorio, en la rama de desarrollo; sin secretos
├── clon-wt-issue_N_slug/    un worktree por issue empezado y sin cerrar, en su rama
├── brain/skills/            los skills del Brain que ven los agentes; se rehacen en cada arranque
├── logs/
│   ├── engine.log           log de hoy
│   └── engine-AAAA-MM-DD.log  logs de días anteriores (se borran a los 30 días)
└── issues/<N>/
    ├── telemetria.jsonl     una línea por sesión de agente y por red de seguridad, y dos por vuelta
    ├── verificar.log        salida de la última red de seguridad
    ├── verificar-<AAAAMMDD-HHMMSS>/  resultados de agent-sandbox de cada red de seguridad
    └── sesiones/<AAAAMMDD-HHMMSS>-<tipo>/  una carpeta por agente lanzado
        ├── entrada/         entrada.json y los esquemas: lo que se le da al agente, de solo lectura
        ├── salida/          resultados de agent-sandbox (result.json, transcript.jsonl…)
        ├── agent-sandbox.log  lo que escribe agent-sandbox
        └── texto.txt        el último mensaje del agente
```

- **`clon/` y los worktrees son del Engine**: no se trabaja en ellos. `clon/` tiene sacada la rama de
  desarrollo, y es la carpeta principal desde la que `git-manager.sh` crea cada worktree. Si al
  arrancar el clon está roto, lo vacía y lo vuelve a clonar una vez.
- **El worktree de un issue** se borra al cerrarlo desde la fábrica; el de un issue cerrado de otra
  forma, en la vuelta o el arranque siguiente (la rama se conserva en GitHub).
- **`issues/<N>/` no se borra al cerrar el issue**: si se reabre, la numeración de vueltas sigue. La
  telemetría entra en git una sola vez, en el commit del cierre, como
  `<carpeta del issue>/telemetria.jsonl`.
- Cuando se repite un agente o una red de seguridad por un fallo de infraestructura, los resultados
  del intento anterior se conservan, en una carpeta `…-intento-N` o en otra `verificar-…`.
- Si la carpeta de trabajo tiene el clon de **otro repositorio**, el Engine sale con 1 sin tocarla: se
  usa otra carpeta o se borra la vieja entera.

## Varias factorías en una máquina

- Cada factoría tiene **su configuración y su carpeta de trabajo**, y se lanza con su propio
  `software-factory --config ...`. Todas con **el mismo usuario del sistema**.
- **Un Engine por repositorio y máquina**: el cerrojo es
  `/run/lock/software-factory-<dueño>-<repo>-<hash>.lock`.
- **Las VM las nombra, crea y borra agent-sandbox**: una por cada agente y por cada red de
  seguridad, sobre una carpeta de la factoría que la lanza.
- **La plantilla de las VM es una** para todas, `agent-sandbox:latest`, la que construye
  `agent-sandbox.sh setup`.
- **El daemon de sbx es de toda la máquina**. Cuando sbx se actualiza y pide reiniciarlo, el Engine
  no lo reinicia: espera, y lo hace la persona con `sbx daemon restart`, que para las VM de todas
  las factorías.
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

- **`integration`**: el paquete `agentsandbox` contra `agent-sandbox.sh` de verdad, con una sesión
  de Claude (Haiku, gasta cuota). Solo con `SF_IT_AGENTSANDBOX=1`, y necesita que
  `agent-sandbox.sh setup --check` salga con 0:

  ```bash
  SF_IT_AGENTSANDBOX=1 go test -tags integration -run Integration \
    ./engine/internal/integraciones/agentsandbox/...
  ```

- **`skills`**: el banco de pruebas de los skills del Brain. Lanza cada caso de
  [`engine/internal/factory/testdata/skills/`](engine/internal/factory/testdata/skills/) en una VM
  de agent-sandbox, sobre el worktree de un issue, con `git-manager.sh` y `agent-sandbox.sh` de
  verdad. Los casos sin `orden` en su `caso.json` lanzan una sesión de Claude de verdad (gastan
  cuota); los que llevan `orden` la lanzan en la VM, sin Claude. Solo con `SF_SKILLS=1`, con la
  máquina lista (`agent-sandbox.sh setup`) y siempre con `-timeout` (`go test` corta a los 10
  minutos sin limpiar):

  ```bash
  SF_SKILLS=1 SF_SKILLS_REPO=<copia del repositorio de prueba> \
    go test -tags skills -timeout 3h -run Skills ./engine/internal/factory/...
  ```

  - `SF_SKILLS_REPO` es opcional: la ruta o la URL de una copia del repositorio de prueba (un
    proyecto Java + Angular). Sin ella, lo clona de GitHub (`skillsSource` en
    [`skills_test.go`](engine/internal/factory/skills_test.go)). No escribe nunca en él.
  - Un caso solo: `-run Skills/<carpeta del caso>`. Con `-v` se ve la salida de cada sesión.
- **GitHub de verdad**: el paquete `github` no habla con la API, lanza las órdenes del kit
  `github-issue.sh` y `github-kanban.sh`, así que la prueba contra GitHub de verdad es la de esas
  órdenes: [`github/tests/e2e.sh`](../github/tests/e2e.sh), que se lanza a mano desde la raíz del kit.
  **Escribe en el repositorio** que se le da; qué necesita y qué crea, en
  [`github/tests/README.md`](../github/tests/README.md#e2esh).
- **`e2e`, el Engine**: una vuelta del Engine compilado, con GitHub, agent-sandbox y Claude de
  verdad (gasta cuota: dos sesiones, `decidir-fase` y Planeando). Crea un issue `[e2e:engine] <fecha> …` con una
  lista de planes, lo pone en Pendiente con la cuenta del token, y lanza
  `software-factory --config <fichero> --run-once -i <N>`. Comprueba la salida 0, los comentarios
  `### Fase: Planeando` y su informe de vuelta, los commits de la rama `issue_N_slug` y la
  telemetría:

  ```bash
  SF_E2E_CONFIG=<configuración de una factoría de pruebas> \
    go test -tags e2e -count=1 -v -timeout 90m ./engine/cmd/software-factory/...
  ```

  - `SF_E2E_CONFIG` es la configuración completa de la factoría, la que se le da al Engine; sin la
    variable, la prueba se salta. Necesita lo mismo que el Engine.
  - Antes: el tablero ya existe (el Engine ha arrancado alguna vez sobre el repositorio), ningún
    Engine en marcha sobre él, el workflow «Auto-add» del tablero apagado y ningún issue abierto que
    no sea de una prueba.
  - Siempre con `-timeout`: sin él, `go test` corta a los 10 minutos sin limpiar. La prueba para el
    Engine unos minutos antes de ese plazo, para que dé tiempo a la limpieza.
  - Al acabar, también si falla, deja la tarjeta en Backlog, cierra el issue como not planned y borra
    su rama `issue_N_slug`.

Las pruebas no se lanzan nunca con variables `GIT_DIR`, `GIT_WORK_TREE`, `GIT_INDEX_FILE` u otras que
digan a git qué repositorio usar: las pruebas con git real escribirían en ese repositorio.

## Cómo añadir un Brain nuevo

Un Brain nuevo es **una carpeta nueva** en `brain/<tipo>/`: va embebido en el binario sin cambiar
código, y una factoría lo elige con `"brain": "<tipo>"`. Lleva:

- `brain.json`: el nombre, las fases en orden y el skill, el modelo y el tiempo máximo de cada tipo
  de agente (`decidir-fase`, `fase`, `fusionar`, `respuestas-dudas` y `respuestas-cerrar`), más
  `verificar_timeout_s` para la red de seguridad. Cada fase es una columna del tablero, y no puede
  llamarse como una columna o un estado de la fábrica (Backlog, Pendiente, Hecho, Humano,
  Respondido, Terminado, Error, Fusionando). El skill del agente `fase` lleva `{fase}`, que se cambia
  por el nombre de la fase en minúsculas, sin acentos y con guiones («Creando tests» →
  `do-factory-fase-creando-tests`).
- `skills/`: un `SKILL.md` por cada skill de `brain.json` (y los que estos usen). Son los únicos
  skills del usuario que ve el agente, además de los del proyecto. Cada agente se lanza con
  `/<skill> <ruta de entrada.json>`, y los esquemas de salida están en `esquemas/`, al lado.
- `agents/`, si tiene subagentes: hoy no llegan al agente, porque agent-sandbox no tiene una opción
  para ello.
- `proyecto/`: la documentación para los proyectos, que no se copia a la VM.

La VM no es del Brain: todos usan la plantilla de agent-sandbox
([`Dockerfile`](../agent-sandbox/lib/template/Dockerfile)).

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
- **Red de seguridad**: `proyecto.sh verificar` en una VM nueva, sin agente, antes de pedir la
  revisión y antes de subir la fusión.
- **Rama de desarrollo**: la del campo `rama`, de la que salen las `issue_N_slug` y en la que se
  fusionan.
