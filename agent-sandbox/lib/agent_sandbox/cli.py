"""Subórdenes y opciones de agent-sandbox (argparse)."""

import argparse
import sys

from . import VERSION, console
from .errors import BusyError, UsageError

# Códigos de salida (tabla de estados de la especificación y «Decisiones» de las tareas).
EXIT_OK = 0
EXIT_USAGE = 2
EXIT_STOPPED = 4
EXIT_INFRA = 5
EXIT_BUSY = 6

PROG = "agent-sandbox.sh"

# Epilog of `run --help` and `exec --help`.
READONLY_NOTE = (
    "Aviso: lo que se monta de solo lectura dentro de una carpeta con escritura (el .git del proyecto, sus hooks y "
    "config con --git rw, --output o --mount dentro del proyecto) solo lo impone la VM, donde hay sudo: evita "
    "accidentes, no a quien quiera saltárselo."
)


def crear_parser():
    parser = argparse.ArgumentParser(
        prog=PROG,
        description="Lanza un prompt a Claude Code u OpenCode en una VM aislada de sbx.",
    )
    parser.add_argument("--version", action="version", version="%(prog)s " + VERSION)
    sub = parser.add_subparsers(dest="command", metavar="<command>", title="órdenes")
    sub.required = True

    run = sub.add_parser("run", help="lanza un prompt en una VM nueva", epilog=READONLY_NOTE)
    run.add_argument("--output", metavar="<dir>", help="carpeta de resultados (debe no existir o estar vacía)")
    run.add_argument("--prompt", metavar="<text>", help="el prompt")
    run.add_argument("--prompt-file", metavar="<file>", help="fichero con el prompt")
    run.add_argument(
        "--then-prompt", metavar="<text>",
        help="segundo prompt: si el primero acaba bien (completed), se lanza en la misma VM con una conversación nueva "
             "y el mismo modelo. --timeout cuenta para los dos juntos (solo claude; no va con --terminal ni "
             "--json-schema)",
    )
    run.add_argument("--agent", choices=["claude", "opencode"], default="claude", help="agente (por defecto claude)")
    run.add_argument(
        "--model", metavar="<model>",
        help="modelo, tal cual lo entiende el agente (opencode: proveedor/modelo; con --terminal conviene darlo)",
    )
    run.add_argument(
        "--timeout", metavar="<seconds>", help="límite de tiempo, en segundos (con --then-prompt, el de los dos prompts)",
    )
    run.add_argument("--project", metavar="<dir>", help="carpeta que se monta (por defecto, la raíz git actual)")
    run.add_argument("--answerer", metavar="<command>", help="orden que contesta las preguntas del agente")
    run.add_argument("--wait", metavar="<seconds>", help="segundos que se espera una respuesta")
    run.add_argument(
        "--no-ask", action="store_true",
        help="el agente no puede preguntar: toda pregunta se rechaza y decide él (no va con --answerer ni --wait)",
    )
    run.add_argument(
        "--git", choices=["ro", "rw"], default="ro",
        help="el .git del proyecto, de solo lectura (ro, por defecto) o con escritura (rw): el agente hace commits "
             "a tu nombre y también puede cambiar o borrar la historia",
    )
    run.add_argument(
        "--json-schema", metavar="<file>",
        help="fichero con el esquema JSON de la salida estructurada (solo claude); va en structured_output",
    )
    run.add_argument(
        "--no-user-config", action="store_true",
        help="no monta los skills, los agentes ni el CLAUDE.md de la persona (tampoco los enlaces de .claude/ del proyecto)",
    )
    run.add_argument(
        "--skills", action="append", metavar="<dir>",
        help="carpeta de skills que el agente ve en ~/.claude/skills; se puede repetir y exige --no-user-config. Se "
             "copian sus entradas: dos con el mismo nombre son un error",
    )
    run.add_argument(
        "--mount", action="append", metavar="<dir>",
        help="carpeta que el agente ve de solo lectura, en la misma ruta; se puede repetir",
    )
    run.add_argument(
        "--terminal", action="store_true",
        help="abre el TUI del agente (claude u opencode) en tu terminal, en la VM, con el prompt opcional (no va "
             "con --answerer, --wait, --no-ask, --json-schema ni --timeout; necesita una terminal)",
    )

    exe = sub.add_parser(
        "exec", help="ejecuta una orden (sin agente) en una VM nueva", epilog=READONLY_NOTE,
        usage="%(prog)s --output <dir> [--project <dir>] [--timeout <seconds>] [--git ro|rw] [--mount <dir>]... "
              "-- <orden> [<arg>...]",
        description="Ejecuta en una VM nueva la orden que va detrás de «--» (obligatorio), en la carpeta del proyecto "
                    "y sin los skills, los agentes ni el CLAUDE.md de la persona. Su salida va a la terminal y a "
                    "<output>/exec.log. Lo que cambie en el proyecto se queda. Sale con 0 si la "
                    "orden acaba con 0, 1 si acaba con otro código, 2 si el uso es incorrecto, 3 por --timeout, 4 si se "
                    "para, 5 si falla la infraestructura y 6 si el proyecto está ocupado.",
    )
    exe.add_argument("--output", metavar="<dir>", help="carpeta de resultados (debe no existir o estar vacía)")
    exe.add_argument("--project", metavar="<dir>", help="carpeta que se monta (por defecto, la raíz git actual)")
    exe.add_argument("--timeout", metavar="<seconds>", help="límite de tiempo, en segundos")
    exe.add_argument(
        "--git", choices=["ro", "rw"], default="ro",
        help="el .git del proyecto, de solo lectura (ro, por defecto) o con escritura (rw): la orden puede hacer "
             "commits y también cambiar o borrar la historia",
    )
    exe.add_argument(
        "--mount", action="append", metavar="<dir>",
        help="carpeta que la orden ve de solo lectura, en la misma ruta; se puede repetir",
    )

    answer = sub.add_parser("answer", help="contesta la pregunta pendiente de una ejecución")
    answer.add_argument("dir", metavar="<dir>", help="carpeta de resultados de la ejecución")

    status = sub.add_parser("status", help="enseña el estado de una ejecución")
    status.add_argument("dir", metavar="<dir>", help="carpeta de resultados de la ejecución")

    stop = sub.add_parser("stop", help="para una ejecución")
    stop.add_argument("dir", metavar="<dir>", help="carpeta de resultados de la ejecución")

    sub.add_parser("list", help="lista las ejecuciones en marcha")
    setup = sub.add_parser(
        "setup", help="deja la máquina lista: requisitos, daemon, logins, restos y plantilla",
        description="Deja la máquina lista para «run»: requisitos, daemon de sbx, logins, restos y plantilla. Sale "
                    "con 0 si todo está listo y con 1 si falta algo.",
    )
    setup.add_argument(
        "--check", action="store_true",
        help="solo comprueba, sin cambiar ni preguntar nada: sale con 0 si todo está listo y, si no, con 1 y una "
             "línea en stderr por cada cosa que falta",
    )
    return parser


def no_hecha(command):
    console.say("La orden «%s» todavía no está hecha." % command)
    return EXIT_USAGE


def _setup(args):
    from . import setup

    return setup.run_setup(args)


def _answer(args):
    from . import answering

    return answering.cmd_answer(args)


def _status(args):
    from . import reporting

    return reporting.cmd_status(args)


def _stop(args):
    from . import stopping

    return stopping.cmd_stop(args)


def _list(args):
    from . import listing

    return listing.cmd_list(args)


def _exec(args):
    from . import exec_cmd

    return exec_cmd.cmd_exec(args)


def cmd_run(args):
    """`run`: valida, se apunta en el registro, crea la carpeta de resultados y lanza la ejecución.

    Sale con el código de la tabla de estados de la especificación: 0 `completed`, 1 `failed`, 3 `timeout`,
    4 `stopped`, 5 `infra_error`, 6 `busy` (lo da `main`: ya hay otra ejecución en ese proyecto, sin tocar
    `--output`) y 7 `quota_exhausted` (2, un error de uso, también lo da `main`). Escribe siempre
    `result.json` en la carpeta de resultados salvo en 2 y 6.

    El orden: todo error de uso (código 2) antes que `busy`; `busy` antes de crear `--output`; y la entrada
    del registro se quita siempre al salir (`finally`), también con Ctrl+C, SIGTERM, SIGHUP o un error inesperado.
    """
    from . import execution, prepare, registry

    ctx = prepare.validate_run(args)
    with registry.claim(ctx) as claim:
        with registry.stop_signals_as_interrupt():  # hasta que `execute()` instale sus manejadores
            prepare.create_run(ctx)
            ex = execution.Execution(ctx, claim=claim)
        return ex.execute()


# Órdenes ya implementadas: nombre -> función(args) que devuelve el código de salida.
COMANDOS = {"run": cmd_run, "exec": _exec, "answer": _answer, "status": _status, "stop": _stop, "list": _list, "setup": _setup}


def main(argv=None):
    argv = list(sys.argv[1:] if argv is None else argv)
    orden = []
    if argv[:1] == ["exec"] and "--" in argv:
        # Split by hand: argparse treats a second «--», which belongs to the command, differently in each version.
        corte = argv.index("--")
        argv, orden = argv[:corte], argv[corte + 1:]
    args = crear_parser().parse_args(argv)
    args.orden = orden
    funcion = COMANDOS.get(args.command)
    if funcion is None:
        return no_hecha(args.command)
    try:
        return funcion(args)
    except UsageError as e:
        console.say("Error: %s" % e)
        return EXIT_USAGE
    except BusyError as e:
        console.say("Error: %s" % e)
        return EXIT_BUSY
    except KeyboardInterrupt:  # un Ctrl+C fuera de una ejecución (la de `run` ya trata el suyo)
        console.say("Interrumpido.")
        return EXIT_STOPPED
