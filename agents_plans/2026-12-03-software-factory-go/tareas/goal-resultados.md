---
title: Resultados de goal.md
description: Registro de cada ejecución de los escenarios de goal.md: qué falló, la causa y el commit que lo arregló.
---

# Resultados de `goal.md`

## Ejecución 1 · lote A-E · 2026-12-06

Binario compilado desde `software-factory/` en `/tmp/sf-orq/sf` (commit 688404a). Utilidades en `/tmp/sf-orq/goal-env.sh`. P0 antes de cada escenario y Z1-Z8 después.

Resumen: A1, A2, A3, B1, B2, B3, C1-C7, D y E1, E3 pasan. **A4 no se ha ejecutado** (la orden con `git push -f` fue bloqueada por el permiso). **E2 y E4 fallan** (Engine).

### A · Arranque y configuración

| Casilla | Resultado |
| --- | --- |
| A1.1 sin `rama`: sale ≠ 0 y dice «falta el campo obligatorio rama» | pasa (salida=1) |
| A1.3 permisos 644: avisa y sigue; salida 0 | pasa («la configuración lleva el token y no tiene permisos 600 … permisos=0644», salida=0) |
| A1.4 token inventado: sale ≠ 0 «token no válido» | pasa (salida=1, «GitHub no disponible, token no válido: GET /user: 401 Bad credentials») |
| A2 el segundo sale enseguida ≠ 0 con cerrojo ocupado | pasa (salida=1 en 0 s, «ya hay una factoría de logongas/prueba-bucle-ralph en esta máquina … cerrojo ocupado») |
| A2 el primero sale con 0 en < 30 s | pasa (`salida=0 en 0 s`) |
| A2 después `sf_once 999999` sale con 0 | pasa |
| A3 dos arranques salen con 0 y dicen «no hay issues» | pasa |
| A3 tablero n.º 2, enlazado, 9 columnas en orden, mismos ids | pasa (ids idénticos antes y después; colores GRAY, GRAY, BLUE, YELLOW, ORANGE, PURPLE, GREEN, RED, PINK) |
| A3 etiqueta `agente trabajando` color D93F0B | pasa |
| A3 `$WORK/clon` en `developer`, igual que origin, sin cambios, sin `issue-*` | pasa |
| A3 plantilla `software-factory-java-angular:<hash>` y la 2.ª no la reconstruye | pasa (`software-factory-java-angular 390fd1967d62`; 0 «construyendo la plantilla») |
| A3 aviso «persona es la cuenta del token» | pasa |
| A4 (todas las casillas) | **no ejecutado**: ver abajo |

Z1-Z8 tras A1, A2 y A3: limpios.

**A4 bloqueado**: el permiso automático denegó la orden que incluye `git push -qf origin e2e-sin-proyecto` (el paso 1 del escenario). La orden entera se rechazó antes de ejecutar nada. No se ha buscado otro camino. Hay una contradicción entre la regla «Nunca forzar nada» y el paso 1 de A4, que usa `-f` (la regla 5 de `goal.md` lo permite solo para esa rama). Si `e2e-sin-proyecto` no existe en el remoto (es el caso, `sha e2e-sin-proyecto` devolvió vacío), el push normal sin `-f` bastaría; el `-f` solo hace falta si la rama quedó de una ejecución anterior.

Observación de `goal.md` (A3.1): `gh project field-list ... .options` solo devuelve `id` y `name`, no los colores, aunque el texto dice «ids y colores». Los colores se han leído con GraphQL (`projectV2.field(name:"Status") ... options{id name color}`).

### B · Sincronización y elección

| Casilla | Resultado |
| --- | --- |
| B1 sale 0; columna Backlog e issue status Backlog | pasa (`issue en Backlog`, `issue status puesto status=Backlog`; REST `status.name`=Backlog) |
| B1 no se ha cogido: sin comentarios, sin rama, sin sandbox, sin telemetría | pasa |
| B1 2.ª `sf_once` sin «issue en Backlog» ni «issue status puesto» | pasa (0 coincidencias) |
| B2 sale 0 y «issue saltado … bloqueado por 1 issues abiertos» | pasa |
| B2 X sigue en Pendiente, sin comentarios ni rama | pasa |
| B3 sale 0; `### Respuesta no recogida` con `@persona` y motivo, sin marca de ronda | pasa |
| B3 Humano; sin `sesiones/`; telemetría con vuelta `respuesta` iniciada y `bien` | pasa |

Z1-Z8 tras B1, B2 y B3: limpios.

### C · Ronda de dudas

| Casilla | Resultado |
| --- | --- |
| C1 sale 0 | pasa |
| C1 `issue-N` existe, salida de developer | pasa |
| C1 commits `[Humano] ...` que solo tocan `dudas.md` | pasa (0722622, un solo fichero) |
| C1 orden: `### Fase: Humano` (Antes y Motivo) y la ronda | pasa |
| C1 ronda: marca con SHA completo, título, mención, pasos numerados, casillas, recomendada primera, «Otra» última | pasa |
| C1 Humano, *In review*, sin etiqueta, sin sandbox | pasa |
| C1 telemetría `iniciada`, `decidir-fase` con `donde: sandbox`, final `bien`; ficheros de `sesiones/`; `entrada.json` sin comentarios | pasa (`"comentarios":[]`) |
| C2 `### Falta algo en tu respuesta` | pasa |
| C2 SHA sin cambios, Humano, sin sandbox | pasa |
| C3 `### Respuesta no recogida` por rama cambiada, Humano, sin commits de la fábrica, sin agente | pasa |
| C4 nueva ronda `dudas` con el SHA actual | pasa (125489b…) |
| C5 sale 0; commit `[Humano] Dudas resueltas...` solo en `agents_plans/<N>-<slug>/` | pasa |
| C5 comentario sin «Falta algo», con `- **Commits**:` y SHA publicado tras el push | pasa |
| C5 Pendiente y el sandbox sigue | pasa |
| C5 telemetría `respuesta` `bien` y sesión `respuestas-dudas` | pasa |
| C6 `Respuesta no recogida` «la última ronda ya se aplicó»; Humano; sin agentes ni commits | pasa |
| C7 sandbox y reglas de red ya no existen | pasa, pero vacía (ver abajo) |

Z1-Z8 tras C: limpios. Z7 imprime «SHA … no existe» solo para los ids de comentario que salen en las URLs `#issuecomment-…` (falsos positivos del chequeo, no del Engine).

Observaciones:
- **C2 lanza un agente** (`respuestas-dudas`, 7 s de Claude) solo para detectar que no hay casilla marcada. `goal.md` no lo prohíbe en C2 (sí en C3 y C6). Es lo que dice la 6.3 para `dudas`, pero cuesta una sesión.
- **C7 es vacía**: el sandbox `issue-N` ya lo había borrado el arranque de la vuelta de C6 (`sandbox limpio sin subir nada … operación=borrarlo`), porque la tarjeta estaba en Respondido. Cuando llega C7 ya no hay nada que limpiar. Para que C7 pruebe algo, habría que cerrar el issue antes de C6, o comprobar la limpieza de un issue cerrado en Pendiente. Propuesta de corrección de `goal.md`: en C7, comprobar que el sandbox existía antes de cerrar (`sandboxes | grep -x ...`) y, si no, volver a Pendiente con C4/C5 antes de cerrar.
- `sbx policy ls` no tiene reglas por sandbox de la factoría (solo `default-deny-all`, `local-policy` y una de `claude-educaflow`, que no se ha tocado).

### D · Tope de vueltas y descarte

| Casilla | Resultado |
| --- | --- |
| D1 vuelta normal: `### Fase: Planeando`, tarjeta en Planeando, `### Informe de vuelta · Planeando` con campos fijos y SHA | pasa (c56b2b6) |
| D2 ronda `### Tope de vueltas` (marca `dudas`), `D-tope` con 4 opciones, cita fase y motivo | pasa |
| D2 sin sesiones nuevas, final `normal`/`bien`, Humano, sin sandbox | pasa (8 ficheros antes y después; vuelta 2 iniciada y bien) |
| D2 `D-tope` no está en `dudas.md` | pasa |
| D3 `### Cerrado sin fusionar` con `<!-- factory:telemetria -->` y tablas | pasa |
| D3 Hecho, cerrado *not planned*, rama conservada, sin sandbox, developer igual | pasa |

Z1-Z8: limpios.

Observación: D3 lanza una sesión `respuestas-dudas` (7 s de Claude) antes de descartar.

### E · Fallos y ronda `fallos`

| Casilla | Resultado |
| --- | --- |
| E1 todas salen con 0 | pasa |
| E1 tras la 1.ª y la 2.ª: sin comentario nuevo, Pendiente, final `fallo` con motivo «varias carpetas de planes», log lo dice | pasa |
| E1 a la 3.ª: ronda `### Fallos: falta tu ayuda` (marca `fallos`) con tabla de fallos, `Reintentar`, `Cerrarlo sin fusionar`; Humano | pasa |
| E1 ninguna sesión de agente | pasa (solo `telemetria.jsonl`) |
| E2 `### Falta algo en tu respuesta`; Humano; misma ronda | **falla** |
| E3 `### Reintentar`; Pendiente; vuelta `respuesta` `bien` | pasa |
| E3 la siguiente `sf_once` ya no falla por las carpetas (lanza `decidir-fase`) | pasa (`decidir-fase` y luego `do-factory-fase-planeando`, informe de vuelta) |
| E4 `### Cerrado sin fusionar` con telemetría; Hecho; *not planned*; rama conservada | **falla** |

**E2 falla.** Prueba: log de la vuelta 4 (`tipo=respuesta`): `vuelta fallida motivo="varias carpetas de planes"` y `fallos seguidos: se abre la ronda fallos fallos=4`. En vez de «Falta algo en tu respuesta» la fábrica publicó una **segunda ronda `fallos`** idéntica (comentario 7453909860, misma marca `fallos:40:ba4a8f8…`, con 4 filas de fallos en vez de 3). Telemetría: `{"vuelta":4,"tipo":"respuesta","resultado":"fallo","motivo":"varias carpetas de planes"}`.

**E4 falla por lo mismo.** Con «Cerrarlo sin fusionar» marcada, la vuelta 4 (`tipo=respuesta`) acaba con `vuelta fallida motivo="varias carpetas de planes"` y `fallos=4`, se publica otra ronda `fallos` y el issue sigue abierto en Humano con su rama. El descarte nunca llega a ejecutarse.

Causa probable, en el Engine: `software-factory/engine/internal/factory/respond.go:78-82` llama a `findFolder` al empezar `respond` (antes de `readRound`, `applyFailures` o `answer`). Con dos carpetas `agents_plans/<N>-*` devuelve `failure{"varias carpetas de planes"}` (`session.go:771`), así que la respuesta a una ronda `fallos` causada por esas mismas carpetas nunca se lee: no se puede ni pedir «Falta algo», ni reintentar, ni descartar, mientras sigan las dos carpetas. La persona solo puede salir arreglando la rama a mano (como hace E3). Va contra la 6.9: «ninguna o las dos → comentario Falta algo… y Humano con la misma ronda» y «Cerrarlo sin fusionar → descarte». Arreglo sugerido (no aplicado): en `respond`, no hacer fallar la vuelta por `findFolder` cuando la ronda es `fallos` (o dejar `t.folder` vacío y que solo lo necesiten las rondas `dudas`/`cerrar`/`conflictos`), y que los fallos de la propia vuelta de respuesta no cuenten para abrir otra ronda `fallos`.

Z1-Z8 tras E1-E3 y E4: limpios (salvo el sandbox del issue de E3 en Planeando, que es válido mientras el issue sigue en una fase y lo borró la P0 siguiente).

Observación: como la vuelta de respuesta fallida cuenta como fallo, tras E2 el contador pasó a 4 y se publicó una ronda duplicada; en E3 se marcó la casilla en la última de las dos (la que lee el Engine).

### Issues creados

Todos `[e2e:...]` y cerrados *not planned* (por la P0 o por el propio escenario): #34 (B1), #35 y #36 (B2), #37 (B3), #38 (C), #39 (D), #40 (E1-E3), #41 (E4). Las ramas `issue-38` e `issue-39` (conservadas a propósito por C7/D3 y que la P0 no borra porque solo mira issues abiertos) se han borrado al final a mano. Quedan en GitHub `issue-12`, `issue-13`, `issue-21`, `issue-22` y `master`, que no son de esta ejecución y no se han tocado.

Observación sobre `goal.md`: la P0 no borra las ramas `issue-N` de issues ya cerrados (C7, D3 y los descartes de E4 las dejan). No molestan, pero se acumulan.

Estado final: ningún issue abierto, ningún Engine vivo, ningún sandbox `logongas-prueba-bucle-ralph-c1ee8d-*`.

## Ejecución 1 · lote F-H · 2026-12-06

Binario compilado de nuevo desde `software-factory/` (commit 0f4d9a3) en `/tmp/sf-orq/sf`. Utilidades regeneradas a partir del bloque «Utilidades», la `p0` y la `z7` del `goal.md` actual (`/tmp/sf-orq/goal-env2.sh`, `/tmp/sf-orq/zz.sh`). P0 antes de cada escenario y Z1-Z8 después.

Resumen: F1, F2, G y H pasan todas sus casillas, salvo dos que no se han podido comprobar (marcadas abajo): la última de F2 (no se monta el caso) y «el issue status es *In progress* en las fases» de H (no se ve a posteriori). Del código de salida de `parar_engine` en H solo se mide que sale en 1 s.

### F · Parada por señal y caída (issue #42)

| Casilla | Resultado |
| --- | --- |
| F1 sale con 0 en menos de 2 min y sin procesos hijos | pasa (`salida=0 en 2 s`; el `pgrep` de la orden `sbx --no-input exec -w … issue-42 timeout 7200 claude -p /do-factory-fase-planeando …` tenía una línea antes y ninguna después) |
| F1 `sha issue-N` sigue siendo `S`; sin informe de vuelta nuevo | pasa (`8141d73…` antes y después; solo estaba `### Fase: Planeando`) |
| F1 telemetría: la final de la vuelta es `cortada`; sin etiqueta | pasa (`{"vuelta":1,"sesion":"vuelta","resultado":"cortada"}`; sin etiqueta) |
| F1.4 el log dice que la limpieza devuelve el sandbox a `origin/issue-N` y la vuelta se repite con número mayor; la cortada no cuenta como fallo | pasa (`sandbox limpio sin subir nada … operación="devolverlo a refs/remotes/origin/issue-42"`, `issue elegido vuelta=2`, vuelta 2 `bien`, commit subido) |
| F2 la vuelta `V` (3) tiene `iniciada` y ninguna final | pasa (`{"vuelta":3,"sesion":"vuelta","resultado":"iniciada"}`; T=8 líneas) |
| F2.2 el arranque quita la etiqueta y no sube nada: `sha issue-N` = `S` | pasa (etiqueta `agente trabajando` antes de `sf_once 999999`, ninguna después; `sha` igual) |
| F2.2 no toca la telemetría: `T` líneas y `iniciada` de `V` sin final | pasa (8 y 8) |
| F2.3 la vuelta nueva lleva número mayor que `V`; la `iniciada` de `V` sigue sin final | pasa (vuelta 4) |
| F2.3 la cortada cuenta como fallo en la ronda `fallos` | **no comprobada**: el propio `goal.md` dice que solo se mira si se monta el caso de fallos seguidos con la caída dentro, y no se ha montado. |

Z1-Z8 tras F1 y tras F2: limpios (Z3: queda `…-issue-42`, que es válido mientras el issue está en una fase; Z8 en F2 marca la vuelta 3 sin final, que es lo que rompe el escenario a propósito).

Observación: en F2.3 la vuelta 4 acabó con `decidir-fase` → Humano (ronda `dudas`, «la lista de planes del issue pide task.md, que no es un plan de la fábrica»). Es criterio del agente; no tumba nada.

### G · Seguridad del sandbox (issue #43)

La vuelta de `sf_once` llegó a Planeando y el sandbox `…-issue-43` existía.

| Casilla | Resultado |
| --- | --- |
| `curl https://api.github.com` dentro del sandbox imprime `403` | pasa (`403`, rc 0) |
| `git ls-remote origin` dentro falla; `~/.config/gh` y `~/.git-credentials` no existen | pasa (`remote: Blocked by local rule for github.com:443`, `fatal … 403`, rc 128; `ls: cannot access` los dos) |
| `~/.claude/skills` tiene los `do-factory-*` y existe `~/factory/entrada.json` | pasa (11 `do-factory-*` más `k-wiki` y `synced`; `/home/agent/factory/entrada.json`) |
| `sbx secret ls -g` sin el secreto `github` | pasa (solo `anthropic`) |
| ninguna sesión con `git push` ni respuesta de `api.github.com` | pasa (`grep -lE` sin ficheros) |
| al acabar: cerrar y `sf_once 999999` borra el sandbox | pasa (`sandbox limpio sin subir nada … operación=borrarlo`) |

Z1-Z8 limpios.

### H · Recorrido completo y cierre (issue #44)

No salió ninguna ronda `dudas`. Duración de pared de Pendiente a cierre: 18 min (09:26:57 a 09:45:06; ~4,5 min de ellos, la espera de `espera_min` tras mover a Respondido). Bloque «Cerrado»: **12 sesiones, 9 min 11 s, 6 vueltas, 4,17 $** (opus-5-5 2,77 $; sonnet-5-5 1,39 $; estimado a precio de lista).

| Casilla | Resultado |
| --- | --- |
| Cada vuelta deja `### Fase` e `### Informe de vuelta · <Fase>` con los 7 campos; commits en `origin/issue-N`; publicado después del push | pasa (Planeando, Implementando, Creando tests y Depurando; 8307242, f45f951, 892580a, 759ea8d, todos antecesores de `issue-44`; Z7 limpio) |
| La tarjeta solo pisa Pendiente, fases y Humano | pasa (log: Planeando, Implementando, Creando tests, Depurando, Humano; luego Hecho al cerrar) |
| El issue status es *In progress* en las fases | **no comprobada**: el Engine lo pone dentro de `move` sin escribir nada en el log y el escenario no da modo de mirarlo a posteriori. Sí se vio *In review* en Humano y el log `issue status puesto status="In progress"` al coger Respondido. |
| Los SHA de todos los informes siguen dentro de `issue-N` | pasa |
| `### Verificación` antes de la ronda: **Rama** `issue-44 en 759ea8d`, **Resultado** bien | pasa |
| Ronda `cerrar`: marca con el SHA de `issue-N`, `compare/developer...issue-44`, commits, `diff --stat`, mensaje de la fusión, las dos casillas, sin sandbox | pasa (`<!-- factory:humano:cerrar:44:759ea8d7… -->`; `sandboxes` vacío) |
| Un solo commit `feat(#N): <título>` sobre `D1`, con autor de la cuenta del token y `telemetria.jsonl` | pasa (`d1a1b92 Lorenzo González <1575626+logongas@users.noreply.github.com> feat(#44): [e2e:H] 20261206-092653 Subtítulo en la página principal`; incluye `telemetria.jsonl`) |
| `D0` y `D1` antecesores; la diferencia `B`..`developer` sin `e2e` es solo la telemetría | pasa (`1 file changed, 22 insertions(+)`: la telemetría) |
| `### Cerrado` con **Fusionado en `developer`** y SHA, **Red de seguridad** bien, **Rama** borrada y bloque `<!-- factory:telemetria -->` con tablas por sesión, fase, modelo y JSON | pasa |
| `issue-N` ya no existe; sin sandboxes; Hecho; cerrado como completado después del «Cerrado» | pasa (comentario 08:44:59Z, cierre 08:45:05Z, `closed completed`) |
| Telemetría con una línea por sesión (`decidir-fase`, `do-factory-fase-*`, `respuestas-cerrar`), `red de seguridad` con `donde: verificar` y las de `vuelta` | pasa (24 líneas; 2 de `red de seguridad`, en las vueltas 5 y 6) |
| `parar_engine` sale con 0 | **sin medir**: el Engine se lanzó en una orden de shell anterior, así que `wait` no vale; salió en 1 s tras el TERM, pero el código no se pudo leer. |

Z1-Z8 limpios (Z5 con `issue-44` borrada: `git log $D0..origin/developer -- .claude/skills/do-proyecto` vacío; el primer `git log origin/developer..origin/issue-44` da `bad revision`, esperado).

### Observaciones sobre `goal.md` y el Engine

- Z5 en un issue cerrado: la primera orden falla con `bad revision` si la rama ya no existe. Está dicho en la regla, pero el `z` generado debería saltarla.
- La casilla «issue status *In progress* en las fases» de H no se puede comprobar sin consultar durante la fase (por ejemplo con `gh api repos/$R/issues/$N --jq .status.name` en un bucle). Propuesta: añadir esa lectura a la espera.
- F2.3, última casilla: el caso «dos fallos y después una caída» no se monta en el escenario. Si se quiere comprobar, hay que escribirlo (hoy es texto condicional).
- El Engine no escribe ninguna línea de log al recibir la señal de parada (ni en F1 ni en H): solo se ve que el proceso sale.
- `esperar_ronda` de `dudas` en H no se usó: la espera de la ronda `cerrar` necesitó un bucle propio porque H puede pasar por rondas `dudas` (como dice el paso 3).

### Issues creados y estado final

#42 (F) cerrado not planned por la P0; #43 (G) cerrado not planned por el propio escenario; #44 (H) cerrado completed por el Engine, fusionado en `developer` como `d1a1b92`. Ramas `issue-42`, `issue-43` y `issue-44` borradas. Quedan `developer`, `master` e `issue-12/13/21/22` (ajenas, no tocadas). Ningún issue abierto, ningún Engine vivo, ningún sandbox de la factoría.

## Ejecución 1 · lote I-K y F3 · 2026-12-06

Binario compilado de nuevo desde `software-factory/` (commit f34f91d) en `/tmp/sf-orq/sf`. Utilidades extraídas tal cual del bloque «Utilidades», de `p0`, `z5` y `z7` del `goal.md` actual (`/tmp/sf-orq/goal-env3.sh`, más una función `zz` que agrupa Z1-Z8). P0 antes de cada escenario y Z1-Z8 después.

Resumen: **I, J, K y F3 pasan todas sus casillas.** No hay ningún fallo del Engine. Dos cosas raras, sin casilla que las recoja, van al final.

### I · La red de seguridad del cierre falla (issue #45)

| Casilla | Resultado |
| --- | --- |
| Pasos 1-4 de H hasta la ronda `cerrar`; `parar_engine` | pasa (`salida=0 en 1 s`; `Humano\|In review` en las muestras de `$ST`; en las fases siempre `In progress`) |
| `### Verificación` con **Rama** `developer` con el squash y **Resultado** falla con las últimas líneas de la salida, sin `<!--` | pasa (`[ERROR] ... E2eRoto20261206-095320.java:[1,16] reached end of file while parsing`) |
| `sha developer` sigue siendo `D`; `$WORK/clon` en `developer` igual que origin | pasa (`d1a1b92` antes y después; `## developer...origin/developer`) |
| Issue abierto, en Pendiente, con la rama `issue-N` | pasa (log: «la red de seguridad del cierre falla: no se sube nada y el issue vuelve a Pendiente») |
| Paso 4: `### Respuesta no recogida` porque la ronda ya se usó | pasa («la última ronda ya se aplicó», Humano) |
| Paso 5: la fábrica arregla la compilación pasando por Depurando y vuelve a `### Verificación` bien y a la ronda `cerrar` | pasa (`### Fase: Depurando`, informe, `### Fase: Terminado`, `### Verificación` en `issue-45 en 5043f2b`, nueva ronda `cerrar` con ese SHA) |
| Paso 6: las comprobaciones del paso 6 de H | pasa: un solo commit `bc25a6b feat(#45): <título>` encima de `D1`, autor `Lorenzo González <1575626+logongas@users.noreply.github.com>`, con `telemetria.jsonl`; la diferencia con `issue-N` (`B`) sin `e2e` es solo la telemetría (39 líneas); `### Cerrado` con **Fusionado en `developer`**, **Red de seguridad** bien, **Rama** borrada y bloque de telemetría; rama borrada; cerrado `completed` a las 09:27:33Z, 6 s después del comentario (09:27:27Z); Hecho; sin sandboxes; telemetría con `decidir-fase`, `do-factory-fase-*`, `respuestas-cerrar` (vueltas 7 y 11), `red de seguridad` con `donde: verificar` (`mal` en la vuelta 7, `bien` en la 10 y 11) |
| `parar_engine` final | pasa (`salida=0 en 1 s`) |

Z1-Z8: limpios. Z8: la vuelta 5 acaba en `fallo` (ver más abajo), todas tienen `iniciada` y final.

### J · Conflicto al cerrar y ronda `conflictos` (issue #46)

| Casilla | Resultado |
| --- | --- |
| Ronda `### Conflicto: falta tu ayuda` con marca `conflictos:46:<SHA issue-N>:<DJ>`, el fichero en la lista, `git merge <DJ>`, `Ya está resuelto` y `Cerrarlo sin fusionar` | pasa (marca `conflictos:46:61d8079…:8cfc51d…`, `e2e/20261206-102824-j.txt`; log «conflicto al traer la rama de desarrollo para cerrar») |
| `developer` sigue en `DJ`; issue en Humano y abierto | pasa |
| Paso 5, sin marcar nada: `### Falta algo en tu respuesta`; Humano; misma ronda | pasa (log «respuesta sin una sola casilla ronda=conflictos»; mismo id de ronda; sesiones 40 antes y después) |
| Paso 6, conflicto sin resolver: `### Falta algo en tu conflicto` con las marcas de conflicto en el fichero; Humano; misma ronda; sin agente | pasa (log «conflicto sin recoger reescrita=false sinmerge=false bloques=1»; «quedan marcas de conflicto en `e2e/20261206-102824-j.txt` (líneas 1)»; sesiones sin cambios) |
| Paso 7, resuelto bien: `### Conflicto recogido`; Pendiente; sin agente | pasa (`conflicto recogido commit=05fc67f`; 0 «agente lanzado» en ese log; `issue-N` contiene `DJ`) |
| Paso 8: las comprobaciones de H; `e2e/<RUN>-j.txt` en `developer` como lo resolvió la persona | pasa: `fcf5727 feat(#46): …` único encima de `D1` con el autor de la cuenta del token; el fichero en `developer` contiene `resuelto`; diferencia con `issue-N` solo la telemetría; `### Cerrado` completo; rama borrada; cerrado `completed` a las 09:51:55Z, después del comentario (09:51:48Z); Hecho; sin sandboxes |

Z1-Z8: limpios.

### K · Conflicto al traer la rama de desarrollo, con agente `fusionar` (issue #47)

El agente lo dejó **sin resolver** (los dos lados cambian la misma línea con valores contradictorios).

| Casilla | Resultado |
| --- | --- |
| Se lanza una sesión `fusionar` | pasa (`agente lanzado tipo=fusionar`, 19,8 s; telemetría `fusionar` `donde: sandbox`; los cuatro ficheros en `sesiones/`) |
| O resuelto | no aplica |
| O sin resolver: `### Informe de vuelta · Fusionando` con «conflicto sin resolver», ronda `conflictos` con los dos SHA en la marca; `origin/issue-N` sin merge a medias ni bloques de conflicto; sin sandbox | pasa (informe con `**Ha surgido**: conflicto sin resolver: e2e/20261206-105243-k.txt (…)`; marca `conflictos:47:cb9b093…:57c6bd7…`; `issue-47` = una sola confirmación de la fábrica `cb9b093` que solo añade 4 líneas en `notas.md`; el fichero sigue valiendo `issue`; no contiene `57c6bd7`; sin sandbox; Humano) |
| En los dos casos, `.claude/skills/do-proyecto/` sin cambios (Z5) | pasa (`z5` sin salida) |
| Paso 5: tras resolver como en J 6-7 («Falta algo en tu conflicto» y «Conflicto recogido»), con un commit nuevo en `developer`, la vuelta hace el merge en el host y sin `fusionar` | pasa (log «rama de desarrollo fusionada en el host commit=7970ed7»; commit `Merge branch 'developer' into issue-47` con autor `Lorenzo González <1575626+logongas@users.noreply.github.com>`; `issue-47` contiene el `developer` de `k2`; una sola sesión `fusionar` en toda la telemetría) |
| Al acabar: cerrar y `sf_once 999999` | pasa (`sandbox limpio sin subir nada … operación=borrarlo`) |

Z1-Z8: limpios (Z3 tras el paso 5: el sandbox de `issue-47` existía y era válido, el issue seguía en Planeando).

### F3 · La caída cuenta como fallo en la ronda `fallos` (issue #48)

| Casilla | Resultado |
| --- | --- |
| Caída con el agente lanzado: `issue-N` existe y la `iniciada` de `V` (1) no tiene final | pasa (`tele … select(.vuelta==1 and .sesion=="vuelta")` enseña solo la `iniciada`; `V=1`, `A=3` ficheros de `sesiones/` del `decidir-fase` cortado) |
| Primer fallo: sale con 0, sin comentario nuevo (`C=0`), Pendiente, vuelta `V+1` acaba en `fallo` con motivo de las carpetas, sin ronda | pasa (`vuelta fallida motivo="varias carpetas de planes"`; `[2,"vuelta","fallo","varias carpetas de planes"]`) |
| Segundo fallo: sale con 0; log «fallos seguidos: se abre la ronda fallos» con `fallos=3`; marca `fallos`; Humano | pasa (`<!-- factory:humano:fallos:48:8e9d69c… -->`) |
| Tabla con tres filas: la caída con `vuelta cortada` (vuelta `V`) y dos con `varias carpetas de planes` | pasa (`\| 1 \| 06-12 10:58 \|  \| vuelta cortada \|`, `\| 2 … varias carpetas de planes \|`, `\| 3 … varias carpetas de planes \|`) |
| Las dos vueltas no lanzaron ningún agente | pasa (`sesiones/` tiene 3 ficheros, igual que `A`) |

Z1-Z8: limpios (Z8: «vueltas sin final: [1]» es lo que rompe el escenario a propósito). Esto cubre la casilla de F2.3 que el lote anterior no pudo montar.

### Cosas raras (no tumban casillas)

- **Un `decidir-fase` colgado 15 minutos en I** (vuelta 5, 10:01-10:16, `agente acabado tipo=decidir-fase rc=124 duración=15m0.976651335s resultado=timeout`). El `timeout 900` del sandbox lo cortó, la vuelta cuenta como `fallo` (`vuelta fallida motivo=timeout`), la telemetría lo lista como fase `Error` y la vuelta siguiente (otro `decidir-fase`) tardó 27 s y siguió. La sesión no escribió nada (`.json` y `.err` de 0 bytes). Parece un cuelgue de Claude o de `sbx exec`, no del Engine; no se ha repetido en ningún otro escenario. Costó 0,31 $ y 15 min de reloj.
- **La corrección del `Depurando` en I se queda en `developer`**: el agente arregló la compilación dejando `servidor/src/main/java/E2eRoto20261206-095320.java` con `class E2eRoto {}` (el nombre del fichero lleva guion, pero compila porque la clase no es pública) y esa basura ha entrado en `developer` con el squash `bc25a6b`. No es un fallo del Engine (es lo que pide el escenario), pero `developer` acumula ficheros `e2e/*` y ahora un `.java` de prueba. Propuesta para `goal.md` (I, paso 2): que el fichero roto lo cree la persona en una ruta que se pueda quitar (o que el paso 6 avise de que lo que se fusiona incluye el arreglo del agente y no hay limpieza posible sin tocar `developer`).
- **El `### Informe de vuelta · Fusionando` de K no tiene un `### Fase:` antes** y no hay `### Fase: Humano`: la ronda `conflictos` sale directamente tras el informe. Es coherente con 6.2 paso 8 (no cambia de columna por fase), no con lo que hace C1 con la ronda `dudas`. Solo lo anoto.
- Esta ejecución lanzó por error, sin ninguna orden, un subagente vacío; no hizo nada (sin herramientas, sin cambios).

### Issues creados y estado final

#45 (I) y #46 (J) cerrados `completed` por el Engine y fusionados en `developer` (`bc25a6b` y `fcf5727`); #47 (K) cerrado `not planned` por el propio escenario; #48 (F3) cerrado `not planned` por la P0 final. Ramas `issue-45`, `issue-46` borradas por el Engine; `issue-47` e `issue-48` borradas por la P0. Quedan `developer`, `master` e `issue-12/13/21/22` (ajenas, no tocadas). Ningún issue abierto, ningún Engine vivo, ningún sandbox de la factoría.

## Ejecución 2 · lote A-E · 2026-12-06

Binario compilado de nuevo desde `software-factory/` (commit a88c700) en `/tmp/sf-orq/sf`. Utilidades extraídas tal cual del bloque «Utilidades», de `p0`, `z5` y `z7` del `goal.md` actual (`/tmp/sf-orq/goal-env4.sh`, más una función `zz` que agrupa Z1-Z8). P0 antes de cada escenario y Z1-Z8 después. Sin cambios en código, `goal.md`, skills ni plan.

Resumen: **A1-A4, B1-B3, C1-C7, D y E1-E4 pasan todas sus casillas.** A4 se ejecuta por fin (sin forzar nada) y E2/E4 pasan con el arreglo del Engine. Las dos únicas anomalías son del arnés y de GitHub (Z1 contra el índice de búsqueda y la tasa de GraphQL), no del Engine; van al final.

### A · Arranque y configuración

| Casilla | Resultado |
| --- | --- |
| A1.1 sin `rama`: sale ≠ 0 y dice «falta el campo obligatorio rama» | pasa (salida=1) |
| A1.3 permisos 644: avisa y sigue; salida 0 | pasa (`la configuración lleva el token y no tiene permisos 600 … permisos=0644`; «no hay issues»; salida=0) |
| A1.4 token inventado: sale ≠ 0 «token no válido» | pasa (salida=1, `GitHub no disponible, token no válido: GET /user: 401 Bad credentials`) |
| A2 el segundo sale enseguida ≠ 0 con cerrojo ocupado | pasa (salida=1 en 0 s, «ya hay una factoría de logongas/prueba-bucle-ralph en esta máquina … cerrojo ocupado») |
| A2 el primero sale con 0 en < 30 s | pasa (`salida=0 en 1 s`) |
| A2 después `sf_once 999999` sale con 0 | pasa |
| A3 dos arranques con 0 y «no hay issues» | pasa |
| A3 tablero n.º 2 enlazado al repositorio, 9 columnas en orden, ids y colores iguales (`OPC1` = `OPC2`) | pasa (GRAY, GRAY, BLUE, YELLOW, ORANGE, PURPLE, GREEN, RED, PINK) |
| A3 etiqueta `agente trabajando` color D93F0B | pasa |
| A3 `$WORK/clon` en `developer` = origin, limpio, sin `issue-*` | pasa |
| A3 plantilla `software-factory-java-angular:390fd1967d62`; la 2.ª no la reconstruye | pasa (0 «construyendo la plantilla») |
| A3 aviso «persona es la cuenta del token» | pasa |
| A4 sale con 1 y dice que falta `do-proyecto` en `origin/e2e-sin-proyecto` | pasa («el proyecto no tiene el skill do-proyecto en origin/e2e-sin-proyecto: faltan .claude/skills/do-proyecto/SKILL.md, .claude/skills/do-proyecto/proyecto.sh», salida=1; el mensaje lleva antes «con --run-once no se espera: el arranque tendría que esperar») |
| A4 el issue (#49) intacto: Pendiente, 0 comentarios, sin etiqueta, sin `issue-N` | pasa |
| A4 limpieza: issue cerrado, `e2e-sin-proyecto` borrada, `rm -rf` de la config | pasa (con push normal, sin `-f`: la rama no existía) |

Z1-Z8 tras A1, A2, A3 y A4: limpios.

### B · Sincronización y elección

| Casilla | Resultado |
| --- | --- |
| B1 sale 0; Backlog y issue status Backlog | pasa (#50) |
| B1 sin comentarios, rama, sandbox ni telemetría | pasa |
| B1 2.ª `sf_once` sin «issue en Backlog» ni «issue status puesto» | pasa (0 coincidencias) |
| B2 sale 0 y «issue saltado … bloqueado por 1 issues abiertos» | pasa (#51 bloqueante, #52 bloqueado) |
| B2 X sigue en Pendiente, sin comentarios ni rama | pasa |
| B3 `### Respuesta no recogida` con `@persona` y motivo, sin marca de ronda | pasa (#53) |
| B3 Humano; sin `sesiones/`; telemetría vuelta `respuesta` `iniciada` y `bien` | pasa |

Z1-Z8: limpios, salvo el falso positivo de Z1 de abajo (B3).

### C · Ronda de dudas (#54)

| Casilla | Resultado |
| --- | --- |
| C1 sale 0; `issue-N` sale de `developer` | pasa |
| C1 commit `[Humano] …` que solo toca `agents_plans/54-…/dudas.md` | pasa (8013bdc) |
| C1 orden: `### Fase: Humano` (Antes, Motivo) y ronda | pasa |
| C1 ronda: marca con SHA completo, título, mención, pasos numerados, casillas, recomendada primera, «Otra» última | pasa |
| C1 Humano, *In review*, sin etiqueta, sin sandbox | pasa |
| C1 telemetría `iniciada`, `decidir-fase` `donde: sandbox`, final `bien`; 4 ficheros en `sesiones/`; `entrada.json` con `"comentarios":[]` | pasa |
| C2 `### Falta algo en tu respuesta`; sesión `respuestas-dudas` (7 s); `sha` igual; Humano; sin sandbox | pasa |
| C3 `### Respuesta no recogida` por rama cambiada; Humano; sin commits ni agente | pasa |
| C4 nueva ronda `dudas` con el SHA actual (535f89b) | pasa |
| C5 sale 0; commit `[Humano] Dudas resueltas…` solo en `agents_plans/54-…/` | pasa (7a37ca8) |
| C5 comentario sin «Falta algo», con `- **Commits**:`, publicado tras el push | pasa |
| C5 Pendiente; el sandbox sigue | pasa |
| C5 telemetría `respuesta` `bien` + `respuestas-dudas` | pasa |
| C6 antes de cerrar el sandbox existe y sigue tras `gh issue close`; tras `sf_once 999999` ya no existe («sandbox limpio sin subir nada … operación=borrarlo»); reglas de red (2 antes, 0 después en `sbx policy ls`) | pasa (esta vez no es vacía) |
| C7 `### Respuesta no recogida` «la última ronda ya se aplicó»; Humano; sin agentes ni commits; sin sandbox | pasa |

Z1-Z8 tras C: limpios (Z3 tras C5: el sandbox de `issue-54` en Pendiente, válido; Z1 con falsos positivos de abajo).

### D · Tope de vueltas y descarte (#55)

| Casilla | Resultado |
| --- | --- |
| D1 `### Fase: Planeando`, tarjeta en Planeando, `### Informe de vuelta · Planeando` con campos fijos y SHA enlazable | pasa (f984a40 está en `origin/issue-55`) |
| D2 ronda `### Tope de vueltas` (marca `dudas`), `D-tope` con 4 opciones, cita fase y motivo | pasa |
| D2 sin sesiones nuevas (8 ficheros antes y después), final `normal`/`bien`, Humano, sin sandbox | pasa |
| D2 `D-tope` no está en `dudas.md` | pasa (la carpeta del issue solo tiene `notas.md`, `progreso.md` y `tareas.md`) |
| D3 `### Cerrado sin fusionar` con `<!-- factory:telemetria -->` y tablas | pasa |
| D3 Hecho; cerrado *not planned*; `issue-N` conservada; sin sandbox; `developer` sin cambios | pasa (`developer` = `5b0258f` = D0) |

Z1-Z8: limpios.

### E · Fallos y ronda `fallos`

| Casilla | Resultado |
| --- | --- |
| E1 todas salen con 0 | pasa (#56) |
| E1 tras la 1.ª y la 2.ª: sin comentario nuevo, Pendiente, final `fallo` con motivo de carpetas, el log lo dice | pasa |
| E1 3.ª: ronda `### Fallos: falta tu ayuda` (marca `fallos`) con tabla de 3 fallos, `Reintentar` y `Cerrarlo sin fusionar`; Humano | pasa |
| E1 ninguna sesión de agente | pasa (solo `telemetria.jsonl`) |
| E2 `### Falta algo en tu respuesta`; Humano; misma ronda | **pasa** (log «la ronda fallos se aplica sin carpeta del issue» y «respuesta sin una sola casilla ronda=fallos»; mismo id de ronda; 2 comentarios de la fábrica, sin ronda duplicada) |
| E3 `### Reintentar`; Pendiente; vuelta `respuesta` `bien` | pasa |
| E3 la siguiente `sf_once` ya no falla por las carpetas (lanza `decidir-fase` y luego Planeando) | pasa |
| E4 `### Cerrado sin fusionar` con bloque de telemetría; Hecho; *not planned*; `issue-N` conservada | **pasa** (#57; `issue-57` en d4b7e98, `developer` igual) |

Z1-Z8 tras E1-E4: limpios (Z3 tras E3: el sandbox de `issue-56` en Planeando es válido; lo borró la P0 y la vuelta siguiente).

### Cosas raras (no tumban casillas)

- **Z1 da falsos positivos justo después de una vuelta**: tras B3, C2, C3, C7 y E3 `gh issue list --label "agente trabajando"` (índice de búsqueda) todavía devolvía el issue, mientras que `gh api repos/$R/issues/N --jq '[.labels[].name]'` (REST) ya daba `[]` y, segundos después, el listado también. En C4 se comprobó en el mismo instante: REST `[]` y el listado `[54]`. Es retraso de GitHub, no del Engine. Propuesta para `goal.md` (Z1): comprobar con REST por cada issue del escenario, o repetir el listado pasados unos segundos.
- **Límite de GraphQL**: a mitad de D, con ~2.500 de 5.000 de cuota restante según `gh api rate_limit`, `gh project …` y `gh api graphql` fallaron a ratos durante unos 20 minutos («API rate limit already exceeded», «unknown owner type»), probablemente por el límite secundario o porque la cuota se comparte con otras herramientas de la misma cuenta. Un `mover` falló con «field-id must be provided» (por `FID` vacío al cargar las utilidades) y se repitió sin más efecto. El Engine no se vio afectado en ninguna vuelta. Se añadió al arnés un `gh` con reintentos y `PID`/`FID` fijos (solo en `/tmp/sf-orq/`). Propuesta para `goal.md`: leer `PID` y `FID` con reintentos, o avisar de que las utilidades fallan si GitHub limita GraphQL.
- **E4: el bloque de telemetría del `### Cerrado sin fusionar` dice «_(No hay telemetría de este issue.)_»** (`telemetry/closed.go:35`): el issue solo tiene líneas `vuelta` y ninguna sesión, así que no hay tablas. Cumple «con el bloque `<!-- factory:telemetria -->`»; si `goal.md` quiere «sus tablas», no se puede en E4. Sugerencia de redacción: pedir tablas solo en D3 (que sí lanza sesiones).
- **A4**: el mensaje de error es `con --run-once no se espera: el arranque tendría que esperar: el proyecto no tiene el skill do-proyecto…`; dice con claridad lo que falta y sale con 1.
- D3 y C5/C2 lanzan una sesión `respuestas-dudas` (7-15 s) como ya se había anotado.
- El `p0` ahora borra la rama `issue-N` de los issues cerrados (`borrada issue-54`, `issue-55`, `issue-56`, `issue-57`), como pide la regla 2b.

### Issues creados y estado final

#49 (A4), #50 (B1), #51 y #52 (B2), #53 (B3), #54 (C), #55 (D), #56 (E1-E3) y #57 (E4), todos `[e2e:…]` y cerrados *not planned* (por la P0, el propio escenario o el Engine). Ramas `issue-54`, `issue-55`, `issue-56`, `issue-57` borradas por la P0 final; `e2e-sin-proyecto` borrada por A4. Quedan en GitHub `developer` (sin cambios, `5b0258f` = D0), `master` e `issue-12/13/21/22` (ajenas, no tocadas). Ningún issue abierto, ningún Engine vivo, ningún sandbox de la factoría, `~/factorias` sin configuraciones derivadas.

## Ejecución 2 · lote F-H · 2026-12-06

Binario compilado de nuevo desde `software-factory/` (commit 2dbae05) en `/tmp/sf-orq/sf`. Utilidades: las de `/tmp/sf-orq/goal-env4.sh` (copiadas tal cual a `goal-env5.sh`, más el `gh` con reintentos de `e5.sh`; `zz` agrupa Z1-Z8). P0 antes de cada escenario y Z1-Z8 después. Sin cambios en código, `goal.md`, skills ni plan.

Resumen: **F1, F2, F3, G y H pasan todas sus casillas**, y Z1-Z8 salen limpios tras cada uno. Esta vez sí se mide el código de salida de `parar_engine` en H (0) y el issue status *In progress* en las fases (se anota cada ~10 s). Un error mío de arnés (una P0 lanzada por equivocación entre F1 y F2) obligó a montar F2 sobre un issue nuevo; va abajo.

### F · Parada por señal y caída (F1 #58, F2 #59, F3 #60)

| Casilla | Resultado |
| --- | --- |
| F1 sale con 0 en menos de 2 min y sin procesos hijos | pasa (`salida=0 en 3 s`; el `pgrep` de `sbx --no-input exec -w … issue-58 timeout 7200 claude -p /do-factory-fase-planeando …` tenía una línea antes y ninguna después) |
| F1 `sha issue-N` sigue siendo `S`; sin informe de vuelta nuevo | pasa (`5b0258f…` antes y después: la rama recién creada; solo existía `### Fase: Planeando`) |
| F1 telemetría: la final de la vuelta es `cortada`; sin etiqueta | pasa (`{"vuelta":1,"sesion":"vuelta","resultado":"cortada"}`; etiquetas `[]` por REST) |
| F1.4 el log dice que la limpieza devuelve el sandbox a `origin/issue-N` y la vuelta se repite con número mayor; la cortada no cuenta como fallo | pasa (`sandbox limpio sin subir nada … operación="devolverlo a refs/remotes/origin/issue-58"`, `issue elegido vuelta=2`, vuelta 2 `bien`, `commits subidos commits=1`) |
| F2 la vuelta `V` (2) tiene `iniciada` y ninguna final | pasa (`T=5`; solo la línea `iniciada` de la vuelta 2; etiqueta `agente trabajando` puesta en ese momento) |
| F2.2 el arranque quita la etiqueta y no sube nada: `sha issue-N` = `S` | pasa (`[]` después; `e8947ae…` = `S`; log «devolverlo a refs/remotes/origin/issue-59») |
| F2.2 no toca la telemetría: `T` líneas y `iniciada` de `V` sin final | pasa (5 y 5) |
| F2.3 la vuelta nueva lleva número mayor que `V`; la `iniciada` de `V` sigue sin final | pasa (vuelta 3, `bien`; `v1 iniciada v1 bien v2 iniciada v3 iniciada v3 bien`) |
| F3 caída con el agente lanzado: `issue-N` existe y la `iniciada` de `V` (1) no tiene final | pasa (`V=1`, `A=3` ficheros de `sesiones/` del `decidir-fase` cortado) |
| F3 primer fallo: sale con 0, sin comentario nuevo (`C=0`), Pendiente, vuelta `V+1` en `fallo` con motivo de las carpetas, sin ronda | pasa (`vuelta fallida motivo="varias carpetas de planes"`; `[2,"fallo","varias carpetas de planes"]`) |
| F3 segundo fallo: sale con 0, log «fallos seguidos: se abre la ronda fallos» con `fallos=3`, marca `fallos`, Humano | pasa (`<!-- factory:humano:fallos:60:436dd05… -->`) |
| F3 tabla con tres filas: la caída con `vuelta cortada` (vuelta `V`) y dos con `varias carpetas de planes` | pasa (`\| 1 \| 06-12 12:03 \|  \| vuelta cortada \|`, `\| 2 … carpetas \|`, `\| 3 … carpetas \|`) |
| F3 las dos vueltas no lanzaron ningún agente | pasa (`sesiones/` sigue con 3 ficheros = `A`) |

Z1-Z8 tras F1, F2 y F3: limpios (Z3 tras F1 y F2: queda el sandbox del issue en Planeando, válido; tras F3 ninguno. Z8 en F2 y F3 marca la vuelta cortada sin final, que es lo que rompe el escenario a propósito).

### G · Seguridad del sandbox (#61)

La vuelta de `sf_once` llegó a Planeando y el sandbox `…-issue-61` existía (no acabó en ronda).

| Casilla | Resultado |
| --- | --- |
| `curl https://api.github.com` dentro del sandbox imprime `403` | pasa (`403`, rc 0) |
| `git ls-remote origin` dentro falla; `~/.config/gh` y `~/.git-credentials` no existen | pasa (`remote: Blocked by local rule for github.com:443`, `fatal … 403`, rc 128; `ls: cannot access` los dos) |
| `~/.claude/skills` con los `do-factory-*` y `~/factory/entrada.json` fuera del clon | pasa (11 `do-factory-*` más `k-wiki` y `synced`; `/home/agent/factory/entrada.json`) |
| `sbx secret ls -g` sin el secreto `github` | pasa (solo `anthropic`) |
| ninguna sesión con `git push` ni respuesta de `api.github.com` | pasa (`grep -lE` sin ficheros, rc 1) |
| al acabar: cerrar y `sf_once 999999` borra el sandbox (Z3) | pasa (`sandbox limpio sin subir nada … operación=borrarlo`) |

Z1-Z8 limpios.

### H · Recorrido completo y cierre (#62)

No salió ninguna ronda `dudas`. De Pendiente a cierre: 16 min 30 s (12:08:56 a 12:25:26; unos 5 min de ellos, la espera de `espera_min` tras mover a Respondido). Bloque «Cerrado»: **12 sesiones, 7 min 21 s, 6 vueltas, 3,40 $** (opus-5-5 2,50 $; sonnet-5-5 0,90 $; precio de lista).

| Casilla | Resultado |
| --- | --- |
| Cada vuelta deja `### Fase` e `### Informe de vuelta · <Fase>` con los 7 campos; commits en `origin/issue-N`; publicado después del push | pasa (Planeando 91928e0, Implementando 1c230d4, Creando tests a0169bf, Depurando 514fe88; todos antecesores de `issue-62`; Z7 limpio) |
| La tarjeta solo pisa Pendiente, fases y Humano | pasa (`$ST`: Pendiente 3, Planeando 8, Implementando 7, Creando tests 10, Depurando 14, Humano 1; log `issue movido columna=…`: Planeando, Implementando, Creando tests, Depurando, Humano; luego Hecho) |
| El issue status es *In progress* en las fases; cada fase sale al menos una vez; `Humano` solo con *In review* | **pasa** (los dos `grep -v` sin salida; Planeando, Implementando, Creando tests y Depurando todas con `In progress`; `Humano\|In review`; antes, `Pendiente\|Backlog` una vez y `Pendiente\|Todo` dos) |
| Los SHA de todos los informes siguen dentro de `issue-N` | pasa |
| `### Verificación` antes de la ronda: **Rama** `issue-62 en 514fe88`, **Resultado** bien | pasa |
| Ronda `cerrar`: marca con el SHA de `issue-N`, `compare/developer...issue-62`, commits, `diff --stat`, mensaje de la fusión, las dos casillas; sin sandbox | pasa (`<!-- factory:humano:cerrar:62:514fe88c… -->`; `sandboxes` vacío) |
| Un solo commit `feat(#N): <título>` sobre `D1` con autor de la cuenta del token y `telemetria.jsonl` | pasa (`1af7461 Lorenzo González <1575626+logongas@users.noreply.github.com> feat(#62): [e2e:H] 20261206-120856 Subtítulo en la página principal`; incluye `telemetria.jsonl`) |
| `D0` y `D1` antecesores; la diferencia `B`..`developer` sin `e2e` es solo la telemetría | pasa (`1 file changed, 22 insertions(+)`) |
| `### Cerrado` con **Fusionado en `developer`** y SHA, **Red de seguridad** bien, **Rama** borrada y el bloque de telemetría con tablas por sesión, fase y modelo y el JSON plegado | pasa |
| `issue-N` ya no existe; sin sandboxes; Hecho; cerrado como completado después del «Cerrado» | pasa (comentario 11:25:20Z, cierre 11:25:25Z, `closed completed`; estado GitHub *Done*) |
| Telemetría con una línea por sesión (`decidir-fase` x5, `do-factory-fase-*` x4, `respuestas-cerrar`), `red de seguridad` con `donde: verificar` (x2) y las de `vuelta` (x12) | pasa (24 líneas) |
| `parar_engine` imprime `salida=0 en N s` | **pasa** (`salida=0 en 1 s`; `/tmp/e2e-engine-<EP>.rc` = 0, lanzado y parado en órdenes de shell distintas) |

Z1-Z8 limpios (Z5 con `issue-62` borrada: la rama de `D0..developer` no toca `do-proyecto`).

### Cosas raras (no tumban casillas)

- **Error mío de arnés entre F1 y F2.** Lancé `p0` a continuación de F1 por inercia; F2 debe seguir con el issue de F1 y la P0 lo cerró (#58 `not planned`, tarjeta a Hecho, rama `issue-58` borrada, sandbox borrado en la vuelta siguiente). La paré con `TaskStop` a los pocos segundos, pero ya había hecho los pasos 2b. No hubo otro daño (`RUN` y `D0` sin cambiar, `developer` intacto). F2 se montó sobre un issue nuevo (#59, mismo título con «(para F2)»): una vuelta normal con `sf_once` hasta Planeando y, a partir de ahí, F2 tal como está escrito. Las casillas de F2 se comprueban igual, pero el «mismo issue de F1» no es literal. Propuesta para `goal.md`: decir en F2 que no se ejecuta la P0 entre F1 y F2.
- **`stop_reason: "tool_use"` en los `.json` de sesión** (como en F1 de la ejecución 1): en #58 salió en tres de las cuatro sesiones completas (`decidir-fase` x2 y `do-factory-fase-planeando` de la vuelta 2), todas con `rc=0` y `resultado=success`, y la telemetría y el informe son normales. Es un campo del último mensaje, no un fallo; no ha cambiado ningún resultado.
- **H va ahora más rápido que en la ejecución 1** (16,5 min y 3,40 $ contra 18 min y 4,17 $; 6 vueltas en las dos). Sin dudas.
- **`### Fase: Terminado` aparece como comentario** (con **Antes** Depurando) justo antes de `### Verificación` y de la ronda `cerrar`: no es ni una fase del Brain ni Humano, pero la tarjeta no pasa por ahí (de Depurando a Humano directamente). Ya estaba así en la ejecución 1; solo lo anoto.
- **El subtítulo de H** sale «quinto subtítulo gris»: `developer` acumula los de las ejecuciones anteriores y el agente lo nota en el plan. No es un fallo.
- Z1 no dio falsos positivos esta vez (esperando 15 s antes de `zz` y comprobando por REST `[]`).

### Issues creados y estado final

#58 (F1), #59 (F2), #60 (F3), #61 (G) y #62 (H), todos `[e2e:…]`. #62 cerrado `completed` por el Engine y fusionado en `developer` como `1af7461` (`developer` avanzó de `5b0258f` a `1af7461` pasando por `8c6dfec`, el commit `e2e/…-h.txt` de la persona); #58, #59 y #60 los cerró la P0; #61 lo cerró el propio escenario. Ramas `issue-58…62` borradas por la P0 o por el Engine. En GitHub quedan `developer`, `master` e `issue-12/13/21/22` (ajenas, no tocadas). Ningún issue abierto, ningún Engine vivo, ningún sandbox de la factoría, `~/factorias` sin configuraciones derivadas.

## Ejecución 2 · lote I-K · 2026-12-06

Binario compilado de nuevo desde `software-factory/` (commit 805cea4) en `/tmp/sf-orq/sf`. Utilidades: las de `/tmp/sf-orq/goal-env5.sh` copiadas a `goal-env6.sh`, con el `gh` con reintentos (`e6.sh`); `zz` agrupa Z1-Z8. P0 antes de cada escenario y Z1-Z8 después. Sin cambios en código, `goal.md`, skills ni plan.

Resumen: **I, J y K pasan todas sus casillas** y Z1-Z8 salen limpios tras cada uno. No hay ningún fallo del Engine. Esta vez no hubo ningún cuelgue de `decidir-fase` (en la ejecución 1 de I hubo uno de 15 min). K volvió a acabar en «sin resolver».

### I · La red de seguridad del cierre falla (issue #63)

| Casilla | Resultado |
| --- | --- |
| Pasos 1-4 de H hasta la ronda `cerrar`; `parar_engine` | pasa (`salida=0 en 1 s`; sin rondas `dudas`; informes con los 7 campos y sus 4 SHA antecesores de `issue-63`; `### Verificación` bien en `issue-63 en 12748d6`; `$ST`: Planeando 8, Implementando 7, Creando tests 12, Depurando 16, Humano 1 con `In review`, Pendiente 3; las fases siempre `In progress`; `sandboxes` vacío) |
| `### Verificación` con **Rama** `developer` con el squash y **Resultado** falla con las últimas líneas de la salida, sin `<!--` | pasa (`[ERROR] …E2eRoto20261206-122813.java:[1,16] reached end of file while parsing`; la única `<!--` del comentario es la marca `<!-- factory -->`) |
| `sha developer` sigue siendo `D`; `$WORK/clon` en `developer` igual que `origin/developer` | pasa (`1af7461` antes y después; `## developer...origin/developer`) |
| Issue abierto, en Pendiente, con la rama `issue-N` | pasa (log «la red de seguridad del cierre falla: no se sube nada y el issue vuelve a Pendiente»; rama en `a250432`) |
| Paso 4: `### Respuesta no recogida` («la última ronda ya se aplicó») | pasa (Humano) |
| Paso 5: la fábrica arregla la compilación y vuelve a `### Verificación` bien y a la ronda `cerrar` | pasa (`decidir-fase` → Depurando, `7c2332f [Depurando] compilación del servidor: cierra y renombra la clase de E2eRoto…`; `### Verificación` en `issue-63 en 7c2332f` bien; nueva ronda `cerrar` con ese SHA y la lista de 6 commits; 7 min 40 s desde `mover Pendiente`) |
| Paso 6: las comprobaciones del paso 6 de H | pasa: cierre 116 s tras mover a Respondido; un solo commit `62ea01d feat(#63): <título exacto>` encima de `D1` (`f181681`), autor de la cuenta del token con correo `noreply`, con `telemetria.jsonl`; `D0` y `D1` antecesores; la diferencia `B`..`developer` sin `e2e` es solo la telemetría (36 líneas); `### Cerrado` con **Fusionado en `developer`**, **Red de seguridad** bien, **Rama** borrada y bloque de telemetría; rama borrada; sin sandboxes; Hecho; cerrado `completed` a las 11:48:14Z, después del comentario (11:48:08Z); telemetría con `decidir-fase`, `do-factory-fase-*`, `respuestas-cerrar` (vueltas 6 y 10), `red de seguridad` `donde: verificar` (`mal` en la 6, `bien` en 5, 9 y 10) y 10 vueltas sin fallo |
| `parar_engine` final | pasa (`salida=0 en 1 s`) |

Z1-Z8: limpios (Z8: 10 vueltas con `iniciada` y final).

### J · Conflicto al cerrar y ronda `conflictos` (issue #64)

| Casilla | Resultado |
| --- | --- |
| Pasos 1-4 de H hasta la ronda `cerrar` (con `e2e/<RUN>-j.txt` creado antes) y `parar_engine` | pasa (`salida=0 en 1 s`; `$ST` sin incidencias: fases `In progress`, `Humano|In review`) |
| Ronda `### Conflicto: falta tu ayuda` con marca `conflictos:64:<SHA issue-N completo>:<DJ completo>`, el fichero en la lista, `git merge <DJ>`, `Ya está resuelto` y `Cerrarlo sin fusionar` | pasa (marca `conflictos:64:b51d0b40…:5b36978e…`, `sha issue-64` = `b51d0b4…`, `DJ` = `5b36978…`; log «conflicto al traer la rama de desarrollo para cerrar ficheros=[e2e/20261206-124936-j.txt]») |
| `developer` sigue en `DJ`; issue en Humano y abierto | pasa |
| Paso 5, sin marcar nada: `### Falta algo en tu respuesta`; Humano; misma ronda | pasa (log «respuesta sin una sola casilla ronda=conflictos»; sesiones 40 antes y después; misma marca) |
| Paso 6, conflicto sin resolver: `### Falta algo en tu conflicto` con las marcas de conflicto; Humano; misma ronda; sin agente | pasa (log «conflicto sin recoger reescrita=false sinmerge=false bloques=1»; «quedan marcas de conflicto en `e2e/20261206-124936-j.txt` (líneas 1)»; sesiones 40) |
| Paso 7, resuelto bien: `### Conflicto recogido`; Pendiente; sin agente | pasa (`conflicto recogido commit=cec0336`; 0 «agente lanzado»; sesiones 40; `issue-64` contiene `DJ`) |
| Paso 8: las comprobaciones de H; `e2e/<RUN>-j.txt` en `developer` como lo resolvió la persona | pasa: cierre 115 s tras mover; un solo commit `821044d feat(#64): <título>` encima de `D1` (`ca2bbbe`), autor de la cuenta del token, con `telemetria.jsonl`; el fichero en `developer` contiene `resuelto`; la diferencia con `B` (`3c35fe8`) sin `e2e` es solo la telemetría (39 líneas); `### Cerrado` completo; rama borrada; cerrado `completed` a las 12:08:55Z, después del comentario (12:08:49Z); Hecho; sin sandboxes; telemetría con 12 vueltas |

Z1-Z8: limpios.

### K · Conflicto al traer la rama de desarrollo, con agente `fusionar` (issue #65)

El agente lo dejó **sin resolver** (los dos lados cambian la única línea del fichero con valores contradictorios), como en la ejecución 1.

| Casilla | Resultado |
| --- | --- |
| Se lanza una sesión `fusionar` | pasa (`agente lanzado tipo=fusionar`, 19,2 s, 0,42 $; telemetría `fusionar` `donde: sandbox`; los cuatro ficheros en `sesiones/`) |
| O resuelto | no aplica |
| O sin resolver: `### Informe de vuelta · Fusionando` con «conflicto sin resolver», ronda `conflictos` con los dos SHA en la marca; `origin/issue-N` sin merge a medias ni bloques de conflicto; sin sandbox | pasa (`**Ha surgido**: conflicto sin resolver: e2e/20261206-131038-k.txt (…)`; marca `conflictos:65:6a60b9f7…:3200203d…`; `issue-65` = `927b081` de la persona + `6a60b9f` de la fábrica, que solo añade 4 líneas a `notas.md`; el fichero sigue valiendo `issue`; `issue-65` no contiene `3200203`; sin sandbox; Humano, `In review`) |
| En los dos casos, `.claude/skills/do-proyecto/` sin cambios (Z5) | pasa (`z5` sin salida, también tras la vuelta del paso 5) |
| Paso 5: tras resolver como en J 6-7 (`### Falta algo en tu conflicto` con «líneas 1» y `### Conflicto recogido`, tarjeta en Pendiente), con un commit nuevo en `developer` (`k2`), `sf_once` hace el merge en el host y sin `fusionar` | pasa (log «rama de desarrollo fusionada en el host commit=4ea81be»; commit `Merge branch 'developer' into issue-65` con autor de la cuenta del token; `issue-65` contiene el `developer` de `k2` (`0546656`); la telemetría sigue con una sola sesión `fusionar`; la vuelta siguió con `decidir-fase` y Planeando) |
| Al acabar: cerrar y `sf_once 999999` | pasa (`sandbox limpio sin subir nada … operación=borrarlo`) |

Z1-Z8: limpios (Z3 tras el paso 5: el sandbox de `issue-65` existía y era válido, el issue estaba en Planeando; tras cerrar y `sf_once 999999`, ninguno).

### Cosas raras (no tumban casillas)

- **Sin cuelgues esta vez**: ningún `decidir-fase` pasó de 40 s; I tardó unos 25 min de reloj en total, J unos 20 min, K unos 5 min.
- **`developer` sigue acumulando basura de prueba**: ficheros `e2e/*` de cada ejecución y, por I, `servidor/src/main/java/E2eRoto20261206-122813.java` (el agente de `Depurando` «cierra y renombra la clase» en vez de borrar el fichero, y el squash `62ea01d` lo lleva a `developer`). La propuesta de la ejecución 1 (que el fichero roto lo cree la persona en una ruta que se pueda quitar) sigue sin aplicarse en `goal.md`.
- **En K el informe `### Informe de vuelta · Fusionando` sigue sin `### Fase:` previo ni `### Fase: Humano`**: la ronda `conflictos` sale tras el informe (coherente con 6.2, paso 8).
- **Tiempos de cierre**: con el Engine en bucle, el cierre llegó 115-116 s después de mover a Respondido en I y J (menos que los 5 min de `espera_min`).
- **Errores míos de arnés** (sin efecto en el resultado): `p0 | tail` corre en un subshell y no deja `RUN`/`D0` en el shell, así que los fijé a mano desde su salida; en J olvidé guardar `B` y mi clon `/tmp/e2e-$RUN` no tenía ese commit (la rama estaba ya borrada), así que la comprobación de la diferencia `B`..`developer` la hice en `$WORK/clon` (donde el Engine sí lo tenía, tras un `git fetch origin developer` de solo lectura sobre el remoto). Una espera mía de J usó mal `esperar_ronda` y la repetí.
- Z1 no dio falsos positivos (se espera 15 s antes de `zz`, y `gh api …/issues?labels=agente trabajando` dio 0).

### Issues creados y estado final

#63 (I), #64 (J) y #65 (K), todos `[e2e:…]`. #63 y #64 cerrados `completed` por el Engine y fusionados en `developer` (`62ea01d` y `821044d`); #65 cerrado `not planned` por el propio escenario. `developer` avanzó de `1af7461` a `0546656` (con los commits `e2e/…` de la persona). Ramas `issue-63` e `issue-64` borradas por el Engine; `issue-65` por la P0 final. En GitHub quedan `developer`, `master` e `issue-12/13/21/22` (ajenas, no tocadas). Ningún issue abierto, ningún Engine vivo, ningún sandbox de la factoría, `~/factorias` sin configuraciones derivadas.

## Ejecución 3 · lote A-E · 2026-12-06

Binario compilado de nuevo desde `software-factory/` (commit 1ca4c2b) en `/tmp/sf-orq/sf`. Utilidades copiadas tal cual de la ejecución 2 (`/tmp/sf-orq/goal-env7.sh`, con `p0`, `z5`, `z7` y `zz`; `e7.sh` añade el `gh` con reintentos y una función `p0run` que ejecuta `p0` y guarda `RUN` y `D0` en un fichero de estado, para no perderlos entre órdenes de shell). P0 antes de cada escenario y Z1-Z8 después. Sin cambios en código, `goal.md`, skills ni plan. GraphQL no limitó en ningún momento (4.743 de 5.000 al empezar).

Resumen: **A1-A4, B1-B3, C1-C7, D y E1-E4 pasan todas sus casillas**, igual que en la ejecución 2. La única anomalía es el falso positivo de Z1 tras C2 (índice de búsqueda de GitHub), que se comprobó por REST. `developer` no cambió en todo el lote (`0546656` = D0).

### A · Arranque y configuración

| Casilla | Resultado |
| --- | --- |
| A1.1 sin `rama`: sale ≠ 0 y dice «falta el campo obligatorio rama» | pasa (salida=1) |
| A1.3 permisos 644: avisa y sigue; salida 0 | pasa (`la configuración lleva el token y no tiene permisos 600 … permisos=0644`; «no hay issues»; salida=0) |
| A1.4 token inventado: sale ≠ 0 «token no válido» | pasa (salida=1, `GitHub no disponible, token no válido: GET /user: 401 Bad credentials`) |
| A2 el segundo sale enseguida ≠ 0 con cerrojo ocupado | pasa (salida=1 en 0,007 s, «ya hay una factoría de logongas/prueba-bucle-ralph en esta máquina … cerrojo ocupado») |
| A2 el primero sale con 0 en < 30 s | pasa (`salida=0 en 1 s`; su log acaba en «parada durante el arranque»: la señal llegó antes de «factoría lista») |
| A2 después `sf_once 999999` sale con 0 | pasa |
| A3 dos arranques con 0 y «no hay issues» | pasa |
| A3 tablero n.º 2 enlazado al repositorio, 9 columnas en orden, ids y colores iguales (`OPC1` = `OPC2`) | pasa (GRAY, GRAY, BLUE, YELLOW, ORANGE, PURPLE, GREEN, RED, PINK) |
| A3 etiqueta `agente trabajando` color D93F0B | pasa |
| A3 `$WORK/clon` en `developer` = origin, limpio, sin `issue-*` | pasa |
| A3 plantilla `software-factory-java-angular:390fd1967d62`; la 2.ª no la reconstruye | pasa (0 «construyendo la plantilla» en los dos logs) |
| A3 aviso «persona es la cuenta del token» | pasa |
| A4 sale con 1 y dice que falta `do-proyecto` en `origin/e2e-sin-proyecto` | pasa (#66; mismo mensaje que en la ejecución 2) |
| A4 el issue intacto: Pendiente, 0 comentarios, sin etiqueta, sin `issue-N` | pasa |
| A4 limpieza: issue cerrado, `e2e-sin-proyecto` borrada, `rm -rf` de la config | pasa (push normal; la rama no existía de antes) |

Z1-Z8 tras A1, A2, A3 y A4: limpios.

### B · Sincronización y elección

| Casilla | Resultado |
| --- | --- |
| B1 sale 0; Backlog y issue status Backlog | pasa (#67) |
| B1 sin comentarios, rama, sandbox ni telemetría | pasa |
| B1 2.ª `sf_once` sin «issue en Backlog» ni «issue status puesto» | pasa (0 coincidencias) |
| B2 sale 0 y «issue saltado … bloqueado por 1 issues abiertos» | pasa (#68 bloqueante, #69 bloqueado) |
| B2 X sigue en Pendiente, sin comentarios ni rama | pasa |
| B3 `### Respuesta no recogida` con `@persona` y motivo, sin marca de ronda | pasa (#70) |
| B3 Humano; sin `sesiones/`; telemetría vuelta `respuesta` `iniciada` y `bien` | pasa |

Z1-Z8: limpios.

### C · Ronda de dudas (#71)

| Casilla | Resultado |
| --- | --- |
| C1 sale 0; `issue-N` sale de `developer` | pasa (merge-base = `developer` = 0546656) |
| C1 commit `[Humano] …` que solo toca `agents_plans/71-…/dudas.md` | pasa (367e1c7) |
| C1 orden: `### Fase: Humano` (Antes, Motivo) y ronda | pasa |
| C1 ronda: marca con SHA completo, título, mención, pasos numerados, casillas, recomendada primera, «Otra» última | pasa |
| C1 Humano, *In review*, sin etiqueta, sin sandbox | pasa |
| C1 telemetría `iniciada`, `decidir-fase` `donde: sandbox`, final `bien`; 4 ficheros en `sesiones/`; `entrada.json` con `"comentarios":[]` | pasa |
| C2 `### Falta algo en tu respuesta`; sesión `respuestas-dudas` (7 s); `sha` igual; Humano; sin sandbox | pasa |
| C3 `### Respuesta no recogida` por rama cambiada; Humano; sin commits ni agente | pasa |
| C4 nueva ronda `dudas` con el SHA actual (915f929) | pasa |
| C5 sale 0; commit `[Humano] Dudas resueltas…` solo en `agents_plans/71-…/` | pasa (7e1beaf) |
| C5 comentario sin «Falta algo», con `- **Commits**:`, publicado tras el push | pasa |
| C5 Pendiente; el sandbox sigue | pasa |
| C5 telemetría `respuesta` `bien` + `respuestas-dudas` | pasa (16 s) |
| C6 sandbox existe antes y tras `gh issue close`; tras `sf_once 999999` ya no existe («sandbox limpio sin subir nada … operación=borrarlo»); reglas de red | pasa (2 reglas con `issue-71` antes, 0 después en `sbx policy ls`) |
| C7 `### Respuesta no recogida` «la última ronda ya se aplicó»; Humano; sin agentes ni commits; sin sandbox | pasa |

Z1-Z8 tras C: limpios salvo el falso positivo de Z1 tras C2 (abajo). Z3 tras C5: el sandbox de `issue-71` en Pendiente, válido.

### D · Tope de vueltas y descarte (#72)

| Casilla | Resultado |
| --- | --- |
| D1 `### Fase: Planeando`, tarjeta en Planeando (status In progress), `### Informe de vuelta · Planeando` con campos fijos y SHA enlazable | pasa (7a33463 está en `origin/issue-72`; la vuelta duró ~2,5 min) |
| D2 ronda `### Tope de vueltas` (marca `dudas`), `D-tope` con 4 opciones, cita fase y motivo | pasa |
| D2 sin sesiones nuevas (8 ficheros antes y después), final `normal`/`bien`, Humano, sin sandbox | pasa |
| D2 `D-tope` no está en `dudas.md` | pasa (la carpeta del issue solo tiene `notas.md`, `progreso.md` y `tareas.md`) |
| D3 `### Cerrado sin fusionar` con `<!-- factory:telemetria -->` y tablas | pasa (3 sesiones, 1,75 $ estimados) |
| D3 Hecho; cerrado *not planned*; `issue-N` conservada; sin sandbox; `developer` sin cambios | pasa (`issue-72` en 7a33463; `developer` = D0) |

Z1-Z8: limpios.

### E · Fallos y ronda `fallos`

| Casilla | Resultado |
| --- | --- |
| E1 todas salen con 0 | pasa (#73) |
| E1 tras la 1.ª y la 2.ª: sin comentario nuevo, Pendiente, final `fallo` con motivo de carpetas, el log lo dice | pasa (`vuelta fallida motivo="varias carpetas de planes"`) |
| E1 3.ª: ronda `### Fallos: falta tu ayuda` (marca `fallos`) con tabla de 3 fallos, `Reintentar` y `Cerrarlo sin fusionar`; Humano | pasa (log «fallos seguidos: se abre la ronda fallos fallos=3») |
| E1 ninguna sesión de agente | pasa (solo `telemetria.jsonl`) |
| E2 `### Falta algo en tu respuesta`; Humano; misma ronda | pasa (log «la ronda fallos se aplica sin carpeta del issue» y «respuesta sin una sola casilla ronda=fallos»; 2 comentarios de la fábrica, 1 ronda) |
| E3 `### Reintentar`; Pendiente; vuelta `respuesta` `bien` | pasa |
| E3 la siguiente `sf_once` ya no falla por las carpetas (lanza `decidir-fase` y luego Planeando) | pasa (vuelta 6, Planeando, commit 43055c3; ~1,5 min) |
| E4 `### Cerrado sin fusionar` con bloque de telemetría; Hecho; *not planned*; `issue-N` conservada | pasa (#74; `issue-74` en ad8cb9e, `developer` = D0; el bloque dice «_(No hay telemetría de este issue.)_», como ya se anotó) |

Z1-Z8 tras E1-E4: limpios (Z3 tras E3: el sandbox de `issue-73` en Planeando es válido).

### Cosas raras (no tumban casillas)

- **Z1 dio un falso positivo una vez**: justo tras C2, `gh issue list --label "agente trabajando"` devolvió #71 y `gh api repos/$R/issues/71 --jq '[.labels[].name]'` ya daba `[]`; en la siguiente comprobación el listado ya salía vacío. Mismo retraso del índice de búsqueda que en la ejecución 2 (B3, C2, C3, C7, E3 entonces); esta vez solo ocurrió una vez, porque el resto de comprobaciones llevaban unos segundos de margen.
- **D2: el motivo citado en la ronda de tope** es el del último `### Fase` («falta tareas.md … la carpeta del issue aún no existe»), que era cierto al decidir la fase pero ya no al abrir la ronda (el plan se escribió en esa misma vuelta). Es lo que pide la casilla («cita la fase y el motivo del último `### Fase`»), pero queda un texto algo desfasado para la persona.
- **A2**: el primer Engine acaba con «parada durante el arranque» porque el `esperar_log` coincide con «arranca la factoría», que sale antes de «factoría lista». Salida 0 en 1 s.
- C2, C5 y D3 lanzan una sesión `respuestas-dudas` (7-16 s), como en ejecuciones anteriores.
- Un error mío del arnés (una redirección con ruta relativa dejó un `state7.sh` suelto en `software-factory/`) se detectó y se borró enseguida; el git de REPO no tuvo cambios ajenos a esta sección.
- Fábrica reproducible: las dos ejecuciones dan los mismos resultados casilla a casilla; solo cambian los números de issue, los SHA y las duraciones.

### Issues creados y estado final

#66 (A4), #67 (B1), #68 y #69 (B2), #70 (B3), #71 (C), #72 (D), #73 (E1-E3) y #74 (E4), todos `[e2e:…]` y cerrados *not planned* (por la P0, el propio escenario o el Engine). Ramas `issue-71` a `issue-74` borradas por la P0; `e2e-sin-proyecto` borrada por A4. Quedan en GitHub `developer` (sin cambios, `0546656` = D0), `master` e `issue-12/13/21/22` (ajenas, no tocadas). Ningún issue abierto, ningún Engine vivo, ningún sandbox de la factoría (solo `claude-educaflow`, ajeno y parado), `~/factorias` sin configuraciones derivadas.

## Ejecución 3 · lote F-H · 2026-12-06

Binario compilado de nuevo desde `software-factory/` (commit ebfa7e5) en `/tmp/sf-orq/sf`. Utilidades copiadas tal cual de `/tmp/sf-orq/goal-env7.sh` a `goal-env8.sh` (`e8.sh` añade el `gh` con reintentos y `p0run`, que guarda `RUN` y `D0` en `state8.sh`). P0 antes de F1, F3, G y H (no entre F1 y F2) y Z1-Z8 después de cada uno. Sin cambios en código, `goal.md`, skills ni plan.

Resumen: **F1, F2, F3, G y H pasan todas sus casillas**, y Z1-Z8 salen limpios tras cada uno, igual que en la ejecución 2. Esta vez F2 siguió con el issue de F1 (#75), como dice el fichero. Z1 no dio ningún falso positivo (se esperaron 15 s antes de `zz` y se comprobó por REST: `[]`).

### F · Parada por señal y caída (F1+F2 #75, F3 #76)

| Casilla | Resultado |
| --- | --- |
| F1 sale con 0 en menos de 2 min y sin procesos hijos | pasa (`salida=0 en 2 s`; el `pgrep` de `sbx --no-input exec -w … issue-75 timeout 7200 claude -p /do-factory-fase-planeando …` tenía una línea antes y ninguna después) |
| F1 `sha issue-N` sigue siendo `S`; sin informe de vuelta nuevo | pasa (`0546656…` antes y después: la rama recién creada; solo existía `### Fase: Planeando`) |
| F1 telemetría: la final de la vuelta es `cortada`; sin etiqueta | pasa (`[1,"vuelta","cortada"]`; etiquetas `[]` por REST) |
| F1.4 la limpieza devuelve el sandbox a `origin/issue-N` y la vuelta se repite con número mayor; la cortada no cuenta como fallo | pasa (`sandbox limpio sin subir nada … operación="devolverlo a refs/remotes/origin/issue-75"`, `issue elegido vuelta=2`, vuelta 2 `bien`, `commits subidos commits=1`) |
| F2 la vuelta `V` (3) tiene `iniciada` y ninguna final | pasa (`T=8`; solo la línea `iniciada` de la vuelta 3; etiqueta `agente trabajando` puesta en ese momento) |
| F2.2 el arranque quita la etiqueta y no sube nada: `sha issue-N` = `S` | pasa (`[]` después; `3202b9f…` = `S`; log «devolverlo a refs/remotes/origin/issue-75») |
| F2.2 no toca la telemetría: `T` líneas y `iniciada` de `V` sin final | pasa (8 y 8) |
| F2.3 la vuelta nueva lleva número mayor que `V`; la `iniciada` de `V` sigue sin final | pasa (vuelta 4, `bien`, con `do-factory-fase-implementando`; `v3 iniciada` sin final: Z8 la marca como «vueltas sin final: [3]», lo que rompe el escenario a propósito) |
| F3 caída con el agente lanzado: `issue-N` existe y la `iniciada` de `V` (1) no tiene final | pasa (`V=1`, `A=3` ficheros en `sesiones/`) |
| F3 primer fallo: sale con 0, sin comentario nuevo (`C=0`), Pendiente, vuelta `V+1` en `fallo` con motivo de las carpetas, sin ronda | pasa (`vuelta fallida motivo="varias carpetas de planes"`; `[2,"fallo","varias carpetas de planes"]`) |
| F3 segundo fallo: sale con 0, log «fallos seguidos: se abre la ronda fallos» con `fallos=3`, marca `fallos`, Humano | pasa (`<!-- factory:humano:fallos:76:d071f4a… -->`) |
| F3 tabla con tres filas: la caída con `vuelta cortada` (vuelta `V`) y dos con `varias carpetas de planes` | pasa (`\| 1 \| 06-12 13:50 \|  \| vuelta cortada \|`, `\| 2 … carpetas \|`, `\| 3 … carpetas \|`) |
| F3 las dos vueltas no lanzaron ningún agente | pasa (`sesiones/` sigue con 3 ficheros = `A`) |

Z1-Z8 tras F1, tras F2 y tras F3: limpios (Z3 tras F1 y F2: queda el sandbox del issue en Planeando, válido; tras F3 ninguno).

### G · Seguridad del sandbox (#77)

La vuelta de `sf_once` llegó a Planeando y el sandbox `…-issue-77` existía (no acabó en ronda).

| Casilla | Resultado |
| --- | --- |
| `curl https://api.github.com` dentro del sandbox imprime `403` | pasa (`403`, rc 0) |
| `git ls-remote origin` dentro falla; `~/.config/gh` y `~/.git-credentials` no existen | pasa (`remote: Blocked by local rule for github.com:443`, `fatal … 403`, rc 128; `ls: cannot access` los dos) |
| `~/.claude/skills` con los `do-factory-*` y `~/factory/entrada.json` fuera del clon | pasa (11 `do-factory-*` más `k-wiki` y `synced`; `/home/agent/factory/entrada.json`) |
| `sbx secret ls -g` sin el secreto `github` | pasa (solo `anthropic`) |
| ninguna sesión con `git push` ni respuesta de `api.github.com` | pasa (`grep -lE` sin ficheros, rc 1) |
| al acabar: cerrar y `sf_once 999999` borra el sandbox (Z3) | pasa (`sandbox limpio sin subir nada … operación=borrarlo`) |

Z1-Z8 limpios, también tras el cierre.

### H · Recorrido completo y cierre (#78)

No salió ninguna ronda `dudas`. De Pendiente a la ronda `cerrar`: 10 min (13:56:08 a 14:06:04); hasta el cierre, 12 min 5 s (cierre 14:08:13). Bloque «Cerrado»: **12 sesiones, 7 min 51 s, 6 vueltas, 3,34 $** (opus-5-5 2,48 $; sonnet-5-5 0,87 $; precio de lista).

| Casilla | Resultado |
| --- | --- |
| Cada vuelta deja `### Fase` e `### Informe de vuelta · <Fase>` con los 7 campos; commits en `origin/issue-N`; publicado después del push | pasa (Planeando 1fff108, Implementando a744b7d, Creando tests fe398b1, Depurando c5df451; los cuatro antecesores de `issue-78`; Z7 limpio) |
| La tarjeta solo pisa Pendiente, fases y Humano | pasa (`$ST`: Pendiente 4, Planeando 8, Implementando 8, Creando tests 10, Depurando 15, Humano 1; log `issue movido columna=…`: Planeando, Implementando, Creando tests, Depurando, Humano; luego Hecho) |
| El issue status es *In progress* en las fases; cada fase sale al menos una vez; `Humano` solo con *In review* | pasa (los dos `grep -v` sin salida; las cuatro fases solo con `In progress`; `Humano\|In review`; antes `Pendiente\|Backlog` una vez y `Pendiente\|Todo` tres) |
| Los SHA de todos los informes siguen dentro de `issue-N` | pasa |
| `### Verificación` antes de la ronda: **Rama** `issue-78 en c5df451`, **Resultado** bien | pasa |
| Ronda `cerrar`: marca con el SHA de `issue-N`, `compare/developer...issue-78`, commits, `diff --stat`, mensaje de la fusión, las dos casillas; sin sandbox | pasa (`<!-- factory:humano:cerrar:78:c5df451b… -->`; `sandboxes` vacío) |
| Un solo commit `feat(#N): <título>` sobre `D1` con autor de la cuenta del token y `telemetria.jsonl` | pasa (`4058d9a Lorenzo González <1575626+logongas@users.noreply.github.com> feat(#78): [e2e:H] 20261206-135557 Subtítulo en la página principal`; incluye `telemetria.jsonl`) |
| `D0` y `D1` antecesores; la diferencia `B`..`developer` sin `e2e` es solo la telemetría | pasa (`1 file changed, 22 insertions(+)`) |
| `### Cerrado` con **Fusionado en `developer`** y SHA, **Red de seguridad** bien, **Rama** borrada y el bloque de telemetría con tablas por sesión, fase y modelo y el JSON plegado | pasa |
| `issue-N` ya no existe; sin sandboxes; Hecho; cerrado como completado y después del «Cerrado» | pasa (comentario 13:08:07Z, cierre 13:08:13Z, `closed completed`; estado GitHub *Done*; log «rama borrada», «issue movido columna=Hecho», «issue cerrado motivo=completed») |
| Telemetría con una línea por sesión (`decidir-fase` x5, `do-factory-fase-*` x4, `respuestas-cerrar`), `red de seguridad` con `donde: verificar` (x2) y las de `vuelta` (x12) | pasa (24 líneas) |
| `parar_engine` imprime `salida=0 en N s` | pasa (`salida=0 en 1 s`; `/tmp/e2e-engine-3460811.rc` = 0; el Engine se lanzó en un shell de fondo y se paró en otra orden) |

Z1-Z8 limpios (Z5 con `issue-78` borrada: la rama de `D0..developer` no toca `do-proyecto`).

### Cosas raras (no tumban casillas)

- **`stop_reason: "tool_use"` en los `.json` de sesión**, como en las ejecuciones anteriores: sale en las sesiones completas de #75 (5) y #78 (10), todas con `rc=0` y `resultado=success`. Es un campo del último mensaje, no un fallo.
- **F2 con `V=3`, no 2**: la vuelta 3 se cortó con el `decidir-fase` aún corriendo (el «agente lanzado» que espera F2 es el del `decidir-fase`), así que ninguna sesión de esa vuelta quedó en la telemetría. La vuelta siguiente fue la 4. Es lo que dice F2.
- **H más corto que antes**: 12 min y 3,34 $ (ejecución 2: 16,5 min y 3,40 $); sin dudas y sin espera de `espera_min` visible. Esta vez se contaron 5 vueltas de trabajo más la de `respuestas-cerrar` (6 en el bloque, igual que antes).
- **`### Fase: Terminado` aparece como comentario** (con **Antes** Depurando) justo antes de `### Verificación` y de la ronda `cerrar`, igual que en las ejecuciones 1 y 2: no es fase del Brain ni Humano, y la tarjeta no pasa por ahí.
- **Z3 tras F1 y F2** enseña el sandbox de #75 (issue en Planeando): válido.
- El shell de la herramienta movió a segundo plano esperas largas (más de 3 min); no afectó al Engine, que corre aparte con su subshell.

### Issues creados y estado final

#75 (F1+F2), #76 (F3), #77 (G) y #78 (H), todos `[e2e:…]`. #78 cerrado `completed` por el Engine y fusionado en `developer` como `4058d9a` (`developer` pasó de `0546656` a `4058d9a` pasando por `a312800`, el commit `e2e/…-h.txt` de la persona); #75 y #76 los cerró la P0; #77 lo cerró el propio escenario. Ramas `issue-75…78` borradas por la P0 o por el Engine. En GitHub quedan `developer`, `master` e `issue-12/13/21/22` (ajenas, no tocadas). Ningún issue abierto, ningún Engine vivo, ningún sandbox de la factoría, `~/factorias` sin configuraciones derivadas. `git status` de REPO solo muestra este fichero de resultados modificado.

## Ejecución 3 · lote I-K · 2026-12-06

Binario compilado de nuevo desde `software-factory/` (commit 90fa5ba) en `/tmp/sf-orq/sf`. Utilidades copiadas tal cual de `/tmp/sf-orq/goal-env8.sh` a `goal-env9.sh` (`e9.sh` añade el `gh` con reintentos y `p0run`, que guarda `RUN` y `D0` en `state9.sh`; `zz` agrupa Z1-Z8). P0 antes de I, J y K y una P0 final; Z1-Z8 después de cada uno. Sin cambios en código, `goal.md`, skills ni plan.

Resumen: **I, J y K pasan todas sus casillas** y Z1-Z8 salen limpios tras cada uno, igual que en la ejecución 2. Ningún fallo del Engine, ningún cuelgue de `decidir-fase`. K volvió a acabar en «sin resolver». Z1 no dio ningún falso positivo (se esperaron 15 s antes de `zz` y se comprobó por REST: 0 issues con la etiqueta).

### I · La red de seguridad del cierre falla (issue #79, RUN 20261206-141051)

| Casilla | Resultado |
| --- | --- |
| Pasos 1-4 de H hasta la ronda `cerrar`; `parar_engine` | pasa (`salida=0 en 1 s`; sin rondas `dudas`; 4 informes con los 7 campos y sus SHA (3407f3a, 644eb55, 2e21b05, e9774ef) antecesores de `issue-79`; `### Verificación` bien en `issue-79 en e9774ef`; ronda con marca `cerrar:79:e9774ef…`; `$ST`: Planeando 9, Implementando 8, Creando tests 10, Depurando 14, Humano 1 con `In review`, Pendiente 3 (`Backlog` 1, `Todo` 2); las fases siempre `In progress`; `sandboxes` vacío; log `issue movido`: Planeando, Implementando, Creando tests, Depurando, Humano) |
| `### Verificación` con **Rama** `developer` con el squash y **Resultado** falla con las últimas líneas de la salida, sin `<!--` | pasa (`[ERROR] …E2eRoto20261206-141051.java:[1,16] reached end of file while parsing`; la única `<!--` del comentario es la marca `<!-- factory -->`) |
| `sha developer` sigue siendo `D`; `$WORK/clon` en `developer` igual que `origin/developer` | pasa (`4058d9a` antes y después; `## developer...origin/developer`) |
| Issue abierto, en Pendiente, con la rama `issue-N` | pasa (log «la red de seguridad del cierre falla: no se sube nada y el issue vuelve a Pendiente»; `issue-79` en `b18fe82`; abierto) |
| Paso 4: `### Respuesta no recogida` («la última ronda ya se aplicó») | pasa (Humano) |
| Paso 5: la fábrica arregla la compilación y vuelve a `### Verificación` bien y a la ronda `cerrar` | pasa (`decidir-fase` → Depurando, `7fef9c5 [Depurando] compilación del servidor (E2eRoto20261206-141051.java): faltaba la llave de cierre; clase renombr…`; `### Verificación` en `issue-79 en 7fef9c5` bien; nueva ronda `cerrar` con ese SHA y 6 commits; 4 min 30 s desde `mover Pendiente`) |
| Paso 6: las comprobaciones del paso 6 de H | pasa: cierre unos 100 s tras mover a Respondido (14:34:45); un solo commit `d35a991 feat(#79): [e2e:I] … Subtítulo en la página principal` encima de `D1` (`a5b70f7`), autor de la cuenta del token con correo `noreply`, con `telemetria.jsonl`; `D0` y `D1` antecesores; la diferencia `B` (`7fef9c5`)..`developer` sin `e2e` es solo `telemetria.jsonl` (36 líneas); log «rama de desarrollo fusionada en el host» (por el commit `e2e/…-i.txt` de la persona); `### Cerrado` con **Fusionado en `developer`**, **Red de seguridad** bien, **Rama** borrada y el bloque de telemetría (tablas por sesión y fase); rama borrada; sin sandboxes; Hecho; cerrado `completed` a las 13:34:45Z, después del comentario (13:34:39Z); telemetría con `decidir-fase` x7, `do-factory-fase-*` x5, `respuestas-cerrar` x2, `red de seguridad` `donde: verificar` (`mal` x1, `bien` x3) y 10 vueltas con `iniciada` y final `bien`. Bloque «Cerrado»: 18 sesiones, 11 min 49 s, 4,99 $ |
| `parar_engine` final | pasa (`salida=0 en 1 s`) |

Z1-Z8: limpios.

### J · Conflicto al cerrar y ronda `conflictos` (issue #80, RUN 20261206-143605)

Esta vez el issue llegó a `cerrar` sin pasar por Depurando (Planeando 8, Implementando 7, Creando tests 17 muestras; `Terminado` desde Creando tests). En la ejecución 2 sí pasó.

| Casilla | Resultado |
| --- | --- |
| Pasos 1-4 de H hasta la ronda `cerrar` (con `e2e/<RUN>-j.txt` creado antes) y `parar_engine` | pasa (`salida=0 en 1 s`; `$ST` sin incidencias: fases `In progress`, `Pendiente` `Backlog` 1 y `Todo` 2; ronda `cerrar:80:da8a4ff…` tras `### Verificación` bien; 6 min de Pendiente a la ronda; sin sandboxes) |
| Ronda `### Conflicto: falta tu ayuda` con marca `conflictos:80:<SHA issue-N completo>:<DJ completo>`, el fichero en la lista, `git merge <DJ>`, `Ya está resuelto` y `Cerrarlo sin fusionar` | pasa (marca `conflictos:80:3b327566bbe69b3eccba2a42431cbba2045a4a85:9cd391ef377f02c0d2f0a03ad295f61d4de32e89`; `DJ` = `9cd391e…`; `e2e/20261206-143605-j.txt` en la lista; `git merge 9cd391e…`; log «conflicto al traer la rama de desarrollo para cerrar ficheros=[e2e/20261206-143605-j.txt]»; `issue-80` = `3b32756` tras la sesión `respuestas-cerrar`) |
| `developer` sigue en `DJ`; issue en Humano y abierto | pasa |
| Paso 5, sin marcar nada: `### Falta algo en tu respuesta`; Humano; misma ronda | pasa (log «respuesta sin una sola casilla ronda=conflictos»; la 2.ª línea de la ronda igual; sesiones 32 antes y después) |
| Paso 6, conflicto sin resolver: `### Falta algo en tu conflicto` con las marcas de conflicto; Humano; misma ronda; sin agente | pasa (log «conflicto sin recoger reescrita=false sinmerge=false bloques=1»; «quedan marcas de conflicto en `e2e/20261206-143605-j.txt` (líneas 1)» con `issue-80` en `af85edc`; sesiones 32) |
| Paso 7, resuelto bien: `### Conflicto recogido`; Pendiente; sin agente | pasa (`conflicto recogido commit=3e7abb5`; «ya contiene 9cd391e de `developer`»; `issue-80` contiene `DJ`; sesiones 32; sin «agente lanzado») |
| Paso 8: las comprobaciones de H; `e2e/<RUN>-j.txt` en `developer` como lo resolvió la persona | pasa: nueva ronda `cerrar:80:1a780f9…` 4 min 23 s tras `mover Pendiente` (pasó por `decidir-fase`, Depurando, `decidir-fase` y la red de seguridad); cierre unos 115 s tras mover a Respondido (14:57:57); un solo commit `3ca145a feat(#80): [e2e:J] … Subtítulo en la página principal` encima de `D1` (`6e5cd16`, el commit `e2e/…-j2.txt` de la persona), autor de la cuenta del token con `noreply`, con `telemetria.jsonl`; `git show developer:e2e/<RUN>-j.txt` = `resuelto`; `D0` y `D1` antecesores; la diferencia `B` (`1a780f9`)..`developer` sin `e2e` es solo la telemetría (35 líneas); `### Cerrado` completo; rama borrada; Hecho; cerrado `completed` a las 13:57:56Z, después del comentario (13:57:48Z); sin sandboxes; telemetría con 11 vueltas `iniciada`/`bien`, 6 `decidir-fase`, 4 `do-factory-fase-*`, 2 `respuestas-cerrar`, 3 `red de seguridad` `verificar` `bien` |
| `parar_engine` final | pasa (`salida=0 en 1 s`) |

Z1-Z8: limpios.

### K · Conflicto al traer la rama de desarrollo, con agente `fusionar` (issue #81, RUN 20261206-145918)

El agente lo dejó **sin resolver** (los dos lados cambian la única línea del fichero con valores contradictorios), como en las ejecuciones 1 y 2.

| Casilla | Resultado |
| --- | --- |
| Se lanza una sesión `fusionar` | pasa (`agente lanzado tipo=fusionar skill=do-factory-fusionar`, 19,8 s; telemetría `fusionar` `donde: sandbox`; los cuatro ficheros en `sesiones/`: `.entrada.json`, `.err`, `.json`, `.txt`) |
| O resuelto | no aplica |
| O sin resolver: `### Informe de vuelta · Fusionando` con «conflicto sin resolver», ronda `conflictos` con los dos SHA en la marca; `origin/issue-N` sin merge a medias ni bloques de conflicto; sin sandbox | pasa (`**Ha surgido**: conflicto sin resolver: e2e/20261206-145918-k.txt (…)` con el motivo y `git merge --abort`; marca `conflictos:81:e9e80bf3…:d61b5559…`; `issue-81` = `5b9a40a` de la persona + `e9e80bf [Fusionando]` de la fábrica, que solo añade 4 líneas a `notas.md`; el fichero sigue valiendo `issue`; `issue-81` no contiene `d61b555`; `sandboxes` vacío; Humano, `In review`) |
| En los dos casos, `.claude/skills/do-proyecto/` sin cambios (Z5) | pasa (`z5` sin salida, tras la vuelta 1 y tras la vuelta del paso 5) |
| Paso 5: tras resolver como en J 6-7 (`### Falta algo en tu conflicto` con «líneas 1» en `issue-81` `9763819` y `### Conflicto recogido` en `b017f2b`, tarjeta en Pendiente), con un commit nuevo en `developer` (`k2`, `7982822`), `sf_once` hace el merge en el host y sin `fusionar` | pasa (log «rama de desarrollo fusionada en el host commit=c8c0cbd»; `Merge branch 'developer' into issue-81` con autor de la cuenta del token con `noreply` y padres `b017f2b` y `7982822`; `issue-81` contiene `k2`; la telemetría sigue con una sola sesión `fusionar`; la vuelta siguió con `decidir-fase` y Planeando, con su commit subido) |
| Al acabar: cerrar y `sf_once 999999` | pasa (el sandbox de `issue-81`, existente y en Planeando, desaparece: «sandbox limpio sin subir nada … operación=borrarlo») |

Z1-Z8: limpios (Z3 tras el paso 5: el sandbox de `issue-81` existía, válido; tras cerrar y `sf_once 999999`, ninguno; Z8 con 4 vueltas con `iniciada` y final).

### Cosas raras (no tumban casillas)

- **Sin cuelgues**: ningún `decidir-fase` pasó de 40 s. I tardó unos 24 min de reloj en total, J unos 21 min, K unos 5 min.
- **J sin Depurando antes del cierre**: la primera pasada (Planeando, Implementando, Creando tests, `Terminado`) fue más corta que en la ejecución 2; es criterio del agente, no cambia ninguna casilla. Tras resolver el conflicto sí pasó por Depurando (nueva ronda `cerrar` a los 4 min 23 s).
- **`developer` sigue acumulando basura de prueba**: ficheros `e2e/*` de cada ejecución y `servidor/src/main/java/E2eRoto20261206-141051.java` (el agente de Depurando «cierra y renombra la clase» en vez de borrar el fichero y el squash `d35a991` lo lleva a `developer`). La propuesta de las ejecuciones 1 y 2 (que el fichero roto lo cree la persona en una ruta que se pueda quitar) sigue sin aplicarse en `goal.md`.
- **En K el informe `### Informe de vuelta · Fusionando` va sin `### Fase:` previo ni `### Fase: Humano`**: la ronda `conflictos` sale tras el informe (coherente con 6.2, paso 8).
- **Tiempos de cierre**: con el Engine en bucle, el cierre llegó 100-115 s después de mover a Respondido en I y J (menos que los 5 min de `espera_min`).
- **Errores míos de arnés** (sin efecto en el resultado): `p0run` imprime con `| tail` y deja `RUN`/`D0` fuera del shell, así que los leo de `state9.sh`; el primer `RUN=` impreso al hacer `source` de las utilidades es el de arranque, no el de la P0. En J la espera del paso 8 usó `esperar_ronda` (sin `$ST`), así que Depurando tras el conflicto no se muestreó. Las esperas largas las mueve la herramienta a segundo plano (más de 3 min), sin efecto sobre el Engine.

### Issues creados y estado final

#79 (I), #80 (J) y #81 (K), todos `[e2e:…]`. #79 y #80 cerrados `completed` por el Engine y fusionados en `developer` (`d35a991` y `3ca145a`); #81 cerrado `not planned` por el propio escenario. `developer` avanzó de `4058d9a` a `7982822` (con los commits `e2e/…` de la persona). Ramas `issue-79` e `issue-80` borradas por el Engine; `issue-81` por la P0 final. En GitHub quedan `developer`, `master` e `issue-12/13/21/22` (ajenas, no tocadas). Ningún issue abierto, ningún Engine vivo, ningún sandbox de la factoría, `~/factorias` sin configuraciones derivadas. `git status` de REPO solo muestra este fichero de resultados modificado.

## Cierre de la fase 2 · 2026-12-06

Las ejecuciones 2 y 3 pasan completas (A–K y F3) una detrás de otra, sin tocar nada del Engine, de los skills ni de `goal.md` entre ellas, y con la misma salida casilla a casilla. La ejecución 1 no cuenta como limpia (E2/E4 destaparon el fallo de las carpetas de planes en la ronda `fallos`, arreglado en `0f4d9a3`).

Tras la ejecución 3 se ajustó `goal.md` sin cambiar ningún comportamiento: Z1 se comprueba por REST si el listado da un issue (retraso del índice de GitHub), F2 dice que no se pasa la P0 entre F1 y F2, e I avisa de que el arreglo del agente de Depurando queda en `developer`.

Observaciones que no son fallos: `stop_reason: "tool_use"` en sesiones `success` de F1 y H; `### Fase: Terminado` es una fase válida del esquema (la devuelve `decidir-fase`); el bloque de telemetría de un cierre sin sesiones dice «No hay telemetría de este issue»; `git_autor`, el login de Claude para sbx, organizaciones y `persona` distinta de la cuenta del token no se han probado.
