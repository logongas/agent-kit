---
description: common.sh (token, repositorio, errores, gh), el gh falso de los tests y github-issue.sh completo con sus tests.
---

# Fase 1 · Base y `github-issue.sh`

Al acabar, `github/bin/github-issue.sh` hace todo lo que dice la
especificación y tiene tests que pasan sin red.

Lee antes [tareas.md](tareas.md) (sobre todo «Contexto») y la
[especificación](especificacion.md). Las dudas menores se deciden sin parar y
se anotan en el resumen.

- [✅] **`github/lib/common.sh`**, la parte compartida por las dos órdenes:
  - Comprobar requisitos: `gh` en el `PATH` y versión 2.40 o posterior
    (`gh --version`); si no, código 5.
  - Separar las opciones globales (`--token`, `--repo`, `--json`, `-h`/`--help`)
    de los argumentos, en cualquier posición; admitir `--opt valor` y
    `--opt=valor`.
  - Resolver el token como dice la especificación (`--token` > `GH_TOKEN` >
    `GITHUB_TOKEN` > sesión de `gh`) y exportar `GH_TOKEN` cuando haga falta.
    Sin nada, código 4 con un mensaje que diga las tres formas. El token
    nunca sale en la salida ni en los errores.
  - Resolver el repositorio (`--repo` > `GH_REPO` > `origin` de la carpeta
    actual, con URLs `https://github.com/o/r(.git)`, `ssh://git@github.com/o/r`
    y `git@github.com:o/r.git`); sin él, código 2.
  - Una función para llamar a `gh api` que pase los errores a los códigos de
    la especificación (ver «Errores de `gh api`» en `tareas.md`), incluidos
    los errores GraphQL que llegan con HTTP 200, y escriba
    `<orden>: error: <mensaje>` en stderr.
  - Ayudas para escapar un nombre en una ruta REST (etiquetas con espacios o
    no ASCII) y para leer `--body-file` (con `-` = stdin).
  - Hecho cuando `bash -n` pasa y lo prueban los tests de la tarea siguiente.

- [✅] **gh falso para los tests** (`github/tests/fakes/gh`, `github/tests/fakegh.py`):
  - `fakes/gh` es un script python ejecutable. Apunta cada llamada (sus
    argumentos y si tenía `GH_TOKEN` en el entorno, pero no su valor; el valor
    solo en un campo aparte para poder comprobar que llega) en
    `$FAKE_GH_DIR/calls.jsonl`.
  - Responde según `$FAKE_GH_DIR/responses.json`: una lista de reglas, cada
    una con lo que tiene que contener la llamada (trozos de los argumentos,
    por ejemplo el método, la ruta o el nombre de la mutación GraphQL) y lo
    que devuelve (`stdout`, `stderr`, `exit`). Gana la primera que casa; si
    ninguna casa, sale con 1 y un mensaje que diga la llamada.
  - `gh --version` y `gh auth token` se responden con valores configurables.
  - Si la llamada lleva `--jq EXPR`, aplica `jq -r EXPR` de verdad al `stdout`
    de la regla, para probar los filtros de los scripts.
  - `fakegh.py` da una clase o funciones para los tests: carpeta temporal,
    reglas, `PATH` con `tests/fakes` delante, lanzar una orden y leer
    `calls.jsonl`. Si no hay `jq`, los tests se saltan (`skipTest`).
  - `github/tests/README.md` cuenta cómo se lanzan y cómo es el gh falso.

- [✅] **`test_common.py`**: token (las cuatro fuentes y su orden, sin token →
  4, el token no aparece en stdout ni stderr), repositorio (las tres fuentes,
  las tres formas de URL, sin repositorio → 2), `gh` que falta o antiguo → 5,
  errores 401/403 de scopes/404/NOT_FOUND con HTTP 200/otros → 4/4/3/3/1,
  opción desconocida → 2. Se prueban a través de `github-issue.sh` (por
  ejemplo con `label list`) o de un script de prueba que cargue `common.sh`.

- [✅] **`github/bin/github-issue.sh`**: ayuda general y de cada subcomando, y
  los subcomandos `create`, `view` (`--comments`), `list`, `edit`,
  `comment`, `close`, `reopen`, `status`, `label list`, `label create`
  (`--force`) y `label delete`, con las opciones, la salida en texto y en
  JSON y la idempotencia que dice la especificación. `create` crea antes las
  etiquetas que no existan y, sin `--json`, solo escribe el número.
  Ejecutable (`chmod +x`).

- [✅] **`test_issue.py`**: cada subcomando con el gh falso, comprobando la
  llamada a la API que se hace (método, ruta, campos) y la salida en texto y
  en JSON (campos de la especificación). Al menos: `create` con etiquetas que
  existen y que no, `--body-file -`, `list` sin pull requests y con
  `--limit`, `edit` quitando una etiqueta que no está (no es error), `close
  --reason not_planned --comment`, `status` sin y con estado (y uno que no
  existe → 3), `label create --force` sobre una que existe, issue que no
  existe → 3.

- [✅] **Comprobar la fase**: desde la raíz del kit,
  `python3 -m unittest discover -s github/tests` pasa entero;
  `bash -n github/bin/*.sh github/lib/*.sh` no da errores; si está
  `shellcheck`, `shellcheck github/bin/*.sh github/lib/*.sh` sin errores; y
  `github/bin/github-issue.sh --help` y `github-issue.sh create --help`
  enseñan la ayuda en inglés.
