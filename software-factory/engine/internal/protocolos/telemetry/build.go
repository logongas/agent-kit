package telemetry

import "time"

// Run es lo que se anota de una sesión de agente: los campos del result.json de su ejecución con
// agent-sandbox. Lo que no se sabe es nil o vacío.
type Run struct {
	ExitCode          *int  // exit_code, el de agent-sandbox; nil si no hay result.json
	DurationMs        int64 // duration_ms: toda la ejecución, con la VM
	AgentDurationMs   *int64
	DurationAPIMs     *int64
	Turns             *int
	CostUSD           *float64
	Tokens            *Tokens
	Models            map[string]ModelCost // models
	Subagents         *int                 // agent_subagents
	PermissionDenials *int
	SessionID         string
}

// Exec es lo que se anota de una red de seguridad: los campos del result.json de su exec.
type Exec struct {
	ExitCode        *int // exit_code, el de agent-sandbox; nil si no hay result.json
	CommandExitCode *int // command_exit_code, el de la orden; nil si no se sabe
	DurationMs      int64
}

// SessionLine es la línea de telemetría de la sesión name (el tipo de agente o el skill de la fase)
// del issue de la vuelta turn, con la fase phase, que empezó en start y de la que se sabe r (ver
// formato-telemetria.md de la wiki). Lo que r no trae va a null. Los tokens son los de la sesión;
// los de cada modelo cuentan además los subagentes y van aparte, en modelos. El resultado y error
// los pone quien la llama.
func SessionLine(issue, turn int, name, phase string, start time.Time, r Run) Line {
	l := Line{
		Date:       start,
		StartMs:    start.UnixMilli(),
		Issue:      issue,
		Turn:       turn,
		Phase:      phase,
		Session:    name,
		Where:      WhereSandbox,
		RC:         r.ExitCode,
		DurationMs: r.DurationMs,
		ClaudeMs:   r.AgentDurationMs,
		APIMs:      r.DurationAPIMs,
		Turns:      r.Turns,
		Tokens:     r.Tokens,
		Models:     r.Models,
		CostUSD:    r.CostUSD,
		Subagents:  r.Subagents,
		Denied:     r.PermissionDenials,
	}
	if r.SessionID != "" {
		l.SessionID = &r.SessionID
	}
	return l
}

// SafetyNetLine es la línea de telemetría de una red de seguridad del issue de la vuelta turn, con
// la fase phase, que empezó en start y de cuyo exec se sabe e, y ok dice si ha pasado. Su rc es el
// de la orden de verificar y, si no se sabe, el de agent-sandbox. Su fase es Terminado en la vuelta
// normal y Respondido en la de respuesta, donde va la del cierre: la elige quien la llama. Ninguna
// red corre dentro de una sesión.
func SafetyNetLine(issue, turn int, phase string, start time.Time, e Exec, ok bool) Line {
	result := ResultOK
	if !ok {
		result = ResultBad
	}
	rc := e.CommandExitCode
	if rc == nil {
		rc = e.ExitCode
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
		RC:            rc,
		Result:        result,
		Error:         &failed,
		DurationMs:    e.DurationMs,
		InsideSession: &inside,
	}
}
