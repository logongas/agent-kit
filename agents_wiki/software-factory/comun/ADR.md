---
description: Por qué el módulo Go, el linter y las capas del Engine (qué importa factory) son como son, por qué la SF usa las herramientas de fuera por las órdenes del kit (un worktree por issue con git-manager, una VM de agent-sandbox por agente y la red de seguridad dentro del close), por qué no restringe la red ni trae plantilla propia, qué riesgo se acepta con los ganchos de git que escriba un agente y qué se descartó, decisión a decisión.
---

# Decisiones comunes del Engine

Cada decisión lleva un número `ADR-NN` correlativo que no se reutiliza.

## ADR-01 · `go.mod` fija solo la línea `go`, sin `toolchain`

**Contexto:** el `go.mod` debía fijar `go` y `toolchain` a la versión instalada.
Con `toolchain go1.27.4` igual a `go 1.27.4`, `go mod tidy` borra la línea `toolchain`, y si se
deja a mano `go build` falla con «updates to go.mod needed».
**Decisión:** `go.mod` lleva solo `go <versión instalada>` (hoy `go 1.27.4`); la toolchain queda
implícita en ella.
**Alternativas descartadas:** `go 1.27.0` + `toolchain go1.27.4`: la línea `go` dejaría de ser la
versión instalada. Las dos líneas iguales: no aguanta el primer `go mod tidy`.
**Consecuencias:** al subir de versión de Go se cambia la línea `go`; no se añade `toolchain` salvo
que sea distinta de la línea `go`.

## ADR-02 · El tope de 25 de `interfacebloat` se emula con una exclusión por texto

**Contexto:** `interfacebloat` es 10 en todo el código y 25 en las interfaces de borde de `github` y
`comment`. golangci-lint v2 no deja ajustar un linter por ruta.
**Decisión:** una regla de `linters.exclusions.rules` en `/software-factory/.golangci.yml` con la
ruta de esos dos ficheros (`integraciones/github/github.go` y `protocolos/comment/comment.go`) y
`text: "methods: (1[1-9]|2[0-5])$"`, que casa con el mensaje «the interface has more than 10
methods: N» solo para N de 11 a 25. Con 26 o más sigue fallando.
**Alternativas descartadas:** excluir `interfacebloat` entero en esos ficheros: quitaría el tope.
**Consecuencias:** la excepción depende del texto del mensaje del linter: si una versión de
golangci-lint lo cambia, las interfaces de borde de más de 10 métodos empezarán a fallar y hay que
ajustar el `text`. Una interfaz de más de 10 métodos fuera de esos dos ficheros falla.

## ADR-03 · Los nombres de paquete los vigila `revive:package-naming`, no `var-naming`

**Contexto:** `revive:var-naming` era la regla que prohibía paquetes con nombres como `utils` o
`common`. En golangci-lint 2.15 (revive v1.17.1) `var-naming` ya no lo hace: un `package utils`
pasaba el linter.
**Decisión:** `revive` lleva además la regla `package-naming`.
**Alternativas descartadas:** dejar solo `var-naming`: no detecta nada.
**Consecuencias:** `var-naming` sigue vigilando los identificadores; los nombres de paquete los
vigila `package-naming`.

## ADR-04 · `forbidigo` mira los tipos (`analyze-types: true`)

**Contexto:** sin tipos, `forbidigo` compara el texto de la llamada, y `^log\.` prohibía también
`log.Info` sobre un `*slog.Logger` guardado en una variable `log`, que es el nombre que usa
el código para el logger.
**Decisión:** `forbidigo` con `analyze-types: true`: `^log\.` solo casa con el paquete `log`.
**Alternativas descartadas:** `forbidigo` sin tipos, que es como viene: obligaría a no usar el
nombre `log` para el logger.
**Consecuencias:** las variables pueden llamarse como un paquete prohibido (`log`) sin que el linter
las confunda con él.

## ADR-05 · El Engine tiene cinco capas no estrictas

**Contexto:** con todos los paquetes al mismo nivel, factory mezclaba la SF con la gestión del
issue, el clon, los agentes y los reintentos.
**Decisión:** cinco capas: Primitivas, Integraciones, Protocolos, Managers y SoftwareFactory, cada
una en su carpeta de engine/internal/. Cada capa importa de cualquiera de las de debajo y nunca
de las de encima; cmd está fuera y nadie lo importa, y fakes (los dobles de prueba compartidos) solo
lo importan los *_test.go. Lo vigilan depguard y una prueba con go list.
**Alternativas descartadas:** capas estrictas (cada una solo usa la de justo debajo): con git,
github, git-manager y agent-sandbox en Integraciones, las capas de encima repetirían sus interfaces,
tipos y errores solo para pasarlos. Tres capas (util, lib, factory): util mezclaba primitivas del
sistema con clientes de herramientas.
**Consecuencias:** lo que factory hace con el issue, el clon y los agentes pasa por su manager: no
importa proc ni lock (la prueba de arquitectura lo comprueba) y, de las integraciones, no importa
ninguna (ADR-06). Un paquete nuevo va en la carpeta de su capa y en la tabla `layers` de la prueba de
arquitectura.

## ADR-06 · factory no importa integraciones; los managers reexportan lo que necesita

**Contexto:** con capas no estrictas (ADR-05), factory podía importar las integraciones por sus tipos y
errores, que salen en las firmas de los managers: los managers esconderían las llamadas pero no los
nombres, la capa de arriba no se podría resumir en una regla que se vigile y otros paquetes importarían
lo que solo pasan de largo.
**Decisión:** factory (sin sus pruebas) no importa ningún paquete de `integraciones/`. Lo que usa de
ellas lo reexportan los managers con alias en su `types.go`: `issues` los de `github`, `sandboxes` los
de `agentsandbox` y `workspace` los de `git` y `gitmanager`. La regla la vigilan la regla `factory` de
depguard y la prueba de arquitectura, y las pruebas de factory pueden seguir importando integraciones.
Los managers tampoco importan lo que solo pasan: `git.Runner` y `git.Token` son alias de `proc.Runner`
y `secret.Secret` en `integraciones/git` (`workspace` no importa `proc` ni `secret`), y `workspace`
compara las URL con su `sameURL` privada y no con `github.Repo`.
**Alternativas descartadas:** tipos propios en cada manager en lugar de alias: aíslan de verdad la forma
de los datos, pero obligan a reescribir muchos accesos y las pruebas. Capas estrictas con una lista de
excepciones (cada capa solo importa la de al lado): más rígidas y con una lista larga de excepciones
(`factory` a los protocolos, `infra` a las integraciones, las primitivas desde cualquiera). Dejarlo sin
regla y solo documentar el diagrama.
**Consecuencias:** un alias esconde el nombre del paquete pero el tipo es el mismo: si una integración
cambia la forma de un tipo, factory lo nota, y un `errors.Is` sobre un alias de error sirve con el
original. Un tipo o un error nuevo de una integración que factory necesite lleva su alias en el
`types.go` del manager que habla con esa herramienta. Siguen siendo imports que se saltan capa, pero con
razón: factory a los protocolos, cada manager a su herramienta, `infra` a las cuatro para clasificar sus
errores, `sandboxes` a `github` y `gitmanager` (solo por los nombres de las órdenes que comprueba
`CheckMachine`) y `config` a `git`, `github` y `secret` por los tipos de `Config` (ver
[capas](arquitectura.md)).

## ADR-07 · Sustituido por ADR-10: el agente se ejecutaba con un `Runner` neutro

**Sustituido** por [ADR-10](#adr-10--una-vm-de-agent-sandbox-por-cada-agente-sobre-el-worktree-del-issue).
No hay interfaz `Runner` ni paquete propio para Claude Code: cada agente es una ejecución de
`agent-sandbox.sh`, que monta la orden del agente y lee su salida.

## ADR-08 · La SF usa las herramientas de fuera por las órdenes del kit, no por código propio

**Contexto:** un cliente de GitHub, el manejo de las VM de los agentes y el git de las ramas escritos a
medida para la SF repiten lo que ya hacen las órdenes genéricas del kit (`github-issue.sh`,
`github-kanban.sh`, `git-manager.sh`, `agent-sandbox.sh`), probadas y usadas fuera de ella.
**Decisión:** cada orden tiene en `integraciones/` un adaptador fino, que la lanza con `proc`, lee su
`--json` o su `result.json` y traduce su código de salida a los errores que clasifica `infra`. Las
interfaces Go se recortan a lo que dan las órdenes. Si a una orden le falta algo genérico, se amplía la
orden; si solo vale para la SF, se resuelve en la SF.
**Alternativas descartadas:**
- *Reescribir el Engine en Python*: tiraba el bucle y sus tests.
- *Llamar a las órdenes sin interfaces ni dobles*: obligaba a rehacer los tests de `factory`.

**Consecuencias:** la SF depende de que las órdenes estén instaladas (las deja el instalador). Los errores
se clasifican por código y, en algunos casos, por el texto del mensaje, que es parte del contrato de las
órdenes. Cómo se usan `git-manager.sh` y `agent-sandbox.sh`, en ADR-09, ADR-10 y ADR-11.

## ADR-09 · Un clon y un worktree por issue en la carpeta de trabajo; git-manager hace todo lo que toca el remoto

**Contexto:** la SF necesita una rama por issue en la que trabajen los agentes, y crearla, ponerla al
día, subirla y fusionarla en la rama de desarrollo son las operaciones que git-manager ya hace para los
skills `do-git-*`.
**Decisión:**
- El clon está en `<carpeta_trabajo>/clon`, se queda en la rama de desarrollo y es la carpeta principal
  de git-manager.
- Cada issue tiene su worktree, `<carpeta_trabajo>/clon-wt-issue_<N>_<slug>`, creado con
  `start --carpeta`.
- El slug es el de la carpeta de planes con `_` y se fija al crear la rama.
- `start`, `pull`, `update`, `push`, `close` y `remove` hacen todo lo que toca el remoto o la rama de
  desarrollo, o hace merges.
- La SF solo lanza git para clonar, hacer fetch, leer y escribir en local en el worktree del issue:
  commit de restos, volver a un commit sin bajar de lo publicado y limpiar.

**Alternativas descartadas:**
- *Worktrees en el sitio por defecto de git-manager*: todo lo de una factoría va en su carpeta.
- *Llevar las lecturas y la escritura local a git-manager*: metía en él cosas que solo usa la SF.
- *Hacer el merge de la rama de desarrollo dentro de la VM*: mantenía git propio en la SF.
- *Un slug fijo para todas las ramas*: el nombre de la rama no diría nada.

**Consecuencias:** la máquina necesita bash 4 y git 2.38. Cómo se hace, en
[workspace](../managers/workspace/workspace.md).

## ADR-10 · Una VM de agent-sandbox por cada agente, sobre el worktree del issue

**Contexto:** cada sesión de agente necesita un sitio aislado donde trabajar sobre el código del issue,
sin credenciales de GitHub ni acceso a la máquina de la persona.
**Decisión:**
- Cada agente es un `agent-sandbox.sh run --git rw` sobre el worktree, con `--no-user-config`,
  `--skills` (los del Brain, extraídos al arrancar en `<carpeta_trabajo>/brain/skills`), `--mount` de
  la carpeta de entrada de la sesión, `--json-schema` y `--no-ask`.
- La SF lee `result.json` y comprueba los ficheros tocados y la ascendencia del commit final.

**Alternativas descartadas:**
- *Reutilizar una VM entre agentes*: agent-sandbox no lo hace, y crear una VM cuesta poco frente a una
  sesión.
- *Una VM por issue que viva entre vueltas, a la que copiar los skills y de la que traer los commits*:
  todo el manejo de las VM quedaba como código de la SF.

**Consecuencias:** la red de las VM es la de agent-sandbox, todo internet (GitHub incluido) menos la red
local (ADR-04 de [`agent-sandbox/ADR.md`](../../agent-sandbox/ADR.md), y ADR-12). La VM no lleva token ni
credenciales, así que desde ella no se sube nada; en un repositorio público el agente puede leer sin ellas
lo que hay en GitHub. Eso no protege a la máquina de lo que el agente deje en el `.git` (ADR-13). Los
commits del agente quedan directamente en el worktree. Lo que se lanza, en
[sandboxes](../managers/sandboxes/sandboxes.md).

## ADR-11 · La red de seguridad del cierre es `git-manager close --verificar` con `agent-sandbox exec`

**Contexto:** lo que hay que verificar antes de subir la fusión es el squash sobre la rama de desarrollo,
en una VM limpia.
**Decisión:** `close` hace el squash en un worktree temporal y, antes de subirlo, lanza
`agent-sandbox.sh exec --project "$GIT_MANAGER_WORKTREE" ... -- sh
.claude/skills/do-software-factory-build/proyecto.sh verificar`. Si sale con 13, la verificación ha
fallado y no se ha subido nada.
**Alternativas descartadas:**
- *Verificar el worktree del issue antes de `close`*: verifica el issue, no el squash fusionado con la
  rama de desarrollo.

**Consecuencias:** cada intento de `close` que llega a verificar tiene su carpeta de resultados (ver el
[tema del bucle](../factory/bucle/TEMA.md), página «Terminado y la red de seguridad»).

## ADR-12 · Sin lista `red` ni bloqueo de GitHub, y sin plantilla propia del Brain

**Contexto:** una factoría podría limitar la red de cada VM a una lista de dominios y bloquear GitHub, y
cada Brain podría traer la imagen de sus VM.
**Decisión:** se usan la red y la plantilla `agent-sandbox:latest` de agent-sandbox. La configuración no
tiene ningún campo de red y un Brain no lleva `plantilla/`. La protección frente a GitHub es que la VM no
lleva token. La SF exige `agent-sandbox.sh setup --check` al arrancar.
**Alternativas descartadas:**
- *Restringir la red en agent-sandbox*: su red es todo internet menos la red local (ADR-04 de
  [`agent-sandbox/ADR.md`](../../agent-sandbox/ADR.md)).
- *Una opción `--template` en agent-sandbox*: la plantilla de agent-sandbox ya trae lo que necesitan los
  agentes de la fábrica.

**Consecuencias:** el agente tiene internet abierto y puede enviar fuera lo que vea en el proyecto. La SF
no tiene requisitos de máquina propios para las VM.

## ADR-13 · Se acepta que un agente pueda dejar en el `.git` un gancho que `git-manager.sh` ejecute en el host

**Contexto:** cada agente se lanza con `--git rw` (ADR-10): el `.git` del clon se monta con escritura, con
`hooks` y `config` de solo lectura por encima. Ese solo lectura solo lo impone la VM, y el agente tiene
`sudo` en ella, así que puede quitarlo; además hay huecos que no necesitan `sudo` (ADR-21 de
[`agent-sandbox/ADR.md`](../../agent-sandbox/ADR.md)). Después, `git-manager.sh` trabaja en el host sobre
ese clon con los ganchos y filtros del repositorio, que reciben en el entorno la cabecera con el token de la
factoría (ver [git-manager](../../git-manager/arquitectura.md#entorno-de-git)). El git propio del Engine
va sin ganchos ni fsmonitor (ADR-13 de [`git/ADR.md`](../integraciones/git/ADR.md)); `git-manager.sh`, no.
Así que un agente engañado por contenido de terceros podría dejar un gancho que ejecute código en la
máquina de la persona, con sus permisos y con el token. El Engine solo da al agente texto de cuentas con
permiso de escritura, pero el agente tiene internet y puede leer lo que quiera: una página, el texto de un
issue o un comentario de un repositorio público, un paquete que instale. No se ha probado en la SF.
**Decisión:** se acepta el riesgo. El [README del Engine](/software-factory/README.md) lo avisa a quien
lanza una factoría.
**Alternativas descartadas** (no elegidas por ahora):
- *Lanzar `git-manager.sh` con los ganchos desactivados y comprobar tras cada sesión que los ganchos y la
  configuración de git no han cambiado*.
- *Un clon desechable por agente*, del que solo se traigan los commits.

**Consecuencias:** la VM aísla al agente mientras trabaja, pero no lo que el git del host haga después con
ese `.git`. Lo que el agente escriba en él no está entre los ficheros tocados que comprueba la SF.
