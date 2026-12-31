---
description: Qué es la carpeta github/ (órdenes de bash genéricas sobre gh api, github-issue.sh y github-kanban.sh, que no saben nada de quien las llama) y qué no hacen, su forma común (opciones globales, salida en texto y en JSON de una línea, códigos de salida 0 a 6), cómo se resuelven el token (--token, GH_TOKEN, GITHUB_TOKEN, sesión de gh; sin gh auth login), con sus scopes, y el repositorio, cómo lib/common.sh llama a gh api y clasifica sus errores (también los de GraphQL con HTTP 200, el estado HTTP en el mensaje y el corte por exceso de peticiones), cómo las enlaza el instalador del kit, qué hay que respetar al escribir una orden nueva y ejemplos de uso.
---

# Arquitectura de github/

`/github/` guarda órdenes de bash para trabajar con GitHub desde un script, un agente o a mano, sin escribir
llamadas a la API. Son **genéricas**: no saben nada de los skills del kit ni de nombres
concretos de etiquetas o columnas; lo que es de un uso concreto lo decide quien las llama con los argumentos
([ADR-02](ADR.md)). Van sobre `gh api` con el token en `GH_TOKEN`, sin depender de `gh auth login`
([ADR-01](ADR.md)).

```
github/
├── github-issue.sh          issues, comentarios, etiquetas, issue status y cuentas (ver github-issue.md)
├── github-kanban.sh         proyectos v2 como kanban, sus columnas y sus tarjetas (ver github-kanban.md)
├── lib/common.sh            lo que comparten las órdenes: opciones globales, token, repositorio, llamadas a gh
└── tests/                   tests con un gh falso, sin red, y e2e.sh contra GitHub de verdad (ver pruebas.md)
```

Las palabras con un sentido propio (columna, issue status, kanban, tarjeta) están en [glosario.md](glosario.md).

En la raíz de la carpeta están solo lo que se lanza y `tests/`; lo demás va en `lib/`. El
instalador del kit enlaza siempre las dos órdenes en `~/.local/bin` (`instalar_github` y `ORDENES_GITHUB` en
`/lib/agent-kit-install.py`), sin opción ni entrada en `agents.config.json`, y en Windows sin `.cmd`, solo
los enlaces para Git Bash ([ADR-06](ADR.md)). Si falta `gh` en el `PATH`, avisa y las enlaza igual. Los skills
`do-git-*` usan `gh issue` y `gh label` con la sesión de `gh auth login`, no estas órdenes.

**El contrato** para quien las llama es esta página, con lo común, y la ayuda de cada subcomando, que es la
referencia de sus opciones y de los campos de su JSON (la wiki no la copia).

**No hacen**: pull requests, hitos (solo asignar uno al crear un issue), iteraciones, campos del proyecto que no
sean el de las columnas, borradores, borrar issues ni nada de GitLab.

## Forma común de las órdenes

- `<orden> <subcomando> [argumentos] [opciones]`. Opciones largas en kebab-case, subcomandos y mensajes en
  inglés (los comentarios del código, también). `--opcion valor` y `--opcion=valor` valen los dos.
- **Requisitos**: bash 4 o posterior, `gh` 2.40 o posterior y `git` (solo para deducir el repositorio). Nada
  más: no usan `jq`, el JSON se filtra con el `--jq` de `gh`, que lleva el suyo. Si falta algo, código 5
  (`ghc_require_gh`; `common.sh` comprueba bash 4 nada más cargarse). El instalador del kit instala `gh` si falta,
  pero no actualiza uno antiguo.
- **Opciones globales**, válidas en cualquier posición (`ghc_parse_global`): `--token`, `--repo`, `--json` y
  `-h`/`--help`. Un `--` corta la búsqueda: lo que va detrás no se toca (para un valor que parezca una opción
  global, como `--body -h`; con `--body=-h` también vale). `--token` y `--repo` con el valor que empieza por `-`
  o vacío son un error de uso. `github-kanban.sh` añade las suyas (`--owner`, `--project`, `--field`), que lee
  cada subcomando y no `ghc_parse_global` (ver [github-kanban.md](github-kanban.md)).
- **Ayuda**: `<orden> --help`, `<orden> SUBCOMANDO --help` o `<orden> help [SUBCOMANDO]`. No hace falta `gh`, ni
  token, ni repositorio: se atiende antes de `ghc_init`.
- **Salida**:
  - Sin `--json`: texto para personas, una línea por elemento y columnas separadas por tabuladores en los
    listados. Las órdenes que crean algo escriben solo su número o su id, para poder usarlo en un script.
  - Con `--json`: un objeto (o un array en los listados) **en una sola línea**. Es el contrato para los
    programas que llamen a la orden.
  - Los errores van a stderr como `<orden>: error: <mensaje>`. Los de la API acaban en `(HTTP nnn)` cuando se
    sabe el estado, y en el corte por exceso de peticiones va antes una línea `rate limit; ...`
    ([ADR-07](ADR.md)).
  - Cuando un código junta cosas distintas, quien llama las distingue por el mensaje, que por eso es parte del
    contrato: `project not found`, `field not found` y `column not found` (código 3 de `github-kanban.sh`),
    `several projects are called` (código 2 de `ensure`), `(HTTP nnn)` y, sin token, `no GitHub token`.
- **Códigos de salida** (constantes `GHC_E_*` de `common.sh`):

  | Código | Cuándo |
  |---|---|
  | 0 | Bien. |
  | 1 | Error de GitHub o de `gh` que no es ninguno de los siguientes (también los 5xx). |
  | 2 | Uso incorrecto: opción desconocida, falta un argumento, repositorio que no sale. |
  | 3 | No existe: issue, etiqueta, estado, milestone, dueño, proyecto, campo o columna. |
  | 4 | Autenticación o permisos: sin token, token no válido, falta un scope (los proyectos piden `project`). |
  | 5 | Falta un requisito: `gh` no instalado o más antiguo que 2.40, o bash anterior a 4. |
  | 6 | Corte por exceso de peticiones, primario o secundario. |

- **Idempotencia**: lo que se pide que exista y ya existe, o que no esté y ya no está, no es un error (quitar una
  etiqueta que el issue no tiene, cerrar un issue cerrado, repetir un `ensure`). Las excepciones están decididas
  una a una en [github-issue.md](github-issue.md).

## `lib/common.sh`

Se carga con `source` (nunca se ejecuta) y lo hace cada orden: calcula `root` con `readlink -f
"${BASH_SOURCE[0]}"` (para que valga un enlace a la orden), fija `GHC_CMD` (el nombre que sale en los errores),
carga `common.sh`, llama a `ghc_parse_global "$@"` y, pasada la ayuda y las comprobaciones de uso propias, a
`ghc_init`. Todo lo público empieza por `ghc_` (funciones) o `GHC_` (variables); lo único que se exporta es
`GH_TOKEN`. La cabecera del fichero tiene el ejemplo y las convenciones.

Cosas que hay que respetar al tocarlo o al escribir una orden sobre él:

- **Las funciones no dependen de `set -e`**, para que sirvan también dentro de un `if` o tras `||`. Los errores
  fatales (`ghc_die`, `ghc_usage_error`, `ghc_init`) escriben el mensaje y hacen `exit`. Dentro de `$(...)`, ese
  `exit` solo sale del subshell: el código llega al llamador como el estado de la asignación (`x=$(...)`; con
  `local x=$(...)` se perdería).
- **Con `set -u` y bash anterior a 4.4**, un array que puede estar vacío se expande como
  `${arr[@]+"${arr[@]}"}`.
- **`ghc_init` hace tres cosas en este orden**: requisitos (5), repositorio (2) y token (4). Por eso, sin
  repositorio ni token, el error es el de uso, no el de autenticación. `--repo-optional` deja pasar la falta de
  repositorio, para órdenes que no lo necesiten (`github-kanban.sh` lo usa cuando se le da `--owner`). Un
  subcomando al que el repositorio no le importa nada no llama a `ghc_init`, sino a `ghc_require_gh` y
  `ghc_resolve_token` (`github-issue.sh whoami`).

### Token

`ghc_resolve_token` lo busca en este orden: `--token`, la variable `GH_TOKEN`, la variable `GITHUB_TOKEN` y la
sesión de `gh` (`gh auth token`). Si no hay nada, código 4 con un mensaje que dice las tres formas.

- Con `--token` o con `GITHUB_TOKEN`, `common.sh` pone el valor en `GH_TOKEN` y lo exporta. `gh` da a `GH_TOKEN`
  preferencia sobre su sesión guardada y no pide login, así que las órdenes funcionan en una máquina o un
  contenedor donde nunca se hizo `gh auth login`. Con la sesión no exporta nada: `gh` ya la usa.
- **El token nunca sale ni en stdout ni en stderr.** Todo mensaje pasa por `ghc_redact`, que cambia por `***`
  los valores de `GH_TOKEN`, `GITHUB_TOKEN`, `--token` y la sesión. Lo que la orden no puede evitar es que
  `--token` se vea en `ps` mientras corre: la ayuda lo avisa y recomienda `GH_TOKEN`.
- No hay `--token-file`: la variable ya evita el `ps` ([ADR-01](ADR.md)).
- **Scopes**: `repo` para los issues y las etiquetas; `repo` y `project` para el kanban, con un token clásico (PAT):
  los fine-grained no sirven para los proyectos de una cuenta de usuario.

### Repositorio

`ghc_resolve_repo` lo busca en este orden: `--repo`, la variable `GH_REPO` y el remoto `origin` de la carpeta
actual. Acepta `OWNER/REPO` y las URL de github.com por `https`, `ssh://` y `git://`, `git@github.com:o/r.git` y
`github.com/o/r`, con o sin `.git` final (`ghc_parse_repo_string`). Deja `GHC_REPO`, `GHC_OWNER`,
`GHC_REPO_NAME` y `GHC_REPO_SOURCE`. Un `--repo` o un `GH_REPO` que no sea `OWNER/REPO` es un error de uso, no
se cae al `origin`; si nada da un repositorio, también es un error de uso (código 2).

### Llamar a la API

GitHub corta en su lado las peticiones que pasan de 10 s.

Toda llamada a GitHub pasa por `ghc_call` (que guarda el resultado en `GHC_OUT`, `GHC_RC`, `GHC_ERR` y
`GHC_HTTP`) o por `ghc_api` (que además imprime la salida, o el error). `ghc_call` lanza `gh api` en el shell
actual, con el stdin pasado (vale `--input -`), y traduce el fallo a un código con este orden de reglas, que es
el que hay que mantener:

1. El texto del error menciona un límite de uso (`rate limit`): **6** ([ADR-07](ADR.md)). Es lo primero porque
   un límite llega como un 403 y no es un problema de permisos.
2. El texto menciona un `scope` o el error GraphQL es de tipo `INSUFFICIENT_SCOPES`: **4**. Va antes del 404
   porque GitHub contesta con un 404 cuando al token le falta un scope.
3. HTTP 401, **todo HTTP 403** (que no sea un límite), `Bad credentials`, o el aviso de `gh` de que no tiene
   credenciales: **4**.
4. HTTP 404, `Could not resolve to ...` o un error GraphQL de tipo `NOT_FOUND`: **3**.
5. Lo demás: **1**. Entra también un error GraphQL de tipo `FORBIDDEN` que llega sin estado HTTP.

Los errores de GraphQL llegan con **HTTP 200** y un campo `errors`, y `gh` sale con 0. Para las llamadas a
`graphql`, si la salida contiene un `"errors": [` se trata como un fallo aunque `gh` haya salido bien. Ojo con
`--jq` en una llamada a GraphQL: si el filtro descarta el cuerpo, `ghc_call` no ve los errores. Los filtros de
las órdenes devuelven el cuerpo entero cuando hay `errors` (`if .errors then tojson else ... end`); en
`github-kanban.sh` lo hacen `kb_gql` y `kb_gql_try`.

El mensaje es el stderr de `gh` sin los `gh: ` de delante o, si no hay, el primer `message` del cuerpo, con el
token ya tachado. Para clasificar se lee el texto de `gh`, así que depende de cómo escribe `gh` sus errores
([ADR-01](ADR.md)). Ese texto puede llevar datos de quien llama (un login `microscope` en el mensaje casa con la
regla 2): una orden que decide algo por un error concreto mira `GHC_HTTP` y el texto, no solo `GHC_RC`
(`cmd_permission`).

**El estado HTTP** (`GHC_HTTP`) sale del `(HTTP nnn)` del stderr, de un `gh: HTTP nnn` sin paréntesis (un cuerpo
que no es JSON, como el de un 502) o del `"status"` del cuerpo. Si se sabe, el mensaje acaba en `(HTTP nnn)`,
aunque `gh` lo ponga en medio. Un error de GraphQL con HTTP 200 no lo lleva.

**El corte por exceso de peticiones** hace que `ghc_call` escriba él mismo una línea en stderr, también si quien
llama no va a enseñar el error (`ghc_rate_limit_notice`): `rate limit; reset=<epoch>`, con el reset de
`.resources.graphql` si la llamada es a `graphql` y de `.resources.core` si no (también para `search/issues`,
que en GitHub tiene su propia cuota), o `rate limit; retry-after=60` si el mensaje dice `secondary rate limit`
o `gh api rate_limit` no da un número.

### Ayudas

- `ghc_urlencode`: escapa byte a byte un trozo de ruta REST (`good first issue` es `good%20first%20issue`,
  `a/b` es `a%2Fb`, los bytes UTF-8 son `%XX`). Solo dejan de escaparse `A-Z a-z 0-9 . _ ~ -`.
- `ghc_json_str`: un texto como cadena JSON entre comillas, para montar el cuerpo de una petición sin `jq`.
- `ghc_read_body_file`: lee un fichero (`-` es stdin) tal cual, con los saltos de línea del final, y deja el
  texto en `GHC_BODY`. Un fichero que no se puede leer es un error de uso.
- `ghc_opt_value`: para los lectores de opciones de cada subcomando (`--title valor` o `--title=valor`); un
  valor que falta es un error de uso.

## Ejemplos

Crear un issue y llevarlo por un kanban. `create` escribe solo el número, así que se puede guardar:

```bash
export GH_TOKEN=ghp_xxx                    # o --token ghp_xxx en cada llamada
n=$(github-issue.sh create --repo me/app --title "Login falla" --label bug --body-file nota.md)
github-kanban.sh create --repo me/app --title app --column Backlog --column Doing --column Done
github-kanban.sh move "$n" --repo me/app --project app --column Doing
github-issue.sh comment "$n" --repo me/app --body "Arreglado en abc123"
github-issue.sh close "$n" --repo me/app
github-kanban.sh view --repo me/app --project app --json
```

Un script que arranca lanza `ensure`, y no `create`, porque vale tanto si el kanban existe como si no:

```bash
p=$(github-kanban.sh ensure --repo me/app --title app \
    --column Backlog --column Doing:YELLOW --column Done:GREEN)
github-kanban.sh move "$n" --repo me/app --project "$p" --column Doing
```

Sin `--repo`, en un clon con `origin` en github.com:

```bash
github-issue.sh list --state all --label bug --json
github-issue.sh edit 12 --add-label "needs review" --remove-label wip
github-issue.sh status 12 "In progress"
github-kanban.sh columns --project app
github-kanban.sh items --project app --column Doing --state open --json
github-kanban.sh columns set Backlog Doing Review Done --project app
github-kanban.sh column rename Doing "In work" --project app
```

## Cómo se prueba

Con un `gh` falso y sin red; ver [pruebas.md](pruebas.md), que cuenta también `tests/e2e.sh`, la prueba contra
GitHub de verdad que se lanza a mano.
