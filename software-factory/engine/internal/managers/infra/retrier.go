package infra

import (
	"context"
	"errors"
	"fmt"
	"log/slog"

	"github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/github"
	"github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/sbx"
)

// Daemon es el daemon de sbx visto por Retrier: su cerrojo compartido, que una vuelta tiene de
// principio a fin, y su reinicio. Lo implementa quien lo tiene (el manager de sandboxes), para que
// infra no dependa de él.
type Daemon interface {
	// Held dice si se tiene el cerrojo compartido del daemon.
	Held() bool
	// Release suelta el cerrojo compartido, si se tiene.
	Release() error
	// Take coge el cerrojo compartido.
	Take(ctx context.Context) error
	// RestartIfNeeded reinicia el daemon si lo pide, con su cerrojo exclusivo, y dice si lo ha
	// reiniciado.
	RestartIfNeeded(ctx context.Context) (restarted bool, err error)
}

// Retrier repite operaciones que fallan por la infraestructura.
type Retrier struct {
	log     *slog.Logger
	runOnce bool
	daemon  Daemon
}

// NewRetrier devuelve un Retrier que apunta sus esperas en log y que, con runOnce, no espera:
// devuelve ErrWouldWait. daemon es el daemon de sbx.
func NewRetrier(log *slog.Logger, runOnce bool, daemon Daemon) *Retrier {
	return &Retrier{log: log, runOnce: runOnce, daemon: daemon}
}

// Do repite op hasta que sale, se acaba ctx o su error no es de infraestructura: la vuelta sigue
// donde estaba, sin vueltas perdidas. Entre dos intentos espera 1, 2, 5, 10, 10... min (con
// *github.RateLimitError, hasta Reset + 5 s) y lo apunta con su motivo. Con --run-once no espera:
// devuelve ErrWouldWait con el motivo, que apunta main. Un *github.PermanentError o un
// *git.PushRefusedError, que repetir no arregla, sale como *Failure.
func (r *Retrier) Do(ctx context.Context, what string, op func(context.Context) error) error {
	var t retry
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
		if err := r.pause(ctx, what, err, &t); err != nil {
			return err
		}
	}
}

// retry es cómo van los intentos de una operación de Do.
type retry struct {
	wait Backoff
	// restarted dice que ya se ha reiniciado el daemon de sbx: si la orden vuelve a fallar, se espera.
	// Si no, un daemon que sigue pidiendo reinicio se reiniciaría sin parar, y cada reinicio para los
	// sandboxes de todas las factorías de la máquina.
	restarted bool
}

// pause es lo que hace Do antes de repetir what, que ha fallado con cause. Suelta el cerrojo
// compartido del daemon de sbx, si lo tiene, y lo vuelve a coger al acabar: tenerlo mientras espera
// bloquearía el reinicio del daemon que la arreglaría. Si ha fallado una orden de sbx y el daemon
// pide reinicio, lo reinicia y, la primera vez, no espera.
func (r *Retrier) pause(ctx context.Context, what string, cause error, t *retry) error {
	held := r.daemon.Held()
	if err := r.daemon.Release(); err != nil {
		return err
	}
	if t.restarted || !r.daemonRestarted(ctx, cause) {
		if r.runOnce {
			return fmt.Errorf("%w: %s: %w", ErrWouldWait, what, cause)
		}
		d := t.wait.Next(cause)
		msg := "se espera por un fallo de infraestructura"
		if errors.Is(cause, github.ErrUnauthorized) {
			msg = "se espera: GitHub dice que el token no vale"
		}
		r.log.Warn(msg, "operación", what, "err", cause, "espera", d)
		if err := Sleep(ctx, d); err != nil {
			return err
		}
	} else {
		t.restarted = true
	}
	if held {
		return r.daemon.Take(ctx)
	}
	return nil
}

// daemonRestarted dice si, tras fallar una orden de sbx con cause, el daemon pedía reinicio y se ha
// reiniciado. Si sbx no responde, tampoco dice si lo pide: entonces no, y se espera como con
// cualquier fallo.
func (r *Retrier) daemonRestarted(ctx context.Context, cause error) bool {
	if !errors.Is(cause, sbx.ErrUnavailable) {
		return false
	}
	restarted, err := r.daemon.RestartIfNeeded(ctx)
	return err == nil && restarted
}
