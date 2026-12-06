package issues

import (
	"context"
	"errors"
	"fmt"

	"github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/github"
	"github.com/logongas/agent-kit/software-factory/engine/internal/managers/infra"
	"github.com/logongas/agent-kit/software-factory/engine/internal/protocolos/brain"
)

// Los estados del issue que no son fases: el tablero tiene una columna con cada nombre. Las fases
// son las del Brain.
const (
	Backlog  = "Backlog"
	Pending  = "Pendiente"
	Human    = "Humano"
	Answered = "Respondido"
	Done     = "Hecho"
)

// boardView es la vista de tablero de la fábrica; el proyecto se llama como el repositorio.
const boardView = "Kanban"

// columns da las columnas del tablero en su orden y con sus colores: Backlog y
// Pendiente, las fases de b, Hecho, Humano y Respondido.
func columns(b brain.Brain) []github.Column {
	// Los colores de las fases van por turnos. PINK no está: es solo de Respondido.
	phaseColors := [...]string{"BLUE", "YELLOW", "ORANGE", "PURPLE"}
	cols := []github.Column{{Name: Backlog, Color: "GRAY"}, {Name: Pending, Color: "GRAY"}}
	for i, phase := range b.Phases() {
		cols = append(cols, github.Column{Name: phase, Color: phaseColors[i%len(phaseColors)]})
	}
	return append(cols,
		github.Column{Name: Done, Color: "GREEN"},
		github.Column{Name: Human, Color: "RED"},
		github.Column{Name: Answered, Color: "PINK"},
	)
}

// statusFor da el issue status de un issue abierto en el estado state. state es uno de las columnas
// de columns, y el que no es de la fábrica se toma por una fase: SyncBoard pone antes en Backlog la
// tarjeta sin columna, y un issue en una columna que ya no es una fase no se coge (pick). En Hecho
// no se pone: el issue está cerrado, y un status de issue abierto lo reabriría.
func statusFor(state string) (string, bool) {
	switch state {
	case Backlog:
		return "Backlog", true
	case Pending:
		return "Todo", true
	case Human:
		return "In review", true
	case Done:
		return "", false
	default: // Respondido y las fases
		return "In progress", true
	}
}

// EnsureBoard deja listo el tablero de la fábrica (ver EnsureBoard de github.Client) y se queda con
// él. Sin reintentar: lo reintenta el arranque, que junta lo que falta con lo demás de lo que espera.
func (m *Manager) EnsureBoard(ctx context.Context) error {
	board, err := m.gh.EnsureBoard(ctx, m.cfg.Repo.Name, boardView, columns(m.cfg.Brain))
	if err != nil {
		return err
	}
	m.board = board
	return nil
}

// Board es el tablero con el que trabaja el Manager: el de EnsureBoard o el último que rehizo.
func (m *Manager) Board() github.Board {
	return m.board
}

// Cards lee las tarjetas del tablero por boardOp. Sin reintentar: quien lo llama ve si va dentro de
// un reintento suyo.
func (m *Manager) Cards(ctx context.Context) ([]github.Card, error) {
	var cards []github.Card
	err := m.boardOp(ctx, func(ctx context.Context, b github.Board) error {
		var err error
		cards, err = m.gh.Cards(ctx, b)
		return err
	})
	return cards, err
}

// SyncBoard pone el tablero al día con la lectura de la vuelta: los
// issues abiertos sin tarjeta o con la tarjeta sin columna, que son Backlog,
// entran en la columna Backlog, y los de Backlog, Pendiente y Respondido reciben su issue status si
// no lo tienen. Solo escribe lo que cambia. Así, la vuelta siguiente repara sola un SetColumn que
// ha fallado tras añadir la tarjeta. El riesgo: Cards puede ir unos segundos por detrás de lo
// escrito, y una tarjeta que la persona acaba de sacar de «No Status» puede volver a Backlog.
// No va dentro de Retry: solo escribe un reflejo, así que un fallo, también un
// *github.PermanentError, se apunta y se sigue con el issue siguiente.
func (m *Manager) SyncBoard(ctx context.Context, cards []github.Card, issues []github.Issue) {
	byIssue := make(map[int]github.Card, len(cards))
	for _, c := range cards {
		byIssue[c.Issue] = c
	}
	for _, issue := range issues {
		card, ok := byIssue[issue.Number]
		if !ok {
			item, err := m.addCard(ctx, issue.NodeID)
			if err != nil {
				m.log.Warn("no se ha podido añadir la tarjeta de un issue", "issue", issue.Number, "err", err)
				continue
			}
			card = github.Card{ItemID: item, Issue: issue.Number}
		}
		if card.Column == "" {
			if err := m.setColumn(ctx, card.ItemID, Backlog); err != nil {
				m.log.Warn("no se ha podido poner en Backlog una tarjeta sin columna", "issue", issue.Number, "err", err)
				continue
			}
			m.log.Info("issue en Backlog", "issue", issue.Number)
			card.Column = Backlog
		}
		if card.Column != Backlog && card.Column != Pending && card.Column != Answered {
			continue
		}
		status, _ := statusFor(card.Column)
		if card.IssueStatus == status {
			continue
		}
		if err := m.gh.SetIssueStatus(ctx, issue.Number, status); err != nil {
			m.log.Warn("no se ha podido poner el issue status", "issue", issue.Number, "status", status, "err", err)
			continue
		}
		m.log.Info("issue status puesto", "issue", issue.Number, "status", status)
	}
}

// boardOp hace op con el tablero y, si ya no existe (*github.BoardGoneError: el proyecto, su campo
// Status o una opción), lo prepara otra vez como al arrancar, se queda con el nuevo y repite op una
// vez. Si vuelve a fallar, el error, que dice qué
// falta, es de infraestructura. Un id de una tarjeta o de un issue que ya no existen también es
// *github.BoardGoneError: rehace el tablero sin necesidad y el segundo fallo es infraestructura.
func (m *Manager) boardOp(ctx context.Context, op func(context.Context, github.Board) error) error {
	err := op(ctx, m.board)
	if !errors.As(err, new(*github.BoardGoneError)) {
		return err
	}
	m.log.Warn("el tablero ya no existe: se prepara otra vez", "err", err)
	board, err := m.gh.EnsureBoard(ctx, m.cfg.Repo.Name, boardView, columns(m.cfg.Brain))
	if err != nil {
		return fmt.Errorf("preparar otra vez el tablero: %w", err)
	}
	m.board = board
	return op(ctx, m.board)
}

// addCard añade al tablero el issue de node id nodeID por boardOp y devuelve el id de su tarjeta.
func (m *Manager) addCard(ctx context.Context, nodeID string) (string, error) {
	var item string
	err := m.boardOp(ctx, func(ctx context.Context, b github.Board) error {
		var err error
		item, err = m.gh.AddCard(ctx, b, nodeID)
		return err
	})
	return item, err
}

// setColumn pone la tarjeta item en la columna column por boardOp.
func (m *Manager) setColumn(ctx context.Context, item, column string) error {
	return m.boardOp(ctx, func(ctx context.Context, b github.Board) error {
		return m.gh.SetColumn(ctx, b, item, column)
	})
}

// Move pone la tarjeta del issue n, de node id nodeID, en el estado state y, después, su issue
// status, cada cosa dentro de Retry. item es la tarjeta que tiene el issue ("" si no se sabe) y
// devuelve la tarjeta que le queda: la vuelta la guarda para el movimiento siguiente. El tablero
// manda: si el issue status no se puede poner, se apunta y se sigue.
//
// Todo movimiento de la tarjeta del issue pasa por Move: si SetColumn falla devuelve "" como
// tarjeta, porque puede ser de un tablero que boardOp acaba de rehacer, y el intento siguiente la
// pide a AddCard, que no la duplica (ADR-04 de agents_wiki/software-factory/managers/issues/ADR.md).
func (m *Manager) Move(ctx context.Context, n int, nodeID, item, state string) (string, error) {
	log := m.log.With("issue", n)
	err := m.retry(ctx, "mover el issue a "+state, func(ctx context.Context) error {
		return m.boardOp(ctx, func(ctx context.Context, b github.Board) error {
			if item == "" {
				added, err := m.gh.AddCard(ctx, b, nodeID)
				if err != nil {
					return err
				}
				item = added
			}
			if err := m.gh.SetColumn(ctx, b, item, state); err != nil {
				// Si boardOp ha rehecho el tablero porque el proyecto ya no existía, la tarjeta era
				// del viejo: el intento siguiente la pide a AddCard, que no la duplica.
				item = ""
				return err
			}
			return nil
		})
	})
	if err != nil {
		return item, err
	}
	log.Info("issue movido", "columna", state)
	status, ok := statusFor(state)
	if !ok {
		return item, nil
	}
	err = m.retry(ctx, "poner el issue status "+status, func(ctx context.Context) error {
		return m.gh.SetIssueStatus(ctx, n, status)
	})
	if err != nil && infra.Classify(err) == infra.ClassIssue {
		log.Warn("no se ha podido poner el issue status", "status", status, "err", err)
		return item, nil
	}
	return item, err
}
