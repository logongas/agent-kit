---
description: Los cuatro skills do-git-* dejan de pararse ante un conflicto - lanzan un subagente (prompt en agentes/resolver-conflictos.md de cada skill) que lo resuelve buscando la intención de cada lado y comprueba el proyecto, enseñan una tabla y, según diga el usuario, continúan todo lo pendiente, abortan deshaciendo lo del skill o piden otra resolución.
---

# Resolver conflictos con un subagente en los skills do-git-*

Que `do-git-update`, `do-git-commit`, `do-git-issue-close` y `do-git-issue-create` resuelvan los
conflictos de merge, rebase y `stash pop` con un subagente, en vez de pararse y dejarlo al usuario.

## Intención

Ahora los cuatro skills, ante un conflicto, **se paran y avisan** con los ficheros en conflicto, y
`funcionamiento.md` lo fija como regla («Los skills no resuelven conflictos»). El usuario tiene que
resolverlo a mano, terminar el merge o rebase y acordarse de lo que le faltaba al skill (el push,
cerrar issues, borrar el worktree, el `stash pop`...), que en `do-git-issue-close` es delicado
porque el skill no se puede volver a lanzar.

Se quiere que sea sencillo: el skill sigue en ejecución, lanza un subagente que resuelve los
conflictos como el skill `resolving-merge-conflicts` de Matt Pocock (entender **por qué** se hizo
cada lado antes de tocar nada, conservar las dos intenciones, no inventar, comprobar el proyecto) y
luego el usuario revisa cómo ha quedado y decide **continuar** (el skill termina todo lo que le
faltaba), **abortar** (el skill deja todo como estaba antes de lanzarlo, salvo lo ya subido) o
**cambiar algo**. Como el agente principal sigue en ejecución, sabe qué operación estaba a medias,
qué ha hecho ya y qué le falta: no hace falta guardar estado en ningún fichero.

## Contexto

- **El skill de Matt** (`skills/engineering/resolving-merge-conflicts/SKILL.md` de
  https://github.com/mattpocock/skills, última versión en el commit `3216582`, de 2026-08-19;
  documentación en https://www.aihero.dev/skills-resolving-merge-conflicts). Cinco pasos:
  1. Ver el estado del merge o rebase, la historia y los ficheros en conflicto.
  2. Buscar las **fuentes primarias** de cada conflicto: mensajes de commit, PR, issues. Entender
     por qué se hizo cada cambio.
  3. Resolver cada trozo: conservar las dos intenciones donde se pueda; si son incompatibles,
     elegir la que encaja con el objetivo del merge y decir qué se pierde. No inventar
     comportamiento nuevo. Nunca `--abort`.
  4. Descubrir las comprobaciones automáticas del proyecto (tipos, tests, formato) y lanzarlas;
     arreglar lo que haya roto el merge.
  5. Terminar el merge o rebase (todos los commits del rebase).

  Se ve que funciona si cita commits e issues (no solo trozos del diff), cada trozo conserva los
  dos lados o dice qué se ha quitado y por qué, no aparece nada que no estuviera en ninguna rama y
  las comprobaciones pasan antes del commit.
- **Por qué lo quitó Matt** (v1.3.0, commit `daa01d8`, 2026-09-24): «No longer needed»; los
  modelos ya resuelven bien los conflictos. Lo que aportaba eran justo los dos pasos que el agente
  se salta si no se le piden: leer las fuentes primarias y lanzar las comprobaciones. Eso es lo que
  se copia.
- **Cómo lo hace Matt ahora** (`skills/engineering/implement-spec/SKILL.md`): sin skill. Cada
  subagente implementador fusiona la punta de la rama de integración en su rama antes de acabar,
  para que el conflicto lo resuelva quien conoce la intención del cambio, y un subagente «merger»
  lo lleva a la rama de integración. De ahí sale la idea de un subagente lanzado desde el skill.
- **Dónde paran ahora los skills** (todos en `skills/global/`):
  - `do-git-update/SKILL.md`, «Fase 2 — Traer lo último», sección «Conflictos»: merge (rama de
    issue) y rebase (`<ramaPrincipalDesarrollo>`).
  - `do-git-commit/SKILL.md`, «Fase 4 — Push»: rebase sobre `origin/<rama>` cuando falla el push.
  - `do-git-issue-close/SKILL.md`: «Fase 3» (merge de `<ramaPrincipalDesarrollo>` en el worktree),
    «Fase 5» (rebase tras el squash, cuando falla el push) y «Cambios sin commitear de la carpeta
    principal» (`stash pop`).
  - `do-git-issue-create/SKILL.md`: `stash pop` (su sección de cambios sin commitear).
  - `funcionamiento.md`: el mismo fichero en los cuatro (mismo md5); en «Reglas comunes», «Ante un
    problema, se para y se avisa. Los skills no resuelven conflictos, no fuerzan nada, no abortan
    merges ni rebases...».
- La wiki (`agents_wiki/`) no documenta los skills `do-git-*`.

## Cuerpo

### El subagente: `agentes/resolver-conflictos.md`

Un fichero con el prompt del subagente, **idéntico** en `skills/global/<skill>/agentes/` de los
cuatro skills (como `funcionamiento.md`). En español y **sin cabecera YAML**: el agente principal
lo lee y lo pasa entero como prompt, nadie más lo lee. Dice:

- **Qué recibe** (lo añade el agente principal al final del prompt): la carpeta donde está la
  operación (ruta absoluta), la operación (`merge`, `rebase` o `stash pop`), qué se está juntando
  (ramas, commits, el stash), el número del issue si lo hay y, si viene de «Cambiar algo», lo que
  ha pedido el usuario y la tabla anterior.
- **Qué puede tocar**: solo edita los ficheros en conflicto (y lo que haga falta para que pasen las
  comprobaciones sin inventar nada). **No toca el estado de git**: ni `git add`, ni `--continue`,
  ni commit, ni `--abort`, ni `stash`, ni `reset`, ni `checkout` de ramas. Todas las órdenes con
  `git -C <carpeta>`.
- **Pasos** (los de Matt adaptados):
  1. Ver el estado: la operación, los ficheros en conflicto
     (`git diff --name-only --diff-filter=U`) y la historia de cada lado.
  2. Buscar las fuentes primarias de cada trozo, para saber qué pretendía cada lado:
     - los commits de cada lado que tocan esas líneas (mensajes y cambios);
     - los issues: el `#nnn` de los mensajes `<tipo>(#nnn):...` o el número de la rama
       `issue_nnn_...`, con `gh issue view` o `glab issue view` (según la plataforma, como dice
       `funcionamiento.md`), con su descripción **Problema/Solución**;
     - los planes cuyo nombre lleva el número del issue (`<planes>/AAAAMMDD-HHMMSS-nnn-slug/`,
       carpeta `planes` de `agents.config.json`, por defecto `agents_plans`);
     - las páginas y ADR de la wiki (skill `k-wiki`) que tocan lo que está en conflicto.
  3. Resolver cada trozo: conservar las dos intenciones donde se pueda; si son incompatibles,
     elegir la que encaja con el objetivo de la operación y decir qué se pierde. No inventar nada
     que no esté en ninguno de los dos lados. Sin `--ours`/`--theirs` ni borrar un bloque entero
     para quitar las marcas.
  4. Comprobar: las órdenes de compilar y probar salen de la wiki (`k-wiki`) o, si no las dice, de
     `package.json`, `pom.xml`, etc. Si fallan por la resolución, se arregla. Si no se puede
     arreglar sin inventar algo, se deja y se dice.
  5. Comprobar que no queda ninguna marca de conflicto (`<<<<<<<`, `=======`, `>>>>>>>`).
- **Qué devuelve**: una fila por trozo resuelto, con fichero (y líneas), qué quería cada lado (con
  su fuente: commit, issue, plan, wiki), cómo se ha resuelto y qué se pierde («nada» si se
  conservan los dos lados). Además, el resultado de las comprobaciones (órdenes lanzadas y si
  pasan) y, si algo no se ha podido resolver o arreglar, qué y por qué.

### En cada skill: la sección «Conflictos»

Donde ahora pone «se para y se avisa» por un conflicto, cada `SKILL.md` remite a una sección
«Conflictos» propia que dice:

1. **Lanzar el subagente**: leer `agentes/resolver-conflictos.md` (de la carpeta del skill) y
   lanzar un subagente con ese texto más los datos de la operación (ver «Qué recibe»). Modelo:
   **Opus si está disponible** (en Claude Code, `model: "opus"` en la herramienta `Agent`); si no
   (por ejemplo en OpenCode), el que haya.
2. **Enseñar la tabla** que devuelve, con el resultado de las comprobaciones y lo que no se haya
   podido resolver, diciendo qué operación está a medias y qué hará cada opción.
3. **Preguntar** (con `AskUserQuestion` o lo que haya): **Continuar**, **Abortar** o **Cambiar
   algo**. Mientras, el usuario puede mirar los ficheros resueltos en su editor.
   - **Cambiar algo**: se lanza un subagente **nuevo** con lo que ha pedido el usuario y la tabla
     anterior, y se vuelve al paso 2.
   - **Continuar**: el agente principal hace `git add` de los ficheros resueltos y termina la
     operación (ver la tabla de abajo). En un **rebase**, si el siguiente commit vuelve a dar
     conflictos, se vuelve al paso 1 (tabla y OK en cada parada). Después, el skill sigue con todo
     lo que le faltaba.
   - **Abortar**: `git merge --abort` o `git rebase --abort` y se deshace lo del skill (ver la
     tabla de abajo). Se resume cómo queda todo.

Qué hace cada skill en cada sitio:

| Skill y sitio | Continuar | Abortar |
|---|---|---|
| `do-git-update`, merge (rama de issue) | `git merge --continue` (o `git commit --no-edit`) y Fase 3 (push) | `git merge --abort`. Nada más |
| `do-git-update`, rebase (`<ramaPrincipalDesarrollo>`) | `git rebase --continue` hasta acabar y Fase 3 (push) | `git rebase --abort`. Nada más |
| `do-git-commit`, rebase tras fallar el push | `git rebase --continue` hasta acabar, `git push` y, en el modo `simple`, Fase 5 (cerrar los issues) | `git rebase --abort`; `git reset --mixed <HEAD de antes de la Fase 3>` (los cambios vuelven a quedar sin commitear); en el modo `simple`, **borrar** los issues creados en la Fase 3 (`gh issue delete <nnn> --yes` / `glab issue delete <nnn>`) y, si no deja (permisos), cerrarlos como no hechos (`gh issue close <nnn> --reason "not planned"` / `glab issue close <nnn>`) avisando de que no se han podido borrar |
| `do-git-issue-close`, Fase 3 (merge en el worktree) | `git -C <worktree> commit --no-edit` y Fase 4 en adelante | `git -C <worktree> merge --abort` y el `stash pop` de la carpeta principal si se guardó algo. El issue, el worktree y la rama quedan como estaban |
| `do-git-issue-close`, Fase 5 (rebase tras el squash) | `git rebase --continue` hasta acabar, `git push origin <ramaPrincipalDesarrollo>`, Fases 6 y 7 y el `stash pop` | `git rebase --abort`; `git reset --hard <HEAD de antes del squash>` (la carpeta principal está limpia por el stash); el `stash pop`. El issue sigue abierto y el worktree y la rama siguen ahí: se puede volver a lanzar el skill |
| `stash pop` (`do-git-issue-create` y `do-git-issue-close`) | `git reset -q` (sacar del stage lo que deja el pop) y `git stash drop` | Los ficheros vuelven a como estaban antes del pop (`git reset --hard HEAD` y borrar los ficheros sin seguimiento que trajo el stash, que se ven con `git show --name-only --format= stash@{0}^3`; antes del pop el árbol estaba limpio) y el stash **se queda** en `git stash list`. Lo que el skill ya había hecho no se deshace |

Para poder deshacer, el skill **apunta** lo que necesita en el momento: `do-git-commit`, el `HEAD`
antes de la Fase 3 y los números de los issues que crea; `do-git-issue-close`, el `HEAD` antes del
squash y si hizo stash.

Lo de «Nunca `--force`» sigue igual: ninguna de estas órdenes fuerza un push.

### Tareas

- [✅] Escribir `skills/global/do-git-update/agentes/resolver-conflictos.md` con el prompt del
  subagente, como dice «El subagente: `agentes/resolver-conflictos.md`» (en español, sin cabecera
  YAML). Hecho cuando cubre qué recibe, qué puede tocar, los cinco pasos y qué devuelve.
- [✅] Copiar ese fichero, idéntico, a `skills/global/do-git-commit/agentes/`,
  `skills/global/do-git-issue-close/agentes/` y `skills/global/do-git-issue-create/agentes/`.
  Hecho cuando `md5sum skills/global/do-git-*/agentes/resolver-conflictos.md` da el mismo valor en
  los cuatro.
- [✅] `do-git-update/SKILL.md`: sustituir la sección «Conflictos» de la Fase 2 por la sección
  «Conflictos» de este plan (lanzar el subagente, tabla, Continuar/Abortar/Cambiar algo) con sus
  filas de la tabla (merge y rebase); en «Al terminar», decir también si hubo conflictos y cómo se
  resolvieron.
- [✅] `do-git-commit/SKILL.md`: apuntar el `HEAD` antes de la Fase 3 y los issues creados;
  cambiar el «se para y se avisa» de los conflictos de la Fase 4 por la sección «Conflictos» con
  su fila (incluido borrar los issues o, sin permiso, cerrarlos como no hechos al abortar).
- [✅] `do-git-issue-close/SKILL.md`: apuntar el `HEAD` antes del squash; cambiar el «se para y se
  avisa» de la Fase 3, la Fase 5 y el `stash pop` por la sección «Conflictos» con sus filas. En la
  Fase 3 desaparece lo de «el usuario commitea el merge y vuelve a lanzar el skill», y en la Fase 5
  lo de «el skill no se vuelve a lanzar... el usuario resuelve».
- [✅] `do-git-issue-create/SKILL.md`: cambiar el «se para y se avisa» del `stash pop` por la
  sección «Conflictos» con la fila del `stash pop`.
- [✅] Añadir a la `description` del frontmatter de los cuatro `SKILL.md` una frase corta: si hay
  conflictos, los resuelve con un subagente, enseña cómo y pregunta si se continúa o se aborta.
- [✅] Actualizar `funcionamiento.md` en `do-git-update` y copiarlo idéntico a los otros tres:
  en «Reglas comunes», la regla «Ante un problema, se para y se avisa» deja de decir que los
  skills no resuelven conflictos ni abortan merges ni rebases, y se añade una regla «Conflictos»
  (subagente de `agentes/resolver-conflictos.md`, tabla, Continuar/Abortar/Cambiar algo, abortar
  deshace lo del skill salvo lo ya subido, nunca se fuerza). En el «Modo completo», paso 4, decir
  que los conflictos del merge en el worktree los resuelve el subagente.
- [✅] Comprobar: `md5sum skills/global/do-git-*/funcionamiento.md` y
  `md5sum skills/global/do-git-*/agentes/resolver-conflictos.md` dan un solo valor cada uno;
  `grep -rn "no resuelven conflictos\|se para y se avisa" skills/global/do-git-*/` no deja ningún
  «se para y se avisa» que hable de conflictos; los enlaces a `agentes/resolver-conflictos.md` y a
  `funcionamiento.md` existen; y cada sitio de conflicto de la lista de «Contexto» tiene su fila en
  la sección «Conflictos» de su skill.

## Decisiones

- **No hay skill `do-git-resolve-conflicts`**: es un subagente que lanza cada skill, porque el
  agente principal sigue en ejecución y sabe qué operación estaba a medias, qué ha hecho y qué le
  falta.
- **El prompt va copiado en cada skill** (`<skill>/agentes/resolver-conflictos.md`), idéntico, como
  `funcionamiento.md`: cada skill se basta solo.
- **Sin cabecera YAML** en el prompt: se pasa entero al subagente y nadie más lo lee.
- **Modelo**: Opus si está disponible (Claude Code) y, si no, el que haya (OpenCode).
- **Se copia de Matt** la búsqueda de fuentes primarias (commits, issues de gh/glab, planes con el
  número del issue, wiki y ADR), conservar las dos intenciones, no inventar y lanzar las
  comprobaciones (según la wiki).
- **El usuario decide**: tabla con cómo se ha resuelto cada trozo y pregunta Continuar / Abortar /
  Cambiar algo. En un rebase, en cada parada.
- **Solo el agente principal toca git**: el subagente solo edita ficheros.
- **Continuar** termina la operación y todo lo que le faltaba al skill.
- **Abortar** aborta y deshace lo que hizo el skill (tabla de arriba), salvo lo ya subido a
  `origin`; en el `stash pop`, solo el pop.
- **Issues de `do-git-commit` al abortar**: se borran; si no hay permiso, se cierran como no
  hechos.
- **«Cambiar algo»** lo hace un subagente nuevo.
- **Si las comprobaciones fallan** y no se pueden arreglar sin inventar, se dice en la tabla y
  decide el usuario.
- **Los conflictos del `stash pop` también** los resuelve el subagente.
- **Las descripciones** de los cuatro skills dicen que resuelven los conflictos.

Ninguna es candidata a ADR: la wiki no documenta los skills `do-git-*`; las reglas quedan en su
`funcionamiento.md`.

## Documentación

Nada en la wiki (`agents_wiki/` no documenta los skills `do-git-*`). La documentación de los
skills (`funcionamiento.md`) se actualiza en las tareas.

## Dudas pendientes

Nada.

## Descartado

- **Un skill `do-git-resolve-conflicts`** (como el de Matt): el skill que llama tendría que
  guardar en un fichero qué estaba a medias y qué le faltaba; con un subagente, el agente principal
  ya lo sabe.
- **Un fichero de estado** en `.git/` para continuar o abortar en otra sesión: innecesario sin
  skill aparte.
- **Un agente global** en `agents/global/`: los skills dependerían de él; se prefiere la copia en
  cada skill.
- **Cabecera YAML en el prompt**: no tiene ninguna utilidad, nadie la lee.
- **Seguir parándose y avisar**: es lo que hay ahora y lo que se quiere quitar.
- **«Nunca `--abort`» de Matt**: el usuario quiere poder abortar después de ver la resolución.
- **Resolver todo un rebase seguido y enseñar una tabla al final**: los commits ya estarían
  aplicados; se pide el OK en cada parada.
- **Que el subagente haga `git add`**: el estado de git lo toca solo el agente principal, al
  continuar.
- **Cerrar o dejar abiertos los issues al abortar** en `do-git-commit`: se borran (cerrar es solo
  el plan B sin permisos).
- **Deshacer todo lo del skill al abortar un `stash pop`**: sería borrar el issue, la rama y el
  worktree o reescribir develop en `origin`.
- **Que «Cambiar algo» lo haga el agente principal**: se usa un subagente nuevo para mantener
  limpio su contexto.

## Fuera de alcance

Nada.
