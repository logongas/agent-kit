package agent

import (
	"os"
	"path/filepath"
	"testing"

	"github.com/google/go-cmp/cmp"

	"github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/claude"
)

// El structured_output de una salida real de claude -p cumple el esquema de decidir-fase.
func TestClaudeOutputStructuredDecodes(t *testing.T) {
	raw, err := os.ReadFile(filepath.Join("..", "..", "integraciones", "claude", "testdata", "salida-exito.json"))
	if err != nil {
		t.Fatal(err)
	}
	s, err := claude.ParseOutput(raw)
	if err != nil {
		t.Fatal(err)
	}
	got, err := Decode[PhaseDecision](DecidePhase, brainPhases, s.Structured)
	if err != nil {
		t.Fatal(err)
	}
	want := PhaseDecision{Version: 1, Phase: "Implementando", Reason: "prueba", Doubts: []Doubt{}}
	if diff := cmp.Diff(want, got); diff != "" {
		t.Errorf("PhaseDecision (-quiero +tengo):\n%s", diff)
	}
}
