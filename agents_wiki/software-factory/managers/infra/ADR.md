---
description: Por qué los reintentos y el backoff de infraestructura son como son y qué se descartó.
---

# Decisiones de infra

Cada decisión lleva un número `ADR-NN` correlativo que no se reutiliza.

## ADR-01 · `infra` lleva su propio backoff en cada llamada, separado del de `Run`

**Contexto:** hay dos esperas con la misma serie 1, 2, 5, 10 min: la de
`infra` entre intentos de una operación, y la de `Run` entre vueltas que acaban con error
(`infra.ErrQuota` o un error antes de elegir). `factory` tiene un campo `backoff`.
**Decisión:** cada llamada a `Retrier.Do` empieza su backoff en 1 min
([`retrier.go`](/software-factory/engine/internal/managers/infra/retrier.go), el campo `wait` de
`retry`). El campo `backoff` de `factory` es solo el de `Run`, y vuelve a empezar en 1 cuando una
vuelta acaba bien ([`loop.go`](/software-factory/engine/internal/factory/loop.go)).
**Alternativas descartadas:** un solo backoff para los dos: si se pusiera a 1 al salir cualquier
operación, con la cuota de Claude agotada cada vuelta lo pondría a 1 antes de llegar a la sesión, y
la espera de la cuota no crecería nunca; si no se pusiera a 1, un fallo de red de hace horas haría
esperar 10 min al siguiente.
**Consecuencias:** la espera por cuota crece de vuelta en vuelta; la de infraestructura empieza en
1 min en cada operación que falla, aunque otra de la misma vuelta ya haya esperado.

## ADR-02 · Si falla una orden de sbx, `infra` reinicia el daemon sin esperar y una sola vez por operación, después de soltar su cerrojo compartido

**Contexto:** una orden de sbx puede fallar porque el daemon pide reinicio.
Reiniciarlo para los sandboxes de todas las factorías de la máquina. La vuelta tiene el cerrojo
compartido del daemon, y `flock` es de la descripción de fichero abierta, no del proceso (ver
[lock.md](../../primitivas/lock/lock.md)): el exclusivo que coge `RestartIfNeeded` abre el fichero otra vez y espera al
compartido de la propia factoría.
**Decisión:** `Retrier.pause` ([`retrier.go`](/software-factory/engine/internal/managers/infra/retrier.go))
suelta primero el compartido, por la interfaz `Daemon` que implementa el manager de sandboxes
([`daemon.go`](/software-factory/engine/internal/managers/sandboxes/daemon.go)). Si el error es
`sbx.ErrUnavailable` y el daemon se ha reiniciado (`RestartIfNeeded`, con el exclusivo, mirando otra
vez si hace falta), repite la operación sin esperar, también con
`--run-once`. Solo la primera vez en cada llamada a `Do`: si la orden vuelve a fallar, espera con
el backoff como cualquier fallo de infraestructura. Antes de repetir vuelve a coger el compartido.
**Alternativas descartadas:** esperar también tras reiniciar: el reinicio es el arreglo, y con
`--run-once` daría `ErrWouldWait` por algo ya arreglado. Reiniciar cada vez que lo pida: un daemon
que siempre pide reinicio daría un bucle de reinicios sin esperas que para los sandboxes de toda la
máquina. Reiniciar con el compartido cogido: la factoría se bloquea a sí misma.
**Consecuencias:** cualquier código que coja el exclusivo del daemon tiene que haber soltado antes
el compartido de la vuelta.

## ADR-03 · Todo error de una orden de los sandboxes con el issue elegido pasa por `BoxErr` dentro de la operación que se pasa a `Retrier.Do`

**Contexto:** un fallo al usar el sandbox del issue se clasifica en el momento con `Exists`: si sbx
responde es del issue, si no es infraestructura. `Classify` toma
`sbx.ErrUnavailable` siempre por infraestructura: es una función pura sobre el error, sin `ctx`
ni el nombre del sandbox, y se usa también antes de elegir el issue. Además `Prepare` falla sin
`ErrUnavailable` en dos casos que no son de sbx (ADR-02 de `integraciones/sbx/ADR.md`).
**Decisión:** la pregunta a `Exists` la hace `BoxErr`
([`boxes.go`](/software-factory/engine/internal/managers/sandboxes/boxes.go), de `managers/sandboxes`)
**dentro** de la operación que se pasa a `Retrier.Do`, con **todo** error de una orden de los
sandboxes, no solo con `ErrUnavailable`. Si sbx responde,
exista el sandbox o no, la operación devuelve ya el `*infra.Failure` «sandbox: <error>», que `Do` no
repite y la vuelta siguiente arregla con `Prepare`; si `Exists` también falla, devuelve el error tal
cual y `Do` espera o reinicia el daemon (ADR-02). Con la parada no pregunta. Hay dos
excepciones, órdenes cuyo error solo se apunta y que van fuera de `Do` y sin `BoxErr`: el borrado
del sandbox de la red de seguridad al acabar, en un `defer` (ADR-05 de `managers/sandboxes/ADR.md`), y el `Stop` del sandbox de la
vuelta en curso en `abandon` (ADR-17 de `factory/bucle/ADR.md`). La limpieza de sandboxes antes de elegir issue también pasa
por `BoxErr` dentro de la operación, pero un `*infra.Failure` suyo se apunta y no para nada (ADR-07 de `managers/sandboxes/ADR.md`).
**Alternativas descartadas:** preguntar a `Exists` fuera de `Do`, con lo que devuelve: `Do`
ya habría esperado y repetido con su backoff una orden sobre un sandbox borrado a mano, que no
vuelve nunca. Preguntar en `Classify`: dejaría de ser pura y no tiene el nombre del sandbox. Pasar
por `Exists` solo `ErrUnavailable`: quien llama tendría que saber qué errores de `Prepare` lo
llevan y cuáles no.
**Consecuencias:** cada fallo de una orden de sbx cuesta un `sbx ls` más. Un sandbox borrado a mano
durante la vuelta es un fallo del issue y cuenta para `fallos_max`.
