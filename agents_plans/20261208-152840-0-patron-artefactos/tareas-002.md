---
description: Tareas de la parte 2 - entidad, campo, caso de uso, escenario, requisito, pendiente, pantalla y actor como artefactos (singular, plural y estilos), el «Dónde» de las reglas, las vistas Requisitos y Pendiente en tablas y la comprobación en el navegador.
---

# Parte 2 · Los ocho tipos

Las tareas de la [parte 2 del diseño](diseno-002.md), con «Puede enviar» de la operación (que venía
de la [parte 1](diseno-001.md)) y sin los chips del actor del caso de uso, que van en la parte 3 (ver
«Discrepancias» en [tareas.md](tareas.md)). Rutas relativas a `/human-markdown/front/src/app/`.

Cada tarea deja el front compilando (`cd human-markdown/front && npx ng build`) y todos sus tests en
verde (`npx ng test --watch=false`). «Pieza» no se cambia en esta parte (es de la parte 4).

Lo que vale para todos los tipos está al principio de [diseno-002.md](diseno-002.md): el componente
de hoy pasa a ser el singular (se renombran carpeta, ficheros, clase y selector con `git mv`), hereda
de `Artefacto<T>` o de `Artefacto<T, EstiloArtefacto>` si tiene código, su plantilla de hoy es la
rama `completo`, conserva su check, su `id` (vía `idDom`, `null` en `resumido`, `solo-codigo` y con
`sinId`) y su `data-ask` (vía `ask`, el mismo texto de hoy), y su input pasa a `[artefacto]` en todos
los sitios que lo usan, con sus specs. Los `resumido` usan `mlt-chip-resumido` (con el tono del tipo:
`tonoDeTipo` con código, `neutro` sin él) y los `solo-codigo`, `<mlt-ref [id]>`. Los plurales heredan
de `Artefactos<T>`, no pintan título ni nada con la lista vacía, y los que son tabla usan `mlt-tabla`
con `idFila` y `askFila`. Los plurales que «hoy no se usan» solo llevan su spec. Cada tarea termina
con un `grep` que confirme que no queda el selector, la clase ni la carpeta de antes.

- [ ] **Entidad.** Como «Entidad» de [diseno-002.md](diseno-002.md):
  - `features/entidad/componentes/ficha-entidad` → `entidad`, clase `EntidadArtefacto`
    (`Artefacto<Entidad>`), selector `mlt-entidad`; conserva el input `diagrama`.
  - `resumido`: `mlt-chip-resumido` con `texto` = el input `texto` si se da o el nombre; enlace
    `rutaDeEntidad(nombre)` o, con `diagrama`, `rutaDeDiagrama('entidades', diagrama)` con
    `parametrosDeDetalle('entidades', nombre)`; `titulo` «Ver la entidad X»; `ask` `entidad X`.
  - Plural `mlt-entidades` (`features/entidad/componentes/entidades`): tabla con check
    (`entidad:<nombre>`), nombre (`resumido`), descripción (`mlt-texto-enlazado`), número de campos y
    número de operaciones (`operacionesDe`).
  - `entidad-pagina` y `dialogo-entidad` usan `<mlt-entidad [artefacto]>`; se adaptan
    `entidad-pagina.spec.ts` y `dialogo-entidad.spec.ts`.
  - «Datos» de la ficha de pantalla (`ficha-pantalla.html`, hoy un `mlt-chip` oscuro con flecha):
    `<mlt-entidad [artefacto] estilo="resumido">` (neutro, con flecha), con su spec.

- [ ] **Campo.** Como «Campo» de [diseno-002.md](diseno-002.md):
  - Modelo (`core/spec/modelo.ts`): `Campo` gana `entidad: string`, que se rellena al construir las
    entidades; `Especificacion.campoMencionado(entidad, nombre): Campo` devuelve el campo o uno
    mínimo con solo `entidad` y `nombre`. Con sus tests en `modelo.spec.ts`.
  - Singular `mlt-campo` (`features/entidad/componentes/campo`), `Artefacto<Campo>`, sin check
    (`claveRevision` `''`): `completo` (una línea con nombre, tipo en chip mono, obligatorio o
    calculado, notas con `mlt-texto-enlazado` y sus reglas con `<mlt-ref>` de
    `spec.m.reglasDe(entidad, nombre)`) y `resumido` (nombre o, con el input `conEntidad`,
    `Entidad.nombre`; lleva a la entidad; `ask` `campo <nombre> de <Entidad>`).
  - Plural `mlt-campos` (`features/entidad/componentes/campos`): la tabla de campos que hoy está en
    la ficha de la entidad, con `filas-campos.ts` y su spec movidos a esa carpeta. Inputs
    `artefactos`, `entidad` y `diagrama`; sin check; conserva `askFila` (`campo <nombre>`) y la clase
    de las filas de relación. La columna «Tipo» de las relaciones pasa a
    `<mlt-entidad estilo="resumido" [texto]="fila.tipoTexto" [diagrama]="diagrama">`; el campo de
    estado y los demás tipos no cambian. `mlt-entidad` `completo` usa `<mlt-campos>`.
  - «Puede enviar» de la operación (`features/entidad/componentes/operacion/`): cada `mlt-chip mono`
    pasa a `<mlt-campo estilo="resumido">` de `campoMencionado(entidad de la operación, nombre)`; lo
    demás de la línea («nada», la nota) no cambia. En `operacion.spec.ts`, los campos enlazan a la
    entidad.
  - Columna «Campo» de `mlt-campos-calculados`: plantilla con `<mlt-campo estilo="resumido">` de
    `campoMencionado(regla.entidad, regla.campo)`, sin `conEntidad`. `mlt-campo-calculado` no cambia.
  - Vista Estados (`features/estado/componentes/diagrama-estados`): «Se guarda en el campo»
    `<mlt-campo estilo="resumido" conEntidad>`, que pinta `Cuenta.estado` con flecha.

- [ ] **Caso de uso.** Como «Caso de uso» de [diseno-002.md](diseno-002.md), con el actor como
      texto:
  - `features/caso-uso/componentes/caso-pane` → `caso-uso`, clase `CasoUsoArtefacto`
    (`Artefacto<CasoUso, EstiloArtefacto>`), selector `mlt-caso-uso`; conserva el `model` `pestana`.
  - `completo`: el panel de hoy; «· Actor: {{ actor }}» se queda como texto (pasa a chips en la
    parte 3).
  - `resumido`: «CU-01 · nombre», sin recortar, a `/casos/CU-01`, con el `ask` de hoy.
    `solo-codigo`: `<mlt-ref>`.
  - Plural `mlt-casos-uso` (`features/caso-uso/componentes/casos-uso`): tabla con check, código
    (`solo-codigo`), nombre, actor (el texto `actor`; pasa a chips en la parte 3) y requisitos
    (`<mlt-ref>`).
  - `caso-uso-pagina` usa `<mlt-caso-uso [artefacto]>`; se adapta `caso-uso-pagina.spec.ts`.

- [ ] **Escenario.** Como «Escenario» de [diseno-002.md](diseno-002.md):
  - `features/caso-uso/componentes/escenario`: la clase `EscenarioFicha` pasa a `EscenarioArtefacto`
    (`Artefacto<Escenario, EstiloArtefacto>`).
  - `completo`: la tarjeta de hoy. `resumido`: «ESC-01 · nombre», sin recortar, a `/casos/ESC-01`.
    `solo-codigo`: `<mlt-ref>`.
  - Plural `mlt-escenarios` (`features/caso-uso/componentes/escenarios`): las tarjetas, una debajo de
    otra. La pestaña Escenarios del caso de uso lo usa y conserva su `data-ask` «escenarios de
    CU-nn» y su nota de lista vacía. Se adaptan `caso-uso.spec.ts` y `caso-uso-pagina.spec.ts`.
  - Ventana emergente (`features/referencia/componentes/ref-popover`): el bloque del escenario pasa
    a `<mlt-escenario [artefacto]="e" sinId />`, importado con `forwardRef`; gana el check y los
    pasos. Se adapta `ref-popover.spec.ts`.

- [ ] **Requisito.** Como «Requisito» de [diseno-002.md](diseno-002.md):
  - `features/requisito/componentes/requisito-fila` → `requisito`, clase `RequisitoArtefacto`
    (`Artefacto<Requisito, EstiloArtefacto>`), selector `mlt-requisito`.
  - `completo`: la fila de hoy y, debajo del texto, la prioridad como chip con tono (imprescindible
    `peligro`, deseable `aviso`, el resto `neutro`).
  - `resumido`: «R-01 · texto», con `recortar` y el texto entero en el `title`, a `/requisitos/R-01`.
    `solo-codigo`: `<mlt-ref>`.
  - Plural `mlt-requisitos` (`features/requisito/componentes/requisitos`): `mlt-tabla` con tarjeta,
    columnas check, código (`solo-codigo`), requisito (`mlt-texto-enlazado`) y lo que lo cubre (casos
    `<mlt-ref>`, operaciones `<mlt-operacion estilo="resumido">`, reglas `<mlt-ref>`, o «—» / «sin
    cubrir» como hoy); `idFila` el código; la clase de fuera de alcance de hoy, con `claseFila`.
  - Vista Requisitos (`requisito-pagina`): en el panel de cada prioridad, la `mlt-tarjeta` con
    `mlt-requisito-fila` pasa a `<mlt-requisitos>`. La agrupación, la lista lateral, el aviso de
    imprescindibles sin cubrir y el destacado no cambian. Se adapta `requisito-pagina.spec.ts`.
  - Ventana emergente: el bloque del requisito pasa a `<mlt-requisito [artefacto]="r" sinId />`.

- [ ] **Pendiente.** Como «Pendiente» de [diseno-002.md](diseno-002.md):
  - `features/pendiente/componentes/pendiente-item` → `pendiente`, clase `PendienteArtefacto`
    (`Artefacto<Pendiente, EstiloArtefacto>`), selector `mlt-pendiente`, sin check de revisión.
  - Componente interno `mlt-pendiente-respuesta` (`features/pendiente/componentes/pendiente-respuesta`):
    Confirmar y Corregir, el campo con su botón de enviar, el aviso y los errores, con la lógica de
    hoy (`confirmar`, `corregir`, `enviarTexto`, `PeticionService`, `PendienteService`) y el mismo
    contexto (`vista «Pendiente»`) se use donde se use. Su spec recoge los tests de hoy de
    `pendiente-item.spec.ts` sobre contestar.
  - `completo`: check automático (`mlt-check [automatico]`), código, texto y
    `<mlt-pendiente-respuesta>`. `resumido`: «S-01 · texto», con `recortar`, a `/pendiente/S-01`.
    `solo-codigo`: `<mlt-ref>`.
  - Plural `mlt-pendientes` (`features/pendiente/componentes/pendientes`): tabla con check
    automático, código (`solo-codigo`), texto (`mlt-texto-enlazado`) y respuesta
    (`<mlt-pendiente-respuesta>`); `idFila` el código, `askFila` el `ask` de hoy; input `sinId`,
    que quita `idFila`.
  - Vista Pendiente (`pendiente-pagina`): en Supuestos y en Preguntas abiertas, la `mlt-tarjeta` con
    `mlt-pendiente-item` pasa a `<mlt-pendientes>` con tarjeta. Las notas de lista vacía y el
    destacado no cambian. Se adapta `pendiente-pagina.spec.ts`.
  - Ventana emergente: el bloque de S/Q pasa a `<mlt-pendiente [artefacto]="p" sinId />`.

- [ ] **Pantalla.** Como «Pantalla» de [diseno-002.md](diseno-002.md):
  - `features/pantalla/componentes/ficha-pantalla` → `pantalla`, clase `PantallaArtefacto`
    (`Artefacto<Pantalla, EstiloArtefacto>`), selector `mlt-pantalla`.
  - `completo`: la ficha de hoy, con «Datos» ya en chips de entidad. La sección «Pendiente» pasa del
    `mlt-texto-enlazado` de `id + texto` a
    `<mlt-pendientes [artefactos]="pendienteDePantalla(…)" sinId>` (supuestos y preguntas en una
    tabla, en el orden de hoy, y se puede contestar ahí); conserva su `data-ask`.
  - `resumido`: «P-04 · nombre», sin recortar, a `/pantallas/P-04`. `solo-codigo`: `<mlt-ref>`.
  - Plural `mlt-pantallas` (`features/pantalla/componentes/pantallas`): tabla con check, código
    (`solo-codigo`), nombre, datos (chips de entidad `resumido`, de `datosDePantalla`) y casos de uso
    (`<mlt-ref>`).
  - `pantalla-pagina` y `dialogo-pantalla` usan `<mlt-pantalla [artefacto]>`; se adaptan sus specs.
  - `mlt-tarjeta-pantalla` y la ventana emergente de la pantalla no cambian.

- [ ] **El «Dónde» de las reglas.** En `features/regla/componentes/regla-donde`, como «Entidad» de
      [diseno-002.md](diseno-002.md):
  - El propietario pasa del `mlt-chip` a `<mlt-entidad estilo="resumido">` en RES y CC,
    `<mlt-operacion estilo="resumido">` en VAL y RN y `<mlt-pantalla estilo="resumido">` en RUI,
    buscando el artefacto con `spec.m.entidad`, `spec.m.accion` y `spec.m.pantalla`. Los
    `<mlt-ref>` de los requisitos no cambian.
  - Se borran `rutaPropietario` y `tituloPropietario` de `regla-comun.ts` y sus tests de
    `regla-comun.spec.ts` (no los usa nadie más).
  - Se adapta `regla-donde.spec.ts`.

- [ ] **Actor.** Como «Actor» de [diseno-002.md](diseno-002.md):
  - `core/spec/modelo.ts` exporta `type Actor = SpecActor & { puede: string[] }`.
  - `features/actor/componentes/actor-ficha` → `actor`, clase `ActorArtefacto` (`Artefacto<Actor>`),
    selector `mlt-actor`.
  - `completo`: la ficha de hoy, pero sus filas dejan de ser tarjetas: una lista, un chip por línea,
    primero los casos de uso (`<mlt-caso-uso estilo="resumido">`) y luego las operaciones sueltas
    (`<mlt-operacion estilo="resumido">`), de `casosDeActor` y `operacionesSueltasDeActor` como hoy.
    Se quitan los requisitos, los recuentos y el `pulsar`.
  - `resumido`: chip con el nombre, a `/actores/Nombre`; `ask` `actor <nombre>`.
  - Plural `mlt-actores` (`features/actor/componentes/actores`): tabla con check (`actor:<nombre>`),
    nombre (`resumido`), cómo se identifica (`identifica`) y casos de uso (`<mlt-ref>`).
  - `actor-pagina` usa `<mlt-actor [artefacto]>`; se adapta `actor-pagina.spec.ts`.

- [ ] **Comprobación en el navegador.** Con el back arrancado sobre la especificación de ejemplo
      (`/human-markdown/back/test/fixtures/banco-cuentas/spec.md`) y el front compilado, con el skill
      `playwright-cli`, hacer capturas y mirarlas:
  - La vista Requisitos en tablas por prioridad, y `/requisitos/R-01` destaca su fila.
  - La vista Pendiente en tablas, contestar un supuesto desde la tabla, y `/pendiente/S-01` destaca
    su fila.
  - La ficha de una pantalla: «Datos» con chips de entidad y la tabla de pendientes, desde la que se
    contesta.
  - La ficha de una entidad: las relaciones con el chip de su entidad y las operaciones con «Puede
    enviar» en chips que llevan a la entidad.
  - `/reglas/<tipo>`: el «Dónde» de cada tipo y la columna «Campo» de los calculados.
  - La vista Estados con `Cuenta.estado` como chip.
  - La ficha de un actor con la lista de chips.
  - La pestaña Escenarios de un caso de uso, y `/casos/ESC-01` destaca el escenario.
  - La ventana emergente de un escenario, de un requisito y de un pendiente (con su `completo`).
  - El check de revisión marca y desmarca en una tabla nueva (requisitos) y en un escenario.
  - Hecho cuando: todo lo anterior se ve y funciona así, y lo que la parte no cambia se ve como
    antes. Si algo falla, la tarea falla y se dice qué.
