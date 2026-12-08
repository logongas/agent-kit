# agent-progress

Barras de progreso a partir de los checks de ficheros markdown enlazados.
Necesita Python 3 y Rich (`pip install -r requirements.txt`).

![agent-progress con un plan al 60 %: una barra del plan, otra por cada fase, la tarea actual y el estado del agente](screenshot.png)

## Instalada

`agent-kit-install.sh` copia la app a `~/.local/share/agent-progress/app` y deja la orden
`agent-progress` en `~/.local/bin` (con `--sin-agent-progress` no lo toca). El skill global
[`do-agent-progress`](../skills/global/do-agent-progress/SKILL.md) la abre en una ventana de
terminal nueva. Tras cambiar algo aquí, `agent-kit-install.sh --solo-global` actualiza la copia.

## Desde el código

```bash
python3 progreso.py ruta/tareas.md                  # refresca cada 10 s
python3 progreso.py --refresco 3 ruta/tareas.md     # refresca cada 3 s
python3 progreso.py --panel wZ:p1 ruta/tareas.md    # vigila además al agente
```

## Aviso del agente (herdr)

Con `--panel` se pregunta a herdr (`agente.py` → `herdr agent get ID`) en cada
refresco. Sale en rojo si el agente está bloqueado (`blocked`) y en amarillo si
está parado (`idle` o `done`) y quedan tareas. El id de un panel es la variable
`HERDR_PANE_ID` dentro de él, o se ve con `herdr agent list`.

Se sale con `q` (o Ctrl+C) y lo último que se veía queda escrito en la terminal.
Funciona en Linux y macOS.

## Arquitectura

```
ficheros .md ──> extraer.py ──> JSON ──> pintar.py ──> terminal
                      └──── progreso.py (cada N s) ─────┘
```

Cada parte también funciona por separado:

```bash
python3 extraer.py ruta/tareas.md > datos.json
python3 pintar.py datos.json
```

## El JSON

```json
{
  "generado": "2026-12-08T20:15:00",
  "actual": {"tarea": "Texto del check", "titulo": "Su fichero", "fallida": false},
  "raiz": {
    "titulo": "Título del fichero",
    "fichero": "/ruta/tareas.md",
    "hechos": 3,
    "fallidos": 0,
    "total": 8,
    "hijos": []
  }
}
```

Cada elemento de `hijos` tiene la misma forma que `raiz`. Las cifras de un nodo
incluyen las de sus hijos.

`progreso.py --panel` añade
`"agente": {"panel": "wZ:p1", "titulo": "Título del panel", "estado": "working"}`.
`titulo` es el nombre puesto al panel en herdr o, si no, el de su terminal; es lo
que se enseña. `estado` es `null` si no se puede saber.

`actual` es el primer check fallido o, si no hay, el primero pendiente (`null`
si está todo hecho). Su texto es el título en negrita del check, si lo tiene.

## Qué se cuenta

- Hecho: `[x]`, `[X]` o `[✅]`. Fallido: `[❌]`. Pendiente: `[ ]`.
- Se siguen los enlaces a otros `.md`. Los ficheros sin checks no aparecen.
- Lo que hay dentro de bloques de código no cuenta.
