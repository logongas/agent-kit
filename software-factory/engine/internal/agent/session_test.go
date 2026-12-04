package agent

import (
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"testing"

	"github.com/google/go-cmp/cmp"
)

// decidePhaseOutput es el structured_output (y el result) de las salidas con éxito de testdata.
const decidePhaseOutput = `{"version":1,"fase":"Implementando","motivo":"prueba","dudas":[]}`

// outputFiles son las salidas reales de claude -p --output-format json de testdata (la de cuota,
// construida a mano), con la Session que tienen que dar y si son cuota agotada.
var outputFiles = []struct {
	file  string
	want  Session
	quota bool
}{
	{
		file: "salida-exito.json",
		want: Session{
			Subtype:    "success",
			Result:     decidePhaseOutput,
			Structured: []byte(decidePhaseOutput),
			Usage:      Usage{Input: 6, Output: 381, CacheRead: 60384, CacheWrite: 32569, Thinking: new(int64(0))},
			Models: map[string]ModelUsage{
				"claude-sonnet-5-5": {CostUSD: 0.1972254, Input: 8, Output: 385, CacheRead: 60384, CacheWrite: 55387},
			},
			CostUSD:           new(0.1972254),
			Turns:             new(4),
			DurationMs:        new(int64(6270)),
			DurationAPIMs:     new(int64(6002)),
			ID:                "2f33c7d0-b0f8-4aa9-9769-c2d1d52f3451",
			PermissionDenials: new(1),
			Subagents:         new(1),
		},
	},
	{
		// Con --verbose: array de eventos con el result al final.
		file: "salida-array.json",
		want: Session{
			Subtype:    "success",
			Result:     decidePhaseOutput,
			Structured: []byte(decidePhaseOutput),
			Usage:      Usage{Input: 2, Output: 125, CacheRead: 23209, CacheWrite: 4759, Thinking: new(int64(0))},
			Models: map[string]ModelUsage{
				"claude-sonnet-5-5": {CostUSD: 0.022610900000000003, Input: 2, Output: 125, CacheRead: 23209, CacheWrite: 4759},
			},
			CostUSD:           new(0.022610900000000003),
			Turns:             new(2),
			DurationMs:        new(int64(1456)),
			DurationAPIMs:     new(int64(1244)),
			ID:                "5729c967-7f1f-4bb3-8bba-2193c00d6c11",
			PermissionDenials: new(0),
			Subagents:         new(0),
		},
	},
	{
		// Sin --json-schema: no hay structured_output.
		file: "salida-sin-structured.json",
		want: Session{
			Subtype: "success",
			Result:  "¡Hola! ¿En qué te puedo ayudar hoy?",
			Usage:   Usage{Input: 2, Output: 26, CacheRead: 11721, CacheWrite: 15607, Thinking: new(int64(0))},
			Models: map[string]ModelUsage{
				"claude-sonnet-5-5": {CostUSD: 0.0638641, Input: 2, Output: 26, CacheRead: 11721, CacheWrite: 15607},
			},
			CostUSD:           new(0.0638641),
			Turns:             new(1),
			DurationMs:        new(int64(1140)),
			DurationAPIMs:     new(int64(963)),
			ID:                "878baf71-6565-4c44-9457-142bab015827",
			PermissionDenials: new(0),
			Subagents:         new(0),
		},
	},
	{
		file: "salida-max-turns.json",
		want: Session{
			Subtype: "error_max_turns",
			IsError: true,
			Usage:   Usage{Input: 2, Output: 901, CacheRead: 14387, CacheWrite: 13638, Thinking: new(int64(37))},
			Models: map[string]ModelUsage{
				"claude-sonnet-5-5": {CostUSD: 0.0650047, Input: 2, Output: 901, CacheRead: 14387, CacheWrite: 13638},
			},
			CostUSD:           new(0.0650047),
			Turns:             new(2),
			DurationMs:        new(int64(5370)),
			DurationAPIMs:     new(int64(5104)),
			ID:                "27d7c11b-abe6-4bbc-b731-449b50960bad",
			PermissionDenials: new(0),
			Subagents:         new(0),
		},
	},
	{
		// Error 400 de la API: is_error, sin api_error y con otro texto; no es cuota.
		file: "salida-error-api.json",
		want: Session{
			Subtype:           "success",
			IsError:           true,
			Result:            "API Error: 400 tools.8.custom.input_schema: input_schema does not support oneOf, allOf, or anyOf at the top level",
			Usage:             Usage{Thinking: new(int64(0))},
			Models:            map[string]ModelUsage{},
			CostUSD:           new(0.0),
			Turns:             new(1),
			DurationMs:        new(int64(460)),
			DurationAPIMs:     new(int64(0)),
			ID:                "494f5b90-d82a-4a05-9a29-e06a7280e98e",
			PermissionDenials: new(0),
			Subagents:         new(0),
		},
	},
	{
		file: "salida-cuota-sintetica.json",
		want: Session{
			Subtype:           "success",
			IsError:           true,
			Result:            "You've hit your session limit · resets 3pm (Europe/Madrid)",
			Usage:             Usage{Thinking: new(int64(0))},
			Models:            map[string]ModelUsage{},
			CostUSD:           new(0.0),
			Turns:             new(1),
			DurationMs:        new(int64(460)),
			DurationAPIMs:     new(int64(0)),
			ID:                "00000000-0000-4000-8000-000000000000",
			PermissionDenials: new(0),
			Subagents:         new(0),
			apiError:          "usage_limit_reached",
		},
		quota: true,
	},
}

func parseFile(t *testing.T, name string) Session {
	t.Helper()
	raw, err := os.ReadFile(filepath.Clean(filepath.Join("testdata", name)))
	if err != nil {
		t.Fatal(err)
	}
	return parse(t, string(raw))
}

func parse(t *testing.T, stdout string) Session {
	t.Helper()
	s, err := ParseOutput([]byte(stdout))
	if err != nil {
		t.Fatal(err)
	}
	return s
}

func TestParseOutputFiles(t *testing.T) {
	for _, c := range outputFiles {
		t.Run(c.file, func(t *testing.T) {
			s := parseFile(t, c.file)
			if diff := cmp.Diff(c.want, s, cmp.AllowUnexported(Session{})); diff != "" {
				t.Errorf("Session (-quiero +tengo):\n%s", diff)
			}
			if got := s.QuotaExhausted(); got != c.quota {
				t.Errorf("QuotaExhausted() = %v, quiero %v", got, c.quota)
			}
		})
	}
}

func TestParseOutputStructuredDecodes(t *testing.T) {
	s := parseFile(t, "salida-exito.json")
	got, err := Decode[PhaseDecision](DecidePhase, brainPhases, s.Structured)
	if err != nil {
		t.Fatal(err)
	}
	want := PhaseDecision{Version: 1, Phase: "Implementando", Reason: "prueba", Doubts: []Doubt{}}
	if diff := cmp.Diff(want, got); diff != "" {
		t.Errorf("PhaseDecision (-quiero +tengo):\n%s", diff)
	}
}

func TestParseOutputLastResultInArray(t *testing.T) {
	// El último result no es el último evento: detrás va otro que no es result.
	s := parse(t, `[
		{"type":"result","subtype":"success","session_id":"primera"},
		{"type":"result","subtype":"error_max_turns","session_id":"segunda"},
		{"type":"rate_limit_event"}
	]`)
	if s.ID != "segunda" || s.Subtype != "error_max_turns" {
		t.Errorf("coge session_id %q, subtype %q; quiero el segundo result (segunda, error_max_turns)", s.ID, s.Subtype)
	}
}

func TestParseOutputMissingFields(t *testing.T) {
	cases := []struct {
		name   string
		stdout string
		want   Session
	}{
		{"result mínimo", `{"type":"result","subtype":"success"}`, Session{Subtype: "success"}},
		{
			"permission_denials vacío es 0",
			`{"type":"result","subtype":"success","permission_denials":[]}`,
			Session{Subtype: "success", PermissionDenials: new(0)},
		},
		{
			"un campo con otro tipo no tira el resto",
			`{"type":"result","subtype":"success","num_turns":"4","session_id":"s","structured_output":{"version":1}}`,
			Session{Subtype: "success", ID: "s", Structured: json.RawMessage(`{"version":1}`), Turns: new(0)},
		},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			if diff := cmp.Diff(c.want, parse(t, c.stdout), cmp.AllowUnexported(Session{})); diff != "" {
				t.Errorf("Session (-quiero +tengo):\n%s", diff)
			}
		})
	}
}

func TestParseOutputNoResult(t *testing.T) {
	cases := []struct {
		name   string
		stdout string
	}{
		{"stdout vacío", ""},
		{"stdout solo con espacios", " \n"},
		{"array sin result", `[{"type":"system","subtype":"init"},{"type":"assistant"}]`},
		{"objeto de otro tipo", `{"type":"system","subtype":"init"}`},
		{"texto que no es JSON", "Error: claude no ha arrancado\n"},
		{"array cortado", `[{"type":"result","subtype":"success"}`},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			_, err := ParseOutput([]byte(c.stdout))
			if !errors.Is(err, ErrNoResult) {
				t.Errorf("error = %v, quiero ErrNoResult", err)
			}
		})
	}
}

// Los casos de cuota de las salidas de testdata están en TestParseOutputFiles.
func TestQuotaExhausted(t *testing.T) {
	cases := []struct {
		name   string
		stdout string
		want   bool
	}{
		{
			"api_error de cuota con otro texto",
			`{"type":"result","is_error":true,"api_error":"usage_limit_reached","result":"Usage limit reached"}`,
			true,
		},
		{
			"sin api_error y con el texto de cuota",
			`{"type":"result","is_error":true,"result":"You've hit your weekly limit · resets Mon 9am"}`,
			true,
		},
		{
			"api_error desconocido aunque el texto sea el de cuota",
			`{"type":"result","is_error":true,"api_error":"overloaded","result":"You've hit your session limit"}`,
			false,
		},
		{
			"el modelo pide créditos de uso: es fallo, no cuota",
			`{"type":"result","is_error":true,"api_error":"model_requires_usage_credits","result":"Fable 5 requires usage credits."}`,
			false,
		},
		{
			"429 sin api_error y con otro texto",
			`{"type":"result","is_error":true,"api_error_status":429,"result":"API Error: 429 rate_limit_error"}`,
			false,
		},
		{
			"sin is_error",
			`{"type":"result","is_error":false,"api_error":"usage_limit_reached","result":"You've hit your session limit"}`,
			false,
		},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			if got := parse(t, c.stdout).QuotaExhausted(); got != c.want {
				t.Errorf("QuotaExhausted() = %v, quiero %v", got, c.want)
			}
		})
	}
}
