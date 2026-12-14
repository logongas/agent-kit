package issues

import (
	"errors"
	"testing"

	"github.com/google/go-cmp/cmp"

	"github.com/logongas/agent-kit/software-factory/engine/internal/fakes"
	"github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/github"
)

// Move añade la tarjeta si el issue no la tiene, la pone en el estado y, tras ello, su issue
// status. En Hecho no toca el issue status.
func TestMove(t *testing.T) {
	m, gh := newSyncManager(t)
	n := gh.AddIssue(github.Issue{Author: "persona"})

	for _, state := range []string{"Planeando", "Humano", Done} {
		if err := m.Move(t.Context(), n, state); err != nil {
			t.Fatalf("Move a %s: %v", state, err)
		}
	}
	want := []string{
		"card #1", "column #1 Planeando", "status #1 In progress",
		"column #1 Humano", "status #1 In review",
		"column #1 Hecho",
	}
	if diff := cmp.Diff(want, gh.Writes); diff != "" {
		t.Errorf("escrituras (-quiere +da):\n%s", diff)
	}
}

// Si la tarjeta no se puede mover, Move da el error sin tocar el issue status.
func TestMoveFails(t *testing.T) {
	m, gh := newSyncManager(t)
	n := gh.AddIssue(github.Issue{Author: "persona"})
	boom := errors.New("boom")
	gh.Errs["Move"] = []fakes.Injected{{Err: boom}}
	if err := m.Move(t.Context(), n, "Humano"); !errors.Is(err, boom) {
		t.Errorf("Move = %v; se esperaba %v", err, boom)
	}
	if got := gh.Issues[n-1].Status; got != "" {
		t.Errorf("issue status %q; no se esperaba ninguno", got)
	}
}

// Con el proyecto borrado, Move prepara otra vez el tablero y repite en el nuevo.
func TestMoveRebuildsTheBoard(t *testing.T) {
	m, gh := newSyncManager(t)
	n := gh.AddIssue(github.Issue{Author: "persona"})
	gh.PutCard(n, "Pendiente")
	gh.BoardGone = true

	if err := m.Move(t.Context(), n, "Planeando"); err != nil {
		t.Fatalf("Move: %v", err)
	}
	if col := gh.CardOf(n).Column; col != "Planeando" || m.Board().Number != 2 {
		t.Errorf("la tarjeta está en %q del tablero %d; se esperaba Planeando en el 2", col, m.Board().Number)
	}
}
