"""Pregunta a herdr en qué estado está el agente de un panel."""

import json
import os
import shutil
import subprocess


def consultar(panel):
    """Devuelve {"panel", "estado"}. El estado es None si no se puede saber."""
    herdr = shutil.which("herdr") or os.environ.get("HERDR_BIN_PATH") or "herdr"
    try:
        # stdin cerrado: para que herdr no se quede con las pulsaciones de la q
        salida = subprocess.run([herdr, "agent", "get", panel], capture_output=True,
                                text=True, timeout=5, stdin=subprocess.DEVNULL).stdout
        estado = json.loads(salida)["result"]["agent"]["agent_status"]
    except (OSError, subprocess.TimeoutExpired, ValueError, KeyError, TypeError):
        estado = None
    return {"panel": panel, "estado": estado}
