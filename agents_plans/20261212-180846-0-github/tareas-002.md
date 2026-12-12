---
description: github-kanban.sh con las órdenes de proyecto (create, list, view sin tarjetas, delete, link, unlink) y de columnas (columns, column add/rename/edit/move/delete, columns set), con sus tests.
---

# Fase 2 · `github-kanban.sh`: proyectos y columnas

Al acabar, `github/bin/github-kanban.sh` crea y gestiona proyectos y sus
columnas, con tests que pasan sin red. Las tarjetas son de la fase 3.

Lee antes [tareas.md](tareas.md) (la tabla «Cómo se hace cada cosa en
GitHub») y la [especificación](especificacion.md). Usa `github/lib/common.sh`
de la fase 1 (si le falta algo, se añade allí). Las dudas menores se deciden
sin parar y se anotan.

- [✅] **Proyecto en `github-kanban.sh`**: opciones `--owner` (por defecto el
  dueño del repositorio), `--project NUMBER|TITLE` (número, o título exacto
  entre los del dueño; ninguno → 3, varios → 2) y `--field` (por defecto
  `Status`). Subcomandos `create` (`--title`, `--column` repetible,
  `--no-link`; crea, enlaza, deja las columnas pedidas sustituyendo a las de
  serie y crea la vista de tablero `Kanban`; sin `--json` escribe el
  número), `list` (`--closed`), `view` (de momento solo el proyecto y sus
  columnas; las tarjetas llegan en la fase 3), `delete` (exige `--yes`),
  `link` y `unlink`. Ayuda general y por subcomando, en inglés. Ejecutable.
  Si el campo `--field` no existe o no es de selección única, código 3.

- [✅] **Columnas en `github-kanban.sh`**: `columns`, `column add`
  (`--color`, `--description`, `--position`), `column rename`, `column edit`,
  `column move`, `column delete` (con tarjetas, solo con `--yes`; para saber
  si tiene, contar los items con esa opción) y `columns set` (con `--yes` si
  borra columnas con tarjetas). Todas leen las opciones actuales, calculan la
  lista nueva y la mandan entera a `updateProjectV2Field`, **cada opción que
  se conserva con su `id`** (así sus tarjetas no se mueven). Nombres sin
  distinguir mayúsculas; columna que no existe → 3 con la lista; colores
  válidos de la especificación (otro → 2), por defecto `GRAY`. Añadir una
  columna que ya existe no es error.

- [✅] **`test_kanban.py`** (proyectos y columnas) con el gh falso:
  `--project` por número, por título, sin coincidencias (3) y con varias (2);
  `create` con y sin `--column` y con `--no-link` (qué mutaciones se llaman y
  en qué orden); `delete` sin `--yes` (2); cada operación de columnas,
  comprobando en la variable `singleSelectOptions` mandada que las que se
  conservan llevan su `id`, el orden y los colores; `column delete` con
  tarjetas sin `--yes`; `columns set` que conserva, crea y borra; campo que
  no existe (3); salida JSON de `list`, `view` y `columns`.

- [✅] **Comprobar la fase**: `python3 -m unittest discover -s github/tests`
  pasa entero (también los de la fase 1); `bash -n` y, si está,
  `shellcheck` sin errores en `github/bin/*.sh github/lib/*.sh`; y
  `github/bin/github-kanban.sh --help` y `github-kanban.sh column add --help`
  enseñan la ayuda.
