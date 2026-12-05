---
type: tecnico
title: Tarea 20 · Paquete sandbox (nombres, ejecución y borrado)
description: Nombres con el prefijo config.Repo.Slug() (hash siempre) y recorte que conserva el hash, Ours, Exists, Run con timeout dentro y fuera (124/137), Wake, Stop y Remove con sus reglas de red, con pruebas de integración contra sbx.
---

# Tarea 20 · Paquete `sandbox`: nombres, ejecutar, parar y borrar

## Objetivo

Envoltorio fino sobre `sbx` para lo básico:

- nombres únicos por factoría;
- saber qué sandboxes son de esta factoría;
- ejecutar una orden con límite;
- parar y borrar sin dejar reglas de red huérfanas.

## Depende de

Tareas 02 y 04.

## Qué hay que hacer

**Interfaz del paquete** (arquitectura principio 1 y §5): `Sandboxes` en `sandbox.go`, implementada por `sandboxes`; `New` recibe el `proc.Runner` y devuelve `Sandboxes`. `IssueName`, `VerifyName` y los structs `Info`, `Exit` no llevan interfaz.

En `engine/internal/sandbox/` (arquitectura §3.11):

```go
type sandboxes struct { run proc.Runner; prefix, workspace, template string; hosts []string }
type Info struct { Name string; Workspaces []string; Running bool }
type Exit struct { Code int; TimedOut bool; Elapsed time.Duration }
var ErrUnavailable = errors.New("sbx no ha podido lanzar la orden") // 125 y fallos del CLI

func New(run proc.Runner, repo config.Repo, workspace string, hosts []string) Sandboxes
func IssueName(prefix string, n int) string       // <prefijo>issue-N
func VerifyName(prefix, branch string) string     // <prefijo>verificar-<rama saneada>
func (s *sandboxes) Ours(ctx context.Context) ([]Info, error)
func (s *sandboxes) Exists(ctx context.Context, name string) (bool, error) // sbx ls: error si sbx no responde
func (s *sandboxes) Run(ctx context.Context, name string, limit time.Duration, out, errw io.Writer, args ...string) (Exit, error)
func (s *sandboxes) Wake(ctx context.Context, name string) error   // sbx exec <n> true
func (s *sandboxes) Stop(ctx context.Context, name string) error
func (s *sandboxes) Remove(ctx context.Context, name string) error // reglas de red una a una por id y después sbx rm
```

- **Nombres** (especificación §8.1):
  - minúsculas, y lo que no sea `[a-z0-9-]` pasa a `-`;
  - el prefijo es `config.Repo.Slug()` + `-` (tarea 02): `<dueño>-<repo>-<hash>-`, con **siempre** 6 hexadecimales del SHA-256 de `dueño/repo` (especificación decisión 47: `a-b/c` y `a/b-c` darían si no el mismo nombre);
  - **a comprobar**: el límite de longitud de sbx (constante `maxName`). Se prueba creando sandboxes con nombres largos y se apunta en «Resultado»;
  - si un nombre lo pasa, se recorta la parte `<dueño>-<repo>` y el hash se queda, así que sigue siendo único.
- **`Ours`**: `sbx ls --json`, quedándose con los que tienen el prefijo **y** el workspace igual al clon. Los demás no se tocan nunca.
- **`Exists`**: `sbx ls --json`, una orden que no depende de ningún issue, y mira si está `name`. Si sbx no responde, `ErrUnavailable` envuelto. La usa `factory` cuando falla `Prepare` (tarea 21) o cuando una orden da `ErrUnavailable` (125), en el sandbox del issue o en el de la red de seguridad: si sbx responde (exista el sandbox o no, por ejemplo porque alguien lo borró a mano), el fallo es del issue; si no, es infraestructura (especificación §6.9, arquitectura §3.11 y decisión 9).
- **`Run`**:
  - `sbx --no-input exec -w <workspace> <n> timeout <s> <args>` con `proc.Cmd{Limit: limit + 300s, Grace: 60s}` y stdin nil;
  - `TimedOut` vale con 124, o con `LimitHit` y cualquier código. Con `LimitHit`, `proc` devuelve su error de límite (no `*ExitError`), que aquí es `TimedOut` y no `ErrUnavailable`. Con `TimedOut`, hace `Stop`;
  - el código 125 (sbx no ha podido lanzar la orden) da `ErrUnavailable`; cualquier otro código es el de la orden y vuelve en `Exit.Code`.
- **`Remove`**:
  - primero las reglas de red del sandbox (`sbx policy ls <n> --json`), quitadas una a una por id con `sbx policy rm ... --force`;
  - después `sbx rm --force`;
  - ese `--force` es de sbx, no de git: solo evita la pregunta de confirmación de sbx (especificación §8.8);
  - un sandbox que no existe no es error, pero sus reglas sí se quitan.
- Todas las órdenes `sbx` con `--no-input`, un límite corto (5 min) y stdin nil. Un fallo del CLI de sbx (o pasar ese límite) da `ErrUnavailable`, envuelto: es infraestructura (arquitectura §7).
- `doc.go` con lo aprendido de sbx (cabecera de `/home/logongas/Documentos/desarrollo/bucle-ralph/prueba-bucle-ralph/factory/util/sandbox.sh`):
  - 124 frente a 137;
  - nunca la terminal;
  - remoto `sandbox-<n>` solo con el sandbox en marcha;
  - las reglas de red sobreviven al sandbox.

## Fuera de esta tarea

- Crear y preparar sandboxes (tarea 21), daemon y plantilla (tarea 22).

## Cómo se prueba que está hecha

```bash
go test ./engine/internal/sandbox/...
SF_IT_SBX=1 go test -tags integration ./engine/internal/sandbox/...
golangci-lint run
```

- [x] `sandbox.go` solo tiene `Sandboxes`. `<paquete>.go` solo tiene la interfaz, con un comentario por método; la implementación es un tipo sin exportar con `var _ <Interfaz> = (*<tipo>)(nil)`; quien la usa la guarda como interfaz.
- [x] Unitarias: prefijo (`Logongas/Mi_Repo.x` → `logongas-mi-repo-x-<6 hex>-`), `IssueName`, `VerifyName`; `a-b/c` y `a/b-c`, y `my.repo` y `my-repo`, dan prefijos distintos; recorte: dos repositorios largos distintos dan nombres distintos ≤ `maxName` que conservan el hash.
- [x] Unitarias: `Ours` con una salida de `sbx ls --json` grabada (prefijo correcto y workspace distinto → fuera).
- [x] Integración (sbx real, sandbox creado a mano en la prueba con la base `docker/sandbox-templates:claude-code`):
  - `Run` de `true` → 0;
  - `sleep 100` con límite de 2 s → `TimedOut` con 124 y sandbox parado;
  - `kill -9 $$` dentro → 137 sin `TimedOut`;
  - `Run` en un sandbox que no existe → `ErrUnavailable` (125), y entonces `Exists` → false sin error;
  - `Exists` de un sandbox creado → true;
  - `Remove` deja `sbx policy ls` sin reglas de ese sandbox.
- [x] El límite real de nombres de sbx está en «Resultado» y en `maxName`.

## Resultado

Medido con sbx v0.55.0 (pruebas de integración `SF_IT_SBX=1` en verde y órdenes a mano, con sandboxes `sfit-t20-*` de usar y tirar):

- **Límite de nombres: 63 caracteres** (`maxName = 63`). `sbx create --name` con 64 falla al momento con rc 1 («sandbox name cannot exceed 63 characters»); con 63 funciona (`TestNameLimitIT`). La ayuda de `--name` dice además: 2–63 letras ASCII, números, guiones o puntos, cada parte entre puntos empieza y acaba en letra o número, y `default` está reservado. Por eso un nombre no puede acabar en `-`.
- **Códigos de `sbx exec`**: 0; 124 con `timeout` dentro; 137 con `kill -9 $$` dentro, también a través de `timeout`; 127 si falta la orden; 125 si el sandbox no existe («error: sandbox '<n>' not found»).
- **SIGTERM a `sbx exec` en el host**: sbx sale con 1 («context canceled») y la orden sigue viva dentro hasta `sbx stop`. Lo confirma la regla de `TimedOut` con `LimitHit` y cualquier código. El caso con el `Run` real no se ha probado: haría falta esperar el límite + 300 s.
- **Sandbox que no existe**: `sbx stop`, `sbx rm --force` y `sbx policy ls <n>` fallan con rc 1 («not found»). `sbx policy rm network --sandbox <n> --id <id>` no mira si existe: busca la regla en las de `<n>` («rule … not found in a scoped policy for sandbox …»).
- **Reglas de red**: en sbx 0.55, `sbx rm` borra las reglas añadidas con `--sandbox` (y la del kit), y `sbx policy allow … --sandbox <n>` falla si `<n>` no existe. Así que hoy no quedan reglas huérfanas: el caso «sandbox que no existe con reglas» no se puede provocar y no tiene prueba real. `sbx policy rm network` sin `--force` y con `--no-input` falla pidiendo `--force`.
- **`sbx ls --json`**: array de `{name, id, agent, status ("running" | "stopped"), last_used_at, mounts, workspaces, created_at}`. Con `--clone`, `workspaces` es la ruta del host y el montaje es `<ws>:/run/sandbox/source:ro`. Además, sbx monta un almacén de skills compartido en `/home/agent/.claude/skills:ro` (opción `--skills`, por defecto `readonly`): afecta a la copia de skills de la tarea 21.
- **Remoto `sandbox-<n>`**: `sbx stop` lo quita del clon («is restored when the sandbox next starts») y `sbx exec` lo repone; un `exec` sobre un sandbox parado lo arranca y escribe «✓ sandbox <n> — started» en stderr. `sbx rm` de un sandbox `--clone` avisa de que las ramas traídas se reflejan en `refs/sandboxes/<n>/*`; el Engine trae con `--refmap=` (tarea 15).

## Cambios respecto al plan

- **`ErrUnavailable` no es solo el 125 y los fallos del CLI** (cambiado en la tarea 21 por decisión de la persona; arquitectura §3.11): cualquier fallo de `Copy` y de los guiones de git dentro del sandbox también lo envuelve. Lo de esta tarea (`Run` y las órdenes cortas de sbx) no cambia.
- **`TimedOut` con `LimitHit` y cualquier código**, no solo con 137 (cambiado al implementar la tarea 04, por decisión de la persona; arquitectura §3.11 y §8). sbx captura SIGTERM: tras pasar el límite del host puede salir con 0 o con 143, y con la regla de antes no habría `TimedOut`, así que no se haría `Stop` y lo de dentro seguiría vivo (especificación §8.5). Además, desde la tarea 04, si vence `Limit` `proc.Run` devuelve un error de límite (no `*ExitError`) con `Result.LimitHit`: `Run` lo mira antes de tratar el error como fallo del CLI. Un 137 sin `LimitHit` sigue siendo un SIGKILL dentro, sin `TimedOut`. El caso de sbx saliendo con 0 o 143 tras el límite del host no tiene casilla con sbx real (el límite del host es el de dentro + 300 s): si no se puede provocar, se apunta en «Resultado» como no probado.

- **`Prefix` y `ParseName`** (añadidos al implementar, por decisión del decididor). `factory` necesita el prefijo para llamar a `IssueName` y `VerifyName`: lo saca de la función pura `Prefix(repo config.Repo) string`, que usa también `New`, y no de un método de `Sandboxes`. `Prefix` recorta `<dueño>-<repo>` a 30 caracteres, así que el prefijo mide como mucho 38 y deja 25 para `issue-` más los 19 dígitos de un int64. `VerifyName` corta el final de la rama si el nombre pasa de 63 y quita siempre los `-` finales. Dos ramas pueden acabar con el mismo nombre, pero no estorba: se verifica una rama cada vez y el sandbox se tira si existe. `ParseName(prefix, name) (Kind, n, ok)` es la inversa, para que la limpieza (tarea 33) y `fakeSandboxes` (tarea 23) no conozcan el formato. `Ours` sigue filtrando por prefijo y workspace.
- **`Remove` lista las reglas con `sbx policy ls --json` global**, filtrando `applies_to == "sandbox:<n>"`, red y `editable` (las del kit no lo son). La tarea decía `sbx policy ls <n> --json`, que falla si el sandbox no existe, y entonces no se quitarían sus reglas. Después `sbx rm --force` solo si existe (`sbx ls`). **`Stop` de un sandbox que no existe no hace nada**, como en bash. La casilla de `Remove` se comprueba con el listado global.
- **Recorte siempre en `Prefix`** (decisión de la persona): especificación §8.1 y arquitectura §3.11 corregidas. **El campo `template`** del struct no está todavía: lo añade la tarea 21 con `SetTemplate`.

## Referencias

- `../especificacion.md` §6.9, §8.1, §8.5, §8.8, decisión 47.
- `../arquitectura.md` §3.1 (`Repo.Slug`), §3.11, §7, §13 (nombres), «Contexto / sbx», decisión 9.

## Al terminar

- `go test ./...` y `golangci-lint run` en verde.
- `/do-git-commit` y marcar la tarea en `../task.md`.
