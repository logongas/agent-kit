"""Pregunta a herdr en qué estado está el agente de un panel."""

import json
import os
import shutil
import subprocess


def consultar(panel):
    """Devuelve {"panel", "titulo", "estado"}.

    El título es el nombre que se le haya puesto al panel o, si no, el de su
    terminal; si no hay ninguno, el id. El estado es None si no se puede saber.
    """
    herdr = shutil.which("herdr") or os.environ.get("HERDR_BIN_PATH") or "herdr"
    try:
        # stdin cerrado: para que herdr no se quede con las pulsaciones de la q
        salida = subprocess.run([herdr, "agent", "get", panel], capture_output=True,
                                text=True, timeout=5, stdin=subprocess.DEVNULL).stdout
        agente = json.loads(salida)["result"]["agent"]
        estado = agente["agent_status"]
        titulo = agente.get("label") or agente.get("terminal_title_stripped") or panel
    except (OSError, subprocess.TimeoutExpired, ValueError, KeyError, TypeError):
        estado, titulo = None, panel
    return {"panel": panel, "titulo": titulo, "estado": estado}
