---
description: do-plan-aplicar deja <plan>.aplicado.json con el tiempo de cada sesión al acabar bien un plan (con un temporal .<plan>.aplicado.json mientras tanto), y planes.py hojas deja fuera los planes aplicados, así que ni do-plan ni do-plan-aplicar los proponen.
---

# Marcar los planes aplicados y no volver a proponerlos

`/do-plan-aplicar` deja junto al plan un JSON con el tiempo de cada sesión que
ha tardado en aplicarlo, y los planes con ese JSON dejan de proponerse en
`/do-plan` y en `/do-plan-aplicar`.

## Intención

Hoy no hay ninguna marca de que un plan se ha aplicado. `planes.py hojas`, que
usan los dos skills para proponer planes, solo mira los `sources` y la fecha de
modificación. Por eso:

- `/do-plan-aplicar` sin argumento propone como «último plan» uno que ya se
  aplicó.
- `/do-plan`, al preguntar si el plan nuevo continúa un proyecto, ofrece
  proyectos que ya están terminados.
- No queda registro de cuánto se tardó en aplicar un plan.

Al acabar:

- Todo plan aplicado con éxito tiene un `<plan>.aplicado.json` junto a él, con
  el inicio, el fin y la duración de cada sesión de `/do-plan-aplicar` y la
  duración total.
- Los planes aplicados no salen nunca en las propuestas de los dos skills.

Solo se guardan tiempos. El resto (qué se cambió, la rama, los commits) ya
está en git.

## Contexto

- `skills/global/do-plan/planes.py` es el único script de apoyo, y lo usan los
  dos skills con `$HOME/.claude/skills/do-plan/planes.py`.
  - `hojas` está en las l.221-236, `planes_raiz` en las l.175-179 y `es_parte`
    en las l.159-163.
  - La regex `PARTE = ^(.+)-\d{3}\.md$` está en la l.156 y `CARPETA` en la l.63.
  - El `__main__` está en las l.287-299 y el docstring en las l.1-54.
  - Ignora todo lo que no es `.md`, así que un `.json` no cambia lo que hace
    hoy.
  - No tiene tests.
- `skills/global/do-plan-aplicar/SKILL.md`:
  - Paso 1, elegir el plan (l.62-95): sin argumento, el último plan es la
    primera línea de `planes.py hojas`. Con argumento, una ruta o un proyecto
    (en ese caso, `planes.py hojas <carpeta>`).
  - Paso 2, antes de empezar (l.97-133): primero busca ❌ y, si hay alguno, se
    para. Después ofrece agent-progress, lee la cadena y retoma los checks ya
    empezados.
  - Paso 3, aplicar (l.135-204): tareas con check en subagentes, ✅ o ❌, y
    fases.
  - Paso 4, la wiki (l.206-274).
  - Paso 5, al terminar (l.276-287).
  - Hoy no guarda horas ni sabe si un plan está aplicado.
- `skills/global/do-plan/SKILL.md`:
  - «Al empezar: ¿proyecto nuevo o continuación?» (l.106-128) usa `planes.py
    hojas`.
  - «Guardar el plan» explica cómo se distingue un plan de una parte o de un
    anexo.
- `guardia.py` (el hook de `/do-plan`) no deja escribir un `.json` en la raíz
  de la carpeta del proyecto. No hace falta cambiarlo: el JSON lo escribe
  `/do-plan-aplicar`, que no tiene hook.
- Nadie más usa `planes.py hojas`. `do-agent-progress` y `agent-progress/`
  solo leen `.md`.
- Junto a un `spec.md`, human-markdown genera `spec.json`. El nombre
  `spec.aplicado.json` no choca con él.

## Tareas

- [✅] **`planes.py`: sesiones y JSON de aplicado.** En
  `skills/global/do-plan/planes.py`, añadir dos subcomandos.

  **Ficheros.** Para un plan `<carpeta>/X.md`:
  - el definitivo es `<carpeta>/X.aplicado.json`;
  - el temporal es `<carpeta>/.X.aplicado.json`.

  **Formato.** El temporal y el definitivo tienen el mismo formato, JSON con
  sangrado de 2 espacios:
  ```json
  {
    "sesiones": [
      {"inicio": "2026-12-10T23:21:05+01:00", "fin": "2026-12-10T23:51:39+01:00", "duracion": 1834},
      {"inicio": "2026-12-11T09:00:00+01:00", "fin": null, "duracion": null}
    ],
    "duracion": 1834
  }
  ```
  - Las horas van en ISO 8601 local con zona, sin microsegundos
    (`datetime.now().astimezone().replace(microsecond=0).isoformat()`).
  - La `duracion` va en segundos enteros.
  - La `duracion` de nivel superior solo está en el definitivo y es la suma de
    las duraciones que no son `null`.

  **`sesion-inicio <plan>`.**
  - Si hay temporal, lo lee; si no, empieza con `{"sesiones": []}`.
  - Toda sesión con `fin: null` se queda tal cual. Es una sesión que se cortó:
    no se le inventa un fin.
  - Añade `{"inicio": <ahora>, "fin": null, "duracion": null}` y escribe el
    temporal.
  - No toca el definitivo, aunque exista (al reaplicar se queda como está).

  **`sesion-fin <plan> [--aplicado]`.**
  - Cierra la última sesión del temporal si tiene `fin: null`: le pone el fin
    (ahora) y la duración (fin − inicio). Si no hay temporal o la última
    sesión ya está cerrada, da error por stderr con código ≠ 0.
  - Sin `--aplicado`: solo reescribe el temporal.
  - Con `--aplicado`:
    - Si ya hay definitivo, añade las sesiones del temporal al final de las
      suyas. Si no, toma las del temporal.
    - Calcula la `duracion` total, escribe el definitivo y borra el temporal.

  Las rutas que reciben los dos subcomandos se interpretan como las de
  `cadena`. Si la ruta no es un plan (un `.md` de la raíz de la carpeta de un
  proyecto que no es una parte), dan error.

  Actualizar el docstring (uso y explicación) con los dos subcomandos y el
  formato.

  **Hecho cuando:** los dos subcomandos se comportan así en una prueba a mano
  en `/tmp`.

- [✅] **`planes.py hojas` deja fuera los aplicados.**
  - `hojas` deja fuera los planes que tienen su `X.aplicado.json` (el
    definitivo; el temporal no cuenta) en todos los casos, también con
    `hojas <carpeta>`.
  - `hojas --todas` (con o sin carpeta) los incluye como hasta ahora.
  - El cálculo de qué es hoja (los `sources` de todos los `.md`) no cambia: un
    plan aplicado sigue contando como nombrador de sus `sources`. Así, si la
    hoja de un proyecto está aplicada, el proyecto no da ninguna hoja.
  - Actualizar el docstring.

  **Hecho cuando:** en un proyecto de prueba con una hoja aplicada y otra no,
  `hojas` da solo la no aplicada y `hojas --todas`, las dos.

- [✅] **Tests de `planes.py`.** Crear `skills/global/do-plan/test_planes.py`
  con `unittest`, solo de la biblioteca estándar. Cada test monta en un
  `tempfile.TemporaryDirectory` un repo (`git init`, `agents.config.json` y la
  carpeta de planes con un proyecto) y lanza `planes.py` con `subprocess`
  (`cwd` en ese repo). Comprobar como mínimo:
  - `hojas` sin aplicados da las hojas como antes, y sin los aplicados cuando
    los hay;
  - `--todas` da también los aplicados;
  - un proyecto con su hoja aplicada no sale;
  - `sesion-inicio` crea el temporal;
  - una segunda `sesion-inicio` deja la anterior con `fin: null`;
  - `sesion-fin` sin `--aplicado` cierra la sesión y no crea el definitivo;
  - `sesion-fin --aplicado` crea el definitivo con la suma correcta y borra
    el temporal;
  - con un definitivo previo, las sesiones nuevas se añaden al final;
  - `sesion-fin` sin sesión abierta da error;
  - `sesion-inicio` sobre una parte o un anexo da error.

  Que no ensucien nada fuera del directorio temporal. Si el repo ignora
  `__pycache__`, no hace falta nada más.

  **Hecho cuando:** `python3 -m unittest discover -s skills/global/do-plan -p
  'test_*.py'` pasa.

- [✅] **`do-plan-aplicar/SKILL.md`: registrar las sesiones y avisar de los
  aplicados.** En `skills/global/do-plan-aplicar/SKILL.md`:
  - **Explicación de `hojas`** (l.33-38): decir que no da los planes aplicados
    (los que tienen `X.aplicado.json`). Explicar los dos ficheros y los
    subcomandos `sesion-inicio` y `sesion-fin`.
  - **Paso 1, plan ya aplicado.** Si el plan elegido (por ruta, por carpeta o
    de la lista) tiene `X.aplicado.json`:
    - avisa con `AskUserQuestion`, diciendo cuándo se aplicó (el `fin` de su
      última sesión) y su duración total;
    - pregunta si se vuelve a aplicar, con la opción «No, no aplicarlo
      (Recomendado)» primero y luego «Sí, volver a aplicarlo»;
    - si es «No», para.
  - **Paso 1, sin planes.** Si un proyecto pasado como argumento no tiene
    hojas sin aplicar, lo dice y pide la ruta. Es como cuando no hay planes.
  - **Paso 2, inicio de la sesión.** Justo después de comprobar que no hay ❌
    (si hay, se para sin registrar nada) y antes de ofrecer agent-progress y
    leer la cadena, lanzar `planes.py sesion-inicio <plan>`.
  - **Paso 3, parada por ❌.** Al pararse por una tarea en ❌, lanzar
    `planes.py sesion-fin <plan>` antes de parar. También en cualquier otra
    parada antes de acabar, si se ha llegado a abrir la sesión.
  - **Paso 5, al acabar bien.** Cuando todo ha acabado bien (todas las tareas
    en ✅ y la wiki actualizada, o el plan sin checks aplicado), lanzar
    `planes.py sesion-fin <plan> --aplicado` antes del resumen. Decir en el
    resumen la duración de la sesión y la total.
  - **Fases.** El JSON es del plan (`tareas.md`), no de cada fase: una sola
    sesión cubre todas las fases que se apliquen seguidas.
  - **Ficheros nuevos.** Los dos ficheros forman parte del cambio y se
    commitean con lo demás. El temporal también: así no se pierde si se
    retoma en otro sitio.
  - Actualizar la `description` del frontmatter: deja `<plan>.aplicado.json`
    al acabar bien y no propone planes ya aplicados.

  **Hecho cuando:** el SKILL.md describe el flujo de arriba sin contradicciones
  con el resto del fichero.

- [✅] **`do-plan/SKILL.md` y `AGENTS.md`.**
  - En `skills/global/do-plan/SKILL.md`, «Al empezar: ¿proyecto nuevo o
    continuación?» (l.106-128): decir que `hojas` no da los planes ya
    aplicados (los que tienen `X.aplicado.json`), así que nunca se propone
    continuar uno ya hecho.
  - En el mismo fichero, en «Plan, parte o anexo» de «Guardar el plan»: decir
    que `X.aplicado.json` y `.X.aplicado.json` los escribe `/do-plan-aplicar`.
    No son planes, ni partes, ni anexos, y `/do-plan` no los toca.
  - En `AGENTS.md`, sección «Wiki y planes», añadir una línea: al acabar bien,
    `do-plan-aplicar` deja `<plan>.aplicado.json` con el tiempo de cada
    sesión, y los planes aplicados no se vuelven a proponer.

  **Hecho cuando:** los dos ficheros lo dicen.

- [✅] **Comprobar que todo funciona.**
  - Los tests pasan con `python3 -m unittest discover -s
    skills/global/do-plan -p 'test_*.py'`.
  - En la raíz del kit, `python3 skills/global/do-plan/planes.py hojas` y
    `hojas --todas` dan lo mismo (todavía no hay ningún plan aplicado).
  - `cadena`, `carpetas` y `nueva` siguen igual.
  - Releer los dos SKILL.md buscando referencias a `hojas` que contradigan el
    filtro nuevo.

## Decisiones

- **El JSON va junto al plan, con su nombre** (`tareas.aplicado.json`): se ve
  de un vistazo qué plan está aplicado y no se confunde con partes ni anexos.
- **Solo se escribe el definitivo si el plan acaba bien.** Si se para con ❌,
  el plan se sigue proponiendo para retomarlo.
- **Una lista de sesiones**, que mientras tanto se guarda en un temporal que
  empieza por punto (`.tareas.aplicado.json`). Al acabar bien se pasa al
  definitivo y el temporal se borra.
- **Solo tiempos** (inicio, fin y duración de cada sesión, y el total): lo
  demás ya está en git.
- **Una sesión que se corta se queda sin fin** y no cuenta en el total: no se
  inventa un tiempo que no se sabe.
- **Al reaplicar, el definitivo se queda** y las sesiones nuevas se le añaden
  al final si acaba bien. El plan sigue contando como aplicado mientras tanto.
- **La sesión empieza tras las comprobaciones** (plan elegido y sin ❌): se
  mide el trabajo de aplicar, no las preguntas iniciales.
- **ISO 8601 local y segundos enteros.**
- **Lo escriben subcomandos de `planes.py`**, no el modelo: horas y
  duraciones fiables.
- **`hojas` deja fuera siempre los aplicados**, y `--todas` los incluye: los
  skills no cambian la orden que lanzan.
- **Si un plan aplicado se pasa expresamente, se avisa y se pregunta** si se
  vuelve a aplicar.
- **El temporal se commitea**, para no perder sesiones si se retoma en otra
  máquina o worktree.
- **Tests con `unittest`** en `skills/global/do-plan/test_planes.py`.
- **Se documenta con una línea en `AGENTS.md`.**

## Documentación

Nada en `agents_wiki/`: no tiene páginas de `do-plan` ni de
`do-plan-aplicar`. Lo que hay que contar va en los SKILL.md, en el docstring
de `planes.py` y en `AGENTS.md`, y son tareas de este plan.

## Dudas pendientes

Nada.

## Descartado

- **El JSON en la carpeta de anexos** (`tareas/aplicado.json`) o un
  `aplicados.json` por proyecto: esa carpeta es para anexos y muchos planes no
  la tienen. El fichero por plan es más directo.
- **Escribir el JSON también al fallar, con un estado**: el definitivo solo
  significa «aplicado».
- **Guardar solo la última sesión**: se perdería el tiempo de las anteriores.
- **Cerrar una sesión cortada con la hora de la siguiente**: metería en el
  total tiempo muerto.
- **Al reaplicar, devolver el definitivo a temporal**: el usuario prefiere
  que se quede y se añada al final.
- **Contar la sesión desde que se lanza el skill**: incluiría lo que tarda el
  usuario en contestar.
- **Que el modelo escriba el JSON con `Write`**: horas y duraciones menos
  fiables.
- **Guardar plan, cadena, git, modelo, resultado, tareas o páginas de la
  wiki**: no aporta nada, ya está en git.
- **Duración en texto legible**: bastan los segundos.
- **Filtrar solo con una opción (`--sin-aplicados`)**: obligaría a cambiar la
  orden en los dos skills.
- **Ignorar el temporal en git**: se perderían sesiones al retomar en otro
  sitio.
- **Probar solo a mano, sin tests**: el usuario quiere tests en el kit.

## Fuera de alcance

- **Marcar los planes aplicados antes de este cambio**: se marcan solos la
  próxima vez que se apliquen, o a mano.
- **Cambiar `guardia.py`**: `/do-plan` no escribe estos ficheros.
- **Que agent-progress u otras herramientas lean el JSON.**
