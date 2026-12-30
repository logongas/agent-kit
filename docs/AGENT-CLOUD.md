# agent-cloud

agent-cloud pone a un agente (Claude Code u OpenCode) a trabajar en GitHub Actions, en la rama de un issue de tu proyecto. Normalmente es para [aplicar un plan](#aplicar-un-plan) con `/do-plan-aplicar`, pero vale cualquier encargo. El agente programa en una máquina de GitHub, los commits se suben a la rama del issue (sin pull request), se comprueba el resultado en otra máquina limpia y todo se cuenta en el issue. Mientras tanto puedes seguir programando o apagar el ordenador.

**Nunca cierra el issue ni sube nada a la rama principal**: eso lo haces tú, después de revisarlo, con `/do-git-issue-close`.

> **En un repositorio público lo ve cualquiera:** el prompt, los comentarios del issue (con las tareas del plan), los logs, los artefactos y la web. No pongas nada secreto en el prompt, en el plan ni en lo que escriben los tests.

## En qué se diferencia de agent-sandbox

| | [`agent-sandbox.sh`](AGENT-SANDBOX.md) | `agent-cloud.sh` |
|---|---|---|
| Dónde trabaja el agente | En una VM de tu ordenador | En una máquina de GitHub Actions |
| Sobre qué | Una carpeta de tu proyecto, con lo que tengas sin commitear | La rama del issue, tal como está en GitHub |
| Cómo trabaja | Solo, o contigo en la terminal | Solo: no se conversa con él |
| Qué deja | Los cambios en tu carpeta, sin commitear (salvo con `--git rw`), y una carpeta de resultados | Commits subidos a la rama del issue y un comentario en él |
| Comprobación | La que hagas tú; con un plan, se pasan los tests y se reparan | Compila, prueba, arranca y pasa los e2e en una máquina limpia; con un plan, antes se reparan los tests |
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

El resto del trabajo (los workflows compartidos y sus scripts) está en agent-kit y los proyectos usan siempre lo último de su `master`.

**Si ya lo tenías instalado**, solo hay que copiar a mano el formulario, para que la rama sea opcional (el instalador no lo pisa):

```bash
cp <kit>/agent-cloud/plantilla/.github/ISSUE_TEMPLATE/agent-cloud.yml .github/ISSUE_TEMPLATE/agent-cloud.yml
```

Commitéalo y súbelo a la rama por defecto. Si no lo haces, todo funciona igual, pero en el formulario hay que escribir siempre una rama: con la principal, se crea la del issue. Si tu proyecto tiene la receta `test-offline-slow`, comprueba también que tu receta `setup` (o `agent-cloud-preparar`) instala lo que necesita, porque ahora se pasa.

### 2. Adaptar la preparación de la máquina

`.github/actions/agent-cloud-preparar/action.yml` viene preparado para un back de Java con Maven en `servidor/` y un front de Node. Solo instala los runtimes y `just`: las dependencias las instala después tu receta `setup`. Cámbialo (busca los comentarios `ADAPTAR`), tú o pidiéndoselo a un agente. Al acabar tienen que quedar `just`, `jq`, `python3` y `node`.

### 3. Tener las recetas de `just`

La comprobación usa estas recetas del [`justfile`](../README.md#compilar-arrancar-y-probar-el-justfile): `setup`, `build`, `test-offline-fast`, `test-offline-slow`, `start`, `info`, `test-online-slow` (los e2e) y `stop`.

- `setup` se lanza también antes de que empiece el agente, para que encuentre el proyecto listo. Si falla, el agente no llega a empezar.
- **Las que no estén implementadas se saltan**, y el comentario lo dice. Sin `justfile` no se comprueba nada.
- `just info` tiene que dar todos los servicios en marcha, y la URL de la app (la de `front` o, si no hay, la de `back`) tiene que contestar con un código menor que 500. Si tu proyecto no tiene ninguna aplicación que arrancar, `just info` puede dar `{"services": {}}`: es válido, y no se comprueba ninguna URL.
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
- En un repositorio **privado**, que puedas usar Pages depende de tu plan de GitHub, y, salvo con GitHub Enterprise Cloud, la web la ve cualquiera. Si Pages no está disponible, las ejecuciones con informe de Playwright acaban en rojo.

### 6. Commitear y subir

Commitea los tres ficheros (y `agents.config.json`) y súbelos a la **rama por defecto** del repositorio en GitHub. El workflow, el formulario, la preparación de la máquina y la rama principal que dice `agents.config.json` salen siempre de ella: un cambio en esos ficheros no vale hasta que está ahí. Las recetas de `just`, en cambio, son las de la rama en la que trabaja el agente.

## Aplicar un plan

En Claude Code, en la carpeta del proyecto:

```text
/do-plan-aplicar
```

Te pregunta dónde aplicarlo: elige **Cloud**. También puedes decirlo al lanzarlo: `/do-plan-aplicar en cloud`. Si no se puede usar, te dice por qué.

- **Desde la rama de un issue**, se usan ese issue y esa rama. **Desde la principal**, se crean un issue y su rama, sin worktree y sin cambiar nada en tu carpeta.
- **Todo tiene que estar commiteado y subido**, porque el agente solo ve lo que hay en GitHub. Si solo falta la carpeta del plan, te enseña los ficheros y la rama y te ofrece subirla. Con cualquier otro cambio pendiente, para.
- Usa **Sonnet**. Para otro modelo, dilo al lanzarlo: `/do-plan-aplicar en cloud con opus`.
- La sesión termina dándote la URL del issue: allí ves [el progreso](#qué-recibes).
- **No te pregunta nada mientras trabaja**: si tiene una duda, decide él. Lo que quieras que sepa tiene que estar en el plan.
- Cuando el plan queda aplicado, otro agente **pasa los tests y repara lo que falle**, en la misma máquina.
- El gasto, el tiempo y cómo han quedado los tests van al `.aplicado.json`, junto al plan, en la rama del issue.
- **Si el plan se para en un ❌, la ejecución sale en verde.** Mira la línea «Parado en:» del comentario, no solo el color. Para seguir, trae la rama del issue, arregla lo que falla, deja la tarea en `- [ ]`, súbelo y lánzalo otra vez **desde esa rama**: desde la principal se crearía otro issue.

También se puede lanzar sin Claude Code, con `agent-cloud.sh` o desde la web, con este prompt:

```bash
agent-cloud.sh "/do-plan-aplicar agents_plans/<carpeta>/tareas.md"
```

- Pon **siempre la ruta del `.md`**, la del plan o la de una fase. Sin ella no se ven las tareas en el comentario, no se reparan los tests y no se guarda el gasto.
- Un plan ya aplicado no se repite, salvo que el prompt diga que se vuelva a aplicar.

## Lanzarlo desde la terminal

En la carpeta del proyecto:

```bash
agent-cloud.sh "Añade un botón para exportar el listado a CSV"
```

```
agent-cloud.sh [--agent claude|opencode] [--model MODELO] [--] "PROMPT"
agent-cloud.sh --check
```

Lo lanza, escribe la URL del issue y termina. Lo que hace depende de la rama en la que estés:

| Rama actual | Qué hace |
|---|---|
| La de un issue (`issue_<número>_<título>`) | Trabaja en ese issue, que tiene que estar abierto, y en esa rama. Puedes repetirlo las veces que quieras |
| La principal (`ramaPrincipalDesarrollo`) | Crea un issue y su rama en GitHub. A la principal no se sube nada, y tu carpeta no cambia de rama |
| Otra | Para y te lo dice |

- **Todo tiene que estar commiteado y subido.** Si no, para.
- La petición se escribe al final del texto del issue, entre dos marcas invisibles, y reemplaza a la anterior. El resto del texto no se toca. No escribas nada detrás de ella.
- El prompt es **un solo argumento**, entre comillas. Con `$` o comillas invertidas, usa comillas simples para que no los interprete tu terminal. Si empieza por `-`, pon `--` delante.
- `--check` no lanza nada: dice si se puede usar en este proyecto y en esta rama.
- Sale con 0 si lo ha lanzado, con 1 si algo falla y con 2 si está mal escrita. Si falla a medias, dice qué ha quedado creado y cómo seguir o borrarlo.

## Lanzarlo desde la web

1. Crea un issue con el formulario **agent-cloud** y rellena `Prompt` y, si quieres, `Rama`, `Agente` y `Modelo`. Con esto todavía no pasa nada.
2. Ponle la etiqueta **`agent-cloud`**. Ahí arranca.

| `Rama` | Dónde trabaja |
|---|---|
| Vacía o la principal | En la rama de ese issue, `issue_<número>_<título>`. Si no existe, se crea desde la principal |
| Otra | En esa, que tiene que existir ya en GitHub |

- El autor del issue **y** quien pone la etiqueta tienen que tener permiso de escritura. Para atender el issue de alguien que no lo tiene, crea tú otro con sus palabras.
- El agente solo recibe el campo `Prompt`: ni el título ni los comentarios.
- Vale el texto que había al poner la etiqueta. Editarlo después no cambia nada.
- Para relanzar, quita la etiqueta y vuelve a ponerla.
- Si el issue tiene varias ramas `issue_<número>_...`, se rechaza: escribe en `Rama` cuál es.

## Elegir agente y modelo

Se eligen en cada petición. Con un plan, el que repara los tests es el mismo.

| Agente | Modelo | Ejemplo |
|---|---|---|
| `claude` (por defecto) | Vacío es `sonnet`. Un nombre sin `/` | `agent-cloud.sh --model opus "..."` |
| `opencode` | **Obligatorio**, como `proveedor/modelo` | `agent-cloud.sh --agent opencode --model opencode/big-pickle "..."` |

El agente trabaja con todos los permisos, lee el `AGENTS.md` del proyecto y tiene los skills globales del kit y los de los grupos (`java`, `angular`...) que diga el `agents.config.json` de la rama en la que trabaja.

## Qué recibes

En el issue hay **un comentario por ejecución**, que se va actualizando, con el estado (`en marcha`, `trabajando`, `reparando los tests`, `subiendo`, `comprobando`, `terminado` o `cancelado`), la rama, el agente, el modelo y el enlace a la ejecución. Si aplicas un plan, además una barra y sus tareas:

| Línea | Qué significa |
|---|---|
| `Ahora:` | El agente está con esa tarea |
| `Parado en:` | Esa tarea ha fallado (❌) |
| `Todo terminado` | Todas hechas |
| `El agente ha terminado con tareas pendientes` | Ha acabado sin completarlas |

Al acabar, el comentario añade cómo ha ido cada paso y los enlaces:

| Resultado | Dónde está |
|---|---|
| Los commits | En la rama. Lo que el agente deje sin commitear se commitea solo |
| Cómo ha ido cada comprobación | En el comentario y en el resumen de la ejecución |
| El gasto | Con un plan, en su `.aplicado.json`, que se sube a la rama en un último commit. Sin plan, solo en el artefacto `agent-cloud-gasto` |
| Vídeos e informe de los e2e | Artefacto `e2e` de la ejecución (30 días): `gh run download <id> -n e2e` |
| Lo mismo, en una web | La de GitHub Pages del repositorio. Solo la última publicada, que puede ser de otra rama |

Con Claude, el dinero que aparece es el precio de lista de la API, no lo que se paga con la suscripción. Un gasto que no se conoce entero queda a `null`.

Tras subir los commits se ejecutan `just setup`, `just build`, `just test-offline-fast`, `just test-offline-slow`, `just start` y `just test-online-slow` en una máquina limpia. Si algo falla, la ejecución sale en rojo, **pero los cambios siguen en la rama**. Si solo han cambiado ficheros `.md`, no se comprueba nada.

## Terminar el trabajo

El issue se queda siempre abierto. Revisa los cambios (`git fetch` y mira la rama, o el enlace del comentario) y:

- **Si está bien**, `/do-git-issue-close <número>` en la carpeta principal: junta los commits en uno en la rama principal, borra la rama y cierra el issue. Si la rama solo está en GitHub, crea antes su worktree. No lo lances mientras el agente trabaja: se borraría su rama.
- **Si le falta algo**, vuelve a lanzar otro prompt u otro plan desde la rama del issue, o corrígelo tú en ella.

## Si sale en rojo

| Job en rojo | Qué ha pasado | ¿Están los cambios en la rama? |
|---|---|---|
| `permiso` | Petición rechazada: falta permiso, el issue no tiene el formato, la rama, el agente o el modelo no valen, el issue tiene varias ramas o falta el secreto de Claude. El issue recibe un comentario con el motivo | No |
| `trabajar` | Ha fallado la preparación de la máquina, el agente, la reparación de los tests o el guardado de los commits, o se ha llegado al [límite de tiempo](#límites) | Solo si `subir` está en verde |
| `subir` | Conflicto o fallo del push | No. Los commits están en el artefacto `agent-cloud-bundle` |
| `comprobar` | No compila, no pasan los tests, no arranca, no responde o fallan los e2e | Sí |
| `pages` | No se ha publicado la web (revisa que Pages esté activado) | Sí |
| `resultado` | No se han podido guardar el gasto y los tests en el `.aplicado.json` del plan. Se puede relanzar solo ese job | Solo si `subir` está en verde |

Para ver los logs: `gh run view <id> --log-failed`, y el artefacto `agent-cloud-logs` (`gh run download <id> -n agent-cloud-logs`) con los de la app, que no existe si no se llega a generar ninguno. La conversación del agente no se guarda en ningún sitio.

## Límites

- **5 h 30 min** para aplicar el plan y reparar los tests. Al llegar se corta al agente, se sube lo que había hecho y la ejecución sale en rojo. Lanzándolo otra vez desde la rama del issue, el plan sigue por donde iba. Si no ha dado tiempo a reparar los tests, trae la rama y lanza `/do-test-reparar <plan>` en tu ordenador.
- Al cortar no se paran los contenedores que haya lanzado el agente ni los procesos de otro usuario.
- El agente no puede cambiar ficheros de `.github/workflows/`: GitHub rechaza ese push, con todos los commits.
- No se conversa con él, ni en los comentarios ni de otra forma.
- Con Claude, una sola orden no puede durar más de 10 minutos. Los skills del kit lanzan aparte las recetas largas y las esperan.
- Si **cancelas** la ejecución mientras el agente trabaja, se pierde lo que haya hecho. El comentario queda en `cancelado`.
- Dos ejecuciones sobre la misma rama van en cola.
- No se le pueden pasar más secretos que los dos de arriba.
- No crea pull requests.
- En el propio repositorio de agent-kit no se puede usar.
