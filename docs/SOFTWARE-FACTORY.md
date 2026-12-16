# Software Factory

La Software Factory lleva los issues de un repositorio de GitHub desde que tú los apruebas hasta que se fusionan en la rama de desarrollo. Cada issue pasa por las fases de un proceso (planear, implementar, crear tests, depurar), en un worktree por issue y con agentes de Claude Code que corren cada uno en una VM nueva de [agent-sandbox](AGENT-SANDBOX.md). Cuando la fábrica no puede decidir algo, o cuando da el issue por terminado, te pregunta en el propio issue y espera tu respuesta.

Se maneja desde GitHub: abres un issue, entra en el tablero del proyecto en Backlog y, para aprobarlo, mueves su tarjeta a **Pendiente**.

Esta página es la guía para instalarla **desde cero en una máquina nueva** y dejarla como servicio de systemd. Solo funciona en Linux x86_64; **en Windows no**.

> **Antes de seguir, un riesgo aceptado:** los agentes pueden dejar un hook de git en el clon, y ese hook se ejecutaría en tu máquina con el token de la factoría ([detalle](../software-factory/README.md)). Usa una máquina y un token que puedas permitirte exponer.

## El ejemplo de esta guía

Todos los nombres son inventados. Cámbialos por los tuyos:

| Qué | En el ejemplo |
| --- | --- |
| Usuario de Linux de la máquina | `ana` |
| Cuenta de GitHub dueña del repositorio (la de la fábrica) | `ana-dev` |
| Cuenta de GitHub que responde a las preguntas (opcional) | `ana-revisa` |
| Usuario de Docker | `anadev` |
| Repositorio: un servidor Spring Boot en `servidor/` y un cliente Angular en `cliente/` | `ana-dev/tienda` |
| Rama de desarrollo | `develop` |
| Nombre de la factoría | `tienda` |

## Qué va a quedar en marcha

| Qué | Cómo corre | Quién lo deja puesto |
| --- | --- | --- |
| Docker Engine | Servicio del sistema (`docker.service`) | Su instalador |
| El daemon de `sbx` (las VM) | Servicio del usuario (`sbx-daemon.service`) | **Tú**: `sbx` no instala ninguno |
| La factoría | Servicio del usuario (`software-factory@tienda.service`) | **Tú** |

## Qué ficheros intervienen

| Fichero | Qué es | Cómo aparece |
| --- | --- | --- |
| `~/.config/systemd/user/sbx-daemon.service` | El servicio de `sbx` | Lo copias ([paso 4](#4-crear-el-servicio-de-sbx)) |
| `~/.config/systemd/user/software-factory@.service` | La plantilla del servicio de las factorías | Lo copias ([paso 4](#4-crear-el-servicio-de-sbx)) |
| `.claude/skills/do-software-factory-build/SKILL.md` y `proyecto.sh`, en el repositorio | Cómo se compila y se prueba el proyecto. **Obligatorios** | Los creas ([paso 7](#7-preparar-el-repositorio-del-proyecto)) |
| `.github/ISSUE_TEMPLATE/fabrica.yml`, en el repositorio | Plantilla de issue. Opcional | La creas ([paso 7](#7-preparar-el-repositorio-del-proyecto)) |
| `~/.config/software-factory/tienda.json` | La configuración, con el token (permisos 600) | La crea `software-factory` ([paso 9](#9-crear-la-configuración-de-la-factoría)) |
| `~/.config/com.docker.sandboxes` o el llavero | Los logins de Docker y Claude | Solo, al hacer los logins |
| `~/.local/share/software-factory/factorias/tienda/` | Clon, worktrees y logs | Solo, al arrancar |

Hay que hacer los pasos **en este orden**, con el mismo usuario (que no sea root) y entrando como él, en su escritorio o por `ssh`. Con `su` o `sudo su` no funciona `systemctl --user` («Failed to connect to bus»).

## 1. Instalar los programas

Ubuntu 24.04 o posterior. Si la máquina es virtual, necesita virtualización anidada.

```bash
sudo apt update
sudo apt install -y curl git python3 python3-venv gh
curl -fsSL https://get.docker.com | sudo SBX=1 sh      # Docker Engine y sbx
sudo systemctl enable --now docker
sudo usermod -aG docker,kvm $USER
sudo reboot
```

Si Docker ya estaba instalado, `sbx` se añade con `sudo apt install docker-sbx`. El reinicio **no es opcional**: los servicios del usuario no ven los grupos nuevos hasta entonces. Al volver, comprueba:

```bash
ls -l /dev/kvm && id -nG        # existe, y en la lista salen docker y kvm
docker run --rm hello-world     # sin sudo
git --version                   # 2.38 o posterior
gh --version                    # 2.40 o posterior
```

## 2. Instalar el agent-kit

```bash
git clone https://github.com/logongas/agent-kit.git ~/Documentos/desarrollo/agent-kit
~/Documentos/desarrollo/agent-kit/bin/agent-kit-install.sh --solo-global --con-factory
```

Baja el programa de la fábrica y deja en `~/.local/bin` las órdenes `software-factory`, `agent-sandbox.sh`, `git-manager.sh`, `github-issue.sh` y `github-kanban.sh`. Si avisa de algo que falta, se arregla y se vuelve a lanzar. **Abre una terminal nueva** para tenerlas en el `PATH`.

## 3. Que los servicios arranquen sin iniciar sesión

```bash
sudo loginctl enable-linger $USER
```

Sin esto, los servicios del usuario arrancan al iniciar sesión y se paran al cerrarla.

## 4. Crear el servicio de sbx

Va **antes** de usar `sbx`: si no, la primera orden arranca un daemon suelto colgando de tu sesión, y el servicio ya no puede arrancar.

```bash
sbx daemon stop      # solo si ya habías usado sbx; para todos los sandboxes de la máquina
mkdir -p ~/.config/systemd/user
cp ~/Documentos/desarrollo/agent-kit/software-factory/servicio/*.service ~/.config/systemd/user/
systemctl --user daemon-reload
systemctl --user enable --now sbx-daemon.service
sbx daemon status    # tiene que decir «running»
```

El `cp` copia los dos servicios. Esto es lo que contienen, por si prefieres escribirlos a mano.

`~/.config/systemd/user/sbx-daemon.service`:

```ini
[Unit]
Description=Daemon de Docker Sandboxes (sbx)

[Service]
ExecStart=/usr/bin/sbx daemon start
# No se da por arrancado hasta que responde (`sbx daemon status` sale con 0 aunque esté parado)
ExecStartPost=/bin/sh -c 'i=0; until /usr/bin/sbx daemon status | grep -q running; do i=$$((i+1)); [ $$i -ge 60 ] && exit 1; sleep 1; done'
ExecStop=/usr/bin/sbx daemon stop
Restart=on-failure
RestartSec=10
TimeoutStopSec=120

[Install]
WantedBy=default.target
```

`~/.config/systemd/user/software-factory@.service` (la `@` hace que sirva para todas las factorías: lo que va detrás en `software-factory@tienda` es el `%i`). Se activa en el [paso 10](#10-poner-la-factoría-como-servicio):

```ini
[Unit]
Description=Software Factory (%i)
Requires=sbx-daemon.service
After=sbx-daemon.service
# Sin límite de reintentos: tras un reinicio puede tardar en haber red
StartLimitIntervalSec=0

[Service]
# Un servicio no lee ~/.bashrc ni ~/.profile: el PATH se dice aquí
Environment=PATH=%h/.local/bin:/usr/local/bin:/usr/bin:/bin
ExecStart=%h/.local/bin/software-factory %i
Restart=on-failure
RestartSec=60
# 2 es que las opciones están mal: reintentar no lo arregla
RestartPreventExitStatus=2
# La señal de parar la recibe solo el Engine, que para limpiamente a sus agentes
KillMode=mixed
TimeoutStopSec=180

[Install]
WantedBy=default.target
```

## 5. Entrar en Docker y fijar la política de red

`sbx` pide una cuenta de Docker (gratuita). Con navegador:

```bash
sbx login
```

En un servidor sin navegador, con un [token personal de Docker](https://app.docker.com/settings/personal-access-tokens) con permiso de lectura:

```bash
read -rs DOCKER_PAT && echo "$DOCKER_PAT" | sbx login --username anadev --password-stdin
```

La **política de red** se fija una sola vez. Sin ella no se puede crear ningún sandbox sin una terminal que la pregunte:

```bash
sbx policy init balanced    # si `sbx login` ya te la preguntó, este paso sobra
sbx policy ls               # tiene que salir alguna política
```

No hay que añadir reglas a mano: a cada VM, agent-sandbox le abre internet y le cierra tu red local.

### Si la máquina tiene escritorio: el llavero

`sbx` guarda los logins en el llavero del escritorio (GNOME Keyring o KWallet) si hay uno en marcha, y si no, en un fichero en `~/.config/com.docker.sandboxes` ([documentación de Docker](https://docs.docker.com/ai/sandboxes/configuration/credentials/)).

- **Servidor sin escritorio**: no hay que hacer nada. No instales `gnome-keyring`. Quien pueda leer ese fichero tiene tus credenciales.
- **Máquina con escritorio**: tras un reinicio, el llavero sigue **bloqueado** hasta que alguien inicia sesión gráfica, y la factoría espera hasta entonces. Si no te vale, se puede impedir que `sbx` vea el llavero, en el servicio y al hacer los logins (**esto no está comprobado**):

```bash
mkdir -p ~/.config/systemd/user/sbx-daemon.service.d
printf '[Service]\nEnvironment=DBUS_SESSION_BUS_ADDRESS=unix:path=/dev/null\n' \
    > ~/.config/systemd/user/sbx-daemon.service.d/sin-llavero.conf
systemctl --user daemon-reload
systemctl --user restart sbx-daemon.service
export DBUS_SESSION_BUS_ADDRESS=unix:path=/dev/null   # en la terminal de los logins
sbx login                                             # repetir el login
```

## 6. Preparar la máquina para los agentes

En una terminal:

```bash
agent-sandbox.sh setup
```

Comprueba la máquina, hace el login de Claude y construye la plantilla de las VM (unos 3 minutos y unos 10 GB de disco). Para el login abre Claude: escribe `/login`, entra con tu cuenta y sal con `/exit`. En un servidor sin navegador, abre en otro ordenador la dirección que enseña. **Este login por `ssh` no está comprobado**; si no se completa, la alternativa es una clave de API, `sbx secret set anthropic`, que se paga por uso.

Está listo cuando esto sale sin ningún ✗ y acaba con «Todo listo»:

```bash
agent-sandbox.sh setup --check
```

## 7. Preparar el repositorio del proyecto

La fábrica necesita dos cosas en el repositorio: la **rama de desarrollo** y, en ella, el skill **`do-software-factory-build`**, que dice cómo se compila y se prueba. Sin él no coge ningún issue.

```bash
gh auth login                  # con la cuenta ana-dev
gh auth setup-git
git config --global user.name  "Ana"
git config --global user.email "ana-dev@users.noreply.github.com"

mkdir -p ~/proyectos && cd ~/proyectos
gh repo clone ana-dev/tienda
cd tienda
git switch develop 2>/dev/null || git switch -c develop

# los ficheros de ejemplo vienen con el kit
mkdir -p .claude/skills .github/ISSUE_TEMPLATE
cp -r ~/Documentos/desarrollo/agent-kit/software-factory/brain/java-angular/proyecto/do-software-factory-build .claude/skills/
cp ~/Documentos/desarrollo/agent-kit/software-factory/brain/java-angular/proyecto/ISSUE_TEMPLATE/fabrica.yml .github/ISSUE_TEMPLATE/
```

El ejemplo vale tal cual para un proyecto con `servidor/` (Maven, con `./mvnw`) y `cliente/` (Angular). Para otro, cambia las órdenes de `proyecto.sh`, sin cambiar los nombres de las acciones (`compilar`, `test [filtro]`, `verificar`).

`.claude/skills/do-software-factory-build/proyecto.sh`:

```sh
#!/bin/sh
# Compila y prueba el proyecto: el servidor (Spring Boot con el wrapper de Maven, en servidor/) y el
# cliente (Angular, en cliente/). El uso, en uso() o sin acción.
#
# Es POSIX: se lanza con sh, sin depender del bit de ejecución. Va solo a la raíz del repositorio,
# así que se puede lanzar desde cualquier carpeta.
#
# Códigos de salida: 0 si va bien; el de la orden que falla, o 2 si el uso no es correcto.
set -eu

uso() {
  cat >&2 <<'FIN'
Uso: sh .claude/skills/do-software-factory-build/proyecto.sh <accion> [args]

Acciones:
  compilar        compila el servidor y el cliente, sin tests
  test [filtro]   compila y pasa los tests del servidor y los del cliente; con filtro, solo
                  los del servidor que casan (-Dtest de Maven: una clase, Clase#metodo o un
                  patrón), sin los del cliente
  verificar       todas las pruebas desde un clon limpio
FIN
  exit 2
}

# Instala las dependencias del cliente si faltan o si package-lock.json ha cambiado después de
# instalarlas (npm ci deja node_modules/.package-lock.json).
dependencias_cliente() {
  [ -n "$(find node_modules/.package-lock.json -newer package-lock.json 2>/dev/null)" ] || npm ci
}

cd "$(dirname "$0")/../../.."
[ $# -ge 1 ] || uso
accion=$1
shift
case $accion in
  compilar)
    [ $# -eq 0 ] || uso
    (cd servidor && ./mvnw -q compile)
    (cd cliente && dependencias_cliente && npm run build)
    ;;
  test)
    [ $# -le 1 ] || uso
    (cd servidor && ./mvnw test ${1:+"-Dtest=$1"})
    if [ -z "${1:-}" ]; then
      (cd cliente && dependencias_cliente && npx ng test --no-watch --browsers=ChromeHeadless)
    fi
    ;;
  verificar)
    [ $# -eq 0 ] || uso
    (cd servidor && ./mvnw -q verify)
    (cd cliente && npm ci && npm run build && npx ng test --no-watch --browsers=ChromeHeadless)
    ;;
  *)
    uso
    ;;
esac
```

`.claude/skills/do-software-factory-build/SKILL.md`:

````markdown
---
name: do-software-factory-build
description: Compila y prueba este proyecto (servidor Spring Boot con Maven en servidor/ y cliente Angular en cliente/) con un solo script, proyecto.sh, y una acción - compilar, test [filtro] o verificar. Usarlo siempre que haya que compilar o pasar los tests, en vez de escribir las órdenes de Maven, npm o ng a mano.
argument-hint: "<compilar | test [filtro] | verificar>"
---

# Compilar y probar el proyecto

Todo se hace con `proyecto.sh` y una acción, desde la raíz del repositorio:

```
sh .claude/skills/do-software-factory-build/proyecto.sh <accion> [args]
```

Sale con **0 si va bien**; con cualquier otro código, ha fallado, y su salida (stdout y stderr) dice
por qué. Sin acción, o con una que no conoce, sale con 2 y enseña el uso.

| Acción | Qué hace | Cuándo |
| --- | --- | --- |
| `compilar` | Compila el servidor (`./mvnw -q compile`) y el cliente (`npm run build`), sin tests | Después de cambiar código, para ver que compila |
| `test [filtro]` | Pasa los tests del servidor (`./mvnw test`) y los del cliente (`npx ng test` con Chrome sin ventana). Con `filtro`, solo los del servidor que casan, como `-Dtest` de Maven: una clase (`SaludApiTest`), un método (`SaludApiTest#devuelveOk`) o un patrón; los del cliente no se pasan. Si no casa con ninguno, falla. Un `.spec.ts` no vale como filtro: los del cliente se prueban con `test` sin filtro | Para probar lo que se ha hecho |
| `verificar` | Todas las pruebas desde un clon limpio: `./mvnw -q verify`, y en el cliente `npm ci`, el build y los tests | Es la red de seguridad: comprueba todo de una vez, desde cero. Es la más lenta |

- Las dependencias del cliente se instalan solas (`npm ci`) si faltan o si `package-lock.json` ha
  cambiado; `verificar` las instala siempre.
- El build del cliente necesita red: descarga la hoja de Material Icons de `fonts.googleapis.com`.
- Este skill no se cambia para que pase una prueba: si falla por el entorno (sin red, sin disco, una
  herramienta que falta), se dice, sin tocar el script.
````

`.github/ISSUE_TEMPLATE/fabrica.yml` (opcional; GitHub solo la ofrece si está en la rama por defecto del repositorio):

```yaml
name: Trabajo para la fábrica
description: Algo que tiene que construir la fábrica de software.
body:
  - type: textarea
    id: descripcion
    attributes:
      label: Descripción
      description: Qué se quiere y por qué.
    validations:
      required: true
  - type: checkboxes
    id: planes
    attributes:
      label: Planes
      description: Los planes que necesita el issue. Se escriben en este orden.
      options:
        - label: prd.md
        - label: spec.md
        - label: diseno.md
        - label: tareas.md
```

**Java 25:** en la VM, el Java por defecto es el 21. Si tu proyecto usa el 25, añade a `proyecto.sh`, debajo de `set -eu`:

```sh
export JAVA_HOME=/usr/lib/jvm/java-25-openjdk-amd64
```

Antes de subirlo, prueba que funciona **dentro de una VM**, que es donde lo ejecutará la fábrica (no hace falta Java ni Node en tu máquina):

```bash
agent-sandbox.sh exec --output /tmp/verificar-tienda --project . -- \
    sh .claude/skills/do-software-factory-build/proyecto.sh verificar
```

Cuando pase, súbelo:

```bash
git add .claude/skills/do-software-factory-build .github/ISSUE_TEMPLATE/fabrica.yml
git commit -m "Preparar el proyecto para la Software Factory"
git push -u origin develop
```

## 8. Crear el token de GitHub

Un token **clásico** (los de permisos finos no sirven) de la cuenta `ana-dev`, con los permisos `repo`, `project` y `workflow`: [crearlo](https://github.com/settings/tokens/new?scopes=repo,project,workflow). Cópialo; lo pide el paso siguiente. Si le pones caducidad, apúntala.

Con esa cuenta la fábrica comenta, mueve las tarjetas y sube los commits. Para que GitHub **te avise** cuando pregunta, hace falta una segunda cuenta (`ana-revisa`) con permiso de escritura en el repositorio y en el tablero: GitHub no avisa a una cuenta de sus propias menciones.

## 9. Crear la configuración de la factoría

```bash
cd ~/proyectos/tienda     # desde aquí propone el repositorio
software-factory
```

Pregunta esto (entre corchetes, lo que se usa al pulsar Intro):

```
Repositorio de GitHub (dueño/nombre) [ana-dev/tienda]:
Nombre de la factoría (para guardarla y lanzarla) [tienda]:
Token:                                                      ← pega el token (no se ve)
Brain (el proceso: java-angular) [java-angular]:
Rama de desarrollo (...) [develop]:
Carpeta de la wiki en el proyecto [agents_wiki]:
Carpeta de los planes en el proyecto [agents_plans]:
Persona (vacío = la cuenta del token): ana-revisa
¿Guardarla? [S/n]: s
¿Lanzarla ahora? [S/n]: n                                   ← «n»: la lanzará el servicio
```

Queda en `~/.config/software-factory/tienda.json`. También puedes escribirlo a mano:

```json
{
    "repositorio": "ana-dev/tienda",
    "token": "ghp_EjemploInventadoNoEsUnTokenDeVerdad00",
    "brain": "java-angular",
    "rama": "develop",
    "wiki": "agents_wiki",
    "planes": "agents_plans",
    "persona": "ana-revisa",
    "carpeta_trabajo": "/home/ana/.local/share/software-factory/factorias/tienda"
}
```

```bash
chmod 600 ~/.config/software-factory/tienda.json
```

Los demás campos, en [el fichero de configuración](../software-factory/README.md#el-fichero-de-configuración).

## 10. Poner la factoría como servicio

```bash
systemctl --user enable --now software-factory@tienda.service
journalctl --user -u software-factory@tienda -f
```

Cuando todo va bien, el log acaba así (la primera vez, además, crea el tablero del proyecto):

```
[factory] arranca la factoría repositorio=ana-dev/tienda version=...
[factory] factoría lista tablero=1
[factory] no hay issues espera=5m0s
```

Si falta algo, el log dice qué. Se sale con Ctrl+C (deja de ver el log; la factoría sigue en marcha).

## 11. Comprobar que aguanta un reinicio

```bash
sudo reboot
# al volver, sin iniciar sesión en el escritorio (mejor por ssh):
systemctl --user status sbx-daemon software-factory@tienda      # los dos «active (running)»
agent-sandbox.sh setup --check
```

## 12. El primer issue

```bash
gh issue create -R ana-dev/tienda -t "Listado de productos" -b '### Descripción

Quiero ver en una página la lista de productos con su nombre y su precio.

### Planes

- [ ] prd.md
- [x] spec.md
- [ ] diseno.md
- [x] tareas.md'
```

1. En unos minutos aparece en la columna **Backlog** del tablero. De ahí la fábrica no coge nada.
2. En la web del tablero, arrástrala a **Pendiente**: eso es aprobarlo.
3. Cuando tenga una duda o termine, comenta en el issue y pasa la tarjeta a **Humano**. Contesta marcando las casillas del comentario (y escribiendo lo que pida) y arrastra la tarjeta a **Respondido**.
4. Al aceptar el cierre, fusiona en `develop`, cierra el issue y pasa la tarjeta a **Hecho**.

Más sobre cómo se trabaja, en [Trabajar con la fábrica](../software-factory/README.md#trabajar-con-la-fábrica).

## El día a día

| Para | Orden |
| --- | --- |
| Ver cómo están | `systemctl --user status sbx-daemon 'software-factory@*'` |
| Ver el log | `journalctl --user -u software-factory@tienda -f` |
| Parar | `systemctl --user stop software-factory@tienda` |
| Quitarla del arranque | `systemctl --user disable --now software-factory@tienda` |
| Añadir otra factoría | Crearla con `software-factory` y `systemctl --user enable --now software-factory@<nombre>` |
| Actualizar el kit y la fábrica | `git -C ~/Documentos/desarrollo/agent-kit pull` y `systemctl --user restart 'software-factory@*'` |
| Tras actualizar `sbx` | `systemctl --user restart sbx-daemon` (reinicia también las factorías). **No** `sbx daemon restart`, que deja el daemon fuera del servicio |

## Si no arranca

Un servicio no tiene el mismo entorno que tu terminal. Para comprobar la máquina **como la ve el servicio**:

```bash
systemd-run --user --wait --pipe -p "Environment=PATH=$HOME/.local/bin:/usr/local/bin:/usr/bin:/bin" \
    /bin/sh -c 'agent-sandbox.sh setup --check'
```

| Qué se ve | Causa habitual | Arreglo |
| --- | --- | --- |
| `sbx-daemon.service` no arranca | Ya hay un daemon suelto | `sbx daemon stop` y `systemctl --user restart sbx-daemon` |
| `docker no está listo` o falla `/dev/kvm` | El usuario no está en el grupo, o no has reiniciado desde que se añadió | [Paso 1](#1-instalar-los-programas) |
| Falta el login de Claude, pero lo hiciste | El servicio no puede leer el llavero | [El llavero](#si-la-máquina-tiene-escritorio-el-llavero) |
| sbx pide reiniciar su daemon | Se ha actualizado `sbx` | `systemctl --user restart sbx-daemon` |
| No se crean sandboxes | Falta la política de red | `sbx policy init balanced` |
| sbx pide iniciar sesión | El login de Docker ha caducado o se ha perdido | Repetir el [paso 5](#5-entrar-en-docker-y-fijar-la-política-de-red) |
| `sbx tiene un secreto global «github»` | Lo pusiste para otra cosa | `sbx secret rm github --force` |
| No coge ningún issue | Falta el skill en `develop`, la tarjeta sigue en Backlog o el autor no tiene permiso de escritura | El log dice cuál |
| La factoría se reinicia cada minuto | No puede arrancar (token, configuración, orden que falta) | El log dice cuál ([códigos de salida](../software-factory/README.md#lanzar-una-factoría)) |
| Solo arranca cuando inicias sesión | Falta `enable-linger` | [Paso 3](#3-que-los-servicios-arranquen-sin-iniciar-sesión) |

## Todo lo demás

El detalle de los requisitos, la configuración, las opciones y cómo trabaja la fábrica está en [`software-factory/README.md`](../software-factory/README.md).

Vuelve al [`README.md`](../README.md).
