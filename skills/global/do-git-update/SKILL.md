---
name: do-git-update
description: Pone la rama actual al día con la rama principal de desarrollo (ramaPrincipalDesarrollo de agents.config.json, por defecto develop) y hace push de la rama. En la rama de un issue (en un worktree o con un número en su nombre) baja origin/<ramaPrincipalDesarrollo> y la fusiona con un merge normal, para resolver los conflictos en la rama del issue; en el worktree de un issue lo hace con git-manager.sh. En <ramaPrincipalDesarrollo>, en la carpeta principal, hace un rebase sobre origin/<ramaPrincipalDesarrollo>, para que sus commits queden después de los de origin sin commits de merge. Exige que no haya nada pendiente de commitear. Si hay conflictos, los resuelve con un subagente, enseña cómo y pregunta si se continúa o se aborta. Usar siempre que se pida actualizar la rama, traer lo último de develop, fusionar develop, sincronizar con origin o hacer un rebase de develop.
argument-hint: ''
---

# do-git-update

Trae a la rama actual lo último de `<ramaPrincipalDesarrollo>` y, al acabar, hace push de la rama.
Cómo lo trae depende de dónde se lance:

| Dónde se lanza | Modo | Qué hace |
|----------------|------|----------|
| el worktree de un issue | `merge`, con `git-manager.sh` | `git-manager.sh update <nnn>`: merge normal de `origin/<ramaPrincipalDesarrollo>` y push de la rama |
| otra rama de issue (en un worktree o con un número en el nombre) | `merge`, con git | `git merge origin/<ramaPrincipalDesarrollo>` (merge normal) y push de la rama |
| `<ramaPrincipalDesarrollo>`, en la carpeta principal | `rebase` | `git rebase origin/<ramaPrincipalDesarrollo>` y push de la rama |

La forma de trabajar del usuario y cómo encajan este skill y `do-git-commit`, `do-git-issue-create` y
`do-git-issue-close` está en [`funcionamiento.md`](funcionamiento.md), en esta misma carpeta. **En
caso de duda, se lee ese fichero.**

Las órdenes de este skill son de bash: en Windows, lánzalas con la herramienta Bash (Git Bash), no con PowerShell.

## Por qué son distintos

- **Rama de issue → merge.** La rama del issue ya está subida a `origin` y sus commits no se pueden
  reescribir (un rebase obligaría a un `push --force`, que está prohibido). Con el merge, los
  conflictos con `<ramaPrincipalDesarrollo>` se resuelven aquí, en la rama del issue, y nunca en
  `<ramaPrincipalDesarrollo>`. El commit de merge no molesta: `do-git-issue-close` junta todos los
  commits de la rama en uno (squash) y desaparece.
- **`<ramaPrincipalDesarrollo>` → rebase.** Sus commits locales todavía no se han subido, así que
  se pueden reescribir sin afectar a nadie. Con el rebase quedan después de los de `origin` y la
  historia sigue siendo una línea recta, sin commits de merge, con un solo commit por issue.

## Rama principal de desarrollo

La rama sobre la que se trabaja y de la que salen las ramas de los issues es la de la entrada
`ramaPrincipalDesarrollo` del `agents.config.json` de la raíz del repositorio. Si el fichero o la
entrada no existen, es `develop`. En lo que sigue, `<ramaPrincipalDesarrollo>` es esa rama.

El modo depende de dónde se lance el skill. La carpeta principal es la primera de
`git worktree list`; se está en un worktree si `git rev-parse --show-toplevel` es otra carpeta. La
rama es la de `git branch --show-current`.

- Modo `rebase`: en la carpeta principal y en `<ramaPrincipalDesarrollo>`.
- Modo `merge`: en una rama distinta de `<ramaPrincipalDesarrollo>` y, además, en un worktree o con
  algún número en el nombre de la rama (por ejemplo `issue_34_login` o `fix-34`).
- En cualquier otro caso (por ejemplo, `<ramaPrincipalDesarrollo>` en un worktree, otra rama sin
  número en la carpeta principal o `HEAD` suelto) **se para y se avisa** al usuario de dónde está y
  cuál es `<ramaPrincipalDesarrollo>` (diciendo si sale de `agents.config.json` o de `develop` por
  defecto), sin cambiar de rama ni tocar nada.

## Quién hace el `merge`

`git-manager.sh`, que deja el instalador del kit, solo trabaja el worktree de un issue: una carpeta que
no es la principal y que lleva en su nombre, igual que la rama, el número `<nnn>` del issue suelto (sin
más dígitos pegados). El número se saca de la rama: en `issue_<M>_…` es `M` y los demás no cuentan;
en otra (por ejemplo `fix-34`), es el que esté suelto en el nombre de la rama y en el de la carpeta.

- Si se está en una carpeta así, el modo `merge` se hace **con `git-manager.sh`**, y el skill no hace
  por su cuenta `fetch`, `merge`, `commit` ni `push`.
- Si no (rama sin número, carpeta principal, un worktree cuya carpeta no lleva el número o varios
  números que valgan), se hace **con git**, porque `git-manager.sh` no la encontraría.

## Fase 1 — Comprobar

1. Se decide el modo, como dice «Rama principal de desarrollo», y, si es `merge`, quién lo hace, como
   dice «Quién hace el `merge`». Si no es ningún modo, **se para y se avisa**.

En el modo `merge` con `git-manager.sh` solo queda comprobar que está (`command -v git-manager.sh`); si
no, **se para** y se le dice al usuario que lance `agent-kit-install.sh --solo-global`. Lo demás lo
comprueba él: se pasa a la Fase 2.

En los demás casos:

2. **El workspace tiene que estar limpio.** `git status --porcelain` tiene que salir vacío: sin
   cambios en ficheros, sin cambios en el stage y sin ficheros sin seguimiento. Si no, **se para y
   se avisa** al usuario con lo que hay pendiente y se le dice que lo commitee antes
   (`do-git-commit`). No se hace stash, ni commit, ni se descarta nada.
3. `git fetch origin`. Si `origin/<ramaPrincipalDesarrollo>` no existe, **se para y se avisa**.
4. Solo en el modo `merge` con git: si `origin/<rama>` existe (`<rama>` es la rama actual),
   `git rev-list --count HEAD..origin/<rama>` tiene que dar `0` (la rama local tiene lo último de
   su propia rama en `origin`). Si no, **se para y se avisa** al usuario de cuántos commits faltan,
   sin hacer pull, merge ni nada más.

## Fase 2 — Traer lo último

### Modo `merge` con `git-manager.sh`

```bash
git-manager.sh update <nnn> --base <ramaPrincipalDesarrollo> --json
```

Comprueba que el worktree está limpio, hace `fetch`, trae lo que tenga `origin/<rama>` de más (si es un
avance rápido), fusiona `origin/<ramaPrincipalDesarrollo>` con un merge normal y **hace el push**: no
hay Fase 3. Si va bien escribe `{"fusionada":…,"sha":…}` (`fusionada` a `false`: no había nada que
fusionar, pero se han subido los commits que faltaran). Con código 10 hay conflictos (ver
«Conflictos»). Cada código de salida tiene su respuesta en «Salidas de `git-manager.sh`».

### Modo `merge` con git

```bash
git merge --no-edit origin/<ramaPrincipalDesarrollo>
```

Un merge normal: si la rama tiene commits propios y `<ramaPrincipalDesarrollo>` ha avanzado, crea un
commit de merge con el mensaje por defecto de git. Si no hay nada que traer, git lo dice y no hace
nada. Si hay conflictos, ver «Conflictos».

### Modo `rebase`

```bash
git rebase origin/<ramaPrincipalDesarrollo>
```

Los commits locales que no están en `origin` quedan después de los de `origin`. Si no hay commits
locales, es un avance rápido. Si no hay nada que traer, git lo dice y no hace nada. Si hay
conflictos, ver «Conflictos».

### Conflictos

En todos los casos, si hay conflictos el skill **no se para**: los resuelve un subagente y el usuario
decide cómo seguir. El merge o el rebase se queda a medias hasta que el usuario elige. Se hace así:

1. **Lanzar el subagente.** Se lee [`agentes/resolver-conflictos.md`](agentes/resolver-conflictos.md)
   (en la carpeta de este skill) y se lanza un subagente con ese texto entero como prompt, más al
   final los datos de la operación: la carpeta (ruta absoluta de la carpeta donde se está), la
   operación (`merge` o `rebase`), qué se está juntando (la rama y `origin/<ramaPrincipalDesarrollo>`;
   en un `rebase`, también el commit que se está aplicando) y el número del issue si la rama lo
   lleva. Con `git-manager.sh`, la carpeta es la del worktree y se añaden los ficheros de
   `conflictos` del JSON. Modelo: **Opus si está disponible** (en Claude Code, `model: "opus"` en la
   herramienta `Agent`); si no (por ejemplo en OpenCode), el que haya.
2. **Enseñar la tabla.** Se le enseña al usuario lo que devuelve el subagente: la tabla con cómo se
   ha resuelto cada trozo, el resultado de las comprobaciones y lo que no se haya podido resolver.
   Se le dice qué operación está a medias (`merge` o `rebase`) y qué hará cada opción de las de
   abajo. Si algún fichero se queda como uno de los dos lados (o se borra), se le señala: del otro
   no entra nada. Mientras decide, puede mirar los ficheros resueltos en su editor.
3. **Preguntar** (con `AskUserQuestion` o lo que haya): **Continuar**, **Abortar** o **Cambiar
   algo**.
   - **Cambiar algo**: se lanza un subagente **nuevo**, con el mismo prompt y los mismos datos más
     lo que ha pedido el usuario y la tabla anterior, y se vuelve al paso 2.
   - **Continuar**: el agente principal termina la operación (ver la tabla). Con git, antes hace
     `git add` de los ficheros resueltos; con `git-manager.sh` no hace falta. En el modo `rebase`,
     si el siguiente commit vuelve a dar conflictos, se vuelve al paso 1 (tabla y pregunta en cada
     parada).
   - **Abortar**: se aborta la operación (ver la tabla). No hay nada más que deshacer y no se hace
     el push. Se resume cómo queda la rama.

Solo el agente principal toca el estado de git: el subagente únicamente edita ficheros.

| Modo | Continuar | Abortar |
|---|---|---|
| `merge` con `git-manager.sh` | `git-manager.sh update <nnn> --base <ramaPrincipalDesarrollo> --continue --json` (hace el commit y el push) | `git-manager.sh update <nnn> --base <ramaPrincipalDesarrollo> --abort --json`. Nada más |
| `merge` con git | `git merge --continue` (o `git commit --no-edit`) y Fase 3 (push) | `git merge --abort`. Nada más |
| `rebase` (`<ramaPrincipalDesarrollo>`) | `git rebase --continue` hasta acabar y Fase 3 (push) | `git rebase --abort`. Nada más |

**Nunca** se hace `--force` ni `--force-with-lease`.

## Salidas de `git-manager.sh`

Vale para `update <nnn>` y para sus `--continue` y `--abort`. Los errores (`git-manager.sh: error: …`)
y los avisos (`git-manager.sh: warning: …`) van a stderr y se le dicen al usuario. «Parar» es avisar
del código y del error y no hacer nada más: ni se reintenta ni se hace a mano con git lo que ha
fallado.

| Código | Qué ha pasado | Qué se hace |
|---|---|---|
| 0 | Bien | Ver «Al terminar». Los avisos se dicen (ver abajo) |
| 1 | Error de git, o un hook o el servidor rechaza el commit del merge o el push | Parar. Si el merge se ha quedado a medias (`half done`), se dice que, arreglada la causa, se puede terminar (`--continue`) o deshacer (`--abort`). Si no se ha subido (`is not pushed`), ver abajo |
| 2 | Uso incorrecto, varios worktrees con ese número, o `--continue`/`--abort` sin un merge a medias | Parar, con los worktrees que liste. Sin merge a medias es que se ha terminado o abortado fuera del skill: lanzándolo otra vez se sube lo que falte |
| 3 | No hay `origin`, `<ramaPrincipalDesarrollo>` no está en `origin`, o no se encuentra el worktree o su carpeta | Parar |
| 4 | Autenticación, permisos o no se llega a `origin` | Parar: que revise la red y las credenciales de git, que no se arreglan desde aquí. Si no se ha subido (`is not pushed`), ver abajo |
| 5 | Falta un requisito (bash 4, git 2.38) | Parar y decir cuál |
| 10 | Con `update`: conflictos, y el merge queda a medias | «Conflictos», con los ficheros de `conflictos` |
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

**El commit está hecho pero no subido (`is not pushed`).** Se para y se avisa. El commit se queda y,
arreglada la causa, se termina repitiendo `git-manager.sh update <nnn>` (lanzando otra vez el skill).
Si el push se rechazó porque `origin/<rama>` se había movido (12), al repetirlo dirá que han
divergido.

**Avisos que hay que contar.** Con código 0:

- `…: left as in …`, `solved by deleting it` o `kept, although only one side has it` (al hacer
  `--continue`): ese fichero no lleva la mezcla de los dos lados. Se le dice cuál y qué se ha quedado
  fuera.
- `was deleted in origin: it is not pushed again`: la rama se ha borrado en `origin` y no se ha subido.
  Solo si el usuario lo pide, `git-manager.sh push <nnn>`; con otro código que 0, parar.
- `changes made outside the merge are still in …` (al hacer `--abort`): quedan esos cambios en el
  worktree.

## Fase 3 — Push

Solo con git (el modo `merge` con git y el modo `rebase`; `git-manager.sh update` ya lo hace). Siempre,
también cuando no había nada que traer, con `<rama>` = la rama actual:

```bash
git push origin <rama>
```

- Si `origin/<rama>` no existe (la rama nunca se ha subido), `git push -u origin <rama>`.
- **Nunca** se hace `--force` ni `--force-with-lease`. En el modo `rebase` no hace falta: los
  commits locales no estaban en `origin`, así que el push es un avance rápido.
- Si el push falla (por ejemplo, alguien ha subido algo justo en medio), **se para y se avisa** al
  usuario con el error, sin reintentar ni rehacer nada. Basta con lanzar el skill otra vez.

## Al terminar

Se resume al usuario: el modo, qué se ha traído (cuántos commits de `origin/<ramaPrincipalDesarrollo>`
o «nada que traer»; con `git-manager.sh`, si se ha fusionado o no había nada que fusionar, según
`fusionada`), si se ha creado un commit de merge, y que se ha hecho el push de la rama. Si ha habido
conflictos, también cuáles (los ficheros), cómo se resolvieron (qué se conservó de cada lado y qué se perdió, si
algo), si el usuario pidió cambios y cuántas veces, y el resultado de las comprobaciones del
subagente. Si el usuario abortó, se dice que la rama ha quedado como estaba y que no se ha hecho el
push.
