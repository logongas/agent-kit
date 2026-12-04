---
name: do-factory-dudas
model: opus
description: Fase Humano de la fábrica. Resuelve las dudas sin resolver de dudas.md de un issue, apunta las respuestas, hace su commit en la rama del issue y devuelve el issue al bucle (columna Pendiente). Lo lanza la persona en el host, preguntándole una a una; o el bucle, con --respuestas, con lo que la persona ha respondido desde GitHub.
argument-hint: "<carpeta-del-issue> | --respuestas <fichero>"
disable-model-invocation: true
---

# /do-factory-dudas <carpeta> | --respuestas <fichero>

El bucle pasa un issue a **Humano** cuando hace falta una respuesta que solo puede dar una persona, y lo comenta en el issue con las dudas como casillas (la ronda) y la orden para lanzar este skill. La persona responde de una de dos formas:

- **Con Claude**: `/do-factory-dudas <carpeta>`, en el worktree del issue. Aquí sí hay alguien delante: se le pregunta (modo interactivo).
- **Desde GitHub**: marca las casillas del comentario de la ronda, escribe sus comentarios `D-nn: ...` y mueve la tarjeta a Respondido. El bucle junta lo respondido en un fichero y lanza `/do-factory-dudas --respuestas <fichero>` en el worktree del issue. No hay nadie delante: **no se pregunta nada** (modo respuestas).

Los dos modos acaban igual (puntos 4 y 5). Los formatos están en `factory/formatos.md`, sobre todo «dudas.md», «Los comentarios de Humano» y «Responder desde GitHub». `N` es el número del issue, sacado del nombre de la carpeta.

Todo lo del issue en GitHub (leer, comentar, su estado, abrir una ronda) se hace con `factory/lib/issue_manager.sh`, con las órdenes sueltas y tal cual: los comentarios se escriben en un fichero de `.factory/issue-N/` del worktree (está en `.gitignore`) y se publican con `factory/lib/issue_manager.sh comentar N --fichero <fichero>`, que les pone la marca de la fábrica. Donde un texto lleva `@<persona>`, la cuenta sale de `factory/lib/issue_manager.sh persona`.

## 1. Preparar

- Se trabaja en el **worktree del issue**, `../<repositorio>-wt-issue-N`, al lado de la carpeta principal, que no sale nunca de la rama de desarrollo.
- Leer el issue (`factory/lib/issue_manager.sh leer N`), los comentarios de la fábrica (`factory/lib/issue_manager.sh comentarios N`), los planes, `notas.md`, `cambios-plan.md` y `dudas.md`.

**Modo interactivo:**

- Si no se está en el worktree, decirlo y proponer abrir Claude allí (`cd ../<repositorio>-wt-issue-N`); si no existe, crearlo desde la carpeta principal con `git worktree add ../<repositorio>-wt-issue-N issue-N`. Antes, `git merge --ff-only origin/issue-N`.
- Comprobar que el bucle no está en este issue: no hay un agente trabajando en él (`factory/lib/issue_manager.sh trabajando N --ver` sale con 1) y su estado es **Humano** (`factory/lib/issue_manager.sh estado N`). **Si no es Humano, decirlo y no seguir**: en Respondido, el bucle ya va a recoger lo respondido desde GitHub; en otro estado, el issue está en el bucle.

**Modo respuestas:**

**Permisos**: esta sesión corre con una lista cerrada (`aplicar_respuestas` en `factory/factory.sh`) y lo que no está en ella se deniega. Leer con Read, Grep y Glob; crear y cambiar ficheros con Edit y Write, nunca con `sed`, `cat >` ni redirecciones; en Bash, **una sola orden por llamada**, tal cual la da este skill (`git ...`, `factory/lib/issue_manager.sh ...`, `factory/cerrar.sh ...`): sin `;`, `&&`, `|`, `cd`, bucles ni `$(...)`, y el mensaje del commit con `-m`.

- Leer el fichero entero. Su cabecera da el `tipo` (tiene que ser `dudas`), el `issue`, la `carpeta`, el `sha` y la `url` del comentario de la ronda. El bucle ya ha comprobado la ronda (el SHA es HEAD, las ediciones son de cuentas con permiso), y en el fichero solo están los comentarios de cuentas con permiso de escritura.
- Si el tipo no es `dudas` o se está en otra rama que `issue-N`, no tocar nada y terminar sin la línea `HUMANO:` (el bucle se para).

## 2. Modo interactivo: preguntar

Por cada duda con `Estado: [ ]`, en orden:

1. Contar en dos o tres líneas el contexto, lo descartado y por qué no se pudo decidir.
2. Preguntar con `AskUserQuestion`, con sus `Opciones` (la recomendada la primera, marcada «(Recomendado)»; «Otra» la pone sola `AskUserQuestion`). Si la duda no tiene `Opciones`, la respuesta recomendada como primera opción y las alternativas razonables. Si la respuesta es abierta, preguntar en texto diciendo qué respondería yo y por qué.
3. Si la respuesta abre dudas nuevas, preguntarlas también.
4. Apuntar la respuesta (punto 4).
5. Si la duda pide un arreglo que no es una respuesta (por ejemplo, un conflicto al traer la rama de desarrollo, o una fusión que falló), ayudar a la persona a hacerlo en esta sesión y apuntar en `Respuesta:` qué se hizo.

No se pregunta lo que se puede comprobar leyendo: eso se mira.

## 3. Modo respuestas: leer el fichero

En el «Comentario de la ronda» del fichero, cada duda es un bloque `## D-nn · <pregunta>` con sus casillas en `Opciones`. Por cada duda con `Estado: [ ]` en `dudas.md`:

- **La casilla marcada** (`[x]`): tiene que haber **exactamente una**.
- **El comentario `D-nn:`**: una línea que empieza por `D-nn:` en los «Comentarios posteriores». Si hay varias de la misma duda, vale la del comentario más reciente.
  - Si está marcada «Otra», la respuesta es el texto del comentario, y es obligatorio.
  - Si está marcada otra opción y además hay comentario, el comentario es un matiz de la respuesta: se apunta con ella.

**Falta algo** si alguna duda abierta tiene cero casillas o más de una, si tiene «Otra» sin su comentario `D-nn:`, si no aparece en el comentario de la ronda, o si el comentario de una respuesta no se entiende o contradice la opción marcada. Entonces **no se apunta nada**: ni `dudas.md`, ni commit. Se comenta solo lo que falta, con el formato «Falta algo en tu respuesta» de `factory/formatos.md` (una línea por duda, y el enlace al comentario de la ronda), se pasa el issue a Humano (`factory/lib/issue_manager.sh mover N Humano`) y se termina con la línea `HUMANO: Humano`. Las dudas que están bien no se repiten.

Si no falta nada, se apunta cada respuesta (punto 4).

## 4. Apuntar una respuesta

1. En `dudas.md`: la respuesta en `Respuesta:`, la casilla elegida marcada en `Opciones` (`[x]`; «Otra» si no es ninguna de las opciones) y `Estado: [x]`. En el modo respuestas, `Respuesta:` dice también de dónde viene: `(desde GitHub, <login>)`.
2. Si la respuesta cambia un plan, apuntarlo en `cambios-plan.md` como un cambio `[ ]`, con `· Prueba: D-nn` y, si es `prd.md`, con `· Aprobado por la persona (D-nn)`. Los planes no se cambian aquí: los cambia `do-factory-fase-planeando` en la vuelta siguiente.
3. Si la respuesta es **cerrar el issue sin fusionar** (una de las opciones del tope de vueltas), se apunta como las demás y el issue se cierra en el punto 5.

## 5. Devolver el issue al bucle

Cuando no quede ninguna duda `[ ]`:

1. **Un commit propio** en la rama `issue-N`, con lo que se haya tocado (`dudas.md`, `cambios-plan.md`...):
   ```bash
   git add <carpeta>
   git commit -m "[Humano] Dudas resueltas: <resumen en una línea>"
   git push origin issue-N
   ```
   El commit es lo que le dice a `do-factory-siguiente-fase` que las respuestas son de la persona; el push, para que se vea en GitHub.
2. **Pasar el issue a Pendiente**: `factory/lib/issue_manager.sh mover N Pendiente`. Así el bucle vuelve a cogerlo.
3. **Comentarlo en el issue**, después del push. El cuerpo, en `.factory/issue-N/dudas-resueltas.md` del worktree, y `factory/lib/issue_manager.sh comentar N --fichero .factory/issue-N/dudas-resueltas.md`:
   ```markdown
   ### Dudas resueltas
   - D-01 · <pregunta> → <respuesta>
   - ...
   - **Commit**: a1b2c3d [Humano] Dudas resueltas: ...
   ```
   El SHA, sin comillas invertidas, para que GitHub lo enlace. En el modo respuestas, se añade la línea `- **Desde**: <url del comentario de la ronda>`.
4. El worktree se queda: el bucle también trabaja en él. Solo tiene que quedar sin cambios sin commit.
5. En el modo respuestas, la última línea de la salida es `HUMANO: Pendiente`.

**Si alguna respuesta es cerrar sin fusionar**, después del comentario (y sin pasar el issue a Pendiente):

- En el modo interactivo, confirmarlo antes con `AskUserQuestion` («cerrar sin fusionar no se deshace fácilmente»).
- Lanzar `factory/cerrar.sh N --descartar`, que cierra el issue como «not planned», lo pasa a Hecho y borra el worktree, la rama local y el sandbox. La rama remota se conserva. Es lo último que se hace: después, el worktree ya no existe. Por eso Bash puede decir `Exit code 1` con `pwd: ... getcwd ...` aunque el script haya ido bien: lo que vale es su última línea, `Issue N cerrado sin fusionar; ...`.
- En el modo respuestas, la última línea es `HUMANO: Cerrado`. Si `cerrar.sh` falla, comentar el motivo, pasar el issue a Humano (`factory/lib/issue_manager.sh mover N Humano`) y terminar con `HUMANO: Humano`.

Si la persona para a medias (modo interactivo), se hace el commit de lo resuelto, pero el issue se queda en Humano y se dice qué dudas quedan.
