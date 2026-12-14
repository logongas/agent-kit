package comment

import "github.com/logongas/agent-kit/software-factory/engine/internal/protocolos/agent"

// Texts compone los comentarios que publica la fábrica, cada uno con su plantilla de templates/.
// Lo usa factory. Cada método devuelve el comentario entero, listo para publicar: con Mark, con la
// marca de ronda en las rondas y recortado a MaxLen. Todo texto que no escribe el Engine (lo que
// viene de un agente, salidas de órdenes, asuntos de commit, nombres de fichero, mensajes de GitHub)
// sale saneado con Sanitize. Ningún método falla.
type Texts interface {
	// PhaseChange es «### Fase: <fase>», con la columna de antes y el motivo de decidir-fase.
	PhaseChange(d PhaseChangeData) string
	// TurnReport es el informe de vuelta de la fase phase con los campos de r y los commits ya
	// subidos.
	TurnReport(phase string, r agent.Report, commits []Commit) string
	// MergeReport es el informe de vuelta de Fusionando, con «conflicto resuelto» o «conflicto sin
	// resolver» en «Ha surgido».
	MergeReport(d MergeReportData) string
	// Verification es «### Verificación» de la red de seguridad, sobre la rama del issue o sobre la de
	// desarrollo con el squash, con las últimas 40 líneas de la salida si falla.
	Verification(d VerificationData) string
	// DoubtsRound es la ronda dudas: cómo responder y cada duda con sus casillas, la recomendada
	// primero y la última «Otra».
	DoubtsRound(d DoubtsData) string
	// TopeRound es la ronda del tope de vueltas (de tipo dudas), con la duda fija D-tope.
	TopeRound(d TopeData) string
	// CloseRound es la ronda cerrar: comparación, commits, diff --stat (200 líneas como mucho) y las
	// casillas «Acepto cerrar» y «Que la fábrica siga».
	CloseRound(d CloseData) string
	// ConflictRound es la ronda conflictos: qué chocaba (notas.md o la lista de ficheros), cómo
	// resolverlo a mano y las casillas «Ya está resuelto» y «Cerrarlo sin fusionar».
	ConflictRound(d ConflictData) string
	// FailuresRound es la ronda fallos: los fallos seguidos (o la fusión que no cuadra), las últimas
	// 20 líneas de la salida de la última sesión y las casillas «Reintentar» y «Cerrarlo sin
	// fusionar».
	FailuresRound(d FailuresData) string
	// NotCollected es «Respuesta no recogida» para person, con el motivo reason que escribe factory.
	NotCollected(person, reason string) string
	// MissingAnswer es «Falta algo en tu respuesta» de una ronda fallos o conflictos con ninguna
	// casilla marcada o con las dos.
	MissingAnswer(d MissingData) string
	// Retry es el comentario de «Reintentar» aplicado.
	Retry(d RetryData) string
	// AnswerApplied es el comentario de respuestas-dudas o respuestas-cerrar: text y detrás los
	// commits subidos. La primera línea es la de text, haya commits o no.
	AnswerApplied(text string, commits []Commit) string
	// ConflictCollected es «Conflicto recogido».
	ConflictCollected(d ConflictCollectedData) string
	// ConflictMissing es «Falta algo en tu conflicto», con lo que falta.
	ConflictMissing(d ConflictMissingData) string
	// Closed es «### Cerrado», con la línea de la rama (borrada o conservada) y el bloque de
	// telemetría.
	Closed(d ClosedData) string
	// ClosedUnmerged es «### Cerrado sin fusionar», con el bloque de telemetría.
	ClosedUnmerged(d ClosedData) string
}
