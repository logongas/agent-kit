#!/usr/bin/env python3
"""Requisito del skill playwright-cli: el comando playwright-cli (paquete npm @playwright/cli).

Lo lanza agent-kit-install.py. Con --check solo dice, con su código de salida, si ya está; sin nada, lo
instala si falta.
"""
import shutil
import subprocess
import sys


def main():
    if shutil.which("playwright-cli"):
        return 0
    if "--check" in sys.argv[1:]:
        return 1

    npm = shutil.which("npm")  # en Windows es npm.cmd
    if not npm:
        print("⚠ playwright-cli no está instalado y no hay npm: instala Node.js y luego: "
              "npm install -g @playwright/cli@latest", file=sys.stderr)
        return 1

    print("  Instalando playwright-cli (npm install -g @playwright/cli@latest)…")
    return subprocess.call([npm, "install", "-g", "@playwright/cli@latest"])


if __name__ == "__main__":
    sys.exit(main())
