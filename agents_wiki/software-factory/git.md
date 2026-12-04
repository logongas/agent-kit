---
type: tecnico
title: El git del Engine (paquete git)
description: Qué hay que respetar al lanzar git desde el Engine o sus pruebas (nunca con variables GIT_* que elijan repositorio, TestMain con ClearInheritedRepo, sin la configuración de la persona, LC_ALL=C), cómo se clasifican sus errores (ErrLimit, RemoteError) y cómo se comporta de verdad git en lo que condiciona el código.
tags: []
sources:
  - resource: /software-factory/engine/internal/git/
  - resource: /agents_plans/2026-12-03-software-factory-go/arquitectura.md
  - resource: /agents_plans/2026-12-03-software-factory-go/task/task14.md
  - resource: ADR.md
---

# El git del Engine (paquete git)

Qué hace el paquete y por qué (token en el entorno, sin reescribir la historia, la rama de
desarrollo como única rama local) está en arquitectura §3.9, en
[`doc.go`](/software-factory/engine/internal/git/doc.go) y en «Cambios respecto al plan» de
[task14.md](/agents_plans/2026-12-03-software-factory-go/task/task14.md). Aquí va lo que no se ve
ahí.

## Nunca con variables `GIT_*` que elijan el repositorio

`proc` añade `Cmd.Env` a `os.Environ()`, así que cada orden git hereda el entorno del proceso. Con
`GIT_DIR`, `GIT_INDEX_FILE`, `GIT_WORK_TREE`… puestas (las de `git rev-parse --local-env-vars`,
más `GIT_NAMESPACE`), git trabaja en **ese** repositorio y no en el de su carpeta.

- **No se lanzan las pruebas ni el Engine con esas variables**, tampoco para «arreglar» algo del
  git de agent-kit. Un `GIT_DIR=$PWD/../.git GIT_INDEX_FILE=$PWD/../.git/index go test
  ./engine/internal/git/` hizo que los helpers de las pruebas, que lanzan git en carpetas
  temporales, escribieran 18 commits «inicio» en el repositorio de agent-kit y dejaran su índice
  con solo un `README.md`. El árbol de trabajo no se tocó.
- **Si vuelve a pasar**: `git reset -q <último commit bueno>` (mixed: mueve la rama y rehace el
  índice sin tocar el árbol). Mientras no se arregle, **nada de `git clean`**: con ese índice todo
  sale como sin seguimiento y un `git clean -fd` lo borraría.
- **Un paquete nuevo que pruebe con git real** (`factory`, `sandbox`…) lleva un `TestMain` que
  llama a `git.ClearInheritedRepo()` y, si da error, lo escribe en `os.Stderr` y sale con 1 sin
  `m.Run`, como [`main_test.go`](/software-factory/engine/internal/git/main_test.go). `main` tiene
  que llamarla lo primero, antes de lanzar nada. Sin eso `Repo` se niega a lanzar git (ADR-57 de [ADR.md](ADR.md)), pero los
  helpers de las pruebas que lanzan git con `proc` directamente no tienen esa protección.
- El error de `Repo` y lo que se apunte en el log dicen el **nombre** de la variable, nunca su
  valor: un `GIT_CONFIG_PARAMETERS` heredado puede llevar un token.
- `TestInheritedRepoVarsAreGits` compara la lista con la del git instalado: si falla tras
  actualizar git, se añaden las variables nuevas.

## Sin la configuración de la persona

El Engine corre con el usuario de la persona. Cada orden lleva el entorno de `environment` en
[`repo.go`](/software-factory/engine/internal/git/repo.go) para que solo cuenten el `.git/config`
del clon y ese entorno (ADR-56):

- En esta máquina `~/.gitconfig` tiene `credential.helper=store`: si GitHub rechazara el token,
  git subiría con las credenciales de la persona.
- **Al añadir una opción de git que haga falta** (proxy, CA, `core.*`…), va en el entorno de
  `environment` (subiendo `GIT_CONFIG_COUNT`) o en la orden con `-c`, nunca en la configuración
  global. El proxy y la CA ya llegan por el entorno (`https_proxy`, `GIT_SSL_CAINFO`).
- Pide git ≥ 2.32 por `GIT_CONFIG_GLOBAL` (con uno más viejo se ignora sin avisar); la máquina ya
  pide 2.38 por `merge-tree --write-tree`.
- Los helpers de las pruebas (`setupGit`) usan el mismo `environment`: así la configuración de
  quien lanza las pruebas no cambia lo que preparan.

## Errores

- **Límite vencido** (5 min por orden): error que envuelve `git.ErrLimit`, en cualquier orden,
  también `Clone` y `Fetch`. Se mira antes que el texto o el código de salida (ADR-55).
- **`*RemoteError`**: solo en las órdenes que hablan con el remoto, y solo si stderr trae uno de
  los textos de `isRemoteFailure` en
  [`errors.go`](/software-factory/engine/internal/git/errors.go). El código de salida no sirve:
  git sale con 128 casi siempre (ADR-60).
- Un `fetch` de una rama que no existe en el remoto es un error sin clase, no `*RemoteError`.
- **`LC_ALL=C` es obligatoria**: con `LANG=es_ES` git escribe los errores en español y la
  clasificación por texto falla.
- Sin decidir: qué hacer con un error local de git sin clase durante el clon o la limpieza del
  arranque (arquitectura §7, clase 4, no lo dice).

## Cómo se comporta de verdad git

- `~/.config/git/ignore` y `~/.config/git/attributes` se leen **aunque** `GIT_CONFIG_GLOBAL=/dev/null`:
  son el valor por defecto de `core.excludesFile` y `core.attributesFile`, por eso se apagan aparte.
  Con ellos activos, un `git add` de un fichero ignorado falla (importa en los extra de un squash).
- `GIT_TERMINAL_PROMPT=0` no corta `credential.helper`, `GIT_ASKPASS` ni `SSH_ASKPASS`. Con
  `GIT_ASKPASS=` vacía git no prueba `core.askPass` ni `SSH_ASKPASS`.
- `GIT_DIR=` vacía no equivale a quitarla: git la toma como el repositorio y falla.
- `git branch` lista `(HEAD detached at …)` como si fuera una rama: para ver las ramas locales se
  usa `git for-each-ref refs/heads/`.
- `git reset --hard <rev>` da «ambiguous argument» si en la raíz hay un fichero que se llama como
  `rev`: va con `--` detrás.
- `git cat-file -e <rev>:<ruta>` sale con 128 tanto si falta el fichero como si falta `rev`; por
  eso `HasFile` resuelve antes el `rev`.
- `git ls-tree -d <rev> -- p` lista `p` misma; con `p/`, lo que hay dentro.
- `git diff --stat` sin ancho abrevia con `...` las rutas largas (de ahí `--stat=200`), y sin
  `core.quotePath=false` escribe las rutas con acentos entre comillas y con escapes octales.
- Con detección de renombrados, `git diff --name-only` da solo la ruta nueva de un fichero movido
  (ADR-58).

## Pruebas

- Con git real: un bare como «origin» y clones en `t.TempDir()`.
- El límite de 5 min no se provoca con git real: se prueba la función pura `cmdError` con el
  `proc.Result` que da `proc` al vencer (la arquitectura no quiere fakes de `proc`).
- Lo que va en el entorno o en los argumentos se mira con un `git` falso al principio del `PATH`
  que vuelca `$@` y `env` y lanza el de verdad (`fakeGit`).
- Que no se lee la configuración de la persona se prueba con `HOME`, `XDG_CONFIG_HOME` y
  `GIT_ASKPASS` en carpetas temporales y un servidor que responde 401. Hay que poner
  `NO_PROXY=*`: con un proxy el 401 no llegaría y la prueba aprobaría en falso.
