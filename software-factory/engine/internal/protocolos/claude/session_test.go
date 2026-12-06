package claude

import (
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"testing"

	"github.com/google/go-cmp/cmp"

	"github.com/logongas/agent-kit/software-factory/engine/internal/protocolos/agentrunner"
)

// decidePhaseOutput es el structured_output (y el result) de las salidas con éxito de testdata.
const decidePhaseOutput = `{"version":1,"fase":"Implementando","motivo":"prueba","dudas":[]}`

// outputFiles son las salidas reales de claude -p --output-format json de testdata (la de cuota,
// construida a mano), con la Session que tienen que dar y si son cuota agotada.
var outputFiles = []struct {
	file string
	want agentrunner.Session
}{
	{
		file: "salida-exito.json",
		want: agentrunner.Session{
			Status:     agentrunner.StatusOK,
			Subtype:    "success",
			Result:     decidePhaseOutput,
			Structured: []byte(decidePhaseOutput),
			Usage:      agentrunner.Usage{Input: 6, Output: 381, CacheRead: 60384, CacheWrite: 32569, Thinking: new(int64(0))},
			Models: map[string]agentrunner.ModelUsage{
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
		want: agentrunner.Session{
			Status:     agentrunner.StatusOK,
			Subtype:    "success",
			Result:     decidePhaseOutput,
			Structured: []byte(decidePhaseOutput),
			Usage:      agentrunner.Usage{Input: 2, Output: 125, CacheRead: 23209, CacheWrite: 4759, Thinking: new(int64(0))},
			Models: map[string]agentrunner.ModelUsage{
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
		want: agentrunner.Session{
			Status:  agentrunner.StatusOK,
			Subtype: "success",
			Result:  "¡Hola! ¿En qué te puedo ayudar hoy?",
			Usage:   agentrunner.Usage{Input: 2, Output: 26, CacheRead: 11721, CacheWrite: 15607, Thinking: new(int64(0))},
			Models: map[string]agentrunner.ModelUsage{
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
		want: agentrunner.Session{
			Status:  agentrunner.StatusError,
			Subtype: "error_max_turns",
			IsError: true,
			Usage:   agentrunner.Usage{Input: 2, Output: 901, CacheRead: 14387, CacheWrite: 13638, Thinking: new(int64(37))},
			Models: map[string]agentrunner.ModelUsage{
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
		want: agentrunner.Session{
			Status:            agentrunner.StatusOK,
			Subtype:           "success",
			IsError:           true,
			Result:            "API Error: 400 tools.8.custom.input_schema: input_schema does not support oneOf, allOf, or anyOf at the top level",
			Usage:             agentrunner.Usage{Thinking: new(int64(0))},
			Models:            map[string]agentrunner.ModelUsage{},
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
		want: agentrunner.Session{
			Status:            agentrunner.StatusQuota,
			Subtype:           "success",
			IsError:           true,
			Result:            "You've hit your session limit · resets 3pm (Europe/Madrid)",
			Usage:             agentrunner.Usage{Thinking: new(int64(0))},
			Models:            map[string]agentrunner.ModelUsage{},
			CostUSD:           new(0.0),
			Turns:             new(1),
			DurationMs:        new(int64(460)),
			DurationAPIMs:     new(int64(0)),
			ID:                "00000000-0000-4000-8000-000000000000",
			PermissionDenials: new(0),
			Subagents:         new(0),
		},
	},
}

func parseFile(t *testing.T, name string) agentrunner.Session {
	t.Helper()
	raw, err := os.ReadFile(filepath.Clean(filepath.Join("testdata", name)))
	if err != nil {
		t.Fatal(err)
	}
	return parse(t, string(raw))
}

func parse(t *testing.T, stdout string) agentrunner.Session {
	t.Helper()
	s, err := Runner{}.Parse([]byte(stdout))
	if err != nil {
		t.Fatal(err)
	}
	return s
}

func TestParseFiles(t *testing.T) {
	for _, c := range outputFiles {
		t.Run(c.file, func(t *testing.T) {
			s := parseFile(t, c.file)
			if diff := cmp.Diff(c.want, s); diff != "" {
				t.Errorf("Session (-quiero +tengo):\n%s", diff)
			}
		})
	}
}

func TestParseLastResultInArray(t *testing.T) {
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

func TestParseMissingFields(t *testing.T) {
	cases := []struct {
		name   string
		stdout string
		want   agentrunner.Session
	}{
		{"result mínimo", `{"type":"result","subtype":"success"}`, agentrunner.Session{Status: agentrunner.StatusOK, Subtype: "success"}},
		{
			"permission_denials vacío es 0",
			`{"type":"result","subtype":"success","permission_denials":[]}`,
			agentrunner.Session{Status: agentrunner.StatusOK, Subtype: "success", PermissionDenials: new(0)},
		},
		{
			"un campo con otro tipo no tira el resto",
			`{"type":"result","subtype":"success","num_turns":"4","session_id":"s","structured_output":{"version":1}}`,
			agentrunner.Session{Status: agentrunner.StatusOK, Subtype: "success", ID: "s", Structured: json.RawMessage(`{"version":1}`), Turns: new(0)},
		},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			if diff := cmp.Diff(c.want, parse(t, c.stdout)); diff != "" {
				t.Errorf("Session (-quiero +tengo):\n%s", diff)
			}
		})
	}
}

func TestParseNoResult(t *testing.T) {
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
			_, err := Runner{}.Parse([]byte(c.stdout))
			if !errors.Is(err, agentrunner.ErrNoResult) {
				t.Errorf("error = %v, quiero agentrunner.ErrNoResult", err)
			}
		})
	}
}

// Los casos de cuota de las salidas de testdata están en TestParseFiles.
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
			if got := parse(t, c.stdout).Status == agentrunner.StatusQuota; got != c.want {
				t.Errorf("Status = StatusQuota: %v, quiero %v", got, c.want)
			}
		})
	}
}

func TestStatus(t *testing.T) {
	cases := []struct {
		name   string
		stdout string
		want   agentrunner.Status
	}{
		{"success", `{"type":"result","subtype":"success"}`, agentrunner.StatusOK},
		{"success con un error de la API que no es cuota", `{"type":"result","subtype":"success","is_error":true,"result":"API Error: 400"}`, agentrunner.StatusOK},
		{"cualquier otro subtype es error", `{"type":"result","subtype":"error_max_turns","is_error":true}`, agentrunner.StatusError},
		{"sin subtype no hay sesión", `{"type":"result"}`, agentrunner.StatusNone},
		{"la cuota manda sobre el subtype", `{"type":"result","subtype":"error_during_execution","is_error":true,"api_error":"usage_limit_reached"}`, agentrunner.StatusQuota},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			if got := parse(t, c.stdout).Status; got != c.want {
				t.Errorf("Status = %v, quiero %v", got, c.want)
			}
		})
	}
}
