# Software Factory: detalles

Lo que no hace falta para instalar y usar la fábrica (eso está en el [README](README.md)): qué hace al
arrancar, `--run-once`, esperas y fallos, cómo se para, la carpeta de trabajo, varias factorías en una
máquina, las pruebas, cómo añadir un Brain y el glosario.

## Qué hace al arrancar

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
   Claude y `do-software-factory-build` en la rama de desarrollo, y en esa misma comprobación prepara **el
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

## `--run-once`

Hace **una vuelta** y sale con **0**, también si no había ningún issue que coger o si la vuelta ha
fallado por culpa del issue (el fallo se cuenta como siempre). Es para pruebas y para lanzarlo a mano.

Nunca se queda esperando. Si algo le haría esperar, sale con **1**, sin esperar, con el motivo en el
log:

- una comprobación del arranque que espera (el daemon de sbx, el login de Claude, la rama de
  desarrollo, `do-software-factory-build`, el tablero, también si es ambiguo);
- que falte `do-software-factory-build` en la rama de desarrollo al empezar la vuelta;
- un fallo de infraestructura (GitHub, la red, sbx o docker);
- la cuota de Claude agotada.

Antes de salir deshace lo que la vuelta tenga a medias, como en una [parada](#parar): no sube lo que
quede pendiente y su línea final en la telemetría es `cortada`, que no cuenta para nada. Con la
cuota agotada la línea es `cuota`, que tampoco cuenta, y los commits de una sesión de fase o de
fusionar sí se suben, como en el modo normal ([abajo](#esperas-fallos-y-cuota)).

## Esperas, fallos y cuota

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

- **`integration`**: los paquetes `sbx` y `sandboxes` contra sbx y docker de verdad. Solo con `SF_IT_SBX=1`:

  ```bash
  SF_IT_SBX=1 go test -tags integration ./engine/internal/sbx/... ./engine/internal/sandboxes/...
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
