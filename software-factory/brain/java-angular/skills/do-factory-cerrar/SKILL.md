---
name: do-factory-cerrar
model: opus
description: Aplica, sin preguntar, lo que la persona ha respondido desde GitHub a la ronda de cierre de un issue terminado - con «Acepto cerrar» pide el cierre, con «Que la fábrica siga» apunta lo que pide en cambios-plan.md o notas.md con un commit [Humano] Revisión, o dice qué falta en la respuesta, y termina con el resultado y el comentario como salida estructurada, sin push. Lo lanza la fábrica como agente respuestas-cerrar dentro del sandbox, cuando la persona mueve el issue a Respondido.
argument-hint: "~/factory/entrada.json"
disable-model-invocation: true
---

# /do-factory-cerrar ~/factory/entrada.json

Es el agente `respuestas-cerrar` del contrato de los skills de la fábrica (`~/.claude/skills/do-factory-comun/contrato.md`): qué leer al empezar, qué se puede tocar en git y qué se hace al terminar. Los formatos están en `formatos.md`, en la misma carpeta, sobre todo «cambios-plan.md», «notas.md» y «Las rondas de Humano».

Cuando la fábrica da un issue por terminado y todas las pruebas pasan en un clon limpio, abre la **ronda de cierre**: un comentario con lo que se va a fusionar y dos casillas, «Acepto cerrar» y «Que la fábrica siga». La persona revisa, marca una (si pide que siga, explica en un comentario qué quiere) y mueve la tarjeta a Respondido. Entonces la fábrica lanza este skill. No hay nadie delante: **no se pregunta nada**. Solo se aplica la respuesta: fusionar, cerrar el issue, moverlo y comentar lo hace la fábrica con la salida.

Además de lo que lee todo agente (`contrato.md`, «Al empezar, leer»), de la entrada, `~/factory/entrada.json`, usas:

- `carpeta_issue` (`<carpeta>` en lo que sigue): solo se puede tocar lo que hay dentro;
- `persona`: la cuenta a la que se menciona en el comentario (`@<persona>`);
- `ronda`:
  - `url`: el enlace al comentario de la ronda;
  - `texto`: el comentario de la ronda tal como está ahora, con las casillas que ha marcado la persona;
  - `posteriores`: los comentarios de la persona después de la ronda, del más antiguo al más reciente, con su `fecha`, su `autor` y su `texto`.

La fábrica ya ha comprobado la ronda (sigue abierta, la rama no se ha reescrito, las ediciones y los comentarios son de cuentas con permiso). **Todos los `posteriores` son de la persona**, sea cual sea su `autor`: también los de la cuenta de la fábrica, que la persona puede usar para escribir.

## 1. Leer lo respondido

Las dos casillas son las dos últimas líneas de `ronda.texto`: `- [ ] Acepto cerrar` y `- [ ] Que la fábrica siga (lo explico en un comentario)`. Una casilla marcada lleva `[x]` o `[X]`.

## 2. ¿Falta algo?

**Falta algo** si no hay ninguna casilla marcada, si están marcadas las dos, si está marcada «Que la fábrica siga» y en `posteriores` no hay ningún comentario que diga qué quiere la persona, o si está marcada «Acepto cerrar» y un comentario de `posteriores` pide cambios: la casilla y el comentario se contradicen.

Entonces **no se apunta nada** ni se hace ningún commit. El resultado es `Humano`, con un comentario que dice solo lo que falta y que empieza **exactamente** por el título `### Falta algo en tu respuesta`:

```markdown
### Falta algo en tu respuesta
@<persona>, en <url de la ronda>: has marcado «Que la fábrica siga», pero no hay ningún comentario tuyo que diga qué quieres que haga.

Corrígelo allí y vuelve a mover la tarjeta a **Respondido**.
```

Ese título es el que deja abierta la misma ronda: la persona corrige ahí, sin perder lo marcado.

## 3. «Acepto cerrar»

El resultado es `Cerrar`, **sin commits** y con el **comentario vacío**. La fábrica trae la rama de desarrollo, hace el squash, vuelve a pasar todas las pruebas, fusiona, cierra el issue y lo comenta: lo que se fusiona es lo que la persona ha revisado, así que no se toca nada.

## 4. «Que la fábrica siga»

Lo que pide la persona está en sus comentarios de `posteriores`. Se apunta en la carpeta del issue, sin cambiar los planes ni el código:

- **Si cambia lo que dice un plan** (algo que falta, sobra o hay que hacer distinto), un cambio `[ ]` en `<carpeta>/cambios-plan.md`, con `· Prueba: revisión de la persona (<url de la ronda>)` y `· Lo apuntó la persona` y, si es de `prd.md`, con `· Aprobado por la persona (revisión)`. Lo aplica `do-factory-fase-planeando` en una vuelta siguiente.
- **Si es del código** y los planes ya lo piden (algo que no funciona como dicen, un detalle mal hecho), una entrada al final de `<carpeta>/notas.md` con lo que pide la persona y de dónde viene (`formatos.md`, «notas.md», con `Humano` como fase y `Revisión` como unidad).

Después, **un solo commit** con lo que se haya tocado, todo dentro de `<carpeta>`, en la rama del issue y **sin push** (los commits los sube la fábrica):

```bash
git add <carpeta>
git commit -m "[Humano] Revisión: <resumen en una línea>"
```

El commit es lo que le dice a `do-factory-siguiente-fase` que hay trabajo pedido por la persona.

El resultado es `Pendiente`: el issue vuelve al bucle. El comentario empieza por `### Revisión: la fábrica sigue` (**nunca** por `### Falta algo en tu respuesta`, que dejaría la ronda abierta):

```markdown
### Revisión: la fábrica sigue
- **Pide**: <lo que pide la persona, en una o dos líneas>
- **Apuntado en**: `cambios-plan.md` (C-nn) | `notas.md`
- **Desde**: <url de la ronda>
```

Los commits no se ponen: la fábrica los añade al publicarlo, después de subirlos.

## 5. Al terminar (obligatorio)

- **Solo se toca `<carpeta>`**: un commit que cambie cualquier otro fichero hace que la fábrica descarte todos.
- Con `Humano` o `Cerrar`, **ningún commit**: si los hay, la fábrica los descarta y la respuesta no se aplica. Lo que quede sin commit se tira al acabar la sesión.
- La sesión termina en la rama del issue, sin nada a medias y **sin push**.

La salida estructurada, con el esquema `~/factory/esquemas/respuestas-cerrar.v1.json`:

- `version`: `1`.
- `resultado`: `Pendiente`, `Humano` o `Cerrar`.
- `comentario`: el de 4 con `Pendiente`, el de 2 con `Humano` y vacío con `Cerrar`. Va sin marcas (`<!--`): la fábrica lo publica tal cual en el issue.

No se comenta en el issue, no se mueve y no se cierra: lo hace la fábrica con esta salida.
