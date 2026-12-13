---
description: Cómo saca snapshot.py la foto inicial del proyecto en un repositorio git bare aparte (alternates al .git del proyecto, info/exclude copiado, índice propio, exclusión de --output, git sin variables GIT_* y con LC_ALL=C, carpeta borrada siempre, o por la limpieza de una ejecución huérfana) y cómo se escribe changes.patch y se cuenta files_changed; qué pasa si falla, de dónde salen git_branch y git_commit, cómo se listan los commits de --git rw sin ejecutar nada de la configuración del repositorio, y qué límites conoce.
---

# La foto y `changes.patch`

`changes.patch` dice qué cambió el agente en el proyecto: la diferencia entre el proyecto al empezar y al acabar.
Para tener «al empezar» (con los cambios sin commitear que ya hubiera, que `HEAD` no incluye) se saca una foto del
proyecto antes de crear la VM, y otra al acabar. `/agent-sandbox/lib/agent_sandbox/snapshot.py` lo hace **sin escribir
nada en el `.git` del proyecto** y también en una carpeta que no es git
([ADR-07](../ADR.md#adr-07--la-foto-de-changespatch-en-un-repositorio-aparte)). Qué se escribe y cuándo vale
`null`, en [contrato](../contrato.md#changespatch); lo medido de git, en
[comportamiento](../comportamiento.md#la-foto-para-changespatch).

## La foto inicial

`Snapshot.take_initial(ctx)` se llama antes de `vm.create()`, dentro de la ventana interrumpible
([`Execution`](execution.md)). Crea un repositorio propio de la ejecución, fuera del proyecto:

- **Dónde**: `${XDG_STATE_HOME:-~/.local/state}/agent-sandbox/snapshots/<AAAAMMDDTHHMMSS>-<pid>-<azar>/`. El nombre
  con la fecha y el pid sirve para reconocer los restos de una ejecución que murió sin borrar su foto (SIGKILL, se
  apagó la máquina): los borra la limpieza de una ejecución huérfana (`snapshot.remove_snapshots_of_pid`, ver
  [registro](registro.md#cómo-se-limpia)), pero solo si ese pid ya no vive, para no tocar la foto de otro proceso
  que haya reutilizado el pid.
- **Cómo**: `git init --bare -q --template=` (sin plantilla: ni hooks ni ficheros de ejemplo).
- **Si el proyecto es git**: `objects/info/alternates` apunta a los objetos del proyecto
  (`git rev-parse --git-common-dir`, y `/objects`: en un worktree, los del repositorio principal). Así los objetos
  que ya existen no se duplican y los nuevos se escriben en el repositorio aparte. Se copia también su
  `info/exclude` (`git rev-parse --git-path info/exclude`, que en un worktree da el del repositorio principal) al
  del repositorio aparte, para que se respete.
- **Qué entra**: `git add -A -- . ':(exclude,literal)<ruta>'` con `GIT_DIR=<foto>`, `GIT_WORK_TREE=<proyecto>` y
  `GIT_INDEX_FILE=<foto>/index`, y `git write-tree`. Da el árbol inicial: el proyecto tal como está al arrancar
  (con sus cambios sin commitear y sus ficheros nuevos, no `HEAD`), respetando los `.gitignore` y el `info/exclude`.
  Se pasa `-c core.safecrlf=false` para que un `core.safecrlf` global no haga fallar el `add` por un fichero con finales de línea mezclados.
- **Qué no entra**: la carpeta de resultados (`--output`) si está dentro del proyecto, y la carpeta de las fotos si
  la carpeta de estado está dentro del proyecto (alguien trabajando en su `$HOME`). Van con `:(exclude,literal)`,
  que no interpreta como patrón un nombre con `*` o `[`.
- **El entorno de git**: el del proceso sin ninguna variable `GIT_*` heredada (un `GIT_DIR` de fuera cambiaría de
  repositorio) y con `LC_ALL=C`. Límite de 60 s para lo normal y de 1 hora para `add` y `diff`, que en un proyecto
  grande pueden tardar.

## La foto final y el patch

Al acabar (`snap.finish()`, desde la fase `ARTIFACTS` de [`Execution`](execution.md), con la VM ya borrada):

1. Se hace otra vez el `git add -A` y el `write-tree` con **el mismo índice**, lo que acelera el segundo `add`
   (solo mira lo que cambió), y se obtiene el árbol final.
2. `git diff --name-only -z --no-renames <árbol0> <árbol1>` da los ficheros cambiados: `files_changed` es cuántos
   son. `--no-renames`: un fichero movido son un borrado y un alta (cuenta 2), porque se cuentan ficheros del patch,
   no emparejamientos.
3. `git diff --binary --no-renames --no-ext-diff --no-textconv --no-color --src-prefix=a/ --dst-prefix=b/
   <árbol0> <árbol1>` se escribe en `changes.patch`, de forma atómica (un temporal en la misma carpeta y
   `os.replace`): nunca queda un patch a medias. Los prefijos `a/` y `b/` son fijos: no dependen de la configuración de git de
   la persona (`diff.noprefix`, `diff.mnemonicPrefix`). Sin cambios, el fichero queda
   vacío y `files_changed` es 0.

La carpeta de la foto se borra siempre (`cleanup()`, idempotente y sin lanzar), también con Ctrl+C y si falla
escribir `result.json`. Si el vigilante muere sin poder borrarla, la borra quien limpie su ejecución huérfana.

## Si falla

Cualquier fallo (no hay git en el `PATH`, un fichero ilegible, el disco, un límite de tiempo) es una
`SnapshotError`, y la ejecución sigue sin tumbarse:

- si falla la foto inicial, no hay patch: no se escribe `changes.patch`, `files_changed` queda `null`, y se avisa
  por stderr y en `error` de `result.json`;
- si falla el patch final, lo mismo: sin `changes.patch`, `files_changed` `null`, aviso y nota en `error`.

En los dos casos el estado de la ejecución no cambia. Un Ctrl+C no se convierte en `SnapshotError`: se borra la
carpeta de la foto y la interrupción sigue ([señales](execution.md#ctrlc-y-las-señales)).

## `git_branch` y `git_commit`

`result.json` lleva la rama y el commit de `HEAD` **al empezar**: los saca la foto inicial
(`Snapshot.git_branch` y `git_commit`) o, si no hubo foto, `git_info(project)` al final. `git_branch` es `null`
con `HEAD` separado, y los dos son `null` sin git o sin commits. `git_info` nunca lanza. Con `--git rw` y sin foto,
`git_info` se llama antes de lanzar el agente, no al final.

## Los commits de `--git rw`

`git_commits(proyecto, inicio, fin)` da los de `git log inicio..fin`, del más antiguo al más nuevo, o `None` si git no
puede; nunca lanza. Se ejecuta en el host sobre un repositorio en el que el agente ha podido escribir, así que lleva
`--no-show-signature` (para no ejecutar un `gpg.program` configurado) y `--no-replace-objects` (para que una
referencia `replace` no esconda commits).

## Límites conocidos

La foto se hace con `GIT_DIR` en el repositorio aparte, así que no ve la configuración del proyecto:

- No lee la configuración local del proyecto (`.git/config`), solo la global y la del sistema: un `core.excludesFile`
  o un `core.autocrlf` definidos solo en el proyecto no se aplican a la foto.
- Un fichero que ya está commiteado en el proyecto pero que coincide con su `.gitignore` no entra en la foto (la
  foto parte de un índice vacío, no del de `HEAD`), así que sus cambios no salen en el patch.
- Lo ignorado por `.gitignore` (dependencias, compilados) tampoco sale: el patch es lo que un `git add -A` del
  proyecto habría guardado.
