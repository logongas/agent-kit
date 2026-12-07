---
name: human-markdown
description: Levanta human-markdown, la app en el navegador donde una persona revisa una especificación (spec.md) y pide cambios. Usar cuando se trabaja en un spec.md (o design.md) que una persona tiene que revisar, para regenerar spec.json y abrirle la revisión, y cuando llega un mensaje que empieza por «[human-markdown]» (una petición de cambio hecha desde la app).
---

# human-markdown

human-markdown es una app en el navegador donde la **persona** revisa la especificación que tú escribes en
`spec.md`: recorre las pantallas, flujos, datos y reglas, marca lo que ha revisado y pide cambios sobre una pieza
concreta. Cada petición te llega a ti como un prompt que empieza por `[human-markdown]`.

- El **markdown es la fuente de verdad**: cambias `spec.md`, nunca `spec.json` (ni el HTML) a mano.
- Un comando (`build`) convierte `spec.md` en `spec.json`, el que lee la app. Otro (`start`) levanta la app para que
  la persona revise; otro (`stop`) la para.
- `spec.json` también guarda lo que hace la persona (lo revisado, los pendientes, las posiciones). `build` lo conserva;
  por eso no se borra ni se edita.

## Requisitos

El CLI es la orden `human-markdown`, que deja instalada `agent-kit-install.sh` (con la app ya compilada) y se lanza
desde cualquier carpeta:

```bash
human-markdown <comando> ...
```

Si dice que no encuentra la orden o que no está la app, la persona tiene que lanzar `agent-kit-install.sh --solo-global`.
Necesita `node` 20 o posterior y `herdr`.

## Tu panel de herdr

Las peticiones llegan a **tu propio panel** de herdr, y `start` lo necesita (`--panel`). herdr pone su id en la
variable de entorno `HERDR_PANE_ID` (por ejemplo `w12:p1`):

```bash
echo "$HERDR_PANE_ID"
herdr agent get "$HERDR_PANE_ID"    # solo lectura: debe salir "agent":"claude"
```

Si la variable está vacía (no estás en herdr), mira `herdr agent list` (solo lectura) y busca el panel con
`"agent":"claude"` cuyo `cwd` sea tu carpeta de trabajo; si no hay forma de saberlo con certeza, pregunta a la persona.
Con un panel inexistente o sin agente, `herdr agent get` sale con código 1 y `agent_not_found`.
No uses nunca `herdr agent prompt` para probar: manda un prompt de verdad a ese agente.

## Flujo

### 1. Generar `spec.json` tras cada cambio en `spec.md`

```bash
human-markdown build --spec <carpeta>/spec.json
```

Lee `spec.md` de la misma carpeta que el `spec.json` indicado (en los proyectos suele ser `spec/spec.json`). Imprime
`spec.json generado` y sale con 0. Si falla, sale con 1 y cuenta los errores por `stderr`, uno por línea y con la
forma `spec.md:<línea>: <mensaje>`: corrige `spec.md` en esas líneas y repite `build` hasta que pase. `build` es
estricto: falla con bloques o atributos desconocidos.

### 2. Levantar la app para que la persona revise

```bash
human-markdown start --spec <carpeta>/spec.json --panel "$HERDR_PANE_ID"
```

`spec.json` tiene que existir (haz `build` antes). Si todo va bien, imprime **la URL** (`http://127.0.0.1:3000/`) y
vuelve enseguida, dejando el servidor en segundo plano. **Dale esa URL a la persona** para que la abra en su navegador.
`start` escribe junto al `spec.json` los ficheros `.human-markdown.json` (PID, puerto, URL y token) y el log del
servidor; no los edites ni los borres.

Si falla (código 1, mensaje por `stderr`):

- `Ya está arrancado en <url>`: ya hay un servidor para ese `spec.json`; usa esa URL (o haz `stop` y `start`).
- `El puerto N está ocupado; usa --port`: añade `--port <otro puerto libre>`.
- `No existe .../index.html: compila el front`: la instalación está incompleta; la persona tiene que volver a lanzar
  `agent-kit-install.sh --solo-global`.
- `No existe <spec.json>: ejecuta antes build`.
- `El panel X no existe o no tiene ningún agente` / `...tiene el agente Y, no claude`: el panel no es el tuyo;
  revisa el apartado «Tu panel de herdr».
- `El servidor no ha respondido...` o `ha terminado al arrancar`: el mensaje trae las últimas líneas del log.

Mientras esté levantada, **la app se actualiza sola** cuando cambia `spec.json`: no hay que reiniciarla tras un `build`.

### 3. Cuando llega una petición `[human-markdown]`

La persona la ha escrito en la app sobre una pieza concreta. Llega como un mensaje de cuatro líneas:

```
[human-markdown] Petición de cambio desde «<título>» (<url>)
Fuente de verdad: spec/spec.md. Cambia solo lo afectado en el markdown y regenera el HTML; no edites el HTML.
Dónde: vista «<vista>» › <pieza> › ...
Petición: <lo que pide>
```

- Cambia en `spec.md` **solo lo afectado** por la petición (la línea «Dónde» dice qué pieza es).
- Ejecuta `build` (paso 1); en la petición, «regenera el HTML» significa esto. La app se actualiza sola.
- Si lo que pide no está claro o implica suponer algo, pregúntalo antes de inventar; lo que supongas déjalo escrito
  como supuesto en el `spec.md`.
- **No marques nada como revisado**: eso lo hace solo la persona en la app.

### 4. Parar la app al acabar

```bash
human-markdown stop --spec <carpeta>/spec.json
```

Para el servidor y borra `.human-markdown.json` (el log se queda). Imprime `parado` (o `no estaba arrancado`, y sale con 0 igualmente).
Hazlo cuando la persona dé la revisión por terminada o cuando acabes la sesión; no dejes servidores sueltos.
