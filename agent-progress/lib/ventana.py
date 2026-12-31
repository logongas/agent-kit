"""Abre una orden en una ventana de terminal nueva: agent-progress (`abrir`) o la
que se le dé (`abrir_orden`, que usa también do-plan-aplicar/sandbox.py).

Solo biblioteca estándar (no importa Rich: tiene que poder dar el error de que
falta). Las decisiones y las órdenes son funciones pequeñas que no tocan el
sistema (reciben el entorno, `which`, etc.), para poder probarlas sin abrir
ventanas; solo `abrir` y `esperar_arranque` lanzan procesos y esperan.

La app avisa de que ha arrancado creando un fichero (opción oculta
`--arranque RUTA` de progreso.py y de sandbox.py) y lo borra al terminar: ha arrancado si
existe y sigue existiendo un momento después.
"""

import importlib.util
import os
import shlex
import subprocess
import sys
import tempfile
import time

TITULO = "agent-progress"
TERMINAL_LINUX = "x-terminal-emulator"
WINDOWS_TERMINAL = "wt.exe"
VARIABLES_HERDR = ("HERDR_SOCKET_PATH", "HERDR_BIN_PATH")

INTENTOS = 10        # se mira el fichero de arranque hasta 10 veces...
ESPERA = 0.5         # ...cada 0,5 s
MARGEN = 1.0         # y, una vez visto, se espera 1 s más a ver si sigue vivo

VENTANA = "ventana"
TERMINAL = "terminal"
ERROR = "error"


def es_windows(sistema=None):
    return (sistema or os.name) == "nt"


# --- Rich -----------------------------------------------------------------

def hay_rich():
    """Rich se puede importar con este python."""
    try:
        return importlib.util.find_spec("rich") is not None
    except (ImportError, ValueError):
        return False


def mensaje_falta_rich(sistema=None):
    instalador = "agent-kit-install" if es_windows(sistema) else "agent-kit-install.sh"
    return f"falta Rich: lanza {instalador}"


# --- Decidir ----------------------------------------------------------------

def hay_entorno_grafico(env):
    return bool(env.get("DISPLAY") or env.get("WAYLAND_DISPLAY"))


def puede_abrir_ventana(sistema, env, which):
    """En Windows siempre (wt.exe o consola nueva); en Linux, con entorno
    gráfico y x-terminal-emulator."""
    if es_windows(sistema):
        return True
    return hay_entorno_grafico(env) and bool(which(TERMINAL_LINUX))


def decidir(sistema, env, which, hay_terminal, en_esta_terminal=False):
    """VENTANA, TERMINAL (esta misma) o ERROR (no hay ni ventana ni terminal)."""
    if not en_esta_terminal and puede_abrir_ventana(sistema, env, which):
        return VENTANA
    return TERMINAL if hay_terminal else ERROR


def panel_de(opcion, env, sin_herdr=False):
    """El panel pedido con --panel; si no, el de herdr (HERDR_PANE_ID). Con
    --sin-herdr, ninguno."""
    if sin_herdr:
        return None
    return opcion or env.get("HERDR_PANE_ID") or None


# --- Órdenes ----------------------------------------------------------------

def variables_herdr(env, panel):
    """Las variables de herdr que hay que pasar en la orden (algunas terminales
    no heredan el entorno), como `CLAVE=VALOR`. Sin panel no hacen falta."""
    if not panel:
        return []
    return [f"{clave}={env[clave]}" for clave in VARIABLES_HERDR if env.get(clave)]


def orden_app(python, progreso, fichero, refresco=None, panel=None,
              variables=(), arranque=None, sin_herdr=False):
    """La orden que ejecuta la app en la terminal en la que esté.

    `sin_herdr` va en la orden porque la ventana puede heredar HERDR_PANE_ID.

    Con `arranque` (lo usa la ventana) la app crea ese fichero al empezar y, si
    falla, espera a un Intro antes de cerrar.
    """
    orden = [python, "-B", str(progreso), "--en-esta-terminal"]
    if refresco is not None:
        orden += ["--refresco", f"{refresco:g}"]
    if panel:
        orden += ["--panel", panel]
    if sin_herdr:
        orden.append("--sin-herdr")
    for variable in variables:
        orden += ["--variable", variable]
    if arranque:
        orden += ["--arranque", str(arranque)]
    return orden + [str(fichero)]


def orden_linux(app, titulo=TITULO):
    return [TERMINAL_LINUX, "-T", titulo, "-e"] + list(app)


def escapar_wt(argumento):
    """wt.exe separa sus órdenes con `;`: dentro de un argumento hay que escaparlo."""
    return argumento.replace(";", "\\;")


def orden_windows_terminal(app, wt=WINDOWS_TERMINAL, titulo=TITULO):
    """`-w new`, para que sea una ventana nueva de verdad cuando Windows
    Terminal es la terminal por defecto."""
    return [wt, "-w", "new", "new-tab", "--title", escapar_wt(titulo)] + [escapar_wt(a) for a in app]


def orden_a_mano(app, sistema=None):
    """La orden para lanzar la app a mano en una terminal, para los errores."""
    if es_windows(sistema):
        return subprocess.list2cmdline(list(app))
    return " ".join(shlex.quote(a) for a in app)


def opciones_popen(sistema, con_wt):
    """Argumentos de subprocess.Popen para que la ventana sea independiente."""
    sin_entrada = {"stdin": subprocess.DEVNULL, "stdout": subprocess.DEVNULL,
                   "stderr": subprocess.DEVNULL}
    if es_windows(sistema):
        if con_wt:
            banderas = getattr(subprocess, "CREATE_NEW_PROCESS_GROUP", 0)
        else:
            banderas = getattr(subprocess, "CREATE_NEW_CONSOLE", 0)
        return dict(sin_entrada, creationflags=banderas)
    # Sesión nueva: como `setsid -f`, la ventana no depende de esta terminal
    return dict(sin_entrada, start_new_session=True)


def orden_de_ventana(app, sistema, env, which, titulo=TITULO):
    """(orden, con_wt) para abrir la ventana con la orden de la app."""
    if es_windows(sistema):
        wt = which(WINDOWS_TERMINAL)
        if wt:
            return orden_windows_terminal(app, wt, titulo), True
        return list(app), False
    return orden_linux(app, titulo), False


# --- Abrir ------------------------------------------------------------------

def fichero_de_arranque():
    """Una ruta nueva (que no existe) donde la app avisará de que ha arrancado."""
    descriptor, ruta = tempfile.mkstemp(prefix="agent-progress-", suffix=".arranque")
    os.close(descriptor)
    os.remove(ruta)
    return ruta


def esperar_arranque(arranque, existe=os.path.exists, dormir=time.sleep,
                     intentos=INTENTOS, espera=ESPERA, margen=MARGEN):
    """Dice si la app ha arrancado: aparece el fichero y sigue ahí tras el margen."""
    for _ in range(intentos):
        dormir(espera)
        if existe(arranque):
            dormir(margen)
            return existe(arranque)
    return False


def abrir_orden(orden_con, titulo, env=None, which=None, lanzar=None, esperar=None,
                sistema=None):
    """Abre una ventana con una orden y espera a que arranque en ella.

    `orden_con(arranque)` da la orden que corre en la ventana, que tiene que crear
    el fichero `arranque` al empezar; con None, la orden para lanzarla a mano.
    Devuelve (True, "") o (False, mensaje de error con la orden a mano).
    `which`, `lanzar` (subprocess.Popen) y `esperar` se pueden sustituir.
    """
    import shutil
    env = os.environ if env is None else env
    which = which or shutil.which
    lanzar = lanzar or subprocess.Popen
    esperar = esperar or esperar_arranque
    sistema = sistema or os.name

    a_mano = orden_a_mano(orden_con(None), sistema)
    arranque = fichero_de_arranque()
    orden, con_wt = orden_de_ventana(orden_con(arranque), sistema, env, which, titulo)
    try:
        try:
            lanzar(orden, **opciones_popen(sistema, con_wt))
        except OSError as error:
            return False, (f"no he podido abrir la ventana ({error}). "
                           f"Lánzalo a mano en una terminal: {a_mano}")
        if not esperar(arranque):
            return False, (f"{titulo} no ha arrancado en la ventana nueva. "
                           f"Lánzalo a mano en una terminal: {a_mano}")
        return True, ""
    finally:
        try:
            os.remove(arranque)
        except OSError:
            pass


def abrir(python, progreso, fichero, refresco=None, panel=None, env=None, sin_herdr=False,
          **sustitutos):
    """Abre agent-progress en una ventana nueva, como dice `abrir_orden`."""
    variables = variables_herdr(os.environ if env is None else env, panel)
    return abrir_orden(
        lambda arranque: orden_app(python, progreso, fichero, refresco, panel, variables, arranque,
                                   sin_herdr),
        TITULO, env=env, **sustitutos)


def mensaje_sin_terminal(python, progreso, fichero, refresco=None, panel=None, sistema=None,
                         sin_herdr=False):
    """Error cuando no hay ventana ni terminal (por ejemplo, lo lanza Claude con Bash)."""
    a_mano = orden_a_mano(orden_app(python, progreso, fichero, refresco, panel,
                                    sin_herdr=sin_herdr), sistema)
    return ("no puedo abrir una ventana ni hay una terminal en la que mostrarlo. "
            f"Lánzalo a mano en una terminal: {a_mano}")


def esperar_intro(entrada=None, salida=None):
    """Para que la ventana no se cierre sin dejar ver el error."""
    salida = salida or sys.stderr
    print("\nPulsa Intro para cerrar.", file=salida, flush=True)
    try:
        (entrada or input)()
    except (EOFError, KeyboardInterrupt):
        pass
