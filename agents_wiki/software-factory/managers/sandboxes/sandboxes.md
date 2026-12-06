---
description: "Qué hay que respetar al tocar los sandboxes de la factoría sobre el cliente de sbx, en managers/sandboxes (nombres con Prefix, IssueName, VerifyName y ParseName y su saneado con config.Sanitize, nunca un sandbox que no sea Ours, Prepare todo o nada con GitHub siempre denegado, --skills off, SetTemplate, la identidad git factory de setUpScript), la plantilla de la SF (etiqueta solo por Template(b), EnsureTemplate, plantilla anterior, carpeta temporal, tar borrados al principio con RemoveTemplateTars), el Manager con el daemon, BoxErr, PrepareBox, RemoveBox y ResetBox, la limpieza del arranque (Prepare desde origin/issue-N, HasCommit, WARN con cleanedBox, RemoveAll tras el arreglo), la de cada vuelta (RemoveOutOfLoop y los sandboxes fuera del bucle) y quién borra el sandbox (PrepareBox y RemoveBox, dropBox, el defer de la red de seguridad, Cerrar o Descartar)."
---

# Los sandboxes de la factoría (managers/sandboxes)

Cómo se crean, se nombran, se limpian y se borran los sandboxes de la SF encima del cliente de sbx
y de docker, que está en
[sbx](/agents_wiki/software-factory/integraciones/sbx/sbx.md) (reglas) y en
[el comportamiento de sbx](/agents_wiki/software-factory/integraciones/sbx/comportamiento-de-sbx.md)
(lo medido). El código está en
[`/software-factory/engine/internal/managers/sandboxes/`](/software-factory/engine/internal/managers/sandboxes/sandboxes.go):

- [`names.go`](/software-factory/engine/internal/managers/sandboxes/names.go): `Prefix`, `IssueName`,
  `VerifyName` y `ParseName`.
- [`types.go`](/software-factory/engine/internal/managers/sandboxes/types.go): los alias de `sbx.Exit` y
  `sbx.GitState`, que salen en las firmas del manager, para que `factory` no importe `sbx` (ADR-06 de
  [`comun/ADR.md`](../../comun/ADR.md)). Son los mismos tipos.
- [`sandboxes.go`](/software-factory/engine/internal/managers/sandboxes/sandboxes.go): la interfaz
  `Sandboxes` (21 métodos: los 18 genéricos de `sbx.Client` más `SetTemplate`, `Ours` y `Prepare`) y
  `New(client, prefix, workspace, hosts)`, que recibe el prefijo ya hecho.
- [`prepare.go`](/software-factory/engine/internal/managers/sandboxes/prepare.go): `Prepare`, `SetTemplate`,
  `setUpScript` y la red.
- [`manager.go`](/software-factory/engine/internal/managers/sandboxes/manager.go): `Manager`, que embebe
  `Sandboxes` y es lo que usa la factoría; con [`daemon.go`](/software-factory/engine/internal/managers/sandboxes/daemon.go)
  (el daemon y sus cerrojos), [`boxes.go`](/software-factory/engine/internal/managers/sandboxes/boxes.go)
  (`BoxErr`, `PrepareBox`, `RemoveBox`, `ResetBox`),
  [`template.go`](/software-factory/engine/internal/managers/sandboxes/template.go) (`EnsureTemplate`,
  `Template`), [`cleanup.go`](/software-factory/engine/internal/managers/sandboxes/cleanup.go) (la
  limpieza) y [`machine.go`](/software-factory/engine/internal/managers/sandboxes/machine.go)
  (`CheckMachine`: KVM y que estén instalados sbx, docker y git).

El daemon de sbx, su cerrojo y la regla de `BoxErr` frente a los reintentos, en
[infra](/agents_wiki/software-factory/managers/infra/infra.md); la vuelta que prepara y borra los
sandboxes, en
[tema del bucle](/agents_wiki/software-factory/factory/bucle/TEMA.md), página «bucle y vuelta».

## Reglas al tocar los nombres, `Ours` y `Prepare`

- **Los nombres salen siempre de `Prefix`, `IssueName` y `VerifyName`, y se leen con `ParseName`**:
  ni `factory`, ni la limpieza, ni los fakes conocen su forma (ADR-01). `Prefix` parte del
  `config.Slug` del repositorio (`Prefix(config.Slug(cfg.Repo))`: recibe el slug y no un `github.Repo`) y recorta siempre `<dueño>-<repo>` a 30 caracteres. El máximo de
  sbx (63) está en
  [el comportamiento de sbx](/agents_wiki/software-factory/integraciones/sbx/comportamiento-de-sbx.md).
- **El saneado de los nombres es el de `config.Sanitize`** (`[a-z0-9-]`, minúsculas): `Slug` lo
  usa para dueño y repositorio y `VerifyName` para la rama, así que no hay otra copia que mantener
  en sincronía. Si cambian las reglas de nombres de sbx, se cambia ahí.
- **Nunca se toca un sandbox que no sea de la factoría** (`Ours`: prefijo y primer workspace igual
  al clon, sobre el `List` de `sbx.Client`). En la máquina puede haber sandboxes de la persona.
  `Prepare` lo comprueba (`checkOurs`) antes de tocar uno que ya existe.
- **`Prepare` falla sin `ErrUnavailable`** si no hay plantilla (`SetTemplate`) o si el sandbox
  con su nombre es de otro clon. Quien lo llama pasa igualmente todo error de `Prepare` por
  `Exists` (ver [la regla de `ErrUnavailable`](/agents_wiki/software-factory/integraciones/sbx/sbx.md)).
- **`Prepare` es todo o nada** y nunca permite GitHub (ADR-03): si falla sobre
  un sandbox que acaba de crear, lo borra con `Remove`; a uno que ya existía solo le añade las
  reglas que le falten, que mira con `NetworkRules` (`sbx policy ls <n> --json`); los hosts de
  GitHub de `red` se saltan y siempre se deniegan (`githubHosts` en
  [`prepare.go`](/software-factory/engine/internal/managers/sandboxes/prepare.go)).
- **El sandbox se crea con `--skills off`** (ADR-02): `sbx.Client.Create` lo lleva, y sin la
  opción dentro estaría el almacén de skills de la persona en vez de los del Brain.
- **Antes de preparar un sandbox nuevo hace falta `SetTemplate`**: con la etiqueta de la plantilla
  de la SF (ver [la plantilla](#la-plantilla-de-la-sf)) y sin ella `Prepare` falla.
- **La identidad git de dentro es `factory`** (nombre `factory`, correo `factory@localhost`): la
  pone `setUpScript` ([`prepare.go`](/software-factory/engine/internal/managers/sandboxes/prepare.go)),
  que `Prepare` lanza con `Script` de `sbx.Client`, con `git config --global` antes de traer con
  `git fetch /run/sandbox/source <sha>` lo que se quiere dejar en el sandbox (ver
  [el clon de `--clone`](/agents_wiki/software-factory/integraciones/sbx/comportamiento-de-sbx.md)).

## Reglas al tocar la plantilla y la limpieza del arranque

### La plantilla de la SF

- **La etiqueta de la plantilla sale solo de `Template(b)`**
  ([`template.go`](/software-factory/engine/internal/managers/sandboxes/template.go)), que da el
  contexto de construcción del Brain `b` y `software-factory-<brain>:<hash>`. La usan
  `Manager.EnsureTemplate` (que `factory` llama desde `ensureTemplate`) y el banco de skills ([tema del banco de skills](../../factory/banco-de-skills/TEMA.md), página «banco de skills»):
  la fórmula no se escribe en otro sitio, o el banco buscaría una plantilla que el Engine no
  construye.
- **La plantilla anterior es la misma etiqueta, vieja** (ADR-04): si cambia el hash y la
  construcción falla, el arranque espera. `EnsureTemplate` construye con el cerrojo de la plantilla
  del Brain, que es de la máquina, y mira otra vez si está tras cogerlo.
- **La carpeta temporal de `BuildTemplate` es la carpeta de trabajo** (el `tmpDir` de
  `EnsureTemplate`), no `/tmp`: el tar de la
  imagen ocupa más de 3 GB y `/tmp` puede ser tmpfs.
- **Los tar de una construcción cortada se borran al principio de `Start`**
  (`Manager.RemoveTemplateTars`, ADR-08 de [ADR.md](ADR.md)), antes de `checkFatal` y de construir
  la plantilla, y no con la limpieza del final: con el disco lleno, la construcción esperaría para
  siempre antes de llegar a ella. El patrón es `sbx.TemplateTar`, el mismo de `BuildTemplate`; no se
  copia en otro sitio.

### Los sandboxes en el arranque

- **Tras el arreglo del clon roto, `Start` borra los sandboxes de la factoría** (`RemoveAll`, si
  `workspace` dice que hubo arreglo) con `Ours` y `Remove`, que, como `Stop`, no lanzan git: funcionan aunque su remoto `sandbox-<n>` ya no esté en
  el `.git/config` del clon nuevo (medido, ver
  [sbx](../../integraciones/sbx/comportamiento-de-sbx.md#cómo-se-comporta-de-verdad-sbx-v0550)). Si una
  versión de sbx los hiciera fallar en ese caso, `Start` esperaría para siempre tras el arreglo.
  Cómo es el arreglo del clon, en
  [workspace](/agents_wiki/software-factory/managers/workspace/workspace.md).
- **La limpieza del arranque va al final de `Start`, después de `ensureTemplate`** (`cleanAtStart`
  de `factory`, que llama a `CleanSandboxes`): quita la etiqueta de todos los issues y deja los
  sandboxes de `Ours` sin nada de la vuelta cortada, sin subir nada (lo que quede sin subir es de una
  vuelta cortada). El de un issue en el bucle (`Loop.InLoop`) con
  `origin/issue-N` se devuelve a ella con `Prepare(name, issue-N, refs/remotes/origin/issue-N)`,
  nunca con un `ResetTo` a secas, que no trae el commit que la persona haya subido con el Engine
  parado y esperaría para siempre (ADR-06). Si existe `origin/issue-N` lo dice `HasCommit` en el
  clon recién traído, que es de donde trae `Prepare`: no se pregunta a GitHub. `CleanSandboxes` no
  sabe de la vuelta: recibe un `Loop` (`InLoop`, `Branch` y `HasCommit`) que implementa `factory`
  con `cleanLoop`. Los demás (fuera del
  bucle, sin `issue-N` o de verificación) se borran, y los que `ParseName` no reconoce no se tocan.
  Cada intento de `waitAtStart` lee otra vez el tablero y los sandboxes.
- **Todo `Prepare` o `Remove` de la limpieza va por `cleanedBox`, dentro de la operación de
  `waitAtStart` o de `infra`** (ADR-07; `CleanSandboxes` lo usa para cada sandbox): con sbx vivo, el sandbox se queda como está con un WARN;
  con sbx caído, se espera. Fuera de la operación, la orden con sbx caído no se repetiría con el
  backoff de `infra`.
- **En el arranque hay dos casos que solo dejan un WARN y siguen**: un sandbox que la limpieza no
  puede devolver ni borrar con sbx vivo (ADR-07) y los tar de la plantilla que no se pueden borrar
  (ADR-08). Un error de git del clon en la limpieza (el `HasCommit` de arriba) no para: espera,
  como cualquier otro paso de `waitAtStart`. Qué es `waitAtStart` y por qué un error que en la
  vuelta sería del issue espera al arrancar, en
  [tema del bucle](../../factory/bucle/TEMA.md), página «el arranque».

## Reglas al tocar los sandboxes de la vuelta

- **Cada vuelta borra, sin subir nada, los sandboxes de los issues fuera del bucle**
  (`RemoveOutOfLoop` en `choose`, después de `SyncBoard` y antes de `CloseCut`, con la misma lectura
  del tablero). «En el bucle» lo decide solo `inLoop` de `factory` (en
  [`cleanup.go`](/software-factory/engine/internal/factory/cleanup.go)), también en el arranque: tarjeta no cerrada en
  Pendiente o en una fase; todo lo demás (sin tarjeta, sin columna, en una columna que ya no es fase,
  Humano, Respondido, Hecho) está fuera. Respondido puede estar fuera porque la vuelta de respuesta
  prepara su sandbox con `Prepare`. Los sandboxes de verificación no se miran: los borra la red
  siguiente de su rama o el arranque (ADR-05).
- **`cleanedBox` salta el sandbox que no se deja borrar** y lo apunta como WARN (ADR-07), como
  `CloseCut` salta el issue con un `*infra.Failure` (ADR-03 de `managers/issues/ADR.md`; ver
  [tema del bucle](/agents_wiki/software-factory/factory/bucle/TEMA.md), página «bucle y vuelta»): la
  infraestructura, `infra.ErrWouldWait` y la parada siguen subiendo. Son las únicas excepciones a «antes
  de elegir, un error del issue espera como infraestructura».
- **El sandbox de la red lo borra el `defer` de `safetyNet`, fuera de `infra` y sin `BoxErr`**
  (ADR-05), registrado antes de prepararlo: así también se borra el de un `Prepare` fallido o
  repetido. Es una excepción a ADR-03 de `managers/infra/ADR.md`, como el `Stop` de `abandon` (ADR-17 de `factory/bucle/ADR.md`). Si falla queda un WARN y el sandbox se queda hasta la
  siguiente red de esa rama, que lo ve con `Exists` y lo borra antes de preparar; la limpieza de
  cada vuelta no lo mira. Ese `Remove` puede correr sin el cerrojo compartido del daemon si `pause`
  ya lo había soltado (ADR-02 de `managers/infra/ADR.md`; ver
  [infra](/agents_wiki/software-factory/managers/infra/infra.md)): no se le añade nada que cuente
  con él.
- **El sandbox de la vuelta de respuesta solo se queda con `Pendiente`**. Con `Humano` o `Cerrar`
  se borra siempre, también si fallan el comentario o el movimiento. Sin
  error, con `Humano` lo borra `answer`; con `Cerrar` y con el descarte, no: lo borra cada salida del
  cierre o del descarte en su sitio del orden (ADR-10 de `factory/bucle/ADR.md`, ver más abajo).
- **Con error, el sandbox lo borra solo `dropBox`** (de `factory`):
  - pasa el error por `infra.AsFailure` antes de unirlo con el del borrado; si no, un
    `*infra.Failure` de `RemoveBox` taparía el motivo de la vuelta;
  - no borra con la parada ni con `infra.ErrWouldWait`: la vuelta queda cortada y la siguiente prepara
    el sandbox otra vez;
  - si falla `PrepareBox` no se llama, como en `work`: `Prepare` ya borra lo que ha creado
    (ADR-03).

  Una salida nueva con error después de preparar el sandbox pasa por `dropBox`.
- **Quién borra el sandbox del issue con Cerrar o Descartar** (ADR-10 de `factory/bucle/ADR.md`): `closeOut` (cierre,
  descarte y sus cortes), `closeNetFailed` (la red del cierre que falla, después de mover a
  Pendiente) y `openRound` (`conflictos` al cerrar y la fusión que no cuadra); con error,
  `dropBox`. `answer` no lo borra en esos casos. Una salida nueva sin error de `closeIssue` o
  `discard` lo borra ella misma, antes de `Close` (el orden de efectos del cierre, en
  [tema del bucle](/agents_wiki/software-factory/factory/bucle/TEMA.md), página «el cierre y el descarte»).
