---
type: tecnico
title: Tarea 10 · Paquete telemetry (líneas y cuentas)
description: Line con los campos exactos de formatos.md, Append y Lines sobre telemetria.jsonl, NextTurn, Started, ConsecutiveFailures y TurnsSinceAnswer.
---

# Tarea 10 · Paquete `telemetry`: líneas, vuelta, fallos seguidos y tope

## Objetivo

Escribir y leer `telemetria.jsonl` con el mismo formato que la versión en bash (versión 1), más los cambios de especificación §9.3. Sacar de él el número de la siguiente vuelta, los fallos seguidos y las vueltas para el tope, que sobreviven a un reinicio del Engine.

## Depende de

Tarea 01.

## Qué hay que hacer

**Interfaz del paquete** (arquitectura principio 1 y §5): `Log` (`Append` y `Lines`) en `telemetry.go`, implementada por `file`; `Open(path) Log`. `Line` y las funciones puras (`NextTurn`, `ConsecutiveFailures`, `TurnsSinceAnswer`, `Started`) no llevan interfaz.

1. Leer el formato exacto en `/home/logongas/Documentos/desarrollo/bucle-ralph/prueba-bucle-ralph/factory/formatos.md:307-344` («Telemetría»). Los nombres de los campos de la arquitectura §3.7 son orientativos; mandan los de `formatos.md`:
   - `fecha` (ISO 8601 con zona), `inicio_ms`, `issue`, `vuelta`, `fase`, `sesion`, `donde`, `session_id`, `rc`, `resultado`, `error`;
   - `duracion_ms`, `duracion_claude_ms`, `duracion_api_ms`, `turnos`;
   - `tokens {entrada, salida, cache_leida, cache_escrita, razonamiento}`;
   - `modelos {"claude-<modelo>": {coste_usd, entrada, salida, cache_leida, cache_escrita}}`;
   - `coste_usd`, `subagentes`, `permisos_denegados`;
   - `dentro_de_sesion`, solo en la red de seguridad.
2. Cambios de especificación §9.3 que entran en el struct:
   - **dos** líneas nuevas por vuelta con `sesion: "vuelta"`, el mismo `vuelta`, el campo nuevo `tipo` (`normal | respuesta`) y sin `donde`: la `iniciada`, al elegir el issue, y la **final**, al acabar;
   - el campo nuevo `motivo` (solo en las líneas `sesion: "vuelta"` con `fallo`);
   - `dentro_de_sesion` siempre `false` en la red;
   - `resultado` admite `sin esquema` y, en las líneas de vuelta, `iniciada | bien | fallo | cuota | cortada` (`cuota`: cuota de Claude agotada; `cortada`: parada limpia por señal o `--run-once` que tendría que esperar; ninguna de las dos cuenta).
3. Lo que no se sabe va a `null`: punteros sin `omitempty`, salvo `tipo`, `donde`, `motivo` y `dentro_de_sesion`, que llevan `omitempty` (arquitectura §3.7).
4. Código en `engine/internal/telemetry/`:
   ```go
   type Line struct { ... }
   // telemetry.go: type Log interface { Append(l Line) error; Lines() ([]Line, error) }
   type file struct{ path string }
   func Open(path string) Log            // no toca el disco hasta el primer Append o Lines
   func (f *file) Append(l Line) error    // O_APPEND|O_CREATE, una línea, 0600
   func (f *file) Lines() ([]Line, error) // salta las líneas rotas; fichero inexistente = vacío
   func NextTurn(lines []Line) int       // 1 + la mayor vuelta, contando también las iniciada
   func ConsecutiveFailures(lines []Line) []Line
   func TurnsSinceAnswer(lines []Line) int
   func Started(issue, turn int, kind string, now time.Time) Line // la línea iniciada; kind: normal | respuesta
   ```
   - `Started` rellena `fecha` e `inicio_ms` con `now` (una sola lectura del reloj), `sesion: "vuelta"`, `tipo` y `resultado: "iniciada"`. La escribe `turn` al elegir el issue (tarea 25).
   - `NextTurn` mira todas las líneas, también las `iniciada`: una vuelta cortada no repite número (especificación §9.3).

   `ConsecutiveFailures` y `TurnsSinceAnswer` solo miran las líneas `sesion: "vuelta"`, en **el orden del fichero** (solo se escribe añadiendo al final; no se ordena por `inicio_ms`, que depende del reloj):
   - **Vuelta cortada**: una `iniciada` sin línea final con su mismo `vuelta` (la caída del Engine la dejó así) cuenta como una `fallo` con `motivo: "vuelta cortada"`, en el sitio de la `iniciada`. La **última** `iniciada` del fichero sin final es la de la vuelta en curso y no cuenta: `factory` llama a estas funciones después de escribir la suya.
   - `ConsecutiveFailures` (fallos, especificación §6.9): las de `resultado: "fallo"` y las vueltas cortadas posteriores a la última `bien` (de cualquier `tipo`). Devuelve esas líneas; la de una vuelta cortada es una `Line` con `resultado: "fallo"` y `motivo: "vuelta cortada"` (para la tabla de la ronda `fallos`). Las `cuota` y `cortada` no cuentan ni cortan la cuenta.
   - `TurnsSinceAnswer` (tope, especificación §6.8): cuántas de `tipo: "normal"` y `resultado: "bien"` hay desde la última de `tipo: "respuesta"` y `resultado: "bien"` (o desde el principio si no hay ninguna). No cuentan las `iniciada`, `fallo`, `cuota` ni `cortada`, ni las vueltas cortadas.

   Son las únicas que cuentan el tope y los fallos: `factory` compara con `tope_vueltas` y `fallos_max` (arquitectura §6, tabla de decisiones).
5. Una función que construya la `Line` de una sesión de agente a partir de `agent.Session` **no** va aquí, porque `telemetry` no importa `agent`. Va en `factory` (tarea 26): la escribe `land`, después de comprobar los commits y antes de subirlos (arquitectura decisión 30). La línea final de la vuelta la escriben `work` y `respond`, o `abandon` con `cortada`.

## Fuera de esta tarea

- El bloque de «Cerrado» (tarea 11).

## Cómo se prueba que está hecha

```bash
go test ./engine/internal/telemetry/...
golangci-lint run
```

- [x] `telemetry.go` solo tiene `Log`. `<paquete>.go` solo tiene la interfaz, con un comentario por método; la implementación es un tipo sin exportar con `var _ <Interfaz> = (*<tipo>)(nil)`; quien la usa la guarda como interfaz.
- [x] Ida y vuelta: las líneas reales de `/home/logongas/Documentos/desarrollo/bucle-ralph/prueba-bucle-ralph/agents_plans/22-refactorizar-la-parte-de-angular/telemetria.jsonl` se leen y, al volver a codificarlas, dan el mismo JSON (normalizado). Se copian a `testdata/`.
- [x] Una línea rota en medio se salta sin error.
- [x] Una línea con campos desconocidos se lee igual, porque el formato puede crecer.
- [x] `NextTurn` de un fichero vacío es 1, de uno con vueltas 3 y 7 es 8, y de uno cuya última línea es la `iniciada` de la vuelta 8, sin final, es 9.
- [x] `Started` da una línea `vuelta` con `tipo`, `resultado: "iniciada"` y `fecha` e `inicio_ms` de la misma hora.
- [x] `ConsecutiveFailures`, con una tabla: sin fallos, 2 fallos tras una `bien`, fallos con una `bien` de `tipo: "respuesta"` en medio (el «Reintentar» de la ronda `fallos`: cuentan solo los posteriores), fallos con líneas `cuota` y `cortada` entre medias (ni cuentan ni cortan), una `iniciada` sin final en medio (cuenta como `fallo` con `motivo: "vuelta cortada"`, en su sitio), la última `iniciada` sin final (la de la vuelta en curso: no cuenta) y líneas de sesión intercaladas que no cuentan.
- [x] `TurnsSinceAnswer`, con una tabla: sin líneas es 0; sin ninguna respuesta cuenta desde el principio; vuelve a cero tras una `respuesta` `bien`; una `respuesta` con `fallo` no la pone a cero; las `iniciada`, y las `fallo`, `cuota` y `cortada` de tipo `normal`, no cuentan.
- [x] Las dos siguen el orden del fichero: con `inicio_ms` desordenados (reloj cambiado) el resultado es el mismo que con el orden de escritura.
- [x] `Append` concurrente no hace falta (un solo goroutine), pero dos `Append` seguidos dejan dos líneas completas.

## Referencias

- `../especificacion.md` §9.3, §6.2 paso 12, §6.8, §6.9, §6.10, decisiones 27 y 49.
- `../arquitectura.md` §3.7, §4 («Telemetría»), §6 (tabla de decisiones y «Tope»), §8 («Parada»), §11, §13 (`telemetry`), decisiones 30 y 36.
- `formatos.md` «Telemetría» de la versión en bash (ruta arriba).

## Al terminar

- `go test ./...` y `golangci-lint run` en verde.
- `/do-git-commit` y marcar la tarea en `../task.md`.
