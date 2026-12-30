#!/usr/bin/env python3
# agent-kit-install.py — instala el agent-kit con enlaces simbólicos.
#
# El kit tiene dos tipos de elementos, repartidos en grupos (global, java,
# angular…) con el mismo nombre en las dos carpetas:
#   - skills/<grupo>/<skill>/SKILL.md  → se enlaza la carpeta en .claude/skills
#   - agents/<grupo>/<agente>.md        → se enlaza el fichero en .claude/agents
#     (AGENTS.md no es un agente: es la documentación de la carpeta)
#   - <grupo>/<nombre>.instalar.py (opcional) → lo que hay que instalar en el
#     ordenador para que funcione el skill o agente <nombre> (ver requisitos())
# Un grupo puede estar solo en una de las dos carpetas; si está en las dos,
# se pregunta una sola vez y se instalan sus skills y sus agentes.
#
# 1. Siempre: enlaza el grupo global en ~/.claude/skills y ~/.claude/agents
#    (y quita los enlaces del kit que ya no existen).
# 2. En la carpeta desde la que se lanza (si no es $HOME, donde avisa de que
#    solo instala los globales; el propio kit sí vale como proyecto): pregunta si instala
#    los de proyecto y, si sí, qué grupos (java, angular…) enlazar en
#    ./.claude/skills y ./.claude/agents.
# 3. Si el proyecto no tiene agents.config.json (configuración que leen los skills),
#    pregunta sus valores y lo crea.
# 4. Si hay agents.config.json, crea las carpetas de la wiki (con un index.md
#    inicial) y de los planes que digan si no existen.
# Siempre, también con --solo-global y sin pedirlo, deja además los comandos agent-progress.sh
# (ver instalar_agent_progress()), github-issue.sh y github-kanban.sh (ver instalar_github()) y
# git-manager.sh y git-clone.sh (ver instalar_git_manager()), y just, que usa el skill k-just (ver instalar_just()).
# Además, solo si se piden con --con-human-markdown / --con-agent-sandbox, si las lleva el
# proyecto en "logongas/agent-kit".aplicaciones de su agents.config.json, o si ya están
# instaladas (su lanzador de ~/.local/bin apunta al kit): deja human-markdown, cuya app
# compilada está en el kit (ver instalar_human_markdown()); y enlaza agent-sandbox.sh, que
# solo es de Linux x86-64 y nunca se guarda en el config porque es de la máquina (ver
# instalar_agent_sandbox()). Lo mismo con --con-agent-cloud (o el config): enlaza agent-cloud.sh
# y, en el proyecto, copia los ficheros de agent-cloud/plantilla/ que falten y crea la etiqueta
# (ver instalar_agent_cloud() e instalar_agent_cloud_en_proyecto()).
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
import json
import ntpath
import os
import platform
import re
import shutil
import subprocess
import tempfile
import urllib.request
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

HOOK_POST_MERGE = '#!/bin/sh\nexec "%s/agent-kit-install.sh" --solo-global\n'
RUTA_ANTIGUA_POST_MERGE = "/bin/agent-kit-install.sh"  # donde estaba el lanzador antes
RUTA_PRE_COMMIT = "human-markdown/lib/pre-commit"  # el script que llama el hook pre-commit
RUTA_ANTIGUA_PRE_COMMIT = "human-markdown/bin/pre-commit"  # donde estaba antes
HOOK_PRE_COMMIT = (
    "#!/bin/sh\n"
    'script="$(git rev-parse --show-toplevel)/%s"\n'
    '[ ! -x "$script" ] || exec "$script"\n'
) % RUTA_PRE_COMMIT

# Ficheros .instalar.py ya lanzados en esta ejecución (por su ruta real)
REQUISITOS_LANZADOS = set()


class Cancelado(Exception):
    pass


class ConfigInvalido(Exception):
    """agents.config.json no se puede leer o no tiene la forma esperada: no se toca."""


# ---------- utilidades ----------


def info(texto=""):
    print(texto, flush=True)


def aviso(texto):
    print("⚠ " + texto, file=sys.stderr, flush=True)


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


def requisitos(e):
    """Si el skill o agente e necesita algo instalado en el ordenador, lo dice un
    script al lado con su nombre y .instalar.py (skills/global/playwright-cli.instalar.py,
    agents/<grupo>/<agente>.instalar.py). Se lanza cada vez: tiene que comprobar
    si ya está y no hacer nada en ese caso. Si falla, se avisa y se sigue.
    Varios pueden compartir el mismo script con enlaces a él: se lanza una sola vez."""
    s = str(e)
    base = s[:-3] if s.endswith(".md") else s
    req = Path(base + ".instalar.py")
    if not req.is_file():
        return
    r = real(req)
    if norm(req) in REQUISITOS_LANZADOS:
        return
    REQUISITOS_LANZADOS.add(norm(req))
    try:
        codigo = subprocess.call([sys.executable, r])
    except OSError:
        codigo = 1
    if codigo != 0:
        try:
            rel = req.relative_to(KIT).as_posix()
        except ValueError:
            rel = str(req)
        aviso("Falló %s: %s puede no funcionar hasta que lo instales a mano" % (rel, os.path.basename(base)))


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
            requisitos(e)
    limpiar(dest_dir, queridos, KIT / tipo)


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
    enlazado en ~/.local/bin, y avisa de lo que falte en el ordenador y de que hay que lanzar
    «agent-sandbox.sh setup». No hay nada que bajar."""
    lanzador = KIT / "agent-sandbox" / LANZADOR_AGENT_SANDBOX
    if not agent_sandbox_admitida():
        aviso(aviso_agent_sandbox_no_admitida())
        return
    info("agent-sandbox")
    enlazar_lanzador(LANZADOR_AGENT_SANDBOX, lanzador, "")

    # Lo que tiene que tener el ordenador (solo avisa)
    kvm = "/dev/kvm"
    if not (os.access(kvm, os.R_OK) and os.access(kvm, os.W_OK)):
        aviso("  /dev/kvm no accesible: sudo usermod -aG kvm $USER y vuelve a iniciar sesión")
    if not shutil.which("docker"):
        aviso("  falta Docker Engine (y sbx): curl -fsSL https://get.docker.com | sudo SBX=1 sh")
    if not shutil.which("sbx"):
        aviso("  falta sbx: curl -fsSL https://get.docker.com | sudo SBX=1 sh")
    if not python_310_disponible():
        aviso("  agent-sandbox necesita python 3.10 o posterior (se ha probado python3 y python)")
    info("  lanza «%s setup» para comprobar la máquina y preparar la plantilla" % LANZADOR_AGENT_SANDBOX)


# ---------- agent-cloud ----------


def instalar_agent_cloud():
    """La parte de la máquina de agent-cloud: su comando (agent-cloud/agent-cloud.sh del kit)
    enlazado en ~/.local/bin (en Windows solo el enlace, para Git Bash)."""
    info("agent-cloud")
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
    sesión o si falla por otra cosa, avisa y sigue."""
    orden = "gh label create %s" % ETIQUETA_AGENT_CLOUD
    gh = shutil.which("gh")
    if not gh:
        aviso("  falta gh (https://cli.github.com): instálalo, lanza `gh auth login` y `%s`" % orden)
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
        aviso("  no se pudo crear la etiqueta (¿sin sesión? `gh auth login`): créala con `%s`" % orden)
        return
    info("  + etiqueta %s creada en GitHub" % ETIQUETA_AGENT_CLOUD)


def instalar_agent_cloud_en_proyecto(proj):
    """La parte del proyecto de agent-cloud: los ficheros de la plantilla, la etiqueta y lo que
    queda por hacer a mano."""
    codigo, top = git(proj, "rev-parse", "--show-toplevel")
    raiz = Path(top.strip()) if codigo == 0 and top.strip() else proj  # .github va en la raíz
    info("agent-cloud en %s" % raiz)
    copiar_plantilla_agent_cloud(raiz)
    crear_etiqueta_agent_cloud(raiz)
    info(
        "  Para que funcione, lo que falte:\n"
        "    - Los secretos del agente que uses: con Claude, `claude setup-token` y "
        "`gh secret set CLAUDE_CODE_OAUTH_TOKEN`; con OpenCode, `gh secret set OPENCODE_API_KEY`\n"
        "    - GitHub Pages con origen «GitHub Actions» (Settings → Pages)\n"
        "    - Un justfile con setup, build, start, info, stop y los tests (test-offline-fast, test-offline-slow y "
        "test-online-slow)\n"
        "    - Adaptar .github/actions/agent-cloud-preparar/action.yml (comentarios ADAPTAR)\n"
        "    - Commitear los ficheros y subirlos a la rama por defecto"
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

    info("human-markdown")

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
      - a_guardar: las del config más las de --con-*, sin las desconocidas (se avisa; la
        Software Factory, que ya no existe, se quita avisando de ello) y sin agent-sandbox, que es de
        la máquina y nunca se guarda (si venía en el config se avisa y se quita);
      - a_instalar: a_guardar más agent-sandbox si se pide (--con-agent-sandbox o el config) y la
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
    if args.con_human_markdown and "human-markdown" not in pedidas:
        pedidas.append("human-markdown")
    if args.con_agent_cloud and "agent-cloud" not in pedidas:
        pedidas.append("agent-cloud")
    descartadas = []
    # agent-sandbox: se instala si se pide, pero no se guarda en el config
    sandbox_en_config = "agent-sandbox" in pedidas
    if sandbox_en_config:
        pedidas.remove("agent-sandbox")
    a_instalar = list(pedidas)
    if args.con_agent_sandbox or sandbox_en_config:
        if not agent_sandbox_admitida():
            aviso(aviso_agent_sandbox_no_admitida() + (" y se quita de agents.config.json" if sandbox_en_config else ""))
            descartadas.append("agent-sandbox")
        else:
            if sandbox_en_config:
                aviso("agent-sandbox es de la máquina, no del proyecto: se quita de agents.config.json (se instala igual)")
            a_instalar.append("agent-sandbox")
    for n in APLICACIONES:
        if n in a_instalar or n in descartadas:
            continue
        if n == "agent-sandbox":
            if agent_sandbox_admitida() and app_instalada(LANZADOR_AGENT_SANDBOX):
                a_instalar.append(n)
        elif n == "agent-cloud":
            if app_instalada(LANZADOR_AGENT_CLOUD):
                a_instalar.append(n)
        elif n == "human-markdown":
            if app_instalada(LANZADOR_HUMAN_MARKDOWN, LANZADORES_ANTIGUOS_HUMAN_MARKDOWN):
                a_instalar.append(n)
    return a_instalar, pedidas


def instalar_aplicaciones(a_instalar):
    if "human-markdown" in a_instalar:
        instalar_human_markdown()
    if "agent-sandbox" in a_instalar:
        instalar_agent_sandbox()
    if "agent-cloud" in a_instalar:
        instalar_agent_cloud()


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
        # Solo se rehace el del kit con el lanzador en su sitio antiguo (bin/): si no, se respeta
        if actual != HOOK_POST_MERGE.replace("/agent-kit-install.sh", RUTA_ANTIGUA_POST_MERGE) % KIT.as_posix():
            return
        escribir_texto(hook, texto)
        hacer_ejecutable(hook)
        info("  ~ hook post-merge del kit (el instalador ya no está en bin/)")
        return
    escribir_texto(hook, texto)
    hacer_ejecutable(hook)
    info("  (instalado el hook post-merge del kit: git pull resincroniza los globales)")


def instalar_comando_propio():
    """Primera vez: deja el propio script en el PATH (enlace en ~/.local/bin)."""
    if es_windows():
        instalar_comando_propio_windows()
        return
    ruta_script = KIT / "agent-kit-install.sh"
    en_path = shutil.which("agent-kit-install.sh")
    if en_path and norm(en_path) == norm(ruta_script):
        return
    bin_dir = home() / ".local" / "bin"
    dest = bin_dir / "agent-kit-install.sh"
    if os.path.lexists(str(dest)) and not dest.is_symlink():
        aviso("%s existe y no es un enlace: lo dejo como está" % dest)
        return
    bin_dir.mkdir(parents=True, exist_ok=True)
    forzar_enlace(ruta_script, dest)
    info("  + agent-kit-install.sh enlazado en %s" % bin_dir)
    if str(bin_dir) in os.environ.get("PATH", "").split(os.pathsep):
        return
    for rc in (home() / ".bashrc", home() / ".zshrc"):
        if not rc.is_file():
            continue
        lineas = rc.read_text(encoding="utf-8", errors="replace").splitlines()
        if MARCA_INI in lineas:
            continue
        escribir_texto(
            rc,
            '\n%s\nexport PATH="$HOME/.local/bin:$PATH"\n%s\n' % (MARCA_INI, MARCA_FIN),
            "a",
        )
        info("  + %s añadido al PATH en %s (abre una terminal nueva)" % (bin_dir, rc))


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


# ---------- just ----------

VERSION_JUST = "1.59.0"
RUST_MINIMO_JUST = (1, 89)  # lo que necesita just 1.59.0 para compilarse
URL_JUST_WINDOWS = "https://github.com/casey/just/releases/download/%s/just-%s-x86_64-pc-windows-msvc.zip" % (
    VERSION_JUST,
    VERSION_JUST,
)


def ejecutable_just():
    """El just de ~/.local/bin (donde lo deja el instalador) o, si no está, el del PATH; None si no hay."""
    propio = home() / ".local" / "bin" / ("just.exe" if es_windows() else "just")
    if propio.is_file():
        return str(propio)
    return shutil.which("just")


def just_instalado():
    """¿Hay un just que responde a --version? (cualquier versión: no se actualiza)."""
    just = ejecutable_just()
    if not just:
        return False
    codigo, _ = ejecutar([just, "--version"])
    return codigo == 0


def version_cargo(cargo):
    """(mayor, menor) de `cargo --version`, o None si no se sabe."""
    codigo, salida = ejecutar([cargo, "--version"])
    m = re.match(r"cargo (\d+)\.(\d+)", salida or "") if codigo == 0 else None
    return (int(m.group(1)), int(m.group(2))) if m else None


def con_sudo(cmd):
    """La orden como root: tal cual si ya lo es; si no, con sudo (sin terminal, sudo -n: no puede
    pedir la contraseña, así que falla si la necesita)."""
    if hasattr(os, "geteuid") and os.geteuid() == 0:
        return cmd
    return ["sudo"] + ([] if interactivo() else ["-n"]) + cmd


def instalar_cargo_con_apt():
    """Instala cargo con apt. Devuelve la ruta de cargo, o None si no se ha podido."""
    if not shutil.which("apt-get"):
        aviso("  just: no hay cargo ni apt-get para instalarlo: instala just %s a mano" % VERSION_JUST)
        return None
    info("  just: instalando cargo con apt (sudo puede pedir la contraseña)")
    for cmd in (["apt-get", "update"], ["apt-get", "install", "-y", "--no-install-recommends", "cargo"]):
        codigo, _ = ejecutar(con_sudo(cmd))
        if codigo != 0:
            aviso(
                "  just: no se pudo instalar cargo (sudo apt-get install cargo): instálalo y vuelve a lanzar esto"
            )
            return None
    cargo = shutil.which("cargo")
    if not cargo:
        aviso("  just: apt ha instalado cargo pero no está en el PATH: abre una terminal nueva y vuelve a lanzar esto")
    return cargo


def instalar_just_linux():
    """Compila just con cargo en ~/.local/bin; si no hay cargo, antes lo instala con apt."""
    cargo = shutil.which("cargo") or instalar_cargo_con_apt()
    if not cargo:
        return
    version = version_cargo(cargo)
    if version is None or version < RUST_MINIMO_JUST:
        aviso(
            "  just: just %s necesita Rust %d.%d o posterior y el cargo de esta máquina es %s: instala just a mano"
            % ((VERSION_JUST,) + RUST_MINIMO_JUST + ("%d.%d" % version if version else "de versión desconocida",))
        )
        return
    destino = home() / ".local"
    info("  just: compilando just %s con cargo (unos 2 minutos)" % VERSION_JUST)
    codigo, _ = ejecutar(
        [cargo, "install", "just", "--version", VERSION_JUST, "--locked", "--root", str(destino)]
    )
    if codigo != 0:
        aviso(
            "  just: no se pudo compilar (cargo install just --version %s --locked --root %s): vuelve a lanzar esto"
            % (VERSION_JUST, destino)
        )
        return
    info("  + just %s instalado en %s" % (VERSION_JUST, destino / "bin"))


def descargar_just_windows(destino):
    """Baja el zip de la release de just y deja just.exe en destino. Lanza una excepción si falla."""
    import zipfile

    with tempfile.TemporaryDirectory() as tmp:
        zip_path = Path(tmp) / "just.zip"
        with urllib.request.urlopen(URL_JUST_WINDOWS, timeout=120) as r, open(str(zip_path), "wb") as f:
            shutil.copyfileobj(r, f)
        with zipfile.ZipFile(str(zip_path)) as z:
            with z.open("just.exe") as origen, open(str(destino), "wb") as f:
                shutil.copyfileobj(origen, f)


def instalar_just_windows():
    """Deja en %USERPROFILE%\\.local\\bin el just.exe de la release de GitHub (solo x86-64)."""
    if platform.machine().lower() not in ("amd64", "x86_64"):
        aviso("  just: en Windows solo se instala en x86-64: instala just %s a mano" % VERSION_JUST)
        return
    bin_dir = home() / ".local" / "bin"
    bin_dir.mkdir(parents=True, exist_ok=True)
    destino = bin_dir / "just.exe"
    info("  just: bajando just %s de GitHub" % VERSION_JUST)
    try:
        descargar_just_windows(destino)
    except Exception as e:
        if destino.exists():
            destino.unlink()
        aviso("  just: no se pudo bajar %s (%s): vuelve a lanzar esto" % (URL_JUST_WINDOWS, e))
        return
    info("  + just %s instalado en %s" % (VERSION_JUST, bin_dir))


def instalar_just():
    """Siempre (no es una aplicación opcional), si el kit tiene el skill k-just, que lo usa: deja just
    instalado. Si ya hay uno que responde (el de ~/.local/bin o el del PATH), no hace nada. En Linux lo
    compila con cargo (que instala con apt si falta) y en Windows baja el binario. Si falla, avisa y sigue."""
    if not (KIT / "skills" / "global" / "k-just" / "SKILL.md").is_file() or just_instalado():
        return
    if es_windows():
        instalar_just_windows()
    elif platform.system() == "Linux":
        instalar_just_linux()
    else:
        aviso("  just: el instalador solo lo instala en Linux y Windows: instala just %s a mano" % VERSION_JUST)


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


def crear_config(proj, config_json):
    """Pregunta los valores de agents.config.json y lo crea."""
    # Por defecto: la plataforma según la URL de origin, develop, agents_wiki y agents_plans
    _, origen = git(proj, "remote", "get-url", "origin")
    repo_def = "github" if "github" in (origen or "") else "gitlab"
    while True:
        repo = preguntar_valor("agents.config.json — repositorio (github o gitlab):", repo_def)
        if repo in ("github", "gitlab"):
            break
        aviso("repositorio tiene que ser github o gitlab")
    rama = preguntar_valor(
        "agents.config.json — ramaPrincipalDesarrollo (rama donde acaba todo el trabajo y de la que salen las de los issues):",
        "develop",
    )
    wiki = preguntar_valor("agents.config.json — wiki (carpeta de la wiki del proyecto):", "agents_wiki")
    planes = preguntar_valor("agents.config.json — planes (carpeta de los planes):", "agents_plans")
    datos = {"repositorio": repo, "ramaPrincipalDesarrollo": rama, "wiki": wiki, "planes": planes}
    with open(str(config_json), "w", encoding="utf-8", newline="\n") as f:
        json.dump(datos, f, indent=4, ensure_ascii=False)
        f.write("\n")
    info("  + agents.config.json (commitéalo: es la configuración de los skills para este proyecto)")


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


def guardar_config_kit(config_json, grupos, aplicaciones):
    """Guarda las dos listas (ordenadas y sin repetidos) en la clave "logongas/agent-kit" de
    agents.config.json. Conserva el resto de claves y su orden (la clave nueva va al final) y
    lo que haya dentro de la clave. Solo escribe si algo cambia; devuelve True si escribió.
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
            aviso('El grupo "%s" de agents.config.json ya no existe en el kit: se quita' % g)
        elif g not in r:
            r.append(g)
    return r


def instalar_proyecto(proj, args, grupos_config, aplicaciones):
    """Devuelve el código de salida. grupos_config son los grupos de agents.config.json (ya
    leídos) y aplicaciones las que se guardan en él (las del config más las de --con-*)."""
    config_json = proj / "agents.config.json"
    existia = config_json.exists()

    info()
    info("Proyecto: %s" % proj)
    if args.grupos is not None:
        pedidos = [g for g in re.split(r"[,\s]+", args.grupos) if g]
        for g in pedidos:
            if g == "global" or not existe_grupo(g):
                aviso("El grupo '%s' no existe" % g)
                return 1

    # El config va antes que el menú: así un proyecto nuevo guarda sus grupos en esta ejecución.
    if not existia:
        if not args.config:
            pass
        elif not interactivo():
            aviso(
                "El proyecto no tiene agents.config.json y no hay terminal para preguntar sus valores: "
                "lánzalo en una terminal para crearlo"
            )
        else:
            crear_config(proj, config_json)

    hay_config = config_json.exists()
    if args.grupos is not None:
        elegidos = pedidos
    elif interactivo():
        # Se proponen los del config (no los enlazados); sin config, ninguno
        marcados = grupos_validos_del_config(grupos_config)
        elegidos = elegir_grupos(grupos_disponibles(), set(marcados))
    elif hay_config:
        elegidos = grupos_validos_del_config(grupos_config)
        if elegidos:
            info("Sin terminal y sin --grupos: se instalan los grupos de agents.config.json (%s)" % " ".join(elegidos))
        else:
            aviso(
                'Sin terminal y sin --grupos, y agents.config.json no tiene grupos en "%s": '
                "no se instala ningún grupo (se quitan los enlaces del kit del proyecto)" % CLAVE_CONFIG
            )
    else:
        elegidos = None
        aviso(
            "Sin terminal y sin --grupos: sin agents.config.json no se sabe qué grupos lleva el proyecto "
            "(se dejan los enlaces del proyecto como están)"
        )

    if elegidos is not None:
        for t in TIPOS:
            info("Del proyecto en %s/.claude/%s" % (proj, t))
            instalar(t, proj / ".claude" / t, elegidos)

    actualizar_exclude(proj)

    # agent-cloud va aquí y no en instalar_aplicaciones(): necesita el proyecto y su config
    if "agent-cloud" in aplicaciones:
        if es_de_gitlab(proj):
            aviso(
                "agent-cloud solo funciona con GitHub y el proyecto es de GitLab: no se instala"
                + (" y se quita de agents.config.json" if "agent-cloud" in leer_config_kit(config_json)[1] else "")
            )
            aplicaciones = [a for a in aplicaciones if a != "agent-cloud"]
            if app_instalada(LANZADOR_AGENT_CLOUD):
                instalar_agent_cloud()  # el comando de la máquina se sigue actualizando
        else:
            instalar_agent_cloud()
            instalar_agent_cloud_en_proyecto(proj)

    if hay_config:
        if elegidos is not None and guardar_config_kit(config_json, elegidos, aplicaciones):
            info('  ~ agents.config.json: grupos y aplicaciones guardados en "%s" (commitéalo)' % CLAVE_CONFIG)
        crear_carpetas(proj, config_json)
    return 0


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


def crear_parser():
    p = Parser(
        prog="agent-kit-install.sh",
        usage="agent-kit-install.sh [opciones]",
        description="Sin opciones pregunta qué grupos instalar en el proyecto de la carpeta actual.",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        allow_abbrev=False,
        add_help=False,
    )
    p.add_argument("-h", "--help", action="help", help="Esta ayuda")
    p.add_argument(
        "--grupos",
        metavar="java,angular",
        default=None,
        help="Grupos a dejar instalados en el proyecto, sin preguntar, separados por comas o espacios "
        '(--grupos "" quita todos). Disponibles: ' + " ".join(grupos_disponibles()),
    )
    p.add_argument("--no-config", dest="config", action="store_false", help="No crear agents.config.json si no existe")
    p.add_argument(
        "--solo-global",
        action="store_true",
        help="Solo actualizar ~/.claude/skills y ~/.claude/agents (y las aplicaciones que se pidan o ya estén instaladas)",
    )
    p.add_argument(
        "--con-human-markdown",
        action="store_true",
        help="Instalar human-markdown (su comando y el hook del kit). Una vez instalado se sigue actualizando solo",
    )
    p.add_argument(
        "--con-agent-sandbox",
        action="store_true",
        help="Instalar agent-sandbox (su comando agent-sandbox.sh; solo Linux x86-64). Una vez instalado se sigue "
        "actualizando solo. Es de la máquina: no se guarda en agents.config.json",
    )
    p.add_argument(
        "--con-agent-cloud",
        action="store_true",
        help="Instalar agent-cloud (su comando agent-cloud.sh y, en un proyecto de GitHub, los ficheros que le "
        "falten y la etiqueta). Una vez instalado el comando se sigue actualizando solo",
    )
    return p


def main(argv=None):
    args = crear_parser().parse_args(argv)
    REQUISITOS_LANZADOS.clear()
    if es_windows():
        # Con la salida redirigida, la consola de Windows usa una página de códigos que no tiene ⚠ ni —
        for flujo in (sys.stdout, sys.stderr):
            if hasattr(flujo, "reconfigure"):
                flujo.reconfigure(errors="replace")
    try:
        return ejecutar_instalacion(args)
    except Cancelado:
        info("Cancelado.")
        return 1
    except ConfigInvalido as e:
        aviso(str(e))
        return 1


def ejecutar_instalacion(args):
    if es_windows():
        if not comprobar_windows():
            return 1
    # ---------- 1. globales ----------
    proj = Path.cwd().resolve()
    solo_global = args.solo_global
    motivo = ""
    if not solo_global:
        if proj == home().resolve():
            solo_global, motivo = True, "Estás en $HOME"
    if motivo:
        info("%s: se van a instalar solo los skills y agentes globales (no hay de proyecto)." % motivo)

    for t in TIPOS:
        info("Globales en %s/.claude/%s" % (home(), t))
        instalar(t, home() / ".claude" / t, ["global"])

    quitar_mcp_antiguo()
    instalar_hook_post_merge()
    instalar_comando_propio()
    instalar_agent_progress()
    instalar_github()
    instalar_git_manager()
    instalar_just()
    limpiar_software_factory()

    # Sin proyecto (--solo-global, $HOME, el kit) no se lee ni se escribe ningún config: solo
    # cuentan --con-* y las aplicaciones ya instaladas.
    if solo_global:
        instalar_aplicaciones(resolver_aplicaciones(args, [])[0])
        return 0

    # ---------- 2. aplicaciones y proyecto ----------
    # En otra carpeta: pregunta antes si se instalan los skills y agentes de proyecto
    # (con --grupos o sin terminal no se pregunta). Si no, tampoco cuenta su config.
    if args.grupos is None and interactivo():
        info()
        if not preguntar_si("¿Instalar también los skills y agentes de proyecto en %s?" % proj, True):
            instalar_aplicaciones(resolver_aplicaciones(args, [])[0])
            info("Solo se han instalado los globales.")
            return 0

    # Las aplicaciones del config se conocen antes de instalarlas. Si el JSON no es válido,
    # ConfigInvalido para todo antes de tocar nada del proyecto.
    grupos_config, aplicaciones_config = leer_config_kit(proj / "agents.config.json")
    a_instalar, a_guardar = resolver_aplicaciones(args, aplicaciones_config)
    # agent-cloud, si el proyecto lo lleva, lo instala instalar_proyecto()
    instalar_aplicaciones([a for a in a_instalar if a != "agent-cloud" or a not in a_guardar])
    return instalar_proyecto(proj, args, grupos_config, a_guardar)


if __name__ == "__main__":
    sys.exit(main())
