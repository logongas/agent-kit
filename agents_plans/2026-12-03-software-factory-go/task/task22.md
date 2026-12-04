---
type: tecnico
title: Tarea 22 · Paquete sandbox (daemon, secretos y plantilla)
description: DaemonNeedsRestart, RestartDaemon, Secrets, TemplateAge y BuildTemplate con docker build por stdin, docker save y sbx template load; construir la plantilla real de java-angular.
---

# Tarea 22 · Paquete `sandbox`: daemon, secretos y plantilla

## Objetivo

Que el Engine pueda:

- saber si el daemon de sbx necesita reiniciarse;
- reiniciarlo;
- consultar los secretos de sbx;
- construir y cargar la plantilla del Brain.

Al acabar, la plantilla real de `java-angular` está construida y cargada en sbx.

## Depende de

Tareas 09 (`Brain.Template`, solo para la prueba a mano: `sandbox` no importa `brain` ni `lock`) y 21.

## Qué hay que hacer

**Interfaz del paquete** (arquitectura principio 1 y §5): los métodos de esta tarea se añaden también a la interfaz `Sandboxes` de `sandbox.go` (tarea 20).

En `engine/internal/sandbox/`:

```go
func (s *sandboxes) DaemonNeedsRestart(ctx context.Context) (bool, error)
func (s *sandboxes) RestartDaemon(ctx context.Context) error           // sbx --no-input daemon restart
func (s *sandboxes) Secrets(ctx context.Context) ([]string, error)     // nombres de sbx secret ls
func (s *sandboxes) TemplateAge(ctx context.Context, tag string) (time.Duration, bool, error) // edad, existe
func (s *sandboxes) BuildTemplate(ctx context.Context, tag string, buildCtx fs.FS, tmpDir string) error
```

- **`DaemonNeedsRestart`**:
  - una orden barata de sbx (`sbx ls --json` o `sbx version`);
  - si la salida dice «needs to restart» o «sbx daemon restart» (especificación §8.6), es true.
  - Mirar en `/home/logongas/Documentos/desarrollo/bucle-ralph/prueba-bucle-ralph/factory/util/sandbox.sh` cómo lo detecta la versión en bash.
- **`BuildTemplate`**:
  - `buildCtx` es el `fs.FS` de `plantilla/` que da `Brain.Template()`: solo eso es el contexto (arquitectura decisión 12);
  - `docker build --pull --no-cache -t <tag> -` con el contexto como tar por stdin, generado desde el `fs.FS` sin carpeta temporal;
  - después `docker image save -o <tmpDir>/<fichero>.tar <tag>` y `sbx template load <fichero>`;
  - borra el fichero al acabar;
  - límite de 60 min para `docker build` (arquitectura §8); un fallo de docker es infraestructura (arquitectura §7).
- **`TemplateAge`**: fecha de creación de la plantilla en sbx (`sbx template ls --json` o lo que ofrezca sbx v0.55; si no, `docker image inspect`). Lo que se use se apunta en «Resultado».
- Los cerrojos de máquina (daemon y plantilla) **no** se cogen aquí: los coge `factory` (tareas 24-25). `sandbox` solo ejecuta. Lo que hace `factory` con ellos (arquitectura §8):
  - daemon: mira `DaemonNeedsRestart` sin cerrojo; si hace falta, coge el exclusivo, **vuelve a mirar `DaemonNeedsRestart`** (otra factoría puede haberlo reiniciado mientras esperaba) y solo entonces llama a `RestartDaemon`;
  - plantilla: con el exclusivo cogido, **vuelve a mirar `TemplateAge`**: no construye solo si la etiqueta existe **y** no tiene más de 7 días (mirar solo si existe impediría reconstruirla por edad).

  Por eso `TemplateAge` tiene que dar la edad, no solo si existe.

## Fuera de esta tarea

- Decidir cuándo reiniciar o reconstruir (tareas 24 y 25).

## Cómo se prueba que está hecha

```bash
go test ./engine/internal/sandbox/...
SF_IT_SBX=1 go test -tags integration ./engine/internal/sandbox/...
golangci-lint run
```

- [ ] Los métodos nuevos están en la interfaz `Sandboxes`.
- [ ] Unitaria: `DaemonNeedsRestart` con salidas grabadas, la normal y la de «needs to restart».
- [ ] Integración: `BuildTemplate` con una plantilla mínima (`FROM docker/sandbox-templates:claude-code` y un `RUN true`), y después `TemplateAge` dice que existe y es reciente.
- [ ] Integración: `Prepare` (tarea 21) con esa plantilla crea el sandbox.
- [ ] Integración: `Secrets` incluye `anthropic`.
- [ ] **A mano**: construir la plantilla real `software-factory-java-angular:<hash>` con el contexto de `brain/java-angular/plantilla`. Dentro de un sandbox creado con ella: `google-chrome-stable --version`, `java -version`, `claude --version` (versión reciente) y que `claude -p --help` lista `--json-schema`.
- [ ] «Resultado» dice cómo se lee la edad de la plantilla.

## Resultado

_(Se rellena al hacer la tarea.)_

## Cambios respecto al plan

- **El `Read` del tar del contexto de `docker build` no puede bloquearse sin fin** (de la tarea 04): `proc.Run` espera a la copia de `Stdin`, aunque venza el límite, y no puede cortar un `Read` bloqueado. Se genera en memoria desde el `fs.FS` (por ejemplo en un `bytes.Buffer`), sin carpeta temporal y sin un `io.Pipe` con una goroutine: las goroutines solo están en `proc` (arquitectura principio 10).
- **Cómo llega el límite vencido de `docker build`** (de la tarea 04): `proc.Run` devuelve un error sin tipo con `Result.LimitHit`, nunca `*proc.ExitError`. Para que sea infraestructura (arquitectura §7 clase 2), `sandbox` lo convierte, mirando `LimitHit`, en un error que `classify` (tarea 25) reconozca, como hace con el límite de las órdenes `sbx` (`ErrUnavailable`, tarea 20).
- **El daemon de sbx que arranque `RestartDaemon` tiene que salir del grupo de procesos** (de la tarea 04): al volver, `proc.Run` manda SIGKILL al grupo de la orden. El daemon real de sbx ya lo hace (tiene su propia sesión y la entrada y las salidas en `/dev/null`); si no, moriría con la orden.

## Referencias

- `../especificacion.md` §6.1.5 (daemon y `anthropic`), §6.1.6 (secreto `github`), §8.6, §8.9.
- `../arquitectura.md` §3.11, §8 (cerrojos), decisiones 10-12.

## Al terminar

- `go test ./...` y `golangci-lint run` en verde.
- `/do-git-commit` y marcar la tarea en `../task.md`.
