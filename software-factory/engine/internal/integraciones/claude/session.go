package claude

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
)

// ErrNoResult es que la salida de claude no trae ningún objeto "type":"result".
var ErrNoResult = errors.New("sin resultado")

// Session es lo que devuelve claude -p --output-format json: su último objeto "type":"result".
// Lo que la salida no trae queda nil.
type Session struct {
	Subtype           string
	IsError           bool
	Result            string
	Structured        json.RawMessage // structured_output: el JSON ya validado con --json-schema
	Usage             Usage
	Models            map[string]ModelUsage
	CostUSD           *float64
	Turns             *int
	DurationMs        *int64
	DurationAPIMs     *int64
	ID                string
	PermissionDenials *int // nil si la salida no trae permission_denials
	Subagents         *int

	apiError string // api_error: el motivo tipado del error de API que acabó la sesión
}

// Usage son los tokens de la sesión.
type Usage struct {
	Input      int64
	Output     int64
	CacheRead  int64
	CacheWrite int64
	Thinking   *int64 // nil si la salida no los trae
}

// ModelUsage es lo que ha gastado un modelo en la sesión, subagentes incluidos. Las etiquetas son
// las de modelUsage en la salida de claude.
type ModelUsage struct {
	CostUSD    float64 `json:"costUSD"`
	Input      int64   `json:"inputTokens"`
	Output     int64   `json:"outputTokens"`
	CacheRead  int64   `json:"cacheReadInputTokens"`
	CacheWrite int64   `json:"cacheCreationInputTokens"`
}

// resultObject es el objeto "type":"result" tal como lo escribe claude.
type resultObject struct {
	Type              string                `json:"type"`
	Subtype           string                `json:"subtype"`
	IsError           bool                  `json:"is_error"`
	Result            string                `json:"result"`
	Structured        json.RawMessage       `json:"structured_output"`
	Usage             usageObject           `json:"usage"`
	ModelUsage        map[string]ModelUsage `json:"modelUsage"`
	TotalCostUSD      *float64              `json:"total_cost_usd"`
	NumTurns          *int                  `json:"num_turns"`
	DurationMs        *int64                `json:"duration_ms"`
	DurationAPIMs     *int64                `json:"duration_api_ms"`
	SessionID         string                `json:"session_id"`
	PermissionDenials []json.RawMessage     `json:"permission_denials"`
	SubagentStats     *struct {
		Spawned *int `json:"spawned"`
	} `json:"subagent_stats"`
	APIError string `json:"api_error"`
}

type usageObject struct {
	InputTokens              int64 `json:"input_tokens"`
	OutputTokens             int64 `json:"output_tokens"`
	CacheReadInputTokens     int64 `json:"cache_read_input_tokens"`
	CacheCreationInputTokens int64 `json:"cache_creation_input_tokens"`
	OutputTokensDetails      *struct {
		ThinkingTokens *int64 `json:"thinking_tokens"`
	} `json:"output_tokens_details"`
}

// ParseOutput lee el stdout de claude -p --output-format json: un objeto suelto o, con --verbose,
// un array de eventos, del que coge el último "type":"result". Si no hay ninguno, o el stdout no es
// JSON, el error es ErrNoResult.
func ParseOutput(stdout []byte) (Session, error) {
	obj, err := lastResult(bytes.TrimSpace(stdout))
	if err != nil {
		return Session{}, err
	}
	return obj.session(), nil
}

func lastResult(stdout []byte) (resultObject, error) {
	if bytes.HasPrefix(stdout, []byte("[")) {
		var events []json.RawMessage
		if err := json.Unmarshal(stdout, &events); err != nil {
			return resultObject{}, fmt.Errorf("%w: %w", ErrNoResult, err)
		}
		for i := len(events) - 1; i >= 0; i-- {
			if obj, err := decodeResult(events[i]); err == nil {
				return obj, nil
			}
		}
		return resultObject{}, ErrNoResult
	}
	return decodeResult(stdout)
}

// decodeResult lee un objeto "type":"result". Un campo con un tipo que no se espera (otra versión de
// claude) no tira el resto, structured_output incluido: queda a cero (un puntero, apuntando a cero).
func decodeResult(raw []byte) (resultObject, error) {
	var obj resultObject
	var typeErr *json.UnmarshalTypeError
	if err := json.Unmarshal(raw, &obj); err != nil && !errors.As(err, &typeErr) {
		return obj, fmt.Errorf("%w: %w", ErrNoResult, err)
	}
	if obj.Type != "result" {
		return obj, ErrNoResult
	}
	return obj, nil
}

func (o resultObject) session() Session {
	s := Session{
		Subtype:       o.Subtype,
		IsError:       o.IsError,
		Result:        o.Result,
		Structured:    o.Structured,
		CostUSD:       o.TotalCostUSD,
		Turns:         o.NumTurns,
		DurationMs:    o.DurationMs,
		DurationAPIMs: o.DurationAPIMs,
		ID:            o.SessionID,
		Usage: Usage{
			Input:      o.Usage.InputTokens,
			Output:     o.Usage.OutputTokens,
			CacheRead:  o.Usage.CacheReadInputTokens,
			CacheWrite: o.Usage.CacheCreationInputTokens,
		},
		Models:   o.ModelUsage,
		apiError: o.APIError,
	}
	if d := o.Usage.OutputTokensDetails; d != nil {
		s.Usage.Thinking = d.ThinkingTokens
	}
	if o.PermissionDenials != nil {
		n := len(o.PermissionDenials)
		s.PermissionDenials = &n
	}
	if o.SubagentStats != nil {
		s.Subagents = o.SubagentStats.Spawned
	}
	return s
}

// QuotaExhausted dice si la sesión acabó porque se agotó la cuota de Claude de la cuenta (un límite
// del plan o el tope de gasto). Es la única función que sabe cómo sale eso en la salida de claude.
// api_error es un campo interno de claude que puede faltar: solo entonces se mira el texto. Si
// viene, manda él, para que un error que no es cuota no pase por cuota por su texto.
// model_requires_usage_credits (el modelo pide créditos de uso) es fallo, por decisión de la
// persona: puede ser permanente y la fábrica esperaría para siempre.
func (s Session) QuotaExhausted() bool {
	if !s.IsError {
		return false
	}
	if s.apiError != "" {
		return s.apiError == "usage_limit_reached"
	}
	return strings.HasPrefix(s.Result, "You've hit your")
}
