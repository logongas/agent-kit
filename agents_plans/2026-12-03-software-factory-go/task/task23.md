---
type: tecnico
title: Tarea 23 · factory (fakes, tablero y elegir)
description: fakeGitHub (github.Client) y fakeSandboxes (sandbox.Sandboxes) sobre git real, columns, statusFor, syncBoard y la función pura pick con Filter.
---

# Tarea 23 · Paquete `factory`: fakes, tablero y elegir issue

## Objetivo

Preparar el paquete del bucle:

- los fakes con los que se probará todo el bucle;
- las primeras decisiones: qué columnas hay, qué issue status corresponde a cada una, cómo se sincroniza el tablero y qué issue se coge.

## Depende de

Tareas 08, 15, 19 y 22 (los tipos de `brain`, `git`, `github` y `sandbox`).

## Qué hay que hacer

1. **Sin interfaces para sus dependencias** (arquitectura §5): `factory` usa `github.Client` y `sandbox.Sandboxes`, las interfaces que definen esos paquetes. No hay `ports.go`.
2. **Fakes** en `fake_test.go` (o `internal/factory/factorytest`, si hace falta compartirlos; mejor en `_test.go`):
   - `fakeGitHub`, que implementa `github.Client`:
     - en memoria: issues, comentarios con autor y fecha, tarjetas con columna, permisos, etiquetas, issue status y ediciones;
     - registra **en orden** cada escritura (comentar, mover, etiqueta, cerrar), para comprobar el orden de los efectos;
     - permite inyectar errores: de infraestructura, `github.ErrUnauthorized`, `*github.RateLimitError`, `*github.PermanentError`, `*github.BoardGoneError` (tablero borrado con el Engine en marcha: `Cards`, `AddCard` y `SetColumn` lo dan hasta que se vuelve a llamar a `EnsureBoard`) y `github.ErrAmbiguousBoard`;
     - `Account` devuelve la cuenta y los scopes que diga la prueba (con o sin `workflow`, o sin cabecera);
     - `BranchExists` y `Permission` siguen las reglas de `github.Client`: rama que no existe → false, cuenta sin relación → `none`, sin error;
     - permite que `Comment` cree el comentario y aun así devuelva error (respuesta perdida), para probar que `publish` no lo duplica.
   - `fakeSandboxes`, que implementa `sandbox.Sandboxes`:
     - cada sandbox es un repositorio git local añadido como remoto `sandbox-<n>` del clon del Engine, así que `git.FetchSandbox` es real;
     - `Run` llama a una función de la prueba (el «agente») que hace commits en ese repositorio y devuelve un stdout de claude con `structured_output`;
     - `Prepare`, `ResetTo`, `GitState`, `CommitLeftovers`, `StartMerge`, `MergeInProgress` y `AbortMerge` son git real sobre ese repositorio, con las mismas reglas que `sandbox.Sandboxes` (tarea 21: `Prepare` siempre acaba en `ResetTo`; `emptyMsg` "" sin commit vacío);
     - los nombres salen de `sandbox.Prefix(cfg.Repo)`, `sandbox.IssueName` y `sandbox.VerifyName` (tarea 20), y no de un formato propio;
     - `Exists` dice si el sandbox existe; un sandbox que **desaparece** (borrado a mano) hace que sus órdenes den `sandbox.ErrUnavailable` y `Exists` false;
     - registra llamadas e inyecta fallos (`ErrUnavailable`, `TimedOut`, `Prepare` que falla con `Exists` respondiendo o con `Exists` en error, un agente que deja un rebase a medias u otra rama sacada, salida con la cuota de Claude agotada).
   - Un *helper* que monta un «origin» bare, el clon del Engine (`git.Clone` con la rama de desarrollo, tarea 14) y la configuración en `t.TempDir()`. Puede poner un hook `pre-receive` en el bare para que un push dé `*git.PushRefusedError` (git real, sin fake).
3. **`board.go`** (especificación §5, arquitectura §4):
   - constantes `colBacklog`, `colPending`, `colHuman`, `colAnswered` y `colDone`;
   - `columns(b brain.Brain) []github.Column`: Backlog GRAY, Pendiente GRAY, fases en BLUE, YELLOW, ORANGE, PURPLE en ciclo, Hecho GREEN, Humano RED, Respondido PINK (PINK solo para Respondido);
   - `statusFor(col string) (string, bool)`: Backlog→Backlog, Pendiente→Todo, fase→In progress, Humano→In review, Respondido→In progress, y Hecho → no se pone;
   - `syncBoard(ctx, cards, issues)`:
     - issues abiertos sin tarjeta → `AddCard` + Backlog;
     - Backlog, Pendiente y Respondido sin su issue status → `SetIssueStatus`;
     - solo escribe lo que cambia;
     - no va dentro de `infra` (la excepción a la decisión 13): un fallo, también un `*github.PermanentError`, se apunta y la vuelta sigue (especificación §6.2.3, arquitectura §6), porque solo escribe un reflejo.
4. **`pick.go`**, con `Filter`, `ParseFilter` y una función pura (especificación §6.2.5, arquitectura §3.12):
   ```go
   type Filter struct { Issue int; Author string }
   func ParseFilter(s string) Filter // número → Issue; si no, Author
   func pick(cards []github.Card, issues []github.Issue, f Filter, canWrite func(string) bool, isPhase func(string) bool) (choice, []skip) // isPhase es brain.IsPhase
   ```
   - Candidatos:
     - abiertos y fuera de Backlog, Humano y Hecho (sin tarjeta = Backlog: `syncBoard` la añade ahí);
     - en Pendiente, Respondido o una columna que sea una fase (`isPhase`, que es `brain.IsPhase`). Una tarjeta sin columna, o con una columna que no es una fase ni un estado conocido (una fase que ya no está en el Brain), se salta y se apunta en `skip` (especificación §6.1.7: sus issues no se cogen hasta que la persona los mueva);
     - autor con `write`/`admin`;
     - `BlockedBy == 0`;
     - que pasen el filtro (autor sin distinguir mayúsculas);
     - del más antiguo al más nuevo.
   - Primero el primero en Respondido (`choice.answer = true`); si no, el primero en Pendiente o en una fase.
   - `skip` dice el issue y el motivo (permiso, bloqueo o columna desconocida) para el log.

## Fuera de esta tarea

- Usar todo esto en la vuelta (tareas 24-25).
- `boardOp` (rehacer el tablero una vez con `*github.BoardGoneError`) y cerrar los issues abiertos en Hecho con «Cerrado» (tarea 25).

## Cómo se prueba que está hecha

```bash
go test ./engine/internal/factory/...
golangci-lint run
```

- [x] Compila con `var _ github.Client = (*fakeGitHub)(nil)` y `var _ sandbox.Sandboxes = (*fakeSandboxes)(nil)`: los fakes implementan las interfaces enteras. *Prueba: `fake_test.go:86` y `:546`; `go build`, `go vet` y `go test` en verde.*
- [x] `columns` del Brain real da el orden y los colores de especificación §5. *Prueba: `TestColumns/java-angular` (`board_test.go:49`), con el Brain embebido.*
- [x] Con cinco fases, la quinta vuelve a BLUE: PINK solo lo lleva Respondido. *Prueba: `TestColumns/la quinta fase vuelve a BLUE` (`board_test.go:64`).*
- [x] `statusFor`, con una tabla de todas las columnas. *Prueba: `TestStatusFor` (`board_test.go:90`), que además falla si `columns` da una columna que no está en la tabla.*
- [x] `pick`, con una tabla: *Prueba: `TestPick` con `pickCases` (`pick_test.go:32-106`), un caso por punto, con los motivos de `skip` comprobados por `checkSkips`; `TestParseFilter` para `ParseFilter`.*
  - Respondido gana a Pendiente aunque sea más nuevo;
  - más antiguo primero;
  - Backlog, sin tarjeta, Humano y Hecho fuera;
  - sin permiso → skip con motivo;
  - bloqueado → skip;
  - tarjeta sin columna y columna desconocida (ni fase ni estado) → skip con motivo;
  - filtro por número y por autor con mayúsculas;
  - sin candidatos.
- [x] `syncBoard` con `fakeGitHub`: añade la tarjeta en Backlog, pone los status que faltan, no escribe nada en una segunda pasada y sigue si una escritura falla. *Prueba: `TestSyncBoard` (`board_test.go:159`, escrituras exactas de la primera pasada y ninguna en la segunda, también la tarjeta sin columna) y `TestSyncBoardGoesOnAfterFailure` (`board_test.go:210`: `ErrUnavailable` y `*github.PermanentError` en `AddCard`, `SetColumn` y `SetIssueStatus`; apunta el WARN, sigue con el issue siguiente y la pasada siguiente lo repara).*
- [x] Una prueba trivial del `fakeSandboxes`: un «agente» hace un commit y `git.FetchSandbox` lo trae sin crear ninguna `refs/remotes/sandbox-*`. *Prueba: `TestFakeSandboxesFetch` (`fake_sandboxes_test.go:70`).*
- [x] Otra del `fakeSandboxes`: tras borrar el sandbox, `Run` da `ErrUnavailable` y `Exists` false; `GitState` da el rebase a medias que deja un «agente». *Prueba: `TestFakeSandboxesRebaseAndGone` (`fake_sandboxes_test.go:113`).*

## Cambios respecto al plan

- **Errores de `fakeSandboxes`** (de la tarea 21, por decisión de la persona): como `sandbox.Sandboxes`, cualquier fallo de `Copy` y de los métodos de git dentro, también los de `Prepare` (salvo sin plantilla o con un sandbox de otro clon, que fallan sin él, como el real), (también git real que falla en el repositorio del sandbox) envuelve `sandbox.ErrUnavailable`; `Run` devuelve el código del «agente» en `Exit.Code` y solo da `ErrUnavailable` si el sandbox no existe.
- **Variables de git heredadas** (de la tarea 14): las pruebas de `factory` usan git real, así que el paquete lleva un `TestMain` que llama a `git.ClearInheritedRepo()` y, si da error, lo escribe en `os.Stderr` y sale con 1 sin `m.Run` (como `engine/internal/git/main_test.go`). Sin él, un `go test` lanzado desde un gancho de git escribiría en ese repositorio, y `Repo` se niega a lanzar git.

- **Tarjeta sin columna en `syncBoard`** (tarea 23, por el decididor): especificación §5 dice «sin tarjeta o sin columna = Backlog», y si `AddCard` sale bien y `SetColumn` falla, la tarjeta se quedaría sin columna para siempre. Por eso `syncBoard` trata una tarjeta sin columna como un issue sin tarjeta, salvo el `AddCard`: `SetColumn(Backlog)` y después su issue status Backlog. Así se repara sola en la vuelta siguiente. `pick` la sigue saltando y apuntando en `skip` en la vuelta en que la ve, porque lee las mismas tarjetas. Se descartó cambiarle solo el status (leer §6.2.3 al pie de la letra), porque deja sin arreglar el fallo a medias del propio Engine.
- **`ParseFilter`**: solo un número positivo es `Issue`; cualquier otra cosa es `Author`. Así `-i 0` no se queda sin filtro.

## Referencias

- `../arquitectura.md` §3.12, §4, §5, §6 (tabla de funciones puras), §13 (fakes y escenarios).
- `../especificacion.md` §5, §6.1.7, §6.2.3-6.2.5, §6.9.

## Al terminar

- `go test ./...` y `golangci-lint run` en verde.
- `/do-git-commit` y marcar la tarea en `../task.md`.
