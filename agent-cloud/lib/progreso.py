#!/usr/bin/env python3
"""El comentario de progreso de agent-cloud en un issue.

Uso: progreso.py empezar|vigilar|acabar
     progreso.py estado <estado>
     progreso.py cortado agente|reparacion
     progreso.py resultado

El comentario dice en qué estado está la ejecución (en marcha, trabajando, reparando los tests,
subiendo, comprobando, terminado o cancelado), en qué rama, qué agente y qué modelo trabajan, la enlaza y, si el
prompt aplica un plan con /do-plan-aplicar, enseña sus tareas. Al acabar dice además cómo ha quedado todo.

  empezar  busca el plan y lo deja en $GITHUB_OUTPUT («plan» y «fase»), crea el comentario del issue,
           «en marcha», y apunta su id y lo demás en $RUNNER_TEMP.
  vigilar  lo pone en «trabajando» y cada pocos segundos mira los ficheros del plan y, si el texto ha
           cambiado, edita el comentario. Se deja en segundo plano; lo para acabar.
  acabar   para al vigilante, espera a que termine, hace la última edición y deja en $GITHUB_OUTPUT
           «id-comentario». No hace falta que el vigilante haya llegado a arrancar ni
           que siga vivo.
  estado   para después de acabar, también desde los demás jobs: cambia solo el estado del comentario
           $ID_COMENTARIO y deja lo demás como está. Sin id no hace nada. No usa $RUNNER_TEMP ni los
           ficheros del proyecto.
  cortado  como estado, pero añade que se ha cortado al agente del trabajo o al que repara los tests.
  resultado
           lo último: escribe en el resumen de la ejecución cómo ha acabado cada cosa y los enlaces, y
           lo mismo al final del comentario $ID_COMENTARIO, que pasa a «terminado». Si ya lo tenía
           (al relanzar un job), lo cambia.

vigilar y acabar no hacen nada si empezar no ha apuntado nada (sin issue, o no ha podido).

Salidas de empezar, aunque no haya issue:
  plan               El plan de la petición, relativo a la carpeta del proyecto, tenga checks o no. Si
                     se ha pedido una fase, el plan que la tiene. Vacío si no hay.
  fase               "true" si se ha pedido una fase; si no, "false".

Salida de acabar:
  id-comentario      El id del comentario. Vacío si no se ha podido crear.

Variables de entorno:
  RUNNER_TEMP        empezar, vigilar y acabar. Carpeta de los ficheros progreso.json, .parar y
                     .cerrojo.
  GH_TOKEN           Todas. Lo usa gh. Necesita poder escribir en issues.
  FICHERO_PROMPT     empezar. Fichero con el prompt.
  CARPETA_PROYECTO   empezar. Carpeta de la rama de trabajo.
  NUMERO_ISSUE       empezar. Número del issue. Vacío: no hay comentario.
  RAMA               empezar. La rama de trabajo. Si no parece una, no se dice.
  AGENTE, MODELO     empezar. claude u opencode, y el modelo pedido. Si el agente no es uno de
                     esos no se dice quién trabaja; si el modelo no parece uno, solo el agente.
  GITHUB_REPOSITORY  empezar, estado, cortado y resultado. La pone GitHub.
  GITHUB_SERVER_URL, GITHUB_RUN_ID
                     empezar y resultado. Las pone GitHub. Sin ellas no se enlaza la ejecución.
  GITHUB_OUTPUT      empezar y acabar. La pone GitHub.
  ID_COMENTARIO      estado, cortado y resultado. La salida id-comentario de acabar.
  Solo de resultado (una vacía es que no se conoce o no se ha ejecutado):
  GITHUB_STEP_SUMMARY
                     La pone GitHub.
  RESULTADO_TRABAJAR, RESULTADO_SUBIR, RESULTADO_COMPROBAR, RESULTADO_PAGES
                     El needs.<job>.result de cada job.
  RESULTADO_GUARDAR  El outcome del paso que lanza guardar-resultado.py.
  SHA, SOLO_MD       Las salidas de subir-cambios.sh.
  HAY_JUSTFILE       "false" si el proyecto no tiene justfile.
  COMPILAR, TESTS, TESTS_LENTOS, ARRANCAR, RESPONDE, E2E
                     Las salidas de resumen-comprobacion.sh.
  URL_E2E            La del artefacto e2e. Solo se enlaza si es de esta ejecución.
  URL_PAGES          La de la web, si se ha publicado.
  INTERVALO_PROGRESO vigilar y acabar, y las demás entre reintentos. Segundos entre dos miradas.
                     Opcional: 10.

El progreso nunca estropea el trabajo: las órdenes acaban bien aunque fallen GitHub o la lectura
del plan; se avisa en el log, en el que no sale nada del prompt, y se vuelve a intentar. Solo un uso
mal escrito (orden o estado que no existen) acaba con 2.

El comentario es público y los ficheros salen de una rama en la que el agente está escribiendo: solo
se leen los que, resueltos los enlaces simbólicos, están dentro de la carpeta del proyecto, y eso se
comprueba cada vez que se leen.
"""

import fcntl
import json
import os
import re
import signal
import subprocess
import sys
import time
from typing import List, NamedTuple, Optional

PENDIENTE, HECHA, FALLIDA = " ", "✅", "❌"
CUADROS = 20
ANCHO_CERO = "\u200b"
MAXIMO_COMENTARIO = 65536  # caracteres que admite GitHub
MARGEN = 3000  # lo que puede crecer después el comentario, con otro estado, el corte y el resultado
INTERVALO = 10.0
PLAZO_GH = 30  # segundos que se espera a gh
PLAZO_VIGILANTE = 2 * PLAZO_GH  # segundos que acabar espera a que pare el vigilante
INTENTOS = 3  # de las últimas ediciones: las de acabar, estado, cortado y resultado
AGENTES = {"claude": "Claude", "opencode": "OpenCode"}
# Va dentro de un código en línea: nada que pueda romperlo.
MODELO = re.compile(r"[A-Za-z0-9][A-Za-z0-9._:@/\[\]-]{0,99}")
RAMA = re.compile(r"[^\s`]{1,250}")
ESTADOS = ("en marcha", "trabajando", "reparando los tests", "subiendo", "comprobando", "terminado",
           "cancelado")
CORTES = {
    "agente": "**Cortado:** el agente ha llegado al límite de 5 h 30 min. Se sube lo que había hecho.",
    "reparacion": "**Cortado:** la reparación de los tests ha llegado al límite de 5 h 30 min. "
                  "Se sube lo que había hecho.",
}
PASOS = (("Compilar", "COMPILAR"), ("Tests rápidos", "TESTS"), ("Tests lentos", "TESTS_LENTOS"),
         ("Arrancar", "ARRANCAR"), ("Responde", "RESPONDE"), ("Tests e2e", "E2E"))
MARCA_RESULTADO = "<!-- agent-cloud: resultado -->"  # desde aquí hasta el final va el resultado
LINEA_ESTADO = re.compile(r"^\*\*Estado:\*\* [^\r\n]*", re.MULTILINE)

ORDEN = re.compile(r"(?<![\w-])/do-plan-aplicar(?![\w-])")
# Lo que separa una ruta del texto que la rodea: espacios, comillas, paréntesis, comas...
SEPARADORES = re.compile(r"""[\s"'`()\[\]<>{},;|*«»“”‘’]+""")
CHECK = re.compile(r"^ {0,3}[-*+][ \t]+\[([ xX✅❌])\](?:[ \t]+(.*))?$")
VALLA = re.compile(r"^[ \t]*(`{3,}|~{3,})(.*)$")
DE_FASE = re.compile(r"(.+)-[0-9]{3}\.md")
TITULO = re.compile(r"^#[ \t]+(.*?)(?:[ \t]+#+)?[ \t]*$")
# Un código en línea, un enlace o imagen de Markdown, o una arroba.
TROZO = re.compile(
    r"(?P<codigo>(?<!`)(?P<comillas>`+)(?!`).*?(?<!`)(?P=comillas)(?!`))"
    r"|(?P<enlace>(?P<imagen>!?)\[(?P<texto>(?:[^\[\]]|\[(?:[^\[\]]|\[[^\[\]]*\])*\](?:\([^()]*\))?)*)\]"
    r"\(\s*(?P<destino><[^<>]*>|(?:[^()\s]|\([^()\s]*\))*)"
    r"""(?:\s+(?:"[^"]*"|'[^']*'))?\s*\))"""
    r"|(?P<arroba>@)"
)
# Con esquema (http:, mailto:...) o //servidor. Lo demás es relativo al repositorio.
ABSOLUTO = re.compile(r"^<?(?:[A-Za-z][A-Za-z0-9+.-]+:|//)")


class Tarea(NamedTuple):
    estado: str  # PENDIENTE, HECHA o FALLIDA
    texto: str  # como está en el fichero, sin limpiar


class Fase(NamedTuple):
    titulo: Optional[str]  # None en las tareas que están en el propio plan
    tareas: List[Tarea]


def _dentro(ruta, proyecto):
    """La ruta real del fichero, o None si no es un fichero de dentro de la carpeta del proyecto."""
    try:
        raiz = os.path.realpath(proyecto)
        real = os.path.realpath(ruta)
        if os.path.commonpath([raiz, real]) != raiz or not os.path.isfile(real):
            return None
    except (OSError, ValueError):
        return None
    return real


def _ruta_en_prompt(prompt):
    """La primera ruta de un .md que hay después de /do-plan-aplicar, o None."""
    orden = ORDEN.search(prompt)
    if not orden:
        return None
    for trozo in SEPARADORES.split(prompt[orden.end():]):
        # Sin la puntuación de la frase ni la @ con la que Claude Code cita un fichero.
        trozo = trozo.rstrip(".:!?").lstrip("@:=")
        if trozo.endswith(".md") and os.path.basename(trozo) != ".md":
            return trozo
    return None


def _lineas(ruta):
    """Las líneas del fichero que no son de la cabecera ni de un bloque de código."""
    with open(ruta, encoding="utf-8-sig") as fichero:
        lineas = fichero.read().split("\n")
    if lineas[0].rstrip() == "---":
        for i in range(1, len(lineas)):
            if lineas[i].rstrip() == "---":
                lineas = lineas[i + 1:]
                break
    valla = None  # la que ha abierto el bloque en el que se está
    for linea in lineas:
        marca = VALLA.match(linea)
        if valla:
            # Cierra una del mismo carácter, al menos igual de larga y sin nada detrás.
            if marca and marca[1].startswith(valla) and not marca[2].strip():
                valla = None
        elif marca and not (marca[1][0] == "`" and "`" in marca[2]):
            valla = marca[1]
        else:
            yield linea


def _leer_fichero(ruta):
    """El primer título (o None) y las tareas de un fichero."""
    titulo, tareas = None, []
    for linea in _lineas(ruta):
        check = CHECK.match(linea)
        if check:
            estado = HECHA if check[1] in "xX" else check[1]
            tareas.append(Tarea(estado, (check[2] or "").strip()))
        elif titulo is None:
            encontrado = TITULO.match(linea)
            if encontrado:
                titulo = encontrado[1]
    return titulo, tareas


def leer_plan(ruta, proyecto):
    """Las fases con tareas del plan, en orden: primero las del propio plan y luego X-001.md...

    Devuelve [] si no hay ningún check. Lanza OSError o UnicodeError si el plan o una de sus fases
    no se puede leer en este momento. Las fases que salen del proyecto se ignoran.
    """
    real = _dentro(ruta, proyecto)
    if real is None:
        raise OSError("el plan ya no es un fichero de dentro del proyecto")
    fases = []
    tareas = _leer_fichero(real)[1]
    if tareas:
        fases.append(Fase(None, tareas))

    carpeta = os.path.dirname(ruta) or "."
    base = os.path.basename(ruta)[:-len(".md")]
    de_fase = re.compile(re.escape(base) + r"-[0-9]{3}\.md")
    for nombre in sorted(os.listdir(carpeta)):
        if not de_fase.fullmatch(nombre):
            continue
        real = _dentro(os.path.join(carpeta, nombre), proyecto)
        if real is None:
            continue
        titulo, tareas = _leer_fichero(real)
        if tareas:
            fases.append(Fase(titulo or nombre[:-len(".md")], tareas))
    return fases


def _fichero_pedido(prompt, proyecto):
    """La ruta del .md que pide aplicar el prompt, tenga tareas o no. None si no hay o no existe."""
    relativa = _ruta_en_prompt(prompt)
    if relativa is None:
        return None
    # Una "/" inicial también puede querer decir desde la raíz del repositorio.
    for candidata in (relativa, relativa.lstrip("/")):
        ruta = os.path.join(os.path.abspath(proyecto), candidata)
        if _dentro(ruta, proyecto) is not None:
            return ruta
    return None


def buscar_plan(prompt, proyecto):
    """La ruta del plan cuyo progreso hay que enseñar, o None si no hay progreso."""
    ruta = _fichero_pedido(prompt, proyecto)
    try:
        return ruta if ruta and leer_plan(ruta, proyecto) else None
    except (OSError, UnicodeError):
        return None


def plan_pedido(prompt, proyecto):
    """El plan, relativo al proyecto, y si se ha pedido solo una de sus fases. Sin plan, ("", False)."""
    ruta = _fichero_pedido(prompt, proyecto)
    if ruta is None:
        return "", False
    de_fase = DE_FASE.fullmatch(os.path.basename(ruta))
    entero = de_fase and os.path.join(os.path.dirname(ruta), de_fase[1] + ".md")
    es_fase = bool(entero) and _dentro(entero, proyecto) is not None
    return os.path.relpath(entero if es_fase else ruta, os.path.abspath(proyecto)), es_fase


def _limpiar(texto):
    """El texto sin enlaces relativos y sin arrobas que avisen a alguien."""
    def cambiar(trozo):
        if trozo["arroba"]:
            return "@" + ANCHO_CERO
        if trozo["codigo"]:
            return trozo["codigo"].replace("@", "@" + ANCHO_CERO)
        dentro = _limpiar(trozo["texto"])
        if not ABSOLUTO.match(trozo["destino"]):
            return dentro
        return "{}[{}]({})".format(trozo["imagen"], dentro, trozo["destino"])

    return TROZO.sub(cambiar, texto)


def _barra(tareas):
    total = len(tareas)
    hechas = sum(t.estado == HECHA for t in tareas)
    llenos = hechas * CUADROS // total
    if any(t.estado == FALLIDA for t in tareas):
        color, llenos = "🟥", max(llenos, 1)
    elif hechas == total:
        color = "🟩"
    else:
        color = "🟨"
    return "{}{} {}/{} {}%".format(
        color * llenos, "⬜" * (CUADROS - llenos), hechas, total, hechas * 100 // total)


def _ahora(tareas, terminado):
    for tarea in tareas:
        if tarea.estado == FALLIDA:
            return "**Parado en:** " + _limpiar(tarea.texto)
    pendientes = [t for t in tareas if t.estado == PENDIENTE]
    if not pendientes:
        return "**Todo terminado**"
    if terminado:
        return "**El agente ha terminado con tareas pendientes**"
    return "**Ahora:** " + _limpiar(pendientes[0].texto)


def quien_trabaja(agente, modelo):
    """La línea que dice el agente y el modelo, o None si no se conoce el agente."""
    if agente not in AGENTES:
        return None
    linea = "**Agente:** " + AGENTES[agente]
    if MODELO.fullmatch(modelo):
        linea += " · **Modelo:** `{}`".format(modelo)
    return linea


def texto_progreso(fases, terminado, url=None, situacion="trabajando", quien=None, rama=""):
    """El texto del comentario.

    fases: lo que devuelve leer_plan, o [] si no hay plan. terminado: si el agente ya ha acabado.
    url: la de la ejecución; sin ella no se pone el enlace. situacion: uno de ESTADOS.
    quien: lo que devuelve quien_trabaja. rama: la de trabajo.
    """
    todas = [t for fase in fases for t in fase.tareas]
    lineas = ["### agent-cloud", "**Estado:** " + situacion]
    if RAMA.fullmatch(rama):
        lineas.append("**Rama:** `{}`".format(rama))
    if quien:
        lineas.append(quien)
    if todas:
        lineas += [_barra(todas), _ahora(todas, terminado)]
    for fase in fases:
        lineas.append("")
        if fase.titulo is not None:
            lineas += ["**{}**".format(_limpiar(fase.titulo)), _barra(fase.tareas)]
        lineas += ["- [{}] {}".format(t.estado, _limpiar(t.texto)) for t in fase.tareas]
    if url:
        lineas += ["", "[Ver la ejecución]({})".format(url)]
    return "\n".join(lineas) + "\n"


def texto_resultado(entorno):
    """Cómo ha acabado cada cosa y los enlaces, sacado de las variables de entorno de resultado."""
    def job(nombre):
        return {"success": "bien", "failure": "mal", "cancelled": "mal"}.get(
            entorno.get("RESULTADO_" + nombre), "no ejecutado")

    filas = [("Trabajo del agente", job("TRABAJAR")), ("Subir los cambios", job("SUBIR"))]
    aviso = None
    if entorno.get("SOLO_MD") == "true":
        aviso = "No hace falta comprobar nada: solo han cambiado ficheros `.md`, o ninguno."
    elif entorno.get("HAY_JUSTFILE") == "false":
        aviso = "Sin comprobar: el proyecto no tiene `justfile`."
    else:
        filas.append(("Comprobar", job("COMPROBAR")))
        filas += [(nombre, entorno.get(variable) or "no ejecutado") for nombre, variable in PASOS]
    if job("PAGES") != "no ejecutado":
        filas.append(("Publicar la web", job("PAGES")))
    lineas = ["| Paso | Resultado |", "|------|-----------|"]
    lineas += ["| {} | {} |".format(*fila) for fila in filas]
    if aviso:
        lineas += ["", aviso]
    if entorno.get("RESULTADO_GUARDAR") == "failure":
        lineas += ["", "**No se han podido guardar el gasto y los tests en el `.aplicado.json` del plan.** "
                       "El motivo está en el job `resultado`, y el gasto, en el artefacto `agent-cloud-gasto`."]

    repositorio = "{}/{}".format(entorno.get("GITHUB_SERVER_URL"), entorno.get("GITHUB_REPOSITORY"))
    ejecucion = "{}/actions/runs/{}".format(repositorio, entorno.get("GITHUB_RUN_ID"))
    enlaces = []
    sha = entorno.get("SHA") or ""
    if re.fullmatch(r"[0-9a-f]{40}", sha):
        # No dice que sea el último de la rama: guardar-resultado.py puede haber añadido otro detrás.
        enlaces.append("- Commit con el trabajo: [`{}`]({}/commit/{})".format(sha[:7], repositorio, sha))
    artefacto = entorno.get("URL_E2E") or ""
    if re.fullmatch(re.escape(ejecucion) + r"/artifacts/[0-9]+", artefacto):
        enlaces.append("- [Vídeos e informe de los tests e2e]({}) (para descargarlo hay que haber entrado en "
                       "GitHub)".format(artefacto))
    web = entorno.get("URL_PAGES") or ""
    if re.fullmatch(r"https://[A-Za-z0-9._/-]{1,300}", web):
        enlaces.append("- [Informe y vídeos en la web]({}): la página es pública y enseña siempre la última "
                       "ejecución publicada, no necesariamente esta".format(web))
    enlaces.append("- [Ejecución]({})".format(ejecucion))
    return "\n".join(lineas + [""] + enlaces) + "\n"


# De aquí en adelante, lo que habla con GitHub.


def _avisar(mensaje):
    print("progreso: " + mensaje, flush=True)


def _fichero(nombre):
    return os.path.join(os.environ["RUNNER_TEMP"], "progreso." + nombre)


def _guardar(estado):
    provisional = _fichero("json.nuevo")
    with open(provisional, "w", encoding="utf-8") as fichero:
        json.dump(estado, fichero)
    os.replace(provisional, _fichero("json"))


def _cargar():
    """Lo que ha apuntado empezar, o None si no hay progreso que enseñar."""
    try:
        with open(_fichero("json"), encoding="utf-8") as fichero:
            return json.load(fichero)
    except FileNotFoundError:
        return None


def _intervalo():
    try:
        segundos = float(os.environ.get("INTERVALO_PROGRESO") or INTERVALO)
    except ValueError:
        return INTERVALO
    return segundos if 0 < segundos <= 3600 else INTERVALO


def _gh(metodo, ruta, texto=None):
    """Lee un comentario o, con texto, lo manda. Devuelve la respuesta, o None si ha fallado."""
    argumentos = ["gh", "api", "--method", metodo, ruta]
    entrada = None
    if texto is not None:
        argumentos += ["--input", "-"]
        entrada = json.dumps({"body": texto}).encode()
    try:
        orden = subprocess.run(argumentos, input=entrada, capture_output=True, timeout=PLAZO_GH)
        if orden.returncode == 0:
            return json.loads(orden.stdout)
        error = orden.stderr.decode(errors="replace").strip().split("\n")[0][:200]
    except (OSError, ValueError, subprocess.TimeoutExpired) as excepcion:
        error = type(excepcion).__name__
    _avisar("gh ha fallado ({} {}): {}".format(metodo, ruta, error))
    return None


def _recortar(texto, url):
    """El texto, sin las últimas líneas si no cabe en un comentario."""
    maximo = MAXIMO_COMENTARIO - MARGEN
    if len(texto) <= maximo:
        return texto
    cola = "\n\n_La lista no cabe entera en un comentario._\n"
    if url:
        cola += "\n[Ver la ejecución]({})\n".format(url)
    cabe = texto[:maximo - len(cola) + 1]
    return cabe[:cabe.rfind("\n")].rstrip() + cola


def _leer_plan_apuntado(estado):
    """Las fases del plan, [] si no hay plan o None si ahora no se pueden leer."""
    if estado["plan"] is None:
        return []
    try:
        fases = leer_plan(estado["plan"], estado["proyecto"])
    except (OSError, UnicodeError) as excepcion:
        fases = []
        _avisar("no se puede leer el plan ({})".format(type(excepcion).__name__))
    if not fases:
        # También sin ningún check: puede ser un fichero a medio escribir.
        _avisar("ahora no se ven las tareas del plan")
        return None
    return fases


def _actualizar(estado, terminado):
    """Crea o edita el comentario si hace falta. Devuelve si ha quedado al día."""
    fases = _leer_plan_apuntado(estado)
    if fases is None:
        return False
    texto = texto_progreso(fases, terminado, estado["url"], estado["situacion"], estado["quien"],
                           estado["rama"])
    texto = _recortar(texto, estado["url"])
    if texto == estado["texto"]:
        return True

    comentarios = "repos/{}/issues".format(estado["repositorio"])
    if estado["id"] is None:
        respuesta = _gh("POST", "{}/{}/comments".format(comentarios, estado["issue"]), texto)
        identificador = respuesta.get("id") if isinstance(respuesta, dict) else None
        if not isinstance(identificador, int):
            return False
        estado["id"] = identificador
        _avisar("comentario creado")
    elif _gh("PATCH", "{}/comments/{}".format(comentarios, estado["id"]), texto) is None:
        # No se sabe qué ha quedado en GitHub: la próxima vez se edita seguro.
        estado["texto"] = None
        _guardar(estado)
        return False
    else:
        _avisar("comentario actualizado")
    estado["texto"] = texto
    _guardar(estado)
    return True


def empezar():
    # Fuera lo que haya de antes: sin progreso.json, las otras dos órdenes no hacen nada.
    for nombre in ("json", "parar"):
        if os.path.exists(_fichero(nombre)):
            os.remove(_fichero(nombre))

    with open(os.environ["FICHERO_PROMPT"], encoding="utf-8", errors="replace") as fichero:
        prompt = fichero.read()
    proyecto = os.path.abspath(os.environ["CARPETA_PROYECTO"])
    entero, es_fase = plan_pedido(prompt, proyecto)
    _escribir_salidas({"plan": entero, "fase": "true" if es_fase else "false"})

    issue = os.environ.get("NUMERO_ISSUE", "").strip()
    repositorio = os.environ.get("GITHUB_REPOSITORY", "")
    if not issue.isdecimal() or not repositorio:
        _avisar("sin issue no hay comentario")
        return
    plan = buscar_plan(prompt, proyecto)
    if plan is None:
        _avisar("no hay plan: el comentario va sin tareas")

    servidor = os.environ.get("GITHUB_SERVER_URL")
    ejecucion = os.environ.get("GITHUB_RUN_ID")
    url = None
    if servidor and ejecucion:
        url = "{}/{}/actions/runs/{}".format(servidor, repositorio, ejecucion)
    quien = quien_trabaja(os.environ.get("AGENTE", ""), os.environ.get("MODELO", ""))
    estado = {"repositorio": repositorio, "issue": issue, "plan": plan, "proyecto": proyecto,
              "url": url, "id": None, "texto": None, "situacion": "en marcha", "quien": quien,
              "rama": os.environ.get("RAMA", "")}
    _guardar(estado)
    # Si no se puede crear ahora, lo intentan vigilar y acabar.
    _actualizar(estado, False)


def vigilar():
    if _cargar() is None:
        return
    # El cerrojo se tiene mientras vive el proceso: así sabe acabar cuándo ha terminado.
    with open(_fichero("cerrojo"), "a+") as cerrojo:
        fcntl.flock(cerrojo, fcntl.LOCK_EX)
        cerrojo.truncate(0)
        cerrojo.write(str(os.getpid()))
        cerrojo.flush()
        intervalo = _intervalo()
        while not os.path.exists(_fichero("parar")):
            try:
                estado = _cargar()
                if estado is None:
                    return
                if estado["situacion"] != "trabajando":
                    estado["situacion"] = "trabajando"
                    _guardar(estado)
                _actualizar(estado, False)
            except Exception as excepcion:  # una vuelta mala no para al vigilante
                _avisar("error inesperado ({})".format(type(excepcion).__name__))
            siguiente = time.monotonic() + intervalo
            while time.monotonic() < siguiente and not os.path.exists(_fichero("parar")):
                time.sleep(min(0.2, intervalo))


def _esperar_al_vigilante(cerrojo):
    """Toma el cerrojo. Si el vigilante no lo suelta a tiempo, lo mata."""
    plazo = time.monotonic() + PLAZO_VIGILANTE
    while True:
        try:
            fcntl.flock(cerrojo, fcntl.LOCK_EX | fcntl.LOCK_NB)
            return
        except BlockingIOError:
            if time.monotonic() > plazo:
                break
            time.sleep(0.05)
    _avisar("el vigilante no para: se le mata")
    cerrojo.seek(0)
    pid = cerrojo.read().strip()
    if pid.isdecimal() and int(pid) > 1:
        os.kill(int(pid), signal.SIGKILL)
    fcntl.flock(cerrojo, fcntl.LOCK_EX)


def acabar():
    if _cargar() is None:
        return
    with open(_fichero("parar"), "w"):
        pass
    # Con el cerrojo tomado, ninguna edición atrasada puede pisar la última.
    with open(_fichero("cerrojo"), "a+") as cerrojo:
        _esperar_al_vigilante(cerrojo)
        estado = _cargar()
        al_dia = _insistir(lambda: _actualizar(estado, True))
        if not al_dia:
            _avisar("el comentario se queda sin la última actualización")
        _escribir_salidas({"id-comentario": "" if estado["id"] is None else estado["id"]})


def _insistir(intentar):
    """Lo intenta hasta INTENTOS veces. Devuelve si alguna ha salido bien."""
    for intento in range(INTENTOS):
        if intento:
            time.sleep(min(_intervalo(), 5))
        if intentar():
            return True
    return False


def _escribir_salidas(salidas):
    ruta = os.environ.get("GITHUB_OUTPUT")
    if ruta:
        with open(ruta, "a", encoding="utf-8") as fichero:
            fichero.writelines("{}={}\n".format(*salida) for salida in salidas.items())


def cambiar_estado(situacion):
    linea = "**Estado:** " + situacion
    _editar(lambda texto: LINEA_ESTADO.sub(linea, texto, count=1), "estado: " + situacion)


def anotar_corte(cual):
    aviso = CORTES[cual]
    _editar(lambda texto: texto if aviso in texto else
            LINEA_ESTADO.sub(lambda estado: estado[0] + "\n" + aviso, texto, count=1), "se ha cortado")


def poner_resultado():
    resultado = texto_resultado(os.environ)
    resumen = os.environ.get("GITHUB_STEP_SUMMARY")
    if resumen:
        with open(resumen, "a", encoding="utf-8") as fichero:
            fichero.write("## Resultado\n\n" + resultado)

    def cambiar(texto):
        texto = LINEA_ESTADO.sub("**Estado:** terminado", texto, count=1)
        return "{}\n\n{}\n**Resultado**\n\n{}".format(
            texto.split(MARCA_RESULTADO)[0].rstrip(), MARCA_RESULTADO, resultado)

    _editar(cambiar, "resultado")


def _editar(cambiar, mensaje):
    """Cambia el texto del comentario $ID_COMENTARIO, que tiene que tener la línea del estado."""
    identificador = os.environ.get("ID_COMENTARIO", "").strip()
    if not identificador.isdecimal():
        _avisar("sin el id del comentario no hay estado que cambiar")
        return
    ruta = "repos/{}/issues/comments/{}".format(os.environ["GITHUB_REPOSITORY"], identificador)

    def intentar():
        respuesta = _gh("GET", ruta)
        texto = respuesta.get("body") if isinstance(respuesta, dict) else None
        if not isinstance(texto, str):
            return False
        if not LINEA_ESTADO.search(texto):
            _avisar("el comentario no tiene estado: no se toca")
            return True
        nuevo = cambiar(texto)
        if nuevo != texto and _gh("PATCH", ruta, nuevo) is None:
            return False
        _avisar(mensaje)
        return True

    if not _insistir(intentar):
        _avisar("el comentario se queda sin el cambio")


def main(argumentos):
    ordenes = {"empezar": empezar, "vigilar": vigilar, "acabar": acabar,
               "resultado": poner_resultado}
    if len(argumentos) == 1 and argumentos[0] in ordenes:
        orden = ordenes[argumentos[0]]
    elif len(argumentos) == 2 and argumentos[0] == "estado" and argumentos[1] in ESTADOS:
        def orden():
            cambiar_estado(argumentos[1])
    elif len(argumentos) == 2 and argumentos[0] == "cortado" and argumentos[1] in CORTES:
        def orden():
            anotar_corte(argumentos[1])
    else:
        print('Uso: progreso.py empezar|vigilar|acabar\n     progreso.py estado "{}"\n     progreso.py cortado {}\n     progreso.py resultado'
              .format("|".join(ESTADOS), "|".join(CORTES)), file=sys.stderr)
        return 2
    try:
        orden()
    except Exception as excepcion:  # sin la traza ni el mensaje, que pueden llevar algo del prompt
        _avisar("{} no ha podido ({})".format(argumentos[0], type(excepcion).__name__))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
