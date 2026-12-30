---
name: k-human-markdown
description: Escribe especificaciones (spec.md) en el formato estricto de human-markdown y levanta human-markdown, la app en el navegador donde una persona las revisa y pide cambios. Cargar SIEMPRE antes de escribir, empezar o cambiar una especificación o un spec.md (aunque no se nombre human-markdown), porque spec.md tiene un formato propio con bloques que no se puede adivinar. Usar también cuando se trabaja en un spec.md (o design.md) que una persona tiene que revisar, para regenerar spec.json y abrirle la revisión, y cuando llega un mensaje que empieza por «[human-markdown]» (una petición de cambio hecha desde la app).
---

# human-markdown

human-markdown es una app en el navegador donde la **persona** revisa la especificación que tú escribes en
`spec.md`: recorre las pantallas, flujos, datos y reglas, marca lo que ha revisado y pide cambios sobre un artefacto
concreto. Cada petición te llega a ti como un prompt que empieza por `[human-markdown]`.

- El **markdown es la fuente de verdad**: cambias `spec.md`, nunca `spec.json` (ni el HTML) a mano.
- Un comando (`build`) convierte `spec.md` en `spec.json`, el que lee la app. Otro (`start`) levanta la app para que
  la persona revise; otro (`stop`) la para.
- `spec.json` también guarda lo que hace la persona (lo revisado, los pendientes, las posiciones). `build` lo conserva;
  por eso no se borra ni se edita.

Las órdenes de este skill son de bash: en Windows, lánzalas con la herramienta Bash (Git Bash), no con PowerShell.

Este skill es solo para quien **usa** human-markdown. El desarrollo de la app del kit (código, compilación, hook de
git) es otro skill (`do-human-markdown-desarrollar`) que va en `.claude/skills` del propio kit.

## Qué hay que saber

Cuando se está creando una especificación (`spec.md`), se carga este skill porque la especificación **sigue el formato
de human-markdown**: así la persona puede verla en la app web y modificarla desde ella. Tú siempre ejecutas la orden
`human-markdown.sh`:

```bash
human-markdown.sh build --spec <carpeta>/spec.json                              # spec.md → spec.json: comprueba que la especificación es válida
human-markdown.sh start --spec <carpeta>/spec.json --panel "$HERDR_PANE_ID"     # levanta el servidor e imprime la URL
human-markdown.sh stop  --spec <carpeta>/spec.json                              # lo para, solo si se te pide
```

- `build`: tras cada cambio en `spec.md`, hasta que pase.
- `start`: al **acabar** la especificación (cuando `build` pasa), y le dices a la persona cómo verla: abre la URL que
  imprime `start` en el navegador, recorre ahí la especificación y desde la app te pide los cambios.
- `stop`: solo cuando la persona te lo pida.

## Escribir `spec.md`

`spec.md` no es markdown libre: es markdown con **bloques con tipo** (```` ```entidad ````, ```` ```accion ````,
```` ```caso-uso ````, ```` ```wireframe ````…) y una sintaxis estricta que `build` comprueba. No la adivines:

- **Antes de escribir o cambiar `spec.md`, lee [`references/formato.md`](references/formato.md) entero**: la
  estructura del documento, los identificadores, los nueve bloques con sus atributos y los cinco tipos de regla.
- Para una especificación nueva, **parte de [`references/ejemplo-spec.md`](references/ejemplo-spec.md)**, una
  especificación completa que `build` acepta: misma estructura, mismas secciones y mismos bloques, con el contenido
  del proyecto.
- Escribe todo lo que haga falta para entender qué se construye, también lo obvio (que un campo es requerido va en su línea y,
  en la operación, es una `VAL` con su mensaje). Lo que decidas sin preguntar va como supuesto (`S-nn`) y lo que no puedas decidir, como
  pregunta abierta (`Q-nn`).
- Tras cada cambio, `build` (paso 1 del flujo) hasta que pase. Sus errores dicen la línea y qué se esperaba.
- Si la especificación es un **plan de `/do-plan`** (se está planificando o va en la carpeta de planes), sigue
  además «La especificación como plan de `/do-plan`» de `formato.md`: se llama `spec.md`, su cabecera lleva
  `description` y `sources` junto a `proyecto` y `modulo`, y añade las secciones del esqueleto del plan.

## Requisitos

El CLI es la orden `human-markdown.sh`, que deja instalada `agent-kit-install.sh --human-markdown` (con la app ya compilada) y se lanza
desde cualquier carpeta:

```bash
human-markdown.sh <comando> ...
```

Si no encuentra la orden, la persona tiene que lanzar `agent-kit-install.sh --human-markdown`; si dice que no está la app,
`agent-kit-install.sh --update`.
En Windows, `agent-kit-install` deja en `%USERPROFILE%\.local\bin` `human-markdown.cmd`, para PowerShell y cmd, y el
enlace `human-markdown.sh` para Git Bash, que es con el que se lanzan las órdenes de este skill; se instala con
`agent-kit-install --human-markdown` (en Linux, `agent-kit-install.sh --human-markdown`).
Necesita `node` 20 o posterior y `herdr`, que instala el mismo instalador si faltan (en Windows, `herdr` va a mano).

## Tu panel de herdr

Las peticiones llegan a **tu propio panel** de herdr, y se lo das a `start` con `--panel`. Es opcional, pero
**sin él la app arranca y se puede revisar, y las peticiones al agente no funcionan** (dan 409 y la persona no puede
pedirte cambios desde la app): pásalo siempre que sepas tu panel. herdr pone su id en la
variable de entorno `HERDR_PANE_ID` (por ejemplo `w12:p1`):

```bash
echo "$HERDR_PANE_ID"
herdr agent get "$HERDR_PANE_ID"    # solo lectura: debe salir un agente (no "agent_not_found")
```

Si la variable está vacía (no estás en herdr), mira `herdr agent list` (solo lectura) y busca el panel con
`"agent":"claude"` cuyo `cwd` sea tu carpeta de trabajo; si no hay forma de saberlo con certeza, pregunta a la persona.
Con un panel inexistente o sin agente, `herdr agent get` sale con código 1 y `agent_not_found`.
No uses nunca `herdr agent prompt` para probar: manda un prompt de verdad a ese agente.

## Flujo

### 1. Generar `spec.json` tras cada cambio en `spec.md`

```bash
human-markdown.sh build --spec <carpeta>/spec.json
```

Lee `spec.md` de la misma carpeta que el `spec.json` indicado (en los proyectos suele ser `spec/spec.json`). Imprime
`spec.json generado` y sale con 0. Si falla, sale con 1 y cuenta los errores por `stderr`, uno por línea y con la
forma `spec.md:<línea>: <mensaje>`: corrige `spec.md` en esas líneas y repite `build` hasta que pase. `build` es
estricto: falla con bloques o atributos desconocidos.

### 2. Levantar la app al acabar la especificación, para que la persona la revise

```bash
human-markdown.sh start --spec <carpeta>/spec.json --panel "$HERDR_PANE_ID"
```

`spec.json` tiene que existir (haz `build` antes). Si todo va bien, imprime **la URL** (`http://127.0.0.1:3000/`) y
vuelve enseguida, dejando el servidor en segundo plano. **Dale esa URL a la persona** para que la abra en su navegador.
`start` escribe junto al `spec.json` los ficheros `.human-markdown.json` (PID, puerto y URL) y el log del
servidor; no los edites ni los borres.

Si falla (código 1, mensaje por `stderr`):

- `Ya está arrancado en <url>`: ya hay un servidor para ese `spec.json`; usa esa URL (o haz `stop` y `start`).
- `El puerto N está ocupado; usa --port`: añade `--port <otro puerto libre>`.
- `No existe .../index.html: compila el front`: la instalación está incompleta; la persona tiene que volver a lanzar
  `agent-kit-install.sh --update`.
- `No existe <spec.json>: ejecuta antes build`.
- `El panel X no existe o no tiene ningún agente` (lo dice el servidor al arrancar, en las últimas líneas del log que
  trae `start`): el panel no es el tuyo; revisa el apartado «Tu panel de herdr».
- `El servidor no ha respondido...` o `ha terminado al arrancar`: el mensaje trae las últimas líneas del log.

Mientras esté levantada, **la app se actualiza sola** cuando cambia `spec.json`: no hay que reiniciarla tras un `build`.

### 3. Cuando llega una petición `[human-markdown]`

La persona la ha escrito en la app sobre un artefacto concreto. Llega como un mensaje de cuatro líneas (lo que pide puede
seguir en más líneas):

```
[human-markdown] Petición de cambio desde «<título>» (<url>)
Fuente de verdad: spec/spec.md. Cambia solo lo afectado en el markdown y regenera el HTML; no edites el HTML.
Dónde: vista «<vista>» › <artefacto> › ...
Petición: <lo que pide>
```

- Cambia en `spec.md` **solo lo afectado** por la petición (la línea «Dónde» dice qué artefacto es, de fuera a dentro; si
  solo trae la vista, la petición es sobre la vista).
- Ejecuta `build` (paso 1); en la petición, «regenera el HTML» significa esto. La app se actualiza sola.
- Si lo que pide no está claro o implica suponer algo, pregúntalo antes de inventar; lo que supongas déjalo escrito
  como supuesto en el `spec.md`.
- **No marques nada como revisado**: eso lo hace solo la persona en la app.

### 4. Parar la app cuando se pida

```bash
human-markdown.sh stop --spec <carpeta>/spec.json
```

Para el servidor y borra `.human-markdown.json` (el log se queda). Imprime `parado` (o `no estaba arrancado`, y sale con 0 igualmente).
Solo cuando la persona te lo pida; si no, déjalo levantado.
