---
description: Registro de ejecuciones de la máquina con flock, busy para carpetas iguales o anidadas, status, stop y list desde otra terminal, ejecuciones huérfanas y restos de sandboxes.
---

# Fase 4 · Gestión de ejecuciones

Al acabar, cada `run` se apunta en el registro de la máquina, otro `run` en
la misma carpeta (o en una anidada) falla con `busy` (6), y desde otra
terminal se puede ver una ejecución (`status`), pararla (`stop`) y ver todas
(`list`). Si el vigilante muere, la ejecución se detecta como huérfana y se
limpia.

Lee antes la sección «Órdenes» de la [especificación](especificacion.md)
(sin `-d` ni `status -f`, ver «Discrepancias» en [tareas.md](tareas.md)) y el
registro y `status.json` del [contrato](tareas/contrato.md). Las dudas
menores se deciden sin parar y se anotan.

- [✅] **Registro y `busy`** (`registry.py`).
  - Al empezar `run`, después de validar las opciones y antes de tocar
    `--output`, se coge el `flock` de `registry.lock` y se recorren las
    entradas:
    - las huérfanas se limpian (tarea siguiente);
    - si alguna tiene un proyecto igual a este, que lo contiene o que está
      dentro (rutas reales), se suelta el cerrojo y se sale con 6 diciendo
      qué ejecución lo ocupa;
    - si no, se apunta la nueva y se suelta.
  - Al acabar, en cualquier estado, se quita la entrada.
  - Tests unitarios:
    - misma carpeta, padre e hija ocupadas → `busy`;
    - dos worktrees hermanos → se dejan;
    - dos `run` a la vez en la misma carpeta: solo uno gana (procesos de
      verdad con un sbx falso lento).

- [✅] **Ejecuciones huérfanas.**
  - Una entrada es huérfana si su vigilante no vive (pid y `pid_start` del
    contrato). Al detectarla (en `busy`, `status` y `list`):
    - `sbx rm --force` de su sandbox, si existe;
    - si su `--output` no tiene `result.json`, se escribe uno con
      `infra_error`, `error` diciendo que el vigilante murió sin acabar, y lo
      que se sepa de `status.json` y `request.json`;
    - `status.json` con el estado final;
    - se quita la entrada.
  - Tests unitarios con un pid muerto y con un pid reutilizado (otro
    `pid_start`).

- [✅] **`status <dir>`.**
  - Si `<dir>` no tiene `status.json`, código 2.
  - Si la ejecución está en el registro y es huérfana, se limpia primero.
  - Enseña el estado, el agente, el proyecto, desde cuándo y, si espera, la
    pregunta pendiente (como la enseña `answer`).
  - Si ha acabado, el resumen de `result.json` (estado, coste, tiempo,
    modelo, ficheros cambiados).
  - Código: 0 en marcha o esperando; el `exit_code` de la ejecución si ha
    acabado.
  - Tests unitarios.

- [✅] **`stop <dir>`.**
  - Si `<dir>` no es una ejecución, código 2. Si ya ha acabado, lo dice y
    sale con 0.
  - Si está en marcha, manda SIGTERM al vigilante del registro (que hace lo
    mismo que con Ctrl+C: recoge, `stopped`, borra la VM) y espera a que
    aparezca `result.json` (hasta 2 minutos).
  - Si el vigilante no responde o es huérfano, borra la VM y limpia como una
    huérfana, pero con `stopped`.
  - Sale con 0.
  - Tests unitarios.

- [✅] **`list`.**
  - Limpia las huérfanas y enseña una tabla con cada ejecución en marcha:
    carpeta de resultados, proyecto, agente, estado (resaltado si espera
    respuesta) y cuándo empezó. Si no hay ninguna, lo dice.
  - Después, si `sbx ls --json` tiene sandboxes `agent-sandbox-*` que no
    están en el registro, avisa de que son restos y de que `setup` los borra.
  - Sale con 0.
  - Tests unitarios.

- [✅] **Tests de integración de la fase** (con `AGENT_SANDBOX_IT=1`):
  - un `run` largo en un proceso hijo; desde la prueba, `list` lo enseña,
    `status` da 0 y `running`, y un segundo `run` en el mismo proyecto da 6;
  - `stop` lo para: `result.json` con `stopped`, el hijo sale con 4 y no
    queda sandbox;
  - otro `run` cuyo vigilante se mata con SIGKILL: `list` lo detecta, borra
    su sandbox, deja `infra_error` y lo quita del registro.

- [✅] **Comprobar que todo funciona.**
  - `python3 -m unittest discover -s agent-sandbox/tests` y
    `AGENT_SANDBOX_IT=1 python3 -m unittest discover -s agent-sandbox/tests/it`
    pasan.
  - A mano, con dos terminales: lanzar un `run` largo en un worktree y otro
    en otro worktree del mismo repositorio (los dos van). Lanzar un tercero en
    el primer worktree (`busy`). Desde la segunda terminal, `list`, `status` y
    `stop` del primero. Cerrar la terminal del segundo a mitad y comprobar que
    `list` lo limpia.
