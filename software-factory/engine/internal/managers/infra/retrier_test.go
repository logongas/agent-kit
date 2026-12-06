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

	"github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/git"
	"github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/github"
	"github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/sbx"
)

// infraWait es lo que apunta Do al esperar.
const infraWait = "se espera por un fallo de infraestructura"

// fakeDaemon es el daemon de sbx de las pruebas: apunta lo que se le pide en calls. restart son las
// respuestas de RestartIfNeeded, una por llamada; sin más, false.
type fakeDaemon struct {
	held    bool
	restart []bool
	calls   []string
}

func (d *fakeDaemon) Held() bool { return d.held }

func (d *fakeDaemon) Release() error {
	if d.held {
		d.calls = append(d.calls, "Release")
	}
	d.held = false
	return nil
}

func (d *fakeDaemon) Take(context.Context) error {
	d.calls = append(d.calls, "Take")
	d.held = true
	return nil
}

func (d *fakeDaemon) RestartIfNeeded(context.Context) (bool, error) {
	d.calls = append(d.calls, "RestartIfNeeded")
	if len(d.restart) == 0 {
		return false, nil
	}
	restarted := d.restart[0]
	d.restart = d.restart[1:]
	return restarted, nil
}

// retrierWith es un Retrier con un log en logs y un daemon sin el cerrojo.
func retrierWith(runOnce bool) (*Retrier, *fakeDaemon, *bytes.Buffer) {
	logs := &bytes.Buffer{}
	d := &fakeDaemon{}
	return NewRetrier(slog.New(slog.NewTextHandler(logs, nil)), runOnce, d), d, logs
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
		r, _, logs := retrierWith(false)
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
		r, _, logs := retrierWith(false)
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
		{"*git.PushRefusedError", "push rechazado por GitHub: rama protegida", fmt.Errorf("x: %w", &git.PushRefusedError{Branch: "issue-3", Msg: "rama protegida"})},
		{"sin clase", "ls-tree: exit status 128", errors.New("ls-tree: exit status 128")},
	} {
		t.Run(tc.name, func(t *testing.T) {
			synctest.Test(t, func(t *testing.T) {
				r, _, _ := retrierWith(false)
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
		r, _, logs := retrierWith(true)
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
		r, _, _ := retrierWith(false)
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

// Una orden de sbx falla porque el daemon pide reinicio: se reinicia y se repite sin esperar,
// también con --run-once.
func TestDoRestartsTheDaemon(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		r, d, _ := retrierWith(true)
		d.restart = []bool{true}
		calls := 0
		begin := time.Now()
		err := r.Do(t.Context(), "preparar el sandbox", failingOp(&calls, fmt.Errorf("sbx exec: %w", sbx.ErrUnavailable)))
		if err != nil || calls != 2 || time.Since(begin) != 0 {
			t.Errorf("Do = %v tras %d llamadas y %s; se esperaba nil a la segunda, sin esperar", err, calls, time.Since(begin))
		}
		if got := fmt.Sprint(d.calls); got != "[RestartIfNeeded]" {
			t.Errorf("daemon = %s, se esperaba un solo reinicio", got)
		}
	})
}

// Si el daemon sigue pidiendo reinicio tras reiniciarlo, no se reinicia otra vez: se espera.
func TestDoRestartsTheDaemonOnlyOnce(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		r, d, _ := retrierWith(false)
		d.restart = []bool{true, true, true}
		calls := 0
		gone := fmt.Errorf("sbx exec: %w", sbx.ErrUnavailable)
		begin := time.Now()
		if err := r.Do(t.Context(), "preparar el sandbox", failingOp(&calls, gone, gone, gone)); err != nil || calls != 4 {
			t.Fatalf("Do = %v tras %d llamadas; se esperaba nil a la cuarta", err, calls)
		}
		if got := fmt.Sprint(d.calls); got != "[RestartIfNeeded]" {
			t.Errorf("daemon = %s, se esperaba un solo reinicio", got)
		}
		if waited := time.Since(begin); waited != 3*time.Minute {
			t.Errorf("ha esperado %s, se esperaban 1 y 2 min tras el reinicio", waited)
		}
	})
}

// Con el cerrojo compartido del daemon, Do lo suelta antes de esperar y lo vuelve a coger después
// (ADR-02 de agents_wiki/software-factory/managers/infra/ADR.md): tenerlo mientras espera bloquearía el reinicio del daemon.
func TestDoReleasesTheSharedLockWhileWaiting(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		r, d, _ := retrierWith(false)
		d.held = true
		calls := 0
		if err := r.Do(t.Context(), "leer el tablero", failingOp(&calls, unavailable("x"))); err != nil || calls != 2 {
			t.Fatalf("Do = %v tras %d llamadas; se esperaba nil a la segunda", err, calls)
		}
		if got := fmt.Sprint(d.calls); got != "[Release Take]" || !d.held {
			t.Errorf("daemon = %s con el cerrojo %v; se esperaba soltarlo y volver a cogerlo", got, d.held)
		}
	})
}
