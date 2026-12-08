---
description: Qué tiene que hacer el front de human-markdown para que todos los tipos de artefacto sigan el mismo patrón (completo, resumido, solo-codigo y plural), con la cabecera fija en los diálogos de ficha y «artefacto» como único término en lugar de «pieza».
sources:
  - resource: /agents_wiki/human-markdown/front/arquitectura.md
---

# PRD · Todos los artefactos se enseñan igual

Qué hay que conseguir para que cada tipo de artefacto de human-markdown se enseñe siempre con los
mismos estilos, para arreglar la X de los diálogos de ficha y para usar una sola palabra,
«artefacto». Es un PRD: no es un diseño técnico ni una lista de tareas.

## Intención

El patrón de artefactos (un componente singular y uno plural por tipo) ya lo siguen las cinco reglas
y las operaciones. Los demás tipos se siguen pintando cada uno a su manera según el sitio: la misma
cosa sale como tarjeta, como chip, como texto suelto o como una línea distinta en cada vista. Falta
definir, tipo por tipo, cómo tiene que verse cada uno, para poder aplicarlo después sin decidir
sobre la marcha.

De aplicar el patrón a las reglas salieron además dos cosas:

- En el diálogo de una ficha, al desplazarse, la X de cerrar queda flotando sobre el contenido.
- El dominio dice «pieza» y el front dice «artefacto» para casi lo mismo.

## Contexto

- El patrón actual está en [la arquitectura del front](/agents_wiki/human-markdown/front/arquitectura.md),
  sección «Artefactos» (ADR-14 y ADR-15 de `front/ADR.md`).
- **Siguen el patrón:** validación (VAL), regla de negocio (RN), restricción (RES), campo calculado
  (CC), regla de pantalla (RUI) y operación. Hoy tienen los estilos `completo` y `resumido`.
- **No lo siguen:** entidad, campo, caso de uso, escenario, pantalla, requisito, actor y pendiente
  (supuesto S y pregunta Q).
- **La referencia de hoy** es el chip con solo el código (`R-01`): un clic abre una ventana emergente
  y un doble clic va al sitio. La tienen R, CU, ESC, P, S, Q y las reglas. Entidad, campo y actor no
  tienen código ni ventana emergente.
- Los pendientes no tienen check de revisión: su estado es la respuesta que se les da. El campo
  tampoco tiene check propio: se revisa con su entidad.
- Las fichas de entidad y de pantalla se abren como página y también en un diálogo desde los
  diagramas.

## Los estilos

Cada artefacto tiene un singular con estos estilos:

| Estilo | Qué es | Quién lo tiene |
|--------|--------|----------------|
| `completo` | Todo lo del artefacto | Todos |
| `resumido` | Un chip que lleva a su ficha o a su sitio. Sin check | Todos |
| `solo-codigo` | El chip con solo el código, el de hoy: un clic abre la ventana emergente y un doble clic va al sitio | Los que tienen código: R, CU, ESC, P, S, Q, VAL, RN, RES, CC y RUI |

Y un **plural**, que enseña varios.

**Cuál se usa al mencionar un artefacto dentro de otra cosa** (ver la
[comparación](prd/chips.png), opción 1):

- Donde hoy sale solo el código, `solo-codigo`: se ve igual que hoy.
- Donde hoy sale también el nombre, o el artefacto se enseña como un dato aparte, `resumido`.
- Dentro de una frase (el texto de un paso o de una regla), un nombre se queda como texto. Los
  códigos que ya son referencias siguen siéndolo.

**Al aplicar el patrón todo se ve como hoy, salvo lo que este documento dice que cambia.** Se
conservan el check de revisión, el progreso, el destacado al llegar por una dirección y el robot
para pedir cambios.

## Los artefactos que ya lo siguen

- **Reglas (VAL, RN, RES, CC, RUI):** ganan `solo-codigo`. Su `resumido` deja de ser una línea con
  check y pasa a ser un chip con el código y el texto recortado, que lleva a la regla
  ([comparación](prd/reglas.png), opción 2). El `completo` y las tablas no cambian.
- **Operación:** no cambia. No tiene código, así que no tiene `solo-codigo`.

## Los ocho que faltan

### Entidad

- **`completo`:** la ficha de hoy.
- **`resumido`:** chip con el nombre, que lleva a su ficha.
- **Plural:** tabla con check: nombre, descripción, número de campos y número de operaciones. De
  momento no se usa en ningún sitio.
- **Cambia a la vista:** toda mención de una entidad como dato (los «Datos» de la ficha de pantalla,
  el «Dónde» de una regla) es su chip `resumido`. También el tipo de una relación en la tabla de
  campos, que conserva su texto («Lista de Movimientos»)
  ([comparación](prd/dudas.png), 1A).

### Campo

- **`completo`:** una línea con nombre, tipo, si es obligatorio o calculado, notas y sus reglas. Hoy
  un campo no se enseña suelto en ningún sitio.
- **`resumido`:** chip que lleva a la ficha de su entidad. Pone solo el nombre (`importe`) cuando la
  entidad se sabe por dónde se está, y `Cuenta.saldo` cuando no.
- **Plural:** la tabla de campos de hoy, con sus relaciones. Sin check.
- **Cambia a la vista:** los campos que se mencionan como dato son su chip `resumido`: los de «Puede
  enviar» de una operación, la columna «Campo» de los campos calculados y el `Cuenta.estado` de la
  vista Estados ([comparación](prd/dudas.png), 2A).

### Caso de uso

- **`completo`:** el panel de hoy (check, código, nombre, requisitos y las pestañas Flujo,
  Escenarios y Descripción).
- **`resumido`:** chip «CU-01 · nombre», que lleva al caso.
- **`solo-codigo`:** el chip `CU-01`.
- **Plural:** tabla con check: código, nombre, actor y requisitos. De momento no se usa.
- **Ventana emergente:** su resumen propio, el de hoy.
- **Cambia a la vista:** en la ficha de un actor, las tarjetas de casos de uso pasan a ser chips
  `resumido`. Ahí dejan de verse sus requisitos y su número de pasos y alternativas.

### Escenario

- **`completo`:** la tarjeta de hoy.
- **`resumido`:** chip «ESC-01 · nombre», que lleva a su caso de uso, al escenario.
- **`solo-codigo`:** el chip `ESC-01`.
- **Plural:** las tarjetas de hoy, una por escenario.
- **Cambia a la vista:** la ventana emergente enseña el escenario `completo`, así que gana el check y
  los pasos.

### Pantalla

- **`completo`:** la ficha de hoy.
- **`resumido`:** chip «P-04 · nombre», que lleva a su ficha.
- **`solo-codigo`:** el chip `P-04`.
- **Plural:** tabla con check: código, nombre, datos y casos de uso. De momento no se usa.
- **Ventana emergente:** su resumen propio, el de hoy (nombre y boceto pequeño).
- **Cambia a la vista:** el «Dónde» de una regla de pantalla pasa de `P-04` a «P-04 · nombre», y
  sigue llevando a la pantalla.

### Requisito

- **`completo`:** la fila de hoy (check, código, texto y lo que lo cubre). Suelto, fuera de la
  tabla, enseña además la prioridad.
- **`resumido`:** chip con el código y el texto recortado («R-01 · El cliente puede ver…»); el texto
  entero se lee al pasar el ratón.
- **`solo-codigo`:** el chip `R-01`.
- **Plural:** tabla con check: código, requisito y lo que lo cubre.
- **Cambia a la vista:** la vista Requisitos pasa a tablas, agrupadas por prioridad como hoy. La
  ventana emergente enseña el requisito `completo`.

### Actor

- **`completo`:** la ficha de hoy, con sus casos de uso y sus operaciones sueltas como chips
  `resumido` en vez de tarjetas.
- **`resumido`:** chip con el nombre, que lleva a su ficha.
- **Plural:** tabla con check: nombre, cómo se identifica y casos de uso. De momento no se usa.
- **Cambia a la vista:** el actor mencionado como dato (el «👤 Cliente» de una operación, el actor de
  un caso de uso) es su chip `resumido`. Si son varios, un chip por cada uno.

#### Toda operación tiene un actor que existe

Para que el chip lleve siempre a algún sitio, **toda operación que se permite lleva un actor
declarado en la especificación**. Las operaciones que no se permiten no llevan actor.

- Lo que ejecuta el propio sistema (por ejemplo, tareas periódicas) lo hace un actor llamado
  `System`, que se declara como cualquier otro actor.
- `human-markdown build` da error si una operación permitida no tiene actor o si no existe, con la
  misma regla que ya aplica a los casos de uso. Hoy el actor de una operación es texto libre.
- El formato del skill `human-markdown` y su especificación de ejemplo se actualizan para cumplirlo.

### Pendiente (supuesto y pregunta)

- **`completo`:** el elemento de hoy (código, texto, Confirmar y Corregir o la respuesta, y sus
  avisos).
- **`resumido`:** chip con el código y el texto recortado, que lleva a la vista Pendiente.
- **`solo-codigo`:** el chip `S-01` o `Q-01`.
- **Plural:** tabla con código, texto y respuesta, desde la que se contesta. Sin check de revisión.
- **Cambia a la vista:** la vista Pendiente pasa a tablas (supuestos y preguntas separados, como
  hoy). La sección «Pendiente» de la ficha de pantalla enseña esa misma tabla y se puede contestar
  ahí. La ventana emergente enseña el pendiente `completo`.

## La cabecera de los diálogos de ficha

En el diálogo de una ficha de entidad o de pantalla, la cabecera de la ficha (check, código y
nombre) y la X de cerrar se quedan fijas arriba, y se desplaza solo lo de debajo. Se llega hasta el
final del contenido. Las fichas vistas como página no cambian.

## Una sola palabra: «artefacto»

«Artefacto» sustituye a «pieza» en todo: la wiki (el glosario del dominio incluido, con una sola
definición), el código y sus comentarios, los textos que ve la persona en la app (por ejemplo,
«de 40 piezas por revisar») y el skill `human-markdown`. «Pieza» se respeta donde significa otra
cosa (las dos piezas de un diálogo).

La definición es la que hoy tiene «pieza» en el dominio: cualquier cosa de la especificación que se
puede señalar, revisar o pedir que cambie.

## Cómo se sabe que está conseguido

- Los catorce tipos (las cinco reglas, la operación y los ocho de arriba) tienen sus estilos y su
  plural, y en cada sitio de la app donde se mencionan se usa el estilo que toca.
- Fuera de lo que aquí dice que cambia, la app se ve y se comporta como antes.
- En el diálogo de una ficha, la X nunca queda encima del contenido.
- No queda «pieza» con el sentido de artefacto en la wiki, el código, la app ni el skill.
- `human-markdown build` rechaza una operación permitida sin un actor que exista, y la
  especificación de ejemplo del skill compila.

## Decisiones

- **Tres estilos: `completo`, `resumido` y `solo-codigo`.** La referencia de código de hoy es un
  estilo del propio artefacto. Candidata a ADR (`agents_wiki/human-markdown/front/ADR.md`, reescribe
  ADR-14).
- **Chips de código y chips con nombre conviven:** donde hoy sale solo el código no cambia nada, para
  que los textos no se llenen de nombres largos.
- **El `resumido` es un chip que enlaza, sin check, también en las reglas**, que así quedan como los
  demás.
- **La ventana emergente no siempre enseña el `completo`:** lo hace donde es pequeño (reglas,
  escenario, requisito, pendiente); caso de uso y pantalla conservan su resumen.
- **Tablas con check para requisitos, entidades, actores, casos de uso y pantallas.** Las cuatro
  últimas se definen aunque de momento no se usen. Los pendientes también van en tabla; los
  escenarios siguen en tarjetas y los campos, en su tabla de hoy.
- **Solo «artefacto»**, para no tener dos palabras para lo mismo.
- **Cabecera fija con la X** en los diálogos de ficha, para ver siempre qué se está mirando.
- **El actor es obligatorio en toda operación que se permite**, y existe; lo automático lo hace
  `System`, un actor habitual en las aplicaciones. Candidata a ADR
  (`agents_wiki/human-markdown/back/ADR.md`).

## Dudas pendientes

Nada.

## Descartado

- **`resumido` como línea con check:** donde se menciona un artefacto dentro de otro hace falta algo
  que quepa y lleve a él.
- **Que el chip de código sea el único resumen:** donde hoy se ve el nombre dejaría de verse.
- **Id y nombre en todas partes:** los textos y las listas de códigos se llenarían.
- **La ventana emergente siempre con el `completo`:** la ficha de un caso de uso o de una pantalla no
  cabe.
- **X que se va con el scroll, o una barra solo para la X.**
- **Mantener «pieza» y «artefacto», o cambiarlo solo en la wiki:** quedarían sinónimos.
- **Convertir en enlaces los nombres que van dentro de frases.**
- **Actor de una operación como texto libre, o un chip sin enlace cuando no existe:** el actor
  siempre existe.

## Fuera de alcance

- El diseño técnico y las tareas.
- Las listas laterales de entidades, actores, casos de uso y pantallas: siguen como están.
- Las cajas de los diagramas, incluidas las tarjetas de pantalla de los diagramas y del árbol de un
  caso de uso.
- Componentes de artefacto para pasos, relaciones, estados y bocetos.
- Rediseñar los estilos `completo`.
- Añadir el actor `System` a la `spec.md` propia: lo hace quien la escribió, a mano.
