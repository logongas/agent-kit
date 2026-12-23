---
description: Por qué agent-sandbox es una pieza independiente de la Software Factory, el git de solo lectura por defecto y --git rw para que el agente haga commits con hooks y configuración protegidos, las preguntas de Claude en modo SDK, la red de todo internet menos la local, la plantilla propia, el primer plano obligatorio, la foto de changes.patch en un repositorio aparte, las preguntas como ficheros donde gana la primera respuesta, el registro de ejecuciones (un fichero por ejecución con flock y la huérfana detectada por su vigilante), busy por carpeta de proyecto y no por repositorio, stop con un segundo SIGTERM y sin matar nunca al vigilante, OpenCode con opencode serve y su API HTTP (servidor en primer plano en un sbx exec largo), las preguntas de OpenCode que se contestan siempre (cancelar el form es el último recurso), la cuota de OpenCode reconocida por reglas sobre su error, agent-sandbox como aplicación de la máquina que no se guarda en agents.config.json y que se instala también con la Software Factory, un setup que solo cambia lo que es suyo y pregunta antes de borrar o de abrir algo, setup --check que comprueba sin cambiar nada, exec en su propio módulo, --skills con --no-user-config, --no-ask el solo lectura dentro de una carpeta con escritura como barrera contra accidentes y no de seguridad y Claude sin tareas en segundo plano, run --terminal que abre el TUI de Claude en la terminal y renuncia al modo SDK, y la VM sin los hooks de sbx son como son, y qué se descartó.
---

# Decisiones de agent-sandbox

Cada decisión lleva un número `ADR-NN` correlativo que no se reutiliza.

## ADR-01 · agent-sandbox es una pieza independiente de la Software Factory

**Contexto:** ejecutar un agente en una VM aislada de sbx sirve a la Software Factory, pero también desde cualquier
otro sitio (una consola mientras se programa, un plan por implementar), donde hace falta poder contestar sus
preguntas, guardar su conversación y usar OpenCode además de Claude Code.
**Decisión:** agent-sandbox vive en su carpeta `/agent-sandbox/`, en Python 3.10+ sin dependencias y con un
lanzador bash, sin código del Engine. Se usa solo, y quien lo use (la Software Factory, un script, una
persona) lo hace por su línea de órdenes y por su carpeta de resultados, que es el contrato
([contrato](contrato.md)).
**Alternativas descartadas:** que fuera código del Engine de la Software Factory (acoplaría esta pieza a Go, a sus
capas y a su bucle de issues, y tendría que seguir sus cambios); ampliar la propia Software Factory (seguiría
atada a su bucle y no se podría usar desde otro sitio).
**Consecuencias:** no comparte código con la Software Factory, que lanza sus agentes por la línea de órdenes y lee la
carpeta de resultados ([el adaptador](../software-factory/integraciones/agentsandbox/agentsandbox.md)). La carpeta
tiene que seguir siendo estable, por eso todos sus JSON llevan `schema_version`.

## ADR-02 · El git del agente es de solo lectura salvo que se pida otra cosa

**Contexto:** con el proyecto montado en vivo, un agente con todos los permisos puede cambiar el
repositorio real: commits, ramas, stash. Quien lanza el prompt es quien decide qué entra en el repositorio.
**Decisión:** por defecto (`--git ro`) el `.git` del proyecto se monta `:ro` en la VM. En un worktree, `.git` es un
fichero que apunta al `.git` del repositorio principal (fuera de la carpeta del proyecto): se montan `:ro` el
fichero y el `.git` del repositorio principal (`git rev-parse --git-common-dir`). El agente lee la historia (`log`,
`diff`, `show`...) y `commit`, `branch`, `switch -c` y `stash` fallan con «Read-only file system»
(medido, ver [comportamiento](comportamiento.md#montajes-de-solo-lectura)). Quien quiera que el agente haga commits
lo pide con `--git rw` ([ADR-17](#adr-17----git-rw-deja-que-el-agente-haga-commits-con-los-hooks-y-la-configuración-de-git-protegidos)).
**Alternativas descartadas:** pedirle en el prompt que no haga commits (nada lo impide); dejarle commitear por
defecto, con la identidad de la persona o con un autor propio (el control de git es de quien lanza); montar solo el
`.git` del repositorio principal en un worktree (si el agente cambiara el fichero `.git` del worktree lo rompería en
el host).
**Consecuencias:** sin `--git rw` el agente no puede guardar su trabajo en git: lo que cambia queda en los ficheros
del proyecto y quien lanza lo revisa y lo commitea. El `:ro` de un `.git` que está dentro del proyecto solo lo
impone la VM, y un agente con `sudo` en ella puede quitarlo: es una barrera contra accidentes
([ADR-21](#adr-21--el-solo-lectura-dentro-de-una-carpeta-con-escritura-es-una-barrera-contra-accidentes-no-de-seguridad)).
Si no se encuentra el `.git` del repositorio principal de un worktree, la ejecución no arranca (`infra_error`) en
vez de montar de menos.

## ADR-03 · Las preguntas de Claude van en modo SDK, desde el host

**Contexto:** el agente tiene que poder preguntar en vez de inventarse la respuesta. `claude -p` normal no
ofrece la herramienta `AskUserQuestion` (no sale en el evento `init`), y `--tools default,AskUserQuestion`
tampoco cambia eso: un hook `PreToolUse` sobre ella nunca saltaría.
**Decisión:** Claude se lanza en modo SDK, `claude -p --input-format stream-json --output-format stream-json
--verbose --permission-prompt-tool stdio`, desde el host por las tuberías de `sbx exec -i`. El prompt entra
por stdin como mensaje `user`. Con `--dangerously-skip-permissions` dentro de la VM, el único
`control_request` que llega al host es el de `AskUserQuestion`, que el host contesta por stdin sin que la
sesión se corte: con la respuesta de quien conteste ([ADR-08](#adr-08--las-preguntas-son-ficheros-y-gana-la-primera-respuesta))
o, si nadie contesta a tiempo con `--wait`, con un `deny` que dice al agente que decida él. Con `--no-ask`
ese `deny` es inmediato ([ADR-20](#adr-20--con---no-ask-toda-pregunta-se-rechaza-y-decide-el-agente)).
**Alternativas descartadas:** un hook `PreToolUse` (la herramienta no se ofrece, probado); `--tools
default,AskUserQuestion` (tampoco, probado); una herramienta MCP propia (más piezas y sin probar, cuando el modo SDK ya
funciona).
**Consecuencias:** no hace falta nada dentro de la VM salvo `claude`. El host tiene que leer stdout sin
parar y mantener `sbx exec` vivo mientras el agente espera (probado con esperas de 12 minutos). Tras el
`result` hay que cerrar stdin o `claude` no sale.
Con `--terminal` no hay modo SDK ([ADR-25](#adr-25--run---terminal-abre-el-tui-de-claude-en-la-terminal-y-renuncia-al-modo-sdk)).

## ADR-04 · La red es todo internet menos la red local, con `deny` por sandbox

**Contexto:** el agente tiene que poder instalar paquetes, bajar imágenes y consultar GitHub. Con `sbx policy
allow network --sandbox <n> "**"` llega a todo, incluida la red local y los puertos de la máquina real
(`host.docker.internal:3000` respondía 200: es el `localhost:3000` del host).
**Decisión:** por sandbox, `allow **` y un `deny` de las redes privadas, de la local y de los alias del host:
`10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`, `127.0.0.0/8`, `169.254.0.0/16`, `100.64.0.0/10`,
`fc00::/7`, `fe80::/10`, `::1/128`, `host.docker.internal`, `gateway.docker.internal` y `localhost`
(`DENIED_NETWORKS` en `/agent-sandbox/lib/agent_sandbox/vm.py`). Dentro no hay credenciales de GitHub: `run` y
`exec` exigen que sbx no tenga el secreto global `github` (su proxy lo pondría en las peticiones de todos los
sandboxes) y lanzan el agente, o la orden, con `env -u GH_TOKEN`.
**Alternativas descartadas:** `allow **` sin más (llega a la red local y a la máquina real); una red sin
GitHub o con una lista de hosts (el agente instala y consulta lo que haga falta); fiarse de que `GH_TOKEN`
no autentica (se quita igual).
**Consecuencias:** hay que actualizar la lista si aparece otro rango o alias que apunte a la máquina real.
Las reglas son de cada sandbox y se quitan con él.

## ADR-05 · La plantilla de la VM es propia y la construye `setup`

**Contexto:** las imágenes de serie de sbx no llevan lo que un agente necesita para programar sin pedir
nada (Maven con su caché, Angular, Playwright, clientes de bases de datos...), y la de Claude no trae
OpenCode: con `-t` esa imagen y `sbx create opencode` no hay `opencode`.
**Decisión:** una imagen propia, `agent-sandbox:latest`, construida desde `/agent-sandbox/lib/template/Dockerfile`
(parte de `docker/sandbox-templates:claude-code`) por `agent-sandbox.sh setup` con `docker build --pull
--no-cache`, `docker image save` y `sbx template load`. Se vuelve a lanzar
`setup` para actualizarla. Lleva lo que dice [la página de la plantilla](implementacion/TEMA.md) del tema.
Si falta, `run` falla con `infra_error` y dice que se lance `setup`.
**Alternativas descartadas:** los agentes de serie de sbx sin plantilla (faltan herramientas y OpenCode no
va en la imagen de Claude); una plantilla mínima (se prefirió «cuanto más mejor», para que el agente no
pierda tiempo instalando); construirla con caché (cada construcción tiene que traer las últimas versiones de
Claude, OpenCode, Node, las CLI y Spring Boot).
**Consecuencias:** `setup` tarda unos 5 minutos y la plantilla pesa unos 5 GB en sbx y otros 5 en
Docker (cifras en [comportamiento](comportamiento.md#la-plantilla)). Hay que lanzarlo una vez por máquina
antes del primer `run` y de vez en cuando para actualizar.

## ADR-06 · `run` siempre va en primer plano

**Contexto:** se pensó en un segundo plano (`-d`), en `status -f` para seguir una ejecución y en `--json`
para leer el resultado por la salida estándar.
**Decisión:** `run` siempre va en primer plano: quien lanza (una persona o la Software Factory) sigue el
progreso y contestará las preguntas desde esa misma terminal. No hay `-d`, `status -f` ni `--json`; quien
quiera el resultado lee `<output>/result.json`.
**Alternativas descartadas:** `-d` con un vigilante aparte (`systemd-run` u otro): sin `-d` no hace falta y
añade una pieza; `--json` por stdout (mezclaría el resultado con el progreso y con las preguntas, y el
fichero ya es el contrato).
**Consecuencias:** si se cierra la terminal o se reinicia la máquina, la ejecución queda a medias (huérfana): no se
trata SIGHUP, y la limpia quien mire el registro después ([ADR-09](#adr-09--el-registro-de-ejecuciones-es-un-fichero-por-ejecución-y-la-huérfana-se-detecta-por-su-vigilante)).
Solo se tratan SIGINT y SIGTERM ([las señales de `Execution`](implementacion/execution.md#ctrlc-y-las-señales)).

## ADR-07 · La foto de changes.patch en un repositorio aparte

**Contexto:** `changes.patch` tiene que decir qué cambió el agente, y el proyecto puede traer ya cambios sin
commitear que no son suyos. Hay que comparar el proyecto al empezar con el proyecto al acabar, y también cuando la
carpeta no es git. La foto no puede ensuciar el `.git` del proyecto: quien lanza decide qué entra en él
([ADR-02](#adr-02--el-git-del-agente-es-de-solo-lectura-salvo-que-se-pida-otra-cosa)).
**Decisión:** antes de crear la VM se saca una foto del proyecto en un `git init --bare` propio de la ejecución,
fuera del proyecto (en `${XDG_STATE_HOME:-~/.local/state}/agent-sandbox/snapshots/`), con `objects/info/alternates`
hacia los objetos del proyecto si es git y con un índice propio; al acabar se hace otra igual y el patch es la
diferencia entre las dos. Los objetos nuevos se escriben siempre en el repositorio aparte, que se borra al acabar.
Vale también sin git: la misma foto sin `alternates`.
**Alternativas descartadas:** partir de `HEAD` (no incluye los cambios sin commitear que había al empezar: el patch
los mezclaría con los del agente); escribir los objetos en el `.git` del proyecto (lo ensucia con objetos que nadie
pidió); un patch solo con git (no valdría en una carpeta sin
git).
**Consecuencias:** la foto no lee la configuración local del proyecto (`.git/config`) ni incluye un fichero ya
commiteado que coincida con `.gitignore`: los límites están en [la foto](implementacion/foto.md#límites-conocidos). Una
ejecución que muera sin borrar su foto deja una carpeta en `snapshots/`, con la fecha y el pid en el nombre, que
borra la limpieza de una ejecución huérfana si ese pid ya no vive. Si la foto falla, la ejecución sigue sin patch en
vez de tumbarse.

## ADR-08 · Las preguntas son ficheros y gana la primera respuesta

**Contexto:** el agente pregunta cuando nadie mira, y puede contestar una persona (en la terminal de `run` o desde
otra con `answer`), un programa (otro modelo, la Software Factory) o nadie. Todos tienen que poder
contestar sin hablar con el proceso que vigila la ejecución, y si dos contestan a la vez no puede valer una mezcla
ni perderse en silencio la primera.
**Decisión:** cada pregunta es `questions/NNN.question.json` y se contesta escribiendo `NNN.answer.json`, quien sea
([contrato](contrato.md#questions)). La respuesta se escribe en un temporal cuyo nombre no acaba en `.answer.json` y
se publica **sin pisar**, con `link` o `mv -n`, nunca con `rename`: gana la primera y a las demás se les dice que ya
está contestada y no escriben nada. Quién contesta, en este orden: el `--answerer` (una orden de shell en el host,
con la pregunta por stdin y un límite fijo de 5 minutos), la persona en la terminal si la hay y, siempre vigilados
cada 0,5 s, los ficheros. El `--answerer` corre en su propio grupo de procesos, que se mata cuando vence el límite,
cuando otra vía contesta la pregunta o cuando la ejecución acaba. La ejecución no termina al preguntar: se queda en
`waiting_answer`, en la misma sesión, hasta que llega una respuesta, vence `--wait` (respuesta `wait_expired`: el
agente decide y lo dice; con OpenCode, [ADR-13](#adr-13--las-preguntas-de-opencode-se-contestan-siempre-y-cancelar-el-form-es-el-último-recurso)), vence `--timeout` o se para.
**Alternativas descartadas:** terminar la ejecución al preguntar y reanudarla después (el modo SDK deja al agente
esperando en la misma sesión, probado hasta 12 minutos, así que no hace falta reanudar nada); `rename` para publicar (pisaría la primera: con dos respuestas a la vez, el fichero acabaría con la
última y no con la que ya ganó); un `--answerer-timeout` configurable, o que solo lo limite `--wait` (un límite
fijo de 5 minutos basta, y sin `--wait` un answerer colgado dejaría la pregunta bloqueada para siempre).
**Consecuencias:** quien escriba el fichero a mano tiene que seguir el protocolo del contrato. Un fichero de
respuesta no válido no cuenta y no bloquea la pregunta para siempre: se anota y, al publicar, se aparta si tiene más
de 2 segundos. En un sistema de ficheros sin enlaces duros se publica con creación exclusiva, que no pisa pero no es
atómica ([preguntas](implementacion/preguntas.md#publicar-sin-pisar)). La respuesta que gana no se vuelve a tocar,
y por eso las respuestas son lo único del contrato que no se escribe con un `os.replace`.

## ADR-09 · El registro de ejecuciones es un fichero por ejecución y la huérfana se detecta por su vigilante

**Contexto:** `status`, `stop` y `list` se lanzan desde otra terminal y la carpeta de resultados puede estar en
cualquier sitio, así que hace falta un lugar de la máquina donde estén apuntadas las ejecuciones en marcha. Además,
dos `run` a la vez en el mismo proyecto tienen que decidir quién gana, y el vigilante de una ejecución puede morir sin
limpiar nada (se cierra la terminal, se reinicia la máquina, un SIGKILL), dejando una VM viva y una carpeta de
resultados sin `result.json`.
**Decisión:** un registro en `${XDG_STATE_HOME:-~/.local/state}/agent-sandbox/`: un fichero por ejecución,
`runs/<sha1 de la carpeta de resultados>.json` (con su proyecto, su agente, el nombre de su VM y el `pid` y el
`pid_start` de su vigilante), protegido por un `flock` exclusivo sobre `registry.lock` que se tiene al comprobar `busy`,
apuntar, quitar y limpiar ([el registro](implementacion/registro.md)). Una ejecución es huérfana si su vigilante, el
proceso con ese `pid` **y** ese `pid_start`, ya no vive (un zombi cuenta como muerto), y la limpia quien mire el
registro después (`run`, `list`, `status`, `stop`): borra su VM, deja `result.json` con `infra_error` y el
`status.json` final, borra las fotos de su pid y quita la entrada. Dos detalles que no se deducen del código:
- `sandbox` vale `null` hasta que `Execution` genera el nombre de la VM, porque la entrada se apunta antes de crear
  `--output` y de construir la `Execution`; el nombre se escribe antes de `sbx create`, así que una VM que existe
  siempre está en el registro y una huérfana sabe qué borrar.
- Si el borrado de la VM de una huérfana falla por algo distinto de «no existe» (sbx caído), la entrada **se queda**
  para reintentarlo, pero no cuenta como viva: ni ocupa el proyecto ni sale en `list` como en marcha.
**Alternativas descartadas:** detectar las huérfanas solo mirando `sbx ls` (dice qué VM hay, pero no de qué carpeta de
resultados son ni si su vigilante vive: una VM de un `run` que está arrancando se confundiría con un resto); mirar
solo el `pid` del vigilante (se reutiliza: una huérfana parecería viva); un vigilante aparte con `systemd-run` o un
demonio que limpie (sin `-d` no hace falta, [ADR-06](#adr-06--run-siempre-va-en-primer-plano), y es otra pieza que
instalar); un único fichero con todas las ejecuciones (cualquier `run` y cualquier orden reescribirían el mismo
fichero); quitar la entrada aunque no se pueda borrar la VM (su nombre se perdería y la VM quedaría de resto sin
dueño).
**Consecuencias:** nadie limpia por su cuenta: una huérfana se queda como está hasta que alguien mire el registro. El
registro es de esta máquina y de este `XDG_STATE_HOME`: con otro, o desde otra máquina, no se ven las ejecuciones (las
pruebas lo usan a propósito). Los `sandbox` de `sbx ls` que no están en ninguna entrada son restos y `list` los
avisa. El `flock` no es reentrante y el cerrojo es global de la máquina: nunca se tiene mientras corre un agente,
pero sí mientras se borran las VM de las huérfanas, así que un sbx lento retrasa a los demás.

## ADR-10 · `busy` es por carpeta de proyecto, no por repositorio

**Contexto:** el proyecto se monta en la VM en vivo. Dos ejecuciones sobre el mismo árbol de ficheros se pisarían, y el
`changes.patch` de cada una recogería también lo que cambió la otra. Pero un mismo repositorio puede tener varios
worktrees, cada uno su carpeta, y trabajar en varios a la vez es para lo que están.
**Decisión:** un `run` o un `exec` es `busy` (código 6, sin tocar `--output`) si otra ejecución tiene el mismo proyecto, uno que lo
contiene o uno dentro de él, o la misma carpeta de resultados. Las rutas son las reales (`realpath`) y se comparan por
componentes (`/a/foo` no contiene `/a/foobar`). Dos worktrees hermanos del mismo repositorio se dejan correr a la vez.
**Alternativas descartadas:** bloquear por repositorio (`git rev-parse --git-common-dir`), que impediría trabajar en dos
worktrees a la vez; dejar correr todas y avisar (el solapamiento de ficheros se resuelve peor después que antes);
comparar las rutas como texto (`/a/foo` y `/a/foobar`, un enlace simbólico y su destino).
**Consecuencias:** quien lanza varias ejecuciones en paralelo sobre un repositorio tiene que usar un worktree por
ejecución (el mensaje de `busy` lo dice). Dos worktrees comparten el `.git` del repositorio principal: por defecto
el agente solo lo ve de lectura ([ADR-02](#adr-02--el-git-del-agente-es-de-solo-lectura-salvo-que-se-pida-otra-cosa)),
pero con `--git rw` las dos ejecuciones escriben en él y `busy` no lo impide.

## ADR-11 · `stop` manda un segundo SIGTERM y, si el vigilante no responde, cierra la ejecución sin matarlo

**Contexto:** `stop` tiene que dejar la ejecución parada y no puede dejar un proyecto en `busy` para siempre si el
vigilante está colgado. Pero matar a la fuerza al vigilante deja la recogida de la conversación sin hacer y lo que
estuviera haciendo a medias.
**Decisión:** `stop` manda SIGTERM **solo al pid** del vigilante (el de la entrada del registro, comprobado con su
`pid_start` justo antes; sin `killpg`) y espera hasta 2 minutos a que aparezca `result.json` y 5 s más a que deje su
`status.json` y quite su entrada. Si a los 2 minutos sigue vivo, le manda un **segundo SIGTERM** (que para el vigilante
significa «salta la recogida y borra la VM ya», [`Execution`](implementacion/execution.md#ctrlc-y-las-señales)) y espera 15 s
más. Si aun así no responde, borra la VM, cierra la ejecución como una huérfana pero con `stopped` y **quita su entrada
del registro aunque el vigilante siga vivo**, avisando de ello. Nunca se manda SIGKILL.
**Alternativas descartadas:** SIGKILL al vigilante tras un plazo (se pierde la recogida y se mata a un proceso que puede estar solo
lento); señalar al grupo de procesos (alcanza a procesos que no son
del vigilante si el pid se reutilizó); esperar sin límite (un vigilante colgado dejaría el proyecto en `busy` para
siempre, que es lo que `stop` tiene que arreglar); dejar la entrada mientras el vigilante viva.
**Consecuencias:** el vigilante podría revivir y escribir su `result.json` después del de `stop`: los dos dicen
`stopped` (el suyo, por el SIGTERM que ya recibió) y se escriben de forma atómica, así que lo peor es que gane el suyo,
más completo; su `release()` de la entrada es idempotente. Solo si ya iba a acabar con otro estado (`completed` justo
entonces) puede pisar el de `stop`. Con la entrada quitada, el proyecto queda libre aunque el proceso siga.

## ADR-12 · OpenCode se lanza con `opencode serve` y se le habla por su API HTTP

**Contexto:** OpenCode tiene una herramienta `question`, pero `opencode run` la cancela sola, también con `--server`
(«This non-interactive run cannot ask the user questions…»): el agente decide sin preguntar. Hace falta poder preguntar, y la
conversación y las métricas hay que recogerlas antes de borrar la VM.
**Decisión:** dentro de la VM, `opencode serve --hostname 127.0.0.1 --port 4096` **en primer plano en un `sbx exec` largo**,
con `OPENCODE_CONFIG_CONTENT` (permisos en `allow`) y una contraseña generada por agent-sandbox en cada ejecución. El host le
habla por su API con un `sbx exec <n> curl --noproxy '*'` por petición (sin publicar puertos), lee los eventos con un `curl
-N` a `/api/event` en otro `sbx exec` largo y recoge la conversación por la misma API (export, mensajes y sesiones hijas) con el
servidor todavía vivo ([OpenCode por dentro](implementacion/opencode.md)).
**Alternativas descartadas:** `opencode run` (cancela las preguntas, probado); lanzar el servidor en segundo plano con
`nohup … &` (sbx para la VM 30 s después de que se desconecte la última sesión `exec` y se llevaría el servidor por delante,
probado: [comportamiento](comportamiento.md#la-vm-se-para-sola)); publicar un puerto de la VM en el host (no hace falta con `curl`
por `sbx exec` y abriría el servidor a la máquina real; no se probó); dejar que el servidor genere la contraseña y leerla de su
salida (sin `OPENCODE_SERVER_PASSWORD` la imprime por stdout; generarla aquí no depende de eso); confiar en el `timeout` del
servidor para el `--timeout` de agent-sandbox (si el servidor muere se pierde la API y no se puede recoger: el límite lo vigila
el host con `interrupt`, y el `timeout` de dentro es solo un colchón de 15 minutos más).
**Consecuencias:** cada petición cuesta unos 0,45 s (un `sbx exec`). La contraseña va en la línea de órdenes de cada `curl`, es
decir, en el `ps` del host mientras dura; no se guarda en ningún fichero. El servidor tiene que seguir vivo hasta recoger, así
que se para con `shutdown()` después de `collect()` y antes de borrar la VM. Parte de la API es `/api/experimental/…` (el
export) y puede cambiar entre versiones de OpenCode: vale la que instala la plantilla, y si la recogida falla queda anotado en
`error` sin cambiar el estado.

## ADR-13 · Las preguntas de OpenCode se contestan siempre y cancelar el form es el último recurso

**Contexto:** un form de pregunta de OpenCode se puede contestar o cancelar. Con Claude, lo que hay que decirle al agente cuando
nadie contesta a tiempo (`wait_expired`) o la pregunta no se puede atender es un rechazo (`deny`) y la sesión sigue. En OpenCode
se pensó en cancelar el form para lo mismo.
**Decisión:** a todo form se le da una respuesta. Con `wait_expired` o una pregunta que no se puede atender, la respuesta es el
texto de «decide tú» como respuesta libre de cada campo (en los multiselect, un array con él). **El form no se cancela** salvo
como último recurso: si una respuesta falla se reintenta 3 veces, después se prueba con el «decide tú» y, si tampoco, se marca
`questions_supported: false`, se anota un `question_not_supported` y solo entonces se cancela. Si la API de forms no existe
(404, 405 o 501 en una prueba previa), `questions_supported` es `false` y decide el agente
([las preguntas de OpenCode](implementacion/opencode-preguntas.md)).
**Alternativas descartadas:** cancelar el form para `wait_expired` (medido: cancelarlo **termina el turno entero** del agente,
`outcome: interrupted`, así que no puede seguir ni decir lo que decide); dejar la ejecución esperando una respuesta que no puede
llegar (la cancelación, aunque corte el turno, la deja acabar).
**Consecuencias:** el agente recibe «decide tú» como si fuera una respuesta de la persona, no como un rechazo: depende de que
entienda el texto. La cancelación es el único camino que acaba un turno de OpenCode a la fuerza, y deja la ejecución en
`failed` (una sesión interrumpida sin que lo pida agent-sandbox es un fallo). `questions_supported` solo puede ser `false` con
OpenCode.

## ADR-14 · La cuota agotada de OpenCode se reconoce por reglas sobre su error

**Contexto:** `quota_exhausted` va aparte para que quien lanza pueda esperar y reintentar. Con Claude lo dice su `result`.
OpenCode da un `error.type` de texto libre y ningún campo de cuota, y **no se ha podido provocar una cuota agotada de verdad**
(los modelos gratis no la dan y no hay credenciales de pago): los tipos de cuota se conocen por el binario.
**Decisión:** una sesión `failed` es `quota_exhausted` si su `error` cumple alguna de estas reglas: su `type` es de la lista
(`provider.free-limit`, `provider.go-limit`, `provider.budget-limit`, `provider.model-budget-limit`, `provider.quota`,
`provider.chatgpt-limit`, `provider.chatgpt-workspace-limit`), su `status` es 402, o es un 429 de un tipo que no es
`provider.rate-limit` cuyo mensaje o cuerpo hablan de cuota, créditos o facturación. Cualquier otro error es `failed`
(`/agent-sandbox/lib/agent_sandbox/opencode.py`, `is_quota_error`).
**Alternativas descartadas:** solo la lista de tipos (el binario puede traer otros y un 402 o un 429 de un proveedor con otro
tipo se confundiría con un fallo); todo 429 es cuota (suele ser un `rate-limit` transitorio que OpenCode reintenta solo, y quien
lanza esperaría para nada); ninguna cuota con OpenCode (quien lanza no podría distinguirla).
**Consecuencias:** solo está probada con errores simulados en los tests. Si aparece una cuota real con otro tipo, se añade a la
lista. Un `provider.rate-limit` que se agota sigue siendo `failed`.

## ADR-15 · agent-sandbox es una aplicación de la máquina y no se guarda en `agents.config.json`

**Contexto:** el instalador del kit tiene dos aplicaciones más, human-markdown y la Software Factory, que se piden con
`--con-*` y se guardan en `aplicaciones` del `agents.config.json` del proyecto, para que quien lo clone en otra máquina
las instale. agent-sandbox también se instala con `--con-agent-sandbox`, pero lo que lleva (el comando, sbx, la
plantilla, los logins) es de la máquina de la persona y no de ningún proyecto: se lanza sobre cualquier carpeta con
`--project`. Solo funciona en Linux x86_64.
**Decisión:** `--con-agent-sandbox` enlaza `agent-sandbox.sh` en `~/.local/bin` y **nunca** apunta `agent-sandbox` en
el config. Si alguien lo pone a mano en `aplicaciones`, el instalador lo instala igual, avisa de que «es de la máquina,
no del proyecto» y lo quita del fichero; en una máquina que no lo admite (Windows u otra que no sea Linux x86_64) no lo
instala y también lo quita. Una vez instalado (su lanzador apunta al kit) se sigue actualizando solo, también con
`--solo-global` y con el hook `post-merge`, como las otras dos
([el instalador](implementacion/instalador.md)).
**Alternativas descartadas:** guardarlo como las otras dos, que es lo que decía la especificación original (haría que
un proyecto declarase una herramienta que no es suya, y su instalación se pediría en cada máquina donde se clone,
también en las que no la admiten).
**Consecuencias:** quien clona un proyecto en otra máquina pide `--con-agent-sandbox` (salvo que el proyecto lleve la
Software Factory, que lo instala, ADR-23) y lanza `setup` él mismo; el config del proyecto no dice si se usa
agent-sandbox con él. `aplicaciones` solo admite `human-markdown` y `software-factory`.

## ADR-16 · `setup` no toca lo que es de toda la máquina y pregunta antes de borrar o de abrir algo

**Contexto:** `setup` encuentra cosas que arreglar y algunas se podrían arreglar sin preguntar: el daemon de sbx que
pide reiniciarse, el secreto `github`, los sandboxes que quedaron sin ejecución. Pero sbx es de toda la máquina: lo
comparten otros proyectos y la Software Factory.
**Decisión:** `setup` dice qué hay que hacer y la orden exacta, y solo hace lo que es suyo y la persona ha aceptado:
- **El daemon** no se reinicia: `sbx daemon restart` para todos los sandboxes en marcha de la máquina, también los de
  otros proyectos y los de la Software Factory. Se da la orden.
- **El secreto `github`** no se quita: es un ✗ con `sbx secret rm github --force`.
- **El login de Claude** solo se lanza con terminal y tras preguntar (por defecto sí): es una sesión interactiva de la
  persona.
- **Los restos** (`agent-sandbox-*` sin ejecución) solo se borran con terminal y tras preguntar (por defecto sí), y solo
  los que siguen siendo restos después de la pregunta. Sin terminal se listan.
- **La plantilla** se construye sin preguntar si falta (sin ella `run` no funciona); si ya está, se pregunta si se
  reconstruye, y por defecto no (tarda unos 5 minutos y baja unos 5 GB).
**Alternativas descartadas:** arreglarlo todo sin preguntar (reiniciar el daemon o borrar sandboxes por error afectaría a
trabajo ajeno a agent-sandbox); solo diagnosticar (el login y la plantilla son lo que hay que hacer una vez por máquina
y `setup` es donde se espera hacerlo).
**Consecuencias:** sin terminal `setup` solo diagnostica y, si falta el login de Claude, deja un ✗ (no se puede
ofrecer). Los restos y las huérfanas pendientes son un aviso (`!`) y no cuentan para el código de salida, porque no
impiden usar `run`; sí cuentan los requisitos, el daemon, el secreto `github`, el login y la plantilla
([setup](implementacion/setup.md)).

## ADR-17 · `--git rw` deja que el agente haga commits, con los hooks y la configuración de git protegidos

**Contexto:** ADR-02 deja el git de solo lectura para que quien lanza decida qué se commitea, pero hay quien quiere
que los commits los haga el agente: la Software Factory trabaja con agentes que commitean en la rama del issue. Abrir
el `.git` entero dejaría además que el agente escribiera un hook o una configuración que después ejecuta el git de la
máquina real.
**Decisión:** `--git rw`, en `run` y en `exec`, monta con escritura el `.git` del proyecto (y, en un worktree, el git
común). Encima se vuelve a montar `:ro` lo que el git del host ejecuta o lee como configuración: `hooks`, `config` y
`config.worktree` (también los de los submódulos), el `commondir` de los worktrees y el fichero `.git` de un worktree
([la VM](implementacion/vm.md#con---git-rw)). La VM recibe la identidad de git de la persona, porque no trae ninguna y
`git commit` fallaría. `--project` tiene que ser la raíz del repositorio o del worktree. `result.json` da
`git_commit_end` y `commits`. La VM sigue sin credenciales, así que el agente no puede hacer push.
**Alternativas descartadas:** que quien lanza aplique `changes.patch` y haga los commits (obliga a cambiar el modelo
de quien quiere agentes que commiteen); montar el `.git` entero con escritura (un hook del agente se ejecutaría en el
host); inventar una identidad si la persona no la tiene (se avisa y no se configura); admitir una subcarpeta del
repositorio (la VM no vería ningún `.git` y no se diría).
**Consecuencias:** el agente puede cambiar de rama y reescribir o borrar commits y ramas: quien lanza lo comprueba
con `commits` y la ascendencia de `git_commit_end`. En la VM falla lo que escribe la configuración (`git config`,
`git branch -u`, `git remote add`). La protección de `hooks` y `config` es limitada
([ADR-21](#adr-21--el-solo-lectura-dentro-de-una-carpeta-con-escritura-es-una-barrera-contra-accidentes-no-de-seguridad)).
El git del host lee después un repositorio en el que el agente ha escrito: al listar los commits se desactivan las
firmas (para no ejecutar un `gpg.program` configurado) y las referencias `replace`.

## ADR-18 · `exec` ejecuta una orden en una VM limpia, en un módulo aparte de `run`

**Contexto:** hace falta ejecutar una orden que no es un agente (la verificación de un proyecto) con el mismo
aislamiento que un agente. `Execution` está atada al agente: foto, conversación, transcript y `changes.patch`.
**Decisión:** `exec` reutiliza la creación y el borrado de la VM, el registro y `busy`, `status.json` y las señales
(la base `SignalGuard`, que comparte con `Execution`), pero tiene su propio módulo, `exec_cmd.py`, sin foto ni
transcript ni nada de la persona. La salida va a `exec.log` y `result.json` usa los mismos estados y códigos que
`run` ([`exec`](implementacion/exec.md)).
**Alternativas descartadas:** generalizar `Execution` con un tipo (llenaba de ramas un flujo que ya distingue Claude
de OpenCode); que un agente lance la orden (gasta tokens y no es determinista).
**Consecuencias:** `status`, `stop` y `list` valen igual para `exec`. Lo que la orden cambia en el proyecto se queda,
sin `changes.patch`, y con `--git rw` no se listan los commits.

## ADR-19 · `--skills` y `--no-user-config` dan una VM sin nada de la persona

**Contexto:** `run` monta por defecto los skills, los agentes y el `CLAUDE.md` de la persona. Un programa que lanza
agentes puede querer que vean solo sus propios skills.
**Decisión:** `--no-user-config` no monta `~/.claude/{skills,agents}` ni los destinos de los enlaces de `.claude/`
del proyecto que caen fuera de él, ni añade el `CLAUDE.md` de la persona. `--skills DIR` (repetible, solo con la
anterior) monta `:ro`, como `~/.claude/skills` de la VM, una carpeta temporal del host con la **copia** de las
entradas de cada `DIR`.
**Alternativas descartadas:** montar cada carpeta en otra ruta y decírselo a Claude (depende de opciones de Claude no
comprobadas); enlaces en vez de copias (sus destinos no se ven dentro de la VM); sumar `--skills` a lo de la persona
(no se pueden montar dos carpetas en `~/.claude/skills`).
**Consecuencias:** `--skills` sin `--no-user-config` es un error de uso. Lo que se cambie en una carpeta durante la
ejecución no se ve. Dos entradas con el mismo nombre en dos carpetas son un error, también los ficheros sueltos: en
este kit, `skills/java` y `skills/nestjs` chocan por su `AGENTS.md`.

## ADR-20 · Con `--no-ask` toda pregunta se rechaza y decide el agente

**Contexto:** ADR-03 deja preguntar al agente. Un programa que lo lanza sin nadie delante no quiere preguntas, y sin
terminal ni `--answerer` la ejecución espera un fichero hasta el timeout.
**Decisión:** con `--no-ask` toda pregunta se rechaza al momento con el mismo texto que una vencida («decide tú»), sin
fichero en `questions/` y sin contar en `questions` ni en `waiting_ms`. Claude conserva la herramienta
`AskUserQuestion` y se le contesta `deny` a su `control_request`; con OpenCode va por la ruta de la pregunta que no
se puede hacer. No se admite junto a `--answerer` ni a `--wait`.
**Alternativas descartadas:** `--disallowedTools AskUserQuestion` (probado: Haiku buscó la herramienta, no decidió y
dejó la salida estructurada vacía, [comportamiento](comportamiento.md#cortar-askuserquestion-en-modo-sdk));
`--wait 1` (cuenta cada pregunta y suma tiempo de espera).
**Consecuencias:** con Claude las preguntas rechazadas salen en `permission_denials` y `questions_supported` sigue
en `true`. Con OpenCode `questions_supported` queda en `false` y el transcript lleva `question_not_supported`.

## ADR-21 · El solo lectura dentro de una carpeta con escritura es una barrera contra accidentes, no de seguridad

**Contexto:** algunas rutas se montan `:ro` dentro de una carpeta con escritura: el `.git` del proyecto, sus `hooks`
y `config` con `--git rw`, y `--output` o `--mount` si caen dentro del proyecto. Ese `:ro` solo lo impone la VM, y el
usuario del agente tiene `sudo` en ella: puede quitar el montaje y escribir en el host (medido en una VM real). Fuera
de toda carpeta con escritura lo impone el host. Hay además huecos que no necesitan `sudo`: con `--git rw`, un
`.git/config` que el host reescribe durante la ejecución vuelve a ser escribible y un `.git/commondir` nuevo no se
puede proteger; con y sin él, los ficheros `.git` de los submódulos en el árbol de trabajo no se protegen
([comportamiento](comportamiento.md#montajes-de-solo-lectura)).
**Decisión:** se documenta y no se refuerza. `run --help`, `exec --help`,
[`docs/AGENT-SANDBOX.md`](/docs/AGENT-SANDBOX.md) y el README dicen que evita accidentes, no a quien quiera saltárselo.
**Alternativas descartadas:** comprobar al acabar que `hooks`, `config`, `commondir` y los ficheros `.git` no han
cambiado y restaurarlos; que la VM trabaje en un clon desechable y los commits se traigan con `git fetch` (cambia
cómo trabaja la VM con git).
**Consecuencias:** un hook o una configuración que escriba el agente se ejecuta después en el host y no sale en
`changes.patch`. Quien no se fíe del agente (porque va a leer contenido de terceros, por ejemplo) lo lanza sobre un
clon que pueda tirar, no se fía después de su `.git` y no usa `--git rw` sobre su repositorio. Lo que de verdad tiene
que ser de solo lectura se pone fuera del proyecto.

## ADR-22 · `setup --check` comprueba sin cambiar nada

**Contexto:** un programa que usa agent-sandbox (la Software Factory) quiere saber al arrancar si la máquina está
lista. `setup` es interactivo: lanza el login de Claude y construye la plantilla.
**Decisión:** `setup --check` hace las mismas comprobaciones sin cambiar nada. Sale con 0 si todo está, y con 1 y la
lista de lo que falta si no.
**Alternativas descartadas:**
- *Que quien llama compruebe la máquina por su cuenta*: duplicaba las comprobaciones y se desfasaba con la
  plantilla.

**Consecuencias:** lo que `setup` arreglaría solo se dice. Los restos de sandboxes y las ejecuciones huérfanas no
cuentan para el código: se avisan y se quedan como estaban, y el registro se lee sin cerrojo y sin purgar
([`setup --check`](implementacion/setup.md#setup---check)).

## ADR-23 · `--con-factory` instala también agent-sandbox

**Contexto:** la Software Factory lanza sus agentes con `agent-sandbox.sh`.
**Decisión:** pedir la Software Factory (`--con-factory` o `software-factory` en el config) instala también
agent-sandbox, y con la SF ya instalada se instala sin pedirlo. Como siempre, agent-sandbox no se guarda en
`agents.config.json` (ADR-15).
**Alternativas descartadas:**
- *Que el instalador no lo instale y la SF solo avise*: la SF no funciona sin agent-sandbox.


## ADR-24 · Claude se lanza sin tareas en segundo plano

**Contexto:** en modo SDK, Claude lanza los subagentes en segundo plano si el modelo no pide lo contrario, y es el
modelo quien lo decide en cada llamada. Con un subagente en segundo plano, el principal hace una de dos cosas, y
ninguna sirve en agent-sandbox: espera con un `sleep` largo (`sleep 600; echo ok`), que no se interrumpe cuando
acaba el subagente (en un plan real se perdían de 4 a 8 minutos por tarea), o acaba su turno, y el `result` de ese
turno hace que el `Runner` cierre stdin y mate a Claude a los `EXIT_GRACE_S` (60 s), con el subagente a medias y la
ejecución como `completed` ([comportamiento](comportamiento.md#subagentes-en-segundo-plano-en-modo-sdk)).
**Decisión:** Claude se lanza con `CLAUDE_CODE_DISABLE_BACKGROUND_TASKS=1`. La herramienta `Agent` deja de ofrecer
`run_in_background` y los subagentes y Bash van siempre en primer plano. Varios `Agent` en un mismo mensaje siguen
yendo en paralelo.
**Alternativas descartadas:**
- *Pedirlo en el prompt de sistema* (`--append-system-prompt`): funcionó en las pruebas, pero es una instrucción, y
  el problema venía justo de una decisión del modelo con mucho contexto.
- *Cambiarlo en cada skill* (`run_in_background: false` en `do-plan-aplicar`...): no cubre los demás skills ni lo que
  lance la Software Factory.
- *Que el `Runner` no dé por acabada la ejecución mientras haya tareas en segundo plano* (los eventos
  `background_tasks_changed`): permitiría al principal recoger los subagentes según acaban, pero hay que decidir
  cuándo ha acabado de verdad y cómo encaja con `--timeout` y las paradas. Se deja para cuando haga falta.

**Consecuencias:** el principal no puede hacer otra cosa mientras trabajan sus subagentes ni recoger sus resultados
según acaban: espera a todos los de un mismo mensaje. Una orden de Bash de más de 10 minutos (el máximo de la
herramienta) falla en vez de pasar a segundo plano. OpenCode no cambia.
Con `--terminal` no se aplica ([ADR-25](#adr-25--run---terminal-abre-el-tui-de-claude-en-la-terminal-y-renuncia-al-modo-sdk)): su motivo es del modo SDK.

## ADR-25 · `run --terminal` abre el TUI de Claude en la terminal y renuncia al modo SDK

**Contexto:** a veces una persona quiere trabajar con el agente de forma interactiva, con el aislamiento de la VM y lo
que deja `run` al acabar (`changes.patch`, `transcript.jsonl`, `result.json`). El modo SDK
([ADR-03](#adr-03--las-preguntas-de-claude-van-en-modo-sdk-desde-el-host)) va por tuberías y no tiene pantalla.
**Decisión:** con `--terminal`, `run` lanza `sbx --no-input exec -it -w <proyecto> <vm> env -u GH_TOKEN claude
--dangerously-skip-permissions [--model <m>] [<prompt>]` heredando la terminal de la persona, sin sesión nueva. El
prompt es opcional (sin él no hay `prompt.md`). Solo con Claude, y exige que stdin y stdout sean una terminal. Son error
de uso `--agent opencode`, `--answerer`, `--wait`, `--no-ask`, `--json-schema` y `--timeout`. Sin
`CLAUDE_CODE_DISABLE_BACKGROUND_TASKS` ([ADR-24](#adr-24--claude-se-lanza-sin-tareas-en-segundo-plano) es del modo
SDK). El estado sale del código de `claude` (0 → `completed`, otro → `failed`) y `stop` termina el `sbx exec` hijo
(no el grupo, que es el del vigilante). La recogida, el transcript, `changes.patch`, el registro y el borrado de la VM
son los de siempre.
**Alternativas descartadas:** un timeout por defecto (cortaría a la persona a mitad); `prompt.md` vacío sin prompt (no
se distingue de un prompt vacío); OpenCode en modo terminal (va por su API, ADR-12; se deja para cuando haga falta);
lanzarlo sin terminal (sbx daría su propio error o el TUI se vería mal); llamarlo `--interactive` (se confunde con el
`-i` del modo SDK); matar el `sbx exec` con `killpg` (sin sesión nueva comparte grupo con el vigilante).
**Consecuencias:** sin evento `result` no hay coste, `final_message`, `structured_output`, turnos ni tokens del
`result` en `result.json` (quedan a `null`), ni `native/claude-stream.jsonl`, ni preguntas en `questions/`, y
`progress.log` solo tiene el inicio y el fin. El Ctrl+C de la persona va a Claude por el pty (la terminal está en modo
raw), no al vigilante: se sale con `/exit` o doble Ctrl+C, y se para desde otra terminal con `stop`. La Software
Factory no lo usa.

## ADR-26 · La VM se crea sin los hooks de sbx

**Contexto:** al crear la VM, el kit de sbx escribe `~/.claude/settings.json` con `hooks` y `statusLine` que llaman a
`/usr/local/bin/sbx-claude-hook`, que no existe en la plantilla. En modo SDK fallan sin que se vea; en el TUI
([ADR-25](#adr-25--run---terminal-abre-el-tui-de-claude-en-la-terminal-y-renuncia-al-modo-sdk)) sale «hook failed»
tras cada mensaje.
**Decisión:** tras crear la VM se quitan esas dos claves del fichero, en los dos modos. El resto del fichero y el MCP
`mcp-gateway` de `~/.claude.json` se dejan.
**Alternativas descartadas:** `--settings '{"disableAllHooks":true}'` (desactiva también los hooks del proyecto);
`--strict-mcp-config` para quitar `mcp-gateway` (ningún MCP de `sbx mcp` llegaría al agente, y su aviso de
autenticación sale solo a veces y no impide trabajar).
**Consecuencias:** si una versión de sbx cambia esos hooks o el binario aparece en la imagen base, hay que revisar
esta decisión.
