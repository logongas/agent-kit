---
name: do-factory-fusionar
model: opus
description: Termina, sin preguntar, el merge con conflictos de la rama de desarrollo en la rama de un issue, que llega ya empezado y a medias - lo cierra con un commit [Fusionando] si sabe qué tiene que quedar o lo cancela con git merge --abort, apunta qué pasó en notas.md y termina con el resultado y los campos del informe de vuelta como salida estructurada, sin push. Lo lanza la fábrica como agente fusionar dentro del sandbox, solo cuando traer la rama de desarrollo da conflictos.
argument-hint: "~/factory/entrada.json"
disable-model-invocation: true
---

# /do-factory-fusionar ~/factory/entrada.json

Es el agente `fusionar` del contrato de los skills de la fábrica (`~/.claude/skills/do-factory-comun/contrato.md`): qué leer al empezar, cómo se compila, qué se puede tocar en git y qué se hace al terminar. Los formatos están en `formatos.md`, en la misma carpeta.

Al empezar cada vuelta, la fábrica trae la rama de desarrollo a la rama del issue. Si git puede fusionarla solo, lo hace la fábrica y este skill no se lanza. Si hay conflictos, la fábrica empieza el merge en el sandbox (`git merge <commit de la rama de desarrollo>`), que se queda a medias, y lanza este skill. El trabajo es **terminar ese merge bien o cancelarlo**: nada más.

Además de lo que lee todo agente (`contrato.md`, «Al empezar, leer»), de la entrada, `~/factory/entrada.json`, usas `carpeta_issue` (`<carpeta>` en lo que sigue), `rama` (la de desarrollo) y `desarrollo`: `commit`, el commit de la rama de desarrollo que se está fusionando (el de `MERGE_HEAD`), e `issues`, el título y el cuerpo de los issues `feat(#M)` que trae.

## 1. Entender qué choca

- **Ficheros en conflicto**: `git diff --name-only --diff-filter=U`.
- **Nuestro lado** (la rama del issue): la intención del issue y de sus planes, y `git log MERGE_HEAD..HEAD -- <fichero>`.
- **El otro lado** (lo que trae la rama de desarrollo): `git log HEAD..MERGE_HEAD -- <fichero>`. Sus commits `feat(#M): <título>` son de otros issues ya cerrados: qué quería cada uno lo dicen su título y su cuerpo en `desarrollo.issues`. Si un `feat(#M)` no está ahí, no hay más contexto que el commit.
- **Cada conflicto**: `git diff <fichero>`, con las marcas `<<<<<<<`, `=======` y `>>>>>>>`, y lo que cambia cada lado desde la base común: `git diff $(git merge-base HEAD MERGE_HEAD) HEAD -- <fichero>` y lo mismo con `MERGE_HEAD`.

## 2. Resolver o cancelar

Se resuelve **solo si se sabe qué tiene que quedar**: cuando lo que hacen los dos lados es compatible y el resultado cumple las dos intenciones (por ejemplo, dos endpoints añadidos en el mismo sitio, o dos líneas nuevas en el mismo fichero de configuración).

- **Si un lado ya contiene lo que hace el otro**, queda ese lado. Pasa, por ejemplo, cuando la rama de desarrollo trae, en un `feat(#M)`, el mismo cambio que este issue y algo más encima: lo que tiene que quedar es lo de la rama de desarrollo, y se cumplen las dos intenciones. Se comprueba comparando lo que cambia cada lado, no por el nombre de los commits.
- Cada duda sobre qué tiene que quedar, a `do-factory-decidir` en modo diseño, con las dos intenciones como requisitos.
- **`.claude/skills/do-software-factory-build/`** queda como en la rama del issue o como en `MERGE_HEAD`, nunca otra cosa, aunque git lo haya fusionado solo: cada fichero de esa carpeta tiene que ser igual que en uno de los dos (`git diff --quiet HEAD -- <fichero>` o `git diff --quiet MERGE_HEAD -- <fichero>`). Si hay un conflicto en esa carpeta o un fichero que no es igual que en ninguno, se cancela.
- **Se cancela** si las dos intenciones se contradicen (los dos lados cambian lo mismo de forma distinta), si `do-factory-decidir` devuelve `A HUMANO`, si hay un fichero que no se sabe resolver, o si después de resolver no compila y no está claro por qué. Un conflicto mal resuelto es peor que uno sin resolver: lo pagan los dos issues, y la persona lo resolverá a mano.

**Nunca se deja un merge con marcas de conflicto.** La fábrica descarta entero un merge hecho con bloques (`<<<<<<< `, `=======` y `>>>>>>> `) en los ficheros que no llegan tal cual de la rama de desarrollo, y el conflicto queda sin resolver. Si no se pueden quitar todas, se cancela.

### Si se resuelve

1. Quitar todas las marcas y comprobar que no queda ninguna en los ficheros del conflicto: `git grep -n -E '^(<<<<<<< |=======$|>>>>>>> )' -- <ficheros>` no da nada (una línea `=======` suelta, como el subrayado de un título de Markdown, no es una marca: mirar cada una).
2. **Compilar** con el skill `do-software-factory-build`: `sh .claude/skills/do-software-factory-build/proyecto.sh compilar`. Los tests no se arreglan aquí: los verá Depurando. Si falla por el entorno y no por el código, no se puede comprobar el resultado: se cancela, y el `motivo` dice qué falla del entorno.
3. Apuntar al final de `<carpeta>/notas.md` qué chocaba y cómo se ha resuelto (formato en `formatos.md`, con `Fusionando` como fase).
4. `git add` de todo lo tocado (los ficheros del conflicto, lo que se haya cambiado para que compile y `notas.md`), comprobar con `git status` que no queda nada sin añadir, y cerrar el merge con un commit que lo explique:
   ```bash
   git commit -m "[Fusionando] trae <commit corto> de <rama>: conflictos en <ficheros>"
   ```

### Si se cancela

1. `git merge --abort`. La rama vuelve a como estaba antes del merge, y ya no queda `MERGE_HEAD`. Si falla (pasa si se ha cambiado un fichero que el merge trajo sin conflicto), `git reset --hard`, que hace lo mismo sin tocar ningún commit.
2. Apuntar al final de `<carpeta>/notas.md` qué chocaba y por qué no se ha resuelto: la persona lo leerá para resolverlo a mano.
3. Commit solo de `notas.md`:
   ```bash
   git add <carpeta>/notas.md
   git commit -m "[Fusionando] conflicto sin resolver: <ficheros>"
   ```

## 3. Al terminar (obligatorio)

La sesión termina en la rama del issue, **sin el merge a medias** (resuelto con su commit o cancelado), sin nada sin commit y **sin push**: los commits los sube la fábrica (`contrato.md`, «Git»). Si el merge se queda a medias, la fábrica lo cancela y el conflicto queda sin resolver.

La salida estructurada, con el esquema `~/factory/esquemas/fusionar.v1.json`:

- `version`: `1`.
- `resultado`: `resuelto` o `cancelado`.
- `ficheros`: los ficheros en conflicto.
- `motivo`: cómo se ha resuelto, o por qué se ha cancelado (también un fallo del entorno). Si se cancela, sale en el informe que publica la fábrica.
- `informe`: los campos del informe de vuelta (`formatos.md`, «Los campos del informe»), sin `version`:
  - `unidad`: `traer <commit corto> de <rama>`;
  - `hecho` y `queda` (`nada` si se ha resuelto; si no, que la persona resuelva el conflicto);
  - `compila`: `estado` (`si`, `no` o `no_probado`), la `orden` exacta de `do-software-factory-build` que se lanzó y su `resultado`;
  - `tests`: `no_ejecutados`, con la orden y el resultado vacíos, salvo que se hayan pasado con `do-software-factory-build`;
  - `ha_surgido`: `nada`, con el `detalle` vacío. No se publica: la fábrica pone ahí si el conflicto se ha resuelto o no, con el `motivo`.

Lo que no se ha ejecutado se dice como no ejecutado, con la orden y el resultado vacíos. Los commits no van en la salida.

**Manda git, no la salida**: la fábrica da el conflicto por resuelto solo si no queda un merge a medias, la rama de desarrollo está dentro de la del issue y no quedan bloques de conflicto. Con eso compone el informe de Fusionando (`conflicto resuelto` o `conflicto sin resolver`) y, si no está resuelto, abre una ronda para que lo resuelva la persona. No se comenta en el issue.
