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
func (s Secret) Reveal() string

func Load(path string) (Config, error)
```

Reglas (especificación §2.2, arquitectura §3.1):

- Se decodifica con `DisallowUnknownFields`: un campo desconocido es un error (decisión 17).
- Campos obligatorios: `repositorio`, `token`, `brain`, `rama`, `wiki`, `planes`, `red` y `carpeta_trabajo`. Si falta alguno, el error dice cuál.
- `repositorio` tiene la forma `dueño/nombre`, sin más barras y sin partes vacías.
- `carpeta_trabajo` es una ruta absoluta.
- **`Slug`** (especificación §8.1, decisión 47): dueño y repositorio en minúsculas, y lo que no sea `[a-z0-9-]` pasa a `-`. Detrás va **siempre** `-` y 6 hexadecimales del SHA-256 de `String()`: al sanear, `a-b/c` y `a/b-c` darían el mismo nombre. Lo usan `main` para el cerrojo (`/run/lock/software-factory-<Slug()>.lock`) y `sandbox` para el prefijo. El recorte al límite de sbx no es de aquí: lo hace `sandbox` (tarea 20) y conserva el hash.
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

- [ ] El ejemplo de especificación §2.2 se carga con los defectos esperados (`Wait` = 5 min).
- [ ] Cada campo obligatorio que falta da un error que lo nombra.
- [ ] Un campo desconocido (por ejemplo `tope_vuelta`) es un error.
- [ ] `repositorio` mal formado (`a`, `a/`, `a/b/c`) y `carpeta_trabajo` relativa son errores.
- [ ] `fmt.Sprint(cfg)`, `fmt.Sprintf("%v %+v", cfg.Token, cfg)` y un `slog` con `cfg.Token` no contienen el token.
- [ ] `git_autor` se lee con `nombre` y `correo`.
- [ ] `Slug`: `Logongas/Prueba.Repo` da `logongas-prueba-repo-<6 hex>`; `a-b/c` y `a/b-c`, y `x/my.repo` y `x/my-repo`, dan slugs distintos; el hash es el SHA-256 de `String()`.

## Referencias

- `../especificacion.md` §2.2, §6.1 paso 2, §8.1, decisión 47.
- `../arquitectura.md` §3.1, §3.4, §3.11 («Nombres»), §13 (`sandbox` y `config`), decisión 17.

## Al terminar

- `go test ./...` y `golangci-lint run` en verde.
- `/do-git-commit` y marcar la tarea en `../task.md`.
