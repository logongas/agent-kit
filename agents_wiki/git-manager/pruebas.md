---
description: Cómo se prueba git-manager - con python3 -m unittest discover -s git-manager/tests, con git de verdad y sin red (gitrepo.py, driver.sh), cómo se provocan los fallos, las carreras y los cortes (un git falso delante en el PATH, hooks, --verificar, un servidor HTTP para el token), qué cubren los tests del instalador, la prueba contra GitHub de verdad con tests/e2e.sh (cómo se lanza, qué aísla, qué toca y qué está comprobado con ella) y qué no está cubierto.
---

# Pruebas de git-manager

Desde la raíz del kit:

```bash
python3 -m unittest discover -s git-manager/tests
```

Van en la receta `just test-offline-slow`, sin `tests/e2e.sh`, que se lanza a mano.

Solo `unittest`, sin dependencias ni red.

## La base

- `tests/gitrepo.py` (`RepoTest`) crea en una carpeta temporal un `origin` desnudo y un clon con la rama
  `develop`, y lanza la orden como subproceso con el git de verdad. El entorno no depende de la persona: `HOME` y
  configuración global propias, sin la de sistema, sin variables `GIT_*`, `GMC_*` ni de proxy, y con
  `GIT_CEILING_DIRECTORIES` para no encontrar un repositorio de más arriba.
- `tests/driver.sh` carga `lib/common.sh` y ejecuta una sola función por ejecución, para lo que no se ve desde un
  subcomando (búsqueda del worktree, bloques de conflicto, tachado, clasificación de errores, entorno de los
  hijos).
- Hay un fichero por subcomando (`test_start.py`, `test_status.py`...), `test_clone.py` para `git-clone.sh`, `test_skeleton.py` para lo común y
  `test_token.py`.

## Cómo se provoca lo difícil

- **Un `git` falso delante en el `PATH`**, que llama al de verdad: falla en un subcomando (un `merge-tree` o un
  `grep` rotos no pueden dar una lista vacía), da una versión antigua, apunta sus argumentos (el token no va en
  ellos) o hace algo entre dos pasos (un push ajeno mientras `remove` quita el worktree).
- **Cortes de `close`** (`RepeatTest`): el git falso hace `kill -KILL 0` justo después de la orden cuyos
  argumentos contienen `CUT_AFTER`, y se comprueba que repetir `close` acaba con un solo commit publicado. La
  orden se lanza con `start_new_session` para que la señal no llegue a los tests. Las señales que sí se atrapan se
  prueban mandándolas desde `--verificar`.
- **Carreras y rechazos del servidor**: hooks en el `origin` desnudo (`update`, `pre-receive` moviendo la rama
  para dar `cannot lock ref`) y la orden de `--verificar`, que sirve de punto de entrada en mitad de un `close`
  (subir a la base, commitear en la rama, dejar un fichero).
- **El token**: `test_token.py` levanta un servidor HTTP local que contesta 403 devolviendo las credenciales que
  ha recibido, como haría uno hostil, para comprobar qué cabecera llega y que ningún mensaje la enseña.
- `test_close.py` pone su propio `TMPDIR` para comprobar que no queda ningún worktree temporal.

## El instalador

Que se enlace no se prueba aquí, sino en `/bin/tests/test_agent_kit_install.py`: `GitManagerTest` (los enlaces con
`--update`, y un fichero real en su sitio se respeta) y, en `WindowsTest`, que no hay `.cmd`.

## Contra GitHub de verdad: `e2e.sh`

[`/git-manager/tests/e2e.sh`](/git-manager/tests/e2e.sh) es un script de bash, no un test de `unittest`:
`discover` no lo lanza. Se lanza a mano, con un repositorio de pruebas en el que se pueda subir y un token que pueda
escribir en él. Sin las dos variables escribe el uso y sale con 0:

```bash
GIT_MANAGER_E2E_REPO=me/test GIT_MANAGER_TOKEN=ghp_xxx git-manager/tests/e2e.sh
```

- **No toca nada que no cree**: todo va con `--base` sobre una rama temporal `e2e-gm-<marca>`, que sale de la rama por
  defecto, y con las ramas `issue_999999_e2e_<marca>` e `issue_999998_e2e_<marca>`, que borra en `origin` al salir (también si falla). Un segundo clon hace de
  «otra persona».
- **Aísla las credenciales**: git va con otro `HOME`, sin configuración de la persona ni credential helpers, y
  antes de crear nada comprueba que sin el token `push --dry-run` falla. Un `git` delante del de verdad apunta las
  llamadas que llevan la cabecera y que el token no va en sus argumentos; al final se busca en los ficheros de la
  carpeta temporal.
- **La verificación de `close`** va en `agent-sandbox.sh exec` si `agent-sandbox.sh setup --check` sale con 0 (se
  pregunta antes de cambiar `HOME`); si no, avisa y la hace sin sandbox.

Comprobado con ella contra GitHub real, con `origin` por HTTPS:

- El token llega por `GIT_CONFIG_*` (con `x-access-token`) a `fetch`, `ls-remote` y `push`, y no aparece en los
  argumentos, la salida ni ningún fichero. Con un token que no vale, `start` sale con 4 sin crear la rama ni el
  worktree.
- `start`, `push`, `pull`, `update` con conflicto (10) y con `--continue` y `--abort`, `close` con `--fichero` y con
  `--verificar` en `agent-sandbox.sh exec`, `close` con la verificación fallida (13, sin subir nada a la base) y
  `remove`.

El repositorio de pruebas es público, así que **leer un repositorio privado** con el token no está comprobado.

## Qué no cubre

Windows con Git Bash, un git 2.38, un `origin` por SSH de verdad y el token contra GitLab (ver
[arquitectura.md](arquitectura.md#sin-comprobar)).
