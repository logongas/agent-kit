package telemetry

import (
	"encoding/json"
	"testing"
	"time"

	"github.com/google/go-cmp/cmp"
)

// Sin result.json solo se sabe lo que mide quien lanza: lo demás va a null.
func TestSessionLineWithoutResult(t *testing.T) {
	start := time.Date(2026, 12, 6, 10, 0, 0, 0, time.UTC)
	got := SessionLine(7, 2, "decidir-fase", "Planeando", start, Run{DurationMs: 3000})
	want := Line{
		Date: start, StartMs: start.UnixMilli(), Issue: 7, Turn: 2, Phase: "Planeando", Session: "decidir-fase",
		Where: WhereSandbox, DurationMs: 3000,
	}
	if diff := cmp.Diff(want, got); diff != "" {
		t.Errorf("SessionLine sin result.json (-quiere +da):\n%s", diff)
	}
}

func TestSessionLineWithResult(t *testing.T) {
	start := time.Date(2026, 12, 6, 10, 0, 0, 0, time.UTC)
	rc, cost, turns, agentMs, apiMs, subagents, denied, reasoning := 1, 0.5, 4, int64(2000), int64(1500), 1, 2, int64(9)
	tokens := &Tokens{Input: 10, Output: 20, CacheRead: 30, CacheWrite: 40, Reasoning: &reasoning}
	models := map[string]ModelCost{"claude-x": {Tokens: *tokens, CostUSD: &cost}}
	got := SessionLine(7, 2, "decidir-fase", "Planeando", start, Run{
		ExitCode: &rc, DurationMs: 9000, AgentDurationMs: &agentMs, DurationAPIMs: &apiMs, Turns: &turns, CostUSD: &cost,
		Tokens: tokens, Models: models, Subagents: &subagents, PermissionDenials: &denied, SessionID: "abc",
	})
	want := Line{
		Date: start, StartMs: start.UnixMilli(), Issue: 7, Turn: 2, Phase: "Planeando", Session: "decidir-fase",
		Where: WhereSandbox, SessionID: new("abc"), RC: &rc, DurationMs: 9000, ClaudeMs: &agentMs, APIMs: &apiMs,
		Turns: &turns, Tokens: tokens, Models: models, CostUSD: &cost, Subagents: &subagents, Denied: &denied,
	}
	if diff := cmp.Diff(want, got); diff != "" {
		t.Errorf("SessionLine (-quiere +da):\n%s", diff)
	}
}

// Cada modelo lleva sus tokens anidados, como en el result.json, y lo que no se sabe va a null.
func TestModelsJSON(t *testing.T) {
	data, err := json.Marshal(map[string]ModelCost{"claude-x": {Tokens: Tokens{Input: 1, Output: 2, CacheRead: 3, CacheWrite: 4}}})
	if err != nil {
		t.Fatal(err)
	}
	want := `{"claude-x":{"tokens":{"entrada":1,"salida":2,"cache_leida":3,"cache_escrita":4,"razonamiento":null},"coste_usd":null}}`
	if diff := cmp.Diff(want, string(data)); diff != "" {
		t.Errorf("modelos (-quiere +da):\n%s", diff)
	}
}

func TestSafetyNetLine(t *testing.T) {
	start := time.Date(2026, 12, 6, 10, 0, 0, 0, time.UTC)
	for _, tc := range []struct {
		name       string
		exec       Exec
		ok         bool
		wantRC     *int
		wantResult string
	}{
		{"pasa", Exec{ExitCode: new(0), CommandExitCode: new(0), DurationMs: 5000}, true, new(0), ResultOK},
		{"no pasa", Exec{ExitCode: new(1), CommandExitCode: new(2), DurationMs: 5000}, false, new(2), ResultBad},
		{"sin código de la orden", Exec{ExitCode: new(3), DurationMs: 5000}, false, new(3), ResultBad},
		{"sin result.json", Exec{DurationMs: 5000}, false, nil, ResultBad},
	} {
		t.Run(tc.name, func(t *testing.T) {
			got := SafetyNetLine(7, 2, "Terminado", start, tc.exec, tc.ok)
			failed, inside := !tc.ok, false
			want := Line{
				Date: start, StartMs: start.UnixMilli(), Issue: 7, Turn: 2, Phase: "Terminado",
				Session: SessionSafetyNet, Where: WhereVerify, RC: tc.wantRC, Result: tc.wantResult,
				Error: &failed, DurationMs: 5000, InsideSession: &inside,
			}
			if diff := cmp.Diff(want, got); diff != "" {
				t.Errorf("SafetyNetLine (-quiere +da):\n%s", diff)
			}
		})
	}
}
