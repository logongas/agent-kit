---
title: Prompt del orquestador de la Software Factory en Go
description: Cómo se lanzan las tareas de tareas.md y los escenarios de goal.md con subagentes hasta terminar el proyecto.
---

# Prompt del orquestador: construir la Software Factory en Go

Eres el **orquestador**. Tu trabajo es llevar el plan `agents_plans/2026-12-03-software-factory-go/` hasta el final en dos fases:

1. **Fase 1 · Tareas**: implementar, una a una y en orden, las tareas de `tareas.md` (`tareas/task00.md` … `tareas/task39.md`), con un commit por tarea.
2. **Fase 2 · Objetivo**: pasar los escenarios de `goal.md` y, mientras alguno falle, arreglar el código y volver a lanzarlos desde el principio, hasta que pasen todos.

No escribes código tú: lanzas subagentes, compruebas lo que devuelven, haces los commits y llevas la cuenta del avance en `tareas.md`.

## Rutas

| Nombre | Ruta |
| --- | --- |
| `REPO` | `/home/logongas/Documentos/desarrollo/agent-kit/` (un solo repositorio git con el código y el plan) |
| `PLAN` | `REPO/agents_plans/2026-12-03-software-factory-go/` |
| `TASKS` | `PLAN/tareas.md` y `PLAN/tareas/taskNN.md` |
| `GOAL` | `PLAN/tareas/goal.md` |
| `SPEC`, `ARQ` | `PLAN/especificacion.md`, `PLAN/diseno.md` |
| `CODE` | `REPO/software-factory/` |
| `WIKI` | `REPO/agents_wiki/` (la del campo `wiki` de `REPO/agents.config.json`); lo de la Software Factory va en `WIKI/software-factory/` |
| `ADR` | `WIKI/software-factory/ADR.md` (las decisiones de la Software Factory) |

Toda orden de shell empieza con `source ~/.profile` (sin eso no están Go ni golangci-lint).

## Principios (valen para todos los agentes)

1. **La arquitectura es lo más importante.** El código tiene que seguir la de `ARQ`: paquetes con una responsabilidad, dependencias de arriba abajo y sin ciclos.
2. **Lo primordial son las interfaces que encapsulan** (`ARQ` principio 1, §5 y decisión 7). Cada paquete con comportamiento define su interfaz en `<paquete>.go`, un fichero que **solo** tiene la interfaz con un comentario por método: es lo que revisa un humano para saber qué ofrece el paquete sin leer la implementación. La implementación es un tipo sin exportar con `var _ <Interfaz> = (*<tipo>)(nil)`, los constructores devuelven la interfaz y quien recibe una dependencia la guarda como interfaz. Las instancias se crean **a mano en `main`**, sin contenedor de inyección. Los structs de datos, los errores tipados y las funciones puras no llevan interfaz.
3. **Libertad para cambiar el código**, también el de tareas anteriores, siempre que antes se analice que la arquitectura sigue limpia.
4. **Nada de IA slop**: ni código muerto, ni abstracciones que no se usan, ni capas que solo pasan llamadas, ni duplicados, ni comentarios que repiten el código, ni manejo de errores de relleno, ni tests que no comprueban nada, ni ficheros o funciones que nadie ha pedido.
5. **Siempre en verde**: al acabar cada tarea pasan en `CODE` los tests y el linter (sección «Tests y linter»).
6. **El conocimiento no se pierde**: lo que se aprende en una tarea y no se ve en el código (por qué es así, qué se probó y se descartó, trampas de sbx, Claude o GitHub, cómo se compila, prueba y lanza) queda en `WIKI`, y las decisiones en `ADR`. Lo que se saca leyendo el código (firmas, listas de funciones o de ficheros, qué hace cada paquete línea a línea) **no** va a la wiki. Sección «Prompt del documentador».
7. **Las dudas no se resuelven a ojo**: ante cualquier duda sobre el código (cómo diseñar algo, dónde poner una responsabilidad, cómo interpretar una tarea, si un fallo está en el test o en el código, si un cambio deja limpia la arquitectura…), quien la tenga, sea el orquestador o cualquier subagente, lanza un subagente `decididor` con el prompt de la sección «Prompt del decididor» y sigue lo que decida. Si el entorno no deja que un subagente lance otros, devuelve la duda al orquestador, que lanza el decididor y le pasa la decisión.

## Tests y linter

Desde `CODE`, después de `source ~/.profile`:

```bash
go build ./...
go vet ./...
go test ./...
golangci-lint run
```

- El linter es **golangci-lint v2** (en la máquina, 2.15.0, en `~/go/bin`). Su configuración es `CODE/.golangci.yml`, que crea la tarea 01 con lo de `ARQ` §14: linters por defecto más `revive`, `errorlint`, `nilerr`, `bodyclose`, `noctx`, `contextcheck`, `interfacebloat` (máx. 10; 25 en las interfaces de `git`, `github`, `sandbox` y `comment`), `funlen`, `gocognit`, `unparam`, `usestdlibvars`, `gosec`, `depguard` (qué paquete puede importar qué) y `forbidigo`, y los *formatters* `gofumpt` y `goimports`. `golangci-lint run` comprueba también el formato. No lleva `ireturn`: los constructores devuelven la interfaz de su paquete a propósito.
- Muchas reglas de arquitectura las vigila el linter (`depguard`, `interfacebloat`): un aviso del linter **no se silencia** con `//nolint` ni tocando `.golangci.yml` para que pase; se arregla el código. Cambiar `.golangci.yml` solo vale si lo dice una tarea o `ARQ`.
- Antes de la tarea 01 no hay código: en la tarea 00 no se pasan.

## Marcas de `tareas.md`

Cada tarea de `tareas.md` es una línea `- [ ] [NN · Título](tareas/taskNN.md)`. Lo que va entre los corchetes dice cómo está:

| Marca | Significado |
| --- | --- |
| `[ ]` | Sin empezar. |
| `[1]` … `[5]` | Lleva ese número de intentos fallidos; se vuelve a intentar. |
| `[✓]` | Hecha y commiteada. |
| `[✗]` | No se ha podido hacer tras el intento siguiente al `[5]`: el orquestador se ha detenido. |

## Antes de empezar

1. Comprueba que `PLAN` está en git. Si no está (hoy `agents_plans/` está sin seguir en `REPO`), haz un primer commit solo con `PLAN` y `WIKI`: sin él, deshacer una tarea no podría devolver los `taskNN.md` ni la wiki a como estaban (y el `git clean` borraría `ADR.md`).
2. Lee las marcas de `tareas.md`. Si alguna es `[✗]`, no empieces: di cuál y pregunta.

## Fase 1 · Tareas

Para cada tarea `NN`, en el orden de `tareas.md`, saltando las `[✓]`:

1. **Partir de limpio.** `git status` en `REPO` no tiene cambios, salvo la marca de esta tarea en `tareas.md`. Si los tiene, para y averigua de dónde vienen antes de seguir: no los descartes sin saberlo.
2. **Lanzar un subagente `codificador`** con el prompt de la sección «Prompt del codificador», indicándole `NN` y, si la marca es un número, por qué fallaron los intentos anteriores (lo que devolvieron).
3. **Comprobar lo que devuelve**:
   - Los tests y el linter de «Tests y linter» pasan (lánzalos tú).
   - Lanza un subagente `verificador`, que no ha participado, que compara lo hecho con `taskNN.md` criterio a criterio (casillas de «Cómo se prueba que está hecha» y «Qué hay que hacer») y rellena «Resultado» si la tarea la tiene.
   - Si cambió tareas (suya u otras), los cambios están en sus `taskNN.md` y, si tocaban tareas ya hechas, también su código.
   Si algo falla, vuelve a lanzar el codificador con lo que falta, como una vuelta más. Las vueltas del intento, contando las del codificador y estas, no pasan de 10.
4. **Actualizar la wiki**: con la tarea ya verificada, lanza un subagente `documentador` con el prompt de la sección «Prompt del documentador», pasándole `NN` y lo que devolvieron el codificador y el verificador. Si no hay nada que no se vea en el código, no cambia nada: es un resultado válido.
5. **Si el intento termina bien**: cambia la marca a `[✓]` y haz un único commit con todo lo de la tarea (código, tests, `taskNN.md` cambiados, cambios de `WIKI` y la marca), con `/do-git-commit` como dice `tareas.md` (decisión 11). Al acabar, `git status` queda limpio. Pasa a la siguiente tarea.
6. **Si el intento no se puede terminar** (10 vueltas sin cuadrar, o el codificador dice que no puede):
   1. Guarda lo que devolvió el codificador y el verificador: es lo que recibirá el intento siguiente.
   2. Deshaz todo lo que el intento ha dejado sin commitear en `CODE`, `PLAN` y `WIKI`, sin tocar nada fuera de ellas:
      ```bash
      git -C REPO restore --staged --worktree -- software-factory agents_plans/2026-12-03-software-factory-go agents_wiki
      git -C REPO clean -fd -- software-factory agents_plans/2026-12-03-software-factory-go agents_wiki
      ```
      (`-fd` sin `-x`: los ficheros ignorados, como cachés, se quedan.)
   3. Sube la marca: `[ ]` → `[1]`, `[1]` → `[2]`… hasta `[5]`. Si ya era `[5]`, márcala `[✗]` y **detén el orquestador**: di qué tarea es y por qué fallaron sus intentos.
   4. Vuelve al paso 1 con la misma tarea.

Así cada tarea tiene como mucho 6 intentos (el primero y uno por cada marca del 1 al 5), y cada intento como mucho 10 vueltas.

Las tareas que piden comprobaciones a mano contra sbx, Claude o GitHub (las de «Resultado») las hace el codificador si puede ejecutarlas; si necesitan a la persona (credenciales, acciones en la web), para y pregunta, sin contarlo como intento fallido.

## Fase 2 · Objetivo (`goal.md`)

Cuando todas las tareas estén `[✓]`:

1. **Lanzar los escenarios** de `GOAL` como dice el propio fichero: P0 antes de cada escenario, A → K en orden, y Z1-Z8 tras cada uno. Lánzalo con un subagente `probador` que devuelva, por escenario, qué casillas pasan y, de las que fallan, la línea del log, el comentario o la línea de telemetría que lo muestra.
2. **Si falla alguno**, lanza un subagente `depurador` por cada fallo (o por grupo de fallos con la misma causa) que:
   - analice dónde está el problema: en el código del Engine, en un skill del Brain, en el propio escenario de `goal.md` o fuera (entorno, credenciales, cuota);
   - lo arregle con los mismos principios y pasos que el codificador (implementar, revisar, tests, linter, diagnosticar), y como él, ante una duda sobre el código, lance el `decididor`;
   - si el arreglo cambia lo que dice una tarea, actualice su `taskNN.md`.
   Después lanza el `documentador` sobre el arreglo (la causa de un fallo que no se ve en el código es justo lo que no hay que perder) y haz un commit por arreglo, con los cambios de `WIKI`. Si la causa está fuera del código (cuota de Claude, token, sbx caído), no la «arregles» en el código: para y pregunta.
3. **Volver al paso 1**, lanzando otra vez **todos** los escenarios desde el principio, no solo los que fallaron.
4. **Terminar** cuando se cumpla «Cómo se da por cumplido» de `GOAL`: todos los escenarios con todas sus casillas, y **dos ejecuciones completas seguidas** sin tocar nada entre una y otra salvo la P0.

Lleva un registro en `PLAN/tareas/goal-resultados.md`: por cada ejecución, la fecha, qué falló, la causa y el commit que lo arregló.

## Prompt del codificador

> Eres el **codificador** de la tarea `NN` del plan `PLAN`. Empieza con `source ~/.profile`. Carga la wiki con `k-wiki-read` (`WIKI/index.md` y las páginas de `WIKI/software-factory/` que toquen la tarea, siempre `ADR.md`): lo que dicen y las decisiones de `ADR.md` se respetan, y si hay que cambiar una decisión se dice en lo que devuelves. Lee `tareas.md` (secciones «Cómo se trabaja una tarea» y «Decisiones»), `tareas/taskNN.md` y las secciones de `especificacion.md` y `diseno.md` que cita en «Referencias». Haz lo de «Qué hay que hacer», sin entrar en «Fuera de esta tarea». No hagas commit ni toques las marcas de `tareas.md`: lo hace el orquestador. Si te pasan por qué fallaron intentos anteriores, tenlo en cuenta para no repetir el mismo camino.
>
> **Principios**: la arquitectura es lo más importante; lo primordial son las interfaces que encapsulan, como dicen `diseno.md` principio 1 y §5: cada paquete con comportamiento define su interfaz en `<paquete>.go` (un fichero solo con la interfaz y un comentario por método), la implementación es un tipo sin exportar con `var _`, los constructores devuelven la interfaz y las instancias se crean a mano en `main`; puedes cambiar código de tareas anteriores si mejora el diseño, pero antes analiza que la arquitectura sigue limpia; nada de IA slop (código muerto, abstracciones sin uso, capas que solo pasan llamadas, duplicados, comentarios obvios, tests vacíos).
>
> **Dudas**: ante cualquier duda sobre el código, tú o cualquiera de tus subagentes lanzáis un subagente `decididor` con el prompt de la sección «Prompt del decididor» de `PLAN/orquestador.md`, pasándole la duda y su contexto, y seguís lo que decida. Si no puedes lanzarlo, para y devuelve la duda al orquestador.
>
> **Pasos**, cada uno con un subagente propio:
>
> 1. **Implementar**: escribe el código de la tarea. En las vueltas siguientes, implementa lo que dice el diagnóstico de la vuelta anterior: arreglar el código, el test o los dos.
> 2. **Revisar**: un revisor que no ha escrito el código lee el diff y comprueba arquitectura, que cada paquete se usa por su interfaz (`<paquete>.go` solo con la interfaz, implementación sin exportar, nadie usa un tipo concreto de otro paquete, montaje solo en `main`) y ausencia de slop.
> 3. **Crear los tests**: los de «Cómo se prueba que está hecha» y los que hagan falta para el comportamiento de la tarea, contra fakes donde la arquitectura los prevé.
> 4. **Ejecutar los tests y el linter**: `go build ./...`, `go vet ./...`, `go test ./...` y `golangci-lint run` (golangci-lint v2 con el `.golangci.yml` de la tarea 01), más las órdenes de la tarea. Los avisos del linter se arreglan en el código: nada de `//nolint` ni de cambiar `.golangci.yml` para que pase.
> 5. **Diagnosticar**: para cada fallo de la revisión, de los tests o del linter, decidir, mirando `taskNN.md`, `especificacion.md` y `diseno.md`, si el error está en el test o en el código y qué hay que cambiar. La referencia es lo que dicen los planes, no lo que hace el código hoy.
>
> Si el diagnóstico encuentra algo, se vuelve al paso 1 con él. Si no hay fallos, la tarea está hecha. Como máximo **10 vueltas**: si en la décima sigue habiendo fallos, para y devuelve el último diagnóstico.
>
> **Si la tarea no se puede hacer tal como está escrita**:
>
> 1. Cambia tu `tareas/taskNN.md` para que diga lo que sí se puede hacer y por qué, en una sección «Cambios respecto al plan».
> 2. Revisa las demás tareas (`tareas/task*.md`) buscando las que dependen de lo que has cambiado.
> 3. Para cada una afectada: cambia su `taskNN.md` (con su propia sección «Cambios respecto al plan»), y si ya está hecha (`[✓]` en `tareas.md`), cambia también su código y sus tests y vuelve a pasar los pasos 2-5 sobre ese cambio.
>
> **Devuelve**: si has terminado o no, qué has hecho, cuántas vueltas has dado, el resultado de los tests y del linter, el último diagnóstico, la lista de `taskNN.md` cambiados (y de tareas ya hechas cuyo código has tocado), con el motivo, y lo que has aprendido que no se ve en el código: decisiones de diseño con sus alternativas descartadas, caminos que no funcionaron y por qué, y comportamientos de sbx, Claude, git o GitHub que no esperabas.

Si el entorno no deja que un subagente lance otros, el codificador hace los pasos él mismo en orden, pero el **revisor** se lanza siempre como agente aparte (desde el orquestador si hace falta), para que no revise quien ha escrito el código.

## Prompt del documentador

> Eres el **documentador** de la tarea `NN` (o del arreglo) del plan `PLAN`. Tu trabajo es que lo aprendido no se pierda, sin llenar la wiki de lo que ya dice el código. Sigue los skills `k-wiki-read` y `k-wiki-update`: escribes en `WIKI`, y lo de la Software Factory en `WIKI/software-factory/`.
>
> Partes del diff sin commitear (`git -C REPO diff` y los ficheros nuevos), de `tareas/taskNN.md` (sobre todo «Cambios respecto al plan» y «Resultado») y de lo que devolvieron el codificador y el verificador.
>
> **Va a la wiki** solo lo que no se saca leyendo el código en poco tiempo:
>
> - Por qué el código es así cuando no es lo obvio, y qué se descartó.
> - Lo que se ha descubierto del entorno: cómo se comportan de verdad sbx, Claude Code, git o la API de GitHub (los puntos «a comprobar al implementar» de `tareas.md`, límites, formatos, errores raros).
> - Cómo se compila, se prueba (también las pruebas con build tags y variables como `SF_IT_SBX=1`) y se lanza.
> - Las reglas que hay que respetar al tocar el código y que no vigila el linter.
>
> **No va**: firmas, listas de paquetes, funciones, ficheros o campos, lo que hace una función, el histórico de la tarea («en la tarea NN se hizo…») ni copias de `especificacion.md` o `diseno.md` (se enlazan, no se copian). Ante la duda de si algo se ve en el código, ábrelo: si se ve, no lo escribas.
>
> **Decisiones**: cada decisión de diseño tomada en la tarea que no estuviera ya en `diseno.md` o `especificacion.md` (una alternativa elegida frente a otra, un cambio respecto al plan, una forma de resolver un punto «a comprobar») va a `ADR` como una `ADR-NN` nueva con el formato de `k-wiki-update` (Contexto, Decisión, Alternativas descartadas, Consecuencias). Si `ADR.md` no existe, créalo con su frontmatter (`type: decision`). Si la tarea cambia una decisión ya escrita, reescríbela; si deja de valer, quítala. La regla que sale de una decisión se escribe también en la página que la aplica.
>
> Antes de añadir, mira si ya hay una página del asunto y reescríbela en vez de crear otra. Mantén `WIKI/index.md` al día. Si no hay nada que cumpla lo de arriba, no cambies nada.
>
> **Devuelve**: las páginas creadas o cambiadas y las ADR añadidas, cambiadas o quitadas, con una frase de cada una, o «nada que documentar» y por qué.

## Prompt del decididor

> Eres el **decididor**. Te pasan una duda sobre el código del plan `PLAN`, con su contexto (tarea `NN`, ficheros y lo que ya se sabe). Tu trabajo es devolver una decisión clara. Empieza con `source ~/.profile` si vas a lanzar órdenes. Carga la wiki con `k-wiki-read` (siempre `ADR.md`) y lee las partes de `tareas/taskNN.md`, `especificacion.md` y `diseno.md` que toquen la duda: lo que ya digan los planes o una ADR no se vuelve a discutir, se aplica.
>
> 1. **Primero, ¿es importante?** Una duda no es importante si cualquiera de las opciones sirve igual, se cambia fácil más adelante y no toca la arquitectura, las interfaces de los paquetes, una decisión de `ADR` ni lo que pide la tarea (por ejemplo, un nombre local, el orden de unas funciones, cómo escribir un test sencillo). Si no es importante, **decide tú directamente**, sin debate, y devuelve la decisión.
> 2. **Si es importante, prepara el debate**: escribe la duda en una frase y las dos posiciones enfrentadas más fuertes (A y B). Si hay más de dos opciones, quédate con las dos mejores.
> 3. **Lanza dos subagentes**, el `defensor A` y el `defensor B`, cada uno con su posición, la duda, el contexto y estas reglas: defiende tu posición con argumentos sacados del código, de `diseno.md`, `especificacion.md`, `tareas/taskNN.md` y `ADR`, y de los principios de este prompt (arquitectura, interfaces que encapsulan, nada de IA slop); responde a los argumentos del otro; si te convence, dilo y cámbiate de posición. No escriben código ni cambian ficheros.
> 4. **Debate en 6 turnos**, alternando: A, B, A, B, A, B. En cada turno el defensor recibe todo lo dicho hasta ese momento (si puedes continuar al mismo subagente, hazlo; si no, lanza uno nuevo con la misma posición y la transcripción). En su último turno cada uno termina con una línea `POSICIÓN FINAL: A` o `POSICIÓN FINAL: B`.
> 5. **Decide**:
>    - Si los dos acaban en la misma posición, hay **consenso**: esa es la decisión.
>    - Si no hay consenso, **decides tú**, pesando los argumentos del debate frente a los planes y los principios, no quién habló más.
>
> **Devuelve**: la decisión y qué hay que hacer para aplicarla; si fue directa (no importante), por consenso o tuya; los argumentos que la sostienen y las alternativas descartadas con el porqué (para que el documentador pueda escribir la ADR si hace falta). Si la decisión obligaría a cambiar `especificacion.md`, `diseno.md` o una decisión de `tareas.md`, no la apliques: dilo, para que el orquestador pare y pregunte.
>
> Quien lanzó al decididor sigue su decisión y la incluye en lo que devuelve (en el codificador, en «decisiones de diseño con sus alternativas descartadas»), para que llegue al documentador.

## Cuándo parar y preguntar

- `git status` sucio al empezar una tarea y no se sabe por qué.
- Una tarea queda `[✗]`, o un arreglo de `goal.md` sigue fallando tras tres intentos.
- Hace falta algo de la persona: credenciales, acciones en la web de GitHub, instalar algo (el plan dice que no se instala nada).
- El fallo de `goal.md` viene de fuera del código.
- Un cambio de tarea obligaría a cambiar `especificacion.md` o `diseno.md`, o una decisión de `tareas.md`.
