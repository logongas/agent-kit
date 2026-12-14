---
description: Qué hay que respetar al coger o tocar el cerrojo de /run/lock (un solo usuario, sin espera, ficheros que no se borran) y cómo se prueba el cerrojo entre procesos.
---

# Cerrojos flock con lock

La Software Factory coge un cerrojo, el del repositorio, que impide dos Engines con el mismo repositorio
([`cmd/software-factory/main.go`](/software-factory/engine/cmd/software-factory/main.go), que construye su
ruta). El paquete solo lo coge sin esperar (`TryExclusive`): si lo tiene otro, `ErrBusy`. Cómo se comporta
`flock` (es de la descripción de fichero, no del proceso; `O_CLOEXEC`) está en el comentario de
[`doc.go`](/software-factory/engine/internal/primitivas/lock/doc.go). Aquí va lo que no se ve ahí.

## Reglas para quien usa un cerrojo

- **Un solo usuario por máquina**: el fichero se crea con 0600 y, con `protected_regular`, un
  Engine de otro usuario no puede abrir un cerrojo que ya exista; falla con `EACCES`, no con
  `ErrBusy` (ADR-01 de [ADR.md](ADR.md)).
- **Nadie borra los ficheros de cerrojo**: `Release` no lo hace y no hace falta, porque `/run/lock`
  es un `tmpfs` y se vacía al reiniciar. Borrar un fichero con el cerrojo cogido dejaría que otro
  cogiera uno nuevo con la misma ruta a la vez.

## Cómo se comporta de verdad

- **`protected_regular`**: en la máquina `/proc/sys/fs/protected_regular` vale 2 y `/run/lock` es
  `drwxrwxrwt`. En una carpeta así, un `O_CREAT` sobre un fichero de otro usuario falla con
  `EACCES` aunque sus permisos lo dejen abrir.
- **`gosec` G115** (golangci-lint 2.15) no avisa de `int(f.Fd())` al pasarlo a `unix.Flock`: no
  hace falta `SyscallConn`.

## Pruebas

**Cerrojo entre procesos**: el hijo es el propio binario de la prueba relanzado con `proc`
(ver [compilar y probar](../../comun/compilar-y-probar.md#tests)). Para que muera con el cerrojo cogido y sin
`Release`, el hijo se manda SIGKILL a sí mismo (`unix.Kill(os.Getpid(), unix.SIGKILL)`) y la
prueba exige el código 137.
