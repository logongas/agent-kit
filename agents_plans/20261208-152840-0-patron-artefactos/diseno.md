---
description: Diseño técnico del PRD de artefactos - estilos completo, resumido y solo-codigo con su chip común, componentes singular y plural de los ocho tipos que faltan, actor obligatorio resuelto por build en spec.json, cabecera fija en los diálogos de ficha y «artefacto» en lugar de «pieza».
sources:
  - resource: prd.md
---

# Diseño · Todos los artefactos se enseñan igual

Cómo se hace en el código lo que pide el [PRD](prd.md): qué componentes, clases, inputs, ficheros y
cambios del back, del skill y de la wiki hacen falta. No es una lista de tareas: las tareas irán en
un `tareas.md` aparte.

## Intención

La del [PRD](prd.md): que cada tipo de artefacto se enseñe siempre con los mismos estilos
(`completo`, `resumido`, `solo-codigo` y un plural), que la X de los diálogos de ficha no tape el
contenido y que haya una sola palabra, «artefacto».

Esta fase decide **cómo**, para poder aplicarlo sin decidir sobre la marcha: qué componente es cada
cosa, qué hereda de qué, dónde vive cada lógica (por ejemplo, quién resuelve qué actores son
«Cliente») y qué hay que tocar en el back, en la especificación de ejemplo, en el skill y en la wiki.

## Contexto

Todo lo que sigue se ha comprobado leyendo el código (rutas relativas a `/human-markdown/front/src/app/`
salvo que se diga otra cosa).

- **Clases base** (`shared/common/artefacto/`): `Artefacto<T>` tiene los inputs `artefacto` y
  `estilo` (`EstiloArtefacto = 'completo' | 'resumido'`, por defecto `completo`) y los abstractos
  `claveRevision`, `idDom` y `ask`. `Artefactos<T>` tiene `artefactos` y `conDonde`. `sinId` lo
  declara cada subclase (`ArtefactoRegla`, `OperacionFicha`).
- **Reglas** (`features/regla/componentes/`): el `resumido` de hoy es una línea con check, `mlt-ref`
  y el texto, y **no se usa en ningún sitio de la app** (solo en los specs). El `completo` lo usa
  `ref-popover` con `sinId`. Los plurales son tablas (`mlt-tabla` sin tarjeta).
- **Operación** (`features/entidad/componentes/operacion/`): su `resumido` ya es un chip que enlaza
  («Entidad › Op», a `/entidades/<Entidad>`), sin check. El actor se pinta como
  `👤 <mlt-texto-enlazado [texto]="actor">`: texto libre, nunca enlace. «Puede enviar» son
  `mlt-chip mono` sin enlace.
- **Chip de solo código**: es `mlt-ref` (`features/referencia/componentes/ref/`): un `mlt-chip`
  pulsable con el tono de su tipo (`tonoDeTipo`: VAL `peligro`, RN `acento`, el resto `neutro`). Un
  clic abre `mlt-popover` con `mlt-ref-popover`, y un doble clic navega con `rutaDeReferencia`
  (`core/spec/enlaces.ts`). Solo admite los 11 tipos con código (`TIPOS_REF` de
  `core/spec/referencias.ts`). `mlt-texto-enlazado` convierte en `mlt-ref` los códigos de un texto.
- **`mlt-chip`** (`shared/ui/componentes/chip/`) tiene `tono`, `mono`, `iconoFinal`, `titulo`,
  `enlace`, `parametros`, `pulsable` y `ask`. Los tonos son `neutro`, `acento`, `peligro`, `exito`,
  `aviso` y `oscuro`.
- **Destacado (flash)**: cada página destaca por `document.getElementById(id)` el `id` que llega en
  la ruta (`/reglas/VAL-04`, `/casos/ESC-02`, `/requisitos/R-01`, `/pendiente/S-01`). Las fichas de
  entidad, pantalla y actor no tienen `id`.
- **Componentes de hoy de los ocho tipos**: `mlt-ficha-entidad` (`features/entidad/componentes/ficha-entidad`),
  la tabla de campos dentro de ella (`filas-campos.ts`), `mlt-caso-pane` y `mlt-escenario`
  (`features/caso-uso/componentes/`), `mlt-ficha-pantalla` (`features/pantalla/componentes/ficha-pantalla`),
  `mlt-requisito-fila` (`features/requisito/componentes/`), `mlt-actor-ficha`
  (`features/actor/componentes/`) y `mlt-pendiente-item` (`features/pendiente/componentes/`).
  Ninguno hereda de `Artefacto<T>`. El detalle de qué pinta cada uno y dónde se menciona está en la
  [parte 2](diseno-002.md).
- **Diálogos de ficha** (`features/entidad/dialogos/dialogo-entidad`,
  `features/pantalla/dialogos/dialogo-pantalla`): `mlt-dialogo` con tokens que ponen su cabecera en
  `position: absolute` y esconden el título; quien se desplaza es la ficha (`--ficha-*-overflow: auto`).
  La X está anclada a `mlt-dialogo`, que no se desplaza, y por eso queda encima del contenido.
- **Actor en el back** (`/human-markdown/back/src/conversion/`): el actor de una operación es texto
  libre y no se comprueba (`spec-semantica.service.ts`, cabecera y bucle `// ---- Acciones`). El de
  un caso de uso se comprueba con `esActor`: vale el nombre entero, su primera palabra y varios
  separados por comas. El front compara nombres exactos (`casosDeActor`,
  `operacionesSueltasDeActor` de `core/spec/modelo.ts`), así que en el ejemplo la ficha de
  «Cliente particular» no ve las operaciones con `actor: Cliente`.
- **Especificación de ejemplo**: `skills/global/human-markdown/references/ejemplo-spec.md` es un
  enlace a `/human-markdown/back/test/fixtures/banco-cuentas/spec.md`, que es también la fixture de
  los tests del back. Con la regla nueva solo falla `Movimiento · Crear`
  (`actor: el sistema, nunca el cliente (RN-02, RN-04, RN-06)`).
- **«Pieza»**: con el sentido de artefacto sale en la wiki (`dominio/`, `comun/api.md`, `back/`,
  `front/glosario.md`, `front/arquitectura.md`, `front/ADR.md`, `/agents_wiki/index.md`), en el skill
  (`SKILL.md`), en `/human-markdown/README.md`, en `back/schema/spec.schema.json`, en dos textos de la
  app (`progreso-total.html`, `progreso-pagina.html`), en comentarios y en tests. La lista está en la
  [parte 4](diseno-004.md).
- **Wiki desfasada** (se anota, no se corrige aquí): en `/agents_wiki/human-markdown/front/dialogo/TEMA.md`,
  las plantillas `templates/dialogo.scss` y `templates/_dialog.scss` no coinciden con el código
  (les faltan `position: relative`, los tokens `--dialogo-cabecera-*` y `container-max-width: none`,
  y tienen otros paddings). `dialogo.html` y `dialogo.ts` sí coinciden.

## Cuerpo

El diseño está repartido en cuatro partes, que se aplican en este orden:

1. [Patrón común](diseno-001.md): los tres estilos con tipo, el chip `mlt-chip-resumido`, a dónde
   lleva cada `resumido`, y los cambios en las reglas y la operación.
2. [Los ocho tipos](diseno-002.md): entidad, campo, caso de uso, escenario, pantalla, requisito,
   actor y pendiente. Para cada uno: componentes, estilos, qué menciones cambian, su ventana
   emergente y sus vistas.
3. [Actor obligatorio](diseno-003.md): la regla en `build`, `actores` en `spec.json`, cómo lo lee el
   front, la especificación de ejemplo, el skill y los tests del back.
4. [Diálogos y «artefacto»](diseno-004.md): la cabecera fija con la X en los diálogos de ficha y el
   cambio de «pieza» a «artefacto».

## Decisiones

Además de las del [PRD](prd.md), que se respetan todas:

- **El `resumido` usa el tono del tipo con una flecha al final**: el mismo tono que su `solo-codigo`
  (VAL `peligro`, RN `acento`, el resto `neutro`) e icono `arrow_forward`. Se reconoce el tipo y la
  flecha dice que lleva a otro sitio. Entidad, campo y actor, en `neutro`.
- **Los componentes de hoy pasan a ser el singular**: se renombran (`mlt-ficha-entidad` →
  `mlt-entidad`…), heredan de `Artefacto<T>` y su plantilla de hoy es la rama `completo`. Es lo que
  se hizo con la operación, y no quedan tres componentes por tipo.
- **`mlt-ref` se queda por dentro**: el `solo-codigo` de cada singular pinta `<mlt-ref>`, y donde
  solo se tiene un código (textos, listas de ids como los requisitos de un caso de uso) se sigue
  usando `<mlt-ref>` directamente. No hace falta buscar en el modelo cada id solo para pintarlo
  igual.
- **Nombres**: `mlt-entidad`/`mlt-entidades`, `mlt-campo`/`mlt-campos`, `mlt-caso-uso`/`mlt-casos-uso`,
  `mlt-escenario`/`mlt-escenarios`, `mlt-pantalla`/`mlt-pantallas`, `mlt-requisito`/`mlt-requisitos`,
  `mlt-actor`/`mlt-actores` y `mlt-pendiente`/`mlt-pendientes`, en los `componentes/` de la
  funcionalidad de cada tipo (campo en `entidad/`, escenario en `caso-uso/`).
- **Los estilos que admite cada tipo los dice su tipo en TypeScript** (`Artefacto<T, E>`):
  `estilo="solo-codigo"` en un tipo sin código no compila.
- **Un chip común para el `resumido`** (`mlt-chip-resumido` en `shared/common/artefacto/`): solo
  dibuja el chip, no decide qué artefacto pinta, así que no es el `mlt-artefacto` genérico que
  descarta ADR-14.
- **El texto de los chips se recorta por ancho con CSS** (token de ancho máximo y
  `text-overflow: ellipsis`), con el texto entero en el `title`.
- **«Cliente» que vale por dos actores son dos chips**, uno por cada actor, con su nombre entero.
- **Los actores los resuelve el back** y los escribe en `spec.json` como `actores` en cada
  operación y cada caso de uso; el front solo los lee. Así la regla está en un solo sitio, como
  `ocurreEn` y `esAccion` (ADR-05 de `back/ADR.md`). Candidata a ADR, junto con la del actor
  obligatorio (`/agents_wiki/human-markdown/back/ADR.md`, ADR-06).
- **La ficha del actor usa los `actores` resueltos** para buscar sus casos de uso y sus operaciones
  sueltas, para que no se contradiga con el chip que lleva a ella.
- **El actor que hace lo automático es un actor más**: ni `build` ni el front lo tratan de forma
  especial, y su nombre (`System`, `Sistema`…) lo elige quien escribe la especificación. En la de
  ejemplo se llama `System`, y lo que sobraba del texto del actor de `Movimiento · Crear` se quita.
- **El campo lleva la entidad delante solo en la vista Estados** (input `conEntidad`).
- **El pendiente conserva su check automático** (el que se marca solo al enviar) en el `completo` y
  en la tabla; sigue sin tener check de revisión.
- **El diálogo separa la cabecera de la ficha del cuerpo** que se desplaza, y pone la X en un hueco
  de esa cabecera, en vez de dejar la cabecera *sticky* con la X encima.
- **Un solo diseño en partes, sin tareas**: las tareas, en un `tareas.md` aparte.
- **Una sola definición de «artefacto»**, en `dominio/glosario.md`; el glosario del front enlaza a
  ella.

Las propuestas de la [parte 1](diseno-001.md) a la [parte 4](diseno-004.md) (chip común, rutas,
input `texto` de la entidad, 👤 fuera del chip, `mlt-pendiente-respuesta`, ventana emergente,
tabla de requisitos, `sinCabecera`, `conversion/actores.ts` y mensajes, glosarios y tests) las
confirmó el usuario.

## Documentación

Al aplicarlo hay que actualizar en `/agents_wiki/`:

- `human-markdown/front/arquitectura.md`, sección «Artefactos»: los tres estilos y quién tiene
  `solo-codigo`, `Artefacto<T, E>`, `mlt-chip-resumido`, la tabla de los catorce tipos con su
  singular y su plural (ya no hay «Pendientes de seguir el patrón»), qué usa cada sitio al mencionar
  un artefacto (`solo-codigo`, `resumido` o texto), `mlt-ref` como implementación del `solo-codigo`
  y de los textos, y qué enseña la ventana emergente de cada tipo. En «Las tablas de reglas piden
  ancho», el nuevo reparto de cabecera y cuerpo de las fichas en el diálogo. En `shared/common/`,
  el comentario «pieza propia de esta app» se queda (es otro sentido). La `description`.
- `human-markdown/front/ADR.md`: reescribir ADR-14 (texto abajo).
- `human-markdown/front/glosario.md`: «Artefacto» pasa a ser un enlace a la definición del dominio.
  «Diálogo» conserva «dos piezas».
- `human-markdown/front/dialogo/TEMA.md`: `sinCabecera` de `mlt-dialogo` y cómo pone una ficha
  la X en su cabecera; poner al día `templates/dialogo.scss` y `templates/_dialog.scss` con el
  código.
- `human-markdown/dominio/glosario.md`: «Pieza» pasa a ser «Artefacto», con la misma definición, en
  su orden alfabético; «Huella», «Petición de cambio» y «Revisado» dicen «artefacto». «Actor» dice
  que también puede ser la propia aplicación (lo que hace sola).
- `human-markdown/dominio/especificacion.md`: «## Piezas» pasa a «## Artefactos» y las demás
  «pieza»; la «Operación» dice que su actor es obligatorio si se permite y tiene que existir.
- `human-markdown/dominio/flujo-de-trabajo.md`, `dominio/peticion-de-cambio.md`,
  `dominio/revisado.md`, `comun/api.md`: «pieza» → «artefacto».
- `human-markdown/back/glosario.md`, `back/conversion.md`, `back/ADR.md` (ADR-01 a ADR-05, donde
  diga «pieza»): «pieza» → «artefacto», salvo «las piezas que comparten» de `conversion.md`, que es
  otro sentido.
- `human-markdown/back/conversion.md`, «Semántica»: el actor de una operación permitida se
  comprueba (obligatorio y que exista, con la regla de los casos de uso); quitar «el `actor` de una
  acción es texto libre»; la conversión escribe `actores` en operaciones y casos de uso con
  `conversion/actores.ts`.
- `human-markdown/back/ADR.md`: ADR-06 nuevo (texto abajo) y la `description`.
- `/agents_wiki/index.md`: las tres «pieza» → «artefacto».

### ADR-14 de `front/ADR.md` (reescrito)

```markdown
## ADR-14 · Cada tipo de artefacto tiene un componente singular, con tres estilos, y uno plural

**Contexto:** la especificación tiene muchos tipos de artefacto que salen en varios sitios: enteros,
mencionados dentro de otro con su nombre o solo con su código. Cada uno tiene sus datos y necesita su
forma (las reglas, en tablas), y cada sitio los pintaba a su manera.
**Decisión:** para cada tipo hay un componente que enseña uno (`mlt-validacion`) y otro que enseña
varios (`mlt-validaciones`). El singular tiene tres estilos: `completo` (todo), `resumido` (un chip
con el nombre o el código y el texto recortado, que lleva a él; sin check) y, si el tipo tiene
código, `solo-codigo` (el chip `R-01`: un clic abre la ventana emergente y un doble clic va a él).
Al mencionar un artefacto dentro de otro, donde iba solo el código va `solo-codigo` y donde iba el
nombre o es un dato aparte, `resumido`; dentro de una frase, un nombre se queda como texto. Lo común
va en las clases base `Artefacto<T, E>` (donde `E` son los estilos que admite el tipo) y
`Artefactos<T>` de `shared/common/artefacto/`, y el chip del `resumido` en `mlt-chip-resumido`. El
`solo-codigo` lo pinta `mlt-ref`, que es también lo que usan los textos y las listas de códigos.
**Alternativas descartadas:**
- Un componente que pinte todos los tipos de regla (`mlt-reglas`) o un `mlt-artefacto` genérico:
  mezcla los tipos con `if`, y en cada sitio solo hacen falta dos o tres etiquetas concretas.
- Un atributo `estilo` con valores de negocio en `mlt-tabla`: `shared/ui` pasaría a conocer la app.
- Colorear por tipo desde fuera de `mlt-tabla`: el color del tipo va en lo que pinta su componente.
- Las mismas columnas para todos los tipos de regla: cada uno tiene datos distintos.
- Que el plural pinte su título, con un `sinTitulo` para quitarlo: lo pone quien lo usa.
- Inputs con el nombre de cada tipo (`[regla]`): la clase base no podría declararlos.
- `resumido` como una línea con check: dentro de otro artefacto hace falta algo que quepa y lleve a él.
- Solo el chip de código, o código y nombre en todas partes: o se pierde el nombre donde hoy se ve,
  o los textos y las listas de códigos se llenan.
- Sustituir `mlt-ref` por el singular en todas partes: habría que buscar cada código en el modelo
  solo para pintarlo igual.
**Consecuencias:** un tipo nuevo son dos componentes con su plantilla, aunque se parezcan a los de
otro, y su `resumido` usa `mlt-chip-resumido`. Los tipos están en
[Artefactos](arquitectura.md#artefactos).
```

### ADR-06 de `back/ADR.md` (nuevo)

```markdown
## ADR-06 · Toda operación que se permite tiene un actor que existe, y build resuelve los actores

**Contexto:** el actor de una operación era texto libre («el sistema, nunca el cliente»), así que el
front no podía llevar de una operación a su actor. El de un caso de uso sí se comprobaba, pero con
una regla (vale la primera palabra: «Cliente» por «Cliente particular» y «Cliente empresa») que el
front no aplicaba: comparaba el nombre exacto, y la ficha de un actor no veía sus operaciones.
**Decisión:** `build` da error si una operación que se permite (sin `no:`) no tiene `actor` o si
alguno de sus actores no existe, con la misma regla que los casos de uso (el nombre, su primera
palabra o varios separados por comas). Lo que hace la propia aplicación lo hace un actor declarado
como cualquier otro (por ejemplo, `System`); no tiene ningún trato especial. `build` escribe en
cada operación y cada caso de uso `actores`, la lista de actores declarados a los que corresponde
su `actor`, con `conversion/actores.ts`, que es también lo que usa la comprobación. El front solo
lee `actores`.
**Alternativas descartadas:**
- Actor de una operación como texto libre, o un chip sin enlace cuando no existe: el actor siempre
  existe.
- Que el front repita la regla: habría dos copias que pueden separarse.
- Que la primera palabra solo valga si encaja con un único actor: obligaría a reescribir las
  especificaciones que ya existen.
**Consecuencias:** las especificaciones con una operación permitida sin actor o con un actor que no
existe dejan de pasar `build` hasta que se declare ese actor. `actores` lo calcula el back, así que
la huella de revisado del front no lo cuenta.
```

## Dudas pendientes

Nada.

## Descartado

Además de lo descartado en el [PRD](prd.md):

- **El `resumido` en acento o en oscuro para todos los tipos**: se pierde el color del tipo.
- **Que el singular envuelva al componente de hoy** (`mlt-entidad` que pinta `mlt-ficha-entidad`):
  tres componentes por tipo.
- **Sustituir `mlt-ref` por el singular en todas partes**: hay que resolver cada id solo para
  pintarlo igual.
- **Un solo chip «Cliente» que lleva al primer actor que encaja**: esconde al segundo.
- **Que `build` rechace la primera palabra cuando encaja con varios actores**: cambia la regla de
  los casos de uso y la especificación de ejemplo.
- **Que el front resuelva los actores**: dos copias de la regla.
- **Recortar el texto por número de letras en TypeScript**: los chips miden distinto y no se adapta
  a la fuente.
- **Cabecera *sticky* con la X superpuesta**: la barra de desplazamiento pasa por detrás de la
  cabecera y la X sigue siendo una capa encima del contenido.
- **Quitar el check automático del pendiente.**
- **`Cuenta.saldo` también en la tabla de calculados de la vista Reglas**: la columna «Dónde» ya
  dice la entidad.
- **Tratar `System` como un actor especial** (un icono, un nombre fijo o una excepción en `build`):
  es un actor más.
- **Pasar a `alcance` el resto del texto del actor de `Movimiento · Crear`**: lo dicen ya el actor
  y su `hace:`.
- **`actoresResueltos`** como nombre del campo de `spec.json`: `actores` basta.

## Fuera de alcance

El del [PRD](prd.md), y además:

- Las tareas con check: irán en un `tareas.md` aparte.
- El chip «Enumerado EstadoCuenta» del campo de estado en la tabla de campos: sigue como está.
- Un `id` de destacado para la fila de un campo o para las fichas de entidad, pantalla y actor.
- Las tarjetas de pantalla (`mlt-tarjeta-pantalla`) de los diagramas y del árbol de un caso de uso.
- La pestaña «Descripción» del caso de uso (texto en un campo de solo lectura): el actor sigue
  siendo texto.
- Comprobar en `build` que los campos de `envia:` existen.
