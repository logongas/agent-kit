---
description: Qué hay que respetar al coger o tocar los cerrojos de /run/lock (un solo usuario, ctx cancelado, ficheros que no se borran) y cómo se prueban las esperas y el cerrojo entre procesos.
---

# Cerrojos flock con lock

Los cerrojos son tres: el del repositorio, que impide dos Engines con el mismo repositorio
(`cmd/software-factory/main.go`), el del daemon de sbx, compartido mientras una vuelta usa sandboxes
y exclusivo para reiniciarlo (`daemon.go` de `managers/sandboxes`), y el de la construcción de la
plantilla (`template.go` de `managers/sandboxes`). Sus rutas las construyen `main` y el manager de
los sandboxes, no este paquete. Cómo
se comporta `flock` (es de la descripción de fichero, no del proceso; `O_CLOEXEC`; por qué la
espera reintenta con `LOCK_NB`) está en el comentario de
[`doc.go`](/software-factory/engine/internal/primitivas/lock/doc.go). Aquí va lo que no se ve ahí.

## Reglas para quien usa un cerrojo

- **Un solo usuario por máquina**: el fichero se crea con 0600 y, con `protected_regular`, un
  Engine de otro usuario no puede abrir un cerrojo que ya exista; falla con `EACCES`, no con
  `ErrBusy` (ADR-01 de [ADR.md](ADR.md)).
- **Con `ctx` cancelado no se coge nada**, aunque el cerrojo esté libre (ADR-02). Lo que tenga que
  coger un cerrojo durante la limpieza de la parada lo hace con `context.WithoutCancel`.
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

- **Una espera rota se cuelga en `synctest` en vez de fallar**: un bucle que reintenta con
  `time.After` nunca deja la burbuja bloqueada del todo, así que el reloj falso avanza sin fin y la
  prueba gasta CPU sin acabar (una estuvo así más de 5 minutos). Por eso las esperas de las pruebas
  usan un contexto con plazo (una hora del reloj falso): si el cerrojo no llega, la espera acaba
  con error.
- **Un `flock` bloqueante (sin `LOCK_NB`) dentro de la burbuja** tampoco lo ve `synctest`: es una
  llamada al sistema, no una espera de Go. Solo lo corta el `-timeout` de `go test`.
- **Cerrojo entre procesos**: el hijo es el propio binario de la prueba relanzado con `proc`
  (ver [compilar y probar](../../comun/compilar-y-probar.md#tests)). Para que muera con el cerrojo cogido y sin
  `Release`, el hijo se manda SIGKILL a sí mismo (`unix.Kill(os.Getpid(), unix.SIGKILL)`) y la
  prueba exige el código 137.
