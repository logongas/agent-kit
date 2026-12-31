---
description: Cómo instala agent-kit-install.py agent-sandbox (--agent-sandbox) - el enlace del lanzador agent-sandbox.sh en ~/.local/bin, APLICACIONES y resolver_aplicaciones (se instala si se pide, si viene en el config o si ya está instalado, y nunca se guarda en agents.config.json), agent_sandbox_admitida (solo Linux x86_64, con su aviso para Windows y para otras máquinas), los programas que instala (docker, sbx y los grupos kvm y docker), los avisos de lo que falte, cuándo ofrece lanzar setup, cómo sabe que está dentro de una VM (sitio, /etc/agent-kit-sitio) y no lo instala allí, las actualizaciones automáticas y cómo se prueba (Base.en_maquina).
---

# El instalador y agent-sandbox

El instalador del kit (`/lib/agent-kit-install.py`, lanzado por `agent-kit-install.sh`) instala agent-sandbox con
`--agent-sandbox`. Cómo se usa, para quien usa el kit, está en [`/docs/AGENT-SANDBOX.md`](/docs/AGENT-SANDBOX.md) y en
[`/docs/INSTALACION.md`](/docs/INSTALACION.md); esta página cuenta cómo está hecho. Por qué no se guarda en el config, en
[ADR-15](../ADR.md#adr-15--agent-sandbox-es-una-aplicación-de-la-máquina-y-no-se-guarda-en-agentsconfigjson).

## Qué instala

Nada que bajar ni compilar, y ningún hook. `instalar_agent_sandbox()`:

1. Si la máquina no lo admite, avisa y sale (`agent_sandbox_admitida()`: Linux x86_64 y no Windows). El aviso distingue
   Windows («no está soportado en Windows») de otra máquina («solo funciona en Linux x86-64»), con
   `aviso_agent_sandbox_no_admitida()`.
2. Enlaza el lanzador `agent-sandbox/agent-sandbox.sh` del kit en `~/.local/bin/agent-sandbox.sh`
   (`enlazar_lanzador`, `LANZADOR_AGENT_SANDBOX`; el comando lleva el `.sh`, como todos los comandos bash del kit).
3. Avisa, sin parar, de lo que falte en la máquina: `/dev/kvm` sin permiso (`tiene_permiso()`: no avisa si la persona ya
   está en el grupo `kvm` y solo le falta volver a entrar), Docker o sbx que no están en el PATH
   y `python3`/`python` de la 3.10 o posterior (`python_310_disponible()`, lo que busca el lanzador).

Si se ha pedido (con la opción, con `--all`, al preguntarlo o en el config), antes `programas_necesarios()` añade sus programas:
docker y `sbx`, con el instalador de Docker, y los grupos `kvm` y `docker` de la persona. Y si se ha pedido en esa ejecución,
al acabar `preparar_agent_sandbox()` ofrece lanzar `agent-sandbox.sh setup` ([setup](setup.md)), salvo que `setup --check`
diga que ya está. Lo pregunta con `ofrecer()`, como las sesiones de `gh`, `glab` y Claude, también si el instalador lleva
opciones. Sin terminal, si la persona dice que no, si `setup` falla o si los grupos no valen hasta volver a iniciar sesión
(`permisos_sandbox_activos()`), queda apuntado en `PENDIENTE`, la lista «Te queda por hacer» que `resumen_final()` enseña al
acabar, y no cambia el código de salida. `apuntar_pendiente()` pone lo primero en ella volver a entrar en la sesión del
ordenador o abrir una terminal nueva. Si ha fallado algún programa, no lo ofrece.

## Dentro de la VM

El instalador nunca instala agent-sandbox ni las demás aplicaciones dentro de una VM de agent-sandbox o de GitHub Actions:
`sitio()` dice dónde está y allí todo es `--only-tools`; pedir una aplicación sale con 1 sin tocar nada. En la VM lo sabe por el
fichero `/etc/agent-kit-sitio` (`MARCA_SITIO`), que deja el Dockerfile de [la plantilla](plantilla.md), y por
`AGENT_KIT_SITIO`. Hace falta el fichero porque la variable solo la ve el agente: la orden de [`exec`](exec.md) no la lleva. No
se intenta adivinar si la máquina es virtual o un contenedor, porque hay quien trabaja siempre dentro de uno y ahí hay que
instalarlo todo.

## Cuándo se instala y cuándo se guarda

`resolver_aplicaciones(args, de_config)` devuelve `(a_instalar, a_guardar)` y `"agent-sandbox"` está en `APLICACIONES`
(para que el config que lo nombre no se tome por una aplicación desconocida), pero es la única que nunca va a `a_guardar`:

| Caso | Se instala | Se guarda en el config |
|---|---|---|
| `--agent-sandbox` | sí | no |
| Viene en `aplicaciones` del config | sí, con el aviso «agent-sandbox es de la máquina, no del proyecto: se quita de agents.config.json» | no: se quita del fichero |
| Ya está instalado (su lanzador en `~/.local/bin` apunta al kit, `app_instalada`; vale también un enlace roto que apunta dentro del kit, así que si el lanzador cambia de sitio en el kit se rehace solo) | sí, **sin pedirlo**: se actualiza con cada ejecución del instalador, también con `--update` y desde el hook `post-merge` | no |
| Máquina que no lo admite, pedido con la opción o en el config | no, con el aviso (y «se quita de agents.config.json» si venía). Con `--agent-sandbox` el instalador sale con 1; con `--all` o en el config, no | no |
| Máquina que no lo admite y ya instalado | no, **sin ruido** | no |
| Un lanzador de otro sitio con el mismo nombre | no cuenta como instalado y no se toca | no |

«Actualizarse» aquí es volver a enlazar y a avisar de los requisitos: el código es el del kit, que `git pull` ya actualiza.
Lo que no se actualiza solo es la plantilla de la VM, que se reconstruye con `setup`.

## Cómo se prueba

En `/bin/tests/test_agent_kit_install.py` (`python3 -m unittest discover -s bin/tests`): `crear_kit()` deja un
`agent-sandbox/agent-sandbox.sh` falso y `Base.en_maquina(argv, sistema, maquina)` lanza `main()` como si la máquina
fuera esa (sustituye `platform.system`, `platform.machine` y `shutil.which`, así que no hay docker, sbx ni python que
mirar). Lo cubren `AplicacionesTest` (enlazar y avisar de `setup`, ya instalado sin la opción, un enlace roto que se rehace, un lanzador ajeno, Windows y
Linux aarch64 o Darwin, el aviso de Windows y la ayuda) y `ConfigKitTest` (no se guarda, el config que lo nombra, ya
instalado, máquina no admitida). `test_setup_de_agent_sandbox` (`OpcionesTest`) cubre cuándo se lanza `setup`, y
`test_los_programas_de_cada_grupo_y_aplicacion` (`ProgramasTest`), sus programas. Con ellos, `test_sin_con_no_se_instalan_las_aplicaciones` comprueba que sin opciones no
aparece, y `test_opcion_desconocida_da_error` que la ayuda lleva la opción nueva. Que solo se instala con su opción o si
ya está instalado lo cubre `test_agent_sandbox_solo_se_instala_con_su_opcion_o_si_ya_esta_instalado`.
