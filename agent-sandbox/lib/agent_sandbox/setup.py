"""La orden `setup`: deja la máquina lista para `run`, en siete pasos, cada uno con su línea ✓ o ✗.

    agent-sandbox.sh setup [--check]

1. **Requisitos**: Linux x86_64, `/dev/kvm` con lectura y escritura, `docker` sin sudo, `sbx` (con su versión) y `git`.
   Si falta uno, no se sigue: el resto necesita todos.
2. **Daemon de sbx**: responde. Si sbx pide reiniciarlo (tras actualizar sbx), lo dice y da la orden
   (`sbx daemon restart`), pero no la lanza: para todos los sandboxes de la máquina. Si falta la sesión de Docker y
   hay terminal, pregunta y lanza `sbx login`. Si no responde o sigue sin sesión, no se sigue.
3. **Secreto `github`**: sbx no puede tenerlo (con él, el agente podría escribir en GitHub y `run` falla).
4. **Login de Claude**: el secreto `anthropic` de sbx. Si falta y hay terminal, lanza `sbx run claude --name
   agent-sandbox-login --rm` sobre una carpeta temporal vacía, para hacer `/login` y salir, y vuelve a comprobar.
   Si está, le pregunta «hola» a Claude en un sandbox de usar y tirar (`probe_claude`), porque un login caducado sigue
   teniendo su secreto: si Claude lo rechaza es como si faltara. Si no se puede saber (sin red, sin plantilla), avisa.
5. **OpenCode**: informa de los secretos de proveedor que tiene sbx y de cómo añadir uno. No es un fallo no tenerlos.
6. **Restos**: sandboxes `agent-sandbox-*` que no son de ninguna ejecución del registro. Con terminal pregunta y los
   borra; sin ella, los lista. No cuentan para el código de salida (no impiden usar `run`).
7. **Plantilla**: la construye si falta; con terminal y ya construida, pregunta si se reconstruye para tener las
   últimas versiones.

Sale con 0 si al final todo está listo y con 1 si falta algo (un ✗). Los avisos (`!`) no cuentan.

Con `--check` (para un programa que quiere saber si la máquina está lista) hace las mismas comprobaciones **sin cambiar
nada** y sin preguntar, también con terminal (solo crea y borra el sandbox del «hola»): no lanza los logins, no borra restos ni cierra huérfanas (solo avisa), no
construye la plantilla (si falta es un ✗) y no llama a `sbx secret set`, ni para su ayuda. Cada ✗ va a stderr, en una
sola línea con lo que hay que hacer; lo demás, a stdout. Los códigos son los mismos.

Con terminal es que la entrada y la salida estándar lo son. Todo lo que habla con la persona (`out`, `ask`,
`err`, `interactive`) y los logins (`login`, `docker_login`) se puede inyectar, para los tests.
"""

import json
import os
import platform
import secrets as _secrets
import shutil
import subprocess
import sys
import tempfile

from . import listing, registry, sbx, template, vm as vm_mod

EXIT_OK = 0
EXIT_MISSING = 1

KVM = "/dev/kvm"

# El sandbox de usar y tirar del login de Claude y la orden que lo lanza.
LOGIN_NAME = vm_mod.NAME_PREFIX + "login"
LOGIN_ARGS = ["run", "claude", "--name", LOGIN_NAME, "--rm"]
CLAUDE_SECRET = "anthropic"

# El «hola» que comprueba que el login vale: el modelo más barato y sin herramientas, MCP, ajustes ni instrucciones.
PROBE_PREFIX = LOGIN_NAME + "-check-"
PROBE_LIMIT = 45  # segundos, dentro de la VM: sin red, Claude reintenta durante minutos
PROBE_ARGV = [
    "timeout", str(PROBE_LIMIT), "claude", "-p", "hola", "--model", "haiku", "--output-format", "json",
    "--no-session-persistence", "--tools", "", "--strict-mcp-config", "--setting-sources", "",
    "--system-prompt", "Contesta solo: hola",
]
LOGIN_OK = "ok"
LOGIN_REJECTED = "rejected"
LOGIN_UNKNOWN = "unknown"

# Lo que `--check` añade a un ✗ cuyo mensaje solo dice qué ha fallado.
SBX_HINT = "Mira «sbx daemon logs» y lanza «agent-sandbox.sh setup»."

OK = "✓"
FAIL = "✗"
WARN = "!"
INFO = "·"

STEPS = 7


def check_platform(system=None, machine=None):
    """Linux x86_64. Devuelve `(ok, mensaje)`."""
    system = system or platform.system()
    machine = machine or platform.machine()
    if system == "Linux" and machine in ("x86_64", "AMD64"):
        return True, "Linux x86_64"
    return False, "agent-sandbox solo funciona en Linux x86_64 (esta máquina es %s %s)." % (system, machine)


def check_kvm(path=None):
    """`/dev/kvm` con lectura y escritura para el usuario. Devuelve `(ok, mensaje)`."""
    path = path or KVM
    if not os.path.exists(path):
        return False, (
            "No existe %s: la VM necesita virtualización por hardware (KVM). Actívala en la BIOS o carga el módulo "
            "(sudo modprobe kvm_intel o kvm_amd)." % path
        )
    if not os.access(path, os.R_OK | os.W_OK):
        return False, (
            "Este usuario no puede leer y escribir %s. Añádelo al grupo que lo posee "
            "(sudo usermod -aG kvm $USER) y abre una sesión nueva." % path
        )
    return True, "%s con lectura y escritura" % path


def check_docker():
    """`docker` instalado y usable sin sudo. Devuelve `(ok, mensaje)`."""
    try:
        proc = subprocess.run(
            ["docker", "info", "--format", "{{.ServerVersion}}"],
            stdin=subprocess.DEVNULL, capture_output=True, text=True, encoding="utf-8", errors="replace",
            timeout=60,
        )
    except FileNotFoundError:
        return False, "No se encuentra docker: instala Docker Engine."
    except (subprocess.TimeoutExpired, OSError) as e:
        return False, "docker no responde: %s" % e
    if proc.returncode != 0:
        detalle = proc.stderr.strip().splitlines()[-1] if proc.stderr.strip() else "código %d" % proc.returncode
        return False, (
            "docker no está listo (%s). Hace falta Docker Engine en marcha y usable sin sudo "
            "(sudo usermod -aG docker $USER y una sesión nueva)." % detalle
        )
    return True, "docker %s, sin sudo" % proc.stdout.strip()


def check_sbx():
    """`sbx` instalado. Devuelve `(ok, mensaje)`."""
    try:
        return True, "sbx %s" % sbx.version()
    except sbx.SbxError as e:
        if e.returncode is None and "No se encuentra sbx" in str(e):
            return False, "No se encuentra sbx: instala Docker Sandboxes (https://docs.docker.com/ai/sandboxes/)."
        return False, "sbx no está listo: %s" % e


def check_git():
    """`git` instalado (la rama y los commits de `result.json` y el `.git` de solo lectura lo necesitan). `(ok, mensaje)`."""
    try:
        proc = subprocess.run(
            ["git", "--version"], stdin=subprocess.DEVNULL, capture_output=True, text=True, encoding="utf-8",
            errors="replace", timeout=60,
        )
    except FileNotFoundError:
        return False, "No se encuentra git: instálalo (por ejemplo, sudo apt install git)."
    except (subprocess.TimeoutExpired, OSError) as e:
        return False, "git no responde: %s" % e
    if proc.returncode != 0:
        return False, "git no está listo (código %d)." % proc.returncode
    return True, proc.stdout.strip() or "git"


def check_requirements():
    """Los requisitos, en orden: `[(nombre, ok, mensaje), ...]`. Siempre los comprueba todos."""
    return [
        ("plataforma", *check_platform()),
        ("kvm", *check_kvm()),
        ("docker", *check_docker()),
        ("sbx", *check_sbx()),
        ("git", *check_git()),
    ]


def human_bytes(n):
    """`1073741824` -> `1,0 GB` (con coma decimal, como en el resto de mensajes)."""
    if n is None:
        return "?"
    valor = float(n)
    for unidad in ("B", "KB", "MB", "GB"):
        if valor < 1024 or unidad == "GB":
            return ("%d %s" % (valor, unidad)) if unidad == "B" else ("%.1f %s" % (valor, unidad)).replace(".", ",")
        valor /= 1024


def human_time(seconds):
    """`753.2` -> `12 min 33 s`."""
    total = int(round(seconds))
    minutos, segundos = divmod(total, 60)
    return "%d min %d s" % (minutos, segundos) if minutos else "%d s" % segundos


def _say(texto):
    # Con flush: la salida de `docker build` (otro proceso) va a la misma terminal, y sin él se mezclaría.
    print(texto, flush=True)


def _say_error(texto):
    print(texto, file=sys.stderr, flush=True)


def is_terminal():
    """¿Hay una persona delante? La entrada y la salida estándar son una terminal."""
    try:
        return sys.stdin.isatty() and sys.stdout.isatty()
    except (ValueError, AttributeError):  # un stream cerrado
        return False


def ask_yes_no(pregunta, default):
    """Pregunta por la terminal y devuelve `True` o `False`. Intro es `default`; sin entrada (EOF) también."""
    sufijo = " [S/n] " if default else " [s/N] "
    while True:
        try:
            respuesta = input(pregunta + sufijo).strip().lower()
        except EOFError:
            return default
        if not respuesta:
            return default
        if respuesta in ("s", "si", "sí", "y", "yes"):
            return True
        if respuesta in ("n", "no"):
            return False
        print("Contesta s o n.", flush=True)


def login_claude(cwd):
    """Lanza el login de Claude en un sandbox de usar y tirar sobre `cwd`. Devuelve el código de `sbx run`."""
    return sbx.run_interactive(LOGIN_ARGS, cwd=cwd)


def login_docker():
    """Lanza `sbx login`, que inicia la sesión de Docker en el navegador. Devuelve su código."""
    return sbx.run_interactive(["login"])


def read_probe(returncode, stdout):
    """Lo que dice del login la respuesta al «hola» (el JSON de `claude -p`): `(estado, detalle)`."""
    if returncode == 124:  # el de `timeout`
        return LOGIN_UNKNOWN, "Claude no ha contestado en %d s" % PROBE_LIMIT
    try:
        datos = json.loads(stdout)
    except ValueError:
        datos = None
    if not isinstance(datos, dict):
        return LOGIN_UNKNOWN, "no se entiende la respuesta de Claude (código %s)" % returncode
    if returncode == 0 and datos.get("is_error") is False:
        return LOGIN_OK, ""
    detalle = str(datos.get("result") or "código %s" % returncode).strip()
    # Sin credenciales no llega a haber petición (ni código HTTP): «Not logged in · Please run /login».
    if datos.get("api_error_status") in (401, 403) or "/login" in detalle:
        return LOGIN_REJECTED, detalle
    return LOGIN_UNKNOWN, detalle


def probe_claude(warn):
    """Pregunta «hola» a Claude en un sandbox de usar y tirar, que borra siempre. Devuelve `(estado, detalle)`:
    `LOGIN_OK`, `LOGIN_REJECTED` (caducado o no válido) o `LOGIN_UNKNOWN` (no se ha podido saber)."""
    nombre = PROBE_PREFIX + _secrets.token_hex(3)
    carpeta = None
    creado = False
    try:
        if not template.exists():
            return LOGIN_UNKNOWN, "falta la plantilla %s" % template.IMAGE
        carpeta = tempfile.mkdtemp(prefix="agent-sandbox-login-")
        creado = True  # antes de crearlo: si falla a mitad, también hay que borrarlo
        sbx.create(nombre, "claude", [carpeta], template=template.REF)
        # Con la entrada vacía: sin ella, Claude espera 3 s por si le llega algo.
        proc = sbx.exec_capture(nombre, PROBE_ARGV, workdir=carpeta, stdin="", timeout=PROBE_LIMIT + 30)
        return read_probe(proc.returncode, proc.stdout)
    except (sbx.SbxError, OSError) as e:
        return LOGIN_UNKNOWN, str(e)
    finally:
        if creado:
            try:
                sbx.rm(nombre)
            except sbx.SbxError as e:
                warn("No se ha podido borrar el sandbox %s: %s. Se borrará como resto." % (nombre, e))
        if carpeta is not None:
            shutil.rmtree(carpeta, ignore_errors=True)


class Setup:
    """Los siete pasos. Cada uno escribe sus líneas con `ok`, `fail`, `warn` e `info`; `missing` cuenta los ✗.

    Con `check` no cambia nada ni pregunta (`interactive` no vale) y los ✗ van a `err`, cada uno en una línea.
    """

    def __init__(self, out, ask, interactive, login, *, docker_login=login_docker, check=False, err=_say_error):
        self.out = out
        self.err = err
        self.check = check
        self.ask = ask
        self.interactive = interactive and not check
        self.login = login
        self.docker_login = docker_login
        self.missing = 0
        self._secrets_error = None  # por qué no se pudieron leer los secretos

    # --- salida ---

    def step(self, n, titulo):
        self.out("")
        self.out("%d/%d %s" % (n, STEPS, titulo))

    def _line(self, marca, texto):
        lineas = texto.split("\n")
        self.out("  %s %s" % (marca, lineas[0]))
        for linea in lineas[1:]:
            self.out("    %s" % linea if linea else "")

    def ok(self, texto):
        self._line(OK, texto)

    def fail(self, texto, hacer=None):
        """Un ✗. `hacer` solo se añade con `check`, donde cada línea tiene que decir qué hacer."""
        self.missing += 1
        if not self.check:
            self._line(FAIL, texto)
            return
        if hacer:
            texto = "%s %s" % (texto.rstrip().rstrip(".") + ".", hacer)
        self.err("%s %s" % (FAIL, " ".join(texto.split())))

    def warn(self, texto):
        self._line(WARN, texto)

    def info(self, texto):
        self._line(INFO, texto)

    # --- 1. requisitos ---

    def requirements(self):
        """Devuelve si están todos."""
        self.step(1, "Requisitos")
        todos = True
        for _, ok, mensaje in check_requirements():
            if ok:
                self.ok(mensaje)
            else:
                self.fail(mensaje)
                todos = False
        return todos

    # --- 2. daemon ---

    def daemon(self):
        """Devuelve si sbx responde."""
        self.step(2, "Daemon de sbx")
        estado, detalle = sbx.daemon_state()
        if estado == "login":
            if not self._docker_session():
                return False
            estado, detalle = sbx.daemon_state()
        if estado == "login":
            self.fail("sbx sigue sin la sesión de Docker. Vuelve a lanzar «agent-sandbox.sh setup» y entra con tu cuenta.")
            return False
        if estado == "ok":
            self.ok("El daemon de sbx responde.")
            return True
        if estado == "restart":
            self.fail(
                "sbx pide reiniciar su daemon (se ha actualizado sbx).\n"
                "No lo hago yo: el reinicio para todos los sandboxes en marcha de la máquina, también los de otros\n"
                "proyectos. Cuando no haya nada importante en marcha, lanza:\n"
                "  sbx daemon restart\n"
                "y vuelve a lanzar «agent-sandbox.sh setup»."
            )
            return False
        self.fail(
            "El daemon de sbx no responde: %s\n"
            "Mira «sbx daemon status» y «sbx daemon logs»; para arrancarlo: sbx daemon start." % detalle
        )
        return False

    def _docker_session(self):
        """Falta la sesión de Docker: con terminal, ofrece hacer `sbx login`. Devuelve si se ha lanzado."""
        falta = "Falta iniciar la sesión de Docker en sbx."
        if not self.interactive:
            self.fail(falta + "\nLanza «agent-sandbox.sh setup» en una terminal para hacerlo, o «sbx login».")
            return False
        self.info(falta)
        self.out("    sbx te dará una dirección y un código: ábrela en el navegador y entra con tu cuenta de Docker.")
        if not self.ask("¿Iniciar la sesión de Docker ahora?", True):
            self.fail("Sin la sesión de Docker no se puede usar sbx. Vuelve a lanzar «agent-sandbox.sh setup».")
            return False
        try:
            codigo = self.docker_login()
        except sbx.SbxError as e:
            self.fail("No se ha podido lanzar «sbx login»: %s" % e)
            return False
        if codigo != 0:
            self.warn("sbx ha acabado con el código %d." % codigo)
        return True

    # --- 3, 4 y 5. secretos ---

    def secrets(self):
        """Lee los secretos de sbx una vez. Devuelve la lista de nombres, o `None` si no se pudieron leer."""
        try:
            return sbx.secrets()
        except sbx.SbxError as e:
            self._secrets_error = e
            return None

    def github_secret(self, nombres):
        self.step(3, "Secreto «%s» de sbx" % vm_mod.FORBIDDEN_SECRET)
        if nombres is None:
            self.fail("No se han podido leer los secretos de sbx: %s" % self._secrets_error, SBX_HINT)
        elif vm_mod.FORBIDDEN_SECRET in nombres:
            self.fail(
                "sbx tiene un secreto global «%s»: su proxy pondría esas credenciales en las peticiones del agente, "
                "que podría escribir en GitHub.\n"
                "Con él, «run» no funcionará. Quítalo con: %s" % (vm_mod.FORBIDDEN_SECRET, vm_mod.REMOVE_SECRET_COMMAND)
            )
        else:
            self.ok("sbx no tiene el secreto «%s»: el agente puede bajar de GitHub pero no subir." % vm_mod.FORBIDDEN_SECRET)

    def probe(self):
        self.info("Pregunto «hola» a Claude en un sandbox de usar y tirar para ver si su login vale (unos segundos).")
        return probe_claude(self.warn)

    def claude_login(self, nombres):
        """Devuelve los secretos al acabar (releídos si se ha hecho el login)."""
        self.step(4, "Login de Claude")
        if nombres is None:
            self.info("No se puede comprobar: no se leen los secretos de sbx.")
            return nombres
        if CLAUDE_SECRET in nombres:
            estado, detalle = self.probe()
            if estado == LOGIN_OK:
                self.ok("Claude ya tiene su login y funciona (secreto «%s» de sbx)." % CLAUDE_SECRET)
                return nombres
            if estado == LOGIN_UNKNOWN:
                self.warn("Claude ya tiene su login (secreto «%s» de sbx), pero no se ha podido comprobar si ha "
                          "caducado: %s." % (CLAUDE_SECRET, detalle.rstrip(".")))
                return nombres
            faltan = "El login de Claude ha caducado o no vale: %s." % detalle.rstrip(".")
        else:
            faltan = "Falta el login de Claude (el secreto «%s» de sbx)." % CLAUDE_SECRET
        if not self.interactive:
            self.fail(
                faltan + "\nLanza «agent-sandbox.sh setup» en una terminal para hacerlo, o guarda una clave de API con: "
                "sbx secret set %s" % CLAUDE_SECRET
            )
            return nombres
        self.info(faltan)
        self.out(
            "    Se abrirá Claude en un sandbox de usar y tirar (%s) sobre una carpeta vacía: escribe /login,\n"
            "    entra con tu cuenta en el navegador y, cuando termine, sal de Claude (/exit). sbx guarda el login\n"
            "    y el sandbox se borra solo." % LOGIN_NAME
        )
        if not self.ask("¿Abrir Claude ahora para hacer el login?", True):
            self.fail("Sin el login de Claude no se puede usar «--agent claude». Vuelve a lanzar «agent-sandbox.sh setup».")
            return nombres
        carpeta = tempfile.mkdtemp(prefix="agent-sandbox-login-")
        try:
            try:
                codigo = self.login(carpeta)
            except sbx.SbxError as e:
                codigo = None
                self.warn("No se ha podido lanzar el login: %s" % e)
        finally:
            shutil.rmtree(carpeta, ignore_errors=True)
            try:
                sbx.rm(LOGIN_NAME)  # por si Claude se cerró sin borrarlo (el --rm solo vale si sbx acaba bien)
            except sbx.SbxError as e:
                self.warn("No se ha podido borrar el sandbox %s: %s. Se borrará como resto." % (LOGIN_NAME, e))
        if codigo not in (None, 0):
            self.warn("sbx ha acabado con el código %d." % codigo)
        nombres = self.secrets()
        if nombres is None:
            self.fail("No se han podido releer los secretos de sbx: %s" % self._secrets_error)
        elif CLAUDE_SECRET in nombres:
            estado, detalle = self.probe()
            if estado == LOGIN_REJECTED:
                self.fail("Claude sigue rechazando el login: %s. Vuelve a lanzar «agent-sandbox.sh setup» y haz /login "
                          "dentro de Claude." % detalle.rstrip("."))
            elif estado == LOGIN_UNKNOWN:
                self.warn("sbx tiene el secreto «%s», pero no se ha podido comprobar que el login funciona: %s."
                          % (CLAUDE_SECRET, detalle.rstrip(".")))
            else:
                self.ok("Login hecho: sbx ya tiene el secreto «%s» y funciona." % CLAUDE_SECRET)
        else:
            self.fail(
                "Sigue sin estar el secreto «%s». Vuelve a lanzar «agent-sandbox.sh setup» y haz /login dentro de "
                "Claude, o guarda una clave de API con: sbx secret set %s" % (CLAUDE_SECRET, CLAUDE_SECRET)
            )
        return nombres

    def opencode(self, nombres):
        self.step(5, "OpenCode")
        self.ok("Los modelos gratis de OpenCode (opencode/*) no necesitan nada.")
        if nombres is None:
            self.info("No se pueden listar los proveedores: no se leen los secretos de sbx.")
            return
        proveedores = [n for n in nombres if n != vm_mod.FORBIDDEN_SECRET]
        if proveedores:
            self.info("Proveedores con secreto en sbx: %s." % ", ".join(proveedores))
        else:
            self.info("sbx no tiene ningún secreto de proveedor.")
        if self.check:  # la lista de servicios sale de `sbx secret set --help`: aquí no se llama a «secret set»
            self.info("Para usar otro proveedor hace falta su secreto en sbx: sbx secret set <proveedor>")
            return
        servicios = [x for x in sbx.secret_services() if x != vm_mod.FORBIDDEN_SECRET]
        self.info(
            "Para usar otro proveedor (--agent opencode --model <proveedor>/<modelo>) hace falta su secreto en sbx:\n"
            "  sbx secret set <proveedor>\n"
            "Proveedores que admite sbx: %s.\n"
            "Las claves solo viven en sbx (nunca entran en la VM): un proveedor que sbx no tiene no se puede usar."
            % ", ".join(servicios)
        )

    # --- 6. restos ---

    def _leftovers(self):
        """`(restos, a_reintentar)` tras limpiar las huérfanas del registro. Lanza `SbxError` si `sbx ls` falla.

        Con `check` no limpia nada: `a_reintentar` son todas las huérfanas, que siguen en el registro.
        Un `agent-sandbox-login` o un `agent-sandbox-login-check-*` en marcha es de otro `setup`: no es un resto.
        """
        if self.check:
            vivas = [e for e in registry.load_entries(purge=False) if not registry.is_orphan(e)]
        else:
            vivas = registry.live_entries()
        restos, a_reintentar = listing.find_leftovers({e.output for e in vivas}, purge=not self.check)
        de_login = {n for n in restos if n == LOGIN_NAME or n.startswith(PROBE_PREFIX)}
        if de_login:
            en_marcha = {s.get("name") for s in sbx.ls() if s.get("status") == "running"}
            restos = [n for n in restos if n not in de_login & en_marcha]
        return restos, a_reintentar

    def leftovers(self):
        self.step(6, "Restos de sandboxes")
        try:
            restos, a_reintentar = self._leftovers()
        except sbx.SbxError as e:
            self.fail("No se han podido comprobar los restos: %s" % e, SBX_HINT)
            return
        if a_reintentar and self.check:
            uno = len(a_reintentar) == 1
            self.warn("%s en el registro: «agent-sandbox.sh setup» %s cierra y borra %s."
                      % ("Hay 1 ejecución huérfana" if uno else "Hay %d ejecuciones huérfanas" % len(a_reintentar),
                         "la" if uno else "las", "su VM" if uno else "sus VM"))
        elif a_reintentar:
            self.warn("\n".join(listing.render_retry(a_reintentar)).replace("Aviso: ", ""))
        if not restos:
            self.ok("No hay sandboxes de agent-sandbox sin ejecución.")
            return
        uno = len(restos) == 1
        self.warn(
            "%s de agent-sandbox que no %s de ninguna ejecución en marcha (restos de una ejecución que murió o de "
            "una limpieza que falló):\n%s"
            % ("Hay 1 sandbox" if uno else "Hay %d sandboxes" % len(restos), "es" if uno else "son", "\n".join(restos))
        )
        if self.check:
            self.info("Para borrarlos, lanza «agent-sandbox.sh setup» en una terminal o «sbx rm --force <nombre>».")
            return
        if not self.interactive:
            self.info("Sin terminal no los borro. Para borrarlos, lanza «agent-sandbox.sh setup» en una terminal "
                      "o «sbx rm --force <nombre>».")
            return
        if not self.ask("¿Borrarlos?", True):
            self.info("Se quedan donde están.")
            return
        try:
            # Se vuelve a mirar: ha pasado el tiempo de la pregunta y una ejecución pudo acabar o empezar.
            ahora, _ = self._leftovers()
        except sbx.SbxError as e:
            self.fail("No se han podido volver a comprobar los restos: %s" % e)
            return
        pendientes = [n for n in restos if n in ahora]
        if not pendientes:
            self.ok("Ya no queda ninguno.")
        for nombre in pendientes:
            try:
                vm_mod.Vm.adopt(nombre).destroy()
            except sbx.SbxError as e:
                self.fail("No se ha podido borrar %s: %s" % (nombre, e))
            else:
                self.ok("Borrado %s." % nombre)

    # --- 7. plantilla ---

    def template_step(self):
        self.step(7, "Plantilla %s" % template.IMAGE)
        try:
            actual = template.find()
        except sbx.SbxError as e:
            self.fail("No se ha podido mirar las plantillas de sbx: %s" % e, SBX_HINT)
            return
        if actual is None and self.check:
            self.fail("Falta la plantilla %s en sbx: lanza «agent-sandbox.sh setup» para construirla." % template.IMAGE)
            return
        if actual is not None:
            detalle = "pesa %s en sbx%s" % (
                human_bytes(actual.get("size")),
                ", creada el %s" % str(actual["created_at"])[:10] if actual.get("created_at") else "",
            )
            if self.check:
                self.ok("Ya está en sbx (%s)." % detalle)
                return
            if not self.interactive:
                self.ok("Ya está en sbx (%s). Para tener las últimas versiones, lanza «agent-sandbox.sh setup» en una "
                        "terminal y reconstrúyela." % detalle)
                return
            self.ok("Ya está en sbx (%s)." % detalle)
            if not self.ask("¿Reconstruirla para tener las últimas versiones? Tarda unos 5 minutos y baja unos 5 GB.", False):
                return
        try:
            medidas = template.build(log=self.out)
        except (template.TemplateError, sbx.SbxError) as e:
            self.fail("No se ha podido construir la plantilla: %s" % e)
            return
        self.ok(
            "Plantilla %s lista en sbx: pesa %s en sbx (%s en docker) y se ha construido en %s "
            "(construir %s, guardar %s, cargar %s)."
            % (
                template.REF,
                human_bytes(medidas["template_bytes"]),
                human_bytes(medidas["image_bytes"]),
                human_time(medidas["seconds"]),
                human_time(medidas["build_seconds"]),
                human_time(medidas["save_seconds"]),
                human_time(medidas["load_seconds"]),
            )
        )

    # --- todo ---

    def run(self):
        if not self.requirements():
            self.out("")
            self.out("Faltan requisitos: arréglalos y vuelve a lanzar «agent-sandbox.sh setup». No sigo con lo demás.")
            return EXIT_MISSING
        if not self.daemon():
            self.out("")
            self.out("Sin sbx no sigo con lo demás.")
            return EXIT_MISSING
        nombres = self.secrets()
        self.github_secret(nombres)
        nombres = self.claude_login(nombres)
        self.opencode(nombres)
        self.leftovers()
        self.template_step()
        self.out("")
        if self.missing:
            self.out("%s: arréglalo y vuelve a lanzar «agent-sandbox.sh setup»."
                     % ("Falta 1 cosa" if self.missing == 1 else "Faltan %d cosas" % self.missing))
            return EXIT_MISSING
        self.out("Todo listo: ya puedes aplicar planes en el sandbox con «/do-plan-aplicar».")
        return EXIT_OK


def run_setup(args=None, *, out=_say, ask=None, interactive=None, login=None, docker_login=None, err=_say_error):
    """Lo que hace `agent-sandbox.sh setup` (con `args.check`, `setup --check`). Devuelve el código de salida.

    `out(texto)` escribe una línea y `err(texto)` otra por stderr (los ✗ de `--check`);
    `ask(pregunta, default)` devuelve `True` o `False`; `interactive` dice si hay
    terminal (por defecto, si la entrada y la salida estándar lo son); `login(carpeta)` lanza el login de Claude
    sobre esa carpeta y devuelve el código de `sbx run`; `docker_login()` lanza `sbx login` y devuelve su código.
    """
    interactive = is_terminal() if interactive is None else interactive
    check = bool(getattr(args, "check", False))
    return Setup(out, ask or ask_yes_no, interactive, login or login_claude,
                 docker_login=docker_login or login_docker, check=check, err=err).run()
