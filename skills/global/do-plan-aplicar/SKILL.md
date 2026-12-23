---
name: do-plan-aplicar
description: Aplica un plan guardado en la carpeta de planes (entrada planes de agents.config.json, por defecto agents_plans), en AAAAMMDD-HHMMSS-n-slug/ (o el antiguo AAAA-MM-DD-slug/), sea de la clase que sea. Sin argumento busca el último plan (la hoja más reciente de la cadena de sources) y pregunta con AskUserQuestion si es ese, resumiéndolo en dos líneas con su título y su description; si no lo es, pide la ruta. Luego lee el plan entero y toda su cadena de planes anteriores, y lo ejecuta respetando su intención, lo descartado y lo que queda fuera de alcance. Si el plan tiene tareas con check (- [ ]), hace cada una pendiente en un subagente, sin reintentos, y la marca con ✅ si acaba bien o con ❌ si acaba mal; si alguna queda en ❌ (también si ya lo estaba al empezar) se para y no hace nada más (solo registra el fin de la sesión, si la había abierto). Si las tareas están repartidas en fases (tareas-001.md, tareas-002.md...), las aplica todas seguidas en orden, actualizando la wiki al acabar cada una. Registra con planes.py el tiempo de cada sesión y, al acabar bien, deja <plan>.aplicado.json junto al plan; no propone planes ya aplicados y, si se le pide uno expresamente, avisa y pregunta si se vuelve a aplicar. Usar cuando se pida aplicar, ejecutar o llevar a cabo un plan.
argument-hint: "[ruta del plan .md, carpeta del proyecto o slug]"
---

# /do-plan-aplicar [ruta]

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

Las órdenes de este skill son de bash: en Windows, lánzalas con la herramienta Bash (Git Bash), no con PowerShell.

Para buscar planes se usa el script de apoyo de `/do-plan`, desde la carpeta en
la que se arrancó Claude (la misma que usa `/do-plan`). La primera línea elige
el python: el primero de `python3`, `python` y `py` que arranque (en Windows
`python3` puede no existir o ser el falso de la Store). Cada llamada a Bash es
un shell nuevo y no recuerda `$py`, así que **cada orden con `planes.py` lleva
delante esa línea `py=...`, en la misma llamada** (las demás referencias a
`planes.py` de este skill, como `planes.py cadena <plan>`, se lanzan igual):

```bash
py="$(for p in python3 python py; do "$p" -c '' >/dev/null 2>&1 && { echo "$p"; break; }; done)"
"$py" "$HOME/.claude/skills/do-plan/planes.py" hojas [carpeta]
"$py" "$HOME/.claude/skills/do-plan/planes.py" cadena <ruta-del-plan>
"$py" "$HOME/.claude/skills/do-plan/planes.py" carpetas
"$py" "$HOME/.claude/skills/do-plan/planes.py" sesion-inicio <ruta-del-plan>
"$py" "$HOME/.claude/skills/do-plan/planes.py" sesion-fin <ruta-del-plan> [--aplicado]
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
- `sesion-inicio` y `sesion-fin`: guardan el tiempo que lleva aplicar un plan.
  Reciben la ruta del plan (el `tareas.md`, no sus partes) y escriben, junto a
  él, dos ficheros con el mismo formato (una lista de sesiones, cada una con su
  `inicio`, su `fin` y su `duracion` en segundos, y en el definitivo la
  `duracion` total):
  - `.X.aplicado.json` (el **temporal**, con punto delante): las sesiones
    mientras se aplica el plan.
  - `X.aplicado.json` (el **definitivo**): el plan se aplicó bien. Es lo que
    hace que `hojas` deje de dar el plan.

  `sesion-inicio` abre una sesión en el temporal. `sesion-fin` cierra la última
  (le pone el fin y la duración) y da error si no hay ninguna abierta; con
  `--aplicado`, además, pasa las sesiones del temporal al definitivo (si ya
  había uno, las añade al final de las suyas), calcula la duración total y
  borra el temporal. Una sesión que se corta sin cerrarse se queda sin fin y no
  cuenta en el total. Las horas y las duraciones las pone el script: el modelo
  no escribe estos ficheros.

  Los dos ficheros son parte del cambio y se commitean con lo demás. El
  temporal también: así no se pierde si se retoma el plan en otro sitio.

## 0. Comprobar el modelo

Los planes se aplican con Sonnet. Lo primero, antes de buscar el plan, mirar
el modelo con el que se está ejecutando (lo dice el prompt de sistema). Si
no es Sonnet, preguntar con **`AskUserQuestion`**, nombrando el modelo
actual:

> Estás usando `<modelo>` y los planes se aplican con Sonnet. ¿Sigo?

Opciones:
- «No, paro y cambio a Sonnet (Recomendado)»: parar sin hacer nada más y
  decir que se cambie con `/model sonnet` y se vuelva a lanzar
  `/do-plan-aplicar`.
- «Sí, seguir con `<modelo>`»: seguir con el paso 1.

Si ya es Sonnet, no se pregunta nada.

## 1. Elegir el plan

- **Con argumento**: es el plan a aplicar. Con argumento no se pregunta si es
  el plan: ya lo ha dicho el usuario.
  - Una ruta a un `.md`: ese es el plan.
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
- **Plan ya aplicado**: con cualquier forma de elegirlo (ruta, carpeta o la
  lista), si el plan elegido tiene su `X.aplicado.json` (el definitivo, junto
  al plan; el temporal no cuenta), avisar con **`AskUserQuestion`**, diciendo
  cuándo se aplicó (el `fin` de la última sesión del JSON) y cuánto tardó (su
  `duracion` total). Por ejemplo:

  > El plan `<planes>/20261122-174512-0-exportar-a-csv/tareas.md` ya se
  > aplicó el 2026-12-10 a las 23:51 y tardó 30 minutos. ¿Lo vuelvo a aplicar?

  Opciones:
  - «No, no aplicarlo (Recomendado)».
  - «Sí, volver a aplicarlo».

  Si responde «No», parar sin hacer nada más. Con el «Sí», se sigue con el
  paso 2: las sesiones nuevas se añadirán a las que ya tiene el JSON.

## 2. Antes de empezar

- **Lo primero, buscar checks con ❌** en el plan y en sus partes (ver
  «Tareas con check»). Si hay alguno, **se para y no se hace nada más**: ni
  abrir la sesión, ni leer la cadena, ni aplicar nada, ni actualizar la
  documentación. Solo se dice qué tareas están en ❌ (fichero y texto) y que,
  para seguir, hay que arreglar lo que falla y volver a dejarlas como `- [ ]`.
- **Abrir la sesión**, justo después de comprobar que no hay ❌ y antes de lo
  demás: `planes.py sesion-inicio <plan>`. Así se mide el trabajo de aplicar,
  no las preguntas de antes. Es una sola sesión para todo el plan (con fases,
  todas las que se apliquen seguidas): el JSON es del plan (`tareas.md`), no de
  cada fase. Si se pidió una parte (`tareas-001.md`), el plan para el JSON es el
  que la tiene (`tareas.md`). Desde aquí, **toda parada antes de acabar cierra
  la sesión** con `planes.py sesion-fin <plan>` (sin `--aplicado`): la de un ❌
  (paso 3), la de un plan que ya no vale o la de una pregunta al usuario cuyo
  «no» o falta de respuesta deja el plan sin aplicar. Eso es lo único que se
  hace al parar: lo de «no se hace nada más» sigue valiendo para todo lo demás.
- **Ofrecer ver el progreso**, solo si el plan o sus partes tienen checks **y
  te ha lanzado la persona directamente**. Si eres un subagente (otro agente te
  ha encargado aplicar el plan), ni se pregunta ni se lanza. Preguntar con
  **`AskUserQuestion`**:

  > ¿Abro agent-progress para seguir el progreso del plan?

  Opciones: «Sí, abrirlo (Recomendado)» y «No». Con el sí, seguir el skill
  `do-agent-progress` con este plan. Con el no, o si no se puede abrir, se
  aplica el plan igual.
- **Se aplica el plan que se pida, sea de la clase que sea**: saber si un plan
  se puede aplicar es cosa del usuario.
- **Leer la cadena entera**: `planes.py cadena <plan>` y leer cada fichero de
  la lista, del primero al último, con los anexos que enlazan. Los anteriores dan
  el porqué y las restricciones (sus Decisiones, Descartado y Fuera de alcance
  siguen valiendo); si el plan tiene una sección «Discrepancias con los planes
  anteriores», manda lo que dice el plan sobre lo de los anteriores.
- Leer el plan **entero**, no solo los pasos. Lo que manda es la
  **Intención**: si un paso choca con la realidad (el fichero ya no es como
  dice el plan, la documentación ha cambiado), se decide pensando en el
  porqué del plan, no siguiendo la letra.
- Leer los ficheros y enlaces que cita el **Contexto** y comprobar que
  siguen como dice el plan. Si algo ha cambiado tanto que el plan ya no vale,
  decirlo y preguntar antes de seguir.
- **Checks ya empezados**: si el plan o sus partes tienen tareas en ✅ (o
  `x`), el plan se empezó a aplicar antes. Lo que está en ✅
  **no se vuelve a hacer**: se sigue por la primera tarea pendiente.
- **Dudas pendientes**: si el plan tiene alguna sin resolver, preguntarla antes
  de empezar (con `AskUserQuestion` si las respuestas son cerradas). No se
  resuelve suponiendo.

## 3. Aplicarlo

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
  salvo para marcar sus checks (ver «Tareas con check»).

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
| `- [❌]` | Ha fallado. |

Las tareas se hacen en el orden en que aparecen (primero las del plan y luego
las de cada parte, de `001` en adelante), sin tocar las que están en ✅:

- **Cada tarea, siempre en un subagente** (`general-purpose`), una detrás de
  otra. Un subagente no ve esta conversación: su prompt lleva el título de la tarea
  y toda su explicación (las líneas sangradas de debajo) y los anexos que enlace, la ruta del
  plan y la lista de la cadena (`planes.py cadena <plan>`) para que lea la
  intención, las decisiones, lo descartado y lo fuera de alcance, las
  instrucciones del proyecto que le afecten, lo que hicieron las tareas
  anteriores si le hace falta, y que:
  - Haga solo esa tarea.
  - No toque los planes ni sus partes, ni marque checks, ni haga commits.
  - Devuelva si la ha terminado o no, qué ha hecho y, si no ha podido, por qué.
- **Al volver**, comprobar que la tarea está hecha (lo que dice que ha
  cambiado y, si la tarea dice cómo saberlo, eso). Si lo está, **su check pasa
  a `- [✅]`** en el plan o en su parte, antes de pasar a la siguiente.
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

### Fases

Si los checks están en las partes del plan (`tareas-001.md`, `tareas-002.md`...),
cada parte es una **fase**. Se aplican todas en la misma ejecución, en el orden
de su número y sin preguntar entre una y otra, haciendo las tareas de cada una
como dice «Tareas con check».

Una tarea en ❌ para todo: ni el resto de la fase ni las fases siguientes (salvo
cerrar la sesión). Las fases comparten la sesión que se abrió en el paso 2: no
se abre una por fase, y la sesión solo se cierra con `--aplicado` al acabar la
última.

## 4. La wiki

Si el proyecto tiene `<wiki>/`, se actualiza al final del plan, o de cada fase,
como una tarea más: es su último check. Si el plan o una fase no lo trae (no
tiene checks o es anterior), actualízala igual al acabar, con el skill
`k-wiki`.

## 5. Al terminar

**Si todo ha acabado bien** (todas las tareas en ✅ y la wiki actualizada, o el
plan sin checks aplicado), antes del resumen cerrar la sesión y dejar el plan
como aplicado: `planes.py sesion-fin <plan> --aplicado`. Si no ha acabado bien
(se ha parado por un ❌ o por otra cosa), la sesión ya se cerró al parar, sin
`--aplicado`, y el plan no se marca como aplicado.

Resumen breve:

- Qué se ha hecho, paso por paso del plan, y lo que se haya cambiado.
- Cuánto ha durado esta sesión y cuánto en total (la `duracion` del
  `X.aplicado.json`), si el plan ha quedado aplicado.
- Qué páginas de la documentación se han actualizado y qué ADR son nuevos o se
  han reescrito.
- Lo que no se ha podido hacer o se ha hecho distinto del plan, y por qué. Si
  el plan tiene checks, cuántas tareas han acabado en ✅ y cuáles quedan
  pendientes; con fases, cuáles han quedado terminadas.
- Lo que se haya visto fuera de alcance que convendría hacer otro día.
- Si se han cambiado muchas cosas, sugerir commit. El `X.aplicado.json` (o el
  temporal, si el plan no ha acabado) forma parte del cambio y se commitea con
  lo demás.
