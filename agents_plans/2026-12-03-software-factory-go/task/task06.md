---
type: tecnico
title: Tarea 06 · Paquete agent (contrato)
description: Tipos de agente, entrada.json, resultados tipados, esquemas JSON v1 embebidos, Schema y Decode con validación.
---

# Tarea 06 · Paquete `agent`: el contrato Engine ↔ Brain

## Objetivo

Fijar en código el contrato con los agentes del Brain: qué reciben (`entrada.json`) y qué devuelven (un JSON tipado por tipo de agente, validado con su esquema). Es dominio puro: no importa infraestructura.

## Depende de

Tarea 01.

## Qué hay que hacer

En `engine/internal/agent/`:

1. **Tipos** (arquitectura §3.6, tal cual):
   - `Kind`, con las constantes `DecidePhase` (`decidir-fase`), `Phase` (`fase`), `Merge` (`fusionar`), `AnswersDoubts` (`respuestas-dudas`) y `AnswersClose` (`respuestas-cerrar`);
   - `Input`, `Issue`, `Comment`, `RoundInput`, `DevInput`, con las etiquetas JSON en español de especificación §4.5;
   - `PhaseDecision`, `Doubt`, `Option`, `Report`, `Check`, `Arose`, `MergeResult` y `Answer`, con etiquetas JSON en español.
   - `Check` y `Arose` con las etiquetas de especificación §4.6: `estado`, `orden`, `resultado`, `tipo` y `detalle` (arquitectura §3.6).
   - `Report.Version` con `json:"version,omitempty"`: vale 1 en `fase` y no va en el `informe` de `fusionar` (arquitectura §3.6).
2. **Esquemas** escritos a mano en `schemas/<tipo>.v1.json`, embebidos (decisión 5):
   - draft 2020-12, `"version": {"const": 1}` y `additionalProperties: false` en todos los objetos;
   - el esquema de `informe` dentro de `fusionar` no admite `version` (es el mismo `Report` sin ella);
   - enums: `compila.estado` (`si | no | no_probado`), `tests.estado` (`pasan | fallan | no_ejecutados`), `ha_surgido.tipo` (`nada | dudas | cambio_plan | nada_que_hacer | fallo_entorno`), `fusionar.resultado` (`resuelto | cancelado`) y `resultado` de las respuestas (`Pendiente | Humano | Cerrar`);
   - `decidir-fase` es una **plantilla**: el `enum` de `fase` se rellena con las fases del Brain más `Humano`, `Terminado` y `Error`;
   - con `if/then`: si `fase` es `Humano`, `dudas` tiene `minItems: 1`;
   - `motivo` no vacío (`minLength: 1`) **solo en `decidir-fase`**; el `motivo` de `fusionar` es texto libre (especificación §4.6);
   - `comentario` de las respuestas, con `if/then` (decisión 40): vacío si `resultado` es `Cerrar`; con `Humano`, empieza por `### Falta algo en tu respuesta`; con `Pendiente`, empieza por `### ` y **no** por `### Falta algo en tu respuesta` (ese título deja la ronda abierta, especificación §6.3) ni por ningún otro título que el Engine lee como suyo (`### Respuesta no recogida`, `### Falta algo en tu conflicto`, `### Cerrado`; ver «Cambios respecto al plan»).
3. **Funciones**:
   ```go
   func Schema(kind Kind, phases []string) ([]byte, error)          // para claude --json-schema
   func Decode[T any](kind Kind, phases []string, raw json.RawMessage) (T, error)
   ```
   - Valida con `github.com/santhosh-tekuri/jsonschema/v6` (`NewCompiler`, `AddResource`, `Compile`, `Validate`) y después decodifica al struct.
   - Regla en Go dentro de `Decode`, la única que no cabe en el esquema: en `decidir-fase` (solo ahí), `motivo` de una sola línea.
   - El error de validación dice qué campo falla. Es lo que acabará en el log como «sin esquema».
4. `Input` se serializa con `json.MarshalIndent`. Una función `func (in Input) JSON() ([]byte, error)` o similar.
5. Un `doc.go` que diga que los esquemas son el contrato. Antes de cada sesión, `factory` los copia (los de todos los tipos, el de `decidir-fase` ya con las fases) a `~/factory/esquemas/<tipo>.v1.json` del sandbox, junto a `entrada.json`, con `Schema` y el tar de la tarea 09; `contrato.md` remite ahí sin copiarlos (especificación §4.5; arquitectura decisión 29; tarea 34).

## Fuera de esta tarea

- `ParseOutput`, `Session` y la cuota (tarea 07).
- Las reglas que dependen de los commits (`Humano` o `Cerrar` con commits): no son del esquema, las mira `factory` en `land` con `discardCommits` (arquitectura §3.6 y §6; tarea 26).

## Cómo se prueba que está hecha

```bash
go test ./engine/internal/agent/...
golangci-lint run
```

- [x] **Coherencia esquema ↔ struct**: un ejemplo válido por tipo en `testdata/<tipo>.valid.json` (los de especificación §4.6) pasa el esquema, se decodifica al struct y, al volver a codificarlo, sale idéntico (comparación de JSON normalizado con `go-cmp`).
- [x] `fusionar` de ida y vuelta: su `informe` no lleva `version` ni al decodificar ni al volver a codificar.
- [x] Ejemplos inválidos por tipo (tabla) fallan, y el error nombra el campo:
  - campo de más, `version` 2, `version` dentro del `informe` de `fusionar`, `fase` que no es del Brain, `Humano` sin dudas, `motivo` de `decidir-fase` vacío o con salto de línea;
  - `compila.estado` desconocido, `resultado` fuera del enum, `comentario` que no empieza por `### ` con `Pendiente`, `Humano` sin `### Falta algo en tu respuesta`, `Pendiente` con `### Falta algo en tu respuesta`, `### Falta algo en tu conflicto`, `### Respuesta no recogida`, `### Cerrado` o `### Cerrado sin fusionar` y `comentario` no vacío con `Cerrar`.
- [x] Válidos: `fusionar` con `motivo` vacío o de varias líneas (la regla es solo de `decidir-fase`); `Humano` con `### Falta algo en tu respuesta` y `Pendiente` con `### Dudas resueltas`.
- [x] `Schema(DecidePhase, fases)` contiene en el `enum` exactamente las fases más `Humano`, `Terminado` y `Error`, y es un JSON Schema que compila.
- [x] `Input` con todos los campos se serializa con los nombres de especificación §4.5, y los `omitempty` desaparecen cuando no tocan.
- [x] `depguard` no se queja (el paquete no importa infraestructura).

## Cambios respecto al plan

Hechos en la tarea 07. Los tres primeros, al pasar los esquemas a un Claude Code real (2.1.336) con `--json-schema`; el último, por decisión de la persona:

- **Sin `"$schema"`**: con `"$schema": "https://json-schema.org/draft/2020-12/schema"` claude rechaza el esquema antes de empezar («no schema with key or ref»). Los ficheros no lo llevan y siguen siendo draft 2020-12: lo fija el compilador de Go (`DefaultDraft(Draft2020)`). Ninguna palabra clave de los esquemas es exclusiva de ese draft.
- **Sin `allOf` en la raíz**: la API rechaza `allOf`, `anyOf` y `oneOf` en la raíz del esquema. Las reglas de `comentario` de `respuestas-*` van como `if/then/else` anidados (`Cerrar`, si no `Humano`, si no `Pendiente`), cada `if` con su `required`, con los mismos `pattern` y `not` de antes.
- **`"type"` en las ramas**: las ramas `then`/`not` llevan su `"type"` junto a `minItems` o `pattern`; sin él, Claude Code escribe avisos `strictTypes` en stderr.
- **`Pendiente` no puede empezar por ningún título que lea el Engine** (hecho en la tarea 12, a raíz de su verificación; decidido por el `decididor` por consenso): el `not` de `Pendiente` en `respuestas-dudas` y `respuestas-cerrar` es `^### (Respuesta no recogida|Falta algo en tu (respuesta|conflicto)|Cerrado)`, como prefijo igual que ADR-18. El comentario de `Pendiente` se publica como comentario de la fábrica y `comment.KeepsRound`/`comment.Closing` leen su título: un `### Cerrado` escrito por el agente (por ejemplo, por inyección desde el issue) haría que `lastRound` viera un cierre cortado y cerrara el issue sin fusionar; un `### Respuesta no recogida`, que la ronda siguiera abierta y se aplicara otra vez. El esquema es solo una ayuda para que el modelo se corrija en la sesión: valida el texto **antes** de `Sanitize`, que borra `<!--` y `\r`, así que `### Cerr<!--ado` lo pasa. La comprobación que decide va en Go (tarea 30, «Cambios respecto al plan»).
- **Sin `Input.Output`** (`salida` de `entrada.json`): solo servía para la alternativa del fichero de salida, que no hace falta porque Claude Code da `structured_output`. La persona decidió quitarlo (especificación §4.5, arquitectura §3.6).

## Referencias

- `../especificacion.md` §4.3-4.6, §6.3, decisión 40.
- `../arquitectura.md` §3.6 («Esquemas», «Versionado»), decisiones 5, 29 y 34.

## Al terminar

- `go test ./...` y `golangci-lint run` en verde.
- `/do-git-commit` y marcar la tarea en `../task.md`.
