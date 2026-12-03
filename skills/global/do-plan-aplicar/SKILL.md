---
name: do-plan-aplicar
description: Aplica un plan guardado en la carpeta de planes (entrada planes de agents.config.json, por defecto agents_plans), en AAAA-MM-DD-slug/, sea de la clase que sea. Sin argumento busca el último plan (la hoja más reciente de la cadena de sources) y pregunta con AskUserQuestion si es ese, resumiéndolo en dos líneas con su title y description; si no lo es, pide la ruta. Luego lee el plan entero y toda su cadena de planes anteriores, y lo ejecuta respetando su intención, lo descartado y lo que queda fuera de alcance. Usar cuando se pida aplicar, ejecutar o llevar a cabo un plan.
argument-hint: "[ruta del plan .md, carpeta del proyecto o slug]"
disable-model-invocation: true
---

# /do-plan-aplicar [ruta]

Ejecuta un plan que se escribió antes, con `/do-plan` o con cualquier otro
skill. Los planes de un proyecto viven juntos en
`<planes>/AAAA-MM-DD-slug/`, un fichero por plan (`diseno.md`,
`tareas.md`...), con anexos opcionales en subcarpetas (`diseno/`). Cada plan
lleva `type: plan` en su cabecera YAML y, si parte de otro, un `sources` que lo
nombra (una entrada `- resource: <ruta>` por fuente; con `/` inicial, la ruta
parte de la raíz del repositorio).

`<planes>` y `<wiki>` son las entradas `planes` y `wiki` del `agents.config.json`
de la raíz del repositorio (por defecto `agents_plans` y `agents_wiki`). Las da
`planes.py carpetas`.

Para buscar planes se usa el script de apoyo de `/do-plan`, desde la carpeta en
la que se arrancó Claude (la misma que usa `/do-plan`):

```bash
python3 "$HOME/.claude/skills/do-plan/planes.py" hojas [carpeta]
python3 "$HOME/.claude/skills/do-plan/planes.py" cadena <ruta-del-plan>
python3 "$HOME/.claude/skills/do-plan/planes.py" carpetas
```

- `hojas`: los planes que ningún otro nombra en su `sources` (las **hojas**: el
  último plan de cada rama), del modificado más recientemente al más antiguo.
  Sin carpeta mira todo `<planes>`; con la carpeta de un proyecto, solo ese.
  Una línea por hoja: ruta, fecha, `title` y `description`, separados por
  tabuladores. Los anexos nunca salen.
- `cadena`: el plan y todos sus antecesores siguiendo `sources`, del primero
  al pedido, con el mismo formato; avisa de las rutas que no existen. Si un
  `sources` nombra un fichero que no es un plan (un anexo, una página de la
  wiki), sale también en la lista; las URLs no se siguen.
- `carpetas`: `<planes>` y `<wiki>`, separadas por un tabulador.

## 1. Elegir el plan

- **Con argumento**: es el plan a aplicar. Con argumento no se pregunta si es
  el plan: ya lo ha dicho el usuario.
  - Una ruta a un `.md`: ese es el plan.
  - Una carpeta de proyecto o solo su slug (`2026-11-22-exportar-a-csv`,
    que se busca en `<planes>/`): el plan es su hoja (`planes.py hojas
    <carpeta>`). Si tiene varias, preguntar con `AskUserQuestion` cuál.
  - Si no existe, decirlo y pedir la ruta.
- **Sin argumento**: el último plan es la primera línea de `planes.py hojas`
  (la hoja modificada más recientemente). Si su proyecto tiene más hojas, se
  pregunta cuál en la misma pregunta, cada hoja como una opción.
  - Si no hay ningún plan, decirlo y pedir la ruta del plan en texto. Parar
    hasta que la dé.
  - Preguntar con **`AskUserQuestion`** si es ese. La pregunta lleva la ruta y
    **un resumen del plan en dos líneas**, sacado de su `title` y su
    `description`. Por ejemplo:

    > ¿Aplico el plan `<planes>/2026-11-22-exportar-a-csv/diseno.md`?
    > Diseño de la exportación a CSV: columnas, formato del fichero y botón
    > de descarga en el listado.

    Opciones:
    - «Sí, aplicar este plan (Recomendado)».
    - «No, es otro plan»: el usuario tendrá que indicar qué fichero.

    Si hay más hojas en otros proyectos, en la descripción de la opción «No» se
    pueden nombrar las dos o tres siguientes para orientar, pero no se ofrecen
    como opciones.
  - **Si responde «No»**, o escribe otra cosa en «Other»: si lo escrito es una
    ruta o un slug, ese es el plan; si no, pedir en texto la ruta del plan y
    esperar. Con la ruta nueva no se vuelve a preguntar si es ese.

## 2. Antes de empezar

- **Se aplica el plan que se pida, sea de la clase que sea**: saber si un plan
  se puede aplicar es cosa del usuario.
- **Leer la cadena entera**: `planes.py cadena <plan>` y leer cada fichero de
  la lista, del primero al último, con los anexos que enlazan. Los anteriores dan
  el porqué y las restricciones (sus Decisiones, Descartado y Fuera de alcance
  siguen valiendo); si el plan tiene una sección «Discrepancias con los planes
  anteriores», manda lo que dice el plan sobre lo de los anteriores.
- Leer el plan **entero**, no solo los pasos. Lo que manda es la
  **Intención**: si un paso choca con la realidad (el fichero ya no es como
  dice el plan, la documentación ha cambiado), se decide pensando en el
  porqué del plan, no siguiendo la letra.
- Leer los ficheros y enlaces que cita el **Contexto** y comprobar que
  siguen como dice el plan. Si algo ha cambiado tanto que el plan ya no vale,
  decirlo y preguntar antes de seguir.
- **Dudas pendientes**: si el plan tiene alguna sin resolver, preguntarla antes
  de empezar (con `AskUserQuestion` si las respuestas son cerradas). No se
  resuelve suponiendo.

## 3. Aplicarlo

- Seguir el cuerpo del plan en su orden, con las **Decisiones** tomadas como
  ya acordadas: no se vuelven a preguntar.
- **Descartado**: no se hace nada de lo que hay ahí, aunque parezca buena
  idea por el camino.
- **Fuera de alcance**: no se toca, aunque esté al lado y sea fácil. Si se ve
  algo que convendría hacer, se apunta para el resumen final.
- Siguen valiendo todas las instrucciones del proyecto (`AGENTS.md`,
  `CLAUDE.md` o las que tenga).
- Si aparece una decisión que el plan no prevé y que solo puede tomar el
  usuario, preguntarla; lo que tenga una respuesta obvia a la luz de la
  intención, se decide y se cuenta al final.
- El plan no se modifica, ni los anteriores de su cadena.

## 4. Actualizar la documentación

Es el último paso de aplicar un plan, siempre, aunque el plan no lo pida: la
documentación del proyecto (`<wiki>/`) solo se actualiza aquí, en el mismo cambio
que modifica el proyecto, porque cuenta cómo es ahora. Mientras se planificaba
no se tocó.

**Si el proyecto no tiene `<wiki>/`, este paso no se hace**: se dice
en el resumen final y se pasa al 5.

La actualizan **cuatro subagentes**, uno por cada clase de página (los tipos
son los del skill `k-wiki-read`). Cada uno lee los planes y escribe solo en sus
ficheros, así que ninguno pisa a otro:

| Subagente | Sus ficheros | Qué hace |
|-----------|--------------|----------|
| Intención | Páginas `type: intencion` fuera de los temas | Qué hace ahora la aplicación: usuarios, conceptos del dominio, pantallas. Sale sobre todo de la especificación |
| Técnico | Páginas `type: tecnico` fuera de los temas | Cómo está hecho o cómo se trabaja ahora. Sale sobre todo del análisis y del diseño |
| Decisiones | Ficheros `type: decision` fuera de los temas | Los ADR nuevos y los que se reescriben o se quitan. Sale de las candidatas a ADR y de lo Descartado de toda la cadena |
| Temas | Todo lo que hay dentro de las carpetas de tema, con sus ficheros de decisiones | Actualiza los temas afectados, y decide si hace falta un tema nuevo o partir en dos o tres uno que ya es muy grande |

### Antes de lanzarlos

- **Qué se ha hecho de verdad**: resumir lo aplicado y en qué se ha hecho
  distinto del plan (con `git diff` delante). Los subagentes no han visto
  esta conversación: el resumen les dice dónde mirar y por qué se hizo así, y
  el código se lo leen ellos.
- **Las decisiones que han salido al aplicar** y hay que recordar, que no
  están en ningún plan.
- **Numerar los ADR nuevos**: con la sección «Documentación» del plan y las
  candidatas a ADR de la cadena, dar a cada ADR nuevo su fichero y su número
  (el siguiente correlativo de ese fichero). Así los cuatro citan cada
  decisión con el mismo número aunque trabajen a la vez.

### Qué se le dice a cada uno

Un subagente no ve esta conversación: su prompt lleva todo lo que necesita.

- La lista de planes de la cadena (`planes.py cadena <plan>`), del primero al
  último, para que los lea enteros con sus anexos, y la sección
  «Documentación» del plan aplicado como punto de partida.
- El resumen de lo hecho, las desviaciones y las decisiones nuevas, y la
  numeración de los ADR.
- Qué ficheros son suyos (la fila de la tabla) y que **no toca ningún otro**:
  ni las páginas de los otros tres, ni `<wiki>/index.md`, ni el código, ni los
  planes. Si ve que hay que cambiar algo que no es suyo, lo dice en su
  respuesta.
- Que lea antes `<wiki>/index.md` y los skills `k-wiki-read` y `k-wiki-update`
  (`~/.claude/skills/k-wiki-read/SKILL.md` y `~/.claude/skills/k-wiki-update/SKILL.md`),
  y los siga. Se le da ya resuelta la carpeta `<wiki>`.
- **Que lea el código tal como ha quedado** (y el `git diff` de lo aplicado):
  es la fuente de lo que escribe. Se escribe lo que se ha hecho, no lo que
  decía el plan; los planes dan el porqué y el resumen dice dónde mirar.
- **Sin enlaces ni menciones a `<planes>/`**: los planes no se mantienen y quedan
  desfasados. Lo que valga de ellos (el porqué, lo descartado) se reescribe en
  la wiki para que se entienda sin leerlos.
- Que si no hay nada que cambiar en sus ficheros, no toque nada y lo diga.
- Que devuelva qué ha cambiado en cada fichero, las páginas que ha creado,
  movido o borrado y las `description` que han cambiado.

Además, a cada uno lo suyo:

- **Decisiones**: un ADR nuevo va al final de su fichero con el número que se
  le ha dado; si cambia uno que ya existe, se reescribe; si deja de valer, se
  quita.
- **Técnico** y **Temas**: la regla que sale de una decisión se escribe
  también en la página que la aplica, citando el ADR por su número.
- **Temas**: antes de escribir decide, y lo explica en su respuesta, si lo
  hecho cabe en un tema que ya existe, si es un asunto amplio nuevo que
  merece su propio tema, o si un tema ha crecido tanto que conviene partirlo
  en dos o tres. Crea, parte y reescribe temas siguiendo la sección «Temas»
  del skill `k-wiki-update`. Si para crear un tema hay que mover dentro una
  página que hoy está fuera, la mueve él.

### Orden

1. **Intención, Técnico y Decisiones a la vez**, en un solo mensaje con las
   tres llamadas a `Agent`.
2. **Temas después**, cuando han terminado los tres: es el único que puede
   mover páginas de sitio, y así no se las mueve a otro mientras escribe. Se
   le pasa también lo que han devuelto los otros tres.
3. **Yo, al final**: actualizar `<wiki>/index.md` con las páginas creadas,
   movidas o borradas y las `description` que han cambiado; hacer lo que
   algún subagente haya dicho que había que cambiar fuera de sus ficheros; y
   repasar el `git diff` de `<wiki>/` entero: que las páginas no se contradigan
   entre sí ni con el código, que los ADR se citen con su número y que no
   haya enlaces rotos ni menciones a `<planes>/`.

**Si el plan se aplica por partes** (varias sesiones o commits), cada parte
actualiza así la documentación de lo que deja hecho: no se espera al final.
Si ningún subagente ha cambiado nada, se dice en el resumen.

## 5. Al terminar

Resumen breve:

- Qué se ha hecho, paso por paso del plan, y lo que se haya cambiado.
- Qué páginas de la documentación se han actualizado y qué ADR son nuevos o se
  han reescrito.
- Lo que no se ha podido hacer o se ha hecho distinto del plan, y por qué.
- Lo que se haya visto fuera de alcance que convendría hacer otro día.
- Si se han cambiado muchas cosas, sugerir commit.
