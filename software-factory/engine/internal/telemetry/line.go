package telemetry

import "time"

// Los valores de las líneas de vuelta (sesion "vuelta"), con las que se cuentan el tope y los
// fallos. ResultOK es también el «bien» de la línea de una red de seguridad.
const (
	SessionTurn = "vuelta"

	KindNormal = "normal"
	KindAnswer = "respuesta"

	ResultStarted = "iniciada"
	ResultOK      = "bien"
	ResultFailed  = "fallo"
	ResultQuota   = "cuota"   // cuota de Claude agotada: no cuenta
	ResultCut     = "cortada" // parada limpia o --run-once que tendría que esperar: no cuenta

	// ReasonCut es el motivo de una vuelta que dejó su línea iniciada sin final (el Engine se
	// cayó a mitad).
	ReasonCut = "vuelta cortada"
)

// Los valores de las líneas de las sesiones de agente y de la red de seguridad.
const (
	SessionSafetyNet = "red de seguridad"

	WhereSandbox = "sandbox"   // una sesión de agente
	WhereVerify  = "verificar" // una red de seguridad

	ResultBad = "mal" // la red de seguridad no ha pasado
)

// Line es una línea de telemetria.jsonl: una sesión de agente, una red de seguridad o el
// principio o el final de una vuelta. Lo que no se sabe va a null.
type Line struct {
	Date      time.Time `json:"fecha"`
	StartMs   int64     `json:"inicio_ms"`
	Issue     int       `json:"issue"`
	Turn      int       `json:"vuelta"`
	Phase     string    `json:"fase"`
	Session   string    `json:"sesion"`          // tipo de agente, skill de fase, "red de seguridad" o "vuelta"
	TurnKind  string    `json:"tipo,omitempty"`  // solo en "vuelta"
	Where     string    `json:"donde,omitempty"` // sandbox | verificar; no va en "vuelta"
	SessionID *string   `json:"session_id"`
	RC        *int      `json:"rc"`
	// Sesión: timeout | sin JSON | <subtype> | sin esquema | success. Red: bien | mal. Vuelta:
	// iniciada | bien | fallo | cuota | cortada.
	Result        string               `json:"resultado"`
	Reason        string               `json:"motivo,omitempty"` // solo en "vuelta" con fallo
	Error         *bool                `json:"error"`
	DurationMs    int64                `json:"duracion_ms"`
	ClaudeMs      *int64               `json:"duracion_claude_ms"`
	APIMs         *int64               `json:"duracion_api_ms"`
	Turns         *int                 `json:"turnos"`
	Tokens        *Tokens              `json:"tokens"`
	Models        map[string]ModelCost `json:"modelos"`
	CostUSD       *float64             `json:"coste_usd"`
	Subagents     *int                 `json:"subagentes"`
	Denied        *int                 `json:"permisos_denegados"`
	InsideSession *bool                `json:"dentro_de_sesion,omitempty"` // solo en la red: siempre false
}

// Tokens son los tokens de una sesión, de todos sus modelos.
type Tokens struct {
	Input      int64  `json:"entrada"`
	Output     int64  `json:"salida"`
	CacheRead  int64  `json:"cache_leida"`
	CacheWrite int64  `json:"cache_escrita"`
	Thinking   *int64 `json:"razonamiento"` // nil si la salida de claude no lo trae
}

// ModelCost es lo que ha gastado un modelo en una sesión (claude-<modelo>), subagentes incluidos.
type ModelCost struct {
	CostUSD    float64 `json:"coste_usd"`
	Input      int64   `json:"entrada"`
	Output     int64   `json:"salida"`
	CacheRead  int64   `json:"cache_leida"`
	CacheWrite int64   `json:"cache_escrita"`
}

// Started es la línea iniciada de una vuelta de tipo kind (KindNormal o KindAnswer), que se
// escribe al elegir el issue. fecha e inicio_ms salen de now.
func Started(issue, turn int, kind string, now time.Time) Line {
	return Line{
		Date:     now,
		StartMs:  now.UnixMilli(),
		Issue:    issue,
		Turn:     turn,
		Session:  SessionTurn,
		TurnKind: kind,
		Result:   ResultStarted,
	}
}

// Ended es la línea final de una vuelta de tipo kind, con resultado result (ResultOK, ResultFailed
// con su reason, ResultQuota o ResultCut). fecha e inicio_ms salen de now.
func Ended(issue, turn int, kind, result, reason string, now time.Time) Line {
	l := Started(issue, turn, kind, now)
	l.Result, l.Reason = result, reason
	return l
}
