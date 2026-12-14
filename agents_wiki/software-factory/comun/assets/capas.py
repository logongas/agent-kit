#!/usr/bin/env python3
"""Genera capas.svg, el diagrama de las cinco capas del Engine con lo que importa cada paquete.

Las primitivas van aparte, en una columna a la derecha, con una sola flecha por cada capa que las usa
(rotulada con las que usa): casi todo el Engine puede usarlas y una flecha por paquete lo llenaba todo.

Uso: python3 capas.py > capas.svg
Está en un script y no en Graphviz porque dot apilaba las capas una al lado de otra.

DEPS son los imports del código de producción de cada paquete (sin las pruebas), tal como salen de
los `import` de los .go de /software-factory/engine/internal/. Si cambian, se cambian aquí.
"""

import textwrap

CAPAS = [
    # (número, título, carpeta, colores (relleno, borde, texto), paquetes de izquierda a derecha)
    (5, "SoftwareFactory", "factory/", ("#fde2cf", "#d9772b", "#8a3f0a"), ["factory"]),
    (4, "Managers", "managers/", ("#f3e1f5", "#9b4fa6", "#5b2266"), ["sandboxes", "infra", "workspace", "issues"]),
    (3, "Protocolos", "protocolos/", ("#dcebfa", "#3a78c2", "#174a85"), ["telemetry", "config", "brain", "agent", "comment"]),
    (2, "Integraciones", "integraciones/", ("#fdf3c8", "#c9a227", "#6b5400"), ["agentsandbox", "gitmanager", "git", "github"]),
]
# Las primitivas, en una columna a la derecha. (número, título, carpeta, colores, paquetes de arriba a abajo)
PRIMITIVAS = (1, "Primitivas", "primitivas/", ("#dff3e0", "#3f9a48", "#1f5e26"), ["lock", "proc", "secret", "logging"])
DE_PRIMITIVA = {
    "lock": "cerrojos de la máquina",
    "proc": "lanzar órdenes del host",
    "secret": "un valor que no se imprime",
    "logging": "el log del Engine",
}
SUBTITULO = {
    5: "la propia SF: bucle, vuelta, fases, respuesta, cierre, fallos y tope",
    4: "dan a la SF el issue, el clon y las VM de los agentes en términos de la fábrica",
    3: "formatos y contratos de la SF, sin I/O externo",
    2: "un cliente por herramienta o servicio externo, sin saber nada de la SF",
    1: "lo más bajo: procesos, cerrojos, log y el secreto. Cualquier capa las puede usar",
}

# Lo que importa cada paquete (producción). El que no sale no importa nada del Engine.
DEPS = {
    "factory": ["issues", "workspace", "sandboxes", "infra", "agent", "brain", "comment", "config",
                "telemetry"],
    "issues": ["infra", "github", "brain", "comment"],
    "workspace": ["infra", "git", "gitmanager", "brain", "comment"],
    "sandboxes": ["agentsandbox", "gitmanager", "github"],
    "infra": ["agentsandbox", "git", "gitmanager", "github"],
    "config": ["git", "github", "secret"],
    "brain": ["agent"],
    "comment": ["agent"],
    "git": ["proc", "secret"],
    "github": ["proc", "secret"],
    "gitmanager": ["proc", "secret"],
    "agentsandbox": ["proc"],
}
CMD_IMPORTA = ("factory, issues, workspace, sandboxes, infra, agentsandbox, git, github, lock, logging, proc, "
               "brain, comment, config")

W, X0, X1 = 1530, 90, 1130
CX0, CX1 = 1290, 1490  # la columna de las primitivas
ALTO_CAPA, HUECO = 142, 70
Y0 = 150
BOX_W, BOX_H, BOX_GAP = 130, 66, 18
BOX_Y = 66  # de la caja dentro de su capa
ANCHO = {"factory": 620}  # los paquetes que no miden BOX_W
DESC = {}  # el texto de las cajas de las primitivas, en vez de «importa: …»

out = []
add = out.append
alto = Y0 + len(CAPAS) * (ALTO_CAPA + HUECO) - 10
add(f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{alto}" viewBox="0 0 {W} {alto}" '
    'font-family="Helvetica, Arial, sans-serif">')
add('<rect width="100%" height="100%" fill="#ffffff"/>')
add(f'<text x="{W // 2}" y="34" text-anchor="middle" font-size="22" font-weight="bold" fill="#222">'
    'Capas del Engine de la Software Factory</text>')
add(f'<text x="{W // 2}" y="58" text-anchor="middle" font-size="14" fill="#555">'
    'Cada capa importa de cualquiera de las de debajo (no estricto) y nunca de las de encima. '
    'Las flechas son imports de producción: van del que importa al importado. '
    'Hacia las primitivas va una por capa, con las que usa.</text>')

# cmd, fuera de las capas
add(f'<rect x="{W // 2 - 420}" y="74" width="840" height="50" rx="8" fill="#eeeeee" stroke="#888" stroke-width="1.5"/>')
add(f'<text x="{W // 2}" y="94" text-anchor="middle" font-size="14" fill="#333">'
    'cmd/software-factory · fuera de las capas: crea y conecta todo, nadie lo importa</text>')
add(f'<text x="{W // 2}" y="113" text-anchor="middle" font-size="12" fill="#555">'
    f'importa: {CMD_IMPORTA}</text>')

# posiciones de las cajas
caja = {}   # paquete -> (x, y, color del borde)
capa_de = {p: 1 for p in PRIMITIVAS[4]}
for i, (num, titulo, carpeta, (fondo, borde, texto), paquetes) in enumerate(CAPAS):
    y = Y0 + i * (ALTO_CAPA + HUECO)
    total = sum(ANCHO.get(p, BOX_W) for p in paquetes) + (len(paquetes) - 1) * BOX_GAP
    bx = X0 + (X1 - X0 - total) / 2
    for p in paquetes:
        caja[p] = (bx, y + BOX_Y, borde)
        capa_de[p] = num
        bx += ANCHO.get(p, BOX_W) + BOX_GAP

# 1) fondos de las capas. Los rótulos se dibujan al final, con un borde del color del fondo,
# para que las flechas no los tapen.
rotulos = []
HALO = {c[0]: f'stroke="{c[3][0]}" stroke-width="4" paint-order="stroke"' for c in CAPAS}
for i, (num, titulo, carpeta, (fondo, borde, texto), paquetes) in enumerate(CAPAS):
    y = Y0 + i * (ALTO_CAPA + HUECO)
    add(f'<rect x="{X0}" y="{y}" width="{X1 - X0}" height="{ALTO_CAPA}" rx="12" fill="{fondo}" stroke="{borde}" stroke-width="2"/>')
    rotulos.append(f'<text x="{X0 + 16}" y="{y + 24}" font-size="16" font-weight="bold" fill="{texto}" {HALO[num]}>'
                   f'Capa {num} · {titulo}</text>')
    rotulos.append(f'<text x="{X0 + 16}" y="{y + 44}" font-size="13" fill="#444" {HALO[num]}>{carpeta} · {SUBTITULO[num]}</text>')

# 2) flechas entre paquetes de capas distintas. Cada caja reparte sus salidas (por abajo) y sus
# entradas (por arriba) a lo largo del lado, ordenadas por la x del otro extremo, para que no se pisen.
salen = {p: [] for p in caja}
entran = {p: [] for p in caja}
EN_PRIMITIVAS = set(PRIMITIVAS[4])
for origen, destinos in DEPS.items():
    for d in destinos:
        if capa_de[origen] != capa_de[d] and d not in EN_PRIMITIVAS:
            salen[origen].append(d)
            entran[d].append(origen)


def reparto(p, otros):
    """La x, en el lado de la caja p, de la flecha que la une con cada uno de otros."""
    x = caja[p][0]
    otros = sorted(otros, key=lambda o: caja[o][0])
    n = len(otros)
    ancho = ANCHO.get(p, BOX_W)
    margen = 14
    paso = (ancho - 2 * margen) / max(n - 1, 1)
    return {o: x + (ancho / 2 if n == 1 else margen + k * paso) for k, o in enumerate(otros)}


x_sale = {p: reparto(p, salen[p]) for p in caja}
x_entra = {p: reparto(p, entran[p]) for p in caja}

for origen, destinos in DEPS.items():
    yo, color = caja[origen][1], caja[origen][2]
    for d in destinos:
        if capa_de[origen] == capa_de[d] or d in EN_PRIMITIVAS:
            continue
        yd = caja[d][1]
        x1, y1 = x_sale[origen][d], yo + BOX_H
        x2, y2 = x_entra[d][origen], yd
        h = (y2 - y1) * 0.45
        add(f'<path d="M{x1:.0f},{y1} C{x1:.0f},{y1 + h:.0f} {x2:.0f},{y2 - h:.0f} {x2:.0f},{y2 - 7}" '
            f'fill="none" stroke="{color}" stroke-width="1.3" opacity="0.7"/>')
        add(f'<polygon points="{x2 - 4:.0f},{y2 - 8} {x2 + 4:.0f},{y2 - 8} {x2:.0f},{y2 - 1}" fill="{color}" opacity="0.9"/>')

# 3) flechas dentro de una misma capa: contiguas en horizontal y, si saltan, por encima de las cajas
for origen, destinos in DEPS.items():
    for d in destinos:
        if capa_de[origen] != capa_de[d]:
            continue
        xo, yo, color = caja[origen]
        xd = caja[d][0]
        salto = round(abs(xo - xd) / (BOX_W + BOX_GAP))  # las de una capa miden todas BOX_W
        if salto == 1:
            ym = yo + BOX_H / 2
            if xd < xo:
                xa, xb, s = xo, xd + BOX_W, 1
            else:
                xa, xb, s = xo + BOX_W, xd, -1
            add(f'<line x1="{xa:.0f}" y1="{ym:.0f}" x2="{xb + 8 * s:.0f}" y2="{ym:.0f}" stroke="{color}" stroke-width="1.6"/>')
            add(f'<polygon points="{xb + 9 * s:.0f},{ym - 4:.0f} {xb + 9 * s:.0f},{ym + 4:.0f} {xb:.0f},{ym:.0f}" fill="{color}"/>')
        else:
            x1, x2 = xo + BOX_W / 2, xd + BOX_W / 2
            alto_arco = 16 * salto + 6
            add(f'<path d="M{x1:.0f},{yo} C{x1:.0f},{yo - alto_arco} {x2:.0f},{yo - alto_arco} {x2:.0f},{yo - 7}" '
                f'fill="none" stroke="{color}" stroke-width="1.6"/>')
            add(f'<polygon points="{x2 - 4:.0f},{yo - 8} {x2 + 4:.0f},{yo - 8} {x2:.0f},{yo - 1}" fill="{color}"/>')

# 3b) las primitivas: una columna a la derecha, y una flecha por cada capa que las usa, rotulada con las
# que usa. cmd las usa también, pero va fuera de las capas y lo dice su rótulo.
num, titulo, carpeta, (fondo, borde, texto), paquetes = PRIMITIVAS
col_y0, col_y1 = Y0, Y0 + len(CAPAS) * (ALTO_CAPA + HUECO) - HUECO
add(f'<rect x="{CX0}" y="{col_y0}" width="{CX1 - CX0}" height="{col_y1 - col_y0}" rx="12" fill="{fondo}" '
    f'stroke="{borde}" stroke-width="2"/>')
halo = f'stroke="{fondo}" stroke-width="4" paint-order="stroke"'
rotulos.append(f'<text x="{CX0 + 16}" y="{col_y0 + 24}" font-size="16" font-weight="bold" fill="{texto}" {halo}>'
               f'Capa {num} · {titulo}</text>')
for k, linea in enumerate(textwrap.wrap(f"{carpeta} · {SUBTITULO[num]}", 30)):
    rotulos.append(f'<text x="{CX0 + 16}" y="{col_y0 + 44 + 15 * k}" font-size="13" fill="#444" {halo}>{linea}</text>')
PRIM_W, PRIM_H = CX1 - CX0 - 32, 66
for k, p in enumerate(paquetes):
    x, y = CX0 + 16, col_y0 + 150 + k * 140
    caja[p] = (x, y, borde)
    quien = [titulo_c for (_n, titulo_c, _c, _col, paquetes_c) in CAPAS if any(p in DEPS.get(q, []) for q in paquetes_c)]
    if p in CMD_IMPORTA.split(", "):
        quien.append("cmd")
    ANCHO[p] = PRIM_W
    DESC[p] = [DE_PRIMITIVA[p], "la usa: " + (", ".join(quien) or "nadie")]

for n, t, c, (fondo_c, borde_c, texto_c), paquetes_c in CAPAS:
    usadas = [p for p in paquetes if any(p in DEPS.get(q, []) for q in paquetes_c)]
    if not usadas:
        continue
    i = [c_[0] for c_ in CAPAS].index(n)
    ym = Y0 + i * (ALTO_CAPA + HUECO) + ALTO_CAPA / 2
    add(f'<line x1="{X1}" y1="{ym:.0f}" x2="{CX0 - 9}" y2="{ym:.0f}" stroke="{borde_c}" stroke-width="2.2"/>')
    add(f'<polygon points="{CX0 - 10},{ym - 5:.0f} {CX0 - 10},{ym + 5:.0f} {CX0 - 1},{ym:.0f}" fill="{borde_c}"/>')
    add(f'<text x="{(X1 + CX0) // 2}" y="{ym - 8:.0f}" text-anchor="middle" font-size="13" font-weight="bold" '
        f'fill="{texto_c}">{", ".join(usadas)}</text>')

# 4) las cajas de los paquetes, encima de las flechas
for p, (x, y, borde) in caja.items():
    ancho = ANCHO.get(p, BOX_W)
    add(f'<rect x="{x:.0f}" y="{y}" width="{ancho}" height="{BOX_H}" rx="8" fill="#ffffff" stroke="{borde}" stroke-width="1.5"/>')
    add(f'<text x="{x + ancho / 2:.0f}" y="{y + 18}" text-anchor="middle" font-size="15" font-weight="bold" fill="#222">{p}</text>')
    if p in DESC:
        lineas = [l for t in DESC[p] for l in textwrap.wrap(t, int((ancho - 12) / 5.3))]
    else:
        lineas = textwrap.wrap("importa: " + ", ".join(DEPS[p]), int((ancho - 12) / 5.3)) if p in DEPS else ["no importa nada"]
    for k, linea in enumerate(lineas):
        add(f'<text x="{x + ancho / 2:.0f}" y="{y + 33 + 12 * k}" text-anchor="middle" font-size="10" fill="#555">{linea}</text>')
add("\n".join(rotulos))

# flecha larga a la izquierda: puede importar de todo lo de debajo
yt, yb = Y0 + 10, Y0 + len(CAPAS) * (ALTO_CAPA + HUECO) - HUECO - 10
add(f'<polyline points="48,{yt} 48,{yb - 9}" fill="none" stroke="#444" stroke-width="1.8"/>')
add(f'<polygon points="42,{yb - 10} 54,{yb - 10} 48,{yb}" fill="#444"/>')
add(f'<text transform="translate(34,{(yt + yb) // 2}) rotate(-90)" text-anchor="middle" font-size="13" fill="#555">'
    'importa de las capas de debajo</text>')

# fakes, fuera de las capas
y = Y0 + len(CAPAS) * (ALTO_CAPA + HUECO) - HUECO + 14
add(f'<rect x="{W // 2 - 380}" y="{y}" width="760" height="28" rx="8" fill="#eeeeee" stroke="#888" stroke-width="1.5"/>')
add(f'<text x="{W // 2}" y="{y + 19}" text-anchor="middle" font-size="13" fill="#333">'
    'fakes · fuera de las capas: solo los importan los *_test.go (importan agentsandbox, github, proc, comment, sandboxes)</text>')
add('</svg>')
print("\n".join(out))
