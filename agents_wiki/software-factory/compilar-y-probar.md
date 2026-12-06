---
description: Cómo se compila, se lanza a mano y se prueba el módulo Go (el uso, en el README del Engine; aquí, el cerrojo, la parada con un segundo Ctrl-C, --brain, comprobar que el token no se filtra, el banco de pruebas de skills con el tag skills, sin_do_proyecto, checkOptions, checkCommands, checkSkills con la transcripción de Claude Code, checkMerged en fusionar con los commits ya filtrados, checkAnswerOutput en respuestas-*, los textos de comment.New(), la salida con -v, bases solo en ramas remotas de la copia, cómo se montan los casos de fase, de fusionar y de respuestas-* y cuánto tardan), cómo se lanza la e2e del Engine (la orden con -timeout 90m y por qué no ./..., qué necesita y qué deja), qué reglas del linter no se tocan (depguard también en las pruebas, que por eso hablan con GitHub por gh) y las trampas de golangci-lint v2 que condicionan su configuración.
---

# Compilar, lanzar, probar y pasar el linter en la Software Factory

Las órdenes de compilar y probar están en [`/software-factory/DETALLES.md`](/software-factory/DETALLES.md#cómo-se-prueba) y se lanzan desde
`/software-factory/` después de `source ~/.profile` (ver [entorno](entorno.md)). La configuración
del linter es [`/software-factory/.golangci.yml`](/software-factory/.golangci.yml) y lo que vigila
se cuenta en [Linter](#linter).

## Compilar

- `go build ./engine/cmd/software-factory` deja el binario `software-factory` en la raíz del módulo;
  `.gitignore` lo ignora.
- `go.mod` lleva solo la línea `go` con la versión instalada, sin `toolchain`: si son iguales,
  `go mod tidy` la borra y escrita a mano `go build` pide pasar `go mod tidy` (ADR-01 de
  [ADR.md](ADR.md)).
- La release la hace GoReleaser al subir una etiqueta `vX.Y.Z`: el workflow
  [`/.github/workflows/release.yml`](/.github/workflows/release.yml) usa
  [`/software-factory/.goreleaser.yaml`](/software-factory/.goreleaser.yaml) y publica en GitHub un
  `tar.gz` con el binario y los README, más `checksums.txt`. Solo hay Linux x86-64 (la fábrica depende
  de KVM, sbx y docker) y el binario sale estático (`CGO_ENABLED=0`). Para probar la configuración sin
  publicar nada, desde `/software-factory/`: `goreleaser release --snapshot --clean` (deja `dist/`,
  que `.gitignore` ignora). El nombre de la etiqueta no lleva el prefijo `software-factory/`, así que
  Go no la toma por una versión del módulo.

## Lanzar el Engine a mano

Cómo se lanza una factoría (opciones, códigos de salida, dónde va el log, qué hace al arrancar y
cómo se para) está en el [README del Engine](/software-factory/README.md#lanzar-una-factoría), que
es la guía de uso, y en sus [detalles](/software-factory/DETALLES.md); aquí no se repite. Lo que sirve además al desarrollar:

- `go build -o <binario> ./engine/cmd/software-factory` y `<binario> --config <factoría>.json`. Las
  opciones están en `usage`, en
  [`main.go`](/software-factory/engine/cmd/software-factory/main.go).
- **El cerrojo** es `/run/lock/software-factory-<dueño>-<repo>-<6 hex>.lock`; `lslocks` dice qué
  proceso lo tiene. El fichero se queda al acabar, y es lo normal (ver [lock](lock.md)).
- **Parar**: durante el arranque escribe «parada durante el arranque» y sale con 0. Un segundo
  Ctrl-C no acorta la parada; solo `kill -9`, que cuenta como caída (ver [factory](factory.md)).
- **Un repositorio sin el skill `do-proyecto`** en la rama de desarrollo deja el arranque esperando
  cada `espera_min`, con el motivo en el log, después de clonar: sirve para ver el clon y el log sin
  que el Engine coja issues.
- **`--brain <carpeta>`** carga el Brain de esa carpeta en vez del embebido: con una copia de
  `brain/java-angular` sin algo que pide (`plantilla/Dockerfile`, `brain.json`) se ve el «Brain
  inválido».
- **Que el token no se filtra** (en `clon/.git/config`, el log o la salida) se mira con un script
  que lo lee del JSON de la factoría y solo cuenta apariciones, sin escribirlo nunca: un `grep` con
  el token en la orden lo deja en el historial y en `ps`.
- **Con un token inventado** el Engine sale con 1 al comprobarlo (401), antes de clonar y después
  del cerrojo y del Brain: vale para probar esos dos pasos sin tocar el clon de una factoría.

## Sacar una versión

Solo se incrementa el **dígito de en medio**: `v0.1.0`, `v0.2.0`, `v0.3.0`… (ADR-156). Con el trabajo
ya subido a `master`, desde cualquier carpeta del repositorio:

```bash
ultima=$(git tag --list 'v*' --sort=-v:refname | head -1)        # vacía si aún no hay ninguna
siguiente=$(echo "${ultima:-v0.0.0}" | awk -F. '{printf "%s.%d.0\n", $1, $2+1}')
git tag "$siguiente" && git push origin "$siguiente"
```

Subir la etiqueta lanza el workflow `release` (pestaña Actions de GitHub), que tarda un par de
minutos y deja la versión en las releases del repositorio. Si falla, el log de esa ejecución dice por
qué; para repetirla se borra la etiqueta (`git push origin :refs/tags/<etiqueta>` y `git tag -d
<etiqueta>`) y se vuelve a subir. Antes de etiquetar se puede probar la configuración sin publicar
nada con `goreleaser release --snapshot --clean` (ver arriba).

## Linter

`golangci-lint run` comprueba también el formato (`gofumpt` y `goimports`); `golangci-lint fmt`
lo arregla y `golangci-lint fmt --diff` enseña qué cambiaría.

Reglas al tocar el código:

- Un aviso del linter se arregla en el código: nada de `//nolint` ni de cambiar `.golangci.yml`
  para que pase, salvo que lo pida una decisión de [ADR.md](ADR.md).
- Las reglas de `depguard` (`$all`) miran también los `_test.go`: un test que lance un proceso lo
  hace con `proc`, no con `os/exec`. Tampoco pueden importar
  go-github ni githubv4 fuera de `engine/internal/github`: las pruebas de `cmd/` que escriben en
  GitHub lo hacen con el CLI `gh` y `GH_TOKEN` (ADR-153 de [ADR.md](ADR.md)).
- Una interfaz de más de 10 métodos solo vale en `git/git.go`, `github/github.go`,
  `sandbox/sandbox.go` y `comment/comment.go` de `engine/internal/`, hasta 25 (ADR-03). Una
  interfaz de borde nueva en otro fichero obliga a cambiar la ruta de esa exclusión.

## Trampas de golangci-lint v2 (2.15)

- **Rutas de `exclusions.rules`**: se resuelven respecto a la carpeta de `.golangci.yml`, así que
  `^engine/...` funciona aunque el linter se lance desde una subcarpeta.
- **`pkg` de `depguard` casa por prefijo**: `.../internal/git` casaría también con
  `.../internal/github`. Para un paquete concreto se ancla con `$` (`.../internal/git$`).
- **No se puede ajustar un linter por ruta**: los ajustes de `linters.settings` son para todo el
  módulo. Un tope distinto en unos ficheros se emula con una exclusión por `path` y `text` del
  mensaje (ADR-03).
- **`revive:var-naming` ya no mira los nombres de paquete** (`utils`, `common`…): lo hace
  `package-naming` (ADR-04).
- **`forbidigo` sin tipos compara texto**: `^log\.` casaría con una variable `log` de tipo
  `*slog.Logger`; por eso va con `analyze-types: true` (ADR-05). Sin anclar, `log\.` casa también
  con `slog.`.
- **`errcheck` y `fmt.Fprint*`**: no avisa si se escribe en `os.Stderr` (está en sus exclusiones),
  pero sí sobre un `io.Writer` cualquiera (ADR-06).
- **`gosec` G304** avisa de `os.ReadFile(ruta)` con la ruta en una variable, también si la ruta es
  un `filepath.Join(...)` de literales y también en los tests. Se arregla con
  `os.ReadFile(filepath.Clean(ruta))`, sin `//nolint`.
- **`gosec` G302** avisa de un `os.Chmod` con una constante que lleve el bit de ejecución, aunque
  sea restrictiva (`0o500`). En un test que quite permisos se lee el modo con `os.Stat`, se le
  quitan bits (`&^0o222`) y al acabar se restaura. Un guion de prueba ejecutable se escribe con
  `0o600` (G306 avisa de un `os.WriteFile` con más) y luego se hace
  `os.Chmod(ruta, modo|0o100)` con el modo de `os.Stat` (`writeScript` en
  [`git/config_test.go`](/software-factory/engine/internal/git/config_test.go)).
- **`gosec` G101** toma por una credencial escrita en el código una constante de nombre `token` con
  un valor de mucha entropía, también en los tests (`"ghp_tokenDePrueba1234567890"` salta;
  `"ghp_secreto123"` pasa). En un test se usa un token de prueba corto, sin `//nolint`.
- **`staticcheck` ST1005** toma un mensaje de error que acaba en `..` por uno que acaba en
  puntuación y lo rechaza. Se arregla poniendo los puntos entre comillas (`«..»`).
- **`unparam`** mira también los helpers de los tests: avisa de uno que siempre recibe el mismo
  argumento.
- **`funlen`** (80 líneas, 50 sentencias) mira también los tests: una tabla de casos larga va en
  una función aparte que la devuelve (`invalidCases()` en
  [`brain/load_test.go`](/software-factory/engine/internal/brain/load_test.go)) y el test solo la
  recorre.

## Tests

- **Nunca se lanzan con variables `GIT_*` que digan a git qué repositorio usar** (`GIT_DIR`,
  `GIT_INDEX_FILE`, `GIT_WORK_TREE`…): las pruebas que lanzan git real escribirían en ese
  repositorio. Un paquete que pruebe con git real lleva un `TestMain` con
  `git.ClearInheritedRepo()`. Qué pasó y cómo se arregla, en [git](git.md).
- **Las pruebas contra GitHub real llevan `//go:build e2e`**: `go test ./...` y `golangci-lint run`
  no las ven. Se comprueba que compilan con `go vet -tags e2e ./...` y
  `golangci-lint run --build-tags e2e`, y solo las lanza la persona, porque escriben en GitHub. Cómo
  se lanzan y qué dejan, en [el cliente de GitHub](github.md#prueba-contra-github-e2e).
- **La e2e del Engine** está en
  [`engine/cmd/software-factory/e2e_test.go`](/software-factory/engine/cmd/software-factory/e2e_test.go),
  también con `//go:build e2e`, y gasta cuota de Claude (dos sesiones). Se lanza desde
  `/software-factory/` con:

  ```bash
  SF_E2E_CONFIG=$HOME/factorias/prueba-bucle-ralph.json go test -tags e2e -count=1 -v -timeout 90m ./engine/cmd/software-factory/...
  ```

  - **`-timeout 90m`**: sin él, `go test` corta a los 10 minutos y la vuelta con Claude no cabe;
    además, cuando vence el `-timeout`, `go test` no corre los `t.Cleanup`.
  - **`./engine/cmd/software-factory/...` y no `./...`**: con `./...` correrían a la vez las dos
    e2e (la del cliente de GitHub y la del Engine) contra el mismo repositorio y el mismo tablero.
  - Necesita `gh` en el `PATH`, el tablero ya creado por el Engine, el workflow Auto-add apagado y
    ningún Engine en marcha. Deja el issue cerrado como not planned y en Backlog, `issue-N`
    borrada y el sandbox vivo hasta el siguiente arranque del Engine. La vuelta entera tarda unos
    2 minutos. Qué comprueba, qué hacer si se mata con `kill` y por qué la prueba habla con GitHub
    por `gh` (la regla de `depguard` de abajo), en
    [github](github.md#prueba-del-engine-contra-github-sbx-y-claude-e2e).
- **Las pruebas contra sbx real llevan `//go:build integration`** y solo corren con
  `SF_IT_SBX=1`: `SF_IT_SBX=1 go test -tags integration ./engine/internal/sandbox/...` (unos
  165 s el paquete entero; qué test se lleva el tiempo, en [sandbox](sandbox.md#pruebas)).
  Solo crean sandboxes con el prefijo de prueba (`sfit-`) y los borran al acabar; los sandboxes de
  la persona no se tocan. `go test ./...` y `golangci-lint run` no las ven: el linter se pasa
  también con `golangci-lint run --build-tags integration`, y que compilan se comprueba con
  `go vet -tags integration ./...`. Qué necesitan, en [sandbox](sandbox.md#pruebas).
- **El banco de pruebas de los skills del Brain lleva `//go:build skills`** y solo corre con
  `SF_IT_SBX=1`: lanza los skills en un sandbox real. Cómo se lanza y qué necesita, en
  [su apartado](#banco-de-pruebas-de-los-skills-tag-skills).
- `go vet`, que también lanza `go test`, avisa de un verbo que no casa con el tipo (`%d` sobre un
  string) si el formato es un literal. Un test que pruebe varios verbos sobre el mismo valor los
  pone en una variable (`for _, verb := range []string{...}`).
- `forbidigo` prohíbe `time.Sleep` también en los tests. Lo que dependa del reloj (esperas, la
  fecha) se prueba dentro de `synctest.Test` y el reloj falso se avanza con `<-time.After(d)`. Un
  test que dependa de la fecha y no vaya en `synctest` puede fallar si se lanza al cruzar la
  medianoche. Más en [el log del Engine](log.md#pruebas).
- Dentro de `synctest`, una espera que reintenta con `time.After` y no acaba nunca cuelga la prueba
  en vez de fallar: se le pasa un contexto con plazo. Más en [lock](lock.md#pruebas).
- Las pruebas que lanzan procesos reales se sincronizan con lo que escribe el proceso, no con
  esperas fijas. Más en [proc](proc.md#pruebas-con-procesos-reales).
- **Un proceso hijo escrito en Go** es el propio binario de la prueba: se relanza `os.Args[0]` con
  `proc` (no `os/exec`), `-test.run=^TestChildProcess$` y una variable de entorno que lo activa; sin
  ella, `TestChildProcess` se salta. El resultado que espera la prueba tiene que ser un código de
  salida distinto de 0: un hijo al que no le llega la variable sale con 0 y daría un falso
  aprobado. Ejemplo en
  [`lock_test.go`](/software-factory/engine/internal/lock/lock_test.go).

## Banco de pruebas de los skills (tag `skills`)

[`skills_test.go`](/software-factory/engine/internal/factory/skills_test.go) lanza cada caso de
[`testdata/skills/`](/software-factory/engine/internal/factory/testdata/skills/) en un sandbox con la
plantilla real del Brain, sobre un clon de prueba-bucle-ralph que hace de clon del Engine. Desde
`/software-factory/`:

```bash
SF_IT_SBX=1 SF_SKILLS_REPO=<copia de prueba-bucle-ralph> \
  go test -tags skills -timeout 3h -run Skills ./engine/internal/factory/...
```

- **`SF_SKILLS_REPO`** es opcional: una ruta o una URL de una copia de prueba-bucle-ralph. Sin él se
  clona de GitHub. El repositorio se clona con `clone --bare --no-hardlinks` en un `t.TempDir()` y
  no se escribe nunca en él (ADR-141 de [ADR.md](ADR.md)). Ese clon **solo copia las ramas locales**
  de la copia, no sus `origin/*`: la `base` de un caso tiene que ser una rama local de la copia o un
  commit.
- **Una `base` que es un commit alcanzable solo desde una rama remota de la copia** (la de
  `decidir-creando-tests`, que en una copia local solo se alcanza desde `origin/issue-22`) funciona
  con `SF_SKILLS_REPO` como ruta: un `clone` de una ruta local copia todos los objetos, no solo los
  alcanzables desde sus ramas, y el clon `work` sale del bare igual. Sin `SF_SKILLS_REPO`, el clon de
  GitHub trae lo alcanzable desde sus ramas, así que el caso depende de que la rama siga allí.
- **Siempre con `-timeout`**: `go test` corta a los 10 minutos sin pasar por `t.Cleanup`, y el
  sandbox se quedaría hasta la vez siguiente. Una sesión de agente puede durar su `timeout_s` de
  `brain.json` (hasta 7200 s una fase). Los casos sin Claude tardan en total menos de un minuto, y
  los tres `decidir-*` (`-run Skills/decidir`), alrededor de un minuto, con sesiones de 10 a 25 s.
  Los cuatro `fase-*` (`-run Skills/fase`) tardan unos 6 minutos, con sesiones de unos 25 s
  (planeando) a unos 2 minutos, y los siete de `-run 'Skills/(fase|decidir)'`, unos 7. Los siete
  de `-run 'Skills/(fusionar|respuestas)'` tardan unos 3,5 minutos: `fusionar-conflicto`, unos 80-90 s,
  y cada `respuestas-*`, de 10 a 35 s.
- **Necesita la plantilla real ya cargada en sbx** (`software-factory-java-angular:<hash>`, con el
  hash del Brain de ahora): la construye el Engine al arrancar. El banco no la construye ni reinicia
  el daemon de sbx; si falta, falla diciéndolo (ADR-139).
- **Solo crea un sandbox, `sfit-skills-<hash>-issue-1`**, para todos los casos (ADR-142). Lo borra al
  empezar, si lo dejó una ejecución cortada, y al acabar. Al comprobar a mano qué ha quedado, se mira
  solo lo que empieza por `sfit-`.
- **Coge el cerrojo compartido real del daemon de sbx**
  (`/run/lock/software-factory-sbx-daemon.lock`) durante toda la prueba: una factoría de la máquina
  que quiera reiniciar el daemon espera a que acabe. Las factorías que monta para los casos llevan
  sus cerrojos en un `t.TempDir()`, para que el proceso no se bloquee a sí mismo (ADR-140).
- **Los casos con Claude gastan cuota**: son sesiones de agente de verdad, por `runAgent` y `bring`
  (ADR-143). Los que llevan `orden` no lanzan Claude.
- **Con `-v` se ve la salida de cada sesión** (la línea `salida: …` de `t.Logf`) y el log de su
  factoría; sin `-v`, solo si el caso falla.
- **En los casos de `decidir-fase`, `checkOptions`** decodifica la salida y falla si una opción de
  una duda empieza por «Otra:» o lleva «(recomendada)», que pone el Engine al componer la ronda
  (ADR-146).
- **En los casos de `fase`, `checkCommands`** decodifica la salida y falla si `compila.orden` o
  `tests.orden` no llevan `.claude/skills/do-proyecto/proyecto.sh` (la constante `doProyecto` de
  [`session.go`](/software-factory/engine/internal/factory/session.go)), salvo con `no_probado` o
  `no_ejecutados`: las fases compilan y prueban con `do-proyecto` (`contrato.md`, «Compilar y
  probar»). Tiene dos límites:
  - compara con `strings.Contains`, así que una orden compuesta que lleve `proyecto.sh` y algo más
    pasa;
  - solo ve lo que la salida dice que se lanzó: un `./mvnw` o un `npm` suelto que la sesión no
    ponga en la salida no lo ve.
- **En los casos de `fusionar`**, antes de la sesión el banco empieza en el sandbox el merge de
  `desarrollo.commit` con `StartMerge`, como `mergeInBox`, y lo deja a medias; ese commit tiene que
  estar en el repositorio de prueba. Después:
  - el sandbox fuera de `issue-N` o con el merge a medias da `badGitState` y el caso falla con
    `t.Fatal`, y un merge hecho con bloques de conflicto (`badMerge`), con `t.Errorf`;
  - **`checkMerged`** comprueba que la salida dice lo mismo que git, que es lo que manda en
    `mergeInBox`: `resuelto` si y solo si `devSHA` está dentro de lo traído y no hay `badMerge`;
  - los commits que mira `checkCommits` ya llegan filtrados por `bring` (ADR-149): el prefijo
    `[Fusionando] ` solo se exige a los de la sesión, no a los `feat(#M)` que llegan con el merge, y
    el banco no filtra nada por su cuenta;
  - `forbidden` se calcula sobre los ficheros propios (ADR-120), así que un fichero de
    `do-proyecto` que no quede como en HEAD o como en `devSHA` hace fallar el caso.
- **En los casos `respuestas-*`, `checkAnswerOutput`** pasa la salida por `checkAnswer` de
  [`respond.go`](/software-factory/engine/internal/factory/respond.go), con el tipo de ronda de
  `ronda.tipo`, como la vuelta de respuesta antes de aplicarla, y falla si la daría por «sin esquema»
  o si el comentario lleva `<!--`. Si la entrada no lleva `ronda`, el caso falla con un mensaje. No
  mira que el comentario lleve la respuesta concreta: eso se comprueba a mano con `-v`.
- **Las factorías de los casos llevan los textos reales de `comment.New()`** (`skillsBench.texts`):
  con un `Pendiente`, `checkAnswer` compone el comentario con `AnswerApplied`, y con los textos a
  `nil` el banco entra en pánico.
- **En todas las sesiones con Claude, `checkSkills`** comprueba qué `SKILL.md` se ha cargado:
  prueba-bucle-ralph, como cualquier proyecto que venga de la versión en bash, trae en su
  `.claude/skills/` los `do-factory-*` de bash con los mismos nombres que los del Brain (ver
  [brain](brain.md#do-factory-siguiente-fase-el-agente-decidir-fase)). Lanza en el sandbox el guion
  `skillDirs`, que saca de la transcripción de la sesión, `~/.claude/projects/*/<session_id>.jsonl`,
  las líneas `Base directory for this skill: <carpeta>`, y falla si el skill del agente no es
  `$HOME/.claude/skills/<skill>` o si alguno de los `do-factory-*` cargados no está en esa carpeta
  (ADR-147 de [ADR.md](ADR.md)). Lo que hay que saber:
  - **Con `-v` se ven los skills cargados**, en la línea `skills cargados: […]` de cada caso.
  - **Depende de un formato no documentado de Claude Code**: si cambia el nombre o la carpeta de la
    transcripción, o el texto de esa línea, la lista sale vacía y fallan todos los casos con Claude.
  - **Sin transcripción**, el guion sale con 0 (el de `cut`) y solo da el home: el caso falla con
    «no ha cargado» y el error de `grep` sale en el mensaje.
  - Claude Code apunta la carpeta más de una vez por skill: la lista se ordena y se quitan los
    repetidos.
  - **Los skills que cargan los subagentes no salen**: van en otra transcripción.
  - Solo exige de dónde viene cada skill, no que se carguen los que el `SKILL.md` manda usar
    (`k-wiki`, `do-factory-planes-desfasados`, `do-factory-decidir`): que una sesión no los cargue
    no hace fallar el caso (ver [brain](brain.md#lo-visto-en-las-sesiones-reales)).
- **Cómo se montan los casos de fase** (`fase-*`):
  - Los `comentarios` de `entrada.json` son los reales de GitHub del issue hasta la `base`, y el
    último es un `### Fase:` con el `motivo` de la entrada. Ese motivo **no lleva órdenes de
    bash**: si dice, por ejemplo, `cd cliente && npm run build`, la fase puede seguirlo («el motivo
    manda», `contrato.md`) en vez de usar `proyecto.sh`, y `checkCommands` falla.
  - La `base` tiene que hacer ciertos el «Cuándo toca» de la fase y su motivo, y dejar la suite como
    pide el caso, pero **no tiene que ser un punto en el que `decidir-fase` elegiría esa fase**
    (ADR-148).
  - Las bases que sirven son commits alcanzables de prueba-bucle-ralph: los de `origin/issue-22`
    (la historia de un issue por fases, con código y tests), y los de `origin/issue-13` y
    `origin/issue-12` (solo planes). Una rama de issue que se fusionó con squash y cuya rama ya no
    existe solo queda en commits sueltos de una copia local, que se pierden con un `gc` y no están
    en GitHub: no vale de `base`.
- **Cómo se monta el caso de fusionar** (`fusionar-conflicto`): con un conflicto real de la
  historia, sin tocar el origen (ADR-150). La `base` es `c6d1863`, el final de `origin/issue-22`, con
  el issue 22, y `desarrollo.commit` es `d8e3703`, de `developer`: chocan en
  `cliente/src/app/shared/common/inicio/`. `desarrollo.issues` lleva los issues 22 y 23, como los
  daría `devInput`. Va sin `sin_do_proyecto`, porque `fusionar` compila con `proyecto.sh`.
- **Cómo se montan los casos `respuestas-*`**:
  - con `"sin_do_proyecto": true` y `ronda.sha` igual a la `base`: con el commit del `do-proyecto`
    encima, el HEAD de `issue-N` ya no sería el de la ronda (ADR-145);
  - `ronda.texto` sale de las plantillas `dudas`, `tope` y `cerrar` del Engine
    ([`templates/`](/software-factory/engine/internal/comment/templates/)), sin las marcas y con las
    casillas marcadas como las dejaría la persona;
  - el último de `comentarios` es igual a `ronda.texto`, como el comentario de la ronda en GitHub;
  - un posterior con `autor` `fabrica` (`skillsAccount`, la cuenta del token) prueba que vale como
    respuesta de la persona, porque no lleva la marca de la fábrica: es `respuestas-dudas-cuenta-token`;
  - las bases son `5fb4411` (issue 12), `95a35c7` (issue 13) y `c6d1863` (issue 22).
- **El formato de un caso** es el `caso.json` de su carpeta, descrito en el comentario de
  `skillCase` en [`skills_test.go`](/software-factory/engine/internal/factory/skills_test.go); un
  caso con Claude lleva además su `entrada.json` al lado.
- **`"sin_do_proyecto": true`** en `caso.json` hace que la `base` se suba tal cual, sin el commit
  del `do-proyecto` de ejemplo encima: `decidir-fase` leería ese commit como código de la persona sin
  compilar ni probar y la fase esperada dejaría de ser segura (ADR-145). Es la excepción a lo que
  dicen ADR-141 y [brain](brain.md#proyecto-y-el-do-proyecto-de-ejemplo), y solo vale para agentes
  que no compilan. Cada caso es un subtest con el nombre de su
  carpeta, así que se lanza uno solo con `-run Skills/<carpeta>`.
- `go test ./...` y `golangci-lint run` no lo ven: que compila y pasa el linter se comprueba con
  `go vet -tags skills ./...` y `golangci-lint run --build-tags skills`.

## Probar una regla de `depguard` sobre una biblioteca que no está en `go.mod`

Para ver que una regla que limita una biblioteca a un paquete falla fuera de él sin añadir la
biblioteca al módulo: se copia el módulo a `/tmp`, se crea allí un módulo falso con la ruta de la
biblioteca, se apunta a él con una directiva `replace` en el `go.mod` de la copia, se importa desde
otro paquete y se lanza `golangci-lint run` en la copia. El módulo real no se toca. Con una
biblioteca que ya está en `go.mod` (go-github, githubv4) basta con importarla desde otro paquete en
la copia.
