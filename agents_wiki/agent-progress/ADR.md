---
description: Por qué agent-progress es un comando del kit en el PATH y no parte del skill, por qué el comando siempre abre una ventana nueva y la abre Python (con solo x-terminal-emulator en Linux y un fichero para saber que ha arrancado), por qué Rich va en un venv que crea el instalador solo si falta o está roto, por qué se instala siempre y no es una aplicación opcional, por qué de herdr solo queda --panel (que se pasa en la orden de la ventana), por qué solo se siguen los enlaces a la carpeta del plan y no los de otros planes que estén en ella, por qué hay un --sin-herdr para el sandbox, por qué los tiempos salen de los .aplicado.json del plan, con una fila por ejecución, y por qué solo depende del plan, de esos ficheros y de herdr, y qué se descartó en cada caso.
---

# Decisiones de agent-progress

Cada decisión lleva un número `ADR-NN` correlativo que no se reutiliza. Cómo está hecho lo que deciden está en
[arquitectura.md](arquitectura.md).

## ADR-01 · agent-progress es un comando del kit en el PATH, fuera del skill

**Contexto:** la app vivía dentro del skill `do-agent-progress` y solo se abría con unos lanzadores del propio skill (uno de bash y otro de PowerShell, con la lógica de la ventana y de Rich), así que no se podía lanzar a mano desde cualquier carpeta y el skill llevaba código que no era suyo.
**Decisión:** el código está en `/agent-progress/` y el instalador deja el comando en `~/.local/bin`: un enlace `agent-progress.sh` a `agent-progress/agent-progress.sh` y, en Windows, además un `agent-progress.cmd` que llama al `agent-progress/agent-progress.cmd` del kit. El skill solo elige el plan y lanza `agent-progress.sh <plan>`.
**Alternativas descartadas:** dejar la app en el skill con sus lanzadores (no hay comando y el skill tiene lógica); que el skill abra la ventana y el comando solo pinte (el skill vuelve a tener código); meter el código en un paquete Python (`agent_progress/`, `python -m`), que obligaría a cambiar los imports sin necesidad.
**Consecuencias:** el skill depende de que el instalador haya dejado el comando; si no está, dice que se lance `agent-kit-install.sh`.

## ADR-02 · El comando siempre abre una ventana nueva, y la abre Python

**Contexto:** Claude no puede enseñar una app de pantalla completa en su herramienta Bash, así que hay que abrirla fuera, y la lógica de abrir la ventana estaba duplicada en bash y en PowerShell.
**Decisión:** `agent-progress.sh <plan>` (`agent-progress.cmd` en Windows) abre siempre una ventana nueva desde `ventana.py` (Linux: `x-terminal-emulator`; Windows: `wt.exe -w new` o una consola nueva) y comprueba que la app arranca con un fichero que la app crea cuando ya está pintando, sin `pgrep` ni PowerShell. `--en-esta-terminal` la ejecuta en la terminal actual; sin entorno gráfico se hace eso solo, y sin terminal (la entrada o la salida no son una tty) se da un error con la orden a mano.
**Alternativas descartadas:** ejecutar por defecto en la terminal actual con una opción `--ventana` (se prefirió que el uso normal sea abrir la ventana); mantener dos lanzadores, bash y PowerShell, con la misma lógica (dos códigos que mantener iguales); probar una lista de terminales de Linux (gnome-terminal, konsole, kitty…: cada una pasa los argumentos a su manera y hay que probarlas todas); detectar el arranque con `pgrep` en Linux y `Get-CimInstance` en Windows (dos códigos y dependen del sistema); hacer oculta `--en-esta-terminal` (se documenta, porque es útil a quien lo quiera en su terminal).
**Consecuencias:** en Linux sin `x-terminal-emulator` (fuera de Debian y Ubuntu) no hay ventana y se cae a la terminal actual; los lanzadores solo eligen python; las funciones que construyen las órdenes son puras y se prueban sin abrir ventanas.

## ADR-03 · Rich va en un venv que crea el instalador, solo si falta o está roto

**Contexto:** Rich es la única dependencia que no trae Python y antes la instalaba el lanzador la primera vez que se usaba.
**Decisión:** `agent-kit-install` crea `${XDG_DATA_HOME:-~/.local/share}/agent-progress/venv` con `pip install -r agent-progress/lib/requirements.txt` cuando falta o su python no importa Rich; si no, no hace nada. Si falla, avisa y sigue. El comando nunca instala: usa el venv o, si no hay, un python del sistema con Rich, y si no, pide lanzar el instalador.
**Alternativas descartadas:** copiar Rich y sus dependencias en el repositorio (código de terceros que actualizar a mano); que lo cree el comando la primera vez (lo que se quería era que lo preparase el instalador); `pip install -U` en cada ejecución (red y tiempo en cada `git pull`, porque el instalador corre en el hook `post-merge`).
**Consecuencias:** en Debian y Ubuntu hace falta `python3-venv`, que el instalador instala con `apt` si hay que crear el venv (con `--update` no, porque nunca instala programas); Rich no se actualiza solo (se borra el venv y se relanza el instalador).

## ADR-04 · agent-progress se instala siempre, no es una aplicación opcional

**Contexto:** las apps del kit como human-markdown solo se instalan con su opción o si están en `agents.config.json`.
**Decisión:** el comando y su venv se instalan en cada ejecución del instalador, también con `--update`, sin opción ni entrada en el config.
**Alternativas descartadas:** `--agent-progress` como una aplicación más (el skill global `do-agent-progress` está siempre instalado y se quedaría sin comando que lanzar).
**Consecuencias:** cada máquina con el kit tiene el comando y su venv.

## ADR-05 · De herdr solo se usa `--panel`, y se toma solo de `HERDR_PANE_ID`

**Contexto:** los lanzadores sabían abrir agent-progress en un panel de herdr (`--herdr`) y pasar a la app el panel del agente para avisar si está bloqueado.
**Decisión:** el comando solo tiene `--panel`; si no se da y existe `HERDR_PANE_ID`, se usa ese, y a la ventana nueva se le pasan en su orden el panel y, si están definidas, `HERDR_SOCKET_PATH` y `HERDR_BIN_PATH`, porque algunas terminales no heredan el entorno. Las variables van como opciones de la app (la oculta `--variable CLAVE=VALOR`, que `progreso.py` copia a su entorno), el mismo mecanismo en Linux y en Windows.
**Alternativas descartadas:** mantener `--herdr` para abrir un panel (no se quiere); que el skill pase `--panel $HERDR_PANE_ID` (el skill tendría que saber de herdr); quitar herdr del todo (se pierde el aviso de agente bloqueado); pasar las variables con `env` en la orden de Linux (en Windows `wt.exe` puede no heredar el entorno y habría dos mecanismos).
**Consecuencias:** dentro de herdr agent-progress se abre en una ventana aparte, no en un panel.

## ADR-06 · Solo se siguen los enlaces a la carpeta del plan y sus subcarpetas, y no a otros planes

**Contexto:** un plan enlaza sus fases, pero también otros documentos: un plan que continúa otro lo cita con un enlace en su texto. Siguiendo cualquier enlace, las tareas de ese otro plan se sumaban a las barras y podían salir como la tarea actual. Pasa también dentro de una carpeta, cuando tiene varios planes y uno menciona al siguiente.
**Decisión:** `extraer.cargar` solo sigue un enlace si el fichero está en la carpeta del fichero raíz o en una subcarpeta, y no tiene `sources` en su cabecera YAML: según `do-plan`, las fases solo llevan `description`, así que un fichero con `sources` es otro plan. Tampoco sigue los planes de los que parte el fichero raíz (su `sources`).
**Alternativas descartadas:** seguir solo los ficheros con nombre de fase (`tareas-NNN.md`), que ata la app a esos nombres y deja fuera las partes con otro nombre; seguir solo los enlaces que están en un check o en una lista, que depende de cómo se redacte cada plan; pedir que los planes no enlacen a otros, que no se puede garantizar; no seguir los ficheros que tengan sus propias fases (`X-001.md`), que también depende de los nombres y no detecta un plan sin fases.
**Consecuencias:** las fases y partes de un plan tienen que estar en su carpeta y no llevar `sources`; lo demás no se cuenta. En el plan antiguo `2026-12-06-back-nestjs-puente-herdr`, ya aplicado, las fases lo llevan y sus tareas no salen.

## ADR-07 · Con un plan en el sandbox, `--sin-herdr` quita el estado del agente

**Contexto:** cuando el plan se aplica en el sandbox, agent-progress se lanza en local desde la sesión que lo encargó. En la VM no hay herdr, y `HERDR_PANE_ID` es el panel de esa sesión: se enseñaba el estado de un agente que no es el que aplica el plan.
**Decisión:** la opción `--sin-herdr` hace que no se mire `HERDR_PANE_ID` ni se enseñe la línea del agente. La ponen los skills (`do-agent-progress` y `do-plan-aplicar`) cuando el sitio es el sandbox.
**Alternativas descartadas:** conectar con el agente de la VM (es difícil y allí no hay herdr); que agent-progress detecte solo que el plan va en el sandbox (corre en local y tendría que saber de los sitios de los planes).
**Consecuencias:** en el sandbox agent-progress no avisa si el agente está bloqueado o parado: se ve en la ventana en la que se aplica. Quien lo lance a mano para un plan del sandbox tiene que poner la opción.

## ADR-08 · Los tiempos salen de los `.aplicado.json` del plan, con una fila por ejecución

**Contexto:** la hora a la que se lanza agent-progress no dice cuándo empezó el plan, y `planes.py` ya guarda las horas de cada sesión junto a él. Con solo la última, al acabar se veían los tiempos de reparar los tests y no los de aplicar el plan.
**Decisión:** se enseñan todas las sesiones de `.X.aplicado.json` y `X.aplicado.json`, de la más antigua a la más nueva. La última sin fin cuenta como en marcha: lo que lleva es la hora actual menos su inicio. Sin sesiones no se enseña nada.
**Alternativas descartadas:** usar la hora de lanzamiento si no hay sesiones (da una hora falsa); enseñar solo la última (la de reparar tapa la de aplicar); una fila con el total (no se quiere); enseñar solo las últimas (se quieren ver todas).
**Consecuencias:** agent-progress depende del formato de esos ficheros. Como no hay scroll, con muchas ejecuciones se puede cortar el final de la pantalla. Una última sesión que se cortó sin cerrarse sigue contando hasta que se abre otra o se cierra.

## ADR-09 · agent-progress solo depende del plan, de sus `.aplicado.json` y de herdr

**Contexto:** para enseñar más cosas es fácil hacer que llame a `planes.py`, a git o a los procesos del sistema, y entonces se rompe cuando cambia cualquiera de ellos.
**Decisión:** lo que enseña sale de los `.md` del plan, de su `.aplicado.json` y su temporal y, si se abre dentro de herdr, del estado del agente. No usa nada más, aparte de la hora del ordenador.
**Alternativas descartadas:** reutilizar las funciones de `planes.py` (lo ataría a un skill, y acaban el programa con un error si el fichero está a medio escribir).
**Consecuencias:** repite dos reglas de `planes.py`: sin `tipo` es de aplicar y sin `sitio` es local. Lo que no está en esos ficheros no se enseña: por ejemplo, no puede saber si una sesión abierta se ha cortado.
