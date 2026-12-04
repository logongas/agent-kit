---
type: tecnico
title: Tarea 00 · Comprobar el entorno
description: Comprobar que la máquina tiene Go, golangci-lint, git, Docker, sbx, KVM y el login de Claude en sbx antes de empezar.
---

# Tarea 00 · Comprobar el entorno

## Objetivo

Saber, antes de escribir código, que la máquina tiene todo lo que piden las tareas siguientes. **No se instala nada**: Go y golangci-lint ya están instalados, pero solo se ven tras cargar `~/.profile`.

## Depende de

Nada.

## Qué hay que hacer

1. Cargar el entorno en la shell en la que se trabaje: `source ~/.profile`. Go está en `~/.local/go/bin` y golangci-lint en `~/go/bin`.
2. Comprobar las versiones mínimas:
   - Go ≥ 1.25, por `testing/synctest`. En la máquina hay 1.27.4.
   - golangci-lint **v2**, porque la configuración usa el formato v2 y sus *formatters* `gofumpt` y `goimports`. En la máquina hay 2.15.0.
   - git ≥ 2.38, por `merge-tree --write-tree`. En la máquina hay 2.43.0.
   - Docker Engine utilizable por el usuario, sin `sudo`.
   - sbx (v0.55.0) y `sbx diagnose` sin fallos.
   - `/dev/kvm` legible y escribible por el usuario (grupo `kvm`).
   - `/run/lock` escribible.
3. Comprobar que existe el login de Claude en sbx: `sbx secret ls` muestra `anthropic`. Si no está, se hace a mano con la orden documentada (especificación 8.9, último punto): un sandbox de usar y tirar sobre una carpeta vacía, `/login` y salir.
4. Comprobar que **no** existe el secreto `github` en sbx (especificación 6.1, paso 6).
5. Apuntar en la sección «Resultado» de este fichero las versiones encontradas y cualquier cosa que falte.

## Fuera de esta tarea

- Instalar o actualizar nada. Si falta algo, se le dice a la persona y se para aquí.
- Crear `software-factory/` o cualquier fichero de código.

## Cómo se prueba que está hecha

```bash
source ~/.profile
go version                       # >= go1.25
golangci-lint --version          # 2.x
git --version                    # >= 2.38
docker info >/dev/null && echo docker-ok
sbx version && sbx diagnose
test -r /dev/kvm -a -w /dev/kvm && echo kvm-ok
test -w /run/lock && echo lock-ok
sbx secret ls                    # aparece anthropic y no aparece github
```

- [ ] Todas las órdenes terminan bien y las versiones cumplen los mínimos.
- [ ] `anthropic` está en `sbx secret ls` y `github` no.
- [ ] Las versiones están apuntadas en «Resultado».

## Resultado

_(Se rellena al hacer la tarea.)_

## Referencias

- `../especificacion.md` §11 (requisitos del host), §8.9 (login de Claude en sbx), §6.1 pasos 3, 5 y 6.
- `../arquitectura.md` «Contexto» (versiones de la máquina) y §14 (herramientas).

## Al terminar

- Esta tarea no tiene código: no hay commit, salvo el de este fichero con «Resultado» relleno, si se quiere.
- Marcar la tarea en `../task.md`.
