---
name: do-factory-dudas
model: opus
description: Aplica, sin preguntar, lo que la persona ha respondido desde GitHub a una ronda de dudas de la fábrica (también la del tope de vueltas) - apunta las respuestas en dudas.md o cambios-plan.md con un commit [Humano] Dudas resueltas, o dice qué falta en la respuesta, o pide cerrar el issue sin fusionar, y termina con el resultado y el comentario como salida estructurada, sin push. Lo lanza la fábrica como agente respuestas-dudas dentro del sandbox, cuando la persona mueve el issue a Respondido.
argument-hint: "<ruta de entrada.json>"
disable-model-invocation: true
---

# /do-factory-dudas $ARGUMENTS

Es el agente `respuestas-dudas` del contrato de los skills de la fábrica (`~/.claude/skills/do-factory-comun/contrato.md`): qué leer al empezar, qué se puede tocar en git y qué se hace al terminar. Los formatos están en `formatos.md`, en la misma carpeta, sobre todo «dudas.md», «cambios-plan.md» y «Las rondas de Humano».

La fábrica pasa un issue a **Humano** cuando hace falta una respuesta que solo puede dar una persona, y abre una **ronda**: un comentario con las dudas como casillas. La persona marca las casillas, escribe sus comentarios `D-nn: ...` y mueve la tarjeta a Respondido. Entonces la fábrica lanza este skill. No hay nadie delante: **no se pregunta nada**. Solo se aplican las respuestas: mover el issue, comentar y cerrarlo lo hace la fábrica con la salida.

Además de lo que lee todo agente (`contrato.md`, «Al empezar, leer»), de la entrada, el fichero `$ARGUMENTS`, usas:

- `carpeta_issue` (`<carpeta>` en lo que sigue): solo se puede tocar lo que hay dentro;
- `persona`: la cuenta a la que se menciona en el comentario (`@<persona>`);
- `ronda`:
  - `url`: el enlace al comentario de la ronda;
  - `texto`: el comentario de la ronda tal como está ahora, con las casillas que ha marcado la persona;
  - `posteriores`: los comentarios de la persona después de la ronda, del más antiguo al más reciente, con su `fecha`, su `autor` y su `texto`.

La fábrica ya ha comprobado la ronda (sigue abierta, la rama no ha cambiado, las ediciones y los comentarios son de cuentas con permiso). **Todos los `posteriores` son de la persona**, sea cual sea su `autor`: también los de la cuenta de la fábrica, que la persona puede usar para escribir.

## 1. Leer lo respondido

En `ronda.texto`, cada duda es un bloque `#### D-nn · <pregunta>` con sus casillas debajo, hasta el bloque siguiente. Una ronda normal tiene las dudas abiertas de `dudas.md`; la del **tope de vueltas** (`### Tope de vueltas`) tiene solo la duda fija `D-tope`, que no está en `dudas.md` (ver 4).

Por cada duda de la ronda:

- **La casilla marcada** (`- [x]` o `- [X]`): tiene que haber **exactamente una**.
- **El comentario `D-nn:`**: una línea de un comentario de `posteriores` que empieza por `D-nn:`. Si hay varias de la misma duda, vale la del comentario más reciente.
  - Si está marcada «Otra» (o, en el tope, «Cambiar el plan»), la respuesta es el texto del comentario, y es obligatorio.
  - Si está marcada otra opción y además hay comentario, el comentario es un matiz de la respuesta: se apunta con ella.

Una duda abierta de `dudas.md` que no está en la ronda no se toca: sigue abierta, y la fábrica la preguntará en otra ronda.

## 2. ¿Falta algo?

**Falta algo** si alguna duda de la ronda tiene cero casillas o más de una, si tiene «Otra» (o «Cambiar el plan») sin su comentario `D-nn:`, o si el comentario de una respuesta no se entiende o contradice la opción marcada.

Entonces **no se apunta nada**: ni `dudas.md`, ni commit. El resultado es `Humano`, con un comentario que dice solo lo que falta (las dudas que están bien no se repiten) y que empieza **exactamente** por el título `### Falta algo en tu respuesta`:

```markdown
### Falta algo en tu respuesta
@<persona>, en <url de la ronda>:
- D-02: no hay ninguna casilla marcada.
- D-03: has marcado «Otra», pero no hay ningún comentario `D-03: ...`.

Corrígelo allí y vuelve a mover la tarjeta a **Respondido**.
```

Ese título es el que deja abierta la misma ronda: la persona corrige ahí sus casillas, sin perder lo marcado.

## 3. Apuntar las respuestas

Si no falta nada, por cada duda de la ronda:

1. En `<carpeta>/dudas.md`: la respuesta en `Respuesta:`, la casilla elegida marcada en `Opciones` (`[x]`; «Otra» si no es ninguna de las opciones) y `Estado: [x]`. `Respuesta:` dice también de dónde viene: `(desde GitHub, <persona>)`.
2. Si la respuesta cambia un plan, se apunta también en `<carpeta>/cambios-plan.md` como un cambio `[ ]`, con `· Prueba: D-nn` y `· Lo apuntó la persona` y, si es de `prd.md`, con `· Aprobado por la persona (D-nn)`. Los planes no se cambian aquí: los cambia `do-factory-fase-planeando` en una vuelta siguiente.

Después, **un solo commit** con lo que se haya tocado, todo dentro de `<carpeta>`, en la rama del issue y **sin push** (los commits los sube la fábrica):

```bash
git add <carpeta>
git commit -m "[Humano] Dudas resueltas: <resumen en una línea>"
```

El commit es lo que le dice a `do-factory-siguiente-fase` que las respuestas son de la persona.

El resultado es `Pendiente`: el issue vuelve al bucle. El comentario empieza por `### Dudas resueltas` (**nunca** por `### Falta algo en tu respuesta`, que dejaría la ronda abierta):

```markdown
### Dudas resueltas
- D-01 · <pregunta> → <respuesta>
- D-02 · <pregunta> → <respuesta>
- **Desde**: <url de la ronda>
```

Los commits no se ponen: la fábrica los añade al publicarlo, después de subirlos.

## 4. La ronda del tope de vueltas

La fábrica la abre cuando lleva muchas vueltas en el issue sin terminarlo. Tiene una sola duda, `D-tope · ¿Qué hace la fábrica con este issue?`, que solo está en el comentario de la ronda, con cuatro casillas. Se lee como las demás (1 y 2) y, según la casilla:

- **«Seguir otras N vueltas»** u **«Otra»**: se apunta al final de `<carpeta>/dudas.md` como una duda ya resuelta, `## D-tope · vuelta <vuelta> · ¿Qué hace la fábrica con este issue?` (`Estado: [x]`, con sus opciones, la elegida marcada y su `Respuesta:`; la vuelta la distingue de la de otro tope anterior). Después, el commit y el comentario de 3. Resultado `Pendiente`.
- **«Cambiar el plan»**: el cambio que pide el comentario `D-tope:` va a `<carpeta>/cambios-plan.md`, como en 3.2, con `· Prueba: D-tope`. Después, el commit y el comentario de 3. Resultado `Pendiente`.
- **«Cerrarlo sin fusionar»**: resultado `Cerrar`, **sin commits** y con el **comentario vacío**: el cierre lo hace la fábrica, que conserva la rama del issue en GitHub.

## 5. Al terminar (obligatorio)

- **Solo se toca `<carpeta>`**: un commit que cambie cualquier otro fichero hace que la fábrica descarte todos.
- Con `Humano` o `Cerrar`, **ningún commit**: si los hay, la fábrica los descarta y la respuesta no se aplica. Lo que quede sin commit se tira al acabar la sesión.
- La sesión termina en la rama del issue, sin nada a medias y **sin push**.

La salida estructurada, con el esquema `esquemas/respuestas-dudas.v1.json` de la carpeta de la entrada:

- `version`: `1`.
- `resultado`: `Pendiente`, `Humano` o `Cerrar`.
- `comentario`: el de 3 con `Pendiente`, el de 2 con `Humano` y vacío con `Cerrar`. Va sin marcas (`<!--`): la fábrica lo publica tal cual en el issue.

No se comenta en el issue ni se mueve: lo hace la fábrica con esta salida.
