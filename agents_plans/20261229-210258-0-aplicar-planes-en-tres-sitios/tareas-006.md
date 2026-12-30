---
description: Fase 6 - agent-cloud trabaja en el issue y la rama del trabajo, repara los tests, guarda el resultado en el .aplicado.json, nunca cierra el issue y se lanza desde /do-plan-aplicar.
---

# Fase 6 · Aplicar en la nube

Al acabar, `/do-plan-aplicar` puede aplicar un plan en GitHub Actions con el mismo
final que en los otros sitios.

Los scripts están en `agent-cloud/lib/`, los workflows compartidos en
`.github/workflows/agent-cloud.yml` (comprueba quién lo pide) y
`agent-cloud-ejecutar.yml` (el trabajo), y los tests en `agent-cloud/tests/`. En toda
la fase: el formato de petición actual y los ficheros ya copiados en los proyectos
siguen valiendo, el agente nunca recibe el token de GitHub y ningún job con permiso
de escritura ejecuta código de la rama.

- [✅] Lanzar desde el issue y la rama del trabajo
  En `agent-cloud/agent-cloud.sh` y `lib/orden.sh`:
  - **Todo commiteado y subido**: con cambios sin commitear, la orden para y lo dice
    (hoy solo avisa). Los commits sin subir ya la paran.
  - **En la rama de un issue** (`issue_<nnn>_...`): usa ese issue. Pone la petición
    al final de su cuerpo, entre dos comentarios HTML que la marcan; si ya había una,
    la reemplaza, y el resto del cuerpo no cambia. Después pone la etiqueta
    `agent-cloud`; si ya la tenía, la quita antes, porque solo ponerla arranca el
    trabajo. Si el issue está cerrado o no existe, para.
  - **En la rama principal** (`ramaPrincipalDesarrollo` de `agents.config.json`): crea
    el issue sin la etiqueta, crea en origin la rama `issue_<nnn>_<slug>` desde la
    principal, sin worktree ni cambiar de rama, pone la petición y, al final, la
    etiqueta. Si algo falla a medias, dice qué ha quedado creado. Desaparece la
    confirmación de `ac_confirmar_rama`.
  - **En otra rama**: para, y dice que se lance desde la principal o desde la de un
    issue.
  El slug sigue las reglas de `skills/global/do-git-issue-create/SKILL.md` y solo
  lleva `[a-z0-9_]`, que es lo que acepta `git-manager.sh`.
  `lib/leer-peticion.sh` se queda con el primer `### Rama` y toma como prompt todo lo
  que sigue a `### Prompt`: con las marcas, tiene que leer solo lo de dentro, aunque
  el cuerpo del issue tenga títulos iguales; sin marcas, como hasta ahora.
  Tests en `test_orden.py` y `test_peticion.py`, incluidos relanzar sobre el mismo
  issue y un cuerpo con su propio `### Rama`.
- [✅] Crear la rama cuando se lanza desde la web
  - En `agent-cloud/plantilla/.github/ISSUE_TEMPLATE/agent-cloud.yml`, la rama deja
    de ser obligatoria y su texto dice qué pasa si se deja vacía.
  - En `leer-peticion.sh` y `agent-cloud.yml`, si la rama está vacía o es la
    principal, se crea en origin la rama `issue_<nnn>_<slug>` de ese issue, con el
    slug sacado de su título, y se trabaja en ella. Si ya hay una rama
    `issue_<nnn>_*` en origin, se usa esa. Con otra rama, se trabaja en esa, como
    ahora.
  - La principal se lee del `agents.config.json` de la rama por defecto; si no está,
    es la rama por defecto.
  - La rama se crea después de comprobar los permisos de quien lo pide y antes de la
    cola por rama. El job que la crea necesita `contents: write`: comprobar que el
    workflow copiado en los proyectos ya lo concede.
  Una petición antigua que diga la principal también crea su rama: a la principal no
  se sube nada. Compartir con `orden.sh` el código que hace el slug. Tests en
  `test_peticion.py`.
- [✅] Reparar los tests en el mismo job
  En el job `trabajar` de `agent-cloud-ejecutar.yml`, después del agente que aplica:
  - Si el prompt aplicaba un plan y este ha quedado aplicado, lanzar
    `ejecutar-agente.sh` otra vez con `/do-test-reparar <plan>`, el mismo agente y
    modelo, y otros ficheros de resultado y de errores. Sin plan no se repara. La
    ruta del plan ya la busca `progreso.py`, que la da como salida del paso, junto
    con si se ha pedido una fase.
  - **Límite común de 5 h 30 min** desde que empieza el job: cada agente se lanza con
    `timeout` y el tiempo que quede, y si ya no queda, la reparación no se lanza. Al
    cortarse, el workflow sigue: guarda los cambios, crea el bundle y los sube. El
    comentario de progreso dice que se ha cortado. Cortar tiene que parar también los
    procesos hijos del agente.
  - `ejecutar-agente.sh` da al agente `AGENT_KIT_SITIO=cloud` y `AGENT_KIT_SHA_BASE`
    con el commit de partida. Sus instrucciones fijas dejan de decir lo que el skill
    ya sabe por esa variable.
  - `extraer-gasto.sh` y `resultado-agente.sh` se lanzan para los dos resultados, con
    nombres de fichero distintos. Si la reparación falla, los cambios se suben igual.
  - `progreso.py`: estado nuevo «reparando los tests».
  Tests en `test_agente.py`, `test_gasto.py` y `test_progreso.py`, con el límite
  agotado en cada uno de los dos agentes.
- [✅] Guardar el resultado en el JSON y no cerrar el issue
  En `agent-cloud-ejecutar.yml` y los scripts:
  - **Comprobar solo si hace falta**: el job `subir` calcula, con las mismas reglas de
    `planes.py solo-md`, si el trabajo del agente solo cambia `.md`, y entonces
    `comprobar` no se lanza. Con rebase, solo cuentan los commits del agente. Aplicar
    en `comprobar` lo que se haya resuelto en las dudas pendientes de `tareas.md`
    sobre `test-offline-slow`.
  - **Commit del JSON**: si se ha aplicado un plan, el job `resultado` baja la rama,
    pone con `planes.py sesion-datos` (el del kit, nunca el de la rama) el gasto de
    las sesiones `aplicar` y `reparar` y, en esta última, los tests según
    `comprobar`: `pasan`, `fallan`, `no hacen falta` o, sin `justfile`,
    `sin comprobar`. Lo commitea y lo sube, volviendo a intentarlo si la rama ha
    avanzado. Se hace también si `comprobar` falla o el plan se ha parado (entonces,
    en el temporal). Un gasto que no se conoce queda a `null`. Hace falta
    `contents: write` en ese job; comprobar que el workflow de los proyectos lo
    concede.
    El JSON viene de la rama: comprobar que la ruta es un fichero normal de dentro de
    la carpeta de planes, no un enlace.
  - **Comentario de progreso**: al terminar añade el resultado de cada comprobación y
    los enlaces al commit, a la ejecución, al artefacto e2e y a la web de los tests.
    El gasto no.
  - **Nunca se cierra el issue**: borrar `cerrar-issue.sh`, `comentario-gasto.sh`,
    `test_cierre.py`, los tests del comentario de `test_gasto.py` y las salidas de
    los jobs que queden sin uso.
  Tests de lo nuevo, con repositorios de git temporales.
- [✅] Ofrecer cloud y cerrar sin worktree
  - En `skills/global/do-plan-aplicar/SKILL.md`, cloud pasa a ser una opción. No se
    puede usar, y se dice por qué, si el proyecto es de GitLab, si falta la orden
    `agent-cloud.sh`, si no tiene `.github/workflows/agent-cloud.yml` o si la rama no
    es la principal ni la de un issue. Antes de lanzar, si lo único pendiente de
    commitear es la carpeta del plan, preguntar si se commitea y se sube, enseñando
    qué ficheros y a qué rama; con un «no» o con más cambios pendientes, parar y
    decirlo. Se lanza `agent-cloud.sh` con el prompt `/do-plan-aplicar <plan o fase>`
    y el modelo, y la sesión termina dando la URL del issue. No se ofrece
    agent-progress: el progreso está en el issue.
  - En `skills/global/do-git-issue-close/SKILL.md`, si el issue no tiene worktree pero
    en origin hay una rama `issue_<nnn>_*`, crearlo con
    `git-manager.sh start <nnn> <slug exacto de la rama>` y seguir. Si hay varias
    ramas, preguntar cuál. Sin número de issue, ofrecer también las ramas de issue de
    origin que no tienen worktree.
- [✅] Comprobar en local que la fase funciona
  `just build`, `just test-offline-fast` y `just test-offline-slow` salen con 0, y
  `actionlint` no da errores en los workflows, incluido el de la plantilla (si no está
  instalado, `agents_wiki/agent-cloud/pruebas.md` dice cómo bajarlo). Pasar por
  `leer-peticion.sh` un issue con el formato antiguo y otro con el nuevo.
  `grep -rn "cerrar-issue\|comentario-gasto"` solo da resultados en `agents_plans/` y
  `agents_wiki/`.
- [✅] Probar cloud de verdad en logongas/prueba-bucle-ralph
  El usuario ha autorizado, solo para esta tarea, subir una rama desechable de
  agent-kit y usar ese repositorio (cambiar su workflow, crear issues, ramas y
  ejecuciones). Gasta de la suscripción: planes pequeños.
  1. Mirar, sin cambiar nada, que el repositorio tiene agent-cloud instalado, su
     secreto de Claude (`gh secret list`) y un `justfile`. Si falta el secreto, la
     tarea falla y se dice: lo tiene que poner la persona.
  2. Crear un worktree temporal de agent-kit con una rama desechable, llevar allí los
     cambios sin commitear de la carpeta principal, incluidos los ficheros nuevos,
     commitear y subir esa rama. Ni `master` ni la carpeta principal se tocan.
  3. En un clon temporal del repositorio de prueba, apuntar el workflow a esa rama
     (`uses: ...@<rama>` y `ref-kit`, como dice `agents_wiki/agent-cloud/pruebas.md`),
     anotando cómo estaba, y subirlo a su rama por defecto.
  4. Probar: un plan desde la principal (crea issue y rama), otro desde esa rama de
     issue (usa el mismo issue), un plan que solo toca `.md` (no se comprueba), uno
     que rompe un test que hay que reparar y un issue desde la web sin rama (creado
     con `gh` con el formato del formulario).
  5. En cada uno comprobar que los commits están en la rama del issue y nada en la
     principal, que el `.aplicado.json` lleva las dos sesiones con su coste y sus
     tests, que el comentario de progreso tiene los enlaces y que el issue sigue
     abierto. Cerrar uno con los pasos de `/do-git-issue-close`, sin worktree previo.
  6. Dejarlo todo como estaba, también si algo falla: el workflow del repositorio de
     prueba, sus issues de prueba cerrados y sus ramas borradas, y la rama y el
     worktree de agent-kit borrados. Borrar solo lo creado en esta tarea.
  Un fallo del código nuevo se arregla en la carpeta principal, se vuelve a subir a
  la rama desechable y se repite el caso. El límite de 5 h 30 min no se prueba aquí:
  está en los tests.
- [✅] Actualizar la wiki de agent-cloud
  Con el skill `k-wiki`:
  - `agents_wiki/agent-cloud/arquitectura.md`: los jobs, la petición, la rama, el
    límite de tiempo, la reparación, el JSON y el comentario de progreso.
  - `agents_wiki/agent-cloud/instalacion.md`: qué tiene que copiar a mano un proyecto
    ya instalado para tener la rama opcional en su formulario.
  - `agents_wiki/agent-cloud/pruebas.md`: los ficheros de tests que quedan y lo
    comprobado de verdad en la tarea anterior.
  - `agents_wiki/agent-cloud/ADR.md`: reescribir el ADR-03 (se entra con el issue del
    trabajo, con la petición en su cuerpo y la etiqueta), revisar el 05, el 07 y el
    08, y añadir «Cloud nunca cierra el issue ni sube nada a la rama principal»,
    «Aplicar y reparar comparten un límite de 5 h 30 min» y «El resultado lo
    commitea el último job, sin ejecutar código de la rama».
  - `agents_wiki/planes/TEMA.md`: cloud en la tabla de sitios, ya disponible.
  Actualizar `docs/AGENT-CLOUD.md`, `agent-cloud/README.md`, las descripciones de
  `agents_wiki/index.md` y, en `README.md`, el flujo de trabajo con los tres sitios.
  Avisar en el resumen final de que, al subir esto a `master`, llega a todos los
  proyectos que usan agent-cloud.
