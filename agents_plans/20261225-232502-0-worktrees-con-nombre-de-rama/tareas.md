---
description: Los worktrees de los issues se llaman exactamente como su rama y van al lado del clon, git-clone.sh clona en la rama de desarrollo, y el resto del kit (skills, agent-sandbox, instalador y documentación) se adapta a la estructura <repositorio>/<rama>.
---

# Worktrees con el nombre de su rama

Adaptar agent-kit a la estructura de carpetas que deja `git-clone.sh`: una carpeta por repositorio y, dentro, una
por rama, cada una llamada exactamente como su rama.

## Intención

`git-clone.sh` montaba antes un repositorio *bare* en `.bare` con todas las ramas en worktrees. `git-manager.sh` no
funcionaba ahí (necesita una carpeta principal con ficheros), ni tampoco los skills de issues. Por eso se cambió a un
clon normal dentro de una carpeta con el nombre del repositorio, con los worktrees al lado.

El resto del kit sigue pensado para la estructura antigua, en la que la carpeta del clon se llama como el
repositorio:

- `git-manager.sh start` llama al worktree `<carpeta principal>-wt-<rama>`, así que en un clon nuevo sale
  `reservas-api/main-wt-issue_34_login`.
- `git-clone.sh` clona siempre la rama por defecto, pero los skills de issues exigen que la carpeta principal esté en
  `ramaPrincipalDesarrollo`.
- agent-sandbox y el instalador sacan el nombre del proyecto del de la carpeta, que ahora sería `main` o `develop`.

Al acabar, un proyecto queda así y todo el kit funciona en él nada más clonarlo:

```
reservas-api/
├── develop          <- clon: aquí se crean y se cierran los issues
├── issue_34_login   <- worktree que crea git-manager.sh start
└── main             <- worktree opcional, solo si hace falta
```

En un proyecto que solo tiene `main`, el clon es `reservas-api/main`.

## Contexto

- **Estado de partida.** El cambio de `git-clone.sh` a un clon normal ya está hecho, pero al escribir este plan estaba
  sin commitear, junto con lo que lo acompaña: `git-manager/git-clone.sh`, `git-manager/lib/clone.sh`,
  `git-manager/tests/test_clone.py`, `git-manager/README.md`, `lib/agent-kit-install.py`, sus tests,
  `docs/INSTALACION.md`, `AGENTS.md` y la wiki. Este plan parte de esos ficheros: no hay que deshacerlos ni perderlos.
- **El nombre `-wt-` solo se construye en un sitio**: `git-manager/lib/start.sh:107`,
  `path="${parent%/}/${GMC_REPO##*/}-wt-$branch"`. El resto son ayudas, documentación y tests.
- **Nada busca un worktree por `-wt-`.** `gmc_find_worktree` (`git-manager/lib/common.sh:526-552`) usa
  `git worktree list` y exige el número del issue en el nombre de la carpeta y en la rama. Una carpeta llamada
  `issue_34_login` lo cumple, y los worktrees `-wt-` que ya existen se siguen encontrando.
- **Las ramas de issue ya no admiten barras**: `start.sh:75` valida el slug con `[a-z0-9_]+`. La única barra que
  afecta a las carpetas es la de la rama que clona `git-clone.sh`, que hoy la anida (`lib/clone.sh`, el `mkdir -p`
  antes del `mv`, y `test_branch_with_a_slash` en `test_clone.py`).
- **La carpeta principal** es la primera entrada de `git worktree list`: el clon, se llame como se llame.
  `gmc_resolve_base` (`common.sh:452-466`) lee `ramaPrincipalDesarrollo` con `sed` del `agents.config.json` de esa
  carpeta.
- **sbx no admite nombres de más de 63 caracteres** (`agents_wiki/agent-sandbox/comportamiento.md:15`). Quitando
  `agent-sandbox-` (14) y `-xxxxxx` (7) quedan 42 para el repositorio, un guion y la carpeta.
- Las VM se nombran al azar al crearse (`make_name`), así que cambiar el formato no afecta a las que ya existen.
  `registry.py` y `listing.py` solo miran el prefijo `agent-sandbox-`, que no cambia.
- No dependen del nombre de la carpeta: agent-cloud, agent-progress, `planes.py`, `clone_name` (sale de la URL), los
  worktrees temporales de `close.sh` y las comprobaciones de «carpeta principal» de los skills.

## Tareas

- [✅] Hacer que git-clone.sh clone la rama de desarrollo y rechace las que llevan barras
  En `git-manager/lib/clone.sh` (`cmd_clone`), tras clonar en `<nombre>/.clone` y comprobar que la rama por defecto
  existe:
  1. Leer `ramaPrincipalDesarrollo` del `agents.config.json` que haya en `.clone` (el de la rama por defecto). La
     lectura con `sed` ya está en `gmc_resolve_base` de `lib/common.sh`: sacarla a una función común que usen las dos
     órdenes, sin cambiar lo que hace `git-manager.sh`.
  2. Si la clave tiene un valor válido (no empieza por `-` y pasa `check-ref-format`) y existe
     `refs/remotes/origin/<rama>`, dejar el clon en esa rama, creada con upstream en `origin/<rama>`. Si es la misma
     que la rama por defecto, no hay que hacer nada.
  3. Si no hay fichero o no está la clave, usar la rama por defecto. Si la rama que dice no es válida o no está en
     `origin`, avisar por stderr y usar también la rama por defecto.
  4. Si la rama elegida lleva `/`, salir con código 1 y un mensaje que diga que la carpeta se llama como la rama y por
     eso no puede llevar barras. No debe quedar nada creado (ya lo hace `clone_cleanup`). El `mkdir -p` del padre y su
     comentario sobre `release/1` sobran.

  La carpeta final se llama exactamente como la rama elegida, y por stdout solo sale su ruta: lo que escriba git al
  cambiar de rama no puede ir a stdout. Actualizar la cabecera y el `--help` de `git-clone.sh` (qué rama elige y los
  códigos de salida).
  En `tests/test_clone.py`: cambiar `test_branch_with_a_slash` para que espere el código 1 y que no quede nada, y
  añadir casos para la rama del config (con upstream y con la rama por defecto todavía disponible para
  `git worktree add ../<rama> <rama>`), config sin la clave, config con una rama que no está en `origin` (avisa y usa
  la de por defecto) y rama del config con barra. Está hecho cuando pasa
  `python3 -m unittest discover -s git-manager/tests -p test_clone.py` y `shellcheck -x git-manager/git-clone.sh` no
  avisa de nada.

- [✅] Llamar a los worktrees de git-manager.sh start exactamente como su rama
  En `git-manager/lib/start.sh:107`, la ruta pasa a ser `<padre>/<rama>`, sin el nombre de la carpeta principal ni
  `-wt-`. La regla es la misma en todos los clones, también en los antiguos (`~/dev/reservas-api` da
  `~/dev/issue_34_login`). `--carpeta` sigue siendo la carpeta que contiene al worktree y, por defecto, la que contiene
  a la principal. Si la ruta ya existe y no está vacía, sigue saliendo con 1, como ahora: es lo que protege si dos
  proyectos antiguos de la misma carpeta tienen una rama que se llama igual. Corregir el `--help` (líneas 18-19).
  Tests que esperan la ruta de `start` y hay que cambiar: `test_start.py:15` y `:211`, y `tests/e2e.sh:170-171`.
  Cambiar también, por coherencia, el nombre que usan los demás: `gitrepo.py:89`, `test_close.py:22` y `:589`,
  `test_pull.py:14`, `test_push.py:15`, `test_remove.py:15` y `:194`, `test_status.py:19` y `test_update.py:17`, `:60`
  (es la carpeta de `.git/worktrees`, que se llama como la del worktree) y `:536`. Añadir un test que compruebe que
  `status` encuentra un worktree con el nombre antiguo (`app-wt-issue_34_login`), porque los que ya existen tienen que
  seguir valiendo. Está hecho cuando pasan todos los tests de `git-manager/tests`. `e2e.sh` necesita un repositorio de
  GitHub y un token: no se lanza, solo se corrige.

- [✅] Corregir el nombre del worktree en los skills do-git-*
  Cambiar `../<repositorio>-wt-issue_nnn_titulo_acortado` por `../issue_nnn_titulo_acortado` en
  `skills/global/do-git-issue-create/SKILL.md` (la `description` de la línea 3 y las líneas 143-145, con su ejemplo) y
  en la línea 53 de `funcionamiento.md` de `do-git-issue-create`, `do-git-issue-close`, `do-git-commit` y
  `do-git-update`. Las cuatro copias de `funcionamiento.md` tienen que seguir siendo idénticas. Está hecho cuando
  `grep -rn -e '-wt-' skills/global` no encuentra nada y las cuatro copias no tienen diferencias con `diff`.

- [✅] Poner el repositorio en el nombre de las VM de agent-sandbox
  En `agent-sandbox/lib/agent_sandbox/vm.py` (`slug` y `make_name`), el nombre pasa a ser
  `agent-sandbox-<repositorio>-<carpeta>-<6 hex>`:
  - `<repositorio>` es la última parte de la URL de `origin` del proyecto, sin `.git` (también con `host:nombre.git` y
    con una barra final). `<carpeta>` es la del proyecto, como ahora. Los dos se normalizan como hoy: minúsculas, cada
    racha de lo que no sea `[a-z0-9]` como un `-` y sin guiones en los extremos.
  - Si no hay `origin`, o el repositorio normalizado queda vacío o es igual que la carpeta (un clon antiguo), va solo
    la carpeta: `agent-sandbox-<carpeta>-<6 hex>`.
  - **Solo se recorta si el repositorio y la carpeta suman más de 41 caracteres** (63 de sbx, menos 14 del prefijo, 7
    del sufijo y 1 del guion entre los dos). Entonces el repositorio se queda con `max(20, 41 - largo de la carpeta)`
    caracteres y la carpeta con lo que falte hasta 41. Se corta por el final y sin dejar un `-` al final, para que
    siempre se vea `issue-34-…`. La carpeta sola puede llegar a 42 en vez de a los 30 de ahora.

  Actualizar `NombreTest` en `agent-sandbox/tests/test_vm.py:102-125` y mirar el uso de `:983`. Casos: con `origin` por
  https y por ssh, en un worktree, sin `origin`, carpeta igual al repositorio, los dos largos, uno largo y otro corto,
  y que nunca pase de 63 ni acabe una parte en `-`. Está hecho cuando pasan los tests de `agent-sandbox/tests` (cómo se
  lanzan, en `agent-sandbox/README.md`).

- [✅] Sacar de origin el título de la wiki que crea el instalador
  En `lib/agent-kit-install.py:1580-1586`, el `index.md` inicial lleva `# Wiki de <proj.name>`, que en la estructura
  nueva sería «Wiki de main». Usar el nombre del repositorio de la URL de `origin` (última parte, sin `.git`) y, si no
  hay `origin`, el de la carpeta, como ahora. El fichero ya tiene la función `git(...)` y lee `origin` en otros sitios
  (líneas 630, 663 y 1468): seguir la misma forma. No cambia las wikis que ya existen. Añadir a
  `bin/tests/test_agent_kit_install.py` un test con `origin`; el de la línea 542, sin `origin`, tiene que seguir dando
  «Wiki de proyecto». Está hecho cuando pasa `python3 -m unittest discover -s bin/tests`.

- [✅] Documentar la estructura nueva y recomendar git-clone.sh
  - `README.md` (raíz): cambiar `../<repo>-wt-issue_nnn_...` por `../issue_nnn_...` (líneas 45 y 74). Añadir antes de
    «El día a día» un apartado corto con el árbol de carpetas de este plan, `git-clone.sh <url>` como forma recomendada
    de clonar los proyectos y el motivo: en un clon antiguo los worktrees quedan sueltos junto a los demás proyectos, y
    dos proyectos podrían chocar.
  - `docs/INSTALACION.md`: en «Uso en un proyecto», recomendar `git-clone.sh` y explicar cómo pasar un clon antiguo a
    la estructura nueva volviendo a clonar: subir todas las ramas, comprobar que no quedan stashes ni cambios, cerrar
    los worktrees abiertos, renombrar la carpeta antigua, lanzar `git-clone.sh`, copiar los ficheros ignorados que
    hagan falta (`.env`), volver a lanzar `agent-kit-install.sh` en la carpeta nueva y borrar la antigua cuando todo
    funcione. Las instrucciones para clonar el propio agent-kit no cambian.
  - `git-manager/README.md`: el nombre del worktree (línea 73), quitar el aviso de `main-wt-issue_34_login` (líneas
    346-348) y, en «git-clone.sh», contar qué rama se clona, que no admite barras, los códigos de salida, que `main` se
    añade si hace falta con `git worktree add ../main main` desde la carpeta del clon, y que si `agents.config.json`
    solo está en la rama de desarrollo y no en la de por defecto, no se ve y se clona la de por defecto. Esa sección
    enlaza a la página del curso, que aún explica `.bare`: quitar el enlace si sigue ahí.

  Está hecho cuando `grep -rn -e '-wt-' README.md docs AGENTS.md git-manager/README.md` no encuentra nada.

- [✅] Comprobar que todo funciona junto
  - Pasan los tests de `git-manager/tests`, `agent-sandbox/tests` y `bin/tests`, y `shellcheck -x` no avisa de nada en
    `git-manager/git-clone.sh` ni en `git-manager/git-manager.sh`.
  - Prueba real en una carpeta temporal (`mktemp -d`), con un `origin` desnudo local que tenga `main` por defecto,
    `develop` y un `agents.config.json` con `"ramaPrincipalDesarrollo": "develop"`: `git-clone.sh` deja
    `<repo>/develop`; desde ahí, `git-manager.sh start 34 login` crea `<repo>/issue_34_login`; con un commit en el
    worktree, `status`, `update` y `close` lo llevan a `develop` y borran el worktree y la rama (los argumentos, en el
    `--help` de cada uno); y `git worktree add ../main main` crea `<repo>/main`. Repetir el clonado y `start` con un
    repositorio que solo tenga `main` y sin config, con `--base main`. Borrar la carpeta temporal al acabar.
  - `grep -rn -e '-wt-'` en `git-manager`, `skills`, `docs`, `README.md` y `AGENTS.md` solo encuentra el test de los
    worktrees con el nombre antiguo.

- [✅] Actualizar la wiki
  Lo que dice la sección «Documentación» de este plan, siguiendo el skill `k-wiki`.

## Decisiones

- **El worktree se llama exactamente como su rama.** Lo pidió el usuario. *Candidata a ADR*
  (`agents_wiki/git-manager/ADR.md`).
- **La misma regla en los clones antiguos**: al lado de la carpeta principal y con el nombre de la rama. Se acepta que
  queden junto a otros proyectos a cambio de no mantener dos reglas. Va en el mismo ADR.
- **`git-clone.sh` clona `ramaPrincipalDesarrollo` si existe y, si no, la rama por defecto.** El clon es la carpeta
  principal, y los skills de issues exigen que esté en la rama de desarrollo. `main` es un worktree opcional.
  *Candidata a ADR* (`agents_wiki/git-manager/ADR.md`).
- **Una rama con barras no se puede clonar**: la carpeta no podría llamarse como ella sin anidarse. Va en el ADR del
  clonado.
- **El nombre de la VM lleva el repositorio de `origin` y la carpeta**, y solo se recorta si no caben en los 63
  caracteres de sbx, para distinguir las VM al listarlas.
- **El título de la wiki sale de `origin`**, que no depende de la estructura de carpetas.
- **La documentación recomienda `git-clone.sh`** y explica cómo pasar un clon antiguo volviendo a clonar.

## Documentación

- `agents_wiki/git-manager/arquitectura.md`: en «git-clone.sh», qué rama elige, que rechaza las barras y quitar el aviso
  de `main-wt-issue_…`; donde se hable de `start`, el nombre del worktree.
- `agents_wiki/git-manager/git-manager.md` y `glosario.md`: revisar cómo describen la carpeta del worktree y la carpeta
  principal, que ya no se llama como el repositorio.
- `agents_wiki/git-manager/pruebas.md`: solo si describe el nombre de los worktrees de los tests.
- `agents_wiki/agent-sandbox/contrato.md` («Nombre de los sandboxes», línea 626) e `implementacion/vm.md` (línea 22): el
  formato nuevo del nombre y cuándo se recorta.
- `agents_wiki/index.md` y la `description` de las páginas tocadas, si resumen algo de lo que cambia.
- `agents_wiki/git-manager/ADR.md`: quitar de ADR-14 la alternativa del repositorio *bare*, que pasa a ADR-16, y añadir
  estos dos (con el número siguiente al último, si ha cambiado):

  ```markdown
  ## ADR-15 · El worktree de un issue se llama como su rama

  **Contexto:** `start` lo llamaba `<carpeta principal>-wt-<rama>`. Con `git-clone.sh` la carpeta principal se llama
  como su rama, y salía `develop-wt-issue_34_login` dentro de una carpeta que ya es solo de ese repositorio.
  **Decisión:** la carpeta se llama exactamente como la rama y va al lado de la principal, también en un clon que no
  haya hecho `git-clone.sh`.
  **Alternativas descartadas:**
  - *Mantener `-wt-` en los clones antiguos*: dos reglas que mantener.
  - *Exigir la estructura de `git-clone.sh`*: obligaba a volver a clonar todos los proyectos.

  **Consecuencias:** en un clon antiguo el worktree queda junto a otros proyectos; si ya hay una carpeta con ese
  nombre, `start` sale con 1. Los worktrees con el nombre anterior siguen valiendo, porque se buscan por el número.

  ## ADR-16 · git-clone.sh hace un clon normal en la rama de desarrollo

  **Contexto:** `git-manager.sh` y los skills de issues necesitan una carpeta principal con ficheros y en la rama de
  desarrollo, y la carpeta principal es siempre el clon.
  **Decisión:** un clon normal en `<repositorio>/<rama>`, con `ramaPrincipalDesarrollo` si está en `origin` y, si no,
  con la rama por defecto. Las demás ramas son worktrees a su lado. Una rama con `/` se rechaza.
  **Alternativas descartadas:**
  - *Repositorio bare en `.bare` y todas las ramas en worktrees*: `git-manager.sh` no funciona sin carpeta principal,
    hay herramientas que no lo entienden y necesita configurar a mano `remote.origin.fetch` y el upstream.
  - *El clon en `main` y `develop` como worktree*: `do-git-issue-create` y `do-git-issue-close` se paran,
    `do-git-commit` toma `develop` por la rama de un issue y `close` no la avanza.
  - *Cambiar la `/` por `_` en la carpeta*: dejaría de llamarse como la rama.

  **Consecuencias:** la carpeta del clon no se puede borrar sin perder el repositorio. Si `agents.config.json` no está
  en la rama por defecto, se clona esa.
  ```

## Descartado

- **Repositorio *bare* en `.bare` con todas las ramas en worktrees**: `git-manager.sh` y los skills no funcionan ahí.
- **El clon en `main` y `develop` como worktree**: habría que cambiar los skills y `git-manager.sh` sin ganar nada.
- **Clonar siempre la rama por defecto**: con `main` y `develop`, los skills no funcionarían nada más clonar.
- **Mantener `-wt-` en los clones antiguos**: dos reglas que mantener.
- **Que `start` falle en un clon antiguo**: obligaba a migrar todos los proyectos, incluido agent-kit.
- **Cambiar la barra de la rama por `_`**, o seguir anidando carpetas: la carpeta no se llamaría como la rama, o los
  worktrees acabarían dentro de `release/`.
- **Usar la carpeta de encima como nombre del repositorio** (VM y título de la wiki): depende de la estructura; en un
  clon antiguo saldría, por ejemplo, `desarrollo`.
- **Recortar siempre a 20 caracteres cada parte del nombre de la VM**: cortaba nombres que caben enteros.
- **Migrar un clon antiguo moviendo la carpeta y con `git worktree repair`**: más delicado que volver a clonar.

## Fuera de alcance

- La página del curso (<https://logongas.es/doku.php?id=cursos:sdd:git>), que sigue explicando `.bare`: la cambia el
  usuario.
- Renombrar los worktrees `-wt-` que ya existen: siguen funcionando.
- La forma de clonar el propio agent-kit.
