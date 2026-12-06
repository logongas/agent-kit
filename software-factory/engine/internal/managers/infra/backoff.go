package infra

import (
	"context"
	"errors"
	"time"

	"github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/github"
)

// Backoff son las esperas de infraestructura y de cuota: 1, 2, 5 y 10 minutos,
// y después 10; con el cupo de GitHub agotado, hasta la hora que da GitHub y 5 s más. El vacío
// empieza por 1.
type Backoff struct{ done int }

// Next es la espera siguiente tras el error err.
func (b *Backoff) Next(err error) time.Duration {
	steps := [...]time.Duration{time.Minute, 2 * time.Minute, 5 * time.Minute, 10 * time.Minute}
	d := steps[min(b.done, len(steps)-1)]
	b.done++
	if e, ok := errors.AsType[*github.RateLimitError](err); ok {
		d = max(time.Until(e.Reset), 0) + 5*time.Second
	}
	return d
}

// Sleep espera d o a que se acabe ctx, y entonces devuelve su error.
func Sleep(ctx context.Context, d time.Duration) error {
	select {
	case <-ctx.Done():
		return ctx.Err()
	case <-time.After(d):
		return nil
	}
}
