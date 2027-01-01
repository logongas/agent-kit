---
name: do-plan-aplicar
description: Aplica un plan de la carpeta de planes (agents_plans o la que diga agents.config.json), respetando su intención, lo descartado y lo que queda fuera de alcance. Sin argumento propone el último plan sin aplicar. Pregunta dónde se aplica - en local (esta sesión), en el sandbox (una VM de agent-sandbox, en una ventana nueva) o en cloud (agent-cloud, en GitHub Actions). Hace cada tarea con check (- [ ]) en un subagente, sin reintentos, y la marca con ✅ o con ❌; con un ❌ se para. Las fases (tareas-001.md, tareas-002.md...) van seguidas, con los tests rápidos y la wiki en cada una; con la ruta de una fase, aplica solo esa. Al acabar todas las tareas deja <plan>.aplicado.json junto al plan, con el tiempo y los tokens de cada sesión, y se pasan todos los tests y se repara lo que falle con do-test-reparar. Usar cuando se pida aplicar, ejecutar, llevar a cabo o retomar un plan, o una de sus fases, en local, en el sandbox o en cloud (la nube).
argument-hint: "[ruta del plan .md o de una de sus fases, carpeta del proyecto o slug] [en local | en el sandbox | en cloud] [con <modelo>]"
---

# /do-plan-aplicar [ruta] [sitio] [modelo]

Ejecuta un plan que se escribió antes, con `/do-plan` o con cualquier otro
skill. Los planes de un proyecto viven juntos en
`<planes>/AAAAMMDD-HHMMSS-n-slug/` (o el antiguo `AAAA-MM-DD-slug/`), un fichero por plan (`diseno.md`,
`tareas.md`...), con anexos opcionales en subcarpetas (`diseno/`) y, si es
muy grande, partes con el mismo nombre, un guion y tres cifras (`tareas-001.md`,
`tareas-002.md`...), enlazadas desde el plan: un `.md` directamente en la
carpeta del proyecto es un plan (salvo las partes), y uno en una subcarpeta,
un anexo. Cada plan lleva en su cabecera YAML una `description` y, si parte de
otro, un `sources` que lo nombra (una entrada `- resource: <ruta>` por
fuente; con `/` inicial, la ruta parte de la raíz del repositorio).

`<planes>` y `<wiki>` son las entradas `planes` y `wiki` del `agents.config.json`
de la raíz del repositorio (por defecto `agents_plans` y `agents_wiki`). Las da
`planes.py carpetas`.

## Lo primero: qué llamada eres

La persona lanza este skill **una sola vez**, pero si elige el sandbox o cloud el skill
corre **dos veces**, con dos agentes distintos y el mismo plan:

1. **La de la persona**, en su ordenador: elige el plan y el sitio, abre
   agent-progress, lanza al otro agente y termina. No aplica nada.
2. **La de dentro**, en la VM o en GitHub: la lanza la primera, no la persona, con todo
   ya elegido. Solo aplica el plan.

En local hay una sola llamada, que elige y aplica.

Antes de nada, mirar cuál eres con `echo "${AGENT_KIT_SITIO:-local}"`:

| Dice | Eres | Pasos |
|---|---|---|
| `local` | La de la persona | 1, 2 y 3. Si se elige local, del 5 al 8; si se elige sandbox o cloud, el 4 y se acaba |
| `sandbox` o `cloud` | La de dentro | 1, 2 y del 5 al 8. **Nunca el 3 ni el 4** |

«Elegir el sandbox» es siempre cosa de la primera: si la variable ya dice `sandbox`, no hay
nada que elegir ni que lanzar.

### Si eres la de dentro

- **No se pregunta el sitio ni el modelo, ni se ofrece ni se abre agent-progress**:
  los pasos 3 y 4 se saltan. Lo eligió todo quien lanzó el agente.
- **Lo que ya venga contestado en el prompt no se pregunta**: las dudas pendientes
  del plan o que se vuelva a aplicar uno ya aplicado.
- **No se lanza la reparación** (paso 8): es otro prompt, que lanza quien lanzó
  este. En el resumen no se habla de ella ni de cómo han quedado los tests del plan.
- **El gasto queda a `null`** en la sesión: lo pone después quien lanzó el agente.
  En el resumen no se da.

Lo demás se hace igual, como en local. Las otras preguntas de este skill dependen del
sitio:

- **`sandbox`**: se hacen con `AskUserQuestion`, como en local; contesta la persona
  en su ventana. Si nadie contesta a tiempo, vale lo que se dice para `cloud`.
- **`cloud`**: no hay a quién preguntar, así que no se pregunta nada:
  - Si el plan **ya está aplicado** y el prompt no dice que se vuelva a aplicar,
    parar sin hacer nada y decirlo.
  - Si no se sabe qué plan es (no existe o hay varios posibles), parar y decirlo.
    Sin argumento y con una sola hoja posible, es esa.
  - Una duda pendiente del plan, o una decisión que aparece por el camino: elegir lo
    que recomiende el plan o lo que mejor cumpla su intención, seguir y contarlo en
    el resumen.
  - Si el plan ya no vale, parar como con el «no» de una pregunta, cerrando la
    sesión si está abierta.

## Órdenes de apoyo

Las órdenes de este skill son de bash: en Windows, lánzalas con la herramienta Bash (Git Bash), no con PowerShell.

Para buscar planes se usa el script de apoyo de `/do-plan`, desde la carpeta en
la que se arrancó Claude (la misma que usa `/do-plan`). La primera línea elige
el python: el primero de `python3`, `python` y `py` que arranque (en Windows
`python3` puede no existir o ser el falso de la Store). Cada llamada a Bash es
un shell nuevo y no recuerda `$py`, así que **cada orden con `planes.py` lleva
delante esa línea `py=...`, en la misma llamada** (las demás referencias a
`planes.py` de este skill, como `planes.py cadena <plan>`, se lanzan igual, y
también las de `sandbox.py`, que está en `$HOME/.claude/skills/do-plan-aplicar/`):

```bash
py="$(for p in python3 python py; do "$p" -c '' >/dev/null 2>&1 && { echo "$p"; break; }; done)"
"$py" "$HOME/.claude/skills/do-plan/planes.py" hojas [carpeta]
"$py" "$HOME/.claude/skills/do-plan/planes.py" cadena <ruta-del-plan>
"$py" "$HOME/.claude/skills/do-plan/planes.py" carpetas
"$py" "$HOME/.claude/skills/do-plan/planes.py" sesion-inicio <ruta-del-plan>
"$py" "$HOME/.claude/skills/do-plan/planes.py" sesion-fin <ruta-del-plan> [--aplicado]
"$py" "$HOME/.claude/skills/do-plan/planes.py" solo-md
```

(Cada una es una orden aparte, con su línea `py=...` delante.)

- `hojas`: los planes que ningún otro nombra en su `sources` (las **hojas**: el
  último plan de cada rama), del modificado más recientemente al más antiguo.
  Sin carpeta mira todo `<planes>`; con la carpeta de un proyecto, solo ese.
  Una línea por hoja: ruta, fecha, título (el primer `# ` del plan o, si no
  tiene, el nombre del fichero) y `description`, separados por
  tabuladores. Los anexos y las partes nunca salen. **No da los planes ya
  aplicados** (los que tienen su `X.aplicado.json`, ver más abajo), así que
  nunca se proponen; si la hoja de un proyecto está aplicada, el proyecto no
  da ninguna hoja. Con `--todas` sí los da, pero aquí no se usa.
- `cadena`: el plan y todos sus antecesores siguiendo `sources`, del primero
  al pedido, con el mismo formato y cada plan seguido de sus partes; avisa de las rutas que no existen. Si un
  `sources` nombra un fichero que no es un plan (un anexo, una página de la
  wiki), sale también en la lista; las URLs no se siguen.
- `carpetas`: `<planes>` y `<wiki>`, separadas por un tabulador.
- `sesion-inicio` y `sesion-fin`: guardan el tiempo y el gasto de aplicar un plan.
  Reciben la ruta del plan (el `tareas.md`, no sus partes) y escriben, junto a
  él, dos ficheros con el mismo formato (una lista de sesiones, cada una con su
  `tipo`, su `sitio`, su `inicio`, su `fin`, su `duracion` en segundos y sus
  tokens por modelo en `modelos` y `total`, y en el definitivo la `duracion`
  total; el formato completo, en el docstring de `planes.py`):
  - `.X.aplicado.json` (el **temporal**, con punto delante): las sesiones
    mientras se aplica el plan.
  - `X.aplicado.json` (el **definitivo**): el plan se aplicó bien. Es lo que
    hace que `hojas` deje de dar el plan.

  `sesion-inicio` abre una sesión en el temporal. `sesion-fin` cierra la última
  (le pone el fin, la duración y el gasto) y da error si no hay ninguna abierta.
  En local, los tokens son aproximados (`"aproximado": true`) y sin coste; lo
  que no se puede saber queda a `null`, y la sesión se cierra igual. Con
  `--aplicado`, además, mira las tareas con check del plan y de todas sus
  partes: si están todas hechas (o no hay ninguna), pasa las sesiones del
  temporal al definitivo (si ya había uno, las añade al final de las suyas),
  calcula la duración total y borra el temporal; si queda alguna, el plan no
  queda aplicado, la sesión se cierra en el temporal y escribe las que quedan
  (no es un error: sale con 0). Una sesión que se corta sin cerrarse se queda sin fin y no
  cuenta en el total. Las horas, las duraciones y el gasto los pone el script: el modelo
  no escribe estos ficheros.

  Los dos ficheros son parte del cambio y se commitean con lo demás. El
  temporal también: así no se pierde si se retoma el plan en otro sitio.
- `solo-md`: escribe `sí` si lo que hay cambiado en el repositorio son solo
  ficheros `.md`, y `no` si hay algo más. Mira todo lo que está sin commitear, no
  solo lo de la fase. Si da error, no se sabe: cuenta como `no`.

## 1. Elegir el plan

Al lanzar el skill se puede decir también el sitio («en el sandbox», «en cloud») o el modelo
(«con Opus»): no son parte de la ruta, se usan en el paso 3.

- **Con argumento**: es el plan a aplicar. Con argumento no se pregunta si es
  el plan: ya lo ha dicho el usuario.
  - Una ruta a un `.md`: ese es el plan.
  - Una ruta a una parte (`tareas-001.md`): se aplican **solo las tareas de esa
    fase**. El plan es el que la tiene (`tareas.md`), y es el que se da a todas
    las órdenes de `planes.py` y el que se mira para saber si ya está aplicado.
  - Una carpeta de proyecto, su nombre (`20261122-174512-0-exportar-a-csv`)
    o solo su slug (`exportar-a-csv`), que se buscan en `<planes>/` (con el
    slug, la carpeta cuyo nombre acaba en `-exportar-a-csv`; si hay varias,
    preguntar cuál): el plan es su hoja (`planes.py hojas
    <carpeta>`). Si tiene varias, preguntar con `AskUserQuestion` cuál.
  - Si no existe, decirlo y pedir la ruta.
  - Si es un proyecto y `planes.py hojas <carpeta>` no da ninguna hoja (todo
    está aplicado), decirlo y pedir la ruta del plan, como cuando no hay
    planes.
- **Sin argumento**: el último plan es la primera línea de `planes.py hojas`
  (la hoja modificada más recientemente). Si su proyecto tiene más hojas, se
  pregunta cuál en la misma pregunta, cada hoja como una opción.
  - Si no hay ningún plan, decirlo y pedir la ruta del plan en texto. Parar
    hasta que la dé.
  - Preguntar con **`AskUserQuestion`** si es ese. La pregunta lleva la ruta y
    **un resumen del plan en dos líneas**, sacado de su título y su
    `description`. Por ejemplo:

    > ¿Aplico el plan `<planes>/20261122-174512-0-exportar-a-csv/diseno.md`?
    > Diseño de la exportación a CSV: columnas, formato del fichero y botón
    > de descarga en el listado.

    Opciones:
    - «Sí, aplicar este plan (Recomendado)».
    - «No, es otro plan»: el usuario tendrá que indicar qué fichero.

    Si hay más hojas en otros proyectos, en la descripción de la opción «No» se
    pueden nombrar las dos o tres siguientes para orientar, pero no se ofrecen
    como opciones.
  - **Si responde «No»**, o escribe otra cosa en «Other»: si lo escrito es una
    ruta o un slug, ese es el plan; si no, pedir en texto la ruta del plan y
    esperar. Con la ruta nueva no se vuelve a preguntar si es ese.

## 2. Ver si se puede aplicar

Antes de elegir el sitio, siempre en este orden. Aquí aún no hay sesión abierta: si se
para, no hay nada que cerrar.

1. **Checks con ❌** en el plan o en sus partes (ver «Tareas con check»). Si hay
   alguno, **se para y no se hace nada más**. Solo se dice qué tareas están en ❌
   (fichero y texto) y que, para seguir, hay que arreglar lo que falla y volver a
   dejarlas como `- [ ]`.
2. **Plan ya aplicado**: si tiene su `X.aplicado.json` (el definitivo, junto al plan;
   el temporal no cuenta), avisar con **`AskUserQuestion`**, diciendo cuándo se aplicó
   (el `fin` de la última sesión de tipo `aplicar` del JSON; las que no tienen `tipo`
   también lo son), en la hora local de la persona (el `fin` lleva su zona, y el de
   una VM va en UTC), y cuánto tardó (su `duracion` total). Por ejemplo:

   > El plan `<planes>/20261122-174512-0-exportar-a-csv/tareas.md` ya se
   > aplicó el 2026-12-10 a las 23:51 y tardó 30 minutos. ¿Lo vuelvo a aplicar?

   Opciones:
   - «No, no aplicarlo (Recomendado)»: parar sin hacer nada más.
   - «Sí, volver a aplicarlo»: seguir. Las sesiones nuevas se añadirán a las que ya
     tiene el JSON.
3. **Dudas pendientes**: leer el plan y sus partes y, si queda alguna duda sin
   resolver, preguntarla (con `AskUserQuestion` si las respuestas son cerradas). No se
   resuelve suponiendo: sin respuesta, se para. Las respuestas no se escriben en el
   plan: se tienen en cuenta al aplicarlo.
4. **Sin `justfile`** en la raíz del proyecto, avisar de que los tests quedarán sin
   comprobar (salvo que lo cree una tarea del plan) y seguir, sin preguntar.

Aquí no se mira nada más: **se aplica el plan que se pida, sea de la clase que sea**,
con checks o sin ellos. Saber si un plan se puede aplicar es cosa del usuario.

## 3. Elegir el sitio, el modelo y agent-progress

**Solo lo hace la llamada de la persona** (`AGENT_KIT_SITIO` sin definir). La de dentro no
comprueba ningún sitio ni pregunta nada de este paso, tampoco agent-progress: sigue en
el paso 5.

### El sitio

| Sitio | Qué pasa | Cuándo se puede usar |
|---|---|---|
| Local | El plan se aplica en esta sesión | Siempre |
| Sandbox | Lo aplica otro agente en una VM, en una ventana nueva y sobre esta misma carpeta. Esta sesión termina | Si `sandbox.py comprobar` sale con 0. Si sale con 1, escribe el motivo |
| Cloud | Lo aplica otro agente en GitHub Actions, en la rama de un issue: la actual o, desde la principal, una nueva. Esta sesión termina | Si `agent-cloud.sh --check` sale con 0. Si sale con 1, escribe el motivo; si la orden no existe, falta instalarla: `agent-kit-install.sh --agent-cloud` |

- **Si eres un subagente** (otro agente te ha encargado aplicar el plan) y no te han
  dicho el sitio, es local: ni se comprueba ni se pregunta.
- **Si se ha dicho el sitio al lanzar**, es ese y no se pregunta: solo se
  comprueba que se puede usar. Si no se puede, decir el motivo y preguntar si se
  aplica en local o se deja; no pasar a local sin más.
- **Si no se ha dicho**, comprobar cuáles se pueden usar, según la tabla:
  - Si solo se puede local, decirlo con los motivos de los demás, en una frase, y
    seguir en local sin preguntar.
  - Si hay más de uno, preguntar con **`AskUserQuestion`**. Las opciones son solo los
    que se pueden usar, con lo que pasa en cada uno; los demás se nombran en la
    pregunta, con su motivo resumido:

    > ¿Dónde aplico el plan? En cloud no se puede: el proyecto no es de GitHub.

    Opciones, en este caso: «Local (Recomendado)» y «Sandbox».

### El modelo

- **En local**, los planes se aplican con Sonnet. Mirar el modelo de esta sesión (lo
  dice el prompt de sistema) y, si no es Sonnet, preguntar con **`AskUserQuestion`**,
  nombrándolo:

  > Estás usando `<modelo>` y los planes se aplican con Sonnet. ¿Sigo?

  Opciones:
  - «No, paro y cambio a Sonnet (Recomendado)»: parar sin hacer nada más y decir que
    se cambie con `/model sonnet` y se vuelva a lanzar `/do-plan-aplicar`.
  - «Sí, seguir con `<modelo>`».
- **En los otros sitios** no se pregunta, y el modelo de esta sesión da igual: es
  Sonnet, salvo que se haya dicho otro al lanzar.

### agent-progress

Si se ha elegido local o sandbox, el plan o sus partes tienen checks y te ha lanzado la
persona directamente (si eres un subagente, ni se pregunta ni se lanza), preguntar con
**`AskUserQuestion`**:

> ¿Abro agent-progress para seguir el progreso del plan?

Opciones: «Sí, abrirlo (Recomendado)» y «No». Con el sí, seguir el skill
`do-agent-progress` con este plan (el `tareas.md`, aunque se aplique una fase); en
el sandbox, con `--sin-herdr`. Con el no, o si no se puede abrir, se aplica el plan igual.

En local, se sigue en el paso 5.

## 4. Lanzarlo en el sandbox o en cloud

Solo lo hace la llamada de la persona, si ha elegido uno de los dos. Aquí no se abre sesión con `planes.py`, ni se lee
la cadena, ni se aplica nada: todo eso lo hace el agente de dentro.

A ese agente hay que darle una **nota** con lo que se ha contestado en el paso 2, porque
no ve esta conversación: cada duda pendiente con su respuesta y, si el plan ya estaba
aplicado, que la persona ha confirmado que se vuelva a aplicar. Si no hay nada que decir,
no se pone.

### En el sandbox

```bash
py="$(for p in python3 python py; do "$p" -c '' >/dev/null 2>&1 && { echo "$p"; break; }; done)"
nota="$(cat <<'FIN_NOTA'
<lo que tiene que saber el agente>
FIN_NOTA
)"
"$py" "$HOME/.claude/skills/do-plan-aplicar/sandbox.py" lanzar <plan> --nota="$nota"
```

- `<plan>` es siempre el plan (`tareas.md`). Si se pidió una fase, se añade
  `--fase tareas-NNN.md`, solo el nombre.
- `--modelo <modelo>`, solo si se dijo otro al lanzar (`opus`, por ejemplo).
- Sin nota, se quitan `nota` y `--nota`.

La orden vuelve en unos segundos, sin esperar a que se aplique el plan:

- **Si sale con 0**, terminar aquí, sin esperar ni mirar cómo va, y decir dónde mirar:
  - La **ventana nueva**: lo que va haciendo el agente, sus preguntas, que se contestan
    allí, y al final cómo ha ido. Cerrarla para el trabajo.
  - **agent-progress**, si se ha abierto.
  - El **`X.aplicado.json`**, junto al plan, cuando acabe: el tiempo, el gasto y los
    tests, que se pasan y se reparan en la misma VM. Mientras tanto, o si el plan no
    acaba, el temporal.

  Y que los cambios quedan sin commitear en esta carpeta, así que mejor no tocarla
  hasta que acabe.
- **Si sale con 1**, no se ha lanzado. Dar a la persona lo que ha escrito, entera la
  orden para lanzarlo a mano en una terminal si la da, y terminar. No lanzarla tú: el
  agente necesita una terminal para preguntar.

### En cloud

El agente solo ve lo que hay en GitHub, así que **el plan tiene que estar commiteado y
subido**, y no puede quedar nada más pendiente. Se mira desde la raíz del repositorio:

```bash
rama="$(git branch --show-current)"
git status --porcelain --untracked-files=all
git fetch --quiet origin
git log --oneline "origin/$rama..HEAD"   # commits sin subir; si falla, la rama no está en origin
git log --oneline "HEAD..origin/$rama"   # commits de origin que aquí faltan
```

- **Hay cambios sin commitear fuera de la carpeta del plan** (la de `tareas.md`, con sus
  partes, sus anexos y sus `.aplicado.json`, también el temporal): parar y decir cuáles
  son. Se commitean antes, por ejemplo con `/do-git-commit`.
- **Aquí faltan commits de origin**, y la rama es la de un issue o hay algo que
  commitear o que subir: parar y decir que se ponga al día la rama (`git pull --ff-only`
  o, si no puede, `/do-git-update`) y se vuelva a lanzar. En la rama de un issue pueden
  ser de otra ejecución en cloud y haber cambiado el plan. En la principal, sin nada
  pendiente, da igual.
- **No hay nada que commitear ni que subir**: lanzarlo, sin preguntar.
- **Si no**, preguntar con **`AskUserQuestion`** si se commitea la carpeta del plan y se
  sube, enseñando los ficheros y la rama. Los commits sin subir se enseñan también,
  porque se suben con él; si la rama no está en origin, se dice que se crea allí:

  > Para aplicarlo en cloud hay que subir a origin, a la rama `master`, la carpeta del plan:
  > `diseno.md` y `tareas.md` de `<planes>/20261122-174512-0-exportar-a-csv/`. Con ella
  > sube el commit `1a2b3c4 Corregir el login`, que está sin subir. ¿Lo hago?

  Opciones: «Sí, subirlo y lanzarlo (Recomendado)» y «No». Con un «no» o sin respuesta,
  parar. Con el sí, y sin el commit si solo había que subir:

  ```bash
  git add -A -- <carpeta del plan>
  git commit -m "<mensaje>" -- <carpeta del plan>
  git push -u origin "$rama"
  ```

  El mensaje es una sola línea, como los de `/do-git-commit` pero sin crear un issue solo
  para el plan: en la rama de un issue, `Guardar el plan <nombre>`, y en la principal,
  `docs:Guardar el plan <nombre>`, donde `<nombre>` es el slug con espacios («exportar a
  csv»). Sin `Co-Authored-By` ni nada parecido. Si el commit o el push fallan, parar y
  decir el error y cómo ha quedado; no se fuerza nada.

Con todo subido, se lanza:

```bash
prompt="$(cat <<'FIN_PROMPT'
/do-plan-aplicar <plan o fase>

<nota>
FIN_PROMPT
)"
agent-cloud.sh -- "$prompt"
```

- La primera línea es solo la orden con la ruta del `.md`, relativa a la raíz del
  repositorio: el plan o, si se pidió una fase, su `tareas-NNN.md`.
- El prompt se escribe en el issue, donde lo ve quien pueda ver el repositorio: la nota
  no lleva contraseñas ni nada parecido.
- `--model <modelo>` delante de `--`, solo si se dijo otro al lanzar.

La orden vuelve en unos segundos, sin esperar a que se aplique el plan:

- **Si sale con 0**, escribe la URL del issue. Terminar aquí, dándola y diciendo que:
  - El **progreso** y el resultado de los tests salen en un comentario del issue. Los tests
    se reparan allí mismo.
  - Los **cambios** y el `X.aplicado.json`, con el tiempo, el gasto y los tests, quedan en
    la rama del issue, no en esta carpeta. El issue no se cierra solo: cuando acabe,
    `/do-git-issue-close <nnn>` lo junta todo en un commit en la rama principal.
  - Para **retomar el plan** si se para, se lanza desde la rama del issue. Desde la
    principal, donde el plan sigue sin aplicar, crearía otro issue.
- **Si sale con otro código**, dar a la persona lo que ha escrito, entero, y terminar. Si
  algo ha quedado a medias, ahí dice qué y cómo seguir o borrarlo; no repetir la orden ni
  arreglarlo por tu cuenta.

## 5. Preparar

Desde aquí, todo es del agente que aplica el plan: esta sesión, si es en local, o el
agente de dentro del sandbox o de la nube.

- **Abrir la sesión**, lo primero: `planes.py sesion-inicio <plan>`. Así se mide el
  trabajo de aplicar, no las preguntas de antes. Es una sola sesión para todo el plan
  (con fases, todas las que se apliquen seguidas): el JSON es del plan (`tareas.md`),
  también si se pidió una fase. Desde aquí, **toda parada antes de acabar cierra la
  sesión** con `planes.py sesion-fin <plan>` (sin `--aplicado`): la de un ❌ (paso 6),
  la de un plan que ya no vale o la de una pregunta al usuario cuyo «no» o falta de
  respuesta deja el plan sin aplicar. Es lo único que se hace al parar, además de
  contarlo.
- **Leer la cadena entera**: `planes.py cadena <plan>` y leer cada fichero de
  la lista, del primero al último, con los anexos que enlazan. Los anteriores dan
  el porqué y las restricciones (sus Decisiones, Descartado y Fuera de alcance
  siguen valiendo); si el plan tiene una sección «Discrepancias con los planes
  anteriores», manda lo que dice el plan sobre lo de los anteriores.
- El plan se lee **entero**, no solo los pasos. Lo que manda es la
  **Intención**: si un paso choca con la realidad (el fichero ya no es como
  dice el plan, la documentación ha cambiado), se decide pensando en el
  porqué del plan, no siguiendo la letra.
- Leer los ficheros y enlaces que cita el **Contexto** y comprobar que
  siguen como dice el plan. Si algo ha cambiado tanto que el plan ya no vale,
  decirlo y preguntar antes de seguir.
- **Checks ya empezados**: si el plan o sus partes tienen tareas en ✅ (o
  `x`), el plan se empezó a aplicar antes. Lo que está en ✅
  **no se vuelve a hacer**: se sigue por la primera tarea pendiente (de la fase
  pedida, si se pidió una). La excepción es un plan ya aplicado que se ha confirmado
  volver a aplicar: si a lo pedido no le queda ninguna tarea pendiente, sus checks
  vuelven antes a `- [ ]`.

## 6. Aplicarlo

- Seguir el cuerpo del plan en su orden, con las **Decisiones** tomadas como
  ya acordadas: no se vuelven a preguntar.
- **Descartado**: no se hace nada de lo que hay ahí, aunque parezca buena
  idea por el camino.
- **Fuera de alcance**: no se toca, aunque esté al lado y sea fácil. Si se ve
  algo que convendría hacer, se apunta para el resumen final.
- Siguen valiendo todas las instrucciones del proyecto (`AGENTS.md`,
  `CLAUDE.md` o las que tenga).
- Si aparece una decisión que el plan no prevé y que solo puede tomar el
  usuario, preguntarla; lo que tenga una respuesta obvia a la luz de la
  intención, se decide y se cuenta al final.
- El plan no se modifica, ni sus partes ni los anteriores de su cadena,
  salvo para cambiar sus checks (ver «Tareas con check»).

### Tareas con check

Si el plan o sus partes tienen líneas `- [ ] ...`, cada una es una tarea. **La
línea del check es solo el título de la tarea** (una frase), y **la explicación
completa son las líneas sangradas que van debajo, sin check**: forman parte de
esa misma tarea, no son otra. Se hace **una vez**, con el título y su
explicación juntos; el check de la explicación no existe y no se marca nada
más que el de la línea del título. (Los planes antiguos pueden llevar toda la
tarea en la línea del check: se hacen igual.) Lo que hay entre los corchetes
dice cómo está:

| Check | Estado |
|---|---|
| `- [ ]` | Pendiente. |
| `- [✅]` | Hecha. También `- [x]`, de planes anteriores a este formato. |
| `- [❌]` | Ha fallado ella o, si es la última de una fase, la comprobación de la fase. |

Las tareas se hacen en el orden en que aparecen (primero las del plan y luego
las de cada parte, de `001` en adelante), sin tocar las que están en ✅:

- **Cada tarea, siempre en un subagente** (`general-purpose`), una detrás de
  otra. Un subagente no ve esta conversación: su prompt lleva el título de la tarea
  y toda su explicación (las líneas sangradas de debajo) y los anexos que enlace, la ruta del
  plan y la lista de la cadena (`planes.py cadena <plan>`) para que lea la
  intención, las decisiones, lo descartado y lo fuera de alcance, las
  instrucciones del proyecto que le afecten, las respuestas a las dudas pendientes
  del plan que le afecten, lo que hicieron las tareas anteriores si le hace falta, y
  que:
  - Haga solo esa tarea.
  - No toque los planes ni sus partes, ni marque checks, ni haga commits.
  - Pase los tests de lo que toca, con `just` si hay una receta para ello (skill
    `k-just`), y diga cuáles ha pasado y con qué resultado.
  - Devuelva si la ha terminado o no, qué ha hecho y, si no ha podido, por qué, y
    que lo último que haga sea escribir ese informe también en un fichero
    temporal, cuya ruta se le da (ver «Esperar a un subagente»).
- **Al volver**, comprobar que la tarea está hecha (lo que dice que ha
  cambiado y, si la tarea dice cómo saberlo, eso). Si lo está, **su check pasa
  a `- [✅]`** en el plan o en su parte, antes de pasar a la siguiente. La
  última de una fase espera a la comprobación de la fase (ver «Fases»).
- **Si falla** (no la ha terminado, o la comprobación no pasa), **su check
  pasa a `- [❌]` y se para: no se reintenta ni se hace nada más**, ni las
  tareas siguientes. Lo único que se hace antes
  de parar es cerrar la sesión con `planes.py sesion-fin <plan>` (sin
  `--aplicado`: el plan no está aplicado y se seguirá proponiendo para
  retomarlo). Solo se cuenta qué tarea ha fallado y qué falla. Las que están en
  ✅ se quedan así.
- Si una tarea choca con la realidad o con la intención del plan, o aparece una
  decisión que solo puede tomar el usuario, se le pregunta antes de lanzarla,
  como en el resto del plan.

Si el plan no tiene checks, se aplica como hasta ahora, sin subagentes
obligatorios.

### Esperar a un subagente

Vale para las tareas y para la reparación del paso 8. Si la herramienta `Agent`
devuelve el control antes de que el subagente acabe, **no se hace nada más hasta
tener su informe**. Si te va a llegar un aviso cuando acabe, espéralo. Si corres
con `claude -p`, eres un subagente o no lo sabes, **no acabes tu turno**: se
cortaría todo. Espera a su fichero con esta orden, en primer plano y con
`timeout` de 200000, repitiéndola mientras diga `sin acabar`:

```bash
f="<fichero del informe>"
for i in $(seq 85); do [ -s "$f" ] && break; sleep 2; done
cat "$f" 2>/dev/null || echo "sin acabar"
```

Si acaba sin dar un informe, o pasan 4 horas en una tarea u 8 en la reparación
(entonces, páralo), cuenta como que ha fallado.

### Fases

Si los checks están en las partes del plan (`tareas-001.md`, `tareas-002.md`...),
cada parte es una **fase**. Si se pidió el plan, se aplican todas las pendientes
en la misma ejecución, en el orden de su número y sin preguntar entre una y otra,
haciendo las tareas de cada una como dice «Tareas con check». Si se pidió una
fase, se hacen solo sus tareas y se acaba (paso 8), sin tocar las demás fases.

**Comprobar la fase**: cuando la última tarea de la fase está hecha, y **antes de
marcarla con ✅**, lanzar tú `just build` y `just test-offline-fast`. Si pueden
pasar de 10 minutos, el máximo de la herramienta Bash, se lanzan sueltas y se
esperan con las dos órdenes del paso 2 de
`$HOME/.claude/skills/do-test-reparar/SKILL.md`, no con `run_in_background` (en
agent-cloud no existe). No se lanzan si:

- `planes.py solo-md` dice `sí`, no hay `justfile` o `just` no está instalado.
- Otra tarea de la fase, normalmente la penúltima, ya los ha pasado bien y después
  solo han cambiado ficheros `.md`.

No es un fallo que una receta diga que no está implementada, ni lo que el fichero
de la fase dice que deja roto a propósito. Si van bien o no hacen falta, la última
tarea pasa a ✅. Si fallan, **pasa a ❌** y se para como con cualquier otro, sin
arreglar nada, diciendo que lo que falla es la comprobación de la fase y no esa
tarea. Así, al retomar el plan, la fase se vuelve a comprobar.

Un plan sin fases no lleva esta comprobación: lo pasa todo la reparación del
paso 8.

Una tarea en ❌ para todo: ni el resto de la fase ni las fases siguientes (salvo
cerrar la sesión). Las fases comparten la sesión que se abrió en el paso 5: no
se abre una por fase, y se cierra al acabar la última que se aplique.

## 7. La wiki

Si el proyecto tiene `<wiki>/`, se actualiza al final del plan, o de cada fase,
como una tarea más: es su último check. Si el plan o una fase no lo trae (no
tiene checks o es anterior), actualízala igual al acabar, con el skill
`k-wiki`.

## 8. Al terminar

Si no ha acabado bien (se ha parado por un ❌ o por otra cosa), la sesión ya se
cerró al parar, sin `--aplicado`, y el plan no se marca como aplicado: solo queda
el resumen. **Si lo pedido ha acabado bien** (todas las tareas del plan, o de la
fase pedida, en ✅ y la wiki actualizada, o el plan sin checks aplicado), en este
orden:

1. **Cerrar la sesión** con `planes.py sesion-fin <plan> --aplicado`, **siempre**,
   también si solo se ha aplicado una fase. Es `planes.py` quien comprueba si el
   plan ha quedado aplicado, y lo escribe: si quedan tareas en otras fases, no lo
   está, y el resumen nombra las que faltan.
2. **Reparar los tests**, si `planes.py` ha dicho que el plan `queda aplicado`,
   tenga checks o no y haya cambiado lo que haya cambiado (lo que no haga falta lo
   decide la reparación). No se lanza si quedan fases, ni dentro del sandbox o de la
   nube. Ver «La reparación».
3. **El resumen**, cuando la reparación haya acabado.

### La reparación

Un subagente `general-purpose` (y se le espera como dice «Esperar a un
subagente»), con este prompt. `<plan>` es siempre el plan (`tareas.md`), aunque se
haya pedido una fase:

```
Sigue /do-test-reparar <plan>: carga el skill do-test-reparar con la herramienta Skill (si no está en la lista, lee
<HOME>/.claude/skills/do-test-reparar/SKILL.md) y síguelo entero con ese argumento.
Raíz del proyecto: <raíz>

No hagas preguntas ni commits. No acabes tu turno hasta terminarlo. Lo último que haces es escribir el informe final del
skill, entero, en <fichero del informe>, y devolverlo también como respuesta.
```

Abre y cierra su propia sesión, de tipo `reparar`: no se abre otra. **Diga lo que
diga, el plan sigue aplicado**: un ❌ solo es que los tests fallan o no se han
podido comprobar (`sin comprobar`, por ejemplo sin `justfile`). No se marca nada
en el plan, no se vuelve a lanzar ni se arregla a mano lo que haya dejado: se
cuenta. Si se ha cortado sin cerrar su sesión (la última de `.X.aplicado.json` no
tiene `fin`), ciérrala con
`planes.py sesion-fin <plan> --aplicado --tests "sin comprobar"`, y di que se puede
repetir con `/do-test-reparar <plan>`.

### El resumen

Resumen breve:

- Qué se ha hecho, paso por paso del plan, y lo que se haya cambiado.
- Si se ha reparado: cómo han quedado los tests, cuántas vueltas ha habido, qué se
  ha arreglado y, con su porqué, **qué tests se han actualizado, relajado o
  reescrito y cuáles propone borrar**, para que la persona lo decida. Y lo que siga
  fallando.
- Cuánto ha durado cada sesión de esta ejecución (la de aplicar y la de reparar) y
  sus tokens (`total` y, si hay varios modelos, `modelos`), leídos del
  `X.aplicado.json` o, si el plan no ha quedado aplicado, del temporal. Decir que
  los tokens son aproximados si la sesión lleva `"aproximado": true`, y que no se
  saben si son `null`. Si ha quedado aplicado, también la `duracion` total.
- Qué páginas de la documentación se han actualizado y qué ADR son nuevos o se
  han reescrito.
- Lo que no se ha podido hacer o se ha hecho distinto del plan, y por qué. Si
  el plan tiene checks, cuántas tareas han acabado en ✅ y cuáles quedan
  pendientes; con fases, cuáles han quedado terminadas.
- Lo que se haya visto fuera de alcance que convendría hacer otro día.
- Si se han cambiado muchas cosas, sugerir commit. El `X.aplicado.json` (o el
  temporal, si el plan no ha acabado) forma parte del cambio y se commitea con
  lo demás.
