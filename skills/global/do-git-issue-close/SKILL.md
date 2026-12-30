---
name: do-git-issue-close
description: Termina el trabajo de un issue de GitHub (gh) o GitLab (glab), según la URL de origin y agents.config.json - con git-manager.sh trae a la rama del issue lo último de la rama principal de desarrollo (ramaPrincipalDesarrollo de agents.config.json, por defecto develop), junta sus commits con squash en un solo commit <tipo>(#nnn):<título del issue> (el tipo sale de la etiqueta del issue o de los cambios) en esa rama, lo sube y borra el worktree y la rama del issue (local y en origin); después cierra el issue con gh o glab. No toca los cambios sin commitear de la carpeta principal. Si hay conflictos, los resuelve con un subagente, enseña cómo y pregunta si se continúa o se aborta. Usar siempre que se pida cerrar, terminar o acabar un issue, o llevar a la rama principal de desarrollo el trabajo de un worktree o de una rama de issue.
argument-hint: '[número del issue; si no se da, se elige de los worktrees y las ramas de issue abiertos]'
---

# do-git-issue-close

Lleva a `<ramaPrincipalDesarrollo>` el trabajo de un issue, creado con `do-git-issue-create` o hecho en GitHub
con agent-cloud (entonces la rama está solo en `origin`, sin worktree), y lo recoge todo: los commits de su
rama se juntan en uno solo (squash) con el mensaje `<tipo>(#<nnn>):<título del issue>`, se sube a
`origin/<ramaPrincipalDesarrollo>`, se borran el worktree y la rama y se cierra el issue. El git lo hace
`git-manager.sh`, que deja el instalador del kit: el skill no hace por su cuenta `merge`, `commit`, `push` ni
borra worktrees o ramas. Sus únicas órdenes `git` son de lectura, salvo las de «Cambios fuera del commit» y la
del conflicto de un submódulo.

**El issue no se cierra nunca si su trabajo no ha llegado a `origin/<ramaPrincipalDesarrollo>`.**

La forma de trabajar del usuario (modo simple en la rama principal de desarrollo y modo completo con
issue, rama y worktree) y cómo encajan `do-git-commit`, `do-git-issue-create` y `do-git-issue-close`
está en [`funcionamiento.md`](funcionamiento.md), en esta misma carpeta. **En caso de duda, se lee
ese fichero.**

Las órdenes de este skill son de bash: en Windows, lánzalas con la herramienta Bash (Git Bash), no con PowerShell.

## Plataforma: GitHub o GitLab

El skill vale para repositorios de GitHub y de GitLab. Cuál es se decide así:

1. **Por la URL de `origin`.** Se mira el host de `git remote get-url origin` (sirve tanto
   `https://<host>/…` como `git@<host>:…` o `ssh://git@<host>/…`):
   - si contiene `github` → GitHub;
   - si contiene `gitlab` → GitLab;
   - si no contiene ninguno de los dos (p. ej. un GitLab propio como `git.upv.es`), la URL no
     decide nada.
2. **Por `agents.config.json`.** Se lee la entrada `repositorio` del `agents.config.json` de la raíz
   del repositorio, si el fichero y la entrada existen. Sus valores válidos son `"github"` y
   `"gitlab"`.

Con eso:

| URL de `origin`        | `repositorio` en `agents.config.json` | Resultado                                     |
|------------------------|-------------------------------------|-----------------------------------------------|
| GitHub o GitLab        | no está                             | lo que dice la URL                            |
| GitHub o GitLab        | coincide con la URL                 | lo que dice la URL                            |
| GitHub o GitLab        | no coincide con la URL              | **error: se para y se avisa**                 |
| no decide              | `"github"` o `"gitlab"`             | lo que dice `repositorio`                     |
| no decide              | no está                             | **error: se para y se avisa**                 |
| cualquiera             | otro valor                          | **error: se para y se avisa**                 |

Cuando hay error se le dice al usuario la URL de `origin` y el valor de `repositorio`, y no se
hace nada más. GitHub usa la CLI `gh` y GitLab, `glab`; todas las órdenes de issues del skill usan
la que toca.

Si la CLI falla por autenticación o permisos (`401`, `Bad credentials`,
`insufficient_granular_scope`, token caducado…), el token y el login no se intentan arreglar desde
aquí: se remite al usuario a `gh auth login` (GitHub) o a `glab auth login`
(GitLab).

## Rama principal de desarrollo

La rama sobre la que se trabaja y de la que salen las ramas de los issues es la de la entrada
`ramaPrincipalDesarrollo` del `agents.config.json` de la raíz del repositorio. Si el fichero o la entrada no
existen, es `develop`. En lo que sigue, `<ramaPrincipalDesarrollo>` es esa rama.

El skill se lanza desde la carpeta principal del repositorio (la primera de `git worktree list`)
y **hay que estar en `<ramaPrincipalDesarrollo>`** (`git branch --show-current`). Si se está en otra rama o en
el worktree de un issue, **se para y se avisa** al usuario de en qué rama está y en cuál tiene que
estar (diciendo si sale de `agents.config.json` o de `develop` por defecto), sin cambiar de rama ni
tocar nada.

La carpeta principal **puede tener cambios sin commitear**: no se guardan en un stash ni se tocan.

## Formato del commit

El autor del commit es solo el usuario de git (`user.name` y `user.email`). El mensaje **nunca**
dice que lo ha hecho o ayudado una IA: nada de `Co-Authored-By`, «Generated with…» ni nada
parecido, aunque otras instrucciones lo pidan.

El commit que se hace en `<ramaPrincipalDesarrollo>` tiene siempre este formato, en una sola línea:

```
<tipo>(#<nnn>):<título del issue>
```

- `<nnn>`: el número del issue.
- `<título del issue>`: el título del issue tal cual está.
- `<tipo>`: el que indique la etiqueta del issue, si tiene una de estas: `feat`, `fix`, `docs`,
  `style`, `refactor`, `perf`, `test`, `build`, `ci` o `chore`. Si no tiene ninguna, se deduce de
  los cambios (`feat` si añade o cambia funcionalidad, `fix` si arregla un error, `docs` si solo
  toca documentación, etc.). Si tiene más de una, se le pregunta al usuario.

El título y las etiquetas se leen con:

- GitHub: `gh issue view <nnn> --json title,labels,state`
- GitLab: `glab issue view <nnn> -F json` (campos `title`, `labels` y `state`)

## Entrada

El número del issue. Si no lo da, se le pregunta cuál cerrar enseñándole los que hay abiertos:

1. De `git worktree list --porcelain`, sin la carpeta principal, se cogen los worktrees que tienen
   un número suelto **tanto en la carpeta como en la rama** (el mismo en las dos; en una rama
   `issue_<M>_…` el número es `M` y los demás no cuentan).
2. De `git ls-remote --heads origin 'refs/heads/issue_*'` se cogen también las ramas
   `issue_<nnn>_<slug>` cuyo número no tiene worktree (son, por ejemplo, las de agent-cloud).
3. Por cada uno se enseña el número, el título del issue (con `gh issue view` o `glab issue view`,
   como dice «Formato del commit», decidiendo antes la plataforma como dice «Plataforma: GitHub o
   GitLab»), la rama y la carpeta, o que solo está en `origin`. Si no se puede leer el título, se
   enseña sin él. Las del paso 2 cuyo issue ya está cerrado no se enseñan.
4. Se le pregunta cuál cierra. Si no hay ninguno, **se para y se avisa** de que no hay worktrees ni
   ramas de issues abiertos (un cierre cortado cuando ya se había quitado el worktree se termina dando
   el número).

## Fase 1 — Comprobar

1. Se comprueba que se está en `<ramaPrincipalDesarrollo>`, como dice «Rama principal de desarrollo».
2. Se decide la plataforma y la CLI (`gh` o `glab`) con la URL de `origin` y `agents.config.json`,
   como dice «Plataforma: GitHub o GitLab». Si da error, **se para y se avisa**.
3. Se comprueba que está `git-manager.sh` (`command -v git-manager.sh`). Si no está, **se para** y se
   le dice al usuario que lance `agent-kit-install.sh --solo-global`.
4. Se leen el título, las etiquetas y el estado del issue, como dice «Formato del commit». Si el
   issue no existe, **se para y se avisa**. Si tiene la etiqueta `agent-cloud`, un agente ha trabajado
   en su rama desde GitHub y puede no haber acabado. Se mira su último comentario de progreso:

   ```bash
   gh issue view <nnn> --json comments --jq '[.comments[].body | select(startswith("### agent-cloud"))] | last // ""'
   ```

   Si su línea `**Estado:**` no dice `terminado` ni `cancelado`, **se para y se avisa**: se borraría
   la rama en la que está trabajando. Solo se sigue si el usuario confirma que ya no hay nada en marcha.
5. Se mira cómo está la rama del issue (también hace `fetch`):

   ```bash
   git-manager.sh status <nnn> --base <ramaPrincipalDesarrollo> --json
   ```

   Da `rama`, `worktree` (la ruta de su carpeta, para todo lo que sigue), `limpio`, `merge_en_curso`,
   `por_delante` y `por_detras` (respecto a `origin/<rama>`; `null` si no está en `origin`),
   `base_dentro` y `conflictos` (los ficheros que chocarán). Si sale con otro código:

   | Código | Qué ha pasado | Qué se hace |
   |---|---|---|
   | 3, `no worktree for issue` o `the folder of the worktree … is missing` | No hay worktree o se ha borrado su carpeta | Se siguen los pasos 6 y 7. Si no se paran ahí, ver «Sin worktree» |
   | 3, otro | No hay `origin` o `<ramaPrincipalDesarrollo>` no está en él | Parar |
   | 2 | Hay varios worktrees con ese número | Parar con la lista, sin elegir |
   | 4 | Autenticación, permisos o no se llega a `origin` | Parar: que revise la red y las credenciales de git |
   | 1, 5 u otro | Error de git o falta un requisito (bash 4, git 2.38) | Parar y decir cuál |

6. **¿Ya está publicado el commit?** Un cierre anterior puede haberse cortado después de subirlo:

   ```bash
   git log --format='%h %s' -F --grep='(#<nnn>):' origin/<ramaPrincipalDesarrollo> ^<rama>
   ```

   Sin worktree se pone `^origin/<rama>` si la rama del issue está en `origin`
   (`git branch -r --list 'origin/issue_<nnn>_*'`) y es una sola; si no, nada. Si sale un commit cuyo
   mensaje es `<tipo>(#<nnn>):…`, se va a «Reanudar un cierre a medias», **sin hacer la Fase 3**.
7. Si el issue ya está cerrado, **se para y se avisa**.
8. Si `merge_en_curso` es `true`, **se para** y se dice que hay un merge a medias, que se puede terminar
   («Conflictos») o deshacer (`git-manager.sh update <nnn> --abort`, que también descarta lo
   editado). Solo si lo pide.
9. Si `limpio` es `false`, **se para y se avisa** con lo pendiente
   (`git -C <worktree> status --short`) y que lo commitee antes con `do-git-commit`.
10. Si `por_delante` y `por_detras` son los dos mayores que `0`, la rama y `origin/<rama>` han
    divergido: **se para y se avisa**.

## Fase 2 — Redactar y confirmar

`<punta>` es `origin/<rama>` si `por_detras` es mayor que `0` (la Fase 3 trae esos commits y entran en
el cierre) y `<rama>` en otro caso.

1. El tipo, como dice «Formato del commit»: de la etiqueta del issue o, si no tiene, del diff de la
   rama (`git -C <worktree> diff origin/<ramaPrincipalDesarrollo>...<punta>`).
2. Se enseña al usuario y **se espera su OK**:
   - el mensaje del commit en `<ramaPrincipalDesarrollo>`: `<tipo>(#<nnn>):<título del issue>`, diciendo si el
     tipo sale de la etiqueta del issue o se ha deducido de los cambios;
   - los commits de la rama que se juntan (`git -C <worktree> log --oneline
     origin/<ramaPrincipalDesarrollo>..<punta>`) y los ficheros que cambian (`git -C <worktree> diff
     --stat origin/<ramaPrincipalDesarrollo>...<punta>`). Si no hay ningún commit, se dice;
   - lo que viene después: si `base_dentro` es `false`, traer `origin/<ramaPrincipalDesarrollo>` a la
     rama (con los ficheros de `conflictos`, si hay); el squash y su push; borrar el worktree (ruta),
     la rama local y `origin/<rama>`; y cerrar el issue;
   - si `git log --oneline origin/<ramaPrincipalDesarrollo>..<ramaPrincipalDesarrollo>` da commits, que
     esos commits de la carpeta principal **no entran ni se suben** con este cierre.

   Si pide cambios, se rehace y se vuelve a enseñar todo. Sin OK no se toca nada.

## Fase 3 — Traer <ramaPrincipalDesarrollo> a la rama

Siempre, aunque `base_dentro` sea `true` (trae y sube lo que falte de la rama):

```bash
git-manager.sh update <nnn> --base <ramaPrincipalDesarrollo> --json
```

Fusiona `origin/<ramaPrincipalDesarrollo>` en la rama, dentro del worktree, y la sube. Si va bien escribe
`{"fusionada":…,"sha":…}`. Con código 10 hay conflictos (ver «Conflictos»). Cada código tiene su respuesta
en «Salidas de `update`».

Antes de la Fase 4, si `git -C <worktree> log --oneline --no-merges origin/<ramaPrincipalDesarrollo>..<rama>`
tiene commits que no se han enseñado en la Fase 2 (alguien los ha subido entretanto), se le enseñan y
**se espera otra vez su OK**.

## Fase 4 — Squash, push y limpieza

El título puede llevar comillas, `$` o comillas invertidas: el mensaje se pasa por una variable leída
de un heredoc con el delimitador entre comillas, para que la shell no interprete nada. Las dos órdenes
van en la misma llamada:

```bash
IFS= read -r mensaje <<'FIN'
<tipo>(#<nnn>):<título del issue>
FIN
git-manager.sh close <nnn> --base <ramaPrincipalDesarrollo> -m "$mensaje" --json
```

Sube la rama, hace el squash en un worktree temporal sobre `origin/<ramaPrincipalDesarrollo>`, lo sube sin
forzar, borra `origin/<rama>`, el worktree y la rama local y, si la carpeta principal está limpia, avanza
su `<ramaPrincipalDesarrollo>`. Si va bien escribe
`{"squash":…,"rama":…,"rama_remota_borrada":…,"base_local_actualizada":…}`.

**Avisos** (`git-manager.sh: warning: …`), que se le dicen siempre al usuario:

- `<ramaPrincipalDesarrollo> of the main folder is not updated: …` (`base_local_actualizada` a `false`): el
  commit está en `origin`, pero no en la carpeta principal. Se le dice el motivo: con cambios sin
  commitear (`it is not clean`), se pondrá al día cuando los commitee; con commits propios sin subir
  (`cannot be fast forwarded`), con `do-git-update`.
- `<rama> has moved in origin … it is not deleted there`: en `origin/<rama>` hay commits que **no** están
  en el squash. **No se cierra el issue**: se le dice y decide él.
- `<rama> is not deleted in origin` o `is checked out in another folder`: queda por borrar a mano.

Si sale con otro código:

| Código | Qué ha pasado | Qué se hace |
|---|---|---|
| 11 o 12 | Alguien ha subido antes a `<ramaPrincipalDesarrollo>` o a la rama del issue. No se ha publicado nada | Se vuelve a la Fase 3 **una sola vez** y se repite el `close`. Si vuelve a salir 11 o 12, parar y avisar. Si el `update` dice que han divergido, parar |
| 14 | No hay nada que fusionar: la rama no cambia nada de `origin/<ramaPrincipalDesarrollo>` | Ver «Nada que fusionar» |
| 16 | **El squash ya está publicado** y no es igual que la rama (un hook lo ha cambiado, o hay commits hechos mientras tanto). No se ha borrado nada | Parar, sin cerrar el issue. Se le dice que el commit `squash` del JSON ya está en `origin` y qué `ficheros` difieren (`git diff <squash> <rama> -- <ficheros>`). Decide él; no se deshace ni se repite solo |
| 15 | El worktree no está limpio, tiene un merge a medias, ha perdido su `.git` o su `HEAD` ya no es la rama | Parar con el error. Ver «¿Se ha publicado?» |
| 4 | Autenticación, permisos o no se llega a `origin` | Parar: que revise la red y las credenciales de git. Ver «¿Se ha publicado?» |
| 1 | Error de git, o un hook o el servidor rechaza el commit, el push o el borrado | Parar con el error. Ver «¿Se ha publicado?» |
| 2 | Uso incorrecto, varios worktrees o ramas publicadas con ese número, o el worktree está en `<ramaPrincipalDesarrollo>` | Parar con lo que liste |
| 3 | No hay `origin`, `<ramaPrincipalDesarrollo>` no está en él, o no hay worktree ni rama publicada del issue | Parar |
| 5 | Falta un requisito (bash 4, git 2.38) | Parar y decir cuál |
| otro | Interrumpido o un fallo no previsto | Parar. Ver «¿Se ha publicado?» |

### ¿Se ha publicado?

Con 1, 4, 15 u otro código, el `close` puede haber fallado antes o después de subir el squash. Se mira y **se
le dice al usuario cuál de las dos cosas ha pasado**:

```bash
git-manager.sh status <nnn> --base <ramaPrincipalDesarrollo> --json   # hace fetch; si falla, se sigue
git log -5 --format='%h %s' -F --grep='(#<nnn>):' origin/<ramaPrincipalDesarrollo>
```

- **Está el commit con este mensaje:** el trabajo ya está en `<ramaPrincipalDesarrollo>`; falta recoger y
  cerrar el issue. Arreglada la causa, **basta con repetir el mismo `close`**, con el mismo `-m` y **sin
  `update` antes**: no publica nada otra vez. Lanzando otra vez el skill se hace así («Reanudar un cierre a
  medias»). Si la causa son cambios en el worktree (15), que no los commitee en la rama: con ellos dentro ya
  no se reconoce el commit publicado.
- **No está:** no se ha publicado nada. Arreglada la causa, se lanza otra vez el skill.

## Reanudar un cierre a medias

Se llega desde el paso 6 de la Fase 1: el commit `<tipo>(#<nnn>):…` ya está en
`origin/<ramaPrincipalDesarrollo>`. Se le enseña al usuario, con lo que falta (borrar lo que quede del
worktree y las ramas, y cerrar el issue si sigue abierto), y **se espera su OK**. Después se lanza el `close`
de la Fase 4 con **el mensaje de ese commit**, tal cual, como `-m`. Según cómo salga:

- **0:** Fase 5.
- **3** (`no worktree for issue`): no queda nada que `close` pueda recoger. Si
  `git branch --all --list '*<nnn>*'` no enseña ninguna rama del issue, solo falta la Fase 5. Si queda
  alguna, puede tener trabajo que no está en el commit: se le enseña y **no se cierra el issue**.
- **11:** la rama tiene cambios que el commit publicado no tiene. Se le dice y, si quiere llevarlos en otro
  commit, se sigue desde la Fase 2.
- **otro:** la tabla de la Fase 4.

## Sin worktree

Si no hay worktree del issue (o falta su carpeta) y no es un cierre a medias, se buscan sus ramas en
`origin`, que el `status` de la Fase 1 acaba de traer: `git branch -r --list 'origin/issue_<nnn>_*'`.

- **Una:** se crea su worktree, sin preguntar, con el `<slug>` exacto de la rama `issue_<nnn>_<slug>`:

  ```bash
  git-manager.sh start <nnn> <slug> --json
  ```

  Usa la rama de `origin`, no crea otra. Se le dice la carpeta al usuario y se sigue desde el paso 5 de la
  Fase 1. Si sale con un código distinto de 0 (12: hay una rama local con otros commits; 1: la carpeta ya
  existe o la rama está abierta en otra; 2: el nombre de la rama no lo admite `git-manager.sh`), **se
  para** con el error, sin cerrar el issue ni hacerlo a mano con git.
- **Varias:** se le pregunta cuál es, enseñando los commits de cada una (`git log --oneline
  origin/<ramaPrincipalDesarrollo>..origin/<rama>`), y se sigue igual con la que diga. Las demás no se
  tocan: se le recuerda al terminar que siguen en `origin`.
- **Ninguna:** **se para y se avisa**, sin cerrar el issue. Si `git branch --all --list '*<nnn>*'` enseña otra
  rama del issue, se le dice que sigue ahí. Si es una local `issue_<nnn>_<slug>`, para cerrarlo hay que
  darle antes worktree con el mismo `start`, que además la sube; el skill no lo hace si no se lo pide.

## Nada que fusionar

Con `close` en 14, la rama no cambia nada: no tiene commits, sus cambios se anulan entre sí o ya están en
`<ramaPrincipalDesarrollo>`. Se avisa al usuario, con los commits de la rama si tiene, y se le pregunta si se
cierra el issue y se borran el worktree y la rama sin tocar `<ramaPrincipalDesarrollo>`. Si dice que no, no se
hace nada más. Si dice que sí:

```bash
git-manager.sh remove <nnn> --base <ramaPrincipalDesarrollo> --json
```

| Código | Qué ha pasado | Qué se hace |
|---|---|---|
| 0 | Borrado. `sha` es el commit en el que estaba la rama (sirve para recuperarla) | Fase 5 |
| 12 | `origin/<rama>` tiene commits que no están en local. No se ha borrado nada | Parar, sin cerrar el issue, y explicar las opciones sin elegir: traerlos con `git-manager.sh update <nnn>` y lanzar otra vez el skill, o `git-manager.sh remove <nnn> --conservar-remota`, que borra solo lo local y deja esos commits en `origin` (el issue tampoco se cierra) |
| 15 | El worktree no está limpio o tiene un merge a medias | Parar con lo pendiente, sin cerrar el issue |
| 1 | Error de git, la rama está en uso en otra carpeta o el servidor no deja borrarla en `origin` | Parar con el error. Arreglada la causa, se repite el `remove` |
| 2 | Uso incorrecto, varios worktrees o ramas con ese número, o la rama es `<ramaPrincipalDesarrollo>` | Parar con lo que liste |
| 3 | No hay `origin`, o no queda worktree ni rama subida del issue | Parar y decir lo que dice el error |
| 4 | Autenticación, permisos o no se llega a `origin` | Parar: que revise la red y las credenciales; después se repite el `remove` |
| 5 u otro | Falta un requisito o un fallo no previsto | Parar y decir cuál |

## Conflictos

Si `update` da conflictos, el skill **no se para**: los resuelve un subagente y el usuario decide cómo seguir.
El merge se queda a medias hasta que el usuario elige. Se hace así:

1. **Lanzar el subagente.** Se lee [`agentes/resolver-conflictos.md`](agentes/resolver-conflictos.md)
   (en la carpeta de este skill) y se lanza un subagente con ese texto entero como prompt, más al
   final los datos de la operación: la carpeta (la ruta del worktree), la operación (`merge`), qué se
   está juntando (`<rama>` y `origin/<ramaPrincipalDesarrollo>`), el número del issue `<nnn>` y los
   ficheros de `conflictos` del JSON. Modelo: **Opus si está disponible** (en Claude Code,
   `model: "opus"` en la herramienta `Agent`); si no (por ejemplo en OpenCode), el que haya.
2. **Enseñar la tabla.** Se le enseña al usuario lo que devuelve el subagente: la tabla con cómo se
   ha resuelto cada trozo, el resultado de las comprobaciones y lo que no se haya podido resolver.
   Se le dice que hay un merge a medias y qué hará cada opción de las de abajo. Si algún fichero se
   queda como uno de los dos lados (o se borra), se le señala: del otro no entra nada. Mientras
   decide, puede mirar los ficheros resueltos en su editor.
3. **Preguntar** (con `AskUserQuestion` o lo que haya): **Continuar**, **Abortar** o **Cambiar
   algo**.
   - **Cambiar algo**: se lanza un subagente **nuevo**, con el mismo prompt y los mismos datos más
     lo que ha pedido el usuario y la tabla anterior, y se vuelve al paso 2.
   - **Continuar**: `git-manager.sh update <nnn> --base <ramaPrincipalDesarrollo> --continue --json`
     (hace el commit del merge y el push; no hace falta `git add`) y se sigue con la Fase 4.
   - **Abortar**: `git-manager.sh update <nnn> --base <ramaPrincipalDesarrollo> --abort --json`. No se
     hace nada más: el issue sigue abierto y el worktree y la rama siguen ahí.

Solo el agente principal toca el estado de git: el subagente únicamente edita ficheros.

**Nunca** se hace `--force` ni `--force-with-lease`.

## Salidas de `update`

Vale para `update <nnn>` y para sus `--continue` y `--abort`. Los errores (`git-manager.sh: error: …`) y
los avisos (`git-manager.sh: warning: …`) se le dicen al usuario. «Parar» es avisar del código y del error
y no hacer nada más: ni se reintenta, ni se hace a mano con git lo que ha fallado, ni se cierra el issue.

| Código | Qué ha pasado | Qué se hace |
|---|---|---|
| 0 | Bien | Fase 4. Los avisos se dicen (ver abajo) |
| 1 | Error de git, o un hook o el servidor rechaza el commit del merge o el push | Parar. Si el merge se ha quedado a medias (`half done`), se dice que, arreglada la causa, se puede terminar (`--continue`) o deshacer (`--abort`). Si no se ha subido (`is not pushed`), ver abajo |
| 2 | Uso incorrecto, varios worktrees con ese número, o `--continue`/`--abort` sin un merge a medias | Parar, con los worktrees que liste. Sin merge a medias es que se ha terminado o abortado fuera del skill: se lanza otra vez |
| 3 | No hay `origin`, `<ramaPrincipalDesarrollo>` no está en él, o no se encuentra el worktree o su carpeta | Parar |
| 4 | Autenticación, permisos o no se llega a `origin` | Parar: que revise la red y las credenciales de git, que no se arreglan desde aquí. Si no se ha subido (`is not pushed`), ver abajo |
| 5 | Falta un requisito (bash 4, git 2.38) | Parar y decir cuál |
| 10 | Con `update`: conflictos, y el merge queda a medias | «Conflictos» |
| 10 | Con `--continue`: quedan bloques de conflicto en los ficheros de `conflictos` | Se vuelve al subagente (paso 1 de «Conflictos», con la tabla anterior y los `fichero:línea` del error) y al paso 2. Si vuelve a pasar con lo mismo, parar |
| 10 | Con `--continue`: conflicto de un submódulo (`conflicts of submodules`) | El subagente no puede resolverlo: se pregunta al usuario qué commit quiere. Con su OK, `git -C <worktree> update-index --cacheinfo 160000,<SHA completo>,<submódulo>` (si el submódulo está inicializado en el worktree, antes `git -C <worktree>/<submódulo> checkout <SHA>`) y se repite `--continue`; o se aborta. `git add` no vale sin el submódulo inicializado |
| 12 | `<rama>` y `origin/<rama>` han divergido, o `origin` rechaza el push porque se ha movido | Parar: los commits de la rama local y los de `origin` son distintos y el skill no los junta |
| 15 | Con `update`: el worktree no está limpio | Parar con lo pendiente y decir que lo commitee antes (`do-git-commit`). No se hace stash ni se descarta nada |
| 15 | Con `update`: ya hay un merge a medias (`a merge is half done`) | Parar y decir que se puede terminar (`--continue`, y si quedan bloques, «Conflictos») o deshacer (`--abort`, que también descarta lo editado). Solo si lo pide |
| 15 | Con `update`: el merge pisaría ficheros ignorados (`would write over ignored files`) | Parar con los ficheros: que los aparte y lance otra vez el skill. No se mueven ni se borran |
| 15 | Con `--continue`: hay cambios fuera de los ficheros en conflicto y no entrarían en el commit (por ejemplo, lo que el subagente ha tocado para que compile) | Ver abajo |
| otro | Un fallo no previsto | Parar |

**Cambios fuera del commit (15 con `--continue`).** Se le enseñan al usuario los ficheros que dice el
error, con su `git -C <worktree> status --short` y su diff, y se le pregunta qué hacer con ellos:

- **Incluirlos**: `git -C <worktree> add -- <ficheros>`.
- **Deshacerlos**: `git -C <worktree> restore -- <ficheros>`; los ficheros nuevos se borran.

Sin su OK no se hace ninguna de las dos. Después se repite `--continue`.

**El commit del merge está hecho pero no subido (`is not pushed`).** Se para y se avisa. El commit se queda
y, arreglada la causa, se lanza otra vez el skill, que lo sube. Si el push se rechazó porque `origin/<rama>`
se había movido (12), dirá que han divergido.

**Avisos que hay que contar.** Con código 0:

- `…: left as in …`, `solved by deleting it` o `kept, although only one side has it` (al hacer
  `--continue`): ese fichero no lleva la mezcla de los dos lados. Se le dice cuál y qué se ha quedado
  fuera.
- `was deleted in origin: it is not pushed again`: la rama se había borrado en `origin`. El `close` la
  vuelve a subir para comprobarla y la borra al acabar.
- `changes made outside the merge are still in …` (al hacer `--abort`): quedan esos cambios en el
  worktree.

## Fase 5 — Cerrar el issue

Solo si `close` ha salido con 0 (sin el aviso de que `origin/<rama>` se ha movido), si al reanudar no queda
nada que recoger o si, sin nada que fusionar, el usuario ha dicho que sí y `remove` ha salido con 0.

GitHub:

```bash
gh issue close <nnn>
```

GitLab:

```bash
glab issue close <nnn>
```

Si la CLI falla por autenticación o permisos, se remite al usuario a lo que dice «Plataforma:
GitHub o GitLab» y se le dice que el issue queda por cerrar a mano (lo demás ya está hecho).

## Al terminar

Se resume al usuario el commit en `<ramaPrincipalDesarrollo>` (`hash` y mensaje), el cierre del issue, lo que
se ha borrado, los avisos, si hubo que repetir el `update` y si la carpeta principal se ha quedado sin
avanzar. Si hubo conflictos, también cuáles (los ficheros), cómo se resolvieron (qué se conservó de cada
lado y qué se perdió, si algo), si el usuario pidió cambios y cuántas veces, y el resultado de las
comprobaciones del subagente. Si el skill se ha parado o el usuario ha abortado, se dice cómo ha quedado
todo: si el commit está publicado o no, si el issue sigue abierto y si quedan el worktree y las ramas.
