package issues

import (
	"strings"
	"testing"

	"github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/github"
	"github.com/logongas/agent-kit/software-factory/engine/internal/protocolos/comment"
)

// factoryComment es un comentario de la fábrica con el título title.
func factoryComment(title string) string {
	return comment.Mark + "\n" + title + "\n\nlo que diga"
}

// roundCase es un caso de TestLastRound: los comentarios del issue, en orden, y lo que da
// LastRound.
type roundCase struct {
	name     string
	comments []struct{ author, body string }
	want     int64 // el ID del comentario de la ronda, el puesto en comments contando desde 1; 0 sin ronda
	marker   comment.Marker
	valid    bool
	open     bool
	closed   string
}

func roundCases() []roundCase {
	sha := strings.Repeat("a", 40)
	doubts := comment.Marker{Kind: comment.RoundDoubts, Issue: 1, SHA: sha}
	closing := comment.Marker{Kind: comment.RoundClose, Issue: 1, SHA: sha}
	round := comment.Round(doubts, "Dudas: falta tu respuesta", "persona", "responde")
	closeRound := comment.Round(closing, "Listo para cerrar", "persona", "responde")
	type c = struct{ author, body string }
	return []roundCase{
		{name: "sin comentarios"},
		{name: "sin ronda", comments: []c{{"fabrica", factoryComment("### Fase: Planeando")}, {"persona", "hola"}}},
		{
			name:     "marca mal formada",
			comments: []c{{"fabrica", comment.Mark + "\n<!-- factory:humano:dudas:1:abc1234 -->\n### Dudas"}},
			want:     1, open: true,
		},
		{
			name:     "marca citada fuera de la segunda línea",
			comments: []c{{"fabrica", comment.Mark + "\n### Dudas: falta tu respuesta\n" + doubts.String()}},
		},
		{name: "ronda de otra cuenta con las marcas", comments: []c{{"persona", round}}},
		{name: "ronda", comments: []c{{"fabrica", factoryComment("### Fase: Humano")}, {"fabrica", round}}, want: 2, marker: doubts, valid: true, open: true},
		{name: "ronda de la cuenta del token con otras mayúsculas", comments: []c{{"Fabrica", round}}, want: 1, marker: doubts, valid: true, open: true},
		{
			name: "ronda seguida de «Falta algo en tu respuesta»",
			comments: []c{
				{"fabrica", round},
				{"persona", "D-01: Archivar"},
				{"fabrica", factoryComment("### Falta algo en tu respuesta")},
				{"fabrica", factoryComment("### Respuesta no recogida")},
				{"fabrica", factoryComment("### Falta algo en tu conflicto")},
			},
			want: 1, marker: doubts, valid: true, open: true,
		},
		{
			name:     "ronda seguida de la respuesta aplicada",
			comments: []c{{"fabrica", round}, {"fabrica", factoryComment("### Dudas resueltas")}},
			want:     1, marker: doubts, valid: true,
		},
		{
			name:     "ronda seguida de «Cerrado»",
			comments: []c{{"fabrica", closeRound}, {"fabrica", factoryComment("### Cerrado")}},
			want:     1, marker: closing, valid: true, closed: ClosedMerged,
		},
		{
			name:     "ronda seguida de «Cerrado sin fusionar»",
			comments: []c{{"fabrica", round}, {"fabrica", factoryComment("### Cerrado sin fusionar")}},
			want:     1, marker: doubts, valid: true, closed: ClosedUnmerged,
		},
		{
			name: "comentarios de la cuenta del token sin la marca",
			comments: []c{
				{"fabrica", round},
				{"fabrica", "### Cerrado\nlo cierro yo"},
				{"fabrica", "### Dudas resueltas\nD-01: Archivar"},
			},
			want: 1, marker: doubts, valid: true, open: true,
		},
		{
			name:     "la última de dos rondas",
			comments: []c{{"fabrica", round}, {"fabrica", factoryComment("### Dudas resueltas")}, {"fabrica", closeRound}},
			want:     3, marker: closing, valid: true, open: true,
		},
	}
}

func TestLastRound(t *testing.T) {
	for _, tc := range roundCases() {
		t.Run(tc.name, func(t *testing.T) {
			comments := make([]github.Comment, len(tc.comments))
			for i, c := range tc.comments {
				comments[i] = github.Comment{ID: int64(i + 1), Author: c.author, Body: c.body}
			}
			r := LastRound(comments, "fabrica")
			var got int64
			if r.Comment != nil {
				got = r.Comment.ID
			}
			if got != tc.want || r.Marker != tc.marker || r.Valid != tc.valid || r.Open != tc.open || r.Closed != tc.closed {
				t.Errorf("LastRound = comentario %d, %+v, válida %v, abierta %v, cerrada %q; se esperaba %d, %+v, %v, %v, %q",
					got, r.Marker, r.Valid, r.Open, r.Closed, tc.want, tc.marker, tc.valid, tc.open, tc.closed)
			}
		})
	}
}
