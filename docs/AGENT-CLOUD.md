# agent-cloud

agent-cloud ejecuta un agente (Claude Code u OpenCode) en GitHub Actions sobre una rama de tu proyecto. Le pides un cambio con un issue; el agente lo programa en una máquina de GitHub, los commits se suben directamente a esa rama (sin pull request), se comprueba el resultado en otra máquina limpia, se comenta lo que ha costado y, si todo ha ido bien, se cierra el issue. Mientras tanto puedes seguir programando.

> Todavía no se ha probado en GitHub: hasta ahora solo tiene las pruebas en local.

> **En un repositorio público lo ve cualquiera:** el prompt, los comentarios del issue (con las tareas del plan), los logs, los artefactos y la web. No pongas nada secreto en el prompt, en el plan ni en lo que escriben los tests.

## En qué se diferencia de agent-sandbox

| | [`agent-sandbox.sh`](AGENT-SANDBOX.md) | `agent-cloud.sh` |
|---|---|---|
| Dónde trabaja el agente | En una VM de tu ordenador | En una máquina de GitHub Actions |
| Sobre qué | Una carpeta de tu proyecto, con lo que tengas sin commitear | La rama tal como está en GitHub |
| Cómo trabaja | Solo, o contigo en la terminal | Solo: no se conversa con él |
| Qué deja | Una carpeta de resultados; tú decides qué commitear (salvo con `--git rw`) | Commits subidos a la rama y comentarios en el issue |
| Comprobación | La que hagas tú | Compila, prueba, arranca y pasa los e2e |
| Sistema | Solo Linux x86_64 | Desde cualquier sistema (en Windows, con Git Bash) o desde la web de GitHub |

## Antes de instalarlo

- El proyecto tiene que estar en **GitHub** (con GitLab no funciona).
- Para pedir un cambio necesitas **permiso de escritura** en el repositorio.
- En tu máquina, el kit instalado y `gh` con la sesión iniciada (`gh auth login`).
- Los minutos de Actions son de tu repositorio: en uno privado consumen los de tu cuenta.

## Instalación

Una vez por proyecto.

### 1. Lanzar el instalador

En la carpeta del proyecto:

```bash
agent-kit-install.sh --con-agent-cloud
```

Hace esto:

- Deja el comando `agent-cloud.sh` en `~/.local/bin`.
- Copia en el proyecto los ficheros que falten, **sin pisar ninguno**:

  | Fichero | Qué es |
  |---|---|
  | `.github/workflows/agent-cloud.yml` | Al etiquetar un issue, llama al workflow de agent-kit |
  | `.github/ISSUE_TEMPLATE/agent-cloud.yml` | El formulario del issue |
  | `.github/actions/agent-cloud-preparar/action.yml` | Prepara la máquina de GitHub para tu proyecto |

- Crea la etiqueta `agent-cloud` en GitHub. Si no puede, te avisa: créala con `gh label create agent-cloud`.
- Apunta `agent-cloud` en `aplicaciones` de `agents.config.json`, así que al volver a lanzar el instalador en el proyecto se repone lo que falte.

El resto del trabajo (los workflows compartidos y sus scripts) está en agent-kit y los proyectos usan siempre lo último de su `master`: no hay nada que actualizar en el proyecto.

### 2. Adaptar la preparación de la máquina

`.github/actions/agent-cloud-preparar/action.yml` viene preparado para un back de Java con Maven en `servidor/` y un front de npm en `cliente/`. Cámbialo (busca los comentarios `ADAPTAR`), tú o pidiéndoselo a un agente. Al acabar tienen que quedar `just`, `jq`, `python3` y `node`.

### 3. Tener las recetas de `just`

La comprobación usa estas recetas del [`justfile`](../README.md#compilar-arrancar-y-probar-el-justfile): `build`, `test-offline-fast`, `start`, `info`, `test-online-slow` (los e2e) y `stop`. Tienen que estar todas implementadas: una sin implementar pone la ejecución en rojo.

- `just info` tiene que dar todos los servicios en marcha, y la URL de la app (la de `front` o, si no hay, la de `back`) tiene que contestar con un código menor que 500.
- Para tener los vídeos y el informe, los e2e los dejan en `.run/videos/` y en una carpeta `playwright-report`.

### 4. Poner los secretos

Solo hace falta el del agente que vayas a usar.

**Claude** (usa tu suscripción):

```bash
claude setup-token
gh secret set CLAUDE_CODE_OAUTH_TOKEN
```

`claude setup-token` te da un token que caduca al año; `gh secret set` te lo pide y lo guarda en el repositorio.

**OpenCode**:

```bash
gh secret set OPENCODE_API_KEY
```

Los modelos gratis `opencode/*` funcionan sin clave. `OPENCODE_API_KEY` es la única clave que se le pasa a OpenCode, así que un modelo de otro proveedor que necesite la suya no funciona.

No pegues nunca un token en un chat, un issue ni un fichero.

### 5. Activar GitHub Pages

En GitHub, en *Settings → Pages*, pon como origen (*Source*) **GitHub Actions**. Ahí se publican el informe y los vídeos de los e2e.

- La web sustituye lo que el repositorio tuviera publicado en Pages.
- En un repositorio **privado**, que puedas usar Pages depende de tu plan de GitHub, y, salvo con GitHub Enterprise Cloud, la web la ve cualquiera. Si Pages no está disponible, las ejecuciones con informe de Playwright acaban en rojo y el issue se queda abierto.

### 6. Commitear y subir

Commitea los tres ficheros (y `agents.config.json`) y súbelos a la **rama por defecto** del repositorio en GitHub. El workflow, el formulario y la preparación de la máquina salen siempre de ella: un cambio en esos ficheros no vale hasta que está ahí. Las recetas de `just`, en cambio, son las de la rama en la que trabaja el agente.

## Lanzarlo desde la terminal

En la carpeta del proyecto, en la rama en la que quieres el cambio:

```bash
agent-cloud.sh "Añade un botón para exportar el listado a CSV"
```

```
agent-cloud.sh [--agent claude|opencode] [--model MODELO] [--] "PROMPT"
```

Crea el issue, escribe su URL y termina: el progreso se ve en el issue.

- El prompt es **un solo argumento**, entre comillas. Con `$` o comillas invertidas, usa comillas simples para que no los interprete tu terminal. Si empieza por `-`, pon `--` delante.
- La rama tiene que estar en GitHub y **sin commits por subir**. Con cambios sin commitear solo avisa: el agente no los ve.
- En la rama principal de desarrollo (`ramaPrincipalDesarrollo`) o en la rama por defecto **pide confirmación**, porque los commits van directos a ella. Sin terminal no sigue.
- Sale con 0 si ha creado el issue, con 1 si algo falla y con 2 si está mal escrita.

## Lanzarlo desde un issue

1. Crea un issue con el formulario **agent-cloud** y rellena `Rama`, `Agente`, `Modelo` (opcional con Claude) y `Prompt`. Con esto todavía no pasa nada.
2. Ponle la etiqueta **`agent-cloud`**. Ahí arranca.

- La rama tiene que existir ya en GitHub. No se crea sola.
- El autor del issue **y** quien pone la etiqueta tienen que tener permiso de escritura. Para atender el issue de alguien que no lo tiene, crea tú otro con sus palabras.
- El agente solo recibe el campo `Prompt`: ni el título ni los comentarios.
- Vale el texto que había al poner la etiqueta. Editarlo después no cambia nada.
- Para relanzar, quita la etiqueta y vuelve a ponerla.
- En la rama principal no se pide confirmación.

## Elegir agente y modelo

Se eligen en cada petición.

| Agente | Modelo | Ejemplo |
|---|---|---|
| `claude` (por defecto) | Vacío es `sonnet`. Un nombre sin `/` | `agent-cloud.sh --model opus "..."` |
| `opencode` | **Obligatorio**, como `proveedor/modelo` | `agent-cloud.sh --agent opencode --model opencode/big-pickle "..."` |

El agente trabaja con todos los permisos, lee el `AGENTS.md` del proyecto y tiene los skills globales del kit (no los de los grupos `java`, `angular`...).

## Aplicar un plan

El plan tiene que estar commiteado y subido a la rama.

```bash
agent-cloud.sh "/do-plan-aplicar agents_plans/<carpeta>/tareas.md"
```

Desde un issue, lo mismo en el campo `Prompt`.

- Pon **siempre la ruta del `.md`**. Sin ella, o si no existe o no tiene checks, el comentario no enseña las tareas y **el issue puede cerrarse aunque queden tareas sin hacer**.
- **Una tarea en ❌ no pone la ejecución en rojo.** Mira el comentario, no solo el color.
- Un plan ya aplicado no se repite. Para repetirlo, borra antes su `.aplicado.json` en la rama.

## Qué recibes

En el issue hay un comentario de progreso, que se va actualizando, con el estado (`en marcha`, `trabajando`, `subiendo`, `comprobando`, `terminado`), el agente, el modelo y el enlace a la ejecución. Si aplicas un plan, además una barra y sus tareas:

| Línea | Qué significa |
|---|---|
| `Ahora:` | El agente está con esa tarea |
| `Parado en:` | Esa tarea ha fallado (❌) |
| `Todo terminado` | Todas hechas |
| `El agente ha terminado con tareas pendientes` | Ha acabado sin completarlas |

Al acabar:

| Resultado | Dónde está |
|---|---|
| Los commits | En la rama. Lo que el agente deje sin commitear se commitea solo |
| Gasto por modelo, resultado de cada comprobación y enlaces | Un segundo comentario del issue y el resumen de la ejecución |
| Vídeos e informe de los e2e | Artefacto `e2e` de la ejecución (30 días): `gh run download <id> -n e2e` |
| Lo mismo, en una web | La de GitHub Pages del repositorio. Solo la última publicada, que puede ser de otra rama |

Con Claude, el dinero que aparece es el precio de lista de la API, no lo que se paga con la suscripción. Si el comentario dice que falta gasto, el total está incompleto.

Tras subir los commits se ejecutan `just build`, `just test-offline-fast`, `just start` y `just test-online-slow`. Si algo falla, la ejecución sale en rojo, **pero los cambios siguen en la rama**. No se corrige solo: relánzalo con otro prompt.

## Cuándo se cierra el issue

Se cierra solo si todos los jobs han acabado bien y, con un plan, todas sus tareas están en ✅. Si no, se queda abierto; con tareas en ❌ o pendientes la ejecución sigue en verde y el comentario dice que se deja abierto por eso.

Que se cierre no quiere decir que el cambio sea el que querías: revísalo.

## Si sale en rojo

| Job en rojo | Qué ha pasado | ¿Están los cambios en la rama? |
|---|---|---|
| `permiso` | Petición rechazada: falta permiso, el issue no tiene el formato, la rama, el agente o el modelo no valen, o falta el secreto de Claude. El issue recibe un comentario con el motivo | No |
| `trabajar` | Ha fallado la preparación de la máquina, el agente o el guardado de sus commits | Solo si `subir` está en verde |
| `subir` | Conflicto o fallo del push | No. Los commits están en el artefacto `agent-cloud-bundle` |
| `comprobar` | No compila, no pasan los tests, no arranca, no responde o fallan los e2e | Sí |
| `pages` | No se ha publicado la web (revisa que Pages esté activado) | Sí |
| `resultado` | No se ha podido comentar o cerrar el issue | Solo si `subir` está en verde |

Para ver los logs: `gh run view <id> --log-failed`, y el artefacto `agent-cloud-logs` (`gh run download <id> -n agent-cloud-logs`) con los de la app, que no existe si no se llega a generar ninguno. La conversación del agente no se guarda en ningún sitio.

## Límites

- El agente no puede cambiar ficheros de `.github/workflows/`: GitHub rechaza ese push.
- No se conversa con él, ni en los comentarios ni de otra forma.
- GitHub corta un job a las 6 horas, y entonces se pierden los cambios. Con Claude, además, una sola orden no puede durar más de 10 minutos.
- Si **cancelas** la ejecución se pierden los cambios, no hay comentario de resultado y el progreso no llega a `terminado`.
- Dos ejecuciones sobre la misma rama van en cola.
- No se le pueden pasar más secretos que los dos de arriba.
- No crea ramas ni pull requests.
