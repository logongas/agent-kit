---
description: Por qué los sandboxes de la fábrica se nombran, se preparan y se limpian como se hace y qué se descartó.
---

# Decisiones de sandboxes

Cada decisión lleva un número `ADR-NN` correlativo que no se reutiliza.

## ADR-01 · El prefijo de los sandboxes sale de la función pura `Prefix`, que recorta siempre, y `ParseName` es su inversa

**Contexto:** `factory` necesita el prefijo de la factoría para llamar a `IssueName` y
`VerifyName`, la limpieza al arrancar tiene que saber de qué es cada sandbox de `Ours`, y el fake de
`Sandboxes` (`fakes.Sandboxes`) de las pruebas tiene que dar los mismos nombres. sbx no acepta más de 63
caracteres, y `<dueño>-<repo>` puede ser largo.
**Decisión:**
- `Prefix(slug string)` es una función pura exportada, que recibe el `config.Slug` del repositorio
  (quien la llama hace `Prefix(config.Slug(cfg.Repo))`) y de la que `main` saca el prefijo que recibe `New`.
  Recibe el slug y no el `github.Repo` para que `sandboxes` no importe `github`. Recorta
  **siempre** `<dueño>-<repo>` a 30 caracteres, una sola vez, y deja el hash: el prefijo mide como mucho 38 y quedan 25 para `issue-` y los 19 dígitos de
  un int64.
- `VerifyName` corta además el final de la rama si el nombre pasa de 63, y quita siempre los `-`
  finales, que sbx no acepta.
- `ParseName(prefix, name)` es la inversa, con comprobación de ida y vuelta. La limpieza y el fake
  usan estas funciones y no conocen la forma de los nombres.

**Alternativas descartadas:** un método `Prefix()` en `Sandboxes`: sería un getter de un dato de
configuración dentro de una interfaz de borde, y el fake podría inventarse otro prefijo. Un método
`Slug()` de `config.Config` que recibiera `Prefix`: las pruebas que construyen un `github.Repo` suelto
tendrían que armar una `Config`. Recortar
cada nombre por separado solo si pasa del límite, y reconocerlos por `-<hash>-`: los sandboxes de una
factoría tendrían prefijos distintos y tres funciones conocerían la forma interna del prefijo. Un
hash de la rama en el nombre de verificación: no hace falta, porque que dos ramas den el mismo
nombre no estorba (ver Consecuencias).
**Consecuencias:** dos ramas pueden dar el mismo sandbox de verificación; no estorba, porque una
factoría verifica una rama cada vez y tira el sandbox si ya existe. `ParseName` no devuelve la
rama, que puede estar cortada. Un nombre con el prefijo que no sale de `IssueName` ni de
`VerifyName` da `ok` false y la limpieza lo deja como está.

## ADR-02 · El sandbox se crea con `--skills off`

**Contexto:** sin la opción `--skills` (por defecto `readonly`), sbx 0.55 monta en
`/home/agent/.claude/skills` un almacén de skills compartido de solo lectura, con los skills de la
persona: `touch` da «Read-only file system» y `rm -rf` da «busy». `Copy` tiene que vaciar esa
carpeta y poner en ella los skills del Brain, y los de la persona ganarían por
nombre a los del Brain.
**Decisión:** `Create` de `sbx.Client` lleva `--skills off`
([`client.go`](/software-factory/engine/internal/integraciones/sbx/client.go)), y `Prepare` crea
los sandboxes con él.
**Alternativas descartadas:**
- `--skills readwrite`: el `rm -rf` de `Copy` borraría el almacén de la persona.
- `CLAUDE_CONFIG_DIR` para que Claude Code busque los skills en otra carpeta: no está medido y el
  almacén seguiría montado y visible.
- Cambiar `skills.defaultMode` de sbx: toca la configuración de la máquina de la persona.

**Consecuencias:** dentro del sandbox solo están los skills que copia el Engine. Un sandbox creado a
mano sin la opción no sirve para probar `Copy`.

## ADR-03 · `Prepare` es todo o nada, solo añade las reglas de red que faltan y nunca permite los hosts de GitHub

**Contexto:** `Prepare` crea el sandbox o retoma uno que ya existe (por ejemplo, uno que una caída
dejó a medias) y le pone red, denegaciones de GitHub e identidad. Medido con
sbx 0.55: un `allow` del mismo recurso que un `deny` del mismo sandbox falla con rc 1, un host
inválido falla con rc 1 al momento, una regla repetida da «Already covered» sin duplicarse, sbx
guarda los hosts en minúsculas, y la denegación por sandbox gana al `allow **` y a los `allow`
globales que dejan pasar GitHub.
**Decisión:** en [`prepare.go`](/software-factory/engine/internal/managers/sandboxes/prepare.go):
- Si falla después de crear el sandbox, lo borra con `Remove` (también sus reglas) y devuelve los
  dos errores juntos. Uno que ya existía no se borra.
- Si el sandbox ya existe y no está en `Ours`, falla sin tocarlo.
- Lee las reglas con `NetworkRules` (`sbx policy ls <n> --json`) y añade solo los `allow` y los `deny` que faltan,
  comparando en minúsculas.
- Los hosts de GitHub (`githubHosts`) se saltan aunque estén en `red`, `**` incluido, y siempre se
  deniegan.

**Alternativas descartadas:**
- Permitir GitHub si `red` lo pide: sbx rechaza el `allow` porque ya hay un `deny`, y el agente
  podría leer el issue sin filtrar.
- Avisar al arrancar cuando `red` incluye GitHub o `**`: no hace falta, porque la denegación funciona.

**Consecuencias:** un sandbox nuevo nunca se queda a medias, y uno existente a medias queda
completo. Quitar un host de `red` no se lo quita a los sandboxes que ya existen. Cuando el sandbox
ya existe, `Prepare` lanza dos `sbx ls` seguidos (`Exists` y `Ours`).

## ADR-04 · La «plantilla anterior» es la misma etiqueta con más de 7 días: si cambia el hash y no se puede construir, se espera

**Contexto:** si la construcción de la plantilla falla y hay una anterior, se
sigue con ella. La etiqueta es `software-factory-<brain>:<hash>`, y el hash cambia con el
Dockerfile y su contexto.
**Decisión:** `EnsureTemplate`
([`template.go`](/software-factory/engine/internal/managers/sandboxes/template.go)) solo sigue con la
plantilla que hay si es la misma etiqueta y lo que falla es reconstruirla por vieja. Si ha cambiado
el hash, no hay plantilla con la etiqueta nueva: un fallo de la construcción es de infraestructura
y el arranque espera.
**Alternativas descartadas:** seguir con la plantilla de otro hash del mismo Brain:
`sbx.Client` solo pregunta por una etiqueta (`TemplateAge`) y no lista las de un Brain, y
esa plantilla es de otro Dockerfile, sin lo que ha cambiado en el Brain.
**Consecuencias:** un cambio en la plantilla del Brain que no construye para la factoría hasta que
se arregle; una plantilla que solo es vieja nunca la para.

## ADR-05 · El sandbox de la red de seguridad lo borra un `defer` fuera de `infra` y sin `BoxErr`; si se queda, lo borra la siguiente red de esa rama

**Contexto:** el sandbox de la red de seguridad se borra siempre al acabar,
también si la preparación falla, si la orden falla o si llega la parada. Todo error de una orden de los sandboxes
con el issue elegido va por `BoxErr` dentro de `infra` (ADR-03 de `managers/infra/ADR.md`), pero con la parada no se puede
esperar, y un error que solo se va a apuntar no necesita clase.
**Decisión:** `safetyNet` ([`finish.go`](/software-factory/engine/internal/factory/finish.go))
registra, antes de preparar el sandbox, un `defer` que lo borra con `context.WithoutCancel`, fuera
de `infra` y sin `BoxErr`. Si falla, solo se apunta un WARN. La preparación de la red mira antes
con `Exists` si queda uno con ese nombre y lo borra (este sí, por `BoxErr` dentro de `infra`).
Es el mismo razonamiento que la etiqueta (ADR-02 de `factory/bucle/ADR.md`).
**Alternativas descartadas:** borrarlo dentro de `infra`: con la parada el `ctx` no deja esperar, y
sin ella una red que acaba con sbx caído esperaría solo para borrar algo que no sirve. Borrarlo solo
al final, sin `defer`: se quedaría con la parada y con cada salida con error. Pasar el error por
`BoxErr`: clasificaría un error que solo se apunta.
**Consecuencias:** es una excepción a ADR-03 de `managers/infra/ADR.md`, como el `Stop` de `abandon` (ADR-17 de `factory/bucle/ADR.md`). Un sandbox
de red que no se ha podido borrar (sbx caído) se queda hasta la siguiente red de la misma rama: la de la rama de desarrollo, en el
siguiente cierre; la de un issue que no vuelve a Terminado, hasta la limpieza del arranque;
la limpieza de cada vuelta solo mira los sandboxes de issues. Con
`--run-once` o con la parada durante una espera de `infra`, `pause` ya ha soltado el cerrojo
compartido del daemon (ADR-02 de `managers/infra/ADR.md`) y ese `Remove` lanza sbx sin él: como mucho falla y deja el WARN.

## ADR-06 · La limpieza del arranque devuelve el sandbox de un issue en el bucle con `Prepare` desde `origin/issue-N` del clon, y si esa rama existe lo dice `HasCommit` en el clon

**Contexto:** al arrancar, el sandbox de un issue en el bucle se conserva (sus cachés valen) pero
sin nada de la vuelta cortada, y sin subir nada. `ResetTo`
deja el clon del sandbox en un commit, pero no trae nada: si la persona ha subido a `issue-N` con el
Engine parado, el sandbox no tiene ese commit, `ResetTo` falla con `ErrUnavailable` y `Start`
esperaría para siempre. Si `origin/issue-N` ya no existe, el sandbox se borra (la vuelta crea la
rama otra vez desde la rama de desarrollo), y hay que distinguir «no existe» de un error.
**Decisión** (`CleanSandboxes` en
[`cleanup.go`](/software-factory/engine/internal/managers/sandboxes/cleanup.go)):
- El sandbox se devuelve con `Prepare(name, issue-N, refs/remotes/origin/issue-N)`, que trae la ref
  del clon del Engine (`/run/sandbox/source`) y acaba en el mismo `ResetTo`.
- Si existe `origin/issue-N` se mira con `HasCommit` del clon (`git.Repo.HasCommit`, que `factory`
  pasa en el `Loop`) sobre la ref, en el clon recién traído
  por `waitReady`, que es justo de donde trae `Prepare`. La salida 1 de `rev-parse --verify` es
  «no existe» y el sandbox se borra; cualquier otro error es del clon y no se toma por «no existe»:
  sube y el arranque espera (`waitAtStart`).
- La limpieza (`cleanAtStart` de `factory`) va al final de `Start`, después de `ensureTemplate`: si un sandbox desaparece entre
  `Ours` y `Prepare`, `Prepare` lo crea entero con la plantilla, sin error.

**Alternativas descartadas:**
- `ResetTo` con el SHA de `origin/issue-N`: el caso de arriba espera para siempre.
- `ResetTo` y, si falla, `Remove`: borra el sandbox y sus cachés en un caso frecuente (la persona
  sube con el Engine parado).
- Preguntar a GitHub con `BranchExists` o `RemoteSHA`: deja una carrera con el clon, que es de donde
  trae `Prepare` (la rama puede existir en GitHub y no en el clon, o al revés), y es una llamada más
  por sandbox.

**Consecuencias:** `HasCommit` acepta un SHA o una ref. El `Prepare` del arranque corre, como el
resto de `Start`, sin el cerrojo compartido del daemon. Un sandbox que `Prepare` no puede devolver
con sbx vivo se deja como está (ADR-07).

## ADR-07 · Un sandbox que la limpieza no puede devolver ni borrar con sbx vivo se deja como está con un WARN, al arrancar y en cada vuelta

**Contexto:** la limpieza de sandboxes del arranque y la de cada vuelta (borrar los de los issues
fuera del bucle) van antes de elegir issue. Un error que repetir no arregla (sbx responde, pero un
sandbox concreto no se deja devolver ni borrar) no tiene issue al que culpar: al arrancar todo error
espera, y antes de elegir se espera como infraestructura. Un solo sandbox así pararía el arranque o
todas las vueltas, como pasaba con `CloseCut` (ADR-03 de `managers/issues/ADR.md`).
**Decisión:** cada `Prepare` o `Remove` de la limpieza pasa por `cleanedBox`
([`cleanup.go`](/software-factory/engine/internal/managers/sandboxes/cleanup.go)), dentro de la
operación de `waitAtStart` o de `infra`. `cleanedBox` lo pasa por `BoxErr` (ADR-03 de
`managers/infra/ADR.md`): si da un `*infra.Failure` (sbx
responde), apunta un WARN con el sandbox, la operación y el error, devuelve nil y la limpieza sigue
con los demás; sin comentario y sin línea de telemetría. Si sbx no responde, devuelve el error y se
espera (con `--run-once`, `infra.ErrWouldWait`). Es la misma regla que ADR-03 de `managers/issues/ADR.md`, aplicada a los sandboxes.
**Alternativas descartadas:** meter el paso entero en `waitAtStart` o `infra` sin más: un sandbox
roto pararía el arranque o todas las vueltas. Llamar a `BoxErr` fuera de la operación: el `*infra.Failure`
no se repetiría y, al arrancar, esperaría como cualquier error del arranque.
**Consecuencias:** el sandbox sucio nunca llega a una sesión: la vuelta de su issue lo pasa antes por
`Prepare`, la limpieza de la vuelta siguiente vuelve a intentar borrar el de un issue fuera del bucle
y la red de seguridad borra el suyo antes de usarlo. La persona solo lo ve en el log, con un WARN en
cada intento.

## ADR-08 · Los `plantilla-*.tar` de una construcción cortada se borran al principio de `Start`, con el patrón que exporta `sbx`

**Contexto:** `BuildTemplate` deja el tar de la imagen (más de 3 GB) en la carpeta de trabajo
mientras construye la plantilla y lo borra al acabar, pero un SIGKILL o una caída a mitad lo deja
ahí. Con el disco lleno, la construcción siguiente falla y el arranque espera para siempre.
**Decisión:** `RemoveTemplateTars`
([`cleanup.go`](/software-factory/engine/internal/managers/sandboxes/cleanup.go)) corre, llamado desde
[`startup.go`](/software-factory/engine/internal/factory/startup.go), al principio de
`Start`, justo después de crear las carpetas y antes de `checkFatal`. Recorre la carpeta con
`os.ReadDir` y compara cada nombre con `filepath.Match(sbx.TemplateTar, …)`, la misma constante
que usa `os.CreateTemp` en `BuildTemplate`
([`template.go`](/software-factory/engine/internal/integraciones/sbx/template.go)). Un fallo al leer o al
borrar es un WARN y el arranque sigue.
**Alternativas descartadas:** borrarlos con la limpieza, al final de `Start`: con el disco lleno la
construcción de la plantilla esperaría antes de llegar a ella. Copiar el patrón en otro sitio: se
desincronizaría del de `BuildTemplate`. `filepath.Glob` con la carpeta delante: una ruta con `[` o
`*` sería un patrón.
**Consecuencias:** es una excepción a «al arrancar todo error espera»: solo ocupa disco. Como va
antes de `checkFatal`, una segunda factoría mal configurada con la misma carpeta de trabajo borraría
el tar que la otra está construyendo; lo peor es que la otra vuelve a construir la plantilla.
