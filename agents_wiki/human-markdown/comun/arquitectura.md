---
description: Qué partes tiene el proyecto, con qué tecnología está hecha cada una, cómo se relacionan con herdr, cómo usa Claude el back (el skill k-human-markdown, start, build y stop), cómo se instala y se compila (la app compilada en git, el hook pre-commit, el instalador del kit y los lanzadores human-markdown.sh y human-markdown.cmd), cómo se genera spec.json, cómo se entera el front de que cambia, cómo se guarda lo que hace la persona, cómo llega una petición al agente, cómo sirve el back el front en un solo puerto y cómo se protege la API con un token, y los comandos para instalar las dependencias, compilar y probar el front y el back
---

# Arquitectura

```
Front (Angular) ──HTTP──▶ Back (NestJS) ──herdr agent prompt <panel> "<texto>"──▶ Agente (Claude Code en herdr)
```

| Parte | Tecnología | Qué hace |
|-------|------------|----------|
| Front | Angular 22 | La app que usa la persona en el navegador: enseña la especificación, guarda lo revisado y manda las peticiones de cambio |
| Back  | Node.js con NestJS 12 | Envía prompts al agente a través de herdr y obtiene el JSON con la información que enseña el front |

El navegador no puede ejecutar órdenes, por eso el back hace de puente entre el front y herdr.

**Un solo puerto.** El front compilado lo sirve el propio back, en el mismo puerto que la API
(`http://127.0.0.1:3000/`): no hay un segundo servidor, ni CORS, ni proxy. El front se compila en
`back/public/browser` y el back lo sirve desde ahí (ver [Cómo se sirve el front](#cómo-se-sirve-el-front)).

Lo técnico de cada parte va en su carpeta de la wiki: `front/` y `back/`. El front está en
[front/arquitectura.md](../front/arquitectura.md) y el back en
[back/arquitectura.md](../back/arquitectura.md).

## Cómo usa Claude el back

Quien maneja el back es el agente, no la persona: levanta el servidor cuando lo necesita, edita
`spec.md`, regenera `spec.json` y lo para, todo con los comandos de `back/dist/cli.js`, que lanza con la orden `human-markdown.sh`. La persona
solo mira el navegador, revisa y pide cambios.

```
Claude ──start / build / stop──▶ comandos del back (node back/dist/cli.js)
Claude ──edita──▶ spec.md ──build──▶ spec.json
Front ──GET /api/spec/version cada 2 s──▶ Back ──▶ versión de spec.json
Front ──si cambió: GET /api/spec.json──▶ Back
Front ──PATCH /api/vista──▶ Back ──escribe la vista en spec.json──▶ (lock + escritura atómica)
Front ──POST /api/Peticion──▶ Back ──herdr agent prompt <panel> "<texto>"──▶ Claude
```

El flujo normal es **`start` → `build` (las veces que haga falta, mientras se edita `spec.md`) →
`stop`**:

- `start --spec <spec.json> [--panel <id>] [--port N]` comprueba que el `spec.json` existe, que el
  puerto está libre y que el front está compilado; lanza el back en segundo plano pasándole la
  configuración como argumentos (el token lo genera el servidor, no `start`), espera a que responda
  a `GET /`, escribe `.human-markdown.json` junto al `spec.json` (con `pid`, `port` y `url`) y
  **imprime la URL**, que es la que abre la persona. Con `--panel`, es el servidor quien comprueba
  al arrancar que el panel de herdr tiene un agente, y si no sale con error. La salida del servidor
  queda en `.human-markdown.log`.
- `build` no necesita que el servidor esté arrancado; si lo está, el front ve el cambio por
  su polling (ver [Cómo se entera el front de los cambios](#cómo-se-entera-el-front-de-los-cambios)).
- `stop --spec <spec.json>` lee `.human-markdown.json`, para el servidor por su PID y borra el
  fichero. Si no había nada arrancado, lo dice y sale sin error.

Los pasos de cada comando, sus mensajes y sus códigos de salida están en
[Comandos](../back/cli.md); el fichero de estado, en [back/arquitectura.md](../back/arquitectura.md)
y el [Glosario del back](../back/glosario.md).

### El skill `k-human-markdown`

Claude no sabe por sí solo que existe human-markdown; se lo dice el skill
[`skills/global/k-human-markdown/SKILL.md`](/skills/global/k-human-markdown/SKILL.md), que le explica qué es la app,
cuándo usarla (al trabajar en un `spec.md` que una persona tiene que revisar y al recibir un mensaje
que empieza por `[human-markdown]`) y el flujo `build` → `start` (dar la URL a la persona) →
atender las peticiones → `stop` (solo cuando la persona lo pide), con qué hacer ante los errores de cada comando. También le enseña a
escribir `spec.md`: su [`references/formato.md`](/skills/global/k-human-markdown/references/formato.md) es la
sintaxis que acepta `build` (sacada del parser y de las validaciones) y
[`references/ejemplo-spec.md`](/skills/global/k-human-markdown/references/ejemplo-spec.md) es un enlace al
fixture `banco-cuentas/spec.md` de los tests, para que el ejemplo no se quede desfasado. Si cambia el parser,
hay que cambiar `formato.md`. Dos cosas del
skill no salen de los comandos:

- **El panel propio.** `--panel` es opcional en `start`, pero sin él las peticiones al agente no
  funcionan (dan 409), así que Claude lo pasa siempre, tomándolo de la variable de entorno
  `HERDR_PANE_ID` que pone herdr y comprobándolo con `herdr agent get` (solo lectura). Nunca usa
  `herdr agent prompt` para probar: mandaría un prompt de verdad al agente.
- **Las peticiones.** Al recibir una petición cambia solo lo afectado de `spec.md` y ejecuta `build`;
  no marca nada como revisado, porque eso solo lo hace la persona.

El skill vive en el kit, en `skills/global/`, y el instalador del kit (`lib/agent-kit-install.py`) lo enlaza en
`~/.claude/skills` como los demás globales. Llama al CLI con la orden `human-markdown.sh`, no por una
ruta, así que funciona desde cualquier carpeta de trabajo y en cualquier ordenador (ver
[Cómo se instala y se compila](#cómo-se-instala-y-se-compila)).

## Cómo se instala y se compila

No hay releases ni nada que publicar: la app compilada está en el repositorio, en
[`human-markdown/lib/app/`](/human-markdown/lib/app/), así que quien instala o actualiza el kit no compila ni
descarga nada (ADR-01 de [comun/ADR.md](ADR.md)).

- **Qué hay en `lib/app/`.** `back/{dist,public,schema}` y las dependencias de producción del back. Son
  solo de JavaScript, así que valen en cualquier ordenador con `node` 20 o posterior. No se edita a
  mano: la escribe [`lib/compilar-app`](/human-markdown/lib/compilar-app), que compila el front y el
  back y pasa los tests del back; si algo falla, no la toca.
- **Cuándo se compila.** El hook [`lib/pre-commit`](/human-markdown/lib/pre-commit), al commitear en
  la rama principal cambios de `back/` o `front/`, compila lo que está en el índice, pasa los tests del
  back y mete `lib/app/` en el mismo commit; si algo falla, no hay commit. En las demás ramas no hace nada. No se lanza en un `git pull` ni en un
  `git rebase`: si después de uno `lib/app/` se queda atrás, se lanza `lib/compilar-app` a mano y se
  commitea.
- **Instalación.** El instalador del kit (`lib/agent-kit-install.py`) solo instala human-markdown si se
  pide (con `--human-markdown`, con `--all` o al preguntarlo) o si lo lleva el config del proyecto: instala
  `node` y `herdr` si faltan (en Windows, `herdr` va a mano), enlaza en `~/.local/bin` el lanzador
  [`human-markdown.sh`](/human-markdown/human-markdown.sh) y pone el hook `pre-commit` en el kit. Una vez instalado (su lanzador en `~/.local/bin` apunta al kit)
  se sigue actualizando solo cada vez que se lanza el instalador, también con `--update` y desde
  el hook `post-merge` tras un `git pull`, sin repetir `--human-markdown`. Un proyecto que usa
  human-markdown lo lleva en `"logongas/agent-kit".aplicaciones` de su `agents.config.json`:
  `--human-markdown` lo añade ahí al lanzar el instalador en el proyecto, y al clonar el proyecto
  en otra máquina el instalador lo vuelve a instalar solo, sin `--human-markdown`. Para quitarlo
  del proyecto se edita el JSON a mano. Para actualizar basta `git pull`. Un servidor ya arrancado
  sigue con el back que cargó hasta su `stop`.
- **Instalaciones con el nombre o la ruta antiguos.** Se arreglan solas al lanzar el instalador. El
  enlace sin `.sh` en `~/.local/bin` (`LANZADORES_ANTIGUOS_HUMAN_MARKDOWN`) también cuenta como
  instalado: se enlaza `human-markdown.sh` y el antiguo se quita, si apunta al kit. El hook
  `pre-commit` que ya existe no se reescribe: si llama al script en su ruta antigua
  (`RUTA_ANTIGUA_PRE_COMMIT`) solo se cambia esa ruta, y si no llama a ninguna de las dos se avisa.
- **Lanzador.** `human-markdown.sh <comando> ...` es `node <app>/back/dist/cli.js <comando> ...`,
  donde `<app>` es `lib/app/`. Con `HUMAN_MARKDOWN_APP=<kit>/human-markdown/lib` usa lo compilado en
  las carpetas de desarrollo (`lib/back/dist` y `lib/back/public`, que no están en git).
- **En Windows.** Funciona igual que en Linux, con Git for Windows. El instalador deja el comando
  en `%USERPROFILE%\.local\bin` (que añade al `Path` de usuario) de dos maneras: `human-markdown.cmd`,
  que es el que se usa desde PowerShell y `cmd`, y el enlace `human-markdown.sh` al lanzador del kit,
  para Git Bash. Ese `.cmd` solo llama al
  [`human-markdown.cmd`](/human-markdown/human-markdown.cmd) del kit, que comprueba que hay `node` y
  lanza `lib\app\back\dist\cli.js`; lo escribe `lib/agent-kit-install.py` y se rehace si cambia.
  En Windows `start` lanza el servidor sin
  ventana de consola y el back reintenta el renombrado de la
  [escritura atómica](../back/glosario.md) (ver [Comandos](../back/cli.md) y
  [Arquitectura del back](../back/arquitectura.md)).

## Cómo se genera `spec.json`

El front enseña `spec.json`, pero lo que escribe el agente es `spec.md`. Para pasar de uno a otro,
el agente ejecuta el comando `build` del back (`node back/dist/cli.js build --spec <ruta/spec.json>`),
que convierte el `spec.md` que está en la misma carpeta, lo valida contra el schema y escribe
`spec.json` sin perder lo que la persona ha hecho en él (`vista`). Si el `spec.md` tiene errores no
escribe nada y los cuenta con su línea. Ver [Comandos](../back/cli.md),
[Conversión](../back/conversion.md) y las decisiones ADR-03 y ADR-04 de
[back/ADR.md](../back/ADR.md).

## Cómo se entera el front de los cambios

El agente cambia `spec.json` sin avisar a nadie. El back lo detecta por sí mismo: calcula una
versión del fichero y la ofrece en `GET /api/spec/version`; el front la consulta cada 2 s y, si
cambia, vuelve a leer `GET /api/spec.json` entero. Si el fichero está a medio escribir, el back
sigue dando la última versión buena. Ver [API](api.md), ADR-01 de [back/ADR.md](../back/ADR.md)
y [SpecFileService](../back/arquitectura.md). En el front lo hace `SpecService`, sin tapar la
pantalla al recargar y sin recargar por sus propios guardados (ADR-11 de
[front/ADR.md](../front/ADR.md)); al abrir la página lee `spec.json` una vez más con la primera
versión que conoce, para no perder un cambio hecho justo entre las dos lecturas.

## Cómo se guarda lo que hace la persona

Lo que la persona hace en la app (marcas de revisado, decisiones de supuestos y preguntas y
posiciones de los diagramas) se guarda en la `vista` de `spec.json`, junto a lo que escribe el
agente. El único que la escribe es el back, con `PATCH /api/vista`: relee el fichero bajo el mismo
lock que usa `build`, fusiona y escribe de forma atómica, de modo que el agente puede ejecutar
`build` a la vez sin que se pierda nada. El front no guarda nada en el navegador: cada cambio va al
back y se ve al momento, y se deshace si el back lo rechaza (ADR-10 de
[front/ADR.md](../front/ADR.md)). Ver [API](api.md), ADR-02 de [back/ADR.md](../back/ADR.md) y
[VistaService](../back/arquitectura.md).

## Cómo llega una petición al agente

El navegador no puede ejecutar `herdr`, así que el front manda `POST /api/Peticion` con el mensaje y
el back lo entrega al panel de herdr con el que arrancó (`--panel`; si arrancó sin panel, un 409; el diálogo del front lo lee
con `GET /api/Agente` y lo enseña, la persona no lo elige, ADR-12 de
[front/ADR.md](../front/ADR.md)) ejecutando
`herdr agent prompt <panel> <mensaje>`, con los argumentos separados y sin pasar por un shell. **No
espera a que el agente termine** (no usa `--wait`): responde en cuanto herdr acepta el mensaje. Si
el agente está esperando un permiso, herdr lo rechaza (`agent_blocked`) y el back lo devuelve como
un 409; cualquier otro fallo de herdr es un 502. Para comprobar un panel, el back sabe llamar a
`herdr agent get <panel>`, que dice qué agente hay en él y en qué estado; solo lo usa el propio
servidor al arrancar con `--panel` (el panel tiene que tener un agente, si no sale con error),
ningún endpoint. En los
tests nunca se manda un prompt real: `HerdrService`, la ejecución del proceso o el propio `herdr`
(uno falso en el `PATH`) se simulan. Ver [API](api.md) y [HerdrService](../back/arquitectura.md).

## Cómo se sirve el front

`cd front && pnpm exec ng build`, desde `/human-markdown/lib`, compila el front en `back/public/browser` (`outputPath` de
`front/angular.json`; git lo ignora) y el back lo sirve con un controller propio
(`FrontController`): los ficheros tal cual y, para `/` y las rutas del router de Angular, el
`index.html` con el token del arranque en un `<meta name="hm-token">`. Si el front no está
compilado, el back responde con una página que dice cómo compilarlo. Ver
[Arquitectura del back](../back/arquitectura.md) y [Arquitectura del front](../front/arquitectura.md).

## Cómo se protege la API

El back ejecuta `herdr` y escribe ficheros, y escucha solo en `127.0.0.1`, pero eso no basta: una
web cualquiera abierta en el navegador podría llamar a `127.0.0.1`. Por eso cada arranque genera un
**token aleatorio** que solo conoce la página que sirve el back (va en su `index.html`) y que el
front manda en la cabecera `X-HM-Token`; y el back comprueba además que `Host` y `Origin` sean los
suyos, contra el DNS rebinding. El front lo manda con un interceptor (`core/token/`). Sin token válido responde 401, y con un `Host` u `Origin` ajeno,
403. Ver [API](api.md) y [`seguridad/`](../back/arquitectura.md).

## Dónde está cada parte

En la raíz de `/human-markdown/` solo están los comandos (`human-markdown.sh` y `human-markdown.cmd`)
y el `README.md`, que es solo para quien usa la app; lo demás está en `lib/`, por la regla de carpetas del kit
([ADR-01 de las decisiones comunes](/agents_wiki/comun/ADR.md#adr-01--en-la-raíz-de-cada-herramienta-solo-está-lo-que-se-lanza-y-su-código-va-en-lib)). El front vive en `/human-markdown/lib/front` y el back en
`/human-markdown/lib/back`: dos proyectos de pnpm independientes, cada uno con sus dependencias y sus
tests. Antes de compilar hacen falta sus dependencias: las instala en los dos `just setup`, desde la raíz del kit, que
lanza [`lib/instalar-dependencias`](/human-markdown/lib/instalar-dependencias) (`pnpm install --frozen-lockfile` en cada
uno). `just build` compila los dos y `just test-offline-fast` y `just test-offline-slow` pasan sus tests con los del
resto del kit (ver [las recetas](../../index.md)). Los comandos sueltos se lanzan desde la carpeta de cada uno (las órdenes `cd` de esta tabla, desde
`/human-markdown/lib`):

| Parte | Compilar | Tests |
|-------|----------|-------|
| Front | `cd front && pnpm exec ng build --configuration development` | `cd front && pnpm exec ng test --watch=false` |
| Back  | `cd back && pnpm run build` | `cd back && pnpm test` (unitarios) y `pnpm run test:e2e` |

Para arrancar el back se usa el comando `start` (ver [Cómo usa Claude el
back](#cómo-usa-claude-el-back)), que le pasa lo que necesita; arrancado a mano hace falta `--spec`
y, para mandar peticiones al agente, `--panel` (ver [Configuración de arranque](../back/arquitectura.md)). Escucha solo en `127.0.0.1`, por defecto
en el puerto 3000, y sirve el front que haya compilado en `back/public/browser`. Para trabajar en
el front se deja compilando (`pnpm exec ng build --watch --configuration development`) y se usa el
back arrancado; ver [Arquitectura del front](../front/arquitectura.md).

Para cambiar la app mientras la persona la está usando, el skill del proyecto
[`do-human-markdown-desarrollar`](/.claude/skills/do-human-markdown-desarrollar/SKILL.md) dice cómo dejar cada cambio
compilado en `lib/app/` sin parar su servidor.
