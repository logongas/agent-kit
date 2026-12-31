---
description: Qué es git-manager/ (git-manager.sh, el git de las ramas de issue, solo git y sin forzar nada), qué es git-clone.sh (clona en la rama de desarrollo, con una carpeta por rama, y sus códigos de salida) y cómo está hecho lo común - un fichero por subcomando en lib/, opciones globales, rama base y códigos de salida, cómo se lanza git (entorno, token por GIT_CONFIG_*, fetch con refspec explícito), cómo se encuentra el worktree de un issue, cómo se sube una rama y se clasifican los errores de push, qué skills do-git-* la usan, qué dependen de ella y qué pone do-git-issue-create en el worktree, qué hay que respetar al tocarlo, cómo lo enlaza el instalador y qué no se ha comprobado.
---

# Arquitectura de git-manager/

`/git-manager/git-manager.sh` hace el git de las ramas de issue, cada una en su worktree: crearlas, traerles lo que
otro haya subido a ellas, traerles la rama base, subirlas, juntarlas en la rama base con un squash y borrarlas. Es **solo git**: no sabe nada de
GitHub ni de GitLab, ni de quien la llama, y no decide nada en un conflicto ([ADR-01 y ADR-02](ADR.md)). La usan
los [skills de issues](#quién-la-usa).

```
git-manager/
├── git-manager.sh   la orden: carga lib/, la ayuda general y el case de subcomandos
├── git-clone.sh     otra orden: clona un repositorio con una carpeta por rama
├── lib/common.sh    lo que comparten los subcomandos y git-clone.sh: opciones, git, token, worktrees, push, conflictos, JSON
├── lib/<sub>.sh     un fichero por subcomando (start, status, pull, update, push, close, remove), con su ayuda
├── lib/clone.sh     el trabajo de git-clone.sh
└── tests/           repositorios git de verdad, sin red (ver pruebas.md)
```

Qué hace cada subcomando por dentro está en [git-manager.md](git-manager.md), y las palabras con un sentido
propio, en [glosario.md](glosario.md). **El contrato** para quien la llama son
esas dos páginas y `git-manager.sh SUBCOMANDO --help` (o `git-manager.sh help SUBCOMANDO`).

El instalador del kit enlaza siempre las dos órdenes en `~/.local/bin` (`instalar_git_manager` en
`/lib/agent-kit-install.py`), sin opción ni entrada en `agents.config.json`, y en Windows solo los enlaces para
Git Bash ([ADR-06](ADR.md)). El instalador exige git y, si falta, para sin tocar nada; solo lo instala él con
`--only-tools`. No comprueba las versiones: las órdenes salen con 5 si falta bash 4 o git 2.38 (por
`git merge-tree --write-tree`).

## git-clone.sh

`/git-manager/git-clone.sh REPOSITORIO` deja un clon normal en `<nombre>/<rama>`, y los worktrees de las demás
ramas van al lado, en `<nombre>/`. No es un subcomando de `git-manager.sh`, que siempre trabaja sobre un repositorio
ya clonado ([ADR-14](ADR.md)). El clon es la carpeta principal de `git-manager.sh` y de los skills de issues, así que
se deja en la rama de desarrollo ([ADR-16](ADR.md)):

```
reservas-api/
├── develop          el clon: la carpeta principal
├── issue_34_login   worktree que crea git-manager.sh start
└── main             worktree opcional (git worktree add ../main main)
```

Su único argumento es una URL o una ruta, como en `git clone`, y `<nombre>` es el del repositorio, sin `.git`. Va con
las credenciales de git de la persona: no tiene `--token` ni usa `GIT_MANAGER_TOKEN`. Escribe la ruta del clon.

| Código | Cuándo |
|---|---|
| 0 | Bien. |
| 1 | Error de git, la carpeta `<nombre>` ya existe (no la toca) o la rama lleva `/`. |
| 2 | Uso incorrecto. |
| 3 | El repositorio no tiene rama por defecto (por ejemplo, está vacío). |
| 4 | Autenticación, permisos o red. |
| 5 | Falta un requisito (bash 4, git 2.38). |

**Qué rama elige** (`clone_switch_to_development`): la `ramaPrincipalDesarrollo` del `agents.config.json` que haya en
la rama por defecto, creada con upstream en `origin/<rama>`. Sin fichero o sin la clave, la rama por defecto; también,
con un aviso, si el valor no es un nombre de rama válido o no está en `origin`. Si `agents.config.json` solo está en
la rama de desarrollo, no se ve, y se clona la de por defecto.

**Una rama con `/` sale con 1** y no deja nada: la carpeta se llama exactamente como la rama.

- La rama no se sabe hasta haber clonado: se clona en `<nombre>/.clone` (ninguna rama puede llamarse así) y se
  renombra.
- La salida de `git clone` se enseña mientras ocurre, así que no pasa por `gmc_call` y no va tachada.
- Un `trap` de salida borra la carpeta si no se ha terminado; solo la que ha creado él.
- No usa las opciones globales ni el token de `common.sh`: `gmc_resolve_token` los saca del `origin` de un
  repositorio que aquí aún no existe.
- Por stdout solo sale la ruta del clon: lo que escribe git va a stderr o no se enseña.
- La clave se lee con `gmc_config_base` y el nombre se valida con `gmc_is_branch_name`, de `common.sh`, las mismas
  que usa `gmc_resolve_base`. La diferencia es que un nombre no válido es allí un error de uso, y aquí un aviso.

## Quién la usa

Los skills [`do-git-issue-create`](/skills/global/do-git-issue-create/SKILL.md),
[`do-git-update`](/skills/global/do-git-update/SKILL.md) y
[`do-git-issue-close`](/skills/global/do-git-issue-close/SKILL.md) hacen con ella el git de las ramas de issue, así
que piden también bash 4 y git 2.38. `do-git-commit` no la usa, y ningún skill lanza `pull`.

Los skills ponen lo que no es git o necesita criterio: crear y cerrar el issue con `gh` o `glab`, el slug, el tipo
y el mensaje del squash, las confirmaciones y resolver los conflictos, con un subagente que solo edita ficheros.
Si `git-manager.sh` no está, se paran y piden lanzar `agent-kit-install.sh --update` (`do-git-issue-create`,
antes de crear el issue, para no dejar uno sin rama). Si falla, no completan a mano con git lo que ha fallado. En
el worktree solo escriben con git, con el OK de la persona, para resolver lo que `update --continue` no puede:
añadir o deshacer los cambios de fuera del conflicto y elegir el commit de un submódulo.

`start` deja en el worktree solo lo que está en git. Lo demás lo pone `do-git-issue-create` después: lanza
`just setup` y copia de la carpeta principal `.claude/settings.local.json` y los enlaces de los skills y agentes de
grupo (`.claude/skills/` y `.claude/agents/`), que apuntan al kit con ruta absoluta. Solo copia los enlaces que el
`.gitignore` del worktree ignora, para no dejar ficheros sin seguimiento; de los demás avisa, porque falta commitear
el `.gitignore` del proyecto. No pisa nada que ya exista.

| Skill | Qué lanza | Qué hay que saber |
|---|---|---|
| `do-git-issue-create` | `start` | La rama sale de `origin/<base>`: los cambios sin commitear y los commits sin subir de la carpeta principal se quedan en ella ([ADR-12](ADR.md)) |
| `do-git-update` | `update`, con `--continue` y `--abort` | Solo en el worktree de un issue. En otra rama de issue y en la rama base (un rebase sobre `origin`, en la carpeta principal) hace el git él mismo, porque `git-manager.sh` no las encontraría. En el worktree de un issue trae además, si es un avance rápido, lo que `origin/<rama>` tenga de más; en la otra rama de issue eso lo para |
| `do-git-issue-close` | `status`, `update`, `close`, `start` si la rama del issue solo está en `origin` (las de agent-cloud) y, si no hay nada que fusionar, `remove` | No guarda ni toca los cambios sin commitear de la carpeta principal; su rama base solo avanza si está limpia y es un avance rápido, y sus commits sin subir no entran en el squash ni se suben. Con 11 o 12 repite `update` y `close` una sola vez. Antes de `update` mira si el squash ya está publicado, porque con la base recién fusionada `close` ya no lo reconocería ([ADR-09](ADR.md)). El issue solo se cierra si su trabajo está en `origin/<base>` o si, sin nada que fusionar, la persona lo pide |

**Al cambiar la orden**, los skills deciden por el código de salida, por los campos del JSON y, en varios casos,
por el texto de un error o de un aviso (`no worktree for issue`, `half done`, `is not pushed`,
`would write over ignored files`, `has moved in origin`, `is not updated`, `left as in`...): se revisan sus
`SKILL.md`, que no tienen tests. `funcionamiento.md` y `agentes/resolver-conflictos.md` son iguales en los cuatro
skills `do-git-*` y se cambian a la vez.

## Forma común

- `git-manager.sh SUBCOMANDO [argumentos] [opciones]`, como las órdenes de [github/](../github/arquitectura.md).
  Las opciones globales (`--repo`, `--base`, `--token`, `--json`, `-h`) valen en cualquier posición, como
  `--opción valor` o `--opción=valor`; ayuda y
  mensajes en inglés, y los errores a stderr como `git-manager.sh: error: ...`. La ayuda no necesita
  repositorio.
- **Carpeta principal**: la primera entrada de `git worktree list` del repositorio de `--repo` o de la carpeta
  actual, así que se puede lanzar desde un worktree. Su nombre da igual: puede ser el del repositorio o, con
  `git-clone.sh`, el de su rama. Un repositorio desnudo es código 3.
- **Rama base**: `--base`; si no, `ramaPrincipalDesarrollo` del `agents.config.json` de la carpeta principal; si
  no, `develop`. Se lee con `sed`, así que la clave tiene que estar en una línea.
- **Códigos de salida** (constantes `GMC_E_*`):

  | Código | Cuándo |
  |---|---|
  | 0 | Bien. |
  | 1 | Error de git no clasificado (también, un push que rechaza el servidor o un hook). |
  | 2 | Uso incorrecto (también, varios worktrees para un issue). |
  | 3 | No existe (repositorio, `origin`, rama base, worktree del issue). |
  | 4 | Autenticación, permisos o no se llega a `origin`. |
  | 5 | Falta un requisito. |
  | 10 | Hay conflictos. |
  | 11 | La rama base no está dentro del issue. |
  | 12 | `origin` se ha movido (push rechazado, o la rama remota tiene commits que no están en local). |
  | 13 | La verificación ha fallado. |
  | 14 | No hay nada que fusionar. |
  | 15 | El worktree no está limpio, o se escribiría encima de ficheros ignorados. |
  | 16 | El squash ya está publicado pero no es igual que el issue. |

## Al tocar `lib/`

- Todo lo público empieza por `gmc_` (funciones) o `GMC_` (variables). La cabecera de `common.sh` tiene el
  esquema de una orden.
- **Lo que comparten dos subcomandos va en `common.sh`**, como `gmc_require_no_overwrite`: `pull` y `update` salen
  con 15 antes de que un merge pise ficheros ignorados.
- **Las funciones de `common.sh` no dependen de `set -e`**, para que sirvan dentro de un `if` o tras `||`. Dentro
  de `$(...)`, un `gmc_die` solo sale del subshell. Con `set -u` y bash anterior a 4.4, un array que puede estar
  vacío se expande como `${arr[@]+"${arr[@]}"}`.
- **Toda llamada a git pasa por `gmc_git`** (directa o por `gmc_call`, `gmc_run`, `gmc_remote`...), que es lo
  que pone el idioma y el token. Su stderr no va tachado: lo que acabe en un mensaje sale de `gmc_call`.
- **Un fallo de git nunca es una respuesta**: ni una lista vacía ni un merge limpio. `merge-tree` con código 1
  solo son conflictos si ha escrito el árbol y los ficheros.
- **La configuración de la persona no cambia el resultado.** Las listas de ficheros salen de órdenes de fontanería
  (`diff-tree`, `ls-files`), los merges anulan `rerere` y `mergeoptions`, y los rangos de los caracteres se
  escriben enteros porque en un locale UTF-8 casan otros.
- Los códigos que se leen de mensajes de git dependen de `LC_ALL=C`.

## Entorno de git

Al arrancar, `common.sh` quita las variables heredadas que apuntarían a otro repositorio (`GIT_DIR`,
`GIT_WORK_TREE`, `GIT_INDEX_FILE`...), por si la orden se lanza desde un hook o un alias. Las de configuración
(`GIT_CONFIG_COUNT` y compañía) se conservan, porque pueden llevar las credenciales de quien llama. Cada git va
con `LC_ALL=C`.

### Token

`--token`, o `GIT_MANAGER_TOKEN`, o nada (las credenciales de git de la persona). Mejor la variable: `--token` se ve
con `ps`. La variable se quita del
entorno al arrancar para que no la herede ningún hijo. Con un `origin` HTTP o HTTPS, `gmc_git` pone, solo en el
entorno de esa llamada ([ADR-04](ADR.md)):

- en `GIT_CONFIG_*`, `http.<esquema>://<host>/.extraheader`, primero vacío (anula las cabeceras configuradas) y luego
  `Authorization: Basic base64(<usuario>:<token>)`, con el usuario `x-access-token` o, si el host contiene
  `gitlab`, `oauth2`;
- `credential.helper` vacío, `GIT_ASKPASS` vacío y `GIT_TERMINAL_PROMPT=0`: si el token no vale, falla con 4.

Con un `origin` por SSH el token no se usa y se avisa. El token no va en argumentos ni en ficheros, y todo mensaje
pasa por `gmc_redact`, que cambia por `***` el token, la cabecera y las credenciales de cualquier URL.

**Lo que git lanza hereda la cabecera**: los hooks locales (`pre-push`, `commit-msg`, `pre-commit`, `post-checkout`,
`post-merge`...), los filtros y los merge drivers la ven en `GIT_CONFIG_*`, y de ella sale el token con decodificar
base64. Las órdenes de git que lancen ellos usan también el token con el host de `origin`, y no los credential helpers
de la persona. Por eso, con token, git-manager se usa **solo en repositorios en cuyos hooks se confíe**. La orden de `close --verificar` no la recibe, porque no la lanza git.

## fetch

`gmc_fetch` usa el refspec explícito `+refs/heads/*:refs/remotes/origin/*` con `--prune`. Con el del clon, en uno
que solo sigue una rama (`--single-branch`), `origin/<base>` o la rama del issue se quedarían atrasadas o no
existirían, y `status` diría `base_dentro` de una base vieja. El `+` solo actualiza las copias locales de
`origin`.

Por lo mismo, el upstream se escribe en la configuración (`gmc_set_upstream`) y no con
`branch --set-upstream-to`, que falla si el refspec del clon no cubre la rama.

## Nunca se fuerza

No hay `--force`, `--force-with-lease`, `+refspec` en un push, `rebase`, `reset --hard` ni `switch -C`
([ADR-02](ADR.md)). Lo único forzado es quitar el worktree temporal de `close`, que es una copia de usar y
tirar. La rama local del issue se borra con `update-ref -d` sobre el SHA que se ha comprobado, así que un commit
que llegue mientras tanto hace fallar el borrado en vez de perderse.

## El worktree de un issue

`start` lo crea al lado de la carpeta principal (o en `--carpeta`) y lo llama exactamente como su rama,
`issue_<N>_<slug>` ([ADR-15](ADR.md)). Para encontrarlo no se cuenta con ese nombre:
`gmc_find_worktree N` mira todos los worktrees menos la carpeta principal: vale el que tiene `N` como número
suelto (sin dígitos pegados) en el nombre de la carpeta **y** en el de la rama, salvo que la rama sea
`issue_M_...` con otro `M` ([ADR-07](ADR.md)). Con varios, código 2 y los lista.

## Subir una rama

`gmc_push` pregunta a `origin` con `ls-remote`, no envía nada si ya tiene ese commit y sube
`<rama>:refs/heads/<rama>` desde el worktree de la rama, si lo tiene ([ADR-11](ADR.md)).

El código de un push fallido sale de su stderr (`gmc_push_code`), que se lee **línea a línea** para que lo que
escriba un hook no pase por un mensaje de git: `! [remote rejected]` es 1; `! [rejected]` con
`non-fast-forward` o `fetch first` es 12, igual que `cannot lock ref ... but expected` (otro ha subido a la
vez); para lo demás solo cuentan las líneas `fatal:` y `error: RPC failed`, que dan 4 si son de red o de
autenticación (`gmc_remote_code`) y 1 si no, como cuando falla un hook `pre-push` local. El mensaje de un rechazo del
servidor (una rama protegida o un hook) lleva sus líneas `remote:`.

## Sin comprobar

- Windows con Git Bash.
- Un git 2.38, la versión mínima que se admite.
- Un `origin` por SSH de verdad.
- El token contra un GitLab de verdad; en particular, que acepte `oauth2` como usuario. Contra GitHub está
  comprobado ([pruebas.md](pruebas.md#contra-github-de-verdad-e2esh)), salvo leer un repositorio privado.
