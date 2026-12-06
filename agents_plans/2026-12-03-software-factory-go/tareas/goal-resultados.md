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
