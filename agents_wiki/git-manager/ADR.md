---
description: Por qué git-manager es una pieza genérica solo de git en bash, nunca fuerza y deja los conflictos a medias, close exige la base dentro y hace el squash en un worktree temporal, el token va por GIT_CONFIG_* sin otras credenciales, el slug lo da quien llama, se instala siempre, una rama issue_M es solo del issue M, update --continue no commitea lo que no estaba en conflicto, close reconoce un squash ya publicado como lo hace, remove no borra commits que no ha visto, los push salen del worktree, los skills no guardan ni ponen al día la carpeta principal y pull trae la rama del issue sin fusionar la base, por qué clonar es otra orden (git-clone.sh), el worktree de un issue se llama como su rama y git-clone.sh hace un clon normal en la rama de desarrollo, y qué se descartó.
---

# Decisiones de git-manager

Cada decisión lleva un número `ADR-NN` correlativo que no se reutiliza.

## ADR-01 · git-manager es una pieza genérica, solo de git y en bash

**Contexto:** los skills `do-git-*` de issues, y cualquier programa que trabaje con ramas de issue, necesitan las mismas operaciones de git con las
ramas de issue (crearlas, traerles la rama base, el squash, el push sin forzar y el borrado). Escritas como pasos
en el texto de un skill no se pueden probar, y escritas aparte en cada consumidor acaban siendo distintas.
**Decisión:** `git-manager.sh` hace esas operaciones con git y nada más. No sabe de GitHub ni de GitLab (los
issues los crea y cierra quien la llama) ni de quién la llama. Está en bash, para que valga con Git Bash en
Windows.
**Alternativas descartadas:**
- *Ponerla en [github/](../github/arquitectura.md)*: vale igual para GitLab.
- *Python*: casi todo es llamar a git, y bash ya es requisito en Windows.

**Consecuencias:** su contrato son las opciones, la salida JSON y los códigos de salida.

## ADR-02 · git-manager nunca fuerza y deja los conflictos a medias para quien llama

**Contexto:** resolver un conflicto necesita criterio, y quien lo tiene es quien llama (un agente o una persona).
**Decisión:** `update` deja el merge a medias en el worktree y sale con 10 y la lista de ficheros. Quien llama
edita los ficheros, sin necesidad de `git add`, y lanza `update --continue`, que comprueba que no quedan bloques,
hace el commit y el push, o `update --abort`. Nunca hay `--force`, `+refspec` en un push ni rebase.
**Alternativas descartadas:**
- *Que la orden elija un lado o resuelva por su cuenta*: perdería trabajo sin que nadie lo viera.

**Consecuencias:** git-manager no decide nada que pueda acabar en un conflicto. Un rechazo por haberse movido
`origin` es un código (12) que resuelve quien llama.

## ADR-03 · `close` exige la rama base dentro del issue y hace el squash en un worktree temporal

**Contexto:** hacer el squash en la carpeta principal obliga a guardar lo que tenga sin commitear, a deshacer con
`reset --hard` y a un rebase si el push falla; y un squash con conflictos publica algo que nadie ha probado.
**Decisión:**
- `close` sale con 11 si la base no está dentro del issue, así que el squash no puede dar conflictos y sus
  ficheros son los del issue.
- El squash se hace en un worktree temporal desacoplado en `origin/<base>` y se sube sin forzar. Si lo rechazan,
  sale con 12 y quien llama lanza `update` y repite.
- `close` se puede repetir: si el squash ya está en `origin`, solo termina de recoger (ADR-09).

**Alternativas descartadas:**
- *Reintentar dentro de `close`*: traer la base puede dar conflictos, y eso lo resuelve quien llama.

**Consecuencias:** la carpeta principal no se toca, salvo para avanzar la rama base si está en ella y limpia. Lo
publicado no se deshace: si no coincide con el issue (un hook lo cambió), `close` sale con 16 y no borra nada.

## ADR-04 · El token va por `GIT_CONFIG_*` y, con él, git no usa otra credencial

**Contexto:** un programa tiene que pasarle su token sin dejarlo escrito ni a la vista.
**Decisión:** con `--token` o `GIT_MANAGER_TOKEN`, cada llamada a git recibe en `GIT_CONFIG_*` la cabecera de
autorización para el host de `origin`, anulando antes las cabeceras, el `credential.helper` y el `GIT_ASKPASS`
que hubiera. Sin token se usan las credenciales de la persona.
**Alternativas descartadas:**
- *Un credential helper o el token en la URL*: quedaría escrito en la configuración.
- *Dejar las credenciales de la persona detrás del token*: con un token caducado o sin permisos, git actuaría con
  otra cuenta sin que nadie lo viera.

**Consecuencias:** git pasa su entorno a lo que lanza, así que los hooks, filtros y merge drivers locales reciben
la cabecera: con token, solo se usa en repositorios en cuyos hooks se confíe. El detalle, en
[arquitectura.md](arquitectura.md#token).

## ADR-05 · El slug de la rama lo da quien llama

**Contexto:** la rama se llama `issue_<N>_<slug>` y el slug sale del título del issue.
**Decisión:** `start N SLUG` solo comprueba que el slug es `[a-z0-9_]+`.
**Alternativas descartadas:**
- *Sacarlo del título*: acortarlo quitando artículos y preposiciones necesita una lista de palabras que no se
  puede fijar bien en bash, y quien llama lo puede hacer con criterio.

## ADR-06 · El instalador enlaza siempre git-manager.sh y git-clone.sh

**Contexto:** para llamarlas por su nombre tienen que estar en `~/.local/bin`.
**Decisión:** como las de `github/` ([ADR-06 de github](../github/ADR.md)): también con `--solo-global` y desde
`post-merge`, sin `--con-*` ni entrada en `agents.config.json`. En Windows, solo los enlaces para Git Bash.
**Alternativas descartadas:**
- *Pedirla con `--con-git-manager`*: la llaman skills globales, que valen en cualquier máquina, y no hay
  nada que bajar ni compilar.

**Consecuencias:** quien la llame puede darla por instalada. Los skills solo comprueban que está y, si no, piden
lanzar el instalador.

## ADR-07 · Una rama `issue_M_...` es solo del issue `M`

**Contexto:** el worktree de un issue se busca por su número suelto en la carpeta y en la rama, para que valgan
también los que no ha creado git-manager (`fix-12`). Pero un slug puede llevar números: con esa regla sola,
`issue_5_java_21` es el worktree del issue 21, y `remove 21` o `close 21` destruirían el trabajo del 5.
**Decisión:** si la rama empieza por `issue_M_`, solo es del issue `M`.
**Alternativas descartadas:**
- *Aceptar solo `issue_N_...`*: dejaría fuera los worktrees con otros nombres.

## ADR-08 · `update --continue` solo commitea lo que estaba en conflicto y se para si hay algo más

**Contexto:** quien resuelve solo edita ficheros. Puede que haya tenido que tocar otros para que la solución
funcione, o que haya dejado restos (salidas de compilar, copias).
**Decisión:** se añaden los ficheros en conflicto. Con cambios o ficheros nuevos fuera de ellos, sale con 15 y los
lista, sin tocar el índice: se añaden con `git add` o se deshacen, y se repite.
**Alternativas descartadas:**
- *Añadirlo todo*: metería los restos en el commit del merge.
- *Commitear sin ellos*: se publicaría media solución sin decirlo.

## ADR-09 · `close` reconoce un squash ya publicado por su mensaje, su padre y sus ficheros

**Contexto:** `close` se puede cortar después del push, y al repetirlo no puede publicar otro commit ni borrar un
trabajo que no esté publicado.
**Decisión:** está publicado si en `origin/<base>`, fuera de la rama, hay un commit con el mismo mensaje, con un
solo padre que la rama ya tiene, que cambia algo y deja los ficheros como la rama, salvo los destinos de
`--fichero`.
**Alternativas descartadas:**
- *Solo el mensaje, o el mensaje y los ficheros*: un commit anterior a la rama o de otra historia con ese mensaje
  haría que se borrara trabajo que no se ha publicado.

**Consecuencias:** hay que repetirlo con el mismo `-m` y los mismos `--fichero`, y un hook que cambie el mensaje
impide reconocerlo. Como los destinos de `--fichero` no se comparan, un commit hecho tras el corte que solo cambie
uno de ellos se da por publicado y se pierde ([git-manager.md](git-manager.md#límites)).

## ADR-10 · `remove` no borra de origin commits que no estén en local, y la rama local es lo último que borra

**Contexto:** `remove` descarta el trabajo del issue, pero en `origin` puede haber commits que quien lo pide no ha
visto, y se puede cortar o fallar a medias.
**Decisión:** con commits en `origin` que no estén en la rama local sale con 12 sin borrar nada. Borra por este
orden: worktree, rama de `origin`, rama local.
**Alternativas descartadas:**
- *Borrar la local antes que la remota*: si falla el borrado en `origin`, al repetir no queda nada con lo que
  encontrar la rama ni comparar.

**Consecuencias:** `--conservar-remota` borra solo lo local, sin mirar `origin`.

## ADR-11 · Los push salen desde el worktree de lo que se sube

**Contexto:** un hook `pre-push` (también con un `core.hooksPath` relativo, como el de husky) trabaja sobre los
ficheros de la carpeta desde la que se hace el push.
**Decisión:** los push de la rama de un issue salen desde su worktree, si lo tiene, y el del squash, desde el
worktree temporal.
**Alternativas descartadas:**
- *Lanzarlos desde la carpeta principal*: el hook probaría un código que no es el que se sube.

**Consecuencias:** `remove` borra la rama de `origin` con el worktree ya quitado, así que ese push sale de la
carpeta principal.

## ADR-12 · Los skills de issues no guardan ni ponen al día la carpeta principal

**Contexto:** `do-git-issue-create` y `do-git-issue-close` se lanzan desde la carpeta principal, en la rama base,
que puede tener cambios sin commitear y commits sin subir que no son del issue.
**Decisión:** ninguno de los dos hace stash, pull ni rebase en ella. La rama del issue sale de `origin/<base>`
(`start`) y el squash se hace sobre `origin/<base>` (ADR-03). La rama base local solo avanza, al final de `close`,
si la carpeta está limpia y es un avance rápido.
**Alternativas descartadas:**
- *Guardar los cambios en un stash y hacer `pull --ff-only` antes de crear el issue*: la rama no necesita la base
  local, y recuperar el stash puede dar conflictos en cambios que no tienen que ver con el issue.

**Consecuencias:** la rama base local puede quedarse atrasada (se pone al día con `do-git-update`), y lo que no
esté subido a `origin/<base>` no entra ni en la rama del issue ni en el squash.

## ADR-13 · `pull` trae la rama del issue de origin sin fusionar la base

**Contexto:** alguien que no es quien usa el worktree (la persona desde otra máquina, al resolver un conflicto)
puede subir commits a la rama del issue. `update` los trae, pero también fusiona la base, y `status` mira el `HEAD`
del worktree.
**Decisión:** `pull N` hace solo un avance rápido desde `origin/<rama>`. Sale con 12 si se ha divergido, con 15 si
el worktree está sucio o el avance pisaría ficheros ignorados y con 0 si no hay nada que traer.
**Alternativas descartadas:**
- *Una opción de `update`*: mezclaba dos operaciones distintas en un subcomando.
- *Que quien llama lea `origin/<rama>`*: el worktree seguiría atrás para lo siguiente que se haga en él.

**Consecuencias:** `pull` no sube nada ni necesita la rama base. La comprobación de los ficheros ignorados es la
misma que la de `update` (`gmc_require_no_overwrite`).

## ADR-14 · Clonar es otra orden, `git-clone.sh`, y no un subcomando

**Contexto:** clonar con una carpeta por rama es git genérico y comparte código con `git-manager.sh`, pero aún no
hay repositorio.
**Decisión:** una orden aparte en la misma carpeta, que reutiliza `lib/common.sh`.
**Alternativas descartadas:**
- *`git-manager.sh clone`*: todos sus subcomandos son de un issue y sus opciones globales (`--repo`, `--base`,
  `--token`) necesitan un repositorio ya clonado.

## ADR-15 · El worktree de un issue se llama como su rama

**Contexto:** `start` lo llamaba `<carpeta principal>-wt-<rama>`. Con `git-clone.sh` la carpeta principal se llama
como su rama, y salía `develop-wt-issue_34_login` dentro de una carpeta que ya es solo de ese repositorio.
**Decisión:** la carpeta se llama exactamente como la rama y va al lado de la principal, también en un clon que no
haya hecho `git-clone.sh`.
**Alternativas descartadas:**
- *Mantener `-wt-` en los clones antiguos*: dos reglas que mantener.
- *Exigir la estructura de `git-clone.sh`*: obligaba a volver a clonar todos los proyectos.

**Consecuencias:** en un clon antiguo el worktree queda junto a otros proyectos; si ya hay una carpeta con ese
nombre y no está vacía, `start` sale con 1. Los worktrees con el nombre anterior siguen valiendo, porque se buscan por
el número ([ADR-07](#adr-07--una-rama-issue_m_-es-solo-del-issue-m)).

## ADR-16 · git-clone.sh hace un clon normal en la rama de desarrollo

**Contexto:** `git-manager.sh` y los skills de issues necesitan una carpeta principal con ficheros y en la rama de
desarrollo, y la carpeta principal es siempre el clon.
**Decisión:** un clon normal en `<repositorio>/<rama>`, con `ramaPrincipalDesarrollo` si está en `origin` y, si no,
con la rama por defecto. Las demás ramas son worktrees a su lado. Una rama con `/` se rechaza.
**Alternativas descartadas:**
- *Repositorio bare en `.bare` y todas las ramas en worktrees*: `git-manager.sh` no funciona sin carpeta principal,
  hay herramientas que no lo entienden y necesita configurar a mano el fichero `.git`, `remote.origin.fetch` y el
  upstream. A cambio solo se ganaba poder borrar la carpeta de la rama principal.
- *El clon en `main` y `develop` como worktree*: `do-git-issue-create` y `do-git-issue-close` se paran,
  `do-git-commit` toma `develop` por la rama de un issue y `close` no la avanza.
- *Clonar siempre la rama por defecto*: con `main` y `develop`, los skills no funcionarían nada más clonar.
- *Cambiar la `/` por `_` en la carpeta*: dejaría de llamarse como la rama.
- *Anidar las carpetas de una rama con `/`*: los worktrees acabarían dentro de `release/`.

**Consecuencias:** la carpeta del clon no se puede borrar sin perder el repositorio. Si `agents.config.json` no está
en la rama por defecto, se clona esa.
