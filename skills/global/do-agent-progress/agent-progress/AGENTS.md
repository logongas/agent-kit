# agent-progress

Una aplicación para la terminal que sirve para seguir cómo va un agente de IA
mientras ejecuta un plan con fases y tareas.

Muestra una barra de progreso del plan completo y otra de cada fase, con las
tareas hechas, las fallidas y la que toca ahora. Se actualiza sola, así que se
puede dejar abierta mientras el agente trabaja.

## Cómo se usa

Necesita Python 3 y Rich (`pip install -r requirements.txt`).

Se le pasa el fichero principal de tareas del plan (en Windows, `python` o `py` en vez de `python3`):

```bash
python3 progreso.py ruta/del/plan/tareas.md
```

Si las fases están en otros ficheros enlazados desde ese (`tareas-001.md`,
`tareas-002.md`...), cada una sale con su propia barra.

Abajo enseña la fecha y hora en que se lanzó (el inicio del plan), cuánto
lleva y, al terminar, la fecha y hora del fin y la duración total, para saber
de un vistazo cuándo acabó.

Por defecto se actualiza cada 10 segundos. Se cambia con `--refresco SEGUNDOS`.
Se sale con `q`.

## Si el agente se está ejecutando en herdr

Se le puede pasar además el id del panel de herdr en el que está el agente (en Windows, `python` o `py`):

```bash
python3 progreso.py --panel wZ:p1 ruta/del/plan/tareas.md
```

Así, junto al progreso, se avisa de cuándo hay que ir a mirar al agente:

- **En rojo**: el agente está bloqueado y necesita tu atención.
- **En amarillo**: el agente está parado y todavía quedan tareas.

El id se ve con `herdr agent list`, o en la variable `HERDR_PANE_ID` dentro del
propio panel.

Más detalles en [README.md](README.md).
