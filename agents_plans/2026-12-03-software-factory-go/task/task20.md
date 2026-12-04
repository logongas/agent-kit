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

- [ ] `sandbox.go` solo tiene `Sandboxes`. `<paquete>.go` solo tiene la interfaz, con un comentario por método; la implementación es un tipo sin exportar con `var _ <Interfaz> = (*<tipo>)(nil)`; quien la usa la guarda como interfaz.
- [ ] Unitarias: prefijo (`Logongas/Mi_Repo.x` → `logongas-mi-repo-x-<6 hex>-`), `IssueName`, `VerifyName`; `a-b/c` y `a/b-c`, y `my.repo` y `my-repo`, dan prefijos distintos; recorte: dos repositorios largos distintos dan nombres distintos ≤ `maxName` que conservan el hash.
- [ ] Unitarias: `Ours` con una salida de `sbx ls --json` grabada (prefijo correcto y workspace distinto → fuera).
- [ ] Integración (sbx real, sandbox creado a mano en la prueba con la base `docker/sandbox-templates:claude-code`):
  - `Run` de `true` → 0;
  - `sleep 100` con límite de 2 s → `TimedOut` con 124 y sandbox parado;
  - `kill -9 $$` dentro → 137 sin `TimedOut`;
  - `Run` en un sandbox que no existe → `ErrUnavailable` (125), y entonces `Exists` → false sin error;
  - `Exists` de un sandbox creado → true;
  - `Remove` deja `sbx policy ls` sin reglas de ese sandbox.
- [ ] El límite real de nombres de sbx está en «Resultado» y en `maxName`.

## Resultado

_(Se rellena al hacer la tarea.)_

## Cambios respecto al plan

- **`TimedOut` con `LimitHit` y cualquier código**, no solo con 137 (cambiado al implementar la tarea 04, por decisión de la persona; arquitectura §3.11 y §8). sbx captura SIGTERM: tras pasar el límite del host puede salir con 0 o con 143, y con la regla de antes no habría `TimedOut`, así que no se haría `Stop` y lo de dentro seguiría vivo (especificación §8.5). Además, desde la tarea 04, si vence `Limit` `proc.Run` devuelve un error de límite (no `*ExitError`) con `Result.LimitHit`: `Run` lo mira antes de tratar el error como fallo del CLI. Un 137 sin `LimitHit` sigue siendo un SIGKILL dentro, sin `TimedOut`. El caso de sbx saliendo con 0 o 143 tras el límite del host no tiene casilla con sbx real (el límite del host es el de dentro + 300 s): si no se puede provocar, se apunta en «Resultado» como no probado.

## Referencias

- `../especificacion.md` §6.9, §8.1, §8.5, §8.8, decisión 47.
- `../arquitectura.md` §3.1 (`Repo.Slug`), §3.11, §7, §13 (nombres), «Contexto / sbx», decisión 9.

## Al terminar

- `go test ./...` y `golangci-lint run` en verde.
- `/do-git-commit` y marcar la tarea en `../task.md`.
