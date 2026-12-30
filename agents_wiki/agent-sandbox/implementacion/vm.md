---
description: El cliente de sbx (toda orden con --no-input, stdin en /dev/null, sesión propia, SbxError, rm idempotente) y la VM de una ejecución - comprobaciones previas, creación, los montajes (proyecto, git de solo lectura o, con --git rw, con escritura y sus hooks y config protegidos, --output, enlaces a skills y agentes, --mount, y los skills de la persona o los de --skills), qué quita --no-user-config, la identidad de git, la red, el paso que quita los hooks de sbx, el CLAUDE.md (o el AGENTS.md de OpenCode), GH_TOKEN y AGENT_KIT_SITIO, el borrado, qué cambia con OpenCode (sbx create con el agente opencode) y lo que la VM no protege.
---

# La VM y el cliente de sbx

## El cliente de sbx

`/agent-sandbox/lib/agent_sandbox/sbx.py` lanza toda orden como `sbx --no-input …`, con stdin en `/dev/null` (salvo en
`exec -i`) y un límite de 5 minutos en el host. Las que confirman llevan `--force`. Todas van con
`start_new_session=True`: el Ctrl+C de la terminal va al grupo de procesos, y así no llega a sbx (por ejemplo, a un
`rm` en marcha): lo gestiona agent-sandbox. Cualquier fallo (no encontrar sbx, un código distinto de 0, pasar el
límite, una salida que no se entiende) es una `SbxError`, que acaba en `infra_error` (5). `exec` devuelve el
`Popen` para hablar por tuberías y `exec_capture`, la salida; el código 125 de `exec` (sbx no pudo lanzar la
orden) es siempre una `SbxError`. `exec_terminal` es la excepción: lanza `sbx --no-input exec -it` heredando la terminal, sin
sesión nueva ni tuberías, para `run --terminal` ([terminal](terminal.md#cómo-se-lanza-el-sbx-exec)). `rm` es idempotente: un sandbox que no existe no es un error
([comportamiento](../comportamiento.md#borrar-sandboxes)).

## La VM

`vm.Vm(ctx)` es un gestor de contexto: `with Vm(ctx) as v:` la crea al entrar y la borra al salir pase lo que
pase. Su nombre se genera en el constructor (`make_name`: `agent-sandbox-<repositorio>-<carpeta>-<6 hex>`,
con el repositorio de `origin` y recortado solo si no cabe en 63 caracteres, ver
[contrato](../contrato.md#nombre-de-los-sandboxes)); nada se toca en sbx hasta `create()`.

**Comprobaciones previas** (no tocan nada): sbx no puede tener el secreto global `github` (si lo tiene, error con
la orden `sbx secret rm github --force`) y tiene que estar la plantilla (si no, dice que se lance `setup`). Los dos
fallos son `infra_error`.

**Creación**: `sbx create --name <n> --skills off --pull never --no-progress -t docker.io/library/agent-sandbox:latest
claude <workspaces…>`, después las reglas de red, **quitar los hooks de sbx**, con `--git rw` la identidad de git y, si hace
falta, el `CLAUDE.md`. Si algo falla a mitad (también con Ctrl+C), borra lo creado antes de propagar el error.

**Los hooks de sbx** ([ADR-26](../ADR.md#adr-26--la-vm-se-crea-sin-los-hooks-de-sbx)). El kit de sbx deja en la VM un
`~/.claude/settings.json` con `hooks` y `statusLine` que llaman a un `sbx-claude-hook` que no está en la plantilla
([comportamiento](../comportamiento.md#los-hooks-de-sbx-de-la-vm)). El paso es el `sbx.exec_capture` de
`vm.remove_sbx_hooks_argv()` con `check=True`, justo después de las reglas de red y antes de la identidad de git y del
`CLAUDE.md`, dentro de lo que se deshace si falla la creación: `python3 -c <REMOVE_SBX_HOOKS_SCRIPT>
/home/agent/.claude/settings.json hooks statusLine`, sin shell. El script lee el JSON, hace `pop` de esas dos claves y lo
escribe; si el fichero no existe no hace nada. Un fallo es una `SbxError` como el de cualquier otro paso. Se hace en los dos
modos de `run`, con Claude y con OpenCode (la plantilla es la misma), y también con `--no-user-config`. El resto del
fichero y el `~/.claude.json` con el MCP `mcp-gateway` no se tocan, y los hooks del `.claude/settings.json` del
proyecto siguen funcionando.

**Con `--agent opencode`** la VM se crea igual con `sbx create … opencode <workspaces…>` (`Vm.agent`, que sale de `ctx.agent`):
los mismos montajes, red y comprobaciones previas, con la misma plantilla (que lleva Claude y OpenCode). `sbx create opencode`
da por stderr un aviso inocuo («no OpenAI credentials available; opencode will start logged-out…») y tarda unos 5 s. Los
montajes de `~/.claude/agents` se dejan aunque OpenCode no los lea (solo lee `~/.claude/skills`): son de solo lectura y no
cuestan nada. Lo que cambia es el `CLAUDE.md` de la persona (más abajo).

**Montajes.** Todos en la misma ruta que en el host salvo los de `/home/agent`. El orden es el de `sbx create`; el
primero es el proyecto, con escritura, y lo demás va `:ro` salvo con `--git rw`:

1. el proyecto;
2. su `.git`, `:ro`. En un worktree (`.git` es un fichero) ese fichero y el `.git` del repositorio principal
   (`git rev-parse --git-common-dir`), los dos `:ro`
   ([ADR-02](../ADR.md#adr-02--el-git-del-agente-es-de-solo-lectura-salvo-que-se-pida-otra-cosa)). Sin `.git`, no se
   monta nada. Con `--git rw`, [de otra forma](#con---git-rw);
3. `--output`, `:ro`, si está dentro del proyecto, para que el agente no toque sus resultados;
4. los destinos (con `realpath`) de los enlaces de `<proyecto>/.claude/{skills,agents}/*` y
   `~/.claude/{skills,agents}/*` que estén fuera del proyecto, `:ro`. Se reducen a las carpetas mínimas: lo que
   está en el kit va como `<kit>/skills` y `<kit>/agents`; no se monta lo que ya está dentro del proyecto ni
   una carpeta dentro de otra ya montada ni una que contenga al proyecto (se avisa). Un enlace roto se salta
   con un aviso;
5. las carpetas de [`--mount`](#--mount), `:ro`;
6. `~/.claude/skills` y `~/.claude/agents` en `/home/agent/.claude/skills` y `/home/agent/.claude/agents`, `:ro`,
   que es donde los busca Claude.

Con `--no-user-config` no hay 4 ni 6 (ver [más abajo](#--no-user-config-y---skills)).

Una ruta con `:` (que sbx no admite en un workspace) es un error si es el proyecto, su `.git`, `--output`, una carpeta
de `--mount` o la de `--skills`; en los demás montajes se salta con un aviso.

### Con `--git rw`

`git_rw_workspaces` monta con escritura el `.git` (en un worktree, el común) y encima, `:ro`, lo que el git del host
ejecuta o lee como configuración
([ADR-17](../ADR.md#adr-17----git-rw-deja-que-el-agente-haga-commits-con-los-hooks-y-la-configuración-de-git-protegidos)):

- `hooks`, `config` y `config.worktree` del git común y del de cada submódulo (`modules/…`, a cualquier profundidad);
- `commondir` y `config.worktree` de cada worktree (`worktrees/<nombre>`);
- el fichero `.git`, si el proyecto es un worktree.

Las carpetas intermedias (`modules/…`, `worktrees/<nombre>`) también se montan, con escritura, para que sean puntos
de montaje: si no, el agente podría renombrarlas y rehacerlas sin los ficheros `:ro`. Un `hooks` o un `config` que no
exista (y `config.worktree` con `extensions.worktreeConfig`) se crea vacío **en el host**, o el agente podría crearlo.
Si `.git` o alguna de esas rutas es un enlace, se avisa: el agente puede cambiar a dónde apunta.

Con `--git rw`, además, `git_identity` toma `user.name` y `user.email` de `GIT_AUTHOR_NAME` y `GIT_AUTHOR_EMAIL` o, si
no están, de `git config` en el proyecto, y los pone en la VM con `git config --global` por `sbx exec`, sin shell (el
valor puede llevar cualquier carácter). El que falte no se configura y se avisa de que el agente no podrá hacer
commits.

### `--mount`

`_add_mount` añade cada carpeta delante de lo que contenga. No la repite si la carpeta montada más cercana que la
contiene ya es `:ro`; si `--git rw` ya monta esa misma ruta con escritura, se queda así y se avisa. Los destinos de
enlaces (punto 4) que caen dentro de un `--mount` no se montan aparte.

### `--no-user-config` y `--skills`

Con `--no-user-config` no se monta nada de la persona ni los destinos de los enlaces del proyecto (un enlace de
`.claude/` que apunte fuera del proyecto queda roto en la VM) ni se le añade su `CLAUDE.md`
([ADR-19](../ADR.md#adr-19----skills-y---no-user-config-dan-una-vm-sin-nada-de-la-persona)).

Con `--skills`, `compose_skills` crea en la carpeta temporal del host `agent-sandbox-skills-*` (con permisos 0755, para
que la lea el usuario de la VM) una copia de las entradas de cada `DIR`, siguiendo los enlaces (uno roto se salta con
un aviso), y se monta `:ro` como `/home/agent/.claude/skills`. `destroy()` la borra, también si la creación falla. Si
algo no se puede copiar, `infra_error`. La limpieza de una ejecución huérfana no la conoce (usa `Vm.adopt`), así que
si el vigilante muere se queda en el temporal del host.

### Qué impone el host

Lo montado `:ro` fuera de toda carpeta con escritura lo impone el host. Lo montado `:ro` **dentro** de una (el `.git`
del proyecto, los `hooks` y `config` de `--git rw`, `--output` o `--mount` dentro del proyecto) solo lo impone la VM,
y con `sudo` en ella se quita
([ADR-21](../ADR.md#adr-21--el-solo-lectura-dentro-de-una-carpeta-con-escritura-es-una-barrera-contra-accidentes-no-de-seguridad)).

**Red.** `policy allow network --sandbox <n> "**"` y `policy deny network` de la red local y los alias del host
([ADR-04](../ADR.md#adr-04--la-red-es-todo-internet-menos-la-red-local-con-deny-por-sandbox)).

**`CLAUDE.md`.** Salvo con `--no-user-config`, si el `~/.claude/CLAUDE.md` del host existe y no está vacío, se añade, con un comentario que dice
de dónde viene, al final del `/home/agent/.claude/CLAUDE.md` de la VM, que es el del kit de sbx, con las
instrucciones del sandbox. Se copia, no se monta, para no taparlo: el agente ve los dos y lo que cambie se pierde con
la VM. Con OpenCode, que no tiene `~/.claude/CLAUDE.md`, va al final de `/home/agent/.config/opencode/AGENTS.md`, donde carga las
instrucciones del kit de sbx, con la misma cabecera de comentario (`vm.instructions_command`).

**`GH_TOKEN`.** No se toca en la VM: se quita al lanzar el agente (`env -u GH_TOKEN`, también delante de `opencode serve`)
o la orden de `exec`.

**`AGENT_KIT_SITIO=sandbox`.** `vm.agent_argv` la pone, junto a lo anterior, en la orden que lanza el agente, con Claude y con
OpenCode, con `--terminal` y sin él. Así un skill sabe que corre en el sandbox: la leen `/do-plan-aplicar` y `planes.py`
([aplicar un plan](/agents_wiki/planes/TEMA.md)). `exec` no la pone, porque no lanza un agente.

**Borrado.** `destroy()` quita las reglas de red del sandbox (`policy rm`), hace `rm
--force` y borra la carpeta de `--skills`; es idempotente y, si falla, se puede repetir. `Vm.adopt(nombre)` da la `Vm` de un sandbox que ya existe
(sin `ctx`), solo para `destroy()`: lo usa la limpieza de una ejecución huérfana ([registro](registro.md#cómo-se-limpia)),
que solo borra nombres con el prefijo `agent-sandbox-`. Con `clear_rules=False` va directo al `rm`, que borra
también las reglas (lo que se hace con la segunda señal).

**Lo que la VM no protege.** El proyecto está montado en vivo: el agente puede dejar en él código que luego se
ejecuta en el ordenador real (hooks de `.claude/settings.json`, scripts de `package.json`, `.husky/`, `.envrc`...).
La VM protege el ordenador durante la ejecución; lo que cambió en el proyecto se revisa antes de usarlo o
commitearlo, con `git diff` y `git status`.
