---
name: do-factory-cerrar
model: opus
description: Cierra un issue de la fábrica después de que la persona lo haya revisado, o lo devuelve a la fábrica si pide que siga. Lanza factory/cerrar.sh, que pasa la red de seguridad en un clon limpio, hace git merge --squash en la rama de desarrollo, cierra el issue y borra su rama. Lo lanza la persona en el host (enseña lo que se va a fusionar y pide confirmación), o el bucle con --respuestas, con lo que la persona ha marcado en GitHub.
argument-hint: "<número del issue> | --respuestas <fichero>"
disable-model-invocation: true
---

# /do-factory-cerrar <N> | --respuestas <fichero>

Cuando `do-factory-siguiente-fase` da un issue por terminado, el bucle trae la rama de desarrollo, pasa todas las pruebas y, si pasan, lo deja en **Humano** con un comentario de cierre (la ronda): la comparación en GitHub, los commits, el `diff --stat`, el mensaje de la fusión y dos casillas, «Acepto cerrar» y «Que la fábrica siga». La persona revisa, en GitHub o en el **worktree del issue** (`../<repositorio>-wt-issue-N`, donde puede cambiar lo que quiera con commits en `issue-N`), y responde de una de dos formas:

- **Con Claude**: `/do-factory-cerrar N`, **desde la carpeta principal**, que está siempre en la rama de desarrollo (modo interactivo).
- **Desde GitHub**: marca una casilla (y, si pide que siga, escribe un comentario con lo que quiere) y mueve la tarjeta a Respondido. El bucle lanza `/do-factory-cerrar --respuestas <fichero>` en el worktree del issue. No hay nadie delante: **no se pregunta nada** (modo respuestas).

Lo irreversible lo hace siempre el script `factory/cerrar.sh`, igual cada vez. Los formatos están en `factory/formatos.md`, sobre todo «Los comentarios de Humano» y «Responder desde GitHub».

Todo lo del issue en GitHub (leer, comentar, su estado, abrir una ronda) se hace con `factory/lib/issue_manager.sh`, con las órdenes sueltas y tal cual: los comentarios se escriben en un fichero de `.factory/issue-N/` del worktree (está en `.gitignore`) y se publican con `factory/lib/issue_manager.sh comentar N --fichero <fichero>`, que les pone la marca de la fábrica. Donde un texto lleva `@<persona>`, la cuenta sale de `factory/lib/issue_manager.sh persona`.

`factory/cerrar.sh N` sale con **0** si ha cerrado el issue, **3** si hay conflicto al traer la rama de desarrollo, **4** si falla la red de seguridad y **1** con cualquier otro fallo. Si falla, no ha subido ni cerrado nada (para antes y deja la rama de desarrollo como en el remoto). Tarda unos minutos (la red de seguridad, en un sandbox nuevo): lanzarlo con el tiempo máximo de Bash, 10 minutos.

## Modo interactivo

### 1. Comprobar

- El issue `N` está abierto y su estado es **Humano** (`factory/lib/issue_manager.sh estado N`). **Si no, decirlo y no seguir**: en Respondido, el bucle ya va a recoger lo marcado en GitHub; en otro estado, el issue está en el bucle.
- Se está en la carpeta principal y en la rama de desarrollo. Si se está en el worktree del issue, decir que hay que lanzarlo desde la carpeta principal.
- Ni la carpeta principal ni el worktree del issue tienen cambios sin commit (`git status --short` en los dos). Si los tienen, decirlo: hay que hacer commit en `issue-N` o descartarlos. No se hace nada por la persona sin preguntar.
- Si la rama local `issue-N` tiene commits que no están en `origin/issue-N`, se subirán (lo hace el script).

### 2. Enseñar qué se va a fusionar

Desde la rama de desarrollo (`factory.rama` de `agents.config.js`):

- Los commits que entran: `git log --oneline origin/<rama>..origin/issue-N` (y los locales sin subir, si los hay), separando los de la fábrica (`[Fase] ...`) de los de la persona.
- El resumen del cambio: `git diff --stat origin/<rama>...issue-N`.
- El mensaje del commit de la fusión: `feat(#N): <título exacto del issue>`.
- Las órdenes de la red de seguridad (`factory.verificar`: todas las pruebas, incluidos los e2e cuando los haya). Se lanzan en un sandbox nuevo sobre la rama de desarrollo **con el squash ya hecho y antes del push**.

### 3. Confirmar

Preguntar con `AskUserQuestion`, diciendo que fusionar y cerrar no se deshace fácilmente:

- «Cerrar el issue (Recomendado)»: lanzar `factory/cerrar.sh N`.
- «Solo la red de seguridad»: lanzar `factory/cerrar.sh N --verificar`, que no fusiona ni cierra.
- «No, devolverlo a la fábrica»: ver «Devolverlo a la fábrica».

### 4. Lanzar el script

`factory/cerrar.sh N` (o con `--verificar`).

- **0**: decir el commit de la fusión y que el issue está cerrado y en Hecho.
- **3, conflicto**: lanzar `/do-factory-conflictos N` y, cuando esté resuelto, volver a lanzar este skill.
- **4, red de seguridad**: enseñar las líneas que importan de `.factory/issue-N/verificar.log` y proponer arreglarlo en el worktree con commit en `issue-N` y volver a lanzar, o devolverlo a la fábrica.
- **1**: enseñar el motivo.

## Modo respuestas

**Permisos**: esta sesión corre con una lista cerrada (`aplicar_respuestas` en `factory/factory.sh`) y lo que no está en ella se deniega. Leer con Read, Grep y Glob; crear y cambiar ficheros con Edit y Write, nunca con `sed`, `cat >` ni redirecciones; en Bash, **una sola orden por llamada**, tal cual la da este skill (`git ...`, `factory/lib/issue_manager.sh ...`, `factory/cerrar.sh ...`): sin `;`, `&&`, `|`, `cd`, bucles ni `$(...)`, y el mensaje del commit con `-m`.

### 1. Leer el fichero

- Su cabecera da el `tipo` (tiene que ser `cerrar`), el `issue`, la `carpeta`, el `sha` y la `url` del comentario de la ronda. El bucle ya ha comprobado la ronda (el SHA es HEAD, las ediciones son de cuentas con permiso), y en el fichero solo están los comentarios de cuentas con permiso de escritura.
- Si el tipo no es `cerrar` o no se está en el worktree del issue (rama `issue-N`), no tocar nada y terminar sin la línea `HUMANO:` (el bucle se para).
- En el «Comentario de la ronda», las dos casillas: `Acepto cerrar` y `Que la fábrica siga`.

### 2. ¿Falta algo?

Falta algo si no hay ninguna casilla marcada, si están marcadas las dos, o si está marcada «Que la fábrica siga» y en los «Comentarios posteriores» no hay ninguno que diga qué quiere la persona. Entonces no se hace nada más: se comenta solo lo que falta, con el formato «Falta algo en tu respuesta» de `factory/formatos.md` (y el enlace al comentario de la ronda), se pasa el issue a Humano (`factory/lib/issue_manager.sh mover N Humano`) y se termina con `HUMANO: Humano`.

### 3. «Acepto cerrar»

Lanzar `factory/cerrar.sh N` (sirve desde el worktree: el script va solo a la carpeta principal).

- **0**: el script ya ha cerrado el issue, lo ha pasado a Hecho y ha borrado el worktree. No se hace nada más (el worktree ya no existe): terminar con `HUMANO: Cerrado`.
  - Como el script borra el directorio en el que corre la sesión, Bash puede decir `Exit code 1` con `pwd: ... getcwd ...` aunque el script haya ido bien: ese error es de la sesión, no del script. **Lo que vale es la última línea del script**: si es `Issue N cerrado: <SHA> <mensaje>`, ha ido bien.
- **3, conflicto** al traer la rama de desarrollo: abrir una **ronda nueva** de tipo `conflictos` (formato en «Los comentarios de Humano»). El texto, en un fichero de `.factory/issue-N/`: `al cerrar, traer <rama> a issue-N da conflictos. Esto no se puede responder desde GitHub: hay que resolverlo con Claude, en el worktree del issue`, con la orden `/do-factory-conflictos N`. Se publica con `factory/lib/issue_manager.sh abrir-ronda N conflictos <SHA> "Conflicto: falta tu ayuda" --fichero <fichero>`, con el SHA completo de `git rev-parse HEAD`: pone las marcas, el título y la mención a la persona, y pasa el issue a Humano. Terminar con `HUMANO: Humano`.
- **4, red de seguridad**: comentar con el formato «La verificación» de `factory/formatos.md` (`### Verificación`, **Rama**: `<rama>` con el squash de issue-N, en `<SHA corto de HEAD>`, **Resultado**: falla, y en **Salida** las últimas líneas de `.factory/issue-N/verificar.log` de la **carpeta principal**). Pasar el issue a **Pendiente** (`factory/lib/issue_manager.sh mover N Pendiente`) y terminar con `HUMANO: Pendiente`: la vuelta siguiente irá a Depurando con esa salida y, cuando vuelva a estar terminado, habrá una ronda de cierre nueva.
- **1**: comentar el motivo (lo que ha escrito el script), pasar el issue a Humano (`factory/lib/issue_manager.sh mover N Humano`) y terminar con `HUMANO: Humano`.

### 4. «Que la fábrica siga»

Lo que pide la persona está en sus comentarios posteriores. Se devuelve a la fábrica como en el modo interactivo (ver «Devolverlo a la fábrica»), en el worktree, sin preguntar: se decide con el mismo criterio si va a `cambios-plan.md` o a `notas.md`. En el comentario se añade `- **Desde**: <url del comentario de la ronda>`. Termina con `HUMANO: Pendiente`.

## Devolverlo a la fábrica

Si la persona prefiere que la fábrica siga trabajando:

1. En el worktree del issue, apuntar lo que falta en la carpeta del issue: un cambio `[ ]` en `cambios-plan.md` (si es de un plan, con `· Aprobado por la persona` si toca `prd.md`) o una nota en `notas.md` (si es de código). Formatos en `factory/formatos.md`.
2. Commit `[Humano] Revisión: <resumen>` y `git push origin issue-N`.
3. `factory/lib/issue_manager.sh mover N Pendiente`. El worktree se queda: lo usa también el bucle.
4. Comentar en el issue (`factory/lib/issue_manager.sh comentar N --fichero <fichero>`), después del push, qué se ha pedido y el SHA del commit sin comillas invertidas. `do-factory-siguiente-fase` lo leerá en la vuelta siguiente.
