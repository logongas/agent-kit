package issues

import (
	"time"

	"github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/github"
	"github.com/logongas/agent-kit/software-factory/engine/internal/protocolos/comment"
)

// Lo que puede decir Round.Closed: después de la ronda la fábrica ya ha publicado «Cerrado» o
// «Cerrado sin fusionar». Es un cierre o un descarte cortado si no terminó.
const (
	ClosedMerged   = "cerrado"
	ClosedUnmerged = "sin fusionar"
)

// Round es una ronda de un issue, la última de LastRound o la de ScanRounds, y lo que la
// fábrica ha publicado después.
type Round struct {
	Comment *github.Comment // nil: no hay ninguna
	Marker  comment.Marker
	Valid   bool   // la marca se entiende (comment.ParseMarker)
	Open    bool   // después solo hay comentarios de la fábrica con comment.KeepsRound
	Closed  string // ClosedMerged o ClosedUnmerged si después hay «Cerrado» o «Cerrado sin fusionar»
	// ClosedAt es la fecha en GitHub del último de esos comentarios.
	ClosedAt time.Time
}

// LastRound busca, de entre comments, el último comentario de la fábrica (comment.IsFactory con la
// cuenta del token, account) cuya segunda línea es una marca de ronda, y lee lo que la fábrica ha
// publicado después: solo comentarios que la dejan abierta, o algo que la da por aplicada, o el
// «Cerrado» de un cierre que se ha cortado.
func LastRound(comments []github.Comment, account string) Round {
	return ScanRounds(comments, account, "")
}

// ScanRounds es LastRound sin contar como rondas las de tipo skip, que pasan a ser comentarios de la
// fábrica que la dan por usada, salvo la primera si antes no hay ninguna otra. Con skip "" son todas.
func ScanRounds(comments []github.Comment, account string, skip comment.RoundKind) Round {
	var r Round
	for i := range comments {
		c := &comments[i]
		if !comment.IsFactory(c.Body, c.Author, account) {
			continue
		}
		if m, found, valid := comment.ParseMarker(c.Body); found && (!valid || m.Kind != skip || r.Comment == nil) {
			r = Round{Comment: c, Marker: m, Valid: valid, Open: true}
			continue
		}
		if r.Comment == nil {
			continue
		}
		r.Open = r.Open && comment.KeepsRound(c.Body)
		switch closed, unmerged := comment.Closing(c.Body); {
		case closed:
			r.Closed, r.ClosedAt = ClosedMerged, c.Created
		case unmerged:
			r.Closed, r.ClosedAt = ClosedUnmerged, c.Created
		}
	}
	return r
}
