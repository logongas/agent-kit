---
type: tecnico
title: Tarea 02 · Paquete config
description: Leer, completar por defecto y validar el JSON de una factoría, con el token en un tipo Secret que nunca se imprime.
---

# Tarea 02 · Paquete `config`

## Objetivo

Leer el fichero de configuración de una factoría y devolverlo validado y con los valores por defecto, sin que el token pueda salir nunca en un `fmt` o en un `slog`.

## Depende de

Tarea 01.

## Qué hay que hacer

En `engine/internal/config/`, con `doc.go`:

```go
type Config struct {
    Repo        Repo          // "repositorio": Owner, Name
    Token       Secret        // "token"
    Brain       string        // "brain"
    DevBranch   string        // "rama"
    Wiki        string        // "wiki"
    Plans       string        // "planes"
    Network     []string      // "red"
    Dir         string        // "carpeta_trabajo"
    Wait        time.Duration // "espera_min", 5 min por defecto
    MaxTurns    int           // "tope_vueltas", 30
    MaxFailures int           // "fallos_max", 3
    Person      string        // "persona"; vacío = la cuenta del token (lo completa factory)
    GitAuthor   *Author       // "git_autor" {nombre, correo}; nil = la cuenta del token
}
type Repo struct{ Owner, Name string }
func (r Repo) String() string // "dueño/nombre"
func (r Repo) Slug() string   // "<dueño>-<repo>-<hash>": cerrojo y prefijo de los sandboxes
type Author struct{ Name, Email string }

type Secret string
func (Secret) String() string        // "***"
func (Secret) LogValue() slog.Value  // "***"
func (Secret) Format(fmt.State, rune) // "***" con cualquier verbo (%#v, %d...)
func (Secret) MarshalText() ([]byte, error) // "***" en encoding/json y el JSONHandler de slog
func (s Secret) Reveal() string

func Load(path string) (Config, error)
```

Reglas (especificación §2.2, arquitectura §3.1):

- Se decodifica con `DisallowUnknownFields`: un campo desconocido es un error (decisión 17).
- Campos obligatorios: `repositorio`, `token`, `brain`, `rama`, `wiki`, `planes`, `red` y `carpeta_trabajo`. Si falta alguno, el error dice cuál.
- `repositorio` tiene la forma `dueño/nombre`, sin más barras y sin partes vacías.
- `carpeta_trabajo` es una ruta absoluta.
- **`Slug`** (especificación §8.1, decisión 47): dueño y repositorio en minúsculas, y lo que no sea `[a-z0-9-]` pasa a `-`. Detrás va **siempre** `-` y 6 hexadecimales del SHA-256 de `strings.ToLower(String())` (GitHub no distingue mayúsculas): al sanear, `a-b/c` y `a/b-c` darían el mismo nombre. Lo usan `main` para el cerrojo (`/run/lock/software-factory-<Slug()>.lock`) y `sandbox` para el prefijo. El recorte al límite de sbx no es de aquí: lo hace `sandbox` (tarea 20) y conserva el hash.
- Por defecto: `espera_min` 5, `tope_vueltas` 30, `fallos_max` 3. Si vienen, tienen que ser mayores que 0.
- `config` no escribe en el log. El aviso por permisos distintos de 600 lo da `main` (tarea 24).
- Los errores van en español, en minúscula y con contexto (`leer configuración <ruta>: ...`).
- Los errores no incluyen el valor del token, ni siquiera en uno de decodificación: hay que comprobar que el mensaje de `json` no lo arrastra.

## Fuera de esta tarea

- El aviso por permisos y el uso desde `main` (tarea 24).
- Completar `Person` y `GitAuthor` con la cuenta del token (tarea 24).
- Comprobar que el token es clásico y tiene `repo`, `project` y `workflow` (especificación §2.2, §6.1 paso 3): lo hace `factory` al arrancar con la cabecera `X-OAuth-Scopes` (tareas 17 y 24).

## Cómo se prueba que está hecha

```bash
go test ./engine/internal/config/...
golangci-lint run
```

Pruebas de tabla con ficheros en `t.TempDir()`:

- [x] El ejemplo de especificación §2.2 se carga con los defectos esperados (`Wait` = 5 min).
- [x] Cada campo obligatorio que falta da un error que lo nombra.
- [x] Un campo desconocido (por ejemplo `tope_vuelta`) es un error.
- [x] `repositorio` mal formado (`a`, `a/`, `a/b/c`) y `carpeta_trabajo` relativa son errores.
- [x] `fmt.Sprint(cfg)`, una tabla de verbos (`%v %+v %#v %s %d %x %q`) sobre `cfg` y `cfg.Token`, y un `slog` de texto y otro JSON con `cfg.Token` y `cfg` no contienen el token.
- [x] `git_autor` se lee con `nombre` y `correo`.
- [x] `Slug`: `Logongas/Prueba.Repo` da `logongas-prueba-repo-<6 hex>`; `a-b/c` y `a/b-c`, y `x/my.repo` y `x/my-repo`, dan slugs distintos; `Owner/Repo` y `owner/repo` dan el mismo; el hash es el SHA-256 de `strings.ToLower(String())`.

## Cambios respecto al plan

- **Hash de `Slug`**: es el SHA-256 de `strings.ToLower(String())`, como dice arquitectura §3.1, y no de `String()` tal cual. Esta tarea, al resumir §3.1, había perdido el `ToLower`. GitHub no distingue mayúsculas en `dueño/repo`: sin él, `Owner/Repo` y `owner/repo` cogerían cerrojos distintos y dos Engines podrían trabajar a la vez sobre el mismo repositorio. Lo decidió el decididor de forma directa, porque ya lo dice §3.1. La prueba comprueba además que `Owner/Repo` y `owner/repo` dan el mismo `Slug`.
- **`Secret` lleva dos métodos más** para cumplir «nunca en un `fmt` o en un `slog`» (lo decidió el decididor por consenso):
  - `Format(fmt.State, rune)` escribe `***` con cualquier verbo. Con solo `String`, `%#v` usa `GoString` y un verbo que no vale para un string (`%d`) imprime el valor en claro sin llamar a ningún método. No lleva `GoString`: con `Format`, `fmt` nunca lo llama.
  - `MarshalText() ([]byte, error)` devuelve `***`. El `JSONHandler` de `slog` y `encoding/json` serializan un struct con el `Secret` dentro sin pasar por `LogValue`. No hay `UnmarshalText`: el token se sigue decodificando como string.
- **Pruebas de `fmt` y `slog`**: en vez de `fmt.Sprint(cfg)` y `fmt.Sprintf("%v %+v", ...)` solos, una tabla de verbos (`%v %+v %#v %s %d %x %q`) con `fmt.Sprintf` sobre `cfg` y `cfg.Token`, y `slog` de texto y JSON con `cfg.Token` y con `cfg`.

## Referencias

- `../especificacion.md` §2.2, §6.1 paso 2, §8.1, decisión 47.
- `../arquitectura.md` §3.1, §3.4, §3.11 («Nombres»), §13 (`sandbox` y `config`), decisión 17.

## Al terminar

- `go test ./...` y `golangci-lint run` en verde.
- `/do-git-commit` y marcar la tarea en `../task.md`.
