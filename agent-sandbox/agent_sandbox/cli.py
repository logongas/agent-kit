"""Subórdenes y opciones de agent-sandbox (argparse)."""

import argparse
import sys

from . import VERSION
from .errors import BusyError, UsageError

# Códigos de salida (tabla de estados de la especificación y «Decisiones» de las tareas).
EXIT_OK = 0
EXIT_USAGE = 2
EXIT_STOPPED = 4
EXIT_INFRA = 5
EXIT_BUSY = 6

PROG = "agent-sandbox.sh"


def crear_parser():
    parser = argparse.ArgumentParser(
        prog=PROG,
        description="Lanza un prompt a Claude Code u OpenCode en una VM aislada de sbx.",
    )
    parser.add_argument("--version", action="version", version="%(prog)s " + VERSION)
    sub = parser.add_subparsers(dest="command", metavar="<command>", title="órdenes")
    sub.required = True

    run = sub.add_parser("run", help="lanza un prompt en una VM nueva")
    run.add_argument("--output", metavar="<dir>", help="carpeta de resultados (debe no existir o estar vacía)")
    run.add_argument("--prompt", metavar="<text>", help="el prompt")
    run.add_argument("--prompt-file", metavar="<file>", help="fichero con el prompt")
    run.add_argument("--agent", choices=["claude", "opencode"], default="claude", help="agente (por defecto claude)")
    run.add_argument("--model", metavar="<model>", help="modelo, tal cual lo entiende el agente")
    run.add_argument("--timeout", metavar="<seconds>", help="límite de tiempo, en segundos")
    run.add_argument("--project", metavar="<dir>", help="carpeta que se monta (por defecto, la raíz git actual)")
    run.add_argument("--answerer", metavar="<command>", help="orden que contesta las preguntas del agente")
    run.add_argument("--wait", metavar="<seconds>", help="segundos que se espera una respuesta")

    answer = sub.add_parser("answer", help="contesta la pregunta pendiente de una ejecución")
    answer.add_argument("dir", metavar="<dir>", help="carpeta de resultados de la ejecución")

    status = sub.add_parser("status", help="enseña el estado de una ejecución")
    status.add_argument("dir", metavar="<dir>", help="carpeta de resultados de la ejecución")

    stop = sub.add_parser("stop", help="para una ejecución")
    stop.add_argument("dir", metavar="<dir>", help="carpeta de resultados de la ejecución")

    sub.add_parser("list", help="lista las ejecuciones en marcha")
    sub.add_parser("setup", help="deja la máquina lista: requisitos, daemon, logins, restos y plantilla")
    return parser


def no_hecha(command):
    print("La orden «%s» todavía no está hecha." % command, file=sys.stderr)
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


def cmd_run(args):
    """`run`: valida, se apunta en el registro, crea la carpeta de resultados y lanza la ejecución.

    Sale con el código de la tabla de estados de la especificación: 0 `completed`, 1 `failed`, 3 `timeout`,
    4 `stopped`, 5 `infra_error`, 6 `busy` (lo da `main`: ya hay otra ejecución en ese proyecto, sin tocar
    `--output`) y 7 `quota_exhausted` (2, un error de uso, también lo da `main`). Escribe siempre
    `result.json` en la carpeta de resultados salvo en 2 y 6.

    El orden: todo error de uso (código 2) antes que `busy`; `busy` antes de crear `--output`; y la entrada
    del registro se quita siempre al salir (`finally`), también con Ctrl+C, SIGTERM o un error inesperado.
    """
    from . import execution, prepare, registry

    ctx = prepare.validate_run(args)
    with registry.claim(ctx) as claim:
        with registry.sigterm_as_interrupt():  # hasta que `execute()` instale sus manejadores
            prepare.create_run(ctx)
            ex = execution.Execution(ctx, claim=claim)
        return ex.execute()


# Órdenes ya implementadas: nombre -> función(args) que devuelve el código de salida.
COMANDOS = {"run": cmd_run, "answer": _answer, "status": _status, "stop": _stop, "list": _list, "setup": _setup}


def main(argv=None):
    args = crear_parser().parse_args(argv)
    funcion = COMANDOS.get(args.command)
    if funcion is None:
        return no_hecha(args.command)
    try:
        return funcion(args)
    except UsageError as e:
        print("Error: %s" % e, file=sys.stderr)
        return EXIT_USAGE
    except BusyError as e:
        print("Error: %s" % e, file=sys.stderr)
        return EXIT_BUSY
    except KeyboardInterrupt:  # un Ctrl+C fuera de una ejecución (la de `run` ya trata el suyo)
        print("Interrumpido.", file=sys.stderr)
        return EXIT_STOPPED
