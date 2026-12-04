---
type: tecnico
title: Tarea 05 · Paquete lock
description: Cerrojos flock exclusivos y compartidos en /run/lock, sin espera y con espera cancelable.
---

# Tarea 05 · Paquete `lock`

## Objetivo

Cerrojos de máquina con `flock`:

- uno por repositorio, para que haya una sola factoría por repositorio;
- uno compartido o exclusivo para el daemon de sbx;
- uno exclusivo para construir la plantilla.

## Depende de

Tareas 01 y 04 (la prueba entre procesos lanza el proceso hijo con `proc`).

## Qué hay que hacer

**Interfaz del paquete** (arquitectura principio 1 y §5): `Lock` en `lock.go`, implementada por `lock`; `TryExclusive`, `Exclusive` y `Shared` devuelven `Lock`.

En `engine/internal/lock/`, con `golang.org/x/sys/unix`, no `syscall`:

```go
// lock.go: solo la interfaz.
type Lock interface{ Release() error }

type lock struct{ f *os.File }
var ErrBusy = errors.New("cerrojo ocupado")
func TryExclusive(path string) (Lock, error)                   // sin espera: ErrBusy
func Exclusive(ctx context.Context, path string) (Lock, error) // espera; LOCK_NB cada segundo para poder cancelar
func Shared(ctx context.Context, path string) (Lock, error)    // igual, compartido
func (l *lock) Release() error
```

- El fichero se crea si no existe (0644 o 0600) y no se borra al soltarlo.
- La espera usa `select` con `ctx.Done()` y `time.After`, nunca `time.Sleep`.
- `lock` no construye las rutas: las construyen `main` y `factory`. Arquitectura §3.4:
  - `/run/lock/software-factory-<dueño>-<repo>-<hash>.lock`, con `config.Repo.Slug()` (tarea 02; especificación §6.1 paso 2 y §8.1);
  - `/run/lock/software-factory-sbx-daemon.lock`;
  - `/run/lock/software-factory-plantilla-<brain>.lock`.

## Fuera de esta tarea

- Usarlos (tareas 22, 24 y 25).

## Cómo se prueba que está hecha

```bash
go test ./engine/internal/lock/...
golangci-lint run
```

Con ficheros en `t.TempDir()` y, para el caso entre procesos, un proceso hijo real: el propio binario de test relanzado con `proc.New().Run` (`os.Args[0]`, `-test.run` de una función auxiliar y una variable de entorno que la activa). Sin `os/exec` (depguard también mira los `_test.go`) ni el `flock` del sistema (especificación §11: ya no hace falta).

- [ ] `lock.go` solo tiene `Lock`. `<paquete>.go` solo tiene la interfaz, con un comentario por método; la implementación es un tipo sin exportar con `var _ <Interfaz> = (*<tipo>)(nil)`; quien la usa la guarda como interfaz.
- [ ] Dos `TryExclusive` sobre la misma ruta: el segundo da `ErrBusy`.
- [ ] Tras `Release`, otro `TryExclusive` lo consigue.
- [ ] Dos `Shared` conviven, y un `Exclusive` espera hasta que se sueltan los dos.
- [ ] `Exclusive` con `ctx` cancelado vuelve con el error del contexto.
- [ ] Entre procesos: con el cerrojo cogido por la prueba, el hijo da `ErrBusy` (lo dice con su código de salida).
- [ ] El cerrojo se suelta solo al morir el proceso que lo tiene: el hijo lo coge y se mata con SIGKILL sin `Release`; después la prueba lo consigue con `TryExclusive`.
- [ ] Las esperas se prueban con `testing/synctest` donde se pueda.

## Referencias

- `../arquitectura.md` §3.4, §8 (cerrojos), §14 (`depguard`).
- `../especificacion.md` §6.1 paso 2, §8.1, §8.6, §8.9, decisiones 18 y 47.

## Al terminar

- `go test ./...` y `golangci-lint run` en verde.
- `/do-git-commit` y marcar la tarea en `../task.md`.
