---
description: Cómo se compila el módulo Go (go.mod sin toolchain, la release con GoReleaser), cómo se lanza el Engine a mano (el cerrojo, un repositorio sin do-software-factory-build, --brain, comprobar que el token no se filtra, un token inventado), cómo se saca una versión con la etiqueta v0.N.0 y por qué el lanzador y el Engine publicado tienen que casar, qué reglas del linter no se tocan (depguard también en las pruebas, que por eso lanzan procesos con proc, y sus reglas de capa), las trampas de golangci-lint v2 que condicionan su configuración, las reglas generales de los tests (los tags e2e, integration y skills, con las variables SF_IT_AGENTSANDBOX y SF_SKILLS, el git-manager.sh real, synctest, procesos hijo), cómo se lanza la prueba de arquitectura de las capas y cómo probar una regla de depguard sobre una biblioteca que no está en go.mod.
---

# Compilar, lanzar, probar y pasar el linter en la Software Factory

Las órdenes de compilar y probar están en [`/software-factory/DETALLES.md`](/software-factory/DETALLES.md#cómo-se-prueba) y se lanzan desde
`/software-factory/` después de `source ~/.profile` (ver [entorno](entorno.md)). La configuración
del linter es [`/software-factory/.golangci.yml`](/software-factory/.golangci.yml) y lo que vigila
se cuenta en [Linter](#linter).

## Compilar

- `go build ./engine/cmd/software-factory` deja el binario `software-factory` en la raíz del módulo;
  `.gitignore` lo ignora.
- `go.mod` lleva solo la línea `go` con la versión instalada, sin `toolchain`: si son iguales,
  `go mod tidy` la borra y escrita a mano `go build` pide pasar `go mod tidy` (ADR-01 de
  [ADR.md](ADR.md)).
- La release la hace GoReleaser al subir una etiqueta `vX.Y.Z`: el workflow
  [`/.github/workflows/release.yml`](/.github/workflows/release.yml) usa
  [`/software-factory/.goreleaser.yaml`](/software-factory/.goreleaser.yaml) y publica en GitHub un
  `tar.gz` con el binario y los README, más `checksums.txt`. Solo hay Linux x86-64 (la fábrica depende
  de agent-sandbox, que pide KVM, sbx y docker) y el binario sale estático (`CGO_ENABLED=0`). Para probar la configuración sin
  publicar nada, desde `/software-factory/`: `goreleaser release --snapshot --clean` (deja `dist/`,
  que `.gitignore` ignora). El nombre de la etiqueta no lleva el prefijo `software-factory/`, así que
  Go no la toma por una versión del módulo.

## Lanzar el Engine a mano

Cómo se lanza una factoría (opciones, códigos de salida, dónde va el log, qué hace al arrancar y
cómo se para) está en el [README del Engine](/software-factory/README.md#lanzar-una-factoría), que
es la guía de uso, y en sus [detalles](/software-factory/DETALLES.md); aquí no se repite. Lo que
`main` hace al parar, en
[main y e2e](/agents_wiki/software-factory/factory/main-y-e2e.md#main-del-engine). Lo que sirve
además al desarrollar:

- `go build -o <binario> ./engine/cmd/software-factory` y `<binario> --config <factoría>.json`. Las
  opciones están en `usage`, en
  [`main.go`](/software-factory/engine/cmd/software-factory/main.go).
- **El cerrojo** es `/run/lock/software-factory-<dueño>-<repo>-<6 hex>.lock`; `lslocks` dice qué
  proceso lo tiene. El fichero se queda al acabar, y es lo normal (ver [lock](../primitivas/lock/lock.md)).
- **Un repositorio sin el skill `do-software-factory-build`** en la rama de desarrollo deja el arranque esperando
  cada `espera_min`, con el motivo en el log, después de clonar: sirve para ver el clon y el log sin
  que el Engine coja issues.
- **`--brain <carpeta>`** carga el Brain de esa carpeta en vez del embebido: con una copia de
  `brain/java-angular` sin algo que pide (`brain.json`, el skill de una fase) se ve el «Brain
  inválido».
- **Que el token no se filtra** (en `clon/.git/config`, el log o la salida) se mira con un script
  que lo lee del JSON de la factoría y solo cuenta apariciones, sin escribirlo nunca: un `grep` con
  el token en la orden lo deja en el historial y en `ps`.
- **Con un token inventado** el Engine sale con 1 al comprobarlo (401), antes de clonar y después
  del cerrojo y del Brain: vale para probar esos dos pasos sin tocar el clon de una factoría.

## Sacar una versión

Cada versión es una etiqueta `v0.N.0`: solo se incrementa el **dígito de en medio** (`v0.1.0`,
`v0.2.0`, `v0.3.0`…) y los otros dos se quedan en 0. No hay versiones de arreglo (`v0.1.1`) ni
mayores: un arreglo es otra versión del dígito de en medio. El nombre de la etiqueta no lleva el
prefijo `software-factory/`, así que Go no la toma por una versión del módulo. El proyecto es de una
sola persona y el Engine se publica como un binario de Linux x86-64 en las releases de GitHub.
`software-factory --help` sigue enseñando la revisión de git, no el número de la etiqueta. Con el
trabajo ya subido a `master`, desde cualquier carpeta del repositorio:

```bash
ultima=$(git tag --list 'v*' --sort=-v:refname | head -1)        # vacía si aún no hay ninguna
siguiente=$(echo "${ultima:-v0.0.0}" | awk -F. '{printf "%s.%d.0\n", $1, $2+1}')
git tag "$siguiente" && git push origin "$siguiente"
```

Subir la etiqueta lanza el workflow `release` (pestaña Actions de GitHub), que tarda un par de
minutos y deja la versión en las releases del repositorio. Si falla, el log de esa ejecución dice por
qué; para repetirla se borra la etiqueta (`git push origin :refs/tags/<etiqueta>` y `git tag -d
<etiqueta>`) y se vuelve a subir. Antes de etiquetar se puede probar la configuración sin publicar
nada con `goreleaser release --snapshot --clean` (ver arriba).

**El lanzador y el Engine tienen que casar.** El lanzador
([`bin/software-factory`](/software-factory/bin/software-factory)) es del kit y se actualiza con
`git pull`; el Engine es el de la última release. Como el Engine rechaza un campo que no conoce y uno
obligatorio que falta, un cambio en los campos de la configuración no llega a quien instala hasta que se
publica una versión.

## Linter

`golangci-lint run` comprueba también el formato (`gofumpt` y `goimports`); `golangci-lint fmt`
lo arregla y `golangci-lint fmt --diff` enseña qué cambiaría.

Reglas al tocar el código:

- Un aviso del linter se arregla en el código: nada de `//nolint` ni de cambiar `.golangci.yml`
  para que pase, salvo que lo pida una decisión de [ADR.md](ADR.md).
- Las reglas de `depguard` (`$all`) miran también los `_test.go`: un test que lance un proceso lo
  hace con `proc` (`engine/internal/primitivas/proc`), no con `os/exec`.
- **Reglas de capa de `depguard`** (ADR-05 de [ADR.md](ADR.md); qué prohíbe cada una, en
  [capas](arquitectura.md#cómo-se-cumple-y-se-vigila)): `capa-primitivas`, `capa-integraciones`,
  `capa-protocolos`, `capa-managers`, `nadie-importa-cmd` y `fakes-solo-en-pruebas`. La regla de
  los protocolos de la SF se llama `protocolos` (y la de `protocolos/config`, `config`), y la que
  prohíbe a la producción de `factory` importar integraciones, `factory` (ADR-06). Un
  paquete nuevo con imports de otra capa se arregla moviéndolo a su capa o cambiando el import, no
  la regla.
- Una interfaz de más de 10 métodos solo vale en `integraciones/github/github.go` y
  `protocolos/comment/comment.go` de `engine/internal/`, hasta 25 (ADR-02). Una interfaz de borde
  nueva en otro fichero obliga a cambiar la ruta de esa exclusión.

## Trampas de golangci-lint v2 (2.15)

- **Rutas de `exclusions.rules`**: se resuelven respecto a la carpeta de `.golangci.yml`, así que
  `^engine/...` funciona aunque el linter se lance desde una subcarpeta.
- **`pkg` de `depguard` casa por prefijo**: `.../internal/integraciones/git` casaría también con
  `.../internal/integraciones/github`. Para un paquete concreto se ancla con `$`
  (`.../internal/integraciones/git$`, como en la regla `protocolos`); sin `$`, la capa entera
  (`.../internal/integraciones`) es lo que usan las reglas de capa.
- **No se puede ajustar un linter por ruta**: los ajustes de `linters.settings` son para todo el
  módulo. Un tope distinto en unos ficheros se emula con una exclusión por `path` y `text` del
  mensaje (ADR-02).
- **`revive:var-naming` ya no mira los nombres de paquete** (`utils`, `common`…): lo hace
  `package-naming` (ADR-03).
- **`forbidigo` sin tipos compara texto**: `^log\.` casaría con una variable `log` de tipo
  `*slog.Logger`; por eso va con `analyze-types: true` (ADR-04). Sin anclar, `log\.` casa también
  con `slog.`.
- **`errcheck` y `fmt.Fprint*`**: no avisa si se escribe en `os.Stderr` (está en sus exclusiones),
  pero sí sobre un `io.Writer` cualquiera (ADR-01 de [`factory/ADR.md`](../factory/ADR.md)).
- **`gosec` G304** avisa de `os.ReadFile(ruta)` con la ruta en una variable, también si la ruta es
  un `filepath.Join(...)` de literales y también en los tests. Se arregla con
  `os.ReadFile(filepath.Clean(ruta))`, sin `//nolint`.
- **`gosec` G302** avisa de un `os.Chmod` con una constante que lleve el bit de ejecución, aunque
  sea restrictiva (`0o500`). En un test que quite permisos se lee el modo con `os.Stat`, se le
  quitan bits (`&^0o222`) y al acabar se restaura. Un guion de prueba ejecutable se escribe con
  `0o600` (G306 avisa de un `os.WriteFile` con más) y luego se hace
  `os.Chmod(ruta, modo|0o100)` con el modo de `os.Stat` (`writeScript` en
  [`integraciones/git/config_test.go`](/software-factory/engine/internal/integraciones/git/config_test.go)).
- **`gosec` G101** toma por una credencial escrita en el código una constante de nombre `token` con
  un valor de mucha entropía, también en los tests (`"ghp_tokenDePrueba1234567890"` salta;
  `"ghp_secreto123"` pasa). En un test se usa un token de prueba corto, sin `//nolint`.
- **`staticcheck` ST1005** toma un mensaje de error que acaba en `..` por uno que acaba en
  puntuación y lo rechaza. Se arregla poniendo los puntos entre comillas (`«..»`).
- **`unparam`** mira también los helpers de los tests: avisa de uno que siempre recibe el mismo
  argumento.
- **`funlen`** (80 líneas, 50 sentencias) mira también los tests: una tabla de casos larga va en
  una función aparte que la devuelve (`invalidCases()` en
  [`protocolos/brain/load_test.go`](/software-factory/engine/internal/protocolos/brain/load_test.go)) y el test solo la
  recorre.

## Tests

- **Nunca se lanzan con variables `GIT_*` que digan a git qué repositorio usar** (`GIT_DIR`,
  `GIT_INDEX_FILE`, `GIT_WORK_TREE`…): las pruebas que lanzan git real escribirían en ese
  repositorio. Un paquete que pruebe con git real lleva un `TestMain` con
  `git.ClearInheritedRepo()`. Qué pasó y cómo se arregla, en [git](../integraciones/git/git.md).
- **La e2e del Engine**
  ([`e2e_test.go`](/software-factory/engine/cmd/software-factory/e2e_test.go)) es la única prueba de Go
  contra GitHub real y lleva `//go:build e2e`: `go test ./...` y `golangci-lint run` no la ven. Se
  comprueba que compila con `go vet -tags e2e ./...` y `golangci-lint run --build-tags e2e`, y solo la
  lanza la persona, porque escribe en GitHub y gasta cuota de Claude (dos sesiones). La orden con que
  se lanza, qué necesita y qué deja, en
  [main y e2e](/agents_wiki/software-factory/factory/main-y-e2e.md#prueba-del-engine-contra-github-agent-sandbox-y-claude-e2e).
  Las órdenes de GitHub se prueban en real con [`github/tests/e2e.sh`](/github/tests/e2e.sh).
- **La prueba contra una VM de verdad lleva `//go:build integration`** y solo corre con
  `SF_IT_AGENTSANDBOX=1`:
  `SF_IT_AGENTSANDBOX=1 go test -tags integration -run Integration
  ./engine/internal/integraciones/agentsandbox/...`. `go test ./...` y `golangci-lint run` no la ven:
  el linter se pasa también con `golangci-lint run --build-tags integration`, y que compila se
  comprueba con `go vet -tags integration ./...`. Necesita que `agent-sandbox.sh setup --check` salga
  con 0, lanza un agente con Haiku (gasta cuota) y tarda unos 30 s (ver
  [agentsandbox](../integraciones/agentsandbox/agentsandbox.md#pruebas)).
- **Las pruebas de `gitmanager` usan el `git-manager.sh` real** del kit y van en `go test ./...`; se
  saltan si la máquina no puede lanzarlo (ver
  [gitmanager](../integraciones/gitmanager/gitmanager.md#pruebas)).
- **El banco de pruebas de los skills del Brain lleva `//go:build skills`** y solo corre con
  `SF_SKILLS=1`: lanza los skills en VM de agent-sandbox. Cómo se lanza y qué necesita, en
  [su tema](/agents_wiki/software-factory/factory/banco-de-skills/TEMA.md).
- `go vet`, que también lanza `go test`, avisa de un verbo que no casa con el tipo (`%d` sobre un
  string) si el formato es un literal. Un test que pruebe varios verbos sobre el mismo valor los
  pone en una variable (`for _, verb := range []string{...}`).
- `forbidigo` prohíbe `time.Sleep` también en los tests. Lo que dependa del reloj (esperas, la
  fecha) se prueba dentro de `synctest.Test` y el reloj falso se avanza con `<-time.After(d)`. Un
  test que dependa de la fecha y no vaya en `synctest` puede fallar si se lanza al cruzar la
  medianoche. Más en [el log del Engine](../primitivas/logging/log.md#pruebas).
- Dentro de `synctest`, una espera que reintenta con `time.After` y no acaba nunca cuelga la prueba
  en vez de fallar: se le pasa un contexto con plazo. Más en [lock](../primitivas/lock/lock.md#pruebas).
- Las pruebas que lanzan procesos reales se sincronizan con lo que escribe el proceso, no con
  esperas fijas. Más en [proc](../primitivas/proc/proc.md#pruebas-con-procesos-reales).
- **Un proceso hijo escrito en Go** es el propio binario de la prueba: se relanza `os.Args[0]` con
  `proc` (no `os/exec`), `-test.run=^TestChildProcess$` y una variable de entorno que lo activa; sin
  ella, `TestChildProcess` se salta. El resultado que espera la prueba tiene que ser un código de
  salida distinto de 0: un hijo al que no le llega la variable sale con 0 y daría un falso
  aprobado. Ejemplo en
  [`lock_test.go`](/software-factory/engine/internal/primitivas/lock/lock_test.go).

## La prueba de arquitectura

Las capas del Engine (ver [capas](arquitectura.md)) las vigilan depguard y una prueba normal de Go,
que `go test ./...` ya lanza. Sola, desde `/software-factory/`:

```bash
go test ./engine/internal/arquitectura
```

Con `go list` compara lo que importa cada paquete de `engine/` (y sus pruebas) con la tabla `layers` de
[`arquitectura_test.go`](/software-factory/engine/internal/arquitectura/arquitectura_test.go). Al
añadir un paquete hay que ponerlo en esa tabla y en la carpeta de su capa: sin capa, o en otra
carpeta, la prueba falla. Si falla, el mensaje dice qué paquete importa qué y de qué capa. Se arregla
en el código (el import o la carpeta), no en la prueba. Comprueba también que la producción de `factory`
no importa `proc`, `lock` ni ningún paquete de `integraciones/` (si falla, lo que necesita lo tiene que
reexportar el manager con un alias en su `types.go`, ADR-06 de [ADR.md](ADR.md)); sus pruebas sí pueden
importarlas. Lleva casos negativos (`TestCheckDetectsViolations` y `TestCheckFactoryDetectsTools`) que
comprueban que detecta cada violación; si se tocan las reglas, se mantienen.

## Probar una regla de `depguard` sobre una biblioteca que no está en `go.mod`

Para ver que una regla que limita una biblioteca a un paquete falla fuera de él sin añadir la
biblioteca al módulo: se copia el módulo a `/tmp`, se crea allí un módulo falso con la ruta de la
biblioteca, se apunta a él con una directiva `replace` en el `go.mod` de la copia, se importa desde
otro paquete y se lanza `golangci-lint run` en la copia. El módulo real no se toca. Con una
biblioteca que ya está en `go.mod` basta con importarla desde otro paquete en la copia.
