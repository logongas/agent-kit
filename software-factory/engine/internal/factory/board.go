package factory

import (
	"context"
	"errors"
	"fmt"

	"github.com/logongas/agent-kit/software-factory/engine/internal/brain"
	"github.com/logongas/agent-kit/software-factory/engine/internal/github"
)

// Las columnas del tablero que no son fases (especificación §5). Las fases son las del Brain.
const (
	colBacklog  = "Backlog"
	colPending  = "Pendiente"
	colHuman    = "Humano"
	colAnswered = "Respondido"
	colDone     = "Hecho"
)

// columns da las columnas del tablero en su orden y con sus colores (especificación §5): Backlog y
// Pendiente, las fases de b, Hecho, Humano y Respondido.
func columns(b brain.Brain) []github.Column {
	// Los colores de las fases van por turnos. PINK no está: es solo de Respondido.
	phaseColors := [...]string{"BLUE", "YELLOW", "ORANGE", "PURPLE"}
	cols := []github.Column{{Name: colBacklog, Color: "GRAY"}, {Name: colPending, Color: "GRAY"}}
	for i, phase := range b.Phases() {
		cols = append(cols, github.Column{Name: phase, Color: phaseColors[i%len(phaseColors)]})
	}
	return append(cols,
		github.Column{Name: colDone, Color: "GREEN"},
		github.Column{Name: colHuman, Color: "RED"},
		github.Column{Name: colAnswered, Color: "PINK"},
	)
}

// statusFor da el issue status de un issue abierto en la columna col (especificación §5). col es
// una de las de columns, y la que no es de la fábrica se toma por una fase: syncBoard pone antes en
// Backlog la tarjeta sin columna, y un issue en una columna que ya no es una fase no se coge (pick).
// En Hecho no se pone: el issue está cerrado, y un status de issue abierto lo reabriría.
func statusFor(col string) (string, bool) {
	switch col {
	case colBacklog:
		return "Backlog", true
	case colPending:
		return "Todo", true
	case colHuman:
		return "In review", true
	case colDone:
		return "", false
	default: // Respondido y las fases
		return "In progress", true
	}
}

// syncBoard pone el tablero al día con la lectura de la vuelta (especificación §6.2, paso 3): los
// issues abiertos sin tarjeta o con la tarjeta sin columna, que son Backlog (especificación §5),
// entran en la columna Backlog, y los de Backlog, Pendiente y Respondido reciben su issue status si
// no lo tienen. Solo escribe lo que cambia. Así, la vuelta siguiente repara sola un SetColumn que
// ha fallado tras añadir la tarjeta. El riesgo: Cards puede ir unos segundos por detrás de lo
// escrito, y una tarjeta que la persona acaba de sacar de «No Status» puede volver a Backlog.
// No va dentro de infra: solo escribe un reflejo, así que un fallo, también un
// *github.PermanentError, se apunta y se sigue con el issue siguiente (arquitectura §6).
func (f *factory) syncBoard(ctx context.Context, cards []github.Card, issues []github.Issue) {
	byIssue := make(map[int]github.Card, len(cards))
	for _, c := range cards {
		byIssue[c.Issue] = c
	}
	for _, issue := range issues {
		card, ok := byIssue[issue.Number]
		if !ok {
			item, err := f.addCard(ctx, issue.NodeID)
			if err != nil {
				f.log.Warn("no se ha podido añadir la tarjeta de un issue", "issue", issue.Number, "err", err)
				continue
			}
			card = github.Card{ItemID: item, Issue: issue.Number}
		}
		if card.Column == "" {
			if err := f.setColumn(ctx, card.ItemID, colBacklog); err != nil {
				f.log.Warn("no se ha podido poner en Backlog una tarjeta sin columna", "issue", issue.Number, "err", err)
				continue
			}
			f.log.Info("issue en Backlog", "issue", issue.Number)
			card.Column = colBacklog
		}
		if card.Column != colBacklog && card.Column != colPending && card.Column != colAnswered {
			continue
		}
		status, _ := statusFor(card.Column)
		if card.IssueStatus == status {
			continue
		}
		if err := f.gh.SetIssueStatus(ctx, issue.Number, status); err != nil {
			f.log.Warn("no se ha podido poner el issue status", "issue", issue.Number, "status", status, "err", err)
			continue
		}
		f.log.Info("issue status puesto", "issue", issue.Number, "status", status)
	}
}

// boardOp hace op con el tablero y, si ya no existe (*github.BoardGoneError: el proyecto, su campo
// Status o una opción), lo prepara otra vez como al arrancar, se queda con el nuevo y repite op una
// vez (especificación §6.9, arquitectura decisión 32). Si vuelve a fallar, el error, que dice qué
// falta, es de infraestructura. Un id de una tarjeta o de un issue que ya no existen también es
// *github.BoardGoneError: rehace el tablero sin necesidad y el segundo fallo es infraestructura.
func (f *factory) boardOp(ctx context.Context, op func(context.Context, github.Board) error) error {
	err := op(ctx, f.board)
	if !errors.As(err, new(*github.BoardGoneError)) {
		return err
	}
	f.log.Warn("el tablero ya no existe: se prepara otra vez", "err", err)
	board, err := f.gh.EnsureBoard(ctx, columns(f.brain))
	if err != nil {
		return fmt.Errorf("preparar otra vez el tablero: %w", err)
	}
	f.board = board
	return op(ctx, f.board)
}

// addCard añade al tablero el issue de node id nodeID por boardOp y devuelve el id de su tarjeta.
func (f *factory) addCard(ctx context.Context, nodeID string) (string, error) {
	var item string
	err := f.boardOp(ctx, func(ctx context.Context, b github.Board) error {
		var err error
		item, err = f.gh.AddCard(ctx, b, nodeID)
		return err
	})
	return item, err
}

// setColumn pone la tarjeta item en la columna column por boardOp.
func (f *factory) setColumn(ctx context.Context, item, column string) error {
	return f.boardOp(ctx, func(ctx context.Context, b github.Board) error {
		return f.gh.SetColumn(ctx, b, item, column)
	})
}

// cards lee las tarjetas del tablero por boardOp.
func (f *factory) cards(ctx context.Context) ([]github.Card, error) {
	var cards []github.Card
	err := f.boardOp(ctx, func(ctx context.Context, b github.Board) error {
		var err error
		cards, err = f.gh.Cards(ctx, b)
		return err
	})
	return cards, err
}

// move pone la tarjeta del issue de la vuelta en la columna col y, después, su issue status
// (especificación §5), cada cosa dentro de infra. El tablero manda: si el issue status no se puede
// poner, se apunta y se sigue.
func (f *factory) move(ctx context.Context, t *turnCtx, col string) error {
	err := f.infra(ctx, "mover el issue a "+col, func(ctx context.Context) error {
		return f.boardOp(ctx, func(ctx context.Context, b github.Board) error {
			if t.item == "" {
				item, err := f.gh.AddCard(ctx, b, t.issue.NodeID)
				if err != nil {
					return err
				}
				t.item = item
			}
			if err := f.gh.SetColumn(ctx, b, t.item, col); err != nil {
				// Si boardOp ha rehecho el tablero porque el proyecto ya no existía, la tarjeta era
				// del viejo: el intento siguiente la pide a AddCard, que no la duplica.
				t.item = ""
				return err
			}
			return nil
		})
	})
	if err != nil {
		return err
	}
	t.log.Info("issue movido", "columna", col)
	status, ok := statusFor(col)
	if !ok {
		return nil
	}
	err = f.infra(ctx, "poner el issue status "+status, func(ctx context.Context) error {
		return f.gh.SetIssueStatus(ctx, t.issue.Number, status)
	})
	if err != nil && classify(err) == classIssue {
		t.log.Warn("no se ha podido poner el issue status", "status", status, "err", err)
		return nil
	}
	return err
}
