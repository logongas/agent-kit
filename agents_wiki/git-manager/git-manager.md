---
description: Cómo está hecho cada subcomando de git-manager.sh (start, status, pull, update con --continue y --abort, push, close y remove) - su línea de órdenes con ejemplos, sus pasos y en qué orden, lo que escribe con --json y sin él, qué se comprueba antes de crear o borrar nada, cómo se repite uno cortado, cómo reconoce close un squash ya publicado, qué hay que respetar al tocarlos y sus límites conocidos.
---

# git-manager.sh por dentro

Cada subcomando está en `/git-manager/lib/<subcomando>.sh`. Lo común (worktrees, token, push, códigos de salida)
está en [arquitectura.md](arquitectura.md).

## La línea de órdenes

```
git-manager.sh start N SLUG [--carpeta DIR]
git-manager.sh status N [--desde SHA] [--contiene SHA]
git-manager.sh pull N
git-manager.sh update N [--continue | --abort]
git-manager.sh push N
git-manager.sh close N -m MENSAJE [--fichero DESTINO=ORIGEN]... [--verificar ORDEN]
git-manager.sh remove N [--conservar-remota]
```

Un issue, de principio a fin:

```bash
wt=$(git-manager.sh start 12 pantalla_login)        # crea la rama y el worktree
# ... commits en "$wt" ...
git-manager.sh update 12                            # trae la rama base (10: resolver y --continue)
git-manager.sh close 12 -m "feat(#12):Pantalla de login" --verificar "pnpm test"
```

Si `close` sale con 12 porque alguien ha subido antes a la rama base, se lanza `update` y se repite `close`. Desde un
programa, con token y sobre otro repositorio:

```bash
export GIT_MANAGER_TOKEN=ghp_xxx
git-manager.sh status 12 --json --repo ~/proyectos/app --base main
git-manager.sh pull 12 --json --repo ~/proyectos/app
# {"rama":"issue_12_pantalla_login","sha":"<sha>","avanzada":true}
```

## JSON

Una sola línea por ejecución:

| Subcomando | Campos |
|---|---|
| `start` | `rama`, `worktree`, `sha` (`HEAD` del worktree), `creada` (rama nueva desde la base en esta ejecución) |
| `status` | `rama`, `worktree`, `limpio`, `merge_en_curso`, `por_delante`, `por_detras` (`null` si no está en `origin`), `base_dentro`, `conflictos`; según las opciones, `desciende_de`, `contiene` y `bloques` |
| `pull` | `rama`, `sha` (`HEAD` del worktree), `avanzada` (la rama se ha movido en esta ejecución) |
| `update` | `fusionada` (se ha fusionado la base en esta ejecución), `sha`; con código 10, `conflictos` |
| `push` | `rama`, `sha`, `subida` |
| `close` | `squash`, `rama`, `rama_remota_borrada`, `base_local_actualizada`; con código 16, `squash` y `ficheros` |
| `remove` | `rama`, `sha` (en el que estaba la rama local, para recuperarla), `rama_remota_borrada` |

`rama_remota_borrada` dice si la ha borrado esta ejecución.

Sin `--json`: `start` escribe la ruta del worktree; `status`, una línea `campo: valor` por campo (las listas, como
arrays JSON); `pull`, el SHA del `HEAD` del worktree; `update`, qué ha hecho o, con código 10, los ficheros en conflicto,
uno por línea; `push`, `pushed <rama>` o `nothing to push`; `close`, el SHA del commit; y `remove`, `removed <rama>`.

## start

Hace `fetch` y, si el issue ya tiene worktree, no crea nada: como mucho termina el push de un `start` al que le
falló (rama `issue_N_...` que no está en `origin` y nunca se ha subido). Si la carpeta de ese worktree se borró a
mano, lo quita y lo crea otra vez.

El worktree va en `<carpeta que contiene a la principal>/<rama>`, o en `<DIR>/<rama>` con `--carpeta DIR`: se llama
exactamente como la rama ([ADR-15](ADR.md)). Si ya existe algo con ese nombre que no sea una carpeta vacía, sale con 1.

La rama sale, por este orden, de la local (avanzada si va por detrás de `origin`; si han divergido, 12), de la de
`origin` o de `origin/<base>`. Todo lo que puede impedirlo (la rama en uso en otra carpeta, la carpeta del
worktree ocupada) se mira antes de crear nada. Se crea con `--no-track`: diga lo que diga
`branch.autoSetupMerge`, la rama sigue a `origin/issue_N_SLUG` y nunca a la base. Una rama que se subió y la han
borrado de `origin` no se vuelve a subir (se avisa). No toca la carpeta principal.

## status

`fetch` y nada más: mira el `HEAD` del worktree, no lo que hay en `origin`. Si `por_detras` no es 0, en `origin` hay
commits que no están en local y no se han mirado. `limpio` es sin cambios ni ficheros sin seguir. `conflictos` lo
prevé `git merge-tree` sin tocar nada. Un fallo de git (historias sin relación, por ejemplo) es un error, nunca una
lista vacía.

Con `--desde` o `--contiene` comprueba además un conflicto que ha resuelto otro: `desciende_de` (la rama no se ha
reescrito), `contiene` y `bloques` (`fichero:línea` de los bloques de conflicto commiteados). Un bloque es
`<<<<<<< `, una línea exacta `=======` y `>>>>>>> `; un `=======` suelto (el subrayado de un título) no lo es. Se
miran los ficheros cambiados desde `--desde` (todos, si no se da o ese commit no existe) y, si la rama contiene
`--contiene`, se quitan los que están igual que en él, que pueden llevar un bloque a propósito. Los SHA tienen que ser
SHA, completos o abreviados: un nombre de rama o `HEAD` es un error de uso. Un commit que no existe da `false` en
`desciende_de` y `contiene`.

## pull

Trae al worktree los commits que otro haya subido a la rama del issue, solo si es un avance rápido: no fusiona la
base ni sube nada ([ADR-13](ADR.md)). Pasos:

1. Busca el worktree del issue (3 si no hay o falta su carpeta, 2 si hay varios).
2. Con un merge a medias o el worktree sin limpiar, 15.
3. `fetch`.
4. Si la rama no está en `origin` (nunca se subió o la han borrado allí), o la local ya contiene a
   `origin/issue_N_SLUG`, no cambia nada y sale con 0. Una borrada no se vuelve a subir.
5. Si `origin/issue_N_SLUG` contiene a la local, `merge --ff-only` en el worktree, anulando las `mergeoptions` de
   la rama, que podrían convertirlo en un squash. Antes, como en `update`, los ficheros ignorados que pisaría lo
   paran con 15.
6. Si han divergido, 12 sin tocar nada.

Sin `--json` escribe el SHA del `HEAD` del worktree. No necesita que la rama base exista en `origin`.

## update

Exige el worktree limpio, hace `fetch`, avanza la rama con lo que haya de más en `origin/issue_N_SLUG` (si han
divergido, 12) y, si la base no está dentro, `merge --no-edit origin/<base>` y push. Los ficheros ignorados que el
merge pisaría, y que git sustituiría sin avisar, lo paran antes con 15 (`gmc_overwritten`). Con conflictos deja
el merge a medias y sale con 10. Si ya no hay nada que traer, sube lo que falte: es la forma de repetir un push
que falló. Una rama borrada en `origin` no se vuelve a subir (se avisa): para eso está `push N`. Si un hook rechaza el
commit del merge, sale con 1 y el merge se queda a medias, para `--continue` o `--abort`.

Un conflicto se resuelve **editando los ficheros** (o borrándolos), sin `git add`.

**`--continue`** comprueba todo antes de tocar el índice. No hace `fetch`. Sin un merge a medias sale con 2, como
`--abort`.

- Los ficheros en conflicto son los que siguen sin resolver y los ya resueltos con `add` o `rm`
  (`ls-files --unmerged` y `--resolve-undo`).
- En cada uno no puede quedar un bloque, ni la primera o la última marca suelta de este merge, con el tamaño de
  `conflict-marker-size` (código 10). Uno idéntico a uno de los dos lados no tiene restos.
- Un submódulo en conflicto no se resuelve editando (10): su commit se pone en el índice con
  `git update-index --cacheinfo 160000,SHA,RUTA`, después de sacar ese commit en el submódulo si está
  inicializado. En un worktree recién creado por `start` no lo está, y `git add` sale con 128.
- Cambios o ficheros nuevos fuera de esos, código 15 ([ADR-08](ADR.md)).
- Avisa de cada fichero que queda como uno de los dos lados, o borrado, o que solo tenía un lado, para que nada se
  pierda sin decirlo.
- Los añade con `update-index`, porque `add` rechaza las rutas que nombra `.gitignore`, y commitea con
  `--cleanup=strip`, que quita las líneas `# Conflicts:`.

**`--abort`** es `merge --abort`. git lo rechaza si se editó un fichero que trajo el merge sin conflicto: esas
ediciones son parte de la solución, así que se descartan (avisando) y se repite. Los cambios en ficheros ajenos al
merge se quedan.

## push

Solo necesita la rama: vale aunque la carpeta del worktree falte, y no hace `fetch`. Una rama que no está en
`origin` se crea, también si la habían borrado allí.

## close

Sube el trabajo como un commit sobre la base y recoge todo ([ADR-03](ADR.md)). Con worktree:

1. Comprueba que está limpio y sin merge a medias (15) y hace `fetch`.
2. Busca el squash ya publicado. **Va antes de todo lo demás**: publicado el squash, `origin/<base>` deja de estar
   dentro de la rama y la comprobación del paso 4 daría 11. Si lo encuentra, salta al paso 7.
3. Sube la rama (12 si `origin` tiene commits que no están en local) y vuelve a hacer `fetch`.
4. La base tiene que estar dentro (11).
5. En un worktree temporal desacoplado en `origin/<base>`, `merge --squash`, los `--fichero` y el commit con los
   hooks del repositorio (14 si no hay nada). El commit va con `--cleanup=whitespace` para que el mensaje se pueda
   reconocer diga lo que diga `commit.cleanup`.
6. `--verificar` (13 si falla) y push **por el SHA** del commit: lo que la verificación haga allí no se sube. Si lo
   rechazan porque alguien ha subido antes, 12.
7. El squash y la rama solo pueden diferir en los `--fichero` (16). En la ejecución que publica, además, la rama
   no puede haber cambiado desde lo que se juntó, ni siquiera en un `--fichero` (16).
8. Con el worktree otra vez limpio y en el commit comprobado (15, sin borrar nada), borra la rama de `origin` si `ls-remote` da el SHA comprobado (si se ha movido, o el servidor no deja, avisa y
   la deja), quita el worktree y borra la rama local.
9. Si la carpeta principal está en la base y limpia, `merge --ff-only`; si no, avisa. No es un error.

El worktree temporal se borra con un `trap` al salir por error o por señal; un `SIGKILL` lo deja.

**`--verificar ORDEN`** se lanza con `sh -c` en el worktree temporal, sin entrada y con su salida en stderr. Recibe
`GIT_MANAGER_WORKTREE` (su ruta) y `GIT_MANAGER_SQUASH` (el SHA del commit), y no el token.

**`--fichero DESTINO=ORIGEN`** (repetible) mete en el commit el fichero `ORIGEN`, relativo a la carpeta actual, como
`DESTINO`, relativo al repositorio, aunque `.gitignore` lo ignore.

**Los `--fichero`** se comprueban en tres momentos. Al leer las opciones, el destino no puede ser absoluto,
salirse del repositorio ni llevar `.git` (tampoco como lo leería Windows) (2); antes de subir nada, cada origen tiene que
poder leerse (3); y al copiarlo en el worktree temporal, con la rama ya subida, no puede pasar por un enlace
simbólico ni un submódulo (2).

### El squash ya publicado

Es un commit de `origin/<base>` que no está en la rama, con el mismo mensaje, un solo padre que la rama ya tiene,
algún cambio y los mismos ficheros que la rama salvo los `--fichero` ([ADR-09](ADR.md)). Por eso `close` se
repite con el mismo `-m` y los mismos `--fichero`.

**Sin worktree** (cortado después de quitarlo) busca entre las ramas locales con el número del issue, que no estén
en uso y que se habían subido, la que tenga su squash publicado. Una sin publicar no se toca (3); varias, 2.
Cuando ya no queda ni la rama, sale con 3.

### Límites

- Al repetir `close` tras un corte, **un commit posterior que solo cambie un destino de `--fichero` se da por
  publicado y se pierde**.
- Si un hook `commit-msg` cambia el mensaje, al repetir no se encuentra: sale con 11 y no se borra nada. Tras un
  `update`, `close` sale con 14 y queda `remove`.
- El borrado de la rama remota no lleva lease (sería forzar): un push que caiga entre el `ls-remote` y el borrado
  se perdería. Vale también para `remove`.

## remove

Descarta el trabajo, también los commits que no estén en otro sitio. Antes de borrar nada comprueba que la rama no
es la base (2), que no está en uso en otra carpeta, tampoco a medias de un rebase o un bisect (1), que el worktree
está limpio (15) y que `origin` no tiene commits que no estén en local (12, que se vuelve a preguntar después de
quitar el worktree). Borra por este orden: worktree, rama de `origin` y rama local ([ADR-10](ADR.md)). Sin
worktree, para repetirlo, busca la rama local `issue_N_...` que se había subido: con varias, 2, y si no hay ninguna,
también porque ya esté todo borrado, 3; una que nunca se ha subido no se toca. Si el servidor no deja borrar la rama
de `origin`, sale con 1 y la local se queda; que ya no exista allí no es un error. Los ficheros ignorados se van con el
worktree. Con `--conservar-remota` no conecta con `origin`.

Antes de quitar un worktree, `close` y `remove` miran ellos si está limpio (`gmc_require_removable`): con
`status.showUntrackedFiles=no`, `git worktree remove` borra sin avisar los ficheros sin seguir. Un worktree que ha
perdido su fichero `.git` es código 15, porque git miraría el repositorio de más arriba.
