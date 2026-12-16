---
description: Cómo instala agent-kit-install.py agent-sandbox (--con-agent-sandbox o con la Software Factory) - el enlace del lanzador agent-sandbox.sh en ~/.local/bin, APLICACIONES y resolver_aplicaciones (se instala si se pide él o la Software Factory, si viene en el config o si ya está instalado él o la SF, y nunca se guarda en agents.config.json), agent_sandbox_admitida (solo Linux x86_64, con su aviso para Windows y para otras máquinas), los avisos de requisitos que faltan, las actualizaciones automáticas y cómo se prueba (Base.en_maquina).
---

# El instalador y agent-sandbox

El instalador del kit (`/bin/lib/agent-kit-install.py`, lanzado por `agent-kit-install.sh`) instala agent-sandbox con
`--con-agent-sandbox` y también con la Software Factory, que lanza con él sus agentes
([ADR-23](../ADR.md#adr-23----con-factory-instala-también-agent-sandbox)). Cómo se usa, para quien usa el kit, está en [`/docs/AGENT-SANDBOX.md`](/docs/AGENT-SANDBOX.md) y en
[`/docs/INSTALACION.md`](/docs/INSTALACION.md); esta página cuenta cómo está hecho. Por qué no se guarda en el config, en
[ADR-15](../ADR.md#adr-15--agent-sandbox-es-una-aplicación-de-la-máquina-y-no-se-guarda-en-agentsconfigjson).

## Qué instala

Nada que bajar ni compilar, y ningún hook. `instalar_agent_sandbox()`:

1. Si la máquina no lo admite, avisa y sale (`agent_sandbox_admitida()`: Linux x86_64 y no Windows). El aviso distingue
   Windows («no está soportado en Windows») de otra máquina («solo funciona en Linux x86-64»), con
   `aviso_agent_sandbox_no_admitida()`.
2. Enlaza el lanzador `agent-sandbox/agent-sandbox.sh` del kit en `~/.local/bin/agent-sandbox.sh`
   (`enlazar_lanzador`, `LANZADOR_AGENT_SANDBOX`; el comando lleva el `.sh`, como todos los comandos bash del kit).
3. Avisa, sin parar, de lo que falte en la máquina: `/dev/kvm` sin lectura y escritura, Docker o sbx que no están en el PATH
   y `python3`/`python` de la 3.10 o posterior (`python_310_disponible()`, lo que busca el lanzador). No instala nada de
   eso.
4. Dice que se lance `agent-sandbox.sh setup` ([setup](setup.md)), que es lo que comprueba de verdad la máquina y prepara la
   plantilla.

## Cuándo se instala y cuándo se guarda

`resolver_aplicaciones(args, de_config)` devuelve `(a_instalar, a_guardar)` y `"agent-sandbox"` está en `APLICACIONES`
(para que el config que lo nombre no se tome por una aplicación desconocida), pero es la única que nunca va a `a_guardar`:

| Caso | Se instala | Se guarda en el config |
|---|---|---|
| `--con-agent-sandbox` | sí | no |
| `--con-factory`, o `software-factory` en el config | sí | no (la SF sí se guarda) |
| La SF ya está instalada (su lanzador en `~/.local/bin` apunta al kit) | sí, sin pedirlo | no |
| Viene en `aplicaciones` del config | sí, con el aviso «agent-sandbox es de la máquina, no del proyecto: se quita de agents.config.json» | no: se quita del fichero |
| Ya está instalado (su lanzador en `~/.local/bin` apunta al kit, `app_instalada`; vale también un enlace roto que apunta dentro del kit, así que si el lanzador cambia de sitio en el kit se rehace solo) | sí, **sin pedirlo**: se actualiza con cada ejecución del instalador, también con `--solo-global` y desde el hook `post-merge` | no |
| Máquina que no lo admite, pedido con la opción, en el config o por la SF | no, con el aviso (y «se quita de agents.config.json» si venía) | no |
| Máquina que no lo admite y ya instalado (él o la SF) | no, **sin ruido** | no |
| Un lanzador de otro sitio con el mismo nombre | no cuenta como instalado y no se toca | no |

«Actualizarse» aquí es volver a enlazar y a avisar de los requisitos: el código es el del kit, que `git pull` ya actualiza.
Lo que no se actualiza solo es la plantilla de la VM, que se reconstruye con `setup`.

## Cómo se prueba

En `/bin/tests/test_agent_kit_install.py` (`python3 -m unittest discover -s bin/tests`): `crear_kit()` deja un
`agent-sandbox/agent-sandbox.sh` falso y `Base.en_maquina(argv, sistema, maquina)` lanza `main()` como si la máquina
fuera esa (sustituye `platform.system`, `platform.machine` y `shutil.which`, así que no hay docker, sbx ni python que
mirar). Lo cubren `AplicacionesTest` (enlazar y avisar de `setup`, ya instalado sin la opción, un enlace roto que se rehace, un lanzador ajeno, Windows y
Linux aarch64 o Darwin, el aviso de Windows y la ayuda) y `ConfigKitTest` (no se guarda, el config que lo nombra, ya
instalado, máquina no admitida). Con ellos, `test_sin_con_no_se_instalan_las_aplicaciones` comprueba que sin `--con-*` no
aparece, y `test_opcion_desconocida_da_error` que la ayuda lleva la opción nueva. Que la Software Factory lo instale
lo cubren `test_factory_baja_el_engine_y_enlaza_el_lanzador`, `test_factory_ya_instalada_instala_agent_sandbox_sin_con`
y `test_software_factory_en_una_maquina_admitida_se_instala_y_se_guarda`.
