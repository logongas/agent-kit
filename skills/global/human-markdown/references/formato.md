# Formato de `spec.md`

Es lo que acepta `human-markdown build` (el parser de `human-markdown/back/src/conversion/` del kit):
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
  `<planes>/AAAA-MM-DD-slug/spec.md`, que es donde `/do-plan` busca los planes. `spec.json` y los ficheros de la
  app quedan a su lado: `build --spec <planes>/AAAA-MM-DD-slug/spec.json`. Los planes siguientes la citan en su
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
  texto o va en un anexo (`<planes>/AAAA-MM-DD-slug/spec/...`).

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
  id: entero, autogenerado
  iban: texto(24), obligatorio, único
  estado: enum(ABIERTA, CERRADA), obligatorio
  saldo: decimal(2), calculado — se actualiza con cada movimiento
  relaciones:
    pertenece a 1 Cliente
    tiene 0..N Movimiento
  restricciones:
    RES-01 · El disponible nunca es negativo
      campo: disponible
      mensaje: "No hay saldo suficiente"
      ejemplo: saldo 100 €, retención de 150 € → no se permite
  calculados:
    CC-01 · saldo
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
  - modificadores libres separados por comas (`obligatorio`, `único`, `calculado`, `autogenerado`, `> 0`…);
  - lo que va tras ` — ` (raya, con espacios) es una nota.
- `relaciones:` una línea por relación, `verbo cardinalidad Entidad` (`tiene 0..N Movimiento`). Cardinalidad:
  `1`, `N`, `0..1`, `0..N`, `1..N`, `1..2`… La entidad destino tiene que existir.
- `restricciones:` reglas `RES` (lo que siempre se cumple en la entidad).
- `calculados:` reglas `CC`; su texto es **el nombre del campo** calculado, que tiene que existir.

### `accion` (en `## Entidades`, después de su entidad)

Una por operación. Toda entidad tiene **Crear, Leer, Modificar y Borrar** (con esos nombres) más las propias
del dominio (Cerrar, Cobrar…). **Una operación que no se escribe no se permite**; si quieres dejar claro que no
se permite, escríbela con `no:`.

````markdown
```accion
Transferencia · Crear
  actor: Cliente
  requisitos: R-06, R-07
  envia: ibanDestino, nombreDestino, importe, concepto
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
- `actor`: texto libre (puede ser un actor o algo como «el sistema»).
- `requisitos`: `R-nn`. `envia`: los campos que manda la pantalla. `alcance`: qué registros ve o toca (sobre
  todo en Leer). `no`: por qué no se permite.
- `valida:` reglas `VAL` (lo que se comprueba antes; si falla una, no cambia nada y se ve su mensaje).
- `hace:` reglas `RN` (lo que hace el sistema después).
- Un paso de un caso de uso dispara la operación con `[Transferencia.Crear]`.

### `diagrama` (opcional)

````markdown
```diagrama
Dinero
Cuenta, Movimiento, Retencion
```
````

Un diagrama parcial cuando el completo es demasiado grande. Primera línea, el nombre; debajo, los elementos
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
  - `[Entidad.Operación]`: la operación que dispara (tiene que existir su bloque `accion`);
  - `[VAL-nn]` (o cualquier regla): la regla que entra en juego.
- Una alternativa `2b` sale del paso `2` (que pasa a ser `2a`). Las alternativas son solo lo que **no** es el
  fallo de una regla (cancelar, volver…): los fallos ya están en las `VAL` con su mensaje.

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

- Cabecera: `ESC-nn · Nombre`. `caso` (`CU-nn`) es obligatorio.
- `tipo`: `feliz` (por defecto), `error`, `alternativa` o `pantalla`.
- `prueba`: las reglas que demuestra (tienen que existir).
- `partida`: los datos de los que se parte, concretos.
- `pasos:` como en los casos de uso, con datos concretos; `espera:` una línea `- texto` por cada cosa que se ve
  al final.
- Los escenarios son la definición de «hecho»: entre todos prueban las reglas y la navegación de su caso de uso.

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
fila: [boton "Cancelar" -> P-02] [boton "Enviar" -> P-05]
ui: RUI-05 · Mientras se envía, el botón Enviar se desactiva
```
````

- Primera línea: `P-nn Nombre`.
- Cada línea siguiente empieza por **una** de estas claves (cualquier otra cosa es un error):
  - `datos:` las entidades que usa (tienen que existir);
  - `dialogo: Título` si es un diálogo y no una pantalla;
  - `sistema: Actor` si no es una pantalla sino la cola de peticiones de un actor externo;
  - `fila:` columnas separadas por ` | ` (con espacios); cada columna, uno o más componentes
    `[tipo "texto" "otro texto" alto=N -> P-nn]` (los textos entre comillas dobles; `alto` y `->` opcionales);
  - `pestana: Nombre`: las filas siguientes solo se ven con esa pestaña (las anteriores a la primera, siempre);
  - `ui: RUI-nn · texto`: una regla de la pantalla, en una sola línea.
- Tipos de componente: `titulo`, `texto`, `nota`, `boton`, `enlace`, `campo`, `area`, `editor`, `selector`,
  `check`, `dato`, `tabla`, `lista`, `tarjeta`, `imagen`, `menu`, `pestanas`, `dialogo`, `cola`.

## Reglas

Cinco tipos, cada uno en su sitio (en otro sitio es un error):

| Tipo | Qué es | Dónde | Atributos (además de `ejemplo` y `requisitos`) |
|------|--------|-------|-----------|
| `RES` | Restricción: lo que **siempre** se cumple en una entidad | `restricciones:` de la entidad | `campo`, `mensaje` |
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
- Lo obvio también se escribe: que un campo es obligatorio es una `VAL` con su mensaje.
- Desde el texto (pasos, supuestos, notas) se cita una regla por su id: `[VAL-09]` en un paso, `(RN-03)` en
  texto libre.
