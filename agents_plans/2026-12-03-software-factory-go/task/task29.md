---
type: tecnico
title: Tarea 29 · Terminado, red de seguridad y ronda cerrar
description: safetyNet en un sandbox nuevo con proyecto.sh verificar, comentario de Verificación, línea de telemetría y ronda cerrar si pasa.
---

# Tarea 29 · Terminado: red de seguridad y ronda `cerrar`

## Objetivo

Cuando `decidir-fase` dice Terminado:

- pasar todas las pruebas del proyecto en un sandbox limpio, sin Claude;
- publicar el resultado;
- si pasan, pedir a la persona la revisión con la ronda `cerrar`.

## Depende de

Tarea 27.

## Qué hay que hacer

En `finish.go`:

1. **`safetyNet(ctx, t, branch, ref string) (ok bool, out string, err error)`** (especificación §8.7):
   - Nombre `VerifyName(prefix, branch)`, con `prefix = sandbox.Prefix(cfg.Repo)` (tarea 20). Si existe uno de una verificación cortada (`Exists`), se borra.
   - `Prepare(name, branch, ref)`: un sandbox **nuevo**, con plantilla, identidad y red, y el clon en `ref` con `ResetTo` (arquitectura §3.11). La rama viene del clon del Engine, aunque no esté en GitHub:
     - para el issue, `Prepare(name, "issue-N", "refs/remotes/origin/issue-N")`: la rama no existe en el sandbox y `ResetTo` la crea (`switch -c`);
     - para el cierre (tarea 31), `Prepare(name, <rama>, "refs/heads/<rama>")`: la rama de desarrollo **ya existe** en el sandbox (su clon parte de la rama activa del clon del Engine), así que `ResetTo` hace `switch` y la deja en el squash sin subir.
   - **Si el sandbox no se crea** (`Prepare` falla) o una orden da `ErrUnavailable`, la misma regla que el del issue (arquitectura §3.11, decisión 9): `Exists`; con sbx vivo es un fallo del issue (`*failure{"sandbox: <error>"}`, línea `vuelta` con `fallo`); con sbx caído es infraestructura y se reintenta con `infra`.
   - `Run(name, brain.VerifyTimeout(), ..., "sh", ".claude/skills/do-proyecto/proyecto.sh", "verificar")`: con `sh`, para no depender del bit de ejecución (especificación §3).
   - La salida va a `issues/<N>/verificar.log`. Bien solo con rc 0.
   - Línea de telemetría `sesion: "red de seguridad"`, `donde: "verificar"`, `resultado: bien|mal`, `dentro_de_sesion: false`.
   - `Remove(name)` **siempre** (con `defer` y `context.WithoutCancel`).
   - Timeout → `mal`, con la salida que haya.
2. **`terminated(ctx, t)`** (especificación §6.4):
   - `safetyNet(issue-N)`;
   - comentario `comment.Verification` (rama `issue-N` en SHA corto, resultado y las últimas 40 líneas si falla). La salida de `proyecto.sh` no la escribe el Engine: la sanea `Verification` por dentro (sin `<!--` y recortada, arquitectura §3.8).
   - Los comentarios van con `publish` (dentro de `infra`).
   - **Falla**: el issue sigue en el bucle (no se mueve) y no es fallo de la vuelta: la línea `vuelta` es `normal` y `bien`.
   - **Pasa**:
     - ronda `cerrar` con `comment.CloseRound`;
     - enlace `compare`;
     - commits `origin/<rama>..issue-N`;
     - `DiffStat(origin/<rama>...issue-N)`;
     - mensaje `feat(#N): <título exacto>`;
     - marca con el SHA de `issue-N`;
     - mover a Humano y `boxes.Remove` del sandbox del issue.
3. Conectar el caso Terminado en `work`, después del comentario `### Fase` (tarea 27).

## Fuera de esta tarea

- La respuesta a la ronda `cerrar` (tarea 30) y el cierre (tarea 31).

## Cómo se prueba que está hecha

```bash
go test ./engine/internal/factory/...
golangci-lint run
```

Con fakes:

- [ ] Terminado + red bien:
  - comentario Verificación «bien»;
  - ronda `cerrar` con la marca del SHA de `issue-N`, el enlace de comparación, la lista de commits y el diff;
  - Humano;
  - los dos sandboxes borrados.
- [ ] Terminado + red mal:
  - Verificación «falla» con las últimas 40 líneas;
  - la tarjeta no cambia de columna;
  - sin ronda;
  - la línea de la red dice `mal` y la línea `vuelta` dice `bien` (no cuenta como fallo).
- [ ] `Prepare` de la red que falla con `Exists` respondiendo → `*failure` «sandbox: ...» y línea `fallo`; con sbx sin responder → espera de infraestructura y se reintenta.
- [ ] Un sandbox de verificación viejo con el mismo nombre se borra antes de crear el nuevo.
- [ ] `safetyNet(<rama>, "refs/heads/<rama>")` sobre un commit local de la rama de desarrollo que no está en GitHub → el sandbox lo trae y lo verifica (lo usa el cierre de la tarea 31).
- [ ] La orden lanzada es `sh .claude/skills/do-proyecto/proyecto.sh verificar`.
- [ ] Una salida de `proyecto.sh` con `<!-- factory:humano:... -->` no sale así en `### Verificación`.
- [ ] `verificar.log` está en `issues/<N>/`.

A mano (opcional, si ya existe la plantilla de la tarea 22): `safetyNet` sobre un clon de prueba-bucle-ralph con un `do-proyecto` mínimo que hace `exit 0` y otro que hace `exit 1`.


## Cambios respecto al plan

- **De la tarea 27**: en `work`, el caso `Terminado` está en el `switch` de después del comentario `### Fase`, con un `TODO` que hoy devuelve nil (línea `bien`). Los comentarios van con `f.publish`, mover con `f.move` y borrar el sandbox del issue con `f.removeBox`.

## Referencias

- `../especificacion.md` §6.4, §8.7, §9.3, §3 (`verificar` con `sh`), §7 (texto saneado), decisión 44.
- `../arquitectura.md` §3.11 (`Prepare`, `ResetTo`, `Exists`), §6 «Terminado y cierre», §12 (ronda cerrar), decisión 9.

## Al terminar

- `go test ./...` y `golangci-lint run` en verde.
- `/do-git-commit` y marcar la tarea en `../task.md`.
