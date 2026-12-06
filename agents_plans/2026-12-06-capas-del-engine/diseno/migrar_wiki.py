#!/usr/bin/env python3
"""Fase 1 del plan de capas: reparte el ADR.md de la SF y reescribe citas y enlaces.

Se lanza una sola vez, cuando las páginas ya están movidas y partidas en sus carpetas nuevas
(comun, primitivas, integraciones, protocolos, managers, factory) y las páginas viejas planas ya no
existen. Hace, con una sola pasada de re.sub por cada cosa para que las sustituciones no se pisen:

1. Parte `ADR.md` (el viejo, que se pasa con --adr) por `^## ADR-` y escribe cada sección en el
   `ADR.md` de su carpeta con el número nuevo (dos cifras), con su frontmatter y su título.
2. Reescribe cada `ADR-NN` de las páginas nuevas, de los ADR repartidos y de los .go:
   - misma carpeta: `ADR-MM`;
   - otra carpeta: ``ADR-MM de `<carpeta>/ADR.md` ``;
   - en los .go: `ADR-MM de agents_wiki/software-factory/<carpeta>/ADR.md`.
3. Reescribe los enlaces `[texto](pagina-vieja.md#ancla)` a las páginas viejas planas con el árbol nuevo,
   buscando el ancla en los encabezados de las páginas nuevas.
4. Informa de todo lo que no puede resolver.

Uso: migrar_wiki.py [--aplicar]   (sin --aplicar solo informa)
"""

import argparse
import os
import re
import sys
import unicodedata

REPO = "/home/logongas/Documentos/desarrollo/agent-kit"
W = f"{REPO}/agents_wiki/software-factory"
GO_ROOT = f"{REPO}/software-factory/engine"
TSV = os.path.join(os.path.dirname(os.path.abspath(__file__)), "renumeracion.tsv")
VIEJO_ADR = os.environ.get("ADR_VIEJO", "/tmp/ADR-viejo.md")  # git show HEAD:agents_wiki/software-factory/ADR.md

CAPAS = ["comun", "primitivas", "integraciones", "protocolos", "managers", "factory"]

# Páginas viejas planas -> páginas nuevas que pueden contener sus anclas (la primera es la de destino
# de un enlace sin ancla).
FAMILIAS = {
    "factory.md": ["factory/bucle/bucle-y-vuelta.md", "factory/bucle/*", "managers/*/*"],
    "sandbox.md": ["integraciones/sbx/sbx.md", "integraciones/sbx/*", "managers/sandboxes/sandboxes.md"],
    "github.md": ["integraciones/github/github.md", "integraciones/github/*", "factory/main-y-e2e.md"],
    "brain.md": ["protocolos/brain/brain.md", "protocolos/brain/*"],
    "agent.md": ["protocolos/agent/agent.md", "protocolos/agent/*", "integraciones/claude/claude.md"],
    "configuracion.md": ["protocolos/config/configuracion.md", "primitivas/secret/secret.md"],
    "compilar-y-probar.md": [
        "comun/compilar-y-probar.md",
        "factory/banco-de-skills/*",
        "factory/main-y-e2e.md",
    ],
    "proc.md": ["primitivas/proc/proc.md"],
    "lock.md": ["primitivas/lock/lock.md"],
    "log.md": ["primitivas/logging/log.md"],
    "git.md": ["integraciones/git/git.md"],
    "comment.md": ["protocolos/comment/comment.md"],
    "telemetry.md": ["protocolos/telemetry/telemetry.md"],
    "formato-telemetria.md": ["protocolos/telemetry/formato-telemetria.md"],
    "entorno.md": ["comun/entorno.md"],
    "arquitectura.md": ["comun/arquitectura.md"],
}

# Descripción y título del ADR.md de cada carpeta.
DESCRIPCIONES = {
    "comun": ("Decisiones comunes del Engine",
              "Por qué el módulo Go, el linter y las capas del Engine son como son y qué se descartó, decisión a decisión."),
    "primitivas/secret": ("Decisiones de secret",
                          "Por qué el token se oculta en todas las formas de volcarlo y qué se descartó."),
    "primitivas/logging": ("Decisiones del log",
                           "Por qué el log escribe, escapa y rota como lo hace y qué se descartó."),
    "primitivas/lock": ("Decisiones de lock",
                        "Por qué los cerrojos flock se crean y se cogen como se hace y qué se descartó."),
    "integraciones/git": ("Decisiones del cliente de git",
                          "Por qué el git del Engine lanza, clasifica errores y deshace merges como lo hace y qué se descartó."),
    "integraciones/github": ("Decisiones del cliente de GitHub",
                             "Por qué el cliente de GitHub clasifica errores, pagina, crea el tablero y se prueba como lo hace y qué se descartó."),
    "integraciones/sbx": ("Decisiones del cliente de sbx",
                          "Por qué el cliente de sbx y docker lanza, falla y se limita como lo hace y qué se descartó."),
    "integraciones/claude": ("Decisiones del cliente de claude",
                             "Por qué se lee la salida de claude -p como se lee (cuota agotada, créditos, campos con otro tipo) y qué se descartó."),
    "protocolos/agent": ("Decisiones del contrato con los agentes",
                         "Por qué los esquemas JSON de los agentes y sus structs son como son y qué se descartó."),
    "protocolos/brain": ("Decisiones del Brain",
                         "Por qué el Brain se valida, se identifica por slug y se empaqueta como se hace y qué se descartó."),
    "protocolos/telemetry": ("Decisiones de la telemetría",
                             "Por qué telemetria.jsonl se escribe, se lee y se resume como se hace y qué se descartó."),
    "protocolos/comment": ("Decisiones de los comentarios de la fábrica",
                           "Por qué los comentarios de la fábrica se leen, se sanean y se recortan como se hace y qué se descartó."),
    "managers/infra": ("Decisiones de infra",
                       "Por qué los reintentos y el backoff de infraestructura son como son y qué se descartó."),
    "managers/workspace": ("Decisiones del workspace",
                           "Por qué el clon, la rama de desarrollo y la fusión se tratan como se hace y qué se descartó."),
    "managers/issues": ("Decisiones de issues",
                        "Por qué el tablero, las tarjetas y los comentarios del issue se escriben como se hace y qué se descartó."),
    "managers/sandboxes": ("Decisiones de sandboxes",
                           "Por qué los sandboxes de la fábrica se nombran, se preparan y se limpian como se hace y qué se descartó."),
    "factory": ("Decisiones de la fábrica",
                "Por qué main devuelve el código de salida como lo hace y cómo se prueba la e2e del Engine, y qué se descartó."),
    "factory/bucle": ("Decisiones del bucle y la vuelta",
                      "Por qué el bucle, la vuelta, las sesiones, la red de seguridad, la respuesta y el cierre de la fábrica son como son y qué se descartó."),
    "factory/banco-de-skills": ("Decisiones del banco de skills",
                                "Por qué el banco de pruebas de los skills se monta como se monta y qué se descartó."),
}

NUEVO_ADR = """## ADR-{n:02d} · El Engine tiene cinco capas no estrictas

**Contexto:** todos los paquetes estaban al mismo nivel y factory mezclaba la SF con la gestión
del issue, el clon, los sandboxes y los reintentos.
**Decisión:** cinco capas: Primitivas, Integraciones, Protocolos, Managers y SoftwareFactory, cada
una en su carpeta de engine/internal/. Cada capa importa de cualquiera de las de debajo y nunca
de las de encima; cmd está fuera y nadie lo importa. Lo vigilan depguard y una prueba con go list.
**Alternativas descartadas:** capas estrictas (cada una solo usa la de justo debajo): con git,
github y sbx en Integraciones, las capas de encima repetirían 63 métodos (git.Repo 24,
sandbox.Sandboxes 21, github.Client 18) y unos 35 tipos y errores solo para pasarlos. Tres capas
(util, lib, factory): util mezclaba primitivas del sistema con clientes de herramientas.
**Consecuencias:** factory puede usar tipos y errores de Integraciones, pero lo que hace con el
issue, el clon y los sandboxes pasa por su manager. Un paquete nuevo va en la carpeta de su capa
y en la tabla de la prueba de arquitectura.
"""

avisos = []


def aviso(msg):
    avisos.append(msg)


def leer_tsv():
    mapa = {}  # viejo -> (carpeta, nuevo) o None si se elimina
    nuevo_comun = None
    with open(TSV, encoding="utf-8") as f:
        next(f)
        for linea in f:
            c = linea.rstrip("\n").split("\t")
            if c[0] == "nuevo":
                nuevo_comun = int(c[2])
            elif c[1] == "-":
                mapa[int(c[0])] = None
            else:
                mapa[int(c[0])] = (c[1], int(c[2]))
    return mapa, nuevo_comun


def slug(titulo):
    """Ancla de GitHub de un encabezado."""
    t = titulo.strip().lower()
    t = re.sub(r"[^\w\- ]", "", t, flags=re.UNICODE)
    return t.replace(" ", "-")


def anclas_de(texto):
    res = set()
    cuenta = {}
    en_valla = False
    for linea in texto.split("\n"):
        if re.match(r"^\s*(```|~~~)", linea):
            en_valla = not en_valla
        if en_valla:
            continue
        m = re.match(r"^#{1,6}\s+(.*?)\s*#*\s*$", linea)
        if m:
            s = slug(m.group(1))
            n = cuenta.get(s, 0)
            cuenta[s] = n + 1
            res.add(s if n == 0 else f"{s}-{n}")
    return res


def paginas_nuevas():
    res = []
    for capa in CAPAS:
        for raiz, _, ficheros in os.walk(os.path.join(W, capa)):
            for f in ficheros:
                if f.endswith(".md"):
                    res.append(os.path.relpath(os.path.join(raiz, f), W))
    return sorted(res)


def carpeta_de(rel):
    return os.path.dirname(rel)


def partir_adr(mapa, nuevo_comun):
    with open(VIEJO_ADR, encoding="utf-8") as f:
        texto = f.read()
    partes = re.split(r"(?m)^(?=## ADR-\d+ · )", texto)
    secciones = {}
    for p in partes[1:]:
        m = re.match(r"## ADR-(\d+) · ", p)
        secciones[int(m.group(1))] = p.rstrip("\n") + "\n"
    if sorted(secciones) != list(range(1, 157)):
        aviso(f"el ADR viejo no tiene los 156: {sorted(set(range(1, 157)) - set(secciones))}")
    por_carpeta = {}
    for viejo, destino in mapa.items():
        if destino is None:
            continue
        carpeta, nuevo = destino
        cuerpo = secciones[viejo]
        cuerpo = re.sub(r"^## ADR-\d+ · ", "## ADR-§ · ", cuerpo, count=1)
        cuerpo = reescribir_citas(cuerpo, carpeta, mapa, f"{carpeta}/ADR.md (ADR viejo {viejo:02d})")
        cuerpo = cuerpo.replace("## ADR-§ · ", f"## ADR-{nuevo:02d} · ", 1)
        por_carpeta.setdefault(carpeta, []).append((nuevo, cuerpo))
    por_carpeta["comun"].append((nuevo_comun, NUEVO_ADR.format(n=nuevo_comun)))
    return por_carpeta


def reescribir_citas(texto, carpeta, mapa, donde, modo_go=False):
    def sub(m):
        n = int(m.group(1))
        if n not in mapa:
            aviso(f"{donde}: cita a un ADR-{n} que no existe")
            return m.group(0)
        destino = mapa[n]
        if destino is None:
            aviso(f"{donde}: cita a ADR-{n}, que se ha eliminado del reparto")
            return m.group(0)
        c, nuevo = destino
        if modo_go:
            return f"ADR-{nuevo:02d} de agents_wiki/software-factory/{c}/ADR.md"
        if c == carpeta:
            return f"ADR-{nuevo:02d}"
        return f"ADR-{nuevo:02d} de `{c}/ADR.md`"

    return re.sub(r"ADR-(\d+)", sub, texto)


def buscar_pagina(patron, paginas):
    """Páginas nuevas que casan con un patrón de FAMILIAS (con un * por tramo)."""
    if "*" not in patron:
        return [patron] if patron in paginas else []
    rx = re.compile("^" + re.escape(patron).replace(r"\*", "[^/]+") + "$")
    return [p for p in paginas if rx.match(p)]


def reescribir_enlaces(texto, rel, paginas, anclas, adr_carpetas):
    carpeta = carpeta_de(rel)

    def a_ruta(destino, ancla):
        if destino == rel:
            return f"#{ancla}" if ancla else os.path.basename(rel)
        ruta = os.path.relpath(os.path.join(W, destino), os.path.join(W, carpeta))
        return ruta + (f"#{ancla}" if ancla else "")

    def sub(m):
        texto_enlace, nombre, ancla = m.group(1), m.group(2), m.group(3)
        if nombre == "ADR.md":
            if carpeta not in adr_carpetas:
                aviso(f"{rel}: enlaza a ADR.md pero su carpeta no tiene")
                return m.group(0)
            return f"[{texto_enlace}](ADR.md{('#' + ancla) if ancla else ''})"
        familia = FAMILIAS.get(nombre)
        if familia is None:
            return m.group(0)
        candidatas = []
        for patron in familia:
            for p in buscar_pagina(patron, paginas):
                if p not in candidatas:
                    candidatas.append(p)
        if not ancla:
            destino = candidatas[0] if candidatas else None
            if destino is None or destino not in paginas:
                aviso(f"{rel}: enlace a {nombre} sin destino")
                return m.group(0)
            return f"[{texto_enlace}]({a_ruta(destino, None)})"
        if rel in candidatas and ancla in anclas[rel]:
            return f"[{texto_enlace}]({a_ruta(rel, ancla)})"
        for p in candidatas:
            if ancla in anclas[p]:
                return f"[{texto_enlace}]({a_ruta(p, ancla)})"
        aviso(f"{rel}: el ancla #{ancla} de {nombre} no está en ninguna página nueva")
        return m.group(0)

    # [texto](nombre.md) o [texto](nombre.md#ancla), sin `/` en el nombre.
    return re.sub(r"\[([^\]]*)\]\(([A-Za-z0-9_.-]+\.md)(?:#([^)\s]*))?\)", sub, texto)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--aplicar", action="store_true")
    args = ap.parse_args()

    mapa, nuevo_comun = leer_tsv()
    por_carpeta = partir_adr(mapa, nuevo_comun)

    # 1. ADR.md por carpeta (con citas y enlaces aún por reescribir).
    adrs = {}
    for carpeta, lista in por_carpeta.items():
        lista.sort()
        nums = [n for n, _ in lista]
        if nums != list(range(1, len(nums) + 1)):
            aviso(f"{carpeta}: numeración no correlativa {nums}")
        titulo, desc = DESCRIPCIONES[carpeta]
        cuerpo = "\n".join(c for _, c in lista)
        adrs[f"{carpeta}/ADR.md"] = (
            f"---\ndescription: {desc}\n---\n\n# {titulo}\n\n"
            "Cada decisión lleva un número `ADR-NN` correlativo que no se reutiliza.\n\n" + cuerpo
        )

    paginas = paginas_nuevas()
    textos = {}
    for p in paginas:
        with open(os.path.join(W, p), encoding="utf-8") as f:
            textos[p] = f.read()
    for p, t in adrs.items():
        if p in textos:
            aviso(f"{p} ya existe: se sobreescribe")
        textos[p] = t
    adr_carpetas = {carpeta_de(p) for p in textos if p.endswith("/ADR.md")}
    todas = sorted(textos)

    # 2. Citas (los ADR.md ya vienen reescritos, y arquitectura.md está escrita con los números nuevos).
    for p in todas:
        if p.endswith("/ADR.md") or p == "comun/arquitectura.md":
            continue
        textos[p] = reescribir_citas(textos[p], carpeta_de(p), mapa, p)

    # 3. Enlaces (los anclas se miran en el texto ya con las citas reescritas: los encabezados no las llevan).
    anclas = {p: anclas_de(t) for p, t in textos.items()}
    for p in todas:
        textos[p] = reescribir_enlaces(textos[p], p, todas, anclas, adr_carpetas)

    # 4. Comprobaciones.
    for p in todas:
        t = textos[p]
        for n in re.findall(r"ADR-1[0-9][0-9]", t):
            aviso(f"{p}: queda {n}")
        if not p.endswith(("ADR.md",)) and not t.startswith("---\ndescription:"):
            aviso(f"{p}: sin frontmatter con description")
        # Citas a un número que no existe en su destino y enlaces rotos.
        for m in re.finditer(r"ADR-(\d+) de `([^`]+)`", t):
            n, ruta = int(m.group(1)), m.group(2)
            if ruta not in textos or f"## ADR-{n:02d} " not in textos[ruta]:
                aviso(f"{p}: ADR-{n:02d} no existe en {ruta}")
        for m in re.finditer(r"\]\(([^)#\s]+\.md)(?:#([^)\s]*))?\)", t):
            destino, ancla = m.group(1), m.group(2)
            if destino.startswith("http"):
                continue
            if destino.startswith("/agents_wiki/software-factory/"):
                ruta = destino[len("/agents_wiki/software-factory/"):]
            elif destino.startswith("/"):
                continue
            else:
                ruta = os.path.normpath(os.path.join(carpeta_de(p), destino))
            if ruta not in textos:
                aviso(f"{p}: enlace roto a {destino}")
            elif ancla and ancla not in anclas.get(ruta, set()):
                aviso(f"{p}: el ancla #{ancla} no está en {ruta}")
        for m in re.finditer(r"\]\(#([^)\s]+)\)", t):
            if m.group(1) not in anclas[p]:
                aviso(f"{p}: el ancla #{m.group(1)} no está en la propia página")
        # Menciones a páginas viejas planas por texto o a planes.
        if "agents_plans" in t:
            aviso(f"{p}: menciona agents_plans")

    # 5. Código Go.
    go = []
    for raiz, _, ficheros in os.walk(GO_ROOT):
        for f in ficheros:
            if f.endswith(".go"):
                ruta = os.path.join(raiz, f)
                with open(ruta, encoding="utf-8") as fh:
                    t = fh.read()
                if "ADR-" in t:
                    nuevo = reescribir_citas(t, "", mapa, os.path.relpath(ruta, REPO), modo_go=True)
                    go.append((ruta, nuevo))

    if args.aplicar:
        for p, t in textos.items():
            ruta = os.path.join(W, p)
            os.makedirs(os.path.dirname(ruta), exist_ok=True)
            with open(ruta, "w", encoding="utf-8") as f:
                f.write(t)
        for ruta, t in go:
            with open(ruta, "w", encoding="utf-8") as f:
                f.write(t)
    print(f"{len(adrs)} ADR.md, {len(paginas)} páginas, {len(go)} ficheros .go")
    for a in avisos:
        print("AVISO:", a)
    return 1 if avisos else 0


if __name__ == "__main__":
    sys.exit(main())
