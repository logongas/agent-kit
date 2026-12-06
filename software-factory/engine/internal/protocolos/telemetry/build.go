package telemetry

import (
	"time"

	"github.com/logongas/agent-kit/software-factory/engine/internal/protocolos/agentrunner"
)

// SessionLine es la línea de telemetría de la sesión name (el tipo de agente o el skill de la fase)
// del issue de la vuelta turn, con la fase phase, que empezó en start, duró elapsed y acabó con el
// código rc y la sesión s del agente (ver formato-telemetria.md de la wiki). Lo que la salida no trae
// va a null, y sin salida, todo lo de la sesión. Los tokens son los de usage, como en la versión en
// bash: modelUsage cuenta además los subagentes y va aparte, por modelo. El resultado y error los
// pone quien la llama.
func SessionLine(issue, turn int, name, phase string, start time.Time, rc int, elapsed time.Duration, s agentrunner.Session) Line {
	l := Line{
		Date:       start,
		StartMs:    start.UnixMilli(),
		Issue:      issue,
		Turn:       turn,
		Phase:      phase,
		Session:    name,
		Where:      WhereSandbox,
		RC:         &rc,
		DurationMs: elapsed.Milliseconds(),
	}
	// Sin sesión: el programa no ha dejado salida.
	if s.Status == agentrunner.StatusNone {
		return l
	}
	if s.ID != "" {
		l.SessionID = &s.ID
	}
	l.ClaudeMs, l.APIMs, l.Turns, l.CostUSD = s.DurationMs, s.DurationAPIMs, s.Turns, s.CostUSD
	l.Subagents, l.Denied = s.Subagents, s.PermissionDenials
	u := s.Usage
	l.Tokens = &Tokens{Input: u.Input, Output: u.Output, CacheRead: u.CacheRead, CacheWrite: u.CacheWrite, Thinking: u.Thinking}
	if s.Models != nil {
		l.Models = make(map[string]ModelCost, len(s.Models))
		for model, m := range s.Models {
			l.Models[model] = ModelCost{CostUSD: m.CostUSD, Input: m.Input, Output: m.Output, CacheRead: m.CacheRead, CacheWrite: m.CacheWrite}
		}
	}
	return l
}

// SafetyNetLine es la línea de telemetría de una red de seguridad del issue de la vuelta turn, con
// la fase phase, que empezó en start, duró elapsed y acabó con el código rc, y ok dice si ha pasado.
// Como en la versión en bash, la duración es lo que ha esperado la vuelta: desde antes de preparar el
// sandbox hasta que acaba la orden. Su fase es Terminado en la vuelta normal y Respondido en la de
// respuesta, donde va la del cierre, también como en bash: la elige quien la llama. Ninguna red
// corre ya dentro de una sesión.
func SafetyNetLine(issue, turn int, phase string, start time.Time, elapsed time.Duration, rc int, ok bool) Line {
	result := ResultOK
	if !ok {
		result = ResultBad
	}
	failed, inside := !ok, false
	return Line{
		Date:          start,
		StartMs:       start.UnixMilli(),
		Issue:         issue,
		Turn:          turn,
		Phase:         phase,
		Session:       SessionSafetyNet,
		Where:         WhereVerify,
		RC:            &rc,
		Result:        result,
		Error:         &failed,
		DurationMs:    elapsed.Milliseconds(),
		InsideSession: &inside,
	}
}
