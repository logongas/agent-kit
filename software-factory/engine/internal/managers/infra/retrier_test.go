package infra

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"log/slog"
	"strings"
	"testing"
	"testing/synctest"
	"time"

	"github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/github"
	"github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/gitmanager"
)

// infraWait es lo que apunta Do al esperar.
const infraWait = "se espera por un fallo de infraestructura"

// retrierWith es un Retrier con un log en logs.
func retrierWith(runOnce bool) (*Retrier, *bytes.Buffer) {
	logs := &bytes.Buffer{}
	return NewRetrier(slog.New(slog.NewTextHandler(logs, nil)), runOnce), logs
}

// failingOp es una operación que falla con errs, uno por llamada, y después sale; calls cuenta las
// llamadas.
func failingOp(calls *int, errs ...error) func(context.Context) error {
	return func(context.Context) error {
		*calls++
		if *calls <= len(errs) {
			return errs[*calls-1]
		}
		return nil
	}
}

func TestDoRepeatsTheSameOperation(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		r, logs := retrierWith(false)
		limit := &github.RateLimitError{Reset: time.Now().Add(17 * time.Minute)}
		calls := 0
		begin := time.Now()
		err := r.Do(t.Context(), "leer el tablero", failingOp(&calls, unavailable("x"), unavailable("x"), limit))
		if err != nil || calls != 4 {
			t.Fatalf("Do = %v tras %d llamadas; se esperaba nil a la cuarta", err, calls)
		}
		// 1 y 2 min, y después hasta Reset + 5 s.
		if waited, want := time.Since(begin), 17*time.Minute+5*time.Second; waited != want {
			t.Errorf("ha esperado %s, se esperaba %s, hasta Reset + 5 s", waited, want)
		}
		if n := strings.Count(logs.String(), infraWait); n != 3 {
			t.Errorf("%d esperas en el log, se esperaban 3:\n%s", n, logs)
		}
	})
}

func TestDoSaysTheTokenIsNotValid(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		r, logs := retrierWith(false)
		calls := 0
		unauthorized := fmt.Errorf("x: %w, %w: 401", github.ErrUnavailable, github.ErrUnauthorized)
		if err := r.Do(t.Context(), "leer el tablero", failingOp(&calls, unauthorized)); err != nil || calls != 2 {
			t.Fatalf("Do = %v tras %d llamadas; se esperaba nil a la segunda", err, calls)
		}
		if !strings.Contains(logs.String(), "el token no vale") {
			t.Errorf("el log no dice que el token no vale:\n%s", logs)
		}
	})
}

func TestDoDoesNotRepeatWhatRepeatingDoesNotFix(t *testing.T) {
	for _, tc := range []struct {
		name, reason string
		err          error
	}{
		{"*github.PermanentError", "GitHub 422: Validation Failed", fmt.Errorf("comentar: %w", &github.PermanentError{Status: 422, Msg: "Validation Failed"})},
		{"*gitmanager.PushRefusedError", "push rechazado por GitHub: remote: protegida\nhook declined", fmt.Errorf("x: %w", &gitmanager.PushRefusedError{Lines: []string{"remote: protegida", "hook declined"}})},
		{"sin clase", "ls-tree: exit status 128", errors.New("ls-tree: exit status 128")},
	} {
		t.Run(tc.name, func(t *testing.T) {
			synctest.Test(t, func(t *testing.T) {
				r, _ := retrierWith(false)
				calls := 0
				begin := time.Now()
				err := r.Do(t.Context(), "x", failingOp(&calls, tc.err))
				if calls != 1 || time.Since(begin) != 0 {
					t.Errorf("%d llamadas tras %s; se esperaba una, sin esperar", calls, time.Since(begin))
				}
				if fail, ok := errors.AsType[*Failure](AsFailure(err)); !ok || fail.Reason != tc.reason {
					t.Errorf("Do = %v; se esperaba un *Failure %q", err, tc.reason)
				}
			})
		})
	}
}

func TestDoWithRunOnceDoesNotWait(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		r, logs := retrierWith(true)
		calls := 0
		begin := time.Now()
		err := r.Do(t.Context(), "leer el tablero", failingOp(&calls, unavailable("leer las tarjetas")))
		if !errors.Is(err, ErrWouldWait) || !strings.Contains(err.Error(), "leer el tablero: leer las tarjetas") {
			t.Errorf("Do = %v; se esperaba ErrWouldWait con la operación y el motivo", err)
		}
		if time.Since(begin) != 0 || calls != 1 || logs.String() != "" {
			t.Errorf("con --run-once ha esperado %s, %d llamadas, log:\n%s", time.Since(begin), calls, logs)
		}
	})
}

func TestDoStopsWithTheContext(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		r, _ := retrierWith(false)
		ctx, cancel := context.WithCancel(t.Context())
		calls := 0
		done := make(chan error, 1)
		go func() { done <- r.Do(ctx, "x", failingOp(&calls, unavailable("x"), unavailable("x"))) }()
		synctest.Wait()
		cancel()
		if err := <-done; !errors.Is(err, context.Canceled) || calls != 1 {
			t.Errorf("Do = %v tras %d llamadas; se esperaba context.Canceled tras una", err, calls)
		}
	})
}
