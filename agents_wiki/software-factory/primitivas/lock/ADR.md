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
**Alternativas descartadas:** 0644 para compartir los cerrojos de máquina entre usuarios: no basta,
porque el `O_CREAT` falla igual; haría falta abrir sin `O_CREAT` cuando el fichero existe. Además,
0644 hace saltar `gosec` G302.
**Consecuencias:** un Engine de otro usuario no puede coger un cerrojo que haya creado otro (el
del daemon de sbx o el de la plantilla): falla con `EACCES` al abrir, no con `ErrBusy`. Si algún
día hay Engines de varios usuarios en la misma máquina, hay que cambiar cómo se abre el fichero, no
solo el modo.

## ADR-02 · Con `ctx` ya cancelado, `Exclusive` y `Shared` no cogen el cerrojo aunque esté libre

**Contexto:** la espera por un cerrojo se puede cancelar con `ctx`. Con `ctx` ya cancelado
y el cerrojo libre, un `flock` con `LOCK_NB` lo conseguiría a la primera.
**Decisión:** `Exclusive` y `Shared` miran `ctx.Err()` antes de abrir el fichero y, si está
cancelado, devuelven su error sin coger nada. Es la misma convención que `proc`, que no lanza la
orden con `ctx` cancelado ([proc](../proc/proc.md)).
**Alternativas descartadas:** mirar `ctx` solo mientras se espera: durante la parada se cogerían
cerrojos (el del daemon de sbx) que nadie va a usar.
**Consecuencias:** quien coja un cerrojo durante la limpieza de la parada tiene que pasar un
contexto sin cancelar (`context.WithoutCancel`), como hace la limpieza con `proc`.
`TryExclusive` no recibe `ctx` y no cambia.
