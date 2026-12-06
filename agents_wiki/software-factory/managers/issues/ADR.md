---
description: Por qué el tablero, las tarjetas y los comentarios del issue se escriben como se hace y qué se descartó.
---

# Decisiones de issues

Cada decisión lleva un número `ADR-NN` correlativo que no se reutiliza.

## ADR-01 · Una tarjeta sin columna se pone en Backlog con `SetColumn`, no solo con su issue status

**Contexto:** un issue sin tarjeta, o con la tarjeta sin columna, está en
Backlog. Una tarjeta se queda sin columna si la persona la saca a «No Status» o si el Engine falla
entre el `AddCard` y el `SetColumn` de un issue nuevo.
**Decisión:** `SyncBoard` ([`board.go`](/software-factory/engine/internal/managers/issues/board.go)) trata
una tarjeta sin columna como un issue sin tarjeta, salvo el `AddCard`: `SetColumn(Backlog)` y
después el issue status Backlog. Si `SetColumn` falla, se apunta y se sigue; la vuelta siguiente lo
repite.
**Alternativas descartadas:** ponerle solo el issue status Backlog: deja para siempre sin columna la tarjeta de un `SetColumn` que ha fallado tras
el `AddCard`.
**Consecuencias:** `Cards` puede ir unos segundos por detrás de lo escrito (ver
[github.md](../../integraciones/github/github.md#retraso-de-las-lecturas-después-de-escribir)), así que una tarjeta que la
persona acaba de sacar de «No Status» puede volver a Backlog. En la vuelta en que se ve, `pick` la
salta, porque lee las mismas tarjetas.

## ADR-02 · `statusFor` da «In progress» a toda columna que no es de la fábrica

**Contexto:** `statusFor` da el issue status de una columna. Las fases son las del Brain, así que
para distinguir una fase de una columna desconocida (una fase que ya no está en el Brain) tendría
que saber cuáles son.
**Decisión:** `statusFor` ([`board.go`](/software-factory/engine/internal/managers/issues/board.go)) solo
recibe columnas de `columns`: su `default` da «In progress» para Respondido y para cualquier otra
columna, que toma por una fase, y Hecho da `("", false)`. Una columna sin nombre no le llega,
porque `SyncBoard` la pone antes en Backlog (ADR-01), y una desconocida tampoco, porque `pick` no
coge ese issue.
**Alternativas descartadas:** devolver `("", false)` para una columna desconocida: necesitaría
`isPhase` como parámetro, y quien la llama ya ha descartado esas columnas: complicaría la firma
solo para un caso que no llega.
**Consecuencias:** quien llame a `statusFor` con una columna leída del tablero la filtra antes con
`isPhase` o con `pick`; si no, una columna desconocida recibe «In progress» sin aviso.

## ADR-03 · `CloseCut` salta el issue en Hecho que GitHub no deja comprobar o cerrar, y lo apunta como WARN en el log

**Contexto:** antes de elegir, cada vuelta cierra los issues abiertos en Hecho cuyo cierre se cortó.
Un error de GitHub que repetir no arregla (un 404 al leer sus
comentarios, un 422 al cerrarlo) antes de elegir no tiene issue al que culpar y se espera como
infraestructura: un solo issue así paraba todas las vueltas, una tras otra.
**Decisión:** `CloseCut` ([`close.go`](/software-factory/engine/internal/managers/issues/close.go))
apunta ese `*infra.Failure` como WARN en `engine.log`, con el issue, la operación y el error, salta el
issue y sigue con los demás hasta `pick`. Sin comentario en el issue y sin línea de telemetría. Un
fallo de infraestructura, `infra.ErrWouldWait` y la parada siguen subiendo como siempre.
**Alternativas descartadas:** parar la vuelta: un issue roto deja la fábrica
entera sin trabajar. Avisar con un comentario en el issue: es justo lo que GitHub está
rechazando. Una línea en su telemetría: la telemetría es por vuelta con el issue elegido, y este
no se elige.
**Consecuencias:** la persona solo lo ve en el log, y el WARN sale en cada vuelta hasta que cierra
el issue o le cambia la tarjeta a mano.

## ADR-04 · Si `SetColumn` falla, `Move` devuelve la tarjeta vacía y el intento siguiente la pide a `AddCard`

**Contexto:** la vuelta mueve la tarjeta con el item que leyó al elegir el issue. Si la persona
borra el proyecto durante la vuelta, `boardOp` rehace el tablero con `EnsureBoard`, que crea uno
nuevo sin tarjetas: el item leído es del proyecto viejo, `SetColumn` vuelve a
dar `*github.BoardGoneError` y mover a una fase esperaría para siempre. Lo que lee `EnsureBoard` con
retraso no es el problema: no puede borrar una columna a la que ha movido el Engine (ADR-14 de `integraciones/github/ADR.md`).
**Decisión:** `Move` ([`board.go`](/software-factory/engine/internal/managers/issues/board.go))
devuelve la tarjeta vacía (la vuelta la guarda en `t.item`) cada vez que `SetColumn` falla, y el
intento siguiente, ya con el tablero que da `boardOp`, pide la tarjeta a `AddCard`, que no la
duplica si ya está. Todo movimiento de la tarjeta del issue en la vuelta pasa por `Move`.
**Alternativas descartadas:** llamar siempre a `AddCard` antes de `SetColumn`: una mutación más en
cada movimiento para un caso raro. Comparar el id del proyecto del tablero con el de cuando se leyó
el item: no ve un tablero rehecho entre `Cards` y `SyncBoard`, y en ese caso esperaría para siempre.
**Consecuencias:** un `SetColumn` que falla por otra cosa cuesta un `AddCard` de más al repetir.
Riesgo conocido, sin medir: si en una misma vuelta hay dos `EnsureBoard` por `BoardGone` con pocos
segundos entre ellos y la segunda lectura no ve aún la opción de `Status` que creó la primera, la
crearía otra vez con otro id y la tarjeta recién movida se quedaría sin columna. Hacen falta dos
borrados seguidos y no está medido que las opciones de un campo tarden en verse.

## ADR-05 · `Publish` solo busca el duplicado al repetir: un comentario de la fábrica con el mismo texto normalizado, creado desde el principio de la operación menos 10 s

**Contexto:** todo comentario va dentro de `infra` y se repite hasta que sale. Si GitHub lo crea y la respuesta se pierde, repetir lo duplicaría. GitHub da la fecha
de un comentario en segundos y con su reloj, que no es el de la máquina; un comentario puede repetir
a propósito el texto de uno anterior (el mismo `### Fase` en dos vueltas).
**Decisión** ([`publish.go`](/software-factory/engine/internal/managers/issues/publish.go)):
- El primer intento publica sin mirar. Antes de cada repetición, `published` busca un comentario
  de la fábrica (`comment.IsFactory`) con el mismo texto creado desde el principio de la operación
  adelantado `ClockSkew` (10 s).
- Los textos se comparan normalizados: `\r\n` como `\n` y sin espacios ni saltos al final, por si
  GitHub los guarda así.
- `ClockSkew` es menor que `readDelay` de `factory` (ADR-01 de `factory/bucle/ADR.md`): un comentario igual de una vuelta anterior queda
  siempre fuera.

**Alternativas descartadas:** comparar con la fecha truncada a segundos y sin margen: duplica si el
reloj de la máquina va por delante del de GitHub. Mirar si el último comentario de la fábrica es
igual: se tragaría un comentario repetido a propósito. Leer los comentarios antes del primer
intento y buscar después uno nuevo: una lectura más por cada comentario, para un caso raro. Comparar
el texto exacto: si GitHub cambia los finales de línea o recorta el final, no reconocería el suyo y
lo duplicaría.
**Consecuencias:** el retraso de las lecturas no molesta, porque `infra` espera al menos 1 min antes
de repetir. Puede duplicar si el reloj de la máquina va más de unos 10 s por delante del de GitHub.
No está comprobado contra GitHub qué hace con los finales de línea y los blancos del final: la
normalización cubre lo que se supone, no lo medido. Si se sube `ClockSkew` o se baja `readDelay`,
`ClockSkew` tiene que seguir siendo menor.
