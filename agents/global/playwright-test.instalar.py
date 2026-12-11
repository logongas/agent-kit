#!/usr/bin/env python3
"""Requisito de los agentes playwright-test-*: el servidor MCP playwright-test,
configurado una vez para el usuario (~/.claude.json) y no en cada proyecto.

Usa el Playwright del node_modules de cada proyecto: donde no lo hay, el servidor
no arranca (Claude Code lo marca como fallido) y los agentes no tienen sus herramientas.
Lo lanza agent-kit-install.py cada vez que enlaza los agentes: si ya está, no hace nada.
Los playwright-test-*.instalar.py son enlaces a este script.
"""
import json
import os
import shutil
import subprocess
import sys

HOME = os.path.expanduser("~")
CONFIG = os.path.join(HOME, ".claude.json")


def ya_configurado(claude):
    if os.path.isfile(CONFIG):
        try:
            with open(CONFIG, encoding="utf-8") as f:
                datos = json.load(f)
        except (OSError, ValueError):
            return False
        servidores = datos.get("mcpServers") if isinstance(datos, dict) else None
        return isinstance(servidores, dict) and bool(servidores.get("playwright-test"))
    if claude:
        # Desde HOME, para no ver el .mcp.json del proyecto en el que se lance
        r = subprocess.run([claude, "mcp", "get", "playwright-test"], cwd=HOME,
                           stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                           universal_newlines=True)
        return "User config" in (r.stdout or "")
    return False


def main():
    claude = shutil.which("claude")
    if ya_configurado(claude):
        return 0

    if not claude:
        print("⚠ No está el comando claude para configurar el servidor MCP playwright-test. "
              "Cuando lo tengas: claude mcp add -s user playwright-test -- npx playwright run-test-mcp-server",
              file=sys.stderr)
        return 1

    print("  Configurando el servidor MCP playwright-test para el usuario (claude mcp add -s user)…")
    return subprocess.call([claude, "mcp", "add", "-s", "user", "playwright-test", "--",
                            "npx", "playwright", "run-test-mcp-server"], cwd=HOME)


if __name__ == "__main__":
    sys.exit(main())
