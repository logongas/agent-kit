---
description: La orden setup (setup.py) - los siete pasos con sus marcas ✓ ✗ ! ·, cuáles impiden seguir y cuáles cuentan para el código de salida (requisitos, daemon con su reinicio sin lanzar, sesión de Docker con sbx login, secreto github, login de Claude en un sandbox de usar y tirar con sbx run sin --no-input, proveedores de OpenCode, restos de sandboxes, plantilla), qué cambia con y sin terminal, cómo comprueba setup --check sin cambiar nada, qué se puede inyectar para probarla y lo que no se ha comprobado en real.
---

# La orden `setup`

`agent-sandbox.sh setup` deja la máquina lista para `run`, **una vez por máquina** y cada vez que hace falta
(actualizar la plantilla, rehacer un login). Está en `/agent-sandbox/lib/agent_sandbox/setup.py`: la clase `Setup` hace los
siete pasos y `run_setup()` los lanza. El instalador del kit, si se le pide agent-sandbox, lo lanza al acabar cuando
`setup --check` dice que falta algo ([el instalador](instalador.md)). Por qué no arregla todo solo, en
[ADR-16](../ADR.md#adr-16--setup-no-toca-lo-que-es-de-toda-la-máquina-y-pregunta-antes-de-borrar-o-de-abrir-algo).
Para solo saber si la máquina está lista está [`setup --check`](#setup---check).

## Cómo sale

Cada paso se anuncia con `N/7 Título` y escribe sus líneas con una marca:

| Marca | Significado | Cuenta para el código |
|---|---|---|
| `✓` | Está bien | No |
| `✗` | Falta algo que impide usar `agent-sandbox.sh run` | **Sí** |
| `!` | Aviso: algo que mirar, pero `run` funciona | No |
| `·` | Información | No |

Sale con **0** si no hay ningún `✗` («Todo listo: ya puedes aplicar planes en el sandbox con «/do-plan-aplicar».») y con **1** si hay alguno
(«Falta 1 cosa» o «Faltan N cosas: arréglalo y vuelve a lanzar «agent-sandbox.sh setup».»). Se puede repetir las veces
que haga falta. Cada `✗` dice qué hacer, con la orden. Los códigos del resto de órdenes, en
[contrato](../contrato.md#códigos-de-salida).

## Los siete pasos

1. **Requisitos.** Linux x86_64, `/dev/kvm` con lectura y escritura (`os.access`), `docker info` sin `sudo` (límite de
   60 s), `sbx` con su versión (`sbx version`) y `git`. Los comprueba **todos** aunque falle uno, para decirlo todo de
   una vez; si falta alguno, **no sigue** (los demás pasos los necesitan) y sale con 1.
2. **Daemon de sbx** (`sbx.daemon_state()`, que hace un `sbx ls --json`, porque `sbx version` no consulta el daemon:
   [comportamiento](../comportamiento.md#lo-que-usa-setup-de-sbx)). Cuatro resultados:
   - responde: ✓;
   - **pide reiniciarse** (se ha actualizado sbx): ✗ con la orden `sbx daemon restart` y el motivo de no lanzarla (para
     todos los sandboxes de la máquina). Se reconoce con las marcas `needs to restart` y `sbx daemon restart` de la
     salida;
   - **falta la sesión de Docker** (`not signed in` o `sbx login` en la salida, `sbx.LOGIN_MARKS`): con terminal pregunta
     «¿Iniciar la sesión de Docker ahora?» (por defecto sí), lanza `sbx login` con `sbx.run_interactive()` y vuelve a
     mirar el estado, que es lo que cuenta, no el código de `sbx login`. Sin terminal, si no se quiere o si sigue sin
     sesión, ✗;
   - no responde por otra razón: ✗ con «sbx daemon status», «sbx daemon logs» y `sbx daemon start`.

   Con cualquier ✗ **no sigue**: los demás pasos hablan con sbx.

   Los secretos se leen **una vez** (`sbx secret ls -g --json`) y se comparten en los pasos 3, 4 y 5. Si no se pueden
   leer, el 3 es ✗ y el 4 y el 5 solo lo dicen.
3. **Secreto `github`.** Si sbx lo tiene, ✗ con `sbx secret rm github --force`: su proxy pondría esas credenciales en
   las peticiones del agente, que podría escribir en GitHub, y `run` se niega a lanzar
   ([la VM](vm.md#la-vm)). `setup` no lo quita. Reutiliza `vm.FORBIDDEN_SECRET` y `vm.REMOVE_SECRET_COMMAND`, para que
   `run` y `setup` digan lo mismo.
4. **Login de Claude**, el secreto `anthropic` de sbx. Un login caducado sigue teniendo su secreto, así que si está
   se **le pregunta «hola» a Claude** (`probe_claude()`) en un sandbox de usar y tirar, `agent-sandbox-login-check-<6 hex>`,
   con la plantilla propia y sobre una carpeta temporal vacía; los dos se borran siempre. Va con el modelo `haiku`, sin
   herramientas, MCP ni ajustes, y tarda unos 10 segundos. `read_probe()` lee la respuesta:
   - contesta: ✓;
   - la rechaza (`api_error_status` 401 o 403, o un mensaje que pide `/login`): ha caducado o no vale, y se sigue como si
     faltara;
   - no se puede saber (45 s sin contestar, otro error de la API, un fallo de sbx, falta la plantilla): `!`, que no cuenta
     para el código.

   Si falta o ha caducado:
   - **Sin terminal**: ✗ que dice que se lance `setup` en una terminal o se guarde una clave de API con
     `sbx secret set anthropic`.
   - **Con terminal**: lo explica y pregunta «¿Abrir Claude ahora para hacer el login?» (por defecto sí). Si no, ✗. Si sí,
     lanza `sbx run claude --name agent-sandbox-login --rm` sobre una **carpeta temporal vacía**
     (`agent-sandbox-login-*`; no el proyecto de nadie), para que la persona haga `/login` y salga. Es, con `sbx login`, la única orden
     que se lanza **sin `--no-input`** y con la terminal de quien la lanza (entrada, salida y error): `sbx.run_interactive()`.
     Mientras espera, este proceso **ignora SIGINT** (el Ctrl+C va a sbx y a lo que corra dentro) y no abre sesión nueva,
     porque perdería la terminal.
   - Al acabar borra la carpeta temporal, hace un `sbx rm` del sandbox por si Claude se cerró sin que el `--rm`
     lo borrara (si falla, avisa de que se borrará como resto) y **vuelve a leer los secretos**. Lo que cuenta es el
     secreto y otro «hola», no el código de `sbx run` (que se dice como aviso): ✗ si no está o Claude lo sigue rechazando.
5. **OpenCode.** Informativo, **nunca falla**: los modelos gratis `opencode/*` no necesitan nada; los proveedores con
   secreto en sbx (todos menos `github`) y cómo añadir otro (`sbx secret set <proveedor>`), con la lista de servicios que
   admite sbx. Esa lista se lee de `sbx secret set --help` (la línea «Available services:») y, si no se entiende la
   ayuda, es `sbx.KNOWN_SERVICES`. Las claves viven solo en sbx y nunca entran en la VM: un proveedor que sbx no tiene no
   se puede usar con OpenCode.
6. **Restos.** Sandboxes `agent-sandbox-*` que no son de ninguna ejecución del registro
   ([la gestión](gestion.md#list), que usa la misma comprobación):
   `registry.live_entries()` limpia antes las huérfanas y devuelve las vivas, y `listing.find_leftovers()` da lo que
   sobra. Un `agent-sandbox-login` o un `agent-sandbox-login-check-*` **en marcha** (`running`) es de otro `setup` y no cuenta
   como resto; uno parado sí.
   - Sin restos: ✓.
   - Con restos: `!` con la lista. **Sin terminal** no los borra. **Con terminal** pregunta «¿Borrarlos?» (por defecto sí),
     vuelve a mirar cuáles lo siguen siendo (ha pasado el tiempo de la pregunta y una ejecución pudo empezar o acabar) y
     borra esos con `Vm.adopt(nombre).destroy()` (`policy rm` y `rm --force`, así que también quita las reglas de red).
     Cada borrado es ✓ y, si falla, ✗.
   - Las entradas huérfanas del registro que no se pudieron borrar y se reintentarán son otro `!`. Si `sbx ls` falla, ✗.
7. **Plantilla** `agent-sandbox:latest` ([la plantilla](plantilla.md)). Si falta, **la construye sin preguntar** y dice lo
   que pesa en sbx y en Docker y lo que ha tardado (construir, guardar y cargar). Si ya está, dice lo que pesa y cuándo se
   creó; **sin terminal** la deja así y dice cómo reconstruirla, **con terminal** pregunta «¿Reconstruirla para tener las
   últimas versiones?» (por defecto **no**). Si la construcción falla, ✗.

## Con y sin terminal

«Con terminal» es que la entrada y la salida estándar lo son (`setup.is_terminal()`). Sin ella, `setup` no pregunta nada ni
abre nada: diagnostica, construye la plantilla si falta y lo demás lo deja dicho. Es lo que pasa lanzado desde un script, y
por eso un `setup` sin terminal con el login de Claude sin hacer sale con 1.

## `setup --check`

Para un programa que quiere saber si la máquina está lista: hace las comprobaciones de los siete pasos **sin cambiar
nada ni preguntar**, también con terminal ([ADR-22](../ADR.md#adr-22--setup---check-comprueba-sin-cambiar-nada)). Es la
misma clase `Setup`, con `check`.

- **Salida**: las cabeceras, las líneas `✓`, `!` y `·` y el resumen van a stdout; cada `✗` va **solo a stderr**, en una
  sola línea (los mensajes de varias se juntan) que dice qué hacer. Donde el mensaje solo dice qué ha fallado, se le
  añade (`SBX_HINT` en los fallos de sbx).
- **Código**: 0 si no hay ningún `✗` y 1 si lo hay. Como `setup`, se para si falla un requisito o el daemon no
  responde.

Lo que cambia en los pasos:

| Paso | Con `--check` |
|---|---|
| Daemon | No lo reinicia ni lanza `sbx login`: si falta la sesión de Docker, `✗` |
| Login de Claude | No lo lanza: si falta o ha caducado, `✗`. El «hola» sí se hace: su sandbox es lo único que `--check` crea, y lo borra |
| OpenCode | Enseña los proveedores con secreto, pero no la lista de servicios que admite sbx: saldría de `sbx secret set --help` |
| Restos | Solo `!`: no los borra. Las huérfanas tampoco se cierran ni se borra su VM. Lee el registro sin cerrojo y sin purgar (`registry.load_entries(purge=False)`, no `live_entries()`). Si falla `sbx ls`, `✗` |
| Plantilla | Si falta, `✗`: no la construye |

## Cómo se prueba

`run_setup(args=None, *, out, ask, interactive, login, docker_login, err)` recibe lo que habla con la persona: `out(texto)` escribe una
línea, `err(texto)` otra por stderr (los `✗` de `--check`, que se activa con `args.check`), `ask(pregunta, default)`
devuelve `True` o `False`, `interactive` dice si hay terminal y `login(carpeta)` lanza el login de Claude y devuelve el código de
`sbx run`, y `docker_login()` lanza `sbx login` y devuelve el suyo. Los tests de `/agent-sandbox/tests/test_setup.py` los sustituyen, y también el
`/dev/kvm` y la plataforma (`setup.KVM`, `platform`), con el sbx y el docker falsos
([pruebas](pruebas.md)).

## Lo que no se ha comprobado en real

Con el sbx real se ha comprobado el `setup` entero en una máquina lista (los siete pasos en ✓ y código 0), la construcción
de la plantilla y las formas de salida de `sbx version`, `sbx secret ls -g --json` y `sbx secret set --help`
([comportamiento](../comportamiento.md#lo-que-usa-setup-de-sbx)), y `setup --check` en una máquina lista (código 0),
con su «hola» a Claude.
**Solo con fakes** están: los `✗` de `--check` (el 401 de un token rechazado se ha visto con `claude -p` en el host, no con un login
de sbx caducado), el login de Claude de la terminal, el borrado de restos y el reinicio
del daemon (su aviso no se ha podido provocar: haría falta actualizar sbx).
