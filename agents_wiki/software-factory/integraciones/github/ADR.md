---
description: Por qué el adaptador de las órdenes de GitHub clasifica los errores por el código de salida y el mensaje, pone plazo a cada orden, pasa el token, deja las ramas a git, trata una columna que no existe, no da por vista una escritura y lee el cuerpo solo del issue elegido, y qué se descartó.
---

# Decisiones del adaptador de GitHub

Cada decisión lleva un número `ADR-NN` correlativo que no se reutiliza. Que la SF hable con GitHub
por las órdenes del kit es el ADR-08 de [`comun/ADR.md`](../../comun/ADR.md).

## ADR-01 · El código de salida de la orden, y donde no basta su mensaje, se traducen a los tipos de error de `Client`

**Contexto:** `infra` decide qué se repite y qué es del issue por el tipo del error
(`RateLimitError`, `PermanentError`, `BoardGoneError`, `ErrUnavailable`, `ErrUnauthorized`,
`ErrAmbiguousBoard`). Una orden solo da un código de salida y lo que escribe en stderr, y un mismo
código junta cosas que se tratan distinto: un 3 es un tablero borrado o un issue que no existe, un 4
un token que no vale o una falta de permisos, un 1 un 422 o un 500.
**Decisión:** una sola función, `classify`
([`errors.go`](/software-factory/engine/internal/integraciones/github/errors.go)), traduce el código y,
donde hace falta, la última línea de stderr. La tabla está en
[github.md](github.md#los-errores).
**Alternativas descartadas:** un tipo de error por código de salida: obligaba a rehacer `infra` y las
pruebas de `factory`, que inyectan estos tipos. Todo código 1 como infraestructura: un 422 se
repetiría para siempre. Un código 2 (error de uso) como infraestructura: es un fallo del Engine que
repetir no arregla.
**Consecuencias:** los mensajes por los que se decide son parte del contrato de las órdenes: si
cambian, el error cambia de clase. De un «no existe» de `github-kanban.sh`, solo los que empiezan por
`project not found`, `field not found` o `column not found` son del tablero; los demás son del issue.

## ADR-03 · Cada orden tiene un plazo de 5 min, el `Limit` de `proc`

**Contexto:** sin plazo, una conexión colgada para la factoría para siempre, y una orden puede hacer
muchas peticiones (las que paginan).
**Decisión:** toda orden va con `Limit` de 5 min y `Grace` de 10 s. Vencido el límite, el error es
`ErrUnavailable`.
**Alternativas descartadas:** un plazo como el de una petición suelta: cortaría las órdenes que
paginan. El plazo en el `ctx`: el error se confundiría con la parada del Engine.
**Consecuencias:** el límite vencido no cumple `context.DeadlineExceeded`, así que no se toma por una
parada. Una llamada colgada tarda 5 min en fallar.

## ADR-04 · Los errores de infraestructura de GitHub llevan el centinela `github.ErrUnavailable`, sin ser una clase nueva

**Contexto:** la infraestructura es una lista cerrada (lo que no está en ella, con el issue elegido,
es `*failure`). `Classify` de `infra` no puede saber por un error cualquiera de una orden que viene de
GitHub: un GitHub lento acabaría como fallo del issue.
**Decisión:** `github` envuelve con `ErrUnavailable` todo error de infraestructura: 5xx, 429, sin
estado HTTP, plazo vencido, 401 (que lleva además `ErrUnauthorized`), orden que falta o sin un
requisito, y salida que no se entiende. No lo llevan `*RateLimitError`, `*PermanentError`,
`*BoardGoneError` ni el `ctx` cancelado. Es lo mismo que `gitmanager.ErrUnavailable` y `git.ErrLimit`
(ADR-01 de `integraciones/git/ADR.md`): **no añade ninguna clase** a esa lista.
**Alternativas descartadas:** tomar como infraestructura todo error sin clase: rompe la lista cerrada.
**Consecuencias:** un error de infraestructura nuevo de `github` se envuelve con `ErrUnavailable` o
acabará como `*failure`.

## ADR-05 · El token va a las órdenes solo por el entorno, y las otras variables de `gh` se vacían

**Contexto:** las órdenes aceptan el token con `--token`, en `GH_TOKEN` o `GITHUB_TOKEN` o de la sesión
de `gh`, y el repositorio en `GH_REPO`. El Engine tiene que actuar con el token de la factoría sobre su
repositorio, y el token no puede verse.
**Decisión:** cada orden lleva `GH_TOKEN` con el token, y `GITHUB_TOKEN` y `GH_REPO` vacías. El
repositorio va con `--repo`. De lo que escribe la orden en stderr se tacha el token antes de
clasificarlo.
**Alternativas descartadas:** `--token`: se ve en `ps`. Heredar el entorno: una variable de quien lanza
el Engine podría cambiar el token o el repositorio.
**Consecuencias:** el token no sale en argv ni en los errores. `proc` añade estas variables al entorno
del proceso, así que las demás de `gh` sí se heredan.

## ADR-06 · Si una rama existe lo dice git (`ls-remote`), no este paquete

**Contexto:** el Engine pregunta si existe la rama de desarrollo, antes de clonar, y la de un issue.
Las órdenes de `github/` son de issues y de kanban, no de ramas.
**Decisión:** `Client` no tiene nada de ramas. Se pregunta al remoto con `git ls-remote`:
`workspace.RemoteSHAByURL` sin clon y `workspace.RemoteSHA` desde el clon; una rama existe si el SHA
no está vacío.
**Alternativas descartadas:** un subcomando de ramas en `github-issue.sh`: git ya lo sabe, y la orden
crecía con algo que no es suyo. Llamar a `gh api` desde el adaptador: la SF solo habla por las órdenes.
**Consecuencias:** los fallos son los de git y no los de este paquete. Al arrancar, una URL que no
responde se espera cada `espera_min` con «mirar si la rama …», no con backoff. Un token que `ls-remote`
rechaza es infraestructura, sin el aviso «GitHub dice que el token no vale». `Repository not found`
no está entre los textos de red de git (`isRemoteFailure`), así que con un issue elegido cuenta contra
el issue.

## ADR-10 · Una columna que no está en el `Board` es `*PermanentError` 422 sin lanzar la orden, no `*BoardGoneError`

**Contexto:** `Move` recibe una columna que puede no estar en `b.Columns`. Las columnas salen del
Brain y `EnsureBoard` las crea todas, así que una que falta es un error de programación, no un tablero
roto. La orden contestaría con `column not found`.
**Decisión:** `Move` la comprueba en `b.Columns` y da `*PermanentError` con `Status` 422.
**Alternativas descartadas:** dejar que lo diga la orden: es `*BoardGoneError`, `boardOp` rehace el
tablero, que sigue sin esa columna, y el segundo fallo es infraestructura, que se reintenta para
siempre.
**Consecuencias:** en «Mover» ese error va dentro de `infra` y acaba en `*failure`.

## ADR-16 · Ni el paquete ni sus pruebas contra GitHub dan por hecho que una lectura ve lo recién escrito

**Contexto:** GitHub tarda unos segundos en enseñar en sus lecturas lo que se acaba de escribir (ver
[github.md](github.md#retraso-de-las-lecturas-después-de-escribir)).
**Decisión:** el adaptador no espera ni reintenta por esto; lo trata quien sabe qué ha escrito
(`factory`, que espera entre vueltas). Una prueba contra GitHub de verdad que lee lo que acaba de
escribir repite la lectura cada 2 s, hasta 30 s.
**Alternativas descartadas:** que cada escritura espere a verse: frena todas las escrituras para algo
que casi nunca se lee enseguida. Leer una sola vez en las pruebas: fallan aunque todo esté bien.
**Consecuencias:** código nuevo de la vuelta no decide nada con una lectura de lo que ella misma acaba
de escribir.

## ADR-17 · `OpenIssues` no trae el cuerpo: se lee con `Issue` solo el del issue elegido

**Contexto:** cada vuelta lista los issues abiertos para elegir uno, y `github-issue.sh list` no da el
cuerpo. Solo los agentes del issue elegido lo necesitan.
**Decisión:** `OpenIssues` da los issues con `Body` vacío, y la vuelta lo lee con `view` al empezar
(`readBody` de `factory`).
**Alternativas descartadas:** `list --with-body` en `github-issue.sh`: la SF puede pasar sin él. Un
`view` de cada issue abierto: una llamada por issue y por vuelta.
**Consecuencias:** una llamada más por vuelta. Si el cuerpo no se puede leer, la vuelta falla y cuenta
para `fallos_max`. Código que mire `Body` de un issue de `OpenIssues` lo ve vacío.
