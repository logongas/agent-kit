---
type: tecnico
title: Tarea 13 · Paquete comment (plantillas y textos)
description: comment.New y *Texts, una plantilla text/template embebida por comentario, sus métodos de datos, golden files y la revisión de los textos por la persona.
---

# Tarea 13 · Paquete `comment`: plantillas y textos

## Objetivo

Tener el texto de cada comentario que publica el Engine en una plantilla Markdown que la persona pueda revisar sin leer Go. Los textos nuevos o cambiados los revisa la persona (especificación decisión 29): ver el punto 8.

## Depende de

Tareas 06 (usa `agent.Report`) y 12. No depende de la 11: `comment` no importa `telemetry`; `Closed` y `ClosedUnmerged` reciben el bloque de telemetría ya hecho como texto (`ClosedData.Telemetry`), que compone `factory` con `telemetry.ClosedBlock` (arquitectura §11).

## Qué hay que hacer

**Interfaz del paquete** (arquitectura principio 1 y §5): `Texts` en `comment.go`, con un método por comentario (los de la tabla de abajo), implementada por `texts`; `New() (Texts, error)`. Las marcas y funciones puras de la tarea 12 no llevan interfaz.

0. `type Commit struct{ SHA, Subject string }` en `comment` (arquitectura §3.8): `comment` no puede importar `git`, así que `TurnReport` y `AnswerApplied` reciben `[]comment.Commit` y `factory` convierte los `[]git.Commit`.
1. **Sin estado global** (arquitectura principio 9, decisión 25):
   ```go
   type texts struct{ t *template.Template }
   func New() (Texts, error) // compila templates/*.md.tmpl
   ```
   Los textos son **métodos** de `Texts`. `main` llama a `New` una vez al arrancar (un error ahí es fatal, como un Brain inválido; tarea 24) y pasa el `Texts` a `factory.New`. Sin `MustParse` ni plantillas en variables de paquete.
2. Plantillas en `engine/internal/comment/templates/*.md.tmpl` (`text/template`, embebidas), **una por comentario**:

   | Método de `Texts` | Comentario | Texto en |
   | --- | --- | --- |
   | `PhaseChange` | `### Fase: <fase>` | especificación §6.2.10 |
   | `TurnReport(phase, r, commits)` | `### Informe de vuelta · <Fase>` | especificación §4.6 |
   | `MergeReport` | informe de `Fusionando`: los campos de `fusionar` y en **Ha surgido** `conflicto resuelto: <ficheros>` o `conflicto sin resolver: <ficheros y por qué>` | especificación §4.6 (`fusionar`), arquitectura §12 |
   | `Verification` | `### Verificación`, de `issue-N` o de la rama de desarrollo con el squash («Rama: `<rama>` con el squash») | especificación §6.4, §6.5 paso 3 |
   | `DoubtsRound` | ronda `dudas` | arquitectura §12 |
   | `TopeRound` | ronda del tope (marca de tipo `dudas`), con la fase y el motivo del último `### Fase` de la fábrica (los da `factory`) | arquitectura §12, especificación §6.8 |
   | `CloseRound` | ronda `cerrar` | arquitectura §12 |
   | `ConflictRound` | ronda `conflictos` con las casillas «Ya está resuelto» y «Cerrarlo sin fusionar»: al traer (remite a `notas.md`) o, con `AtClose` o un merge descartado con bloques, la lista `Files` de ficheros en conflicto | arquitectura §12, especificación §6.6 |
   | `FailuresRound` | ronda `fallos`, también la variante de la fusión que no cuadra | arquitectura §12 |
   | `NotCollected(person, reason)` | «Respuesta no recogida» con sus siete motivos, también «la última ronda ya se aplicó» | arquitectura §12, especificación §6.3 |
   | `MissingAnswer` | «Falta algo en tu respuesta» de `fallos` y `conflictos` (ninguna casilla o las dos) | arquitectura §12 |
   | `Retry` | «Reintentar» aplicado | arquitectura §12 |
   | `AnswerApplied(text, commits)` | comentario de `respuestas-*`: su texto saneado y los commits | especificación §4.6, §6.3 paso 4 |
   | `ConflictCollected` | «Conflicto recogido» | arquitectura §12 |
   | `ConflictMissing` | «Falta algo en tu conflicto» | arquitectura §12 |
   | `Closed` | `### Cerrado` con la línea `- **Rama**:` (borrada, o conservada con `BranchKept`) + telemetría | especificación §6.5 |
   | `ClosedUnmerged` | `### Cerrado sin fusionar` + telemetría | arquitectura §12 |

3. Un struct de datos por comentario (`PhaseChangeData`, `MergeReportData`, `DoubtsData`...) y un método que solo prepara datos:
   - SHA corto (7);
   - `si` → «sí», `no_probado` → «no se ha probado»;
   - textos de «Ha surgido»;
   - recorte de la salida a 40 líneas (Verificación) o a 20 (fallos) y del `diff --stat` a 200;
   - las casillas de las dudas, con la recomendada primero y «(recomendada)», y la última «Otra: la escribo en un comentario `D-nn: ...`».
4. Los SHA **sin comillas invertidas** en informes y listas de commits, para que GitHub los enlace (especificación §4.6).
5. Las rondas se envuelven con `Round` y el resto con `Publish` (tarea 12). Todo pasa por el recorte a `MaxLen`.
   - **Todo texto que no escribe el Engine** pasa por `Sanitize` (tarea 12) **dentro** del método que compone el comentario, no en quien llama (especificación §7 y decisión 44; arquitectura §3.8 y decisión 21): campos del informe y de `fusionar`, dudas, comentario de respuesta, la salida de `proyecto.sh` en `Verification`, lo último de la salida de una sesión en `FailuresRound`, los asuntos de commit (`Commit.Subject`), los nombres de fichero (`diff --stat`, ficheros en conflicto, motivos de `ConflictMissing`) y los mensajes de error de GitHub en la columna «Fallo» de `FailuresRound`.
6. Ningún método devuelve error. `TestTemplatesParse` llama a `New` y comprueba que no falla.
7. **Golden files** `testdata/<comentario>[-caso].golden` con flag `-update`: al menos un caso por método y los casos con variantes:
   - informe con «no se ha probado» y «Ha surgido» de cada tipo; `MergeReport` resuelto y sin resolver;
   - `Verification` de `issue-N` y de la rama de desarrollo («Rama: `<rama>` con el squash»), bien y con la salida que falla;
   - ronda `conflictos` al traer (con `notas.md`), «al cerrar» con los ficheros y con un merge descartado con bloques;
   - fallos con tres filas (una de `vuelta cortada`), tras una respuesta no aplicada y de la fusión que no cuadra;
   - ronda del tope con la fase y el motivo del último `### Fase`;
   - `NotCollected` con «la última ronda ya se aplicó»; `MissingAnswer` de `fallos` y de `conflictos`;
   - `Closed` con la rama borrada y con la rama conservada.
8. **Textos aceptados por la persona.** La persona revisó el borrador el 2026-12-03 y el 2026-12-04 aceptó los textos actuales de arquitectura §12: los goldens se generan a partir de ellos y no hace falta otra revisión. De la revisión del 2026-12-03 queda un cambio sobre arquitectura §12: el párrafo «Cómo responder» va en **pasos numerados**, como párrafo aparte **justo después de la mención**, en las cinco rondas que lo llevan (dudas, tope, cerrar, conflictos y fallos). Para la ronda `dudas`:

   ```markdown
   ### Dudas: falta tu respuesta
   @<persona>, hay dudas que solo puedes responder tú.

   **Cómo responder** (desde GitHub):
   1. Marca **una casilla por pregunta** en este comentario.
   2. Si eliges «Otra», escribe un comentario tuyo con una línea `D-nn: ...` por duda.
   3. Cuando acabes, **mueve la tarjeta a Respondido**.

   #### D-01 · <pregunta>
   ...
   ```

   En las otras rondas cambian los pasos 1 y 2 según sus casillas:
   - tope: «Marca **una casilla**» y «Si eliges «Cambiar el plan» u «Otra», escribe un comentario tuyo con una línea `D-tope: ...`»;
   - cerrar: «Marca **una casilla**» y «Si eliges «Que la fábrica siga», escribe un comentario tuyo con lo que quieres que haga»;
   - conflictos: «Marca **una casilla**», sin paso de comentario. Son dos pasos. La frase de lo que comprueba «Ya está resuelto» se queda tras las casillas;
   - fallos: «Marca **una casilla**», sin paso de comentario. Son dos pasos.

   En la ronda `cerrar`, el párrafo que en el borrador va al final pasa a estar tras la mención y su primer párrafo.

   Las líneas que el borrador dice en la frase de la mención («Para responder desde GitHub: ...») se quitan de ella.

## Cambios respecto al plan

Escrito en la tarea 12, a raíz de su verificación (decidido por el `decididor`; no cambia la especificación ni la arquitectura):

- **Título de `AnswerApplied`**: tiene que ser el mismo con y sin commits (los commits van detrás del texto, especificación §4.6). La tarea 30 compone `AnswerApplied(comentario, nil)` para comprobar en Go que un `Pendiente` no publica un título que leen `KeepsRound` o `Closing` (tarea 30, «Cambios respecto al plan»). Una prueba lo fija.
- **`Sanitize` va campo a campo**: dos campos saneados pegados (uno acaba en `<!` y el siguiente empieza por `--`) vuelven a formar `<!--`. Regla de las plantillas: entre dos campos que no escribe el Engine va siempre texto del Engine que no pueda completar un `<!--` (no guiones ni `!` sueltos en la frontera). La prueba de inyección mira el cuerpo completo, no cada campo, con las variantes de frontera de la casilla. Descartado sanear el resultado entero: habría que saltarse a mano las marcas y el bloque de telemetría, que sí escribe el Engine, y escondería errores de las plantillas.
- **Vallas de código alrededor de texto que no escribe el Engine** (salida de `proyecto.sh` en `Verification`, lo último de la salida en `FailuresRound`, `diff --stat` en `CloseRound`): llevan una comilla invertida más que la secuencia de comillas más larga del texto, y como mínimo 3, calculado por una función sin exportar de `comment` que usan las plantillas. Así ninguna línea de dentro cierra la valla, ni en GitHub ni en `codeBlocks` (que cierra con una línea de al menos tantas comillas como la apertura), y `fit` no puede recortar líneas del Engine como las casillas de `fallos`. El texto de varias líneas que va fuera de una valla (contexto de las dudas, `hecho`, el texto de `AnswerApplied`...) y deja una valla abierta se cierra al final de ese texto, para que no se empareje con una valla del Engine posterior. Se mira sobre el texto **ya saneado y recortado** (el recorte de `Sanitize` puede dejar abierta una valla que estaba cerrada) y con la misma regla de vallas que `codeBlocks` (un helper común, no dos criterios). También se cierran las vallas `~~~`: `codeBlocks` no las ve, pero en GitHub una `~~~` sin cerrar convierte en código las casillas que vienen detrás y ya no se pueden marcar. Descartado escapar o quitar las comillas en `Sanitize`: cambia el texto más allá de lo que piden la especificación §7 y la decisión 44.

Escrito en la tarea 13 (decidido por el `decididor`; no cambia la especificación ni la arquitectura):

- **`codeBlocks` ve también las vallas `~~~`** (cambia código de la tarea 12): un solo escáner de vallas (`fence.go`) para `codeBlocks`, `fit` y el cierre de las vallas del texto ajeno, con la regla de CommonMark sin contenedores: valla de 3 o más `` ` `` o `~` con como mucho 3 espacios de sangría (un tabulador ya no es valla), que solo cierra el mismo carácter, al menos tan largo y sin info; la valla que se añade al cerrar lleva la sangría, el carácter y la longitud de la de apertura. Con un escáner solo de comillas, un texto ajeno `~~~` / ```` ``` ```` / `~~~` no tenía ningún cierre que dejara bien a la vez GitHub y `codeBlocks`. No se modelan las listas: quedan sin cubrir una valla de lista cuyo cierre tiene otra sangría y una valla de lista abierta seguida de texto en la columna 0 dentro del mismo campo.
- **Texto ajeno en sitios de una línea** (títulos `#### D-nn · …`, casillas, listas de ficheros y commits, campos del informe de una línea, celdas de la tabla de `fallos`): tras `Sanitize`, los saltos de línea pasan a espacios, y en las celdas además `|` a `\|`; así no puede añadir casillas, campos ni filas. El texto de varias líneas (`hecho`, `queda`, contexto, respuesta recomendada, descartado, abierto, texto de `AnswerApplied`) se queda en varias líneas con las vallas cerradas; si va detrás de un prefijo del Engine en la misma línea (`- **Hecho**: `), su primera línea no cuenta como valla al cerrarlas, porque en el comentario no lo es y cerrarla abriría un bloque. `Sanitize` no cambia. Descartado solo cerrar vallas: deja tablas rotas y casillas inyectadas (una `- [x] Cerrarlo sin fusionar` en un nombre de fichero de la ronda `conflictos`).
- **Límites de `Sanitize`**: unas 1000 runas en los campos de una línea y 10 000 en los de varias líneas fuera de valla, para que un campo enorme no empuje las casillas más allá de `MaxLen` (en la ronda `dudas`, las 10 000 se reparten entre las dudas; no se reparten la pregunta ni las opciones, así que muchas dudas con muchas opciones de 1000 caracteres aún pueden pasar de `MaxLen` y perder las últimas casillas: límite conocido, poco realista); `MaxLen` en lo que va dentro de una valla (lo acorta `fit`). El texto de `AnswerApplied` se recorta a lo que deja libre lo que añade el Engine, para que el corte final no se lleve los commits, pero siempre cabe su primera línea (se reserva el doble, por si es una valla y se le añade la de cierre), para que el título sea el mismo con commits y sin ellos. En las salidas se toman primero las últimas 40 o 20 líneas y después se sanea.
- **`- **Commits**:`** del informe y de `AnswerApplied`: el primer commit en la misma línea y los demás debajo, sangrados 2 espacios, en el mismo elemento; sin commits, el informe dice `ninguno` y `AnswerApplied` no pone la línea.
- **`diff --stat` a 200**: son líneas; si pasa, las 200 primeras, «… N líneas más» y la última, la del resumen; se sanea después de elegirlas.

## Fuera de esta tarea

- Decidir cuándo se publica cada comentario (tareas 25-33).

## Cómo se prueba que está hecha

```bash
go test ./engine/internal/comment/...
go test ./engine/internal/comment/... -update   # solo al cambiar textos a propósito
golangci-lint run
```

- [x] `comment.go` solo tiene `Texts`. `<paquete>.go` solo tiene la interfaz, con un comentario por método; la implementación es un tipo sin exportar con `var _ <Interfaz> = (*<tipo>)(nil)`; quien la usa la guarda como interfaz.
- [x] `TestTemplatesParse` pasa (sobre `New`), y no hay plantillas ni `MustParse` en variables de paquete.
- [x] Todos los goldens pasan y siguen los textos aceptados de arquitectura §12 (punto 8).
- [x] Un informe con `compila.estado = si` y dos commits da exactamente el formato de especificación §4.6, con los SHA sin comillas invertidas.
- [x] La ronda de dudas con dos dudas tiene las casillas en el orden pedido y la de «Otra» con su `D-nn`.
- [x] Las cinco rondas llevan «Cómo responder» en pasos numerados tras la mención (punto 8).
- [x] En cada plantilla, una prueba mete `<!-- factory:humano:... -->` en cada campo que no escribe el Engine (punto 5: campos de agente, salida de `proyecto.sh`, salida de sesión, asuntos de commit, nombres de fichero, mensajes de GitHub) y comprueba que no sale.
- [x] `AnswerApplied(t, commits)` y `AnswerApplied(t, nil)` dan el mismo título (la primera línea tras las marcas, la que leen `KeepsRound` y `Closing`): la tarea 30 lo comprueba con `nil` antes de tener los commits.
- [x] La prueba de inyección de cada plantilla mira el **cuerpo completo** ya compuesto: los únicos `<!--` son `Mark` en la primera línea, la marca de ronda en la segunda (rondas) y la marca de telemetría de `ClosedData.Telemetry` (`Closed`, `ClosedUnmerged`). Se inyectan en cada campo que no escribe el Engine variantes con `<!-- factory:humano:dudas:1:<SHA> -->` en medio, que empiezan por `-`, `--` o `!--` y acaban en `<`, `<!` o `<!-`, para que un `<!--` formado en la frontera de un campo con otro campo o con texto del Engine haga fallar la prueba.
- [x] En cada plantilla, los campos que no escribe el Engine con líneas de ` ``` `, de ` ```` ` y una valla sin cerrar: los bloques que ve `codeBlocks` en el comentario compuesto son exactamente las vallas que pone la plantilla, y ninguna línea del Engine de fuera de ellas (casillas, «Cómo responder»…) cae dentro de un bloque (así `fit` nunca quita líneas del Engine). Lo mismo con una valla `~~~` sin cerrar: las casillas siguen fuera de todo bloque.
- [x] La ronda `conflictos` lleva la marca con los dos SHA, el SHA completo de la rama de desarrollo en `git merge` y las casillas `- [ ] Ya está resuelto` y `- [ ] Cerrarlo sin fusionar`; «al cerrar» lista los ficheros en vez de remitir a `notas.md`.
- [x] `Closed` lleva la línea «Rama: `issue-N` borrada» o, con `BranchKept`, que se conserva y en qué SHA.
- [x] La ronda `conflictos` y «Falta algo en tu conflicto» copian tal cual los textos de arquitectura §12: piden un push normal encima de lo que ya hay (`git merge --ff-only origin/issue-<N>` antes del merge) y recuperar el commit de la ronda si se ha reescrito la rama; ninguna orden reescribe la historia.

## Referencias

- `../arquitectura.md` §1 (principio 9), §3.8, §11 («Cerrado»), §12 (textos aceptados), §13 (`comment`), §15 paso 7, decisiones 6, 21 y 25.
- `../especificacion.md` §4.6, §6.2, §6.3-6.9, §7 («Escribe»), decisiones 29, 40, 44 y 48.

## Al terminar

- `go test ./...` y `golangci-lint run` en verde.
- `/do-git-commit` y marcar la tarea en `../task.md`.
