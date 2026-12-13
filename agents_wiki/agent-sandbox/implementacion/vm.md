---
description: El cliente de sbx (toda orden con --no-input, stdin en /dev/null, sesión propia, SbxError, rm idempotente) y la VM de una ejecución - comprobaciones previas, creación, los montajes (proyecto, .git de solo lectura, --output, skills y agentes), la red, el CLAUDE.md (o el AGENTS.md de OpenCode), GH_TOKEN, el borrado, qué cambia con OpenCode (sbx create con el agente opencode) y lo que la VM no protege.
---

# La VM y el cliente de sbx

## El cliente de sbx

`/agent-sandbox/lib/agent_sandbox/sbx.py` lanza toda orden como `sbx --no-input …`, con stdin en `/dev/null` (salvo en
`exec -i`) y un límite de 5 minutos en el host. Las que confirman llevan `--force`. Todas van con
`start_new_session=True`: el Ctrl+C de la terminal va al grupo de procesos, y así no llega a sbx (por ejemplo, a un
`rm` en marcha): lo gestiona agent-sandbox. Cualquier fallo (no encontrar sbx, un código distinto de 0, pasar el
límite, una salida que no se entiende) es una `SbxError`, que acaba en `infra_error` (5). `exec` devuelve el
`Popen` para hablar por tuberías y `exec_capture`, la salida; el código 125 de `exec` (sbx no pudo lanzar la
orden) es siempre una `SbxError`. `rm` es idempotente: un sandbox que no existe no es un error
([comportamiento](../comportamiento.md#borrar-sandboxes)).

## La VM

`vm.Vm(ctx)` es un gestor de contexto: `with Vm(ctx) as v:` la crea al entrar y la borra al salir pase lo que
pase. Su nombre se genera en el constructor (`agent-sandbox-<slug>-<6 hex>`, ver
[contrato](../contrato.md#nombre-de-los-sandboxes)); nada se toca en sbx hasta `create()`.

**Comprobaciones previas** (no tocan nada): sbx no puede tener el secreto global `github` (si lo tiene, error con
la orden `sbx secret rm github --force`) y tiene que estar la plantilla (si no, dice que se lance `setup`). Los dos
fallos son `infra_error`.

**Creación**: `sbx create --name <n> --skills off --pull never --no-progress -t docker.io/library/agent-sandbox:latest
claude <workspaces…>`, después las reglas de red y, si hace falta, el `CLAUDE.md`. Si algo falla a mitad (también
con Ctrl+C), borra lo creado antes de propagar el error.

**Con `--agent opencode`** la VM se crea igual con `sbx create … opencode <workspaces…>` (`Vm.agent`, que sale de `ctx.agent`):
los mismos montajes, red y comprobaciones previas, con la misma plantilla (que lleva Claude y OpenCode). `sbx create opencode`
da por stderr un aviso inocuo («no OpenAI credentials available; opencode will start logged-out…») y tarda unos 5 s. Los
montajes de `~/.claude/agents` se dejan aunque OpenCode no los lea (solo lee `~/.claude/skills`): son de solo lectura y no
cuestan nada. Lo que cambia es el `CLAUDE.md` de la persona (más abajo).

**Montajes.** Todos en la misma ruta que en el host salvo los de `/home/agent`. El orden es el de `sbx create`; el
primero es el único con escritura:

1. el proyecto;
2. su `.git`, `:ro`. En un worktree (`.git` es un fichero) ese fichero y el `.git` del repositorio principal
   (`git rev-parse --git-common-dir`), los dos `:ro` ([ADR-02](../ADR.md#adr-02--el-git-del-agente-es-de-solo-lectura-y-lo-impone-la-vm)).
   Sin `.git`, no se monta nada;
3. `--output`, `:ro`, si está dentro del proyecto: el agente no puede tocar sus resultados;
4. los destinos (con `realpath`) de los enlaces de `<proyecto>/.claude/{skills,agents}/*` y
   `~/.claude/{skills,agents}/*` que estén fuera del proyecto, `:ro`. Se reducen a las carpetas mínimas: lo que
   está en el kit va como `<kit>/skills` y `<kit>/agents`; no se monta lo que ya está dentro del proyecto ni
   una carpeta dentro de otra ya montada ni una que contenga al proyecto (se avisa). Un enlace roto se salta
   con un aviso;
5. `~/.claude/skills` y `~/.claude/agents` en `/home/agent/.claude/skills` y `/home/agent/.claude/agents`, `:ro`,
   que es donde los busca Claude.

Una ruta con `:` (que sbx no admite en un workspace) es un error si es el proyecto, su `.git` o `--output`; en los
demás montajes se salta con un aviso.

**Red.** `policy allow network --sandbox <n> "**"` y `policy deny network` de la red local y los alias del host
([ADR-04](../ADR.md#adr-04--la-red-es-todo-internet-menos-la-red-local-con-deny-por-sandbox)).

**`CLAUDE.md`.** Si el `~/.claude/CLAUDE.md` del host existe y no está vacío, se añade, con un comentario que dice
de dónde viene, al final del `/home/agent/.claude/CLAUDE.md` de la VM, que es el del kit de sbx, con las
instrucciones del sandbox. Se copia, no se monta, para no taparlo: el agente ve los dos y lo que cambie se pierde con
la VM. Con OpenCode, que no tiene `~/.claude/CLAUDE.md`, va al final de `/home/agent/.config/opencode/AGENTS.md`, donde carga las
instrucciones del kit de sbx, con la misma cabecera de comentario (`vm.instructions_command`).

**`GH_TOKEN`.** No se toca en la VM: se quita al lanzar el agente (`env -u GH_TOKEN`, también delante de `opencode serve`).

**Borrado.** `destroy()` quita las reglas de red del sandbox (`policy rm`, como la Software Factory) y hace `rm
--force`; es idempotente y, si falla, se puede repetir. `Vm.adopt(nombre)` da la `Vm` de un sandbox que ya existe
(sin `ctx`), solo para `destroy()`: lo usa la limpieza de una ejecución huérfana ([registro](registro.md#cómo-se-limpia)),
que solo borra nombres con el prefijo `agent-sandbox-`. Con `clear_rules=False` va directo al `rm`, que borra
también las reglas (lo que se hace con la segunda señal).

**Lo que la VM no protege.** El proyecto está montado en vivo: el agente puede dejar en él código que luego se
ejecuta en el ordenador real (hooks de `.claude/settings.json`, scripts de `package.json`, `.husky/`, `.envrc`...).
La VM protege el ordenador durante la ejecución; lo que cambió en el proyecto se revisa antes de usarlo o
commitearlo. [`changes.patch`](foto.md) deja ese cambio por escrito.
