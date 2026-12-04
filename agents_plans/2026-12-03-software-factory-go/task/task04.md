---
type: tecnico
title: Tarea 04 · Paquete proc
description: Lanzar órdenes del host en su propio grupo de procesos, con stdin cerrado, límite de tiempo y muerte del grupo entero.
---

# Tarea 04 · Paquete `proc`

## Objetivo

Que cualquier orden del host (git, sbx, docker) se lance igual y con lo aprendido a golpes en bash:

- grupo de procesos propio;
- la terminal nunca como entrada;
- límite de tiempo que mata a los nietos;
- SIGKILL si la orden ignora SIGTERM.

Es el único paquete que importa `os/exec`, también en las pruebas: las de otros paquetes que lanzan un proceso (por ejemplo la de `lock`, tarea 05) usan `proc`.

## Depende de

Tarea 01.

## Qué hay que hacer

**Interfaz del paquete** (arquitectura principio 1 y §5): `Runner` en `proc.go`, implementada por `runner`; `New() Runner`. La usan `git`, `sandbox` y `factory`, que la reciben en su constructor desde `main`.

En `engine/internal/proc/`:

```go
type Cmd struct {
    Name   string
    Args   []string
    Dir    string
    Env    []string      // se añade a os.Environ()
    Stdin  io.Reader     // nil: /dev/null, nunca la terminal
    Stdout io.Writer     // nil: se guarda y vuelve en Result
    Stderr io.Writer     // nil: se guarda y vuelve en Result
    Limit  time.Duration // 0: sin límite propio (solo ctx)
    Grace  time.Duration // tras SIGTERM al grupo, SIGKILL al grupo
}
type Result struct {
    ExitCode int
    Stdout   []byte // solo si Cmd.Stdout es nil
    Stderr   []byte // solo si Cmd.Stderr es nil
    LimitHit bool   // venció Limit (no ctx)
    Elapsed  time.Duration
}
// proc.go: solo la interfaz.
type Runner interface {
    Run(ctx context.Context, c Cmd) (Result, error)
    LookPath(name string) (string, error)
}

type runner struct{}
func New() Runner

type ExitError struct{ Cmd string; Code int; Stderr string } // código ≠ 0
```

- `SysProcAttr{Setpgid: true}`. Cuando vence `Limit` o se cancela `ctx`, se manda SIGTERM a `-pgid` y, pasado `Grace`, SIGKILL a `-pgid`.
- Se mata **a mano**, no con `cmd.Cancel`/`WaitDelay`: `WaitDelay` solo mata al padre (arquitectura, «Descartado»).
- Un código ≠ 0 devuelve `*ExitError` **y** `Result` relleno; quien llama decide.
- El error de cancelación por `ctx` es distinguible (`errors.Is(err, context.Canceled)` o `DeadlineExceeded`).
- `ExitError.Error()` incluye el nombre de la orden y las últimas líneas de stderr (máximo unas 20), **no** los argumentos ni el entorno, que pueden llevar el token.
- Las goroutines solo están aquí: copia de tuberías y temporizador.
- Un `doc.go` que explique el porqué:
  - SIGTTIN de un proceso de fondo que lee la terminal;
  - sbx captura SIGTERM;
  - matar solo al padre deja vivos a los hijos.

## Fuera de esta tarea

- La interpretación de 124/137 (es de `sandbox`, tarea 20).

## Cómo se prueba que está hecha

```bash
go test ./engine/internal/proc/...
golangci-lint run
```

Pruebas con procesos reales, sin interfaz:

- [ ] `proc.go` solo tiene `Runner`; las pruebas lanzan las órdenes con `proc.New().Run`. `<paquete>.go` solo tiene la interfaz, con un comentario por método; la implementación es un tipo sin exportar con `var _ <Interfaz> = (*<tipo>)(nil)`; quien la usa la guarda como interfaz.
- [ ] `sh -c 'sleep 100 & sleep 100'` con `Limit` de 1 s: vuelve con `LimitHit` y **ningún** `sleep 100` sigue vivo. Se comprueba buscando el pgid con `pgrep -g` o similar.
- [ ] `sh -c 'trap "" TERM; sleep 100'` con `Grace` corto termina por SIGKILL.
- [ ] Con `Stdin` nil, `sh -c '[ -t 0 ] && echo tty || echo notty'` da `notty`, y leer stdin da EOF enseguida.
- [ ] `sh -c 'exit 3'` devuelve `*ExitError` con `Code` 3 y `Result.ExitCode` 3.
- [ ] Cancelar `ctx` mata el grupo y el error lo dice.
- [ ] Stdout y stderr se capturan por separado; con un `Stdout` dado, se escribe ahí según llega.
- [ ] `Env` se añade al entorno heredado.

## Referencias

- `../arquitectura.md` §3.3, §8 (límites y grupos), «Descartado» (`cmd.Cancel` + `WaitDelay`).
- `../especificacion.md` §8.5, §6.10.

## Al terminar

- `go test ./...` y `golangci-lint run` en verde.
- `/do-git-commit` y marcar la tarea en `../task.md`.
