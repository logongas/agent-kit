---
name: do-test-e2e-reparar-todos
description: Repara todos los tests e2e que fallan - asegura la app (just info, just start), ejecuta la suite con just test-online-slow, saca de su salida los .spec.ts que fallan y escribe un plan nuevo (la ruta la da planes.py nueva), directamente un tareas.md con un check «Reparar <fichero>» por cada uno (que lanza do-test-e2e-reparar) y un último check que levanta la app si hace falta y lanza just test-online-slow, y lo aplica con /do-plan-aplicar, para que el progreso, los ✅/❌ y los tiempos funcionen como en cualquier plan. Si la suite no falla en ningún test, lo dice y no crea ningún plan. Un test que no se consigue reparar para el plan; se retoma dejando su check como - [ ] y volviendo a aplicar el plan. Sin argumentos; lo lanza siempre la persona, por ejemplo cuando el check de la suite de un plan ha fallado. Usar cuando se pida reparar todos los tests e2e que fallan, o cuando falle la suite e2e.
---

# /do-test-e2e-reparar-todos

Pasa la suite e2e del proyecto y, por cada test que falla, escribe en un plan nuevo un check que lo repara con
`do-test-e2e-reparar`; después aplica ese plan con `/do-plan-aplicar`. Así el progreso, los ✅/❌, los tiempos y agent-progress
funcionan como en cualquier plan, y queda constancia de qué se reparó.

La lanza **siempre la persona**, sin argumentos. Es el orquestador de la suite: no arregla nada él mismo (ni test ni código),
no lanza subagentes propios y **no hace commits**; el plan lo escribe él, y quien repara cada test es `do-test-e2e-reparar` (un
check, un subagente).

Las órdenes de este skill son de bash: en Windows, lánzalas con la herramienta Bash (Git Bash), no con PowerShell.

## 1. Cargar lo necesario

1. Carga los skills `k-test-e2e` y `k-just` (con la herramienta `Skill`; si no están en la lista de skills, lee y sigue
   `~/.claude/skills/<skill>/SKILL.md`).
2. Lee de `references/` de `k-test-e2e` (en `~/.claude/skills/k-test-e2e/references/`), como dice su `SKILL.md` para reparar
   todos: `skills.md`, `app.md` y `plan-de-tareas.md` (los estados de los checks).
3. **Localiza el config** de Playwright sin escribir nada: el `playwright.config.ts` está en la carpeta de los e2e o por encima
   (`ficheros.md`; si hace falta, léelo del código del proyecto o de la wiki). Lo necesitas para convertir las rutas que da
   Playwright en rutas desde la raíz del proyecto (paso 3). Si no hay config, el proyecto no está preparado para e2e: dilo y
   acaba (❌), sin crear ningún plan.

`<proyecto>` es la ruta absoluta de la raíz del proyecto (donde está el `justfile`), que es la carpeta desde la que se lanza el
skill.

## 2. La suite

1. **Asegura la app** (`app.md`), con `k-just`: desde `<proyecto>`, `just info`. Si **todos** los servicios que lista tienen
   `running` verdadero, úsala tal cual; si no, `just start` (vuelve cuando la app responde). Si `just` no está instalado, o
   `info` o `start` fallan o están `sin_implementar`, acaba (❌) diciéndolo, sin intentar arrancar la app de otra forma ni crear
   ningún plan.
2. **Ejecuta la suite** con `just test-online-slow` (sin argumentos; nunca arranca la app, por eso el paso anterior), con
   `PLAYWRIGHT_HTML_OPEN=never` para que no se abra el informe HTML y la salida en un fichero propio, que se lee después y se
   borra al acabar:

   ```bash
   log=$(mktemp)
   PLAYWRIGHT_HTML_OPEN=never just test-online-slow > "$log" 2>&1
   echo "código: $?"
   ```

   Si `test-online-slow` falla con `no está implementado`, acaba (❌) diciéndolo.

## 3. Sacar los tests que fallan

- **Sale con 0**: ningún test falla. Dilo («✅ La suite e2e pasa: no hay nada que reparar») y acaba **sin crear ningún plan**.
- **Sale con otro código**: lee el fichero de la salida (es la de Playwright) y saca los `.spec.ts` que fallan, de su resumen de
  fallos (las líneas con el formato `<fichero>.spec.ts:<línea>:<columna>` del bloque de cada fallo, `1) [chromium] › ...`, y de
  la lista final «N failed»). Un mismo fichero puede salir varias veces (varios tests, varios proyectos de Playwright): **una
  sola vez cada uno**. **Un test que falla de forma intermitente y acaba pasando (`flaky`) no cuenta**: solo los que fallan.
  - **Playwright escribe las rutas relativas a la carpeta de su config.** Conviértelas en rutas **relativas a la raíz del
    proyecto** (`front/e2e/alumnos/test-001-alta.spec.ts`, no `e2e/alumnos/...`), y comprueba que cada una existe.
  - Ordénalos como salen en la salida, para que el plan los repare en ese orden.
  - **Si sale con otro código pero no hay ningún `.spec.ts` que falle** (no arranca el servidor web de Playwright, error de
    configuración, ningún test encontrado...), no es un test que reparar: acaba (❌) con las últimas líneas de la salida y **sin
    crear ningún plan**.

Borra el fichero de la salida al acabar este paso, salga como salga.

## 4. Crear el plan

1. Pide la carpeta del plan nuevo a `planes.py nueva` (su primera línea elige el python: el primero de `python3`, `python` y
   `py` que arranque; cada orden con `planes.py` lleva delante esa línea en la misma llamada). El slug es `reparar-tests-e2e`:

   ```bash
   py="$(for p in python3 python py; do "$p" -c '' >/dev/null 2>&1 && { echo "$p"; break; }; done)"
   "$py" "$HOME/.claude/skills/do-plan/planes.py" nueva reparar-tests-e2e
   ```

   Escribe la ruta (relativa a la raíz del repositorio) de la carpeta del plan, `<planes>/AAAAMMDD-HHMMSS-n-reparar-tests-e2e`.
   La carpeta no existe aún: la crea el skill al escribir el fichero.
2. Escribe en esa carpeta el **`tareas.md`** (directamente, sin `diseno.md` ni `sources`), con la cabecera YAML con su
   `description`, un título y los checks. Plantilla, con los `.spec.ts` que fallan (rutas desde la raíz del proyecto):

   ```markdown
   ---
   description: Repara los <N> tests e2e que fallan en la suite del proyecto (<fecha>) y comprueba que la suite pasa.
   ---

   # Reparar los tests e2e que fallan

   Reparar con `do-test-e2e-reparar` cada test e2e que ha fallado en `just test-online-slow`, uno por check, y comprobar al
   final que la suite pasa. Escrito por `do-test-e2e-reparar-todos`. Si un test no se consigue reparar, el plan se para: se
   mira el motivo en el resultado del check, se vuelve a dejar ese check como `- [ ]` y se vuelve a aplicar el plan.

   - [ ] Reparar front/e2e/alumnos/test-001-alta.spec.ts
     Lanza el skill `do-test-e2e-reparar` con ese fichero (si no está en la lista de skills, lee y sigue `~/.claude/skills/do-test-e2e-reparar/SKILL.md`).
   - [ ] Reparar front/e2e/alumnos/test-002-baja.spec.ts
     Lanza el skill `do-test-e2e-reparar` con ese fichero (si no está en la lista de skills, lee y sigue `~/.claude/skills/do-test-e2e-reparar/SKILL.md`).
   - [ ] Suite: levantar la app si hace falta y `just test-online-slow`
     Levantar la app si hace falta (`just info`, y `just start` si no está todo en `running`) y lanzar `just test-online-slow`, que tiene que pasar.
   ```

   - **Un check por cada `.spec.ts` que falla**, con la línea `Reparar <ruta del fichero>` y, debajo, sangrada y sin check, la nota de cómo se lanza el skill,
     escrita igual en todos (es la misma de los demás planes de e2e: un subagente nuevo ejecuta cada check y puede no tener el
     skill en su lista).
   - **Un último check**, el de la suite: levanta la app si hace falta y lanza `just test-online-slow`. Si falla, ❌ y el plan se
     para, como cualquier check (por ejemplo, porque la reparación de un test ha roto otro: se repite `/do-test-e2e-reparar-todos`).
   - El número `<N>` y la fecha de la `description` son los reales. La `description` es una sola línea.
   - No lleva más checks (ni «Actualizar la wiki»): reparar no toca los escenarios ni el `.guion.md`.

## 5. Aplicar el plan

Lanza `/do-plan-aplicar` sobre ese `tareas.md`: **sigue el skill `do-plan-aplicar`** (con la herramienta `Skill`; si no está en la
lista de skills, lee y sigue `~/.claude/skills/do-plan-aplicar/SKILL.md`), **con la ruta de ese `tareas.md` como argumento**. Con
argumento no pregunta si es el plan. Como el plan lo lanza este skill y no un subagente, `do-plan-aplicar` te preguntará si abre
agent-progress: pásale la pregunta a la persona, que es quien lanzó `reparar-todos`.

`do-plan-aplicar` hace cada check en un subagente, lo marca ✅ o ❌ y, si alguno acaba en ❌, se para. Un test que no se
consigue reparar para el plan: la persona lee el motivo en el informe del check, lo arregla (o decide qué hacer) y vuelve a
aplicar el plan, que sigue por el check pendiente.

## 6. Informe final

Termina con un resumen corto, en español, que diga:

- cuántos tests fallaban y cuáles (o que la suite pasa y no se ha creado ningún plan);
- la ruta del plan creado (su `tareas.md`) y cómo acabó su aplicación: qué checks quedaron en ✅ y cuál en ❌, con el motivo que
  dio `do-test-e2e-reparar` (quién tenía el fallo, el test o el código, y qué se cambió);
- si el plan se ha parado en un ❌, qué hay que hacer para retomarlo: mirar el diff, arreglar lo que haga falta, dejar ese check
  como `- [ ]` y volver a aplicar el plan;
- que los cambios (los `.spec.ts` y el código que se haya tocado, y el plan mismo) **no están commiteados**: los ve y los
  commitea la persona.
