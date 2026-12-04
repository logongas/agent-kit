---
type: tecnico
title: Tarea 12 · Paquete comment (marcas)
description: Marca de la fábrica y de ronda, ParseMarker, IsFactory, KeepsRound, Closing, Strip, Publish, Round, Sanitize y recorte a MaxLen.
---

# Tarea 12 · Paquete `comment`: marcas y envoltorio de los comentarios

## Objetivo

Reconocer y poner las marcas de los comentarios de la fábrica. De esas marcas sale el estado de las rondas sin que el Engine guarde nada propio.

## Depende de

Tarea 01.

## Qué hay que hacer

En `engine/internal/comment/` (arquitectura §3.8):

```go
const Mark = "<!-- factory -->"
const MaxLen = 65536
type RoundKind string // dudas | cerrar | conflictos | fallos (constantes)
type Marker struct {
    Kind   RoundKind
    Issue  int
    SHA    string // issue-N, completo (40 hex)
    DevSHA string // solo en conflictos
}
func (m Marker) String() string                   // <!-- factory:humano:<tipo>:<N>:<SHA>[:<SHA rama>] -->
func ParseMarker(body string) (m Marker, found, valid bool) // solo la segunda línea del cuerpo
func IsFactory(body, author, account string) bool // autor == cuenta (sin distinguir mayúsculas) y primera línea == Mark
func KeepsRound(body string) bool                 // «Respuesta no recogida», «Falta algo en tu respuesta», «Falta algo en tu conflicto»
func Closing(body string) (closed, unmerged bool) // «Cerrado» o «Cerrado sin fusionar»
func Strip(body string) string                    // quita Mark, marca de ronda y <!-- factory:telemetria -->
func Publish(text string) string                  // Mark + "\n" + text, recortado a MaxLen
func Round(m Marker, title, person, text string) string // Mark, marca, "### <título>", "@<persona>, <texto>"
func Sanitize(text string, max int) string        // texto que no escribe el Engine: sin "<!--" y recortado a max
```

- Formato de ronda (especificación §6.6): tres líneas que pone el Engine, `<!-- factory -->`, la marca de ronda y `### <título>`, seguidas de `@<persona>, <texto>`. La marca va **siempre en la segunda línea**.
- `conflictos` lleva **dos** SHA (decisión 32); los otros tipos, uno. La ronda del tope es de tipo `dudas` (especificación §6.6).
- **`Sanitize`** (especificación §7, «Escribe»; decisión 44; arquitectura §3.8 y decisión 21): quita todo `<!--` de **todo texto que no escribe el Engine** (lo de los agentes, la salida de `proyecto.sh` y de las sesiones, asuntos de commit, nombres de fichero, mensajes de GitHub) y lo recorta a `max`, para que nunca pueda parecer una marca. Lo llaman los métodos de la tarea 13 que componen cada comentario, no quien los llama.
- **`ParseMarker`** solo mira la **segunda línea** del cuerpo (especificación §6.3 y §6.6; arquitectura decisión 34): una marca en otro sitio, por ejemplo citada, no es una marca. Tres estados:
  - `found` falso: esa línea no empieza por `<!-- factory:humano:` (no hay ronda en este comentario);
  - `found` y `valid`: la marca se entiende;
  - `found` y no `valid`: marca mal formada, la causa «la marca de la última ronda está mal formada» de la tarea 30.

  Es estricta: tipo conocido, N entero positivo, SHA de 40 hexadecimales y `DevSHA` obligatorio solo en `conflictos` y prohibido en los demás.
- **`IsFactory`** (especificación §2.2, decisión 50): un comentario es de la fábrica solo si es de la cuenta del token **y** su primera línea es `Mark`. Los de esa cuenta sin la marca son de la persona.
- **`KeepsRound`** y **`Closing`** miran el título (`### ...`) que sigue a las marcas del comentario. Los usa `lastRound` (tarea 30) para saber si la ronda sigue abierta (especificación §6.3, decisión 40) y si hay un cierre o descarte cortado detrás. `Closing` distingue `### Cerrado` de `### Cerrado sin fusionar`.
- **Recorte a `MaxLen`**: si un texto pasa de 65 536 caracteres (de GitHub, no bytes), se recortan los bloques de código más largos dejando «… N líneas más», hasta que quepa. Una función sin exportar que usarán las plantillas de la tarea 13.
- Ninguna función devuelve error.

## Fuera de esta tarea

- Los textos de cada comentario (tarea 13).

## Cómo se prueba que está hecha

```bash
go test ./engine/internal/comment/...
golangci-lint run
```

- [x] `ParseMarker` de `Round(m, ...)` da `m`, `found` y `valid` para los cuatro tipos, y `conflictos` con los dos SHA.
- [x] Tabla de marcas mal formadas (`found` y no `valid`): tipo desconocido, N no numérico, SHA corto, `conflictos` sin `DevSHA` y `dudas` con `DevSHA`.
- [x] Sin marca en la segunda línea → `found` falso; una marca válida en la tercera línea o citada más abajo → `found` falso.
- [x] `IsFactory`: autor distinto → false; la cuenta del token sin la marca en la primera línea → false; mayúsculas en el login → true.
- [x] `KeepsRound`: true con los tres títulos y false con otros (`### Reintentar`, `### Conflicto recogido`, `### Verificación`, `### Dudas resueltas`).
- [x] `Closing`: `### Cerrado` → `closed`; `### Cerrado sin fusionar` → `unmerged`; otro título → los dos falsos.
- [x] `Strip` de un comentario de ronda con telemetría deja solo el texto.
- [x] `Round` produce exactamente las tres líneas y la mención.
- [x] `Sanitize` de un texto con `<!-- factory:humano:dudas:1:<SHA> -->` no deja ningún `<!--`, y un texto largo queda en `max`.
- [x] Un texto de 70 000 caracteres con un bloque de código largo queda ≤ `MaxLen` y con «… N líneas más».

## Referencias

- `../especificacion.md` §2.2, §6.3, §6.6, §7 («Escribe»: saneado y tamaño), decisiones 32, 40, 44 y 50.
- `../arquitectura.md` §3.8, §4 («Ronda»), §13 (`comment`), decisiones 21 y 34.

## Al terminar

- `go test ./...` y `golangci-lint run` en verde.
- `/do-git-commit` y marcar la tarea en `../task.md`.
