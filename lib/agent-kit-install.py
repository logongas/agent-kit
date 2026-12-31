#!/usr/bin/env python3
# agent-kit-install.py — instala el agent-kit con enlaces simbólicos.
#
# El kit tiene dos tipos de elementos, repartidos en grupos (global, java,
# angular…) con el mismo nombre en las dos carpetas:
#   - skills/<grupo>/<skill>/SKILL.md  → se enlaza la carpeta en .claude/skills
#   - agents/<grupo>/<agente>.md        → se enlaza el fichero en .claude/agents
#     (AGENTS.md no es un agente: es la documentación de la carpeta)
#   - <grupo>/<nombre>.instalar.py (opcional) → lo que hay que instalar en el
#     ordenador para que funcione el skill o agente <nombre> (ver programas_de_skills())
# Un grupo puede estar solo en una de las dos carpetas; si está en las dos,
# se pregunta una sola vez y se instalan sus skills y sus agentes.
#
# Tres formas de lanzarlo (ver leer_argumentos()):
#   - Sin opciones y con terminal pregunta todo (decidir()), enseña la lista y pide confirmación; con
#     --human-markdown, --agent-sandbox, --agent-cloud, --all o --groups no lo pregunta: instala la base y lo
#     pedido. Exige git configurado y un agente (requisitos_que_faltan()) y, con terminal, ofrece los pasos que
#     necesitan a la persona (ofrecer()). Sin opciones ni terminal instala lo que dice agents.config.json. La base son los programas
#     (programas_necesarios()), los skills y agentes globales, en ~/.claude, y los comandos del kit, en
#     ~/.local/bin (instalar_globales()). En el proyecto enlaza los grupos en ./.claude, crea
#     agents.config.json y las carpetas de la wiki y de los planes.
#   - --only-tools: solo los programas. Es lo que usan el Dockerfile de agent-sandbox y agent-cloud.
#   - --update: solo lo del kit en la máquina, sin programas ni proyecto. Es lo que lanza el hook post-merge.
# En una VM de agent-sandbox y en GitHub Actions (sitio()) solo hay --only-tools, se pida o no.
#
# Las aplicaciones que ya están instaladas (su lanzador de ~/.local/bin apunta al kit) se ponen al día siempre.
# human-markdown y agent-cloud se guardan en agents.config.json; agent-sandbox no, porque es de la máquina.
# También siempre limpia lo que dejó la Software Factory, que ya no existe (ver
# limpiar_software_factory()).
#
# Solo toca enlaces que apuntan al kit: una carpeta o fichero real o un enlace
# a otro sitio con el mismo nombre se respeta y se avisa.
#
# En Windows (es_windows()) hace lo mismo con enlaces simbólicos de verdad, así que exige el
# Modo de desarrollador y core.symlinks=true en el kit (ver comprobar_windows()); sus comandos
# van en %USERPROFILE%\.local\bin como .cmd (más el enlace para Git Bash) y esa carpeta se añade
# al PATH del usuario en el registro. agent-sandbox no está soportado.
#
# Solo biblioteca estándar, Python 3.8 o posterior.

import sys

if sys.version_info < (3, 8):
    sys.stderr.write(
        "agent-kit-install necesita Python 3.8 o posterior (esto es Python %d.%d)\n"
        % (sys.version_info[0], sys.version_info[1])
    )
    sys.exit(1)

import argparse
import codecs
import contextlib
import hashlib
import json
import ntpath
import os
import platform
import re
import shutil
import subprocess
import tarfile
import tempfile
import urllib.request
import zipfile
from pathlib import Path

KIT = Path(__file__).resolve().parents[1]  # <kit>/lib/agent-kit-install.py
TIPOS = ("skills", "agents")  # carpeta del kit = carpeta dentro de .claude
MARCA_INI = "# >>> agent-kit (lo gestiona agent-kit-install.sh, no editar) >>>"
MARCA_FIN = "# <<< agent-kit <<<"
CLAVE_CONFIG = "logongas/agent-kit"  # clave de agents.config.json con los grupos y aplicaciones del proyecto
APLICACIONES = ("human-markdown", "agent-sandbox", "agent-cloud")  # nombres de las aplicaciones, también en el config (agent-sandbox nunca se guarda)
LANZADOR_AGENT_SANDBOX = "agent-sandbox.sh"  # nombre de su comando en ~/.local/bin
LANZADOR_AGENT_CLOUD = "agent-cloud.sh"  # nombre de su comando en ~/.local/bin
ETIQUETA_AGENT_CLOUD = "agent-cloud"  # la etiqueta de GitHub que lanza su workflow
LANZADOR_HUMAN_MARKDOWN = "human-markdown.sh"  # nombre de su comando en ~/.local/bin
LANZADORES_ANTIGUOS_HUMAN_MARKDOWN = ("human-markdown",)  # los nombres que tuvo antes

HOOK_POST_MERGE = '#!/bin/sh\nexec "%s/agent-kit-install.sh" --update\n'
HOOKS_POST_MERGE_ANTIGUOS = (  # los que puso el kit antes: se cambian por el de ahora
    '#!/bin/sh\nexec "%s/agent-kit-install.sh" --solo-global\n',
    '#!/bin/sh\nexec "%s/bin/agent-kit-install.sh" --solo-global\n',
)
RUTA_PRE_COMMIT = "human-markdown/lib/pre-commit"  # el script que llama el hook pre-commit
RUTA_ANTIGUA_PRE_COMMIT = "human-markdown/bin/pre-commit"  # donde estaba antes
HOOK_PRE_COMMIT = (
    "#!/bin/sh\n"
    'script="$(git rev-parse --show-toplevel)/%s"\n'
    '[ ! -x "$script" ] || exec "$script"\n'
) % RUTA_PRE_COMMIT

# La deja en la imagen de la VM el Dockerfile de agent-sandbox (ver sitio())
MARCA_SITIO = Path("/etc/agent-kit-sitio")

RE_JAVA = re.compile(r"[1-9]\d?\Z")  # la versión de Java de agents.config.json


class Cancelado(Exception):
    pass


class ConfigInvalido(Exception):
    """agents.config.json no se puede leer o no tiene la forma esperada: no se toca."""


# ---------- utilidades ----------


# Lo que se escribe es de tres clases, y se tienen que distinguir de un vistazo: lo que hace el instalador
# (info() dentro de un paso()), lo que ha ido mal (aviso()) y lo que tiene que hacer la persona, que no se
# escribe por el camino: se apunta en PENDIENTE y sale al final (resumen_final()).

COLORES = {"negrita": "1", "tenue": "2", "rojo": "31", "verde": "32", "amarillo": "33", "cian": "36"}
COLOR_DE_SIGNO = {"✓": "verde", "+": "verde", "~": "amarillo", "-": "amarillo", "⚠": "amarillo", "✗": "rojo"}

# El paso en marcha: su título, que se escribe con su primera línea, y si ya se ha escrito
PASO = {"titulo": None, "escrito": False}

# Cuántos avisos ha habido, para decirlo al acabar
AVISOS = {"cuantos": 0}


def con_color(flujo):
    """¿Se pueden usar colores? Solo en una terminal, y nunca con NO_COLOR (https://no-color.org)."""
    return flujo.isatty() and not os.environ.get("NO_COLOR") and os.environ.get("TERM") != "dumb"


def color(texto, *estilos, flujo=None):
    if not con_color(flujo or sys.stdout):
        return texto
    return "\033[%sm%s\033[0m" % (";".join(COLORES[e] for e in estilos), texto)


def pintar(texto, flujo):
    """Da color al signo con el que empieza cada línea y a las órdenes, que van entre `acentos`."""
    if not con_color(flujo):
        return texto
    texto = re.sub(r"`[^`\n]+`", lambda m: color(m.group(), "cian", flujo=flujo), texto)
    return re.sub(
        r"(?m)^( *)([✓+~⚠✗-])(?= )",
        lambda m: m.group(1) + color(m.group(2), "negrita", COLOR_DE_SIGNO[m.group(2)], flujo=flujo),
        texto,
    )


def escribir_titulo_del_paso():
    if PASO["titulo"] and not PASO["escrito"]:
        PASO["escrito"] = True
        print(color(PASO["titulo"], "negrita"), flush=True)


def info(texto=""):
    escribir_titulo_del_paso()
    print(pintar(texto, sys.stdout), flush=True)


def aviso(texto):
    escribir_titulo_del_paso()
    AVISOS["cuantos"] += 1
    limpio = texto.lstrip(" ")
    sangria = "  " if PASO["titulo"] or limpio != texto else ""
    print(pintar("%s⚠ %s" % (sangria, limpio), sys.stderr), file=sys.stderr, flush=True)


def titulo(texto, estilo="cian"):
    """El título de una de las partes de la salida."""
    info()
    info(color("── %s ──" % texto, "negrita", estilo))


@contextlib.contextmanager
def paso(nombre, callado=False):
    """Un paso de la instalación. Su título solo sale si dentro se escribe algo; si no ha cambiado nada, queda en
    una línea o, con callado, en ninguna."""
    PASO.update(titulo=nombre, escrito=False)
    try:
        yield
        if not PASO["escrito"] and not callado:
            PASO["titulo"] = None
            info("✓ %s: %s" % (nombre, color("sin cambios", "tenue")))
    finally:
        PASO.update(titulo=None, escrito=False)


def es_windows():
    return os.name == "nt"


def home():
    return Path.home()


def datos_usuario():
    """Carpeta de datos del usuario (XDG_DATA_HOME o ~/.local/share)."""
    return Path(os.environ.get("XDG_DATA_HOME") or str(home() / ".local" / "share"))


def sin_prefijo_largo(ruta):
    """En Windows, quita el prefijo \\\\?\\ (rutas largas) que pueden devolver os.readlink y realpath."""
    if es_windows():
        if ruta.startswith("\\\\?\\UNC\\"):
            return "\\\\" + ruta[len("\\\\?\\UNC\\"):]
        if ruta.startswith("\\\\?\\"):
            return ruta[len("\\\\?\\"):]
    return ruta


def real(ruta):
    """La ruta resuelta (sin enlaces) y sin el prefijo de rutas largas de Windows."""
    return sin_prefijo_largo(os.path.realpath(str(ruta)))


def norm(ruta):
    """La ruta resuelta lista para comparar (en Windows no distingue mayúsculas ni / de \\)."""
    return os.path.normcase(real(ruta))


def leer_enlace(ruta):
    """A dónde apunta el enlace, sin el prefijo de rutas largas de Windows."""
    return sin_prefijo_largo(os.readlink(str(ruta)))


def resto_bajo(ruta, base):
    """Lo que sigue a base en la ruta (las dos se resuelven y comparan con norm), tal como se
    escribe en la ruta; None si la ruta no está dentro de base o es la propia base."""
    r = real(ruta)
    prefijo = real(base).rstrip(os.sep) + os.sep
    if not os.path.normcase(r).startswith(os.path.normcase(prefijo)):
        return None
    return r[len(prefijo):]


def bajo(ruta, base):
    """¿La ruta (ya resuelta) está dentro de la carpeta base (y no es ella)?"""
    return resto_bajo(ruta, base) is not None


def en_kit(ruta):
    return bajo(ruta, KIT)


def interactivo():
    return sys.stdin is not None and sys.stdin.isatty()


def preguntar(texto):
    """Lee una respuesta de la terminal. Ctrl+C o fin de entrada cancelan."""
    try:
        return input(texto)
    except (EOFError, KeyboardInterrupt):
        print(file=sys.stderr, flush=True)
        raise Cancelado()


def preguntar_valor(texto, defecto):
    r = preguntar("%s [%s] " % (texto, defecto))
    return r if r != "" else defecto


def preguntar_si(texto, defecto):
    """defecto: True (S/n) o False (s/N)."""
    r = preguntar("%s [%s] " % (texto, "S/n" if defecto else "s/N"))
    if r == "":
        return defecto
    return r[0] in "sSyY"


def escribir_texto(ruta, texto, modo="w"):
    with open(str(ruta), modo, encoding="utf-8", newline="\n") as f:
        f.write(texto)


def hacer_ejecutable(ruta):
    modo = os.stat(str(ruta)).st_mode
    os.chmod(str(ruta), modo | 0o111)


def forzar_enlace(origen, dest):
    """Equivale a ln -sfn: deja en dest un enlace a origen, sustituyendo un enlace anterior."""
    dest = Path(dest)
    if os.path.lexists(str(dest)):
        dest.unlink()
    dest.symlink_to(str(origen), target_is_directory=Path(origen).is_dir())


def ejecutar(cmd, **kw):
    """Lanza una orden y devuelve (código, salida), o (None, '') si no se pudo lanzar."""
    try:
        r = subprocess.run(
            cmd,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            universal_newlines=True,
            encoding="utf-8",
            errors="replace",
            **kw
        )
    except (OSError, ValueError):
        return None, ""
    return r.returncode, r.stdout


def git(cwd, *args):
    return ejecutar(["git", "-C", str(cwd)] + list(args))


# ---------- grupos y elementos ----------


def grupos_disponibles():
    """Grupos de skills/ y de agents/, sin repetir y sin global."""
    r = set()
    for t in TIPOS:
        d = KIT / t
        if d.is_dir():
            for g in d.iterdir():
                if g.is_dir() and not g.name.startswith("."):
                    r.add(g.name)
    r.discard("global")
    return sorted(r)


def existe_grupo(g):
    return any((KIT / t / g).is_dir() for t in TIPOS)


def elementos(tipo, grupo):
    """Elementos del tipo (skills o agents) del grupo, como rutas."""
    d = KIT / tipo / grupo
    if not d.is_dir():
        return []
    r = []
    for e in sorted(d.iterdir(), key=lambda p: p.name):
        if e.name.startswith("."):
            continue
        if tipo == "skills":
            if e.is_dir() and (e / "SKILL.md").is_file():
                r.append(e)
        elif tipo == "agents":
            if e.suffix == ".md" and e.is_file() and e.name != "AGENTS.md":
                r.append(e)
    return r


def resumen_grupo(g):
    """«3 skills, 1 agente» del grupo (sin la parte que no tenga)."""
    ns = len(elementos("skills", g))
    na = len(elementos("agents", g))
    partes = []
    if ns > 0:
        partes.append("%d %s" % (ns, "skill" if ns == 1 else "skills"))
    if na > 0:
        partes.append("%d %s" % (na, "agente" if na == 1 else "agentes"))
    return ", ".join(partes) or "vacío"


# ---------- enlaces ----------


def enlazar(origen, dest_dir):
    """Enlaza el skill o agente origen dentro de dest_dir. False si no se pudo enlazar."""
    origen = Path(origen)
    dest = Path(dest_dir) / origen.name
    if dest.is_symlink():
        if norm(dest) == norm(origen):
            return True
        if en_kit(dest):
            try:
                forzar_enlace(origen, dest)
            except OSError as e:
                aviso("No se pudo rehacer el enlace %s: %s" % (dest, e))
                return False
            info("  ~ %s (ahora desde %s)" % (origen.name, origen.relative_to(KIT).as_posix()))
            return True
        aviso("%s es un enlace a %s: no lo toco" % (dest, leer_enlace(dest)))
        return False
    if os.path.lexists(str(dest)):
        aviso(
            "%s existe y no es un enlace (¿una copia antigua?): no lo toco. "
            "Bórralo a mano si quieres usar el del kit" % dest
        )
        return False
    try:
        dest.symlink_to(str(origen), target_is_directory=origen.is_dir())
    except OSError as e:
        aviso("No se pudo crear el enlace %s: %s" % (dest, e))
        return False
    info("  + %s" % origen.name)
    return True


def listar_enlaces(carpeta):
    """Entradas de la carpeta (como glob *: sin las ocultas), ordenadas."""
    carpeta = Path(carpeta)
    if not carpeta.is_dir():
        return []
    return [p for p in sorted(carpeta.iterdir(), key=lambda p: p.name) if not p.name.startswith(".")]


def limpiar(carpeta, queridos, base):
    """Quita de la carpeta los enlaces a base (una carpeta del kit) que no estén en queridos."""
    for l in listar_enlaces(carpeta):
        if not l.is_symlink():
            continue
        if not bajo(l, base):
            continue
        if norm(l) not in queridos:
            l.unlink()
            info("  - %s" % l.name)


def instalar(tipo, dest_dir, grupos):
    """Deja en dest_dir los enlaces a los elementos del tipo de los grupos y quita
    los demás enlaces del kit de ese tipo."""
    dest_dir = Path(dest_dir)
    queridos = set()
    nombres = set()
    for g in grupos:
        for e in elementos(tipo, g):
            n = e.name
            if n in nombres:
                aviso("'%s' está en dos grupos de %s: se queda el primero" % (n, tipo))
                continue
            if g != "global" and (KIT / tipo / "global" / n).exists():
                aviso("'%s' es también global: sobra uno de los dos" % n)
            dest_dir.mkdir(parents=True, exist_ok=True)
            if not enlazar(e, dest_dir):
                continue
            queridos.add(norm(e))
            nombres.add(n)
    limpiar(dest_dir, queridos, KIT / tipo)


# ---------- programas ----------
#
# Los programas que necesita el kit. Los que se pueden bajar van en ~/.local/share/agent-kit, enlazados en
# ~/.local/bin y comprobando su suma: no piden sudo y valen igual en el ordenador de la persona, en la VM
# de agent-sandbox y en un runner de GitHub. Con sudo solo van git, python3-venv, docker y sbx.
# Nunca se cambia uno que ya está y vale.

NODE_MINIMO = 22
JAVA_DEFECTO = "25"
VERSION_JUST = "1.59.0"
VERSION_MAVEN = "3.9.16"
URL_JUST = "https://github.com/casey/just/releases/download/%s/" % VERSION_JUST
URL_MAVEN = "https://repo1.maven.org/maven2/org/apache/maven/apache-maven/%s/apache-maven-%s-bin.tar.gz" % (
    VERSION_MAVEN,
    VERSION_MAVEN,
)
EJECUTABLES_JDK = ("java", "javac", "jar", "javadoc", "keytool", "jcmd", "jshell")
MARCA_JAVA_INI = "# >>> agent-kit java (lo gestiona agent-kit-install.sh, no editar) >>>"
MARCA_JAVA_FIN = "# <<< agent-kit java <<<"

# Lo pedido que no se ha podido instalar en esta ejecución: con algo aquí se sale con error
FALLOS = []

# Lo que tiene que hacer la persona a mano después, en orden: se enseña al acabar
PENDIENTE = []

# El PATH con el que se lanzó el instalador, antes de ponerle delante ~/.local/bin
PATH_ORIGINAL = {"valor": ""}


class ErrorInstalacion(Exception):
    """No se ha podido instalar un programa; el texto dice por qué."""


class Programa:
    """Un programa: su nombre, cómo se instala (para la lista que ve la persona), una función que dice si
    ya está y otra que lo instala, que lanza ErrorInstalacion si no puede."""

    def __init__(self, nombre, detalle, esta, instalar):
        self.nombre = nombre
        self.detalle = detalle
        self.esta = esta
        self.instalar = instalar


def fallo(nombre, texto):
    aviso(texto)
    FALLOS.append(nombre)


def bin_local():
    return home() / ".local" / "bin"


def carpeta_programas():
    return datos_usuario() / "agent-kit"


def preparar_path():
    """Pone ~/.local/bin delante en el PATH de este proceso, para ver lo que se va instalando."""
    PATH_ORIGINAL["valor"] = os.environ.get("PATH", "")
    os.environ["PATH"] = str(bin_local()) + os.pathsep + PATH_ORIGINAL["valor"]


def version_mayor(cmd):
    """El primer número de lo que escribe la orden (24 en «v24.1.0»), o 0 si falla."""
    codigo, salida = ejecutar(cmd)
    m = re.search(r"\d+", salida or "") if codigo == 0 else None
    return int(m.group(0)) if m else 0


def hay(*nombres):
    return lambda: all(shutil.which(n) for n in nombres)


# Bajar y descomprimir


def abrir(url):
    # La API de Temurin responde 403 al User-Agent que pone Python
    return urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "installer/1.0"}), timeout=120)


def bajar(url, destino):
    with abrir(url) as r, open(str(destino), "wb") as f:
        shutil.copyfileobj(r, f)


def bajar_texto(url):
    with abrir(url) as r:
        return r.read().decode("utf-8")


def ultima_version(url):
    """La versión (sin la v) de la última release: la dice la URL a la que redirige."""
    with abrir(url) as r:
        version = r.geturl().rstrip("/").rsplit("/", 1)[-1].lstrip("v")
    if not re.match(r"\d+(\.\d+)+$", version):
        raise ErrorInstalacion("no se sabe cuál es la última versión (%s)" % url)
    return version


def suma_de(sumas, fichero):
    """La suma del fichero en un texto con líneas «suma  fichero»."""
    for linea in sumas.splitlines():
        partes = linea.split()
        if len(partes) == 2 and partes[1].lstrip("*") == fichero:
            return partes[0]
    raise ErrorInstalacion("no está la suma de %s" % fichero)


def comprobar_suma(ruta, suma):
    h = hashlib.sha512() if len(suma) == 128 else hashlib.sha256()
    with open(str(ruta), "rb") as f:
        for trozo in iter(lambda: f.read(1 << 20), b""):
            h.update(trozo)
    if h.hexdigest() != suma.lower():
        raise ErrorInstalacion("la suma de lo bajado no coincide: no se instala")


def arquitectura(x86, arm):
    """El nombre de la arquitectura de esta máquina en una descarga de Linux."""
    if platform.system() != "Linux":
        raise ErrorInstalacion("en este sistema no se instala solo: instálalo a mano")
    nombre = {"x86_64": x86, "amd64": x86, "aarch64": arm, "arm64": arm}.get(platform.machine().lower())
    if not nombre:
        raise ErrorInstalacion("no hay descarga para %s: instálalo a mano" % platform.machine())
    return nombre


def instalar_paquete(nombre, url, suma, ejecutables):
    """Baja el .tar.gz, comprueba su suma, lo deja en ~/.local/share/agent-kit/<nombre> y enlaza sus
    ejecutables en ~/.local/bin. Devuelve su carpeta. Si ya se había bajado, solo enlaza."""
    destino = carpeta_programas() / nombre
    if not destino.is_dir():
        carpeta_programas().mkdir(parents=True, exist_ok=True)
        with tempfile.TemporaryDirectory(dir=str(carpeta_programas())) as tmp:
            fichero = Path(tmp) / "paquete.tar.gz"
            bajar(url, fichero)
            comprobar_suma(fichero, suma)
            contenido = Path(tmp) / "contenido"
            contenido.mkdir()
            with tarfile.open(str(fichero)) as t:
                # El filtro no está en todos los Python 3.8 y posteriores
                t.extractall(str(contenido), **({"filter": "tar"} if hasattr(tarfile, "tar_filter") else {}))
            entradas = list(contenido.iterdir())
            # Casi todos traen una sola carpeta con todo dentro; just trae los ficheros sueltos
            raiz = entradas[0] if len(entradas) == 1 and entradas[0].is_dir() else contenido
            os.replace(str(raiz), str(destino))
    bin_local().mkdir(parents=True, exist_ok=True)
    for ejecutable in ejecutables:
        origen = destino / ejecutable
        if not origen.is_file():
            continue
        enlace = bin_local() / origen.name
        if os.path.lexists(str(enlace)) and not enlace.is_symlink():
            raise ErrorInstalacion("%s existe y no es un enlace: bórralo y vuelve a lanzar esto" % enlace)
        forzar_enlace(origen, enlace)
    propio = bin_local() / Path(ejecutables[0]).name
    otro = shutil.which(propio.name, path=PATH_ORIGINAL["valor"])
    if otro and norm(otro) != norm(propio):
        aviso("  en tu PATH, %s va antes que %s: en una terminal puedes seguir usando el antiguo" % (otro, propio))
    return destino


# Los demás gestores


def con_sudo(cmd):
    """La orden como root: tal cual si ya lo es; si no, con sudo (sin terminal, sudo -n: no puede
    pedir la contraseña, así que falla si la necesita)."""
    if hasattr(os, "geteuid") and os.geteuid() == 0:
        return cmd
    return ["sudo"] + ([] if interactivo() else ["-n"]) + cmd


def instalar_con_apt(paquete):
    if not shutil.which("apt-get"):
        raise ErrorInstalacion("no hay apt-get: instala %s a mano" % paquete)
    for cmd in (["apt-get", "update"], ["apt-get", "install", "-y", "--no-install-recommends", paquete]):
        codigo, _ = ejecutar(con_sudo(cmd))
    if codigo != 0:  # solo cuenta el install: el update falla por cualquier repositorio ajeno roto
        raise ErrorInstalacion("falló «sudo apt-get install %s»" % paquete)


def instalar_con_winget(paquete):
    if not shutil.which("winget"):
        raise ErrorInstalacion("no hay winget: instala %s a mano" % paquete)
    cmd = ["winget", "install", "--id", paquete, "-e", "--silent"]
    codigo, _ = ejecutar(cmd + ["--accept-package-agreements", "--accept-source-agreements"])
    if codigo != 0:
        raise ErrorInstalacion("falló «winget install --id %s»" % paquete)
    refrescar_path_windows()


def refrescar_path_windows():
    """Añade al PATH de este proceso lo que winget acaba de poner en el del registro."""
    import winreg

    for raiz, clave in (
        (winreg.HKEY_LOCAL_MACHINE, r"SYSTEM\CurrentControlSet\Control\Session Manager\Environment"),
        (winreg.HKEY_CURRENT_USER, "Environment"),
    ):
        try:
            with winreg.OpenKey(raiz, clave, 0, winreg.KEY_READ) as k:
                valor = winreg.QueryValueEx(k, "Path")[0]
        except OSError:
            continue
        os.environ["PATH"] += os.pathsep + os.path.expandvars(valor)


def instalar_con_npm(paquete):
    npm = shutil.which("npm")
    if not npm:
        raise ErrorInstalacion("no hay npm: hace falta node")
    preparar_npm(npm)
    codigo, _ = ejecutar([npm, "install", "-g", paquete])
    if codigo != 0:
        raise ErrorInstalacion("falló «npm install -g %s»" % paquete)


def preparar_npm(npm):
    """Si no se puede escribir en la carpeta global de npm (el node de apt) o es la del node del kit (que no
    está en el PATH), lo global va en ~/.local. Vale también para los .instalar.py, que heredan la variable."""
    if es_windows() or os.environ.get("NPM_CONFIG_PREFIX"):
        return
    codigo, salida = ejecutar([npm, "prefix", "-g"])
    prefijo = (salida or "").strip()
    if codigo == 0 and prefijo and not bajo(prefijo, carpeta_programas()):
        modulos = os.path.join(prefijo, "lib", "node_modules")
        if os.access(modulos if os.path.isdir(modulos) else prefijo, os.W_OK):
            return
    os.environ["NPM_CONFIG_PREFIX"] = str(home() / ".local")


# Cada programa


def instalar_gh():
    if es_windows():
        return instalar_con_winget("GitHub.cli")
    arq = arquitectura("amd64", "arm64")
    v = ultima_version("https://github.com/cli/cli/releases/latest")
    base = "https://github.com/cli/cli/releases/download/v%s/" % v
    fichero = "gh_%s_linux_%s.tar.gz" % (v, arq)
    suma = suma_de(bajar_texto(base + "gh_%s_checksums.txt" % v), fichero)
    instalar_paquete("gh-" + v, base + fichero, suma, ["bin/gh"])


def instalar_glab():
    if es_windows():
        return instalar_con_winget("GLab.GLab")
    arq = arquitectura("amd64", "arm64")
    v = ultima_version("https://gitlab.com/gitlab-org/cli/-/releases/permalink/latest")
    base = "https://gitlab.com/gitlab-org/cli/-/releases/v%s/downloads/" % v
    fichero = "glab_%s_linux_%s.tar.gz" % (v, arq)
    instalar_paquete("glab-" + v, base + fichero, suma_de(bajar_texto(base + "checksums.txt"), fichero), ["bin/glab"])


def node_vale():
    return bool(shutil.which("node") and shutil.which("npm")) and version_mayor(["node", "--version"]) >= NODE_MINIMO


def instalar_node():
    if es_windows():
        return instalar_con_winget("OpenJS.NodeJS.LTS")
    arq = arquitectura("x64", "arm64")
    v = next(x["version"] for x in json.loads(bajar_texto("https://nodejs.org/dist/index.json")) if x["lts"])
    base = "https://nodejs.org/dist/%s/" % v
    fichero = "node-%s-linux-%s.tar.gz" % (v, arq)
    suma = suma_de(bajar_texto(base + "SHASUMS256.txt"), fichero)
    instalar_paquete("node-" + v, base + fichero, suma, ["bin/node", "bin/npm", "bin/npx"])


def just_vale():
    """¿Hay un just que responde a --version? (cualquier versión: no se actualiza)."""
    just = shutil.which("just")
    return bool(just) and ejecutar([just, "--version"])[0] == 0


def instalar_just():
    if es_windows():
        return instalar_just_windows()
    fichero = "just-%s-%s-unknown-linux-musl.tar.gz" % (VERSION_JUST, arquitectura("x86_64", "aarch64"))
    suma = suma_de(bajar_texto(URL_JUST + "SHA256SUMS"), fichero)
    instalar_paquete("just-" + VERSION_JUST, URL_JUST + fichero, suma, ["just"])


def instalar_just_windows():
    """Deja en %USERPROFILE%\\.local\\bin el just.exe de la release de GitHub (solo x86-64)."""
    if platform.machine().lower() not in ("amd64", "x86_64"):
        raise ErrorInstalacion("en Windows solo se instala en x86-64: instálalo a mano")
    fichero = "just-%s-x86_64-pc-windows-msvc.zip" % VERSION_JUST
    suma = suma_de(bajar_texto(URL_JUST + "SHA256SUMS"), fichero)
    bin_local().mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        zip_path = Path(tmp) / "just.zip"
        bajar(URL_JUST + fichero, zip_path)
        comprobar_suma(zip_path, suma)
        with zipfile.ZipFile(str(zip_path)) as z:
            (bin_local() / "just.exe").write_bytes(z.read("just.exe"))


def version_jdk():
    """La versión del JDK que usaría Maven: el de JAVA_HOME y, si no, el del PATH. 0 si no hay."""
    casa = os.environ.get("JAVA_HOME")
    javac = shutil.which("javac", path=os.path.join(casa, "bin")) if casa else shutil.which("javac")
    return version_mayor([javac, "-version"]) if javac else 0


def instalar_jdk(version):
    if es_windows():
        return instalar_con_winget("EclipseAdoptium.Temurin.%s.JDK" % version)
    datos = json.loads(
        bajar_texto(
            "https://api.adoptium.net/v3/assets/latest/%s/hotspot?os=linux&architecture=%s&image_type=jdk&vendor=eclipse"
            % (version, arquitectura("x64", "aarch64"))
        )
    )
    if not datos:
        raise ErrorInstalacion("Temurin no tiene el JDK %s" % version)
    paquete = datos[0]["binary"]["package"]
    nombre = re.sub(r"[^\w.+-]", "", datos[0]["release_name"])  # jdk-25.0.5+2
    destino = instalar_paquete(nombre, paquete["link"], paquete["checksum"], ["bin/" + e for e in EJECUTABLES_JDK])
    # JAVA_HOME es un enlace fijo, para que valga también cuando cambie la versión
    casa = carpeta_programas() / "jdk"
    forzar_enlace(destino, casa)
    anterior = os.environ.get("JAVA_HOME")
    os.environ["JAVA_HOME"] = str(casa)
    if os.environ.get("GITHUB_ENV"):
        escribir_texto(os.environ["GITHUB_ENV"], "JAVA_HOME=%s\n" % casa, "a")
    elif anterior and anterior != str(casa):
        aviso("  JAVA_HOME es %s: cámbialo por %s para que Maven use el JDK %s" % (anterior, casa, version))
    else:
        anadir_a_la_terminal('export JAVA_HOME="%s"' % casa, MARCA_JAVA_INI, MARCA_JAVA_FIN)


def instalar_maven():
    if es_windows():
        raise ErrorInstalacion("en Windows instálalo a mano: https://maven.apache.org/install.html")
    instalar_paquete("maven-" + VERSION_MAVEN, URL_MAVEN, bajar_texto(URL_MAVEN + ".sha512").split()[0], ["bin/mvn"])


def lanzar_script(url, orden, texto):
    """Baja un instalador oficial de sh y lo lanza, con su salida a la vista."""
    with tempfile.TemporaryDirectory() as tmp:
        script = Path(tmp) / "instalar.sh"
        bajar(url, script)
        if subprocess.call(orden + ["sh", str(script)]) != 0:
            raise ErrorInstalacion("falló su instalador: lánzalo a mano con «%s»" % texto)


def instalar_herdr():
    if es_windows():
        raise ErrorInstalacion("en Windows instálalo a mano: https://herdr.dev")
    lanzar_script("https://herdr.dev/install.sh", [], "curl -fsSL https://herdr.dev/install.sh | sh")


def instalar_docker():
    lanzar_script(
        "https://get.docker.com", con_sudo(["env", "SBX=1"]), "curl -fsSL https://get.docker.com | sudo SBX=1 sh"
    )


def tiene_permiso(ruta, grupo):
    """¿Puede usar la persona ese dispositivo o socket, ahora o al volver a iniciar sesión (ya está en el grupo)?"""
    if os.access(ruta, os.R_OK | os.W_OK):
        return True
    try:
        import getpass
        import grp

        return getpass.getuser() in grp.getgrnam(grupo).gr_mem
    except (ImportError, KeyError):
        return False


PERMISOS_SANDBOX = (("/dev/kvm", "kvm"), ("/var/run/docker.sock", "docker"))


def permisos_sandbox_puestos():
    return all(tiene_permiso(ruta, grupo) for ruta, grupo in PERMISOS_SANDBOX)


def permisos_sandbox_activos():
    """¿Valen ya en esta sesión? Recién puesta en los grupos, la persona tiene que volver a entrar."""
    return all(os.access(ruta, os.R_OK | os.W_OK) for ruta, _ in PERMISOS_SANDBOX)


def poner_permisos_sandbox():
    import getpass

    if not os.path.exists("/dev/kvm"):
        raise ErrorInstalacion("no hay /dev/kvm: activa la virtualización en la BIOS (o en la máquina virtual)")
    for ruta, grupo in PERMISOS_SANDBOX:
        if not tiene_permiso(ruta, grupo):
            codigo, _ = ejecutar(con_sudo(["usermod", "-aG", grupo, getpass.getuser()]))
            if codigo != 0:
                raise ErrorInstalacion("falló «sudo usermod -aG %s $USER»" % grupo)


# La lista


def programas_de_skills(grupos):
    """Lo que dicen los <nombre>.instalar.py que hay junto a los skills y agentes de los grupos
    (skills/global/playwright-cli.instalar.py). Con --check el script solo dice, con su código de salida, si ya
    está; sin nada, lo instala. Varios pueden compartir el mismo script con enlaces a él: cuenta una vez."""
    r = []
    vistos = set()
    for g in grupos:
        for e in [x for t in TIPOS for x in elementos(t, g)]:
            nombre = e.name[:-3] if e.name.endswith(".md") else e.name
            script = e.parent / (nombre + ".instalar.py")
            if not script.is_file() or norm(script) in vistos:
                continue
            vistos.add(norm(script))
            r.append(programa_de_script(nombre, script))
    return r


def programa_de_script(nombre, script):
    def esta():
        return ejecutar([sys.executable, real(script), "--check"])[0] == 0

    def instalar():
        npm = shutil.which("npm")
        if npm:
            preparar_npm(npm)
        if subprocess.call([sys.executable, real(script)]) != 0:
            raise ErrorInstalacion("falló %s" % script.relative_to(KIT).as_posix())

    return Programa(nombre, "lo usa el kit", esta, instalar)


def programas_necesarios(grupos=(), java=None, aplicaciones=(), gitlab=False, solo_programas=False):
    """Los programas de la base, los de los grupos y los de las aplicaciones, en el orden en que se instalan.
    java es la versión que pide el proyecto; None: vale cualquier JDK que haya."""
    local = "en ~/.local" if not es_windows() else "con winget"
    apt = "con apt, pide sudo"
    r = []
    if solo_programas:  # en una máquina de verdad se exige antes (ver requisitos_que_faltan())
        r.append(Programa("git", apt, hay("git"), lambda: instalar_con_apt("git")))
    if not solo_programas and platform.system() == "Linux" and not venv_con_rich(ruta_venv_agent_progress()):
        # Debian y Ubuntu lo traen aparte; hace falta para el entorno de agent-progress
        def hay_venv():
            return ejecutar([sys.executable, "-c", "import ensurepip"])[0] == 0

        r.append(Programa("python3-venv", apt, hay_venv, lambda: instalar_con_apt("python3-venv")))
    if gitlab:
        r.append(Programa("glab", local, hay("glab"), instalar_glab))
    else:
        r.append(Programa("gh", local, hay("gh"), instalar_gh))
    r.append(Programa("node LTS", local, node_vale, instalar_node))
    r.append(Programa("pnpm", "con npm", hay("pnpm"), lambda: instalar_con_npm("pnpm")))
    r.append(Programa("just", "en ~/.local", just_vale, instalar_just))
    r += programas_de_skills(["global"] + list(grupos))
    if "java" in grupos:
        minimo = int(java or 1)
        version = java or JAVA_DEFECTO
        r.append(Programa("JDK " + version, local, lambda: version_jdk() >= minimo, lambda: instalar_jdk(version)))
        r.append(Programa("Maven", "en ~/.local", hay("mvn"), instalar_maven))
    if "angular" in grupos:
        r.append(Programa("Angular CLI", "con npm", hay("ng"), lambda: instalar_con_npm("@angular/cli")))
    if "nestjs" in grupos:
        r.append(Programa("NestJS CLI", "con npm", hay("nest"), lambda: instalar_con_npm("@nestjs/cli")))
    if "human-markdown" in aplicaciones:
        r.append(Programa("herdr", "por human-markdown", hay("herdr"), instalar_herdr))
    if "agent-sandbox" in aplicaciones:
        r.append(Programa("docker y sbx", "por agent-sandbox, pide sudo", hay("docker", "sbx"), instalar_docker))
        r.append(
            Programa(
                "permisos de KVM y docker",
                "por agent-sandbox, pide sudo",
                permisos_sandbox_puestos,
                poner_permisos_sandbox,
            )
        )
    return r


def ensenar_programas(programas):
    """Dice qué programas están ya y cuáles se van a instalar, y devuelve estos."""
    faltan = [p for p in programas if not p.esta()]
    ya = [p.nombre for p in programas if p not in faltan]
    info()
    info(color("Programas:", "negrita"))
    if ya:
        info("  ✓ ya están: %s" % ", ".join(ya))
    for p in faltan:
        info("  + %s (%s)" % (p.nombre, p.detalle))
    return faltan


def instalar_programas(faltan):
    for p in faltan:
        info("Instalando %s…" % p.nombre)
        try:
            p.instalar()
            if not p.esta():
                raise ErrorInstalacion("se ha instalado pero no responde: abre una terminal nueva y vuelve a lanzar esto")
        except (ErrorInstalacion, OSError, ValueError, KeyError, StopIteration, tarfile.TarError, zipfile.BadZipFile) as e:
            fallo(p.nombre, "  %s: %s" % (p.nombre, e))
            continue
        info("  + %s" % p.nombre)


def anadir_a_la_terminal(linea, inicio, fin):
    """Añade la línea, entre marcas, a los ~/.bashrc y ~/.zshrc que existan. Devuelve los que ha cambiado."""
    cambiados = []
    for rc in (home() / ".bashrc", home() / ".zshrc"):
        if not rc.is_file() or inicio in rc.read_text(encoding="utf-8", errors="replace").splitlines():
            continue
        escribir_texto(rc, "\n%s\n%s\n%s\n" % (inicio, linea, fin), "a")
        cambiados.append(rc)
    return cambiados


def asegurar_path():
    """Que ~/.local/bin quede en el PATH: en GitHub Actions, el de los pasos siguientes; en Windows, el del
    usuario; y si no, el de las terminales nuevas."""
    if os.environ.get("GITHUB_PATH"):
        escribir_texto(os.environ["GITHUB_PATH"], "%s\n" % bin_local(), "a")
    elif es_windows():
        anadir_al_path_windows(bin_local())
    elif str(bin_local()) not in PATH_ORIGINAL["valor"].split(os.pathsep):
        for rc in anadir_a_la_terminal('export PATH="$HOME/.local/bin:$PATH"', MARCA_INI, MARCA_FIN):
            info("  + %s añadido al PATH en %s (abre una terminal nueva)" % (bin_local(), rc))


def resumen_final(hecho):
    """Cómo ha ido (hecho es lo que se dice si ha ido bien) y, lo último, para que no se pierda, lo que queda por
    hacer a mano. Devuelve el código de salida: 1 si algo de lo pedido no se ha podido instalar."""
    info()
    if FALLOS:
        texto = "No se ha podido instalar: %s. Mira los avisos de arriba y vuelve a lanzar esto." % ", ".join(FALLOS)
        print(pintar("✗ ", sys.stderr) + color(texto, "negrita", "rojo", flujo=sys.stderr), file=sys.stderr, flush=True)
    else:
        info("✓ " + color(hecho, "negrita", "verde"))
        if AVISOS["cuantos"]:
            info("⚠ Con avisos (%d): míralos arriba, en las líneas con ⚠" % AVISOS["cuantos"])
    if PENDIENTE:
        info()
        info(color("Te queda por hacer:", "negrita", "amarillo"))
        for i, texto in enumerate(PENDIENTE, 1):
            # Las demás líneas de una tarea van debajo de su texto
            info("  %s %s" % (color("%d." % i, "negrita", "amarillo"), texto.replace("\n", "\n     ")))
    return 1 if FALLOS else 0


def ofrecer(pregunta, cmd, pendiente):
    """Pregunta si se lanza ya un paso que necesita a la persona y lo lanza. Si no hay terminal, no quiere o
    falla, lo apunta en PENDIENTE."""
    if interactivo():
        try:
            if preguntar_si(pregunta, True) and subprocess.call(cmd) == 0:
                return
        except (Cancelado, KeyboardInterrupt, OSError):
            info()  # solo se salta este paso: lo ya instalado y lo que falta siguen su curso
    PENDIENTE.append(pendiente)


def ofrecer_sesion_git(gitlab):
    """La sesión de gh o glab. Va antes de preparar el proyecto, porque la etiqueta de agent-cloud la usa."""
    # «gh auth token» no usa la red; glab no tiene nada igual
    cli, sesion = ("glab", ["auth", "status"]) if gitlab else ("gh", ["auth", "token"])
    ruta = shutil.which(cli)
    if ruta and ejecutar([ruta] + sesion)[0] != 0:
        nombre = "GitLab" if gitlab else "GitHub"
        ofrecer(
            "¿Iniciar ahora la sesión de %s, para los issues?" % nombre,
            [ruta, "auth", "login"],
            "Inicia la sesión de %s, para los issues: `%s auth login`" % (nombre, cli),
        )


def ofrecer_sesion_claude():
    ruta = shutil.which("claude")
    if not ruta:
        return
    try:
        _, salida = ejecutar([ruta, "auth", "status"], stdin=subprocess.DEVNULL, timeout=30)
    except subprocess.SubprocessError:
        return
    # Se mira lo que escribe y no el código: un Claude Code antiguo, sin esa orden, también sale con error
    if re.search(r'"loggedIn"\s*:\s*false', salida):
        ofrecer(
            "¿Iniciar ahora la sesión de Claude?",
            [ruta, "auth", "login"],
            "Inicia la sesión de Claude: `claude auth login`",
        )


def apuntar_pendiente(sandbox):
    """Apunta en PENDIENTE, lo primero, lo que hay que hacer para que valga lo recién instalado."""
    if sandbox and not permisos_sandbox_activos():
        PENDIENTE.insert(
            0, "Cierra la sesión del ordenador y vuelve a entrar: hasta entonces no valen los permisos de KVM y docker"
        )
    elif str(bin_local()) not in PATH_ORIGINAL["valor"].split(os.pathsep):
        PENDIENTE.insert(0, "Abre una terminal nueva, para que encuentre los comandos")


# ---------- dónde se está ejecutando y qué se exige ----------


def sitio():
    """"sandbox" (una VM de agent-sandbox), "cloud" (GitHub Actions) o None (una máquina de verdad)."""
    try:
        marca = MARCA_SITIO.read_text(encoding="utf-8").strip()
    except (OSError, ValueError):
        marca = ""
    for s in (marca, os.environ.get("AGENT_KIT_SITIO")):
        if s in ("sandbox", "cloud"):
            return s
    return "cloud" if os.environ.get("GITHUB_ACTIONS") == "true" else None


def requisitos_que_faltan():
    """Lo que el instalador no pone y tiene que estar ya: git con la identidad de la persona y un agente."""
    faltan = []
    if not shutil.which("git"):
        faltan.append("git: instálalo (en Ubuntu, sudo apt install git)")
    for clave, variable, ejemplo in (
        ("user.name", "GIT_AUTHOR_NAME", "Tu nombre"),
        ("user.email", "GIT_AUTHOR_EMAIL", "tu@correo"),
    ):
        if not os.environ.get(variable) and not git(Path.cwd(), "config", clave)[1].strip():
            faltan.append('%s de git: git config --global %s "%s"' % (clave, clave, ejemplo))
    if not shutil.which("claude") and not shutil.which("opencode"):
        faltan.append(
            "Claude Code (https://claude.com/claude-code) u OpenCode (https://opencode.ai): instala al menos uno "
            "y abre una terminal nueva"
        )
    return faltan


# ---------- servidor MCP antiguo ----------

MCP_ANTIGUO = "playwright-test"


def mcp_de_usuario_instalado(nombre):
    """¿Está el servidor MCP de usuario en ~/.claude.json (mcpServers)? Si el fichero no existe
    o no se entiende, no."""
    try:
        datos = json.loads((home() / ".claude.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return False
    servidores = datos.get("mcpServers") if isinstance(datos, dict) else None
    return isinstance(servidores, dict) and nombre in servidores


def quitar_mcp_antiguo():
    """Siempre: el kit ya no instala el servidor MCP playwright-test (ni sus agentes), así que lo
    quita de la configuración de usuario de Claude Code si lo dejó una versión anterior:
    `claude mcp remove -s user playwright-test`. Sin la entrada en ~/.claude.json no hace nada ni
    avisa. Si no hay claude o falla, avisa y sigue."""
    if not mcp_de_usuario_instalado(MCP_ANTIGUO):
        return
    cmd = ["claude", "mcp", "remove", "-s", "user", MCP_ANTIGUO]
    claude = shutil.which("claude")
    if not claude:
        aviso(
            "  El servidor MCP %s ya no lo usa el kit y sigue en ~/.claude.json: quítalo con `%s`"
            % (MCP_ANTIGUO, " ".join(cmd))
        )
        return
    codigo, _ = ejecutar([claude] + cmd[1:])
    if codigo != 0:
        aviso(
            "  No se pudo quitar el servidor MCP %s (%s): quítalo a mano"
            % (MCP_ANTIGUO, " ".join(cmd))
        )
        return
    info("  - servidor MCP %s (ya no lo usa el kit)" % MCP_ANTIGUO)


# ---------- procesos ----------


def hay_proceso(patron):
    """¿Hay algún proceso cuya línea de órdenes contiene el texto?"""
    proc = Path("/proc")
    if proc.is_dir():
        yo = str(os.getpid())
        for p in proc.iterdir():
            if not p.name.isdigit() or p.name == yo:
                continue
            try:
                linea = (p / "cmdline").read_bytes().replace(b"\0", b" ").decode("utf-8", "replace")
            except OSError:
                continue
            if patron in linea:
                return True
        return False
    if shutil.which("pgrep"):
        codigo, _ = ejecutar(["pgrep", "-f", "--", patron])
        return codigo == 0
    return False


def app_instalada(nombre, antiguos=()):
    """¿Está instalada la aplicación? Su lanzador en ~/.local/bin, con su nombre o con uno de los
    antiguos, es un enlace que apunta al kit, aunque esté roto (en Windows vale también su .cmd,
    que se llama como él sin el .sh, si nombra al kit)."""
    bin_dir = home() / ".local" / "bin"
    base = nombre[: -len(".sh")] if nombre.endswith(".sh") else nombre
    if es_windows() and cmd_del_kit(bin_dir / (base + ".cmd")):
        return True
    enlaces = [bin_dir / n for n in (nombre,) + tuple(antiguos)]
    return any(l.is_symlink() and en_kit(l) for l in enlaces)


def enlazar_lanzador(nombre, lanzador, explicacion):
    bin_dir = home() / ".local" / "bin"
    dest = bin_dir / nombre
    if norm(dest) == norm(lanzador):
        return
    if os.path.lexists(str(dest)) and not dest.is_symlink():
        aviso("  %s existe y no es un enlace%s: bórralo y vuelve a lanzar esto" % (dest, explicacion))
        return
    bin_dir.mkdir(parents=True, exist_ok=True)
    forzar_enlace(lanzador, dest)
    info("  + %s enlazado en %s" % (nombre, bin_dir))


def quitar_enlace_antiguo(nombre, nuevo):
    """Quita el enlace ~/.local/bin/<nombre> de un comando que ahora se llama nuevo, si apunta al
    kit (aunque esté roto). Si no es un enlace o apunta fuera del kit no lo toca."""
    viejo = home() / ".local" / "bin" / nombre
    if viejo.is_symlink() and en_kit(viejo):
        viejo.unlink()
        info("  - %s (ahora %s)" % (nombre, nuevo))


# ---------- Software Factory (ya no existe: solo se limpia lo que dejó) ----------

IMAGEN_DOCKER_FACTORY = "software-factory-java-angular"
SERVICIOS_FACTORY = ("software-factory@.service", "sbx-daemon.service")


def config_usuario():
    """Carpeta de configuración del usuario (XDG_CONFIG_HOME o ~/.config)."""
    return Path(os.environ.get("XDG_CONFIG_HOME") or str(home() / ".config"))


def limpiar_software_factory():
    """Siempre: la Software Factory ya no está en el kit, así que quita lo seguro que dejó en el
    ordenador y avisa del resto (con la orden para quitarlo, porque puede ser del usuario):
      - quita ~/.local/bin/software-factory si es un enlace al kit (aunque esté roto), y el
        engine y el engine.version de ~/.local/share/software-factory;
      - avisa de las configuraciones ~/.config/software-factory/*.json (llevan un token), de
        ~/.local/share/software-factory/factorias, de los servicios de systemd del usuario y de la
        imagen de Docker.
    Sin nada que limpiar no dice nada, y no lanza docker si no existe."""
    comando = home() / ".local" / "bin" / "software-factory"
    if comando.is_symlink() and en_kit(comando):
        comando.unlink()
        info("  - %s (la Software Factory ya no existe)" % comando)

    datos = datos_usuario() / "software-factory"
    for nombre in ("engine", "engine.version"):
        f = datos / nombre
        if f.is_file() or f.is_symlink():
            try:
                f.unlink()
                info("  - %s (la Software Factory ya no existe)" % f)
            except OSError as e:
                aviso("  no se pudo borrar %s (%s): bórralo a mano" % (f, e))
    try:
        datos.rmdir()  # solo si ha quedado vacía
    except OSError:
        pass

    factorias = datos / "factorias"
    if factorias.is_dir():
        aviso("  La Software Factory ya no existe y sigue %s: bórralo con `rm -rf %s`" % (factorias, factorias))
    configs = config_usuario() / "software-factory"
    if configs.is_dir() and any(configs.glob("*.json")):
        aviso(
            "  La Software Factory ya no existe y sus configuraciones (llevan un token de GitHub) siguen en %s: "
            "bórralas con `rm -rf %s`" % (configs, configs)
        )
    unidades = config_usuario() / "systemd" / "user"
    for servicio in SERVICIOS_FACTORY:
        if os.path.lexists(str(unidades / servicio)):
            aviso(
                "  La Software Factory ya no existe y sigue el servicio %s: quítalo con "
                "`systemctl --user disable --now %s && rm %s`" % (servicio, servicio, unidades / servicio)
            )
    if shutil.which("docker"):
        # La imagen se etiquetaba con un hash, nunca con latest: hay que listar sus etiquetas.
        try:
            codigo, salida = ejecutar(
                ["docker", "image", "ls", "--format", "{{.Repository}}:{{.Tag}}", IMAGEN_DOCKER_FACTORY],
                timeout=30,
            )
        except subprocess.SubprocessError:
            codigo, salida = None, ""
        if codigo == 0 and salida.split():
            aviso(
                "  La Software Factory ya no existe y sigue su imagen de Docker: quítala con "
                "`docker image rm %s`" % " ".join(salida.split())
            )


# ---------- agent-sandbox ----------

AVISO_AGENT_SANDBOX_NO_ADMITIDA = "agent-sandbox: solo funciona en Linux x86-64: no se instala"
AVISO_AGENT_SANDBOX_EN_WINDOWS = "agent-sandbox: no está soportado en Windows: no se instala"


def aviso_agent_sandbox_no_admitida():
    return AVISO_AGENT_SANDBOX_EN_WINDOWS if es_windows() else AVISO_AGENT_SANDBOX_NO_ADMITIDA


def agent_sandbox_admitida():
    """¿Esta máquina admite agent-sandbox? Solo Linux x86-64 (no Windows), como sbx."""
    return not es_windows() and platform.system() == "Linux" and platform.machine() == "x86_64"


def python_310_disponible():
    """¿Hay un python3 o python de la 3.10 o posterior? (lo busca el lanzador de agent-sandbox)."""
    for p in ("python3", "python"):
        if shutil.which(p):
            codigo, _ = ejecutar([p, "-c", "import sys; sys.exit(0 if sys.version_info >= (3, 10) else 1)"])
            if codigo == 0:
                return True
    return False


def instalar_agent_sandbox():
    """Deja instalado agent-sandbox: su lanzador (agent-sandbox/agent-sandbox.sh del kit)
    enlazado en ~/.local/bin, y avisa de lo que falte en el ordenador."""
    lanzador = KIT / "agent-sandbox" / LANZADOR_AGENT_SANDBOX
    if not agent_sandbox_admitida():
        aviso(aviso_agent_sandbox_no_admitida())
        return
    enlazar_lanzador(LANZADOR_AGENT_SANDBOX, lanzador, "")

    # Lo que tiene que tener el ordenador (solo avisa)
    if not tiene_permiso("/dev/kvm", "kvm"):
        aviso("  /dev/kvm no accesible: sudo usermod -aG kvm $USER y vuelve a iniciar sesión")
    if not shutil.which("docker"):
        aviso("  falta Docker Engine (y sbx): curl -fsSL https://get.docker.com | sudo SBX=1 sh")
    if not shutil.which("sbx"):
        aviso("  falta sbx: curl -fsSL https://get.docker.com | sudo SBX=1 sh")
    if not python_310_disponible():
        aviso("  agent-sandbox necesita python 3.10 o posterior (se ha probado python3 y python)")


def preparar_agent_sandbox():
    """Tras instalar agent-sandbox porque se ha pedido, ofrece lanzar su setup, que comprueba la máquina, pide el
    login de Docker y el de Claude y prepara la plantilla de la VM. Si ya está todo no hace nada, y si no se
    puede lanzar ahora lo apunta en PENDIENTE."""
    orden = "%s setup" % LANZADOR_AGENT_SANDBOX
    if FALLOS:
        PENDIENTE.append("Cuando esté instalado lo que falta, lanza `%s`" % orden)
        return
    lanzador = str(KIT / "agent-sandbox" / LANZADOR_AGENT_SANDBOX)
    pendiente = (
        "Lanza en una terminal `%s`: te pide entrar en tu cuenta de Docker y en la de Claude y construye "
        "la máquina virtual (unos 5 minutos)" % orden
    )
    if not permisos_sandbox_activos():
        PENDIENTE.append(pendiente)
        return
    info("Comprobando agent-sandbox…")
    if ejecutar([lanzador, "setup", "--check"])[0] == 0:
        info("  ✓ agent-sandbox está preparado")
        return
    ofrecer(
        "¿Preparar ahora agent-sandbox (entrar en Docker y en Claude y construir la máquina virtual, unos 5 minutos)?",
        [lanzador, "setup"],
        pendiente,
    )


# ---------- agent-cloud ----------


def instalar_agent_cloud():
    """La parte de la máquina de agent-cloud: su comando (agent-cloud/agent-cloud.sh del kit)
    enlazado en ~/.local/bin (en Windows solo el enlace, para Git Bash)."""
    enlazar_lanzador(LANZADOR_AGENT_CLOUD, KIT / "agent-cloud" / LANZADOR_AGENT_CLOUD, "")


def es_de_gitlab(proj):
    """¿Es un proyecto de GitLab? Lo dice "repositorio" de agents.config.json y, si no, la URL de
    origin (sin origin no se sabe: no)."""
    try:
        repositorio = _cargar_config(proj / "agents.config.json").get("repositorio")
    except ConfigInvalido:
        repositorio = None
    if repositorio in ("github", "gitlab"):
        return repositorio == "gitlab"
    codigo, origen = git(proj, "remote", "get-url", "origin")
    return codigo == 0 and "github" not in origen


def copiar_plantilla_agent_cloud(raiz):
    """Copia en la raíz del repositorio los ficheros de agent-cloud/plantilla/ que falten, con sus
    mismas rutas. Nunca pisa nada. Son del proyecto (se commitean): no van al .gitignore."""
    plantilla = KIT / "agent-cloud" / "plantilla"
    for origen in sorted(plantilla.rglob("*")):
        if not origen.is_file():
            continue
        rel = origen.relative_to(plantilla)
        destino = raiz / rel
        if os.path.lexists(str(destino)):
            continue
        try:
            destino.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(str(origen), str(destino))
        except OSError as e:
            aviso("  no se pudo copiar %s (%s): cópialo a mano desde %s" % (rel.as_posix(), e, origen))
            continue
        info("  + %s" % rel.as_posix())


def crear_etiqueta_agent_cloud(raiz):
    """Crea con gh la etiqueta agent-cloud en el repositorio de origin, si no existe. Sin gh, sin
    sesión o si falla por otra cosa, avisa, lo apunta en PENDIENTE y sigue."""
    orden = "gh label create %s" % ETIQUETA_AGENT_CLOUD
    gh = shutil.which("gh")
    if not gh:
        aviso("  falta gh (https://cli.github.com): no se crea la etiqueta %s" % ETIQUETA_AGENT_CLOUD)
        PENDIENTE.append("Instala gh, inicia su sesión con `gh auth login` y crea la etiqueta con `%s`" % orden)
        return
    # El repositorio de origin, como agent-cloud.sh (en un fork gh podría elegir el upstream)
    _, origen = git(raiz, "remote", "get-url", "origin")
    repo = ["--repo", origen.strip()] if "github.com" in origen else []

    def lanzar(*args):
        try:
            return ejecutar([gh, "label"] + list(args) + repo, cwd=str(raiz), stdin=subprocess.DEVNULL, timeout=60)
        except subprocess.SubprocessError:
            return None, ""

    codigo, salida = lanzar("list", "--search", ETIQUETA_AGENT_CLOUD, "--json", "name", "--jq", ".[].name")
    if codigo == 0:
        if ETIQUETA_AGENT_CLOUD in salida.split():
            return
        codigo, _ = lanzar("create", ETIQUETA_AGENT_CLOUD, "--description", "Lanza un agente en GitHub Actions")
    if codigo != 0:
        aviso("  no se pudo crear la etiqueta %s en GitHub" % ETIQUETA_AGENT_CLOUD)
        PENDIENTE.append("Crea la etiqueta de agent-cloud: `%s` (si no tienes sesión, antes `gh auth login`)" % orden)
        return
    info("  + etiqueta %s creada en GitHub" % ETIQUETA_AGENT_CLOUD)


def raiz_del_repositorio(proj):
    codigo, top = git(proj, "rev-parse", "--show-toplevel")
    return Path(top.strip()) if codigo == 0 and top.strip() else proj


def instalar_agent_cloud_en_proyecto(proj):
    """La parte del proyecto de agent-cloud: los ficheros de la plantilla y la etiqueta."""
    raiz = raiz_del_repositorio(proj)  # .github va en la raíz
    copiar_plantilla_agent_cloud(raiz)
    crear_etiqueta_agent_cloud(raiz)


RECETAS_AGENT_CLOUD = (
    "setup", "build", "start", "info", "stop", "test-offline-fast", "test-offline-slow", "test-online-slow",
)


def apuntar_pendiente_agent_cloud(proj):
    """Apunta en PENDIENTE lo que le falta a agent-cloud y tiene que hacer la persona. Lo que se puede comprobar y ya
    está no se apunta; lo que no se puede comprobar (sin gh, sin sesión o sin permiso), sí."""
    raiz = raiz_del_repositorio(proj)
    _, origen = git(raiz, "remote", "get-url", "origin")
    # Solo lo de después de github.com: lo de antes puede llevar credenciales
    m = re.search(r"github\.com[:/]+([^/\s]+/[^/\s]+?)(?:\.git)?/?$", origen.strip())
    repo = m.group(1) if m else None
    gh = shutil.which("gh")

    def preguntar_a_gh(*args):
        if not gh or not repo:
            return []
        try:
            codigo, salida = ejecutar([gh] + list(args), cwd=str(raiz), stdin=subprocess.DEVNULL, timeout=30)
        except subprocess.SubprocessError:
            return []
        return salida.split() if codigo == 0 else []

    secretos = preguntar_a_gh("secret", "list", "--repo", repo, "--json", "name", "--jq", ".[].name")
    if not {"CLAUDE_CODE_OAUTH_TOKEN", "OPENCODE_API_KEY"} & set(secretos):
        PENDIENTE.append(
            "Guarda en GitHub la clave del agente que vaya a usar agent-cloud:\n"
            "Claude: `claude setup-token` te la da y `gh secret set CLAUDE_CODE_OAUTH_TOKEN` la guarda\n"
            "OpenCode: `gh secret set OPENCODE_API_KEY`"
        )
    if preguntar_a_gh("api", "repos/%s/pages" % repo, "--jq", ".build_type") != ["workflow"]:
        PENDIENTE.append(
            "Activa GitHub Pages para agent-cloud: en Settings → Pages, elige «GitHub Actions» en Source"
            + ("\nhttps://github.com/%s/settings/pages" % repo if repo else "")
        )
    try:
        recetas = ejecutar(["just", "--summary"], cwd=str(raiz), stdin=subprocess.DEVNULL, timeout=30)[1].split()
    except subprocess.SubprocessError:
        recetas = []
    faltan = [r for r in RECETAS_AGENT_CLOUD if r not in recetas]
    if faltan:
        PENDIENTE.append(
            "Pide al agente, en la carpeta del proyecto: «Crea el justfile de este proyecto»\n"
            "agent-cloud usa estas recetas, que faltan: %s" % ", ".join(faltan)
        )


# ---------- human-markdown ----------


def revisar_hook_pre_commit(hook):
    """Un hook pre-commit que ya existe: si llama al script en su ruta antigua, cambia solo esa ruta
    (el resto del hook y sus permisos quedan igual); si no llama a ninguna de las dos, avisa."""
    try:
        contenido = hook.read_bytes()
        if RUTA_ANTIGUA_PRE_COMMIT.encode() in contenido:
            hook.write_bytes(contenido.replace(RUTA_ANTIGUA_PRE_COMMIT.encode(), RUTA_PRE_COMMIT.encode()))
            info("  ~ hook pre-commit: %s → %s" % (RUTA_ANTIGUA_PRE_COMMIT, RUTA_PRE_COMMIT))
            return
    except OSError:
        contenido = b""
    if RUTA_PRE_COMMIT.encode() not in contenido:
        aviso("  %s ya existe: añádele la llamada a %s" % (hook, RUTA_PRE_COMMIT))


def instalar_human_markdown():
    """Deja instalado human-markdown (la app del skill global k-human-markdown):
      - la app compilada está en el kit (human-markdown/lib/app, en git): no hay que bajar ni copiar nada;
      - su lanzador (human-markdown/human-markdown.sh del kit) enlazado en ~/.local/bin;
      - el hook pre-commit del kit, que recompila la app al commitear cambios en su código (si ya
        estaba con la ruta antigua del script, se cambia por la nueva)."""
    lanzador = KIT / "human-markdown" / LANZADOR_HUMAN_MARKDOWN
    vieja = datos_usuario() / "human-markdown" / "app"
    hooks = KIT / ".git" / "hooks"
    hook = hooks / "pre-commit"

    # El lanzador (en Windows, además, el .cmd para PowerShell y cmd)
    enlazar_lanzador(LANZADOR_HUMAN_MARKDOWN, lanzador, "")
    for antiguo in LANZADORES_ANTIGUOS_HUMAN_MARKDOWN:
        quitar_enlace_antiguo(antiguo, LANZADOR_HUMAN_MARKDOWN)
    if es_windows():
        escribir_cmd(
            home() / ".local" / "bin" / "human-markdown.cmd",
            cmd_human_markdown(),
            ["human-markdown\\app\\back\\dist\\cli.js", "human-markdown\\human-markdown.cmd"],
        )

    # El hook (cada worktree usa el script de su propia carpeta)
    if hooks.is_dir() and not os.path.lexists(str(hook)):
        escribir_texto(hook, HOOK_PRE_COMMIT)
        hacer_ejecutable(hook)
        info("  + hook pre-commit del kit (recompila human-markdown al commitear)")
    elif os.path.lexists(str(hook)):
        revisar_hook_pre_commit(hook)

    # La copia que se bajaba antes de las releases ya no se usa (solo existía en Linux: en
    # Windows no se mira, y tampoco hay pgrep)
    if not es_windows() and vieja.is_dir():
        if hay_proceso(str(vieja / "back" / "dist")):
            aviso("  hay un servidor en marcha con la copia antigua (%s): páralo y vuelve a lanzar esto" % vieja)
        else:
            shutil.rmtree(str(vieja), ignore_errors=True)
            info("  - copia antigua en %s" % vieja)

    # Lo que tiene que tener el ordenador (solo avisa)
    if shutil.which("node"):
        _, salida = ejecutar(["node", "--version"])
        salida = (salida or "").strip()
        m = re.match(r"v(\d+)", salida)
        if int(m.group(1) if m else 0) < 20:
            aviso("  node %s: human-markdown necesita la 20 o posterior" % salida)
    else:
        aviso("  falta node (20 o posterior): human-markdown no puede arrancar")
    if not shutil.which("herdr"):
        aviso("  falta herdr: las peticiones de human-markdown no llegan al agente")


def resolver_aplicaciones(args, de_config):
    """Qué aplicaciones se instalan y cuáles se guardan en agents.config.json.
    Devuelve (a_instalar, a_guardar):
      - a_guardar: las del config más las pedidas, sin las desconocidas (se avisa; la
        Software Factory, que ya no existe, se quita avisando de ello) y sin agent-sandbox, que es de
        la máquina y nunca se guarda (si venía en el config se avisa y se quita);
      - a_instalar: a_guardar más agent-sandbox si se pide (--agent-sandbox o el config) y la
        máquina lo admite, más las que ya están instaladas en la máquina (su lanzador de
        ~/.local/bin apunta al kit), que se siguen actualizando pero no se guardan."""
    pedidas = []
    for n in de_config:
        if n == "software-factory":
            aviso('La aplicación "software-factory" de agents.config.json ya no existe: se quita')
        elif n not in APLICACIONES:
            aviso(
                'La aplicación "%s" de agents.config.json no existe (hay: %s): se quita'
                % (n, " ".join(APLICACIONES))
            )
        elif n not in pedidas:
            pedidas.append(n)
    if args.human_markdown and "human-markdown" not in pedidas:
        pedidas.append("human-markdown")
    if args.agent_cloud and "agent-cloud" not in pedidas:
        pedidas.append("agent-cloud")
    descartadas = []
    # agent-sandbox: se instala si se pide, pero no se guarda en el config
    sandbox_en_config = "agent-sandbox" in pedidas
    if sandbox_en_config:
        pedidas.remove("agent-sandbox")
    a_instalar = list(pedidas)
    if args.agent_sandbox or sandbox_en_config:
        if not agent_sandbox_admitida():
            texto = aviso_agent_sandbox_no_admitida() + (" y se quita de agents.config.json" if sandbox_en_config else "")
            if args.agent_sandbox and not args.por_all:
                fallo("agent-sandbox", texto)
            else:
                aviso(texto)
            descartadas.append("agent-sandbox")
        else:
            if sandbox_en_config:
                aviso("agent-sandbox es de la máquina, no del proyecto: se quita de agents.config.json (se instala igual)")
            a_instalar.append("agent-sandbox")
    a_instalar += [n for n in aplicaciones_instaladas() if n not in a_instalar and n not in descartadas]
    return a_instalar, pedidas


def aplicaciones_instaladas():
    """Las que ya están en la máquina."""
    r = []
    if app_instalada(LANZADOR_HUMAN_MARKDOWN, LANZADORES_ANTIGUOS_HUMAN_MARKDOWN):
        r.append("human-markdown")
    if agent_sandbox_admitida() and app_instalada(LANZADOR_AGENT_SANDBOX):
        r.append("agent-sandbox")
    if app_instalada(LANZADOR_AGENT_CLOUD):
        r.append("agent-cloud")
    return r


def instalar_aplicaciones(a_instalar):
    for nombre, instalar_aplicacion in (
        ("human-markdown", instalar_human_markdown),
        ("agent-sandbox", instalar_agent_sandbox),
        ("agent-cloud", instalar_agent_cloud),
    ):
        if nombre in a_instalar:
            with paso(nombre):
                instalar_aplicacion()


# ---------- Windows ----------


def comprobar_windows():
    """Comprobaciones al empezar en Windows. Si alguna falla, explica qué hacer y devuelve False."""
    problemas = []
    if not puede_crear_enlaces():
        problemas.append(
            "No se pueden crear enlaces simbólicos. Activa el Modo de desarrollador "
            "(Configuración → Sistema → Para programadores) y vuelve a lanzarlo"
        )
    codigo, salida = git(KIT, "config", "core.symlinks")
    if codigo is None:
        problemas.append("Falta git (Git for Windows): instálalo y vuelve a lanzarlo")
    elif salida.strip().lower() != "true":
        problemas.append(
            "El kit no tiene core.symlinks a true, así que git no crea enlaces simbólicos al clonar. "
            "Clona el kit con `git clone -c core.symlinks=true …`, o pon `git config core.symlinks true` "
            "y `git checkout -- .` en %s" % KIT
        )
    else:
        # Con core.symlinks=true, un enlace del kit que sea un fichero de texto es de un clon anterior
        ejemplo = KIT / "skills" / "global" / "k-human-markdown" / "references" / "ejemplo-spec.md"
        if os.path.lexists(str(ejemplo)) and not ejemplo.is_symlink():
            problemas.append(
                "%s no es un enlace: el kit se clonó sin enlaces simbólicos. Clona el kit con "
                "`git clone -c core.symlinks=true …`, o pon `git config core.symlinks true` y "
                "`git checkout -- .` en %s" % (ejemplo.relative_to(KIT).as_posix(), KIT)
            )
    if problemas:
        for p in problemas:
            aviso(p)
        return False
    _, largas = git(KIT, "config", "core.longpaths")
    if largas.strip().lower() != "true":
        aviso(
            "El kit no tiene core.longpaths a true: si git falla por rutas largas "
            "(human-markdown/lib/app/back/node_modules), pon `git config core.longpaths true`"
        )
    return True


def puede_crear_enlaces():
    """¿Puede este usuario crear enlaces simbólicos (Modo de desarrollador)? Se prueba de verdad,
    con os.symlink en una carpeta temporal."""
    try:
        with tempfile.TemporaryDirectory() as d:
            origen = os.path.join(d, "origen")
            enlace = os.path.join(d, "enlace")
            os.mkdir(origen)
            os.symlink(origen, enlace, target_is_directory=True)
            try:
                os.unlink(enlace)
            except OSError:
                pass
        return True
    except (OSError, NotImplementedError):
        return False


def ruta_cmd(*partes):
    """Ruta del kit con \\ y lista para un .cmd (el % se escribe %%)."""
    return ntpath.join(str(KIT), *partes).replace("%", "%%")


def codificacion_cmd():
    """cmd.exe lee los .cmd en la página de códigos OEM de la consola (si Python no la tiene, utf-8)."""
    try:
        codecs.lookup("oem")
        return "oem"
    except LookupError:
        return "utf-8"


def cmd_instalador():
    return [
        "@echo off",
        '"%s" %%*' % ruta_cmd("agent-kit-install.cmd"),
    ]


def cmd_human_markdown():
    """human-markdown.cmd: llama al human-markdown.cmd del kit, que busca node y lanza la app."""
    return [
        "@echo off",
        '"%s" %%*' % ruta_cmd("human-markdown", "human-markdown.cmd"),
    ]


def cmd_agent_progress():
    """agent-progress.cmd: llama al agent-progress.cmd del kit, que elige el python y lanza la app."""
    return [
        "@echo off",
        '"%s" %%*' % ruta_cmd("agent-progress", "agent-progress.cmd"),
    ]


def cmd_del_kit(ruta):
    """¿Existe ese .cmd y nombra al kit?"""
    ruta = Path(ruta)
    if not ruta.is_file():
        return False
    try:
        texto = ruta.read_bytes().decode(codificacion_cmd(), errors="replace")
    except OSError:
        return False
    return os.path.normcase(ruta_cmd() + "\\") in os.path.normcase(texto)


def escribir_cmd(dest, lineas, marcas):
    """Deja en dest un .cmd con esas líneas (CRLF), y lo rehace si su contenido cambia. Si ya hay
    un fichero que no es de agent-kit (no contiene ninguna de las marcas; vale una sola o una
    lista) lo respeta y avisa."""
    dest = Path(dest)
    if isinstance(marcas, str):
        marcas = [marcas]
    try:
        datos = ("\r\n".join(lineas) + "\r\n").encode(codificacion_cmd())
    except UnicodeEncodeError:
        aviso("  no se puede escribir %s: la ruta del kit tiene caracteres que cmd no entiende" % dest)
        return False
    existia = os.path.lexists(str(dest))
    if existia:
        if dest.is_symlink() or not dest.is_file():
            aviso("  %s existe y no es un fichero de agent-kit: lo dejo como está" % dest)
            return False
        try:
            actual = dest.read_bytes()
        except OSError:
            actual = b""
        if actual == datos:
            return True
        texto = actual.decode(codificacion_cmd(), errors="replace")
        if not any(marca in texto for marca in marcas):
            aviso("  %s existe y no es de agent-kit: lo dejo como está (bórralo y vuelve a lanzar esto)" % dest)
            return False
    dest.parent.mkdir(parents=True, exist_ok=True)
    with open(str(dest), "wb") as f:
        f.write(datos)
    info("  %s %s en %s" % ("~" if existia else "+", dest.name, dest.parent))
    return True


def entrada_path(texto):
    """Una entrada del Path, lista para comparar (sin comillas, con las variables expandidas)."""
    return os.path.normcase(os.path.normpath(os.path.expandvars(texto.strip().strip('"'))))


def avisar_cambio_entorno():
    """Avisa a las ventanas de que ha cambiado el entorno (WM_SETTINGCHANGE), para que el
    Explorador y las terminales nuevas vean el Path. Si falla no pasa nada: basta con
    abrir una sesión nueva."""
    try:
        import ctypes
        from ctypes import wintypes

        hwnd_broadcast = 0xFFFF
        wm_settingchange = 0x001A
        smto_abortifhung = 0x0002
        f = ctypes.windll.user32.SendMessageTimeoutW
        f.argtypes = [
            wintypes.HWND,
            wintypes.UINT,
            wintypes.WPARAM,
            wintypes.LPCWSTR,
            wintypes.UINT,
            wintypes.UINT,
            ctypes.POINTER(wintypes.DWORD),
        ]
        f.restype = wintypes.LPARAM
        resultado = wintypes.DWORD()
        f(hwnd_broadcast, wm_settingchange, 0, "Environment", smto_abortifhung, 5000, ctypes.byref(resultado))
    except Exception:
        pass


def anadir_al_path_windows(bin_dir):
    """Añade la carpeta al final del Path del usuario (HKCU\\Environment) si no está, conservando
    el tipo del valor (REG_EXPAND_SZ), y avisa del cambio. Devuelve True si lo ha añadido."""
    import winreg

    try:
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, "Environment", 0, winreg.KEY_READ | winreg.KEY_WRITE) as clave:
            try:
                valor, tipo = winreg.QueryValueEx(clave, "Path")
            except FileNotFoundError:
                valor, tipo = "", winreg.REG_EXPAND_SZ
            if not isinstance(valor, str):
                valor = ""
            if entrada_path(str(bin_dir)) in [entrada_path(e) for e in valor.split(";") if e.strip()]:
                return False
            nuevo = valor.rstrip(";") + ";" + str(bin_dir) if valor.strip(";") else str(bin_dir)
            winreg.SetValueEx(clave, "Path", 0, tipo, nuevo)
    except OSError as e:
        aviso("No se pudo añadir %s al Path del usuario (%s): añádelo a mano" % (bin_dir, e))
        return False
    avisar_cambio_entorno()
    info("  + %s añadido al Path del usuario (abre una terminal nueva)" % bin_dir)
    return True


def instalar_comando_propio_windows():
    """En %USERPROFILE%\\.local\\bin: el enlace agent-kit-install.sh (para Git Bash), agent-kit-install.cmd
    (para PowerShell y cmd), y esa carpeta en el Path del usuario."""
    bin_dir = home() / ".local" / "bin"
    enlazar_lanzador("agent-kit-install.sh", KIT / "agent-kit-install.sh", "")
    # Las marcas valen también para el .cmd de instalaciones anteriores (el .ps1 y el de bin\\), para rehacerlo
    marcas = ["agent-kit-install.ps1", "agent-kit-install.cmd"]
    escribir_cmd(bin_dir / "agent-kit-install.cmd", cmd_instalador(), marcas)
    anadir_al_path_windows(bin_dir)


# ---------- globales, hook y comando propio ----------


def instalar_hook_post_merge():
    """Tras cada git pull del kit se vuelven a sincronizar los globales."""
    hooks = KIT / ".git" / "hooks"
    hook = hooks / "post-merge"
    if not hooks.is_dir():
        return
    texto = HOOK_POST_MERGE % KIT.as_posix()  # con /: es un script de sh, también en Windows
    if os.path.lexists(str(hook)):
        try:
            actual = hook.read_text()
        except (OSError, UnicodeDecodeError):
            return
        # Solo se rehace uno que puso el kit: si no, se respeta
        if actual not in [h % KIT.as_posix() for h in HOOKS_POST_MERGE_ANTIGUOS]:
            return
        escribir_texto(hook, texto)
        hacer_ejecutable(hook)
        info("  ~ hook post-merge del kit")
        return
    escribir_texto(hook, texto)
    hacer_ejecutable(hook)
    info("  + hook post-merge del kit (git pull pone al día los globales)")


def instalar_comando_propio():
    """Deja el propio script en el PATH (enlace en ~/.local/bin), si no está ya en otra carpeta."""
    if es_windows():
        instalar_comando_propio_windows()
        return
    ruta_script = KIT / "agent-kit-install.sh"
    en_path = shutil.which("agent-kit-install.sh", path=PATH_ORIGINAL["valor"])
    if not en_path or norm(en_path) != norm(ruta_script):
        enlazar_lanzador("agent-kit-install.sh", ruta_script, "")
    asegurar_path()


# ---------- agent-progress ----------


def ruta_venv_agent_progress():
    """El venv con Rich de agent-progress: ${XDG_DATA_HOME:-~/.local/share}/agent-progress/venv."""
    return datos_usuario() / "agent-progress" / "venv"


def python_del_venv(venv):
    """El python de un venv (bin/python, o Scripts/python.exe en Windows), o None si no está."""
    for p in (Path(venv) / "bin" / "python", Path(venv) / "Scripts" / "python.exe"):
        if p.is_file():
            return p
    return None


def venv_con_rich(venv):
    """¿Tiene el venv un python que importa rich?"""
    py = python_del_venv(venv)
    if py is None:
        return False
    codigo, _ = ejecutar([str(py), "-c", "import rich"])
    return codigo == 0


def crear_venv_agent_progress(venv, requisitos):
    """Crea el venv (con --clear, así que rehace uno roto) e instala en él los requisitos.
    Aquí están todas las llamadas a python y pip. Devuelve True si ha ido bien."""
    codigo, _ = ejecutar([sys.executable, "-m", "venv", "--clear", str(venv)])
    if codigo != 0:
        return False
    py = python_del_venv(venv)
    if py is None:
        return False
    codigo, _ = ejecutar(
        [str(py), "-m", "pip", "install", "--quiet", "--disable-pip-version-check", "-r", str(requisitos)]
    )
    return codigo == 0


def preparar_venv_agent_progress():
    """Deja el venv con Rich de agent-progress. Si ya existe y su python importa rich no hace nada
    (no necesita red); si falta o está roto lo crea. Si falla borra el venv a medias, avisa y sigue."""
    requisitos = KIT / "agent-progress" / "lib" / "requirements.txt"
    venv = ruta_venv_agent_progress()
    if not requisitos.is_file() or venv_con_rich(venv):
        return
    info("  agent-progress: creando el entorno con Rich en %s" % venv)
    if crear_venv_agent_progress(venv, requisitos):
        info("  + agent-progress: entorno con Rich creado")
        return
    shutil.rmtree(str(venv), ignore_errors=True)
    aviso(
        "  agent-progress: no se pudo crear el entorno con Rich en %s (falta red, o en Debian y "
        "Ubuntu falta el paquete python3-venv: apt install python3-venv): vuelve a lanzar esto" % venv
    )


def instalar_agent_progress():
    """Siempre (no es una aplicación opcional): el comando agent-progress.sh (enlace en ~/.local/bin a
    agent-progress/agent-progress.sh y, en Windows, agent-progress.cmd) y el venv con Rich. Quita el
    enlace antiguo, sin extensión."""
    lanzador = KIT / "agent-progress" / "agent-progress.sh"
    if not lanzador.is_file():
        return
    enlazar_lanzador("agent-progress.sh", lanzador, "")
    quitar_enlace_antiguo("agent-progress", "agent-progress.sh")
    if es_windows():
        # La primera marca es la del .cmd de instalaciones anteriores, para rehacerlo
        escribir_cmd(
            home() / ".local" / "bin" / "agent-progress.cmd",
            cmd_agent_progress(),
            ["agent-progress\\progreso.py", "agent-progress\\agent-progress.cmd"],
        )
    preparar_venv_agent_progress()


# ---------- github ----------

ORDENES_GITHUB = ("github-issue.sh", "github-kanban.sh")


def instalar_github():
    """Siempre (no es una aplicación opcional): las órdenes github-issue.sh y github-kanban.sh
    (enlaces en ~/.local/bin a las de la carpeta github/; en Windows solo los enlaces, para Git
    Bash). Necesitan gh: si no está, avisa y las enlaza igual."""
    ordenes = [n for n in ORDENES_GITHUB if (KIT / "github" / n).is_file()]
    if not ordenes:
        return
    for n in ordenes:
        enlazar_lanzador(n, KIT / "github" / n, "")
    if not shutil.which("gh"):
        aviso("  github-issue.sh y github-kanban.sh necesitan gh (https://cli.github.com)")


# ---------- git-manager ----------


ORDENES_GIT_MANAGER = ("git-manager.sh", "git-clone.sh")


def instalar_git_manager():
    """Siempre (no es una aplicación opcional): las órdenes git-manager.sh y git-clone.sh (enlaces en
    ~/.local/bin a las de la carpeta git-manager/; en Windows solo los enlaces, para Git Bash)."""
    for n in ORDENES_GIT_MANAGER:
        lanzador = KIT / "git-manager" / n
        if lanzador.is_file():
            enlazar_lanzador(n, lanzador, "")


# ---------- proyecto ----------


def grupos_enlazados(proj):
    """Grupos que ya tiene instalados el proyecto (en .claude/skills o en .claude/agents)."""
    r = set()
    for t in TIPOS:
        base = KIT / t
        for l in listar_enlaces(proj / ".claude" / t):
            if not l.is_symlink():
                continue
            resto = resto_bajo(l, base)
            if resto is not None:
                partes = Path(resto).parts
                if len(partes) >= 2:
                    r.add(partes[0])
    return sorted(r)


def elegir_grupos(disponibles, marcados):
    """Menú de texto: lista numerada con los marcados; se escriben los números."""
    if not disponibles:
        return []
    info("Grupos de skills y agentes para este proyecto:")
    for i, g in enumerate(disponibles, 1):
        info("  %d) [%s] %s — %s" % (i, "x" if g in marcados else " ", g, resumen_grupo(g)))
    while True:
        r = preguntar(
            "Números de los grupos que quieres (separados por espacios; Intro deja los marcados; - para ninguno): "
        ).strip()
        if r == "":
            return [g for g in disponibles if g in marcados]
        if r == "-":
            return []
        numeros = set()
        malo = None
        for t in [x for x in re.split(r"[,\s]+", r) if x]:
            if t.isdigit() and 1 <= int(t) <= len(disponibles):
                numeros.add(int(t))
            else:
                malo = t
                break
        if malo is not None:
            aviso("'%s' no es un número de la lista (del 1 al %d)" % (malo, len(disponibles)))
            continue
        return [g for i, g in enumerate(disponibles, 1) if i in numeros]


def enlace_al_kit(l):
    """¿El enlace apunta a un skill o agente del kit?"""
    l = Path(l)
    if not l.is_symlink():
        return False
    return bajo(l, KIT / "skills") or bajo(l, KIT / "agents")


def reescribir_bloque(fichero, entradas):
    """Deja en fichero el bloque entre las marcas con las entradas (sin bloque si no hay
    ninguna) y conserva el resto. Si el fichero queda vacío, se borra."""
    fichero = Path(fichero)
    existe = fichero.is_file()
    lineas = fichero.read_text(encoding="utf-8", errors="replace").splitlines() if existe else []
    fuera = []
    dentro = False
    for linea in lineas:
        if linea == MARCA_INI:
            dentro = True
        elif linea == MARCA_FIN:
            dentro = False
        elif not dentro:
            fuera.append(linea)
    texto = "".join(x + "\n" for x in fuera)
    if entradas:
        texto += MARCA_INI + "\n" + "".join(e + "\n" for e in sorted(entradas)) + MARCA_FIN + "\n"
    if not texto:
        if existe:
            fichero.unlink()
        return
    if not existe or fichero.read_text(encoding="utf-8", errors="replace") != texto:
        escribir_texto(fichero, texto)


def actualizar_exclude(proj):
    """Los enlaces apuntan a rutas de esta máquina y no tiene sentido subirlos a git: van
    en el .gitignore de la raíz del repositorio (que sí se commitea, así nadie los añade por
    error). Se quita el bloque que versiones anteriores dejaban en .git/info/exclude."""
    codigo, _ = git(proj, "rev-parse", "--is-inside-work-tree")
    if codigo != 0:
        return
    _, top = git(proj, "rev-parse", "--show-toplevel")
    top = top.strip()

    entradas = set()
    for t in TIPOS:
        for l in listar_enlaces(proj / ".claude" / t):
            if not enlace_al_kit(l):
                continue
            rel = os.path.relpath(str(l), top)
            if es_windows():
                rel = rel.replace("\\", "/")  # las entradas del .gitignore siempre con /
            entradas.add("/" + rel)
            codigo, _ = git(top, "ls-files", "--error-unmatch", "--", rel)
            if codigo == 0:
                aviso("%s ya está commiteado en el proyecto: quítalo con git rm --cached %s" % (rel, rel))

    reescribir_bloque(Path(top) / ".gitignore", entradas)

    # Migración: el bloque antiguo de .git/info/exclude
    _, ruta_ex = git(proj, "rev-parse", "--git-path", "info/exclude")
    exclude = Path(os.path.realpath(os.path.join(str(proj), ruta_ex.strip())))
    if exclude.is_file() and MARCA_INI in exclude.read_text(encoding="utf-8", errors="replace").splitlines():
        reescribir_bloque(exclude, set())


def rama_por_defecto(proj):
    """develop, o la rama principal de origin si el repositorio no tiene develop."""
    codigo, _ = git(proj, "rev-parse", "--verify", "--quiet", "refs/remotes/origin/develop")
    if codigo != 0 and git(proj, "rev-parse", "--verify", "--quiet", "refs/heads/develop")[0] != 0:
        codigo, salida = git(proj, "symbolic-ref", "--short", "refs/remotes/origin/HEAD")
        if codigo == 0 and salida.startswith("origin/"):
            return salida.strip()[len("origin/"):]
    return "develop"


def config_por_defecto(proj):
    """Los valores de agents.config.json: la plataforma según la URL de origin, la rama y las carpetas."""
    _, origen = git(proj, "remote", "get-url", "origin")
    return {
        "repositorio": "github" if "github" in (origen or "") else "gitlab",
        "ramaPrincipalDesarrollo": rama_por_defecto(proj),
        "wiki": "agents_wiki",
        "planes": "agents_plans",
    }


def preguntar_config(proj):
    """Pregunta los valores de agents.config.json, sin crearlo."""
    datos = config_por_defecto(proj)
    repo_def = datos["repositorio"]
    while True:
        datos["repositorio"] = preguntar_valor("agents.config.json — repositorio (github o gitlab):", repo_def)
        if datos["repositorio"] in ("github", "gitlab"):
            break
        aviso("repositorio tiene que ser github o gitlab")
    for clave, texto in (
        ("ramaPrincipalDesarrollo", "rama donde acaba todo el trabajo y de la que salen las de los issues"),
        ("wiki", "carpeta de la wiki del proyecto"),
        ("planes", "carpeta de los planes"),
    ):
        datos[clave] = preguntar_valor("agents.config.json — %s (%s):" % (clave, texto), datos[clave])
    return datos


def crear_config(config_json, datos):
    escribir_texto(config_json, json.dumps(datos, indent=4, ensure_ascii=False) + "\n")
    info("  + agents.config.json (la configuración de los skills para este proyecto)")


def valor_config(datos, clave, defecto):
    v = datos.get(clave) if isinstance(datos, dict) else None
    return v if isinstance(v, str) and v else defecto


def _cargar_config(config_json):
    """El JSON de agents.config.json (un objeto). ConfigInvalido si no se puede leer
    o no es un objeto."""
    try:
        with open(str(config_json), encoding="utf-8-sig") as f:
            datos = json.load(f)
    except OSError as e:
        raise ConfigInvalido("%s no se puede leer: %s" % (config_json, e))
    except ValueError as e:
        raise ConfigInvalido("%s no es un JSON válido (%s): no lo toco, arréglalo a mano" % (config_json, e))
    if not isinstance(datos, dict):
        raise ConfigInvalido("%s no es un objeto JSON: no lo toco, arréglalo a mano" % config_json)
    return datos


def _lista_config(config_json, bloque, nombre):
    """La lista de textos «nombre» del bloque de la clave del kit (vacía si falta)."""
    v = bloque.get(nombre)
    if v is None:
        return []
    if not isinstance(v, list) or not all(isinstance(x, str) for x in v):
        raise ConfigInvalido(
            '%s: "%s".%s tiene que ser una lista de textos: no lo toco, arréglalo a mano'
            % (config_json, CLAVE_CONFIG, nombre)
        )
    return v


def _bloque_config(config_json, datos):
    bloque = datos.get(CLAVE_CONFIG)
    if bloque is None:
        return {}
    if not isinstance(bloque, dict):
        raise ConfigInvalido('%s: "%s" tiene que ser un objeto: no lo toco, arréglalo a mano' % (config_json, CLAVE_CONFIG))
    return bloque


def leer_config_kit(config_json):
    """Lee los grupos y las aplicaciones del proyecto: (grupos, aplicaciones), las listas de
    la clave "logongas/agent-kit" de agents.config.json (vacías si falta el fichero, la clave
    o la lista). Lanza ConfigInvalido, sin tocar nada, si el JSON no es válido o la clave
    no tiene la forma esperada."""
    config_json = Path(config_json)
    if not config_json.is_file():
        return [], []
    bloque = _bloque_config(config_json, _cargar_config(config_json))
    return (
        _lista_config(config_json, bloque, "grupos"),
        _lista_config(config_json, bloque, "aplicaciones"),
    )


def leer_java_config(config_json):
    """La versión de Java del proyecto (la clave java de "logongas/agent-kit"), o None si no la dice."""
    config_json = Path(config_json)
    if not config_json.is_file():
        return None
    v = _bloque_config(config_json, _cargar_config(config_json)).get("java")
    if v is None:
        return None
    if isinstance(v, bool) or not RE_JAVA.match(str(v)):
        raise ConfigInvalido(
            '%s: "%s".java tiene que ser un número de versión ("25"): no lo toco, arréglalo a mano'
            % (config_json, CLAVE_CONFIG)
        )
    return str(v)


def guardar_config_kit(config_json, grupos, aplicaciones, java=None):
    """Guarda las dos listas (ordenadas y sin repetidos) y, si se da, la versión de Java en la clave
    "logongas/agent-kit" de agents.config.json. Conserva el resto de claves y su orden (la clave nueva va al
    final) y lo que haya dentro de la clave. Solo escribe si algo cambia; devuelve True si escribió.
    Si el fichero no existe no hace nada (False). Lanza ConfigInvalido, sin tocar nada, si el
    JSON no es válido."""
    config_json = Path(config_json)
    if not config_json.is_file():
        return False
    datos = _cargar_config(config_json)
    antes = _bloque_config(config_json, datos)
    _lista_config(config_json, antes, "grupos")
    _lista_config(config_json, antes, "aplicaciones")
    despues = dict(antes)
    despues["grupos"] = sorted(set(grupos))
    despues["aplicaciones"] = sorted(set(aplicaciones))
    if java and str(antes.get("java")) != java:
        despues["java"] = java
    if CLAVE_CONFIG in datos and datos[CLAVE_CONFIG] == despues:
        return False
    datos[CLAVE_CONFIG] = despues  # si ya estaba, conserva su sitio; si no, va al final
    escribir_texto(config_json, json.dumps(datos, indent=4, ensure_ascii=False) + "\n")
    return True


def repo_de_url(url):
    """La última parte de la URL (o ruta) de un repositorio, sin .git; vacío si no la tiene. De una URL
    solo se mira la ruta: lo de antes (https://usuario:token@host) y lo de después (?...) puede llevar
    credenciales."""
    url = url.strip().replace("\\", "/")
    if "://" in url:
        url = re.split(r"[?#]", url.split("://", 1)[1])[0].partition("/")[2]
    nombre = re.split(r"[/:]", url.rstrip("/"))[-1]
    if nombre.endswith(".git"):
        nombre = nombre[: -len(".git")]
    return "" if nombre in (".", "..") else nombre


def nombre_proyecto(proj):
    """El nombre del repositorio de origin y, si no se puede saber, el de la carpeta (que puede
    llamarse como una rama)."""
    codigo, origen = git(proj, "remote", "get-url", "origin")
    return (repo_de_url(origen) if codigo == 0 else "") or proj.name


def crear_carpetas(proj, config_json):
    """Carpetas de la wiki (con un index.md inicial) y de los planes."""
    try:
        with open(str(config_json), encoding="utf-8") as f:
            datos = json.load(f)
    except (OSError, ValueError) as e:
        aviso("agents.config.json no se puede leer (%s): no se crean las carpetas de la wiki y de los planes" % e)
        return
    wiki = valor_config(datos, "wiki", "agents_wiki")
    planes = valor_config(datos, "planes", "agents_plans")
    d_wiki = proj / wiki.lstrip("/\\")
    d_planes = proj / planes.lstrip("/\\")
    if not (d_wiki / "index.md").exists():
        d_wiki.mkdir(parents=True, exist_ok=True)
        escribir_texto(
            d_wiki / "index.md",
            "# Wiki de %s\n\n<!-- Resumen del proyecto y lista de páginas: los escribe el skill k-wiki con la primera página. -->\n"
            % nombre_proyecto(proj),
        )
        info("  + %s/index.md" % wiki)
    if not d_planes.is_dir():
        d_planes.mkdir(parents=True, exist_ok=True)
        (d_planes / ".gitkeep").touch()
        info("  + %s/ (con .gitkeep para que git la guarde vacía)" % planes)


def grupos_validos_del_config(grupos):
    """Los grupos del config que existen en el kit; avisa de los que ya no (se quitan)."""
    r = []
    for g in grupos:
        if g == "global" or not existe_grupo(g):
            # ascii() deja en una línea lo que venga en el fichero: en GitHub Actions un aviso con otra línea
            # que empiece por :: sería una orden
            aviso('El grupo "%s" de agents.config.json ya no existe en el kit: se quita' % ascii(g)[1:-1])
        elif g not in r:
            r.append(g)
    return r


def apuntar_commit(proj, con_agent_cloud):
    """Apunta en PENDIENTE los ficheros del proyecto que deja el instalador y están sin commitear."""
    raiz = raiz_del_repositorio(proj)
    datos = {}
    if (proj / "agents.config.json").is_file():
        datos = _cargar_config(proj / "agents.config.json")
    candidatos = [
        proj / "agents.config.json",
        proj / valor_config(datos, "wiki", "agents_wiki").lstrip("/\\") / "index.md",
        proj / valor_config(datos, "planes", "agents_plans").lstrip("/\\") / ".gitkeep",
        raiz / ".gitignore",
    ]
    if con_agent_cloud:
        plantilla = KIT / "agent-cloud" / "plantilla"
        candidatos += [raiz / f.relative_to(plantilla) for f in sorted(plantilla.rglob("*")) if f.is_file()]
    sin_commitear = [
        os.path.relpath(real(f), real(proj)).replace("\\", "/")
        for f in candidatos
        if git(proj, "status", "--porcelain", "--", str(f))[1].strip()
    ]
    if sin_commitear:
        PENDIENTE.append(
            "Commitea y sube estos ficheros del proyecto%s:\n%s"
            % (
                " a la rama por defecto, de donde los lee GitHub" if con_agent_cloud else "",
                "\n".join(sin_commitear),
            )
        )


def instalar_proyecto(d):
    """Deja en el proyecto lo que dice la Decision d."""
    proj = d.proyecto
    config_json = proj / "agents.config.json"
    con_agent_cloud = "agent-cloud" in d.a_guardar

    with paso("Skills y agentes del proyecto", callado=d.grupos is None):
        if d.grupos is not None:
            for t in TIPOS:
                instalar(t, proj / ".claude" / t, d.grupos)
        actualizar_exclude(proj)

    # agent-cloud va aquí y no en instalar_aplicaciones(): necesita el proyecto
    if con_agent_cloud:
        with paso("agent-cloud"):
            instalar_agent_cloud()
            instalar_agent_cloud_en_proyecto(proj)

    with paso("Configuración del proyecto", callado=not (d.config_nuevo or config_json.exists())):
        if d.config_nuevo:
            crear_config(config_json, d.config_nuevo)
        if config_json.exists():
            grupos = d.grupos if d.grupos is not None else leer_config_kit(config_json)[0]
            if guardar_config_kit(config_json, grupos, d.a_guardar, d.java) and not d.config_nuevo:
                info("  ~ agents.config.json: guardados los grupos y las aplicaciones del proyecto")
            crear_carpetas(proj, config_json)

    if con_agent_cloud:
        apuntar_pendiente_agent_cloud(proj)
    apuntar_commit(proj, con_agent_cloud)


# ---------- opciones y main ----------


class Parser(argparse.ArgumentParser):
    def error(self, message):
        if message.startswith("unrecognized arguments: "):
            message = "Opción desconocida: " + message[len("unrecognized arguments: "):]
        elif message.startswith("expected one argument"):
            message = "Falta el valor de la opción: " + message
        aviso(message)
        self.print_help(sys.stderr)
        sys.exit(1)


# Las opciones que cambiaron de nombre. --solo-global no está: sigue valiendo, porque la llaman los hooks
# post-merge ya instalados (ver instalar_hook_post_merge()).
OPCIONES_ANTIGUAS = {
    "--grupos": "--groups",
    "--con-human-markdown": "--human-markdown",
    "--con-agent-sandbox": "--agent-sandbox",
    "--con-agent-cloud": "--agent-cloud",
}


def crear_parser():
    p = Parser(
        prog="agent-kit-install.sh",
        usage="agent-kit-install.sh [opciones]",
        description="Sin opciones pregunta qué instalar, enseña la lista y pide confirmación.\n"
        "Con opciones no lo pregunta: instala la base (programas, skills y comandos del kit) y lo que se pide.\n"
        "Con terminal ofrece al acabar los pasos que falten: iniciar las sesiones y preparar agent-sandbox.\n"
        "Hace falta tener git, con tu nombre y tu correo, y Claude Code u OpenCode.\n"
        "En una máquina virtual de agent-sandbox y en GitHub Actions siempre actúa como con --only-tools.",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        allow_abbrev=False,
        add_help=False,
    )
    p.add_argument("-h", "--help", action="help", help="Esta ayuda")
    p.add_argument(
        "--human-markdown",
        action="store_true",
        help="human-markdown: su comando, el hook del kit y herdr",
    )
    p.add_argument(
        "--agent-sandbox",
        action="store_true",
        help="agent-sandbox (solo Linux x86-64): docker, sbx, sus permisos y su comando, y lanza su setup",
    )
    p.add_argument(
        "--agent-cloud",
        action="store_true",
        help="agent-cloud (solo GitHub): su comando y, en el proyecto, los ficheros que le falten y la etiqueta",
    )
    p.add_argument("--all", action="store_true", help="Las tres; la que no se pueda instalar se avisa y se salta")
    p.add_argument(
        "--groups",
        metavar="java,angular",
        default=None,
        help="Grupos a dejar en el proyecto, con sus skills y sus programas, separados por comas o espacios "
        '(--groups "" quita todos). Disponibles: ' + " ".join(grupos_disponibles()),
    )
    p.add_argument("--no-config", dest="config", action="store_false", help="No crear agents.config.json si no existe")
    p.add_argument(
        "--only-tools",
        action="store_true",
        help="Solo los programas, sin skills ni comandos y sin tocar el proyecto: los de la base y los de los "
        "grupos (los de --groups o, sin ella, los de agents.config.json). Para una VM o GitHub Actions",
    )
    p.add_argument(
        "--update",
        action="store_true",
        help="Solo poner al día los skills y comandos del kit, sin instalar programas ni tocar el proyecto. "
        "Es lo que hace el hook del kit tras cada git pull",
    )
    p.add_argument("--solo-global", dest="update", action="store_true", help=argparse.SUPPRESS)
    return p


def leer_argumentos(argv):
    p = crear_parser()
    for a in sys.argv[1:] if argv is None else argv:
        nueva = OPCIONES_ANTIGUAS.get(a.split("=", 1)[0])
        if nueva:
            p.error("%s ahora se llama %s" % (a.split("=", 1)[0], nueva))
    args = p.parse_args(argv)
    args.por_all = args.all  # con --all, lo que no se pueda instalar solo se avisa
    aplicaciones = args.all or args.human_markdown or args.agent_sandbox or args.agent_cloud
    if args.update and (args.only_tools or aplicaciones or args.groups is not None):
        p.error("--update va solo")
    if args.only_tools and aplicaciones:
        p.error("--only-tools solo admite --groups")
    if args.all:
        args.human_markdown = args.agent_sandbox = args.agent_cloud = True
    args.pide = aplicaciones or args.groups is not None
    return args


def main(argv=None):
    if es_windows():
        os.system("")  # así cmd y PowerShell entienden los colores
        # Con la salida redirigida, la consola de Windows usa una página de códigos que no tiene ⚠ ni —
        for flujo in (sys.stdout, sys.stderr):
            if hasattr(flujo, "reconfigure"):
                flujo.reconfigure(errors="replace")
    args = leer_argumentos(argv)
    del FALLOS[:]
    del PENDIENTE[:]
    AVISOS["cuantos"] = 0
    preparar_path()
    donde = sitio()
    if donde:
        nombre = "una máquina virtual de agent-sandbox" if donde == "sandbox" else "GitHub Actions"
        if args.human_markdown or args.agent_sandbox or args.agent_cloud:
            aviso("Esto es %s: aquí solo se instalan programas, no las aplicaciones del kit" % nombre)
            return 1
        if args.update:
            info("Esto es %s: no hay nada que poner al día" % nombre)
            return 0
        if not args.only_tools:
            info("Esto es %s: se instalan solo los programas (--only-tools)" % nombre)
            args.only_tools = True
    try:
        if es_windows() and not comprobar_windows():
            return 1
        if args.update:
            return actualizar()
        if args.only_tools:
            return instalar_solo_programas(args)
        return instalar_todo(args)
    except Cancelado:
        info("Cancelado.")
        return 1
    except ConfigInvalido as e:
        aviso(str(e))
        return 1


def instalar_globales():
    """Lo del kit que va en la máquina: los skills y agentes globales y los comandos."""
    with paso("Skills y agentes globales"):
        for t in TIPOS:
            instalar(t, home() / ".claude" / t, ["global"])
    with paso("Comandos del kit"):
        instalar_hook_post_merge()
        instalar_comando_propio()
        instalar_agent_progress()
        instalar_github()
        instalar_git_manager()
    with paso("Restos de versiones anteriores", callado=True):
        quitar_mcp_antiguo()
        limpiar_software_factory()


def actualizar():
    """--update: lo del kit y las aplicaciones que ya estén instaladas. No instala programas ni pregunta
    (la lanza el hook post-merge): si falta alguno, lo dice."""
    instalar_globales()
    instalar_aplicaciones(aplicaciones_instaladas())
    faltan = [p.nombre for p in programas_necesarios() if not p.esta()]
    if faltan:
        aviso("Faltan programas (%s): lanza agent-kit-install.sh para instalarlos" % ", ".join(faltan))
    return 0


def grupos_pedidos(texto):
    """Los grupos de --groups, o None (con un aviso) si alguno no existe."""
    grupos = [g for g in re.split(r"[,\s]+", texto) if g]
    for g in grupos:
        if g == "global" or not existe_grupo(g):
            aviso("El grupo '%s' no existe" % g)
            return None
    return grupos


def instalar_solo_programas(args):
    """--only-tools: los programas de la base y de los grupos. Del proyecto solo lee agents.config.json."""
    config_json = Path.cwd() / "agents.config.json"
    if args.groups is not None:
        grupos = grupos_pedidos(args.groups)
        if grupos is None:
            return 1
    else:
        grupos = grupos_validos_del_config(leer_config_kit(config_json)[0])
    programas = programas_necesarios(
        grupos, leer_java_config(config_json), gitlab=es_de_gitlab(Path.cwd()), solo_programas=True
    )
    instalar_programas(ensenar_programas(programas))
    asegurar_path()
    return resumen_final("Los programas están listos")


class Decision:
    """Lo que se va a instalar. Se decide todo, preguntando si hace falta, antes de tocar nada."""

    proyecto = None  # la carpeta del proyecto; None: solo lo de la máquina
    config_nuevo = None  # los valores del agents.config.json que se va a crear
    grupos = None  # los grupos que quedan en el proyecto; None: se dejan como están
    java = None  # la versión del JDK que pide el proyecto
    a_instalar = ()  # las aplicaciones que se instalan o se ponen al día
    a_guardar = ()  # las que se guardan en agents.config.json
    pedidas = ()  # las que se han pedido o lleva el config: de estas se instalan los programas


def decidir(args, preguntar_todo):
    """Devuelve la Decision, o None si lo pedido no vale. Sin argumentos y con terminal pregunta; con
    argumentos, solo lo que piden; sin terminal ni argumentos, lo que dice agents.config.json."""
    d = Decision()
    proj = Path.cwd().resolve()
    config_json = proj / "agents.config.json"
    if proj == home().resolve():
        info("Estás en $HOME: se instala solo lo de la máquina, nada de proyecto.")
        en_proyecto = False
    elif preguntar_todo:
        en_proyecto = preguntar_si("¿Preparar también el proyecto de %s?" % proj, True)
    elif args.pide:
        # human-markdown y agent-sandbox son de la máquina: no convierten cualquier carpeta en un proyecto
        en_proyecto = args.groups is not None or args.agent_cloud or config_json.exists()
    else:
        en_proyecto = True

    grupos_config, aplicaciones_config = [], []
    gitlab = False
    if en_proyecto:
        d.proyecto = proj
        grupos_config, aplicaciones_config = leer_config_kit(config_json)
        d.java = leer_java_config(config_json)
        gitlab = es_de_gitlab(proj)
        if args.groups is not None:
            d.grupos = grupos_pedidos(args.groups)
            if d.grupos is None:
                return None
        if args.config and not config_json.exists():
            if preguntar_todo:
                d.config_nuevo = preguntar_config(proj)
                gitlab = d.config_nuevo["repositorio"] == "gitlab"
            elif args.pide:
                d.config_nuevo = config_por_defecto(proj)
                d.config_nuevo["repositorio"] = "gitlab" if gitlab else "github"
            else:
                aviso(
                    "El proyecto no tiene agents.config.json y no hay terminal para preguntar sus valores: "
                    "lánzalo en una terminal para crearlo"
                )
        if preguntar_todo:
            # Se proponen los del config (no los enlazados); sin config, ninguno
            d.grupos = elegir_grupos(grupos_disponibles(), set(grupos_validos_del_config(grupos_config)))
            if "java" in d.grupos and d.java is None:
                d.java = preguntar_java()
        elif d.grupos is None and not args.pide:
            d.grupos = grupos_sin_terminal(config_json, grupos_config)

    if preguntar_todo:
        preguntar_aplicaciones(args, aplicaciones_config, en_proyecto and not gitlab)
    d.a_instalar, d.a_guardar = resolver_aplicaciones(args, aplicaciones_config)
    if gitlab and "agent-cloud" in d.a_guardar:
        no_se_puede = aviso if args.por_all or not args.agent_cloud else lambda t: fallo("agent-cloud", t)
        no_se_puede(
            "agent-cloud solo funciona con GitHub y el proyecto es de GitLab: no se instala"
            + (" y se quita de agents.config.json" if "agent-cloud" in aplicaciones_config else "")
        )
        d.a_guardar.remove("agent-cloud")
        if not app_instalada(LANZADOR_AGENT_CLOUD):
            d.a_instalar.remove("agent-cloud")
    d.pedidas = [
        a
        for a in d.a_instalar
        if a in d.a_guardar or (a == "agent-sandbox" and (args.agent_sandbox or a in aplicaciones_config))
    ]
    d.gitlab = gitlab
    return d


def preguntar_java():
    """La versión del JDK: propone la que ya hay en la máquina."""
    while True:
        r = preguntar_valor("Versión de Java del proyecto:", str(version_jdk() or JAVA_DEFECTO))
        if RE_JAVA.match(r):
            return r
        aviso("La versión de Java tiene que ser un número (21, 25…)")


def preguntar_aplicaciones(args, del_config, con_agent_cloud):
    """Pregunta por las aplicaciones que no lleva el proyecto ni están en la máquina, y las apunta en args."""

    def falta(nombre, lanzador):
        return nombre not in del_config and not app_instalada(lanzador)

    if falta("human-markdown", LANZADOR_HUMAN_MARKDOWN):
        args.human_markdown = preguntar_si(
            "¿Instalar human-markdown, para revisar las especificaciones en el navegador?", False
        )
    if agent_sandbox_admitida() and falta("agent-sandbox", LANZADOR_AGENT_SANDBOX):
        args.agent_sandbox = preguntar_si(
            "¿Instalar agent-sandbox, para lanzar agentes en una máquina virtual de este ordenador?", False
        )
    # Tener el comando en la máquina no dice nada del proyecto: se pregunta en cada uno
    if con_agent_cloud and "agent-cloud" not in del_config:
        args.agent_cloud = preguntar_si(
            "¿Instalar agent-cloud, para lanzar agentes en GitHub Actions en este proyecto?", False
        )


def grupos_sin_terminal(config_json, grupos_config):
    """Los grupos cuando no se han pedido ni se pueden preguntar: los de agents.config.json. None si no hay."""
    if not config_json.exists():
        aviso(
            "Sin terminal y sin --groups: sin agents.config.json no se sabe qué grupos lleva el proyecto "
            "(se dejan los enlaces del proyecto como están)"
        )
        return None
    elegidos = grupos_validos_del_config(grupos_config)
    if elegidos:
        info("Sin terminal y sin --groups: se instalan los grupos de agents.config.json (%s)" % " ".join(elegidos))
    else:
        aviso(
            'Sin terminal y sin --groups, y agents.config.json no tiene grupos en "%s": '
            "no se instala ningún grupo (se quitan los enlaces del kit del proyecto)" % CLAVE_CONFIG
        )
    return elegidos


def ensenar_resto(d):
    info(color("Del kit:", "negrita"))
    info("  + skills, agentes y comandos globales, en %s" % home())
    for a in d.a_instalar:
        info("  + %s" % a)
    if d.proyecto:
        info(color("En el proyecto %s:" % d.proyecto, "negrita"))
        if d.config_nuevo:
            info("  + agents.config.json (%s)" % ", ".join("%s: %s" % v for v in d.config_nuevo.items()))
        if d.grupos is not None:
            info("  + skills y agentes de: %s" % (" ".join(d.grupos) or "ningún grupo"))
        if "agent-cloud" in d.a_guardar:
            info("  + los ficheros de agent-cloud y su etiqueta en GitHub")


def instalar_todo(args):
    requisitos = requisitos_que_faltan()
    if requisitos:
        aviso("Antes de instalar agent-kit hace falta:")
        for r in requisitos:
            print(pintar("  - %s" % r, sys.stderr), file=sys.stderr, flush=True)
        return 1
    preguntar_todo = interactivo() and not args.pide
    d = decidir(args, preguntar_todo)
    if d is None:
        return 1
    faltan = ensenar_programas(programas_necesarios(d.grupos or (), d.java, d.pedidas, d.gitlab))
    ensenar_resto(d)
    if preguntar_todo:
        info()
        if not preguntar_si("¿Continuar?", True):
            raise Cancelado()

    titulo("Instalación")
    # Los programas van antes, porque lo demás los usa
    instalar_programas(faltan)
    ofrecer_sesion_git(d.gitlab)
    instalar_globales()
    # agent-cloud, si el proyecto lo lleva, lo instala instalar_proyecto()
    en_proyecto = d.a_guardar if d.proyecto else ()
    instalar_aplicaciones([a for a in d.a_instalar if a != "agent-cloud" or a not in en_proyecto])
    if d.proyecto:
        instalar_proyecto(d)
    sandbox = args.agent_sandbox and "agent-sandbox" in d.a_instalar
    apuntar_pendiente(sandbox)
    ofrecer_sesion_claude()
    if sandbox:
        preparar_agent_sandbox()
    return resumen_final("agent-kit está instalado")


if __name__ == "__main__":
    sys.exit(main())
