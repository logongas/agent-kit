#!/usr/bin/env python3
"""Apoyo de /do-plan-aplicar para aplicar un plan en agent-sandbox.

Solo corre en la máquina real, sin dependencias. Uso:

    python3 ~/.claude/skills/do-plan-aplicar/sandbox.py comprobar
    python3 ~/.claude/skills/do-plan-aplicar/sandbox.py lanzar <plan> [--fase tareas-NNN.md] [--modelo M] [--nota TEXTO]
    python3 ~/.claude/skills/do-plan-aplicar/sandbox.py ejecutar <plan> [las mismas opciones]

- comprobar: dice si se puede usar agent-sandbox (sale con 0) o por qué no (sale
  con 1). No detecta un login de Claude caducado: eso sale al ejecutar.
- lanzar: abre una ventana de terminal nueva con «ejecutar» y vuelve en cuanto ha
  arrancado, sin esperar a que se aplique el plan. Si no se puede abrir, escribe la
  orden para lanzarla a mano y sale con 1.
- ejecutar: aplica el plan y repara los tests en una VM, con agent-sandbox.sh run y
  su --then-prompt, en la terminal actual (en ella se contestan las preguntas del
  agente). Al acabar guarda el gasto en el .aplicado.json, enseña cómo ha ido y
  espera a un Intro si hay terminal. Sale con 0 si el agente acabó bien.

<plan> es el plan (tareas.md), también con --fase, que es el nombre de una de sus
partes. --nota es un texto que se añade al prompt, detrás del plan: las respuestas a
sus dudas pendientes, por ejemplo. Antes va siempre un aviso de que ya está en el sandbox.

El agente de dentro abre y cierra las sesiones del .aplicado.json, pero no sabe lo que
gasta: lo pone «ejecutar» desde result.json, y solo en las sesiones que se han abierto
en esta ejecución. Si se cortó dejando la suya abierta, la cierra, y el plan se puede
retomar. Si el gasto no se ha podido guardar, no se borra la carpeta de resultados.

Cerrar la ventana es parar: el sistema solo avisa (SIGHUP) a este proceso, que se lo
pasa a agent-sandbox.sh, espera a que acabe y guarda el gasto igual. El Ctrl+C llega a
los dos, así que no se pasa.
"""
import argparse
import json
import os
import platform
import shutil
import signal
import subprocess
import sys
import tempfile
from pathlib import Path

AQUI = Path(os.path.realpath(__file__)).parent
KIT = AQUI.parents[2]
PLANES = AQUI.parent / "do-plan" / "planes.py"
sys.path[:0] = [str(PLANES.parent), str(KIT / "agent-progress" / "lib")]

import planes  # noqa: E402
import ventana  # noqa: E402

ORDEN = "agent-sandbox.sh"
MODELO = "sonnet"
TITULO = "do-plan-aplicar en el sandbox"
ESPERA_COMPROBAR = 60
# Va en el prompt porque, solo con AGENT_KIT_SITIO, el agente de dentro a veces hace las preguntas de fuera
# y repara los tests, que se repararían dos veces.
AVISO = ("Eres la llamada de dentro del sandbox, no la de la persona: sáltate los pasos 3 y 4 del "
         "skill. No compruebes ni preguntes el sitio ni el modelo, y no ofrezcas ni abras agent-progress, que se ve en el ordenador de la persona. "
         "Al acabar no lances la reparación de los tests del paso 8: se lanza sola después, en esta misma VM.")
# De los tokens de result.json a los del .aplicado.json (los de razonar ya van en la salida).
TOKENS = {"input": "entrada", "output": "salida", "cache_read": "cache_leida", "cache_write": "cache_escrita"}


def decir(texto=""):
    """Escribe una línea, si todavía hay dónde: la ventana se puede haber cerrado."""
    try:
        print(texto, flush=True)
    except OSError:
        sys.stdout = open(os.devnull, "w", encoding="utf-8")


# --- comprobar --------------------------------------------------------------


def motivo_para_no_usarlo():
    """Por qué no se puede usar agent-sandbox en esta máquina, o None si se puede."""
    sistema, maquina = platform.system(), platform.machine()
    if (sistema, maquina) != ("Linux", "x86_64"):
        return f"solo funciona en Linux x86_64 (esto es {sistema} {maquina})"
    if not shutil.which(ORDEN):
        return "no está instalado: agent-kit-install.sh --agent-sandbox"
    try:
        r = subprocess.run([ORDEN, "setup", "--check"], stdin=subprocess.DEVNULL, capture_output=True,
                           text=True, errors="replace", timeout=ESPERA_COMPROBAR)
    except (OSError, subprocess.TimeoutExpired) as e:
        return f"no se ha podido comprobar: {e}"
    if r.returncode:
        return "falta algo (se arregla con agent-sandbox.sh setup):\n" + (
            r.stderr.strip() or f"agent-sandbox.sh setup --check ha salido con {r.returncode}")
    return None


def comprobar():
    motivo = motivo_para_no_usarlo()
    decir(f"El sandbox no se puede usar: {motivo}" if motivo else "El sandbox se puede usar")
    return 1 if motivo else 0


# --- lanzar -----------------------------------------------------------------


def validar(opciones):
    """(plan, fichero a aplicar), en absoluto; acaba con un error si no valen."""
    plan = os.path.abspath(opciones.plan)
    planes.rutas_aplicado(plan)
    if not opciones.fase:
        return plan, plan
    fase = os.path.join(os.path.dirname(plan), opciones.fase)
    if fase not in planes.partes(plan):
        sys.exit(f"{opciones.fase} no es una fase de {planes.rel(plan)}")
    return plan, fase


def orden_ejecutar(opciones, plan, arranque=None):
    orden = [sys.executable, "-B", str(AQUI / "sandbox.py"), "ejecutar", plan, f"--modelo={opciones.modelo}"]
    for nombre, valor in (("fase", opciones.fase), ("nota", opciones.nota), ("arranque", arranque)):
        if valor:
            orden.append(f"--{nombre}={valor}")
    return orden


def lanzar(opciones):
    plan, _ = validar(opciones)
    if not ventana.puede_abrir_ventana(os.name, os.environ, shutil.which):
        decir("No se puede abrir una ventana. Lánzalo a mano en una terminal: "
              + ventana.orden_a_mano(orden_ejecutar(opciones, plan)))
        return 1
    ok, mensaje = ventana.abrir_orden(lambda arranque: orden_ejecutar(opciones, plan, arranque), TITULO)
    decir(f"Aplicando {planes.rel(plan)} en el sandbox, en una ventana nueva" if ok else mensaje)
    return 0 if ok else 1


# --- ejecutar ---------------------------------------------------------------


class Senales:
    """Mientras dura, las señales de parada no matan a este proceso, que tiene que guardar
    el gasto. SIGHUP y SIGTERM se le pasan a agent-sandbox; el Ctrl+C ya le llega solo.

    Con un manejador, y no con SIG_IGN, porque lo que se ignora lo hereda el hijo."""

    def __init__(self):
        self.proceso = None
        self.pendientes = []  # las que llegan antes de que haya proceso
        self.previos = {}

    def __enter__(self):
        for nombre in ("SIGINT", "SIGTERM", "SIGHUP"):
            senal = getattr(signal, nombre, None)
            # Con nohup SIGHUP ya se ignora, y así se queda.
            if senal is not None and signal.getsignal(senal) != signal.SIG_IGN:
                self.previos[senal] = signal.signal(senal, self._recibir)
        return self

    def __exit__(self, *_):
        for senal, previo in self.previos.items():
            signal.signal(senal, previo)

    def _recibir(self, senal, _marco):
        if self.proceso is None:
            self.pendientes.append(senal)
        elif senal != signal.SIGINT:
            self.proceso.send_signal(senal)

    def lanzar(self, orden, carpeta):
        """Lanza la orden en esta misma terminal, espera a que acabe y devuelve su código."""
        if self.pendientes:
            return None
        self.proceso = subprocess.Popen(orden, cwd=carpeta)
        for senal in self.pendientes:
            self.proceso.send_signal(senal)
        return self.proceso.wait()


def lanzar_planes(plan, *args, datos=None):
    """Lanza una orden de planes.py sobre el plan y dice si ha ido bien. En su propia
    sesión, para que ni el Ctrl+C ni cerrar la ventana la corten a medias."""
    r = subprocess.run([sys.executable, "-B", str(PLANES), args[0], plan, *args[1:]],
                       input=json.dumps(datos), capture_output=True, text=True, encoding="utf-8",
                       start_new_session=True)
    if r.returncode:
        decir(f"Error de planes.py {args[0]}: {r.stderr.strip()}")
    return r.returncode == 0


def sesiones(plan):
    """Todas las sesiones del plan, de la más antigua a la más nueva. Las del temporal
    son siempre posteriores a las del definitivo, y pasan a él al final de las suyas: las
    de una ejecución son las que hay de más al acabar."""
    temporal, definitivo = planes.rutas_aplicado(plan)
    return planes.leer_aplicado(definitivo)["sesiones"] + planes.leer_aplicado(temporal)["sesiones"]


def leer_resultado(carpeta):
    try:
        with open(os.path.join(carpeta, "result.json"), encoding="utf-8") as f:
            datos = json.load(f)
    except (OSError, ValueError):
        return None
    return datos if isinstance(datos, dict) else None


def modelos_de(prompt):
    """El gasto por modelo de un prompt de result.json, como lo quiere planes.py; None si no se sabe."""
    return {nombre: dict({nuestro: (uso.get("tokens") or {}).get(suyo) for suyo, nuestro in TOKENS.items()},
                         coste=uso.get("cost_usd"))
            for nombre, uso in (prompt.get("models") or {}).items()} or None


def cerrar_sesion(plan, nuevas):
    """Cierra la última sesión si es de esta ejecución y se cortó sin cerrarse."""
    if not nuevas or nuevas[-1].get("fin") is not None:
        return
    if nuevas[-1].get("tipo") == "reparar":
        # Repara un plan que ya está aplicado: su sesión va con las demás, al definitivo.
        lanzar_planes(plan, "sesion-fin", "--aplicado", "--tests", "sin comprobar")
    else:
        lanzar_planes(plan, "sesion-fin")


def guardar_gasto(plan, prompts, antes):
    """Pone el gasto de cada prompt en su sesión, si es de esta ejecución. Dice si se ha
    guardado todo."""
    if not prompts:
        return False
    aplicado = os.path.isfile(planes.rutas_aplicado(plan)[1])
    guardado = True
    for tipo, prompt in zip(("aplicar", "reparar"), prompts):
        if not any(s.get("tipo") == tipo for s in sesiones(plan)[antes:]):
            if tipo == "reparar" and not aplicado:
                continue  # no había nada que reparar: do-test-reparar acaba sin abrir sesión
            decir(f"El agente no abrió la sesión de {tipo}: su gasto no se guarda en el .aplicado.json")
            guardado = False
            continue
        modelos = modelos_de(prompt)
        if modelos is None:
            decir(f"No se sabe el gasto de {tipo}")
        guardado = bool(modelos) and lanzar_planes(plan, "sesion-datos", "--tipo", tipo,
                                                   datos={"modelos": modelos}) and guardado
    return guardado


def texto_gasto(sesion):
    total = sesion.get("total") or {}
    tokens, coste = total.get("tokens"), total.get("coste")
    return ", ".join(["tokens: ?" if tokens is None else f"{tokens:,} tokens".replace(",", "."),
                      "coste: ?" if coste is None else f"{coste:.4f} USD"])


def ensenar(plan, resultado, nuevas):
    """El resumen: cómo ha acabado el agente, el plan, los tests y el gasto."""
    temporal, definitivo = planes.rutas_aplicado(plan)
    decir(f"\n=== {planes.rel(plan)} ===")
    decir(f"Agente: {resultado.get('status')}")
    if resultado.get("error"):
        decir(f"Error: {resultado['error']}")
    if not any(s.get("tipo") == "aplicar" for s in nuevas):
        decir("Plan: el agente no llegó a empezar a aplicarlo")
    elif os.path.isfile(definitivo) and not os.path.isfile(temporal):
        decir("Plan: aplicado")
    else:
        pendientes = planes.tareas_sin_hacer(plan)
        decir("Plan: sin acabar de aplicar" + (". Tareas sin hacer:" if pendientes else ""))
        for fichero, marca, texto in pendientes:
            decir(f"  - [{marca}] {texto} ({os.path.basename(fichero)})")
    tests = [s["tests"] for s in nuevas if s.get("tests")]
    decir(f"Tests: {tests[-1] if tests else 'sin comprobar'}")
    for sesion in nuevas:
        decir(f"Gasto de {sesion.get('tipo')}: {texto_gasto(sesion)}")


def aplicar(opciones):
    """Lo que hace «ejecutar», sin la espera del final."""
    plan, fichero = validar(opciones)
    # La ventana puede no heredar el PATH de quien la abrió: entonces, el del kit.
    orden = shutil.which(ORDEN) or str(KIT / "agent-sandbox" / ORDEN)
    raiz = planes.raiz_repositorio(os.path.dirname(plan))
    prompt = f"/do-plan-aplicar {os.path.relpath(fichero, raiz)}\n\n{AVISO}"
    if opciones.nota:
        prompt += f"\n\n{opciones.nota}"
    antes = len(sesiones(plan))
    carpeta = tempfile.mkdtemp(prefix="do-plan-aplicar-")
    resultado, guardado = None, False
    with Senales() as senales:
        try:
            codigo = senales.lanzar(
                [orden, "run", "--project", raiz, "--output", carpeta, f"--model={opciones.modelo}",
                 f"--prompt={prompt}", f"--then-prompt=/do-test-reparar {os.path.relpath(plan, raiz)}"], raiz)
            resultado = leer_resultado(carpeta)
            if resultado is None:
                # Ni ha llegado a empezar (proyecto ocupado) o lo han matado: las sesiones que
                # haya pueden ser de otra ejecución en marcha, así que no se tocan.
                decir("Se ha parado antes de empezar" if codigo is None else
                      f"\nagent-sandbox ha acabado con el código {codigo}, sin dejar resultado")
            else:
                cerrar_sesion(plan, sesiones(plan)[antes:])
                guardado = guardar_gasto(plan, resultado.get("prompts"), antes)
                ensenar(plan, resultado, sesiones(plan)[antes:])
        finally:
            if guardado:
                shutil.rmtree(carpeta, ignore_errors=True)
            elif os.listdir(carpeta):
                decir(f"El gasto no se ha guardado entero. Los resultados de agent-sandbox están en {carpeta}")
            else:
                os.rmdir(carpeta)
    return 0 if resultado and resultado.get("status") == "completed" else 1


def esperar_intro():
    """Para que la ventana no se cierre sin que se vea el final, si hay terminal."""
    try:
        if not sys.stdin.isatty():
            return
        import termios
        termios.tcflush(sys.stdin, termios.TCIFLUSH)  # lo que se haya tecleado mientras trabajaba
        ventana.esperar_intro(salida=sys.stdout)
    except (OSError, ImportError):  # la ventana ya se ha cerrado, o no hay termios
        pass


def ejecutar(opciones):
    if opciones.arranque:
        Path(opciones.arranque).touch()
    try:
        codigo = aplicar(opciones)
    except SystemExit as e:  # los errores de planes.py
        decir(f"Error: {e.code}")
        codigo = 1
    except Exception as e:
        decir(f"Error: {e!r}")
        codigo = 1
    try:
        esperar_intro()
    finally:
        if opciones.arranque and os.path.exists(opciones.arranque):
            os.remove(opciones.arranque)
    return codigo


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ordenes = parser.add_subparsers(dest="orden", metavar="orden", required=True)
    ordenes.add_parser("comprobar")
    for nombre in ("lanzar", "ejecutar"):
        p = ordenes.add_parser(nombre)
        p.add_argument("plan")
        p.add_argument("--fase", metavar="tareas-NNN.md")
        p.add_argument("--modelo", default=MODELO)
        p.add_argument("--nota", metavar="TEXTO")
        if nombre == "ejecutar":
            p.add_argument("--arranque", help=argparse.SUPPRESS)  # lo usa «lanzar», ver ventana.py
    opciones = parser.parse_args()
    if opciones.orden == "comprobar":
        return comprobar()
    return lanzar(opciones) if opciones.orden == "lanzar" else ejecutar(opciones)


if __name__ == "__main__":
    sys.exit(main())
