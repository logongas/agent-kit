---
description: Cómo se lanza el banco de pruebas de los skills del Brain (el tag skills, SF_SKILLS_REPO, -timeout y cuánto tardan los casos, la plantilla real de sbx, el único sandbox sfit-skills, el cerrojo del daemon, la cuota de Claude) y qué comprueba cada tipo de caso (checkOptions, checkCommands, checkMerged, checkAnswerOutput, checkSkills con la transcripción de Claude Code, los textos de comment.New(), sin_do_proyecto, la salida con -v, bases solo en ramas remotas de la copia, cómo se montan los casos de fase, de fusionar y de respuestas-*).
---

# Banco de pruebas de los skills del Brain

Cómo se lanza el banco de pruebas, qué necesita, qué comprueba cada tipo de caso y cómo se monta
cada uno. La presentación del banco y de sus casos está en [TEMA.md](TEMA.md).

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
  no se escribe nunca en él (ADR-03 de [ADR.md](ADR.md)). Ese clon **solo copia las ramas locales**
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
  hash del Brain de ahora, el de `sandboxes.Template`): la construye el Engine al arrancar. El banco no la construye ni reinicia
  el daemon de sbx; si falta, falla diciéndolo (ADR-01).
- **Solo crea un sandbox, `sfit-skills-<hash>-issue-1`**, para todos los casos (ADR-04). Lo borra al
  empezar, si lo dejó una ejecución cortada, y al acabar. Al comprobar a mano qué ha quedado, se mira
  solo lo que empieza por `sfit-`.
- **Coge el cerrojo compartido real del daemon de sbx**
  (`/run/lock/software-factory-sbx-daemon.lock`) durante toda la prueba: una factoría de la máquina
  que quiera reiniciar el daemon espera a que acabe. Las factorías que monta para los casos llevan
  sus cerrojos en un `t.TempDir()`, para que el proceso no se bloquee a sí mismo (ADR-02).
- **Los casos con Claude gastan cuota**: son sesiones de agente de verdad, por `runAgent` y `bring`
  (ADR-05). Los que llevan `orden` no lanzan Claude.
- **Con `-v` se ve la salida de cada sesión** (la línea `salida: …` de `t.Logf`) y el log de su
  factoría; sin `-v`, solo si el caso falla.
- **En los casos de `decidir-fase`, `checkOptions`** decodifica la salida y falla si una opción de
  una duda empieza por «Otra:» o lleva «(recomendada)», que pone el Engine al componer la ronda
  (ADR-07 de `protocolos/agent/ADR.md`).
- **En los casos de `fase`, `checkCommands`** decodifica la salida y falla si `compila.orden` o
  `tests.orden` no llevan `.claude/skills/do-software-factory-build/proyecto.sh` (la constante `doProyecto` de
  [`session.go`](/software-factory/engine/internal/factory/session.go)), salvo con `no_probado` o
  `no_ejecutados`: las fases compilan y prueban con `do-software-factory-build` (`contrato.md`, «Compilar y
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
  - los commits que mira `checkCommits` ya llegan filtrados por `bring` (ADR-19 de `factory/bucle/ADR.md`): el prefijo
    `[Fusionando] ` solo se exige a los de la sesión, no a los `feat(#M)` que llegan con el merge, y
    el banco no filtra nada por su cuenta;
  - `forbidden` se calcula sobre los ficheros propios (ADR-04 de `managers/workspace/ADR.md`), así que un fichero de
    `do-software-factory-build` que no quede como en HEAD o como en `devSHA` hace fallar el caso.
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
  [brain](../../protocolos/brain/skills-de-la-fabrica.md#do-factory-siguiente-fase-el-agente-decidir-fase)). Lanza en el sandbox el guion
  `skillDirs`, que saca de la transcripción de la sesión, `~/.claude/projects/*/<session_id>.jsonl`,
  las líneas `Base directory for this skill: <carpeta>`, y falla si el skill del agente no es
  `$HOME/.claude/skills/<skill>` o si alguno de los `do-factory-*` cargados no está en esa carpeta
  (ADR-07 de [ADR.md](ADR.md)). Lo que hay que saber:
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
    no hace fallar el caso (ver [brain](../../protocolos/brain/skills-de-la-fabrica.md#lo-visto-en-las-sesiones-reales)).
- **Cómo se montan los casos de fase** (`fase-*`):
  - Los `comentarios` de `entrada.json` son los reales de GitHub del issue hasta la `base`, y el
    último es un `### Fase:` con el `motivo` de la entrada. Ese motivo **no lleva órdenes de
    bash**: si dice, por ejemplo, `cd cliente && npm run build`, la fase puede seguirlo («el motivo
    manda», `contrato.md`) en vez de usar `proyecto.sh`, y `checkCommands` falla.
  - La `base` tiene que hacer ciertos el «Cuándo toca» de la fase y su motivo, y dejar la suite como
    pide el caso, pero **no tiene que ser un punto en el que `decidir-fase` elegiría esa fase**
    (ADR-08).
  - Las bases que sirven son commits alcanzables de prueba-bucle-ralph: los de `origin/issue-22`
    (la historia de un issue por fases, con código y tests), y los de `origin/issue-13` y
    `origin/issue-12` (solo planes). Una rama de issue que se fusionó con squash y cuya rama ya no
    existe solo queda en commits sueltos de una copia local, que se pierden con un `gc` y no están
    en GitHub: no vale de `base`.
- **Cómo se monta el caso de fusionar** (`fusionar-conflicto`): con un conflicto real de la
  historia, sin tocar el origen (ADR-09). La `base` es `c6d1863`, el final de `origin/issue-22`, con
  el issue 22, y `desarrollo.commit` es `d8e3703`, de `developer`: chocan en
  `cliente/src/app/shared/common/inicio/`. `desarrollo.issues` lleva los issues 22 y 23, como los
  daría `devInput`. Va sin `sin_do_proyecto`, porque `fusionar` compila con `proyecto.sh`.
- **Cómo se montan los casos `respuestas-*`**:
  - con `"sin_do_proyecto": true` y `ronda.sha` igual a la `base`: con el commit del `do-software-factory-build`
    encima, el HEAD de `issue-N` ya no sería el de la ronda (ADR-06);
  - `ronda.texto` sale de las plantillas `dudas`, `tope` y `cerrar` del Engine
    ([`templates/`](/software-factory/engine/internal/protocolos/comment/templates/)), sin las marcas y con las
    casillas marcadas como las dejaría la persona;
  - el último de `comentarios` es igual a `ronda.texto`, como el comentario de la ronda en GitHub;
  - un posterior con `autor` `fabrica` (`skillsAccount`, la cuenta del token) prueba que vale como
    respuesta de la persona, porque no lleva la marca de la fábrica: es `respuestas-dudas-cuenta-token`;
  - las bases son `5fb4411` (issue 12), `95a35c7` (issue 13) y `c6d1863` (issue 22).
- **El formato de un caso** es el `caso.json` de su carpeta, descrito en el comentario de
  `skillCase` en [`skills_test.go`](/software-factory/engine/internal/factory/skills_test.go); un
  caso con Claude lleva además su `entrada.json` al lado.
- **`"sin_do_proyecto": true`** en `caso.json` hace que la `base` se suba tal cual, sin el commit
  del `do-software-factory-build` de ejemplo encima: `decidir-fase` leería ese commit como código de la persona sin
  compilar ni probar y la fase esperada dejaría de ser segura (ADR-06). Es la excepción a lo que
  dicen ADR-03 y [brain](../../protocolos/brain/proyecto.md#proyecto-y-el-do-software-factory-build-de-ejemplo), y solo vale para agentes
  que no compilan. Cada caso es un subtest con el nombre de su
  carpeta, así que se lanza uno solo con `-run Skills/<carpeta>`.
- `go test ./...` y `golangci-lint run` no lo ven: que compila y pasa el linter se comprueba con
  `go vet -tags skills ./...` y `golangci-lint run --build-tags skills`.

