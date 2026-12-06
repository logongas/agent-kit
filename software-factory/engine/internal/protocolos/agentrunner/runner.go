package agentrunner

import (
	"encoding/json"
	"errors"
)

// Runner es el programa con el que se ejecuta a un agente.
type Runner interface {
	// Command es la orden que lanza el skill con el fichero input, con el modelo model, y pide que la
	// salida cumpla el esquema schema (JSON Schema).
	Command(skill, input, model string, schema []byte) []string
	// Parse lee el stdout de esa orden. Si no trae ninguna sesión, o no es lo que se espera, el error es
	// ErrNoResult.
	Parse(stdout []byte) (Session, error)
}

// ErrNoResult es que la salida del agente no trae ninguna sesión.
var ErrNoResult = errors.New("sin resultado")

// Status es cómo ha acabado una sesión, ya traducido por el Runner: quien la usa no tiene que saber
// cómo lo cuenta cada programa.
type Status int

const (
	// StatusNone es que no hay sesión: el programa no ha dejado salida (es el valor de Session{}).
	StatusNone Status = iota
	// StatusOK es que el agente ha acabado su trabajo.
	StatusOK
	// StatusQuota es que la sesión ha acabado porque se ha agotado la cuota de la cuenta (un límite del
	// plan o el tope de gasto): no es un fallo del agente, y se espera a que se renueve.
	StatusQuota
	// StatusError es que la sesión ha acabado sin hacer su trabajo (se quedó sin turnos, falló...). El
	// motivo, para quien lo quiera contar, es Session.Subtype.
	StatusError
)

// Session es lo que devuelve una ejecución del agente. Lo que la salida no trae queda nil.
type Session struct {
	Status        Status
	IsError       bool
	Result        string
	Structured    json.RawMessage // la salida del agente ya validada contra el esquema que se le pidió
	Usage         Usage
	Models        map[string]ModelUsage
	CostUSD       *float64
	Turns         *int
	DurationMs    *int64
	DurationAPIMs *int64
	ID            string

	// Lo que solo da el programa: vacío o nil si no lo da.

	// Subtype es el motivo con el que el programa dice que acabó la sesión («success», «error_max_turns»).
	Subtype           string
	PermissionDenials *int // nil si la salida no cuenta los permisos denegados
	Subagents         *int
}

// Usage son los tokens de la sesión.
type Usage struct {
	Input      int64
	Output     int64
	CacheRead  int64
	CacheWrite int64
	Thinking   *int64 // nil si la salida no los trae
}

// ModelUsage es lo que ha gastado un modelo en la sesión, subagentes incluidos.
type ModelUsage struct {
	CostUSD    float64
	Input      int64
	Output     int64
	CacheRead  int64
	CacheWrite int64
}
