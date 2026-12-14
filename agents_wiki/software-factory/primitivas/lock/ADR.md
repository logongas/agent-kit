---
description: Por qué los cerrojos flock se crean y se cogen como se hace y qué se descartó.
---

# Decisiones de lock

Cada decisión lleva un número `ADR-NN` correlativo que no se reutiliza.

## ADR-01 · Los ficheros de cerrojo se crean con modo 0600: un solo usuario por máquina

**Contexto:** `lock` abre el fichero de cerrojo con `O_CREAT` en `/run/lock`, y el modo podía ser
0644 o 0600. En la máquina `/proc/sys/fs/protected_regular` vale 2 y `/run/lock` es
`drwxrwxrwt` (sticky y escribible por todos): un `O_CREAT` sobre un fichero que ya existe y es de
otro usuario falla con `EACCES` aunque sus permisos dejen leerlo.
**Decisión:** el fichero se crea con 0600
(`/software-factory/engine/internal/primitivas/lock/flock.go`): todos los
Engines de la máquina corren con el mismo usuario.
**Alternativas descartadas:** 0644 para compartir los cerrojos entre usuarios: no basta,
porque el `O_CREAT` falla igual; haría falta abrir sin `O_CREAT` cuando el fichero existe. Además,
0644 hace saltar `gosec` G302.
**Consecuencias:** un Engine de otro usuario no puede coger el cerrojo de un repositorio que haya creado
otro: falla con `EACCES` al abrir, no con `ErrBusy`. Si algún día hay Engines de varios usuarios en la misma
máquina, hay que cambiar cómo se abre el fichero, no solo el modo.
