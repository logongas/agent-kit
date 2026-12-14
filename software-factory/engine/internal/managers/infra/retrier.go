package infra

import (
	"context"
	"errors"
	"fmt"
	"log/slog"

	"github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/github"
)

// Retrier repite operaciones que fallan por la infraestructura.
type Retrier struct {
	log     *slog.Logger
	runOnce bool
}

// NewRetrier devuelve un Retrier que apunta sus esperas en log y que, con runOnce, no espera:
// devuelve ErrWouldWait.
func NewRetrier(log *slog.Logger, runOnce bool) *Retrier {
	return &Retrier{log: log, runOnce: runOnce}
}

// Do repite op hasta que sale, se acaba ctx o su error no es de infraestructura: la vuelta sigue
// donde estaba, sin vueltas perdidas. Entre dos intentos espera 1, 2, 5, 10, 10... min (con
// *github.RateLimitError, hasta Reset + 5 s) y lo apunta con su motivo. Con --run-once no espera:
// devuelve ErrWouldWait con el motivo, que apunta main. Un *github.PermanentError o un
// *gitmanager.PushRefusedError, que repetir no arregla, sale como *Failure.
func (r *Retrier) Do(ctx context.Context, what string, op func(context.Context) error) error {
	var wait Backoff
	for {
		err := op(ctx)
		if err == nil || ctx.Err() != nil {
			return err
		}
		switch Classify(err) {
		case ClassStop:
			return err
		case ClassIssue:
			return unrepeatable(what, err)
		}
		if err := r.pause(ctx, what, err, &wait); err != nil {
			return err
		}
	}
}

// pause es lo que hace Do antes de repetir what, que ha fallado con cause.
func (r *Retrier) pause(ctx context.Context, what string, cause error, wait *Backoff) error {
	if r.runOnce {
		return fmt.Errorf("%w: %s: %w", ErrWouldWait, what, cause)
	}
	d := wait.Next(cause)
	msg := "se espera por un fallo de infraestructura"
	if errors.Is(cause, github.ErrUnauthorized) {
		msg = "se espera: GitHub dice que el token no vale"
	}
	r.log.Warn(msg, "operación", what, "err", cause, "espera", d)
	return Sleep(ctx, d)
}
