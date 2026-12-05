package factory

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/logongas/agent-kit/software-factory/engine/internal/comment"
	"github.com/logongas/agent-kit/software-factory/engine/internal/github"
	"github.com/logongas/agent-kit/software-factory/engine/internal/telemetry"
)

// abandonLimit es lo que puede tardar abandon: con la parada, lo que quede lo recoge el arranque
// siguiente (arquitectura §8).
const abandonLimit = 2 * time.Minute

// abandon deshace lo que la vuelta ha dejado a medias, como una parada limpia (especificación
// §6.10, arquitectura §8): deja el clon en la rama de desarrollo igual que origin/<rama> (un squash
// sin subir) y, si la vuelta tiene su línea iniciada sin final, escribe la final cortada, que no
// cuenta. No sube nada. La etiqueta ya la ha quitado la vuelta. Run la llama siempre que la vuelta
// acaba con error o la corta la parada, con un ctx que no se cancela.
func (f *factory) abandon(ctx context.Context) {
	ctx, cancel := context.WithTimeout(ctx, abandonLimit)
	defer cancel()
	if err := f.cleanClone(ctx); err != nil {
		f.log.Error("no se ha podido dejar el clon en la rama de desarrollo", "err", err)
	}
	t := f.current
	f.current = nil
	if t == nil || !t.open {
		return
	}
	if err := t.end(telemetry.ResultCut, ""); err != nil {
		t.log.Error("no se ha podido escribir que la vuelta se ha cortado", "err", err)
		return
	}
	t.log.Info("vuelta cortada", "vuelta", t.number)
}

// closeCut cierra los issues abiertos con la tarjeta en Hecho cuyo último comentario de la fábrica es
// «Cerrado» o «Cerrado sin fusionar»: un cierre o un descarte cortado justo antes de cerrar el issue,
// que es lo último (especificación §6.2 paso 4, §6.5). Si el último es otro, la tarjeta la ha movido
// la persona y no se toca. cards es la lectura del tablero de la vuelta.
func (f *factory) closeCut(ctx context.Context, cards []github.Card) error {
	for _, card := range cards {
		if card.Column != colDone || card.Closed {
			continue
		}
		if err := f.closeIfCut(ctx, card.Issue); err != nil {
			return err
		}
	}
	return nil
}

// closeIfCut cierra el issue n si su cierre se cortó.
func (f *factory) closeIfCut(ctx context.Context, n int) error {
	var comments []github.Comment
	read := fmt.Sprintf("leer los comentarios del issue %d", n)
	if err := f.infra(ctx, read, func(ctx context.Context) error {
		var err error
		comments, err = f.gh.Comments(ctx, n)
		return err
	}); err != nil {
		return f.skipIssue(n, read, err)
	}
	reason, cut := closingReason(comments, f.account.Login)
	if !cut {
		return nil
	}
	closing := fmt.Sprintf("cerrar el issue %d", n)
	if err := f.infra(ctx, closing, func(ctx context.Context) error {
		return f.gh.Close(ctx, n, reason)
	}); err != nil {
		return f.skipIssue(n, closing, err)
	}
	f.log.Info("issue cerrado: su cierre se había cortado", "issue", n, "motivo", reason)
	return nil
}

// skipIssue apunta el error del issue n que repetir what no arregla (un *failure) y lo deja: el issue
// se salta y la vuelta sigue con los demás, sin comentario ni telemetría (decisión de la persona en la
// tarea 25). Los demás errores los devuelve.
func (f *factory) skipIssue(n int, what string, err error) error {
	fail, ok := errors.AsType[*failure](err)
	if !ok {
		return err
	}
	f.log.Warn("se salta el issue en Hecho: no se puede comprobar ni terminar su cierre cortado", "issue", n, "operación", what, "err", fail)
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
