---
type: tecnico
title: Tarea 01 · Esqueleto del módulo
description: go.mod, brains.go con go:embed, brain.json y Dockerfile de java-angular, .golangci.yml y main con flags que compila y pasa el linter.
---

# Tarea 01 · Esqueleto del módulo

## Objetivo

Dejar el módulo Go creado en `agent-kit/software-factory/`, compilando y pasando el linter. El Brain `java-angular` queda embebido y `main` solo lee las flags. Es la base sobre la que se van añadiendo los paquetes.

## Depende de

Tarea 00.

## Qué hay que hacer

1. **`software-factory/go.mod`**:
   - `module github.com/logongas/agent-kit/software-factory`;
   - `go` y `toolchain` fijados a la versión instalada.
2. **`software-factory/brains.go`** (arquitectura §2, decisión 1):
   ```go
   package softwarefactory

   import "embed"

   // Brains holds every Brain under brain/<tipo>/. A new Brain is a new folder: no code changes.
   //
   //go:embed all:brain
   var Brains embed.FS
   ```
3. **`brain/java-angular/brain.json`**: el de especificación §4.2, tal cual (fases `Planeando`, `Implementando`, `Creando tests`, `Depurando`; los cinco agentes con skill, modelo y `timeout_s`; `verificar_timeout_s: 3600`).
4. **`brain/java-angular/plantilla/Dockerfile`**: copia de `/home/logongas/Documentos/desarrollo/bucle-ralph/prueba-bucle-ralph/factory/sandbox/Dockerfile`. Es la base `docker/sandbox-templates:claude-code`, con jq, Google Chrome `.deb` y `CHROME_BIN`, más `claude update` borrando las versiones viejas. Hay que conservar sus comentarios, porque explican lo aprendido.
5. **`.golangci.yml`** (golangci-lint v2) con lo de arquitectura §14:
   - linters por defecto;
   - además: `revive` (exported, var-naming, receiver-naming), `errorlint`, `nilerr`, `bodyclose`, `noctx`, `contextcheck`, `interfacebloat` (máx. 10; la excepción de 25 para `engine/internal/git/git.go`, `engine/internal/github/github.go`, `engine/internal/sandbox/sandbox.go` y `engine/internal/comment/comment.go` se deja ya escrita). **Sin `ireturn`**: los constructores devuelven la interfaz de su paquete (arquitectura principio 1 y decisión 7), `funlen` (80/50), `gocognit` (20), `unparam`, `usestdlibvars`, `gosec` excluyendo G204;
   - `depguard`: go-github y githubv4 solo en `engine/internal/github`; `os/exec` solo en `engine/internal/proc`; `agent`, `comment`, `telemetry`, `brain` y `config` sin `proc`, `git`, `github`, `sandbox`, `os/exec`, go-github ni githubv4. Las reglas miran también los `_test.go`: una prueba que lance un proceso lo hace con `proc`;
   - `forbidigo`: `^panic$`, `^log\.`, `^time\.Sleep$` y `^fmt\.Print` prohibidos fuera de `engine/cmd/`. Van anclados: sin anclar, `log\.` casa también con `slog.` y prohíbe el log (arquitectura §14);
   - formatters: `gofumpt` y `goimports`.
6. **`engine/cmd/software-factory/main.go`**:
   - flags con el paquete `flag`: `--config` (obligatoria), `--brain`, `--run-once`, `-i`/`--issue-filter` (especificación §2.1);
   - sin `--config`: mensaje de uso y código 2;
   - con `--config`: por ahora escribe «sin implementar» y sale con 1;
   - la versión sale de `debug.ReadBuildInfo()` (`vcs.revision`) y se muestra en el uso.
7. **`README.md`** mínimo:
   - qué es, cómo se compila (`go build ./engine/cmd/software-factory`) y cómo se prueba (`go test ./...`, `golangci-lint run`);
   - el **glosario** de arquitectura §1.11: Round = ronda, Turn = vuelta, Phase = fase, Column = columna, SafetyNet = red de seguridad, Doubt = duda, Answer = respuesta, Board = tablero.
8. Crear las carpetas vacías que aún no tienen ficheros solo cuando se usen. No se crean `doc.go` vacíos de paquetes que no existen.

## Cambios respecto al plan

- **`go.mod` sin línea `toolchain`**: igual a la de `go` (1.27.4), queda implícita en ella; `go mod tidy` la borra y, si se escribe a mano, `go build` pide pasar `go mod tidy`.
- **Dockerfile**: copia de la de bash salvo dos comentarios que ya no eran ciertos: la primera línea (la plantilla es del Brain, no de un proyecto) y la de `construir.sh`, que pasa a decir que el Engine la construye con `docker build --pull --no-cache` (especificación §8.9).
- **`revive` con `package-naming`**: en el revive de golangci-lint 2.15 (v1.17) los nombres de paquete prohibidos (`utils`, `common`…, arquitectura §1.2) ya no los mira `var-naming`, sino `package-naming`.
- **`forbidigo` con `analyze-types: true`**: sin los tipos compara el texto, y `^log\.` prohibía también un `*slog.Logger` guardado en una variable `log` (el nombre que usa arquitectura §5).

## Fuera de esta tarea

- Los skills del Brain (tarea 08) y la carga del Brain (tarea 08).
- Cualquier paquete de `engine/internal/`.

## Cómo se prueba que está hecha

```bash
cd ~/Documentos/desarrollo/agent-kit/software-factory
go build ./engine/cmd/software-factory
go vet ./...
golangci-lint run
./software-factory; echo $?                 # uso, código 2
./software-factory --config x.json; echo $? # «sin implementar», código 1
```

- [x] `go build` y `golangci-lint run` sin errores ni avisos.
- [x] Sin `--config`, sale con 2 y muestra las cuatro opciones.
- [x] Un fichero de prueba que haga `panic` o `time.Sleep` fuera de `cmd` hace fallar el linter (comprobarlo y borrarlo).
- [x] Un fichero de prueba que use `slog.Info` fuera de `cmd` pasa el linter (comprobarlo y borrarlo).
- [x] Una importación de `os/exec` en un paquete que no sea `proc`, también en un `_test.go`, hace fallar `depguard` (comprobarlo y borrarlo).
- [x] `brains.go` compila con `//go:embed all:brain`, porque ya existe `brain/java-angular/`.

## Referencias

- `../arquitectura.md` §1 (principios), §2 (árbol y embed), §14 (herramientas), §15 paso 1.
- `../especificacion.md` §2.1 (línea de órdenes), §4.2 (`brain.json`), §4.1 (Dockerfile).

## Al terminar

- `go test ./...` y `golangci-lint run` en verde.
- `/do-git-commit` y marcar la tarea en `../task.md`.
