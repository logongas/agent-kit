---
type: tecnico
title: Tarea 38 · Documentación para el proyecto y README del Engine
description: brain/java-angular/proyecto/ con el README del contrato (el do-proyecto de ejemplo ya está de la tarea 34) y la plantilla de issue opcional, y el README completo del Engine.
---

# Tarea 38 · `brain/java-angular/proyecto/` y README del Engine

## Objetivo

Que un proyecto nuevo sepa qué tiene que tener para usar la fábrica (el skill `do-proyecto`), y que quien instale el Engine sepa compilarlo, configurarlo y lanzarlo.

## Depende de

Tarea 37.

## Qué hay que hacer

1. **`brain/java-angular/proyecto/`** (no se copia al sandbox; arquitectura §2):
   - `README.md`:
     - qué es el skill obligatorio `do-proyecto` y que el ejemplo está en `do-proyecto/` (tarea 34);
     - la interfaz `proyecto.sh <accion> [args]` (sale con 0 si va bien; la salida es lo que se ve si falla) y las acciones `compilar`, `test [filtro]` y `verificar` (especificación §3);
     - que el Engine lanza la red de seguridad como `sh .claude/skills/do-proyecto/proyecto.sh verificar`, y que ningún agente puede cambiar esa carpeta: solo la persona, en la rama de desarrollo o en `issue-N`;
     - que el Engine no coge issues si falta en la rama de desarrollo;
     - la plantilla de issue como **opcional** (es de GitHub, no de la fábrica) y que se sigue aceptando `## Planes` sin casillas.
   - `ISSUE_TEMPLATE/fabrica.yml`: copia de `/home/logongas/Documentos/desarrollo/bucle-ralph/prueba-bucle-ralph/.github/ISSUE_TEMPLATE/fabrica.yml`.
2. **`software-factory/README.md`** completo:
   - Requisitos del host (especificación §11).
   - Instalar y compilar (`go build` / `go install ...@latest`).
   - Fichero de configuración con todos los campos y el ejemplo (especificación §2.2), y permisos 600.
   - Token **clásico** con `repo`, `project` y `workflow` (`workflow` para subir commits que cambian `.github/workflows/`; sin él, el Engine no arranca).
   - **`persona`**: por defecto es la cuenta del token, y entonces las menciones no le notifican (el Engine avisa al arrancar). Para recibir avisos, otra cuenta con permiso. Los comentarios que escribe la persona con la cuenta del token cuentan como suyos: solo son de la fábrica los que empiezan por la marca.
   - Línea de órdenes. **`--run-once`**: una vuelta y sale con 0, también sin issues; sale con 1, sin esperar, si algo le haría esperar (comprobación que espera al arrancar, tablero ambiguo, falta `do-proyecto` en la rama de desarrollo, fallo de infraestructura o cuota de Claude), tras deshacer la vuelta a medias como en una parada (línea final `cortada`).
   - Parada con Ctrl+C o SIGTERM: sale con 0 y no sube nada de la vuelta cortada (línea final `cortada`, que no cuenta); la limpieza del arranque siguiente devuelve los sandboxes a `origin/issue-N`.
   - Git: el Engine nunca fuerza nada; si algo solo saldría forzando, se pierde ese trabajo y el proceso sigue.
   - Carpeta de trabajo (especificación §9.1).
   - **Login de Claude en sbx**: la orden documentada (especificación §8.9) y que `sbx reset` lo borra.
   - Que no haya secreto `github` en sbx.
   - Varias factorías por máquina.
   - Cómo se prueba: unitarias, `integration`, `skills`, `e2e` y `golangci-lint`.
   - Glosario (ya escrito en la tarea 01).
   - Cómo añadir un Brain nuevo: una carpeta nueva.

## Fuera de esta tarea

- El `do-proyecto` de ejemplo (tarea 34).
- Añadir `do-proyecto` a prueba-bucle-ralph (tarea 39).

## Cómo se prueba que está hecha

```bash
go test ./...
grep -n 'workflow' README.md
```

- [x] El README pide el scope `workflow` y avisa de `persona`.
- [x] Revisión: el README permite instalar y lanzar una factoría sin leer los planes.

## Cambios respecto al plan

- **Tablero** (tarea 19, decisión de la persona): el README dice que, al preparar el tablero, la persona apaga a mano en la web la sincronización automática del proyecto con el issue status (la API de GitHub no deja tocarla; especificación §6.1.7).

- **`--run-once` con la cuota de Claude agotada** (revisión del código): la línea final no es `cortada` sino `cuota`, que tampoco cuenta. `recordTurn` la escribe antes de `abandon`, que solo escribe `cortada` si la vuelta no tiene final. Los commits de una sesión de fase o de fusionar se suben como en el modo normal (especificación §6.9). El texto de «Qué hay que hacer» simplificaba; el README describe el código.
- **`k-wiki`** (decisión de la persona): `arquitectura.md` (§2, §3.5 y decisión 2) y la decisión 9 de `task.md` dicen ahora `k-wiki`, el skill único que copia el Brain, en vez de `k-wiki-read` y `k-wiki-update`.

## Referencias

- `../especificacion.md` §2 (§2.1 `--run-once`, §2.2 token y `persona`), §3, §4.1, §6.10, §8.9, §9.1, §11, decisiones 28, 36, 39, 43, 45 y 50.
- `../arquitectura.md` §2, §14.

## Al terminar

- `go test ./...` y `golangci-lint run` en verde.
- `/do-git-commit` y marcar la tarea en `../task.md`.
