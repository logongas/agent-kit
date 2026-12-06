package issues

import (
	"errors"
	"testing"

	"github.com/logongas/agent-kit/software-factory/engine/internal/fakes"
	"github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/github"
)

// Move pide la tarjeta a AddCard si el issue no la tiene, la pone en el estado y, tras ello, su issue
// status; con la tarjeta ya conocida no vuelve a pedirla.
func TestMoveReturnsTheCard(t *testing.T) {
	m, gh := newSyncManager(t)
	n := gh.AddIssue(github.Issue{Author: "persona"})

	item, err := m.Move(t.Context(), n, "I_1", "", "Planeando")
	if err != nil || item == "" {
		t.Fatalf("Move sin tarjeta = %q, %v; se esperaba la tarjeta nueva", item, err)
	}
	again, err := m.Move(t.Context(), n, "I_1", item, "Humano")
	if err != nil || again != item {
		t.Fatalf("Move con tarjeta = %q, %v; se esperaba %q", again, err, item)
	}
	if col := gh.CardOf(n).Column; col != "Humano" {
		t.Errorf("la tarjeta está en %q; se esperaba Humano", col)
	}
	if got := gh.Issues[n-1].Status; got != "In review" {
		t.Errorf("issue status %q; se esperaba In review", got)
	}
	if done, err := m.Move(t.Context(), n, "I_1", item, Done); err != nil || done != item {
		t.Errorf("Move a Hecho = %q, %v; se esperaba %q sin tocar el issue status", done, err, item)
	}
	if got := gh.Issues[n-1].Status; got != "In review" {
		t.Errorf("Hecho cambió el issue status a %q", got)
	}
}

// Si SetColumn falla, Move devuelve la tarjeta vacía: puede ser de un tablero rehecho, y el intento
// siguiente la pide a AddCard.
func TestMoveClearsTheCardWhenSetColumnFails(t *testing.T) {
	m, gh := newSyncManager(t)
	n := gh.AddIssue(github.Issue{Author: "persona"})
	item, err := m.Move(t.Context(), n, "I_1", "", "Planeando")
	if err != nil {
		t.Fatal(err)
	}
	boom := errors.New("boom")
	gh.Errs["SetColumn"] = []fakes.Injected{{Err: boom}}
	got, err := m.Move(t.Context(), n, "I_1", item, "Humano")
	if !errors.Is(err, boom) || got != "" {
		t.Errorf("Move = %q, %v; se esperaba la tarjeta vacía y el error", got, err)
	}
}
