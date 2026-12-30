# git-manager

`git-manager.sh` hace el git de las ramas de issue, cada una en su worktree: crearlas, traerles la rama
base, subirlas, juntarlas en la rama base con un squash y borrarlas.

Es **genérica** y **solo de git**: no sabe nada de GitHub ni de GitLab (los issues los crea y cierra quien
la llama) ni de quien la llama. **Nunca fuerza** (ni `--force`, ni `+refspec`, ni rebase de lo publicado) y
no decide nada en un conflicto: lo deja a medias para quien llama.

En la misma carpeta está [`git-clone.sh`](#git-clonesh), que clona un repositorio con una carpeta por rama.

## Requisitos

- bash 4 o posterior.
- git 2.38 o posterior (por `git merge-tree --write-tree`).
- Un remoto `origin`.

Si falta bash o git, o son antiguos, sale con el código 5.

## Instalación

No hay que hacer nada aparte: `agent-kit-install.sh` enlaza siempre las dos órdenes en `~/.local/bin`, también con
`--solo-global` y desde el hook `post-merge` del kit, sin ninguna opción ni entrada en
`agents.config.json`. En Windows no tienen `.cmd`: son de bash y se usan desde Git Bash.

## Cómo se lanza

```bash
git-manager.sh SUBCOMANDO [argumentos] [opciones]
git-manager.sh SUBCOMANDO --help      # o: git-manager.sh help SUBCOMANDO
```

La ayuda de cada subcomando es la referencia de sus opciones y de los campos de su salida JSON.

## Opciones globales

Valen en cualquier posición, como `--opción valor` o `--opción=valor`.

| Opción | Qué hace |
|---|---|
| `--repo DIR` | La carpeta principal del repositorio. Por defecto, la del directorio actual (la primera de `git worktree list`), así que vale lanzarla desde un worktree. |
| `--base RAMA` | La rama base. Por defecto, `ramaPrincipalDesarrollo` del `agents.config.json` de la carpeta principal y, si no está, `develop`. |
| `--token T` | El token para un `origin` por HTTP o HTTPS. También en la variable `GIT_MANAGER_TOKEN`. |
| `--json` | La salida, en JSON y en una sola línea. |
| `-h`, `--help` | La ayuda. |

## Token

Por orden de preferencia: `--token`, `GIT_MANAGER_TOKEN` y, sin ninguno, las credenciales de git de la
persona. Mejor la variable: con `--token` se ve con `ps`.

Con token, git recibe la cabecera de autorización para el host de `origin` solo en su entorno
(`GIT_CONFIG_*`): git-manager no la escribe en `.git/config`, ni en la URL, ni en sus argumentos, y en sus
mensajes sale como `***`. Además no usa ninguna otra credencial: si el token no vale, falla con 4. El usuario de la
cabecera es `x-access-token` (GitHub) o, si el host contiene `gitlab`, `oauth2` (**no comprobado** contra
un GitLab de verdad). Con un `origin` por SSH el token no sirve para nada: se avisa y se usa la clave SSH.

**Los hooks de git locales ven el token.** git pasa su entorno a todo lo que lanza, así que los hooks del
repositorio que disparan las órdenes de git-manager (`pre-push`, `commit-msg`, `pre-commit`,
`post-checkout`, `post-merge`...), y también los filtros y los merge drivers, reciben en `GIT_CONFIG_*` la
cabecera de autorización, de la que se saca el token con decodificar base64. Sus propias órdenes de git
heredan además esa configuración: usan el token con el host de `origin` y no usan los credential helpers de
la persona. Con token, usa git-manager solo en repositorios en cuyos hooks confíes. Lo que no la recibe es
lo que no lanza git, ni la variable `GIT_MANAGER_TOKEN`, que se quita del entorno al arrancar.

## fetch

Los `fetch` traen todas las ramas de `origin` a `origin/*` y borran las que ya no están, también en un clon
que solo sigue una (`--single-branch`): si no, `origin/<base>` o la rama del issue se quedarían atrasadas.

## Ramas y worktrees

La rama de un issue es `issue_<N>_<slug>` y su worktree, una carpeta que se llama exactamente como la rama, al
lado de la carpeta principal (o en la de `--carpeta`). El slug lo da quien llama.

Para encontrar el worktree de un issue vale cualquiera, menos la carpeta principal, que tenga el número `N`
suelto (sin más dígitos pegados) en el nombre de la carpeta **y** en el de la rama: para el 12 valen
`issue_12_login` y `fix-12`, pero no `issue_123_x`. Una rama `issue_M_...` es solo del issue `M`, aunque su
slug lleve otros números: `issue_5_java_21` no es del 21. Si no hay ninguno, código 3; si hay varios, código
2 y los lista.

## Subcomandos

| Subcomando | Qué hace |
|---|---|
| `start N SLUG [--carpeta DIR]` | Crea la rama `issue_N_SLUG` desde `origin/<base>` (o usa la que ya existe), su worktree (en `DIR` o junto a la carpeta principal) y la sube. Si el issue ya tiene worktree no hace nada. Ver «start». |
| `status N [--desde SHA] [--contiene SHA]` | Cómo está la rama: limpia, merge a medias, commits por delante y por detrás, si tiene dentro la base y qué conflictos habría. Con `--desde` o `--contiene`, además comprueba la historia y los bloques de conflicto que quedan. Ver «status». |
| `pull N` | Trae a la rama los commits de `origin/issue_N_SLUG`, solo si es un avance rápido. No fusiona la base ni sube nada. Ver «pull». |
| `update N` | Fusiona `origin/<base>` en la rama y la sube. Con conflictos, deja el merge a medias y sale con 10. Ver «update». |
| `update N --continue` / `--abort` | Termina el merge a medias (comprueba que no quedan bloques de conflicto, commit y push) o lo deshace. |
| `push N` | Sube la rama del issue, sin forzar. Ver «push». |
| `close N -m MENSAJE [--fichero DESTINO=ORIGEN]... [--verificar ORDEN]` | Junta la rama en un commit sobre `origin/<base>`, lo sube y borra el worktree y las ramas. Exige que la base esté dentro del issue. Se puede repetir. |
| `remove N [--conservar-remota]` | Descarta el trabajo del issue: borra el worktree, la rama local y, salvo con `--conservar-remota`, la de `origin`. Ver «remove». |

Todo push de la rama de un issue (en `start`, `update`, `push` y `close`, también el que la borra) se lanza
desde su worktree, si lo tiene, y el del commit de `close`, desde su worktree temporal (`remove` borra la rama de
`origin` cuando ya ha quitado el worktree, así que lo hace desde la carpeta principal). Así un hook
`pre-push`, también con un `core.hooksPath` relativo (husky), actúa sobre el código que se sube y no sobre la
carpeta principal.

## start

Escribe la ruta del worktree; con `--json`, `{rama, worktree, sha, creada}`, donde `creada` dice si la rama es
nueva (hecha desde la base en esta ejecución). La rama sigue siempre a `origin/issue_N_SLUG`, nunca a la base.

- Si la rama está en `origin`, se usa. Una rama local atrasada se avanza; si han divergido, código 12.
- Si solo está en local, se usa y se sube, salvo que ya se hubiera subido y la hayan borrado de `origin`: entonces
  avisa y no la sube.
- Si el issue ya tiene worktree no hace nada. Si su carpeta se borró a mano, lo vuelve a crear.
- Si la carpeta del worktree ya existe y no está vacía, código 1 y no crea nada.
- Si falla el push, el worktree y la rama se quedan: al repetir `start` se termina de subir.

## status

Hace `fetch` y no cambia nada más. Mira el `HEAD` del worktree, no lo que hay en `origin`: si
`por_detras` no es 0, en `origin` hay commits que aún no están en local y no se han mirado.

En texto, una línea `campo: valor` por campo (las listas, como arrays JSON); con `--json`:

| Campo | Qué dice |
|---|---|
| `rama`, `worktree` | La rama del issue y su carpeta. |
| `limpio` | No hay cambios ni ficheros sin seguir. |
| `merge_en_curso` | Hay un merge a medias. |
| `por_delante`, `por_detras` | Commits respecto a `origin/<rama>`; `null` si no está en `origin`. |
| `base_dentro` | `origin/<base>` está dentro de la rama. |
| `conflictos` | Ficheros que chocarían al fusionar `origin/<base>` (`git merge-tree`); `[]` si ninguno. |
| `desciende_de` | Solo con `--desde SHA`: el commit existe y es ancestro de `HEAD` (la rama no se ha reescrito). |
| `contiene` | Solo con `--contiene SHA`: el commit existe y está dentro de la rama. |
| `bloques` | Solo con alguna de las dos: `fichero:línea` de cada bloque de conflicto que queda en lo commiteado. |

`SHA` es el identificador de un commit, completo o abreviado; con cualquier otra cosa (un nombre de rama,
`HEAD`) sale con 2. Un commit que no existe da `false`.

`bloques` mira los ficheros que han cambiado desde `--desde` y, si la rama contiene `--contiene`, quita los
que están igual que en él: llegan tal cual de allí y pueden llevar un bloque a propósito. Sin `--desde`, o si
ese commit no existe, cuentan todos los ficheros como cambiados.

Un fallo de git (por ejemplo, historias sin relación, que no se pueden fusionar) es un error, nunca una lista
vacía.

## pull

`pull N` trae al worktree los commits que otro haya subido a la rama del issue. El worktree tiene que estar
limpio y sin un merge a medias (código 15). Hace `fetch` y:

1. Si la rama no está en `origin`, o la rama local ya contiene a `origin/issue_N_SLUG`, no cambia nada.
2. Si `origin/issue_N_SLUG` contiene a la local, `git merge --ff-only` en el worktree.
3. Si han divergido, código 12 y no toca nada.

Nunca fusiona la base (para eso está `update`) ni sube nada. Como en `update`, los ficheros ignorados que el
avance pisaría lo paran antes, con código 15.

Escribe el SHA del `HEAD` del worktree; con `--json`, `{rama, sha, avanzada}`, donde `avanzada` dice si la
rama se ha movido en esta ejecución.

## update

El worktree tiene que estar limpio (código 15). Hace `fetch` y:

1. Si `origin/issue_N_SLUG` tiene commits que no están en local, avanza la rama; si han divergido, código 12.
2. Si `origin/<base>` ya está dentro, no hay nada que traer: sube los commits que falten y sale con 0.
3. Si no, `git merge --no-edit origin/<base>` en el worktree y push. Las opciones de la persona que cambian
   un merge (`merge.ff`, `branch.<rama>.mergeoptions`, `rerere`) no se aplican.
4. Con conflictos, deja el merge a medias y sale con 10.

Los ficheros ignorados que el merge pisaría (git los sustituye sin avisar) lo paran antes, con código 15. Si
un hook rechaza el commit del merge, sale con 1 y el merge se queda a medias: `--continue` o `--abort`.

Para resolver un conflicto basta con **editar ficheros** (o borrarlos), sin `git add`. Después,
`update N --continue`:

- Sale con 2 si no hay un merge a medias.
- Sale con 10, y no toca el índice, si en un fichero en conflicto queda un bloque de conflicto (o suelta su
  primera o su última marca). Un fichero que está igual que uno de los dos lados no tiene restos de este
  merge.
- Sale con 15 si hay cambios o ficheros nuevos fuera de los que estaban en conflicto, porque no entrarían en
  el commit: se añaden con `git add` o se deshacen, y se repite.
- Un conflicto de submódulo no se resuelve editando: hay que elegir su commit con
  `git update-index --cacheinfo 160000,SHA,RUTA` (código 10).
- Avisa en stderr de cada fichero en conflicto que no se ha mezclado: el que se queda como uno de los dos
  lados (un binario, un borrado contra un cambio, un renombrado) o el que se borra.
- Hace el commit del merge y el push.

`--abort` deshace el merge y lo que se haya editado para resolverlo. Los cambios en ficheros que el merge no
tocaba se quedan, y lo avisa.

Si el push falla, el commit se queda: al repetir `update N` se sube. Una rama borrada en `origin` no se
vuelve a subir (se avisa); para eso está `push N`.

La salida con `--json` es `{fusionada, sha}` (si se ha fusionado la base en esta ejecución y el `HEAD` del
worktree) y, con código 10, `{conflictos}` (los ficheros).

## push

Sube la rama del issue a la rama del mismo nombre de `origin`, que queda como su upstream. Solo sube commits:
lo que esté sin commitear se queda. Si `origin` ya tiene el último, no envía nada. Una rama que no está en
`origin` se crea, también si la habían borrado allí.

Escribe `pushed <rama>` o `nothing to push`; con `--json`, `{rama, sha, subida}`, donde `sha` es el último
commit de la rama (que `origin` ya tiene) y `subida` dice si se ha enviado en esta ejecución.

Los fallos de un push, aquí y en `start` y `update`, salen según lo que diga git:

| Qué pasa | Código |
|---|---|
| `origin` tiene commits que no están en local (no es un avance rápido, u otro ha subido a la vez). Si la rama solo está atrasada, `update N` los trae. | 12 |
| Lo rechaza el servidor (una rama protegida o un hook). El mensaje lleva sus líneas `remote:`. | 1 |
| Falla un hook `pre-push` local. | 1 |
| Red, autenticación o permisos. | 4 |

## close

`close N -m MENSAJE` junta la rama en un solo commit sobre `origin/<base>`, lo sube y lo recoge todo:

1. El worktree tiene que estar limpio y sin un merge a medias (código 15).
2. Sube la rama del issue. Si `origin` tiene commits que no están en local, código 12.
3. `origin/<base>` tiene que estar dentro de la rama (código 11: `update N` y se repite). Así el squash no
   puede dar conflictos y sus ficheros son los del issue.
4. En un worktree temporal desacoplado en `origin/<base>` hace `merge --squash`, añade los `--fichero` y hace
   el commit con `MENSAJE` (con los hooks del repositorio). Si no hay cambios, código 14.
5. Con `--verificar`, lanza la orden allí. Si falla, código 13 y no sube nada.
6. Sube el commit a la rama base, sin forzar. Si lo rechazan porque alguien ha subido antes, código 12:
   `update N` y se repite `close`.
7. Comprueba que el commit publicado y la rama solo difieren en los `--fichero`. Si no (un hook ha cambiado el
   commit, o se ha commiteado en la rama mientras tanto), código 16 con los ficheros: ya está publicado, no se
   deshace y no se borra nada.
8. Borra la rama de `origin` solo si sigue en el commit comprobado (si se ha movido, o el servidor no deja
   borrarla, avisa y la deja), quita el worktree sin forzar (con ficheros sin seguir, código 15 y no borra
   nada) y borra la rama local.
9. Si la carpeta principal está en la rama base y limpia, la avanza con `merge --ff-only`. Si no, lo avisa y
   no la toca.

Escribe el SHA del commit; con `--json`, `{squash, rama, rama_remota_borrada, base_local_actualizada}`, donde
`rama_remota_borrada` dice si la ha borrado esta ejecución. Con código 16 y `--json`, `{squash, ficheros}`.

- `--fichero DESTINO=ORIGEN` (repetible) mete en el commit el fichero `ORIGEN`, relativo al directorio actual,
  como `DESTINO`, relativo al repositorio, aunque `.gitignore` lo ignore. `DESTINO` no puede ser absoluto,
  llevar `.`, `..` ni `.git`, ni pasar por un enlace simbólico o un submódulo (código 2).
- `--verificar ORDEN` se lanza con `sh -c` en el worktree temporal, con `GIT_MANAGER_WORKTREE` (su ruta) y
  `GIT_MANAGER_SQUASH` (el SHA del commit) en el entorno, sin entrada y con su salida en stderr. No recibe el
  token. Lo que cambie allí, incluidos sus commits, no se sube.
- El worktree temporal se borra al acabar, también con un error o una señal (menos con `SIGKILL`).

**Repetir `close`.** Si se corta, se lanza otra vez con el mismo `-m` y los mismos `--fichero`. Si en
`origin/<base>` hay un commit con ese mensaje, hecho sobre un commit que la rama ya tiene y con los mismos
ficheros que ella (sin contar los `--fichero`), ya está publicado: no publica nada y solo termina de recoger.
Si ya se había quitado el worktree, busca la rama local del issue que `close` había subido y cuyo commit está
publicado; una rama sin publicar no se toca (código 3). Cuando ya no queda ni la rama, sale con 3.

El commit se reconoce por su mensaje: si un hook `commit-msg` lo cambia, al repetir no se encuentra, sale con
11 y no se borra nada (tras un `update N`, `close` sale con 14 y queda `remove N`).

## remove

`remove N` descarta el trabajo del issue, también los commits que no estén en ningún otro sitio:

1. Quita el worktree sin forzar. Con cambios, ficheros sin seguir o un merge a medias, código 15 (los ficheros
   ignorados se van con él).
2. Borra la rama de `origin`, salvo con `--conservar-remota`. Que no exista no es un error.
3. Borra la rama local.

Antes de borrar nada comprueba que:

- La rama de `origin` no tiene commits que no estén en la local (código 12): se perderían sin que nadie los haya
  visto. Con `--conservar-remota` no se mira y ni siquiera se conecta con `origin`.
- La rama no es la base (código 2), ni está en uso en la carpeta principal o en otro worktree, tampoco a medias
  de un rebase o de un bisect (código 1).

Escribe `removed <rama>`; con `--json`, `{rama, sha, rama_remota_borrada}`, donde `sha` es el commit en el que
estaba la rama local (sirve para recuperarla) y `rama_remota_borrada` dice si la ha borrado esta ejecución.

**Repetir `remove`.** Si se corta, o el servidor no deja borrar la rama de `origin` (código 1; se queda la local),
se lanza otra vez. Sin worktree, busca la rama local `issue_N_...` que se había subido (con upstream en `origin`);
una que nunca se ha subido no se toca (código 3), y con varias sale con 2. Cuando ya no queda ninguna, sale
con 3.

## Salida y códigos

Los errores van a stderr, en inglés, empezando por `git-manager.sh: error: `.

| Código | Cuándo |
|---|---|
| 0 | Bien. |
| 1 | Error de git no clasificado. |
| 2 | Uso incorrecto (también, varios worktrees para un issue). |
| 3 | No encontrado (repositorio, `origin`, rama base, worktree del issue). |
| 4 | Autenticación, permisos o no se llega a `origin`. |
| 5 | Falta un requisito. |
| 10 | Hay conflictos. |
| 11 | La rama base no está dentro del issue. |
| 12 | Origin se ha movido: push rechazado, o la rama remota tiene commits que no están en local. |
| 13 | La verificación ha fallado. |
| 14 | No hay nada que fusionar. |
| 15 | El worktree no está limpio. |
| 16 | El squash ya está publicado pero no es igual que el issue. |

## Ejemplos

```bash
wt=$(git-manager.sh start 12 pantalla_login)        # crea la rama y el worktree
# ... commits en "$wt" ...
git-manager.sh update 12                            # trae la rama base (10: resolver y --continue)
git-manager.sh close 12 -m "feat(#12):Pantalla de login" --verificar "pnpm test"
```

```bash
git-manager.sh pull 12 --json    # alguien ha subido commits a la rama: traerlos sin fusionar la base
# {"rama":"issue_12_pantalla_login","sha":"<sha>","avanzada":true}
```

```bash
export GIT_MANAGER_TOKEN=ghp_xxx
git-manager.sh status 12 --json --repo ~/proyectos/app --base main
git-manager.sh remove 12 --conservar-remota
```

Si `close` sale con 12 es que alguien ha subido antes a la rama base: se lanza `update` y se repite `close`.

## git-clone.sh

```bash
git-clone.sh git@github.com:mi-usuario/reservas-api.git
```

Es la forma recomendada de clonar un proyecto que usa el kit. Clona el repositorio en la carpeta actual con una
carpeta por rama: un clon normal en una carpeta que se llama como la rama de desarrollo, dentro de otra que se
llama como el repositorio. Los worktrees de las demás ramas van al lado:

```
reservas-api/
├── develop          <- clon: aquí se crean y se cierran los issues
├── issue_34_login   <- worktree que crea git-manager.sh start
└── main             <- worktree opcional, solo si hace falta
```

- El único argumento es el repositorio, como en `git clone`: una URL o una ruta. La carpeta de fuera se llama como
  él, sin `.git`.
- Si esa carpeta ya existe, no la toca y sale con 1. Si algo falla a medias, borra lo que ha creado.
- Escribe la ruta del clon. El progreso, los avisos y los errores van a stderr.
- Usa las credenciales de git de la persona: no tiene `--token` ni usa `GIT_MANAGER_TOKEN`.

### Qué rama se clona

- La de `ramaPrincipalDesarrollo` del `agents.config.json` que hay en la rama por defecto del repositorio. Queda
  siguiendo a la de `origin`.
- Si no hay `agents.config.json` o no tiene esa clave, la rama por defecto. En un proyecto que solo tiene `main`, el
  clon es `reservas-api/main`.
- Si la rama que dice no es válida o no está en `origin`, avisa y clona también la rama por defecto.
- Si `agents.config.json` está solo en la rama de desarrollo y no en la rama por defecto, no se ve: se clona la rama
  por defecto, sin aviso. Para que se clone la de desarrollo, lleva el fichero a la rama por defecto.
- La carpeta se llama exactamente como la rama, así que no se puede clonar una rama con barras (`release/1`): sale con
  1 y no deja nada creado.

### Las demás ramas

Los worktrees de los issues los crea `git-manager.sh start`. Si hace falta tener también `main`, se añade desde la
carpeta del clon:

```bash
cd reservas-api/develop
git worktree add ../main main
```

La carpeta del clon tiene dentro el repositorio (`.git`) de todos los worktrees: no se puede borrar sin perderlo.

### Códigos de salida de git-clone.sh

| Código | Qué pasa |
|---|---|
| 0 | Bien. |
| 1 | Error de git, la carpeta ya existe o la rama lleva barras. |
| 2 | Uso incorrecto. |
| 3 | El repositorio no tiene rama por defecto (por ejemplo, está vacío). |
| 4 | Autenticación, permisos o red. |
| 5 | Falta un requisito (bash 4, git 2.38). |

## Cómo se prueba

Desde la raíz del kit:

```bash
python3 -m unittest discover -s git-manager/tests
```

Son tests de `unittest`, sin dependencias ni red. Cada uno crea en una carpeta temporal un `origin` desnudo y
un clon con la rama base y lanza la orden como subproceso con el git de verdad, sin leer la configuración de
git de la persona (`tests/gitrepo.py`). Las funciones de `lib/common.sh` que aún no se ven desde un
subcomando se prueban con `tests/driver.sh`, que carga la biblioteca y hace una cosa por ejecución.

### Contra GitHub de verdad

`tests/e2e.sh` es la prueba de punta a punta contra GitHub. No es un test de `unittest` (`discover` no lo
lanza): se lanza a mano, con un repositorio de pruebas en el que se pueda subir y un token que pueda escribir
en él. Sin las dos variables escribe el uso y sale con 0.

```bash
GIT_MANAGER_E2E_REPO=me/test GIT_MANAGER_TOKEN=ghp_xxx git-manager/tests/e2e.sh
```

Crea la rama base temporal `e2e-gm-<marca>` desde la rama por defecto y lo lanza todo con `--base` sobre ella,
así que no toca `develop` ni ningún issue. Las ramas de issue son `issue_999999_e2e_<marca>` y
`issue_999998_e2e_<marca>`. Al acabar, también si falla, borra en `origin` las tres ramas y su carpeta
temporal. Cubre `start`, `push`, `pull`, `update` (con conflictos, `--continue` y `--abort`), `close` (con
`--fichero` y con una verificación que pasa y otra que falla), `remove` y un token falso.

No usa las credenciales de git de la persona (git va con otro `HOME` y sin credential helpers) y comprueba que
el token llega a git por `GIT_CONFIG_*` y no aparece en sus argumentos ni en ningún fichero. La verificación
de `close` se hace en `agent-sandbox.sh exec` si `agent-sandbox.sh setup --check` sale con 0; si no, avisa y
la hace sin sandbox.
