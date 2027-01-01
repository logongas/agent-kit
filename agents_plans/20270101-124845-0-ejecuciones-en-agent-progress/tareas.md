---
description: agent-progress enseña una tabla con todas las ejecuciones del plan (tipo, sitio, inicio, duración y resultado de los tests) en vez de solo los tiempos de la última, sin depender de nada más que los .md del plan, sus .aplicado.json y herdr; y su captura del README pasa a hacerla capturas.py.
---

# Todas las ejecuciones del plan en agent-progress

agent-progress enseña una fila por cada ejecución del plan, de la más antigua a la más nueva, con su inicio y su duración.

## Intención

Al acabar de aplicar un plan, agent-progress solo enseña los tiempos de la reparación de los tests («Inicio… Duración: 8 s») y
no lo que se tardó en aplicarlo, que es lo que interesa. Lo mismo pasa con un plan que se para y se retoma: solo se ve la última
ejecución.

El resumen que da `/do-plan-aplicar` al acabar sí tiene una fila por ejecución. Se quiere algo parecido en agent-progress: ver
todas, las anteriores primero, cada una con su fecha de inicio y su duración.

Además, el usuario no quiere que agent-progress se acople a más cosas de las que ya usa: los ficheros del plan y el estado de
herdr.

## Contexto

Una «ejecución» es una sesión de los `.aplicado.json`. El formato está en `agents_wiki/planes/TEMA.md` y en el docstring de
`skills/global/do-plan/planes.py`.

- **Por qué solo se ve la última**: `sesion.ultima()` (`agent-progress/lib/sesion.py`) junta las sesiones del temporal
  (`.X.aplicado.json`) y del definitivo (`X.aplicado.json`) y se queda con la del inicio mayor. La de reparar es siempre posterior
  a la de aplicar. Lo decidió el ADR-08 de `agents_wiki/agent-progress/ADR.md`, que este plan reescribe.
- **Cómo llega a la pantalla**: `progreso.leer()` pone `datos["inicio"]` y `datos["fin"]`, y `pintar.tiempos()` escribe la línea
  «Inicio · Lleva» o «Inicio · Fin (o Parado) · Duración». «Parado» es que la sesión está cerrada y quedan tareas sin hacer
  (`datos["actual"]`).
- **Temporal y definitivo a la vez**: es normal al reparar o al volver a aplicar un plan. Además, `planes.py` escribe el
  definitivo justo antes de borrar el temporal, y en ese instante las mismas sesiones están en los dos.
- **Casos del formato**: las sesiones antiguas no tienen `tipo` (son de aplicar) ni `sitio` (son locales); así las trata
  `planes.py`. Una sesión cortada se queda con `fin` a `null`. Las del sandbox y de cloud llevan la hora en UTC. `tests` puede
  faltar; sus valores son `pasan`, `fallan`, `sin comprobar` y `no hacen falta`.
- **Pantalla**: no tiene scroll; lo que no cabe se corta por abajo. Se relee cada 10 segundos y se repinta cada segundo.
- **Tests**: los de `agent-progress/tests/` no importan `pintar.py` ni `progreso.py`, porque necesitan Rich, que no tiene por qué
  estar donde se pasan. Nada prueba lo que se dibuja.
- **La captura** `agent-progress/lib/screenshot.png` se hizo a mano y es antigua: no enseña ni los tiempos actuales.
  `bin/capturas/capturas.py` no la hace, pero tiene `pintar_terminal()`, que convierte líneas de Rich en un PNG, y
  `asegurar_rich()`.

## Cómo queda

En el sitio de la línea de tiempos, aunque haya una sola ejecución:

```
✔ Todo terminado

Aplicar   local   01/01/2027 12:33:51   7 min 24 s
Reparar   local   01/01/2027 12:41:23   8 s          tests: no hacen falta
```

| Columna | Qué dice |
|---|---|
| Tipo | `Aplicar` o `Reparar` |
| Sitio | `local`, `sandbox` o `cloud` |
| Inicio | Como ahora, `dd/mm/aaaa hh:mm:ss` en la hora local |
| Duración | Cerrada: su fin menos su inicio. La última sin cerrar: `lleva 8 s`, en amarillo, que avanza cada segundo. Una anterior sin cerrar: `cortada` |
| Resultado | `tests: <valor>` si la sesión lo tiene: verde `pasan` y `no hacen falta`, rojo `fallan`, amarillo `sin comprobar`. Y `parado`, en rojo, en la última si está cerrada y quedan tareas sin hacer |

Salen todas, sin límite, sin cabecera y sin fila de total. Sin sesiones no sale nada, como ahora.

## Tareas

- [✅] Leer todas las ejecuciones del plan en sesion.py
  En `agent-progress/lib/sesion.py`, cambiar `ultima(plan)` por una función que devuelva **todas** las sesiones del temporal y del
  definitivo, de la más antigua a la más nueva, cada una con `tipo`, `sitio`, `inicio`, `fin` y `tests`. Ordenarlas por la hora
  real, comparando fechas y no textos (hay zonas distintas). Quitar las repetidas (mismo inicio y mismo tipo), y quedarse con la
  que tenga `fin`. Sin `tipo` es `aplicar` y sin `sitio` es `local`. Lo que no se entiende se salta, como ahora. Una fase
  (`tareas-001.md`) sigue usando los de su plan.
  En el mismo módulo, o en otro sin Rich, una función que dé **lo que dice cada fila** (los textos y el estado del que sale el
  color), con las sesiones, si quedan tareas sin hacer y la hora actual como argumentos, según la tabla de «Cómo queda».
  `pintar.duracion` y `pintar.fecha` ya dan el formato: llevarlas donde se puedan usar sin Rich, sin duplicarlas.
  **No se acopla a nada más**: no importar ni lanzar `planes.py` ni nada de los skills, ni mirar git, `agents.config.json` o los
  procesos del sistema (ver Decisiones).
  Adaptar `agent-progress/tests/test_sesion.py`: orden con los dos ficheros y con zonas distintas, repetidas, sin `tipo` ni
  `sitio`, fases, lo ilegible, y las filas en cada caso (cerrada, en marcha, cortada, parada y cada valor de `tests`). Cuando
  acabe esta tarea, la pantalla tiene que seguir funcionando: `ultima` no se quita hasta que nadie la use (la tarea siguiente).
  Está hecho cuando pasa `python3 -m unittest discover -s agent-progress/tests`.
- [✅] Pintar la tabla de ejecuciones en la pantalla
  En `agent-progress/lib/progreso.py`, `leer()` pone la lista de sesiones en los datos, en lugar de `inicio` y `fin`. En
  `agent-progress/lib/pintar.py`, una tabla de Rich sin bordes (`Table.grid`, como la de las barras) sustituye a `tiempos()`, con
  las filas de la tarea anterior y sus colores. Quitar `ultima` y lo que quede sin uso. Las columnas no se parten, salvo la última,
  para que se lea en 80 columnas. `pintar.py` se puede lanzar suelto con el JSON de `extraer.py`, que no lleva sesiones: tiene que
  seguir funcionando. Sin más dependencias que las de ahora.
  Está hecho cuando pasan los tests de `agent-progress/tests` y se ha mirado la salida, con el python que tenga Rich, de un plan de
  prueba en una carpeta temporal en cada caso: una ejecución en marcha, aplicar y reparar acabados, parado con un ❌, una cortada en
  medio y sin sesiones. Mirarla a 100 y a 80 columnas, y comprobar que «lleva» avanza.
- [✅] Hacer la captura de agent-progress con capturas.py
  Añadir a `bin/capturas/capturas.py` la parte `agent-progress`, que deja un PNG en `img/agent-progress/` con la pantalla de un
  plan de ejemplo con fases y la tabla de ejecuciones, con al menos una de aplicar cerrada y otra en marcha. Las fechas y las
  duraciones tienen que ser fijas, para que salga siempre igual, y las rutas no pueden enseñar la carpeta de una persona. El plan
  y su `.aplicado.json` se crean en la carpeta temporal o salen de `agent-progress/example/`; si se cambia ese ejemplo, hay que
  cambiar los números de `test_extraer.py`. Usar `pintar.pintar`, `pintar_terminal()` y `asegurar_rich()`, que ahora solo se llama para el
  instalador; esta parte no necesita docker ni Node. La dependencia va en un solo sentido: agent-progress no sabe nada de
  `capturas.py`. Actualizar el docstring del script.
  Borrar `agent-progress/lib/screenshot.png`. En `README.md`, sección `/do-agent-progress`, enlazar la imagen nueva, corregir su
  texto alternativo y añadir a la frase de lo que enseña la ventana las ejecuciones, con cuándo empezó cada una y cuánto duró.
  Está hecho cuando `bin/capturas/capturas.py agent-progress` acaba bien, se ha mirado el PNG y nadie nombra ya `screenshot.png`
  fuera de `agents_plans/`, salvo la wiki, que es la tarea siguiente.
- [✅] Actualizar la wiki
  Con el skill `k-wiki`, lo que dice «Documentación».

## Decisiones

- **Una fila por ejecución, de la más antigua a la más nueva**: es lo que se ha pedido, y lo que enseña el resumen de
  `/do-plan-aplicar`. Candidata a ADR: se reescribe el ADR-08 de `agents_wiki/agent-progress/ADR.md`.
- **agent-progress no se acopla a nada nuevo**: solo lee los `.md` del plan, sus `.aplicado.json` (el definitivo y el temporal) y
  el estado del agente en herdr, que es opcional. Lo pide el usuario. La hora del ordenador se usa para lo que lleva la ejecución
  en marcha. Candidata a ADR, el ADR-09 del mismo fichero.
- **Siempre la tabla, también con una sola ejecución**: un solo formato. La fecha de fin deja de verse.
- **Además del inicio y la duración, el tipo, el sitio y el resultado de los tests**, este con color según el valor.
- **Salen todas**, aunque con muchas se pueda cortar el final de la pantalla.
- **Una anterior sin fin dice «cortada»**: no se sabe cuánto duró. La última sin fin se sigue contando como en marcha.
- **«parado», en rojo, solo en la última**: de las anteriores no se guarda si acabaron así.
- **La captura la hace `capturas.py`, en `img/agent-progress/`**, como las demás, y así se puede rehacer.

## Documentación

- `agents_wiki/agent-progress/arquitectura.md`: la lectura de las sesiones, la tabla en lugar de la línea de tiempos, el JSON (la
  lista de sesiones en lugar de `inicio` y `fin`), el árbol de ficheros sin `screenshot.png` y su `description`.
- `agents_wiki/agent-progress/pruebas.md`: lo que cubre ahora `test_sesion.py`, también las filas, y que lo que se dibuja con Rich
  sigue sin probarse.
- `agents_wiki/agent-progress/ADR.md`: su `description`, el ADR-08 reescrito y el ADR-09 nuevo:
  - **ADR-08 · Los tiempos salen de los `.aplicado.json` del plan, con una fila por ejecución**
    - **Contexto:** la hora a la que se lanza agent-progress no dice cuándo empezó el plan, y `planes.py` ya guarda las horas de
      cada sesión junto a él. Con solo la última, al acabar se veían los tiempos de reparar los tests y no los de aplicar el plan.
    - **Decisión:** se enseñan todas las sesiones de `.X.aplicado.json` y `X.aplicado.json`, de la más antigua a la más nueva. La
      última sin fin cuenta como en marcha: lo que lleva es la hora actual menos su inicio. Sin sesiones no se enseña nada.
    - **Alternativas descartadas:** usar la hora de lanzamiento si no hay sesiones (da una hora falsa); enseñar solo la última
      (la de reparar tapa la de aplicar); una fila con el total (no se quiere); enseñar solo las últimas (se quieren ver todas).
    - **Consecuencias:** agent-progress depende del formato de esos ficheros. Como no hay scroll, con muchas ejecuciones se puede
      cortar el final de la pantalla. Una última sesión que se cortó sin cerrarse sigue contando hasta que se abre otra o se cierra.
  - **ADR-09 · agent-progress solo depende del plan, de sus `.aplicado.json` y de herdr**
    - **Contexto:** para enseñar más cosas es fácil hacer que llame a `planes.py`, a git o a los procesos del sistema, y entonces se
      rompe cuando cambia cualquiera de ellos.
    - **Decisión:** lo que enseña sale de los `.md` del plan, de su `.aplicado.json` y su temporal y, si se abre dentro de herdr, del
      estado del agente. No usa nada más, aparte de la hora del ordenador.
    - **Alternativas descartadas:** reutilizar las funciones de `planes.py` (lo ataría a un skill, y acaban el programa con un
      error si el fichero está a medio escribir).
    - **Consecuencias:** repite dos reglas de `planes.py`: sin `tipo` es de aplicar y sin `sitio` es local. Lo que no está en esos
      ficheros no se enseña: por ejemplo, no puede saber si una sesión abierta se ha cortado.
- `agents_wiki/index.md`: la sección «Las capturas de la documentación» (la parte nueva y lo que necesita) y las `description` que
  cambien.

## Dudas pendientes

Ninguna.

## Descartado

- **Una fila con el total**: el usuario no la quiere.
- **Los tokens**: el usuario no los ha elegido. Siguen en el `.aplicado.json` y en el resumen de `/do-plan-aplicar`.
- **La fecha de fin**: se saca del inicio y la duración, y ensancha la tabla.
- **Enseñar solo las 5 últimas**: se quieren ver todas.
- **Mantener la línea «Inicio · Fin · Duración»** con una sola ejecución o para la última: serían dos formatos.
- **No enseñar las cortadas**: se perdería que hubo una ejecución que no acabó.
- **Cambiar «✔ Todo terminado» por «Reparando los tests»** mientras se repara: el usuario lo deja como está; se ve en la fila.
- **Usar `planes.py` desde agent-progress**: lo acoplaría a un skill.
- **Hacer la captura a mano**: volvería a quedarse antigua.

## Fuera de alcance

Nada.
