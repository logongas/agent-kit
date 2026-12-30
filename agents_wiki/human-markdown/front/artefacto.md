---
description: Cómo enseña el front cada tipo de artefacto - su componente singular y el plural, los tres estilos y las clases base, qué estilo se usa al mencionarlo, el chip del resumido, la ventana emergente, los plurales en tabla y el ancho que piden, la tabla de campos con su columna Restricciones y las restricciones de campo (frase con ventana, sin casilla, enlace a su fila), los paneles, la cabecera y el cuerpo de las fichas de entidad y de pantalla, y el ciclo de importación entre estos componentes
---

# Artefactos

Cada tipo de [artefacto](../dominio/glosario.md) (validación, entidad, requisito…) tiene dos
componentes, en los `componentes/` de su funcionalidad (ADR-14 de [ADR.md](ADR.md)):

- **Singular** (`mlt-validacion`): enseña uno, con uno de estos `estilo`:
  - `completo` (el de por defecto): todo lo que tiene.
  - `resumido`: un chip que lleva a él, sin check.
  - `solo-codigo`: el chip con solo su código (`VAL-04`). Solo lo tienen los tipos con código.
- **Plural** (`mlt-validaciones`): enseña varios del mismo tipo. No pone título, que lo pone quien
  lo usa, y con la lista vacía no pinta nada: el título (o la nota de que no hay ninguno) va en un
  `@if` de quien lo usa.

## Los tipos

| Tipo | Singular | Plural | `solo-codigo` | El plural es |
|------|----------|--------|---------------|--------------|
| Validación (`VAL`) | `mlt-validacion` | `mlt-validaciones` | Sí | Tabla |
| Regla de negocio (`RN`) | `mlt-regla-negocio` | `mlt-reglas-negocio` | Sí | Tabla |
| Restricción (`RES`) | `mlt-restriccion` | `mlt-restricciones` | Sí | Tabla |
| Campo calculado (`CC`) | `mlt-campo-calculado` | `mlt-campos-calculados` | Sí | Tabla |
| Regla de pantalla (`RUI`) | `mlt-regla-pantalla` | `mlt-reglas-pantalla` | Sí | Tabla |
| Operación | `mlt-operacion` | `mlt-operaciones` | No | Tarjetas |
| Entidad | `mlt-entidad` | `mlt-entidades` | No | Tabla |
| Campo | `mlt-campo` | `mlt-campos` | No | Tabla; con `relaciones`, la de las relaciones |
| Actor | `mlt-actor` | `mlt-actores` | No | Tabla |
| Requisito (`R`) | `mlt-requisito` | `mlt-requisitos` | Sí | Tabla en tarjeta |
| Caso de uso (`CU`) | `mlt-caso-uso` | `mlt-casos-uso` | Sí | Tabla |
| Escenario (`ESC`) | `mlt-escenario` | `mlt-escenarios` | Sí | Tarjetas |
| Pantalla (`P`) | `mlt-pantalla` | `mlt-pantallas` | Sí | Tabla |
| Pendiente (`S`, `Q`) | `mlt-pendiente` | `mlt-pendientes` | Sí | Tabla en tarjeta |

`mlt-entidades`, `mlt-actores`, `mlt-casos-uso`, `mlt-pantallas` y el `completo` de `mlt-campo`
no salen todavía en ninguna pantalla: están para que cada tipo tenga el juego entero, y solo los
usan sus specs.

El campo no tiene check (se revisa con su entidad), ni tampoco la restricción de campo (ver
[La tabla de campos](#la-tabla-de-campos-y-las-restricciones-de-campo)); y el pendiente no tiene
check de revisión, sino uno que se marca solo al contestarlo.

## Las clases base

No hay un `mlt-artefacto` que se use en las plantillas. Lo común está en las clases base abstractas
de `shared/common/artefacto/`:

| Clase | Inputs | Qué define cada tipo |
|-------|--------|----------------------|
| `Artefacto<T, E>` | `artefacto` (lo que se enseña), `estilo` y `sinId` (no poner el `id`; por defecto lo pone) | `claveRevision` (la del check; `''` si no tiene), `idDom` (el `id` que destaca el flash, o `null`) y `ask` (el `data-ask`) |
| `Artefactos<T>` | `artefactos` (la lista) y `conDonde` (decir dónde vive cada uno; por defecto no; lo usan las reglas) | Su plantilla |

- `E` son los estilos que admite el tipo: por defecto `EstiloSinCodigo` (`completo` y `resumido`),
  y un tipo con código pone `EstiloArtefacto`, que añade `solo-codigo`. Así,
  `estilo="solo-codigo"` en un tipo sin código no compila.
- Los inputs se llaman igual en todos los tipos (`[artefacto]`, `[artefactos]`, no `[regla]` ni
  `[operacion]`). El estilo propio de un tipo (sus columnas, sus tonos) va en sus componentes, en
  lo que pintan ellos: `shared/ui` no recibe nada de negocio.
- **`sinId`** quita el `id` cuando lo mismo puede estar dos veces en pantalla, como la ventana
  emergente de una regla abierta encima de la tabla que tiene su fila. `mlt-pendientes` también lo
  admite.
- Si el host del singular tiene caja propia (marco, `display: block`), en los estilos que son un
  chip se la quita con `display: contents`. El `data-ask` que se ponga en el host es solo el del
  `completo`: un chip nunca lleva robot, y sobre él sale el de lo que lo contiene.

## Qué estilo se usa al mencionar un artefacto

Al nombrar un artefacto dentro de otro (ADR-14 de [ADR.md](ADR.md)):

- **Donde solo va el código**, `solo-codigo`. Su implementación es `mlt-ref`
  (`features/referencia/componentes/ref/`): un clic abre la ventana emergente y un doble clic va a
  él. Donde solo se tiene el código (los textos, con `mlt-texto-enlazado`, y las listas de códigos,
  como los requisitos de un caso de uso) se usa `mlt-ref` directamente, sin buscar el artefacto en
  el modelo. Con su input opcional `texto`, el chip dice esa frase en vez del código (que deja de
  ir en monoespaciada): lo usa la tabla de campos para las restricciones de campo.
- **Donde va el nombre, o el artefacto es un dato aparte**, `resumido`: las operaciones de una
  pantalla, el «Dónde» de una regla, la operación que dispara
  un paso o cubre un requisito, los casos de uso de un actor, los actores de una operación o de un
  caso de uso.
- **Dentro de una frase**, un nombre se queda como texto.

Casos que no salen solos de esa regla:

- El campo se escribe solo con su nombre, porque la entidad se sabe por dónde se está. Donde no se
  sabe lleva `conEntidad`: en la vista Estados (`Cuenta.estado`) y en el «Dónde» de un campo
  calculado (`Cuenta › saldo`, con `separador`). El chip de un campo del que solo se sabe el nombre
  sale de `campoMencionado` (ver [core/](arquitectura.md#core)).
- El tipo de una relación en la tabla de campos es el `resumido` de la entidad destino con otro
  `texto` («Lista de Movimientos»).
- Desde la ficha abierta en un diagrama, `mlt-entidad` recibe `diagrama` y su chip abre el detalle
  dentro de ese diagrama.
- Los chips del actor de una operación o de un caso de uso (también en la columna «Actor» de
  `mlt-casos-uso`) no salen del texto `actor` sino de `actores`, uno por cada uno: un «Cliente» que
  vale por dos actores son dos chips, porque uno solo escondería al segundo. La pestaña «Descripción» del caso de uso es texto y conserva `actor` como está
  escrito.
- Las listas laterales, las cajas de los diagramas (`mlt-tarjeta-pantalla` incluida) y los pasos,
  relaciones, estados y bocetos no usan estos componentes.

## El chip del `resumido`

Es `mlt-chip-resumido` (`shared/common/artefacto/chip-resumido/`): un `mlt-chip` que es un enlace,
con una flecha al final. Recibe `codigo` (opcional, en monoespaciada), `texto`, `recortar`,
`enlace` y `parametros`, `tono` (por defecto `neutro`), `titulo` (si no se da y se recorta, el
`title` es el texto entero). Solo dibuja el chip: qué poner lo decide cada singular, así
que no es un `mlt-artefacto` genérico (ADR-14 de [ADR.md](ADR.md)).

- Con código pone «código · texto»; sin código, solo el texto. Lo que no tiene sitio propio (campo
  y operación) lleva a la ficha de su entidad y dice a qué se va: el de una operación añade
  `?operacion=<nombre>` y la ficha se abre en la pestaña «Operaciones»; el de un campo añade
  `?campo=<nombre>` y se abre en «Datos». En los dos casos se destaca. Lo mismo hace el de una
  restricción de campo, que no tiene página propia (ver
  [La tabla de campos](#la-tabla-de-campos-y-las-restricciones-de-campo)).
- Se recorta lo que es una frase (reglas, requisito, pendiente), no un nombre. El texto va sin
  marcas de formato (`textoPlano`), y en el campo calculado es «campo · cuando».
- El recorte es con CSS, por ancho (`--chip-resumido-texto-ancho-maximo`) y no por número de
  letras, que no se adaptaría a la fuente.
- Un contenedor puede pedir que todos los chips que tiene dentro, a cualquier profundidad, se vean
  como texto (sin caja ni flecha, los enlaces subrayados) definiendo las variables CSS
  `--chip-sobrio-*`, que se heredan y que los chips nunca declaran. Lo hacen `mlt-operacion` y
  `mlt-ficha`. La ventana emergente se pinta fuera y no le afecta.
- Un tipo con código usa como `tono` el de su `solo-codigo` (`tonoDeTipo`), para que se reconozca
  el tipo en los dos.

## La ventana emergente

Es `mlt-ref-popover`, la que abre `mlt-ref`:

| Tipo | Qué enseña |
|------|------------|
| Reglas, requisito, escenario, pendiente | El `completo` de su componente, con `sinId` |
| Caso de uso, pantalla | Un resumen propio de la ventana: su ficha no cabe |

Por usar el `completo`, desde ella se revisa y un pendiente se puede contestar. La de una
restricción de campo no lleva casilla de revisado (se revisa con su entidad) y su «Ir a…» lleva a
la fila de su campo.

## Lo que comparten un singular y su plural

Va en un `.ts` al lado (`regla-comun.ts`, `pendiente-comun.ts`) o, si es un trozo de interfaz, en
un componente aparte que no hereda de las bases:

- `mlt-pendiente-respuesta`: confirmar, corregir o responder. Lo que envía lleva siempre el
  contexto de la vista Pendiente, se conteste desde donde se conteste.
- `mlt-requisito-cobertura`: lo que cubre un requisito.

## Reglas y operaciones

- **Reglas** (`features/regla/componentes/`): el plural es una tabla (`mlt-tabla` sin tarjeta) con
  el check de revisión en cada fila (a `mlt-restricciones` solo se le pasan las de entidad: las de
  campo van en la tabla de campos, ver
  [La tabla de campos](#la-tabla-de-campos-y-las-restricciones-de-campo)), y con `conDonde` añade la columna «Dónde»
  (`mlt-regla-donde`): el `resumido` de la entidad, la operación o la pantalla en la que vive (en un
  campo calculado, el del campo) y sus requisitos. En la tabla el código es texto y no `mlt-ref`:
  la ventana solo repetiría la fila. Lo que es igual en los cinco tipos está en `artefacto-regla.ts` (las clases
  `ArtefactoRegla` y `ArtefactosRegla`, de las que heredan) y en `regla-comun.ts` (el `data-ask` y
  los títulos `CABECERAS_REGLAS`). Dentro de un panel de una ficha, las restricciones, los campos
  calculados y las reglas de pantalla van con `enFicha`: menos columnas, con los ejemplos debajo del
  texto.
- **Operaciones** (`features/entidad/componentes/`): `mlt-operacion` completa es una ficha: una banda
  con el check, el nombre, su progreso, los actores y los requisitos, y debajo una fila por «Ve»,
  «Antes comprueba» y «Después hace», con la etiqueta a la izquierda. No lleva iconos,
  y sus chips se ven como texto (ver [El chip del `resumido`](#el-chip-del-resumido)). Sus
  validaciones y reglas de negocio son tablas con `enFicha`: sin la columna «Ejemplos», que va debajo
  del texto. Resumida es el chip «Entidad › Operación», en
  tono neutro. `mlt-operaciones` es una lista de tarjetas.

## La tabla de campos y las restricciones de campo

La tabla de atributos de `mlt-campos` (`features/entidad/componentes/campos/`; las filas salen de
`filas-campos.ts`) tiene las columnas Campo · Tipo · Restricciones · Notas. La de relaciones
(`relaciones`) es otra: Relación · Con · Cuántos, sin Restricciones.

- **Tipo**: solo el chip del tipo con su tamaño (`texto(9)`, `decimal(2)`); ya no lleva
  modificadores.
- **Restricciones**: siempre visible y sin color. De izquierda a derecha, las condiciones de la
  línea del campo (`condiciones`) separadas por « · »; si el tipo es un enumerado, «Valores: A · B ·
  C»; y después, una a una, las `RES` de campo del campo. Un campo calculado empieza con la palabra
  «Calculado» en gris (`mlt-nota`) y sigue con sus restricciones, que son el contrato de su `CC`; cómo
  se calcula lo dice la `CC`, en el panel «Reglas». Sin nada que decir, la celda queda vacía.
- **Notas**: solo la nota libre del campo, con sus referencias enlazables.

Una `RES` de campo (la que lleva `campo:`) se ve solo ahí, con su campo, y no en las listas de
reglas (ADR-18 de [ADR.md](ADR.md)):

- **Como frase**: es un `mlt-ref` con `texto` (la frase de la regla sin marcas de formato). Al
  clicar sale la ventana emergente con su mensaje y sus ejemplos, sin casilla de revisado:
  `mlt-restriccion` no pinta `mlt-revision-check` cuando la regla tiene `campo`.
- **Sin clave de revisión propia**: se revisa con la entidad. Su contenido entra en la huella de
  `entidad:<nombre>`, así que cambiar su texto, su mensaje o su ejemplo vuelve a marcar la entidad
  como cambiada. Las de entidad, en cambio, siguen siendo hijas de la entidad con su propia clave:
  cambiarlas no cambia la huella de la entidad. El avance «Restricciones (RES)» de Progreso y la
  vista de claves `reglas` cuentan solo las que tienen clave.
- **En el modelo** (`core/spec/modelo.ts`): `Entidad.restricciones` solo tiene las de entidad;
  `Entidad.restriccionesCampo` y `restriccionesDeCampo(entidad, campo)` dan las de campo. Siguen en
  `m.reglas` y `byId` para que los enlaces y la ventana emergente las resuelvan por su id, pero
  `reglasDeTipo('RES')` devuelve solo las de entidad.
- **El enlace** va a su fila: `rutaDeReferencia(id, regla)` y `parametrosDeReferencia(regla)`
  (`core/spec/enlaces.ts`) dan `/entidades/<Entidad>?campo=<campo>`, que abre la pestaña «Datos» y
  destaca la fila. Lo usan el doble clic en el chip, el «Ir a…» de la ventana, el chip `resumido` de
  `mlt-restriccion` y los enlaces desde notas y casos de uso. Las de entidad siguen yendo a
  `/reglas/<id>`.
- **`/reglas/RES`** lista y cuenta solo las de entidad, con la nota «Las restricciones de campo se
  ven en Entidades, junto a su campo.»; y `/reglas/<id de una RES de campo>` redirige (con
  `replaceUrl`) a la fila de su campo. El panel «Reglas» de la ficha de entidad (y su resumen) solo
  cuenta las de entidad.
- `mlt-campo` (el `completo`) ya no marca los obligatorios: solo dice «calculado».

## Los plurales en tabla

Usan `mlt-tabla` con `askFila` y, para el flash, `idFila` en los tipos con código (el código) y en
`mlt-campos` (`idDeCampo`).

- La fila la pinta `mlt-tabla`, así que el `.scss` del plural no la alcanza: la clase que se le
  pone con `claseFila` se viste en `styles/s04_components/` (el requisito fuera de alcance,
  `_c-requisito-fila.scss`).
- Si en las celdas se escribe, hace falta `claveFila` (el código): al recargar `spec.json` llegan
  objetos nuevos y, sin ella, la fila se vuelve a crear y se pierde lo escrito. La usa
  `mlt-pendientes`.
- `mlt-pendientes` va en tarjeta en su vista y sin ella (`[conTarjeta]="false"`) dentro de la ficha
  de pantalla.

### Las tablas de reglas piden ancho

Dentro de las fichas de entidad y de pantalla, las reglas son tablas de hasta seis columnas:

- Las tablas que van dentro de una ficha compactan sus celdas redefiniendo en su propio `.scss` el
  token de diseño `--tabla-celda-padding`: los plurales de reglas, `mlt-campos` y, solo sin
  tarjeta, `mlt-pendientes`. Esta, además, estrecha su columna de respuesta cuando mide 520px o
  menos (`@container`).
- La ficha de entidad pone los datos y las operaciones en dos pestañas (`mlt-pestanas`), cada una a
  todo el ancho de la ficha (ADR-15 de [ADR.md](ADR.md)). La pestaña oculta sigue en el DOM
  (`[hidden]`).
- Una `mlt-tabla` sin tarjeta va envuelta en `.c-tabla__desplazable`, que se desplaza en horizontal
  si no cabe. Su holgura (`--tabla-desplazable-holgura`, compensada con margen negativo) es para
  que no se recorte el halo del flash de una fila.

## Los paneles de las fichas

Lo que hay dentro de las fichas de entidad y de pantalla son paneles `mlt-ficha`
(`shared/ui/componentes/ficha/`): una banda con el título y un resumen, y debajo su contenido, que
si va etiquetado son filas `mlt-ficha-fila` (la etiqueta a la izquierda). Un panel o una fila sin
nada que enseñar no se pinta.

- **Entidad, pestaña «Datos»**: el panel «Campos» (filas de campos, con su columna Restricciones, y
  de relaciones) y el panel «Reglas» (restricciones de entidad y cálculos). Las restricciones de
  campo no salen en él: están en la tabla de campos.
- **Pantalla** (ADR-17 de [ADR.md](ADR.md)): el boceto, sin panel, y a su derecha los paneles
  «Operaciones» (solo el `resumido` de cada una) y «Casos de uso»; debajo, a todo el ancho, «Cómo se
  comporta» y «Pendiente».

## La cabecera y el cuerpo de las fichas

El `completo` de `mlt-entidad` y de `mlt-pantalla` son dos bloques (ADR-16 de [ADR.md](ADR.md)):

- `__cabecera`: el check, el código (en la pantalla), el título y, a la derecha, el hueco
  `<ng-content select="[acciones-cabecera]" />`. Como página no se proyecta nada; el diálogo pone
  ahí la × (ver [Diálogos](dialogo/TEMA.md)).
- `__cuerpo`: lo demás (en la entidad, sus dos pestañas). Es lo único que se desplaza, con
  `--ficha-entidad-cuerpo-overflow` o `--ficha-pantalla-cuerpo-overflow` (`hidden` por defecto; su
  diálogo lo pone a `auto`). El host sigue con `overflow: hidden`, para recortar el contenido con
  el radio del marco.

El host es flex en columna con `min-height: 0` en su propio `.scss`, no con `l-flex`: en un diálogo
esa cadena de flex es la que deja que solo se desplace el cuerpo, y un `l-flex` fijo pintaría caja
también en los estilos que son un chip. El bloque CSS y los tokens de estos dos componentes se
llaman `ficha-entidad` y `ficha-pantalla`.

## Se importan entre sí

Los componentes de artefactos se usan unos a otros (una ficha enseña reglas, cuyo «Dónde» enseña la
ficha resumida; `mlt-ref` abre una ventana que enseña componentes que usan `mlt-ref`) y forman un
ciclo de importación. Se resuelve con `forwardRef` en los `imports` del componente.

Que falte uno depende de qué fichero se cargue primero: **la suite entera puede pasar y fallar un
spec suelto**. Al añadir una importación entre ellos, o al tocar estos componentes, se prueban
también sus specs solos (`pnpm exec ng test --watch=false --include=<ruta del .spec.ts>`).
