---
description: Tarjetas del kanban (add, move, remove, items y view con tarjetas), prueba e2e manual, README de github/ y línea en AGENTS.md.
---

# Fase 3 · Tarjetas y documentación

Al acabar, el kanban mueve issues de columna, `view` enseña el tablero entero
y `github/` tiene su README y su prueba contra GitHub de verdad (que se lanza
a mano).

Lee antes [tareas.md](tareas.md) y la [especificación](especificacion.md). Las
dudas menores se deciden sin parar y se anotan.

- [✅] **Tarjetas en `github-kanban.sh`**: `add NUMBER [--column C]`, `move
  NUMBER --column C` (si no está en el tablero, lo añade antes; si ya está en
  esa columna, no es error), `remove NUMBER` (si no está, no es error) e
  `items` (`--column`, `--state open|closed|all`, por defecto `all`). Solo
  cuentan los items que son issues del repositorio (`content.repository`);
  los items se leen paginando. Salida en texto y JSON de la especificación.
  `view` pasa a enseñar las tarjetas de cada columna y las que no tienen
  columna en `(none)` / `name: null`. Issue que no existe → 3.

- [✅] **Tests de tarjetas** en `test_kanban.py`: `add` con y sin columna,
  `move` de un issue que no está (llama a `addProjectV2ItemById` y luego a
  `updateProjectV2ItemFieldValue`), `move` a una columna que no existe (3),
  `remove`, `items` con filtros y con dos páginas de items, items de otro
  repositorio que no salen, y `view --json` con tarjetas y sin columna.

- [✅] **`github/tests/e2e.sh`**: prueba de punta a punta contra GitHub de
  verdad, **que no se lanza al aplicar el plan**. Necesita
  `GITHUB_E2E_REPO=owner/repo` (un repositorio de pruebas) y `GH_TOKEN` (o
  `--token`); sin ellos sale con un mensaje y código 0. Recorre: crear una
  etiqueta y un issue, editar, comentar, crear un proyecto con tres
  columnas, `move` del issue, `column rename` y comprobar que la tarjeta
  sigue en ella, `columns set` y comprobar lo mismo, cerrar el issue, y al
  final borra el proyecto, cierra el issue como `not_planned` y borra la
  etiqueta (también si falla a medias, con `trap`). Basta con que pase
  `bash -n`.

- [✅] **`github/README.md`**, en español: qué son las dos órdenes (genéricas,
  para cualquier uso), requisitos, el token (las cuatro fuentes, scopes: PAT
  clásico con `repo` y `project`; los fine-grained no sirven para proyectos
  de usuario; mejor la variable que `--token` por `ps`), cómo se elige el
  repositorio, tabla de subcomandos de cada orden, salida JSON y códigos de
  salida, ejemplos, cómo se lanzan los tests y `e2e.sh`. Enlaza a la
  ayuda de las órdenes en vez de repetir cada opción si es largo.

- [✅] **`AGENTS.md` del kit**: en el bloque «Estructura», una línea
  `github/  → órdenes github-issue.sh y github-kanban.sh (ver github/README.md)`
  junto a las de `software-factory/` y `human-markdown/`. Nada más en ese
  fichero.

- [✅] **Comprobar todo**: `python3 -m unittest discover -s github/tests` pasa
  entero; `bash -n` (y `shellcheck`, si está) sin errores en
  `github/bin/*.sh github/lib/*.sh github/tests/e2e.sh`; `github-issue.sh
  --help` y `github-kanban.sh --help` coinciden con el README; y sin token
  ni sesión (`env -u GH_TOKEN -u GITHUB_TOKEN GH_CONFIG_DIR=$(mktemp -d)
  github/bin/github-issue.sh label list --repo o/r`) sale con código 4 y el
  mensaje de las tres formas de dar el token.
