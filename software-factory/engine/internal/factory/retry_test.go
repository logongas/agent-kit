package factory

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"strings"
	"testing"
	"testing/synctest"
	"time"

	"github.com/logongas/agent-kit/software-factory/engine/internal/git"
	"github.com/logongas/agent-kit/software-factory/engine/internal/github"
	"github.com/logongas/agent-kit/software-factory/engine/internal/sandbox"
)

// unavailable es un error de GitHub de infraestructura (un 502) al hacer what.
func unavailable(what string) error {
	return fmt.Errorf("%s: %w: 502", what, github.ErrUnavailable)
}

func TestClassifyAndAsFailure(t *testing.T) {
	timeout := fmt.Errorf("leer los issues: %w: %w", github.ErrUnavailable, context.DeadlineExceeded)
	for _, tc := range []struct {
		name  string
		err   error
		class errClass
	}{
		{"GitHub no disponible", unavailable("leer el tablero"), classInfra},
		{"401", fmt.Errorf("x: %w, %w: 401", github.ErrUnavailable, github.ErrUnauthorized), classInfra},
		{"plazo vencido de una petición a GitHub", timeout, classInfra},
		{"cupo de GitHub", fmt.Errorf("x: %w", &github.RateLimitError{Reset: time.Now()}), classInfra},
		{"tablero borrado tras rehacerlo", fmt.Errorf("x: %w", &github.BoardGoneError{Msg: "NOT_FOUND"}), classInfra},
		{"git sin red", fmt.Errorf("x: %w", &git.RemoteError{Cmd: "git fetch", Err: errors.New("unable to access")}), classInfra},
		{"límite de git", fmt.Errorf("git fetch: %w de 5m", git.ErrLimit), classInfra},
		{"sbx sin responder", fmt.Errorf("sbx ls: %w", sandbox.ErrUnavailable), classInfra},
		{"error del arranque", &startupError{&github.PermanentError{Status: http.StatusUnprocessableEntity, Msg: "Validation Failed"}}, classInfra},
		{"errWouldWait", fmt.Errorf("%w: leer el tablero: %w", errWouldWait, unavailable("x")), classStop},
		{"errQuota", errQuota, classStop},
		{"la parada", fmt.Errorf("git fetch cortado: %w", context.Canceled), classStop},
		{"*github.PermanentError", &github.PermanentError{Status: http.StatusUnprocessableEntity, Msg: "Validation Failed"}, classIssue},
		{"*git.PushRefusedError", &git.PushRefusedError{Branch: "issue-3", Msg: "protegida"}, classIssue},
		{"sin clase", errors.New("ls-tree: exit status 128"), classIssue},
		{"*failure", &failure{reason: "sin esquema"}, classIssue},
	} {
		t.Run(tc.name, func(t *testing.T) {
			if got := classify(tc.err); got != tc.class {
				t.Errorf("classify = %d, se esperaba %d", got, tc.class)
			}
			got := asFailure(tc.err)
			if tc.class != classIssue {
				if !errors.Is(got, tc.err) {
					t.Errorf("asFailure = %v, se esperaba el error tal cual", got)
				}
				return
			}
			if fail, ok := errors.AsType[*failure](got); !ok || fail.reason != tc.err.Error() {
				t.Errorf("asFailure = %#v, se esperaba un *failure con %q", got, tc.err.Error())
			}
		})
	}
	if asFailure(nil) != nil {
		t.Error("asFailure(nil) no es nil")
	}
}

func TestBackoff(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		var b backoff
		var got []time.Duration
		for range 6 {
			got = append(got, b.next(unavailable("x")))
		}
		want := []time.Duration{time.Minute, 2 * time.Minute, 5 * time.Minute, 10 * time.Minute, 10 * time.Minute, 10 * time.Minute}
		if fmt.Sprint(got) != fmt.Sprint(want) {
			t.Errorf("esperas = %v, se esperaban %v", got, want)
		}
		limit := &github.RateLimitError{Reset: time.Now().Add(17 * time.Minute)}
		if d := b.next(fmt.Errorf("x: %w", limit)); d != 17*time.Minute+5*time.Second {
			t.Errorf("espera con el cupo agotado = %s, se esperaba hasta Reset + 5 s", d)
		}
	})
}

// infraFactory es una factoría con lo que usa infra: el log en logs, sbx (por el daemon) y los
// cerrojos de la máquina en una carpeta temporal.
func infraFactory(t *testing.T, opts Options) (*factory, *fakeSandboxes, *logBuffer) {
	t.Helper()
	f, sbx := templateFactory(t)
	logs := &logBuffer{}
	f.log = slog.New(slog.NewTextHandler(logs, nil))
	f.opts = opts
	return f, sbx, logs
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

func TestInfraRepeatsTheSameOperation(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		f, _, logs := infraFactory(t, Options{})
		limit := &github.RateLimitError{Reset: time.Now().Add(17 * time.Minute)}
		calls := 0
		begin := time.Now()
		err := f.infra(t.Context(), "leer el tablero", failingOp(&calls, unavailable("x"), unavailable("x"), limit))
		if err != nil || calls != 4 {
			t.Fatalf("infra = %v tras %d llamadas; se esperaba nil a la cuarta", err, calls)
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

func TestInfraSaysTheTokenIsNotValid(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		f, _, logs := infraFactory(t, Options{})
		calls := 0
		unauthorized := fmt.Errorf("x: %w, %w: 401", github.ErrUnavailable, github.ErrUnauthorized)
		if err := f.infra(t.Context(), "leer el tablero", failingOp(&calls, unauthorized)); err != nil || calls != 2 {
			t.Fatalf("infra = %v tras %d llamadas; se esperaba nil a la segunda", err, calls)
		}
		if !strings.Contains(logs.String(), "el token no vale") {
			t.Errorf("el log no dice que el token no vale:\n%s", logs)
		}
	})
}

func TestInfraDoesNotRepeatWhatRepeatingDoesNotFix(t *testing.T) {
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
				f, _, _ := infraFactory(t, Options{})
				calls := 0
				begin := time.Now()
				err := f.infra(t.Context(), "x", failingOp(&calls, tc.err))
				if calls != 1 || time.Since(begin) != 0 {
					t.Errorf("%d llamadas tras %s; se esperaba una, sin esperar", calls, time.Since(begin))
				}
				if fail, ok := errors.AsType[*failure](asFailure(err)); !ok || fail.reason != tc.reason {
					t.Errorf("infra = %v; se esperaba un *failure %q", err, tc.reason)
				}
			})
		})
	}
}

func TestInfraWithRunOnceDoesNotWait(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		f, _, logs := infraFactory(t, Options{RunOnce: true})
		calls := 0
		begin := time.Now()
		err := f.infra(t.Context(), "leer el tablero", failingOp(&calls, unavailable("leer las tarjetas")))
		if !errors.Is(err, errWouldWait) || !strings.Contains(err.Error(), "leer el tablero: leer las tarjetas") {
			t.Errorf("infra = %v; se esperaba errWouldWait con la operación y el motivo", err)
		}
		if time.Since(begin) != 0 || calls != 1 || logs.String() != "" {
			t.Errorf("con --run-once ha esperado %s, %d llamadas, log:\n%s", time.Since(begin), calls, logs)
		}
	})
}

func TestInfraStopsWithTheContext(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		f, _, _ := infraFactory(t, Options{})
		ctx, cancel := context.WithCancel(t.Context())
		calls := 0
		done := make(chan error, 1)
		go func() { done <- f.infra(ctx, "x", failingOp(&calls, unavailable("x"), unavailable("x"))) }()
		synctest.Wait()
		cancel()
		if err := <-done; !errors.Is(err, context.Canceled) || calls != 1 {
			t.Errorf("infra = %v tras %d llamadas; se esperaba context.Canceled tras una", err, calls)
		}
	})
}

// Una orden de sbx falla porque el daemon pide reinicio: se reinicia con el cerrojo y se repite sin
// esperar, también con --run-once.
func TestInfraRestartsTheDaemon(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		f, sbx, _ := infraFactory(t, Options{RunOnce: true})
		sbx.daemon = []bool{true, true}
		calls := 0
		begin := time.Now()
		err := f.infra(t.Context(), "preparar el sandbox", failingOp(&calls, fmt.Errorf("sbx exec: %w", sandbox.ErrUnavailable)))
		if err != nil || calls != 2 || time.Since(begin) != 0 {
			t.Errorf("infra = %v tras %d llamadas y %s; se esperaba nil a la segunda, sin esperar", err, calls, time.Since(begin))
		}
		if n := countCalls(sbx.calls, "RestartDaemon"); n != 1 {
			t.Errorf("RestartDaemon %d veces, se esperaba 1: %q", n, sbx.calls)
		}
	})
}

// Si el daemon sigue pidiendo reinicio tras reiniciarlo, no se reinicia otra vez: se espera.
func TestInfraRestartsTheDaemonOnlyOnce(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		f, sbx, _ := infraFactory(t, Options{})
		sbx.daemon = []bool{true, true, true, true, true, true}
		calls := 0
		gone := fmt.Errorf("sbx exec: %w", sandbox.ErrUnavailable)
		begin := time.Now()
		if err := f.infra(t.Context(), "preparar el sandbox", failingOp(&calls, gone, gone, gone)); err != nil || calls != 4 {
			t.Fatalf("infra = %v tras %d llamadas; se esperaba nil a la cuarta", err, calls)
		}
		if n := countCalls(sbx.calls, "RestartDaemon"); n != 1 {
			t.Errorf("RestartDaemon %d veces, se esperaba 1: %q", n, sbx.calls)
		}
		if waited := time.Since(begin); waited != 3*time.Minute {
			t.Errorf("ha esperado %s, se esperaban 1 y 2 min tras el reinicio", waited)
		}
	})
}
