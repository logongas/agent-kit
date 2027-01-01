#!/usr/bin/env python3
"""Rehace las capturas de la documentación, los PNG de img/.

    bin/capturas/capturas.py                   todas
    bin/capturas/capturas.py instalador        las del instalador, en img/instalador/
    bin/capturas/capturas.py human-markdown    las de human-markdown, en img/human-markdown/
    bin/capturas/capturas.py agent-progress    la de agent-progress, en img/agent-progress/

El instalador se lanza de verdad, en un contenedor de Ubuntu que se borra al acabar, con una copia del kit tal como
está en la carpeta, también lo que no está commiteado. Si una pregunta no es la esperada, falla y dice cuál. Los PNG
solo se cambian si sale todo bien.

Las de human-markdown salen de su app compilada (human-markdown/lib/app), con una copia de la especificación de sus
tests y un herdr simulado: no se manda ninguna petición.

La de agent-progress es lo que pinta con un plan de ejemplo que se crea en la carpeta temporal. Las horas y la ruta que
se ven son inventadas, para que salga siempre igual.

Necesita Chrome o Chromium; para las del instalador, además docker y Rich (vale el que instala agent-progress); para las
de human-markdown, Node y Playwright (el de @playwright/cli), y para la de agent-progress, Rich.
"""

import argparse
import fcntl
import json
import math
import os
import pty
import re
import select
import shutil
import signal
import socket
import struct
import subprocess
import sys
import tempfile
import termios
import time
import uuid
from datetime import datetime
from pathlib import Path

KIT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(KIT / "bin" / "tests" / "vm"))
from probar import empaquetar_kit  # noqa: E402

IMG = KIT / "img"
CHROMES = ("google-chrome", "google-chrome-stable", "chromium", "chromium-browser")
SENALES = {signal.SIGINT, signal.SIGTERM, signal.SIGHUP}


class Fallo(Exception):
    """Algo que impide hacer las capturas; el texto dice qué."""


def lanzar(orden, **opciones):
    """Lanza la orden sin enseñar su salida, que solo se dice si falla."""
    r = subprocess.run(orden, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                       **{"stdin": subprocess.DEVNULL, **opciones})
    if r.returncode:
        salida = r.stdout.decode("utf-8", "replace").strip().splitlines()[-15:]
        raise Fallo("«%s» sale con %d\n%s" % (" ".join(map(str, orden))[:200], r.returncode, "\n".join(salida)))


# ---------- lo que hace falta ----------


def buscar_chrome():
    for nombre in CHROMES:
        if shutil.which(nombre):
            return shutil.which(nombre)
    raise Fallo("falta Chrome o Chromium: instala uno de los dos")


def comprobar_docker():
    if not shutil.which("docker"):
        raise Fallo("falta docker: instálalo (en Ubuntu, sudo apt install docker.io)")
    if subprocess.run(["docker", "info"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL).returncode:
        raise Fallo("docker no responde: mira si está en marcha y si tu usuario puede usarlo (docker info)")


def asegurar_rich():
    """Si este Python no tiene Rich, vuelve a lanzar el script con el del venv de agent-progress."""
    try:
        import rich  # noqa: F401
        return
    except ImportError:
        pass
    datos = Path(os.environ.get("XDG_DATA_HOME") or Path.home() / ".local" / "share")
    venv = datos / "agent-progress" / "venv"
    python = venv / "bin" / "python"
    if Path(sys.prefix) == venv or not python.exists():
        raise Fallo("falta Rich: lanza agent-kit-install.sh, que lo deja con agent-progress")
    os.execv(str(python), [str(python), str(Path(__file__).resolve()), *sys.argv[1:]])


def buscar_playwright():
    """El package.json del @playwright/cli global, que trae Playwright."""
    for orden in ("node", "npm"):
        if not shutil.which(orden):
            raise Fallo("falta %s: instala Node 20 o posterior" % orden)
    r = subprocess.run(["npm", "root", "-g"], stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)
    paquete = Path(r.stdout.decode().strip()) / "@playwright" / "cli" / "package.json"
    if r.returncode or not paquete.is_file():
        raise Fallo("falta Playwright: instálalo con npm install -g @playwright/cli")
    return paquete


# ---------- el contenedor ----------

IMAGEN = "ubuntu:24.04"
# Sin libatomic1 no arranca el Node que baja el instalador
PAQUETES = "git python3 python3-venv curl ca-certificates sudo xz-utils unzip libatomic1"
PROYECTO = "/home/ana/proyectos/reservas-api/main"

PREPARAR = """
export DEBIAN_FRONTEND=noninteractive
apt-get update -q && apt-get install -qy --no-install-recommends %s
useradd -m -s /bin/bash ana
echo 'ana ALL=(ALL) NOPASSWD:ALL' > /etc/sudoers.d/ana
""" % PAQUETES

# El repositorio de git hace falta porque el instalador pone en él su hook
COPIAR_KIT = "mkdir ~/agent-kit && tar -x -C ~/agent-kit && git init -q -b master ~/agent-kit"

IDENTIDAD = "git config --global user.name Ana && git config --global user.email ana@example.com"

# Un claude falso, sin sesión. No va en ~/.local/bin para que esa carpeta falte del PATH, como en una máquina nueva
CLAUDE = """
printf '%s\\n' '#!/bin/sh' "echo '{\\"loggedIn\\": false}'" > /usr/local/bin/claude
chmod +x /usr/local/bin/claude
"""

# El instalador propone la plataforma y la rama según origin; no hace falta que exista
CREAR_PROYECTO = """
git init -q -b main {0} && cd {0}
git remote add origin https://github.com/ana/reservas-api.git
git commit -q --allow-empty -m "Empezar el proyecto"
git update-ref refs/remotes/origin/main HEAD
git symbolic-ref refs/remotes/origin/HEAD refs/remotes/origin/main
""".format(PROYECTO)


class Contenedor:
    """Un Ubuntu recién instalado, con la usuaria «ana» y el kit en ~/agent-kit. Se borra al salir del with."""

    def __init__(self, temporal):
        self.temporal = temporal
        self.nombre = "agent-kit-capturas-" + uuid.uuid4().hex[:12]

    def __enter__(self):
        lanzar(["docker", "pull", "-q", IMAGEN])
        try:
            # Con las señales en espera: cancelar mientras se crea lo dejaría sin borrar. Con --rm y sleep se borra
            # solo aunque maten este proceso
            signal.pthread_sigmask(signal.SIG_BLOCK, SENALES)
            try:
                lanzar(["docker", "run", "-d", "--rm", "--init", "--name", self.nombre, "--hostname", "ubuntu",
                        "-e", "LANG=C.UTF-8", IMAGEN, "sleep", "1800"])
            finally:
                signal.pthread_sigmask(signal.SIG_UNBLOCK, SENALES)
            self.orden(PREPARAR, usuario="root")
            kit = self.temporal / "kit.tar"
            empaquetar_kit(kit)
            with open(kit, "rb") as f:
                self.orden(COPIAR_KIT, stdin=f)
        except BaseException:
            self.__exit__()
            raise
        return self

    def __exit__(self, *_):
        subprocess.run(["docker", "rm", "-f", self.nombre], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                       start_new_session=True)

    def orden(self, orden, usuario="ana", **opciones):
        lanzar(["docker", "exec", "-i", "-u", usuario, self.nombre, "bash", "-lec", orden], **opciones)

    def conversar(self, carpeta, orden, preguntas, codigo=0):
        """Lanza la orden en una terminal, contesta y devuelve la Grabacion. preguntas es [(cómo empieza, respuesta)].

        Con codigo=None no espera a que la orden acabe: se corta tras la última respuesta."""
        print("  %s, en %s" % (orden, carpeta), flush=True)
        pid, fd = pty.fork()
        if pid == 0:
            os.execvp("docker", ["docker", "exec", "-it", "-u", "ana", "-w", carpeta, "-e", "TERM=xterm-256color",
                                 self.nombre, "bash", "-lc", orden])
        fcntl.ioctl(fd, termios.TIOCSWINSZ, struct.pack("HHHH", 50, 200, 0, 0))
        g = Grabacion(fd, carpeta.replace("/home/ana", "~"), orden)
        try:
            for pregunta, respuesta in preguntas:
                g.contestar(pregunta, respuesta)
            if codigo is None:
                return g
            g.acabar()
            pid, estado = 0, os.waitpid(pid, 0)[1]
        finally:
            os.close(fd)
            if pid:
                os.kill(pid, signal.SIGKILL)
                os.waitpid(pid, 0)
        salida = os.waitstatus_to_exitcode(estado) if hasattr(os, "waitstatus_to_exitcode") else estado >> 8
        if salida != codigo:
            raise Fallo("«%s» sale con %d y no con %d. Lo último que ha escrito:\n%s" % (orden, salida, codigo, g.final()))
        return g


class Grabacion:
    """Lo que se ve en una terminal: trozos (texto, si lo ha tecleado la persona)."""

    LIMITE = 400  # segundos como mucho hasta la pregunta siguiente
    QUIETA = 3  # segundos callada para dar por hecho que está esperando una respuesta

    def __init__(self, fd, carpeta, orden):
        self.fd = fd
        self.trozos = [(carpeta + "$ ", False), (orden, True), ("\n", False)]
        self.nuevo = b""  # lo que ha salido desde la última respuesta

    def texto(self):
        return self.nuevo.decode("utf-8", "replace").replace("\r\n", "\n")

    def final(self):
        return "\n".join(self.texto().strip().splitlines()[-15:])

    def leer(self, espera):
        """True si ha llegado algo, False si no en ese tiempo y None si la orden ha acabado."""
        if not select.select([self.fd], [], [], espera)[0]:
            return False
        try:
            trozo = os.read(self.fd, 65536)
        except OSError:  # así acaba en Linux la terminal de un proceso que ha terminado
            return None
        self.nuevo += trozo
        return bool(trozo) or None

    def pregunta_abierta(self):
        """La última línea, si se ha quedado sin acabar y termina como una pregunta."""
        ultima = self.texto().rpartition("\n")[2]
        return ultima if re.search(r"[\]:?>] ?$", ultima) else ""

    def contestar(self, pregunta, respuesta):
        fin = time.monotonic() + self.LIMITE
        while not (self.pregunta_abierta().startswith(pregunta) and self.texto().endswith(" ")):
            llega = self.leer(self.QUIETA)
            if llega is None:
                raise Fallo("acaba sin preguntar «%s». Lo último que ha escrito:\n%s" % (pregunta, self.final()))
            if llega is False and self.pregunta_abierta():
                raise Fallo("tenía que preguntar «%s» y pregunta «%s»" % (pregunta, self.pregunta_abierta().strip()))
            if time.monotonic() > fin:
                raise Fallo("no llega a preguntar «%s». Lo último que ha escrito:\n%s" % (pregunta, self.final()))
        self.trozos += [(self.texto(), False), (respuesta or "⏎", True), ("\n", False)]
        self.nuevo = b""
        os.write(self.fd, (respuesta + "\n").encode())
        # La terminal repite lo tecleado: se quita, porque ya está apuntado
        eco = (respuesta + "\r\n").encode()
        while len(self.nuevo) < len(eco):
            if not self.leer(10):
                raise Fallo("no acepta la respuesta a «%s»" % pregunta)
        if not self.nuevo.startswith(eco):
            raise Fallo("la terminal no repite la respuesta a «%s»" % pregunta)
        self.nuevo = self.nuevo[len(eco):]

    def acabar(self):
        fin = time.monotonic() + self.LIMITE
        while True:
            llega = self.leer(self.QUIETA)
            if llega is None:
                break
            if llega is False and self.pregunta_abierta():
                raise Fallo("hace una pregunta de más: «%s»" % self.pregunta_abierta().strip())
            if time.monotonic() > fin:
                raise Fallo("no acaba. Lo último que ha escrito:\n%s" % self.final())
        self.trozos.append((self.texto(), False))

    def lineas(self, desde="", hasta=None):
        """Las líneas, de Rich, desde la que empieza por un texto hasta la que empieza por otro, las dos incluidas."""
        from rich.text import Text

        todas = [Text()]
        for texto, tecleado in self.trozos:
            for i, parte in enumerate(texto.split("\n")):
                if i:
                    todas.append(Text())
                todas[-1].append_text(Text(parte, "bold #ffd75f") if tecleado else Text.from_ansi(parte))
        while not todas[-1].plain.strip():
            todas.pop()

        def buscar(texto, a_partir):
            for i in range(a_partir, len(todas)):
                if todas[i].plain.startswith(texto):
                    return i
            raise Fallo("no sale ninguna línea que empiece por «%s»" % texto)

        primera = buscar(desde, 0)
        return todas[primera:(buscar(hasta, primera) if hasta else len(todas) - 1) + 1]


# ---------- las imágenes ----------

COLUMNAS = 106  # las justas para que la pregunta de los grupos y su respuesta quepan en una línea


def pintar_terminal(chrome, lineas, titulo, png):
    """Guarda en un PNG una ventana de terminal con esas líneas."""
    from rich.console import Console

    with open(os.devnull, "w") as nada:
        # Sin color_system, Rich no dibuja la parte vacía de las barras de progreso
        consola = Console(record=True, width=COLUMNAS, file=nada, color_system="truecolor")
        for linea in lineas:
            consola.print(linea)
        svg = consola.export_svg(title=titulo)
    # Rich recorta la última línea por abajo, y la letra junta «--» y «//» en un solo signo
    svg = re.sub(r' clip-path="url\(#[^)]*-clip-terminal\)"', "", svg)
    svg = svg.replace("</style>", "text { font-variant-ligatures: none; }\n</style>", 1)
    ancho, alto = (math.ceil(float(x)) for x in re.search(r'viewBox="0 0 ([\d.]+) ([\d.]+)"', svg).groups())
    fichero = png.with_suffix(".svg")
    fichero.write_text(svg, encoding="utf-8")
    # Sin ajustar la ventana al dibujo quedan márgenes blancos
    lanzar([chrome, "--headless", "--user-data-dir=%s" % (png.parent / "chrome"), "--hide-scrollbars",
            "--default-background-color=00000000", "--force-device-scale-factor=1.5",
            "--window-size=%d,%d" % (ancho, alto), "--screenshot=%s" % png, fichero.as_uri()],
           env=dict(os.environ, TMPDIR=str(png.parent)), timeout=60)
    fichero.unlink()
    if not png.is_file():
        raise Fallo("%s no ha dejado la imagen %s" % (chrome, png.name))


def guardar(temporal, destino, nombres):
    destino.mkdir(parents=True, exist_ok=True)
    for nombre in nombres:
        shutil.copyfile(str(temporal / nombre), str(destino / nombre))
        print("✓ %s" % (destino / nombre).relative_to(KIT), flush=True)


# ---------- el instalador ----------

INSTALADOR = "~/agent-kit/agent-kit-install.sh"
CONTINUAR = "¿Continuar?"
SESION_GIT = "¿Iniciar ahora la sesión de GitHub"
SESION_CLAUDE = "¿Iniciar ahora la sesión de Claude?"
GRUPOS = "Grupos de skills"


def capturas_instalador(chrome, temporal):
    from rich.text import Text

    print("Preparando un contenedor de %s…" % IMAGEN, flush=True)
    with Contenedor(temporal) as c:
        print("Lanzando el instalador…", flush=True)
        requisitos = c.conversar("/home/ana", INSTALADOR, [], codigo=1)
        c.orden(CLAUDE, usuario="root")
        c.orden(IDENTIDAD)
        maquina = c.conversar("/home/ana", INSTALADOR, [
            ("¿Instalar human-markdown", "s"),
            ("¿Instalar agent-sandbox", "n"),
            (CONTINUAR, "s"),
            (SESION_GIT, "n"),
            (SESION_CLAUDE, "n"),
        ])
        c.orden(CREAR_PROYECTO)
        # Se corta en «¿Continuar?»: lo que instala después no sale en ninguna captura
        proyecto = c.conversar(PROYECTO, "agent-kit-install.sh", [
            ("¿Preparar también el proyecto de %s?" % PROYECTO, "s"),
            ("agents.config.json — repositorio", ""),
            ("agents.config.json — ramaPrincipalDesarrollo", ""),
            ("agents.config.json — wiki", ""),
            ("agents.config.json — planes", ""),
            ("Números de los grupos", "1 2"),
            ("Versión de Java", ""),
            ("¿Instalar agent-sandbox", "n"),
            ("¿Instalar agent-cloud", "n"),
            (CONTINUAR, "s"),
        ], codigo=None)
    capturas = {
        "requisitos.png": requisitos.lineas(),
        "maquina-preguntas.png": maquina.lineas(hasta=CONTINUAR),
        "maquina-final.png": maquina.lineas(SESION_GIT, SESION_GIT) + [Text("…", "dim")] + maquina.lineas(SESION_CLAUDE),
        "proyecto-config.png": proyecto.lineas(hasta="agents.config.json — planes"),
        "proyecto-grupos.png": proyecto.lineas(GRUPOS, "¿Instalar agent-cloud"),
        "proyecto-resumen.png": proyecto.lineas("Programas:", CONTINUAR),
    }
    for nombre, lineas in capturas.items():
        pintar_terminal(chrome, lineas, "agent-kit-install.sh", temporal / nombre)
    guardar(temporal, IMG / "instalador", capturas)


# ---------- human-markdown ----------


HUMAN_MARKDOWN = KIT / "human-markdown" / "human-markdown.sh"
ESPECIFICACION = KIT / "human-markdown" / "lib" / "back" / "test" / "fixtures" / "banco-cuentas"
VISTAS = ("progreso", "requisitos", "diagramas-entidades", "pantallas", "casos", "pendiente")
PANEL = "w1:p1"

# Un herdr falso con un agente en el panel. Todo lo demás falla: no se puede mandar nada a un agente de verdad
HERDR = """#!/bin/sh
[ "$1 $2" = "agent get" ] || exit 1
echo '{"result":{"agent":{"agent":"claude","agent_status":"idle","pane_id":"%s"}}}'
""" % PANEL

# Argumentos: el package.json de @playwright/cli, Chrome, la URL de la app, la carpeta de los PNG y las vistas
FOTOGRAFIAR = r"""
const [, , paquete, chrome, url, carpeta, ...vistas] = process.argv;
const { chromium } = require('node:module').createRequire(paquete)('playwright-core');

(async () => {
  const navegador = await chromium.launch({ executablePath: chrome });
  const abrir = async (vista) => {
    const pagina = await navegador.newPage({ viewport: { width: 1280, height: 800 }, locale: 'es-ES' });
    const errores = [];
    pagina.on('pageerror', (e) => errores.push(e.message));
    pagina.on('requestfailed', (r) => errores.push(`no se puede bajar ${r.url()}`));
    pagina.on('response', (r) => r.status() >= 400 && errores.push(`${r.status()} en ${r.url()}`));
    const fotografiar = async (nombre) => {
      await pagina.waitForLoadState('networkidle');
      await pagina.evaluate(() => document.fonts.ready);
      await pagina.waitForTimeout(1000); // los diagramas se colocan después de pintarse
      if (new URL(pagina.url()).pathname !== `/${vista}`) errores.push(`se ha ido a ${pagina.url()}`);
      if (errores.length) throw new Error(`${nombre}: ${errores.join('; ')}`);
      await pagina.screenshot({ path: `${carpeta}/${nombre}`, animations: 'disabled' });
    };
    await pagina.goto(url + vista);
    return { pagina, fotografiar };
  };

  for (const vista of vistas) await (await abrir(vista)).fotografiar(`${vista}.png`);

  // El botón del robot sale al pasar el ratón por encima de algo
  const { pagina, fotografiar } = await abrir('entidades');
  await pagina.getByRole('heading', { name: 'Cliente', exact: true }).hover();
  await pagina.getByRole('button', { name: 'Pedir un cambio a Claude sobre esto' }).click();
  await pagina.getByRole('dialog').getByRole('textbox').fill('Añade el teléfono del cliente');
  await fotografiar('peticion.png');
  await navegador.close();
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
"""


class HumanMarkdown:
    """La app en marcha, en un puerto libre, con una copia de la especificación. Se para al salir del with.

    human-markdown.sh apunta el servidor junto a la especificación, así que con una copia solo se para este."""

    def __init__(self, temporal):
        self.spec = temporal / "banco-cuentas" / "spec.json"
        shutil.copytree(str(ESPECIFICACION), str(self.spec.parent))
        herdr = temporal / "bin" / "herdr"
        herdr.parent.mkdir()
        herdr.write_text(HERDR, encoding="utf-8")
        herdr.chmod(0o755)
        self.entorno = dict(os.environ, PATH="%s%s%s" % (herdr.parent, os.pathsep, os.environ["PATH"]))

    def __enter__(self):
        with socket.socket() as s:
            s.bind(("127.0.0.1", 0))
            puerto = s.getsockname()[1]
        # Con las señales en espera: hasta que start acaba, el servidor no está apuntado y nadie sabría pararlo.
        # En otra sesión, para que Ctrl+C tampoco le llegue a start
        signal.pthread_sigmask(signal.SIG_BLOCK, SENALES)
        try:
            lanzar([HUMAN_MARKDOWN, "start", "--spec", self.spec, "--panel", PANEL, "--port", str(puerto)],
                   env=self.entorno, start_new_session=True)
        finally:
            try:
                signal.pthread_sigmask(signal.SIG_UNBLOCK, SENALES)
            except BaseException:
                self.__exit__()
                raise
        return "http://127.0.0.1:%d/" % puerto

    def __exit__(self, *_):
        lanzar([HUMAN_MARKDOWN, "stop", "--spec", self.spec], env=self.entorno, start_new_session=True)


def fotografiar(paquete, chrome, url, temporal):
    # En otra sesión para que Ctrl+C no le llegue dos veces: aquí se le pide que acabe, y Playwright cierra Chrome
    with subprocess.Popen(["node", "-", str(paquete), chrome, url, str(temporal), *VISTAS],
                          stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                          env=dict(os.environ, TMPDIR=str(temporal)), start_new_session=True) as p:
        try:
            salida = p.communicate(FOTOGRAFIAR.encode(), timeout=180)[0]
        except BaseException:
            p.terminate()
            try:
                p.communicate(timeout=10)
            except subprocess.TimeoutExpired:
                p.kill()
            raise
    if p.returncode:
        raise Fallo("no salen las capturas de human-markdown. %s" % salida.decode("utf-8", "replace").strip())


def capturas_human_markdown(chrome, temporal):
    paquete = buscar_playwright()
    print("Arrancando human-markdown…", flush=True)
    with HumanMarkdown(temporal) as url:
        print("Abriendo sus vistas…", flush=True)
        fotografiar(paquete, chrome, url, temporal)
    nombres = [vista + ".png" for vista in VISTAS] + ["peticion.png"]
    vistos = {}
    for nombre in nombres:
        otro = vistos.setdefault((temporal / nombre).read_bytes(), nombre)
        if otro != nombre:
            raise Fallo("%s y %s son iguales" % (otro, nombre))
    guardar(temporal, IMG / "human-markdown", nombres)


# ---------- agent-progress ----------


PLAN = {
    "tareas.md": """# Carrito de la compra

- [Fase 1](tareas-001.md)
- [Fase 2](tareas-002.md)
- [Fase 3](tareas-003.md)
""",
    "tareas-001.md": """# Fase 1 · Guardar el carrito

- [✅] Crear las tablas del carrito
- [✅] Añadir y quitar productos
- [✅] Calcular el total con los descuentos
- [✅] Actualizar la wiki
""",
    "tareas-002.md": """# Fase 2 · La pantalla del carrito

- [✅] Enseñar los productos y el total
- [✅] Cambiar la cantidad de un producto
- [ ] Avisar si un producto se ha agotado
- [ ] Actualizar la wiki
""",
    "tareas-003.md": """# Fase 3 · Pagar

- [ ] Pedir la dirección de envío
- [ ] Pagar con tarjeta
- [ ] Mandar el correo de confirmación
- [ ] Vaciar el carrito al pagar
- [ ] Actualizar la wiki
""",
}
RUTA_PLAN = "~/proyectos/tienda/agents_plans/20261014-091530-0-carrito/tareas.md"


def hora(texto):
    """Esa hora en la zona de este ordenador: agent-progress la enseña igual en cualquiera."""
    return datetime.fromisoformat("2026-10-14T" + texto).astimezone()


def capturas_agent_progress(chrome, temporal):
    sys.path.insert(0, str(KIT / "agent-progress" / "lib"))
    from extraer import extraer
    from pintar import pintar
    from progreso import SEGUNDOS, con_pie
    from sesion import sesiones

    print("Pintando un plan con agent-progress…", flush=True)
    plan = temporal / "plan" / "tareas.md"
    plan.parent.mkdir()
    for nombre, texto in PLAN.items():
        (plan.parent / nombre).write_text(texto, encoding="utf-8")
    # El plan se paró en la fase 2 y se ha vuelto a lanzar: la segunda ejecución está en marcha
    ejecuciones = [{"tipo": "aplicar", "sitio": "local", "inicio": hora("09:32:10"), "fin": hora("09:58:47")},
                   {"tipo": "aplicar", "sitio": "local", "inicio": hora("10:05:21")}]
    (plan.parent / ".tareas.aplicado.json").write_text(
        json.dumps({"sesiones": ejecuciones}, default=datetime.isoformat), encoding="utf-8")
    ahora = hora("10:13:59")
    datos = extraer(plan)
    datos["sesiones"] = sesiones(plan)
    datos["generado"] = ahora.strftime("%Y-%m-%dT%H:%M:%S")
    datos["raiz"]["fichero"] = RUTA_PLAN
    if len(datos["sesiones"]) != len(ejecuciones):
        raise Fallo("agent-progress no lee las ejecuciones del plan de ejemplo: mira si ha cambiado su formato")
    pintar_terminal(chrome, [con_pie(pintar(datos, ahora), SEGUNDOS)], "agent-progress", temporal / "plan.png")
    guardar(temporal, IMG / "agent-progress", ["plan.png"])


# ---------- lanzarlas ----------


PARTES = {"instalador": capturas_instalador, "human-markdown": capturas_human_markdown,
          "agent-progress": capturas_agent_progress}


def cancelar(*_):
    # Una segunda señal no puede cortar la limpieza
    for s in SENALES:
        signal.signal(s, signal.SIG_IGN)
    raise KeyboardInterrupt


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("parte", nargs="?", choices=list(PARTES), help="solo estas capturas; si no se dice, todas")
    args = p.parse_args()
    partes = [args.parte] if args.parte else list(PARTES)
    try:
        chrome = buscar_chrome()
        if "instalador" in partes:
            comprobar_docker()
        if "instalador" in partes or "agent-progress" in partes:
            asegurar_rich()
        if "human-markdown" in partes:
            buscar_playwright()
        for s in SENALES:
            signal.signal(s, cancelar)
        for parte in partes:
            with tempfile.TemporaryDirectory(prefix="agent-kit-capturas-") as temporal:
                PARTES[parte](chrome, Path(temporal))
    except (Fallo, subprocess.SubprocessError, OSError) as e:
        print("ERROR: %s" % e, file=sys.stderr)
        return 1
    except KeyboardInterrupt:
        print("\nCancelado", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
