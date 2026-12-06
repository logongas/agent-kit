package factory

import (
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/google/go-cmp/cmp"

	"github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/github"
)

// pickIssue es un issue abierto de un caso de pick.
type pickIssue struct {
	n       int
	minute  int    // se creó a los minute minutos
	column  string // "-": sin tarjeta
	author  string // "": persona
	blocked int
}

type pickCase struct {
	name   string
	issues []pickIssue
	filter Filter
	want   int // el issue elegido; 0, ninguno
	answer bool
	skips  map[int]string // issue → un trozo del motivo
}

func pickCases() []pickCase {
	return []pickCase{
		{
			name:   "Respondido gana a Pendiente aunque sea más nuevo",
			issues: []pickIssue{{n: 1, minute: 0, column: "Pendiente"}, {n: 2, minute: 10, column: "Respondido"}},
			want:   2,
			answer: true,
		},
		{
			name: "el más antiguo primero",
			issues: []pickIssue{
				{n: 1, minute: 10, column: "Pendiente"},
				{n: 2, minute: 0, column: "Implementando"},
				{n: 3, minute: 5, column: "Pendiente"},
			},
			want: 2,
		},
		{
			name:   "el Respondido más antiguo primero",
			issues: []pickIssue{{n: 1, minute: 10, column: "Respondido"}, {n: 2, minute: 0, column: "Respondido"}},
			want:   2,
			answer: true,
		},
		{
			name: "Backlog, sin tarjeta, Humano y Hecho fuera",
			issues: []pickIssue{
				{n: 1, minute: 0, column: "Backlog"},
				{n: 2, minute: 1, column: "-"},
				{n: 3, minute: 2, column: "Humano"},
				{n: 4, minute: 3, column: "Hecho"},
				{n: 5, minute: 4, column: "Pendiente"},
			},
			want: 5,
		},
		{
			name:   "sin permiso",
			issues: []pickIssue{{n: 1, minute: 0, column: "Respondido", author: "intrusa"}, {n: 2, minute: 1, column: "Pendiente"}},
			want:   2,
			skips:  map[int]string{1: "permiso"},
		},
		{
			name:   "bloqueado",
			issues: []pickIssue{{n: 1, minute: 0, column: "Pendiente", blocked: 2}},
			skips:  map[int]string{1: "bloqueado"},
		},
		{
			name: "tarjeta sin columna y columna que no es fase ni estado",
			issues: []pickIssue{
				{n: 1, minute: 0, column: ""},
				{n: 2, minute: 1, column: "Revisando"},
				{n: 3, minute: 2, column: "Planeando"},
			},
			want:  3,
			skips: map[int]string{1: "columna", 2: "Revisando"},
		},
		{
			name:   "filtro por número",
			issues: []pickIssue{{n: 1, minute: 0, column: "Respondido"}, {n: 2, minute: 1, column: "Pendiente"}},
			filter: Filter{Issue: 2},
			want:   2,
		},
		{
			name: "filtro por autor sin distinguir mayúsculas",
			issues: []pickIssue{
				{n: 1, minute: 0, column: "Respondido", author: "otra"},
				{n: 2, minute: 1, column: "Pendiente", author: "Persona"},
			},
			filter: Filter{Author: "pERSONA"},
			want:   2,
		},
		{
			name: "sin candidatos",
		},
	}
}

// pickInput devuelve los issues abiertos y las tarjetas de un caso.
func pickInput(in []pickIssue) ([]github.Issue, []github.Card) {
	start := time.Date(2026, 12, 1, 9, 0, 0, 0, time.UTC)
	var issues []github.Issue
	var cards []github.Card
	for _, pi := range in {
		author := pi.author
		if author == "" {
			author = "persona"
		}
		issues = append(issues, github.Issue{
			Number:    pi.n,
			Author:    author,
			Open:      true,
			Created:   start.Add(time.Duration(pi.minute) * time.Minute),
			BlockedBy: pi.blocked,
		})
		if pi.column != "-" {
			cards = append(cards, github.Card{ItemID: "PVTI_" + strconv.Itoa(pi.n), Issue: pi.n, Column: pi.column})
		}
	}
	return issues, cards
}

// checkSkips comprueba que skips son los issues de want, cada uno una vez y con un motivo que
// lleva su trozo.
func checkSkips(t *testing.T, skips []skip, want map[int]string) {
	t.Helper()
	got := map[int]string{}
	for _, s := range skips {
		got[s.issue] = s.reason
	}
	if len(got) != len(want) || len(skips) != len(want) {
		t.Errorf("skips = %v; quiere %v", skips, want)
	}
	for n, part := range want {
		if reason, ok := got[n]; !ok || !strings.Contains(reason, part) {
			t.Errorf("motivo del skip del issue %d = %q; quiere que diga %q", n, reason, part)
		}
	}
}

func TestPick(t *testing.T) {
	isPhase := javaAngular(t).IsPhase
	canWrite := func(login string) bool { return login != "intrusa" }
	for _, tc := range pickCases() {
		t.Run(tc.name, func(t *testing.T) {
			issues, cards := pickInput(tc.issues)

			got, skips := pick(cards, issues, tc.filter, canWrite, isPhase)

			if got.issue.Number != tc.want || got.answer != tc.answer {
				t.Errorf("elige el issue %d (respuesta %v); quiere %d (respuesta %v)", got.issue.Number, got.answer, tc.want, tc.answer)
			}
			if tc.want != 0 && got.card.Issue != tc.want {
				t.Errorf("la tarjeta elegida es la del issue %d", got.card.Issue)
			}
			checkSkips(t, skips, tc.skips)
		})
	}
}

func TestParseFilter(t *testing.T) {
	tests := []struct {
		in   string
		want Filter
	}{
		{"12", Filter{Issue: 12}},
		{"Persona", Filter{Author: "Persona"}},
		{"12abc", Filter{Author: "12abc"}},
		{"0", Filter{Author: "0"}},
		{"-3", Filter{Author: "-3"}},
		{"", Filter{}},
	}
	for _, tc := range tests {
		if diff := cmp.Diff(tc.want, ParseFilter(tc.in)); diff != "" {
			t.Errorf("ParseFilter(%q) (-quiere +da):\n%s", tc.in, diff)
		}
	}
}
