---
description: Cómo se usa agent-sandbox a mano, sin /do-plan-aplicar - qué necesita la máquina, ejemplos de todas las órdenes (run, exec, answer, status, stop, list y setup), una sola ejecución por proyecto y cómo se para o se deja en marcha, --terminal y cómo se sale de cada agente, por qué con OpenCode hay que dar --model, las cuatro formas de contestar una pregunta, cómo se ve lo que ha cambiado el agente y cómo se renueva el login de Claude
---

# Usar agent-sandbox a mano

Lo normal es lanzarlo con `/do-plan-aplicar` ([Aplicar en el sandbox](/agents_wiki/planes/TEMA.md#aplicar-en-el-sandbox)). Esta
página es para usar `agent-sandbox.sh` directamente, desde una terminal o desde un programa. Antes hay que leer
[qué protege la VM y qué no](seguridad.md). Las opciones están en `run --help` y `exec --help`; lo que deja y los códigos de
salida, en el [contrato](contrato.md).

## Qué necesita la máquina

Linux x86_64, `/dev/kvm` con lectura y escritura, Docker Engine sin `sudo`, `sbx`, `git` y Python 3.10 o posterior. El
instalador del kit pone con `--agent-sandbox` lo que falte, y `agent-sandbox.sh setup` hace el resto
([los siete pasos](implementacion/TEMA.md)): la sesión de Docker, el login de Claude y la plantilla, unos 5 minutos y unos
5 GB en Docker y otros tantos en sbx.

El instalador de Docker no admite todas las distribuciones. Donde falle se instala a mano:

```bash
curl -fsSL https://get.docker.com | sudo SBX=1 sh    # docker y sbx
sudo usermod -aG kvm,docker $USER                    # y volver a iniciar sesión
```

`agent-sandbox.sh setup --check` dice si está todo, sin cambiar nada.

## Las órdenes

`<dir>` es la carpeta de resultados, la de `--output`: tiene que no existir o estar vacía.

```bash
agent-sandbox.sh run --output <dir> --prompt "..."   # lanza un prompt en una VM nueva
agent-sandbox.sh run --output <dir> --terminal       # abre el agente en la terminal, dentro de una VM nueva
agent-sandbox.sh exec --output <dir> -- <orden>      # ejecuta una orden, sin agente, en una VM nueva
agent-sandbox.sh answer <dir>                        # contesta la pregunta pendiente
agent-sandbox.sh status <dir>                        # enseña el estado
agent-sandbox.sh stop <dir>                          # para la ejecución: lo mismo que Ctrl+C en su terminal
agent-sandbox.sh list                                # lista las ejecuciones en marcha
agent-sandbox.sh setup                               # deja la máquina lista
```

Ejemplos:

```bash
agent-sandbox.sh run --output /tmp/r1 --prompt "Añade un test para la clase Factura"
agent-sandbox.sh run --output /tmp/r2 --prompt-file prompt.md --model sonnet --timeout 3600
agent-sandbox.sh run --output /tmp/r3 --agent opencode --model opencode/big-pickle --prompt "Explica este proyecto"
agent-sandbox.sh run --output /tmp/r4 --project ~/proyectos/api --prompt-file prompt.md \
    --answerer ./contesta.sh --wait 600
agent-sandbox.sh run --output /tmp/r5 --prompt "Arregla el fallo y haz un commit" --git rw
agent-sandbox.sh run --output /tmp/r6 --prompt-file prompt.md --no-ask --json-schema esquema.json \
    --no-user-config --skills ~/mi-programa/skills --mount /tmp/entradas
agent-sandbox.sh run --output /tmp/r7 --terminal --prompt "Léete el proyecto y dime cómo se arranca"
agent-sandbox.sh run --output /tmp/r8 --prompt "Añade el filtro por fecha" \
    --then-prompt "Pasa los tests y arregla lo que falle"
agent-sandbox.sh exec --output /tmp/v1 -- ./mvnw test
agent-sandbox.sh exec --output /tmp/v2 --project ~/proyectos/api --timeout 900 -- \
    sh -c 'pnpm install --frozen-lockfile && pnpm test'
```

- **Con OpenCode se da siempre `--model`.** Sin él puede elegir un modelo de OpenRouter para el que la VM no tiene clave, y el
  primer mensaje falla con un 401 ([lo medido](comportamiento.md#el-tui-de-opencode-en-la-vm)).
- **Una ejecución por proyecto.** Otro `run` o `exec` en la misma carpeta, en una que la contiene o en una de dentro sale con 6
  (`busy`). Para ir en paralelo, un worktree para cada uno ([ADR-10](ADR.md#adr-10--busy-es-por-carpeta-de-proyecto-no-por-repositorio)).
- **Parar.** Ctrl+C, `stop` o cerrar la ventana recogen el gasto, escriben `result.json` y borran la VM. Un segundo Ctrl+C la
  borra sin recoger el gasto. Lo que haya cambiado en el proyecto se queda.
- **Dejarlo en marcha al cerrar la ventana**: se lanza con `nohup`.

## `--terminal`

Abre el TUI del agente dentro de la VM, para trabajar uno mismo con él. Las teclas llegan al agente, no a `agent-sandbox.sh`.
Para salir, y que se recoja el gasto y se borre la VM:

- **Claude**: `/exit` o doble Ctrl+C.
- **OpenCode**: `/exit`, Ctrl+D o Ctrl+C con la entrada vacía. Si hay texto escrito, el primer Ctrl+C solo lo borra.

También vale `stop` desde otra terminal o cerrar la ventana. El gasto suma todas las conversaciones que se abran; cuándo
puede faltar, en el [contrato](contrato.md#run---terminal).

## Contestar una pregunta

Si el agente pregunta, la ejecución espera. Vale la primera respuesta que llegue
([el detalle](contrato.md#questions)):

- en la terminal del `run`, con el número de la opción o texto libre;
- con `agent-sandbox.sh answer <dir>` desde otra terminal;
- con la orden de `--answerer`, que recibe la pregunta por la entrada estándar;
- escribiendo `questions/NNN.answer.json`, [sin pisar](contrato.md#cómo-se-escribe-una-respuesta).

Con `--no-ask` no pregunta y decide él. Con `--wait <segundos>`, decide él si nadie contesta a tiempo. Sin ninguna de las dos
se espera sin límite, hasta `--timeout` o hasta pararlo: sin terminal ni `--answerer`, solo la desbloquea `answer` o un
fichero.

## Ver lo que ha cambiado

Lo que cambia el agente está en el proyecto, no en la carpeta de resultados:

```bash
git status              # los ficheros cambiados, nuevos y borrados
git diff                # los cambios; los ficheros nuevos no salen aquí
git status --ignored    # también los que ignora .gitignore
```

Sale mezclado con lo que hubiera sin commitear, así que conviene commitear antes de lanzarlo o usar un worktree. En una
carpeta sin git no hay forma de verlo. Con `--git rw`, `git diff <git_commit>`, el commit inicial que da `result.json`, enseña
todo lo que ha cambiado en los ficheros versionados, commiteado o no.

Hay que revisarlo **antes de usarlo**: [por qué](seguridad.md#lo-que-no-protege).

## Renovar el login de Claude

El login caduca: lo dicen `setup` y `setup --check`, y `run` falla con un error de autenticación. `agent-sandbox.sh setup`, en
una terminal, ofrece renovarlo. A mano, abriendo Claude en un sandbox de usar y tirar:

```bash
cd "$(mktemp -d)" && sbx run claude --name agent-sandbox-login --rm
```

Dentro se escribe `/login`, se entra en el navegador y se sale con `/exit`.
