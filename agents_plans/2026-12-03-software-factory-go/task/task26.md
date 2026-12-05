---
type: tecnico
title: Tarea 26 · runAgent y land
description: Lanzar un agente en el sandbox (copiar Brain, entrada y esquemas, claude -p con esquema, guardar la sesión, clasificar el resultado) y, en land, comprobar el estado de git, traer, comprobar ficheros, escribir la línea de la sesión y subir o descartar sus commits (forbidden, discardCommits).
---

# Tarea 26 · `runAgent` y `land`: una sesión de agente de punta a punta

## Objetivo

La pieza que usan todos los caminos de la vuelta:

- lanzar un agente del Brain en el sandbox con su entrada y su esquema;
- leer y validar su salida;
- apuntar la sesión y la telemetría;
- traer sus commits al host, comprobar qué ficheros han tocado y subirlos o descartarlos.

## Depende de

Tareas 07, 10 y 25.

## Qué hay que hacer

1. **`session.go` `runAgent`** (especificación §4.4-4.5; arquitectura §6, §11):
   ```go
   func (f *factory) runAgent(ctx context.Context, t *turnCtx, kind agent.Kind, in agent.Input) (sessionOutcome, error)
   ```
   - `sessionOutcome` es lo que deja una sesión: `runAgent` lo rellena y `land` y quien llama lo leen (arquitectura §6):
     ```go
     type sessionOutcome struct {
         session agent.Session   // vacía si no hubo salida de claude
         exit    sandbox.Exit
         result  json.RawMessage // structured_output ya validado; nil si falló
         fail    *failure        // timeout, rc, sin JSON, sin esquema...; nil si fue bien
         quota   bool            // cuota agotada (clase 3)
         line    telemetry.Line  // la línea de la sesión, que escribe land
     }
     ```
   - El `error` que devuelve `runAgent` es solo de infraestructura o de `ctx` (`errWouldWait` incluido), nunca de la sesión.
   - `spec := brain.Agent(kind, in.Phase)`.
   - Entrada: `in.Version = 1`, `Kind`, datos comunes (`issue`, `comentarios` de la fábrica sin marcas, `carpeta_issue`, `rama`, `rama_issue`, `wiki`, `planes`, `vuelta`).
     - Los comentarios: solo los de la fábrica según `comment.IsFactory` (de la cuenta del token **y** con la marca en la primera línea), pasados por `comment.Strip`. Los de la cuenta del token sin la marca son de la persona y no entran aquí (especificación §2.2, §4.5).
   - Copia: `brain.WriteHomeTar(w, extra)` con `extra` = `factory/entrada.json` y `factory/esquemas/<tipo>.v1.json` de **todos** los tipos (`agent.Schema`; el de `decidir-fase` ya con las fases del Brain) → `boxes.Copy(name, tar, [".claude/skills", ".claude/agents", "factory"])`, dentro de `infra`. Así `contrato.md` remite a `~/factory/esquemas/` (especificación §4.5, decisión 29 del diseño).
   - Lanza con `boxes.Run(name, spec.Timeout, out, errw, "claude", "-p", "/"+spec.Skill+" ~/factory/entrada.json", "--model", spec.Model, "--dangerously-skip-permissions", "--output-format", "json", "--json-schema", <agent.Schema(kind, fases)>)`.
   - Guarda en `issues/<N>/sesiones/` (arquitectura §11):
     - `<AAAAMMDD-HHMMSS>-<tipo>.entrada.json`;
     - `.json` (stdout de claude escrito según llega; lleva el `structured_output`), `.err` y `.txt` (`Session.Result`);
     - el log apunta solo la ruta.
   - Clasifica, con `sessionResult(exit, session, schemaErr)` puro, en el orden de especificación §9.3:
     - `timeout`;
     - `sin JSON`;
     - el `subtype` si no es `success`;
     - `sin esquema`;
     - `success`.
   - **Línea de telemetría** de la sesión (también si falla), construida desde `agent.Session`: `sesion` = tipo de agente o skill de la fase, `donde` = `sandbox`. `runAgent` solo la prepara en `sessionOutcome.line`: **la escribe `land`**, cuando ya sabe si hay commits (arquitectura §11, decisión 30 del diseño).
   - Resultado (arquitectura §7):
     - cuota agotada (`QuotaExhausted`) → la sesión acaba y se marca como cuota (clase 3, no es infraestructura ni `*failure`); `land` trata sus commits como los de un fallo y `work`/`respond` devuelven después `errQuota`;
     - `ErrUnavailable` (en `Run`, el 125: sbx no ha podido lanzar la orden; en las demás órdenes de `boxes`, cualquier fallo, también un guion de git que falla dentro) → `boxes.Exists` (decisión 9): si sbx responde, exista el sandbox o no, es `*failure{"sandbox: <error>"}`; si no responde, es infraestructura y `infra` repite la orden;
     - timeout, rc ≠ 0, sin JSON y sin esquema → `*failure{reason}` en `sessionOutcome`.
2. **`land`** (arquitectura §6):
   ```go
   func (f *factory) land(ctx context.Context, t *turnCtx, kind agent.Kind, before string, s sessionOutcome) ([]git.Commit, error)
   ```
   Es el **único** camino por el que un commit del sandbox llega a GitHub (decisión 19). En este orden:
   1. **`boxes.GitState`**: el sandbox tiene que estar en `issue-N` y sin rebase, merge ni cherry-pick a medias (el merge de `fusionar` ya lo ha resuelto quien llama con `MergeInProgress`/`AbortMerge`, tarea 28). Si no, `badGitState`: `*failure{"estado de git inválido"}` y se descarta (especificación §4.7, caso 7).
   2. `boxes.Wake`, `repo.FetchSandbox(name, "issue-N")`, dentro de `infra`; `IsAncestor(before, traído)` (si no, historia reescrita); commits de `before..traído` y `ChangedFiles`.
   3. **`forbidden(kind agent.Kind, folder string, files []string) []string`**, pura (especificación §4.7):
      - **todos**: nada en `.claude/skills/do-proyecto/` (decisión 43);
      - `decidir-fase` solo `<carpeta_issue>/dudas.md`;
      - `respuestas-*` solo `<carpeta_issue>/`;
      - `fase` y `fusionar`, el resto libre. En `fusionar`, `files` serán los que difieren a la vez de `before` y del commit de desarrollo que se trae (lo añade la tarea 28): traer los cambios de la persona en `do-proyecto/` no cuenta.
   4. **`discardCommits(kind agent.Kind, c landCheck) bool`**, pura, con `landCheck{failed, answer, hasCommits, forbidden, rewritten, badGitState, badMerge}` (especificación §4.7, casos 1-3, 6 y 7; el 4 es la vuelta cortada y el 5, el push rechazado, abajo):
      - ficheros prohibidos, historia reescrita o estado de git inválido → se descartan y es `*failure{"ficheros prohibidos: ..."}`, `*failure{"historia reescrita"}` o `*failure{"estado de git inválido"}`;
      - `badMerge` (`fusionar` dejó el merge hecho con bloques de conflicto; lo pone la tarea 28) → se descartan;
      - `respuestas-*` con `Humano` o `Cerrar` y commits → se descartan y es fallo de esquema (`*failure{"sin esquema"}`);
      - sesión fallida o con cuota de `decidir-fase` o `respuestas-*` → se descartan;
      - sesión fallida o con cuota de `fase` o `fusionar` → se suben, sin informe.
   5. **Escribe la línea de la sesión** (`sessionResult`): una respuesta `Humano` o `Cerrar` con commits sale ya como `sin esquema` (especificación §9.3).
   6. Si se descartan: `boxes.ResetTo(name, "issue-N", before)` y no se sube nada.
   7. Si no: `repo.Push(traído, "issue-N")` (el SHA de `FETCH_HEAD`, solo avance rápido), dentro de `infra`, y devolver los commits. `Push` se puede repetir: antes de reintentar se mira `RemoteSHA` y, si el remoto ya está en el SHA que se subía, está hecho.
   8. En `decidir-fase` y `respuestas-*`, después de subir, `boxes.ResetTo(name, "issue-N", traído)`: sus cambios sin commit se tiran para que no los suba el `CommitLeftovers` de la sesión siguiente (especificación §4.7, decisión 42).
   - **Push de `issue-N` rechazado**: `ErrRejected` (alguien ha subido a `issue-N` durante la vuelta) o `*git.PushRefusedError` (protección de rama, hook o falta de `workflow`). Repetir no lo arregla, así que no es infraestructura. No se mezcla nada sin comprobar ni se fuerza nada: `boxes.ResetTo(name, "issue-N", before)` y `*failure{"push rechazado"}` o `*failure{"push rechazado por GitHub: <mensaje>"}`, sin reintentar (especificación §4.7 caso 5, §8.4, decisión 45; arquitectura decisiones 23 y 33). La vuelta siguiente trabaja sobre lo que haya en `origin/issue-N`. Se pierde el trabajo de esa sesión y el proceso sigue coherente; guardar esos commits en el sandbox no serviría de nada, porque el `Prepare` de la vuelta siguiente lo deja en `origin/issue-N`.

## Fuera de esta tarea

- Qué se hace con el resultado según el tipo de agente (tareas 27-32).

## Cómo se prueba que está hecha

```bash
go test ./engine/internal/factory/...
golangci-lint run
```

Con `fakeSandboxes` y git real:

- [ ] Un agente que hace dos commits y devuelve un JSON válido: los commits están en `origin/issue-N`, la sesión y la entrada están guardadas y hay una línea de telemetría `success`, escrita por `land`.
- [ ] El tar copiado lleva `factory/entrada.json` y `factory/esquemas/<tipo>.v1.json` de los cinco tipos, con las fases del Brain en el de `decidir-fase`.
- [ ] La entrada guardada solo tiene los comentarios de la fábrica, sin marcas. Un comentario ajeno, o uno de la cuenta del token sin marca, no entra.
- [ ] `sessionResult`, con una tabla del orden de prioridad.
- [ ] Timeout, rc 1, salida sin JSON y JSON que no cumple el esquema dan `*failure` con el motivo y una línea de telemetría.
- [ ] Cuota agotada → sesión marcada como cuota, no `*failure` ni espera de infraestructura.
- [ ] Sandbox borrado a mano (125 con `Exists` respondiendo) → `*failure` «sandbox: ...»; con sbx caído (`Exists` falla) → infraestructura, se espera y se repite.
- [ ] `forbidden`, con una tabla por tipo de agente, también con `.claude/skills/do-proyecto/proyecto.sh` en cada tipo.
- [ ] `discardCommits`, con una tabla de los casos 1-3, 6 y 7 de especificación §4.7 por tipo de agente (también con cuota).
- [ ] `decidir-fase` que toca `src/x.java` → los commits no se suben, el sandbox vuelve a `before` y es `*failure` con «ficheros prohibidos».
- [ ] Agente de `fase` que cambia `.claude/skills/do-proyecto/proyecto.sh` → prohibido y descartado.
- [ ] Historia reescrita en un agente de `fase` → no se sube nada y es `*failure`.
- [ ] Sesión que deja un rebase a medias u otra rama sacada → `*failure{"estado de git inválido"}`, nada subido y el sandbox en `issue-N` en `before`.
- [ ] Fallo de `decidir-fase` con un commit → se descarta; fallo de `fase` con commits → se suben.
- [ ] `decidir-fase` con un commit y cambios sin commit → el commit se sube y el sandbox queda limpio en el HEAD traído.
- [ ] Respuesta `Cerrar` de `respuestas-*` con un commit → descartado y la línea de la sesión dice `sin esquema`.
- [ ] **Push de `issue-N` rechazado** (otro clon sube a `origin/issue-N` durante la sesión) → `*failure{"push rechazado"}`, el sandbox vuelve a `before`, `origin/issue-N` queda como lo dejó el otro y la vuelta siguiente parte de ahí sin fallar.
- [ ] Push rehusado por un hook `pre-receive` del bare → `*failure` «push rechazado por GitHub: <mensaje>», sin reintentar, y el sandbox en `before`.
- [ ] Push cuya respuesta se pierde (el remoto sí lo recibió) → al reintentar, `RemoteSHA` ya cuadra y no se sube otra vez.
- [ ] El token no aparece en ningún fichero de `sesiones/` ni de `issues/`.

## Cambios respecto al plan

- **`ErrUnavailable` no es solo el 125** (de la tarea 21, por decisión de la persona): en `Copy`, `GitState`, `CommitLeftovers`, `ResetTo`, `MergeInProgress`, `AbortMerge`, `StartMerge` y `Head` cualquier fallo, también un código ≠0 de git dentro, envuelve `sandbox.ErrUnavailable` (salvo con ctx cancelado), y en `Prepare` los de sbx y de git (no la falta de plantilla ni un sandbox ajeno con su nombre), así que `land` y `runAgent` pasan **todo** error de `boxes` por `boxes.Exists`: sbx respondiendo es `*failure{"sandbox: <error>"}`, sin responder es infraestructura. `Run` no cambia: el código del agente vuelve en `Exit.Code` y solo el 125 o un fallo del CLI son `ErrUnavailable` (arquitectura §3.11 y §6).
- **Sin `salida` en la entrada** (de la tarea 07): la entrada ya no lleva `Output` (`salida`, la ruta donde el agente escribiría el JSON si no hubiera salida estructurada): la tarea 07 comprobó que Claude Code da `structured_output`, y la persona decidió quitar el campo (especificación §4.5, arquitectura §3.6).
- **De la tarea 25**: `classify` toma `sandbox.ErrUnavailable` siempre por infraestructura, así que la pregunta a `Exists` va dentro de la operación que se pasa a `infra`: si sbx responde, la operación devuelve ya el `*failure{"sandbox: ..."}`, que `infra` no repite. Si una orden de sbx falla, `infra` mira antes de esperar si el daemon pide reinicio y, si lo reinicia, repite sin esperar.

## Referencias

- `../especificacion.md` §2.2 (comentarios de la cuenta del token), §4.4-4.7, §6.9 (sandbox), §8.3, §9.1-9.3, decisiones 42, 43 y 45.
- `../arquitectura.md` §3.6 (esquemas), §3.9 (`Push`, `RemoteSHA`, `PushRefusedError`), §3.11 (`GitState`, `ResetTo`, `Exists`), §6 (tabla de funciones puras, `land`, push rechazado, `turnCtx`), §7, §11, decisiones 9, 19, 23, 29, 30 y 33.

## Al terminar

- `go test ./...` y `golangci-lint run` en verde.
- `/do-git-commit` y marcar la tarea en `../task.md`.
