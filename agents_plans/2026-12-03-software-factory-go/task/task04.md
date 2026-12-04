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
- Se mata **a mano**, no con `cmd.Cancel`: exec solo mataría al padre (arquitectura, «Descartado»).
- Al volver `Wait`, SIGKILL a `-pgid` siempre: nada del grupo sobrevive a `Run`.
- `WaitDelay = max(Grace, 1 s)` solo para dejar de esperar a las tuberías que se queda un hijo cuando la orden ya ha salido; `exec.ErrWaitDelay` no es un error.
- Si vence `Limit`, un error «<orden> pasó el límite de <Limit>» con `Result` relleno y `LimitHit`, sea cual sea el código: nunca `*ExitError` ni `DeadlineExceeded`.
- Si no, un código ≠ 0 devuelve `*ExitError` **y** `Result` relleno; quien llama decide.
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

- [x] `proc.go` solo tiene `Runner`; las pruebas lanzan las órdenes con `proc.New().Run`. `<paquete>.go` solo tiene la interfaz, con un comentario por método; la implementación es un tipo sin exportar con `var _ <Interfaz> = (*<tipo>)(nil)`; quien la usa la guarda como interfaz.
- [x] `sh -c 'sleep 100 & sleep 100'` con `Limit` de 1 s: vuelve con `LimitHit` y el error de límite, y **ningún** `sleep 100` sigue vivo. Se comprueba buscando el pgid con `pgrep -g` o similar.
- [x] Una orden que captura SIGTERM y sale con 0 al vencer `Limit` da el error de límite (no `*ExitError` ni `DeadlineExceeded`), `LimitHit` y `ExitCode` 0.
- [x] `sh -c 'setsid sleep 30 & echo $!'` sin `Limit` vuelve enseguida, sin error, aunque el `sleep` se quede las tuberías.
- [x] `sh -c 'sleep 30 & exit 3'`: `*ExitError` con código 3 y el `sleep` muerto.
- [x] Un hijo que tras SIGTERM limpia durante un rato con las tuberías abiertas, con el padre ya muerto, tiene `Grace` entero: lo que escribe llega a `Result.Stdout`.
- [x] `sh -c 'trap "" TERM; sleep 100'` con `Grace` corto termina por SIGKILL.
- [x] Con `Stdin` nil, `sh -c '[ -t 0 ] && echo tty || echo notty'` da `notty`, y leer stdin da EOF enseguida.
- [x] `sh -c 'exit 3'` devuelve `*ExitError` con `Code` 3 y `Result.ExitCode` 3.
- [x] Cancelar `ctx` mata el grupo y el error lo dice.
- [x] Stdout y stderr se capturan por separado; con un `Stdout` dado, se escribe ahí según llega.
- [x] `Env` se añade al entorno heredado.

## Cambios respecto al plan

Decididos al implementar la tarea, por consenso de los decididores y aprobados por la persona. Cambian también arquitectura §3.3, §3.11, §8 y «Descartado», y las tareas 14, 20, 21, 22 y 25.

- **Límite vencido = error.** Antes, un código ≠ 0 daba `*ExitError` siempre, y una orden que captura SIGTERM y sale con 0 (sbx) volvía con `err == nil` y solo `LimitHit` lo decía. Ahora, si vence `Limit`, `Run` devuelve un error simple que lo dice, con `Result` y `LimitHit`, sea cual sea el código, como ya pasaba con `ctx`. No envuelve `DeadlineExceeded`, que es del `ctx` de quien llama (el de la limpieza de 2 min), ni es un tipo nuevo: quien necesite distinguirlo mira `LimitHit`. Descartados: solo avisarlo en el comentario (un éxito falso si se olvida `LimitHit`) y `*ExitError` con código ≠ 0 y error de límite con 0 (la clase dependería de cómo reacciona cada programa a SIGTERM).
- **`WaitDelay` para las tuberías y SIGKILL final.** `Wait` espera a que se cierren las tuberías capturadas: un hijo vivo que se las queda (un `setsid`, un `sleep &`) dejaba `Run` colgado aunque vencieran `Limit` o `ctx`, y un hijo del grupo sin tuberías sobrevivía a `Run`. Ahora `WaitDelay = max(Grace, 1 s)` (no mata a nadie: el contexto de exec no se cancela) y, al volver `Wait`, SIGKILL al grupo. `exec.ErrWaitDelay` solo sale con código 0 y la salida entera, así que no es error. Descartados: solo documentarlo; `WaitDelay` fijo de 1 s (corta la limpieza de los hijos tras SIGTERM); matar solo al ver `ErrWaitDelay` (exec lo esconde tras `*ExitError` con código ≠ 0); tuberías a mano con `StdoutPipe` (más código para lo mismo). Un `Stdin` cuyo `Read` se bloquea sin fin (un `io.Pipe` sin nadie que escriba) sigue colgando `Run` (`WaitDelay` no lo cubre): quien lo pase usa un lector que no se bloquee, por ejemplo en memoria.
- **`exec.CommandContext(context.WithoutCancel(ctx), …)`** en vez de `exec.Command`, que prohíbe `noctx`; la cancelación la sigue haciendo `proc` sobre el grupo. Como `WithoutCancel` quita lo que hace exec con un `ctx` ya cancelado, `Run` lo mira antes de lanzar y no lanza la orden.

## Referencias

- `../arquitectura.md` §3.3, §8 (límites y grupos), «Descartado» (`cmd.Cancel` + `WaitDelay`).
- `../especificacion.md` §8.5, §6.10.

## Al terminar

- `go test ./...` y `golangci-lint run` en verde.
- `/do-git-commit` y marcar la tarea en `../task.md`.
