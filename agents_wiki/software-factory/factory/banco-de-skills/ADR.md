---
description: Por qué el banco de pruebas de los skills se monta como se monta y qué se descartó.
---

# Decisiones del banco de skills

Cada decisión lleva un número `ADR-NN` correlativo que no se reutiliza.

## ADR-01 · El banco de pruebas de skills nunca construye la plantilla ni reinicia el daemon de sbx: si falta la plantilla, falla

**Contexto:** el banco de pruebas de skills (`//go:build skills`,
[`skills_test.go`](/software-factory/engine/internal/factory/skills_test.go)) lanza los skills del
Brain en un sandbox con la plantilla real, `software-factory-java-angular:<hash>`. Esa plantilla es
de todas las factorías de la máquina, y el daemon de sbx también: reiniciarlo para todos los
sandboxes de la máquina, también los de la persona.
**Decisión:** `newSkillsBench` saca la etiqueta con `sandboxes.Template(b)`, solo mira con `TemplateAge` que
la plantilla está en sbx y, si no está, la prueba falla diciendo que la construye el Engine al
arrancar. Los sandboxes del banco son los de `sandboxes.New(sbx.New(…))` envueltos en
`noDaemonRestart`, cuyo `RestartDaemon` da error.
**Alternativas descartadas:** llamar a `EnsureTemplate` del manager `sandboxes`, que la construiría si falta o la rehará si
tiene más de 7 días: tocaría la plantilla que están usando las factorías y añadiría minutos y más de
3 GB de disco a una prueba. Dejar que `infra` reinicie el daemon si sbx lo pide (`RestartIfNeeded`): pararía todos los
sandboxes de la máquina en mitad de sus sesiones.
**Consecuencias:** antes de lanzar el banco hay que haber arrancado el Engine al menos una vez con
el Brain de ahora (con un cambio en `plantilla/` cambia el hash y la etiqueta). Si en una sesión de
un caso con Claude falla una orden de sbx con el daemon pidiendo reinicio, `infra` no lo reinicia
y, como la factoría va con `--run-once`, la sesión acaba con error en vez de esperar.

## ADR-02 · El banco coge el cerrojo compartido real del daemon de sbx, y las factorías de sus casos llevan sus cerrojos en una carpeta temporal

**Contexto:** una factoría de la máquina que necesite reiniciar el daemon de sbx pide el cerrojo
exclusivo de `/run/lock/software-factory-sbx-daemon.lock` (`RestartIfNeeded` del manager `sandboxes`, en
[`daemon.go`](/software-factory/engine/internal/managers/sandboxes/daemon.go)), y solo lo consigue cuando
ninguna vuelta tiene el compartido. Si el banco no lo cogiera, una factoría podría reiniciar el
daemon en mitad de una sesión del banco.
**Decisión:** `holdDaemonLock` crea un `sandboxes.NewManager(nil, "", sandboxes.LockDir, nil, nil)` y
llama a su `Take`: el mismo fichero que usa el manager, sin repetir el nombre. Lo coge antes de la primera orden de sbx y lo
suelta con un `t.Cleanup` registrado antes del borrado del sandbox, así que (las limpiezas van en
orden inverso) el sandbox se borra con el cerrojo todavía cogido. Las factorías de cada caso tienen
`lockDir` en un `t.TempDir()`.
**Alternativas descartadas:** el mismo `sandboxes.LockDir` también en las factorías de los casos: si `infra`
fuera a reiniciar el daemon, `RestartIfNeeded` pediría el exclusivo sobre el compartido que tiene el
propio proceso y se quedaría esperando para siempre, antes de llegar a `noDaemonRestart` (ADR-01).
No coger ningún cerrojo: el banco dura minutos u horas con un sandbox en marcha.
**Consecuencias:** mientras corre el banco, una factoría que quiera reiniciar el daemon espera a que
acabe. `lslocks` enseña el cerrojo `READ` del proceso `factory.test`.

## ADR-03 · Las ramas de los casos del banco se crean en un bare temporal clonado del repositorio de prueba, con el `do-software-factory-build` del Brain en un commit encima de `base`

**Contexto:** cada caso del banco necesita su `issue-N` en el «GitHub» del clon del Engine, a partir
de una rama o un commit de prueba-bucle-ralph (`base`), y ese repositorio todavía puede no tener
`.claude/skills/do-software-factory-build/`, que los skills necesitan para compilar y probar.
**Decisión:** `newSkillsBench` clona el repositorio (GitHub o `SF_SKILLS_REPO`) con
`clone --bare --no-hardlinks` a un `t.TempDir()`, que hace de GitHub, más un clon `work` desde el
que se suben las ramas y el clon del Engine, hecho con `git.Clone` sobre la rama de desarrollo y que la
factoría de cada caso abre con `Prepare` de `workspace`, como `Start`. `prepare` saca `base`, le
pone encima en un commit el `do-software-factory-build` de ejemplo del Brain si no lo trae y el caso no lleva
`sin_do_proyecto` (ADR-06), y sube `issue-N`; la de un caso anterior se borra antes con
`push --delete`, sin forzar.
**Alternativas descartadas:** escribir las ramas en el repositorio de origen: el banco ensuciaría
una copia que es de la persona. Crear ramas de prueba en GitHub: necesitaría token y red, dejaría
restos si la prueba se corta y el sandbox no llega a GitHub de todos modos.
**Consecuencias:** el repositorio de origen no se toca nunca. El commit del `do-software-factory-build` de ejemplo
solo existe en el bare temporal. `--no-hardlinks` evita que el bare comparta objetos con una copia
local de la persona.

## ADR-04 · El banco usa un solo sandbox para todos los casos, preparado con la rama `issue-N` de cada uno

**Contexto:** cada caso del banco necesita un sandbox de la plantilla real en su `issue-N`.
**Decisión:** hay un solo sandbox, `sfit-skills-<hash>-issue-1` (`benchIssue`), que `prepare` deja en
la rama de cada caso con `Prepare`, aunque el issue del caso no sea el 1. Se borra al empezar, si
lo dejó una ejecución cortada, y al acabar con `t.Cleanup`.
**Alternativas descartadas:** un sandbox por caso, con su número de issue: cada creación con la
plantilla real cuesta unos 25 s, y habría más sandboxes que limpiar si la prueba se corta.
**Consecuencias:** el nombre del sandbox no dice el issue del caso. `Prepare` deja el clon del
sandbox en la `issue-N` del caso, pero lo que queda fuera del clon (el home) pasa de un caso al
siguiente.

## ADR-05 · Los casos con Claude del banco pasan por `runAgent` y `bring` de verdad, con un GitHub que solo da los comentarios

**Contexto:** el banco tiene que probar los skills del Brain tal como los lanza la vuelta: con la
entrada, los esquemas y el home que monta el Engine, y con las comprobaciones que hace al traer lo
que deja la sesión.
**Decisión:** `runSession` monta una factoría con `--run-once` y un `skillsGitHub` que solo
implementa `Comments` (los de la entrada, con la marca de la fábrica), lanza `runAgent` con el tipo y
la `entrada.json` del caso y después `bring`: comprueba `GitState`, que no se reescribe la historia,
los ficheros prohibidos y, en `fusionar`, `badMerge` (antes hace `StartMerge` con
`desarrollo.commit`, como `mergeInBox`). Además mira la salida contra `resultado`, que el skill
cargado es el del Brain (`checkSkills`, ADR-07), el prefijo de los commits, en `decidir-fase` las
opciones de las dudas (`checkOptions`, ADR-07 de `protocolos/agent/ADR.md`), en `fase` que compila y prueba con `proyecto.sh`
(`checkCommands`) y, en `fase` y `fusionar`, que no queda nada sin commit.
**Alternativas descartadas:** lanzar `claude` a mano con `Run`: no probaría la entrada ni los
esquemas que monta el Engine, ni lo que `bring` rechaza.
**Consecuencias:** si `runAgent` necesita otra llamada a GitHub, `skillsGitHub` entra en pánico (la
interfaz embebida es nil) y hay que añadirla; para `decidir-fase` bastan los comentarios. Los casos
con Claude gastan cuota.

## ADR-06 · Un caso del banco con `sin_do_proyecto` sube su `base` tal cual, sin el commit del `do-software-factory-build` de ejemplo

**Contexto:** el banco pone encima de la `base` de un caso, en un commit sin prefijo, el
`do-software-factory-build` de ejemplo del Brain si la base no lo trae (ADR-03). Las reglas de
[`do-factory-siguiente-fase`](/software-factory/brain/java-angular/skills/do-factory-siguiente-fase/SKILL.md)
leen un commit sin prefijo de fase posterior al último informe como código de la persona que nadie
ha compilado ni probado. En un caso de `decidir-fase` con historia de vueltas, ese commit hace que
la fase esperada deje de ser segura: podría salir Implementando o Depurando en vez de la que toca.
En producción el `do-software-factory-build` llega con la rama de desarrollo, no como un commit suelto encima de
`issue-N`.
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
ser el HEAD de `issue-N` (el de una ronda) también lo necesita: con el commit encima, HEAD ya no es
ese SHA.

## ADR-07 · El banco ve qué `SKILL.md` ha cargado cada sesión leyendo en el sandbox la transcripción de Claude Code

**Contexto:** prueba-bucle-ralph, y cualquier proyecto que venga de la versión en bash, trae en su
`.claude/skills/` los `do-factory-*` de bash con los mismos nombres que los del Brain. Un
skill personal (`~/.claude/skills/`) gana al del proyecto con el mismo nombre, pero el banco no podía verlo:
la carpeta de la factoría de cada caso está en un `t.TempDir()` que se borra al acabar, el log solo
dice `skill=<nombre>` y la salida de `claude -p --output-format json` no dice qué se cargó.
**Decisión:** `checkSkills`
([`skills_test.go`](/software-factory/engine/internal/factory/skills_test.go)) lanza en el sandbox el
guion `skillDirs`, que saca de `~/.claude/projects/*/<session_id>.jsonl` las líneas
`Base directory for this skill: <carpeta>`, y falla si el skill del agente no es
`$HOME/.claude/skills/<skill>` o si algún `do-factory-*` cargado no está ahí. Vale para todas las
sesiones con Claude, también las de `decidir-fase`, y con `-v` enseña los skills cargados.
**Alternativas descartadas:** conservar la carpeta de la factoría del caso en vez de borrarla:
dejaría restos de cada ejecución para mirarlos a mano, y la transcripción ya está en el sandbox, que
el banco tiene mientras corre el caso. Pasar el Engine a `--output-format stream-json` para ver lo
que va haciendo Claude: cambiaría cómo lanza y lee las sesiones el Engine
([agent](../../protocolos/agent/agent.md)) solo para una prueba.
**Consecuencias:** no toca el Engine, pero depende de un formato no documentado de Claude Code: si
cambia la carpeta o el nombre de la transcripción, o el texto de esa línea, la lista sale vacía y
fallan todos los casos con Claude. Los skills que cargan los subagentes van en otra transcripción y
no se miran. Solo comprueba de dónde viene cada skill, no que la sesión cargue todos los que pide su
`SKILL.md`.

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
[compilar y probar](banco-de-skills.md#banco-de-pruebas-de-los-skills-tag-skills)).

## ADR-09 · El caso de `fusionar` del banco usa un conflicto real de la historia de prueba-bucle-ralph, `c6d1863` contra `d8e3703`

**Contexto:** con una entrada de `fusionar`, el banco empieza en el sandbox, como `mergeInBox`, el
merge de `desarrollo.commit` con `StartMerge`, así que la `base` del caso y ese commit tienen que
chocar. El banco no escribe nunca en el repositorio de prueba (ADR-03), y la entrada lleva los
comentarios reales de la fábrica en el issue.
**Decisión:** `fusionar-conflicto` sale de `c6d1863`, el final de `origin/issue-22`, con el issue 22,
y trae `d8e3703`, un commit de la rama `developer` de prueba-bucle-ralph. El merge choca en
`cliente/src/app/shared/common/inicio/` (`inicio.html`, `inicio.spec.ts` e `inicio.ts`: add/add,
rename/delete y contenido). `developer` ya trae `feat(#22)`, cuyo `cliente/` es idéntico al de
`c6d1863`, más `feat(#23)`, así que lo correcto es quedarse con el lado de desarrollo; el caso pide
`resuelto` y commits `[Fusionando] `. `desarrollo.issues` lleva los issues 22 y 23, como los daría
`devInput`.
**Alternativas descartadas:** fabricar el conflicto en el bare o en el origen: no hacía falta, porque
la historia ya tiene uno. Un commit sintético: no cuadraría con los comentarios reales de la
entrada, como en ADR-08.
**Consecuencias:** el caso prueba la regla «si un lado ya contiene lo que hace el otro, queda ese
lado» de `do-factory-fusionar`, no la mezcla de dos intenciones compatibles. Depende de que
`c6d1863` siga alcanzable: está en `origin/issue-22`, una rama remota de una copia local (ver
[compilar y probar](banco-de-skills.md#banco-de-pruebas-de-los-skills-tag-skills)).
