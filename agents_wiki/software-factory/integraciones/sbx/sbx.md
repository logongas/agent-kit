---
description: "Qué hay que respetar al tocar el cliente de sbx y de docker (--no-input en sbx, stdin solo en Copy y en el tar de docker build, límite corto salvo en Run y en docker build con save y load de 5 min y build de 60 min, el límite de Run redondeado a segundos y el del host más 300 s, ErrUnavailable en todo fallo salvo en Run, también de docker y del tar de la imagen, Remove con el listado global, Stop de un sandbox que no existe, guiones de git sin forzar nada, plantilla, daemon y secretos)."
---

# El cliente de sbx y de docker (integraciones/sbx)

Qué hace el paquete y por qué (envoltorio fino de sbx y de docker con `proc`, `TimedOut`,
`ErrUnavailable` y `Exists`, `Copy`, los guiones de git y `BuildTemplate`) está en
[`doc.go`](/software-factory/engine/internal/integraciones/sbx/doc.go). Es el cliente genérico: la interfaz `Client` (24 métodos, con `sbx.New(run,
workspace)`) recibe los nombres de los sandboxes ya hechos y no sabe de quién son ni de la SF; los
nombres, `Ours` y `Prepare` están encima, en `managers/sandboxes`. Aquí va lo que no se ve ahí. Cómo se
comportan de verdad sbx, Docker y git dentro del sandbox, en
[el comportamiento de sbx](/agents_wiki/software-factory/integraciones/sbx/comportamiento-de-sbx.md); cómo se prueba, en [las pruebas](/agents_wiki/software-factory/integraciones/sbx/pruebas.md).
Lo que la fábrica añade encima (nombres, `Ours`, `Prepare`, la red, `--skills off`, la plantilla
de la SF), en
[managers/sandboxes](/agents_wiki/software-factory/managers/sandboxes/sandboxes.md). Cómo se
preparan los secretos de sbx en la máquina, en [entorno](../../comun/entorno.md).

## Reglas al tocar el código

- **Ninguna orden lleva la terminal, toda orden de sbx lleva `--no-input` y, salvo tres, stdin
  `nil` y un límite corto** (`cmdLimit`, en `short` de
  [`client.go`](/software-factory/engine/internal/integraciones/sbx/client.go)). Las excepciones:
  - `Copy` pasa el tar por stdin con `sbx exec -i`;
  - `docker build` de `BuildTemplate` recibe por stdin el tar del contexto, montado en memoria
    desde el `fs.FS` y sin goroutine, y tiene un límite de 60 min (`buildLimit`). Un `Read` de la
    entrada que se bloquee cuelga `proc` aunque venza el límite (ver [proc](../../primitivas/proc/proc.md)), y las
    goroutines solo están en `proc`: por eso ni carpeta temporal ni `io.Pipe`;
  - `Run` lleva su propio límite.

  Tras una actualización sbx pregunta si reinicia su daemon y, sin `--no-input`, se queda
  esperando; con `--no-input`, una orden que necesita respuesta falla en vez de preguntar. Por eso
  lo que pida confirmación lleva su `--force` (`policy rm`, `rm`; en las pruebas, `template rm`). **Docker no tiene
  `--no-input`**: sus órdenes (`build`, `image save`) no llevan la terminal como entrada.
- **`docker image save` y `sbx template load` llevan el límite corto (`cmdLimit`, 5 min) y
  `docker build` el suyo (`buildLimit`, 60 min)**, en
  [`client.go`](/software-factory/engine/internal/integraciones/sbx/client.go). Con la plantilla real
  (3,2 GB), `docker build --pull --no-cache` tardó unos 37 s, `docker image save` 27 s y
  `sbx template load` 12 s: el límite corto les deja un margen de más de 4 veces, así que no
  necesitan uno propio. `docker build` baja sin caché la base y todo lo que instala la plantilla, y
  depende de la red: por eso no lleva el corto. Si la plantilla crece mucho o el disco es lento,
  `save` o `load` pueden pasar de 5 min y dar `ErrUnavailable`; entonces necesitarían su propio
  límite.
- **`Run` redondea hacia arriba a segundos, como mínimo 1, el límite de dentro, y el del host es
  ese más 300 s**: `Run` pasa el límite, en segundos enteros, a `timeout <s>` dentro del sandbox, y
  `timeout 0` no pone límite, así que truncar daría un límite de menos de un segundo sin límite
  alguno. Una orden puede durar dentro hasta casi un segundo más de lo pedido.
- **Todo fallo envuelve `ErrUnavailable`**, salvo con el `ctx` cancelado, que es una parada del
  Engine y sale sin él (`cliError` en
  [`errors.go`](/software-factory/engine/internal/integraciones/sbx/errors.go)). Entran los fallos del CLI de
  sbx **y de docker**, también su límite vencido, un JSON que no se puede leer, **cualquier código
  distinto de 0 de `Copy` y de los guiones de git**, también una salida de `GitState` que no se
  entiende (ADR-02), y **los fallos del tar de la imagen** en `BuildTemplate` (crearlo, cerrarlo y
  borrarlo, ADR-06). Qué cubre y su texto los decidió la persona. En los
  métodos que trabajan sobre un sandbox, la vuelta pregunta a `Exists` si es infraestructura o un
  fallo del issue, con `BoxErr` de `managers/sandboxes` dentro de la operación de `infra`
  (ADR-03 de `managers/infra/ADR.md`; ver
  [tema del bucle](../../factory/bucle/TEMA.md), página «bucle y vuelta»).
  - **`Run` queda fuera**: el código de la orden de dentro vuelve en `Exit.Code`, sin error; solo
    el 125 o no poder lanzar sbx dan `ErrUnavailable`.
  - **`BuildTemplate` es infraestructura sin preguntar a `Exists`**: se llama sin issue elegido.
    Solo el fallo al montar el contexto desde el `fs.FS` sale sin `ErrUnavailable`, porque es del
    Brain y no de la máquina.
  - Que `Prepare` falle sin `ErrUnavailable` está en
    [managers/sandboxes](/agents_wiki/software-factory/managers/sandboxes/sandboxes.md).
- **`Remove` busca las reglas en el listado global** `sbx policy ls --json`, no en
  `policy ls <n>`, y solo hace `sbx rm` si el sandbox existe (ADR-01). Las reglas que no son
  `editable` son del kit de sbx y no se tocan. Las quita aunque sbx 0.55 ya las borre con `rm`.
- **`Stop` de un sandbox que no existe da `nil`** (ADR-01).

### Al tocar los guiones de git

Los guiones son las constantes de [`clone.go`](/software-factory/engine/internal/integraciones/sbx/clone.go),
que `Script` lanza en la raíz del clon del sandbox (también lo usa `Prepare` de `managers/sandboxes`
para el suyo).

- **Nunca `-f`**, ni siquiera el de `test`: por eso se usa `test -e` y `clean` va como
  `git -c clean.requireForce=false clean -dx`. Tampoco `--force*`, `+` en un refspec, `switch -C`
  ni `branch -D`. Lo comprueba `TestGitScriptsForceNothing` en
  [`clone_test.go`](/software-factory/engine/internal/integraciones/sbx/clone_test.go), también con opciones
  delante.
- **Los datos van siempre como argumentos posicionales** (`"$1"`…), nunca dentro del texto del
  guion.
- Los guiones van con `set -e`, y un `--abort` puede fallar: en `ResetTo` y `AbortMerge` cada uno
  lleva detrás, con `||`, lo que hace falta para seguir (ADR-04).
- Los commits que hace el Engine dentro (restos y merge) van con `--no-verify` (ADR-03).
- Un merge con conflicto sale con 1 y deja `MERGE_HEAD`: `StartMerge` no lo toma como error. Sin
  `MERGE_HEAD`, sí.

### Al tocar la plantilla, el daemon y los secretos

Están en [`template.go`](/software-factory/engine/internal/integraciones/sbx/template.go),
[`daemon.go`](/software-factory/engine/internal/integraciones/sbx/daemon.go) y
[`parse.go`](/software-factory/engine/internal/integraciones/sbx/parse.go).

- **`BuildTemplate` pasa la imagen a sbx con `docker image save` y `sbx template load`**, porque
  sbx no ve las imágenes del Docker del host. El tar de la imagen va en `tmpDir` y se borra
  siempre, también si algo falla. Su nombre sale del patrón `TemplateTar` (`plantilla-*.tar`), que
  se exporta porque un proceso muerto a mitad lo deja ahí: quien elige `tmpDir` lo usa para borrar
  esos restos (`RemoveTemplateTars` de `managers/sandboxes`, ADR-08 de
  [`managers/sandboxes/ADR.md`](../../managers/sandboxes/ADR.md)). Si se cambia el nombre del tar, se cambia la
  constante, no se escribe el patrón en otro sitio.
- **El tar del contexto conserva los modos del `fs.FS`**: con `embed` son 0444, así que un script
  de `plantilla/` se copia en el `Dockerfile` con `COPY --chmod` (ADR-07).
- **La plantilla se busca en `sbx template ls --json` con su nombre normalizado como Docker**
  (`imageRef`: `x:v1` es `docker.io/library/x` y `v1`; sin etiqueta, `latest`), nunca por sufijo
  (ADR-09).
- **`TemplateAge` da la edad de la imagen, no la de la carga**: una imagen vieja cargada hoy sale
  vieja. Con `docker build --no-cache`, que es como la construye `BuildTemplate`, es la de la
  construcción. Un `created_at` del futuro (reloj desfasado) da 0.
- **`DaemonNeedsRestart` lanza `sbx ls --json`** y solo si falla, sin límite vencido y con el `ctx`
  vivo, busca el aviso de reinicio en stdout y en stderr (ADR-08).
- **`RestartDaemon` para los sandboxes de todas las factorías de la máquina**: quien lo llama
  tiene el cerrojo exclusivo del daemon, que `sbx` no coge (cuándo lo suelta y lo coge la
  fábrica, en [infra](/agents_wiki/software-factory/managers/infra/infra.md) y en
  [sandboxes](/agents_wiki/software-factory/managers/sandboxes/sandboxes.md)). El daemon que arranca sbx sale del
  grupo de procesos de la orden, así que sobrevive al SIGKILL de `proc` (ver
  [proc](../../primitivas/proc/proc.md#cómo-se-comporta-de-verdad)).
- **`Secrets` solo da los secretos globales** (`sbx secret ls -g`, ADR-05) y solo lee su `name`.
