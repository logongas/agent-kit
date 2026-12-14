---
description: Por qué el banco de pruebas de los skills se monta como se monta y qué se descartó.
---

# Decisiones del banco de skills

Cada decisión lleva un número `ADR-NN` correlativo que no se reutiliza.

## ADR-03 · Cada caso del banco tiene su bare, que hace de GitHub, y su worktree, con el `do-software-factory-build` del Brain en un commit encima de `base`

**Contexto:** cada caso necesita la rama de su issue en el «GitHub» de su factoría, a partir de una
rama o un commit de prueba-bucle-ralph (`base`), y ese repositorio todavía puede no tener
`.claude/skills/do-software-factory-build/`, que los skills necesitan para compilar y probar.
**Decisión:** `newSkillsBench` clona el repositorio (GitHub o `SF_SKILLS_REPO`) con
`clone --bare --no-hardlinks` a un `t.TempDir()`. `prepare` saca de ese bare otro para el caso, le
pone la rama del issue desde `base`, con el `do-software-factory-build` de ejemplo del Brain en un
commit encima si no lo trae y el caso no lleva `sin_do_proyecto` (ADR-06), y monta una factoría con su
propia carpeta de trabajo, su clon y el worktree que crea `git-manager`.
**Alternativas descartadas:**
- Escribir las ramas en el repositorio de origen: el banco ensuciaría una copia que es de la persona.
- Crear ramas de prueba en GitHub: necesitaría token y red, y dejaría restos si la prueba se corta.
- Un bare y un clon para todos los casos: la rama, el worktree y la rama de desarrollo de un caso
  pasarían al siguiente.

**Consecuencias:** el repositorio de origen no se toca nunca, y el commit del
`do-software-factory-build` de ejemplo solo existe en el bare del caso. `--no-hardlinks` evita que los
bare compartan objetos con una copia local de la persona.

## ADR-05 · Los casos de agente del banco pasan por `runAgent` y las comprobaciones de la vuelta, con un GitHub que solo da los comentarios

**Contexto:** el banco tiene que probar los skills del Brain tal como los lanza la vuelta: con la
entrada, los esquemas y la VM que monta el Engine, y con las comprobaciones que hace con lo que deja
la sesión.
**Decisión:** `session` lanza `runAgent` con el tipo y la `entrada.json` del caso, sobre una factoría
con `--run-once` y un `skillsGitHub` que solo implementa `Comments` (los de la entrada, con la marca
de la fábrica). Después usa lo de la vuelta: `bring` (`checkWorktree`) o, en `fusionar`,
`checkMerge` y `concludeMerge` sobre el merge que ha dejado a medias `git-manager update`
(`checkMerged`), y `checkAnswer` en `respuestas-*`.
**Alternativas descartadas:** lanzar `agent-sandbox.sh run` a mano: no probaría la entrada ni los
esquemas que monta el Engine, ni lo que la vuelta rechaza.
**Consecuencias:** si `runAgent` necesita otra llamada a GitHub, `skillsGitHub` entra en pánico (la
interfaz embebida es nil) y hay que añadirla. Los casos de agente gastan cuota.

## ADR-06 · Un caso del banco con `sin_do_proyecto` sube su `base` tal cual, sin el commit del `do-software-factory-build` de ejemplo

**Contexto:** el banco pone encima de la `base` de un caso, en un commit sin prefijo, el
`do-software-factory-build` de ejemplo del Brain si la base no lo trae (ADR-03). Las reglas de
[`do-factory-siguiente-fase`](/software-factory/brain/java-angular/skills/do-factory-siguiente-fase/SKILL.md)
leen un commit sin prefijo de fase posterior al último informe como código de la persona que nadie
ha compilado ni probado. En un caso de `decidir-fase` con historia de vueltas, ese commit hace que
la fase esperada deje de ser segura: podría salir Implementando o Depurando en vez de la que toca.
En producción el `do-software-factory-build` llega con la rama de desarrollo, no como un commit suelto
encima de la rama del issue.
**Decisión:** `caso.json` admite `"sin_do_proyecto": true` (`NoDoProyecto` de `skillCase` en
[`skills_test.go`](/software-factory/engine/internal/factory/skills_test.go)): con él, `prepare` sube
la `base` tal cual. Va en negativo para que los casos que no lo llevan sigan como estaban. Lo lleva
`decidir-creando-tests`; `decidir-planeando` y `decidir-humano-sin-planes` no lo necesitan, porque
en ellos deciden las reglas 1 y 5 del skill, que van antes que la de los informes que no cuadran.
**Alternativas descartadas:** confiar en que el modelo no tenga en cuenta ese commit: las reglas
admiten las dos lecturas. Precisar las reglas del skill para que lo ignore: cambiaría las reglas de
decisión solo para que pase una prueba. Montar un caso que acabe en Depurando, donde ese commit no
cambia lo esperado: las ramas de issue de prueba-bucle-ralph están fusionadas con squash, así que los
SHA de los informes no existirían, y Depurando no sale sin tests.
**Consecuencias:** con `sin_do_proyecto` y una `base` sin `do-software-factory-build`, la sesión no puede compilar
ni probar: solo vale para agentes que no lo hacen. Un caso cuya entrada lleve un SHA que tenga que
ser el HEAD de la rama del issue (el de una ronda) también lo necesita: con el commit encima, HEAD ya no es
ese SHA.

## ADR-07 · El banco ve qué `SKILL.md` ha cargado cada sesión leyendo la transcripción de Claude Code de la carpeta de resultados

**Contexto:** prueba-bucle-ralph, y cualquier proyecto que venga de la versión en bash, trae en su
`.claude/skills/` los `do-factory-*` de bash con los mismos nombres que los del Brain. Un skill
personal (`~/.claude/skills/`) gana al del proyecto con el mismo nombre, pero el banco no lo vería:
ni la salida estructurada ni el `result.json` dicen qué skills se han cargado.
**Decisión:** `checkSkills`
([`skills_test.go`](/software-factory/engine/internal/factory/skills_test.go)) lee en el host la
transcripción que `agent-sandbox` deja en la carpeta de resultados,
`salida/native/claude-projects/*/<session_id>.jsonl`, saca las líneas
`Base directory for this skill: <carpeta>` y falla si el skill del agente no se ha cargado de un
`.claude/skills` de fuera de la carpeta de trabajo, o si algún `do-factory-*` cargado es de otra
carpeta. Vale para todas las sesiones de agente, y con `-v` enseña los skills cargados.
**Alternativas descartadas:** pedirlo en la salida del agente: lo que diga el modelo no prueba qué se
ha cargado. Que `result.json` lo traiga: cambiaría `agent-sandbox` solo para una prueba.
**Consecuencias:** no toca el Engine, pero depende de un formato no documentado de Claude Code: si
cambia la carpeta o el nombre de la transcripción, o el texto de esa línea, fallan todos los casos de
agente. Los skills que cargan los subagentes van en otra transcripción y no se miran. Solo comprueba
de dónde viene cada skill, no que la sesión cargue todos los que pide su `SKILL.md`.

## ADR-08 · La base de un caso de fase del banco es un punto real de prueba-bucle-ralph donde se cumple lo que pide la fase, aunque `decidir-fase` no eligiera ahí esa fase

**Contexto:** un caso `fase-*` del banco necesita una `base` de prueba-bucle-ralph y los comentarios
de la fábrica hasta ella. Para `fase-creando-tests`, lo natural era la base de
`decidir-creando-tests` (`72b7810`), pero ahí tres `.spec.ts` viejos no compilan, y `proyecto.sh test`
sin filtro, el único que pasa los tests del cliente (ADR-09 de `protocolos/brain/ADR.md`), fallaría entero; además el agente
podría ponerse a arreglar esos specs, que no son de su unidad, y el resultado no sería estable.
**Decisión:** la base de un caso de fase solo tiene que hacer ciertos el «Cuándo toca» de la fase y
su motivo, y dejar la suite como pide el caso: no tiene que ser un punto en el que `decidir-fase`
elegiría esa fase. `fase-creando-tests` sale de `171e43b`, donde la suite entera pasa (ahí
`decidir-fase` elegiría Implementando). Las bases son commits alcanzables de las ramas de issue de
GitHub, y los comentarios de la entrada son los reales hasta la base, con un último `### Fase:` cuyo
motivo no lleva órdenes de bash. `fase-depurando` arregla una rotura real de la historia (`eebd4b1`:
tres tests que dejó desfasados un cambio que pedía el plan de ese issue).
**Alternativas descartadas:** la base del caso de `decidir-fase` equivalente: con la suite rota, el
caso no prueba la fase sino lo que haga el agente con fallos ajenos. Una rotura hecha a propósito
para depurando: no cuadraría con los comentarios reales de la entrada. La historia de un issue que
solo queda en commits sueltos de una copia local (su rama se fusionó con squash): se pierde con un
`gc` y no está en GitHub.
**Consecuencias:** un caso de fase y el de `decidir-fase` de la misma fase no tienen por qué compartir
base, y la entrada de un caso de fase puede no ser la que daría `decidir-fase` en ese punto. Las
bases que sirven están en `origin/issue-22`, `origin/issue-13` y `origin/issue-12` (ver
[cómo se montan los casos](banco-de-skills.md#cómo-se-montan-los-casos)).

## ADR-09 · El caso de `fusionar` del banco usa un conflicto real de la historia de prueba-bucle-ralph, `c6d1863` contra `d8e3703`

**Contexto:** con una entrada de `fusionar`, el banco deja a medias, como `bringDevBranch`, el merge de
`desarrollo.commit` con `git-manager update`, así que la `base` del caso y ese commit tienen que
chocar. El banco no escribe nunca en el repositorio de prueba (ADR-03), y la entrada lleva los
comentarios reales de la fábrica en el issue.
**Decisión:** `fusionar-conflicto` sale de `c6d1863`, el final de `origin/issue-22`, con el issue 22,
y trae `d8e3703`, un commit de la rama `developer` de prueba-bucle-ralph. El merge choca en
`cliente/src/app/shared/common/inicio/` (`inicio.html`, `inicio.spec.ts` e `inicio.ts`: add/add,
rename/delete y contenido). `developer` ya trae `feat(#22)`, cuyo `cliente/` es idéntico al de
`c6d1863`, más `feat(#23)`, así que lo correcto es quedarse con el lado de desarrollo; el caso pide
`resuelto`. `desarrollo.issues` lleva los issues 22 y 23, como los daría
`devInput`.
**Alternativas descartadas:** fabricar el conflicto en el bare o en el origen: no hacía falta, porque
la historia ya tiene uno. Un commit sintético: no cuadraría con los comentarios reales de la
entrada, como en ADR-08.
**Consecuencias:** el caso prueba la regla «si un lado ya contiene lo que hace el otro, queda ese
lado» de `do-factory-fusionar`, no la mezcla de dos intenciones compatibles. Depende de que
`c6d1863` siga alcanzable: está en `origin/issue-22`, una rama remota de una copia local (ver
[cómo se montan los casos](banco-de-skills.md#cómo-se-montan-los-casos)).
