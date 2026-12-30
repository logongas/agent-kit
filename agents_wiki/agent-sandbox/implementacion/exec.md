---
description: La orden exec (exec_cmd.py), que ejecuta una orden sin agente en una VM limpia - su línea de órdenes con -- obligatorio, qué comparte con run y qué no, cómo se lanza en la VM (stderr unido a stdout, timeout de dentro y límite del host), cómo se copia su salida, qué hace ante las señales y cómo se clasifica su estado.
---

# La orden `exec`

```
agent-sandbox.sh exec --output DIR [--project DIR] [--timeout S] [--git ro|rw] [--mount DIR]... -- ORDEN [ARG...]
```

Ejecuta una orden, sin agente, en una VM nueva y en la carpeta del proyecto: por ejemplo, para verificar en limpio lo
que ha hecho un agente. Está en `/agent-sandbox/lib/agent_sandbox/exec_cmd.py`; por qué es un módulo aparte, en
[ADR-18](../ADR.md#adr-18--exec-ejecuta-una-orden-en-una-vm-limpia-en-un-módulo-aparte-de-run). Qué deja en
`--output`, en [contrato](../contrato.md#la-carpeta-de-resultados-de-exec).

## La línea de órdenes

- **`--` es obligatorio.** `cli.main` parte los argumentos por el primer `--` antes de dárselos a argparse, porque
  cada versión de argparse trata de una forma un segundo `--`, que es de la orden.
- No hay shell (para tuberías o `&&`, `sh -c '…'`) y la orden no recibe entrada.
- `validate_exec` comprueba `--output`, `--timeout`, `--project`, `--git` y `--mount` como en `run`, y que haya
  orden. Como en `run`, un error de uso (2) sale antes que `busy` (6).

## Qué comparte con `run`

| Comparte | Cómo |
|---|---|
| La VM ([vm](vm.md)) | Las mismas comprobaciones previas, red, plantilla y borrado, y los montajes de `run --no-user-config`: nada de la persona. Con `--git rw`, también su identidad de git. La VM se crea con el agente `claude` de sbx, pero no se lanza ningún agente |
| El registro ([registro](registro.md)) | `registry.claim` y `busy`: un `run` y un `exec` no van a la vez en el mismo proyecto. Su entrada tiene `agent: "exec"` |
| `status.json` | El mismo, así que `status`, `stop` y `list` valen igual ([gestion](gestion.md)) |
| Las señales | La clase `execution.SignalGuard`: manejadores, ventanas interrumpibles y borrado garantizado de la VM |

No hay gasto ni preguntas. Lo que la orden cambie en el proyecto se queda.

## Cómo se lanza la orden

Con `sbx exec -w <proyecto>`:

```
env -u GH_TOKEN sh -c 'exec "$@" 2>&1' sh [timeout <s>] ORDEN [ARG...]
```

- **stderr se une a stdout dentro de la VM**, porque `sbx exec` los entrega por separado y se pierde su orden
  ([comportamiento](../comportamiento.md#sbx-exec-entrega-stdout-y-stderr-por-separado)).
- `<s>` es lo que queda de `--timeout`, que cuenta desde que empieza la ejecución, también el tiempo de crear la VM.
  En el host se vigila `--timeout` + 60 s (`HOST_MARGIN_S`) y, si se pasa, se mata el `sbx exec`.
- La salida se copia byte a byte a `<output>/exec.log` y a stdout; lo que dice agent-sandbox (la VM, los avisos y el
  resumen) va por stderr. Si la terminal se cierra, sigue escribiendo en `exec.log`.
- El bucle mira las paradas y el límite cada 0,2 s. Cuando la orden acaba se lee lo que quede como mucho 2 s, sin
  esperar a quien aún tenga la tubería abierta.
- Matar es `SIGTERM` al grupo de `sbx exec` y, a los 5 s, `SIGKILL`; lo de dentro muere al borrar la VM.

## Las señales

| Fase | Qué hace SIGINT, SIGTERM o SIGHUP (se cierra la ventana) |
|---|---|
| Creando la VM | Corta la creación (o queda pendiente hasta salir de ella): la orden no se lanza y acaba en `stopped` |
| Con la orden en marcha | La primera mata el `sbx exec` y borra la VM (`stopped`, 4); la segunda la borra sin quitar antes sus reglas |
| Borrando la VM | Corta el borrado normal y hace el rápido; no cambia el estado de la orden |
| Acabando | Solo avisa |

SIGHUP es como en `run` ([cerrar la ventana](execution.md#ctrlc-y-las-señales)): nunca cuenta como la segunda señal, con
`nohup` se ignora y los avisos no fallan aunque la terminal ya no esté.

## El estado

`result.classify_exec` mira, por este orden, una excepción, una parada pedida, el límite del host y el código de
`sbx exec` (la tabla, en [contrato](../contrato.md#la-carpeta-de-resultados-de-exec)). El 124 solo es un `timeout`
si se dio `--timeout`: sin él, es un código de la orden. `result.json` es lo último que se escribe antes del
`status.json` final; si no se puede escribir en la carpeta de resultados, sale con 5.
