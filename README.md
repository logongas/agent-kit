# agent-kit

Skills para los agentes de IA [Claude Code](https://claude.com/claude-code) y [OpenCode](https://opencode.ai). Un skill es una orden que le das al agente, como `/do-git-commit`, o algo que el agente sabe hacer y usa solo.

Juntos te dan una forma completa de trabajar en tus proyectos:

- **Issues y git**: creas un issue, trabajas en su propia rama y, al cerrarlo, todo queda en un solo commit.
- **Planes**: el agente te pregunta lo que no sabe, escribe un plan y después lo aplica tarea a tarea.
- **Wiki**: el proyecto guarda su documentación y el agente la lee antes de tocar nada. También aprende de tus correcciones.
- **Tests**: el agente los crea, los pasa y los repara.

Para usarlo hay que hacer dos cosas:

1. [Instalar agent-kit](#instalar-agent-kit), una vez en cada ordenador.
2. [Preparar cada proyecto](#preparar-un-proyecto) en el que lo quieras usar.

Después, mira qué hace cada uno en [Los skills](#los-skills).

## Instalar agent-kit

Se hace una sola vez por ordenador. Estas instrucciones son para Linux.

### Lo que necesitas antes

- **git 2.38 o posterior**. En Ubuntu se instala con `sudo apt install git`. Mira tu versión con `git --version`, porque el instalador no la comprueba.
- **Tu nombre y tu correo en git**, que salen en tus commits:

  ```bash
  git config --global user.name "Tu nombre"
  git config --global user.email "tu@correo"
  ```

- **[Claude Code](https://claude.com/claude-code) u [OpenCode](https://opencode.ai)**. Basta con uno de los dos.
- **Python 3.8 o posterior**. Ubuntu ya lo trae. Compruébalo con `python3 --version`.

No hace falta nada más, tampoco docker ni `sbx`: el resto de programas los pone el instalador si los necesitas.

### Descargarlo e instalarlo

```bash
git clone https://github.com/logongas/agent-kit.git ~/agent-kit
cd ~
~/agent-kit/agent-kit-install.sh
```

Lánzalo desde tu carpeta personal, como en el ejemplo: así instala solo lo del ordenador y no te pregunta por ningún proyecto.

**No muevas ni borres `~/agent-kit`** después de instalarlo: los skills se leen de esa carpeta.

Si falta algún requisito, el instalador te dice cuál y para sin tocar nada. Arréglalo y vuelve a lanzarlo:

![El instalador avisa de que faltan el nombre y el correo de git, y Claude Code u OpenCode](img/instalador/requisitos.png)

### Las preguntas

La opción en mayúscula es la que se elige si solo pulsas Intro: `[S/n]` es que sí y `[s/N]` es que no.

![Las preguntas al instalar agent-kit y la lista de lo que se va a instalar](img/instalador/maquina-preguntas.png)

| Pregunta | Qué contestar |
|---|---|
| ¿Instalar human-markdown…? | `s` si quieres revisar en el navegador las especificaciones que escribe el agente y pedirle cambios desde allí. Se explica en [su página](human-markdown/README.md). |
| ¿Instalar agent-sandbox…? | `s` si quieres que el agente pueda trabajar en una máquina virtual, aislado de tu ordenador. Necesita [más preparación](#preparar-el-sandbox). Si dudas, contesta `n`. |
| ¿Continuar? | Antes te enseña la lista de lo que va a instalar: con `✓`, lo que ya tienes; con `+`, lo que va a poner. Con `s` empieza. Con `n` se cancela sin haber tocado nada. |

Si ahora dices que no a human-markdown o a agent-sandbox, puedes volver a lanzar el instalador otro día y contestar que sí.

La instalación tarda unos minutos. Si algún programa necesita permisos de administrador, te pide tu contraseña.

Mientras instala te ofrece entrar en tus cuentas, si no lo has hecho ya:

![Las preguntas para iniciar sesión y la lista «Te queda por hacer»](img/instalador/maquina-final.png)

| Pregunta | Qué contestar |
|---|---|
| ¿Iniciar ahora la sesión de GitHub, para los issues? | `s` si tienes proyectos en GitHub, y sigue los pasos. Si solo usas GitLab, `n`: su sesión se pide al preparar el proyecto. |
| ¿Iniciar ahora la sesión de Claude? | `s`, y sigue los pasos. Solo sale si tienes Claude Code. |

### «Te queda por hacer»

Es la lista con la que acaba el instalador, como en la imagen anterior: lo que tienes que hacer tú, con la orden de cada cosa. Lo que sale antes es lo que ha hecho él, y no tienes que hacer nada con ello, salvo que haya líneas con `⚠`: son avisos. Ahí queda, por ejemplo, cada sesión a la que has contestado que no. Si la lista no sale, no te queda nada.

Si pone «Abre una terminal nueva», hazlo antes de seguir: en la que tienes abierta aún no funcionan las órdenes que se acaban de instalar. Si pone «Cierra la sesión del ordenador y vuelve a entrar», que puede salir con agent-sandbox, haz eso en su lugar.

Si lo que sale es «No se ha podido instalar», mira los avisos de más arriba y vuelve a lanzar el instalador: solo instala lo que falta.

### Preparar el sandbox

Solo si quieres que el agente pueda aplicar los planes en una máquina virtual, con [`/do-plan-aplicar`](#do-plan-aplicar). Se hace una vez por ordenador y vale para todos tus proyectos. Necesitas:

- Linux en un procesador Intel o AMD de 64 bits (x86_64), con la virtualización activada en la BIOS.
- Python 3.10 o posterior.
- Una cuenta de Docker y otra de Claude.
- Unos 10 GB libres.

1. Si al instalar agent-kit contestaste que no a «¿Instalar agent-sandbox…?», vuelve a lanzar `agent-kit-install.sh` desde tu carpeta personal y contesta que sí. Te pide la contraseña, para instalar docker y `sbx`, el programa de Docker que crea las máquinas virtuales.
2. Si en «Te queda por hacer» pone «Cierra la sesión del ordenador y vuelve a entrar», hazlo. Es la sesión del ordenador: no basta con abrir otra terminal.
3. Lanza en una terminal:

   ```bash
   agent-sandbox.sh setup
   ```

   Te pide entrar en Docker, en el navegador, y después en Claude: se abre Claude Code, escribes `/login`, entras con tu cuenta y sales con `/exit`. Luego prepara la máquina virtual, que tarda unos 5 minutos.

Si no hacía falta cerrar la sesión, el propio instalador te pregunta «¿Preparar ahora agent-sandbox…?». Si contestas que sí, hace el punto 3 por ti.

La orden va comprobando cada cosa: `✓` es que está bien y `✗` que falta algo, y te dice qué hacer. Arréglalo y lanza otra vez la misma orden. Lánzala también si algún día la sesión de Claude caduca.

### Actualizarlo

```bash
cd ~/agent-kit
git pull
```

Con eso se actualizan los skills en todos tus proyectos. Si al acabar avisa de que faltan programas, vuelve a lanzar `agent-kit-install.sh` desde tu carpeta personal.

Solo cuando se añade un skill nuevo de Java, Angular o NestJS hay que volver a lanzarlo también en los proyectos que usan esa tecnología.

## Preparar un proyecto

Se hace una vez en cada proyecto: lo bajas, lanzas el instalador en su carpeta y commiteas lo que ha creado.

### 1. Bajar el proyecto

El proyecto tiene que estar en GitHub o en GitLab y tener al menos un commit. Bájalo con `git-clone.sh`, que ya tienes instalado:

```bash
mkdir -p ~/proyectos
cd ~/proyectos
git-clone.sh https://github.com/mi-usuario/reservas-api.git
```

Crea una carpeta con el nombre del proyecto y, dentro, otra con el nombre de la rama, que es donde está el código. Cuando empieces a trabajar en issues, quedará así:

```
reservas-api/
├── main             ← el proyecto, en su rama de desarrollo
└── issue_34_login   ← el issue 34, en su propia rama
```

La **rama de desarrollo** es la rama donde acaba todo el trabajo: normalmente `main` o `develop`.

Cada issue tiene su propia carpeta, un *worktree* de git, que se crea y se borra con los skills. Así puedes tener varios issues a medias sin cambiar de rama ni mezclar sus cambios, y todo lo del proyecto está junto.

**A mano**, sin `git-clone.sh`, se consigue lo mismo con:

```bash
mkdir reservas-api
git clone https://github.com/mi-usuario/reservas-api.git reservas-api/main
```

La segunda carpeta se tiene que llamar como la rama de desarrollo. Si es `develop`:

```bash
mkdir reservas-api
git clone -b develop https://github.com/mi-usuario/reservas-api.git reservas-api/develop
```

Hazlo a mano la primera vez si trabajas en `develop` pero la rama por defecto del repositorio es otra: `git-clone.sh` no lo sabe hasta que el proyecto está preparado.

**Si ya lo tienes bajado** con un `git clone` normal, también vale. La única diferencia es que las carpetas de los issues quedan junto a tus demás proyectos.

### 2. Lanzar el instalador

En la carpeta donde está el código:

```bash
cd ~/proyectos/reservas-api/main
agent-kit-install.sh
```

Primero pregunta por la configuración del proyecto. Cada pregunta lleva entre corchetes una respuesta propuesta; `⏎` en la imagen es pulsar Intro para aceptarla:

![Las preguntas sobre la configuración del proyecto](img/instalador/proyecto-config.png)

| Pregunta | Qué contestar |
|---|---|
| ¿Preparar también el proyecto de…? | `s`, si la carpeta es la del proyecto. |
| repositorio | `github` o `gitlab`, según dónde esté el proyecto. **Compruébalo**: si el proyecto aún no está conectado a ninguno (no tiene `origin`), propone `gitlab` aunque vaya a estar en GitHub. |
| ramaPrincipalDesarrollo | La rama de desarrollo. Tiene que ser la misma que tienes en esa carpeta. |
| wiki | La carpeta de la documentación del proyecto. Intro. |
| planes | La carpeta de los planes que escribe el agente. Intro. |

Después pregunta qué quieres añadir:

![La lista de grupos y las preguntas de Java, agent-sandbox y agent-cloud](img/instalador/proyecto-grupos.png)

| Pregunta | Qué contestar |
|---|---|
| Números de los grupos que quieres | Los números de las tecnologías que usa el proyecto, separados por espacios. Cada grupo añade skills de esa tecnología y los programas que necesita. Si no usa ninguna, pulsa Intro. |
| Versión de Java del proyecto | La que usa el proyecto. Solo sale si has elegido `java`. |
| ¿Instalar human-markdown…? y ¿Instalar agent-sandbox…? | Son las mismas de antes. Solo salen si aún no los tienes en el ordenador. |
| ¿Instalar agent-cloud…? | `s` si quieres que el agente pueda trabajar en GitHub, sin tener tu ordenador encendido. Necesita [más preparación](#preparar-cloud). Si dudas, contesta `n`. Solo sale en proyectos de GitHub. |

Por último te enseña todo lo que va a hacer. Con `s` empieza; con `n` se cancela sin haber tocado nada:

![La lista de lo que se va a instalar en el ordenador y en el proyecto](img/instalador/proyecto-resumen.png)

Si aún no has entrado en tu cuenta de GitHub, de GitLab o de Claude, te lo vuelve a ofrecer. Acaba con «Te queda por hacer», con los ficheros que tienes que commitear y, si has elegido agent-cloud, lo que le falta.

Para cambiar de grupos más adelante, vuelve a lanzarlo en la misma carpeta y escribe los números de **todos** los que quieres: los que no pongas se quitan.

### 3. Commitear lo que ha creado

| Fichero | Qué es |
|---|---|
| `agents.config.json` | Lo que has contestado |
| `agents_wiki/index.md` | La primera página de la wiki |
| `agents_plans/.gitkeep` | Un fichero vacío, para que git guarde la carpeta de los planes |
| `.gitignore` | Solo cambia si has elegido algún grupo: evita que sus skills se suban al proyecto |
| Tres ficheros en `.github/` | Solo si has dicho que sí a agent-cloud |

Commitéalos y súbelos a la rama de desarrollo antes de crear el primer issue, porque la carpeta de cada issue sale de lo que hay subido:

```bash
git add agents.config.json agents_wiki agents_plans
git add .gitignore   # si has elegido algún grupo
git add .github      # si has dicho que sí a agent-cloud
git commit -m "Preparar el proyecto para agent-kit"
git push
```

**En otro ordenador**, o si otra persona baja el proyecto, hay que instalar allí agent-kit y volver a lanzar `agent-kit-install.sh` en la carpeta del proyecto. Ya no pregunta por la configuración, y los grupos salen marcados: basta con pulsar Intro.

En las carpetas de los issues no hace falta lanzarlo: se preparan solas.

### Lo que tiene que tener el proyecto

| Requisito | Para qué hace falta | Qué pasa si falta |
|---|---|---|
| `origin` en GitHub o GitLab | Es donde están los issues y donde se sube el código | No puedes crear ni cerrar issues con los skills |
| Sesión iniciada: `gh auth login` en GitHub, `glab auth login` en GitLab | Para que el agente cree y cierre los issues | El agente se para y te pide que la inicies |
| La rama de desarrollo, subida a `origin` | De ella salen las ramas de los issues | No se puede crear la rama de un issue. Súbela con `git push -u origin main` (o `develop`) |
| Un `justfile` en la carpeta del proyecto | Le dice al agente cómo se compila, se arranca y se prueba el proyecto | Los planes se aplican, pero sin comprobar los tests, y las carpetas de los issues se crean sin instalar las dependencias |
| Playwright, solo para los tests e2e, los que prueban la aplicación en un navegador | Es el programa con el que se ejecutan | No se pueden crear ni pasar los tests e2e |

El `justfile` y Playwright no los tienes que preparar tú. Abre el agente en la carpeta del proyecto y pídeselo:

```text
Crea el justfile de este proyecto
```

```text
Prepara este proyecto para tests e2e
```

### Preparar cloud

Solo si quieres que el agente pueda aplicar los planes en GitHub, con [`/do-plan-aplicar`](#do-plan-aplicar). Se hace una vez en cada proyecto, porque los ficheros, la clave de Claude y los ajustes se guardan en su repositorio. Solo vale para proyectos de **GitHub**.

1. Si al preparar el proyecto contestaste que no a «¿Instalar agent-cloud…?», vuelve a lanzar `agent-kit-install.sh` en la carpeta del proyecto y contesta que sí.
2. Dale acceso a tu cuenta de Claude. En la carpeta del proyecto:

   ```bash
   claude setup-token
   gh secret set CLAUDE_CODE_OAUTH_TOKEN
   ```

   La primera orden te da una clave, que caduca al año. La segunda te la pide y la guarda como secreto en el repositorio. «Te queda por hacer» nombra también `OPENCODE_API_KEY`: para `/do-plan-aplicar` no hace falta.
3. En la web de GitHub, en el repositorio, entra en *Settings → Pages* y elige **GitHub Actions** en *Source*. Ahí se publican los vídeos y el informe de los tests e2e, en lugar de lo que el repositorio tuviera publicado. En un repositorio privado, depende de tu plan de GitHub que puedas usarlo.
4. Comprueba que el proyecto tiene `justfile`. Si no, [pídele al agente que lo cree](#lo-que-tiene-que-tener-el-proyecto): con él se instalan las dependencias y se pasan los tests en GitHub.
5. Commitea, si no lo has hecho ya, los ficheros que ha creado el instalador (`agents.config.json` y los tres de `.github/`) y el `justfile`, y súbelos a la **rama por defecto** del repositorio en GitHub. Si trabajas en `develop` y la rama por defecto es `main`, tienen que estar también en `main`.

## Los skills

Abre el agente en la carpeta del proyecto y escribe la orden, como en los ejemplos. También puedes pedírselo con tus palabras, como «commitea esto»; menos `/do-pensar` y `/do-plan`, que hay que escribirlos.

En lo que sigue:

- La **carpeta principal** es la que has preparado, `reservas-api/main`, que está en la rama de desarrollo.
- La **carpeta de un issue** es la que se crea para él, como `reservas-api/issue_34_login`.

| Para | Skills |
|---|---|
| [Issues y git](#git) | `/do-git-issue-create`, `/do-git-commit`, `/do-git-update`, `/do-git-issue-close` |
| [Pensar, planificar y programar](#planes) | `/do-pensar`, `/do-plan`, `/do-plan-aplicar`, `/do-agent-progress` |
| [Que el agente aprenda de tus correcciones](#wiki) | `/do-wiki-update` |
| [Pasar, reparar y crear tests](#tests) | `/do-test-reparar`, `/do-test-revisar`, `/do-test-e2e-depurar`, `/do-test-e2e-crear`, `/do-test-e2e-reparar` |
| [Lo que el agente usa solo](#los-que-usa-el-agente-solo) | `k-wiki`, `k-just`, `k-human-markdown`, `k-test-e2e`, `k-test-bombadil`, `playwright-cli` |
| [Una tecnología concreta](#por-tecnología) | Los de Java, Angular y NestJS |

### Git

Con estos cuatro llevas un issue de principio a fin: lo creas, commiteas en su carpeta, traes lo nuevo de la rama de desarrollo si te hace falta y lo cierras.

`/do-git-issue-create`, `/do-git-commit` y `/do-git-issue-close` te enseñan lo que van a hacer y esperan a que digas que sí. Si no te gusta algo, pide que lo cambie.

Si hay **conflictos**, el agente los resuelve, te enseña en una tabla cómo lo ha hecho y te pregunta si continúa, lo deja como estaba o cambia algo.

#### `/do-git-issue-create`

Crea un issue y la carpeta donde vas a trabajar en él.

```text
/do-git-issue-create Hay que crear una pantalla de login
```

- **Dónde**: en la carpeta principal.
- **Qué pregunta**: te enseña el título, la descripción y el tipo del issue (si es algo nuevo, un error...), y el nombre de la rama. Revisa bien el título, porque será el mensaje del commit final.
- **Qué deja**: el issue en GitHub o GitLab, su rama ya subida y su carpeta, al lado de la principal, con las dependencias instaladas si el proyecto tiene `justfile`. Lleva también los skills de Java, Angular o NestJS del proyecto.
- **Qué no hace**: no cambia nada en la carpeta principal. Lo que tengas allí sin commitear o sin subir no pasa a la del issue, ni tampoco otros ficheros que git ignora, como un `.env`.

Después, abre el agente en la carpeta del issue y trabaja allí.

#### `/do-git-commit`

Commitea los cambios pendientes, un commit por cada funcionalidad o arreglo, y los sube.

```text
/do-git-commit
```

```text
/do-git-commit solo lo del exportador, es un fix
```

- **Dónde**: funciona distinto según la carpeta.
  - **En la de un issue**: hace los commits y los sube a la rama del issue. No crea ni cierra issues.
  - **En la principal**: es el atajo para cambios pequeños, sin crear antes el issue. Por cada commit crea su issue y, después de subirlo, lo cierra.
- **Qué pregunta**: te enseña una tabla con el mensaje y los ficheros de cada commit.
- **Qué deja**: los cambios commiteados y subidos.
- **Qué no hace**: no junta el trabajo del issue con la rama de desarrollo. Eso lo hace `/do-git-issue-close`.

#### `/do-git-update`

Trae a tu rama lo último de la rama de desarrollo y la sube. Úsalo cuando necesites algo que ha entrado en ella después de empezar el issue.

```text
/do-git-update
```

- **Dónde**: en la carpeta de un issue. En la principal también sirve, para ponerla al día.
- **Qué pregunta**: nada, salvo que haya conflictos.
- **Qué deja**: tu rama al día y subida.
- **Qué no hace**: si tienes algo sin commitear, se para y no toca nada. Lanza antes `/do-git-commit`.

#### `/do-git-issue-close`

Termina un issue: lleva su trabajo a la rama de desarrollo y lo recoge todo.

```text
/do-git-issue-close 34
```

- **Dónde**: en la carpeta principal, con todo lo del issue ya commiteado.
- **Qué pregunta**: te enseña el commit que va a hacer y lo que va a borrar. Si no le das el número, te enseña los issues abiertos y te pregunta cuál.
- **Qué deja**: un solo commit en la rama de desarrollo, como `feat(#34):Crear una pantalla de login`, ya subido, y el issue cerrado.
- **Qué borra**: la carpeta del issue y su rama, también en GitHub o GitLab. Los commits intermedios desaparecen: solo queda el final.
- **Qué no hace**: no toca lo que tengas sin commitear en la carpeta principal. En ese caso no puede ponerla al día y te avisa.

### Planes

Para algo que no sea muy pequeño, primero se hace un plan con el agente y después, en otra sesión, se aplica. Si aún no sabes qué hacer, empieza por `/do-pensar`.

#### `/do-pensar`

Te ayuda a encontrar la solución a un problema, hablando como con un compañero de trabajo: te propone ideas, te dice cuál elegiría y te avisa si ve un problema en las tuyas.

```text
/do-pensar los alumnos reservan aulas que luego no usan
```

- **Dónde**: en la carpeta del proyecto, para que pueda mirar el código y la wiki.
- **Qué pregunta**: poco, y siempre como parte de la conversación.
- **Qué deja**: cuando se lo pidas, un resumen de lo hablado que empieza por `/do-plan`. Cópialo y pégalo en una sesión nueva para hacer el plan.
- **Qué no hace**: no cambia nada del proyecto ni guarda ningún fichero. Si cierras la sesión sin copiar el resumen, no queda en el proyecto.

Si ya sabes lo que quieres, no te hace falta: ve directamente a `/do-plan`.

#### `/do-plan`

Prepara un plan contigo.

```text
/do-plan exportar el listado de reservas a CSV
```

- **Dónde**: normalmente en la carpeta del issue. Úsalo con el modelo Opus (`/model opus`); con otro, te avisa y te pregunta si sigue.
- **Qué pregunta**: todo lo que no le has dicho, y te recomienda una respuesta. Si hay un plan sin aplicar, pregunta también si es la continuación. Al final pregunta si guarda el plan.
- **Qué deja**: una carpeta dentro de `agents_plans/` con el plan y su lista de tareas. Si son muchas, te propone repartirlas en fases. Si es algo grande, puedes hacer varios planes, cada uno a partir del anterior: especificación, análisis, diseño y tareas.
- **Qué no hace**: no cambia nada más del proyecto, y no guarda el plan hasta que le dices que sí.

#### `/do-plan-aplicar`

Hace lo que dice un plan, tarea a tarea.

```text
/do-plan-aplicar
```

```text
/do-plan-aplicar en cloud
```

- **Dónde**: en una sesión nueva, en la carpeta donde está el plan.
- **Qué pregunta**: si el último plan sin aplicar es el que quieres, si te abre [las barras de progreso](#do-agent-progress) y en cuál de estos sitios lo aplica. Solo te ofrece los que puedes usar:

  | Sitio | Dónde trabaja el agente | Dónde quedan los cambios |
  |---|---|---|
  | **Local** | En esa misma sesión, a la vista. Usa el modelo Sonnet (`/model sonnet`); con otro, te avisa. | En tu carpeta, sin commitear |
  | **Sandbox** | En una máquina virtual, aislado de tu ordenador. Se abre una ventana en la que ves lo que hace y contestas a sus preguntas. No toques la carpeta hasta que acabe. | En tu carpeta, sin commitear |
  | **Cloud** | En GitHub, aunque apagues el ordenador. No te pregunta nada: lo que no esté en el plan lo decide él. Ves cómo va en un comentario del issue. | Commiteados en la rama del issue: tráelos con `git pull` |

  Antes de usarlos la primera vez hay que [preparar el sandbox](#preparar-el-sandbox), una vez por ordenador, o [preparar cloud](#preparar-cloud), una vez en cada proyecto. En los dos trabaja siempre Claude, con Sonnet; para usar otro modelo, dilo: `/do-plan-aplicar en el sandbox con opus`.

- **Qué deja**: las tareas hechas y marcadas con `✅` en el plan, y la wiki al día. Al acabar el plan pasa todos los tests y repara lo que falle, como [`/do-test-reparar`](#do-test-reparar). Lee el resumen: dice qué tests ha cambiado y cuáles propone borrar.
- **Si una tarea falla**, la marca con `❌` y se para. Arregla lo que falla, vuelve a poner `- [ ]` en esa tarea del plan y lanza otra vez `/do-plan-aplicar`: sigue por donde iba.
- **Qué no hace**: en local y en el sandbox no commitea; hazlo tú con `/do-git-commit`. En cloud tampoco cierra el issue: revísalo y ciérralo con `/do-git-issue-close`.

En cloud todo tiene que estar commiteado y subido; si solo falta el plan, te ofrece subirlo. Si lo lanzas desde la carpeta principal, crea él el issue y su rama, pero no su carpeta: mira los cambios en GitHub.

#### `/do-agent-progress`

Abre una ventana con las barras de progreso de un plan: el total, cada fase y la tarea que se está haciendo. Debajo salen todas las ejecuciones del plan, con cuándo empezó cada una y cuánto duró. Se actualiza sola.

![Las barras de progreso de un plan con tres fases, la tarea que se está haciendo y sus dos ejecuciones: una acabada y otra en marcha](img/agent-progress/plan.png)

```text
/do-agent-progress
```

- **Dónde**: en la carpeta donde está el plan. `/do-plan-aplicar` te ofrece abrirla, salvo en cloud, donde el progreso sale en el issue.
- **Qué pregunta**: qué plan, si no está claro. También puedes decirle el nombre de su carpeta.
- **Qué deja**: solo la ventana. Se sale con `q`.
- **Qué no hace**: no cambia el plan ni lo aplica.

Si abres el agente dentro de [herdr](https://herdr.dev), una terminal para agentes, la ventana también te avisa cuando está bloqueado o se ha parado sin acabar. Con un plan en el sandbox no avisa: mira la ventana en la que se aplica.

### Wiki

La wiki es la documentación del proyecto. El agente la lee antes de trabajar y la actualiza al aplicar un plan, así que no tienes que escribirla tú.

#### `/do-wiki-update`

Hace que el agente aprenda de tus correcciones. Cuando corriges a mano código que ha escrito él, busca por qué lo has cambiado y escribe la regla general en la wiki, para que no repita el error.

```text
/do-wiki-update
```

```text
/do-wiki-update HEAD~3..HEAD
```

- **Dónde**: en la carpeta donde has hecho las correcciones. Mira los cambios sin commitear; también puedes darle un commit, un rango de commits o una ruta.
- **Qué pregunta**: el motivo de una corrección, si no lo ve claro.
- **Qué deja**: la wiki cambiada y un resumen de lo que ha aprendido. Si otras partes del código no cumplen una regla nueva, te las dice.
- **Qué no hace**: no toca el código ni commitea.

Commitea lo que ha hecho el agente **antes** de corregirlo. Así solo mira tus correcciones.

### Tests

Todos necesitan que el proyecto tenga su [`justfile`](#lo-que-tiene-que-tener-el-proyecto), menos `/do-test-revisar`. Ninguno commitea.

#### `/do-test-reparar`

Compila, pasa todos los tests del proyecto y repara lo que falle.

```text
/do-test-reparar
```

- **Dónde**: en la carpeta donde estás trabajando. `/do-plan-aplicar` ya lo hace al acabar un plan; lánzalo tú cuando fallen los tests.
- **Qué pregunta**: nada.
- **Qué deja**: el código arreglado, si el error es del código, o el test cambiado, si es el test el que ya no vale. Repara y vuelve a pasarlo todo hasta que no falla nada, 3 veces como mucho, y te cuenta qué ha hecho y qué sigue fallando.
- **Qué no hace**: no borra ningún test; te dice cuáles borraría y por qué. Lo que no tiene claro no lo toca.

#### `/do-test-revisar`

Mira los tests que se han cambiado y te dice si siguen comprobando lo importante o si solo se han cambiado para que pasen.

```text
/do-test-revisar
```

- **Dónde**: en la carpeta donde están los cambios, antes de commitearlos. También puedes darle los ficheros de test que quieres revisar.
- **Qué pregunta**: nada.
- **Qué deja**: un informe con `✅` o `❌` en cada test, y el motivo de los rechazados.
- **Qué no hace**: no cambia nada ni ejecuta los tests.

#### Los tests e2e

Prueban la aplicación en un navegador, como lo haría una persona. El proyecto tiene que estar [preparado para ellos](#lo-que-tiene-que-tener-el-proyecto). Cada test sale de tres pasos:

1. **Escenario**: lo que hace el usuario y lo que tiene que ver. Lo decides tú, y lleva un número, como `ESC-01`.
2. **Guion**: lo que la aplicación hace de verdad al seguir ese escenario. Lo escribe el agente, en un fichero `.guion.md`.
3. **Test**: el que se ejecuta. Lo escribe el agente a partir del guion, en un fichero `.spec.ts`.

Lo normal es no lanzar estos skills a mano. Pide los tests e2e en `/do-plan`: el agente escribe contigo los escenarios, y el plan lleva una tarea para cada guion y otra para cada test. Si los lanzas tú, hazlo en la carpeta principal o en la del issue. No preguntan nada.

#### `/do-test-e2e-depurar`

Comprueba que la aplicación hace lo que dice un escenario y escribe su guion.

```text
/do-test-e2e-depurar agents_plans/20270110-101500-34-login/spec.md ESC-01 front/e2e/login/test-001-entrar.guion.md
```

- **Qué le das**: el fichero con los escenarios, el número del que quieres y el guion que tiene que crear, que lleva el mismo número (`ESC-01`, `test-001-…`).
- **Qué deja**: el guion. Si la aplicación no hace lo que dice el escenario, arregla antes su código, hasta 5 veces.
- **Qué no hace**: no cambia el escenario. Si no consigue que se cumpla, no deja guion y te dice por qué.

#### `/do-test-e2e-crear`

Escribe el test a partir de su guion.

```text
/do-test-e2e-crear front/e2e/login/test-001-entrar.guion.md
```

- **Qué le das**: el guion.
- **Qué deja**: el test, junto al guion. Antes comprueba que pasa, que falla cuando tiene que fallar y que hace lo que dice el guion.
- **Qué no hace**: no toca la aplicación ni el guion. Si no lo consigue en 3 intentos, no deja test y te dice por qué.

#### `/do-test-e2e-reparar`

Repara un test e2e que falla.

```text
/do-test-e2e-reparar front/e2e/login/test-001-entrar.spec.ts
```

- **Qué le das**: el test que falla. Para repararlos todos, usa `/do-test-reparar`.
- **Qué deja**: la aplicación arreglada, si el error es suyo, o el test cambiado, si es el test el que ya no vale. Si lo que probaba se ha quitado a propósito, borra el test y su guion.
- **Qué no hace**: no cambia el escenario ni el guion. Si no sabe de quién es el fallo, no toca nada y te lo cuenta.

### Los que usa el agente solo

No tienes que lanzarlos: el agente los usa cuando le hacen falta.

| Skill | Para qué lo usa |
|---|---|
| `k-wiki` | Leer la documentación del proyecto y escribir en ella |
| `k-just` | Compilar, arrancar, parar y probar el proyecto con su `justfile`, y crearlo si se lo pides |
| `k-human-markdown` | Escribir especificaciones que revisas en el navegador, con [human-markdown](human-markdown/README.md) |
| `k-test-e2e` | Saber cómo se hacen los tests e2e y preparar el proyecto para ellos |
| `k-test-bombadil` | Hacer tests que recorren la aplicación al azar durante horas en busca de errores, con [Bombadil](https://github.com/antithesishq/bombadil). Pídeselo si los quieres |
| `playwright-cli` | Manejar un navegador para probar páginas web |

### Por tecnología

También los usa el agente solo, pero únicamente en los proyectos en los que has elegido su grupo al [prepararlos](#2-lanzar-el-instalador).

| Grupo | Skill | Para qué |
|---|---|---|
| `java` | `java-spring-framework` | Aplicaciones con Spring Boot 4 y Spring Framework 7 |
| `angular` | `angular-developer` | Aplicaciones con Angular |
| `angular` | `angular-material-developer` | Los componentes y los temas de Angular Material |
| `nestjs` | `nestjs` | Empezar o ampliar una aplicación con NestJS |
| `nestjs` | `nestjs-feature` | Crear o cambiar los endpoints de la API |
| `nestjs` | `nestjs-data` | Bases de datos |
| `nestjs` | `nestjs-auth` | Inicio de sesión y permisos |
| `nestjs` | `nestjs-testing` | Tests |
| `nestjs` | `nestjs-production` | Preparar la aplicación para producción |
