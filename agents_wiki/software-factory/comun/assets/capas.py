#!/usr/bin/env python3
"""Genera capas.svg, el diagrama de las cinco capas del Engine.

Uso: python3 capas.py > capas.svg
Está en un script y no en Graphviz porque dot apilaba las capas una al lado de otra.
"""

CAPAS = [
    # (número, título, carpeta, colores (relleno, borde, texto), paquetes)
    (5, "SoftwareFactory", "factory/", ("#fde2cf", "#d9772b", "#8a3f0a"), ["factory"]),
    (4, "Managers", "managers/", ("#f3e1f5", "#9b4fa6", "#5b2266"), ["infra", "workspace", "issues", "sandboxes"]),
    (3, "Protocolos", "protocolos/", ("#dcebfa", "#3a78c2", "#174a85"), ["config", "brain", "comment", "telemetry", "agent"]),
    (2, "Integraciones", "integraciones/", ("#fdf3c8", "#c9a227", "#6b5400"), ["git", "github", "sbx", "claude"]),
    (1, "Primitivas", "primitivas/", ("#dff3e0", "#3f9a48", "#1f5e26"), ["proc", "lock", "logging", "secret"]),
]
SUBTITULO = {
    5: "la propia SF: bucle, vuelta, fases, respuesta, cierre, fallos y tope",
    4: "dan a la SF el issue, el clon y los sandboxes en términos de la fábrica",
    3: "formatos y contratos de la SF, sin I/O externo",
    2: "un cliente por herramienta o servicio externo, sin saber nada de la SF",
    1: "lo más bajo: procesos, cerrojos, log y el secreto",
}

W, X0, X1 = 1000, 90, 940
ALTO_CAPA, HUECO = 112, 26
Y0 = 120
BOX_W, BOX_H, BOX_GAP = 128, 40, 14

out = []
add = out.append
alto = Y0 + len(CAPAS) * (ALTO_CAPA + HUECO) + 40
add(f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{alto}" viewBox="0 0 {W} {alto}" '
    'font-family="Helvetica, Arial, sans-serif">')
add('<rect width="100%" height="100%" fill="#ffffff"/>')
add(f'<text x="{W // 2}" y="34" text-anchor="middle" font-size="22" font-weight="bold" fill="#222">'
    'Capas del Engine de la Software Factory</text>')
add(f'<text x="{W // 2}" y="58" text-anchor="middle" font-size="14" fill="#555">'
    'Cada capa importa de cualquiera de las de debajo (no estricto) y nunca de las de encima.</text>')

# cmd, fuera de las capas
add(f'<rect x="{W // 2 - 270}" y="74" width="540" height="30" rx="8" fill="#eeeeee" stroke="#888" stroke-width="1.5"/>')
add(f'<text x="{W // 2}" y="94" text-anchor="middle" font-size="14" fill="#333">'
    'cmd/software-factory · fuera de las capas: crea y conecta todo, nadie lo importa</text>')

centros = {}
for i, (num, titulo, carpeta, (fondo, borde, texto), paquetes) in enumerate(CAPAS):
    y = Y0 + i * (ALTO_CAPA + HUECO)
    add(f'<rect x="{X0}" y="{y}" width="{X1 - X0}" height="{ALTO_CAPA}" rx="12" fill="{fondo}" stroke="{borde}" stroke-width="2"/>')
    add(f'<text x="{X0 + 16}" y="{y + 24}" font-size="16" font-weight="bold" fill="{texto}">'
        f'Capa {num} · {titulo}</text>')
    add(f'<text x="{X0 + 16}" y="{y + 44}" font-size="13" fill="#444">{carpeta} · {SUBTITULO[num]}</text>')
    total = len(paquetes) * BOX_W + (len(paquetes) - 1) * BOX_GAP
    bx = X0 + (X1 - X0 - total) / 2
    for p in paquetes:
        add(f'<rect x="{bx:.0f}" y="{y + 58}" width="{BOX_W}" height="{BOX_H}" rx="8" fill="#ffffff" stroke="{borde}" stroke-width="1.5"/>')
        add(f'<text x="{bx + BOX_W / 2:.0f}" y="{y + 83}" text-anchor="middle" font-size="15" fill="#222">{p}</text>')
        bx += BOX_W + BOX_GAP
    centros[num] = y
    if i > 0:
        ya = Y0 + (i - 1) * (ALTO_CAPA + HUECO) + ALTO_CAPA
        add(f'<polyline points="{W // 2},{ya + 2} {W // 2},{y - 9}" fill="none" stroke="#444" stroke-width="1.8"/>')
        add(f'<polygon points="{W // 2 - 6},{y - 10} {W // 2 + 6},{y - 10} {W // 2},{y - 1}" fill="#444"/>')

# flecha larga a la izquierda: puede importar de todo lo de debajo
yt, yb = Y0 + 10, Y0 + len(CAPAS) * (ALTO_CAPA + HUECO) - HUECO - 10
add(f'<polyline points="48,{yt} 48,{yb - 9}" fill="none" stroke="#444" stroke-width="1.8"/>')
add(f'<polygon points="42,{yb - 10} 54,{yb - 10} 48,{yb}" fill="#444"/>')
add(f'<text transform="translate(34,{(yt + yb) // 2}) rotate(-90)" text-anchor="middle" font-size="13" fill="#555">'
    'importa de las capas de debajo</text>')

# factory solo coge tipos y errores de las integraciones
add(f'<text x="{X1 - 16}" y="{centros[5] + 24}" text-anchor="end" font-size="12" fill="#8a3f0a">'
    'de Integraciones solo tipos y errores</text>')
add(f'<text x="{X1 - 16}" y="{centros[5] + 42}" text-anchor="end" font-size="12" fill="#8a3f0a">'
    '(github.Issue, git.Commit, git.ErrRejected…)</text>')

# fakes, fuera de las capas
y = Y0 + len(CAPAS) * (ALTO_CAPA + HUECO) - 10
add(f'<rect x="{W // 2 - 260}" y="{y}" width="520" height="28" rx="8" fill="#eeeeee" stroke="#888" stroke-width="1.5"/>')
add(f'<text x="{W // 2}" y="{y + 19}" text-anchor="middle" font-size="13" fill="#333">'
    'fakes · fuera de las capas: solo los importan los *_test.go</text>')
add('</svg>')
print("\n".join(out))
