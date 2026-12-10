---
proyecto: Banco Mislata
modulo: Cuentas bancarias del cliente
version: 0.4
estado: en revisión
origen: intent.md
---

# Banco Mislata · Cuentas del cliente

## Resumen

Banca online para que un **cliente** (particular o empresa) abra cuentas, vea su saldo y lo que
tiene **disponible**, consulte sus movimientos y retenciones, haga transferencias desde una cuenta
y la cierre cuando ya no la necesite. Todo ocurre al momento: no hay aprobaciones ni estados
intermedios en las transferencias.

## Problema

Hoy el cliente no distingue entre *saldo* y *disponible*: ve dinero en la cuenta pero un pago con
tarjeta se le rechaza porque hay importes retenidos. Además, para saber qué ha pasado en una cuenta
tiene que pedir un extracto en la oficina.

## Actores

```actor
Cliente particular
  icono: persona
  identifica: DNI
  puede: CU-01, CU-02, CU-03, CU-04, CU-05, CU-06
```

```actor
Cliente empresa
  icono: empresa
  identifica: CIF
  puede: CU-01, CU-02, CU-03, CU-04, CU-05, CU-06
  nota: además usa la API, fuera de este módulo
```

```actor
VISA
  icono: sistema
  externo: sí
  puede: CU-07, CU-08
  nota: no tiene pantallas; sus peticiones llegan a una cola (P-08)
```

```actor
System
  icono: sistema
  nota: es la propia aplicación cuando hace algo sola
```

## Requisitos

| id   | requisito                                                                 | prioridad        |
|------|---------------------------------------------------------------------------|------------------|
| R-01 | El cliente ve todas sus cuentas con IBAN, saldo y disponible.             | imprescindible   |
| R-02 | El cliente abre una cuenta nueva sin aprobación; empieza con 1.000 €.     | imprescindible   |
| R-03 | El cliente consulta los movimientos de una cuenta filtrando por fechas.  | imprescindible   |
| R-04 | El cliente ve el detalle de un movimiento y lo descarga en PDF.           | deseable         |
| R-05 | El cliente ve las retenciones pendientes de una cuenta.                   | imprescindible   |
| R-06 | El cliente ordena una transferencia desde una cuenta.                     | imprescindible   |
| R-07 | Una cuenta nunca queda en negativo.                                        | imprescindible   |
| R-08 | El cliente cierra una cuenta.                                              | imprescindible   |
| R-09 | El cliente exporta los movimientos a Excel.                                | fuera de alcance |

## Entidades

Cada entidad es un modelo con sus operaciones. Lleva lo que **siempre** se cumple en ella (restricciones,
`RES`) y los valores que pone el sistema (campos calculados, `CC`). Debajo, un bloque por operación: las
cuatro básicas (**Crear, Leer, Modificar, Borrar**) y las propias del dominio (Cerrar, Cobrar…). Cada
una dice quién la hace, lo que puede enviar la pantalla, lo que se comprueba antes (validaciones, `VAL`:
si falla una, no cambia nada y se muestra su mensaje) y lo que el sistema hace después (reglas de
negocio, `RN`). Una operación básica que no aparece **no se permite**.

```entidad
Cliente
  descripcion: Persona o empresa que tiene cuentas en el banco. Aquí solo están los campos que usa Cuentas.
  id: entero, calculado
  tipo: enum(PARTICULAR, EMPRESA), requerido
  nombre: texto(100), requerido
  documento: texto(9), requerido — DNI o CIF
  relaciones:
    tiene 0..N Cuenta
  restricciones:
    RES-03 · El documento de un titular no se repite: no hay dos clientes con el mismo documento
      ejemplo: ya existe un cliente con el DNI 12345678Z → no se puede dar de alta otro con ese DNI
  calculados:
    CC-09 · id
      cuando: al crearse
      calculo: número consecutivo
```

```entidad
Cuenta
  descripcion: Donde se guarda el dinero del cliente.
  id: entero, calculado
  iban: texto(24), calculado
  saldo: decimal(2), calculado
  disponible: decimal(2), calculado — no se guarda
  estado: enum(ABIERTA, CERRADA), requerido
  fechaApertura: fecha, calculado
  relaciones:
    pertenece a 1 Cliente
    tiene 0..N Movimiento
    tiene 0..N Retencion
    tiene 0..N Tarjeta
    origina 0..N Transferencia
  restricciones:
    RES-01 · El disponible nunca es negativo: lo garantizan VAL-04 y VAL-09
      requisitos: R-07
    RES-04 · El IBAN de una cuenta no se repite: no hay dos cuentas con el mismo IBAN
  calculados:
    CC-01 · iban
      cuando: al abrir la cuenta
      calculo: ES + 2 dígitos de control + 1234 (código de Banco Mislata) + número de cuenta; 24 caracteres
      ejemplo: ES91 1234 0000 1100 0012 3456
      requisitos: R-02
    CC-02 · saldo
      cuando: al abrir la cuenta y con cada movimiento
      calculo: empieza en 1.000 € y suma el importe de cada movimiento (negativo si sale dinero)
      ejemplo: abre con 1.000 € y paga 150 € con tarjeta → 850 €
      requisitos: R-02
    CC-03 · disponible
      cuando: cada vez que se muestra o se comprueba
      calculo: saldo − suma de las retenciones pendientes
      ejemplo: saldo 1.200 €, retenciones 300 € → disponible 900 €
      requisitos: R-01, R-05
    CC-04 · fechaApertura
      cuando: al abrir la cuenta
      calculo: el día en que se abre
    CC-10 · id
      cuando: al crearse
      calculo: número consecutivo
```

```accion
Cuenta · Crear
  actor: Cliente
  requisitos: R-02

  hace:
    RN-01 · Crea la cuenta al momento, sin que nadie la apruebe
    RN-02 · Crea el movimiento «Regalo de bienvenida» de +1.000 €
      ejemplo: Ana abre su 2ª cuenta → aparece en el listado con 1.000,00 €
```

```accion
Cuenta · Leer
  actor: Cliente
  requisitos: R-01
  alcance: solo sus cuentas, también las cerradas
```

```accion
Cuenta · Borrar
  no: una cuenta no se borra; se cierra (Cerrar) y sigue en el listado
```

```accion
Cuenta · Cerrar
  actor: Cliente
  requisitos: R-08

  valida:
    VAL-01 · La cuenta está abierta
      mensaje: "La cuenta ya está cerrada"
    VAL-02 · El saldo es 0 €
      campo: saldo
      mensaje: "Solo se puede cerrar una cuenta con saldo 0 €"
      ejemplo: saldo 0 €, sin retenciones → se cierra
      ejemplo: saldo 15 € → no se cierra
    VAL-03 · No hay retenciones pendientes
      mensaje: "No se puede cerrar: hay retenciones pendientes de cobro"
  hace:
    RN-03 · Sus tarjetas pasan a CANCELADA
```

```entidad
Movimiento
  descripcion: Cada cambio del saldo. Nunca se modifica ni se borra.
  id: entero, calculado
  fecha: fecha-hora, calculado
  concepto: texto(140), requerido
  importe: decimal(2), requerido — negativo si sale dinero
  saldoResultante: decimal(2), calculado
  comercio: texto(100), opcional — si viene de una tarjeta
  relaciones:
    pertenece a 1 Cuenta
    viene de 0..1 Transferencia
    viene de 0..1 Tarjeta
  restricciones:
    RES-02 · Un movimiento no se modifica ni se borra; los errores se corrigen con otro movimiento
      requisitos: R-03
  calculados:
    CC-05 · fecha
      cuando: al crearse
      calculo: el momento en que se produce
    CC-06 · saldoResultante
      cuando: al crearse
      calculo: saldo de la cuenta después de aplicar el importe
      ejemplo: saldo 1.200 €, movimiento de −150 € → 1.050 €
    CC-11 · id
      cuando: al crearse
      calculo: número consecutivo
```

```accion
Movimiento · Crear
  actor: System
```

```accion
Movimiento · Leer
  actor: Cliente
  requisitos: R-03, R-04
  alcance: solo los de sus cuentas
```

```accion
Movimiento · Modificar
  no: los movimientos no se tocan (RES-02)
```

```accion
Movimiento · Borrar
  no: los movimientos no se tocan (RES-02)
```

```entidad
Retencion
  descripcion: Dinero apartado por un pago con tarjeta que aún no se ha cobrado.
  id: entero, calculado
  idOperacion: texto(40), requerido — lo da VISA
  fecha: fecha-hora, calculado
  importe: decimal(2), requerido, > 0
  comercio: texto(100), requerido
  estado: enum(PENDIENTE, COBRADA), requerido
  relaciones:
    pertenece a 1 Cuenta
    hecha con 1 Tarjeta
  restricciones:
    RES-05 · El idOperacion de una retención no se repite: es el que da VISA y no hay dos retenciones con el mismo
  calculados:
    CC-07 · fecha
      cuando: al crearse
      calculo: el momento en que VISA la pide
    CC-12 · id
      cuando: al crearse
      calculo: número consecutivo
```

```accion
Retencion · Crear
  actor: VISA
  requisitos: R-05, R-07

  valida:
    VAL-04 · El importe no supera el disponible de la cuenta
      campo: importe
      mensaje: SALDO_INSUFICIENTE
      ejemplo: disponible 900 €, retención de 1.000 € → rechazada aunque el saldo sea 1.200 €
```

```accion
Retencion · Leer
  actor: Cliente
  requisitos: R-05
  alcance: solo las pendientes de sus cuentas
```

```accion
Retencion · Cobrar
  actor: VISA
  requisitos: R-05

  valida:
    VAL-05 · Hay una retención pendiente con ese idOperacion
      campo: idOperacion
      mensaje: OPERACION_DESCONOCIDA
  hace:
    RN-04 · Crea el movimiento con el importe (en negativo) y el comercio de la retención, y baja el saldo
    RN-05 · La retención pasa a Cobrada y deja de restar del disponible
```

```entidad
Transferencia
  descripcion: Orden de mover dinero a otra cuenta. Se ejecuta al momento o se rechaza.
  id: entero, calculado
  fecha: fecha-hora, calculado
  ibanDestino: texto(24), requerido
  nombreDestino: texto(100), requerido
  importe: decimal(2), requerido
  concepto: texto(140), opcional
  relaciones:
    sale de 1 Cuenta
    genera 1..2 Movimiento
  calculados:
    CC-08 · fecha
      cuando: al enviarse
      calculo: el momento en que el cliente pulsa Enviar
    CC-13 · id
      cuando: al crearse
      calculo: número consecutivo
```

```accion
Transferencia · Crear
  actor: Cliente
  requisitos: R-06, R-07

  valida:
    VAL-06 · El IBAN destino tiene 24 caracteres, empieza por ES y los dígitos 5 a 8 son un código de banco
      campo: ibanDestino
      mensaje: "El IBAN debe tener 24 caracteres"
      ejemplo: ES91 1234 0000 1100 0012 3456 → válido
      ejemplo: ES91 1234 0000 → rechazado
    VAL-07 · El nombre del destinatario está escrito
      campo: nombreDestino
      mensaje: "Escribe el nombre del destinatario"
    VAL-08 · El importe es mayor que 0
      campo: importe
      mensaje: "El importe debe ser mayor que 0"
    VAL-09 · El importe no supera el disponible de la cuenta (no el saldo)
      campo: importe
      mensaje: "Solo tienes {disponible} disponibles"
      ejemplo: disponible 900 €, transferencia de 1.000 € → rechazada aunque el saldo sea 1.200 €: "Solo tienes 900,00 € disponibles"
    VAL-10 · La cuenta de origen está abierta
      mensaje: "No se puede transferir desde una cuenta cerrada"
  hace:
    RN-06 · Se ejecuta al momento: baja el saldo y crea el movimiento con el importe en negativo; no hay estado «pendiente»
      ejemplo: saldo 1.200 €, transferencia de 150 € → saldo 1.050 € y movimiento de −150 €
    RN-07 · Si el banco destino no es Banco Mislata, se da por recibida (simulado)
```

```accion
Transferencia · Leer
  actor: Cliente
  requisitos: R-06
  alcance: solo las que salen de sus cuentas
```

```entidad
Tarjeta
  descripcion: Tarjeta asociada a una cuenta.
  id: entero, calculado
  numero: texto(16), requerido
  estado: enum(ACTIVA, BLOQUEADA, CANCELADA), requerido
  relaciones:
    asociada a 1 Cuenta
  restricciones:
    RES-06 · El número de la tarjeta son 16 dígitos
      campo: numero
      mensaje: "El número de la tarjeta debe tener 16 dígitos"
      ejemplo: 4000123412341234 → válido
      ejemplo: 4000 1234 → rechazado
  calculados:
    CC-14 · id
      cuando: al crearse
      calculo: número consecutivo
```

```accion
Tarjeta · Leer
  actor: Cliente
  requisitos: R-01
  alcance: solo las de sus cuentas
```

Diagramas de datos: las entidades se reparten en varios diagramas para que se lean mejor (además
del diagrama completo, que siempre está).

```diagrama
Cuentas y transferencias
  Cliente, Cuenta, Transferencia, Movimiento
```

```diagrama
Tarjetas y retenciones
  Cliente, Cuenta, Tarjeta, Movimiento, Retencion
```

## Estados

```estados
Cuenta
  [*] -> Abierta : crear cuenta (CU-02)
  Abierta -> Abierta : transferencia / movimiento
  Abierta -> Cerrada : cerrar cuenta (CU-05) [saldo = 0 y sin retenciones]
  Cerrada -> [*]
```

```estados
Retencion
  [*] -> Pendiente : VISA pide retención
  Pendiente -> Cobrada : llega el cargo con el mismo idOperacion
  Cobrada -> [*] : se convierte en Movimiento
```

## Casos de uso

```caso-uso
CU-01 · Consultar mis cuentas
  actor: Cliente
  requisitos: R-01
  pantallas: P-01, P-02
  pasos:
    1. El cliente entra en "Cuentas" -> P-01
    2. Ve sus cuentas con IBAN, saldo y disponible (CC-03) [Cuenta.Leer]
    3. Pulsa una cuenta -> P-02
    4. Ve las pestañas Movimientos, Retenciones, Transferencias y Tarjetas
```

```escenario
ESC-01 · Ve sus cuentas con saldo y disponible
  caso: CU-01
  tipo: feliz
  prueba: CC-03
  partida: Ana tiene la cuenta ES91 1234 0000 1100 0012 3456 con saldo 1.200 € y una retención pendiente de 300 €
  pasos:
    1. Ana entra en «Cuentas» -> P-01
    2. Pulsa la cuenta ES91 … 3456 -> P-02
  espera:
    - En «Mis cuentas» la cuenta sale con saldo 1.200,00 € y disponible 900,00 €
    - En el detalle se ven las pestañas Movimientos, Retenciones, Transferencias y Tarjetas
```

```escenario
ESC-02 · Cliente sin cuentas
  caso: CU-01
  tipo: pantalla
  prueba: RUI-01
  partida: Luis es cliente y no tiene ninguna cuenta
  pasos:
    1. Luis entra en «Cuentas» -> P-01
  espera:
    - En lugar de la lista ve «Aún no tienes cuentas» y el botón Abrir cuenta
```

```escenario
ESC-03 · Una cuenta cerrada sale en gris al final
  caso: CU-01
  tipo: pantalla
  prueba: RUI-02
  partida: Ana tiene abierta ES91 … 3456 y cerrada ES12 … 7781
  pasos:
    1. Ana entra en «Cuentas» -> P-01
  espera:
    - ES12 … 7781 sale en gris, después de ES91 … 3456
```

```caso-uso
CU-02 · Abrir una cuenta
  actor: Cliente
  requisitos: R-02
  pantallas: P-01, P-03, P-02
  pasos:
    1. En "Mis cuentas" pulsa Abrir cuenta -> P-03
    2. Lee que la cuenta empieza con 1.000 € y pulsa Confirmar [Cuenta.Crear]
    3. Ve la cuenta nueva, con su IBAN y 1.000,00 € -> P-02
  alternativas:
    2b. Pulsa Cancelar -> P-01
```

```escenario
ESC-04 · Abre una cuenta y recibe 1.000 €
  caso: CU-02
  tipo: feliz
  prueba: RN-01, RN-02, CC-01, CC-02, CC-04
  partida: Ana tiene una cuenta, ES91 … 3456
  pasos:
    1. Ana entra en «Cuentas» -> P-01
    2. Pulsa Abrir cuenta -> P-03
    3. Pulsa Confirmar [Cuenta.Crear]
  espera:
    - Ve el detalle de la cuenta nueva, con un IBAN de 24 caracteres que empieza por ES y lleva 1234 en las posiciones 5 a 8 -> P-02
    - Saldo y disponible: 1.000,00 €
    - En Movimientos hay uno solo: «Regalo de bienvenida», +1.000,00 €, con fecha de hoy
    - En «Mis cuentas» ahora salen dos cuentas
```

```escenario
ESC-05 · Se arrepiente y cancela
  caso: CU-02
  tipo: alternativa
  partida: Ana tiene una cuenta, ES91 … 3456
  pasos:
    1. Ana entra en «Cuentas» -> P-01
    2. Pulsa Abrir cuenta -> P-03
    3. Pulsa Cancelar -> P-01
  espera:
    - Vuelve a «Mis cuentas» y sigue teniendo una sola cuenta
```

```caso-uso
CU-03 · Consultar movimientos
  actor: Cliente
  requisitos: R-03, R-04
  pantallas: P-02, P-06
  pasos:
    1. En el detalle de cuenta, pestaña Movimientos -> P-02
    2. Elige fechas Desde y Hasta y pulsa Buscar [Movimiento.Leer]
    3. Pulsa un movimiento -> P-06
    4. Pulsa Descargar PDF
```

```escenario
ESC-06 · Busca movimientos por fechas y descarga uno
  caso: CU-03
  tipo: feliz
  prueba: CC-06
  partida: En ES91 … 3456 hay un movimiento «Alquiler diciembre» de −150,00 € el 03/12/2026, que dejó el saldo en 1.200,00 €, y otro del 15/10/2026
  pasos:
    1. Ana abre ES91 … 3456, pestaña Movimientos -> P-02
    2. Escribe Desde «01/12/2026» y Hasta «31/12/2026» y pulsa Buscar [Movimiento.Leer]
    3. Pulsa «Alquiler diciembre» -> P-06
    4. Pulsa Descargar PDF
  espera:
    - La tabla muestra solo «Alquiler diciembre», no el de octubre
    - El detalle muestra fecha 03/12/2026, importe −150,00 € y saldo resultante 1.200,00 €
    - Se descarga un PDF con esos mismos datos
```

```escenario
ESC-07 · Fecha Desde posterior a Hasta
  caso: CU-03
  tipo: pantalla
  prueba: RUI-03
  partida: Ana tiene la cuenta ES91 … 3456
  pasos:
    1. Ana abre ES91 … 3456, pestaña Movimientos -> P-02
    2. Escribe Desde «31/12/2026» y Hasta «01/12/2026» y pulsa Buscar
  espera:
    - Ve «La fecha Desde no puede ser posterior a Hasta» y la tabla no cambia
```

```escenario
ESC-08 · No hay movimientos entre esas fechas
  caso: CU-03
  tipo: pantalla
  prueba: RUI-04
  partida: ES91 … 3456 no tiene movimientos en noviembre de 2026
  pasos:
    1. Ana abre ES91 … 3456, pestaña Movimientos -> P-02
    2. Escribe Desde «01/11/2026» y Hasta «30/11/2026» y pulsa Buscar [Movimiento.Leer]
  espera:
    - La tabla muestra «No hay movimientos entre esas fechas»
```

```escenario
ESC-09 · Un movimiento no se puede modificar ni borrar
  caso: CU-03
  tipo: pantalla
  prueba: RES-02
  partida: En ES91 … 3456 hay un movimiento «Alquiler diciembre» de −150,00 €
  pasos:
    1. Ana abre ES91 … 3456, pestaña Movimientos -> P-02
    2. Pulsa «Alquiler diciembre» -> P-06
  espera:
    - El detalle no tiene ningún botón para modificar ni borrar el movimiento; solo Descargar PDF
```

```caso-uso
CU-04 · Hacer una transferencia
  actor: Cliente
  requisitos: R-06, R-07
  pantallas: P-02, P-04, P-05
  pasos:
    1. En el detalle de cuenta pulsa Transferir -> P-04
    2. Escribe IBAN destino, nombre, importe y concepto
    3. Pulsa Enviar [Transferencia.Crear]
    4. La transferencia se ejecuta al momento -> P-05
    5. Pulsa Volver a la cuenta y ve el movimiento nuevo -> P-02
```

```escenario
ESC-10 · Transferencia correcta
  caso: CU-04
  tipo: feliz
  prueba: RN-06, CC-06, CC-08
  partida: ES91 … 3456 tiene saldo 1.200 € y ninguna retención
  pasos:
    1. Ana abre ES91 … 3456 y pulsa Transferir -> P-04
    2. Escribe IBAN «ES76 1234 0000 4400 0011 2233», nombre «Luis Pérez», importe «150» y concepto «Cena»
    3. Pulsa Enviar [Transferencia.Crear]
    4. Pulsa Volver a la cuenta -> P-02
  espera:
    - Ve «✓ Transferencia enviada» y «Has enviado 150,00 € a Luis Pérez.» -> P-05
    - De vuelta en la cuenta, el saldo es 1.050,00 €
    - En Movimientos hay uno nuevo «Cena» de −150,00 € con saldo resultante 1.050,00 €
    - En Transferencias sale la de Luis Pérez con fecha de hoy
```

```escenario
ESC-11 · Transferencia por más del disponible, pero menos que el saldo
  caso: CU-04
  tipo: error
  prueba: VAL-09, RUI-06
  partida: ES91 … 3456 tiene saldo 1.200 € y una retención pendiente de 300 € (disponible 900 €)
  pasos:
    1. Ana abre ES91 … 3456 y pulsa Transferir -> P-04
    2. Escribe IBAN «ES76 1234 0000 4400 0011 2233», nombre «Luis Pérez» e importe «1.000»
    3. Pulsa Enviar [Transferencia.Crear]
  espera:
    - Sigue en «Nueva transferencia» con lo escrito, y junto al importe ve «Solo tienes 900,00 € disponibles»
    - El saldo sigue en 1.200,00 € y no hay ningún movimiento nuevo
```

```escenario
ESC-12 · IBAN incompleto
  caso: CU-04
  tipo: error
  prueba: VAL-06, RUI-06
  partida: ES91 … 3456 tiene saldo 1.200 €
  pasos:
    1. Ana abre ES91 … 3456 y pulsa Transferir -> P-04
    2. Escribe IBAN «ES91 1234 0000», nombre «Luis Pérez» e importe «50»
    3. Pulsa Enviar [Transferencia.Crear]
  espera:
    - Junto al IBAN ve «El IBAN debe tener 24 caracteres» y no se envía nada
```

```escenario
ESC-13 · Sin nombre del destinatario
  caso: CU-04
  tipo: error
  prueba: VAL-07
  partida: ES91 … 3456 tiene saldo 1.200 €
  pasos:
    1. Ana abre ES91 … 3456 y pulsa Transferir -> P-04
    2. Escribe IBAN «ES76 1234 0000 4400 0011 2233» e importe «50» y deja el nombre vacío
    3. Pulsa Enviar [Transferencia.Crear]
  espera:
    - Junto al nombre ve «Escribe el nombre del destinatario» y no se envía nada
```

```escenario
ESC-14 · Importe cero
  caso: CU-04
  tipo: error
  prueba: VAL-08
  partida: ES91 … 3456 tiene saldo 1.200 €
  pasos:
    1. Ana abre ES91 … 3456 y pulsa Transferir -> P-04
    2. Escribe IBAN «ES76 1234 0000 4400 0011 2233», nombre «Luis Pérez» e importe «0»
    3. Pulsa Enviar [Transferencia.Crear]
  espera:
    - Junto al importe ve «El importe debe ser mayor que 0» y no se envía nada
```

```escenario
ESC-15 · Transferencia a otro banco
  caso: CU-04
  tipo: feliz
  prueba: RN-07
  partida: ES91 … 3456 tiene saldo 1.200 € y ninguna retención
  pasos:
    1. Ana abre ES91 … 3456 y pulsa Transferir -> P-04
    2. Escribe IBAN «ES21 0049 0001 5000 1234 5678» (otro banco), nombre «Marta Gil» e importe «100»
    3. Pulsa Enviar [Transferencia.Crear]
  espera:
    - Ve «Has enviado 100,00 € a Marta Gil.» -> P-05
    - El saldo de ES91 … 3456 baja a 1.100,00 €
```

```escenario
ESC-16 · Desde una cuenta cerrada no se puede transferir
  caso: CU-04
  tipo: pantalla
  prueba: RUI-05, VAL-10
  partida: Ana tiene cerrada la cuenta ES12 … 7781
  pasos:
    1. Ana abre ES12 … 7781 -> P-02
  espera:
    - No aparecen los botones Transferir ni Cerrar cuenta
```

```caso-uso
CU-05 · Cerrar una cuenta
  actor: Cliente
  requisitos: R-08
  pantallas: P-02, P-07, P-01
  pasos:
    1. En el detalle de cuenta pulsa Cerrar cuenta -> P-07
    2. Ve que se cancelarán sus tarjetas y pulsa Cerrar definitivamente [Cuenta.Cerrar]
    3. Vuelve al listado; la cuenta aparece como cerrada -> P-01
```

```escenario
ESC-17 · Cierra una cuenta con saldo 0
  caso: CU-05
  tipo: feliz
  prueba: VAL-01, VAL-02, VAL-03, RN-03
  partida: Ana tiene la cuenta ES55 1234 0000 3300 0045 6612 abierta, con saldo 0 €, sin retenciones y con 2 tarjetas activas
  pasos:
    1. Ana abre ES55 … 6612 y pulsa Cerrar cuenta -> P-07
    2. Pulsa Cerrar definitivamente [Cuenta.Cerrar]
  espera:
    - Vuelve a «Mis cuentas» y ES55 … 6612 sale en gris, al final -> P-01
    - En su pestaña Tarjetas, las 2 tarjetas están CANCELADA
```

```escenario
ESC-18 · No se cierra con saldo
  caso: CU-05
  tipo: error
  prueba: VAL-02, RUI-07
  partida: Ana tiene la cuenta ES12 … 7781 abierta, con saldo 15,30 € y sin retenciones
  pasos:
    1. Ana abre ES12 … 7781 y pulsa Cerrar cuenta -> P-07
  espera:
    - Ve «Solo se puede cerrar una cuenta con saldo 0 €» y Cerrar definitivamente no se puede pulsar
    - La cuenta sigue abierta
```

```escenario
ESC-19 · No se cierra con una retención pendiente
  caso: CU-05
  tipo: error
  prueba: VAL-03, RUI-07
  partida: ES55 … 6612 tiene saldo 0 € y una retención pendiente de 0,50 €
  pasos:
    1. Ana abre ES55 … 6612 y pulsa Cerrar cuenta -> P-07
  espera:
    - Ve «No se puede cerrar: hay retenciones pendientes de cobro» y Cerrar definitivamente no se puede pulsar
```

```caso-uso
CU-06 · Ver retenciones
  actor: Cliente
  requisitos: R-05
  pantallas: P-02
  pasos:
    1. En el detalle de cuenta, pestaña Retenciones -> P-02
    2. Ve cada retención con fecha, comercio e importe [Retencion.Leer]
```

```escenario
ESC-20 · Solo ve las retenciones pendientes
  caso: CU-06
  tipo: feliz
  prueba: CC-03
  partida: ES91 … 3456 tiene saldo 1.200 €, una retención pendiente de 300 € en «Mercadona» y otra ya cobrada de 20 € en «Renfe»
  pasos:
    1. Ana abre ES91 … 3456, pestaña Retenciones -> P-02
  espera:
    - Sale solo la de Mercadona, con su fecha y 300,00 €
    - El disponible es 900,00 €
```

```caso-uso
CU-07 · Retener un pago con tarjeta
  actor: VISA
  requisitos: R-05, R-07
  pantallas: P-08
  pasos:
    1. Llega a la cola una petición de retención y se lanza la acción [Retencion.Crear] -> P-08
```

```escenario
ESC-21 · VISA retiene un pago
  caso: CU-07
  tipo: feliz
  prueba: CC-03, CC-07
  partida: ES91 … 3456 tiene saldo 1.200 €, ninguna retención y la tarjeta 4111 … 1111 activa
  pasos:
    1. Llega la petición «Retener 45,00 € · Mercadona», operación OP-8812, de la tarjeta 4111 … 1111 [Retencion.Crear] -> P-08
  espera:
    - Ana ve en Retenciones una de 45,00 € en Mercadona
    - El saldo sigue en 1.200,00 € y el disponible baja a 1.155,00 €
```

```escenario
ESC-22 · VISA pide retener más del disponible
  caso: CU-07
  tipo: error
  prueba: VAL-04
  partida: ES91 … 3456 tiene saldo 1.200 € y una retención pendiente de 300 € (disponible 900 €)
  pasos:
    1. Llega la petición «Retener 1.000,00 € · El Corte Inglés», operación OP-9001 [Retencion.Crear] -> P-08
  espera:
    - VISA recibe SALDO_INSUFICIENTE
    - No se crea ninguna retención y el disponible sigue en 900,00 €
```

```caso-uso
CU-08 · Cobrar una retención
  actor: VISA
  requisitos: R-05
  pantallas: P-08
  pasos:
    1. Llega a la cola una petición de cobro y se lanza la acción [Retencion.Cobrar] -> P-08
```

```escenario
ESC-23 · VISA cobra una retención
  caso: CU-08
  tipo: feliz
  prueba: RN-04, RN-05, CC-06
  partida: ES91 … 3456 tiene saldo 1.200 € y la retención OP-8812 de 45 € en Mercadona pendiente
  pasos:
    1. Llega la petición «Cobrar OP-8812» [Retencion.Cobrar] -> P-08
  espera:
    - En Movimientos aparece «Mercadona» de −45,00 € con saldo resultante 1.155,00 €
    - La retención ya no sale en Retenciones
    - Saldo y disponible: 1.155,00 €
```

```escenario
ESC-24 · VISA cobra una operación que no existe
  caso: CU-08
  tipo: error
  prueba: VAL-05
  partida: No hay ninguna retención pendiente con la operación OP-0000
  pasos:
    1. Llega la petición «Cobrar OP-0000» [Retencion.Cobrar] -> P-08
  espera:
    - VISA recibe OPERACION_DESCONOCIDA
    - No cambia ningún saldo ni se crea ningún movimiento
```

## Breadboards

```breadboard
P-01 Mis cuentas
  - [Abrir cuenta] -> P-03 Abrir cuenta
  - [Abrir una cuenta de la lista] -> P-02 Detalle de cuenta

P-03 Abrir cuenta
  - [Confirmar] -> P-02 Detalle de cuenta
  - [Cancelar] -> P-01 Mis cuentas

P-02 Detalle de cuenta
  - [Pestañas] Movimientos · Retenciones · Transferencias · Tarjetas
  - [Desde / Hasta] campo
  - [Buscar]
  - [Abrir movimiento] -> P-06 Detalle de movimiento
  - [Transferir] -> P-04 Nueva transferencia
  - [Cerrar cuenta] -> P-07 Cerrar cuenta
  - [Volver] -> P-01 Mis cuentas

P-04 Nueva transferencia
  - [IBAN destino] campo
  - [Nombre] campo
  - [Importe] campo
  - [Concepto] campo
  - [Enviar] -> P-05 Transferencia hecha
  - [Cancelar] -> P-02 Detalle de cuenta

P-05 Transferencia hecha
  - [Volver a la cuenta] -> P-02 Detalle de cuenta

P-06 Detalle de movimiento
  - [Descargar PDF]
  - [Volver] -> P-02 Detalle de cuenta

P-07 Cerrar cuenta
  - [Cerrar definitivamente] -> P-01 Mis cuentas
  - [Cancelar] -> P-02 Detalle de cuenta

P-08 Cola de peticiones de VISA
  - [Atender la siguiente petición]
```

Diagramas de pantallas: la navegación se reparte en varios diagramas (además del completo).

```diagrama
Cuentas
  P-01 Mis cuentas, P-03 Abrir cuenta, P-07 Cerrar cuenta, P-02 Detalle de cuenta, P-06 Detalle de movimiento
```

```diagrama
Transferencias
  P-02 Detalle de cuenta, P-04 Nueva transferencia, P-05 Transferencia hecha
```

```diagrama
VISA
  P-08 Cola de peticiones de VISA
```

## Pantallas

```wireframe
P-01 Mis cuentas
datos: Cuenta
accion: Cuenta.Leer · al cargar
fila: [titulo "Mis cuentas"] [boton "Abrir cuenta" -> P-03]
fila: [tarjeta "ES91 1234 … 3456" "Saldo 1.200,00 €" "Disponible 900,00 €" -> P-02]
fila: [tarjeta "ES12 1234 … 7781" "Saldo 15,30 €" "Disponible 15,30 €" -> P-02]
fila: [nota "Disponible = saldo − retenciones (CC-03)"]
ui: RUI-01 · Si el cliente no tiene cuentas, en lugar de la lista se ve «Aún no tienes cuentas» y el botón Abrir cuenta
ui: RUI-02 · Las cuentas cerradas se ven en gris, al final de la lista (S-02)
```

```wireframe
P-02 Detalle de cuenta
datos: Cuenta, Movimiento, Retencion, Transferencia, Tarjeta
accion: Cuenta.Leer · al cargar
fila: [enlace "← Mis cuentas" -> P-01] [titulo "ES91 1234 0000 1100 0012 3456"]
fila: [dato "Saldo" "1.200,00 €"] [dato "Disponible" "900,00 €"] [boton "Transferir" -> P-04] [boton "Cerrar cuenta" -> P-07]
fila: [pestanas "Movimientos" "Retenciones" "Transferencias" "Tarjetas"]
pestana: Movimientos
fila: [campo "Desde"] [campo "Hasta"] [boton "Buscar" lanza=Movimiento.Leer]
fila: [tabla "Fecha" "Concepto" "Importe" "Saldo" alto=5 -> P-06]
pestana: Retenciones
accion: Retencion.Leer · al abrir la pestaña Retenciones
fila: [nota "Solo las pendientes: restan del disponible hasta que VISA las cobra (CC-03)"]
fila: [tabla "Fecha" "Comercio" "Importe" alto=4]
pestana: Transferencias
accion: Transferencia.Leer · al abrir la pestaña Transferencias
fila: [tabla "Fecha" "Destinatario" "IBAN destino" "Importe" "Concepto" alto=4]
pestana: Tarjetas
accion: Tarjeta.Leer · al abrir la pestaña Tarjetas
fila: [tabla "Número" "Estado" alto=3]
ui: RUI-03 · Si Desde es posterior a Hasta, se avisa «La fecha Desde no puede ser posterior a Hasta» y no se busca
ui: RUI-04 · Si no hay movimientos entre esas fechas, la tabla muestra «No hay movimientos entre esas fechas»
ui: RUI-05 · En una cuenta cerrada no aparecen Transferir ni Cerrar cuenta (refleja VAL-10 y VAL-01)
```

```wireframe
P-03 Abrir cuenta
datos: Cuenta, Movimiento
dialogo: Abrir una cuenta nueva
fila: [texto "La cuenta se abre al momento con 1.000,00 € de regalo."]
fila: [boton "Cancelar" -> P-01] [boton "Confirmar" lanza=Cuenta.Crear -> P-02]
```

```wireframe
P-04 Nueva transferencia
datos: Cuenta, Transferencia
fila: [enlace "← Volver" -> P-02] [titulo "Nueva transferencia"]
fila: [nota "Desde ES91 1234 … 3456 · Disponible 900,00 €"]
fila: [campo "IBAN destino"]
fila: [campo "Nombre del destinatario"] | [campo "Importe"]
fila: [area "Concepto"]
fila: [boton "Cancelar" -> P-02] [boton "Enviar" lanza=Transferencia.Crear -> P-05]
ui: RUI-06 · Si Enviar falla, el mensaje de la validación sale junto al campo que la provoca (IBAN o importe) y lo escrito se conserva
```

```wireframe
P-05 Transferencia hecha
datos: Transferencia
fila: [titulo "✓ Transferencia enviada"]
fila: [texto "Has enviado 150,00 € a Luis Pérez."]
fila: [boton "Volver a la cuenta" -> P-02]
```

```wireframe
P-06 Detalle de movimiento
datos: Movimiento
accion: Movimiento.Leer · al cargar
fila: [enlace "← Movimientos" -> P-02] [titulo "Movimiento"]
fila: [dato "Fecha" "03/12/2026 10:14"] [dato "Importe" "−150,00 €"]
fila: [dato "Concepto" "Alquiler diciembre"] [dato "Saldo resultante" "1.200,00 €"]
fila: [boton "Descargar PDF"]
```

```wireframe
P-07 Cerrar cuenta
datos: Cuenta, Tarjeta
dialogo: ¿Cerrar la cuenta ES12 … 7781?
fila: [texto "Sus 2 tarjetas pasarán a CANCELADA. Esto no se puede deshacer."]
fila: [nota "Saldo actual 15,30 €: solo se puede cerrar una cuenta con saldo 0 € (VAL-02)"]
fila: [boton "Cancelar" -> P-02] [boton "Cerrar definitivamente" lanza=Cuenta.Cerrar -> P-01]
ui: RUI-07 · Si el saldo no es 0 € o hay retenciones pendientes, se explica el motivo y Cerrar definitivamente no se puede pulsar (refleja VAL-02 y VAL-03)
```

```wireframe
P-08 Cola de peticiones de VISA
sistema: VISA
datos: Retencion
fila: [cola "Retener 45,00 € · Mercadona" "Cobrar OP-8812" "Retener 12,50 € · Renfe" "Cobrar OP-8790"]
accion: Retencion.Crear · al llegar una petición «Retener»
accion: Retencion.Cobrar · al llegar una petición «Cobrar»
```

## Supuestos

- S-01 · Al cerrar una cuenta sus tarjetas se cancelan automáticamente (RN-03; el enunciado no lo dice).
- S-02 · Una cuenta cerrada sigue apareciendo en el listado, en gris, para consultar su historial.
- S-03 · El PDF de un movimiento solo lleva los datos del movimiento, sin logotipo.
- S-04 · He añadido validaciones evidentes que el enunciado no decía (VAL-01, VAL-03, VAL-05, VAL-07, VAL-08, VAL-10) y he redactado sus mensajes, igual que los de RUI-03 y RUI-05.
- S-05 · VISA no tiene pantallas: P-08 no es una pantalla sino el dibujo de la cola por la que llegan sus peticiones, para que sus casos de uso se lean igual que los del cliente.

## Preguntas abiertas

- Q-01 · ¿Hay un número máximo de cuentas por cliente?
- Q-02 · ¿Una cuenta cerrada se puede volver a abrir?
- Q-03 · ¿Las transferencias entre cuentas del mismo cliente se muestran de forma especial?
