---
name: do-wiki-update
description: Actualiza la wiki a partir de los cambios que el programador ha hecho en git sobre código que escribió un agente con ayuda de esa misma wiki, para que el agente no repita los errores que se han corregido. Analiza el motivo de cada cambio y, salvo en lo de negocio (que se documenta tal cual), sube del caso concreto a la regla general de programación o de arquitectura que lo motivó, y la escribe en la página, el ADR, el glosario o el ejemplo que toque. Sin argumento mira los cambios sin commitear; también acepta un commit, un rango o una ruta. Usar cuando se pida actualizar la wiki con los cambios o correcciones hechas a mano, aprender de ellas o evitar que el agente vuelva a cometer esos errores.
argument-hint: "[commit, rango (HEAD~3..HEAD) o ruta; sin argumento, los cambios sin commitear]"
---

# /do-wiki-update [commit | rango | ruta]

Un agente programó con ayuda de la wiki y el programador corrigió el resultado. Cada corrección
es una pista de que la wiki no bastó para que el agente acertara a la primera. Este skill lee
esas correcciones, entiende **por qué** se hicieron y cambia la wiki para que la próxima vez no se
cometa el mismo error, ni ese ni otros de su misma clase.

Lo que importa no es anotar lo que cambió, sino **la regla general que lo motivó**. «En
`FacturaService` se movió el cálculo del IVA a `IvaCalculator`» no sirve; «La lógica de cálculo
va en una clase propia y no en el servicio que orquesta» sí.

**Antes de nada, cargar el skill `k-wiki`**: dice dónde está la wiki, cómo se organiza y cómo se
escribe, y este skill no lo repite. Todo lo que se escriba sigue sus reglas.

Las órdenes de este skill son de bash: en Windows, lánzalas con la herramienta Bash (Git Bash), no con PowerShell.

## 1. Reunir los cambios

- **Sin argumento**: los cambios sin commitear, indexados o no, y los ficheros nuevos sin seguir.

  ```bash
  git status --short
  git diff HEAD --stat
  git diff HEAD -- <fichero>
  ```
- **Con un commit o un rango** (`abc123`, `HEAD~3..HEAD`): `git show` / `git diff <rango>`.
- **Con una ruta**: solo los cambios de esa ruta.
- Si no hay ningún cambio, decirlo y parar.

Se descartan sin analizar los ficheros generados (compilados, `dist/`, `build/`, ficheros de
bloqueo de dependencias, mapas…) y los cambios en la propia wiki: estos últimos no son una
corrección que aprender, pero **sí se leen**, porque dicen lo que ya está documentado y evitan
duplicarlo.

Con diffs grandes, se va fichero a fichero, no todo de una vez. Si hay un issue, un plan o un
mensaje de commit que explique el cambio, se lee: es la mejor fuente de su motivo.

## 2. Leer la wiki que se usó

Se lee `index.md` y las páginas, `ADR.md` y temas que aplican a lo que se ha tocado (según
`k-wiki`). Hace falta saber qué decía la wiki **antes** de la corrección para entender por qué no
bastó.

## 3. Clasificar cada cambio

Cada cambio (o grupo de cambios que tienen el mismo motivo) cae en una de estas clases:

| Clase | Qué es | Qué se hace |
|-------|--------|-------------|
| **Negocio** | El código hacía algo distinto de lo que el negocio quiere: una regla, un cálculo, un flujo, un caso límite, un término | Es concreto por naturaleza. Se documenta **tal cual**, en `dominio/`, sin generalizar |
| **Técnico** | Programación o arquitectura: dónde va el código, cómo se estructura, qué patrón, qué librería o API, nombres, errores, seguridad, rendimiento, estilo, tests | Se **analiza** (paso 4) y se sube a la regla general |
| **Ruido** | Formato, un typo, un bug puntual sin lección general, trabajo nuevo del programador que nada tiene que ver con lo que escribió el agente, un cambio a medias | No se documenta. Se anota en el informe por qué se descarta |

Un mismo cambio puede ser de dos clases (una regla de negocio mal programada); se tratan las dos.

Hace falta distinguir una **corrección** de una **función nueva**: si el programador añadió algo que
el agente no había hecho, no hay error que evitar (aunque pueda haber algo que documentar según
`k-wiki`). Si no está claro qué es, se pregunta.

## 4. Analizar los cambios técnicos

Para cada cambio técnico, por orden:

1. **Qué había y qué hay ahora.** Lo que hizo el agente y lo que dejó el programador, en concreto.
2. **Por qué.** El motivo real, no la descripción del cambio. Se deduce del código, de su
   contexto, de los demás cambios y de la wiki. **No se inventa**: si hay más de un motivo
   plausible y cambian la regla, o no se ve ninguno, se pregunta al usuario con
   `AskUserQuestion`, dando como opciones los motivos que se barajan. Se agrupan las dudas en una
   sola pregunta.
3. **La regla general.** Se sube del caso a la clase de casos, con el mínimo de generalización que
   explica el motivo, ni más ni menos:
   - Demasiado concreta («en `UsuarioController` el método se llama `crear`») no evita nada: el
     próximo error será en otro sitio.
   - Demasiado amplia («escribe buen código») no dice nada.
   - Prueba: **dado un encargo nuevo, del mismo tipo pero en otro sitio, ¿la regla habría evitado
     el error?** Y también: ¿se puede aplicar sin juicio añadido?
4. **Por qué no la evitó la wiki.** Es lo que decide qué se cambia:
   - **No estaba**: se añade la regla.
   - **Estaba, pero era ambigua o incompleta**: se reescribe más precisa.
   - **Estaba, pero contradicha** por otra página, un ejemplo o una plantilla: se corrigen las dos
     para que digan lo mismo. Un ejemplo o una plantilla que ya tenía el error es la causa más
     habitual y la más grave: el agente copia el ejemplo antes que la prosa.
   - **Estaba, bien dicha, pero en un sitio donde no se iba a leer** (enterrada en una página
     que su `description` no anuncia, o en el tema equivocado): se mueve o se mejora la
     `description` y el `index.md`.
   - **Estaba, bien dicha y bien situada**: el agente no la siguió. No se repite por repetir.
     Si es una regla que se olvida, se hace más visible (más arriba, con un ejemplo de lo
     incorrecto y lo correcto); si no, no se cambia nada y se dice en el informe.
5. **Profundidad.** Unos cambios son pequeños y de motivo evidente (una convención, un matiz de la
   arquitectura): basta una frase en la página que lo aplica. Otros esconden una **decisión de
   fondo** (se eligió un enfoque entre varios y se descartó el del agente): ahí hay que contar el
   porqué y lo descartado, y eso es un ADR.

Los cambios que comparten motivo dan **una** regla, no una por cambio. Y una regla que ya cubre
otra de la wiki se fusiona con ella, no se añade al lado.

## 5. Decidir dónde va

Siguiendo el orden de `k-wiki` (qué páginas, nombre, carpeta, contenido):

| La lección es… | Va en… |
|----------------|--------|
| Una regla de negocio, un cálculo, un caso límite | La página de `dominio/` del concepto o del proceso, sin hablar de código |
| Una palabra con sentido propio, o un nombre que el código no respetaba | El `glosario.md` de la carpeta de lo que nombra |
| Cómo se hace algo en una parte (estructura, capas, patrones, errores, seguridad…) | La página técnica de esa parte, o su tema. Si es de todas las partes, en `comun/` |
| Una elección entre alternativas, con un porqué que no se deduce del código | Un ADR en el `ADR.md` de la carpeta de lo que decide, más la regla que sale de él **también en la página que la aplica**, citando el ADR |
| Cómo debe quedar un fichero que se genera | La plantilla o el ejemplo del tema, además de la prosa. **Mejor un buen ejemplo que una buena descripción** |

Antes de crear una página se mira si ya hay una que lo cuente: se cambia esa. Un ADR solo si lo es
según `k-wiki` (elección real, alternativas razonables, porqué no obvio): lo demás no lo es, por
mucho que se haya corregido.

## 6. Escribir

- Se reescribe lo que ya existe para que la wiki diga ahora lo correcto, **sin «antes era…»**, sin
  historia del cambio ni mención al commit, al programador o al error: la wiki cuenta cómo es el
  proyecto, no cómo se llegó a él.
- Reglas en afirmativo y con el porqué en una frase: «El cálculo va en una clase propia, no en el
  servicio, para poder probarlo sin base de datos». Si ayuda, se pone el contraejemplo de lo que
  no se hace.
- Se cita el código con su ruta; lo que no se pueda comprobar en él no se afirma.
- Se cuida el frontmatter (`description`) y se actualiza `index.md` si cambia o se crea algo.
- Si el proyecto no tiene wiki, se crea según `k-wiki` con lo que salga de este análisis; no se
  inventa más contenido.

## 7. Revisar el código restante

Una regla nueva puede estar incumplida en **otras partes del código** que no se han tocado. Se
busca (con `grep`, o con el índice del IDE si está) y, si hay casos, **no se corrigen**: se
listan en el informe para que el usuario decida.

También se mira si la regla choca con una página o un ADR existente. Si choca, se corrigen las
dos para que digan lo mismo; si el choque es una decisión del usuario, se le pregunta.

## 8. Informar

No se hace commit (para eso está `do-git-commit`). Se termina con un informe breve:

- **Aprendido**: por cada regla, el cambio que la originó (fichero y una frase), la regla general
  y dónde se escribió (ruta de la página, nº de ADR).
- **Descartado**: qué cambios no han dado nada y por qué (ruido, ya documentado y bien situado,
  función nueva).
- **Dudas**: lo que no se pudo saber y se ha dejado sin escribir.
- **Código que incumple la regla** y no se ha tocado.

## Qué no hacer

- No apuntar el cambio («se movió X a Y») en vez de la regla.
- No generalizar lo de negocio: una regla de negocio es concreta y se documenta tal cual.
- No documentar un bug puntual como si fuera una regla ni inventar motivos que no se ven.
- No añadir una regla que la wiki ya tiene dicha y bien situada.
- No tocar el código del proyecto, solo la wiki.
