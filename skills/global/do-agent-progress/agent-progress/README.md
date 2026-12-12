# agent-progress

Barras de progreso a partir de los checks de ficheros markdown enlazados.
Necesita Python 3 y Rich (`pip install -r requirements.txt`).

![agent-progress con un plan al 60 %: una barra del plan, otra por cada fase, la tarea actual y el estado del agente](screenshot.png)

## Instalada

La app vive en el skill global `do-agent-progress`. El skill
[`do-agent-progress`](../SKILL.md) la abre en una ventana de terminal nueva con
`lanzar.sh` (Linux) o `lanzar.ps1` (Windows). A mano, con `bin/agent-progress` o
`bin/agent-progress.ps1`. Si hace falta, el lanzador crea el venv con Rich en
`~/.local/share/agent-progress/venv`. El instalador no hace nada con ella.

## Desde el código

(En Windows, `python` o `py` en vez de `python3`.)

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

## Inicio, fin y duración

Se toma como inicio del plan la hora a la que se lanza la app. Mientras quedan
tareas, se ve cuánto lleva (avanza cada segundo). El fin es la hora del primer
refresco en que el plan sale terminado: todo hecho (en verde) o parado en una
tarea fallida (`Parado:`, en rojo). Desde ahí, se ve la duración total, que ya no
cambia. Si después vuelve a quedar algo pendiente, se borra el fin y se sigue
contando. Como el fin se ve al refrescar, puede llegar tarde como mucho lo que
dure un refresco.

Se sale con `q` (o Ctrl+C) y lo último que se veía queda escrito en la terminal.
Funciona en Linux, macOS y Windows.

## Arquitectura

```
ficheros .md ──> extraer.py ──> JSON ──> pintar.py ──> terminal
                      └──── progreso.py (cada N s) ─────┘
```

Cada parte también funciona por separado (en Windows, `python` o `py`):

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

`progreso.py` añade también `"inicio"` y `"fin"` (fechas ISO; `fin` es `null`
mientras no ha terminado). Si están, `pintar.py` enseña el inicio, el fin y la
duración.

`actual` es el primer check fallido o, si no hay, el primero pendiente (`null`
si está todo hecho). Su texto es el título en negrita del check, si lo tiene.

## Qué se cuenta

- Hecho: `[x]`, `[X]` o `[✅]`. Fallido: `[❌]`. Pendiente: `[ ]`.
- Se siguen los enlaces a otros `.md`. Los ficheros sin checks no aparecen.
- Lo que hay dentro de bloques de código no cuenta.
