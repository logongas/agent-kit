---
description: Qué partes tiene el proyecto, con qué tecnología está hecha cada una, cómo se relacionan con herdr, cómo usa Claude el back (el skill human-markdown, start, build y stop), cómo se instala y se publica (release hm-v*, el instalador del kit y el lanzador human-markdown), cómo se genera spec.json, cómo se entera el front de que cambia, cómo se guarda lo que hace la persona, cómo llega una petición al agente, cómo sirve el back el front en un solo puerto y cómo se protege la API con un token, y los comandos para compilar y probar el front y el back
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
`spec.md`, regenera `spec.json` y lo para, todo con los comandos de `back/dist/cli.js`, que lanza con la orden `human-markdown`. La persona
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

- `start --spec <spec.json> --panel <id> [--port N]` comprueba que el `spec.json` existe, que el
  panel de herdr tiene un agente `claude`, que el puerto está libre y que el front está
  compilado; lanza el back en segundo plano con el panel y un token nuevo, espera a que
  responda, escribe `.human-markdown.json` junto al `spec.json` (con `pid`, `port`, `url` y
  `token`) y **imprime la URL**, que es la que abre la persona. La salida del servidor queda en
  `.human-markdown.log`.
- `build` no necesita que el servidor esté arrancado; si lo está, el front ve el cambio por
  su polling (ver [Cómo se entera el front de los cambios](#cómo-se-entera-el-front-de-los-cambios)).
- `stop --spec <spec.json>` lee `.human-markdown.json`, para el servidor por su PID y borra el
  fichero. Si no había nada arrancado, lo dice y sale sin error.

Los pasos de cada comando, sus mensajes y sus códigos de salida están en
[Comandos](../back/cli.md); el fichero de estado, en [back/arquitectura.md](../back/arquitectura.md)
y el [Glosario del back](../back/glosario.md).

### El skill `human-markdown`

Claude no sabe por sí solo que existe human-markdown; se lo dice el skill
[`skill/human-markdown/SKILL.md`](/skills/global/human-markdown/SKILL.md), que le explica qué es la app,
cuándo usarla (al trabajar en un `spec.md` que una persona tiene que revisar y al recibir un mensaje
que empieza por `[human-markdown]`) y el flujo `build` → `start` (dar la URL a la persona) →
atender las peticiones → `stop`, con qué hacer ante los errores de cada comando. También le enseña a
escribir `spec.md`: su [`references/formato.md`](/skills/global/human-markdown/references/formato.md) es la
sintaxis que acepta `build` (sacada del parser y de las validaciones) y
[`references/ejemplo-spec.md`](/skills/global/human-markdown/references/ejemplo-spec.md) es un enlace al
fixture `banco-cuentas/spec.md` de los tests, para que el ejemplo no se quede desfasado. Si cambia el parser,
hay que cambiar `formato.md`. Dos cosas del
skill no salen de los comandos:

- **El panel propio.** `start` necesita `--panel`, y Claude lo toma de la variable de entorno
  `HERDR_PANE_ID` que pone herdr, comprobándolo con `herdr agent get` (solo lectura). Nunca usa
  `herdr agent prompt` para probar: mandaría un prompt de verdad al agente.
- **Las peticiones.** Al recibir una petición cambia solo lo afectado de `spec.md` y ejecuta `build`;
  no marca nada como revisado, porque eso solo lo hace la persona.

El skill vive en el kit, en `skills/global/`, y `agent-kit-install.sh` lo enlaza en
`~/.claude/skills` como los demás globales. Llama al CLI con la orden `human-markdown`, no por una
ruta, así que funciona desde cualquier carpeta de trabajo y en cualquier ordenador (ver
[Cómo se instala y se publica](#cómo-se-instala-y-se-publica)).

## Cómo se instala y se publica

La persona no compila nada: la app llega compilada en una release del kit, igual que el Engine de la
Software Factory.

- **Release.** Al subir una etiqueta `hm-vX.Y.Z`, el workflow
  [`release-human-markdown.yml`](/.github/workflows/release-human-markdown.yml) compila el front
  (en `back/public`) y el back, pasa los tests del back y publica `human-markdown.tar.gz` con
  `back/{dist,public,schema}`, las dependencias de producción y un `VERSION` con la etiqueta. Son
  dependencias solo de JavaScript, así que el mismo tarball vale en cualquier ordenador con `node` 20
  o posterior.
- **No es «latest».** La release se publica con `--latest=false`: la «latest» del repositorio es la
  del Engine (etiquetas `vX.Y.Z`), que el instalador baja por esa URL. Por eso el instalador busca la
  última `hm-v*` en la lista de releases de la API de GitHub.
- **Instalación.** `agent-kit-install.sh` (salvo con `--sin-human-markdown`) baja la última release
  a `~/.local/share/human-markdown/app` si no es la que tiene (lo mira en `app/VERSION`), enlaza en
  `~/.local/bin` el lanzador [`human-markdown/bin/human-markdown`](/human-markdown/bin/human-markdown)
  y avisa si falta `node` 20 o `herdr`. Tras un `git pull` del kit, el hook `post-merge` lo vuelve a
  lanzar y baja la versión nueva. Un servidor ya arrancado sigue con la versión vieja hasta su `stop`.
- **Lanzador.** `human-markdown <comando> ...` es `node <app>/back/dist/cli.js <comando> ...`. Con
  `HUMAN_MARKDOWN_APP=<kit>/human-markdown` usa la app compilada en el kit, para probar un cambio sin
  publicar una release.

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
el back lo entrega al panel de herdr con el que arrancó (`HM_PANEL`; el diálogo del front lo lee
con `GET /api/Agente` y lo enseña, la persona no lo elige, ADR-12 de
[front/ADR.md](../front/ADR.md)) ejecutando
`herdr agent prompt <panel> <mensaje>`, con los argumentos separados y sin pasar por un shell. **No
espera a que el agente termine** (no usa `--wait`): responde en cuanto herdr acepta el mensaje. Si
el agente está esperando un permiso, herdr lo rechaza (`agent_blocked`) y el back lo devuelve como
un 409; cualquier otro fallo de herdr es un 502. Para comprobar un panel, el back sabe llamar a
`herdr agent get <panel>`, que dice qué agente hay en él y en qué estado; solo lo usa el
comando `start` al arrancar (el panel tiene que tener un agente `claude`), ningún endpoint. En los
tests nunca se manda un prompt real: `HerdrService`, la ejecución del proceso o el propio `herdr`
(uno falso en el `PATH`) se simulan. Ver [API](api.md) y [HerdrService](../back/arquitectura.md).

## Cómo se sirve el front

`cd front && npx ng build` compila el front en `back/public/browser` (`outputPath` de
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

El front vive en `/human-markdown/front` y el back en `/human-markdown/back`: dos proyectos de npm independientes, cada uno con
sus dependencias. Los comandos se lanzan desde la carpeta de cada uno:

| Parte | Compilar | Tests |
|-------|----------|-------|
| Front | `cd front && npx ng build --configuration development` | `cd front && npx ng test --watch=false` |
| Back  | `cd back && npm run build` | `cd back && npm test` (unitarios) y `npm run test:e2e` |

Para arrancar el back se usa el comando `start` (ver [Cómo usa Claude el
back](#cómo-usa-claude-el-back)), que le pasa lo que necesita; arrancado a mano hacen falta
`HM_SPEC` y `HM_PANEL` (ver [Configuración de arranque](../back/arquitectura.md)). Escucha solo en `127.0.0.1`, por defecto
en el puerto 3000, y sirve el front que haya compilado en `back/public/browser`. Para trabajar en
el front se deja compilando (`npx ng build --watch --configuration development`) y se usa el
back arrancado; ver [Arquitectura del front](../front/arquitectura.md).
