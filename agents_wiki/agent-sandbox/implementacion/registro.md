---
description: El registro de ejecuciones de la máquina (registry.py) - dónde está (registry.lock con flock exclusivo y no reentrante, runs/<sha1>.json), su entrada, cómo se apunta un run (validate_run, claim, create_run, Execution, release en el finally; los errores de uso antes que busy, SIGTERM como interrupción), busy por proyecto con rutas reales, qué es una ejecución huérfana (vigilante muerto por pid y pid_start), cómo se limpia (VM, result.json infra_error, status.json, fotos) y por qué una limpieza fallida deja la entrada.
---

# El registro de ejecuciones

Cada `run` y cada `exec` se apunta en un registro de la máquina al empezar y se quita al acabar, en cualquier estado. Sirve para
dos cosas: que no haya dos ejecuciones en la misma carpeta de proyecto (`busy`, código 6) y que `status`, `stop` y
`list` ([gestion](gestion.md)) sepan qué hay en marcha aunque la carpeta de resultados esté en cualquier sitio. Si
el vigilante de una ejecución muere sin acabarla (se cierra la terminal, se reinicia la máquina, un SIGKILL), su
entrada queda en el registro y quien la mire después la limpia como **huérfana**. Por qué es así, en
[ADR-09](../ADR.md#adr-09--el-registro-de-ejecuciones-es-un-fichero-por-ejecución-y-la-huérfana-se-detecta-por-su-vigilante).
Lo escribe `/agent-sandbox/lib/agent_sandbox/registry.py`.

## Dónde está

Bajo `${XDG_STATE_HOME:-~/.local/state}/agent-sandbox/` (`snapshot.state_dir()`, la misma carpeta que las fotos de
[`changes.patch`](foto.md)):

| Fichero | Qué es |
|---|---|
| `registry.lock` | El cerrojo: un `fcntl.flock` exclusivo que se tiene mientras se comprueba `busy`, se apunta o se quita una ejecución y se limpian las huérfanas |
| `runs/<sha1>.json` | Una entrada por ejecución. El nombre es el sha1 de la ruta de su carpeta de resultados (`entry_id`), así que una carpeta de resultados solo puede tener una |

El registro es **de esta máquina y de este `XDG_STATE_HOME`**: con otro, o desde otra máquina que comparta la carpeta
de resultados, no se ven las ejecuciones. Por eso las pruebas ponen uno temporal ([pruebas](pruebas.md)).

### La entrada

```json
{
  "schema_version": 1,
  "output": "/home/u/resultados/r1",
  "project": "/home/u/proyecto",
  "agent": "claude",
  "sandbox": "agent-sandbox-proyecto-3fa9c1",
  "watcher": {"pid": 12345, "pid_start": 9876543},
  "started_at": "2026-12-12T14:40:35Z"
}
```

Su formato, campo a campo, está en [contrato](../contrato.md#el-registro-de-la-máquina). Lo que hay que saber de cómo se
trata:

- `sandbox` vale `null` desde que la ejecución se apunta hasta que `Execution` genera el nombre de la VM: lo escribe
  `Claim.set_sandbox` en el constructor, **antes** de `sbx create`. Así una VM que existe ya tiene su nombre en el
  registro, y una entrada con `null` todavía no tiene VM que borrar.
- Se escribe de forma atómica (`write_json_atomic`). Una entrada ilegible (JSON roto, faltan campos) se borra al
  cargar: nadie puede estar escribiéndola y bloquearía las listas para siempre.
- `load_entries()` no limpia huérfanas y se puede llamar sin el cerrojo; quien decida algo con ellas lo hace con él.
  Con `purge=False` tampoco borra las ilegibles, solo las salta: es lo que usa
  [`setup --check`](setup.md#setup---check), que no cambia nada.

## El cerrojo

`registry.lock()` abre su propio descriptor de `registry.lock` y le pide `flock` exclusivo, esperando hasta tenerlo; lo
suelta al salir del `with` (también con una excepción o Ctrl+C) y, si el proceso muere, lo suelta el sistema. **No es
reentrante**: `flock` no deja a dos descriptores tenerlo a la vez, tampoco del mismo proceso, así que un segundo
`lock()` dentro de un `with lock()` se quedaría esperando para siempre. Dentro del cerrojo solo se llama a funciones
que no lo cogen: `load_entries`, `find_entry`, `is_orphan`, `remove_entry_locked`, `reap_orphans`, `finish_entry` y
`cleanup_orphan`. Las que lo cogen por su cuenta (`remove_entry`, `live_entries`, `claim`, `Claim.set_sandbox`) se
llaman fuera.

## Cómo se apunta un `run`

`cli.cmd_run` hace, en este orden:

1. `prepare.validate_run(args)`: valida todo sin crear nada. Un error de uso (código 2) sale **antes** que `busy`
   (6): una orden mal escrita da 2 aunque el proyecto esté ocupado.
2. `registry.claim(ctx)`: bajo el cerrojo, limpia las huérfanas y busca una ejecución que ocupe el sitio. Si la hay,
   suelta el cerrojo y lanza `BusyError`; si no, apunta la entrada (con `sandbox: null`) y suelta. **No toca
   `--output`**: un `run` rechazado por `busy` no deja nada en la carpeta de resultados.
3. `prepare.create_run(ctx)`: crea `--output` con `request.json` y `prompt.md`.
4. `Execution(ctx, claim=claim)`: apunta el nombre de la VM con `set_sandbox`. `execute()` quita la entrada
   (`claim.release()`) en su `finally`, en cualquier estado final y también con Ctrl+C.

`exec` hace lo mismo con `validate_exec`, `claim`, `create_exec` y `ExecRun` ([exec](exec.md)). Su entrada lleva
`agent: "exec"`, y `ExecContext` tiene lo que `claim` lee de un `RunContext`.

`with registry.claim(ctx) as claim:` la quita también si algo falla entre el paso 2 y `execute()`. `release()` es
idempotente y no lanza (un fallo se avisa y, si la entrada queda, la limpiará como huérfana quien venga después).

**SIGTERM.** Mientras `execute()` no ha instalado sus manejadores, `sigterm_as_interrupt()` hace que un SIGTERM
lance `KeyboardInterrupt`, como un Ctrl+C, en vez de matar el proceso de golpe: así se ejecutan los `with` y
`finally` (el cerrojo, la entrada) durante `create_run` y el constructor de `Execution`. Un SIGTERM que llega dentro
de `claim()` o justo antes de entrar en `sigterm_as_interrupt` no está cubierto y mata el proceso: el sistema suelta el
cerrojo y, si la entrada ya se había escrito, queda como huérfana. Un Ctrl+C dentro de `claim()` sí es un
`KeyboardInterrupt` y no deja entrada (si corta justo al escribirla, la quita).

## `busy`

Una ejecución ocupa el sitio de otra si su proyecto es **la misma carpeta, una que contiene a la otra o una dentro de
la otra**, con las rutas reales (`realpath`) y comparadas por componentes (`/a/foo` no contiene `/a/foobar`)
(`projects_overlap`). También está ocupada si la carpeta de resultados es la misma. Lo que no se solapa se deja: dos
worktrees hermanos de un mismo repositorio pueden correr a la vez, cada uno en su VM ([ADR-10](../ADR.md#adr-10--busy-es-por-carpeta-de-proyecto-no-por-repositorio)).

El mensaje, por stderr, con código 6:

```
Ya hay una ejecución en marcha en este proyecto: resultados en «<output>», proyecto «<project>», desde <started_at>.
Espera a que acabe, páralo con «agent-sandbox.sh stop <output>» o usa otra carpeta (un worktree).
```

Con la misma carpeta de resultados, empieza por «Ya hay una ejecución con esa misma carpeta de resultados». Si los
proyectos no son el mismo sino que uno contiene al otro, añade «(se solapa con «<proyecto>»: una carpeta contiene a la
otra)». La entrada que ocupa el sitio viaja en la excepción (`BusyError.entry`).

Una huérfana nunca ocupa el sitio: se limpia antes de comprobar. Una huérfana cuya limpieza ha fallado (ver abajo)
tampoco.

## Huérfanas

Una entrada es huérfana si su vigilante, el proceso de `run`, ya no vive (`watcher_alive`):

- Con `pid_start` (el campo 22 de `/proc/<pid>/stat`, el inicio del proceso en ticks), tiene que existir un proceso
  con ese pid **y** ese `pid_start`: el pid solo no basta, porque se reutiliza.
- Sin `pid_start` (no se pudo leer `/proc` al apuntarla), solo se mira el pid (`os.kill(pid, 0)`; un
  `PermissionError` es que existe).
- Un zombi (muerto que su padre no ha recogido) cuenta como muerto.

### Cómo se limpia

`cleanup_orphan(entry, state, error)` se llama **con el cerrojo cogido** y no lanza: lo que falla se avisa por stderr
y se sigue. Por defecto el estado es `infra_error`; `stop` lo llama con `stopped` y su propio error
([gestion](gestion.md#stop)). Por este orden:

1. **La VM.** `Vm.adopt(nombre).destroy()` (`policy_clear` y `rm --force`; una VM que ya no existe no es un fallo).
   El nombre sale de la entrada o, si no lo tenía, de `status.json`. Un nombre que no empieza por `agent-sandbox-` no
   se borra (se avisa): un `status.json` estropeado no puede hacer borrar el sandbox de otra cosa.
2. **Las fotos.** Si su pid ya no vive (o es un zombi), borra con `snapshot.remove_snapshots_of_pid` las carpetas que
   dejó en `snapshots/` ([foto](foto.md)). Solo si el pid ya no vive: con el pid reutilizado por otro proceso vivo no
   se sabe de quién son y se dejan.
3. **`result.json`.** Si `--output` existe y no lo tiene, escribe uno con `infra_error` (5) y este `error` por
   defecto, con lo que se sepa de `status.json` y `request.json` (con los campos de [`exec`](../contrato.md#la-carpeta-de-resultados-de-exec)
   si `request.json` dice `kind: "exec"` o la entrada es de `exec`):

   > La ejecución quedó huérfana: el vigilante (pid N) murió sin acabarla (se cierra la terminal, se reinicia la máquina...). Último estado conocido: X.

   (con «(pregunta 001 sin contestar)» si esperaba una respuesta, y la orden `sbx rm --force` a mano si la VM no se
   pudo borrar). Qué campos van a `null`, en [contrato](../contrato.md#resultjson-de-una-ejecución-huérfana). **No pisa
   un `result.json` que ya exista**: el vigilante murió justo al acabar y vale su estado.
4. **`status.json`.** Lo deja con el estado final y `pending_question: null` (lo crea con lo de la entrada si no
   estaba; no lo toca si ya está así).

Si `--output` no existe (la ejecución murió antes de crearlo), no se crea: solo se borra la VM. No se recoge
`native/` ni se escribe en `questions/`: la VM ya no se puede recoger. Es idempotente: repetirla no cambia lo escrito.

Devuelve un `Cleanup` (`state`, `result_written`, `output_found`, `vm_deleted`, `keep_entry`, `warnings`).

### La entrada se quita, salvo si no se pudo borrar la VM

`finish_entry(entry, state, error)` es `cleanup_orphan` y quitar la entrada. Si el borrado de la VM falla por algo
distinto de «no existe» (sbx caído), `Cleanup.keep_entry` pide dejar la entrada: se reintentará en la próxima orden
que limpie huérfanas, y mientras tanto se avisa con la orden `sbx rm --force` a mano. Esa entrada **no cuenta como
viva**: no ocupa el proyecto (`busy`) ni sale como ejecución en marcha en `list`, que la avisa aparte como «a
reintentar». Sin esto, una VM imposible de borrar o bloquearía el proyecto para siempre o se perdería su nombre y
quedaría de resto.

### Quién limpia

- `claim` (por tanto, todo `run` y todo `exec`), con `reap_orphans`.
- `live_entries()`: coge el cerrojo, limpia y devuelve las vivas. Es lo que usa `list`.
- `status` y `stop`, con `finish_entry` sobre la ejecución concreta ([gestion](gestion.md)).

No hay ningún proceso que limpie por su cuenta: una huérfana se queda como está hasta que alguien mire el registro
(otro `run`, `list`, `status` o `stop` de esa ejecución).
