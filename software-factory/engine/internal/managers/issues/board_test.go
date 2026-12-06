package issues

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"io/fs"
	"log/slog"
	"net/http"
	"slices"
	"strings"
	"testing"

	"github.com/logongas/agent-kit/software-factory/engine/internal/fakes"

	"github.com/google/go-cmp/cmp"

	softwarefactory "github.com/logongas/agent-kit/software-factory"
	"github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/github"
	"github.com/logongas/agent-kit/software-factory/engine/internal/protocolos/brain"
)

// javaAngular es el Brain java-angular embebido en el binario.
func javaAngular(t *testing.T) brain.Brain {
	t.Helper()
	fsys, err := fs.Sub(softwarefactory.Brains, "brain/java-angular")
	if err != nil {
		t.Fatal(err)
	}
	b, err := brain.Load(fsys)
	if err != nil {
		t.Fatal(err)
	}
	return b
}

// phasesBrain es un Brain con las fases phases; columns no usa nada más.
type phasesBrain struct {
	brain.Brain
	phases []string
}

func (b phasesBrain) Phases() []string { return b.phases }

func TestColumns(t *testing.T) {
	tests := []struct {
		name  string
		brain brain.Brain
		want  []github.Column
	}{
		{
			name:  "java-angular",
			brain: javaAngular(t),
			want: []github.Column{
				{Name: "Backlog", Color: "GRAY"},
				{Name: "Pendiente", Color: "GRAY"},
				{Name: "Planeando", Color: "BLUE"},
				{Name: "Implementando", Color: "YELLOW"},
				{Name: "Creando tests", Color: "ORANGE"},
				{Name: "Depurando", Color: "PURPLE"},
				{Name: "Hecho", Color: "GREEN"},
				{Name: "Humano", Color: "RED"},
				{Name: "Respondido", Color: "PINK"},
			},
		},
		{
			name:  "la quinta fase vuelve a BLUE",
			brain: phasesBrain{phases: []string{"A", "B", "C", "D", "E"}},
			want: []github.Column{
				{Name: "Backlog", Color: "GRAY"},
				{Name: "Pendiente", Color: "GRAY"},
				{Name: "A", Color: "BLUE"},
				{Name: "B", Color: "YELLOW"},
				{Name: "C", Color: "ORANGE"},
				{Name: "D", Color: "PURPLE"},
				{Name: "E", Color: "BLUE"},
				{Name: "Hecho", Color: "GREEN"},
				{Name: "Humano", Color: "RED"},
				{Name: "Respondido", Color: "PINK"},
			},
		},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			if diff := cmp.Diff(tc.want, columns(tc.brain)); diff != "" {
				t.Errorf("columns (-quiere +da):\n%s", diff)
			}
		})
	}
}

func TestStatusFor(t *testing.T) {
	type status struct {
		value string
		ok    bool
	}
	want := map[string]status{
		"Backlog":       {"Backlog", true},
		"Pendiente":     {"Todo", true},
		"Planeando":     {"In progress", true},
		"Implementando": {"In progress", true},
		"Creando tests": {"In progress", true},
		"Depurando":     {"In progress", true},
		"Hecho":         {"", false},
		"Humano":        {"In review", true},
		"Respondido":    {"In progress", true},
	}
	cols := columns(javaAngular(t))
	if len(cols) != len(want) {
		t.Fatalf("la tabla tiene %d columnas y columns da %d", len(want), len(cols))
	}
	for _, col := range cols {
		w, ok := want[col.Name]
		if !ok {
			t.Errorf("la columna %q no está en la tabla", col.Name)
			continue
		}
		if got, gotOK := statusFor(col.Name); got != w.value || gotOK != w.ok {
			t.Errorf("statusFor(%q) = %q, %v; quiere %q, %v", col.Name, got, gotOK, w.value, w.ok)
		}
	}
}

// direct es el Retry de las pruebas: lanza op una vez, sin esperar.
func direct(ctx context.Context, _ string, op func(context.Context) error) error {
	return op(ctx)
}

// newSyncManager devuelve un Manager sin issues con el tablero de java-angular del fakes.GitHub.
func newSyncManager(t *testing.T) (*Manager, *fakes.GitHub) {
	t.Helper()
	gh := fakes.NewGitHub(t.TempDir())
	m := New(gh, Config{Repo: github.Repo{Owner: "duena", Name: "repo"}, Brain: javaAngular(t)}, slog.New(slog.DiscardHandler), direct)
	if err := m.EnsureBoard(t.Context()); err != nil {
		t.Fatal(err)
	}
	return m, gh
}

// syncOnce hace la lectura de una vuelta y sincroniza el tablero con ella.
func syncOnce(t *testing.T, m *Manager, gh *fakes.GitHub) {
	t.Helper()
	issues, err := gh.OpenIssues(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	cards, err := gh.Cards(t.Context(), m.board)
	if err != nil {
		t.Fatal(err)
	}
	m.SyncBoard(t.Context(), cards, issues)
}

// writeCalls son las llamadas al fakes.GitHub que escriben en el tablero o en el issue status.
func writeCalls(gh *fakes.GitHub) []string {
	var writes []string
	for _, c := range gh.Calls {
		method, _, _ := strings.Cut(c, " ")
		if method == "AddCard" || method == "SetColumn" || method == "SetIssueStatus" {
			writes = append(writes, c)
		}
	}
	return writes
}

func TestSyncBoard(t *testing.T) {
	m, gh := newSyncManager(t)
	setup := []struct {
		column string // "-": sin tarjeta
		status string
		closed bool
	}{
		{column: "-"},
		{column: "Backlog"},
		{column: "Pendiente"},
		{column: "Respondido", status: "Todo"},
		{column: "Pendiente", status: "Todo"},
		{column: "Humano"},
		{column: "Planeando"},
		{column: "Hecho"},
		{column: ""},
		{column: "Backlog", closed: true},
		{column: "-", closed: true},
	}
	for _, s := range setup {
		n := gh.AddIssue(github.Issue{Author: "persona"})
		if s.column != "-" {
			gh.PutCard(n, s.column)
		}
		gh.Issues[n-1].Status = s.status
		gh.Issues[n-1].Open = !s.closed
	}

	syncOnce(t, m, gh)
	want := []string{
		"AddCard I_1",
		"SetColumn PVTI_1_1 Backlog",
		"SetIssueStatus 1 Backlog",
		"SetIssueStatus 2 Backlog",
		"SetIssueStatus 3 Todo",
		"SetIssueStatus 4 In progress",
		// Sin columna es Backlog: la tarjeta va a Backlog y recibe su status.
		"SetColumn PVTI_1_9 Backlog",
		"SetIssueStatus 9 Backlog",
	}
	first := writeCalls(gh)
	if diff := cmp.Diff(want, first); diff != "" {
		t.Errorf("escrituras de la primera pasada (-quiere +da):\n%s", diff)
	}

	syncOnce(t, m, gh)
	if diff := cmp.Diff(first, writeCalls(gh)); diff != "" {
		t.Errorf("la segunda pasada escribe (-primera +segunda):\n%s", diff)
	}
}

func TestSyncBoardGoesOnAfterFailure(t *testing.T) {
	unavailable := fmt.Errorf("añadir la tarjeta: %w", github.ErrUnavailable)
	permanent := fmt.Errorf("escribir: %w", &github.PermanentError{Status: http.StatusUnprocessableEntity, Msg: "Validation Failed"})
	tests := []struct {
		name   string
		method string
		err    error
		column string // la del issue 1; "-": sin tarjeta
	}{
		{name: "AddCard sin GitHub", method: "AddCard", err: unavailable, column: "-"},
		{name: "SetColumn permanente con la tarjeta recién añadida", method: "SetColumn", err: permanent, column: "-"},
		{name: "SetColumn permanente con la tarjeta sin columna", method: "SetColumn", err: permanent, column: ""},
		{name: "SetIssueStatus permanente", method: "SetIssueStatus", err: permanent, column: "Backlog"},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			m, gh := newSyncManager(t)
			first := gh.AddIssue(github.Issue{Author: "persona"})
			if tc.column != "-" {
				gh.PutCard(first, tc.column)
			}
			second := gh.AddIssue(github.Issue{Author: "persona"})
			gh.PutCard(second, "Pendiente")
			gh.Errs[tc.method] = []fakes.Injected{{Err: tc.err}}
			var logs bytes.Buffer
			m.log = slog.New(slog.NewTextHandler(&logs, nil))

			syncOnce(t, m, gh)
			if len(gh.Errs[tc.method]) != 0 {
				t.Fatalf("no se ha llamado a %s", tc.method)
			}
			warned := slices.ContainsFunc(strings.Split(logs.String(), "\n"), func(line string) bool {
				return strings.Contains(line, "level=WARN") && strings.Contains(line, fmt.Sprintf(" issue=%d ", first))
			})
			if !warned {
				t.Errorf("el log no apunta el fallo del issue %d:\n%s", first, logs.String())
			}
			if got := gh.Issues[second-1].Status; got != "Todo" {
				t.Errorf("issue status del issue %d = %q; quiere Todo", second, got)
			}

			// La pasada siguiente repara lo que ha fallado.
			syncOnce(t, m, gh)
			cards, err := gh.Cards(t.Context(), m.board)
			if err != nil {
				t.Fatal(err)
			}
			slices.SortFunc(cards, func(a, b github.Card) int { return a.Issue - b.Issue })
			want := []github.Card{
				{ItemID: "PVTI_1_1", Issue: first, Column: "Backlog", IssueStatus: "Backlog"},
				{ItemID: "PVTI_1_2", Issue: second, Column: "Pendiente", IssueStatus: "Todo"},
			}
			if diff := cmp.Diff(want, cards); diff != "" {
				t.Errorf("tablero tras la segunda pasada (-quiere +da):\n%s", diff)
			}
		})
	}
}

func TestFakeGitHubBoardGone(t *testing.T) {
	m, gh := newSyncManager(t)
	n := gh.AddIssue(github.Issue{Author: "persona"})
	gh.PutCard(n, "Pendiente")
	old := m.board
	const oldItem = "PVTI_1_1"
	boardGone := func(when string, b github.Board, item string) {
		t.Helper()
		_, cardsErr := gh.Cards(t.Context(), b)
		_, addErr := gh.AddCard(t.Context(), b, "I_1")
		setErr := gh.SetColumn(t.Context(), b, item, "Backlog")
		for name, err := range map[string]error{"Cards": cardsErr, "AddCard": addErr, "SetColumn": setErr} {
			if _, ok := errors.AsType[*github.BoardGoneError](err); !ok {
				t.Errorf("%s %s = %v; quiere *github.BoardGoneError", name, when, err)
			}
		}
	}

	gh.BoardGone = true
	boardGone("con el proyecto borrado", old, oldItem)

	board, err := gh.EnsureBoard(t.Context(), "repo", boardView, columns(javaAngular(t)))
	if err != nil {
		t.Fatal(err)
	}
	boardGone("con el Board de antes", old, oldItem)
	// El proyecto nuevo no tiene los items del borrado.
	err = gh.SetColumn(t.Context(), board, oldItem, "Backlog")
	if _, ok := errors.AsType[*github.BoardGoneError](err); !ok {
		t.Errorf("SetColumn de un item de antes = %v; quiere *github.BoardGoneError", err)
	}

	// SyncBoard vuelve a añadir la tarjeta, con un item nuevo, y la pone en Backlog.
	m.board = board
	syncOnce(t, m, gh)
	cards, err := gh.Cards(t.Context(), board)
	if err != nil {
		t.Fatal(err)
	}
	want := []github.Card{{ItemID: "PVTI_2_1", Issue: n, Column: "Backlog", IssueStatus: "Backlog"}}
	if diff := cmp.Diff(want, cards); diff != "" {
		t.Errorf("tablero nuevo tras SyncBoard (-quiere +da):\n%s", diff)
	}
}
