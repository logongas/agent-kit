package issues

import (
	"context"
	"errors"
	"fmt"

	"github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/github"
	"github.com/logongas/agent-kit/software-factory/engine/internal/managers/infra"
	"github.com/logongas/agent-kit/software-factory/engine/internal/protocolos/comment"
)

// Close cierra el issue n con el motivo reason, dentro de Retry. Es lo último del cierre y del
// descarte: así una caída deja el issue abierto, y lo termina la vuelta siguiente o, ya en Hecho,
// CloseCut.
func (m *Manager) Close(ctx context.Context, n int, reason github.CloseReason) error {
	return m.retry(ctx, fmt.Sprintf("cerrar el issue %d", n), func(ctx context.Context) error {
		return m.gh.Close(ctx, n, reason)
	})
}

// CloseCut cierra los issues abiertos con la tarjeta en Hecho cuyo último comentario de la fábrica
// es «Cerrado» o «Cerrado sin fusionar»: un cierre o un descarte cortado justo antes de cerrar el
// issue, que es lo último. Si el último es otro, la tarjeta la ha movido la persona y no se toca.
// cards es la lectura del tablero de la vuelta.
func (m *Manager) CloseCut(ctx context.Context, cards []github.Card) error {
	for _, card := range cards {
		if card.Column != Done || card.Closed {
			continue
		}
		if err := m.closeIfCut(ctx, card.Issue); err != nil {
			return err
		}
	}
	return nil
}

// closeIfCut cierra el issue n si su cierre se cortó.
func (m *Manager) closeIfCut(ctx context.Context, n int) error {
	comments, err := m.Comments(ctx, n)
	if err != nil {
		return m.skipIssue(n, fmt.Sprintf("leer los comentarios del issue %d", n), err)
	}
	reason, cut := closingReason(comments, m.account.Login)
	if !cut {
		return nil
	}
	if err := m.Close(ctx, n, reason); err != nil {
		return m.skipIssue(n, fmt.Sprintf("cerrar el issue %d", n), err)
	}
	m.log.Info("issue cerrado: su cierre se había cortado", "issue", n, "motivo", reason)
	return nil
}

// skipIssue apunta el error del issue n que repetir what no arregla (un *infra.Failure) y lo deja: el issue
// se salta y la vuelta sigue con los demás, sin comentario ni telemetría, porque un solo issue que
// GitHub no deja cerrar no puede parar todas las vueltas (ADR-03 de
// agents_wiki/software-factory/managers/issues/ADR.md). Los demás errores los devuelve.
func (m *Manager) skipIssue(n int, what string, err error) error {
	fail, ok := errors.AsType[*infra.Failure](err)
	if !ok {
		return err
	}
	m.log.Warn("se salta el issue en Hecho: no se puede comprobar ni terminar su cierre cortado", "issue", n, "operación", what, "err", fail)
	return nil
}

// closingReason dice con qué motivo se cierra un issue cuyo último comentario de la fábrica
// (comment.IsFactory con la cuenta del token, account) es «Cerrado» (completado) o «Cerrado sin
// fusionar» (not planned). Si es otro o no hay ninguno, cut es false.
func closingReason(comments []github.Comment, account string) (reason github.CloseReason, cut bool) {
	for i := len(comments) - 1; i >= 0; i-- {
		c := comments[i]
		if !comment.IsFactory(c.Body, c.Author, account) {
			continue
		}
		switch closed, unmerged := comment.Closing(c.Body); {
		case closed:
			return github.CloseCompleted, true
		case unmerged:
			return github.CloseNotPlanned, true
		}
		return "", false
	}
	return "", false
}
