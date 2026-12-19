# Formato de `spec.md`

Es lo que acepta `human-markdown.sh build` (el parser de `human-markdown/lib/back/src/conversion/` del kit):
markdown normal más **bloques con tipo** (```` ```tipo ````). Lo que no está aquí no existe: un bloque
de otro tipo, una línea que no encaja o un atributo desconocido hacen fallar `build`. El ejemplo
completo, que `build` acepta, está en [`ejemplo-spec.md`](ejemplo-spec.md): **parte siempre de él**.

## Estructura del documento

```markdown
---
proyecto: Banco Mislata
modulo: Cuentas bancarias del cliente
version: 0.1
estado: borrador
origen: intent.md
---

# Título de la especificación

## Resumen
## Problema
## Actores
## Requisitos
## Entidades
## Estados
## Casos de uso
## Breadboards
## Pantallas
## Supuestos
## Preguntas abiertas
```

- **Front-matter**, obligatorio, entre dos `---` desde la primera línea. Solo admite estas claves; otra es un error:
  - `proyecto` y `modulo` (obligatorias), `version`, `estado` y `origen` (el fichero de intención del que sale):
    texto, tal cual (sin comillas: se quedarían en el valor).
  - `description` y `sources`, la cabecera de los planes de `/do-plan` (ver «La especificación como plan de
    `/do-plan`»): `description` es una frase de texto y `sources`, una lista con una línea
    `  - resource: <ruta>` (sangrada) por fuente. No uses otra forma de lista de YAML (`[a, b]` o `- a` sin
    `resource:`): no se entiende.
- **`# Título`**: una sola línea con `# `.
- Las **secciones** son `## Nombre`. Usa estas, en este orden (se pueden añadir otras, ver «La especificación
  como plan de `/do-plan`»). El nombre importa en cuatro casos:
  - `## Resumen` y `## Problema`: su texto libre, en párrafos, es el resumen y el problema.
  - `## Requisitos`: la tabla de requisitos (abajo).
  - `## Supuestos` y `## Preguntas abiertas`: sus líneas `- S-nn · texto` y `- Q-nn · texto`.
  - Un bloque `diagrama` dentro de `## Entidades` es de entidades; en cualquier otra sección, de pantallas.
- Los bloques pueden ir en cualquier sección, pero ponlos donde dice cada uno abajo.
- El texto libre fuera de los bloques se conserva por sección (sirve para explicar), pero solo se enseña el de
  Resumen y Problema como tales.
- Toda valla ```` ``` ```` que abres la cierras. No uses ```` ``` ```` para otra cosa (ni ejemplos de código):
  cualquier bloque con un tipo que no sea uno de los nueve de abajo es un error. No hay bloque `regla`: las reglas
  van dentro de entidades, acciones y wireframes.

## La especificación como plan de `/do-plan`

Una especificación puede ser un plan de `/do-plan` (el primero de una cadena especificación → análisis →
diseño → tareas). Entonces cumple las dos cosas a la vez:

- **Se llama `spec.md`** (es el nombre que lee `build`) y va directamente en la carpeta del proyecto,
  `<planes>/AAAAMMDD-HHMMSS-n-slug/spec.md`, que es donde `/do-plan` busca los planes. `spec.json` y los ficheros de la
  app quedan a su lado: `build --spec <planes>/AAAAMMDD-HHMMSS-n-slug/spec.json`. Los planes siguientes la citan en su
  `sources` como `spec.md`.
- **Cabecera**: la de `/do-plan` (`description` y, si parte de algo, `sources`) más `proyecto` y `modulo`, que
  `build` exige. `sources` sustituye a `origen`: no pongas los dos.

  ```markdown
  ---
  description: Alta, consulta, movimientos y cierre de las cuentas del cliente.
  sources:
    - resource: intencion.md
    - resource: /agents_wiki/dominio/cuentas.md
  proyecto: Banco Mislata
  modulo: Cuentas bancarias del cliente
  version: 0.1
  estado: borrador
  ---
  ```

- **Secciones**: las de la especificación (arriba) y, además, las del esqueleto de `/do-plan` que no tiene:
  `## Intención` y `## Contexto` tras el título y antes de `## Resumen`; `## Decisiones`, `## Documentación` (si
  se va a aplicar), `## Dudas pendientes`, `## Descartado` y `## Fuera de alcance` al final, tras
  `## Preguntas abiertas`. `build` guarda su texto pero la app no lo enseña. En ellas, como en todo `spec.md`, no
  puede haber vallas ```` ``` ```` (ni ejemplos de código ni YAML): lo que haría falta enseñar así se cuenta en
  texto o va en un anexo (`<planes>/AAAAMMDD-HHMMSS-n-slug/spec/...`).

## Identificadores

Siempre **dos dígitos** y únicos en toda la especificación (también las reglas, aunque sean de entidades distintas):

| Id | Qué es | Dónde se define |
|----|--------|-----------------|
| `R-nn` | Requisito | Tabla de `## Requisitos` |
| `CU-nn` | Caso de uso | Bloque `caso-uso` |
| `ESC-nn` | Escenario | Bloque `escenario` |
| `P-nn` | Pantalla (o cola de un actor sin pantallas) | Bloques `wireframe` y `breadboard` |
| `S-nn` / `Q-nn` | Supuesto / pregunta abierta | `## Supuestos` / `## Preguntas abiertas` |
| `RES-nn`, `CC-nn`, `VAL-nn`, `RN-nn`, `RUI-nn` | Reglas | Dentro de su bloque (ver [Reglas](#reglas)) |

Toda referencia (`requisitos:`, `puede:`, `-> P-nn`, `[VAL-nn]`, `prueba:`…) tiene que apuntar a algo que
existe. Entre ` · ` (espacio, punto medio U+00B7, espacio) va el separador de id y nombre: `CU-01 · Abrir cuenta`.

## Requisitos

Una tabla en `## Requisitos`; cuenta cada fila cuya primera celda empieza por `R-`:

```markdown
| id   | requisito                                         | prioridad        |
|------|---------------------------------------------------|------------------|
| R-01 | El cliente ve todas sus cuentas con su saldo.     | imprescindible   |
| R-02 | El cliente exporta los movimientos a Excel.       | fuera de alcance |
```

Prioridad: `imprescindible`, `deseable` o `fuera de alcance`.

## Supuestos y preguntas abiertas

```markdown
## Supuestos

- S-01 · Una cuenta cerrada sigue apareciendo en el listado, en gris (RUI-02).

## Preguntas abiertas

- Q-01 · ¿Hay un número máximo de cuentas por cliente?
```

Un supuesto es algo que has decidido sin preguntar; una pregunta, algo que no puedes decidir. Cuando la persona
responde, incorporas la decisión y quitas el supuesto o la pregunta.

## Bloques

En todos, la primera línea no vacía es la cabecera y debajo van líneas `clave: valor` con listas sangradas
(2 espacios por nivel). Las listas en una línea se separan con comas.

### `actor` (en `## Actores`)

````markdown
```actor
Cliente particular
  icono: persona
  identifica: DNI
  puede: CU-01, CU-02
  nota: texto libre
```
````

- Cabecera: el nombre del actor.
- También se declara un actor para lo que hace la propia aplicación sola (por ejemplo, `System`).
- `icono`: `persona` (por defecto), `empresa` o `sistema`.
- `puede`: los casos de uso que hace (`CU-nn`, tienen que existir).
- `externo: sí` para un sistema externo sin pantallas (VISA, una pasarela…): sus peticiones llegan a una
  cola, que se dibuja con un `wireframe` con `sistema:`.
- `identifica` y `nota`: texto libre.

### `entidad` (en `## Entidades`)

````markdown
```entidad
Cuenta
  descripcion: Donde se guarda el dinero del cliente.
  id: entero, calculado
  iban: texto(24), requerido
  estado: enum(ABIERTA, CERRADA), requerido
  saldo: decimal(2), calculado — se actualiza con cada movimiento
  relaciones:
    pertenece a 1 Cliente
    tiene 0..N Movimiento
  restricciones:
    RES-01 · El IBAN son «ES» y 22 dígitos
      campo: iban
      mensaje: "El IBAN debe empezar por ES y llevar 22 dígitos"
      ejemplo: ES9112340000110000123456 → válido
      ejemplo: ES91 1234 → rechazado
    RES-02 · El IBAN de una cuenta no se repite: no hay dos cuentas con el mismo IBAN
  calculados:
    CC-01 · id
      cuando: al crearse
      calculo: número consecutivo
    CC-02 · saldo
      cuando: cada vez que se registra un movimiento
      calculo: suma de los importes de sus movimientos
```
````

- Cabecera: el nombre, que empieza por mayúscula y solo lleva letras y dígitos (`Cuenta`, `LineaPedido`).
- `descripcion`: texto libre.
- Cada otra línea `nombre: tipo, modificadores — nota` es un **campo**:
  - nombre: empieza por letra, solo letras y dígitos (`fechaAlta`), sin repetirse;
  - tipo: `entero`, `decimal`, `texto`, `fecha`, `fecha-hora`, `booleano` o `enum`. Con argumento:
    `texto(100)`, `decimal(2)` (entero mayor que 0), `enum(A, B, C)` (valores en MAYÚSCULAS, dígitos o `_`,
    sin repetir);
  - modificadores separados por comas: `calculado` o las **restricciones de campo**, que son texto libre
    (`requerido`, `> 0`, `solo dígitos`…; ver más abajo). No existen `obligatorio`, `único` ni `autogenerado`:
    `build` da error si aparecen (se escribe `requerido`; la unicidad es una `RES` de entidad);
  - `calculado`: lo calcula el programa, no lo escribe la persona; cómo se calcula lo dice su `CC` de
    `calculados:`. Un campo `calculado` **también tiene restricciones** (de campo, en su línea, o de entidad,
    con `RES`): son el **contrato** de lo que produce su `CC`, que tiene que cumplirlas siempre (el formato de
    un IBAN, un número que no se repite…). Un campo autogenerado (un `id`) es un `calculado` con una `CC` cuyo
    `calculo:` es `número consecutivo`;
  - lo que va tras ` — ` (raya, con espacios) es una nota.
- `relaciones:` una línea por relación, `verbo cardinalidad Entidad` (`tiene 0..N Movimiento`). Cardinalidad:
  `1`, `N`, `0..1`, `0..N`, `1..N`, `1..2`… La entidad destino tiene que existir.
- `restricciones:` reglas `RES` (lo que siempre se cumple en la entidad). Con `campo:` es de un campo; sin él,
  de la entidad (ver «Restricciones de campo y de entidad»).
- `calculados:` reglas `CC`; su texto es **el nombre del campo** calculado, que tiene que existir.

#### Restricciones de campo y de entidad

Valen igual para un campo `calculado` y para uno que escribe la persona. En uno calculado son el **contrato**
de su `CC`: lo que el cálculo tiene que cumplir siempre (`iban: texto(24), calculado, cumple /^ES\d{22}$/`),
y la `CC` y el código que lo calcule responden de cumplirlo.

Cada restricción es **de campo** o **de entidad**; lo decides tú al escribir la especificación y la persona lo
revisa y lo corrige.

**De campo**: se comprueba mirando **solo el valor de ese campo** en un registro.

- El reloj no cuenta como valor externo: `hoy`, `ahora`, `hoy − 18 años`.
- Es **corta**: una pequeña **expresión** que da verdadero o falso, escribible con solo el valor del campo y el
  reloj. Si no se puede escribir así, es de entidad.
- **Un algoritmo no es una expresión**: si para comprobarla hace falta un procedimiento (la letra del DNI, el
  dígito de control de un IBAN), es de entidad **aunque solo mire un campo**.
- Ejemplos: `requerido`, «mínimo 5 caracteres», «solo dígitos», `< 1000`, «cumple `/^[A-Z]{2}\d{6}$/`»,
  «anterior a hoy».

**De entidad**: necesita algo más que el valor del campo, o más que una expresión: otros registros, otros
campos, el estado anterior, otra entidad o un algoritmo. Lo es aunque nombre un solo campo y aunque sea muy simple.

- Ejemplos: único («no hay dos cuentas con el mismo IBAN»), «el código no se cambia», `fechaFin > fechaInicio`,
  «`apiKey` es obligatoria si `tipo` es EMPRESA», «el DNI lleva la letra que le corresponde».

**En la duda, de entidad**: una regla de entidad no se pierde; una escondida bajo un campo, sí.

**Un caso que se confunde: la unicidad.** «El email es único entre todos los trabajadores, también los dados de
baja» habla de **un solo campo** (`email`), pero **no es una restricción de campo**: para comprobarla no basta el
valor del `email` de un registro, hace falta el de **todas las demás filas** de la entidad. Es siempre de
entidad: una `RES` **sin** `campo:`, y nunca `campo: email`. Lo mismo vale para todo lo que compare un registro
con los demás («no hay dos cuentas con el mismo IBAN», «solo una cuenta principal por cliente», «el número de
factura no se repite en el año»). Que nombre un solo campo no lo hace de campo: el criterio es **qué necesita
para comprobarse**, no cuántos campos nombra. `build` no puede detectarlo (un `campo:` que existe es válido):
depende de ti.

```
restricciones:
  RES-03 · El email es único entre todos los trabajadores, también los dados de baja
    mensaje: "Ya hay un trabajador con ese email"
    ejemplo: dos trabajadores con juan@empresa.es, uno de ellos de baja → no se permite
```

Cómo se escribe cada una:

- **Corta**, en la línea del campo, como un modificador de texto libre: `importe: decimal(2), requerido, > 0`.
- **Elaborada**, de campo pero con mensaje, ejemplo o una explicación (sigue siendo una expresión sobre el valor
  del campo): una `RES` con `campo:` (la `RES-01` del ejemplo). `campo:` es **un atributo declarado** de la misma
  entidad, calculado o no: `build` da error si no existe o si es una relación (una regla sobre una relación es
  de entidad: quítale el `campo:`).
- **De entidad**, incluidos los algoritmos (la letra del DNI): una `RES` **sin** `campo:` (la `RES-02` del
  ejemplo). No hay más atributos que marquen el alcance: lo marca el propio `campo:`.
- `campo:` dentro de `valida:` de una **acción** es otra cosa: dice en qué campo del formulario sale el mensaje
  de error de la `VAL`. No se comprueba y no hace de campo a la regla.

**Restricciones de campo habituales**, como ayuda para escribir la línea del campo. **No es un catálogo cerrado**:
puede ser cualquier otra mientras sea una expresión corta sobre el valor del campo.

| Familia | Ejemplos de cómo se escriben en la línea del campo |
|---------|----------------------------------------------------|
| Obligatoriedad | `requerido` (ni vacío ni en blanco) |
| Longitud | `mínimo 5 caracteres`, `máximo 100 caracteres`, `entre 5 y 100 caracteres` |
| Formato | `solo dígitos`, `solo letras`, `cumple /^[A-Z]{2}\d{6}$/`, `email`, `url`, `código postal de 5 dígitos` |
| Valor numérico | `> 0`, `≥ 0`, `< 1000`, `entre 1 y 12` |
| Fecha u hora | `anterior a hoy`, `hoy o anterior`, `posterior a hoy`, `hoy o posterior`, `anterior a hoy − 18 años`, `posterior a ahora` |
| Valores posibles | los de un enumerado (van en el tipo: `enum(A, B, C)`) |
| Lista | `mínimo 1 elemento`, `máximo 5 elementos` |

No entran en esa lista porque **son de entidad** (`RES` sin `campo:`):

- Los **algoritmos** (letra del DNI, dígito de control, IBAN, validez de un teléfono): no se pueden escribir como
  una expresión, así que no son de campo aunque solo miren un campo.
- Todo lo que necesita **otro campo, otros registros, el usuario o un fichero** (`único`, `fechaFin >
  fechaInicio`, «obligatoria si `tipo` es EMPRESA», `igual que`, `distinto de`, tamaño o tipo de un fichero).

### `accion` (en `## Entidades`, después de su entidad)

Una por operación. Toda entidad tiene **Crear, Leer, Modificar y Borrar** (con esos nombres) más las propias
del dominio (Cerrar, Cobrar…). **Una operación que no se escribe no se permite**; si quieres dejar claro que no
se permite, escríbela con `no:`.

````markdown
```accion
Transferencia · Crear
  actor: Cliente
  requisitos: R-06, R-07
  alcance: solo desde sus propias cuentas abiertas
  valida:
    VAL-09 · El importe no supera el disponible de la cuenta
      campo: importe
      mensaje: "Solo tienes {disponible} disponibles"
      ejemplo: disponible 900 €, transferencia de 1.000 € → rechazada
  hace:
    RN-04 · Resta el importe del saldo de la cuenta de origen
```
````

````markdown
```accion
Movimiento · Borrar
  no: un movimiento no se borra nunca; se corrige con otro movimiento
```
````

- Cabecera: `Entidad · Operación`. La entidad tiene que existir y la operación no puede repetirse.
- `actor`: obligatorio si la operación se permite; un actor que existe (o su primera palabra, o varios separados
  por comas), como en los casos de uso. Lo que hace la aplicación sola lo hace un actor declarado para ello (por
  ejemplo, `System`).
- `requisitos`: `R-nn`. `alcance`: qué registros ve o toca (sobre todo en Leer). `no`: por qué no se permite.
- `valida:` reglas `VAL` (lo que se comprueba antes; si falla una, no cambia nada y se ve su mensaje).
- `hace:` reglas `RN` (lo que hace el sistema después).
- Un paso de un caso de uso dispara la operación con `[Transferencia.Crear]`, y la pantalla en la que ocurre el
  paso la tiene que declarar en su `wireframe` (ver el bloque `wireframe`). Una operación con `no:` no se puede
  disparar ni declarar.

### `diagrama` (opcional)

````markdown
```diagrama
Dinero
Cuenta, Movimiento, Retencion
```
````

Un diagrama parcial cuando uno con todo es demasiado grande. Sin ningún bloque, la app enseña un diagrama con
todo; al declarar alguno enseña solo los declarados, así que lo que no salga en ninguno no sale en los diagramas.
Primera línea, el nombre; debajo, los elementos
separados por comas (en una o varias líneas). En `## Entidades`, entidades que existen; en otra sección
(`## Breadboards`, `## Pantallas`), pantallas `P-nn` (o `P-nn Nombre`). Sin repetir elementos.

### `estados` (en `## Estados`)

````markdown
```estados
Cuenta
[*] -> Abierta : abrir
Abierta -> Cerrada : cerrar [saldo = 0]
Cerrada -> [*]
```
````

- Primera línea: la entidad (una sola vez por entidad).
- Cada línea: `Origen -> Destino : etiqueta [guarda]`; la etiqueta y la guarda son opcionales. `[*]` es el inicio
  o el final.
- Los estados tienen que coincidir con los valores de un campo `enum` de la entidad (sin contar mayúsculas ni
  tildes): `Abierta`, `Cerrada` ↔ `estado: enum(ABIERTA, CERRADA)`.

### `caso-uso` (en `## Casos de uso`)

````markdown
```caso-uso
CU-04 · Hacer una transferencia
  actor: Cliente
  requisitos: R-06, R-07
  pantallas: P-02, P-04, P-05
  pasos:
    1. El cliente pulsa «Transferir» en el detalle de la cuenta -> P-04
    2. Rellena el destino, el importe y el concepto y pulsa «Enviar» [Transferencia.Crear] -> P-05
    3. Ve el justificante con el nuevo disponible
  alternativas:
    2b. Pulsa «Cancelar» -> P-02
```
````

- Cabecera: `CU-nn · Nombre`.
- `actor`: un actor que existe (o su primera palabra: `Cliente` vale por `Cliente particular`).
- `requisitos` (`R-nn`) y `pantallas` (`P-nn`) que existen.
- `pasos:` y `alternativas:`, un paso por línea, **empezando por su número** (`1. `, `2b. `). En el paso:
  - `-> P-nn` al final: la pantalla a la que lleva;
  - `[Entidad.Operación]`: la operación que dispara. Tiene que existir su bloque `accion`, sin `no:`, y la
    tiene que declarar la pantalla en la que ocurre el paso (`lanza=` o `accion:` en su `wireframe`); si no,
    `build` da error en la línea del paso;
  - `[VAL-nn]` (o cualquier regla): la regla que entra en juego.
- Una alternativa `2b` sale del paso `2` (que pasa a ser `2a`). Las alternativas son solo lo que **no** es el
  fallo de una regla (cancelar, volver…): los fallos ya están en las `VAL` con su mensaje.
- **En qué pantalla ocurre un paso** (no confundir con `-> P-nn`, que es a la que lleva):
  - en la última pantalla a la que han llevado los pasos anteriores; al principio, la primera de `pantallas:`;
  - salvo que el paso lleve `-> P-nn` y no diga ninguna de estas palabras: `pulsa`, `toca`, `selecciona`,
    `elige`, `escribe`, `rellena`, `marca`, `introduce`, `pestaña` (la palabra entera, en mayúsculas o
    minúsculas): entonces ocurre en esa `P-nn` (es lo que pasa al llegar a ella). Esas palabras dicen que el
    paso es algo que hace la persona en la pantalla en la que está. Solo cuentan tal cual: «pulsando»,
    «pulsar» o «pestañas» no cuentan;
  - una alternativa ocurre en la pantalla del paso del que sale (`2b`, en la del paso `2`); su `-> P-nn` no
    cuenta.

  En el ejemplo, el paso 1 ocurre en P-02 (dice «pulsa»); el 2, en P-04 (dice «rellena» y «pulsa», así que
  ocurre en la pantalla a la que llevó el paso 1), que es la que declara `lanza=Transferencia.Crear`; el 3,
  en P-05; y la alternativa `2b`, en P-04, como el paso 2.
- Si el caso de uso no tiene `pantallas:`, no se sabe en qué pantalla ocurren sus pasos y no se comprueba que
  la declaren. Tampoco si la pantalla solo tiene `breadboard`.

### `escenario` (en `## Casos de uso`, detrás de su caso de uso)

````markdown
```escenario
ESC-07 · Transferencia mayor que el disponible
  caso: CU-04
  tipo: error
  prueba: VAL-09
  partida: Ana tiene 900 € disponibles en la cuenta ES91 … 3456
  pasos:
    1. Ana pulsa «Transferir» -> P-04
    2. Escribe 1.000 € y pulsa «Enviar» [Transferencia.Crear]
  espera:
    - Ve «Solo tienes 900,00 € disponibles» y la transferencia no se hace
```
````

- Cabecera: `ESC-nn · Nombre`. `caso` (`CU-nn`) es obligatorio dentro de un `spec.md` (lo exige `build`); en un
  fichero suelto que solo tenga escenarios puede faltar.
- `tipo`: `feliz` (por defecto), `error`, `alternativa` o `pantalla`.
- `prueba`: las reglas que demuestra (tienen que existir).
- `partida`: los datos de los que se parte, concretos.
- `pasos:` como en los casos de uso, con datos concretos; `espera:` una línea `- texto` por cada cosa que se ve
  al final.
- Un paso solo puede disparar una operación permitida que declare la pantalla en la que ocurre. Se sabe con la
  misma regla que en los casos de uso, sobre los pasos del escenario y empezando por la primera pantalla de
  `pantallas:` de su caso de uso (`caso:`). En el ejemplo, el paso 1 ocurre en P-02 y el 2, en P-04.
- Los escenarios son la definición de «hecho»: entre todos prueban las reglas y la navegación de su caso de uso.
- Si los escenarios se van a convertir en tests e2e, carga también el skill `k-test-e2e`: sus reglas de qué
  probar están en `references/reglas-especificacion.md`.

### `breadboard` (en `## Breadboards`)

Un solo bloque con todas las pantallas y a dónde lleva cada cosa:

````markdown
```breadboard
P-01 Mis cuentas
  - [Abrir cuenta] -> P-03 Abrir cuenta
  - [Abrir una cuenta de la lista] -> P-02 Detalle de cuenta

P-04 Nueva transferencia
  - [IBAN destino] campo
  - [Importe] campo
  - [Enviar] -> P-05 Justificante
  - [Cancelar] -> P-02 Detalle de cuenta
```
````

- Línea **sin sangría**: `P-nn Nombre`. Pantallas sin repetir.
- Debajo, **sangradas**: `- [Nombre] campo` (un campo de entrada), `- [Nombre] texto libre` o
  `- [Nombre] -> P-nn Nombre` (a dónde lleva; tiene que existir).

### `wireframe` (en `## Pantallas`)

Uno por pantalla: el boceto de qué hay y dónde, no de cómo se ve.

````markdown
```wireframe
P-04 Nueva transferencia
datos: Cuenta, Transferencia
fila: [titulo "Nueva transferencia"]
fila: [campo "IBAN destino"] | [campo "Importe"]
fila: [area "Concepto" alto=2]
fila: [boton "Cancelar" -> P-02] [boton "Enviar" lanza=Transferencia.Crear -> P-05]
accion: Cuenta.Leer · al cargar
ui: RUI-05 · Mientras se envía, el botón Enviar se desactiva
```
````

- Primera línea: `P-nn Nombre`.
- Cada línea siguiente empieza por **una** de estas claves (cualquier otra cosa es un error):
  - `datos:` las entidades que usa (tienen que existir);
  - `dialogo: Título` si es un diálogo y no una pantalla;
  - `sistema: Actor` si no es una pantalla sino la cola de peticiones de un actor externo;
  - `fila:` columnas separadas por ` | ` (con espacios); cada columna, uno o más componentes
    `[tipo "texto" "otro texto" alto=N -> P-nn lanza=Entidad.Operación]` (los textos entre comillas dobles;
    `alto`, `->` y `lanza=` opcionales y en cualquier orden después del tipo);
  - `accion: Entidad.Operación · cuándo`: una operación que se hace en la pantalla y no la lanza un componente
    (ver abajo);
  - `pestana: Nombre`: las filas siguientes solo se ven con esa pestaña (las anteriores a la primera, siempre);
  - `ui: RUI-nn · texto`: una regla de la pantalla, en una sola línea.
- Tipos de componente: `titulo`, `texto`, `nota`, `boton`, `enlace`, `campo`, `area`, `editor`, `selector`,
  `check`, `dato`, `tabla`, `lista`, `tarjeta`, `imagen`, `menu`, `pestanas`, `dialogo`, `cola`.

**Acciones de la pantalla.** El wireframe declara las operaciones de entidad que se hacen en la pantalla. Un
paso de un caso de uso o de un escenario solo puede disparar las que declara la pantalla en la que ocurre
(ver `caso-uso`). Hay dos formas, y se pueden mezclar:

- **En un componente**, el atributo `lanza=Entidad.Operación`: `[boton "Buscar" lanza=Movimiento.Leer]`.
  Vale en cualquier tipo de componente, pero **uno como mucho** por componente. La operación va hasta el
  primer espacio, así que **no puede llevar espacios** (si los lleva, usa la línea `accion:`), y lo que va
  detrás se separa con un espacio (`lanza=Cuenta.Crear -> P-02`, no `lanza=Cuenta.Crear->P-02`).
- **Con una línea** `accion: Entidad.Operación · cuándo`, para lo que no lanza un componente: al cargar, al
  abrir una pestaña, al llegar una petición… El «cuándo» es texto libre y **obligatorio**; aquí la operación sí
  puede llevar espacios. Puede haber varias líneas `accion:`. Por ejemplo, `accion: Cuenta.Leer · al cargar` o
  `accion: Retencion.Crear · al llegar una petición «Retener»`.

El «cuándo» de un componente no se escribe: sale de su tipo. «X» es su primer texto; si no tiene, se dice sin él
(«al pulsar», «al cambiar»…).

| Tipo de componente | «cuándo» |
|---|---|
| `boton`, `enlace`, `menu`, `titulo`, `texto`, `nota`, `dato`, `imagen` | al pulsar «X» |
| `tabla`, `lista`, `tarjeta` | al pulsar un elemento |
| `campo`, `area`, `editor`, `selector`, `check` | al cambiar «X» |
| `pestanas` | al cambiar de pestaña |
| `dialogo` | al abrir «X» |
| `cola` | al llegar una petición |

- La acción es **de toda la pantalla**, aunque esté escrita después de un `pestana:`. Vale igual en los
  wireframes con `dialogo:` (un diálogo) y con `sistema:` (una cola).
- La operación tiene que existir (su bloque `accion`; una básica que no se escribe no existe) y no llevar `no:`.
- Una pantalla puede declarar operaciones que ningún paso usa.

## Reglas

Cinco tipos, cada uno en su sitio (en otro sitio es un error):

| Tipo | Qué es | Dónde | Atributos (además de `ejemplo` y `requisitos`) |
|------|--------|-------|-----------|
| `RES` | Restricción: lo que **siempre** se cumple en una entidad (de un campo, con `campo`; o de la entidad) | `restricciones:` de la entidad | `campo` (un atributo no calculado de la entidad), `mensaje` |
| `CC` | Campo calculado: un valor que pone el sistema | `calculados:` de la entidad | `cuando`, `calculo` |
| `VAL` | Validación: lo que se comprueba antes de una operación («no puedes») | `valida:` de la acción | `campo`, `mensaje` (**obligatorio**) |
| `RN` | Regla de negocio: lo que hace el sistema después («ahora hago esto») | `hace:` de la acción | — |
| `RUI` | Regla de la interfaz: lo que se ve («ahora ves esto») | `ui:` del wireframe | — (va en una línea) |

```
VAL-09 · El importe no supera el disponible de la cuenta
  campo: importe
  mensaje: "Solo tienes {disponible} disponibles"
  ejemplo: disponible 900 €, transferencia de 1.000 € → rechazada
  ejemplo: puede haber varios ejemplos
  requisitos: R-06
```

- `TIPO-nn · texto`, con sus atributos sangrados debajo. Un atributo que el tipo no admite es un error.
- `ejemplo` se puede repetir. `mensaje` entre comillas dobles.
- Lo obvio también se escribe: que un campo es requerido va en su línea (`requerido`) y, en la operación que lo
  envía, es una `VAL` con su mensaje.
- Desde el texto (pasos, supuestos, notas) se cita una regla por su id: `[VAL-09]` en un paso, `(RN-03)` en
  texto libre.
