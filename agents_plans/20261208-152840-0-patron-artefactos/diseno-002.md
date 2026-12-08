---
description: Los ocho tipos que faltan (entidad, campo, caso de uso, escenario, pantalla, requisito, actor y pendiente) - componente singular y plural, estilos, qué menciones cambian, ventana emergente y vistas.
---

# Parte 2 · Los ocho tipos

Rutas relativas a `/human-markdown/front/src/app/`. Para cada tipo, el componente de hoy **pasa a
ser el singular**: se renombra la carpeta, los ficheros, la clase y el selector, hereda de
`Artefacto<T>` (o `Artefacto<T, EstiloArtefacto>` si tiene código), y su plantilla de hoy es la rama
`completo`, sin cambios salvo lo que se dice aquí. Se mantienen su check, su `id` de destacado
(ahora vía `idDom`, que es `null` con `sinId`), su `data-ask` (ahora vía `ask`, con el mismo texto
de hoy) y su `.spec.ts` (renombrado y ampliado con los estilos nuevos). Los inputs de hoy
(`[entidad]`, `[caso]`, `[pantalla]`…) pasan a ser `[artefacto]`, y se cambian todos los sitios que
los usan.

Los plurales nuevos heredan de `Artefactos<T>` y, como los de las reglas, no pintan título y no
pintan nada con la lista vacía. Los que son tabla usan `mlt-tabla` con `idFila` (el código, para el
destacado) y `askFila`.

Los textos de los chips: con código, `codigo` + `texto`; sin código, solo `texto`.

## Entidad

- **Carpeta**: `features/entidad/componentes/ficha-entidad` → `features/entidad/componentes/entidad`
  (`Entidad` como clase choca con la interfaz del modelo: la clase se llama `EntidadArtefacto`, como
  `OperacionFicha` para la operación, y la interfaz se importa con su nombre).
- **`completo`**: la ficha de hoy. Conserva su input `diagrama` y su reparto en cabecera y cuerpo
  de la [parte 4](diseno-004.md).
- **`resumido`**: `mlt-chip-resumido` con `texto` = el input `texto` si se da (para «Lista de
  Movimientos») o el nombre; enlace según el input `diagrama` (ver la [parte 1](diseno-001.md));
  `titulo` «Ver la entidad X»; `ask` `entidad X`.
- **Plural** `mlt-entidades` (`features/entidad/componentes/entidades`): tabla con check
  (`entidad:<nombre>`), nombre (`resumido`), descripción (`mlt-texto-enlazado`), número de campos y
  número de operaciones (`operacionesDe`). Hoy no se usa en ninguna plantilla: solo su spec.
- **Menciones que cambian**:
  - «Datos» de la pantalla: el `mlt-chip` oscuro con flecha pasa a `<mlt-entidad estilo="resumido">`
    (neutro, con flecha).
  - «Dónde» de una RES o un CC (`features/regla/componentes/regla-donde`): `<mlt-entidad estilo="resumido">`.
    El de una VAL o RN, cuyo propietario es una operación, pasa a `<mlt-operacion estilo="resumido">`
    (el mismo chip «Entidad › Op» de hoy, con flecha), y el de una RUI, a `<mlt-pantalla estilo="resumido">`.
    `regla-donde` busca el artefacto con `spec.m.entidad`, `spec.m.accion` y `spec.m.pantalla`;
    `rutaPropietario` y `tituloPropietario` de `regla-comun.ts` dejan de usarse y se borran si nadie
    más los usa.
  - Tipo de una relación en la tabla de campos: `<mlt-entidad estilo="resumido" [texto]="fila.tipoTexto" [diagrama]="diagrama">`
    (ver «Campo»).
- Páginas: `entidad-pagina` y `dialogo-entidad` usan `<mlt-entidad [artefacto]>`.

## Campo

- **Modelo**: `Campo` (`core/spec/modelo.ts`) gana `entidad: string`, que se rellena al construir
  las entidades. Una función `campoMencionado(entidad, nombre): Campo` de `Especificacion` devuelve
  el campo o, si `nombre` no es un campo (el `envia:` puede nombrar una relación y `build` no lo
  comprueba), uno mínimo con solo `entidad` y `nombre`, para que el chip lleve igual a la entidad.
- **Singular** `mlt-campo` (`features/entidad/componentes/campo`), `Artefacto<Campo>`, sin check
  (`claveRevision` `''`):
  - **`completo`**: una línea con el nombre, el tipo (chip mono), obligatorio o calculado, las
    notas (`mlt-texto-enlazado`) y sus reglas (`<mlt-ref>` de `spec.m.reglasDe(entidad, nombre)`).
    Hoy no se usa en ninguna plantilla: solo su spec.
  - **`resumido`**: chip con el nombre o, con el input `conEntidad`, `Entidad.nombre`; lleva a la
    entidad; `ask` `campo <nombre> de <Entidad>`.
- **Plural** `mlt-campos` (`features/entidad/componentes/campos`): la tabla de campos de hoy, que
  sale de la ficha de la entidad con su `filas-campos.ts` (y su spec). Inputs: `artefactos`
  (`Campo[]`), `entidad` (la `Entidad`, para las relaciones, el campo de estado y las reglas) y
  `diagrama`. Sin check. La única diferencia con hoy es la columna «Tipo» de las relaciones, que
  pasa a ser el `resumido` de su entidad destino. El campo de estado («Enumerado EstadoCuenta») y
  el tipo de los demás campos no cambian.
- **Menciones que cambian** (todas `resumido`):
  - «Puede enviar» de la operación (ver la [parte 1](diseno-001.md)).
  - Columna «Campo» de `mlt-campos-calculados`: plantilla con `<mlt-campo estilo="resumido">` de
    `campoMencionado(regla.entidad, regla.campo)`. Sin `conEntidad`, también en la vista Reglas.
    El `completo` y el `resumido` de `mlt-campo-calculado` siguen poniendo el campo como texto.
  - Vista Estados (`features/estado/componentes/diagrama-estados`): «Se guarda en el campo»
    `<mlt-campo estilo="resumido" conEntidad>`, que pinta `Cuenta.estado` como hoy, con flecha.

## Caso de uso

- **Carpeta**: `features/caso-uso/componentes/caso-pane` → `caso-uso` (`CasoUsoArtefacto`,
  `Artefacto<CasoUso, EstiloArtefacto>`). Su `model` `pestana` se queda.
- **`completo`**: el panel de hoy. En la pestaña Flujo, «· Actor: {{ caso().actor }}» pasa a
  «· Actor:» seguido de un `<mlt-actor estilo="resumido">` por cada nombre de `artefacto().actores`.
- **`resumido`**: «CU-01 · nombre», sin recortar, a `/casos/CU-01`; `ask` el de hoy.
- **`solo-codigo`**: `<mlt-ref>`.
- **Plural** `mlt-casos-uso`: tabla con check, código (`solo-codigo`), nombre, actor (chips
  `resumido` de `actores`) y requisitos (`<mlt-ref>`). Hoy no se usa: solo su spec.
- **Ventana emergente**: no cambia (su resumen de hoy).
- **Menciones que cambian**: las tarjetas de la ficha del actor (ver «Actor»).

## Escenario

- **Carpeta**: `features/caso-uso/componentes/escenario` (ya se llama así), `Artefacto<Escenario, EstiloArtefacto>`.
- **`completo`**: la tarjeta de hoy.
- **`resumido`**: «ESC-01 · nombre», sin recortar, a `/casos/ESC-01`.
- **`solo-codigo`**: `<mlt-ref>`.
- **Plural** `mlt-escenarios` (`features/caso-uso/componentes/escenarios`): las tarjetas de hoy,
  una debajo de otra. Lo usa la pestaña Escenarios del caso de uso, que conserva su `data-ask`
  «escenarios de CU-nn» en el contenedor.
- **Ventana emergente** (`features/referencia/componentes/ref-popover`): el bloque del escenario
  pasa a `<mlt-escenario [artefacto]="e" sinId />`, con `forwardRef` como las reglas. Gana el check
  y los pasos.

## Pantalla

- **Carpeta**: `features/pantalla/componentes/ficha-pantalla` → `pantalla` (`PantallaArtefacto`,
  `Artefacto<Pantalla, EstiloArtefacto>`).
- **`completo`**: la ficha de hoy, con su reparto en cabecera y cuerpo de la
  [parte 4](diseno-004.md). «Datos» con chips de entidad `resumido`; la sección «Pendiente», con la
  tabla de pendientes (ver «Pendiente»).
- **`resumido`**: «P-04 · nombre», sin recortar, a `/pantallas/P-04`.
- **`solo-codigo`**: `<mlt-ref>`.
- **Plural** `mlt-pantallas`: tabla con check, código (`solo-codigo`), nombre, datos (chips de
  entidad `resumido`, de `datosDePantalla`) y casos de uso (`<mlt-ref>`). Hoy no se usa: solo su
  spec.
- **Ventana emergente**: no cambia (nombre y boceto pequeño).
- **Menciones que cambian**: el «Dónde» de una RUI (ver «Entidad»).
- Páginas: `pantalla-pagina` y `dialogo-pantalla` usan `<mlt-pantalla [artefacto]>`.
- `mlt-tarjeta-pantalla` no cambia (está fuera de alcance).

## Requisito

- **Carpeta**: `features/requisito/componentes/requisito-fila` → `requisito` (`RequisitoArtefacto`,
  `Artefacto<Requisito, EstiloArtefacto>`).
- **`completo`**: la fila de hoy (check, código, texto y lo que lo cubre) y, debajo del texto, la
  prioridad como el chip con tono de la ventana emergente de hoy (imprescindible `peligro`, deseable
  `aviso`, el resto `neutro`). Solo se usa suelto (en la ventana emergente), así que la prioridad
  sale siempre.
- **`resumido`**: «R-01 · texto», con `recortar` y el texto entero en el `title`, a `/requisitos/R-01`.
- **`solo-codigo`**: `<mlt-ref>`.
- **Plural** `mlt-requisitos` (`features/requisito/componentes/requisitos`): `mlt-tabla` **con
  tarjeta** y columnas check, código (`solo-codigo`), requisito (`mlt-texto-enlazado`) y lo que lo
  cubre (casos `<mlt-ref>`, operaciones `<mlt-operacion estilo="resumido">`, reglas `<mlt-ref>`, o
  «—» / «sin cubrir» como hoy). La clase de «fuera de alcance» de la fila de hoy
  (`c-requisito-fila--fuera`) pasa a la fila con `claseFila`. `idFila` es el código, para el
  destacado.
- **Vista Requisitos** (`features/requisito/paginas/requisito-pagina`): el panel de cada prioridad
  cambia la `mlt-tarjeta` con un `mlt-requisito-fila` por requisito por `<mlt-requisitos>`. La
  agrupación, la lista lateral, el aviso de imprescindibles sin cubrir y el destacado no cambian.
- **Ventana emergente**: el bloque del requisito (texto, prioridad y «Lo cubren») pasa a
  `<mlt-requisito [artefacto]="r" sinId />`.

## Actor

- **Carpeta**: `features/actor/componentes/actor-ficha` → `actor` (`ActorArtefacto`,
  `Artefacto<Actor>`). En `core/spec/modelo.ts` se exporta `type Actor = SpecActor & { puede: string[] }`,
  que es lo que ya usa la ficha.
- **`completo`**: la ficha de hoy, pero sus filas dejan de ser tarjetas: una lista, un chip por
  línea, con primero los casos de uso (`<mlt-caso-uso estilo="resumido">`) y luego las operaciones
  sueltas (`<mlt-operacion estilo="resumido">`). Ya no se ven sus requisitos ni sus recuentos
  («N pasos · M alternativas», «N validaciones · M reglas»), y se quita el `pulsar` de la tarjeta.
  La lista de casos y de operaciones sale de `casosDeActor` y `operacionesSueltasDeActor`, que pasan
  a usar `actores` (ver la [parte 3](diseno-003.md)).
- **`resumido`**: chip con el nombre, a `/actores/Nombre`; `ask` `actor <nombre>`.
- **Plural** `mlt-actores`: tabla con check (`actor:<nombre>`), nombre (`resumido`), cómo se
  identifica (`identifica`) y casos de uso (`<mlt-ref>`). Hoy no se usa: solo su spec.
- **Menciones que cambian**: el actor de una operación ([parte 1](diseno-001.md)) y el de un caso
  de uso (arriba): un chip por cada actor de `actores`.
- Página: `actor-pagina` usa `<mlt-actor [artefacto]>`.

## Pendiente (supuesto y pregunta)

- **Carpeta**: `features/pendiente/componentes/pendiente-item` → `pendiente` (`PendienteArtefacto`,
  `Artefacto<Pendiente, EstiloArtefacto>`), sin check de revisión.
- **Lo de contestar sale a un componente interno**, `mlt-pendiente-respuesta`
  (`features/pendiente/componentes/pendiente-respuesta`): los botones Confirmar y Corregir, el
  campo de texto con su botón de enviar, el aviso y los errores, con la lógica de hoy
  (`confirmar`, `corregir`, `enviarTexto`, `PeticionService` y `PendienteService`). Lo que se envía
  lleva el mismo contexto que hoy (`vista «Pendiente»`), también desde la ficha de pantalla y desde
  la ventana emergente.
- **`completo`**: el elemento de hoy: el check automático (`mlt-check [automatico]`), el código, el
  texto y `<mlt-pendiente-respuesta>`.
- **`resumido`**: «S-01 · texto», con `recortar`, a `/pendiente/S-01`.
- **`solo-codigo`**: `<mlt-ref>`.
- **Plural** `mlt-pendientes` (`features/pendiente/componentes/pendientes`): tabla con columnas
  check automático, código (`solo-codigo`), texto (`mlt-texto-enlazado`) y respuesta
  (`<mlt-pendiente-respuesta>`). `idFila` es el código y `askFila`, el `ask` de hoy. Sin check de
  revisión.
- **Vista Pendiente** (`features/pendiente/paginas/pendiente-pagina`): en cada sección (Supuestos y
  Preguntas abiertas), la `mlt-tarjeta` con un `mlt-pendiente-item` por elemento pasa a
  `<mlt-pendientes>` (con tarjeta, como los requisitos). Las notas de lista vacía y el destacado no
  cambian.
- **Ficha de pantalla**, sección «Pendiente»: el `mlt-texto-enlazado` de `id + texto` pasa a
  `<mlt-pendientes [artefactos]="pendienteDePantalla(...)">`, una sola tabla con supuestos y
  preguntas en el orden de hoy. Se puede contestar ahí. Con `sinId`, para no repetir el `id` si la
  ficha se abre encima de la vista Pendiente (el plural gana el input `sinId`, que quita `idFila`).
- **Ventana emergente**: el bloque de S/Q pasa a `<mlt-pendiente [artefacto]="p" sinId />`.

## Ventana emergente: resumen

| Tipo | Qué enseña |
|------|-----------|
| Reglas | Su `completo` con `sinId` (como hoy) |
| Requisito, escenario, pendiente | Su `completo` con `sinId` |
| Caso de uso, pantalla | Su resumen de hoy |

El «Ir a…» del final se queda en todos.

## Arquitectura

La tabla de tipos de «Artefactos» de `front/arquitectura.md` queda con los catorce tipos (ver
«Documentación» en el [diseño](diseno.md)). Cada plural que es tabla compacta sus celdas con
`--tabla-celda-padding`, como los de las reglas, si va dentro de una ficha.
