---
description: Patrón de artefactos en el front de human-markdown (un componente singular con estilo completo o resumido y uno plural por tipo, con clases base comunes), aplicado ahora a las cinco reglas (en tablas con check) y a las operaciones; el resto de la app queda anotado en la wiki.
---

# Artefactos: las reglas en tablas y las operaciones

Se introduce en el front de human-markdown el patrón de **artefactos** y se aplica a las cinco clases de
regla (VAL, RN, RES, CC, RUI) y a las operaciones. Las reglas pasan a verse en tablas con el check de
revisión en cada fila.

## Intención

Hoy las reglas se pintan con un componente genérico de fila, `mlt-regla-fila`. Es una lista de bloques
que, con `if` internos, decide qué pinta según el tipo. `mlt-grupo-reglas` le pone un título encima. La
persona quiere ver las validaciones, las reglas de negocio, las reglas de pantalla, las restricciones y
los campos calculados **en tablas, con el check en cada fila**. Además quiere que cada tipo pueda tener
su estilo propio.

El primer intento fue darle a `mlt-tabla` un atributo `estilo` con valores de negocio (`validaciones`,
`reglasNegocio`…). Se descartó: `mlt-tabla` está en `shared/ui` y no puede saber de negocio. De ahí
salió una idea más general, el patrón de **artefactos**:

- **Artefacto** es cualquier pieza de la spec: entidad, operación, caso de uso, pantalla, requisito,
  restricción, validación, regla de negocio, regla de pantalla, campo calculado…
- **Cada tipo de artefacto tiene un componente singular**, con nombre concreto (`mlt-validacion`), que
  enseña **uno**. Tiene dos estilos: `completo` y `resumido`.
- **Cada tipo tiene también un componente plural**, con nombre concreto (`mlt-validaciones`), que enseña
  **varios**. En las reglas es una tabla con check.
- **No hay un componente `mlt-artefacto`** que se use en las plantillas. Solo hay etiquetas concretas
  por tipo. Lo común va en **dos clases base abstractas** de las que heredan.
- **El estilo propio de cada tipo** va dentro de sus componentes (los de alto nivel, de `features/`),
  nunca en `mlt-tabla`.

Al acabar:

- las reglas se ven en tablas en todos los sitios;
- las operaciones siguen el mismo patrón (`mlt-operacion` y `mlt-operaciones`);
- el patrón queda documentado en la arquitectura de la wiki, para aplicarlo después al resto de la app.

## Contexto

Rutas relativas a `human-markdown/front/src/app` salvo que se diga otra cosa.

- **`mlt-tabla`** (`shared/ui/componentes/tabla/`) y **`mlt-columna`** (`shared/ui/componentes/columna/`)
  ya existen:
  - Inputs de la tabla: `datos`, `conTarjeta` (true por defecto), `pulsable`, `claseFila` y `askFila`.
  - Salida: `filaPulsada`.
  - Cada columna lleva `campo`, `titulo`, `destacada`, `numerica` y una plantilla de celda opcional
    (`<ng-template let-fila>`).
  - Hoy solo la usa la tabla de campos de `features/entidad/componentes/ficha-entidad/ficha-entidad.html`.
  - El `<tr>` no lleva `id`.
- **Dónde se pintan hoy las reglas**:

  | Sitio | Tipos | Cómo |
  |---|---|---|
  | `features/entidad/componentes/ficha-entidad/ficha-entidad.html:37-38` | RES, CC | `mlt-grupo-reglas tipo="res"/"cc"` debajo de la tabla de campos |
  | `features/entidad/componentes/operacion/operacion.html:46-47` | VAL, RN | `mlt-grupo-reglas tipo="val"/"rn"` dentro de la tarjeta; si no hay nada, «Sin validaciones ni reglas.» |
  | `features/pantalla/componentes/ficha-pantalla/ficha-pantalla.html:43-50` | RUI | `mlt-etiqueta-seccion` «Cómo se comporta esta pantalla» y un `@for` de `mlt-regla-fila` |
  | `features/regla/paginas/regla-pagina/regla-pagina.html:18-26` | el tipo elegido | `mlt-tarjeta` con `mlt-regla-fila [conPropietario]="true"` (el único sitio con «Dónde») |
  | `features/referencia/componentes/ref-popover/ref-popover.html` | todos | Pinta él mismo el cuerpo de la regla: texto, «Si no se cumple», cuándo y cálculo, ejemplos |

- **`mlt-regla-fila`** (`features/regla/componentes/regla-fila/`):
  - Pinta en un div con `id` = id de la regla, que es el objetivo del flash.
  - Pone `data-ask` con el formato `` `${NOMBRES_TIPO[tipo].toLowerCase()} ${id} «${texto}»` ``.
  - Pinta el check (`mlt-revision-check [clave]="regla.id"`), `mlt-ref`, el texto (en CC, `<b>campo</b> · cuando`),
    el cálculo (CC), el mensaje («Si no:», `mlt-llamada` en tono peligro), los ejemplos («p. ej.») y,
    con `conPropietario`, un `mlt-chip` enlazado al propietario más un `mlt-ref` por requisito.
  - El propietario sale de `propietarioDeRegla`, y la ruta, de `rutaDePantalla` o `rutaDeEntidad`.
- **`mlt-grupo-reglas`** (`features/regla/componentes/grupo-reglas/`) tiene los títulos de cada grupo en
  `CABECERAS`:
  - `val`: «✋ Antes comprueba», tono peligro.
  - `rn`: «⚙ Después hace», tono acento.
  - `res`: «🔒 Siempre se cumple», tono neutro.
  - `cc`: «🧮 Lo calcula el sistema», tono neutro.

  Cada título lleva además su nota. Si la lista está vacía, el grupo no pinta nada.
- **Las operaciones**:
  - El modelo es `Operacion` (`core/spec/modelo.ts`), y en spec.json, `operaciones`. **El nombre no
    cambia**.
  - `mlt-operacion` (`features/entidad/componentes/operacion/`) es una tarjeta con check, título,
    actor, requisitos, «Ve:», «Puede enviar», VAL y RN. Si la operación no se permite, sale la variante
    discontinua. Tiene los inputs `conEntidad` y `sinId`.
  - `mlt-operacion-enlace` (`features/entidad/componentes/operacion-enlace/`) es un chip
    «Entidad › Operación» que lleva a la entidad. Lo usan `caso-arbol.html:86`, `escenario.html:4` y
    `requisito-fila.html:26`.
  - En `ficha-entidad.html` las operaciones van en dos `@for`, «Operaciones básicas» y «Otras
    operaciones».
  - En `ficha-pantalla.html:61-71` cada operación va en un div con `data-ask` = `askAccion(item)`
    (`acción Entidad.Op de P-01 (cuándo)`). Encima lleva su «cuándo» (`item.cuando.join(' · ')`).
- **Revisión**:
  - `mlt-revision-check` (`shared/common/revision-check/`) se oculta (`[hidden]`) si la clave no
    existe.
  - Un clic en él hace `stopPropagation`.
  - El check mide 20px y lleva el contador «n/m» si tiene hijos.
  - La clave de una regla es su id. La de una operación es `accion:${operacion.key}`.
- **Flash** (`core/navegacion/flash.service.ts`, `styles/s06_global/_g-flash.scss`):
  - Busca el elemento con `document.getElementById`.
  - Pone la clase `g--flash`, que anima un `box-shadow`.
  - Sobre un `<tr>`, el `box-shadow` puede no verse; está sin probar.
- **Robot**:
  - Funciona con cualquier `[data-ask]` que tenga tamaño, también un `<tr>`.
  - El contexto de la petición junta todos los `data-ask` ancestros
    (`core/peticion/peticion.ts`).
- **Tests que dependen de lo que cambia**:
  - `regla-pagina.spec.ts`, `operacion.spec.ts`, `ficha-entidad.spec.ts` y `ficha-pantalla.spec.ts`.
    Buscan `mlt-regla-fila`, `.c-regla-fila`, `mlt-grupo-reglas` y `.c-regla-fila__propietario`.
  - `caso-arbol.spec.ts`, `escenario.spec.ts` y `requisito-fila.spec.ts` (por `mlt-operacion-enlace`).
  - Los propios de `regla-fila`, `grupo-reglas` y `operacion-enlace`.
- **Reglas de CSS del front** (wiki `agents_wiki/human-markdown/front/sistema-diseno/`):
  - Sin números mágicos: solo tokens `--mlt-sys-*` o tokens de diseño del componente.
  - BEM `c-*`.
  - Orden del `.scss`: tokens, estado privado, propiedades y, al final, modificadores que solo cambian
    el estado privado.
  - Flex y grid solo con bloques `l-*`.
  - Material solo con `*-overrides`.
  - Las páginas no tienen `.scss`.
- **Quién importa a quién** (`agents_wiki/human-markdown/front/arquitectura.md`, «Quién usa a quién»):
  - `shared/common` puede importar `shared/ui`, `core` y `api`.
  - Una funcionalidad puede usar los `componentes/` de otra.
  - Cuidado con el **ciclo**: el popover (`features/referencia`) importará los componentes de regla, y
    estos importan `mlt-ref`, que abre el popover. El popover ya usa `forwardRef` en sus `imports`
    para un caso parecido. Hay que hacer lo mismo si hace falta.

## Diseño

### Clases base (`shared/common/artefacto/`)

- **`artefacto.ts`**: `export abstract class Artefacto<T>`, con `@Directive()` y sin selector.
  - Input `artefacto = input.required<T>()`, que es lo que se enseña.
  - Input `estilo = input<EstiloArtefacto>('completo')`, con `type EstiloArtefacto = 'completo' | 'resumido'`.
  - Lo que cada tipo define (abstracto o `computed` en la subclase):
    - `claveRevision`: la clave del check;
    - `idDom`: el `id` para el flash, o `null`;
    - `ask`: el `data-ask`.
- **`artefactos.ts`**: `export abstract class Artefactos<T>`, con `@Directive()`.
  - Input `artefactos = input.required<readonly T[]>()`.
  - Input `conDonde = input(false, { transform: booleanAttribute })`, que enseña dónde vive cada
    artefacto.
- Cada una lleva su `.spec.ts`, con una subclase mínima de prueba.

### `mlt-tabla`: `idFila`

- **Input nuevo** `idFila = input<(fila: T) => string | null | undefined>()`, igual que `askFila`.
  En el `<tr>` va `[attr.id]="idDe(fila)"`.
- **Se comprueba en el navegador** que el halo de `g--flash` se ve sobre una fila. Si no se ve, se añade a
  `_g-flash.scss` una regla para `tr.g--flash` (por ejemplo, animar el `outline` o el fondo de sus
  celdas). Todo con tokens.
- **Tests** de `idFila` en `tabla.spec.ts`, como los de `askFila`.

### Lo común de las reglas (`features/regla/componentes/regla-comun.ts`)

Son funciones puras que hoy están en `regla-fila.ts` y `grupo-reglas.ts`, con su `.spec.ts`:

- `askDeRegla(r)`, con el mismo formato que hoy: `validación VAL-04 «Hay saldo»`.
- `rutaPropietario(r)` y `tituloPropietario(r)`: el enlace del «Dónde».
- `CABECERAS_REGLAS`: los títulos, notas y tonos de `val`, `rn`, `res` y `cc` de hoy. Los usan los sitios
  que ponen el título.

### Las cinco reglas (`features/regla/componentes/<nombre>/`)

Un singular y un plural por tipo, cada uno en su carpeta con `.ts`, `.html`, `.scss` y `.spec.ts`:

| Tipo | Singular | Plural | Columnas del plural |
|---|---|---|---|
| VAL | `mlt-validacion` | `mlt-validaciones` | Check · Id · Validación · Si no · Ejemplos |
| RN | `mlt-regla-negocio` | `mlt-reglas-negocio` | Check · Id · Regla · Ejemplos |
| RES | `mlt-restriccion` | `mlt-restricciones` | Check · Id · Restricción · Si no · Ejemplos |
| CC | `mlt-campo-calculado` | `mlt-campos-calculados` | Check · Id · Campo · Cuándo · Cálculo · Ejemplos |
| RUI | `mlt-regla-pantalla` | `mlt-reglas-pantalla` | Check · Id · Regla · Ejemplos |

**Plural** (`extends Artefactos<Regla>`):

- **La tabla**: `mlt-tabla` con `[conTarjeta]="false"`, `[idFila]` (el id de la regla) y `[askFila]`
  (`askDeRegla`).
  - Check: `mlt-revision-check [clave]="regla.id"`.
  - Id: `mlt-ref`.
  - Si no: el mensaje, si lo hay.
  - Ejemplos: uno por línea, con `mlt-texto-enlazado`.
  - Los textos van con `mlt-texto-enlazado`, como hoy.
- **Con `conDonde`**, una última columna **Dónde**: el `mlt-chip` enlazado al propietario más un
  `mlt-ref` por requisito, como hoy en `regla-fila`.
- **Con la lista vacía no pinta nada.**
- **No pinta título**: lo pone quien lo usa.
- **Estilo propio del tipo**: solo en lo que pinta el componente, nunca en los colores de `mlt-tabla`.
  - El chip del id con el tono del tipo: VAL peligro, RN acento, RES, CC y RUI neutro.
  - La celda «Si no» en tono peligro.
  - Los anchos de las columnas Check e Id, si hacen falta, en el `.scss` del componente y con tokens.

**Singular** (`extends Artefacto<Regla>`):

- **`completo`**: check, id, texto (en CC, campo · cuándo y cálculo), «Si no» (en tono peligro),
  ejemplos y, con un input `conDonde`, el «Dónde» con sus requisitos. El bloque lleva `id` y `data-ask`.
- **`resumido`**: una línea con check, id y texto. **De momento no se usa en ningún sitio**, pero se
  crea con sus tests.

### Operaciones (`features/entidad/componentes/`)

- **`mlt-operacion`** (`operacion/`) pasa a `extends Artefacto<Operacion>`. El input `operacion` pasa a
  ser `artefacto`. Se mantienen `conEntidad` y `sinId`.
  - **`completo`**: la tarjeta de hoy, con la variante «no se permite». Dentro, `mlt-grupo-reglas` se
    cambia por `mlt-validaciones` y `mlt-reglas-negocio`. Cada uno lleva encima su título
    (`mlt-etiqueta-seccion` con `CABECERAS_REGLAS.val` y `.rn`), dentro de un `@if` que solo lo pinta
    si hay reglas. Se mantiene «Sin validaciones ni reglas.».
  - **`resumido`**: el chip «Entidad › Operación» de `mlt-operacion-enlace`, con su ruta y su título.
- **`mlt-operaciones`** (`operaciones/`, nuevo) hace `extends Artefactos<Operacion>`.
  - Es una lista de `mlt-operacion` completas, una debajo de otra, sin título.
  - Opcionales:
    - una plantilla por elemento (`contentChild(TemplateRef)`, con la operación como `$implicit`),
      que se pinta encima de cada operación;
    - el input `askElemento = input<(op: Operacion) => string | null | undefined>()`, que pone el
      `data-ask` del bloque de cada elemento;
    - el input `sinId`, que se pasa a cada operación.
  - Con la lista vacía no pinta nada.
- **`mlt-operacion-enlace` se borra.** Sus tres usos pasan a `mlt-operacion estilo="resumido"`.

### Sitios que cambian

- **`ficha-entidad.html`**:
  - RES y CC: `mlt-restricciones` y `mlt-campos-calculados`. Cada uno lleva encima su
    `mlt-etiqueta-seccion` (`CABECERAS_REGLAS.res` y `.cc`), dentro de un `@if` que solo lo pinta si hay
    reglas.
  - Las operaciones van en dos `mlt-operaciones [sinId]="true"`, debajo de sus títulos («Operaciones
    básicas» y, si hay, «Otras operaciones»).
  - La tabla de campos no cambia.
- **`operacion.html`**: lo dicho arriba.
- **`ficha-pantalla.html`**:
  - RUI: el título «Cómo se comporta esta pantalla» sigue donde está, y debajo va `mlt-reglas-pantalla`.
  - Operaciones: `mlt-operaciones`, con una plantilla que pinta el «cuándo» de cada una y con
    `askElemento`, que conserva el texto de hoy (`askAccion`).
  - Como el plural recibe `Operacion[]`, la ficha calcula las operaciones y el «cuándo» de cada una a
    partir de `acciones()`.
  - Se mantiene «Esta pantalla no declara ninguna acción.».
- **`regla-pagina.html`**:
  - Un `@switch (grupo.tipo)` pinta el plural del tipo con `[conDonde]="true"`, dentro de la
    `mlt-tarjeta`.
  - El título ya lo pone `mlt-cabecera-panel`.
  - Se mantiene «No hay reglas de este tipo.».
  - El flash de `/reglas/<id>` tiene que resaltar la fila.
- **`ref-popover.html`**:
  - El cuerpo de la regla (texto, «Si no se cumple», cuándo y cálculo, ejemplos) pasa a ser el singular
    `completo` del tipo, con su check.
  - Se quedan la cabecera (id, tipo y propietario), «Escenarios» e «Ir a».
- **`caso-arbol.html`, `escenario.html` y `requisito-fila.html`**: `mlt-operacion-enlace` pasa a
  `mlt-operacion estilo="resumido"`.
- **Se borran** `mlt-regla-fila`, `mlt-grupo-reglas` y `mlt-operacion-enlace`, con sus specs.

## Tareas

Cada tarea deja el front compilando (`cd human-markdown/front && npx ng build`) y sus tests en verde
(`npx ng test --watch=false`).

- [✅] **`mlt-tabla` con `idFila`.** Añadir el input y `[attr.id]` en el `<tr>`, con sus tests en
      `tabla.spec.ts`. Comprobar en el navegador (skill `playwright-cli`) que el halo de `g--flash` se ve
      en una fila. Si no se ve, añadir la regla de `tr.g--flash` en `_g-flash.scss`.
- [✅] **Clases base.** Crear `shared/common/artefacto/artefacto.ts` y `artefactos.ts`, como en «Clases
      base», con sus specs.
- [✅] **Lo común de las reglas.** Crear `features/regla/componentes/regla-comun.ts` (`askDeRegla`,
      `rutaPropietario`, `tituloPropietario`, `CABECERAS_REGLAS`) con su spec.
- [✅] **Las cinco reglas.** Crear los diez componentes de la tabla de «Las cinco reglas», singular y
      plural, con sus tests:
  - columnas por tipo;
  - `conDonde`;
  - vacío no pinta nada;
  - `id` y `data-ask` de cada fila;
  - check y tono del id;
  - estilos `completo` y `resumido`.
- [✅] **Operaciones.**
  - Convertir `mlt-operacion` en artefacto con sus dos estilos. Por dentro usa `mlt-validaciones` y
    `mlt-reglas-negocio`.
  - Crear `mlt-operaciones` (plantilla por elemento, `askElemento`, `sinId`).
  - Cambiar los usos de `mlt-operacion-enlace` y borrarlo.
  - Adaptar `operacion.spec.ts`, `caso-arbol.spec.ts`, `escenario.spec.ts` y `requisito-fila.spec.ts`.
- [✅] **Sitios.**
  - Cambiar `ficha-entidad.html`, `ficha-pantalla.html`, `regla-pagina.html` y `ref-popover.html`
    como en «Sitios que cambian».
  - Adaptar sus specs.
  - Borrar `mlt-regla-fila` y `mlt-grupo-reglas`.
  - Comprobar con `grep` que no queda ninguna referencia a `mlt-regla-fila`, `mlt-grupo-reglas`,
    `mlt-operacion-enlace`, `ReglaFila`, `GrupoReglas` ni `OperacionEnlace`.
- [✅] **Comprobación visual.**
  - Con una spec que tenga los cinco tipos de regla, abrir en el navegador (skill `playwright-cli`)
    estas vistas:
    - la ficha de una entidad (RES, CC y operaciones con VAL y RN);
    - la ficha de una pantalla (RUI y operaciones con su «cuándo»);
    - `/reglas/<tipo>` (con Dónde);
    - `/reglas/<id>` (flash en la fila);
    - el popover de un `mlt-ref` de regla;
    - un caso de uso con su chip de operación.
  - Hacer capturas y mirarlas.
  - Comprobar que el check marca y desmarca la revisión.
  - Comprobar que el robot sale sobre una fila de regla.
- [✅] **Wiki.** Actualizar la documentación como dice «Documentación», con el skill `k-wiki`.

## Decisiones

- **`mlt-tabla` no sabe de negocio.** No lleva un atributo `estilo` con tipos de regla ni un `tono`.
  El estilo de cada tipo va en sus propios componentes de `features/`, en lo que pintan ellos (las
  plantillas de celda). **Candidata a ADR** (va dentro del ADR de artefactos,
  `agents_wiki/human-markdown/front/ADR.md`).
- **Patrón de artefactos.** Cada tipo tiene un singular con estilo `completo` o `resumido` y un plural.
  Solo hay etiquetas concretas por tipo, sin `mlt-artefacto`, y lo común va en dos clases base
  abstractas en `shared/common/artefacto/`. Ahora se aplica a las reglas y a las operaciones; al resto,
  más adelante. **Candidata a ADR** (`agents_wiki/human-markdown/front/ADR.md`).
- **Columnas según los datos de cada tipo.** Solo VAL y RES llevan «Si no», y CC lleva Campo, Cuándo
  y Cálculo.
- **«Dónde» con `conDonde`**, false por defecto. Solo lo usa la vista Reglas: dentro de una entidad, de
  una operación o de una pantalla ya se sabe dónde se está.
- **El título lo pone quien usa el plural.** El plural, con la lista vacía, no pinta nada.
- **Se pasan a tablas todos los sitios** y se borran `mlt-regla-fila` y `mlt-grupo-reglas`. Los campos
  calculados también pasan, para no mezclar dos formatos.
- **Las operaciones no se renombran** a «acciones»: el código y spec.json dicen operación.
- **`mlt-operacion-enlace` pasa a ser el estilo resumido de `mlt-operacion`.**
- **`mlt-operaciones` es una lista de tarjetas** con una plantilla opcional por elemento y un
  `askElemento`. Así la ficha de pantalla conserva su «cuándo» y su contexto para el robot.
- **El singular `completo` de una regla se usa en el popover de `mlt-ref`.** El popover conserva su
  cabecera, los escenarios e «Ir a». El `resumido` se crea con tests aunque aún no se use.
- **El flash de una fila**, con un input `idFila` en `mlt-tabla`, como `askFila`.
- **Los inputs de las clases base se llaman `artefacto` y `artefactos`** en todos los tipos, no
  `[regla]` ni `[operacion]`: así los declara la clase base una sola vez.
- **La tabla de campos de la entidad no cambia** en este plan.

## Documentación

- **`agents_wiki/human-markdown/front/arquitectura.md`**:
  - Sección nueva «Artefactos». Explica qué es un artefacto, el singular (`completo` y `resumido`), el
    plural y que no hay `mlt-artefacto`. Explica las clases base `Artefacto<T>` y `Artefactos<T>` de
    `shared/common/artefacto/` y que el estilo propio de cada tipo va en sus componentes y no en
    `shared/ui`.
  - Incluye una tabla de los tipos que ya lo siguen (VAL, RN, RES, CC, RUI y operación, con sus
    selectores) y de los pendientes (entidad, campo, caso de uso, escenario, pantalla, requisito,
    actor, pendiente).
  - En la descripción de `shared/common`, añadir `artefacto/`.
  - En la tabla de `shared/ui`, `mlt-tabla` con `idFila`.
- **`agents_wiki/human-markdown/front/ADR.md`**, ADR nuevo (el siguiente número libre, hoy ADR-14):

  > **ADR-14 · Cada artefacto tiene un componente singular y uno plural, con nombre concreto**
  >
  > Cada pieza de la spec (entidad, operación, regla de cada tipo, caso de uso, pantalla…) es un
  > artefacto. Para cada tipo hay un componente que enseña uno (`mlt-validacion`), con dos estilos
  > (`completo` y `resumido`), y otro que enseña varios (`mlt-validaciones`). No hay un componente
  > `mlt-artefacto` genérico en las plantillas. Lo común va en las clases base abstractas `Artefacto<T>`
  > y `Artefactos<T>` (`shared/common/artefacto/`). El estilo propio de cada tipo (colores, columnas) va
  > en sus componentes de `features/`: los componentes de `shared/ui`, como `mlt-tabla`, no reciben
  > nada de negocio (ni un `estilo="validaciones"`).
  >
  > **Por qué:** un componente genérico con `if` por tipo (el antiguo `mlt-regla-fila`) mezcla todos
  > los tipos y no deja dar a cada uno su forma ni su estilo. Un `estilo` de negocio en `mlt-tabla`
  > haría que `shared/ui` conociera la app.
  >
  > **Descartado:** un atributo `estilo` con tipos de regla en `mlt-tabla`; un componente que pinte
  > todos los tipos de regla juntos.

- **`agents_wiki/human-markdown/dominio/reglas.md`**: nada (el dominio no cambia).

## Dudas pendientes

Nada.

## Descartado

- **Atributo `estilo` con valores de negocio en `mlt-tabla`** (`datosEntidad`, `validaciones`…):
  `shared/ui` no puede saber de negocio.
- **Entrada `tono` en `mlt-tabla`, o tokens de la tabla cambiados desde fuera**, para colorear por tipo:
  el estilo va en los componentes de cada tipo, en lo que pintan ellos.
- **Un componente que pinte todos los tipos de regla juntos** (`mlt-reglas` genérico): en cada sitio son
  solo 2 o 3 etiquetas concretas.
- **Renombrar las operaciones a «acciones»**: se dijo «acción» sin querer; el código dice operación.
- **Columnas iguales para todos los tipos**: cada tipo tiene datos distintos.
- **Que el plural pinte su título** (con un `sinTitulo`): lo pone quien lo usa.
- **Inputs con el nombre de cada tipo** (`[regla]`, `[operacion]`): la clase base no podría
  declararlos.
- **Que la ficha de pantalla siga con su `@for` de `mlt-operacion`**: usa `mlt-operaciones` con una
  plantilla.

## Fuera de alcance

- **Aplicar el patrón de artefactos al resto de la app**: entidades, campos, casos de uso, escenarios,
  pantallas, requisitos, actores y pendientes. Solo se anota en la wiki.
- **La tabla de campos de la ficha de entidad** (el «datosEntidad» del principio).
- **Usar la regla `resumida`** en algún sitio.
- **Cambios en el back o en spec.json.**
