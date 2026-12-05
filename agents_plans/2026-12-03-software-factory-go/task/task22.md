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

- [x] Los métodos nuevos están en la interfaz `Sandboxes`.
- [x] Unitaria: `DaemonNeedsRestart` con salidas grabadas, la normal y la de «needs to restart».
- [x] Integración: `BuildTemplate` con una plantilla mínima (`FROM docker/sandbox-templates:claude-code` y un `RUN true`), y después `TemplateAge` dice que existe y es reciente.
- [x] Integración: `Prepare` (tarea 21) con esa plantilla crea el sandbox.
- [x] Integración: `Secrets` incluye `anthropic`.
- [x] **A mano**: construir la plantilla real `software-factory-java-angular:<hash>` con el contexto de `brain/java-angular/plantilla`. Dentro de un sandbox creado con ella: `google-chrome-stable --version`, `java -version`, `claude --version` (versión reciente) y que `claude -p --help` lista `--json-schema`.
- [x] «Resultado» dice cómo se lee la edad de la plantilla.

## Resultado

Medido el 2026-12-05 con sbx v0.55.0 y Docker 29.10.1.

- **Edad de la plantilla**: se lee el campo `created_at` (RFC 3339, UTC) de la entrada de `sbx template ls --json` cuyo `repository` y `tag` son los de la etiqueta. sbx guarda el nombre normalizado de Docker: `software-factory-java-angular:390fd1967d62` sale con `repository` `docker.io/library/software-factory-java-angular` y `tag` `390fd1967d62`. `created_at` es la fecha de creación de la imagen, no la de la carga: con `docker build --no-cache` es la de la construcción, pero una imagen vieja cargada hoy saldría vieja. `sbx template inspect` solo funciona con `--cloud`, y `docker image inspect` no hace falta: lo que cuenta es lo que hay en sbx.
- **Plantilla real**: `software-factory-java-angular:390fd1967d62`, creada el 2026-12-05T10:05:03Z. Ocupa 3,21 GB en Docker y 3,27 GB en sbx, que pasan a 3,70 GB al crear el primer sandbox. El id de la imagen en sbx (`sha256:d475515e…`) no es el de Docker (`d206fad6cc15`). Se queda cargada para la fábrica.
- **Tiempos** (`BuildTemplate`, 1 min 16 s en total): `docker build --pull --no-cache` unos 37 s, `docker image save` 27,0 s, `sbx template load` 11,9 s. Save y load caben de sobra en el límite corto de 5 min: no llevan límite propio. `TemplateAge` justo después: 38,5 s y existe. `Prepare` con la plantilla: 17,0 s. La prueba de integración con la plantilla mínima tarda unos 42 s (`TestTemplateIT`) y todas las de integración del paquete, unos 165 s.
- **Dentro de un sandbox creado con ella**: Google Chrome 158.0.8127.107; openjdk 25.0.4.1 (`java -version` escribe antes «Picked up JAVA_TOOL_OPTIONS: -Dhttp.proxyHost=gateway.docker.internal…»); claude 2.1.337; `claude -p --help` lista `--json-schema`.
- **`sandbox-kit-assembled`**: al crear el primer sandbox con una plantilla, sbx le añade el kit de claude y deja una segunda etiqueta `docker.io/library/sandbox-kit-assembled:<hex>` sobre la misma imagen (mismo id y mismo `created_at`). Las anteriores desaparecieron sin que nadie las borrara: sbx parece quedarse solo con la última. No hay que tocarlas.
- **`docker build --pull`** trae la base de Docker Hub si hay una más nueva y entonces mueve la etiqueta local de Docker `docker/sandbox-templates:claude-code` (la plantilla de sbx con ese nombre no cambia). En estas pruebas no la movió: seguía en `b6c6b27b563d`.
- **`Secrets`**: `sbx secret ls -g --json` da `{"secrets":[{"scope","type","name","secret"}],"custom_secrets":[],"env_only_count":0,"shadowed_services":[]}`; el campo `secret` es un estado (`(oauth configured)`) y no se lee. Solo los globales (decisión del decididor): uno de ámbito sandbox no da el login a los sandboxes nuevos ni lo pone el proxy en todos. Hoy hay `anthropic`.
- **Aviso de reinicio del daemon**: no se ha podido capturar (haría falta actualizar sbx). `testdata/sbx-daemon-restart.stderr` está reconstruido con los textos del binario de sbx 0.55 («Docker Sandboxes has been updated and needs to restart; all running sandboxes will be stopped», «daemon restart declined by user», «%w; run sbx daemon restart»). No se sabe si sbx lo escribe en stdout o en stderr: `DaemonNeedsRestart` mira las dos, como la versión en bash (`2>&1`), y solo cuando la orden falla. `sbx version` no consulta el daemon: por eso se usa `sbx ls --json`. `RestartDaemon` no se ha lanzado de verdad (prueba unitaria con un `sbx` falso).

## Cambios respecto al plan

- **El `Read` del tar del contexto de `docker build` no puede bloquearse sin fin** (de la tarea 04): `proc.Run` espera a la copia de `Stdin`, aunque venza el límite, y no puede cortar un `Read` bloqueado. Se genera en memoria desde el `fs.FS` (por ejemplo en un `bytes.Buffer`), sin carpeta temporal y sin un `io.Pipe` con una goroutine: las goroutines solo están en `proc` (arquitectura principio 10).
- **Cómo llega el límite vencido de `docker build`** (de la tarea 04): `proc.Run` devuelve un error sin tipo con `Result.LimitHit`, nunca `*proc.ExitError`. Para que sea infraestructura (arquitectura §7 clase 2), `sandbox` lo convierte, mirando `LimitHit`, en un error que `classify` (tarea 25) reconozca, como hace con el límite de las órdenes `sbx` (`ErrUnavailable`, tarea 20).
- **El daemon de sbx que arranque `RestartDaemon` tiene que salir del grupo de procesos** (de la tarea 04): al volver, `proc.Run` manda SIGKILL al grupo de la orden. El daemon real de sbx ya lo hace (tiene su propia sesión y la entrada y las salidas en `/dev/null`); si no, moriría con la orden.

- **Los fallos de docker y del tar de la imagen envuelven `ErrUnavailable`** (por decisión de la persona): su texto pasa a «sbx, docker o una orden del Engine en el sandbox ha fallado» y arquitectura §3.11 y §7 lo recogen. `BuildTemplate` se llama sin issue elegido, así que es infraestructura sin preguntar a `Exists` (ver tarea 25). Solo un fallo al montar el contexto desde el `fs.FS` sale sin él.
- **`Secrets` da solo los secretos globales** (`sbx secret ls -g`): ver «Resultado».

## Referencias

- `../especificacion.md` §6.1.5 (daemon y `anthropic`), §6.1.6 (secreto `github`), §8.6, §8.9.
- `../arquitectura.md` §3.11, §8 (cerrojos), decisiones 10-12.

## Al terminar

- `go test ./...` y `golangci-lint run` en verde.
- `/do-git-commit` y marcar la tarea en `../task.md`.
