---
name: do-factory-fusionar
model: opus
description: Resuelve, sin preguntar, los conflictos del merge de la rama de desarrollo en la rama de un issue, que llega ya empezado y a medias - edita los ficheros, apunta qué pasó en notas.md y dice en su salida estructurada si lo ha resuelto, con los campos del informe de vuelta, sin git add, commit ni merge --abort, porque el merge lo cierra o lo cancela la fábrica. Lo lanza la fábrica como agente fusionar dentro del sandbox, solo cuando traer la rama de desarrollo da conflictos.
argument-hint: "<ruta de entrada.json>"
disable-model-invocation: true
---

# /do-factory-fusionar $ARGUMENTS

Es el agente `fusionar` del contrato de los skills de la fábrica (`~/.claude/skills/do-factory-comun/contrato.md`): qué leer al empezar, cómo se compila, qué se puede tocar en git y qué se hace al terminar. Los formatos están en `formatos.md`, en la misma carpeta.

Al empezar cada vuelta, la fábrica trae la rama de desarrollo a la rama del issue. Si git puede fusionarla solo, lo hace la fábrica y este skill no se lanza. Si hay conflictos, el merge se queda a medias en el proyecto, que es el worktree del issue, y la fábrica lanza este skill. El trabajo es **resolver esos conflictos, si se sabe cómo, y decir si se ha resuelto**: nada más.

**Solo editas ficheros.** No haces `git add`, `git rm`, `git commit`, `git merge --abort`, `git reset` ni nada que cambie el índice o la historia, y los subagentes que lances, tampoco. El merge lo cierra o lo cancela la fábrica según tu salida. Si haces un commit o abortas el merge, descarta la sesión entera. Para dejar un fichero como en un lado, `git show HEAD:<fichero> > <fichero>` o `git show MERGE_HEAD:<fichero> > <fichero>`; para quitarlo, `rm`.

Además de lo que lee todo agente (`contrato.md`, «Al empezar, leer»), de la entrada, el fichero `$ARGUMENTS`, usas `carpeta_issue` (`<carpeta>` en lo que sigue), `rama` (la de desarrollo) y `desarrollo`: `commit`, el commit de la rama de desarrollo que se está fusionando (el de `MERGE_HEAD`), e `issues`, el título y el cuerpo de los issues `feat(#M)` que trae.

## 1. Entender qué choca

- **Ficheros en conflicto**: `git diff --name-only --diff-filter=U`.
- **Nuestro lado** (la rama del issue): la intención del issue y de sus planes, y `git log MERGE_HEAD..HEAD -- <fichero>`.
- **El otro lado** (lo que trae la rama de desarrollo): `git log HEAD..MERGE_HEAD -- <fichero>`. Sus commits `feat(#M): <título>` son de otros issues ya cerrados: qué quería cada uno lo dicen su título y su cuerpo en `desarrollo.issues`. Si un `feat(#M)` no está ahí, no hay más contexto que el commit.
- **Cada conflicto**: `git diff <fichero>`, con las marcas `<<<<<<<`, `=======` y `>>>>>>>`, y lo que cambia cada lado desde la base común: `git diff $(git merge-base HEAD MERGE_HEAD) HEAD -- <fichero>` y lo mismo con `MERGE_HEAD`.

## 2. Resolver o no

Se resuelve **solo si se sabe qué tiene que quedar**: cuando lo que hacen los dos lados es compatible y el resultado cumple las dos intenciones (por ejemplo, dos endpoints añadidos en el mismo sitio, o dos líneas nuevas en el mismo fichero de configuración).

- **Si un lado ya contiene lo que hace el otro**, queda ese lado. Pasa, por ejemplo, cuando la rama de desarrollo trae, en un `feat(#M)`, el mismo cambio que este issue y algo más encima: lo que tiene que quedar es lo de la rama de desarrollo, y se cumplen las dos intenciones. Se comprueba comparando lo que cambia cada lado, no por el nombre de los commits.
- Cada duda sobre qué tiene que quedar, a `do-factory-decidir` en modo diseño, con las dos intenciones como requisitos.
- **`.claude/skills/do-software-factory-build/`** queda como en la rama del issue o como en `MERGE_HEAD`, nunca otra cosa, aunque git lo haya fusionado solo: cada fichero de esa carpeta tiene que ser igual que en uno de los dos (`git diff --quiet HEAD -- <fichero>` o `git diff --quiet MERGE_HEAD -- <fichero>`). Si hay un conflicto en esa carpeta o un fichero que no es igual que en ninguno, no se resuelve.
- **No se resuelve** si las dos intenciones se contradicen (los dos lados cambian lo mismo de forma distinta), si `do-factory-decidir` devuelve `A HUMANO`, si hay un fichero que no se sabe resolver, o si después de resolver no compila y no está claro por qué. Un conflicto mal resuelto es peor que uno sin resolver: lo pagan los dos issues, y la persona lo resolverá a mano.

**Nunca se da por resuelto un merge con marcas de conflicto.** La fábrica no cierra un merge con bloques (`<<<<<<< `, `=======` y `>>>>>>> `) en los ficheros del conflicto, y el conflicto queda sin resolver. Si no se pueden quitar todas, no está resuelto.

### Si se resuelve

1. Quitar todas las marcas y comprobar que no queda ninguna en los ficheros del conflicto: `git grep -n -E '^(<<<<<<< |=======$|>>>>>>> )' -- <ficheros>` no da nada (una línea `=======` suelta, como el subrayado de un título de Markdown, no es una marca: mirar cada una).
2. **Compilar** con el skill `do-software-factory-build`: `sh .claude/skills/do-software-factory-build/proyecto.sh compilar`. Los tests no se arreglan aquí: los verá Depurando. Si falla por el entorno y no por el código, no se puede comprobar el resultado: no se da por resuelto, y el `motivo` dice qué falla del entorno.
3. Apuntar al final de `<carpeta>/notas.md` qué chocaba y cómo se ha resuelto (formato en `formatos.md`, con `Fusionando` como fase).
4. Mirar con `git status` que lo que has cambiado es solo la solución: **todo lo que quede cambiado entra en el commit del merge**, también los ficheros nuevos que git no ignora. Borra los temporales que hayas creado. Sin `git add` ni `git commit`: lo hace la fábrica.

### Si no se resuelve

1. **No canceles el merge**: lo cancela la fábrica, y lo que hayas editado en sus ficheros se pierde.
2. Deshacer lo que hayas cambiado o creado en ficheros que el merge no traía.
3. Apuntar al final de `<carpeta>/notas.md` qué chocaba y por qué no se ha resuelto: la persona lo leerá para resolverlo a mano. Sin `git add` ni `git commit`.

## 3. Al terminar (obligatorio)

La sesión termina en la rama del issue, **con el merge todavía a medias** (se haya resuelto o no), sin ningún commit y **sin push** (`contrato.md`, «Git»).

La salida estructurada, con el esquema `esquemas/fusionar.v1.json` de la carpeta de la entrada:

- `version`: `1`.
- `resultado`: `resuelto` si los ficheros han quedado como tienen que quedar; `cancelado` si no lo has resuelto (la fábrica cancela el merge).
- `ficheros`: los ficheros en conflicto.
- `motivo`: cómo se ha resuelto, o por qué no (también un fallo del entorno). Si no se ha resuelto, sale en el informe que publica la fábrica.
- `informe`: los campos del informe de vuelta (`formatos.md`, «Los campos del informe»), sin `version`:
  - `unidad`: `traer <commit corto> de <rama>`;
  - `hecho` y `queda` (`nada` si se ha resuelto; si no, que la persona resuelva el conflicto);
  - `compila`: `estado` (`si`, `no` o `no_probado`), la `orden` exacta de `do-software-factory-build` que se lanzó y su `resultado`;
  - `tests`: `no_ejecutados`, con la orden y el resultado vacíos, salvo que se hayan pasado con `do-software-factory-build`;
  - `ha_surgido`: `nada`, con el `detalle` vacío. No se publica: la fábrica pone ahí si el conflicto se ha resuelto o no, con el `motivo`.

Lo que no se ha ejecutado se dice como no ejecutado, con la orden y el resultado vacíos.

**La fábrica no se fía solo de la salida**: cierra el merge solo si `resultado` es `resuelto`, no has hecho commits ni abortado el merge, los ficheros que has tocado están permitidos (`contrato.md`, «Git») y no quedan bloques de conflicto. Si no, lo cancela y abre una ronda para que lo resuelva la persona. Con eso compone el informe de Fusionando (`conflicto resuelto` o `conflicto sin resolver`). No se comenta en el issue.
