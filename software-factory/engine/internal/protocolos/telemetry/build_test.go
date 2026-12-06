package telemetry

import (
	"testing"
	"time"

	"github.com/google/go-cmp/cmp"

	"github.com/logongas/agent-kit/software-factory/engine/internal/protocolos/agentrunner"
)

func TestSessionLineWithoutOutput(t *testing.T) {
	start := time.Date(2026, 12, 6, 10, 0, 0, 0, time.UTC)
	got := SessionLine(7, 2, "decidir-fase", "Planeando", start, 124, 3*time.Second, agentrunner.Session{})
	rc := 124
	want := Line{
		Date: start, StartMs: start.UnixMilli(), Issue: 7, Turn: 2, Phase: "Planeando", Session: "decidir-fase",
		Where: WhereSandbox, RC: &rc, DurationMs: 3000,
	}
	if diff := cmp.Diff(want, got); diff != "" {
		t.Errorf("SessionLine sin salida (-quiere +da):\n%s", diff)
	}
}

func TestSessionLineWithOutput(t *testing.T) {
	start := time.Date(2026, 12, 6, 10, 0, 0, 0, time.UTC)
	cost, turns, claudeMs, apiMs, subagents, denied, thinking := 0.5, 4, int64(2000), int64(1500), 1, 2, int64(9)
	s := agentrunner.Session{
		Status: agentrunner.StatusOK, Subtype: "success", ID: "abc", CostUSD: &cost, Turns: &turns, DurationMs: &claudeMs, DurationAPIMs: &apiMs,
		Subagents: &subagents, PermissionDenials: &denied,
		Usage:  agentrunner.Usage{Input: 10, Output: 20, CacheRead: 30, CacheWrite: 40, Thinking: &thinking},
		Models: map[string]agentrunner.ModelUsage{"claude-x": {CostUSD: 0.5, Input: 10, Output: 20, CacheRead: 30, CacheWrite: 40}},
	}
	got := SessionLine(7, 2, "decidir-fase", "Planeando", start, 0, time.Second, s)
	if got.SessionID == nil || *got.SessionID != "abc" || got.CostUSD != &cost || got.Turns != &turns {
		t.Errorf("SessionLine no copia la sesión: %+v", got)
	}
	wantTokens := &Tokens{Input: 10, Output: 20, CacheRead: 30, CacheWrite: 40, Thinking: &thinking}
	if diff := cmp.Diff(wantTokens, got.Tokens); diff != "" {
		t.Errorf("tokens (-quiere +da):\n%s", diff)
	}
	wantModels := map[string]ModelCost{"claude-x": {CostUSD: 0.5, Input: 10, Output: 20, CacheRead: 30, CacheWrite: 40}}
	if diff := cmp.Diff(wantModels, got.Models); diff != "" {
		t.Errorf("modelos (-quiere +da):\n%s", diff)
	}
}

func TestSafetyNetLine(t *testing.T) {
	start := time.Date(2026, 12, 6, 10, 0, 0, 0, time.UTC)
	for _, tc := range []struct {
		name       string
		ok         bool
		wantResult string
	}{
		{"pasa", true, ResultOK},
		{"no pasa", false, ResultBad},
	} {
		t.Run(tc.name, func(t *testing.T) {
			got := SafetyNetLine(7, 2, "Terminado", start, 5*time.Second, 1, tc.ok)
			rc, failed, inside := 1, !tc.ok, false
			want := Line{
				Date: start, StartMs: start.UnixMilli(), Issue: 7, Turn: 2, Phase: "Terminado",
				Session: SessionSafetyNet, Where: WhereVerify, RC: &rc, Result: tc.wantResult,
				Error: &failed, DurationMs: 5000, InsideSession: &inside,
			}
			if diff := cmp.Diff(want, got); diff != "" {
				t.Errorf("SafetyNetLine (-quiere +da):\n%s", diff)
			}
		})
	}
}
