#!/usr/bin/env python3
"""Prueba el instalador del kit en máquinas virtuales con un Ubuntu recién instalado, que se borran al acabar.

    bin/tests/vm/probar.py                    todas las pruebas automáticas
    bin/tests/vm/probar.py completo gitlab    solo esas
    bin/tests/vm/probar.py --sandbox          agent-sandbox de verdad: hay que entrar con las cuentas de Docker y de
                                              Claude, y gasta un poco de la suscripción

Prueba el kit tal como está en la carpeta, también lo que no está commiteado. No toca nada de este ordenador: solo
guarda la imagen de Ubuntu y los registros en ~/.local/share/agent-kit-vm. Sale con 1 si algo falla.
"""

import argparse
import concurrent.futures
import fcntl
import hashlib
import os
import pty
import re
import select
import shutil
import socket
import struct
import subprocess
import sys
import tempfile
import termios
import threading
import time
import urllib.request
from pathlib import Path

KIT = Path(__file__).resolve().parents[3]
CARPETA = Path(os.environ.get("XDG_DATA_HOME") or Path.home() / ".local" / "share") / "agent-kit-vm"
REGISTROS = CARPETA / "registros"
URL = "https://cloud-images.ubuntu.com/releases/%s/release/"
NECESARIOS = ("qemu-system-x86_64", "qemu-img", "genisoimage", "ssh", "ssh-keygen", "git", "tar")
GB = 1024 * 1024  # en KB, como /proc/meminfo

INSTALADOR = "~/agent-kit/agent-kit-install.sh"
BASE = ("node -v", "pnpm -v", "just --version", "playwright-cli --version")
JAVA = ("java -version", "javac -version", "mvn -v")
ANGULAR = ("ng version",)
NESTJS = ("nest --version",)


VIVAS = set()  # los procesos de las máquinas virtuales encendidas
CANCELADO = threading.Event()


class Fallo(Exception):
    """Una comprobación que no se cumple; el texto dice cuál."""


def comprueba(condicion, texto):
    if not condicion:
        raise Fallo(texto)


# ---------- la máquina virtual ----------


def bajar_imagen(version):
    """La imagen oficial de Ubuntu Server, comprobada con su suma. Solo se baja la primera vez."""
    nombre = "ubuntu-%s-server-cloudimg-amd64.img" % version
    destino = CARPETA / "imagen" / nombre
    if destino.is_file():
        return destino
    destino.parent.mkdir(parents=True, exist_ok=True)
    print("Bajando Ubuntu %s…" % version, flush=True)
    with urllib.request.urlopen(URL % version + "SHA256SUMS", timeout=60) as r:
        sumas = dict(reversed(x.split(maxsplit=1)) for x in r.read().decode().splitlines())
    parcial = destino.with_suffix(".parcial")
    suma = hashlib.sha256()
    with urllib.request.urlopen(URL % version + nombre, timeout=60) as r, open(parcial, "wb") as f:
        for trozo in iter(lambda: r.read(1 << 20), b""):
            suma.update(trozo)
            f.write(trozo)
    if suma.hexdigest() != sumas.get("*" + nombre):
        parcial.unlink()
        raise SystemExit("ERROR: la suma de %s no coincide" % nombre)
    parcial.rename(destino)
    return destino


def empaquetar_kit(destino):
    """El kit como está ahora: lo que lleva git y lo nuevo que no está ignorado."""
    r = subprocess.run(["git", "ls-files", "-co", "--exclude-standard", "-z"], cwd=KIT, check=True, stdout=subprocess.PIPE)
    ficheros = [f for f in r.stdout.split(b"\0") if f and os.path.lexists(os.path.join(os.fsencode(KIT), f))]
    subprocess.run(["tar", "-c", "--null", "-T", "-", "-f", str(destino)], cwd=KIT, check=True, input=b"\0".join(ficheros))


class Vm:
    """Un Ubuntu recién instalado, con el usuario «prueba» y el kit en ~/agent-kit. Se borra al salir del with."""

    def __init__(self, nombre, imagen, kit, memoria="3G"):
        self.nombre, self.imagen, self.kit, self.memoria = nombre, imagen, kit, memoria
        self.registro = open(REGISTROS / (nombre + ".log"), "w", encoding="utf-8")
        self.proceso = None

    def __enter__(self):
        self.dir = Path(tempfile.mkdtemp(prefix="vm-%s-" % self.nombre, dir=CARPETA))
        try:
            self.arrancar()
            self.copiar_kit()
        except BaseException:
            self.__exit__()
            raise
        return self

    def __exit__(self, *_):
        if self.proceso:
            VIVAS.discard(self.proceso)
            self.proceso.kill()
            self.proceso.wait()
        shutil.rmtree(self.dir, ignore_errors=True)
        self.registro.close()

    def arrancar(self):
        self.clave = self.dir / "clave"
        subprocess.run(["ssh-keygen", "-q", "-t", "ed25519", "-N", "", "-f", str(self.clave)], check=True)
        (self.dir / "meta-data").write_text("instance-id: %s\n" % self.dir.name)
        (self.dir / "user-data").write_text(
            "#cloud-config\nusers:\n  - name: prueba\n    shell: /bin/bash\n"
            '    sudo: "ALL=(ALL) NOPASSWD:ALL"\n    ssh_authorized_keys: ["%s"]\n'
            % self.clave.with_suffix(".pub").read_text().strip()
        )
        subprocess.run(["genisoimage", "-quiet", "-output", "seed.iso", "-volid", "cidata", "-joliet", "-rock",
                        "user-data", "meta-data"], cwd=self.dir, check=True)
        subprocess.run(["qemu-img", "create", "-q", "-f", "qcow2", "-b", str(self.imagen), "-F", "qcow2",
                        "disco.qcow2", "50G"], cwd=self.dir, check=True)
        with socket.socket() as s:
            s.bind(("127.0.0.1", 0))
            self.puerto = s.getsockname()[1]
        self.proceso = subprocess.Popen(
            ["qemu-system-x86_64", "-name", "agent-kit-" + self.nombre, "-enable-kvm", "-cpu", "host", "-smp", "4",
             "-m", self.memoria, "-drive", "file=disco.qcow2,if=virtio",
             "-drive", "file=seed.iso,if=virtio,format=raw,readonly=on",
             "-nic", "user,model=virtio-net-pci,hostfwd=tcp:127.0.0.1:%d-:22" % self.puerto,
             "-display", "none", "-serial", "file:consola.log"],
            cwd=self.dir, stdin=subprocess.DEVNULL, start_new_session=True)
        VIVAS.add(self.proceso)
        if CANCELADO.is_set():
            raise Fallo("cancelada")
        limite = time.time() + 120
        while subprocess.run(self.ssh("cloud-init status --wait"), stdin=subprocess.DEVNULL,
                             stdout=subprocess.DEVNULL).returncode not in (0, 2):
            if self.proceso.poll() is not None or time.time() > limite:
                raise Fallo("la máquina virtual no arranca")
            time.sleep(1)

    def copiar_kit(self):
        with open(self.kit, "rb") as f:
            subprocess.run(self.ssh(
                "mkdir agent-kit proyecto && tar -x -C agent-kit && git init -q -b develop proyecto && cd agent-kit && "
                "git config --global user.name Prueba && git config --global user.email prueba@example.com && "
                "git init -q -b master && git add -Af && git commit -qm kit && "
                # Un claude falso, con sesión: el instalador exige que haya un agente
                "printf '#!/bin/sh\\necho \\047{\"loggedIn\": true}\\047\\n' | sudo tee /usr/local/bin/claude >/dev/null && "
                "sudo chmod +x /usr/local/bin/claude"
            ), stdin=f, check=True)

    def ssh(self, orden, *opciones):
        return ["ssh", "-q", "-i", str(self.clave), "-p", str(self.puerto), "-o", "IdentitiesOnly=yes",
                "-o", "StrictHostKeyChecking=no", "-o", "UserKnownHostsFile=/dev/null", "-o", "ConnectTimeout=5",
                *opciones, "prueba@127.0.0.1", orden]

    def lanzar(self, orden, codigo=0, limite=400):
        """Lanza la orden en una sesión nueva, como en una terminal recién abierta, y devuelve su salida."""
        self.registro.write("\n$ %s\n" % orden)
        self.registro.flush()
        # -i, para que lea ~/.bashrc; así se comprueba también el PATH que deja el instalador
        r = subprocess.run(self.ssh("bash -ic %s" % entrecomillar(orden)), stdin=subprocess.DEVNULL,
                           stdout=subprocess.PIPE, stderr=subprocess.STDOUT, timeout=limite)
        salida = r.stdout.decode("utf-8", "replace")
        self.registro.write("%s[código %d]\n" % (salida, r.returncode))
        self.registro.flush()
        if codigo is not None:
            comprueba(r.returncode == codigo, "«%s» sale con %d y no con %d" % (orden, r.returncode, codigo))
        return salida

    def conversar(self, orden, respuestas, codigo=0, limite=400):
        """Lanza la orden en una terminal y contesta: respuestas es [(lo que pregunta, lo que se escribe)]."""
        self.registro.write("\n$ %s   (en una terminal)\n" % orden)
        pid, fd = pty.fork()
        if pid == 0:
            os.execvp("ssh", self.ssh("%s; echo CODIGO=$?" % orden, "-tt"))
        fcntl.ioctl(fd, termios.TIOCSWINSZ, struct.pack("HHHH", 50, 200, 0, 0))
        todo, visto = "", 0
        try:
            for espera, respuesta in list(respuestas) + [(r"CODIGO=\d+", None)]:
                fin = time.time() + limite
                patron = re.compile(espera if respuesta is None else espera + r"[^\n]*(\] |: )$")
                while not patron.search(todo, visto):
                    if not select.select([fd], [], [], max(0, fin - time.time()))[0]:
                        raise Fallo("no llega a preguntar «%s»" % espera)
                    try:
                        trozo = os.read(fd, 65536)
                    except OSError:
                        trozo = b""
                    if not trozo:
                        raise Fallo("acaba sin preguntar «%s»" % espera)
                    todo += trozo.decode("utf-8", "replace")
                visto = len(todo)
                if respuesta is not None:
                    os.write(fd, (respuesta + "\n").encode())
        finally:
            self.registro.write(todo.replace("\r", "") + "\n")
            self.registro.flush()
            os.close(fd)
            os.waitpid(pid, 0)
        comprueba("CODIGO=%d" % codigo in todo, "«%s» no sale con %d" % (orden, codigo))
        return todo

    def programas(self, ordenes):
        for orden in ordenes:
            self.lanzar(orden)


def entrecomillar(texto):
    return "'" + texto.replace("'", "'\\''") + "'"


# ---------- las pruebas ----------


def completo(vm):
    """--all con todos los grupos: los programas responden, repetirlo no reinstala nada y dice lo que queda."""
    orden = "cd ~/proyecto && %s --all --groups java,angular,nestjs" % INSTALADOR
    vm.lanzar("git -C ~/proyecto remote add origin https://github.com/ejemplo/proyecto.git")
    salida = vm.lanzar(orden)
    comprueba("Te queda por hacer:" in salida, "no dice lo que queda por hacer")
    pendiente = salida[salida.index("Te queda por hacer:"):]
    for texto in ("Cierra la sesión", "gh auth login", "agent-sandbox.sh setup"):
        comprueba(texto in pendiente, "lo que queda por hacer no dice «%s»" % texto)
    vm.programas(BASE + JAVA + ANGULAR + NESTJS + ("gh --version", "herdr --version", "docker ps", "sbx version"))
    vm.programas("command -v " + c for c in ("agent-kit-install.sh", "agent-progress.sh", "agent-sandbox.sh",
                                             "agent-cloud.sh", "human-markdown.sh", "git-manager.sh", "github-issue.sh"))
    vm.lanzar("test -e ~/.claude/skills/do-plan/SKILL.md && cd ~/proyecto && test -e .claude/skills/nestjs/SKILL.md && "
              "test -f .github/workflows/agent-cloud.yml && test -f agents_wiki/index.md && git check-ignore -q .claude/skills/nestjs")
    antes = vm.lanzar("cat ~/proyecto/agents.config.json")
    salida = vm.lanzar(orden)
    comprueba("Instalando " not in salida, "al repetirlo vuelve a instalar programas")
    comprueba(vm.lanzar("cat ~/proyecto/agents.config.json") == antes, "al repetirlo cambia agents.config.json")
    salida = vm.lanzar("agent-sandbox.sh setup --check", codigo=1)
    comprueba("✓ /dev/kvm" in salida and "sin sudo" in salida, "no están los permisos de KVM y docker")
    comprueba("Falta iniciar la sesión de Docker" in salida, "setup no dice que falta la sesión de Docker")


def requisitos(vm):
    """Sin identidad de git ni agente, y dentro de un sandbox o de GitHub, para sin tocar nada."""
    intacto = "test ! -e ~/.claude && test ! -e ~/.local && test -z \"$(git -C ~/proyecto status --short)\""
    for sitio in ("AGENT_KIT_SITIO=sandbox", "GITHUB_ACTIONS=true"):
        salida = vm.lanzar("cd ~/proyecto && %s %s --all" % (sitio, INSTALADOR), codigo=1)
        comprueba("solo se instalan programas" in salida, "no dice que ahí no van las aplicaciones")
    vm.lanzar("git config --global --remove-section user && sudo rm /usr/local/bin/claude")
    salida = vm.lanzar("cd ~/proyecto && %s --all" % INSTALADOR, codigo=1)
    for texto in ("user.name", "user.email", "Claude Code"):
        comprueba(texto in salida, "no dice que falta «%s»" % texto)
    vm.lanzar(intacto)


def solo_programas(vm):
    """--only-tools: instala los programas y no deja skills ni comandos del kit."""
    vm.lanzar("cd ~/proyecto && %s --only-tools --groups java,angular,nestjs" % INSTALADOR)
    vm.programas(BASE + JAVA + ANGULAR + NESTJS + ("gh --version",))
    vm.lanzar("test ! -e ~/.claude && test ! -e ~/.local/bin/agent-kit-install.sh && test -z \"$(git -C ~/proyecto status --short)\"")


GRUPOS = "Números de los grupos"
SESION = "Iniciar ahora la sesión de Git"


def interactivo(vm):
    """Las preguntas: respuestas no válidas, cancelar sin tocar nada, instalar lo elegido y repetir."""
    orden = "cd ~/proyecto && " + INSTALADOR
    config = [("Preparar también", ""), (r"repositorio \(", "bitbucket"), (r"repositorio \(", "github"),
              ("ramaPrincipal", ""), (r"wiki \(", "docs_wiki"), (r"planes \(", "")]
    salida = vm.conversar(orden, config + [
        (GRUPOS, "9"), (GRUPOS, "3"), ("human-markdown,", ""), ("agent-sandbox,", ""), ("agent-cloud,", "s"),
        ("Continuar", "n")], codigo=1)
    comprueba("Cancelado" in salida, "no dice que se ha cancelado")
    vm.lanzar("test ! -e ~/.claude && test ! -e ~/.local && test -z \"$(git -C ~/proyecto status --short)\"")
    vm.conversar(orden, config + [
        (GRUPOS, "1 2"), ("Versión de Java", "abc"), ("Versión de Java", "21"), ("human-markdown,", "s"),
        ("agent-sandbox,", "n"), ("agent-cloud,", ""), ("Continuar", ""), (SESION, "n")])
    comprueba('version "21.' in vm.lanzar("java -version"), "no instala el Java 21")
    vm.programas(BASE + ANGULAR + ("herdr --version",))
    vm.lanzar("test -f ~/proyecto/docs_wiki/index.md && ! command -v docker && ! command -v nest")
    salida = vm.conversar(orden, [("Preparar también", ""), (GRUPOS, ""), ("agent-sandbox,", ""), ("agent-cloud,", ""),
                                  ("Continuar", ""), (SESION, "n")])
    comprueba("gh auth login" in salida, "no dice que falta la sesión de GitHub")
    comprueba("[x] java" in salida and "[ ] nestjs" in salida, "al repetirlo no propone los grupos guardados")
    comprueba("Instalando " not in salida, "al repetirlo vuelve a instalar programas")


def gitlab(vm):
    """Un proyecto de GitLab sin grupos: glab en vez de gh y sin agent-cloud."""
    vm.lanzar("git -C ~/proyecto remote add origin https://gitlab.com/ejemplo/proyecto.git")
    salida = vm.conversar("cd ~/proyecto && " + INSTALADOR, [
        ("Preparar también", ""), (r"repositorio \(", ""), ("ramaPrincipal", ""), (r"wiki \(", ""), (r"planes \(", ""),
        (GRUPOS, "-"), ("human-markdown,", ""), ("agent-sandbox,", ""), ("Continuar", ""), (SESION, "n")])
    comprueba("glab auth login" in salida, "no dice que falta la sesión de GitLab")
    vm.programas(BASE + ("glab --version",))
    vm.lanzar("! command -v gh && grep -q '\"gitlab\"' ~/proyecto/agents.config.json")


def tests(vm):
    """Los tests del instalador en una máquina sin docker, sin sbx y sin permisos de KVM."""
    salida = vm.lanzar("cd ~/agent-kit && python3 -B -m unittest discover -s bin/tests")
    comprueba(re.search(r"Ran \d{3,} tests", salida), "no se han lanzado los tests")


def sandbox(vm):
    """agent-sandbox de verdad: instalarlo, su setup con los dos logins y un encargo a Claude y a OpenCode."""
    print("Instalando agent-sandbox (unos 2 minutos)…", flush=True)
    vm.lanzar("cd ~/proyecto && %s --agent-sandbox" % INSTALADOR)
    print("\nAhora entra con tus cuentas de Docker y de Claude. Se borran con la máquina virtual al acabar.\n", flush=True)
    codigo = subprocess.call(vm.ssh("bash -ic 'agent-sandbox.sh setup'", "-t"))
    comprueba(codigo == 0, "agent-sandbox.sh setup sale con %d" % codigo)
    encargos(vm)


def encargos(vm):
    vm.lanzar("agent-sandbox.sh setup --check")
    for agente, modelo in (("claude", "haiku"), ("opencode", "opencode/big-pickle")):
        print("Encargo a %s…" % agente, flush=True)
        vm.lanzar(
            "cd ~/proyecto && agent-sandbox.sh run --agent {0} --model {1} --no-ask --timeout 180 --output ~/res-{0} "
            '--prompt "Crea {0}_suma.py con una función suma(a, b) que devuelva su suma. No hagas nada más."'
            .format(agente, modelo))
        vm.lanzar('cd ~/proyecto && python3 -c "from %s_suma import suma; assert suma(2, 3) == 5"' % agente)
    comprueba("agent-sandbox-" not in vm.lanzar("sbx ls"), "quedan máquinas virtuales de sbx sin borrar")


PRUEBAS = {"completo": completo, "requisitos": requisitos, "solo-programas": solo_programas, "interactivo": interactivo,
           "gitlab": gitlab, "tests": tests}


# ---------- lanzarlas ----------


def memoria_libre():
    with open("/proc/meminfo") as f:
        return next(int(x.split()[1]) for x in f if x.startswith("MemAvailable"))


def probar(nombre, funcion, imagen, kit, memoria="3G"):
    """Una prueba en su máquina. Devuelve si va bien."""
    inicio, error = time.time(), None
    try:
        with Vm(nombre, imagen, kit, memoria) as vm:
            funcion(vm)
    except (Fallo, subprocess.SubprocessError, OSError) as e:
        error = e
    segundos = time.time() - inicio
    if error is None:
        print("✓ %s (%d s)" % (nombre, segundos), flush=True)
    else:
        print("✗ %s (%d s): %s\n    mira %s" % (nombre, segundos, error, REGISTROS / (nombre + ".log")), flush=True)
    return error is None


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("pruebas", nargs="*", metavar="prueba", help="; ".join(
        "%s: %s" % (n, f.__doc__.strip().rstrip(".")) for n, f in PRUEBAS.items()))
    p.add_argument("--sandbox", action="store_true", help="solo agent-sandbox, con tus cuentas; necesita una terminal")
    p.add_argument("--ubuntu", default="26.04", help="la versión de Ubuntu (por defecto, 26.04)")
    args = p.parse_args()
    malas = [x for x in args.pruebas if x not in PRUEBAS]
    if malas:
        p.error("no existe la prueba %s: son %s" % (", ".join(malas), ", ".join(PRUEBAS)))
    if args.sandbox and args.pruebas:
        p.error("--sandbox va solo")
    faltan = [x for x in NECESARIOS if not shutil.which(x)]
    if faltan:
        raise SystemExit("ERROR: faltan %s: sudo apt install qemu-system-x86 qemu-utils genisoimage openssh-client"
                         % ", ".join(faltan))
    if not os.access("/dev/kvm", os.R_OK | os.W_OK):
        raise SystemExit("ERROR: no puedes usar /dev/kvm: sudo usermod -aG kvm $USER y vuelve a iniciar sesión")
    if args.sandbox and not sys.stdin.isatty():
        raise SystemExit("ERROR: --sandbox necesita una terminal, para entrar con tus cuentas")
    REGISTROS.mkdir(parents=True, exist_ok=True)
    imagen = bajar_imagen(args.ubuntu)
    with tempfile.TemporaryDirectory(prefix="kit-", dir=CARPETA) as temporal:
        kit = Path(temporal) / "kit.tar"
        empaquetar_kit(kit)
        if args.sandbox:
            return 0 if probar("sandbox", sandbox, imagen, kit, "8G") else 1
        nombres = args.pruebas or list(PRUEBAS)
        # Cada una usa 3 GB y 4 procesadores: solo las que caben sin ahogar el ordenador
        a_la_vez = max(1, min(memoria_libre() // (4 * GB), (os.cpu_count() or 4) // 3, len(nombres)))
        print("%d pruebas en Ubuntu %s, %d a la vez" % (len(nombres), args.ubuntu, a_la_vez), flush=True)
        with concurrent.futures.ThreadPoolExecutor(a_la_vez) as hilos:
            futuros = [hilos.submit(probar, n, PRUEBAS[n], imagen, kit) for n in nombres]
            try:
                bien = [f.result() for f in futuros]
            except KeyboardInterrupt:
                print("\nCancelado: apago y borro las máquinas virtuales…", flush=True)
                for f in futuros:
                    f.cancel()
                CANCELADO.set()
                for proceso in list(VIVAS):
                    proceso.kill()  # sin su máquina, cada prueba falla enseguida y borra lo suyo
                return 1
    print("Todo bien" if all(bien) else "Han fallado %d de %d" % (bien.count(False), len(bien)))
    return 0 if all(bien) else 1


if __name__ == "__main__":
    sys.exit(main())
