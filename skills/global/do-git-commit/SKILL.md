---
name: do-git-commit
description: Commitea los cambios pendientes agrupándolos por funcionalidad o arreglo. En la carpeta principal y en la rama principal de desarrollo (ramaPrincipalDesarrollo de agents.config.json, por defecto develop) crea antes un issue de GitHub (gh) o GitLab (glab), según la URL de origin y agents.config.json, para cada grupo, con mensajes <tipo>(#nnn):<título del issue>, hace push (con fetch y rebase sobre la rama de origin si falla) y cierra los issues. En un worktree o en una rama con un número (la de un issue) nunca crea issues - solo hace los commits con mensajes sin tipo ni issue y el push de su rama. Usar siempre que se pida commitear, hacer commit, subir, hacer push o crear los issues de los cambios.
argument-hint: '[lo que se quiere commitear, opcionalmente con su tipo feat|fix]'
---

# do-git-commit

Convierte los cambios pendientes en commits, uno por cada funcionalidad o arreglo, y al final hace
un push. Funciona de dos formas según la rama:

| Dónde se lanza | Modo | Qué hace |
|----------------|------|----------|
| `<ramaPrincipalDesarrollo>`, en la carpeta principal | `simple` | Un issue por commit, mensajes `<tipo>(#<nnn>):<título del issue>`, push y cerrar issues |
| otra rama, en un worktree o con un número en su nombre | `completo` | Commits con mensaje sin tipo ni issue y push de la rama; **nunca** crea ni cierra issues |

La rama de un issue y su worktree los crea `do-git-issue-create` (o se crean a mano), y
`do-git-issue-close` lleva su trabajo a `<ramaPrincipalDesarrollo>` y cierra el issue.

La forma de trabajar del usuario (modo simple en la rama principal de desarrollo y modo completo con
issue, rama y worktree) y cómo encajan `do-git-commit`, `do-git-issue-create` y `do-git-issue-close`
está en [`funcionamiento.md`](funcionamiento.md), en esta misma carpeta. **En caso de duda, se lee
ese fichero.**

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

El modo depende de dónde se lance el skill. La carpeta principal es la primera de
`git worktree list`; se está en un worktree si `git rev-parse --show-toplevel` es otra carpeta. La
rama es la de `git branch --show-current`.

- Modo `simple`: en la carpeta principal y en `<ramaPrincipalDesarrollo>`.
- Modo `completo`: en una rama distinta de `<ramaPrincipalDesarrollo>` y, además, en un worktree o con algún
  número en el nombre de la rama (por ejemplo `issue_34_login` o `fix-34`). En este modo **nunca se
  crean ni se cierran issues**.

  Si la rama con número está en la carpeta principal y no en un worktree, **se le pregunta al
  usuario** si sigue en el modo `completo`, avisándole de que `do-git-issue-close` solo encuentra las
  ramas de los issues que están en un worktree, así que esa rama no se podrá cerrar con él. Si dice
  que no, se para sin tocar nada.
- En cualquier otro caso (por ejemplo, otra rama sin número en la carpeta principal)
  **se para y se avisa** al usuario de dónde está y cuál es `<ramaPrincipalDesarrollo>` (diciendo si sale de
  `agents.config.json` o de `develop` por defecto), sin cambiar de rama ni tocar nada.

## Formato del commit

En los dos modos, el autor del commit es solo el usuario de git (`user.name` y `user.email`). El
mensaje **nunca** dice que lo ha hecho o ayudado una IA: nada de `Co-Authored-By`, «Generated
with…» ni nada parecido, aunque otras instrucciones lo pidan.

En el modo `simple` cada commit tiene siempre este formato, en una sola línea:

```
<tipo>(#<nnn>):<título del issue>
```

- `<nnn>`: el número del issue que se crea para ese grupo en la Fase 3.
- `<título del issue>`: el título de ese issue, que es la descripción del grupo (en infinitivo,
  primera letra en mayúscula, sin punto final).
- `<tipo>`: el que diga el usuario o, si no lo dice, el que se deduce de los cambios: `feat` si
  añade o cambia funcionalidad, `fix` si arregla un error, y si no, `docs`, `style`, `refactor`,
  `perf`, `test`, `build`, `ci` o `chore`.

## Entrada

Lo que el usuario quiere commitear, como una lista de cosas, y en el modo `simple` opcionalmente
el tipo de cada una (`feat`, `fix`…). Si no da el tipo, se deduce como dice «Formato del commit». Si no dice
nada, se agrupan todos los cambios pendientes.

## Fase 1 — Comprobar

1. Se decide la plataforma y la CLI (`gh` o `glab`) con la URL de `origin` y `agents.config.json`,
   como dice «Plataforma: GitHub o GitLab». Si da error, **se para y se avisa**. En el modo `completo`
   no se usa la CLI, pero la comprobación se hace igual.
2. Se decide el modo (`simple` o `completo`), como dice «Rama principal de desarrollo». Si no es ninguno,
   **se para y se avisa**.
3. `git fetch origin` y:

   - Modo `simple`: se baja lo último de `<ramaPrincipalDesarrollo>`:

     ```bash
     git pull --ff-only origin <ramaPrincipalDesarrollo>
     ```

     Los cambios sin commitear no estorban: si el pull tuviera que tocar algún fichero cambiado,
     git se niega sin tocar nada. Si falla por eso, o porque la rama local tiene commits que no
     están en `origin` y se ha separado de `origin/<ramaPrincipalDesarrollo>`, **se para y se
     avisa** al usuario, sin hacer merge, rebase ni stash.

   - Modo `completo`: si `origin/<rama>` existe, `git rev-list --count HEAD..origin/<rama>` tiene que
     dar `0` (la rama local tiene la última versión). Si no, **se para y se avisa** al usuario de
     cuántos commits faltan, sin hacer pull, merge ni nada más.
4. `git status --porcelain`: si no hay cambios, se salta a la Fase 4 (push).

## Fase 2 — Agrupar y confirmar

1. Se agrupa **desde cero**: lo que ya esté en el stage no cuenta como grupo. Se revisan todos los
   cambios, incluidos los ficheros sin seguimiento (`git status`, `git diff`, `git diff --staged`).
2. Cada grupo es una funcionalidad o un arreglo, con su descripción y sus ficheros; en el modo
   `simple`, también con su tipo y la descripción del issue. Un fichero va en un solo grupo; un
   fichero renombrado lleva su ruta vieja y la nueva.
3. Si el usuario dijo qué commitear, cada cosa que dijo es un grupo. Los ficheros que no encajan en
   ninguna se proponen como grupos aparte.
4. El mensaje del commit:
   - Modo `simple`: `<tipo>(#<nnn>):<título del issue>`, como dice «Formato del commit».
   - Modo `completo`: solo la descripción (en infinitivo,
     primera letra en mayúscula, sin punto final), sin tipo ni número de issue.
5. Solo en el modo `simple`, la descripción del issue cuenta la intención, sin detalles técnicos
   (ni ficheros, ni clases, ni órdenes), en dos líneas:

   ```
   **Problema:** qué pasa o qué falta.
   **Solución:** cómo se quiere resolver.
   ```

   Se redacta con el diff, con lo que dijo el usuario al lanzar el skill y con lo hablado antes en
   la conversación. El código suele decir qué cambia pero no por qué: si el problema no se sabe, no
   se inventa; se deja como `**Problema:** pendiente` y se le pregunta al usuario.
6. Justo antes de empezar la Fase 3 se enseña **siempre una tabla con todo lo que se va a hacer** y
   **se espera su OK**. Es la versión final, con todo lo que se haya hablado incorporado, para que el
   usuario no tenga que reconstruirla de la conversación.

   Se enseña **siempre en este mismo formato**, sin variaciones: una tabla Markdown con estas cuatro
   columnas, en este orden y con estos nombres, y **una fila por commit**, aunque solo haya uno.
   Nunca una lista, un bloque por commit, texto corrido ni otras columnas:

   | #  | Mensaje del commit                                 | Ficheros          | Otras acciones                                                                       |
   |----|----------------------------------------------------|-------------------|--------------------------------------------------------------------------------------|
   | 1  | `<tipo>(#?):<título del issue>` (`simple`) o `Descripción` (`completo`) | `ruta/fichero`, … | Cambios en ficheros que no sean del usuario (`.gitignore`, `git rm --cached`…) o «—» |

   - `#`: el orden en que se harán los commits, desde 1.
   - `Mensaje del commit`: el mensaje exacto, entre comillas invertidas; en el modo `simple`, con
     `#?` en lugar del número del issue, que aún no existe.
   - `Ficheros`: todas las rutas del grupo, cada una entre comillas invertidas y separadas por
     comas, sin abreviar con «…» ni con carpetas. Si de un fichero solo entra una parte de sus
     cambios, se dice a su lado entre paréntesis (`formato.md` (solo las rutas)).
   - `Otras acciones`: lo que se hace además del `git add` y el commit (commitear solo parte de un
     fichero, tocar `.gitignore`, `git rm --cached`…) o «—» si no hay nada.

   Por ejemplo, en el modo `simple`:

   | # | Mensaje del commit | Ficheros | Otras acciones |
   |---|---|---|---|
   | 1 | `feat(#?):Exportar el listado a CSV` | `src/listado.ts`, `src/csv.ts`, `README.md` (solo la sección Exportar) | Solo se commitea la sección Exportar de `README.md` |
   | 2 | `fix(#?):Corregir el orden de las fechas` | `src/fechas.ts` | — |

   En el modo `simple`, debajo de la tabla, la descripción del issue de cada grupo (no cabe en una
   celda), precedida de su número de fila. Después, lo que viene a continuación: en `simple`, `push` a `origin/<ramaPrincipalDesarrollo>` y cierre de
   los issues; en `completo`, `push` a `origin/<rama>`. Si el usuario pide cualquier cambio, se rehace
   y se vuelve a enseñar la tabla completa, no solo lo que cambia. Sin un OK a la última tabla no se
   crea ningún issue ni se toca ningún fichero.

## Fase 3 — Un commit por grupo

Primero `git reset` para vaciar el stage (no toca los ficheros). Después, para cada grupo, en orden:

1. Solo en el modo `simple`, crear el issue con la descripción del grupo como título y la
   descripción del issue aprobada en la tabla:

   - GitHub: `gh issue create -t "<Descripción>" -b "<descripción del issue>" -l <tipo>`
   - GitLab: `glab issue create -t "<Descripción>" -d "<descripción del issue>" -l <tipo> -y`

   El `<tipo>` del grupo va como etiqueta del issue. En GitHub la etiqueta tiene que existir antes: si `gh label list` no la tiene, se crea con
   `gh label create <tipo>`. En GitLab no hace falta, `glab` la crea si no existe.

   El número `nnn` se saca de la URL que devuelve (GitHub: `.../issues/nnn`; GitLab:
   `.../-/work_items/nnn` o `.../-/issues/nnn`) y se apunta para cerrarlo en la Fase 5.

   Si la CLI falla por autenticación o permisos, **se para sin hacer el commit** y se remite al
   usuario a lo que dice «Plataforma: GitHub o GitLab».

2. Añadir solo los ficheros del grupo: `git add -A -- <ficheros>`.
3. Hacer el commit con el mensaje aprobado en la tabla, sin más líneas.

## Fase 4 — Push

Cuando ya no queda nada por commitear, con `<rama>` = `<ramaPrincipalDesarrollo>` o la rama del issue:

```bash
git push origin <rama>
```

En el modo `completo`, si `origin/<rama>` no existe (la rama nunca se ha subido), se sube con
`git push -u origin <rama>`, que la crea en `origin` y deja el seguimiento puesto.

Si falla:

```bash
git fetch origin
git rebase origin/<rama>
git push origin <rama>
```

Si el rebase da conflictos, **se para y se avisa** al usuario con los ficheros en conflicto, sin
resolverlos ni abortar el rebase. En el modo `simple` se le dice también qué issues quedan
abiertos: cuando haya resuelto los conflictos, `git rebase --continue` y el push, se cierran como
dice la Fase 5.

## Fase 5 — Cerrar los issues

Solo en el modo `simple`. Con el push hecho, se cierra cada issue creado en la Fase 3:

GitHub:

```bash
gh issue close <nnn>
```

GitLab:

```bash
glab issue close <nnn>
```

## Al terminar

Se resume al usuario cada commit (`hash` y mensaje), con su issue en el modo `simple`, y si el
push necesitó rebase.
