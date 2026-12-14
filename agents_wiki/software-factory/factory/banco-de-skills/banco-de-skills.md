---
description: Cómo se lanza el banco de pruebas de los skills del Brain (el tag skills, SF_SKILLS, SF_SKILLS_REPO, -timeout, la máquina lista para agent-sandbox, la cuota de Claude) y qué comprueba cada tipo de caso (checkWorktree, checkMerged, checkOptions, checkCommands, checkAnswerOutput, checkSkills con la transcripción de Claude Code, sin_do_proyecto, bases solo en ramas remotas de la copia, cómo se montan los casos con orden, de fase, de fusionar y de respuestas-*).
---

# Banco de pruebas de los skills del Brain

Cómo se lanza el banco de pruebas, qué necesita, qué comprueba cada tipo de caso y cómo se monta
cada uno. La presentación del banco y de sus casos está en [TEMA.md](TEMA.md).

## Cómo se lanza

[`skills_test.go`](/software-factory/engine/internal/factory/skills_test.go) lanza cada caso de
[`testdata/skills/`](/software-factory/engine/internal/factory/testdata/skills/). Desde
`/software-factory/`:

```bash
SF_SKILLS=1 go test -tags skills -timeout 3h -run Skills ./engine/internal/factory/...
```

- **La máquina tiene que estar lista para `agent-sandbox`** (`agent-sandbox.sh setup`): el banco solo
  lo comprueba con `setup --check`, y falla diciendo qué falta. También necesita `git-manager.sh`
  (bash 4 y git 2.38). Las VM las crea y las borra `agent-sandbox.sh`.
- **`SF_SKILLS_REPO`** es opcional: una ruta o una URL de una copia de prueba-bucle-ralph. Sin él se
  clona de GitHub. El repositorio se clona con `clone --bare --no-hardlinks` en un `t.TempDir()` y
  no se escribe nunca en él (ADR-03 de [ADR.md](ADR.md)). Ese clon **solo copia las ramas locales**
  de la copia, no sus `origin/*`: la `base` de un caso tiene que ser una rama local de la copia o un
  commit.
- **Una `base` que es un commit alcanzable solo desde una rama remota de la copia** (la de
  `decidir-creando-tests`, que en una copia local solo se alcanza desde `origin/issue-22`) funciona
  con `SF_SKILLS_REPO` como ruta: un `clone` de una ruta local copia todos los objetos, no solo los
  alcanzables desde sus ramas. Sin `SF_SKILLS_REPO`, el clon de GitHub trae lo alcanzable desde sus
  ramas, así que el caso depende de que la rama siga allí.
- **Siempre con `-timeout`**: `go test` corta a los 10 minutos sin limpiar, y una sesión de agente
  puede durar su `timeout_s` de `brain.json` (hasta 7200 s una fase).
- **Los casos de agente gastan cuota**: son sesiones de verdad, por `runAgent` (ADR-05).
- **Con `-v` se ve la salida de cada sesión** (su duración, su coste y su salida estructurada) y el
  log de su factoría; sin `-v`, solo si el caso falla.

## Qué monta cada caso

`prepare` da a cada caso un bare que hace de GitHub, con la rama `issue_<N>_<slug>` desde su `base`
(y, sin `sin_do_proyecto`, con el `do-software-factory-build` de ejemplo del Brain en un commit
encima si no lo trae), y una factoría propia con `--run-once`: su carpeta de trabajo, su clon, los
skills del Brain extraídos y el worktree del issue. Si la entrada lleva `desarrollo`, deja la rama de
desarrollo (`developer`) en su commit. Todo va en `t.TempDir()`.

## Qué se comprueba

- **La salida estructurada lleva `resultado`** de `caso.json`: cada campo con su valor y, en un
  objeto, solo los campos que lleva `resultado`. Que la salida cumple el esquema ya lo ha
  comprobado `runAgent`; una sesión que falla o agota la cuota es un fallo del caso.
- **En el worktree, como `land`** (`checkWorktree`, con `bring`): sigue en la rama del issue sin nada
  a medias, no reescribe la historia, no toca ficheros que ese agente no puede y sus commits son al
  menos uno y todos con el prefijo `commits` del caso, o ninguno si va vacío. En `fase`, además, no
  queda nada sin commit.
- **En `decidir-fase`, `checkOptions`** falla si una opción de una duda empieza por «Otra:» o lleva
  «(recomendada)», que pone el Engine al componer la ronda (ADR-07 de `protocolos/agent/ADR.md`).
- **En `fase`, `checkCommands`** falla si `compila.orden` o `tests.orden` no llevan
  `.claude/skills/do-software-factory-build/proyecto.sh`, salvo con `no_probado` o `no_ejecutados`:
  las fases compilan y prueban con `do-software-factory-build` (`contrato.md`, «Compilar y probar»).
  Tiene dos límites: compara con `strings.Contains`, así que una orden compuesta que lleve
  `proyecto.sh` y algo más pasa, y solo ve lo que la salida dice que se lanzó.
- **En `fusionar`**, antes de la sesión el banco deja el merge a medias con `git-manager update`
  (`startMerge`), como `bringDevBranch`; el commit de `desarrollo` tiene que chocar. Después,
  `checkMerged` comprueba, como `closeMerge`, que la sesión no ha hecho commits ni ha cancelado el
  merge, y que la fábrica lo cierra si y solo si la salida dice `resuelto`, con el commit de la rama
  de desarrollo dentro.
- **En `respuestas-*`, `checkAnswerOutput`** pasa la salida por `checkAnswer` de
  [`respond.go`](/software-factory/engine/internal/factory/respond.go), con el tipo de ronda de la
  entrada, como la vuelta de respuesta antes de aplicarla, y falla si la daría por «sin esquema» o si
  el comentario lleva `<!--`. No mira que el comentario lleve la respuesta concreta: eso se comprueba
  a mano con `-v`. Las factorías de los casos llevan los textos reales de `comment.New()`: con un
  `Pendiente`, `checkAnswer` compone el comentario.
- **En todas las sesiones de agente, `checkSkills`** comprueba qué `SKILL.md` se ha cargado:
  prueba-bucle-ralph, como cualquier proyecto que venga de la versión en bash, trae en su
  `.claude/skills/` los `do-factory-*` de bash con los mismos nombres que los del Brain (ver
  [brain](../../protocolos/brain/skills-de-la-fabrica.md)). Lee en el host la transcripción que
  `agent-sandbox` deja en la carpeta de resultados de la sesión,
  `salida/native/claude-projects/*/<session_id>.jsonl`, saca las líneas
  `Base directory for this skill: <carpeta>` y falla si el skill del agente no se ha cargado de un
  `.claude/skills` que no es el del proyecto, o si algún `do-factory-*` es de otra carpeta (ADR-07).
  Lo que hay que saber:
  - **Con `-v` se ven los skills cargados**, en la línea `skills cargados: […]`.
  - **Depende de un formato no documentado de Claude Code**: si cambia el nombre o la carpeta de la
    transcripción, o el texto de esa línea, fallan todos los casos de agente.
  - Claude Code apunta la carpeta más de una vez por skill: la lista se ordena y se quitan los
    repetidos.
  - **Los skills que cargan los subagentes no salen**: van en otra transcripción.
  - Solo exige de dónde viene cada skill, no que se carguen los que el `SKILL.md` manda usar.

## Cómo se montan los casos

- **El formato de un caso** es el `caso.json` de su carpeta, descrito en el comentario de
  `skillCase` en [`skills_test.go`](/software-factory/engine/internal/factory/skills_test.go); un
  caso de agente lleva además su `entrada.json` al lado.
- **Los casos con `orden`** no lanzan Claude: la orden corre con `agent-sandbox.sh exec` sobre el
  worktree, con un límite de 30 min, y tiene que salir con 0 y, si el caso lleva `salida`, escribir
  exactamente eso. Como `exec` no admite `--skills`, el banco copia los skills del Brain a
  `.banco-skills/` en el worktree y un guion (`withSkills`) los pasa al home de la VM, donde los vería
  un agente; después los borra. El worktree tiene que quedar en la rama del issue, en el mismo HEAD y
  sin nada a medias.
- **`"sin_do_proyecto": true`** hace que la `base` se suba tal cual, sin el commit del
  `do-software-factory-build` de ejemplo encima: `decidir-fase` leería ese commit como código de la
  persona sin compilar ni probar y la fase esperada dejaría de ser segura (ADR-06). Es la excepción a
  lo que dicen ADR-03 y [brain](../../protocolos/brain/proyecto.md), y solo vale para agentes que no
  compilan.
- **Los casos de fase** (`fase-*`):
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
- **El caso de fusionar** (`fusionar-conflicto`) usa un conflicto real de la historia, sin tocar el
  origen (ADR-09). La `base` es `c6d1863`, el final de `origin/issue-22`, con el issue 22, y
  `desarrollo.commit` es `d8e3703`, de `developer`: chocan en
  `cliente/src/app/shared/common/inicio/`. `desarrollo.issues` lleva los issues 22 y 23, como los
  daría `devInput`. Va sin `sin_do_proyecto`, porque `fusionar` compila con `proyecto.sh`. Su
  `commits` va vacío: el agente solo edita ficheros.
- **Los casos `respuestas-*`**:
  - con `"sin_do_proyecto": true` y `ronda.sha` igual a la `base`: con el commit del
    `do-software-factory-build` encima, el HEAD de la rama ya no sería el de la ronda (ADR-06);
  - `ronda.texto` sale de las plantillas `dudas`, `tope` y `cerrar` del Engine
    ([`templates/`](/software-factory/engine/internal/protocolos/comment/templates/)), sin las marcas y
    con las casillas marcadas como las dejaría la persona;
  - el último de `comentarios` es igual a `ronda.texto`, como el comentario de la ronda en GitHub;
  - un posterior con `autor` `fabrica` (`skillsAccount`, la cuenta del token) prueba que vale como
    respuesta de la persona, porque no lleva la marca de la fábrica: es `respuestas-dudas-cuenta-token`;
  - las bases son `5fb4411` (issue 12), `95a35c7` (issue 13) y `c6d1863` (issue 22).
- `go test ./...` y `golangci-lint run` no ven el banco: que compila y pasa el linter se comprueba
  con `go vet -tags skills ./...` y `golangci-lint run --build-tags skills`.
