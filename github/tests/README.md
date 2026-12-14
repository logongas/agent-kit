# Tests de github

`python3 -m unittest discover -s github/tests` (desde la raíz del kit). Solo `unittest`, sin red: ningún
test llama a GitHub. Hace falta `jq` (el `gh` falso lo usa para aplicar de verdad los filtros `--jq` de los
scripts); si no está, los tests que usan el falso se saltan (`skipTest`).

Los tests lanzan los scripts de `github/` como subproceso, con el `gh` falso delante en el `PATH`.

## Qué hay

- `test_common.py`: `lib/common.sh` (token, repositorio, requisitos, errores, opciones y ayudantes), a
  través de `fakes/common-driver.sh`, que carga la biblioteca y hace una cosa por ejecución.
- `test_issue.py`: `github-issue.sh`.
- `test_kanban.py`: `github-kanban.sh` (proyectos, columnas y tarjetas). Describe una cuenta de GitHub
  pequeña con dos clases base, y los tests comprueban las llamadas que el script manda a `gh`, la salida
  en texto y en JSON, los códigos de salida y que el token llega a `gh` como `GH_TOKEN` y no se imprime:
  - `KanbanBase`: el dueño `o`, el repositorio `o/r`, los proyectos (`projects`; `project` es en el que se
    trabaja, el #5 `Board`), el campo de columnas (`field_name`, `options`), las tarjetas (`items`, el id de
    la opción de cada una) y los repositorios enlazados (`linked`). Un test cambia esos atributos antes de
    la primera orden (`sh()`), que es cuando se instalan las reglas del `gh` falso. `will_write(...)` dice
    qué contesta GitHub a `updateProjectV2Field`; `sequence()`, `sent()` y `mutations()` leen lo que mandó
    el script.
  - `CardsBase` (sobre `KanbanBase`, para `add`, `move`, `remove`, `items` y `view` con tarjetas): los
    items del proyecto con su contenido (issues del tablero, de otro repositorio, un pull request, un
    borrador...), en páginas de `page_size`, y los issues del repositorio (`issues`).
- `test_fakegh.py`: el propio `gh` falso.
- `e2e.sh`: no es un test de `unittest` y `discover` no lo lanza. Es la prueba de punta a punta contra el
  GitHub de verdad, que se lanza a mano (ver abajo).

## e2e.sh

Los tests de arriba no hablan nunca con GitHub, así que `e2e.sh` es la comprobación de que las órdenes
funcionan con la API de verdad. Necesita un repositorio de pruebas (`GITHUB_E2E_REPO=owner/repo`) y un
token clásico con los scopes `repo` y `project` (`GH_TOKEN` o `--token`):

```bash
GITHUB_E2E_REPO=me/test GH_TOKEN=ghp_xxx github/tests/e2e.sh
```

Sin el repositorio o sin el token, explica cómo se lanza y sale con 0. Con ellos, comprueba:

- **`github-issue.sh`**: `whoami` (con los scopes `repo` y `project`); `permission` de la cuenta del token
  (`admin` o `write`) y de una que no existe (`none`); `label create`, `label create --force` cambiando el color
  y `label list`; `create`, `view`, `list --state open --limit 0`, `edit` (título, cuerpo, `--add-label` y
  `--remove-label`); `comment` con `--body` y con `--body-file -`; `view --comments` (con `node_id` y `url`);
  `comment-editors` de un comentario editado y de uno sin editar; `status` a un estado que existe y a uno que no
  (3; si el repositorio no tiene issue status, que leer y escribir den 3); `close --reason completed`;
  `status --skip-closed` sobre el issue cerrado; `view` de un issue que no existe (3) y un token falso (4).
- **`github-kanban.sh`**: `create` con tres columnas, `move`, `column rename` y `columns set` (la tarjeta sigue
  en su columna); `ensure` sobre ese proyecto; `ensure` sobre un título que no existe (lo crea, lo enlaza, pone
  las columnas con su color y crea la vista) y repetido (no escribe nada); `move` de una tarjeta que ya está en
  la columna (no escribe) y a una columna que no existe (3); `items --state all` con `issue_status` e
  `items --state closed`.

Para comprobar que algo no escribe, pone delante del `gh` de verdad otro que apunta las llamadas que escriben.
GitHub tarda unos segundos en enseñar lo recién escrito, así que las lecturas que siguen a una escritura se
repiten hasta que cuadran (hasta unos 30 s).

Solo toca lo que crea: dos etiquetas, un issue con dos comentarios y dos proyectos, todos con `[e2e]` en el
nombre. Al final (también si un paso falla, con `trap`) borra los proyectos, cierra el issue como `not_planned`
(GitHub no borra issues) y borra las etiquetas.

## El gh falso

`tests/fakes/gh` es un script Python (sin dependencias) que hace de `gh`, y `tests/fakegh.py` lo prepara.
Nunca habla con GitHub. Su carpeta de estado es `$FAKE_GH_DIR` (una temporal por test) y tiene:

- `responses.json`: las reglas. Gana la primera que casa con la llamada; si ninguna casa, sale con 1 y
  `fake gh: no rule matches: gh <la llamada>`.
- `calls.jsonl`: una línea JSON por llamada (el registro).
- `config.json`: lo que responden `gh --version` (por defecto `2.45.0`) y `gh auth token` (la sesión;
  si `GH_TOKEN` está en el entorno de la llamada, imprime ese, como el `gh` de verdad).
- `state.json`: cuántas veces ha respondido cada regla (para `times` y `responses`).

```python
import fakegh

class MiTest(unittest.TestCase):
    def setUp(self):
        self.gh = fakegh.FakeGh(self)     # PATH con tests/fakes delante, FAKE_GH_DIR, sin GH_TOKEN ni GH_REPO;
                                          # se limpia solo y salta el test si no hay jq

    def test_ver(self):
        self.gh.respond({"method": "GET", "endpoint": "repos/o/r/issues/7"},
                        stdout={"number": 7, "title": "Hola"})
        r = self.gh.run([fakegh.script("github-issue.sh"), "view", "7", "--repo", "o/r", "--token", "tok",
                         "--json"])
        self.assertEqual(r.code, 0)
        self.assertEqual(r.json()["title"], "Hola")
        call = self.gh.calls({"endpoint": "repos/o/r/issues/7"})[0]
        self.assertEqual(call.token, "tok")
```

### API de `fakegh.py`

- `FakeGh(test=None, version="2.45.0", session_token=None)`: `test` es el `TestCase` (limpieza con
  `addCleanup`, y `skipTest` sin `jq`). Sin `test`: `with FakeGh() as gh:` o `start()` / `stop()`
  (sin `jq` lanza `unittest.SkipTest`). Atributos: `dir` (la carpeta de estado), `rules`, `default_cwd`.
- `respond(match=None, stdout="", stderr="", exit=0, *, pages=None, responses=None, times=None, after=None,
  headers=None)`: añade una regla al final y devuelve su índice.
- `respond_http_error(match, status, message, **kwargs)`: falla como gh con un error HTTP (cuerpo
  `{"message","status"}` en stdout, `gh: <message> (HTTP <status>)` en stderr, salida 1).
- `respond_graphql_errors(match, message, type="NOT_FOUND", exit=0, **kwargs)`: error de GraphQL. Con
  `exit=0` llega como un HTTP 200 con `errors` (gh sale bien); con `exit=1`, gh falla y escribe `gh: <message>`.
- `set_version(version)`: lo que dice `gh --version` (`"2.39.0"` para el caso de gh antiguo; `None`: falla).
- `set_session_token(token)`: lo que imprime `gh auth token` (`None`: no hay sesión, falla con 1).
- `run(argv, input=None, env=None, cwd=None, timeout=60) -> Result`: lanza `argv` (lista; con un texto,
  `bash -c`). `env`: variables añadidas (valor `None` la quita). `cwd` por defecto es una carpeta vacía que
  no es un repositorio git (`default_cwd`), para que no se deduzca el `origin` del kit.
- `Result`: `code`, `stdout`, `stderr` (también `out` y `err`) y `json()` (parsea stdout).
- `calls(match=None, kind=None) -> [Call]`: el registro, de la más antigua a la más nueva. `match` filtra
  con las mismas claves que las reglas; `kind` es `"api"`, `"version"`, `"auth_token"` u `"other"`.
  `api_calls(match=None)`, `last_call(match=None)` (o `None`), `clear_calls()`, `clear_rules()`.
- `Call`: un `dict` cuyas claves también son atributos (`call.endpoint`).
- `script(name)`: ruta de un script de `github/`. `require_jq(test=None)`, `HAS_JQ`, `FAKES_DIR`, `BIN_DIR`.

### Reglas

```python
gh.respond({"mutation": "setIssueStatus"}, stdout={"data": {...}})
gh.respond({"method": "GET", "path": "repos/o/r/issues"}, pages=[[{...}], [{...}]])    # --paginate
gh.respond({"endpoint": "repos/o/r/issues/*"}, responses=[{"stdout": {...}}, {"exit": 1, "stderr": "boom"}])
gh.respond_http_error({"method": "DELETE", "args": "labels/x"}, 404, "Not Found")
```

Una regla es `{"match": {...}, "stdout", "stderr", "exit", "pages", "headers", "responses", "after",
"times"}`:

- `stdout`: un texto, o cualquier valor JSON (se escribe serializado en una línea, con salto de línea al
  final). `stderr` y `exit` como dicen. Un `exit` distinto de 0 devuelve el `stdout` tal cual, sin filtrar.
- `pages`: con `--paginate`, una página por elemento (gh las escribe una detrás de otra; con `--jq`, el
  filtro se aplica a cada página; con `--slurp`, a un array con todas). Sin `--paginate`, solo la primera.
- `headers`: `{nombre: valor}`, las cabeceras de la respuesta. Solo se escriben en las llamadas con `-i`
  (`--include`), que, como en gh, empiezan el stdout con la línea de estado, las cabeceras (los nombres tal
  cual se dan, líneas acabadas en CRLF) y una línea vacía; después va el cuerpo, y `--jq` solo se aplica a
  él. El estado es el `(HTTP nnn)` de `stderr` o, si no hay, 200; un fallo sin estado ni `stdout` (la red)
  no escribe nada.
- `responses`: una secuencia, un elemento (`stdout`, `stderr`, `exit`, `pages`, `headers`) por cada llamada que casa,
  para paginar a mano o modelar un estado que cambia. Al acabarse se repite el último, o la regla deja de
  valer con `after="skip"`. `times=N`: la regla solo contesta a sus N primeras llamadas.
- `--jq EXPR` (o `-q`): se aplica `jq -r EXPR` de verdad al stdout de la regla, como gh. Si el filtro
  falla, sale con 1 y `fake gh: jq failed ...`. `--silent` no escribe nada.

Claves de `match` (todas tienen que cumplirse; sin claves casa con todo):

| Clave | Casa cuando |
|---|---|
| `args` | cada texto (uno o una lista) es un trozo de los argumentos unidos con espacios |
| `method` | el método HTTP efectivo (`-X`; si no, `POST` con `-f`/`-F`/`--input` y con `graphql`, y `GET` en el resto) |
| `endpoint` | glob (`fnmatch`) sobre el endpoint tal cual, sin `/` inicial (con `?query`) |
| `path` | glob sobre el endpoint sin `?query` |
| `query` | cada texto es un trozo de la query GraphQL (o del cuerpo, si no es GraphQL) |
| `mutation` | el nombre (o la lista) está entre los campos raíz de una `mutation` |
| `body` | cada texto es un trozo del cuerpo (el JSON compacto de `--input -`, o los parámetros) |
| `fields` | `{nombre: valor}`: cada `-f`/`-F` tiene ese valor (como texto o ya tipado) |
| `variables` | `{nombre: valor}`: cada variable GraphQL tiene ese valor (tipado: `-F n=4` es `4`) |
| `token` | `GH_TOKEN` vale justo eso (`None`: no estaba) |
| `not` | un `match` que NO tiene que cumplirse |

### El registro (`Call`)

`argv` (sin `gh`), `kind`, `has_token` (si `GH_TOKEN` estaba en el entorno) y `token` (su valor; solo en
este campo, no en `argv`), `method` (el `-X` dado o `None`), `effective_method`, `endpoint`, `path`,
`url_params`, `fields` (lo que se dio con `-f`/`-F`: nombre a texto, o lista si se repite; `labels[]` lleva
los corchetes), `params` (lo que enviaría gh: tipado y anidado, `labels[]=a` da `{"labels": ["a"]}`),
`headers` (las de la petición), `jq`, `paginate`, `slurp`, `silent`, `include` (`-i`), `input`, `stdin` (el texto leído; solo se lee con
`--input -` o `-F x=@-`), `body` (el JSON de stdin o de `--input FILE`, o `None`), y para GraphQL `query`,
`variables` (los `-f`/`-F` menos `query`, o las `variables` del cuerpo), `operation` (`query`/`mutation`),
`root_fields` y `mutation` (el primer campo raíz de una mutación), además de `rule` (índice de la regla que
contestó, `None` si ninguna) y `exit`.

Los tests del propio falso son `test_fakegh.py`.
