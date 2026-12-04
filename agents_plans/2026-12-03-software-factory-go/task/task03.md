---
type: tecnico
title: Tarea 03 · Paquete logging
description: Handler de slog con el formato de línea de la especificación, fichero rotado por día con borrado a los 30 días y token tachado.
---

# Tarea 03 · Paquete `logging`

## Objetivo

Tener el log del Engine con el formato de la especificación, a la vez en fichero (rotado por día) y en la salida estándar, y sin el token aunque alguien lo cuele.

## Depende de

Tarea 01. La tarea 02 no hace falta: `logging` recibe cadenas a tachar.

## Qué hay que hacer

En `engine/internal/logging/`:

```go
func New(dir string, stdout io.Writer, redact ...string) (*slog.Logger, io.Closer, error)
```

- **`lineHandler`** (implementa `slog.Handler`): escribe `2026-12-03 10:15:02 [issue-12] mensaje clave=valor`.
  - Si no hay atributo `issue`, el prefijo es `[factory]`; si lo hay, `[issue-N]`, y ese atributo no se repite al final.
  - El resto de atributos va al final como `clave=valor`. Los valores con espacios van entre comillas.
  - Funcionan `WithAttrs` y `WithGroup`: `logger.With("issue", 12)` da el logger del issue.
- **`dailyFile`** (`io.Writer`) sobre `<dir>/engine.log`:
  - al primer `Write` de un día nuevo, renombra `engine.log` a `engine-AAAA-MM-DD.log` (el día del contenido) y abre otro;
  - borra los `engine-*.log` de más de 30 días;
  - sin lumberjack.
- El destino es un `io.MultiWriter` del fichero y `stdout`, y pasa por un `strings.Replacer` que cambia cada cadena de `redact` por `***`. Es la segunda barrera; la primera es `config.Secret`.
- El día y la hora salen del reloj real. Para probar la rotación, se inyecta la fecha con un campo `now func() time.Time` sin exportar dentro de `dailyFile`, **o** se prueba con `testing/synctest`. Hay que preferir `synctest` si basta (arquitectura §1: sin interfaz de reloj).
- El fichero se crea con permisos 0600 y la carpeta con 0700.

## Fuera de esta tarea

- Montar el log en `main` (tarea 24).

## Cómo se prueba que está hecha

```bash
go test ./engine/internal/logging/...
golangci-lint run
```

- [x] Una línea sin `issue` sale con `[factory]`, y una con `With("issue", 12)` sale con `[issue-12]`, con los atributos al final.
- [x] El token pasado en `redact` sale como `***` en el fichero y en `stdout`.
- [x] Al cambiar de día se crea `engine-<día anterior>.log` y un `engine.log` nuevo.
- [x] Los ficheros de más de 30 días se borran y los recientes no.
- [x] Varias líneas escritas seguidas no se mezclan (un `Write` por línea).

## Referencias

- `../especificacion.md` §9.2.
- `../arquitectura.md` §3.2, decisión 14.

## Al terminar

- `go test ./...` y `golangci-lint run` en verde.
- `/do-git-commit` y marcar la tarea en `../task.md`.
