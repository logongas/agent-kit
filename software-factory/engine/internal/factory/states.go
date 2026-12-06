package factory

import "github.com/logongas/agent-kit/software-factory/engine/internal/managers/issues"

// Los estados del issue que no son fases, los del tablero que da el manager issues. Las fases son las
// del Brain.
const (
	colBacklog  = issues.Backlog
	colPending  = issues.Pending
	colHuman    = issues.Human
	colAnswered = issues.Answered
	colDone     = issues.Done
)
